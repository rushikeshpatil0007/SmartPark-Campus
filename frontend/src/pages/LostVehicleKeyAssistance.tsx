import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { AssistanceTicket } from '../types';
import { Badge } from '../components/common/Badge';
import { LoadingState } from '../components/common/LoadingState';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import {
  HelpCircle, Plus, Search, CheckCircle, Clock,
  Shield, UserCheck, Phone, MapPin, Key, Car,
  AlertTriangle, UploadCloud, FileText, Send, Eye, Lock
} from 'lucide-react';

export const LostVehicleKeyAssistance: React.FC = () => {
  const [tickets, setTickets] = useState<AssistanceTicket[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // New Ticket Form State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [ticketType, setTicketType] = useState('LOST_KEY');
  const [reporterName, setReporterName] = useState('');
  const [reporterPhone, setReporterPhone] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [description, setDescription] = useState('');
  const [locationDetails, setLocationDetails] = useState('');
  const [attachmentBase64, setAttachmentBase64] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState('');
  const [priority, setPriority] = useState('MEDIUM');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Authorized Location Lookup State
  const [lookupPlate, setLookupPlate] = useState('');
  const [lookupResult, setLookupResult] = useState<any>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [showLookupModal, setShowLookupModal] = useState(false);

  // Ticket Resolution / Update Modal
  const [selectedTicket, setSelectedTicket] = useState<AssistanceTicket | null>(null);
  const [resolutionStatus, setResolutionStatus] = useState('IN_PROGRESS');
  const [resolutionSummary, setResolutionSummary] = useState('');
  const [officerNotes, setOfficerNotes] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);

  // Contact Owner Modal
  const [contactTicket, setContactTicket] = useState<AssistanceTicket | null>(null);
  const [contactChannel, setContactChannel] = useState('PHONE');
  const [contactNotes, setContactNotes] = useState('');
  const [isSendingContact, setIsSendingContact] = useState(false);

  const { user, canManageParking } = useAuth();
  const { addToast } = useNotification();

  const fetchTickets = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/assistance/tickets', {
        params: {
          status: statusFilter !== 'ALL' ? statusFilter : undefined,
          ticket_type: typeFilter !== 'ALL' ? typeFilter : undefined,
        },
      });
      setTickets(res.data);
    } catch (err) {
      console.error('Error fetching tickets:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchTickets();
  }, [statusFilter, typeFilter]);

  // Autofill reporter info when opening form
  useEffect(() => {
    if (user && isCreateOpen) {
      setReporterName(user.full_name || '');
      setReporterPhone(user.phone_number || '+91 98765 43210');
      if (user.vehicle_number) {
        setPlateNumber(user.vehicle_number);
      }
    }
  }, [isCreateOpen, user]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      addToast({ type: 'warning', title: 'File Too Large', message: 'Attachment must be under 5MB.' });
      return;
    }

    setAttachmentName(file.name);
    const reader = new FileReader();
    reader.onloadend = () => {
      setAttachmentBase64(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locationDetails.trim()) {
      addToast({ type: 'warning', title: 'Missing Location', message: 'Please describe the location where the issue occurred.' });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.post('/assistance/tickets', {
        ticket_type: ticketType,
        reporter_name: reporterName.trim() || user?.full_name,
        reporter_phone: reporterPhone.trim(),
        reporter_role: user?.role?.toUpperCase() || 'STUDENT',
        plate_number: plateNumber ? plateNumber.trim().toUpperCase() : undefined,
        description: description.trim(),
        location_details: locationDetails.trim(),
        attachment_url: attachmentBase64,
        priority,
      });

      addToast({
        type: 'success',
        title: 'Assistance Ticket Registered',
        message: res.data.message,
      });
      setIsCreateOpen(false);
      resetForm();
      fetchTickets();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Registration Failed',
        message: err.response?.data?.detail || 'Could not log assistance ticket.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLookupLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupPlate.trim()) return;

    setIsLookingUp(true);
    setLookupResult(null);
    try {
      const res = await api.post('/assistance/search-location', {
        plate_number: lookupPlate.trim().toUpperCase(),
      });
      setLookupResult(res.data);
      if (res.data.found) {
        addToast({
          type: 'success',
          title: 'Parking Location Verified',
          message: `Last verified in ${res.data.last_verified_zone} (${res.data.last_verified_slot}).`,
        });
      } else {
        addToast({
          type: 'warning',
          title: 'No Session Found',
          message: `No active parking session found for plate ${lookupPlate.toUpperCase()}.`,
        });
      }
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Search Restricted',
        message: err.response?.data?.detail || 'Search failed or unauthorized.',
      });
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleUpdateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket) return;

    setIsUpdating(true);
    try {
      await api.put(`/assistance/tickets/${selectedTicket.id}`, {
        status: resolutionStatus,
        notes: officerNotes || undefined,
        resolution_summary: resolutionSummary || undefined,
      });
      addToast({
        type: 'success',
        title: 'Ticket Updated',
        message: `Ticket ${selectedTicket.ticket_number} marked as ${resolutionStatus}.`,
      });
      setSelectedTicket(null);
      fetchTickets();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: err.response?.data?.detail || 'Could not update ticket.',
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleContactOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactTicket || !contactNotes.trim()) return;

    setIsSendingContact(true);
    try {
      const res = await api.post(`/assistance/tickets/${contactTicket.id}/contact-owner`, {
        channel: contactChannel,
        notes: contactNotes.trim(),
      });
      addToast({
        type: 'success',
        title: 'Contact Dispatched',
        message: res.data.message,
      });
      setContactTicket(null);
      setContactNotes('');
      fetchTickets();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Contact Failed',
        message: err.response?.data?.detail || 'Could not dispatch contact.',
      });
    } finally {
      setIsSendingContact(false);
    }
  };

  const resetForm = () => {
    setTicketType('LOST_KEY');
    setDescription('');
    setLocationDetails('');
    setAttachmentBase64(null);
    setAttachmentName('');
    setPriority('MEDIUM');
  };

  const filteredTickets = tickets.filter((t) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      t.ticket_number.toLowerCase().includes(q) ||
      (t.plate_number && t.plate_number.toLowerCase().includes(q)) ||
      t.reporter_name.toLowerCase().includes(q) ||
      (t.description && t.description.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center space-x-2">
            <span>Lost Vehicle & Lost Key Assistance</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Security incident reporting, authorized parking zone verification, owner contact dispatch & sensitive search audit
          </p>
        </div>

        <div className="flex items-center space-x-2 self-start sm:self-auto">
          <button
            onClick={() => {
              setLookupPlate(user?.vehicle_number || '');
              setShowLookupModal(true);
            }}
            className="flex items-center space-x-1.5 px-3.5 py-2 bg-[#1C2541] hover:bg-[#253256] text-cyan-300 border border-[#2E3D66] rounded-xl text-xs font-semibold transition"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search Last Verified Zone</span>
          </button>

          <button
            onClick={() => setIsCreateOpen(true)}
            className="flex items-center space-x-1.5 px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs transition"
          >
            <Plus className="w-4 h-4" />
            <span>Report Issue</span>
          </button>
        </div>
      </div>

      {/* Mandatory Security & Privacy Policy Banner */}
      <div className="bg-[#161F38] border border-cyan-500/30 rounded-2xl p-4 shadow-lg text-xs flex items-start space-x-3 text-slate-300">
        <Lock className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <strong className="text-white font-bold block">
            Campus Privacy & Safety Interlock:
          </strong>
          <p className="text-slate-400 leading-relaxed text-[11px]">
            CCTV video streams and sensor feeds are restricted to authorized security officers and are never exposed to unauthorized users.
            <strong> Note:</strong> Physical keys cannot be identified or tracked by CCTV cameras. If you reported a lost physical key, security patrol cross-references the central physical lost-and-found repository.
          </p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-[#161F38] border border-[#2E3D66] rounded-2xl text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {/* Search Box */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search ticket #, plate, reporter..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-[#1C2541] border border-[#2E3D66] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 w-52"
            />
          </div>

          {/* Ticket Type Filter */}
          <div className="flex items-center space-x-1 bg-[#1C2541] p-1 rounded-xl border border-[#2E3D66]">
            {['ALL', 'LOST_KEY', 'FORGOTTEN_LOCATION', 'VEHICLE_NOT_FOUND', 'OTHER'].map((type) => (
              <button
                key={type}
                onClick={() => setTypeFilter(type)}
                className={`px-2.5 py-1 rounded-lg font-semibold transition text-[11px] ${
                  typeFilter === type ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {type === 'LOST_KEY' ? 'Lost Key' : type === 'FORGOTTEN_LOCATION' ? 'Forgotten Spot' : type === 'VEHICLE_NOT_FOUND' ? 'Not Found' : type}
              </button>
            ))}
          </div>
        </div>

        {/* Status Filter */}
        <div className="flex items-center space-x-1 bg-[#1C2541] p-1 rounded-xl border border-[#2E3D66]">
          {['ALL', 'OPEN', 'IN_PROGRESS', 'RESOLVED'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 rounded-lg font-semibold transition text-[11px] ${
                statusFilter === st ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Tickets List */}
      <div className="bg-[#161F38] border border-[#2E3D66] rounded-2xl overflow-hidden shadow-lg">
        {isLoading ? (
          <LoadingState message="Loading assistance tickets..." />
        ) : filteredTickets.length === 0 ? (
          <EmptyState
            title="No Assistance Tickets Found"
            description="No tickets match the selected criteria. Use 'Report Issue' to register a new assistance request."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#1C2541] text-slate-400 uppercase text-[10px] tracking-wider border-b border-[#2E3D66]">
                <tr>
                  <th className="px-4 py-3">Ticket ID & Date</th>
                  <th className="px-3 py-3">Issue Type</th>
                  <th className="px-3 py-3">Reporter & Contact</th>
                  <th className="px-3 py-3">Vehicle / Plate</th>
                  <th className="px-3 py-3">Last Verified Zone</th>
                  <th className="px-3 py-3">Priority</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Assigned Staff</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2E3D66]/50">
                {filteredTickets.map((t) => (
                  <tr key={t.id} className="hover:bg-[#1C2541]/40 transition">
                    <td className="px-4 py-3">
                      <span className="font-mono font-bold text-cyan-300 block">{t.ticket_number}</span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(t.created_at).toLocaleDateString()} {new Date(t.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </td>

                    <td className="px-3 py-3">
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold border inline-flex items-center space-x-1 bg-[#1C2541] border-[#2E3D66] text-white">
                        {t.ticket_type === 'LOST_KEY' ? <Key className="w-3 h-3 text-amber-400" /> : <Car className="w-3 h-3 text-cyan-400" />}
                        <span>{t.ticket_type.replace('_', ' ')}</span>
                      </span>
                    </td>

                    <td className="px-3 py-3">
                      <div className="font-semibold text-slate-200">{t.reporter_name}</div>
                      <div className="text-[11px] text-slate-400">{t.reporter_phone}</div>
                    </td>

                    <td className="px-3 py-3">
                      {t.plate_number ? (
                        <span className="font-mono font-bold text-white text-xs px-2 py-0.5 bg-[#121A30] rounded border border-[#2E3D66]">
                          {t.plate_number}
                        </span>
                      ) : (
                        <span className="text-slate-500 text-[11px]">N/A (Key Only)</span>
                      )}
                    </td>

                    <td className="px-3 py-3">
                      {t.last_verified_zone ? (
                        <div>
                          <span className="text-emerald-400 font-semibold block">{t.last_verified_zone}</span>
                          <span className="text-[10px] text-slate-400">{t.last_verified_slot || 'General Slot'}</span>
                        </div>
                      ) : (
                        <span className="text-slate-500 text-[11px]">Unverified Location</span>
                      )}
                    </td>

                    <td className="px-3 py-3">
                      <Badge
                        variant={
                          t.priority === 'HIGH' || t.priority === 'URGENT'
                            ? 'danger'
                            : t.priority === 'MEDIUM'
                            ? 'warning'
                            : 'info'
                        }
                        size="sm"
                      >
                        {t.priority}
                      </Badge>
                    </td>

                    <td className="px-3 py-3">
                      <Badge
                        variant={
                          t.status === 'RESOLVED'
                            ? 'success'
                            : t.status === 'IN_PROGRESS'
                            ? 'warning'
                            : 'info'
                        }
                      >
                        {t.status}
                      </Badge>
                    </td>

                    <td className="px-3 py-3 text-slate-300">
                      {t.assigned_officer_name ? (
                        <span className="inline-flex items-center space-x-1 text-slate-200">
                          <Shield className="w-3 h-3 text-cyan-400" />
                          <span>{t.assigned_officer_name}</span>
                        </span>
                      ) : (
                        <span className="text-slate-500 text-[11px]">Unassigned</span>
                      )}
                    </td>

                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end space-x-1.5">
                        {canManageParking && (
                          <>
                            <button
                              onClick={() => {
                                setContactTicket(t);
                                setContactNotes('');
                              }}
                              title="Contact Verified Owner"
                              className="p-1.5 rounded-lg bg-[#1C2541] hover:bg-slate-700 text-cyan-300 transition"
                            >
                              <Phone className="w-3.5 h-3.5" />
                            </button>

                            <button
                              onClick={() => {
                                setSelectedTicket(t);
                                setResolutionStatus(t.status);
                                setResolutionSummary(t.resolution_summary || '');
                                setOfficerNotes(t.notes || '');
                              }}
                              title="Update Status & Resolution"
                              className="p-1.5 rounded-lg bg-[#1C2541] hover:bg-slate-700 text-slate-300 transition"
                            >
                              <CheckCircle className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Report New Assistance Ticket Modal */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Report Lost Vehicle or Lost Key"
        maxWidth="md"
      >
        <form onSubmit={handleCreateTicket} className="space-y-4 text-xs">
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Issue Type
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'LOST_KEY', label: 'Lost Key' },
                { id: 'FORGOTTEN_LOCATION', label: 'Forgotten Spot' },
                { id: 'VEHICLE_NOT_FOUND', label: 'Vehicle Not Found' },
                { id: 'OTHER', label: 'Other Issue' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTicketType(item.id)}
                  className={`p-2.5 rounded-xl border font-bold text-center transition ${
                    ticketType === item.id
                      ? 'bg-cyan-500/20 border-cyan-500 text-cyan-300'
                      : 'bg-[#1C2541] border-[#2E3D66] text-slate-400'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Vehicle Registration Plate (Optional for keys)
              </label>
              <input
                type="text"
                placeholder="e.g. KA01MJ7788"
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs font-mono font-bold text-white uppercase focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Contact Phone Number
              </label>
              <input
                type="tel"
                value={reporterPhone}
                onChange={(e) => setReporterPhone(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Description & Identifying Clues
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Black Honda keychain with silver clip, or white Hyundai i20 parked around 10 AM..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl p-3 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Last Known Location / Suspected Zone
            </label>
            <input
              type="text"
              placeholder="e.g. Near Auditorium loop or Engineering block cafeteria"
              value={locationDetails}
              onChange={(e) => setLocationDetails(e.target.value)}
              className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              required
            />
          </div>

          {/* Optional Attachment Upload */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Optional Photo / Attachment (Key tag or permit photo)
            </label>
            <div className="border border-dashed border-[#2E3D66] rounded-xl p-3 bg-[#1C2541]/50 text-center">
              <label className="cursor-pointer">
                <span className="text-cyan-400 font-semibold hover:underline">Click to upload file</span>
                <input type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
              </label>
              {attachmentName && (
                <div className="mt-1 text-emerald-400 font-mono text-[11px]">Selected: {attachmentName}</div>
              )}
            </div>
          </div>

          {/* Physical key CCTV disclaimer */}
          {ticketType === 'LOST_KEY' && (
            <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-xl">
              <strong>Notice:</strong> Physical keys cannot be identified by campus CCTV cameras. Security officers will cross-reference the physical lost-and-found repository.
            </p>
          )}

          <div className="flex justify-end space-x-2 pt-3 border-t border-[#2E3D66]">
            <button
              type="button"
              onClick={() => setIsCreateOpen(false)}
              className="px-4 py-2 bg-[#1C2541] text-slate-400 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl"
            >
              Submit Ticket
            </button>
          </div>
        </form>
      </Modal>

      {/* Search Authorized Parking Location Modal */}
      <Modal
        isOpen={showLookupModal}
        onClose={() => setShowLookupModal(false)}
        title="Search Last Verified Parking Zone"
        maxWidth="md"
      >
        <div className="space-y-4 text-xs">
          <form onSubmit={handleLookupLocation} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Vehicle Registration Plate
              </label>
              <div className="flex space-x-2">
                <input
                  type="text"
                  placeholder="e.g. KA01MJ7788"
                  value={lookupPlate}
                  onChange={(e) => setLookupPlate(e.target.value.toUpperCase())}
                  className="flex-1 bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs font-mono font-bold text-white uppercase focus:outline-none focus:border-cyan-500"
                  required
                />
                <button
                  type="submit"
                  disabled={isLookingUp}
                  className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs"
                >
                  {isLookingUp ? 'Searching...' : 'Locate Zone'}
                </button>
              </div>
            </div>
          </form>

          {/* Privacy Disclaimer */}
          <div className="p-3 bg-[#121A30] rounded-xl border border-[#2E3D66] text-[11px] text-slate-400">
            <Lock className="w-3.5 h-3.5 text-cyan-400 inline mr-1" />
            All location lookups are permanently audited. Users may only locate vehicles registered to their authorized account.
          </div>

          {/* Result Card */}
          {lookupResult && (
            <div
              className={`p-4 rounded-xl border space-y-2 ${
                lookupResult.found
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-amber-500/10 border-amber-500/30'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-white text-sm">{lookupResult.plate_number}</span>
                <Badge variant={lookupResult.found ? 'success' : 'warning'}>
                  {lookupResult.found ? 'VERIFIED' : 'NOT FOUND'}
                </Badge>
              </div>

              {lookupResult.found ? (
                <div className="space-y-1 text-slate-300">
                  <div>Last Verified Zone: <strong className="text-emerald-400">{lookupResult.last_verified_zone}</strong></div>
                  <div>Slot / Bay: <strong>{lookupResult.last_verified_slot}</strong></div>
                  <div>Entry Gate: <strong>{lookupResult.entry_gate}</strong></div>
                  <div>Entry Time: <strong>{new Date(lookupResult.entry_time).toLocaleTimeString()}</strong></div>
                </div>
              ) : (
                <p className="text-slate-300">No active campus parking record found for this vehicle.</p>
              )}
            </div>
          )}
        </div>
      </Modal>

      {/* Security Staff Ticket Update & Resolution Modal */}
      <Modal
        isOpen={!!selectedTicket}
        onClose={() => setSelectedTicket(null)}
        title={`Update Ticket #${selectedTicket?.ticket_number}`}
        maxWidth="md"
      >
        {selectedTicket && (
          <form onSubmit={handleUpdateTicket} className="space-y-4 text-xs">
            <div className="p-3 bg-[#1C2541] rounded-xl border border-[#2E3D66] space-y-1">
              <div className="text-white font-bold">{selectedTicket.reporter_name} ({selectedTicket.reporter_phone})</div>
              <div className="text-slate-400">
                Issue: {selectedTicket.ticket_type} | Plate: {selectedTicket.plate_number || 'N/A'}
              </div>
              {selectedTicket.description && (
                <p className="text-slate-300 text-[11px] mt-1">{selectedTicket.description}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Ticket Status
              </label>
              <select
                value={resolutionStatus}
                onChange={(e) => setResolutionStatus(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="OPEN">OPEN (Awaiting Action)</option>
                <option value="IN_PROGRESS">IN_PROGRESS (Officer Dispatched)</option>
                <option value="RESOLVED">RESOLVED (Closed)</option>
                <option value="CANCELLED">CANCELLED</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Resolution Summary
              </label>
              <textarea
                rows={2}
                placeholder="e.g. Officer Kumar located key ring at Student Center desk and handed over to owner..."
                value={resolutionSummary}
                onChange={(e) => setResolutionSummary(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl p-3 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="flex justify-end space-x-2 pt-3 border-t border-[#2E3D66]">
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="px-4 py-2 bg-[#1C2541] text-slate-400 rounded-xl font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isUpdating}
                className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl"
              >
                Save Updates
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Security Staff Contact Verified Owner Modal */}
      <Modal
        isOpen={!!contactTicket}
        onClose={() => setContactTicket(null)}
        title="Contact Verified Vehicle Owner"
        maxWidth="md"
      >
        {contactTicket && (
          <form onSubmit={handleContactOwner} className="space-y-4 text-xs">
            <div className="p-3 bg-[#1C2541] rounded-xl border border-[#2E3D66] space-y-1">
              <span className="text-[10px] text-slate-400 uppercase font-semibold">Target Owner Details</span>
              <div className="text-white font-bold text-sm">{contactTicket.reporter_name}</div>
              <div className="text-cyan-300 font-mono">{contactTicket.reporter_phone}</div>
              <div className="text-slate-400 text-[11px]">Plate: {contactTicket.plate_number || 'N/A'}</div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Contact Method / Channel
              </label>
              <select
                value={contactChannel}
                onChange={(e) => setContactChannel(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="PHONE">Direct Telephone Call</option>
                <option value="EMAIL">Campus Email Dispatch</option>
                <option value="IN_PERSON">In-Person Security Checkpoint Intercom</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Contact Notes & Message Log (Audited)
              </label>
              <textarea
                rows={3}
                placeholder="Record conversation details e.g. informed owner that key was secured at North Gate guardhouse..."
                value={contactNotes}
                onChange={(e) => setContactNotes(e.target.value)}
                className="w-full bg-[#1C2541] border border-[#2E3D66] rounded-xl p-3 text-xs text-white focus:outline-none focus:border-cyan-500"
                required
              />
            </div>

            <div className="flex justify-end space-x-2 pt-3 border-t border-[#2E3D66]">
              <button
                type="button"
                onClick={() => setContactTicket(null)}
                className="px-4 py-2 bg-[#1C2541] text-slate-400 rounded-xl font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSendingContact || !contactNotes.trim()}
                className="px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl"
              >
                Log Contact Dispatch
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
