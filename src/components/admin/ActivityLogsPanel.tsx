import { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  Hash,
  Loader2,
  Megaphone,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-react';
import { canRevertActivityLog } from '../../lib/activityLogger';
import { downloadCsv } from '../../lib/emailHelper';
import type {
  ActivityLogActionType,
  ActivityLogActorRole,
  ActivityLogRecord,
} from '../../types/sports';

const ROLE_META: Record<
  ActivityLogActorRole,
  { label: string; badgeClass: string }
> = {
  coordinator: {
    label: 'Circle Convenor',
    badgeClass: 'bg-amber-100 text-amber-950 border border-amber-300',
  },
  si: {
    label: 'DPSC Official',
    badgeClass: 'bg-ochre-deep text-gold border border-ochre-deep',
  },
  admin: {
    label: 'District Admin',
    badgeClass: 'bg-emerald-100 text-emerald-950 border border-emerald-300',
  },
  staff: {
    label: 'Ground Staff',
    badgeClass: 'bg-sky-100 text-sky-950 border border-sky-300',
  },
};

const ACTION_META: Record<
  ActivityLogActionType,
  { label: string; pillClass: string; Icon: typeof Activity }
> = {
  submission: {
    label: 'Data Submission',
    pillClass: 'bg-saffron-soft text-saffron border border-saffron/30',
    Icon: ClipboardList,
  },
  edit: {
    label: 'Record Edit',
    pillClass: 'bg-blue-50 text-blue-900 border border-blue-200',
    Icon: Edit3,
  },
  status_change: {
    label: 'Status Update',
    pillClass: 'bg-emerald-50 text-emerald-900 border border-emerald-200',
    Icon: CheckCircle2,
  },
  certificate_generated: {
    label: 'Certificate Generated',
    pillClass: 'bg-purple-50 text-purple-900 border border-purple-200',
    Icon: Award,
  },
  result_saved: {
    label: 'Result Recorded',
    pillClass: 'bg-amber-50 text-amber-900 border border-amber-200',
    Icon: Trophy,
  },
  chest_assigned: {
    label: 'Chest Numbers',
    pillClass: 'bg-indigo-50 text-indigo-900 border border-indigo-200',
    Icon: Hash,
  },
  convenor_updated: {
    label: 'Convenor Updated',
    pillClass: 'bg-teal-50 text-teal-900 border border-teal-200',
    Icon: Users,
  },
  notice_updated: {
    label: 'Live Notice',
    pillClass: 'bg-orange-50 text-orange-900 border border-orange-200',
    Icon: Megaphone,
  },
  config_updated: {
    label: 'Settings / Committee',
    pillClass: 'bg-slate-100 text-slate-900 border border-slate-300',
    Icon: Settings,
  },
  delete: {
    label: 'Record Deleted',
    pillClass: 'bg-red-50 text-red-900 border border-red-200',
    Icon: Trash2,
  },
};

function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof ts === 'object') {
    const obj = ts as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof obj.toMillis === 'function') {
      return obj.toMillis();
    }
    if (typeof obj.seconds === 'number') {
      return obj.seconds * 1000 + Math.floor((obj.nanoseconds ?? 0) / 1_000_000);
    }
  }
  return 0;
}

