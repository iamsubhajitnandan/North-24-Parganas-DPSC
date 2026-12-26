import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CloudUpload,
  Download,
  ExternalLink,
  FileText,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Maximize2,
  Minimize2,
  PauseCircle,
  RotateCcw,
  Search,
  ShieldCheck,
  Tv,
  Undo2,
  Upload,
  UserCheck,
  UserX,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  CounselingDocumentsModal,
  type CounselingDocTab,
} from '../components/counseling/CounselingDocumentsModal';
import {
  VerificationDeskPanel,
  type VerificationSavePayload,
} from '../components/counseling/VerificationDeskPanel';
import {
  VerifierAccountsPanel,
  VerifierLoginModal,
} from '../components/counseling/VerifierAccountsPanel';
import { useFirebase } from '../context/FirebaseContext';
import { ASSET_IMAGES } from '../data/defaults';
import {
  buildInitialCounselingState,
  buildPublicBoardDoc,
  candidateDocId,
  COUNSELING_CHANNEL_NAME,
  COUNSELING_STORAGE_KEY,
  EVENT_META,
  exportAllotmentCsv,
  loadCounselingState,
  normalizeCandidateRecord,
  parseSchoolsCsv,
  playCounselingChime,
  saveCounselingState,
  sortSchoolsByCircle,
  type CandidateStatus,
  type CounselingActivityLog,
  type CounselingCandidate,
  type CounselingPublicBoardCandidate,
  type CounselingSchool,
  type CounselingState,
} from '../data/counselingData';
import { auth, db, type FirestoreErrorInfo } from '../lib/firebase';
import { OperationType, type AppRoute } from '../types/sports';

const SOUND_PREF_KEY = 'dpsc_counseling_sound_enabled';

