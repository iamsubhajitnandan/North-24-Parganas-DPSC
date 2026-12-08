import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Filter,
  GitCompare,
  MinusCircle,
  Search,
  Users,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { normalizePenId } from '../../data/defaults';
import type {
  Gender,
  GroupCode,
  PanchayatId,
  PortalConfig,
  SchoolRegistration,
  SportsEventConfig,
  StudentEntry,
} from '../../types/sports';

interface EventClashCheckerPanelProps {
  portalConfig: PortalConfig;
  registrations: SchoolRegistration[];
  students: StudentEntry[];
  onShowToast?: (msg: string) => void;
}

interface JumpCheckOutcome {
  event: SportsEventConfig | null;
  jumpParticipantsCount: number;
  clashingStudents: StudentEntry[];
  applicable: boolean;
  canRunSimultaneously: boolean;
}

interface RunningSlotClashRow {
  slotKey: string;
  groupCode: GroupCode;
  gender: Gender;
  runningEvent: SportsEventConfig;
  runningParticipants: StudentEntry[];
  longJump: JumpCheckOutcome;
  highJump: JumpCheckOutcome;
  jumpVsJumpClashes: StudentEntry[];
  totalUniqueClashingStudents: number;
}

const GROUPS: GroupCode[] = ['A', 'B', 'C'];
const GENDERS: Gender[] = ['Boys', 'Girls'];

function isLongJumpEvent(ev: SportsEventConfig): boolean {
  const s = `${ev.id} ${ev.name}`.toLowerCase();
  return s.includes('long') && s.includes('jump');
}

function isHighJumpEvent(ev: SportsEventConfig): boolean {
  const s = `${ev.id} ${ev.name}`.toLowerCase();
  return s.includes('high') && s.includes('jump');
}

function findClashingStudents(
  cohort: StudentEntry[],
  eventAId: string,
  eventBId: string
): StudentEntry[] {
  const directMatches: StudentEntry[] = [];
  const seenIds = new Set<string>();

  const penToEventA = new Set<string>();
  for (const stu of cohort) {
    if (stu.eventIds.includes(eventAId)) {
      const pen = normalizePenId(stu.penId).toUpperCase();
      if (pen && pen !== 'NA') penToEventA.add(pen);
    }
  }

  for (const stu of cohort) {
    const inA = stu.eventIds.includes(eventAId);
    const inB = stu.eventIds.includes(eventBId);
    const pen = normalizePenId(stu.penId).toUpperCase();
    const penClash = inB && pen !== '' && pen !== 'NA' && penToEventA.has(pen);
    if ((inA && inB) || penClash) {
      if (!seenIds.has(stu.id)) {
        seenIds.add(stu.id);
        directMatches.push(stu);
      }
    }
  }

  return directMatches.sort((a, b) => {
    const chestA = a.chestNumber || 'ZZZ';
    const chestB = b.chestNumber || 'ZZZ';
    if (chestA !== chestB) return chestA.localeCompare(chestB);
    return a.fullName.localeCompare(b.fullName);
  });
}

