import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ClipboardList,
  FileSpreadsheet,
  LayoutGrid,
  Printer,
  Table2,
  X,
} from 'lucide-react';
import {
  EVENT_META,
  type CounselingCandidate,
  type QualificationEntry,
} from '../../data/counselingData';

function fmtQual(q?: QualificationEntry): string {
  if (!q) return '—';
  const obt = (q.marksObtained || '').trim();
  const full = (q.fullMarks || '').trim();
  const pct = (q.percent || '').trim();
  if (!obt && !full && !pct) return '—';
  const ratio = obt || full ? `${obt || '—'}/${full || '—'}` : '';
  const pctTxt = pct ? `${pct}%` : '';
  if (ratio && pctTxt) return `${ratio} (${pctTxt})`;
  return ratio || pctTxt;
}

function fmtShortDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

function statusLabel(status: CounselingCandidate['status']): string {
  switch (status) {
    case 'allotted':
      return 'Allotted';
    case 'calling':
      return 'Calling';
    case 'absent':
      return 'Absent';
    case 'hold':
      return 'On Hold';
    default:
      return 'Waiting';
  }
}

function verifyLabel(cand: CounselingCandidate): string {
  if (cand.forwardedToCounseling) return 'Verified & Forwarded';
  if (cand.verificationStatus === 'verified') return 'Verified';
  if (cand.verificationStatus === 'in_progress') return 'In Progress';
  return 'Pending';
}

/* ============================================================================
 * 1. Candidate Attendance Sheet (Signature, Date & Time) — A4 Landscape PDF
 * ============================================================================ */

