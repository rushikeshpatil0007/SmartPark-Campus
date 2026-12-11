import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { PriorityReservation, ParkingZone, ParkingSlot } from '../types';
import { Badge } from '../components/common/Badge';
import { LoadingState } from '../components/common/LoadingState';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import {
  Star,
  Plus,
  ShieldCheck,
  Zap,
  Accessibility,
  Clock,
  XCircle,
  AlertTriangle,
  FileText,
  Search,
  ShieldAlert,
  CheckCircle2,
  Sliders,
  Phone,
  Info
} from 'lucide-react';

interface PolicyCategory {
  category: string;
  name: string;
  description: string;
  max_duration_hours: number;
  is_emergency_route: boolean;
  requires_authorization: boolean;
}

interface PriorityReportData {
  report_title: string;
  generated_at: string;
  total_priority_bays: number;
  occupied_priority_bays: number;
  priority_occupancy_pct: number;
  total_reservations: number;
  status_breakdown: Record<string, number>;
  category_breakdown: Record<string, number>;
}

interface RestrictedCheckResult {
  slot_id: number;
  slot_number: string;
  slot_type: string;
  is_restricted: boolean;
  is_authorized: boolean;
  reservation_matched: boolean;
  violation_detected: boolean;
  alert_message?: string;
}

