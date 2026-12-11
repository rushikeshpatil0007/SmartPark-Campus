import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { SystemSetting, AuditLog } from '../types';
import { Badge } from '../components/common/Badge';
import { LoadingState } from '../components/common/LoadingState';
import { Pagination } from '../components/common/Pagination';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import { Settings, Shield, Sliders, Database, Save, Activity, RefreshCw } from 'lucide-react';

export const SettingsAuditLogs: React.FC = () => {
  const [settings, setSettings] = useState<SystemSetting[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [totalLogs, setTotalLogs] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(15);
  const [actionFilter, setActionFilter] = useState('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Form values for settings
  const [settingValues, setSettingValues] = useState<Record<string, string>>({});

  const { isAdmin } = useAuth();
  const { addToast } = useNotification();

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [settingsRes, logsRes] = await Promise.all([
        api.get('/settings'),
        api.get('/settings/audit-logs', {
          params: {
            page,
            limit,
            action: actionFilter !== 'ALL' ? actionFilter : undefined,
          },
        }),
      ]);

      setSettings(settingsRes.data);
      const valMap: Record<string, string> = {};
      settingsRes.data.forEach((s: SystemSetting) => {
        valMap[s.setting_key] = s.setting_value;
      });
      setSettingValues(valMap);

      setAuditLogs(logsRes.data.items);
      setTotalLogs(logsRes.data.total);
    } catch (err) {
      console.error('Error fetching settings & audit logs:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [page, actionFilter]);

  const handleUpdateSetting = async (key: string) => {
    setIsSaving(true);
    try {
      await api.put(`/settings/${key}`, { setting_value: settingValues[key] });
      addToast({
        type: 'success',
        title: 'Threshold Parameter Saved',
        message: `Setting '${key}' updated to '${settingValues[key]}'.`,
      });
      loadData();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Save Failed',
        message: err.response?.data?.detail || 'Could not update setting.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const totalPages = Math.ceil(totalLogs / limit) || 1;

  if (isLoading && settings.length === 0) {
    return <LoadingState message="Loading system settings and security audit logs..." />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center space-x-2">
            <span>System Configuration & Security Audit Logs</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Configurable congestion triggers, occupancy alarm limits & immutable operator audit trail
          </p>
        </div>

        <button
          onClick={loadData}
          className="flex items-center space-x-1.5 px-3 py-1.5 bg-[#1C2541] hover:bg-[#253359] border border-[#2E3D66] rounded-xl text-xs font-semibold text-slate-300 transition self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
          <span>Refresh Audit Logs</span>
        </button>
      </div>

      {/* Thresholds and System Parameters Form */}
      <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl p-6 shadow-lg">
        <h3 className="text-sm font-bold text-white tracking-wide mb-4 flex items-center space-x-2">
          <Sliders className="w-4 h-4 text-cyan-400" />
          <span>Configurable Congestion & Capacity Thresholds</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {settings.map((s) => (
            <div
              key={s.id}
              className="p-4 bg-[#1C2541] rounded-2xl border border-[#2E3D66] flex flex-col justify-between"
            >
              <div>
                <span className="text-xs font-mono font-bold text-cyan-400 block mb-1">
                  {s.setting_key}
                </span>
                <p className="text-xs text-slate-400 leading-relaxed mb-3">{s.description}</p>
              </div>

              <div className="flex items-center space-x-2 pt-2 border-t border-[#2E3D66]/60">
                <input
                  type="text"
                  value={settingValues[s.setting_key] || ''}
                  onChange={(e) =>
                    setSettingValues({ ...settingValues, [s.setting_key]: e.target.value })
                  }
                  className="w-full bg-[#161F38] border border-[#2E3D66] rounded-xl px-3 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
                />
                {isAdmin && (
                  <button
                    onClick={() => handleUpdateSetting(s.setting_key)}
                    disabled={isSaving}
                    title="Save Parameter"
                    className="p-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-xl transition"
                  >
                    <Save className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Security Audit Trail Log Table */}
      <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl overflow-hidden shadow-lg">
        <div className="p-5 border-b border-[#2E3D66] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <Shield className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-white tracking-wide">
              Security Action Audit Trail
            </h3>
          </div>

          <div className="flex items-center space-x-2">
            <span className="text-xs text-slate-400">Action:</span>
            <select
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              className="bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500"
            >
              <option value="ALL">All Actions</option>
              <option value="PLATE_NUMBER_CORRECTED">Plate Number Corrected</option>
              <option value="BARRIER_OPEN">Barrier Opened</option>
              <option value="USER_LOGIN">User Logins</option>
              <option value="ALERT_ACKNOWLEDGED">Alerts Acknowledged</option>
              <option value="SIMULATION_TOGGLED">Simulation Toggled</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#1C2541] text-slate-400 uppercase text-[10px] tracking-wider border-b border-[#2E3D66]">
              <tr>
                <th className="px-5 py-3">Timestamp</th>
                <th className="px-4 py-3">Operator / User</th>
                <th className="px-4 py-3">Action Performed</th>
                <th className="px-4 py-3">Target Entity</th>
                <th className="px-4 py-3">Audit Details</th>
                <th className="px-4 py-3">IP Address</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2E3D66]/50">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-[#1C2541]/40 transition">
                  <td className="px-5 py-3 text-slate-400 font-mono">
                    {new Date(log.timestamp).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 font-semibold text-white">
                    {log.user_email || 'SYSTEM'}
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-mono font-bold text-cyan-300">{log.action}</span>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="gray" size="sm">
                      {log.entity_type} {log.entity_id ? `#${log.entity_id}` : ''}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-slate-300 max-w-xs truncate" title={log.details || ''}>
                    {log.details || '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-400">{log.ip_address}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalItems={totalLogs}
          pageSize={limit}
          onPageChange={(p) => setPage(p)}
        />
      </div>
    </div>
  );
};
