import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Award,
  Building2,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HeartHandshake,
  KeyRound,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  ALL_ATTENDANT_TYPES,
  ALL_OFFICIAL_DPSC_CIRCLES,
  appendStatusHistory,
  autoDetectGroup,
  buildSafePortalConfigPayload,
  CLASS_OPTIONS,
  COMMITTEE_ROLES,
  createStatusMovement,
  DEFAULT_PANCHAYATS,
  formatDobSlash,
  formatTime24To12,
  generateAttendantPassCode,
  generateRefCode,
  getCirclesForSubDivision,
  getCurrentTimeHHMM,
  getEventSelectionLockReason,
  getGroupEventRuleSummary,
  isGymnasticsOlderInSmallerGroup,
  isGymnasticsOnlySelection,
  isGymnasticsYoungerAgeUpEligible,
  isValidJudgeLoginId,
  normalizeJudgeLoginId,
  normalizePenId,
  OFFICIAL_POST_OPTIONS,
  PORTAL_CONFIG_DOC_ID,
  REPORTING_DAY_LABEL,
  sanitizeDocId,
  validateStudentEntry,
} from '../../data/defaults';
import { createJudgeAuthAccount, db, handleFirestoreError } from '../../lib/firebase';
import { compressStudentPhoto } from '../../lib/imageCompression';
import { exportAttendantsCsv, generateAttendantRegisterPdf } from '../../lib/reportingPdf';
import {
  OperationType,
  type AttendantRegistrationRecord,
  type AttendantType,
  type Gender,
  type GroupCode,
  type PortalConfig,
  type RoomAllocationRecord,
  type SchoolRegistration,
  type StudentCheckinRecord,
  type StudentEntry,
  type SubDivisionPosition,
} from '../../types/sports';

type UniversalRoleChoice = 'Student' | AttendantType;

interface Props {
  portalConfig: PortalConfig;
  registrations: SchoolRegistration[];
  students: StudentEntry[];
  attendants: AttendantRegistrationRecord[];
  roomAllocations: RoomAllocationRecord[];
  adminUid: string;
  adminName: string;
  adminEmail: string;
  onShowToast: (msg: string) => void;
  onJumpToStudentsTab?: () => void;
}

const ROLE_CARDS: Array<{
  id: UniversalRoleChoice;
  label: string;
  shortDesc: string;
  accent: string;
}> = [
  { id: 'Student', label: 'Student (Participant)', shortDesc: 'Athlete entry + events + photo', accent: 'bg-saffron text-white border-saffron' },
  { id: 'Guardian', label: 'Guardian', shortDesc: 'Parent / escorting guardian', accent: 'bg-amber-600 text-white border-amber-600' },
  { id: 'Volunteer', label: 'Volunteer', shortDesc: 'Ground & desk volunteers', accent: 'bg-emerald-700 text-white border-emerald-700' },
  { id: 'Judge', label: 'Judge', shortDesc: 'Track/Field judges (+ login)', accent: 'bg-indigo-700 text-white border-indigo-700' },
  { id: 'Committee Member', label: 'Committee Member', shortDesc: 'Sports committee members', accent: 'bg-ochre-deep text-white border-ochre-deep' },
  { id: 'Teacher', label: 'Teacher (Attendant)', shortDesc: 'Escort & school teachers', accent: 'bg-sky-700 text-white border-sky-700' },
  { id: 'Official', label: 'Official (DPSC/SI)', shortDesc: 'DPSC, D.I, S.I, Co-Ordinator', accent: 'bg-rose-700 text-white border-rose-700' },
  { id: 'Guest', label: 'Guest / VIP', shortDesc: 'Invited guests & dignitaries', accent: 'bg-purple-700 text-white border-purple-700' },
  { id: 'Other', label: 'Other / Staff', shortDesc: 'Medical, media, support staff', accent: 'bg-slate-700 text-white border-slate-700' },
];

