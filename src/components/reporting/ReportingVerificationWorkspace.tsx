import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  BedDouble,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  DoorOpen,
  Edit3,
  KeyRound,
  Lock,
  PackageCheck,
  Plus,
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
import {
  ALL_OFFICIAL_DPSC_CIRCLES,
  DEFAULT_PANCHAYATS,
  formatDobSlash,
  formatTime24To12,
  generateAttendantPassCode,
  getCirclesForSubDivision,
  getCurrentTimeHHMM,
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

  const defaultTab: WorkspaceSubTab = canRegister ? 'student_reporting' : 'verification';
  const [activeTab, setActiveTab] = useState<WorkspaceSubTab>(defaultTab);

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

  // Verification filters
  const [verifyFilter, setVerifyFilter] = useState<'registered_only' | 'all' | 'verified' | 'discrepancy' | 'pending_verify'>(
    'registered_only'
  );
  const [verifySearch, setVerifySearch] = useState('');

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
  const [attArrivalTime, setAttArrivalTime] = useState(getCurrentTimeHHMM());
  const [attRoom, setAttRoom] = useState('');
  const [attFoodCoupon, setAttFoodCoupon] = useState(true);
  const [attCouponSerial, setAttCouponSerial] = useState('');
  const [attKitBadge, setAttKitBadge] = useState(true);
  const [attRoomEntry, setAttRoomEntry] = useState(true);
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

  const filteredReportingStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedStudents.filter((s) => {
      if (selectedSubDiv !== 'ALL' && s.panchayatId !== selectedSubDiv) return false;
      const c = checkinMap.get(s.id);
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
  }, [scopedStudents, selectedSubDiv, statusFilter, searchQuery, checkinMap]);

  const filteredVerificationStudents = useMemo(() => {
    const q = verifySearch.trim().toLowerCase();
    return scopedStudents.filter((s) => {
      if (selectedSubDiv !== 'ALL' && s.panchayatId !== selectedSubDiv) return false;
      const c = checkinMap.get(s.id);
      if (verifyFilter === 'registered_only' && !c?.registered) return false;
      if (verifyFilter === 'verified' && c?.verificationStatus !== 'verified') return false;
      if (verifyFilter === 'discrepancy' && c?.verificationStatus !== 'discrepancy') return false;
      if (verifyFilter === 'pending_verify' && (!c?.registered || c.verificationStatus !== 'pending')) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        (s.fatherName || '').toLowerCase().includes(q) ||
        s.schoolName.toLowerCase().includes(q) ||
        (s.circleName || '').toLowerCase().includes(q) ||
        (s.chestNumber || '').toLowerCase().includes(q) ||
        (c?.verifiedByName || '').toLowerCase().includes(q)
      );
    });
  }, [scopedStudents, selectedSubDiv, verifyFilter, verifySearch, checkinMap]);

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
      ? scopedStudents
      : scopedStudents.filter((s) => s.panchayatId === selectedSubDiv);
    let registered = 0;
    let kits = 0;
    let coupons = 0;
    let roomAllowed = 0;
    let verified = 0;
    let discrepancy = 0;
    base.forEach((s) => {
      const c = checkinMap.get(s.id);
      if (c?.registered) registered += 1;
      if (c?.sportsKitDistributed) kits += 1;
      if (c?.foodCouponDistributed) coupons += 1;
      if (c?.roomEntryAllowed) roomAllowed += 1;
      if (c?.verificationStatus === 'verified') verified += 1;
      if (c?.verificationStatus === 'discrepancy') discrepancy += 1;
    });
    return { total: base.length, registered, kits, coupons, roomAllowed, verified, discrepancy };
  }, [scopedStudents, selectedSubDiv, checkinMap]);

  const roomOptionsForSubDiv = (subDivId: string) => {
    return roomAllocations.filter(
      (r) => r.subDivisionId === 'ALL' || r.subDivisionId === subDivId
    );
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
      const existing = checkinMap.get(student.id);
      const ref = doc(db, 'studentCheckins', student.id);

      if (existing) {
        await updateDoc(ref, {
          reportingDate: REPORTING_DAY_DATE_ISO,
          registered: true,
          arrivalTime: arrivalTime.trim().slice(0, 24),
          roomAllocated: roomAllocated.trim().slice(0, 100),
          sportsKitDistributed,
          kitDetails: sportsKitDistributed ? kitDetails.trim().slice(0, 120) : '',
          foodCouponDistributed,
          couponSerial: foodCouponDistributed ? couponSerial.trim().slice(0, 60) : '',
          roomEntryAllowed,
          registrationRemarks: registrationRemarks.trim().slice(0, 300),
          registeredByUid: actorUid,
          registeredByName: actorName.trim().slice(0, 120),
          registeredAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          studentId: student.id,
          registrationId: student.registrationId || 'direct',
          refCode: student.refCode || 'N24P',
          panchayatId: student.panchayatId,
          panchayatName: student.panchayatName,
          circleName: (student.circleName || '').slice(0, 100),
          schoolName: (student.schoolName || '').slice(0, 160),
          fullName: student.fullName.slice(0, 120),
          fatherName: (student.fatherName || '').slice(0, 120),
          dob: (student.dob || '').slice(0, 20),
          className: (student.className || '').slice(0, 32),
          gender: student.gender,
          groupCode: student.groupCode,
          chestNumber: (student.chestNumber || '').slice(0, 24),
          penId: (student.penId || '').slice(0, 40),
          reportingDate: REPORTING_DAY_DATE_ISO,
          registered: true,
          arrivalTime: arrivalTime.trim().slice(0, 24),
          roomAllocated: roomAllocated.trim().slice(0, 100),
          sportsKitDistributed,
          kitDetails: sportsKitDistributed ? kitDetails.trim().slice(0, 120) : '',
          foodCouponDistributed,
          couponSerial: foodCouponDistributed ? couponSerial.trim().slice(0, 60) : '',
          roomEntryAllowed,
          registrationRemarks: registrationRemarks.trim().slice(0, 300),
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
        });
      }

      onShowToast(
        'success',
        `${student.fullName} registered for ${REPORTING_DAY_LABEL}${roomEntryAllowed ? ' — Room Entry Allowed.' : '.'}`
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
    const existing = checkinMap.get(student.id);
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
    const existing = checkinMap.get(student.id);

    if (!existing?.registered && mode !== 'admin') {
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
      const ref = doc(db, 'studentCheckins', student.id);
      if (existing) {
        await updateDoc(ref, {
          verificationStatus,
          nameVerified,
          fatherNameVerified,
          dobVerified,
          verificationRemarks: verificationRemarks.trim().slice(0, 300),
          verifiedByUid: actorUid,
          verifiedByName: actorName.trim().slice(0, 120),
          verifiedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (mode === 'admin') {
        // Admin can create + verify directly if needed
        await setDoc(ref, {
          studentId: student.id,
          registrationId: student.registrationId || 'direct',
          refCode: student.refCode || 'N24P',
          panchayatId: student.panchayatId,
          panchayatName: student.panchayatName,
          circleName: (student.circleName || '').slice(0, 100),
          schoolName: (student.schoolName || '').slice(0, 160),
          fullName: student.fullName.slice(0, 120),
          fatherName: (student.fatherName || '').slice(0, 120),
          dob: (student.dob || '').slice(0, 20),
          className: (student.className || '').slice(0, 32),
          gender: student.gender,
          groupCode: student.groupCode,
          chestNumber: (student.chestNumber || '').slice(0, 24),
          penId: (student.penId || '').slice(0, 40),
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
          verificationStatus,
          nameVerified,
          fatherNameVerified,
          dobVerified,
          verificationRemarks: verificationRemarks.trim().slice(0, 300),
          verifiedByUid: actorUid,
          verifiedByName: actorName.trim().slice(0, 120),
          verifiedAt: serverTimestamp(),
          adminCorrectionNote: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      onShowToast(
        'success',
        verificationStatus === 'verified'
          ? `${student.fullName} verified by ${actorName}.`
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
      setAttArrivalTime(getCurrentTimeHHMM());
      setAttCouponSerial('');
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
            Sub-Division student lists auto-load from submitted records. Students enter rooms only after check-in, kit/coupon &amp; room allocation. Verifier identity is auto-stamped from login; only Admin can edit Name, Father’s Name, or DOB.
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
              All Sub-Divs ({scopedStudents.length})
            </button>
          )}
          {availableSubDivisions.map((sd) => {
            const count = scopedStudents.filter((s) => s.panchayatId === sd.id).length;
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
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Total Students</p>
          <p className="font-display text-2xl font-extrabold text-ochre-deep mt-1">{stats.total}</p>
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
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="size-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student, father, chest no, circle, school, or room..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-line bg-white text-sm focus:outline-none focus:border-saffron"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Students' },
                  { id: 'pending', label: 'Not Reported' },
                  { id: 'registered', label: 'Reported' },
                  { id: 'room_allowed', label: 'Room Allowed' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                    statusFilter === f.id
                      ? 'bg-saffron text-white'
                      : 'bg-white border border-line text-ink-muted hover:text-ochre-deep'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-white overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-surface border-b border-line text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    <th className="py-3 px-3">Student &amp; Photo</th>
                    <th className="py-3 px-3">Sub-Div / Circle</th>
                    <th className="py-3 px-3">Arrival &amp; Room</th>
                    <th className="py-3 px-3">Kit &amp; Coupon</th>
                    <th className="py-3 px-3">Room Entry</th>
                    <th className="py-3 px-3">Verification</th>
                    <th className="py-3 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filteredReportingStudents.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-ink-muted">
                        No students match your current Sub-Division or search filter.
                      </td>
                    </tr>
                  ) : (
                    filteredReportingStudents.map((s) => {
                      const c = checkinMap.get(s.id);
                      return (
                        <tr key={s.id} className="hover:bg-canvas/70 transition-colors">
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2.5">
                              {s.photoDataUrl ? (
                                <img
                                  src={s.photoDataUrl}
                                  alt={s.fullName}
                                  loading="lazy"
                                  decoding="async"
                                  className="size-10 rounded-lg object-cover border border-line shrink-0 bg-surface"
                                />
                              ) : (
                                <div className="size-10 rounded-lg bg-saffron-soft text-ochre-deep font-extrabold text-xs flex items-center justify-center shrink-0">
                                  {s.fullName.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="font-bold text-ochre-deep truncate">{s.fullName}</p>
                                <p className="text-[11px] text-ink-muted truncate">
                                  F: {s.fatherName || '—'} · DOB: {formatDobSlash(s.dob)}
                                </p>
                                <p className="text-[11px] text-ink-muted truncate">
                                  {s.chestNumber ? `Chest #${s.chestNumber}` : 'No Chest'} · Grp {s.groupCode} ({s.gender}) · {s.schoolName}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-semibold text-ink">{s.panchayatName}</p>
                            <p className="text-[11px] text-ink-muted">{s.circleName || '—'}</p>
                          </td>
                          <td className="py-3 px-3">
                            {c?.registered ? (
                              <div className="space-y-0.5">
                                <p className="font-bold text-emerald-700 inline-flex items-center gap-1">
                                  <Clock className="size-3.5" />
                                  {formatTime24To12(c.arrivalTime)}
                                </p>
                                <p className="text-xs text-ochre-deep font-semibold flex items-center gap-1">
                                  <BedDouble className="size-3.5 text-saffron shrink-0" />
                                  {c.roomAllocated || 'Room Not Assigned'}
                                </p>
                              </div>
                            ) : (
                              <span className="text-xs text-ink-muted">Not Reported Yet</span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            {c?.registered ? (
                              <div className="flex flex-wrap gap-1">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                    c.sportsKitDistributed
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : 'bg-surface text-ink-muted border border-line'
                                  }`}
                                >
                                  Kit: {c.sportsKitDistributed ? 'Issued' : 'No'}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                    c.foodCouponDistributed
                                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                      : 'bg-surface text-ink-muted border border-line'
                                  }`}
                                >
                                  Coupon: {c.foodCouponDistributed ? (c.couponSerial || 'Issued') : 'No'}
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-ink-muted">—</span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            {c?.roomEntryAllowed ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-bold">
                                <DoorOpen className="size-3.5" />
                                Allowed
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface border border-line text-ink-muted text-xs font-semibold">
                                Pending
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            {c?.verificationStatus === 'verified' ? (
                              <div>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                                  <CheckCircle2 className="size-3" /> Verified
                                </span>
                                <p className="text-[10px] text-ink-muted mt-0.5">By: {c.verifiedByName}</p>
                              </div>
                            ) : c?.verificationStatus === 'discrepancy' ? (
                              <div>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
                                  <AlertTriangle className="size-3" /> Discrepancy
                                </span>
                                <p className="text-[10px] text-ink-muted mt-0.5">By: {c.verifiedByName}</p>
                              </div>
                            ) : (
                              <span className="text-xs text-ink-muted">Pending</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => openCheckinModal(s)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                                c?.registered
                                  ? 'bg-surface border border-line text-ochre-deep hover:border-saffron'
                                  : 'bg-saffron text-white hover:bg-saffron-hover shadow-sm'
                              }`}
                            >
                              <ClipboardCheck className="size-3.5" />
                              {c?.registered ? 'Update Check-In' : 'Register & Allocate'}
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
                ['Teacher', 'Guardian', 'Guest', 'Volunteer', 'Judge', 'Committee Member', 'Official', 'Other'] as const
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
                  {t === 'Teacher' ? 'Teacher' : t === 'Committee Member' ? 'Member' : t}
                </button>
              ))}
            </div>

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
                  placeholder="e.g. Escort Teacher - ABC Primary School, or Invited Guest"
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Linked Student (Optional)</label>
                <input
                  type="text"
                  value={attLinkedStudent}
                  onChange={(e) => setAttLinkedStudent(e.target.value)}
                  placeholder="Student name"
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Student Chest No.</label>
                <input
                  type="text"
                  value={attLinkedChest}
                  onChange={(e) => setAttLinkedChest(e.target.value)}
                  placeholder="e.g. 104"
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

            <div className="rounded-xl bg-surface border border-line p-3 space-y-2.5">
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
              {savingAttendant ? 'Saving Registration...' : `Register ${attType} for ${REPORTING_DAY_LABEL}`}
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

          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="size-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={verifySearch}
                onChange={(e) => setVerifySearch(e.target.value)}
                placeholder="Search student name, father's name, chest no, school, or verifier..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-line bg-white text-sm focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'registered_only', label: 'Reported (Ready to Verify)' },
                  { id: 'pending_verify', label: 'Pending Verification' },
                  { id: 'verified', label: 'Verified' },
                  { id: 'discrepancy', label: 'Discrepancy' },
                  { id: 'all', label: 'All Submitted' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setVerifyFilter(f.id)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                    verifyFilter === f.id
                      ? 'bg-emerald-700 text-white'
                      : 'bg-white border border-line text-ink-muted hover:text-ochre-deep'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-white overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-surface border-b border-line text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    <th className="py-3 px-3">Student Name &amp; Photo</th>
                    <th className="py-3 px-3">Father’s Name</th>
                    <th className="py-3 px-3">Date of Birth</th>
                    <th className="py-3 px-3">Sub-Div / Circle</th>
                    <th className="py-3 px-3">3-Point Check</th>
                    <th className="py-3 px-3">Status &amp; Auto Verifier</th>
                    <th className="py-3 px-3 text-right">Verify</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filteredVerificationStudents.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-ink-muted">
                        No students in this verification queue. Students appear automatically after Reporting Desk check-in (or switch filter to "All Submitted").
                      </td>
                    </tr>
                  ) : (
                    filteredVerificationStudents.map((s) => {
                      const c = checkinMap.get(s.id);
                      const isRegistered = Boolean(c?.registered);
                      return (
                        <tr key={s.id} className="hover:bg-canvas/70 transition-colors">
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2.5">
                              {s.photoDataUrl ? (
                                <img
                                  src={s.photoDataUrl}
                                  alt={s.fullName}
                                  loading="lazy"
                                  decoding="async"
                                  className="size-10 rounded-lg object-cover border border-line shrink-0 bg-surface"
                                />
                              ) : (
                                <div className="size-10 rounded-lg bg-emerald-50 text-emerald-800 font-extrabold text-xs flex items-center justify-center shrink-0">
                                  {s.fullName.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div>
                                <p className="font-bold text-ochre-deep">{s.fullName}</p>
                                <p className="text-[11px] text-ink-muted">
                                  {s.chestNumber ? `Chest #${s.chestNumber}` : 'No Chest'} · Grp {s.groupCode} ({s.gender})
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 font-semibold text-ink">{s.fatherName || '—'}</td>
                          <td className="py-3 px-3 font-mono font-bold text-ochre-deep">
                            {formatDobSlash(s.dob)}
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-semibold text-ink">{s.panchayatName}</p>
                            <p className="text-[11px] text-ink-muted">{s.circleName || s.schoolName}</p>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex flex-wrap gap-1">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  c?.nameVerified
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-surface text-ink-muted border border-line'
                                }`}
                              >
                                Name
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  c?.fatherNameVerified
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-surface text-ink-muted border border-line'
                                }`}
                              >
                                Father
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  c?.dobVerified
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-surface text-ink-muted border border-line'
                                }`}
                              >
                                DOB
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            {c?.verificationStatus === 'verified' ? (
                              <div>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                                  <CheckCircle2 className="size-3" /> VERIFIED
                                </span>
                                <p className="text-[11px] text-emerald-900 font-semibold mt-0.5">
                                  By: {c.verifiedByName}
                                </p>
                              </div>
                            ) : c?.verificationStatus === 'discrepancy' ? (
                              <div>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[11px] font-bold">
                                  <AlertTriangle className="size-3" /> DISCREPANCY
                                </span>
                                <p className="text-[11px] text-rose-800 font-semibold mt-0.5">
                                  By: {c.verifiedByName}
                                </p>
                                {c.verificationRemarks && (
                                  <p className="text-[10px] text-ink-muted max-w-[200px] truncate">
                                    {c.verificationRemarks}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-ink-muted">
                                {isRegistered ? 'Awaiting Verification' : 'Not Reported Yet'}
                              </span>
                            )}
                            {c?.adminCorrectionNote && (
                              <p className="text-[10px] text-saffron font-semibold mt-0.5 max-w-[200px] truncate">
                                Admin Edit: {c.adminCorrectionNote}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <button
                              type="button"
                              disabled={!isRegistered && mode !== 'admin'}
                              onClick={() => openVerifyModal(s)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                            >
                              <UserCheck className="size-3.5" />
                              {c?.verificationStatus === 'verified' ? 'Review' : 'Verify Docs'}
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
                {checkinModalStudent.photoDataUrl ? (
                  <img
                    src={checkinModalStudent.photoDataUrl}
                    alt={checkinModalStudent.fullName}
                    loading="lazy"
                    decoding="async"
                    className="size-14 rounded-xl object-cover border border-line shrink-0"
                  />
                ) : (
                  <div className="size-14 rounded-xl bg-saffron-soft text-ochre-deep font-extrabold flex items-center justify-center shrink-0">
                    <Users className="size-6" />
                  </div>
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
                  <div className="flex items-center gap-3">
                    {verifyModalStudent.photoDataUrl ? (
                      <img
                        src={verifyModalStudent.photoDataUrl}
                        alt={verifyModalStudent.fullName}
                        loading="lazy"
                        decoding="async"
                        className="size-16 rounded-xl object-cover border border-line shrink-0"
                      />
                    ) : (
                      <div className="size-16 rounded-xl bg-emerald-100 text-emerald-800 font-extrabold text-lg flex items-center justify-center shrink-0">
                        {verifyModalStudent.fullName.slice(0, 2).toUpperCase()}
                      </div>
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
