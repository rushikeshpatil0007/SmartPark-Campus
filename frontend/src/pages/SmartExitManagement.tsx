import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { Badge } from '../components/common/Badge';
import { Modal } from '../components/common/Modal';
import { LoadingState } from '../components/common/LoadingState';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import {
  Scan, CheckCircle2, AlertCircle, ShieldAlert,
  ArrowRight, Radio, CreditCard, Lock, Unlock, PlayCircle,
  FileText, Sliders, RefreshCw, AlertTriangle, ShieldCheck,
  Check, Edit3, Clock, Users, ArrowUpRight, Flame
} from 'lucide-react';

export const SmartExitManagement: React.FC = () => {
  // Fastag & Manual Exit Validation
  const [plateInput, setPlateInput] = useState('');
  const [selectedGate, setSelectedGate] = useState('North Gate Fastag Exit');
  const [isSearching, setIsSearching] = useState(false);
  const [validationResult, setValidationResult] = useState<any>(null);

  // Boom barrier actuator state
  const [barrierStatus, setBarrierStatus] = useState<'DOWN' | 'UP' | 'EMERGENCY_HELD'>('DOWN');
  const [isControllingBarrier, setIsControllingBarrier] = useState(false);

  // AI Exit Sequencing Plan State
  const [latestPlan, setLatestPlan] = useState<any>(null);
  const [clearingStatus, setClearingStatus] = useState<any>(null);
  const [routeConditions, setRouteConditions] = useState<any[]>([]);
  const [timetable, setTimetable] = useState<any[]>([]);
  const [isLoadingPlan, setIsLoadingPlan] = useState(true);
  const [isActionInProgress, setIsActionInProgress] = useState(false);

  // Modals
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [showReportModal, setShowReportModal] = useState(false);
  const [endOfDayReport, setEndOfDayReport] = useState<any>(null);
  const [showInitiateModal, setShowInitiateModal] = useState(false);
  const [initiatePlannedTime, setInitiatePlannedTime] = useState('18:00');
  const [initiateEventName, setInitiateEventName] = useState('Standard Campus Evening Departure');
  const [initiateNotes, setInitiateNotes] = useState('');

  const { canManageParking } = useAuth();
  const { addToast } = useNotification();

  const fetchPlanAndTelemetry = async () => {
    try {
      const [planRes, routesRes, timetableRes] = await Promise.all([
        api.get('/smart-exit/plans/latest'),
        api.get('/smart-exit/routes'),
        api.get('/smart-exit/timetable'),
      ]);

      setLatestPlan(planRes.data);
      setRouteConditions(routesRes.data);
      setTimetable(timetableRes.data);

      if (planRes.data?.id) {
        const statusRes = await api.get(`/smart-exit/plans/${planRes.data.id}/clearing-status`);
        setClearingStatus(statusRes.data);
      }
    } catch (err) {
      console.error('Error fetching smart exit telemetry:', err);
    } finally {
      setIsLoadingPlan(false);
    }
  };

  useEffect(() => {
    fetchPlanAndTelemetry();
    const interval = setInterval(fetchPlanAndTelemetry, 15000); // 15s refresh
    return () => clearInterval(interval);
  }, []);

  // 1. Fastag & Plate Exit Clearance
  const handleValidateExit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plateInput.trim()) return;

    setIsSearching(true);
    try {
      const res = await api.post('/smart-exit/validate', {
        plate_number: plateInput.trim().toUpperCase(),
        gate_name: selectedGate,
      });
      setValidationResult(res.data);
      if (res.data.can_exit) {
        addToast({
          type: 'success',
          title: 'Exit Validated',
          message: `${plateInput.toUpperCase()} cleared for departure. Fastag verified.`,
        });
      } else if (res.data.found) {
        addToast({
          type: 'warning',
          title: 'Payment Required',
          message: `Fee of ₹${res.data.calculated_fee} due for ${res.data.duration_minutes} minutes.`,
        });
      } else {
        addToast({
          type: 'error',
          title: 'No Active Session',
          message: res.data.message,
        });
      }
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Validation Failed',
        message: err.response?.data?.detail || 'Error validating exit.',
      });
    } finally {
      setIsSearching(false);
    }
  };

  // 2. Barrier Actuators
  const handleBarrierAction = async (action: 'OPEN' | 'CLOSE' | 'EMERGENCY_HOLD') => {
    setIsControllingBarrier(true);
    try {
      await api.post('/smart-exit/barrier-control', {
        gate_name: selectedGate,
        action,
        reason: `Operator command from Smart Exit Console`,
      });

      if (action === 'OPEN') setBarrierStatus('UP');
      else if (action === 'CLOSE') setBarrierStatus('DOWN');
      else setBarrierStatus('EMERGENCY_HELD');

      addToast({
        type: action === 'EMERGENCY_HOLD' ? 'error' : 'info',
        title: `Gate Barrier [${action}] Executed`,
        message: `Command sent to ${selectedGate} controller with audit log.`,
      });
    } catch {
      addToast({ type: 'error', title: 'Barrier Error', message: 'Could not send barrier command.' });
    } finally {
      setIsControllingBarrier(false);
    }
  };

  // 3. Initiate New Exit Plan
  const handleInitiatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsActionInProgress(true);
    try {
      const now = new Date();
      const [h, m] = initiatePlannedTime.split(':').map(Number);
      const plannedDate = new Date();
      plannedDate.setHours(h, m, 0, 0);

      const res = await api.post('/smart-exit/plans/initiate', {
        planned_clearing_time: plannedDate.toISOString(),
        timetable_event: initiateEventName,
        notes: initiateNotes,
      });

      addToast({
        type: 'success',
        title: 'Exit Plan Generated',
        message: `Plan '${res.data.plan_code}' generated. Awaiting staff review.`,
      });
      setShowInitiateModal(false);
      fetchPlanAndTelemetry();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Plan Generation Failed',
        message: err.response?.data?.detail || 'Could not generate exit sequence.',
      });
    } finally {
      setIsActionInProgress(false);
    }
  };

  // 4. Staff Approval
  const handleApprovePlan = async () => {
    if (!latestPlan) return;
    setIsActionInProgress(true);
    try {
      const res = await api.post(`/smart-exit/plans/${latestPlan.id}/approve`);
      addToast({
        type: 'success',
        title: 'Exit Sequence Approved',
        message: res.data.message,
      });
      fetchPlanAndTelemetry();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Approval Error',
        message: err.response?.data?.detail || 'Could not approve exit plan.',
      });
    } finally {
      setIsActionInProgress(false);
    }
  };

  // 5. Dynamic Recalculation
  const handleRecalculatePlan = async () => {
    if (!latestPlan) return;
    setIsActionInProgress(true);
    try {
      const res = await api.post(`/smart-exit/plans/${latestPlan.id}/recalculate`);
      addToast({
        type: 'info',
        title: 'Sequence Recalculated',
        message: res.data.message,
      });
      fetchPlanAndTelemetry();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Recalculation Failed',
        message: err.response?.data?.detail || 'Could not recalculate plan.',
      });
    } finally {
      setIsActionInProgress(false);
    }
  };

  // 6. Manual Override
  const handleManualOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!latestPlan || !overrideReason.trim()) {
      addToast({ type: 'warning', title: 'Reason Required', message: 'A documented justification is mandatory.' });
      return;
    }

    setIsActionInProgress(true);
    try {
      // Create a modified copy of phases (e.g. inverted sequence or adjusted throttle)
      const reversed = [...latestPlan.phases].reverse().map((p, idx) => ({
        ...p,
        phase_number: idx + 1,
        phase_name: `Phase ${idx + 1}: (Overridden Order) ${p.phase_name.split(':')[1] || ''}`,
      }));

      const res = await api.post(`/smart-exit/plans/${latestPlan.id}/override`, {
        modified_phases: reversed,
        override_reason: overrideReason.trim(),
      });

      addToast({
        type: 'warning',
        title: 'Sequence Overridden',
        message: `Plan overridden. Reason recorded in audit trail.`,
      });
      setShowOverrideModal(false);
      setOverrideReason('');
      fetchPlanAndTelemetry();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Override Failed',
        message: err.response?.data?.detail || 'Could not override sequence.',
      });
    } finally {
      setIsActionInProgress(false);
    }
  };

  // 7. Toggle Route Condition (Test real-time AI safety reaction)
  const handleToggleLaneBlock = async (route: any) => {
    try {
      await api.put(`/smart-exit/routes/${route.id}`, {
        is_lane_blocked: !route.is_lane_blocked,
        block_reason: !route.is_lane_blocked ? 'Simulated lane obstruction for safety testing' : null,
      });
      addToast({
        type: !route.is_lane_blocked ? 'warning' : 'success',
        title: 'Route Condition Updated',
        message: `${route.route_name}: Lane ${!route.is_lane_blocked ? 'BLOCKED' : 'UNBLOCKED'}.`,
      });
      fetchPlanAndTelemetry();
    } catch {
      addToast({ type: 'error', title: 'Route Update Failed', message: 'Could not toggle route.' });
    }
  };

  // 8. Open End-of-Day Report
  const handleOpenReport = async () => {
    if (!latestPlan) return;
    try {
      const res = await api.get(`/smart-exit/plans/${latestPlan.id}/report`);
      setEndOfDayReport(res.data);
      setShowReportModal(true);
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Report Error',
        message: err.response?.data?.detail || 'Could not load End-of-Day report.',
      });
    }
  };

  if (isLoadingPlan) {
    return <LoadingState message="Loading Smart Exit and AI Sequencing Engine..." />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center space-x-2">
            <span>AI Smart Exit & Departure Coordination</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Zone-based egress sequencing, route capacity limits, pedestrian separation & staff approval controls
          </p>
        </div>

        <div className="flex items-center space-x-2 self-start sm:self-auto">
          {latestPlan && (
            <button
              onClick={handleOpenReport}
              className="flex items-center space-x-1.5 px-3 py-2 bg-[#1C2541] hover:bg-[#253256] text-cyan-300 border border-[#2E3D66] rounded-xl text-xs font-semibold transition"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>End-of-Day Report</span>
            </button>
          )}

          {canManageParking && (
            <button
              onClick={() => setShowInitiateModal(true)}
              className="flex items-center space-x-1.5 px-3.5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs transition"
            >
              <PlayCircle className="w-4 h-4" />
              <span>Initiate EOD Analysis</span>
            </button>
          )}
        </div>
      </div>

      {/* CORE FEATURE: AI END-OF-DAY SMART EXIT SEQUENCING DASHBOARD */}
      {latestPlan && (
        <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg space-y-5">
          {/* Plan Status Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#2E3D66]">
            <div>
              <div className="flex items-center space-x-2 mb-1">
                <span className="text-xs text-slate-400 uppercase font-bold tracking-wider">
                  Active Sequence Plan:
                </span>
                <span className="text-sm font-mono font-bold text-white">{latestPlan.plan_code}</span>
                <Badge
                  variant={
                    latestPlan.status === 'APPROVED'
                      ? 'success'
                      : latestPlan.status === 'OVERRIDDEN'
                      ? 'warning'
                      : latestPlan.status === 'PENDING_APPROVAL'
                      ? 'danger'
                      : 'info'
                  }
                >
                  {latestPlan.status}
                </Badge>
                <Badge
                  variant={
                    latestPlan.safety_status === 'SAFE'
                      ? 'success'
                      : latestPlan.safety_status === 'CAUTION'
                      ? 'warning'
                      : 'danger'
                  }
                  size="sm"
                >
                  ROUTE SAFETY: {latestPlan.safety_status}
                </Badge>
              </div>
              <p className="text-xs text-slate-300">{latestPlan.reasoning_summary}</p>
            </div>

            {/* Actions: Approve / Override / Recalculate */}
            {canManageParking && (
              <div className="flex items-center space-x-2 self-start sm:self-auto">
                <button
                  onClick={handleRecalculatePlan}
                  disabled={isActionInProgress}
                  className="flex items-center space-x-1.5 px-3 py-2 bg-[#1C2541] hover:bg-[#253256] text-slate-200 border border-[#2E3D66] rounded-xl text-xs font-semibold transition"
                  title="Recalculate recommendations on latest telemetry"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isActionInProgress ? 'animate-spin text-cyan-400' : ''}`} />
                  <span>Recalculate</span>
                </button>

                <button
                  onClick={() => setShowOverrideModal(true)}
                  disabled={isActionInProgress}
                  className="flex items-center space-x-1.5 px-3 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded-xl text-xs font-bold transition"
                  title="Manual security override"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Manual Override</span>
                </button>

                {latestPlan.status === 'PENDING_APPROVAL' && (
                  <button
                    onClick={handleApprovePlan}
                    disabled={isActionInProgress}
                    className="flex items-center space-x-1.5 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl text-xs transition"
                  >
                    <Check className="w-4 h-4" />
                    <span>Approve & Activate Plan</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Post-Clearing Overstay Vehicle Tracking Banner */}
          {clearingStatus && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-[#121A30] p-4 rounded-xl border border-[#2E3D66] text-xs">
              <div>
                <span className="text-[10px] text-slate-400 block uppercase font-semibold">Scheduled Clearing Window</span>
                <strong className="text-white text-sm">
                  {new Date(clearingStatus.planned_clearing_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </strong>
                <span className="text-[10px] text-slate-500 block">
                  {clearingStatus.is_past_clearing_time ? '(Window Closed)' : '(Window Active)'}
                </span>
              </div>

              <div>
                <span className="text-[10px] text-slate-400 block uppercase font-semibold">Total Vehicles at Start</span>
                <strong className="text-white text-sm font-mono">{clearingStatus.total_at_initiation}</strong>
                <span className="text-[10px] text-emerald-400 block">
                  Cleared: {clearingStatus.vehicles_cleared} ({clearingStatus.clearing_progress_pct}%)
                </span>
              </div>

              <div>
                <span className="text-[10px] text-slate-400 block uppercase font-semibold">Remaining Inside Campus</span>
                <strong className="text-cyan-300 text-sm font-mono">{clearingStatus.vehicles_remaining}</strong>
                <span className="text-[10px] text-slate-400 block">Active sessions</span>
              </div>

              <div>
                <span className="text-[10px] text-slate-400 block uppercase font-semibold">Overstay Past Planned Time</span>
                <strong
                  className={`text-sm font-mono ${
                    clearingStatus.overstay_count_post_planned_time > 0 ? 'text-rose-400' : 'text-slate-400'
                  }`}
                >
                  {clearingStatus.overstay_count_post_planned_time} vehicles
                </strong>
                <span className="text-[10px] text-slate-500 block">
                  {clearingStatus.overstay_count_post_planned_time > 0 ? 'Requires security sweep' : 'Within schedule'}
                </span>
              </div>
            </div>
          )}

          {/* Proposed Exit Sequence Phases Cards */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center space-x-1.5">
                <ShieldCheck className="w-4 h-4 text-cyan-400" />
                <span>AI Recommended Phased Exit Order</span>
              </h4>
              <span className="text-[11px] text-slate-400">
                Safety Verified • No Unsafe Routes • Neutral Vehicle Bias
              </span>
            </div>

            <div className="space-y-3">
              {latestPlan.phases?.map((p: any) => (
                <div
                  key={p.phase_number}
                  className={`p-4 rounded-xl border transition ${
                    p.safety_status === 'SAFE'
                      ? 'bg-[#1C2541] border-[#2E3D66]'
                      : p.safety_status === 'CAUTION'
                      ? 'bg-amber-500/10 border-amber-500/30'
                      : 'bg-rose-500/10 border-rose-500/40'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                    <div className="flex items-center space-x-2">
                      <span className="px-2 py-0.5 rounded-md bg-[#121A30] text-cyan-400 font-mono font-bold text-xs border border-[#2E3D66]">
                        {p.phase_name}
                      </span>
                      <Badge
                        variant={
                          p.safety_status === 'SAFE'
                            ? 'success'
                            : p.safety_status === 'CAUTION'
                            ? 'warning'
                            : 'danger'
                        }
                        size="sm"
                      >
                        {p.safety_status}
                      </Badge>
                      <span className="text-xs text-slate-400">
                        Throttle: <strong>{p.recommended_throttle_cars_per_min} cars/min</strong>
                      </span>
                    </div>

                    <div className="flex items-center space-x-3 text-xs text-slate-300">
                      <span>Est. Duration: <strong>{p.estimated_duration_minutes} mins</strong></span>
                      <span className="text-slate-500">|</span>
                      <span>Vehicles: <strong>{p.vehicle_count} ({p.cars_count} cars, {p.bikes_count} bikes)</strong></span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-300 mb-2 leading-relaxed bg-[#121A30]/60 p-2.5 rounded-lg border border-[#2E3D66]/50">
                    <strong className="text-cyan-300">AI Reasoning:</strong> {p.reasoning}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="text-slate-400 font-semibold">Affected Zones:</span>
                    {p.target_zones?.map((z: string, idx: number) => (
                      <span key={idx} className="px-2 py-0.5 bg-[#121A30] text-slate-300 rounded font-medium border border-[#2E3D66]">
                        {z}
                      </span>
                    ))}
                    <span className="text-slate-400 font-semibold ml-2">Egress Gates:</span>
                    {p.designated_gates?.map((g: string, idx: number) => (
                      <span key={idx} className="px-2 py-0.5 bg-cyan-500/10 text-cyan-300 rounded font-medium border border-cyan-500/20">
                        {g}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Interactive Route Conditions & Safety Checks */}
      <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white tracking-wide flex items-center space-x-2">
              <Radio className="w-4 h-4 text-cyan-400" />
              <span>Campus Route Conditions & Safety Interlocks</span>
            </h3>
            <p className="text-xs text-slate-400">
              Live capacity limits, pedestrian crossings & lane block safety locks. Toggle to test AI dynamic resequencing:
            </p>
          </div>
          <span className="text-[11px] text-slate-400">
            Constraint: Blocked routes are never automatically released
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {routeConditions.map((r) => (
            <div
              key={r.id}
              className={`p-3.5 rounded-xl border transition flex flex-col justify-between ${
                r.is_lane_blocked
                  ? 'bg-rose-500/10 border-rose-500/40'
                  : r.pedestrian_crossing_active
                  ? 'bg-amber-500/10 border-amber-500/30'
                  : 'bg-[#1C2541] border-[#2E3D66]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-white truncate mr-1">{r.route_name}</span>
                  <Badge variant={r.is_lane_blocked ? 'danger' : 'success'} size="sm">
                    {r.is_lane_blocked ? 'BLOCKED' : 'CLEAR'}
                  </Badge>
                </div>

                <div className="space-y-1 text-xs text-slate-300 my-2">
                  <div>Feeds: <strong>{r.target_gate}</strong></div>
                  <div>Capacity: <strong>{r.capacity_vehicles_per_min} vehicles/min</strong></div>
                  <div className="flex items-center space-x-1.5">
                    <span>Pedestrians:</span>
                    <span
                      className={`font-semibold ${
                        r.pedestrian_volume === 'HIGH' ? 'text-amber-400' : 'text-slate-400'
                      }`}
                    >
                      {r.pedestrian_volume} {r.pedestrian_crossing_active ? '(Active Crossing)' : ''}
                    </span>
                  </div>
                  {r.block_reason && (
                    <div className="text-[11px] text-rose-300 font-medium">
                      Reason: {r.block_reason}
                    </div>
                  )}
                </div>
              </div>

              {canManageParking && (
                <div className="pt-2.5 border-t border-[#2E3D66] flex justify-end">
                  <button
                    onClick={() => handleToggleLaneBlock(r)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                      r.is_lane_blocked
                        ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                        : 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                    }`}
                  >
                    {r.is_lane_blocked ? 'Clear Route Lane' : 'Report Obstruction'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* College Dismissal Timetable Reference */}
      <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg space-y-3">
        <h3 className="text-sm font-bold text-white tracking-wide flex items-center space-x-2">
          <Clock className="w-4 h-4 text-cyan-400" />
          <span>Configured College Dismissal Schedule</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {timetable.map((t) => (
            <div key={t.id} className="p-3 bg-[#1C2541] rounded-xl border border-[#2E3D66] text-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-white text-sm font-mono text-cyan-300">{t.dismissal_time}</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-[#121A30] text-slate-400 font-semibold">
                  ~{t.expected_exit_volume} cars
                </span>
              </div>
              <div className="font-medium text-slate-200 mb-1">{t.department_or_batch}</div>
              <p className="text-[11px] text-slate-400">{t.notes}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Gate Checkout & Barrier Hardware Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Outbound Plate / Fastag Checkout */}
        <div className="lg:col-span-2 bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#2E3D66]">
            <div>
              <h3 className="text-sm font-bold text-white tracking-wide">
                Outbound Vehicle Clearance & Fastag Validation
              </h3>
              <p className="text-xs text-slate-400">Validate active parking session, duration and exit tariff</p>
            </div>
            <Scan className="w-4 h-4 text-cyan-400" />
          </div>

          <form onSubmit={handleValidateExit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <input
                  type="text"
                  placeholder="Enter License Plate (e.g., KA01MJ7788)..."
                  value={plateInput}
                  onChange={(e) => setPlateInput(e.target.value.toUpperCase())}
                  className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-4 py-2.5 text-xs font-mono font-bold text-white uppercase focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <select
                  value={selectedGate}
                  onChange={(e) => setSelectedGate(e.target.value)}
                  className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-cyan-500"
                >
                  <option value="North Gate Fastag Exit">North Gate Fastag Exit</option>
                  <option value="South Engineering Exit">South Engineering Exit</option>
                  <option value="Main Campus Exit Gate">Main Campus Exit Gate</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSearching || !plateInput.trim()}
              className="px-5 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs transition disabled:opacity-50"
            >
              {isSearching ? 'Validating Departure...' : 'Validate Exit & Check Fastag'}
            </button>
          </form>

          {/* Validation Result Box */}
          {validationResult && (
            <div
              className={`p-4 rounded-xl border text-xs space-y-2 ${
                validationResult.can_exit
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : validationResult.found
                  ? 'bg-amber-500/10 border-amber-500/30'
                  : 'bg-rose-500/10 border-rose-500/30'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-sm text-white">{validationResult.plate_number}</span>
                <Badge variant={validationResult.can_exit ? 'success' : 'danger'}>
                  {validationResult.can_exit ? 'CLEAR FOR DEPARTURE' : 'BARRIER HOLD'}
                </Badge>
              </div>

              <p className="text-slate-300">{validationResult.message}</p>

              {validationResult.found && (
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-700/50 text-[11px]">
                  <div>Duration: <strong>{validationResult.duration_minutes} mins</strong></div>
                  <div>Fee Due: <strong>₹{validationResult.calculated_fee.toFixed(2)}</strong></div>
                  <div>Payment: <strong>{validationResult.payment_status}</strong></div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Physical Barrier Actuators */}
        <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg space-y-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#2E3D66] mb-3">
              <h3 className="text-sm font-bold text-white tracking-wide">
                Boom Barrier Actuator Console
              </h3>
              <Radio className="w-4 h-4 text-cyan-400" />
            </div>

            <div className="p-3 bg-[#121A30] rounded-xl border border-[#2E3D66] text-center space-y-1 mb-4">
              <span className="text-[10px] text-slate-400 uppercase font-semibold">Current Barrier Arm State</span>
              <div
                className={`text-lg font-black tracking-wide ${
                  barrierStatus === 'UP'
                    ? 'text-emerald-400'
                    : barrierStatus === 'EMERGENCY_HELD'
                    ? 'text-rose-400'
                    : 'text-amber-400'
                }`}
              >
                {barrierStatus === 'UP' ? 'BARRIER OPEN (UP)' : barrierStatus === 'EMERGENCY_HELD' ? 'EMERGENCY LOCK' : 'BARRIER DOWN'}
              </div>
              <span className="text-[10px] text-slate-500">Controller: {selectedGate}</span>
            </div>
          </div>

          <div className="space-y-2">
            <button
              onClick={() => handleBarrierAction('OPEN')}
              disabled={isControllingBarrier}
              className="w-full py-2 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 rounded-xl font-bold text-xs transition"
            >
              Open Barrier Arm (Release)
            </button>
            <button
              onClick={() => handleBarrierAction('CLOSE')}
              disabled={isControllingBarrier}
              className="w-full py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded-xl font-bold text-xs transition"
            >
              Close Barrier Arm (Standard Lock)
            </button>
            <button
              onClick={() => handleBarrierAction('EMERGENCY_HOLD')}
              disabled={isControllingBarrier}
              className="w-full py-2 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 rounded-xl font-bold text-xs transition"
            >
              Emergency Safety Hold
            </button>
          </div>
        </div>
      </div>

      {/* Manual Override Modal */}
      <Modal
        isOpen={showOverrideModal}
        onClose={() => setShowOverrideModal(false)}
        title="Manual Security Sequence Override"
        maxWidth="md"
      >
        <form onSubmit={handleManualOverride} className="space-y-4 text-xs">
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-300 space-y-1">
            <div className="font-bold flex items-center space-x-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              <span>Mandatory Security Audit Policy</span>
            </div>
            <p className="text-[11px] text-amber-200/80">
              Manual overrides modify the AI safety sequence. A documented justification is required and will be permanently logged with your officer ID.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Documented Override Reason (Required)
            </label>
            <textarea
              rows={3}
              placeholder="e.g. VVIP convoy arriving at North Gate; prioritize South Gate egress first..."
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl p-3 text-xs text-white focus:outline-none focus:border-cyan-500"
              required
            />
          </div>

          <div className="flex justify-end space-x-2 pt-3 border-t border-[#2E3D66]">
            <button
              type="button"
              onClick={() => setShowOverrideModal(false)}
              className="px-4 py-2 bg-[#1C2541] text-slate-400 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isActionInProgress || !overrideReason.trim()}
              className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl"
            >
              Apply Override
            </button>
          </div>
        </form>
      </Modal>

      {/* Initiate EOD Analysis Modal */}
      <Modal
        isOpen={showInitiateModal}
        onClose={() => setShowInitiateModal(false)}
        title="Initiate End-of-Day Traffic Analysis"
        maxWidth="md"
      >
        <form onSubmit={handleInitiatePlan} className="space-y-4 text-xs">
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Planned Clearing Time
            </label>
            <input
              type="time"
              value={initiatePlannedTime}
              onChange={(e) => setInitiatePlannedTime(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-4 py-2 text-xs font-mono font-bold text-white focus:outline-none focus:border-cyan-500"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Timetable / Campus Event
            </label>
            <input
              type="text"
              value={initiateEventName}
              onChange={(e) => setInitiateEventName(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Operational Notes (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Special athletics event in Sports Pavilion..."
              value={initiateNotes}
              onChange={(e) => setInitiateNotes(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl p-3 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex justify-end space-x-2 pt-3 border-t border-[#2E3D66]">
            <button
              type="button"
              onClick={() => setShowInitiateModal(false)}
              className="px-4 py-2 bg-[#1C2541] text-slate-400 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isActionInProgress}
              className="px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl"
            >
              Calculate Sequence
            </button>
          </div>
        </form>
      </Modal>

      {/* End-of-Day Traffic & Clearing Report Modal */}
      <Modal
        isOpen={showReportModal}
        onClose={() => setShowReportModal(false)}
        title={endOfDayReport?.report_title || 'End-of-Day Clearing Report'}
        maxWidth="lg"
      >
        {endOfDayReport && (
          <div className="space-y-4 text-xs max-h-[75vh] overflow-y-auto pr-1">
            {/* Summary Highlights */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-[#1C2541] p-3 rounded-xl border border-[#2E3D66]">
              <div>
                <span className="text-[10px] text-slate-400 block uppercase font-semibold">Target Clearing Time</span>
                <strong className="text-white text-xs">{endOfDayReport.planned_clearing_time}</strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block uppercase font-semibold">Actual Clearing Time</span>
                <strong className="text-cyan-300 text-xs">{endOfDayReport.actual_clearing_time}</strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block uppercase font-semibold">Schedule Status</span>
                <Badge variant={endOfDayReport.clearing_delay_minutes === 0 ? 'success' : 'warning'} size="sm">
                  {endOfDayReport.efficiency_rating}
                </Badge>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block uppercase font-semibold">Peak Queue Recorded</span>
                <strong className="text-amber-400 text-xs font-mono">{endOfDayReport.peak_gate_queue_recorded} vehicles</strong>
              </div>
            </div>

            {/* AI Recommendation Audit vs Manual Override */}
            <div className="p-3 bg-[#121A30] rounded-xl border border-[#2E3D66] space-y-2">
              <span className="text-xs font-bold text-white uppercase tracking-wider block">
                Sequence Recommendations & Staff Actions
              </span>
              <div className="text-slate-300 leading-relaxed">
                Plan Code: <strong className="font-mono text-cyan-300">{endOfDayReport.plan_code}</strong> | Approved by:{' '}
                <strong className="text-emerald-400">{endOfDayReport.approved_by}</strong>
              </div>

              {endOfDayReport.override_occurred ? (
                <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-lg text-amber-200">
                  <strong>Security Override Recorded:</strong> By officer {endOfDayReport.override_details?.officer} at{' '}
                  {new Date(endOfDayReport.override_details?.timestamp).toLocaleTimeString()}. Reason: "{endOfDayReport.override_details?.reason}".
                </div>
              ) : (
                <div className="text-emerald-400 text-[11px]">
                  All AI recommendations approved and implemented without manual override.
                </div>
              )}
            </div>

            {/* Overstay Vehicle Sweep List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  Post-Clearing Overstay Vehicle List ({endOfDayReport.overstay_vehicles_sweep_list?.length} remaining)
                </span>
                <span className="text-[10px] text-slate-400">For security patrol verification</span>
              </div>

              {endOfDayReport.overstay_vehicles_sweep_list?.length === 0 ? (
                <div className="p-4 bg-emerald-500/10 text-emerald-300 rounded-xl text-center">
                  All vehicles cleared safely. Zero overstay vehicles inside campus.
                </div>
              ) : (
                <div className="max-h-40 overflow-y-auto border border-[#2E3D66] rounded-xl divide-y divide-[#2E3D66]">
                  {endOfDayReport.overstay_vehicles_sweep_list?.map((v: any, idx: number) => (
                    <div key={idx} className="p-2 bg-[#1C2541] flex items-center justify-between text-[11px]">
                      <span className="font-mono font-bold text-cyan-300">{v.plate_number}</span>
                      <span className="text-slate-300">{v.zone}</span>
                      <span className="text-slate-400">Entry: {v.entry_time} ({v.duration_minutes}m)</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="px-4 py-2 bg-[#1C2541] hover:bg-slate-700 text-white rounded-xl font-semibold"
              >
                Close Report
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
