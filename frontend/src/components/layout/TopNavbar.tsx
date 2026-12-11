import React from 'react';
import { Menu, Bell, Wifi, WifiOff, PlusCircle, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../context/NotificationContext';
import { useNavigate } from 'react-router-dom';

interface TopNavbarProps {
  onOpenSidebar: () => void;
  onOpenQuickEntry?: () => void;
}

export const TopNavbar: React.FC<TopNavbarProps> = ({ onOpenSidebar, onOpenQuickEntry }) => {
  const { user, canManageParking } = useAuth();
  const { wsConnected, toasts } = useNotification();
  const navigate = useNavigate();

  return (
    <header className="h-16 bg-[#11192E] border-b border-[#243254] flex items-center justify-between px-4 sm:px-6 sticky top-0 z-30 shadow-md">
      {/* Left side: Mobile menu & title */}
      <div className="flex items-center space-x-3">
        <button
          onClick={onOpenSidebar}
          className="lg:hidden p-2 rounded-xl text-slate-400 hover:text-white hover:bg-[#1C2541] transition"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="hidden sm:flex items-center space-x-2 text-xs text-slate-400">
          <span className="text-slate-300 font-medium">Campus Smart Operations</span>
          <span>/</span>
          <span className="text-cyan-400 font-semibold">Central Parking Management</span>
        </div>
      </div>

      {/* Right side controls */}
      <div className="flex items-center space-x-3 sm:space-x-4">
        {/* Live WebSocket Connection indicator */}
        <div
          title={wsConnected ? 'Live Real-time Telemetry Connected' : 'Connecting to Live Telemetry...'}
          className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border transition ${
            wsConnected
              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
              : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
          }`}
        >
          {wsConnected ? (
            <>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span className="hidden md:inline font-bold">LIVE TELEMETRY</span>
            </>
          ) : (
            <>
              <span className="w-2 h-2 rounded-full bg-amber-400"></span>
              <span className="hidden md:inline font-bold">SYNCING...</span>
            </>
          )}
        </div>

        {/* Quick entry button */}
        {canManageParking && onOpenQuickEntry && (
          <button
            onClick={onOpenQuickEntry}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs shadow-md transition"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Log Vehicle Entry</span>
          </button>
        )}

        {/* Alerts shortcut */}
        <button
          onClick={() => navigate('/alerts')}
          className="p-2 rounded-xl bg-[#1C2541] hover:bg-[#253359] border border-[#2E3D66] text-slate-300 relative transition"
          title="Overcrowding & Security Alarms"
        >
          <Bell className="w-4 h-4" />
          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-rose-500 rounded-full animate-ping"></span>
          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-rose-500 rounded-full"></span>
        </button>

        {/* User badge */}
        <div className="flex items-center space-x-2 pl-2 border-l border-[#2E3D66]">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 flex items-center justify-center text-white font-bold text-xs uppercase shadow-inner">
            {user?.full_name?.charAt(0) || 'U'}
          </div>
          <div className="hidden xl:block text-left">
            <span className="block text-xs font-semibold text-white leading-tight">
              {user?.full_name}
            </span>
            <span className="block text-[10px] text-slate-400 capitalize">
              {user?.role}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
};
