import React from 'react';
import { ParkingZone } from '../../types';
import { Badge } from '../common/Badge';

interface ZoneCardProps {
  zone: ParkingZone;
  isSelected: boolean;
  onSelect: (zoneId: number) => void;
}

export const ZoneCard: React.FC<ZoneCardProps> = ({ zone, isSelected, onSelect }) => {
  const getStatusBadge = () => {
    if (zone.occupancy_pct >= zone.critical_threshold_pct) {
      return <Badge variant="danger">CRITICAL ({zone.occupancy_pct}%)</Badge>;
    }
    if (zone.occupancy_pct >= zone.warning_threshold_pct) {
      return <Badge variant="warning">CONGESTED ({zone.occupancy_pct}%)</Badge>;
    }
    return <Badge variant="success">NORMAL ({zone.occupancy_pct}%)</Badge>;
  };

  return (
    <div
      onClick={() => onSelect(zone.id)}
      className={`cursor-pointer p-4 rounded-2xl border transition-all duration-200 ${
        isSelected
          ? 'bg-[#1C2541] border-cyan-500 ring-2 ring-cyan-500/30 shadow-lg'
          : 'bg-[#161F38] border-[#2E3D66] hover:border-slate-500'
      }`}
    >
      <div className="flex items-center justify-between mb-2">
        <span
          className="text-xs font-mono font-bold px-2 py-0.5 rounded text-white"
          style={{ backgroundColor: zone.color_hex }}
        >
          {zone.code}
        </span>
        {getStatusBadge()}
      </div>
      <h4 className="text-sm font-semibold text-white truncate">{zone.name}</h4>
      <p className="text-xs text-slate-400 mt-1 line-clamp-1">{zone.description || 'Campus Parking'}</p>

      {/* Progress bar */}
      <div className="mt-3">
        <div className="flex justify-between text-xs text-slate-400 mb-1">
          <span>Occupancy</span>
          <span className="font-semibold text-slate-200">
            {zone.occupied_count} / {zone.total_capacity} bays
          </span>
        </div>
        <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              zone.occupancy_pct >= zone.critical_threshold_pct
                ? 'bg-rose-500'
                : zone.occupancy_pct >= zone.warning_threshold_pct
                ? 'bg-amber-500'
                : 'bg-emerald-500'
            }`}
            style={{ width: `${Math.min(zone.occupancy_pct, 100)}%` }}
          />
        </div>
      </div>

      <div className="mt-3 pt-2 border-t border-[#2E3D66]/60 flex items-center justify-between text-[11px] text-slate-400">
        <span>Available: <strong className="text-emerald-400">{zone.available_count}</strong></span>
        <span>Rate: <strong className="text-slate-200">{zone.hourly_rate > 0 ? `₹${zone.hourly_rate}/h` : 'Free'}</strong></span>
      </div>
    </div>
  );
};
