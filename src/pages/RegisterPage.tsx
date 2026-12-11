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
  FileText,
  Loader2,
  Lock,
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
import { collection, doc, getDoc, getDocs, query, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import {
  ALL_OFFICIAL_DPSC_CIRCLES,
  autoDetectGroup,
  CLASS_OPTIONS,
  createStatusMovement,
  detectDuplicatePenIds,
  formatDob,
  formatDobSlash,
  generateRefCode,
  getCirclesForSubDivision,
  getEventSelectionLockReason,
  getGroupEventRuleSummary,
  isGymnasticsOnlySelection,
  isOfficialDpscCircle,
  normalizePenId,
  sanitizeDocId,
  statusLabel,
  validateStudentEntry,
} from '../data/defaults';
import { useFirebase } from '../context/FirebaseContext';
import { useToast } from '../context/ToastContext';
import { db, handleFirestoreError } from '../lib/firebase';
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
  const { user, isAdmin, isSiOfficial, hasAdminConsoleAccess, portalConfig, panchayatLocks } = useFirebase();
  const { showToast } = useToast();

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
  const [existingGpSubmittedStudents, setExistingGpSubmittedStudents] = useState<
    Array<{
      fullName: string;
      schoolName: string;
      subDivisionPosition: SubDivisionPosition;
      groupCode: GroupCode;
      gender: Gender;
      eventIds: string[];
      refCode?: string;
    }>
  >([]);
  const [draft, setDraft] = useState<DraftStudent>(() => createEmptyStudent());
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
  } | null>(null);
  const [emailDelivery, setEmailDelivery] = useState<{
    status: 'idle' | 'sending' | 'sent' | 'not_configured' | 'error';
    message: string;
    mailtoHref?: string;
  }>({ status: 'idle', message: '' });
  const [recentRefs, setRecentRefs] = useState<Array<{ refCode: string; schoolName: string; panchayatName: string }>>([]);

  const selectPanchayatAndAutoFill = useCallback(
    (panchayatId: PanchayatId, showPopup = true) => {
      const gp = portalConfig.panchayats.find((item) => item.id === panchayatId);
      if (!gp) return;
      setSelectedPanchayatId(gp.id);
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
    [portalConfig.panchayats]
  );

  useEffect(() => {
    if (initialPanchayatId) {
      selectPanchayatAndAutoFill(initialPanchayatId, true);
    }
  }, [initialPanchayatId, selectPanchayatAndAutoFill]);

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
  const isActivePanchayatClosedForConvenor = Boolean(activePanchayatLock?.closed) && !hasAdminConsoleAccess;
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
      setExistingGpSubmittedStudents([]);
      return;
    }

    const loadSubmittedSlotsForGp = async () => {
      try {
        if (hasAdminConsoleAccess) {
          const snap = await getDocs(
            query(collection(db, 'students'), where('panchayatId', '==', selectedPanchayatId))
          );
          if (cancelled) return;
          const loaded = snap.docs.map((d) => {
            const data = d.data() as StudentEntry;
            return {
              fullName: data.fullName || 'Participant',
              schoolName: data.schoolName || '',
              subDivisionPosition: (data.subDivisionPosition || '') as SubDivisionPosition,
              groupCode: data.groupCode,
              gender: data.gender,
              eventIds: Array.isArray(data.eventIds) ? data.eventIds : [],
              refCode: data.refCode,
            };
          });
          setExistingGpSubmittedStudents(loaded);
          return;
        }

        const lockSnap = await getDoc(doc(db, 'panchayatLocks', selectedPanchayatId));
        if (cancelled || !lockSnap.exists()) {
          if (!cancelled) setExistingGpSubmittedStudents([]);
          return;
        }
        const lastRefCode = String((lockSnap.data() as { lastRefCode?: string }).lastRefCode || '').trim();
        if (!lastRefCode) {
          if (!cancelled) setExistingGpSubmittedStudents([]);
          return;
        }
        const trackSnap = await getDoc(doc(db, 'tracking', lastRefCode));
        if (cancelled || !trackSnap.exists()) {
          if (!cancelled) setExistingGpSubmittedStudents([]);
          return;
        }
        const trackingData = trackSnap.data() as TrackingProjection;
        const loaded = (trackingData.students || []).map((s) => ({
          fullName: s.fullName || 'Participant',
          schoolName: s.schoolName || '',
          subDivisionPosition: (s.subDivisionPosition || '') as SubDivisionPosition,
          groupCode: s.groupCode,
          gender: s.gender,
          eventIds: Array.isArray(s.eventIds) ? s.eventIds : [],
          refCode: trackingData.refCode,
        }));
        setExistingGpSubmittedStudents(loaded);
      } catch {
        if (!cancelled) setExistingGpSubmittedStudents([]);
      }
    };

    void loadSubmittedSlotsForGp();
    return () => {
      cancelled = true;
    };
  }, [selectedPanchayatId, hasAdminConsoleAccess, submittedSlip]);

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

  const liveDraftValidation = useMemo(
    () => validateStudentEntry({ ...draft, penId: normalizePenId(draft.penId) }, portalConfig),
    [draft, portalConfig]
  );
  const draftHasDobViolation = Boolean(draft.dob && liveDraftValidation.dobViolations.length > 0);
  const draftIsGymnasticsOnly = useMemo(
    () => isGymnasticsOnlySelection(draft.eventIds, portalConfig.events),
    [draft.eventIds, portalConfig.events]
  );
  const duplicatePens = useMemo(() => detectDuplicatePenIds(students), [students]);

  const validateConvenorStep = (): string | null => {
    if (!selectedPanchayatId || !activePanchayat) {
      return 'Select your Sub-Division from the 5 official North 24 Parganas Sub-Divisions first.';
    }
    if (!hasAdminConsoleAccess && panchayatLocks[activePanchayat.id]?.closed) {
      return `Submission for ${activePanchayat.name} Sub-Division is closed after submitting the participants list. Only District Admin can reopen it if required.`;
    }
    const adminAssignedName = (activePanchayat.convenorName || '').trim();
    if (!adminAssignedName && !hasAdminConsoleAccess) {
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
    setDraft((prev) => {
      const nextGroup = detected ?? prev.groupCode;
      const nextEventIds = nextGroup !== prev.groupCode ? [] : prev.eventIds;
      return {
        ...prev,
        dob: newDob,
        groupCode: nextGroup,
        eventIds: nextEventIds,
        extraordinaryOverride: 'none',
        extraordinaryReason: '',
      };
    });
  };

  const toggleDraftEvent = (eventId: string) => {
    setDraft((prev) => {
      const exists = prev.eventIds.includes(eventId);
      if (exists) {
        const nextIds = prev.eventIds.filter((id) => id !== eventId);
        const keepOverride =
          isAdmin || (prev.extraordinaryOverride === 'gymnastics_pending' && isGymnasticsOnlySelection(nextIds, portalConfig.events));
        return {
          ...prev,
          eventIds: nextIds,
          extraordinaryOverride: keepOverride ? prev.extraordinaryOverride : 'none',
          extraordinaryReason: keepOverride ? prev.extraordinaryReason : '',
        };
      }
      const targetEv = portalConfig.events.find((e) => e.id === eventId);
      if (!targetEv) return prev;

      const slotKey = `${prev.groupCode}__${prev.gender}__${eventId}`;
      const slotHolders = takenEventSlotsForGp.get(slotKey) ?? [];
      const subDivLabel = activePanchayat?.name ? `${activePanchayat.name} Sub-Division` : 'this Sub-Division';
      if (slotHolders.length >= 2) {
        const names = slotHolders.map((h) => `${h.position ? `${h.position}: ` : ''}${h.studentName}`).join(' & ');
        setStudentFormErrors([
          `${targetEv.name} (Group ${prev.groupCode} · ${prev.gender}) already has 2 qualifiers (${names}) for ${subDivLabel}. Strictly 2 participants (1st & 2nd Position) are allowed per Event per Sub-Division.`,
        ]);
        return prev;
      }

      let nextPosition: SubDivisionPosition = prev.subDivisionPosition || '1st';
      const samePosHolder = slotHolders.find((h) => h.position && h.position === nextPosition);
      if (samePosHolder) {
        const otherPosition: SubDivisionPosition = nextPosition === '1st' ? '2nd' : '1st';
        if (prev.eventIds.length === 0) {
          nextPosition = otherPosition;
        } else {
          setStudentFormErrors([
            `${nextPosition} Position for ${targetEv.name} (Group ${prev.groupCode} · ${prev.gender}) is already assigned to ${samePosHolder.studentName}. Switch Sub-Division Position to ${otherPosition} Position or select another event.`,
          ]);
          return prev;
        }
      }

      const lockReason = getEventSelectionLockReason(
        targetEv,
        prev.eventIds,
        prev.groupCode,
        portalConfig.events
      );
      if (lockReason) {
        setStudentFormErrors([lockReason]);
        return prev;
      }
      setStudentFormErrors([]);
      const nextIds = [...prev.eventIds, eventId];
      const keepOverride =
        isAdmin || (prev.extraordinaryOverride === 'gymnastics_pending' && isGymnasticsOnlySelection(nextIds, portalConfig.events));
      return {
        ...prev,
        subDivisionPosition: nextPosition,
        eventIds: nextIds,
        extraordinaryOverride: keepOverride ? prev.extraordinaryOverride : 'none',
        extraordinaryReason: keepOverride ? prev.extraordinaryReason : '',
      };
    });
  };

  const handleSaveDraftStudent = () => {
    const normalizedPen = normalizePenId(draft.penId);
    const check = validateStudentEntry({ ...draft, penId: normalizedPen }, portalConfig);
    const hasDobViolation = check.dobViolations.length > 0;
    const isGymOnly = isGymnasticsOnlySelection(draft.eventIds, portalConfig.events);
    const cleanReason = (draft.extraordinaryReason || '').trim().slice(0, 400);

    let effectiveOverride: ExtraordinaryOverrideStatus = 'none';
    let dobOverrideAuthorized = false;

    if (hasDobViolation) {
      if (isAdmin && draft.extraordinaryOverride === 'admin_approved') {
        if (cleanReason.length >= 3) {
          effectiveOverride = 'admin_approved';
          dobOverrideAuthorized = true;
        }
      } else if (!isAdmin && draft.extraordinaryOverride === 'gymnastics_pending' && isGymOnly) {
        if (cleanReason.length >= 3) {
          effectiveOverride = 'gymnastics_pending';
          dobOverrideAuthorized = true;
        }
      }
    }

    const dobViolationSet = new Set(check.dobViolations);
    const errors = check.errors.filter((msg) => !(dobOverrideAuthorized && dobViolationSet.has(msg)));

    if (hasDobViolation && !dobOverrideAuthorized) {
      if (
        (isAdmin && draft.extraordinaryOverride === 'admin_approved') ||
        (!isAdmin && draft.extraordinaryOverride === 'gymnastics_pending' && isGymOnly)
      ) {
        errors.push('Enter a clear reason / remarks (minimum 3 characters) for this extraordinary DOB/Group exception.');
      } else if (!isAdmin && !isGymOnly) {
        errors.push(
          'Only District Admin can approve Group/DOB violations as an extraordinary case with remarks. Sub-Division Co-Ordinators may enter a DOB/Group exception ONLY for Gymnastics (requiring District Admin approval before finalising).'
        );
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
    if (draft.subDivisionPosition !== '1st' && draft.subDivisionPosition !== '2nd') {
      errors.unshift('Select the participant’s Sub-Division Sports Position (1st Position or 2nd Position).');
    }

    const subDivLabel = activePanchayat?.name ? `${activePanchayat.name} Sub-Division` : 'this Sub-Division';
    for (const eid of draft.eventIds) {
      const slotKey = `${draft.groupCode}__${draft.gender}__${eid}`;
      const slotHolders = takenEventSlotsForGp.get(slotKey) ?? [];
      const evName = portalConfig.events.find((e) => e.id === eid)?.name || eid;
      if (slotHolders.length >= 2) {
        errors.push(
          `${evName} (Group ${draft.groupCode} · ${draft.gender}) already has 2 participants for ${subDivLabel}. Only 2 qualifiers (1st & 2nd Position) are allowed per Event.`
        );
      } else {
        const dupPos = slotHolders.find(
          (h) => h.position && draft.subDivisionPosition && h.position === draft.subDivisionPosition
        );
        if (dupPos) {
          errors.push(
            `${draft.subDivisionPosition} Position for ${evName} (Group ${draft.groupCode} · ${draft.gender}) is already assigned to ${dupPos.studentName}. Select ${
              draft.subDivisionPosition === '1st' ? '2nd' : '1st'
            } Position instead.`
          );
        }
      }
    }

    const blockedByWarnings = portalConfig.strictValidation && check.warnings.length > 0;
    if (errors.length > 0 || blockedByWarnings) {
      setStudentFormErrors(
        errors.length > 0
          ? errors
          : ['Strict validation is enabled: resolve eligibility warnings before adding this participant.']
      );
      return;
    }
    if (!editingLocalId && students.length >= 200) {
      setStudentFormErrors(['Maximum 200 participants allowed per Sub-Division submission batch.']);
      return;
    }

    const cleanedDraft: DraftStudent = {
      ...draft,
      fullName: draft.fullName.trim(),
      schoolName: draft.schoolName.trim(),
      circleName: (draft.circleName || '').trim(),
      subDivisionPosition: draft.subDivisionPosition || '1st',
      fatherName: draft.fatherName.trim(),
      penId: normalizedPen,
      extraordinaryOverride: effectiveOverride,
      extraordinaryReason: effectiveOverride === 'none' ? '' : cleanReason,
      photoDataUrl: (draft.photoDataUrl || '').trim(),
    };

    setStudentFormErrors([]);
    setPhotoUploadError(null);
    setPhotoSizeKb(null);
    if (editingLocalId) {
      setStudents((prev) => prev.map((s) => (s.localId === editingLocalId ? { ...cleanedDraft, localId: editingLocalId } : s)));
      setEditingLocalId(null);
    } else {
      setStudents((prev) => [
        ...prev,
        { ...cleanedDraft, localId: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` },
      ]);
    }
    setDraft(createEmptyStudent('', cleanedDraft.subDivisionPosition === '1st' ? '2nd' : '1st'));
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

  const handleFinalSubmit = async () => {
    const stepErr = validateConvenorStep();
    if (stepErr || !activePanchayat) {
      setSubmitError(stepErr || 'Select your Sub-Division first.');
      setStep(1);
      return;
    }
    if (!hasAdminConsoleAccess && panchayatLocks[activePanchayat.id]?.closed) {
      setSubmitError(
        `Submission for ${activePanchayat.name} Sub-Division is already closed. Only District Admin can reopen it if required.`
      );
      setStep(1);
      return;
    }
    if (students.length === 0) {
      setSubmitError('Add at least one participant before submitting.');
      return;
    }
    if (students.length > 200) {
      setSubmitError(
        `Maximum 200 participants are allowed per submission batch (currently ${students.length}). Please split into two submissions.`
      );
      return;
    }
    if (duplicatePens.length > 0) {
      setSubmitError(
        `Duplicate Banglarshiksha ID / PEN found in this list: ${duplicatePens.join(', ')}. Please correct the duplicate ID before submitting.`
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
      const cleanReason = (stu.extraordinaryReason || '').trim();
      const dobOverrideValid =
        check.dobViolations.length > 0 &&
        cleanReason.length >= 3 &&
        ((isAdmin && stu.extraordinaryOverride === 'admin_approved') ||
          (!isAdmin &&
            stu.extraordinaryOverride === 'gymnastics_pending' &&
            isGymnasticsOnlySelection(stu.eventIds, portalConfig.events)));
      const dobSet = new Set(check.dobViolations);
      const blockingErrors = check.errors.filter((e) => !(dobOverrideValid && dobSet.has(e)));
      if (blockingErrors.length > 0) {
        batchRuleViolations.push(`${stu.fullName || 'Participant'} (${stu.schoolName}): ${blockingErrors[0]}`);
      }
    }
    if (batchRuleViolations.length > 0) {
      setSubmitError(
        `Cannot submit — ${batchRuleViolations.length} participant(s) have validation issues. First issue: ${batchRuleViolations[0]}`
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
          setSubmitError(
            `Event quota exceeded for ${activePanchayat.name} Sub-Division: ${evName} (Group ${stu.groupCode} · ${stu.gender}) already has 2 qualifiers (${holders.map((h) => h.name).join(' & ')}). Maximum 2 participants (1st & 2nd Position) are permitted per Event per Sub-Division.`
          );
          return;
        }
        const samePos = holders.find((h) => h.pos && stu.subDivisionPosition && h.pos === stu.subDivisionPosition);
        if (samePos) {
          setSubmitError(
            `Duplicate ${stu.subDivisionPosition} Position for ${evName} (Group ${stu.groupCode} · ${stu.gender}): both ${samePos.name} and ${stu.fullName} are marked as ${stu.subDivisionPosition} Position.`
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
      const refCode = generateRefCode(activePanchayat.code);
      const regId = sanitizeDocId(`reg_${refCode}`);
      const convenorName = (
        activePanchayat.convenorName?.trim() ||
        (hasAdminConsoleAccess ? `${activePanchayat.name} Admin Desk` : '')
      ).slice(0, 120);
      const convenorPhone = (activePanchayat.convenorPhone?.trim() || '0000000000').slice(0, 24);
      const convenorEmail = (activePanchayat.convenorEmail?.trim().toLowerCase() || '').slice(0, 160);
      const writerUid = hasAdminConsoleAccess && user ? user.uid : 'convenor';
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
      let pendingGymCount = 0;

      const uniqueSchools = new Set<string>();
      const preparedStudents = students.map((stu, idx) => {
        const cleanPen = normalizePenId(stu.penId).slice(0, 32);
        const check = validateStudentEntry({ ...stu, penId: cleanPen }, portalConfig);
        uniqueSchools.add(stu.schoolName.trim().toLowerCase());
        if (stu.gender === 'Boys') boysCount += 1;
        else girlsCount += 1;
        if (stu.groupCode === 'A') groupACount += 1;
        else if (stu.groupCode === 'B') groupBCount += 1;
        else groupCCount += 1;
        if (check.warnings.length > 0) flaggedCount += 1;

        const cleanReason = (stu.extraordinaryReason || '').trim().slice(0, 400);
        let overrideStatus: ExtraordinaryOverrideStatus = 'none';
        if (check.dobViolations.length > 0 && cleanReason.length >= 3) {
          if (isAdmin && stu.extraordinaryOverride === 'admin_approved') {
            overrideStatus = 'admin_approved';
          } else if (
            !isAdmin &&
            stu.extraordinaryOverride === 'gymnastics_pending' &&
            isGymnasticsOnlySelection(stu.eventIds, portalConfig.events)
          ) {
            overrideStatus = 'gymnastics_pending';
            pendingGymCount += 1;
          }
        }

        const studentId = sanitizeDocId(`stu_${refCode}_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`);
        return {
          studentId,
          draft: {
            ...stu,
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
          'Sub-Division Participant List Submitted',
          `${activePanchayat.name} Sub-Division Co-Ordinator`,
          `${students.length} ${students.length === 1 ? 'participant' : 'participants'} across ${uniqueSchoolCount} ${uniqueSchoolCount === 1 ? 'school' : 'schools'} submitted for District Sports Committee approval.${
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
        udiseCode: activePanchayat.code.slice(0, 20),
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

      const trackingStudents = preparedStudents.map(({ studentId, draft: s, warnings }) => {
        const cleanSchool = s.schoolName.trim().slice(0, 160);
        const cleanCircle = (s.circleName || '').trim().slice(0, 100);
        const cleanPosition: SubDivisionPosition = s.subDivisionPosition === '1st' || s.subDivisionPosition === '2nd' ? s.subDivisionPosition : '';
        const studentDoc: Record<string, unknown> = {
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
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (isAdmin && s.extraordinaryOverride === 'admin_approved') {
          studentDoc.extraordinaryApprovedBy = adminApproverLabel;
        }
        const cleanPhoto = (s.photoDataUrl || '').trim();
        if (cleanPhoto && cleanPhoto.length <= 75000) {
          studentDoc.photoDataUrl = cleanPhoto;
        }
        batch.set(doc(db, 'students', studentId), studentDoc);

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
        udiseCode: activePanchayat.code.slice(0, 20),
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
          title: `Participant Batch Submitted (${students.length} ${students.length === 1 ? 'Participant' : 'Participants'})`,
          details: `${teamSummaryLabel} — ${students.length} ${students.length === 1 ? 'student' : 'students'} (Boys: ${boysCount}, Girls: ${girlsCount}; Grp A: ${groupACount}, B: ${groupBCount}, C: ${groupCCount}) across ${uniqueSchoolCount} ${uniqueSchoolCount === 1 ? 'school' : 'schools'}. Sub-Div Co-Ordinator: ${convenorName}.${
            pendingGymCount > 0 ? ` [${pendingGymCount} Gymnastics exception(s) pending Admin approval]` : ''
          }`,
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

      // Automatically close this Sub-Division's submission once the Sub-Division Co-Ordinator submits
      if (!hasAdminConsoleAccess) {
        batch.set(doc(db, 'panchayatLocks', activePanchayat.id), {
          panchayatId: activePanchayat.id,
          panchayatName: activePanchayat.name,
          closed: true,
          lastRefCode: refCode,
          lastRegistrationId: regId,
          closedBy: `${convenorName} (${activePanchayat.name} Co-Ordinator)`.slice(0, 120),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      saveRecentRef(refCode, teamSummaryLabel, activePanchayat.name);

      const createdReg: SchoolRegistration = { id: regId, ...regPayload };
      const submittedStudentsCopy = preparedStudents.map((p) => p.draft);

      setSubmittedSlip({
        reg: createdReg,
        students: submittedStudentsCopy,
      });
      setStudents([]);
      setDraft(createEmptyStudent());
      setEditingLocalId(null);
      setStep(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });

      showToast({
        variant: 'success',
        title: 'Sub-Division Participant Data Submitted',
        message: `${submittedStudentsCopy.length} qualifier${submittedStudentsCopy.length === 1 ? '' : 's'} for ${activePanchayat.name} Sub-Division submitted (Ref: ${refCode}).`,
        durationMs: 6000,
      });

      // Automatically generate & email the PDF copy instantly to the Sub-Division Co-Ordinator's email ID
      void sendSubmissionPdfEmail(createdReg, submittedStudentsCopy);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to save participant list.');
      handleFirestoreError(err, OperationType.WRITE, 'registrations');
    } finally {
      setSubmitting(false);
    }
  };

  // Registration Closed notice for non-admin/DPSC users
  if (!portalConfig.registrationOpen && !hasAdminConsoleAccess) {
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
      <div className="pb-6 border-b border-line space-y-1.5">
        <p className="text-xs font-semibold text-saffron">
          {portalConfig.circleName} · 4 Official Sub-Divisions · 57 Official Circles · Entered by Host Circle
        </p>
        <h1 className="font-display text-3xl font-extrabold text-ochre-deep">
          Sub-Division Host Circle — District Participant Entry
        </h1>
        <p className="text-sm text-ink-muted">
          সংশ্লিষ্ট মহকুমার হোস্ট সার্কেল (Host Circle) কর্তৃক তথ্য পূরণ — আপনার মহকুমা (4 Sub-Divisions) নির্বাচন করুন এবং প্রতিটি ইভেন্টে ১ম ও ২য় স্থানাধিকারী (সর্বাধিক ২ জন) প্রতিযোগীর তথ্য ও ছবি জমা দিন
        </p>
      </div>

      {/* Confirmation Slip View */}
      {submittedSlip ? (
        <div className="bg-white border border-line rounded-xl p-6 sm:p-8 space-y-6 print-card">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="size-7 text-emerald-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-xs font-semibold text-emerald-700">Submitted for District Sports Committee Approval</p>
              <h2 className="font-display text-2xl font-bold text-ochre-deep">
                {submittedSlip.reg.panchayatName} Sub-Division — {submittedSlip.reg.schoolName}
              </h2>
              <p className="text-sm text-ink-muted">
                Reference Number:{' '}
                <span className="font-mono font-bold text-saffron text-base">{submittedSlip.reg.refCode}</span>
              </p>
            </div>
          </div>

          {!hasAdminConsoleAccess && (
            <div className="no-print flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-950">
              <Lock className="size-4 text-amber-700 shrink-0 mt-0.5" />
              <p>
                <strong>{submittedSlip.reg.panchayatName} Sub-Division Submission Automatically Closed:</strong> Your participants list has been locked for this Sub-Division. Only the <strong>District Admin</strong> can reopen submission for {submittedSlip.reg.panchayatName} Sub-Division if any further entry is required.
              </p>
            </div>
          )}

          {/* Automatic PDF Email Delivery Status Banner */}
          {emailDelivery.status !== 'idle' && (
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
              {emailDelivery.status !== 'sending' && submittedSlip.reg.headTeacherEmail && (
                <button
                  type="button"
                  onClick={() => void sendSubmissionPdfEmail(submittedSlip.reg, submittedSlip.students)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-current/20 bg-white/80 text-xs font-semibold hover:bg-white cursor-pointer shrink-0"
                >
                  <RefreshCw className="size-3.5" />
                  {emailDelivery.status === 'sent' ? 'Resend Both PDFs' : 'Retry Email'}
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-line text-sm">
            <div>
              <p className="text-xs text-ink-muted">Participating Sub-Division</p>
              <p className="font-semibold text-ink">{submittedSlip.reg.panchayatName}</p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">Sub-Division Co-Ordinator</p>
              <p className="font-semibold text-ink">{submittedSlip.reg.coordinatorName}</p>
              {submittedSlip.reg.headTeacherPhone && submittedSlip.reg.headTeacherPhone !== '0000000000' && (
                <p className="text-xs font-mono text-ink-muted">{submittedSlip.reg.headTeacherPhone}</p>
              )}
            </div>
            <div>
              <p className="text-xs text-ink-muted">Total Participants</p>
              <p className="font-mono font-bold text-ochre-deep tabular-nums">
                {submittedSlip.reg.studentCount} (B: {submittedSlip.reg.boysCount} / G: {submittedSlip.reg.girlsCount})
              </p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">Approval Status</p>
              <p className="font-semibold text-saffron">{statusLabel(submittedSlip.reg.status)}</p>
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
                {submittedSlip.students.map((s, idx) => (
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
                      ) : '—'}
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-3 no-print">
            <button
              type="button"
              onClick={() =>
                generateSchoolCandidatesPdf(
                  submittedSlip.reg,
                  submittedSlip.students.map((s) => ({ ...s, chestNumber: '' })),
                  portalConfig
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover cursor-pointer"
            >
              <Download className="size-4" />
              Download Complete Participants List PDF
            </button>
            <button
              type="button"
              onClick={() =>
                generateIndividualParticipantFormsPdf(
                  submittedSlip.reg,
                  submittedSlip.students.map((s) => ({ ...s, chestNumber: '' })),
                  portalConfig
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 cursor-pointer"
            >
              <FileText className="size-4" />
              Download Individual Forms PDF (With Photos)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-line bg-surface text-ochre-deep text-sm font-semibold hover:bg-surface-strong cursor-pointer"
            >
              <Printer className="size-4" />
              Print Confirmation Slip
            </button>
            {submittedSlip.reg.headTeacherEmail && (
              <a
                href={
                  emailDelivery.mailtoHref ||
                  (() => {
                    const draftMail = buildSchoolEmailDraft({
                      toEmail: submittedSlip.reg.headTeacherEmail,
                      schoolName: submittedSlip.reg.schoolName,
                      panchayatName: submittedSlip.reg.panchayatName,
                      coordinatorName: submittedSlip.reg.coordinatorName,
                      refCode: submittedSlip.reg.refCode,
                      stageTitle: 'Submission Copy',
                      status: submittedSlip.reg.status,
                      studentCount: submittedSlip.reg.studentCount,
                      extraAttachments: [{ pdfBase64: 'placeholder', filename: 'Individual-Forms.pdf' }],
                      isConvenorSubmission: true,
                    });
                    return buildMailtoHref(submittedSlip.reg.headTeacherEmail, draftMail.subject, draftMail.textBody);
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
              onClick={() => onNavigate('track', submittedSlip.reg.refCode)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-ochre-deep text-white text-sm font-semibold hover:bg-ochre-dark cursor-pointer"
            >
              Track Live Status
            </button>
            <button
              type="button"
              onClick={() => {
                setSubmittedSlip(null);
                setEmailDelivery({ status: 'idle', message: '' });
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-line bg-white text-ink text-sm font-semibold hover:bg-surface cursor-pointer"
            >
              <Plus className="size-4" />
              {hasAdminConsoleAccess ? 'Submit Another List' : 'Back to Sub-Division List'}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Step Indicator */}
          <div className="grid grid-cols-3 gap-2 sm:gap-4">
            {[
              { num: 1 as const, title: '01. Select Sub-Division' },
              { num: 2 as const, title: `02. Fill 1st & 2nd Qualifiers (${students.length})` },
              { num: 3 as const, title: '03. Preview & Submit' },
            ].map((item) => (
              <button
                key={item.num}
                type="button"
                onClick={() => {
                  if (item.num === 1) setStep(1);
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
                    উত্তর ২৪ পরগনার ৪টি মহকুমার (Barasat Sadar, Barrackpore, Basirhat, Bongaon) মধ্যে আপনার মহকুমা নির্বাচন করুন — সংশ্লিষ্ট মহকুমার হোস্ট সার্কেল (Host Circle) কর্তৃক প্রতিযোগীদের তথ্য পূরণ করা হবে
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
                      const gpClosed = Boolean(panchayatLocks[p.id]?.closed);
                      const circleCount = getCirclesForSubDivision(p.name).length;
                      const hasCoord = Boolean(p.convenorName?.trim());
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => selectPanchayatAndAutoFill(p.id, !(gpClosed && !hasAdminConsoleAccess))}
                          className={`p-4 rounded-xl border text-left transition-colors cursor-pointer space-y-2 flex flex-col justify-between ${
                            gpClosed && !hasAdminConsoleAccess
                              ? selected
                                ? 'bg-red-50 border-red-400 ring-1 ring-red-400 text-red-950'
                                : 'bg-red-50/50 border-red-200 hover:border-red-300 text-ink opacity-85'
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
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-red-700 bg-red-100 border border-red-200 px-1.5 py-0.5 rounded shrink-0">
                                  <Lock className="size-2.5" />
                                  Closed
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
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs font-semibold text-saffron hover:underline cursor-pointer shrink-0"
                >
                  Change Sub-Division
                </button>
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
                        setDraft(createEmptyStudent());
                        setStudentFormErrors([]);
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
                    <div className="flex items-start justify-between gap-2 mb-1.5">
                      <span className="block">
                        <span className="block text-sm font-semibold text-ink">
                          Banglarshiksha ID / PEN<span className="text-red-600 ml-0.5">*</span>
                        </span>
                        <span className="block text-xs text-ink-muted">বাংলার শিক্ষা আইডি</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setDraft((d) => ({ ...d, penId: 'NA' }))}
                        className="mt-0.5 px-2 py-0.5 rounded border border-saffron/40 bg-saffron-soft text-[11px] font-bold text-ochre-deep hover:bg-saffron hover:text-white transition-colors cursor-pointer shrink-0"
                      >
                        Write NA
                      </button>
                    </div>
                    <input
                      type="text"
                      value={draft.penId}
                      onChange={(e) => setDraft((d) => ({ ...d, penId: e.target.value }))}
                      placeholder="e.g. 20191108001234 or write NA"
                      maxLength={32}
                      className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono focus:outline-none focus:border-saffron"
                    />
                    <p className="text-[11px] text-ink-muted mt-1">
                      Mandatory — if unable to provide right now, type <strong className="font-mono text-ink">NA</strong>.
                    </p>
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
                    <FieldLabel en="Sub-Division Sports Position" bn="মহকুমা ক্রীড়ায় স্থান (১ম / ২য়)" required />
                    <div className="grid grid-cols-2 gap-2">
                      {(['1st', '2nd'] as const).map((pos) => (
                        <button
                          key={pos}
                          type="button"
                          onClick={() => setDraft((d) => ({ ...d, subDivisionPosition: pos }))}
                          className={`py-2 px-3 rounded-lg border text-sm font-bold transition-colors cursor-pointer ${
                            draft.subDivisionPosition === pos
                              ? pos === '1st'
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-ochre-deep text-white border-ochre-deep'
                              : 'bg-white text-ink border-line hover:bg-surface'
                          }`}
                        >
                          {pos === '1st' ? '1st Position (১ম)' : '2nd Position (২য়)'}
                        </button>
                      ))}
                    </div>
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
                          onClick={() =>
                            setDraft((d) => ({
                              ...d,
                              gender: g,
                              eventIds: d.eventIds.filter((eid) => {
                                const ev = portalConfig.events.find((item) => item.id === eid);
                                const slotKey = `${d.groupCode}__${g}__${eid}`;
                                const holders = takenEventSlotsForGp.get(slotKey) ?? [];
                                return (
                                  ev &&
                                  (ev.gender === 'Both' || ev.gender === g) &&
                                  holders.length < 2
                                );
                              }),
                            }))
                          }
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
                          onClick={() =>
                            setDraft((d) => ({
                              ...d,
                              groupCode: code,
                              eventIds: d.groupCode === code ? d.eventIds : [],
                            }))
                          }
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

                {/* Event Selection Checkboxes (Strict Group A/B/C Rules + Max 2 per Event: 1st & 2nd Position) */}
                <div className="pt-2 border-t border-line space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-ochre-deep">
                      Select Events — Group {draft.groupCode} ({draft.gender}) · {draft.subDivisionPosition || '1st'} Position *
                    </span>
                    <span className="text-xs font-semibold text-saffron">
                      {draft.groupCode === 'A'
                        ? 'Max 2 Track/Field OR Yoga only'
                        : 'Max 2 Track/Field OR Yoga OR Gymnastics'}
                    </span>
                  </div>
                  <div className="rounded-lg bg-surface border border-line px-3 py-2 text-xs text-ink-muted space-y-1">
                    <div>
                      <strong className="text-ochre-deep">Official Rule ({draft.gender}):</strong>{' '}
                      {getGroupEventRuleSummary(draft.groupCode)}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-line/70">
                      <span className="text-ink-muted">
                        <strong className="text-ochre-deep">2 Qualifiers Per Event ({activePanchayat.name} Sub-Division):</strong>{' '}
                        Strictly 1st Position and 2nd Position winners from Sub-Division Sports (2 slots per event) may be entered.
                      </span>
                      <span className="font-mono font-bold text-[11px] text-ochre-deep bg-white border border-line px-2 py-0.5 rounded shrink-0">
                        {activeGroupGenderSlotStats.assigned}/{activeGroupGenderSlotStats.total} Slots Filled · {activeGroupGenderSlotStats.remaining} Open
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {eventsForDraftGroup.map((ev) => {
                      const checked = draft.eventIds.includes(ev.id);
                      const slotKey = `${draft.groupCode}__${draft.gender}__${ev.id}`;
                      const slotHolders = takenEventSlotsForGp.get(slotKey) ?? [];
                      const isFull = slotHolders.length >= 2;
                      const ruleLockReason = getEventSelectionLockReason(
                        ev,
                        draft.eventIds,
                        draft.groupCode,
                        portalConfig.events
                      );
                      const gpLockReason = isFull
                        ? `Full (2/2) for ${activePanchayat.name} Sub-Division — ${slotHolders
                            .map((h) => `${h.position ? `${h.position}: ` : ''}${h.studentName}`)
                            .join(' & ')}`
                        : null;
                      const lockReason = gpLockReason || ruleLockReason;
                      const disabled = Boolean(lockReason) && !checked;
                      return (
                        <label
                          key={ev.id}
                          title={lockReason || undefined}
                          className={`flex items-start gap-2.5 p-3 rounded-lg border text-sm transition-colors ${
                            checked
                              ? 'bg-saffron-soft border-saffron text-ochre-deep cursor-pointer'
                              : isFull
                                ? 'bg-amber-50/70 border-amber-300/80 text-ink-muted opacity-80 cursor-not-allowed'
                                : disabled
                                  ? 'bg-surface/60 border-line/70 text-ink-muted opacity-60 cursor-not-allowed'
                                  : 'bg-white border-line hover:bg-surface cursor-pointer'
                          }`}
                        >
                          {isFull && !checked ? (
                            <Lock className="size-4 text-amber-800 shrink-0 mt-0.5" />
                          ) : (
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={disabled}
                              onChange={() => toggleDraftEvent(ev.id)}
                              className="mt-0.5 accent-saffron disabled:cursor-not-allowed"
                            />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2">
                              <span
                                className={`block font-semibold text-xs sm:text-sm leading-tight ${
                                  isFull && !checked ? 'line-through text-ink-muted' : ''
                                }`}
                              >
                                {ev.id === 'a-shuttle-race' ? `${ev.name} (Crouch / Normal Start)` : ev.name}
                              </span>
                              <span
                                className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                  isFull
                                    ? 'bg-amber-200/80 text-amber-950'
                                    : slotHolders.length === 1
                                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                      : 'bg-surface text-ink-muted'
                                }`}
                              >
                                {slotHolders.length}/2
                              </span>
                            </span>
                            <span className="block text-[11px] text-ink-muted">
                              {ev.nameBn} · {ev.scheduleTime}
                            </span>
                            {slotHolders.length > 0 && !checked ? (
                              <span className="block text-[10px] font-semibold text-amber-900 mt-1">
                                {isFull ? 'Full: ' : 'Filled: '}
                                {slotHolders
                                  .map((h) => `${h.position ? `${h.position} ` : ''}${h.studentName}`)
                                  .join(' · ')}
                                {!isFull && slotHolders[0].position
                                  ? ` (${slotHolders[0].position === '1st' ? '2nd' : '1st'} open)`
                                  : ''}
                              </span>
                            ) : disabled && ruleLockReason ? (
                              <span className="block text-[10px] font-semibold text-red-700 mt-0.5">
                                {ruleLockReason}
                              </span>
                            ) : null}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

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
                        {isAdmin ? (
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
                        ) : draftIsGymnasticsOnly ? (
                          <div className="rounded-lg bg-amber-50 border border-amber-300 p-3 space-y-2 text-amber-950">
                            <label className="flex items-start gap-2 cursor-pointer text-xs font-bold text-amber-950">
                              <input
                                type="checkbox"
                                checked={draft.extraordinaryOverride === 'gymnastics_pending'}
                                onChange={(e) =>
                                  setDraft((d) => ({
                                    ...d,
                                    extraordinaryOverride: e.target.checked ? 'gymnastics_pending' : 'none',
                                    extraordinaryReason: e.target.checked ? d.extraordinaryReason : '',
                                  }))
                                }
                                className="mt-0.5 accent-amber-700"
                              />
                              <span>
                                Circle Convenor Gymnastics Exception — Submit for District Admin Approval (Required before finalising the list)
                              </span>
                            </label>
                            <p className="text-[11px] text-amber-900 leading-relaxed">
                              Convenors may enter a DOB / Age Group exception <strong>strictly for Gymnastics only</strong>. This entry will remain marked <em>Pending District Admin Approval</em> and the submission cannot be finalised until District Admin approves it with remarks.
                            </p>
                            {draft.extraordinaryOverride === 'gymnastics_pending' && (
                              <div>
                                <label className="block text-[11px] font-semibold text-amber-950 mb-1">
                                  Convenor Remarks / Reason for Gymnastics Exception * (Required)
                                </label>
                                <textarea
                                  rows={2}
                                  maxLength={400}
                                  value={draft.extraordinaryReason || ''}
                                  onChange={(e) => setDraft((d) => ({ ...d, extraordinaryReason: e.target.value }))}
                                  placeholder="Explain why this Gymnastics participant is entered under this Age Group..."
                                  className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs text-ink focus:outline-none focus:border-saffron"
                                />
                              </div>
                            )}
                          </div>
                        ) : (
                          <p className="text-[11px] font-medium text-red-900 bg-white/80 border border-red-200 rounded-md px-3 py-2 leading-relaxed">
                            <strong>Policy Notice:</strong> Only <strong>District Admin</strong> can allow any Group or Date of Birth violation as an extraordinary case with remarks. Circle Convenors may enter a DOB/Group exception <strong>ONLY for Gymnastics</strong> (select only the Gymnastics event above), which requires District Admin approval before finalising the list.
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
                    onClick={handleSaveDraftStudent}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-ochre-deep text-white text-sm font-semibold hover:bg-ochre-dark transition-colors cursor-pointer"
                  >
                    <UserPlus className="size-4" />
                    {editingLocalId ? 'Update Participant' : 'Add Participant to List'}
                  </button>
                </div>
              </div>

              {/* Added Participants Table */}
              <div className="bg-white border border-line rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-bold text-ochre-deep">
                      Participants Added for {activePanchayat.name} ({students.length})
                    </h3>
                    <p className="text-xs text-ink-muted">
                      {enteredSchools.length} unique {enteredSchools.length === 1 ? 'school' : 'schools'} represented so far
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
                                  setDraft({
                                    ...s,
                                    subDivisionPosition: s.subDivisionPosition || '1st',
                                    circleName: s.circleName || '',
                                    extraordinaryOverride: s.extraordinaryOverride || 'none',
                                    extraordinaryReason: s.extraordinaryReason || '',
                                  });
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
                                onClick={() => {
                                  setStudents((prev) => prev.filter((item) => item.localId !== s.localId));
                                  if (editingLocalId === s.localId) {
                                    setEditingLocalId(null);
                                    setDraft(createEmptyStudent());
                                  }
                                }}
                                title="Remove participant"
                                className="inline-flex p-1.5 text-red-700 hover:text-red-900 cursor-pointer"
                              >
                                <Trash2 className="size-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="px-4 py-2 rounded-lg border border-line bg-white text-sm font-semibold text-ink hover:bg-surface cursor-pointer"
                  >
                    ← Back to Sub-Division
                  </button>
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
                  disabled={submitting}
                  onClick={() => void handleFinalSubmit()}
                  className="px-6 py-2.5 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Submitting List...' : 'Confirm & Submit Sub-Division List'}
                </button>
              </div>
            </div>
          )}
        </>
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
