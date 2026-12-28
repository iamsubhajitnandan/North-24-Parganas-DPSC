import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  Award,
  Bold,
  Check,
  CheckCircle2,
  FileText,
  Italic,
  Loader2,
  PencilLine,
  Printer,
  Redo2,
  RotateCcw,
  Save,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import {
  EVENT_META,
  type CounselingCandidate,
  type CounselingSchool,
} from '../../data/counselingData';

export type CounselingDocTab = 'form' | 'letter';

function formatRelationWords(rel?: CounselingCandidate['relationType'], gender?: CounselingCandidate['gender']): string {
  if (rel === 'W/o') return 'Wife of';
  if (rel === 'D/o') return 'Daughter of';
  if (rel === 'S/o') return 'Son of';
  return gender === 'FEMALE' ? 'Daughter of' : 'Son of';
}

const DPSC_LETTERHEAD_HEADER_SRC = '/assets/aistudio/dpsc_letterhead_header.png';
export const CHAIRMAN_SIGNATURE_SRC = '/assets/aistudio/1000577574_322b3d63.jpg';
export const APPOINTMENT_MEMO_PREFIX = 'APPT/SPTR-2025/';

function getMemoSuffix(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.toUpperCase().startsWith(APPOINTMENT_MEMO_PREFIX)) {
    return trimmed.slice(APPOINTMENT_MEMO_PREFIX.length).replace(/^\/+/, '');
  }
  return trimmed.replace(/^\/+/, '');
}

function buildFullMemo(rawSuffix: string): string {
  const cleanSuffix = rawSuffix.trim().replace(/^\/+/, '');
  if (!cleanSuffix) return '';
  if (cleanSuffix.toUpperCase().startsWith(APPOINTMENT_MEMO_PREFIX)) {
    return `${APPOINTMENT_MEMO_PREFIX}${cleanSuffix.slice(APPOINTMENT_MEMO_PREFIX.length).replace(/^\/+/, '')}`;
  }
  return `${APPOINTMENT_MEMO_PREFIX}${cleanSuffix}`;
}

function sanitizeEditableHtml(rawHtml: string): string {
  if (typeof window === 'undefined' || !rawHtml) return '';
  const parser = new DOMParser();
  const parsed = parser.parseFromString(rawHtml, 'text/html');
  parsed
    .querySelectorAll('script, style, iframe, object, embed, link, meta, form, input, button')
    .forEach((node) => node.remove());
  parsed.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on') || ((name === 'href' || name === 'src') && val.startsWith('javascript:'))) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return parsed.body.innerHTML;
}

export function DpscLetterheadHeader({
  memoText,
  dateText,
  showBlankLines = false,
  showMemoRow = true,
}: {
  memoText?: string;
  dateText?: string;
  showBlankLines?: boolean;
  showMemoRow?: boolean;
}) {
  return (
    <div className="w-full mb-2 print:mb-1.5">
      <img
        src={DPSC_LETTERHEAD_HEADER_SRC}
        alt="North 24 Parganas District Primary School Council Official Letterhead"
        className="w-full h-auto block select-none"
      />
      {showMemoRow && (
        <div className="flex items-baseline justify-between gap-4 pt-2 print:pt-1.5 px-0.5 text-[13px] print:text-[10.5pt] font-serif text-black">
          <p className="font-bold whitespace-nowrap">
            Memo No.:{' '}
            {memoText ? (
              <span className="font-mono font-bold">{memoText}</span>
            ) : showBlankLines ? (
              <span className="inline-block border-b border-black min-w-[160px] print:min-w-[46mm]">&nbsp;</span>
            ) : (
              <span className="font-mono font-normal">__________________</span>
            )}
          </p>
          <p className="font-bold whitespace-nowrap">
            Date:{' '}
            {dateText ? (
              <span className="font-mono font-bold">{dateText}</span>
            ) : showBlankLines ? (
              <span className="inline-block border-b border-black min-w-[100px] print:min-w-[26mm]">&nbsp;</span>
            ) : (
              <span className="font-mono font-normal">____________</span>
            )}
          </p>
        </div>
      )}
    </div>
  );
}

function formatDateShort(iso?: string): string {
  if (!iso) return EVENT_META.counselingDateDot;
  try {
    return new Date(iso).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).replace(/\//g, '.');
  } catch {
    return EVENT_META.counselingDateDot;
  }
}

