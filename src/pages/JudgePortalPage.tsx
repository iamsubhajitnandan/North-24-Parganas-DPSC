import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Gavel,
  KeyRound,
  Lock,
  LogOut,
  Search,
  Send,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  formatTimestamp,
  NORTH_24_PARGANAS_SUBDIVISIONS,
  OFFICIAL_32_EVENT_SLOTS,
  sanitizeDocId,
} from '../data/defaults';
import { useFirebase } from '../context/FirebaseContext';
import { useToast } from '../context/ToastContext';
import { db, handleFirestoreError } from '../lib/firebase';
import { CircleCrest } from '../components/Layout';
import {
  OperationType,
  type FieldRosterSchool,
  type Gender,
  type GroupCode,
  type JudgeResultSubmission,
  type OfficialEventSlot,
  type PodiumEntry,
} from '../types/sports';

function emptyPodium(): PodiumEntry {
  return { studentName: '', schoolName: '', panchayatName: '', chestNumber: '', performance: '' };
}

interface RosterCandidate {
  id: string;
  fullName: string;
  schoolName: string;
  panchayatName: string;
  chestNumber: string;
  groupCode: GroupCode;
  gender: Gender;
  eventIds: string[];
}

function slotKeyOf(slot: Pick<OfficialEventSlot, 'eventId' | 'gender'>): string {
  return `${slot.eventId}__${slot.gender}`;
}

