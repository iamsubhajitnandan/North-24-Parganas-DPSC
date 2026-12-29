import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ClipboardCheck,
  Clock,
  Download,
  FileDown,
  FileText,
  Filter,
  Loader2,
  Lock,
  Printer,
  RefreshCw,
  ScrollText,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  type Timestamp,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import type { CounselingCandidate } from '../../data/counselingData';

const AUDIT_REPORT_SIGNATURES = [
  {
    src: '/assets/aistudio/VERIFICATION_DESK_2_a724cdf9.jpg',
    label: 'Verification Desk',
    sublabel: 'District Primary School Council, N24P',
    alt: 'Signature of Verification Desk Officer',
  },
  {
    src: '/assets/aistudio/VERIFICATION_DESK_2_86ebb571.jpg',
    label: 'Verification Desk',
    sublabel: 'District Primary School Council, N24P',
    alt: 'Signature of Verification Desk Officer',
  },
  {
    src: '/assets/aistudio/SECRETARY_78c88bd4.png',
    label: 'Secretary',
    sublabel: 'District Primary School Council, N24P',
    alt: 'Signature of Secretary, North 24 Parganas District Primary School Council',
  },
  {
    src: '/assets/aistudio/CHAIRMAN_026dc25f.jpg',
    label: 'Chairman',
    sublabel: 'District Primary School Council, N24P',
    alt: 'Signature of Chairman, North 24 Parganas District Primary School Council',
  },
] as const;

export type CounselingAuditDesk = 'verification' | 'appointment' | 'admin';

export type CounselingAuditAction =
  | 'verify_save'
  | 'verify_forward'
  | 'call_candidate'
  | 'allot_school'
  | 'issue_letter'
  | 'save_letter_draft'
  | 'mark_absent'
  | 'mark_hold'
  | 'undo_reassign'
  | 'clear_candidate'
  | 'clear_all_reset'
  | 'start_counseling'
  | 'pause_counseling'
  | 'tv_settings'
  | 'cloud_sync'
  | 'school_csv_import'
  | 'print_sheet'
  | 'print_letter';

export interface CounselingAuditRecord {
  id: string;
  desk: CounselingAuditDesk;
  action: CounselingAuditAction;
  actorUid: string;
  actorName: string;
  actorRoleLabel: string;
  actorDeskLabel: string;
  actorEmail: string;
  summary: string;
  details: string;
  steps?: string[];
  candidateSl?: number;
  candidateName?: string;
  candidateReg?: string;
  schoolUdise?: string;
  schoolName?: string;
  schoolCircle?: string;
  createdAt: string;
  createdAtServer?: Timestamp | null;
}

export const AUDIT_ACTION_META: Record<
  CounselingAuditAction,
  { label: string; group: 'Verification' | 'Appointment' | 'Admin' | 'Print'; badgeClass: string; printLabel: string }
> = {
  verify_save: {
    label: 'Verification Saved',
    group: 'Verification',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-300',
    printLabel: 'Verification Saved',
  },
  verify_forward: {
    label: 'Forwarded to Appt. Desk',
    group: 'Verification',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-400',
    printLabel: 'Forwarded to Appt. Desk',
  },
  call_candidate: {
    label: 'Candidate Called',
    group: 'Appointment',
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-300',
    printLabel: 'Candidate Called',
  },
  allot_school: {
    label: 'School Allotted',
    group: 'Appointment',
    badgeClass: 'bg-orange-100 text-orange-950 border-orange-400',
    printLabel: 'School Allotted',
  },
  save_letter_draft: {
    label: 'Letter Draft Saved',
    group: 'Appointment',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-300',
    printLabel: 'Letter Draft Saved',
  },
  issue_letter: {
    label: 'Appointment Letter Issued',
    group: 'Appointment',
    badgeClass: 'bg-teal-100 text-teal-950 border-teal-400',
    printLabel: 'Appt. Letter Issued',
  },
  mark_absent: {
    label: 'Marked Absent',
    group: 'Appointment',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-300',
    printLabel: 'Marked Absent',
  },
  mark_hold: {
    label: 'Placed On Hold',
    group: 'Appointment',
    badgeClass: 'bg-amber-100 text-amber-950 border-amber-400',
    printLabel: 'Placed On Hold',
  },
  undo_reassign: {
    label: 'Undo / School Unlocked',
    group: 'Appointment',
    badgeClass: 'bg-purple-100 text-purple-950 border-purple-300',
    printLabel: 'Undo / Unlocked',
  },
  clear_candidate: {
    label: 'Candidate Data Cleared',
    group: 'Admin',
    badgeClass: 'bg-red-100 text-red-900 border-red-300',
    printLabel: 'Candidate Cleared',
  },
  clear_all_reset: {
    label: 'All Entries Reset',
    group: 'Admin',
    badgeClass: 'bg-red-200 text-red-950 border-red-400',
    printLabel: 'Full Reset',
  },
  start_counseling: {
    label: 'Counseling Started (LIVE)',
    group: 'Admin',
    badgeClass: 'bg-emerald-200 text-emerald-950 border-emerald-500',
    printLabel: 'Started (LIVE)',
  },
  pause_counseling: {
    label: 'Switched to Standby',
    group: 'Admin',
    badgeClass: 'bg-slate-200 text-slate-900 border-slate-400',
    printLabel: 'Standby Mode',
  },
  tv_settings: {
    label: 'TV Display Updated',
    group: 'Admin',
    badgeClass: 'bg-blue-100 text-blue-900 border-blue-300',
    printLabel: 'TV Settings',
  },
  cloud_sync: {
    label: 'Cloud DB Synced',
    group: 'Admin',
    badgeClass: 'bg-cyan-100 text-cyan-950 border-cyan-300',
    printLabel: 'Cloud DB Sync',
  },
  school_csv_import: {
    label: 'School CSV Imported',
    group: 'Admin',
    badgeClass: 'bg-violet-100 text-violet-950 border-violet-300',
    printLabel: 'CSV Imported',
  },
  print_sheet: {
    label: 'Sheet Printed',
    group: 'Print',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    printLabel: 'Sheet Printed',
  },
  print_letter: {
    label: 'Appointment Letter Printed',
    group: 'Print',
    badgeClass: 'bg-emerald-50 text-emerald-900 border-emerald-300',
    printLabel: 'Letter Printed',
  },
};

