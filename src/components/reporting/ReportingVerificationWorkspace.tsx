import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  BedDouble,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  DoorOpen,
  Edit3,
  KeyRound,
  Loader2,
  Lock,
  PackageCheck,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { compressStudentPhoto } from '../../lib/imageCompression';
import {
  ALL_OFFICIAL_DPSC_CIRCLES,
  DEFAULT_PANCHAYATS,
  formatDobSlash,
  formatTime24To12,
  generateAttendantPassCode,
  getCirclesForSubDivision,
  getCurrentTimeHHMM,
  normalizePenId,
  REPORTING_DAY_DATE_ISO,
  REPORTING_DAY_LABEL,
} from '../../data/defaults';
import type {
  AttendantRegistrationRecord,
  AttendantType,
  PanchayatId,
  PortalConfig,
  ReportingOfficerRole,
  RoomAllocationRecord,
  StudentCheckinRecord,
  StudentEntry,
  VerificationStatus,
} from '../../types/sports';

type WorkspaceSubTab = 'student_reporting' | 'attendants' | 'verification';

interface UniqueParticipantGroup {
  key: string;
  primary: StudentEntry;
  records: StudentEntry[];
  studentIds: string[];
  eventIds: string[];
  checkin?: StudentCheckinRecord;
  anyRegistered: boolean;
  allRegistered: boolean;
}

interface ReportingRowDraft {
  arrivalTime: string;
  roomAllocated: string;
  sportsKitDistributed: boolean;
  foodCouponDistributed: boolean;
  couponSerial: string;
  roomEntryAllowed: boolean;
}

interface VerifyRowDraft {
  nameVerified: boolean;
  fatherNameVerified: boolean;
  dobVerified: boolean;
  verificationStatus: VerificationStatus;
  verificationRemarks: string;
}

function getParticipantDedupKey(s: StudentEntry): string {
  const cleanPen = normalizePenId(s.penId);
  if (/^\d{14}$/.test(cleanPen)) {
    return `bsp:${s.panchayatId}:${cleanPen}`;
  }
  return `bio:${s.panchayatId}:${s.fullName.trim().toLowerCase()}:${(s.dob || '').trim()}:${(s.schoolName || '').trim().toLowerCase()}`;
}

