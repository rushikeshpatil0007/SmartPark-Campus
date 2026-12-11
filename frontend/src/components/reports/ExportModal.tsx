import React, { useState } from 'react';
import { Modal } from '../common/Modal';
import {
  Download, FileText, Table, FileSpreadsheet,
  Calendar, Filter, Lock, CheckCircle2, AlertCircle
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../context/NotificationContext';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultType?: string;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  defaultType = 'entry_exit',
}) => {
  const [reportType, setReportType] = useState<string>(defaultType);
  const [format, setFormat] = useState<'csv' | 'xlsx' | 'pdf'>('xlsx');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [gate, setGate] = useState<string>('ALL');
  const [vehicleType, setVehicleType] = useState<string>('ALL');
  const [status, setStatus] = useState<string>('ALL');
  const [isExporting, setIsExporting] = useState<boolean>(false);

  const { user } = useAuth();
  const { addToast } = useNotification();

  const isAdmin = user?.role === 'admin';

  const reportCategories = [
    { id: 'entry_exit', label: '1. Daily Entry & Exit Records', desc: 'Vehicles, gates, duration & revenue' },
    { id: 'utilization', label: '2. Parking Space Utilization', desc: 'Zone occupancy, bay types & peak demand' },
    { id: 'congestion', label: '3. Waiting Time & Congestion', desc: 'Gate queues, wait latency & advisory' },
    { id: 'smart_exit', label: '4. Smart Exit Clearance', desc: 'AI egress plans, route safety & overstay' },
    { id: 'assistance', label: '5. Lost Vehicle & Key Assistance', desc: 'Incident response, resolved status & notes' },
    { id: 'cctv_devices', label: '6. CCTV Health & Device Issues', desc: 'Camera uptime, storage quotas & ping' },
    { id: 'priority_parking', label: '7. Priority Parking Compliance', desc: 'Accessible, emergency & faculty reservations' },
    { id: 'audit_logs', label: '8. Administrative Audit Logs', desc: 'Security actions & overrides (Admin Only)', adminOnly: true },
  ];

  const handleDownload = () => {
    // Client-side role check
    if (reportType === 'audit_logs' && !isAdmin) {
      addToast({
        type: 'error',
        title: 'Access Restricted',
        message: 'Administrative audit reports require Chief Administrator privileges.',
      });
      return;
    }

    setIsExporting(true);
    const token = localStorage.getItem('campus_parking_token');
    let url = `/api/reports/export?report_type=${reportType}&format=${format}`;
    if (startDate) url += `&start_date=${encodeURIComponent(startDate)}`;
    if (endDate) url += `&end_date=${encodeURIComponent(endDate)}`;
    if (gate !== 'ALL') url += `&gate=${encodeURIComponent(gate)}`;
    if (vehicleType !== 'ALL') url += `&vehicle_type=${encodeURIComponent(vehicleType)}`;
    if (status !== 'ALL') url += `&status=${encodeURIComponent(status)}`;

    fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    })
      .then((res) => {
        if (!res.ok) {
          return res.json().then((errData) => {
            throw new Error(errData.detail || 'Report generation failed');
          });
        }
        return res.blob();
      })
      .then((blob) => {
        const downloadUrl = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = `campus_parking_${reportType}_${new Date().toISOString().slice(0, 10)}.${format}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        addToast({
          type: 'success',
          title: 'Report Downloaded',
          message: `Generated ${format.toUpperCase()} export for ${reportType}.`,
        });
        onClose();
      })
      .catch((err: any) => {
        addToast({
          type: 'error',
          title: 'Export Failed',
          message: err.message || 'Could not generate report file.',
        });
      })
      .finally(() => {
        setIsExporting(false);
      });
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Campus Official Report Export Generator" maxWidth="lg">
      <div className="space-y-4 text-xs">
        {/* Category Selection */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
            Select Report Category *
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto p-1">
            {reportCategories.map((item) => {
              const disabled = item.adminOnly && !isAdmin;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => setReportType(item.id)}
                  className={`p-2.5 text-left rounded-xl border text-xs font-medium transition flex flex-col justify-between ${
                    disabled
                      ? 'border-slate-800 bg-slate-900/40 text-slate-600 opacity-60 cursor-not-allowed'
                      : reportType === item.id
                      ? 'border-cyan-500 bg-cyan-500/10 text-cyan-300 shadow-sm'
                      : 'border-[#2E3D66] bg-[#1C2541] text-slate-400 hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{item.label}</span>
                    {item.adminOnly && (
                      <span className="flex items-center space-x-0.5 text-[9px] text-amber-400 bg-amber-500/10 px-1 rounded border border-amber-500/30">
                        <Lock className="w-2.5 h-2.5" />
                        <span>Admin</span>
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 mt-1">{item.desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Export Format */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
            Export Document Format *
          </label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'csv', label: 'CSV (Raw Data)', icon: <FileText className="w-4 h-4 text-emerald-400" /> },
              { id: 'xlsx', label: 'Excel Workbook (.xlsx)', icon: <FileSpreadsheet className="w-4 h-4 text-green-400" /> },
              { id: 'pdf', label: 'Formal PDF (Numbered)', icon: <Table className="w-4 h-4 text-rose-400" /> },
            ].map((fmt) => (
              <button
                key={fmt.id}
                type="button"
                onClick={() => setFormat(fmt.id as any)}
                className={`flex items-center space-x-2 p-3 rounded-xl border text-xs font-semibold transition ${
                  format === fmt.id
                    ? 'border-cyan-500 bg-cyan-500/10 text-cyan-300'
                    : 'border-[#2E3D66] bg-[#1C2541] text-slate-400 hover:text-white'
                }`}
              >
                {fmt.icon}
                <span>{fmt.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Filter Criteria */}
        <div className="p-3 bg-[#161F38] border border-[#2E3D66] rounded-xl space-y-3">
          <div className="flex items-center space-x-1.5 text-slate-300 font-bold">
            <Filter className="w-3.5 h-3.5 text-cyan-400" />
            <span>Report Filter Parameters</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Start Date (From)
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                End Date (Until)
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Campus Gate
              </label>
              <select
                value={gate}
                onChange={(e) => setGate(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-2 py-1.5 text-[11px] text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="ALL">All Gates</option>
                <option value="North Gate A">North Gate A</option>
                <option value="North Gate B">North Gate B</option>
                <option value="South Gate">South Gate</option>
                <option value="Admin Portico">Admin Portico Gate</option>
                <option value="Sports Complex">Sports Complex Gate</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Vehicle Type
              </label>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-2 py-1.5 text-[11px] text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="ALL">All Types</option>
                <option value="CAR">Car</option>
                <option value="MOTORCYCLE">Motorcycle</option>
                <option value="BUS">Bus</option>
                <option value="SUV">SUV</option>
                <option value="EV">EV Priority</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-2 py-1.5 text-[11px] text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="COMPLETED">Completed</option>
                <option value="RESOLVED">Resolved</option>
                <option value="OPEN">Open</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex justify-end space-x-3 pt-3 border-t border-[#2E3D66]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={isExporting}
            className="px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl transition flex items-center space-x-1.5 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>{isExporting ? 'Generating Official Export...' : `Download ${format.toUpperCase()}`}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
};
