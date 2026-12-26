import { useEffect, useState } from 'react';
import { Award, CheckCircle2, FileText, Printer, Save, X } from 'lucide-react';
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
    <div className="bg-white text-black font-serif leading-snug px-4 sm:px-7 py-5 sm:py-6">
      {/* Header matching uploaded VERIFICATION AND OPTION SHEET PDF */}
      <div className="text-center space-y-0.5 mb-3">
        <h2 className="text-[17px] sm:text-[19px] font-bold tracking-wide uppercase">
          {EVENT_META.councilEn}
        </h2>
        <p className="text-[12px] font-bold uppercase tracking-wide">
          {EVENT_META.officeAddress}
        </p>
        <p className="text-[13px] font-semibold uppercase tracking-wide pt-1">
          VERIFICATION AND OPTION SHEET
        </p>
        <p className="text-[11px] underline underline-offset-2 leading-tight pt-0.5 max-w-2xl mx-auto">
          Appointment: {EVENT_META.wbbpeMemoLine}
        </p>
      </div>

      {/* Sl. No. 1 to 9 Table */}
      <table className="w-full border-collapse border border-black text-[11.5px]">
        <tbody>
          <tr>
            <td className="border border-black px-2 py-1.5 text-center font-semibold w-[5%]">1</td>
            <td className="border border-black px-2 py-1.5 w-[28%]">Name of Candidate:-</td>
            <td className="border border-black px-2.5 py-1.5 font-sans font-bold uppercase text-[12px]" colSpan={3}>
              {candidate.name}
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-1.5 text-center font-semibold">2</td>
            <td className="border border-black px-2 py-1.5">S/o, D/o, W/o :-</td>
            <td className="border border-black px-2.5 py-1.5 font-sans font-semibold uppercase" colSpan={3}>
              {guardianLine || '\u00A0'}
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-1.5 text-center font-semibold">3</td>
            <td className="border border-black px-2 py-1.5">Address (With PIN Code):-</td>
            <td className="border border-black px-2.5 py-1.5 font-sans text-[11px]" colSpan={3}>
              {candidate.address || '\u00A0'}
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-1.5 text-center font-semibold">4</td>
            <td className="border border-black px-2 py-1.5">Contact No.:-</td>
            <td className="border border-black px-2.5 py-1.5 font-sans font-semibold tabular-nums" colSpan={3}>
              {candidate.contactNo || '\u00A0'}
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-1.5 text-center font-semibold">5</td>
            <td className="border border-black px-2 py-1.5">e-mail address:-</td>
            <td className="border border-black px-2.5 py-1.5 font-sans text-[11px]" colSpan={3}>
              {candidate.email || '\u00A0'}
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-1.5 text-center font-semibold">6</td>
            <td className="border border-black px-2 py-1.5">TET Roll No.:-</td>
            <td className="border border-black px-2.5 py-1.5 font-sans font-bold tabular-nums w-[29%]">
              {candidate.roll}
            </td>
            <td className="border border-black px-2 py-1.5 w-[26%]">
              State Wide Merit Position:
            </td>
            <td className="border border-black px-2.5 py-1.5 font-sans font-bold tabular-nums text-center w-[12%]">
              {candidate.rank}
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-1.5 text-center font-semibold">7</td>
            <td className="border border-black px-2 py-1.5">Date of Birth</td>
            <td className="border border-black px-2.5 py-1.5 font-sans font-semibold tabular-nums" colSpan={3}>
              {candidate.dob || '\u00A0'}
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-1.5 text-center font-semibold">8</td>
            <td className="border border-black px-2 py-1.5">Category :-</td>
            <td className="border border-black px-2.5 py-1.5 font-sans font-bold uppercase" colSpan={3}>
              {candidate.caste}
              {candidate.pwbd === 'YES' ? ' (PwBD)' : ''}
              {candidate.ews === 'YES' ? ' (EWS)' : ''}
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-1.5 text-center font-semibold align-top">9</td>
            <td className="border border-black px-2 py-1.5" colSpan={4}>
              Educational Qualification (Marks obtained/Total Marks):-
            </td>
          </tr>
        </tbody>
      </table>

      {/* Nested Educational Qualification Marks Table */}
      <table className="w-[78%] border-collapse border-x border-b border-black text-[11px] -mt-[1px]">
        <thead>
          <tr>
            <th className="border border-black px-2 py-1 text-left font-normal w-[38%]">Examination</th>
            <th className="border border-black px-2 py-1 text-center font-normal w-[22%]">
              Marks<br />Obtained
            </th>
            <th className="border border-black px-2 py-1 text-center font-normal w-[20%]">Full Marks</th>
            <th className="border border-black px-2 py-1 text-center font-normal w-[20%]">% Scored</th>
          </tr>
        </thead>
        <tbody>
          {qualRows.map((row) => {
            const q = candidate.qualifications[row.key];
            return (
              <tr key={row.key}>
                <td className="border border-black px-2 py-1.5">{row.label}</td>
                <td className="border border-black px-2 py-1.5 text-center font-sans font-semibold tabular-nums">
                  {q.marksObtained || '\u00A0'}
                </td>
                <td className="border border-black px-2 py-1.5 text-center font-sans font-semibold tabular-nums">
                  {q.fullMarks || '\u00A0'}
                </td>
                <td className="border border-black px-2 py-1.5 text-center font-sans font-bold tabular-nums">
                  {q.percent ? `${q.percent}%` : '\u00A0'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Verification Authority Attestation */}
      <div className="mt-2 pr-2 text-right text-[10.5px]">
        (Sl. No. 1 to 9 are checked &amp; verified)
      </div>

      <div className="mt-10 grid grid-cols-2 gap-10 px-3 text-center text-[11.5px]">
        <div>
          <div className="border-t border-black pt-1">
            Full Signature of Candidate with Date
          </div>
          <p className="text-[10px] font-sans text-slate-700 mt-0.5">
            Sl No. {String(candidate.sl).padStart(2, '0')} · Reg: {candidate.reg}
          </p>
        </div>
        <div>
          <div className="border-t border-black pt-1">
            Sign. of Verifying Official with Date
          </div>
          {verifierName ? (
            <p className="text-[11px] font-sans font-bold uppercase text-black mt-0.5">
              {verifierName}
              {verifierDesig ? ` — ${verifierDesig}` : ''}
              {verifiedDateText ? ` (${verifiedDateText})` : ''}
            </p>
          ) : (
            <p className="text-[10px] font-sans text-slate-600 mt-0.5">
              Verification Authority Name: _______________________
            </p>
          )}
        </div>
      </div>

      {/* Double Divider Bar */}
      <div className="mt-5 border-t-[3px] border-b-[1px] border-slate-500 py-0.5 text-center">
        <p className="text-[11.5px] font-bold uppercase tracking-wide">
          TO BE FILLED BY THE CANDIDATE
        </p>
      </div>

      {/* School Option Section (left blank for manual writing when printed from Verification Desk) */}
      <div className="mt-3 space-y-2.5 text-[11.5px]">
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

        <p className="pt-2 leading-relaxed text-justify">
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

      <div className="mt-10 grid grid-cols-2 gap-10 px-3 text-center text-[11.5px]">
        <div className="border-t border-black pt-1">
          Full Signature of Candidate with Date
        </div>
        <div className="border-t border-black pt-1">
          Signature of Counseling Officer with Date
        </div>
      </div>

      {/* Candidate Copy Detachable Summary */}
      <div className="mt-6 pt-3 border-t border-dashed border-slate-500">
        <p className="text-center text-[12px] font-semibold mb-2">Candidate Copy</p>
        <table className="w-full border-collapse border border-black text-[11.5px]">
          <tbody>
            <tr>
              <td className="border border-black px-2.5 py-1.5 w-[38%]">Name:-</td>
              <td className="border border-black px-2.5 py-1.5 font-sans font-bold uppercase">
                {candidate.name}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-1.5">TET Roll No.:-</td>
              <td className="border border-black px-2.5 py-1.5 font-sans font-bold tabular-nums">
                {candidate.roll}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-1.5">Name of the School Allotted:-</td>
              <td className="border border-black px-2.5 py-1.5 font-sans font-bold uppercase">
                {schoolOptedUpper || '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2.5 py-1.5">Name of the Circle:-</td>
              <td className="border border-black px-2.5 py-1.5 font-sans font-bold uppercase">
                {circleOptedUpper || '\u00A0'}
              </td>
            </tr>
          </tbody>
        </table>

        <div className="mt-9 flex justify-end px-4">
          <div className="w-64 text-center border-t border-black pt-1 text-[11.5px]">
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
  const memoText = memoNo.trim() || '__________________';
  const dateText = letterDate.trim() || EVENT_META.counselingDateDot;

  return (
    <div className="bg-white text-black font-serif leading-[1.6] px-6 sm:px-10 py-7 sm:py-9 text-[13.5px] min-h-[1000px] flex flex-col justify-between">
      <div className="space-y-5">
        {/* Letterhead matching uploaded OFFICE MEMORANDUM PDF */}
        <div className="text-center space-y-0.5 pb-2">
          <h2 className="text-[19px] sm:text-[21px] font-bold tracking-wide uppercase">
            {EVENT_META.councilEn}
          </h2>
          <p className="text-[13px] font-bold uppercase tracking-wide">
            {EVENT_META.officeAddress}
          </p>
        </div>

        {/* Memo No & Dated */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] font-bold pt-1">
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
        <h3 className="text-center text-[15px] font-bold uppercase underline underline-offset-4 tracking-wide pt-2 pb-1">
          OFFICE MEMORANDUM
        </h3>

        {/* Body Paragraph 1 — exact wording from uploaded PDF */}
        <p className="text-justify leading-[1.72]">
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
        <p className="text-justify leading-[1.72]">
          The appointment letter will be treated as cancelled automatically if he/ she fails to join the
          post within 15 working days from the date of issue of this Memo. This appointment letter also be
          automatically become null and void if any lapses or discrepancies are detected by the authority
          after joining the said post, in respect of age, qualification, certificate or other documents,
          etc. relating to such appointment.
        </p>

        {/* Signature 1 */}
        <div className="flex justify-end pt-8 pr-2">
          <div className="text-center w-72 space-y-0.5 text-[13px]">
            <p>Sd/-</p>
            <p className="font-bold pt-2">Chairman</p>
            <p className="font-bold">North 24 Parganas District Primary School Council</p>
          </div>
        </div>

        {/* Endorsement Memo & Dated */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] font-bold pt-4">
          <p>
            Memo No.{' '}
            <span className="font-mono">{memoText}</span>
          </p>
          <p>
            Dated:{' '}
            <span className="font-mono">{dateText}</span>
          </p>
        </div>

        {/* Copy Forwarded 1 to 7 — exact wording from uploaded PDF */}
        <div className="space-y-2 text-[12.5px] leading-[1.58]">
          <p>Copy forwarded for information and necessary action to:-</p>
          <ol className="list-decimal pl-6 space-y-1.5 text-justify">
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
      <div className="flex justify-end pt-10 pr-2">
        <div className="text-center w-72 space-y-0.5 text-[13px]">
          <p className="font-bold">Chairman</p>
          <p className="font-bold">North 24 Parganas District Primary School Council</p>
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
  }) => void;
}) {
  const [activeTab, setActiveTab] = useState<CounselingDocTab>(initialTab);
  const [memoNo, setMemoNo] = useState('');
  const [letterDate, setLetterDate] = useState<string>(EVENT_META.counselingDateDot);
  const [memoError, setMemoError] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const canOpenLetter = Boolean(allowAppointmentLetter && school);

  useEffect(() => {
    if (!open || !candidate) return;
    setActiveTab(initialTab === 'letter' && canOpenLetter ? 'letter' : 'form');
    setMemoNo(candidate.appointmentMemoNo || '');
    setLetterDate(candidate.appointmentDate || EVENT_META.counselingDateDot);
    setMemoError('');
    setSavedNotice(false);
  }, [open, initialTab, candidate, canOpenLetter]);

  if (!open || !candidate) return null;

  const handleSaveLetterMeta = (markIssued: boolean) => {
    if (!onSaveAppointmentDetails) return true;
    if (!memoNo.trim()) {
      setMemoError('Please enter the official Memo No. before saving or printing the Appointment Letter.');
      return false;
    }
    if (!letterDate.trim()) {
      setMemoError('Please enter the Appointment Letter Date.');
      return false;
    }
    setMemoError('');
    onSaveAppointmentDetails({
      sl: candidate.sl,
      appointmentMemoNo: memoNo.trim(),
      appointmentDate: letterDate.trim(),
      joiningDeadline: 'within 15 working days from the date of issue of this Memo',
      markIssued,
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 3000);
    return true;
  };

  const handlePrint = () => {
    if (activeTab === 'letter') {
      const ok = handleSaveLetterMeta(true);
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
          body * {
            visibility: hidden !important;
          }
          #counseling-print-sheet,
          #counseling-print-sheet * {
            visibility: visible !important;
          }
          #counseling-print-sheet {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 4mm !important;
            background: #ffffff !important;
            box-shadow: none !important;
            border: none !important;
          }
          .no-print-counseling {
            display: none !important;
          }
          @page {
            size: A4 portrait;
            margin: 6mm;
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
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <Printer className="size-3.5" />
              {activeTab === 'form' ? 'Print Sheet (A4)' : 'Save & Print Letter'}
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
                  onClick={() => handleSaveLetterMeta(true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  <Save className="size-3.5" />
                  Save Memo No.
                </button>
              </div>
            </div>
            {memoError && <p className="text-xs font-bold text-red-700">{memoError}</p>}
            {savedNotice && (
              <p className="text-xs font-bold text-emerald-800 inline-flex items-center gap-1">
                <CheckCircle2 className="size-3.5" />
                Appointment Letter Memo No. &amp; Date saved.
              </p>
            )}
          </div>
        )}

        {/* Printable Document Area */}
        <div className="p-3 sm:p-5 overflow-y-auto max-h-[78vh]">
          <div id="counseling-print-sheet" className="bg-white shadow-sm rounded-lg border border-slate-200 mx-auto">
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
    </div>
  );
}
