import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { User, UserRole } from '../types';
import { Badge } from '../components/common/Badge';
import { LoadingState } from '../components/common/LoadingState';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import { Users, Plus, Shield, Edit, UserX, UserCheck, Key } from 'lucide-react';

export const UserRoleManagement: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [isLoading, setIsLoading] = useState(true);

  // Add / Edit Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('student');
  const [department, setDepartment] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { user: currentUser, isAdmin } = useAuth();
  const { addToast } = useNotification();

  const loadUsers = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/users', {
        params: { role: roleFilter !== 'ALL' ? roleFilter : undefined },
      });
      setUsers(res.data);
    } catch (err) {
      console.error('Error loading users:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, [roleFilter]);

  const handleOpenCreate = () => {
    setEditingUser(null);
    setEmail('');
    setPassword('');
    setFullName('');
    setRole('student');
    setDepartment('Engineering');
    setVehicleNumber('');
    setPhoneNumber('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (u: User) => {
    setEditingUser(u);
    setEmail(u.email);
    setPassword('');
    setFullName(u.full_name);
    setRole(u.role);
    setDepartment(u.department || '');
    setVehicleNumber(u.vehicle_number || '');
    setPhoneNumber(u.phone_number || '');
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      if (editingUser) {
        await api.put(`/users/${editingUser.id}`, {
          full_name: fullName,
          role,
          department,
          vehicle_number: vehicleNumber.toUpperCase() || null,
          phone_number: phoneNumber || null,
          password: password || undefined,
        });
        addToast({ type: 'success', title: 'User Updated', message: `Account for ${fullName} updated.` });
      } else {
        await api.post('/users', {
          email,
          password,
          full_name: fullName,
          role,
          department,
          vehicle_number: vehicleNumber.toUpperCase() || null,
          phone_number: phoneNumber || null,
          is_active: true,
        });
        addToast({ type: 'success', title: 'User Created', message: `New user ${fullName} registered.` });
      }
      setIsModalOpen(false);
      loadUsers();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Operation Failed',
        message: err.response?.data?.detail || 'Failed to save user.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeactivate = async (u: User) => {
    if (!window.confirm(`Are you sure you want to deactivate ${u.full_name}?`)) return;
    try {
      await api.delete(`/users/${u.id}`);
      addToast({ type: 'info', title: 'User Deactivated', message: `${u.email} disabled.` });
      loadUsers();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Error',
        message: err.response?.data?.detail || 'Could not deactivate user.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center space-x-2">
            <span>User & Role-Based Access Control</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Campus user registry, security staff credentials, vehicle permit bindings & permissions
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={handleOpenCreate}
            className="flex items-center space-x-1.5 px-3.5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs shadow-md transition self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Create New User Account</span>
          </button>
        )}
      </div>

      {/* Role Filters */}
      <div className="flex items-center space-x-2 p-3 bg-[#161F38] border border-[#2E3D66] rounded-2xl text-xs overflow-x-auto">
        <span className="font-semibold text-slate-400">Filter By Role:</span>
        {['ALL', 'admin', 'security', 'faculty', 'student'].map((r) => (
          <button
            key={r}
            onClick={() => setRoleFilter(r)}
            className={`px-3 py-1.5 rounded-xl border font-semibold capitalize whitespace-nowrap transition ${
              roleFilter === r
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                : 'bg-[#1C2541] border-[#2E3D66] text-slate-400 hover:text-white'
            }`}
          >
            {r}
          </button>
        ))}
      </div>

      {/* Users Table */}
      <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl overflow-hidden shadow-lg">
        {isLoading ? (
          <LoadingState message="Loading campus user directory..." />
        ) : users.length === 0 ? (
          <EmptyState
            title="No Users Found"
            description="No user records match the specified role filter."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#1C2541] text-slate-400 uppercase text-[10px] tracking-wider border-b border-[#2E3D66]">
                <tr>
                  <th className="px-5 py-3">User & Contact</th>
                  <th className="px-4 py-3">System Role</th>
                  <th className="px-4 py-3">Campus Department</th>
                  <th className="px-4 py-3">Registered Plate</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2E3D66]/50">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#1C2541]/40 transition">
                    <td className="px-5 py-3">
                      <div className="font-bold text-white text-sm">{u.full_name}</div>
                      <span className="text-[11px] text-cyan-400 font-mono">{u.email}</span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          u.role === 'admin'
                            ? 'danger'
                            : u.role === 'security'
                            ? 'success'
                            : u.role === 'faculty'
                            ? 'purple'
                            : 'info'
                        }
                      >
                        {u.role.toUpperCase()}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-300">{u.department || 'General Campus'}</td>
                    <td className="px-4 py-3 font-mono font-bold text-cyan-300">
                      {u.vehicle_number || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-400">{u.phone_number || '—'}</td>
                    <td className="px-4 py-3">
                      <Badge variant={u.is_active ? 'success' : 'gray'} size="sm">
                        {u.is_active ? 'ACTIVE' : 'DEACTIVATED'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {isAdmin && (
                        <div className="flex items-center justify-end space-x-1.5">
                          <button
                            onClick={() => handleOpenEdit(u)}
                            title="Edit User"
                            className="p-1.5 rounded-lg bg-[#1C2541] hover:bg-slate-700 text-slate-300 transition"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          {u.is_active && u.id !== currentUser?.id && (
                            <button
                              onClick={() => handleDeactivate(u)}
                              title="Deactivate Account"
                              className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-400 border border-rose-500/30 transition"
                            >
                              <UserX className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingUser ? `Edit User: ${editingUser.full_name}` : 'Create Campus User'}
        maxWidth="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Full Name *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Dr. Ramesh Gupta"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Email Address *
              </label>
              <input
                type="email"
                required
                disabled={!!editingUser}
                placeholder="name@campus.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500 disabled:opacity-50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                {editingUser ? 'Reset Password (optional)' : 'Password *'}
              </label>
              <input
                type="password"
                required={!editingUser}
                placeholder={editingUser ? 'Leave blank to keep' : '••••••••'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                System Role *
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="admin">Administrator (Full Access)</option>
                <option value="security">Security Command (Barrier & CCTV)</option>
                <option value="faculty">Faculty Staff (VIP Bays)</option>
                <option value="student">Student / Commuter</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Department
              </label>
              <input
                type="text"
                placeholder="e.g. Electrical Engineering"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Vehicle Plate Number
              </label>
              <input
                type="text"
                placeholder="e.g. KA01AB1234"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs font-mono font-bold text-cyan-300 uppercase focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Phone Number
              </label>
              <input
                type="tel"
                placeholder="+91 98765 43210"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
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
              {isSubmitting ? 'Saving...' : editingUser ? 'Update Account' : 'Register User'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
