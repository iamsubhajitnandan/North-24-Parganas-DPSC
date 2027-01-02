import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { collection, doc, getDoc, getDocs, limit, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError } from '../lib/firebase';
import {
  ADMIN_AUTH_DOMAIN,
  ALLOWED_GOOGLE_ADMINS,
  apptDeskLoginIdToAuthEmail,
  buildSafePortalConfigPayload,
  COUNSELING_APPT_DESK_AUTH_DOMAIN,
  COUNSELING_VERIFIER_AUTH_DOMAIN,
  DEFAULT_PORTAL_CONFIG,
  DPSC_AUTH_EMAIL,
  DPSC_LOGIN_ID,
  isLegacyGaighataPortalConfig,
  isValidApptDeskLoginId,
  isValidJudgeLoginId,
  isValidReportingLoginId,
  isValidSubdivisionLoginId,
  isValidVerifierLoginId,
  JUDGE_AUTH_DOMAIN,
  judgeLoginIdToAuthEmail,
  mergeOfficialPanchayats,
  normalizeApptDeskLoginId,
  normalizeJudgeLoginId,
  normalizeReportingLoginId,
  normalizeSubdivisionLoginId,
  normalizeVerifierLoginId,
  PORTAL_CONFIG_DOC_ID,
  REPORTING_AUTH_DOMAIN,
  reportingLoginIdToAuthEmail,
  SI_AUTH_EMAIL,
  SI_LOGIN_ID,
  SUBDIVISION_AUTH_DOMAIN,
  subdivisionLoginIdToAuthEmail,
  verifierLoginIdToAuthEmail,
} from '../data/defaults';
import {
  DEFAULT_PORTAL_DETAILS,
  type GalleryPhotoRecord,
  type OfficialFormRecord,
  type PortalDetailsConfig,
} from '../data/dpscPortalData';
import {
  getLastOfflineSyncTime,
  loadCachedCallingDeskAlerts,
  loadCachedGuestWelcome,
  loadCachedLiveNotices,
  loadCachedLiveTickerNotices,
  loadCachedNowPlayingMatches,
  loadCachedPortalConfig,
  loadCachedPublishedResults,
  loadCachedTvStage,
  saveCachedCallingDeskAlerts,
  saveCachedGuestWelcome,
  saveCachedLiveNotices,
  saveCachedLiveTickerNotices,
  saveCachedNowPlayingMatches,
  saveCachedPortalConfig,
  saveCachedPublishedResults,
  saveCachedTvStage,
} from '../lib/offlineCache';
import {
  OperationType,
  type CallingDeskAlertRecord,
  type CounselingAppointmentDeskAccountRecord,
  type CounselingVerifierAccountRecord,
  type EventResultRecord,
  type GuestWelcomeConfig,
  type HomeDignitaryRecord,
  type JudgeAccountRecord,
  type LiveNotice,
  type LiveTickerNotice,
  type NowPlayingMatchRecord,
  type OfficialNoticeRecord,
  type PanchayatId,
  type PanchayatLockRecord,
  type PortalConfig,
  type ReportingAccountRecord,
  type StaffAccessRecord,
  type SubdivisionAccountRecord,
  type TvStageConfig,
} from '../types/sports';

interface SiSignInResult {
  ok: boolean;
  needsFirebaseSetup?: boolean;
  message?: string;
}

interface JudgeSignInResult {
  ok: boolean;
  needsFirebaseSetup?: boolean;
  message?: string;
}

interface ReportingSignInResult {
  ok: boolean;
  needsFirebaseSetup?: boolean;
  message?: string;
  account?: ReportingAccountRecord;
}

interface SubdivisionSignInResult {
  ok: boolean;
  needsFirebaseSetup?: boolean;
  message?: string;
  account?: SubdivisionAccountRecord;
}

interface CounselingVerifierSignInResult {
  ok: boolean;
  needsFirebaseSetup?: boolean;
  message?: string;
  account?: CounselingVerifierAccountRecord;
}