function VerificationAndOptionSheet({
  candidate,
  school,
  forceBlankOptionSection = false,
}: {
  candidate: CounselingCandidate;
  school: CounselingSchool | null;
  forceBlankOptionSection?: boolean;
}) {
  const qualRows: Array<{ label: string; key: keyof CounselingCandidate['qualifications'] }> = [
    { label: 'A) Madhyamik', key: 'madhyamik' },
    { label: 'B) Higher secondary', key: 'hs' },
    { label: 'C) Graduation', key: 'graduation' },
    { label: 'D) Training', key: 'training' },
  ];

  const effectiveSchool = forceBlankOptionSection ? null : school;
  const schoolOptedUpper = effectiveSchool ? effectiveSchool.name.toUpperCase() : '';
  const circleOptedUpper = effectiveSchool ? effectiveSchool.circle.toUpperCase() : '';
  const guardianLine = candidate.guardianName
    ? `${candidate.relationType || ''} ${candidate.guardianName}`.trim()
    : '';
  const verifierName = candidate.verifiedByName || '';
  const verifierDesig = candidate.verifiedByDesignation || '';
  const verifiedDateText = candidate.verifiedAt ? formatDateShort(candidate.verifiedAt) : '';

  return (
    <div className="bg-white text-black font-serif leading-snug px-4 sm:px-6 py-3 sm:py-4 print:px-[2mm] print:py-[1mm] print:w-full print:min-h-[280mm] print:flex print:flex-col print:justify-between">
      <div>
        {/* New Official DPSC Letterhead (no Memo No. / Date on Verification & Option Sheet) */}
        <DpscLetterheadHeader showMemoRow={false} />

        {/* Sheet Title & WBBPE Memo Line (main text preserved exactly) */}
        <div className="text-center space-y-0.5 mb-2 print:mb-1.5">
          <p className="text-[13.5px] print:text-[10.5pt] font-bold uppercase tracking-wide">
            VERIFICATION AND OPTION SHEET
          </p>
          <p className="text-[11px] print:text-[8.2pt] underline underline-offset-2 leading-tight max-w-2xl mx-auto">
            Appointment: {EVENT_META.wbbpeMemoLine}
          </p>
        </div>

        {/* Sl. No. 1 to 9 Table */}
        <table className="w-full border-collapse border border-black text-[11.5px] print:text-[8.7pt] print:leading-[1.18]">
          <tbody>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px] text-center font-semibold w-[5%]">1</td>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px] w-[28%]">Name of Candidate:-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px] font-sans font-bold uppercase text-[12px] print:text-[9.2pt]" colSpan={3}>
                {candidate.name}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px] text-center font-semibold">2</td>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px]">S/o, D/o, W/o :-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px] font-sans font-semibold uppercase" colSpan={3}>
                {guardianLine || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px] text-center font-semibold">3</td>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px]">Address (With PIN Code):-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px] font-sans text-[11px] print:text-[8.2pt]" colSpan={3}>
                {candidate.address || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px] text-center font-semibold">4</td>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px]">Contact No.:-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px] font-sans font-semibold tabular-nums" colSpan={3}>
                {candidate.contactNo || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px] text-center font-semibold">5</td>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px]">e-mail address:-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px] font-sans text-[11px] print:text-[8.2pt]" colSpan={3}>
                {candidate.email || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px] text-center font-semibold">6</td>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px]">TET Roll No.:-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px] font-sans font-bold tabular-nums w-[29%]">
                {candidate.roll}
              </td>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px] w-[26%]">
                State Wide Merit Position:
              </td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px] font-sans font-bold tabular-nums text-center w-[12%]">
                {candidate.rank}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px] text-center font-semibold">7</td>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px]">Date of Birth</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px] font-sans font-semibold tabular-nums" colSpan={3}>
                {candidate.dob || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px] text-center font-semibold">8</td>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px]">Category :-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px] font-sans font-bold uppercase" colSpan={3}>
                {candidate.caste}
                {candidate.pwbd === 'YES' ? ' (PwBD)' : ''}
                {candidate.ews === 'YES' ? ' (EWS)' : ''}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px] text-center font-semibold align-top">9</td>
              <td className="border border-black px-2 py-1.5 print:py-[2px] print:px-[5px]" colSpan={4}>
                Educational Qualification (Marks obtained/Total Marks):-
              </td>
            </tr>
          </tbody>
        </table>

        {/* Nested Educational Qualification Marks Table */}
        <table className="w-[82%] border-collapse border-x border-b border-black text-[11px] print:text-[8.3pt] print:leading-[1.16] -mt-[1px]">
          <thead>
            <tr>
              <th className="border border-black px-2 py-1 print:py-[2px] text-left font-normal w-[38%]">Examination</th>
              <th className="border border-black px-2 py-1 print:py-[2px] text-center font-normal w-[22%]">
                Marks Obtained
              </th>
              <th className="border border-black px-2 py-1 print:py-[2px] text-center font-normal w-[20%]">Full Marks</th>
              <th className="border border-black px-2 py-1 print:py-[2px] text-center font-normal w-[20%]">% Scored</th>
            </tr>
          </thead>
          <tbody>
            {qualRows.map((row) => {
              const q = candidate.qualifications[row.key];
              return (
                <tr key={row.key}>
                  <td className="border border-black px-2 py-1.5 print:py-[2px]">{row.label}</td>
                  <td className="border border-black px-2 py-1.5 print:py-[2px] text-center font-sans font-semibold tabular-nums">
                    {q.marksObtained || '\u00A0'}
                  </td>
                  <td className="border border-black px-2 py-1.5 print:py-[2px] text-center font-sans font-semibold tabular-nums">
                    {q.fullMarks || '\u00A0'}
                  </td>
                  <td className="border border-black px-2 py-1.5 print:py-[2px] text-center font-sans font-bold tabular-nums">
                    {q.percent ? `${q.percent}%` : '\u00A0'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Verification Authority Attestation */}
        <div className="mt-2 print:mt-1 pr-2 text-right text-[10.5px] print:text-[8.2pt]">
          (Sl. No. 1 to 9 are checked &amp; verified)
        </div>

        <div className="mt-9 print:mt-5 grid grid-cols-2 gap-10 px-3 text-center text-[11.5px] print:text-[8.8pt]">
          <div>
            <div className="border-t border-black pt-1">
              Full Signature of Candidate with Date
            </div>
            <p className="text-[10px] print:text-[8pt] font-sans text-slate-700 mt-0.5">
              Sl No. {String(candidate.sl).padStart(2, '0')} · Reg: {candidate.reg}
            </p>
          </div>
          <div>
            <div className="border-t border-black pt-1">
              Sign. of Verifying Official with Date
            </div>
            {verifierName ? (
              <p className="text-[11px] print:text-[8pt] font-sans font-bold uppercase text-black mt-0.5">
                {verifierName}
                {verifierDesig ? ` — ${verifierDesig}` : ''}
                {verifiedDateText ? ` (${verifiedDateText})` : ''}
              </p>
            ) : (
              <p className="text-[10px] print:text-[8pt] font-sans text-slate-600 mt-0.5">
                Verification Authority Name: _______________________
              </p>
            )}
          </div>
        </div>

        {/* Double Divider Bar */}
        <div className="mt-4 print:mt-2 border-t-[3px] border-b-[1px] border-black py-1 print:py-[2px] text-center">
          <p className="text-[11.5px] print:text-[9pt] font-bold uppercase tracking-wide">
            TO BE FILLED BY THE CANDIDATE
          </p>
        </div>

        {/* School Option Section (left blank for manual writing when printed from Verification Desk) */}
        <div className="mt-3 print:mt-2 space-y-2.5 print:space-y-1.5 text-[11.5px] print:text-[8.8pt]">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="font-semibold">Name of the School Opted (Block Letter):</span>
            <span className="font-sans font-bold uppercase border-b border-black flex-1 min-w-[200px] min-h-[18px] px-1">
              {schoolOptedUpper ? `${schoolOptedUpper} (${effectiveSchool?.udise})` : '\u00A0'}
            </span>
          </div>
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="font-semibold">Name of the Circle (Block Letter):</span>
            <span className="font-sans font-bold uppercase border-b border-black flex-1 min-w-[200px] min-h-[18px] px-1">
              {circleOptedUpper || '\u00A0'}
            </span>
          </div>

          <p className="pt-1.5 print:pt-1 leading-relaxed print:leading-[1.36] text-justify">
            I,{' '}
            <span className="font-sans font-bold uppercase underline decoration-dotted underline-offset-4 px-1">
              {candidate.name}
            </span>{' '}
            have participated the counseling session organized by North 24 Parganas D.P.S.C on{' '}
            <strong>{EVENT_META.counselingDateDash}</strong> as an empanelled candidate of Special Education Teacher.
            I, voluntarily and with proper consciousness, have selected{' '}
            <span className="font-sans font-bold uppercase border-b border-black px-2 inline-block min-w-[180px] text-center">
              {schoolOptedUpper || '\u00A0'}
            </span>{' '}
            School under{' '}
            <span className="font-sans font-bold uppercase border-b border-black px-2 inline-block min-w-[140px] text-center">
              {circleOptedUpper || '\u00A0'}
            </span>{' '}
            Circle from the School list displayed North 24 Parganas D.P.S.C during the counseling process.
          </p>
        </div>

        <div className="mt-9 print:mt-6 grid grid-cols-2 gap-10 px-3 text-center text-[11.5px] print:text-[8.8pt]">
          <div className="border-t border-black pt-1">
            Full Signature of Candidate with Date
          </div>
          <div className="border-t border-black pt-1">
            Signature of Counseling Officer with Date
          </div>
        </div>
      </div>

      {/* Candidate Copy Detachable Summary (Anchored cleanly to bottom of A4 page) */}
      <div className="mt-5 print:mt-2 pt-2.5 print:pt-1.5 border-t border-dashed border-black pb-1">
        <p className="text-center text-[12px] print:text-[9.2pt] font-bold uppercase tracking-wide mb-2 print:mb-1">
          Candidate Copy
        </p>
        <table className="w-full border-collapse border border-black text-[11.5px] print:text-[8.7pt] print:leading-[1.18]">
          <tbody>
            <tr>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px] w-[38%]">Name:-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px] font-sans font-bold uppercase">
                {candidate.name}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px]">TET Roll No.:-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px] font-sans font-bold tabular-nums">
                {candidate.roll}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px]">Name of the School Allotted:-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px] font-sans font-bold uppercase">
                {schoolOptedUpper || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px]">Name of the Circle:-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2px] print:px-[5px] font-sans font-bold uppercase">
                {circleOptedUpper || '\u00A0'}
              </td>
            </tr>
          </tbody>
        </table>

        <div className="mt-9 print:mt-6 flex justify-end px-4 pb-0.5">
          <div className="w-72 text-center border-t border-black pt-1 text-[11.5px] print:text-[8.8pt] text-black whitespace-nowrap">
            Signature of Counseling Officer with Date
          </div>
        </div>
      </div>
    </div>
  );
}

