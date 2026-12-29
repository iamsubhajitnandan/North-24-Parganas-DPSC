import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Files,
  Printer,
  Send,
  X,
} from 'lucide-react';
import {
  EVENT_META,
  type CounselingCandidate,
  type CounselingSchool,
} from '../../data/counselingData';
import {
  APPOINTMENT_MEMO_PREFIX,
  CHAIRMAN_SIGNATURE_SRC,
  DpscLetterheadHeader,
  OfficeMemorandumAppointmentLetter,
} from './CounselingDocumentsModal';

interface AllottedRow {
  candidate: CounselingCandidate;
  school: CounselingSchool;
  circleKey: string;
  circleLabel: string;
  hasMemo: boolean;
}

function normalizeCircleKey(circle?: string): string {
  return (circle || '').trim().toUpperCase().replace(/\s+/g, ' ');
}

function resolveAllottedRows(
  candidates: CounselingCandidate[],
  schools: CounselingSchool[]
): AllottedRow[] {
  const schoolByUdise = new Map<string, CounselingSchool>();
  for (const s of schools) {
    if (s.udise) schoolByUdise.set(s.udise.trim(), s);
  }

  return [...candidates]
    .sort((a, b) => a.sl - b.sl)
    .filter((c) => c.status === 'allotted' && (c.allottedSchoolUdise || c.allottedSchoolName))
    .map((c) => {
      const udiseKey = (c.allottedSchoolUdise || '').trim();
      const matched = udiseKey ? schoolByUdise.get(udiseKey) : undefined;
      const school: CounselingSchool = matched || {
        udise: c.allottedSchoolUdise || '',
        name: c.allottedSchoolName || 'School Pending',
        circle: c.allottedSchoolCircle || 'UNSPECIFIED',
        block: c.allottedSchoolBlock || '',
        subDivision: '',
        medium: 'Bengali',
        cwsnEnrolled: 0,
        status: 'blocked',
        allottedToSl: c.sl,
        allottedToName: c.name,
      };
      const rawCircle = (c.allottedSchoolCircle || school.circle || 'UNSPECIFIED').trim();
      const circleKey = normalizeCircleKey(rawCircle) || 'UNSPECIFIED';
      const circleLabel = circleKey;
      const hasMemo = Boolean((c.appointmentMemoNo || '').trim());
      return {
        candidate: c,
        school,
        circleKey,
        circleLabel,
        hasMemo,
      };
    });
}

function formatMemoDisplay(memoNo?: string): string {
  const trimmed = (memoNo || '').trim();
  return trimmed || 'Pending';
}

function formatDateDisplay(dateStr?: string): string {
  const trimmed = (dateStr || '').trim();
  return trimmed || EVENT_META.counselingDateDot;
}

/* ============================================================================
 * 1. Circle-wise S.I./S. Forwarding Letter (Official DPSC Pad) — Admin PDF
 * ============================================================================ */

export type ForwardingRecipientMode = 'si' | 'authorities';

const HIGHER_AUTHORITIES: Array<{
  id: 'commissioner' | 'wbbpe' | 'dipe';
  shortLabel: string;
  lines: string[];
}> = [
  {
    id: 'commissioner',
    shortLabel: 'Commissioner of School Education',
    lines: [
      'The Commissioner of School Education,',
      'Directorate of School Education, Govt. of West Bengal,',
      'BikashBhavan, 7th Floor, Salt Lake, Kolkata – 700 091.',
    ],
  },
  {
    id: 'wbbpe',
    shortLabel: 'Secretary, WBBPE',
    lines: [
      'The Secretary,',
      'West Bengal Board of Primary Education,',
      'DK – 7/1, Sector – II, Salt Lake, Kolkata – 700091.',
    ],
  },
  {
    id: 'dipe',
    shortLabel: 'DI of Schools (PE), North 24 Parganas',
    lines: [
      'The District Inspector of Schools (PE),',
      'North 24 Parganas.',
    ],
  },
];

const DEFAULT_SI_SUBJECT =
  'Forwarding of newly appointed Special Educator (Assistant Teacher) candidates with school allotment details.';
const DEFAULT_AUTHORITIES_SUBJECT =
  'Submission of list of allotted Special Educator (Assistant Teacher) candidates along with Absent list.';
const DEFAULT_COMMISSIONER_MEMO = '8033/Admin/1(3)';
const COMMISSIONER_COPY_FORWARDED_TO: string[] = [
  'The President, West Bengal Board of Primary Education, DK – 7/1, Sector – II, Salt Lake, Kolkata – 700091.',
  'The Secretary, West Bengal Board of Primary Education, DK – 7/1, Sector – II, Salt Lake, Kolkata – 700091.',
  'The District Inspector of Schools (PE), North 24 Parganas.',
];

interface CircleSiForwardingSheetProps {
  recipientMode: ForwardingRecipientMode;
  authoritySelection: 'all' | 'commissioner' | 'wbbpe' | 'dipe';
  isCombinedAll: boolean;
  singleCircleName?: string;
  circleNames: string[];
  rows: AllottedRow[];
  absentCandidates: CounselingCandidate[];
  includeAbsentList: boolean;
  totalPanelCount: number;
  memoNo: string;
  letterDate: string;
  subjectLine: string;
  customNote: string;
}

