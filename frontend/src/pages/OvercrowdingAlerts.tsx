import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { OvercrowdingAlert, ParkingZone } from '../types';
import { Badge } from '../components/common/Badge';
import { LoadingState } from '../components/common/LoadingState';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import { AlertTriangle, CheckCircle, Radio, BellRing, ShieldAlert, Send } from 'lucide-react';

export const OvercrowdingAlerts: React.FC = () => {
  const [alerts, setAlerts] = useState<OvercrowdingAlert[]>([]);
  const [zones, setZones] = useState<ParkingZone[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ACTIVE');
  const [isLoading, setIsLoading] = useState(true);

  // Manual Broadcast Modal
  const [isBroadcastOpen, setIsBroadcastOpen] = useState(false);
  const [broadcastZoneId, setBroadcastZoneId] = useState<number>(0);
  const [broadcastLevel, setBroadcastLevel] = useState('WARNING');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [isBroadcasting, setIsBroadcasting] = useState(false);

  const { canManageParking } = useAuth();
  const { addToast } = useNotification();

  const loadAlerts = async () => {
    setIsLoading(true);
    try {
      const isAct = statusFilter === 'ACTIVE' ? true : statusFilter === 'ACKNOWLEDGED' ? false : undefined;
      const [alertRes, zoneRes] = await Promise.all([
        api.get('/alerts', { params: { is_active: isAct } }),
        api.get('/zones'),
      ]);
      setAlerts(alertRes.data);
      setZones(zoneRes.data);
      if (zoneRes.data.length > 0 && broadcastZoneId === 0) {
        setBroadcastZoneId(zoneRes.data[0].id);
      }
    } catch (err) {
      console.error('Error fetching alerts:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts();
  }, [statusFilter]);

  const handleAcknowledge = async (alertId: number) => {
    try {
      await api.post(`/alerts/${alertId}/acknowledge`);
      addToast({
        type: 'success',
        title: 'Alarm Acknowledged',
        message: 'Security operator acknowledgement logged.',
      });
      loadAlerts();
    } catch {
      addToast({ type: 'error', title: 'Error', message: 'Could not acknowledge alert.' });
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastMessage.trim()) return;

    setIsBroadcasting(true);
    try {
      await api.post(`/alerts/broadcast?zone_id=${broadcastZoneId}&alert_level=${broadcastLevel}&message=${encodeURIComponent(broadcastMessage)}`);
      addToast({
        type: 'warning',
        title: 'Campus Emergency Broadcast Issued',
        message: 'Alert sent to digital LED displays and security channels.',
      });
      setIsBroadcastOpen(false);
      setBroadcastMessage('');
      loadAlerts();
    } catch {
      addToast({ type: 'error', title: 'Broadcast Failed', message: 'Could not send broadcast.' });
    } finally {
      setIsBroadcasting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center space-x-2">
            <span>Overcrowding & Capacity Alarms</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Automated threshold triggers, capacity overflow warnings & digital VMS message broadcasts
          </p>
        </div>

        {canManageParking && (
          <button
            onClick={() => setIsBroadcastOpen(true)}
            className="flex items-center space-x-1.5 px-3.5 py-2 bg-rose-500 hover:bg-rose-400 text-white font-bold rounded-xl text-xs shadow-md transition self-start sm:self-auto"
          >
            <Radio className="w-4 h-4 animate-pulse" />
            <span>Broadcast Campus VMS Alert</span>
          </button>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center space-x-2 p-3 bg-[#161F38] border border-[#2E3D66] rounded-2xl text-xs">
        <span className="font-semibold text-slate-400">Alarm State:</span>
        {['ACTIVE', 'ACKNOWLEDGED', 'ALL'].map((st) => (
          <button
            key={st}
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-xl border font-semibold transition ${
              statusFilter === st
                ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                : 'bg-[#1C2541] border-[#2E3D66] text-slate-400 hover:text-white'
            }`}
          >
            {st === 'ACTIVE' ? 'Active Triggered Alarms' : st === 'ACKNOWLEDGED' ? 'Resolved Alarms' : 'All Alarms'}
          </button>
        ))}
      </div>

      {/* Alerts Grid */}
      <div className="space-y-4">
        {isLoading ? (
          <LoadingState message="Loading campus capacity telemetry..." />
        ) : alerts.length === 0 ? (
          <EmptyState
            title="All Parking Zones Within Safe Limits"
            description="No active overcrowding or emergency alarms triggered."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {alerts.map((al) => (
              <div
                key={al.id}
                className={`rounded-2xl p-5 border shadow-lg flex flex-col justify-between transition ${
                  al.is_active
                    ? 'bg-rose-950/20 border-rose-500/50 shadow-rose-950/30'
                    : 'bg-[#161F38] border-[#2E3D66]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center space-x-2">
                      <div
                        className={`p-2 rounded-xl border ${
                          al.is_active
                            ? 'bg-rose-500/20 border-rose-500 text-rose-400'
                            : 'bg-slate-800 border-slate-700 text-slate-400'
                        }`}
                      >
                        <AlertTriangle className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-xs font-mono font-bold text-slate-400">ALT-{al.id.toString().padStart(4, '0')}</span>
                        <h4 className="text-sm font-bold text-white">{al.zone_name}</h4>
                      </div>
                    </div>

                    <Badge
                      variant={
                        al.alert_level === 'CRITICAL' || al.alert_level === 'EMERGENCY'
                          ? 'danger'
                          : 'warning'
                      }
                    >
                      {al.alert_level} ({al.current_occupancy_pct}%)
                    </Badge>
                  </div>

                  <p className="text-xs text-slate-200 leading-relaxed bg-[#1C2541]/80 p-3 rounded-xl border border-[#2E3D66] mb-3">
                    {al.message}
                  </p>

                  <div className="text-[11px] text-slate-400 flex items-center justify-between">
                    <span>Triggered: {new Date(al.triggered_at).toLocaleString()}</span>
                    {al.acknowledged_by && (
                      <span className="text-emerald-400 font-medium">
                        Acknowledged by {al.acknowledged_by}
                      </span>
                    )}
                  </div>
                </div>

                {al.is_active && canManageParking && (
                  <div className="pt-3 border-t border-[#2E3D66]/80 flex justify-end mt-3">
                    <button
                      onClick={() => handleAcknowledge(al.id)}
                      className="flex items-center space-x-1.5 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl text-xs transition"
                    >
                      <CheckCircle className="w-3.5 h-3.5" />
                      <span>Acknowledge & Clear Alarm</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Broadcast Modal */}
      <Modal
        isOpen={isBroadcastOpen}
        onClose={() => setIsBroadcastOpen(false)}
        title="Broadcast Emergency Parking Direction"
        maxWidth="md"
      >
        <form onSubmit={handleSendBroadcast} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Target Zone
              </label>
              <select
                value={broadcastZoneId}
                onChange={(e) => setBroadcastZoneId(Number(e.target.value))}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Alert Severity Level
              </label>
              <select
                value={broadcastLevel}
                onChange={(e) => setBroadcastLevel(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="WARNING">Warning (Divert Traffic)</option>
                <option value="CRITICAL">Critical (Gate Closure)</option>
                <option value="EMERGENCY">Emergency (Evacuate / Clear Roads)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Message Content (Displayed on Digital VMS Panels) *
            </label>
            <textarea
              required
              rows={3}
              placeholder="e.g. North Gate Lot FULL. Please divert to Central Auditorium Zone."
              value={broadcastMessage}
              onChange={(e) => setBroadcastMessage(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl p-3 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t border-[#2E3D66]">
            <button
              type="button"
              onClick={() => setIsBroadcastOpen(false)}
              className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBroadcasting}
              className="px-5 py-2 bg-rose-500 hover:bg-rose-400 text-white font-bold rounded-xl transition disabled:opacity-50"
            >
              {isBroadcasting ? 'Broadcasting...' : 'Publish to Campus Displays'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
