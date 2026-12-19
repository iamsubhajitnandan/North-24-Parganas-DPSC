import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Camera,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ALL_OFFICIAL_DPSC_CIRCLES,
  autoDetectGroup,
  CLASS_OPTIONS,
  classifySportsEvent,
  createStatusMovement,
  detectDuplicatePenIds,
  formatDob,
  formatDobSlash,
  generateRefCode,
  getCirclesForSubDivision,
  getEventSelectionLockReason,
  getGroupEventRuleSummary,
  isGymnasticsOlderInSmallerGroup,
  isGymnasticsOnlySelection,
  isGymnasticsYoungerAgeUpEligible,
  isOfficialDpscCircle,
  makeStudentEventDocId,
  normalizePenId,
  OFFICIAL_32_EVENT_SLOTS,
  sanitizeDocId,
  statusLabel,
  validateStudentEntry,
} from '../data/defaults';
import { useFirebase } from '../context/FirebaseContext';
import { useToast } from '../context/ToastContext';
import { auth, db, handleFirestoreError } from '../lib/firebase';
import { buildActivityLogDocId, buildActivityLogPayload, resolveActivityActor } from '../lib/activityLogger';
import { buildMailtoHref, buildSchoolEmailDraft, dispatchSchoolPdfEmail } from '../lib/emailHelper';
import { compressStudentPhoto } from '../lib/imageCompression';
import { generateIndividualParticipantFormsPdf, generateSchoolCandidatesPdf } from '../lib/pdfExport';
import {
  OperationType,
  type AppRoute,
  type DraftStudent,
  type ExtraordinaryOverrideStatus,
  type Gender,
  type GroupCode,
  type PanchayatDefinition,
  type PanchayatId,
  type SchoolRegistration,
  type StudentEntry,
  type SubDivisionPosition,
  type SubdivisionAccountRecord,
  type TrackingProjection,
} from '../types/sports';

const RECENT_REFS_KEY = 'n24p_sports_2026_recent_refs';

function createEmptyStudent(defaultSchoolName = '', defaultPosition: SubDivisionPosition = '1st'): DraftStudent {
  return {
    localId: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    fullName: '',
    schoolName: defaultSchoolName,
    circleName: '',
    subDivisionPosition: defaultPosition,
    className: '',
    fatherName: '',
    penId: '',
    dob: '',
    gender: 'Boys',
    groupCode: 'A',
    eventIds: [],
    previousStateParticipations: 0,
    extraordinaryOverride: 'none',
    extraordinaryReason: '',
    photoDataUrl: '',
  };
}

function saveRecentRef(refCode: string, teamLabel: string, panchayatName: string) {
  try {
    const existingRaw = localStorage.getItem(RECENT_REFS_KEY);
    const list: Array<{ refCode: string; schoolName: string; panchayatName: string }> = existingRaw
      ? JSON.parse(existingRaw)
      : [];
    const filtered = list.filter((x) => x.refCode !== refCode);
    filtered.unshift({ refCode, schoolName: teamLabel, panchayatName });
    localStorage.setItem(RECENT_REFS_KEY, JSON.stringify(filtered.slice(0, 12)));
  } catch {
    // ignore storage errors
  }
}

function loadRecentRefs(): Array<{ refCode: string; schoolName: string; panchayatName: string }> {
  try {
    const existingRaw = localStorage.getItem(RECENT_REFS_KEY);
    return existingRaw ? JSON.parse(existingRaw) : [];
  } catch {
    return [];
  }
}

function FieldLabel({ en, bn, required }: { en: string; bn?: string; required?: boolean }) {
  return (
    <span className="block mb-1.5">
      <span className="block text-sm font-semibold text-ink">
        {en}
        {required ? <span className="text-red-600 ml-0.5">*</span> : null}
      </span>
      {bn ? <span className="block text-xs text-ink-muted">{bn}</span> : null}
    </span>
  );
}