function formatFullTimestamp(ts: unknown): string {
  const ms = getTimestampMillis(ts);
  if (!ms) return 'Just now';
  return new Date(ms).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function formatRelativeTime(ts: unknown): string {
  const ms = getTimestampMillis(ts);
  if (!ms) return 'Live';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return `${Math.floor(diffDay / 30)}mo ago`;
}

export function ActivityLogsPanel({
  logs,
  loading,
  isAdmin = false,
  revertingLogId = null,
  onRevertLog,
  onRecoverDeletedRef,
}: {
  logs: ActivityLogRecord[];
  loading: boolean;
  isAdmin?: boolean;
  revertingLogId?: string | null;
  onRevertLog?: (log: ActivityLogRecord) => Promise<void>;
  onRecoverDeletedRef?: (refCode: string) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | ActivityLogActorRole>('ALL');
  const [actionFilter, setActionFilter] = useState<'ALL' | ActivityLogActionType>('ALL');
  const [visibleLimit, setVisibleLimit] = useState(50);
  const [confirmingLogId, setConfirmingLogId] = useState<string | null>(null);
  const [recoverRefInput, setRecoverRefInput] = useState('');
  const [recoveringRef, setRecoveringRef] = useState(false);

  const sortedLogs = useMemo(() => {
    return [...logs].sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
  }, [logs]);

  const counts = useMemo(() => {
    let coordinator = 0;
    let si = 0;
    let submissions = 0;
    let edits = 0;
    let certificates = 0;

    for (const log of sortedLogs) {
      if (log.actorRole === 'coordinator') coordinator += 1;
      if (log.actorRole === 'si') si += 1;
      if (log.actionType === 'submission') submissions += 1;
      if (
        log.actionType === 'edit' ||
        log.actionType === 'status_change' ||
        log.actionType === 'convenor_updated' ||
        log.actionType === 'config_updated'
      ) {
        edits += 1;
      }
      if (log.actionType === 'certificate_generated') certificates += 1;
    }

    return { coordinator, si, submissions, edits, certificates };
  }, [sortedLogs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedLogs.filter((log) => {
      if (roleFilter !== 'ALL' && log.actorRole !== roleFilter) return false;
      if (actionFilter !== 'ALL' && log.actionType !== actionFilter) return false;
      if (q) {
        const hay = `${log.title} ${log.details} ${log.actorName} ${log.panchayatName || ''} ${log.refCode || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sortedLogs, roleFilter, actionFilter, search]);

  const visibleLogs = filteredLogs.slice(0, visibleLimit);

  const handleExportCsv = () => {
    downloadCsv(
      'N24P-DPSC-2026-Activity-Logs.csv',
      ['Timestamp', 'Actor Role', 'Actor Name', 'Action Type', 'Title', 'Details', 'Circle', 'Ref / Cert Code', 'Revert Status'],
      filteredLogs.map((l) => [
        formatFullTimestamp(l.createdAt),
        ROLE_META[l.actorRole]?.label || l.actorRole,
        l.actorName,
        ACTION_META[l.actionType]?.label || l.actionType,
        l.title,
        l.details,
        l.panchayatName || '',
        l.refCode || '',
        l.reverted ? `Reverted by ${l.revertedBy || 'Admin'}` : 'Active',
      ])
    );
  };

  const handleRunRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onRecoverDeletedRef) return;
    const clean = recoverRefInput.trim().toUpperCase();
    if (!clean) return;
    setRecoveringRef(true);
    try {
      await onRecoverDeletedRef(clean);
    } finally {
      setRecoveringRef(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-line rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-saffron uppercase tracking-wide">
            <Activity className="size-4" />
            Audit Trail &amp; Admin-Only Undo / Revert Manager
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-ochre-deep">
            Activity Logs (Circle Convenors, DPSC Officials &amp; District Admin)
          </h2>
          <p className="text-xs text-ink-muted max-w-3xl leading-relaxed">
            Automatically records timestamped entries with rollback snapshots for submissions, edits, deletions, status approvals, chest number allotments, results, notices, and settings. <strong>Only District Admin</strong> can undo/revert logged actions.
          </p>
        </div>
        <button
          type="button"
          disabled={filteredLogs.length === 0}
          onClick={handleExportCsv}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="size-3.5 text-gold" />
          Export Logs CSV ({filteredLogs.length})
        </button>
      </div>

      {/* Admin-Only Recovery Utility for Deleted Reference Codes */}
      {isAdmin && onRecoverDeletedRef && (
        <form
          onSubmit={(e) => void handleRunRecovery(e)}
          className="bg-amber-50/70 border border-amber-300 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
        >
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
              <RotateCcw className="size-3.5 text-saffron shrink-0" />
              Admin Deleted Submission Recovery (Scan Surviving Roster / Tracking / Attendance Traces)
            </p>
            <p className="text-[11px] text-amber-900 leading-snug">
              If a submission (e.g. <span className="font-mono font-semibold">N24P-BRSE-2026-8184BY</span>) was deleted before snapshot logging was enabled, enter its Ref Code to scan Field Roster, Tracking, and Attendance records for automatic restoration.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="text"
              value={recoverRefInput}
              onChange={(e) => setRecoverRefInput(e.target.value)}
              placeholder="e.g. N24P-BRSE-2026-8184BY"
              className="w-56 px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs font-mono uppercase placeholder:normal-case focus:outline-none focus:border-saffron"
            />
            <button
              type="submit"
              disabled={recoveringRef || !recoverRefInput.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {recoveringRef ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5 text-gold" />}
              {recoveringRef ? 'Scanning...' : 'Scan & Recover'}
            </button>
          </div>
        </form>
      )}

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => {
            setRoleFilter('ALL');
            setActionFilter('ALL');
          }}
          className="bg-white border border-line rounded-xl p-4 text-left hover:border-saffron/60 transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wide">Total Logged Events</p>
          <p className="font-mono text-2xl font-extrabold text-ochre-deep mt-1 tabular-nums">{sortedLogs.length}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setRoleFilter('coordinator');
            setActionFilter('ALL');
          }}
          className="bg-white border border-line rounded-xl p-4 text-left hover:border-saffron/60 transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold text-amber-900 uppercase tracking-wide flex items-center gap-1">
            <UserCheck className="size-3.5 text-saffron" />
            Coordinator Actions
          </p>
          <p className="font-mono text-2xl font-extrabold text-saffron mt-1 tabular-nums">{counts.coordinator}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setRoleFilter('si');
            setActionFilter('ALL');
          }}
          className="bg-white border border-line rounded-xl p-4 text-left hover:border-saffron/60 transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold text-ochre-deep uppercase tracking-wide flex items-center gap-1">
            <ShieldCheck className="size-3.5 text-ochre-deep" />
            DPSC Official Actions
          </p>
          <p className="font-mono text-2xl font-extrabold text-ochre-deep mt-1 tabular-nums">{counts.si}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setRoleFilter('ALL');
            setActionFilter('edit');
          }}
          className="bg-white border border-line rounded-xl p-4 text-left hover:border-saffron/60 transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold text-blue-900 uppercase tracking-wide flex items-center gap-1">
            <Edit3 className="size-3.5 text-blue-700" />
            Edits &amp; Status Updates
          </p>
          <p className="font-mono text-2xl font-extrabold text-blue-900 mt-1 tabular-nums">{counts.edits}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setRoleFilter('ALL');
            setActionFilter('certificate_generated');
          }}
          className="col-span-2 lg:col-span-1 bg-white border border-line rounded-xl p-4 text-left hover:border-saffron/60 transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold text-purple-900 uppercase tracking-wide flex items-center gap-1">
            <Award className="size-3.5 text-purple-700" />
            Certificates Generated
          </p>
          <p className="font-mono text-2xl font-extrabold text-purple-900 mt-1 tabular-nums">{counts.certificates}</p>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-line rounded-xl p-4 flex flex-col md:flex-row flex-wrap items-stretch md:items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="size-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setVisibleLimit(50);
            }}
            placeholder="Search by actor, school, Circle, ref code, or certificate no..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-line bg-surface/50 text-sm text-ink focus:outline-none focus:border-saffron"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value as 'ALL' | ActivityLogActorRole);
            setVisibleLimit(50);
          }}
          className="px-3 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep"
        >
          <option value="ALL">All Actors ({sortedLogs.length})</option>
          <option value="coordinator">Circle Convenors ({counts.coordinator})</option>
          <option value="si">DPSC Officials ({counts.si})</option>
          <option value="admin">District Admin ({sortedLogs.filter((l) => l.actorRole === 'admin').length})</option>
          <option value="staff">Ground Staff ({sortedLogs.filter((l) => l.actorRole === 'staff').length})</option>
        </select>
        <select
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value as 'ALL' | ActivityLogActionType);
            setVisibleLimit(50);
          }}
          className="px-3 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep"
        >
          <option value="ALL">All Action Types</option>
          <option value="submission">Data Submissions</option>
          <option value="edit">Record Edits</option>
          <option value="status_change">Approval Status Updates</option>
          <option value="certificate_generated">Certificate Generations</option>
          <option value="result_saved">Event Results Saved</option>
          <option value="chest_assigned">Chest Numbers Assigned</option>
          <option value="convenor_updated">Convenor Directory Updates</option>
          <option value="notice_updated">Live Notices Updated</option>
          <option value="config_updated">Settings &amp; Committee Updates</option>
          <option value="delete">Deletions</option>
        </select>
        {(search || roleFilter !== 'ALL' || actionFilter !== 'ALL') && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setRoleFilter('ALL');
              setActionFilter('ALL');
            }}
            className="px-3 py-2 rounded-lg border border-line bg-surface text-xs font-semibold text-saffron hover:bg-saffron-soft cursor-pointer"
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* Activity Feed Table */}
      <div className="bg-white border border-line rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-14 text-center text-sm text-ink-muted">Loading activity logs...</div>
        ) : filteredLogs.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-1.5">
            <Activity className="size-8 text-ink-muted/40 mx-auto" />
            <p className="text-sm font-semibold text-ochre-deep">
              {sortedLogs.length === 0 ? 'No activity logs recorded yet' : 'No logs match your current filters'}
            </p>
            <p className="text-xs text-ink-muted max-w-md mx-auto">
              {sortedLogs.length === 0
                ? 'New convenor participant submissions, SI/Admin edits, status approvals, result updates, and certificate PDF downloads will appear here automatically with timestamps.'
                : 'Try clearing the search query or switching the role/action filter.'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-surface border-b border-line text-ochre-deep">
                    <th className="py-3 px-4 whitespace-nowrap">Date &amp; Time</th>
                    <th className="py-3 px-4 whitespace-nowrap">Performed By</th>
                    <th className="py-3 px-4 whitespace-nowrap">Action</th>
                    <th className="py-3 px-4">Activity Details</th>
                    <th className="py-3 px-4 whitespace-nowrap">Circle / Ref Code</th>
                    {isAdmin && <th className="py-3 px-4 whitespace-nowrap text-right">Undo / Revert</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {visibleLogs.map((log) => {
                    const roleMeta = ROLE_META[log.actorRole] ?? ROLE_META.admin;
                    const actionMeta = ACTION_META[log.actionType] ?? ACTION_META.edit;
                    const ActionIcon = actionMeta.Icon;
                    const revertible = canRevertActivityLog(log);
                    const legacyDeleteRef =
                      !log.reverted && !revertible && log.actionType === 'delete' && Boolean(log.refCode);
                    const isBusyHere = revertingLogId === log.id;
                    const isConfirming = confirmingLogId === log.id;

                    return (
                      <tr
                        key={log.id}
                        className={`align-top ${log.reverted ? 'bg-slate-50/70 opacity-85' : 'hover:bg-saffron-soft/25'}`}
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="font-mono text-[11px] font-semibold text-ink tabular-nums">
                            {formatFullTimestamp(log.createdAt)}
                          </p>
                          <p className="text-[10px] text-ink-muted mt-0.5">
                            {formatRelativeTime(log.createdAt)}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${roleMeta.badgeClass}`}
                          >
                            {roleMeta.label}
                          </span>
                          <p className="text-xs font-semibold text-ink mt-1 max-w-[220px] break-words">
                            {log.actorName}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${actionMeta.pillClass}`}
                          >
                            <ActionIcon className="size-3 shrink-0" />
                            {actionMeta.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 max-w-md">
                          <p className={`font-bold text-xs leading-snug ${log.reverted ? 'line-through text-ink-muted' : 'text-ochre-deep'}`}>
                            {log.title}
                          </p>
                          {log.details && (
                            <p className="text-xs text-ink-muted mt-0.5 leading-relaxed break-words">
                              {log.details}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {log.refCode && (
                            <p className="font-mono text-[11px] font-bold text-saffron">{log.refCode}</p>
                          )}
                          {log.panchayatName && (
                            <p className="text-[11px] font-medium text-ink-muted mt-0.5">{log.panchayatName}</p>
                          )}
                          {!log.refCode && !log.panchayatName && (
                            <span className="text-ink-muted">—</span>
                          )}
                        </td>
                        {isAdmin && (
                          <td className="py-3 px-4 whitespace-nowrap text-right">
                            {log.reverted ? (
                              <div className="inline-flex flex-col items-end gap-0.5">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold uppercase">
                                  <CheckCircle2 className="size-3" />
                                  Reverted
                                </span>
                                {log.revertedBy && (
                                  <span className="text-[10px] text-ink-muted max-w-[160px] truncate" title={log.revertedBy}>
                                    by {log.revertedBy}
                                  </span>
                                )}
                                {log.revertedAt ? (
                                  <span className="font-mono text-[10px] text-ink-muted">
                                    {formatRelativeTime(log.revertedAt)}
                                  </span>
                                ) : null}
                              </div>
                            ) : revertible && onRevertLog ? (
                              isConfirming ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={Boolean(revertingLogId)}
                                    onClick={async () => {
                                      await onRevertLog(log);
                                      setConfirmingLogId(null);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-700 text-white text-[11px] font-bold hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                                  >
                                    {isBusyHere ? (
                                      <Loader2 className="size-3 animate-spin" />
                                    ) : (
                                      <RotateCcw className="size-3" />
                                    )}
                                    {isBusyHere ? 'Reverting...' : 'Confirm Undo'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusyHere}
                                    onClick={() => setConfirmingLogId(null)}
                                    className="px-2 py-1.5 rounded-lg border border-line bg-white text-[11px] font-semibold text-ink hover:bg-surface cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={Boolean(revertingLogId)}
                                  onClick={() => setConfirmingLogId(log.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-saffron/40 bg-saffron-soft text-ochre-deep text-[11px] font-bold hover:bg-saffron hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                  <RotateCcw className="size-3" />
                                  Undo / Revert
                                </button>
                              )
                            ) : legacyDeleteRef && onRecoverDeletedRef ? (
                              <button
                                type="button"
                                disabled={recoveringRef || Boolean(revertingLogId)}
                                onClick={async () => {
                                  if (!log.refCode) return;
                                  setRecoveringRef(true);
                                  try {
                                    await onRecoverDeletedRef(log.refCode);
                                  } finally {
                                    setRecoveringRef(false);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-950 text-[11px] font-bold hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                              >
                                <RotateCcw className="size-3" />
                                Scan Recovery
                              </button>
                            ) : (
                              <span className="text-[11px] text-ink-muted">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filteredLogs.length > visibleLimit && (
              <div className="p-4 border-t border-line bg-surface/50 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + 50)}
                  className="px-4 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep hover:border-saffron cursor-pointer"
                >
                  Load More Logs ({filteredLogs.length - visibleLimit} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