function CircleSiForwardingSheet({
  recipientMode,
  authoritySelection,
  isCombinedAll,
  singleCircleName,
  circleNames,
  rows,
  absentCandidates,
  includeAbsentList,
  totalPanelCount,
  memoNo,
  letterDate,
  subjectLine,
  customNote,
}: CircleSiForwardingSheetProps) {
  const trimmedMemo = memoNo.trim();
  const displayDate = letterDate.trim() || EVENT_META.counselingDateDot;
  const circleCount = circleNames.length;
  const circlesListText = circleNames.join(', ');
  const singleCircleUpper = (singleCircleName || circleNames[0] || '').trim().toUpperCase();
  const isAuthorities = recipientMode === 'authorities';
  const showAbsentSection = isAuthorities && includeAbsentList;
  const selectedAuthorities =
    authoritySelection === 'all'
      ? HIGHER_AUTHORITIES
      : HIGHER_AUTHORITIES.filter((a) => a.id === authoritySelection);

  const authorityMeritEntries = isAuthorities
    ? [
        ...rows.map((row) => ({
          kind: 'allotted' as const,
          sl: row.candidate.sl,
          row,
        })),
        ...(showAbsentSection
          ? absentCandidates.map((candidate) => ({
              kind: 'absent' as const,
              sl: candidate.sl,
              candidate,
            }))
          : []),
      ].sort((a, b) => a.sl - b.sl)
    : [];

  return (
    <div className="bg-white text-black font-serif leading-[1.48] px-5 sm:px-8 py-5 print:px-[3mm] print:py-[1mm] text-[13px] print:text-[9.6pt] print:leading-[1.4] flex flex-col">
      {/* One Single Official DPSC Letterhead Pad */}
      <DpscLetterheadHeader memoText={trimmedMemo || undefined} dateText={displayDate} showBlankLines={!trimmedMemo} />

      {/* Addressed Recipient Block */}
      <div className="mt-3.5 print:mt-2.5 space-y-1 text-[13px] print:text-[9.6pt]">
        <p className="font-bold">To,</p>
        {isAuthorities ? (
          <div className="space-y-1.5 pl-1">
            {selectedAuthorities.map((auth, idx) => (
              <div key={auth.id} className="leading-snug">
                {selectedAuthorities.length > 1 ? (
                  <p className="font-bold">
                    {idx + 1}. {auth.lines.join(' ')}
                  </p>
                ) : (
                  auth.lines.map((line, lineIdx) => (
                    <p key={lineIdx} className="font-bold">
                      {line}
                    </p>
                  ))
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-0.5">
            <p className="font-bold">The Sub-Inspector of Schools (S.I./S.),</p>
            {isCombinedAll ? (
              <p className="font-bold leading-snug">
                {circlesListText} {circleCount === 1 ? 'Circle' : 'Circles'},
              </p>
            ) : (
              <p className="font-bold">{singleCircleUpper} Circle,</p>
            )}
            <p className="font-bold">North 24 Parganas.</p>
          </div>
        )}
      </div>

      {/* Subject */}
      <div className="mt-3.5 print:mt-2.5 text-[13px] print:text-[9.6pt]">
        <p className="leading-snug">
          <span className="font-bold underline">Sub:</span>{' '}
          <span className="font-bold">{subjectLine}</span>
        </p>
      </div>

      {/* Salutation & Body */}
      <div className="mt-3 print:mt-2.5 space-y-2 text-[12.8px] print:text-[9.4pt] text-justify">
        <p className="font-semibold">Sir / Madam,</p>
        {isAuthorities ? (
          <p>
            In reference to the counseling held on <span className="font-bold">{EVENT_META.counselingDateDot}</span> for
            appointment to the post of Special Educator (Assistant Teacher in Primary Schools) under North 24 Parganas
            District Primary School Council, I am submitting herewith for your kind information and necessary action the
            report (as per merit list order) of <span className="font-bold">{rows.length}</span> allotted candidate{rows.length === 1 ? '' : 's'}
            {circleCount > 0 ? (
              <>
                {' '}across <span className="font-bold">{circleCount} {circleCount === 1 ? 'Circle' : 'Circles'}</span>
              </>
            ) : null}
            {showAbsentSection ? (
              <>
                {' '}and <span className="font-bold text-red-700">{absentCandidates.length} absent candidate{absentCandidates.length === 1 ? '' : 's'}</span>
              </>
            ) : null}{' '}
            out of <span className="font-bold">{totalPanelCount}</span> empanelled candidates:
          </p>
        ) : (
          <p>
            In reference to the counseling held on <span className="font-bold">{EVENT_META.counselingDateDot}</span> for
            appointment to the post of Special Educator (Assistant Teacher in Primary Schools) under North 24 Parganas
            District Primary School Council, I am forwarding herewith the particulars of the following{' '}
            <span className="font-bold">{rows.length}</span> candidate{rows.length === 1 ? '' : 's'} allotted to primary
            school{rows.length === 1 ? '' : 's'} under{' '}
            {isCombinedAll ? (
              <span className="font-bold">
                {circleCount} {circleCount === 1 ? 'Circle' : 'Circles'} ({circlesListText})
              </span>
            ) : (
              <span className="font-bold">{singleCircleUpper} Circle</span>
            )}
            , arranged by Circle, Name of the School, DISE Code, and Appointment Letter Memo No. &amp; Date:
          </p>
        )}
      </div>

      {/* Unified Table: Merit List Order Report (Higher Authorities) OR S.I./S. Allotted Forwarding Table */}
      <div className="mt-3.5 print:mt-2.5 overflow-x-auto">
        {isAuthorities && (
          <p className="text-[12px] print:text-[9pt] font-bold uppercase tracking-wide mb-1.5 underline">
            Merit List Order Counseling &amp; Allotment Report ({authorityMeritEntries.length} Candidates)
          </p>
        )}
        <table className="si-forward-table w-full border-collapse border border-black text-[11.2px] print:text-[8.1pt]">
          <thead>
            <tr className="bg-slate-100 print:bg-slate-100">
              <th className="border border-black px-1 py-1.5 text-center font-bold w-[36px]">
                Sl.
              </th>
              <th className="border border-black px-1.5 py-1.5 text-left font-bold">Name of the Candidate</th>
              <th className="border border-black px-1.5 py-1.5 text-left font-bold w-[84px]">Circle</th>
              <th className="border border-black px-1.5 py-1.5 text-left font-bold">Name of the School</th>
              <th className="border border-black px-1 py-1.5 text-center font-bold w-[86px]">DISE Code</th>
              <th className="border border-black px-1.5 py-1.5 text-left font-bold whitespace-nowrap">Appointment Letter Memo No. &amp; Date</th>
            </tr>
          </thead>
          <tbody>
            {isAuthorities ? (
              authorityMeritEntries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="border border-black px-3 py-3 text-center italic text-slate-700">
                    Nil — No allotted or absent candidates in the selected scope.
                  </td>
                </tr>
              ) : (
                authorityMeritEntries.map((entry) => {
                  if (entry.kind === 'absent') {
                    const c = entry.candidate;
                    const absentGuardianText = c.guardianName
                      ? `${c.relationType ? `${c.relationType} ` : ''}${c.guardianName}`
                      : '';
                    return (
                      <tr key={`absent-${c.sl}`} className="align-middle break-inside-avoid bg-red-50/70 print:bg-red-50">
                        <td className="border border-black px-1 py-2 text-center font-mono font-bold tabular-nums text-red-800">
                          {entry.sl}
                        </td>
                        <td className="border border-black px-1.5 py-2">
                          <p className="font-bold uppercase leading-snug text-black">{c.name}</p>
                          {absentGuardianText && (
                            <p className="text-[10.2px] print:text-[7.2pt] text-slate-800 leading-tight mt-0.5">
                              {absentGuardianText}
                            </p>
                          )}
                          {c.reg && (
                            <p className="text-[9.8px] print:text-[7pt] font-mono text-slate-700 leading-tight mt-0.5">
                              Reg.: {c.reg}
                            </p>
                          )}
                        </td>
                        <td
                          colSpan={4}
                          className="border border-black px-3 py-2 text-center align-middle bg-red-50 print:bg-red-50"
                        >
                          <span className="font-sans font-black uppercase text-red-600 text-[16px] sm:text-[18px] print:text-[13.5pt] tracking-[0.28em] leading-none">
                            ABSENT
                          </span>
                        </td>
                      </tr>
                    );
                  }

                  const { candidate: c, school: sc } = entry.row;
                  const guardianText = c.guardianName
                    ? `${c.relationType ? `${c.relationType} ` : ''}${c.guardianName}`
                    : '';
                  return (
                    <tr key={`allotted-${c.sl}`} className="align-top break-inside-avoid">
                      <td className="border border-black px-1.5 py-1.5 text-center font-mono font-bold tabular-nums">
                        {entry.sl}
                      </td>
                      <td className="border border-black px-2 py-1.5">
                        <p className="font-bold uppercase leading-snug">{c.name}</p>
                        {guardianText && (
                          <p className="text-[10.5px] print:text-[7.5pt] text-slate-800 leading-tight mt-0.5">
                            {guardianText}
                          </p>
                        )}
                        {c.reg && (
                          <p className="text-[10px] print:text-[7.3pt] font-mono text-slate-700 leading-tight mt-0.5">
                            Reg.: {c.reg}
                          </p>
                        )}
                      </td>
                      <td className="border border-black px-2 py-1.5 font-bold uppercase leading-snug">
                        {entry.row.circleLabel}
                      </td>
                      <td className="border border-black px-2 py-1.5">
                        <p className="font-bold uppercase leading-snug">{sc.name}</p>
                        {sc.block && (
                          <p className="text-[10px] print:text-[7.3pt] text-slate-800 leading-tight mt-0.5">
                            Block: {sc.block}
                          </p>
                        )}
                      </td>
                      <td className="border border-black px-1.5 py-1.5 text-center font-mono font-bold tabular-nums whitespace-nowrap">
                        {sc.udise || '—'}
                      </td>
                      <td className="border border-black px-1.5 py-1.5 whitespace-nowrap">
                        <p className={`font-mono font-bold leading-snug whitespace-nowrap text-[10.4px] print:text-[7.2pt] ${entry.row.hasMemo ? 'text-black' : 'text-red-700 italic'}`}>
                          {formatMemoDisplay(c.appointmentMemoNo)}
                        </p>
                        <p className="text-[10px] print:text-[7pt] font-mono mt-0.5 whitespace-nowrap">
                          Dt.: {formatDateDisplay(c.appointmentDate)}
                        </p>
                      </td>
                    </tr>
                  );
                })
              )
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="border border-black px-3 py-3 text-center italic text-slate-700">
                  Nil — No candidates allotted in the selected scope.
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => {
                const { candidate: c, school: sc } = row;
                const guardianText = c.guardianName
                  ? `${c.relationType ? `${c.relationType} ` : ''}${c.guardianName}`
                  : '';
                return (
                  <tr key={c.sl} className="align-top break-inside-avoid">
                    <td className="border border-black px-1.5 py-1.5 text-center font-mono font-bold tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="border border-black px-2 py-1.5">
                      <p className="font-bold uppercase leading-snug">{c.name}</p>
                      {guardianText && (
                        <p className="text-[10.5px] print:text-[7.5pt] text-slate-800 leading-tight mt-0.5">
                          {guardianText}
                        </p>
                      )}
                      {c.reg && (
                        <p className="text-[10px] print:text-[7.3pt] font-mono text-slate-700 leading-tight mt-0.5">
                          Reg.: {c.reg}
                        </p>
                      )}
                    </td>
                    <td className="border border-black px-2 py-1.5 font-bold uppercase leading-snug">
                      {row.circleLabel}
                    </td>
                    <td className="border border-black px-2 py-1.5">
                      <p className="font-bold uppercase leading-snug">{sc.name}</p>
                      {sc.block && (
                        <p className="text-[10px] print:text-[7.3pt] text-slate-800 leading-tight mt-0.5">
                          Block: {sc.block}
                        </p>
                      )}
                    </td>
                    <td className="border border-black px-1.5 py-1.5 text-center font-mono font-bold tabular-nums whitespace-nowrap">
                      {sc.udise || '—'}
                    </td>
                    <td className="border border-black px-1.5 py-1.5 whitespace-nowrap">
                      <p className={`font-mono font-bold leading-snug whitespace-nowrap text-[10.4px] print:text-[7.2pt] ${row.hasMemo ? 'text-black' : 'text-red-700 italic'}`}>
                        {formatMemoDisplay(c.appointmentMemoNo)}
                      </p>
                      <p className="text-[10px] print:text-[7pt] font-mono mt-0.5 whitespace-nowrap">
                        Dt.: {formatDateDisplay(c.appointmentDate)}
                      </p>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Forwarding Request & Single Chairman Signature Block (keep together on page break) */}
      <div className="break-inside-avoid">
        <div className="mt-3.5 print:mt-3 space-y-2 text-[12.6px] print:text-[9.2pt] text-justify">
          {isAuthorities ? (
            <p>
              This is submitted for your kind perusal, official record, and further necessary action.
            </p>
          ) : (
            <p>
              You are therefore requested to kindly verify all original testimonials, certificates, and documents of the
              above-mentioned candidate{rows.length === 1 ? '' : 's'} at the time of joining, accept their joining report
              for the allotted school{rows.length === 1 ? '' : 's'} mentioned above, and send a copy of the joining report
              duly countersigned to the undersigned at an early date for official record and necessary action.
            </p>
          )}
          {customNote.trim() && (
            <p className="pt-0.5">{customNote.trim()}</p>
          )}
        </div>

        {/* Closing & Single Chairman Forwarding Signature Block (with Chairman signature, No Sd/-) */}
        <div className="flex justify-end pt-6 print:pt-5 pr-2 pb-1">
          <div className="text-center w-80 space-y-0.5 text-[13px] print:text-[9.8pt]">
            <p className="mb-1">Yours faithfully,</p>
            <img
              src={CHAIRMAN_SIGNATURE_SRC}
              alt="Signature of Chairman, North 24 Parganas District Primary School Council"
              className="mx-auto h-14 print:h-[14mm] w-auto object-contain mix-blend-multiply -mb-1 select-none pointer-events-none"
            />
            <p className="font-bold">Chairman</p>
            <p className="font-bold leading-snug">North 24 Parganas District Primary School Council</p>
          </div>
        </div>

        {/* Copy Forwarded Endorsement (Commissioner letter only) */}
        {isAuthorities && authoritySelection === 'commissioner' && (
          <div className="mt-5 print:mt-4 pt-3 border-t border-slate-400 break-inside-avoid text-[12.4px] print:text-[9pt] leading-snug">
            <div className="flex items-baseline justify-between gap-4 font-bold mb-2">
              <p className="whitespace-nowrap">
                Memo No.:{' '}
                <span className="font-mono font-bold">{trimmedMemo || DEFAULT_COMMISSIONER_MEMO}</span>
              </p>
              <p className="whitespace-nowrap">
                Date: <span className="font-mono font-bold">{displayDate}</span>
              </p>
            </div>
            <p className="font-bold mb-1.5">
              Copy forwarded for kind information and necessary action to:
            </p>
            <ol className="list-decimal pl-5 space-y-1 font-semibold">
              {COMMISSIONER_COPY_FORWARDED_TO.map((line, idx) => (
                <li key={idx} className="leading-snug">
                  {line}
                </li>
              ))}
            </ol>
            <div className="flex justify-end pt-4 print:pt-3 pr-2 pb-1">
              <div className="text-center w-80 space-y-0.5 text-[12.6px] print:text-[9.4pt]">
                <img
                  src={CHAIRMAN_SIGNATURE_SRC}
                  alt="Signature of Chairman, North 24 Parganas District Primary School Council"
                  className="mx-auto h-12 print:h-[12mm] w-auto object-contain mix-blend-multiply -mb-1 select-none pointer-events-none"
                />
                <p className="font-bold">Chairman</p>
                <p className="font-bold leading-snug">North 24 Parganas District Primary School Council</p>
              </div>
            </div>
          </div>
        )}

        {/* Minimal Reference Footer */}
        <div className="mt-5 print:mt-4 pt-2 border-t border-slate-300 text-[10px] print:text-[7.4pt] text-slate-700 flex flex-wrap items-center justify-between gap-2">
          <span>
            {isAuthorities
              ? authoritySelection === 'commissioner'
                ? 'Submitted to: Commissioner of School Education · Copy forwarded to: President WBBPE, Secretary WBBPE & DI (PE)'
                : `Submitted to: ${
                    authoritySelection === 'all'
                      ? 'Commissioner of School Education, Secretary WBBPE & DI of Schools (PE)'
                      : selectedAuthorities[0]?.shortLabel || ''
                  }`
              : `Forwarded exclusively to: Sub-Inspector of Schools (S.I./S.), ${
                  isCombinedAll
                    ? `${circleCount} concerned circle${circleCount === 1 ? '' : 's'}`
                    : `${singleCircleUpper} Circle`
                }`}
          </span>
          <span className="font-mono">
            Allotted: {rows.length} · Circles: {circleCount}
            {showAbsentSection ? ` · Absent: ${absentCandidates.length}` : ''}
          </span>
        </div>
      </div>
    </div>
  );
}

const ALL_CIRCLES_KEY = '__ALL_CIRCLES__';

export function CircleSiForwardingModal({
  open,
  candidates,
  schools,
  onClose,
  onPrinted,
}: {
  open: boolean;
  candidates: CounselingCandidate[];
  schools: CounselingSchool[];
  onClose: () => void;
  onPrinted?: (info: {
    circleLabel: string;
    count: number;
    mode: 'single' | 'all';
    recipientMode?: ForwardingRecipientMode;
    absentCount?: number;
  }) => void;
}) {
  const [recipientMode, setRecipientMode] = useState<ForwardingRecipientMode>('si');
  const [authoritySelection, setAuthoritySelection] = useState<'all' | 'commissioner' | 'wbbpe' | 'dipe'>('commissioner');
  const [includeAbsentList, setIncludeAbsentList] = useState<boolean>(true);
  const [selectedCircleKey, setSelectedCircleKey] = useState<string>(ALL_CIRCLES_KEY);
  const [sortOrder, setSortOrder] = useState<'circle' | 'sl'>('circle');
  const [memoSuffix, setMemoSuffix] = useState('');
  const [letterDate, setLetterDate] = useState<string>(EVENT_META.counselingDateDot);
  const [subjectLine, setSubjectLine] = useState<string>(DEFAULT_SI_SUBJECT);
  const [customNote, setCustomNote] = useState('');
  const [printMode, setPrintMode] = useState(false);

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

  const switchRecipientMode = (next: ForwardingRecipientMode) => {
    setRecipientMode(next);
    if (next === 'authorities') {
      if (subjectLine === DEFAULT_SI_SUBJECT) {
        setSubjectLine(DEFAULT_AUTHORITIES_SUBJECT);
      }
      if (!memoSuffix.trim() && authoritySelection === 'commissioner') {
        setMemoSuffix(DEFAULT_COMMISSIONER_MEMO);
      }
    } else if (next === 'si') {
      if (subjectLine === DEFAULT_AUTHORITIES_SUBJECT) {
        setSubjectLine(DEFAULT_SI_SUBJECT);
      }
      if (memoSuffix.trim() === DEFAULT_COMMISSIONER_MEMO) {
        setMemoSuffix('');
      }
    }
  };

  const allottedRows = useMemo(
    () => resolveAllottedRows(candidates, schools),
    [candidates, schools]
  );

  const absentCandidates = useMemo(
    () => [...candidates].filter((c) => c.status === 'absent').sort((a, b) => a.sl - b.sl),
    [candidates]
  );

  const circleGroups = useMemo(() => {
    const map = new Map<string, { key: string; label: string; rows: AllottedRow[] }>();
    for (const row of allottedRows) {
      const existing = map.get(row.circleKey);
      if (existing) {
        existing.rows.push(row);
      } else {
        map.set(row.circleKey, {
          key: row.circleKey,
          label: row.circleLabel,
          rows: [row],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [allottedRows]);

  useEffect(() => {
    if (!open) return;
    if (
      selectedCircleKey !== ALL_CIRCLES_KEY &&
      !circleGroups.some((g) => g.key === selectedCircleKey)
    ) {
      setSelectedCircleKey(ALL_CIRCLES_KEY);
    }
  }, [open, circleGroups, selectedCircleKey]);

  const isAuthorities = recipientMode === 'authorities';
  const isCombinedAll = isAuthorities || selectedCircleKey === ALL_CIRCLES_KEY;

  const activeGroup = useMemo(
    () => (isCombinedAll ? null : circleGroups.find((g) => g.key === selectedCircleKey) || null),
    [isCombinedAll, circleGroups, selectedCircleKey]
  );

  const rowsToRender = useMemo(() => {
    const base = isCombinedAll ? [...allottedRows] : [...(activeGroup?.rows || [])];
    if (sortOrder === 'circle') {
      base.sort(
        (a, b) =>
          a.circleLabel.localeCompare(b.circleLabel) || a.candidate.sl - b.candidate.sl
      );
    } else {
      base.sort((a, b) => a.candidate.sl - b.candidate.sl);
    }
    return base;
  }, [isCombinedAll, allottedRows, activeGroup, sortOrder]);

  const concernedCircleNames = useMemo(() => {
    const set = new Set<string>();
    for (const r of rowsToRender) set.add(r.circleLabel);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rowsToRender]);

  const missingMemoCount = useMemo(
    () => rowsToRender.filter((r) => !r.hasMemo).length,
    [rowsToRender]
  );

  if (!open) return null;

  const trimmedMemoInput = memoSuffix.trim();
  const fullMemoNo = trimmedMemoInput
    ? trimmedMemoInput.toUpperCase().startsWith(APPOINTMENT_MEMO_PREFIX)
      ? trimmedMemoInput
      : `${trimmedMemoInput}`
    : '';

  const canPrint = isAuthorities
    ? rowsToRender.length > 0 || (includeAbsentList && absentCandidates.length > 0)
    : rowsToRender.length > 0;

  const handlePrint = () => {
    if (!canPrint) return;
    setPrintMode(true);
    try {
      onPrinted?.({
        circleLabel: isAuthorities
          ? authoritySelection === 'commissioner'
            ? 'Commissioner (Copy fwd: President WBBPE, Secretary WBBPE & DI PE)'
            : authoritySelection === 'all'
              ? 'Commissioner, Secretary WBBPE & DI (PE)'
              : HIGHER_AUTHORITIES.find((a) => a.id === authoritySelection)?.shortLabel || 'Higher Authority'
          : isCombinedAll
            ? `Single Combined Letter (${concernedCircleNames.length} Circles)`
            : activeGroup?.label || '',
        count: rowsToRender.length,
        mode: isCombinedAll ? 'all' : 'single',
        recipientMode,
        absentCount: isAuthorities && includeAbsentList ? absentCandidates.length : 0,
      });
    } catch {
      // Never block printing if audit logging fails
    }
    window.setTimeout(() => {
      window.print();
    }, 150);
  };

  const printPortalContent = (
    <div id="counseling-si-forward-print-portal" aria-hidden="true">
      <CircleSiForwardingSheet
        recipientMode={recipientMode}
        authoritySelection={authoritySelection}
        isCombinedAll={isCombinedAll}
        singleCircleName={activeGroup?.label}
        circleNames={concernedCircleNames}
        rows={rowsToRender}
        absentCandidates={absentCandidates}
        includeAbsentList={includeAbsentList}
        totalPanelCount={candidates.length}
        memoNo={fullMemoNo}
        letterDate={letterDate}
        subjectLine={subjectLine}
        customNote={customNote}
      />
    </div>
  );

  return (
    <>
      {printMode && (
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
            body > *:not(#counseling-si-forward-print-portal) {
              display: none !important;
            }
            #counseling-si-forward-print-portal, #counseling-si-forward-print-portal * {
              box-sizing: border-box !important;
            }
            #counseling-si-forward-print-portal {
              display: block !important;
              position: static !important;
              width: 100% !important;
              margin: 0 !important;
              padding: 0 !important;
              background: #ffffff !important;
            }
            #counseling-si-forward-print-portal .si-forward-table thead {
              display: table-header-group !important;
            }
            #counseling-si-forward-print-portal .si-forward-table tr {
              page-break-inside: avoid !important;
              break-inside: avoid !important;
            }
            #counseling-si-forward-print-portal .break-inside-avoid {
              page-break-inside: avoid !important;
              break-inside: avoid !important;
            }
            @page {
              size: A4 portrait;
              margin: 6mm 8mm;
            }
          }
        `}</style>
      )}
      {printMode && typeof document !== 'undefined' && createPortal(printPortalContent, document.body)}

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Official DPSC Forwarding Letter"
        className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 flex flex-col items-center"
      >
        <div className="w-full max-w-5xl bg-slate-100 rounded-2xl border border-slate-300 shadow-2xl overflow-hidden my-auto">
          {/* Header Bar */}
          <div className="bg-slate-950 text-white px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b-2 border-orange-600">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <Send className="size-3.5" />
                {isAuthorities
                  ? 'Official DPSC Pad · Forwarding to Commissioner, WBBPE & DI (PE) with Absent List'
                  : 'Official DPSC Pad · Single Forwarding Letter to S.I./S.'}
              </p>
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                {isAuthorities
                  ? 'Forwarding Letter (Allotted + Absent List) to Higher Authorities'
                  : isCombinedAll
                    ? 'Single Combined Forwarding Letter (All Allotted Circles & Candidates)'
                    : `Forwarding Letter — ${activeGroup?.label || ''} Circle (S.I./S.)`}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrint}
                disabled={!canPrint}
                className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-50 disabled:cursor-not-allowed px-3.5 py-2 text-xs font-extrabold text-white cursor-pointer shadow-xs"
              >
                <Printer className="size-4" />
                Print Single Letter (PDF)
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Forwarding Letter modal"
                className="rounded-lg bg-white/10 hover:bg-white/20 p-2 text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>

          {/* Controls */}
          <div className="bg-white border-b border-slate-300 px-4 sm:px-6 py-4 space-y-3">
            {/* Recipient Mode Switch */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mr-1">
                  Forward To:
                </span>
                <button
                  type="button"
                  onClick={() => switchRecipientMode('si')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-extrabold border cursor-pointer transition-colors ${
                    !isAuthorities
                      ? 'bg-slate-900 text-amber-300 border-slate-900'
                      : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                  }`}
                >
                  S.I./S. (Allotted Only)
                </button>
                <button
                  type="button"
                  onClick={() => switchRecipientMode('authorities')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-extrabold border cursor-pointer transition-colors ${
                    isAuthorities
                      ? 'bg-sky-700 text-white border-sky-700'
                      : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                  }`}
                >
                  Commissioner / WBBPE / DI (PE) + Absent List ({absentCandidates.length})
                </button>
              </div>
              {isAuthorities && (
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeAbsentList}
                    onChange={(e) => setIncludeAbsentList(e.target.checked)}
                    className="size-4 accent-sky-700 rounded cursor-pointer"
                  />
                  Include Absent List ({absentCandidates.length})
                </label>
              )}
            </div>

            {circleGroups.length === 0 && !isAuthorities ? (
              <div className="rounded-lg bg-amber-50 border border-amber-300 px-4 py-3 text-xs font-semibold text-amber-950 flex items-start gap-2">
                <AlertTriangle className="size-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  No candidates have been allotted a school yet. Once schools are allotted at the Appointment Desk, they will appear here automatically.
                </span>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  {/* Circle Filter (S.I./S.) OR Authority Selector */}
                  <div className="md:col-span-5">
                    {isAuthorities ? (
                      <>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Addressed Authority
                        </label>
                        <select
                          value={authoritySelection}
                          onChange={(e) => {
                            const nextAuth = e.target.value as 'all' | 'commissioner' | 'wbbpe' | 'dipe';
                            setAuthoritySelection(nextAuth);
                            if (nextAuth === 'commissioner' && !memoSuffix.trim()) {
                              setMemoSuffix(DEFAULT_COMMISSIONER_MEMO);
                            }
                          }}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                        >
                          <option value="commissioner">
                            To Commissioner (Copy fwd: President, Secretary WBBPE &amp; DI PE)
                          </option>
                          <option value="all">
                            All 3 Authorities (Commissioner, Secretary WBBPE &amp; DI PE)
                          </option>
                          <option value="wbbpe">
                            Secretary, West Bengal Board of Primary Education Only
                          </option>
                          <option value="dipe">
                            District Inspector of Schools (PE), North 24 Parganas Only
                          </option>
                        </select>
                      </>
                    ) : (
                      <>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Include Circles (S.I./S.)
                        </label>
                        <select
                          value={selectedCircleKey}
                          onChange={(e) => setSelectedCircleKey(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                        >
                          <option value={ALL_CIRCLES_KEY}>
                            ALL CIRCLES — Single Combined Letter ({allottedRows.length} candidates, {circleGroups.length} circles)
                          </option>
                          {circleGroups.map((g) => (
                            <option key={g.key} value={g.key}>
                              {g.label} CIRCLE Only ({g.rows.length} candidate{g.rows.length === 1 ? '' : 's'})
                            </option>
                          ))}
                        </select>
                      </>
                    )}
                  </div>

                  {/* Row Order inside the Single Letter */}
                  <div className="md:col-span-3">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Table Row Order
                    </label>
                    {isAuthorities ? (
                      <div className="w-full rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-[11px] font-extrabold text-sky-900 text-center">
                        Merit List Order (Sl. 1–{candidates.length})
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 rounded-lg border border-slate-300 overflow-hidden bg-slate-100">
                        <button
                          type="button"
                          onClick={() => setSortOrder('circle')}
                          className={`px-2 py-2 text-[11px] font-extrabold cursor-pointer transition-colors ${
                            sortOrder === 'circle'
                              ? 'bg-slate-900 text-amber-300'
                              : 'text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          By Circle
                        </button>
                        <button
                          type="button"
                          onClick={() => setSortOrder('sl')}
                          className={`px-2 py-2 text-[11px] font-extrabold cursor-pointer transition-colors ${
                            sortOrder === 'sl'
                              ? 'bg-slate-900 text-amber-300'
                              : 'text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          By Sl. No.
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Forwarding Letter Memo No. */}
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Memo No. (Optional)
                    </label>
                    <input
                      type="text"
                      value={memoSuffix}
                      onChange={(e) => setMemoSuffix(e.target.value)}
                      placeholder="e.g. FWD/SPTR-2025/01"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>

                  {/* Letter Date */}
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Letter Date
                    </label>
                    <input
                      type="text"
                      value={letterDate}
                      onChange={(e) => setLetterDate(e.target.value)}
                      placeholder={EVENT_META.counselingDateDot}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Subject Line
                    </label>
                    <input
                      type="text"
                      value={subjectLine}
                      onChange={(e) => setSubjectLine(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Additional Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={customNote}
                      onChange={(e) => setCustomNote(e.target.value)}
                      placeholder={
                        isAuthorities
                          ? 'Optional note to Commissioner / WBBPE / DI (PE)'
                          : 'Optional extra instruction to S.I./S.'
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2 text-slate-700 font-semibold">
                    <Building2 className="size-3.5 text-orange-600" />
                    <span>
                      <strong>1 single letter</strong> · <strong>{rowsToRender.length}</strong> allotted across{' '}
                      <strong>{concernedCircleNames.length}</strong> circle{concernedCircleNames.length === 1 ? '' : 's'}
                      {isAuthorities && includeAbsentList ? (
                        <>
                          {' '}· <strong>{absentCandidates.length}</strong> absent
                        </>
                      ) : null}
                    </span>
                  </div>
                  {missingMemoCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 border border-amber-300 px-2 py-0.5 font-bold text-amber-900">
                      <AlertTriangle className="size-3.5 text-amber-600" />
                      {missingMemoCount} candidate{missingMemoCount === 1 ? '' : 's'} missing Appointment Memo No. (shown as &ldquo;Pending&rdquo;)
                    </span>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Live Preview — Single Unified Forwarding Letter */}
          <div className="p-4 sm:p-6 bg-slate-200 max-h-[68vh] overflow-y-auto">
            {!canPrint ? (
              <div className="bg-white rounded-xl border border-slate-300 p-10 text-center text-sm text-slate-500">
                No allotted or absent candidates available to generate a forwarding letter.
              </div>
            ) : (
              <div className="mx-auto max-w-[840px] bg-white shadow-lg border border-slate-300 rounded-sm overflow-hidden">
                <CircleSiForwardingSheet
                  recipientMode={recipientMode}
                  authoritySelection={authoritySelection}
                  isCombinedAll={isCombinedAll}
                  singleCircleName={activeGroup?.label}
                  circleNames={concernedCircleNames}
                  rows={rowsToRender}
                  absentCandidates={absentCandidates}
                  includeAbsentList={includeAbsentList}
                  totalPanelCount={candidates.length}
                  memoNo={fullMemoNo}
                  letterDate={letterDate}
                  subjectLine={subjectLine}
                  customNote={customNote}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

/* ============================================================================
 * 2. Bulk Download / Print ALL Appointment Letters in a Single Click — Admin PDF
 * ============================================================================ */

export function BulkAppointmentLettersModal({
  open,
  candidates,
  schools,
  onClose,
  onPrinted,
}: {
  open: boolean;
  candidates: CounselingCandidate[];
  schools: CounselingSchool[];
  onClose: () => void;
  onPrinted?: (count: number, filterMode: 'all_allotted' | 'issued_only', withSignature?: boolean) => void;
}) {
  const [filterMode, setFilterMode] = useState<'all_allotted' | 'issued_only'>('all_allotted');
  const [showChairmanSignature, setShowChairmanSignature] = useState<boolean>(true);
  const [printMode, setPrintMode] = useState(false);

  useEffect(() => {
    if (!printMode) return;
    const onAfter = () => setPrintMode(false);
    window.addEventListener('afterprint', onAfter);
    const timer = window.setTimeout(() => setPrintMode(false), 18000);
    return () => {
      window.removeEventListener('afterprint', onAfter);
      window.clearTimeout(timer);
    };
  }, [printMode]);

  const allAllotted = useMemo(
    () => resolveAllottedRows(candidates, schools),
    [candidates, schools]
  );

  const issuedOnly = useMemo(
    () => allAllotted.filter((r) => r.hasMemo),
    [allAllotted]
  );

  const missingMemoRows = useMemo(
    () => allAllotted.filter((r) => !r.hasMemo),
    [allAllotted]
  );

  const rowsToPrint = filterMode === 'issued_only' ? issuedOnly : allAllotted;

  if (!open) return null;

  const handleBulkPrint = (withSigOverride?: boolean) => {
    if (rowsToPrint.length === 0) return;
    const effectiveSig = typeof withSigOverride === 'boolean' ? withSigOverride : showChairmanSignature;
    setShowChairmanSignature(effectiveSig);
    setPrintMode(true);
    try {
      onPrinted?.(rowsToPrint.length, filterMode, effectiveSig);
    } catch {
      // Never block printing if audit logging fails
    }
    window.setTimeout(() => {
      window.print();
    }, 220);
  };

  const printPortalContent = (
    <div id="counseling-bulk-letters-print-portal" aria-hidden="true">
      {rowsToPrint.map((row, idx) => (
        <div
          key={row.candidate.sl}
          className={idx < rowsToPrint.length - 1 ? 'bulk-appt-page-break' : 'bulk-appt-page-last'}
        >
          <OfficeMemorandumAppointmentLetter
            candidate={row.candidate}
            school={row.school}
            memoNo={row.candidate.appointmentMemoNo || ''}
            letterDate={row.candidate.appointmentDate || EVENT_META.counselingDateDot}
            showChairmanSignature={showChairmanSignature}
          />
        </div>
      ))}
    </div>
  );

  return (
    <>
      {printMode && (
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
            body > *:not(#counseling-bulk-letters-print-portal) {
              display: none !important;
            }
            #counseling-bulk-letters-print-portal, #counseling-bulk-letters-print-portal * {
              box-sizing: border-box !important;
            }
            #counseling-bulk-letters-print-portal {
              display: block !important;
              position: static !important;
              width: 100% !important;
              max-width: 198mm !important;
              margin: 0 auto !important;
              padding: 0 !important;
              background: #ffffff !important;
            }
            .bulk-appt-page-break {
              page-break-after: always !important;
              break-after: page !important;
              page-break-inside: avoid !important;
              break-inside: avoid !important;
            }
            .bulk-appt-page-last {
              page-break-after: auto !important;
              break-after: auto !important;
              page-break-inside: avoid !important;
              break-inside: avoid !important;
            }
            @page {
              size: A4 portrait;
              margin: 4mm 6mm;
            }
          }
        `}</style>
      )}
      {printMode && typeof document !== 'undefined' && createPortal(printPortalContent, document.body)}

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Bulk Download All Appointment Letters PDF"
        className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 flex flex-col items-center"
      >
        <div className="w-full max-w-5xl bg-slate-100 rounded-2xl border border-slate-300 shadow-2xl overflow-hidden my-auto">
          {/* Header Bar */}
          <div className="bg-slate-950 text-white px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b-2 border-emerald-500">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                <Files className="size-3.5" />
                Single-Click Batch PDF · 1 Candidate per A4 Page
              </p>
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                Bulk Download All Appointment Letters ({rowsToPrint.length})
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleBulkPrint(true)}
                disabled={rowsToPrint.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed px-3.5 py-2 text-xs font-extrabold text-white cursor-pointer shadow-xs"
              >
                <Printer className="size-4" />
                With Signature ({rowsToPrint.length} PDF)
              </button>
              <button
                type="button"
                onClick={() => handleBulkPrint(false)}
                disabled={rowsToPrint.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 border border-slate-500 disabled:opacity-50 disabled:cursor-not-allowed px-3.5 py-2 text-xs font-bold text-white cursor-pointer shadow-xs"
              >
                <Printer className="size-4" />
                Without Signature ({rowsToPrint.length} PDF)
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Bulk Appointment Letters modal"
                className="rounded-lg bg-white/10 hover:bg-white/20 p-2 text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>

          {/* Controls & Summary */}
          <div className="bg-white border-b border-slate-300 px-4 sm:px-6 py-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mr-1">
                  Include:
                </span>
                <button
                  type="button"
                  onClick={() => setFilterMode('all_allotted')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-extrabold border cursor-pointer transition-colors ${
                    filterMode === 'all_allotted'
                      ? 'bg-slate-900 text-amber-300 border-slate-900'
                      : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                  }`}
                >
                  All Allotted ({allAllotted.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('issued_only')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-extrabold border cursor-pointer transition-colors ${
                    filterMode === 'issued_only'
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                  }`}
                >
                  With Memo No. Only ({issuedOnly.length})
                </button>
                <span className="h-5 w-px bg-slate-300 mx-1 hidden sm:inline-block" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Signature:
                </span>
                <button
                  type="button"
                  onClick={() => setShowChairmanSignature(true)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-extrabold border cursor-pointer transition-colors ${
                    showChairmanSignature
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                  }`}
                >
                  With Signature
                </button>
                <button
                  type="button"
                  onClick={() => setShowChairmanSignature(false)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-extrabold border cursor-pointer transition-colors ${
                    !showChairmanSignature
                      ? 'bg-slate-900 text-amber-300 border-slate-900'
                      : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                  }`}
                >
                  Without Signature
                </button>
              </div>
              <p className="text-[11px] text-slate-600 font-semibold">
                Tip: In the print dialog, choose <strong>&ldquo;Save as PDF&rdquo;</strong> to download all {rowsToPrint.length} letter{rowsToPrint.length === 1 ? '' : 's'} as a single multi-page PDF.
              </p>
            </div>

            {allAllotted.length === 0 && (
              <div className="rounded-lg bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs font-semibold text-amber-950 flex items-center gap-2">
                <AlertTriangle className="size-4 text-amber-600 shrink-0" />
                No candidates have been allotted a school yet.
              </div>
            )}

            {missingMemoRows.length > 0 && (
              <div className="rounded-lg bg-amber-50 border border-amber-300 px-3.5 py-2 text-xs text-amber-950 flex items-start gap-2">
                <AlertTriangle className="size-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  <strong>{missingMemoRows.length}</strong> allotted candidate{missingMemoRows.length === 1 ? ' is' : 's are'} missing an Appointment Letter Memo No. (Sl.{' '}
                  {missingMemoRows.map((r) => String(r.candidate.sl).padStart(2, '0')).join(', ')}). Save their Memo No. at the Appointment Desk or switch to <strong>With Memo No. Only</strong>.
                </span>
              </div>
            )}

            {allAllotted.length > 0 && missingMemoRows.length === 0 && (
              <div className="rounded-lg bg-emerald-50 border border-emerald-300 px-3.5 py-2 text-xs text-emerald-950 font-semibold flex items-center gap-2">
                <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
                All {allAllotted.length} allotted candidate{allAllotted.length === 1 ? '' : 's'} have Memo Numbers ready for bulk PDF export.
              </div>
            )}
          </div>

          {/* Scrollable Preview List + Full Letter Preview */}
          <div className="p-4 sm:p-6 bg-slate-200 max-h-[68vh] overflow-y-auto space-y-5">
            {rowsToPrint.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-300 p-10 text-center text-sm text-slate-500">
                No appointment letters match the selected filter.
              </div>
            ) : (
              <>
                {/* Compact Index Table */}
                <div className="mx-auto max-w-[820px] bg-white rounded-lg border border-slate-300 overflow-hidden shadow-xs">
                  <div className="px-4 py-2 bg-slate-900 text-white text-xs font-extrabold flex items-center justify-between">
                    <span>Batch Contents ({rowsToPrint.length} Appointment Letter{rowsToPrint.length === 1 ? '' : 's'})</span>
                    <span className="font-mono text-amber-300">A4 Portrait · 1 Page Each</span>
                  </div>
                  <div className="overflow-x-auto max-h-52 overflow-y-auto">
                    <table className="w-full text-[11.5px] border-collapse">
                      <thead className="bg-slate-100 sticky top-0">
                        <tr>
                          <th className="text-left px-3 py-1.5 border-b border-slate-300 font-bold">Page</th>
                          <th className="text-left px-3 py-1.5 border-b border-slate-300 font-bold">Sl</th>
                          <th className="text-left px-3 py-1.5 border-b border-slate-300 font-bold">Candidate</th>
                          <th className="text-left px-3 py-1.5 border-b border-slate-300 font-bold">Memo No.</th>
                          <th className="text-left px-3 py-1.5 border-b border-slate-300 font-bold">School &amp; Circle</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rowsToPrint.map((row, idx) => (
                          <tr key={row.candidate.sl} className="border-b border-slate-200 last:border-b-0">
                            <td className="px-3 py-1.5 font-mono text-slate-600">{idx + 1}</td>
                            <td className="px-3 py-1.5 font-mono font-bold">#{String(row.candidate.sl).padStart(2, '0')}</td>
                            <td className="px-3 py-1.5 font-bold text-slate-900">{row.candidate.name}</td>
                            <td className={`px-3 py-1.5 font-mono ${row.hasMemo ? 'text-emerald-800 font-bold' : 'text-red-700 italic'}`}>
                              {row.candidate.appointmentMemoNo || 'Missing Memo No.'}
                            </td>
                            <td className="px-3 py-1.5 text-slate-700">
                              {row.school.name} <span className="text-slate-500">({row.circleLabel})</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Exact Official Appointment Letter Pages Preview */}
                {rowsToPrint.map((row, idx) => (
                  <div
                    key={row.candidate.sl}
                    className="mx-auto max-w-[820px] bg-white shadow-lg border border-slate-300 rounded-sm overflow-hidden"
                  >
                    <div className="bg-slate-800 text-white px-4 py-1 text-[10.5px] font-bold flex items-center justify-between">
                      <span>Page {idx + 1} of {rowsToPrint.length} — Sl No. {String(row.candidate.sl).padStart(2, '0')} ({row.candidate.name})</span>
                      <span className="font-mono text-amber-300">{row.candidate.appointmentMemoNo || 'Memo Pending'}</span>
                    </div>
                    <OfficeMemorandumAppointmentLetter
                      candidate={row.candidate}
                      school={row.school}
                      memoNo={row.candidate.appointmentMemoNo || ''}
                      letterDate={row.candidate.appointmentDate || EVENT_META.counselingDateDot}
                      showChairmanSignature={showChairmanSignature}
                    />
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