interface CounselingApptDeskSignInResult {
  ok: boolean;
  needsFirebaseSetup?: boolean;
  message?: string;
  account?: CounselingAppointmentDeskAccountRecord;
}

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  roleLoading: boolean;
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  isSiOfficial: boolean;
  hasAdminConsoleAccess: boolean;
  staffAccess: StaffAccessRecord | null;
  isActiveStaff: boolean;
  judgeAccount: JudgeAccountRecord | null;
  isActiveJudge: boolean;
  reportingAccount: ReportingAccountRecord | null;
  isActiveReportingOfficer: boolean;
  counselingVerifierAccount: CounselingVerifierAccountRecord | null;
  isActiveCounselingVerifier: boolean;
  counselingApptDeskAccount: CounselingAppointmentDeskAccountRecord | null;
  isActiveCounselingApptDesk: boolean;
  subdivisionAccount: SubdivisionAccountRecord | null;
  isActiveSubdivisionUser: boolean;
  portalConfig: PortalConfig;
  configLoadedFromDb: boolean;
  publishedResults: EventResultRecord[];
  liveNotices: LiveNotice[];
  dpscNotices: OfficialNoticeRecord[];
  galleryPhotos: GalleryPhotoRecord[];
  officialForms: OfficialFormRecord[];
  liveTickerNotices: LiveTickerNotice[];
  guestWelcome: GuestWelcomeConfig | null;
  tvStage: TvStageConfig | null;
  callingDeskAlerts: CallingDeskAlertRecord[];
  nowPlayingMatches: NowPlayingMatchRecord[];
  homeDignitaries: HomeDignitaryRecord[];
  portalDetails: PortalDetailsConfig;
  panchayatLocks: Partial<Record<PanchayatId, PanchayatLockRecord>>;
  subdivisionAccounts: Partial<Record<PanchayatId, SubdivisionAccountRecord>>;
  lastSyncedAt: string | null;
  saveOfflineSnapshotNow: () => string | null;
  signInWithGoogle: () => Promise<User | null>;
  signInAsAdminWithGoogle: () => Promise<SiSignInResult>;
  signInAsAdmin: (userId: string, password: string) => Promise<SiSignInResult>;
  signInAsSi: (loginId: string, password: string) => Promise<SiSignInResult>;
  signInAsJudge: (loginId: string, password: string) => Promise<JudgeSignInResult>;
  signInAsReportingOfficer: (loginId: string, password: string) => Promise<ReportingSignInResult>;
  signInAsCounselingVerifier: (loginId: string, password: string) => Promise<CounselingVerifierSignInResult>;
  signInAsCounselingApptDesk: (loginId: string, password: string) => Promise<CounselingApptDeskSignInResult>;
  signInAsSubdivision: (userId: string, password: string) => Promise<SubdivisionSignInResult>;
  signOutUser: () => Promise<void>;
  refreshRoleAccess: () => Promise<void>;
  authError: string | null;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [roleLoading, setRoleLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isPrimaryAdmin, setIsPrimaryAdmin] = useState(false);
  const [isSiOfficial, setIsSiOfficial] = useState(false);
  const [staffAccess, setStaffAccess] = useState<StaffAccessRecord | null>(null);
  const [judgeAccount, setJudgeAccount] = useState<JudgeAccountRecord | null>(null);
  const [reportingAccount, setReportingAccount] = useState<ReportingAccountRecord | null>(null);
  const [counselingVerifierAccount, setCounselingVerifierAccount] =
    useState<CounselingVerifierAccountRecord | null>(null);
  const [counselingApptDeskAccount, setCounselingApptDeskAccount] =
    useState<CounselingAppointmentDeskAccountRecord | null>(null);
  const [subdivisionAccount, setSubdivisionAccount] = useState<SubdivisionAccountRecord | null>(null);
  const [portalConfig, setPortalConfig] = useState<PortalConfig>(() => loadCachedPortalConfig());
  const [configLoadedFromDb, setConfigLoadedFromDb] = useState(false);
  const [publishedResults, setPublishedResults] = useState<EventResultRecord[]>(() => loadCachedPublishedResults());
  const [liveNotices, setLiveNotices] = useState<LiveNotice[]>(() => loadCachedLiveNotices());
  const [dpscNotices, setDpscNotices] = useState<OfficialNoticeRecord[]>(() => {
    try {
      const raw = localStorage.getItem('n24p_dpsc_notices_cache_v1');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as OfficialNoticeRecord[]) : [];
    } catch {
      return [];
    }
  });
  const [galleryPhotos, setGalleryPhotos] = useState<GalleryPhotoRecord[]>([]);
  const [officialForms, setOfficialForms] = useState<OfficialFormRecord[]>([]);
  const [liveTickerNotices, setLiveTickerNotices] = useState<LiveTickerNotice[]>(() => loadCachedLiveTickerNotices());
  const [guestWelcome, setGuestWelcome] = useState<GuestWelcomeConfig | null>(() => loadCachedGuestWelcome());
  const [tvStage, setTvStage] = useState<TvStageConfig | null>(() => loadCachedTvStage());
  const [callingDeskAlerts, setCallingDeskAlerts] = useState<CallingDeskAlertRecord[]>(() =>
    loadCachedCallingDeskAlerts()
  );
  const [nowPlayingMatches, setNowPlayingMatches] = useState<NowPlayingMatchRecord[]>(() =>
    loadCachedNowPlayingMatches()
  );
  const [homeDignitaries, setHomeDignitaries] = useState<HomeDignitaryRecord[]>([]);
  const [portalDetails, setPortalDetails] = useState<PortalDetailsConfig>(DEFAULT_PORTAL_DETAILS);
  const [panchayatLocks, setPanchayatLocks] = useState<Partial<Record<PanchayatId, PanchayatLockRecord>>>({});
  const [subdivisionAccounts, setSubdivisionAccounts] = useState<
    Partial<Record<PanchayatId, SubdivisionAccountRecord>>
  >({});
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => getLastOfflineSyncTime());
  const [authError, setAuthError] = useState<string | null>(null);

  const resolveRoles = useCallback(async (currentUser: User | null) => {
    if (!currentUser) {
      setIsAdmin(false);
      setIsPrimaryAdmin(false);
      setIsSiOfficial(false);
      setStaffAccess(null);
      setJudgeAccount(null);
      setReportingAccount(null);
      setCounselingVerifierAccount(null);
      setCounselingApptDeskAccount(null);
      setSubdivisionAccount(null);
      setRoleLoading(false);
      return;
    }

    const emailLower = (currentUser.email || '').trim().toLowerCase();
    const isJudgeAuthEmail = emailLower.endsWith(`@${JUDGE_AUTH_DOMAIN}`);
    const isReportingAuthEmail = emailLower.endsWith(`@${REPORTING_AUTH_DOMAIN}`);
    const isVerifierAuthEmail = emailLower.endsWith(`@${COUNSELING_VERIFIER_AUTH_DOMAIN}`);
    const isApptDeskAuthEmail = emailLower.endsWith(`@${COUNSELING_APPT_DESK_AUTH_DOMAIN}`);
    const isSubdivisionAuthEmail = emailLower.endsWith(`@${SUBDIVISION_AUTH_DOMAIN}`);

    if (isVerifierAuthEmail) {
      setRoleLoading(true);
      setIsPrimaryAdmin(false);
      setIsSiOfficial(false);
      setIsAdmin(false);
      setStaffAccess(null);
      setJudgeAccount(null);
      setReportingAccount(null);
      setCounselingApptDeskAccount(null);
      setSubdivisionAccount(null);
      try {
        const verSnap = await getDoc(doc(db, 'counselingVerifiers', currentUser.uid));
        if (verSnap.exists()) {
          const data = verSnap.data() as CounselingVerifierAccountRecord;
          setCounselingVerifierAccount(data.active ? data : null);
        } else {
          setCounselingVerifierAccount(null);
        }
      } catch {
        setCounselingVerifierAccount(null);
      }
      setRoleLoading(false);
      return;
    }

    if (isApptDeskAuthEmail) {
      setRoleLoading(true);
      setIsPrimaryAdmin(false);
      setIsSiOfficial(false);
      setIsAdmin(false);
      setStaffAccess(null);
      setJudgeAccount(null);
      setReportingAccount(null);
      setCounselingVerifierAccount(null);
      setSubdivisionAccount(null);
      try {
        const apptSnap = await getDoc(doc(db, 'counselingAppointmentDesks', currentUser.uid));
        if (apptSnap.exists()) {
          const data = apptSnap.data() as CounselingAppointmentDeskAccountRecord;
          setCounselingApptDeskAccount(data.active ? data : null);
        } else {
          setCounselingApptDeskAccount(null);
        }
      } catch {
        setCounselingApptDeskAccount(null);
      }
      setRoleLoading(false);
      return;
    }

    setCounselingVerifierAccount(null);
    setCounselingApptDeskAccount(null);

    if (isJudgeAuthEmail) {
      setRoleLoading(true);
      setIsPrimaryAdmin(false);
      setIsSiOfficial(false);
      setIsAdmin(false);
      setStaffAccess(null);
      setReportingAccount(null);
      setSubdivisionAccount(null);
      try {
        const judgeSnap = await getDoc(doc(db, 'judgeAccounts', currentUser.uid));
        if (judgeSnap.exists()) {
          const data = judgeSnap.data() as JudgeAccountRecord;
          setJudgeAccount(data.active ? data : null);
        } else {
          setJudgeAccount(null);
        }
      } catch {
        setJudgeAccount(null);
      }
      setRoleLoading(false);
      return;
    }

    if (isReportingAuthEmail) {
      setRoleLoading(true);
      setIsPrimaryAdmin(false);
      setIsSiOfficial(false);
      setIsAdmin(false);
      setStaffAccess(null);
      setJudgeAccount(null);
      setSubdivisionAccount(null);
      try {
        const repSnap = await getDoc(doc(db, 'reportingAccounts', currentUser.uid));
        if (repSnap.exists()) {
          const data = repSnap.data() as ReportingAccountRecord;
          setReportingAccount(data.active ? data : null);
        } else {
          setReportingAccount(null);
        }
      } catch {
        setReportingAccount(null);
      }
      setRoleLoading(false);
      return;
    }

    if (isSubdivisionAuthEmail) {
      setRoleLoading(true);
      setIsPrimaryAdmin(false);
      setIsSiOfficial(false);
      setIsAdmin(false);
      setStaffAccess(null);
      setJudgeAccount(null);
      setReportingAccount(null);
      try {
        const subSnap = await getDocs(
          query(collection(db, 'subdivision_accounts'), where('uid', '==', currentUser.uid), limit(1))
        );
        if (!subSnap.empty) {
          const data = subSnap.docs[0].data() as SubdivisionAccountRecord;
          setSubdivisionAccount(data.active !== false ? data : null);
        } else {
          setSubdivisionAccount(null);
        }
      } catch {
        setSubdivisionAccount(null);
      }
      setRoleLoading(false);
      return;
    }

    const isGoogleProvider =
      currentUser.providerData.some((p) => p.providerId === 'google.com') &&
      !currentUser.providerData.some((p) => p.providerId === 'password');

    if (isGoogleProvider) {
      if (!ALLOWED_GOOGLE_ADMINS.includes(emailLower)) {
        setIsAdmin(false);
        setIsPrimaryAdmin(false);
        setIsSiOfficial(false);
        setStaffAccess(null);
        setJudgeAccount(null);
        setReportingAccount(null);
        setSubdivisionAccount(null);
        setRoleLoading(false);
        setAuthError('Access Denied: Unauthorized Google account.');
        await signOut(auth);
        return;
      }

      setAuthError(null);
      setJudgeAccount(null);
      setReportingAccount(null);
      setSubdivisionAccount(null);
      setStaffAccess(null);
      setIsSiOfficial(false);
      setIsPrimaryAdmin(true);
      setIsAdmin(true);
      setRoleLoading(false);
      return;
    }

    if (emailLower === SI_AUTH_EMAIL) {
      setAuthError(null);
      setJudgeAccount(null);
      setReportingAccount(null);
      setSubdivisionAccount(null);
      setStaffAccess(null);
      setIsSiOfficial(true);
      setIsPrimaryAdmin(false);
      setIsAdmin(false);
      setRoleLoading(false);
      return;
    }

    if (emailLower === DPSC_AUTH_EMAIL) {
      setAuthError(null);
      setJudgeAccount(null);
      setReportingAccount(null);
      setSubdivisionAccount(null);
      setStaffAccess(null);
      setIsSiOfficial(true);
      setIsPrimaryAdmin(false);
      setIsAdmin(true);
      setRoleLoading(false);
      return;
    }

    if (ALLOWED_GOOGLE_ADMINS.includes(emailLower)) {
      setAuthError(null);
      setJudgeAccount(null);
      setReportingAccount(null);
      setSubdivisionAccount(null);
      setStaffAccess(null);
      setIsSiOfficial(false);
      setIsPrimaryAdmin(true);
      setIsAdmin(true);
      setRoleLoading(false);
      return;
    }

    // Fail-closed check for staffAccess accounts before granting password-admin (matching firestore.rules isPasswordAdmin).
    setRoleLoading(true);
    setAuthError(null);
    setJudgeAccount(null);
    setReportingAccount(null);
    setSubdivisionAccount(null);
    setIsSiOfficial(false);
    setIsPrimaryAdmin(false);
    setIsAdmin(false);
    setStaffAccess(null);

    try {
      const adminSnap = await getDoc(doc(db, 'admins', currentUser.uid));
      if (adminSnap.exists()) {
        setIsAdmin(true);
        setRoleLoading(false);
        return;
      }
    } catch {
      // Ignore lookup failures and continue checking role rules
    }

    if (emailLower) {
      try {
        const staffSnap = await getDoc(doc(db, 'staffAccess', emailLower));
        if (staffSnap.exists()) {
          const data = staffSnap.data() as StaffAccessRecord;
          setStaffAccess(data.active ? data : null);
          setRoleLoading(false);
          return;
        }
      } catch {
        setStaffAccess(null);
      }
    }

    const isPasswordProvider = currentUser.providerData.some((p) => p.providerId === 'password');
    if (isPasswordProvider && emailLower.length > 0) {
      setIsSiOfficial(false);
      setIsPrimaryAdmin(true);
      setIsAdmin(true);
    }

    setRoleLoading(false);
  }, []);

  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      const firebaseErr = err as { code?: string; message?: string };
      const message = firebaseErr?.message || (err instanceof Error ? err.message : String(err));
      if (message && !message.includes('popup-closed-by-user')) {
        setAuthError(message);
      }
    });

    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      void resolveRoles(u);
    });
    return () => unsub();
  }, [resolveRoles]);

  useEffect(() => {
    const q = query(collection(db, 'homeDignitaries'), where('active', '==', true), limit(24));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<HomeDignitaryRecord, 'id'>) }))
          .sort((a, b) => {
            if (a.displayOrder !== b.displayOrder) return a.displayOrder - b.displayOrder;
            return a.fullName.localeCompare(b.fullName);
          });
        setHomeDignitaries(list);
      },
      (err) => {
        console.warn('homeDignitaries listener offline/error:', err);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'settings', 'portal_details'),
      (snap) => {
        if (snap.exists()) {
          const raw = snap.data() as Partial<PortalDetailsConfig>;
          const replaceLegacyAddr = (val?: string) =>
            (val || '')
              .replace(/Sikshabhaban,\s*97\/97A,?\s*K\.?N\.?C\.?\s*Road,\s*Barasat,\s*Kolkata\s*[–-]\s*700124,\s*North 24 Parganas,\s*West Bengal/gi, DEFAULT_PORTAL_DETAILS.officeAddress)
              .replace(/Sikshabhaban,\s*97\/97A,?\s*K\.?N\.?C\.?\s*Road,\s*Barasat\s*[–-]\s*700124/gi, DEFAULT_PORTAL_DETAILS.officeAddress)
              .replace(/Sikshabhaban,\s*Barasat\s*[–-]\s*700124/gi, DEFAULT_PORTAL_DETAILS.officeAddress)
              .replace(/Sikshabhaban,\s*Barasat/gi, DEFAULT_PORTAL_DETAILS.officeAddress)
              .replace(/Sikshabhaban/gi, DEFAULT_PORTAL_DETAILS.officeAddress);
          setPortalDetails({
            officeAddress: replaceLegacyAddr(raw.officeAddress) || DEFAULT_PORTAL_DETAILS.officeAddress,
            officeHours: raw.officeHours || DEFAULT_PORTAL_DETAILS.officeHours,
            helplinePhone: raw.helplinePhone || DEFAULT_PORTAL_DETAILS.helplinePhone,
            officialEmail: raw.officialEmail || DEFAULT_PORTAL_DETAILS.officialEmail,
            helpdeskNote: replaceLegacyAddr(raw.helpdeskNote) || DEFAULT_PORTAL_DETAILS.helpdeskNote,
            visitingHours: replaceLegacyAddr(raw.visitingHours) || DEFAULT_PORTAL_DETAILS.visitingHours,
            totalSchools: raw.totalSchools || DEFAULT_PORTAL_DETAILS.totalSchools,
            totalTeachers: raw.totalTeachers || DEFAULT_PORTAL_DETAILS.totalTeachers,
            totalStudents: raw.totalStudents || DEFAULT_PORTAL_DETAILS.totalStudents,
            rtiOfficers:
              Array.isArray(raw.rtiOfficers) && raw.rtiOfficers.length > 0
                ? raw.rtiOfficers.map((o) => ({ ...o, room: replaceLegacyAddr(o.room) }))
                : DEFAULT_PORTAL_DETAILS.rtiOfficers,
            chairmanAppointmentEnabled: raw.chairmanAppointmentEnabled !== false,
            grievanceEnabled: raw.grievanceEnabled !== false,
            updatedBy: raw.updatedBy,
            updatedAt: raw.updatedAt,
          });
        } else {
          setPortalDetails(DEFAULT_PORTAL_DETAILS);
        }
      },
      (err) => {
        console.warn('portal_details listener offline/error:', err);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'portalConfig', PORTAL_CONFIG_DOC_ID),
      (snap) => {
        if (snap.exists()) {
          const raw = snap.data() as Partial<PortalConfig>;
          const isLegacyCircleDoc = isLegacyGaighataPortalConfig(raw);
          const mergedBase = isLegacyCircleDoc
            ? {
                ...raw,
                seasonLabel: DEFAULT_PORTAL_CONFIG.seasonLabel,
                circleName: DEFAULT_PORTAL_CONFIG.circleName,
                districtLabel: DEFAULT_PORTAL_CONFIG.districtLabel,
                venue: DEFAULT_PORTAL_CONFIG.venue,
                eventDates: DEFAULT_PORTAL_CONFIG.eventDates,
                announcement: DEFAULT_PORTAL_CONFIG.announcement,
                panchayats: DEFAULT_PORTAL_CONFIG.panchayats,
              }
            : raw;

          const normalizedConfig: PortalConfig = {
            ...DEFAULT_PORTAL_CONFIG,
            ...mergedBase,
            submissionDeadlineIso:
              typeof mergedBase.submissionDeadlineIso === 'string' && mergedBase.submissionDeadlineIso.trim()
                ? mergedBase.submissionDeadlineIso.trim()
                : DEFAULT_PORTAL_CONFIG.submissionDeadlineIso,
            submissionDeadlineLabel:
              typeof mergedBase.submissionDeadlineLabel === 'string' && mergedBase.submissionDeadlineLabel.trim()
                ? mergedBase.submissionDeadlineLabel.trim()
                : DEFAULT_PORTAL_CONFIG.submissionDeadlineLabel,
            groups:
              Array.isArray(mergedBase.groups) && mergedBase.groups.length > 0
                ? mergedBase.groups
                : DEFAULT_PORTAL_CONFIG.groups,
            events:
              Array.isArray(mergedBase.events) && mergedBase.events.length > 0
                ? mergedBase.events
                : DEFAULT_PORTAL_CONFIG.events,
            panchayats: mergeOfficialPanchayats(mergedBase.panchayats),
            committeeMembers: Array.isArray(mergedBase.committeeMembers) ? mergedBase.committeeMembers : [],
            websiteDesigner: typeof mergedBase.websiteDesigner === 'string' ? mergedBase.websiteDesigner : '',
            appDownloadEnabled:
              typeof mergedBase.appDownloadEnabled === 'boolean'
                ? mergedBase.appDownloadEnabled
                : DEFAULT_PORTAL_CONFIG.appDownloadEnabled,
            appDownloadUrl:
              typeof mergedBase.appDownloadUrl === 'string' && /^https?:\/\/\S+$/i.test(mergedBase.appDownloadUrl.trim())
                ? mergedBase.appDownloadUrl.trim()
                : DEFAULT_PORTAL_CONFIG.appDownloadUrl,
            appDownloadTitle:
              typeof mergedBase.appDownloadTitle === 'string' && mergedBase.appDownloadTitle.trim()
                ? mergedBase.appDownloadTitle.trim()
                : DEFAULT_PORTAL_CONFIG.appDownloadTitle,
            appDownloadVersion:
              typeof mergedBase.appDownloadVersion === 'string' && mergedBase.appDownloadVersion.trim()
                ? mergedBase.appDownloadVersion.trim()
                : DEFAULT_PORTAL_CONFIG.appDownloadVersion,
            appDownloadNotes:
              typeof mergedBase.appDownloadNotes === 'string'
                ? mergedBase.appDownloadNotes.trim()
                : DEFAULT_PORTAL_CONFIG.appDownloadNotes,
            appDownloadUpdatedAt:
              typeof mergedBase.appDownloadUpdatedAt === 'string' ? mergedBase.appDownloadUpdatedAt.trim() : '',
          };
          setPortalConfig(normalizedConfig);
          setConfigLoadedFromDb(true);
          const synced = saveCachedPortalConfig(normalizedConfig);
          if (synced) setLastSyncedAt(synced);

          // Automatically upgrade legacy Circle config doc to North 24 Parganas District config when an Admin loads
          if (isLegacyCircleDoc && isAdmin && user) {
            void setDoc(
              doc(db, 'portalConfig', PORTAL_CONFIG_DOC_ID),
              buildSafePortalConfigPayload(normalizedConfig, user.uid, serverTimestamp())
            ).catch(() => {
              // Non-fatal background upgrade
            });
          }
        } else {
          setPortalConfig(DEFAULT_PORTAL_CONFIG);
          setConfigLoadedFromDb(false);
        }
      },
      (err) => {
        console.warn('portalConfig listener offline/error (using cached schedule):', err);
      }
    );
    return () => unsub();
  }, [isAdmin, user]);

  useEffect(() => {
    const q = query(collection(db, 'results'), where('published', '==', true));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventResultRecord, 'id'>) }));
        setPublishedResults(list);
        const synced = saveCachedPublishedResults(list);
        if (synced) setLastSyncedAt(synced);
      },
      (err) => {
        const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
        const isOfflineErr =
          (typeof navigator !== 'undefined' && !navigator.onLine) ||
          msg.includes('offline') ||
          msg.includes('unavailable') ||
          msg.includes('network');
        if (isOfflineErr) {
          console.warn('results listener offline (serving cached results):', err);
          return;
        }
        handleFirestoreError(err, OperationType.LIST, 'results');
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'liveNotices'), where('active', '==', true));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<LiveNotice, 'id'>) }))
          .sort((a, b) => {
            if (a.priority !== b.priority) return a.priority === 'urgent' ? -1 : 1;
            const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return bSec - aSec;
          });
        setLiveNotices(list);
        saveCachedLiveNotices(list);
      },
      (err) => {
        console.warn('liveNotices listener offline/error (using cached notices):', err);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'callingDeskAlerts'), where('active', '==', true), limit(30));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CallingDeskAlertRecord, 'id'>) }))
          .sort((a, b) => {
            if (a.callStage !== b.callStage) return a.callStage === 'Final Call' ? -1 : 1;
            const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return bSec - aSec;
          });
        setCallingDeskAlerts(list);
        const synced = saveCachedCallingDeskAlerts(list);
        if (synced) setLastSyncedAt(synced);
      },
      (err) => {
        console.warn('callingDeskAlerts listener offline/error (serving cached alerts):', err);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'nowPlayingMatches'), where('active', '==', true), limit(30));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<NowPlayingMatchRecord, 'id'>) }))
          .sort((a, b) => {
            const aSec = (a.startedAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const bSec = (b.startedAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return bSec - aSec;
          });
        setNowPlayingMatches(list);
        const synced = saveCachedNowPlayingMatches(list);
        if (synced) setLastSyncedAt(synced);
      },
      (err) => {
        console.warn('nowPlayingMatches listener offline/error (serving cached matches):', err);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'live_notices'), where('isActive', '==', true), limit(30));
    const typeRank: Record<LiveTickerNotice['type'], number> = { urgent: 0, guest: 1, info: 2 };
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<LiveTickerNotice, 'id'>) }))
          .sort((a, b) => {
            const rankDiff = (typeRank[a.type] ?? 2) - (typeRank[b.type] ?? 2);
            if (rankDiff !== 0) return rankDiff;
            const aSec = (a.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const bSec = (b.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return bSec - aSec;
          });
        setLiveTickerNotices(list);
        const synced = saveCachedLiveTickerNotices(list);
        if (synced) setLastSyncedAt(synced);
      },
      (err) => {
        console.warn('live_notices listener offline/error (serving cached ticker):', err);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'dpscNotices'), where('isActive', '==', true), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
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
          });
        setDpscNotices(list);
        try {
          localStorage.setItem('n24p_dpsc_notices_cache_v1', JSON.stringify(list));
        } catch {
          // ignore quota/storage errors
        }
      },
      (err) => {
        console.warn('dpscNotices listener offline/error (serving cached notices):', err);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'photoGallery'), where('isActive', '==', true), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<GalleryPhotoRecord, 'id'>) }))
          .sort((a, b) => {
            if ((a.displayOrder ?? 100) !== (b.displayOrder ?? 100)) {
              return (a.displayOrder ?? 100) - (b.displayOrder ?? 100);
            }
            const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return bSec - aSec;
          });
        setGalleryPhotos(list);
      },
      (err) => {
        console.warn('photoGallery listener offline/error:', err);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'officialForms'), where('isActive', '==', true), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<OfficialFormRecord, 'id'>) }))
          .sort((a, b) => {
            const codeDiff = (a.formCode || '').localeCompare(b.formCode || '');
            if (codeDiff !== 0) return codeDiff;
            return (a.title || '').localeCompare(b.title || '');
          });
        setOfficialForms(list);
      },
      (err) => {
        console.warn('officialForms listener offline/error:', err);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const ref = doc(db, 'settings', 'guest_welcome');
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          setGuestWelcome(null);
          saveCachedGuestWelcome(null);
          return;
        }
        const data = snap.data() as GuestWelcomeConfig;
        setGuestWelcome(data);
        const synced = saveCachedGuestWelcome(data);
        if (synced) setLastSyncedAt(synced);
      },
      (err) => {
        console.warn('settings/guest_welcome listener offline/error (serving cached welcome):', err);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const ref = doc(db, 'settings', 'tv_stage');
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          setTvStage(null);
          saveCachedTvStage(null);
          return;
        }
        const data = snap.data() as TvStageConfig;
        setTvStage(data);
        const synced = saveCachedTvStage(data);
        if (synced) setLastSyncedAt(synced);
      },
      (err) => {
        console.warn('settings/tv_stage listener offline/error (serving cached stage):', err);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const hasOfficialAccess = isAdmin || isSiOfficial;
    const locksSource = hasOfficialAccess
      ? collection(db, 'panchayatLocks')
      : query(collection(db, 'panchayatLocks'), where('closed', '==', true));
    const unsub = onSnapshot(
      locksSource,
      (snap) => {
        const next: Partial<Record<PanchayatId, PanchayatLockRecord>> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as PanchayatLockRecord;
          if (data?.panchayatId) {
            next[data.panchayatId] = data;
          }
        });
        setPanchayatLocks(next);
      },
      (err) => {
        console.warn('panchayatLocks listener offline/error:', err);
      }
    );
    return () => unsub();
  }, [isAdmin, isSiOfficial]);

  useEffect(() => {
    const hasOfficialAccess = isAdmin || isSiOfficial;
    const accountsSource = hasOfficialAccess
      ? collection(db, 'subdivision_accounts')
      : query(collection(db, 'subdivision_accounts'), where('isLocked', '==', true));
    const unsubs: Array<() => void> = [];
    unsubs.push(
      onSnapshot(
        accountsSource,
        (snap) => {
          setSubdivisionAccounts((prev) => {
            const next: Partial<Record<PanchayatId, SubdivisionAccountRecord>> = hasOfficialAccess
              ? {}
              : { ...prev };
            snap.docs.forEach((d) => {
              const data = d.data() as SubdivisionAccountRecord;
              if (data?.subdivisionId) {
                next[data.subdivisionId] = data;
              }
            });
            return next;
          });
        },
        (err) => {
          console.warn('subdivision_accounts listener offline/error:', err);
        }
      )
    );

    if (!hasOfficialAccess && subdivisionAccount?.subdivisionId) {
      const assignedId = subdivisionAccount.subdivisionId;
      unsubs.push(
        onSnapshot(
          doc(db, 'subdivision_accounts', assignedId),
          (snap) => {
            if (snap.exists()) {
              const data = snap.data() as SubdivisionAccountRecord;
              setSubdivisionAccount(data.active !== false ? data : null);
              setSubdivisionAccounts((prev) => ({ ...prev, [assignedId]: data }));
            }
          },
          () => {
            // ignore offline error
          }
        )
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [isAdmin, isSiOfficial, subdivisionAccount?.subdivisionId]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      const res = await signInWithPopup(auth, googleProvider);
      return res.user;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (!message.includes('popup-closed-by-user')) {
        setAuthError(message);
      }
      return null;
    }
  };

  const signInAsAdminWithGoogle = async (): Promise<SiSignInResult> => {
    setAuthError(null);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    try {
      const res = await signInWithPopup(auth, provider);
      const emailLower = (res.user.email || '').trim().toLowerCase();
      if (!ALLOWED_GOOGLE_ADMINS.includes(emailLower)) {
        await signOut(auth);
        const deniedMsg = 'Access Denied: Unauthorized Google account.';
        setUser(null);
        setIsAdmin(false);
        setIsPrimaryAdmin(false);
        setIsSiOfficial(false);
        setRoleLoading(false);
        setAuthError(deniedMsg);
        return { ok: false, message: deniedMsg };
      }

      setUser(res.user);
      setAuthReady(true);
      setJudgeAccount(null);
      setStaffAccess(null);
      setIsSiOfficial(false);
      setIsPrimaryAdmin(true);
      setIsAdmin(true);
      setRoleLoading(false);
      return { ok: true };
    } catch (err) {
      const firebaseErr = err as { code?: string; message?: string };
      const code = firebaseErr?.code || '';

      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, provider);
          return { ok: false, message: 'Redirecting to Google Sign-In...' };
        } catch (redirectErr) {
          const rMsg =
            (redirectErr as { message?: string })?.message ||
            (redirectErr instanceof Error ? redirectErr.message : String(redirectErr));
          setAuthError(rMsg);
          return { ok: false, message: rMsg };
        }
      }

      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return { ok: false, message: 'Google Sign-In was cancelled before completing.' };
      }

      const exactMessage =
        firebaseErr?.message || (err instanceof Error ? err.message : String(err));
      setAuthError(exactMessage);
      return { ok: false, message: exactMessage };
    }
  };

  const signInAsAdmin = async (userId: string, password: string): Promise<SiSignInResult> => {
    setAuthError(null);
    const trimmed = userId.trim();
    if (!trimmed) {
      return {
        ok: false,
        message: 'Please enter your User ID.',
      };
    }
    if (!password) {
      return {
        ok: false,
        message: 'Please enter your password.',
      };
    }

    const authEmail = trimmed.includes('@')
      ? trimmed.toLowerCase()
      : `${trimmed.toLowerCase()}@${ADMIN_AUTH_DOMAIN}`;

    if (
      authEmail.endsWith(`@${REPORTING_AUTH_DOMAIN}`) ||
      authEmail.endsWith(`@${JUDGE_AUTH_DOMAIN}`) ||
      authEmail.endsWith(`@${COUNSELING_VERIFIER_AUTH_DOMAIN}`) ||
      authEmail.endsWith(`@${SUBDIVISION_AUTH_DOMAIN}`) ||
      authEmail === SI_AUTH_EMAIL
    ) {
      return {
        ok: false,
        message: 'This account does not have Admin privileges. Please sign in through its assigned portal.',
      };
    }

    try {
      const cred = await signInWithEmailAndPassword(auth, authEmail, password);
      const signedEmail = (cred.user.email || '').trim().toLowerCase();

      if (
        !signedEmail ||
        signedEmail.endsWith(`@${REPORTING_AUTH_DOMAIN}`) ||
        signedEmail.endsWith(`@${JUDGE_AUTH_DOMAIN}`) ||
        signedEmail.endsWith(`@${COUNSELING_VERIFIER_AUTH_DOMAIN}`) ||
        signedEmail.endsWith(`@${SUBDIVISION_AUTH_DOMAIN}`) ||
        signedEmail === SI_AUTH_EMAIL
      ) {
        await signOut(auth);
        const deniedMsg = 'This account does not have Admin privileges. Please sign in through its assigned portal.';
        setUser(null);
        setIsAdmin(false);
        setIsPrimaryAdmin(false);
        setIsSiOfficial(false);
        setStaffAccess(null);
        setRoleLoading(false);
        setAuthError(deniedMsg);
        return { ok: false, message: deniedMsg };
      }

      const isAllowedAdminEmail = ALLOWED_GOOGLE_ADMINS.includes(signedEmail);
      const isDpscAdminEmail = signedEmail === DPSC_AUTH_EMAIL;
      let isDelegatedAdmin = false;
      let isStaffOnly = false;

      if (!isAllowedAdminEmail && !isDpscAdminEmail) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', cred.user.uid));
          isDelegatedAdmin = adminSnap.exists();
        } catch {
          isDelegatedAdmin = false;
        }
        if (!isDelegatedAdmin) {
          try {
            const staffSnap = await getDoc(doc(db, 'staffAccess', signedEmail));
            if (staffSnap.exists()) {
              isStaffOnly = true;
            }
          } catch {
            isStaffOnly = false;
          }
        }
      }

      if (isStaffOnly) {
        await signOut(auth);
        const deniedMsg = 'Access Denied: Ground Staff accounts cannot sign in to the Admin Console.';
        setUser(null);
        setIsAdmin(false);
        setIsPrimaryAdmin(false);
        setIsSiOfficial(false);
        setStaffAccess(null);
        setRoleLoading(false);
        setAuthError(deniedMsg);
        return { ok: false, message: deniedMsg };
      }

      setUser(cred.user);
      setAuthReady(true);
      setJudgeAccount(null);
      setReportingAccount(null);
      setSubdivisionAccount(null);
      setStaffAccess(null);
      setIsSiOfficial(isDpscAdminEmail);
      setIsPrimaryAdmin(isAllowedAdminEmail || (!isDpscAdminEmail && !isDelegatedAdmin));
      setIsAdmin(true);
      setRoleLoading(false);
      return { ok: true };
    } catch (err) {
      const firebaseErr = err as { code?: string; message?: string };
      const code = firebaseErr?.code || '';
      const exactMessage =
        firebaseErr?.message || (err instanceof Error ? err.message : String(err));
      const needsFirebaseSetup =
        code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found';
      setAuthError(exactMessage);
      return {
        ok: false,
        needsFirebaseSetup,
        message: exactMessage,
      };
    }
  };

  const signInAsSi = async (loginId: string, password: string): Promise<SiSignInResult> => {
    setAuthError(null);
    const cleanId = loginId.trim().toLowerCase();
    const isDpscId = cleanId === DPSC_LOGIN_ID || cleanId === DPSC_AUTH_EMAIL;
    const isLegacySiId = cleanId === SI_LOGIN_ID || cleanId === SI_AUTH_EMAIL;

    if (!isDpscId && !isLegacySiId) {
      return {
        ok: false,
        message: 'Invalid Login ID or password. Please check your official DPSC / District Official credentials.',
      };
    }
    if (!password || password.length < 6) {
      return {
        ok: false,
        message: 'Enter the official DPSC account password.',
      };
    }

    const authEmailToUse = isDpscId ? DPSC_AUTH_EMAIL : SI_AUTH_EMAIL;

    try {
      await signInWithEmailAndPassword(auth, authEmailToUse, password);
      return { ok: true };
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
        return {
          ok: false,
          needsFirebaseSetup: true,
          message:
            'Email/Password sign-in is not yet enabled in Firebase Authentication. Ask the Primary District Admin to enable it in Firebase Console.',
        };
      }
      if (code === 'auth/user-not-found') {
        return {
          ok: false,
          needsFirebaseSetup: true,
          message:
            'The DPSC Official account has not been activated in Firebase Authentication yet. Ask the Primary District Admin to create it in Firebase Console.',
        };
      }
      if (code === 'auth/too-many-requests') {
        return {
          ok: false,
          message: 'Too many failed sign-in attempts. Please wait a few minutes and try again.',
        };
      }
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        return {
          ok: false,
          needsFirebaseSetup: true,
          message:
            'Invalid Login ID or password. Confirm Email/Password sign-in is enabled and the DPSC Official user account exists in Firebase Console.',
        };
      }
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to sign in as DPSC Official.',
      };
    }
  };

  const signInAsJudge = async (loginId: string, password: string): Promise<JudgeSignInResult> => {
    setAuthError(null);
    const cleanId = normalizeJudgeLoginId(loginId);
    if (!isValidJudgeLoginId(cleanId)) {
      return {
        ok: false,
        message: 'Enter a valid Judge Login ID (3–32 letters, numbers, dots, hyphens, or underscores).',
      };
    }
    if (!password || password.length < 6) {
      return {
        ok: false,
        message: 'Enter your assigned Judge password (at least 6 characters).',
      };
    }

    try {
      const cred = await signInWithEmailAndPassword(auth, judgeLoginIdToAuthEmail(cleanId), password);
      const judgeSnap = await getDoc(doc(db, 'judgeAccounts', cred.user.uid));
      if (!judgeSnap.exists()) {
        await signOut(auth);
        return {
          ok: false,
          message: 'This login is not registered as an active Judge account. Contact the District Admin.',
        };
      }
      const record = judgeSnap.data() as JudgeAccountRecord;
      if (!record.active) {
        await signOut(auth);
        return {
          ok: false,
          message: 'Your Judge login has been deactivated by the District Admin.',
        };
      }
      setJudgeAccount(record);
      return { ok: true };
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
        return {
          ok: false,
          needsFirebaseSetup: true,
          message:
            'Password sign-in is not yet enabled in Firebase Authentication. Ask the District Admin to enable Email/Password sign-in once in Firebase Console.',
        };
      }
      if (code === 'auth/too-many-requests') {
        return {
          ok: false,
          message: 'Too many failed login attempts. Please wait a few minutes and try again.',
        };
      }
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        return {
          ok: false,
          message: 'Invalid Judge Login ID or password. Verify the credentials issued by District Admin.',
        };
      }
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to sign in to Judges Result Entry.',
      };
    }
  };

  const signInAsReportingOfficer = async (
    loginId: string,
    password: string
  ): Promise<ReportingSignInResult> => {
    setAuthError(null);
    const cleanId = normalizeReportingLoginId(loginId);
    if (!isValidReportingLoginId(cleanId)) {
      return {
        ok: false,
        message: 'Enter a valid Officer / Verifier Login ID (3–32 letters, numbers, dots, hyphens, or underscores).',
      };
    }
    if (!password || password.length < 6) {
      return {
        ok: false,
        message: 'Enter your assigned password (at least 6 characters).',
      };
    }

    try {
      const cred = await signInWithEmailAndPassword(auth, reportingLoginIdToAuthEmail(cleanId), password);
      const repSnap = await getDoc(doc(db, 'reportingAccounts', cred.user.uid));
      if (!repSnap.exists()) {
        await signOut(auth);
        return {
          ok: false,
          message: 'This login is not registered as an active Reporting Desk or Verifier account. Contact the District Admin.',
        };
      }
      const record = repSnap.data() as ReportingAccountRecord;
      if (!record.active) {
        await signOut(auth);
        return {
          ok: false,
          message: 'Your Reporting / Verifier login has been deactivated by the District Admin.',
        };
      }
      setReportingAccount(record);
      return { ok: true, account: record };
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
        return {
          ok: false,
          needsFirebaseSetup: true,
          message:
            'Password sign-in is not yet enabled in Firebase Authentication. Ask the District Admin to enable Email/Password sign-in once in Firebase Console.',
        };
      }
      if (code === 'auth/too-many-requests') {
        return {
          ok: false,
          message: 'Too many failed login attempts. Please wait a few minutes and try again.',
        };
      }
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        return {
          ok: false,
          message: 'Invalid Login ID or password. Verify the credentials issued by District Admin.',
        };
      }
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to sign in to Reporting & Verification Desk.',
      };
    }
  };

  const signInAsCounselingVerifier = async (
    loginId: string,
    password: string
  ): Promise<CounselingVerifierSignInResult> => {
    setAuthError(null);
    const cleanId = normalizeVerifierLoginId(loginId);
    if (!isValidVerifierLoginId(cleanId)) {
      return {
        ok: false,
        message: 'Enter a valid Verifier Login ID (3–32 letters, numbers, dots, hyphens, or underscores).',
      };
    }
    if (!password || password.length < 6) {
      return {
        ok: false,
        message: 'Enter your assigned password (at least 6 characters).',
      };
    }

    try {
      const cred = await signInWithEmailAndPassword(auth, verifierLoginIdToAuthEmail(cleanId), password);
      const verSnap = await getDoc(doc(db, 'counselingVerifiers', cred.user.uid));
      if (!verSnap.exists()) {
        await signOut(auth);
        return {
          ok: false,
          message: 'This login is not registered as an active Counseling Verification Desk account. Contact the Admin.',
        };
      }
      const record = verSnap.data() as CounselingVerifierAccountRecord;
      if (!record.active) {
        await signOut(auth);
        return {
          ok: false,
          message: 'Your Verification Desk login has been deactivated by the Admin.',
        };
      }
      setUser(cred.user);
      setAuthReady(true);
      setIsAdmin(false);
      setIsPrimaryAdmin(false);
      setIsSiOfficial(false);
      setStaffAccess(null);
      setJudgeAccount(null);
      setReportingAccount(null);
      setSubdivisionAccount(null);
      setCounselingApptDeskAccount(null);
      setCounselingVerifierAccount(record);
      setRoleLoading(false);
      return { ok: true, account: record };
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/too-many-requests') {
        return {
          ok: false,
          message: 'Too many failed login attempts. Please wait a few minutes and try again.',
        };
      }
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        return {
          ok: false,
          message: 'Invalid Verifier Login ID or password. Check the credentials issued by Admin.',
        };
      }
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to sign in to Verification Desk.',
      };
    }
  };

  const signInAsCounselingApptDesk = async (
    loginId: string,
    password: string
  ): Promise<CounselingApptDeskSignInResult> => {
    setAuthError(null);
    const cleanId = normalizeApptDeskLoginId(loginId);
    if (!isValidApptDeskLoginId(cleanId)) {
      return {
        ok: false,
        message: 'Enter a valid Appointment Desk Login ID (3–32 letters, numbers, dots, hyphens, or underscores).',
      };
    }
    if (!password || password.length < 6) {
      return {
        ok: false,
        message: 'Enter your assigned password (at least 6 characters).',
      };
    }

    try {
      const cred = await signInWithEmailAndPassword(auth, apptDeskLoginIdToAuthEmail(cleanId), password);
      const apptSnap = await getDoc(doc(db, 'counselingAppointmentDesks', cred.user.uid));
      if (!apptSnap.exists()) {
        await signOut(auth);
        return {
          ok: false,
          message: 'This login is not registered as an active Appointment Desk account. Contact the Admin.',
        };
      }
      const record = apptSnap.data() as CounselingAppointmentDeskAccountRecord;
      if (!record.active) {
        await signOut(auth);
        return {
          ok: false,
          message: 'Your Appointment Desk login has been deactivated by the Admin.',
        };
      }
      setUser(cred.user);
      setAuthReady(true);
      setIsAdmin(false);
      setIsPrimaryAdmin(false);
      setIsSiOfficial(false);
      setStaffAccess(null);
      setJudgeAccount(null);
      setReportingAccount(null);
      setSubdivisionAccount(null);
      setCounselingVerifierAccount(null);
      setCounselingApptDeskAccount(record);
      setRoleLoading(false);
      return { ok: true, account: record };
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/too-many-requests') {
        return {
          ok: false,
          message: 'Too many failed login attempts. Please wait a few minutes and try again.',
        };
      }
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        return {
          ok: false,
          message: 'Invalid Appointment Desk Login ID or password. Check the credentials issued by Admin.',
        };
      }
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to sign in to Appointment Desk.',
      };
    }
  };

  const signInAsSubdivision = async (
    userId: string,
    password: string
  ): Promise<SubdivisionSignInResult> => {
    setAuthError(null);
    const cleanId = normalizeSubdivisionLoginId(userId);
    if (!isValidSubdivisionLoginId(cleanId)) {
      return {
        ok: false,
        message: 'Enter a valid Sub-Division User ID (minimum 3 characters, letters/numbers only, no email needed).',
      };
    }
    if (!password || password.length < 6) {
      return {
        ok: false,
        message: 'Enter the password issued by the DPSC District Admin (minimum 6 characters).',
      };
    }

    try {
      const cred = await signInWithEmailAndPassword(auth, subdivisionLoginIdToAuthEmail(cleanId), password);
      const subSnap = await getDocs(
        query(collection(db, 'subdivision_accounts'), where('uid', '==', cred.user.uid), limit(1))
      );
      if (subSnap.empty) {
        await signOut(auth);
        return {
          ok: false,
          message: 'This User ID is not linked to any Sub-Division roster yet. Contact DPSC District Admin.',
        };
      }
      const record = subSnap.docs[0].data() as SubdivisionAccountRecord;
      if (record.active === false) {
        await signOut(auth);
        return {
          ok: false,
          message: 'This Sub-Division login has been paused/deactivated by the DPSC District Admin.',
        };
      }
      setSubdivisionAccount(record);
      return { ok: true, account: record };
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
        return {
          ok: false,
          needsFirebaseSetup: true,
          message:
            'Password sign-in is not yet enabled in Firebase Authentication. Ask District Admin to enable Email/Password sign-in in Firebase Console.',
        };
      }
      if (code === 'auth/too-many-requests') {
        return {
          ok: false,
          message: 'Too many failed login attempts. Please wait a few minutes and try again.',
        };
      }
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        return {
          ok: false,
          message: 'Invalid User ID or password. Verify the credentials created by DPSC District Admin.',
        };
      }
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to sign in to Sub-Division Portal.',
      };
    }
  };

  const signOutUser = async () => {
    setAuthError(null);
    setJudgeAccount(null);
    setReportingAccount(null);
    setSubdivisionAccount(null);
    await signOut(auth);
  };

  const refreshRoleAccess = async () => {
    await resolveRoles(auth.currentUser);
  };

  const saveOfflineSnapshotNow = () => {
    const synced = saveCachedPortalConfig(portalConfig);
    saveCachedPublishedResults(publishedResults);
    saveCachedLiveNotices(liveNotices);
    saveCachedLiveTickerNotices(liveTickerNotices);
    saveCachedGuestWelcome(guestWelcome);
    saveCachedTvStage(tvStage);
    saveCachedCallingDeskAlerts(callingDeskAlerts);
    saveCachedNowPlayingMatches(nowPlayingMatches);
    if (synced) setLastSyncedAt(synced);
    return synced;
  };

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        roleLoading,
        isAdmin,
        isPrimaryAdmin,
        isSiOfficial,
        hasAdminConsoleAccess: isAdmin || isSiOfficial,
        staffAccess,
        isActiveStaff: Boolean(staffAccess?.active),
        judgeAccount,
        isActiveJudge: Boolean(judgeAccount?.active),
        reportingAccount,
        isActiveReportingOfficer: Boolean(reportingAccount?.active),
        counselingVerifierAccount,
        isActiveCounselingVerifier: Boolean(counselingVerifierAccount?.active),
        counselingApptDeskAccount,
        isActiveCounselingApptDesk: Boolean(counselingApptDeskAccount?.active),
        subdivisionAccount,
        isActiveSubdivisionUser: Boolean(subdivisionAccount && subdivisionAccount.active !== false),
        portalConfig,
        configLoadedFromDb,
        publishedResults,
        liveNotices,
        dpscNotices,
        galleryPhotos,
        officialForms,
        liveTickerNotices,
        guestWelcome,
        tvStage,
        callingDeskAlerts,
        nowPlayingMatches,
        homeDignitaries,
        portalDetails,
        panchayatLocks,
        subdivisionAccounts,
        lastSyncedAt,
        saveOfflineSnapshotNow,
        signInWithGoogle,
        signInAsAdminWithGoogle,
        signInAsAdmin,
        signInAsSi,
        signInAsJudge,
        signInAsReportingOfficer,
        signInAsCounselingVerifier,
        signInAsCounselingApptDesk,
        signInAsSubdivision,
        signOutUser,
        refreshRoleAccess,
        authError,
        clearAuthError,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside FirebaseProvider');
  }
  return ctx;
}
