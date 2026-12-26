import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Award, CheckCircle2, FileText, Loader2, Printer, Save, X } from 'lucide-react';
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
    <div className="bg-white text-black font-serif leading-snug px-4 sm:px-7 py-4 sm:py-5 print:px-[4mm] print:py-[2mm] print:w-full print:min-h-[268mm] print:flex print:flex-col print:justify-between">
      <div>
        {/* Header matching uploaded VERIFICATION AND OPTION SHEET PDF */}
        <div className="text-center space-y-0.5 mb-2.5 print:mb-1.5">
          <h2 className="text-[17px] sm:text-[19px] print:text-[15.5pt] font-bold tracking-wide uppercase leading-tight">
            {EVENT_META.councilEn}
          </h2>
          <p className="text-[12px] print:text-[9.5pt] font-bold uppercase tracking-wide">
            {EVENT_META.officeAddress}
          </p>
          <p className="text-[13px] print:text-[10.5pt] font-bold uppercase tracking-wide pt-0.5">
            VERIFICATION AND OPTION SHEET
          </p>
          <p className="text-[11px] print:text-[8.5pt] underline underline-offset-2 leading-tight pt-0.5 max-w-2xl mx-auto">
            Appointment: {EVENT_META.wbbpeMemoLine}
          </p>
        </div>

        {/* Sl. No. 1 to 9 Table */}
        <table className="w-full border-collapse border border-black text-[11.5px] print:text-[9pt] print:leading-[1.22]">
          <tbody>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px] text-center font-semibold w-[5%]">1</td>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px] w-[28%]">Name of Candidate:-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px] font-sans font-bold uppercase text-[12px] print:text-[9.5pt]" colSpan={3}>
                {candidate.name}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px] text-center font-semibold">2</td>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px]">S/o, D/o, W/o :-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px] font-sans font-semibold uppercase" colSpan={3}>
                {guardianLine || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px] text-center font-semibold">3</td>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px]">Address (With PIN Code):-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px] font-sans text-[11px] print:text-[8.5pt]" colSpan={3}>
                {candidate.address || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px] text-center font-semibold">4</td>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px]">Contact No.:-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px] font-sans font-semibold tabular-nums" colSpan={3}>
                {candidate.contactNo || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px] text-center font-semibold">5</td>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px]">e-mail address:-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px] font-sans text-[11px] print:text-[8.5pt]" colSpan={3}>
                {candidate.email || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px] text-center font-semibold">6</td>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px]">TET Roll No.:-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px] font-sans font-bold tabular-nums w-[29%]">
                {candidate.roll}
              </td>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px] w-[26%]">
                State Wide Merit Position:
              </td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px] font-sans font-bold tabular-nums text-center w-[12%]">
                {candidate.rank}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px] text-center font-semibold">7</td>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px]">Date of Birth</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px] font-sans font-semibold tabular-nums" colSpan={3}>
                {candidate.dob || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px] text-center font-semibold">8</td>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px]">Category :-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px] font-sans font-bold uppercase" colSpan={3}>
                {candidate.caste}
                {candidate.pwbd === 'YES' ? ' (PwBD)' : ''}
                {candidate.ews === 'YES' ? ' (EWS)' : ''}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px] text-center font-semibold align-top">9</td>
              <td className="border border-black px-2 py-1.5 print:py-[2.5px] print:px-[6px]" colSpan={4}>
                Educational Qualification (Marks obtained/Total Marks):-
              </td>
            </tr>
          </tbody>
        </table>

        {/* Nested Educational Qualification Marks Table */}
        <table className="w-[82%] border-collapse border-x border-b border-black text-[11px] print:text-[8.5pt] print:leading-[1.2] -mt-[1px]">
          <thead>
            <tr>
              <th className="border border-black px-2 py-1 print:py-[2.5px] text-left font-normal w-[38%]">Examination</th>
              <th className="border border-black px-2 py-1 print:py-[2.5px] text-center font-normal w-[22%]">
                Marks Obtained
              </th>
              <th className="border border-black px-2 py-1 print:py-[2.5px] text-center font-normal w-[20%]">Full Marks</th>
              <th className="border border-black px-2 py-1 print:py-[2.5px] text-center font-normal w-[20%]">% Scored</th>
            </tr>
          </thead>
          <tbody>
            {qualRows.map((row) => {
              const q = candidate.qualifications[row.key];
              return (
                <tr key={row.key}>
                  <td className="border border-black px-2 py-1.5 print:py-[2.5px]">{row.label}</td>
                  <td className="border border-black px-2 py-1.5 print:py-[2.5px] text-center font-sans font-semibold tabular-nums">
                    {q.marksObtained || '\u00A0'}
                  </td>
                  <td className="border border-black px-2 py-1.5 print:py-[2.5px] text-center font-sans font-semibold tabular-nums">
                    {q.fullMarks || '\u00A0'}
                  </td>
                  <td className="border border-black px-2 py-1.5 print:py-[2.5px] text-center font-sans font-bold tabular-nums">
                    {q.percent ? `${q.percent}%` : '\u00A0'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Verification Authority Attestation */}
        <div className="mt-2 print:mt-1 pr-2 text-right text-[10.5px] print:text-[8.5pt]">
          (Sl. No. 1 to 9 are checked &amp; verified)
        </div>

        <div className="mt-10 print:mt-6 grid grid-cols-2 gap-10 px-3 text-center text-[11.5px] print:text-[9pt]">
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
        <div className="mt-5 print:mt-3 border-t-[3px] border-b-[1px] border-black py-1 print:py-[2px] text-center">
          <p className="text-[11.5px] print:text-[9.5pt] font-bold uppercase tracking-wide">
            TO BE FILLED BY THE CANDIDATE
          </p>
        </div>

        {/* School Option Section (left blank for manual writing when printed from Verification Desk) */}
        <div className="mt-3 print:mt-2.5 space-y-2.5 print:space-y-2 text-[11.5px] print:text-[9pt]">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="font-semibold">Name of the School Opted (Block Letter):</span>
            <span className="font-sans font-bold uppercase border-b border-black flex-1 min-w-[200px] min-h-[20px] px-1">
              {schoolOptedUpper ? `${schoolOptedUpper} (${effectiveSchool?.udise})` : '\u00A0'}
            </span>
          </div>
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="font-semibold">Name of the Circle (Block Letter):</span>
            <span className="font-sans font-bold uppercase border-b border-black flex-1 min-w-[200px] min-h-[20px] px-1">
              {circleOptedUpper || '\u00A0'}
            </span>
          </div>

          <p className="pt-2 print:pt-1 leading-relaxed print:leading-[1.42] text-justify">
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

        <div className="mt-10 print:mt-7 grid grid-cols-2 gap-10 px-3 text-center text-[11.5px] print:text-[9pt]">
          <div className="border-t border-black pt-1">
            Full Signature of Candidate with Date
          </div>
          <div className="border-t border-black pt-1">
            Signature of Counseling Officer with Date
          </div>
        </div>
      </div>

      {/* Candidate Copy Detachable Summary (Anchored cleanly to bottom of A4 page) */}
      <div className="mt-6 print:mt-3 pt-3 print:pt-2 border-t border-dashed border-black pb-2">
        <p className="text-center text-[12px] print:text-[9.5pt] font-bold uppercase tracking-wide mb-2 print:mb-1.5">
          Candidate Copy
        </p>
        <table className="w-full border-collapse border border-black text-[11.5px] print:text-[9pt] print:leading-[1.22]">
          <tbody>
            <tr>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px] w-[38%]">Name:-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px] font-sans font-bold uppercase">
                {candidate.name}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px]">TET Roll No.:-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px] font-sans font-bold tabular-nums">
                {candidate.roll}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px]">Name of the School Allotted:-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px] font-sans font-bold uppercase">
                {schoolOptedUpper || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px]">Name of the Circle:-</td>
              <td className="border border-black px-2.5 py-1.5 print:py-[2.5px] print:px-[6px] font-sans font-bold uppercase">
                {circleOptedUpper || '\u00A0'}
              </td>
            </tr>
          </tbody>
        </table>

        <div className="mt-10 print:mt-7 flex justify-end px-4 pb-1">
          <div className="w-72 text-center border-t border-black pt-1 text-[11.5px] print:text-[9pt] text-black whitespace-nowrap">
            Signature of Counseling Officer with Date
          </div>
        </div>
      </div>
    </div>
  );
}

