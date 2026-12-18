import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Loader2,
  Lock,
  Send,
} from 'lucide-react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError } from '../../lib/firebase';
import {
  createStatusMovement,
  formatDobSlash,
  generateRefCode,
  normalizePenId,
  sanitizeDocId,
} from '../../data/defaults';
import {
  EXTRACTED_ANCHAL_BATCHES,
  type ExtractedAnchalPdfBatch,
} from '../../data/extractedDumaSubmissions';
import {
  buildActivityLogDocId,
  buildActivityLogPayload,
  resolveActivityActor,
} from '../../lib/activityLogger';
import { generateSchoolCandidatesPdf } from '../../lib/pdfExport';
import {
  OperationType,
  type PanchayatId,
  type PanchayatLockRecord,
  type PortalConfig,
  type SchoolRegistration,
} from '../../types/sports';

interface ExtractedPdfSubmissionPanelProps {
  registrations: SchoolRegistration[];
  portalConfig: PortalConfig;
  panchayatLocks: Partial<Record<PanchayatId, PanchayatLockRecord>>;
  user: User | null;
  isAdmin: boolean;
  isSiOfficial: boolean;
  onShowToast: (msg: string) => void;
  compactWhenAllSubmitted?: boolean;
}

export function ExtractedPdfSubmissionPanel({
  registrations,
  portalConfig,
  panchayatLocks,
  user,
  isAdmin,
  isSiOfficial,
  onShowToast,
  compactWhenAllSubmitted = false,
}: ExtractedPdfSubmissionPanelProps) {
  const [submittingGpId, setSubmittingGpId] = useState<PanchayatId | null>(null);
  const [expandedGpId, setExpandedGpId] = useState<PanchayatId | null>(null);
  const [justSubmittedMap, setJustSubmittedMap] = useState<
    Partial<Record<PanchayatId, { reg: SchoolRegistration; batch: ExtractedAnchalPdfBatch }>>
  >({});

  const batchStatuses = EXTRACTED_ANCHAL_BATCHES.map((batch) => {
    const existingReg = registrations.find((r) => r.panchayatId === batch.panchayatId) ?? null;
    const totalEvents = batch.students.reduce((acc, s) => acc + s.eventIds.length, 0);
    const boys = batch.students.filter((s) => s.gender === 'Boys').length;
    const girls = batch.students.filter((s) => s.gender === 'Girls').length;
    return { batch, existingReg, totalEvents, boys, girls };
  });

  const pendingCount = batchStatuses.filter((item) => !item.existingReg).length;

  if (compactWhenAllSubmitted && pendingCount === 0 && Object.keys(justSubmittedMap).length === 0) {
    return null;
  }

  const eventNameById = new Map(portalConfig.events.map((ev) => [ev.id, ev.name]));

  const handleSubmitBatch = async (batch: ExtractedAnchalPdfBatch) => {
    if (!user) return;
    if (registrations.some((r) => r.panchayatId === batch.panchayatId)) {
      onShowToast(`${batch.panchayatName} already has an active submission.`);
      return;
    }

    setSubmittingGpId(batch.panchayatId);
    try {
      const gpConfig = portalConfig.panchayats.find((p) => p.id === batch.panchayatId);
      const convenorName = (gpConfig?.convenorName || batch.convenorName).trim().slice(0, 120);
      const convenorPhone = (gpConfig?.convenorPhone || batch.convenorPhone).trim().slice(0, 24);
      const convenorEmail = (gpConfig?.convenorEmail || batch.convenorEmail).trim().toLowerCase().slice(0, 160);

      const refCode = generateRefCode(batch.panchayatCode);
      const regId = sanitizeDocId(`reg_${refCode}`);
      const existingLock = panchayatLocks[batch.panchayatId];

      let boysCount = 0;
      let girlsCount = 0;
      let groupACount = 0;
      let groupBCount = 0;
      let groupCCount = 0;
      const uniqueSchools = new Set<string>();

      const prepared = batch.students.map((stu, idx) => {
        const cleanPen = normalizePenId(stu.penId).slice(0, 32);
        const cleanSchool = stu.schoolName.trim().slice(0, 160);
        uniqueSchools.add(cleanSchool.toLowerCase());
        if (stu.gender === 'Boys') boysCount += 1;
        else girlsCount += 1;
        if (stu.groupCode === 'A') groupACount += 1;
        else if (stu.groupCode === 'B') groupBCount += 1;
        else groupCCount += 1;

        const studentId = sanitizeDocId(
          `stu_${refCode}_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`
        );
        return { studentId, stu, cleanPen, cleanSchool };
      });

      const uniqueSchoolCount = uniqueSchools.size;
      const teamSummaryLabel = (
        batch.teamSummaryOverride ||
        `${batch.panchayatName} Panchayat Team (${uniqueSchoolCount} Schools)`
      ).slice(0, 160);

      const actor = resolveActivityActor({ user, isSiOfficial, isAdmin }) ?? {
        actorRole: 'admin' as const,
        actorName: 'Circle Admin',
        actorId: user.uid,
      };

      const initialStatusHistory = [
        createStatusMovement(
          'submitted',
          'Participant List Submitted',
          actor.actorName,
          `${batch.students.length} participants imported from ${batch.sourcePdfLabel} and submitted for Circle Admin verification.`
        ),
      ];

      const writeOp = writeBatch(db);
      const regPayload = {
        refCode,
        panchayatId: batch.panchayatId,
        panchayatName: batch.panchayatName,
        coordinatorUid: user.uid.slice(0, 128),
        coordinatorEmail: convenorEmail,
        coordinatorName: convenorName,
        schoolName: teamSummaryLabel,
        udiseCode: batch.panchayatCode.slice(0, 20),
        circleName: portalConfig.circleName.slice(0, 140),
        headTeacherName: convenorName,
        headTeacherPhone: convenorPhone,
        headTeacherEmail: convenorEmail,
        status: 'submitted' as const,
        adminRemarks: '',
        studentCount: batch.students.length,
        boysCount,
        girlsCount,
        groupACount,
        groupBCount,
        groupCCount,
        flaggedCount: 0,
        chestNumbersAssigned: false,
        statusHistory: initialStatusHistory,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      writeOp.set(doc(db, 'registrations', regId), regPayload);

      const trackingStudents = prepared.map(({ studentId, stu, cleanPen, cleanSchool }) => {
        writeOp.set(doc(db, 'students', studentId), {
          registrationId: regId,
          refCode,
          panchayatId: batch.panchayatId,
          panchayatName: batch.panchayatName,
          schoolName: cleanSchool,
          coordinatorUid: user.uid.slice(0, 128),
          fullName: stu.fullName.trim().slice(0, 120),
          className: stu.className.trim().slice(0, 30),
          fatherName: stu.fatherName.trim().slice(0, 120),
          penId: cleanPen,
          dob: stu.dob,
          gender: stu.gender,
          groupCode: stu.groupCode,
          eventIds: stu.eventIds.slice(0, 6),
          previousStateParticipations: 0,
          chestNumber: '',
          warnings: [],
          extraordinaryOverride: 'none',
          extraordinaryReason: '',
          status: 'submitted',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        return {
          id: studentId,
          fullName: stu.fullName.trim().slice(0, 120),
          schoolName: cleanSchool,
          className: stu.className.trim().slice(0, 30),
          fatherName: stu.fatherName.trim().slice(0, 120),
          penId: cleanPen,
          dob: stu.dob,
          gender: stu.gender,
          groupCode: stu.groupCode,
          eventIds: stu.eventIds.slice(0, 6),
          chestNumber: '',
          warningsCount: 0,
          extraordinaryOverride: 'none' as const,
          extraordinaryReason: '',
        };
      });

      writeOp.set(doc(db, 'tracking', refCode), {
        refCode,
        registrationId: regId,
        panchayatId: batch.panchayatId,
        panchayatName: batch.panchayatName,
        schoolName: teamSummaryLabel,
        udiseCode: batch.panchayatCode.slice(0, 20),
        headTeacherName: convenorName,
        coordinatorName: convenorName,
        status: 'submitted',
        adminRemarks: '',
        studentCount: batch.students.length,
        boysCount,
        girlsCount,
        groupACount,
        groupBCount,
        groupCCount,
        chestNumbersAssigned: false,
        students: trackingStudents,
        statusHistory: initialStatusHistory,
        updatedAt: serverTimestamp(),
      });

      const logId = buildActivityLogDocId('sub');
      writeOp.set(
        doc(db, 'activityLogs', logId),
        buildActivityLogPayload({
          actor,
          actionType: 'submission',
          title: `PDF Participant Batch Submitted (${batch.panchayatName} · ${batch.students.length} Participants)`,
          details: `${teamSummaryLabel} — ${batch.students.length} students (Boys: ${boysCount}, Girls: ${girlsCount}; Grp A: ${groupACount}, B: ${groupBCount}, C: ${groupCCount}) imported from ${batch.sourcePdfLabel}. Convenor: ${convenorName}.`,
          panchayatName: batch.panchayatName,
          refCode,
          registrationId: regId,
          undoSnapshot: {
            kind: 'submission_batch',
            registrationId: regId,
            refCode,
            panchayatId: batch.panchayatId,
            panchayatName: batch.panchayatName,
            studentIds: prepared.map((p) => p.studentId),
            previousLock: existingLock
              ? {
                  panchayatId: existingLock.panchayatId,
                  panchayatName: existingLock.panchayatName,
                  closed: existingLock.closed,
                  lastRefCode: existingLock.lastRefCode || '',
                  lastRegistrationId: existingLock.lastRegistrationId || '',
                  closedBy: existingLock.closedBy || '',
                }
              : null,
          },
        })
      );

      writeOp.set(doc(db, 'panchayatLocks', batch.panchayatId), {
        panchayatId: batch.panchayatId,
        panchayatName: batch.panchayatName,
        closed: true,
        lastRefCode: refCode,
        lastRegistrationId: regId,
        closedBy: actor.actorName.slice(0, 120),
        updatedAt: serverTimestamp(),
      });

      await writeOp.commit();

      const createdReg: SchoolRegistration = { id: regId, ...regPayload };
      setJustSubmittedMap((prev) => ({
        ...prev,
        [batch.panchayatId]: { reg: createdReg, batch },
      }));

      onShowToast(
        `${batch.panchayatName} submitted (${batch.students.length} participants). Generated Reference Number: ${refCode}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'registrations');
    } finally {
      setSubmittingGpId(null);
    }
  };

  return (
    <div className="bg-white border border-saffron/40 rounded-xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wide text-saffron flex items-center gap-1.5">
            <FileSpreadsheet className="size-4 shrink-0" />
            Extracted PDF Submissions — DUMA-1 &amp; DUMA-2 Anchals
          </p>
          <p className="text-xs text-ink-muted">
            Verified student entries extracted from the two uploaded Anchal PDFs. Submit any pending Anchal below to mark it Submitted and generate its official Reference Number.
          </p>
        </div>
        {pendingCount === 0 ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
            <CheckCircle2 className="size-3.5" />
            Both Anchals Submitted
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900">
            <Lock className="size-3.5" />
            {pendingCount} Pending Admin Submission
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {batchStatuses.map(({ batch, existingReg, totalEvents, boys, girls }) => {
          const isBusy = submittingGpId === batch.panchayatId;
          const isExpanded = expandedGpId === batch.panchayatId;
          const justSubmitted = justSubmittedMap[batch.panchayatId];
          const activeReg = existingReg ?? justSubmitted?.reg ?? null;

          return (
            <div
              key={batch.panchayatId}
              className={`rounded-xl border p-4 space-y-3 ${
                activeReg
                  ? 'border-emerald-200 bg-emerald-50/40'
                  : 'border-amber-300 bg-amber-50/40'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-ochre-deep">
                    {batch.panchayatName} Anchal
                  </h3>
                  <p className="text-xs text-ink-muted">
                    Convenor: <strong className="text-ink">{batch.convenorName}</strong> · {batch.students.length} Participants (B: {boys}, G: {girls}) · {totalEvents} Events
                  </p>
                </div>
                {activeReg ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[11px] font-bold">
                    <CheckCircle2 className="size-3" />
                    Submitted
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-200/80 text-amber-950 text-[11px] font-bold">
                    Ready to Submit
                  </span>
                )}
              </div>

              {activeReg ? (
                <div className="rounded-lg bg-white border border-emerald-200 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="text-ink-muted">Reference Number</p>
                    <p className="font-mono text-sm font-extrabold text-saffron">{activeReg.refCode}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      generateSchoolCandidatesPdf(
                        activeReg,
                        batch.students.map((s) => ({
                          localId: s.penId,
                          ...s,
                          previousStateParticipations: 0,
                          chestNumber: '',
                        })),
                        portalConfig,
                        false
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ochre-deep text-white font-semibold hover:bg-ochre-deep/90 cursor-pointer"
                  >
                    <Download className="size-3.5" />
                    Download Admit Slip PDF
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs text-amber-950">
                    DUMA-2 lock (<span className="font-mono">panchayatLocks/gp-3</span>) requires Circle Admin authorization to submit and generate a fresh Reference Number.
                  </p>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleSubmitBatch(batch)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-saffron text-white text-xs sm:text-sm font-bold hover:bg-saffron-hover disabled:opacity-60 cursor-pointer"
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        Submitting {batch.panchayatName} ({batch.students.length} Participants)...
                      </>
                    ) : (
                      <>
                        <Send className="size-4" />
                        Submit {batch.panchayatName} ({batch.students.length} Participants) &amp; Generate Ref No.
                      </>
                    )}
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setExpandedGpId(isExpanded ? null : batch.panchayatId)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-ochre-deep hover:underline cursor-pointer"
              >
                {isExpanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                {isExpanded ? 'Hide' : 'Preview'} Extracted Participants ({batch.students.length})
              </button>

              {isExpanded && (
                <div className="overflow-x-auto max-h-72 border border-line rounded-lg bg-white">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead className="sticky top-0 bg-surface border-b border-line text-ochre-deep">
                      <tr>
                        <th className="py-1.5 px-2">#</th>
                        <th className="py-1.5 px-2">Participant</th>
                        <th className="py-1.5 px-2">School</th>
                        <th className="py-1.5 px-2">Grp/Cat</th>
                        <th className="py-1.5 px-2">DOB</th>
                        <th className="py-1.5 px-2">PEN / ID</th>
                        <th className="py-1.5 px-2">Events</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60">
                      {batch.students.map((s, idx) => (
                        <tr key={`${batch.panchayatId}_${s.penId}_${idx}`}>
                          <td className="py-1.5 px-2 font-mono text-ink-muted">{idx + 1}</td>
                          <td className="py-1.5 px-2 font-semibold text-ink">
                            {s.fullName}
                            <span className="block text-[10px] font-normal text-ink-muted">
                              C/O {s.fatherName} ({s.className})
                            </span>
                          </td>
                          <td className="py-1.5 px-2 text-ink">{s.schoolName}</td>
                          <td className="py-1.5 px-2 whitespace-nowrap">
                            Grp {s.groupCode} ({s.gender})
                          </td>
                          <td className="py-1.5 px-2 font-mono whitespace-nowrap">
                            {formatDobSlash(s.dob)}
                          </td>
                          <td className="py-1.5 px-2 font-mono">{s.penId}</td>
                          <td className="py-1.5 px-2">
                            {s.eventIds.map((eid) => eventNameById.get(eid) || eid).join(', ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
