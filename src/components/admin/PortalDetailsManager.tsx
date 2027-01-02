import { useEffect, useState } from 'react';
import {
  Building2,
  Plus,
  RotateCcw,
  Save,
  Scale,
  Trash2,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError } from '../../lib/firebase';
import { OperationType, type ActivityLogActionType } from '../../types/sports';
import {
  ALL_OFFICIAL_DPSC_CIRCLES,
  NORTH_24_PARGANAS_SUBDIVISIONS,
} from '../../data/defaults';
import {
  DEFAULT_PORTAL_DETAILS,
  type PortalDetailsConfig,
  type RtiOfficerInfo,
} from '../../data/dpscPortalData';

interface PortalDetailsManagerProps {
  portalDetails: PortalDetailsConfig;
  actorUid: string;
  onShowToast: (msg: string) => void;
  onLogAction?: (actionType: ActivityLogActionType, title: string, details: string) => void;
}

export function PortalDetailsManager({
  portalDetails,
  actorUid,
  onShowToast,
  onLogAction,
}: PortalDetailsManagerProps) {
  const [officeAddress, setOfficeAddress] = useState(portalDetails.officeAddress);
  const [officeHours, setOfficeHours] = useState(portalDetails.officeHours);
  const [helplinePhone, setHelplinePhone] = useState(portalDetails.helplinePhone);
  const [officialEmail, setOfficialEmail] = useState(portalDetails.officialEmail);
  const [helpdeskNote, setHelpdeskNote] = useState(portalDetails.helpdeskNote);
  const [visitingHours, setVisitingHours] = useState(portalDetails.visitingHours);
  const [totalSchools, setTotalSchools] = useState(portalDetails.totalSchools);
  const [totalTeachers, setTotalTeachers] = useState(portalDetails.totalTeachers);
  const [totalStudents, setTotalStudents] = useState(portalDetails.totalStudents);
  const [rtiOfficers, setRtiOfficers] = useState<RtiOfficerInfo[]>(
    portalDetails.rtiOfficers.length > 0 ? portalDetails.rtiOfficers : DEFAULT_PORTAL_DETAILS.rtiOfficers
  );
  const [chairmanAppointmentEnabled, setChairmanAppointmentEnabled] = useState<boolean>(
    portalDetails.chairmanAppointmentEnabled !== false
  );
  const [grievanceEnabled, setGrievanceEnabled] = useState<boolean>(
    portalDetails.grievanceEnabled !== false
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setOfficeAddress(portalDetails.officeAddress);
    setOfficeHours(portalDetails.officeHours);
    setHelplinePhone(portalDetails.helplinePhone);
    setOfficialEmail(portalDetails.officialEmail);
    setHelpdeskNote(portalDetails.helpdeskNote);
    setVisitingHours(portalDetails.visitingHours);
    setTotalSchools(portalDetails.totalSchools);
    setTotalTeachers(portalDetails.totalTeachers);
    setTotalStudents(portalDetails.totalStudents);
    setRtiOfficers(
      portalDetails.rtiOfficers.length > 0 ? portalDetails.rtiOfficers : DEFAULT_PORTAL_DETAILS.rtiOfficers
    );
    setChairmanAppointmentEnabled(portalDetails.chairmanAppointmentEnabled !== false);
    setGrievanceEnabled(portalDetails.grievanceEnabled !== false);
  }, [portalDetails]);

  const handleResetDefaults = () => {
    setOfficeAddress(DEFAULT_PORTAL_DETAILS.officeAddress);
    setOfficeHours(DEFAULT_PORTAL_DETAILS.officeHours);
    setHelplinePhone(DEFAULT_PORTAL_DETAILS.helplinePhone);
    setOfficialEmail(DEFAULT_PORTAL_DETAILS.officialEmail);
    setHelpdeskNote(DEFAULT_PORTAL_DETAILS.helpdeskNote);
    setVisitingHours(DEFAULT_PORTAL_DETAILS.visitingHours);
    setTotalSchools(DEFAULT_PORTAL_DETAILS.totalSchools);
    setTotalTeachers(DEFAULT_PORTAL_DETAILS.totalTeachers);
    setTotalStudents(DEFAULT_PORTAL_DETAILS.totalStudents);
    setRtiOfficers(DEFAULT_PORTAL_DETAILS.rtiOfficers);
    onShowToast('Loaded default values. Click "Save Website Details" to publish.');
  };

  const handleUpdateOfficer = (idx: number, field: keyof RtiOfficerInfo, value: string) => {
    setRtiOfficers((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const handleAddOfficer = () => {
    if (rtiOfficers.length >= 10) return;
    setRtiOfficers((prev) => [
      ...prev,
      { role: '', designation: '', room: '', phone: '' },
    ]);
  };

  const handleRemoveOfficer = (idx: number) => {
    setRtiOfficers((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAddress = officeAddress.trim().slice(0, 300);
    if (cleanAddress.length < 5) {
      onShowToast('Please enter a valid headquarters office address.');
      return;
    }

    const cleanOfficers: RtiOfficerInfo[] = rtiOfficers
      .map((o) => ({
        role: o.role.trim().slice(0, 100),
        designation: o.designation.trim().slice(0, 140),
        room: o.room.trim().slice(0, 200),
        phone: o.phone.trim().slice(0, 60),
      }))
      .filter((o) => o.role || o.designation);

    setSaving(true);
    try {
      await setDoc(doc(db, 'settings', 'portal_details'), {
        officeAddress: cleanAddress,
        officeHours: officeHours.trim().slice(0, 240),
        helplinePhone: helplinePhone.trim().slice(0, 80),
        officialEmail: officialEmail.trim().slice(0, 160),
        helpdeskNote: helpdeskNote.trim().slice(0, 300),
        visitingHours: visitingHours.trim().slice(0, 200),
        totalSchools: totalSchools.trim().slice(0, 24),
        totalTeachers: totalTeachers.trim().slice(0, 24),
        totalStudents: totalStudents.trim().slice(0, 24),
        rtiOfficers: cleanOfficers,
        chairmanAppointmentEnabled,
        grievanceEnabled,
        updatedBy: actorUid.slice(0, 128),
        updatedAt: serverTimestamp(),
      });
      onLogAction?.(
        'config_updated',
        'Updated Website & Office Details',
        'Synced office address, helpline, visiting hours, district stats, and RTI officers.'
      );
      onShowToast('Website & office details saved and updated live across the portal.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/portal_details');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
      <div className="bg-white border border-line rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold text-ochre-deep flex items-center gap-2">
            <Building2 className="size-5 text-saffron shrink-0" />
            Office, Helpline &amp; Website Details
          </h2>
          <p className="text-xs text-ink-muted max-w-2xl">
            Changes saved here immediately update the Homepage statistics, Footer contact details, Chairman visiting hours, and RTI Section 4(1)(b) disclosure modal.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink-muted hover:text-ochre-deep cursor-pointer"
          >
            <RotateCcw className="size-3.5" />
            Load Defaults
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-saffron hover:bg-saffron-hover text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
          >
            <Save className="size-3.5" />
            {saving ? 'Saving…' : 'Save Website Details'}
          </button>
        </div>
      </div>

      {/* Office & Helpline */}
      <section className="bg-white border border-line rounded-xl p-5 sm:p-6 space-y-4">
        <h3 className="font-display text-base font-bold text-ochre-deep border-b border-line pb-2.5">
          Headquarters Contact &amp; Visiting Hours
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="flex items-start gap-3 p-3.5 rounded-lg border border-amber-200 bg-amber-50/70 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={chairmanAppointmentEnabled}
              onChange={(e) => setChairmanAppointmentEnabled(e.target.checked)}
              className="size-4 accent-saffron mt-0.5 cursor-pointer"
            />
            <span className="text-xs">
              <strong className="text-ochre-deep block">
                Enable Public Chairman Appointment Option on Website
              </strong>
              <span className="text-ink-muted">
                Uncheck to temporarily close new appointment bookings while keeping status tracking open.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-3 p-3.5 rounded-lg border border-amber-200 bg-amber-50/70 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={grievanceEnabled}
              onChange={(e) => setGrievanceEnabled(e.target.checked)}
              className="size-4 accent-saffron mt-0.5 cursor-pointer"
            />
            <span className="text-xs">
              <strong className="text-ochre-deep block">
                Enable Public Online Grievance Option on Website
              </strong>
              <span className="text-ink-muted">
                Uncheck to temporarily close new grievance submissions while keeping status &amp; reply tracking open.
              </span>
            </span>
          </label>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2 space-y-1">
            <label className="block text-xs font-bold text-ochre-deep">Headquarters Address *</label>
            <input
              type="text"
              required
              maxLength={300}
              value={officeAddress}
              onChange={(e) => setOfficeAddress(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-line text-sm focus:outline-none focus:border-saffron"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-bold text-ochre-deep">Helpline Phone Number(s)</label>
            <input
              type="text"
              maxLength={80}
              value={helplinePhone}
              onChange={(e) => setHelplinePhone(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-line text-sm font-mono focus:outline-none focus:border-saffron"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-bold text-ochre-deep">Official Email Address</label>
            <input
              type="email"
              maxLength={160}
              value={officialEmail}
              onChange={(e) => setOfficialEmail(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-line text-sm focus:outline-none focus:border-saffron"
            />
          </div>
          <div className="md:col-span-2 space-y-1">
            <label className="block text-xs font-bold text-ochre-deep">Office Hours (shown in footer)</label>
            <input
              type="text"
              maxLength={240}
              value={officeHours}
              onChange={(e) => setOfficeHours(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-line text-sm focus:outline-none focus:border-saffron"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-bold text-ochre-deep">Chairman Visiting Hours</label>
            <input
              type="text"
              maxLength={200}
              value={visitingHours}
              onChange={(e) => setVisitingHours(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-line text-sm focus:outline-none focus:border-saffron"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-bold text-ochre-deep">Pension &amp; GPF Helpdesk Note</label>
            <input
              type="text"
              maxLength={300}
              value={helpdeskNote}
              onChange={(e) => setHelpdeskNote(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-line text-sm focus:outline-none focus:border-saffron"
            />
          </div>
        </div>
      </section>

      {/* District Statistics */}
      <section className="bg-white border border-line rounded-xl p-5 sm:p-6 space-y-4">
        <div className="border-b border-line pb-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-ochre-deep">
            Homepage District Statistics
          </h3>
          <span className="text-[11px] font-semibold text-ink-muted">
            Sub-Divisions ({NORTH_24_PARGANAS_SUBDIVISIONS.length}) &amp; Circles ({ALL_OFFICIAL_DPSC_CIRCLES.length}) auto-sync from sports data
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1">
            <label className="block text-xs font-bold text-ochre-deep">Total Primary Schools</label>
            <input
              type="text"
              maxLength={24}
              value={totalSchools}
              onChange={(e) => setTotalSchools(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-line text-sm font-mono focus:outline-none focus:border-saffron"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-bold text-ochre-deep">Total Teachers</label>
            <input
              type="text"
              maxLength={24}
              value={totalTeachers}
              onChange={(e) => setTotalTeachers(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-line text-sm font-mono focus:outline-none focus:border-saffron"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-bold text-ochre-deep">Total Students</label>
            <input
              type="text"
              maxLength={24}
              value={totalStudents}
              onChange={(e) => setTotalStudents(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-line text-sm font-mono focus:outline-none focus:border-saffron"
            />
          </div>
        </div>
      </section>

      {/* RTI Officers */}
      <section className="bg-white border border-line rounded-xl p-5 sm:p-6 space-y-4">
        <div className="border-b border-line pb-2.5 flex items-center justify-between gap-3">
          <h3 className="font-display text-base font-bold text-ochre-deep flex items-center gap-2">
            <Scale className="size-4 text-saffron shrink-0" />
            RTI Disclosure Officers (Section 4(1)(b))
          </h3>
          <button
            type="button"
            disabled={rtiOfficers.length >= 10}
            onClick={handleAddOfficer}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-line bg-surface hover:border-saffron text-xs font-semibold text-ochre-deep disabled:opacity-40 cursor-pointer"
          >
            <Plus className="size-3.5" />
            Add Officer
          </button>
        </div>

        <div className="space-y-3">
          {rtiOfficers.map((off, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-line bg-surface/40 p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-3 space-y-1">
                <label className="block text-[11px] font-bold text-ochre-deep">Role (FAA / SPIO / APIO)</label>
                <input
                  type="text"
                  maxLength={100}
                  value={off.role}
                  onChange={(e) => handleUpdateOfficer(idx, 'role', e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-line bg-white text-xs focus:outline-none focus:border-saffron"
                />
              </div>
              <div className="md:col-span-3 space-y-1">
                <label className="block text-[11px] font-bold text-ochre-deep">Designation</label>
                <input
                  type="text"
                  maxLength={140}
                  value={off.designation}
                  onChange={(e) => handleUpdateOfficer(idx, 'designation', e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-line bg-white text-xs focus:outline-none focus:border-saffron"
                />
              </div>
              <div className="md:col-span-3 space-y-1">
                <label className="block text-[11px] font-bold text-ochre-deep">Room / Office</label>
                <input
                  type="text"
                  maxLength={200}
                  value={off.room}
                  onChange={(e) => handleUpdateOfficer(idx, 'room', e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-line bg-white text-xs focus:outline-none focus:border-saffron"
                />
              </div>
              <div className="md:col-span-2 space-y-1">
                <label className="block text-[11px] font-bold text-ochre-deep">Phone</label>
                <input
                  type="text"
                  maxLength={60}
                  value={off.phone}
                  onChange={(e) => handleUpdateOfficer(idx, 'phone', e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-line bg-white text-xs font-mono focus:outline-none focus:border-saffron"
                />
              </div>
              <div className="md:col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => handleRemoveOfficer(idx)}
                  aria-label="Remove RTI officer"
                  className="p-2 rounded-lg border border-red-200 bg-white text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </form>
  );
}
