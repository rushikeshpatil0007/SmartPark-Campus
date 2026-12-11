import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { Camera, CameraHealthEvent, CCTVAlert, CameraStreamInfo } from '../types';
import { Badge } from '../components/common/Badge';
import { LoadingState } from '../components/common/LoadingState';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import {
  Video, VideoOff, AlertTriangle, ShieldCheck,
  RefreshCw, Radio, Settings, Eye, Activity, HardDrive,
  Download, Clock, Lock, ShieldAlert, Cpu, CheckCircle2,
  AlertCircle, FileDown, Search, Filter, Wrench, ChevronRight
} from 'lucide-react';

export const CCTVMonitoring: React.FC = () => {
  const [cameras, setCameras] = useState<Camera[]>([]);
  const [alerts, setAlerts] = useState<CCTVAlert[]>([]);
  const [healthEvents, setHealthEvents] = useState<CameraHealthEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [gateFilter, setGateFilter] = useState('ALL');

  // Selected camera feed modal
  const [selectedCamera, setSelectedCamera] = useState<Camera | null>(null);
  const [streamInfo, setStreamInfo] = useState<CameraStreamInfo | null>(null);
  const [recentActivity, setRecentActivity] = useState<any | null>(null);
  const [isLoadingStream, setIsLoadingStream] = useState(false);
  const [activeTab, setActiveTab] = useState<'stream' | 'detections' | 'diagnostics'>('stream');

  // Footage Export Modal
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [exportCamera, setExportCamera] = useState<Camera | null>(null);
  const [exportStartTime, setExportStartTime] = useState('');
  const [exportEndTime, setExportEndTime] = useState('');
  const [exportReason, setExportReason] = useState('');
  const [exportResult, setExportResult] = useState<any | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // Report Issue Modal
  const [isReportIssueOpen, setIsReportIssueOpen] = useState(false);
  const [issueCamera, setIssueCamera] = useState<Camera | null>(null);
  const [issueType, setIssueType] = useState('STREAM_DOWN');
  const [issueSeverity, setIssueSeverity] = useState('MEDIUM');
  const [issueTitle, setIssueTitle] = useState('');
  const [issueDescription, setIssueDescription] = useState('');
  const [isSubmittingIssue, setIsSubmittingIssue] = useState(false);

  const { user, canManageParking } = useAuth();
  const { addToast } = useNotification();

  const loadCCTVData = async () => {
    try {
      const [camRes, alertsRes, healthRes] = await Promise.all([
        api.get('/cctv/cameras', {
          params: {
            status: statusFilter !== 'ALL' ? statusFilter : undefined,
            gate: gateFilter !== 'ALL' ? gateFilter : undefined,
            search: searchQuery.trim() || undefined,
          },
        }),
        api.get('/cctv/alerts'),
        api.get('/cctv/health-events'),
      ]);
      setCameras(camRes.data);
      setAlerts(alertsRes.data);
      setHealthEvents(healthRes.data);
    } catch (err) {
      console.error('Error fetching CCTV data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadCCTVData();
    const interval = setInterval(loadCCTVData, 10000);
    return () => clearInterval(interval);
  }, [statusFilter, gateFilter, searchQuery]);

  // Open Camera Stream & Telemetry Modal
  const handleOpenStreamModal = async (cam: Camera) => {
    setSelectedCamera(cam);
    setStreamInfo(null);
    setRecentActivity(null);
    setActiveTab('stream');

    if (!canManageParking) {
      // Regular user trying to open stream
      return;
    }

    setIsLoadingStream(true);
    try {
      const [streamRes, actRes] = await Promise.all([
        api.get(`/cctv/cameras/${cam.id}/stream`),
        api.get(`/cctv/cameras/${cam.id}/recent-activity`),
      ]);
      setStreamInfo(streamRes.data);
      setRecentActivity(actRes.data);
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Stream Access Denied',
        message: err.response?.data?.detail || 'Could not retrieve authorized stream manifest.',
      });
    } finally {
      setIsLoadingStream(false);
    }
  };

  const handleStatusChange = async (cameraId: number, newStatus: string) => {
    try {
      await api.put(`/cctv/cameras/${cameraId}/status?status_val=${newStatus}`);
      addToast({
        type: 'info',
        title: 'Camera Status Changed',
        message: `Camera state updated to ${newStatus}.`,
      });
      loadCCTVData();
      if (selectedCamera && selectedCamera.id === cameraId) {
        setSelectedCamera({ ...selectedCamera, status: newStatus as any });
      }
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: err.response?.data?.detail || 'Could not change camera status.',
      });
    }
  };

  const handleExportFootage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exportCamera || !exportStartTime || !exportEndTime || !exportReason.trim()) return;

    setIsExporting(true);
    setExportResult(null);
    try {
      const res = await api.post(`/cctv/cameras/${exportCamera.id}/export-footage`, {
        start_time: new Date(exportStartTime).toISOString(),
        end_time: new Date(exportEndTime).toISOString(),
        reason: exportReason.trim(),
        format: 'MP4',
      });
      setExportResult(res.data);
      addToast({
        type: 'success',
        title: 'Footage Export Ready',
        message: `Export #${res.data.export_id} authorized & digitally watermarked.`,
      });
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Export Failed',
        message: err.response?.data?.detail || 'Could not generate footage archive.',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleSubmitDeviceIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueCamera || !issueTitle.trim() || !issueDescription.trim()) return;

    setIsSubmittingIssue(true);
    try {
      const res = await api.post('/devices/issues', {
        device_type: 'CAMERA',
        camera_id: issueCamera.id,
        device_name: `${issueCamera.name} (${issueCamera.camera_code})`,
        issue_type: issueType,
        severity: issueSeverity,
        title: issueTitle.trim(),
        description: issueDescription.trim(),
        location: issueCamera.location,
      });
      addToast({
        type: 'success',
        title: 'Issue Ticket Created',
        message: res.data.message,
      });
      setIsReportIssueOpen(false);
      setIssueTitle('');
      setIssueDescription('');
      loadCCTVData();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Submission Failed',
        message: err.response?.data?.detail || 'Could not file device issue ticket.',
      });
    } finally {
      setIsSubmittingIssue(false);
    }
  };

  if (isLoading) {
    return <LoadingState message="Initializing campus CCTV video feeds & telemetry..." />;
  }

  const onlineCount = cameras.filter((c) => c.status === 'ONLINE').length;
  const uniqueGates = Array.from(new Set(cameras.map((c) => c.gate_name).filter(Boolean)));

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center space-x-2">
            <span>CCTV Camera Surveillance & Health Management</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time IP camera status, stream connectivity, AI vision pipeline, storage quotas & incident history
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <Badge variant={onlineCount === cameras.length ? 'success' : 'warning'}>
            FEED HEALTH: {onlineCount}/{cameras.length} CAMERAS ONLINE
          </Badge>
          <button
            onClick={loadCCTVData}
            className="p-2 bg-[#1C2541] hover:bg-[#253359] border border-[#2E3D66] rounded-xl text-slate-300 transition"
          >
            <RefreshCw className="w-4 h-4 text-cyan-400" />
          </button>
        </div>
      </div>

      {/* CCTV Alerts & Watchdog Warnings */}
      {alerts.length > 0 && (
        <div className="p-4 bg-rose-950/20 border border-rose-500/30 rounded-2xl space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2 text-rose-400">
              <ShieldAlert className="w-5 h-5 animate-pulse" />
              <h3 className="text-xs font-bold uppercase tracking-wider">
                Automated CCTV System Diagnostic Alerts ({alerts.length})
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">Watchdog Threshold Monitoring</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2">
            {alerts.map((alt) => (
              <div
                key={alt.id}
                className="p-3 bg-[#1C2541]/80 border border-rose-500/30 rounded-xl text-xs space-y-1.5 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-cyan-300 text-[11px]">{alt.camera_code}</span>
                  <Badge variant={alt.severity === 'CRITICAL' ? 'danger' : 'warning'} size="sm">
                    {alt.alert_type.replace('_', ' ')}
                  </Badge>
                </div>
                <p className="text-[11px] text-slate-300 line-clamp-2">{alt.message}</p>
                <div className="text-[10px] text-slate-400 pt-1 border-t border-[#2E3D66] flex justify-between">
                  <span>Gate: {alt.gate_name}</span>
                  {alt.storage_used_pct && <span>{alt.storage_used_pct}% Storage</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search and Filtering */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 p-3 bg-[#161F38] border border-[#2E3D66] rounded-2xl text-xs">
        <div className="flex items-center space-x-2 flex-1">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search camera code, name, or location..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <select
            value={gateFilter}
            onChange={(e) => setGateFilter(e.target.value)}
            className="bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-cyan-500"
          >
            <option value="ALL">All Gates</option>
            {uniqueGates.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center space-x-1.5 overflow-x-auto">
          <span className="text-slate-400 font-semibold shrink-0">Status:</span>
          {['ALL', 'ONLINE', 'OFFLINE', 'DEGRADED', 'MAINTENANCE'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap transition ${
                statusFilter === st
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                  : 'bg-[#1C2541] border-[#2E3D66] text-slate-400 hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* CCTV Camera Grid */}
      {cameras.length === 0 ? (
        <EmptyState
          title="No Cameras Found"
          description="No CCTV cameras match your filter criteria."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {cameras.map((cam) => {
            const storagePct = cam.storage_percent || round((cam.storage_used_gb / cam.storage_total_gb) * 100);
            const isStorageWarning = storagePct >= 85;

            return (
              <div
                key={cam.id}
                className="bg-[#161F38] border border-[#2E3D66] hover:border-slate-500 rounded-2xl overflow-hidden shadow-lg transition flex flex-col justify-between"
              >
                {/* Live Feed Simulated Player Frame */}
                <div
                  onClick={() => handleOpenStreamModal(cam)}
                  className="cursor-pointer relative bg-[#0E1526] h-40 flex items-center justify-center overflow-hidden border-b border-[#2E3D66] group"
                >
                  {cam.status === 'OFFLINE' ? (
                    <div className="text-center text-rose-400 text-xs">
                      <VideoOff className="w-8 h-8 mx-auto mb-1 opacity-70" />
                      <span className="font-mono font-bold">SIGNAL LOSS / OFFLINE</span>
                    </div>
                  ) : (
                    <>
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40 z-10 group-hover:bg-black/20 transition"></div>
                      <div className="absolute top-2 left-2 z-20 flex items-center space-x-1.5">
                        <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span>
                        <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                        <span className="text-[10px] font-mono font-bold text-white tracking-widest">
                          REC {cam.fps} FPS
                        </span>
                      </div>

                      <div className="absolute top-2 right-2 z-20">
                        {cam.is_simulated ? (
                          <Badge variant="simulation" size="sm">
                            SIMULATED FEED
                          </Badge>
                        ) : (
                          <Badge variant="success" size="sm">
                            LIVE HARDWARE
                          </Badge>
                        )}
                      </div>

                      <div className="text-slate-600 group-hover:text-cyan-400/70 transition">
                        <Video className="w-12 h-12" />
                      </div>

                      {/* Bottom overlay in player */}
                      <div className="absolute bottom-2 left-2 right-2 z-20 flex items-center justify-between text-[10px] font-mono text-slate-300">
                        <span className="truncate">{cam.camera_code}</span>
                        <span>{cam.resolution}</span>
                      </div>
                    </>
                  )}
                </div>

                {/* Camera Details */}
                <div className="p-4 space-y-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <h4 className="text-xs font-bold text-white truncate">{cam.name}</h4>
                      <Badge
                        variant={
                          cam.status === 'ONLINE'
                            ? 'success'
                            : cam.status === 'DEGRADED'
                            ? 'warning'
                            : 'danger'
                        }
                        size="sm"
                      >
                        {cam.status}
                      </Badge>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="truncate">{cam.location}</span>
                      <span className="text-cyan-300 font-medium shrink-0 ml-1">
                        {cam.gate_name || 'Gate'}
                      </span>
                    </div>
                  </div>

                  {/* Status Pills */}
                  <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
                    <div className="p-1.5 bg-[#1C2541] rounded-lg border border-[#2E3D66] flex justify-between items-center">
                      <span className="text-slate-400">Stream:</span>
                      <span
                        className={
                          cam.stream_status === 'CONNECTED'
                            ? 'text-emerald-400 font-bold'
                            : 'text-rose-400 font-bold'
                        }
                      >
                        {cam.stream_status}
                      </span>
                    </div>

                    <div className="p-1.5 bg-[#1C2541] rounded-lg border border-[#2E3D66] flex justify-between items-center">
                      <span className="text-slate-400">AI Engine:</span>
                      <span
                        className={
                          cam.ai_processing_status === 'ACTIVE'
                            ? 'text-cyan-300 font-bold'
                            : cam.ai_processing_status === 'PROCESSING_FAILURE'
                            ? 'text-rose-400 font-bold'
                            : 'text-amber-400 font-bold'
                        }
                      >
                        {cam.ai_processing_status}
                      </span>
                    </div>
                  </div>

                  {/* Storage Usage Bar */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-slate-400 flex items-center space-x-1">
                        <HardDrive className="w-3 h-3 text-slate-500" />
                        <span>Storage ({cam.retention_days}d Retention)</span>
                      </span>
                      <strong className={isStorageWarning ? 'text-amber-400' : 'text-slate-300'}>
                        {storagePct}% ({cam.storage_used_gb} GB)
                      </strong>
                    </div>
                    <div className="w-full bg-[#1C2541] rounded-full h-1.5 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          storagePct >= 95
                            ? 'bg-rose-500'
                            : storagePct >= 85
                            ? 'bg-amber-400'
                            : 'bg-cyan-500'
                        }`}
                        style={{ width: `${Math.min(100, storagePct)}%` }}
                      ></div>
                    </div>
                  </div>

                  {/* Recent Activity Counters & Action Bar */}
                  <div className="pt-2.5 border-t border-[#2E3D66] flex items-center justify-between text-[10px]">
                    <div className="flex items-center space-x-2 text-slate-400">
                      <span>{cam.recent_detection_count || 0} Detections</span>
                      <span>•</span>
                      <span className={(cam.recent_incident_count || 0) > 0 ? 'text-rose-400 font-bold' : ''}>
                        {cam.recent_incident_count || 0} Issues
                      </span>
                    </div>

                    <div className="flex items-center space-x-1.5">
                      <button
                        onClick={() => {
                          setIssueCamera(cam);
                          setIssueTitle(`Issue with ${cam.camera_code}`);
                          setIsReportIssueOpen(true);
                        }}
                        title="Report Device Issue"
                        className="p-1 bg-[#1C2541] hover:bg-[#253359] text-slate-300 rounded-lg border border-[#2E3D66] transition"
                      >
                        <Wrench className="w-3 h-3" />
                      </button>

                      {canManageParking && (
                        <button
                          onClick={() => {
                            setExportCamera(cam);
                            const now = new Date();
                            const past = new Date(now.getTime() - 2 * 60 * 60 * 1000);
                            setExportStartTime(past.toISOString().slice(0, 16));
                            setExportEndTime(now.toISOString().slice(0, 16));
                            setExportReason('');
                            setExportResult(null);
                            setIsExportOpen(true);
                          }}
                          title="Export Footage Archive"
                          className="p-1 bg-[#1C2541] hover:bg-[#253359] text-cyan-400 rounded-lg border border-[#2E3D66] transition"
                        >
                          <Download className="w-3 h-3" />
                        </button>
                      )}

                      <button
                        onClick={() => handleOpenStreamModal(cam)}
                        className="px-2 py-1 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 rounded-lg font-bold flex items-center space-x-0.5 transition"
                      >
                        <span>View</span>
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CCTV Health Events Log */}
      <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl overflow-hidden shadow-lg">
        <div className="p-5 border-b border-[#2E3D66] flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Activity className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-white tracking-wide">
              CCTV Camera Diagnostics & Health Events
            </h3>
          </div>
          <span className="text-xs text-slate-400">Automated heartbeat watchdog monitor</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#1C2541] text-slate-400 uppercase text-[10px] tracking-wider border-b border-[#2E3D66]">
              <tr>
                <th className="px-5 py-3">Timestamp</th>
                <th className="px-4 py-3">Camera Code</th>
                <th className="px-4 py-3">Event Type</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Diagnostic Description</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2E3D66]/50">
              {healthEvents.map((evt) => (
                <tr key={evt.id} className="hover:bg-[#1C2541]/40 transition">
                  <td className="px-5 py-3 text-slate-400">
                    {new Date(evt.timestamp).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 font-mono font-bold text-cyan-300">
                    {evt.camera_code}
                  </td>
                  <td className="px-4 py-3 text-slate-300 font-medium">{evt.event_type}</td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={
                        evt.severity === 'CRITICAL'
                          ? 'danger'
                          : evt.severity === 'WARNING'
                          ? 'warning'
                          : 'info'
                      }
                      size="sm"
                    >
                      {evt.severity}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-slate-300">{evt.description}</td>
                  <td className="px-4 py-3">
                    <Badge variant={evt.resolved ? 'success' : 'danger'} size="sm">
                      {evt.resolved ? 'RESOLVED' : 'ACTIVE ISSUE'}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal 1: Live Feed & Telemetry Player */}
      <Modal
        isOpen={!!selectedCamera}
        onClose={() => setSelectedCamera(null)}
        title={selectedCamera ? `${selectedCamera.name} (${selectedCamera.camera_code})` : 'Camera Telemetry'}
        maxWidth="lg"
      >
        {selectedCamera && (
          <div className="space-y-4 text-xs">
            {/* Role Access Guard Notice if user is non-staff */}
            {!canManageParking ? (
              <div className="p-4 bg-rose-950/30 border border-rose-500/40 rounded-xl space-y-2 text-rose-200">
                <div className="flex items-center space-x-2 font-bold text-sm">
                  <Lock className="w-5 h-5 text-rose-400" />
                  <span>Access Restricted: Authorized Security Personnel Only</span>
                </div>
                <p className="text-[11px] leading-relaxed opacity-90">
                  Per campus safety and privacy regulations, raw CCTV live streams and NVR feeds cannot be accessed by general students or faculty. All stream access attempts are audited.
                </p>
              </div>
            ) : isLoadingStream ? (
              <LoadingState message="Authenticating NVR stream token & loading diagnostics..." />
            ) : streamInfo ? (
              <>
                {/* Tabs */}
                <div className="flex items-center space-x-2 border-b border-[#2E3D66] pb-2 text-xs">
                  <button
                    onClick={() => setActiveTab('stream')}
                    className={`px-3 py-1.5 rounded-xl font-bold transition ${
                      activeTab === 'stream'
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Live Video Telemetry
                  </button>
                  <button
                    onClick={() => setActiveTab('detections')}
                    className={`px-3 py-1.5 rounded-xl font-bold transition ${
                      activeTab === 'detections'
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Recent Detections ({recentActivity?.recent_detections?.length || 0})
                  </button>
                  <button
                    onClick={() => setActiveTab('diagnostics')}
                    className={`px-3 py-1.5 rounded-xl font-bold transition ${
                      activeTab === 'diagnostics'
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Incident History & Events
                  </button>
                </div>

                {/* Tab 1: Stream Telemetry */}
                {activeTab === 'stream' && (
                  <div className="space-y-4">
                    {/* Live Player Frame */}
                    <div className="relative bg-black rounded-xl overflow-hidden h-64 flex items-center justify-center border border-[#2E3D66]">
                      {selectedCamera.status === 'OFFLINE' ? (
                        <div className="text-center text-rose-400">
                          <VideoOff className="w-12 h-12 mx-auto mb-2 opacity-50" />
                          <p className="font-mono font-bold text-sm">VIDEO FEED OFFLINE</p>
                          <span className="text-[11px] text-slate-400">
                            Check power relay or NVR gateway routing
                          </span>
                        </div>
                      ) : (
                        <>
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40 z-10"></div>
                          <div className="absolute top-3 left-3 z-20 flex items-center space-x-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping"></span>
                            <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
                            <span className="text-xs font-mono font-bold text-white tracking-widest">
                              REC • {streamInfo.fps} FPS • {streamInfo.protocol}
                            </span>
                          </div>

                          <div className="absolute top-3 right-3 z-20">
                            <Badge variant={streamInfo.is_simulated ? 'simulation' : 'success'}>
                              {streamInfo.is_simulated ? 'SIMULATED FEED' : 'HARDWARE NVR'}
                            </Badge>
                          </div>

                          <Video className="w-16 h-16 text-slate-700 animate-pulse" />

                          {/* Bottom player bar */}
                          <div className="absolute bottom-3 left-3 right-3 z-20 flex items-center justify-between text-[11px] font-mono text-slate-300">
                            <span>{streamInfo.camera_code} • {streamInfo.gate_name}</span>
                            <span>Token Exp: {new Date(streamInfo.expires_at).toLocaleTimeString()}</span>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Stream Credentials Notice (Security Policy Proof) */}
                    <div className="p-3 bg-[#1C2541] border border-[#2E3D66] rounded-xl flex items-center justify-between text-[11px]">
                      <div className="flex items-center space-x-2">
                        <Lock className="w-4 h-4 text-emerald-400" />
                        <div>
                          <span className="text-white font-bold block">Sanitized Proxy Stream Manifest</span>
                          <span className="text-slate-400 font-mono text-[10px]">
                            {streamInfo.sanitized_stream_url}
                          </span>
                        </div>
                      </div>
                      <span className="text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
                        Zero Credentials Exposed
                      </span>
                    </div>

                    {/* Camera Health & Quota Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div className="p-2.5 bg-[#1C2541] rounded-xl border border-[#2E3D66]">
                        <span className="text-[10px] text-slate-400 block uppercase">Stream State</span>
                        <strong className="text-emerald-400 font-mono text-sm">{streamInfo.stream_status}</strong>
                      </div>
                      <div className="p-2.5 bg-[#1C2541] rounded-xl border border-[#2E3D66]">
                        <span className="text-[10px] text-slate-400 block uppercase">AI Detection</span>
                        <strong className="text-cyan-300 font-mono text-sm">{streamInfo.ai_processing_status}</strong>
                      </div>
                      <div className="p-2.5 bg-[#1C2541] rounded-xl border border-[#2E3D66]">
                        <span className="text-[10px] text-slate-400 block uppercase">Storage Retention</span>
                        <strong className="text-white font-mono text-sm">{selectedCamera.retention_days} Days</strong>
                      </div>
                      <div className="p-2.5 bg-[#1C2541] rounded-xl border border-[#2E3D66]">
                        <span className="text-[10px] text-slate-400 block uppercase">Audit Logging</span>
                        <strong className="text-emerald-400 font-mono text-sm">ENFORCED</strong>
                      </div>
                    </div>
                  </div>
                )}

                {/* Tab 2: Recent Detections */}
                {activeTab === 'detections' && (
                  <div className="space-y-3">
                    {recentActivity?.recent_detections?.length === 0 ? (
                      <EmptyState
                        title="No Detections Yet"
                        description="This camera has not recorded any vehicle detection events recently."
                      />
                    ) : (
                      <div className="divide-y divide-[#2E3D66] max-h-64 overflow-y-auto">
                        {recentActivity?.recent_detections?.map((det: any) => (
                          <div key={det.id} className="py-2 flex items-center justify-between text-xs">
                            <div className="flex items-center space-x-2">
                              {det.cropped_plate_url ? (
                                <img
                                  src={det.cropped_plate_url}
                                  alt="Plate Crop"
                                  className="w-16 h-7 object-cover rounded border border-[#2E3D66]"
                                />
                              ) : (
                                <div className="w-16 h-7 bg-slate-800 rounded border border-[#2E3D66] flex items-center justify-center font-mono font-bold text-[10px] text-cyan-300">
                                  {det.plate_number}
                                </div>
                              )}
                              <div>
                                <span className="font-mono font-bold text-white block">{det.plate_number}</span>
                                <span className="text-[10px] text-slate-400">
                                  {det.vehicle_type} • {det.confidence}% Conf
                                </span>
                              </div>
                            </div>
                            <div className="text-right">
                              <Badge variant={det.gate_type === 'ENTRY' ? 'info' : 'purple'} size="sm">
                                {det.gate_type}
                              </Badge>
                              <span className="text-[10px] text-slate-400 block mt-0.5">
                                {new Date(det.timestamp).toLocaleTimeString()}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 3: Diagnostics & Tickets */}
                {activeTab === 'diagnostics' && (
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                      Related Incident Tickets
                    </h4>
                    {recentActivity?.issue_tickets?.length === 0 ? (
                      <p className="text-slate-400 text-xs italic">No open issue tickets on file for this unit.</p>
                    ) : (
                      <div className="space-y-2">
                        {recentActivity?.issue_tickets?.map((tck: any) => (
                          <div key={tck.id} className="p-2.5 bg-[#1C2541] rounded-xl border border-[#2E3D66] flex justify-between items-center text-xs">
                            <div>
                              <span className="font-mono text-cyan-300 font-bold text-[11px] block">{tck.ticket_number}</span>
                              <strong className="text-white">{tck.title}</strong>
                            </div>
                            <Badge variant={tck.status === 'RESOLVED' ? 'success' : 'warning'} size="sm">
                              {tck.status}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Operator Actions Bar */}
                <div className="pt-3 border-t border-[#2E3D66] flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <span className="text-slate-400 font-semibold">Change Status:</span>
                    {['ONLINE', 'DEGRADED', 'OFFLINE'].map((st) => (
                      <button
                        key={st}
                        onClick={() => handleStatusChange(selectedCamera.id, st)}
                        className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold transition ${
                          selectedCamera.status === st
                            ? 'bg-slate-700 text-white border-slate-500'
                            : 'bg-[#1C2541] border-[#2E3D66] text-slate-400 hover:text-white'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => {
                        setExportCamera(selectedCamera);
                        const now = new Date();
                        const past = new Date(now.getTime() - 2 * 60 * 60 * 1000);
                        setExportStartTime(past.toISOString().slice(0, 16));
                        setExportEndTime(now.toISOString().slice(0, 16));
                        setExportReason('');
                        setExportResult(null);
                        setIsExportOpen(true);
                      }}
                      className="px-3 py-1.5 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 rounded-xl font-bold flex items-center space-x-1.5 transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Footage Clip</span>
                    </button>
                  </div>
                </div>
              </>
            ) : null}
          </div>
        )}
      </Modal>

      {/* Modal 2: Footage Export Modal */}
      <Modal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        title={exportCamera ? `Export Footage: ${exportCamera.name}` : 'Export CCTV Footage'}
        maxWidth="md"
      >
        <form onSubmit={handleExportFootage} className="space-y-4 text-xs">
          <div className="p-3 bg-cyan-950/30 border border-cyan-500/30 rounded-xl text-slate-300 space-y-1">
            <div className="flex items-center space-x-1.5 text-cyan-400 font-bold">
              <ShieldCheck className="w-4 h-4" />
              <span>Chain of Custody & Audit Compliance</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              All footage extractions are watermarked with an immutable SHA-256 digital signature and logged into the campus security audit register.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Start Timestamp *
              </label>
              <input
                type="datetime-local"
                required
                value={exportStartTime}
                onChange={(e) => setExportStartTime(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                End Timestamp *
              </label>
              <input
                type="datetime-local"
                required
                value={exportEndTime}
                onChange={(e) => setExportEndTime(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Documented Purpose / Justification * (Mandatory)
            </label>
            <textarea
              required
              rows={3}
              placeholder="e.g. Traffic incident investigation / Security audit review requested by Chief Proctor"
              value={exportReason}
              onChange={(e) => setExportReason(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          {exportResult && (
            <div className="p-3 bg-emerald-950/30 border border-emerald-500/40 rounded-xl space-y-2 text-emerald-200">
              <div className="flex items-center space-x-2 font-bold text-xs text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <span>Footage Export #{exportResult.export_id} Ready</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
                <div>Size: <strong>{exportResult.file_size_mb} MB</strong></div>
                <div>Watermark: <strong>{exportResult.digital_signature}</strong></div>
              </div>
              <p className="text-[10px] text-slate-400 italic pt-1 border-t border-emerald-500/30">
                {exportResult.retention_notice}
              </p>
            </div>
          )}

          <div className="flex justify-end space-x-3 pt-3 border-t border-[#2E3D66]">
            <button
              type="button"
              onClick={() => setIsExportOpen(false)}
              className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-semibold"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={isExporting}
              className="px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl transition disabled:opacity-50 flex items-center space-x-1.5"
            >
              <FileDown className="w-4 h-4" />
              <span>{isExporting ? 'Packaging Archive...' : 'Generate Export'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal 3: Report Device Issue */}
      <Modal
        isOpen={isReportIssueOpen}
        onClose={() => setIsReportIssueOpen(false)}
        title={issueCamera ? `Report Device Issue: ${issueCamera.name}` : 'Report Device Issue'}
        maxWidth="md"
      >
        <form onSubmit={handleSubmitDeviceIssue} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Issue Category *
              </label>
              <select
                value={issueType}
                onChange={(e) => setIssueType(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="STREAM_DOWN">Stream Offline / Video Loss</option>
                <option value="CAMERA_OFFLINE">Hardware Offline / No Heartbeat</option>
                <option value="AI_PROCESSING_ERROR">AI Vision / OCR Failure</option>
                <option value="STORAGE_FULL">NVR Storage Capacity Limit</option>
                <option value="PHYSICAL_DAMAGE">Physical Damage / Lens Glare</option>
                <option value="OTHER">Other Malfunction</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Severity Level *
              </label>
              <select
                value={issueSeverity}
                onChange={(e) => setIssueSeverity(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="LOW">Low (Minor Glitch)</option>
                <option value="MEDIUM">Medium (Requires Inspection)</option>
                <option value="HIGH">High (Gate Processing Degraded)</option>
                <option value="CRITICAL">Critical (Gate Halted / Blackout)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Issue Summary Title *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Camera lens obscured by condensation at East Gate"
              value={issueTitle}
              onChange={(e) => setIssueTitle(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Diagnostic Observations & Details *
            </label>
            <textarea
              required
              rows={3}
              placeholder="Provide symptoms, timestamps, or visual observations..."
              value={issueDescription}
              onChange={(e) => setIssueDescription(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t border-[#2E3D66]">
            <button
              type="button"
              onClick={() => setIsReportIssueOpen(false)}
              className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmittingIssue}
              className="px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl transition disabled:opacity-50"
            >
              {isSubmittingIssue ? 'Registering Ticket...' : 'Submit Issue Ticket'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

function round(val: number): number {
  return Math.round(val * 10) / 10;
}
