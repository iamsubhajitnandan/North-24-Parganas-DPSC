import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  KeyRound,
  Lock,
  Megaphone,
  Play,
  Plus,
  Radio,
  Save,
  ShieldCheck,
  Trash2,
  Unlock,
  Volume2,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OFFICIAL_32_EVENT_SLOTS, sanitizeDocId } from '../data/defaults';
import { useFirebase } from '../context/FirebaseContext';
import { useToast } from '../context/ToastContext';
import { playCallingDeskChime } from '../lib/audioChime';
import { db, handleFirestoreError } from '../lib/firebase';
import {
  OperationType,
  type CallingDeskAlertRecord,
  type CallStage,
  type EventGender,
  type EventResultRecord,
  type Gender,
  type GroupCode,
  type NowPlayingMatchRecord,
  type PodiumEntry,
  type StudentEntry,
} from '../types/sports';

type DeskTab = 'calling' | 'now_playing' | 'publish';

const SESSION_PIN_KEY = 'n24p2026_desk_pin_unlocked_v1';
const CONFIGURED_DESK_PIN = (import.meta.env.VITE_DESK_PIN ?? '').trim();

const emptyPodium = (): PodiumEntry => ({
  studentName: '',
  schoolName: '',
  panchayatName: '',
  chestNumber: '',
  performance: '',
});

interface DeskControlsManagerProps {
  mode: 'drawer' | 'admin';
  allResults?: EventResultRecord[];
  students?: StudentEntry[];
  onFinishMatchInAdmin?: (match: NowPlayingMatchRecord) => void;
  onCloseDrawer?: () => void;
}

