import React, { useState } from 'react';
import { ParkingSlot, ParkingZone } from '../../types';
import { Car, Zap, Accessibility, ShieldCheck, CheckCircle2, Clock } from 'lucide-react';

interface ParkingMapCanvasProps {
  zones: ParkingZone[];
  slots: ParkingSlot[];
  selectedZoneId?: number;
  onSlotClick?: (slot: ParkingSlot) => void;
}

export const ParkingMapCanvas: React.FC<ParkingMapCanvasProps> = ({
  zones,
  slots,
  selectedZoneId,
  onSlotClick,
}) => {
  const [hoveredSlot, setHoveredSlot] = useState<ParkingSlot | null>(null);

  const filteredSlots = selectedZoneId
    ? slots.filter((s) => s.zone_id === selectedZoneId)
    : slots;

  const getSlotColor = (slot: ParkingSlot) => {
    if (slot.is_occupied) return 'bg-rose-500/20 border-rose-500/60 text-rose-300';
    if (slot.is_reserved) return 'bg-purple-500/20 border-purple-500/60 text-purple-300';
    if (slot.slot_type === 'EV') return 'bg-cyan-500/20 border-cyan-500/60 text-cyan-300';
    if (slot.slot_type === 'HANDICAP') return 'bg-blue-500/20 border-blue-500/60 text-blue-300';
    return 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300 hover:border-emerald-400';
  };

  const getSlotIcon = (slot: ParkingSlot) => {
    if (slot.is_occupied) return <Car className="w-4 h-4 text-rose-400" />;
    if (slot.slot_type === 'EV') return <Zap className="w-4 h-4 text-cyan-400" />;
    if (slot.slot_type === 'HANDICAP') return <Accessibility className="w-4 h-4 text-blue-400" />;
    if (slot.slot_type === 'VIP') return <ShieldCheck className="w-4 h-4 text-purple-400" />;
    return <span className="text-[11px] font-bold font-mono text-emerald-400">FREE</span>;
  };

  return (
    <div className="bg-[#121A30] border border-[#2E3D66] rounded-2xl p-6 shadow-xl relative overflow-hidden">
      {/* Campus Map Header / Legend */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#2E3D66]/70 mb-6">
        <div>
          <h3 className="text-base font-bold text-white flex items-center space-x-2">
            <span>Live Interactive Campus Parking Grid</span>
            <span className="text-xs px-2 py-0.5 bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 rounded-full font-normal">
              Real-time Telemetry
            </span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Displaying {filteredSlots.length} monitored bays across campus
          </p>
        </div>

        {/* Legend */}
        <div className="flex items-center space-x-3 text-xs flex-wrap gap-y-2">
          <div className="flex items-center space-x-1.5">
            <span className="w-3 h-3 rounded bg-emerald-500/20 border border-emerald-500"></span>
            <span className="text-slate-300">Available</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-3 h-3 rounded bg-rose-500/20 border border-rose-500"></span>
            <span className="text-slate-300">Occupied</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-3 h-3 rounded bg-purple-500/20 border border-purple-500"></span>
            <span className="text-slate-300">VIP / Reserved</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-3 h-3 rounded bg-cyan-500/20 border border-cyan-500"></span>
            <span className="text-slate-300">EV Station</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-3 h-3 rounded bg-blue-500/20 border border-blue-500"></span>
            <span className="text-slate-300">Handicap</span>
          </div>
        </div>
      </div>

      {/* Visual Campus Schematic Layout */}
      <div className="mb-4 bg-[#0B132B] border border-[#2E3D66] rounded-xl p-3 flex items-center justify-between text-xs text-slate-400">
        <div className="flex items-center space-x-2">
          <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></span>
          <span>North Gate Inbound ANPR Gate A</span>
        </div>
        <div className="text-[11px] text-cyan-400 font-mono">
          MAIN CAMPUS ARTERY BOULEVARD (SPEED LIMIT 20 KM/H)
        </div>
        <div className="flex items-center space-x-2">
          <span>South Engineering Gate Outbound</span>
          <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
        </div>
      </div>

      {/* Slots Grid */}
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 gap-3">
        {filteredSlots.map((slot) => {
          const zone = zones.find((z) => z.id === slot.zone_id);
          return (
            <div
              key={slot.id}
              onClick={() => onSlotClick && onSlotClick(slot)}
              onMouseEnter={() => setHoveredSlot(slot)}
              onMouseLeave={() => setHoveredSlot(null)}
              className={`cursor-pointer rounded-xl border p-2.5 flex flex-col items-center justify-between transition-all transform hover:scale-105 duration-150 min-h-[85px] relative ${getSlotColor(
                slot
              )}`}
            >
              <div className="w-full flex items-center justify-between text-[10px] font-mono opacity-80">
                <span>{slot.floor_level}</span>
                <span className="font-bold">{slot.slot_number}</span>
              </div>

              <div className="my-1.5">{getSlotIcon(slot)}</div>

              <div className="w-full text-center">
                {slot.is_occupied ? (
                  <span className="text-[9px] font-mono font-bold bg-slate-900/80 px-1 py-0.5 rounded text-rose-300 block truncate max-w-full">
                    {slot.current_plate || 'PARKED'}
                  </span>
                ) : (
                  <span className="text-[9px] opacity-70 block truncate">
                    {slot.slot_type}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Hover Info Tooltip Bar */}
      {hoveredSlot && (
        <div className="mt-6 p-4 rounded-xl bg-[#1C2541] border border-cyan-500/40 flex flex-wrap items-center justify-between text-xs text-slate-300 shadow-xl animate-fade-in">
          <div className="flex items-center space-x-3">
            <span className="text-base font-bold text-white font-mono">{hoveredSlot.slot_number}</span>
            <span className="text-slate-400">|</span>
            <span>Zone: <strong className="text-slate-200">{zones.find((z) => z.id === hoveredSlot.zone_id)?.name || 'General'}</strong></span>
            <span className="text-slate-400">|</span>
            <span>Type: <strong className="text-slate-200">{hoveredSlot.slot_type}</strong></span>
            <span className="text-slate-400">|</span>
            <span>Sensor: <code className="text-cyan-400 font-mono">{hoveredSlot.sensor_id || 'ULTRASONIC-ACTIVE'}</code></span>
          </div>
          <div className="flex items-center space-x-4">
            <span className="flex items-center space-x-1">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>Status changed: {new Date(hoveredSlot.last_status_change).toLocaleTimeString()}</span>
            </span>
            <span className="text-slate-400 italic">Click slot to manage occupancy</span>
          </div>
        </div>
      )}
    </div>
  );
};