export function AttendanceSheetPrintModal({
  open,
  candidates,
  onClose,
  onPrinted,
}: {
  open: boolean;
  candidates: CounselingCandidate[];
  onClose: () => void;
  onPrinted?: (count: number, prefillDate: boolean) => void;
}) {
  const [prefillDate, setPrefillDate] = useState(false);
  const [showTimeHint, setShowTimeHint] = useState(true);
  const [printMode, setPrintMode] = useState(false);
  const [generatedAt, setGeneratedAt] = useState('');

  useEffect(() => {
    if (!printMode) return;
    const onAfter = () => setPrintMode(false);
    window.addEventListener('afterprint', onAfter);
    const timer = window.setTimeout(() => setPrintMode(false), 12000);
    return () => {
      window.removeEventListener('afterprint', onAfter);
      window.clearTimeout(timer);
    };
  }, [printMode]);

  const ordered = useMemo(
    () => [...candidates].sort((a, b) => a.sl - b.sl),
    [candidates]
  );

  // 15 rows per A4 landscape page keeps handwritten signature boxes ~10.5mm tall
  const pages = useMemo(() => chunkArray(ordered, 15), [ordered]);

  if (!open || ordered.length === 0) return null;

  const handlePrint = () => {
    setGeneratedAt(
      new Date().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
    );
    try {
      onPrinted?.(ordered.length, prefillDate);
    } catch {
      // Never block printing if audit logging fails
    }
    setPrintMode(true);
    window.setTimeout(() => {
      window.print();
    }, 120);
  };

  const renderPage = (rows: CounselingCandidate[], pageIdx: number, totalPages: number, forPrint: boolean) => (
    <div
      key={pageIdx}
      className={`bg-white text-slate-950 font-sans ${
        forPrint
          ? 'att-sheet-page'
          : 'rounded-xl border border-slate-300 shadow-sm p-4 sm:p-6'
      }`}
    >
      {/* Official Header */}
      <div className="border-b-2 border-slate-900 pb-2 mb-2.5 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[8pt] font-bold uppercase tracking-widest text-slate-700">
            {EVENT_META.councilEn}
          </p>
          <p className="text-[7.5pt] font-semibold text-slate-600">
            {EVENT_META.officeAddress}
          </p>
          <h2 className={`${forPrint ? 'text-[13pt]' : 'text-base sm:text-lg'} font-black text-slate-950 mt-0.5 leading-tight`}>
            CANDIDATE ATTENDANCE SHEET — SPECIAL EDUCATION TEACHER COUNSELING
          </h2>
          <p className="text-[7.5pt] text-slate-700">
            {EVENT_META.wbbpeMemoLine}
          </p>
        </div>
        <div className="text-right text-[7.5pt] leading-snug shrink-0">
          <div>
            <strong>Counseling Date:</strong> {EVENT_META.counselingDateDot}
          </div>
          <div>
            <strong>Venue:</strong> {EVENT_META.venue}
          </div>
          <div>
            <strong>Ref:</strong> {EVENT_META.memoNo}
          </div>
          <div className="font-bold text-slate-900">
            Page {pageIdx + 1} of {totalPages}
          </div>
        </div>
      </div>

      {/* Attendance Table */}
      <table className={`w-full border-collapse ${forPrint ? 'text-[7.8pt]' : 'text-xs'}`}>
        <thead>
          <tr className="bg-slate-900 text-white">
            <th className="border border-slate-800 px-1.5 py-1.5 text-center w-[32px]">Sl.</th>
            <th className="border border-slate-800 px-2 py-1.5 text-left w-[108px]">Reg. No. / Roll No.</th>
            <th className="border border-slate-800 px-2 py-1.5 text-left w-[195px]">Candidate Name &amp; Guardian</th>
            <th className="border border-slate-800 px-1.5 py-1.5 text-center w-[66px]">Cat. / Gender</th>
            <th className="border border-slate-800 px-2 py-1.5 text-left w-[86px]">Contact No.</th>
            <th className="border border-slate-800 px-2 py-1.5 text-center w-[82px]">Date</th>
            <th className="border border-slate-800 px-2 py-1.5 text-center w-[86px]">Time</th>
            <th className="border border-slate-800 px-2 py-1.5 text-center min-w-[165px]">Full Signature of Candidate</th>
            <th className="border border-slate-800 px-1.5 py-1.5 text-center w-[74px]">Remarks</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((cand, rIdx) => (
            <tr
              key={cand.sl}
              className={rIdx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}
              style={{ height: forPrint ? '10.6mm' : '44px' }}
            >
              <td className="border border-slate-500 px-1.5 py-1 text-center font-extrabold align-middle tabular-nums">
                {String(cand.sl).padStart(2, '0')}
              </td>
              <td className="border border-slate-500 px-2 py-1 align-middle leading-tight">
                <div className="font-mono font-bold text-[0.92em]">{cand.reg || '—'}</div>
                <div className="font-mono text-slate-600 text-[0.86em]">Roll: {cand.roll || '—'}</div>
              </td>
              <td className="border border-slate-500 px-2 py-1 align-middle leading-tight">
                <div className="font-extrabold uppercase text-[0.98em]">{cand.name}</div>
                <div className="text-slate-600 text-[0.85em]">
                  {cand.relationType || 'S/o'} {cand.guardianName || '—'}
                </div>
              </td>
              <td className="border border-slate-500 px-1.5 py-1 text-center align-middle leading-tight">
                <div className="font-bold">{cand.caste}</div>
                <div className="text-slate-600 text-[0.85em]">{cand.gender}</div>
              </td>
              <td className="border border-slate-500 px-2 py-1 align-middle font-mono text-[0.9em]">
                {cand.contactNo || '—'}
              </td>
              <td className="border border-slate-500 px-2 py-1 text-center align-middle font-semibold text-slate-800">
                {prefillDate ? EVENT_META.counselingDateDot : ''}
              </td>
              <td className="border border-slate-500 px-2 py-1 text-center align-bottom text-slate-400 text-[0.78em] pb-1.5">
                {showTimeHint ? '___ : ___ AM/PM' : ''}
              </td>
              <td className="border border-slate-500 px-2 py-1 align-middle">
                {/* Spacious handwritten signature box */}
              </td>
              <td className="border border-slate-500 px-1.5 py-1 text-center align-middle text-[0.8em] text-slate-600">
                {/* Present / Absent / Hold */}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Summary & Official Signatures on Last Page */}
      {pageIdx === totalPages - 1 ? (
        <div className={`${forPrint ? 'mt-4' : 'mt-6'} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded border border-slate-500 bg-slate-50 px-3 py-1.5 text-[7.8pt] font-bold">
            <span>Total Listed Candidates: {ordered.length}</span>
            <span>Total Present: _______________</span>
            <span>Total Absent: _______________</span>
            <span>On Hold / Pending: _______________</span>
          </div>

          <div className="grid grid-cols-3 gap-8 pt-6 text-center text-[7.8pt]">
            <div>
              <div className="border-t border-slate-900 pt-1 font-bold">
                Reporting / Verification Desk Officer
              </div>
              <div className="text-[6.8pt] text-slate-600">Signature with Date &amp; Time</div>
            </div>
            <div>
              <div className="border-t border-slate-900 pt-1 font-bold">
                Secretary
              </div>
              <div className="text-[6.8pt] text-slate-600">North 24 Parganas D.P.S.C.</div>
            </div>
            <div>
              <div className="border-t border-slate-900 pt-1 font-bold">
                Chairman
              </div>
              <div className="text-[6.8pt] text-slate-600">North 24 Parganas D.P.S.C.</div>
            </div>
          </div>

          <div className="flex items-center justify-between text-[6.6pt] text-slate-500 border-t border-slate-300 pt-1">
            <span>Official Counseling Attendance Register · North 24 Parganas DPSC</span>
            <span>Printed: {generatedAt || new Date().toLocaleDateString('en-IN')}</span>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex items-center justify-between text-[6.8pt] text-slate-500">
          <span>Continued on Page {pageIdx + 2} of {totalPages}...</span>
          <span>North 24 Parganas DPSC · Attendance Sheet</span>
        </div>
      )}
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Candidate Attendance Sheet Print Preview"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 flex flex-col items-center"
    >
      <div className="w-full max-w-6xl bg-slate-100 rounded-2xl border border-slate-300 shadow-2xl overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="bg-slate-950 text-white px-4 sm:px-6 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 border-b-2 border-orange-600">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
              Admin Print Register · A4 Landscape ({pages.length} Pages)
            </p>
            <h3 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
              <ClipboardList className="size-4 text-amber-400 shrink-0" />
              Candidate Attendance Sheet (Signature, Date &amp; Time)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 border border-slate-600 px-2.5 py-1.5 text-[11px] font-bold text-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={prefillDate}
                onChange={(e) => setPrefillDate(e.target.checked)}
                className="accent-orange-500"
              />
              Pre-fill Date ({EVENT_META.counselingDateDot})
            </label>
            <label className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 border border-slate-600 px-2.5 py-1.5 text-[11px] font-bold text-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={showTimeHint}
                onChange={(e) => setShowTimeHint(e.target.checked)}
                className="accent-orange-500"
              />
              Show Time Slot Guide
            </label>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 px-4 py-2 text-xs font-extrabold text-white cursor-pointer shadow-xs"
            >
              <Printer className="size-4" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close attendance sheet modal"
              className="rounded-lg bg-slate-800 hover:bg-slate-700 p-2 text-slate-200 cursor-pointer"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Scrollable On-Screen Preview */}
        <div className="p-4 sm:p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {pages.map((rows, idx) => renderPage(rows, idx, pages.length, false))}
        </div>
      </div>

      {/* Dedicated A4 Landscape Print Portal */}
      {printMode &&
        typeof document !== 'undefined' &&
        createPortal(
          <div id="counseling-attendance-print-portal">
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
                body > *:not(#counseling-attendance-print-portal) {
                  display: none !important;
                }
                #counseling-attendance-print-portal {
                  display: block !important;
                  width: 100% !important;
                  background: #ffffff !important;
                }
                #counseling-attendance-print-portal .att-sheet-page {
                  page-break-after: always !important;
                  break-after: page !important;
                }
                #counseling-attendance-print-portal .att-sheet-page:last-child {
                  page-break-after: auto !important;
                  break-after: auto !important;
                }
                #counseling-attendance-print-portal tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }
                @page {
                  size: A4 landscape;
                  margin: 7mm 8mm;
                }
              }
              @media screen {
                #counseling-attendance-print-portal {
                  display: none !important;
                }
              }
            `}</style>
            {pages.map((rows, idx) => renderPage(rows, idx, pages.length, true))}
          </div>,
          document.body
        )}
    </div>
  );
}

/* ============================================================================
 * 2. All 29 Candidate Information Sheet (Complete Ready-Reference PDF)
 * ============================================================================ */

export function CandidateInfoSheetPrintModal({
  open,
  candidates,
  onClose,
  onPrinted,
}: {
  open: boolean;
  candidates: CounselingCandidate[];
  onClose: () => void;
  onPrinted?: (count: number, layout: 'cards' | 'table') => void;
}) {
  const [layout, setLayout] = useState<'cards' | 'table'>('cards');
  const [printMode, setPrintMode] = useState(false);
  const [generatedAt, setGeneratedAt] = useState('');

  useEffect(() => {
    if (!printMode) return;
    const onAfter = () => setPrintMode(false);
    window.addEventListener('afterprint', onAfter);
    const timer = window.setTimeout(() => setPrintMode(false), 12000);
    return () => {
      window.removeEventListener('afterprint', onAfter);
      window.clearTimeout(timer);
    };
  }, [printMode]);

  const ordered = useMemo(
    () => [...candidates].sort((a, b) => a.sl - b.sl),
    [candidates]
  );

  // 4 detailed dossiers per A4 portrait page (8 pages for 29 candidates)
  const cardPages = useMemo(() => chunkArray(ordered, 4), [ordered]);

  if (!open || ordered.length === 0) return null;

  const handlePrint = () => {
    setGeneratedAt(
      new Date().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
    );
    try {
      onPrinted?.(ordered.length, layout);
    } catch {
      // Never block printing if audit logging fails
    }
    setPrintMode(true);
    window.setTimeout(() => {
      window.print();
    }, 120);
  };

  const renderCardPage = (rows: CounselingCandidate[], pageIdx: number, totalPages: number, forPrint: boolean) => (
    <div
      key={pageIdx}
      className={`bg-white text-slate-950 font-sans ${
        forPrint
          ? 'info-card-page'
          : 'rounded-xl border border-slate-300 shadow-sm p-4 sm:p-5'
      }`}
    >
      {/* Page Header */}
      <div className="border-b-2 border-slate-900 pb-1.5 mb-2.5 flex items-start justify-between gap-3">
        <div>
          <p className="text-[7.5pt] font-bold uppercase tracking-widest text-slate-600">
            {EVENT_META.councilEn}
          </p>
          <h2 className={`${forPrint ? 'text-[11.5pt]' : 'text-base'} font-black text-slate-950 leading-tight`}>
            CANDIDATE INFORMATION SHEET — COMPLETE READY REFERENCE ({ordered.length} CANDIDATES)
          </h2>
          <p className="text-[7pt] text-slate-600">
            Special Education Teacher Counseling · {EVENT_META.memoNo} · {EVENT_META.counselingDateDot}
          </p>
        </div>
        <div className="text-right text-[7pt] leading-snug shrink-0">
          <div className="font-bold">Page {pageIdx + 1} of {totalPages}</div>
          <div className="text-slate-600">
            Sl {String(rows[0].sl).padStart(2, '0')}–{String(rows[rows.length - 1].sl).padStart(2, '0')}
          </div>
          <div className="text-slate-500">Generated: {generatedAt || new Date().toLocaleDateString('en-IN')}</div>
        </div>
      </div>

      {/* Candidate Detailed Cards */}
      <div className="space-y-2.5">
        {rows.map((c) => {
          const quals = c.qualifications;
          return (
            <div
              key={c.sl}
              className="info-card border border-slate-700 rounded overflow-hidden text-[7.6pt] leading-tight"
            >
              {/* Card Title Bar */}
              <div className="bg-slate-900 text-white px-2.5 py-1 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-block rounded bg-amber-400 text-slate-950 px-1.5 py-0.5 font-black text-[7.4pt] tabular-nums">
                    Sl {String(c.sl).padStart(2, '0')}
                  </span>
                  <span className="font-extrabold uppercase tracking-wide text-[8.6pt]">
                    {c.name}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[7.2pt] font-bold">
                  <span>Rank: <span className="text-amber-300">{c.rank}</span></span>
                  <span>Score: <span className="text-amber-300">{c.score}</span></span>
                  <span>Cat: <span className="text-amber-300">{c.caste}</span></span>
                  <span>{c.gender}</span>
                  <span>PwBD: {c.pwbd}</span>
                  <span>EWS: {c.ews}</span>
                </div>
              </div>

              {/* Particulars Grid */}
              <div className="grid grid-cols-12 border-b border-slate-300">
                <div className="col-span-3 border-r border-slate-300 px-2 py-1">
                  <span className="block text-[6.3pt] font-bold uppercase text-slate-500">Reg. No.</span>
                  <span className="font-mono font-bold text-slate-950">{c.reg || '—'}</span>
                </div>
                <div className="col-span-3 border-r border-slate-300 px-2 py-1">
                  <span className="block text-[6.3pt] font-bold uppercase text-slate-500">Roll No.</span>
                  <span className="font-mono font-bold text-slate-950">{c.roll || '—'}</span>
                </div>
                <div className="col-span-2 border-r border-slate-300 px-2 py-1">
                  <span className="block text-[6.3pt] font-bold uppercase text-slate-500">Date of Birth</span>
                  <span className="font-semibold text-slate-950">{c.dob || '—'}</span>
                </div>
                <div className="col-span-4 px-2 py-1">
                  <span className="block text-[6.3pt] font-bold uppercase text-slate-500">
                    Guardian ({c.relationType || 'S/o'})
                  </span>
                  <span className="font-bold text-slate-950">{c.guardianName || '—'}</span>
                </div>
              </div>

              {/* Contact & Address Row */}
              <div className="grid grid-cols-12 border-b border-slate-300 bg-slate-50/60">
                <div className="col-span-3 border-r border-slate-300 px-2 py-1">
                  <span className="block text-[6.3pt] font-bold uppercase text-slate-500">Contact No.</span>
                  <span className="font-mono font-bold text-slate-950">{c.contactNo || '—'}</span>
                </div>
                <div className="col-span-4 border-r border-slate-300 px-2 py-1 break-all">
                  <span className="block text-[6.3pt] font-bold uppercase text-slate-500">Email ID</span>
                  <span className="font-semibold text-slate-900">{c.email || '—'}</span>
                </div>
                <div className="col-span-5 px-2 py-1">
                  <span className="block text-[6.3pt] font-bold uppercase text-slate-500">Residential Address</span>
                  <span className="text-slate-900">{c.address || '—'}</span>
                </div>
              </div>

              {/* Academic & Professional Qualifications Mini-Table */}
              <table className="w-full border-collapse border-b border-slate-300 text-[7pt]">
                <thead>
                  <tr className="bg-slate-200/80 text-slate-800">
                    <th className="border-r border-slate-300 px-2 py-0.5 text-left font-bold w-1/4">Madhyamik (10th)</th>
                    <th className="border-r border-slate-300 px-2 py-0.5 text-left font-bold w-1/4">Higher Secondary (12th)</th>
                    <th className="border-r border-slate-300 px-2 py-0.5 text-left font-bold w-1/4">Graduation</th>
                    <th className="px-2 py-0.5 text-left font-bold w-1/4">Special Ed. Training</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border-r border-slate-300 px-2 py-0.5 font-mono">{fmtQual(quals?.madhyamik)}</td>
                    <td className="border-r border-slate-300 px-2 py-0.5 font-mono">{fmtQual(quals?.hs)}</td>
                    <td className="border-r border-slate-300 px-2 py-0.5 font-mono">{fmtQual(quals?.graduation)}</td>
                    <td className="px-2 py-0.5 font-mono">{fmtQual(quals?.training)}</td>
                  </tr>
                </tbody>
              </table>

              {/* Verification, Allotment & Appointment Order Strip */}
              <div className="grid grid-cols-12 bg-white text-[7pt]">
                <div className="col-span-4 border-r border-slate-300 px-2 py-1">
                  <span className="block text-[6.2pt] font-bold uppercase text-slate-500">Verification Status</span>
                  <span className="font-bold text-slate-900">{verifyLabel(c)}</span>
                  {c.verifiedByName && (
                    <span className="block text-[6.5pt] text-slate-600">
                      By: {c.verifiedByName} {c.verifiedAt ? `(${fmtShortDate(c.verifiedAt)})` : ''}
                    </span>
                  )}
                </div>
                <div className="col-span-5 border-r border-slate-300 px-2 py-1">
                  <span className="block text-[6.2pt] font-bold uppercase text-slate-500">
                    Counseling Status &amp; Allotted School
                  </span>
                  <span className="font-bold text-slate-900">
                    {statusLabel(c.status)}
                    {c.allottedSchoolName ? ` — ${c.allottedSchoolName}` : ''}
                  </span>
                  {(c.allottedSchoolCircle || c.allottedSchoolUdise) && (
                    <span className="block text-[6.5pt] text-slate-600">
                      {c.allottedSchoolCircle ? `Circle: ${c.allottedSchoolCircle}` : ''}
                      {c.allottedSchoolBlock ? ` · Block: ${c.allottedSchoolBlock}` : ''}
                      {c.allottedSchoolUdise ? ` · UDISE: ${c.allottedSchoolUdise}` : ''}
                    </span>
                  )}
                </div>
                <div className="col-span-3 px-2 py-1">
                  <span className="block text-[6.2pt] font-bold uppercase text-slate-500">Appointment Order</span>
                  <span className="font-mono font-bold text-slate-900 break-all">
                    {c.appointmentMemoNo || 'Not Issued'}
                  </span>
                  {c.appointmentDate && (
                    <span className="block text-[6.5pt] text-slate-600">Dt: {c.appointmentDate}</span>
                  )}
                </div>
              </div>

              {c.verificationRemarks && (
                <div className="border-t border-slate-300 bg-amber-50/70 px-2 py-0.5 text-[6.8pt] text-slate-800">
                  <strong>Remarks:</strong> {c.verificationRemarks}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Last Page Footer */}
      {pageIdx === totalPages - 1 && (
        <div className="mt-4 pt-2 border-t border-slate-400 flex items-center justify-between text-[7pt] text-slate-600">
          <span>
            Total Candidates: <strong>{ordered.length}</strong> · Official Ready-Reference Dossier
          </span>
          <span>North 24 Parganas D.P.S.C. · Special Education Teacher Counseling</span>
        </div>
      )}
    </div>
  );

  const renderMasterTable = (forPrint: boolean) => (
    <div
      className={`bg-white text-slate-950 font-sans ${
        forPrint ? '' : 'rounded-xl border border-slate-300 shadow-sm p-4 overflow-x-auto'
      }`}
    >
      <div className="border-b-2 border-slate-900 pb-1.5 mb-2 flex items-start justify-between gap-4">
        <div>
          <p className="text-[7.5pt] font-bold uppercase tracking-widest text-slate-600">
            {EVENT_META.councilEn}
          </p>
          <h2 className={`${forPrint ? 'text-[12pt]' : 'text-base'} font-black text-slate-950 leading-tight`}>
            MASTER CANDIDATE INFORMATION SHEET — ALL {ordered.length} CANDIDATES (READY REFERENCE)
          </h2>
          <p className="text-[7pt] text-slate-600">
            Special Education Teacher Counseling · {EVENT_META.memoNo} · {EVENT_META.counselingDateDot} · {EVENT_META.venue}
          </p>
        </div>
        <div className="text-right text-[7pt] shrink-0">
          <div><strong>Total:</strong> {ordered.length} Candidates</div>
          <div><strong>Generated:</strong> {generatedAt || new Date().toLocaleDateString('en-IN')}</div>
        </div>
      </div>

      <table className={`w-full border-collapse ${forPrint ? 'text-[6.4pt]' : 'text-[11px]'} leading-tight`}>
        <thead>
          <tr className="bg-slate-900 text-white">
            <th className="border border-slate-700 px-1 py-1 text-center w-[24px]">Sl.</th>
            <th className="border border-slate-700 px-1.5 py-1 text-left w-[86px]">Reg. / Roll</th>
            <th className="border border-slate-700 px-1.5 py-1 text-left w-[124px]">Name &amp; Guardian</th>
            <th className="border border-slate-700 px-1 py-1 text-center w-[54px]">DOB / Gender</th>
            <th className="border border-slate-700 px-1 py-1 text-center w-[62px]">Cat / Rank / Score</th>
            <th className="border border-slate-700 px-1.5 py-1 text-left w-[112px]">Contact / Email</th>
            <th className="border border-slate-700 px-1.5 py-1 text-left w-[122px]">Address</th>
            <th className="border border-slate-700 px-1.5 py-1 text-left w-[122px]">Qualifications (M/HS/G/T)</th>
            <th className="border border-slate-700 px-1.5 py-1 text-left">Status / School / Memo</th>
          </tr>
        </thead>
        <tbody>
          {ordered.map((c, idx) => (
            <tr key={c.sl} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
              <td className="border border-slate-400 px-1 py-1 text-center font-extrabold align-top tabular-nums">
                {String(c.sl).padStart(2, '0')}
              </td>
              <td className="border border-slate-400 px-1.5 py-1 align-top font-mono">
                <div className="font-bold">{c.reg || '—'}</div>
                <div className="text-slate-600">{c.roll || '—'}</div>
              </td>
              <td className="border border-slate-400 px-1.5 py-1 align-top">
                <div className="font-extrabold uppercase">{c.name}</div>
                <div className="text-slate-600">
                  {c.relationType || 'S/o'} {c.guardianName || '—'}
                </div>
              </td>
              <td className="border border-slate-400 px-1 py-1 text-center align-top">
                <div>{c.dob || '—'}</div>
                <div className="font-semibold text-slate-600">{c.gender}</div>
              </td>
              <td className="border border-slate-400 px-1 py-1 text-center align-top">
                <div className="font-bold">{c.caste}</div>
                <div>R:{c.rank} · S:{c.score}</div>
                {(c.pwbd === 'YES' || c.ews === 'YES') && (
                  <div className="text-[0.88em] font-bold text-slate-700">
                    {c.pwbd === 'YES' ? 'PwBD ' : ''}
                    {c.ews === 'YES' ? 'EWS' : ''}
                  </div>
                )}
              </td>
              <td className="border border-slate-400 px-1.5 py-1 align-top break-all">
                <div className="font-mono font-bold">{c.contactNo || '—'}</div>
                <div className="text-slate-600">{c.email || '—'}</div>
              </td>
              <td className="border border-slate-400 px-1.5 py-1 align-top">
                {c.address || '—'}
              </td>
              <td className="border border-slate-400 px-1.5 py-1 align-top font-mono text-[0.92em]">
                <div>M: {fmtQual(c.qualifications?.madhyamik)}</div>
                <div>HS: {fmtQual(c.qualifications?.hs)}</div>
                <div>G: {fmtQual(c.qualifications?.graduation)}</div>
                <div>T: {fmtQual(c.qualifications?.training)}</div>
              </td>
              <td className="border border-slate-400 px-1.5 py-1 align-top">
                <div className="font-bold">{verifyLabel(c)} · {statusLabel(c.status)}</div>
                {c.allottedSchoolName && (
                  <div className="text-slate-800">
                    {c.allottedSchoolName}
                    {c.allottedSchoolCircle ? ` (${c.allottedSchoolCircle})` : ''}
                  </div>
                )}
                {c.appointmentMemoNo && (
                  <div className="font-mono text-slate-700">
                    Memo: {c.appointmentMemoNo}
                  </div>
                )}
                {c.verificationRemarks && (
                  <div className="text-slate-600 italic">Rem: {c.verificationRemarks}</div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-4 pt-2 border-t border-slate-400 flex items-center justify-between text-[7pt] text-slate-600">
        <span>Total Listed Candidates: <strong>{ordered.length}</strong> · Complete Master Reference</span>
        <span>North 24 Parganas D.P.S.C. · Special Education Teacher Counseling</span>
      </div>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="All 29 Candidate Information Sheet Print Preview"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 flex flex-col items-center"
    >
      <div className="w-full max-w-6xl bg-slate-100 rounded-2xl border border-slate-300 shadow-2xl overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="bg-slate-950 text-white px-4 sm:px-6 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 border-b-2 border-orange-600">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
              Admin Ready-Reference PDF ·{' '}
              {layout === 'cards'
                ? `A4 Portrait Dossiers (${cardPages.length} Pages)`
                : 'A4 Landscape Master Table'}
            </p>
            <h3 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
              <FileSpreadsheet className="size-4 text-amber-400 shrink-0" />
              Candidate Information Sheet — All {ordered.length} Candidates
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex rounded-lg bg-slate-800 border border-slate-600 p-0.5">
              <button
                type="button"
                onClick={() => setLayout('cards')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-extrabold cursor-pointer ${
                  layout === 'cards' ? 'bg-amber-400 text-slate-950' : 'text-slate-200 hover:bg-slate-700'
                }`}
              >
                <LayoutGrid className="size-3" />
                Detailed Cards
              </button>
              <button
                type="button"
                onClick={() => setLayout('table')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-extrabold cursor-pointer ${
                  layout === 'table' ? 'bg-amber-400 text-slate-950' : 'text-slate-200 hover:bg-slate-700'
                }`}
              >
                <Table2 className="size-3" />
                Master Table
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 px-4 py-2 text-xs font-extrabold text-white cursor-pointer shadow-xs"
            >
              <Printer className="size-4" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close candidate info sheet modal"
              className="rounded-lg bg-slate-800 hover:bg-slate-700 p-2 text-slate-200 cursor-pointer"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Scrollable On-Screen Preview */}
        <div className="p-4 sm:p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {layout === 'cards'
            ? cardPages.map((rows, idx) => renderCardPage(rows, idx, cardPages.length, false))
            : renderMasterTable(false)}
        </div>
      </div>

      {/* Dedicated Print Portal */}
      {printMode &&
        typeof document !== 'undefined' &&
        createPortal(
          <div id="counseling-infosheet-print-portal">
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
                body > *:not(#counseling-infosheet-print-portal) {
                  display: none !important;
                }
                #counseling-infosheet-print-portal {
                  display: block !important;
                  width: 100% !important;
                  background: #ffffff !important;
                }
                #counseling-infosheet-print-portal .info-card-page {
                  page-break-after: always !important;
                  break-after: page !important;
                }
                #counseling-infosheet-print-portal .info-card-page:last-child {
                  page-break-after: auto !important;
                  break-after: auto !important;
                }
                #counseling-infosheet-print-portal .info-card,
                #counseling-infosheet-print-portal tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }
                #counseling-infosheet-print-portal thead {
                  display: table-header-group !important;
                }
                @page {
                  size: ${layout === 'cards' ? 'A4 portrait' : 'A4 landscape'};
                  margin: 7mm 7mm;
                }
              }
              @media screen {
                #counseling-infosheet-print-portal {
                  display: none !important;
                }
              }
            `}</style>
            {layout === 'cards'
              ? cardPages.map((rows, idx) => renderCardPage(rows, idx, cardPages.length, true))
              : renderMasterTable(true)}
          </div>,
          document.body
        )}
    </div>
  );
}
