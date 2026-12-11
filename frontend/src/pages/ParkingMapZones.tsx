import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { ParkingZone, ParkingSlot } from '../types';
import { ParkingMapCanvas } from '../components/map/ParkingMapCanvas';
import { ZoneCard } from '../components/map/ZoneCard';
import { LoadingState } from '../components/common/LoadingState';
import { Modal } from '../components/common/Modal';
import { Badge } from '../components/common/Badge';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import { wsService } from '../services/websocket';
import { Car, Zap, Accessibility, ShieldCheck, RefreshCw } from 'lucide-react';

export const ParkingMapZones: React.FC = () => {
  const [zones, setZones] = useState<ParkingZone[]>([]);
  const [slots, setSlots] = useState<ParkingSlot[]>([]);
  const [selectedZoneId, setSelectedZoneId] = useState<number | undefined>(undefined);
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [isLoading, setIsLoading] = useState(true);

  // Selected slot for modal
  const [selectedSlot, setSelectedSlot] = useState<ParkingSlot | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const { canManageParking } = useAuth();
  const { addToast } = useNotification();

  const loadData = async () => {
    try {
      const [zonesRes, slotsRes] = await Promise.all([
        api.get('/zones'),
        api.get('/slots'),
      ]);
      setZones(zonesRes.data);
      setSlots(slotsRes.data);
    } catch (err) {
      console.error('Error loading map data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();

    const unreg = wsService.on('*', () => {
      loadData();
    });

    return () => {
      unreg();
    };
  }, []);

  const handleToggleOccupancy = async () => {
    if (!selectedSlot) return;
    setIsUpdating(true);
    try {
      const res = await api.put(`/slots/${selectedSlot.id}/toggle-occupancy`);
      setSelectedSlot(res.data);
      addToast({
        type: 'success',
        title: 'Slot Updated',
        message: `Slot ${res.data.slot_number} marked as ${res.data.is_occupied ? 'OCCUPIED' : 'FREE'}.`,
      });
      loadData();
    } catch {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: 'Could not change slot occupancy.',
      });
    } finally {
      setIsUpdating(false);
    }
  };

  if (isLoading) {
    return <LoadingState message="Rendering campus zones and slot topography..." />;
  }

  // Filter slots
  const filteredSlots = slots.filter((slot) => {
    if (selectedZoneId && slot.zone_id !== selectedZoneId) return false;
    if (typeFilter !== 'ALL' && slot.slot_type !== typeFilter) return false;
    if (statusFilter === 'AVAILABLE' && slot.is_occupied) return false;
    if (statusFilter === 'OCCUPIED' && !slot.is_occupied) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight">
            Live Parking Map & Zones
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time geospatial layout of all campus zones and telemetry sensors
          </p>
        </div>

        <button
          onClick={loadData}
          className="flex items-center space-x-1.5 px-3 py-1.5 bg-[#1C2541] hover:bg-[#253359] border border-[#2E3D66] rounded-xl text-xs font-semibold text-slate-300 transition"
        >
          <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
          <span>Refresh Telemetry</span>
        </button>
      </div>

      {/* Zone Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div
          onClick={() => setSelectedZoneId(undefined)}
          className={`cursor-pointer p-4 rounded-2xl border transition ${
            selectedZoneId === undefined
              ? 'bg-[#1C2541] border-cyan-500 ring-2 ring-cyan-500/30'
              : 'bg-[#161F38] border-[#2E3D66] hover:border-slate-500'
          }`}
        >
          <span className="text-xs font-mono font-bold text-cyan-400">ALL ZONES</span>
          <h4 className="text-sm font-semibold text-white mt-1">Full Campus Campus-Wide</h4>
          <p className="text-xs text-slate-400 mt-2">
            Total Slots: <strong className="text-white">{slots.length}</strong>
          </p>
          <p className="text-xs text-slate-400">
            Available: <strong className="text-emerald-400">{slots.filter((s) => !s.is_occupied).length}</strong>
          </p>
        </div>

        {zones.map((zone) => (
          <ZoneCard
            key={zone.id}
            zone={zone}
            isSelected={selectedZoneId === zone.id}
            onSelect={(id) => setSelectedZoneId(id)}
          />
        ))}
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-[#161F38] border border-[#2E3D66] rounded-2xl text-xs">
        <div className="flex items-center space-x-2">
          <span className="font-semibold text-slate-400">Filter By Bay Type:</span>
          {['ALL', 'STANDARD', 'EV', 'VIP', 'HANDICAP', 'MOTORCYCLE'].map((type) => (
            <button
              key={type}
              onClick={() => setTypeFilter(type)}
              className={`px-2.5 py-1 rounded-lg border font-medium transition ${
                typeFilter === type
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                  : 'bg-[#1C2541] text-slate-400 border-transparent hover:text-white'
              }`}
            >
              {type}
            </button>
          ))}
        </div>

        <div className="flex items-center space-x-2">
          <span className="font-semibold text-slate-400">Status:</span>
          {['ALL', 'AVAILABLE', 'OCCUPIED'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 rounded-lg border font-medium transition ${
                statusFilter === st
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                  : 'bg-[#1C2541] text-slate-400 border-transparent hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Grid Canvas */}
      <ParkingMapCanvas
        zones={zones}
        slots={filteredSlots}
        selectedZoneId={selectedZoneId}
        onSlotClick={(slot) => setSelectedSlot(slot)}
      />

      {/* Slot Details Modal */}
      <Modal
        isOpen={!!selectedSlot}
        onClose={() => setSelectedSlot(null)}
        title={`Parking Bay ${selectedSlot?.slot_number} Telemetry`}
        maxWidth="sm"
      >
        {selectedSlot && (
          <div className="space-y-4 text-xs">
            <div className="p-4 bg-[#1C2541] rounded-xl border border-[#2E3D66] flex items-center justify-between">
              <div>
                <span className="text-[10px] text-slate-400 uppercase">Slot Status</span>
                <div className="text-base font-bold text-white mt-0.5">
                  {selectedSlot.is_occupied ? (
                    <span className="text-rose-400 flex items-center space-x-1.5">
                      <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                      <span>OCCUPIED</span>
                    </span>
                  ) : (
                    <span className="text-emerald-400 flex items-center space-x-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                      <span>AVAILABLE</span>
                    </span>
                  )}
                </div>
              </div>
              <Badge variant={selectedSlot.slot_type === 'EV' ? 'info' : 'purple'}>
                {selectedSlot.slot_type}
              </Badge>
            </div>

            <div className="space-y-2 text-slate-300">
              <div className="flex justify-between py-1.5 border-b border-[#2E3D66]">
                <span className="text-slate-400">Zone</span>
                <span className="font-semibold text-white">
                  {zones.find((z) => z.id === selectedSlot.zone_id)?.name}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#2E3D66]">
                <span className="text-slate-400">Floor Level</span>
                <span className="font-mono text-white">{selectedSlot.floor_level}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#2E3D66]">
                <span className="text-slate-400">Current Vehicle</span>
                <span className="font-mono font-bold text-cyan-300">
                  {selectedSlot.current_plate || 'None (Empty)'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#2E3D66]">
                <span className="text-slate-400">Sensor ID</span>
                <span className="font-mono text-slate-300">
                  {selectedSlot.sensor_id || 'LoRa-ULTRASONIC-01'}
                </span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-400">Last Status Change</span>
                <span className="text-slate-300">
                  {new Date(selectedSlot.last_status_change).toLocaleTimeString()}
                </span>
              </div>
            </div>

            {canManageParking && (
              <div className="pt-3 border-t border-[#2E3D66]">
                <button
                  onClick={handleToggleOccupancy}
                  disabled={isUpdating}
                  className={`w-full py-2.5 rounded-xl font-bold transition ${
                    selectedSlot.is_occupied
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                      : 'bg-rose-500 hover:bg-rose-400 text-white'
                  }`}
                >
                  {isUpdating
                    ? 'Updating Telemetry...'
                    : selectedSlot.is_occupied
                    ? 'Manually Free Up Bay'
                    : 'Manually Mark Bay Occupied'}
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