interface ReportingVerificationWorkspaceProps {
  mode: 'officer' | 'admin';
  actorUid: string;
  actorName: string;
  actorRole: ReportingOfficerRole | 'admin';
  assignedSubDivision: 'ALL' | PanchayatId;
  students: StudentEntry[];
  checkins: StudentCheckinRecord[];
  attendants: AttendantRegistrationRecord[];
  roomAllocations: RoomAllocationRecord[];
  portalConfig: PortalConfig;
  onShowToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ReportingVerificationWorkspace({
  mode,
  actorUid,
  actorName,
  actorRole,
  assignedSubDivision,
  students,
  checkins,
  attendants,
  roomAllocations,
  portalConfig,
  onShowToast,
}: ReportingVerificationWorkspaceProps) {
  const canRegister = mode === 'admin' || actorRole === 'registrar' || actorRole === 'both';
  const canVerify = mode === 'admin' || actorRole === 'verifier' || actorRole === 'both';
  const canEditStudentIdentity = mode === 'admin';
  const canEditStudentPhoto = canRegister || canVerify;

  const defaultTab: WorkspaceSubTab = canRegister ? 'student_reporting' : 'verification';
  const [activeTab, setActiveTab] = useState<WorkspaceSubTab>(() => {
    try {
      const requested = window.sessionStorage.getItem('n24p_reporting_initial_tab');
      if (requested) {
        window.sessionStorage.removeItem('n24p_reporting_initial_tab');
        if (requested === 'verification' && canVerify) return 'verification';
        if (requested === 'student_reporting' && canRegister) return 'student_reporting';
      }
    } catch {
      // Ignore storage errors
    }
    return defaultTab;
  });

  const subDivisions = useMemo(
    () => (portalConfig.panchayats.length > 0 ? portalConfig.panchayats : DEFAULT_PANCHAYATS),
    [portalConfig.panchayats]
  );

  const availableSubDivisions = useMemo(() => {
    if (assignedSubDivision === 'ALL') return subDivisions;
    return subDivisions.filter((s) => s.id === assignedSubDivision);
  }, [assignedSubDivision, subDivisions]);

  const [selectedSubDiv, setSelectedSubDiv] = useState<string>(() =>
    assignedSubDivision !== 'ALL' ? assignedSubDivision : 'ALL'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'registered' | 'room_allowed'>('all');

  // Verification filters (default 'all' so selecting a Subdivision auto-populates unique participants immediately)
  const [verifyFilter, setVerifyFilter] = useState<'all' | 'registered_only' | 'pending_verify' | 'verified' | 'discrepancy'>(
    'all'
  );
  const [verifySearch, setVerifySearch] = useState('');

  // Selected single-participant keys (show details only after selecting from list)
  const [selectedReportingKey, setSelectedReportingKey] = useState<string>('');
  const [selectedVerifyKey, setSelectedVerifyKey] = useState<string>('');

  // Inline batch draft states (keyed by UniqueParticipantGroup.key)
  const [reportingDrafts, setReportingDrafts] = useState<Record<string, ReportingRowDraft>>({});
  const [savingReportingKey, setSavingReportingKey] = useState<string | null>(null);
  const [savingAllReporting, setSavingAllReporting] = useState(false);

  const [verifyDrafts, setVerifyDrafts] = useState<Record<string, VerifyRowDraft>>({});
  const [savingVerifyKey, setSavingVerifyKey] = useState<string | null>(null);
  const [savingAllVerify, setSavingAllVerify] = useState(false);

  // Check-in modal state
  const [checkinModalStudent, setCheckinModalStudent] = useState<StudentEntry | null>(null);
  const [arrivalTime, setArrivalTime] = useState(getCurrentTimeHHMM());
  const [roomAllocated, setRoomAllocated] = useState('');
  const [sportsKitDistributed, setSportsKitDistributed] = useState(true);
  const [kitDetails, setKitDetails] = useState('Tracksuit / Jersey & Chest Tag');
  const [foodCouponDistributed, setFoodCouponDistributed] = useState(true);
  const [couponSerial, setCouponSerial] = useState('');
  const [roomEntryAllowed, setRoomEntryAllowed] = useState(true);
  const [registrationRemarks, setRegistrationRemarks] = useState('');
  const [savingCheckin, setSavingCheckin] = useState(false);

  // Verification modal state
  const [verifyModalStudent, setVerifyModalStudent] = useState<StudentEntry | null>(null);
  const [nameVerified, setNameVerified] = useState(false);
  const [fatherNameVerified, setFatherNameVerified] = useState(false);
  const [dobVerified, setDobVerified] = useState(false);
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>('verified');
  const [verificationRemarks, setVerificationRemarks] = useState('');
  const [savingVerify, setSavingVerify] = useState(false);

  // Admin-only student identity edit inside Verification modal
  const [adminEditingIdentity, setAdminEditingIdentity] = useState(false);
  const [editFullName, setEditFullName] = useState('');
  const [editFatherName, setEditFatherName] = useState('');
  const [editDob, setEditDob] = useState('');
  const [editCorrectionNote, setEditCorrectionNote] = useState('');
  const [savingAdminEdit, setSavingAdminEdit] = useState(false);

  // Student photo upload / edit state (available to Verifiers, Registrars & Admin)
  const [updatingPhotoKey, setUpdatingPhotoKey] = useState<string | null>(null);

  // Attendant (Guest / Guardian / Teacher) form state
  const [attType, setAttType] = useState<AttendantType>('Teacher');
  const [attFullName, setAttFullName] = useState('');
  const [attPhone, setAttPhone] = useState('');
  const [attSubDivId, setAttSubDivId] = useState<string>(() =>
    assignedSubDivision !== 'ALL' ? assignedSubDivision : (subDivisions[0]?.id || 'ALL')
  );
  const [attCircle, setAttCircle] = useState('');
  const [attSchoolOrOrg, setAttSchoolOrOrg] = useState('');
  const [attLinkedStudent, setAttLinkedStudent] = useState('');
  const [attLinkedChest, setAttLinkedChest] = useState('');
  const [attStudentSearch, setAttStudentSearch] = useState('');
  const [attTaggedStudentKey, setAttTaggedStudentKey] = useState('');
  const [attArrivalTime, setAttArrivalTime] = useState(getCurrentTimeHHMM());
  const [attRoom, setAttRoom] = useState('');
  const [attFoodCoupon, setAttFoodCoupon] = useState(true);
  const [attCouponSerial, setAttCouponSerial] = useState('');
  const [attKitBadge, setAttKitBadge] = useState(true);
  const [attRoomEntry, setAttRoomEntry] = useState(false);
  const [attRemarks, setAttRemarks] = useState('');
  const [savingAttendant, setSavingAttendant] = useState(false);
  const [attSearch, setAttSearch] = useState('');
  const [attTypeFilter, setAttTypeFilter] = useState<'ALL' | AttendantType>('ALL');
  const [deletingAttId, setDeletingAttId] = useState<string | null>(null);

  const checkinMap = useMemo(() => {
    const map = new Map<string, StudentCheckinRecord>();
    checkins.forEach((c) => map.set(c.studentId, c));
    return map;
  }, [checkins]);

  const scopedStudents = useMemo(() => {
    return students
      .filter((s) => assignedSubDivision === 'ALL' || s.panchayatId === assignedSubDivision)
      .sort((a, b) => {
        const subCmp = a.panchayatName.localeCompare(b.panchayatName);
        if (subCmp !== 0) return subCmp;
        const cCmp = (a.circleName || '').localeCompare(b.circleName || '');
        if (cCmp !== 0) return cCmp;
        return a.fullName.localeCompare(b.fullName);
      });
  }, [students, assignedSubDivision]);

  const eventNameMap = useMemo(() => {
    const map = new Map<string, string>();
    (portalConfig.events || []).forEach((ev) => map.set(ev.id, ev.name));
    return map;
  }, [portalConfig.events]);

  // Deduplicate multi-event students so each unique participant appears ONCE with all linked records & events
  const uniqueParticipants = useMemo<UniqueParticipantGroup[]>(() => {
    const grouped = new Map<string, StudentEntry[]>();
    scopedStudents.forEach((s) => {
      const key = getParticipantDedupKey(s);
      const list = grouped.get(key) ?? [];
      list.push(s);
      grouped.set(key, list);
    });

    const out: UniqueParticipantGroup[] = [];
    grouped.forEach((records, key) => {
      const eventIdsSet = new Set<string>();
      records.forEach((r) => (r.eventIds || []).forEach((evId) => eventIdsSet.add(evId)));

      const checkinsForGroup = records
        .map((r) => checkinMap.get(r.id))
        .filter((c): c is StudentCheckinRecord => Boolean(c));

      const preferredCheckin =
        checkinsForGroup.find((c) => c.verificationStatus === 'verified') ||
        checkinsForGroup.find((c) => c.verificationStatus === 'discrepancy') ||
        checkinsForGroup.find((c) => c.registered) ||
        checkinsForGroup[0];

      const primary =
        records.find((r) => preferredCheckin && r.id === preferredCheckin.studentId) ||
        records.find((r) => Boolean(r.chestNumber)) ||
        records[0];

      const registeredCount = records.filter((r) => Boolean(checkinMap.get(r.id)?.registered)).length;

      out.push({
        key,
        primary,
        records,
        studentIds: records.map((r) => r.id),
        eventIds: Array.from(eventIdsSet),
        checkin: preferredCheckin,
        anyRegistered: registeredCount > 0,
        allRegistered: registeredCount === records.length && records.length > 0,
      });
    });

    return out.sort((a, b) => {
      const subCmp = a.primary.panchayatName.localeCompare(b.primary.panchayatName);
      if (subCmp !== 0) return subCmp;
      const cCmp = (a.primary.circleName || '').localeCompare(b.primary.circleName || '');
      if (cCmp !== 0) return cCmp;
      const chCmp = (a.primary.chestNumber || '').localeCompare(b.primary.chestNumber || '');
      if (chCmp !== 0 && a.primary.chestNumber && b.primary.chestNumber) return chCmp;
      return a.primary.fullName.localeCompare(b.primary.fullName);
    });
  }, [scopedStudents, checkinMap]);

  const groupByStudentId = useMemo(() => {
    const map = new Map<string, UniqueParticipantGroup>();
    uniqueParticipants.forEach((g) => {
      g.records.forEach((r) => map.set(r.id, g));
    });
    return map;
  }, [uniqueParticipants]);

  const filteredReportingGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return uniqueParticipants.filter((g) => {
      const s = g.primary;
      if (selectedSubDiv !== 'ALL' && s.panchayatId !== selectedSubDiv) return false;
      const c = g.checkin;
      if (statusFilter === 'pending' && c?.registered) return false;
      if (statusFilter === 'registered' && !c?.registered) return false;
      if (statusFilter === 'room_allowed' && !c?.roomEntryAllowed) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        (s.fatherName || '').toLowerCase().includes(q) ||
        s.schoolName.toLowerCase().includes(q) ||
        (s.circleName || '').toLowerCase().includes(q) ||
        (s.chestNumber || '').toLowerCase().includes(q) ||
        (s.penId || '').toLowerCase().includes(q) ||
        (c?.roomAllocated || '').toLowerCase().includes(q)
      );
    });
  }, [uniqueParticipants, selectedSubDiv, statusFilter, searchQuery]);

  const filteredVerificationGroups = useMemo(() => {
    const q = verifySearch.trim().toLowerCase();
    return uniqueParticipants.filter((g) => {
      const s = g.primary;
      if (selectedSubDiv !== 'ALL' && s.panchayatId !== selectedSubDiv) return false;
      const c = g.checkin;
      if (verifyFilter === 'registered_only' && !c?.registered) return false;
      if (verifyFilter === 'verified' && c?.verificationStatus !== 'verified') return false;
      if (verifyFilter === 'discrepancy' && c?.verificationStatus !== 'discrepancy') return false;
      if (verifyFilter === 'pending_verify' && c?.verificationStatus && c.verificationStatus !== 'pending') return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        (s.fatherName || '').toLowerCase().includes(q) ||
        s.schoolName.toLowerCase().includes(q) ||
        (s.circleName || '').toLowerCase().includes(q) ||
        (s.chestNumber || '').toLowerCase().includes(q) ||
        (s.penId || '').toLowerCase().includes(q) ||
        (c?.verifiedByName || '').toLowerCase().includes(q)
      );
    });
  }, [uniqueParticipants, selectedSubDiv, verifyFilter, verifySearch]);

  const filteredAttendants = useMemo(() => {
    const q = attSearch.trim().toLowerCase();
    return attendants.filter((a) => {
      if (assignedSubDivision !== 'ALL' && a.subDivisionId !== 'ALL' && a.subDivisionId !== assignedSubDivision) {
        return false;
      }
      if (selectedSubDiv !== 'ALL' && a.subDivisionId !== 'ALL' && a.subDivisionId !== selectedSubDiv) {
        return false;
      }
      if (attTypeFilter !== 'ALL' && a.attendantType !== attTypeFilter) return false;
      if (!q) return true;
      return (
        a.fullName.toLowerCase().includes(q) ||
        a.passCode.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q) ||
        a.schoolOrOrg.toLowerCase().includes(q) ||
        a.roomAllocated.toLowerCase().includes(q) ||
        a.linkedStudentName.toLowerCase().includes(q)
      );
    });
  }, [attendants, assignedSubDivision, selectedSubDiv, attTypeFilter, attSearch]);

  const stats = useMemo(() => {
    const base = selectedSubDiv === 'ALL'
      ? uniqueParticipants
      : uniqueParticipants.filter((g) => g.primary.panchayatId === selectedSubDiv);
    let registered = 0;
    let kits = 0;
    let coupons = 0;
    let roomAllowed = 0;
    let verified = 0;
    let discrepancy = 0;
    let rawEvents = 0;
    base.forEach((g) => {
      rawEvents += g.records.length;
      const c = g.checkin;
      if (c?.registered) registered += 1;
      if (c?.sportsKitDistributed) kits += 1;
      if (c?.foodCouponDistributed) coupons += 1;
      if (c?.roomEntryAllowed) roomAllowed += 1;
      if (c?.verificationStatus === 'verified') verified += 1;
      if (c?.verificationStatus === 'discrepancy') discrepancy += 1;
    });
    return { total: base.length, rawEvents, registered, kits, coupons, roomAllowed, verified, discrepancy };
  }, [uniqueParticipants, selectedSubDiv]);

  const roomOptionsForSubDiv = (subDivId: string) => {
    return roomAllocations.filter(
      (r) => r.subDivisionId === 'ALL' || r.subDivisionId === subDivId
    );
  };

  const getBaseReportingDraft = (g: UniqueParticipantGroup): ReportingRowDraft => ({
    arrivalTime: g.checkin?.arrivalTime || '',
    roomAllocated: g.checkin?.roomAllocated || '',
    sportsKitDistributed: g.checkin ? g.checkin.sportsKitDistributed : false,
    foodCouponDistributed: g.checkin ? g.checkin.foodCouponDistributed : false,
    couponSerial: g.checkin?.couponSerial || '',
    roomEntryAllowed: g.checkin ? g.checkin.roomEntryAllowed : false,
  });

  const getReportingDraft = (g: UniqueParticipantGroup): ReportingRowDraft =>
    reportingDrafts[g.key] ?? getBaseReportingDraft(g);

  const updateReportingDraft = (g: UniqueParticipantGroup, patch: Partial<ReportingRowDraft>) => {
    setReportingDrafts((prev) => ({
      ...prev,
      [g.key]: { ...(prev[g.key] ?? getBaseReportingDraft(g)), ...patch },
    }));
  };

  const getBaseVerifyDraft = (g: UniqueParticipantGroup): VerifyRowDraft => ({
    nameVerified: g.checkin ? g.checkin.nameVerified : false,
    fatherNameVerified: g.checkin ? g.checkin.fatherNameVerified : false,
    dobVerified: g.checkin ? g.checkin.dobVerified : false,
    verificationStatus: g.checkin?.verificationStatus || 'pending',
    verificationRemarks: g.checkin?.verificationRemarks || '',
  });

  const getVerifyDraft = (g: UniqueParticipantGroup): VerifyRowDraft =>
    verifyDrafts[g.key] ?? getBaseVerifyDraft(g);

  const updateVerifyDraft = (g: UniqueParticipantGroup, patch: Partial<VerifyRowDraft>) => {
    setVerifyDrafts((prev) => {
      const current = prev[g.key] ?? getBaseVerifyDraft(g);
      const next: VerifyRowDraft = { ...current, ...patch };
      // If all 3 checkboxes are ticked and status is still pending, auto-suggest 'verified'
      if (
        patch.verificationStatus === undefined &&
        next.nameVerified &&
        next.fatherNameVerified &&
        next.dobVerified &&
        next.verificationStatus === 'pending'
      ) {
        next.verificationStatus = 'verified';
      }
      return { ...prev, [g.key]: next };
    });
  };

  const dirtyReportingGroups = useMemo(
    () => uniqueParticipants.filter((g) => Boolean(reportingDrafts[g.key])),
    [uniqueParticipants, reportingDrafts]
  );

  const dirtyVerifyGroups = useMemo(
    () => uniqueParticipants.filter((g) => Boolean(verifyDrafts[g.key])),
    [uniqueParticipants, verifyDrafts]
  );

  const commitReportingGroups = async (
    items: Array<{
      group: UniqueParticipantGroup;
      draft: ReportingRowDraft;
      kitDetails?: string;
      registrationRemarks?: string;
    }>
  ) => {
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    items.forEach(({ group, draft, kitDetails: customKitDetails, registrationRemarks: customRemarks }) => {
      const finalArrival = (draft.arrivalTime || getCurrentTimeHHMM()).trim().slice(0, 24);
      const finalRoom = draft.roomAllocated.trim().slice(0, 100);
      const finalCouponSerial = draft.foodCouponDistributed ? draft.couponSerial.trim().slice(0, 60) : '';
      group.records.forEach((stu) => {
        const existing = checkinMap.get(stu.id);
        const ref = doc(db, 'studentCheckins', stu.id);
        const finalKitDetails = draft.sportsKitDistributed
          ? (customKitDetails ?? existing?.kitDetails ?? 'Sports Kit & Participant Tag').trim().slice(0, 120)
          : '';
        const finalRemarks = (customRemarks ?? existing?.registrationRemarks ?? '').trim().slice(0, 300);
        if (existing) {
          ops.push((batch) =>
            batch.update(ref, {
              reportingDate: REPORTING_DAY_DATE_ISO,
              registered: true,
              arrivalTime: finalArrival,
              roomAllocated: finalRoom,
              sportsKitDistributed: draft.sportsKitDistributed,
              kitDetails: finalKitDetails,
              foodCouponDistributed: draft.foodCouponDistributed,
              couponSerial: finalCouponSerial,
              roomEntryAllowed: draft.roomEntryAllowed,
              registrationRemarks: finalRemarks,
              registeredByUid: actorUid,
              registeredByName: actorName.trim().slice(0, 120),
              registeredAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        } else {
          ops.push((batch) =>
            batch.set(ref, {
              studentId: stu.id,
              registrationId: stu.registrationId || 'direct',
              refCode: stu.refCode || 'N24P',
              panchayatId: stu.panchayatId,
              panchayatName: stu.panchayatName,
              circleName: (stu.circleName || '').slice(0, 100),
              schoolName: (stu.schoolName || '').slice(0, 160),
              fullName: stu.fullName.slice(0, 120),
              fatherName: (stu.fatherName || '').slice(0, 120),
              dob: (stu.dob || '').slice(0, 20),
              className: (stu.className || '').slice(0, 32),
              gender: stu.gender,
              groupCode: stu.groupCode,
              chestNumber: (stu.chestNumber || '').slice(0, 24),
              penId: (stu.penId || '').slice(0, 40),
              reportingDate: REPORTING_DAY_DATE_ISO,
              registered: true,
              arrivalTime: finalArrival,
              roomAllocated: finalRoom,
              sportsKitDistributed: draft.sportsKitDistributed,
              kitDetails: finalKitDetails,
              foodCouponDistributed: draft.foodCouponDistributed,
              couponSerial: finalCouponSerial,
              roomEntryAllowed: draft.roomEntryAllowed,
              registrationRemarks: finalRemarks,
              registeredByUid: actorUid,
              registeredByName: actorName.trim().slice(0, 120),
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
            })
          );
        }
      });
    });

    const CHUNK_SIZE = 250;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      ops.slice(i, i + CHUNK_SIZE).forEach((fn) => fn(batch));
      await batch.commit();
    }
  };

  const handleSaveInlineReportingRow = async (g: UniqueParticipantGroup) => {
    if (!canRegister) return;
    const draft = getReportingDraft(g);
    if (draft.roomEntryAllowed && !draft.roomAllocated.trim()) {
      onShowToast('error', `Select/enter an allotted room for ${g.primary.fullName} before allowing Room Entry.`);
      return;
    }
    setSavingReportingKey(g.key);
    try {
      await commitReportingGroups([{ group: g, draft }]);
      setReportingDrafts((prev) => {
        const next = { ...prev };
        delete next[g.key];
        return next;
      });
      onShowToast(
        'success',
        `Saved reporting for ${g.primary.fullName}${g.records.length > 1 ? ` (${g.records.length} event entries synced)` : ''}.`
      );
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Unable to save reporting entry.');
    } finally {
      setSavingReportingKey(null);
    }
  };

  const handleSaveAllReportingRows = async () => {
    if (!canRegister || dirtyReportingGroups.length === 0) return;
    const missingRoom = dirtyReportingGroups.find((g) => {
      const d = getReportingDraft(g);
      return d.roomEntryAllowed && !d.roomAllocated.trim();
    });
    if (missingRoom) {
      onShowToast('error', `Allotted room required before enabling Room Entry for ${missingRoom.primary.fullName}.`);
      return;
    }
    setSavingAllReporting(true);
    try {
      const items = dirtyReportingGroups.map((group) => ({ group, draft: getReportingDraft(group) }));
      await commitReportingGroups(items);
      setReportingDrafts({});
      onShowToast('success', `Saved reporting details for ${items.length} unique participant(s).`);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Unable to save batch reporting entries.');
    } finally {
      setSavingAllReporting(false);
    }
  };

  const commitVerifyGroups = async (
    items: Array<{ group: UniqueParticipantGroup; draft: VerifyRowDraft }>
  ) => {
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    items.forEach(({ group, draft }) => {
      group.records.forEach((stu) => {
        const existing = checkinMap.get(stu.id);
        const ref = doc(db, 'studentCheckins', stu.id);
        if (existing) {
          if (!existing.registered && mode !== 'admin') return;
          ops.push((batch) =>
            batch.update(ref, {
              verificationStatus: draft.verificationStatus,
              nameVerified: draft.nameVerified,
              fatherNameVerified: draft.fatherNameVerified,
              dobVerified: draft.dobVerified,
              verificationRemarks: draft.verificationRemarks.trim().slice(0, 300),
              verifiedByUid: actorUid,
              verifiedByName: actorName.trim().slice(0, 120),
              verifiedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        } else if (mode === 'admin') {
          ops.push((batch) =>
            batch.set(ref, {
              studentId: stu.id,
              registrationId: stu.registrationId || 'direct',
              refCode: stu.refCode || 'N24P',
              panchayatId: stu.panchayatId,
              panchayatName: stu.panchayatName,
              circleName: (stu.circleName || '').slice(0, 100),
              schoolName: (stu.schoolName || '').slice(0, 160),
              fullName: stu.fullName.slice(0, 120),
              fatherName: (stu.fatherName || '').slice(0, 120),
              dob: (stu.dob || '').slice(0, 20),
              className: (stu.className || '').slice(0, 32),
              gender: stu.gender,
              groupCode: stu.groupCode,
              chestNumber: (stu.chestNumber || '').slice(0, 24),
              penId: (stu.penId || '').slice(0, 40),
              reportingDate: REPORTING_DAY_DATE_ISO,
              registered: true,
              arrivalTime: getCurrentTimeHHMM(),
              roomAllocated: '',
              sportsKitDistributed: false,
              kitDetails: '',
              foodCouponDistributed: false,
              couponSerial: '',
              roomEntryAllowed: false,
              registrationRemarks: 'Auto-checked-in during Admin verification',
              registeredByUid: actorUid,
              registeredByName: actorName.trim().slice(0, 120),
              registeredAt: serverTimestamp(),
              verificationStatus: draft.verificationStatus,
              nameVerified: draft.nameVerified,
              fatherNameVerified: draft.fatherNameVerified,
              dobVerified: draft.dobVerified,
              verificationRemarks: draft.verificationRemarks.trim().slice(0, 300),
              verifiedByUid: actorUid,
              verifiedByName: actorName.trim().slice(0, 120),
              verifiedAt: serverTimestamp(),
              adminCorrectionNote: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        }
      });
    });

    if (ops.length === 0) {
      throw new Error('Selected participant(s) must complete Reporting Desk check-in before verification.');
    }

    const CHUNK_SIZE = 250;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      ops.slice(i, i + CHUNK_SIZE).forEach((fn) => fn(batch));
      await batch.commit();
    }
  };

  const handleSaveInlineVerifyRow = async (g: UniqueParticipantGroup) => {
    if (!canVerify) return;
    if (!g.anyRegistered && mode !== 'admin') {
      onShowToast('error', 'Student must complete Reporting Desk check-in before document verification.');
      return;
    }
    const draft = getVerifyDraft(g);
    if (draft.verificationStatus === 'verified' && (!draft.nameVerified || !draft.fatherNameVerified || !draft.dobVerified)) {
      onShowToast(
        'error',
        `Check all 3 boxes (Name, Father's Name, DOB) before marking ${g.primary.fullName} Verified.`
      );
      return;
    }
    setSavingVerifyKey(g.key);
    try {
      await commitVerifyGroups([{ group: g, draft }]);
      setVerifyDrafts((prev) => {
        const next = { ...prev };
        delete next[g.key];
        return next;
      });
      onShowToast(
        'success',
        `${g.primary.fullName}: ${draft.verificationStatus.toUpperCase()}${g.records.length > 1 ? ` (${g.records.length} event entries synced)` : ''}.`
      );
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Unable to save verification.');
    } finally {
      setSavingVerifyKey(null);
    }
  };

  const handleSaveAllVerifyRows = async () => {
    if (!canVerify || dirtyVerifyGroups.length === 0) return;
    const incomplete = dirtyVerifyGroups.find((g) => {
      const d = getVerifyDraft(g);
      return d.verificationStatus === 'verified' && (!d.nameVerified || !d.fatherNameVerified || !d.dobVerified);
    });
    if (incomplete) {
      onShowToast(
        'error',
        `Complete all 3 checkboxes (Name, Father's Name, DOB) before marking ${incomplete.primary.fullName} Verified.`
      );
      return;
    }
    setSavingAllVerify(true);
    try {
      const items = dirtyVerifyGroups.map((group) => ({ group, draft: getVerifyDraft(group) }));
      await commitVerifyGroups(items);
      setVerifyDrafts({});
      onShowToast('success', `Saved document verification for ${items.length} unique participant(s).`);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Unable to save batch verification.');
    } finally {
      setSavingAllVerify(false);
    }
  };

  const openCheckinModal = (student: StudentEntry) => {
    const existing = checkinMap.get(student.id);
    const matchingRooms = roomOptionsForSubDiv(student.panchayatId);
    const suggestedRoom =
      existing?.roomAllocated ||
      (matchingRooms.length > 0
        ? `${matchingRooms[0].buildingOrBlock} - Room ${matchingRooms[0].roomNumber}`
        : '');

    setCheckinModalStudent(student);
    setArrivalTime(existing?.arrivalTime || getCurrentTimeHHMM());
    setRoomAllocated(suggestedRoom);
    setSportsKitDistributed(existing ? existing.sportsKitDistributed : true);
    setKitDetails(existing?.kitDetails || 'Sports Kit & Participant Tag');
    setFoodCouponDistributed(existing ? existing.foodCouponDistributed : true);
    setCouponSerial(existing?.couponSerial || '');
    setRoomEntryAllowed(existing ? existing.roomEntryAllowed : Boolean(suggestedRoom));
    setRegistrationRemarks(existing?.registrationRemarks || '');
  };

  const handleSaveStudentCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkinModalStudent || !canRegister) return;
    if (!arrivalTime.trim()) {
      onShowToast('error', 'Please record the student arrival time.');
      return;
    }
    if (roomEntryAllowed && !roomAllocated.trim()) {
      onShowToast('error', 'Allocate a Room before allowing Room Entry.');
      return;
    }

    setSavingCheckin(true);
    try {
      const student = checkinModalStudent;
      const group = groupByStudentId.get(student.id) ?? {
        key: getParticipantDedupKey(student),
        primary: student,
        records: [student],
        studentIds: [student.id],
        eventIds: student.eventIds || [],
        checkin: checkinMap.get(student.id),
        anyRegistered: Boolean(checkinMap.get(student.id)?.registered),
        allRegistered: Boolean(checkinMap.get(student.id)?.registered),
      };
      await commitReportingGroups([
        {
          group,
          draft: {
            arrivalTime,
            roomAllocated,
            sportsKitDistributed,
            foodCouponDistributed,
            couponSerial,
            roomEntryAllowed,
          },
          kitDetails,
          registrationRemarks,
        },
      ]);
      setReportingDrafts((prev) => {
        const next = { ...prev };
        delete next[group.key];
        return next;
      });
      onShowToast(
        'success',
        `${student.fullName} registered for ${REPORTING_DAY_LABEL}${roomEntryAllowed ? ' — Room Entry Allowed.' : '.'}${group.records.length > 1 ? ` (${group.records.length} events synced)` : ''}`
      );
      setCheckinModalStudent(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save student check-in.';
      onShowToast('error', msg);
    } finally {
      setSavingCheckin(false);
    }
  };

  const openVerifyModal = (student: StudentEntry) => {
    const group = groupByStudentId.get(student.id);
    const existing = group?.checkin ?? checkinMap.get(student.id);
    setVerifyModalStudent(student);
    setNameVerified(existing ? existing.nameVerified : true);
    setFatherNameVerified(existing ? existing.fatherNameVerified : true);
    setDobVerified(existing ? existing.dobVerified : true);
    setVerificationStatus(
      existing && existing.verificationStatus !== 'pending' ? existing.verificationStatus : 'verified'
    );
    setVerificationRemarks(existing?.verificationRemarks || '');
    setAdminEditingIdentity(false);
    setEditFullName(student.fullName);
    setEditFatherName(student.fatherName || '');
    setEditDob(student.dob || '');
    setEditCorrectionNote(existing?.adminCorrectionNote || '');
  };

  const handleSaveVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyModalStudent || !canVerify) return;
    const student = verifyModalStudent;
    const group = groupByStudentId.get(student.id) ?? {
      key: getParticipantDedupKey(student),
      primary: student,
      records: [student],
      studentIds: [student.id],
      eventIds: student.eventIds || [],
      checkin: checkinMap.get(student.id),
      anyRegistered: Boolean(checkinMap.get(student.id)?.registered),
      allRegistered: Boolean(checkinMap.get(student.id)?.registered),
    };

    if (!group.anyRegistered && mode !== 'admin') {
      onShowToast('error', 'Student must complete Reporting Desk registration before document verification.');
      return;
    }

    if (verificationStatus === 'verified' && (!nameVerified || !fatherNameVerified || !dobVerified)) {
      onShowToast(
        'error',
        'Please confirm all 3 checkboxes (Name, Father’s Name, and Date of Birth) before marking Verified, or choose Flag Discrepancy.'
      );
      return;
    }

    setSavingVerify(true);
    try {
      await commitVerifyGroups([
        {
          group,
          draft: {
            nameVerified,
            fatherNameVerified,
            dobVerified,
            verificationStatus,
            verificationRemarks,
          },
        },
      ]);
      setVerifyDrafts((prev) => {
        const next = { ...prev };
        delete next[group.key];
        return next;
      });
      onShowToast(
        'success',
        verificationStatus === 'verified'
          ? `${student.fullName} verified by ${actorName}.${group.records.length > 1 ? ` (${group.records.length} events synced)` : ''}`
          : `Discrepancy logged for ${student.fullName} by ${actorName}.`
      );
      setVerifyModalStudent(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save verification status.';
      onShowToast('error', msg);
    } finally {
      setSavingVerify(false);
    }
  };

  const handleAdminUpdateIdentity = async () => {
    if (!verifyModalStudent || !canEditStudentIdentity) return;
    const cleanName = editFullName.trim();
    const cleanFather = editFatherName.trim();
    const cleanDob = editDob.trim();
    if (cleanName.length < 2) {
      onShowToast('error', 'Student Name must be at least 2 characters.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDob)) {
      onShowToast('error', 'Enter a valid Date of Birth (YYYY-MM-DD).');
      return;
    }

    setSavingAdminEdit(true);
    try {
      const student = verifyModalStudent;
      const existing = checkinMap.get(student.id);
      const batch = writeBatch(db);
      const correctionLog =
        editCorrectionNote.trim() ||
        `Edited by ${actorName}: Name=${cleanName}, Father=${cleanFather}, DOB=${formatDobSlash(cleanDob)}`;

      batch.update(doc(db, 'students', student.id), {
        fullName: cleanName.slice(0, 120),
        fatherName: cleanFather.slice(0, 120),
        dob: cleanDob,
        updatedAt: serverTimestamp(),
      });

      if (existing) {
        batch.update(doc(db, 'studentCheckins', student.id), {
          fullName: cleanName.slice(0, 120),
          fatherName: cleanFather.slice(0, 120),
          dob: cleanDob,
          adminCorrectionNote: correctionLog.slice(0, 300),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setVerifyModalStudent({
        ...student,
        fullName: cleanName,
        fatherName: cleanFather,
        dob: cleanDob,
      });
      setAdminEditingIdentity(false);
      onShowToast('success', 'Student Name, Father’s Name & DOB updated by Admin.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update student identity.';
      onShowToast('error', msg);
    } finally {
      setSavingAdminEdit(false);
    }
  };

  const resolveParticipantGroup = (student: StudentEntry): UniqueParticipantGroup => {
    return (
      groupByStudentId.get(student.id) ?? {
        key: getParticipantDedupKey(student),
        primary: student,
        records: [student],
        studentIds: [student.id],
        eventIds: student.eventIds || [],
        checkin: checkinMap.get(student.id),
        anyRegistered: Boolean(checkinMap.get(student.id)?.registered),
        allRegistered: Boolean(checkinMap.get(student.id)?.registered),
      }
    );
  };

  const handleUploadParticipantPhoto = async (group: UniqueParticipantGroup, file: File) => {
    if (!canEditStudentPhoto) return;
    if (assignedSubDivision !== 'ALL' && group.primary.panchayatId !== assignedSubDivision) {
      onShowToast('error', 'You can only update photos for participants in your assigned Sub-Division.');
      return;
    }

    setUpdatingPhotoKey(group.key);
    try {
      const compressed = await compressStudentPhoto(file);
      const batch = writeBatch(db);
      group.records.forEach((stu) => {
        batch.update(doc(db, 'students', stu.id), {
          photoDataUrl: compressed.dataUrl,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();

      const updatedIds = new Set(group.records.map((r) => r.id));
      setCheckinModalStudent((prev) =>
        prev && updatedIds.has(prev.id) ? { ...prev, photoDataUrl: compressed.dataUrl } : prev
      );
      setVerifyModalStudent((prev) =>
        prev && updatedIds.has(prev.id) ? { ...prev, photoDataUrl: compressed.dataUrl } : prev
      );

      const syncSuffix = group.records.length > 1 ? ` (${group.records.length} event records synced)` : '';
      onShowToast(
        'success',
        `Photo saved for ${group.primary.fullName} (${compressed.approxKb} KB)${syncSuffix}.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to upload participant photo.';
      onShowToast('error', msg);
    } finally {
      setUpdatingPhotoKey(null);
    }
  };

  const handleRemoveParticipantPhoto = async (group: UniqueParticipantGroup) => {
    if (!canEditStudentPhoto) return;
    if (assignedSubDivision !== 'ALL' && group.primary.panchayatId !== assignedSubDivision) {
      onShowToast('error', 'You can only edit photos for participants in your assigned Sub-Division.');
      return;
    }

    setUpdatingPhotoKey(group.key);
    try {
      const batch = writeBatch(db);
      group.records.forEach((stu) => {
        batch.update(doc(db, 'students', stu.id), {
          photoDataUrl: '',
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();

      const updatedIds = new Set(group.records.map((r) => r.id));
      setCheckinModalStudent((prev) =>
        prev && updatedIds.has(prev.id) ? { ...prev, photoDataUrl: '' } : prev
      );
      setVerifyModalStudent((prev) =>
        prev && updatedIds.has(prev.id) ? { ...prev, photoDataUrl: '' } : prev
      );

      onShowToast('success', `Photo removed for ${group.primary.fullName}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to remove participant photo.';
      onShowToast('error', msg);
    } finally {
      setUpdatingPhotoKey(null);
    }
  };

  const renderParticipantPhotoControl = (
    group: UniqueParticipantGroup,
    photoUrl: string | undefined,
    accent: 'saffron' | 'emerald',
    scope: 'reporting-card' | 'reporting-modal' | 'verify-card' | 'verify-modal'
  ) => {
    const isBusy = updatingPhotoKey === group.key;
    const hasPhoto = Boolean(photoUrl);
    const inputId = `photo-upload-${scope}-${group.key.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const btnTone =
      accent === 'emerald'
        ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
        : 'bg-saffron-soft text-ochre-deep border-saffron/30 hover:bg-saffron hover:text-white';
    const placeholderTone =
      accent === 'emerald' ? 'bg-emerald-50 text-emerald-800' : 'bg-saffron-soft text-ochre-deep';

    return (
      <div className="flex flex-col items-center gap-1.5 shrink-0">
        <div className="relative">
          {hasPhoto ? (
            <img
              src={photoUrl}
              alt={group.primary.fullName}
              className="size-16 sm:size-20 rounded-xl object-cover border border-line bg-white shadow-sm"
            />
          ) : (
            <div
              className={`size-16 sm:size-20 rounded-xl ${placeholderTone} font-extrabold text-lg flex items-center justify-center border border-line`}
            >
              {group.primary.fullName.slice(0, 2).toUpperCase()}
            </div>
          )}
          {isBusy && (
            <div className="absolute inset-0 rounded-xl bg-white/80 flex items-center justify-center">
              <Loader2 className="size-5 animate-spin text-ochre-deep" />
            </div>
          )}
        </div>
        {canEditStudentPhoto && (
          <div className="flex items-center gap-1">
            <input
              id={inputId}
              type="file"
              accept="image/*"
              disabled={isBusy}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) {
                  void handleUploadParticipantPhoto(group, file);
                }
              }}
            />
            <label
              htmlFor={inputId}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold transition-colors whitespace-nowrap ${
                isBusy ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
              } ${btnTone}`}
              title={hasPhoto ? 'Change student photo' : 'Upload student photo'}
            >
              <Camera className="size-3" />
              {isBusy ? 'Saving…' : hasPhoto ? 'Edit Photo' : 'Upload Photo'}
            </label>
            {hasPhoto && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleRemoveParticipantPhoto(group)}
                className="p-1 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                title="Remove student photo"
                aria-label={`Remove photo for ${group.primary.fullName}`}
              >
                <Trash2 className="size-3" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const handleRegisterAttendant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canRegister) return;
    if (attFullName.trim().length < 2) {
      onShowToast('error', 'Enter the Guest / Guardian / Teacher full name.');
      return;
    }
    if (attRoomEntry && !attRoom.trim()) {
      onShowToast('error', 'Specify a Room Allocation before allowing Room Entry.');
      return;
    }

    setSavingAttendant(true);
    try {
      const subObj = subDivisions.find((s) => s.id === attSubDivId);
      const passCode = generateAttendantPassCode(attType);
      const docRef = doc(collection(db, 'attendantRegistrations'));

      await setDoc(docRef, {
        passCode,
        attendantType: attType,
        fullName: attFullName.trim().slice(0, 120),
        phone: attPhone.trim().slice(0, 24),
        subDivisionId: attSubDivId || 'ALL',
        subDivisionName: subObj ? subObj.name : 'All / District Guest',
        circleName: attCircle.trim().slice(0, 100),
        schoolOrOrg: attSchoolOrOrg.trim().slice(0, 160),
        linkedStudentName: attLinkedStudent.trim().slice(0, 120),
        linkedStudentChest: attLinkedChest.trim().slice(0, 24),
        reportingDate: REPORTING_DAY_DATE_ISO,
        arrivalTime: (attArrivalTime || getCurrentTimeHHMM()).trim().slice(0, 24),
        roomAllocated: attRoom.trim().slice(0, 100),
        foodCouponDistributed: attFoodCoupon,
        couponSerial: attFoodCoupon ? attCouponSerial.trim().slice(0, 60) : '',
        kitOrBadgeIssued: attKitBadge,
        roomEntryAllowed: attRoomEntry,
        remarks: attRemarks.trim().slice(0, 300),
        registeredByUid: actorUid,
        registeredByName: actorName.trim().slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      onShowToast('success', `${attType} ${attFullName.trim()} registered (Pass: ${passCode}).`);
      setAttFullName('');
      setAttPhone('');
      setAttSchoolOrOrg('');
      setAttLinkedStudent('');
      setAttLinkedChest('');
      setAttStudentSearch('');
      setAttTaggedStudentKey('');
      setAttArrivalTime(getCurrentTimeHHMM());
      setAttCouponSerial('');
      setAttRoomEntry(false);
      setAttRemarks('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to register attendant.';
      onShowToast('error', msg);
    } finally {
      setSavingAttendant(false);
    }
  };

  const handleToggleAttendantRoomEntry = async (att: AttendantRegistrationRecord) => {
    if (!canRegister) return;
    try {
      await updateDoc(doc(db, 'attendantRegistrations', att.id), {
        roomEntryAllowed: !att.roomEntryAllowed,
        registeredByUid: actorUid,
        registeredByName: actorName.trim().slice(0, 120),
        updatedAt: serverTimestamp(),
      });
      onShowToast(
        'success',
        `${att.fullName}: Room Entry ${!att.roomEntryAllowed ? 'Allowed' : 'Revoked'}.`
      );
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Unable to update room entry.');
    }
  };

  const handleDeleteAttendant = async (att: AttendantRegistrationRecord) => {
    if (mode !== 'admin') return;
    setDeletingAttId(att.id);
    try {
      await deleteDoc(doc(db, 'attendantRegistrations', att.id));
      onShowToast('success', `Deleted attendant record for ${att.fullName}.`);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Unable to delete record.');
    } finally {
      setDeletingAttId(null);
    }
  };

  const attendantCircles = useMemo(() => {
    if (attSubDivId === 'ALL') return [...ALL_OFFICIAL_DPSC_CIRCLES];
    const specific = getCirclesForSubDivision(attSubDivId);
    return specific.length > 0 ? specific : [...ALL_OFFICIAL_DPSC_CIRCLES];
  }, [attSubDivId]);

  const isGuardianOrGuide = attType === 'Guardian' || attType === 'Teacher';

  const selectedReportingGroup = useMemo(
    () => filteredReportingGroups.find((g) => g.key === selectedReportingKey) || null,
    [filteredReportingGroups, selectedReportingKey]
  );

  const selectedVerifyGroup = useMemo(
    () => filteredVerificationGroups.find((g) => g.key === selectedVerifyKey) || null,
    [filteredVerificationGroups, selectedVerifyKey]
  );

  const taggableStudentsForAttendant = useMemo(() => {
    const q = attStudentSearch.trim().toLowerCase();
    return uniqueParticipants.filter((g) => {
      if (selectedSubDiv !== 'ALL' && g.primary.panchayatId !== selectedSubDiv) return false;
      if (!q) return true;
      const s = g.primary;
      return (
        s.fullName.toLowerCase().includes(q) ||
        (s.chestNumber || '').toLowerCase().includes(q) ||
        s.schoolName.toLowerCase().includes(q) ||
        (s.panchayatName || '').toLowerCase().includes(q) ||
        (s.circleName || '').toLowerCase().includes(q) ||
        (s.penId || '').toLowerCase().includes(q)
      );
    });
  }, [uniqueParticipants, selectedSubDiv, attStudentSearch]);

  const taggedStudentGroup = useMemo(
    () => uniqueParticipants.find((g) => g.key === attTaggedStudentKey) || null,
    [uniqueParticipants, attTaggedStudentKey]
  );

  const handleSelectTaggedStudent = (key: string) => {
    setAttTaggedStudentKey(key);
    if (!key) {
      setAttLinkedStudent('');
      setAttLinkedChest('');
      return;
    }
    const found = uniqueParticipants.find((g) => g.key === key);
    if (!found) return;
    const s = found.primary;
    setAttLinkedStudent(s.fullName);
    setAttLinkedChest(s.chestNumber || '');
    setAttSubDivId(s.panchayatId);
    if (s.circleName) setAttCircle(s.circleName);
    if (s.schoolName) setAttSchoolOrOrg(s.schoolName);
    if (found.checkin?.roomAllocated && !attRoom.trim()) {
      setAttRoom(found.checkin.roomAllocated);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Reporting Day Header Banner & Role Identity */}
      <div className="rounded-2xl border border-line bg-white p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-saffron-soft text-ochre-deep text-xs font-bold">
              <Clock className="size-3.5 text-saffron" />
              Reporting Date: {REPORTING_DAY_LABEL}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
              <ShieldCheck className="size-3.5" />
              Logged In As: {actorName} ({mode === 'admin' ? 'District Admin' : actorRole.toUpperCase()})
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface border border-line text-ink-muted text-xs font-semibold">
              Scope:{' '}
              {assignedSubDivision === 'ALL'
                ? 'All 4 Sub-Divisions'
                : subDivisions.find((s) => s.id === assignedSubDivision)?.name || assignedSubDivision}
            </span>
          </div>
          <p className="text-xs text-ink-muted">
            Select a Sub-Division and pick a participant name from the list to view details and record arrival time, kit, coupon, room &amp; verification.
          </p>
        </div>

        {/* Sub-Division Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {assignedSubDivision === 'ALL' && (
            <button
              type="button"
              onClick={() => setSelectedSubDiv('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                selectedSubDiv === 'ALL'
                  ? 'bg-ochre-deep text-white'
                  : 'bg-surface border border-line text-ink-muted hover:border-saffron hover:text-saffron'
              }`}
            >
              All Sub-Divs ({uniqueParticipants.length})
            </button>
          )}
          {availableSubDivisions.map((sd) => {
            const count = uniqueParticipants.filter((g) => g.primary.panchayatId === sd.id).length;
            const active = selectedSubDiv === sd.id;
            return (
              <button
                key={sd.id}
                type="button"
                onClick={() => setSelectedSubDiv(sd.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-saffron text-white shadow-sm'
                    : 'bg-surface border border-line text-ochre-deep hover:border-saffron hover:text-saffron'
                }`}
              >
                {sd.name} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Live KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-2xl border border-line bg-white p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Unique Students</p>
          <p className="font-display text-2xl font-extrabold text-ochre-deep mt-1">
            {stats.total}
            {stats.rawEvents > stats.total && (
              <span className="ml-1 text-xs font-semibold text-ink-muted">({stats.rawEvents} entries)</span>
            )}
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Reported (23 Dec)</p>
          <p className="font-display text-2xl font-extrabold text-saffron mt-1">{stats.registered}</p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Kits / Coupons</p>
          <p className="font-display text-2xl font-extrabold text-ochre-deep mt-1">
            {stats.kits} <span className="text-sm text-ink-muted font-semibold">/ {stats.coupons}</span>
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Room Entry Allowed</p>
          <p className="font-display text-2xl font-extrabold text-emerald-700 mt-1">{stats.roomAllowed}</p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Docs Verified</p>
          <p className="font-display text-2xl font-extrabold text-emerald-700 mt-1">
            {stats.verified}
            {stats.discrepancy > 0 && (
              <span className="ml-1.5 text-xs font-bold text-rose-600">({stats.discrepancy} flagged)</span>
            )}
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Guest/Grd/Teacher</p>
          <p className="font-display text-2xl font-extrabold text-ochre-deep mt-1">{filteredAttendants.length}</p>
        </div>
      </div>

      {/* Workspace Mode Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-line pb-3">
        {canRegister && (
          <button
            type="button"
            onClick={() => setActiveTab('student_reporting')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              activeTab === 'student_reporting'
                ? 'bg-ochre-deep text-white shadow-sm'
                : 'bg-white border border-line text-ochre-deep hover:border-saffron'
            }`}
          >
            <ClipboardCheck className="size-4" />
            1. Student Reporting &amp; Room Entry ({stats.registered}/{stats.total})
          </button>
        )}

        {canRegister && (
          <button
            type="button"
            onClick={() => setActiveTab('attendants')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              activeTab === 'attendants'
                ? 'bg-ochre-deep text-white shadow-sm'
                : 'bg-white border border-line text-ochre-deep hover:border-saffron'
            }`}
          >
            <UserPlus className="size-4" />
            2. Guest, Guardian &amp; Teacher Registration ({filteredAttendants.length})
          </button>
        )}

        {canVerify && (
          <button
            type="button"
            onClick={() => setActiveTab('verification')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              activeTab === 'verification'
                ? 'bg-emerald-700 text-white shadow-sm'
                : 'bg-white border border-line text-emerald-800 hover:border-emerald-500'
            }`}
          >
            <BadgeCheck className="size-4" />
            3. Document Verification Desk ({stats.verified} Verified)
          </button>
        )}
      </div>

      {/* TAB 1: STUDENT REPORTING & ROOM ENTRY (23/12/2026) */}
      {activeTab === 'student_reporting' && canRegister && (
        <div className="space-y-4">
          {/* Participant Selector Panel */}
          <div className="rounded-2xl border border-line bg-white p-4 sm:p-5 space-y-4 shadow-sm">
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
              <div>
                <h3 className="font-display text-base font-extrabold text-ochre-deep">
                  Select Participant
                </h3>
                <p className="text-xs text-ink-muted">
                  Choose a participant from the list below to view details and update arrival time, kit, coupon &amp; room.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${stats.total})` },
                    { id: 'pending', label: 'Not Reported' },
                    { id: 'registered', label: 'Reported' },
                    { id: 'room_allowed', label: 'Room Allowed' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                      statusFilter === f.id
                        ? 'bg-saffron text-white'
                        : 'bg-surface border border-line text-ink-muted hover:text-ochre-deep'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-5">
                <label className="block text-xs font-bold text-ochre-deep mb-1">
                  Search List (Optional)
                </label>
                <div className="relative">
                  <Search className="size-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Type name, chest no, school, or BSP ID…"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                  />
                </div>
              </div>

              <div className="md:col-span-6">
                <label htmlFor="reporting-participant-select" className="block text-xs font-bold text-ochre-deep mb-1">
                  Participant Name ({filteredReportingGroups.length} available)
                </label>
                <select
                  id="reporting-participant-select"
                  value={selectedReportingGroup ? selectedReportingGroup.key : ''}
                  onChange={(e) => setSelectedReportingKey(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-line bg-white text-sm font-semibold text-ochre-deep focus:outline-none focus:border-saffron"
                >
                  <option value="">-- Select a participant name --</option>
                  {filteredReportingGroups.map((g) => {
                    const s = g.primary;
                    const c = g.checkin;
                    return (
                      <option key={g.key} value={g.key}>
                        {s.chestNumber ? `[#${s.chestNumber}] ` : ''}
                        {s.fullName} — {s.schoolName} ({s.panchayatName})
                        {c?.registered ? ' · Reported' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="md:col-span-1 flex justify-end">
                <button
                  type="button"
                  disabled={!selectedReportingKey && !searchQuery}
                  onClick={() => {
                    setSelectedReportingKey('');
                    setSearchQuery('');
                  }}
                  className="w-full md:w-auto px-3 py-2.5 rounded-xl border border-line bg-surface text-xs font-bold text-ink-muted hover:text-ochre-deep disabled:opacity-40 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
          </div>

          {!selectedReportingGroup ? (
            <div className="rounded-2xl border border-dashed border-line bg-white p-10 text-center space-y-2">
              <ClipboardCheck className="size-8 text-ink-muted mx-auto" />
              <p className="text-sm font-bold text-ochre-deep">No Participant Selected</p>
              <p className="text-xs text-ink-muted max-w-md mx-auto">
                Pick a participant name from the dropdown above to view their full profile and record arrival time, kit, coupon, and room allotment.
              </p>
            </div>
          ) : (() => {
            const g = selectedReportingGroup;
            const s = g.primary;
            const c = g.checkin;
            const draft = getReportingDraft(g);
            const isDirty = Boolean(reportingDrafts[g.key]);
            const isSaving = savingReportingKey === g.key;
            const subRooms = roomOptionsForSubDiv(s.panchayatId);
            const eventLabels = g.eventIds.map((id) => eventNameMap.get(id) || id).join(', ');
            const roomOptions = subRooms.map((r) => `${r.buildingOrBlock} - Room ${r.roomNumber}`);
            const hasCustomRoom = Boolean(draft.roomAllocated) && !roomOptions.includes(draft.roomAllocated);

            return (
              <div className="rounded-2xl border border-line bg-white overflow-hidden shadow-sm">
                {/* Selected Participant Details Header */}
                <div className="p-5 bg-surface/60 border-b border-line flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    {renderParticipantPhotoControl(g, s.photoDataUrl, 'saffron', 'reporting-card')}
                    <div className="min-w-0 space-y-1">
                      <h4 className="font-display text-lg font-extrabold text-ochre-deep">
                        {s.fullName}
                      </h4>
                      <p className="text-xs text-ink-muted">
                        {s.chestNumber ? `Chest #${s.chestNumber}` : 'No Chest Assigned'} · Group {s.groupCode} ({s.gender}) · {s.panchayatName}
                        {s.circleName ? ` · ${s.circleName}` : ''}
                      </p>
                      <p className="text-xs text-ink">
                        <span className="text-ink-muted">School:</span> <span className="font-semibold">{s.schoolName}</span>
                      </p>
                      <p className="text-xs text-ink-muted">
                        Father: <span className="text-ink font-medium">{s.fatherName || '—'}</span> · DOB: <span className="font-mono text-ink font-semibold">{formatDobSlash(s.dob)}</span>
                        {s.penId ? ` · BSP: ${s.penId}` : ''}
                      </p>
                      {eventLabels && (
                        <p className="text-xs text-ink-muted">
                          Events ({g.eventIds.length}): <span className="text-ochre-deep font-semibold">{eventLabels}</span>
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="text-xs sm:text-right space-y-1 shrink-0">
                    <p className="font-bold text-ochre-deep">
                      {c?.registered ? 'Reported on 23 Dec' : 'Not Yet Reported'}
                    </p>
                    {c?.arrivalTime && (
                      <p className="text-emerald-700 font-mono font-semibold">
                        Arrived: {formatTime24To12(c.arrivalTime)}
                      </p>
                    )}
                    {c?.registeredByName && (
                      <p className="text-[11px] text-ink-muted">By: {c.registeredByName}</p>
                    )}
                  </div>
                </div>

                {/* Formalities Form */}
                <div className="p-5 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-ochre-deep mb-1">Arrival Time</label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="time"
                          aria-label={`Arrival time for ${s.fullName}`}
                          value={draft.arrivalTime}
                          onChange={(e) => updateReportingDraft(g, { arrivalTime: e.target.value })}
                          className="flex-1 px-3 py-2 rounded-xl border border-line bg-white text-sm font-mono focus:outline-none focus:border-saffron"
                        />
                        <button
                          type="button"
                          onClick={() => updateReportingDraft(g, { arrivalTime: getCurrentTimeHHMM() })}
                          className="px-3 py-2 rounded-xl bg-saffron-soft text-ochre-deep text-xs font-bold hover:bg-saffron hover:text-white cursor-pointer whitespace-nowrap"
                        >
                          Now
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-ochre-deep mb-1">Allotted Room</label>
                      {subRooms.length > 0 ? (
                        <select
                          aria-label={`Allotted room for ${s.fullName}`}
                          value={draft.roomAllocated}
                          onChange={(e) => updateReportingDraft(g, { roomAllocated: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-line bg-white text-sm focus:outline-none focus:border-saffron"
                        >
                          <option value="">Select Room…</option>
                          {hasCustomRoom && (
                            <option value={draft.roomAllocated}>{draft.roomAllocated}</option>
                          )}
                          {subRooms.map((r) => {
                            const label = `${r.buildingOrBlock} - Room ${r.roomNumber}`;
                            return (
                              <option key={r.id} value={label}>
                                {label} ({r.genderRestriction})
                              </option>
                            );
                          })}
                        </select>
                      ) : (
                        <input
                          type="text"
                          aria-label={`Allotted room for ${s.fullName}`}
                          value={draft.roomAllocated}
                          onChange={(e) => updateReportingDraft(g, { roomAllocated: e.target.value })}
                          placeholder="e.g. Block A - 102"
                          className="w-full px-3 py-2 rounded-xl border border-line bg-white text-sm focus:outline-none focus:border-saffron"
                        />
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-ochre-deep mb-1">Room Entry Permission</label>
                      <button
                        type="button"
                        onClick={() => updateReportingDraft(g, { roomEntryAllowed: !draft.roomEntryAllowed })}
                        className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-bold border cursor-pointer transition-colors ${
                          draft.roomEntryAllowed
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-surface text-ink-muted border-line hover:border-emerald-400'
                        }`}
                      >
                        <DoorOpen className="size-4" />
                        {draft.roomEntryAllowed ? 'Room Entry Allowed' : 'Pending Approval'}
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl bg-surface/70 border border-line p-4 space-y-3">
                    <p className="text-xs font-bold text-ochre-deep">Kit &amp; Coupon Distribution</p>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => updateReportingDraft(g, { sportsKitDistributed: !draft.sportsKitDistributed })}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                          draft.sportsKitDistributed
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-ink-muted border-line hover:border-saffron'
                        }`}
                      >
                        <PackageCheck className="size-4" />
                        Sports Kit: {draft.sportsKitDistributed ? 'Issued (Yes)' : 'Not Issued (No)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateReportingDraft(g, { foodCouponDistributed: !draft.foodCouponDistributed })}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                          draft.foodCouponDistributed
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-white text-ink-muted border-line hover:border-saffron'
                        }`}
                      >
                        <Utensils className="size-4" />
                        Food Coupon: {draft.foodCouponDistributed ? 'Issued (Yes)' : 'Not Issued (No)'}
                      </button>
                    </div>
                    {draft.foodCouponDistributed && (
                      <div className="max-w-xs">
                        <label className="block text-[11px] font-bold text-ink-muted mb-1">
                          Coupon Serial No. (Optional)
                        </label>
                        <input
                          type="text"
                          value={draft.couponSerial}
                          onChange={(e) => updateReportingDraft(g, { couponSerial: e.target.value })}
                          placeholder="e.g. FC-23-045"
                          className="w-full px-3 py-2 rounded-xl border border-line bg-white text-xs font-mono focus:outline-none focus:border-saffron"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line">
                    <button
                      type="button"
                      onClick={() => openCheckinModal(s)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-line bg-white text-xs font-bold text-ochre-deep hover:border-saffron cursor-pointer"
                    >
                      <Edit3 className="size-3.5" />
                      Add Kit Notes / Remarks
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void handleSaveInlineReportingRow(g)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-saffron text-white text-sm font-bold hover:bg-saffron-hover disabled:opacity-60 cursor-pointer"
                    >
                      <Save className="size-4" />
                      {isSaving ? 'Saving…' : isDirty || !c?.registered ? 'Save Reporting Details' : 'Update Reporting Details'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB 2: GUEST, GUARDIAN & TEACHER ATTENDANT REGISTRATION (23/12/2026) */}
      {activeTab === 'attendants' && canRegister && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Registration Form */}
          <form
            onSubmit={handleRegisterAttendant}
            className="lg:col-span-5 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-4 h-fit"
          >
            <div className="flex items-center gap-2.5 pb-3 border-b border-line">
              <div className="size-9 rounded-xl bg-saffron-soft text-saffron flex items-center justify-center">
                <UserPlus className="size-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-extrabold text-ochre-deep">
                  Register Guest / Guardian / Teacher
                </h3>
                <p className="text-xs text-ink-muted">
                  23/12/2026 Pre-Sports Reporting · Auto-stamped by {actorName}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                ['Guardian', 'Teacher', 'Guest', 'Volunteer', 'Judge', 'Committee Member', 'Official', 'Other'] as const
              ).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setAttType(t)}
                  className={`py-2 px-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                    attType === t
                      ? 'bg-ochre-deep text-white border-ochre-deep'
                      : 'bg-surface text-ochre-deep border-line hover:border-saffron'
                  }`}
                >
                  {t === 'Teacher' ? 'Guide / Teacher' : t === 'Committee Member' ? 'Member' : t}
                </button>
              ))}
            </div>

            {isGuardianOrGuide ? (
              <div className="space-y-3">
                {/* Step 1: Name & Mobile */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-ochre-deep mb-1">
                      {attType === 'Guardian' ? 'Guardian Name *' : 'Guide / Teacher Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={attFullName}
                      onChange={(e) => setAttFullName(e.target.value)}
                      placeholder="Enter full name"
                      className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-ochre-deep mb-1">Mobile Number *</label>
                    <input
                      type="tel"
                      required
                      value={attPhone}
                      onChange={(e) => setAttPhone(e.target.value)}
                      placeholder="10-digit mobile number"
                      className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                    />
                  </div>
                </div>

                {/* Step 2: Tag Concerned Student */}
                <div className="rounded-xl bg-surface/70 border border-line p-3 space-y-2.5">
                  <label className="block text-xs font-bold text-ochre-deep">
                    Tag Concerned Student *
                  </label>
                  <div className="relative">
                    <Search className="size-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={attStudentSearch}
                      onChange={(e) => setAttStudentSearch(e.target.value)}
                      placeholder="Search student name, chest no, or school…"
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-line bg-white text-xs focus:outline-none focus:border-saffron"
                    />
                  </div>
                  <select
                    value={attTaggedStudentKey}
                    onChange={(e) => handleSelectTaggedStudent(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep focus:outline-none focus:border-saffron"
                  >
                    <option value="">-- Select concerned student ({taggableStudentsForAttendant.length}) --</option>
                    {taggableStudentsForAttendant.map((g) => (
                      <option key={g.key} value={g.key}>
                        {g.primary.chestNumber ? `[#${g.primary.chestNumber}] ` : ''}
                        {g.primary.fullName} — {g.primary.schoolName} ({g.primary.panchayatName})
                      </option>
                    ))}
                  </select>
                  {taggedStudentGroup ? (
                    <div className="flex items-center justify-between gap-2 text-xs pt-1 border-t border-line">
                      <div className="min-w-0">
                        <p className="font-bold text-ochre-deep truncate">
                          {taggedStudentGroup.primary.fullName}
                          {taggedStudentGroup.primary.chestNumber ? ` · #${taggedStudentGroup.primary.chestNumber}` : ''}
                        </p>
                        <p className="text-[11px] text-ink-muted truncate">
                          {taggedStudentGroup.primary.schoolName} · {taggedStudentGroup.primary.panchayatName}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectTaggedStudent('')}
                        className="text-[11px] font-bold text-saffron hover:underline shrink-0 cursor-pointer"
                      >
                        Change
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-ink-muted">
                      Selecting a student automatically tags their Sub-Division, School, Chest No. &amp; Room.
                    </p>
                  )}
                </div>

                {/* Step 3: Time & Room */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-ochre-deep mb-1">Arrival Time *</label>
                    <div className="flex gap-1.5">
                      <input
                        type="time"
                        required
                        value={attArrivalTime}
                        onChange={(e) => setAttArrivalTime(e.target.value)}
                        className="flex-1 px-2.5 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                      />
                      <button
                        type="button"
                        onClick={() => setAttArrivalTime(getCurrentTimeHHMM())}
                        className="px-2.5 py-2 rounded-xl bg-saffron-soft text-ochre-deep text-xs font-bold hover:bg-saffron hover:text-white cursor-pointer"
                      >
                        Now
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-ochre-deep mb-1">Room Allocation (Optional)</label>
                    <input
                      type="text"
                      value={attRoom}
                      onChange={(e) => setAttRoom(e.target.value)}
                      placeholder="Auto-fills from student or type"
                      list="attendant-room-suggestions"
                      className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                    />
                    <datalist id="attendant-room-suggestions">
                      {roomOptionsForSubDiv(attSubDivId).map((r) => (
                        <option
                          key={r.id}
                          value={`${r.buildingOrBlock} - Room ${r.roomNumber} (${r.subDivisionName})`}
                        />
                      ))}
                    </datalist>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-ochre-deep mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={attFullName}
                    onChange={(e) => setAttFullName(e.target.value)}
                    placeholder="Enter full name"
                    className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-ochre-deep mb-1">Phone Number</label>
                  <input
                    type="tel"
                    value={attPhone}
                    onChange={(e) => setAttPhone(e.target.value)}
                    placeholder="10-digit mobile"
                    className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-ochre-deep mb-1">Arrival Time *</label>
                  <div className="flex gap-1.5">
                    <input
                      type="time"
                      required
                      value={attArrivalTime}
                      onChange={(e) => setAttArrivalTime(e.target.value)}
                      className="flex-1 px-2.5 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                    />
                    <button
                      type="button"
                      onClick={() => setAttArrivalTime(getCurrentTimeHHMM())}
                      className="px-2.5 py-2 rounded-xl bg-saffron-soft text-ochre-deep text-xs font-bold hover:bg-saffron hover:text-white cursor-pointer"
                    >
                      Now
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-ochre-deep mb-1">Sub-Division</label>
                  <select
                    value={attSubDivId}
                    onChange={(e) => {
                      setAttSubDivId(e.target.value);
                      setAttCircle('');
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                  >
                    {assignedSubDivision === 'ALL' && <option value="ALL">District / All Sub-Divisions</option>}
                    {availableSubDivisions.map((sd) => (
                      <option key={sd.id} value={sd.id}>
                        {sd.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-ochre-deep mb-1">Circle (Optional)</label>
                  <select
                    value={attCircle}
                    onChange={(e) => setAttCircle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                  >
                    <option value="">-- Select Circle --</option>
                    {attendantCircles.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-ochre-deep mb-1">
                    School / Organisation / Designation
                  </label>
                  <input
                    type="text"
                    value={attSchoolOrOrg}
                    onChange={(e) => setAttSchoolOrOrg(e.target.value)}
                    placeholder="e.g. Invited Guest / District Official"
                    className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-ochre-deep mb-1">Room Allocation</label>
                  <input
                    type="text"
                    value={attRoom}
                    onChange={(e) => setAttRoom(e.target.value)}
                    placeholder="e.g. Main Building - Room 105"
                    list="attendant-room-suggestions"
                    className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                  />
                  <datalist id="attendant-room-suggestions">
                    {roomOptionsForSubDiv(attSubDivId).map((r) => (
                      <option
                        key={r.id}
                        value={`${r.buildingOrBlock} - Room ${r.roomNumber} (${r.subDivisionName})`}
                      />
                    ))}
                  </datalist>
                </div>
              </div>
            )}

            <div className="rounded-xl bg-surface border border-line p-3 space-y-2.5">
              <p className="text-[11px] font-bold text-ink-muted">Formalities (Kit, Coupon &amp; Entry)</p>
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-ochre-deep cursor-pointer">
                  <input
                    type="checkbox"
                    checked={attFoodCoupon}
                    onChange={(e) => setAttFoodCoupon(e.target.checked)}
                    className="size-4 accent-saffron"
                  />
                  Food Coupon Issued
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-ochre-deep cursor-pointer">
                  <input
                    type="checkbox"
                    checked={attKitBadge}
                    onChange={(e) => setAttKitBadge(e.target.checked)}
                    className="size-4 accent-saffron"
                  />
                  ID Badge / Kit Issued
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-emerald-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={attRoomEntry}
                    onChange={(e) => setAttRoomEntry(e.target.checked)}
                    className="size-4 accent-emerald-600"
                  />
                  Allow Room Entry
                </label>
              </div>
              {attFoodCoupon && (
                <input
                  type="text"
                  value={attCouponSerial}
                  onChange={(e) => setAttCouponSerial(e.target.value)}
                  placeholder="Food Coupon Serial No. (optional, e.g. FC-23-045)"
                  className="w-full px-3 py-1.5 rounded-lg border border-line bg-white text-xs focus:outline-none focus:border-saffron"
                />
              )}
              <input
                type="text"
                value={attRemarks}
                onChange={(e) => setAttRemarks(e.target.value)}
                placeholder="Remarks (optional)"
                className="w-full px-3 py-1.5 rounded-lg border border-line bg-white text-xs focus:outline-none focus:border-saffron"
              />
            </div>

            <button
              type="submit"
              disabled={savingAttendant}
              className="w-full py-2.5 px-4 rounded-xl bg-saffron text-white font-bold text-sm hover:bg-saffron-hover disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="size-4" />
              {savingAttendant
                ? 'Saving Registration...'
                : `Register ${attType === 'Teacher' ? 'Guide / Teacher' : attType} for ${REPORTING_DAY_LABEL}`}
            </button>
          </form>

          {/* Registered Attendants List */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
              <div className="relative flex-1">
                <Search className="size-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={attSearch}
                  onChange={(e) => setAttSearch(e.target.value)}
                  placeholder="Search pass code, name, phone, room, or linked student..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-line bg-white text-sm focus:outline-none focus:border-saffron"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  ['ALL', 'Teacher', 'Guardian', 'Guest', 'Volunteer', 'Judge', 'Committee Member', 'Official', 'Other'] as const
                ).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setAttTypeFilter(t)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${
                      attTypeFilter === t
                        ? 'bg-ochre-deep text-white'
                        : 'bg-white border border-line text-ink-muted hover:text-ochre-deep'
                    }`}
                  >
                    {t === 'Committee Member' ? 'Member' : t}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-line bg-white overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-surface border-b border-line text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      <th className="py-3 px-3">Person &amp; Pass</th>
                      <th className="py-3 px-3">Sub-Div / Org</th>
                      <th className="py-3 px-3">Arrival &amp; Room</th>
                      <th className="py-3 px-3">Coupon / Entry</th>
                      <th className="py-3 px-3 text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredAttendants.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-ink-muted">
                          No Guests, Guardians, or Teachers registered yet for {REPORTING_DAY_LABEL}.
                        </td>
                      </tr>
                    ) : (
                      filteredAttendants.map((a) => (
                        <tr key={a.id} className="hover:bg-canvas/60">
                          <td className="py-3 px-3">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider mb-1 ${
                                a.attendantType === 'Guest'
                                  ? 'bg-purple-100 text-purple-800'
                                  : a.attendantType === 'Guardian'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-sky-100 text-sky-800'
                              }`}
                            >
                              {a.attendantType}
                            </span>
                            <p className="font-bold text-ochre-deep">{a.fullName}</p>
                            <p className="text-[11px] font-mono text-ink-muted">{a.passCode}</p>
                            {a.phone && <p className="text-[11px] text-ink-muted">{a.phone}</p>}
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-semibold text-ink">{a.subDivisionName}</p>
                            {a.circleName && <p className="text-[11px] text-ink-muted">{a.circleName}</p>}
                            {a.schoolOrOrg && <p className="text-[11px] text-ink-muted">{a.schoolOrOrg}</p>}
                            {a.linkedStudentName && (
                              <p className="text-[11px] text-saffron font-semibold">
                                Student: {a.linkedStudentName} {a.linkedStudentChest ? `(#${a.linkedStudentChest})` : ''}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-bold text-emerald-700">{formatTime24To12(a.arrivalTime)}</p>
                            <p className="text-xs text-ochre-deep font-medium">{a.roomAllocated || '—'}</p>
                            <p className="text-[10px] text-ink-muted">By: {a.registeredByName}</p>
                          </td>
                          <td className="py-3 px-3 space-y-1">
                            <div className="flex flex-wrap gap-1">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  a.foodCouponDistributed
                                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                    : 'bg-surface text-ink-muted border border-line'
                                }`}
                              >
                                Coupon: {a.foodCouponDistributed ? (a.couponSerial || 'Yes') : 'No'}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleToggleAttendantRoomEntry(a)}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold cursor-pointer ${
                                a.roomEntryAllowed
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-surface border border-line text-ink-muted'
                              }`}
                            >
                              <DoorOpen className="size-3" />
                              {a.roomEntryAllowed ? 'Room Allowed' : 'Allow Entry'}
                            </button>
                          </td>
                          <td className="py-3 px-3 text-right">
                            {mode === 'admin' && (
                              <button
                                type="button"
                                disabled={deletingAttId === a.id}
                                onClick={() => void handleDeleteAttendant(a)}
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Delete attendant record"
                              >
                                <Trash2 className="size-4" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: DOCUMENT VERIFICATION DESK (NAME, FATHER'S NAME, DOB) */}
      {activeTab === 'verification' && canVerify && (
        <div className="space-y-4">
          {/* Policy Banner */}
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <BadgeCheck className="size-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm text-emerald-950 space-y-0.5">
                <p className="font-bold">
                  Dedicated Document Verification Desk (Name, Father’s Name &amp; Date of Birth)
                </p>
                <p className="text-emerald-800 text-xs">
                  Verifier Identity is automatically attached from your login:{' '}
                  <strong className="underline">{actorName}</strong>.{' '}
                  {canEditStudentIdentity
                    ? 'You are signed in as District Admin and may edit student Name, Father’s Name, or DOB directly during verification.'
                    : 'Only District Admin can edit student details during verification. If a mismatch is found, mark "Discrepancy" with remarks for Admin correction.'}
                </p>
              </div>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-emerald-200 text-emerald-900 text-xs font-bold shrink-0">
              <Lock className="size-3.5 text-emerald-700" />
              Verifier: {actorName}
            </div>
          </div>

          {/* Participant Selector Panel */}
          <div className="rounded-2xl border border-line bg-white p-4 sm:p-5 space-y-4 shadow-sm">
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
              <div>
                <h3 className="font-display text-base font-extrabold text-ochre-deep">
                  Select Participant to Verify
                </h3>
                <p className="text-xs text-ink-muted">
                  Choose a participant name from the list to view their Father’s Name, DOB &amp; complete 3-point document verification.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${stats.total})` },
                    { id: 'registered_only', label: 'Reported Only' },
                    { id: 'pending_verify', label: 'Pending' },
                    { id: 'verified', label: 'Verified' },
                    { id: 'discrepancy', label: 'Discrepancy' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setVerifyFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap ${
                      verifyFilter === f.id
                        ? 'bg-emerald-700 text-white'
                        : 'bg-surface border border-line text-ink-muted hover:text-ochre-deep'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-5">
                <label className="block text-xs font-bold text-ochre-deep mb-1">
                  Search List (Optional)
                </label>
                <div className="relative">
                  <Search className="size-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={verifySearch}
                    onChange={(e) => setVerifySearch(e.target.value)}
                    placeholder="Type student name, father's name, chest no…"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              <div className="md:col-span-6">
                <label htmlFor="verify-participant-select" className="block text-xs font-bold text-ochre-deep mb-1">
                  Participant Name ({filteredVerificationGroups.length} available)
                </label>
                <select
                  id="verify-participant-select"
                  value={selectedVerifyGroup ? selectedVerifyGroup.key : ''}
                  onChange={(e) => setSelectedVerifyKey(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-line bg-white text-sm font-semibold text-ochre-deep focus:outline-none focus:border-emerald-600"
                >
                  <option value="">-- Select a participant name --</option>
                  {filteredVerificationGroups.map((g) => {
                    const s = g.primary;
                    const c = g.checkin;
                    const statusLabel =
                      c?.verificationStatus === 'verified'
                        ? ' · Verified'
                        : c?.verificationStatus === 'discrepancy'
                          ? ' · Discrepancy'
                          : '';
                    return (
                      <option key={g.key} value={g.key}>
                        {s.chestNumber ? `[#${s.chestNumber}] ` : ''}
                        {s.fullName} — {s.schoolName} ({s.panchayatName}){statusLabel}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="md:col-span-1 flex justify-end">
                <button
                  type="button"
                  disabled={!selectedVerifyKey && !verifySearch}
                  onClick={() => {
                    setSelectedVerifyKey('');
                    setVerifySearch('');
                  }}
                  className="w-full md:w-auto px-3 py-2.5 rounded-xl border border-line bg-surface text-xs font-bold text-ink-muted hover:text-ochre-deep disabled:opacity-40 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
          </div>

          {!selectedVerifyGroup ? (
            <div className="rounded-2xl border border-dashed border-line bg-white p-10 text-center space-y-2">
              <BadgeCheck className="size-8 text-ink-muted mx-auto" />
              <p className="text-sm font-bold text-ochre-deep">No Participant Selected</p>
              <p className="text-xs text-ink-muted max-w-md mx-auto">
                Pick a participant name from the dropdown above to inspect Name, Father’s Name &amp; Date of Birth and save verification.
              </p>
            </div>
          ) : (() => {
            const g = selectedVerifyGroup;
            const s = g.primary;
            const c = g.checkin;
            const isRegistered = g.anyRegistered;
            const canEditRowInline = isRegistered || mode === 'admin';
            const draft = getVerifyDraft(g);
            const isDirty = Boolean(verifyDrafts[g.key]);
            const isSaving = savingVerifyKey === g.key;

            return (
              <div className="rounded-2xl border border-line bg-white overflow-hidden shadow-sm">
                {/* Identity Summary */}
                <div className="p-5 bg-surface/60 border-b border-line flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    {renderParticipantPhotoControl(g, s.photoDataUrl, 'emerald', 'verify-card')}
                    <div className="space-y-1 min-w-0">
                      <h4 className="font-display text-lg font-extrabold text-ochre-deep">{s.fullName}</h4>
                      <p className="text-xs text-ink-muted">
                        {s.chestNumber ? `Chest #${s.chestNumber}` : 'No Chest'} · Group {s.groupCode} ({s.gender}) · {s.panchayatName}
                        {s.circleName ? ` · ${s.circleName}` : ''}
                      </p>
                      <p className="text-xs text-ink">
                        <span className="text-ink-muted">School:</span> <span className="font-semibold">{s.schoolName}</span>
                      </p>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs">
                        <span>
                          <span className="text-ink-muted">Father’s Name:</span>{' '}
                          <strong className="text-ochre-deep">{s.fatherName || '—'}</strong>
                        </span>
                        <span>
                          <span className="text-ink-muted">Date of Birth:</span>{' '}
                          <strong className="font-mono text-ochre-deep">{formatDobSlash(s.dob)}</strong>
                        </span>
                        {s.penId && (
                          <span>
                            <span className="text-ink-muted">BSP ID:</span>{' '}
                            <strong className="font-mono text-ink">{s.penId}</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-xs sm:text-right space-y-1 shrink-0">
                    <p className="font-bold text-emerald-800">
                      {c?.verificationStatus === 'verified'
                        ? 'Document Verified'
                        : c?.verificationStatus === 'discrepancy'
                          ? 'Discrepancy Flagged'
                          : 'Verification Pending'}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      {isRegistered ? 'Reported at Desk' : 'Not Reported Yet'}
                    </p>
                    {c?.verifiedByName && (
                      <p className="text-[11px] text-ink-muted">Verified by: {c.verifiedByName}</p>
                    )}
                    {c?.adminCorrectionNote && (
                      <p className="text-[11px] text-saffron font-semibold">
                        Admin Edit: {c.adminCorrectionNote}
                      </p>
                    )}
                  </div>
                </div>

                {/* 3-Point Verification Form */}
                <div className="p-5 space-y-4">
                  {!canEditRowInline ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                      This participant must be marked as Reported at the Registration Desk first before non-admin verifiers can save verification.
                    </div>
                  ) : (
                    <>
                      <div className="rounded-xl bg-surface/70 border border-line p-4 space-y-3">
                        <p className="text-xs font-bold text-ochre-deep">3-Point Original Document Check</p>
                        <div className="flex flex-wrap gap-5">
                          <label className="inline-flex items-center gap-2 text-sm font-semibold text-ochre-deep cursor-pointer">
                            <input
                              type="checkbox"
                              checked={draft.nameVerified}
                              onChange={(e) => updateVerifyDraft(g, { nameVerified: e.target.checked })}
                              className="size-4 accent-emerald-600"
                            />
                            Name Verified ({s.fullName})
                          </label>
                          <label className="inline-flex items-center gap-2 text-sm font-semibold text-ochre-deep cursor-pointer">
                            <input
                              type="checkbox"
                              checked={draft.fatherNameVerified}
                              onChange={(e) => updateVerifyDraft(g, { fatherNameVerified: e.target.checked })}
                              className="size-4 accent-emerald-600"
                            />
                            Father’s Name Verified ({s.fatherName || '—'})
                          </label>
                          <label className="inline-flex items-center gap-2 text-sm font-semibold text-ochre-deep cursor-pointer">
                            <input
                              type="checkbox"
                              checked={draft.dobVerified}
                              onChange={(e) => updateVerifyDraft(g, { dobVerified: e.target.checked })}
                              className="size-4 accent-emerald-600"
                            />
                            DOB Verified ({formatDobSlash(s.dob)})
                          </label>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                        <div className="sm:col-span-4">
                          <label className="block text-xs font-bold text-ochre-deep mb-1">Verification Status</label>
                          <select
                            aria-label={`Verification status for ${s.fullName}`}
                            value={draft.verificationStatus}
                            onChange={(e) =>
                              updateVerifyDraft(g, { verificationStatus: e.target.value as VerificationStatus })
                            }
                            className={`w-full px-3 py-2 rounded-xl border text-sm font-bold focus:outline-none ${
                              draft.verificationStatus === 'verified'
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                : draft.verificationStatus === 'discrepancy'
                                  ? 'bg-rose-50 border-rose-300 text-rose-800'
                                  : 'bg-white border-line text-ink'
                            }`}
                          >
                            <option value="pending">Pending</option>
                            <option value="verified">Verified</option>
                            <option value="discrepancy">Discrepancy</option>
                          </select>
                        </div>
                        <div className="sm:col-span-8">
                          <label className="block text-xs font-bold text-ochre-deep mb-1">Remarks (Optional)</label>
                          <input
                            type="text"
                            value={draft.verificationRemarks}
                            onChange={(e) => updateVerifyDraft(g, { verificationRemarks: e.target.value })}
                            placeholder="Note any mismatch or document confirmation…"
                            className="w-full px-3 py-2 rounded-xl border border-line bg-white text-sm focus:outline-none focus:border-emerald-600"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line">
                    <button
                      type="button"
                      disabled={!canEditRowInline}
                      onClick={() => openVerifyModal(s)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-line bg-white text-xs font-bold text-ochre-deep hover:border-emerald-500 disabled:opacity-40 cursor-pointer"
                    >
                      <UserCheck className="size-3.5" />
                      {canEditStudentIdentity ? 'Edit Name / Father / DOB' : 'Open Full Verification View'}
                    </button>
                    <button
                      type="button"
                      disabled={!canEditRowInline || isSaving}
                      onClick={() => void handleSaveInlineVerifyRow(g)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 text-white text-sm font-bold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                    >
                      <Save className="size-4" />
                      {isSaving ? 'Saving…' : isDirty || c?.verificationStatus !== 'verified' ? 'Save Verification' : 'Update Verification'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* MODAL 1: STUDENT REPORTING CHECK-IN, ROOM, KIT, COUPON & ROOM ENTRY */}
      {checkinModalStudent && (
        <div className="fixed inset-0 z-50 bg-ochre-deep/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white border border-line shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 bg-ochre-deep text-white flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-gold">
                  23/12/2026 Reporting Desk Check-In
                </p>
                <h3 className="font-display text-lg font-extrabold">{checkinModalStudent.fullName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setCheckinModalStudent(null)}
                className="p-1.5 rounded-xl hover:bg-white/15 cursor-pointer"
              >
                <X className="size-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStudentCheckin} className="p-5 space-y-4 overflow-y-auto">
              <div className="flex items-center gap-3 p-3 rounded-xl bg-surface border border-line">
                {renderParticipantPhotoControl(
                  resolveParticipantGroup(checkinModalStudent),
                  checkinModalStudent.photoDataUrl,
                  'saffron',
                  'reporting-modal'
                )}
                <div className="text-xs space-y-0.5 min-w-0">
                  <p className="font-bold text-ochre-deep">
                    {checkinModalStudent.panchayatName} · {checkinModalStudent.circleName || '—'}
                  </p>
                  <p className="text-ink-muted truncate">{checkinModalStudent.schoolName}</p>
                  <p className="text-ink-muted">
                    Father: <strong className="text-ink">{checkinModalStudent.fatherName || '—'}</strong> · DOB:{' '}
                    <strong className="text-ink">{formatDobSlash(checkinModalStudent.dob)}</strong> · Grp{' '}
                    {checkinModalStudent.groupCode} ({checkinModalStudent.gender})
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-ochre-deep mb-1">
                    Time of Arrival (23/12/2026) *
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="time"
                      required
                      value={arrivalTime}
                      onChange={(e) => setArrivalTime(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl border border-line text-sm focus:outline-none focus:border-saffron"
                    />
                    <button
                      type="button"
                      onClick={() => setArrivalTime(getCurrentTimeHHMM())}
                      className="px-3 py-2 rounded-xl bg-saffron-soft text-ochre-deep text-xs font-bold hover:bg-saffron hover:text-white cursor-pointer"
                    >
                      Now
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-ochre-deep mb-1">
                    Room Allocation *
                  </label>
                  <input
                    type="text"
                    value={roomAllocated}
                    onChange={(e) => setRoomAllocated(e.target.value)}
                    placeholder="e.g. Block A - Room 102"
                    list="student-room-suggestions"
                    className="w-full px-3 py-2 rounded-xl border border-line text-sm focus:outline-none focus:border-saffron"
                  />
                  <datalist id="student-room-suggestions">
                    {roomOptionsForSubDiv(checkinModalStudent.panchayatId).map((r) => (
                      <option
                        key={r.id}
                        value={`${r.buildingOrBlock} - Room ${r.roomNumber}`}
                      />
                    ))}
                  </datalist>
                </div>
              </div>

              {roomOptionsForSubDiv(checkinModalStudent.panchayatId).length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Quick Select Pre-Allocated Room ({checkinModalStudent.panchayatName})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {roomOptionsForSubDiv(checkinModalStudent.panchayatId)
                      .slice(0, 6)
                      .map((r) => {
                        const label = `${r.buildingOrBlock} - Room ${r.roomNumber}`;
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setRoomAllocated(label)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                              roomAllocated === label
                                ? 'bg-ochre-deep text-white border-ochre-deep'
                                : 'bg-surface text-ochre-deep border-line hover:border-saffron'
                            }`}
                          >
                            {label} ({r.genderRestriction})
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-line p-3 space-y-2 bg-surface/50">
                  <label className="flex items-center gap-2 text-xs font-bold text-ochre-deep cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sportsKitDistributed}
                      onChange={(e) => setSportsKitDistributed(e.target.checked)}
                      className="size-4 accent-saffron"
                    />
                    <PackageCheck className="size-4 text-saffron" />
                    Sports Kit Distributed
                  </label>
                  {sportsKitDistributed && (
                    <input
                      type="text"
                      value={kitDetails}
                      onChange={(e) => setKitDetails(e.target.value)}
                      placeholder="Kit details (e.g. Jersey + Chest Tag)"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs"
                    />
                  )}
                </div>

                <div className="rounded-xl border border-line p-3 space-y-2 bg-surface/50">
                  <label className="flex items-center gap-2 text-xs font-bold text-ochre-deep cursor-pointer">
                    <input
                      type="checkbox"
                      checked={foodCouponDistributed}
                      onChange={(e) => setFoodCouponDistributed(e.target.checked)}
                      className="size-4 accent-saffron"
                    />
                    <Utensils className="size-4 text-saffron" />
                    Food Coupon Distributed
                  </label>
                  {foodCouponDistributed && (
                    <input
                      type="text"
                      value={couponSerial}
                      onChange={(e) => setCouponSerial(e.target.value)}
                      placeholder="Coupon serial (e.g. FC-102)"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs"
                    />
                  )}
                </div>
              </div>

              <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50/70 p-3.5">
                <label className="flex items-center gap-2.5 text-sm font-extrabold text-emerald-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={roomEntryAllowed}
                    onChange={(e) => setRoomEntryAllowed(e.target.checked)}
                    className="size-4 accent-emerald-600"
                  />
                  <DoorOpen className="size-4 text-emerald-700" />
                  Allow Student to Enter Allocated Room
                </label>
                <p className="text-[11px] text-emerald-800 mt-1 ml-6">
                  Enable once arrival, room allocation, sports kit, and food coupon distribution are completed.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Remarks (Optional)</label>
                <input
                  type="text"
                  value={registrationRemarks}
                  onChange={(e) => setRegistrationRemarks(e.target.value)}
                  placeholder="Any check-in notes..."
                  className="w-full px-3 py-2 rounded-xl border border-line text-sm focus:outline-none focus:border-saffron"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-line">
                <span className="text-[11px] text-ink-muted">
                  Registrar (Auto): <strong className="text-ochre-deep">{actorName}</strong>
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setCheckinModalStudent(null)}
                    className="px-4 py-2 rounded-xl border border-line text-xs font-bold text-ink-muted hover:text-ochre-deep cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingCheckin}
                    className="px-5 py-2 rounded-xl bg-saffron text-white text-xs font-bold hover:bg-saffron-hover disabled:opacity-60 cursor-pointer"
                  >
                    {savingCheckin ? 'Saving...' : 'Save Registration'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: DOCUMENT VERIFICATION (NAME, FATHER'S NAME, DOB) + ADMIN-ONLY IDENTITY EDIT */}
      {verifyModalStudent && (
        <div className="fixed inset-0 z-50 bg-ochre-deep/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white border border-line shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 bg-emerald-800 text-white flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                  Document Verification Desk · 23/12/2026
                </p>
                <h3 className="font-display text-lg font-extrabold">{verifyModalStudent.fullName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setVerifyModalStudent(null)}
                className="p-1.5 rounded-xl hover:bg-white/15 cursor-pointer"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {/* Auto-detected Verifier Banner */}
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-emerald-950">
                  <KeyRound className="size-4 text-emerald-700 shrink-0" />
                  <span>
                    Verifier Name (Auto-detected from Login):{' '}
                    <strong className="font-extrabold">{actorName}</strong>
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-[10px] font-bold text-emerald-800">
                  LOCKED
                </span>
              </div>

              {/* Student Official Identity Summary */}
              <div className="rounded-xl border border-line bg-surface/60 p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {renderParticipantPhotoControl(
                      resolveParticipantGroup(verifyModalStudent),
                      verifyModalStudent.photoDataUrl,
                      'emerald',
                      'verify-modal'
                    )}
                    <div className="space-y-0.5 text-xs">
                      <p className="text-ink-muted">
                        Student Name: <strong className="text-sm text-ochre-deep">{verifyModalStudent.fullName}</strong>
                      </p>
                      <p className="text-ink-muted">
                        Father’s Name: <strong className="text-sm text-ochre-deep">{verifyModalStudent.fatherName || '—'}</strong>
                      </p>
                      <p className="text-ink-muted">
                        Date of Birth:{' '}
                        <strong className="text-sm font-mono text-ochre-deep">
                          {formatDobSlash(verifyModalStudent.dob)}
                        </strong>
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {verifyModalStudent.panchayatName} · {verifyModalStudent.circleName || '—'} ·{' '}
                        {verifyModalStudent.schoolName}
                      </p>
                    </div>
                  </div>

                  {canEditStudentIdentity ? (
                    <button
                      type="button"
                      onClick={() => setAdminEditingIdentity((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-saffron text-white text-xs font-bold hover:bg-saffron-hover cursor-pointer shrink-0"
                    >
                      <Edit3 className="size-3.5" />
                      {adminEditingIdentity ? 'Close Edit' : 'Edit Details (Admin)'}
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold shrink-0">
                      <Lock className="size-3" />
                      Admin-Only Edit
                    </span>
                  )}
                </div>

                {/* Admin-Only Inline Editor for Name, Father's Name, DOB */}
                {canEditStudentIdentity && adminEditingIdentity && (
                  <div className="mt-3 pt-3 border-t border-line space-y-3 bg-white rounded-xl p-3.5">
                    <p className="text-xs font-extrabold text-saffron">
                      Admin Correction — Updates Master Student Record &amp; Verification Log Atomically
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold text-ochre-deep mb-1">Student Name *</label>
                        <input
                          type="text"
                          value={editFullName}
                          onChange={(e) => setEditFullName(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-line text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-ochre-deep mb-1">Father’s Name *</label>
                        <input
                          type="text"
                          value={editFatherName}
                          onChange={(e) => setEditFatherName(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-line text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-ochre-deep mb-1">Date of Birth *</label>
                        <input
                          type="date"
                          value={editDob}
                          onChange={(e) => setEditDob(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-line text-sm"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold text-ochre-deep mb-1">
                          Correction Audit Note
                        </label>
                        <input
                          type="text"
                          value={editCorrectionNote}
                          onChange={(e) => setEditCorrectionNote(e.target.value)}
                          placeholder="e.g. Spelling corrected per Birth Certificate"
                          className="w-full px-3 py-2 rounded-lg border border-line text-xs"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setAdminEditingIdentity(false)}
                        className="px-3 py-1.5 rounded-lg border border-line text-xs font-bold text-ink-muted cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={savingAdminEdit}
                        onClick={() => void handleAdminUpdateIdentity()}
                        className="px-4 py-1.5 rounded-lg bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark disabled:opacity-60 cursor-pointer"
                      >
                        {savingAdminEdit ? 'Updating...' : 'Save Admin Correction'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* 3-Point Document Verification Checklist */}
              <form onSubmit={handleSaveVerification} className="space-y-4">
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                    Verify Original Documents (Birth Certificate / School ID)
                  </p>
                  <label className="flex items-center justify-between p-3 rounded-xl border border-line bg-white hover:border-emerald-400 cursor-pointer">
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={nameVerified}
                        onChange={(e) => setNameVerified(e.target.checked)}
                        className="size-4 accent-emerald-600"
                      />
                      <span className="text-sm font-bold text-ochre-deep">1. Student Name Verified</span>
                    </div>
                    <span className="text-xs font-semibold text-ink-muted">{verifyModalStudent.fullName}</span>
                  </label>

                  <label className="flex items-center justify-between p-3 rounded-xl border border-line bg-white hover:border-emerald-400 cursor-pointer">
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={fatherNameVerified}
                        onChange={(e) => setFatherNameVerified(e.target.checked)}
                        className="size-4 accent-emerald-600"
                      />
                      <span className="text-sm font-bold text-ochre-deep">2. Father’s Name Verified</span>
                    </div>
                    <span className="text-xs font-semibold text-ink-muted">
                      {verifyModalStudent.fatherName || '—'}
                    </span>
                  </label>

                  <label className="flex items-center justify-between p-3 rounded-xl border border-line bg-white hover:border-emerald-400 cursor-pointer">
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={dobVerified}
                        onChange={(e) => setDobVerified(e.target.checked)}
                        className="size-4 accent-emerald-600"
                      />
                      <span className="text-sm font-bold text-ochre-deep">3. Date of Birth Verified</span>
                    </div>
                    <span className="text-xs font-mono font-bold text-ink-muted">
                      {formatDobSlash(verifyModalStudent.dob)}
                    </span>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setVerificationStatus('verified')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border flex items-center justify-center gap-1.5 cursor-pointer ${
                      verificationStatus === 'verified'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-surface text-emerald-800 border-line'
                    }`}
                  >
                    <CheckCircle2 className="size-4" />
                    Mark All Verified
                  </button>
                  <button
                    type="button"
                    onClick={() => setVerificationStatus('discrepancy')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border flex items-center justify-center gap-1.5 cursor-pointer ${
                      verificationStatus === 'discrepancy'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-surface text-rose-700 border-line'
                    }`}
                  >
                    <AlertTriangle className="size-4" />
                    Flag Discrepancy (Needs Admin)
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-bold text-ochre-deep mb-1">
                    Verification Remarks {verificationStatus === 'discrepancy' ? '(Describe mismatch for Admin)' : '(Optional)'}
                  </label>
                  <textarea
                    rows={2}
                    value={verificationRemarks}
                    onChange={(e) => setVerificationRemarks(e.target.value)}
                    placeholder="e.g. All matched with Birth Certificate, or DOB mismatch — Admin correction requested"
                    className="w-full px-3 py-2 rounded-xl border border-line text-sm focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-line">
                  <button
                    type="button"
                    onClick={() => setVerifyModalStudent(null)}
                    className="px-4 py-2 rounded-xl border border-line text-xs font-bold text-ink-muted cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingVerify}
                    className={`px-5 py-2 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-60 ${
                      verificationStatus === 'discrepancy'
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : 'bg-emerald-700 hover:bg-emerald-800'
                    }`}
                  >
                    {savingVerify ? 'Saving...' : 'Confirm & Stamp Verification'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
