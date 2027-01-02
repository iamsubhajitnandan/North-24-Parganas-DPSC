import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BellRing,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Hash,
  Images,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Megaphone,
  MessageSquareWarning,
  Plus,
  Save,
  ShieldCheck,
  Smartphone,
  Trash2,
  Trophy,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import dpscSportsArchiveImg from '../assets/images/dpsc_sports_archive_1798128632977.jpg';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  appendStatusHistory,
  ASSET_IMAGES,
  buildSafePortalConfigPayload,
  COMMITTEE_ROLES,
  createStatusMovement,
  DEFAULT_SUBMISSION_DEADLINE_ISO,
  DEFAULT_SUBMISSION_DEADLINE_LABEL,
  detectDuplicatePenIds,
  formatDeadlineLabelFromIstLocal,
  formatDobSlash,
  generateRefCode,
  getOfficialPanchayatName,
  isGymnasticsOlderInSmallerGroup,
  isoToIstDatetimeLocal,
  istDatetimeLocalToIso,
  normalizePenId,
  OFFICIAL_32_EVENT_SLOTS,
  OFFICIAL_ANDROID_APP_URL,
  PORTAL_CONFIG_DOC_ID,
  sanitizeDocId,
  SI_AUTH_EMAIL,
  SI_LOGIN_ID,
  statusLabel,
  statusMovementTitle,
} from '../data/defaults';
import { useFirebase } from '../context/FirebaseContext';
import { db, handleFirestoreError } from '../lib/firebase';
import { checkEmailServerStatus, dispatchSchoolPdfEmail, downloadCsv } from '../lib/emailHelper';
import { generateIndividualParticipantFormsPdf, generateSchoolCandidatesPdf } from '../lib/pdfExport';
import {
  buildDefaultCertOptions,
  extractCertificateEntriesFromResults,
  generateWinnerCertificatesPdf,
} from '../lib/certificateGenerator';
import { syncIssuedCertificatesForResult } from '../lib/certificateIssuer';
import { AdminAnalytics } from '../components/admin/AdminAnalytics';
import { ActivityLogsPanel } from '../components/admin/ActivityLogsPanel';
import { AdminUniversalRegistrationPanel } from '../components/admin/AdminUniversalRegistrationPanel';
import { CoordinatorsManager } from '../components/admin/CoordinatorsManager';
import { SubdivisionLoginsPanel } from '../components/admin/SubdivisionLoginsPanel';
import { PrintCenter } from '../components/admin/PrintCenter';
import { StaffAdminPanel } from '../components/admin/StaffAdminPanel';
import { OfficialsManager } from '../components/admin/OfficialsManager';
import { IdentityCardStudio } from '../components/admin/IdentityCardStudio';
import { JudgesManagerPanel } from '../components/admin/JudgesManagerPanel';
import { JudgeSubmissionReviewModal } from '../components/admin/JudgeSubmissionReviewModal';
import { playCallingDeskChime } from '../lib/audioChime';
import { HomeDignitariesManager } from '../components/admin/HomeDignitariesManager';
import { DpscNoticesManager } from '../components/admin/DpscNoticesManager';
import { ChairmanAppointmentsManager } from '../components/admin/ChairmanAppointmentsManager';
import { GrievancesManager } from '../components/admin/GrievancesManager';
import { PortalDetailsManager } from '../components/admin/PortalDetailsManager';
import { PhotoGalleryManager } from '../components/admin/PhotoGalleryManager';
import { OfficialFormsManager } from '../components/admin/OfficialFormsManager';
import type {
  AppointmentSubmission,
  GalleryPhotoRecord,
  GrievanceSubmission,
  OfficialFormRecord,
} from '../data/dpscPortalData';
import { PreSportsArrangementsPanel } from '../components/admin/PreSportsArrangementsPanel';
import { ReportingDayManagerPanel } from '../components/admin/ReportingDayManagerPanel';
import { SchoolModal, StudentModal } from '../components/admin/SchoolStudentModals';
import { RuleViolationAuditPanel } from '../components/admin/RuleViolationAuditPanel';
import { EventClashCheckerPanel } from '../components/admin/EventClashCheckerPanel';
import { DeskControlsManager } from '../components/DeskControlsManager';
import {
  parseUndoSnapshot,
  recordActivityLog,
  resolveActivityActor,
  stripNoticeForUndo,
  type ActivityUndoSnapshot,
} from '../lib/activityLogger';
import { auditAllStudentsForViolations } from '../lib/ruleAudit';
import {
  OperationType,
  type ActivityLogActionType,
  type ActivityLogRecord,
  type AdminUserRecord,
  type AttendantRegistrationRecord,
  type CommitteeMember,
  type DistrictOfficialRecord,
  type EventResultRecord,
  type ExtraordinaryOverrideStatus,
  type FieldRosterSchool,
  type FoodCouponAllocationRecord,
  type Gender,
  type GroupCode,
  type HomeDignitaryRecord,
  type JudgeAccountRecord,
  type JudgeResultSubmission,
  type LiveNotice,
  type NowPlayingMatchRecord,
  type OfficialNoticeRecord,
  type PanchayatId,
  type ParticipantAttendanceRecord,
  type PodiumEntry,
  type RegistrationStatus,
  type ReportingAccountRecord,
  type RoomAllocationRecord,
  type SchoolRegistration,
  type StudentCheckinRecord,
  type StudentEntry,
  type SubDivisionPosition,
  type TrackingProjection,
} from '../types/sports';

type AdminTab =
  | 'overview'
  | 'universal_reg'
  | 'reporting_day'
  | 'arrangements'
  | 'subdivision_logins'
  | 'coordinators'
  | 'officials'
  | 'id_cards'
  | 'submissions'
  | 'students'
  | 'audit'
  | 'clashes'
  | 'activity'
  | 'dpsc_notices'
  | 'notices'
  | 'pdfs'
  | 'judges'
  | 'results'
  | 'dignitaries'
  | 'committee'
  | 'staff'
  | 'app_download'
  | 'settings'
  | 'admins';

function emptyPodium(): PodiumEntry {
  return { studentName: '', schoolName: '', panchayatName: '', chestNumber: '', performance: '' };
}