export function RegisterPage({
  initialPanchayatId = '',
  onNavigate,
}: {
  initialPanchayatId?: PanchayatId | '';
  onNavigate: (route: AppRoute, refCode?: string) => void;
}) {
  const {
    user,
    authReady,
    roleLoading,
    isAdmin,
    isSiOfficial,
    hasAdminConsoleAccess,
    subdivisionAccount,
    isActiveSubdivisionUser,
    portalConfig,
    panchayatLocks,
    subdivisionAccounts,
    signInAsSubdivision,
    signOutUser,
  } = useFirebase();
  const { showToast } = useToast();

  const [subdivLoginUserId, setSubdivLoginUserId] = useState('');
  const [subdivLoginPassword, setSubdivLoginPassword] = useState('');
  const [showSubdivPassword, setShowSubdivPassword] = useState(false);
  const [subdivLoginSubmitting, setSubdivLoginSubmitting] = useState(false);
  const [subdivLoginError, setSubdivLoginError] = useState<string | null>(null);
  const [showSlotGrid, setShowSlotGrid] = useState(true);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedPanchayatId, setSelectedPanchayatId] = useState<PanchayatId | ''>('');
  const [convenorForm, setConvenorForm] = useState({
    convenorName: '',
    convenorPhone: '',
    convenorEmail: '',
  });
  const [convenorPopupPanchayat, setConvenorPopupPanchayat] = useState<PanchayatDefinition | null>(null);
  const [convenorError, setConvenorError] = useState<string | null>(null);

  const [students, setStudents] = useState<DraftStudent[]>([]);
  const [loadingSubdivDrafts, setLoadingSubdivDrafts] = useState(false);
  const [savingDraftStudent, setSavingDraftStudent] = useState(false);
  const [deletingDraftId, setDeletingDraftId] = useState<string | null>(null);
  const [showFinalConfirmModal, setShowFinalConfirmModal] = useState(false);
  const [confirmRecipientEmail, setConfirmRecipientEmail] = useState('');
  const [adminBypassLockedRoster, setAdminBypassLockedRoster] = useState(false);
  const [existingGpSubmittedStudents, setExistingGpSubmittedStudents] = useState<
    Array<{
      fullName: string;
      schoolName: string;
      penId?: string;
      subDivisionPosition: SubDivisionPosition;
      groupCode: GroupCode;
      gender: Gender;
      eventIds: string[];
      refCode?: string;
    }>
  >([]);
  const [lockedRosterData, setLockedRosterData] = useState<{
    reg: SchoolRegistration;
    students: DraftStudent[];
    filledSlots: number;
    lockedBy: string;
  } | null>(null);
  const [draft, setDraft] = useState<DraftStudent>(() => createEmptyStudent());
  const [event1Id, setEvent1Id] = useState<string>('');
  const [event1Pos, setEvent1Pos] = useState<'1st' | '2nd'>('1st');
  const [showEvent2, setShowEvent2] = useState<boolean>(false);
  const [event2Id, setEvent2Id] = useState<string>('');
  const [event2Pos, setEvent2Pos] = useState<'1st' | '2nd'>('1st');
  const [editingLocalId, setEditingLocalId] = useState<string | null>(null);
  const [studentFormErrors, setStudentFormErrors] = useState<string[]>([]);
  const [photoProcessing, setPhotoProcessing] = useState(false);
  const [photoSizeKb, setPhotoSizeKb] = useState<number | null>(null);
  const [photoUploadError, setPhotoUploadError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedSlip, setSubmittedSlip] = useState<{
    reg: SchoolRegistration;
    students: DraftStudent[];
    filledSlots?: number;
  } | null>(null);
  const [emailDelivery, setEmailDelivery] = useState<{
    status: 'idle' | 'sending' | 'sent' | 'not_configured' | 'error';
    message: string;
    mailtoHref?: string;
  }>({ status: 'idle', message: '' });
  const [recentRefs, setRecentRefs] = useState<Array<{ refCode: string; schoolName: string; panchayatName: string }>>([]);

  const resetFormFields = useCallback((defaultSchoolName = '') => {
    setDraft(createEmptyStudent(defaultSchoolName, '1st'));
    setEvent1Id('');
    setEvent1Pos('1st');
    setShowEvent2(false);
    setEvent2Id('');
    setEvent2Pos('1st');
    setPhotoSizeKb(null);
    setPhotoUploadError(null);
    setStudentFormErrors([]);
  }, []);

  const syncQualifiedEvents = useCallback(
    (nextEv1: string, nextPos1: '1st' | '2nd', nextHas2: boolean, nextEv2: string, nextPos2: '1st' | '2nd') => {
      setEvent1Id(nextEv1);
      setEvent1Pos(nextPos1);
      setShowEvent2(nextHas2);
      setEvent2Id(nextEv2);
      setEvent2Pos(nextPos2);
      const nextEventIds = [nextEv1, ...(nextHas2 && nextEv2 ? [nextEv2] : [])].filter(Boolean);
      setDraft((prev) => ({
        ...prev,
        subDivisionPosition: nextPos1,
        eventIds: nextEventIds,
      }));
    },
    []
  );

  const selectPanchayatAndAutoFill = useCallback(
    (panchayatId: PanchayatId, showPopup = true) => {
      const gp = portalConfig.panchayats.find((item) => item.id === panchayatId);
      if (!gp) return;
      setSelectedPanchayatId(gp.id);
      setAdminBypassLockedRoster(false);
      setEditingLocalId(null);
      resetFormFields();
      setConvenorForm({
        convenorName: gp.convenorName || '',
        convenorPhone: gp.convenorPhone || '',
        convenorEmail: gp.convenorEmail || '',
      });
      setConvenorError(null);
      const hasAssignedCoordinator = Boolean(gp.convenorName?.trim());
      if (showPopup && hasAssignedCoordinator) {
        setConvenorPopupPanchayat(gp);
      } else {
        setConvenorPopupPanchayat(null);
      }
    },
    [portalConfig.panchayats, resetFormFields]
  );

  useEffect(() => {
    if (!hasAdminConsoleAccess && isActiveSubdivisionUser && subdivisionAccount) {
      if (selectedPanchayatId !== subdivisionAccount.subdivisionId) {
        selectPanchayatAndAutoFill(subdivisionAccount.subdivisionId, false);
      }
      setStep((prev) => (prev === 1 ? 2 : prev));
      return;
    }
    if (initialPanchayatId) {
      selectPanchayatAndAutoFill(initialPanchayatId, true);
    }
  }, [
    hasAdminConsoleAccess,
    isActiveSubdivisionUser,
    subdivisionAccount,
    selectedPanchayatId,
    initialPanchayatId,
    selectPanchayatAndAutoFill,
  ]);

  useEffect(() => {
    setRecentRefs(loadRecentRefs());
  }, [submittedSlip]);

  const activePanchayat = useMemo(() => {
    return portalConfig.panchayats.find((p) => p.id === selectedPanchayatId) ?? null;
  }, [portalConfig.panchayats, selectedPanchayatId]);

  const circlesInActiveSubDivision = useMemo(() => {
    if (!activePanchayat) return [];
    return getCirclesForSubDivision(activePanchayat.name);
  }, [activePanchayat]);

  const otherOfficialCircles = useMemo(() => {
    const activeSet = new Set(circlesInActiveSubDivision);
    return ALL_OFFICIAL_DPSC_CIRCLES.filter((c) => !activeSet.has(c));
  }, [circlesInActiveSubDivision]);

  const handleDraftPhotoUpload = async (file: File | null) => {
    if (!file) return;
    setPhotoUploadError(null);
    setPhotoProcessing(true);
    try {
      const result = await compressStudentPhoto(file, 300, 0.7);
      setDraft((d) => ({ ...d, photoDataUrl: result.dataUrl }));
      setPhotoSizeKb(result.approxKb);
    } catch (err) {
      setPhotoUploadError(err instanceof Error ? err.message : 'Unable to process student photo.');
    } finally {
      setPhotoProcessing(false);
    }
  };

  const isCoordinatorAssignedByAdmin = Boolean(activePanchayat?.convenorName?.trim());
  const activePanchayatLock = activePanchayat ? panchayatLocks[activePanchayat.id] : undefined;
  const activeSubdivisionAccount = activePanchayat ? subdivisionAccounts[activePanchayat.id] : undefined;
  const isSubdivisionLocked = Boolean(activeSubdivisionAccount?.isLocked || activePanchayatLock?.closed);
  const isActivePanchayatClosedForConvenor = isSubdivisionLocked && !hasAdminConsoleAccess;
  const isEntryBlockedByMissingCoordinator =
    Boolean(activePanchayat) && !isCoordinatorAssignedByAdmin && !hasAdminConsoleAccess;

  const enteredSchools = useMemo(() => {
    return Array.from(
      new Set(
        students
          .map((s) => s.schoolName.trim())
          .filter((name) => name.length > 0)
      )
    ).sort((a, b) => a.localeCompare(b));
  }, [students]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedPanchayatId) {
      setStudents([]);
      setExistingGpSubmittedStudents([]);
      setLockedRosterData(null);
      return;
    }

    const loadSubdivisionState = async () => {
      setLoadingSubdivDrafts(true);
      try {
        const [accSnap, lockSnap] = await Promise.all([
          getDoc(doc(db, 'subdivision_accounts', selectedPanchayatId)),
          getDoc(doc(db, 'panchayatLocks', selectedPanchayatId)),
        ]);
        if (cancelled) return;

        const accData = accSnap.exists() ? (accSnap.data() as SubdivisionAccountRecord) : undefined;
        const lockData = lockSnap.exists()
          ? (lockSnap.data() as { lastRefCode?: string; closed?: boolean; closedBy?: string })
          : undefined;
        const lastRefCode = String(accData?.lastRefCode || lockData?.lastRefCode || '').trim();
        const lockedNow = Boolean(accData?.isLocked || lockData?.closed);

        let allSubdivStudents: StudentEntry[] = [];
        const canQueryOwnStudents =
          hasAdminConsoleAccess ||
          (isActiveSubdivisionUser && subdivisionAccount?.subdivisionId === selectedPanchayatId);
        if (canQueryOwnStudents) {
          const snap = await getDocs(
            query(collection(db, 'students'), where('panchayatId', '==', selectedPanchayatId))
          );
          if (cancelled) return;
          allSubdivStudents = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<StudentEntry, 'id'>),
          }));
        }

        const loadedDrafts: DraftStudent[] = allSubdivStudents
          .filter((s) => s.status === 'draft')
          .map((s) => ({
            localId: s.id,
            firestoreId: s.id,
            status: 'draft',
            fullName: s.fullName || '',
            schoolName: s.schoolName || '',
            circleName: s.circleName || '',
            subDivisionPosition: (s.subDivisionPosition || '1st') as SubDivisionPosition,
            className: s.className || '',
            fatherName: s.fatherName || '',
            penId: s.penId || '',
            dob: s.dob || '',
            gender: s.gender,
            groupCode: s.groupCode,
            eventIds: Array.isArray(s.eventIds) ? s.eventIds : [],
            previousStateParticipations: Number(s.previousStateParticipations) || 0,
            extraordinaryOverride: s.extraordinaryOverride || 'none',
            extraordinaryReason: s.extraordinaryReason || '',
            photoDataUrl: s.photoDataUrl || '',
          }));
        setStudents(loadedDrafts);

        const submittedFromDb = allSubdivStudents.filter((s) => s.status !== 'draft');
        if (submittedFromDb.length > 0) {
          setExistingGpSubmittedStudents(
            submittedFromDb.map((data) => ({
              fullName: data.fullName || 'Participant',
              schoolName: data.schoolName || '',
              penId: data.penId || '',
              subDivisionPosition: (data.subDivisionPosition || '') as SubDivisionPosition,
              groupCode: data.groupCode,
              gender: data.gender,
              eventIds: Array.isArray(data.eventIds) ? data.eventIds : [],
              refCode: data.refCode,
            }))
          );
        } else if (lastRefCode) {
          const trackSnap = await getDoc(doc(db, 'tracking', lastRefCode));
          if (cancelled || !trackSnap.exists()) {
            if (!cancelled) setExistingGpSubmittedStudents([]);
          } else {
            const trackingData = trackSnap.data() as TrackingProjection;
            setExistingGpSubmittedStudents(
              (trackingData.students || []).map((s) => ({
                fullName: s.fullName || 'Participant',
                schoolName: s.schoolName || '',
                penId: s.penId || '',
                subDivisionPosition: (s.subDivisionPosition || '') as SubDivisionPosition,
                groupCode: s.groupCode,
                gender: s.gender,
                eventIds: Array.isArray(s.eventIds) ? s.eventIds : [],
                refCode: trackingData.refCode,
              }))
            );
          }
        } else {
          setExistingGpSubmittedStudents([]);
        }

        // Build Read-Only + Printable Roster View when Sub-Division is locked
        if (lockedNow) {
          const gpMeta = portalConfig.panchayats.find((p) => p.id === selectedPanchayatId);
          let rosterStudents: DraftStudent[] = [];
          let rosterReg: SchoolRegistration | null = null;

          if (submittedFromDb.length > 0) {
            const targetList = lastRefCode
              ? submittedFromDb.filter((s) => s.refCode === lastRefCode)
              : submittedFromDb;
            const listToUse = targetList.length > 0 ? targetList : submittedFromDb;
            rosterStudents = listToUse.map((s) => ({
              localId: s.id,
              firestoreId: s.id,
              status: 'submitted',
              fullName: s.fullName,
              schoolName: s.schoolName,
              circleName: s.circleName || '',
              subDivisionPosition: (s.subDivisionPosition || '') as SubDivisionPosition,
              className: s.className,
              fatherName: s.fatherName || '',
              penId: s.penId,
              dob: s.dob,
              gender: s.gender,
              groupCode: s.groupCode,
              eventIds: Array.isArray(s.eventIds) ? s.eventIds : [],
              previousStateParticipations: Number(s.previousStateParticipations) || 0,
              extraordinaryOverride: s.extraordinaryOverride || 'none',
              extraordinaryReason: s.extraordinaryReason || '',
              photoDataUrl: s.photoDataUrl || '',
            }));
          }

          if (lastRefCode) {
            const trackSnap = await getDoc(doc(db, 'tracking', lastRefCode));
            if (!cancelled && trackSnap.exists()) {
              const tr = trackSnap.data() as TrackingProjection;
              rosterReg = {
                id: tr.registrationId,
                refCode: tr.refCode,
                panchayatId: tr.panchayatId,
                panchayatName: tr.panchayatName,
                coordinatorUid: 'convenor',
                coordinatorEmail: gpMeta?.convenorEmail || '',
                coordinatorName: tr.coordinatorName || gpMeta?.convenorName || '',
                schoolName: tr.schoolName,
                udiseCode: tr.udiseCode,
                circleName: portalConfig.circleName,
                headTeacherName: tr.headTeacherName || tr.coordinatorName || '',
                headTeacherPhone: gpMeta?.convenorPhone || '',
                headTeacherEmail: gpMeta?.convenorEmail || '',
                status: tr.status,
                adminRemarks: tr.adminRemarks || '',
                studentCount: tr.studentCount,
                boysCount: tr.boysCount,
                girlsCount: tr.girlsCount,
                groupACount: tr.groupACount,
                groupBCount: tr.groupBCount,
                groupCCount: tr.groupCCount,
                flaggedCount: 0,
                chestNumbersAssigned: tr.chestNumbersAssigned,
                statusHistory: tr.statusHistory,
              };
              if (rosterStudents.length === 0) {
                rosterStudents = (tr.students || []).map((s) => ({
                  localId: s.id,
                  firestoreId: s.id,
                  status: 'submitted',
                  fullName: s.fullName || 'Participant',
                  schoolName: s.schoolName || '',
                  circleName: s.circleName || '',
                  subDivisionPosition: (s.subDivisionPosition || '') as SubDivisionPosition,
                  className: s.className || '',
                  fatherName: s.fatherName || '',
                  penId: s.penId || '',
                  dob: s.dob || '',
                  gender: s.gender,
                  groupCode: s.groupCode,
                  eventIds: Array.isArray(s.eventIds) ? s.eventIds : [],
                  previousStateParticipations: 0,
                  extraordinaryOverride: s.extraordinaryOverride || 'none',
                  extraordinaryReason: s.extraordinaryReason || '',
                  photoDataUrl: '',
                }));
              }
            }
          }

          if (!rosterReg && gpMeta) {
            rosterReg = {
              id: accData?.lastRegistrationId || `reg_${gpMeta.id}`,
              refCode: lastRefCode || `LOCKED-${gpMeta.code}`,
              panchayatId: gpMeta.id,
              panchayatName: gpMeta.name,
              coordinatorUid: 'convenor',
              coordinatorEmail: gpMeta.convenorEmail || '',
              coordinatorName: gpMeta.convenorName || '',
              schoolName: `${gpMeta.name} Sub-Division Team`,
              udiseCode: gpMeta.code,
              circleName: portalConfig.circleName,
              headTeacherName: gpMeta.convenorName || '',
              headTeacherPhone: gpMeta.convenorPhone || '',
              headTeacherEmail: gpMeta.convenorEmail || '',
              status: 'submitted',
              adminRemarks: '',
              studentCount: rosterStudents.length,
              boysCount: rosterStudents.filter((s) => s.gender === 'Boys').length,
              girlsCount: rosterStudents.filter((s) => s.gender === 'Girls').length,
              groupACount: rosterStudents.filter((s) => s.groupCode === 'A').length,
              groupBCount: rosterStudents.filter((s) => s.groupCode === 'B').length,
              groupCCount: rosterStudents.filter((s) => s.groupCode === 'C').length,
              flaggedCount: 0,
              chestNumbersAssigned: false,
            };
          }

          if (!cancelled && rosterReg) {
            const slotFillCount = OFFICIAL_32_EVENT_SLOTS.reduce((acc, slot) => {
              const count = rosterStudents.filter(
                (stu) => stu.groupCode === slot.groupCode && stu.gender === slot.gender && stu.eventIds.includes(slot.eventId)
              ).length;
              return acc + Math.min(2, count);
            }, 0);
            setLockedRosterData({
              reg: rosterReg,
              students: rosterStudents,
              filledSlots: accData?.filledSlots ?? slotFillCount,
              lockedBy: accData?.lockedBy || lockData?.closedBy || 'Sub-Division Co-Ordinator',
            });
          }
        } else {
          setLockedRosterData(null);
        }
      } catch {
        if (!cancelled) {
          setExistingGpSubmittedStudents([]);
        }
      } finally {
        if (!cancelled) setLoadingSubdivDrafts(false);
      }
    };

    void loadSubdivisionState();
    return () => {
      cancelled = true;
    };
  }, [
    selectedPanchayatId,
    hasAdminConsoleAccess,
    isActiveSubdivisionUser,
    subdivisionAccount?.subdivisionId,
    subdivisionAccount?.isLocked,
    submittedSlip,
    portalConfig.panchayats,
    portalConfig.circleName,
  ]);

  const eventsForDraftGroup = useMemo(() => {
    return portalConfig.events.filter(
      (e) => e.active && e.groupCode === draft.groupCode && (e.gender === 'Both' || e.gender === draft.gender)
    );
  }, [portalConfig.events, draft.groupCode, draft.gender]);

  // Max 2 participants per event (1st & 2nd Position from Sub-Division Sports) per Group (A, B, C) & Gender per Sub-Division
  const takenEventSlotsForGp = useMemo(() => {
    const map = new Map<
      string,
      Array<{
        studentName: string;
        schoolName: string;
        position: SubDivisionPosition;
        source: 'current_list' | 'already_submitted';
        refCode?: string;
      }>
    >();

    for (const prevStu of existingGpSubmittedStudents) {
      for (const eid of prevStu.eventIds) {
        const key = `${prevStu.groupCode}__${prevStu.gender}__${eid}`;
        const list = map.get(key) ?? [];
        list.push({
          studentName: prevStu.fullName,
          schoolName: prevStu.schoolName,
          position: prevStu.subDivisionPosition || '',
          source: 'already_submitted',
          refCode: prevStu.refCode,
        });
        map.set(key, list);
      }
    }

    for (const stu of students) {
      if (editingLocalId && stu.localId === editingLocalId) continue;
      for (const eid of stu.eventIds) {
        const key = `${stu.groupCode}__${stu.gender}__${eid}`;
        const list = map.get(key) ?? [];
        list.push({
          studentName: stu.fullName,
          schoolName: stu.schoolName,
          position: stu.subDivisionPosition || '',
          source: 'current_list',
        });
        map.set(key, list);
      }
    }

    return map;
  }, [existingGpSubmittedStudents, students, editingLocalId]);

  const activeGroupGenderSlotStats = useMemo(() => {
    const totalSlots = eventsForDraftGroup.length * 2;
    let filledSlots = 0;
    for (const ev of eventsForDraftGroup) {
      const key = `${draft.groupCode}__${draft.gender}__${ev.id}`;
      const holders = takenEventSlotsForGp.get(key) ?? [];
      filledSlots += Math.min(2, holders.length);
    }
    return {
      total: totalSlots,
      assigned: filledSlots,
      remaining: Math.max(0, totalSlots - filledSlots),
    };
  }, [eventsForDraftGroup, draft.groupCode, draft.gender, takenEventSlotsForGp]);

  // Overall Sub-Division 64-Slot Progress across all 32 official events (32 × 2 qualifiers = 64 total slots)
  const subdivisionSlotStats = useMemo(() => {
    const totalSlots = OFFICIAL_32_EVENT_SLOTS.length * 2; // 64
    let filledSlots = 0;
    let fullEvents = 0;
    let partialEvents = 0;
    const byGroup: Record<GroupCode, { filled: number; total: number }> = {
      A: { filled: 0, total: 0 },
      B: { filled: 0, total: 0 },
      C: { filled: 0, total: 0 },
    };

    for (const slot of OFFICIAL_32_EVENT_SLOTS) {
      const key = `${slot.groupCode}__${slot.gender}__${slot.eventId}`;
      const holders = takenEventSlotsForGp.get(key) ?? [];
      const capped = Math.min(2, holders.length);
      filledSlots += capped;
      if (capped === 2) fullEvents += 1;
      else if (capped === 1) partialEvents += 1;
      byGroup[slot.groupCode].total += 2;
      byGroup[slot.groupCode].filled += capped;
    }

    return {
      totalSlots,
      filledSlots,
      remainingSlots: Math.max(0, totalSlots - filledSlots),
      all64Filled: filledSlots >= totalSlots,
      fullEvents,
      partialEvents,
      byGroup,
    };
  }, [takenEventSlotsForGp]);

  const liveDraftValidation = useMemo(
    () => validateStudentEntry({ ...draft, penId: normalizePenId(draft.penId) }, portalConfig),
    [draft, portalConfig]
  );
  const draftHasDobViolation = Boolean(draft.dob && liveDraftValidation.dobViolations.length > 0);
  const draftIsGymnasticsYoungerEligible = useMemo(
    () => isGymnasticsYoungerAgeUpEligible(draft, portalConfig),
    [draft, portalConfig]
  );
  const draftIsGymnasticsOlderViolation = useMemo(
    () => isGymnasticsOlderInSmallerGroup(draft, portalConfig),
    [draft, portalConfig]
  );
  const duplicatePens = useMemo(
    () =>
      detectDuplicatePenIds([
        ...existingGpSubmittedStudents.map((s) => ({ penId: s.penId || '', eventIds: s.eventIds })),
        ...students,
      ]),
    [existingGpSubmittedStudents, students]
  );

  const uniqueDraftStudentCount = useMemo(() => {
    const keys = new Set<string>();
    for (const s of students) {
      const clean = normalizePenId(s.penId);
      keys.add(/^\d{14}$/.test(clean) ? clean : s.localId);
    }
    return keys.size;
  }, [students]);

  const existingRecordsForDraftPen = useMemo(() => {
    const cleanPen = normalizePenId(draft.penId);
    if (!/^\d{14}$/.test(cleanPen)) {
      return {
        records: [] as Array<{
          eventId: string;
          position: SubDivisionPosition;
          source: 'draft' | 'submitted';
        }>,
        eventIdSet: new Set<string>(),
        sampleDraft: undefined as DraftStudent | undefined,
      };
    }

    const records: Array<{ eventId: string; position: SubDivisionPosition; source: 'draft' | 'submitted' }> = [];
    const eventIdSet = new Set<string>();
    let sampleDraft: DraftStudent | undefined;

    for (const s of students) {
      if (editingLocalId && s.localId === editingLocalId) continue;
      if (normalizePenId(s.penId) !== cleanPen) continue;
      if (!sampleDraft) sampleDraft = s;
      for (const eid of s.eventIds) {
        if (!eventIdSet.has(eid)) {
          eventIdSet.add(eid);
          records.push({ eventId: eid, position: s.subDivisionPosition || '', source: 'draft' });
        }
      }
    }
    for (const prevStu of existingGpSubmittedStudents) {
      if (!prevStu.penId || normalizePenId(prevStu.penId) !== cleanPen) continue;
      for (const eid of prevStu.eventIds) {
        if (!eventIdSet.has(eid)) {
          eventIdSet.add(eid);
          records.push({ eventId: eid, position: prevStu.subDivisionPosition || '', source: 'submitted' });
        }
      }
    }
    return { records, eventIdSet, sampleDraft };
  }, [draft.penId, students, existingGpSubmittedStudents, editingLocalId]);

  const validateConvenorStep = (): string | null => {
    if (!selectedPanchayatId || !activePanchayat) {
      return 'Select your Sub-Division from the 4 official North 24 Parganas Sub-Divisions first.';
    }
    if (!hasAdminConsoleAccess && isSubdivisionLocked) {
      return `Submission for ${activePanchayat.name} Sub-Division is locked after Final Submit to DPSC. Only District Admin can reopen it if required.`;
    }
    const adminAssignedName = (activePanchayat.convenorName || '').trim();
    if (!adminAssignedName && !hasAdminConsoleAccess && !isActiveSubdivisionUser) {
      return `Sub-Division Co-Ordinator for ${activePanchayat.name} has not been assigned by District Admin yet. Only District Admin can add the Sub-Division Co-Ordinator from the Admin Portal.`;
    }
    return null;
  };

  const handleContinueToParticipants = () => {
    const err = validateConvenorStep();
    if (err) {
      setConvenorError(err);
      return;
    }
    setConvenorError(null);
    setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDobChange = (newDob: string) => {
    const detected = autoDetectGroup(newDob, portalConfig.groups);
    const currentGrp = portalConfig.groups.find((g) => g.code === draft.groupCode);
    const keepYoungerHigherGymGroup =
      draft.groupCode !== 'A' &&
      isGymnasticsOnlySelection(draft.eventIds, portalConfig.events) &&
      Boolean(currentGrp?.dobMax && /^\d{4}-\d{2}-\d{2}$/.test(newDob) && newDob > currentGrp.dobMax);

    if (keepYoungerHigherGymGroup) {
      setDraft((prev) => ({
        ...prev,
        dob: newDob,
        extraordinaryOverride: 'none',
        extraordinaryReason: '',
      }));
      return;
    }

    const nextGroup = detected ?? draft.groupCode;
    if (nextGroup !== draft.groupCode) {
      setEvent1Id('');
      setShowEvent2(false);
      setEvent2Id('');
    }
    setDraft((prev) => ({
      ...prev,
      dob: newDob,
      groupCode: nextGroup,
      eventIds: nextGroup !== prev.groupCode ? [] : prev.eventIds,
      extraordinaryOverride: 'none',
      extraordinaryReason: '',
    }));
  };

  const handleSaveDraftStudent = async () => {
    if (!activePanchayat) {
      setStudentFormErrors(['Select your Sub-Division before saving participant drafts.']);
      return;
    }
    if (!hasAdminConsoleAccess && isSubdivisionLocked) {
      setStudentFormErrors([
        `Submission for ${activePanchayat.name} Sub-Division is locked. Drafts cannot be modified.`,
      ]);
      return;
    }

    const normalizedPen = normalizePenId(draft.penId);
    const selectedPairs: Array<{ eventId: string; position: '1st' | '2nd' }> = [];
    if (event1Id) {
      selectedPairs.push({ eventId: event1Id, position: event1Pos });
    }
    if (showEvent2 && event2Id) {
      selectedPairs.push({ eventId: event2Id, position: event2Pos });
    }

    const synchronizedEventIds = selectedPairs.map((p) => p.eventId);
    const synchronizedDraft: DraftStudent = {
      ...draft,
      penId: normalizedPen,
      subDivisionPosition: event1Pos,
      eventIds: synchronizedEventIds,
    };

    const check = validateStudentEntry(synchronizedDraft, portalConfig);
    const hasDobViolation = check.dobViolations.length > 0;
    const isGymOlderBlocked = isGymnasticsOlderInSmallerGroup(synchronizedDraft, portalConfig);
    const cleanReason = (draft.extraordinaryReason || '').trim().slice(0, 400);

    let effectiveOverride: ExtraordinaryOverrideStatus = 'none';
    let dobOverrideAuthorized = false;

    if (hasDobViolation && !isGymOlderBlocked) {
      if (isAdmin && draft.extraordinaryOverride === 'admin_approved') {
        if (cleanReason.length >= 3) {
          effectiveOverride = 'admin_approved';
          dobOverrideAuthorized = true;
        }
      }
    }

    const dobViolationSet = new Set(check.dobViolations);
    const errors = check.errors.filter((msg) => !(dobOverrideAuthorized && dobViolationSet.has(msg)));

    if (hasDobViolation && !dobOverrideAuthorized) {
      if (isGymOlderBlocked) {
        // Already clearly explained by check.dobViolations
      } else if (isAdmin && draft.extraordinaryOverride === 'admin_approved') {
        errors.push('Enter a clear reason / remarks (minimum 3 characters) for this extraordinary DOB/Group exception.');
      } else if (!isAdmin) {
        errors.push(
          'Only District Admin can approve Group/DOB violations as an extraordinary case with remarks. (For Gymnastics only, a younger participant can enter Group B or C directly without an override.)'
        );
      }
    }

    if (!/^\d{14}$/.test(normalizedPen)) {
      const bspMsg = '14-digit Banglar Shiksha Student Code (BSP ID) is compulsory (exact 14 numeric digits 0–9).';
      if (!errors.some((e) => e.includes('14-digit Banglar Shiksha'))) {
        errors.unshift(bspMsg);
      }
    }
    if (draft.schoolName.trim().length < 2) {
      errors.unshift('Enter the participant’s Primary School Name (minimum 2 characters).');
    }
    if (!draft.circleName || !isOfficialDpscCircle(draft.circleName)) {
      errors.unshift('Select the participant’s Circle from the official North 24 Parganas DPSC circle list.');
    }
    if (!draft.className) {
      errors.unshift('Select the participant’s Class (PP to Class V).');
    }
    if (!event1Id) {
      errors.unshift('Select Event 1 and Subdivision Position (1st or 2nd).');
    }
    if (showEvent2 && !event2Id) {
      errors.push('Select Event 2 from the dropdown or click "Remove 2nd Event".');
    }
    if (showEvent2 && event1Id && event2Id && event1Id === event2Id) {
      errors.push('Event 1 and Event 2 cannot be the same event. Please choose two different events.');
    }

    const subDivLabel = activePanchayat.name ? `${activePanchayat.name} Sub-Division` : 'this Sub-Division';
    for (const pair of selectedPairs) {
      const slotKey = `${draft.groupCode}__${draft.gender}__${pair.eventId}`;
      const slotHolders = takenEventSlotsForGp.get(slotKey) ?? [];
      const evName = portalConfig.events.find((e) => e.id === pair.eventId)?.name || pair.eventId;
      const dupPos = slotHolders.find((h) => h.position && h.position === pair.position);
      if (dupPos) {
        errors.push(
          `${pair.position} position for this event (${evName} · Group ${draft.groupCode} ${draft.gender}) in your subdivision is already filled by ${dupPos.studentName}.`
        );
      } else if (slotHolders.length >= 2) {
        errors.push(
          `${evName} (Group ${draft.groupCode} · ${draft.gender}) in ${subDivLabel} already has both 1st and 2nd qualifiers filled.`
        );
      }
    }

    const blockedByWarnings = portalConfig.strictValidation && check.warnings.length > 0;
    if (errors.length > 0 || blockedByWarnings) {
      setStudentFormErrors(
        errors.length > 0
          ? Array.from(new Set(errors))
          : ['Strict validation is enabled: resolve eligibility warnings before adding this participant.']
      );
      return;
    }
    if (!editingLocalId && students.length + selectedPairs.length > 200) {
      setStudentFormErrors(['Maximum 200 event entries allowed per Sub-Division submission batch.']);
      return;
    }

    const editingTarget = editingLocalId ? students.find((s) => s.localId === editingLocalId) : undefined;
    const editingFirestoreId = editingTarget?.firestoreId || '';

    setSavingDraftStudent(true);
    setStudentFormErrors([]);
    try {
      // Live Firestore Validation:
      // (c) Block ONLY if ${cleanBspId}_${eventId} already exists
      // (d) Block if adding these events exceeds 2 total events for cleanBspId across Firestore
      // (e) Block if subdivision event + gender + position slot is already occupied in Firestore
      const firestoreErrors: string[] = [];

      const [penSnap, groupSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'students'),
            where('panchayatId', '==', activePanchayat.id),
            where('penId', '==', normalizedPen)
          )
        ),
        getDocs(
          query(
            collection(db, 'students'),
            where('panchayatId', '==', activePanchayat.id),
            where('groupCode', '==', draft.groupCode)
          )
        ),
      ]);

      const existingPenDocs = penSnap.docs.filter((d) => d.id !== editingFirestoreId);
      const existingEventsInDb = new Set<string>();
      for (const docSnap of existingPenDocs) {
        const dData = docSnap.data() as Partial<StudentEntry>;
        if (Array.isArray(dData.eventIds)) {
          dData.eventIds.forEach((eid) => {
            if (eid) existingEventsInDb.add(eid);
          });
        }
      }

      for (const pair of selectedPairs) {
        const compositeId = makeStudentEventDocId(normalizedPen, pair.eventId);
        const evName = portalConfig.events.find((e) => e.id === pair.eventId)?.name || pair.eventId;

        if (compositeId !== editingFirestoreId) {
          if (existingEventsInDb.has(pair.eventId)) {
            firestoreErrors.push(`This student is already registered for this specific event (${evName}).`);
          } else {
            try {
              const directSnap = await getDoc(doc(db, 'students', compositeId));
              if (directSnap.exists()) {
                firestoreErrors.push(`This student is already registered for this specific event (${evName}).`);
              }
            } catch (getErr) {
              const code = (getErr as { code?: string })?.code || '';
              if (code === 'permission-denied') {
                firestoreErrors.push(
                  `This student is already registered for this specific event (${evName}) in another Sub-Division.`
                );
              }
            }
          }
        }
      }

      const combinedDistinctEvents = new Set<string>([
        ...existingEventsInDb,
        ...selectedPairs.map((p) => p.eventId),
      ]);
      if (combinedDistinctEvents.size > 2) {
        const existingNames = Array.from(existingEventsInDb)
          .map((eid) => portalConfig.events.find((e) => e.id === eid)?.name || eid)
          .join(', ');
        firestoreErrors.push(
          `A student can participate in a maximum of 2 events.${
            existingNames ? ` Already registered: ${existingNames}.` : ''
          }`
        );
      } else if (existingEventsInDb.size > 0) {
        const combinedCheck = validateStudentEntry(
          {
            ...synchronizedDraft,
            eventIds: Array.from(combinedDistinctEvents),
          },
          portalConfig
        );
        combinedCheck.eventViolations.forEach((msg) => firestoreErrors.push(msg));
      }

      for (const pair of selectedPairs) {
        const evName = portalConfig.events.find((e) => e.id === pair.eventId)?.name || pair.eventId;
        const conflictingDoc = groupSnap.docs.find((d) => {
          if (d.id === editingFirestoreId) return false;
          const data = d.data() as Partial<StudentEntry>;
          return (
            data.gender === draft.gender &&
            Array.isArray(data.eventIds) &&
            data.eventIds.includes(pair.eventId) &&
            data.subDivisionPosition === pair.position
          );
        });
        if (conflictingDoc) {
          const holder = conflictingDoc.data() as Partial<StudentEntry>;
          firestoreErrors.push(
            `${pair.position} position for this event (${evName} · Group ${draft.groupCode} ${draft.gender}) in your subdivision is already filled by ${holder.fullName || 'another student'}.`
          );
        }
      }

      if (firestoreErrors.length > 0) {
        setStudentFormErrors(Array.from(new Set(firestoreErrors)));
        setSavingDraftStudent(false);
        return;
      }

      const cleanSchool = draft.schoolName.trim().slice(0, 160);
      const cleanCircle = (draft.circleName || '').trim().slice(0, 100);
      const cleanPhoto = (draft.photoDataUrl || '').trim();
      const draftRegId = `reg_draft_${activePanchayat.id}`;
      const draftRefCode = `DRAFT-${activePanchayat.code}`.slice(0, 40);
      const draftOwnerUid = user?.uid || 'convenor';

      const batch = writeBatch(db);
      const savedDraftItems: DraftStudent[] = [];
      let shouldDeleteOldEditedDoc = false;

      selectedPairs.forEach((pair, index) => {
        const compositeId = makeStudentEventDocId(normalizedPen, pair.eventId);
        const perEventCheck = validateStudentEntry(
          {
            ...synchronizedDraft,
            eventIds: [pair.eventId],
          },
          portalConfig
        );

        const baseFields: Record<string, unknown> = {
          registrationId: draftRegId,
          refCode: draftRefCode,
          panchayatId: activePanchayat.id,
          panchayatName: activePanchayat.name,
          schoolName: cleanSchool,
          circleName: cleanCircle,
          subDivisionPosition: pair.position,
          coordinatorUid: draftOwnerUid,
          fullName: draft.fullName.trim().slice(0, 120),
          className: draft.className.trim().slice(0, 30),
          fatherName: draft.fatherName.trim().slice(0, 120),
          penId: normalizedPen,
          dob: draft.dob,
          gender: draft.gender,
          groupCode: draft.groupCode,
          eventIds: [pair.eventId],
          previousStateParticipations: Number(draft.previousStateParticipations) || 0,
          chestNumber: '',
          warnings: perEventCheck.warnings.slice(0, 10),
          extraordinaryOverride: effectiveOverride,
          extraordinaryReason: effectiveOverride === 'none' ? '' : cleanReason,
          photoDataUrl: cleanPhoto && cleanPhoto.length <= 75000 ? cleanPhoto : '',
          status: 'draft',
          updatedAt: serverTimestamp(),
        };
        if (isAdmin && effectiveOverride === 'admin_approved') {
          baseFields.extraordinaryApprovedBy = (
            user?.displayName ? `District Admin (${user.displayName})` : 'District Admin'
          ).slice(0, 120);
        }

        if (index === 0 && editingFirestoreId) {
          if (compositeId === editingFirestoreId) {
            batch.update(doc(db, 'students', compositeId), baseFields);
          } else {
            shouldDeleteOldEditedDoc = true;
            batch.set(doc(db, 'students', compositeId), {
              ...baseFields,
              createdAt: serverTimestamp(),
            });
          }
        } else {
          batch.set(doc(db, 'students', compositeId), {
            ...baseFields,
            createdAt: serverTimestamp(),
          });
        }

        savedDraftItems.push({
          ...draft,
          localId: compositeId,
          firestoreId: compositeId,
          status: 'draft',
          fullName: draft.fullName.trim(),
          schoolName: cleanSchool,
          circleName: cleanCircle,
          subDivisionPosition: pair.position,
          fatherName: draft.fatherName.trim(),
          penId: normalizedPen,
          eventIds: [pair.eventId],
          extraordinaryOverride: effectiveOverride,
          extraordinaryReason: effectiveOverride === 'none' ? '' : cleanReason,
          photoDataUrl: cleanPhoto,
        });
      });

      if (shouldDeleteOldEditedDoc && editingFirestoreId) {
        batch.delete(doc(db, 'students', editingFirestoreId));
      }

      await batch.commit();

      if (editingLocalId) {
        setStudents((prev) => {
          const withoutEdited = prev.filter((s) => s.localId !== editingLocalId);
          const replacedMap = new Map(savedDraftItems.map((item) => [item.localId, item]));
          const merged = withoutEdited.filter((s) => !replacedMap.has(s.localId));
          return [...merged, ...savedDraftItems];
        });
        setEditingLocalId(null);
        showToast({
          variant: 'success',
          title: savedDraftItems.length > 1 ? 'Participant Updated & 2nd Event Added' : 'Draft Participant Updated',
          message: `${draft.fullName.trim()} saved (${savedDraftItems.length} event record${savedDraftItems.length > 1 ? 's' : ''}) in ${activePanchayat.name}.`,
          durationMs: 3200,
        });
      } else {
        setStudents((prev) => {
          const newIds = new Set(savedDraftItems.map((i) => i.localId));
          return [...prev.filter((s) => !newIds.has(s.localId)), ...savedDraftItems];
        });
        showToast({
          variant: 'success',
          title: savedDraftItems.length > 1 ? '2 Event Records Saved to Cloud' : 'Draft Saved to Cloud',
          message: `${draft.fullName.trim()} saved for ${savedDraftItems.length} event(s) with status: draft (${activePanchayat.name}).`,
          durationMs: 3200,
        });
      }
      resetFormFields();
    } catch (err) {
      setStudentFormErrors([
        err instanceof Error ? err.message : 'Unable to save draft participant to database.',
      ]);
      handleFirestoreError(err, OperationType.WRITE, `students/${makeStudentEventDocId(normalizedPen, event1Id)}`);
    } finally {
      setSavingDraftStudent(false);
    }
  };

  const handleDeleteDraftStudent = async (stu: DraftStudent) => {
    if (!hasAdminConsoleAccess && isSubdivisionLocked) {
      showToast({
        variant: 'error',
        title: 'Sub-Division Locked',
        message: 'Cannot remove participants after Final Submit All to DPSC.',
      });
      return;
    }
    setDeletingDraftId(stu.localId);
    try {
      if (stu.firestoreId) {
        await deleteDoc(doc(db, 'students', stu.firestoreId));
      }
      setStudents((prev) => prev.filter((item) => item.localId !== stu.localId));
      if (editingLocalId === stu.localId) {
        setEditingLocalId(null);
        resetFormFields();
      }
      showToast({
        variant: 'info',
        title: 'Draft Removed',
        message: `Removed ${stu.fullName} from drafts.`,
        durationMs: 2500,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `students/${stu.firestoreId || stu.localId}`);
    } finally {
      setDeletingDraftId(null);
    }
  };

  const sendSubmissionPdfEmail = async (
    reg: SchoolRegistration,
    studentList: DraftStudent[],
    overrideRecipient?: string
  ) => {
    const recipient = (overrideRecipient ?? reg.headTeacherEmail ?? '').trim();
    if (!recipient) {
      setEmailDelivery({ status: 'idle', message: '' });
      return;
    }

    setEmailDelivery({
      status: 'sending',
      message: `Generating Participants List PDF & Individual Participant Forms PDF (with Photos) and emailing both in a single email to ${recipient}...`,
    });

    try {
      const normalizedStudents = studentList.map((s) => ({ ...s, chestNumber: '' }));
      const listPdfResult = generateSchoolCandidatesPdf(reg, normalizedStudents, portalConfig, true);
      const individualFormsPdfResult = generateIndividualParticipantFormsPdf(
        reg,
        normalizedStudents,
        portalConfig,
        true
      );

      const dispatchRes = await dispatchSchoolPdfEmail({
        toEmail: recipient,
        schoolName: reg.schoolName,
        panchayatName: reg.panchayatName,
        coordinatorName: reg.coordinatorName,
        refCode: reg.refCode,
        stageTitle: 'Submission Copy (List + Individual Forms)',
        status: reg.status,
        studentCount: reg.studentCount,
        pdfBase64: listPdfResult.base64,
        filename: listPdfResult.filename,
        extraAttachments: [
          {
            pdfBase64: individualFormsPdfResult.base64,
            filename: individualFormsPdfResult.filename,
          },
        ],
        isConvenorSubmission: true,
      });

      if (dispatchRes.sent) {
        setEmailDelivery({
          status: 'sent',
          message: `Single email sent automatically to ${recipient} containing BOTH: (1) Complete List of Participants PDF and (2) Individual Participant Forms PDF with Photos.`,
          mailtoHref: dispatchRes.mailtoHref,
        });
      } else if (!dispatchRes.configured) {
        setEmailDelivery({
          status: 'not_configured',
          message: dispatchRes.message,
          mailtoHref: dispatchRes.mailtoHref,
        });
      } else {
        setEmailDelivery({
          status: 'error',
          message: dispatchRes.message,
          mailtoHref: dispatchRes.mailtoHref,
        });
      }
    } catch (err) {
      setEmailDelivery({
        status: 'error',
        message: err instanceof Error ? err.message : 'Unable to email PDFs automatically. Download both PDFs below.',
      });
    }
  };

  const openFinalConfirmModal = () => {
    setSubmitError(null);
    const defaultEmail = (activePanchayat?.convenorEmail || convenorForm.convenorEmail || '').trim();
    setConfirmRecipientEmail(defaultEmail);
    setShowFinalConfirmModal(true);
  };

  const handleFinalSubmit = async () => {
    const failSubmit = (msg: string, opts?: { closeModal?: boolean; goToStep?: 1 | 2 | 3 }) => {
      setSubmitError(msg);
      if (opts?.closeModal) setShowFinalConfirmModal(false);
      if (opts?.goToStep) setStep(opts.goToStep);
      showToast({
        variant: 'error',
        title: 'Unable to Final Submit',
        message: msg,
        durationMs: 7000,
      });
    };

    const stepErr = validateConvenorStep();
    if (stepErr || !activePanchayat) {
      failSubmit(stepErr || 'Select your Sub-Division first.', { closeModal: true, goToStep: 1 });
      return;
    }
    if (!hasAdminConsoleAccess && isSubdivisionLocked) {
      failSubmit(
        `Submission for ${activePanchayat.name} Sub-Division is already locked. Only District Admin can reopen it if required.`,
        { closeModal: true, goToStep: 1 }
      );
      return;
    }
    if (students.length === 0) {
      failSubmit('Add at least one participant before final submitting to DPSC.', { closeModal: true });
      return;
    }
    if (students.length > 200) {
      failSubmit(
        `Maximum 200 participants are allowed per submission batch (currently ${students.length}).`,
        { closeModal: true }
      );
      return;
    }

    const cleanConfirmEmail = confirmRecipientEmail.trim().toLowerCase().slice(0, 160);
    if (cleanConfirmEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanConfirmEmail)) {
      failSubmit(
        'Enter a valid email ID to receive your Reference Number and PDF copies, or leave the email box empty.'
      );
      return;
    }

    if (duplicatePens.length > 0) {
      failSubmit(
        `Duplicate Banglarshiksha ID / Event found in this list: ${duplicatePens.join(', ')}. Each student can register for at most 2 different events.`,
        { closeModal: true }
      );
      return;
    }

    const batchRuleViolations: string[] = [];
    for (const stu of students) {
      if (!stu.circleName || !isOfficialDpscCircle(stu.circleName)) {
        batchRuleViolations.push(`${stu.fullName || 'Participant'} (${stu.schoolName}): Select an official Circle from the DPSC list.`);
        continue;
      }
      const cleanPen = normalizePenId(stu.penId);
      const check = validateStudentEntry({ ...stu, penId: cleanPen }, portalConfig);
      const isGymOlderBlocked = isGymnasticsOlderInSmallerGroup(stu, portalConfig);
      const cleanReason = (stu.extraordinaryReason || '').trim();
      const dobOverrideValid =
        !isGymOlderBlocked &&
        check.dobViolations.length > 0 &&
        cleanReason.length >= 3 &&
        isAdmin &&
        stu.extraordinaryOverride === 'admin_approved';
      const dobSet = new Set(check.dobViolations);
      const blockingErrors = check.errors.filter((e) => !(dobOverrideValid && dobSet.has(e)));
      if (blockingErrors.length > 0) {
        batchRuleViolations.push(`${stu.fullName || 'Participant'} (${stu.schoolName}): ${blockingErrors[0]}`);
      }
    }
    if (batchRuleViolations.length > 0) {
      failSubmit(
        `Cannot submit — ${batchRuleViolations.length} participant(s) have validation issues. First issue: ${batchRuleViolations[0]}`,
        { closeModal: true }
      );
      return;
    }

    // Enforce max 2 participants per event (1st & 2nd Position) per Group (A, B, C) & Gender for this Sub-Division
    const seenEventSlots = new Map<string, Array<{ name: string; pos: SubDivisionPosition }>>();
    for (const prevStu of existingGpSubmittedStudents) {
      for (const eid of prevStu.eventIds) {
        const key = `${prevStu.groupCode}__${prevStu.gender}__${eid}`;
        const list = seenEventSlots.get(key) ?? [];
        list.push({ name: prevStu.fullName, pos: prevStu.subDivisionPosition || '' });
        seenEventSlots.set(key, list);
      }
    }
    for (const stu of students) {
      for (const eid of stu.eventIds) {
        const slotKey = `${stu.groupCode}__${stu.gender}__${eid}`;
        const holders = seenEventSlots.get(slotKey) ?? [];
        const evName = portalConfig.events.find((e) => e.id === eid)?.name || eid;
        if (holders.length >= 2) {
          failSubmit(
            `Event quota exceeded for ${activePanchayat.name} Sub-Division: ${evName} (Group ${stu.groupCode} · ${stu.gender}) already has 2 qualifiers (${holders.map((h) => h.name).join(' & ')}). Maximum 2 participants (1st & 2nd Position) are permitted per Event per Sub-Division.`,
            { closeModal: true }
          );
          return;
        }
        const samePos = holders.find((h) => h.pos && stu.subDivisionPosition && h.pos === stu.subDivisionPosition);
        if (samePos) {
          failSubmit(
            `Duplicate ${stu.subDivisionPosition} Position for ${evName} (Group ${stu.groupCode} · ${stu.gender}): both ${samePos.name} and ${stu.fullName} are marked as ${stu.subDivisionPosition} Position.`,
            { closeModal: true }
          );
          return;
        }
        holders.push({ name: stu.fullName, pos: stu.subDivisionPosition || '' });
        seenEventSlots.set(slotKey, holders);
      }
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      // Fetch fresh lock state from Firestore before building the atomic batch
      const subAccRef = doc(db, 'subdivision_accounts', activePanchayat.id);
      const lockRef = doc(db, 'panchayatLocks', activePanchayat.id);
      const [freshSubSnap, freshLockSnap] = await Promise.all([getDoc(subAccRef), getDoc(lockRef)]);
      const freshSubAcc = freshSubSnap.exists()
        ? (freshSubSnap.data() as SubdivisionAccountRecord)
        : undefined;
      const freshLock = freshLockSnap.exists()
        ? (freshLockSnap.data() as { closed?: boolean; lastRefCode?: string })
        : undefined;

      if (!hasAdminConsoleAccess && (freshSubAcc?.isLocked || freshLock?.closed)) {
        failSubmit(
          `This Sub-Division roster is already locked${freshSubAcc?.lastRefCode || freshLock?.lastRefCode ? ` (Ref: ${freshSubAcc?.lastRefCode || freshLock?.lastRefCode})` : ''}. Refresh the page or ask District Admin to unlock it.`,
          { closeModal: true, goToStep: 1 }
        );
        return;
      }

      if (!hasAdminConsoleAccess && !freshSubSnap.exists()) {
        failSubmit(
          `No active Sub-Division login account record was found for ${activePanchayat.name}. Please sign in with your official Host Circle User ID or contact District Admin.`,
          { closeModal: false }
        );
        return;
      }

      const refCode = generateRefCode(activePanchayat.code);
      const regId = sanitizeDocId(`reg_${refCode}`);
      const convenorName = (
        activePanchayat.convenorName?.trim() ||
        freshSubAcc?.userId ||
        subdivisionAccount?.userId ||
        (hasAdminConsoleAccess ? `${activePanchayat.name} Admin Desk` : `${activePanchayat.name} Host Circle`)
      ).slice(0, 120);
      const convenorPhone = (activePanchayat.convenorPhone?.trim() || '0000000000').slice(0, 24);
      const convenorEmail = (
        cleanConfirmEmail ||
        activePanchayat.convenorEmail?.trim().toLowerCase() ||
        ''
      ).slice(0, 160);
      const writerUid = user?.uid || 'convenor';
      const adminApproverLabel = user?.displayName
        ? `District Admin (${user.displayName})`.slice(0, 120)
        : user?.email
          ? `District Admin (${user.email})`.slice(0, 120)
          : 'District Admin';

      let boysCount = 0;
      let girlsCount = 0;
      let groupACount = 0;
      let groupBCount = 0;
      let groupCCount = 0;
      let flaggedCount = 0;
      const pendingGymCount = 0;

      const uniqueSchools = new Set<string>();
      const preparedStudents = students.map((stu, idx) => {
        const cleanPen = normalizePenId(stu.penId).slice(0, 14);
        const check = validateStudentEntry({ ...stu, penId: cleanPen }, portalConfig);
        uniqueSchools.add(stu.schoolName.trim().toLowerCase());
        if (stu.gender === 'Boys') boysCount += 1;
        else girlsCount += 1;
        if (stu.groupCode === 'A') groupACount += 1;
        else if (stu.groupCode === 'B') groupBCount += 1;
        else groupCCount += 1;
        if (check.warnings.length > 0) flaggedCount += 1;

        const isGymOlderBlocked = isGymnasticsOlderInSmallerGroup(stu, portalConfig);
        const cleanReason = (stu.extraordinaryReason || '').trim().slice(0, 400);
        let overrideStatus: ExtraordinaryOverrideStatus = 'none';
        if (!isGymOlderBlocked && check.dobViolations.length > 0 && cleanReason.length >= 3) {
          if (isAdmin && stu.extraordinaryOverride === 'admin_approved') {
            overrideStatus = 'admin_approved';
          }
        }

        const primaryEventId = stu.eventIds[0] || '';
        const canonicalId =
          primaryEventId && /^\d{14}$/.test(cleanPen)
            ? makeStudentEventDocId(cleanPen, primaryEventId)
            : stu.firestoreId || sanitizeDocId(`stu_${refCode}_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`);
        const existingDocId = stu.firestoreId || '';
        return {
          studentId: canonicalId,
          existingDocId,
          hasExistingDraftDoc: Boolean(existingDocId && existingDocId === canonicalId),
          draft: {
            ...stu,
            localId: canonicalId,
            firestoreId: canonicalId,
            status: 'submitted' as const,
            penId: cleanPen,
            extraordinaryOverride: overrideStatus,
            extraordinaryReason: overrideStatus === 'none' ? '' : cleanReason,
          },
          warnings: check.warnings.slice(0, 10),
        };
      });

      const uniqueSchoolCount = uniqueSchools.size;
      const teamSummaryLabel =
        uniqueSchoolCount === 1
          ? students[0].schoolName.trim().slice(0, 160)
          : `${activePanchayat.name} Sub-Division Team (${uniqueSchoolCount} Schools)`.slice(0, 160);

      const initialStatusHistory = [
        createStatusMovement(
          'submitted',
          'Final Submitted All to DPSC (Sub-Division Locked)',
          `${activePanchayat.name} Sub-Division Co-Ordinator`,
          `${students.length} ${students.length === 1 ? 'participant' : 'participants'} (${subdivisionSlotStats.filledSlots}/64 slots filled) across ${uniqueSchoolCount} ${uniqueSchoolCount === 1 ? 'school' : 'schools'} finalized and locked to DPSC.${
            pendingGymCount > 0 ? ` Includes ${pendingGymCount} Gymnastics DOB/Group exception(s) awaiting District Admin approval.` : ''
          }`
        ),
      ];

      const batch = writeBatch(db);
      const regRef = doc(db, 'registrations', regId);
      const regPayload = {
        refCode,
        panchayatId: activePanchayat.id,
        panchayatName: activePanchayat.name,
        coordinatorUid: writerUid,
        coordinatorEmail: convenorEmail,
        coordinatorName: convenorName,
        schoolName: teamSummaryLabel,
        udiseCode: (activePanchayat.code || activePanchayat.id).slice(0, 20),
        circleName: portalConfig.circleName.slice(0, 140),
        headTeacherName: convenorName,
        headTeacherPhone: convenorPhone,
        headTeacherEmail: convenorEmail,
        status: 'submitted' as const,
        adminRemarks: '',
        studentCount: students.length,
        boysCount,
        girlsCount,
        groupACount,
        groupBCount,
        groupCCount,
        flaggedCount,
        chestNumbersAssigned: false,
        statusHistory: initialStatusHistory,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(regRef, regPayload);

      const lockedByLabel = `${convenorName || 'Co-Ordinator'} (${activePanchayat.name})`.slice(0, 120);

      // Lock Sub-Division in subdivision_accounts using update when the document already exists
      // so userId/uid/active/createdBy/createdAt auth metadata is strictly preserved untouched.
      if (freshSubSnap.exists()) {
        batch.update(subAccRef, {
          isLocked: true,
          filledSlots: subdivisionSlotStats.filledSlots,
          totalSlots: subdivisionSlotStats.totalSlots,
          submittedCount: preparedStudents.length,
          lastRefCode: refCode,
          lastRegistrationId: regId,
          lockedBy: lockedByLabel,
          submittedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(subAccRef, {
          subdivisionId: activePanchayat.id,
          subdivisionName: activePanchayat.name,
          isLocked: true,
          filledSlots: subdivisionSlotStats.filledSlots,
          totalSlots: subdivisionSlotStats.totalSlots,
          submittedCount: preparedStudents.length,
          lastRefCode: refCode,
          lastRegistrationId: regId,
          lockedBy: lockedByLabel,
          submittedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(lockRef, {
        panchayatId: activePanchayat.id,
        panchayatName: activePanchayat.name,
        closed: true,
        lastRefCode: refCode,
        lastRegistrationId: regId,
        closedBy: lockedByLabel,
        updatedAt: serverTimestamp(),
      });

      const trackingStudents = preparedStudents.map(({ studentId, existingDocId, hasExistingDraftDoc, draft: s, warnings }) => {
        const cleanSchool = s.schoolName.trim().slice(0, 160);
        const cleanCircle = (s.circleName || '').trim().slice(0, 100);
        const cleanPosition: SubDivisionPosition = s.subDivisionPosition === '1st' || s.subDivisionPosition === '2nd' ? s.subDivisionPosition : '';
        const cleanPhoto = (s.photoDataUrl || '').trim();
        const studentUpdateFields: Record<string, unknown> = {
          registrationId: regId,
          refCode,
          panchayatId: activePanchayat.id,
          panchayatName: activePanchayat.name,
          schoolName: cleanSchool,
          circleName: cleanCircle,
          subDivisionPosition: cleanPosition,
          coordinatorUid: writerUid,
          fullName: s.fullName.trim().slice(0, 120),
          className: s.className.trim().slice(0, 30),
          fatherName: s.fatherName.trim().slice(0, 120),
          penId: s.penId,
          dob: s.dob,
          gender: s.gender,
          groupCode: s.groupCode,
          eventIds: s.eventIds.slice(0, 6),
          previousStateParticipations: Number(s.previousStateParticipations) || 0,
          chestNumber: '',
          warnings,
          extraordinaryOverride: s.extraordinaryOverride || 'none',
          extraordinaryReason: s.extraordinaryReason || '',
          photoDataUrl: cleanPhoto && cleanPhoto.length <= 75000 ? cleanPhoto : '',
          status: 'submitted',
          updatedAt: serverTimestamp(),
        };
        if (isAdmin && s.extraordinaryOverride === 'admin_approved') {
          studentUpdateFields.extraordinaryApprovedBy = adminApproverLabel;
        }
        if (hasExistingDraftDoc) {
          batch.update(doc(db, 'students', studentId), studentUpdateFields);
        } else {
          if (existingDocId && existingDocId !== studentId) {
            batch.delete(doc(db, 'students', existingDocId));
          }
          batch.set(doc(db, 'students', studentId), {
            ...studentUpdateFields,
            createdAt: serverTimestamp(),
          });
        }

        return {
          id: studentId,
          fullName: s.fullName.trim().slice(0, 120),
          schoolName: cleanSchool,
          circleName: cleanCircle,
          subDivisionPosition: cleanPosition,
          className: s.className.trim().slice(0, 30),
          fatherName: s.fatherName.trim().slice(0, 120),
          penId: s.penId,
          dob: s.dob,
          gender: s.gender,
          groupCode: s.groupCode,
          eventIds: s.eventIds.slice(0, 6),
          chestNumber: '',
          warningsCount: warnings.length,
          extraordinaryOverride: s.extraordinaryOverride || 'none',
          extraordinaryReason: s.extraordinaryReason || '',
        };
      });

      batch.set(doc(db, 'tracking', refCode), {
        refCode,
        registrationId: regId,
        panchayatId: activePanchayat.id,
        panchayatName: activePanchayat.name,
        schoolName: teamSummaryLabel,
        udiseCode: (activePanchayat.code || activePanchayat.id).slice(0, 20),
        headTeacherName: convenorName,
        coordinatorName: convenorName,
        status: 'submitted',
        adminRemarks: '',
        studentCount: students.length,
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

      const resolvedOfficialActor = resolveActivityActor({ user, isSiOfficial, isAdmin });
      const submissionActor = resolvedOfficialActor ?? {
        actorRole: 'coordinator' as const,
        actorName: `${convenorName} (${activePanchayat.name} Co-Ordinator)`.slice(0, 120),
        actorId: 'convenor',
      };
      const activityLogId = buildActivityLogDocId('sub');
      batch.set(
        doc(db, 'activityLogs', activityLogId),
        buildActivityLogPayload({
          actor: submissionActor,
          actionType: 'submission',
          title: `Final Submit All to DPSC (${students.length} Participants · ${subdivisionSlotStats.filledSlots}/64 Slots)`,
          details: `${teamSummaryLabel} — batch-updated ${students.length} participants to status: submitted (Boys: ${boysCount}, Girls: ${girlsCount}; Grp A: ${groupACount}, B: ${groupBCount}, C: ${groupCCount}) across ${uniqueSchoolCount} schools. Sub-Division locked (isLocked: true).`,
          panchayatName: activePanchayat.name,
          refCode,
          registrationId: regId,
          undoSnapshot: {
            kind: 'submission_batch',
            registrationId: regId,
            refCode,
            panchayatId: activePanchayat.id,
            panchayatName: activePanchayat.name,
            studentIds: preparedStudents.map((p) => p.studentId),
            previousLock: activePanchayatLock
              ? {
                  panchayatId: activePanchayatLock.panchayatId,
                  panchayatName: activePanchayatLock.panchayatName,
                  closed: activePanchayatLock.closed,
                  lastRefCode: activePanchayatLock.lastRefCode || '',
                  lastRegistrationId: activePanchayatLock.lastRegistrationId || '',
                  closedBy: activePanchayatLock.closedBy || '',
                }
              : null,
          },
        })
      );

      await batch.commit();
      saveRecentRef(refCode, teamSummaryLabel, activePanchayat.name);

      const createdReg: SchoolRegistration = { id: regId, ...regPayload };
      const submittedStudentsCopy = preparedStudents.map((p) => p.draft);

      setShowFinalConfirmModal(false);
      setAdminBypassLockedRoster(false);
      setLockedRosterData({
        reg: createdReg,
        students: submittedStudentsCopy,
        filledSlots: subdivisionSlotStats.filledSlots,
        lockedBy: lockedByLabel,
      });
      setSubmittedSlip({
        reg: createdReg,
        students: submittedStudentsCopy,
        filledSlots: subdivisionSlotStats.filledSlots,
      });
      setStudents([]);
      resetFormFields();
      setEditingLocalId(null);
      setStep(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });

      showToast({
        variant: 'success',
        title: `Final Submit Complete — Ref: ${refCode}`,
        message: `All ${submittedStudentsCopy.length} entries for ${activePanchayat.name} Sub-Division are locked and submitted${convenorEmail ? `. Sending Reference Number & PDFs to ${convenorEmail}.` : '.'}`,
        durationMs: 7500,
      });

      // Automatically generate & email both PDFs + Reference Number to the recipient email ID
      void sendSubmissionPdfEmail(createdReg, submittedStudentsCopy, convenorEmail);
    } catch (err) {
      const errCode =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const rawMessage = err instanceof Error ? err.message : String(err);
      console.error(
        'Final Submit Firestore Error:',
        JSON.stringify({
          error: rawMessage,
          code: errCode,
          operationType: OperationType.WRITE,
          path: 'registrations',
          subdivisionId: activePanchayat?.id,
          userId: auth.currentUser?.uid,
          email: auth.currentUser?.email,
        })
      );

      let friendlyMessage = rawMessage || 'Unable to finalize & lock Sub-Division list.';
      if (errCode === 'permission-denied' || /permission/i.test(rawMessage)) {
        friendlyMessage =
          'Submission was blocked by security rules (Permission Denied). Ensure you are signed in with the active Sub-Division login for this Sub-Division and that the roster is unlocked, or ask District Admin to check account status.';
      } else if (errCode === 'unavailable' || /offline|network/i.test(rawMessage)) {
        friendlyMessage =
          'Network connection lost while submitting to DPSC. Please check your internet connection and click Confirm Final Submit again.';
      }
      failSubmit(friendlyMessage);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubdivisionLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubdivLoginError(null);
    setSubdivLoginSubmitting(true);
    try {
      const res = await signInAsSubdivision(subdivLoginUserId, subdivLoginPassword);
      if (!res.ok) {
        setSubdivLoginError(res.message || 'Unable to sign in. Check User ID and Password.');
      } else if (res.account) {
        setSubdivLoginPassword('');
        selectPanchayatAndAutoFill(res.account.subdivisionId, false);
        setStep(2);
      }
    } finally {
      setSubdivLoginSubmitting(false);
    }
  };

  // Loading auth/role state before showing login screen
  if (!authReady || roleLoading) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="bg-white border border-line rounded-xl p-8 text-center space-y-3">
          <Loader2 className="size-7 animate-spin text-saffron mx-auto" />
          <p className="text-sm font-semibold text-ochre-deep">Checking Sub-Division session...</p>
        </div>
      </div>
    );
  }

  // Require Sub-Division Login (User ID & Password only) or Admin Login
  if (!hasAdminConsoleAccess && !isActiveSubdivisionUser) {
    return (
      <div className="mx-auto max-w-lg px-4 sm:px-6 py-12">
        <div className="bg-white border border-line rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5 border-b border-line pb-5">
            <p className="text-xs font-bold uppercase tracking-wider text-saffron">
              {portalConfig.circleName} · 4 Sub-Divisions Entry
            </p>
            <h1 className="font-display text-2xl font-extrabold text-ochre-deep flex items-center gap-2">
              <KeyRound className="size-6 text-saffron shrink-0" />
              Sub-Division Host Circle Login
            </h1>
            <p className="text-xs sm:text-sm text-ink-muted">
              Sign in using the <strong>User ID</strong> and <strong>Password</strong> issued by the DPSC District Admin for your Sub-Division (no email address required).
            </p>
          </div>

          {user && !isActiveSubdivisionUser && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-center justify-between gap-3">
              <span>
                Signed in as another account (<span className="font-mono">{user.email || user.uid}</span>). Enter Sub-Division credentials below to switch.
              </span>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="px-2.5 py-1 rounded bg-white border border-amber-300 font-semibold text-amber-900 hover:bg-amber-100 shrink-0 cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          )}

          {subdivLoginError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-800 flex items-start gap-2">
              <AlertTriangle className="size-4 text-red-700 shrink-0 mt-0.5" />
              <span>{subdivLoginError}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubdivisionLoginSubmit(e)} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-ochre-deep mb-1.5">
                Sub-Division User ID *
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={subdivLoginUserId}
                onChange={(e) => setSubdivLoginUserId(e.target.value)}
                placeholder="e.g. barasat, barrackpore, basirhat, bongaon"
                maxLength={32}
                className="w-full px-3.5 py-2.5 rounded-lg border border-line bg-white text-sm font-mono focus:outline-none focus:border-saffron"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-ochre-deep mb-1.5">
                Password *
              </label>
              <div className="relative">
                <input
                  type={showSubdivPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={subdivLoginPassword}
                  onChange={(e) => setSubdivLoginPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-lg border border-line bg-white text-sm font-mono focus:outline-none focus:border-saffron"
                />
                <button
                  type="button"
                  onClick={() => setShowSubdivPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                  aria-label="Toggle password visibility"
                >
                  {showSubdivPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={subdivLoginSubmitting}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-saffron text-white text-sm font-bold hover:bg-saffron-hover disabled:opacity-50 cursor-pointer"
            >
              {subdivLoginSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Signing In...
                </>
              ) : (
                <>
                  <LogIn className="size-4" />
                  Sign In to Sub-Division Entry Dashboard
                </>
              )}
            </button>
          </form>

          <div className="pt-4 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span>Need a Sub-Division User ID? Contact DPSC District Admin.</span>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="font-semibold text-ochre-deep hover:underline cursor-pointer"
            >
              District Admin Login →
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Registration Closed notice for non-admin/DPSC users (unless Sub-Division roster is already locked so they can still print their submitted roster)
  if (!portalConfig.registrationOpen && !hasAdminConsoleAccess && !isSubdivisionLocked) {
    return (
      <div className="mx-auto max-w-3xl px-4 sm:px-6 py-12">
        <div className="bg-white border border-line rounded-xl p-8 space-y-4">
          <h1 className="font-display text-2xl font-bold text-ochre-deep">Participant Entry Currently Closed</h1>
          <p className="text-sm text-ink-muted">
            Online participant submission for {portalConfig.circleName} ({portalConfig.seasonLabel}) is currently closed by the District Sports Committee. You can still view submitted teams and download admit slips on the Track Status page.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('track')}
            className="px-4 py-2 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover cursor-pointer"
          >
            Go to Track Status
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 py-10 space-y-8">
      {/* Page Header */}
      <div className="pb-6 border-b border-line flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-saffron">
            {portalConfig.circleName} · 4 Official Sub-Divisions · 57 Official Circles · Entered by Host Circle
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep">
            {isActiveSubdivisionUser && subdivisionAccount && !hasAdminConsoleAccess
              ? `${subdivisionAccount.subdivisionName} Sub-Division — Batch Entry Dashboard`
              : 'Sub-Division Host Circle — District Participant Entry'}
          </h1>
          <p className="text-sm text-ink-muted">
            সংশ্লিষ্ট মহকুমার হোস্ট সার্কেল (Host Circle) কর্তৃক তথ্য পূরণ — প্রতিটি ইভেন্টে ১ম ও ২য় স্থানাধিকারী (৩২ ইভেন্ট × ২ = ৬৪ জন) প্রতিযোগীর তথ্য ও ছবি জমা দিন
          </p>
        </div>

        {isActiveSubdivisionUser && subdivisionAccount && !hasAdminConsoleAccess && (
          <div className="flex flex-wrap items-center gap-2.5 bg-saffron-soft border border-saffron/35 rounded-xl px-4 py-2.5 shrink-0">
            <div className="text-xs">
              <p className="font-bold text-ochre-deep">
                {subdivisionAccount.subdivisionName} Sub-Division
              </p>
              <p className="font-mono text-[11px] text-ink-muted">
                User ID: <strong className="text-ink">{subdivisionAccount.userId || subdivisionAccount.subdivisionId}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedPanchayatId('');
                setStudents([]);
                setLockedRosterData(null);
                setSubmittedSlip(null);
                void signOutUser();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-line text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
            >
              <LogOut className="size-3.5" />
              Sign Out
            </button>
          </div>
        )}
      </div>

      {/* Read-Only + Printable Roster View (Immediate Post-Submit OR Revisiting Locked Sub-Division) */}
      {(() => {
        const activeRoster =
          submittedSlip ??
          (selectedPanchayatId && isSubdivisionLocked && !adminBypassLockedRoster ? lockedRosterData : null);
        const showLockedLoading =
          !submittedSlip &&
          Boolean(selectedPanchayatId) &&
          isSubdivisionLocked &&
          !adminBypassLockedRoster &&
          loadingSubdivDrafts &&
          !lockedRosterData;

        if (showLockedLoading) {
          return (
            <div className="bg-white border border-line rounded-xl p-10 text-center space-y-2">
              <Loader2 className="size-7 animate-spin text-saffron mx-auto" />
              <p className="text-sm font-semibold text-ochre-deep">
                Loading Read-Only Printable Roster for {activePanchayat?.name || 'Sub-Division'}...
              </p>
            </div>
          );
        }

        if (!activeRoster) return null;

        const filledCount =
          activeRoster.filledSlots ??
          OFFICIAL_32_EVENT_SLOTS.reduce((acc, slot) => {
            const cnt = activeRoster.students.filter(
              (stu) =>
                stu.groupCode === slot.groupCode &&
                stu.gender === slot.gender &&
                stu.eventIds.includes(slot.eventId)
            ).length;
            return acc + Math.min(2, cnt);
          }, 0);

        return (
          <div className="bg-white border border-line rounded-xl p-6 sm:p-8 space-y-6 print-card">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="size-7 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-emerald-900 text-[11px] font-bold uppercase tracking-wide">
                      <Lock className="size-3" />
                      Locked &amp; Submitted to DPSC
                    </span>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded bg-saffron-soft border border-saffron/30 text-ochre-deep font-mono text-[11px] font-bold">
                      {filledCount} / 64 Slots Filled
                    </span>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded bg-surface border border-line text-ink-muted font-mono text-[11px] font-semibold">
                      status: submitted
                    </span>
                  </div>
                  <h2 className="font-display text-2xl font-bold text-ochre-deep">
                    {activeRoster.reg.panchayatName} Sub-Division — Official Read-Only Roster
                  </h2>
                  <p className="text-sm text-ink-muted">
                    {activeRoster.reg.schoolName} · Reference Number:{' '}
                    <span className="font-mono font-bold text-saffron text-base">{activeRoster.reg.refCode}</span>
                  </p>
                </div>
              </div>

              <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark cursor-pointer"
                >
                  <Printer className="size-3.5" />
                  Print Roster
                </button>
                {hasAdminConsoleAccess && (
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedSlip(null);
                      setLockedRosterData(null);
                      setSelectedPanchayatId('');
                      setAdminBypassLockedRoster(false);
                      setEmailDelivery({ status: 'idle', message: '' });
                      setStep(1);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
                  >
                    ← Switch Sub-Division
                  </button>
                )}
              </div>
            </div>

            <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-950">
              <div className="flex items-start gap-2.5">
                <Lock className="size-4 text-amber-700 shrink-0 mt-0.5" />
                <p>
                  <strong>Read-Only View Active ({activeRoster.reg.panchayatName} Sub-Division Locked):</strong> All{' '}
                  <strong>{activeRoster.students.length}</strong> entries are marked as <code className="font-mono font-bold">submitted</code> and feed DPSC Chest Numbers, Tabulation, and Official Results. Only the <strong>District Admin</strong> can reopen this Sub-Division.
                </p>
              </div>
              {hasAdminConsoleAccess && !submittedSlip && (
                <button
                  type="button"
                  onClick={() => {
                    setAdminBypassLockedRoster(true);
                    setStep(2);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-800 text-white text-xs font-bold hover:bg-amber-900 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Admin: Bypass Lock / Add Entry
                </button>
              )}
            </div>

            {/* Automatic PDF Email Delivery Status Banner */}
            {submittedSlip && emailDelivery.status !== 'idle' && (
              <div
                className={`no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
                  emailDelivery.status === 'sent'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : emailDelivery.status === 'sending'
                      ? 'bg-surface border-saffron/30 text-ochre-deep'
                      : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  {emailDelivery.status === 'sending' ? (
                    <Loader2 className="size-4 animate-spin text-saffron shrink-0 mt-0.5" />
                  ) : emailDelivery.status === 'sent' ? (
                    <CheckCircle2 className="size-4 text-emerald-700 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="size-4 text-amber-700 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5">
                    <p className="font-semibold">
                      {emailDelivery.status === 'sending'
                        ? 'Sending Single Email with Participants List + Individual Forms (With Photos)...'
                        : emailDelivery.status === 'sent'
                          ? 'Participants List & Individual Forms PDFs Sent in One Email'
                          : 'Automatic PDF Bundle Email Pending Server SMTP Setup'}
                    </p>
                    <p className="text-xs opacity-90">{emailDelivery.message}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {emailDelivery.status !== 'sending' && emailDelivery.mailtoHref && (
                    <a
                      href={emailDelivery.mailtoHref}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-current/25 bg-white/90 text-xs font-semibold hover:bg-white cursor-pointer shrink-0"
                    >
                      <Mail className="size-3.5" />
                      Open Email Draft
                    </a>
                  )}
                  {emailDelivery.status !== 'sending' && activeRoster.reg.headTeacherEmail && (
                    <button
                      type="button"
                      onClick={() => void sendSubmissionPdfEmail(activeRoster.reg, activeRoster.students)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-current/20 bg-white/80 text-xs font-semibold hover:bg-white cursor-pointer shrink-0"
                    >
                      <RefreshCw className="size-3.5" />
                      {emailDelivery.status === 'sent' ? 'Resend Both PDFs' : 'Retry Email'}
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-line text-sm">
              <div>
                <p className="text-xs text-ink-muted">Participating Sub-Division</p>
                <p className="font-semibold text-ink">{activeRoster.reg.panchayatName}</p>
              </div>
              <div>
                <p className="text-xs text-ink-muted">Sub-Division Co-Ordinator</p>
                <p className="font-semibold text-ink">{activeRoster.reg.coordinatorName || 'Assigned Co-Ordinator'}</p>
                {activeRoster.reg.headTeacherPhone && activeRoster.reg.headTeacherPhone !== '0000000000' && (
                  <p className="text-xs font-mono text-ink-muted">{activeRoster.reg.headTeacherPhone}</p>
                )}
              </div>
              <div>
                <p className="text-xs text-ink-muted">Participants &amp; Slots</p>
                <p className="font-mono font-bold text-ochre-deep tabular-nums">
                  {activeRoster.reg.studentCount} Qualifiers (B: {activeRoster.reg.boysCount} / G: {activeRoster.reg.girlsCount})
                </p>
                <p className="text-[11px] font-mono text-saffron font-bold">{filledCount} / 64 Event Slots</p>
              </div>
              <div>
                <p className="text-xs text-ink-muted">Submission &amp; Lock Status</p>
                <p className="font-semibold text-emerald-700">
                  {statusLabel(activeRoster.reg.status)} · Locked
                </p>
                <p className="text-[11px] text-ink-muted">Read-Only Verified Roster</p>
              </div>
            </div>

            <div className="overflow-x-auto border border-line rounded-lg">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3">Participant</th>
                    <th className="py-2.5 px-3">School &amp; Circle</th>
                    <th className="py-2.5 px-3">Sub-Div Rank</th>
                    <th className="py-2.5 px-3">Class &amp; BSP ID</th>
                    <th className="py-2.5 px-3">Group / DOB</th>
                    <th className="py-2.5 px-3">Events</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {activeRoster.students.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 px-4 text-center text-xs text-ink-muted">
                        This Sub-Division is locked. Track status using Ref Code{' '}
                        <span className="font-mono font-bold text-ochre-deep">{activeRoster.reg.refCode}</span>.
                      </td>
                    </tr>
                  ) : (
                    activeRoster.students.map((s, idx) => (
                      <tr key={s.localId}>
                        <td className="py-2.5 px-3 font-mono text-xs text-ink-muted">{idx + 1}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2.5">
                            {s.photoDataUrl ? (
                              <img
                                src={s.photoDataUrl}
                                alt={s.fullName}
                                loading="lazy"
                                decoding="async"
                                className="size-9 rounded-lg object-cover border border-line shrink-0 bg-surface"
                              />
                            ) : null}
                            <div>
                              <span className="font-semibold text-ink">{s.fullName}</span>
                              {s.fatherName && <span className="block text-xs text-ink-muted">S/D of {s.fatherName}</span>}
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-medium text-ochre-deep block">{s.schoolName}</span>
                          {s.circleName && <span className="text-[11px] text-ink-muted">{s.circleName} Circle</span>}
                        </td>
                        <td className="py-2.5 px-3">
                          {s.subDivisionPosition ? (
                            <span className="inline-flex px-2 py-0.5 rounded bg-saffron-soft border border-saffron/30 text-ochre-deep font-mono text-xs font-bold">
                              {s.subDivisionPosition}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          {s.className}
                          <span className="block font-mono text-ink-muted">{s.penId}</span>
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          Group {s.groupCode} · {s.gender}
                          <span className="block font-mono text-ink-muted">{formatDobSlash(s.dob)}</span>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-ink-muted">
                          {s.eventIds.map((id) => portalConfig.events.find((e) => e.id === id)?.name || id).join(', ')}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono text-[11px] font-bold">
                            submitted
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center gap-3 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-ochre-deep text-white text-sm font-semibold hover:bg-ochre-dark cursor-pointer"
              >
                <Printer className="size-4" />
                Print Official Roster
              </button>
              <button
                type="button"
                disabled={activeRoster.students.length === 0}
                onClick={() =>
                  generateSchoolCandidatesPdf(
                    activeRoster.reg,
                    activeRoster.students.map((s) => ({ ...s, chestNumber: '' })),
                    portalConfig
                  )
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover disabled:opacity-45 cursor-pointer"
              >
                <Download className="size-4" />
                Download Complete Participants List PDF
              </button>
              <button
                type="button"
                disabled={activeRoster.students.length === 0}
                onClick={() =>
                  generateIndividualParticipantFormsPdf(
                    activeRoster.reg,
                    activeRoster.students.map((s) => ({ ...s, chestNumber: '' })),
                    portalConfig
                  )
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-45 cursor-pointer"
              >
                <FileText className="size-4" />
                Download Individual Forms PDF (With Photos)
              </button>
              {activeRoster.reg.headTeacherEmail && activeRoster.students.length > 0 && (
                <a
                  href={
                    emailDelivery.mailtoHref ||
                    (() => {
                      const draftMail = buildSchoolEmailDraft({
                        toEmail: activeRoster.reg.headTeacherEmail,
                        schoolName: activeRoster.reg.schoolName,
                        panchayatName: activeRoster.reg.panchayatName,
                        coordinatorName: activeRoster.reg.coordinatorName,
                        refCode: activeRoster.reg.refCode,
                        stageTitle: 'Submission Copy',
                        status: activeRoster.reg.status,
                        studentCount: activeRoster.reg.studentCount,
                        extraAttachments: [{ pdfBase64: 'placeholder', filename: 'Individual-Forms.pdf' }],
                        isConvenorSubmission: true,
                      });
                      return buildMailtoHref(activeRoster.reg.headTeacherEmail, draftMail.subject, draftMail.textBody);
                    })()
                  }
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-line bg-white text-ink text-sm font-semibold hover:bg-surface"
                >
                  <Mail className="size-4" />
                  Open Email Draft
                </a>
              )}
              <button
                type="button"
                onClick={() => onNavigate('track', activeRoster.reg.refCode)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-line bg-surface text-ochre-deep text-sm font-semibold hover:bg-surface-strong cursor-pointer"
              >
                Track Live Status
              </button>
              {hasAdminConsoleAccess && (
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedSlip(null);
                    setLockedRosterData(null);
                    setSelectedPanchayatId('');
                    setAdminBypassLockedRoster(false);
                    setEmailDelivery({ status: 'idle', message: '' });
                    setStep(1);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-line bg-white text-ink text-sm font-semibold hover:bg-surface cursor-pointer"
                >
                  <Plus className="size-4" />
                  Back to Sub-Divisions
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {!submittedSlip && !(selectedPanchayatId && isSubdivisionLocked && !adminBypassLockedRoster && (lockedRosterData || loadingSubdivDrafts)) && (
        <>
          {/* Step Indicator */}
          <div className={`grid gap-2 sm:gap-4 ${hasAdminConsoleAccess ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {[
              ...(hasAdminConsoleAccess
                ? [{ num: 1 as const, title: '01. Select Sub-Division' }]
                : []),
              {
                num: 2 as const,
                title: `${hasAdminConsoleAccess ? '02.' : '01.'} Fill 1st & 2nd Qualifiers (${students.length})`,
              },
              {
                num: 3 as const,
                title: `${hasAdminConsoleAccess ? '03.' : '02.'} Preview & Final Submit`,
              },
            ].map((item) => (
              <button
                key={item.num}
                type="button"
                onClick={() => {
                  if (item.num === 1 && hasAdminConsoleAccess) setStep(1);
                  if (item.num === 2 && !validateConvenorStep()) setStep(2);
                  if (item.num === 3 && !validateConvenorStep() && students.length > 0) setStep(3);
                }}
                className={`px-3 py-2.5 rounded-lg border text-left text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  step === item.num
                    ? 'bg-ochre-deep text-white border-ochre-deep'
                    : 'bg-white text-ink-muted border-line hover:text-ink'
                }`}
              >
                {item.title}
              </button>
            ))}
          </div>

          {/* STEP 1: Select Sub-Division & Verify District Admin-Assigned Sub-Division Co-Ordinator */}
          {step === 1 && (
            <div className="space-y-6">
              <div className="bg-white border border-line rounded-xl p-6 sm:p-8 space-y-6">
                <div>
                  <h2 className="font-display text-xl font-bold text-ochre-deep">
                    01. Select Your Sub-Division (4 Official Sub-Divisions of North 24 Parganas)
                  </h2>
                  <p className="text-xs text-ink-muted mt-0.5">
                    উত্তর ২৪ পরগনার ৪টি মহকুমার (Barasat, Barrackpore, Basirhat, Bongaon) মধ্যে আপনার মহকুমা নির্বাচন করুন — সংশ্লিষ্ট মহকুমার হোস্ট সার্কেল (Host Circle) কর্তৃক প্রতিযোগীদের তথ্য পূরণ করা হবে
                  </p>
                </div>

                {convenorError && (
                  <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                    {convenorError}
                  </div>
                )}

                {/* 4 Sub-Divisions Selection Grid */}
                <div className="space-y-3">
                  <FieldLabel
                    en={`Select Sub-Division (${portalConfig.panchayats.length} Official Sub-Divisions)`}
                    bn="আপনার মহকুমা নির্বাচন করুন (হোস্ট সার্কেল এন্ট্রি)"
                    required
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {portalConfig.panchayats.map((p) => {
                      const selected = selectedPanchayatId === p.id;
                      const acc = subdivisionAccounts[p.id];
                      const gpClosed = Boolean(acc?.isLocked || panchayatLocks[p.id]?.closed);
                      const circleCount = getCirclesForSubDivision(p.name).length;
                      const hasCoord = Boolean(p.convenorName?.trim());
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => selectPanchayatAndAutoFill(p.id, !gpClosed)}
                          className={`p-4 rounded-xl border text-left transition-colors cursor-pointer space-y-2 flex flex-col justify-between ${
                            gpClosed
                              ? selected
                                ? 'bg-emerald-50 border-emerald-400 ring-1 ring-emerald-400 text-emerald-950'
                                : 'bg-emerald-50/40 border-emerald-200 hover:border-emerald-300 text-ink'
                              : selected
                                ? 'bg-saffron-soft border-saffron ring-1 ring-saffron text-ochre-deep'
                                : 'bg-surface/40 border-line hover:border-saffron/60 text-ink'
                          }`}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-mono text-saffron font-bold">
                                {p.code} · {circleCount} Circles
                              </span>
                              {gpClosed ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-emerald-800 bg-emerald-100 border border-emerald-300 px-1.5 py-0.5 rounded shrink-0">
                                  <Lock className="size-2.5" />
                                  Locked · View Roster
                                </span>
                              ) : selected ? (
                                <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-700 shrink-0">
                                  Selected
                                </span>
                              ) : null}
                            </div>
                            <div>
                              <span className="block font-display font-bold text-base leading-tight">{p.name}</span>
                              {p.nameBn && <span className="block text-xs text-ink-muted">{p.nameBn}</span>}
                            </div>
                          </div>

                          <div className="pt-2 border-t border-line/70 text-[11px] space-y-0.5">
                            <span className="block text-[10px] uppercase font-semibold text-ink-muted">
                              Sub-Div Co-Ordinator
                            </span>
                            {hasCoord ? (
                              <>
                                <span className="block font-bold text-ink truncate">{p.convenorName}</span>
                                {p.convenorPhone && (
                                  <span className="block font-mono text-ink-muted">{p.convenorPhone}</span>
                                )}
                              </>
                            ) : (
                              <span className="block text-amber-800 font-semibold">Pending Admin Assignment</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Per-Sub-Division Submission Closed Banner */}
                {activePanchayat && activePanchayatLock?.closed && (
                  <div
                    className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isActivePanchayatClosedForConvenor
                        ? 'bg-red-50 border-red-300 text-red-950'
                        : 'bg-amber-50 border-amber-300 text-amber-950'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <Lock className={`size-5 shrink-0 mt-0.5 ${isActivePanchayatClosedForConvenor ? 'text-red-700' : 'text-amber-700'}`} />
                      <div className="space-y-1 text-xs sm:text-sm">
                        <p className="font-bold">
                          {activePanchayat.name} Sub-Division Submission is Closed
                        </p>
                        <p className="text-xs leading-relaxed">
                          {isActivePanchayatClosedForConvenor ? (
                            <>
                              The participants list for <strong>{activePanchayat.name} Sub-Division</strong> has already been submitted
                              {activePanchayatLock.lastRefCode ? (
                                <>
                                  {' '}
                                  (Ref: <span className="font-mono font-bold">{activePanchayatLock.lastRefCode}</span>)
                                </>
                              ) : null}
                              . Further submission for this Sub-Division is locked. Only the <strong>District Admin</strong> can reopen it if required.
                            </>
                          ) : (
                            <>
                              Public Co-Ordinator submission for <strong>{activePanchayat.name} Sub-Division</strong> is currently closed
                              {activePanchayatLock.lastRefCode ? ` (Last Ref: ${activePanchayatLock.lastRefCode})` : ''}. As a District Admin / DPSC Official, you may still submit here or reopen this Sub-Division from the Admin Console.
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                    {activePanchayatLock.lastRefCode && (
                      <button
                        type="button"
                        onClick={() => onNavigate('track', activePanchayatLock.lastRefCode)}
                        className="px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Track {activePanchayatLock.lastRefCode}
                      </button>
                    )}
                  </div>
                )}

                {/* Strictly Read-Only Sub-Division Co-Ordinator Section (Managed Exclusively by District Admin) */}
                {activePanchayat && (
                  <div className="pt-4 border-t border-line space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-wide text-ochre-deep">
                        Official Sub-Division Co-Ordinator Details ({activePanchayat.name} Sub-Division)
                      </p>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ochre-deep bg-saffron-soft border border-saffron/30 px-2.5 py-1 rounded-md">
                        <Lock className="size-3 text-saffron" />
                        Strictly Read-Only · Set by District Admin Only
                      </span>
                    </div>

                    {isCoordinatorAssignedByAdmin ? (
                      <div className="space-y-3">
                        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-2.5">
                            <ShieldCheck className="size-5 text-emerald-700 shrink-0 mt-0.5" />
                            <div className="space-y-0.5 text-xs sm:text-sm">
                              <p className="font-bold text-emerald-950">
                                Authorized {activePanchayat.name} Sub-Division Co-Ordinator: {activePanchayat.convenorName}
                              </p>
                              {activePanchayat.convenorSchool && (
                                <p className="text-emerald-900 text-xs">
                                  Office / School: <strong>{activePanchayat.convenorSchool}</strong>
                                  {activePanchayat.convenorUdise ? ` (${activePanchayat.convenorUdise})` : ''}
                                </p>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setConvenorPopupPanchayat(activePanchayat)}
                            className="text-xs font-semibold text-emerald-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            View Co-Ordinator Card
                          </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          <div className="rounded-lg border border-line bg-surface/70 px-3.5 py-2.5">
                            <p className="text-[11px] font-semibold text-ink-muted">Co-Ordinator Name / কো-অর্ডিনেটরের নাম</p>
                            <p className="text-sm font-bold text-ochre-deep mt-0.5">{activePanchayat.convenorName}</p>
                          </div>
                          <div className="rounded-lg border border-line bg-surface/70 px-3.5 py-2.5">
                            <p className="text-[11px] font-semibold text-ink-muted">Mobile Number / মোবাইল নম্বর</p>
                            <p className="text-sm font-mono font-bold text-ink mt-0.5">
                              {activePanchayat.convenorPhone || 'Not listed'}
                            </p>
                          </div>
                          <div className="rounded-lg border border-line bg-surface/70 px-3.5 py-2.5">
                            <p className="text-[11px] font-semibold text-ink-muted">Email ID / ইমেল আইডি</p>
                            <p className="text-sm font-mono text-ink mt-0.5 break-all">
                              {activePanchayat.convenorEmail || 'Not listed'}
                            </p>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl bg-amber-50 border border-amber-300 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-950">
                        <div className="flex items-start gap-2.5">
                          <AlertTriangle className="size-5 text-amber-700 shrink-0 mt-0.5" />
                          <div className="space-y-1 text-xs sm:text-sm">
                            <p className="font-bold">
                              Sub-Division Co-Ordinator Not Yet Assigned for {activePanchayat.name}
                            </p>
                            <p className="text-xs leading-relaxed">
                              Sub-Division Co-Ordinator names are strictly added by <strong>District Admin</strong> from the Admin Portal and cannot be edited here.{' '}
                              {hasAdminConsoleAccess
                                ? 'As District Admin, you may assign the Host Circle Co-Ordinator in Admin Console → 4 Sub-Div Host Circles, or proceed directly.'
                                : 'Please contact the District Admin to assign your Sub-Division Co-Ordinator before submitting participants.'}
                            </p>
                          </div>
                        </div>
                        {hasAdminConsoleAccess && (
                          <button
                            type="button"
                            onClick={() => onNavigate('admin')}
                            className="px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Assign in Admin Portal
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-ink-muted">
                    {isActivePanchayatClosedForConvenor
                      ? `Submission for ${activePanchayat?.name} Sub-Division is closed. Contact the District Admin if reopening is required.`
                      : isEntryBlockedByMissingCoordinator
                        ? 'Entry is locked until District Admin assigns the Sub-Division Co-Ordinator name.'
                        : 'Each Sub-Division may enter maximum 2 qualifiers (1st & 2nd Position from Sub-Division Sports) per Event.'}
                  </p>
                  <button
                    type="button"
                    disabled={!activePanchayat || isActivePanchayatClosedForConvenor || isEntryBlockedByMissingCoordinator}
                    onClick={handleContinueToParticipants}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isActivePanchayatClosedForConvenor ? (
                      <>
                        <Lock className="size-4" />
                        Submission Closed
                      </>
                    ) : isEntryBlockedByMissingCoordinator ? (
                      <>
                        <Lock className="size-4" />
                        Awaiting Admin Co-Ordinator Setup
                      </>
                    ) : (
                      <>
                        Proceed to Fill Participants
                        <ArrowRight className="size-4" />
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Recent Submissions on this Device */}
              {recentRefs.length > 0 && (
                <div className="bg-surface border border-line rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-display text-base font-bold text-ochre-deep">
                      Recent Submissions on This Device
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate('track')}
                      className="text-xs font-semibold text-saffron hover:underline cursor-pointer"
                    >
                      Open Track Status →
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {recentRefs.slice(0, 6).map((item) => (
                      <button
                        key={item.refCode}
                        type="button"
                        onClick={() => onNavigate('track', item.refCode)}
                        className="text-left p-3 rounded-lg bg-white border border-line hover:border-saffron transition-colors cursor-pointer"
                      >
                        <p className="font-mono text-xs font-bold text-saffron">{item.refCode}</p>
                        <p className="text-xs font-semibold text-ink truncate mt-0.5">{item.schoolName}</p>
                        <p className="text-[11px] text-ink-muted">{item.panchayatName} Sub-Division</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: Add Participants (1st & 2nd Position Qualifiers per Event) */}
          {step === 2 && activePanchayat && (
            <div className="space-y-6">
              {/* Sub-Division Co-Ordinator Context Bar (Strictly Read-Only) */}
              <div className="bg-saffron-soft border border-saffron/30 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="font-display font-bold text-ochre-deep">
                      {activePanchayat.name} Sub-Division
                      {activePanchayat.nameBn ? ` (${activePanchayat.nameBn})` : ''}
                    </span>
                    <span className="text-ink">
                      Co-Ordinator: <strong>{activePanchayat.convenorName || 'District Admin Entry'}</strong>
                    </span>
                    {activePanchayat.convenorPhone && (
                      <span className="font-mono text-ink-muted">{activePanchayat.convenorPhone}</span>
                    )}
                    {activePanchayat.convenorEmail && (
                      <span className="text-ink-muted">{activePanchayat.convenorEmail}</span>
                    )}
                  </div>
                  {activePanchayat.convenorSchool && (
                    <p className="text-xs text-ink-muted">
                      Office / School: <strong className="text-ink">{activePanchayat.convenorSchool}</strong>
                    </p>
                  )}
                </div>
                {hasAdminConsoleAccess && (
                  <button
                    type="button"
                    onClick={() => {
                      setAdminBypassLockedRoster(false);
                      setStep(1);
                    }}
                    className="text-xs font-semibold text-saffron hover:underline cursor-pointer shrink-0"
                  >
                    Change Sub-Division
                  </button>
                )}
              </div>

              {/* 64-Slot Sub-Division Progress Bar & Final Submit All to DPSC Control */}
              <div
                className={`rounded-xl border p-4 sm:p-5 space-y-3 ${
                  subdivisionSlotStats.all64Filled
                    ? 'bg-emerald-50 border-emerald-300'
                    : 'bg-white border-saffron/35'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-ochre-deep">
                        {activePanchayat.name} Sub-Division · 64-Slot Qualifier Progress
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-mono text-xs font-bold ${
                          subdivisionSlotStats.all64Filled
                            ? 'bg-emerald-700 text-white'
                            : 'bg-saffron-soft text-ochre-deep border border-saffron/30'
                        }`}
                      >
                        {subdivisionSlotStats.filledSlots} / {subdivisionSlotStats.totalSlots} Slots Filled
                      </span>
                      {loadingSubdivDrafts && (
                        <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
                          <Loader2 className="size-3 animate-spin" />
                          Syncing saved drafts...
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-muted">
                      32 Official Events × 2 Qualifiers (<span className="font-mono">1/2, 2/2</span>) = 64 Slots · Saved:{' '}
                      <strong className="text-ink">
                        {students.length} Draft Event{students.length === 1 ? '' : 's'} ({uniqueDraftStudentCount} Unique Student{uniqueDraftStudentCount === 1 ? '' : 's'})
                      </strong>{' '}
                      (Grp A: {subdivisionSlotStats.byGroup.A.filled}/{subdivisionSlotStats.byGroup.A.total} ·{' '}
                      Grp B: {subdivisionSlotStats.byGroup.B.filled}/{subdivisionSlotStats.byGroup.B.total} ·{' '}
                      Grp C: {subdivisionSlotStats.byGroup.C.filled}/{subdivisionSlotStats.byGroup.C.total})
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={students.length === 0 || submitting || savingDraftStudent}
                    onClick={openFinalConfirmModal}
                    className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm font-bold transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 cursor-pointer ${
                      subdivisionSlotStats.all64Filled
                        ? 'bg-emerald-700 text-white hover:bg-emerald-800 shadow-sm'
                        : 'bg-saffron text-white hover:bg-saffron-hover'
                    }`}
                  >
                    <ShieldCheck className="size-4" />
                    {subdivisionSlotStats.all64Filled
                      ? '64/64 Complete · Final Submit All to DPSC'
                      : `Final Submit All to DPSC (${subdivisionSlotStats.filledSlots}/64)`}
                  </button>
                </div>

                {submitError && (
                  <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs sm:text-sm text-red-900 flex items-start gap-2.5">
                    <AlertTriangle className="size-4 text-red-700 shrink-0 mt-0.5" />
                    <div className="space-y-0.5 flex-1">
                      <p className="font-bold">Could not complete Final Submit</p>
                      <p>{submitError}</p>
                    </div>
                  </div>
                )}

                <div className="w-full h-2.5 rounded-full bg-surface border border-line overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      subdivisionSlotStats.all64Filled ? 'bg-emerald-600' : 'bg-saffron'
                    }`}
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((subdivisionSlotStats.filledSlots / subdivisionSlotStats.totalSlots) * 100)
                      )}%`,
                    }}
                  />
                </div>

                {/* 32-Event Slot Grid (0/2, 1/2, 2/2) */}
                <div className="pt-2 border-t border-line/70 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-ochre-deep">
                        32-Event Slot Status Grid ({subdivisionSlotStats.fullEvents} Complete · {subdivisionSlotStats.partialEvents} Partial · {OFFICIAL_32_EVENT_SLOTS.length - subdivisionSlotStats.fullEvents - subdivisionSlotStats.partialEvents} Empty)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSlotGrid((v) => !v)}
                      className="text-xs font-semibold text-saffron hover:underline cursor-pointer"
                    >
                      {showSlotGrid ? 'Hide 32-Event Grid' : 'Show 32-Event Grid'}
                    </button>
                  </div>

                  {showSlotGrid && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                      {OFFICIAL_32_EVENT_SLOTS.map((slot) => {
                        const key = `${slot.groupCode}__${slot.gender}__${slot.eventId}`;
                        const holders = takenEventSlotsForGp.get(key) ?? [];
                        const filled = Math.min(2, holders.length);
                        const isComplete = filled === 2;
                        const isPartial = filled === 1;
                        return (
                          <button
                            key={slot.sl}
                            type="button"
                            onClick={() => {
                              const nextPos1: '1st' | '2nd' =
                                filled === 1 && holders[0]?.position === '1st' ? '2nd' : '1st';
                              const nextEv1 = filled < 2 ? slot.eventId : '';
                              setDraft((d) => ({
                                ...d,
                                gender: slot.gender,
                                groupCode: slot.groupCode,
                                eventIds: nextEv1 ? [nextEv1] : [],
                                subDivisionPosition: nextPos1,
                              }));
                              setEvent1Id(nextEv1);
                              setEvent1Pos(nextPos1);
                              setShowEvent2(false);
                              setEvent2Id('');
                              setEvent2Pos('1st');
                            }}
                            title={`Click to select Group ${slot.groupCode} ${slot.gender} · ${slot.eventName}`}
                            className={`text-left px-2.5 py-2 rounded-lg border text-[11px] transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                              isComplete
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                                : isPartial
                                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                                  : 'bg-surface border-line text-ink hover:border-saffron/60'
                            }`}
                          >
                            <span className="min-w-0 truncate">
                              <span className="font-mono font-bold text-ochre-deep mr-1">
                                G{slot.groupCode}·{slot.gender === 'Boys' ? 'B' : 'G'}
                              </span>
                              <span className="font-medium">{slot.eventName}</span>
                            </span>
                            <span
                              className={`font-mono font-bold text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                                isComplete
                                  ? 'bg-emerald-700 text-white'
                                  : isPartial
                                    ? 'bg-amber-200 text-amber-950'
                                    : 'bg-white border border-line text-ink-muted'
                              }`}
                            >
                              {filled}/2
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Participant Entry Form */}
              <div className="bg-white border border-line rounded-xl p-6 sm:p-8 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-bold text-ochre-deep">
                      {editingLocalId ? 'Edit Participant Details' : '02. Add Participant (With Primary School Name)'}
                    </h2>
                    <p className="text-xs text-ink-muted">
                      প্রতিটি প্রতিযোগী ভিন্ন প্রাথমিক বিদ্যালয় থেকে আসায় প্রত্যেকের বিদ্যালয়ের নাম আবশ্যিকভাবে লিখুন
                    </p>
                  </div>
                  {editingLocalId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingLocalId(null);
                        resetFormFields();
                      }}
                      className="text-xs font-semibold text-saffron hover:underline cursor-pointer"
                    >
                      Cancel edit
                    </button>
                  )}
                </div>

                {studentFormErrors.length > 0 && (
                  <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-1">
                    {studentFormErrors.map((err) => (
                      <p key={err}>• {err}</p>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <FieldLabel en="Participant Full Name" bn="প্রতিযোগী ছাত্র/ছাত্রীর নাম" required />
                    <input
                      type="text"
                      value={draft.fullName}
                      onChange={(e) => setDraft((d) => ({ ...d, fullName: e.target.value }))}
                      placeholder="Full Name"
                      maxLength={120}
                      className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:outline-none focus:border-saffron"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <FieldLabel
                      en="Participant's Primary School Name"
                      bn="প্রতিযোগী ছাত্র/ছাত্রীর প্রাথমিক বিদ্যালয়ের নাম"
                      required
                    />
                    <div className="relative">
                      <Building2 className="size-4 text-saffron absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        required
                        list="entered-schools-datalist"
                        value={draft.schoolName}
                        onChange={(e) => setDraft((d) => ({ ...d, schoolName: e.target.value }))}
                        placeholder="Enter Primary School Name (e.g. Barasat Model F.P. School)"
                        maxLength={160}
                        className="w-full pl-9 pr-3 py-2 rounded-lg border border-saffron/40 bg-saffron-soft/20 text-sm text-ink focus:outline-none focus:border-saffron focus:bg-white"
                      />
                      <datalist id="entered-schools-datalist">
                        {enteredSchools.map((sName) => (
                          <option key={sName} value={sName} />
                        ))}
                      </datalist>
                    </div>
                    {enteredSchools.length > 0 && (
                      <p className="text-[11px] text-ink-muted mt-1">
                        Tip: Start typing to reuse any of the {enteredSchools.length} school{enteredSchools.length === 1 ? '' : 's'} already entered in this batch.
                      </p>
                    )}
                  </div>

                  <div>
                    <FieldLabel en="Father's Name" bn="পিতার নাম" />
                    <input
                      type="text"
                      value={draft.fatherName}
                      onChange={(e) => setDraft((d) => ({ ...d, fatherName: e.target.value }))}
                      placeholder="Father's Name"
                      maxLength={120}
                      className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:outline-none focus:border-saffron"
                    />
                  </div>

                  <div>
                    <FieldLabel en="Class" bn="শ্রেণি" required />
                    <select
                      value={draft.className}
                      onChange={(e) => setDraft((d) => ({ ...d, className: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm focus:outline-none focus:border-saffron"
                    >
                      <option value="">Select class...</option>
                      {CLASS_OPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <FieldLabel
                      en="14-Digit Banglar Shiksha Code (BSP ID)"
                      bn="বাংলার শিক্ষা ১৪-অঙ্কের কোড (BSP ID)"
                      required
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      value={draft.penId}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          penId: e.target.value.replace(/\D/g, '').slice(0, 14),
                        }))
                      }
                      placeholder="Enter 14-digit numeric BSP ID (e.g. 20191108001234)"
                      minLength={14}
                      maxLength={14}
                      pattern="[0-9]{14}"
                      className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono focus:outline-none focus:border-saffron"
                    />
                    <p className="text-[11px] text-ink-muted mt-1">
                      Compulsory — enter exact <strong className="font-mono text-ink">14 numeric digits</strong> only (0–9).
                    </p>
                    {/^\d{14}$/.test(normalizePenId(draft.penId)) && existingRecordsForDraftPen.records.length > 0 && (
                      <div
                        className={`mt-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] space-y-1 ${
                          existingRecordsForDraftPen.records.length >= 2
                            ? 'bg-red-50 border-red-200 text-red-900'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                        }`}
                      >
                        <p className="font-semibold">
                          {existingRecordsForDraftPen.records.length >= 2
                            ? '2/2 events already registered for this BSP ID (max limit reached):'
                            : '1/2 event registered for this BSP ID (1 more event allowed):'}
                        </p>
                        <p className="font-mono text-[10px]">
                          {existingRecordsForDraftPen.records
                            .map((r) => {
                              const evName = portalConfig.events.find((e) => e.id === r.eventId)?.name || r.eventId;
                              return `${evName}${r.position ? ` (${r.position})` : ''}`;
                            })
                            .join(' · ')}
                        </p>
                        {existingRecordsForDraftPen.records.length === 1 &&
                          existingRecordsForDraftPen.sampleDraft &&
                          !draft.fullName.trim() && (
                            <button
                              type="button"
                              onClick={() => {
                                const src = existingRecordsForDraftPen.sampleDraft!;
                                setDraft((d) => ({
                                  ...d,
                                  fullName: src.fullName,
                                  schoolName: src.schoolName,
                                  circleName: src.circleName || '',
                                  fatherName: src.fatherName || '',
                                  className: src.className,
                                  dob: src.dob,
                                  gender: src.gender,
                                  groupCode: src.groupCode,
                                  previousStateParticipations: src.previousStateParticipations,
                                  photoDataUrl: src.photoDataUrl || '',
                                }));
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-700 text-white font-semibold hover:bg-emerald-800 cursor-pointer"
                            >
                              Auto-fill Student Details
                            </button>
                          )}
                      </div>
                    )}
                  </div>

                  <div>
                    <FieldLabel en="Date of Birth" bn="জন্ম তারিখ (গ্রুপ স্বয়ংক্রিয়ভাবে নির্ধারিত হবে)" required />
                    <input
                      type="date"
                      value={draft.dob}
                      onChange={(e) => handleDobChange(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono focus:outline-none focus:border-saffron"
                    />
                  </div>

                  <div>
                    <FieldLabel
                      en="Circle Name (Official DPSC List)"
                      bn="চক্রের নাম (তালিকা থেকে নির্বাচন বাধ্যতামূলক)"
                      required
                    />
                    <select
                      required
                      value={draft.circleName || ''}
                      onChange={(e) => setDraft((d) => ({ ...d, circleName: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm focus:outline-none focus:border-saffron"
                    >
                      <option value="">-- Select Official Circle (Required) --</option>
                      {circlesInActiveSubDivision.length > 0 && (
                        <optgroup label={`${activePanchayat?.name || 'Concerned'} Sub-Division Circles (${circlesInActiveSubDivision.length})`}>
                          {circlesInActiveSubDivision.map((cir) => (
                            <option key={cir} value={cir}>
                              {cir}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {otherOfficialCircles.length > 0 && (
                        <optgroup label={`Other North 24 Parganas DPSC Circles (${otherOfficialCircles.length})`}>
                          {otherOfficialCircles.map((cir) => (
                            <option key={cir} value={cir}>
                              {cir}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>

                  <div>
                    <FieldLabel en="Gender Category" bn="বিভাগ (বালক / বালিকা)" required />
                    <div className="grid grid-cols-2 gap-2">
                      {(['Boys', 'Girls'] as Gender[]).map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => {
                            const isValidForGender = (eid: string) => {
                              if (!eid) return false;
                              const ev = portalConfig.events.find((item) => item.id === eid);
                              const slotKey = `${draft.groupCode}__${g}__${eid}`;
                              const holders = takenEventSlotsForGp.get(slotKey) ?? [];
                              return Boolean(ev && (ev.gender === 'Both' || ev.gender === g) && holders.length < 2);
                            };
                            const nextEv1 = isValidForGender(event1Id) ? event1Id : '';
                            const nextEv2 = isValidForGender(event2Id) && event2Id !== nextEv1 ? event2Id : '';
                            const nextHas2 = Boolean(showEvent2 && nextEv2);
                            setEvent1Id(nextEv1);
                            setEvent2Id(nextEv2);
                            setShowEvent2(nextHas2);
                            setDraft((d) => ({
                              ...d,
                              gender: g,
                              eventIds: [nextEv1, ...(nextHas2 && nextEv2 ? [nextEv2] : [])].filter(Boolean),
                            }));
                          }}
                          className={`py-2 px-3 rounded-lg border text-sm font-semibold transition-colors cursor-pointer ${
                            draft.gender === g
                              ? 'bg-ochre-deep text-white border-ochre-deep'
                              : 'bg-white text-ink border-line hover:bg-surface'
                          }`}
                        >
                          {g === 'Boys' ? 'Boys (বালক)' : 'Girls (বালিকা)'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <FieldLabel en="Age Group" bn="বয়স বিভাগ (ক / খ / গ)" required />
                    <div className="grid grid-cols-3 gap-2">
                      {(['A', 'B', 'C'] as GroupCode[]).map((code) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => {
                            if (draft.groupCode !== code) {
                              setEvent1Id('');
                              setShowEvent2(false);
                              setEvent2Id('');
                            }
                            setDraft((d) => ({
                              ...d,
                              groupCode: code,
                              eventIds: d.groupCode === code ? d.eventIds : [],
                            }));
                          }}
                          className={`py-2 px-2 rounded-lg border text-sm font-semibold transition-colors cursor-pointer ${
                            draft.groupCode === code
                              ? 'bg-saffron text-white border-saffron'
                              : 'bg-white text-ink border-line hover:bg-surface'
                          }`}
                        >
                          Group {code}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <FieldLabel en="Prev. State Participations" bn="পূর্ববর্তী রাজ্য ক্রীড়ায় অংশগ্রহণ" />
                    <select
                      value={draft.previousStateParticipations}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, previousStateParticipations: Number(e.target.value) || 0 }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm focus:outline-none focus:border-saffron"
                    >
                      {[0, 1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n} time{n === 1 ? '' : 's'}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Student Photo Upload with Client-Side HTML5 Canvas Compression (max 300x300, JPEG 0.7) */}
                  <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-line bg-surface/60 p-4">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                      <div className="size-16 rounded-xl border border-line bg-white overflow-hidden flex items-center justify-center shrink-0">
                        {draft.photoDataUrl ? (
                          <img
                            src={draft.photoDataUrl}
                            alt="Student photo preview"
                            className="size-full object-cover"
                          />
                        ) : (
                          <Camera className="size-6 text-ink-muted/60" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-ochre-deep">
                            Student Passport Photo
                          </span>
                          <span className="text-[11px] text-ink-muted">(ছাত্র/ছাত্রীর ছবি — আইডি কার্ড ও অ্যাডমিট স্লিপের জন্য)</span>
                          {draft.photoDataUrl && (
                            <span className="text-[11px] font-mono font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                              Ready{photoSizeKb ? ` · ~${photoSizeKb} KB` : ''}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-ink-muted">
                          Automatically resized &amp; compressed to max 300×300px JPEG (30–50 KB) before saving directly to Firestore.
                        </p>
                        {photoUploadError && (
                          <p className="text-xs font-semibold text-red-700">{photoUploadError}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-saffron/40 text-xs font-semibold text-ochre-deep hover:bg-saffron-soft transition-colors cursor-pointer">
                          {photoProcessing ? (
                            <>
                              <Loader2 className="size-3.5 animate-spin text-saffron" />
                              Compressing...
                            </>
                          ) : (
                            <>
                              <Camera className="size-3.5 text-saffron" />
                              {draft.photoDataUrl ? 'Change Photo' : 'Upload Photo'}
                            </>
                          )}
                          <input
                            type="file"
                            accept="image/*"
                            disabled={photoProcessing}
                            onChange={(e) => {
                              const file = e.target.files?.[0] || null;
                              void handleDraftPhotoUpload(file);
                              e.target.value = '';
                            }}
                            className="sr-only"
                          />
                        </label>
                        {draft.photoDataUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setDraft((d) => ({ ...d, photoDataUrl: '' }));
                              setPhotoSizeKb(null);
                              setPhotoUploadError(null);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-red-200 bg-red-50 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                          >
                            <X className="size-3.5" />
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Dynamic Qualified Events Section (Minimum 1, Maximum 2 per Student, Independent 1st/2nd Positions) */}
                {(() => {
                  const selectedEv1Obj = portalConfig.events.find((e) => e.id === event1Id);
                  const isEv1NonAthletics = Boolean(selectedEv1Obj && classifySportsEvent(selectedEv1Obj) !== 'athletics');
                  const alreadyUsedSlotsForStudent = existingRecordsForDraftPen.eventIdSet.size;
                  const canAddSecondEvent = !isEv1NonAthletics && alreadyUsedSlotsForStudent === 0;

                  const ev1SlotHolders = event1Id
                    ? takenEventSlotsForGp.get(`${draft.groupCode}__${draft.gender}__${event1Id}`) ?? []
                    : [];
                  const ev2SlotHolders = event2Id
                    ? takenEventSlotsForGp.get(`${draft.groupCode}__${draft.gender}__${event2Id}`) ?? []
                    : [];

                  const renderPositionPicker = (
                    posValue: '1st' | '2nd',
                    onSelectPos: (pos: '1st' | '2nd') => void,
                    holders: Array<{ studentName: string; position: SubDivisionPosition }>
                  ) => (
                    <div className="grid grid-cols-2 gap-2">
                      {(['1st', '2nd'] as const).map((pos) => {
                        const takenBy = holders.find((h) => h.position && h.position === pos);
                        const isSelected = posValue === pos;
                        return (
                          <button
                            key={pos}
                            type="button"
                            onClick={() => onSelectPos(pos)}
                            className={`py-2 px-3 rounded-lg border text-left transition-colors cursor-pointer ${
                              isSelected
                                ? pos === '1st'
                                  ? 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-ochre-deep text-white border-ochre-deep'
                                : takenBy
                                  ? 'bg-red-50 border-red-200 text-red-900 hover:bg-red-100/70'
                                  : 'bg-white text-ink border-line hover:bg-surface'
                            }`}
                          >
                            <span className="block text-xs sm:text-sm font-bold">
                              {pos === '1st' ? '1st Position (১ম)' : '2nd Position (২য়)'}
                            </span>
                            {takenBy ? (
                              <span
                                className={`block text-[10px] truncate mt-0.5 ${
                                  isSelected ? 'text-white/90' : 'text-red-700 font-semibold'
                                }`}
                              >
                                Filled: {takenBy.studentName}
                              </span>
                            ) : (
                              <span
                                className={`block text-[10px] mt-0.5 ${
                                  isSelected ? 'text-white/85' : 'text-emerald-700 font-medium'
                                }`}
                              >
                                Open
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  );

                  return (
                    <div className="pt-3 border-t border-line space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-bold text-ochre-deep block">
                            Qualified Events — Group {draft.groupCode} ({draft.gender}) *
                          </span>
                          <span className="text-xs text-ink-muted">
                            Minimum 1 event, maximum 2 events per student · Select independent Subdivision Rank (1st or 2nd) for each event
                          </span>
                        </div>
                        <span className="font-mono font-bold text-[11px] text-ochre-deep bg-surface border border-line px-2.5 py-1 rounded shrink-0">
                          {activeGroupGenderSlotStats.assigned}/{activeGroupGenderSlotStats.total} Group Slots Filled · {activeGroupGenderSlotStats.remaining} Open
                        </span>
                      </div>

                      <div className="rounded-lg bg-surface border border-line px-3 py-2 text-xs text-ink-muted">
                        <strong className="text-ochre-deep">Official Rule ({draft.gender}):</strong>{' '}
                        {getGroupEventRuleSummary(draft.groupCode)}
                      </div>

                      {/* Event 1 (Required) */}
                      <div className="rounded-xl border border-saffron/35 bg-saffron-soft/20 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-extrabold uppercase tracking-wider text-ochre-deep">
                            Event 1 (Required)
                          </span>
                          <span className="text-[11px] text-ink-muted font-medium">
                            Saved as separate record: <code className="font-mono">BSP_Event1</code>
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                          <div>
                            <FieldLabel en="Select Event 1" bn="প্রথম ইভেন্ট নির্বাচন করুন" required />
                            <select
                              value={event1Id}
                              onChange={(e) => {
                                const nextEv1 = e.target.value;
                                const holders = nextEv1
                                  ? takenEventSlotsForGp.get(`${draft.groupCode}__${draft.gender}__${nextEv1}`) ?? []
                                  : [];
                                let nextPos1 = event1Pos;
                                if (holders.some((h) => h.position === nextPos1)) {
                                  const alt = nextPos1 === '1st' ? '2nd' : '1st';
                                  if (!holders.some((h) => h.position === alt)) {
                                    nextPos1 = alt;
                                  }
                                }
                                const nextEvObj = portalConfig.events.find((ev) => ev.id === nextEv1);
                                const clearEv2 =
                                  nextEv1 === event2Id ||
                                  Boolean(nextEvObj && classifySportsEvent(nextEvObj) !== 'athletics');
                                syncQualifiedEvents(
                                  nextEv1,
                                  nextPos1,
                                  clearEv2 ? false : showEvent2,
                                  clearEv2 ? '' : event2Id,
                                  event2Pos
                                );
                                setStudentFormErrors([]);
                              }}
                              className="w-full px-3 py-2.5 rounded-lg border border-line bg-white text-sm font-medium focus:outline-none focus:border-saffron"
                            >
                              <option value="">-- Select Event 1 (Required) --</option>
                              {eventsForDraftGroup.map((ev) => {
                                const holders = takenEventSlotsForGp.get(`${draft.groupCode}__${draft.gender}__${ev.id}`) ?? [];
                                const isFull = holders.length >= 2;
                                const alreadyHasThisForStudent = existingRecordsForDraftPen.eventIdSet.has(ev.id);
                                const sameAsEv2 = showEvent2 && event2Id === ev.id;
                                const disabled = (isFull && ev.id !== event1Id) || alreadyHasThisForStudent || sameAsEv2;
                                const statusTag = alreadyHasThisForStudent
                                  ? 'Already registered for this student'
                                  : sameAsEv2
                                    ? 'Selected in Event 2'
                                    : isFull
                                      ? 'Full (2/2)'
                                      : holders.length === 1
                                        ? `${holders[0].position || '1'} filled · ${holders[0].position === '1st' ? '2nd' : '1st'} open`
                                        : '1st & 2nd open';
                                const labelName = ev.id === 'a-shuttle-race' ? `${ev.name} (Crouch / Normal Start)` : ev.name;
                                return (
                                  <option key={ev.id} value={ev.id} disabled={disabled}>
                                    {labelName} ({ev.nameBn}) — {statusTag}
                                  </option>
                                );
                              })}
                            </select>
                          </div>

                          <div>
                            <FieldLabel en="Event 1 Subdivision Position" bn="ইভেন্ট ১-এ মহকুমার স্থান" required />
                            {renderPositionPicker(
                              event1Pos,
                              (pos) => syncQualifiedEvents(event1Id, pos, showEvent2, event2Id, event2Pos),
                              ev1SlotHolders
                            )}
                          </div>
                        </div>
                      </div>

                      {/* + Add 2nd Event Button OR Event 2 Card */}
                      {!showEvent2 ? (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <button
                            type="button"
                            disabled={!canAddSecondEvent}
                            onClick={() => {
                              syncQualifiedEvents(event1Id, event1Pos, true, '', '1st');
                              setStudentFormErrors([]);
                            }}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-saffron bg-white text-saffron text-xs sm:text-sm font-bold hover:bg-saffron-soft disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          >
                            <Plus className="size-4" />
                            + Add 2nd Event for this Student
                          </button>
                          <span className="text-[11px] text-ink-muted">
                            {alreadyUsedSlotsForStudent >= 2
                              ? 'This student already reached the 2-event maximum.'
                              : alreadyUsedSlotsForStudent === 1
                                ? 'This student already has 1 registered event — adding Event 1 reaches the 2-event maximum.'
                                : isEv1NonAthletics
                                  ? 'Yoga and Gymnastics are single-event categories and cannot be combined with a 2nd event.'
                                  : 'Optional: Register a 2nd event (1st+1st, 1st+2nd, or 2nd+2nd) in one submission.'}
                          </span>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-ochre/35 bg-surface/80 p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-extrabold uppercase tracking-wider text-ochre-deep">
                              Event 2 (Optional — Must be different from Event 1)
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                syncQualifiedEvents(event1Id, event1Pos, false, '', '1st');
                                setStudentFormErrors([]);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 bg-red-50 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                            >
                              <X className="size-3.5" />
                              Remove 2nd Event
                            </button>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                            <div>
                              <FieldLabel en="Select Event 2" bn="দ্বিতীয় ইভেন্ট নির্বাচন করুন" required />
                              <select
                                value={event2Id}
                                onChange={(e) => {
                                  const nextEv2 = e.target.value;
                                  const holders = nextEv2
                                    ? takenEventSlotsForGp.get(`${draft.groupCode}__${draft.gender}__${nextEv2}`) ?? []
                                    : [];
                                  let nextPos2 = event2Pos;
                                  if (holders.some((h) => h.position === nextPos2)) {
                                    const alt = nextPos2 === '1st' ? '2nd' : '1st';
                                    if (!holders.some((h) => h.position === alt)) {
                                      nextPos2 = alt;
                                    }
                                  }
                                  syncQualifiedEvents(event1Id, event1Pos, true, nextEv2, nextPos2);
                                  setStudentFormErrors([]);
                                }}
                                className="w-full px-3 py-2.5 rounded-lg border border-line bg-white text-sm font-medium focus:outline-none focus:border-saffron"
                              >
                                <option value="">-- Select Event 2 (Different from Event 1) --</option>
                                {eventsForDraftGroup
                                  .filter((ev) => ev.id !== event1Id)
                                  .map((ev) => {
                                    const holders = takenEventSlotsForGp.get(`${draft.groupCode}__${draft.gender}__${ev.id}`) ?? [];
                                    const isFull = holders.length >= 2;
                                    const alreadyHasThisForStudent = existingRecordsForDraftPen.eventIdSet.has(ev.id);
                                    const ruleLockReason = getEventSelectionLockReason(
                                      ev,
                                      event1Id ? [event1Id] : [],
                                      draft.groupCode,
                                      portalConfig.events
                                    );
                                    const disabled =
                                      (isFull && ev.id !== event2Id) ||
                                      alreadyHasThisForStudent ||
                                      Boolean(ruleLockReason);
                                    const statusTag = alreadyHasThisForStudent
                                      ? 'Already registered'
                                      : ruleLockReason
                                        ? ruleLockReason
                                        : isFull
                                          ? 'Full (2/2)'
                                          : holders.length === 1
                                            ? `${holders[0].position || '1'} filled · ${holders[0].position === '1st' ? '2nd' : '1st'} open`
                                            : '1st & 2nd open';
                                    const labelName = ev.id === 'a-shuttle-race' ? `${ev.name} (Crouch / Normal Start)` : ev.name;
                                    return (
                                      <option key={ev.id} value={ev.id} disabled={disabled}>
                                        {labelName} ({ev.nameBn}) — {statusTag}
                                      </option>
                                    );
                                  })}
                              </select>
                            </div>

                            <div>
                              <FieldLabel en="Event 2 Subdivision Position" bn="ইভেন্ট ২-এ মহকুমার স্থান" required />
                              {renderPositionPicker(
                                event2Pos,
                                (pos) => syncQualifiedEvents(event1Id, event1Pos, true, event2Id, pos),
                                ev2SlotHolders
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Confirmed Gymnastics Younger-Playing-Up Notice */}
                {draftIsGymnasticsYoungerEligible && (
                  <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-300 text-xs text-emerald-950 flex items-start gap-2">
                    <CheckCircle2 className="size-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-emerald-900">
                        Gymnastics Age-Up Rule Applied (Eligible)
                      </p>
                      <p className="mt-0.5 text-emerald-800">
                        This younger participant ({formatDobSlash(draft.dob)}) is permitted to compete above their age group in Group {draft.groupCode} Gymnastics without any override required.
                      </p>
                    </div>
                  </div>
                )}

                {/* Live Strict DOB & Event Rule Violations + Extraordinary Override Rules */}
                {(draftHasDobViolation || (draft.eventIds.length > 0 && liveDraftValidation.eventViolations.length > 0)) && (
                  <div className="p-4 rounded-lg bg-red-50 border border-red-300 text-xs text-red-950 space-y-2.5">
                    <div className="flex items-center gap-1.5 font-bold text-red-800">
                      <AlertTriangle className="size-4 shrink-0" />
                      Rule / Date of Birth Violation
                    </div>
                    {draftHasDobViolation &&
                      liveDraftValidation.dobViolations.map((msg) => (
                        <p key={msg}>• {msg}</p>
                      ))}
                    {draft.eventIds.length > 0 &&
                      liveDraftValidation.eventViolations.map((msg) => (
                        <p key={msg}>• {msg}</p>
                      ))}

                    {/* DOB/Group Extraordinary Case Controls */}
                    {draftHasDobViolation && (
                      <div className="pt-2.5 border-t border-red-200 space-y-2.5">
                        {draftIsGymnasticsOlderViolation ? (
                          <p className="text-[11px] font-semibold text-red-900 bg-white/85 border border-red-300 rounded-md px-3 py-2 leading-relaxed">
                            <strong>Not Permitted by Gymnastics Rule:</strong> Only a participant <strong>smaller (younger) in age</strong> can participate above their age group in Gymnastics. An <strong>older participant cannot participate in a smaller age group</strong>. Please move this participant to their matching age group.
                          </p>
                        ) : isAdmin ? (
                          <div className="rounded-lg bg-white border border-emerald-300 p-3 space-y-2">
                            <label className="flex items-start gap-2 cursor-pointer text-xs font-bold text-emerald-950">
                              <input
                                type="checkbox"
                                checked={draft.extraordinaryOverride === 'admin_approved'}
                                onChange={(e) =>
                                  setDraft((d) => ({
                                    ...d,
                                    extraordinaryOverride: e.target.checked ? 'admin_approved' : 'none',
                                    extraordinaryReason: e.target.checked ? d.extraordinaryReason : '',
                                  }))
                                }
                                className="mt-0.5 accent-emerald-700"
                              />
                              <span>
                                District Admin Extraordinary Case Override — Allow this Group / Date of Birth exception with official remarks
                              </span>
                            </label>
                            {draft.extraordinaryOverride === 'admin_approved' && (
                              <div>
                                <label className="block text-[11px] font-semibold text-emerald-900 mb-1">
                                  Admin Extraordinary Reason / Remarks * (Required)
                                </label>
                                <textarea
                                  rows={2}
                                  maxLength={400}
                                  value={draft.extraordinaryReason || ''}
                                  onChange={(e) => setDraft((d) => ({ ...d, extraordinaryReason: e.target.value }))}
                                  placeholder="Enter official reason / justification for allowing this DOB or Group exception..."
                                  className="w-full px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50/40 text-xs text-ink focus:outline-none focus:border-emerald-600"
                                />
                              </div>
                            )}
                          </div>
                        ) : (
                          <p className="text-[11px] font-medium text-red-900 bg-white/80 border border-red-200 rounded-md px-3 py-2 leading-relaxed">
                            <strong>Policy Notice:</strong> For Athletics and Yoga, DOB/Group must match the participant&apos;s age group (only District Admin can approve exceptions). For <strong>Gymnastics only (Group B &amp; C)</strong>, a younger participant can compete above their age group directly — just select <strong>Gymnastic</strong> above.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Live Eligibility Warnings */}
                {liveDraftValidation.warnings.length > 0 && (
                  <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-amber-900">
                      <AlertTriangle className="size-3.5" />
                      Eligibility Check Warnings
                    </div>
                    {liveDraftValidation.warnings.map((w) => (
                      <p key={w}>• {w}</p>
                    ))}
                  </div>
                )}

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    disabled={savingDraftStudent || photoProcessing}
                    onClick={() => void handleSaveDraftStudent()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-ochre-deep text-white text-sm font-semibold hover:bg-ochre-dark disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {savingDraftStudent ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        Saving Draft...
                      </>
                    ) : (
                      <>
                        <UserPlus className="size-4" />
                        {editingLocalId ? 'Update Draft Participant' : 'Save Draft to Sub-Division List'}
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Added Participants Table */}
              <div className="bg-white border border-line rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-bold text-ochre-deep">
                      Event Entries Added for {activePanchayat.name} ({students.length} Event{students.length === 1 ? '' : 's'} · {uniqueDraftStudentCount} Student{uniqueDraftStudentCount === 1 ? '' : 's'})
                    </h3>
                    <p className="text-xs text-ink-muted">
                      {enteredSchools.length} unique {enteredSchools.length === 1 ? 'school' : 'schools'} represented so far · Each qualified event is stored as its own composite BSP+Event record
                    </p>
                  </div>
                  {duplicatePens.length > 0 && (
                    <span className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 px-3 py-1 rounded-lg">
                      Duplicate PEN ID(s): {duplicatePens.join(', ')}
                    </span>
                  )}
                </div>

                {students.length === 0 ? (
                  <p className="text-sm text-ink-muted py-4">
                    No participants added yet. Fill in the form above (including each student’s School Name) and click{' '}
                    <strong>Add Participant to List</strong>.
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-line rounded-lg">
                    <table className="w-full text-left border-collapse text-xs sm:text-sm">
                      <thead>
                        <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                          <th className="py-2.5 px-3">#</th>
                          <th className="py-2.5 px-3">Participant</th>
                          <th className="py-2.5 px-3">School Name</th>
                          <th className="py-2.5 px-3">Class &amp; PEN</th>
                          <th className="py-2.5 px-3">Group / DOB</th>
                          <th className="py-2.5 px-3">Events</th>
                          <th className="py-2.5 px-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {students.map((s, idx) => (
                          <tr key={s.localId} className="hover:bg-saffron-soft/30">
                            <td className="py-2.5 px-3 font-mono text-xs text-ink-muted">{idx + 1}</td>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-2.5">
                                {s.photoDataUrl ? (
                                  <img
                                    src={s.photoDataUrl}
                                    alt={s.fullName}
                                    loading="lazy"
                                    decoding="async"
                                    className="size-9 rounded-lg object-cover border border-line shrink-0 bg-surface"
                                  />
                                ) : null}
                                <div>
                                  <span className="font-semibold text-ink">{s.fullName}</span>
                                  {s.subDivisionPosition && (
                                    <span className="ml-1.5 inline-flex px-1.5 py-0.5 rounded bg-saffron-soft border border-saffron/30 text-ochre-deep font-mono text-[10px] font-bold">
                                      {s.subDivisionPosition}
                                    </span>
                                  )}
                                  {s.fatherName && <span className="block text-xs text-ink-muted">S/D of {s.fatherName}</span>}
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="font-medium text-ochre-deep block">{s.schoolName}</span>
                              {s.circleName && <span className="text-[11px] text-ink-muted">{s.circleName} Circle</span>}
                            </td>
                            <td className="py-2.5 px-3 text-xs">
                              {s.className}
                              <span className="block font-mono text-ink-muted">{s.penId}</span>
                            </td>
                            <td className="py-2.5 px-3 text-xs">
                              Group {s.groupCode} · {s.gender}
                              <span className="block font-mono text-ink-muted">{formatDob(s.dob)}</span>
                            </td>
                            <td className="py-2.5 px-3 text-xs text-ink-muted">
                              {s.eventIds.map((id) => portalConfig.events.find((e) => e.id === id)?.name || id).join(', ')}
                              {s.extraordinaryOverride === 'gymnastics_pending' && (
                                <span className="block mt-1 text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded px-2 py-0.5">
                                  Gymnastics Exception · Pending Admin Approval — {s.extraordinaryReason}
                                </span>
                              )}
                              {s.extraordinaryOverride === 'admin_approved' && (
                                <span className="block mt-1 text-[11px] font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5">
                                  Admin Extraordinary Override — {s.extraordinaryReason}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1">
                              <button
                                type="button"
                                onClick={() => {
                                  const pos1: '1st' | '2nd' = s.subDivisionPosition === '2nd' ? '2nd' : '1st';
                                  const ev1 = s.eventIds[0] || '';
                                  const ev2 = s.eventIds[1] || '';
                                  setDraft({
                                    ...s,
                                    subDivisionPosition: pos1,
                                    circleName: s.circleName || '',
                                    extraordinaryOverride: s.extraordinaryOverride || 'none',
                                    extraordinaryReason: s.extraordinaryReason || '',
                                  });
                                  setEvent1Id(ev1);
                                  setEvent1Pos(pos1);
                                  setShowEvent2(Boolean(ev2));
                                  setEvent2Id(ev2);
                                  setEvent2Pos('1st');
                                  setEditingLocalId(s.localId);
                                  setStudentFormErrors([]);
                                  window.scrollTo({ top: 0, behavior: 'smooth' });
                                }}
                                title="Edit participant"
                                className="inline-flex p-1.5 text-ochre hover:text-ochre-deep cursor-pointer"
                              >
                                <Edit3 className="size-4" />
                              </button>
                              <button
                                type="button"
                                disabled={deletingDraftId === s.localId}
                                onClick={() => void handleDeleteDraftStudent(s)}
                                title="Remove draft participant"
                                className="inline-flex p-1.5 text-red-700 hover:text-red-900 disabled:opacity-45 cursor-pointer"
                              >
                                {deletingDraftId === s.localId ? (
                                  <Loader2 className="size-4 animate-spin" />
                                ) : (
                                  <Trash2 className="size-4" />
                                )}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  {hasAdminConsoleAccess ? (
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="px-4 py-2 rounded-lg border border-line bg-white text-sm font-semibold text-ink hover:bg-surface cursor-pointer"
                    >
                      ← Back to Sub-Division
                    </button>
                  ) : (
                    <span className="text-xs text-ink-muted">
                      Saved entries are synced automatically as <code className="font-mono font-semibold">draft</code>. Click Preview &amp; Submit when ready.
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={students.length === 0}
                    onClick={() => {
                      setStep(3);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover disabled:opacity-50 cursor-pointer"
                  >
                    <Eye className="size-4" />
                    Preview &amp; Submit ({students.length}) →
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Preview & Final Submit */}
          {step === 3 && activePanchayat && (
            <div className="bg-white border border-line rounded-xl p-6 sm:p-8 space-y-6">
              <div>
                <h2 className="font-display text-xl font-bold text-ochre-deep">
                  03. Preview &amp; Submit Sub-Division Participant List for District Approval
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  চূড়ান্ত জমা দেওয়ার আগে মহকুমা, কো-অর্ডিনেটরের তথ্য এবং প্রতিটি ১ম ও ২য় স্থানাধিকারী ছাত্রছাত্রীর বিদ্যালয়ের নাম ও ইভেন্ট প্রিভিউ করে যাচাই করুন
                </p>
              </div>

              {submitError && (
                <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                  {submitError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 rounded-xl bg-surface border border-line text-sm">
                <div>
                  <p className="text-xs text-ink-muted">Participating Sub-Division</p>
                  <p className="font-bold text-ochre-deep">
                    {activePanchayat.name}
                    {activePanchayat.nameBn ? ` (${activePanchayat.nameBn})` : ''}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-ink-muted">Sub-Division Co-Ordinator</p>
                  <p className="font-semibold text-ink">{activePanchayat.convenorName || 'District Admin Entry'}</p>
                  {activePanchayat.convenorSchool && (
                    <p className="text-[11px] text-ink-muted leading-snug mt-0.5">
                      {activePanchayat.convenorSchool}
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-ink-muted">Mobile &amp; Email</p>
                  <p className="font-mono text-xs text-ink">{activePanchayat.convenorPhone || '—'}</p>
                  <p className="text-xs text-ink-muted truncate">{activePanchayat.convenorEmail || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-muted">Team Summary</p>
                  <p className="font-mono font-bold text-saffron tabular-nums">
                    {students.length} Qualifiers · {enteredSchools.length}{' '}
                    {enteredSchools.length === 1 ? 'School' : 'Schools'}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto border border-line rounded-lg">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">Participant</th>
                      <th className="py-2.5 px-3">School &amp; Circle</th>
                      <th className="py-2.5 px-3">Sub-Div Rank</th>
                      <th className="py-2.5 px-3">Class &amp; PEN</th>
                      <th className="py-2.5 px-3">Group / DOB</th>
                      <th className="py-2.5 px-3">Events</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {students.map((s, idx) => (
                      <tr key={s.localId}>
                        <td className="py-2.5 px-3 font-mono text-xs text-ink-muted">{idx + 1}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2.5">
                            {s.photoDataUrl ? (
                              <img
                                src={s.photoDataUrl}
                                alt={s.fullName}
                                loading="lazy"
                                decoding="async"
                                className="size-9 rounded-lg object-cover border border-line shrink-0 bg-surface"
                              />
                            ) : null}
                            <div>
                              <span className="font-semibold text-ink">{s.fullName}</span>
                              {s.fatherName && <span className="block text-xs text-ink-muted">S/D of {s.fatherName}</span>}
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-medium text-ochre-deep block">{s.schoolName}</span>
                          {s.circleName && <span className="text-[11px] text-ink-muted">{s.circleName} Circle</span>}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="inline-flex px-2 py-0.5 rounded bg-saffron-soft border border-saffron/30 text-ochre-deep font-mono text-xs font-bold">
                            {s.subDivisionPosition || '—'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          {s.className}
                          <span className="block font-mono text-ink-muted">{s.penId}</span>
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          Group {s.groupCode} · {s.gender}
                          <span className="block font-mono text-ink-muted">{formatDobSlash(s.dob)}</span>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-ink-muted">
                          {s.eventIds.map((id) => portalConfig.events.find((e) => e.id === id)?.name || id).join(', ')}
                          {s.extraordinaryOverride === 'gymnastics_pending' && (
                            <span className="block mt-1 text-[11px] font-semibold text-amber-900">
                              ⚠ Gymnastics Exception (Pending Admin Approval): {s.extraordinaryReason}
                            </span>
                          )}
                          {s.extraordinaryOverride === 'admin_approved' && (
                            <span className="block mt-1 text-[11px] font-semibold text-emerald-900">
                              ✓ Admin Extraordinary Override: {s.extraordinaryReason}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {activePanchayat.convenorEmail && (
                <div className="flex items-center gap-2.5 rounded-lg border border-saffron/25 bg-surface px-4 py-2.5 text-xs text-ochre-deep">
                  <Mail className="size-4 text-saffron shrink-0" />
                  <span>
                    Upon submission, an official PDF copy of this participant list will be automatically emailed to{' '}
                    <span className="font-mono font-semibold">{activePanchayat.convenorEmail}</span>.
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-4 py-2 rounded-lg border border-line bg-white text-sm font-semibold text-ink hover:bg-surface cursor-pointer"
                >
                  ← Edit Participants
                </button>
                <button
                  type="button"
                  disabled={submitting || students.length === 0}
                  onClick={openFinalConfirmModal}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-emerald-700 text-white text-sm font-bold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  <ShieldCheck className="size-4" />
                  {submitting
                    ? 'Finalizing & Locking...'
                    : `Final Submit All to DPSC (${subdivisionSlotStats.filledSlots}/64)`}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* FINAL SUBMIT ALL TO DPSC CONFIRMATION MODAL */}
      {showFinalConfirmModal && activePanchayat && (
        <div
          className="fixed inset-0 z-50 bg-ochre-dark/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="final-submit-modal-title"
        >
          <div className="bg-white border-2 border-saffron/40 rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl">
            <div className="bg-ochre-deep text-white px-6 py-4 flex items-start justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-gold">
                  Final Sub-Division Lock Confirmation
                </p>
                <h3 id="final-submit-modal-title" className="font-display text-xl font-bold text-white">
                  Final Submit All to DPSC — {activePanchayat.name}
                </h3>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowFinalConfirmModal(false)}
                aria-label="Close confirmation dialog"
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm">
              <div className="rounded-xl bg-surface border border-line p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink-muted">Draft Participants Saved</span>
                  <span className="font-mono font-bold text-ochre-deep">{students.length} Qualifiers</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink-muted">64-Slot Event Coverage</span>
                  <span
                    className={`font-mono font-bold ${
                      subdivisionSlotStats.all64Filled ? 'text-emerald-700' : 'text-saffron'
                    }`}
                  >
                    {subdivisionSlotStats.filledSlots} / {subdivisionSlotStats.totalSlots} Slots
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-line text-center font-mono text-xs">
                  <div className="bg-white border border-line rounded px-2 py-1">
                    Grp A: <strong>{subdivisionSlotStats.byGroup.A.filled}/{subdivisionSlotStats.byGroup.A.total}</strong>
                  </div>
                  <div className="bg-white border border-line rounded px-2 py-1">
                    Grp B: <strong>{subdivisionSlotStats.byGroup.B.filled}/{subdivisionSlotStats.byGroup.B.total}</strong>
                  </div>
                  <div className="bg-white border border-line rounded px-2 py-1">
                    Grp C: <strong>{subdivisionSlotStats.byGroup.C.filled}/{subdivisionSlotStats.byGroup.C.total}</strong>
                  </div>
                </div>
              </div>

              {!subdivisionSlotStats.all64Filled && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2.5">
                  <AlertTriangle className="size-4 text-amber-700 shrink-0 mt-0.5" />
                  <p>
                    <strong>Partial Roster Notice:</strong> Only <strong>{subdivisionSlotStats.filledSlots} of 64</strong> official event slots are filled ({subdivisionSlotStats.remainingSlots} slot{subdivisionSlotStats.remainingSlots === 1 ? '' : 's'} left blank). If you proceed now, the remaining empty slots cannot be filled unless District Admin reopens this Sub-Division.
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="confirm-recipient-email"
                  className="block text-xs font-bold text-ochre-deep"
                >
                  Email ID for Reference Number &amp; Official PDF Copy
                </label>
                <div className="relative">
                  <Mail className="size-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="confirm-recipient-email"
                    type="email"
                    value={confirmRecipientEmail}
                    onChange={(e) => {
                      setConfirmRecipientEmail(e.target.value);
                      if (submitError) setSubmitError(null);
                    }}
                    placeholder="e.g. coordinator@school.org"
                    disabled={submitting}
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-line bg-white text-sm text-ink focus:outline-none focus:border-saffron disabled:opacity-60"
                  />
                </div>
                <p className="text-[11px] text-ink-muted">
                  A unique Reference Number will be generated immediately. Both PDFs (Complete Participants List + Individual Forms with Photos) will be emailed to this address.
                </p>
              </div>

              {submitError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2">
                  <AlertTriangle className="size-4 text-red-700 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              <p className="text-xs text-ink-muted leading-relaxed">
                Confirming will batch-update all <strong>{students.length}</strong> entries for{' '}
                <strong>{activePanchayat.name} Sub-Division</strong> to{' '}
                <code className="font-mono font-bold text-ochre-deep">status: &apos;submitted&apos;</code>, set{' '}
                <code className="font-mono font-bold text-ochre-deep">isLocked: true</code> on this Sub-Division account, and open the Read-Only Printable Roster View.
              </p>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowFinalConfirmModal(false)}
                  className="px-4 py-2.5 rounded-lg border border-line bg-white text-ink text-sm font-semibold hover:bg-surface cursor-pointer"
                >
                  Cancel &amp; Keep Editing
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleFinalSubmit()}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 text-white text-sm font-bold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Finalizing Submission...
                    </>
                  ) : (
                    <>
                      <Lock className="size-4" />
                      Confirm Final Submit All to DPSC
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AUTOMATIC SUB-DIVISION CO-ORDINATOR DETAILS POPUP MODAL */}
      {convenorPopupPanchayat && !(Boolean(panchayatLocks[convenorPopupPanchayat.id]?.closed) && !hasAdminConsoleAccess) && (
        <div
          className="fixed inset-0 z-50 bg-ochre-dark/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="convenor-popup-title"
        >
          <div className="bg-white border-2 border-saffron/40 rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl">
            <div className="bg-ochre-deep text-white px-6 py-4 flex items-start justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-gold">
                  Official Sub-Division Co-Ordinator (Read-Only)
                </p>
                <h3 id="convenor-popup-title" className="font-display text-xl font-bold text-white">
                  {convenorPopupPanchayat.name} Sub-Division
                  {convenorPopupPanchayat.nameBn ? ` (${convenorPopupPanchayat.nameBn})` : ''}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConvenorPopupPanchayat(null)}
                aria-label="Close popup"
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="rounded-xl bg-surface border border-line p-4 space-y-3 text-sm">
                <div className="flex items-start gap-3">
                  <UserCheck className="size-4 text-saffron shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Sub-Division Co-Ordinator Name</p>
                    <p className="font-display text-base font-bold text-ochre-deep">
                      {convenorPopupPanchayat.convenorName}
                    </p>
                  </div>
                </div>

                {convenorPopupPanchayat.convenorSchool && (
                  <div className="flex items-start gap-3">
                    <Building2 className="size-4 text-ochre shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                        Office / School
                      </p>
                      <p className="font-semibold text-ink">{convenorPopupPanchayat.convenorSchool}</p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-line">
                  <div className="flex items-start gap-2.5">
                    <Phone className="size-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Mobile Number</p>
                      <p className="font-mono font-bold text-ink">{convenorPopupPanchayat.convenorPhone || '—'}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Mail className="size-4 text-saffron shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Email ID</p>
                      <p className="text-xs font-medium text-ink break-all">{convenorPopupPanchayat.convenorEmail || '—'}</p>
                    </div>
                  </div>
                </div>
              </div>

              <p className="text-xs text-ink-muted leading-relaxed flex items-start gap-2">
                <Lock className="size-3.5 text-saffron shrink-0 mt-0.5" />
                <span>
                  Sub-Division Co-Ordinator details are locked and editable strictly by District Admin. Enter up to <strong>2 qualifiers (1st &amp; 2nd Position)</strong> per Event from your Sub-Division Sports.
                </span>
              </p>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setConvenorPopupPanchayat(null);
                    setStep(1);
                  }}
                  className="px-4 py-2.5 rounded-lg border border-line bg-white text-ink text-sm font-semibold hover:bg-surface transition-colors cursor-pointer"
                >
                  Change Sub-Division
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConvenorPopupPanchayat(null);
                    setConvenorError(null);
                    setStep(2);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-saffron text-white text-sm font-bold hover:bg-saffron-hover transition-colors cursor-pointer"
                >
                  Proceed to Fill Participants
                  <ArrowRight className="size-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
