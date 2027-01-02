import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Mail,
  MessageSquareWarning,
  Phone,
  Power,
  Reply,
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
  type GrievanceSubmission,
  type PortalDetailsConfig,
} from '../../data/dpscPortalData';

type GrievanceStatus = GrievanceSubmission['status'];
const STATUS_OPTIONS: GrievanceStatus[] = [
  'Registered & Forwarded',
  'Under Verification',
  'Action Taken',
  'Resolved',
  'Closed',
];

const QUICK_REPLY_TEMPLATES: Array<{ label: string; status: GrievanceStatus; text: string }> = [
  {
    label: 'Under Verification',
    status: 'Under Verification',
    text: 'Your grievance has been received and is currently under verification by the concerned section at DPSC North 24 Parganas.',
  },
  {
    label: 'Forwarded to SI of Schools',
    status: 'Action Taken',
    text: 'Your grievance has been forwarded to the concerned SI of Schools (CLRC) for enquiry and necessary action.',
  },
  {
    label: 'Forwarded to Accounts / Pension',
    status: 'Action Taken',
    text: 'Your representation has been forwarded to the Accounts / GPF & Pension Cell for verification and further necessary action.',
  },
  {
    label: 'Resolved',
    status: 'Resolved',
    text: 'Necessary action has been taken and your grievance stands resolved. For any further query, please quote your Tracking ID at the DPSC office.',
  },
  {
    label: 'Insufficient Info / Closed',
    status: 'Closed',
    text: 'Closed for want of supporting documents / complete particulars. Please contact the concerned section with your Tracking ID if you wish to follow up.',
  },
];

