import { useEffect, useState } from 'react';
import { Award, CheckCircle2, FileText, Printer, Save, X } from 'lucide-react';
import { ASSET_IMAGES } from '../../data/defaults';
import {
  EVENT_META,
  type CounselingCandidate,
  type CounselingSchool,
} from '../../data/counselingData';

export type CounselingDocTab = 'form' | 'letter';

function PrintSeal({ className = 'size-14' }: { className?: string }) {
  const [err, setErr] = useState(false);
  if (err) {
    return (
      <div
        className={`${className} rounded-full border-2 border-slate-800 flex items-center justify-center font-bold text-[10px] text-slate-900 shrink-0`}
      >
        DPSC
      </div>
    );
  }
  return (
    <img
      src={ASSET_IMAGES.crest}
      alt="District Primary School Council (DPSC), North 24 Parganas Official Seal"
      referrerPolicy="no-referrer"
      onError={() => setErr(true)}
      className={`${className} rounded-full object-contain bg-white p-0.5 shrink-0`}
    />
  );
}

function CounselingFormCopy({
  copyLabel,
  candidate,
  school,
}: {
  copyLabel: 'DPSC OFFICE COPY' | 'CANDIDATE COPY';
  candidate: CounselingCandidate;
  school: CounselingSchool;
}) {
  const refNo = candidate.counselingRefNo || `DPSC/N24P/SE/2026/C-${String(candidate.sl).padStart(2, '0')}`;
  const allottedDateStr = candidate.allottedAt
    ? new Date(candidate.allottedAt).toLocaleString('en-IN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : EVENT_META.dateTime;

  return (
    <div className="border-2 border-slate-900 rounded-md p-4 sm:p-5 bg-white text-slate-950 font-serif">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 pb-2.5 border-b-2 border-slate-900">
        <div className="flex items-center gap-3 min-w-0">
          <PrintSeal className="size-12" />
          <div className="min-w-0">
            <p className="text-[10px] font-sans font-bold uppercase tracking-[0.14em] text-orange-800">
              Government of West Bengal · School Education Department
            </p>
            <h3 className="text-sm sm:text-base font-extrabold leading-tight tracking-tight text-slate-950">
              {EVENT_META.councilEn}
            </h3>
            <p className="text-[11px] font-sans text-slate-700 leading-snug">
              Sikshabhaban, 97/97A K.N.C. Road, Barasat, North 24 Parganas, Kolkata – 700124
            </p>
          </div>
        </div>
        <div className="text-right shrink-0 font-sans">
          <span className="inline-block border-2 border-slate-900 bg-slate-950 text-white px-2.5 py-1 text-[10px] font-extrabold tracking-wider">
            {copyLabel}
          </span>
          <p className="text-[10px] font-mono text-slate-700 mt-1 tabular-nums">
            Ref: {refNo}
          </p>
        </div>
      </div>

      {/* Sub-title bar */}
      <div className="py-1.5 px-2 bg-orange-50 border-b border-slate-400 flex flex-wrap items-center justify-between gap-2 text-[11px] font-sans">
        <span className="font-extrabold text-slate-950 uppercase">
          Counseling &amp; School Allotment Form — Special Education Teacher (Primary)
        </span>
        <span className="font-mono font-semibold text-slate-800 tabular-nums">
          {EVENT_META.memoNo} · {EVENT_META.dateTime}
        </span>
      </div>

      {/* Candidate Details Grid */}
      <div className="mt-2.5">
        <p className="text-[10px] font-sans font-extrabold uppercase tracking-wider text-slate-700 mb-1">
          A. Candidate Particulars
        </p>
        <table className="w-full border-collapse border border-slate-500 text-[11px] font-sans">
          <tbody>
            <tr>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold w-[18%]">Counseling Sl No.</td>
              <td className="border border-slate-400 px-2 py-1 font-mono font-extrabold tabular-nums w-[15%]">
                {String(candidate.sl).padStart(2, '0')}
              </td>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold w-[18%]">Candidate Name</td>
              <td className="border border-slate-400 px-2 py-1 font-extrabold w-[49%]" colSpan={3}>
                {candidate.name}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold">Registration No.</td>
              <td className="border border-slate-400 px-2 py-1 font-mono font-bold tabular-nums">{candidate.reg}</td>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold">TET Roll No.</td>
              <td className="border border-slate-400 px-2 py-1 font-mono font-bold tabular-nums">{candidate.roll}</td>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold w-[14%]">State Rank</td>
              <td className="border border-slate-400 px-2 py-1 font-mono font-extrabold tabular-nums w-[12%]">
                #{candidate.rank}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold">Gender</td>
              <td className="border border-slate-400 px-2 py-1 font-semibold">{candidate.gender}</td>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold">Category / Caste</td>
              <td className="border border-slate-400 px-2 py-1 font-semibold">
                {candidate.caste} (PwBD: {candidate.pwbd} · EWS: {candidate.ews})
              </td>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold">Total Score</td>
              <td className="border border-slate-400 px-2 py-1 font-mono font-extrabold tabular-nums">
                {candidate.score.toFixed(3)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Allotted School Details Grid */}
      <div className="mt-2.5">
        <p className="text-[10px] font-sans font-extrabold uppercase tracking-wider text-slate-700 mb-1">
          B. Selected / Allotted Primary School Details
        </p>
        <table className="w-full border-collapse border border-slate-500 text-[11px] font-sans">
          <tbody>
            <tr>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold w-[18%]">School Name</td>
              <td className="border border-slate-400 px-2 py-1 font-extrabold text-slate-950" colSpan={3}>
                {school.name}
              </td>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold w-[14%]">UDISE Code</td>
              <td className="border border-slate-400 px-2 py-1 font-mono font-extrabold tabular-nums w-[18%]">
                {school.udise}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold">Block / Muni.</td>
              <td className="border border-slate-400 px-2 py-1 font-semibold w-[22%]">{school.block}</td>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold w-[14%]">Circle Name</td>
              <td className="border border-slate-400 px-2 py-1 font-semibold w-[14%]">{school.circle}</td>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold">Medium</td>
              <td className="border border-slate-400 px-2 py-1 font-semibold">{school.medium}</td>
            </tr>
            <tr>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold">School Type</td>
              <td className="border border-slate-400 px-2 py-1">{school.schoolType || 'CO-EDUCATIONAL'}</td>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold">CWSN Enrolled</td>
              <td className="border border-slate-400 px-2 py-1 font-mono font-bold tabular-nums">{school.cwsnEnrolled}</td>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold">Allotted At</td>
              <td className="border border-slate-400 px-2 py-1 font-mono text-[10px] tabular-nums">{allottedDateStr}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Declaration */}
      <p className="mt-2.5 text-[10.5px] leading-snug text-slate-800">
        <strong>Declaration by Candidate:</strong> I hereby voluntarily opt for and accept the school mentioned above during the live counseling held at {EVENT_META.venue} on 28.12.2026 under {EVENT_META.memoNo}. I understand that this allotment is subject to final verification of original testimonials and fulfilment of all statutory eligibility norms.
      </p>

      {/* Signatures */}
      <div className="mt-7 grid grid-cols-3 gap-4 text-center text-[10.5px] font-sans">
        <div>
          <div className="border-t border-slate-800 pt-1 font-bold">
            Signature of the Candidate
          </div>
          <p className="text-[9.5px] text-slate-600">Date: _______________</p>
        </div>
        <div>
          <div className="border-t border-slate-800 pt-1 font-bold">
            Dealing Official / Verifier
          </div>
          <p className="text-[9.5px] text-slate-600">DPSC, North 24 Parganas</p>
        </div>
        <div>
          <div className="border-t border-slate-800 pt-1 font-bold">
            Secretary / Chairman, DPSC
          </div>
          <p className="text-[9.5px] text-slate-600">North 24 Parganas, Barasat</p>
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
  onClose,
  onSaveAppointmentDetails,
}: {
  open: boolean;
  initialTab?: CounselingDocTab;
  candidate: CounselingCandidate | null;
  school: CounselingSchool | null;
  onClose: () => void;
  onSaveAppointmentDetails: (payload: {
    sl: number;
    appointmentMemoNo: string;
    appointmentDate: string;
    joiningDeadline: string;
    markIssued: boolean;
  }) => void;
}) {
  const [activeTab, setActiveTab] = useState<CounselingDocTab>(initialTab);
  const [memoNo, setMemoNo] = useState('');
  const [letterDate, setLetterDate] = useState('28.12.2026');
  const [joiningDeadline, setJoiningDeadline] = useState(
    'within 15 (fifteen) days from the date of issue of this appointment letter'
  );
  const [memoError, setMemoError] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!open || !candidate) return;
    setActiveTab(initialTab);
    setMemoNo(
      candidate.appointmentMemoNo ||
        `8001(${candidate.sl})/Apptt./DPSC-N24P`
    );
    setLetterDate(candidate.appointmentDate || '28.12.2026');
    setJoiningDeadline(
      candidate.joiningDeadline ||
        'within 15 (fifteen) days from the date of issue of this appointment letter'
    );
    setMemoError('');
    setSavedNotice(false);
  }, [open, initialTab, candidate]);

  if (!open || !candidate || !school) return null;

  const handleSaveLetterMeta = (markIssued: boolean) => {
    if (!memoNo.trim()) {
      setMemoError('Please enter an Appointment Letter Memo No.');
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
      joiningDeadline: joiningDeadline.trim(),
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
      aria-label="Counseling Form and Appointment Letter"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 flex flex-col items-center"
    >
      {/* Print Isolation Stylesheet */}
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
            padding: 8mm !important;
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

      <div className="w-full max-w-5xl bg-slate-100 rounded-2xl border border-slate-300 shadow-2xl overflow-hidden my-auto">
        {/* Top Modal Controls (Hidden on Print) */}
        <div className="no-print-counseling bg-slate-950 text-white px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b-2 border-orange-600">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
              Allotment Documents · Sl No. {String(candidate.sl).padStart(2, '0')} — {candidate.name}
            </p>
            <h3 className="text-base sm:text-lg font-extrabold truncate">
              {school.name} ({school.udise})
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                Counseling Form (2 Copies)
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

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <Printer className="size-3.5" />
              {activeTab === 'form' ? 'Print Both Copies' : 'Issue & Print Letter'}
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

        {/* Appointment Letter Admin Input Bar (Only on Letter Tab, Hidden on Print) */}
        {activeTab === 'letter' && (
          <div className="no-print-counseling bg-amber-50 border-b border-amber-300 px-4 sm:px-6 py-3.5 space-y-2.5">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4">
                <label className="block text-[11px] font-bold uppercase tracking-wide text-amber-950 mb-1">
                  Appointment Letter Memo No. *
                </label>
                <input
                  type="text"
                  value={memoNo}
                  onChange={(e) => {
                    setMemoNo(e.target.value);
                    setMemoError('');
                  }}
                  placeholder="e.g. 8001(1)/Apptt./DPSC-N24P"
                  className="w-full px-3 py-2 rounded-lg border border-amber-400 bg-white focus:border-orange-600 focus:outline-none font-mono text-xs sm:text-sm font-bold text-slate-950"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold uppercase tracking-wide text-amber-950 mb-1">
                  Letter Date *
                </label>
                <input
                  type="text"
                  value={letterDate}
                  onChange={(e) => {
                    setLetterDate(e.target.value);
                    setMemoError('');
                  }}
                  placeholder="DD.MM.YYYY"
                  className="w-full px-3 py-2 rounded-lg border border-amber-400 bg-white focus:border-orange-600 focus:outline-none font-mono text-xs sm:text-sm font-bold text-slate-950"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block text-[11px] font-bold uppercase tracking-wide text-amber-950 mb-1">
                  Joining Timeline Clause
                </label>
                <input
                  type="text"
                  value={joiningDeadline}
                  onChange={(e) => setJoiningDeadline(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-amber-400 bg-white focus:border-orange-600 focus:outline-none text-xs text-slate-900"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="button"
                  onClick={() => handleSaveLetterMeta(true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  <Save className="size-3.5" />
                  Save Details
                </button>
              </div>
            </div>
            {memoError && <p className="text-xs font-bold text-red-700">{memoError}</p>}
            {savedNotice && (
              <p className="text-xs font-bold text-emerald-800 inline-flex items-center gap-1">
                <CheckCircle2 className="size-3.5" />
                Appointment Letter Memo No. &amp; Date saved to candidate record and CSV export.
              </p>
            )}
          </div>
        )}

        {/* Quick switch banner on Form tab */}
        {activeTab === 'form' && (
          <div className="no-print-counseling bg-emerald-50 border-b border-emerald-300 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-emerald-950">
              Auto-generated both <strong>DPSC Office Copy</strong> and <strong>Candidate Copy</strong> with all details of {candidate.name}.
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('letter')}
              className="inline-flex items-center gap-1 font-extrabold text-orange-700 hover:text-orange-900 cursor-pointer"
            >
              <Award className="size-3.5" />
              Issue Appointment Letter Now →
            </button>
          </div>
        )}

        {/* Printable Document Area */}
        <div className="p-4 sm:p-6 overflow-y-auto max-h-[75vh]">
          <div id="counseling-print-sheet" className="bg-white shadow-sm rounded-lg p-3 sm:p-5 mx-auto">
            {activeTab === 'form' ? (
              <div className="space-y-4">
                <CounselingFormCopy
                  copyLabel="DPSC OFFICE COPY"
                  candidate={candidate}
                  school={school}
                />

                <div className="border-t-2 border-dashed border-slate-500 my-2 text-center relative">
                  <span className="inline-block bg-white px-3 -mt-2.5 text-[10px] font-sans font-bold uppercase tracking-widest text-slate-600 relative -top-2">
                    ✂ Cut / Detach Here — Candidate Copy Below
                  </span>
                </div>

                <CounselingFormCopy
                  copyLabel="CANDIDATE COPY"
                  candidate={candidate}
                  school={school}
                />
              </div>
            ) : (
              /* OFFICIAL A4 APPOINTMENT LETTER */
              <div className="border-2 border-slate-900 p-6 sm:p-9 bg-white text-slate-950 font-serif leading-relaxed space-y-5 min-h-[960px] flex flex-col justify-between">
                <div className="space-y-5">
                  {/* Letterhead */}
                  <div className="flex items-center gap-4 pb-4 border-b-2 border-slate-900">
                    <PrintSeal className="size-16 sm:size-20" />
                    <div className="text-center flex-1 pr-6 sm:pr-12">
                      <p className="text-xs font-sans font-bold uppercase tracking-[0.14em] text-orange-800">
                        Government of West Bengal · Department of School Education
                      </p>
                      <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-950 mt-0.5">
                        OFFICE OF THE {EVENT_META.councilEn}
                      </h2>
                      <p className="text-sm font-semibold text-slate-800 mt-0.5">
                        {EVENT_META.councilBn}
                      </p>
                      <p className="text-xs font-sans text-slate-700 mt-0.5">
                        Sikshabhaban, 97/97A K.N.C. Road, Barasat, North 24 Parganas, Kolkata – 700124
                      </p>
                    </div>
                  </div>

                  {/* Memo No & Date Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-sans font-bold pt-1">
                    <p>
                      Memo No.:{' '}
                      <span className="font-mono text-slate-950 underline decoration-dotted underline-offset-4">
                        {memoNo.trim() || '________________________'}
                      </span>
                    </p>
                    <p>
                      Date:{' '}
                      <span className="font-mono text-slate-950 underline decoration-dotted underline-offset-4">
                        {letterDate.trim() || '____________'}
                      </span>
                    </p>
                  </div>

                  {/* Recipient */}
                  <div className="text-sm space-y-0.5 pt-1">
                    <p className="font-bold">To,</p>
                    <p className="font-extrabold text-base pl-6">{candidate.name}</p>
                    <p className="pl-6 font-sans text-xs text-slate-800">
                      Registration No.: <strong className="font-mono">{candidate.reg}</strong> · TET Roll No.: <strong className="font-mono">{candidate.roll}</strong>
                    </p>
                    <p className="pl-6 font-sans text-xs text-slate-800">
                      Counseling Sl No.: <strong className="font-mono">{String(candidate.sl).padStart(2, '0')}</strong> · State Rank: <strong className="font-mono">#{candidate.rank}</strong> · Category: <strong>{candidate.caste}</strong> · Score: <strong className="font-mono">{candidate.score.toFixed(3)}</strong>
                    </p>
                  </div>

                  {/* Subject */}
                  <div className="text-sm py-2 px-3 bg-slate-50 border-y border-slate-400">
                    <p>
                      <strong>Sub.: </strong>
                      <span className="font-bold underline underline-offset-2">
                        Provisional Appointment to the post of Special Education Teacher (Primary) under North 24 Parganas District Primary School Council.
                      </span>
                    </p>
                  </div>

                  {/* Body */}
                  <div className="text-sm space-y-3.5 text-justify">
                    <p>Sir / Madam,</p>
                    <p>
                      In pursuance of the live appointment counseling held on <strong>28.12.2026</strong> at Sikshabhaban, Barasat vide this office <strong>{EVENT_META.memoNo}</strong>, and on the basis of your merit position and voluntary option exercised during counseling, the undersigned is pleased to appoint you provisionally as a <strong>Special Education Teacher (Primary)</strong> in the Primary School detailed below under the jurisdiction of the North 24 Parganas District Primary School Council:
                    </p>

                    <table className="w-full border-collapse border border-slate-700 text-xs font-sans my-2">
                      <tbody>
                        <tr>
                          <td className="border border-slate-600 bg-slate-100 px-3 py-2 font-bold w-[28%]">Allotted Primary School Name</td>
                          <td className="border border-slate-600 px-3 py-2 font-extrabold text-sm text-slate-950">{school.name}</td>
                        </tr>
                        <tr>
                          <td className="border border-slate-600 bg-slate-100 px-3 py-2 font-bold">UDISE Code</td>
                          <td className="border border-slate-600 px-3 py-2 font-mono font-extrabold text-sm">{school.udise}</td>
                        </tr>
                        <tr>
                          <td className="border border-slate-600 bg-slate-100 px-3 py-2 font-bold">Block / Municipality</td>
                          <td className="border border-slate-600 px-3 py-2 font-semibold">{school.block}</td>
                        </tr>
                        <tr>
                          <td className="border border-slate-600 bg-slate-100 px-3 py-2 font-bold">CLRC Circle Name</td>
                          <td className="border border-slate-600 px-3 py-2 font-semibold">{school.circle}</td>
                        </tr>
                        <tr>
                          <td className="border border-slate-600 bg-slate-100 px-3 py-2 font-bold">Medium &amp; School Type</td>
                          <td className="border border-slate-600 px-3 py-2 font-semibold">
                            {school.medium} · {school.schoolType || 'CO-EDUCATIONAL'} (CWSN Enrolled: {school.cwsnEnrolled})
                          </td>
                        </tr>
                      </tbody>
                    </table>

                    <p>Your appointment is governed by the following terms and conditions:</p>
                    <ol className="list-decimal pl-6 space-y-1.5 text-[13px]">
                      <li>
                        You are requested to report and submit your joining report to the Head Teacher / Teacher-in-Charge of the allotted school through the concerned Sub-Inspector of Schools (<strong>{school.circle}</strong> Circle) <strong>{joiningDeadline || 'within 15 (fifteen) days from the date of issue of this letter'}</strong>.
                      </li>
                      <li>
                        At the time of joining, you must produce all original academic, training/RCI registration, TET qualification, caste/PwBD/EWS (if applicable), age-proof, and photo identity certificates along with self-attested copies for verification.
                      </li>
                      <li>
                        You shall draw pay and admissible allowances as per the existing West Bengal Primary Education / ROPA rules sanctioned by the School Education Department, Government of West Bengal.
                      </li>
                      <li>
                        This provisional appointment is subject to satisfactory police verification report, medical fitness certificate from the competent authority, and strict compliance with statutory service rules of the Council.
                      </li>
                      <li>
                        Failure to join within the stipulated period without valid prior approval from the undersigned may render this offer of appointment liable to cancellation.
                      </li>
                    </ol>
                  </div>
                </div>

                {/* Signature & Copy Forwarded */}
                <div className="space-y-6 pt-8">
                  <div className="flex justify-end">
                    <div className="text-center w-64 space-y-1">
                      <div className="h-10" />
                      <div className="border-t border-slate-900 pt-1.5">
                        <p className="text-sm font-extrabold">Chairman</p>
                        <p className="text-xs font-sans font-semibold text-slate-800">
                          North 24 Parganas District Primary School Council
                        </p>
                        <p className="text-xs font-sans text-slate-600">
                          Sikshabhaban, Barasat, Kolkata – 700124
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-slate-400 pt-3 text-xs font-sans space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                      <span>Memo No.: {memoNo.trim() || '________________________'}</span>
                      <span>Date: {letterDate.trim() || '____________'}</span>
                    </div>
                    <p className="font-bold pt-1">Copy forwarded for information and necessary action to:</p>
                    <ol className="list-decimal pl-5 space-y-0.5 text-slate-800">
                      <li>The Sub-Inspector of Schools, <strong>{school.circle}</strong> Circle ({school.block}).</li>
                      <li>The Head Teacher / Teacher-in-Charge, <strong>{school.name}</strong> (UDISE: {school.udise}).</li>
                      <li><strong>{candidate.name}</strong>, Candidate Copy (Sl No. {String(candidate.sl).padStart(2, '0')}).</li>
                      <li>Office Copy / Guard File, DPSC, North 24 Parganas, Barasat.</li>
                    </ol>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