export function JudgePortalPage() {
  const {
    user,
    authReady,
    roleLoading,
    judgeAccount,
    isActiveJudge,
    portalConfig,
    signInAsJudge,
    signOutUser,
  } = useFirebase();
  const { showToast } = useToast();

  // Login gate state
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [loginFeedback, setLoginFeedback] = useState<{ message: string; needsFirebaseSetup?: boolean } | null>(null);

  // Judge workspace state
  const [rosterSchools, setRosterSchools] = useState<FieldRosterSchool[]>([]);
  const [mySubmissions, setMySubmissions] = useState<JudgeResultSubmission[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const [groupFilter, setGroupFilter] = useState<'ALL' | GroupCode>('ALL');
  const [genderFilter, setGenderFilter] = useState<'ALL' | Gender>('ALL');
  const [slotSearch, setSlotSearch] = useState('');
  const [participantSearch, setParticipantSearch] = useState('');
  const [selectedSlotKey, setSelectedSlotKey] = useState<string>('');

  const [firstPlace, setFirstPlace] = useState<PodiumEntry>(emptyPodium());
  const [secondPlace, setSecondPlace] = useState<PodiumEntry>(emptyPodium());
  const [thirdPlace, setThirdPlace] = useState<PodiumEntry>(emptyPodium());
  const [judgeNotes, setJudgeNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Eligible slots filtered strictly to this Judge's assigned scope
  const assignedSlots = useMemo(() => {
    if (!judgeAccount) return [];
    const allowedEventIds = Array.isArray(judgeAccount.assignedEventIds) ? judgeAccount.assignedEventIds : [];
    return OFFICIAL_32_EVENT_SLOTS.filter((slot) => {
      if (judgeAccount.assignedGroup !== 'ALL' && slot.groupCode !== judgeAccount.assignedGroup) return false;
      if (judgeAccount.assignedGender !== 'ALL' && slot.gender !== judgeAccount.assignedGender) return false;
      if (allowedEventIds.length > 0 && !allowedEventIds.includes(slot.eventId)) return false;
      return true;
    });
  }, [judgeAccount]);

  const filteredSlots = useMemo(() => {
    const q = slotSearch.trim().toLowerCase();
    return assignedSlots.filter((slot) => {
      if (groupFilter !== 'ALL' && slot.groupCode !== groupFilter) return false;
      if (genderFilter !== 'ALL' && slot.gender !== genderFilter) return false;
      if (q) {
        const hay = `${slot.eventName} group ${slot.groupCode} ${slot.gender}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [assignedSlots, groupFilter, genderFilter, slotSearch]);

  // Select first available slot automatically
  useEffect(() => {
    if (!assignedSlots.length) {
      setSelectedSlotKey('');
      return;
    }
    if (!selectedSlotKey || !assignedSlots.some((s) => slotKeyOf(s) === selectedSlotKey)) {
      setSelectedSlotKey(slotKeyOf(assignedSlots[0]));
    }
  }, [assignedSlots, selectedSlotKey]);

  // Real-time listeners for active Judge only
  useEffect(() => {
    if (!authReady || !isActiveJudge || !user) {
      setRosterSchools([]);
      setMySubmissions([]);
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    const unsubRoster = onSnapshot(
      query(collection(db, 'fieldRoster'), where('active', '==', true)),
      (snap) => {
        setRosterSchools(snap.docs.map((d) => d.data() as FieldRosterSchool));
      },
      (err) => {
        console.warn('fieldRoster listener error for Judge:', err);
      }
    );

    const unsubSubmissions = onSnapshot(
      query(collection(db, 'judgeResultSubmissions'), where('judgeUid', '==', user.uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<JudgeResultSubmission, 'id'>) }))
          .sort((a, b) => {
            const aSec = (a.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const bSec = (b.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return bSec - aSec;
          });
        setMySubmissions(list);
        setLoadingData(false);
      },
      (err) => {
        setLoadingData(false);
        handleFirestoreError(err, OperationType.LIST, 'judgeResultSubmissions');
      }
    );

    return () => {
      unsubRoster();
      unsubSubmissions();
    };
  }, [authReady, isActiveJudge, user]);

  const submissionsBySlot = useMemo(() => {
    const map = new Map<string, JudgeResultSubmission>();
    mySubmissions.forEach((sub) => {
      if (!map.has(sub.slotKey)) {
        map.set(sub.slotKey, sub);
      }
    });
    return map;
  }, [mySubmissions]);

  const selectedSlot = useMemo(
    () => assignedSlots.find((s) => slotKeyOf(s) === selectedSlotKey) ?? null,
    [assignedSlots, selectedSlotKey]
  );

  const activeSubmission = selectedSlot ? submissionsBySlot.get(slotKeyOf(selectedSlot)) ?? null : null;

  // Populate form when switching event slots or when activeSubmission loads
  useEffect(() => {
    if (activeSubmission) {
      setFirstPlace({ ...emptyPodium(), ...activeSubmission.firstPlace });
      setSecondPlace({ ...emptyPodium(), ...activeSubmission.secondPlace });
      setThirdPlace({ ...emptyPodium(), ...activeSubmission.thirdPlace });
      setJudgeNotes(activeSubmission.judgeNotes || '');
    } else {
      setFirstPlace(emptyPodium());
      setSecondPlace(emptyPodium());
      setThirdPlace(emptyPodium());
      setJudgeNotes('');
    }
  }, [selectedSlotKey, activeSubmission?.id, activeSubmission?.status]);

  // Flat candidate index from synced Field Roster
  const allCandidates = useMemo<RosterCandidate[]>(() => {
    const out: RosterCandidate[] = [];
    rosterSchools.forEach((sch) => {
      (sch.students || []).forEach((s) => {
        out.push({
          id: s.id,
          fullName: s.fullName,
          schoolName: s.schoolName || sch.schoolName,
          panchayatName: sch.panchayatName,
          chestNumber: (s.chestNumber || '').trim(),
          groupCode: s.groupCode,
          gender: s.gender,
          eventIds: Array.isArray(s.eventIds) ? s.eventIds : [],
        });
      });
    });
    return out;
  }, [rosterSchools]);

  const candidatesForSelectedSlot = useMemo(() => {
    if (!selectedSlot) return [];
    const seen = new Set<string>();
    const out: RosterCandidate[] = [];
    allCandidates.forEach((c) => {
      if (
        c.groupCode !== selectedSlot.groupCode ||
        c.gender !== selectedSlot.gender ||
        !c.eventIds.includes(selectedSlot.eventId)
      ) {
        return;
      }
      const dedupKey = c.chestNumber
        ? `chest:${c.chestNumber.toUpperCase()}`
        : `name:${c.fullName.trim().toLowerCase()}|${c.schoolName.trim().toLowerCase()}|${c.panchayatName.trim().toLowerCase()}`;
      if (seen.has(dedupKey)) return;
      seen.add(dedupKey);
      out.push(c);
    });
    return out.sort(
      (a, b) => a.chestNumber.localeCompare(b.chestNumber) || a.fullName.localeCompare(b.fullName)
    );
  }, [allCandidates, selectedSlot]);

  const filteredCandidatesForSelectedSlot = useMemo(() => {
    const q = participantSearch.trim().toLowerCase();
    if (!q) return candidatesForSelectedSlot;
    return candidatesForSelectedSlot.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.chestNumber.toLowerCase().includes(q) ||
        c.schoolName.toLowerCase().includes(q) ||
        c.panchayatName.toLowerCase().includes(q)
    );
  }, [candidatesForSelectedSlot, participantSearch]);

  useEffect(() => {
    setParticipantSearch('');
  }, [selectedSlotKey]);

  const matchesPodium = (c: RosterCandidate, p: PodiumEntry) => {
    if (c.chestNumber && p.chestNumber) {
      return c.chestNumber.trim().toUpperCase() === p.chestNumber.trim().toUpperCase();
    }
    return (
      Boolean(p.studentName.trim()) &&
      c.fullName.trim().toLowerCase() === p.studentName.trim().toLowerCase() &&
      c.schoolName.trim().toLowerCase() === (p.schoolName || '').trim().toLowerCase()
    );
  };

  const candidateByChest = useMemo(() => {
    const map = new Map<string, RosterCandidate>();
    allCandidates.forEach((c) => {
      if (c.chestNumber) {
        map.set(c.chestNumber.toUpperCase(), c);
      }
    });
    return map;
  }, [allCandidates]);

  const stats = useMemo(() => {
    const pending = mySubmissions.filter((s) => s.status === 'pending').length;
    const approved = mySubmissions.filter((s) => s.status === 'approved').length;
    const rejected = mySubmissions.filter((s) => s.status === 'rejected').length;
    return { totalSlots: assignedSlots.length, pending, approved, rejected };
  }, [assignedSlots.length, mySubmissions]);

  const handleJudgeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginFeedback(null);
    setSigningIn(true);
    try {
      const res = await signInAsJudge(loginId, password);
      if (res.ok) {
        setPassword('');
        setLoginFeedback(null);
        showToast({
          title: 'Judge Session Active',
          message: 'Signed in to Judges Result Entry Module.',
          variant: 'success',
        });
      } else {
        setLoginFeedback({
          message: res.message || 'Unable to sign in with these Judge credentials.',
          needsFirebaseSetup: res.needsFirebaseSetup,
        });
      }
    } finally {
      setSigningIn(false);
    }
  };

  const applyCandidateToPlace = (
    setter: React.Dispatch<React.SetStateAction<PodiumEntry>>,
    candidateId: string
  ) => {
    const found = candidatesForSelectedSlot.find((c) => c.id === candidateId);
    if (!found) return;
    setter((prev) => ({
      ...prev,
      chestNumber: found.chestNumber,
      studentName: found.fullName,
      schoolName: found.schoolName,
      panchayatName: found.panchayatName,
    }));
  };

  const handleChestChange = (
    setter: React.Dispatch<React.SetStateAction<PodiumEntry>>,
    value: string
  ) => {
    const clean = value.slice(0, 24);
    const matched = candidateByChest.get(clean.trim().toUpperCase());
    if (matched) {
      setter((prev) => ({
        ...prev,
        chestNumber: clean,
        studentName: matched.fullName,
        schoolName: matched.schoolName,
        panchayatName: matched.panchayatName,
      }));
    } else {
      setter((prev) => ({ ...prev, chestNumber: clean }));
    }
  };

  const sanitizePodium = (p: PodiumEntry): PodiumEntry => ({
    studentName: p.studentName.trim().slice(0, 120),
    schoolName: p.schoolName.trim().slice(0, 160),
    panchayatName: (p.panchayatName || '').trim().slice(0, 100),
    chestNumber: p.chestNumber.trim().slice(0, 24),
    performance: p.performance.trim().slice(0, 60),
  });

  const handleSubmitResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !judgeAccount || !selectedSlot) return;

    if (activeSubmission?.status === 'approved') {
      showToast({
        title: 'Already Approved',
        message: 'This event result has been approved by District Admin and is locked.',
        variant: 'info',
      });
      return;
    }

    const p1 = sanitizePodium(firstPlace);
    const p2 = sanitizePodium(secondPlace);
    const p3 = sanitizePodium(thirdPlace);

    if (!p1.studentName) {
      showToast({
        title: '1st Place Required',
        message: 'Enter at least the 1st Place winner name before submitting for Admin approval.',
        variant: 'warning',
      });
      return;
    }

    const slotKey = slotKeyOf(selectedSlot);
    const submissionId = sanitizeDocId(`${slotKey}__${user.uid.slice(0, 12)}`);

    setSubmitting(true);
    try {
      if (activeSubmission && (activeSubmission.status === 'pending' || activeSubmission.status === 'rejected')) {
        await updateDoc(doc(db, 'judgeResultSubmissions', activeSubmission.id), {
          firstPlace: p1,
          secondPlace: p2,
          thirdPlace: p3,
          judgeNotes: judgeNotes.trim().slice(0, 400),
          judgeName: judgeAccount.fullName.slice(0, 120),
          status: 'pending',
          updatedAt: serverTimestamp(),
        });
        showToast({
          title: 'Resubmitted for Admin Approval',
          message: `Updated provisional result for Group ${selectedSlot.groupCode} ${selectedSlot.gender} — ${selectedSlot.eventName}.`,
          variant: 'success',
        });
      } else {
        await setDoc(doc(db, 'judgeResultSubmissions', submissionId), {
          slotKey,
          eventId: selectedSlot.eventId,
          eventName: selectedSlot.eventName,
          groupCode: selectedSlot.groupCode,
          gender: selectedSlot.gender,
          firstPlace: p1,
          secondPlace: p2,
          thirdPlace: p3,
          judgeUid: user.uid,
          judgeLoginId: judgeAccount.loginId,
          judgeName: judgeAccount.fullName.slice(0, 120),
          judgeNotes: judgeNotes.trim().slice(0, 400),
          status: 'pending',
          adminRemarks: '',
          reviewedBy: '',
          publishedToLive: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast({
          title: 'Submitted for Admin Approval',
          message: `Group ${selectedSlot.groupCode} ${selectedSlot.gender} — ${selectedSlot.eventName} sent to District Admin queue.`,
          variant: 'success',
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `judgeResultSubmissions/${submissionId}`);
    } finally {
      setSubmitting(false);
    }
  };

  if (!authReady || roleLoading) {
    return (
      <div className="mx-auto max-w-2xl px-4 sm:px-6 py-20 text-center space-y-3">
        <div className="inline-flex items-center justify-center size-12 rounded-xl bg-saffron-soft text-saffron border border-saffron/30">
          <Gavel className="size-6" />
        </div>
        <p className="text-sm font-medium text-ink-muted">Verifying authorized Judge credentials…</p>
      </div>
    );
  }

  // ==================== RESTRICTED JUDGES-ONLY LOGIN GATE ====================
  if (!isActiveJudge || !judgeAccount) {
    const signedInNonJudge = Boolean(user && !isActiveJudge);

    return (
      <div className="mx-auto max-w-xl px-4 sm:px-6 py-12 sm:py-16">
        <div className="saffron-card rounded-2xl overflow-hidden shadow-[0_20px_50px_-15px_rgba(38,18,7,0.16)]">
          {/* Header Banner */}
          <div className="bg-gradient-to-r from-[#180B04] via-[#261207] to-[#431407] text-white px-6 py-7 border-b-[3px] border-saffron">
            <div className="flex items-center gap-3.5">
              <CircleCrest className="size-12 ring-gold/60" />
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-gold">
                  Restricted Technical Officials Sublink
                </p>
                <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white leading-tight mt-0.5">
                  Judges Result Entry Module
                </h1>
                <p className="text-xs text-white/75 mt-1">
                  {portalConfig.circleName} · {portalConfig.seasonLabel}
                </p>
              </div>
            </div>
          </div>

          <div className="p-6 space-y-5">
            {/* Strict Restriction Notice */}
            <div className="p-3.5 rounded-lg bg-surface border border-line flex items-start gap-3">
              <Lock className="size-4 text-ochre-deep shrink-0 mt-0.5" />
              <div className="text-xs text-ink-muted leading-relaxed space-y-1">
                <p className="font-semibold text-ochre-deep">
                  Access Restricted Exclusively to Appointed Judges
                </p>
                <p>
                  Sign in with the dedicated <strong>Judge Login ID</strong> and <strong>Password</strong> created by the District Admin (no email required). All submitted results remain provisional until verified and approved by District Admin.
                </p>
              </div>
            </div>

            {signedInNonJudge && (
              <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-amber-900">
                  <ShieldAlert className="size-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Current session is not an active Judge account.</p>
                    <p className="mt-0.5">
                      Enter a Judge Login ID &amp; Password below to switch into the Judges Result Entry portal, or sign out first.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="px-2.5 py-1.5 rounded-md bg-white border border-amber-300 text-xs font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign Out
                </button>
              </div>
            )}

            <form onSubmit={handleJudgeLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="judge-login-id" className="block text-xs font-bold text-ochre-deep uppercase tracking-wide">
                  Judge Login ID (Username)
                </label>
                <div className="relative">
                  <UserCheck className="size-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="judge-login-id"
                    type="text"
                    autoComplete="username"
                    required
                    value={loginId}
                    onChange={(e) => setLoginId(e.target.value)}
                    placeholder="e.g. judge01 or track-judge-a"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-line bg-white text-sm font-mono focus:outline-none focus:border-saffron"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="judge-password" className="block text-xs font-bold text-ochre-deep uppercase tracking-wide">
                  Password
                </label>
                <div className="relative">
                  <KeyRound className="size-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="judge-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter assigned password"
                    className="w-full pl-9 pr-10 py-2.5 rounded-lg border border-line bg-white text-sm focus:outline-none focus:border-saffron"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              {loginFeedback && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="size-3.5 shrink-0" />
                    {loginFeedback.message}
                  </p>
                  {loginFeedback.needsFirebaseSetup && (
                    <p className="text-[11px] text-red-700">
                      Admin Note: Enable <strong>Email/Password</strong> under Firebase Console → Authentication → Sign-in method.
                    </p>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={signingIn}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-saffron text-white text-sm font-bold hover:bg-saffron-hover disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Gavel className="size-4" />
                {signingIn ? 'Verifying Judge Login…' : 'Sign In to Judges Result Entry'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // ==================== AUTHENTICATED JUDGE RESULT ENTRY WORKSPACE ====================
  const isLockedApproved = activeSubmission?.status === 'approved';
  const scopeSummary = [
    judgeAccount.assignedGroup === 'ALL' ? 'All Groups (A/B/C)' : `Group ${judgeAccount.assignedGroup}`,
    judgeAccount.assignedGender === 'ALL' ? 'Boys & Girls' : judgeAccount.assignedGender,
    judgeAccount.assignedEventIds?.length
      ? `${judgeAccount.assignedEventIds.length} Specific Event(s)`
      : 'All Assigned Events',
  ].join(' · ');

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8 space-y-6">
      {/* Top Judge Identity Header */}
      <div className="bg-gradient-to-r from-[#180B04] via-[#261207] to-[#431407] text-white rounded-2xl p-6 border-b-[3px] border-saffron flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-[0_14px_32px_-12px_rgba(38,18,7,0.35)]">
        <div className="flex items-start sm:items-center gap-4">
          <div className="size-12 rounded-xl bg-saffron/20 border border-saffron/45 flex items-center justify-center shrink-0">
            <Gavel className="size-6 text-gold" />
          </div>
          <div className="space-y-0.5">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-gold">
              Judges Result Entry · Provisional Submission Portal
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              {judgeAccount.fullName}
            </h1>
            <p className="text-xs text-white/80 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-mono text-gold">Login ID: {judgeAccount.loginId}</span>
              {judgeAccount.assignedGround && <span>Ground: {judgeAccount.assignedGround}</span>}
              <span>Scope: {scopeSummary}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
          >
            <LogOut className="size-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-line rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">Assigned Event Slots</p>
          <p className="font-mono text-2xl font-extrabold text-ochre-deep tabular-nums mt-1">{stats.totalSlots}</p>
        </div>
        <div className="bg-white border border-line rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-amber-700">Pending Admin Approval</p>
          <p className="font-mono text-2xl font-extrabold text-amber-700 tabular-nums mt-1">{stats.pending}</p>
        </div>
        <div className="bg-white border border-line rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">Approved by Admin</p>
          <p className="font-mono text-2xl font-extrabold text-emerald-700 tabular-nums mt-1">{stats.approved}</p>
        </div>
        <div className="bg-white border border-line rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-red-700">Returned for Correction</p>
          <p className="font-mono text-2xl font-extrabold text-red-700 tabular-nums mt-1">{stats.rejected}</p>
        </div>
      </div>

      {/* Main 2-Column Result Entry Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Assigned Event Slot Selector */}
        <section className="lg:col-span-4 min-w-0 bg-white border border-line rounded-xl overflow-hidden">
          <div className="p-4 border-b border-line bg-surface/70 space-y-3">
            <div>
              <h2 className="font-display text-base font-bold text-ochre-deep">Select Competition Event</h2>
              <p className="text-xs text-ink-muted">
                Choose an assigned event slot to enter 1st, 2nd &amp; 3rd Place winners.
              </p>
            </div>
            <div className="relative">
              <Search className="size-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={slotSearch}
                onChange={(e) => setSlotSearch(e.target.value)}
                placeholder="Search event name…"
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-line bg-white text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value as 'ALL' | GroupCode)}
                className="px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-medium"
              >
                <option value="ALL">All Groups</option>
                <option value="A">Group A</option>
                <option value="B">Group B</option>
                <option value="C">Group C</option>
              </select>
              <select
                value={genderFilter}
                onChange={(e) => setGenderFilter(e.target.value as 'ALL' | Gender)}
                className="px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-medium"
              >
                <option value="ALL">Boys &amp; Girls</option>
                <option value="Boys">Boys</option>
                <option value="Girls">Girls</option>
              </select>
            </div>
          </div>

          <div className="max-h-[540px] overflow-y-auto divide-y divide-line">
            {filteredSlots.length === 0 ? (
              <div className="p-6 text-center text-xs text-ink-muted">
                No event slots match your filter or assignment.
              </div>
            ) : (
              filteredSlots.map((slot) => {
                const key = slotKeyOf(slot);
                const sub = submissionsBySlot.get(key);
                const isSelected = key === selectedSlotKey;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedSlotKey(key)}
                    className={`w-full px-4 py-3 text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      isSelected ? 'bg-saffron-soft/80' : 'hover:bg-surface/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-mono text-ink-muted tabular-nums">
                        #{String(slot.sl).padStart(2, '0')} · Group {slot.groupCode} · {slot.gender}
                      </p>
                      <p className={`text-sm font-bold truncate ${isSelected ? 'text-ochre-deep' : 'text-ink'}`}>
                        {slot.eventName}
                      </p>
                    </div>
                    <div className="shrink-0">
                      {sub?.status === 'approved' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                          <CheckCircle2 className="size-3" />
                          Approved
                        </span>
                      ) : sub?.status === 'rejected' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 border border-red-200 text-[11px] font-semibold text-red-800">
                          <XCircle className="size-3" />
                          Returned
                        </span>
                      ) : sub?.status === 'pending' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
                          <Clock className="size-3" />
                          Pending
                        </span>
                      ) : (
                        <span className="text-[11px] text-ink-muted">Not Entered</span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right: Podium Entry Form */}
        <section className="lg:col-span-8 min-w-0 bg-white border border-line rounded-xl overflow-hidden">
          {!selectedSlot ? (
            <div className="p-10 text-center space-y-2">
              <Gavel className="size-8 text-ink-muted mx-auto" />
              <p className="text-sm font-semibold text-ochre-deep">No Event Assigned</p>
              <p className="text-xs text-ink-muted">
                Ask the District Admin to assign event slots to your Judge profile.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmitResult} className="divide-y divide-line">
              {/* Form Header */}
              <div className="p-5 bg-surface/60 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-mono font-semibold text-saffron">
                    Slot #{String(selectedSlot.sl).padStart(2, '0')} · Group {selectedSlot.groupCode} ({selectedSlot.dobRangeLabel}) · {selectedSlot.gender}
                  </p>
                  <h2 className="font-display text-xl font-extrabold text-ochre-deep">
                    {selectedSlot.eventName}
                  </h2>
                </div>
                <div className="text-right">
                  {candidatesForSelectedSlot.length > 0 ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-line text-xs font-medium text-ochre-deep">
                      <Award className="size-3.5 text-saffron" />
                      <span className="font-mono tabular-nums">{candidatesForSelectedSlot.length}</span> synced participants
                    </span>
                  ) : (
                    <span className="text-xs text-ink-muted">Manual entry enabled (roster not synced for this event)</span>
                  )}
                </div>
              </div>

              {/* Status Feedback Callouts */}
              {activeSubmission?.status === 'rejected' && (
                <div className="p-4 bg-red-50 flex items-start gap-3">
                  <AlertTriangle className="size-4 text-red-700 shrink-0 mt-0.5" />
                  <div className="text-xs text-red-900 space-y-0.5">
                    <p className="font-bold">Returned by District Admin for Correction</p>
                    <p>{activeSubmission.adminRemarks || 'Please review the podium entries and resubmit.'}</p>
                  </div>
                </div>
              )}

              {activeSubmission?.status === 'approved' && (
                <div className="p-4 bg-emerald-50 flex items-start gap-3">
                  <CheckCircle2 className="size-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-900 space-y-0.5">
                    <p className="font-bold">
                      Approved by {activeSubmission.reviewedBy || 'District Admin'}
                      {activeSubmission.publishedToLive ? ' & Published to Live Results' : ' (Saved as Draft)'}
                    </p>
                    <p>
                      This event result is finalized and locked. Contact District Admin if any post-approval correction is required.
                    </p>
                  </div>
                </div>
              )}

              {activeSubmission?.status === 'pending' && (
                <div className="p-4 bg-amber-50 flex items-start gap-3">
                  <Clock className="size-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-900">
                    <p className="font-bold">Submitted — Awaiting District Admin Approval</p>
                    <p>You may still update and resubmit this entry until District Admin approves it.</p>
                  </div>
                </div>
              )}

              {/* Auto-Populated Approved Participants List */}
              <div className="p-5 bg-surface/35 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <h3 className="text-sm font-extrabold text-ochre-deep flex items-center gap-2">
                      <Award className="size-4 text-saffron" />
                      Approved Participants List
                      <span className="px-2 py-0.5 rounded-md bg-saffron-soft text-ochre-deep font-mono text-xs tabular-nums">
                        {candidatesForSelectedSlot.length}
                      </span>
                    </h3>
                    <p className="text-[11px] text-ink-muted mt-0.5">
                      Auto-populated for Group {selectedSlot.groupCode} {selectedSlot.gender} — {selectedSlot.eventName}. Click 1st, 2nd, or 3rd to assign a podium slot instantly.
                    </p>
                  </div>
                  {candidatesForSelectedSlot.length > 0 && (
                    <div className="relative w-full sm:w-56">
                      <Search className="size-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={participantSearch}
                        onChange={(e) => setParticipantSearch(e.target.value)}
                        placeholder="Filter chest, name, school…"
                        className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-line bg-white text-xs focus:outline-none focus:border-saffron"
                      />
                    </div>
                  )}
                </div>

                {candidatesForSelectedSlot.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-line bg-white p-4 text-center text-xs text-ink-muted">
                    No approved participants synced for this event yet. District Admin sync updates this list automatically when chest numbers or student records are updated — you may also enter winners manually below.
                  </div>
                ) : (
                  <div className="rounded-lg border border-line bg-white overflow-hidden">
                    <div className="max-h-60 overflow-y-auto overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="sticky top-0 bg-surface border-b border-line text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                          <tr>
                            <th className="py-2 px-3">Chest #</th>
                            <th className="py-2 px-3">Participant</th>
                            <th className="py-2 px-3">School / Sub-Div</th>
                            <th className="py-2 px-3 text-right">Assign Podium</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {filteredCandidatesForSelectedSlot.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="py-4 px-3 text-center text-ink-muted">
                                No participant matches “{participantSearch}”.
                              </td>
                            </tr>
                          ) : (
                            filteredCandidatesForSelectedSlot.map((c) => {
                              const is1st = matchesPodium(c, firstPlace);
                              const is2nd = matchesPodium(c, secondPlace);
                              const is3rd = matchesPodium(c, thirdPlace);
                              return (
                                <tr key={c.id} className="hover:bg-canvas/70">
                                  <td className="py-2 px-3 font-mono font-bold text-ochre-deep whitespace-nowrap">
                                    {c.chestNumber ? `#${c.chestNumber}` : '—'}
                                  </td>
                                  <td className="py-2 px-3 font-semibold text-ink">{c.fullName}</td>
                                  <td className="py-2 px-3 text-ink-muted">
                                    <span className="text-ink font-medium">{c.schoolName}</span>
                                    <span className="block text-[10px]">{c.panchayatName}</span>
                                  </td>
                                  <td className="py-2 px-3 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={isLockedApproved}
                                        onClick={() => applyCandidateToPlace(setFirstPlace, c.id)}
                                        className={`px-2 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-40 ${
                                          is1st
                                            ? 'bg-amber-500 text-white border-amber-500'
                                            : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                                        }`}
                                      >
                                        1st
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isLockedApproved}
                                        onClick={() => applyCandidateToPlace(setSecondPlace, c.id)}
                                        className={`px-2 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-40 ${
                                          is2nd
                                            ? 'bg-slate-600 text-white border-slate-600'
                                            : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                                        }`}
                                      >
                                        2nd
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isLockedApproved}
                                        onClick={() => applyCandidateToPlace(setThirdPlace, c.id)}
                                        className={`px-2 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-40 ${
                                          is3rd
                                            ? 'bg-orange-600 text-white border-orange-600'
                                            : 'bg-orange-50 text-orange-900 border-orange-200 hover:bg-orange-100'
                                        }`}
                                      >
                                        3rd
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* 1st / 2nd / 3rd Place Entry Blocks */}
              <div className="p-5 space-y-4">
                {(
                  [
                    {
                      rankLabel: '1st Place (Gold)',
                      accent: 'text-amber-800 bg-amber-50 border-amber-200',
                      value: firstPlace,
                      setter: setFirstPlace,
                      required: true,
                    },
                    {
                      rankLabel: '2nd Place (Silver)',
                      accent: 'text-slate-700 bg-slate-50 border-slate-200',
                      value: secondPlace,
                      setter: setSecondPlace,
                      required: false,
                    },
                    {
                      rankLabel: '3rd Place (Bronze)',
                      accent: 'text-orange-800 bg-orange-50 border-orange-200',
                      value: thirdPlace,
                      setter: setThirdPlace,
                      required: false,
                    },
                  ] as const
                ).map(({ rankLabel, accent, value, setter, required }) => (
                  <div key={rankLabel} className="rounded-lg border border-line bg-white overflow-hidden">
                    <div className={`px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 ${accent}`}>
                      <span className="text-xs font-extrabold uppercase tracking-wide">
                        {rankLabel} {required ? '*' : ''}
                      </span>
                      {candidatesForSelectedSlot.length > 0 && !isLockedApproved && (
                        <select
                          aria-label={`Select athlete for ${rankLabel}`}
                          value=""
                          onChange={(e) => {
                            if (e.target.value) applyCandidateToPlace(setter, e.target.value);
                          }}
                          className="px-2.5 py-1 rounded border border-line bg-white text-xs text-ink font-medium max-w-[260px]"
                        >
                          <option value="">Quick-fill from event roster…</option>
                          {candidatesForSelectedSlot.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.chestNumber ? `[${c.chestNumber}] ` : ''}
                              {c.fullName} — {c.panchayatName}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div className="p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-3 space-y-1">
                        <label className="block text-[11px] font-semibold text-ink-muted">Chest No.</label>
                        <input
                          type="text"
                          disabled={isLockedApproved}
                          value={value.chestNumber}
                          onChange={(e) => handleChestChange(setter, e.target.value)}
                          placeholder="Auto-fills"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-line text-sm font-mono uppercase disabled:bg-surface"
                        />
                      </div>
                      <div className="sm:col-span-5 space-y-1">
                        <label className="block text-[11px] font-semibold text-ink-muted">
                          Student Full Name {required ? '*' : ''}
                        </label>
                        <input
                          type="text"
                          required={required}
                          disabled={isLockedApproved}
                          value={value.studentName}
                          onChange={(e) => setter((prev) => ({ ...prev, studentName: e.target.value }))}
                          placeholder="Competitor full name"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-line text-sm disabled:bg-surface"
                        />
                      </div>
                      <div className="sm:col-span-4 space-y-1">
                        <label className="block text-[11px] font-semibold text-ink-muted">Timing / Distance / Score</label>
                        <input
                          type="text"
                          disabled={isLockedApproved}
                          value={value.performance}
                          onChange={(e) => setter((prev) => ({ ...prev, performance: e.target.value }))}
                          placeholder="e.g. 12.40s / 3.85m"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-line text-sm font-mono disabled:bg-surface"
                        />
                      </div>
                      <div className="sm:col-span-7 space-y-1">
                        <label className="block text-[11px] font-semibold text-ink-muted">School Name</label>
                        <input
                          type="text"
                          disabled={isLockedApproved}
                          value={value.schoolName}
                          onChange={(e) => setter((prev) => ({ ...prev, schoolName: e.target.value }))}
                          placeholder="Primary School name"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-line text-sm disabled:bg-surface"
                        />
                      </div>
                      <div className="sm:col-span-5 space-y-1">
                        <label className="block text-[11px] font-semibold text-ink-muted">Sub-Division</label>
                        <select
                          disabled={isLockedApproved}
                          value={value.panchayatName || ''}
                          onChange={(e) => setter((prev) => ({ ...prev, panchayatName: e.target.value }))}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-sm disabled:bg-surface"
                        >
                          <option value="">Select Sub-Division…</option>
                          {NORTH_24_PARGANAS_SUBDIVISIONS.map((sub) => (
                            <option key={sub} value={sub}>
                              {sub}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                ))}

                {/* Judge Remarks */}
                <div className="space-y-1.5">
                  <label htmlFor="judge-notes" className="block text-xs font-bold text-ochre-deep">
                    Judge Technical Remarks (Optional)
                  </label>
                  <textarea
                    id="judge-notes"
                    rows={2}
                    disabled={isLockedApproved}
                    value={judgeNotes}
                    onChange={(e) => setJudgeNotes(e.target.value)}
                    maxLength={400}
                    placeholder="Record tie-breaker note, photo-finish observation, or foul/protest note for District Admin…"
                    className="w-full px-3 py-2 rounded-lg border border-line text-sm disabled:bg-surface"
                  />
                </div>
              </div>

              {/* Action Footer */}
              <div className="px-5 py-4 bg-surface/60 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-ink-muted">
                  Submitted results go to the <strong>District Admin Approval Queue</strong> and are not published live until approved.
                </p>
                {!isLockedApproved && (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-saffron text-white text-sm font-bold hover:bg-saffron-hover disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Send className="size-4" />
                    {submitting
                      ? 'Submitting…'
                      : activeSubmission?.status === 'rejected'
                        ? 'Resubmit Corrected Result'
                        : activeSubmission?.status === 'pending'
                          ? 'Update Pending Submission'
                          : 'Submit Result for Admin Approval'}
                  </button>
                )}
              </div>
            </form>
          )}
        </section>
      </div>

      {/* My Submitted Results History Table */}
      <section className="bg-white border border-line rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-line bg-surface/60 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-ochre-deep">My Submitted Results</h2>
            <p className="text-xs text-ink-muted">
              Live approval status of every competition result you have submitted.
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-ochre-deep tabular-nums">
            {mySubmissions.length} submission(s)
          </span>
        </div>

        {loadingData ? (
          <div className="p-8 text-center text-xs text-ink-muted">Loading your submissions…</div>
        ) : mySubmissions.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-muted">
            You have not submitted any event results yet. Select an event above and submit the 1st / 2nd / 3rd Place podium for District Admin approval.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-line bg-surface/40 text-ink-muted uppercase tracking-wider text-[11px]">
                  <th className="py-2.5 px-4 font-semibold">Event &amp; Group</th>
                  <th className="py-2.5 px-4 font-semibold">1st Place</th>
                  <th className="py-2.5 px-4 font-semibold">2nd Place</th>
                  <th className="py-2.5 px-4 font-semibold">3rd Place</th>
                  <th className="py-2.5 px-4 font-semibold">Approval Status</th>
                  <th className="py-2.5 px-4 font-semibold">Updated</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {mySubmissions.map((sub) => (
                  <tr key={sub.id} className="hover:bg-surface/40">
                    <td className="py-3 px-4">
                      <p className="font-bold text-ink">{sub.eventName}</p>
                      <p className="text-[11px] text-ink-muted font-mono">
                        Group {sub.groupCode} · {sub.gender}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-ink">{sub.firstPlace.studentName || '—'}</p>
                      <p className="text-[11px] text-ink-muted">
                        {sub.firstPlace.chestNumber ? `#${sub.firstPlace.chestNumber} · ` : ''}
                        {sub.firstPlace.panchayatName || sub.firstPlace.schoolName || '—'}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-ink">{sub.secondPlace.studentName || '—'}</p>
                      <p className="text-[11px] text-ink-muted">
                        {sub.secondPlace.chestNumber ? `#${sub.secondPlace.chestNumber} · ` : ''}
                        {sub.secondPlace.panchayatName || sub.secondPlace.schoolName || '—'}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-ink">{sub.thirdPlace.studentName || '—'}</p>
                      <p className="text-[11px] text-ink-muted">
                        {sub.thirdPlace.chestNumber ? `#${sub.thirdPlace.chestNumber} · ` : ''}
                        {sub.thirdPlace.panchayatName || sub.thirdPlace.schoolName || '—'}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      {sub.status === 'approved' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 font-semibold text-emerald-800">
                          <CheckCircle2 className="size-3" />
                          {sub.publishedToLive ? 'Approved & Live' : 'Approved (Draft)'}
                        </span>
                      ) : sub.status === 'rejected' ? (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 border border-red-200 font-semibold text-red-800">
                            <XCircle className="size-3" />
                            Returned
                          </span>
                          {sub.adminRemarks && (
                            <p className="text-[11px] text-red-700 max-w-[220px]">{sub.adminRemarks}</p>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 font-semibold text-amber-800">
                          <Clock className="size-3" />
                          Pending Admin Approval
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-ink-muted tabular-nums whitespace-nowrap">
                      {formatTimestamp(sub.updatedAt)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSlotKey(sub.slotKey);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="px-2.5 py-1 rounded border border-line bg-white hover:border-saffron hover:text-saffron font-semibold cursor-pointer"
                      >
                        {sub.status === 'approved' ? 'View' : 'Edit'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
