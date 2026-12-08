import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FileSpreadsheet,
  Hash,
  Printer,
  RefreshCw,
  Search,
  Send,
} from 'lucide-react';
import { collection, doc, onSnapshot, query } from 'firebase/firestore';
import {
  formatDobSlash,
  formatTimestamp,
  getOfficialPanchayatName,
  resolveTrackingTimeline,
  sanitizeDocId,
  statusLabel,
} from '../data/defaults';
import { useFirebase } from '../context/FirebaseContext';
import { db, handleFirestoreError } from '../lib/firebase';
import { downloadCsv } from '../lib/emailHelper';
import { generateSchoolCandidatesPdf } from '../lib/pdfExport';
import {
  OperationType,
  type AppRoute,
  type SchoolRegistration,
  type StatusMovementEntry,
  type StatusMovementStage,
  type TrackingProjection,
} from '../types/sports';

const RECENT_REFS_KEY = 'n24p_sports_2026_recent_refs';

function stageMeta(stage: StatusMovementStage): {
  label: string;
  badgeClass: string;
  dotClass: string;
  icon: typeof Clock;
} {
  switch (stage) {
    case 'approved':
      return {
        label: 'Approved',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        dotClass: 'bg-emerald-600 text-white border-emerald-600',
        icon: CheckCircle2,
      };
    case 'under_review':
      return {
        label: 'Under Review',
        badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
        dotClass: 'bg-amber-500 text-white border-amber-500',
        icon: FileCheck2,
      };
    case 'action_required':
      return {
        label: 'Action Required',
        badgeClass: 'bg-red-50 text-red-800 border-red-200',
        dotClass: 'bg-red-600 text-white border-red-600',
        icon: AlertTriangle,
      };
    case 'chest_assigned':
      return {
        label: 'Chest Nos. Allotted',
        badgeClass: 'bg-saffron-soft text-ochre-deep border-saffron/30',
        dotClass: 'bg-saffron text-white border-saffron',
        icon: Hash,
      };
    case 'updated':
      return {
        label: 'Record Updated',
        badgeClass: 'bg-surface text-ochre-deep border-line',
        dotClass: 'bg-ochre-deep text-white border-ochre-deep',
        icon: RefreshCw,
      };
    default:
      return {
        label: 'Submitted',
        badgeClass: 'bg-saffron-soft text-ochre-deep border-saffron/30',
        dotClass: 'bg-saffron text-white border-saffron',
        icon: Send,
      };
  }
}

function buildMilestoneSummary(record: TrackingProjection, timeline: StatusMovementEntry[]) {
  const firstAt = (stage: StatusMovementStage) => timeline.find((t) => t.stage === stage)?.at;
  const lastAt = (stage: StatusMovementStage) => [...timeline].reverse().find((t) => t.stage === stage)?.at;

  const submittedAt = firstAt('submitted') || timeline[0]?.at;
  const reviewAt = lastAt('under_review');
  const approvedAt = lastAt('approved');
  const actionAt = lastAt('action_required');
  const chestAt = lastAt('chest_assigned');

  const isActionRequired = record.status === 'action_required';
  const isApproved = record.status === 'approved';
  const isUnderReview = record.status === 'under_review';

  return [
    {
      key: 'submitted',
      label: '01. Submitted',
      sublabel: submittedAt ? formatTimestamp(submittedAt) : 'Recorded',
      state: 'done' as const,
    },
    {
      key: 'review',
      label: '02. Scrutiny & Review',
      sublabel: reviewAt
        ? formatTimestamp(reviewAt)
        : isApproved || isActionRequired
          ? 'Reviewed by Admin'
          : 'Awaiting Desk Review',
      state: (isUnderReview ? 'active' : isApproved || isActionRequired || Boolean(reviewAt) ? 'done' : 'pending') as
        | 'done'
        | 'active'
        | 'pending'
        | 'alert',
    },
    {
      key: 'decision',
      label: isActionRequired ? '03. Action Required' : '03. District Approval',
      sublabel: isActionRequired
        ? actionAt
          ? formatTimestamp(actionAt)
          : 'Check Remarks'
        : approvedAt
          ? formatTimestamp(approvedAt)
          : isApproved
            ? 'Approved'
            : 'Pending Approval',
      state: (isActionRequired ? 'alert' : isApproved ? 'done' : 'pending') as
        | 'done'
        | 'active'
        | 'pending'
        | 'alert',
    },
    {
      key: 'chest',
      label: '04. Chest Nos. Issued',
      sublabel: record.chestNumbersAssigned
        ? chestAt
          ? formatTimestamp(chestAt)
          : 'Allotted & Ready'
        : 'Pending Allocation',
      state: (record.chestNumbersAssigned ? 'done' : 'pending') as 'done' | 'active' | 'pending' | 'alert',
    },
  ];
}