function CandidateSelfVerificationSheet({
  candidate,
  isBatchPage = false,
}: {
  candidate: CounselingCandidate;
  isBatchPage?: boolean;
}) {
  const qualRows: Array<{ label: string; key: keyof CounselingCandidate['qualifications'] }> = [
    { label: 'A) Madhyamik', key: 'madhyamik' },
    { label: 'B) Higher secondary', key: 'hs' },
    { label: 'C) Graduation', key: 'graduation' },
    { label: 'D) Training', key: 'training' },
  ];

  const guardianLine = candidate.guardianName
    ? `${candidate.relationType || ''} ${candidate.guardianName}`.trim()
    : '';

  return (
    <div
      className={`bg-white text-black font-serif leading-relaxed px-5 sm:px-8 py-4 sm:py-6 print:px-[4mm] print:py-[3mm] print:w-full print:min-h-[282mm] flex flex-col justify-between ${
        isBatchPage ? 'batch-sheet-page' : ''
      }`}
    >
      <div>
        {/* Official DPSC Letterhead (no Memo No. / Date) */}
        <DpscLetterheadHeader showMemoRow={false} />

        {/* Sheet Title & WBBPE Memo Line */}
        <div className="text-center space-y-1.5 mt-2 mb-5 print:mt-2 print:mb-4">
          <p className="text-[16px] print:text-[13pt] font-bold uppercase tracking-wide underline underline-offset-4">
            CANDIDATE SELF VERIFICATION SHEET
          </p>
          <p className="text-[12px] print:text-[9.5pt] leading-snug max-w-2xl mx-auto">
            Appointment: {EVENT_META.wbbpeMemoLine}
          </p>
          <p className="text-[11px] print:text-[8.8pt] font-sans font-semibold text-slate-800 pt-0.5">
            Sl No.: <span className="font-mono font-bold">{String(candidate.sl).padStart(2, '0')}</span>
            {' · '}
            Registration No.: <span className="font-mono font-bold">{candidate.reg}</span>
          </p>
        </div>

        {/* Sl. No. 1 to 9 Candidate Details Table */}
        <table className="w-full border-collapse border border-black text-[13px] print:text-[10.2pt] print:leading-[1.35]">
          <tbody>
            <tr>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px] text-center font-semibold w-[6%]">1</td>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px] w-[30%]">Name of Candidate:-</td>
              <td className="border border-black px-3 py-2.5 print:py-[7px] print:px-[10px] font-sans font-bold uppercase text-[13.5px] print:text-[10.8pt]" colSpan={3}>
                {candidate.name}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px] text-center font-semibold">2</td>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px]">S/o, D/o, W/o :-</td>
              <td className="border border-black px-3 py-2.5 print:py-[7px] print:px-[10px] font-sans font-semibold uppercase" colSpan={3}>
                {guardianLine || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px] text-center font-semibold">3</td>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px]">Address (With PIN Code):-</td>
              <td className="border border-black px-3 py-2.5 print:py-[7px] print:px-[10px] font-sans text-[12px] print:text-[9.6pt]" colSpan={3}>
                {candidate.address || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px] text-center font-semibold">4</td>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px]">Contact No.:-</td>
              <td className="border border-black px-3 py-2.5 print:py-[7px] print:px-[10px] font-sans font-semibold tabular-nums" colSpan={3}>
                {candidate.contactNo || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px] text-center font-semibold">5</td>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px]">e-mail address:-</td>
              <td className="border border-black px-3 py-2.5 print:py-[7px] print:px-[10px] font-sans text-[12px] print:text-[9.6pt]" colSpan={3}>
                {candidate.email || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px] text-center font-semibold">6</td>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px]">TET Roll No.:-</td>
              <td className="border border-black px-3 py-2.5 print:py-[7px] print:px-[10px] font-sans font-bold tabular-nums w-[26%]">
                {candidate.roll}
              </td>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px] w-[26%]">
                State Wide Merit Position:
              </td>
              <td className="border border-black px-3 py-2.5 print:py-[7px] print:px-[8px] font-sans font-bold tabular-nums text-center w-[12%]">
                {candidate.rank}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px] text-center font-semibold">7</td>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px]">Date of Birth</td>
              <td className="border border-black px-3 py-2.5 print:py-[7px] print:px-[10px] font-sans font-semibold tabular-nums" colSpan={3}>
                {candidate.dob || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px] text-center font-semibold">8</td>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px]">Category :-</td>
              <td className="border border-black px-3 py-2.5 print:py-[7px] print:px-[10px] font-sans font-bold uppercase" colSpan={3}>
                {candidate.caste}
                {candidate.pwbd === 'YES' ? ' (PwBD)' : ''}
                {candidate.ews === 'YES' ? ' (EWS)' : ''}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px] text-center font-semibold align-top">9</td>
              <td className="border border-black px-2.5 py-2.5 print:py-[7px] print:px-[8px]" colSpan={4}>
                Educational Qualification (Marks obtained/Total Marks):-
              </td>
            </tr>
          </tbody>
        </table>

        {/* Educational Qualification Marks Table */}
        <table className="w-[88%] border-collapse border-x border-b border-black text-[12.5px] print:text-[9.8pt] print:leading-[1.3] -mt-[1px]">
          <thead>
            <tr>
              <th className="border border-black px-3 py-2 print:py-[6px] text-left font-bold w-[38%]">Examination</th>
              <th className="border border-black px-3 py-2 print:py-[6px] text-center font-bold w-[22%]">Marks Obtained</th>
              <th className="border border-black px-3 py-2 print:py-[6px] text-center font-bold w-[20%]">Full Marks</th>
              <th className="border border-black px-3 py-2 print:py-[6px] text-center font-bold w-[20%]">% Scored</th>
            </tr>
          </thead>
          <tbody>
            {qualRows.map((row) => {
              const q = candidate.qualifications[row.key];
              return (
                <tr key={row.key}>
                  <td className="border border-black px-3 py-2.5 print:py-[7px]">{row.label}</td>
                  <td className="border border-black px-3 py-2.5 print:py-[7px] text-center font-sans font-semibold tabular-nums">
                    {q.marksObtained || '\u00A0'}
                  </td>
                  <td className="border border-black px-3 py-2.5 print:py-[7px] text-center font-sans font-semibold tabular-nums">
                    {q.fullMarks || '\u00A0'}
                  </td>
                  <td className="border border-black px-3 py-2.5 print:py-[7px] text-center font-sans font-bold tabular-nums">
                    {q.percent ? `${q.percent}%` : '\u00A0'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Self Declaration */}
        <p className="mt-7 print:mt-6 text-[13px] print:text-[10.2pt] leading-relaxed text-justify">
          I hereby declare that the particulars stated above in Sl. No. 1 to 9 are true, complete and correct
          to the best of my knowledge and belief, and have been verified by me with my original testimonials
          and documents. I understand that if any discrepancy is detected at any stage, my candidature/appointment
          shall be liable to cancellation.
        </p>
      </div>

      {/* ONLY Signature of the Candidate */}
      <div className="pt-16 print:pt-14 pb-4 flex justify-end px-4">
        <div className="w-80 text-center">
          <div className="border-t border-black pt-1.5 text-[13px] print:text-[10.4pt] font-bold">
            Full Signature of Candidate with Date
          </div>
          <p className="text-[11px] print:text-[8.8pt] font-sans text-slate-700 mt-1">
            Name: <span className="font-bold uppercase">{candidate.name}</span>
          </p>
          <p className="text-[10.5px] print:text-[8.5pt] font-sans text-slate-600">
            Sl No. {String(candidate.sl).padStart(2, '0')} · TET Roll: {candidate.roll}
          </p>
        </div>
      </div>
    </div>
  );
}

export function SelfVerificationPrintModal({
  open,
  candidates,
  title,
  onClose,
  onPrinted,
}: {
  open: boolean;
  candidates: CounselingCandidate[];
  title?: string;
  onClose: () => void;
  onPrinted?: (printedCandidates: CounselingCandidate[]) => void;
}) {
  if (!open || candidates.length === 0) return null;

  const isBatch = candidates.length > 1;
  const ordered = [...candidates].sort((a, b) => a.sl - b.sl);

  const handlePrint = () => {
    try {
      onPrinted?.(ordered);
    } catch {
      // Never block printing if audit logging fails
    }
    window.setTimeout(() => {
      window.print();
    }, 80);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Candidate Self Verification Sheet Print Preview"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 flex flex-col items-center"
    >
      <style>{`
        @media print {
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            width: 210mm !important;
            height: auto !important;
            background: #ffffff !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          body > *:not(#counseling-batch-print-portal) {
            display: none !important;
          }
          #counseling-batch-print-portal, #counseling-batch-print-portal * {
            box-sizing: border-box !important;
          }
          #counseling-batch-print-portal {
            display: block !important;
            position: static !important;
            width: 100% !important;
            max-width: 198mm !important;
            margin: 0 auto !important;
            padding: 0 !important;
            background: #ffffff !important;
          }
          #counseling-batch-print-portal .batch-sheet-page {
            page-break-after: always !important;
            break-after: page !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          #counseling-batch-print-portal .batch-sheet-page:last-child {
            page-break-after: auto !important;
            break-after: auto !important;
          }
          @page {
            size: A4 portrait;
            margin: 4mm 6mm;
          }
        }
      `}</style>

      <div className="w-full max-w-4xl bg-slate-100 rounded-2xl border border-slate-300 shadow-2xl overflow-hidden my-auto">
        <div className="bg-slate-950 text-white px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b-2 border-orange-600">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
              {isBatch
                ? `Batch PDF · ${ordered.length} A4 Pages (1 Candidate per Page)`
                : `Pre-Verification Print · Sl No. ${String(ordered[0].sl).padStart(2, '0')}`}
            </p>
            <h3 className="text-sm sm:text-base font-extrabold truncate">
              {title || (isBatch ? `All ${ordered.length} Candidate Self Verification Sheets` : `Candidate Self Verification Sheet — ${ordered[0].name}`)}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer transition-colors"
            >
              <Printer className="size-4" />
              {isBatch ? `Print / Save PDF (${ordered.length} Pages)` : 'Print Sheet (A4)'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close self verification print modal"
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        <div className="p-3 sm:p-5 overflow-y-auto max-h-[80vh] space-y-6">
          {ordered.map((cand) => (
            <div
              key={cand.sl}
              className="bg-white shadow-sm rounded-lg border border-slate-300 mx-auto max-w-[210mm] overflow-hidden"
            >
              <CandidateSelfVerificationSheet candidate={cand} />
            </div>
          ))}
        </div>
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <div id="counseling-batch-print-portal" className="hidden">
            {ordered.map((cand) => (
              <CandidateSelfVerificationSheet
                key={cand.sl}
                candidate={cand}
                isBatchPage={isBatch}
              />
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}

function AppointmentLetterDefaultBody({
  candidate,
  school,
  endorsementMemoText,
  dateText,
  showChairmanSignature = true,
}: {
  candidate: CounselingCandidate;
  school: CounselingSchool;
  endorsementMemoText: string;
  dateText: string;
  showChairmanSignature?: boolean;
}) {
  const honorific = candidate.gender === 'MALE' ? 'Sri' : 'Smt.';
  const relationPhrase = formatRelationWords(candidate.relationType, candidate.gender);
  const guardianName = candidate.guardianName || '______________________';
  const candidateAddress = (candidate.address || '').trim().replace(/\.+$/, '');

  return (
    <div className="space-y-4 print:space-y-3">
      {/* Title */}
      <h3 className="text-center text-[15.5px] print:text-[12.8pt] font-bold uppercase underline underline-offset-4 tracking-wide pt-1 pb-0.5 print:pt-1.5 print:pb-1">
        OFFICE MEMORANDUM
      </h3>

      {/* Body Paragraph 1 */}
      <p className="text-justify leading-[1.72] print:leading-[1.48]">
        In terms of the West Bengal Primary School Special Education Teachers Recruitment Rules, 2025,
        framed under the provisions of the West Bengal Primary Education Act, 1973,{' '}
        <strong>{honorific} {candidate.name}</strong>, {relationPhrase}{' '}
        <strong>{guardianName}</strong>, duly recommended by the West Bengal Board of Primary Education
        (vide Memo No. {EVENT_META.wbbpeMemoShort}) under <strong>{candidate.caste}</strong> category as
        trained candidate is hereby appointed to the post of Special Education Teacher of{' '}
        <strong>{school.name}</strong> under{' '}
        <strong>{school.circle}</strong> Circle in the Scale of Pay Rs. 7,100/- - 37,600/- (PB-3) + Grade
        Pay Rs. 3,600/- under ROPA 2009, corresponding to the revised Pay under ROPA 2019 in the Pay Level
        – 9 and Cell – 1 plus usual allowance as admissible under Rules with effect from the date of which
        he/ she joins the post.
      </p>

      {/* Body Paragraph 2 */}
      <p className="text-justify leading-[1.72] print:leading-[1.48]">
        The appointment letter will be treated as cancelled automatically if he/ she fails to join the
        post within 15 working days from the date of issue of this Memo. This appointment letter also be
        automatically become null and void if any lapses or discrepancies are detected by the authority
        after joining the said post, in respect of age, qualification, certificate or other documents,
        etc. relating to such appointment.
      </p>

      {/* Signature 1 (Sd/- removed per DPSC request) */}
      <div className={`flex justify-end pr-2 ${showChairmanSignature ? 'pt-2 print:pt-1.5' : 'pt-11 print:pt-10'}`}>
        <div className="text-center w-80 space-y-0.5 text-[13.5px] print:text-[10.2pt]">
          {showChairmanSignature && (
            <img
              src={CHAIRMAN_SIGNATURE_SRC}
              alt="Signature of Chairman, North 24 Parganas District Primary School Council"
              className="chairman-sig-img mx-auto h-12 print:h-[12.5mm] w-auto object-contain mix-blend-multiply -mb-1 select-none pointer-events-none"
            />
          )}
          <p className="font-bold">Chairman</p>
          <p className="font-bold leading-snug">North 24 Parganas District Primary School Council</p>
        </div>
      </div>

      {/* Endorsement Memo (By Memo) & Dated */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[13.5px] print:text-[10.5pt] font-bold pt-4 print:pt-3.5">
        <p>
          Memo No.{' '}
          <span className="font-mono">{endorsementMemoText}</span>
        </p>
        <p>
          Dated:{' '}
          <span className="font-mono">{dateText}</span>
        </p>
      </div>

      {/* Copy Forwarded 1 to 7 */}
      <div className="space-y-2 print:space-y-1.5 text-[13px] print:text-[9.6pt] leading-[1.58] print:leading-[1.38]">
        <p>Copy forwarded for information and necessary action to:-</p>
        <ol className="list-decimal pl-6 space-y-1.5 print:space-y-[4px] text-justify">
          <li>
            The Commissioner of School Education, Directorate of School Education, Govt. of West Bengal,
            BikashBhavan, 7<sup>th</sup> Floor, Salt Lake, Kolkata – 700 091.
          </li>
          <li>
            The Secretary, West Bengal Board of Primary Education, DK – 7/1, Sector – II, Salt Lake,
            Kolkata – 700091.
          </li>
          <li>
            The District Inspector of Schools (PE), North 24 Parganas.
          </li>
          <li>
            The Sub-Inspector of Schools, <strong>{school.circle}</strong> Circle. He/ She is requested
            to verify carefully the original certificates in regard to teacher’s qualification, age and
            other testimonials of the new appointee before accepting his/ her joining report and drawal
            of his/ her first salary bill. He/ She is also requested to submit a copy of the joining
            report of the teacher and an attested copy of his/ her qualification i.e. Marksheet/
            Certificate alongwith the said bill.
          </li>
          <li>
            The H.T./ TIC, <strong>{school.name}</strong>.
          </li>
          <li>
            <strong>{honorific} {candidate.name}</strong>
            {candidateAddress ? `, ${candidateAddress}` : ''}. He/ She is instructed to join the post as
            per order above within 15 working days from the date of issue of this memo and to submit his/
            her joining report to the Sub-Inspector of Schools of the Circle concerned through proper
            channel.
          </li>
          <li>Office Copy.</li>
        </ol>
      </div>

      {/* Signature 2 */}
      <div className={`flex justify-end pr-2 pb-1 ${showChairmanSignature ? 'pt-2 print:pt-1.5' : 'pt-10 print:pt-10'}`}>
        <div className="text-center w-80 space-y-0.5 text-[13.5px] print:text-[10.2pt]">
          {showChairmanSignature && (
            <img
              src={CHAIRMAN_SIGNATURE_SRC}
              alt="Signature of Chairman, North 24 Parganas District Primary School Council"
              className="chairman-sig-img mx-auto h-12 print:h-[12.5mm] w-auto object-contain mix-blend-multiply -mb-1 select-none pointer-events-none"
            />
          )}
          <p className="font-bold">Chairman</p>
          <p className="font-bold leading-snug">North 24 Parganas District Primary School Council</p>
        </div>
      </div>
    </div>
  );
}

export function OfficeMemorandumAppointmentLetter({
  candidate,
  school,
  memoNo,
  letterDate,
  showChairmanSignature = true,
  customHtml,
  isEditing = false,
  bodyRef,
  editorRef,
  onEditorInput,
}: {
  candidate: CounselingCandidate;
  school: CounselingSchool;
  memoNo: string;
  letterDate: string;
  showChairmanSignature?: boolean;
  customHtml?: string | null;
  isEditing?: boolean;
  bodyRef?: React.RefObject<HTMLDivElement | null>;
  editorRef?: React.RefObject<HTMLDivElement | null>;
  onEditorInput?: () => void;
}) {
  const copyForwardCount = 7;
  const trimmedMemo = memoNo.trim();
  const memoText = trimmedMemo || '__________________';
  const baseMemo = trimmedMemo.replace(/\/+$/, '');
  const endorsementMemoText = baseMemo
    ? baseMemo.endsWith(`/1(${copyForwardCount})`)
      ? baseMemo
      : `${baseMemo}/1(${copyForwardCount})`
    : '__________________';
  const dateText = letterDate.trim() || EVENT_META.counselingDateDot;

  return (
    <div className="bg-white text-black font-serif leading-[1.6] px-5 sm:px-8 py-4 sm:py-6 text-[13.8px] print:min-h-0 print:px-[3mm] print:py-[1mm] print:text-[10.4pt] print:leading-[1.46] flex flex-col">
      {/* New Official DPSC Letterhead (Memo No. & Date sit directly below horizontal rule) */}
      <DpscLetterheadHeader memoText={memoText} dateText={dateText} />

      {isEditing ? (
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={onEditorInput}
          spellCheck
          aria-label="Editable Appointment Letter content"
          className={`rounded-md border-2 border-dashed border-sky-500 bg-sky-50/20 px-3 py-2 outline-none focus:border-sky-600 focus:bg-white transition-colors ${showChairmanSignature ? '' : '[&_.chairman-sig-img]:hidden'}`}
        />
      ) : customHtml !== null && customHtml !== undefined ? (
        <div
          ref={bodyRef}
          className={showChairmanSignature ? '' : '[&_.chairman-sig-img]:hidden'}
          dangerouslySetInnerHTML={{ __html: customHtml }}
        />
      ) : (
        <div ref={bodyRef}>
          <AppointmentLetterDefaultBody
            candidate={candidate}
            school={school}
            endorsementMemoText={endorsementMemoText}
            dateText={dateText}
            showChairmanSignature={showChairmanSignature}
          />
        </div>
      )}
    </div>
  );
}

export function CounselingDocumentsModal({
  open,
  initialTab = 'form',
  candidate,
  school,
  allowAppointmentLetter = true,
  forceBlankOptionSection = false,
  onClose,
  onSaveAppointmentDetails,
  onPrinted,
}: {
  open: boolean;
  initialTab?: CounselingDocTab;
  candidate: CounselingCandidate | null;
  school: CounselingSchool | null;
  allowAppointmentLetter?: boolean;
  forceBlankOptionSection?: boolean;
  onClose: () => void;
  onSaveAppointmentDetails?: (payload: {
    sl: number;
    appointmentMemoNo: string;
    appointmentDate: string;
    joiningDeadline: string;
    markIssued: boolean;
  }) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string } | void;
  onPrinted?: (docKind: 'sheet' | 'letter', candidate: CounselingCandidate, school: CounselingSchool | null) => void;
}) {
  const [activeTab, setActiveTab] = useState<CounselingDocTab>(initialTab);
  const [memoNo, setMemoNo] = useState('');
  const [letterDate, setLetterDate] = useState<string>(EVENT_META.counselingDateDot);
  const [memoError, setMemoError] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isEditingLetter, setIsEditingLetter] = useState(false);
  const [customLetterHtml, setCustomLetterHtml] = useState<string | null>(null);
  const [showChairmanSignature, setShowChairmanSignature] = useState<boolean>(true);
  const lastSyncKeyRef = useRef<string>('');
  const letterBodyRef = useRef<HTMLDivElement | null>(null);
  const letterEditorRef = useRef<HTMLDivElement | null>(null);
  const pendingSeedHtmlRef = useRef<string | null>(null);

  const canOpenLetter = Boolean(allowAppointmentLetter && school);
  const candidateSl = candidate?.sl ?? null;

  useEffect(() => {
    if (!open || !candidate) {
      lastSyncKeyRef.current = '';
      return;
    }
    const syncKey = `${candidateSl ?? ''}:${initialTab}:${canOpenLetter ? '1' : '0'}:${forceBlankOptionSection ? '1' : '0'}`;
    if (lastSyncKeyRef.current === syncKey) return;
    const isSameCandidate = lastSyncKeyRef.current.startsWith(`${candidateSl ?? ''}:`);
    lastSyncKeyRef.current = syncKey;

    setActiveTab(initialTab === 'letter' && canOpenLetter && !forceBlankOptionSection ? 'letter' : 'form');
    if (!isSameCandidate) {
      setMemoNo(getMemoSuffix(candidate.appointmentMemoNo));
      setLetterDate(candidate.appointmentDate || EVENT_META.counselingDateDot);
      setMemoError('');
      setSavedNotice(false);
      setIsEditingLetter(false);
      setCustomLetterHtml(null);
      pendingSeedHtmlRef.current = null;
    }
  }, [open, candidateSl, initialTab, canOpenLetter, forceBlankOptionSection, candidate]);

  useEffect(() => {
    if (isEditingLetter && letterEditorRef.current && pendingSeedHtmlRef.current !== null) {
      letterEditorRef.current.innerHTML = pendingSeedHtmlRef.current;
      pendingSeedHtmlRef.current = null;
      letterEditorRef.current.focus();
    }
  }, [isEditingLetter]);

  if (!open || !candidate) return null;

  const enterLetterEditMode = () => {
    const seed = customLetterHtml ?? letterBodyRef.current?.innerHTML ?? '';
    pendingSeedHtmlRef.current = sanitizeEditableHtml(seed);
    setIsEditingLetter(true);
  };

  const commitLetterEdits = () => {
    if (letterEditorRef.current) {
      setCustomLetterHtml(sanitizeEditableHtml(letterEditorRef.current.innerHTML));
    }
    setIsEditingLetter(false);
  };

  const handleEditorInput = () => {
    if (letterEditorRef.current) {
      setCustomLetterHtml(sanitizeEditableHtml(letterEditorRef.current.innerHTML));
    }
  };

  const handleResetLetterText = () => {
    setIsEditingLetter(false);
    setCustomLetterHtml(null);
    pendingSeedHtmlRef.current = null;
  };

  const applyFormatCommand = (command: string) => {
    if (!isEditingLetter || !letterEditorRef.current) return;
    letterEditorRef.current.focus();
    try {
      document.execCommand(command, false);
      setCustomLetterHtml(sanitizeEditableHtml(letterEditorRef.current.innerHTML));
    } catch {
      // Ignore unsupported execCommand calls gracefully
    }
  };

  const fullMemoNo = buildFullMemo(memoNo);

  const handleSaveLetterMeta = async (markIssued: boolean): Promise<boolean> => {
    if (!onSaveAppointmentDetails) return true;
    const trimmedMemo = fullMemoNo;
    const trimmedDate = letterDate.trim();
    if (!trimmedMemo) {
      setMemoError(`Please enter the memo serial/number after ${APPOINTMENT_MEMO_PREFIX} before saving or printing.`);
      return false;
    }
    if (!trimmedDate) {
      setMemoError('Please enter the Appointment Letter Date.');
      return false;
    }
    setMemoError('');
    setSavedNotice(false);
    setSaving(true);
    try {
      const res = await onSaveAppointmentDetails({
        sl: candidate.sl,
        appointmentMemoNo: trimmedMemo,
        appointmentDate: trimmedDate,
        joiningDeadline: 'within 15 working days from the date of issue of this Memo',
        markIssued,
      });
      if (res && res.ok === false) {
        setMemoError(res.error || 'Could not save Appointment Letter details to the cloud database. Please try again.');
        return false;
      }
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 4000);
      return true;
    } catch (err) {
      setMemoError(
        err instanceof Error
          ? `Save failed: ${err.message}`
          : 'Could not save Appointment Letter details. Check Admin permissions and connection.'
      );
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handlePrint = async (withSignatureOverride?: boolean) => {
    if (saving) return;
    const isLetterPrint = activeTab === 'letter' && canOpenLetter && !forceBlankOptionSection;
    if (isLetterPrint && typeof withSignatureOverride === 'boolean') {
      setShowChairmanSignature(withSignatureOverride);
    }
    if (isEditingLetter) {
      commitLetterEdits();
    }
    if (isLetterPrint) {
      const ok = await handleSaveLetterMeta(true);
      if (!ok) return;
    }
    try {
      onPrinted?.(
        isLetterPrint ? 'letter' : 'sheet',
        candidate,
        school
      );
    } catch {
      // Never block printing if audit logging fails
    }
    window.setTimeout(() => {
      window.print();
    }, 150);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Official Verification, Option Sheet and Appointment Order"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 flex flex-col items-center"
    >
      <style>{`
        @media print {
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            width: 210mm !important;
            height: auto !important;
            background: #ffffff !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          body > *:not(#counseling-print-portal) {
            display: none !important;
          }
          #counseling-print-portal, #counseling-print-portal * {
            box-sizing: border-box !important;
          }
          #counseling-print-portal {
            display: block !important;
            position: static !important;
            width: 100% !important;
            max-width: 198mm !important;
            margin: 0 auto !important;
            padding: 0 !important;
            background: #ffffff !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            page-break-after: avoid !important;
          }
          .no-print-counseling {
            display: none !important;
          }
          @page {
            size: A4 portrait;
            margin: 4mm 6mm;
          }
        }
      `}</style>

      <div className="w-full max-w-4xl bg-slate-100 rounded-2xl border border-slate-300 shadow-2xl overflow-hidden my-auto">
        {/* Top Modal Controls (Hidden on Print) */}
        <div className="no-print-counseling bg-slate-950 text-white px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b-2 border-orange-600">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
              Official Form · Sl No. {String(candidate.sl).padStart(2, '0')} — {candidate.name}
            </p>
            <h3 className="text-sm sm:text-base font-extrabold truncate">
              {forceBlankOptionSection || !school
                ? 'Verification Sheet (Option section blank for candidate handwriting)'
                : `${school.name} (${school.circle} Circle)`}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canOpenLetter && !forceBlankOptionSection && (
              <div className="flex items-center gap-1 p-1 bg-slate-800 rounded-lg border border-slate-700">
                <button
                  type="button"
                  onClick={() => {
                    if (isEditingLetter) commitLetterEdits();
                    setActiveTab('form');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                    activeTab === 'form'
                      ? 'bg-orange-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <FileText className="size-3.5" />
                  Verification &amp; Option Sheet
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('letter')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                    activeTab === 'letter'
                      ? 'bg-orange-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Award className="size-3.5" />
                  Appointment Letter
                </button>
              </div>
            )}

            {activeTab === 'form' || !canOpenLetter || forceBlankOptionSection ? (
              <button
                type="button"
                onClick={() => void handlePrint()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-800 disabled:opacity-80 text-white text-xs font-bold cursor-pointer disabled:cursor-wait transition-colors"
              >
                {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Printer className="size-3.5" />}
                Print Sheet (A4)
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void handlePrint(true)}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-800 disabled:opacity-80 text-white text-xs font-extrabold cursor-pointer disabled:cursor-wait transition-colors"
                >
                  {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Printer className="size-3.5" />}
                  {saving ? 'Saving...' : 'Print With Signature'}
                </button>
                <button
                  type="button"
                  onClick={() => void handlePrint(false)}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 border border-slate-500 disabled:opacity-80 text-white text-xs font-bold cursor-pointer disabled:cursor-wait transition-colors"
                >
                  <Printer className="size-3.5" />
                  Print Without Signature
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close document modal"
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Appointment Order Memo/Date Bar + Word-Like Manual Edit Controls (Only on Letter Tab, Hidden on Print) */}
        {activeTab === 'letter' && canOpenLetter && !forceBlankOptionSection && (
          <div className="no-print-counseling bg-amber-50 border-b border-amber-300 px-4 sm:px-6 py-3 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-6">
                <label className="block text-[11px] font-bold uppercase tracking-wide text-amber-950 mb-1">
                  Appointment Memo No. * <span className="font-normal normal-case text-amber-800">(Prefix auto-added)</span>
                </label>
                <div className="flex items-stretch rounded-lg border border-amber-400 bg-white overflow-hidden focus-within:border-orange-600">
                  <span className="inline-flex items-center px-2.5 bg-amber-100 border-r border-amber-300 font-mono text-xs sm:text-sm font-extrabold text-amber-950 whitespace-nowrap select-none">
                    {APPOINTMENT_MEMO_PREFIX}
                  </span>
                  <input
                    type="text"
                    value={memoNo}
                    onChange={(e) => {
                      const val = e.target.value;
                      const stripped = val.toUpperCase().startsWith(APPOINTMENT_MEMO_PREFIX)
                        ? val.slice(APPOINTMENT_MEMO_PREFIX.length)
                        : val;
                      setMemoNo(stripped.replace(/^\/+/, ''));
                      setMemoError('');
                    }}
                    placeholder={`e.g. ${String(candidate.sl).padStart(3, '0')}`}
                    className="flex-1 min-w-0 px-2.5 py-2 bg-white focus:outline-none font-mono text-xs sm:text-sm font-bold text-slate-950"
                  />
                </div>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-bold uppercase tracking-wide text-amber-950 mb-1">
                  Dated *
                </label>
                <input
                  type="text"
                  value={letterDate}
                  onChange={(e) => {
                    setLetterDate(e.target.value);
                    setMemoError('');
                  }}
                  placeholder="28.12.2026"
                  className="w-full px-3 py-2 rounded-lg border border-amber-400 bg-white focus:border-orange-600 focus:outline-none font-mono text-xs sm:text-sm font-bold text-slate-950"
                />
              </div>
              <div className="sm:col-span-3">
                <button
                  type="button"
                  onClick={() => void handleSaveLetterMeta(false)}
                  disabled={saving}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-600 text-white text-xs font-bold cursor-pointer disabled:cursor-wait"
                >
                  {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                  {saving ? 'Saving...' : 'Save Memo No.'}
                </button>
              </div>
            </div>

            {/* Chairman Signature Option Toggle (Preview + Print) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-amber-200">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-amber-950">
                  Chairman Signature:
                </span>
                <button
                  type="button"
                  onClick={() => setShowChairmanSignature(true)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-extrabold border cursor-pointer transition-colors ${
                    showChairmanSignature
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-700 border-amber-300 hover:bg-amber-100'
                  }`}
                >
                  With Chairman Signature
                </button>
                <button
                  type="button"
                  onClick={() => setShowChairmanSignature(false)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-extrabold border cursor-pointer transition-colors ${
                    !showChairmanSignature
                      ? 'bg-slate-900 text-amber-300 border-slate-900'
                      : 'bg-white text-slate-700 border-amber-300 hover:bg-amber-100'
                  }`}
                >
                  Without Signature
                </button>
              </div>
              <span className="text-[11px] font-semibold text-amber-900">
                {showChairmanSignature
                  ? 'Preview & download include Chairman signature.'
                  : 'Blank space kept for manual signature.'}
              </span>
            </div>

            {/* Word-Like Manual Edit Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-amber-200">
              <div className="flex flex-wrap items-center gap-2">
                {!isEditingLetter ? (
                  <button
                    type="button"
                    onClick={enterLetterEditMode}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold cursor-pointer transition-colors"
                  >
                    <PencilLine className="size-3.5" />
                    Edit Letter Like Word
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={commitLetterEdits}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer transition-colors"
                  >
                    <Check className="size-3.5" />
                    Done Editing
                  </button>
                )}

                {isEditingLetter && (
                  <div className="flex flex-wrap items-center gap-1 bg-white border border-slate-300 rounded-lg p-1">
                    <button
                      type="button"
                      title="Bold"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyFormatCommand('bold')}
                      className="p-1.5 rounded hover:bg-slate-100 text-slate-800 cursor-pointer"
                    >
                      <Bold className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Italic"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyFormatCommand('italic')}
                      className="p-1.5 rounded hover:bg-slate-100 text-slate-800 cursor-pointer"
                    >
                      <Italic className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Underline"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyFormatCommand('underline')}
                      className="p-1.5 rounded hover:bg-slate-100 text-slate-800 cursor-pointer"
                    >
                      <Underline className="size-3.5" />
                    </button>
                    <span className="w-px h-4 bg-slate-300 mx-0.5" />
                    <button
                      type="button"
                      title="Align Left"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyFormatCommand('justifyLeft')}
                      className="p-1.5 rounded hover:bg-slate-100 text-slate-800 cursor-pointer"
                    >
                      <AlignLeft className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Align Center"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyFormatCommand('justifyCenter')}
                      className="p-1.5 rounded hover:bg-slate-100 text-slate-800 cursor-pointer"
                    >
                      <AlignCenter className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Justify"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyFormatCommand('justifyFull')}
                      className="p-1.5 rounded hover:bg-slate-100 text-slate-800 cursor-pointer"
                    >
                      <AlignJustify className="size-3.5" />
                    </button>
                    <span className="w-px h-4 bg-slate-300 mx-0.5" />
                    <button
                      type="button"
                      title="Undo"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyFormatCommand('undo')}
                      className="p-1.5 rounded hover:bg-slate-100 text-slate-800 cursor-pointer"
                    >
                      <Undo2 className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Redo"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyFormatCommand('redo')}
                      className="p-1.5 rounded hover:bg-slate-100 text-slate-800 cursor-pointer"
                    >
                      <Redo2 className="size-3.5" />
                    </button>
                  </div>
                )}

                {customLetterHtml !== null && (
                  <button
                    type="button"
                    onClick={handleResetLetterText}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    <RotateCcw className="size-3.5" />
                    Reset to Auto Text
                  </button>
                )}
              </div>

              <p className="text-[11px] font-semibold text-amber-900">
                {isEditingLetter
                  ? 'Click anywhere inside the dashed blue box below to edit text manually before printing.'
                  : customLetterHtml !== null
                    ? 'Manual edits applied — Print will use your edited letter.'
                    : 'Need a correction? Click "Edit Letter Like Word" to edit manually.'}
              </p>
            </div>

            {memoError && (
              <p className="text-xs font-bold text-red-800 bg-red-50 border border-red-300 rounded-lg px-3 py-2 flex items-start gap-2">
                <AlertTriangle className="size-4 shrink-0 mt-0.5 text-red-700" />
                <span>{memoError}</span>
              </p>
            )}
            {savedNotice && (
              <p className="text-xs font-bold text-emerald-800 inline-flex items-center gap-1">
                <CheckCircle2 className="size-3.5" />
                Appointment Letter Memo No. &amp; Date saved to live database.
              </p>
            )}
          </div>
        )}

        {/* Printable Document Area (On-screen A4 preview) */}
        <div className="p-3 sm:p-5 overflow-y-auto max-h-[78vh]">
          <div id="counseling-print-sheet" className="bg-white shadow-sm rounded-lg border border-slate-200 mx-auto max-w-[210mm]">
            {activeTab === 'form' || !school || forceBlankOptionSection ? (
              <VerificationAndOptionSheet
                candidate={candidate}
                school={school}
                forceBlankOptionSection={forceBlankOptionSection}
              />
            ) : (
              <OfficeMemorandumAppointmentLetter
                candidate={candidate}
                school={school}
                memoNo={fullMemoNo || `${APPOINTMENT_MEMO_PREFIX}______`}
                letterDate={letterDate}
                showChairmanSignature={showChairmanSignature}
                customHtml={customLetterHtml}
                isEditing={isEditingLetter}
                bodyRef={letterBodyRef}
                editorRef={letterEditorRef}
                onEditorInput={handleEditorInput}
              />
            )}
          </div>
        </div>
      </div>

      {/* Dedicated Print-Only Portal: ensures ONLY 1 clean full A4 page ever prints (zero blank trailing pages) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div id="counseling-print-portal" className="hidden">
            {activeTab === 'form' || !school || forceBlankOptionSection ? (
              <VerificationAndOptionSheet
                candidate={candidate}
                school={school}
                forceBlankOptionSection={forceBlankOptionSection}
              />
            ) : (
              <OfficeMemorandumAppointmentLetter
                candidate={candidate}
                school={school}
                memoNo={fullMemoNo || `${APPOINTMENT_MEMO_PREFIX}______`}
                letterDate={letterDate}
                showChairmanSignature={showChairmanSignature}
                customHtml={customLetterHtml}
              />
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
