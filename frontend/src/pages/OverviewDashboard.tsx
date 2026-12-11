import React, { useState, useEffect, useCallback } from 'react';
import {
  Car, Bike, ParkingSquare, Video, AlertTriangle, ShieldAlert,
  TrendingUp, Download, Eye, RefreshCw, Clock, MapPin,
  Activity, ArrowUpRight, CheckCircle2, ChevronRight, Zap,
  AlertCircle, Users, HardDrive, Filter, X
} from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, BarChart, Bar, Legend, Cell
} from 'recharts';
import api from '../services/api';
import { DashboardSummary, ParkingZone } from '../types';
import { StatCard } from '../components/common/StatCard';
import { SimulationBanner } from '../components/common/SimulationBanner';
import { LoadingState } from '../components/common/LoadingState';
import { EmptyState } from '../components/common/EmptyState';
import { ExportModal } from '../components/reports/ExportModal';
import { Badge } from '../components/common/Badge';
import { useNavigate } from 'react-router-dom';
import { wsService } from '../services/websocket';
import { useNotification } from '../context/NotificationContext';

export const OverviewDashboard: React.FC = () => {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [zones, setZones] = useState<ParkingZone[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isExportOpen, setIsExportOpen] = useState(false);

  // Filters
  const [dateRange, setDateRange] = useState<string>('today');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState<string>('ALL');
  const [selectedZoneId, setSelectedZoneId] = useState<string>('ALL');
  const [showCustomDateModal, setShowCustomDateModal] = useState<boolean>(false);

  const navigate = useNavigate();
  const { addToast } = useNotification();

  // Load Zones for Filter Dropdown
  useEffect(() => {
    api.get('/zones')
      .then((res) => setZones(res.data))
      .catch((err) => console.error('Failed to load zones for filters:', err));
  }, []);

  // Fetch Summary with Active Filters
  const fetchSummary = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setIsRefreshing(true);
    setError(null);
    try {
      const params: Record<string, any> = {
        date_range: dateRange,
        vehicle_type: vehicleTypeFilter !== 'ALL' ? vehicleTypeFilter : undefined,
        zone_id: selectedZoneId !== 'ALL' ? Number(selectedZoneId) : undefined,
      };

      if (dateRange === 'custom' && startDate && endDate) {
        params.start_date = startDate;
        params.end_date = endDate;
      }

      const res = await api.get('/dashboard/summary', { params });
      setData(res.data);
    } catch (err: any) {
      console.error('Error fetching dashboard summary:', err);
      setError(err.response?.data?.detail || 'Failed to connect to parking telemetry service.');
    } finally {
      setIsLoading(false);
      if (isManualRefresh) {
        setTimeout(() => setIsRefreshing(false), 500);
      }
    }
  }, [dateRange, startDate, endDate, vehicleTypeFilter, selectedZoneId]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  // Live WebSocket Updates & Polling Fallback
  useEffect(() => {
    const unreg = wsService.on('*', () => {
      fetchSummary();
    });

    // Reliable background polling fallback every 12 seconds
    const interval = setInterval(() => {
      fetchSummary();
    }, 12000);

    return () => {
      unreg();
      clearInterval(interval);
    };
  }, [fetchSummary]);

  const handleAcknowledgeAlert = async (alertId: number) => {
    try {
      await api.post(`/alerts/${alertId}/acknowledge`);
      addToast({
        type: 'success',
        title: 'Alarm Acknowledged',
        message: `Alert #${alertId} acknowledged and resolved.`,
      });
      fetchSummary();
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Error',
        message: 'Could not acknowledge alert.',
      });
    }
  };

  const handleApplyCustomDates = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate || !endDate) return;
    setDateRange('custom');
    setShowCustomDateModal(false);
    fetchSummary();
  };

  const handleClearFilters = () => {
    setDateRange('today');
    setStartDate('');
    setEndDate('');
    setVehicleTypeFilter('ALL');
    setSelectedZoneId('ALL');
  };

  const hasActiveFilters = dateRange !== 'today' || vehicleTypeFilter !== 'ALL' || selectedZoneId !== 'ALL';

  // Loading State
  if (isLoading && !data) {
    return <LoadingState message="Aggregating live campus parking telemetry, sensors, and cameras..." />;
  }

  // Error State with Retry
  if (error && !data) {
    return (
      <div className="bg-[#161F38] border border-rose-500/40 rounded-3xl p-8 max-w-xl mx-auto my-12 text-center space-y-4">
        <div className="p-3 bg-rose-500/20 text-rose-400 rounded-2xl w-14 h-14 mx-auto flex items-center justify-center">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-bold text-white">Telemetry Connection Error</h3>
        <p className="text-xs text-slate-300 leading-relaxed">{error}</p>
        <button
          onClick={() => fetchSummary(true)}
          className="px-5 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs transition"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* Simulation Banner */}
      <SimulationBanner
        isSimulating={data.simulation_mode}
        onToggle={(val) => setData({ ...data, simulation_mode: val })}
      />

      {/* Top Header & Fast Action Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center space-x-2">
            <span>Campus Parking Command Dashboard</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time space occupancy, automated gate telemetry, and incident surveillance
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Manual Refresh Control with Timestamp */}
          <button
            onClick={() => fetchSummary(true)}
            disabled={isRefreshing}
            className="flex items-center space-x-1.5 px-3 py-2 bg-[#1C2541] hover:bg-[#253359] border border-[#2E3D66] rounded-xl text-xs font-semibold text-slate-200 transition disabled:opacity-50"
            title="Refresh latest telemetry metrics"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'Syncing...' : 'Refresh'}</span>
          </button>

          <button
            onClick={() => navigate('/map')}
            className="flex items-center space-x-1.5 px-3 py-2 bg-[#1C2541] hover:bg-[#253359] border border-[#2E3D66] rounded-xl text-xs font-semibold text-slate-200 transition"
          >
            <Eye className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden sm:inline">Interactive Map</span>
          </button>

          <button
            onClick={() => setIsExportOpen(true)}
            className="flex items-center space-x-1.5 px-3.5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs shadow-md transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Reports</span>
          </button>
        </div>
      </div>

      {/* Global Filter Bar */}
      <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-4 shadow-md flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center space-x-1.5 text-slate-400 mr-2">
            <Filter className="w-3.5 h-3.5 text-cyan-400" />
            <span className="font-semibold uppercase tracking-wider text-[11px]">Filters:</span>
          </div>

          {/* Date Range Tabs */}
          <div className="flex items-center space-x-1 bg-[#1C2541] p-1 rounded-xl border border-[#2E3D66]">
            {[
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: '7days', label: 'Last 7 Days' },
              { id: 'custom', label: dateRange === 'custom' ? 'Custom Dates' : 'Custom...' },
            ].map((d) => (
              <button
                key={d.id}
                onClick={() => {
                  if (d.id === 'custom') {
                    setShowCustomDateModal(true);
                  } else {
                    setDateRange(d.id);
                  }
                }}
                className={`px-2.5 py-1 rounded-lg font-medium transition ${
                  dateRange === d.id
                    ? 'bg-cyan-500 text-slate-950 font-bold shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>

          {/* Vehicle Type Filter */}
          <select
            value={vehicleTypeFilter}
            onChange={(e) => setVehicleTypeFilter(e.target.value)}
            className="bg-[#1C2541] border border-[#2E3D66] text-white rounded-xl px-3 py-1.5 focus:outline-none focus:border-cyan-500 font-medium"
          >
            <option value="ALL">All Vehicle Types</option>
            <option value="CAR">Cars / 4-Wheelers</option>
            <option value="MOTORCYCLE">Bikes / Two-Wheelers</option>
            <option value="EV">Electric Vehicles (EV)</option>
            <option value="SUV">SUVs</option>
            <option value="BUS">College Buses / Vans</option>
          </select>

          {/* Campus Zone Filter */}
          <select
            value={selectedZoneId}
            onChange={(e) => setSelectedZoneId(e.target.value)}
            className="bg-[#1C2541] border border-[#2E3D66] text-white rounded-xl px-3 py-1.5 focus:outline-none focus:border-cyan-500 font-medium"
          >
            <option value="ALL">All Campus Zones</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              onClick={handleClearFilters}
              className="flex items-center space-x-1 px-2.5 py-1 text-slate-400 hover:text-rose-400 transition"
              title="Reset all filters to defaults"
            >
              <X className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>

        <div className="text-[11px] text-slate-400 font-mono">
          Updated: {new Date(data.timestamp).toLocaleTimeString()}
        </div>
      </div>

      {/* Primary Metrics Grid (Total, Cars vs Bikes Breakdown, Inside Campus, Circulation) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Parking Capacity & Overall Occupancy */}
        <StatCard
          title="Total Parking Capacity"
          value={data.spaces.total.capacity}
          subtitle={`${data.spaces.total.available} Available | ${data.spaces.total.occupied} Occupied`}
          icon={<ParkingSquare className="w-5 h-5" />}
          color="cyan"
          trend={{
            value: `${data.spaces.total.occupancy_pct}% full`,
            isPositive: data.spaces.total.occupancy_pct < 85,
          }}
        />

        {/* Cars vs Bikes Separated Spaces */}
        <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-slate-400">Cars vs Bikes Allocation</span>
            <div className="flex items-center space-x-1.5 text-xs">
              <span className="p-1 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">
                <Car className="w-3.5 h-3.5" />
              </span>
              <span className="p-1 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <Bike className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            {/* Cars */}
            <div className="p-2.5 rounded-xl bg-[#1C2541] border border-[#2E3D66]">
              <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                <span>Cars (4-Wheel)</span>
                <span className="font-bold text-white">{data.spaces.cars.occupancy_pct}%</span>
              </div>
              <div className="text-lg font-bold text-white font-mono">
                {data.spaces.cars.occupied} / {data.spaces.cars.capacity}
              </div>
              <span className="text-[10px] text-emerald-400 block mt-0.5">
                {data.spaces.cars.available} bays free
              </span>
            </div>

            {/* Bikes */}
            <div className="p-2.5 rounded-xl bg-[#1C2541] border border-[#2E3D66]">
              <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                <span>Two-Wheelers</span>
                <span className="font-bold text-white">{data.spaces.bikes.occupancy_pct}%</span>
              </div>
              <div className="text-lg font-bold text-white font-mono">
                {data.spaces.bikes.occupied} / {data.spaces.bikes.capacity}
              </div>
              <span className="text-[10px] text-emerald-400 block mt-0.5">
                {data.spaces.bikes.available} bays free
              </span>
            </div>
          </div>
        </div>

        {/* Vehicles Currently Inside Campus */}
        <StatCard
          title="Vehicles Inside Campus"
          value={data.vehicles_inside_campus}
          subtitle={`${data.inside_breakdown.cars} Cars • ${data.inside_breakdown.bikes} Bikes • ${data.inside_breakdown.evs} EVs`}
          icon={<Car className="w-5 h-5" />}
          color="emerald"
        />

        {/* Gate Circulation Today */}
        <StatCard
          title="Gate Circulation Today"
          value={data.today_stats.entries + data.today_stats.exits}
          subtitle={`${data.today_stats.entries} Entries | ${data.today_stats.exits} Exits`}
          icon={<TrendingUp className="w-5 h-5" />}
          color="blue"
        />
      </div>

      {/* Secondary Quick Metrics Row: Wait Time, Security Tickets, Camera Count, Overcrowding */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        {/* Average Gate Waiting Time */}
        <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-4 shadow flex items-center justify-between">
          <div>
            <span className="text-[11px] text-slate-400 block">Avg Gate Wait Time</span>
            <span className="text-xl font-mono font-bold text-white mt-0.5 block">
              {data.gate_congestion.avg_wait_sec}s
            </span>
          </div>
          <div className="p-2.5 bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 rounded-xl">
            <Clock className="w-4 h-4" />
          </div>
        </div>

        {/* Active Security Incidents */}
        <div
          onClick={() => navigate('/assistance')}
          className="cursor-pointer bg-[#161F38] hover:border-amber-500/50 border border-[#2E3D66] rounded-2xl p-4 shadow flex items-center justify-between transition"
        >
          <div>
            <span className="text-[11px] text-slate-400 block">Security Incidents</span>
            <span className={`text-xl font-mono font-bold mt-0.5 block ${data.security.active_tickets_count > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
              {data.security.active_tickets_count} Active
            </span>
          </div>
          <div className="p-2.5 bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded-xl">
            <ShieldAlert className="w-4 h-4" />
          </div>
        </div>

        {/* Camera Health Online / Offline */}
        <div
          onClick={() => navigate('/cctv')}
          className="cursor-pointer bg-[#161F38] hover:border-cyan-500/50 border border-[#2E3D66] rounded-2xl p-4 shadow flex items-center justify-between transition"
        >
          <div>
            <span className="text-[11px] text-slate-400 block">CCTV Surveillance</span>
            <span className="text-xl font-mono font-bold text-white mt-0.5 block">
              <span className="text-emerald-400">{data.cameras.online}</span>
              <span className="text-slate-400 text-sm">/{data.cameras.total}</span>
            </span>
          </div>
          <div className="p-2.5 bg-blue-500/10 text-blue-400 border border-blue-500/20 rounded-xl">
            <Video className="w-4 h-4" />
          </div>
        </div>

        {/* Overcrowding Alarms */}
        <div
          onClick={() => navigate('/alerts')}
          className="cursor-pointer bg-[#161F38] hover:border-rose-500/50 border border-[#2E3D66] rounded-2xl p-4 shadow flex items-center justify-between transition"
        >
          <div>
            <span className="text-[11px] text-slate-400 block">Capacity Alarms</span>
            <span className={`text-xl font-mono font-bold mt-0.5 block ${data.security.active_alerts_count > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
              {data.security.active_alerts_count} Triggered
            </span>
          </div>
          <div className="p-2.5 bg-rose-500/10 text-rose-400 border border-rose-500/20 rounded-xl">
            <AlertTriangle className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Active Overcrowding Alarms Bar (Shown when alarms are firing) */}
      {data.security.alerts_preview.length > 0 && (
        <div className="bg-rose-950/30 border border-rose-500/50 rounded-2xl p-4 shadow-lg space-y-2">
          <div className="flex items-center justify-between pb-2 border-b border-rose-500/30">
            <div className="flex items-center space-x-2 text-rose-300 font-bold text-xs">
              <AlertTriangle className="w-4 h-4 text-rose-400 animate-pulse" />
              <span>ACTIVE OVERCROWDING ALARMS ({data.security.alerts_preview.length})</span>
            </div>
            <button
              onClick={() => navigate('/alerts')}
              className="text-xs text-rose-400 hover:underline font-semibold"
            >
              Manage All Alarms →
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
            {data.security.alerts_preview.map((al) => (
              <div
                key={al.id}
                className="bg-[#1C2541] border border-rose-500/30 rounded-xl p-3 flex items-center justify-between"
              >
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-white">{al.zone_name}</span>
                    <Badge variant="danger" size="sm">
                      {al.current_occupancy_pct}% FULL
                    </Badge>
                  </div>
                  <p className="text-[11px] text-slate-300 mt-0.5">{al.message}</p>
                </div>
                <button
                  onClick={() => handleAcknowledgeAlert(al.id)}
                  className="px-2.5 py-1 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 rounded-lg text-[11px] font-bold transition ml-2"
                >
                  Acknowledge
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Visual Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Entry / Exit Trend Timeline Chart (Recharts Responsive) */}
        <div className="lg:col-span-2 bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#2E3D66]/60 mb-4 gap-2">
            <div>
              <h3 className="text-sm font-bold text-white tracking-wide flex items-center space-x-2">
                <Activity className="w-4 h-4 text-cyan-400" />
                <span>Vehicle Entry / Exit Trend Timeline</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Hourly throughput across access points ({dateRange.toUpperCase()})
              </p>
            </div>

            <div className="flex items-center space-x-3 text-xs">
              <span className="flex items-center space-x-1.5">
                <span className="w-3 h-3 rounded-full bg-cyan-400"></span>
                <span className="text-slate-300">Inbound Entries</span>
              </span>
              <span className="flex items-center space-x-1.5">
                <span className="w-3 h-3 rounded-full bg-indigo-400"></span>
                <span className="text-slate-300">Outbound Exits</span>
              </span>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.hourly_trend}>
                <defs>
                  <linearGradient id="entryGradFlow" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#5BC0BE" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#5BC0BE" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="exitGradFlow" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#818CF8" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#818CF8" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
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
                <Area
                  type="monotone"
                  dataKey="entries"
                  name="Entries"
                  stroke="#5BC0BE"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#entryGradFlow)"
                />
                <Area
                  type="monotone"
                  dataKey="exits"
                  name="Exits"
                  stroke="#818CF8"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#exitGradFlow)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Peak Parking Hours Widget */}
        <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#2E3D66]/60 mb-3">
              <div>
                <h3 className="text-sm font-bold text-white tracking-wide flex items-center space-x-1.5">
                  <Clock className="w-4 h-4 text-cyan-400" />
                  <span>Peak Parking Hours</span>
                </h3>
                <p className="text-xs text-slate-400">Campus high-traffic intervals</p>
              </div>
            </div>

            <div className="space-y-3">
              {data.peak_hours.map((peak, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-[#1C2541] border border-[#2E3D66] hover:border-slate-500 transition"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-bold text-white font-mono">{peak.period}</span>
                    <Badge
                      variant={
                        peak.status === 'HIGH'
                          ? 'danger'
                          : peak.status === 'MODERATE'
                          ? 'warning'
                          : 'success'
                      }
                      size="sm"
                    >
                      Index {peak.traffic_index}
                    </Badge>
                  </div>
                  <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden my-1.5">
                    <div
                      className={`h-full rounded-full ${
                        peak.traffic_index >= 85
                          ? 'bg-rose-500'
                          : peak.traffic_index >= 65
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                      style={{ width: `${peak.traffic_index}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className="truncate mr-1">{peak.label}</span>
                    <span className="font-mono text-cyan-400 font-bold whitespace-nowrap">
                      ~{peak.hourly_rate_vehicles} v/h
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={() => navigate('/congestion')}
            className="w-full mt-4 flex items-center justify-center space-x-1.5 py-2.5 bg-[#1C2541] hover:bg-[#253359] border border-[#2E3D66] rounded-xl text-xs font-semibold text-cyan-400 transition"
          >
            <span>View Full Congestion Analytics</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Gate Congestion & Live Queues Table */}
      <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg">
        <div className="flex items-center justify-between pb-3 border-b border-[#2E3D66]/60 mb-4">
          <div>
            <h3 className="text-sm font-bold text-white tracking-wide flex items-center space-x-2">
              <Zap className="w-4 h-4 text-cyan-400" />
              <span>Gate Congestion & Approach Road Status</span>
            </h3>
            <p className="text-xs text-slate-400">Queue telemetry across all physical access points</p>
          </div>
          <span className="text-xs font-mono text-slate-400">
            Speed Limit: <strong className="text-cyan-400">20 km/h</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-3">
          {data.gate_congestion.gates.map((g, idx) => (
            <div
              key={idx}
              className="p-3.5 rounded-xl bg-[#1C2541] border border-[#2E3D66] flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-white truncate mr-1">{g.name}</span>
                  <Badge
                    variant={
                      g.status === 'SMOOTH'
                        ? 'success'
                        : g.status === 'MODERATE'
                        ? 'warning'
                        : 'danger'
                    }
                    size="sm"
                  >
                    {g.status}
                  </Badge>
                </div>

                <div className="flex items-baseline space-x-1.5 my-1">
                  <span className="text-2xl font-black text-white font-mono">{g.queue_length}</span>
                  <span className="text-[11px] text-slate-400">cars in queue</span>
                </div>
              </div>

              <div className="mt-3 pt-2 border-t border-[#2E3D66]/60 text-[11px] text-slate-400 flex items-center justify-between font-mono">
                <span>Wait: <strong className="text-slate-200">{g.avg_wait_sec}s</strong></span>
                <span>{g.flow_rate_cars_per_hour} c/h</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Parking Occupancy by Zone (All Zones Grid) */}
      <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg">
        <div className="flex items-center justify-between pb-3 border-b border-[#2E3D66]/60 mb-4">
          <div>
            <h3 className="text-sm font-bold text-white tracking-wide flex items-center space-x-2">
              <MapPin className="w-4 h-4 text-cyan-400" />
              <span>Parking Occupancy by Zone</span>
            </h3>
            <p className="text-xs text-slate-400">Live capacity status & threshold monitor per lot</p>
          </div>
          <button
            onClick={() => navigate('/map')}
            className="text-xs text-cyan-400 hover:text-cyan-300 font-semibold"
          >
            Open Interactive Map →
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {data.zone_breakdown.map((zone) => (
            <div
              key={zone.id}
              onClick={() => navigate('/map')}
              className="cursor-pointer p-4 rounded-xl bg-[#1C2541] border border-[#2E3D66] hover:border-cyan-500/50 transition flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span
                    className="text-[10px] font-mono font-bold px-2 py-0.5 rounded text-white"
                    style={{ backgroundColor: zone.color_hex }}
                  >
                    {zone.code}
                  </span>
                  <Badge
                    variant={
                      zone.status === 'CRITICAL'
                        ? 'danger'
                        : zone.status === 'WARNING'
                        ? 'warning'
                        : 'success'
                    }
                    size="sm"
                  >
                    {zone.status}
                  </Badge>
                </div>

                <h4 className="text-xs font-bold text-white truncate">{zone.name}</h4>
                <div className="text-lg font-mono font-black text-white mt-1">
                  {zone.occupied_count} / {zone.total_capacity}
                </div>
              </div>

              <div className="mt-3">
                <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden mb-1.5">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      zone.status === 'CRITICAL'
                        ? 'bg-rose-500'
                        : zone.status === 'WARNING'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(zone.occupancy_pct, 100)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Occupancy: <strong className="text-white font-mono">{zone.occupancy_pct}%</strong></span>
                  <span className="text-emerald-400 font-semibold">{zone.available_count} free</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Lower Row: Recent AI Vehicle Detections & Active Security Tickets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Vehicle Detection Events (AI ANPR) */}
        <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl overflow-hidden shadow-lg flex flex-col justify-between">
          <div>
            <div className="p-4 border-b border-[#2E3D66] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white tracking-wide">
                  Recent Vehicle Detection Events (AI ANPR)
                </h3>
                <p className="text-xs text-slate-400">Automated optical recognition at barrier cameras</p>
              </div>
              <button
                onClick={() => navigate('/ai-detections')}
                className="text-xs text-cyan-400 hover:text-cyan-300 font-semibold"
              >
                View All Events →
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#1C2541] text-slate-400 uppercase text-[10px] tracking-wider border-b border-[#2E3D66]">
                  <tr>
                    <th className="px-4 py-2.5">Plate</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5">Gate</th>
                    <th className="px-3 py-2.5">Confidence</th>
                    <th className="px-3 py-2.5">Origin</th>
                    <th className="px-3 py-2.5">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2E3D66]/50">
                  {data.recent_detections.map((det) => (
                    <tr key={det.id} className="hover:bg-[#1C2541]/40 transition">
                      <td className="px-4 py-2.5 font-mono font-bold text-cyan-300">
                        {det.plate_number}
                      </td>
                      <td className="px-3 py-2.5 text-slate-300">{det.vehicle_type}</td>
                      <td className="px-3 py-2.5 text-slate-400 truncate max-w-[110px]">{det.gate}</td>
                      <td className="px-3 py-2.5 font-mono text-emerald-400">
                        {(det.confidence_score * 100).toFixed(0)}%
                      </td>
                      <td className="px-3 py-2.5">
                        {det.is_simulated ? (
                          <Badge variant="simulation" size="sm">
                            SIMULATED
                          </Badge>
                        ) : (
                          <Badge variant="success" size="sm">
                            REAL ANPR
                          </Badge>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-slate-400 whitespace-nowrap">
                        {new Date(det.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Active Security Incidents List */}
        <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-4 shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#2E3D66] mb-3">
              <div>
                <h3 className="text-sm font-bold text-white tracking-wide flex items-center space-x-1.5">
                  <ShieldAlert className="w-4 h-4 text-cyan-400" />
                  <span>Active Security & Assistance Tickets</span>
                </h3>
                <p className="text-xs text-slate-400">Unresolved campus parking assistance requests</p>
              </div>
              <button
                onClick={() => navigate('/assistance')}
                className="text-xs text-cyan-400 hover:text-cyan-300 font-semibold"
              >
                Open Ticket Queue →
              </button>
            </div>

            {data.security.tickets_preview.length === 0 ? (
              <EmptyState
                title="No Active Incidents"
                description="Zero outstanding security assistance tickets on record."
              />
            ) : (
              <div className="space-y-2.5">
                {data.security.tickets_preview.map((ticket) => (
                  <div
                    key={ticket.id}
                    onClick={() => navigate('/assistance')}
                    className="cursor-pointer p-3 rounded-xl bg-[#1C2541] border border-[#2E3D66] hover:border-slate-500 transition flex items-center justify-between text-xs"
                  >
                    <div className="flex items-start space-x-2.5 truncate mr-2">
                      <div className="p-1.5 bg-slate-800 rounded-lg text-cyan-400">
                        <AlertCircle className="w-4 h-4" />
                      </div>
                      <div className="truncate">
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-white capitalize">
                            {ticket.ticket_type.replace('_', ' ')}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {ticket.ticket_number}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {ticket.reporter_name} • {ticket.location_details}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end space-y-1">
                      <Badge
                        variant={
                          ticket.priority === 'URGENT'
                            ? 'danger'
                            : ticket.priority === 'HIGH'
                            ? 'warning'
                            : 'gray'
                        }
                        size="sm"
                      >
                        {ticket.priority}
                      </Badge>
                      <span className="text-[10px] text-slate-500 font-mono">
                        {new Date(ticket.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Custom Date Range Modal */}
      {showCustomDateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-sm bg-[#161F38] border border-[#2E3D66] rounded-2xl shadow-2xl p-6">
            <h3 className="text-base font-bold text-white mb-3">Custom Analytics Date Range</h3>
            <form onSubmit={handleApplyCustomDates} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Start Date & Time</label>
                <input
                  type="datetime-local"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">End Date & Time</label>
                <input
                  type="datetime-local"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-[#2E3D66]">
                <button
                  type="button"
                  onClick={() => setShowCustomDateModal(false)}
                  className="px-3.5 py-1.5 bg-slate-800 text-slate-300 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl"
                >
                  Apply Filter
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Downloadable Reports Modal */}
      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        defaultType="sessions"
      />
    </div>
  );
};
