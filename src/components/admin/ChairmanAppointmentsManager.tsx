import { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Phone,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError } from '../../lib/firebase';
import { OperationType, type ActivityLogActionType } from '../../types/sports';
import {
  DEFAULT_PORTAL_DETAILS,
  type AppointmentSubmission,
  type PortalDetailsConfig,
} from '../../data/dpscPortalData';

type AppointmentStatus = AppointmentSubmission['status'];
const STATUS_OPTIONS: AppointmentStatus[] = ['Pending Review', 'Scheduled', 'Completed'];

function formatDate(iso?: string): string {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function downloadAppointmentSlip(a: AppointmentSubmission) {
  const lines = [
    'CHAIRMAN APPOINTMENT ACKNOWLEDGEMENT SLIP — N24P DPSC',
    '========================================================',
    '',
    `Reference ID   : ${a.refId}`,
    `Applicant      : ${a.applicantName} (${a.designation})`,
    `School / Org   : ${a.schoolOrOrg || '—'}`,
    `CLRC Circle    : ${a.circle}`,
    `Mobile         : ${a.phone}`,
    `Preferred Date : ${a.preferredDate ? formatDate(a.preferredDate) : 'Not specified'}`,
    `Allotted Slot  : ${a.allottedDate || 'Pending allotment'}`,
    `Purpose        : ${a.purpose}`,
    `Details        : ${a.details || '—'}`,
    `Status         : ${a.status}`,
    `Chamber Remarks: ${a.adminRemarks || '—'}`,
    `Submitted On   : ${formatDate(a.submittedAt)}`,
    'Venue          : Chamber of Hon\'ble Chairman, N/7, KK Mitra Road, Champadali, Banamalipur, Barasat, Kolkata, West Bengal 700124',
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const el = document.createElement('a');
  el.href = url;
  el.download = `${a.refId}.txt`;
  document.body.appendChild(el);
  el.click();
  document.body.removeChild(el);
  URL.revokeObjectURL(url);
}

interface ChairmanAppointmentsManagerProps {
  appointments: AppointmentSubmission[];
  portalDetails: PortalDetailsConfig;
  actorUid: string;
  onShowToast: (msg: string) => void;
  onLogAction?: (actionType: ActivityLogActionType, title: string, details: string) => void;
}

export function ChairmanAppointmentsManager({
  appointments,
  portalDetails,
  actorUid,
  onShowToast,
  onLogAction,
}: ChairmanAppointmentsManagerProps) {
  const [filterStatus, setFilterStatus] = useState<'ALL' | AppointmentStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [editing, setEditing] = useState<AppointmentSubmission | null>(null);
  const [draftStatus, setDraftStatus] = useState<AppointmentStatus>('Pending Review');
  const [draftAllottedDate, setDraftAllottedDate] = useState('');
  const [draftRemarks, setDraftRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [togglingBooking, setTogglingBooking] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const isBookingEnabled = portalDetails.chairmanAppointmentEnabled !== false;

  const handleToggleBooking = async () => {
    const nextEnabled = !isBookingEnabled;
    setTogglingBooking(true);
    try {
      await setDoc(doc(db, 'settings', 'portal_details'), {
        officeAddress: (portalDetails.officeAddress || DEFAULT_PORTAL_DETAILS.officeAddress).slice(0, 300),
        officeHours: (portalDetails.officeHours || DEFAULT_PORTAL_DETAILS.officeHours).slice(0, 240),
        helplinePhone: (portalDetails.helplinePhone || DEFAULT_PORTAL_DETAILS.helplinePhone).slice(0, 80),
        officialEmail: (portalDetails.officialEmail || DEFAULT_PORTAL_DETAILS.officialEmail).slice(0, 160),
        helpdeskNote: (portalDetails.helpdeskNote || DEFAULT_PORTAL_DETAILS.helpdeskNote).slice(0, 300),
        visitingHours: (portalDetails.visitingHours || DEFAULT_PORTAL_DETAILS.visitingHours).slice(0, 200),
        totalSchools: (portalDetails.totalSchools || DEFAULT_PORTAL_DETAILS.totalSchools).slice(0, 24),
        totalTeachers: (portalDetails.totalTeachers || DEFAULT_PORTAL_DETAILS.totalTeachers).slice(0, 24),
        totalStudents: (portalDetails.totalStudents || DEFAULT_PORTAL_DETAILS.totalStudents).slice(0, 24),
        rtiOfficers:
          portalDetails.rtiOfficers && portalDetails.rtiOfficers.length > 0
            ? portalDetails.rtiOfficers.slice(0, 10)
            : DEFAULT_PORTAL_DETAILS.rtiOfficers,
        chairmanAppointmentEnabled: nextEnabled,
        grievanceEnabled: portalDetails.grievanceEnabled !== false,
        updatedBy: (actorUid || 'admin').slice(0, 128),
        updatedAt: serverTimestamp(),
      });
      onLogAction?.(
        'config_updated',
        nextEnabled ? 'Enabled Chairman Appointments' : 'Disabled Chairman Appointments',
        nextEnabled
          ? 'Re-opened public Chairman Appointment booking on the official website.'
          : 'Closed public Chairman Appointment booking on the official website.'
      );
      onShowToast(
        nextEnabled
          ? 'Chairman Appointment booking is now ENABLED on the website.'
          : 'Chairman Appointment booking is now DISABLED on the website.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/portal_details');
      onShowToast('Could not update Chairman Appointment status. Please try again.');
    } finally {
      setTogglingBooking(false);
    }
  };

  const counts = useMemo(() => {
    let pending = 0;
    let scheduled = 0;
    let completed = 0;
    for (const a of appointments) {
      if (a.status === 'Pending Review') pending += 1;
      else if (a.status === 'Scheduled') scheduled += 1;
      else if (a.status === 'Completed') completed += 1;
    }
    return { pending, scheduled, completed };
  }, [appointments]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return appointments
      .filter((a) => {
        if (filterStatus !== 'ALL' && a.status !== filterStatus) return false;
        if (!q) return true;
        return `${a.refId} ${a.applicantName} ${a.phone} ${a.circle} ${a.purpose} ${a.schoolOrOrg}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
  }, [appointments, filterStatus, searchQuery]);

  const openEditor = (a: AppointmentSubmission) => {
    setEditing(a);
    setDraftStatus(a.status);
    setDraftAllottedDate(a.allottedDate || '');
    setDraftRemarks(a.adminRemarks || '');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    const cleanAllotted = draftAllottedDate.trim().slice(0, 40);
    const cleanRemarks = draftRemarks.trim().slice(0, 500);
    const refId = editing.refId;

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'dpscAppointments', refId), {
        status: draftStatus,
        allottedDate: cleanAllotted,
        adminRemarks: cleanRemarks,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'dpscAppointmentStatus', refId), {
        refId,
        status: draftStatus,
        purpose: (editing.purpose || '').slice(0, 180),
        circle: (editing.circle || '').slice(0, 100),
        preferredDate: (editing.preferredDate || '').slice(0, 20),
        allottedDate: cleanAllotted,
        adminRemarks: cleanRemarks,
        submittedAt: editing.submittedAt,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      onLogAction?.(
        'status_change',
        `Chairman Appointment Updated: ${refId}`,
        `${editing.applicantName} → ${draftStatus}${cleanAllotted ? ` (${cleanAllotted})` : ''}`
      );
      onShowToast(`Appointment ${refId} marked as ${draftStatus} and synced for live tracking.`);
      setEditing(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `dpscAppointments/${refId}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (a: AppointmentSubmission) => {
    setDeletingId(a.refId);
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'dpscAppointments', a.refId));
      batch.delete(doc(db, 'dpscAppointmentStatus', a.refId));
      await batch.commit();
      if (editing?.refId === a.refId) setEditing(null);
      onLogAction?.('delete', `Deleted Appointment Request: ${a.refId}`, a.applicantName);
      onShowToast(`Deleted appointment ${a.refId}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `dpscAppointments/${a.refId}`);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Enable / Disable Public Chairman Appointment Toggle */}
      <div
        className={`rounded-xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          isBookingEnabled
            ? 'bg-emerald-50 border-emerald-300'
            : 'bg-red-50 border-red-300'
        }`}
      >
        <div className="space-y-0.5">
          <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
            Public Website Booking Control
          </p>
          <p
            className={`text-sm font-bold ${
              isBookingEnabled ? 'text-emerald-900' : 'text-red-900'
            }`}
          >
            {isBookingEnabled
              ? 'Chairman Appointment Booking is ENABLED (open to teachers & citizens)'
              : 'Chairman Appointment Booking is DISABLED (new bookings are closed on the website)'}
          </p>
          <p className="text-xs text-slate-600">
            Existing applicants can still track their appointment status using their Reference ID.
          </p>
        </div>
        <button
          type="button"
          disabled={togglingBooking}
          onClick={() => void handleToggleBooking()}
          className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 transition-colors ${
            isBookingEnabled
              ? 'bg-red-700 hover:bg-red-800'
              : 'bg-emerald-700 hover:bg-emerald-800'
          }`}
        >
          {togglingBooking
            ? 'Updating...'
            : isBookingEnabled
              ? 'Disable Appointment Option'
              : 'Enable Appointment Option'}
        </button>
      </div>

      {/* Header Summary */}
      <div className="bg-white border border-line rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold text-ochre-deep flex items-center gap-2">
            <Calendar className="size-5 text-saffron shrink-0" />
            Chairman Appointment Requests
          </h2>
          <p className="text-xs text-ink-muted max-w-2xl">
            Review incoming appointment bookings submitted from the public website. Allotted dates, status updates, and chamber remarks sync live so applicants can check them using their Reference ID.
          </p>
        </div>
        <dl className="flex flex-wrap items-center gap-5 text-xs shrink-0">
          <div>
            <dt className="text-ink-muted">Pending</dt>
            <dd className="font-mono text-lg font-extrabold text-amber-700 tabular-nums">{counts.pending}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Scheduled</dt>
            <dd className="font-mono text-lg font-extrabold text-saffron tabular-nums">{counts.scheduled}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Completed</dt>
            <dd className="font-mono text-lg font-extrabold text-emerald-700 tabular-nums">{counts.completed}</dd>
          </div>
        </dl>
      </div>

      {/* Inline Editor Card */}
      {editing && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="bg-amber-50/70 border-2 border-saffron/40 rounded-xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-start justify-between gap-3 border-b border-saffron/20 pb-3">
            <div>
              <p className="font-mono text-xs font-bold text-saffron">{editing.refId}</p>
              <h3 className="font-display text-lg font-bold text-ochre-deep">
                Schedule / Update Appointment — {editing.applicantName}
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                {editing.designation} · {editing.circle} · {editing.phone}
                {editing.preferredDate ? ` · Requested: ${formatDate(editing.preferredDate)}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="p-1.5 rounded-lg border border-line bg-white text-ink-muted hover:text-ochre-deep cursor-pointer"
              aria-label="Cancel update"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-bold text-ochre-deep">Status *</label>
              <select
                value={draftStatus}
                onChange={(e) => setDraftStatus(e.target.value as AppointmentStatus)}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-semibold focus:outline-none focus:border-saffron"
              >
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1 md:col-span-2">
              <label className="block text-xs font-bold text-ochre-deep">
                Allotted Date &amp; Time Slot (visible to applicant)
              </label>
              <input
                type="text"
                maxLength={40}
                value={draftAllottedDate}
                onChange={(e) => setDraftAllottedDate(e.target.value)}
                placeholder="e.g. 28-12-2026 at 1:30 PM"
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm focus:outline-none focus:border-saffron"
              />
            </div>

            <div className="space-y-1 md:col-span-3">
              <label className="block text-xs font-bold text-ochre-deep">
                Chamber Remarks / Instructions (visible to applicant — avoid private phone notes)
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={draftRemarks}
                onChange={(e) => setDraftRemarks(e.target.value)}
                placeholder="e.g. Please bring service book copy and forwarding letter to Chamber 201."
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm focus:outline-none focus:border-saffron"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink-muted hover:text-ochre-deep cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-saffron hover:bg-saffron-hover text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
            >
              <Save className="size-3.5" />
              {saving ? 'Saving…' : 'Save & Sync Status'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar & List */}
      <div className="bg-white border border-line rounded-xl overflow-hidden">
        <div className="p-4 border-b border-line bg-surface/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', ...STATUS_OPTIONS] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilterStatus(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  filterStatus === st
                    ? 'bg-ochre-deep text-white'
                    : 'bg-white border border-line text-ink-muted hover:text-ochre-deep'
                }`}
              >
                {st === 'ALL' ? `All (${appointments.length})` : st}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="size-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Ref ID, name, mobile, circle…"
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-line bg-white text-xs focus:outline-none focus:border-saffron"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-1.5 text-sm text-ink-muted">
            <Clock className="size-7 text-saffron/50 mx-auto" />
            <p className="font-semibold text-ochre-deep">No appointment requests found.</p>
            <p className="text-xs">
              Requests submitted via the public &ldquo;Appointment with Chairman&rdquo; form appear here in real time.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {filtered.map((a) => (
              <article
                key={a.refId}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                    <span className="font-mono font-bold text-saffron">{a.refId}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-bold ${
                        a.status === 'Completed'
                          ? 'text-emerald-700'
                          : a.status === 'Scheduled'
                            ? 'text-ochre-deep'
                            : 'text-amber-700'
                      }`}
                    >
                      {a.status}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-ink-muted tabular-nums">
                      Submitted {formatDate(a.submittedAt)}
                    </span>
                  </div>

                  <h4 className="font-display text-base font-bold text-ochre-deep leading-snug">
                    {a.applicantName}{' '}
                    <span className="text-xs font-sans font-medium text-ink-muted">
                      ({a.designation})
                    </span>
                  </h4>

                  <p className="text-xs text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1 font-mono text-ochre-deep">
                      <Phone className="size-3 text-saffron" />
                      {a.phone}
                    </span>
                    <span>Circle: <strong className="text-ochre-deep">{a.circle}</strong></span>
                    {a.schoolOrOrg && <span>Unit: {a.schoolOrOrg}</span>}
                    {a.preferredDate && <span>Preferred: {formatDate(a.preferredDate)}</span>}
                  </p>

                  <p className="text-sm font-medium text-ink pt-0.5">{a.purpose}</p>
                  {a.details && (
                    <p className="text-xs text-ink-muted leading-relaxed max-w-3xl">{a.details}</p>
                  )}

                  {(a.allottedDate || a.adminRemarks) && (
                    <div className="mt-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-950 space-y-0.5">
                      {a.allottedDate && (
                        <p className="font-bold flex items-center gap-1.5">
                          <CheckCircle2 className="size-3.5 text-emerald-700 shrink-0" />
                          Allotted Slot: {a.allottedDate}
                        </p>
                      )}
                      {a.adminRemarks && <p>{a.adminRemarks}</p>}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditor(a)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-saffron text-white hover:bg-saffron-hover text-xs font-bold cursor-pointer"
                  >
                    <Calendar className="size-3.5" />
                    Schedule / Update
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadAppointmentSlip(a)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-white hover:border-saffron text-xs font-semibold text-ochre-deep cursor-pointer"
                    title="Download acknowledgement slip"
                  >
                    <Download className="size-3.5" />
                    Slip
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === a.refId}
                    onClick={() => void handleDelete(a)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