function formatDate(iso?: string): string {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function downloadGrievanceSlip(g: GrievanceSubmission) {
  const lines = [
    '================================================================',
    '  NORTH 24 PARGANAS DISTRICT PRIMARY SCHOOL COUNCIL (DPSC)',
    `  ${DEFAULT_PORTAL_DETAILS.officeAddress}`,
    '  GRIEVANCE ACTION & REPLY RECORD',
    '================================================================',
    '',
    `Tracking ID    : ${g.trackingId}`,
    `Applicant      : ${g.applicantName} (${g.designation || 'Citizen / Teacher'})`,
    `Mobile         : ${g.phone}`,
    `Email          : ${g.email || '—'}`,
    `Sub-Division   : ${g.subDivision}`,
    `CLRC Circle    : ${g.circle || '—'}`,
    `Category       : ${g.category}`,
    `Submitted On   : ${formatDate(g.submittedAt)}`,
    `Current Status : ${g.status}`,
    '',
    `Subject        : ${g.subject}`,
    '',
    'Grievance Details:',
    g.description || '—',
    '',
    'Official Action Taken / Reply:',
    g.adminRemarks || 'No reply recorded yet.',
    '',
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const el = document.createElement('a');
  el.href = url;
  el.download = `${g.trackingId}.txt`;
  document.body.appendChild(el);
  el.click();
  document.body.removeChild(el);
  URL.revokeObjectURL(url);
}

interface GrievancesManagerProps {
  grievances: GrievanceSubmission[];
  portalDetails: PortalDetailsConfig;
  actorUid: string;
  onShowToast: (msg: string) => void;
  onLogAction?: (actionType: ActivityLogActionType, title: string, details: string) => void;
}

export function GrievancesManager({
  grievances,
  portalDetails,
  actorUid,
  onShowToast,
  onLogAction,
}: GrievancesManagerProps) {
  const [filterStatus, setFilterStatus] = useState<'ALL' | GrievanceStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [editing, setEditing] = useState<GrievanceSubmission | null>(null);
  const [draftStatus, setDraftStatus] = useState<GrievanceStatus>('Registered & Forwarded');
  const [draftRemarks, setDraftRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [togglingGrievance, setTogglingGrievance] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const isGrievanceEnabled = portalDetails.grievanceEnabled !== false;

  const handleToggleGrievance = async () => {
    const nextEnabled = !isGrievanceEnabled;
    setTogglingGrievance(true);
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
        chairmanAppointmentEnabled: portalDetails.chairmanAppointmentEnabled !== false,
        grievanceEnabled: nextEnabled,
        updatedBy: (actorUid || 'admin').slice(0, 128),
        updatedAt: serverTimestamp(),
      });
      onLogAction?.(
        'config_updated',
        nextEnabled ? 'Enabled Online Grievance Portal' : 'Disabled Online Grievance Portal',
        nextEnabled
          ? 'Re-opened public Online Grievance submission on the official website.'
          : 'Disabled new public Online Grievance submissions on the official website.'
      );
      onShowToast(
        nextEnabled
          ? 'Online Grievance option is now ENABLED on the website.'
          : 'Online Grievance option is now DISABLED on the website.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/portal_details');
      onShowToast('Could not update Online Grievance setting. Please try again.');
    } finally {
      setTogglingGrievance(false);
    }
  };

  const counts = useMemo(() => {
    let open = 0;
    let verifying = 0;
    let actionTaken = 0;
    let resolved = 0;
    for (const g of grievances) {
      if (g.status === 'Registered & Forwarded') open += 1;
      else if (g.status === 'Under Verification') verifying += 1;
      else if (g.status === 'Action Taken') actionTaken += 1;
      else if (g.status === 'Resolved' || g.status === 'Closed') resolved += 1;
    }
    return { open, verifying, actionTaken, resolved };
  }, [grievances]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return grievances
      .filter((g) => {
        if (filterStatus !== 'ALL' && g.status !== filterStatus) return false;
        if (!q) return true;
        return `${g.trackingId} ${g.applicantName} ${g.phone} ${g.email} ${g.subDivision} ${g.circle} ${g.category} ${g.subject} ${g.description} ${g.adminRemarks || ''}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
  }, [grievances, filterStatus, searchQuery]);

  const openEditor = (g: GrievanceSubmission) => {
    setEditing(g);
    setDraftStatus(g.status);
    setDraftRemarks(g.adminRemarks || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    const cleanRemarks = draftRemarks.trim().slice(0, 1000);
    const trackingId = editing.trackingId;

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'dpscGrievances', trackingId), {
        status: draftStatus,
        adminRemarks: cleanRemarks,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'dpscGrievanceStatus', trackingId), {
        trackingId,
        status: draftStatus,
        category: (editing.category || '').slice(0, 100),
        subDivision: (editing.subDivision || '').slice(0, 60),
        circle: (editing.circle || '').slice(0, 100),
        adminRemarks: cleanRemarks,
        submittedAt: editing.submittedAt,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      onLogAction?.(
        'status_change',
        `Grievance Action & Reply: ${trackingId}`,
        `${editing.subject} → ${draftStatus}${cleanRemarks ? ` (Reply sent)` : ''}`
      );
      onShowToast(`Saved reply & updated ${trackingId} to ${draftStatus}.`);
      setEditing(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `dpscGrievances/${trackingId}`);
      onShowToast('Could not save grievance reply. Please check your permissions and try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyReply = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) {
      onShowToast('Write a reply first before copying.');
      return;
    }
    try {
      await navigator.clipboard.writeText(trimmed);
      onShowToast('Official reply copied to clipboard.');
    } catch {
      onShowToast('Could not copy automatically. Please select and copy the text.');
    }
  };

  const handleDelete = async (g: GrievanceSubmission) => {
    setDeletingId(g.trackingId);
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'dpscGrievances', g.trackingId));
      batch.delete(doc(db, 'dpscGrievanceStatus', g.trackingId));
      await batch.commit();
      if (editing?.trackingId === g.trackingId) setEditing(null);
      onLogAction?.('delete', `Deleted Grievance: ${g.trackingId}`, g.subject);
      onShowToast(`Deleted grievance ${g.trackingId}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `dpscGrievances/${g.trackingId}`);
    } finally {
      setDeletingId(null);
    }
  };

  const mailtoHref = editing?.email
    ? `mailto:${encodeURIComponent(editing.email)}?subject=${encodeURIComponent(
        `Reply to Grievance ${editing.trackingId}: ${editing.subject}`
      )}&body=${encodeURIComponent(
        `Dear ${editing.applicantName},\n\nTracking ID: ${editing.trackingId}\nStatus: ${draftStatus}\n\nOfficial Reply from DPSC North 24 Parganas:\n${draftRemarks.trim() || '(Your grievance is under review.)'}\n\nRegards,\nOffice of the District Primary School Council\nNorth 24 Parganas`
      )}`
    : '';

  return (
    <div className="space-y-6">
      {/* Enable / Disable Public Grievance Toggle */}
      <div
        className={`rounded-xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          isGrievanceEnabled
            ? 'bg-emerald-50 border-emerald-300'
            : 'bg-red-50 border-red-300'
        }`}
      >
        <div className="space-y-0.5">
          <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
            Public Website Grievance Control
          </p>
          <p
            className={`text-sm font-bold ${
              isGrievanceEnabled ? 'text-emerald-900' : 'text-red-900'
            }`}
          >
            {isGrievanceEnabled
              ? 'Online Grievance Option is ENABLED (open to teachers & citizens)'
              : 'Online Grievance Option is DISABLED (new submissions are closed on the website)'}
          </p>
          <p className="text-xs text-slate-600">
            Applicants who already submitted a grievance can still check their live status and read your official reply using their Tracking ID.
          </p>
        </div>
        <button
          type="button"
          disabled={togglingGrievance}
          onClick={() => void handleToggleGrievance()}
          className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 transition-colors ${
            isGrievanceEnabled
              ? 'bg-red-700 hover:bg-red-800'
              : 'bg-emerald-700 hover:bg-emerald-800'
          }`}
        >
          <Power className="size-3.5" />
          {togglingGrievance
            ? 'Updating…'
            : isGrievanceEnabled
              ? 'Disable Grievance Option'
              : 'Enable Grievance Option'}
        </button>
      </div>

      {/* Overview Header */}
      <div className="bg-white border border-line rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold text-ochre-deep flex items-center gap-2">
            <MessageSquareWarning className="size-5 text-saffron shrink-0" />
            Online Grievance Redressal Desk
          </h2>
          <p className="text-xs text-ink-muted max-w-2xl">
            Review incoming grievances, record action taken, and send an official reply synced live to the applicant&apos;s Tracking ID while keeping personal contact details private.
          </p>
        </div>
        <dl className="flex flex-wrap items-center gap-5 text-xs shrink-0">
          <div>
            <dt className="text-ink-muted">New / Open</dt>
            <dd className="font-mono text-lg font-extrabold text-amber-700 tabular-nums">{counts.open}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Verifying</dt>
            <dd className="font-mono text-lg font-extrabold text-saffron tabular-nums">{counts.verifying}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Action Taken</dt>
            <dd className="font-mono text-lg font-extrabold text-blue-700 tabular-nums">{counts.actionTaken}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Resolved / Closed</dt>
            <dd className="font-mono text-lg font-extrabold text-emerald-700 tabular-nums">{counts.resolved}</dd>
          </div>
        </dl>
      </div>

      {/* Take Action & Reply Panel */}
      {editing && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="bg-amber-50/75 border-2 border-saffron/45 rounded-xl p-5 sm:p-6 space-y-4 shadow-sm"
        >
          <div className="flex items-start justify-between gap-3 border-b border-saffron/20 pb-3">
            <div className="space-y-1 min-w-0">
              <p className="font-mono text-xs font-bold text-saffron">{editing.trackingId}</p>
              <h3 className="font-display text-lg font-bold text-ochre-deep">{editing.subject}</h3>
              <p className="text-xs text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-1">
                <strong className="text-ochre-deep">{editing.applicantName}</strong>
                <span>{editing.designation || 'Teacher / Citizen'}</span>
                <span>
                  {editing.subDivision}
                  {editing.circle ? ` · ${editing.circle}` : ''}
                </span>
                <span>{editing.category}</span>
                <span className="font-mono">{formatDate(editing.submittedAt)}</span>
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                <a
                  href={`tel:${editing.phone}`}
                  className="inline-flex items-center gap-1 font-mono font-semibold text-ochre-deep hover:text-saffron"
                >
                  <Phone className="size-3.5 text-saffron" />
                  {editing.phone}
                </a>
                {editing.email && (
                  <a
                    href={mailtoHref}
                    className="inline-flex items-center gap-1 font-semibold text-ochre-deep hover:text-saffron"
                  >
                    <Mail className="size-3.5 text-saffron" />
                    {editing.email}
                  </a>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="p-1.5 rounded-lg border border-line bg-white text-ink-muted hover:text-ochre-deep cursor-pointer shrink-0"
              aria-label="Cancel update"
            >
              <X className="size-4" />
            </button>
          </div>

          {editing.description && (
            <div className="rounded-lg bg-white border border-amber-200 p-3.5 space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                Submitted Grievance Details
              </p>
              <p className="text-xs sm:text-sm text-ink leading-relaxed whitespace-pre-wrap">
                {editing.description}
              </p>
            </div>
          )}

          {/* Quick Official Reply Templates */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wide text-ochre-deep">
              Quick Official Reply Templates
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REPLY_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => {
                    setDraftStatus(tpl.status);
                    setDraftRemarks(tpl.text);
                  }}
                  className="px-2.5 py-1 rounded-md border border-amber-300 bg-white hover:bg-amber-100 text-[11px] font-semibold text-amber-950 cursor-pointer transition-colors"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-bold text-ochre-deep">Action Status *</label>
              <select
                value={draftStatus}
                onChange={(e) => setDraftStatus(e.target.value as GrievanceStatus)}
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
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-ochre-deep">
                  Official Reply / Action Taken (visible via Tracking ID)
                </label>
                <span className="text-[11px] font-mono text-ink-muted">
                  {draftRemarks.length}/1000
                </span>
              </div>
              <textarea
                rows={4}
                maxLength={1000}
                value={draftRemarks}
                onChange={(e) => setDraftRemarks(e.target.value)}
                placeholder="Write the action taken and official reply to the applicant..."
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm focus:outline-none focus:border-saffron resize-y"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyReply(draftRemarks)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-white hover:border-saffron text-xs font-semibold text-ochre-deep cursor-pointer"
              >
                <Copy className="size-3.5" />
                Copy Reply
              </button>
              {editing.email && (
                <a
                  href={mailtoHref}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-xs font-semibold text-amber-950"
                >
                  <Mail className="size-3.5" />
                  Email Reply to Applicant
                </a>
              )}
              <button
                type="button"
                onClick={() =>
                  downloadGrievanceSlip({
                    ...editing,
                    status: draftStatus,
                    adminRemarks: draftRemarks.trim(),
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-white hover:border-saffron text-xs font-semibold text-ochre-deep cursor-pointer"
              >
                <Download className="size-3.5" />
                Download Record
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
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
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-saffron hover:bg-saffron-hover text-white text-xs font-extrabold disabled:opacity-60 cursor-pointer"
              >
                <Save className="size-3.5" />
                {saving ? 'Saving Reply…' : 'Save Reply & Update Status'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Grievances Queue */}
      <div className="bg-white border border-line rounded-xl overflow-hidden">
        <div className="p-4 border-b border-line bg-surface/50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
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
                {st === 'ALL' ? `All (${grievances.length})` : st}
              </button>
            ))}
          </div>
          <div className="relative w-full lg:w-64">
            <Search className="size-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Tracking ID, subject, name…"
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-line bg-white text-xs focus:outline-none focus:border-saffron"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-1.5 text-sm text-ink-muted">
            <MessageSquareWarning className="size-7 text-saffron/50 mx-auto" />
            <p className="font-semibold text-ochre-deep">No grievances found.</p>
            <p className="text-xs">
              Grievances submitted via the public Online Grievance Redressal Desk appear here in real time.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {filtered.map((g) => (
              <article
                key={g.trackingId}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                    <span className="font-mono font-bold text-saffron">{g.trackingId}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-bold ${
                        g.status === 'Resolved'
                          ? 'text-emerald-700'
                          : g.status === 'Action Taken'
                            ? 'text-blue-700'
                            : g.status === 'Closed'
                              ? 'text-slate-600'
                              : g.status === 'Under Verification'
                                ? 'text-ochre-deep'
                                : 'text-amber-700'
                      }`}
                    >
                      {g.status}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-ink-muted">{g.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-ink-muted tabular-nums">
                      {formatDate(g.submittedAt)}
                    </span>
                  </div>

                  <h4 className="font-display text-base font-bold text-ochre-deep leading-snug">
                    {g.subject}
                  </h4>

                  <p className="text-xs text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-1">
                    <strong className="text-ochre-deep">{g.applicantName}</strong>
                    <a
                      href={`tel:${g.phone}`}
                      className="inline-flex items-center gap-1 font-mono text-ochre-deep hover:text-saffron"
                    >
                      <Phone className="size-3 text-saffron" />
                      {g.phone}
                    </a>
                    {g.email && (
                      <a
                        href={`mailto:${encodeURIComponent(g.email)}?subject=${encodeURIComponent(
                          `Regarding Grievance ${g.trackingId}`
                        )}`}
                        className="inline-flex items-center gap-1 hover:text-saffron"
                      >
                        <Mail className="size-3 text-saffron" />
                        {g.email}
                      </a>
                    )}
                    <span>
                      {g.subDivision}
                      {g.circle ? ` · ${g.circle}` : ''}
                    </span>
                  </p>

                  {g.description && (
                    <p className="text-xs text-ink-muted leading-relaxed max-w-3xl whitespace-pre-wrap">
                      {g.description}
                    </p>
                  )}

                  {g.adminRemarks && (
                    <div className="mt-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-950 flex items-start gap-1.5">
                      <CheckCircle2 className="size-3.5 text-emerald-700 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <p className="font-bold text-[10px] uppercase tracking-wide text-emerald-800">
                          Official Reply / Action Taken
                        </p>
                        <p className="whitespace-pre-wrap leading-relaxed">{g.adminRemarks}</p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditor(g)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-saffron text-white hover:bg-saffron-hover text-xs font-bold cursor-pointer"
                  >
                    <Reply className="size-3.5" />
                    Take Action &amp; Reply
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadGrievanceSlip(g)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep hover:border-saffron cursor-pointer"
                    title="Download grievance action record"
                  >
                    <Download className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === g.trackingId}
                    onClick={() => void handleDelete(g)}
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