const DESK_META: Record<CounselingAuditDesk, { label: string; short: string; badgeClass: string }> = {
  verification: {
    label: 'Verification Desk',
    short: 'Verification',
    badgeClass: 'bg-blue-50 text-blue-900 border-blue-300',
  },
  appointment: {
    label: 'Appointment Desk',
    short: 'Appointment',
    badgeClass: 'bg-orange-50 text-orange-900 border-orange-300',
  },
  admin: {
    label: 'Admin Control',
    short: 'Admin',
    badgeClass: 'bg-slate-900 text-white border-slate-900',
  },
};

const ALL_ACTION_KEYS = Object.keys(AUDIT_ACTION_META) as CounselingAuditAction[];

function getRecordMillis(rec: CounselingAuditRecord): number {
  if (rec.createdAtServer && typeof rec.createdAtServer.toMillis === 'function') {
    return rec.createdAtServer.toMillis();
  }
  const parsed = Date.parse(rec.createdAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatDateTime(rec: CounselingAuditRecord): { dateStr: string; timeStr: string; fullStr: string } {
  const ms = getRecordMillis(rec);
  if (!ms) {
    return { dateStr: '—', timeStr: '—', fullStr: rec.createdAt || '—' };
  }
  const d = new Date(ms);
  const dateStr = d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeStr = d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  return { dateStr, timeStr, fullStr: `${dateStr}, ${timeStr}` };
}

function formatDuration(startMs: number, endMs: number): string {
  const diffSec = Math.max(0, Math.round((endMs - startMs) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

function csvEscape(value: string | number | undefined | null): string {
  const raw = value === undefined || value === null ? '' : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function getTodayDateInput(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTimeInput(dateObj: Date): string {
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const mm = String(dateObj.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function matchesDateTimeRange(
  recMs: number,
  fromDate: string,
  fromTime: string,
  toDate: string,
  toTime: string
): boolean {
  const hasFromDate = Boolean(fromDate.trim());
  const hasToDate = Boolean(toDate.trim());
  const hasFromTime = Boolean(fromTime.trim());
  const hasToTime = Boolean(toTime.trim());

  if (!hasFromDate && !hasToDate && !hasFromTime && !hasToTime) return true;
  if (!recMs) return false;

  if (hasFromDate) {
    const startMs = new Date(`${fromDate.trim()}T${hasFromTime ? fromTime.trim() : '00:00'}:00`).getTime();
    if (Number.isFinite(startMs) && recMs < startMs) return false;
  }
  if (hasToDate) {
    const endMs = new Date(`${toDate.trim()}T${hasToTime ? toTime.trim() : '23:59'}:59.999`).getTime();
    if (Number.isFinite(endMs) && recMs > endMs) return false;
  }

  // If time-only filters were specified without their corresponding date
  if ((!hasFromDate && hasFromTime) || (!hasToDate && hasToTime)) {
    const d = new Date(recMs);
    const recMins = d.getHours() * 60 + d.getMinutes();
    if (!hasFromDate && hasFromTime) {
      const [fh, fm] = fromTime.trim().split(':').map(Number);
      if (Number.isFinite(fh) && Number.isFinite(fm) && recMins < fh * 60 + fm) return false;
    }
    if (!hasToDate && hasToTime) {
      const [th, tm] = toTime.trim().split(':').map(Number);
      if (Number.isFinite(th) && Number.isFinite(tm) && recMins > th * 60 + tm) return false;
    }
  }

  return true;
}

function formatDateTimeRangeLabel(
  fromDate: string,
  fromTime: string,
  toDate: string,
  toTime: string
): string {
  const hasAny = Boolean(fromDate || fromTime || toDate || toTime);
  if (!hasAny) return '';
  const startPart = fromDate || fromTime ? `${fromDate || 'Any date'} ${fromTime || '00:00'}` : 'Beginning';
  const endPart = toDate || toTime ? `${toDate || 'Any date'} ${toTime || '23:59'}` : 'Latest';
  return `Range: ${startPart} → ${endPart}`;
}

export function CounselingAuditReportPanel({
  candidates,
  adminEmail,
}: {
  candidates: CounselingCandidate[];
  adminEmail: string;
}) {
  const [records, setRecords] = useState<CounselingAuditRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'timeline' | 'candidate'>('timeline');
  const [searchText, setSearchText] = useState('');
  const [deskFilter, setDeskFilter] = useState<'ALL' | CounselingAuditDesk>('ALL');
  const [actionFilter, setActionFilter] = useState<'ALL' | CounselingAuditAction>('ALL');
  const [candidateFilter, setCandidateFilter] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState<string>('');
  const [fromTime, setFromTime] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [toTime, setToTime] = useState<string>('');
  const [pdfDialogOpen, setPdfDialogOpen] = useState<boolean>(false);
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [printMode, setPrintMode] = useState(false);
  const [generatedAt, setGeneratedAt] = useState<string>('');
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    setLoading(true);
    setErrorMsg(null);
    const q = query(
      collection(db, 'counselingAuditTrail'),
      orderBy('createdAtServer', 'desc'),
      limit(500)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: CounselingAuditRecord[] = [];
        snap.forEach((docSnap) => {
          const data = docSnap.data() as Partial<CounselingAuditRecord>;
          list.push({
            id: data.id || docSnap.id,
            desk: (data.desk === 'verification' || data.desk === 'appointment' || data.desk === 'admin'
              ? data.desk
              : 'admin'),
            action: (data.action && data.action in AUDIT_ACTION_META
              ? data.action
              : 'cloud_sync') as CounselingAuditAction,
            actorUid: data.actorUid || '',
            actorName: data.actorName || 'Unknown Officer',
            actorRoleLabel: data.actorRoleLabel || 'Officer',
            actorDeskLabel: data.actorDeskLabel || 'Desk',
            actorEmail: data.actorEmail || '',
            summary: data.summary || '',
            details: data.details || '',
            steps: Array.isArray(data.steps) ? data.steps.filter((s): s is string => typeof s === 'string') : [],
            candidateSl: typeof data.candidateSl === 'number' ? data.candidateSl : undefined,
            candidateName: typeof data.candidateName === 'string' ? data.candidateName : undefined,
            candidateReg: typeof data.candidateReg === 'string' ? data.candidateReg : undefined,
            schoolUdise: typeof data.schoolUdise === 'string' ? data.schoolUdise : undefined,
            schoolName: typeof data.schoolName === 'string' ? data.schoolName : undefined,
            schoolCircle: typeof data.schoolCircle === 'string' ? data.schoolCircle : undefined,
            createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
            createdAtServer: data.createdAtServer || null,
          });
        });
        setRecords(list);
        setLoading(false);
        setErrorMsg(null);
      },
      (err) => {
        console.error('Audit trail subscription error:', err);
        setLoading(false);
        setErrorMsg(
          err.message ||
            'Could not load the Audit Trail. Confirm you are signed in as an authorized Counseling Admin and Firestore rules are deployed.'
        );
      }
    );
    return () => unsub();
  }, [refreshTick]);

  // Preload official signature images so they render instantly in Print-to-PDF
  useEffect(() => {
    AUDIT_REPORT_SIGNATURES.forEach((sig) => {
      const img = new Image();
      img.src = sig.src;
    });
  }, []);

  // Clean up print portal when browser print dialog closes
  useEffect(() => {
    if (!printMode) return;
    const handleAfterPrint = () => setPrintMode(false);
    window.addEventListener('afterprint', handleAfterPrint);
    const fallback = window.setTimeout(() => setPrintMode(false), 12000);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      window.clearTimeout(fallback);
    };
  }, [printMode]);

  const candidateOptions = useMemo(() => {
    return [...candidates].sort((a, b) => a.sl - b.sl);
  }, [candidates]);

  const filteredRecords = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const list = records.filter((rec) => {
      if (deskFilter !== 'ALL' && rec.desk !== deskFilter) return false;
      if (actionFilter !== 'ALL' && rec.action !== actionFilter) return false;
      if (candidateFilter !== 'ALL') {
        if (candidateFilter === 'SYSTEM') {
          if (typeof rec.candidateSl === 'number') return false;
        } else {
          const slNum = Number(candidateFilter);
          if (rec.candidateSl !== slNum) return false;
        }
      }
      if (!matchesDateTimeRange(getRecordMillis(rec), fromDate, fromTime, toDate, toTime)) {
        return false;
      }
      if (q) {
        const hay = [
          rec.summary,
          rec.details,
          rec.actorName,
          rec.actorDeskLabel,
          rec.actorRoleLabel,
          rec.actorEmail,
          rec.candidateName || '',
          rec.candidateReg || '',
          rec.candidateSl ? `sl ${rec.candidateSl} ${String(rec.candidateSl).padStart(2, '0')}` : '',
          rec.schoolName || '',
          rec.schoolUdise || '',
          rec.schoolCircle || '',
          AUDIT_ACTION_META[rec.action]?.label || '',
          ...(rec.steps || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const diff = getRecordMillis(a) - getRecordMillis(b);
      return sortOrder === 'desc' ? -diff : diff;
    });
    return list;
  }, [records, deskFilter, actionFilter, candidateFilter, fromDate, fromTime, toDate, toTime, searchText, sortOrder]);

  const stats = useMemo(() => {
    let verificationCount = 0;
    let appointmentCount = 0;
    let adminCount = 0;
    let forwardedCount = 0;
    let issuedCount = 0;
    let allottedCount = 0;
    for (const r of filteredRecords) {
      if (r.desk === 'verification') verificationCount += 1;
      else if (r.desk === 'appointment') appointmentCount += 1;
      else if (r.desk === 'admin') adminCount += 1;
      if (r.action === 'verify_forward') forwardedCount += 1;
      if (r.action === 'issue_letter') issuedCount += 1;
      if (r.action === 'allot_school') allottedCount += 1;
    }
    return {
      total: filteredRecords.length,
      verificationCount,
      appointmentCount,
      adminCount,
      forwardedCount,
      issuedCount,
      allottedCount,
    };
  }, [filteredRecords]);

  const candidateJourneys = useMemo(() => {
    const map = new Map<
      number,
      {
        sl: number;
        name: string;
        reg: string;
        events: CounselingAuditRecord[];
        firstMs: number;
        lastMs: number;
      }
    >();
    for (const rec of filteredRecords) {
      if (typeof rec.candidateSl !== 'number') continue;
      const ms = getRecordMillis(rec);
      const existing = map.get(rec.candidateSl);
      if (existing) {
        existing.events.push(rec);
        if (ms > 0 && (existing.firstMs === 0 || ms < existing.firstMs)) existing.firstMs = ms;
        if (ms > existing.lastMs) existing.lastMs = ms;
        if (!existing.name && rec.candidateName) existing.name = rec.candidateName;
        if (!existing.reg && rec.candidateReg) existing.reg = rec.candidateReg;
      } else {
        const candObj = candidates.find((c) => c.sl === rec.candidateSl);
        map.set(rec.candidateSl, {
          sl: rec.candidateSl,
          name: rec.candidateName || candObj?.name || `Candidate ${rec.candidateSl}`,
          reg: rec.candidateReg || candObj?.reg || '',
          events: [rec],
          firstMs: ms,
          lastMs: ms,
        });
      }
    }
    const groups = Array.from(map.values()).sort((a, b) => a.sl - b.sl);
    for (const g of groups) {
      g.events.sort((a, b) => getRecordMillis(a) - getRecordMillis(b));
    }
    return groups;
  }, [filteredRecords, candidates]);

  const activeFiltersSummary = useMemo(() => {
    const parts: string[] = [];
    const rangeLabel = formatDateTimeRangeLabel(fromDate, fromTime, toDate, toTime);
    if (rangeLabel) parts.push(rangeLabel);
    if (deskFilter !== 'ALL') parts.push(`Desk: ${DESK_META[deskFilter].label}`);
    if (actionFilter !== 'ALL') parts.push(`Action: ${AUDIT_ACTION_META[actionFilter].label}`);
    if (candidateFilter === 'SYSTEM') parts.push('Scope: System / Admin Only');
    else if (candidateFilter !== 'ALL') {
      const cand = candidateOptions.find((c) => c.sl === Number(candidateFilter));
      parts.push(`Candidate: Sl ${candidateFilter}${cand ? ` (${cand.name})` : ''}`);
    }
    if (searchText.trim()) parts.push(`Search: "${searchText.trim()}"`);
    parts.push(`Order: ${sortOrder === 'desc' ? 'Newest First' : 'Chronological (Oldest First)'}`);
    return parts.join('  |  ');
  }, [fromDate, fromTime, toDate, toTime, deskFilter, actionFilter, candidateFilter, searchText, sortOrder, candidateOptions]);

  const hasActiveFilter =
    deskFilter !== 'ALL' ||
    actionFilter !== 'ALL' ||
    candidateFilter !== 'ALL' ||
    Boolean(fromDate || fromTime || toDate || toTime) ||
    searchText.trim().length > 0;

  const handleClearFilters = () => {
    setDeskFilter('ALL');
    setActionFilter('ALL');
    setCandidateFilter('ALL');
    setFromDate('');
    setFromTime('');
    setToDate('');
    setToTime('');
    setSearchText('');
  };

  const applyPresetRange = (preset: 'all' | 'today' | 'last_hour') => {
    if (preset === 'all') {
      setFromDate('');
      setFromTime('');
      setToDate('');
      setToTime('');
      return;
    }
    if (preset === 'today') {
      const today = getTodayDateInput();
      setFromDate(today);
      setFromTime('00:00');
      setToDate(today);
      setToTime('23:59');
      return;
    }
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    setFromDate(
      `${oneHourAgo.getFullYear()}-${String(oneHourAgo.getMonth() + 1).padStart(2, '0')}-${String(oneHourAgo.getDate()).padStart(2, '0')}`
    );
    setFromTime(getTimeInput(oneHourAgo));
    setToDate(getTodayDateInput());
    setToTime(getTimeInput(now));
  };

  const handleOpenPdfDialog = () => {
    setPdfDialogOpen(true);
  };

  const handlePrintPdf = () => {
    if (filteredRecords.length === 0) return;
    const stamp = new Date().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
    setPdfDialogOpen(false);
    setGeneratedAt(stamp);
    setPrintMode(true);
    window.setTimeout(() => {
      window.print();
    }, 350);
  };

  const handleExportCsv = () => {
    const headers = [
      'Audit ID',
      'Date & Time',
      'Desk',
      'Action',
      'Officer Name',
      'Desk / Role Label',
      'Officer Email',
      'Candidate Sl No.',
      'Candidate Name',
      'Registration No.',
      'School Name',
      'School UDISE',
      'Circle',
      'Summary',
      'Detailed Notes',
      'Steps Taken',
    ];
    const rows = filteredRecords.map((rec) => {
      const dt = formatDateTime(rec);
      return [
        rec.id,
        dt.fullStr,
        DESK_META[rec.desk].label,
        AUDIT_ACTION_META[rec.action].label,
        rec.actorName,
        `${rec.actorRoleLabel} — ${rec.actorDeskLabel}`,
        rec.actorEmail,
        rec.candidateSl ?? '',
        rec.candidateName ?? '',
        rec.candidateReg ?? '',
        rec.schoolName ?? '',
        rec.schoolUdise ?? '',
        rec.schoolCircle ?? '',
        rec.summary,
        rec.details,
        (rec.steps || []).join(' | '),
      ]
        .map(csvEscape)
        .join(',');
    });
    const csvContent = [headers.map(csvEscape).join(','), ...rows].join('\r\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `DPSC-N24P-Counseling-Audit-Trail-${dateTag}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Header & Action Bar */}
      <div className="rounded-xl bg-white border border-slate-300 shadow-xs overflow-hidden">
        <div className="bg-slate-950 text-white px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b-2 border-orange-600">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded bg-orange-600 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                <Lock className="size-3" />
                Admin Only · Immutable Ledger
              </span>
              <span className="text-[11px] font-semibold text-amber-300">
                Real-Time Timestamped Audit Trail (Max 500 Latest Events)
              </span>
            </div>
            <h2 className="text-base sm:text-xl font-extrabold flex items-center gap-2">
              <ScrollText className="size-5 text-amber-400 shrink-0" />
              Counseling Procedure Audit Trail Report
            </h2>
            <p className="text-xs text-slate-300">
              Records every verification edit, forward, candidate call, school allotment, appointment letter issue,
              hold/absent/undo action, document print, and admin control change with exact server timestamps. Entries cannot be modified or deleted.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredRecords.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500 bg-emerald-700 hover:bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
            >
              <Download className="size-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleOpenPdfDialog}
              disabled={records.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 px-4 py-2 text-xs font-extrabold text-white cursor-pointer shadow-xs disabled:opacity-50"
            >
              <FileDown className="size-4" />
              Export PDF Report
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-x divide-y lg:divide-y-0 divide-slate-200 bg-slate-50">
          <div className="p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Logged Steps</p>
            <p className="text-2xl font-black text-slate-900 tabular-nums">{stats.total}</p>
            <p className="text-[11px] text-slate-500">
              {hasActiveFilter ? `of ${records.length} total` : 'live cloud ledger'}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700 flex items-center gap-1">
              <ClipboardCheck className="size-3" /> Verification Desk
            </p>
            <p className="text-2xl font-black text-blue-900 tabular-nums">{stats.verificationCount}</p>
            <p className="text-[11px] text-slate-500">{stats.forwardedCount} forwarded</p>
          </div>
          <div className="p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-orange-700 flex items-center gap-1">
              <UserCheck className="size-3" /> Appointment Desk
            </p>
            <p className="text-2xl font-black text-orange-900 tabular-nums">{stats.appointmentCount}</p>
            <p className="text-[11px] text-slate-500">{stats.allottedCount} schools allotted</p>
          </div>
          <div className="p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-teal-700 flex items-center gap-1">
              <FileText className="size-3" /> Letters Issued
            </p>
            <p className="text-2xl font-black text-teal-900 tabular-nums">{stats.issuedCount}</p>
            <p className="text-[11px] text-slate-500">official orders</p>
          </div>
          <div className="p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1">
              <ShieldCheck className="size-3" /> Admin Actions
            </p>
            <p className="text-2xl font-black text-slate-900 tabular-nums">{stats.adminCount}</p>
            <p className="text-[11px] text-slate-500">system &amp; controls</p>
          </div>
          <div className="p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 flex items-center gap-1">
              <Users className="size-3" /> Candidates Touched
            </p>
            <p className="text-2xl font-black text-indigo-900 tabular-nums">{candidateJourneys.length}</p>
            <p className="text-[11px] text-slate-500">in filtered view</p>
          </div>
        </div>
      </div>

      {/* Filters & View Mode Switcher */}
      <div className="rounded-xl bg-white border border-slate-300 p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700 uppercase tracking-wider">
            <Filter className="size-3.5 text-orange-600" />
            Filter Audit Records
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('timeline')}
                className={`px-3 py-1 rounded-md text-xs font-extrabold cursor-pointer transition-colors ${
                  viewMode === 'timeline'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                Timeline Table ({filteredRecords.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('candidate')}
                className={`px-3 py-1 rounded-md text-xs font-extrabold cursor-pointer transition-colors ${
                  viewMode === 'candidate'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                Candidate Journey ({candidateJourneys.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
            >
              {sortOrder === 'desc' ? (
                <>
                  <ArrowDownWideNarrow className="size-3.5" />
                  Newest First
                </>
              ) : (
                <>
                  <ArrowUpNarrowWide className="size-3.5" />
                  Chronological
                </>
              )}
            </button>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-red-50 hover:bg-red-100 px-2.5 py-1.5 text-xs font-bold text-red-800 cursor-pointer"
              >
                <X className="size-3.5" />
                Clear Filters
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="size-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search officer, candidate, school, memo..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          <select
            value={deskFilter}
            onChange={(e) => setDeskFilter(e.target.value as 'ALL' | CounselingAuditDesk)}
            aria-label="Filter by desk"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
          >
            <option value="ALL">All Desks</option>
            <option value="verification">Verification Desk</option>
            <option value="appointment">Appointment Desk</option>
            <option value="admin">Admin Control</option>
          </select>

          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value as 'ALL' | CounselingAuditAction)}
            aria-label="Filter by action type"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
          >
            <option value="ALL">All Action Types</option>
            {ALL_ACTION_KEYS.map((key) => (
              <option key={key} value={key}>
                {AUDIT_ACTION_META[key].group}: {AUDIT_ACTION_META[key].label}
              </option>
            ))}
          </select>

          <select
            value={candidateFilter}
            onChange={(e) => setCandidateFilter(e.target.value)}
            aria-label="Filter by candidate"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
          >
            <option value="ALL">All Candidates &amp; System Events</option>
            <option value="SYSTEM">System / Admin Controls Only</option>
            {candidateOptions.map((c) => (
              <option key={c.sl} value={String(c.sl)}>
                Sl No. {String(c.sl).padStart(2, '0')} — {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Date & Time Range Filter Row */}
        <div className="pt-2.5 border-t border-slate-200 flex flex-col lg:flex-row lg:items-end justify-between gap-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-0.5">
                From Date
              </label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-0.5">
                From Time
              </label>
              <input
                type="time"
                value={fromTime}
                onChange={(e) => setFromTime(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-0.5">
                To Date
              </label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-0.5">
                To Time
              </label>
              <input
                type="time"
                value={toTime}
                onChange={(e) => setToTime(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => applyPresetRange('all')}
              className="rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-800 cursor-pointer"
            >
              All Time
            </button>
            <button
              type="button"
              onClick={() => applyPresetRange('today')}
              className="rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-800 cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => applyPresetRange('last_hour')}
              className="rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-800 cursor-pointer"
            >
              Last 1 Hour
            </button>
          </div>
        </div>
      </div>

      {/* Error State */}
      {errorMsg && (
        <div className="rounded-xl border border-red-400 bg-red-50 p-4 flex items-start gap-3 text-red-950">
          <AlertTriangle className="size-5 shrink-0 text-red-600 mt-0.5" />
          <div className="text-sm">
            <p className="font-extrabold">Audit Trail Unavailable</p>
            <p className="text-xs mt-0.5">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* Loading State */}
      {loading && records.length === 0 && !errorMsg && (
        <div className="rounded-xl bg-white border border-slate-300 p-10 flex flex-col items-center justify-center gap-2 text-slate-600">
          <Loader2 className="size-6 animate-spin text-orange-600" />
          <p className="text-sm font-bold">Loading immutable counseling audit trail...</p>
        </div>
      )}

      {/* Empty State */}
      {!loading && !errorMsg && filteredRecords.length === 0 && (
        <div className="rounded-xl bg-white border border-dashed border-slate-300 p-10 text-center space-y-2">
          <ScrollText className="size-8 mx-auto text-slate-400" />
          <p className="text-sm font-extrabold text-slate-800">
            {records.length === 0
              ? 'No counseling actions recorded yet'
              : 'No audit entries match your current filters'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {records.length === 0
              ? 'As soon as the Verification Desk, Appointment Desk, or Admin saves, forwards, calls, allots a school, issues or prints a letter, every step will appear here automatically with exact timestamps.'
              : 'Try clearing or widening your search, desk, action, or candidate filters.'}
          </p>
        </div>
      )}

      {/* View 1: Timeline Table */}
      {!errorMsg && filteredRecords.length > 0 && viewMode === 'timeline' && (
        <div className="rounded-xl bg-white border border-slate-300 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 text-white text-[10px] uppercase tracking-wider">
                  <th className="py-2.5 px-3 font-extrabold whitespace-nowrap">#</th>
                  <th className="py-2.5 px-3 font-extrabold whitespace-nowrap">Timestamp</th>
                  <th className="py-2.5 px-3 font-extrabold whitespace-nowrap">Desk</th>
                  <th className="py-2.5 px-3 font-extrabold whitespace-nowrap">Officer / Identity</th>
                  <th className="py-2.5 px-3 font-extrabold whitespace-nowrap">Action</th>
                  <th className="py-2.5 px-3 font-extrabold whitespace-nowrap">Candidate</th>
                  <th className="py-2.5 px-3 font-extrabold">Steps Taken &amp; Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredRecords.map((rec, idx) => {
                  const dt = formatDateTime(rec);
                  const deskInfo = DESK_META[rec.desk];
                  const actInfo = AUDIT_ACTION_META[rec.action];
                  const isExpanded = expandedRowId === rec.id;
                  const rowNum = sortOrder === 'desc' ? filteredRecords.length - idx : idx + 1;
                  return (
                    <tr
                      key={rec.id}
                      onClick={() => setExpandedRowId(isExpanded ? null : rec.id)}
                      className={`align-top cursor-pointer transition-colors ${
                        isExpanded ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-400 whitespace-nowrap">
                        {rowNum}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-bold text-slate-900 tabular-nums">{dt.timeStr}</div>
                        <div className="text-[11px] text-slate-500 tabular-nums">{dt.dateStr}</div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase tracking-wide ${deskInfo.badgeClass}`}
                        >
                          {deskInfo.short}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 min-w-[140px]">
                        <div className="font-bold text-slate-900 leading-snug">{rec.actorName}</div>
                        <div className="text-[10.5px] text-slate-600 leading-snug">{rec.actorDeskLabel}</div>
                        {rec.actorEmail && (
                          <div className="text-[10px] text-slate-400 truncate max-w-[190px]">{rec.actorEmail}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border text-[10.5px] font-extrabold ${actInfo.badgeClass}`}
                        >
                          {actInfo.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 min-w-[140px]">
                        {typeof rec.candidateSl === 'number' ? (
                          <div>
                            <div className="font-extrabold text-slate-900">
                              Sl {String(rec.candidateSl).padStart(2, '0')} · {rec.candidateName || '—'}
                            </div>
                            {rec.candidateReg && (
                              <div className="font-mono text-[10.5px] text-slate-500">{rec.candidateReg}</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] font-semibold text-slate-400">System / Global</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 min-w-[280px] max-w-[520px]">
                        <div className="font-bold text-slate-900 leading-snug">{rec.summary}</div>
                        {rec.details && rec.details !== rec.summary && (
                          <p className="text-[11px] text-slate-700 mt-0.5 leading-snug">{rec.details}</p>
                        )}
                        {rec.schoolName && (
                          <div className="text-[11px] text-orange-900 font-semibold mt-1">
                            School: {rec.schoolName}
                            {rec.schoolCircle ? ` (${rec.schoolCircle})` : ''}
                            {rec.schoolUdise ? ` · UDISE: ${rec.schoolUdise}` : ''}
                          </div>
                        )}
                        {rec.steps && rec.steps.length > 0 && (
                          <ul className="mt-1.5 space-y-0.5 border-l-2 border-slate-300 pl-2.5">
                            {(isExpanded ? rec.steps : rec.steps.slice(0, 4)).map((step, sIdx) => (
                              <li key={sIdx} className="text-[11px] text-slate-700 leading-snug">
                                • {step}
                              </li>
                            ))}
                            {!isExpanded && rec.steps.length > 4 && (
                              <li className="text-[10.5px] font-bold text-orange-700">
                                + {rec.steps.length - 4} more step(s) — click row to expand
                              </li>
                            )}
                          </ul>
                        )}
                        {isExpanded && (
                          <div className="mt-1.5 pt-1 border-t border-amber-200 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] font-mono text-slate-500">
                            <span>Audit ID: {rec.id}</span>
                            <span>UID: {rec.actorUid}</span>
                            <span>ISO: {rec.createdAt}</span>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="bg-slate-50 border-t border-slate-200 px-4 py-2 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
            <span>
              Showing <strong>{filteredRecords.length}</strong> immutable audit record(s). Click any row to view full Audit ID &amp; UID metadata.
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-slate-500">
              <Lock className="size-3" /> Protected · Append-Only Firestore Ledger
            </span>
          </div>
        </div>
      )}

      {/* View 2: Candidate-wise Journey */}
      {!errorMsg && filteredRecords.length > 0 && viewMode === 'candidate' && (
        <div className="space-y-3">
          {candidateJourneys.length === 0 ? (
            <div className="rounded-xl bg-white border border-slate-300 p-8 text-center text-xs font-semibold text-slate-500">
              No candidate-specific events in the current filtered view (only system/admin actions match).
            </div>
          ) : (
            candidateJourneys.map((journey) => (
              <div
                key={journey.sl}
                className="rounded-xl bg-white border border-slate-300 shadow-xs overflow-hidden"
              >
                <div className="bg-slate-100 border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center justify-center rounded bg-slate-900 px-2 py-0.5 text-xs font-black text-white tabular-nums">
                      Sl {String(journey.sl).padStart(2, '0')}
                    </span>
                    <h3 className="text-sm font-extrabold text-slate-900">{journey.name}</h3>
                    {journey.reg && (
                      <span className="font-mono text-[11px] text-slate-600">{journey.reg}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-bold text-slate-600">
                    <span>{journey.events.length} step(s)</span>
                    {journey.events.length > 1 && journey.firstMs > 0 && journey.lastMs >= journey.firstMs && (
                      <span className="inline-flex items-center gap-1 text-orange-800">
                        <Clock className="size-3.5" />
                        Total span: {formatDuration(journey.firstMs, journey.lastMs)}
                      </span>
                    )}
                  </div>
                </div>
                <ol className="divide-y divide-slate-100 px-4 py-2">
                  {journey.events.map((ev, eIdx) => {
                    const dt = formatDateTime(ev);
                    const deskInfo = DESK_META[ev.desk];
                    const actInfo = AUDIT_ACTION_META[ev.action];
                    return (
                      <li key={ev.id} className="py-2.5 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4">
                        <div className="sm:w-36 shrink-0 flex sm:flex-col items-center sm:items-start gap-2 sm:gap-0.5">
                          <span className="text-[11px] font-extrabold text-slate-900 tabular-nums">
                            {eIdx + 1}. {dt.timeStr}
                          </span>
                          <span className="text-[10.5px] text-slate-500 tabular-nums">{dt.dateStr}</span>
                        </div>
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-extrabold uppercase ${deskInfo.badgeClass}`}
                            >
                              {deskInfo.short}
                            </span>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded border text-[10.5px] font-extrabold ${actInfo.badgeClass}`}
                            >
                              {actInfo.label}
                            </span>
                            <span className="text-[11px] font-semibold text-slate-600">
                              by {ev.actorName} ({ev.actorDeskLabel})
                            </span>
                          </div>
                          <p className="text-xs font-bold text-slate-900">{ev.summary}</p>
                          {ev.details && ev.details !== ev.summary && (
                            <p className="text-[11px] text-slate-700">{ev.details}</p>
                          )}
                          {ev.steps && ev.steps.length > 0 && (
                            <ul className="border-l-2 border-slate-300 pl-2.5 space-y-0.5">
                              {ev.steps.map((st, sIdx) => (
                                <li key={sIdx} className="text-[11px] text-slate-700">
                                  • {st}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ))
          )}
        </div>
      )}

      {/* PDF Export Date & Time Range Modal */}
      {pdfDialogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Export Audit Trail PDF Date and Time Range"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-300 shadow-2xl overflow-hidden">
            <div className="bg-slate-950 text-white px-5 py-3.5 flex items-center justify-between border-b-2 border-orange-600">
              <div>
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-amber-400">
                  Audit Trail PDF Export
                </p>
                <h3 className="text-sm sm:text-base font-extrabold">
                  Select Date &amp; Time Range
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPdfDialogOpen(false)}
                aria-label="Close PDF range selector"
                className="rounded-lg bg-white/10 hover:bg-white/20 p-1.5 text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-600">
                Choose the exact <strong>From Date / Time</strong> and <strong>To Date / Time</strong> you want included in the Audit Trail PDF report. Leave blank to include all recorded entries.
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Quick Select:</span>
                <button
                  type="button"
                  onClick={() => applyPresetRange('all')}
                  className="rounded-md border border-slate-300 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-800 cursor-pointer"
                >
                  All Records
                </button>
                <button
                  type="button"
                  onClick={() => applyPresetRange('today')}
                  className="rounded-md border border-slate-300 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-800 cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => applyPresetRange('last_hour')}
                  className="rounded-md border border-slate-300 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-800 cursor-pointer"
                >
                  Last 1 Hour
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                    From (Start)
                  </p>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">From Date</label>
                    <input
                      type="date"
                      value={fromDate}
                      onChange={(e) => setFromDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">From Time</label>
                    <input
                      type="time"
                      value={fromTime}
                      onChange={(e) => setFromTime(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                    To (End)
                  </p>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">To Date</label>
                    <input
                      type="date"
                      value={toDate}
                      onChange={(e) => setToDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">To Time</label>
                    <input
                      type="time"
                      value={toTime}
                      onChange={(e) => setToTime(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                </div>
              </div>

              <div
                className={`rounded-lg border px-3 py-2 text-xs font-bold flex items-center justify-between gap-2 ${
                  filteredRecords.length > 0
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    : 'bg-amber-50 border-amber-300 text-amber-950'
                }`}
              >
                <span>
                  {filteredRecords.length > 0
                    ? `${filteredRecords.length} audit ${filteredRecords.length === 1 ? 'entry' : 'entries'} will be included in the PDF.`
                    : 'No audit entries found in the selected date/time range.'}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPdfDialogOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handlePrintPdf}
                  disabled={filteredRecords.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 disabled:cursor-not-allowed px-4 py-2 text-xs font-extrabold text-white cursor-pointer shadow-xs"
                >
                  <FileDown className="size-4" />
                  Download / Print PDF ({filteredRecords.length})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hidden A4 Landscape Print-to-PDF Portal (mounted on document.body ONLY while printing) */}
      {printMode &&
        typeof document !== 'undefined' &&
        createPortal(
          <div id="counseling-audit-print-portal">
            <style>{`
              @media print {
                html, body {
                  margin: 0 !important;
                  padding: 0 !important;
                  width: 100% !important;
                  height: auto !important;
                  background: #ffffff !important;
                  -webkit-print-color-adjust: exact;
                  print-color-adjust: exact;
                }
                body > *:not(#counseling-audit-print-portal) {
                  display: none !important;
                }
                #counseling-audit-print-portal {
                  display: block !important;
                  width: 100% !important;
                  color: #0f172a !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                  background: #ffffff !important;
                }
                #counseling-audit-print-portal tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }
                #counseling-audit-print-portal thead {
                  display: table-header-group !important;
                }
                #counseling-audit-print-portal .audit-sign-row {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }
                @page {
                  size: A4 landscape;
                  margin: 8mm 8mm 10mm 8mm;
                }
              }
              @media screen {
                #counseling-audit-print-portal {
                  display: none !important;
                }
              }
            `}</style>

            <div className="p-0">
              {/* Official DPSC Report Header */}
              <div className="border-b-2 border-slate-900 pb-2 mb-2.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-[8pt] font-bold uppercase tracking-widest text-slate-600">
                    District Primary School Council · North 24 Parganas
                  </p>
                  <h1 className="text-[14pt] font-extrabold text-slate-950 leading-tight">
                    Special Education Teacher Counseling — Official Audit Trail Report
                  </h1>
                  <p className="text-[7.5pt] text-slate-700 mt-0.5">
                    Immutable Record of All Verification Desk, Appointment Desk &amp; Admin Actions
                  </p>
                </div>
                <div className="text-right text-[7.5pt] leading-snug shrink-0">
                  <div>
                    <strong>Generated:</strong> {generatedAt || new Date().toLocaleString('en-IN')}
                  </div>
                  <div>
                    <strong>Exported By (Admin):</strong> {adminEmail}
                  </div>
                  <div>
                    <strong>Total Entries:</strong> {filteredRecords.length}
                  </div>
                </div>
              </div>

              {/* Filter Summary & KPI Bar */}
              <div className="mb-2.5 border border-slate-400 rounded px-2.5 py-1.5 bg-slate-50 text-[7.5pt]">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-300">
                  <span>
                    <strong>Active Filters:</strong> {activeFiltersSummary}
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-2 pt-1 text-center font-bold">
                  <div>Total Steps: {stats.total}</div>
                  <div>Verification Desk: {stats.verificationCount}</div>
                  <div>Forwarded: {stats.forwardedCount}</div>
                  <div>Appointment Desk: {stats.appointmentCount}</div>
                  <div>Schools Allotted: {stats.allottedCount}</div>
                  <div>Letters Issued: {stats.issuedCount}</div>
                </div>
              </div>

              {/* Full Landscape Audit Table */}
              <table className="w-full border-collapse text-[7.3pt] leading-tight">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="border border-slate-700 px-1.5 py-1 text-left w-[26px]">#</th>
                    <th className="border border-slate-700 px-1.5 py-1 text-left w-[86px]">Date &amp; Time</th>
                    <th className="border border-slate-700 px-1.5 py-1 text-left w-[72px]">Desk</th>
                    <th className="border border-slate-700 px-1.5 py-1 text-left w-[128px]">Officer / Email</th>
                    <th className="border border-slate-700 px-1.5 py-1 text-left w-[98px]">Action</th>
                    <th className="border border-slate-700 px-1.5 py-1 text-left w-[112px]">Candidate</th>
                    <th className="border border-slate-700 px-1.5 py-1 text-left">Steps Taken &amp; Detailed Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecords.map((rec, idx) => {
                    const dt = formatDateTime(rec);
                    const rowNum = sortOrder === 'desc' ? filteredRecords.length - idx : idx + 1;
                    return (
                      <tr key={rec.id} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                        <td className="border border-slate-300 px-1.5 py-1 align-top font-bold">{rowNum}</td>
                        <td className="border border-slate-300 px-1.5 py-1 align-top whitespace-nowrap">
                          <div className="font-bold">{dt.timeStr}</div>
                          <div className="text-[6.6pt] text-slate-600">{dt.dateStr}</div>
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1 align-top font-bold">
                          {DESK_META[rec.desk].short}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1 align-top">
                          <div className="font-bold">{rec.actorName}</div>
                          <div className="text-[6.5pt] text-slate-600">{rec.actorDeskLabel}</div>
                          {rec.actorEmail && (
                            <div className="text-[6.2pt] text-slate-500 break-all">{rec.actorEmail}</div>
                          )}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1 align-top font-bold">
                          {AUDIT_ACTION_META[rec.action].printLabel}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1 align-top">
                          {typeof rec.candidateSl === 'number' ? (
                            <>
                              <div className="font-bold">
                                Sl {String(rec.candidateSl).padStart(2, '0')} · {rec.candidateName || '—'}
                              </div>
                              {rec.candidateReg && (
                                <div className="text-[6.4pt] text-slate-600">{rec.candidateReg}</div>
                              )}
                            </>
                          ) : (
                            <span className="text-slate-500">System</span>
                          )}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1 align-top">
                          <div className="font-bold">{rec.summary}</div>
                          {rec.details && rec.details !== rec.summary && (
                            <div className="text-[6.8pt] text-slate-800">{rec.details}</div>
                          )}
                          {rec.schoolName && (
                            <div className="text-[6.8pt] font-semibold">
                              School: {rec.schoolName}
                              {rec.schoolCircle ? ` (${rec.schoolCircle})` : ''}
                              {rec.schoolUdise ? ` · UDISE: ${rec.schoolUdise}` : ''}
                            </div>
                          )}
                          {rec.steps && rec.steps.length > 0 && (
                            <div className="mt-0.5 pl-2 border-l border-slate-400 text-[6.6pt] text-slate-700">
                              {rec.steps.map((s, sIdx) => (
                                <div key={sIdx}>• {s}</div>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Signature Footer (4 Official Signatures) */}
              <div className="audit-sign-row mt-8 pt-3 grid grid-cols-4 gap-5 text-[7.8pt] text-center items-end">
                {AUDIT_REPORT_SIGNATURES.map((sig) => (
                  <div key={sig.src} className="flex flex-col items-center">
                    <div className="h-[16mm] w-full flex items-end justify-center pb-1">
                      <img
                        src={sig.src}
                        alt={sig.alt}
                        className="max-h-full max-w-full w-auto object-contain mix-blend-multiply select-none pointer-events-none"
                      />
                    </div>
                    <div className="w-full border-t border-slate-900 pt-1 font-bold leading-tight">
                      {sig.label}
                    </div>
                    <div className="text-[6.5pt] text-slate-600 leading-tight mt-0.5">
                      {sig.sublabel}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 text-[6.6pt] text-slate-500 flex items-center justify-between border-t border-slate-300 pt-1">
                <span>
                  <Printer className="inline size-2.5 mr-1 align-baseline" />
                  Computer-generated immutable Audit Trail Report · Records stored with server timestamps.
                </span>
                <span>North 24 Parganas DPSC Counseling Portal</span>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