function formatClock(iso?: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

function getCandidateStatusMeta(status: CandidateStatus): {
  label: string;
  spotlightBadge: string;
  cardClass: string;
  tagClass: string;
} {
  switch (status) {
    case 'allotted':
      return {
        label: 'ALLOTTED',
        spotlightBadge: 'bg-emerald-600 text-white border-emerald-700',
        cardClass: 'bg-emerald-50 border-emerald-500 text-emerald-950',
        tagClass: 'text-emerald-800',
      };
    case 'calling':
      return {
        label: 'IN PROGRESS',
        spotlightBadge: 'bg-amber-400 text-slate-950 border-amber-500',
        cardClass: 'bg-amber-50 border-amber-500 ring-2 ring-amber-400/70 text-slate-950',
        tagClass: 'text-amber-900',
      };
    case 'absent':
      return {
        label: 'ABSENT',
        spotlightBadge: 'bg-red-600 text-white border-red-700',
        cardClass: 'bg-red-50 border-red-400 text-red-950',
        tagClass: 'text-red-800',
      };
    case 'hold':
      return {
        label: 'ON HOLD',
        spotlightBadge: 'bg-slate-600 text-white border-slate-700',
        cardClass: 'bg-slate-100 border-slate-400 text-slate-800',
        tagClass: 'text-slate-700',
      };
    default:
      return {
        label: 'WAITING',
        spotlightBadge: 'bg-slate-200 text-slate-800 border-slate-300',
        cardClass: 'bg-white border-slate-300 text-slate-900',
        tagClass: 'text-slate-500',
      };
  }
}

function CouncilLogo({ className = 'size-12' }: { className?: string }) {
  const [err, setErr] = useState(false);
  if (err) {
    return (
      <div
        className={`${className} rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-xs shrink-0 border-2 border-amber-300`}
      >
        DPSC
      </div>
    );
  }
  return (
    <img
      src={ASSET_IMAGES.crest}
      alt="District Primary School Council (DPSC), North 24 Parganas Official Logo"
      referrerPolicy="no-referrer"
      onError={() => setErr(true)}
      className={`${className} rounded-full object-contain bg-white p-0.5 ring-2 ring-amber-400/90 shrink-0`}
    />
  );
}

export function CounselingPage({
  tvMode = false,
  onNavigate,
  onRequestAdminLogin,
}: {
  tvMode?: boolean;
  onNavigate?: (route: AppRoute) => void;
  onRequestAdminLogin?: () => void;
}) {
  const {
    user,
    authReady,
    roleLoading,
    isAdmin,
    isActiveCounselingVerifier,
    counselingVerifierAccount,
    signOutUser,
  } = useFirebase();
  const canManage = authReady && !roleLoading && Boolean(user) && isAdmin;
  const isVerifier = authReady && !roleLoading && Boolean(user) && isActiveCounselingVerifier;
  const isViewOnly = tvMode || !canManage;

  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<'counseling' | 'verification' | 'verifiers'>('counseling');
  const [verifierLoginOpen, setVerifierLoginOpen] = useState(false);
  const [verificationCandidateSl, setVerificationCandidateSl] = useState<number>(1);
  const [savingVerification, setSavingVerification] = useState(false);
  const [cloudSeeded, setCloudSeeded] = useState(false);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [seedingCloud, setSeedingCloud] = useState(false);
  const cloudSeededRef = useRef(false);

  const [state, setState] = useState<CounselingState>(() => loadCounselingState());
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem(SOUND_PREF_KEY) !== '0';
  });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{ text: string; tone: 'ok' | 'warn' | 'err' } | null>(null);

  // Admin selection & searchable school dropdown state
  const [selectedSchoolUdise, setSelectedSchoolUdise] = useState<string>('');
  const [schoolDropdownSearch, setSchoolDropdownSearch] = useState<string>('');
  const [schoolDropdownOpen, setSchoolDropdownOpen] = useState<boolean>(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  // Vacancy Board filters
  const [vacancySearch, setVacancySearch] = useState('');
  const [blockFilter, setBlockFilter] = useState('ALL');
  const [circleFilter, setCircleFilter] = useState('ALL');
  const [circleLetterFilter, setCircleLetterFilter] = useState('ALL');
  const [vacancyStatusFilter, setVacancyStatusFilter] = useState<'all' | 'available' | 'blocked'>('all');

  // Modals (no window.alert / window.confirm)
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [csvDraft, setCsvDraft] = useState('');
  const [csvError, setCsvError] = useState('');

  // Official Verification & Option Sheet + Office Memorandum Appointment Order Modal
  const [docModal, setDocModal] = useState<{
    open: boolean;
    tab: CounselingDocTab;
    candidateSl: number | null;
    overrideCandidate?: CounselingCandidate | null;
    forceBlankOption?: boolean;
  }>({ open: false, tab: 'form', candidateSl: null, overrideCandidate: null, forceBlankOption: false });

  // BroadcastChannel ref
  const channelRef = useRef<BroadcastChannel | null>(null);
  const lastEventIdRef = useRef<string>(state.lastEvent?.id || '');
  const soundEnabledRef = useRef<boolean>(soundEnabled);

  useEffect(() => {
    if (tvMode) {
      setActiveWorkspaceTab('counseling');
    } else if (isVerifier && !canManage) {
      setActiveWorkspaceTab('verification');
    } else if (!canManage && !isVerifier) {
      setActiveWorkspaceTab('counseling');
    }
  }, [tvMode, isVerifier, canManage]);

  useEffect(() => {
    cloudSeededRef.current = cloudSeeded;
  }, [cloudSeeded]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SOUND_PREF_KEY, soundEnabled ? '1' : '0');
    }
  }, [soundEnabled]);

  const showBanner = useCallback((text: string, tone: 'ok' | 'warn' | 'err' = 'ok') => {
    setFeedbackBanner({ text, tone });
    window.setTimeout(() => {
      setFeedbackBanner((cur) => (cur?.text === text ? null : cur));
    }, 5000);
  }, []);

  // BroadcastChannel + localStorage cross-tab real-time sync
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleIncomingState = (incoming: CounselingState) => {
      if (!incoming || !Array.isArray(incoming.candidates) || !Array.isArray(incoming.schools)) return;
      if (incoming.lastEvent?.id && incoming.lastEvent.id !== lastEventIdRef.current) {
        lastEventIdRef.current = incoming.lastEvent.id;
        if (soundEnabledRef.current) {
          const act = incoming.lastEvent.action;
          if (act === 'call') playCounselingChime('call');
          else if (act === 'allot') playCounselingChime('allot');
          else if (act === 'absent') playCounselingChime('absent');
          else if (act === 'undo') playCounselingChime('undo');
        }
      }
      setState(incoming);
    };

    if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel(COUNSELING_CHANNEL_NAME);
      channelRef.current = ch;
      ch.onmessage = (event) => {
        const data = event.data as { type?: string; payload?: CounselingState } | undefined;
        if (data?.type === 'SYNC_STATE' && data.payload) {
          handleIncomingState(data.payload);
        }
      };
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === COUNSELING_STORAGE_KEY && e.newValue) {
        try {
          handleIncomingState(JSON.parse(e.newValue) as CounselingState);
        } catch {
          // Ignore malformed payloads
        }
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener('storage', onStorage);
      if (channelRef.current) {
        channelRef.current.close();
        channelRef.current = null;
      }
    };
  }, []);

  // Real-time Firestore subscriptions (PII-isolated: public TV reads counselingPublicBoard; Admin & Verifier read counselingCandidates)
  useEffect(() => {
    if (!authReady || roleLoading) return;
    setCloudLoading(true);
    const hasPiiAccess = Boolean(user && (isAdmin || isActiveCounselingVerifier));

    const unsubMeta = onSnapshot(
      doc(db, 'counselingMeta', 'main'),
      (snap) => {
        if (!snap.exists()) {
          setCloudSeeded(false);
          setCloudLoading(false);
          return;
        }
        const data = snap.data() as {
          seeded?: boolean;
          activeCandidateSl?: number | null;
          lastEvent?: CounselingActivityLog | null;
          updatedAt?: string;
        };
        setCloudSeeded(Boolean(data.seeded));
        if (data.lastEvent?.id && data.lastEvent.id !== lastEventIdRef.current) {
          lastEventIdRef.current = data.lastEvent.id;
          if (soundEnabledRef.current) {
            const act = data.lastEvent.action;
            if (act === 'call') playCounselingChime('call');
            else if (act === 'allot') playCounselingChime('allot');
            else if (act === 'absent') playCounselingChime('absent');
            else if (act === 'undo') playCounselingChime('undo');
          }
        }
        setState((prev) => ({
          ...prev,
          activeCandidateSl:
            typeof data.activeCandidateSl === 'number'
              ? data.activeCandidateSl
              : prev.activeCandidateSl,
          lastEvent: data.lastEvent ?? prev.lastEvent,
          updatedAt: data.updatedAt || prev.updatedAt,
        }));
        setCloudLoading(false);
      },
      (err) => {
        console.error('counselingMeta listener error:', err);
        setCloudLoading(false);
      }
    );

    const unsubSchools = onSnapshot(
      collection(db, 'counselingSchools'),
      (snap) => {
        if (snap.empty) return;
        const list = sortSchoolsByCircle(
          snap.docs.map((d) => d.data() as CounselingSchool)
        );
        setState((prev) => ({ ...prev, schools: list }));
      },
      (err) => {
        console.error('counselingSchools listener error:', err);
      }
    );

    const candColName = hasPiiAccess ? 'counselingCandidates' : 'counselingPublicBoard';
    const unsubCands = onSnapshot(
      collection(db, candColName),
      (snap) => {
        if (snap.empty) return;
        const list = snap.docs
          .map((d) => {
            const raw = d.data() as Partial<CounselingCandidate> & Partial<CounselingPublicBoardCandidate> & { sl: number };
            return normalizeCandidateRecord(raw, { includePiiDefaults: hasPiiAccess });
          })
          .sort((a, b) => a.sl - b.sl);
        setState((prev) => ({ ...prev, candidates: list }));
      },
      (err) => {
        console.error(`${candColName} listener error:`, err);
      }
    );

    return () => {
      unsubMeta();
      unsubSchools();
      unsubCands();
    };
  }, [authReady, roleLoading, user, isAdmin, isActiveCounselingVerifier]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Close searchable school dropdown on outside click
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setSchoolDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const commitState = useCallback(
    (
      updater: (prev: CounselingState) => { next: CounselingState; chime?: 'call' | 'allot' | 'absent' | 'undo' }
    ) => {
      setState((prev) => {
        const { next, chime } = updater(prev);
        if (next.lastEvent?.id) {
          lastEventIdRef.current = next.lastEvent.id;
        }
        saveCounselingState(next);
        try {
          channelRef.current?.postMessage({ type: 'SYNC_STATE', payload: next });
        } catch {
          // Ignore postMessage error
        }
        if (chime && soundEnabledRef.current) {
          playCounselingChime(chime);
        }
        return next;
      });
    },
    []
  );

  // Derived lookup maps (schools always sorted alphabetically by Circle Name A–Z!)
  const sortedSchools = useMemo(() => sortSchoolsByCircle(state.schools), [state.schools]);

  const schoolByUdise = useMemo(() => {
    const map = new Map<string, CounselingSchool>();
    for (const sc of sortedSchools) map.set(sc.udise, sc);
    return map;
  }, [sortedSchools]);

  const stats = useMemo(() => {
    let allotted = 0;
    let absent = 0;
    let hold = 0;
    let waiting = 0;
    let lettersIssued = 0;
    for (const c of state.candidates) {
      if (c.status === 'allotted') {
        allotted++;
        if (c.appointmentIssuedAt) lettersIssued++;
      } else if (c.status === 'absent') absent++;
      else if (c.status === 'hold') hold++;
      else waiting++;
    }
    const pending = waiting + hold;
    const verifiedCount = state.candidates.filter(
      (c) => c.forwardedToCounseling || c.verificationStatus === 'verified'
    ).length;
    const totalSchools = sortedSchools.length;
    const blockedSchools = sortedSchools.filter((s) => s.status === 'blocked').length;
    const availableSchools = totalSchools - blockedSchools;
    return {
      totalCandidates: state.candidates.length,
      allotted,
      pending,
      absent,
      hold,
      lettersIssued,
      verifiedCount,
      totalSchools,
      availableSchools,
      blockedSchools,
    };
  }, [state.candidates, sortedSchools]);

  const verifiedReadyCandidates = useMemo(
    () =>
      [...state.candidates]
        .filter((c) => c.forwardedToCounseling && c.status !== 'allotted' && c.status !== 'absent')
        .sort((a, b) => a.sl - b.sl),
    [state.candidates]
  );

  const forwardedCandidates = useMemo(
    () =>
      [...state.candidates]
        .filter((c) => c.forwardedToCounseling)
        .sort((a, b) => a.sl - b.sl),
    [state.candidates]
  );

  // Also ensure local initial state enriches empty CSV fields once Admin/Verifier signs in
  useEffect(() => {
    if (!canManage && !isVerifier) return;
    setState((prev) => {
      let changed = false;
      const nextCands = prev.candidates.map((c) => {
        const enriched = normalizeCandidateRecord(c, { includePiiDefaults: true });
        if (
          enriched.guardianName !== c.guardianName ||
          enriched.contactNo !== c.contactNo ||
          enriched.email !== c.email ||
          enriched.address !== c.address
        ) {
          changed = true;
          return enriched;
        }
        return c;
      });
      return changed ? { ...prev, candidates: nextCands } : prev;
    });
  }, [canManage, isVerifier]);

  const activeCandidate: CounselingCandidate | null = useMemo(() => {
    if (state.activeCandidateSl !== null) {
      const found = state.candidates.find((c) => c.sl === state.activeCandidateSl);
      if (found) return found;
    }
    return (
      state.candidates.find((c) => c.status === 'calling') ||
      state.candidates.find((c) => c.status === 'waiting') ||
      state.candidates[0] ||
      null
    );
  }, [state.candidates, state.activeCandidateSl]);

  // NEXT CALLING candidate shown alongside Current Calling on the Big Screen
  const nextCandidate: CounselingCandidate | null = useMemo(() => {
    const curSl = activeCandidate?.sl ?? 0;
    return (
      state.candidates.find((c) => c.sl > curSl && c.status === 'waiting') ||
      state.candidates.find((c) => c.sl !== curSl && c.status === 'waiting') ||
      state.candidates.find((c) => c.sl !== curSl && c.status === 'hold') ||
      null
    );
  }, [state.candidates, activeCandidate]);

  const activeAllottedSchool = activeCandidate?.allottedSchoolUdise
    ? schoolByUdise.get(activeCandidate.allottedSchoolUdise) || null
    : null;

  // Available schools for dropdown (STRICT auto-block rule: ONLY available, sorted A–Z by Circle!)
  const availableSchools = useMemo(
    () => sortedSchools.filter((s) => s.status === 'available'),
    [sortedSchools]
  );

  const dropdownMatches = useMemo(() => {
    const q = schoolDropdownSearch.trim().toLowerCase();
    if (!q) return availableSchools.slice(0, 120);
    return availableSchools
      .filter((s) =>
        `${s.circle} ${s.udise} ${s.name} ${s.block} ${s.medium}`.toLowerCase().includes(q)
      )
      .slice(0, 120);
  }, [availableSchools, schoolDropdownSearch]);

  const selectedSchoolObj = selectedSchoolUdise ? schoolByUdise.get(selectedSchoolUdise) : undefined;
  const effectiveSelectedSchool =
    selectedSchoolObj && selectedSchoolObj.status === 'available' ? selectedSchoolObj : undefined;

  // Vacancy Board filter lists
  const circleLetters = useMemo(() => {
    const set = new Set<string>();
    for (const s of sortedSchools) {
      const ch = s.circle.trim().charAt(0).toUpperCase();
      if (ch) set.add(ch);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [sortedSchools]);

  const allBlocks = useMemo(
    () => Array.from(new Set(sortedSchools.map((s) => s.block))).sort((a, b) => a.localeCompare(b)),
    [sortedSchools]
  );

  const availableCirclesForFilter = useMemo(() => {
    const source = sortedSchools.filter((s) => {
      if (blockFilter !== 'ALL' && s.block !== blockFilter) return false;
      if (circleLetterFilter !== 'ALL' && s.circle.trim().charAt(0).toUpperCase() !== circleLetterFilter) return false;
      return true;
    });
    return Array.from(new Set(source.map((s) => s.circle))).sort((a, b) =>
      a.localeCompare(b, 'en', { sensitivity: 'base' })
    );
  }, [sortedSchools, blockFilter, circleLetterFilter]);

  const filteredVacancySchools = useMemo(() => {
    const q = vacancySearch.trim().toLowerCase();
    return sortedSchools.filter((s) => {
      if (circleLetterFilter !== 'ALL' && s.circle.trim().charAt(0).toUpperCase() !== circleLetterFilter) return false;
      if (blockFilter !== 'ALL' && s.block !== blockFilter) return false;
      if (circleFilter !== 'ALL' && s.circle !== circleFilter) return false;
      if (vacancyStatusFilter !== 'all' && s.status !== vacancyStatusFilter) return false;
      if (q) {
        const hay = `${s.udise} ${s.name} ${s.block} ${s.circle} ${s.medium} ${s.allottedToName || ''} ${
          s.allottedToSl ? `sl ${s.allottedToSl}` : ''
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sortedSchools, circleLetterFilter, blockFilter, circleFilter, vacancyStatusFilter, vacancySearch]);

  const makeLog = (action: CounselingActivityLog['action'], message: string): CounselingActivityLog => ({
    id: `${action}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    action,
    message,
  });

  // Automatically close privileged modals when signed out or unauthorized
  useEffect(() => {
    if (!canManage && !isVerifier) {
      setDocModal({ open: false, tab: 'form', candidateSl: null, overrideCandidate: null });
    }
    if (!canManage) {
      setResetModalOpen(false);
      setImportModalOpen(false);
      setSchoolDropdownOpen(false);
    }
  }, [canManage, isVerifier]);

  // Firestore strip-undefined helper so batch writes never fail on optional undefined fields
  const stripUndefined = <T extends Record<string, unknown>>(obj: T): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) out[k] = v;
    }
    return out;
  };

  const logCounselingFirestoreError = (
    error: unknown,
    operationType: OperationType,
    path: string
  ) => {
    const errInfo: FirestoreErrorInfo = {
      error: error instanceof Error ? error.message : String(error),
      operationType,
      path,
      authInfo: {
        userId: auth.currentUser?.uid,
        email: auth.currentUser?.email,
        emailVerified: auth.currentUser?.emailVerified,
        isAnonymous: auth.currentUser?.isAnonymous,
        tenantId: auth.currentUser?.tenantId,
        providerInfo:
          auth.currentUser?.providerData?.map((p) => ({
            providerId: p.providerId,
            email: p.email,
          })) || [],
      },
    };
    console.error('Counseling Firestore Error:', JSON.stringify(errInfo));
    return errInfo;
  };

  const clampStr = (val: unknown, max: number): string => String(val ?? '').slice(0, max);

  const clampInt = (val: unknown, min: number, max: number, fallback: number): number => {
    const num = Math.round(Number(val));
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, num));
  };

  const sanitizeQuals = (q: CounselingCandidate['qualifications']): CounselingCandidate['qualifications'] => ({
    madhyamik: {
      marksObtained: clampStr(q?.madhyamik?.marksObtained, 24),
      fullMarks: clampStr(q?.madhyamik?.fullMarks, 24),
      percent: clampStr(q?.madhyamik?.percent, 16),
    },
    hs: {
      marksObtained: clampStr(q?.hs?.marksObtained, 24),
      fullMarks: clampStr(q?.hs?.fullMarks, 24),
      percent: clampStr(q?.hs?.percent, 16),
    },
    graduation: {
      marksObtained: clampStr(q?.graduation?.marksObtained, 24),
      fullMarks: clampStr(q?.graduation?.fullMarks, 24),
      percent: clampStr(q?.graduation?.percent, 16),
    },
    training: {
      marksObtained: clampStr(q?.training?.marksObtained, 24),
      fullMarks: clampStr(q?.training?.fullMarks, 24),
      percent: clampStr(q?.training?.percent, 16),
    },
  });

  const syncCandidateToCloud = async (
    candidate: CounselingCandidate,
    extraSchools?: CounselingSchool[],
    activeSl?: number | null,
    lastEvent?: CounselingActivityLog | null
  ) => {
    if (!cloudSeededRef.current) return;
    const id = candidateDocId(candidate.sl);
    try {
      const batch = writeBatch(db);
      batch.set(
        doc(db, 'counselingCandidates', id),
        stripUndefined(candidate as unknown as Record<string, unknown>)
      );
      batch.set(
        doc(db, 'counselingPublicBoard', id),
        stripUndefined(buildPublicBoardDoc(candidate) as unknown as Record<string, unknown>)
      );
      if (extraSchools && extraSchools.length > 0) {
        for (const sc of extraSchools) {
          batch.set(
            doc(db, 'counselingSchools', sc.udise),
            stripUndefined(sc as unknown as Record<string, unknown>)
          );
        }
      }
      if (lastEvent !== undefined || activeSl !== undefined) {
        const metaUpdate: Record<string, unknown> = {
          updatedAt: candidate.updatedAt || new Date().toISOString(),
        };
        if (lastEvent !== undefined) metaUpdate.lastEvent = lastEvent;
        if (activeSl !== undefined) metaUpdate.activeCandidateSl = activeSl;
        batch.update(doc(db, 'counselingMeta', 'main'), metaUpdate);
      }
      await batch.commit();
    } catch (err) {
      const info = logCounselingFirestoreError(err, OperationType.WRITE, `counselingCandidates/${id}`);
      showBanner(
        `Saved locally. Cloud sync notice (${auth.currentUser?.email || 'signed-out'}): ${info.error}`,
        'warn'
      );
    }
  };

  const handleSeedCloudDatabase = async (sourceState?: CounselingState): Promise<boolean> => {
    if (!requireAdmin()) return false;
    const base = sourceState || state;
    setSeedingCloud(true);
    try {
      const batch = writeBatch(db);
      for (const c of base.candidates) {
        const norm = normalizeCandidateRecord(c, { includePiiDefaults: true });
        const id = candidateDocId(norm.sl);
        batch.set(
          doc(db, 'counselingCandidates', id),
          stripUndefined(norm as unknown as Record<string, unknown>)
        );
        batch.set(
          doc(db, 'counselingPublicBoard', id),
          stripUndefined(buildPublicBoardDoc(norm) as unknown as Record<string, unknown>)
        );
      }
      for (const sc of base.schools) {
        batch.set(
          doc(db, 'counselingSchools', sc.udise),
          stripUndefined(sc as unknown as Record<string, unknown>)
        );
      }
      batch.set(doc(db, 'counselingMeta', 'main'), {
        seeded: true,
        activeCandidateSl: base.activeCandidateSl ?? 1,
        lastEvent: base.lastEvent || makeLog('call', 'Live cloud database initialized for Verification & Appointment Desks.'),
        updatedAt: new Date().toISOString(),
      });
      await batch.commit();
      setCloudSeeded(true);
      cloudSeededRef.current = true;
      showBanner(
        `Live Cloud Database synced! All ${base.candidates.length} candidates (with CSV details) & ${base.schools.length} schools are live across Verification Desk, Appointment Desk & Big TV.`,
        'ok'
      );
      return true;
    } catch (err) {
      const info = logCounselingFirestoreError(err, OperationType.WRITE, 'counselingMeta/main');
      const roleLabel = canManage ? 'Admin' : isVerifier ? 'Verifier' : 'Guest';
      showBanner(
        `Cloud sync failed (${auth.currentUser?.email || 'signed-out'} · ${roleLabel}): ${info.error}`,
        'err'
      );
      return false;
    } finally {
      setSeedingCloud(false);
    }
  };

  const handleSaveVerification = async (payload: VerificationSavePayload): Promise<boolean> => {
    if (!canManage && !isVerifier) {
      showBanner('Access restricted: Only Admin or Verification Desk officer can save or forward.', 'err');
      return false;
    }
    const current = state.candidates.find((c) => c.sl === payload.sl);
    if (!current) return false;

    setSavingVerification(true);
    const nowIso = new Date().toISOString();
    const isNowVerified = payload.forwardToCounseling || current.forwardedToCounseling;
    const rawUpdated: CounselingCandidate = normalizeCandidateRecord(
      {
        ...current,
        ...payload.patch,
        verificationStatus: isNowVerified ? 'verified' : 'in_progress',
        verifiedByUid: user?.uid || current.verifiedByUid,
        verifiedByName: payload.patch.verifiedByName || current.verifiedByName,
        verifiedByDesignation: payload.patch.verifiedByDesignation || current.verifiedByDesignation,
        verifiedAt: isNowVerified ? nowIso : current.verifiedAt,
        forwardedToCounseling: isNowVerified,
        forwardedAt: payload.forwardToCounseling ? nowIso : current.forwardedAt,
        updatedAt: nowIso,
      },
      { includePiiDefaults: true }
    );

    const updated: CounselingCandidate = {
      ...rawUpdated,
      name: clampStr(rawUpdated.name, 120) || current.name,
      reg: clampStr(rawUpdated.reg, 40),
      roll: clampStr(rawUpdated.roll, 40),
      caste: clampStr(rawUpdated.caste, 40),
      rank: clampInt(rawUpdated.rank, 0, 50000, current.rank),
      score: Number.isFinite(Number(rawUpdated.score)) ? Math.min(200, Math.max(0, Number(rawUpdated.score))) : current.score,
      guardianName: clampStr(rawUpdated.guardianName, 120),
      address: clampStr(rawUpdated.address, 360),
      contactNo: clampStr(rawUpdated.contactNo, 40),
      email: clampStr(rawUpdated.email, 160),
      dob: clampStr(rawUpdated.dob, 32),
      qualifications: sanitizeQuals(rawUpdated.qualifications),
      verifiedByUid: rawUpdated.verifiedByUid ? clampStr(rawUpdated.verifiedByUid, 128) : undefined,
      verifiedByName: rawUpdated.verifiedByName ? clampStr(rawUpdated.verifiedByName, 120) : undefined,
      verifiedByDesignation: rawUpdated.verifiedByDesignation ? clampStr(rawUpdated.verifiedByDesignation, 120) : undefined,
      verificationRemarks: clampStr(rawUpdated.verificationRemarks, 360),
      updatedAt: clampStr(nowIso, 64),
    };

    const logEvent = makeLog(
      payload.forwardToCounseling ? 'forward' : 'verify',
      payload.forwardToCounseling
        ? `FORWARDED TO APPOINTMENT DESK: Sl No. ${updated.sl} (${updated.name}) by ${updated.verifiedByName || 'Verification Desk'}`
        : `Updated particulars for Sl No. ${updated.sl} (${updated.name})`
    );

    const nextState: CounselingState = {
      ...state,
      candidates: state.candidates.map((c) => (c.sl === updated.sl ? updated : c)),
      lastEvent: logEvent,
      updatedAt: nowIso,
    };

    // Real-time cloud sync to Appointment Desk (Admin) — commit locally only after Firestore accepts the write
    const id = candidateDocId(updated.sl);
    let cloudOk = true;
    if (!cloudSeededRef.current) {
      if (canManage) {
        cloudOk = await handleSeedCloudDatabase(nextState);
      } else {
        cloudOk = false;
        showBanner(
          'Forwarding blocked — Live Cloud DB is not initialized yet. Ask Admin to sign in and click "Sync CSV & Activate Live Cloud DB" once.',
          'err'
        );
      }
    } else {
      const verifierCandPayload = stripUndefined({
        name: updated.name,
        relationType: updated.relationType,
        guardianName: updated.guardianName,
        address: updated.address,
        contactNo: updated.contactNo,
        email: updated.email,
        dob: updated.dob,
        roll: updated.roll,
        rank: updated.rank,
        caste: updated.caste,
        qualifications: updated.qualifications,
        verificationStatus: updated.verificationStatus,
        verifiedByUid: auth.currentUser?.uid || user?.uid || updated.verifiedByUid,
        verifiedByName: updated.verifiedByName,
        verifiedByDesignation: updated.verifiedByDesignation,
        verifiedAt: updated.verifiedAt,
        verificationRemarks: updated.verificationRemarks,
        forwardedToCounseling: updated.forwardedToCounseling,
        forwardedAt: updated.forwardedAt,
        updatedAt: updated.updatedAt,
      });
      const verifierPubPayload = stripUndefined({
        name: updated.name,
        roll: updated.roll,
        rank: updated.rank,
        caste: updated.caste,
        verificationStatus: updated.verificationStatus,
        forwardedToCounseling: updated.forwardedToCounseling,
        verifiedByName: updated.verifiedByName,
        verifiedAt: updated.verifiedAt,
        updatedAt: updated.updatedAt,
      });
      const metaPayload = {
        lastEvent: logEvent,
        updatedAt: nowIso,
      };
      try {
        const batch = writeBatch(db);
        if (canManage) {
          batch.set(
            doc(db, 'counselingCandidates', id),
            stripUndefined(updated as unknown as Record<string, unknown>)
          );
          batch.set(
            doc(db, 'counselingPublicBoard', id),
            stripUndefined(buildPublicBoardDoc(updated) as unknown as Record<string, unknown>)
          );
        } else {
          batch.update(doc(db, 'counselingCandidates', id), verifierCandPayload);
          batch.update(doc(db, 'counselingPublicBoard', id), verifierPubPayload);
        }
        batch.update(doc(db, 'counselingMeta', 'main'), metaPayload);
        await batch.commit();
      } catch (batchErr) {
        const roleLabel = canManage ? 'Admin' : isVerifier ? 'Verifier' : 'Guest';
        logCounselingFirestoreError(
          batchErr,
          OperationType.UPDATE,
          `batch:counselingCandidates/${id},counselingPublicBoard/${id},counselingMeta/main`
        );

        // Fallback & pinpoint diagnostic: attempt each write individually so we never hide which collection rejected
        const failedSteps: string[] = [];
        let candOk = false;
        let pubOk = false;

        if (!canManage) {
          try {
            await updateDoc(doc(db, 'counselingCandidates', id), verifierCandPayload);
            candOk = true;
          } catch (e) {
            const i = logCounselingFirestoreError(e, OperationType.UPDATE, `counselingCandidates/${id}`);
            failedSteps.push(`counselingCandidates/${id}: ${i.error}`);
          }
          try {
            await updateDoc(doc(db, 'counselingPublicBoard', id), verifierPubPayload);
            pubOk = true;
          } catch (e) {
            const i = logCounselingFirestoreError(e, OperationType.UPDATE, `counselingPublicBoard/${id}`);
            failedSteps.push(`counselingPublicBoard/${id}: ${i.error}`);
          }
          try {
            await updateDoc(doc(db, 'counselingMeta', 'main'), metaPayload);
          } catch (e) {
            const i = logCounselingFirestoreError(e, OperationType.UPDATE, 'counselingMeta/main');
            failedSteps.push(`counselingMeta/main: ${i.error}`);
          }
        }

        if (!canManage && candOk && pubOk) {
          cloudOk = true;
          if (failedSteps.length > 0) {
            showBanner(
              `Forwarded Sl No. ${updated.sl}, but activity log notice: ${failedSteps.join(' | ')}`,
              'warn'
            );
          }
        } else {
          cloudOk = false;
          const detail =
            failedSteps.length > 0
              ? failedSteps.join(' | ')
              : batchErr instanceof Error
                ? batchErr.message
                : 'Check Firestore permissions.';
          showBanner(
            `Forwarding / cloud sync failed (${auth.currentUser?.email || 'signed-out'} · ${roleLabel}): ${detail}`,
            'err'
          );
        }
      }
    }

    if (cloudOk) {
      commitState(() => ({
        chime: payload.forwardToCounseling ? 'allot' : undefined,
        next: nextState,
      }));
    }

    setSavingVerification(false);
    if (payload.openPrintAfter) {
      setDocModal({
        open: true,
        tab: 'form',
        candidateSl: updated.sl,
        overrideCandidate: updated,
        forceBlankOption: true,
      });
    }
    if (cloudOk) {
      showBanner(
        payload.forwardToCounseling
          ? `Sl No. ${updated.sl} (${updated.name}) forwarded to Appointment Desk (Admin) by ${updated.verifiedByName}.`
          : `Saved corrections for Sl No. ${updated.sl} (${updated.name}).`,
        'ok'
      );
    }
    return cloudOk;
  };

  // Admin Actions (Strictly gated by isAdmin)
  const requireAdmin = (): boolean => {
    if (!canManage) {
      showBanner('Access restricted: Only logged-in DPSC Admin can take counseling actions.', 'err');
      return false;
    }
    return true;
  };

  const handleSelectCandidate = (sl: number) => {
    if (isViewOnly || !canManage) return;
    setSelectedSchoolUdise('');
    setSchoolDropdownSearch('');
    setSchoolDropdownOpen(false);
    commitState((prev) => ({
      next: {
        ...prev,
        activeCandidateSl: sl,
        updatedAt: new Date().toISOString(),
      },
    }));
  };

  const handleCallCandidate = (targetSl: number) => {
    if (!requireAdmin()) return;
    const target = state.candidates.find((c) => c.sl === targetSl);
    if (!target) return;
    const nowIso = new Date().toISOString();
    setSelectedSchoolUdise('');
    setSchoolDropdownSearch('');
    setSchoolDropdownOpen(false);
    const logEvent = makeLog('call', `Now Calling Sl No. ${target.sl} — ${target.name}`);
    const prevCalling = state.candidates.filter((c) => c.sl !== targetSl && c.status === 'calling');
    const updatedTarget: CounselingCandidate =
      target.status === 'allotted'
        ? target
        : { ...target, status: 'calling', updatedAt: nowIso };
    commitState((prev) => {
      const nextCandidates = prev.candidates.map((c) => {
        if (c.sl === targetSl) return updatedTarget;
        if (c.status === 'calling') {
          return { ...c, status: 'waiting' as const, updatedAt: nowIso };
        }
        return c;
      });
      return {
        chime: 'call',
        next: {
          ...prev,
          activeCandidateSl: targetSl,
          candidates: nextCandidates,
          lastEvent: logEvent,
          updatedAt: nowIso,
        },
      };
    });
    if (cloudSeededRef.current) {
      const batch = writeBatch(db);
      for (const c of [updatedTarget, ...prevCalling.map((p) => ({ ...p, status: 'waiting' as const, updatedAt: nowIso }))]) {
        const id = candidateDocId(c.sl);
        batch.set(doc(db, 'counselingCandidates', id), stripUndefined(c as unknown as Record<string, unknown>));
        batch.set(doc(db, 'counselingPublicBoard', id), stripUndefined(buildPublicBoardDoc(c) as unknown as Record<string, unknown>));
      }
      batch.update(doc(db, 'counselingMeta', 'main'), {
        activeCandidateSl: targetSl,
        lastEvent: logEvent,
        updatedAt: nowIso,
      });
      void batch.commit().catch((err) => {
        logCounselingFirestoreError(err, OperationType.WRITE, 'counselingMeta/main');
      });
    }
    showBanner(`Now calling Sl No. ${target.sl} — ${target.name}.`, 'ok');
  };

  const handleCallNext = () => {
    if (!requireAdmin()) return;
    if (!nextCandidate) {
      showBanner('All 29 candidates have already been processed or marked allotted/absent.', 'warn');
      return;
    }
    handleCallCandidate(nextCandidate.sl);
  };

  const handleMarkAllotted = () => {
    if (!requireAdmin()) return;
    if (!activeCandidate) return;
    if (activeCandidate.status === 'allotted') {
      showBanner(`Sl No. ${activeCandidate.sl} is already allotted. Use Undo / Reassign first.`, 'warn');
      return;
    }
    if (!effectiveSelectedSchool) {
      showBanner('Please select an AVAILABLE school from the dropdown before marking allotted.', 'err');
      return;
    }

    const nowIso = new Date().toISOString();
    const chosen = effectiveSelectedSchool;
    const cand = activeCandidate;
    const refNo = `DPSC/N24P/SE/2026/C-${String(cand.sl).padStart(2, '0')}`;

    const logEvent = makeLog(
      'allot',
      `ALLOTTED: Sl No. ${cand.sl} (${cand.name}) → ${chosen.name} [${chosen.circle}]`
    );
    const updatedCand: CounselingCandidate = {
      ...cand,
      status: 'allotted',
      allottedSchoolUdise: chosen.udise,
      allottedSchoolName: chosen.name,
      allottedSchoolCircle: chosen.circle,
      allottedSchoolBlock: chosen.block,
      allottedAt: nowIso,
      counselingRefNo: refNo,
      updatedAt: nowIso,
    };
    const updatedSchool: CounselingSchool = {
      ...chosen,
      status: 'blocked',
      allottedToSl: cand.sl,
      allottedToName: cand.name,
      allottedAt: nowIso,
    };

    commitState((prev) => {
      const liveSchool = prev.schools.find((s) => s.udise === chosen.udise);
      if (!liveSchool || liveSchool.status === 'blocked') {
        return { next: prev };
      }

      const nextSchools = prev.schools.map((s) =>
        s.udise === chosen.udise ? updatedSchool : s
      );

      const nextCandidates = prev.candidates.map((c) =>
        c.sl === cand.sl ? updatedCand : c
      );

      return {
        chime: 'allot',
        next: {
          ...prev,
          activeCandidateSl: cand.sl,
          candidates: nextCandidates,
          schools: nextSchools,
          lastEvent: logEvent,
          updatedAt: nowIso,
        },
      };
    });

    void syncCandidateToCloud(updatedCand, [updatedSchool], cand.sl, logEvent);

    setSelectedSchoolUdise('');
    setSchoolDropdownSearch('');
    setSchoolDropdownOpen(false);
    // Immediately open Official Verification & Option Sheet filled with opted school for print / Appointment Order issue
    setDocModal({ open: true, tab: 'form', candidateSl: cand.sl, overrideCandidate: null });
    showBanner(
      `Allotted ${chosen.name} (${chosen.circle}) to Sl No. ${cand.sl}. School auto-blocked & Option Sheet generated.`,
      'ok'
    );
  };

  const handleSaveAppointmentDetails = ({
    sl,
    appointmentMemoNo,
    appointmentDate,
    joiningDeadline,
    markIssued,
  }: {
    sl: number;
    appointmentMemoNo: string;
    appointmentDate: string;
    joiningDeadline: string;
    markIssued: boolean;
  }) => {
    if (!requireAdmin()) return;
    const nowIso = new Date().toISOString();
    const target = state.candidates.find((c) => c.sl === sl);
    const logEvent = makeLog(
      'allot',
      `Appointment Order issued for Sl No. ${sl} (Memo: ${appointmentMemoNo}, Date: ${appointmentDate})`
    );
    commitState((prev) => ({
      next: {
        ...prev,
        candidates: prev.candidates.map((c) =>
          c.sl === sl
            ? {
                ...c,
                appointmentMemoNo,
                appointmentDate,
                joiningDeadline,
                appointmentIssuedAt: markIssued ? nowIso : c.appointmentIssuedAt,
                updatedAt: nowIso,
              }
            : c
        ),
        lastEvent: logEvent,
        updatedAt: nowIso,
      },
    }));
    if (target) {
      void syncCandidateToCloud(
        {
          ...target,
          appointmentMemoNo,
          appointmentDate,
          joiningDeadline,
          appointmentIssuedAt: markIssued ? nowIso : target.appointmentIssuedAt,
          updatedAt: nowIso,
        },
        undefined,
        undefined,
        logEvent
      );
    }
  };

  const handleMarkAbsent = () => {
    if (!requireAdmin()) return;
    if (!activeCandidate) return;
    const nowIso = new Date().toISOString();
    const cand = activeCandidate;

    const logEvent = makeLog('absent', `Marked ABSENT: Sl No. ${cand.sl} — ${cand.name}`);
    const oldSchoolObj = cand.allottedSchoolUdise ? schoolByUdise.get(cand.allottedSchoolUdise) : undefined;
    const unlockedSchool = oldSchoolObj
      ? { ...oldSchoolObj, status: 'available' as const, allottedToSl: undefined, allottedToName: undefined, allottedAt: undefined }
      : undefined;
    const updatedCand: CounselingCandidate = {
      ...cand,
      status: 'absent',
      allottedSchoolUdise: undefined,
      allottedSchoolName: undefined,
      allottedSchoolCircle: undefined,
      allottedSchoolBlock: undefined,
      allottedAt: undefined,
      counselingRefNo: undefined,
      appointmentMemoNo: undefined,
      appointmentDate: undefined,
      appointmentIssuedAt: undefined,
      updatedAt: nowIso,
    };

    commitState((prev) => {
      const nextSchools = unlockedSchool
        ? prev.schools.map((s) => (s.udise === unlockedSchool.udise ? unlockedSchool : s))
        : prev.schools;

      const nextCandidates = prev.candidates.map((c) =>
        c.sl === cand.sl ? updatedCand : c
      );

      return {
        chime: 'absent',
        next: {
          ...prev,
          activeCandidateSl: cand.sl,
          candidates: nextCandidates,
          schools: nextSchools,
          lastEvent: logEvent,
          updatedAt: nowIso,
        },
      };
    });

    void syncCandidateToCloud(updatedCand, unlockedSchool ? [unlockedSchool] : undefined, cand.sl, logEvent);

    setSelectedSchoolUdise('');
    setSchoolDropdownSearch('');
    showBanner(`Sl No. ${cand.sl} (${cand.name}) marked ABSENT.`, 'warn');
  };

  const handleHoldCandidate = () => {
    if (!requireAdmin()) return;
    if (!activeCandidate) return;
    if (activeCandidate.status === 'allotted') {
      showBanner(`Use Undo / Reassign first before putting an allotted candidate on hold.`, 'warn');
      return;
    }
    const nowIso = new Date().toISOString();
    const cand = activeCandidate;

    const logEvent = makeLog('hold', `Put ON HOLD: Sl No. ${cand.sl} — ${cand.name}`);
    const updatedCand: CounselingCandidate = { ...cand, status: 'hold', updatedAt: nowIso };
    commitState((prev) => ({
      chime: 'undo',
      next: {
        ...prev,
        activeCandidateSl: cand.sl,
        candidates: prev.candidates.map((c) => (c.sl === cand.sl ? updatedCand : c)),
        lastEvent: logEvent,
        updatedAt: nowIso,
      },
    }));
    void syncCandidateToCloud(updatedCand, undefined, cand.sl, logEvent);
    showBanner(`Sl No. ${cand.sl} (${cand.name}) placed ON HOLD.`, 'warn');
  };

  const handleUndoReassign = () => {
    if (!requireAdmin()) return;
    if (!activeCandidate) return;
    const nowIso = new Date().toISOString();
    const cand = activeCandidate;
    const oldUdise = cand.allottedSchoolUdise;
    const oldSchool = oldUdise ? schoolByUdise.get(oldUdise) : undefined;

    const logEvent = makeLog(
      'undo',
      oldSchool
        ? `UNDO / UNLOCKED: ${oldSchool.name} [${oldSchool.udise}] returned to AVAILABLE for Sl No. ${cand.sl}`
        : `Returned Sl No. ${cand.sl} (${cand.name}) to IN PROGRESS`
    );
    const unlockedSchool = oldSchool
      ? { ...oldSchool, status: 'available' as const, allottedToSl: undefined, allottedToName: undefined, allottedAt: undefined }
      : undefined;
    const updatedCand: CounselingCandidate = {
      ...cand,
      status: 'calling',
      allottedSchoolUdise: undefined,
      allottedSchoolName: undefined,
      allottedSchoolCircle: undefined,
      allottedSchoolBlock: undefined,
      allottedAt: undefined,
      counselingRefNo: undefined,
      appointmentIssuedAt: undefined,
      updatedAt: nowIso,
    };

    commitState((prev) => {
      const nextSchools = unlockedSchool
        ? prev.schools.map((s) => (s.udise === unlockedSchool.udise ? unlockedSchool : s))
        : prev.schools;

      const nextCandidates = prev.candidates.map((c) => {
        if (c.sl === cand.sl) return updatedCand;
        if (c.status === 'calling') {
          return { ...c, status: 'waiting' as const, updatedAt: nowIso };
        }
        return c;
      });

      return {
        chime: 'undo',
        next: {
          ...prev,
          activeCandidateSl: cand.sl,
          candidates: nextCandidates,
          schools: nextSchools,
          lastEvent: logEvent,
          updatedAt: nowIso,
        },
      };
    });

    void syncCandidateToCloud(updatedCand, unlockedSchool ? [unlockedSchool] : undefined, cand.sl, logEvent);

    setSelectedSchoolUdise('');
    setSchoolDropdownSearch('');
    showBanner(
      oldSchool
        ? `Unlocked ${oldSchool.name} (${oldSchool.udise}) back to AVAILABLE. Sl No. ${cand.sl} is ready to reassign.`
        : `Sl No. ${cand.sl} returned to IN PROGRESS.`,
      'ok'
    );
  };

  const handleConfirmReset = () => {
    if (!requireAdmin()) return;
    const fresh = buildInitialCounselingState();
    fresh.lastEvent = makeLog('reset', 'All counseling allotments reset to initial state.');
    commitState(() => ({ next: fresh, chime: 'undo' }));
    if (cloudSeededRef.current) {
      void handleSeedCloudDatabase(fresh);
    }
    setSelectedSchoolUdise('');
    setSchoolDropdownSearch('');
    setResetModalOpen(false);
    showBanner('All counseling data has been reset (29 candidates waiting, all 158 official schools available).', 'warn');
  };

  const handleImportCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!requireAdmin()) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvDraft(String(reader.result || ''));
      setCsvError('');
    };
    reader.readAsText(file);
  };

  const handleApplySchoolCsv = () => {
    if (!requireAdmin()) return;
    const parsed = parseSchoolsCsv(csvDraft);
    if (parsed.error || parsed.schools.length === 0) {
      setCsvError(parsed.error || 'Could not parse CSV.');
      return;
    }
    const nowIso = new Date().toISOString();
    const nextState: CounselingState = {
      ...state,
      schools: parsed.schools,
      candidates: state.candidates.map((c) => ({
        ...c,
        status: c.sl === 1 ? 'calling' : 'waiting',
        allottedSchoolUdise: undefined,
        allottedSchoolName: undefined,
        allottedSchoolCircle: undefined,
        allottedSchoolBlock: undefined,
        allottedAt: undefined,
        counselingRefNo: undefined,
        appointmentMemoNo: undefined,
        appointmentDate: undefined,
        appointmentIssuedAt: undefined,
        updatedAt: nowIso,
      })),
      activeCandidateSl: 1,
      lastEvent: makeLog('import', `Imported ${parsed.schools.length} schools (sorted A–Z by Circle).`),
      updatedAt: nowIso,
    };
    commitState(() => ({ chime: 'allot', next: nextState }));
    if (cloudSeededRef.current) {
      void handleSeedCloudDatabase(nextState);
    }
    setBlockFilter('ALL');
    setCircleFilter('ALL');
    setCircleLetterFilter('ALL');
    setSelectedSchoolUdise('');
    setImportModalOpen(false);
    setCsvDraft('');
    setCsvError('');
    showBanner(`Imported ${parsed.schools.length} schools sorted alphabetically by Circle Name.`, 'ok');
  };

  const handleToggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (next) playCounselingChime('call');
      return next;
    });
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  };

  const activeMeta = activeCandidate ? getCandidateStatusMeta(activeCandidate.status) : null;
  const docCandidate =
    docModal.overrideCandidate ||
    (docModal.candidateSl
      ? state.candidates.find((c) => c.sl === docModal.candidateSl) || null
      : null);
  const docSchool = docCandidate?.allottedSchoolUdise
    ? schoolByUdise.get(docCandidate.allottedSchoolUdise) || null
    : null;

  return (
    <div
      className={`min-h-screen w-full bg-slate-100 text-slate-900 font-sans ${
        tvMode ? 'flex flex-col' : ''
      }`}
    >
      {/* Top Scoreboard Header */}
      <header className="bg-slate-950 text-white border-b-4 border-orange-600 shadow-md">
        <div className="mx-auto max-w-[1920px] px-4 sm:px-6 lg:px-8 py-3.5 sm:py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
            <CouncilLogo className={tvMode ? 'size-14 sm:size-16' : 'size-12 sm:size-14'} />
            <div className="min-w-0">
              <h1
                className={`font-extrabold tracking-tight leading-tight text-white ${
                  tvMode ? 'text-xl sm:text-2xl xl:text-3xl' : 'text-lg sm:text-2xl'
                }`}
              >
                {EVENT_META.councilEn}
              </h1>
              <p className="text-sm sm:text-base font-semibold text-amber-400 leading-snug mt-0.5">
                {EVENT_META.councilBn}
              </p>
              <p className="text-xs sm:text-sm text-slate-200 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-semibold text-white">{EVENT_META.title}</span>
                <span className="text-amber-500" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{EVENT_META.memoNo}</span>
                <span className="text-amber-500" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{EVENT_META.dateTime}</span>
                <span className="text-amber-500" aria-hidden="true">·</span>
                <span>Venue: {EVENT_META.venue}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!tvMode && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <ArrowLeft className="size-3.5" />
                Portal Home
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleSound}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                soundEnabled
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200 hover:bg-amber-500/30'
                  : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
              }`}
              title="Toggle Web Audio chime when candidates are called or allotted"
            >
              {soundEnabled ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
              {soundEnabled ? 'Sound Chime: On' : 'Sound Chime: Off'}
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {isFullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
              {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            </button>

            {!canManage && !isVerifier ? (
              <>
                <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-semibold text-amber-300 whitespace-nowrap shrink-0">
                  <Lock className="size-3.5" />
                  View-Only Mode
                </span>
                {!tvMode && (
                  <button
                    type="button"
                    onClick={() => setVerifierLoginOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-amber-400/60 text-amber-200 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <ClipboardCheck className="size-3.5" />
                    Verifier Login
                  </button>
                )}
                {onRequestAdminLogin ? (
                  <button
                    type="button"
                    onClick={onRequestAdminLogin}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <LogIn className="size-3.5" />
                    Admin Login
                  </button>
                ) : (
                  <a
                    href="/#admin"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
                  >
                    <LogIn className="size-3.5" />
                    Admin Login
                  </a>
                )}
              </>
            ) : isVerifier && !canManage ? (
              <>
                <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-900/60 border border-emerald-500/60 text-xs font-bold text-emerald-200 whitespace-nowrap shrink-0">
                  <ShieldCheck className="size-3.5" />
                  {counselingVerifierAccount?.authorityName || 'Verification Desk'}
                </span>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="size-3.5" />
                  Sign Out
                </button>
              </>
            ) : tvMode ? (
              <a
                href="/#counseling"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
              >
                Open Admin Panel
              </a>
            ) : (
              <a
                href="/#counseling-tv"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold whitespace-nowrap shrink-0 transition-colors shadow-sm"
              >
                <Tv className="size-3.5" />
                Pop Out TV Screen
                <ExternalLink className="size-3" />
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1920px] w-full px-3 sm:px-5 lg:px-7 py-4 sm:py-5 space-y-4 sm:space-y-5 flex-1">
        {/* Role-Aware Workflow Tab Bar (Hidden on TV Mode & Public View-Only) */}
        {!tvMode && (canManage || isVerifier) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white border border-slate-300 p-2 shadow-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {canManage && (
                <button
                  type="button"
                  onClick={() => setActiveWorkspaceTab('counseling')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-extrabold cursor-pointer transition-colors ${
                    activeWorkspaceTab === 'counseling'
                      ? 'bg-orange-600 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <UserCheck className="size-4" />
                  Stage 2: Appointment Desk ({forwardedCandidates.length} Forwarded)
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveWorkspaceTab('verification')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-extrabold cursor-pointer transition-colors ${
                  activeWorkspaceTab === 'verification'
                    ? 'bg-orange-600 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <ClipboardCheck className="size-4" />
                Stage 1: Verification Desk ({stats.verifiedCount}/{stats.totalCandidates})
              </button>
              {canManage && (
                <button
                  type="button"
                  onClick={() => setActiveWorkspaceTab('verifiers')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-extrabold cursor-pointer transition-colors ${
                    activeWorkspaceTab === 'verifiers'
                      ? 'bg-orange-600 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <KeyRound className="size-4" />
                  Manage Verifier Logins
                </button>
              )}
            </div>

            {canManage && (
              <button
                type="button"
                disabled={seedingCloud}
                onClick={() => void handleSeedCloudDatabase()}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg disabled:opacity-60 text-xs font-extrabold cursor-pointer ${
                  cloudSeeded
                    ? 'bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900'
                    : 'bg-slate-950 hover:bg-slate-800 text-amber-300'
                }`}
              >
                <CloudUpload className="size-3.5" />
                {seedingCloud
                  ? 'Syncing to Cloud...'
                  : cloudSeeded
                    ? 'Re-Sync CSV & Cloud DB'
                    : 'Sync CSV & Activate Live Cloud DB'}
              </button>
            )}
            {!canManage && cloudSeeded && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold">
                <CheckCircle2 className="size-3.5" />
                Live Cloud Sync Active
              </span>
            )}
            {!canManage && isVerifier && !cloudSeeded && !cloudLoading && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 border border-red-300 text-red-900 text-xs font-bold">
                <AlertTriangle className="size-3.5" />
                Ask Admin to click &quot;Sync CSV &amp; Activate Live Cloud DB&quot; once to enable forwarding
              </span>
            )}
          </div>
        )}

        {/* Status Toast Banner */}
        {feedbackBanner && (canManage || isVerifier) && (
          <div
            role="status"
            className={`rounded-lg px-4 py-2.5 text-sm font-semibold flex items-center justify-between gap-3 border ${
              feedbackBanner.tone === 'ok'
                ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                : feedbackBanner.tone === 'warn'
                  ? 'bg-amber-50 border-amber-400 text-amber-950'
                  : 'bg-red-50 border-red-400 text-red-950'
            }`}
          >
            <span>{feedbackBanner.text}</span>
            <button
              type="button"
              onClick={() => setFeedbackBanner(null)}
              className="text-xs font-bold underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Admin: Manage Verifier Logins Tab */}
        {canManage && activeWorkspaceTab === 'verifiers' && (
          <VerifierAccountsPanel adminEmail={user?.email || 'admin'} />
        )}

        {/* Stage 1: Verification Desk Tab (Admin & Verification Desk Officers) */}
        {(canManage || isVerifier) && activeWorkspaceTab === 'verification' && (
          <VerificationDeskPanel
            candidates={state.candidates}
            selectedSl={verificationCandidateSl}
            onSelectSl={setVerificationCandidateSl}
            verifierAuthorityName={
              isVerifier
                ? counselingVerifierAccount?.authorityName || ''
                : user?.displayName || 'DPSC Admin'
            }
            verifierDesignation={
              isVerifier
                ? counselingVerifierAccount?.designation || 'Verifying Officer'
                : 'District Primary School Council, North 24 Parganas'
            }
            isAdmin={canManage}
            saving={savingVerification}
            onSaveVerification={handleSaveVerification}
          />
        )}

        {/* Stage 2: Appointment Desk, Counseling Controls & Live TV Scoreboard */}
        {(tvMode || activeWorkspaceTab === 'counseling') && (
          <div className="space-y-4 sm:space-y-5">
            {/* Appointment Desk (Admin Only): Forwarded Candidates Queue for Memo No., Date & Letter Printing */}
            {!isViewOnly && (
              <section
                aria-label="Appointment Desk Forwarded Candidates Queue"
                className="rounded-2xl bg-white border-2 border-emerald-500 shadow-xs overflow-hidden"
              >
                <div className="px-4 sm:px-5 py-3 bg-emerald-700 text-white flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold">
                      Appointment Desk (Admin) — Forwarded from Verification Desk ({forwardedCandidates.length})
                    </h3>
                    <p className="text-[11px] text-emerald-100">
                      Candidates forwarded after verification &amp; manual option submission appear here live. Assign school if pending, enter Memo No. &amp; Date, and print the Appointment Letter.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveWorkspaceTab('verification')}
                    className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/30 text-xs font-bold cursor-pointer"
                  >
                    Open Verification Desk
                  </button>
                </div>

                {forwardedCandidates.length === 0 ? (
                  <p className="p-5 text-sm text-slate-600 text-center">
                    No candidates forwarded yet. Once the Verification Desk clicks <strong>3. Forward to Appointment Desk</strong>, they will appear here immediately.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead className="bg-slate-900 text-white">
                        <tr>
                          <th className="py-2.5 px-3 text-left font-bold">Sl</th>
                          <th className="py-2.5 px-3 text-left font-bold">Candidate &amp; Guardian</th>
                          <th className="py-2.5 px-3 text-left font-bold">Contact / TET Roll</th>
                          <th className="py-2.5 px-3 text-left font-bold">Verified By</th>
                          <th className="py-2.5 px-3 text-left font-bold">Allotted School</th>
                          <th className="py-2.5 px-3 text-left font-bold">Memo No. &amp; Date</th>
                          <th className="py-2.5 px-3 text-right font-bold">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {forwardedCandidates.map((fc) => {
                          const allottedSc = fc.allottedSchoolUdise ? schoolByUdise.get(fc.allottedSchoolUdise) : null;
                          return (
                            <tr key={fc.sl} className="hover:bg-emerald-50/50">
                              <td className="py-2.5 px-3 font-mono font-extrabold text-orange-700">
                                #{String(fc.sl).padStart(2, '0')}
                              </td>
                              <td className="py-2.5 px-3">
                                <p className="font-extrabold text-slate-950">{fc.name}</p>
                                <p className="text-[11px] text-slate-600">
                                  {fc.relationType} {fc.guardianName || '—'} · {fc.caste}
                                </p>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700">
                                <p>{fc.contactNo || '—'}</p>
                                <p>TET: {fc.roll}</p>
                              </td>
                              <td className="py-2.5 px-3 text-[11px]">
                                <p className="font-bold text-emerald-900">{fc.verifiedByName || 'Verified'}</p>
                                <p className="text-slate-500">
                                  {fc.forwardedAt ? formatClock(fc.forwardedAt) : ''}
                                </p>
                              </td>
                              <td className="py-2.5 px-3">
                                {allottedSc ? (
                                  <div>
                                    <p className="font-bold text-slate-950">{allottedSc.name}</p>
                                    <p className="text-[11px] font-mono text-emerald-800">{allottedSc.circle} · {allottedSc.udise}</p>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleCallCandidate(fc.sl)}
                                    className="px-2.5 py-1 rounded bg-orange-600 hover:bg-orange-700 text-white font-bold cursor-pointer"
                                  >
                                    Select &amp; Allot School
                                  </button>
                                )}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[11px]">
                                {fc.appointmentMemoNo ? (
                                  <div>
                                    <p className="font-bold text-slate-950">{fc.appointmentMemoNo}</p>
                                    <p className="text-slate-600">Dt: {fc.appointmentDate || EVENT_META.counselingDateDot}</p>
                                  </div>
                                ) : (
                                  <span className="text-amber-800 font-semibold">Pending Memo No.</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                {allottedSc ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDocModal({
                                        open: true,
                                        tab: 'letter',
                                        candidateSl: fc.sl,
                                        overrideCandidate: null,
                                        forceBlankOption: false,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-amber-300 font-bold cursor-pointer"
                                  >
                                    <Award className="size-3.5" />
                                    {fc.appointmentIssuedAt ? 'Reprint Letter' : 'Enter Memo & Print'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDocModal({
                                        open: true,
                                        tab: 'form',
                                        candidateSl: fc.sl,
                                        overrideCandidate: fc,
                                        forceBlankOption: true,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold cursor-pointer"
                                  >
                                    <FileText className="size-3.5" />
                                    View Sheet
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

        {/* 1. Top Live Stats Bar (7 Hall-Readable Counters) */}
        <section
          aria-label="Live Counseling Counters"
          className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2.5 sm:gap-3"
        >
          {[
            { label: 'Total Candidates', value: stats.totalCandidates, cls: 'bg-white border-slate-300 text-slate-900', numCls: 'text-slate-950' },
            { label: 'Allotted', value: stats.allotted, cls: 'bg-emerald-50 border-emerald-400 text-emerald-950', numCls: 'text-emerald-700' },
            { label: 'Pending', value: stats.pending, cls: 'bg-amber-50 border-amber-400 text-amber-950', numCls: 'text-amber-700' },
            { label: 'Absent', value: stats.absent, cls: 'bg-red-50 border-red-400 text-red-950', numCls: 'text-red-700' },
            { label: 'Total Schools', value: stats.totalSchools, cls: 'bg-white border-slate-300 text-slate-900', numCls: 'text-slate-950' },
            { label: 'Available Schools', value: stats.availableSchools, cls: 'bg-emerald-600 border-emerald-700 text-white', numCls: 'text-white' },
            { label: 'Blocked / Taken', value: stats.blockedSchools, cls: 'bg-orange-600 border-orange-700 text-white', numCls: 'text-white' },
          ].map((stat) => (
            <div
              key={stat.label}
              className={`rounded-xl border px-3.5 py-2.5 sm:py-3 flex flex-col justify-between ${stat.cls}`}
            >
              <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wide opacity-90 truncate">
                {stat.label}
              </p>
              <p
                className={`font-mono font-extrabold tabular-nums leading-none mt-1.5 ${
                  tvMode ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
                } ${stat.numCls}`}
              >
                {stat.value}
              </p>
            </div>
          ))}
        </section>

        {/* 2. Dual Spotlight: CURRENT CALLING + NEXT CALLING (Big TV & Admin) */}
        <section
          aria-label="Current and Next Calling Spotlight"
          className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch"
        >
          {/* Left: CURRENT CALLING */}
          {activeCandidate && activeMeta && (
            <div
              className={`xl:col-span-8 rounded-2xl bg-white border-2 shadow-sm overflow-hidden flex flex-col ${
                activeCandidate.status === 'allotted'
                  ? 'border-emerald-600'
                  : activeCandidate.status === 'calling'
                    ? 'border-amber-500'
                    : activeCandidate.status === 'absent'
                      ? 'border-red-500'
                      : 'border-slate-300'
              }`}
            >
              <div
                className={`px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-bold tracking-wide ${
                  activeCandidate.status === 'allotted'
                    ? 'bg-emerald-700 text-white'
                    : activeCandidate.status === 'calling'
                      ? 'bg-orange-600 text-white'
                      : activeCandidate.status === 'absent'
                        ? 'bg-red-700 text-white'
                        : 'bg-slate-800 text-white'
                }`}
              >
                <span className="uppercase tracking-[0.12em]">
                  {activeCandidate.status === 'calling'
                    ? 'Current Calling — Now Inside Counseling'
                    : activeCandidate.status === 'allotted'
                      ? 'Allotment Confirmed'
                      : 'Selected Candidate'}
                </span>
                {state.lastEvent && (
                  <span className="font-mono text-[11px] opacity-95 truncate max-w-full">
                    {formatClock(state.lastEvent.timestamp)} · {state.lastEvent.message}
                  </span>
                )}
              </div>

              <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start sm:items-center gap-4 min-w-0">
                    <div className="rounded-xl bg-slate-950 text-amber-400 border-2 border-orange-500 px-3.5 py-2.5 text-center shrink-0 min-w-[78px] sm:min-w-[92px]">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-300">
                        Sl No.
                      </p>
                      <p
                        className={`font-mono font-extrabold tabular-nums leading-none mt-1 ${
                          tvMode ? 'text-4xl sm:text-5xl' : 'text-3xl sm:text-4xl'
                        }`}
                      >
                        {String(activeCandidate.sl).padStart(2, '0')}
                      </p>
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2
                          className={`font-extrabold tracking-tight text-slate-950 leading-tight ${
                            tvMode ? 'text-2xl sm:text-3xl xl:text-4xl' : 'text-xl sm:text-2xl'
                          }`}
                        >
                          {activeCandidate.name}
                        </h2>
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-extrabold tracking-wide whitespace-nowrap ${activeMeta.spotlightBadge}`}
                        >
                          {activeMeta.label}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-semibold text-slate-600 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{activeCandidate.gender}</span>
                        <span aria-hidden="true">·</span>
                        <span>Caste: <strong className="text-slate-900">{activeCandidate.caste}</strong></span>
                        <span aria-hidden="true">·</span>
                        <span>PwBD: <strong className="text-slate-900">{activeCandidate.pwbd}</strong></span>
                        <span aria-hidden="true">·</span>
                        <span>EWS: <strong className="text-slate-900">{activeCandidate.ews}</strong></span>
                      </p>
                    </div>
                  </div>
                </div>

                {/* Merit Stats Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Registration No</p>
                    <p className="font-mono text-xs sm:text-sm font-extrabold text-slate-950 tabular-nums mt-0.5">
                      {activeCandidate.reg}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                    <p className="text-[10px] font-bold uppercase text-slate-500">TET Roll No</p>
                    <p className="font-mono text-xs sm:text-sm font-extrabold text-slate-950 tabular-nums mt-0.5">
                      {activeCandidate.roll}
                    </p>
                  </div>
                  <div className="rounded-lg bg-orange-50 border border-orange-300 px-3 py-2">
                    <p className="text-[10px] font-bold uppercase text-orange-800">Total Score</p>
                    <p className="font-mono text-base sm:text-xl font-extrabold text-orange-700 tabular-nums leading-tight">
                      {activeCandidate.score.toFixed(3)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-amber-50 border border-amber-300 px-3 py-2">
                    <p className="text-[10px] font-bold uppercase text-amber-900">State Rank</p>
                    <p className="font-mono text-base sm:text-xl font-extrabold text-slate-950 tabular-nums leading-tight">
                      #{activeCandidate.rank}
                    </p>
                  </div>
                </div>

                {/* Confirmed Allotment Strip + Instant Document Buttons */}
                {activeCandidate.status === 'allotted' && activeAllottedSchool && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-400 px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <CheckCircle2 className="size-5 text-emerald-700 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                          Allotted School (Auto-Blocked) · Circle: {activeAllottedSchool.circle}
                        </p>
                        <p className="text-sm sm:text-base font-extrabold text-emerald-950 truncate">
                          {activeAllottedSchool.name}
                        </p>
                        <p className="text-[11px] font-mono text-emerald-900 tabular-nums">
                          UDISE: {activeAllottedSchool.udise} · {activeAllottedSchool.block} · {activeAllottedSchool.medium}
                          {activeCandidate.appointmentMemoNo
                            ? ` · Letter Memo: ${activeCandidate.appointmentMemoNo}`
                            : ''}
                        </p>
                      </div>
                    </div>

                    {!isViewOnly && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setDocModal({ open: true, tab: 'form', candidateSl: activeCandidate.sl })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-500 text-emerald-900 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors"
                        >
                          <FileText className="size-3.5" />
                          Counseling Form (2 Copies)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDocModal({ open: true, tab: 'letter', candidateSl: activeCandidate.sl })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-amber-300 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors"
                        >
                          <Award className="size-3.5" />
                          {activeCandidate.appointmentIssuedAt
                            ? 'View / Reprint Letter'
                            : 'Issue Appointment Letter'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Right: NEXT CALLING Preview Panel (Always visible on Big Screen & Admin) */}
          <div className="xl:col-span-4 rounded-2xl bg-slate-950 text-white border-2 border-amber-400 shadow-sm overflow-hidden flex flex-col">
            <div className="px-4 sm:px-5 py-2 bg-amber-400 text-slate-950 flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-[0.12em] inline-flex items-center gap-1.5">
                <Clock className="size-3.5" />
                Next Calling — Standby
              </span>
              {nextCandidate && (
                <span className="font-mono text-xs font-extrabold tabular-nums">
                  Queue #{nextCandidate.sl}
                </span>
              )}
            </div>

            {nextCandidate ? (
              <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center gap-3.5">
                    <div className="rounded-xl bg-orange-600/20 border-2 border-amber-400/80 text-amber-300 px-3 py-2 text-center shrink-0 min-w-[68px]">
                      <p className="text-[9px] font-bold uppercase tracking-widest text-amber-200">
                        Sl No.
                      </p>
                      <p
                        className={`font-mono font-extrabold tabular-nums leading-none mt-0.5 ${
                          tvMode ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
                        }`}
                      >
                        {String(nextCandidate.sl).padStart(2, '0')}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <h3
                        className={`font-extrabold leading-tight text-white truncate ${
                          tvMode ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'
                        }`}
                        title={nextCandidate.name}
                      >
                        {nextCandidate.name}
                      </h3>
                      <p className="text-xs text-slate-300 mt-1">
                        {nextCandidate.gender} · Caste: <strong className="text-amber-300">{nextCandidate.caste}</strong>
                        {nextCandidate.pwbd === 'YES' ? ' · PwBD' : ''}
                        {nextCandidate.ews === 'YES' ? ' · EWS' : ''}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-2">
                      <p className="text-[10px] font-bold uppercase text-slate-400">Registration No</p>
                      <p className="font-mono font-bold text-white tabular-nums mt-0.5">
                        {nextCandidate.reg}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-2">
                      <p className="text-[10px] font-bold uppercase text-slate-400">TET Roll No</p>
                      <p className="font-mono font-bold text-white tabular-nums mt-0.5">
                        {nextCandidate.roll}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-2">
                      <p className="text-[10px] font-bold uppercase text-slate-400">Total Score</p>
                      <p className="font-mono text-base font-extrabold text-amber-400 tabular-nums">
                        {nextCandidate.score.toFixed(3)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-2">
                      <p className="text-[10px] font-bold uppercase text-slate-400">State Rank</p>
                      <p className="font-mono text-base font-extrabold text-white tabular-nums">
                        #{nextCandidate.rank}
                      </p>
                    </div>
                  </div>
                </div>

                {!isViewOnly ? (
                  <button
                    type="button"
                    onClick={() => handleCallCandidate(nextCandidate.sl)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-sm font-extrabold cursor-pointer transition-colors"
                  >
                    Call Next Candidate Now (Sl #{nextCandidate.sl})
                    <ArrowRight className="size-4" />
                  </button>
                ) : (
                  <p className="text-xs font-semibold text-amber-200 border-t border-slate-800 pt-2.5">
                    Please keep original documents, TET admit card &amp; caste/PwBD certificates ready at the counseling desk.
                  </p>
                )}
              </div>
            ) : (
              <div className="p-6 flex-1 flex flex-col items-center justify-center text-center space-y-2">
                <CheckCircle2 className="size-9 text-emerald-400" />
                <p className="text-base font-extrabold text-white">No Waiting Candidates</p>
                <p className="text-xs text-slate-300">
                  All 29 candidates in the counseling panel have been called or completed.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* 3. Admin Controls Panel (Strictly restricted to logged-in DPSC Admin only) */}
        {!isViewOnly && activeCandidate && (
          <section
            aria-label="Counseling Admin Controls"
            className="rounded-2xl bg-white border border-slate-300 shadow-xs p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Admin Counseling Controls
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Managing <strong className="text-slate-950">Sl No. {activeCandidate.sl} — {activeCandidate.name}</strong> · {stats.lettersIssued} Appointment Letter(s) issued. Schools auto-sort A–Z by Circle Name.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportAllotmentCsv(state.candidates, sortedSchools)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Download className="size-3.5" />
                  Export Final Allotment CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCsvError('');
                    setImportModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Upload className="size-3.5" />
                  Replace School CSV
                </button>
                <button
                  type="button"
                  onClick={() => setResetModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-red-50 border border-red-300 text-red-700 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors"
                >
                  <RotateCcw className="size-3.5" />
                  Reset All Data
                </button>
              </div>
            </div>

            {/* Verified & Forwarded Queue Strip */}
            <div className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
              activeCandidate.forwardedToCounseling
                ? 'bg-emerald-50 border-emerald-300'
                : 'bg-amber-50 border-amber-300'
            }`}>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {activeCandidate.forwardedToCounseling ? (
                  <span className="inline-flex items-center gap-1 font-extrabold text-emerald-900">
                    <CheckCircle2 className="size-4 text-emerald-700" />
                    Verified &amp; Forwarded by {activeCandidate.verifiedByName || 'Verification Desk'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-extrabold text-amber-950">
                    <Clock className="size-4 text-amber-700" />
                    Sl #{activeCandidate.sl} is not yet verified at Verification Desk.
                    <button
                      type="button"
                      onClick={() => {
                        setVerificationCandidateSl(activeCandidate.sl);
                        setActiveWorkspaceTab('verification');
                      }}
                      className="underline text-orange-800 hover:text-orange-950 cursor-pointer ml-1"
                    >
                      Verify Now →
                    </button>
                  </span>
                )}
              </div>

              {verifiedReadyCandidates.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-bold text-slate-700">Ready from Verification Desk:</span>
                  {verifiedReadyCandidates.slice(0, 8).map((vc) => (
                    <button
                      key={vc.sl}
                      type="button"
                      onClick={() => handleCallCandidate(vc.sl)}
                      className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold font-mono cursor-pointer"
                      title={`Call ${vc.name}`}
                    >
                      #{vc.sl} {vc.name.split(' ')[0]}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-end">
              {/* Searchable Available-Only School Picker (Sorted A–Z by Circle Name!) */}
              <div className="xl:col-span-6 relative" ref={dropdownRef}>
                <label
                  htmlFor="counseling-school-picker"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Select Available School (A–Z by Circle · {availableSchools.length} available)
                </label>
                <div className="relative">
                  <Search className="size-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="counseling-school-picker"
                    type="text"
                    value={
                      effectiveSelectedSchool && !schoolDropdownOpen
                        ? `[${effectiveSelectedSchool.circle}] ${effectiveSelectedSchool.name} (${effectiveSelectedSchool.udise})`
                        : schoolDropdownSearch
                    }
                    disabled={activeCandidate.status === 'allotted'}
                    onFocus={() => setSchoolDropdownOpen(true)}
                    onChange={(e) => {
                      setSelectedSchoolUdise('');
                      setSchoolDropdownSearch(e.target.value);
                      setSchoolDropdownOpen(true);
                    }}
                    placeholder={
                      activeCandidate.status === 'allotted'
                        ? 'Already allotted — print Counseling Form or Issue Appointment Letter'
                        : 'Type Circle Name, School Name, UDISE, or Block...'
                    }
                    className="w-full pl-9 pr-9 py-2.5 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:border-orange-600 focus:outline-none text-sm font-medium text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
                  />
                  {(schoolDropdownSearch || effectiveSelectedSchool) && activeCandidate.status !== 'allotted' && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSchoolUdise('');
                        setSchoolDropdownSearch('');
                        setSchoolDropdownOpen(true);
                      }}
                      aria-label="Clear selected school"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </div>

                {schoolDropdownOpen && activeCandidate.status !== 'allotted' && (
                  <div className="absolute z-40 mt-1.5 w-full max-h-80 overflow-y-auto rounded-xl bg-white border border-slate-300 shadow-xl divide-y divide-slate-100">
                    {dropdownMatches.length > 0 ? (
                      dropdownMatches.map((sc) => (
                        <button
                          key={sc.udise}
                          type="button"
                          onClick={() => {
                            setSelectedSchoolUdise(sc.udise);
                            setSchoolDropdownSearch('');
                            setSchoolDropdownOpen(false);
                          }}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-orange-50 transition-colors cursor-pointer flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-[10px] font-extrabold uppercase tracking-wider text-orange-700">
                              {sc.circle} · {sc.block}
                            </p>
                            <p className="text-sm font-bold text-slate-900 truncate">{sc.name}</p>
                            <p className="text-[11px] text-slate-600">
                              {sc.medium} Medium · CWSN Enrolled: {sc.cwsnEnrolled}
                            </p>
                          </div>
                          <span className="font-mono text-xs font-bold text-slate-800 tabular-nums shrink-0 mt-1">
                            {sc.udise}
                          </span>
                        </button>
                      ))
                    ) : (
                      <div className="px-4 py-6 text-center text-xs text-slate-500">
                        No available schools match “{schoolDropdownSearch}”. Blocked schools are automatically hidden.
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="xl:col-span-6 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCallNext}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold whitespace-nowrap cursor-pointer transition-colors"
                >
                  Call Next Candidate
                  <ArrowRight className="size-4" />
                </button>

                <button
                  type="button"
                  onClick={handleMarkAllotted}
                  disabled={activeCandidate.status === 'allotted' || !effectiveSelectedSchool}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-bold whitespace-nowrap cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <UserCheck className="size-4" />
                  Mark Allotted &amp; Generate Form
                </button>

                {activeCandidate.status === 'allotted' && activeAllottedSchool && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setDocModal({ open: true, tab: 'form', candidateSl: activeCandidate.sl })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-500 text-emerald-950 text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer"
                    >
                      <FileText className="size-4" />
                      Counseling Form
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDocModal({ open: true, tab: 'letter', candidateSl: activeCandidate.sl })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-amber-300 text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer"
                    >
                      <Award className="size-4" />
                      Appointment Letter
                    </button>
                  </>
                )}

                {activeCandidate.status !== 'calling' && activeCandidate.status !== 'allotted' && (
                  <button
                    type="button"
                    onClick={() => handleCallCandidate(activeCandidate.sl)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-950 text-sm font-bold whitespace-nowrap cursor-pointer transition-colors"
                  >
                    Call Sl #{activeCandidate.sl}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleMarkAbsent}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-bold whitespace-nowrap cursor-pointer transition-colors"
                >
                  <UserX className="size-4" />
                  Mark Absent
                </button>

                <button
                  type="button"
                  onClick={handleHoldCandidate}
                  disabled={activeCandidate.status === 'allotted'}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-slate-700 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-bold whitespace-nowrap cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <PauseCircle className="size-4" />
                  Skip / Hold
                </button>

                {(activeCandidate.status === 'allotted' ||
                  activeCandidate.status === 'absent' ||
                  activeCandidate.status === 'hold') && (
                  <button
                    type="button"
                    onClick={handleUndoReassign}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-400 text-amber-950 text-sm font-bold whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <Undo2 className="size-4" />
                    Undo / Reassign
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {/* 4. 29-Candidate Color-Coded Board (Fits cleanly on 1920x1080) */}
        <section
          aria-label="29 Candidate Merit Board"
          className="rounded-2xl bg-white border border-slate-300 shadow-xs p-3.5 sm:p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-950">
              All 29 Candidates Board
            </h3>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-3 rounded-xs bg-emerald-500 border border-emerald-700 inline-block" />
                Allotted ({stats.allotted})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-3 rounded-xs bg-amber-400 border border-amber-600 inline-block" />
                Now Calling
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-3 rounded-xs bg-slate-200 border border-slate-400 inline-block" />
                Waiting / Hold ({stats.pending})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-3 rounded-xs bg-red-500 border border-red-700 inline-block" />
                Absent ({stats.absent})
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-2">
            {state.candidates.map((cand) => {
              const meta = getCandidateStatusMeta(cand.status);
              const allottedSc = cand.allottedSchoolUdise ? schoolByUdise.get(cand.allottedSchoolUdise) : undefined;
              const isSelected = !isViewOnly && activeCandidate?.sl === cand.sl;
              const isNext = nextCandidate?.sl === cand.sl;
              return (
                <button
                  key={cand.sl}
                  type="button"
                  onClick={() => handleSelectCandidate(cand.sl)}
                  disabled={isViewOnly}
                  className={`text-left rounded-lg border px-2.5 py-2 transition-all flex flex-col justify-between min-h-[78px] ${meta.cardClass} ${
                    isSelected
                      ? 'ring-2 ring-orange-600 border-orange-600'
                      : isNext && cand.status === 'waiting'
                        ? 'border-amber-500 bg-amber-50/40'
                        : ''
                  } ${isViewOnly ? 'cursor-default' : 'cursor-pointer hover:brightness-97'}`}
                >
                  <div className="flex items-start justify-between gap-1">
                    <span className="font-mono text-xs font-extrabold tabular-nums">
                      #{String(cand.sl).padStart(2, '0')}
                    </span>
                    <span className={`text-[10px] font-extrabold tracking-wide ${meta.tagClass}`}>
                      {cand.status === 'calling'
                        ? 'CALLING'
                        : isNext && cand.status === 'waiting'
                          ? 'NEXT'
                          : meta.label}
                    </span>
                  </div>

                  <p className="text-xs font-extrabold leading-tight truncate mt-0.5" title={cand.name}>
                    {cand.name}
                  </p>

                  {allottedSc ? (
                    <div className="mt-1 pt-1 border-t border-emerald-300/80 text-[10px] leading-tight text-emerald-900">
                      <p className="font-bold truncate" title={allottedSc.name}>
                        {allottedSc.name}
                      </p>
                      <p className="font-mono tabular-nums text-emerald-800 truncate">
                        {allottedSc.udise} · {cand.appointmentIssuedAt ? 'LETTER ISSUED' : allottedSc.circle}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-1 text-[10px] font-mono tabular-nums opacity-80 truncate">
                      {cand.caste} · {cand.score.toFixed(3)} · Rank #{cand.rank}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* 5. Live School Vacancy Board (158 Official Schools Sorted A–Z by Circle Name) */}
        <section
          aria-label="Live School Vacancy Board"
          className="rounded-2xl bg-white border border-slate-300 shadow-xs overflow-hidden"
        >
          <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-950 flex items-center gap-2">
                  <Building2 className="size-5 text-orange-600 shrink-0" />
                  Live School Vacancy Board (Sorted A–Z by Circle Name)
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Showing {filteredVacancySchools.length} of {sortedSchools.length} official schools · {stats.availableSchools} Available · {stats.blockedSchools} Blocked / Taken
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 self-start sm:self-auto">
                {(
                  [
                    { id: 'all', label: `All (${stats.totalSchools})` },
                    { id: 'available', label: `Available (${stats.availableSchools})` },
                    { id: 'blocked', label: `Blocked (${stats.blockedSchools})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setVacancyStatusFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                      vacancyStatusFilter === tab.id
                        ? 'bg-orange-600 text-white shadow-xs'
                        : 'text-slate-700 hover:text-slate-950'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Circle Name First-Letter Quick Jump Strip */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
                Circle A–Z:
              </span>
              <button
                type="button"
                onClick={() => {
                  setCircleLetterFilter('ALL');
                  setCircleFilter('ALL');
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                  circleLetterFilter === 'ALL'
                    ? 'bg-slate-950 text-amber-300'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                ALL
              </button>
              {circleLetters.map((letter) => (
                <button
                  key={letter}
                  type="button"
                  onClick={() => {
                    setCircleLetterFilter(letter);
                    setCircleFilter('ALL');
                  }}
                  className={`min-w-[30px] px-2 py-1 rounded-md font-mono text-xs font-extrabold cursor-pointer transition-colors ${
                    circleLetterFilter === letter
                      ? 'bg-orange-600 text-white'
                      : 'bg-slate-100 hover:bg-orange-100 text-slate-800'
                  }`}
                >
                  {letter}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <div className="lg:col-span-5 relative">
                <Search className="size-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={vacancySearch}
                  onChange={(e) => setVacancySearch(e.target.value)}
                  placeholder="Search UDISE, School Name, Block, Circle, or allotted candidate..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:border-orange-600 focus:outline-none text-xs sm:text-sm text-slate-900"
                />
              </div>

              <div className="lg:col-span-3">
                <select
                  aria-label="Filter by Block"
                  value={blockFilter}
                  onChange={(e) => {
                    setBlockFilter(e.target.value);
                    setCircleFilter('ALL');
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white focus:border-orange-600 focus:outline-none text-xs sm:text-sm font-medium text-slate-900"
                >
                  <option value="ALL">All Blocks / Muni. ({allBlocks.length})</option>
                  {allBlocks.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-3">
                <select
                  aria-label="Filter by Circle"
                  value={circleFilter}
                  onChange={(e) => setCircleFilter(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white focus:border-orange-600 focus:outline-none text-xs sm:text-sm font-medium text-slate-900"
                >
                  <option value="ALL">All Circles ({availableCirclesForFilter.length})</option>
                  {availableCirclesForFilter.map((ci) => (
                    <option key={ci} value={ci}>
                      {ci}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-1">
                <button
                  type="button"
                  onClick={() => {
                    setVacancySearch('');
                    setBlockFilter('ALL');
                    setCircleFilter('ALL');
                    setCircleLetterFilter('ALL');
                    setVacancyStatusFilter('all');
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-900 text-white text-xs sticky top-0 z-10">
                <tr>
                  <th className="py-3 px-4 font-bold whitespace-nowrap">Circle ↑</th>
                  <th className="py-3 px-4 font-bold whitespace-nowrap">UDISE</th>
                  <th className="py-3 px-4 font-bold">School Name</th>
                  <th className="py-3 px-4 font-bold whitespace-nowrap">Block / Muni.</th>
                  <th className="py-3 px-3 font-bold whitespace-nowrap">Medium</th>
                  <th className="py-3 px-3 font-bold text-right whitespace-nowrap">CWSN</th>
                  <th className="py-3 px-4 font-bold whitespace-nowrap">Status / Allotted To</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs sm:text-sm">
                {filteredVacancySchools.length > 0 ? (
                  filteredVacancySchools.map((sc) => {
                    const blocked = sc.status === 'blocked';
                    return (
                      <tr
                        key={sc.udise}
                        className={blocked ? 'bg-orange-50/75' : 'bg-white hover:bg-slate-50'}
                      >
                        <td className="py-2.5 px-4 font-bold text-orange-800 whitespace-nowrap">
                          {sc.circle}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs font-bold text-slate-800 tabular-nums whitespace-nowrap">
                          {sc.udise}
                        </td>
                        <td className="py-2.5 px-4 font-bold text-slate-900">{sc.name}</td>
                        <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">{sc.block}</td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{sc.medium}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-900 text-right tabular-nums whitespace-nowrap">
                          {sc.cwsnEnrolled}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {blocked ? (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center px-2 py-0.5 rounded bg-orange-600 text-white text-[11px] font-extrabold">
                                BLOCKED / TAKEN
                              </span>
                              <p className="text-[11px] font-bold text-orange-950">
                                Sl #{sc.allottedToSl} — {sc.allottedToName}
                              </p>
                            </div>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-100 border border-emerald-400 text-emerald-900 text-[11px] font-extrabold">
                              AVAILABLE
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={7} className="py-10 px-4 text-center text-sm text-slate-500">
                      No schools match the current search and filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
          </div>
        )}
      </main>

      {/* Official Verification & Option Sheet + Office Memorandum Appointment Order Modal */}
      {(canManage || isVerifier) && (
        <CounselingDocumentsModal
          open={docModal.open}
          initialTab={docModal.tab}
          candidate={docCandidate}
          school={docSchool}
          allowAppointmentLetter={canManage}
          forceBlankOptionSection={Boolean(docModal.forceBlankOption)}
          onClose={() =>
            setDocModal({
              open: false,
              tab: 'form',
              candidateSl: null,
              overrideCandidate: null,
              forceBlankOption: false,
            })
          }
          onSaveAppointmentDetails={handleSaveAppointmentDetails}
        />
      )}

      {/* Verification Desk Officer Login Modal */}
      <VerifierLoginModal
        open={verifierLoginOpen}
        onClose={() => setVerifierLoginOpen(false)}
        onLoginSuccess={() => setActiveWorkspaceTab('verification')}
      />

      {/* Reset All Data Confirmation Modal (Admin Only, No window.confirm) */}
      {canManage && resetModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-300 shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="size-10 rounded-xl bg-red-100 text-red-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="size-5" />
              </div>
              <div>
                <h4 className="text-lg font-extrabold text-slate-950">Reset All Counseling Data?</h4>
                <p className="text-sm text-slate-600 mt-1">
                  This clears every allotment and issued appointment letter record, unlocks all {sortedSchools.length} schools back to AVAILABLE, resets all 29 candidates to waiting (with Sl No. 1 active), and syncs immediately to the popped-out TV screen.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-bold cursor-pointer"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import Official School List CSV Modal (Admin Only) */}
      {canManage && importModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-300 shadow-2xl max-w-2xl w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-lg font-extrabold text-slate-950">Replace Official School List (CSV)</h4>
                <p className="text-xs text-slate-600 mt-1">
                  All 158 schools from your uploaded official CSV are already loaded and sorted A–Z by Circle Name. Use this tool only if you need to replace them with a revised CSV.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close import modal"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer">
                <Upload className="size-3.5" />
                Choose .CSV File
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleImportCsvFile}
                  className="sr-only"
                />
              </label>

              <textarea
                rows={8}
                value={csvDraft}
                onChange={(e) => {
                  setCsvDraft(e.target.value);
                  setCsvError('');
                }}
                placeholder={`Srl. No.,District Name,Block Name,Circle Name,UDISE Code,School Name,Total CWSN Enrolled,No. of vacancy,SCHOOL TYPE,MEDIUM 1`}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:border-orange-600 focus:outline-none p-3 font-mono text-xs text-slate-900"
              />

              {csvError && (
                <p className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {csvError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApplySchoolCsv}
                disabled={!csvDraft.trim()}
                className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-bold cursor-pointer disabled:cursor-not-allowed"
              >
                Replace School List
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
