import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { DeviceHealth, DeviceIssueTicket, DeviceIssueTimelineItem } from '../types';
import { Badge } from '../components/common/Badge';
import { LoadingState } from '../components/common/LoadingState';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import {
  HardDrive, Wifi, Battery, BatteryCharging, BatteryWarning,
  Activity, RefreshCw, Radio, CheckCircle, AlertTriangle,
  Wrench, Plus, UserCheck, CheckCircle2, History, MessageSquare,
  Clock, ShieldAlert, Search, Filter, Cpu
} from 'lucide-react';

export const DeviceHealthPage: React.FC = () => {
  const [devices, setDevices] = useState<DeviceHealth[]>([]);
  const [issues, setIssues] = useState<DeviceIssueTicket[]>([]);
  const [activeMainTab, setActiveMainTab] = useState<'devices' | 'issues'>('devices');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [issueStatusFilter, setIssueStatusFilter] = useState('ALL');
  const [issueSearchQuery, setIssueSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [pingingId, setPingingId] = useState<number | null>(null);

  // New Issue Modal
  const [isNewIssueOpen, setIsNewIssueOpen] = useState(false);
  const [newDeviceType, setNewDeviceType] = useState('BOOM_BARRIER');
  const [newDeviceName, setNewDeviceName] = useState('');
  const [newIssueType, setNewIssueType] = useState('BARRIER_STUCK');
  const [newSeverity, setNewSeverity] = useState('MEDIUM');
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [isSubmittingIssue, setIsSubmittingIssue] = useState(false);

  // Ticket Workflow Modals
  const [selectedIssueForAction, setSelectedIssueForAction] = useState<DeviceIssueTicket | null>(null);
  const [actionType, setActionType] = useState<'acknowledge' | 'assign' | 'resolve' | 'history' | null>(null);
  const [actionNotes, setActionNotes] = useState('');
  const [assignedUserId, setAssignedUserId] = useState<number>(1);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [timelineItems, setTimelineItems] = useState<DeviceIssueTimelineItem[]>([]);
  const [isActionLoading, setIsActionLoading] = useState(false);

  const { user, canManageParking } = useAuth();
  const { addToast } = useNotification();

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [devRes, issuesRes, usersRes] = await Promise.all([
        api.get('/devices', {
          params: { device_type: typeFilter !== 'ALL' ? typeFilter : undefined },
        }),
        api.get('/devices/issues', {
          params: {
            status: issueStatusFilter !== 'ALL' ? issueStatusFilter : undefined,
            search: issueSearchQuery.trim() || undefined,
          },
        }),
        canManageParking ? api.get('/users') : Promise.resolve({ data: [] }),
      ]);
      setDevices(devRes.data);
      setIssues(issuesRes.data);
      if (usersRes.data.length > 0) {
        setUsersList(usersRes.data);
        setAssignedUserId(usersRes.data[0].id);
      }
    } catch (err) {
      console.error('Error fetching device data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [typeFilter, issueStatusFilter, issueSearchQuery]);

  const handlePing = async (dev: DeviceHealth) => {
    setPingingId(dev.id);
    try {
      const res = await api.post(`/devices/${dev.id}/ping`);
      addToast({
        type: 'success',
        title: `Ping Response: ${res.data.device_code}`,
        message: `Device acknowledged heartbeat in ${res.data.latency_ms}ms. Status: ${res.data.status}`,
      });
      loadData();
    } catch {
      addToast({ type: 'error', title: 'Device Unreachable', message: `No ping response from ${dev.device_code}.` });
    } finally {
      setPingingId(null);
    }
  };

  const handleCreateIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeviceName.trim() || !newTitle.trim() || !newDescription.trim()) return;

    setIsSubmittingIssue(true);
    try {
      const res = await api.post('/devices/issues', {
        device_type: newDeviceType,
        device_name: newDeviceName.trim(),
        issue_type: newIssueType,
        severity: newSeverity,
        title: newTitle.trim(),
        description: newDescription.trim(),
        location: newLocation.trim() || undefined,
      });
      addToast({
        type: 'success',
        title: 'Issue Ticket Created',
        message: res.data.message,
      });
      setIsNewIssueOpen(false);
      resetNewIssueForm();
      loadData();
      setActiveMainTab('issues');
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Submission Failed',
        message: err.response?.data?.detail || 'Could not report device issue.',
      });
    } finally {
      setIsSubmittingIssue(false);
    }
  };

  const handleExecuteTicketAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIssueForAction || !actionType) return;

    setIsActionLoading(true);
    try {
      if (actionType === 'acknowledge') {
        await api.post(`/devices/issues/${selectedIssueForAction.id}/acknowledge`, {
          notes: actionNotes.trim() || 'Acknowledged by security dispatch.',
        });
        addToast({ type: 'info', title: 'Ticket Acknowledged', message: `Ticket #${selectedIssueForAction.ticket_number} marked acknowledged.` });
      } else if (actionType === 'assign') {
        await api.post(`/devices/issues/${selectedIssueForAction.id}/assign`, {
          assigned_to_user_id: assignedUserId,
          notes: actionNotes.trim() || 'Assigned to field technician.',
        });
        addToast({ type: 'success', title: 'Technician Assigned', message: `Ticket assigned.` });
      } else if (actionType === 'resolve') {
        if (!actionNotes.trim()) {
          addToast({ type: 'error', title: 'Validation', message: 'Resolution notes are mandatory.' });
          setIsActionLoading(false);
          return;
        }
        await api.post(`/devices/issues/${selectedIssueForAction.id}/resolve`, {
          resolution_notes: actionNotes.trim(),
        });
        addToast({ type: 'success', title: 'Ticket Resolved', message: `Ticket #${selectedIssueForAction.ticket_number} resolved.` });
      }
      setSelectedIssueForAction(null);
      setActionType(null);
      setActionNotes('');
      loadData();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Action Failed',
        message: err.response?.data?.detail || 'Could not complete ticket workflow.',
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleOpenHistoryModal = async (issue: DeviceIssueTicket) => {
    setSelectedIssueForAction(issue);
    setActionType('history');
    setTimelineItems([]);
    try {
      const res = await api.get(`/devices/issues/${issue.id}/history`);
      setTimelineItems(res.data);
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'History Unavailable',
        message: err.response?.data?.detail || 'Could not load history.',
      });
    }
  };

  const resetNewIssueForm = () => {
    setNewDeviceName('');
    setNewTitle('');
    setNewDescription('');
    setNewLocation('');
  };

  const openTicketsCount = issues.filter((i) => i.status !== 'RESOLVED' && i.status !== 'CLOSED').length;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center space-x-2">
            <span>Device Health & IoT Hardware Network</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Ultrasonic sensors, boom barrier relays, Fastag RFID readers, and user incident ticket tracking
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={() => setIsNewIssueOpen(true)}
            className="flex items-center space-x-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs shadow-md transition"
          >
            <Wrench className="w-4 h-4" />
            <span>Report Device Issue</span>
          </button>

          <button
            onClick={loadData}
            className="p-2 bg-[#1C2541] hover:bg-[#253359] border border-[#2E3D66] rounded-xl text-slate-300 transition"
          >
            <RefreshCw className="w-4 h-4 text-cyan-400" />
          </button>
        </div>
      </div>

      {/* Main Tabs (Hardware Grid vs Issue Tickets) */}
      <div className="flex items-center space-x-2 border-b border-[#2E3D66] pb-2 text-xs">
        <button
          onClick={() => setActiveMainTab('devices')}
          className={`flex items-center space-x-2 px-4 py-2 rounded-xl font-bold transition ${
            activeMainTab === 'devices'
              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Cpu className="w-4 h-4" />
          <span>IoT Hardware Nodes ({devices.length})</span>
        </button>

        <button
          onClick={() => setActiveMainTab('issues')}
          className={`flex items-center space-x-2 px-4 py-2 rounded-xl font-bold transition ${
            activeMainTab === 'issues'
              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Wrench className="w-4 h-4" />
          <span>Device Issue Tickets</span>
          {openTicketsCount > 0 && (
            <span className="px-1.5 py-0.2 text-[10px] bg-rose-500 text-white rounded-full font-mono font-bold">
              {openTicketsCount}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: IOT HARDWARE NODES */}
      {activeMainTab === 'devices' && (
        <div className="space-y-4">
          {/* Hardware Family Filters */}
          <div className="flex items-center space-x-2 p-3 bg-[#161F38] border border-[#2E3D66] rounded-2xl text-xs overflow-x-auto">
            <span className="font-semibold text-slate-400">Hardware Family:</span>
            {['ALL', 'BOOM_BARRIER', 'SENSOR_ULTRASONIC', 'LED_DISPLAY', 'RFID_READER'].map((t) => (
              <button
                key={t}
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 rounded-xl border font-semibold whitespace-nowrap transition ${
                  typeFilter === t
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                    : 'bg-[#1C2541] border-[#2E3D66] text-slate-400 hover:text-white'
                }`}
              >
                {t.replace('_', ' ')}
              </button>
            ))}
          </div>

          {isLoading ? (
            <LoadingState message="Querying hardware sensors and gateway relays..." />
          ) : devices.length === 0 ? (
            <EmptyState
              title="No Devices Found"
              description="No IoT nodes match the current filter selection."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {devices.map((dev) => (
                <div
                  key={dev.id}
                  className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg flex flex-col justify-between hover:border-slate-500 transition"
                >
                  <div>
                    <div className="flex items-start justify-between mb-3">
                      <div>
                        <span className="text-[10px] font-mono font-bold text-cyan-400 block">
                          {dev.device_code}
                        </span>
                        <h4 className="text-sm font-bold text-white mt-0.5">{dev.device_name}</h4>
                      </div>

                      <Badge
                        variant={
                          dev.status === 'OPERATIONAL'
                            ? 'success'
                            : dev.status === 'WARNING'
                            ? 'warning'
                            : 'danger'
                        }
                        size="sm"
                      >
                        {dev.status}
                      </Badge>
                    </div>

                    <p className="text-xs text-slate-400 mb-3">{dev.location}</p>

                    <div className="grid grid-cols-2 gap-2 text-xs text-slate-300 bg-[#1C2541] p-3 rounded-xl border border-[#2E3D66] mb-3">
                      <div>
                        <span className="text-[10px] text-slate-400 block uppercase">Battery / Power</span>
                        <span className="font-mono font-bold text-white flex items-center space-x-1 mt-0.5">
                          {dev.battery_level < 50 ? (
                            <BatteryWarning className="w-3.5 h-3.5 text-amber-400" />
                          ) : (
                            <Battery className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                          <span>{dev.battery_level}%</span>
                        </span>
                      </div>

                      <div>
                        <span className="text-[10px] text-slate-400 block uppercase">Firmware / Uptime</span>
                        <span className="font-mono text-cyan-300 block mt-0.5">
                          {dev.firmware_version} ({dev.uptime_days}d)
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#2E3D66] flex items-center justify-between text-[11px] text-slate-400">
                    <span>Last heartbeat: {new Date(dev.last_ping).toLocaleTimeString()}</span>

                    <div className="flex items-center space-x-1.5">
                      <button
                        onClick={() => {
                          setNewDeviceName(`${dev.device_name} (${dev.device_code})`);
                          setNewLocation(dev.location);
                          setNewDeviceType(dev.device_type);
                          setNewTitle(`Malfunction with ${dev.device_code}`);
                          setIsNewIssueOpen(true);
                        }}
                        className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs"
                      >
                        Report Issue
                      </button>

                      {canManageParking && (
                        <button
                          onClick={() => handlePing(dev)}
                          disabled={pingingId === dev.id}
                          className="flex items-center space-x-1 px-3 py-1 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 rounded-lg font-bold transition disabled:opacity-50"
                        >
                          <Activity className="w-3 h-3" />
                          <span>{pingingId === dev.id ? 'Pinging...' : 'Send Ping'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DEVICE ISSUE TICKETS */}
      {activeMainTab === 'issues' && (
        <div className="space-y-4">
          {/* Issue Filters */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 p-3 bg-[#161F38] border border-[#2E3D66] rounded-2xl text-xs">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search ticket number, device, or title..."
                value={issueSearchQuery}
                onChange={(e) => setIssueSearchQuery(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="flex items-center space-x-1.5 overflow-x-auto">
              <span className="text-slate-400 font-semibold shrink-0">Status:</span>
              {['ALL', 'REPORTED', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED'].map((st) => (
                <button
                  key={st}
                  onClick={() => setIssueStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap transition ${
                    issueStatusFilter === st
                      ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                      : 'bg-[#1C2541] border-[#2E3D66] text-slate-400 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Issue Tickets List */}
          {issues.length === 0 ? (
            <EmptyState
              title="No Device Issue Tickets"
              description="There are currently no reported hardware or camera issues matching your criteria."
            />
          ) : (
            <div className="space-y-3">
              {issues.map((tck) => (
                <div
                  key={tck.id}
                  className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-4 shadow-lg hover:border-slate-500 transition flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-cyan-300 text-xs">
                        {tck.ticket_number}
                      </span>
                      <Badge
                        variant={
                          tck.severity === 'CRITICAL'
                            ? 'danger'
                            : tck.severity === 'HIGH'
                            ? 'warning'
                            : 'info'
                        }
                        size="sm"
                      >
                        {tck.severity}
                      </Badge>
                      <Badge variant={tck.status === 'RESOLVED' ? 'success' : 'purple'} size="sm">
                        {tck.status}
                      </Badge>
                      <span className="text-[10px] text-slate-400">
                        {new Date(tck.created_at).toLocaleString()}
                      </span>
                    </div>

                    <h4 className="text-sm font-bold text-white">{tck.title}</h4>
                    <p className="text-slate-300 text-xs">{tck.description}</p>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 pt-1">
                      <span>Device: <strong className="text-white">{tck.device_name}</strong></span>
                      <span>•</span>
                      <span>Reporter: <strong className="text-slate-300">{tck.reporter_name}</strong></span>
                      {tck.assigned_to_name && (
                        <>
                          <span>•</span>
                          <span>Assigned: <strong className="text-cyan-300">{tck.assigned_to_name}</strong></span>
                        </>
                      )}
                    </div>

                    {tck.resolution_notes && (
                      <div className="p-2 bg-emerald-950/20 border border-emerald-500/30 rounded-xl text-[11px] text-emerald-300 mt-2">
                        <strong className="block text-emerald-400">Resolution Summary:</strong>
                        {tck.resolution_notes}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 self-end md:self-center">
                    <button
                      onClick={() => handleOpenHistoryModal(tck)}
                      className="px-2.5 py-1.5 bg-[#1C2541] hover:bg-[#253359] border border-[#2E3D66] rounded-xl text-slate-300 font-semibold flex items-center space-x-1"
                    >
                      <History className="w-3.5 h-3.5 text-cyan-400" />
                      <span>History</span>
                    </button>

                    {canManageParking && tck.status === 'REPORTED' && (
                      <button
                        onClick={() => {
                          setSelectedIssueForAction(tck);
                          setActionType('acknowledge');
                          setActionNotes('');
                        }}
                        className="px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded-xl font-bold flex items-center space-x-1"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Acknowledge</span>
                      </button>
                    )}

                    {canManageParking && (tck.status === 'REPORTED' || tck.status === 'ACKNOWLEDGED') && (
                      <button
                        onClick={() => {
                          setSelectedIssueForAction(tck);
                          setActionType('assign');
                          setActionNotes('');
                        }}
                        className="px-3 py-1.5 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 rounded-xl font-bold flex items-center space-x-1"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Assign</span>
                      </button>
                    )}

                    {canManageParking && tck.status !== 'RESOLVED' && (
                      <button
                        onClick={() => {
                          setSelectedIssueForAction(tck);
                          setActionType('resolve');
                          setActionNotes('');
                        }}
                        className="px-3 py-1.5 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 rounded-xl font-bold flex items-center space-x-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Resolve</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal 1: Report Device Issue Form */}
      <Modal
        isOpen={isNewIssueOpen}
        onClose={() => setIsNewIssueOpen(false)}
        title="Report Campus Device or Hardware Malfunction"
        maxWidth="md"
      >
        <form onSubmit={handleCreateIssue} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Hardware Category *
              </label>
              <select
                value={newDeviceType}
                onChange={(e) => setNewDeviceType(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="BOOM_BARRIER">Boom Barrier Relay</option>
                <option value="CAMERA">CCTV / ANPR Camera</option>
                <option value="SENSOR_ULTRASONIC">Ultrasonic Bay Sensor</option>
                <option value="LED_DISPLAY">VMS Digital Display</option>
                <option value="RFID_READER">Fastag RFID Reader</option>
                <option value="OTHER">Other IoT Controller</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Issue Category *
              </label>
              <select
                value={newIssueType}
                onChange={(e) => setNewIssueType(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="BARRIER_STUCK">Barrier Gate Stuck / Arm Bounce</option>
                <option value="STREAM_DOWN">Camera Stream Loss</option>
                <option value="CAMERA_OFFLINE">Device Offline / No Power</option>
                <option value="SENSOR_UNRESPONSIVE">Occupancy Sensor Unresponsive</option>
                <option value="STORAGE_FULL">Storage Nearing Capacity</option>
                <option value="PHYSICAL_DAMAGE">Physical Damage / Vandalism</option>
                <option value="OTHER">Other Hardware Anomaly</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Device Code / Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. BARRIER-NG-01 or North Gate Relay"
                value={newDeviceName}
                onChange={(e) => setNewDeviceName(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Severity Level *
              </label>
              <select
                value={newSeverity}
                onChange={(e) => setNewSeverity(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="LOW">Low (Minor Non-Blocking)</option>
                <option value="MEDIUM">Medium (Requires Maintenance)</option>
                <option value="HIGH">High (Gate Capacity Degraded)</option>
                <option value="CRITICAL">Critical (Gate Halted / Safety Risk)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Location / Gate Area
            </label>
            <input
              type="text"
              placeholder="e.g. North Gate A Inbound Lane"
              value={newLocation}
              onChange={(e) => setNewLocation(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Issue Summary Title *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Inbound barrier arm fails to drop after vehicle entry"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Detailed Description & Symptoms *
            </label>
            <textarea
              required
              rows={3}
              placeholder="Describe physical condition, warning lights, error codes..."
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t border-[#2E3D66]">
            <button
              type="button"
              onClick={() => setIsNewIssueOpen(false)}
              className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmittingIssue}
              className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl transition disabled:opacity-50"
            >
              {isSubmittingIssue ? 'Submitting...' : 'File Issue Ticket'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal 2: Ticket Workflow Action (Acknowledge / Assign / Resolve) */}
      <Modal
        isOpen={!!selectedIssueForAction && actionType !== 'history'}
        onClose={() => {
          setSelectedIssueForAction(null);
          setActionType(null);
        }}
        title={`Ticket Workflow: ${selectedIssueForAction?.ticket_number}`}
        maxWidth="md"
      >
        <form onSubmit={handleExecuteTicketAction} className="space-y-4 text-xs">
          <div className="p-3 bg-[#1C2541] border border-[#2E3D66] rounded-xl space-y-1">
            <span className="text-white font-bold block">{selectedIssueForAction?.title}</span>
            <span className="text-slate-400 text-[11px]">{selectedIssueForAction?.device_name}</span>
          </div>

          {actionType === 'assign' && (
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Assign To Technician / Officer *
              </label>
              <select
                value={assignedUserId}
                onChange={(e) => setAssignedUserId(Number(e.target.value))}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                {usersList.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({u.role}) - {u.department || 'Operations'}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              {actionType === 'resolve' ? 'Resolution Details *' : 'Dispatch / Action Notes'}
            </label>
            <textarea
              required={actionType === 'resolve'}
              rows={3}
              placeholder={
                actionType === 'resolve'
                  ? 'Describe root cause fix and verification test...'
                  : 'Add notes for the dispatch log...'
              }
              value={actionNotes}
              onChange={(e) => setActionNotes(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t border-[#2E3D66]">
            <button
              type="button"
              onClick={() => {
                setSelectedIssueForAction(null);
                setActionType(null);
              }}
              className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isActionLoading}
              className="px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl transition disabled:opacity-50"
            >
              {isActionLoading ? 'Updating...' : `Confirm ${actionType?.toUpperCase()}`}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal 3: Incident History Timeline */}
      <Modal
        isOpen={actionType === 'history' && !!selectedIssueForAction}
        onClose={() => {
          setSelectedIssueForAction(null);
          setActionType(null);
        }}
        title={`Incident History: ${selectedIssueForAction?.ticket_number}`}
        maxWidth="md"
      >
        <div className="space-y-4 text-xs">
          <div className="p-3 bg-[#1C2541] border border-[#2E3D66] rounded-xl">
            <h4 className="font-bold text-white text-sm">{selectedIssueForAction?.title}</h4>
            <p className="text-slate-400 text-xs mt-1">{selectedIssueForAction?.description}</p>
          </div>

          <div className="space-y-3 pl-2 border-l-2 border-cyan-500/40 ml-2">
            {timelineItems.length === 0 ? (
              <p className="text-slate-400 italic">No timeline entries recorded yet.</p>
            ) : (
              timelineItems.map((item, idx) => (
                <div key={idx} className="relative pl-4 space-y-1">
                  <div className="absolute -left-[21px] top-1 w-3 h-3 rounded-full bg-cyan-500 border-2 border-slate-900"></div>
                  <div className="flex items-center space-x-2">
                    <Badge variant="info" size="sm">{item.action}</Badge>
                    <span className="text-[10px] text-slate-400">{new Date(item.timestamp).toLocaleString()}</span>
                  </div>
                  <p className="text-slate-300 text-xs">{item.notes}</p>
                  <span className="text-[10px] text-slate-500 block">Actor: {item.actor} ({item.role})</span>
                </div>
              ))
            )}
          </div>

          <div className="flex justify-end pt-3 border-t border-[#2E3D66]">
            <button
              onClick={() => {
                setSelectedIssueForAction(null);
                setActionType(null);
              }}
              className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-semibold"
            >
              Close History
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