function badgeStyleForType(type: AttendantType): string {
  switch (type) {
    case 'Guardian':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'Volunteer':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'Judge':
      return 'bg-indigo-100 text-indigo-800 border-indigo-200';
    case 'Committee Member':
      return 'bg-orange-100 text-ochre-deep border-orange-200';
    case 'Teacher':
      return 'bg-sky-100 text-sky-800 border-sky-200';
    case 'Official':
      return 'bg-rose-100 text-rose-800 border-rose-200';
    case 'Guest':
      return 'bg-purple-100 text-purple-800 border-purple-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export function AdminUniversalRegistrationPanel({
  portalConfig,
  registrations,
  students,
  attendants,
  roomAllocations,
  adminUid,
  adminName,
  adminEmail,
  onShowToast,
  onJumpToStudentsTab,
}: Props) {
  const subDivisions = portalConfig.panchayats.length > 0 ? portalConfig.panchayats : DEFAULT_PANCHAYATS;
  const [selectedRole, setSelectedRole] = useState<UniversalRoleChoice>('Student');

  // ==================== STUDENT REGISTRATION FORM STATE ====================
  const [stuSubDivId, setStuSubDivId] = useState<string>(subDivisions[0]?.id || 'sub-barasat-sadar');
  const [stuBatchId, setStuBatchId] = useState<string>('AUTO_ADMIN_BATCH');
  const [stuCircle, setStuCircle] = useState<string>('');
  const [stuSchoolName, setStuSchoolName] = useState<string>('');
  const [stuFullName, setStuFullName] = useState<string>('');
  const [stuFatherName, setStuFatherName] = useState<string>('');
  const [stuDob, setStuDob] = useState<string>('');
  const [stuGender, setStuGender] = useState<Gender>('Boys');
  const [stuGroupCode, setStuGroupCode] = useState<GroupCode>('A');
  const [stuClassName, setStuClassName] = useState<string>('Class III');
  const [stuPenId, setStuPenId] = useState<string>('');
  const [stuPosition, setStuPosition] = useState<SubDivisionPosition>('1st');
  const [stuChestNumber, setStuChestNumber] = useState<string>('');
  const [stuPrevState, setStuPrevState] = useState<number>(0);
  const [stuEventIds, setStuEventIds] = useState<string[]>([]);
  const [stuPhotoDataUrl, setStuPhotoDataUrl] = useState<string>('');
  const [stuPhotoBusy, setStuPhotoBusy] = useState(false);
  const [stuPhotoMeta, setStuPhotoMeta] = useState('');
  const [stuAlsoCheckin, setStuAlsoCheckin] = useState(true);
  const [stuArrivalTime, setStuArrivalTime] = useState(() => getCurrentTimeHHMM());
  const [stuRoomAllocated, setStuRoomAllocated] = useState('');
  const [stuKitIssued, setStuKitIssued] = useState(true);
  const [stuCouponIssued, setStuCouponIssued] = useState(true);
  const [stuCouponSerial, setStuCouponSerial] = useState('');
  const [stuRoomEntryAllowed, setStuRoomEntryAllowed] = useState(true);
  const [stuSaving, setStuSaving] = useState(false);
  const [stuError, setStuError] = useState('');

  // ==================== NON-STUDENT (UNIVERSAL ROLE) FORM STATE ====================
  const [personFullName, setPersonFullName] = useState('');
  const [personPhone, setPersonPhone] = useState('');
  const [personSubDivId, setPersonSubDivId] = useState<string>('ALL');
  const [personCircle, setPersonCircle] = useState('');
  const [personDesignation, setPersonDesignation] = useState('');
  const [personSchoolOrOrg, setPersonSchoolOrOrg] = useState('');
  const [personLinkedStudent, setPersonLinkedStudent] = useState('');
  const [personLinkedChest, setPersonLinkedChest] = useState('');
  const [personArrivalTime, setPersonArrivalTime] = useState(() => getCurrentTimeHHMM());
  const [personRoom, setPersonRoom] = useState('');
  const [personCouponIssued, setPersonCouponIssued] = useState(false);
  const [personCouponSerial, setPersonCouponSerial] = useState('');
  const [personBadgeIssued, setPersonBadgeIssued] = useState(true);
  const [personRoomEntry, setPersonRoomEntry] = useState(true);
  const [personRemarks, setPersonRemarks] = useState('');
  const [personPhotoDataUrl, setPersonPhotoDataUrl] = useState('');
  const [personPhotoBusy, setPersonPhotoBusy] = useState(false);
  const [personPhotoMeta, setPersonPhotoMeta] = useState('');
  const [personSaving, setPersonSaving] = useState(false);
  const [personError, setPersonError] = useState('');

  // Smart optional cross-sync options for Judge / Committee Member / Official
  const [alsoCreateJudgeLogin, setAlsoCreateJudgeLogin] = useState(false);
  const [judgeLoginId, setJudgeLoginId] = useState('');
  const [judgePassword, setJudgePassword] = useState('');
  const [judgeGround, setJudgeGround] = useState('Main Athletics Track');
  const [judgeGroup, setJudgeGroup] = useState<'ALL' | GroupCode>('ALL');
  const [judgeGender, setJudgeGender] = useState<'ALL' | Gender>('ALL');
  const [createdJudgeCreds, setCreatedJudgeCreds] = useState<{
    fullName: string;
    loginId: string;
    password: string;
  } | null>(null);

  const [alsoAddToCommittee, setAlsoAddToCommittee] = useState(true);
  const [alsoAddToOfficials, setAlsoAddToOfficials] = useState(true);

  // ==================== MASTER DIRECTORY FILTERS ====================
  const [dirSearch, setDirSearch] = useState('');
  const [dirTypeFilter, setDirTypeFilter] = useState<'ALL' | AttendantType>('ALL');
  const [dirSubDivFilter, setDirSubDivFilter] = useState<string>('ALL');
  const [exportingPdf, setExportingPdf] = useState(false);

  const activeStuSubDiv = useMemo(
    () => subDivisions.find((s) => s.id === stuSubDivId) ?? subDivisions[0],
    [subDivisions, stuSubDivId]
  );

  const stuBatchesForSubDiv = useMemo(
    () => registrations.filter((r) => r.panchayatId === stuSubDivId),
    [registrations, stuSubDivId]
  );

  const stuCircleOptions = useMemo(() => {
    const subCircles = getCirclesForSubDivision(activeStuSubDiv?.name || stuSubDivId);
    return subCircles.length > 0 ? subCircles : [...ALL_OFFICIAL_DPSC_CIRCLES];
  }, [activeStuSubDiv, stuSubDivId]);

  const personCircleOptions = useMemo(() => {
    if (personSubDivId === 'ALL') return [...ALL_OFFICIAL_DPSC_CIRCLES];
    const sd = subDivisions.find((s) => s.id === personSubDivId);
    const subCircles = getCirclesForSubDivision(sd?.name || personSubDivId);
    return subCircles.length > 0 ? subCircles : [...ALL_OFFICIAL_DPSC_CIRCLES];
  }, [personSubDivId, subDivisions]);

  const stuEligibleEvents = useMemo(
    () =>
      portalConfig.events.filter(
        (ev) =>
          ev.active &&
          ev.groupCode === stuGroupCode &&
          (ev.gender === 'Both' || ev.gender === stuGender)
      ),
    [portalConfig.events, stuGroupCode, stuGender]
  );

  const roomSuggestions = useMemo(() => {
    const list = roomAllocations.map(
      (r) => `${r.buildingOrBlock} - Room ${r.roomNumber} (${r.subDivisionName})`
    );
    return Array.from(new Set(list)).sort((a, b) => a.localeCompare(b));
  }, [roomAllocations]);

  const roleCounts = useMemo(() => {
    const map: Record<string, number> = { ALL: attendants.length };
    for (const t of ALL_ATTENDANT_TYPES) map[t] = 0;
    for (const a of attendants) {
      map[a.attendantType] = (map[a.attendantType] || 0) + 1;
    }
    return map;
  }, [attendants]);

  const filteredDirectory = useMemo(() => {
    const q = dirSearch.trim().toLowerCase();
    return attendants.filter((a) => {
      if (dirTypeFilter !== 'ALL' && a.attendantType !== dirTypeFilter) return false;
      if (dirSubDivFilter !== 'ALL' && a.subDivisionId !== dirSubDivFilter) return false;
      if (!q) return true;
      return (
        a.fullName.toLowerCase().includes(q) ||
        a.passCode.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q) ||
        a.attendantType.toLowerCase().includes(q) ||
        (a.designationOrDuty || '').toLowerCase().includes(q) ||
        a.schoolOrOrg.toLowerCase().includes(q) ||
        a.circleName.toLowerCase().includes(q) ||
        a.roomAllocated.toLowerCase().includes(q) ||
        a.linkedStudentName.toLowerCase().includes(q)
      );
    });
  }, [attendants, dirSearch, dirTypeFilter, dirSubDivFilter]);

  const handlePhotoUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    target: 'student' | 'person'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (target === 'student') {
      setStuPhotoBusy(true);
      setStuError('');
    } else {
      setPersonPhotoBusy(true);
      setPersonError('');
    }
    try {
      const compressed = await compressStudentPhoto(file);
      if (target === 'student') {
        setStuPhotoDataUrl(compressed.dataUrl);
        setStuPhotoMeta(`${compressed.width}×${compressed.height}px · ${compressed.approxKb} KB`);
      } else {
        setPersonPhotoDataUrl(compressed.dataUrl);
        setPersonPhotoMeta(`${compressed.width}×${compressed.height}px · ${compressed.approxKb} KB`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to process photo.';
      if (target === 'student') setStuError(msg);
      else setPersonError(msg);
    } finally {
      if (target === 'student') setStuPhotoBusy(false);
      else setPersonPhotoBusy(false);
    }
  };

  const stuGymYoungerEligible = useMemo(
    () =>
      isGymnasticsYoungerAgeUpEligible(
        { dob: stuDob, groupCode: stuGroupCode, eventIds: stuEventIds },
        portalConfig
      ),
    [stuDob, stuGroupCode, stuEventIds, portalConfig]
  );

  const stuGymOlderBlocked = useMemo(
    () =>
      isGymnasticsOlderInSmallerGroup(
        { dob: stuDob, groupCode: stuGroupCode, eventIds: stuEventIds },
        portalConfig
      ),
    [stuDob, stuGroupCode, stuEventIds, portalConfig]
  );

  const handleStuDobChange = (nextDob: string) => {
    setStuDob(nextDob);
    const currentGrp = portalConfig.groups.find((g) => g.code === stuGroupCode);
    const keepYoungerHigherGymGroup =
      stuGroupCode !== 'A' &&
      isGymnasticsOnlySelection(stuEventIds, portalConfig.events) &&
      Boolean(currentGrp?.dobMax && /^\d{4}-\d{2}-\d{2}$/.test(nextDob) && nextDob > currentGrp.dobMax);

    if (keepYoungerHigherGymGroup) return;

    const detected = autoDetectGroup(nextDob, portalConfig.groups);
    if (detected && detected !== stuGroupCode) {
      setStuGroupCode(detected);
      setStuEventIds([]);
    }
  };

  const handleToggleStuEvent = (eventId: string) => {
    setStuEventIds((prev) =>
      prev.includes(eventId) ? prev.filter((id) => id !== eventId) : [...prev, eventId]
    );
  };

  // ==================== SUBMIT STUDENT FROM ADMIN PANEL ====================
  const handleRegisterStudent = async (e: FormEvent) => {
    e.preventDefault();
    setStuError('');
    if (!activeStuSubDiv) {
      setStuError('Please select a valid Sub-Division.');
      return;
    }
    if (!stuCircle.trim()) {
      setStuError('Please select an official Circle from the list.');
      return;
    }

    const cleanedPen = normalizePenId(stuPenId);
    const validation = validateStudentEntry(
      {
        fullName: stuFullName,
        schoolName: stuSchoolName,
        penId: cleanedPen,
        dob: stuDob,
        gender: stuGender,
        groupCode: stuGroupCode,
        eventIds: stuEventIds,
        previousStateParticipations: stuPrevState,
      },
      portalConfig
    );

    if (validation.errors.length > 0) {
      setStuError(validation.errors[0]);
      return;
    }

    setStuSaving(true);
    try {
      const existingReg =
        stuBatchId !== 'AUTO_ADMIN_BATCH'
          ? registrations.find((r) => r.id === stuBatchId)
          : registrations.find(
              (r) =>
                r.panchayatId === activeStuSubDiv.id &&
                r.schoolName.toLowerCase().includes('admin direct')
            );

      const batch = writeBatch(db);
      const studentId = sanitizeDocId(`stu_adm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
      let targetRegId = existingReg?.id || '';
      let targetRefCode = existingReg?.refCode || '';

      const newStudentPayload = {
        registrationId: '',
        refCode: '',
        panchayatId: activeStuSubDiv.id,
        panchayatName: activeStuSubDiv.name,
        schoolName: stuSchoolName.trim().slice(0, 160),
        circleName: stuCircle.trim().toUpperCase().slice(0, 100),
        subDivisionPosition: stuPosition,
        coordinatorUid: adminUid,
        fullName: stuFullName.trim().slice(0, 120),
        className: stuClassName.trim().slice(0, 30),
        fatherName: stuFatherName.trim().slice(0, 120),
        penId: cleanedPen,
        dob: stuDob,
        gender: stuGender,
        groupCode: stuGroupCode,
        eventIds: stuEventIds,
        previousStateParticipations: Number(stuPrevState) || 0,
        chestNumber: stuChestNumber.trim().slice(0, 24),
        warnings: validation.warnings,
        extraordinaryOverride: 'none' as const,
        status: 'submitted' as const,
        ...(stuPhotoDataUrl ? { photoDataUrl: stuPhotoDataUrl } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (existingReg) {
        targetRegId = existingReg.id;
        targetRefCode = existingReg.refCode;
        newStudentPayload.registrationId = targetRegId;
        newStudentPayload.refCode = targetRefCode;

        const existingBatchStudents = students.filter((s) => s.registrationId === existingReg.id);
        const combinedCount = existingBatchStudents.length + 1;
        const boysCount =
          existingBatchStudents.filter((s) => s.gender === 'Boys').length +
          (stuGender === 'Boys' ? 1 : 0);
        const girlsCount = combinedCount - boysCount;
        const groupACount =
          existingBatchStudents.filter((s) => s.groupCode === 'A').length +
          (stuGroupCode === 'A' ? 1 : 0);
        const groupBCount =
          existingBatchStudents.filter((s) => s.groupCode === 'B').length +
          (stuGroupCode === 'B' ? 1 : 0);
        const groupCCount =
          existingBatchStudents.filter((s) => s.groupCode === 'C').length +
          (stuGroupCode === 'C' ? 1 : 0);
        const flaggedCount =
          existingBatchStudents.filter((s) => s.warnings.length > 0).length +
          (validation.warnings.length > 0 ? 1 : 0);

        const nextHistory = appendStatusHistory(
          existingReg.statusHistory,
          createStatusMovement(
            'updated',
            `Participant Added via Admin Panel (${stuFullName.trim()})`,
            adminName,
            `Added ${stuFullName.trim()} (${stuCircle.trim()}, Group ${stuGroupCode} ${stuGender}).`
          ),
          existingReg
        );

        batch.set(doc(db, 'students', studentId), newStudentPayload);
        batch.update(doc(db, 'registrations', targetRegId), {
          studentCount: combinedCount,
          boysCount,
          girlsCount,
          groupACount,
          groupBCount,
          groupCCount,
          flaggedCount,
          chestNumbersAssigned: existingReg.chestNumbersAssigned || Boolean(stuChestNumber.trim()),
          statusHistory: nextHistory,
          updatedAt: serverTimestamp(),
        });

        const trackingStudents = [
          ...existingBatchStudents.map((s) => ({
            id: s.id,
            fullName: s.fullName,
            schoolName: s.schoolName,
            circleName: s.circleName || '',
            subDivisionPosition: s.subDivisionPosition || '',
            className: s.className,
            fatherName: s.fatherName || '',
            penId: s.penId,
            dob: s.dob,
            gender: s.gender,
            groupCode: s.groupCode,
            eventIds: s.eventIds,
            chestNumber: s.chestNumber || '',
            warningsCount: s.warnings?.length || 0,
          })),
          {
            id: studentId,
            fullName: newStudentPayload.fullName,
            schoolName: newStudentPayload.schoolName,
            circleName: newStudentPayload.circleName,
            subDivisionPosition: newStudentPayload.subDivisionPosition,
            className: newStudentPayload.className,
            fatherName: newStudentPayload.fatherName,
            penId: newStudentPayload.penId,
            dob: newStudentPayload.dob,
            gender: newStudentPayload.gender,
            groupCode: newStudentPayload.groupCode,
            eventIds: newStudentPayload.eventIds,
            chestNumber: newStudentPayload.chestNumber,
            warningsCount: validation.warnings.length,
          },
        ];

        batch.set(doc(db, 'tracking', targetRefCode), {
          refCode: targetRefCode,
          registrationId: targetRegId,
          panchayatId: existingReg.panchayatId,
          panchayatName: existingReg.panchayatName,
          schoolName: existingReg.schoolName,
          udiseCode: existingReg.udiseCode,
          headTeacherName: existingReg.headTeacherName,
          coordinatorName: existingReg.coordinatorName,
          status: existingReg.status,
          adminRemarks: existingReg.adminRemarks || '',
          studentCount: combinedCount,
          boysCount,
          girlsCount,
          groupACount,
          groupBCount,
          groupCCount,
          chestNumbersAssigned: existingReg.chestNumbersAssigned || Boolean(stuChestNumber.trim()),
          students: trackingStudents,
          statusHistory: nextHistory,
          updatedAt: serverTimestamp(),
        });
      } else {
        targetRegId = sanitizeDocId(`reg_adm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
        targetRefCode = generateRefCode(activeStuSubDiv.code || 'ADM');
        newStudentPayload.registrationId = targetRegId;
        newStudentPayload.refCode = targetRefCode;

        const batchLabel = `${activeStuSubDiv.name} — Admin Direct Registration`;
        const initHistory = [
          createStatusMovement(
            'approved',
            'Registered Directly from Admin Panel',
            adminName,
            `Initial participant ${newStudentPayload.fullName} registered by District Admin.`
          ),
        ];

        batch.set(doc(db, 'registrations', targetRegId), {
          refCode: targetRefCode,
          panchayatId: activeStuSubDiv.id,
          panchayatName: activeStuSubDiv.name,
          coordinatorUid: adminUid,
          coordinatorEmail: adminEmail || 'admin@n24pgsdpsc.in',
          coordinatorName: adminName,
          schoolName: batchLabel,
          udiseCode: `ADM-${activeStuSubDiv.code || 'N24P'}`,
          circleName: stuCircle.trim().toUpperCase().slice(0, 100),
          headTeacherName: adminName,
          headTeacherPhone: '0000000000',
          headTeacherEmail: adminEmail || '',
          status: 'approved',
          adminRemarks: 'Registered directly via Admin Panel',
          studentCount: 1,
          boysCount: stuGender === 'Boys' ? 1 : 0,
          girlsCount: stuGender === 'Girls' ? 1 : 0,
          groupACount: stuGroupCode === 'A' ? 1 : 0,
          groupBCount: stuGroupCode === 'B' ? 1 : 0,
          groupCCount: stuGroupCode === 'C' ? 1 : 0,
          flaggedCount: validation.warnings.length > 0 ? 1 : 0,
          chestNumbersAssigned: Boolean(stuChestNumber.trim()),
          statusHistory: initHistory,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        batch.set(doc(db, 'students', studentId), newStudentPayload);

        batch.set(doc(db, 'tracking', targetRefCode), {
          refCode: targetRefCode,
          registrationId: targetRegId,
          panchayatId: activeStuSubDiv.id,
          panchayatName: activeStuSubDiv.name,
          schoolName: batchLabel,
          udiseCode: `ADM-${activeStuSubDiv.code || 'N24P'}`,
          headTeacherName: adminName,
          coordinatorName: adminName,
          status: 'approved',
          adminRemarks: 'Registered directly via Admin Panel',
          studentCount: 1,
          boysCount: stuGender === 'Boys' ? 1 : 0,
          girlsCount: stuGender === 'Girls' ? 1 : 0,
          groupACount: stuGroupCode === 'A' ? 1 : 0,
          groupBCount: stuGroupCode === 'B' ? 1 : 0,
          groupCCount: stuGroupCode === 'C' ? 1 : 0,
          chestNumbersAssigned: Boolean(stuChestNumber.trim()),
          students: [
            {
              id: studentId,
              fullName: newStudentPayload.fullName,
              schoolName: newStudentPayload.schoolName,
              circleName: newStudentPayload.circleName,
              subDivisionPosition: newStudentPayload.subDivisionPosition,
              className: newStudentPayload.className,
              fatherName: newStudentPayload.fatherName,
              penId: newStudentPayload.penId,
              dob: newStudentPayload.dob,
              gender: newStudentPayload.gender,
              groupCode: newStudentPayload.groupCode,
              eventIds: newStudentPayload.eventIds,
              chestNumber: newStudentPayload.chestNumber,
              warningsCount: validation.warnings.length,
            },
          ],
          statusHistory: initHistory,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();

      // Optional 23/12/2026 immediate reporting check-in (runs after student doc exists!)
      if (stuAlsoCheckin) {
        const checkinPayload: Omit<StudentCheckinRecord, 'createdAt' | 'updatedAt' | 'registeredAt' | 'verifiedAt'> & {
          createdAt: unknown;
          updatedAt: unknown;
          registeredAt: unknown;
        } = {
          studentId,
          registrationId: targetRegId,
          refCode: targetRefCode,
          panchayatId: activeStuSubDiv.id,
          panchayatName: activeStuSubDiv.name,
          circleName: newStudentPayload.circleName,
          schoolName: newStudentPayload.schoolName,
          fullName: newStudentPayload.fullName,
          fatherName: newStudentPayload.fatherName,
          dob: newStudentPayload.dob,
          className: newStudentPayload.className,
          gender: newStudentPayload.gender,
          groupCode: newStudentPayload.groupCode,
          chestNumber: newStudentPayload.chestNumber,
          penId: newStudentPayload.penId,
          reportingDate: REPORTING_DAY_LABEL,
          registered: true,
          arrivalTime: stuArrivalTime.trim() || getCurrentTimeHHMM(),
          roomAllocated: stuRoomAllocated.trim().slice(0, 100),
          sportsKitDistributed: stuKitIssued,
          kitDetails: stuKitIssued ? 'Official Sports Kit Issued' : '',
          foodCouponDistributed: stuCouponIssued,
          couponSerial: stuCouponIssued ? stuCouponSerial.trim().slice(0, 60) : '',
          roomEntryAllowed: stuRoomEntryAllowed,
          registrationRemarks: 'Registered & checked in via Admin Panel',
          registeredByUid: adminUid,
          registeredByName: adminName,
          registeredAt: serverTimestamp(),
          verificationStatus: 'pending',
          nameVerified: false,
          fatherNameVerified: false,
          dobVerified: false,
          verificationRemarks: '',
          verifiedByUid: '',
          verifiedByName: '',
          adminCorrectionNote: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(doc(db, 'studentCheckins', studentId), checkinPayload);
      }

      onShowToast(
        `Student "${newStudentPayload.fullName}" registered (${activeStuSubDiv.name} · ${newStudentPayload.circleName} · Ref ${targetRefCode})${stuAlsoCheckin ? ' & checked in for 23/12/2026' : ''}!`
      );

      // Reset student-specific fields while keeping Sub-Division & Circle convenient for rapid entry
      setStuFullName('');
      setStuFatherName('');
      setStuDob('');
      setStuPenId('');
      setStuChestNumber('');
      setStuEventIds([]);
      setStuPhotoDataUrl('');
      setStuPhotoMeta('');
      setStuCouponSerial('');
    } catch (err) {
      setStuError(err instanceof Error ? err.message : 'Failed to register student.');
      handleFirestoreError(err, OperationType.CREATE, 'students');
    } finally {
      setStuSaving(false);
    }
  };

  // ==================== SUBMIT GUARDIAN / VOLUNTEER / JUDGE / MEMBER / TEACHER / OFFICIAL / GUEST / OTHER ====================
  const handleRegisterNonStudent = async (e: FormEvent) => {
    e.preventDefault();
    if (selectedRole === 'Student') return;
    setPersonError('');
    setCreatedJudgeCreds(null);

    const cleanName = personFullName.trim();
    if (cleanName.length < 2) {
      setPersonError('Full Name must be at least 2 characters.');
      return;
    }

    if (selectedRole === 'Judge' && alsoCreateJudgeLogin) {
      const cleanLogin = normalizeJudgeLoginId(judgeLoginId);
      if (!isValidJudgeLoginId(cleanLogin)) {
        setPersonError('Judge Login ID must be 3–32 characters (letters, numbers, dot, underscore, hyphen).');
        return;
      }
      if (judgePassword.trim().length < 6) {
        setPersonError('Judge Password must be at least 6 characters.');
        return;
      }
    }

    setPersonSaving(true);
    try {
      const docId = sanitizeDocId(`att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
      const passCode = generateAttendantPassCode(selectedRole);
      const sdObj = subDivisions.find((s) => s.id === personSubDivId);
      const subDivIdVal = sdObj ? sdObj.id : 'ALL';
      const subDivNameVal = sdObj ? sdObj.name : 'District / All Sub-Divisions';

      await setDoc(doc(db, 'attendantRegistrations', docId), {
        passCode,
        attendantType: selectedRole,
        fullName: cleanName.slice(0, 120),
        phone: personPhone.trim().slice(0, 24),
        subDivisionId: subDivIdVal,
        subDivisionName: subDivNameVal,
        circleName: personCircle.trim().slice(0, 100),
        schoolOrOrg: personSchoolOrOrg.trim().slice(0, 160),
        ...(personDesignation.trim() ? { designationOrDuty: personDesignation.trim().slice(0, 120) } : {}),
        linkedStudentName: personLinkedStudent.trim().slice(0, 120),
        linkedStudentChest: personLinkedChest.trim().slice(0, 24),
        reportingDate: REPORTING_DAY_LABEL,
        arrivalTime: personArrivalTime.trim() || getCurrentTimeHHMM(),
        roomAllocated: personRoom.trim().slice(0, 100),
        foodCouponDistributed: personCouponIssued,
        couponSerial: personCouponIssued ? personCouponSerial.trim().slice(0, 60) : '',
        kitOrBadgeIssued: personBadgeIssued,
        roomEntryAllowed: personRoomEntry,
        remarks: personRemarks.trim().slice(0, 300),
        ...(personPhotoDataUrl ? { photoDataUrl: personPhotoDataUrl } : {}),
        registeredByUid: adminUid,
        registeredByName: adminName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const syncedExtras: string[] = [];

      // Optional Judge Portal Login provisioning
      if (selectedRole === 'Judge' && alsoCreateJudgeLogin) {
        const cleanLogin = normalizeJudgeLoginId(judgeLoginId);
        const pwd = judgePassword.trim();
        const { uid } = await createJudgeAuthAccount(cleanLogin, pwd);
        await setDoc(doc(db, 'judgeAccounts', uid), {
          uid,
          loginId: cleanLogin,
          fullName: cleanName.slice(0, 120),
          assignedGround: (judgeGround.trim() || personDesignation.trim() || 'Sports Arena').slice(0, 120),
          assignedGroup: judgeGroup,
          assignedGender: judgeGender,
          assignedEventIds: [],
          phone: personPhone.trim().slice(0, 24),
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: adminUid,
        });
        setCreatedJudgeCreds({ fullName: cleanName, loginId: cleanLogin, password: pwd });
        syncedExtras.push(`Judge Login (${cleanLogin})`);
      }

      // Optional Committee Member public directory sync
      if (selectedRole === 'Committee Member' && alsoAddToCommittee) {
        const nextMembers = [
          ...portalConfig.committeeMembers,
          {
            id: `cm_${Date.now().toString(36)}`,
            name: cleanName.slice(0, 120),
            role: (personDesignation.trim() || 'Committee Member').slice(0, 80),
            schoolOrUnit: (personSchoolOrOrg.trim() || subDivNameVal).slice(0, 120),
            phone: personPhone.trim().slice(0, 24),
          },
        ].slice(0, 40);
        await setDoc(
          doc(db, 'portalConfig', PORTAL_CONFIG_DOC_ID),
          buildSafePortalConfigPayload(
            { ...portalConfig, committeeMembers: nextMembers },
            adminUid,
            serverTimestamp()
          )
        );
        syncedExtras.push('Committee Directory');
      }

      // Optional District Official directory sync (for CR80 ID Cards)
      if (selectedRole === 'Official' && alsoAddToOfficials) {
        const officialDocId = sanitizeDocId(`off_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
        const codeNum = Math.floor(100 + Math.random() * 900);
        await setDoc(doc(db, 'districtOfficials', officialDocId), {
          officialCode: `N24P-OFF-${codeNum}`,
          fullName: cleanName.slice(0, 120),
          post: (personDesignation.trim() || 'Official').slice(0, 100),
          departmentOrUnit: (personSchoolOrOrg.trim() || 'North 24 Parganas DPSC').slice(0, 160),
          subDivision: subDivNameVal.slice(0, 80),
          phone: personPhone.trim().slice(0, 24),
          email: '',
          ...(personPhotoDataUrl ? { photoDataUrl: personPhotoDataUrl } : {}),
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          updatedBy: adminUid,
        });
        syncedExtras.push('Officials ID Card Directory');
      }

      onShowToast(
        `${selectedRole} "${cleanName}" registered! Pass: ${passCode}${syncedExtras.length > 0 ? ` · Also synced to ${syncedExtras.join(' & ')}` : ''}`
      );

      // Reset form fields
      setPersonFullName('');
      setPersonPhone('');
      setPersonDesignation('');
      setPersonSchoolOrOrg('');
      setPersonLinkedStudent('');
      setPersonLinkedChest('');
      setPersonCouponSerial('');
      setPersonRemarks('');
      setPersonPhotoDataUrl('');
      setPersonPhotoMeta('');
      setJudgeLoginId('');
      setJudgePassword('');
      setPersonArrivalTime(getCurrentTimeHHMM());
    } catch (err) {
      setPersonError(err instanceof Error ? err.message : 'Failed to save registration.');
      handleFirestoreError(err, OperationType.CREATE, 'attendantRegistrations');
    } finally {
      setPersonSaving(false);
    }
  };

  const handleToggleRoomEntry = async (rec: AttendantRegistrationRecord) => {
    try {
      await updateDoc(doc(db, 'attendantRegistrations', rec.id), {
        roomEntryAllowed: !rec.roomEntryAllowed,
        updatedAt: serverTimestamp(),
      });
      onShowToast(
        `${rec.fullName} (${rec.attendantType}): Room Entry ${!rec.roomEntryAllowed ? 'ALLOWED' : 'REVOKED'}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `attendantRegistrations/${rec.id}`);
    }
  };

  const handleDeleteAttendant = async (rec: AttendantRegistrationRecord) => {
    if (!window.confirm(`Delete registration for ${rec.fullName} (${rec.attendantType} · ${rec.passCode})?`)) {
      return;
    }
    try {
      await deleteDoc(doc(db, 'attendantRegistrations', rec.id));
      onShowToast(`Removed ${rec.fullName} (${rec.attendantType}).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `attendantRegistrations/${rec.id}`);
    }
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      await generateAttendantRegisterPdf(attendants, portalConfig, dirTypeFilter);
      onShowToast('Master Registration Register PDF downloaded.');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-saffron/30 bg-gradient-to-r from-ochre-deep via-[#9c3607] to-saffron p-5 text-white shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/15 text-[11px] font-bold uppercase tracking-wider">
              <Sparkles className="size-3.5" />
              Universal Admin Registration Desk
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold">
              Register Anyone Directly from Admin Panel
            </h2>
            <p className="text-xs sm:text-sm text-white/90 max-w-3xl">
              One unified registration desk for <strong>Students (Participants)</strong>, <strong>Guardians</strong>,{' '}
              <strong>Volunteers</strong>, <strong>Judges</strong>, <strong>Committee Members</strong>,{' '}
              <strong>Teachers</strong>, <strong>Officials</strong>, and <strong>Guests / Staff</strong> — with compressed
              photo upload, room allocation, food coupons, and instant directory sync.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 shrink-0">
            <div className="rounded-xl bg-white/15 px-3.5 py-2 text-center">
              <p className="font-mono text-xl font-extrabold">{students.length}</p>
              <p className="text-[10px] uppercase tracking-wider text-white/85">Students</p>
            </div>
            <div className="rounded-xl bg-white/15 px-3.5 py-2 text-center">
              <p className="font-mono text-xl font-extrabold">{attendants.length}</p>
              <p className="text-[10px] uppercase tracking-wider text-white/85">Other Roles</p>
            </div>
          </div>
        </div>
      </div>

      {/* Category Selector Cards */}
      <div className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
          1. Select Who You Want to Register
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-2">
          {ROLE_CARDS.map((card) => {
            const isActive = selectedRole === card.id;
            const count = card.id === 'Student' ? students.length : roleCounts[card.id] || 0;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  setSelectedRole(card.id);
                  setStuError('');
                  setPersonError('');
                  setCreatedJudgeCreds(null);
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1 ${
                  isActive
                    ? `${card.accent} shadow-sm scale-[1.01]`
                    : 'bg-white border-line text-ink hover:border-saffron hover:bg-saffron-soft/30'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-extrabold leading-tight">{card.label}</span>
                  <span
                    className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      isActive ? 'bg-white/20 text-white' : 'bg-surface text-ochre-deep'
                    }`}
                  >
                    {count}
                  </span>
                </div>
                <span className={`text-[10px] leading-snug ${isActive ? 'text-white/90' : 'text-ink-muted'}`}>
                  {card.shortDesc}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ==================== FORM AREA: STUDENT REGISTRATION ==================== */}
      {selectedRole === 'Student' ? (
        <form
          onSubmit={handleRegisterStudent}
          className="rounded-2xl border border-line bg-white p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-line">
            <div className="flex items-center gap-2.5">
              <div className="size-10 rounded-xl bg-saffron-soft text-saffron flex items-center justify-center">
                <GraduationCap className="size-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-extrabold text-ochre-deep">
                  Admin Direct Student (Participant) Registration
                </h3>
                <p className="text-xs text-ink-muted">
                  Saves immediately to Firestore (`registrations`, `students`, `tracking`) with optional 23/12/2026 Check-In.
                </p>
              </div>
            </div>
            {onJumpToStudentsTab && (
              <button
                type="button"
                onClick={onJumpToStudentsTab}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-line bg-surface text-xs font-bold text-ochre-deep hover:border-saffron cursor-pointer"
              >
                <Users className="size-3.5" />
                View All {students.length} Students
              </button>
            )}
          </div>

          {stuError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
              {stuError}
            </div>
          )}

          {/* Row 1: Sub-Division, Batch, Official Circle, School */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold text-ochre-deep mb-1">Sub-Division *</label>
              <select
                value={stuSubDivId}
                onChange={(e) => {
                  setStuSubDivId(e.target.value);
                  setStuBatchId('AUTO_ADMIN_BATCH');
                  setStuCircle('');
                }}
                className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
              >
                {subDivisions.map((sd) => (
                  <option key={sd.id} value={sd.id}>
                    {sd.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-ochre-deep mb-1">Target Submission Batch</label>
              <select
                value={stuBatchId}
                onChange={(e) => setStuBatchId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
              >
                <option value="AUTO_ADMIN_BATCH">Auto-Use / Create Admin Direct Batch</option>
                {stuBatchesForSubDiv.map((reg) => (
                  <option key={reg.id} value={reg.id}>
                    {reg.refCode} · {reg.schoolName} ({reg.studentCount})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-ochre-deep mb-1">Official Circle (Mandatory) *</label>
              <select
                required
                value={stuCircle}
                onChange={(e) => setStuCircle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
              >
                <option value="">-- Select Official Circle --</option>
                {stuCircleOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-ochre-deep mb-1">Primary School Name *</label>
              <input
                type="text"
                required
                value={stuSchoolName}
                onChange={(e) => setStuSchoolName(e.target.value)}
                placeholder="e.g. Barasat Model Primary School"
                className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
              />
            </div>
          </div>

          {/* Row 2: Identity & Photo */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-9 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Student Full Name *</label>
                <input
                  type="text"
                  required
                  value={stuFullName}
                  onChange={(e) => setStuFullName(e.target.value)}
                  placeholder="As per Admission Register"
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Father&apos;s Name *</label>
                <input
                  type="text"
                  required
                  value={stuFatherName}
                  onChange={(e) => setStuFatherName(e.target.value)}
                  placeholder="Father / Guardian Name"
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Date of Birth *</label>
                <input
                  type="date"
                  required
                  value={stuDob}
                  onChange={(e) => handleStuDobChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                />
                {stuDob && (
                  <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                    DOB: {formatDobSlash(stuDob)} · Group {stuGroupCode}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Gender *</label>
                <select
                  value={stuGender}
                  onChange={(e) => {
                    setStuGender(e.target.value as Gender);
                    setStuEventIds([]);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                >
                  <option value="Boys">Boys</option>
                  <option value="Girls">Girls</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Age Group *</label>
                <select
                  value={stuGroupCode}
                  onChange={(e) => {
                    setStuGroupCode(e.target.value as GroupCode);
                    setStuEventIds([]);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                >
                  <option value="A">Group A (01/01/2019+)</option>
                  <option value="B">Group B (2017–2018)</option>
                  <option value="C">Group C (2015–2016)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Class *</label>
                <select
                  value={stuClassName}
                  onChange={(e) => setStuClassName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                >
                  {CLASS_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">
                  14-Digit Banglar Shiksha Code (BSP ID) *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  minLength={14}
                  maxLength={14}
                  pattern="[0-9]{14}"
                  value={stuPenId}
                  onChange={(e) => setStuPenId(e.target.value.replace(/\D/g, '').slice(0, 14))}
                  placeholder="14-digit numeric BSP ID"
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm font-mono focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Sub-Div Rank &amp; Chest No.</label>
                <div className="flex gap-2">
                  <select
                    value={stuPosition}
                    onChange={(e) => setStuPosition(e.target.value as SubDivisionPosition)}
                    className="w-24 px-2 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                  >
                    <option value="1st">1st</option>
                    <option value="2nd">2nd</option>
                    <option value="">—</option>
                  </select>
                  <input
                    type="text"
                    value={stuChestNumber}
                    onChange={(e) => setStuChestNumber(e.target.value)}
                    placeholder="Chest No. (opt)"
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm font-mono focus:outline-none focus:border-saffron"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Prev. State Sports</label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={stuPrevState}
                  onChange={(e) => setStuPrevState(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm font-mono focus:outline-none focus:border-saffron"
                />
              </div>
            </div>

            {/* Student Photo Upload Box */}
            <div className="lg:col-span-3 rounded-xl border border-dashed border-saffron/50 bg-saffron-soft/25 p-3.5 flex flex-col items-center text-center gap-2">
              <p className="text-xs font-bold text-ochre-deep">Student Photo (Auto 300×300)</p>
              {stuPhotoDataUrl ? (
                <div className="relative">
                  <img
                    src={stuPhotoDataUrl}
                    alt="Student preview"
                    className="size-24 rounded-xl object-cover border-2 border-white shadow"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setStuPhotoDataUrl('');
                      setStuPhotoMeta('');
                    }}
                    className="absolute -top-2 -right-2 size-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow cursor-pointer"
                    title="Remove photo"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ) : (
                <div className="size-24 rounded-xl bg-white border border-line flex flex-col items-center justify-center text-ink-muted">
                  <Camera className="size-6 text-saffron/70" />
                  <span className="text-[10px] mt-1">Passport Photo</span>
                </div>
              )}
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-line text-xs font-bold text-ochre-deep hover:border-saffron cursor-pointer">
                {stuPhotoBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Camera className="size-3.5" />}
                {stuPhotoDataUrl ? 'Change Photo' : 'Upload Photo'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handlePhotoUpload(e, 'student')}
                />
              </label>
              {stuPhotoMeta && <p className="text-[10px] font-mono text-emerald-700">{stuPhotoMeta}</p>}
            </div>
          </div>

          {/* Sports Events Selection */}
          <div className="rounded-xl border border-line bg-surface/60 p-4 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <p className="text-xs font-bold text-ochre-deep">
                Select Sports Events for Group {stuGroupCode} ({stuGender}) *
              </p>
              <p className="text-[11px] text-ink-muted">{getGroupEventRuleSummary(stuGroupCode)}</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
              {stuEligibleEvents.map((ev) => {
                const selected = stuEventIds.includes(ev.id);
                const lockReason = getEventSelectionLockReason(
                  ev,
                  stuEventIds,
                  stuGroupCode,
                  portalConfig.events
                );
                return (
                  <button
                    key={ev.id}
                    type="button"
                    disabled={!selected && Boolean(lockReason)}
                    onClick={() => handleToggleStuEvent(ev.id)}
                    title={lockReason || ev.name}
                    className={`px-3 py-2 rounded-xl border text-left text-xs font-bold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      selected
                        ? 'bg-ochre-deep text-white border-ochre-deep'
                        : 'bg-white border-line text-ink hover:border-saffron'
                    }`}
                  >
                    <span className="block truncate">{ev.name}</span>
                    <span className={`text-[10px] font-normal ${selected ? 'text-white/80' : 'text-ink-muted'}`}>
                      {ev.category}
                    </span>
                  </button>
                );
              })}
            </div>
            {stuGymYoungerEligible && (
              <p className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5">
                ✓ Gymnastics Age-Up Rule Applied: Younger participant ({formatDobSlash(stuDob)}) is eligible to compete above their age group in Group {stuGroupCode} Gymnastics.
              </p>
            )}
            {stuGymOlderBlocked && (
              <p className="text-[11px] font-semibold text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5">
                ✗ Not Eligible: An older participant ({formatDobSlash(stuDob)}) cannot compete in a smaller age group (Group {stuGroupCode}) for Gymnastics.
              </p>
            )}
          </div>

          {/* Optional 23/12/2026 Immediate Check-in */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
            <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-emerald-900 cursor-pointer">
              <input
                type="checkbox"
                checked={stuAlsoCheckin}
                onChange={(e) => setStuAlsoCheckin(e.target.checked)}
                className="size-4 accent-emerald-700"
              />
              Also mark Reported on {REPORTING_DAY_LABEL} (Arrival Time, Room Allocation, Sports Kit &amp; Food Coupon)
            </label>

            {stuAlsoCheckin && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-emerald-900 mb-1">Arrival Time</label>
                  <div className="flex gap-1.5">
                    <input
                      type="time"
                      value={stuArrivalTime}
                      onChange={(e) => setStuArrivalTime(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setStuArrivalTime(getCurrentTimeHHMM())}
                      className="px-2 py-1.5 rounded-lg bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Now
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-emerald-900 mb-1">Room Allocated</label>
                  <input
                    type="text"
                    list="admin-universal-room-list"
                    value={stuRoomAllocated}
                    onChange={(e) => setStuRoomAllocated(e.target.value)}
                    placeholder="e.g. Block A - Room 102"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-emerald-900 mb-1">Food Coupon Serial</label>
                  <input
                    type="text"
                    value={stuCouponSerial}
                    onChange={(e) => setStuCouponSerial(e.target.value)}
                    placeholder="e.g. FC-23-001 (optional)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-4">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stuKitIssued}
                      onChange={(e) => setStuKitIssued(e.target.checked)}
                      className="accent-emerald-700"
                    />
                    Kit
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stuCouponIssued}
                      onChange={(e) => setStuCouponIssued(e.target.checked)}
                      className="accent-emerald-700"
                    />
                    Coupon
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stuRoomEntryAllowed}
                      onChange={(e) => setStuRoomEntryAllowed(e.target.checked)}
                      className="accent-emerald-700"
                    />
                    Room Entry
                  </label>
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={stuSaving}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-saffron text-white text-sm font-extrabold hover:bg-saffron-hover disabled:opacity-60 cursor-pointer"
            >
              {stuSaving ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />}
              {stuSaving ? 'Registering Student...' : 'Register Student Participant'}
            </button>
          </div>
        </form>
      ) : (
        /* ==================== FORM AREA: GUARDIAN / VOLUNTEER / JUDGE / MEMBER / TEACHER / OFFICIAL / GUEST / OTHER ==================== */
        <form
          onSubmit={handleRegisterNonStudent}
          className="rounded-2xl border border-line bg-white p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-line">
            <div className="flex items-center gap-2.5">
              <div className="size-10 rounded-xl bg-saffron-soft text-saffron flex items-center justify-center">
                {selectedRole === 'Volunteer' ? (
                  <HeartHandshake className="size-5" />
                ) : selectedRole === 'Judge' ? (
                  <Award className="size-5" />
                ) : selectedRole === 'Official' ? (
                  <ShieldCheck className="size-5" />
                ) : (
                  <UserPlus className="size-5" />
                )}
              </div>
              <div>
                <h3 className="font-display text-lg font-extrabold text-ochre-deep">
                  Register {selectedRole}
                </h3>
                <p className="text-xs text-ink-muted">
                  Auto-generates an official Pass Code · Stamped by {adminName} · Included in all Admin PDF &amp; CSV reports.
                </p>
              </div>
            </div>
            <span
              className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-extrabold border ${badgeStyleForType(selectedRole)}`}
            >
              Role: {selectedRole}
            </span>
          </div>

          {personError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
              {personError}
            </div>
          )}

          {createdJudgeCreds && (
            <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-extrabold text-indigo-900 flex items-center gap-1.5">
                  <KeyRound className="size-4" />
                  Judge Portal Login Issued for {createdJudgeCreds.fullName}
                </p>
                <p className="text-xs font-mono text-indigo-800">
                  Login ID: <strong>{createdJudgeCreds.loginId}</strong> · Password:{' '}
                  <strong>{createdJudgeCreds.password}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(
                    `Judge Portal Login — ${createdJudgeCreds.fullName}\nLogin ID: ${createdJudgeCreds.loginId}\nPassword: ${createdJudgeCreds.password}`
                  );
                  onShowToast('Judge credentials copied to clipboard.');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-700 text-white text-xs font-bold hover:bg-indigo-800 cursor-pointer shrink-0"
              >
                <Copy className="size-3.5" />
                Copy Credentials
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-9 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={personFullName}
                  onChange={(e) => setPersonFullName(e.target.value)}
                  placeholder={`Enter ${selectedRole.toLowerCase()} full name`}
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Phone Number</label>
                <input
                  type="tel"
                  value={personPhone}
                  onChange={(e) => setPersonPhone(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">
                  Designation / Duty Role
                </label>
                <input
                  type="text"
                  list={
                    selectedRole === 'Committee Member'
                      ? 'admin-committee-roles-list'
                      : selectedRole === 'Official'
                        ? 'admin-official-posts-list'
                        : undefined
                  }
                  value={personDesignation}
                  onChange={(e) => setPersonDesignation(e.target.value)}
                  placeholder={
                    selectedRole === 'Judge'
                      ? 'e.g. Chief Track Judge / Timekeeper'
                      : selectedRole === 'Volunteer'
                        ? 'e.g. Call Room / Refreshment Desk'
                        : selectedRole === 'Committee Member'
                          ? 'e.g. Joint Convenor / Sports Secretary'
                          : selectedRole === 'Official'
                            ? 'e.g. Sub-Inspector of Schools (S.I)'
                            : selectedRole === 'Guardian'
                              ? 'e.g. Father / Mother / Local Guardian'
                              : selectedRole === 'Teacher'
                                ? 'e.g. Escort Teacher / Head Teacher'
                                : 'Designation or Duty'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Sub-Division</label>
                <select
                  value={personSubDivId}
                  onChange={(e) => {
                    setPersonSubDivId(e.target.value);
                    setPersonCircle('');
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                >
                  <option value="ALL">District / All Sub-Divisions</option>
                  {subDivisions.map((sd) => (
                    <option key={sd.id} value={sd.id}>
                      {sd.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Official Circle (Optional)</label>
                <select
                  value={personCircle}
                  onChange={(e) => setPersonCircle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                >
                  <option value="">-- Optional Circle --</option>
                  {personCircleOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">School / Organisation / Unit</label>
                <input
                  type="text"
                  value={personSchoolOrOrg}
                  onChange={(e) => setPersonSchoolOrOrg(e.target.value)}
                  placeholder="School, Circle Office, or Organisation"
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Arrival Time ({REPORTING_DAY_LABEL})</label>
                <div className="flex gap-1.5">
                  <input
                    type="time"
                    value={personArrivalTime}
                    onChange={(e) => setPersonArrivalTime(e.target.value)}
                    className="flex-1 px-2.5 py-2 rounded-xl border border-line bg-canvas/40 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setPersonArrivalTime(getCurrentTimeHHMM())}
                    className="px-2.5 py-2 rounded-xl bg-saffron-soft text-ochre-deep text-xs font-bold hover:bg-saffron hover:text-white cursor-pointer"
                  >
                    Now
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Room Allocated (Optional)</label>
                <input
                  type="text"
                  list="admin-universal-room-list"
                  value={personRoom}
                  onChange={(e) => setPersonRoom(e.target.value)}
                  placeholder="e.g. Officials Pavilion / Room 104"
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">
                  Linked Student &amp; Chest No. (Optional)
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={personLinkedStudent}
                    onChange={(e) => setPersonLinkedStudent(e.target.value)}
                    placeholder="Student Name"
                    className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-line bg-canvas/40 text-sm"
                  />
                  <input
                    type="text"
                    value={personLinkedChest}
                    onChange={(e) => setPersonLinkedChest(e.target.value)}
                    placeholder="Chest"
                    className="w-20 px-2 py-2 rounded-xl border border-line bg-canvas/40 text-sm font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Optional Photo Upload */}
            <div className="lg:col-span-3 rounded-xl border border-dashed border-line bg-surface/50 p-3.5 flex flex-col items-center text-center gap-2">
              <p className="text-xs font-bold text-ochre-deep">Photo (Optional · 300×300)</p>
              {personPhotoDataUrl ? (
                <div className="relative">
                  <img
                    src={personPhotoDataUrl}
                    alt="Person preview"
                    className="size-24 rounded-xl object-cover border-2 border-white shadow"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setPersonPhotoDataUrl('');
                      setPersonPhotoMeta('');
                    }}
                    className="absolute -top-2 -right-2 size-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow cursor-pointer"
                    title="Remove photo"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ) : (
                <div className="size-24 rounded-xl bg-white border border-line flex flex-col items-center justify-center text-ink-muted">
                  <Camera className="size-6 text-saffron/70" />
                  <span className="text-[10px] mt-1">Optional Photo</span>
                </div>
              )}
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-line text-xs font-bold text-ochre-deep hover:border-saffron cursor-pointer">
                {personPhotoBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Camera className="size-3.5" />}
                {personPhotoDataUrl ? 'Change Photo' : 'Upload Photo'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handlePhotoUpload(e, 'person')}
                />
              </label>
              {personPhotoMeta && <p className="text-[10px] font-mono text-emerald-700">{personPhotoMeta}</p>}
            </div>
          </div>

          {/* Logistics Strip: Coupon, Badge/Kit, Room Entry, Remarks */}
          <div className="rounded-xl border border-line bg-surface/50 p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className="md:col-span-5 flex flex-wrap gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-ochre-deep cursor-pointer">
                <input
                  type="checkbox"
                  checked={personCouponIssued}
                  onChange={(e) => setPersonCouponIssued(e.target.checked)}
                  className="size-4 accent-saffron"
                />
                Food Coupon Issued
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-ochre-deep cursor-pointer">
                <input
                  type="checkbox"
                  checked={personBadgeIssued}
                  onChange={(e) => setPersonBadgeIssued(e.target.checked)}
                  className="size-4 accent-saffron"
                />
                ID Badge / Kit Issued
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-emerald-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={personRoomEntry}
                  onChange={(e) => setPersonRoomEntry(e.target.checked)}
                  className="size-4 accent-emerald-600"
                />
                Room Entry Allowed
              </label>
            </div>
            <div className="md:col-span-3">
              {personCouponIssued && (
                <input
                  type="text"
                  value={personCouponSerial}
                  onChange={(e) => setPersonCouponSerial(e.target.value)}
                  placeholder="Coupon Serial No."
                  className="w-full px-3 py-1.5 rounded-lg border border-line bg-white text-xs"
                />
              )}
            </div>
            <div className="md:col-span-4">
              <input
                type="text"
                value={personRemarks}
                onChange={(e) => setPersonRemarks(e.target.value)}
                placeholder="Remarks / Duty Notes (optional)"
                className="w-full px-3 py-1.5 rounded-lg border border-line bg-white text-xs"
              />
            </div>
          </div>

          {/* Smart Role Cross-Sync Boxes */}
          {selectedRole === 'Judge' && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 space-y-3">
              <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-indigo-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alsoCreateJudgeLogin}
                  onChange={(e) => setAlsoCreateJudgeLogin(e.target.checked)}
                  className="size-4 accent-indigo-700"
                />
                Also issue Judges Result Entry Portal Login ID &amp; Password right now
              </label>
              {alsoCreateJudgeLogin && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <input
                    type="text"
                    required
                    value={judgeLoginId}
                    onChange={(e) => setJudgeLoginId(e.target.value)}
                    placeholder="Login ID (e.g. judge.track1)"
                    className="px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs font-mono"
                  />
                  <input
                    type="text"
                    required
                    value={judgePassword}
                    onChange={(e) => setJudgePassword(e.target.value)}
                    placeholder="Password (min 6 chars)"
                    className="px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={judgeGround}
                    onChange={(e) => setJudgeGround(e.target.value)}
                    placeholder="Assigned Ground"
                    className="px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs"
                  />
                  <select
                    value={judgeGroup}
                    onChange={(e) => setJudgeGroup(e.target.value as 'ALL' | GroupCode)}
                    className="px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs"
                  >
                    <option value="ALL">All Groups</option>
                    <option value="A">Group A</option>
                    <option value="B">Group B</option>
                    <option value="C">Group C</option>
                  </select>
                  <select
                    value={judgeGender}
                    onChange={(e) => setJudgeGender(e.target.value as 'ALL' | Gender)}
                    className="px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs"
                  >
                    <option value="ALL">Boys &amp; Girls</option>
                    <option value="Boys">Boys Only</option>
                    <option value="Girls">Girls Only</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {selectedRole === 'Committee Member' && (
            <div className="rounded-xl border border-orange-200 bg-saffron-soft/40 p-3.5">
              <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-ochre-deep cursor-pointer">
                <input
                  type="checkbox"
                  checked={alsoAddToCommittee}
                  onChange={(e) => setAlsoAddToCommittee(e.target.checked)}
                  className="size-4 accent-saffron"
                />
                Also add this member to the Public Sports Committee Directory (`portalConfig`)
              </label>
            </div>
          )}

          {selectedRole === 'Official' && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
              <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-rose-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alsoAddToOfficials}
                  onChange={(e) => setAlsoAddToOfficials(e.target.checked)}
                  className="size-4 accent-rose-700"
                />
                Also add to District Officials Directory (ready for CR80 8.56×5.4cm ID Card Printing)
              </label>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={personSaving}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-ochre-deep text-white text-sm font-extrabold hover:bg-ochre-dark disabled:opacity-60 cursor-pointer"
            >
              {personSaving ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              {personSaving ? 'Saving Registration...' : `Register ${selectedRole}`}
            </button>
          </div>
        </form>
      )}

      {/* Shared Datalists */}
      <datalist id="admin-universal-room-list">
        {roomSuggestions.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>
      <datalist id="admin-committee-roles-list">
        {COMMITTEE_ROLES.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>
      <datalist id="admin-official-posts-list">
        {OFFICIAL_POST_OPTIONS.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>

      {/* ==================== MASTER REGISTERED DIRECTORY (ALL NON-STUDENT ROLES) ==================== */}
      <div className="rounded-2xl border border-line bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-extrabold text-ochre-deep flex items-center gap-2">
              <ClipboardCheck className="size-5 text-saffron" />
              Master Registered Personnel Directory ({filteredDirectory.length} shown · {attendants.length} total)
            </h3>
            <p className="text-xs text-ink-muted">
              All Guardians, Volunteers, Judges, Committee Members, Teachers, Officials, Guests &amp; Staff registered from Admin Panel or Reporting Desk.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={exportingPdf}
              onClick={() => void handleExportPdf()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark disabled:opacity-60 cursor-pointer"
            >
              <FileText className="size-3.5" />
              {exportingPdf ? 'Generating PDF...' : 'Download Register PDF'}
            </button>
            <button
              type="button"
              onClick={() => {
                exportAttendantsCsv(attendants, dirTypeFilter);
                onShowToast('Master Registered Personnel CSV downloaded.');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-line bg-surface text-ochre-deep text-xs font-bold hover:border-saffron cursor-pointer"
            >
              <FileSpreadsheet className="size-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Filter Chips */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setDirTypeFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              dirTypeFilter === 'ALL'
                ? 'bg-ochre-deep text-white'
                : 'bg-surface border border-line text-ink-muted hover:text-ochre-deep'
            }`}
          >
            All ({roleCounts.ALL})
          </button>
          {ALL_ATTENDANT_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setDirTypeFilter(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                dirTypeFilter === t
                  ? 'bg-saffron text-white'
                  : 'bg-surface border border-line text-ink-muted hover:text-ochre-deep'
              }`}
            >
              {t} ({roleCounts[t] || 0})
            </button>
          ))}
        </div>

        {/* Search & Sub-Division Filter */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="size-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={dirSearch}
              onChange={(e) => setDirSearch(e.target.value)}
              placeholder="Search name, pass code, role, phone, designation, circle, room, or linked student..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
            />
          </div>
          <select
            value={dirSubDivFilter}
            onChange={(e) => setDirSubDivFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-line bg-white text-xs font-bold text-ochre-deep"
          >
            <option value="ALL">All Sub-Divisions</option>
            {subDivisions.map((sd) => (
              <option key={sd.id} value={sd.id}>
                {sd.name}
              </option>
            ))}
          </select>
        </div>

        {/* Directory Table */}
        <div className="overflow-x-auto border border-line rounded-xl">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-surface border-b border-line text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                <th className="py-3 px-3">Person &amp; Pass Code</th>
                <th className="py-3 px-3">Role / Designation</th>
                <th className="py-3 px-3">Sub-Div &amp; Unit</th>
                <th className="py-3 px-3">Arrival &amp; Room</th>
                <th className="py-3 px-3">Coupon / Entry</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredDirectory.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-ink-muted">
                    No registrations match the current filter. Use the form above to register anyone!
                  </td>
                </tr>
              ) : (
                filteredDirectory.map((rec) => (
                  <tr key={rec.id} className="hover:bg-canvas/50">
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2.5">
                        {rec.photoDataUrl ? (
                          <img
                            src={rec.photoDataUrl}
                            alt={rec.fullName}
                            loading="lazy"
                            decoding="async"
                            className="size-10 rounded-lg object-cover border border-line shrink-0 bg-surface"
                          />
                        ) : (
                          <div className="size-10 rounded-lg bg-surface border border-line flex items-center justify-center text-xs font-bold text-ochre-deep shrink-0">
                            {rec.fullName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-bold text-ochre-deep truncate">{rec.fullName}</p>
                          <p className="text-[11px] font-mono text-ink-muted">{rec.passCode}</p>
                          {rec.phone && <p className="text-[11px] font-mono text-ink-muted">{rec.phone}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase tracking-wider ${badgeStyleForType(rec.attendantType)}`}
                      >
                        {rec.attendantType}
                      </span>
                      {rec.designationOrDuty && (
                        <p className="text-xs font-semibold text-ink mt-1">{rec.designationOrDuty}</p>
                      )}
                      {rec.linkedStudentName && (
                        <p className="text-[11px] text-ink-muted mt-0.5">
                          Student: {rec.linkedStudentName}
                          {rec.linkedStudentChest ? ` (#${rec.linkedStudentChest})` : ''}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs">
                      <p className="font-semibold text-ink flex items-center gap-1">
                        <Building2 className="size-3 text-saffron shrink-0" />
                        {rec.subDivisionName}
                      </p>
                      {rec.circleName && <p className="text-[11px] text-ink-muted">{rec.circleName} Circle</p>}
                      {rec.schoolOrOrg && <p className="text-[11px] text-ink-muted">{rec.schoolOrOrg}</p>}
                    </td>
                    <td className="py-3 px-3 text-xs">
                      <p className="font-mono font-semibold text-ink">{formatTime24To12(rec.arrivalTime)}</p>
                      <p className="text-[11px] text-ink-muted">{rec.roomAllocated || 'Room not assigned'}</p>
                    </td>
                    <td className="py-3 px-3 text-xs space-y-1">
                      <div className="flex flex-wrap gap-1">
                        {rec.foodCouponDistributed && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                            Coupon{rec.couponSerial ? `: ${rec.couponSerial}` : ''}
                          </span>
                        )}
                        {rec.kitOrBadgeIssued && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-bold">
                            Badge/Kit
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleToggleRoomEntry(rec)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold cursor-pointer ${
                          rec.roomEntryAllowed
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {rec.roomEntryAllowed ? (
                          <>
                            <CheckCircle2 className="size-3" /> Room Allowed
                          </>
                        ) : (
                          <>
                            <UserCheck className="size-3" /> Allow Entry
                          </>
                        )}
                      </button>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleDeleteAttendant(rec)}
                        title="Delete Registration"
                        className="inline-flex p-1.5 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
