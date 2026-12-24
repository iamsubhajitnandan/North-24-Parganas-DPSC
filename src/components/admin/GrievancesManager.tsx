import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Mail,
  MessageSquareWarning,
  Phone,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError } from '../../lib/firebase';
import { OperationType, type ActivityLogActionType } from '../../types/sports';
import type { GrievanceSubmission } from '../../data/dpscPortalData';

type GrievanceStatus = GrievanceSubmission['status'];
const STATUS_OPTIONS: GrievanceStatus[] = [
  'Registered & Forwarded',
  'Under Verification',
  'Resolved',
];

function formatDate(iso?: string): string {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

interface GrievancesManagerProps {
  grievances: GrievanceSubmission[];
  onShowToast: (msg: string) => void;
  onLogAction?: (actionType: ActivityLogActionType, title: string, details: string) => void;
}

export function GrievancesManager({
  grievances,
  onShowToast,
  onLogAction,
}: GrievancesManagerProps) {
  const [filterStatus, setFilterStatus] = useState<'ALL' | GrievanceStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [editing, setEditing] = useState<GrievanceSubmission | null>(null);
  const [draftStatus, setDraftStatus] = useState<GrievanceStatus>('Registered & Forwarded');
  const [draftRemarks, setDraftRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const counts = useMemo(() => {
    let open = 0;
    let verifying = 0;
    let resolved = 0;
    for (const g of grievances) {
      if (g.status === 'Registered & Forwarded') open += 1;
      else if (g.status === 'Under Verification') verifying += 1;
      else if (g.status === 'Resolved') resolved += 1;
    }
    return { open, verifying, resolved };
  }, [grievances]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return grievances
      .filter((g) => {
        if (filterStatus !== 'ALL' && g.status !== filterStatus) return false;
        if (!q) return true;
        return `${g.trackingId} ${g.applicantName} ${g.phone} ${g.subDivision} ${g.circle} ${g.category} ${g.subject}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
  }, [grievances, filterStatus, searchQuery]);

  const openEditor = (g: GrievanceSubmission) => {
    setEditing(g);
    setDraftStatus(g.status);
    setDraftRemarks(g.adminRemarks || '');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    const cleanRemarks = draftRemarks.trim().slice(0, 500);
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
        `Grievance Updated: ${trackingId}`,
        `${editing.subject} → ${draftStatus}`
      );
      onShowToast(`Grievance ${trackingId} updated to ${draftStatus}.`);
      setEditing(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `dpscGrievances/${trackingId}`);
    } finally {
      setSaving(false);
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

  return (
    <div className="space-y-6">
      <div className="bg-white border border-line rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold text-ochre-deep flex items-center gap-2">
            <MessageSquareWarning className="size-5 text-saffron shrink-0" />
            Online Grievance Redressal Desk
          </h2>
          <p className="text-xs text-ink-muted max-w-2xl">
            Manage complaints and service grievances submitted from the public portal. Status changes and action notes sync live for Tracking ID verification while keeping personal contact details private.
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
            <dt className="text-ink-muted">Resolved</dt>
            <dd className="font-mono text-lg font-extrabold text-emerald-700 tabular-nums">{counts.resolved}</dd>
          </div>
        </dl>
      </div>

      {editing && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="bg-amber-50/70 border-2 border-saffron/40 rounded-xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-start justify-between gap-3 border-b border-saffron/20 pb-3">
            <div>
              <p className="font-mono text-xs font-bold text-saffron">{editing.trackingId}</p>
              <h3 className="font-display text-lg font-bold text-ochre-deep">{editing.subject}</h3>
              <p className="text-xs text-ink-muted mt-0.5">
                {editing.applicantName} · {editing.subDivision}
                {editing.circle ? ` · ${editing.circle}` : ''} · {editing.category}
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
              <label className="block text-xs font-bold text-ochre-deep">
                Action Taken / Remarks (visible via Tracking ID)
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={draftRemarks}
                onChange={(e) => setDraftRemarks(e.target.value)}
                placeholder="e.g. Forwarded to Accounts Cell; memo issued for arrear bill verification."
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
                {st === 'ALL' ? `All (${grievances.length})` : st}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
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
                    <span className="inline-flex items-center gap-1 font-mono text-ochre-deep">
                      <Phone className="size-3 text-saffron" />
                      {g.phone}
                    </span>
                    {g.email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="size-3 text-saffron" />
                        {g.email}
                      </span>
                    )}
                    <span>
                      {g.subDivision}
                      {g.circle ? ` · ${g.circle}` : ''}
                    </span>
                  </p>

                  {g.description && (
                    <p className="text-xs text-ink-muted leading-relaxed max-w-3xl">{g.description}</p>
                  )}

                  {g.adminRemarks && (
                    <p className="mt-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-950 flex items-start gap-1.5">
                      <CheckCircle2 className="size-3.5 text-emerald-700 shrink-0 mt-0.5" />
                      <span>{g.adminRemarks}</span>
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditor(g)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-saffron text-white hover:bg-saffron-hover text-xs font-bold cursor-pointer"
                  >
                    Update Status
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