export const PriorityParking: React.FC = () => {
  const [reservations, setReservations] = useState<PriorityReservation[]>([]);
  const [zones, setZones] = useState<ParkingZone[]>([]);
  const [slots, setSlots] = useState<ParkingSlot[]>([]);
  const [categories, setCategories] = useState<PolicyCategory[]>([]);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [isLoading, setIsLoading] = useState(true);

  // Reserve Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [zoneId, setZoneId] = useState<number>(0);
  const [slotId, setSlotId] = useState<number | ''>('');
  const [resType, setResType] = useState('FACULTY');
  const [plate, setPlate] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [endTime, setEndTime] = useState('');
  const [reason, setReason] = useState('');
  const [isEmergencyRoute, setIsEmergencyRoute] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Restricted Slot Checker Modal State
  const [isCheckerOpen, setIsCheckerOpen] = useState(false);
  const [checkerSlotId, setCheckerSlotId] = useState<number | ''>('');
  const [checkerPlate, setCheckerPlate] = useState('');
  const [isCheckingSlot, setIsCheckingSlot] = useState(false);
  const [checkResult, setCheckResult] = useState<RestrictedCheckResult | null>(null);

  // Security Override Modal State
  const [overrideReservation, setOverrideReservation] = useState<PriorityReservation | null>(null);
  const [overrideNewSlotId, setOverrideNewSlotId] = useState<number | ''>('');
  const [overrideReasonText, setOverrideReasonText] = useState('');
  const [isOverriding, setIsOverriding] = useState(false);

  // Report Modal State
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportData, setReportData] = useState<PriorityReportData | null>(null);
  const [isLoadingReport, setIsLoadingReport] = useState(false);

  const { user, canManageParking } = useAuth();
  const { addToast } = useNotification();

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [resRes, zonesRes, slotsRes, catRes] = await Promise.all([
        api.get('/priority/reservations', {
          params: {
            category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
            status: statusFilter !== 'ALL' ? statusFilter : undefined,
          },
        }),
        api.get('/zones'),
        api.get('/slots'),
        api.get('/priority/categories'),
      ]);
      setReservations(resRes.data);
      setZones(zonesRes.data);
      setSlots(slotsRes.data);
      setCategories(catRes.data);
      if (zonesRes.data.length > 0 && zoneId === 0) {
        setZoneId(zonesRes.data[0].id);
      }
    } catch (err) {
      console.error('Error fetching priority data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [categoryFilter, statusFilter]);

  const handleCreateReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plate.trim() || !driverName.trim() || !endTime) return;

    // Safety Interlock check on frontend
    if ((resType === 'EMERGENCY' || isEmergencyRoute) && user?.role !== 'admin' && user?.role !== 'security') {
      addToast({
        type: 'error',
        title: 'Safety Policy Violation',
        message: 'Only security & campus emergency personnel can authorize emergency bays and routes.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.post('/priority/reservations', {
        zone_id: zoneId,
        slot_id: slotId ? Number(slotId) : undefined,
        reservation_type: resType,
        plate_number: plate.trim().toUpperCase(),
        driver_name: driverName.trim(),
        driver_phone: driverPhone.trim() || undefined,
        end_time: new Date(endTime).toISOString(),
        reason,
        is_emergency_route: isEmergencyRoute,
      });
      addToast({
        type: 'success',
        title: 'Priority Bay Secured',
        message: res.data.message,
      });
      setIsModalOpen(false);
      resetForm();
      loadData();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Reservation Denied',
        message: err.response?.data?.detail || 'Could not reserve bay.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelReservation = async (id: number) => {
    if (!window.confirm('Are you sure you want to release this priority reservation?')) return;
    try {
      await api.delete(`/priority/reservations/${id}`);
      addToast({ type: 'info', title: 'Reservation Cancelled', message: 'Bay returned to pool.' });
      loadData();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Failed',
        message: err.response?.data?.detail || 'Could not cancel reservation.',
      });
    }
  };

  const handleCheckRestrictedSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkerSlotId || !checkerPlate.trim()) return;

    setIsCheckingSlot(true);
    setCheckResult(null);
    try {
      const res = await api.post('/priority/check-restricted-slot', {
        slot_id: Number(checkerSlotId),
        detected_plate: checkerPlate.trim().toUpperCase(),
      });
      setCheckResult(res.data);
      if (res.data.violation_detected) {
        addToast({
          type: 'error',
          title: 'Violation Alert Dispatched',
          message: res.data.alert_message || 'Unauthorized vehicle occupies restricted bay!',
        });
      } else {
        addToast({
          type: 'success',
          title: 'Authorized Parking',
          message: 'Vehicle matches registered reservation/privileges.',
        });
      }
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Verification Failed',
        message: err.response?.data?.detail || 'Could not verify bay occupancy.',
      });
    } finally {
      setIsCheckingSlot(false);
    }
  };

  const handleApplyOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideReservation || !overrideReasonText.trim()) return;

    setIsOverriding(true);
    try {
      const res = await api.post(`/priority/reservations/${overrideReservation.id}/override`, {
        new_slot_id: overrideNewSlotId ? Number(overrideNewSlotId) : undefined,
        override_reason: overrideReasonText.trim(),
      });
      addToast({
        type: 'success',
        title: 'Override Applied',
        message: res.data.message,
      });
      setOverrideReservation(null);
      setOverrideReasonText('');
      setOverrideNewSlotId('');
      loadData();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Override Failed',
        message: err.response?.data?.detail || 'Could not apply manual override.',
      });
    } finally {
      setIsOverriding(false);
    }
  };

  const handleOpenReport = async () => {
    setIsReportOpen(true);
    setIsLoadingReport(true);
    try {
      const res = await api.get('/priority/report');
      setReportData(res.data);
    } catch (err) {
      console.error('Error fetching priority report:', err);
      addToast({ type: 'error', title: 'Error', message: 'Could not load compliance report.' });
    } finally {
      setIsLoadingReport(false);
    }
  };

  const resetForm = () => {
    setPlate('');
    setDriverName('');
    setDriverPhone('');
    setEndTime('');
    setReason('');
    setSlotId('');
    setIsEmergencyRoute(false);
  };

  const getCategoryBadgeVariant = (category: string) => {
    switch (category) {
      case 'EMERGENCY':
        return 'danger';
      case 'ACCESSIBLE':
        return 'warning';
      case 'FACULTY':
        return 'purple';
      case 'VISITOR':
        return 'info';
      case 'GENERAL':
      default:
        return 'gray';
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center space-x-2">
            <span>Priority Parking & Reserved Bays</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Campus policy bay allocation: Accessible, Emergency Medical, Faculty Deans, Dignitaries & General reservations
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Compliance Report Button */}
          <button
            onClick={handleOpenReport}
            className="flex items-center space-x-1.5 px-3 py-2 bg-[#1C2541] hover:bg-[#253258] text-slate-200 border border-[#2E3D66] font-semibold rounded-xl text-xs transition"
          >
            <FileText className="w-4 h-4 text-cyan-400" />
            <span>Compliance Report</span>
          </button>

          {/* Restricted Slot Checker Button */}
          <button
            onClick={() => {
              setCheckResult(null);
              setIsCheckerOpen(true);
            }}
            className="flex items-center space-x-1.5 px-3 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 font-semibold rounded-xl text-xs transition"
          >
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            <span>Check Restricted Bay</span>
          </button>

          {/* Reserve Priority Bay Button */}
          <button
            onClick={() => {
              if (user) {
                setDriverName(user.full_name);
                setDriverPhone(user.phone_number || '');
                setPlate(user.vehicle_number || '');
              }
              setIsModalOpen(true);
            }}
            className="flex items-center space-x-1.5 px-3.5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs shadow-md transition"
          >
            <Plus className="w-4 h-4" />
            <span>Reserve Priority Bay</span>
          </button>
        </div>
      </div>

      {/* Campus Policy Quick Reference */}
      <div className="p-4 bg-[#161F38] border border-[#2E3D66] rounded-2xl">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">Campus Priority Allocation Categories</h3>
          </div>
          <span className="text-[11px] text-slate-400">Strict Enforcement Active</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5">
          {categories.map((c) => (
            <div
              key={c.category}
              className={`p-3 rounded-xl border text-xs flex flex-col justify-between ${
                c.category === 'EMERGENCY'
                  ? 'bg-rose-950/20 border-rose-500/30 text-rose-200'
                  : c.category === 'ACCESSIBLE'
                  ? 'bg-amber-950/20 border-amber-500/30 text-amber-200'
                  : c.category === 'FACULTY'
                  ? 'bg-purple-950/20 border-purple-500/30 text-purple-200'
                  : 'bg-[#1C2541] border-[#2E3D66] text-slate-300'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-white">{c.category}</span>
                  {c.is_emergency_route && (
                    <span className="px-1.5 py-0.5 text-[9px] bg-rose-500/20 text-rose-400 border border-rose-500/40 rounded font-bold uppercase">
                      Emergency
                    </span>
                  )}
                </div>
                <p className="text-[11px] opacity-80 leading-snug line-clamp-2">{c.description}</p>
              </div>
              <div className="mt-2 pt-2 border-t border-white/10 text-[10px] flex justify-between font-mono">
                <span>Max: {c.max_duration_hours}h</span>
                <span>{c.requires_authorization ? 'Permit Req' : 'Open'}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3 bg-[#161F38] border border-[#2E3D66] rounded-2xl text-xs">
        <div className="flex items-center space-x-2 overflow-x-auto w-full sm:w-auto">
          <span className="font-semibold text-slate-400 shrink-0">Category:</span>
          {['ALL', 'ACCESSIBLE', 'EMERGENCY', 'FACULTY', 'VISITOR', 'GENERAL'].map((t) => (
            <button
              key={t}
              onClick={() => setCategoryFilter(t)}
              className={`px-3 py-1.5 rounded-xl border font-semibold whitespace-nowrap transition ${
                categoryFilter === t
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                  : 'bg-[#1C2541] border-[#2E3D66] text-slate-400 hover:text-white'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex items-center space-x-2 shrink-0">
          <span className="font-semibold text-slate-400">Status:</span>
          {['ALL', 'ACTIVE', 'EXPIRED', 'CANCELLED'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition ${
                statusFilter === st
                  ? 'bg-slate-700 text-white border-slate-500'
                  : 'bg-[#1C2541] border-[#2E3D66] text-slate-400 hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Reservations Grid */}
      <div className="space-y-4">
        {isLoading ? (
          <LoadingState message="Fetching active priority reservations..." />
        ) : reservations.length === 0 ? (
          <EmptyState
            title="No Matching Priority Reservations"
            description="There are currently no priority parking reservations matching your filter criteria."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {reservations.map((res) => (
              <div
                key={res.id}
                className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg flex flex-col justify-between hover:border-slate-500 transition"
              >
                <div>
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center space-x-2">
                      <div className="p-2 bg-purple-500/10 border border-purple-500/30 rounded-xl text-purple-400">
                        {res.reservation_type === 'ACCESSIBLE' ? (
                          <Accessibility className="w-5 h-5 text-amber-400" />
                        ) : res.reservation_type === 'EMERGENCY' ? (
                          <AlertTriangle className="w-5 h-5 text-rose-400" />
                        ) : (
                          <Star className="w-5 h-5 text-purple-400" />
                        )}
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-white">{res.driver_name}</h4>
                        <div className="flex items-center space-x-2">
                          <span className="text-xs font-mono font-bold text-cyan-300">{res.plate_number}</span>
                          {res.driver_phone && (
                            <span className="text-[11px] text-slate-400 flex items-center space-x-0.5">
                              <Phone className="w-3 h-3 text-slate-500" />
                              <span>{res.driver_phone}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end space-y-1">
                      <Badge variant={getCategoryBadgeVariant(res.reservation_type) as any}>
                        {res.reservation_type}
                      </Badge>
                      {res.is_emergency_route && (
                        <span className="text-[9px] font-bold text-rose-400 bg-rose-500/10 px-1.5 py-0.5 rounded border border-rose-500/30">
                          EMERGENCY ROUTE
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs text-slate-300 bg-[#1C2541] p-3 rounded-xl border border-[#2E3D66] mb-3">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Reserved Bay</span>
                      <strong className="text-white font-mono">{res.slot_number || 'Zone Bay Auto-Assigned'}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Zone</span>
                      <strong className="text-cyan-300">{res.zone_name || `Zone #${res.zone_id}`}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Valid Until</span>
                      <strong
                        className={
                          res.status === 'EXPIRED'
                            ? 'text-rose-400 line-through'
                            : 'text-emerald-400'
                        }
                      >
                        {new Date(res.end_time).toLocaleString()}
                      </strong>
                    </div>
                  </div>

                  {res.reason && (
                    <p className="text-xs text-slate-400 italic mb-2">
                      Purpose: {res.reason}
                    </p>
                  )}

                  {res.override_reason && (
                    <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-lg text-[11px] text-amber-300 mb-2">
                      <span className="font-bold">Manual Override:</span> {res.override_reason}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[#2E3D66] flex items-center justify-between text-xs">
                  <Badge
                    variant={
                      res.status === 'ACTIVE'
                        ? 'success'
                        : res.status === 'EXPIRED'
                        ? 'warning'
                        : 'gray'
                    }
                    size="sm"
                  >
                    {res.status}
                  </Badge>

                  <div className="flex items-center space-x-2">
                    {/* Security Manual Override */}
                    {canManageParking && (
                      <button
                        onClick={() => {
                          setOverrideReservation(res);
                          setOverrideNewSlotId('');
                          setOverrideReasonText('');
                        }}
                        className="text-xs text-amber-400 hover:text-amber-300 font-semibold flex items-center space-x-1"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        <span>Override</span>
                      </button>
                    )}

                    {/* Release Bay */}
                    {canManageParking && res.status === 'ACTIVE' && (
                      <button
                        onClick={() => handleCancelReservation(res.id)}
                        className="text-xs text-rose-400 hover:text-rose-300 font-semibold"
                      >
                        Release Bay
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal 1: Create Reservation */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Reserve Campus Priority Parking Bay"
        maxWidth="md"
      >
        <form onSubmit={handleCreateReservation} className="space-y-4 text-xs">
          {/* Policy Notice */}
          <div className="p-3 bg-cyan-950/30 border border-cyan-500/30 rounded-xl text-slate-300 space-y-1">
            <div className="flex items-center space-x-1.5 text-cyan-400 font-bold">
              <Info className="w-4 h-4" />
              <span>Campus Safety & Authorization Interlock</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Per university policy, Emergency bays & routes are strictly restricted to campus ambulances, fire services, and security patrol units.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Reservation Category *
              </label>
              <select
                value={resType}
                onChange={(e) => {
                  const val = e.target.value;
                  setResType(val);
                  if (val === 'EMERGENCY') {
                    setIsEmergencyRoute(true);
                  } else {
                    setIsEmergencyRoute(false);
                  }
                }}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="FACULTY">Faculty & Administrative Leadership</option>
                <option value="ACCESSIBLE">Accessible / Handicap Permit Bay</option>
                <option value="VISITOR">Official Campus Guest / Dignitary</option>
                <option value="GENERAL">General Permit Priority Booking</option>
                <option value="EMERGENCY">Emergency Response / Medical Ambulance</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Valid Until (Date & Time) *
              </label>
              <input
                type="datetime-local"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Driver / Official Name *
              </label>
              <input
                type="text"
                required
                placeholder="Prof. / Officer / Guest"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Driver Phone (Optional)
              </label>
              <input
                type="tel"
                placeholder="+91 98765 43210"
                value={driverPhone}
                onChange={(e) => setDriverPhone(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Vehicle Plate Number *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. DL01AB1234"
              value={plate}
              onChange={(e) => setPlate(e.target.value.toUpperCase())}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs font-mono font-bold text-cyan-300 uppercase focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Parking Zone
              </label>
              <select
                value={zoneId}
                onChange={(e) => setZoneId(Number(e.target.value))}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Specific Bay (Optional)
              </label>
              <select
                value={slotId}
                onChange={(e) => setSlotId(e.target.value ? Number(e.target.value) : '')}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="">Auto-Reserve Next Available</option>
                {slots
                  .filter((s) => s.zone_id === zoneId && !s.is_reserved && !s.is_occupied)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      Bay {s.slot_number} ({s.slot_type})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {/* Emergency Route Checkbox */}
          <div className="flex items-center space-x-2 pt-1">
            <input
              type="checkbox"
              id="emergencyRouteCheck"
              checked={isEmergencyRoute}
              onChange={(e) => setIsEmergencyRoute(e.target.checked)}
              className="rounded bg-[#1C2541] border-[#2E3D66] text-rose-500 focus:ring-rose-500"
            />
            <label htmlFor="emergencyRouteCheck" className="text-xs text-slate-300">
              Requires Emergency Fast-Evacuation Route access (Authorized security/medical units only)
            </label>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Event / Visit Purpose
            </label>
            <input
              type="text"
              placeholder="e.g. University Academic Council Meeting / Chief Guest"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t border-[#2E3D66]">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl transition disabled:opacity-50"
            >
              {isSubmitting ? 'Securing Bay...' : 'Confirm Priority Reservation'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal 2: Restricted Slot Checker */}
      <Modal
        isOpen={isCheckerOpen}
        onClose={() => setIsCheckerOpen(false)}
        title="Restricted Bay Authorization & Violation Check"
        maxWidth="md"
      >
        <form onSubmit={handleCheckRestrictedSlot} className="space-y-4 text-xs">
          <p className="text-slate-400 text-[11px] leading-relaxed">
            Verify whether a parked vehicle is lawfully authorized for Accessible, Faculty, VIP or Emergency bays.
            If an unauthorized vehicle is detected, a <strong>CRITICAL Security Alert</strong> is immediately dispatched to security staff and logged into the audit trail.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Select Parking Bay *
              </label>
              <select
                required
                value={checkerSlotId}
                onChange={(e) => setCheckerSlotId(e.target.value ? Number(e.target.value) : '')}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="">-- Choose Slot --</option>
                {slots.map((s) => (
                  <option key={s.id} value={s.id}>
                    Slot {s.slot_number} ({s.slot_type}) - Zone #{s.zone_id}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Detected Plate Number *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. MH02CD5678"
                value={checkerPlate}
                onChange={(e) => setCheckerPlate(e.target.value.toUpperCase())}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs font-mono font-bold text-cyan-300 uppercase focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="flex justify-end space-x-2">
            <button
              type="submit"
              disabled={isCheckingSlot}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center space-x-1.5"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{isCheckingSlot ? 'Checking...' : 'Verify Authorization'}</span>
            </button>
          </div>

          {/* Result Display */}
          {checkResult && (
            <div
              className={`p-4 rounded-xl border space-y-2 ${
                checkResult.violation_detected
                  ? 'bg-rose-950/30 border-rose-500/50 text-rose-200'
                  : 'bg-emerald-950/30 border-emerald-500/50 text-emerald-200'
              }`}
            >
              <div className="flex items-center space-x-2 font-bold text-sm">
                {checkResult.violation_detected ? (
                  <>
                    <AlertTriangle className="w-5 h-5 text-rose-400" />
                    <span className="text-rose-300">UNAUTHORIZED VEHICLE VIOLATION</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                    <span className="text-emerald-300">Authorized Parking Bay Occupancy</span>
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-slate-400">Slot Inspected:</span>{' '}
                  <strong className="text-white font-mono">{checkResult.slot_number}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Bay Type:</span>{' '}
                  <strong className="text-white font-mono">{checkResult.slot_type}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Reservation Match:</span>{' '}
                  <strong className="text-white">{checkResult.reservation_matched ? 'YES' : 'NO'}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Security Alert:</span>{' '}
                  <strong className={checkResult.violation_detected ? 'text-rose-400 font-bold' : 'text-slate-400'}>
                    {checkResult.violation_detected ? 'Dispatched' : 'None'}
                  </strong>
                </div>
              </div>

              {checkResult.alert_message && (
                <p className="text-[11px] mt-1 pt-2 border-t border-rose-500/30 italic">
                  {checkResult.alert_message}
                </p>
              )}
            </div>
          )}
        </form>
      </Modal>

      {/* Modal 3: Security Manual Override */}
      <Modal
        isOpen={!!overrideReservation}
        onClose={() => setOverrideReservation(null)}
        title="Security Manual Override"
        maxWidth="md"
      >
        <form onSubmit={handleApplyOverride} className="space-y-4 text-xs">
          <div className="p-3 bg-[#1C2541] border border-[#2E3D66] rounded-xl text-slate-300 space-y-1">
            <span className="text-xs font-bold text-amber-300">Target Reservation</span>
            <div className="flex justify-between text-xs">
              <span>Driver: <strong className="text-white">{overrideReservation?.driver_name}</strong></span>
              <span>Plate: <strong className="text-cyan-300 font-mono">{overrideReservation?.plate_number}</strong></span>
            </div>
            <div className="text-[11px] text-slate-400">
              Current Bay: {overrideReservation?.slot_number || 'Unassigned'}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Reassign Parking Bay (Optional)
            </label>
            <select
              value={overrideNewSlotId}
              onChange={(e) => setOverrideNewSlotId(e.target.value ? Number(e.target.value) : '')}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
            >
              <option value="">Keep Existing Bay</option>
              {slots
                .filter((s) => !s.is_reserved && !s.is_occupied)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    Slot {s.slot_number} ({s.slot_type}) - Zone #{s.zone_id}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Documented Override Reason * (Mandatory for Audit Trail)
            </label>
            <textarea
              required
              rows={3}
              placeholder="e.g. VIP motorcade relocation per security protocol / Slot maintenance required"
              value={overrideReasonText}
              onChange={(e) => setOverrideReasonText(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t border-[#2E3D66]">
            <button
              type="button"
              onClick={() => setOverrideReservation(null)}
              className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isOverriding}
              className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl transition disabled:opacity-50"
            >
              {isOverriding ? 'Logging Override...' : 'Apply & Log Override'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal 4: Priority Compliance Report */}
      <Modal
        isOpen={isReportOpen}
        onClose={() => setIsReportOpen(false)}
        title="Campus Priority Parking Compliance Report"
        maxWidth="lg"
      >
        <div className="space-y-4 text-xs">
          {isLoadingReport ? (
            <LoadingState message="Generating compliance report..." />
          ) : reportData ? (
            <div className="space-y-4">
              <div className="flex justify-between text-slate-400 text-[11px] pb-2 border-b border-[#2E3D66]">
                <span>Generated: {new Date(reportData.generated_at).toLocaleString()}</span>
                <span className="text-cyan-400 font-bold">Policy Standard: Strict Compliance</span>
              </div>

              {/* Summary Metrics */}
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 bg-[#1C2541] border border-[#2E3D66] rounded-xl text-center">
                  <span className="text-slate-400 text-[11px] block">Total Priority Bays</span>
                  <strong className="text-xl text-white font-mono">{reportData.total_priority_bays}</strong>
                </div>
                <div className="p-3 bg-[#1C2541] border border-[#2E3D66] rounded-xl text-center">
                  <span className="text-slate-400 text-[11px] block">Occupied Bays</span>
                  <strong className="text-xl text-amber-400 font-mono">{reportData.occupied_priority_bays}</strong>
                </div>
                <div className="p-3 bg-[#1C2541] border border-[#2E3D66] rounded-xl text-center">
                  <span className="text-slate-400 text-[11px] block">Utilization</span>
                  <strong className="text-xl text-cyan-400 font-mono">{reportData.priority_occupancy_pct}%</strong>
                </div>
              </div>

              {/* Category Breakdown */}
              <div className="p-4 bg-[#161F38] border border-[#2E3D66] rounded-xl">
                <h4 className="text-xs font-bold text-white uppercase tracking-wider mb-2">
                  Category Reservations Breakdown
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {Object.entries(reportData.category_breakdown).map(([cat, count]) => (
                    <div key={cat} className="p-2.5 bg-[#1C2541] rounded-lg border border-[#2E3D66] flex justify-between items-center">
                      <span className="text-slate-300 font-semibold">{cat}</span>
                      <strong className="text-white font-mono bg-cyan-500/20 px-2 py-0.5 rounded text-cyan-300">
                        {count}
                      </strong>
                    </div>
                  ))}
                </div>
              </div>

              {/* Status Breakdown */}
              <div className="p-4 bg-[#161F38] border border-[#2E3D66] rounded-xl">
                <h4 className="text-xs font-bold text-white uppercase tracking-wider mb-2">
                  Status Distribution
                </h4>
                <div className="grid grid-cols-3 gap-2">
                  {Object.entries(reportData.status_breakdown).map(([st, count]) => (
                    <div key={st} className="p-2.5 bg-[#1C2541] rounded-lg border border-[#2E3D66] flex justify-between items-center">
                      <span className="text-slate-300 font-semibold">{st}</span>
                      <strong className="text-white font-mono">{count}</strong>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end pt-3 border-t border-[#2E3D66]">
                <button
                  type="button"
                  onClick={() => setIsReportOpen(false)}
                  className="px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl transition"
                >
                  Close Report
                </button>
              </div>
            </div>
          ) : (
            <p className="text-slate-400">No report data available.</p>
          )}
        </div>
      </Modal>
    </div>
  );
};
