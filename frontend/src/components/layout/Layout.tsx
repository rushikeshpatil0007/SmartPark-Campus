import React, { useState, useEffect } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopNavbar } from './TopNavbar';
import { Modal } from '../common/Modal';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../context/NotificationContext';
import api from '../../services/api';
import { ParkingZone, ParkingSlot } from '../../types';

export const Layout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isQuickEntryOpen, setIsQuickEntryOpen] = useState(false);
  const [zones, setZones] = useState<ParkingZone[]>([]);
  const [slots, setSlots] = useState<ParkingSlot[]>([]);
  
  // Quick Entry Form
  const [plate, setPlate] = useState('');
  const [vehicleType, setVehicleType] = useState('CAR');
  const [gate, setGate] = useState('North Gate A');
  const [selectedZoneId, setSelectedZoneId] = useState<number | ''>('');
  const [selectedSlotId, setSelectedSlotId] = useState<number | ''>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  const { token, isLoading } = useAuth();
  const { addToast } = useNotification();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isLoading && !token) {
      navigate('/login');
    }
  }, [token, isLoading, navigate]);

  useEffect(() => {
    if (token) {
      api.get('/zones').then((res) => {
        setZones(res.data);
        if (res.data.length > 0) setSelectedZoneId(res.data[0].id);
      }).catch(console.error);
    }
  }, [token]);

  useEffect(() => {
    if (selectedZoneId) {
      api.get(`/zones/${selectedZoneId}/slots`).then((res) => {
        setSlots(res.data.filter((s: ParkingSlot) => !s.is_occupied));
      }).catch(console.error);
    }
  }, [selectedZoneId]);

  // Real-time duplicate check as operator types license plate
  useEffect(() => {
    if (plate.trim().length >= 4) {
      const timer = setTimeout(() => {
        api.get(`/sessions/check-duplicate/${encodeURIComponent(plate.trim().toUpperCase())}`)
          .then((res) => {
            if (res.data.has_duplicate) {
              setDuplicateWarning(res.data.message);
            } else {
              setDuplicateWarning(null);
            }
          })
          .catch(() => setDuplicateWarning(null));
      }, 400);
      return () => clearTimeout(timer);
    } else {
      setDuplicateWarning(null);
    }
  }, [plate]);

  const handleRecordEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plate.trim()) return;

    setIsSubmitting(true);
    try {
      const res = await api.post('/sessions/entry', {
        plate_number: plate.trim().toUpperCase(),
        vehicle_type: vehicleType,
        entry_gate: gate,
        zone_id: selectedZoneId ? Number(selectedZoneId) : undefined,
        slot_id: selectedSlotId ? Number(selectedSlotId) : undefined,
        is_simulated: false,
      });

      addToast({
        type: 'success',
        title: 'Vehicle Entry Recorded',
        message: `Plate ${plate.toUpperCase()} registered at ${gate}`,
      });

      setIsQuickEntryOpen(false);
      setPlate('');
      setDuplicateWarning(null);
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Entry Failed',
        message: err.response?.data?.detail || 'Failed to log vehicle entry.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0B132B] flex items-center justify-center text-cyan-400">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-10 h-10 border-4 border-cyan-400 border-t-transparent rounded-full animate-spin"></div>
          <span className="text-sm font-semibold tracking-wider">INITIALIZING CAMPUSPARK AI...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B132B] flex flex-col lg:flex-row text-slate-100 font-sans">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        <TopNavbar
          onOpenSidebar={() => setSidebarOpen(true)}
          onOpenQuickEntry={() => setIsQuickEntryOpen(true)}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto animate-fade-in">
          <Outlet />
        </main>
      </div>

      {/* Quick Entry Modal */}
      <Modal
        isOpen={isQuickEntryOpen}
        onClose={() => setIsQuickEntryOpen(false)}
        title="Record Vehicle Entry (Barrier Gate)"
        maxWidth="md"
      >
        <form onSubmit={handleRecordEntry} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Vehicle License Plate *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. KA01AB1234"
              value={plate}
              onChange={(e) => setPlate(e.target.value.toUpperCase())}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-4 py-2.5 text-sm font-mono font-bold text-cyan-300 uppercase focus:outline-none focus:border-cyan-500"
            />
            {duplicateWarning && (
              <div className="mt-2 p-2.5 bg-rose-950/60 border border-rose-500/50 rounded-xl text-rose-300 text-xs flex items-start space-x-2">
                <span>⚠️</span>
                <span>{duplicateWarning}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Vehicle Type
              </label>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="CAR">Car / Sedan</option>
                <option value="SUV">SUV</option>
                <option value="MOTORCYCLE">Two-Wheeler / Bike</option>
                <option value="EV">Electric Vehicle (EV)</option>
                <option value="BUS">College Bus / Van</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Entry Gate
              </label>
              <select
                value={gate}
                onChange={(e) => setGate(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="North Gate A">North Gate A</option>
                <option value="North Gate B">North Gate B</option>
                <option value="South Gate">South Gate</option>
                <option value="Engineering Gate">Engineering Gate</option>
                <option value="Admin VIP Gate">Admin VIP Gate</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Parking Zone
              </label>
              <select
                value={selectedZoneId}
                onChange={(e) => setSelectedZoneId(Number(e.target.value))}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name} ({z.available_count} free)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Assign Bay / Slot
              </label>
              <select
                value={selectedSlotId}
                onChange={(e) => setSelectedSlotId(e.target.value ? Number(e.target.value) : '')}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="">Auto-Assign Next Available</option>
                {slots.map((s) => (
                  <option key={s.id} value={s.id}>
                    Bay {s.slot_number} ({s.slot_type})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end space-x-3 pt-4 border-t border-[#2E3D66]">
            <button
              type="button"
              onClick={() => setIsQuickEntryOpen(false)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs transition disabled:opacity-50"
            >
              {isSubmitting ? 'Logging...' : 'Confirm & Open Barrier'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
