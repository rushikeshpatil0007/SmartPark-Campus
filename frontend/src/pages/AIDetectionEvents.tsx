import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { AIDetectionEvent } from '../types';
import { Badge } from '../components/common/Badge';
import { Pagination } from '../components/common/Pagination';
import { LoadingState } from '../components/common/LoadingState';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import {
  UploadCloud,
  Cpu,
  CheckCircle,
  XCircle,
  Edit,
  PlayCircle,
  Eye,
  ShieldAlert,
  Sliders,
  Search,
  Lock,
  Unlock,
  AlertTriangle,
  UserCheck
} from 'lucide-react';

export const AIDetectionEvents: React.FC = () => {
  const [events, setEvents] = useState<AIDetectionEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(10);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [gateTypeFilter, setGateTypeFilter] = useState('ALL');
  const [simFilter, setSimFilter] = useState<string>('ALL');
  const [searchPlate, setSearchPlate] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // Confidence Threshold Config
  const [confidenceThreshold, setConfidenceThreshold] = useState<number>(0.85);
  const [isUpdatingConfig, setIsUpdatingConfig] = useState(false);
  const [showConfigDrawer, setShowConfigDrawer] = useState(false);

  // Real Vehicle Image Upload State
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadGate, setUploadGate] = useState('North Gate Inbound ANPR');
  const [uploadGateType, setUploadGateType] = useState<'ENTRY' | 'EXIT'>('ENTRY');
  const [isProcessing, setIsProcessing] = useState(false);
  const [detectionResult, setDetectionResult] = useState<any>(null);

  // Mock Detection Trigger Options
  const [showMockModal, setShowMockModal] = useState(false);
  const [mockGateType, setMockGateType] = useState<'ENTRY' | 'EXIT'>('ENTRY');
  const [mockForceLowConf, setMockForceLowConf] = useState(false);
  const [mockPlateNumber, setMockPlateNumber] = useState('');

  // Review / Correction Modal
  const [selectedEvent, setSelectedEvent] = useState<AIDetectionEvent | null>(null);
  const [correctedPlate, setCorrectedPlate] = useState('');
  const [correctionNote, setCorrectionNote] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  // Snapshot Viewer Modal
  const [viewSnapshotEvent, setViewSnapshotEvent] = useState<AIDetectionEvent | null>(null);

  const { canManageParking } = useAuth();
  const { addToast } = useNotification();

  const fetchConfig = async () => {
    try {
      const res = await api.get('/ai/config');
      setConfidenceThreshold(res.data.confidence_threshold);
    } catch (err) {
      console.error('Failed to load ANPR config:', err);
    }
  };

  const handleSaveThreshold = async (newVal: number) => {
    setIsUpdatingConfig(true);
    try {
      const res = await api.put('/ai/config', { confidence_threshold: newVal });
      setConfidenceThreshold(res.data.confidence_threshold);
      addToast({
        type: 'success',
        title: 'ANPR Threshold Updated',
        message: `Minimum required confidence set to ${(res.data.confidence_threshold * 100).toFixed(0)}%.`,
      });
      fetchEvents();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: err.response?.data?.detail || 'Could not update threshold setting.',
      });
    } finally {
      setIsUpdatingConfig(false);
    }
  };

  const fetchEvents = async () => {
    setIsLoading(true);
    try {
      const isSim = simFilter === 'SIM' ? true : simFilter === 'REAL' ? false : undefined;
      const res = await api.get('/ai/events', {
        params: {
          page,
          limit,
          review_status: statusFilter !== 'ALL' ? statusFilter : undefined,
          gate_type: gateTypeFilter !== 'ALL' ? gateTypeFilter : undefined,
          is_simulated: isSim,
          plate_search: searchPlate.trim() ? searchPlate.trim() : undefined,
        },
      });
      setEvents(res.data.items);
      setTotal(res.data.total);
    } catch (err) {
      console.error('Error fetching AI events:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchConfig();
  }, []);

  useEffect(() => {
    fetchEvents();
  }, [page, statusFilter, gateTypeFilter, simFilter, searchPlate]);

  const handleUploadImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;

    setIsProcessing(true);
    const formData = new FormData();
    formData.append('file', uploadFile);

    try {
      const res = await api.post(
        `/ai/process-frame?gate_name=${encodeURIComponent(uploadGate)}&gate_type=${uploadGateType}&provider=opencv`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      );
      setDetectionResult(res.data);
      addToast({
        type: res.data.can_release ? 'success' : 'warning',
        title: res.data.can_release ? 'OpenCV ANPR Verified' : 'ANPR Clearance Blocked',
        message: res.data.message || `Plate: ${res.data.plate_number} (${(res.data.confidence * 100).toFixed(1)}% conf).`,
      });
      fetchEvents();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Image Analysis Failed',
        message: err.response?.data?.detail || 'Could not process image frame.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleTriggerMockDetection = async () => {
    try {
      const params: any = {
        gate_name: mockGateType === 'ENTRY' ? 'North Gate Inbound ANPR' : 'Main Exit Barrier ANPR',
        gate_type: mockGateType,
        force_low_confidence: mockForceLowConf,
      };
      if (mockPlateNumber.trim()) {
        params.plate_number = mockPlateNumber.trim().toUpperCase();
      }

      const res = await api.post('/ai/mock-detect', null, { params });
      setShowMockModal(false);
      setMockPlateNumber('');
      setMockForceLowConf(false);

      addToast({
        type: res.data.can_release ? 'info' : 'warning',
        title: `Mock ANPR: ${res.data.barrier_action}`,
        message: res.data.message || `Detected: ${res.data.plate_number} (Conf: ${(res.data.confidence * 100).toFixed(1)}%). Marked is_simulated=True.`,
      });
      fetchEvents();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Mock Provider Error',
        message: err.response?.data?.detail || 'Could not trigger simulated detection.',
      });
    }
  };

  const handleQuickVerify = async (eventId: number) => {
    try {
      await api.post(`/ai/events/${eventId}/verify`);
      addToast({
        type: 'success',
        title: 'Detection Verified',
        message: `Event #${eventId} verified by officer. Automated clearance authorized.`,
      });
      fetchEvents();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Verification Failed',
        message: err.response?.data?.detail || 'Could not verify event.',
      });
    }
  };

  const handleReviewEvent = async (action: 'VERIFIED' | 'REJECTED' | 'CORRECTED') => {
    if (!selectedEvent) return;
    setIsSubmittingReview(true);
    try {
      await api.post(`/ai/events/${selectedEvent.id}/review?action=${action}`, {
        corrected_plate: action === 'CORRECTED' ? correctedPlate.trim().toUpperCase() : undefined,
        reason: action === 'CORRECTED' ? correctionNote.trim() : undefined,
      });
      addToast({
        type: 'success',
        title: 'Review Logged & Audited',
        message: `Detection marked as ${action}. Original OCR preserved in audit logs.`,
      });
      setSelectedEvent(null);
      fetchEvents();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Review Failed',
        message: err.response?.data?.detail || 'Could not log review.',
      });
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const totalPages = Math.ceil(total / limit) || 1;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center space-x-2">
            <span>AI Vehicle Detection & ANPR Command</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Real OpenCV license plate localization, character OCR segmentation, registered owner matching & clearance gating
          </p>
        </div>

        <div className="flex items-center space-x-2 self-start sm:self-auto">
          <button
            onClick={() => setShowConfigDrawer(!showConfigDrawer)}
            className="flex items-center space-x-1.5 px-3 py-2 bg-[#1C2541] hover:bg-[#253256] text-slate-300 border border-[#2E3D66] rounded-xl text-xs font-semibold transition"
          >
            <Sliders className="w-3.5 h-3.5 text-cyan-400" />
            <span>Threshold: {(confidenceThreshold * 100).toFixed(0)}%</span>
          </button>

          {canManageParking && (
            <button
              onClick={() => setShowMockModal(true)}
              className="flex items-center space-x-1.5 px-3.5 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded-xl text-xs font-bold transition"
            >
              <PlayCircle className="w-4 h-4" />
              <span>Simulate Camera Event</span>
            </button>
          )}
        </div>
      </div>

      {/* Threshold Configuration Drawer */}
      {showConfigDrawer && (
        <div className="bg-[#161F38] border border-cyan-500/40 rounded-2xl p-4 shadow-xl space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Sliders className="w-4 h-4 text-cyan-400" />
              <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                Configurable Confidence Threshold
              </h4>
            </div>
            <span className="text-[11px] font-mono font-bold text-cyan-300 px-2.5 py-0.5 bg-cyan-500/10 rounded-full border border-cyan-500/20">
              Current: {(confidenceThreshold * 100).toFixed(0)}%
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            <div className="md:col-span-2 space-y-1.5">
              <input
                type="range"
                min="50"
                max="98"
                step="1"
                value={Math.round(confidenceThreshold * 100)}
                onChange={(e) => handleSaveThreshold(Number(e.target.value) / 100)}
                disabled={isUpdatingConfig}
                className="w-full accent-cyan-400 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>50% (Permissive)</span>
                <span>85% (Standard Campus Recommended)</span>
                <span>98% (High Strictness)</span>
              </div>
            </div>

            <div className="bg-[#121A30] p-3 rounded-xl border border-[#2E3D66] text-[11px] text-amber-300 flex items-start space-x-2">
              <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>Safety Policy Enforced:</strong> Unverified OCR readings below this threshold will hold the barrier and require officer sign-off.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Real AI Image Upload Analyzer */}
      <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg">
        <div className="flex items-center justify-between pb-3 border-b border-[#2E3D66] mb-4">
          <div className="flex items-center space-x-2">
            <Cpu className="w-5 h-5 text-cyan-400" />
            <h3 className="text-sm font-bold text-white tracking-wide">
              OpenCV ANPR Real Frame Processing Engine
            </h3>
            <span className="text-[10px] px-2 py-0.5 bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-full font-bold">
              REAL CV ANALYSIS
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            Supports: Cars, Motorcycles, Buses, SUVs, EVs & Trucks
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleUploadImage} className="space-y-4">
            <p className="text-xs text-slate-400">
              Upload a vehicle photo to run real OpenCV contour filtering, aspect ratio classifier,
              license plate region cropping, and OCR character recognition:
            </p>

            <div className="border-2 border-dashed border-[#2E3D66] hover:border-cyan-500/60 rounded-2xl p-6 text-center transition bg-[#1C2541]/40">
              <UploadCloud className="w-8 h-8 text-cyan-400 mx-auto mb-2" />
              <label className="cursor-pointer">
                <span className="text-xs font-semibold text-cyan-400 hover:underline">
                  Click to select camera frame or vehicle photo
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setUploadFile(e.target.files[0]);
                    }
                  }}
                />
              </label>
              <p className="text-[11px] text-slate-500 mt-1">PNG, JPG or JPEG up to 10MB</p>
              {uploadFile && (
                <div className="mt-3 px-3 py-1.5 bg-[#1C2541] rounded-xl text-xs font-mono text-cyan-300 border border-[#2E3D66] inline-block">
                  Selected: {uploadFile.name} ({(uploadFile.size / 1024).toFixed(1)} KB)
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <select
                  value={uploadGate}
                  onChange={(e) => setUploadGate(e.target.value)}
                  className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                >
                  <option value="North Gate Inbound ANPR">North Gate Inbound ANPR Cam</option>
                  <option value="South Engineering ANPR">South Engineering ANPR Cam</option>
                  <option value="Admin Portico VIP Camera">Admin Portico VIP Camera</option>
                  <option value="Main Campus Exit Gate">Main Campus Exit Gate</option>
                </select>
              </div>

              <div>
                <select
                  value={uploadGateType}
                  onChange={(e) => setUploadGateType(e.target.value as 'ENTRY' | 'EXIT')}
                  className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-cyan-500"
                >
                  <option value="ENTRY">ENTRY GATE</option>
                  <option value="EXIT">EXIT GATE</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={!uploadFile || isProcessing}
              className="w-full py-2.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs transition disabled:opacity-50 flex items-center justify-center space-x-2"
            >
              <Cpu className="w-4 h-4" />
              <span>{isProcessing ? 'Executing OpenCV Analysis...' : 'Run Real ANPR & Gate Evaluation'}</span>
            </button>
          </form>

          {/* Result Output Preview */}
          <div className="bg-[#121A30] border border-[#2E3D66] rounded-2xl p-4 flex flex-col justify-center min-h-[240px]">
            {detectionResult ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-bold text-white">Detection Output</span>
                    <Badge variant={detectionResult.is_simulated ? 'simulation' : 'success'}>
                      {detectionResult.is_simulated ? 'SIMULATION' : 'REAL OPENCV'}
                    </Badge>
                  </div>
                  <Badge variant={detectionResult.can_release ? 'success' : 'danger'}>
                    {detectionResult.barrier_action}
                  </Badge>
                </div>

                {detectionResult.image_data_uri && (
                  <div className="rounded-xl overflow-hidden border border-[#2E3D66] max-h-44 flex items-center justify-center bg-black">
                    <img
                      src={detectionResult.image_data_uri}
                      alt="ANPR Full Frame"
                      className="object-contain max-h-44 w-full"
                    />
                  </div>
                )}

                {/* Cropped Plate Preview Pill */}
                {detectionResult.cropped_plate_uri && (
                  <div className="p-2 bg-[#1C2541] rounded-xl border border-[#2E3D66] flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                      <img
                        src={detectionResult.cropped_plate_uri}
                        alt="Cropped Number Plate"
                        className="h-9 rounded border border-[#2E3D66] object-contain bg-black px-1"
                      />
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase block font-semibold">Cropped Plate OCR</span>
                        <span className="font-mono text-sm font-bold text-cyan-300">{detectionResult.plate_number}</span>
                      </div>
                    </div>
                    {detectionResult.matched_registered_user && (
                      <span className="text-[11px] text-emerald-400 font-semibold flex items-center space-x-1">
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>{detectionResult.matched_registered_user.name}</span>
                      </span>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="p-2 bg-[#1C2541] rounded-xl border border-[#2E3D66]">
                    <span className="text-[10px] text-slate-400 block">Vehicle Category</span>
                    <strong className="text-white text-xs">{detectionResult.vehicle_type}</strong>
                  </div>
                  <div className="p-2 bg-[#1C2541] rounded-xl border border-[#2E3D66]">
                    <span className="text-[10px] text-slate-400 block">Confidence</span>
                    <strong
                      className={`text-xs ${
                        detectionResult.passed_confidence_threshold ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {(detectionResult.confidence * 100).toFixed(1)}%
                    </strong>
                  </div>
                  <div className="p-2 bg-[#1C2541] rounded-xl border border-[#2E3D66]">
                    <span className="text-[10px] text-slate-400 block">Latency</span>
                    <strong className="text-slate-300 text-xs">{detectionResult.processing_time_ms} ms</strong>
                  </div>
                </div>

                {detectionResult.message && (
                  <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 p-2 rounded-xl">
                    {detectionResult.message}
                  </p>
                )}
              </div>
            ) : (
              <div className="text-center text-slate-500 text-xs py-8">
                <Cpu className="w-10 h-10 text-slate-600 mx-auto mb-2" />
                <span>Upload a vehicle image above to inspect cropped plate segmentation and OCR accuracy.</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-[#161F38] border border-[#2E3D66] rounded-2xl text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {/* Plate Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search plate number..."
              value={searchPlate}
              onChange={(e) => {
                setSearchPlate(e.target.value);
                setPage(1);
              }}
              className="bg-[#1C2541] border border-[#2E3D66] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 w-44"
            />
          </div>

          {/* Gate Type */}
          <div className="flex items-center space-x-1 bg-[#1C2541] p-1 rounded-xl border border-[#2E3D66]">
            {['ALL', 'ENTRY', 'EXIT'].map((gt) => (
              <button
                key={gt}
                onClick={() => {
                  setGateTypeFilter(gt);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                  gateTypeFilter === gt ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {gt}
              </button>
            ))}
          </div>

          {/* Origin */}
          <div className="flex items-center space-x-1 bg-[#1C2541] p-1 rounded-xl border border-[#2E3D66]">
            {['ALL', 'REAL', 'SIM'].map((origin) => (
              <button
                key={origin}
                onClick={() => {
                  setSimFilter(origin);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                  simFilter === origin ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {origin === 'ALL' ? 'All Data' : origin === 'REAL' ? 'Real ANPR' : 'Simulated'}
              </button>
            ))}
          </div>
        </div>

        {/* Review Status Filter */}
        <div className="flex items-center space-x-1 bg-[#1C2541] p-1 rounded-xl border border-[#2E3D66]">
          {['ALL', 'PENDING_VERIFICATION', 'VERIFIED', 'CORRECTED', 'REJECTED'].map((st) => (
            <button
              key={st}
              onClick={() => {
                setStatusFilter(st);
                setPage(1);
              }}
              className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                statusFilter === st ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              {st === 'PENDING_VERIFICATION' ? 'Pending Review' : st}
            </button>
          ))}
        </div>
      </div>

      {/* Events Table */}
      <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl overflow-hidden shadow-lg">
        {isLoading ? (
          <LoadingState message="Loading AI detection events..." />
        ) : events.length === 0 ? (
          <EmptyState
            title="No AI Detections Logged"
            description="No detection records match the active search and filter parameters."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#1C2541] text-slate-400 uppercase text-[10px] tracking-wider border-b border-[#2E3D66]">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-3 py-3">Gate & Type</th>
                  <th className="px-3 py-3">Plate & Cropped ROI</th>
                  <th className="px-3 py-3">Owner Match</th>
                  <th className="px-3 py-3">Vehicle</th>
                  <th className="px-3 py-3">OCR Conf</th>
                  <th className="px-3 py-3">Review Status</th>
                  <th className="px-3 py-3">Source</th>
                  <th className="px-4 py-3 text-right">Clearance Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2E3D66]/50">
                {events.map((e) => (
                  <tr key={e.id} className="hover:bg-[#1C2541]/40 transition">
                    <td className="px-4 py-3 text-slate-400 font-mono">
                      {new Date(e.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-semibold text-slate-200">{e.gate_name}</div>
                      <Badge variant={e.gate_type === 'EXIT' ? 'info' : 'success'} size="sm">
                        {e.gate_type || 'ENTRY'}
                      </Badge>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center space-x-2">
                        {e.cropped_plate_url ? (
                          <img
                            src={e.cropped_plate_url}
                            alt="Plate crop"
                            onClick={() => setViewSnapshotEvent(e)}
                            className="h-6 w-16 object-contain rounded bg-black/60 border border-[#2E3D66] cursor-pointer hover:border-cyan-400"
                            title="Click to zoom plate"
                          />
                        ) : null}
                        <div>
                          <span className="font-mono font-bold text-cyan-300 text-sm block">
                            {e.detected_plate}
                          </span>
                          {e.corrected_plate && (
                            <span className="text-[10px] text-amber-400 font-mono block">
                              Corrected: {e.corrected_plate}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      {e.matched_vehicle_owner ? (
                        <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full font-semibold text-[11px] inline-flex items-center space-x-1">
                          <UserCheck className="w-3 h-3" />
                          <span className="truncate max-w-[130px]">{e.matched_vehicle_owner}</span>
                        </span>
                      ) : (
                        <span className="text-slate-500 text-[11px]">Unregistered / Visitor</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span className="px-2 py-0.5 bg-[#1C2541] text-slate-300 rounded font-semibold text-[11px]">
                        {e.vehicle_type}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`font-mono font-bold ${
                          e.confidence_score >= confidenceThreshold ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {(e.confidence_score * 100).toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <Badge
                        variant={
                          e.review_status === 'VERIFIED'
                            ? 'success'
                            : e.review_status === 'CORRECTED'
                            ? 'warning'
                            : e.review_status === 'PENDING_VERIFICATION'
                            ? 'warning'
                            : 'danger'
                        }
                      >
                        {e.review_status}
                      </Badge>
                    </td>
                    <td className="px-3 py-3">
                      {e.is_simulated ? (
                        <Badge variant="simulation" size="sm">
                          SIMULATED
                        </Badge>
                      ) : (
                        <Badge variant="success" size="sm">
                          REAL ANPR
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end space-x-1.5">
                        {e.image_snapshot_url && (
                          <button
                            onClick={() => setViewSnapshotEvent(e)}
                            title="Inspect Frame & Bounding Boxes"
                            className="p-1.5 rounded-lg bg-[#1C2541] hover:bg-slate-700 text-slate-300 transition"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {canManageParking && e.review_status === 'PENDING_VERIFICATION' && (
                          <button
                            onClick={() => handleQuickVerify(e.id)}
                            title="Quick Verify & Release Barrier"
                            className="p-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 transition"
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {canManageParking && (
                          <button
                            onClick={() => {
                              setSelectedEvent(e);
                              setCorrectedPlate(e.detected_plate);
                              setCorrectionNote('');
                            }}
                            title="Manual Plate Correction"
                            className="p-1.5 rounded-lg bg-[#1C2541] hover:bg-slate-700 text-slate-300 transition"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalItems={total}
          pageSize={limit}
          onPageChange={(p) => setPage(p)}
        />
      </div>

      {/* Mock Detection Trigger Modal */}
      <Modal
        isOpen={showMockModal}
        onClose={() => setShowMockModal(false)}
        title="Trigger Mock ANPR Camera Event"
        maxWidth="md"
      >
        <div className="space-y-4 text-xs">
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-300 space-y-1">
            <div className="font-bold flex items-center space-x-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              <span>Simulated Gate Trigger (Developer Mode)</span>
            </div>
            <p className="text-[11px] text-amber-200/80">
              Generated events are strictly stamped with <code>is_simulated = True</code> and <code>anpr_provider = "mock_anpr"</code>.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Gate Type Event
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMockGateType('ENTRY')}
                className={`p-2.5 rounded-xl border text-center font-bold transition ${
                  mockGateType === 'ENTRY'
                    ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                    : 'bg-[#1C2541] border-[#2E3D66] text-slate-400'
                }`}
              >
                ENTRY GATE EVENT
              </button>
              <button
                type="button"
                onClick={() => setMockGateType('EXIT')}
                className={`p-2.5 rounded-xl border text-center font-bold transition ${
                  mockGateType === 'EXIT'
                    ? 'bg-blue-500/20 border-blue-500 text-blue-300'
                    : 'bg-[#1C2541] border-[#2E3D66] text-slate-400'
                }`}
              >
                EXIT GATE EVENT
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Custom Plate Number (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. KA01MJ7788 or leave blank for random"
              value={mockPlateNumber}
              onChange={(e) => setMockPlateNumber(e.target.value.toUpperCase())}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-4 py-2.5 text-xs font-mono font-bold text-white uppercase focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex items-center space-x-2 p-3 bg-[#1C2541] rounded-xl border border-[#2E3D66]">
            <input
              type="checkbox"
              id="lowConfCheckbox"
              checked={mockForceLowConf}
              onChange={(e) => setMockForceLowConf(e.target.checked)}
              className="w-4 h-4 accent-amber-500 rounded"
            />
            <label htmlFor="lowConfCheckbox" className="text-xs text-slate-300 cursor-pointer">
              <strong>Force Low Confidence Detection (&lt; 85%)</strong> — tests automated barrier hold and operator verification requirement.
            </label>
          </div>

          <div className="flex justify-end space-x-2 pt-3 border-t border-[#2E3D66]">
            <button
              type="button"
              onClick={() => setShowMockModal(false)}
              className="px-4 py-2 bg-[#1C2541] text-slate-400 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleTriggerMockDetection}
              className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl"
            >
              Generate Event
            </button>
          </div>
        </div>
      </Modal>

      {/* Snapshot Inspection Modal */}
      <Modal
        isOpen={!!viewSnapshotEvent}
        onClose={() => setViewSnapshotEvent(null)}
        title={`Camera Frame & OCR Breakdown (Event #${viewSnapshotEvent?.id})`}
        maxWidth="lg"
      >
        {viewSnapshotEvent && (
          <div className="space-y-4 text-xs">
            {viewSnapshotEvent.image_snapshot_url ? (
              <div className="rounded-xl overflow-hidden border border-[#2E3D66] bg-black max-h-80 flex items-center justify-center">
                <img
                  src={viewSnapshotEvent.image_snapshot_url}
                  alt="Full Annotated Frame"
                  className="object-contain max-h-80 w-full"
                />
              </div>
            ) : (
              <div className="p-8 text-center text-slate-500 bg-[#121A30] rounded-xl">
                Snapshot frame preview not stored for this record.
              </div>
            )}

            {/* Cropped Plate & Metadata */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3 bg-[#1C2541] rounded-xl border border-[#2E3D66] space-y-2">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">Isolated Cropped License Plate</span>
                {viewSnapshotEvent.cropped_plate_url ? (
                  <img
                    src={viewSnapshotEvent.cropped_plate_url}
                    alt="Cropped Number Plate"
                    className="h-12 w-full object-contain rounded bg-black/60 border border-[#2E3D66]"
                  />
                ) : (
                  <div className="text-slate-500 text-center py-2">Cropped plate not available</div>
                )}
                <div className="text-center font-mono font-bold text-cyan-300 text-base">
                  {viewSnapshotEvent.detected_plate}
                </div>
              </div>

              <div className="p-3 bg-[#1C2541] rounded-xl border border-[#2E3D66] space-y-1 text-slate-300">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">Gate Telemetry</span>
                <div>Gate: <strong>{viewSnapshotEvent.gate_name}</strong> ({viewSnapshotEvent.gate_type || 'ENTRY'})</div>
                <div>Vehicle Type: <strong>{viewSnapshotEvent.vehicle_type}</strong></div>
                <div>
                  OCR Confidence: <strong>{(viewSnapshotEvent.confidence_score * 100).toFixed(1)}%</strong>
                </div>
                <div>
                  Origin: <strong>{viewSnapshotEvent.is_simulated ? 'Simulated Provider' : 'Real CCTV Stream'}</strong>
                </div>
                {viewSnapshotEvent.matched_vehicle_owner && (
                  <div className="text-emerald-400">
                    Owner: <strong>{viewSnapshotEvent.matched_vehicle_owner}</strong>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setViewSnapshotEvent(null)}
                className="px-4 py-2 bg-[#1C2541] hover:bg-slate-700 text-white rounded-xl font-semibold"
              >
                Close Viewer
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Review / Correction Modal */}
      <Modal
        isOpen={!!selectedEvent}
        onClose={() => setSelectedEvent(null)}
        title="Review & Verify ANPR Plate Read"
        maxWidth="md"
      >
        {selectedEvent && (
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-[#1C2541] rounded-xl border border-[#2E3D66] space-y-1">
              <span className="text-[10px] text-slate-400 uppercase">Detection Event #{selectedEvent.id}</span>
              <div className="text-base font-mono font-bold text-cyan-300">
                {selectedEvent.detected_plate}
              </div>
              <div className="text-slate-400 text-[11px]">
                Gate: {selectedEvent.gate_name} ({selectedEvent.gate_type || 'ENTRY'}) | Confidence: {(selectedEvent.confidence_score * 100).toFixed(1)}%
              </div>
              {selectedEvent.raw_plate_ocr && (
                <div className="text-slate-500 font-mono text-[10px]">
                  Original Raw OCR Read: {selectedEvent.raw_plate_ocr} (Immutable Audit Record)
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Override License Plate (if misread)
              </label>
              <input
                type="text"
                value={correctedPlate}
                onChange={(e) => setCorrectedPlate(e.target.value.toUpperCase())}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-4 py-2.5 text-xs font-mono font-bold text-white uppercase focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Correction Reason (Logged to Audit Trail)
              </label>
              <textarea
                rows={2}
                placeholder="Reason for correction e.g. camera lens glare obscured state prefix..."
                value={correctionNote}
                onChange={(e) => setCorrectionNote(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl p-3 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[#2E3D66]">
              <button
                type="button"
                onClick={() => handleReviewEvent('REJECTED')}
                disabled={isSubmittingReview}
                className="px-4 py-2 bg-rose-500/15 hover:bg-rose-500/30 text-rose-400 border border-rose-500/30 rounded-xl font-semibold"
              >
                Reject False Detection
              </button>

              <div className="flex space-x-2">
                <button
                  type="button"
                  onClick={() => handleReviewEvent('CORRECTED')}
                  disabled={isSubmittingReview}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl"
                >
                  Save Correction
                </button>
                <button
                  type="button"
                  onClick={() => handleReviewEvent('VERIFIED')}
                  disabled={isSubmittingReview}
                  className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl"
                >
                  Verify Plate
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
