import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { VehicleSession } from '../types';
import { Badge } from '../components/common/Badge';
import { Pagination } from '../components/common/Pagination';
import { LoadingState } from '../components/common/LoadingState';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import { Search, Filter, Edit3, LogOut, Download, Clock } from 'lucide-react';
import { ExportModal } from '../components/reports/ExportModal';

export const VehicleSessions: React.FC = () => {
  const [sessions, setSessions] = useState<VehicleSession[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(12);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchPlate, setSearchPlate] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // Correction Modal
  const [correctionSession, setCorrectionSession] = useState<VehicleSession | null>(null);
  const [newPlate, setNewPlate] = useState('');
  const [reason, setReason] = useState('');
  const [isCorrecting, setIsCorrecting] = useState(false);

  // Exit Modal
  const [exitSession, setExitSession] = useState<VehicleSession | null>(null);
  const [exitGate, setExitGate] = useState('North Gate Exit');
  const [isExiting, setIsExiting] = useState(false);

  const [isExportOpen, setIsExportOpen] = useState(false);

  const { canManageParking } = useAuth();
  const { addToast } = useNotification();

  const fetchSessions = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/sessions', {
        params: {
          page,
          limit,
          status: statusFilter,
          plate_search: searchPlate || undefined,
        },
      });
      setSessions(res.data.items);
      setTotal(res.data.total);
    } catch (err) {
      console.error('Error fetching sessions:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchSessions();
  }, [page, statusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchSessions();
  };

  const handleCorrectPlate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctionSession || !newPlate.trim() || !reason.trim()) return;

    setIsCorrecting(true);
    try {
      await api.post(`/sessions/${correctionSession.id}/correct-plate`, {
        corrected_plate: newPlate.trim().toUpperCase(),
        reason: reason.trim(),
      });
      addToast({
        type: 'success',
        title: 'Plate Number Corrected',
        message: `Updated to ${newPlate.toUpperCase()} with audit log.`,
      });
      setCorrectionSession(null);
      fetchSessions();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Correction Failed',
        message: err.response?.data?.detail || 'Failed to update plate.',
      });
    } finally {
      setIsCorrecting(false);
    }
  };

  const handleConfirmExit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exitSession) return;

    setIsExiting(true);
    try {
      const res = await api.post(`/sessions/${exitSession.id}/exit`, {
        exit_gate: exitGate,
        payment_status: 'PAID',
      });
      addToast({
        type: 'success',
        title: 'Vehicle Exit Confirmed',
        message: `Settled: ₹${res.data.fee_amount}. Duration: ${res.data.duration_minutes} mins. Barrier raised.`,
      });
      setExitSession(null);
      fetchSessions();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Exit Failed',
        message: err.response?.data?.detail || 'Failed to log vehicle exit.',
      });
    } finally {
      setIsExiting(false);
    }
  };

  const totalPages = Math.ceil(total / limit) || 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight">
            Vehicle Entry & Exit Records
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Full audit log of active and completed campus parking sessions
          </p>
        </div>

        <button
          onClick={() => setIsExportOpen(true)}
          className="flex items-center space-x-1.5 px-3.5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs shadow-md transition self-start sm:self-auto"
        >
          <Download className="w-4 h-4" />
          <span>Export Dataset</span>
        </button>
      </div>

      {/* Search & Filter Controls */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 bg-[#161F38] border border-[#2E3D66] rounded-2xl">
        <form onSubmit={handleSearchSubmit} className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search license plate..."
            value={searchPlate}
            onChange={(e) => setSearchPlate(e.target.value)}
            className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 font-mono"
          />
        </form>

        <div className="flex items-center space-x-2 w-full sm:w-auto">
          <span className="text-xs text-slate-400">Status:</span>
          {['ALL', 'ACTIVE', 'COMPLETED'].map((st) => (
            <button
              key={st}
              onClick={() => {
                setStatusFilter(st);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${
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

      {/* Table */}
      <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl overflow-hidden shadow-lg">
        {isLoading ? (
          <LoadingState message="Fetching session records..." />
        ) : sessions.length === 0 ? (
          <EmptyState
            title="No Parking Sessions Found"
            description="No entry or exit logs match your current search and filter settings."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#1C2541] text-slate-400 uppercase text-[10px] tracking-wider border-b border-[#2E3D66]">
                <tr>
                  <th className="px-5 py-3">Session ID</th>
                  <th className="px-4 py-3">Plate Number</th>
                  <th className="px-4 py-3">Vehicle Type</th>
                  <th className="px-4 py-3">Zone & Slot</th>
                  <th className="px-4 py-3">Entry Gate / Time</th>
                  <th className="px-4 py-3">Exit Details</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2E3D66]/50">
                {sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-[#1C2541]/40 transition">
                    <td className="px-5 py-3 font-mono text-slate-400">{s.session_code}</td>
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-cyan-300 text-sm">
                        {s.plate_number}
                      </div>
                      {s.corrected_from_plate && (
                        <span className="text-[10px] text-amber-400 block">
                          Corrected from {s.corrected_from_plate}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{s.vehicle_type}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-white">{s.zone_name || 'General Lot'}</div>
                      <span className="text-[10px] font-mono text-slate-400">
                        {s.slot_number ? `Bay ${s.slot_number}` : 'Unassigned'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      <div>{s.entry_gate}</div>
                      <span className="text-[10px] text-slate-400">
                        {new Date(s.entry_time).toLocaleString()}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      {s.exit_time ? (
                        <>
                          <div>{s.exit_gate}</div>
                          <span className="text-[10px] text-slate-400">
                            {new Date(s.exit_time).toLocaleTimeString()} ({s.duration_minutes}m)
                          </span>
                        </>
                      ) : (
                        <span className="flex items-center space-x-1 text-cyan-400">
                          <Clock className="w-3 h-3 animate-pulse" />
                          <span>Parked Now</span>
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={s.status === 'ACTIVE' ? 'info' : 'success'}>
                        {s.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      {s.is_simulated ? (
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
                      {canManageParking && (
                        <div className="flex items-center justify-end space-x-2">
                          <button
                            onClick={() => {
                              setCorrectionSession(s);
                              setNewPlate(s.plate_number);
                              setReason('');
                            }}
                            title="Correct Plate Number"
                            className="p-1.5 rounded-lg bg-[#1C2541] hover:bg-slate-700 text-slate-300 hover:text-white transition"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {s.status === 'ACTIVE' && (
                            <button
                              onClick={() => {
                                setExitSession(s);
                              }}
                              title="Process Manual Exit"
                              className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-400 border border-rose-500/30 transition"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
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

      {/* Manual Number Plate Correction Modal */}
      <Modal
        isOpen={!!correctionSession}
        onClose={() => setCorrectionSession(null)}
        title="Manual Number Plate Correction"
        maxWidth="md"
      >
        {correctionSession && (
          <form onSubmit={handleCorrectPlate} className="space-y-4 text-xs">
            <div className="p-3 bg-[#1C2541] border border-[#2E3D66] rounded-xl">
              <span className="text-[10px] text-slate-400 uppercase">Current Plate on Record</span>
              <div className="text-base font-mono font-bold text-rose-400 mt-0.5">
                {correctionSession.plate_number}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Corrected License Plate *
              </label>
              <input
                type="text"
                required
                value={newPlate}
                onChange={(e) => setNewPlate(e.target.value.toUpperCase())}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-4 py-2.5 text-sm font-mono font-bold text-cyan-300 uppercase focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Audit Reason *
              </label>
              <textarea
                required
                rows={3}
                placeholder="Explain reason for plate modification (e.g. OCR misread letter 8 as B on camera stream)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl p-3 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="flex justify-end space-x-3 pt-3 border-t border-[#2E3D66]">
              <button
                type="button"
                onClick={() => setCorrectionSession(null)}
                className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCorrecting}
                className="px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl transition disabled:opacity-50"
              >
                {isCorrecting ? 'Saving Correction...' : 'Audit & Update Plate'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Manual Exit Modal */}
      <Modal
        isOpen={!!exitSession}
        onClose={() => setExitSession(null)}
        title="Manual Vehicle Exit Clearance"
        maxWidth="md"
      >
        {exitSession && (
          <form onSubmit={handleConfirmExit} className="space-y-4 text-xs">
            <div className="p-4 bg-[#1C2541] rounded-xl border border-[#2E3D66] space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-400">Vehicle Plate</span>
                <span className="font-mono font-bold text-white text-sm">
                  {exitSession.plate_number}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Entry Timestamp</span>
                <span className="text-slate-200">
                  {new Date(exitSession.entry_time).toLocaleTimeString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Assigned Bay</span>
                <span className="font-mono text-cyan-300">
                  {exitSession.slot_number || 'General Lot'}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Outbound Gate Barrier
              </label>
              <select
                value={exitGate}
                onChange={(e) => setExitGate(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="North Gate Exit">North Gate Exit Barrier</option>
                <option value="South Engineering Exit">South Engineering Exit</option>
                <option value="Admin Portico Exit">Admin Portico VIP Exit</option>
              </select>
            </div>

            <div className="flex justify-end space-x-3 pt-3 border-t border-[#2E3D66]">
              <button
                type="button"
                onClick={() => setExitSession(null)}
                className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isExiting}
                className="px-5 py-2 bg-rose-500 hover:bg-rose-400 text-white font-bold rounded-xl transition disabled:opacity-50"
              >
                {isExiting ? 'Clearing...' : 'Authorize Exit & Raise Arm'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Export Modal */}
      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        defaultType="sessions"
      />
    </div>
  );
};
