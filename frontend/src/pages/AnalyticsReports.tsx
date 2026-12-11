import React, { useState, useEffect } from 'react';
import {
  FileBarChart, Download, FileSpreadsheet, FileText,
  Table, Calendar, Filter, TrendingUp, DollarSign, Car,
  ShieldCheck, AlertTriangle, Cpu, Video, Star, Lock,
  RefreshCw, CheckCircle2
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend
} from 'recharts';
import api from '../services/api';
import { ExportModal } from '../components/reports/ExportModal';
import { Badge } from '../components/common/Badge';
import { useAuth } from '../context/AuthContext';

interface ReportSummary {
  generated_at: string;
  today_vehicle_entries: number;
  active_parking_sessions: number;
  total_parking_capacity: number;
  occupied_parking_spaces: number;
  campus_occupancy_pct: number;
  open_assistance_tickets: number;
  active_priority_reservations: number;
  offline_cameras: number;
  open_device_issues: number;
}

export const AnalyticsReports: React.FC = () => {
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [selectedReportType, setSelectedReportType] = useState<string>('entry_exit');
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const loadSummary = async () => {
    try {
      const res = await api.get('/reports/summary');
      setSummary(res.data);
    } catch (err) {
      console.error('Error loading report summary:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadSummary();
  }, []);

  const weeklyTrafficData = [
    { day: 'Mon', entries: 340, exits: 320, revenue: 5400 },
    { day: 'Tue', entries: 380, exits: 360, revenue: 6100 },
    { day: 'Wed', entries: 410, exits: 395, revenue: 6700 },
    { day: 'Thu', entries: 390, exits: 375, revenue: 6200 },
    { day: 'Fri', entries: 450, exits: 430, revenue: 7300 },
    { day: 'Sat', entries: 180, exits: 170, revenue: 2900 },
    { day: 'Sun', entries: 120, exits: 115, revenue: 1900 },
  ];

  const vehicleTypeDistribution = [
    { name: 'Commuter Cars', value: 48, color: '#3B82F6' },
    { name: 'Student 2-Wheelers', value: 32, color: '#10B981' },
    { name: 'SUVs & Vans', value: 12, color: '#F59E0B' },
    { name: 'Electric Vehicles (EV)', value: 8, color: '#06B6D4' },
  ];

  const reportCards = [
    {
      id: 'entry_exit',
      title: 'Daily Vehicle Entry & Exit Report',
      desc: 'Vehicle circulation logs, timestamps, allocated zones, duration & fee settlement.',
      category: 'Operations',
      color: 'text-cyan-400',
      icon: <Car className="w-6 h-6" />,
    },
    {
      id: 'utilization',
      title: 'Parking Space Utilization Report',
      desc: 'Zone capacity, occupied bays, available slots, reservation quotas & peak hours.',
      category: 'Capacity',
      color: 'text-emerald-400',
      icon: <Table className="w-6 h-6" />,
    },
    {
      id: 'congestion',
      title: 'Waiting Time & Congestion Report',
      desc: 'Queue lengths, average gate waiting latency, bottleneck detection & traffic advisory.',
      category: 'Traffic Flow',
      color: 'text-amber-400',
      icon: <TrendingUp className="w-6 h-6" />,
    },
    {
      id: 'smart_exit',
      title: 'Smart Exit Clearance Report',
      desc: 'AI egress recommendations, timetable-based dismissal phases & overstay sweeps.',
      category: 'Smart Exit',
      color: 'text-blue-400',
      icon: <ShieldCheck className="w-6 h-6" />,
    },
    {
      id: 'assistance',
      title: 'Lost Vehicle & Key Assistance Report',
      desc: 'Incident response logs, ticket resolution durations, verified zone searches & officer notes.',
      category: 'Security',
      color: 'text-rose-400',
      icon: <FileText className="w-6 h-6" />,
    },
    {
      id: 'cctv_devices',
      title: 'CCTV Health & Device Issue Report',
      desc: 'Camera uptime, stream status, NVR storage limits, ultrasonic sensors & barrier relays.',
      category: 'IoT Hardware',
      color: 'text-indigo-400',
      icon: <Video className="w-6 h-6" />,
    },
    {
      id: 'priority_parking',
      title: 'Priority Parking Compliance Report',
      desc: 'Accessible bays, emergency response allocations, faculty leadership & manual overrides.',
      category: 'Compliance',
      color: 'text-purple-400',
      icon: <Star className="w-6 h-6" />,
    },
    {
      id: 'audit_logs',
      title: 'Administrative Security Audit Report',
      desc: 'Operator actions, manual plate corrections, barrier overrides & footage exports (Admin Only).',
      category: 'Audit & Governance',
      color: 'text-red-400',
      icon: <FileSpreadsheet className="w-6 h-6" />,
      adminOnly: true,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Banner & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center space-x-2">
            <span>Campus Parking Analytics & Report Center</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Turnover analytics, capacity utilization models, congestion metrics & official multi-format exports
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={loadSummary}
            className="p-2 bg-[#1C2541] hover:bg-[#253359] border border-[#2E3D66] rounded-xl text-slate-300 transition"
          >
            <RefreshCw className="w-4 h-4 text-cyan-400" />
          </button>

          <button
            onClick={() => {
              setSelectedReportType('entry_exit');
              setIsExportOpen(true);
            }}
            className="flex items-center space-x-1.5 px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs shadow-md transition"
          >
            <Download className="w-4 h-4" />
            <span>Launch Export Generator</span>
          </button>
        </div>
      </div>

      {/* Real-Time Summary Metric Cards */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="p-3 bg-[#161F38] border border-[#2E3D66] rounded-2xl">
            <span className="text-[10px] text-slate-400 block uppercase font-semibold">Today Entries</span>
            <strong className="text-xl text-white font-mono mt-1 block">
              {summary.today_vehicle_entries}
            </strong>
            <span className="text-[10px] text-cyan-400">Gate circulation</span>
          </div>

          <div className="p-3 bg-[#161F38] border border-[#2E3D66] rounded-2xl">
            <span className="text-[10px] text-slate-400 block uppercase font-semibold">Campus Occupancy</span>
            <strong className="text-xl text-cyan-300 font-mono mt-1 block">
              {summary.campus_occupancy_pct}%
            </strong>
            <span className="text-[10px] text-slate-400">
              {summary.occupied_parking_spaces} / {summary.total_parking_capacity} bays
            </span>
          </div>

          <div className="p-3 bg-[#161F38] border border-[#2E3D66] rounded-2xl">
            <span className="text-[10px] text-slate-400 block uppercase font-semibold">Active Sessions</span>
            <strong className="text-xl text-emerald-400 font-mono mt-1 block">
              {summary.active_parking_sessions}
            </strong>
            <span className="text-[10px] text-emerald-400/80">Vehicles on campus</span>
          </div>

          <div className="p-3 bg-[#161F38] border border-[#2E3D66] rounded-2xl">
            <span className="text-[10px] text-slate-400 block uppercase font-semibold">Open Incidents</span>
            <strong className="text-xl text-amber-400 font-mono mt-1 block">
              {summary.open_assistance_tickets}
            </strong>
            <span className="text-[10px] text-amber-400/80">Assistance tickets</span>
          </div>

          <div className="p-3 bg-[#161F38] border border-[#2E3D66] rounded-2xl">
            <span className="text-[10px] text-slate-400 block uppercase font-semibold">Priority Bays</span>
            <strong className="text-xl text-purple-400 font-mono mt-1 block">
              {summary.active_priority_reservations}
            </strong>
            <span className="text-[10px] text-purple-400/80">Reserved allocations</span>
          </div>

          <div className="p-3 bg-[#161F38] border border-[#2E3D66] rounded-2xl">
            <span className="text-[10px] text-slate-400 block uppercase font-semibold">CCTV / IoT Health</span>
            <strong className="text-xl text-rose-400 font-mono mt-1 block">
              {summary.offline_cameras + summary.open_device_issues}
            </strong>
            <span className="text-[10px] text-slate-400">Offline / alert units</span>
          </div>
        </div>
      )}

      {/* Visual Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Weekly Bar Chart */}
        <div className="lg:col-span-2 bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-white tracking-wide">
                Weekly Turnover & Entry Volume
              </h3>
              <p className="text-xs text-slate-400">Total campus access volume and circulation trend</p>
            </div>
            <TrendingUp className="w-4 h-4 text-cyan-400" />
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyTrafficData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#243254" />
                <XAxis dataKey="day" stroke="#64748B" fontSize={11} />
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
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                <Bar dataKey="entries" name="Inbound Entries" fill="#5BC0BE" radius={[4, 4, 0, 0]} />
                <Bar dataKey="exits" name="Outbound Exits" fill="#3A506B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Vehicle Classification Donut */}
        <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-5 shadow-lg flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-white tracking-wide mb-1">
              Vehicle Mix Distribution
            </h3>
            <p className="text-xs text-slate-400 mb-2">Campus commuter fleet composition</p>

            <div className="h-52 w-full flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={vehicleTypeDistribution}
                    innerRadius={50}
                    outerRadius={75}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {vehicleTypeDistribution.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1C2541',
                      borderColor: '#2E3D66',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#FFF',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-[#2E3D66]">
            {vehicleTypeDistribution.map((v, i) => (
              <div key={i} className="flex items-center space-x-2">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: v.color }}></span>
                <span className="text-slate-300 text-[11px] truncate">{v.name} ({v.value}%)</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Official 8 Report Modules Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white tracking-wide">
            Official Downloadable Campus Reports (CSV, XLSX & PDF)
          </h3>
          <span className="text-xs text-slate-400">8 Supported Modules</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {reportCards.map((item) => {
            const disabled = item.adminOnly && !isAdmin;
            return (
              <div
                key={item.id}
                className={`bg-[#161F38] border rounded-2xl p-4 shadow-lg flex flex-col justify-between transition ${
                  disabled
                    ? 'border-slate-800 opacity-60'
                    : 'border-[#2E3D66] hover:border-cyan-500/50'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className={`${item.color}`}>{item.icon}</div>
                    <Badge variant="info" size="sm">
                      {item.category}
                    </Badge>
                  </div>

                  <h4 className="text-xs font-bold text-white flex items-center space-x-1.5">
                    <span>{item.title}</span>
                    {item.adminOnly && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
                  </h4>
                  <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed line-clamp-2">
                    {item.desc}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-[#2E3D66] flex items-center justify-between">
                  <button
                    disabled={disabled}
                    onClick={() => {
                      setSelectedReportType(item.id);
                      setIsExportOpen(true);
                    }}
                    className={`w-full py-2 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1.5 border ${
                      disabled
                        ? 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed'
                        : 'bg-[#1C2541] hover:bg-cyan-500 hover:text-slate-950 text-cyan-300 border-[#2E3D66]'
                    }`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Generate Export</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        defaultType={selectedReportType}
      />
    </div>
  );
};
