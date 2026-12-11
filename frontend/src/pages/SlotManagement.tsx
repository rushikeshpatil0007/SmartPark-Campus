import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { ParkingSlot, ParkingZone } from '../types';
import { Badge } from '../components/common/Badge';
import { LoadingState } from '../components/common/LoadingState';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import { Plus, Edit, ToggleLeft, ToggleRight, Search, ShieldCheck } from 'lucide-react';

export const SlotManagement: React.FC = () => {
  const [slots, setSlots] = useState<ParkingSlot[]>([]);
  const [zones, setZones] = useState<ParkingZone[]>([]);
  const [selectedZone, setSelectedZone] = useState<string>('ALL');
  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [searchSlot, setSearchSlot] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // Add/Edit Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<ParkingSlot | null>(null);
  const [formZoneId, setFormZoneId] = useState<number>(0);
  const [formSlotNumber, setFormSlotNumber] = useState('');
  const [formSlotType, setFormSlotType] = useState('STANDARD');
  const [formFloor, setFormFloor] = useState('G');
  const [formSensorId, setFormSensorId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { canManageParking } = useAuth();
  const { addToast } = useNotification();

  const loadData = async () => {
    try {
      const [slotsRes, zonesRes] = await Promise.all([
        api.get('/slots'),
        api.get('/zones'),
      ]);
      setSlots(slotsRes.data);
      setZones(zonesRes.data);
      if (zonesRes.data.length > 0 && formZoneId === 0) {
        setFormZoneId(zonesRes.data[0].id);
      }
    } catch (err) {
      console.error('Error fetching slots:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleOpenCreate = () => {
    setEditingSlot(null);
    setFormSlotNumber('');
    setFormSlotType('STANDARD');
    setFormFloor('G');
    setFormSensorId('');
    if (zones.length > 0) setFormZoneId(zones[0].id);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (slot: ParkingSlot) => {
    setEditingSlot(slot);
    setFormZoneId(slot.zone_id);
    setFormSlotNumber(slot.slot_number);
    setFormSlotType(slot.slot_type);
    setFormFloor(slot.floor_level);
    setFormSensorId(slot.sensor_id || '');
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      if (editingSlot) {
        await api.put(`/slots/${editingSlot.id}`, {
          slot_type: formSlotType,
          floor_level: formFloor,
          sensor_id: formSensorId,
        });
        addToast({ type: 'success', title: 'Slot Updated', message: `Slot ${editingSlot.slot_number} configuration updated.` });
      } else {
        await api.post('/slots', {
          zone_id: formZoneId,
          slot_number: formSlotNumber.trim().toUpperCase(),
          slot_type: formSlotType,
          floor_level: formFloor,
          sensor_id: formSensorId,
        });
        addToast({ type: 'success', title: 'Slot Created', message: `New bay ${formSlotNumber.toUpperCase()} added to campus inventory.` });
      }
      setIsModalOpen(false);
      loadData();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Operation Failed',
        message: err.response?.data?.detail || 'Error saving slot.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleOccupancy = async (slotId: number) => {
    try {
      const res = await api.put(`/slots/${slotId}/toggle-occupancy`);
      addToast({
        type: 'info',
        title: 'Bay State Toggled',
        message: `Slot ${res.data.slot_number} is now ${res.data.is_occupied ? 'OCCUPIED' : 'AVAILABLE'}.`,
      });
      loadData();
    } catch {
      addToast({ type: 'error', title: 'Failed', message: 'Could not toggle occupancy.' });
    }
  };

  const filteredSlots = slots.filter((slot) => {
    if (selectedZone !== 'ALL' && slot.zone_id !== Number(selectedZone)) return false;
    if (selectedType !== 'ALL' && slot.slot_type !== selectedType) return false;
    if (searchSlot && !slot.slot_number.toLowerCase().includes(searchSlot.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight">
            Parking Slot Management
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Individual bay configuration, floor allocation, and IoT sensor bindings
          </p>
        </div>

        {canManageParking && (
          <button
            onClick={handleOpenCreate}
            className="flex items-center space-x-1.5 px-3.5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs shadow-md transition self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Parking Bay</span>
          </button>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 bg-[#161F38] border border-[#2E3D66] rounded-2xl">
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search bay number (e.g. A-01)..."
            value={searchSlot}
            onChange={(e) => setSearchSlot(e.target.value)}
            className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 font-mono"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <select
            value={selectedZone}
            onChange={(e) => setSelectedZone(e.target.value)}
            className="bg-[#1C2541] border border-[#2E3D66] text-xs text-white rounded-xl px-3 py-2 focus:outline-none focus:border-cyan-500"
          >
            <option value="ALL">All Campus Zones</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
          </select>

          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="bg-[#1C2541] border border-[#2E3D66] text-xs text-white rounded-xl px-3 py-2 focus:outline-none focus:border-cyan-500"
          >
            <option value="ALL">All Bay Types</option>
            <option value="STANDARD">Standard</option>
            <option value="EV">EV Charging Station</option>
            <option value="VIP">Faculty & VIP Reserved</option>
            <option value="HANDICAP">Handicap Accessible</option>
            <option value="MOTORCYCLE">Two-Wheeler</option>
          </select>
        </div>
      </div>

      {/* Slots Table */}
      <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl overflow-hidden shadow-lg">
        {isLoading ? (
          <LoadingState message="Loading slot inventory..." />
        ) : filteredSlots.length === 0 ? (
          <EmptyState
            title="No Slots Found"
            description="No parking slots meet the selected filter criteria."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#1C2541] text-slate-400 uppercase text-[10px] tracking-wider border-b border-[#2E3D66]">
                <tr>
                  <th className="px-5 py-3">Bay Code</th>
                  <th className="px-4 py-3">Zone Location</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Floor Level</th>
                  <th className="px-4 py-3">Sensor Telemetry</th>
                  <th className="px-4 py-3">Occupancy Status</th>
                  <th className="px-4 py-3">Current Vehicle</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2E3D66]/50">
                {filteredSlots.map((slot) => {
                  const zone = zones.find((z) => z.id === slot.zone_id);
                  return (
                    <tr key={slot.id} className="hover:bg-[#1C2541]/40 transition">
                      <td className="px-5 py-3 font-mono font-bold text-cyan-300 text-sm">
                        {slot.slot_number}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium text-white">{zone?.name || 'General Lot'}</span>
                        <span className="block text-[10px] text-slate-400 font-mono">{zone?.code}</span>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            slot.slot_type === 'EV'
                              ? 'info'
                              : slot.slot_type === 'VIP'
                              ? 'purple'
                              : slot.slot_type === 'HANDICAP'
                              ? 'warning'
                              : 'gray'
                          }
                        >
                          {slot.slot_type}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-300">{slot.floor_level}</td>
                      <td className="px-4 py-3 font-mono text-slate-400">
                        {slot.sensor_id || 'Virtual Hub'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={slot.is_occupied ? 'danger' : 'success'}>
                          {slot.is_occupied ? 'OCCUPIED' : 'AVAILABLE'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-white">
                        {slot.current_plate || '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canManageParking && (
                          <div className="flex items-center justify-end space-x-2">
                            <button
                              onClick={() => handleToggleOccupancy(slot.id)}
                              title={slot.is_occupied ? 'Mark Available' : 'Mark Occupied'}
                              className="p-1.5 rounded-lg bg-[#1C2541] hover:bg-slate-700 text-slate-300 transition"
                            >
                              {slot.is_occupied ? (
                                <ToggleRight className="w-4 h-4 text-rose-400" />
                              ) : (
                                <ToggleLeft className="w-4 h-4 text-emerald-400" />
                              )}
                            </button>
                            <button
                              onClick={() => handleOpenEdit(slot)}
                              title="Edit Bay Properties"
                              className="p-1.5 rounded-lg bg-[#1C2541] hover:bg-slate-700 text-slate-300 transition"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingSlot ? `Edit Bay ${editingSlot.slot_number}` : 'Add New Parking Bay'}
        maxWidth="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Campus Parking Zone *
            </label>
            <select
              disabled={!!editingSlot}
              value={formZoneId}
              onChange={(e) => setFormZoneId(Number(e.target.value))}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-cyan-500 disabled:opacity-50"
            >
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name} ({z.code})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Bay Identifier *
              </label>
              <input
                type="text"
                required
                disabled={!!editingSlot}
                placeholder="e.g. NORTH-15"
                value={formSlotNumber}
                onChange={(e) => setFormSlotNumber(e.target.value.toUpperCase())}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2.5 text-xs font-mono font-bold text-white focus:outline-none focus:border-cyan-500 disabled:opacity-50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Bay Classification
              </label>
              <select
                value={formSlotType}
                onChange={(e) => setFormSlotType(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="STANDARD">Standard Bay</option>
                <option value="EV">EV Charging Station</option>
                <option value="VIP">Faculty & VIP Reserved</option>
                <option value="HANDICAP">Handicap Accessible</option>
                <option value="MOTORCYCLE">Motorcycle / Two-Wheeler</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Floor / Level
              </label>
              <input
                type="text"
                value={formFloor}
                onChange={(e) => setFormFloor(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-cyan-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Sensor Hardware ID
              </label>
              <input
                type="text"
                placeholder="e.g. SENS-NOR-015"
                value={formSensorId}
                onChange={(e) => setFormSensorId(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-cyan-500 font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t border-[#2E3D66]">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl transition disabled:opacity-50"
            >
              {isSubmitting ? 'Saving...' : editingSlot ? 'Update Bay' : 'Create Bay'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