export function AdminConsolePage({
  initialLoginMode = 'admin',
}: {
  initialLoginMode?: 'admin' | 'si';
}) {
  const {
    user,
    authReady,
    roleLoading,
    isAdmin,
    isPrimaryAdmin,
    isSiOfficial,
    hasAdminConsoleAccess,
    portalConfig,
    portalDetails,
    panchayatLocks,
    subdivisionAccounts,
    signInAsAdminWithGoogle,
    signInAsAdmin,
    signInAsSi,
    signOutUser,
    authError,
    clearAuthError,
  } = useFirebase();

  const [activeAdminSection, setActiveAdminSection] = useState<
    'menu' | 'notices' | 'gallery' | 'forms' | 'appointments' | 'grievances' | 'dignitaries' | 'details' | 'sports'
  >('menu');
  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    try {
      const target = sessionStorage.getItem('n24p_admin_target_tab') as AdminTab | null;
      if (target) {
        sessionStorage.removeItem('n24p_admin_target_tab');
        return target;
      }
    } catch {
      // ignore storage errors
    }
    return 'overview';
  });
  const [adminUserId, setAdminUserId] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [adminSubmitting, setAdminSubmitting] = useState(false);
  const [adminFeedback, setAdminFeedback] = useState<{ message: string; needsFirebaseSetup?: boolean } | null>(null);
  const [siLoginId, setSiLoginId] = useState('');
  const [siPassword, setSiPassword] = useState('');
  const [showSiPassword, setShowSiPassword] = useState(false);
  const [siSubmitting, setSiSubmitting] = useState(false);
  const [siFeedback, setSiFeedback] = useState<{ message: string; needsFirebaseSetup?: boolean } | null>(null);
  const [registrations, setRegistrations] = useState<SchoolRegistration[]>([]);
  const [students, setStudents] = useState<StudentEntry[]>([]);
  const [draftStudents, setDraftStudents] = useState<StudentEntry[]>([]);
  const [allResults, setAllResults] = useState<EventResultRecord[]>([]);
  const [coAdmins, setCoAdmins] = useState<AdminUserRecord[]>([]);
  const [adminLiveNotices, setAdminLiveNotices] = useState<LiveNotice[]>([]);
  const [adminDpscNotices, setAdminDpscNotices] = useState<OfficialNoticeRecord[]>([]);
  const [adminGalleryPhotos, setAdminGalleryPhotos] = useState<GalleryPhotoRecord[]>([]);
  const [adminOfficialForms, setAdminOfficialForms] = useState<OfficialFormRecord[]>([]);
  const [adminAppointments, setAdminAppointments] = useState<AppointmentSubmission[]>([]);
  const [adminGrievances, setAdminGrievances] = useState<GrievanceSubmission[]>([]);
  const [districtOfficials, setDistrictOfficials] = useState<DistrictOfficialRecord[]>([]);
  const [homeDignitaries, setHomeDignitaries] = useState<HomeDignitaryRecord[]>([]);
  const [roomAllocations, setRoomAllocations] = useState<RoomAllocationRecord[]>([]);
  const [foodCouponAllocations, setFoodCouponAllocations] = useState<FoodCouponAllocationRecord[]>([]);
  const [reportingAccounts, setReportingAccounts] = useState<ReportingAccountRecord[]>([]);
  const [studentCheckins, setStudentCheckins] = useState<StudentCheckinRecord[]>([]);
  const [attendantRegistrations, setAttendantRegistrations] = useState<AttendantRegistrationRecord[]>([]);
  const [judgeAccounts, setJudgeAccounts] = useState<JudgeAccountRecord[]>([]);
  const [judgeSubmissions, setJudgeSubmissions] = useState<JudgeResultSubmission[]>([]);
  const [reviewModalSubmissionId, setReviewModalSubmissionId] = useState<string | null>(null);
  const judgeSeenPendingSigsRef = useRef<Set<string>>(new Set());
  const judgeInitialLoadedRef = useRef(false);
  const [idCardStudioMode, setIdCardStudioMode] = useState<'students' | 'officials'>('students');
  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>([]);
  const [activityLogsLoading, setActivityLogsLoading] = useState(true);
  const [newNoticeText, setNewNoticeText] = useState('');
  const [newNoticePriority, setNewNoticePriority] = useState<'normal' | 'urgent'>('normal');
  const [loadingDb, setLoadingDb] = useState(true);
  const [emailConfigured, setEmailConfigured] = useState(false);

  const [actionBusy, setActionBusy] = useState(false);
  const [revertingLogId, setRevertingLogId] = useState<string | null>(null);
  const [togglingLockGpId, setTogglingLockGpId] = useState<PanchayatId | null>(null);
  const [toast, setToast] = useState<{ text: string; mailtoHref?: string } | null>(null);

  // Filters
  const [schoolGpFilter, setSchoolGpFilter] = useState<'ALL' | PanchayatId>('ALL');
  const [schoolStatusFilter, setSchoolStatusFilter] = useState<'ALL' | RegistrationStatus>('ALL');
  const [schoolSearch, setSchoolSearch] = useState('');

  const [stuGpFilter, setStuGpFilter] = useState<'ALL' | PanchayatId>('ALL');
  const [stuGroupFilter, setStuGroupFilter] = useState<'ALL' | GroupCode>('ALL');
  const [stuGenderFilter, setStuGenderFilter] = useState<'ALL' | Gender>('ALL');
  const [stuSearch, setStuSearch] = useState('');

  // Modals
  const [schoolModal, setSchoolModal] = useState<{ mode: 'create' | 'edit'; reg?: SchoolRegistration | null } | null>(null);
  const [studentModal, setStudentModal] = useState<{ mode: 'create' | 'edit'; stu?: StudentEntry | null } | null>(null);

  // Results editor state
  const resultFormRef = useRef<HTMLFormElement | null>(null);
  const [linkedNowPlayingMatchId, setLinkedNowPlayingMatchId] = useState<string | null>(null);
  const [linkedNowPlayingLabel, setLinkedNowPlayingLabel] = useState<string>('');
  const [selectedSlotKey, setSelectedSlotKey] = useState('a-shuttle-race__Boys');
  const [resultDraft, setResultDraft] = useState<{
    firstPlace: PodiumEntry;
    secondPlace: PodiumEntry;
    thirdPlace: PodiumEntry;
    published: boolean;
  }>({
    firstPlace: emptyPodium(),
    secondPlace: emptyPodium(),
    thirdPlace: emptyPodium(),
    published: true,
  });

  // Committee & Settings draft
  const [newMember, setNewMember] = useState({ name: '', role: COMMITTEE_ROLES[0], schoolOrUnit: '', phone: '' });
  const [designerDraft, setDesignerDraft] = useState(portalConfig.websiteDesigner);
  const [settingsDraft, setSettingsDraft] = useState({
    seasonLabel: portalConfig.seasonLabel,
    circleName: portalConfig.circleName,
    districtLabel: portalConfig.districtLabel,
    venue: portalConfig.venue,
    eventDates: portalConfig.eventDates,
    announcement: portalConfig.announcement,
    registrationOpen: portalConfig.registrationOpen,
    strictValidation: portalConfig.strictValidation,
    maxStateParticipations: portalConfig.maxStateParticipations,
    submissionDeadlineLocal: isoToIstDatetimeLocal(
      portalConfig.submissionDeadlineIso || DEFAULT_SUBMISSION_DEADLINE_ISO
    ),
    submissionDeadlineLabel: portalConfig.submissionDeadlineLabel || DEFAULT_SUBMISSION_DEADLINE_LABEL,
  });
  const [appDownloadDraft, setAppDownloadDraft] = useState({
    enabled: portalConfig.appDownloadEnabled ?? true,
    url: portalConfig.appDownloadUrl || OFFICIAL_ANDROID_APP_URL,
    title: portalConfig.appDownloadTitle || 'Download Official North 24 Parganas DPSC Android App',
    version: portalConfig.appDownloadVersion || 'v1.0',
    notes:
      portalConfig.appDownloadNotes ??
      'Install the official Android app on your mobile phone for quick access to 42nd Annual Sports 2026 notices, live results, Sub-Division participant tracking, and reporting updates.',
    updatedAt: portalConfig.appDownloadUpdatedAt || '',
  });
  const [appDownloadError, setAppDownloadError] = useState('');

  // Co-Admin form
  const [newAdminForm, setNewAdminForm] = useState({ uid: '', email: '', name: '' });

  const showToast = (text: string, mailtoHref?: string) => {
    setToast({ text, mailtoHref });
  };

  const logAdminAction = (
    actionType: ActivityLogActionType,
    title: string,
    details: string,
    extra?: {
      panchayatName?: string;
      refCode?: string;
      registrationId?: string;
      undoSnapshot?: ActivityUndoSnapshot;
    }
  ) => {
    const actor = resolveActivityActor({ user, isSiOfficial, isAdmin });
    if (!actor) return;
    void recordActivityLog({
      actor,
      actionType,
      title,
      details,
      panchayatName: extra?.panchayatName,
      refCode: extra?.refCode,
      registrationId: extra?.registrationId,
      undoSnapshot: extra?.undoSnapshot,
    });
  };

  useEffect(() => {
    setDesignerDraft(portalConfig.websiteDesigner);
    setSettingsDraft({
      seasonLabel: portalConfig.seasonLabel,
      circleName: portalConfig.circleName,
      districtLabel: portalConfig.districtLabel,
      venue: portalConfig.venue,
      eventDates: portalConfig.eventDates,
      announcement: portalConfig.announcement,
      registrationOpen: portalConfig.registrationOpen,
      strictValidation: portalConfig.strictValidation,
      maxStateParticipations: portalConfig.maxStateParticipations,
      submissionDeadlineLocal: isoToIstDatetimeLocal(
        portalConfig.submissionDeadlineIso || DEFAULT_SUBMISSION_DEADLINE_ISO
      ),
      submissionDeadlineLabel: portalConfig.submissionDeadlineLabel || DEFAULT_SUBMISSION_DEADLINE_LABEL,
    });
    setAppDownloadDraft({
      enabled: portalConfig.appDownloadEnabled ?? true,
      url: portalConfig.appDownloadUrl || OFFICIAL_ANDROID_APP_URL,
      title: portalConfig.appDownloadTitle || 'Download Official North 24 Parganas DPSC Android App',
      version: portalConfig.appDownloadVersion || 'v1.0',
      notes:
        portalConfig.appDownloadNotes ??
        'Install the official Android app on your mobile phone for quick access to 42nd Annual Sports 2026 notices, live results, Sub-Division participant tracking, and reporting updates.',
      updatedAt: portalConfig.appDownloadUpdatedAt || '',
    });
  }, [portalConfig]);

  useEffect(() => {
    void checkEmailServerStatus().then(setEmailConfigured);
  }, []);

  useEffect(() => {
    if ((activeTab === 'admins' || activeTab === 'activity') && !isAdmin) {
      setActiveTab('overview');
    }
  }, [activeTab, isAdmin]);

  useEffect(() => {
    if (!authReady || !hasAdminConsoleAccess) {
      setLoadingDb(false);
      return;
    }
    setLoadingDb(true);
    const unsubs = [
      onSnapshot(
        collection(db, 'registrations'),
        (snap) => {
          setRegistrations(
            snap.docs
              .map((d) => {
                const raw = d.data() as Omit<SchoolRegistration, 'id'>;
                return {
                  id: d.id,
                  ...raw,
                  panchayatName: getOfficialPanchayatName(raw.panchayatId, raw.panchayatName),
                };
              })
              .sort((a, b) => a.schoolName.localeCompare(b.schoolName))
          );
          setLoadingDb(false);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'registrations')
      ),
      onSnapshot(
        query(collection(db, 'students'), where('status', '==', 'submitted')),
        (snap) => {
          setStudents(
            snap.docs
              .map((d) => {
                const raw = d.data() as Omit<StudentEntry, 'id'>;
                return {
                  id: d.id,
                  ...raw,
                  panchayatName: getOfficialPanchayatName(raw.panchayatId, raw.panchayatName),
                };
              })
              .sort((a, b) => a.groupCode.localeCompare(b.groupCode) || a.fullName.localeCompare(b.fullName))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'students')
      ),
      onSnapshot(
        query(collection(db, 'students'), where('status', '==', 'draft')),
        (snap) => {
          setDraftStudents(
            snap.docs
              .map((d) => {
                const raw = d.data() as Omit<StudentEntry, 'id'>;
                return {
                  id: d.id,
                  ...raw,
                  panchayatName: getOfficialPanchayatName(raw.panchayatId, raw.panchayatName),
                };
              })
              .sort((a, b) => a.groupCode.localeCompare(b.groupCode) || a.fullName.localeCompare(b.fullName))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'students')
      ),
      onSnapshot(
        collection(db, 'results'),
        (snap) => {
          setAllResults(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventResultRecord, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'results')
      ),
      onSnapshot(
        collection(db, 'liveNotices'),
        (snap) => {
          setAdminLiveNotices(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<LiveNotice, 'id'>) }))
              .sort((a, b) => {
                const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
                const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
                return bSec - aSec;
              })
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'liveNotices')
      ),
      onSnapshot(
        query(collection(db, 'dpscNotices'), limit(200)),
        (snap) => {
          setAdminDpscNotices(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<OfficialNoticeRecord, 'id'>) }))
              .sort((a, b) => {
                if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
                  return a.isPinned ? -1 : 1;
                }
                const dateDiff = (b.date || '').localeCompare(a.date || '');
                if (dateDiff !== 0) return dateDiff;
                const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
                const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
                return bSec - aSec;
              })
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'dpscNotices')
      ),
      onSnapshot(
        query(collection(db, 'photoGallery'), limit(150)),
        (snap) => {
          setAdminGalleryPhotos(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<GalleryPhotoRecord, 'id'>) }))
              .sort((a, b) => {
                if ((a.displayOrder ?? 100) !== (b.displayOrder ?? 100)) {
                  return (a.displayOrder ?? 100) - (b.displayOrder ?? 100);
                }
                const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
                const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
                return bSec - aSec;
              })
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'photoGallery')
      ),
      onSnapshot(
        query(collection(db, 'officialForms'), limit(150)),
        (snap) => {
          setAdminOfficialForms(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<OfficialFormRecord, 'id'>) }))
              .sort((a, b) => {
                const codeDiff = (a.formCode || '').localeCompare(b.formCode || '');
                if (codeDiff !== 0) return codeDiff;
                return (a.title || '').localeCompare(b.title || '');
              })
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'officialForms')
      ),
      onSnapshot(
        collection(db, 'districtOfficials'),
        (snap) => {
          setDistrictOfficials(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DistrictOfficialRecord, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'districtOfficials')
      ),
      onSnapshot(
        collection(db, 'judgeAccounts'),
        (snap) => {
          setJudgeAccounts(
            snap.docs
              .map((d) => d.data() as JudgeAccountRecord)
              .sort((a, b) => a.loginId.localeCompare(b.loginId))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'judgeAccounts')
      ),
      onSnapshot(
        collection(db, 'judgeResultSubmissions'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<JudgeResultSubmission, 'id'>),
          }));
          setJudgeSubmissions(list);

          const pendingNow = list.filter((s) => s.status === 'pending');
          const sigOf = (s: JudgeResultSubmission): string => {
            const ts = s.updatedAt as { seconds?: number; nanoseconds?: number } | undefined;
            return `${s.id}__${ts?.seconds ?? 0}_${ts?.nanoseconds ?? 0}`;
          };

          if (!judgeInitialLoadedRef.current) {
            judgeInitialLoadedRef.current = true;
            const initialSet = new Set<string>();
            pendingNow.forEach((p) => initialSet.add(sigOf(p)));
            judgeSeenPendingSigsRef.current = initialSet;
            if (pendingNow.length > 0) {
              setToast({
                text: `${pendingNow.length} Judge result${pendingNow.length === 1 ? '' : 's'} waiting for your approval. Click the bell to review.`,
              });
            }
          } else {
            const brandNew: JudgeResultSubmission[] = [];
            pendingNow.forEach((p) => {
              const sig = sigOf(p);
              if (!judgeSeenPendingSigsRef.current.has(sig)) {
                judgeSeenPendingSigsRef.current.add(sig);
                brandNew.push(p);
              }
            });
            if (brandNew.length > 0) {
              const newest = brandNew[0];
              setReviewModalSubmissionId(newest.id);
              setToast({
                text: `NEW Judge Result: Group ${newest.groupCode} ${newest.gender} — ${newest.eventName} (by ${newest.judgeName}).`,
              });
              void playCallingDeskChime(true);
              if (
                typeof window !== 'undefined' &&
                'Notification' in window &&
                window.Notification.permission === 'granted'
              ) {
                try {
                  new window.Notification('New Judge Result Submitted', {
                    body: `Group ${newest.groupCode} ${newest.gender} — ${newest.eventName} (by ${newest.judgeName}). Open Admin Console to approve.`,
                  });
                } catch {
                  // Ignore browser notification failure
                }
              }
            }
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'judgeResultSubmissions')
      ),
      onSnapshot(
        query(collection(db, 'homeDignitaries'), limit(40)),
        (snap) => {
          setHomeDignitaries(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<HomeDignitaryRecord, 'id'>) }))
              .sort((a, b) => a.displayOrder - b.displayOrder || a.fullName.localeCompare(b.fullName))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'homeDignitaries')
      ),
      onSnapshot(
        query(collection(db, 'dpscAppointments'), limit(200)),
        (snap) => {
          setAdminAppointments(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<AppointmentSubmission, 'id'>) }))
              .sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'dpscAppointments')
      ),
      onSnapshot(
        query(collection(db, 'dpscGrievances'), limit(200)),
        (snap) => {
          setAdminGrievances(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<GrievanceSubmission, 'id'>) }))
              .sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'dpscGrievances')
      ),
      onSnapshot(
        query(collection(db, 'roomAllocations'), limit(200)),
        (snap) => {
          setRoomAllocations(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoomAllocationRecord, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'roomAllocations')
      ),
      onSnapshot(
        query(collection(db, 'foodCouponAllocations'), limit(200)),
        (snap) => {
          setFoodCouponAllocations(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FoodCouponAllocationRecord, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'foodCouponAllocations')
      ),
      onSnapshot(
        collection(db, 'reportingAccounts'),
        (snap) => {
          setReportingAccounts(
            snap.docs
              .map((d) => d.data() as ReportingAccountRecord)
              .sort((a, b) => a.loginId.localeCompare(b.loginId))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'reportingAccounts')
      ),
      onSnapshot(
        collection(db, 'studentCheckins'),
        (snap) => {
          setStudentCheckins(snap.docs.map((d) => d.data() as StudentCheckinRecord));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'studentCheckins')
      ),
      onSnapshot(
        collection(db, 'attendantRegistrations'),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AttendantRegistrationRecord, 'id'>) }))
            .sort((a, b) => {
              const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
              const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
              return bSec - aSec;
            });
          setAttendantRegistrations(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'attendantRegistrations')
      ),
    ];

    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'activityLogs'),
          (snap) => {
            setActivityLogs(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityLogRecord, 'id'>) }))
            );
            setActivityLogsLoading(false);
          },
          (err) => {
            setActivityLogsLoading(false);
            handleFirestoreError(err, OperationType.LIST, 'activityLogs');
          }
        ),
        onSnapshot(
          collection(db, 'admins'),
          (snap) => {
            setCoAdmins(snap.docs.map((d) => d.data() as AdminUserRecord));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'admins')
        )
      );
    } else {
      setActivityLogs([]);
      setActivityLogsLoading(false);
      setCoAdmins([]);
    }

    return () => unsubs.forEach((u) => u());
  }, [authReady, hasAdminConsoleAccess, isAdmin]);

  useEffect(() => {
    const [eventId, gender] = selectedSlotKey.split('__') as [string, Gender];
    const found = allResults.find((r) => r.eventId === eventId && r.gender === gender);
    if (found) {
      setResultDraft({
        firstPlace: { ...emptyPodium(), ...found.firstPlace },
        secondPlace: { ...emptyPodium(), ...found.secondPlace },
        thirdPlace: { ...emptyPodium(), ...found.thirdPlace },
        published: found.published,
      });
    } else {
      setResultDraft({
        firstPlace: emptyPodium(),
        secondPlace: emptyPodium(),
        thirdPlace: emptyPodium(),
        published: true,
      });
    }
  }, [selectedSlotKey, allResults]);

  const handleAddLiveNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const text = newNoticeText.trim().slice(0, 300);
    if (text.length < 2) {
      showToast('Enter a live notice message (at least 2 characters).');
      return;
    }
    setActionBusy(true);
    const id = sanitizeDocId(`notice_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
    try {
      await setDoc(doc(db, 'liveNotices', id), {
        text,
        priority: newNoticePriority,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      setNewNoticeText('');
      setNewNoticePriority('normal');
      logAdminAction('notice_updated', 'Published Live Scrolling Notice', `[${newNoticePriority.toUpperCase()}] ${text}`, {
        undoSnapshot: { kind: 'notice_create', noticeId: id },
      });
      showToast('Live scrolling notice published to the front page.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `liveNotices/${id}`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleLiveNotice = async (notice: LiveNotice) => {
    if (!user) return;
    setActionBusy(true);
    try {
      await updateDoc(doc(db, 'liveNotices', notice.id), {
        active: !notice.active,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      logAdminAction(
        'notice_updated',
        notice.active ? 'Paused Live Notice' : 'Activated Live Notice',
        notice.text,
        {
          undoSnapshot: {
            kind: 'notice_update',
            noticeId: notice.id,
            previous: stripNoticeForUndo(notice),
          },
        }
      );
      showToast(notice.active ? 'Live notice paused (hidden from front page).' : 'Live notice activated on front page.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `liveNotices/${notice.id}`);
    } finally {
      setActionBusy(false);
    }
  };

  const duplicatePens = useMemo(() => detectDuplicatePenIds(students), [students]);
  const reportingPanchayatCount = useMemo(
    () => new Set(registrations.map((r) => r.panchayatId)).size,
    [registrations]
  );
  const flaggedCount = useMemo(() => students.filter((s) => s.warnings.length > 0).length, [students]);
  const ruleAudit = useMemo(
    () => auditAllStudentsForViolations(students, registrations, portalConfig),
    [students, registrations, portalConfig]
  );
  const violationByStudentId = useMemo(() => {
    const map = new Map<string, (typeof ruleAudit.violatingStudents)[number]>();
    ruleAudit.violatingStudents.forEach((v) => map.set(v.student.id, v));
    return map;
  }, [ruleAudit.violatingStudents]);

  const participantsPerPanchayat = useMemo(() => {
    const counts = new Map<PanchayatId, { total: number; boys: number; girls: number }>();
    portalConfig.panchayats.forEach((p) => counts.set(p.id, { total: 0, boys: 0, girls: 0 }));
    students.forEach((s) => {
      const cur = counts.get(s.panchayatId) ?? { total: 0, boys: 0, girls: 0 };
      cur.total += 1;
      if (s.gender === 'Boys') cur.boys += 1;
      else cur.girls += 1;
      counts.set(s.panchayatId, cur);
    });
    return portalConfig.panchayats.map((p) => ({
      ...p,
      ...(counts.get(p.id) ?? { total: 0, boys: 0, girls: 0 }),
    }));
  }, [portalConfig.panchayats, students]);

  const filteredSchools = useMemo(() => {
    const q = schoolSearch.trim().toLowerCase();
    return registrations.filter((r) => {
      if (schoolGpFilter !== 'ALL' && r.panchayatId !== schoolGpFilter) return false;
      if (schoolStatusFilter !== 'ALL' && r.status !== schoolStatusFilter) return false;
      if (q && !`${r.schoolName} ${r.refCode} ${r.panchayatName} ${r.headTeacherName}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [registrations, schoolGpFilter, schoolStatusFilter, schoolSearch]);

  const filteredStudents = useMemo(() => {
    const q = stuSearch.trim().toLowerCase();
    return students.filter((s) => {
      if (stuGpFilter !== 'ALL' && s.panchayatId !== stuGpFilter) return false;
      if (stuGroupFilter !== 'ALL' && s.groupCode !== stuGroupFilter) return false;
      if (stuGenderFilter !== 'ALL' && s.gender !== stuGenderFilter) return false;
      if (q && !`${s.fullName} ${s.penId} ${s.chestNumber} ${s.schoolName} ${s.panchayatName}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [students, stuGpFilter, stuGroupFilter, stuGenderFilter, stuSearch]);

  const adminActorLabel = isSiOfficial
    ? 'DPSC Official, North 24 Parganas'
    : user?.displayName
      ? `DPSC Admin (${user.displayName})`.slice(0, 80)
      : 'DPSC Admin';

  const stripStudentForUndo = (s: StudentEntry): Omit<StudentEntry, 'id' | 'createdAt' | 'updatedAt'> => ({
    registrationId: s.registrationId,
    refCode: s.refCode,
    panchayatId: s.panchayatId,
    panchayatName: s.panchayatName,
    schoolName: s.schoolName,
    coordinatorUid: s.coordinatorUid || 'convenor',
    fullName: s.fullName,
    className: s.className,
    fatherName: s.fatherName || '',
    penId: normalizePenId(s.penId || 'NA'),
    dob: s.dob,
    gender: s.gender,
    groupCode: s.groupCode,
    eventIds: Array.isArray(s.eventIds) ? s.eventIds.slice(0, 6) : [],
    previousStateParticipations: Number(s.previousStateParticipations) || 0,
    chestNumber: s.chestNumber || '',
    warnings: Array.isArray(s.warnings) ? s.warnings.slice(0, 10) : [],
    extraordinaryOverride: s.extraordinaryOverride || 'none',
    extraordinaryReason: s.extraordinaryReason || '',
    ...(s.extraordinaryApprovedBy ? { extraordinaryApprovedBy: s.extraordinaryApprovedBy } : {}),
    ...(s.photoDataUrl ? { photoDataUrl: s.photoDataUrl } : {}),
  });

  const stripRegistrationForUndo = (
    r: SchoolRegistration
  ): Omit<SchoolRegistration, 'id' | 'createdAt' | 'updatedAt'> & { id: string } => ({
    id: r.id,
    refCode: r.refCode,
    panchayatId: r.panchayatId,
    panchayatName: r.panchayatName,
    coordinatorUid: r.coordinatorUid || 'convenor',
    coordinatorEmail: r.coordinatorEmail || '',
    coordinatorName: r.coordinatorName || r.headTeacherName || 'Convenor',
    schoolName: r.schoolName,
    udiseCode: r.udiseCode || '',
    circleName: r.circleName || portalConfig.circleName,
    headTeacherName: r.headTeacherName || r.coordinatorName || 'Convenor',
    headTeacherPhone: r.headTeacherPhone || '0000000000',
    headTeacherEmail: r.headTeacherEmail || '',
    status: r.status,
    adminRemarks: r.adminRemarks || '',
    studentCount: r.studentCount,
    boysCount: r.boysCount,
    girlsCount: r.girlsCount,
    groupACount: r.groupACount,
    groupBCount: r.groupBCount,
    groupCCount: r.groupCCount,
    flaggedCount: r.flaggedCount,
    chestNumbersAssigned: Boolean(r.chestNumbersAssigned),
    statusHistory: Array.isArray(r.statusHistory) ? r.statusHistory : [],
  });

  const buildTrackingStudentSummary = (s: StudentEntry) => ({
    id: s.id,
    fullName: s.fullName,
    schoolName: s.schoolName,
    className: s.className,
    fatherName: s.fatherName || '',
    penId: s.penId,
    dob: s.dob,
    gender: s.gender,
    groupCode: s.groupCode,
    eventIds: s.eventIds,
    chestNumber: s.chestNumber || '',
    warningsCount: Array.isArray(s.warnings) ? s.warnings.length : 0,
    extraordinaryOverride: s.extraordinaryOverride || 'none',
    extraordinaryReason: s.extraordinaryReason || '',
  });

  const buildFieldRosterStudents = (schoolStudents: StudentEntry[]) =>
    schoolStudents.slice(0, 120).map((s) => ({
      id: s.id,
      fullName: s.fullName,
      schoolName: s.schoolName,
      className: s.className,
      gender: s.gender,
      groupCode: s.groupCode,
      chestNumber: s.chestNumber || '',
      eventIds: s.eventIds,
    }));

  const syncRegistrationCountersAndTracking = async (reg: SchoolRegistration, schoolStudents: StudentEntry[]) => {
    const boysCount = schoolStudents.filter((s) => s.gender === 'Boys').length;
    const girlsCount = schoolStudents.filter((s) => s.gender === 'Girls').length;
    const groupACount = schoolStudents.filter((s) => s.groupCode === 'A').length;
    const groupBCount = schoolStudents.filter((s) => s.groupCode === 'B').length;
    const groupCCount = schoolStudents.filter((s) => s.groupCode === 'C').length;
    const flagged = schoolStudents.filter((s) => s.warnings.length > 0).length;
    const chestAssigned = schoolStudents.length > 0 && schoolStudents.every((s) => Boolean(s.chestNumber));

    const nextHistory = appendStatusHistory(
      reg.statusHistory,
      chestAssigned && !reg.chestNumbersAssigned
        ? createStatusMovement(
            'chest_assigned',
            'Official Chest Numbers Allotted',
            adminActorLabel,
            `Chest numbers assigned for all ${schoolStudents.length} participants.`
          )
        : createStatusMovement(
            'updated',
            'Participant Roster Updated',
            adminActorLabel,
            `Updated participant roster (${schoolStudents.length} total competitors).`
          ),
      { panchayatName: reg.panchayatName, studentCount: schoolStudents.length, createdAt: reg.createdAt }
    );

    const batch = writeBatch(db);
    batch.update(doc(db, 'registrations', reg.id), {
      studentCount: schoolStudents.length,
      boysCount,
      girlsCount,
      groupACount,
      groupBCount,
      groupCCount,
      flaggedCount: flagged,
      chestNumbersAssigned: chestAssigned,
      statusHistory: nextHistory,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'tracking', reg.refCode), {
      refCode: reg.refCode,
      registrationId: reg.id,
      panchayatId: reg.panchayatId,
      panchayatName: reg.panchayatName,
      schoolName: reg.schoolName,
      udiseCode: reg.udiseCode,
      headTeacherName: reg.headTeacherName,
      coordinatorName: reg.coordinatorName,
      status: reg.status,
      adminRemarks: reg.adminRemarks || '',
      studentCount: schoolStudents.length,
      boysCount,
      girlsCount,
      groupACount,
      groupBCount,
      groupCCount,
      chestNumbersAssigned: chestAssigned,
      students: schoolStudents.slice(0, 120).map(buildTrackingStudentSummary),
      statusHistory: nextHistory,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'fieldRoster', reg.refCode), {
      refCode: reg.refCode,
      panchayatId: reg.panchayatId,
      panchayatName: reg.panchayatName,
      schoolName: reg.schoolName,
      udiseCode: reg.udiseCode,
      active: true,
      students: buildFieldRosterStudents(schoolStudents),
      syncedAt: serverTimestamp(),
    });
    await batch.commit();
  };

  const handleAutoAssignChestNumbers = async () => {
    if (students.length === 0) {
      showToast('No students registered yet to assign chest numbers.');
      return;
    }
    const pendingGymStudents = students.filter((s) => s.extraordinaryOverride === 'gymnastics_pending');
    if (pendingGymStudents.length > 0) {
      showToast(
        `Cannot finalise & allot chest numbers: ${pendingGymStudents.length} participant(s) have a Gymnastics DOB/Group exception pending Circle Admin approval. Approve with remarks or fix them in the Rule & DOB Audit tab first.`
      );
      return;
    }
    setActionBusy(true);
    try {
      const counters: Record<GroupCode, number> = { A: 101, B: 201, C: 301 };
      const usedChests = new Set<string>();

      const chestByStudentKey = new Map<string, string>();
      const getStudentChestKey = (stu: StudentEntry): string | null => {
        const cleanPen = normalizePenId(stu.penId);
        return /^\d{14}$/.test(cleanPen) ? `${stu.panchayatId}__${stu.groupCode}__${cleanPen}` : null;
      };

      // Pre-scan all existing chest numbers to prevent collisions/duplicates
      students.forEach((stu) => {
        const cleanExisting = (stu.chestNumber || '').trim().toUpperCase();
        if (cleanExisting) {
          usedChests.add(cleanExisting);
          const sKey = getStudentChestKey(stu);
          if (sKey && !chestByStudentKey.has(sKey)) {
            chestByStudentKey.set(sKey, cleanExisting);
          }
          const num = parseInt(cleanExisting.replace(/^\D+/, ''), 10);
          if (cleanExisting.startsWith(stu.groupCode) && Number.isFinite(num) && num >= counters[stu.groupCode]) {
            counters[stu.groupCode] = num + 1;
          }
        }
      });

      const nextAvailableChest = (groupCode: GroupCode): string => {
        let candidate = `${groupCode}${counters[groupCode]++}`;
        while (usedChests.has(candidate.toUpperCase())) {
          candidate = `${groupCode}${counters[groupCode]++}`;
        }
        usedChests.add(candidate.toUpperCase());
        return candidate;
      };

      const sorted = [...students].sort(
        (a, b) =>
          a.groupCode.localeCompare(b.groupCode) ||
          a.panchayatName.localeCompare(b.panchayatName) ||
          a.schoolName.localeCompare(b.schoolName) ||
          a.fullName.localeCompare(b.fullName)
      );

      const previousChests = sorted.map((stu) => ({
        studentId: stu.id,
        chestNumber: stu.chestNumber || '',
      }));
      const previousRegStates = registrations.map((reg) => ({
        registrationId: reg.id,
        chestNumbersAssigned: Boolean(reg.chestNumbersAssigned),
        statusHistory: Array.isArray(reg.statusHistory) ? reg.statusHistory : [],
      }));

      const updatedByReg = new Map<string, StudentEntry[]>();
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      let newlyAssignedCount = 0;

      sorted.forEach((stu) => {
        const existingChest = (stu.chestNumber || '').trim();
        const sKey = getStudentChestKey(stu);
        let chest = existingChest;
        if (!chest && sKey && chestByStudentKey.has(sKey)) {
          chest = chestByStudentKey.get(sKey)!;
        }
        if (!chest) {
          chest = nextAvailableChest(stu.groupCode);
        }
        if (sKey && !chestByStudentKey.has(sKey)) {
          chestByStudentKey.set(sKey, chest);
        }
        if (!existingChest) {
          newlyAssignedCount += 1;
          ops.push((batch) =>
            batch.update(doc(db, 'students', stu.id), {
              chestNumber: chest.slice(0, 24),
              updatedAt: serverTimestamp(),
            })
          );
        }
        const list = updatedByReg.get(stu.registrationId) ?? [];
        list.push({ ...stu, chestNumber: chest });
        updatedByReg.set(stu.registrationId, list);
      });

      registrations.forEach((reg) => {
        const list = updatedByReg.get(reg.id) ?? [];
        const assigned = list.length > 0 && list.every((s) => Boolean(s.chestNumber));
        const existingHistory = Array.isArray(reg.statusHistory) ? reg.statusHistory : [];
        const nextHistory =
          assigned && !reg.chestNumbersAssigned
            ? appendStatusHistory(
                existingHistory,
                createStatusMovement(
                  'chest_assigned',
                  'Official Chest Numbers Allotted',
                  adminActorLabel,
                  `Chest numbers allotted and synced for all ${list.length} participants.`
                ),
                { panchayatName: reg.panchayatName, studentCount: list.length, createdAt: reg.createdAt }
              )
            : existingHistory;

        ops.push((batch) =>
          batch.update(doc(db, 'registrations', reg.id), {
            chestNumbersAssigned: assigned,
            statusHistory: nextHistory,
            updatedAt: serverTimestamp(),
          })
        );
        ops.push((batch) =>
          batch.set(doc(db, 'tracking', reg.refCode), {
            refCode: reg.refCode,
            registrationId: reg.id,
            panchayatId: reg.panchayatId,
            panchayatName: reg.panchayatName,
            schoolName: reg.schoolName,
            udiseCode: reg.udiseCode,
            headTeacherName: reg.headTeacherName,
            coordinatorName: reg.coordinatorName,
            status: reg.status,
            adminRemarks: (reg.adminRemarks || '').slice(0, 500),
            studentCount: list.length,
            boysCount: list.filter((s) => s.gender === 'Boys').length,
            girlsCount: list.filter((s) => s.gender === 'Girls').length,
            groupACount: list.filter((s) => s.groupCode === 'A').length,
            groupBCount: list.filter((s) => s.groupCode === 'B').length,
            groupCCount: list.filter((s) => s.groupCode === 'C').length,
            chestNumbersAssigned: assigned,
            students: list.slice(0, 120).map(buildTrackingStudentSummary),
            statusHistory: nextHistory,
            updatedAt: serverTimestamp(),
          })
        );
        ops.push((batch) =>
          batch.set(doc(db, 'fieldRoster', reg.refCode), {
            refCode: reg.refCode,
            panchayatId: reg.panchayatId,
            panchayatName: reg.panchayatName,
            schoolName: reg.schoolName,
            udiseCode: reg.udiseCode,
            active: true,
            students: buildFieldRosterStudents(list),
            syncedAt: serverTimestamp(),
          })
        );
      });

      // Commit in safe chunks of <= 250 writes (well below Firestore's 500-op batch ceiling)
      const CHUNK_SIZE = 250;
      for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        ops.slice(i, i + CHUNK_SIZE).forEach((apply) => apply(batch));
        await batch.commit();
      }

      logAdminAction(
        'chest_assigned',
        newlyAssignedCount > 0
          ? `Assigned ${newlyAssignedCount} New Chest Numbers`
          : 'Synced Official Chest Numbers',
        `Synchronized chest numbers across ${sorted.length} registered participants and ${registrations.length} sub-division submissions.`,
        {
          undoSnapshot: {
            kind: 'chest_assigned',
            previousChests,
            previousRegStates,
          },
        }
      );
      showToast(
        newlyAssignedCount > 0
          ? `Assigned ${newlyAssignedCount} new chest numbers and synced all ${sorted.length} competitors.`
          : `All ${sorted.length} competitors already have chest numbers — tracking slips synced.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'students');
    } finally {
      setActionBusy(false);
    }
  };

  const handleQuickStatusChange = async (reg: SchoolRegistration, nextStatus: RegistrationStatus) => {
    const schStudents = students.filter((s) => s.registrationId === reg.id);
    if (nextStatus === 'approved') {
      const pendingGym = schStudents.filter((s) => s.extraordinaryOverride === 'gymnastics_pending');
      if (pendingGym.length > 0) {
        showToast(
          `Cannot finalise (Approve) ${reg.schoolName}: ${pendingGym.length} participant(s) have a Gymnastics DOB/Group exception pending Circle Admin approval. Circle Admin must approve with remarks in the Rule & DOB Audit tab first.`
        );
        return;
      }
    }

    setActionBusy(true);
    try {
      const previousHistory = Array.isArray(reg.statusHistory) ? reg.statusHistory : [];
      const nextHistory = appendStatusHistory(
        reg.statusHistory,
        createStatusMovement(
          nextStatus,
          statusMovementTitle(nextStatus),
          adminActorLabel,
          reg.adminRemarks || undefined
        ),
        { panchayatName: reg.panchayatName, studentCount: schStudents.length, createdAt: reg.createdAt }
      );
      const batch = writeBatch(db);
      batch.update(doc(db, 'registrations', reg.id), {
        status: nextStatus,
        statusHistory: nextHistory,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'tracking', reg.refCode), {
        refCode: reg.refCode,
        registrationId: reg.id,
        panchayatId: reg.panchayatId,
        panchayatName: reg.panchayatName,
        schoolName: reg.schoolName,
        udiseCode: reg.udiseCode,
        headTeacherName: reg.headTeacherName,
        coordinatorName: reg.coordinatorName,
        status: nextStatus,
        adminRemarks: reg.adminRemarks || '',
        studentCount: schStudents.length,
        boysCount: schStudents.filter((s) => s.gender === 'Boys').length,
        girlsCount: schStudents.filter((s) => s.gender === 'Girls').length,
        groupACount: schStudents.filter((s) => s.groupCode === 'A').length,
        groupBCount: schStudents.filter((s) => s.groupCode === 'B').length,
        groupCCount: schStudents.filter((s) => s.groupCode === 'C').length,
        chestNumbersAssigned: reg.chestNumbersAssigned,
        students: schStudents.slice(0, 120).map(buildTrackingStudentSummary),
        statusHistory: nextHistory,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      logAdminAction(
        'status_change',
        `Submission Marked ${statusLabel(nextStatus)}`,
        `${reg.schoolName} status changed from ${statusLabel(reg.status)} to ${statusLabel(nextStatus)} (${schStudents.length} participants).`,
        {
          panchayatName: reg.panchayatName,
          refCode: reg.refCode,
          registrationId: reg.id,
          undoSnapshot: {
            kind: 'status_change',
            registrationId: reg.id,
            previousStatus: reg.status,
            previousRemarks: reg.adminRemarks || '',
            previousHistory,
          },
        }
      );
      showToast(`${reg.schoolName} marked as ${statusLabel(nextStatus)}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `registrations/${reg.id}`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleEmailSchoolPdf = async (reg: SchoolRegistration) => {
    if (!reg.headTeacherEmail) {
      showToast('This batch does not have an email address recorded.');
      return;
    }
    setActionBusy(true);
    try {
      const schStudents = students.filter((s) => s.registrationId === reg.id);
      const listPdf = generateSchoolCandidatesPdf(reg, schStudents, portalConfig, true);
      const individualFormsPdf = generateIndividualParticipantFormsPdf(reg, schStudents, portalConfig, true);
      const result = await dispatchSchoolPdfEmail({
        toEmail: reg.headTeacherEmail,
        schoolName: reg.schoolName,
        panchayatName: reg.panchayatName,
        coordinatorName: reg.coordinatorName,
        refCode: reg.refCode,
        stageTitle: statusLabel(reg.status),
        status: reg.status,
        studentCount: reg.studentCount,
        adminRemarks: reg.adminRemarks,
        pdfBase64: listPdf.base64,
        filename: listPdf.filename,
        extraAttachments: [
          {
            pdfBase64: individualFormsPdf.base64,
            filename: individualFormsPdf.filename,
          },
        ],
      });
      showToast(result.message, result.mailtoHref);
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveSchoolModal = async (data: {
    panchayatId: PanchayatId;
    panchayatName: string;
    schoolName: string;
    udiseCode: string;
    headTeacherName: string;
    headTeacherPhone: string;
    headTeacherEmail: string;
    status: RegistrationStatus;
    adminRemarks: string;
  }) => {
    if (!user || !schoolModal) return;
    if (schoolModal.mode === 'edit' && schoolModal.reg && data.status === 'approved') {
      const pendingGym = students.filter(
        (s) => s.registrationId === schoolModal.reg!.id && s.extraordinaryOverride === 'gymnastics_pending'
      );
      if (pendingGym.length > 0) {
        showToast(
          `Cannot finalise (Approve) ${schoolModal.reg.schoolName}: ${pendingGym.length} participant(s) have a Gymnastics DOB/Group exception pending Circle Admin approval. Approve with remarks in the Rule & DOB Audit tab first.`
        );
        return;
      }
    }

    setActionBusy(true);
    try {
      if (schoolModal.mode === 'create') {
        const gp = portalConfig.panchayats.find((p) => p.id === data.panchayatId);
        const refCode = generateRefCode(gp?.code);
        const regId = sanitizeDocId(`reg_${refCode}`);
        const initialHistory = [
          createStatusMovement(
            data.status,
            statusMovementTitle(data.status),
            adminActorLabel,
            data.adminRemarks || `Registration created for ${data.schoolName} (${data.panchayatName}).`
          ),
        ];
        const safeSchoolName = data.schoolName.trim().slice(0, 160);
        const safeUdise = data.udiseCode.trim().slice(0, 20);
        const safeHeadName = data.headTeacherName.trim().slice(0, 120);
        const safeHeadPhone = data.headTeacherPhone.trim().slice(0, 24);
        const safeHeadEmail = data.headTeacherEmail.trim().toLowerCase().slice(0, 160);
        const safeRemarks = data.adminRemarks.trim().slice(0, 500);
        const officialGpName = getOfficialPanchayatName(data.panchayatId, data.panchayatName).slice(0, 100);

        const batch = writeBatch(db);
        batch.set(doc(db, 'registrations', regId), {
          refCode,
          panchayatId: data.panchayatId,
          panchayatName: officialGpName,
          coordinatorUid: user.uid,
          coordinatorEmail: (user.email || '').toLowerCase().slice(0, 160),
          coordinatorName: (user.displayName || 'Circle Admin').slice(0, 120),
          schoolName: safeSchoolName,
          udiseCode: safeUdise,
          circleName: portalConfig.circleName.slice(0, 140),
          headTeacherName: safeHeadName,
          headTeacherPhone: safeHeadPhone,
          headTeacherEmail: safeHeadEmail,
          status: data.status,
          adminRemarks: safeRemarks,
          studentCount: 0,
          boysCount: 0,
          girlsCount: 0,
          groupACount: 0,
          groupBCount: 0,
          groupCCount: 0,
          flaggedCount: 0,
          chestNumbersAssigned: false,
          statusHistory: initialHistory,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'tracking', refCode), {
          refCode,
          registrationId: regId,
          panchayatId: data.panchayatId,
          panchayatName: officialGpName,
          schoolName: safeSchoolName,
          udiseCode: safeUdise,
          headTeacherName: safeHeadName,
          coordinatorName: (user.displayName || 'Circle Admin').slice(0, 120),
          status: data.status,
          adminRemarks: safeRemarks,
          studentCount: 0,
          boysCount: 0,
          girlsCount: 0,
          groupACount: 0,
          groupBCount: 0,
          groupCCount: 0,
          chestNumbersAssigned: false,
          students: [],
          statusHistory: initialHistory,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        logAdminAction(
          'submission',
          `Added School Registration: ${safeSchoolName}`,
          `Created registration for ${safeSchoolName} (UDISE: ${safeUdise}, Status: ${statusLabel(data.status)}).`,
          {
            panchayatName: officialGpName,
            refCode,
            registrationId: regId,
            undoSnapshot: { kind: 'school_create', registrationId: regId, refCode },
          }
        );
        showToast(`Added ${safeSchoolName} (${refCode}).`);
      } else if (schoolModal.reg) {
        const reg = schoolModal.reg;
        const safeSchoolName = data.schoolName.trim().slice(0, 160);
        const safeUdise = data.udiseCode.trim().slice(0, 20);
        const safeHeadName = data.headTeacherName.trim().slice(0, 120);
        const safeHeadPhone = data.headTeacherPhone.trim().slice(0, 24);
        const safeHeadEmail = data.headTeacherEmail.trim().toLowerCase().slice(0, 160);
        const safeRemarks = data.adminRemarks.trim().slice(0, 500);
        const officialGpName = getOfficialPanchayatName(data.panchayatId, data.panchayatName).slice(0, 100);
        const panchayatChanged = data.panchayatId !== reg.panchayatId || officialGpName !== reg.panchayatName;

        const schStudents = students.filter((s) => s.registrationId === reg.id);
        const previousSnapshot = {
          panchayatId: reg.panchayatId,
          panchayatName: reg.panchayatName,
          schoolName: reg.schoolName,
          udiseCode: reg.udiseCode,
          headTeacherName: reg.headTeacherName,
          headTeacherPhone: reg.headTeacherPhone,
          headTeacherEmail: reg.headTeacherEmail,
          status: reg.status,
          adminRemarks: reg.adminRemarks || '',
          statusHistory: Array.isArray(reg.statusHistory) ? reg.statusHistory : [],
        };
        const movementEntry =
          data.status !== reg.status
            ? createStatusMovement(
                data.status,
                statusMovementTitle(data.status),
                adminActorLabel,
                safeRemarks || undefined
              )
            : safeRemarks !== (reg.adminRemarks || '').trim()
              ? createStatusMovement(
                  'updated',
                  'Organiser Remarks Updated',
                  adminActorLabel,
                  safeRemarks || 'Organiser remarks cleared.'
                )
              : createStatusMovement(
                  'updated',
                  'Submission Details Updated',
                  adminActorLabel,
                  `Updated registration details for ${safeSchoolName}.`
                );
        const nextHistory = appendStatusHistory(reg.statusHistory, movementEntry, {
          panchayatName: officialGpName,
          studentCount: schStudents.length,
          createdAt: reg.createdAt,
        });

        const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
          (batch) =>
            batch.update(doc(db, 'registrations', reg.id), {
              panchayatId: data.panchayatId,
              panchayatName: officialGpName,
              schoolName: safeSchoolName,
              udiseCode: safeUdise,
              headTeacherName: safeHeadName,
              headTeacherPhone: safeHeadPhone,
              headTeacherEmail: safeHeadEmail,
              status: data.status,
              adminRemarks: safeRemarks,
              statusHistory: nextHistory,
              updatedAt: serverTimestamp(),
            }),
          (batch) =>
            batch.set(doc(db, 'tracking', reg.refCode), {
              refCode: reg.refCode,
              registrationId: reg.id,
              panchayatId: data.panchayatId,
              panchayatName: officialGpName,
              schoolName: safeSchoolName,
              udiseCode: safeUdise,
              headTeacherName: safeHeadName,
              coordinatorName: reg.coordinatorName,
              status: data.status,
              adminRemarks: safeRemarks,
              studentCount: schStudents.length,
              boysCount: schStudents.filter((s) => s.gender === 'Boys').length,
              girlsCount: schStudents.filter((s) => s.gender === 'Girls').length,
              groupACount: schStudents.filter((s) => s.groupCode === 'A').length,
              groupBCount: schStudents.filter((s) => s.groupCode === 'B').length,
              groupCCount: schStudents.filter((s) => s.groupCode === 'C').length,
              chestNumbersAssigned: reg.chestNumbersAssigned,
              students: schStudents.slice(0, 120).map(buildTrackingStudentSummary),
              statusHistory: nextHistory,
              updatedAt: serverTimestamp(),
            }),
        ];

        // Keep child students' Gram Panchayat in sync when registration Panchayat changes
        if (panchayatChanged) {
          schStudents.forEach((s) => {
            ops.push((batch) =>
              batch.update(doc(db, 'students', s.id), {
                panchayatId: data.panchayatId,
                panchayatName: officialGpName,
                updatedAt: serverTimestamp(),
              })
            );
          });
        }

        const CHUNK_SIZE = 250;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          ops.slice(i, i + CHUNK_SIZE).forEach((apply) => apply(batch));
          await batch.commit();
        }
        logAdminAction(
          data.status !== reg.status ? 'status_change' : 'edit',
          `Updated School Submission: ${safeSchoolName}`,
          `Status: ${statusLabel(data.status)}${safeRemarks ? ` · Remarks: ${safeRemarks}` : ''}.`,
          {
            panchayatName: officialGpName,
            refCode: reg.refCode,
            registrationId: reg.id,
            undoSnapshot: {
              kind: 'school_update',
              registrationId: reg.id,
              previous: previousSnapshot,
              panchayatChanged,
            },
          }
        );
        showToast(`Updated ${safeSchoolName}.`);
      }
      setSchoolModal(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'registrations');
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteSchool = async (reg: SchoolRegistration) => {
    setActionBusy(true);
    try {
      const schStudents = students.filter((s) => s.registrationId === reg.id);
      const undoSnapshot: ActivityUndoSnapshot = {
        kind: 'school_delete',
        registration: stripRegistrationForUndo(reg),
        students: schStudents.map((s) => ({ id: s.id, ...stripStudentForUndo(s) })),
      };
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = schStudents.map(
        (s) => (batch) => batch.delete(doc(db, 'students', s.id))
      );
      ops.push((batch) => batch.delete(doc(db, 'registrations', reg.id)));
      ops.push((batch) => batch.delete(doc(db, 'tracking', reg.refCode)));

      const CHUNK_SIZE = 250;
      for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        ops.slice(i, i + CHUNK_SIZE).forEach((apply) => apply(batch));
        await batch.commit();
      }
      logAdminAction(
        'delete',
        `Deleted Submission: ${reg.schoolName}`,
        `Removed submission ${reg.refCode} and its ${schStudents.length} participant records.`,
        {
          panchayatName: reg.panchayatName,
          refCode: reg.refCode,
          registrationId: reg.id,
          undoSnapshot,
        }
      );
      showToast(`Deleted ${reg.schoolName} and its ${schStudents.length} competitors (reversible by Admin in Activity Logs).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `registrations/${reg.id}`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveStudentModal = async (data: {
    registrationId: string;
    fullName: string;
    schoolName: string;
    circleName: string;
    subDivisionPosition: SubDivisionPosition;
    className: string;
    fatherName: string;
    penId: string;
    dob: string;
    gender: Gender;
    groupCode: GroupCode;
    eventIds: string[];
    previousStateParticipations: number;
    chestNumber: string;
    warnings: string[];
    extraordinaryOverride: ExtraordinaryOverrideStatus;
    extraordinaryReason: string;
    photoDataUrl?: string;
  }) => {
    if (!user || !studentModal) return;
    const reg = registrations.find((r) => r.id === data.registrationId);
    if (!reg) return;
    setActionBusy(true);
    try {
      let nextStudentsForReg: StudentEntry[] = [];
      const safeFullName = data.fullName.trim().slice(0, 120);
      const safeSchoolName = (data.schoolName || reg.schoolName).trim().slice(0, 160);
      const safeCircleName = (data.circleName || '').trim().slice(0, 100);
      const safeSubDivPos: SubDivisionPosition =
        data.subDivisionPosition === '1st' || data.subDivisionPosition === '2nd' ? data.subDivisionPosition : '';
      const safeClassName = data.className.trim().slice(0, 30);
      const safeFatherName = data.fatherName.trim().slice(0, 120);
      const safePenId = normalizePenId(data.penId).slice(0, 14);
      const safeChest = data.chestNumber.trim().slice(0, 24);
      const safeEvents = data.eventIds.slice(0, 6);
      const safeWarnings = data.warnings.slice(0, 10);
      const safePrevState = Math.min(5, Math.max(0, Number(data.previousStateParticipations) || 0));

      const isGymOlderBlocked = isGymnasticsOlderInSmallerGroup(
        { dob: data.dob, groupCode: data.groupCode, eventIds: safeEvents },
        portalConfig
      );
      if (isGymOlderBlocked) {
        showToast('Not allowed: For Gymnastics, an older participant cannot participate in a smaller age group.');
        setActionBusy(false);
        return;
      }

      const effectiveOverride: ExtraordinaryOverrideStatus =
        isAdmin && data.extraordinaryOverride === 'admin_approved'
          ? 'admin_approved'
          : data.extraordinaryOverride === 'gymnastics_pending'
            ? 'gymnastics_pending'
            : 'none';
      const safeExtraReason = effectiveOverride === 'none' ? '' : (data.extraordinaryReason || '').trim().slice(0, 400);

      if (studentModal.mode === 'create') {
        const stuId = sanitizeDocId(`stu_${reg.refCode}_${Date.now().toString(36)}`);
        const payload = {
          registrationId: reg.id,
          refCode: reg.refCode,
          panchayatId: reg.panchayatId,
          panchayatName: reg.panchayatName,
          schoolName: safeSchoolName,
          circleName: safeCircleName,
          subDivisionPosition: safeSubDivPos,
          coordinatorUid: reg.coordinatorUid || user.uid,
          fullName: safeFullName,
          className: safeClassName,
          fatherName: safeFatherName,
          penId: safePenId,
          dob: data.dob,
          gender: data.gender,
          groupCode: data.groupCode,
          eventIds: safeEvents,
          previousStateParticipations: safePrevState,
          chestNumber: safeChest,
          warnings: safeWarnings,
          extraordinaryOverride: effectiveOverride,
          extraordinaryReason: safeExtraReason,
          status: 'submitted' as const,
          ...(isAdmin && effectiveOverride === 'admin_approved' ? { extraordinaryApprovedBy: adminActorLabel } : {}),
          ...(data.photoDataUrl && data.photoDataUrl.trim().length <= 75000
            ? { photoDataUrl: data.photoDataUrl.trim() }
            : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(doc(db, 'students', stuId), payload);
        nextStudentsForReg = [
          ...students.filter((s) => s.registrationId === reg.id),
          { id: stuId, ...payload },
        ];
        logAdminAction(
          'edit',
          `Added Participant: ${safeFullName}`,
          `${safeSchoolName} · Group ${data.groupCode} (${data.gender}) · PEN: ${safePenId}${safeChest ? ` · Chest: ${safeChest}` : ''}${
            effectiveOverride === 'admin_approved' ? ` · Admin Extraordinary Override: ${safeExtraReason}` : ''
          }.`,
          {
            panchayatName: reg.panchayatName,
            refCode: reg.refCode,
            registrationId: reg.id,
            undoSnapshot: { kind: 'student_create', studentId: stuId, registrationId: reg.id },
          }
        );
        showToast(`Added ${safeFullName} (${safeSchoolName}).`);
      } else if (studentModal.stu) {
        const stu = studentModal.stu;
        const previousStudent = stripStudentForUndo(stu);
        const patch: Record<string, unknown> = {
          schoolName: safeSchoolName || stu.schoolName,
          circleName: safeCircleName,
          subDivisionPosition: safeSubDivPos,
          fullName: safeFullName,
          className: safeClassName,
          fatherName: safeFatherName,
          penId: safePenId,
          dob: data.dob,
          gender: data.gender,
          groupCode: data.groupCode,
          eventIds: safeEvents,
          previousStateParticipations: safePrevState,
          chestNumber: safeChest,
          warnings: safeWarnings,
          extraordinaryOverride: effectiveOverride,
          extraordinaryReason: safeExtraReason,
          photoDataUrl:
            data.photoDataUrl && data.photoDataUrl.trim().length <= 75000 ? data.photoDataUrl.trim() : '',
          updatedAt: serverTimestamp(),
        };
        if (isAdmin && effectiveOverride === 'admin_approved') {
          patch.extraordinaryApprovedBy = adminActorLabel;
        } else if (isAdmin && effectiveOverride === 'none') {
          patch.extraordinaryApprovedBy = '';
        }
        await updateDoc(doc(db, 'students', stu.id), patch);
        nextStudentsForReg = students
          .filter((s) => s.registrationId === reg.id)
          .map((s) => (s.id === stu.id ? ({ ...s, ...patch } as StudentEntry) : s));
        logAdminAction(
          'edit',
          `Edited Participant: ${safeFullName}`,
          `${safeSchoolName || stu.schoolName} · Group ${data.groupCode} (${data.gender}) · PEN: ${safePenId}${safeChest ? ` · Chest: ${safeChest}` : ''}${
            effectiveOverride === 'admin_approved' ? ` · Admin Extraordinary Override: ${safeExtraReason}` : ''
          }.`,
          {
            panchayatName: reg.panchayatName,
            refCode: reg.refCode,
            registrationId: reg.id,
            undoSnapshot: {
              kind: 'student_update',
              studentId: stu.id,
              registrationId: reg.id,
              previous: previousStudent,
            },
          }
        );
        showToast(`Updated ${safeFullName}.`);
      }
      await syncRegistrationCountersAndTracking(reg, nextStudentsForReg);
      setStudentModal(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'students');
    } finally {
      setActionBusy(false);
    }
  };

  const handleApproveExtraordinaryStudent = async (stu: StudentEntry, remarks: string) => {
    if (!isAdmin || !user) {
      showToast('Only Circle Admin can approve Group or Date of Birth extraordinary exceptions.');
      return;
    }
    if (isGymnasticsOlderInSmallerGroup(stu, portalConfig)) {
      showToast('Cannot approve: For Gymnastics, an older participant cannot participate in a smaller age group.');
      return;
    }
    const cleanRemarks = remarks.trim().slice(0, 400);
    if (cleanRemarks.length < 3) {
      showToast('Enter Circle Admin remarks (at least 3 characters) to approve this extraordinary case.');
      return;
    }
    setActionBusy(true);
    try {
      const previousStudent = stripStudentForUndo(stu);
      await updateDoc(doc(db, 'students', stu.id), {
        extraordinaryOverride: 'admin_approved',
        extraordinaryReason: cleanRemarks,
        extraordinaryApprovedBy: adminActorLabel.slice(0, 120),
        updatedAt: serverTimestamp(),
      });
      const reg = registrations.find((r) => r.id === stu.registrationId);
      if (reg) {
        const nextList = students
          .filter((s) => s.registrationId === reg.id)
          .map((s) =>
            s.id === stu.id
              ? {
                  ...s,
                  extraordinaryOverride: 'admin_approved' as const,
                  extraordinaryReason: cleanRemarks,
                  extraordinaryApprovedBy: adminActorLabel.slice(0, 120),
                }
              : s
          );
        await syncRegistrationCountersAndTracking(reg, nextList);
      }
      logAdminAction(
        'edit',
        `Admin Approved Extraordinary DOB/Group Exception: ${stu.fullName}`,
        `${stu.schoolName} (Group ${stu.groupCode} ${stu.gender}, DOB: ${formatDobSlash(stu.dob)}) approved by Circle Admin. Remarks: ${cleanRemarks}`,
        {
          panchayatName: stu.panchayatName,
          refCode: stu.refCode,
          registrationId: stu.registrationId,
          undoSnapshot: {
            kind: 'student_update',
            studentId: stu.id,
            registrationId: stu.registrationId,
            previous: previousStudent,
          },
        }
      );
      showToast(`Approved extraordinary DOB/Group case for ${stu.fullName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `students/${stu.id}`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteStudent = async (stu: StudentEntry) => {
    setActionBusy(true);
    try {
      const deletedSnapshot = stripStudentForUndo(stu);
      await deleteDoc(doc(db, 'students', stu.id));
      const reg = registrations.find((r) => r.id === stu.registrationId);
      if (reg) {
        const remaining = students.filter((s) => s.registrationId === reg.id && s.id !== stu.id);
        await syncRegistrationCountersAndTracking(reg, remaining);
      }
      logAdminAction(
        'delete',
        `Removed Participant: ${stu.fullName}`,
        `Deleted competitor from ${stu.schoolName} (Group ${stu.groupCode} ${stu.gender}, PEN: ${stu.penId}).`,
        {
          panchayatName: stu.panchayatName,
          refCode: stu.refCode,
          registrationId: stu.registrationId,
          undoSnapshot: {
            kind: 'student_delete',
            studentId: stu.id,
            registrationId: stu.registrationId,
            deleted: deletedSnapshot,
          },
        }
      );
      showToast(`Removed ${stu.fullName} (reversible by Admin in Activity Logs).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `students/${stu.id}`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleFinishMatchInAdmin = (match: NowPlayingMatchRecord) => {
    const slot = OFFICIAL_32_EVENT_SLOTS.find(
      (s) => s.eventId === match.eventId && s.gender === match.gender
    );
    if (slot) {
      setSelectedSlotKey(`${slot.eventId}__${slot.gender}`);
    }
    setLinkedNowPlayingMatchId(match.id);
    setLinkedNowPlayingLabel(
      `Group ${match.groupCode} ${match.gender} · ${match.eventName} (${match.roundOrHeat})`
    );
    window.setTimeout(() => {
      resultFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    showToast(`Pre-filled result slot for ${match.eventName}. Enter winners and save to finish match.`);
  };

  const handleSaveResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const [eventId, gender] = selectedSlotKey.split('__') as [string, Gender];
    const slot = OFFICIAL_32_EVENT_SLOTS.find((s) => s.eventId === eventId && s.gender === gender);
    if (!slot) return;
    const docId = sanitizeDocId(`${slot.eventId}_${slot.gender.toLowerCase()}`);
    const existingResult = allResults.find((r) => r.id === docId) || null;
    const sanitizePodium = (p: PodiumEntry): PodiumEntry => ({
      studentName: (p.studentName || '').trim().slice(0, 120),
      schoolName: (p.schoolName || '').trim().slice(0, 160),
      panchayatName: (p.panchayatName || '').trim().slice(0, 120),
      chestNumber: (p.chestNumber || '').trim().slice(0, 24),
      performance: (p.performance || '').trim().slice(0, 60),
    });
    setActionBusy(true);
    try {
      const p1 = sanitizePodium(resultDraft.firstPlace);
      const p2 = sanitizePodium(resultDraft.secondPlace);
      const p3 = sanitizePodium(resultDraft.thirdPlace);
      const batch = writeBatch(db);
      batch.set(doc(db, 'results', docId), {
        eventId: slot.eventId,
        eventName: slot.eventName,
        groupCode: slot.groupCode,
        gender: slot.gender,
        firstPlace: p1,
        secondPlace: p2,
        thirdPlace: p3,
        published: resultDraft.published,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      if (linkedNowPlayingMatchId) {
        batch.update(doc(db, 'nowPlayingMatches', linkedNowPlayingMatchId), {
          active: false,
          updatedAt: serverTimestamp(),
          updatedBy: user.uid,
        });
      }
      await batch.commit();
      void syncIssuedCertificatesForResult(
        {
          id: docId,
          eventId: slot.eventId,
          eventName: slot.eventName,
          groupCode: slot.groupCode,
          gender: slot.gender,
          firstPlace: p1,
          secondPlace: p2,
          thirdPlace: p3,
          published: resultDraft.published,
        },
        students,
        user.uid
      ).catch((certErr) => {
        console.warn('Digital certificate auto-issue skipped:', certErr);
      });
      setLinkedNowPlayingMatchId(null);
      setLinkedNowPlayingLabel('');
      logAdminAction(
        'result_saved',
        `Saved Result: Group ${slot.groupCode} ${slot.gender} ${slot.eventName}`,
        `${resultDraft.published ? 'Published live' : 'Saved draft'} · 1st: ${p1.studentName || '—'}, 2nd: ${p2.studentName || '—'}, 3rd: ${p3.studentName || '—'}.`,
        {
          undoSnapshot: {
            kind: 'result_save',
            resultId: docId,
            previous: existingResult
              ? {
                  eventId: existingResult.eventId,
                  eventName: existingResult.eventName,
                  groupCode: existingResult.groupCode,
                  gender: existingResult.gender,
                  firstPlace: existingResult.firstPlace,
                  secondPlace: existingResult.secondPlace,
                  thirdPlace: existingResult.thirdPlace,
                  published: existingResult.published,
                }
              : null,
          },
        }
      );
      showToast(
        `Saved ${resultDraft.published ? 'and published' : 'draft'} result for Group ${slot.groupCode} ${slot.gender} ${slot.eventName}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `results/${docId}`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleAutoFillPodiumByChest = (place: 'firstPlace' | 'secondPlace' | 'thirdPlace', chest: string) => {
    setResultDraft((prev) => ({
      ...prev,
      [place]: { ...prev[place], chestNumber: chest },
    }));
    const clean = chest.trim().toUpperCase();
    if (!clean) return;
    const matched = students.find((s) => s.chestNumber.toUpperCase() === clean);
    if (matched) {
      setResultDraft((prev) => ({
        ...prev,
        [place]: {
          ...prev[place],
          chestNumber: chest,
          studentName: matched.fullName,
          schoolName: matched.schoolName,
          panchayatName: matched.panchayatName,
        },
      }));
    }
  };

  const handleSavePortalConfig = async (
    nextMembers?: CommitteeMember[],
    nextDesigner?: string,
    _resetPanchayats?: boolean
  ) => {
    void _resetPanchayats;
    if (!user) return;
    setActionBusy(true);
    try {
      const previousConfig = portalConfig;
      const deadlineIso = istDatetimeLocalToIso(settingsDraft.submissionDeadlineLocal);
      const deadlineLabel =
        settingsDraft.submissionDeadlineLabel.trim().slice(0, 120) ||
        formatDeadlineLabelFromIstLocal(settingsDraft.submissionDeadlineLocal);

      await setDoc(
        doc(db, 'portalConfig', PORTAL_CONFIG_DOC_ID),
        buildSafePortalConfigPayload(
          {
            ...portalConfig,
            seasonLabel: settingsDraft.seasonLabel,
            circleName: settingsDraft.circleName,
            districtLabel: settingsDraft.districtLabel,
            venue: settingsDraft.venue,
            eventDates: settingsDraft.eventDates,
            announcement: settingsDraft.announcement,
            registrationOpen: settingsDraft.registrationOpen,
            strictValidation: settingsDraft.strictValidation,
            maxStateParticipations: settingsDraft.maxStateParticipations,
            submissionDeadlineIso: deadlineIso,
            submissionDeadlineLabel: deadlineLabel,
            committeeMembers: nextMembers ?? portalConfig.committeeMembers,
            websiteDesigner: (nextDesigner ?? designerDraft).trim().slice(0, 120),
          },
          user.uid,
          serverTimestamp()
        )
      );
      logAdminAction(
        'config_updated',
        nextMembers
          ? 'Updated Circle Level Sports Committee'
          : nextDesigner !== undefined
            ? 'Updated Website Designer Credit'
            : 'Updated Tournament Settings & Deadline',
        nextMembers
          ? `Committee member list saved (${nextMembers.length} members).`
          : nextDesigner !== undefined
            ? `Website designer credit set to "${nextDesigner.trim() || 'Cleared'}".`
            : `Portal configuration updated (Registration ${settingsDraft.registrationOpen ? 'Open' : 'Closed'}, Deadline: ${deadlineLabel}, Venue: ${settingsDraft.venue}).`,
        {
          undoSnapshot: {
            kind: 'portal_config',
            previous: previousConfig,
          },
        }
      );
      showToast('Portal configuration & front-page deadline saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `portalConfig/${PORTAL_CONFIG_DOC_ID}`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveAppDownloadMenu = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!user) return;
    setAppDownloadError('');
    const cleanUrl = appDownloadDraft.url.trim();
    if (appDownloadDraft.enabled && (!cleanUrl || !/^https?:\/\/\S+$/i.test(cleanUrl))) {
      setAppDownloadError('Please enter a valid download link starting with https:// or http:// (e.g. Google Drive / APK link).');
      return;
    }
    if (cleanUrl && !/^https?:\/\/\S+$/i.test(cleanUrl)) {
      setAppDownloadError('Download URL must start with https:// or http:// and contain no spaces.');
      return;
    }

    const todayLabel = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const finalUpdatedAt = appDownloadDraft.updatedAt.trim().slice(0, 40) || todayLabel;
    const finalVersion = appDownloadDraft.version.trim().slice(0, 40) || 'v1.0';
    const finalTitle =
      appDownloadDraft.title.trim().slice(0, 140) || 'Download Official North 24 Parganas DPSC Android App';
    const finalNotes = appDownloadDraft.notes.trim().slice(0, 400);

    setActionBusy(true);
    try {
      const previousConfig = portalConfig;
      await setDoc(
        doc(db, 'portalConfig', PORTAL_CONFIG_DOC_ID),
        buildSafePortalConfigPayload(
          {
            ...portalConfig,
            appDownloadEnabled: appDownloadDraft.enabled,
            appDownloadUrl: cleanUrl,
            appDownloadTitle: finalTitle,
            appDownloadVersion: finalVersion,
            appDownloadNotes: finalNotes,
            appDownloadUpdatedAt: finalUpdatedAt,
          },
          user.uid,
          serverTimestamp()
        )
      );
      logAdminAction(
        'config_updated',
        `Updated Android App Download Menu (${finalVersion})`,
        `App Download Menu ${appDownloadDraft.enabled ? 'enabled' : 'hidden'} · Version: ${finalVersion} · Updated: ${finalUpdatedAt}`,
        {
          undoSnapshot: {
            kind: 'portal_config',
            previous: previousConfig,
          },
        }
      );
      showToast(`App Download Menu updated live (${finalVersion}) for all website visitors.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `portalConfig/${PORTAL_CONFIG_DOC_ID}`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleAddCoAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isPrimaryAdmin) return;
    const uid = sanitizeDocId(newAdminForm.uid.trim());
    const email = newAdminForm.email.trim().toLowerCase().slice(0, 160);
    if (!uid || !email) return;
    if (coAdmins.some((a) => a.uid === uid)) {
      showToast('This Firebase User UID is already registered as a Co-Admin.');
      return;
    }
    setActionBusy(true);
    try {
      await setDoc(doc(db, 'admins', uid), {
        uid,
        email,
        name: (newAdminForm.name.trim() || email).slice(0, 120),
        addedBy: user.uid,
        createdAt: serverTimestamp(),
      });
      logAdminAction('edit', 'Added Circle Co-Admin', `Authorized ${newAdminForm.name.trim() || email} (${email}).`, {
        undoSnapshot: { kind: 'coadmin_create', adminUid: uid },
      });
      setNewAdminForm({ uid: '', email: '', name: '' });
      showToast('Co-Admin added.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `admins/${uid}`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleRevertActivityLog = async (log: ActivityLogRecord) => {
    if (!isAdmin || !user || log.reverted) return;
    setRevertingLogId(log.id);
    setActionBusy(true);
    try {
      const parsedSnap = parseUndoSnapshot(log.undoSnapshot);
      const effectiveSnap: ActivityUndoSnapshot | null =
        parsedSnap ??
        (log.actionType === 'submission' && log.registrationId
          ? {
              kind: 'submission_batch',
              registrationId: log.registrationId,
              refCode: log.refCode || '',
              panchayatId:
                (registrations.find((r) => r.id === log.registrationId)?.panchayatId ??
                  portalConfig.panchayats.find(
                    (p) => p.name.toLowerCase() === (log.panchayatName || '').toLowerCase()
                  )?.id ??
                  'gp-1') as PanchayatId,
              panchayatName: log.panchayatName || '',
              studentIds: students.filter((s) => s.registrationId === log.registrationId).map((s) => s.id),
              previousLock: null,
            }
          : null);

      if (!effectiveSnap) {
        showToast('This legacy log entry does not contain an undo snapshot to revert.');
        return;
      }

      const commitOpsInChunks = async (ops: Array<(batch: ReturnType<typeof writeBatch>) => void>) => {
        const CHUNK_SIZE = 250;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          ops.slice(i, i + CHUNK_SIZE).forEach((apply) => apply(batch));
          await batch.commit();
        }
      };

      let summaryMsg = `Reverted action: ${log.title}`;

      switch (effectiveSnap.kind) {
        case 'submission_batch': {
          const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
          const existingReg = registrations.find((r) => r.id === effectiveSnap.registrationId);
          const refCodeToDelete = effectiveSnap.refCode || existingReg?.refCode || '';
          const stuSnap = await getDocs(
            query(collection(db, 'students'), where('registrationId', '==', effectiveSnap.registrationId))
          );
          const stuIdSet = new Set<string>([...effectiveSnap.studentIds, ...stuSnap.docs.map((d) => d.id)]);
          stuIdSet.forEach((sid) => ops.push((b) => b.delete(doc(db, 'students', sid))));
          ops.push((b) => b.delete(doc(db, 'registrations', effectiveSnap.registrationId)));
          if (refCodeToDelete) {
            ops.push((b) => b.delete(doc(db, 'tracking', refCodeToDelete)));
          }
          if (effectiveSnap.previousLock) {
            ops.push((b) =>
              b.set(doc(db, 'panchayatLocks', effectiveSnap.panchayatId), {
                ...effectiveSnap.previousLock,
                updatedAt: serverTimestamp(),
              })
            );
          } else {
            const currentLock = panchayatLocks[effectiveSnap.panchayatId];
            if (!currentLock || currentLock.lastRegistrationId === effectiveSnap.registrationId) {
              ops.push((b) => b.delete(doc(db, 'panchayatLocks', effectiveSnap.panchayatId)));
            }
          }
          await commitOpsInChunks(ops);
          summaryMsg = `Reverted submission ${refCodeToDelete || effectiveSnap.registrationId} (${stuIdSet.size} participant record(s) removed & Sub-Division lock restored).`;
          break;
        }

        case 'student_create': {
          await deleteDoc(doc(db, 'students', effectiveSnap.studentId));
          const reg = registrations.find((r) => r.id === effectiveSnap.registrationId);
          if (reg) {
            const remaining = students.filter(
              (s) => s.registrationId === reg.id && s.id !== effectiveSnap.studentId
            );
            await syncRegistrationCountersAndTracking(reg, remaining);
          }
          summaryMsg = `Reverted participant creation (removed ${effectiveSnap.studentId}).`;
          break;
        }

        case 'student_update': {
          const prev = effectiveSnap.previous;
          await setDoc(
            doc(db, 'students', effectiveSnap.studentId),
            {
              ...prev,
              penId: normalizePenId(prev.penId || ''),
              extraordinaryOverride: prev.extraordinaryOverride || 'none',
              extraordinaryReason: prev.extraordinaryReason || '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          const reg = registrations.find((r) => r.id === effectiveSnap.registrationId);
          if (reg) {
            const restoredEntry: StudentEntry = { id: effectiveSnap.studentId, ...prev };
            const currentForReg = students.filter((s) => s.registrationId === reg.id);
            const hasStu = currentForReg.some((s) => s.id === effectiveSnap.studentId);
            const nextList = hasStu
              ? currentForReg.map((s) => (s.id === effectiveSnap.studentId ? restoredEntry : s))
              : [...currentForReg, restoredEntry];
            await syncRegistrationCountersAndTracking(reg, nextList);
          }
          summaryMsg = `Reverted edits for participant ${prev.fullName}.`;
          break;
        }

        case 'student_delete': {
          const del = effectiveSnap.deleted;
          await setDoc(doc(db, 'students', effectiveSnap.studentId), {
            ...del,
            penId: /^\d{14}$/.test(normalizePenId(del.penId || '')) ? normalizePenId(del.penId || '') : '00000000000000',
            extraordinaryOverride: del.extraordinaryOverride || 'none',
            extraordinaryReason: del.extraordinaryReason || '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          const reg = registrations.find((r) => r.id === effectiveSnap.registrationId);
          if (reg) {
            const restoredEntry: StudentEntry = { id: effectiveSnap.studentId, ...del };
            const nextList = [
              ...students.filter((s) => s.registrationId === reg.id && s.id !== effectiveSnap.studentId),
              restoredEntry,
            ];
            await syncRegistrationCountersAndTracking(reg, nextList);
          }
          summaryMsg = `Restored deleted participant ${del.fullName}.`;
          break;
        }

        case 'school_create': {
          const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
          const stuSnap = await getDocs(
            query(collection(db, 'students'), where('registrationId', '==', effectiveSnap.registrationId))
          );
          stuSnap.docs.forEach((d) => ops.push((b) => b.delete(doc(db, 'students', d.id))));
          ops.push((b) => b.delete(doc(db, 'registrations', effectiveSnap.registrationId)));
          ops.push((b) => b.delete(doc(db, 'tracking', effectiveSnap.refCode)));
          await commitOpsInChunks(ops);
          summaryMsg = `Reverted creation of school registration ${effectiveSnap.refCode}.`;
          break;
        }

        case 'school_update': {
          const reg = registrations.find((r) => r.id === effectiveSnap.registrationId);
          if (!reg) {
            showToast('Target registration no longer exists — cannot revert edit.');
            return;
          }
          const prev = effectiveSnap.previous;
          const schStudents = students.filter((s) => s.registrationId === reg.id);
          const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
            (b) =>
              b.update(doc(db, 'registrations', reg.id), {
                ...prev,
                updatedAt: serverTimestamp(),
              }),
            (b) =>
              b.set(doc(db, 'tracking', reg.refCode), {
                refCode: reg.refCode,
                registrationId: reg.id,
                panchayatId: prev.panchayatId,
                panchayatName: prev.panchayatName,
                schoolName: prev.schoolName,
                udiseCode: prev.udiseCode,
                headTeacherName: prev.headTeacherName,
                coordinatorName: reg.coordinatorName,
                status: prev.status,
                adminRemarks: prev.adminRemarks || '',
                studentCount: schStudents.length,
                boysCount: schStudents.filter((s) => s.gender === 'Boys').length,
                girlsCount: schStudents.filter((s) => s.gender === 'Girls').length,
                groupACount: schStudents.filter((s) => s.groupCode === 'A').length,
                groupBCount: schStudents.filter((s) => s.groupCode === 'B').length,
                groupCCount: schStudents.filter((s) => s.groupCode === 'C').length,
                chestNumbersAssigned: reg.chestNumbersAssigned,
                students: schStudents.slice(0, 120).map(buildTrackingStudentSummary),
                statusHistory: prev.statusHistory,
                updatedAt: serverTimestamp(),
              }),
          ];
          if (effectiveSnap.panchayatChanged) {
            schStudents.forEach((s) => {
              ops.push((b) =>
                b.update(doc(db, 'students', s.id), {
                  panchayatId: prev.panchayatId,
                  panchayatName: prev.panchayatName,
                  updatedAt: serverTimestamp(),
                })
              );
            });
          }
          await commitOpsInChunks(ops);
          summaryMsg = `Reverted edits on ${prev.schoolName} (${reg.refCode}).`;
          break;
        }

        case 'school_delete': {
          const { id: regId, ...regBody } = effectiveSnap.registration;
          const restoredStudents: StudentEntry[] = effectiveSnap.students.map((s) => ({
            ...s,
            penId: /^\d{14}$/.test(normalizePenId(s.penId || '')) ? normalizePenId(s.penId || '') : '00000000000000',
            extraordinaryOverride: s.extraordinaryOverride || 'none',
            extraordinaryReason: s.extraordinaryReason || '',
          }));
          const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
            (b) =>
              b.set(doc(db, 'registrations', regId), {
                ...regBody,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }),
            ...restoredStudents.map((stu) => {
              const { id: stuId, ...stuBody } = stu;
              return (b: ReturnType<typeof writeBatch>) =>
                b.set(doc(db, 'students', stuId), {
                  ...stuBody,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
            }),
            (b) =>
              b.set(doc(db, 'tracking', regBody.refCode), {
                refCode: regBody.refCode,
                registrationId: regId,
                panchayatId: regBody.panchayatId,
                panchayatName: regBody.panchayatName,
                schoolName: regBody.schoolName,
                udiseCode: regBody.udiseCode,
                headTeacherName: regBody.headTeacherName,
                coordinatorName: regBody.coordinatorName,
                status: regBody.status,
                adminRemarks: regBody.adminRemarks || '',
                studentCount: restoredStudents.length,
                boysCount: restoredStudents.filter((s) => s.gender === 'Boys').length,
                girlsCount: restoredStudents.filter((s) => s.gender === 'Girls').length,
                groupACount: restoredStudents.filter((s) => s.groupCode === 'A').length,
                groupBCount: restoredStudents.filter((s) => s.groupCode === 'B').length,
                groupCCount: restoredStudents.filter((s) => s.groupCode === 'C').length,
                chestNumbersAssigned: regBody.chestNumbersAssigned,
                students: restoredStudents.slice(0, 120).map(buildTrackingStudentSummary),
                statusHistory: regBody.statusHistory,
                updatedAt: serverTimestamp(),
              }),
          ];
          await commitOpsInChunks(ops);
          summaryMsg = `Restored deleted submission ${regBody.refCode} (${regBody.schoolName}) with ${restoredStudents.length} participant(s)!`;
          break;
        }

        case 'status_change': {
          const reg = registrations.find((r) => r.id === effectiveSnap.registrationId);
          if (!reg) {
            showToast('Target registration no longer exists — cannot revert status.');
            return;
          }
          const schStudents = students.filter((s) => s.registrationId === reg.id);
          const batch = writeBatch(db);
          batch.update(doc(db, 'registrations', reg.id), {
            status: effectiveSnap.previousStatus,
            adminRemarks: effectiveSnap.previousRemarks,
            statusHistory: effectiveSnap.previousHistory,
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'tracking', reg.refCode), {
            refCode: reg.refCode,
            registrationId: reg.id,
            panchayatId: reg.panchayatId,
            panchayatName: reg.panchayatName,
            schoolName: reg.schoolName,
            udiseCode: reg.udiseCode,
            headTeacherName: reg.headTeacherName,
            coordinatorName: reg.coordinatorName,
            status: effectiveSnap.previousStatus,
            adminRemarks: effectiveSnap.previousRemarks,
            studentCount: schStudents.length,
            boysCount: schStudents.filter((s) => s.gender === 'Boys').length,
            girlsCount: schStudents.filter((s) => s.gender === 'Girls').length,
            groupACount: schStudents.filter((s) => s.groupCode === 'A').length,
            groupBCount: schStudents.filter((s) => s.groupCode === 'B').length,
            groupCCount: schStudents.filter((s) => s.groupCode === 'C').length,
            chestNumbersAssigned: reg.chestNumbersAssigned,
            students: schStudents.slice(0, 120).map(buildTrackingStudentSummary),
            statusHistory: effectiveSnap.previousHistory,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
          summaryMsg = `Reverted ${reg.schoolName} status back to ${statusLabel(effectiveSnap.previousStatus)}.`;
          break;
        }

        case 'chest_assigned': {
          const prevChestMap = new Map(effectiveSnap.previousChests.map((c) => [c.studentId, c.chestNumber]));
          const prevRegMap = new Map(effectiveSnap.previousRegStates.map((r) => [r.registrationId, r]));
          const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
          const existingStuIds = new Set(students.map((s) => s.id));
          effectiveSnap.previousChests.forEach(({ studentId, chestNumber }) => {
            if (existingStuIds.has(studentId)) {
              ops.push((b) =>
                b.update(doc(db, 'students', studentId), {
                  chestNumber,
                  updatedAt: serverTimestamp(),
                })
              );
            }
          });
          registrations.forEach((reg) => {
            const prevReg = prevRegMap.get(reg.id);
            if (!prevReg) return;
            const list = students
              .filter((s) => s.registrationId === reg.id)
              .map((s) => ({
                ...s,
                chestNumber: prevChestMap.has(s.id) ? prevChestMap.get(s.id)! : s.chestNumber,
              }));
            ops.push((b) =>
              b.update(doc(db, 'registrations', reg.id), {
                chestNumbersAssigned: prevReg.chestNumbersAssigned,
                statusHistory: prevReg.statusHistory,
                updatedAt: serverTimestamp(),
              })
            );
            ops.push((b) =>
              b.set(doc(db, 'tracking', reg.refCode), {
                refCode: reg.refCode,
                registrationId: reg.id,
                panchayatId: reg.panchayatId,
                panchayatName: reg.panchayatName,
                schoolName: reg.schoolName,
                udiseCode: reg.udiseCode,
                headTeacherName: reg.headTeacherName,
                coordinatorName: reg.coordinatorName,
                status: reg.status,
                adminRemarks: reg.adminRemarks || '',
                studentCount: list.length,
                boysCount: list.filter((s) => s.gender === 'Boys').length,
                girlsCount: list.filter((s) => s.gender === 'Girls').length,
                groupACount: list.filter((s) => s.groupCode === 'A').length,
                groupBCount: list.filter((s) => s.groupCode === 'B').length,
                groupCCount: list.filter((s) => s.groupCode === 'C').length,
                chestNumbersAssigned: prevReg.chestNumbersAssigned,
                students: list.slice(0, 120).map(buildTrackingStudentSummary),
                statusHistory: prevReg.statusHistory,
                updatedAt: serverTimestamp(),
              })
            );
          });
          await commitOpsInChunks(ops);
          summaryMsg = `Reverted chest number allotment across ${effectiveSnap.previousChests.length} participant(s).`;
          break;
        }

        case 'result_save': {
          if (effectiveSnap.previous) {
            await setDoc(doc(db, 'results', effectiveSnap.resultId), {
              ...effectiveSnap.previous,
              updatedAt: serverTimestamp(),
              updatedBy: user.uid,
            });
          } else {
            await deleteDoc(doc(db, 'results', effectiveSnap.resultId));
          }
          summaryMsg = `Reverted result change (${effectiveSnap.resultId}).`;
          break;
        }

        case 'result_delete': {
          await setDoc(doc(db, 'results', effectiveSnap.resultId), {
            ...effectiveSnap.deleted,
            updatedAt: serverTimestamp(),
            updatedBy: user.uid,
          });
          summaryMsg = `Restored deleted result for ${effectiveSnap.deleted.eventName}.`;
          break;
        }

        case 'notice_create': {
          await deleteDoc(doc(db, 'liveNotices', effectiveSnap.noticeId));
          summaryMsg = 'Removed newly published live scrolling notice.';
          break;
        }

        case 'notice_update': {
          await setDoc(
            doc(db, 'liveNotices', effectiveSnap.noticeId),
            {
              ...effectiveSnap.previous,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              updatedBy: user.uid,
            },
            { merge: true }
          );
          summaryMsg = 'Reverted live scrolling notice update.';
          break;
        }

        case 'notice_delete': {
          await setDoc(doc(db, 'liveNotices', effectiveSnap.noticeId), {
            ...effectiveSnap.deleted,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            updatedBy: user.uid,
          });
          summaryMsg = 'Restored deleted live scrolling notice.';
          break;
        }

        case 'portal_config': {
          await setDoc(
            doc(db, 'portalConfig', PORTAL_CONFIG_DOC_ID),
            buildSafePortalConfigPayload(effectiveSnap.previous, user.uid, serverTimestamp())
          );
          summaryMsg = 'Reverted portal configuration & tournament settings to previous snapshot.';
          break;
        }

        case 'panchayat_lock': {
          if (effectiveSnap.previous) {
            await setDoc(doc(db, 'panchayatLocks', effectiveSnap.panchayatId), {
              ...effectiveSnap.previous,
              updatedAt: serverTimestamp(),
            });
          } else {
            await deleteDoc(doc(db, 'panchayatLocks', effectiveSnap.panchayatId));
          }
          summaryMsg = `Reverted submission lock state for ${effectiveSnap.panchayatName} Sub-Division.`;
          break;
        }

        case 'convenor_update': {
          await setDoc(
            doc(db, 'portalConfig', PORTAL_CONFIG_DOC_ID),
            buildSafePortalConfigPayload(effectiveSnap.previousConfig, user.uid, serverTimestamp())
          );
          if (effectiveSnap.previousCoordinator) {
            await setDoc(doc(db, 'panchayatCoordinators', effectiveSnap.panchayatId), {
              ...effectiveSnap.previousCoordinator,
              updatedAt: serverTimestamp(),
              updatedBy: user.uid,
            });
          } else {
            await deleteDoc(doc(db, 'panchayatCoordinators', effectiveSnap.panchayatId));
          }
          summaryMsg = `Reverted Convenor directory update for ${effectiveSnap.panchayatId}.`;
          break;
        }

        case 'coadmin_create': {
          if (!isPrimaryAdmin) {
            showToast('Only the Primary Admin can revert Co-Admin changes.');
            return;
          }
          await deleteDoc(doc(db, 'admins', effectiveSnap.adminUid));
          summaryMsg = `Removed Co-Admin (${effectiveSnap.adminUid}).`;
          break;
        }

        case 'coadmin_delete': {
          if (!isPrimaryAdmin) {
            showToast('Only the Primary Admin can restore a deleted Co-Admin.');
            return;
          }
          await setDoc(doc(db, 'admins', effectiveSnap.deleted.uid), {
            ...effectiveSnap.deleted,
            createdAt: serverTimestamp(),
          });
          summaryMsg = `Restored Co-Admin ${effectiveSnap.deleted.email}.`;
          break;
        }
      }

      await updateDoc(doc(db, 'activityLogs', log.id), {
        reverted: true,
        revertedBy: adminActorLabel.slice(0, 120),
        revertedAt: serverTimestamp(),
      });

      logAdminAction('edit', `Admin Reverted: ${log.title}`, summaryMsg, {
        panchayatName: log.panchayatName,
        refCode: log.refCode,
        registrationId: log.registrationId,
      });
      showToast(summaryMsg);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `activityLogs/${log.id}`);
    } finally {
      setRevertingLogId(null);
      setActionBusy(false);
    }
  };

  const handleRecoverDeletedRef = async (rawRefCode: string) => {
    if (!isAdmin || !user) return;
    const cleanRef = rawRefCode.trim().toUpperCase();
    if (!cleanRef) return;

    const existingReg = registrations.find((r) => r.refCode.toUpperCase() === cleanRef);
    if (existingReg) {
      showToast(`Submission ${cleanRef} (${existingReg.schoolName}) is already present in Submissions — no recovery needed.`);
      return;
    }

    // Check if an un-reverted school_delete log exists for this refCode
    const matchingDeleteLog = activityLogs.find(
      (l) => !l.reverted && l.refCode?.toUpperCase() === cleanRef && parseUndoSnapshot(l.undoSnapshot)?.kind === 'school_delete'
    );
    if (matchingDeleteLog) {
      await handleRevertActivityLog(matchingDeleteLog);
      return;
    }

    setActionBusy(true);
    try {
      const [trackSnap, rosterSnap, orphanStudentsSnap, attSnap] = await Promise.all([
        getDoc(doc(db, 'tracking', cleanRef)),
        getDoc(doc(db, 'fieldRoster', cleanRef)),
        getDocs(query(collection(db, 'students'), where('refCode', '==', cleanRef))),
        getDocs(query(collection(db, 'participantAttendance'), where('refCode', '==', cleanRef))),
      ]);

      const regId = sanitizeDocId(`reg_${cleanRef}`);
      const inferredGp =
        portalConfig.panchayats.find((p) => cleanRef.includes(`-${p.code.toUpperCase()}-`)) ||
        portalConfig.panchayats.find((p) => p.code.toUpperCase() === 'DUMA') ||
        portalConfig.panchayats[0];

      if (trackSnap.exists()) {
        const tr = trackSnap.data() as TrackingProjection;
        const gp = portalConfig.panchayats.find((p) => p.id === tr.panchayatId) || inferredGp;
        const recoveredStudents: StudentEntry[] = (tr.students || []).map((s, idx) => ({
          id: sanitizeDocId(s.id || `stu_${cleanRef}_${idx + 1}`),
          registrationId: tr.registrationId || regId,
          refCode: cleanRef,
          panchayatId: gp.id,
          panchayatName: gp.name,
          schoolName: s.schoolName || tr.schoolName,
          coordinatorUid: 'convenor',
          fullName: s.fullName,
          className: s.className || 'Class IV',
          fatherName: s.fatherName || '',
          penId: /^\d{14}$/.test(normalizePenId(s.penId || '')) ? normalizePenId(s.penId || '') : '00000000000000',
          dob: s.dob,
          gender: s.gender,
          groupCode: s.groupCode,
          eventIds: Array.isArray(s.eventIds) ? s.eventIds : [],
          previousStateParticipations: 0,
          chestNumber: s.chestNumber || '',
          warnings: [],
          extraordinaryOverride: s.extraordinaryOverride || 'none',
          extraordinaryReason: s.extraordinaryReason || '',
        }));
        const targetRegId = tr.registrationId || regId;
        const batch = writeBatch(db);
        batch.set(doc(db, 'registrations', targetRegId), {
          refCode: cleanRef,
          panchayatId: gp.id,
          panchayatName: gp.name,
          coordinatorUid: 'convenor',
          coordinatorEmail: gp.convenorEmail || '',
          coordinatorName: tr.coordinatorName || gp.convenorName,
          schoolName: tr.schoolName,
          udiseCode: tr.udiseCode || gp.code,
          circleName: portalConfig.circleName,
          headTeacherName: tr.headTeacherName || gp.convenorName,
          headTeacherPhone: gp.convenorPhone || '0000000000',
          headTeacherEmail: gp.convenorEmail || '',
          status: tr.status || 'submitted',
          adminRemarks: tr.adminRemarks || 'Recovered by Circle Admin from surviving Tracking projection.',
          studentCount: recoveredStudents.length,
          boysCount: recoveredStudents.filter((s) => s.gender === 'Boys').length,
          girlsCount: recoveredStudents.filter((s) => s.gender === 'Girls').length,
          groupACount: recoveredStudents.filter((s) => s.groupCode === 'A').length,
          groupBCount: recoveredStudents.filter((s) => s.groupCode === 'B').length,
          groupCCount: recoveredStudents.filter((s) => s.groupCode === 'C').length,
          flaggedCount: 0,
          chestNumbersAssigned: Boolean(tr.chestNumbersAssigned),
          statusHistory: Array.isArray(tr.statusHistory) ? tr.statusHistory : [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        recoveredStudents.forEach((stu) => {
          const { id: stuId, ...body } = stu;
          batch.set(doc(db, 'students', stuId), {
            ...body,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
        logAdminAction(
          'edit',
          `Recovered Deleted Submission: ${cleanRef}`,
          `Reconstructed ${tr.schoolName} (${recoveredStudents.length} participant(s)) from surviving Tracking record.`,
          { panchayatName: gp.name, refCode: cleanRef, registrationId: targetRegId }
        );
        showToast(`Recovered ${cleanRef} (${tr.schoolName}) with ${recoveredStudents.length} participant(s) from Tracking backup!`);
        return;
      }

      if (rosterSnap.exists()) {
        const roster = rosterSnap.data() as FieldRosterSchool;
        const gp = portalConfig.panchayats.find((p) => p.id === roster.panchayatId) || inferredGp;
        const targetRegId = roster.registrationId || regId;
        const recoveredStudents: StudentEntry[] = (roster.students || []).map((s, idx) => ({
          id: sanitizeDocId(s.id || `stu_${cleanRef}_${idx + 1}`),
          registrationId: targetRegId,
          refCode: cleanRef,
          panchayatId: gp.id,
          panchayatName: gp.name,
          schoolName: s.schoolName || roster.schoolName,
          coordinatorUid: 'convenor',
          fullName: s.fullName,
          className: s.className || 'Class IV',
          fatherName: '',
          penId: '00000000000000',
          dob: s.dob || '2016-01-01',
          gender: s.gender,
          groupCode: s.groupCode,
          eventIds: Array.isArray(s.eventIds) ? s.eventIds : [],
          previousStateParticipations: 0,
          chestNumber: s.chestNumber || '',
          warnings: [],
          extraordinaryOverride: 'none',
          extraordinaryReason: '',
          status: 'submitted',
        }));
        const history = [
          createStatusMovement(
            'submitted',
            'Submission Recovered from Field Roster',
            adminActorLabel,
            `Recovered ${recoveredStudents.length} participant(s) for ${cleanRef} from synced Field Roster snapshot. Verify PEN IDs & Father's Names.`
          ),
        ];
        const batch = writeBatch(db);
        batch.set(doc(db, 'registrations', targetRegId), {
          refCode: cleanRef,
          panchayatId: gp.id,
          panchayatName: gp.name,
          coordinatorUid: 'convenor',
          coordinatorEmail: gp.convenorEmail || '',
          coordinatorName: gp.convenorName,
          schoolName: roster.schoolName,
          udiseCode: roster.udiseCode || gp.code,
          circleName: portalConfig.circleName,
          headTeacherName: roster.headTeacherName || gp.convenorName,
          headTeacherPhone: roster.headTeacherPhone || gp.convenorPhone || '0000000000',
          headTeacherEmail: gp.convenorEmail || '',
          status: 'submitted',
          adminRemarks: 'Recovered from Field Roster backup — please verify PEN IDs & Father Names.',
          studentCount: recoveredStudents.length,
          boysCount: recoveredStudents.filter((s) => s.gender === 'Boys').length,
          girlsCount: recoveredStudents.filter((s) => s.gender === 'Girls').length,
          groupACount: recoveredStudents.filter((s) => s.groupCode === 'A').length,
          groupBCount: recoveredStudents.filter((s) => s.groupCode === 'B').length,
          groupCCount: recoveredStudents.filter((s) => s.groupCode === 'C').length,
          flaggedCount: 0,
          chestNumbersAssigned: recoveredStudents.length > 0 && recoveredStudents.every((s) => Boolean(s.chestNumber)),
          statusHistory: history,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        recoveredStudents.forEach((stu) => {
          const { id: stuId, ...body } = stu;
          batch.set(doc(db, 'students', stuId), {
            ...body,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        batch.set(doc(db, 'tracking', cleanRef), {
          refCode: cleanRef,
          registrationId: targetRegId,
          panchayatId: gp.id,
          panchayatName: gp.name,
          schoolName: roster.schoolName,
          udiseCode: roster.udiseCode || gp.code,
          headTeacherName: roster.headTeacherName || gp.convenorName,
          coordinatorName: gp.convenorName,
          status: 'submitted',
          adminRemarks: 'Recovered from Field Roster backup — please verify PEN IDs & Father Names.',
          studentCount: recoveredStudents.length,
          boysCount: recoveredStudents.filter((s) => s.gender === 'Boys').length,
          girlsCount: recoveredStudents.filter((s) => s.gender === 'Girls').length,
          groupACount: recoveredStudents.filter((s) => s.groupCode === 'A').length,
          groupBCount: recoveredStudents.filter((s) => s.groupCode === 'B').length,
          groupCCount: recoveredStudents.filter((s) => s.groupCode === 'C').length,
          chestNumbersAssigned: recoveredStudents.length > 0 && recoveredStudents.every((s) => Boolean(s.chestNumber)),
          students: recoveredStudents.slice(0, 120).map(buildTrackingStudentSummary),
          statusHistory: history,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        logAdminAction(
          'edit',
          `Recovered Deleted Submission from Field Roster: ${cleanRef}`,
          `Reconstructed ${roster.schoolName} with ${recoveredStudents.length} participant(s) from surviving Field Roster snapshot.`,
          { panchayatName: gp.name, refCode: cleanRef, registrationId: targetRegId }
        );
        showToast(
          `Recovered ${cleanRef} (${roster.schoolName}) with ${recoveredStudents.length} participant(s) from surviving Field Roster! Please update each student's 14-digit BSP ID.`
        );
        return;
      }

      if (!orphanStudentsSnap.empty) {
        const orphanStudents = orphanStudentsSnap.docs.map(
          (d) => ({ id: d.id, ...(d.data() as Omit<StudentEntry, 'id'>) }) as StudentEntry
        );
        const firstStu = orphanStudents[0];
        const gp = portalConfig.panchayats.find((p) => p.id === firstStu.panchayatId) || inferredGp;
        const targetRegId = firstStu.registrationId || regId;
        const uniqueSchools = new Set(orphanStudents.map((s) => s.schoolName.trim().toLowerCase()));
        const teamLabel =
          uniqueSchools.size === 1
            ? orphanStudents[0].schoolName
            : `${gp.name} Sub-Division Team (${uniqueSchools.size} Schools)`;
        const history = [
          createStatusMovement(
            'submitted',
            'Submission Reconstructed from Surviving Student Records',
            adminActorLabel,
            `Rebuilt parent submission for ${cleanRef} from ${orphanStudents.length} surviving participant record(s).`
          ),
        ];
        const batch = writeBatch(db);
        batch.set(doc(db, 'registrations', targetRegId), {
          refCode: cleanRef,
          panchayatId: gp.id,
          panchayatName: gp.name,
          coordinatorUid: firstStu.coordinatorUid || 'convenor',
          coordinatorEmail: gp.convenorEmail || '',
          coordinatorName: gp.convenorName,
          schoolName: teamLabel,
          udiseCode: gp.code,
          circleName: portalConfig.circleName,
          headTeacherName: gp.convenorName,
          headTeacherPhone: gp.convenorPhone || '0000000000',
          headTeacherEmail: gp.convenorEmail || '',
          status: 'submitted',
          adminRemarks: 'Reconstructed from surviving student records.',
          studentCount: orphanStudents.length,
          boysCount: orphanStudents.filter((s) => s.gender === 'Boys').length,
          girlsCount: orphanStudents.filter((s) => s.gender === 'Girls').length,
          groupACount: orphanStudents.filter((s) => s.groupCode === 'A').length,
          groupBCount: orphanStudents.filter((s) => s.groupCode === 'B').length,
          groupCCount: orphanStudents.filter((s) => s.groupCode === 'C').length,
          flaggedCount: orphanStudents.filter((s) => (s.warnings || []).length > 0).length,
          chestNumbersAssigned: orphanStudents.every((s) => Boolean(s.chestNumber)),
          statusHistory: history,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'tracking', cleanRef), {
          refCode: cleanRef,
          registrationId: targetRegId,
          panchayatId: gp.id,
          panchayatName: gp.name,
          schoolName: teamLabel,
          udiseCode: gp.code,
          headTeacherName: gp.convenorName,
          coordinatorName: gp.convenorName,
          status: 'submitted',
          adminRemarks: 'Reconstructed from surviving student records.',
          studentCount: orphanStudents.length,
          boysCount: orphanStudents.filter((s) => s.gender === 'Boys').length,
          girlsCount: orphanStudents.filter((s) => s.gender === 'Girls').length,
          groupACount: orphanStudents.filter((s) => s.groupCode === 'A').length,
          groupBCount: orphanStudents.filter((s) => s.groupCode === 'B').length,
          groupCCount: orphanStudents.filter((s) => s.groupCode === 'C').length,
          chestNumbersAssigned: orphanStudents.every((s) => Boolean(s.chestNumber)),
          students: orphanStudents.slice(0, 120).map(buildTrackingStudentSummary),
          statusHistory: history,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        logAdminAction(
          'edit',
          `Rebuilt Submission ${cleanRef} from Student Records`,
          `Reconstructed ${teamLabel} (${orphanStudents.length} participant(s)).`,
          { panchayatName: gp.name, refCode: cleanRef, registrationId: targetRegId }
        );
        showToast(`Rebuilt ${cleanRef} (${teamLabel}) from ${orphanStudents.length} surviving participant record(s)!`);
        return;
      }

      if (!attSnap.empty) {
        const attDocs = attSnap.docs.map((d) => d.data() as ParticipantAttendanceRecord);
        const firstAtt = attDocs[0];
        const gp =
          portalConfig.panchayats.find(
            (p) => p.name.toLowerCase() === (firstAtt.panchayatName || '').toLowerCase()
          ) || inferredGp;
        const recoveredStudents: StudentEntry[] = attDocs.map((a, idx) => ({
          id: sanitizeDocId(a.studentId || `stu_${cleanRef}_${idx + 1}`),
          registrationId: regId,
          refCode: cleanRef,
          panchayatId: gp.id,
          panchayatName: gp.name,
          schoolName: a.schoolName || `${gp.name} Team`,
          coordinatorUid: 'convenor',
          fullName: a.studentName || a.fullName,
          className: 'Class IV',
          fatherName: '',
          penId: '00000000000000',
          dob: '2016-01-01',
          gender: a.gender,
          groupCode: a.groupCode,
          eventIds: [],
          previousStateParticipations: 0,
          chestNumber: a.chestNumber || '',
          warnings: [],
          extraordinaryOverride: 'none',
          extraordinaryReason: '',
          status: 'submitted',
        }));
        const history = [
          createStatusMovement(
            'submitted',
            'Partial Recovery from Attendance Records',
            adminActorLabel,
            `Recovered ${recoveredStudents.length} participant names from attendance records for ${cleanRef}. Please update DOB, Class, PEN & Events.`
          ),
        ];
        const batch = writeBatch(db);
        batch.set(doc(db, 'registrations', regId), {
          refCode: cleanRef,
          panchayatId: gp.id,
          panchayatName: gp.name,
          coordinatorUid: 'convenor',
          coordinatorEmail: gp.convenorEmail || '',
          coordinatorName: gp.convenorName,
          schoolName: firstAtt.schoolName || `${gp.name} Sub-Division Team`,
          udiseCode: gp.code,
          circleName: portalConfig.circleName,
          headTeacherName: gp.convenorName,
          headTeacherPhone: gp.convenorPhone || '0000000000',
          headTeacherEmail: gp.convenorEmail || '',
          status: 'submitted',
          adminRemarks: 'Partially recovered from Attendance records — please verify DOB, Class, PEN & Events.',
          studentCount: recoveredStudents.length,
          boysCount: recoveredStudents.filter((s) => s.gender === 'Boys').length,
          girlsCount: recoveredStudents.filter((s) => s.gender === 'Girls').length,
          groupACount: recoveredStudents.filter((s) => s.groupCode === 'A').length,
          groupBCount: recoveredStudents.filter((s) => s.groupCode === 'B').length,
          groupCCount: recoveredStudents.filter((s) => s.groupCode === 'C').length,
          flaggedCount: 0,
          chestNumbersAssigned: false,
          statusHistory: history,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        recoveredStudents.forEach((stu) => {
          const { id: stuId, ...body } = stu;
          batch.set(doc(db, 'students', stuId), {
            ...body,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        batch.set(doc(db, 'tracking', cleanRef), {
          refCode: cleanRef,
          registrationId: regId,
          panchayatId: gp.id,
          panchayatName: gp.name,
          schoolName: firstAtt.schoolName || `${gp.name} Sub-Division Team`,
          udiseCode: gp.code,
          headTeacherName: gp.convenorName,
          coordinatorName: gp.convenorName,
          status: 'submitted',
          adminRemarks: 'Partially recovered from Attendance records — please verify DOB, Class, PEN & Events.',
          studentCount: recoveredStudents.length,
          boysCount: recoveredStudents.filter((s) => s.gender === 'Boys').length,
          girlsCount: recoveredStudents.filter((s) => s.gender === 'Girls').length,
          groupACount: recoveredStudents.filter((s) => s.groupCode === 'A').length,
          groupBCount: recoveredStudents.filter((s) => s.groupCode === 'B').length,
          groupCCount: recoveredStudents.filter((s) => s.groupCode === 'C').length,
          chestNumbersAssigned: false,
          students: recoveredStudents.slice(0, 120).map(buildTrackingStudentSummary),
          statusHistory: history,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        logAdminAction(
          'edit',
          `Partially Recovered ${cleanRef} from Attendance`,
          `Restored ${recoveredStudents.length} participant name(s) from Attendance logs.`,
          { panchayatName: gp.name, refCode: cleanRef, registrationId: regId }
        );
        showToast(
          `Partially recovered ${cleanRef} (${recoveredStudents.length} participant(s)) from Attendance records — please verify DOB, Class, PEN & Events.`
        );
        return;
      }

      // No surviving copy anywhere in Firestore — unlock matching GP lock if it references this deleted refCode
      const matchingLock = Object.values(panchayatLocks).find(
        (l) => l && (l.lastRefCode?.toUpperCase() === cleanRef || l.panchayatId === inferredGp.id)
      );
      if (matchingLock?.closed && matchingLock.lastRefCode?.toUpperCase() === cleanRef) {
        await setDoc(doc(db, 'panchayatLocks', matchingLock.panchayatId), {
          panchayatId: matchingLock.panchayatId,
          panchayatName: matchingLock.panchayatName,
          closed: false,
          lastRefCode: '',
          lastRegistrationId: '',
          closedBy: `${adminActorLabel} (Reopened after permanent delete scan)`.slice(0, 120),
          updatedAt: serverTimestamp(),
        });
        showToast(
          `No surviving backup of ${cleanRef} was found in Firestore (registrations, students, tracking, fieldRoster, or attendance) because it was permanently deleted before Undo Snapshots were enabled. We automatically reopened ${matchingLock.panchayatName} Sub-Division so the Co-Ordinator can re-submit using their emailed/downloaded PDF copy. All future deletions now support instant 1-click Undo.`
        );
      } else {
        showToast(
          `No surviving backup of ${cleanRef} was found in Firestore (registrations, students, tracking, fieldRoster, or attendance) because it was permanently deleted before Undo Snapshots were enabled. Please reopen ${inferredGp.name} Sub-Division in Submissions so the Co-Ordinator can re-submit from their emailed/downloaded PDF copy. All future deletions now support instant 1-click Undo.`
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `tracking/${cleanRef}`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleSiLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setSiFeedback(null);
    setSiSubmitting(true);
    try {
      const result = await signInAsSi(siLoginId, siPassword);
      if (result.ok) {
        setSiPassword('');
        setSiFeedback(null);
      } else {
        setSiFeedback({
          message: result.message || 'Unable to verify SI of Schools credentials.',
          needsFirebaseSetup: result.needsFirebaseSetup,
        });
      }
    } finally {
      setSiSubmitting(false);
    }
  };

  if (!authReady || roleLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 sm:px-6 py-16 text-center text-sm text-ink-muted">
        Verifying official credentials...
      </div>
    );
  }

  if (!user || !hasAdminConsoleAccess) {
    const highlightSi = initialLoginMode === 'si';
    return (
      <div className="mx-auto max-w-5xl px-4 sm:px-6 py-12 space-y-6">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-saffron">{portalConfig.circleName}</p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep">
            Official Circle Portal Login
          </h1>
          <p className="text-sm text-ink-muted max-w-2xl">
            Official sign-in portal for {portalConfig.circleName}.
          </p>
        </div>

        {user && !hasAdminConsoleAccess && (
          <div className="p-4 rounded-xl bg-saffron-soft border border-saffron/30 flex flex-wrap items-center justify-between gap-3 text-sm text-ochre-deep">
            <p>
              Currently signed in as <span className="font-mono font-semibold">{user.email}</span> (UID:{' '}
              <span className="font-mono text-xs">{user.uid}</span>). This account is not authorised for the official console.
            </p>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-line text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
            >
              <LogOut className="size-3.5" />
              Sign Out &amp; Switch Account
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Card 1: Respected Sub-Inspector of Schools Login */}
          <div
            className={`bg-white rounded-xl p-6 sm:p-7 space-y-5 border-2 transition-colors ${
              highlightSi ? 'border-saffron shadow-sm' : 'border-line'
            }`}
          >
            <div className="flex items-start gap-3.5">
              <div className="size-11 rounded-xl bg-ochre-deep text-gold flex items-center justify-center shrink-0">
                <KeyRound className="size-5" />
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-saffron">
                  North 24 Parganas DPSC Office
                </p>
                <h2 className="font-display text-xl font-extrabold text-ochre-deep">
                  DPSC Official Login
                </h2>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Sign in with your official North 24 Parganas DPSC credentials.
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleSiLoginSubmit(e)} className="space-y-4">
              <div>
                <label htmlFor="si-login-id" className="block text-xs font-semibold text-ink mb-1">
                  DPSC Login ID
                </label>
                <input
                  id="si-login-id"
                  type="text"
                  required
                  autoComplete="off"
                  placeholder="Enter DPSC Login ID"
                  value={siLoginId}
                  onChange={(e) => setSiLoginId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-line bg-surface/50 text-sm font-mono text-ink focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label htmlFor="si-password" className="block text-xs font-semibold text-ink mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="si-password"
                    type={showSiPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder="Enter DPSC official password"
                    value={siPassword}
                    onChange={(e) => setSiPassword(e.target.value)}
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-lg border border-line bg-surface/50 text-sm text-ink focus:outline-none focus:border-saffron"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSiPassword((prev) => !prev)}
                    aria-label={showSiPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink cursor-pointer"
                  >
                    {showSiPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={siSubmitting}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-ochre-deep text-white text-sm font-semibold hover:bg-ochre-dark disabled:opacity-60 cursor-pointer"
              >
                <Lock className="size-4 text-gold" />
                {siSubmitting ? 'Verifying Credentials...' : 'Sign In as DPSC Official'}
              </button>

              {siFeedback && (
                <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 space-y-2">
                  <p className="font-semibold">{siFeedback.message}</p>
                  {siFeedback.needsFirebaseSetup && (
                    <div className="pt-2 border-t border-red-200/80 space-y-1 text-[11px] text-red-900/90">
                      <p className="font-semibold">Need first-time DPSC login activation?</p>
                      <p>
                        Ask the District Admin to enable <strong>Email/Password</strong> sign-in and create the official DPSC user inside Firebase Console (setup links are available inside District Admin Console → Co-Admins).
                      </p>
                    </div>
                  )}
                </div>
              )}
            </form>
          </div>

          {/* Card 2: District Admin Login (Google Sign-In + User ID / Password) */}
          <div
            className={`bg-white rounded-xl p-6 sm:p-7 space-y-5 border-2 transition-colors ${
              !highlightSi ? 'border-saffron shadow-sm' : 'border-line'
            }`}
          >
            <div className="flex items-start gap-3.5">
              <div className="size-11 rounded-xl bg-saffron-soft border border-saffron/30 flex items-center justify-center shrink-0">
                <ShieldCheck className="size-5 text-saffron" />
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-saffron">
                  District Sports Organising Committee
                </p>
                <h2 className="font-display text-xl font-extrabold text-ochre-deep">
                  District Admin Login
                </h2>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Sign in with an authorized Google Admin account or your User ID &amp; password (<span className="font-mono">@n24pgsdpsc.in</span> appended automatically).
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={adminSubmitting}
              onClick={() => {
                setAdminFeedback(null);
                clearAuthError();
                setAdminSubmitting(true);
                void signInAsAdminWithGoogle()
                  .then((res) => {
                    if (!res.ok && res.message) {
                      setAdminFeedback({ message: res.message });
                    }
                  })
                  .finally(() => setAdminSubmitting(false));
              }}
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-2.5 rounded-lg bg-white border-2 border-line hover:border-saffron/60 hover:bg-surface/60 text-sm font-bold text-ochre-deep disabled:opacity-60 transition-colors cursor-pointer"
            >
              <svg className="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z" />
                <path fill="#FBBC05" d="M5.28 14.29a7.2 7.2 0 0 1 0-4.58v-3.1H1.28a12 12 0 0 0 0 10.78l4-3.1z" />
                <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z" />
              </svg>
              Continue with Google
            </button>

            <div className="relative flex items-center" role="separator" aria-label="or">
              <div className="flex-1 border-t border-line" />
              <span className="px-3 text-[11px] font-bold uppercase tracking-widest text-ink-muted bg-white">
                OR
              </span>
              <div className="flex-1 border-t border-line" />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setAdminFeedback(null);
                clearAuthError();
                setAdminSubmitting(true);
                void signInAsAdmin(adminUserId, adminPassword)
                  .then((res) => {
                    if (!res.ok) {
                      setAdminFeedback({
                        message: res.message || 'Invalid User ID or password.',
                        needsFirebaseSetup: res.needsFirebaseSetup,
                      });
                    }
                  })
                  .finally(() => setAdminSubmitting(false));
              }}
              className="space-y-4"
            >
              <div>
                <label htmlFor="admin-page-user-id" className="block text-xs font-semibold text-ink mb-1">
                  User ID / Email
                </label>
                <input
                  id="admin-page-user-id"
                  type="text"
                  required
                  autoComplete="username"
                  placeholder="Enter User ID or Email"
                  value={adminUserId}
                  onChange={(e) => setAdminUserId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-line bg-surface/50 text-sm font-mono text-ink focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label htmlFor="admin-page-password" className="block text-xs font-semibold text-ink mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="admin-page-password"
                    type={showAdminPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder="Enter Password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-lg border border-line bg-surface/50 text-sm text-ink focus:outline-none focus:border-saffron"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPassword((prev) => !prev)}
                    aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink cursor-pointer"
                  >
                    {showAdminPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={adminSubmitting}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover disabled:opacity-60 cursor-pointer"
              >
                <LogIn className="size-4" />
                {adminSubmitting ? 'Signing In...' : 'Sign In as District Admin'}
              </button>

              {(adminFeedback?.message || authError) && (
                <div
                  role="alert"
                  className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 space-y-1.5"
                >
                  <p className="font-mono font-semibold break-words">
                    {adminFeedback?.message || authError}
                  </p>
                  {adminFeedback?.needsFirebaseSetup && (
                    <p className="text-[11px] text-red-900/90">
                      Ensure Email/Password authentication is enabled in Firebase Console → Authentication → Sign-in method.
                    </p>
                  )}
                </div>
              )}
            </form>
          </div>
        </div>
      </div>
    );
  }

  if (activeAdminSection === 'menu') {
    const pendingJudgeAlerts = judgeSubmissions.filter((s) => s.status === 'pending');
    const pendingAppointments = adminAppointments.filter((a) => a.status === 'Pending Review').length;
    const openGrievances = adminGrievances.filter(
      (g) => g.status !== 'Resolved' && g.status !== 'Closed'
    ).length;
    const activeNoticesCount = adminDpscNotices.filter((n) => n.isActive).length;
    const activeDignitariesCount = homeDignitaries.filter((d) => d.active).length;

    const portalCards = [
      {
        id: 'notices' as const,
        icon: FileText,
        eyebrow: 'Official Circulars & PDFs',
        title: 'Notice Upload & Circulars',
        desc: 'Publish new notices, circulars, memo numbers, and PDF download links directly to the homepage notice board.',
        meta: `${activeNoticesCount} Active · ${adminDpscNotices.length} Total`,
        badge: '',
      },
      {
        id: 'gallery' as const,
        icon: Images,
        eyebrow: 'Google Drive Photo Links',
        title: 'Photo Gallery Manager',
        desc: 'Add, edit, hide, or delete official photos on the website by pasting any Google Drive share link.',
        meta: `${adminGalleryPhotos.filter((p) => p.isActive).length} Live · ${adminGalleryPhotos.length} Total`,
        badge: '',
      },
      {
        id: 'forms' as const,
        icon: FileSpreadsheet,
        eyebrow: 'Downloads Repository',
        title: 'Official Forms & Proformas',
        desc: 'Add new downloadable forms/PDF links, edit details, or delete proformas shown on the public Downloads section.',
        meta: `${adminOfficialForms.filter((f) => f.isActive !== false).length} Live · ${adminOfficialForms.length} Total`,
        badge: '',
      },
      {
        id: 'appointments' as const,
        icon: Calendar,
        eyebrow: "Hon'ble Chairman Chamber",
        title: 'Chairman Appointments',
        desc: 'Enable or disable public booking, review incoming requests, allot slots, and download slips.',
        meta: `${adminAppointments.length} Total Request(s)`,
        badge:
          portalDetails.chairmanAppointmentEnabled === false
            ? 'Booking Disabled'
            : pendingAppointments > 0
              ? `${pendingAppointments} Pending`
              : '',
      },
      {
        id: 'grievances' as const,
        icon: MessageSquareWarning,
        eyebrow: 'Public Redressal Desk',
        title: 'Online Grievances',
        desc: 'Enable or disable public submissions, take action, and reply to citizen & teacher grievances.',
        meta: `${adminGrievances.length} Total Submission(s)`,
        badge:
          portalDetails.grievanceEnabled === false
            ? 'Grievance Disabled'
            : openGrievances > 0
              ? `${openGrievances} Open`
              : '',
      },
      {
        id: 'dignitaries' as const,
        icon: UserCheck,
        eyebrow: 'Chairman, Secretary & Patrons',
        title: 'Leadership & Dignitaries',
        desc: 'Upload official names, designations, portraits, greetings, and protocol order shown on the public homepage.',
        meta: `${activeDignitariesCount} Live on Homepage`,
        badge: '',
      },
      {
        id: 'details' as const,
        icon: Building2,
        eyebrow: 'Portal Configuration',
        title: 'Office & Website Details',
        desc: 'Edit headquarters address, helpline phone, email, office & visiting hours, district statistics, and RTI officers.',
        meta: 'Live Footer, Stats & RTI',
        badge: '',
      },
    ];

    return (
      <div className="mx-auto max-w-6xl w-full min-w-0 px-4 sm:px-6 py-8 sm:py-12 space-y-8">
        {/* Direct Admin Menu Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-line">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-saffron">
              North 24 Parganas DPSC · {isSiOfficial ? 'DPSC Official Menu' : 'Admin Menu'}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep mt-0.5">
              Administrative Console
            </h1>
            <p className="text-xs sm:text-sm text-ink-muted mt-1">
              Manage official DPSC notices, Chairman appointments, public grievances, leadership details, office information, and Sports 2026.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-red-200 bg-white text-xs font-bold text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
          >
            <LogOut className="size-3.5" />
            Logout
          </button>
        </div>

        {/* Portal Administration Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {portalCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  setActiveAdminSection(card.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="group text-left bg-white border border-line hover:border-saffron rounded-2xl p-6 flex flex-col justify-between gap-5 shadow-xs hover:shadow-md transition-all cursor-pointer"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="size-11 rounded-xl bg-saffron-soft border border-saffron/25 text-saffron flex items-center justify-center shrink-0">
                      <Icon className="size-5" />
                    </div>
                    {card.badge ? (
                      <span className="px-2.5 py-1 rounded-md bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-900 whitespace-nowrap">
                        {card.badge}
                      </span>
                    ) : (
                      <ArrowRight className="size-4 text-ink-muted group-hover:text-saffron group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
                    )}
                  </div>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-saffron">
                      {card.eyebrow}
                    </p>
                    <h2 className="font-display text-lg font-extrabold text-ochre-deep group-hover:text-saffron transition-colors mt-0.5 leading-snug">
                      {card.title}
                    </h2>
                    <p className="text-xs text-ink-muted leading-relaxed mt-1.5">{card.desc}</p>
                  </div>
                </div>
                <div className="pt-3 border-t border-line flex items-center justify-between text-xs">
                  <span className="font-mono text-ink-muted tabular-nums">{card.meta}</span>
                  <span className="font-bold text-saffron">Manage →</span>
                </div>
              </button>
            );
          })}

          {/* Preserved Archive Card: Sports 2026 */}
          <button
            type="button"
            onClick={() => {
              setActiveAdminSection('sports');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="group text-left bg-white border border-line hover:border-saffron rounded-2xl overflow-hidden flex flex-col justify-between shadow-xs hover:shadow-md transition-all cursor-pointer"
          >
            <div className="relative h-28 bg-ochre-dark overflow-hidden">
              <img
                src={dpscSportsArchiveImg}
                alt="42nd Annual Sports 2026 athletics track archive"
                className="w-full h-full object-cover object-center opacity-70"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#180b04]/95 via-[#261207]/55 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 px-5 pb-3.5 text-white">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-gold inline-flex items-center gap-1">
                  <Trophy className="size-3 shrink-0" />
                  42nd Annual Sports · Concluded
                </p>
                <h2 className="font-display text-xl font-extrabold leading-tight">
                  Sports 2026
                </h2>
              </div>
            </div>
            <div className="p-5 space-y-3 flex-1 flex flex-col justify-between">
              <p className="text-xs text-ink-muted leading-relaxed">
                All sports modules, judges, live results, PDF sheets &amp; certificates — preserved for archive and 2027 reuse.
              </p>
              <div className="pt-3 border-t border-line flex items-center justify-between text-xs">
                <span className="font-mono text-ink-muted tabular-nums">
                  {loadingDb ? '—' : `${students.length} Participants · ${allResults.length} Results`}
                </span>
                {pendingJudgeAlerts.length > 0 ? (
                  <span className="font-bold text-amber-800">{pendingJudgeAlerts.length} Alert</span>
                ) : (
                  <span className="font-bold text-saffron">Open →</span>
                )}
              </div>
            </div>
          </button>

          {/* Live Appointment Counseling 2026 */}
          <a
            href="/#counseling"
            className="group text-left bg-slate-950 text-white border border-orange-500/70 hover:border-amber-400 rounded-2xl p-6 flex flex-col justify-between gap-5 shadow-xs hover:shadow-md transition-all"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="size-11 rounded-xl bg-orange-600 text-white flex items-center justify-center shrink-0">
                  <Calendar className="size-5" />
                </div>
                <ArrowRight className="size-4 text-amber-300 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  Memo No. 8001/Apptt. · 28.12.2026
                </p>
                <h2 className="font-display text-lg font-extrabold text-white group-hover:text-amber-300 transition-colors mt-0.5 leading-snug">
                  Live Counseling 2026
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed mt-1.5">
                  Special Education Teacher counseling scoreboard, auto-blocking 125-school vacancy board, CSV export, and synced Big TV Display.
                </p>
              </div>
            </div>
            <div className="pt-3 border-t border-white/15 flex items-center justify-between text-xs">
              <span className="font-mono text-amber-200 tabular-nums">29 Candidates · 125 Schools</span>
              <span className="font-bold text-amber-400">Launch →</span>
            </div>
          </a>

          {/* Willing Surplus Teacher Transfer Module */}
          <a
            href="/#/admin/transfer"
            className="group text-left bg-gradient-to-br from-amber-50 via-white to-orange-50 border border-amber-400 hover:border-[#B45309] rounded-2xl p-6 flex flex-col justify-between gap-5 shadow-xs hover:shadow-md transition-all"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="size-11 rounded-xl bg-[#D97706] text-white flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="size-5" />
                </div>
                <ArrowRight className="size-4 text-[#B45309] group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#B45309]">
                  Transfer Portal · Spark-Plan Mode
                </p>
                <h2 className="font-display text-lg font-extrabold text-ochre-deep group-hover:text-[#B45309] transition-colors mt-0.5 leading-snug">
                  Surplus Teacher Transfer
                </h2>
                <p className="text-xs text-ink-muted leading-relaxed mt-1.5">
                  Configure deadlines &amp; custom fields, upload Excel master lists, export applications, and run seniority auto-allotment.
                </p>
              </div>
            </div>
            <div className="pt-3 border-t border-amber-200 flex items-center justify-between text-xs">
              <span className="font-mono text-[#92400E]">Portal: /#/transfer</span>
              <span className="font-bold text-[#B45309]">Open Module →</span>
            </div>
          </a>
        </div>
      </div>
    );
  }

  if (activeAdminSection !== 'sports') {
    const sectionMeta: Record<
      'notices' | 'gallery' | 'forms' | 'appointments' | 'grievances' | 'dignitaries' | 'details',
      { title: string; subtitle: string; breadcrumb: string }
    > = {
      notices: {
        breadcrumb: 'Notice Upload & Circulars',
        title: 'Notice Upload & Official Circulars',
        subtitle: 'Publish official notices, memo numbers, and PDF download links directly to the public homepage.',
      },
      gallery: {
        breadcrumb: 'Photo Gallery Manager',
        title: 'Official Photo Gallery (Google Drive Links)',
        subtitle: 'Upload, edit, hide, or delete website gallery photos using any Google Drive share link.',
      },
      forms: {
        breadcrumb: 'Official Forms & Proformas',
        title: 'Official Forms & Proformas Manager',
        subtitle: 'Add new downloadable forms/PDF links, edit entries, or delete proformas from the public Downloads section.',
      },
      appointments: {
        breadcrumb: 'Chairman Appointments',
        title: 'Chairman Appointment Desk',
        subtitle: 'Enable/disable public booking, review, schedule, add chamber remarks, and manage appointment requests.',
      },
      grievances: {
        breadcrumb: 'Online Grievances',
        title: 'Online Grievance Redressal Desk',
        subtitle: 'Track, verify, and resolve citizen & educator grievances with live status syncing.',
      },
      dignitaries: {
        breadcrumb: 'Leadership & Dignitaries',
        title: 'Council Leadership & Dignitaries',
        subtitle: 'Manage Chairman, Secretary, and patron names, portraits, designations, and messages.',
      },
      details: {
        breadcrumb: 'Office & Website Details',
        title: 'Website & Office Details',
        subtitle: 'Update headquarters address, helpline phone, email, visiting hours, district statistics, and RTI officers.',
      },
    };
    const meta = sectionMeta[activeAdminSection];

    return (
      <div className="mx-auto max-w-6xl w-full min-w-0 px-3 sm:px-6 py-6 sm:py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-line">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setActiveAdminSection('menu')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-saffron hover:text-saffron-hover transition-colors cursor-pointer"
            >
              <ArrowLeft className="size-3.5 shrink-0" />
              Back to Admin Menu
            </button>
            <p className="text-xs font-semibold text-ink-muted">
              Admin Menu / <span className="text-saffron">{meta.breadcrumb}</span>
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep">
              {meta.title}
            </h1>
            <p className="text-xs text-ink-muted">{meta.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-red-200 bg-white text-xs font-bold text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
          >
            <LogOut className="size-3.5" />
            Logout
          </button>
        </div>

        {toast && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-950 flex items-center justify-between gap-3">
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-emerald-800 hover:underline font-bold cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeAdminSection === 'notices' && (
          <DpscNoticesManager
            notices={adminDpscNotices}
            actorLabel={adminActorLabel}
            onShowToast={(msg) => showToast(msg)}
            onLogAction={(actionType, title, details) => logAdminAction(actionType, title, details)}
          />
        )}

        {activeAdminSection === 'gallery' && (
          <PhotoGalleryManager
            photos={adminGalleryPhotos}
            actorLabel={adminActorLabel}
            onShowToast={(msg) => showToast(msg)}
            onLogAction={(actionType, title, details) => logAdminAction(actionType, title, details)}
          />
        )}

        {activeAdminSection === 'forms' && (
          <OfficialFormsManager
            forms={adminOfficialForms}
            actorLabel={adminActorLabel}
            onShowToast={(msg) => showToast(msg)}
            onLogAction={(actionType, title, details) => logAdminAction(actionType, title, details)}
          />
        )}

        {activeAdminSection === 'appointments' && (
          <ChairmanAppointmentsManager
            appointments={adminAppointments}
            portalDetails={portalDetails}
            actorUid={user?.uid || adminActorLabel}
            onShowToast={(msg) => showToast(msg)}
            onLogAction={(actionType, title, details) => logAdminAction(actionType, title, details)}
          />
        )}

        {activeAdminSection === 'grievances' && (
          <GrievancesManager
            grievances={adminGrievances}
            portalDetails={portalDetails}
            actorUid={user?.uid || adminActorLabel}
            onShowToast={(msg) => showToast(msg)}
            onLogAction={(actionType, title, details) => logAdminAction(actionType, title, details)}
          />
        )}

        {activeAdminSection === 'dignitaries' && (
          <HomeDignitariesManager dignitaries={homeDignitaries} />
        )}

        {activeAdminSection === 'details' && (
          <PortalDetailsManager
            portalDetails={portalDetails}
            actorUid={user?.uid || adminActorLabel}
            onShowToast={(msg) => showToast(msg)}
            onLogAction={(actionType, title, details) => logAdminAction(actionType, title, details)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl w-full min-w-0 px-3 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Top Admin Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-line min-w-0">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => setActiveAdminSection('menu')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-saffron hover:text-saffron-hover transition-colors cursor-pointer"
          >
            <ArrowLeft className="size-3.5 shrink-0" />
            Back to Admin Menu
          </button>
          <p className="text-xs font-semibold text-ink-muted">
            Admin Menu / <span className="text-saffron">Sports 2026</span> · Preserved for 2027 reuse
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep">
            {isSiOfficial ? 'Sports 2026 — DPSC Official Console' : 'Sports 2026 — Management Workspace'}
          </h1>
          {isSiOfficial && (
            <p className="text-xs text-ink-muted">
              North 24 Parganas District Primary School Council · 42nd Annual Sports 2026
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {judgeSubmissions.some((s) => s.status === 'pending') && (
            <button
              type="button"
              onClick={() => {
                const firstPending = judgeSubmissions.find((s) => s.status === 'pending');
                if (firstPending) setReviewModalSubmissionId(firstPending.id);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500 text-amber-950 text-xs font-extrabold hover:bg-amber-400 shadow-sm animate-pulse whitespace-nowrap cursor-pointer"
              title="Open pending judge result submissions for instant approval, edit, revision, or delete"
            >
              <BellRing className="size-3.5" />
              {judgeSubmissions.filter((s) => s.status === 'pending').length} Judge Result Alert
            </button>
          )}
          <button
            type="button"
            onClick={() => setSchoolModal({ mode: 'create' })}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-saffron text-white text-xs font-semibold hover:bg-saffron-hover whitespace-nowrap cursor-pointer"
          >
            <Plus className="size-3.5" />
            Add Batch
          </button>
          <button
            type="button"
            disabled={registrations.length === 0}
            onClick={() => setStudentModal({ mode: 'create' })}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="size-3.5" />
            Add Student
          </button>
          <button
            type="button"
            onClick={() =>
              downloadCsv(
                'North-24-Parganas-42nd-Sports-2026-Batches.csv',
                ['Ref Code', 'Sub-Division', 'Team / Unit', 'UDISE', 'Co-Ordinator / TIC', 'Phone', 'Sub-Div Co-Ordinator', 'Students', 'Status'],
                registrations.map((r) => [
                  r.refCode,
                  r.panchayatName,
                  r.schoolName,
                  r.udiseCode,
                  r.headTeacherName,
                  r.headTeacherPhone,
                  r.coordinatorName,
                  r.studentCount,
                  statusLabel(r.status),
                ])
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink hover:bg-surface whitespace-nowrap cursor-pointer"
          >
            <Download className="size-3.5" />
            Download CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setIdCardStudioMode('students');
              setActiveTab('id_cards');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-saffron/40 bg-saffron-soft text-xs font-bold text-ochre-deep hover:bg-saffron/20 whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="size-3.5 text-saffron" />
            ID Cards (8.56×5.4cm)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pdfs')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-surface text-xs font-semibold text-ochre-deep hover:bg-surface-strong whitespace-nowrap cursor-pointer"
          >
            <FileText className="size-3.5" />
            PDF Sheets
          </button>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 bg-white text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap cursor-pointer"
          >
            <LogOut className="size-3.5" />
            Logout
          </button>
        </div>
      </div>

      {/* Toast Banner */}
      {toast && (
        <div className="p-3.5 rounded-lg bg-saffron-soft border border-saffron/40 flex flex-wrap items-center justify-between gap-3 text-xs font-semibold text-ochre-deep">
          <span>{toast.text}</span>
          <div className="flex items-center gap-2">
            {toast.mailtoHref && (
              <a
                href={toast.mailtoHref}
                className="inline-flex items-center gap-1 px-3 py-1 rounded bg-saffron text-white hover:bg-saffron-hover"
              >
                <Mail className="size-3.5" />
                Open Email Draft
              </a>
            )}
            <button type="button" onClick={() => setToast(null)} className="underline cursor-pointer">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Summary Stats Widget: Total Participants & Count Per Sub-Division */}
      <section
        aria-label="Registered Participants Summary by Sub-Division"
        className="bg-white border border-line rounded-xl overflow-hidden"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <button
            type="button"
            onClick={() => {
              setStuGpFilter('ALL');
              setActiveTab('students');
            }}
            className="lg:col-span-3 bg-ochre-deep text-white p-5 text-left flex flex-col justify-between gap-2 hover:bg-ochre-dark transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gold">
                Total Registered
              </span>
              <Users className="size-4 text-gold shrink-0" />
            </div>
            <div>
              <p className="font-mono text-3xl sm:text-4xl font-extrabold text-gold tabular-nums leading-none">
                {loadingDb ? '—' : students.length}
              </p>
              <p className="text-xs text-white/85 mt-1.5 font-medium">
                Registered Participants
              </p>
            </div>
            <p className="text-[11px] text-white/75 font-mono tabular-nums pt-2 border-t border-white/15">
              Boys: {students.filter((s) => s.gender === 'Boys').length} · Girls:{' '}
              {students.filter((s) => s.gender === 'Girls').length}
            </p>
          </button>

          <div className="lg:col-span-9 p-4 sm:p-5 bg-surface/60 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <p className="text-xs font-bold uppercase tracking-wide text-ochre-deep">
                Participants per Sub-Division ({portalConfig.panchayats.length} Official Sub-Divisions)
              </p>
              <span className="text-[11px] text-ink-muted">
                Click any Sub-Division to filter roster
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {participantsPerPanchayat.map((gp) => {
                const isSelected = activeTab === 'students' && stuGpFilter === gp.id;
                return (
                  <button
                    key={gp.id}
                    type="button"
                    onClick={() => {
                      setStuGpFilter(gp.id);
                      setActiveTab('students');
                    }}
                    className={`p-3 rounded-lg border text-left transition-colors cursor-pointer flex flex-col justify-between gap-1.5 ${
                      isSelected
                        ? 'bg-saffron-soft border-saffron'
                        : 'bg-white border-line hover:border-saffron/60 hover:bg-saffron-soft/40'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-bold text-ink truncate" title={gp.name}>
                        {gp.name}
                      </p>
                      <p className="text-[11px] text-ink-muted truncate" title={gp.nameBn}>
                        {gp.nameBn}
                      </p>
                    </div>
                    <div className="pt-1 border-t border-line/70 flex items-baseline justify-between gap-1">
                      <span className="font-mono text-xl font-extrabold text-saffron tabular-nums leading-none">
                        {loadingDb ? '—' : gp.total}
                      </span>
                      <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                        B:{gp.boys}/G:{gp.girls}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Admin Tab Bar — Horizontal swipeable row on mobile, clean wrapped grid on desktop */}
      <div className="flex sm:flex-wrap items-center gap-1.5 p-1.5 bg-surface border border-line rounded-xl overflow-x-auto max-w-full">
        {(
          [
            { id: 'overview', label: 'Overview' },
            {
              id: 'universal_reg',
              label: `Register Everyone (${students.length} Stu · ${attendantRegistrations.length} All)`,
            },
            {
              id: 'reporting_day',
              label: `23 Dec Reporting (${studentCheckins.filter((c) => c.registered).length}R · ${studentCheckins.filter((c) => c.verificationStatus === 'verified').length}V)`,
            },
            {
              id: 'arrangements',
              label: `Rooms & Food (${roomAllocations.length}R · ${foodCouponAllocations.length}F)`,
            },
            {
              id: 'subdivision_logins',
              label: `Subdivision Logins (${Object.values(subdivisionAccounts).filter((a) => Boolean(a?.uid)).length}/4)`,
            },
            { id: 'coordinators', label: '4 Sub-Div Host Circles' },
            { id: 'officials', label: `Officials (${districtOfficials.length})` },
            { id: 'id_cards', label: 'ID Cards' },
            { id: 'submissions', label: `Batches (${registrations.length})` },
            { id: 'students', label: `Participants (${students.length})` },
            {
              id: 'audit',
              label:
                ruleAudit.stats.violatingStudentsCount > 0
                  ? `Rule & DOB Audit (${ruleAudit.stats.violatingStudentsCount})`
                  : 'Rule & DOB Audit (0 ✓)',
            },
            { id: 'clashes', label: 'Track vs Jump Clash' },
            ...(isAdmin ? [{ id: 'activity' as AdminTab, label: `Activity Logs (${activityLogs.length})` }] : []),
            { id: 'notices', label: `Live Notices (${adminLiveNotices.filter((n) => n.active).length})` },
            { id: 'pdfs', label: 'PDFs & Certificates' },
            {
              id: 'judges',
              label:
                judgeSubmissions.filter((s) => s.status === 'pending').length > 0
                  ? `Judges (${judgeSubmissions.filter((s) => s.status === 'pending').length} Pending)`
                  : `Judges (${judgeAccounts.filter((j) => j.active).length})`,
            },
            { id: 'results', label: `Results (${allResults.length})` },
            { id: 'committee', label: `Committee (${portalConfig.committeeMembers.length})` },
            { id: 'staff', label: isSiOfficial ? 'Ground Monitor' : 'Staff & Cert Desk' },
            {
              id: 'app_download',
              label: `App Download (${portalConfig.appDownloadVersion || 'v1.0'})`,
            },
            { id: 'settings', label: 'Events & Settings' },
            ...(isAdmin ? [{ id: 'admins' as AdminTab, label: 'Co-Admins' }] : []),
          ] as Array<{ id: AdminTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === tab.id
                ? 'bg-ochre-deep text-white'
                : tab.id === 'audit' && ruleAudit.stats.violatingStudentsCount > 0
                  ? 'bg-red-50 text-red-800 border border-red-200 hover:bg-red-100'
                  : tab.id === 'judges' && judgeSubmissions.filter((s) => s.status === 'pending').length > 0
                    ? 'bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100'
                    : tab.id === 'universal_reg'
                      ? 'bg-saffron text-white hover:bg-saffron-hover'
                      : tab.id === 'app_download'
                        ? 'bg-emerald-50 text-emerald-900 border border-emerald-300 hover:bg-emerald-100'
                        : tab.id === 'id_cards' || tab.id === 'arrangements' || tab.id === 'reporting_day'
                          ? 'bg-saffron-soft text-ochre-deep border border-saffron/40 hover:bg-saffron/20'
                          : 'text-ink-muted hover:text-ink hover:bg-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loadingDb ? (
        <div className="py-16 text-center text-sm text-ink-muted">Loading tournament database...</div>
      ) : (
        <>
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Pending Judge Result Submissions Banner */}
              {judgeSubmissions.filter((s) => s.status === 'pending').length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-amber-950">
                    <Clock className="size-5 text-amber-700 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="text-sm font-bold text-amber-950">
                        {judgeSubmissions.filter((s) => s.status === 'pending').length} Judge Result Submission(s) Awaiting Your Approval
                      </p>
                      <p className="text-xs text-amber-900/90">
                        Provisional results submitted via the Judges Result Entry sublink are queued for verification before publishing live.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const firstPending = judgeSubmissions.find((s) => s.status === 'pending');
                        if (firstPending) setReviewModalSubmissionId(firstPending.id);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark whitespace-nowrap cursor-pointer"
                    >
                      <BellRing className="size-3.5 text-gold" />
                      Open Action Popup
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('judges')}
                      className="px-4 py-2 rounded-lg bg-amber-700 text-white text-xs font-bold hover:bg-amber-800 whitespace-nowrap cursor-pointer"
                    >
                      Judges Tab →
                    </button>
                  </div>
                </div>
              )}

              {/* Live Rule & DOB Audit Alert Strip */}
              {ruleAudit.stats.violatingStudentsCount > 0 ? (
                <div className="rounded-xl border border-red-300 bg-red-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-red-950">
                    <AlertTriangle className="size-5 text-red-700 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="text-sm font-bold text-red-900">
                        Rule &amp; DOB Violation Alert: {ruleAudit.stats.violatingStudentsCount} participant
                        {ruleAudit.stats.violatingStudentsCount === 1 ? '' : 's'} across{' '}
                        {ruleAudit.stats.violatingSchoolsCount} batch
                        {ruleAudit.stats.violatingSchoolsCount === 1 ? '' : 'es'}
                      </p>
                      <p className="text-xs text-red-900/90">
                        Event Rule Violations: <strong>{ruleAudit.stats.eventViolationStudentsCount}</strong> · DOB
                        Rule Violations: <strong>{ruleAudit.stats.dobViolationStudentsCount}</strong> (Boys:{' '}
                        {ruleAudit.stats.boysViolationsCount}, Girls: {ruleAudit.stats.girlsViolationsCount})
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('audit')}
                    className="px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-bold hover:bg-red-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Inspect &amp; Fix Violations →
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-950">
                  <div className="flex items-center gap-2 font-semibold">
                    <CheckCircle2 className="size-4 text-emerald-700 shrink-0" />
                    <span>
                      Rule &amp; DOB Audit Clean: All {ruleAudit.stats.totalStudents} participants across{' '}
                      {ruleAudit.stats.totalSchools} batches comply with Group A/B/C event &amp; DOB rules.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('audit')}
                    className="font-bold text-emerald-800 hover:underline cursor-pointer"
                  >
                    Open Audit Report →
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-line rounded-xl p-5">
                  <p className="text-xs text-ink-muted">Sub-Divisions Reporting</p>
                  <p className="font-mono text-2xl font-bold text-ochre-deep mt-1 tabular-nums">
                    {reportingPanchayatCount} / {portalConfig.panchayats.length}
                  </p>
                  <p className="text-xs text-ink-muted mt-1">North 24 Parganas Sub-Divisions</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('officials')}
                  className="text-left bg-white border border-line hover:border-saffron/60 rounded-xl p-5 transition-colors cursor-pointer"
                >
                  <p className="text-xs text-ink-muted">District Officials Registered</p>
                  <p className="font-mono text-2xl font-bold text-ochre-deep mt-1 tabular-nums">
                    {districtOfficials.length}
                  </p>
                  <p className="text-xs text-saffron font-semibold mt-1">Manage Officials &amp; Posts →</p>
                </button>
                <div className="bg-white border border-line rounded-xl p-5">
                  <p className="text-xs text-ink-muted">Total Qualifiers</p>
                  <p className="font-mono text-2xl font-bold text-saffron mt-1 tabular-nums">
                    {students.length}
                  </p>
                  <p className="text-xs text-ink-muted mt-1">
                    A: {students.filter((s) => s.groupCode === 'A').length} · B:{' '}
                    {students.filter((s) => s.groupCode === 'B').length} · C:{' '}
                    {students.filter((s) => s.groupCode === 'C').length}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('audit')}
                  className={`text-left border rounded-xl p-5 transition-colors cursor-pointer ${
                    ruleAudit.stats.violatingStudentsCount > 0
                      ? 'bg-red-50/70 border-red-300 hover:bg-red-50'
                      : 'bg-white border-line hover:bg-surface'
                  }`}
                >
                  <p className="text-xs text-ink-muted">Rule &amp; DOB Violations</p>
                  <p
                    className={`font-mono text-2xl font-bold mt-1 tabular-nums ${
                      ruleAudit.stats.violatingStudentsCount > 0 ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {ruleAudit.stats.violatingStudentsCount}
                  </p>
                  <p className="text-xs text-ink-muted mt-1">
                    {ruleAudit.stats.violatingSchoolsCount} batch(es) · {flaggedCount} state cap flag(s)
                  </p>
                </button>
              </div>

              <AdminAnalytics portalConfig={portalConfig} registrations={registrations} students={students} />

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8 bg-white border border-line rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-bold text-lg text-ochre-deep">Latest Sub-Division Submissions</h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('submissions')}
                      className="text-xs font-semibold text-saffron hover:underline cursor-pointer"
                    >
                      Open full queue →
                    </button>
                  </div>
                  {registrations.length === 0 ? (
                    <p className="text-sm text-ink-muted py-4">
                      No Sub-Division entries submitted yet. First assign the 4 Sub-Division Host Circle Co-Ordinators in the <strong>4 Sub-Div Host Circles</strong> tab so they can enter 1st &amp; 2nd qualifiers.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-surface border-b border-line text-ochre-deep">
                            <th className="py-2.5 px-3">Ref Code</th>
                            <th className="py-2.5 px-3">Sub-Division &amp; Batch</th>
                            <th className="py-2.5 px-3 text-right">Students</th>
                            <th className="py-2.5 px-3">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {registrations.slice(0, 8).map((r) => (
                            <tr key={r.id}>
                              <td className="py-2.5 px-3 font-mono font-bold text-saffron">{r.refCode}</td>
                              <td className="py-2.5 px-3">
                                <span className="font-semibold text-ink">{r.schoolName}</span>
                                <span className="block text-ink-muted">{r.panchayatName}</span>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.studentCount}</td>
                              <td className="py-2.5 px-3 font-semibold text-ochre-deep">{statusLabel(r.status)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-4 bg-white border border-line rounded-xl p-5 space-y-3">
                  <h3 className="font-display font-bold text-lg text-ochre-deep">Quick Organiser Tools</h3>
                  <div className="space-y-2 text-sm">
                    <button
                      type="button"
                      onClick={() => setActiveTab('arrangements')}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg bg-ochre-deep text-white font-semibold hover:bg-saffron transition-colors cursor-pointer"
                    >
                      Pre-Sports: Room &amp; Food Coupon Allocation →
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('notices')}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg bg-saffron-soft border border-saffron/30 text-ochre-deep font-semibold hover:bg-ochre-light cursor-pointer"
                    >
                      Post Live Scrolling Notice (Front Page) →
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleAutoAssignChestNumbers()}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg border border-line bg-surface text-ink font-semibold hover:bg-surface-strong cursor-pointer"
                    >
                      Auto-Assign All Chest Numbers →
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('pdfs')}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg border border-line bg-white text-ink font-medium hover:bg-surface cursor-pointer"
                    >
                      1-Click All Events PDF &amp; QR Coupons →
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('results')}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg border border-line bg-white text-ink font-medium hover:bg-surface cursor-pointer"
                    >
                      Declare Results (Feeds Certificate Desk) →
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('staff')}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg border border-line bg-white text-ink font-medium hover:bg-surface cursor-pointer"
                    >
                      {isSiOfficial ? 'Open Ground Monitor & Field Roster →' : 'Assign Certificate Writing Desk & Staff →'}
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('activity')}
                        className="w-full text-left px-3.5 py-2.5 rounded-lg border border-line bg-white text-ochre-deep font-semibold hover:bg-surface cursor-pointer"
                      >
                        View Activity Logs ({activityLogs.length} entries) →
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('officials')}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg border border-emerald-600/40 bg-emerald-50/70 text-emerald-900 font-semibold hover:bg-emerald-100/70 cursor-pointer"
                    >
                      Add Officials (Chairman, Secretary, S.I, A.I, DPSC Staff) →
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIdCardStudioMode('students');
                        setActiveTab('id_cards');
                      }}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg border border-saffron/40 bg-saffron-soft/60 text-ochre-deep font-semibold hover:bg-saffron-soft cursor-pointer"
                    >
                      Generate Student &amp; Official ID Cards (8.56 × 5.4 cm) →
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('reporting_day')}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg border border-emerald-600/40 bg-emerald-50 text-emerald-950 font-bold hover:bg-emerald-100 cursor-pointer"
                    >
                      23/12/2026 Reporting, Verifier Logins &amp; Activity Reports →
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('clashes')}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg border border-line bg-white text-ochre-deep font-semibold hover:bg-surface cursor-pointer"
                    >
                      Check Running vs Long/High Jump Clashes →
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: UNIVERSAL ADMIN REGISTRATION (ALL ROLES) */}
          {activeTab === 'universal_reg' && (
            <AdminUniversalRegistrationPanel
              portalConfig={portalConfig}
              registrations={registrations}
              students={students}
              attendants={attendantRegistrations}
              roomAllocations={roomAllocations}
              adminUid={user?.uid || 'admin'}
              adminName={user?.displayName || (isAdmin ? 'District Admin' : 'DPSC Official')}
              adminEmail={user?.email || 'admin@n24pgsdpsc.in'}
              onShowToast={(msg) => showToast(msg)}
              onJumpToStudentsTab={() => setActiveTab('students')}
            />
          )}

          {/* TAB: 23/12/2026 REPORTING DAY & DOCUMENT VERIFICATION */}
          {activeTab === 'reporting_day' && (
            <ReportingDayManagerPanel
              adminUid={user?.uid || 'admin'}
              adminName={user?.displayName || (isAdmin ? 'District Admin' : 'DPSC Official')}
              portalConfig={portalConfig}
              students={students}
              checkins={studentCheckins}
              attendants={attendantRegistrations}
              reportingAccounts={reportingAccounts}
              roomAllocations={roomAllocations}
              onShowToast={(_type, msg) => showToast(msg)}
            />
          )}

          {/* TAB: PRE-SPORTS ARRANGEMENTS (ROOM & FOOD COUPON ALLOCATION) */}
          {activeTab === 'arrangements' && (
            <PreSportsArrangementsPanel
              portalConfig={portalConfig}
              students={students}
              officials={districtOfficials}
              judges={judgeAccounts}
              roomAllocations={roomAllocations}
              foodCouponAllocations={foodCouponAllocations}
            />
          )}

          {/* TAB: DISTRICT OFFICIALS DIRECTORY */}
          {activeTab === 'officials' && (
            <OfficialsManager
              officials={districtOfficials}
              onOpenIdCards={() => {
                setIdCardStudioMode('officials');
                setActiveTab('id_cards');
              }}
            />
          )}

          {/* TAB: 8.56 x 5.4 cm IDENTITY CARD STUDIO */}
          {activeTab === 'id_cards' && (
            <IdentityCardStudio
              initialMode={idCardStudioMode}
              students={students}
              officials={districtOfficials}
              portalConfig={portalConfig}
              onGoToOfficials={() => setActiveTab('officials')}
            />
          )}

          {/* TAB 1Z: RULE & DOB VIOLATION AUDIT */}
          {activeTab === 'audit' && (
            <RuleViolationAuditPanel
              report={ruleAudit}
              portalConfig={portalConfig}
              isAdmin={isAdmin}
              actionBusy={actionBusy}
              onEditStudent={(stu) => setStudentModal({ mode: 'edit', stu })}
              onApproveExtraordinary={handleApproveExtraordinaryStudent}
            />
          )}

          {/* TAB 1Y: TRACK VS LONG/HIGH JUMP CANDIDATE CLASH CHECKER */}
          {activeTab === 'clashes' && (
            <EventClashCheckerPanel
              portalConfig={portalConfig}
              registrations={registrations}
              students={students}
              onShowToast={(msg) => showToast(msg)}
            />
          )}

          {/* TAB 1A: ACTIVITY LOGS (Admin-Only) */}
          {activeTab === 'activity' && isAdmin && (
            <ActivityLogsPanel
              logs={activityLogs}
              loading={activityLogsLoading}
              isAdmin={isAdmin}
              revertingLogId={revertingLogId}
              onRevertLog={handleRevertActivityLog}
              onRecoverDeletedRef={handleRecoverDeletedRef}
            />
          )}

          {/* TAB: OFFICIAL DPSC NOTICES & GENERAL INFO */}
          {activeTab === 'dpsc_notices' && (
            <DpscNoticesManager
              notices={adminDpscNotices}
              actorLabel={adminActorLabel}
              onShowToast={(msg) => showToast(msg)}
              onLogAction={(actionType, title, details) => logAdminAction(actionType, title, details)}
            />
          )}

          {/* TAB 1B: LIVE SCROLLING NOTICES */}
          {activeTab === 'notices' && (
            <div className="space-y-6">
              <form onSubmit={(e) => void handleAddLiveNotice(e)} className="bg-white border border-line rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2 text-ochre-deep">
                  <Megaphone className="size-5 text-saffron" />
                  <div>
                    <h2 className="font-display text-xl font-bold">Add Live Scrolling Notice (Front Page Marquee)</h2>
                    <p className="text-xs text-ink-muted">
                      Active notices scroll continuously from right to left across the top of the public front page.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                  <input
                    type="text"
                    required
                    maxLength={300}
                    placeholder="Type live notice (e.g. Group B 100m Boys Final reporting at Call Room in 10 mins)..."
                    value={newNoticeText}
                    onChange={(e) => setNewNoticeText(e.target.value)}
                    className="lg:col-span-8 px-3.5 py-2.5 rounded-lg border border-line text-sm focus:outline-none focus:border-saffron"
                  />
                  <select
                    value={newNoticePriority}
                    onChange={(e) => setNewNoticePriority(e.target.value as 'normal' | 'urgent')}
                    className="lg:col-span-2 px-3 py-2.5 rounded-lg border border-line bg-white text-sm font-medium"
                  >
                    <option value="normal">Normal Notice</option>
                    <option value="urgent">Urgent (Highlighted)</option>
                  </select>
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="lg:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-saffron text-white text-sm font-bold hover:bg-saffron-hover disabled:opacity-50 cursor-pointer"
                  >
                    <Plus className="size-4" />
                    Publish Live
                  </button>
                </div>
              </form>

              <div className="bg-white border border-line rounded-xl overflow-hidden">
                <div className="p-4 border-b border-line flex items-center justify-between">
                  <h3 className="font-display font-bold text-base text-ochre-deep">
                    All Live Notices ({adminLiveNotices.length})
                  </h3>
                  <span className="text-xs font-semibold text-saffron">
                    {adminLiveNotices.filter((n) => n.active).length} Active on Front Page
                  </span>
                </div>

                {adminLiveNotices.length === 0 ? (
                  <p className="p-6 text-sm text-ink-muted">
                    No live notices added yet. When you publish one above, the scrolling ticker automatically appears on the front page.
                  </p>
                ) : (
                  <div className="divide-y divide-line">
                    {adminLiveNotices.map((notice) => (
                      <div key={notice.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-xs">
                            <span
                              className={`px-2 py-0.5 rounded font-bold uppercase ${
                                notice.priority === 'urgent'
                                  ? 'bg-saffron text-white'
                                  : 'bg-surface text-ochre-deep border border-line'
                              }`}
                            >
                              {notice.priority}
                            </span>
                            <span
                              className={`font-semibold ${
                                notice.active ? 'text-emerald-700' : 'text-ink-muted'
                              }`}
                            >
                              {notice.active ? '● Showing Live on Front Page' : '○ Hidden'}
                            </span>
                          </div>
                          <p className="text-sm font-medium text-ink">{notice.text}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleToggleLiveNotice(notice)}
                            className="px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-semibold text-ochre-deep hover:bg-surface-strong cursor-pointer"
                          >
                            {notice.active ? 'Hide' : 'Show Live'}
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={async () => {
                              try {
                                await deleteDoc(doc(db, 'liveNotices', notice.id));
                                logAdminAction('delete', 'Deleted Live Notice', notice.text, {
                                  undoSnapshot: {
                                    kind: 'notice_delete',
                                    noticeId: notice.id,
                                    deleted: stripNoticeForUndo(notice),
                                  },
                                });
                                showToast('Deleted live notice.');
                              } catch (err) {
                                handleFirestoreError(err, OperationType.DELETE, `liveNotices/${notice.id}`);
                              }
                            }}
                            className="p-1.5 text-red-700 hover:text-red-900 cursor-pointer"
                            aria-label="Delete live notice"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: SUBDIVISION LOGINS & 64-SLOT LOCK CONTROL */}
          {activeTab === 'subdivision_logins' && user && (
            <SubdivisionLoginsPanel
              portalConfig={portalConfig}
              subdivisionAccounts={subdivisionAccounts}
              panchayatLocks={panchayatLocks}
              draftStudents={draftStudents}
              submittedStudents={students}
              registrations={registrations}
              adminUid={user.uid}
              adminActorLabel={adminActorLabel}
              onShowToast={(msg) => showToast(msg)}
              onLogAction={(actionType, title, details, extra) =>
                logAdminAction(actionType, title, details, extra)
              }
            />
          )}

          {/* TAB 2: 7 PANCHAYAT COORDINATORS */}
          {activeTab === 'coordinators' && (
            <CoordinatorsManager
              adminUid={user.uid}
              portalConfig={portalConfig}
              registrations={registrations}
              students={students}
              onShowToast={(msg) => showToast(msg)}
            />
          )}

          {/* TAB 3: SUB-DIVISION BATCHES / SUBMISSIONS */}
          {activeTab === 'submissions' && (
            <div className="space-y-4">
              {/* Sub-Division Submission Lock & Reopen Control Bar */}
              <div className="bg-white border border-line rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-ochre-deep flex items-center gap-1.5">
                      <Lock className="size-3.5 text-saffron" />
                      Sub-Division Submission Access Control
                    </p>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Control open/closed submission state for each of the 5 North 24 Parganas Sub-Divisions.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {portalConfig.panchayats.map((gp) => {
                    const gpLock = panchayatLocks[gp.id];
                    const isClosed = Boolean(gpLock?.closed);
                    const busy = togglingLockGpId === gp.id;
                    return (
                      <div
                        key={gp.id}
                        className={`rounded-lg border px-3 py-2.5 flex items-center justify-between gap-2 ${
                          isClosed ? 'bg-red-50/70 border-red-200' : 'bg-emerald-50/50 border-emerald-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-ochre-deep truncate">{gp.name}</p>
                          <p className={`text-[11px] font-semibold flex items-center gap-1 ${isClosed ? 'text-red-700' : 'text-emerald-700'}`}>
                            {isClosed ? <Lock className="size-3 shrink-0" /> : <Unlock className="size-3 shrink-0" />}
                            <span>{isClosed ? 'Closed' : 'Open'}</span>
                            {isClosed && gpLock?.lastRefCode ? (
                              <span className="font-mono text-[10px] text-ink-muted truncate">· {gpLock.lastRefCode}</span>
                            ) : null}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setTogglingLockGpId(gp.id);
                            try {
                              const actor = resolveActivityActor({ user, isSiOfficial, isAdmin });
                              const actorLabel = (actor?.actorName || 'Circle Admin').slice(0, 120);
                              const nextClosed = !isClosed;
                              await setDoc(doc(db, 'panchayatLocks', gp.id), {
                                panchayatId: gp.id,
                                panchayatName: gp.name,
                                closed: nextClosed,
                                lastRefCode: gpLock?.lastRefCode || '',
                                lastRegistrationId: gpLock?.lastRegistrationId || '',
                                closedBy: actorLabel,
                                updatedAt: serverTimestamp(),
                              });
                                if (actor) {
                                  void recordActivityLog({
                                    actor,
                                    actionType: 'config_updated',
                                    title: nextClosed
                                      ? `Closed ${gp.name} Sub-Division Submission`
                                      : `Reopened ${gp.name} Sub-Division Submission`,
                                    details: nextClosed
                                      ? `Closed participant submission for ${gp.name} Sub-Division from Submissions tab.`
                                      : `Reopened participant submission for ${gp.name} Sub-Division so the Sub-Division Co-Ordinator can submit again.`,
                                    panchayatName: gp.name,
                                    refCode: gpLock?.lastRefCode || undefined,
                                    undoSnapshot: {
                                      kind: 'panchayat_lock',
                                      panchayatId: gp.id,
                                      panchayatName: gp.name,
                                      previous: gpLock
                                        ? {
                                            panchayatId: gpLock.panchayatId,
                                            panchayatName: gpLock.panchayatName,
                                            closed: gpLock.closed,
                                            lastRefCode: gpLock.lastRefCode || '',
                                            lastRegistrationId: gpLock.lastRegistrationId || '',
                                            closedBy: gpLock.closedBy || '',
                                          }
                                        : null,
                                    },
                                  });
                                }
                              setToast({
                                text: nextClosed
                                  ? `Closed submission for ${gp.name} Sub-Division.`
                                  : `Reopened submission for ${gp.name} Sub-Division.`,
                              });
                            } catch (err) {
                              handleFirestoreError(err, OperationType.WRITE, `panchayatLocks/${gp.id}`);
                            } finally {
                              setTogglingLockGpId(null);
                            }
                          }}
                          className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer ${
                            isClosed
                              ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                              : 'bg-white text-red-700 border border-red-200 hover:bg-red-50'
                          }`}
                        >
                          {busy ? '...' : isClosed ? 'Reopen' : 'Close'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={schoolSearch}
                    onChange={(e) => setSchoolSearch(e.target.value)}
                    placeholder="Search school, ref code, or head teacher..."
                    className="w-full sm:w-64 px-3 py-2 rounded-lg border border-line bg-white text-sm"
                  />
                  <select
                    value={schoolGpFilter}
                    onChange={(e) => setSchoolGpFilter(e.target.value as 'ALL' | PanchayatId)}
                    className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
                  >
                    <option value="ALL">All 4 Sub-Divisions</option>
                    {portalConfig.panchayats.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.nameBn})
                      </option>
                    ))}
                  </select>
                  <select
                    value={schoolStatusFilter}
                    onChange={(e) => setSchoolStatusFilter(e.target.value as 'ALL' | RegistrationStatus)}
                    className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="submitted">Submitted</option>
                    <option value="under_review">Under Review</option>
                    <option value="approved">Approved</option>
                    <option value="action_required">Action Required</option>
                  </select>
                </div>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleAutoAssignChestNumbers()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark disabled:opacity-50 cursor-pointer"
                >
                  <Hash className="size-3.5" />
                  Auto-Assign All Chest Nos.
                </button>
              </div>

              <div className="bg-white border border-line rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                        <th className="py-3 px-4">Ref &amp; Sub-Division</th>
                        <th className="py-3 px-4">Team &amp; Convenor Details</th>
                        <th className="py-3 px-4 text-right">Roster</th>
                        <th className="py-3 px-4">Approval Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {filteredSchools.map((reg) => {
                        const pendingGymCount = students.filter(
                          (s) => s.registrationId === reg.id && s.extraordinaryOverride === 'gymnastics_pending'
                        ).length;
                        return (
                        <tr key={reg.id} className="hover:bg-saffron-soft/30">
                          <td className="py-3 px-4">
                            <p className="font-mono text-xs font-bold text-saffron">{reg.refCode}</p>
                            <p className="text-xs text-ink-muted">{reg.panchayatName}</p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-ink">{reg.schoolName}</p>
                            <p className="text-xs text-ink-muted">
                              Convenor: {reg.coordinatorName || reg.headTeacherName} · {reg.headTeacherPhone}
                              {reg.headTeacherEmail ? ` · ${reg.headTeacherEmail}` : ''}
                            </p>
                            {pendingGymCount > 0 && (
                              <button
                                type="button"
                                onClick={() => setActiveTab('audit')}
                                className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-950 hover:bg-amber-200 cursor-pointer"
                              >
                                <AlertTriangle className="size-3" />
                                {pendingGymCount} Gymnastics Exception Pending Admin Approval →
                              </button>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                            <span className="font-bold text-ochre-deep">{reg.studentCount}</span>
                            <span className="block text-ink-muted">
                              B:{reg.boysCount}/G:{reg.girlsCount}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <select
                              value={reg.status}
                              disabled={actionBusy}
                              onChange={(e) => void handleQuickStatusChange(reg, e.target.value as RegistrationStatus)}
                              className="px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep"
                            >
                              <option value="submitted">Submitted</option>
                              <option value="under_review">Under Review</option>
                              <option value="approved">Approved</option>
                              <option value="action_required">Action Required</option>
                            </select>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                            <button
                              type="button"
                              onClick={() => {
                                const schStudents = students.filter((s) => s.registrationId === reg.id);
                                generateSchoolCandidatesPdf(reg, schStudents, portalConfig);
                              }}
                              title="Download Complete Participants List PDF"
                              className="inline-flex p-1.5 text-ochre hover:text-ochre-deep cursor-pointer"
                            >
                              <Download className="size-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const schStudents = students.filter((s) => s.registrationId === reg.id);
                                generateIndividualParticipantFormsPdf(reg, schStudents, portalConfig);
                              }}
                              title="Download Individual Participant Forms PDF (With Photos)"
                              className="inline-flex p-1.5 text-emerald-700 hover:text-emerald-900 cursor-pointer"
                            >
                              <FileText className="size-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleEmailSchoolPdf(reg)}
                              title="Email Both PDFs (Participants List + Individual Forms with Photos)"
                              className="inline-flex p-1.5 text-saffron hover:text-saffron-hover cursor-pointer"
                            >
                              <Mail className="size-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setSchoolModal({ mode: 'edit', reg })}
                              title="Edit School"
                              className="inline-flex p-1.5 text-ink-muted hover:text-ink cursor-pointer"
                            >
                              <Edit3 className="size-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteSchool(reg)}
                              title="Delete School"
                              className="inline-flex p-1.5 text-red-700 hover:text-red-900 cursor-pointer"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: STUDENTS MASTER LIST */}
          {activeTab === 'students' && (
            <div className="space-y-4">
              {duplicatePens.length > 0 && (
                <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
                  Duplicate Banglarshiksha IDs / PENs detected across submissions: {duplicatePens.join(', ')}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={stuSearch}
                    onChange={(e) => setStuSearch(e.target.value)}
                    placeholder="Search name, chest, PEN, or school..."
                    className="w-full sm:w-64 px-3 py-2 rounded-lg border border-line bg-white text-sm"
                  />
                  <select
                    value={stuGpFilter}
                    onChange={(e) => setStuGpFilter(e.target.value as 'ALL' | PanchayatId)}
                    className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
                  >
                    <option value="ALL">All 4 Sub-Divisions</option>
                    {portalConfig.panchayats.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.nameBn})
                      </option>
                    ))}
                  </select>
                  <select
                    value={stuGroupFilter}
                    onChange={(e) => setStuGroupFilter(e.target.value as 'ALL' | GroupCode)}
                    className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
                  >
                    <option value="ALL">All Groups</option>
                    <option value="A">Group A</option>
                    <option value="B">Group B</option>
                    <option value="C">Group C</option>
                  </select>
                  <select
                    value={stuGenderFilter}
                    onChange={(e) => setStuGenderFilter(e.target.value as 'ALL' | Gender)}
                    className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
                  >
                    <option value="ALL">Boys &amp; Girls</option>
                    <option value="Boys">Boys</option>
                    <option value="Girls">Girls</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIdCardStudioMode('students');
                      setActiveTab('id_cards');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-saffron/40 bg-saffron-soft text-xs font-bold text-ochre-deep hover:bg-saffron/20 cursor-pointer"
                  >
                    <FileSpreadsheet className="size-3.5 text-saffron" />
                    Generate Student ID Cards (8.56×5.4cm)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        'North-24-Parganas-42nd-Sports-2026-Students.csv',
                        ['Chest No.', 'Name', "Father's Name", 'Class', 'DOB', 'Banglarshiksha ID', 'Group', 'Gender', 'School', 'Sub-Division', 'Events'],
                        filteredStudents.map((s) => [
                          s.chestNumber || 'Pending',
                          s.fullName,
                          s.fatherName || '',
                          s.className,
                          formatDobSlash(s.dob),
                          s.penId,
                          `Group ${s.groupCode}`,
                          s.gender,
                          s.schoolName,
                          s.panchayatName,
                          s.eventIds.map((id) => portalConfig.events.find((e) => e.id === id)?.name || id).join('; '),
                        ])
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
                  >
                    <Download className="size-3.5" />
                    Export Students CSV
                  </button>
                </div>
              </div>

              <div className="bg-white border border-line rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                        <th className="py-3 px-4">Chest No.</th>
                        <th className="py-3 px-4">Competitor &amp; PEN</th>
                        <th className="py-3 px-4">School, Circle &amp; Sub-Div</th>
                        <th className="py-3 px-4">Category &amp; DOB</th>
                        <th className="py-3 px-4">Events</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {filteredStudents.map((s) => {
                        const initials = s.fullName
                          .trim()
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((w) => w[0])
                          .join('')
                          .toUpperCase();
                        return (
                        <tr key={s.id} className="hover:bg-saffron-soft/30">
                          <td className="py-3 px-4 font-mono text-xs font-bold text-saffron">
                            {s.chestNumber || 'Pending'}
                          </td>
                          <td className="py-3 px-4">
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
                                <div className="size-10 rounded-lg border border-line bg-surface flex items-center justify-center text-[11px] font-bold text-ochre-deep/70 shrink-0">
                                  {initials || 'ST'}
                                </div>
                              )}
                              <div>
                                <p className="font-semibold text-ink">{s.fullName}</p>
                                <p className="font-mono text-xs text-ink-muted">
                                  {s.penId} · {s.className}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <p className="font-medium text-ink">{s.schoolName}</p>
                            <p className="text-ink-muted">
                              {s.circleName ? `${s.circleName} Circle · ` : ''}
                              {s.panchayatName}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            Group {s.groupCode} · {s.gender}
                            <span className="block font-mono text-ink-muted">{formatDobSlash(s.dob)}</span>
                          </td>
                          <td className="py-3 px-4 text-xs text-ink-muted">
                            {s.eventIds.map((id) => portalConfig.events.find((e) => e.id === id)?.name || id).join(', ')}
                            {s.extraordinaryOverride === 'gymnastics_pending' && (
                              <span className="block text-amber-900 bg-amber-50 border border-amber-200 rounded px-2 py-0.5 font-bold mt-1">
                                ⚠ Gymnastics · Pending Admin Approval
                                {s.extraordinaryReason ? ` — ${s.extraordinaryReason}` : ''}
                              </span>
                            )}
                            {s.extraordinaryOverride === 'admin_approved' && (
                              <span className="block text-emerald-900 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5 font-semibold mt-1">
                                ✓ Admin Extraordinary Override
                                {s.extraordinaryReason ? ` — ${s.extraordinaryReason}` : ''}
                              </span>
                            )}
                            {violationByStudentId.has(s.id) && s.extraordinaryOverride !== 'gymnastics_pending' && (
                              <span className="block text-red-700 font-bold mt-0.5">
                                ⚠{' '}
                                {[
                                  violationByStudentId.get(s.id)!.dobViolations.length > 0 ? 'DOB Violation' : '',
                                  violationByStudentId.get(s.id)!.eventViolations.length > 0 ? 'Event Rule Violation' : '',
                                ]
                                  .filter(Boolean)
                                  .join(' + ')}
                              </span>
                            )}
                            {s.warnings.length > 0 && (
                              <span className="block text-amber-800 font-semibold mt-0.5">
                                {s.warnings.length} warning(s)
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setStudentModal({ mode: 'edit', stu: s })}
                              className="inline-flex p-1.5 text-ochre hover:text-ochre-deep cursor-pointer"
                            >
                              <Edit3 className="size-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteStudent(s)}
                              className="inline-flex p-1.5 text-red-700 hover:text-red-900 cursor-pointer"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: PDF SHEETS & REPORTS */}
          {activeTab === 'pdfs' && (
            <PrintCenter
              portalConfig={portalConfig}
              registrations={registrations}
              students={students}
              allResults={allResults}
              emailConfigured={emailConfigured}
              onEmailSchoolPdf={handleEmailSchoolPdf}
              actionBusy={actionBusy}
            />
          )}

          {/* TAB 6: RESULTS ENTRY & PUBLISHING */}
          {activeTab === 'results' && (
            <div className="space-y-6">
              <div className="bg-surface/70 border border-line rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-saffron">
                      Live Venue Scoreboard Controls
                    </p>
                    <h2 className="font-display text-lg font-bold text-ochre-deep">
                      Stage Banner, Logo &amp; Website Launch, Calling Desk, Now Playing &amp; Ticker
                    </h2>
                  </div>
                  <a
                    href="/result?tv=true"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
                  >
                    <ExternalLink className="size-3.5 text-amber-400" />
                    Open Big Screen TV Scoreboard
                  </a>
                </div>
                <DeskControlsManager
                  mode="admin"
                  allResults={allResults}
                  students={students}
                  onFinishMatchInAdmin={handleFinishMatchInAdmin}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form
                  ref={resultFormRef}
                  onSubmit={(e) => void handleSaveResult(e)}
                  className="lg:col-span-7 bg-white border border-line rounded-xl p-6 space-y-5"
                >
                  <div>
                    <h2 className="font-display text-xl font-bold text-ochre-deep">
                      Enter &amp; Publish Event Winners (32 Official Slots)
                    </h2>
                    <p className="text-xs text-ink-muted">
                      Type a competitor&apos;s Chest Number to auto-fill Name, School, and Sub-Division. Published results immediately appear on the <strong>Certificate Writing Desk</strong> so desk staff can mark each certificate as written.
                    </p>
                  </div>

                  {linkedNowPlayingLabel && (
                    <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-300 flex items-center justify-between gap-2 text-xs text-emerald-950">
                      <span>
                        <strong>Finishing Now Playing Match:</strong> {linkedNowPlayingLabel} (will clear from Now Playing on save)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setLinkedNowPlayingMatchId(null);
                          setLinkedNowPlayingLabel('');
                        }}
                        className="font-bold text-emerald-800 hover:underline shrink-0 cursor-pointer"
                      >
                        Unlink
                      </button>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-ink-muted mb-1">Select Official Event Slot</label>
                    <select
                      value={selectedSlotKey}
                      onChange={(e) => setSelectedSlotKey(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg border border-line bg-white text-sm font-semibold text-ochre-deep"
                    >
                    {OFFICIAL_32_EVENT_SLOTS.map((slot) => (
                      <option key={slot.sl} value={`${slot.eventId}__${slot.gender}`}>
                        S.L. {slot.sl} — Group {slot.groupCode} ({slot.gender}) · {slot.eventName}
                      </option>
                    ))}
                  </select>
                </div>

                {(() => {
                  const [slotEvId, slotGender] = selectedSlotKey.split('__') as [string, Gender];
                  const slotMeta = OFFICIAL_32_EVENT_SLOTS.find(
                    (s) => s.eventId === slotEvId && s.gender === slotGender
                  );
                  const seen = new Set<string>();
                  const slotParticipants = students
                    .filter((stu) => {
                      if (
                        stu.gender !== slotGender ||
                        (slotMeta && stu.groupCode !== slotMeta.groupCode) ||
                        !(stu.eventIds || []).includes(slotEvId)
                      ) {
                        return false;
                      }
                      const key = stu.chestNumber
                        ? `chest:${stu.chestNumber.trim().toUpperCase()}`
                        : `id:${normalizePenId(stu.penId) || stu.fullName.trim().toLowerCase()}`;
                      if (seen.has(key)) return false;
                      seen.add(key);
                      return true;
                    })
                    .sort((a, b) => (a.chestNumber || '').localeCompare(b.chestNumber || '') || a.fullName.localeCompare(b.fullName));

                  const assignPlace = (place: 'firstPlace' | 'secondPlace' | 'thirdPlace', stuId: string) => {
                    if (!stuId) {
                      setResultDraft((prev) => ({
                        ...prev,
                        [place]: {
                          ...prev[place],
                          chestNumber: '',
                          studentName: '',
                          schoolName: '',
                          panchayatName: '',
                        },
                      }));
                      return;
                    }
                    const stu = slotParticipants.find((item) => item.id === stuId);
                    if (!stu) return;
                    setResultDraft((prev) => ({
                      ...prev,
                      [place]: {
                        ...prev[place],
                        chestNumber: stu.chestNumber || '',
                        studentName: stu.fullName,
                        schoolName: stu.schoolName,
                        panchayatName: stu.panchayatName,
                      },
                    }));
                  };

                  return (
                    <div className="rounded-lg border border-line bg-surface/50 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-ochre-deep">
                          Quick Select Winners from Event List ({slotParticipants.length} participants)
                        </span>
                        <span className="text-[11px] text-ink-muted">Select 1st, 2nd &amp; 3rd to auto-fill details below</span>
                      </div>
                      {slotParticipants.length === 0 ? (
                        <p className="text-xs text-ink-muted">
                          No submitted participants found for this event slot yet — enter winners manually below.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                          {(
                            [
                              { place: 'firstPlace', label: '1st Place (Gold)' },
                              { place: 'secondPlace', label: '2nd Place (Silver)' },
                              { place: 'thirdPlace', label: '3rd Place (Bronze)' },
                            ] as const
                          ).map(({ place, label }) => {
                            const current = resultDraft[place];
                            const matched = slotParticipants.find((stu) =>
                              stu.chestNumber && current.chestNumber
                                ? stu.chestNumber.trim().toUpperCase() === current.chestNumber.trim().toUpperCase()
                                : Boolean(current.studentName) &&
                                  stu.fullName.trim().toLowerCase() === current.studentName.trim().toLowerCase()
                            );
                            return (
                              <div key={place} className="space-y-1">
                                <label className="block text-[11px] font-bold text-ochre-deep">{label}</label>
                                <select
                                  value={matched ? matched.id : ''}
                                  onChange={(e) => assignPlace(place, e.target.value)}
                                  className="w-full px-2.5 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep focus:outline-none focus:border-saffron"
                                >
                                  <option value="">-- Select {label} --</option>
                                  {slotParticipants.map((stu) => (
                                    <option key={stu.id} value={stu.id}>
                                      {stu.chestNumber ? `[#${stu.chestNumber}] ` : ''}
                                      {stu.fullName} — {stu.panchayatName}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {(
                  [
                    { key: 'firstPlace', label: '1st Place (Gold — 5 pts)' },
                    { key: 'secondPlace', label: '2nd Place (Silver — 3 pts)' },
                    { key: 'thirdPlace', label: '3rd Place (Bronze — 2 pts)' },
                  ] as const
                ).map((rank) => {
                  const val = resultDraft[rank.key];
                  return (
                    <div key={rank.key} className="p-4 rounded-lg bg-surface border border-line space-y-3">
                      <p className="text-xs font-bold text-ochre-deep">{rank.label}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        <input
                          type="text"
                          placeholder="Chest No. (auto-fill)"
                          value={val.chestNumber}
                          onChange={(e) => handleAutoFillPodiumByChest(rank.key, e.target.value)}
                          className="px-3 py-2 rounded-lg border border-line bg-white text-xs font-mono"
                        />
                        <input
                          type="text"
                          placeholder="Winner Full Name"
                          value={val.studentName}
                          onChange={(e) =>
                            setResultDraft((prev) => ({
                              ...prev,
                              [rank.key]: { ...prev[rank.key], studentName: e.target.value },
                            }))
                          }
                          className="px-3 py-2 rounded-lg border border-line bg-white text-xs"
                        />
                        <input
                          type="text"
                          placeholder="Performance (Time/Dist)"
                          value={val.performance}
                          onChange={(e) =>
                            setResultDraft((prev) => ({
                              ...prev,
                              [rank.key]: { ...prev[rank.key], performance: e.target.value },
                            }))
                          }
                          className="px-3 py-2 rounded-lg border border-line bg-white text-xs font-mono"
                        />
                        <input
                          type="text"
                          placeholder="School Name"
                          value={val.schoolName}
                          onChange={(e) =>
                            setResultDraft((prev) => ({
                              ...prev,
                              [rank.key]: { ...prev[rank.key], schoolName: e.target.value },
                            }))
                          }
                          className="px-3 py-2 rounded-lg border border-line bg-white text-xs sm:col-span-2"
                        />
                        <input
                          type="text"
                          placeholder="Sub-Division"
                          value={val.panchayatName || ''}
                          onChange={(e) =>
                            setResultDraft((prev) => ({
                              ...prev,
                              [rank.key]: { ...prev[rank.key], panchayatName: e.target.value },
                            }))
                          }
                          className="px-3 py-2 rounded-lg border border-line bg-white text-xs"
                        />
                      </div>
                    </div>
                  );
                })}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-sm font-semibold text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={resultDraft.published}
                      onChange={(e) => setResultDraft((prev) => ({ ...prev, published: e.target.checked }))}
                      className="accent-saffron"
                    />
                    Publish Live to Public Results &amp; Medal Tally
                  </label>
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="size-4" />
                    Save Event Result
                  </button>
                </div>
              </form>

              <div className="lg:col-span-5 bg-white border border-line rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display font-bold text-lg text-ochre-deep">
                    Recorded Results ({allResults.length} / 32)
                  </h3>
                  {allResults.length > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        const entries = extractCertificateEntriesFromResults(allResults);
                        if (entries.length === 0) {
                          showToast('No 1st/2nd/3rd winners recorded yet.');
                          return;
                        }
                        await generateWinnerCertificatesPdf(
                          entries,
                          buildDefaultCertOptions(portalConfig),
                          `DPSC-North-24-Parganas-All-Winner-Certificates-${entries.length}.pdf`
                        );
                        logAdminAction(
                          'certificate_generated',
                          `Generated All Winner Certificates PDF (${entries.length})`,
                          `Bulk winner certificates PDF downloaded from Results tab (${allResults.length} event sheets).`
                        );
                        showToast(`Generated ${entries.length} Certificates of Honour PDF.`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark cursor-pointer"
                    >
                      <Download className="size-3.5" />
                      All Certificates PDF
                    </button>
                  )}
                </div>
                {allResults.length === 0 ? (
                  <p className="text-sm text-ink-muted">No event results saved yet.</p>
                ) : (
                  <div className="space-y-2.5 max-h-[560px] overflow-y-auto pr-1">
                    {allResults.map((res) => (
                      <div
                        key={res.id}
                        className="p-3.5 rounded-lg border border-line bg-surface flex items-start justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedSlotKey(`${res.eventId}__${res.gender}`)}
                          className="text-left flex-1 cursor-pointer"
                        >
                          <p className="text-xs font-bold text-ochre-deep">
                            Group {res.groupCode} · {res.gender} — {res.eventName}
                          </p>
                          <p className="text-xs text-ink-muted mt-0.5">
                            1st: {res.firstPlace.studentName || '—'} ({res.firstPlace.schoolName || '—'})
                          </p>
                          <p className="text-xs font-semibold text-saffron mt-0.5">
                            {res.published ? 'Published Live' : 'Draft Only'}
                          </p>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              const entries = extractCertificateEntriesFromResults([res]);
                              if (entries.length === 0) {
                                showToast('Add at least one winner to generate certificates.');
                                return;
                              }
                              await generateWinnerCertificatesPdf(
                                entries,
                                buildDefaultCertOptions(portalConfig),
                                `Certificates-Group-${res.groupCode}-${res.gender}-${res.eventId}.pdf`
                              );
                              logAdminAction(
                                'certificate_generated',
                                `Generated Event Certificates: Group ${res.groupCode} ${res.gender} ${res.eventName}`,
                                `Downloaded ${entries.length} winner certificate${entries.length === 1 ? '' : 's'} (1st/2nd/3rd) with unique Certificate Numbers & QR codes.`
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-line bg-white text-[11px] font-semibold text-ochre-deep hover:bg-saffron-soft cursor-pointer"
                            title="Download 1st, 2nd & 3rd Certificates PDF for this event"
                          >
                            <Download className="size-3" />
                            Certs
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await deleteDoc(doc(db, 'results', res.id));
                                logAdminAction(
                                  'delete',
                                  `Deleted Result: Group ${res.groupCode} ${res.gender} ${res.eventName}`,
                                  `Removed saved podium result record (${res.id}).`,
                                  {
                                    undoSnapshot: {
                                      kind: 'result_delete',
                                      resultId: res.id,
                                      deleted: {
                                        eventId: res.eventId,
                                        eventName: res.eventName,
                                        groupCode: res.groupCode,
                                        gender: res.gender,
                                        firstPlace: res.firstPlace,
                                        secondPlace: res.secondPlace,
                                        thirdPlace: res.thirdPlace,
                                        published: res.published,
                                      },
                                    },
                                  }
                                );
                                showToast('Deleted event result.');
                              } catch (err) {
                                handleFirestoreError(err, OperationType.DELETE, `results/${res.id}`);
                              }
                            }}
                            className="p-1 text-red-700 hover:text-red-900 cursor-pointer"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              </div>
            </div>
          )}

          {/* TAB: JUDGES LOGINS & RESULT APPROVAL QUEUE */}
          {activeTab === 'judges' && user && (
            <JudgesManagerPanel
              judgeAccounts={judgeAccounts}
              judgeSubmissions={judgeSubmissions}
              portalConfig={portalConfig}
              registrations={registrations}
              students={students}
              adminUid={user.uid}
              adminActorLabel={adminActorLabel}
              onShowToast={(msg) => showToast(msg)}
              onLogAction={(actionType, title, details) => logAdminAction(actionType, title, details)}
              onOpenReviewModal={(sub) => setReviewModalSubmissionId(sub.id)}
            />
          )}

          {/* TAB: HOME PAGE DIGNITARIES & PORTRAITS */}
          {activeTab === 'dignitaries' && (
            <HomeDignitariesManager dignitaries={homeDignitaries} />
          )}

          {/* TAB 7: COMMITTEE & WEBSITE DESIGNER */}
          {activeTab === 'committee' && (
            <div className="space-y-6">
              <div className="bg-white border border-line rounded-xl p-6 space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-ochre-deep">
                    District Level Sports Committee Members
                  </h2>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Add President, Coordinator, Joint Coordinator, and other committee posts here. Added members automatically appear on the Home Page under <strong>District Level Sports Committee</strong>.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <input
                    type="text"
                    placeholder="Full Name *"
                    value={newMember.name}
                    onChange={(e) => setNewMember((m) => ({ ...m, name: e.target.value }))}
                    className="px-3 py-2 rounded-lg border border-line text-sm"
                  />
                  <select
                    value={newMember.role}
                    onChange={(e) => setNewMember((m) => ({ ...m, role: e.target.value }))}
                    className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
                  >
                    {COMMITTEE_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="School / Designation / Unit"
                    value={newMember.schoolOrUnit}
                    onChange={(e) => setNewMember((m) => ({ ...m, schoolOrUnit: e.target.value }))}
                    className="px-3 py-2 rounded-lg border border-line text-sm"
                  />
                  <input
                    type="tel"
                    placeholder="Mobile Number (Optional)"
                    value={newMember.phone}
                    onChange={(e) => setNewMember((m) => ({ ...m, phone: e.target.value }))}
                    className="px-3 py-2 rounded-lg border border-line text-sm font-mono"
                  />
                  <button
                    type="button"
                    disabled={actionBusy || !newMember.name.trim()}
                    onClick={() => {
                      const next: CommitteeMember[] = [
                        ...portalConfig.committeeMembers,
                        {
                          id: `cm_${Date.now()}`,
                          name: newMember.name.trim(),
                          role: newMember.role,
                          schoolOrUnit: newMember.schoolOrUnit.trim(),
                          ...(newMember.phone.trim() ? { phone: newMember.phone.trim().slice(0, 24) } : {}),
                        },
                      ];
                      setNewMember({ name: '', role: COMMITTEE_ROLES[0], schoolOrUnit: '', phone: '' });
                      void handleSavePortalConfig(next);
                    }}
                    className="px-4 py-2 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover disabled:opacity-50 cursor-pointer"
                  >
                    + Add Member
                  </button>
                </div>

                {portalConfig.committeeMembers.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
                    {portalConfig.committeeMembers.map((m) => (
                      <div key={m.id} className="p-3.5 rounded-lg bg-surface border border-line flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-saffron">{m.role}</p>
                          <p className="font-semibold text-sm text-ink">{m.name}</p>
                          {m.schoolOrUnit && <p className="text-xs text-ink-muted">{m.schoolOrUnit}</p>}
                          {m.phone && <p className="text-xs font-mono text-ochre-deep mt-0.5">{m.phone}</p>}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleSavePortalConfig(portalConfig.committeeMembers.filter((x) => x.id !== m.id))
                          }
                          className="text-red-700 hover:text-red-900 cursor-pointer"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-line rounded-xl p-6 space-y-3">
                <h3 className="font-display font-bold text-base text-ochre-deep">Website Designer Credit</h3>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    placeholder="Designer Name shown in footer"
                    value={designerDraft}
                    onChange={(e) => setDesignerDraft(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-lg border border-line text-sm"
                  />
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleSavePortalConfig(undefined, designerDraft)}
                    className="px-4 py-2 rounded-lg bg-ochre-deep text-white text-sm font-semibold hover:bg-ochre-dark cursor-pointer"
                  >
                    Save Designer Credit
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 8: STAFF & ROLES */}
          {activeTab === 'staff' && (
            <StaffAdminPanel
              registrations={registrations}
              students={students}
              canManageUsers={isAdmin}
              onShowToast={(msg) => showToast(msg)}
            />
          )}

          {/* TAB: OFFICIAL ANDROID APP DOWNLOAD MENU MANAGER */}
          {activeTab === 'app_download' && (
            <div className="bg-white border border-line rounded-xl p-4 sm:p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
                <div className="flex items-start gap-3">
                  <div className="size-11 rounded-xl bg-emerald-100 border border-emerald-300 flex items-center justify-center shrink-0">
                    <Smartphone className="size-5 text-emerald-700" />
                  </div>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                      Live App Distribution · Instant Update Push
                    </p>
                    <h2 className="font-display text-lg sm:text-xl font-extrabold text-ochre-deep">
                      Update Official Android App Download Menu
                    </h2>
                    <p className="text-xs text-ink-muted mt-0.5 leading-relaxed">
                      Whenever a new APK version is released, paste the updated Google Drive / APK link, version number, and update notes below. Changes update immediately on the Home Page, Mobile Menu, and Footer for all visitors.
                    </p>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border border-line bg-surface text-xs font-bold text-ochre-deep cursor-pointer shrink-0 self-start sm:self-auto">
                  <input
                    type="checkbox"
                    checked={appDownloadDraft.enabled}
                    onChange={(e) => setAppDownloadDraft((s) => ({ ...s, enabled: e.target.checked }))}
                    className="accent-emerald-600 size-4"
                  />
                  Show App Download Menu Publicly
                </label>
              </div>

              {appDownloadError && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800 flex items-center gap-2">
                  <AlertTriangle className="size-4 shrink-0" />
                  <span>{appDownloadError}</span>
                </div>
              )}

              <form onSubmit={(e) => void handleSaveAppDownloadMenu(e)} className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-ochre-deep mb-1">
                      Android App Download Link (APK / Google Drive / Direct URL) *
                    </label>
                    <input
                      type="url"
                      required={appDownloadDraft.enabled}
                      maxLength={500}
                      value={appDownloadDraft.url}
                      onChange={(e) => setAppDownloadDraft((s) => ({ ...s, url: e.target.value }))}
                      placeholder="https://drive.google.com/file/d/..."
                      className="w-full px-3.5 py-2.5 rounded-lg border border-line bg-canvas focus:bg-white focus:border-emerald-600 focus:outline-none text-sm font-mono"
                    />
                    <p className="text-[11px] text-ink-muted mt-1">
                      Tip: Make sure your Google Drive APK file sharing is set to <strong>Anyone with the link → Viewer</strong> so teachers and parents can download it smoothly.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-ochre-deep mb-1">
                      App Version / Release Tag (e.g. v1.1, v2.0 Latest)
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={appDownloadDraft.version}
                      onChange={(e) => setAppDownloadDraft((s) => ({ ...s, version: e.target.value }))}
                      placeholder="e.g. v1.1"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-line bg-white focus:border-emerald-600 focus:outline-none text-sm font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-ochre-deep mb-1">
                      Last Updated Date Label
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={40}
                        value={appDownloadDraft.updatedAt}
                        onChange={(e) => setAppDownloadDraft((s) => ({ ...s, updatedAt: e.target.value }))}
                        placeholder="e.g. 16 Dec 2026"
                        className="w-full min-w-0 px-3.5 py-2.5 rounded-lg border border-line bg-white focus:border-emerald-600 focus:outline-none text-sm"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setAppDownloadDraft((s) => ({
                            ...s,
                            updatedAt: new Date().toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            }),
                          }))
                        }
                        className="px-3 py-2 rounded-lg border border-line bg-surface hover:bg-surface-strong text-xs font-semibold text-ochre-deep whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Set Today
                      </button>
                    </div>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-ochre-deep mb-1">
                      Menu / Banner Headline Title
                    </label>
                    <input
                      type="text"
                      maxLength={140}
                      value={appDownloadDraft.title}
                      onChange={(e) => setAppDownloadDraft((s) => ({ ...s, title: e.target.value }))}
                      placeholder="Download Official North 24 Parganas DPSC Android App"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-line bg-white focus:border-emerald-600 focus:outline-none text-sm font-semibold"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-ochre-deep mb-1">
                      Update Notes / What&apos;s New Description
                    </label>
                    <textarea
                      rows={3}
                      maxLength={400}
                      value={appDownloadDraft.notes}
                      onChange={(e) => setAppDownloadDraft((s) => ({ ...s, notes: e.target.value }))}
                      placeholder="Describe what is new in this Android app update (e.g. bug fixes, faster live results, reporting updates)..."
                      className="w-full px-3.5 py-2.5 rounded-lg border border-line bg-white focus:border-emerald-600 focus:outline-none text-sm"
                    />
                    <p className="text-[11px] text-ink-muted mt-1 text-right">
                      {appDownloadDraft.notes.length}/400 characters
                    </p>
                  </div>
                </div>

                {/* Live Public Preview */}
                <div className="rounded-xl border border-emerald-200 bg-gradient-to-r from-white via-emerald-50/50 to-saffron-soft/45 p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                      Live Website Preview ({appDownloadDraft.enabled ? 'Visible to All Visitors' : 'Currently Hidden'})
                    </span>
                    {appDownloadDraft.url && /^https?:\/\/\S+$/i.test(appDownloadDraft.url.trim()) && (
                      <a
                        href={appDownloadDraft.url.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline"
                      >
                        Test Download Link
                        <ExternalLink className="size-3.5" />
                      </a>
                    )}
                  </div>
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                      <img
                        src={ASSET_IMAGES.crest}
                        alt="North 24 Parganas DPSC Logo"
                        className="size-12 sm:size-14 rounded-xl object-contain p-0.5 bg-white ring-2 ring-emerald-500/35 shrink-0"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                          <span>Official Android APK</span>
                          {appDownloadDraft.version.trim() && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 font-mono">
                              {appDownloadDraft.version.trim()}
                            </span>
                          )}
                          {appDownloadDraft.updatedAt.trim() && (
                            <span className="text-ink-muted font-medium normal-case">
                              Updated: {appDownloadDraft.updatedAt.trim()}
                            </span>
                          )}
                        </div>
                        <p className="font-display text-base font-extrabold text-ochre-deep leading-snug">
                          {appDownloadDraft.title.trim() || 'Download Official North 24 Parganas DPSC Android App'}
                        </p>
                        {appDownloadDraft.notes.trim() && (
                          <p className="text-xs text-ink-muted leading-relaxed">{appDownloadDraft.notes.trim()}</p>
                        )}
                      </div>
                    </div>
                    <span className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-bold whitespace-nowrap shrink-0">
                      <Download className="size-3.5" />
                      Download App {appDownloadDraft.version.trim() ? `(${appDownloadDraft.version.trim()})` : ''}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-bold shadow-xs cursor-pointer"
                  >
                    <Save className="size-4" />
                    {actionBusy ? 'Publishing Update...' : 'Publish App Update Live'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAppDownloadDraft({
                        enabled: true,
                        url: OFFICIAL_ANDROID_APP_URL,
                        title: 'Download Official North 24 Parganas DPSC Android App',
                        version: 'v1.0',
                        notes:
                          'Install the official Android app on your mobile phone for quick access to 42nd Annual Sports 2026 notices, live results, Sub-Division participant tracking, and reporting updates.',
                        updatedAt: '',
                      })
                    }
                    className="px-4 py-2.5 rounded-xl border border-line bg-surface hover:bg-surface-strong text-xs font-semibold text-ochre-deep cursor-pointer"
                  >
                    Reset to Default Link
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB 9: EVENTS & SETTINGS */}
          {activeTab === 'settings' && (
            <div className="bg-white border border-line rounded-xl p-4 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold text-ochre-deep">District Sports Settings</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('app_download')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-xs font-bold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                  >
                    <Smartphone className="size-3.5" />
                    Manage App Download Menu
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleSavePortalConfig(undefined, undefined, true)}
                    className="px-3.5 py-2 rounded-lg border border-line bg-surface text-xs font-semibold text-ochre-deep hover:bg-surface-strong cursor-pointer"
                  >
                    Sync Official 4 Sub-Divisions
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Circle Name</label>
                  <input
                    type="text"
                    value={settingsDraft.circleName}
                    onChange={(e) => setSettingsDraft((s) => ({ ...s, circleName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-line text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Season Label</label>
                  <input
                    type="text"
                    value={settingsDraft.seasonLabel}
                    onChange={(e) => setSettingsDraft((s) => ({ ...s, seasonLabel: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-line text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Venue</label>
                  <input
                    type="text"
                    value={settingsDraft.venue}
                    onChange={(e) => setSettingsDraft((s) => ({ ...s, venue: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-line text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Event Dates</label>
                  <input
                    type="text"
                    value={settingsDraft.eventDates}
                    onChange={(e) => setSettingsDraft((s) => ({ ...s, eventDates: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-line text-sm"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Official Announcement Banner</label>
                  <textarea
                    rows={3}
                    value={settingsDraft.announcement}
                    onChange={(e) => setSettingsDraft((s) => ({ ...s, announcement: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-line text-sm"
                  />
                </div>
              </div>

              {/* Front-Page Submission Deadline & Live Countdown Timer Control */}
              <div className="rounded-xl border border-saffron/35 bg-saffron-soft/40 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-ochre-deep">
                    <Clock className="size-4 text-saffron shrink-0" />
                    <div>
                      <h3 className="font-display text-base font-bold">
                        Front-Page Submission Deadline &amp; Live Countdown Timer
                      </h3>
                      <p className="text-xs text-ink-muted">
                        Controls the live countdown clock and deadline text displayed at the top of the public Home Page (IST).
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-ochre-deep mb-1">
                      Submission Deadline Date &amp; Time (IST)
                    </label>
                    <input
                      type="datetime-local"
                      value={settingsDraft.submissionDeadlineLocal}
                      onChange={(e) => {
                        const nextLocal = e.target.value;
                        setSettingsDraft((s) => ({
                          ...s,
                          submissionDeadlineLocal: nextLocal,
                          submissionDeadlineLabel: formatDeadlineLabelFromIstLocal(nextLocal),
                        }));
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ochre-deep mb-1">
                      Front-Page Display Headline Text
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={settingsDraft.submissionDeadlineLabel}
                      onChange={(e) => setSettingsDraft((s) => ({ ...s, submissionDeadlineLabel: e.target.value }))}
                      placeholder="e.g. Today, 01 December at 11:59 PM"
                      className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-semibold"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-ink-muted">Quick Presets:</span>
                  <button
                    type="button"
                    onClick={() =>
                      setSettingsDraft((s) => ({
                        ...s,
                        submissionDeadlineLocal: isoToIstDatetimeLocal(DEFAULT_SUBMISSION_DEADLINE_ISO),
                        submissionDeadlineLabel: DEFAULT_SUBMISSION_DEADLINE_LABEL,
                      }))
                    }
                    className="px-2.5 py-1 rounded-md border border-saffron/40 bg-white font-semibold text-ochre-deep hover:bg-saffron-soft cursor-pointer"
                  >
                    Today, 01 December at 11:59 PM
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
                      const istMs = d.getTime() + 5.5 * 60 * 60 * 1000;
                      const ist = new Date(istMs);
                      const yyyy = ist.getUTCFullYear();
                      const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
                      const dd = String(ist.getUTCDate()).padStart(2, '0');
                      const nextLocal = `${yyyy}-${mm}-${dd}T23:59`;
                      setSettingsDraft((s) => ({
                        ...s,
                        submissionDeadlineLocal: nextLocal,
                        submissionDeadlineLabel: formatDeadlineLabelFromIstLocal(nextLocal),
                      }));
                    }}
                    className="px-2.5 py-1 rounded-md border border-line bg-white font-semibold text-ink hover:bg-surface cursor-pointer"
                  >
                    Tomorrow at 11:59 PM
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
                      const nextLocal = isoToIstDatetimeLocal(nextIso);
                      setSettingsDraft((s) => ({
                        ...s,
                        submissionDeadlineLocal: nextLocal,
                        submissionDeadlineLabel: formatDeadlineLabelFromIstLocal(nextLocal),
                      }));
                    }}
                    className="px-2.5 py-1 rounded-md border border-line bg-white font-semibold text-ink hover:bg-surface cursor-pointer"
                  >
                    +24 Hours From Now
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-6 pt-2 text-sm font-medium text-ink">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsDraft.registrationOpen}
                    onChange={(e) => setSettingsDraft((s) => ({ ...s, registrationOpen: e.target.checked }))}
                    className="accent-saffron"
                  />
                  Coordinator Data Entry Open
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsDraft.strictValidation}
                    onChange={(e) => setSettingsDraft((s) => ({ ...s, strictValidation: e.target.checked }))}
                    className="accent-saffron"
                  />
                  Strict DOB / Event Limit Blocking
                </label>
              </div>

              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleSavePortalConfig()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover cursor-pointer"
              >
                <Save className="size-4" />
                Save Tournament Settings
              </button>
            </div>
          )}

          {/* TAB 10: CO-ADMINS */}
          {isAdmin && activeTab === 'admins' && (
            <div className="space-y-6">
              {/* SI of Schools Official Login Account Reference */}
              <div className="bg-surface border border-line rounded-xl p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-ochre-deep">
                    <KeyRound className="size-5 text-saffron" />
                    <h2 className="font-display text-lg font-bold">
                      Sub-Inspector of Schools (SI) Official Login Account
                    </h2>
                  </div>
                  <span className="text-xs font-mono font-semibold text-ochre-deep bg-white border border-line px-2.5 py-1 rounded">
                    Login ID: {SI_LOGIN_ID}
                  </span>
                </div>
                <p className="text-xs text-ink-muted leading-relaxed">
                  The Sub-Inspector of Schools signs in from the main page using Login ID{' '}
                  <strong className="font-mono text-ink">{SI_LOGIN_ID}</strong> (mapped to Firebase Auth Email{' '}
                  <strong className="font-mono text-ink">{SI_AUTH_EMAIL}</strong>). Password creation and password resets are managed securely inside Firebase Console — never stored in application code.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <a
                    href="https://console.firebase.google.com/project/key-idea-1vc14/authentication/providers"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-line text-xs font-semibold text-ochre-deep hover:border-saffron"
                  >
                    1. Enable Email/Password Provider
                    <ExternalLink className="size-3.5" />
                  </a>
                  <a
                    href="https://console.firebase.google.com/project/key-idea-1vc14/authentication/users"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark"
                  >
                    2. Create / Reset SI User in Firebase Console
                    <ExternalLink className="size-3.5" />
                  </a>
                </div>
              </div>

              <div className="bg-white border border-line rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2 text-ochre-deep">
                  <CheckCircle2 className="size-5 text-saffron" />
                  <h2 className="font-display text-lg font-bold">Circle Co-Administrators</h2>
                </div>
                <p className="text-xs text-ink-muted">
                  Only the Primary Admin can add or remove Co-Admins by their Firebase Auth UID.
                </p>

                {isPrimaryAdmin && (
                  <form onSubmit={(e) => void handleAddCoAdmin(e)} className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2">
                    <input
                      type="text"
                      required
                      placeholder="Firebase User UID *"
                      value={newAdminForm.uid}
                      onChange={(e) => setNewAdminForm((f) => ({ ...f, uid: e.target.value }))}
                      className="px-3 py-2 rounded-lg border border-line text-sm font-mono"
                    />
                    <input
                      type="email"
                      required
                      placeholder="Google Email *"
                      value={newAdminForm.email}
                      onChange={(e) => setNewAdminForm((f) => ({ ...f, email: e.target.value }))}
                      className="px-3 py-2 rounded-lg border border-line text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Full Name"
                      value={newAdminForm.name}
                      onChange={(e) => setNewAdminForm((f) => ({ ...f, name: e.target.value }))}
                      className="px-3 py-2 rounded-lg border border-line text-sm"
                    />
                    <button
                      type="submit"
                      disabled={actionBusy}
                      className="px-4 py-2 rounded-lg bg-ochre-deep text-white text-sm font-semibold hover:bg-ochre-dark cursor-pointer"
                    >
                      Add Co-Admin
                    </button>
                  </form>
                )}

                <div className="divide-y divide-line border border-line rounded-lg">
                  {coAdmins.length === 0 ? (
                    <p className="p-4 text-xs text-ink-muted">No additional Co-Admins configured yet.</p>
                  ) : (
                    coAdmins.map((a) => (
                      <div key={a.uid} className="p-3.5 flex items-center justify-between gap-4 text-sm">
                        <div>
                          <p className="font-semibold text-ink">{a.name}</p>
                          <p className="text-xs font-mono text-ink-muted">
                            {a.email} · UID: {a.uid}
                          </p>
                        </div>
                        {isPrimaryAdmin && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await deleteDoc(doc(db, 'admins', a.uid));
                                logAdminAction('delete', 'Removed Circle Co-Admin', `Revoked Co-Admin access for ${a.name} (${a.email}).`, {
                                  undoSnapshot: {
                                    kind: 'coadmin_delete',
                                    deleted: {
                                      uid: a.uid,
                                      email: a.email,
                                      name: a.name,
                                      addedBy: a.addedBy,
                                    },
                                  },
                                });
                                showToast(`Removed Co-Admin ${a.email}.`);
                              } catch (err) {
                                handleFirestoreError(err, OperationType.DELETE, `admins/${a.uid}`);
                              }
                            }}
                            className="p-1.5 text-red-700 hover:text-red-900 cursor-pointer"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modals */}
      {schoolModal && (
        <SchoolModal
          mode={schoolModal.mode}
          initial={schoolModal.reg}
          portalConfig={portalConfig}
          busy={actionBusy}
          onClose={() => setSchoolModal(null)}
          onSave={handleSaveSchoolModal}
        />
      )}

      {studentModal && (
        <StudentModal
          mode={studentModal.mode}
          initialStudent={studentModal.stu}
          registrations={registrations}
          portalConfig={portalConfig}
          isAdmin={isAdmin}
          busy={actionBusy}
          onClose={() => setStudentModal(null)}
          onSave={handleSaveStudentModal}
        />
      )}
      {user && reviewModalSubmissionId && (
        <JudgeSubmissionReviewModal
          open={Boolean(reviewModalSubmissionId)}
          submission={judgeSubmissions.find((s) => s.id === reviewModalSubmissionId) ?? null}
          pendingQueue={judgeSubmissions.filter((s) => s.status === 'pending')}
          students={students}
          adminUid={user.uid}
          adminActorLabel={adminActorLabel}
          onSelectSubmission={(nextId) => setReviewModalSubmissionId(nextId)}
          onClose={() => setReviewModalSubmissionId(null)}
          onShowToast={(msg) => showToast(msg)}
          onLogAction={(actionType, title, details) => logAdminAction(actionType, title, details)}
        />
      )}
    </div>
  );
}