export function EventClashCheckerPanel({
  portalConfig,
  registrations,
  students,
  onShowToast,
}: EventClashCheckerPanelProps) {
  const [scope, setScope] = useState<'all' | 'approved'>('all');
  const [gpFilter, setGpFilter] = useState<'ALL' | PanchayatId>('ALL');

  // Interactive selector state
  const [selectedGroup, setSelectedGroup] = useState<GroupCode>('B');
  const [selectedGender, setSelectedGender] = useState<Gender>('Boys');
  const [selectedRunEventId, setSelectedRunEventId] = useState<string>('b-100m-run');

  // Matrix filters
  const [matrixGroupFilter, setMatrixGroupFilter] = useState<'ALL' | GroupCode>('ALL');
  const [matrixGenderFilter, setMatrixGenderFilter] = useState<'ALL' | Gender>('ALL');
  const [matrixStatusFilter, setMatrixStatusFilter] = useState<'ALL' | 'clashes' | 'safe'>('ALL');
  const [candidateSearch, setCandidateSearch] = useState('');

  const approvedRegIds = useMemo(() => {
    return new Set(registrations.filter((r) => r.status === 'approved').map((r) => r.id));
  }, [registrations]);

  const scopedStudents = useMemo(() => {
    return students.filter((stu) => {
      if (scope === 'approved' && !approvedRegIds.has(stu.registrationId)) return false;
      if (gpFilter !== 'ALL' && stu.panchayatId !== gpFilter) return false;
      return true;
    });
  }, [students, scope, approvedRegIds, gpFilter]);

  const matrixRows = useMemo<RunningSlotClashRow[]>(() => {
    const rows: RunningSlotClashRow[] = [];

    for (const groupCode of GROUPS) {
      const groupEvents = portalConfig.events.filter((e) => e.active && e.groupCode === groupCode);
      const trackEvents = groupEvents.filter((e) => e.category === 'Track');
      const longJumpEv = groupEvents.find(isLongJumpEvent) ?? null;
      const highJumpEv = groupEvents.find(isHighJumpEvent) ?? null;

      for (const gender of GENDERS) {
        const cohort = scopedStudents.filter(
          (s) => s.groupCode === groupCode && s.gender === gender
        );

        const ljEligible =
          longJumpEv && (longJumpEv.gender === 'Both' || longJumpEv.gender === gender)
            ? longJumpEv
            : null;
        const hjEligible =
          highJumpEv && (highJumpEv.gender === 'Both' || highJumpEv.gender === gender)
            ? highJumpEv
            : null;

        const ljParticipantsCount = ljEligible
          ? cohort.filter((s) => s.eventIds.includes(ljEligible.id)).length
          : 0;
        const hjParticipantsCount = hjEligible
          ? cohort.filter((s) => s.eventIds.includes(hjEligible.id)).length
          : 0;

        const jumpVsJumpClashes =
          ljEligible && hjEligible ? findClashingStudents(cohort, ljEligible.id, hjEligible.id) : [];

        for (const runEv of trackEvents) {
          if (runEv.gender !== 'Both' && runEv.gender !== gender) continue;
          const runParticipants = cohort.filter((s) => s.eventIds.includes(runEv.id));

          const ljClashes = ljEligible ? findClashingStudents(cohort, runEv.id, ljEligible.id) : [];
          const hjClashes = hjEligible ? findClashingStudents(cohort, runEv.id, hjEligible.id) : [];

          const uniqueIds = new Set<string>([
            ...ljClashes.map((s) => s.id),
            ...hjClashes.map((s) => s.id),
          ]);

          rows.push({
            slotKey: `${groupCode}__${gender}__${runEv.id}`,
            groupCode,
            gender,
            runningEvent: runEv,
            runningParticipants: runParticipants,
            longJump: {
              event: ljEligible,
              jumpParticipantsCount: ljParticipantsCount,
              clashingStudents: ljClashes,
              applicable: Boolean(ljEligible),
              canRunSimultaneously: Boolean(ljEligible) && ljClashes.length === 0,
            },
            highJump: {
              event: hjEligible,
              jumpParticipantsCount: hjParticipantsCount,
              clashingStudents: hjClashes,
              applicable: Boolean(hjEligible),
              canRunSimultaneously: Boolean(hjEligible) && hjClashes.length === 0,
            },
            jumpVsJumpClashes,
            totalUniqueClashingStudents: uniqueIds.size,
          });
        }
      }
    }

    return rows;
  }, [portalConfig.events, scopedStudents]);

  const runningEventsForSelected = useMemo(() => {
    return matrixRows.filter(
      (r) => r.groupCode === selectedGroup && r.gender === selectedGender
    );
  }, [matrixRows, selectedGroup, selectedGender]);

  const activeRow = useMemo<RunningSlotClashRow | null>(() => {
    const exact = runningEventsForSelected.find(
      (r) => r.runningEvent.id === selectedRunEventId
    );
    return exact ?? runningEventsForSelected[0] ?? null;
  }, [runningEventsForSelected, selectedRunEventId]);

  const summaryStats = useMemo(() => {
    let totalSlots = matrixRows.length;
    let bothSafeSlots = 0;
    let longJumpClashSlots = 0;
    let highJumpClashSlots = 0;
    let totalClashInstances = 0;

    for (const row of matrixRows) {
      const ljClash = row.longJump.applicable && row.longJump.clashingStudents.length > 0;
      const hjClash = row.highJump.applicable && row.highJump.clashingStudents.length > 0;
      if (ljClash) longJumpClashSlots += 1;
      if (hjClash) highJumpClashSlots += 1;
      if (!ljClash && !hjClash) bothSafeSlots += 1;
      totalClashInstances +=
        row.longJump.clashingStudents.length + row.highJump.clashingStudents.length;
    }

    return {
      totalSlots,
      bothSafeSlots,
      longJumpClashSlots,
      highJumpClashSlots,
      totalClashInstances,
    };
  }, [matrixRows]);

  const filteredMatrixRows = useMemo(() => {
    const q = candidateSearch.trim().toLowerCase();
    return matrixRows.filter((row) => {
      if (matrixGroupFilter !== 'ALL' && row.groupCode !== matrixGroupFilter) return false;
      if (matrixGenderFilter !== 'ALL' && row.gender !== matrixGenderFilter) return false;
      const hasAnyClash = row.totalUniqueClashingStudents > 0;
      if (matrixStatusFilter === 'clashes' && !hasAnyClash) return false;
      if (matrixStatusFilter === 'safe' && hasAnyClash) return false;
      if (q) {
        const allClashes = [...row.longJump.clashingStudents, ...row.highJump.clashingStudents];
        const matchRow =
          row.runningEvent.name.toLowerCase().includes(q) ||
          `group ${row.groupCode} ${row.gender}`.toLowerCase().includes(q) ||
          allClashes.some(
            (s) =>
              s.fullName.toLowerCase().includes(q) ||
              s.schoolName.toLowerCase().includes(q) ||
              s.panchayatName.toLowerCase().includes(q) ||
              (s.chestNumber || '').toLowerCase().includes(q)
          );
        if (!matchRow) return false;
      }
      return true;
    });
  }, [matrixRows, matrixGroupFilter, matrixGenderFilter, matrixStatusFilter, candidateSearch]);

  const handleSelectGroupOrGender = (nextGroup: GroupCode, nextGender: Gender) => {
    setSelectedGroup(nextGroup);
    setSelectedGender(nextGender);
    const matching = matrixRows.find(
      (r) => r.groupCode === nextGroup && r.gender === nextGender
    );
    if (matching) {
      setSelectedRunEventId(matching.runningEvent.id);
    }
  };

  const handleExportClashPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

    // Header
    doc.setFillColor(184, 66, 8);
    doc.rect(0, 0, 297, 24, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(
      `${portalConfig.circleName.toUpperCase()} — TRACK vs JUMP CANDIDATE CLASH MATRIX`,
      14,
      11
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(
      `${portalConfig.seasonLabel} | Scope: ${scope === 'approved' ? 'Approved Teams Only' : 'All Submitted & Approved'} | Total Students Checked: ${scopedStudents.length}`,
      14,
      18
    );

    const tableBody = matrixRows.map((row) => {
      const ljStatus = !row.longJump.applicable
        ? 'N/A'
        : row.longJump.canRunSimultaneously
          ? `SAFE (0 Clash / ${row.longJump.jumpParticipantsCount} in LJ)`
          : `CLASH (${row.longJump.clashingStudents.length} Common)`;

      const hjStatus = !row.highJump.applicable
        ? 'N/A (Group A)'
        : row.highJump.canRunSimultaneously
          ? `SAFE (0 Clash / ${row.highJump.jumpParticipantsCount} in HJ)`
          : `CLASH (${row.highJump.clashingStudents.length} Common)`;

      const clashLines: string[] = [];
      row.longJump.clashingStudents.forEach((s) => {
        clashLines.push(
          `[LJ] ${s.chestNumber ? `#${s.chestNumber} ` : ''}${s.fullName} (${s.panchayatName} - ${s.schoolName})`
        );
      });
      row.highJump.clashingStudents.forEach((s) => {
        clashLines.push(
          `[HJ] ${s.chestNumber ? `#${s.chestNumber} ` : ''}${s.fullName} (${s.panchayatName} - ${s.schoolName})`
        );
      });

      return [
        `Group ${row.groupCode} (${row.gender})`,
        `${row.runningEvent.name} (${row.runningParticipants.length})`,
        ljStatus,
        hjStatus,
        clashLines.length > 0 ? clashLines.join('\n') : 'No candidate clash — Safe to run together',
      ];
    });

    autoTable(doc, {
      startY: 30,
      head: [
        [
          'Group & Category',
          'Running Event (Track)',
          'Long Jump (Same Group)',
          'High Jump (Same Group)',
          'Clashing Candidates (Hold Jump Until Track Finishes)',
        ],
      ],
      body: tableBody,
      styles: { fontSize: 8, cellPadding: 2.5, valign: 'top' },
      headStyles: { fillColor: [184, 66, 8], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 34, fontStyle: 'bold' },
        1: { cellWidth: 44 },
        2: { cellWidth: 42 },
        3: { cellWidth: 42 },
        4: { cellWidth: 107 },
      },
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && (hookData.column.index === 2 || hookData.column.index === 3)) {
          const txt = String(hookData.cell.raw || '');
          if (txt.startsWith('CLASH')) {
            hookData.cell.styles.textColor = [185, 28, 28];
            hookData.cell.styles.fontStyle = 'bold';
            hookData.cell.styles.fillColor = [254, 242, 242];
          } else if (txt.startsWith('SAFE')) {
            hookData.cell.styles.textColor = [4, 120, 87];
            hookData.cell.styles.fontStyle = 'bold';
            hookData.cell.styles.fillColor = [236, 253, 245];
          }
        }
      },
    });

    doc.save(`Track_vs_Jump_Clash_Matrix_${new Date().toISOString().slice(0, 10)}.pdf`);
    onShowToast?.('Downloaded Track vs Jump Candidate Clash Matrix PDF.');
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="bg-white border border-line rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wide text-saffron flex items-center gap-1.5">
              <GitCompare className="size-4 shrink-0" />
              Live Track vs Jump Parallel Scheduling &amp; Candidate Clash Checker
            </p>
            <h2 className="font-display text-xl font-extrabold text-ochre-deep">
              Check Whether Long Jump &amp; High Jump Can Run During Any Running Event
            </h2>
            <p className="text-xs text-ink-muted max-w-3xl">
              Select any Running event (Group A, B, or C · Boys or Girls) currently on the track to immediately verify whether the same group’s <strong>Long Jump</strong> and <strong>High Jump</strong> have common candidates or can run safely at the same time.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportClashPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-deep/90 cursor-pointer shrink-0"
          >
            <Download className="size-3.5" />
            Download Clash Matrix PDF
          </button>
        </div>

        {/* Scope & GP Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-line/70">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-ink-muted flex items-center gap-1">
              <Filter className="size-3.5" />
              Dataset:
            </span>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                scope === 'all'
                  ? 'bg-ochre-deep text-white border-ochre-deep'
                  : 'bg-white text-ink border-line hover:bg-surface'
              }`}
            >
              All Registered ({students.length})
            </button>
            <button
              type="button"
              onClick={() => setScope('approved')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                scope === 'approved'
                  ? 'bg-ochre-deep text-white border-ochre-deep'
                  : 'bg-white text-ink border-line hover:bg-surface'
              }`}
            >
              Approved Teams Only
            </button>

            <select
              value={gpFilter}
              onChange={(e) => setGpFilter(e.target.value as 'ALL' | PanchayatId)}
              className="px-3 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold text-ink"
            >
              <option value="ALL">All Circles ({portalConfig.panchayats.length})</option>
              {portalConfig.panchayats.map((gp) => (
                <option key={gp.id} value={gp.id}>
                  {gp.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
              <CheckCircle2 className="size-3.5 text-emerald-600" />
              {summaryStats.bothSafeSlots}/{summaryStats.totalSlots} Track Slots Completely Clash-Free
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-red-700">
              <AlertTriangle className="size-3.5 text-red-600" />
              {summaryStats.longJumpClashSlots} LJ · {summaryStats.highJumpClashSlots} HJ Slot Clashes
            </span>
          </div>
        </div>
      </div>

      {/* Interactive Ground Simulator */}
      <div className="bg-white border border-line rounded-xl p-5 space-y-5">
        <div className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wide text-ochre-deep">
            Step 1 — Select Running Event Currently on Track
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Group selector */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink-muted">Age Group</label>
              <div className="grid grid-cols-3 gap-1.5">
                {GROUPS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => handleSelectGroupOrGender(g, selectedGender)}
                    className={`py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      selectedGroup === g
                        ? 'bg-saffron text-white border-saffron'
                        : 'bg-surface text-ink border-line hover:bg-white'
                    }`}
                  >
                    Group {g}
                  </button>
                ))}
              </div>
            </div>

            {/* Gender selector */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink-muted">Category</label>
              <div className="grid grid-cols-2 gap-1.5">
                {GENDERS.map((gen) => (
                  <button
                    key={gen}
                    type="button"
                    onClick={() => handleSelectGroupOrGender(selectedGroup, gen)}
                    className={`py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      selectedGender === gen
                        ? 'bg-ochre-deep text-white border-ochre-deep'
                        : 'bg-surface text-ink border-line hover:bg-white'
                    }`}
                  >
                    {gen}
                  </button>
                ))}
              </div>
            </div>

            {/* Running Event selector */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink-muted">
                Running Event (Track)
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {runningEventsForSelected.map((row) => {
                  const selected = activeRow?.runningEvent.id === row.runningEvent.id;
                  const hasClash = row.totalUniqueClashingStudents > 0;
                  return (
                    <button
                      key={row.runningEvent.id}
                      type="button"
                      onClick={() => setSelectedRunEventId(row.runningEvent.id)}
                      className={`px-2.5 py-2 rounded-lg text-xs font-bold border text-left flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-saffron text-white border-saffron'
                          : 'bg-surface text-ink border-line hover:bg-white'
                      }`}
                    >
                      <span className="truncate">{row.runningEvent.name}</span>
                      <span
                        className={`font-mono text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                          selected
                            ? 'bg-white/20 text-white'
                            : hasClash
                              ? 'bg-red-100 text-red-800'
                              : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {hasClash ? `${row.totalUniqueClashingStudents} clash` : 'OK'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Step 2: Verdict Cards */}
        {activeRow && (
          <div className="space-y-4 pt-4 border-t border-line">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-ochre-deep">
                  Step 2 — Parallel Jump Compatibility for Group {activeRow.groupCode} ({activeRow.gender}) · {activeRow.runningEvent.name}
                </p>
                <p className="text-xs text-ink-muted mt-0.5">
                  <Users className="size-3.5 inline mr-1 -mt-0.5 text-saffron" />
                  <strong>{activeRow.runningParticipants.length}</strong> participant
                  {activeRow.runningParticipants.length === 1 ? '' : 's'} registered in{' '}
                  <strong>
                    Group {activeRow.groupCode} {activeRow.gender} {activeRow.runningEvent.name}
                  </strong>
                  .
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Long Jump Verdict Card */}
              <JumpVerdictCard
                title={`Group ${activeRow.groupCode} (${activeRow.gender}) — Long Jump`}
                area={activeRow.longJump.event?.groundArea || 'East Sand Pit'}
                runningEventName={activeRow.runningEvent.name}
                outcome={activeRow.longJump}
                notApplicableReason="Long Jump is not configured for this group."
              />

              {/* High Jump Verdict Card */}
              <JumpVerdictCard
                title={`Group ${activeRow.groupCode} (${activeRow.gender}) — High Jump`}
                area={activeRow.highJump.event?.groundArea || 'North Field Apron'}
                runningEventName={activeRow.runningEvent.name}
                outcome={activeRow.highJump}
                notApplicableReason="High Jump is not part of Group A events (only Groups B & C have High Jump)."
              />
            </div>

            {/* Same-Group Jump vs Jump Bonus Check */}
            {activeRow.longJump.applicable && activeRow.highJump.applicable && (
              <div
                className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
                  activeRow.jumpVsJumpClashes.length === 0
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                    : 'bg-amber-50 border-amber-300 text-amber-950'
                }`}
              >
                <div className="flex items-center gap-2">
                  {activeRow.jumpVsJumpClashes.length === 0 ? (
                    <CheckCircle2 className="size-4 text-emerald-700 shrink-0" />
                  ) : (
                    <AlertTriangle className="size-4 text-amber-700 shrink-0" />
                  )}
                  <span>
                    <strong>Long Jump vs High Jump (Group {activeRow.groupCode} {activeRow.gender}):</strong>{' '}
                    {activeRow.jumpVsJumpClashes.length === 0
                      ? '0 common candidates — Long Jump and High Jump for this group can run simultaneously.'
                      : `${activeRow.jumpVsJumpClashes.length} common candidate(s) in both Long Jump & High Jump: ${activeRow.jumpVsJumpClashes
                          .map((s) => `${s.chestNumber ? `#${s.chestNumber} ` : ''}${s.fullName} (${s.panchayatName})`)
                          .join(', ')}`}
                  </span>
                </div>
              </div>
            )}

            {/* Helpful note about other groups */}
            <div className="rounded-lg bg-surface border border-line px-4 py-2.5 text-xs text-ink-muted">
              <strong className="text-ochre-deep">Ground Scheduling Tip:</strong> Because every participant competes strictly in a single Age Group and Gender, any <strong>Long Jump</strong> or <strong>High Jump</strong> from a <em>different</em> Group or Gender (other than Group {activeRow.groupCode} {activeRow.gender}) is guaranteed to have <strong>0 candidate clashes</strong> and can always run simultaneously with {activeRow.runningEvent.name}.
            </div>
          </div>
        )}
      </div>

      {/* Master 12-Slot Clash Matrix Table */}
      <div className="bg-white border border-line rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-ochre-deep">
              Master Track vs Jump Clash Matrix (All Groups A, B, C · Boys &amp; Girls)
            </h3>
            <p className="text-xs text-ink-muted">
              Click any row to inspect the full candidate clash details above.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="size-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={candidateSearch}
                onChange={(e) => setCandidateSearch(e.target.value)}
                placeholder="Search student, chest, Circle..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-line bg-white text-xs w-48"
              />
            </div>
            <select
              value={matrixGroupFilter}
              onChange={(e) => setMatrixGroupFilter(e.target.value as 'ALL' | GroupCode)}
              className="px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold"
            >
              <option value="ALL">All Groups</option>
              <option value="A">Group A</option>
              <option value="B">Group B</option>
              <option value="C">Group C</option>
            </select>
            <select
              value={matrixGenderFilter}
              onChange={(e) => setMatrixGenderFilter(e.target.value as 'ALL' | Gender)}
              className="px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold"
            >
              <option value="ALL">Boys &amp; Girls</option>
              <option value="Boys">Boys</option>
              <option value="Girls">Girls</option>
            </select>
            <select
              value={matrixStatusFilter}
              onChange={(e) => setMatrixStatusFilter(e.target.value as 'ALL' | 'clashes' | 'safe')}
              className="px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold"
            >
              <option value="ALL">All Slots</option>
              <option value="clashes">Clashes Only</option>
              <option value="safe">Safe Only (0 Clashes)</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto border border-line rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-surface border-b border-line text-ochre-deep">
                <th className="py-2.5 px-3">Group &amp; Cat</th>
                <th className="py-2.5 px-3">Running Event</th>
                <th className="py-2.5 px-3">Same-Group Long Jump</th>
                <th className="py-2.5 px-3">Same-Group High Jump</th>
                <th className="py-2.5 px-3">Clashing Candidates</th>
                <th className="py-2.5 px-3 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredMatrixRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-ink-muted">
                    No running event slots match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredMatrixRows.map((row) => {
                  const isSelected = activeRow?.slotKey === row.slotKey;
                  return (
                    <tr
                      key={row.slotKey}
                      onClick={() => {
                        setSelectedGroup(row.groupCode);
                        setSelectedGender(row.gender);
                        setSelectedRunEventId(row.runningEvent.id);
                      }}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-saffron-soft/60' : 'hover:bg-surface/60'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-bold text-ochre-deep whitespace-nowrap">
                        Group {row.groupCode} · {row.gender}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="font-semibold text-ink">{row.runningEvent.name}</span>
                        <span className="ml-1.5 font-mono text-[11px] text-ink-muted">
                          ({row.runningParticipants.length})
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <MatrixOutcomeBadge outcome={row.longJump} />
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <MatrixOutcomeBadge outcome={row.highJump} naLabel="N/A (Grp A)" />
                      </td>
                      <td className="py-2.5 px-3">
                        {row.totalUniqueClashingStudents === 0 ? (
                          <span className="text-emerald-700 font-medium">
                            None — Safe to run together
                          </span>
                        ) : (
                          <div className="space-y-1">
                            {row.longJump.clashingStudents.map((s) => (
                              <div key={`lj_${s.id}`} className="text-[11px] text-red-900">
                                <span className="font-bold text-red-700">[LJ]</span>{' '}
                                {s.chestNumber ? (
                                  <span className="font-mono font-bold">#{s.chestNumber} </span>
                                ) : null}
                                <span className="font-semibold">{s.fullName}</span>{' '}
                                <span className="text-ink-muted">
                                  ({s.panchayatName} · {s.schoolName})
                                </span>
                              </div>
                            ))}
                            {row.highJump.clashingStudents.map((s) => (
                              <div key={`hj_${s.id}`} className="text-[11px] text-red-900">
                                <span className="font-bold text-red-700">[HJ]</span>{' '}
                                {s.chestNumber ? (
                                  <span className="font-mono font-bold">#{s.chestNumber} </span>
                                ) : null}
                                <span className="font-semibold">{s.fullName}</span>{' '}
                                <span className="text-ink-muted">
                                  ({s.panchayatName} · {s.schoolName})
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedGroup(row.groupCode);
                            setSelectedGender(row.gender);
                            setSelectedRunEventId(row.runningEvent.id);
                            window.scrollTo({ top: 180, behavior: 'smooth' });
                          }}
                          className="px-2.5 py-1 rounded border border-line bg-white text-[11px] font-bold text-ochre-deep hover:border-saffron hover:text-saffron cursor-pointer"
                        >
                          {isSelected ? 'Selected' : 'Check'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function MatrixOutcomeBadge({
  outcome,
  naLabel = 'N/A',
}: {
  outcome: JumpCheckOutcome;
  naLabel?: string;
}) {
  if (!outcome.applicable) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted">
        <MinusCircle className="size-3.5" />
        {naLabel}
      </span>
    );
  }
  if (outcome.canRunSimultaneously) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
        <CheckCircle2 className="size-3" />
        Safe (0 Clash)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 border border-red-200 text-[11px] font-bold text-red-800">
      <AlertTriangle className="size-3" />
      Clash ({outcome.clashingStudents.length})
    </span>
  );
}

function JumpVerdictCard({
  title,
  area,
  runningEventName,
  outcome,
  notApplicableReason,
}: {
  title: string;
  area: string;
  runningEventName: string;
  outcome: JumpCheckOutcome;
  notApplicableReason: string;
}) {
  if (!outcome.applicable) {
    return (
      <div className="rounded-xl border border-line bg-surface/60 p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-display font-bold text-sm text-ink">{title}</h4>
          <span className="px-2 py-0.5 rounded bg-white border border-line text-[11px] font-semibold text-ink-muted">
            Not Applicable
          </span>
        </div>
        <p className="text-xs text-ink-muted">{notApplicableReason}</p>
      </div>
    );
  }

  const isSafe = outcome.canRunSimultaneously;

  return (
    <div
      className={`rounded-xl border p-4 space-y-3 ${
        isSafe
          ? 'border-emerald-300 bg-emerald-50/50'
          : 'border-red-300 bg-red-50/50'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="font-display font-bold text-sm text-ochre-deep">{title}</h4>
          <p className="text-[11px] text-ink-muted">
            Venue Area: {area} · {outcome.jumpParticipantsCount} registered in jump
          </p>
        </div>
        {isSafe ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-700 text-white text-[11px] font-bold shrink-0">
            <CheckCircle2 className="size-3.5" />
            CAN RUN TOGETHER
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-700 text-white text-[11px] font-bold shrink-0">
            <AlertTriangle className="size-3.5" />
            CLASH ({outcome.clashingStudents.length})
          </span>
        )}
      </div>

      {isSafe ? (
        <p className="text-xs text-emerald-950">
          <strong>0 common candidates</strong> between <strong>{runningEventName}</strong> and{' '}
          <strong>{outcome.event?.name}</strong>. Both events can safely be conducted at the same time.
        </p>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-red-950 font-medium">
            <strong>Do NOT run simultaneously:</strong> {outcome.clashingStudents.length} participant
            {outcome.clashingStudents.length === 1 ? ' is' : 's are'} registered in both{' '}
            <strong>{runningEventName}</strong> and <strong>{outcome.event?.name}</strong>:
          </p>
          <div className="overflow-x-auto rounded-lg border border-red-200 bg-white">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-red-50/80 border-b border-red-200 text-red-900">
                  <th className="py-1.5 px-2">Chest</th>
                  <th className="py-1.5 px-2">Candidate Name</th>
                  <th className="py-1.5 px-2">Circle</th>
                  <th className="py-1.5 px-2">School</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-red-100">
                {outcome.clashingStudents.map((stu) => (
                  <tr key={stu.id}>
                    <td className="py-1.5 px-2 font-mono font-bold text-saffron whitespace-nowrap">
                      {stu.chestNumber || 'Pending'}
                    </td>
                    <td className="py-1.5 px-2 font-semibold text-ink">
                      {stu.fullName}
                      {stu.fatherName ? (
                        <span className="block text-[10px] font-normal text-ink-muted">
                          C/O {stu.fatherName}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-1.5 px-2 font-semibold text-ochre-deep whitespace-nowrap">
                      {stu.panchayatName}
                    </td>
                    <td className="py-1.5 px-2 text-ink">{stu.schoolName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
