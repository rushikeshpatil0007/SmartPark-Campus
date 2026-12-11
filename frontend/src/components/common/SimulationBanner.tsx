import React from 'react';
import { Radio, AlertTriangle } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../context/NotificationContext';

interface SimulationBannerProps {
  isSimulating: boolean;
  onToggle?: (newState: boolean) => void;
}

export const SimulationBanner: React.FC<SimulationBannerProps> = ({ isSimulating, onToggle }) => {
  const { canManageParking } = useAuth();
  const { addToast } = useNotification();

  const handleToggle = async () => {
    try {
      const next = !isSimulating;
      await api.post(`/settings/simulation/toggle?enable=${next}`);
      if (onToggle) onToggle(next);
      addToast({
        type: next ? 'warning' : 'info',
        title: 'Simulation Mode Updated',
        message: next
          ? 'Live simulation mode is now ACTIVE. Background events are tagged as [SIMULATED].'
          : 'Simulation mode PAUSED. Only physical/manual inputs will register.',
      });
    } catch {
      addToast({
        type: 'error',
        title: 'Simulation Toggle Failed',
        message: 'Could not change simulation state.',
      });
    }
  };

  if (!isSimulating) {
    return (
      <div className="bg-slate-900/60 border border-slate-700/60 px-4 py-2.5 rounded-xl flex items-center justify-between text-xs text-slate-400 mb-4">
        <div className="flex items-center space-x-2">
          <span className="w-2 h-2 rounded-full bg-slate-500"></span>
          <span>
            Hardware Mode: <strong className="text-slate-300">Live Hardware ANPR & Manual Operations</strong> (Simulation Paused)
          </span>
        </div>
        {canManageParking && (
          <button
            onClick={handleToggle}
            className="px-2.5 py-1 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 rounded-lg font-medium transition"
          >
            Start Background Simulation
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="bg-amber-950/40 border border-amber-500/30 px-4 py-2.5 rounded-xl flex items-center justify-between text-xs text-amber-200/90 mb-4 shadow-sm">
      <div className="flex items-center space-x-2.5">
        <span className="relative flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500"></span>
        </span>
        <div className="flex items-center space-x-2">
          <Radio className="w-3.5 h-3.5 text-amber-400" />
          <span>
            <strong className="text-amber-300 font-bold tracking-wide">SIMULATION MODE ACTIVE:</strong> Physical CCTV/AI hardware is simulated. Events are clearly labelled with <code className="px-1 py-0.5 bg-amber-900/60 text-amber-300 rounded font-mono text-[11px] font-bold border border-amber-500/40">[SIMULATED]</code>.
          </span>
        </div>
      </div>
      {canManageParking && (
        <button
          onClick={handleToggle}
          className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded-lg font-medium transition"
        >
          Pause Simulation
        </button>
      )}
    </div>
  );
};
