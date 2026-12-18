import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError } from '../../lib/firebase';
import {
  appendStatusHistory,
  createStatusMovement,
  formatDobSlash,
  generateRefCode,
  normalizePenId,
  sanitizeDocId,
} from '../../data/defaults';
import {
  buildActivityLogDocId,
  buildActivityLogPayload,
  resolveActivityActor,
} from '../../lib/activityLogger';
import {
  CHANDPARA_EXCEL_HEADERS,
  CHANDPARA_GP_ID,
  downloadChandparaParticipantsExcel,
  downloadChandparaTemplateExcel,
  getChandparaPanchayat,
  parseChandparaExcelFile,
  type ParsedChandparaRow,
  type ParsedChandparaWorkbookResult,
} from '../../lib/chandparaExcel';
import { generateSchoolCandidatesPdf } from '../../lib/pdfExport';
import {
  OperationType,
  type PanchayatId,
  type PanchayatLockRecord,
  type PortalConfig,
  type RegistrationStatus,
  type SchoolRegistration,
  type StudentEntry,
  type TrackingStudentSummary,
} from '../../types/sports';

interface ChandparaExcelPanelProps {
  registrations: SchoolRegistration[];
  students: StudentEntry[];
  portalConfig: PortalConfig;
  panchayatLocks: Partial<Record<PanchayatId, PanchayatLockRecord>>;
  user: User | null;
  isAdmin: boolean;
  isSiOfficial: boolean;
  onShowToast: (msg: string) => void;
}

type UploadTargetMode = 'new' | 'append' | 'replace';

function toTrackingStudentSummary(s: {
  id: string;
  fullName: string;
  schoolName: string;
  className: string;
  fatherName: string;
  penId: string;
  dob: string;
  gender: 'Boys' | 'Girls';
  groupCode: 'A' | 'B' | 'C';
  eventIds: string[];
  chestNumber: string;
  warningsCount: number;
}): TrackingStudentSummary {
  return {
    id: s.id,
    fullName: s.fullName.slice(0, 120),
    schoolName: s.schoolName.slice(0, 160),
    className: s.className.slice(0, 30),
    fatherName: s.fatherName.slice(0, 120),
    penId: s.penId.slice(0, 32),
    dob: s.dob,
    gender: s.gender,
    groupCode: s.groupCode,
    eventIds: s.eventIds.slice(0, 6),
    chestNumber: s.chestNumber.slice(0, 24),
    warningsCount: s.warningsCount,
    extraordinaryOverride: 'none',
    extraordinaryReason: '',
  };
}

