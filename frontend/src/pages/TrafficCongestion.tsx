import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { LoadingState } from '../components/common/LoadingState';
import { Badge } from '../components/common/Badge';
import { Modal } from '../components/common/Modal';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import {
  TrendingUp, Clock, AlertCircle, ArrowRight, ShieldAlert,
  BarChart2, Activity, Zap, Sliders, RefreshCw, CheckCircle2,
  Users, AlertTriangle
} from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, BarChart, Bar, Legend
} from 'recharts';

export const TrafficCongestion: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Threshold Configuration Modal
  const [selectedZone, setSelectedZone] = useState<any>(null);
  const [warnPct, setWarnPct] = useState<number>(75);
  const [critPct, setCritPct] = useState<number>(90);
  const [isSavingThreshold, setIsSavingThreshold] = useState(false);

  const { canManageParking } = useAuth();
  const { addToast } = useNotification();

  const fetchAnalytics = async (silent = false) => {
    if (!silent) setIsLoading(true);
    else setIsRefreshing(true);
    try {
      const res = await api.get('/congestion/analytics');
      setData(res.data);
    } catch (err) {
      console.error('Error fetching congestion data:', err);
      addToast({
        type: 'error',
        title: 'Telemetry Error',
        message: 'Could not retrieve live traffic and queue telemetry.',
      });
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, []);

  const handleUpdateThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedZone) return;

    if (warnPct >= critPct) {
      addToast({
        type: 'warning',
        title: 'Invalid Thresholds',
        message: 'Warning threshold must be strictly less than critical threshold.',
      });
      return;
    }

    setIsSavingThreshold(true);
    try {
      await api.put(`/congestion/thresholds/${selectedZone.zone_id}?warning_pct=${warnPct}&critical_pct=${critPct}`);
      addToast({
        type: 'success',
        title: 'Zone Thresholds Updated',
        message: `${selectedZone.zone_name}: Warning ${warnPct}% | Critical ${critPct}% saved and logged to audit trail.`,
      });
      setSelectedZone(null);
      fetchAnalytics(true);
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: err.response?.data?.detail || 'Could not update threshold setting.',
      });
    } finally {
      setIsSavingThreshold(false);
    }
  };

  const handleTriggerAlertEvaluation = async () => {
    try {
      const res = await api.post('/congestion/evaluate-alerts');
      addToast({
        type: 'info',
        title: 'Overcrowding Evaluated',
        message: `Evaluated ${res.data.evaluated_zones} zones. Active alerts: ${res.data.active_alerts_count}.`,
      });
      fetchAnalytics(true);
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Evaluation Error',
        message: err.response?.data?.detail || 'Could not evaluate alerts.',
      });
    }
  };

  if (isLoading || !data) {
    return <LoadingState message="Analyzing campus traffic, queue lengths and waiting times..." />;
  }

  const forecastData = data.demand_forecast?.forecast_horizons?.map((pt: any) => ({
    time: pt.time_label,
    arrivals: pt.predicted_arrivals,
    departures: pt.predicted_departures,
    vehicles_inside: pt.projected_vehicles_inside,
  })) || [];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center space-x-2">
            <span>AI Traffic & Congestion Analytics</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Gate queue lengths, event-based waiting times, zone occupancies, predictive demand & overcrowding alarms
          </p>
        </div>

        <div className="flex items-center space-x-2 self-start sm:self-auto">
          <Badge
            variant={
              data.congestion_status === 'SMOOTH'
                ? 'success'
                : data.congestion_status === 'MODERATE'
                ? 'warning'
                : 'danger'
            }
          >
            CAMPUS CONGESTION: {data.congestion_status} ({data.overall_congestion_index}/100)
          </Badge>

          <button
            onClick={() => fetchAnalytics(true)}
            disabled={isRefreshing}
            className="p-2 bg-[#1C2541] hover:bg-[#253256] text-slate-300 border border-[#2E3D66] rounded-xl text-xs transition"
            title="Refresh telemetry"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-cyan-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Active Overcrowding Alert Banner (if any) */}
      {data.active_overcrowding_alerts > 0 && (
        <div className="p-4 bg-rose-500/15 border border-rose-500/30 rounded-2xl flex items-center justify-between text-xs text-rose-300">
          <div className="flex items-center space-x-3">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
            <div>
              <strong className="font-bold text-white block">
                {data.active_overcrowding_alerts} Active Overcrowding Alert(s) Detected
              </strong>
              <span>
                One or more zones have breached critical threshold limits. Egress diversion recommended.
              </span>
            </div>
          </div>
          <button
            onClick={handleTriggerAlertEvaluation}
            className="px-3 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 rounded-xl font-bold transition"
          >
            Re-evaluate Alarms
          </button>
        </div>
      )}

      {/* Gate Queues & Waiting Times Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center space-x-2">
            <Clock className="w-4 h-4 text-cyan-400" />
            <span>Monitored Gate Queues & Calculated Wait Times</span>
          </h3>
          <span className="text-[11px] text-slate-400">
            Total waiting in queues: <strong className="text-white">{data.total_vehicles_in_queue} vehicles</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
          {data.gate_queues?.map((g: any, idx: number) => (
            <div
              key={idx}
              className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-4 shadow-lg flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-200 truncate mr-1" title={g.gate_name}>
                    {g.gate_name}
                  </span>
                  <Badge
                    variant={g.status === 'SMOOTH' ? 'success' : g.status === 'MODERATE' ? 'warning' : 'danger'}
                    size="sm"
                  >
                    {g.status}
                  </Badge>
                </div>

                <div className="flex items-baseline space-x-2 mt-2">
                  <span className="text-3xl font-extrabold text-white font-mono">
                    {g.queue_length}
                  </span>
                  <span className="text-[11px] text-slate-400">in queue</span>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-[#2E3D66]/60 grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-[10px] text-slate-400 block">Avg Wait</span>
                  <strong className="text-cyan-300 font-mono">{g.avg_wait_formatted}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Throughput</span>
                  <strong className="text-slate-300 font-mono">{g.flow_rate_cars_per_hour} /hr</strong>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Zone Occupancies with Configurable Thresholds */}
      <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white tracking-wide flex items-center space-x-2">
              <Activity className="w-4 h-4 text-cyan-400" />
              <span>Zone Occupancies & Configurable Congestion Thresholds</span>
            </h3>
            <p className="text-xs text-slate-400">
              Live capacity monitoring against configured Warning ({warnPct}%) and Critical ({critPct}%) levels
            </p>
          </div>
          {canManageParking && (
            <span className="text-[11px] text-cyan-400 font-semibold">
              Click any zone card to configure thresholds
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
          {data.zone_occupancies?.map((z: any) => (
            <div
              key={z.zone_id}
              onClick={() => {
                if (canManageParking) {
                  setSelectedZone(z);
                  setWarnPct(z.warning_threshold_pct);
                  setCritPct(z.critical_threshold_pct);
                }
              }}
              className={`p-3.5 bg-[#1C2541] rounded-xl border border-[#2E3D66] transition flex flex-col justify-between ${
                canManageParking ? 'cursor-pointer hover:border-cyan-400/60' : ''
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-semibold text-xs text-white truncate mr-1">{z.zone_name}</span>
                  <Badge
                    variant={
                      z.congestion_level === 'SMOOTH'
                        ? 'success'
                        : z.congestion_level === 'MODERATE'
                        ? 'warning'
                        : 'danger'
                    }
                    size="sm"
                  >
                    {z.congestion_level}
                  </Badge>
                </div>

                <div className="flex items-baseline justify-between my-2">
                  <span className="text-2xl font-black text-white font-mono">{z.occupancy_pct}%</span>
                  <span className="text-[11px] text-slate-400 font-mono">
                    {z.occupied_count} / {z.total_capacity} bays
                  </span>
                </div>

                <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden mb-2">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      z.occupancy_pct >= z.critical_threshold_pct
                        ? 'bg-rose-500'
                        : z.occupancy_pct >= z.warning_threshold_pct
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, z.occupancy_pct)}%` }}
                  />
                </div>
              </div>

              <div className="text-[10px] text-slate-400 pt-2 border-t border-[#2E3D66] flex justify-between">
                <span>Warn: {z.warning_threshold_pct}%</span>
                <span>Crit: {z.critical_threshold_pct}%</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Near-Term Demand Forecasting Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Forecast Inflow & Outflow */}
        <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-white tracking-wide">
                Near-Term Parking Demand Projection
              </h3>
              <p className="text-xs text-slate-400">
                Forecasted vehicle arrivals vs departures over next 4 hours
              </p>
            </div>
            <TrendingUp className="w-4 h-4 text-cyan-400" />
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={forecastData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#243254" />
                <XAxis dataKey="time" stroke="#64748B" fontSize={11} />
                <YAxis stroke="#64748B" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1C2541',
                    borderColor: '#2E3D66',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#FFF',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                <Bar dataKey="arrivals" name="Predicted Arrivals" fill="#5BC0BE" radius={[4, 4, 0, 0]} />
                <Bar dataKey="departures" name="Predicted Departures" fill="#F59E0B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Projected Campus Load Timeline */}
        <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-white tracking-wide">
                Projected Internal Campus Vehicle Load
              </h3>
              <p className="text-xs text-slate-400">
                Net remaining vehicles inside campus after turnover
              </p>
            </div>
            <Activity className="w-4 h-4 text-cyan-400" />
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={forecastData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#243254" />
                <XAxis dataKey="time" stroke="#64748B" fontSize={11} />
                <YAxis stroke="#64748B" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1C2541',
                    borderColor: '#2E3D66',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#FFF',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                <Line
                  type="monotone"
                  dataKey="vehicles_inside"
                  name="Vehicles Inside Campus"
                  stroke="#38BDF8"
                  strokeWidth={3}
                  dot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* AI Traffic Mitigation Dispatch Box */}
      <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg space-y-3">
        <h3 className="text-sm font-bold text-white tracking-wide flex items-center space-x-2">
          <Zap className="w-4 h-4 text-amber-400" />
          <span>AI Traffic & Dispatch Mitigation Advisory</span>
        </h3>
        <p className="text-xs text-slate-300 bg-[#1C2541] p-3.5 rounded-xl border border-[#2E3D66]">
          {data.demand_forecast?.recommendation || 'Standard gate operations active. Monitor queue depths during dismissal.'}
        </p>
      </div>

      {/* Zone Threshold Config Modal */}
      <Modal
        isOpen={!!selectedZone}
        onClose={() => setSelectedZone(null)}
        title={`Configure Thresholds for ${selectedZone?.zone_name}`}
        maxWidth="md"
      >
        {selectedZone && (
          <form onSubmit={handleUpdateThresholds} className="space-y-4 text-xs">
            <div className="p-3 bg-[#1C2541] rounded-xl border border-[#2E3D66] space-y-1">
              <span className="text-[10px] text-slate-400 uppercase font-semibold">Zone Telemetry</span>
              <div className="text-sm font-bold text-white">{selectedZone.zone_name} ({selectedZone.zone_code})</div>
              <div className="text-slate-400 text-[11px]">
                Capacity: {selectedZone.total_capacity} bays | Current Occupancy: {selectedZone.occupancy_pct}%
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Warning Threshold Percentage ({warnPct}%)
              </label>
              <input
                type="range"
                min="40"
                max="90"
                step="5"
                value={warnPct}
                onChange={(e) => setWarnPct(Number(e.target.value))}
                className="w-full accent-amber-500 cursor-pointer"
              />
              <span className="text-[10px] text-slate-500">Triggers cautionary notification and throttled entry warning.</span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Critical Overcrowding Threshold ({critPct}%)
              </label>
              <input
                type="range"
                min="50"
                max="100"
                step="5"
                value={critPct}
                onChange={(e) => setCritPct(Number(e.target.value))}
                className="w-full accent-rose-500 cursor-pointer"
              />
              <span className="text-[10px] text-slate-500">Generates immediate OvercrowdingAlert and logs security dispatch recommendation.</span>
            </div>

            <div className="flex justify-end space-x-2 pt-3 border-t border-[#2E3D66]">
              <button
                type="button"
                onClick={() => setSelectedZone(null)}
                className="px-4 py-2 bg-[#1C2541] text-slate-400 rounded-xl font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingThreshold}
                className="px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl"
              >
                Save Thresholds
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