export function TrackPage({
  initialRefCode,
  onNavigate,
}: {
  initialRefCode?: string;
  onNavigate: (route: AppRoute, refCode?: string) => void;
}) {
  const { user, authReady, isAdmin, portalConfig } = useFirebase();
  const [refInput, setRefInput] = useState(initialRefCode || '');
  const [activeRefCode, setActiveRefCode] = useState<string>(
    initialRefCode?.trim() ? sanitizeDocId(initialRefCode.trim().toUpperCase()) : ''
  );
  const [loading, setLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [record, setRecord] = useState<TrackingProjection | null>(null);
  const [recentRefs, setRecentRefs] = useState<Array<{ refCode: string; schoolName: string; panchayatName: string }>>([]);
  const [adminSubmissions, setAdminSubmissions] = useState<SchoolRegistration[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_REFS_KEY);
      if (raw) setRecentRefs(JSON.parse(raw));
    } catch {
      setRecentRefs([]);
    }
  }, []);

  const triggerLookup = (codeToSearch: string) => {
    const clean = sanitizeDocId(codeToSearch.trim().toUpperCase());
    if (!clean) {
      setActiveRefCode('');
      setRecord(null);
      setLookupError('Enter a valid Reference Number (e.g. N24P-BRSE-2026-4821AB).');
      return;
    }
    setLookupError(null);
    setActiveRefCode(clean);
  };

  useEffect(() => {
    if (initialRefCode && initialRefCode.trim()) {
      const clean = sanitizeDocId(initialRefCode.trim().toUpperCase());
      setRefInput(clean);
      setActiveRefCode(clean);
    }
  }, [initialRefCode]);

  // Real-time single-document listener so time-wise reference movement streams live
  useEffect(() => {
    if (!activeRefCode) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLookupError(null);
    const unsub = onSnapshot(
      doc(db, 'tracking', activeRefCode),
      (snap) => {
        if (!snap.exists()) {
          setRecord(null);
          setLookupError(
            `No submission record found for reference code "${activeRefCode}". Double-check the reference number shown on your confirmation slip.`
          );
        } else {
          setRecord(snap.data() as TrackingProjection);
          setLookupError(null);
        }
        setLoading(false);
      },
      (err) => {
        setLookupError(err instanceof Error ? err.message : 'Unable to fetch registration status.');
        setLoading(false);
        handleFirestoreError(err, OperationType.GET, `tracking/${activeRefCode}`);
      }
    );
    return () => unsub();
  }, [activeRefCode]);

  useEffect(() => {
    if (!authReady || !user || !isAdmin) {
      setAdminSubmissions([]);
      return;
    }
    const q = query(collection(db, 'registrations'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setAdminSubmissions(
          snap.docs
            .map((d) => {
              const raw = d.data() as Omit<SchoolRegistration, 'id'>;
              return {
                id: d.id,
                ...raw,
                panchayatName: getOfficialPanchayatName(raw.panchayatId, raw.panchayatName),
              };
            })
            .sort((a, b) => a.panchayatName.localeCompare(b.panchayatName) || a.schoolName.localeCompare(b.schoolName))
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'registrations');
      }
    );
    return () => unsub();
  }, [authReady, user, isAdmin]);

  const timeline = useMemo(() => (record ? resolveTrackingTimeline(record) : []), [record]);
  const milestones = useMemo(() => (record ? buildMilestoneSummary(record, timeline) : []), [record, timeline]);

  const handleDownloadCsv = () => {
    if (!record) return;
    downloadCsv(
      `North-24-Parganas-42nd-Sports-2026-${record.refCode}.csv`,
      [
        'Chest No.',
        'Participant Name',
        'School Name',
        "Father's Name",
        'Class',
        'DOB',
        'Banglarshiksha ID',
        'Group',
        'Gender',
        'Events',
      ],
      record.students.map((s) => [
        s.chestNumber || 'Pending',
        s.fullName,
        s.schoolName || record.schoolName,
        s.fatherName || '',
        s.className,
        formatDobSlash(s.dob),
        s.penId,
        `Group ${s.groupCode}`,
        s.gender,
        s.eventIds.map((id) => portalConfig.events.find((e) => e.id === id)?.name || id).join('; '),
      ])
    );
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 py-10 space-y-8">
      <div className="space-y-1.5 pb-6 border-b border-line no-print">
        <p className="text-xs font-semibold text-saffron">{portalConfig.circleName}</p>
        <h1 className="font-display text-3xl font-extrabold text-ochre-deep">
          Track Submission Status &amp; Chest Numbers
        </h1>
        <p className="text-sm text-ink-muted">
          রেফারেন্স নম্বর দিয়ে অনুমোদনের সময়ভিত্তিক গতিবিধি ও ছাত্রছাত্রীদের চেস্ট নম্বর জানুন
        </p>
      </div>

      {/* Search Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          triggerLookup(refInput);
        }}
        className="bg-white border border-line rounded-xl p-6 space-y-3 no-print"
      >
        <label className="block text-sm font-semibold text-ochre-deep">
          Enter Registration Reference Number
        </label>
        <p className="text-xs text-ink-muted">
          Provided on your confirmation slip after submitting your Circle participant list (e.g. N24P-BRSE-2026-4821AB).
        </p>
        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          <div className="relative flex-1">
            <Search className="size-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={refInput}
              onChange={(e) => setRefInput(e.target.value)}
              placeholder="N24P-BRSE-2026-XXXX"
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-line bg-white text-sm font-mono uppercase focus:outline-none focus:border-saffron"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-2.5 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? 'Searching...' : 'Search Status'}
          </button>
        </div>
        {lookupError && <p className="text-sm text-red-700 pt-1">{lookupError}</p>}
      </form>

      {/* Found Admit Slip & Live Time-Wise Status */}
      {record && (
        <div className="bg-white border border-line rounded-xl p-6 sm:p-8 space-y-6 print-card">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-line">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-saffron">
                {portalConfig.circleName} · {portalConfig.seasonLabel} · Official Entry Status
              </p>
              <h2 className="font-display text-2xl font-bold text-ochre-deep">{record.schoolName}</h2>
              <p className="text-sm text-ink-muted">
                Participating Circle: <strong>{record.panchayatName}</strong> · Convenor:{' '}
                <strong>{record.coordinatorName || record.headTeacherName}</strong>
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs text-ink-muted">Reference Number</p>
              <p className="font-mono text-lg font-bold text-saffron">{record.refCode}</p>
              <p className="text-xs font-semibold text-ochre-deep mt-0.5">{statusLabel(record.status)}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div>
              <p className="text-xs text-ink-muted">Total Participants</p>
              <p className="font-mono text-xl font-bold text-ochre-deep tabular-nums">{record.studentCount}</p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">Boys / Girls</p>
              <p className="font-mono text-xl font-bold text-ink tabular-nums">
                {record.boysCount} / {record.girlsCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">Group Breakdown</p>
              <p className="font-mono text-sm font-semibold text-ink tabular-nums mt-1">
                A: {record.groupACount} · B: {record.groupBCount} · C: {record.groupCCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">Chest Nos. Issued</p>
              <p className="font-semibold text-saffron mt-1">
                {record.chestNumbersAssigned ? 'Assigned & Ready' : 'Pending Allocation'}
              </p>
            </div>
          </div>

          {/* Time-Wise Reference Number Movement */}
          <section className="rounded-xl border border-line bg-surface/60 p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
              <div className="flex items-center gap-2">
                <Clock className="size-4 text-saffron shrink-0" />
                <div>
                  <h3 className="font-display text-base font-bold text-ochre-deep">
                    Time-Wise Movement of Reference Number
                  </h3>
                  <p className="text-xs text-ink-muted">
                    রেফারেন্স নম্বর <span className="font-mono font-semibold text-ink">{record.refCode}</span>-এর সময়ভিত্তিক গতিবিধি
                  </p>
                </div>
              </div>
              <div className="text-left sm:text-right text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                  <span className="size-2 rounded-full bg-emerald-600 animate-pulse" />
                  Live Tracking
                </span>
                <p className="text-ink-muted font-mono mt-0.5">
                  Updated: {formatTimestamp(record.updatedAt || timeline[timeline.length - 1]?.at)}
                </p>
              </div>
            </div>

            {/* 4-Stage Milestone Progress Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {milestones.map((m) => (
                <div
                  key={m.key}
                  className={`rounded-lg border px-3 py-2.5 text-xs ${
                    m.state === 'done'
                      ? 'bg-white border-emerald-200'
                      : m.state === 'active'
                        ? 'bg-white border-saffron'
                        : m.state === 'alert'
                          ? 'bg-red-50/70 border-red-200'
                          : 'bg-white/60 border-line opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-bold ${
                        m.state === 'done'
                          ? 'text-emerald-800'
                          : m.state === 'active'
                            ? 'text-saffron'
                            : m.state === 'alert'
                              ? 'text-red-800'
                              : 'text-ink-muted'
                      }`}
                    >
                      {m.label}
                    </span>
                    {m.state === 'done' ? (
                      <CheckCircle2 className="size-3.5 text-emerald-600 shrink-0" />
                    ) : m.state === 'alert' ? (
                      <AlertTriangle className="size-3.5 text-red-600 shrink-0" />
                    ) : (
                      <Clock className="size-3.5 text-ink-muted shrink-0" />
                    )}
                  </div>
                  <p className="font-mono text-[11px] text-ink-muted mt-1">{m.sublabel}</p>
                </div>
              ))}
            </div>

            {/* Chronological Movement Log */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Movement Log ({timeline.length} {timeline.length === 1 ? 'Event' : 'Events'} · Oldest to Latest)
              </p>
              <ol className="relative pl-7 space-y-3 before:content-[''] before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-0.5 before:bg-line">
                {timeline.map((item, idx) => {
                  const meta = stageMeta(item.stage);
                  const Icon = meta.icon;
                  const isLatest = idx === timeline.length - 1;
                  return (
                    <li key={`${item.at}_${idx}`} className="relative">
                      <span
                        className={`absolute -left-7 top-1 size-6 rounded-full border flex items-center justify-center ${
                          isLatest ? meta.dotClass : 'bg-white text-ochre-deep border-saffron/40'
                        }`}
                      >
                        <Icon className="size-3.5" />
                      </span>
                      <div
                        className={`rounded-lg border px-4 py-3 ${
                          isLatest ? 'bg-white border-saffron/50 shadow-xs' : 'bg-white/90 border-line'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] font-bold text-ink-muted">#{idx + 1}</span>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            <span className="font-semibold text-sm text-ink">{item.title}</span>
                            {isLatest && (
                              <span className="text-[11px] font-bold text-saffron uppercase tracking-wide">
                                · Current
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-xs font-semibold text-ochre-deep">
                            {formatTimestamp(item.at)}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                          <span>{item.note || 'Status recorded in official North 24 Parganas DPSC Sports registry.'}</span>
                          <span className="font-medium text-ink">By: {item.actor}</span>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>

          {record.adminRemarks && (
            <div className="p-4 rounded-lg bg-saffron-soft border border-saffron/30 text-sm">
              <p className="text-xs font-bold text-ochre-deep">Organiser Remarks</p>
              <p className="text-ink mt-1">{record.adminRemarks}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 no-print">
            <p className="text-xs text-ink-muted">
              Download your complete participants list (including individual school names) in PDF or CSV format.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => generateSchoolCandidatesPdf(record, record.students, portalConfig)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-saffron text-white text-xs font-semibold hover:bg-saffron-hover cursor-pointer"
              >
                <Download className="size-3.5" />
                Download Participants PDF
              </button>
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-line bg-white text-ink text-xs font-semibold hover:bg-surface cursor-pointer"
              >
                <FileSpreadsheet className="size-3.5" />
                Download CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-line bg-surface text-ochre-deep text-xs font-semibold hover:bg-surface-strong cursor-pointer"
              >
                <Printer className="size-3.5" />
                Print Slip
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-line rounded-lg">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                  <th className="py-2.5 px-3">Chest No.</th>
                  <th className="py-2.5 px-3">Participant Name</th>
                  <th className="py-2.5 px-3">School Name</th>
                  <th className="py-2.5 px-3">Class</th>
                  <th className="py-2.5 px-3">Banglarshiksha ID</th>
                  <th className="py-2.5 px-3">Group / Category</th>
                  <th className="py-2.5 px-3">Events</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {record.students.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 px-3 font-mono font-bold text-saffron">
                      {s.chestNumber || 'Pending'}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-semibold text-ink">{s.fullName}</span>
                      {s.fatherName && <span className="block text-xs text-ink-muted">S/D of {s.fatherName}</span>}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-medium text-ochre-deep">
                      {s.schoolName || record.schoolName}
                    </td>
                    <td className="py-2.5 px-3 text-xs">{s.className}</td>
                    <td className="py-2.5 px-3 font-mono text-xs">{s.penId}</td>
                    <td className="py-2.5 px-3 text-xs">
                      Group {s.groupCode} · {s.gender}
                      <span className="block text-ink-muted font-mono">{formatDobSlash(s.dob)}</span>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-ink-muted">
                      {s.eventIds.map((id) => portalConfig.events.find((e) => e.id === id)?.name || id).join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pt-8 grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs text-ink-muted text-center">
            <div className="pt-4 border-t border-line">Sub-Division Co-Ordinator ({record.panchayatName} Sub-Division)</div>
            <div className="pt-4 border-t border-line">Head Teacher / School Seal (Where Applicable)</div>
            <div className="pt-4 border-t border-line">Verified By — North 24 Parganas DPSC Sports Committee</div>
          </div>
        </div>
      )}

      {/* Recent Submissions on this device */}
      {recentRefs.length > 0 && (
        <section className="space-y-3 no-print">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-ochre-deep">Recent Submissions on This Device</h2>
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="text-xs font-semibold text-saffron hover:underline cursor-pointer"
            >
              + Submit New Participant List
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {recentRefs.map((item) => (
              <button
                key={item.refCode}
                type="button"
                onClick={() => {
                  setRefInput(item.refCode);
                  triggerLookup(item.refCode);
                }}
                className="text-left p-4 rounded-xl bg-white border border-line hover:border-saffron transition-colors cursor-pointer"
              >
                <p className="font-mono text-xs font-bold text-saffron">{item.refCode}</p>
                <p className="font-semibold text-sm text-ink mt-1 truncate">{item.schoolName}</p>
                <p className="text-xs text-ink-muted">{item.panchayatName}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* District Admin Quick List */}
      {isAdmin && (
        <section className="space-y-3 no-print">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-ochre-deep">All District Circle Submissions (Admin View)</h2>
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="text-xs font-semibold text-saffron hover:underline cursor-pointer"
            >
              + New Circle Entry
            </button>
          </div>
          {adminSubmissions.length === 0 ? (
            <p className="text-sm text-ink-muted">No Circle participant lists have been submitted yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {adminSubmissions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setRefInput(s.refCode);
                    triggerLookup(s.refCode);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="text-left p-4 rounded-xl bg-white border border-line hover:border-saffron transition-colors flex items-center justify-between gap-4 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold text-saffron">{s.refCode}</p>
                    <p className="font-semibold text-sm text-ink truncate">{s.schoolName}</p>
                    <p className="text-xs text-ink-muted">
                      {s.panchayatName} · Convenor: {s.coordinatorName} · {s.studentCount} Competitors ·{' '}
                      {statusLabel(s.status)}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-ochre-deep whitespace-nowrap">View →</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