export function ChandparaExcelPanel({
  registrations,
  students,
  portalConfig,
  panchayatLocks,
  user,
  isAdmin,
  isSiOfficial,
  onShowToast,
}: ChandparaExcelPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chandparaGp = useMemo(() => getChandparaPanchayat(portalConfig), [portalConfig]);

  const chandparaRegs = useMemo(
    () => registrations.filter((r) => r.panchayatId === CHANDPARA_GP_ID),
    [registrations]
  );

  const chandparaStudents = useMemo(
    () =>
      students
        .filter((s) => s.panchayatId === CHANDPARA_GP_ID)
        .sort(
          (a, b) =>
            a.groupCode.localeCompare(b.groupCode) ||
            a.gender.localeCompare(b.gender) ||
            a.fullName.localeCompare(b.fullName, undefined, { sensitivity: 'base' })
        ),
    [students]
  );

  const eventNameById = useMemo(
    () => new Map(portalConfig.events.map((e) => [e.id, e.name])),
    [portalConfig.events]
  );

  const [parsedResult, setParsedResult] = useState<ParsedChandparaWorkbookResult | null>(null);
  const [parsing, setParsing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadMode, setUploadMode] = useState<UploadTargetMode>('new');
  const [targetRegId, setTargetRegId] = useState<string>('');
  const [initialStatus, setInitialStatus] = useState<RegistrationStatus>('submitted');
  const [skipInvalidRows, setSkipInvalidRows] = useState(true);
  const [lastUploadedSummary, setLastUploadedSummary] = useState<{
    refCode: string;
    regId: string;
    count: number;
    mode: UploadTargetMode;
  } | null>(null);

  const effectiveTargetReg = useMemo(() => {
    if (chandparaRegs.length === 0) return null;
    return chandparaRegs.find((r) => r.id === targetRegId) ?? chandparaRegs[0];
  }, [chandparaRegs, targetRegId]);

  const effectiveMode: UploadTargetMode =
    chandparaRegs.length === 0 ? 'new' : uploadMode;

  const chandparaStats = useMemo(() => {
    const boys = chandparaStudents.filter((s) => s.gender === 'Boys').length;
    const girls = chandparaStudents.filter((s) => s.gender === 'Girls').length;
    const groupA = chandparaStudents.filter((s) => s.groupCode === 'A').length;
    const groupB = chandparaStudents.filter((s) => s.groupCode === 'B').length;
    const groupC = chandparaStudents.filter((s) => s.groupCode === 'C').length;
    const schools = new Set(chandparaStudents.map((s) => s.schoolName.trim().toLowerCase()).filter(Boolean)).size;
    return { boys, girls, groupA, groupB, groupC, schools };
  }, [chandparaStudents]);

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setParsing(true);
    setLastUploadedSummary(null);
    try {
      const result = await parseChandparaExcelFile(file, portalConfig);
      setParsedResult(result);
      if (chandparaRegs.length > 0 && !targetRegId) {
        setTargetRegId(chandparaRegs[0].id);
      }
      if (result.parseError) {
        onShowToast(result.parseError);
      } else {
        onShowToast(
          `Parsed ${result.rows.length} row(s) from ${file.name} (${result.validCount} valid, ${result.errorCount} with errors).`
        );
      }
    } finally {
      setParsing(false);
    }
  };

  const handleRemovePreviewRow = (rowNumber: number) => {
    setParsedResult((prev) => {
      if (!prev) return null;
      const nextRows = prev.rows.filter((r) => r.rowNumber !== rowNumber);
      return {
        ...prev,
        rows: nextRows,
        validCount: nextRows.filter((r) => r.valid).length,
        errorCount: nextRows.filter((r) => !r.valid).length,
        warningCount: nextRows.filter((r) => r.valid && r.warnings.length > 0).length,
      };
    });
  };

  const handleClearPreview = () => {
    setParsedResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleUploadToFirestore = async () => {
    if (!user || !parsedResult) return;

    const validRows: ParsedChandparaRow[] = parsedResult.rows.filter((r) => r.valid);
    if (parsedResult.errorCount > 0 && !skipInvalidRows) {
      onShowToast('Please fix the rows with errors in Excel or enable "Skip rows with errors" before uploading.');
      return;
    }
    if (validRows.length === 0) {
      onShowToast('No valid Chandpara GP participant rows are ready to upload.');
      return;
    }
    if (validRows.length > 120) {
      onShowToast('A single submission can contain up to 120 participants. Please split into two Excel uploads.');
      return;
    }

    const targetReg = effectiveMode !== 'new' ? effectiveTargetReg : null;
    if (effectiveMode === 'append' && targetReg) {
      const existingRegStudents = students.filter((s) => s.registrationId === targetReg.id);
      if (existingRegStudents.length + validRows.length > 120) {
        onShowToast(
          `Cannot append ${validRows.length} rows to ${targetReg.refCode} (would exceed the 120-participant limit per submission). Choose "Create New Submission" instead.`
        );
        return;
      }
    }

    setUploading(true);
    try {
      const actor = resolveActivityActor({ user, isSiOfficial, isAdmin }) ?? {
        actorRole: 'admin' as const,
        actorName: 'Circle Admin',
        actorId: user.uid,
      };

      const convenorName = (chandparaGp.convenorName || 'CHANDPARA CONVENOR').trim().slice(0, 120);
      const rawPhone = (chandparaGp.convenorPhone || '9933959256').trim();
      const convenorPhone = (rawPhone.length >= 6 ? rawPhone : '9933959256').slice(0, 24);
      const convenorEmail = (chandparaGp.convenorEmail || '').trim().toLowerCase().slice(0, 160);
      const gpCode = (chandparaGp.code || 'CHANDPARA').slice(0, 20);
      const gpName = (chandparaGp.name || 'CHANDPARA').slice(0, 100);

      const batch = writeBatch(db);

      if (effectiveMode === 'new' || !targetReg) {
        const refCode = generateRefCode(gpCode);
        const regId = sanitizeDocId(`reg_${refCode}`);
        const existingLock = panchayatLocks[CHANDPARA_GP_ID];

        let boysCount = 0;
        let girlsCount = 0;
        let groupACount = 0;
        let groupBCount = 0;
        let groupCCount = 0;
        let flaggedCount = 0;
        const uniqueSchools = new Set<string>();

        const prepared = validRows.map((row, idx) => {
          const cleanPen = normalizePenId(row.penId).slice(0, 14);
          const cleanSchool = row.schoolName.trim().slice(0, 160);
          const cleanWarnings = row.warnings.slice(0, 10).map((w) => w.slice(0, 240));
          uniqueSchools.add(cleanSchool.toLowerCase());
          if (row.gender === 'Boys') boysCount += 1;
          else girlsCount += 1;
          if (row.groupCode === 'A') groupACount += 1;
          else if (row.groupCode === 'B') groupBCount += 1;
          else groupCCount += 1;
          if (cleanWarnings.length > 0) flaggedCount += 1;

          const studentId = sanitizeDocId(
            `stu_${refCode}_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`
          );
          return { studentId, row, cleanPen, cleanSchool, cleanWarnings };
        });

        const teamSummaryLabel = `${gpName} Panchayat Team (${uniqueSchools.size} School${uniqueSchools.size === 1 ? '' : 's'})`.slice(0, 160);
        const chestAssigned = prepared.some((p) => Boolean(p.row.chestNumber.trim()));

        const statusHistory = [
          createStatusMovement(
            initialStatus === 'approved' ? 'approved' : 'submitted',
            initialStatus === 'approved'
              ? 'Uploaded via Chandpara GP Excel & Approved'
              : 'Uploaded via Chandpara GP Excel Sheet',
            actor.actorName,
            `${prepared.length} participants uploaded from ${parsedResult.fileName} (${uniqueSchools.size} school(s)).`
          ),
        ];

        batch.set(doc(db, 'registrations', regId), {
          refCode,
          panchayatId: CHANDPARA_GP_ID,
          panchayatName: gpName,
          coordinatorUid: user.uid.slice(0, 128),
          coordinatorEmail: convenorEmail,
          coordinatorName: convenorName,
          schoolName: teamSummaryLabel,
          udiseCode: gpCode,
          circleName: portalConfig.circleName.slice(0, 140),
          headTeacherName: convenorName,
          headTeacherPhone: convenorPhone,
          headTeacherEmail: convenorEmail,
          status: initialStatus,
          adminRemarks: `Imported via Chandpara GP Excel (${parsedResult.fileName})`.slice(0, 500),
          studentCount: prepared.length,
          boysCount,
          girlsCount,
          groupACount,
          groupBCount,
          groupCCount,
          flaggedCount,
          chestNumbersAssigned: chestAssigned,
          statusHistory,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const trackingStudents = prepared.map(({ studentId, row, cleanPen, cleanSchool, cleanWarnings }) => {
          const gender = row.gender as 'Boys' | 'Girls';
          const groupCode = row.groupCode as 'A' | 'B' | 'C';
          batch.set(doc(db, 'students', studentId), {
            registrationId: regId,
            refCode,
            panchayatId: CHANDPARA_GP_ID,
            panchayatName: gpName,
            schoolName: cleanSchool,
            coordinatorUid: user.uid.slice(0, 128),
            fullName: row.fullName.trim().slice(0, 120),
            className: row.className.trim().slice(0, 30) || 'Class IV',
            fatherName: row.fatherName.trim().slice(0, 120),
            penId: cleanPen,
            dob: row.dob,
            gender,
            groupCode,
            eventIds: row.eventIds.slice(0, 6),
            previousStateParticipations: row.previousStateParticipations,
            chestNumber: row.chestNumber.trim().slice(0, 24),
            warnings: cleanWarnings,
            extraordinaryOverride: 'none',
            extraordinaryReason: '',
            status: 'submitted',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          return toTrackingStudentSummary({
            id: studentId,
            fullName: row.fullName.trim(),
            schoolName: cleanSchool,
            className: row.className.trim() || 'Class IV',
            fatherName: row.fatherName.trim(),
            penId: cleanPen,
            dob: row.dob,
            gender,
            groupCode,
            eventIds: row.eventIds.slice(0, 6),
            chestNumber: row.chestNumber.trim(),
            warningsCount: cleanWarnings.length,
          });
        });

        batch.set(doc(db, 'tracking', refCode), {
          refCode,
          registrationId: regId,
          panchayatId: CHANDPARA_GP_ID,
          panchayatName: gpName,
          schoolName: teamSummaryLabel,
          udiseCode: gpCode,
          headTeacherName: convenorName,
          coordinatorName: convenorName,
          status: initialStatus,
          adminRemarks: `Imported via Chandpara GP Excel (${parsedResult.fileName})`.slice(0, 500),
          studentCount: prepared.length,
          boysCount,
          girlsCount,
          groupACount,
          groupBCount,
          groupCCount,
          chestNumbersAssigned: chestAssigned,
          students: trackingStudents,
          statusHistory,
          updatedAt: serverTimestamp(),
        });

        const logId = buildActivityLogDocId('xls');
        batch.set(
          doc(db, 'activityLogs', logId),
          buildActivityLogPayload({
            actor,
            actionType: 'submission',
            title: `Chandpara GP Excel Upload (${prepared.length} Participants)`,
            details: `Uploaded ${prepared.length} Chandpara GP participants (Boys: ${boysCount}, Girls: ${girlsCount}; Grp A: ${groupACount}, B: ${groupBCount}, C: ${groupCCount}) from "${parsedResult.fileName}". Ref: ${refCode}.`,
            panchayatName: gpName,
            refCode,
            registrationId: regId,
            undoSnapshot: {
              kind: 'submission_batch',
              registrationId: regId,
              refCode,
              panchayatId: CHANDPARA_GP_ID,
              panchayatName: gpName,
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

        await batch.commit();

        setLastUploadedSummary({
          refCode,
          regId,
          count: prepared.length,
          mode: 'new',
        });
        handleClearPreview();
        onShowToast(`Uploaded ${prepared.length} Chandpara GP participants! Ref Code: ${refCode}`);
      } else {
        // Append or Replace on existing Chandpara GP Registration
        const refCode = targetReg.refCode;
        const regId = targetReg.id;
        const existingRegStudents = students.filter((s) => s.registrationId === regId);

        if (effectiveMode === 'replace') {
          existingRegStudents.forEach((oldStu) => {
            batch.delete(doc(db, 'students', oldStu.id));
          });
        }

        const newPrepared = validRows.map((row, idx) => {
          const cleanPen = normalizePenId(row.penId).slice(0, 14);
          const cleanSchool = row.schoolName.trim().slice(0, 160);
          const cleanWarnings = row.warnings.slice(0, 10).map((w) => w.slice(0, 240));
          const studentId = sanitizeDocId(
            `stu_${refCode}_x${Date.now().toString(36).slice(-4)}_${idx + 1}_${Math.random().toString(36).slice(2, 5)}`
          );
          const gender = row.gender as 'Boys' | 'Girls';
          const groupCode = row.groupCode as 'A' | 'B' | 'C';

          batch.set(doc(db, 'students', studentId), {
            registrationId: regId,
            refCode,
            panchayatId: CHANDPARA_GP_ID,
            panchayatName: gpName,
            schoolName: cleanSchool,
            coordinatorUid: (targetReg.coordinatorUid || user.uid).slice(0, 128),
            fullName: row.fullName.trim().slice(0, 120),
            className: row.className.trim().slice(0, 30) || 'Class IV',
            fatherName: row.fatherName.trim().slice(0, 120),
            penId: cleanPen,
            dob: row.dob,
            gender,
            groupCode,
            eventIds: row.eventIds.slice(0, 6),
            previousStateParticipations: row.previousStateParticipations,
            chestNumber: row.chestNumber.trim().slice(0, 24),
            warnings: cleanWarnings,
            extraordinaryOverride: 'none',
            extraordinaryReason: '',
            status: 'submitted',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          return toTrackingStudentSummary({
            id: studentId,
            fullName: row.fullName.trim(),
            schoolName: cleanSchool,
            className: row.className.trim() || 'Class IV',
            fatherName: row.fatherName.trim(),
            penId: cleanPen,
            dob: row.dob,
            gender,
            groupCode,
            eventIds: row.eventIds.slice(0, 6),
            chestNumber: row.chestNumber.trim(),
            warningsCount: cleanWarnings.length,
          });
        });

        const keptExistingTracking: TrackingStudentSummary[] =
          effectiveMode === 'append'
            ? existingRegStudents.map((s) =>
                toTrackingStudentSummary({
                  id: s.id,
                  fullName: s.fullName,
                  schoolName: s.schoolName,
                  className: s.className,
                  fatherName: s.fatherName || '',
                  penId: s.penId || '',
                  dob: s.dob,
                  gender: s.gender,
                  groupCode: s.groupCode,
                  eventIds: s.eventIds,
                  chestNumber: s.chestNumber || '',
                  warningsCount: s.warnings?.length ?? 0,
                })
              )
            : [];

        const combinedTracking = [...keptExistingTracking, ...newPrepared].slice(0, 120);
        const boysCount = combinedTracking.filter((s) => s.gender === 'Boys').length;
        const girlsCount = combinedTracking.filter((s) => s.gender === 'Girls').length;
        const groupACount = combinedTracking.filter((s) => s.groupCode === 'A').length;
        const groupBCount = combinedTracking.filter((s) => s.groupCode === 'B').length;
        const groupCCount = combinedTracking.filter((s) => s.groupCode === 'C').length;
        const flaggedCount = combinedTracking.filter((s) => s.warningsCount > 0).length;
        const uniqueSchools = new Set(
          combinedTracking.map((s) => (s.schoolName || '').trim().toLowerCase()).filter(Boolean)
        );
        const teamSummaryLabel = `${gpName} Panchayat Team (${uniqueSchools.size} School${uniqueSchools.size === 1 ? '' : 's'})`.slice(0, 160);
        const chestAssigned = combinedTracking.some((s) => Boolean(s.chestNumber.trim()));

        const nextHistory = appendStatusHistory(
          targetReg.statusHistory,
          createStatusMovement(
            'updated',
            effectiveMode === 'replace'
              ? `Replaced Roster via Chandpara GP Excel (${newPrepared.length} Participants)`
              : `Appended ${newPrepared.length} Participants via Chandpara GP Excel`,
            actor.actorName,
            `File: ${parsedResult.fileName}. Total Chandpara GP participants now: ${combinedTracking.length}.`
          ),
          {
            panchayatName: gpName,
            studentCount: targetReg.studentCount,
            createdAt: targetReg.createdAt,
          }
        );

        batch.update(doc(db, 'registrations', regId), {
          refCode: targetReg.refCode,
          panchayatId: CHANDPARA_GP_ID,
          panchayatName: gpName,
          coordinatorUid: (targetReg.coordinatorUid || user.uid).slice(0, 128),
          coordinatorEmail: (targetReg.coordinatorEmail || convenorEmail).slice(0, 160),
          coordinatorName: (targetReg.coordinatorName || convenorName).slice(0, 120),
          schoolName: teamSummaryLabel,
          udiseCode: (targetReg.udiseCode || gpCode).slice(0, 20),
          circleName: (targetReg.circleName || portalConfig.circleName).slice(0, 140),
          headTeacherName: (targetReg.headTeacherName || convenorName).slice(0, 120),
          headTeacherPhone: (targetReg.headTeacherPhone || convenorPhone).slice(0, 24),
          headTeacherEmail: (targetReg.headTeacherEmail || convenorEmail).slice(0, 160),
          status: targetReg.status,
          adminRemarks: (targetReg.adminRemarks || '').slice(0, 500),
          studentCount: combinedTracking.length,
          boysCount,
          girlsCount,
          groupACount,
          groupBCount,
          groupCCount,
          flaggedCount,
          chestNumbersAssigned: chestAssigned,
          statusHistory: nextHistory,
          updatedAt: serverTimestamp(),
        });

        batch.set(doc(db, 'tracking', refCode), {
          refCode,
          registrationId: regId,
          panchayatId: CHANDPARA_GP_ID,
          panchayatName: gpName,
          schoolName: teamSummaryLabel,
          udiseCode: (targetReg.udiseCode || gpCode).slice(0, 20),
          headTeacherName: (targetReg.headTeacherName || convenorName).slice(0, 120),
          coordinatorName: (targetReg.coordinatorName || convenorName).slice(0, 120),
          status: targetReg.status,
          adminRemarks: (targetReg.adminRemarks || '').slice(0, 500),
          studentCount: combinedTracking.length,
          boysCount,
          girlsCount,
          groupACount,
          groupBCount,
          groupCCount,
          chestNumbersAssigned: chestAssigned,
          students: combinedTracking,
          statusHistory: nextHistory,
          updatedAt: serverTimestamp(),
        });

        const logId = buildActivityLogDocId('xls');
        batch.set(
          doc(db, 'activityLogs', logId),
          buildActivityLogPayload({
            actor,
            actionType: 'edit',
            title:
              effectiveMode === 'replace'
                ? `Chandpara GP Excel Replaced Roster (${newPrepared.length} Participants)`
                : `Chandpara GP Excel Appended ${newPrepared.length} Participants`,
            details: `${effectiveMode === 'replace' ? 'Replaced' : 'Appended'} participants under ${refCode} from "${parsedResult.fileName}". Total in submission: ${combinedTracking.length} (Boys: ${boysCount}, Girls: ${girlsCount}).`,
            panchayatName: gpName,
            refCode,
            registrationId: regId,
          })
        );

        await batch.commit();

        setLastUploadedSummary({
          refCode,
          regId,
          count: newPrepared.length,
          mode: effectiveMode,
        });
        handleClearPreview();
        onShowToast(
          effectiveMode === 'replace'
            ? `Replaced Chandpara GP roster (${refCode}) with ${newPrepared.length} participants from Excel.`
            : `Added ${newPrepared.length} participants to Chandpara GP (${refCode}).`
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'registrations/chandpara_excel_upload');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white border-2 border-emerald-700/25 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-line">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-800 uppercase tracking-wide">
              <FileSpreadsheet className="size-4 text-emerald-700" />
              Admin Login · Chandpara Gram Panchayat (GP-1 · চাঁদপাড়া) Excel Hub
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-ochre-deep">
              Chandpara GP Participants Excel Sheet — Download &amp; Upload
            </h2>
            <p className="text-xs text-ink-muted max-w-3xl leading-relaxed">
              Download the official <strong>Chandpara GP (.xlsx)</strong> Excel template or current Chandpara GP participants workbook directly from Admin Login, fill or edit participant details in Excel (Name, Father&apos;s Name, School, Class, DOB, Gender, Group, Events, 14-Digit Banglar Shiksha Code (BSP ID)), and upload it back to automatically validate and save to Firestore.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const file = downloadChandparaTemplateExcel(portalConfig, 40);
                onShowToast(`Downloaded Chandpara GP blank template: ${file}`);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer"
            >
              <Download className="size-4" />
              Download Chandpara GP Excel Template (.xlsx)
            </button>

            <button
              type="button"
              onClick={() => {
                const file = downloadChandparaParticipantsExcel(
                  students,
                  registrations,
                  portalConfig
                );
                onShowToast(
                  `Downloaded Chandpara GP participants Excel (${chandparaStudents.length} participant${chandparaStudents.length === 1 ? '' : 's'}): ${file}`
                );
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark cursor-pointer"
            >
              <FileSpreadsheet className="size-4 text-gold" />
              Download Chandpara GP Data (.xlsx · {chandparaStudents.length})
            </button>
          </div>
        </div>

        {/* Live Chandpara GP Status Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200">
            <p className="text-[11px] font-semibold text-emerald-900 uppercase">Chandpara GP</p>
            <p className="font-mono text-xl font-extrabold text-emerald-800 mt-0.5 tabular-nums">
              {chandparaStudents.length}
            </p>
            <p className="text-[11px] text-emerald-800/80">Registered Athletes</p>
          </div>
          <div className="p-3 rounded-lg bg-surface border border-line">
            <p className="text-[11px] font-semibold text-ink-muted uppercase">Gender Split</p>
            <p className="font-mono text-base font-bold text-ochre-deep mt-1 tabular-nums">
              B: {chandparaStats.boys} · G: {chandparaStats.girls}
            </p>
            <p className="text-[11px] text-ink-muted">Boys / Girls</p>
          </div>
          <div className="p-3 rounded-lg bg-surface border border-line">
            <p className="text-[11px] font-semibold text-ink-muted uppercase">Age Groups</p>
            <p className="font-mono text-base font-bold text-ochre-deep mt-1 tabular-nums">
              A:{chandparaStats.groupA} · B:{chandparaStats.groupB} · C:{chandparaStats.groupC}
            </p>
            <p className="text-[11px] text-ink-muted">Groups A / B / C</p>
          </div>
          <div className="p-3 rounded-lg bg-surface border border-line">
            <p className="text-[11px] font-semibold text-ink-muted uppercase">Schools</p>
            <p className="font-mono text-xl font-extrabold text-saffron mt-0.5 tabular-nums">
              {chandparaStats.schools}
            </p>
            <p className="text-[11px] text-ink-muted">Unique Schools</p>
          </div>
          <div className="p-3 rounded-lg bg-surface border border-line col-span-2">
            <p className="text-[11px] font-semibold text-ink-muted uppercase">Anchal Convenor &amp; Active Ref</p>
            <p className="font-bold text-ink truncate mt-0.5">{chandparaGp.convenorName}</p>
            <p className="text-[11px] text-ink-muted truncate">
              {chandparaGp.convenorPhone} ·{' '}
              {chandparaRegs.length > 0 ? (
                <span className="font-mono font-bold text-ochre-deep">
                  {chandparaRegs.map((r) => r.refCode).join(', ')}
                </span>
              ) : (
                'No submission yet'
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Confirmation Card right after successful upload */}
      {lastUploadedSummary && (
        <div className="rounded-xl border-2 border-emerald-400 bg-emerald-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="size-6 text-emerald-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-emerald-950">
                Chandpara GP Excel Upload Complete ({lastUploadedSummary.count} Participants Saved)
              </p>
              <p className="text-xs text-emerald-900">
                Reference Code:{' '}
                <span className="font-mono font-bold bg-white px-2 py-0.5 rounded border border-emerald-300">
                  {lastUploadedSummary.refCode}
                </span>{' '}
                · Mode:{' '}
                <strong className="capitalize">{lastUploadedSummary.mode}</strong> · Live in Submissions, Participants &amp; Print Center.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const file = downloadChandparaParticipantsExcel(students, registrations, portalConfig);
                onShowToast(`Downloaded ${file}`);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer"
            >
              <Download className="size-3.5" />
              Download Updated Excel (.xlsx)
            </button>
            {(() => {
              const matchedReg = registrations.find((r) => r.id === lastUploadedSummary.regId);
              if (!matchedReg) return null;
              return (
                <button
                  type="button"
                  onClick={() =>
                    generateSchoolCandidatesPdf(
                      matchedReg,
                      students.filter((s) => s.registrationId === matchedReg.id),
                      portalConfig
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-700/30 bg-white text-emerald-900 text-xs font-bold hover:bg-emerald-100 cursor-pointer"
                >
                  <FileText className="size-3.5" />
                  Download Official PDF
                </button>
              );
            })()}
          </div>
        </div>
      )}

      {/* Upload Dropzone & Validation Preview */}
      <div className="bg-white border border-line rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-lg text-ochre-deep flex items-center gap-2">
              <Upload className="size-4 text-saffron" />
              Upload Filled Chandpara GP Excel Sheet (.xlsx / .xls / .csv)
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Upload your completed Chandpara GP Excel workbook to preview, validate DOB/Event rules, and submit directly into the tournament database.
            </p>
          </div>
          {parsedResult && (
            <button
              type="button"
              onClick={handleClearPreview}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer self-start"
            >
              <RefreshCw className="size-3.5" />
              Choose Different File
            </button>
          )}
        </div>

        {/* File Picker Box */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0] ?? null;
            void handleFileSelected(file);
          }}
          className="rounded-xl border-2 border-dashed border-emerald-600/40 bg-emerald-50/30 p-6 text-center space-y-3"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
            onChange={(e) => void handleFileSelected(e.target.files?.[0] ?? null)}
            className="hidden"
            id="chandpara-excel-upload-input"
          />
          <div className="mx-auto size-11 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center">
            {parsing ? <Loader2 className="size-5 animate-spin" /> : <FileSpreadsheet className="size-5" />}
          </div>
          <div className="space-y-1">
            <p className="text-sm font-bold text-ochre-deep">
              {parsing
                ? 'Reading & Validating Chandpara GP Excel Sheet...'
                : parsedResult
                ? `Loaded: ${parsedResult.fileName} (Sheet: ${parsedResult.sheetName || '—'})`
                : 'Select or Drop Chandpara GP Participants Excel File Here'}
            </p>
            <p className="text-xs text-ink-muted">
              Accepts <strong>.xlsx</strong>, <strong>.xls</strong>, and <strong>.csv</strong> · Auto-maps columns, detects Age Group from DOB, and checks official Group A/B/C rules.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <label
              htmlFor="chandpara-excel-upload-input"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-saffron text-white text-xs font-bold hover:bg-saffron-hover cursor-pointer"
            >
              <Upload className="size-3.5" />
              {parsedResult ? 'Select Another Excel File' : 'Browse & Upload Excel File'}
            </label>
            <button
              type="button"
              onClick={() => {
                const file = downloadChandparaTemplateExcel(portalConfig, 40);
                onShowToast(`Downloaded template: ${file}`);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-line bg-white text-ochre-deep text-xs font-semibold hover:bg-surface cursor-pointer"
            >
              <Download className="size-3.5 text-emerald-700" />
              Need Template? Download (.xlsx)
            </button>
          </div>
        </div>

        {/* Columns Cheat Sheet */}
        <div className="rounded-lg bg-surface border border-line p-3.5 text-[11px] text-ink-muted space-y-1.5">
          <p className="font-bold text-ochre-deep uppercase tracking-wide">
            Standard Chandpara GP Excel Columns (Sheet 1: Chandpara_GP_Participants)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {CHANDPARA_EXCEL_HEADERS.map((col) => (
              <span
                key={col}
                className="px-2 py-0.5 rounded bg-white border border-line font-mono text-[10px] text-ink"
              >
                {col}
              </span>
            ))}
          </div>
        </div>

        {/* Parse Error Alert */}
        {parsedResult?.parseError && (
          <div className="p-4 rounded-lg border border-red-300 bg-red-50 flex items-start gap-2.5 text-xs text-red-900">
            <AlertTriangle className="size-4 text-red-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Unable to import file</p>
              <p className="mt-0.5">{parsedResult.parseError}</p>
            </div>
          </div>
        )}

        {/* Parsed Rows Validation Preview & Submit Bar */}
        {parsedResult && parsedResult.rows.length > 0 && (
          <div className="space-y-4 pt-2 border-t border-line">
            {/* Validation Summary + Upload Controls */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end bg-surface/80 border border-line rounded-xl p-4">
              <div className="lg:col-span-4 space-y-1">
                <p className="text-xs font-bold text-ochre-deep">
                  Preview Ready: {parsedResult.rows.length} Total Row(s)
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900">
                    Valid: {parsedResult.validCount}
                  </span>
                  {parsedResult.warningCount > 0 && (
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                      Warnings: {parsedResult.warningCount}
                    </span>
                  )}
                  {parsedResult.errorCount > 0 && (
                    <span className="px-2 py-0.5 rounded bg-red-100 text-red-900">
                      Errors: {parsedResult.errorCount}
                    </span>
                  )}
                </div>
                {parsedResult.errorCount > 0 && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={skipInvalidRows}
                      onChange={(e) => setSkipInvalidRows(e.target.checked)}
                      className="accent-saffron"
                    />
                    Skip {parsedResult.errorCount} row(s) with errors &amp; upload {parsedResult.validCount} valid row(s)
                  </label>
                )}
              </div>

              <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {chandparaRegs.length > 0 ? (
                  <>
                    <div>
                      <label className="block text-[11px] font-semibold text-ochre-deep mb-1">
                        Upload Action
                      </label>
                      <select
                        value={effectiveMode}
                        onChange={(e) => setUploadMode(e.target.value as UploadTargetMode)}
                        className="w-full px-2.5 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink"
                      >
                        <option value="append">Append to Existing Chandpara Ref</option>
                        <option value="replace">Replace Existing Chandpara Roster</option>
                        <option value="new">Create New Chandpara Submission</option>
                      </select>
                    </div>
                    {effectiveMode !== 'new' ? (
                      <div>
                        <label className="block text-[11px] font-semibold text-ochre-deep mb-1">
                          Target Reference Code
                        </label>
                        <select
                          value={effectiveTargetReg?.id || ''}
                          onChange={(e) => setTargetRegId(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-lg border border-line bg-white text-xs font-mono font-semibold text-ochre-deep"
                        >
                          {chandparaRegs.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.refCode} ({r.studentCount} students)
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] font-semibold text-ochre-deep mb-1">
                          Submission Status
                        </label>
                        <select
                          value={initialStatus}
                          onChange={(e) => setInitialStatus(e.target.value as RegistrationStatus)}
                          className="w-full px-2.5 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink"
                        >
                          <option value="submitted">Submitted — Pending Verification</option>
                          <option value="approved">Approved &amp; Verified</option>
                        </select>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-ochre-deep mb-1">
                      Submission Status (Creates New Chandpara GP Ref Code)
                    </label>
                    <select
                      value={initialStatus}
                      onChange={(e) => setInitialStatus(e.target.value as RegistrationStatus)}
                      className="w-full px-2.5 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink"
                    >
                      <option value="submitted">Submitted — Pending Verification</option>
                      <option value="approved">Approved &amp; Verified</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="lg:col-span-3 flex justify-end">
                <button
                  type="button"
                  disabled={
                    uploading ||
                    parsedResult.validCount === 0 ||
                    (parsedResult.errorCount > 0 && !skipInvalidRows)
                  }
                  onClick={() => void handleUploadToFirestore()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Saving to Firestore...
                    </>
                  ) : (
                    <>
                      <Upload className="size-4" />
                      Upload {parsedResult.validCount} Chandpara GP Row{parsedResult.validCount === 1 ? '' : 's'}
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Preview Table */}
            <div className="border border-line rounded-xl overflow-hidden">
              <div className="overflow-x-auto max-h-[420px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-surface border-b border-line text-ochre-deep font-bold">
                      <th className="py-2.5 px-3">Row</th>
                      <th className="py-2.5 px-3">Participant &amp; Father</th>
                      <th className="py-2.5 px-3">School &amp; Class</th>
                      <th className="py-2.5 px-3">DOB · Group · Gender</th>
                      <th className="py-2.5 px-3">Events</th>
                      <th className="py-2.5 px-3">PEN / Chest</th>
                      <th className="py-2.5 px-3">Validation Status</th>
                      <th className="py-2.5 px-3 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {parsedResult.rows.map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={
                          !row.valid
                            ? 'bg-red-50/70'
                            : row.warnings.length > 0
                            ? 'bg-amber-50/50'
                            : 'hover:bg-emerald-50/30'
                        }
                      >
                        <td className="py-2.5 px-3 font-mono text-ink-muted">#{row.rowNumber}</td>
                        <td className="py-2.5 px-3">
                          <p className="font-bold text-ink">{row.fullName || '—'}</p>
                          <p className="text-[11px] text-ink-muted">{row.fatherName || '—'}</p>
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-medium text-ink">{row.schoolName || '—'}</p>
                          <p className="text-[11px] text-ink-muted">{row.className}</p>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <p className="font-mono font-semibold text-ochre-deep">
                            {row.dob ? formatDobSlash(row.dob) : row.rawDob || 'Missing DOB'}
                          </p>
                          <p className="text-[11px] text-ink-muted">
                            Grp {row.groupCode || '?'} · {row.gender || '?'}
                          </p>
                        </td>
                        <td className="py-2.5 px-3">
                          {row.eventIds.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {row.eventIds.map((eid) => (
                                <span
                                  key={eid}
                                  className="px-1.5 py-0.5 rounded bg-saffron-soft text-ochre-deep font-semibold text-[10px]"
                                >
                                  {eventNameById.get(eid) || eid}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-red-700 font-semibold">None matched</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px]">
                          <p>{row.penId}</p>
                          {row.chestNumber && (
                            <p className="text-saffron font-bold">Bib: {row.chestNumber}</p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 max-w-[260px]">
                          {row.valid ? (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 text-emerald-800 font-bold">
                                <CheckCircle2 className="size-3.5" />
                                Ready to upload
                              </span>
                              {row.warnings.map((w, i) => (
                                <p key={i} className="text-[10px] text-amber-900 leading-snug">
                                  ⚠ {w}
                                </p>
                              ))}
                            </div>
                          ) : (
                            <div className="space-y-0.5">
                              {row.errors.map((e, i) => (
                                <p key={i} className="text-[10px] text-red-800 font-semibold leading-snug">
                                  • {e}
                                </p>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemovePreviewRow(row.rowNumber)}
                            title="Remove row from this upload"
                            className="p-1.5 rounded text-ink-muted hover:text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Live Chandpara GP Participants Roster Table (With Quick Download) */}
      <div className="bg-white border border-line rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-line flex flex-wrap items-center justify-between gap-3 bg-surface/60">
          <div className="flex items-center gap-2">
            <Users className="size-4 text-emerald-700" />
            <div>
              <h3 className="font-display font-bold text-base text-ochre-deep">
                Current Chandpara GP Registered Participants ({chandparaStudents.length})
              </h3>
              <p className="text-[11px] text-ink-muted">
                All participants currently saved under Chandpara GP (GP-1 · চাঁদপাড়া) — exportable to Excel (.xlsx) at any time.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const file = downloadChandparaParticipantsExcel(students, registrations, portalConfig);
              onShowToast(`Downloaded ${file}`);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-700/30 bg-white text-emerald-800 text-xs font-bold hover:bg-emerald-50 cursor-pointer"
          >
            <Download className="size-3.5" />
            Download Chandpara GP Excel (.xlsx)
          </button>
        </div>

        {chandparaStudents.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-muted space-y-2">
            <p className="font-semibold text-ochre-deep text-sm">
              No participants uploaded for Chandpara GP yet.
            </p>
            <p>
              Download the <strong>Chandpara GP Excel Template (.xlsx)</strong> above, fill in the participants, and upload it directly here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[420px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10">
                <tr className="bg-surface border-b border-line text-ochre-deep font-bold">
                  <th className="py-2.5 px-3">SL</th>
                  <th className="py-2.5 px-3">Chest No.</th>
                  <th className="py-2.5 px-3">Participant &amp; Father</th>
                  <th className="py-2.5 px-3">School &amp; Class</th>
                  <th className="py-2.5 px-3">Group · Gender · DOB</th>
                  <th className="py-2.5 px-3">Registered Events</th>
                  <th className="py-2.5 px-3">PEN &amp; Ref</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {chandparaStudents.map((s, idx) => (
                  <tr key={s.id} className="hover:bg-saffron-soft/25">
                    <td className="py-2.5 px-3 font-mono text-ink-muted">{idx + 1}</td>
                    <td className="py-2.5 px-3 font-mono font-bold text-saffron">
                      {s.chestNumber || 'Pending'}
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-semibold text-ink">{s.fullName}</p>
                      <p className="text-[11px] text-ink-muted">{s.fatherName || '—'}</p>
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-medium text-ink">{s.schoolName}</p>
                      <p className="text-[11px] text-ink-muted">{s.className}</p>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <p className="font-semibold text-ochre-deep">
                        Group {s.groupCode} · {s.gender}
                      </p>
                      <p className="font-mono text-[11px] text-ink-muted">
                        DOB: {formatDobSlash(s.dob)}
                      </p>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex flex-wrap gap-1">
                        {s.eventIds.map((eid) => (
                          <span
                            key={eid}
                            className="px-1.5 py-0.5 rounded bg-surface border border-line text-ink font-medium text-[10px]"
                          >
                            {eventNameById.get(eid) || eid}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">
                      <p>{s.penId}</p>
                      <p className="text-ink-muted">{s.refCode}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