function OfficeMemorandumAppointmentLetter({
  candidate,
  school,
  memoNo,
  letterDate,
}: {
  candidate: CounselingCandidate;
  school: CounselingSchool;
  memoNo: string;
  letterDate: string;
}) {
  const honorific = candidate.gender === 'MALE' ? 'Sri' : 'Smt.';
  const relationPhrase = formatRelationWords(candidate.relationType, candidate.gender);
  const guardianName = candidate.guardianName || '______________________';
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
    <div className="bg-white text-black font-serif leading-[1.6] px-6 sm:px-10 py-6 sm:py-8 text-[13.5px] min-h-[1000px] print:min-h-0 print:px-[6mm] print:py-[4mm] print:text-[10pt] print:leading-[1.38] flex flex-col justify-between print:block">
      <div className="space-y-5 print:space-y-3">
        {/* Letterhead matching uploaded OFFICE MEMORANDUM PDF */}
        <div className="text-center space-y-0.5 pb-2 print:pb-1">
          <h2 className="text-[19px] sm:text-[21px] print:text-[15.5pt] font-bold tracking-wide uppercase leading-tight">
            {EVENT_META.councilEn}
          </h2>
          <p className="text-[13px] print:text-[9.8pt] font-bold uppercase tracking-wide">
            {EVENT_META.officeAddress}
          </p>
        </div>

        {/* Memo No & Dated */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] print:text-[9.8pt] font-bold pt-1 print:pt-0">
          <p>
            Memo No.{' '}
            <span className="font-mono">{memoText}</span>
          </p>
          <p>
            Dated:{' '}
            <span className="font-mono">{dateText}</span>
          </p>
        </div>

        {/* Title */}
        <h3 className="text-center text-[15px] print:text-[11.5pt] font-bold uppercase underline underline-offset-4 tracking-wide pt-2 pb-1 print:pt-1 print:pb-0.5">
          OFFICE MEMORANDUM
        </h3>

        {/* Body Paragraph 1 — exact wording from uploaded PDF */}
        <p className="text-justify leading-[1.72] print:leading-[1.42]">
          In terms of the West Bengal Primary School Special Education Teachers Recruitment Rules, 2025,
          framed under the provisions of the West Bengal Primary Education Act, 1973,{' '}
          <strong>{honorific} {candidate.name}</strong>, {relationPhrase}{' '}
          <strong>{guardianName}</strong>, duly recommended by the West Bengal Board of Primary Education
          (vide Memo No. {EVENT_META.wbbpeMemoShort}) under <strong>{candidate.caste}</strong> category as
          trained candidate is hereby appointed to the post of Special Education Teacher of{' '}
          <strong>{school.name}</strong> Primary/ Junior Basic School under{' '}
          <strong>{school.circle}</strong> Circle in the Scale of Pay Rs. 7,100/- - 37,600/- (PB-3) + Grade
          Pay Rs. 3,600/- under ROPA 2009, corresponding to the revised Pay under ROPA 2019 in the Pay Level
          – 9 and Cell – 1 plus usual allowance as admissible under Rules with effect from the date of which
          he/ she joins the post.
        </p>

        {/* Body Paragraph 2 — exact wording from uploaded PDF */}
        <p className="text-justify leading-[1.72] print:leading-[1.42]">
          The appointment letter will be treated as cancelled automatically if he/ she fails to join the
          post within 15 working days from the date of issue of this Memo. This appointment letter also be
          automatically become null and void if any lapses or discrepancies are detected by the authority
          after joining the said post, in respect of age, qualification, certificate or other documents,
          etc. relating to such appointment.
        </p>

        {/* Signature 1 */}
        <div className="flex justify-end pt-8 print:pt-4 pr-2">
          <div className="text-center w-72 space-y-0.5 text-[13px] print:text-[9.5pt]">
            <p>Sd/-</p>
            <p className="font-bold pt-2 print:pt-1">Chairman</p>
            <p className="font-bold leading-snug">North 24 Parganas District Primary School Council</p>
          </div>
        </div>

        {/* Endorsement Memo (By Memo) & Dated */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] print:text-[9.8pt] font-bold pt-4 print:pt-2">
          <p>
            Memo No.{' '}
            <span className="font-mono">{endorsementMemoText}</span>
          </p>
          <p>
            Dated:{' '}
            <span className="font-mono">{dateText}</span>
          </p>
        </div>

        {/* Copy Forwarded 1 to 7 — exact wording from uploaded PDF */}
        <div className="space-y-2 print:space-y-1 text-[12.5px] print:text-[9.1pt] leading-[1.58] print:leading-[1.34]">
          <p>Copy forwarded for information and necessary action to:-</p>
          <ol className="list-decimal pl-6 space-y-1.5 print:space-y-[3.5px] text-justify">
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
              The H.T./ TIC, <strong>{school.name}</strong> Primary/ Junior Basic School.
            </li>
            <li>
              <strong>{honorific} {candidate.name}</strong>. He/ She is instructed to join the post as
              per order above within 15 working days from the date of issue of this memo and to submit his/
              her joining report to the Sub-Inspector of Schools of the Circle concerned through proper
              channel.
            </li>
            <li>Office Copy.</li>
          </ol>
        </div>
      </div>

      {/* Signature 2 */}
      <div className="flex justify-end pt-10 print:pt-9 pr-2">
        <div className="text-center w-72 space-y-0.5 text-[13px] print:text-[9.5pt]">
          <p className="font-bold">Chairman</p>
          <p className="font-bold leading-snug">North 24 Parganas District Primary School Council</p>
        </div>
      </div>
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
}) {
  const [activeTab, setActiveTab] = useState<CounselingDocTab>(initialTab);
  const [memoNo, setMemoNo] = useState('');
  const [letterDate, setLetterDate] = useState<string>(EVENT_META.counselingDateDot);
  const [memoError, setMemoError] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [saving, setSaving] = useState(false);
  const lastSyncKeyRef = useRef<string>('');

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
      setMemoNo(candidate.appointmentMemoNo || '');
      setLetterDate(candidate.appointmentDate || EVENT_META.counselingDateDot);
      setMemoError('');
      setSavedNotice(false);
    }
  }, [open, candidateSl, initialTab, canOpenLetter, forceBlankOptionSection, candidate]);

  if (!open || !candidate) return null;

  const handleSaveLetterMeta = async (markIssued: boolean): Promise<boolean> => {
    if (!onSaveAppointmentDetails) return true;
    const trimmedMemo = memoNo.trim();
    const trimmedDate = letterDate.trim();
    if (!trimmedMemo) {
      setMemoError('Please enter the official Memo No. before saving or printing the Appointment Letter.');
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

  const handlePrint = async () => {
    if (saving) return;
    if (activeTab === 'letter' && canOpenLetter && !forceBlankOptionSection) {
      const ok = await handleSaveLetterMeta(true);
      if (!ok) return;
    }
    window.setTimeout(() => {
      window.print();
    }, 80);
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
          #counseling-print-portal {
            display: block !important;
            position: static !important;
            width: 100% !important;
            max-width: 196mm !important;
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
            margin: 5mm 7mm;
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
                  onClick={() => setActiveTab('form')}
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

            <button
              type="button"
              onClick={() => void handlePrint()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-800 disabled:opacity-80 text-white text-xs font-bold cursor-pointer disabled:cursor-wait transition-colors"
            >
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Printer className="size-3.5" />}
              {activeTab === 'form'
                ? 'Print Sheet (A4)'
                : saving
                  ? 'Saving & Issuing...'
                  : 'Save & Print Letter'}
            </button>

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

        {/* Appointment Order Memo/Date Bar (Only on Letter Tab, Hidden on Print) */}
        {activeTab === 'letter' && canOpenLetter && !forceBlankOptionSection && (
          <div className="no-print-counseling bg-amber-50 border-b border-amber-300 px-4 sm:px-6 py-3 space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-6">
                <label className="block text-[11px] font-bold uppercase tracking-wide text-amber-950 mb-1">
                  Office Memorandum / Appointment Memo No. *
                </label>
                <input
                  type="text"
                  value={memoNo}
                  onChange={(e) => {
                    setMemoNo(e.target.value);
                    setMemoError('');
                  }}
                  placeholder={`e.g. 8001(${candidate.sl})/Apptt./DPSC-N24P`}
                  className="w-full px-3 py-2 rounded-lg border border-amber-400 bg-white focus:border-orange-600 focus:outline-none font-mono text-xs sm:text-sm font-bold text-slate-950"
                />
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
                  onClick={() => void handleSaveLetterMeta(true)}
                  disabled={saving}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-600 text-white text-xs font-bold cursor-pointer disabled:cursor-wait"
                >
                  {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                  {saving ? 'Saving...' : 'Save Memo No.'}
                </button>
              </div>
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
                memoNo={memoNo}
                letterDate={letterDate}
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
                memoNo={memoNo}
                letterDate={letterDate}
              />
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