export function DeskControlsManager({
  mode,
  allResults: externalResults,
  students: externalStudents,
  onFinishMatchInAdmin,
  onCloseDrawer,
}: DeskControlsManagerProps) {
  const {
    user,
    hasAdminConsoleAccess,
    portalConfig,
    callingDeskAlerts,
    nowPlayingMatches,
    publishedResults,
    signInAsAdmin,
    signInAsAdminWithGoogle,
    authError,
    clearAuthError,
  } = useFirebase();
  const { showToast } = useToast();

  // PIN gate state (for /result drawer mode)
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinUnlocked, setPinUnlocked] = useState<boolean>(() => {
    if (mode === 'admin') return true;
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(SESSION_PIN_KEY) === 'true';
    } catch {
      return false;
    }
  });

  // Inline official auth inside drawer (only shown when PIN unlocked but user not signed in to Firebase yet)
  const [authUserId, setAuthUserId] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authFeedback, setAuthFeedback] = useState<string | null>(null);

  const [deskTab, setDeskTab] = useState<DeskTab>('calling');
  const [busy, setBusy] = useState(false);

  // Calling Desk form
  const [callSlotKey, setCallSlotKey] = useState<string>('a-shuttle-race__Boys');
  const [callCustomName, setCallCustomName] = useState('');
  const [callGroup, setCallGroup] = useState<GroupCode>('A');
  const [callGender, setCallGender] = useState<EventGender>('Boys');
  const [callCategory, setCallCategory] = useState('Group A · Boys · Track');
  const [callStage, setCallStage] = useState<CallStage>('1st Call');
  const [callReportingArea, setCallReportingArea] = useState('Call Room 1 — Main Track');
  const [callNotes, setCallNotes] = useState('');

  // Quick "Move to Now Playing" inline editor for an alert
  const [movingAlertId, setMovingAlertId] = useState<string | null>(null);
  const [moveRoundOrHeat, setMoveRoundOrHeat] = useState('Final');
  const [moveCourtOrTrack, setMoveCourtOrTrack] = useState('');
  const [moveGender, setMoveGender] = useState<Gender>('Boys');

  // Now Playing form
  const [matchSlotKey, setMatchSlotKey] = useState<string>('a-shuttle-race__Boys');
  const [matchCustomName, setMatchCustomName] = useState('');
  const [matchGroup, setMatchGroup] = useState<GroupCode>('A');
  const [matchGender, setMatchGender] = useState<Gender>('Boys');
  const [matchCategory, setMatchCategory] = useState('Group A · Boys · Track');
  const [matchRoundOrHeat, setMatchRoundOrHeat] = useState('Final');
  const [matchCourtOrTrack, setMatchCourtOrTrack] = useState('Track Zone A');

  // Drawer-mode Results Publishing state (reuses existing `results` collection schema)
  const [drawerResults, setDrawerResults] = useState<EventResultRecord[]>(publishedResults);
  const [drawerStudents, setDrawerStudents] = useState<StudentEntry[]>([]);
  const [publishSlotKey, setPublishSlotKey] = useState<string>('a-shuttle-race__Boys');
  const [linkedMatchId, setLinkedMatchId] = useState<string | null>(null);
  const [linkedMatchTitle, setLinkedMatchTitle] = useState<string>('');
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

  const effectiveResults = externalResults ?? drawerResults;
  const effectiveStudents = externalStudents ?? drawerStudents;

  const eventById = useMemo(() => {
    const map = new Map(portalConfig.events.map((ev) => [ev.id, ev]));
    return map;
  }, [portalConfig.events]);

  // Sync Calling Desk form defaults when official slot changes
  useEffect(() => {
    if (callSlotKey === 'CUSTOM') return;
    const [eventId, gender] = callSlotKey.split('__') as [string, Gender];
    const slot = OFFICIAL_32_EVENT_SLOTS.find((s) => s.eventId === eventId && s.gender === gender);
    if (!slot) return;
    const cfg = eventById.get(slot.eventId);
    setCallGroup(slot.groupCode);
    setCallGender(slot.gender);
    setCallCategory(`Group ${slot.groupCode} · ${slot.gender}${cfg ? ` · ${cfg.category}` : ''}`);
    if (cfg?.groundArea) {
      setCallReportingArea(cfg.groundArea);
    }
  }, [callSlotKey, eventById]);

  // Sync Now Playing form defaults when official slot changes
  useEffect(() => {
    if (matchSlotKey === 'CUSTOM') return;
    const [eventId, gender] = matchSlotKey.split('__') as [string, Gender];
    const slot = OFFICIAL_32_EVENT_SLOTS.find((s) => s.eventId === eventId && s.gender === gender);
    if (!slot) return;
    const cfg = eventById.get(slot.eventId);
    setMatchGroup(slot.groupCode);
    setMatchGender(slot.gender);
    setMatchCategory(`Group ${slot.groupCode} · ${slot.gender}${cfg ? ` · ${cfg.category}` : ''}`);
    if (cfg?.groundArea) {
      setMatchCourtOrTrack(cfg.groundArea);
    }
  }, [matchSlotKey, eventById]);

  // In drawer mode, subscribe to all results & chest-number student lookup once signed in as Admin/DPSC
  useEffect(() => {
    if (mode !== 'drawer' || !hasAdminConsoleAccess) return;
    const unsubResults = onSnapshot(
      collection(db, 'results'),
      (snap) => {
        setDrawerResults(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventResultRecord, 'id'>) })));
      },
      () => {
        // Fallback silently to publishedResults from context
      }
    );
    const unsubStudents = onSnapshot(
      query(collection(db, 'students'), where('status', '==', 'submitted'), limit(400)),
      (snap) => {
        setDrawerStudents(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudentEntry, 'id'>) })));
      },
      () => {
        // Non-fatal
      }
    );
    return () => {
      unsubResults();
      unsubStudents();
    };
  }, [mode, hasAdminConsoleAccess]);

  // Keep drawer resultDraft synced when publishSlotKey or effectiveResults changes
  useEffect(() => {
    if (mode !== 'drawer') return;
    const [eventId, gender] = publishSlotKey.split('__') as [string, Gender];
    const found = effectiveResults.find((r) => r.eventId === eventId && r.gender === gender);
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
  }, [mode, publishSlotKey, effectiveResults]);

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    if (!CONFIGURED_DESK_PIN) {
      setPinError('VITE_DESK_PIN is not configured in environment. Sign in with Official / Admin credentials below.');
      return;
    }
    if (pinInput.trim() === CONFIGURED_DESK_PIN) {
      setPinUnlocked(true);
      setPinInput('');
      try {
        window.sessionStorage.setItem(SESSION_PIN_KEY, 'true');
      } catch {
        // ignore storage error
      }
    } else {
      setPinError('Incorrect Desk PIN. Check your venue VITE_DESK_PIN and try again.');
    }
  };

  const handleLockDesk = () => {
    setPinUnlocked(false);
    try {
      window.sessionStorage.removeItem(SESSION_PIN_KEY);
    } catch {
      // ignore
    }
  };

  const handleDrawerOfficialLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthFeedback(null);
    clearAuthError();
    setAuthBusy(true);
    try {
      const res = await signInAsAdmin(authUserId, authPassword);
      if (res.ok) {
        setAuthPassword('');
        showToast({ title: 'Official Desk Access Active', message: 'Connected to live venue database.' });
      } else {
        setAuthFeedback(res.message || 'Invalid User ID or password.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleDrawerGoogleLogin = async () => {
    setAuthFeedback(null);
    clearAuthError();
    setAuthBusy(true);
    try {
      const res = await signInAsAdminWithGoogle();
      if (res.ok) {
        showToast({ title: 'Official Desk Access Active', message: 'Signed in via Google Admin.' });
      } else if (res.message) {
        setAuthFeedback(res.message);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePostCallingAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    let eventId = 'custom';
    let eventName = callCustomName.trim().slice(0, 100);
    let groupCode = callGroup;
    let gender = callGender;

    if (callSlotKey !== 'CUSTOM') {
      const [slotEvId, slotGen] = callSlotKey.split('__') as [string, Gender];
      const slot = OFFICIAL_32_EVENT_SLOTS.find((s) => s.eventId === slotEvId && s.gender === slotGen);
      if (slot) {
        eventId = slot.eventId;
        eventName = slot.eventName;
        groupCode = slot.groupCode;
        gender = slot.gender;
      }
    }

    if (eventName.length < 2) {
      showToast({ title: 'Event name required', message: 'Select an event or enter an event name.', variant: 'warning' });
      return;
    }
    const reportingArea = callReportingArea.trim().slice(0, 120);
    if (!reportingArea) {
      showToast({ title: 'Reporting area required', message: 'Enter where athletes should report.', variant: 'warning' });
      return;
    }

    const alertId = sanitizeDocId(`call_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
    setBusy(true);
    try {
      await setDoc(doc(db, 'callingDeskAlerts', alertId), {
        eventId,
        eventName,
        categoryLabel: (callCategory.trim() || `Group ${groupCode} · ${gender}`).slice(0, 100),
        groupCode,
        gender,
        callStage,
        reportingArea,
        notes: callNotes.trim().slice(0, 240),
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      setCallNotes('');
      showToast({
        title: `${callStage} Posted`,
        message: `${eventName} (${groupCode} · ${gender}) → ${reportingArea}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `callingDeskAlerts/${alertId}`);
    } finally {
      setBusy(false);
    }
  };

  const handleEscalateCallStage = async (alert: CallingDeskAlertRecord) => {
    if (!user) return;
    const nextStage: CallStage = alert.callStage === '1st Call' ? 'Final Call' : '1st Call';
    setBusy(true);
    try {
      await updateDoc(doc(db, 'callingDeskAlerts', alert.id), {
        callStage: nextStage,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      showToast({ title: `Updated to ${nextStage}`, message: alert.eventName });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `callingDeskAlerts/${alert.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDismissCallingAlert = async (alert: CallingDeskAlertRecord) => {
    if (!user) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'callingDeskAlerts', alert.id), {
        active: false,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      showToast({ title: 'Calling Alert Cleared', message: alert.eventName, variant: 'info' });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `callingDeskAlerts/${alert.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleStartMoveToNowPlaying = (alert: CallingDeskAlertRecord) => {
    setMovingAlertId(alert.id);
    setMoveRoundOrHeat('Final');
    setMoveCourtOrTrack(alert.reportingArea || 'Main Track');
    setMoveGender(alert.gender === 'Girls' ? 'Girls' : 'Boys');
  };

  const handleConfirmMoveToNowPlaying = async (alert: CallingDeskAlertRecord) => {
    if (!user) return;
    const roundOrHeat = moveRoundOrHeat.trim().slice(0, 60) || 'Final';
    const courtOrTrack = moveCourtOrTrack.trim().slice(0, 100) || alert.reportingArea || 'Main Track';
    const resolvedGender: Gender = alert.gender === 'Both' ? moveGender : alert.gender;
    const matchId = sanitizeDocId(`match_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);

    setBusy(true);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'nowPlayingMatches', matchId), {
        eventId: alert.eventId,
        eventName: alert.eventName,
        categoryLabel: alert.categoryLabel,
        groupCode: alert.groupCode,
        gender: resolvedGender,
        roundOrHeat,
        courtOrTrack,
        callingAlertId: alert.id,
        active: true,
        startedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      batch.update(doc(db, 'callingDeskAlerts', alert.id), {
        active: false,
        movedToNowPlayingMatchId: matchId,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      await batch.commit();
      setMovingAlertId(null);
      showToast({
        title: 'Moved to Now Playing',
        message: `${alert.eventName} (${roundOrHeat}) on ${courtOrTrack}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `nowPlayingMatches/${matchId}`);
    } finally {
      setBusy(false);
    }
  };

  const handleAddNowPlayingMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    let eventId = 'custom';
    let eventName = matchCustomName.trim().slice(0, 100);
    let groupCode = matchGroup;
    let gender = matchGender;

    if (matchSlotKey !== 'CUSTOM') {
      const [slotEvId, slotGen] = matchSlotKey.split('__') as [string, Gender];
      const slot = OFFICIAL_32_EVENT_SLOTS.find((s) => s.eventId === slotEvId && s.gender === slotGen);
      if (slot) {
        eventId = slot.eventId;
        eventName = slot.eventName;
        groupCode = slot.groupCode;
        gender = slot.gender;
      }
    }

    if (eventName.length < 2) {
      showToast({ title: 'Event name required', message: 'Select an event or enter a custom title.', variant: 'warning' });
      return;
    }

    const roundOrHeat = matchRoundOrHeat.trim().slice(0, 60) || 'Final';
    const courtOrTrack = matchCourtOrTrack.trim().slice(0, 100) || 'Main Ground';
    const matchId = sanitizeDocId(`match_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);

    setBusy(true);
    try {
      await setDoc(doc(db, 'nowPlayingMatches', matchId), {
        eventId,
        eventName,
        categoryLabel: (matchCategory.trim() || `Group ${groupCode} · ${gender}`).slice(0, 100),
        groupCode,
        gender,
        roundOrHeat,
        courtOrTrack,
        active: true,
        startedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      showToast({
        title: 'Now Playing Started',
        message: `${eventName} · ${roundOrHeat} at ${courtOrTrack}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `nowPlayingMatches/${matchId}`);
    } finally {
      setBusy(false);
    }
  };

  const handleEndNowPlayingMatch = async (match: NowPlayingMatchRecord) => {
    if (!user) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'nowPlayingMatches', match.id), {
        active: false,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      showToast({ title: 'Ended Live Match', message: match.eventName, variant: 'info' });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `nowPlayingMatches/${match.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleFinishAndPublish = (match: NowPlayingMatchRecord) => {
    if (mode === 'admin' && onFinishMatchInAdmin) {
      onFinishMatchInAdmin(match);
      return;
    }
    const matchingSlot = OFFICIAL_32_EVENT_SLOTS.find(
      (s) => s.eventId === match.eventId && s.gender === match.gender
    );
    if (matchingSlot) {
      setPublishSlotKey(`${matchingSlot.eventId}__${matchingSlot.gender}`);
    }
    setLinkedMatchId(match.id);
    setLinkedMatchTitle(`Group ${match.groupCode} ${match.gender} · ${match.eventName} (${match.roundOrHeat})`);
    setDeskTab('publish');
  };

  const handleAutoFillPodiumByChest = (place: 'firstPlace' | 'secondPlace' | 'thirdPlace', chest: string) => {
    setResultDraft((prev) => ({
      ...prev,
      [place]: { ...prev[place], chestNumber: chest },
    }));
    const clean = chest.trim().toUpperCase();
    if (!clean) return;
    const matched = effectiveStudents.find((s) => s.chestNumber.toUpperCase() === clean);
    if (matched) {
      setResultDraft((prev) => ({
        ...prev,
        [place]: {
          ...prev[place],
          chestNumber: matched.chestNumber,
          studentName: matched.fullName,
          schoolName: matched.schoolName,
          panchayatName: matched.circleName || matched.panchayatName,
        },
      }));
    }
  };

  const handleSaveDrawerResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const [eventId, gender] = publishSlotKey.split('__') as [string, Gender];
    const slot = OFFICIAL_32_EVENT_SLOTS.find((s) => s.eventId === eventId && s.gender === gender);
    if (!slot) return;
    const docId = sanitizeDocId(`${slot.eventId}_${slot.gender.toLowerCase()}`);

    const sanitizePodium = (p: PodiumEntry): PodiumEntry => ({
      studentName: (p.studentName || '').trim().slice(0, 120),
      schoolName: (p.schoolName || '').trim().slice(0, 160),
      panchayatName: (p.panchayatName || '').trim().slice(0, 120),
      chestNumber: (p.chestNumber || '').trim().slice(0, 24),
      performance: (p.performance || '').trim().slice(0, 60),
    });

    setBusy(true);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'results', docId), {
        eventId: slot.eventId,
        eventName: slot.eventName,
        groupCode: slot.groupCode,
        gender: slot.gender,
        firstPlace: sanitizePodium(resultDraft.firstPlace),
        secondPlace: sanitizePodium(resultDraft.secondPlace),
        thirdPlace: sanitizePodium(resultDraft.thirdPlace),
        published: resultDraft.published,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      if (linkedMatchId) {
        batch.update(doc(db, 'nowPlayingMatches', linkedMatchId), {
          active: false,
          updatedAt: serverTimestamp(),
          updatedBy: user.uid,
        });
      }
      await batch.commit();
      setLinkedMatchId(null);
      setLinkedMatchTitle('');
      showToast({
        title: resultDraft.published ? 'Result Published Live' : 'Draft Result Saved',
        message: `Group ${slot.groupCode} ${slot.gender} · ${slot.eventName}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `results/${docId}`);
    } finally {
      setBusy(false);
    }
  };

  // Gate 1: PIN check in drawer mode (unless already signed in as Admin/SI or PIN unlocked in session)
  const needsPinGate = mode === 'drawer' && !pinUnlocked && !hasAdminConsoleAccess && Boolean(CONFIGURED_DESK_PIN);

  if (needsPinGate) {
    return (
      <div className="p-6 space-y-5">
        <div className="p-4 rounded-xl bg-surface border border-line space-y-1.5">
          <div className="flex items-center gap-2 text-ochre-deep font-display font-bold text-base">
            <KeyRound className="size-4 text-saffron" />
            <span>Venue Desk PIN Required</span>
          </div>
          <p className="text-xs text-ink-muted leading-relaxed">
            Enter the venue Desk PIN (<span className="font-mono">VITE_DESK_PIN</span>) to open Calling Desk alerts, Now Playing controls, and live Result publishing.
          </p>
        </div>

        <form onSubmit={handlePinSubmit} className="space-y-4">
          <div>
            <label htmlFor="desk-pin-input" className="block text-xs font-semibold text-ink mb-1.5">
              Desk PIN
            </label>
            <input
              id="desk-pin-input"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              required
              placeholder="Enter Desk PIN"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-line bg-white font-mono text-base tracking-widest text-ink focus:outline-none focus:border-saffron"
            />
          </div>

          {pinError && (
            <p role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-900">
              {pinError}
            </p>
          )}

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-saffron text-white text-sm font-bold hover:bg-saffron-hover cursor-pointer"
          >
            <Unlock className="size-4" />
            Unlock Desk Controls
          </button>
        </form>
      </div>
    );
  }

  // Gate 2: Require authenticated Official / Admin session for Firestore writes
  if (!hasAdminConsoleAccess) {
    return (
      <div className="p-6 space-y-5">
        <div className="p-4 rounded-xl bg-saffron-soft border border-saffron/30 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-ochre-deep font-display font-bold text-sm">
              <ShieldCheck className="size-4 text-saffron" />
              <span>{CONFIGURED_DESK_PIN ? 'PIN Verified · Official Sign-In Required' : 'Official Sign-In Required'}</span>
            </div>
            {pinUnlocked && CONFIGURED_DESK_PIN && (
              <button
                type="button"
                onClick={handleLockDesk}
                className="text-[11px] font-semibold text-ochre hover:underline cursor-pointer"
              >
                Lock PIN
              </button>
            )}
          </div>
          <p className="text-xs text-ink-muted leading-relaxed">
            Sign in with your Admin or DPSC Official account to authorize live cloud updates to Calling Desk, Now Playing, and Published Results.
          </p>
        </div>

        <button
          type="button"
          disabled={authBusy}
          onClick={() => void handleDrawerGoogleLogin()}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border-2 border-line hover:border-saffron text-sm font-bold text-ochre-deep cursor-pointer"
        >
          Continue with Google Admin
        </button>

        <div className="relative flex items-center">
          <div className="flex-1 border-t border-line" />
          <span className="px-3 text-[11px] font-bold uppercase tracking-widest text-ink-muted">OR</span>
          <div className="flex-1 border-t border-line" />
        </div>

        <form onSubmit={(e) => void handleDrawerOfficialLogin(e)} className="space-y-3">
          <input
            type="text"
            required
            placeholder="Admin User ID or Email"
            value={authUserId}
            onChange={(e) => setAuthUserId(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-line bg-white text-sm font-mono"
          />
          <input
            type="password"
            required
            placeholder="Password"
            value={authPassword}
            onChange={(e) => setAuthPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-line bg-white text-sm"
          />
          {(authFeedback || authError) && (
            <p role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
              {authFeedback || authError}
            </p>
          )}
          <button
            type="submit"
            disabled={authBusy}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-ochre-deep text-white text-sm font-bold hover:bg-ochre-dark disabled:opacity-50 cursor-pointer"
          >
            <Lock className="size-4" />
            {authBusy ? 'Signing In...' : 'Sign In to Desk Controls'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className={mode === 'drawer' ? 'p-5 space-y-5' : 'space-y-5'}>
      {/* Navigation Tabs inside Desk Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap items-center p-1 bg-surface border border-line rounded-xl gap-1">
          <button
            type="button"
            onClick={() => setDeskTab('calling')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              deskTab === 'calling' ? 'bg-red-700 text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Megaphone className="size-3.5" />
            Calling Desk ({callingDeskAlerts.length})
          </button>
          <button
            type="button"
            onClick={() => setDeskTab('now_playing')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              deskTab === 'now_playing' ? 'bg-emerald-700 text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Radio className="size-3.5" />
            Now Playing ({nowPlayingMatches.length})
          </button>
          {mode === 'drawer' && (
            <button
              type="button"
              onClick={() => setDeskTab('publish')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                deskTab === 'publish' ? 'bg-saffron text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Award className="size-3.5" />
              Publish Result
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void playCallingDeskChime(false)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-white text-[11px] font-semibold text-ochre-deep hover:border-saffron cursor-pointer"
            title="Test venue PA chime"
          >
            <Volume2 className="size-3.5 text-saffron" />
            Test Chime
          </button>
          {mode === 'drawer' && CONFIGURED_DESK_PIN && (
            <button
              type="button"
              onClick={handleLockDesk}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-white text-[11px] font-semibold text-ink-muted hover:text-ink cursor-pointer"
            >
              <Lock className="size-3" />
              Lock
            </button>
          )}
        </div>
      </div>

      {/* PANEL 1: POST CALLING DESK ALERT */}
      {deskTab === 'calling' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={(e) => void handlePostCallingAlert(e)}
            className={`${mode === 'admin' ? 'lg:col-span-6' : 'lg:col-span-12'} bg-white border border-line rounded-xl p-4 sm:p-5 space-y-3.5`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-ochre-deep">Post Calling Desk Alert</h3>
              <span className="text-[11px] text-ink-muted">Chimes live on all connected displays</span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Event Slot</label>
              <select
                value={callSlotKey}
                onChange={(e) => setCallSlotKey(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs sm:text-sm font-semibold text-ochre-deep"
              >
                {OFFICIAL_32_EVENT_SLOTS.map((slot) => (
                  <option key={slot.sl} value={`${slot.eventId}__${slot.gender}`}>
                    S.L. {slot.sl} — Group {slot.groupCode} ({slot.gender}) · {slot.eventName}
                  </option>
                ))}
                <option value="CUSTOM">Custom / Other Event Announcement...</option>
              </select>
            </div>

            {callSlotKey === 'CUSTOM' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="Custom Event Name"
                  value={callCustomName}
                  onChange={(e) => setCallCustomName(e.target.value)}
                  className="sm:col-span-3 px-3 py-2 rounded-lg border border-line text-xs"
                />
                <select
                  value={callGroup}
                  onChange={(e) => setCallGroup(e.target.value as GroupCode)}
                  className="px-3 py-2 rounded-lg border border-line bg-white text-xs"
                >
                  <option value="A">Group A</option>
                  <option value="B">Group B</option>
                  <option value="C">Group C</option>
                </select>
                <select
                  value={callGender}
                  onChange={(e) => setCallGender(e.target.value as EventGender)}
                  className="px-3 py-2 rounded-lg border border-line bg-white text-xs"
                >
                  <option value="Boys">Boys</option>
                  <option value="Girls">Girls</option>
                  <option value="Both">Boys &amp; Girls</option>
                </select>
                <input
                  type="text"
                  placeholder="Category Label"
                  value={callCategory}
                  onChange={(e) => setCallCategory(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-line text-xs"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Call Stage</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['1st Call', 'Final Call'] as CallStage[]).map((stage) => (
                    <button
                      key={stage}
                      type="button"
                      onClick={() => setCallStage(stage)}
                      className={`py-2 px-3 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                        callStage === stage
                          ? stage === 'Final Call'
                            ? 'bg-red-700 border-red-700 text-white'
                            : 'bg-amber-600 border-amber-600 text-white'
                          : 'bg-surface border-line text-ink hover:border-saffron'
                      }`}
                    >
                      {stage}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Reporting Area</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Call Room 1 — Track Gate"
                  value={callReportingArea}
                  onChange={(e) => setCallReportingArea(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs sm:text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Optional Note (Heat / Instruction)</label>
              <input
                type="text"
                placeholder="e.g., Bring chest number pins · Heat 1 & 2"
                value={callNotes}
                onChange={(e) => setCallNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-red-700 text-white text-xs sm:text-sm font-bold hover:bg-red-800 disabled:opacity-50 cursor-pointer"
            >
              <Megaphone className="size-4" />
              Post Calling Desk Alert
            </button>
          </form>

          {/* Active Calling Desk Alerts */}
          <div className={`${mode === 'admin' ? 'lg:col-span-6' : 'lg:col-span-12'} bg-white border border-line rounded-xl p-4 sm:p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-ochre-deep">
                Active Calling Alerts ({callingDeskAlerts.length})
              </h3>
              <span className="text-[11px] font-medium text-ink-muted">Live on /result &amp; TV</span>
            </div>

            {callingDeskAlerts.length === 0 ? (
              <p className="py-6 text-center text-xs text-ink-muted bg-surface rounded-lg border border-line">
                No active calls right now. Post a 1st Call or Final Call to alert athletes.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {callingDeskAlerts.map((alert) => {
                  const isFinal = alert.callStage === 'Final Call';
                  const isMoving = movingAlertId === alert.id;
                  return (
                    <div
                      key={alert.id}
                      className={`p-3.5 rounded-xl border space-y-2.5 ${
                        isFinal ? 'bg-red-50 border-red-200' : 'bg-amber-50/80 border-amber-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-[11px] font-extrabold uppercase tracking-wider ${
                                isFinal ? 'text-red-700' : 'text-amber-800'
                              }`}
                            >
                              {alert.callStage}
                            </span>
                            <span className="text-[11px] text-ink-muted">· {alert.categoryLabel}</span>
                          </div>
                          <p className="font-display text-sm font-bold text-ochre-deep truncate mt-0.5">
                            {alert.eventName}
                          </p>
                          <p className="text-xs text-ink mt-0.5">
                            Report at: <strong>{alert.reportingArea}</strong>
                          </p>
                          {alert.notes && <p className="text-[11px] text-ink-muted mt-0.5">{alert.notes}</p>}
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDismissCallingAlert(alert)}
                          title="Clear alert"
                          className="p-1.5 rounded-lg text-ink-muted hover:text-red-700 hover:bg-white cursor-pointer shrink-0"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>

                      {!isMoving ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleEscalateCallStage(alert)}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-line text-[11px] font-bold text-ochre-deep hover:border-saffron cursor-pointer"
                          >
                            Switch to {isFinal ? '1st Call' : 'Final Call'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleStartMoveToNowPlaying(alert)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-[11px] font-bold hover:bg-emerald-800 cursor-pointer"
                          >
                            <Play className="size-3" />
                            Move to Now Playing
                          </button>
                        </div>
                      ) : (
                        <div className="p-2.5 rounded-lg bg-white border border-emerald-300 space-y-2">
                          <p className="text-[11px] font-bold text-emerald-900">
                            Move to Now Playing — Confirm Court/Track &amp; Heat
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              placeholder="Round / Heat (e.g., Final)"
                              value={moveRoundOrHeat}
                              onChange={(e) => setMoveRoundOrHeat(e.target.value)}
                              className="px-2.5 py-1.5 rounded border border-line text-xs"
                            />
                            <input
                              type="text"
                              placeholder="Court / Track No."
                              value={moveCourtOrTrack}
                              onChange={(e) => setMoveCourtOrTrack(e.target.value)}
                              className="px-2.5 py-1.5 rounded border border-line text-xs"
                            />
                            {alert.gender === 'Both' && (
                              <select
                                value={moveGender}
                                onChange={(e) => setMoveGender(e.target.value as Gender)}
                                className="px-2.5 py-1.5 rounded border border-line text-xs bg-white sm:col-span-2"
                              >
                                <option value="Boys">Boys Division</option>
                                <option value="Girls">Girls Division</option>
                              </select>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleConfirmMoveToNowPlaying(alert)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-700 text-white text-[11px] font-bold hover:bg-emerald-800 cursor-pointer"
                            >
                              <CheckCircle2 className="size-3" />
                              Start Now Playing
                            </button>
                            <button
                              type="button"
                              onClick={() => setMovingAlertId(null)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-line text-[11px] font-semibold text-ink-muted hover:text-ink cursor-pointer"
                            >
                              <X className="size-3" />
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PANEL 2: MANAGE NOW PLAYING */}
      {deskTab === 'now_playing' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={(e) => void handleAddNowPlayingMatch(e)}
            className={`${mode === 'admin' ? 'lg:col-span-6' : 'lg:col-span-12'} bg-white border border-line rounded-xl p-4 sm:p-5 space-y-3.5`}
          >
            <h3 className="font-display text-sm font-bold text-ochre-deep">Start Live Match (Now Playing)</h3>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Event Slot</label>
              <select
                value={matchSlotKey}
                onChange={(e) => setMatchSlotKey(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs sm:text-sm font-semibold text-ochre-deep"
              >
                {OFFICIAL_32_EVENT_SLOTS.map((slot) => (
                  <option key={slot.sl} value={`${slot.eventId}__${slot.gender}`}>
                    S.L. {slot.sl} — Group {slot.groupCode} ({slot.gender}) · {slot.eventName}
                  </option>
                ))}
                <option value="CUSTOM">Custom Event...</option>
              </select>
            </div>

            {matchSlotKey === 'CUSTOM' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="Custom Event Name"
                  value={matchCustomName}
                  onChange={(e) => setMatchCustomName(e.target.value)}
                  className="sm:col-span-3 px-3 py-2 rounded-lg border border-line text-xs"
                />
                <select
                  value={matchGroup}
                  onChange={(e) => setMatchGroup(e.target.value as GroupCode)}
                  className="px-3 py-2 rounded-lg border border-line bg-white text-xs"
                >
                  <option value="A">Group A</option>
                  <option value="B">Group B</option>
                  <option value="C">Group C</option>
                </select>
                <select
                  value={matchGender}
                  onChange={(e) => setMatchGender(e.target.value as Gender)}
                  className="px-3 py-2 rounded-lg border border-line bg-white text-xs"
                >
                  <option value="Boys">Boys</option>
                  <option value="Girls">Girls</option>
                </select>
                <input
                  type="text"
                  placeholder="Category Label"
                  value={matchCategory}
                  onChange={(e) => setMatchCategory(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-line text-xs"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Round / Heat</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Heat 1, Semi-Final, Final"
                  value={matchRoundOrHeat}
                  onChange={(e) => setMatchRoundOrHeat(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Court / Track Number</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Track Lanes 1–6 / Pit A"
                  value={matchCourtOrTrack}
                  onChange={(e) => setMatchCourtOrTrack(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs sm:text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 text-white text-xs sm:text-sm font-bold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="size-4" />
              Add to Now Playing
            </button>
          </form>

          {/* Active Now Playing List */}
          <div className={`${mode === 'admin' ? 'lg:col-span-6' : 'lg:col-span-12'} bg-white border border-line rounded-xl p-4 sm:p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-ochre-deep">
                Currently Now Playing ({nowPlayingMatches.length})
              </h3>
              <span className="text-[11px] font-medium text-emerald-800">Visible on /result &amp; TV</span>
            </div>

            {nowPlayingMatches.length === 0 ? (
              <p className="py-6 text-center text-xs text-ink-muted bg-surface rounded-lg border border-line">
                No matches marked live right now. Move an alert from Calling Desk or add one directly.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {nowPlayingMatches.map((match) => (
                  <div
                    key={match.id}
                    className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/70 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                          {match.roundOrHeat} · {match.categoryLabel}
                        </p>
                        <p className="font-display text-sm font-bold text-ochre-deep truncate mt-0.5">
                          {match.eventName}
                        </p>
                        <p className="text-xs text-ink mt-0.5 font-mono">
                          Court / Track: <strong>{match.courtOrTrack}</strong>
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleEndNowPlayingMatch(match)}
                        title="End match without publishing result"
                        className="p-1.5 rounded-lg text-ink-muted hover:text-red-700 hover:bg-white cursor-pointer shrink-0"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleFinishAndPublish(match)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-saffron text-white text-[11px] font-bold hover:bg-saffron-hover cursor-pointer"
                      >
                        <Award className="size-3.5" />
                        Finish &amp; Publish Result
                        <ArrowRight className="size-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PANEL 3: PUBLISH RESULT (used in /result Drawer mode; Admin Console uses its full form right below) */}
      {mode === 'drawer' && deskTab === 'publish' && (
        <form onSubmit={(e) => void handleSaveDrawerResult(e)} className="bg-white border border-line rounded-xl p-4 sm:p-5 space-y-4">
          {linkedMatchTitle && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2 text-xs text-emerald-950">
              <span>
                <strong>Finishing Live Match:</strong> {linkedMatchTitle} (auto-clears from Now Playing when saved)
              </span>
              <button
                type="button"
                onClick={() => {
                  setLinkedMatchId(null);
                  setLinkedMatchTitle('');
                }}
                className="text-emerald-800 hover:underline font-semibold shrink-0 cursor-pointer"
              >
                Unlink
              </button>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-1">Select Official Event Slot</label>
            <select
              value={publishSlotKey}
              onChange={(e) => setPublishSlotKey(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-line bg-white text-xs sm:text-sm font-semibold text-ochre-deep"
            >
              {OFFICIAL_32_EVENT_SLOTS.map((slot) => (
                <option key={slot.sl} value={`${slot.eventId}__${slot.gender}`}>
                  S.L. {slot.sl} — Group {slot.groupCode} ({slot.gender}) · {slot.eventName}
                </option>
              ))}
            </select>
          </div>

          {(
            [
              { key: 'firstPlace', label: '1st Place (Gold — 5 pts)' },
              { key: 'secondPlace', label: '2nd Place (Silver — 3 pts)' },
              { key: 'thirdPlace', label: '3rd Place (Bronze — 2 pts)' },
            ] as const
          ).map((rank) => {
            const val = resultDraft[rank.key];
            return (
              <div key={rank.key} className="p-3.5 rounded-lg bg-surface border border-line space-y-2.5">
                <p className="text-xs font-bold text-ochre-deep">{rank.label}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Chest No. (auto-fill)"
                    value={val.chestNumber}
                    onChange={(e) => handleAutoFillPodiumByChest(rank.key, e.target.value)}
                    className="px-2.5 py-2 rounded-lg border border-line bg-white text-xs font-mono"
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
                    className="px-2.5 py-2 rounded-lg border border-line bg-white text-xs font-mono"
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
                    className="px-2.5 py-2 rounded-lg border border-line bg-white text-xs sm:col-span-2"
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
                    className="px-2.5 py-2 rounded-lg border border-line bg-white text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Circle / Sub-Division"
                    value={val.panchayatName || ''}
                    onChange={(e) =>
                      setResultDraft((prev) => ({
                        ...prev,
                        [rank.key]: { ...prev[rank.key], panchayatName: e.target.value },
                      }))
                    }
                    className="px-2.5 py-2 rounded-lg border border-line bg-white text-xs"
                  />
                </div>
              </div>
            );
          })}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={resultDraft.published}
                onChange={(e) => setResultDraft((prev) => ({ ...prev, published: e.target.checked }))}
                className="accent-saffron"
              />
              Publish Live to Results &amp; Medal Tally
            </label>

            <div className="flex items-center gap-2">
              {onCloseDrawer && (
                <button
                  type="button"
                  onClick={onCloseDrawer}
                  className="px-3.5 py-2 rounded-lg border border-line text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                >
                  Close
                </button>
              )}
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-saffron text-white text-xs sm:text-sm font-bold hover:bg-saffron-hover disabled:opacity-50 cursor-pointer"
              >
                <Save className="size-4" />
                Save &amp; Publish Result
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
