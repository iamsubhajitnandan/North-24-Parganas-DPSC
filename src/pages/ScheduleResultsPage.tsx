import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Calendar,
  Check,
  Download,
  HardDriveDownload,
  MapPin,
  Medal,
  Minimize2,
  MonitorPlay,
  Pause,
  Play,
  Radio,
  SlidersHorizontal,
  Trophy,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { DeskControlsManager } from '../components/DeskControlsManager';
import { GuestWelcomeSpotlight } from '../components/GuestWelcomeSpotlight';
import { CircleCrest } from '../components/Layout';
import { LiveTickerBar } from '../components/LiveTickerBar';
import { TvStageOverlay } from '../components/TvStageOverlay';
import { useFirebase } from '../context/FirebaseContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { playCallingDeskChime, playGuestWelcomeFanfare, unlockVenueAudio } from '../lib/audioChime';
import { formatSyncTimeLabel } from '../lib/offlineCache';
import { generateFinalResultsTallyPdf } from '../lib/pdfExport';
import type {
  CallStage,
  EventCategory,
  EventResultRecord,
  GroupCode,
  GuestWelcomeConfig,
  LiveTickerNotice,
  TvStageConfig,
  TvStageDisplayMode,
} from '../types/sports';

export type ScheduleTabMode = 'schedule' | 'results' | 'tally';
type TallyScope = 'circle' | 'subdivision' | 'school';

const SOUND_PREF_KEY = 'n24p2026_venue_sound_enabled_v1';

export function ScheduleResultsPage({
  initialTab = 'schedule',
  tvMode = false,
  onToggleTvMode,
}: {
  initialTab?: ScheduleTabMode;
  tvMode?: boolean;
  onToggleTvMode?: (next?: boolean) => void;
}) {
  const {
    portalConfig,
    publishedResults,
    callingDeskAlerts,
    nowPlayingMatches,
    liveNotices,
    liveTickerNotices,
    guestWelcome,
    tvStage,
    lastSyncedAt,
    saveOfflineSnapshotNow,
  } = useFirebase();
  const isOnline = useOnlineStatus();

  const [activeTab, setActiveTab] = useState<ScheduleTabMode>(tvMode ? 'results' : initialTab);
  const [groupFilter, setGroupFilter] = useState<'ALL' | GroupCode>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | EventCategory>('ALL');
  const [genderFilter, setGenderFilter] = useState<'ALL' | 'Boys' | 'Girls'>('ALL');
  const [tallyScope, setTallyScope] = useState<TallyScope>('circle');
  const [offlineSavedFeedback, setOfflineSavedFeedback] = useState(false);

  // Venue Desk Controls drawer
  const [deskDrawerOpen, setDeskDrawerOpen] = useState(false);

  // Guest of Honor Welcome Spotlight state
  const [guestOverlayMode, setGuestOverlayMode] = useState<'spotlight' | 'minimized' | 'dismissed'>('dismissed');
  const [guestBurstKey, setGuestBurstKey] = useState(1);
  const prevGuestTriggerRef = useRef<string>('');

  // Big-Screen Stage / Ceremonial Launch state
  const [stageBurstKey, setStageBurstKey] = useState(1);
  const [stageOverlayDismissedSig, setStageOverlayDismissedSig] = useState<string>('');
  const prevStageTriggerRef = useRef<string>('');

  // Big-Screen Newly Approved Result Spotlight state
  const [spotlightResult, setSpotlightResult] = useState<EventResultRecord | null>(null);
  const seenPublishedResultsRef = useRef<Map<string, string> | null>(null);

  // Venue Chime state
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem(SOUND_PREF_KEY);
      return saved !== 'false';
    } catch {
      return true;
    }
  });
  const [audioBlocked, setAudioBlocked] = useState(false);
  const prevAlertsRef = useRef<Map<string, CallStage> | null>(null);

  // TV Mode clock & smooth auto-scroll refs
  const [clockLabel, setClockLabel] = useState<string>(() =>
    new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );
  const [tvScrollPaused, setTvScrollPaused] = useState(false);
  const [tvScrollOverflow, setTvScrollOverflow] = useState(false);
  const tvResultsScrollRef = useRef<HTMLDivElement | null>(null);
  const tvResultsPassRef = useRef<HTMLDivElement | null>(null);
  const tvHoverPausedRef = useRef(false);

  // Trigger Guest of Honor Spotlight + Fireworks + Optional Fanfare when launched or updated
  useEffect(() => {
    const getSignature = (gw: GuestWelcomeConfig | null): string => {
      if (!gw || !gw.isActive) return '';
      const trig = gw.triggeredAt as { seconds?: number; nanoseconds?: number } | undefined;
      const ts = trig?.seconds ? `${trig.seconds}.${trig.nanoseconds ?? 0}` : '';
      return `${ts}|${gw.guestName}|${gw.welcomeMessage}`;
    };

    const nextSig = getSignature(guestWelcome);
    if (!nextSig) {
      prevGuestTriggerRef.current = '';
      setGuestOverlayMode('dismissed');
      return;
    }

    if (nextSig !== prevGuestTriggerRef.current) {
      prevGuestTriggerRef.current = nextSig;
      setGuestOverlayMode('spotlight');
      setGuestBurstKey((k) => k + 1);
      if (tvMode && soundEnabled) {
        void playGuestWelcomeFanfare().then((status) => {
          setAudioBlocked(status === 'blocked');
        });
      }
    }
  }, [guestWelcome, tvMode, soundEnabled]);

  // Trigger ceremonial fanfare + fresh burst key when Official Logo, Sports Logo, or Website Launch fires
  useEffect(() => {
    const getStageSignature = (stage: TvStageConfig | null): string => {
      if (!stage) return '';
      const trig = stage.triggeredAt as { seconds?: number; nanoseconds?: number } | undefined;
      const ts = trig?.seconds ? `${trig.seconds}.${trig.nanoseconds ?? 0}` : '';
      return `${stage.activeMode}|${ts}`;
    };

    const nextSig = getStageSignature(tvStage);
    if (!nextSig) return;
    if (nextSig !== prevStageTriggerRef.current) {
      prevStageTriggerRef.current = nextSig;
      setStageOverlayDismissedSig('');
      if (
        tvStage &&
        (tvStage.activeMode === 'official_logo_launch' ||
          tvStage.activeMode === 'sports_logo_launch' ||
          tvStage.activeMode === 'website_launch')
      ) {
        setStageBurstKey((k) => k + 1);
        if (tvMode && soundEnabled) {
          void playGuestWelcomeFanfare().then((status) => {
            setAudioBlocked(status === 'blocked');
          });
        }
      }
    }
  }, [tvStage, tvMode, soundEnabled]);

  const effectiveStageMode: TvStageDisplayMode = tvStage?.activeMode ?? 'banner';
  const isGameStarted = Boolean(tvStage?.gameStarted);
  const stageTrigObj = tvStage?.triggeredAt as { seconds?: number; nanoseconds?: number } | undefined;
  const currentStageSig = `${effectiveStageMode}|${stageTrigObj?.seconds ?? ''}.${stageTrigObj?.nanoseconds ?? 0}`;
  const isCeremonialLaunchActive =
    effectiveStageMode === 'official_logo_launch' ||
    effectiveStageMode === 'sports_logo_launch' ||
    effectiveStageMode === 'website_launch';

  const handleMinimizeGuestToTicker = useCallback(() => {
    setGuestOverlayMode('minimized');
  }, []);

  const handleDismissGuestWelcome = useCallback(() => {
    setGuestOverlayMode('dismissed');
  }, []);

  const handleRestoreGuestSpotlight = useCallback(() => {
    setGuestOverlayMode('spotlight');
    setGuestBurstKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (tvMode) {
      setActiveTab('results');
    } else {
      setActiveTab(initialTab);
    }
  }, [initialTab, tvMode]);

  // Live digital venue clock in TV Mode
  useEffect(() => {
    if (!tvMode) return;
    const updateClock = () => {
      setClockLabel(
        new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    };
    updateClock();
    const id = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(id);
  }, [tvMode]);

  // Subtle Web Audio API chime whenever a new Calling Desk alert arrives or escalates to Final Call
  useEffect(() => {
    const nextMap = new Map<string, CallStage>(callingDeskAlerts.map((a) => [a.id, a.callStage]));

    if (prevAlertsRef.current === null) {
      prevAlertsRef.current = nextMap;
      return;
    }

    const prevMap = prevAlertsRef.current;
    let hasNewCall = false;
    let hasFinalEscalation = false;

    for (const alert of callingDeskAlerts) {
      const prevStage = prevMap.get(alert.id);
      if (!prevStage) {
        hasNewCall = true;
        if (alert.callStage === 'Final Call') {
          hasFinalEscalation = true;
        }
      } else if (prevStage !== 'Final Call' && alert.callStage === 'Final Call') {
        hasNewCall = true;
        hasFinalEscalation = true;
      }
    }

    prevAlertsRef.current = nextMap;

    if (hasNewCall && soundEnabled) {
      void playCallingDeskChime(hasFinalEscalation).then((status) => {
        setAudioBlocked(status === 'blocked');
      });
    }
  }, [callingDeskAlerts, soundEnabled]);

  // Trigger Big-Screen Celebration Spotlight whenever an admin approves & publishes a new result
  useEffect(() => {
    const sigOf = (r: EventResultRecord): string => {
      const ts = r.updatedAt as { seconds?: number; nanoseconds?: number } | undefined;
      return `${ts?.seconds ?? 0}_${ts?.nanoseconds ?? 0}|${r.firstPlace?.studentName ?? ''}|${r.secondPlace?.studentName ?? ''}|${r.thirdPlace?.studentName ?? ''}`;
    };

    if (seenPublishedResultsRef.current === null) {
      const init = new Map<string, string>();
      publishedResults.forEach((r) => init.set(r.id, sigOf(r)));
      seenPublishedResultsRef.current = init;
      return;
    }

    let newestChanged: EventResultRecord | null = null;
    publishedResults.forEach((r) => {
      const sig = sigOf(r);
      if (seenPublishedResultsRef.current?.get(r.id) !== sig) {
        seenPublishedResultsRef.current?.set(r.id, sig);
        newestChanged = r;
      }
    });

    if (newestChanged && tvMode) {
      setSpotlightResult(newestChanged);
      if (soundEnabled) {
        void playGuestWelcomeFanfare().then((status) => {
          if (status === 'blocked') setAudioBlocked(true);
        });
      }
    }
  }, [publishedResults, tvMode, soundEnabled]);

  useEffect(() => {
    if (!spotlightResult) return;
    const timer = window.setTimeout(() => setSpotlightResult(null), 14000);
    return () => window.clearTimeout(timer);
  }, [spotlightResult]);

  // Unlock browser AudioContext smoothly on first interaction if previously blocked
  useEffect(() => {
    if (!audioBlocked || !soundEnabled) return;
    const handleUnlock = () => {
      void unlockVenueAudio().then((ok) => {
        if (ok) setAudioBlocked(false);
      });
    };
    window.addEventListener('pointerdown', handleUnlock, { once: true });
    window.addEventListener('keydown', handleUnlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, [audioBlocked, soundEnabled]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    try {
      window.localStorage.setItem(SOUND_PREF_KEY, String(next));
    } catch {
      // ignore storage error
    }
    if (next) {
      void unlockVenueAudio().then((ok) => {
        setAudioBlocked(!ok);
        if (ok) void playCallingDeskChime(false);
      });
    } else {
      setAudioBlocked(false);
    }
  };

  // Detect whether TV results overflow container height to enable seamless looping scroll
  useEffect(() => {
    if (!tvMode) return;
    const checkOverflow = () => {
      const container = tvResultsScrollRef.current;
      const firstPass = tvResultsPassRef.current;
      if (!container || !firstPass) {
        setTvScrollOverflow(false);
        return;
      }
      setTvScrollOverflow(firstPass.scrollHeight > container.clientHeight + 24);
    };
    const timer = window.setTimeout(checkOverflow, 120);
    window.addEventListener('resize', checkOverflow);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', checkOverflow);
    };
  }, [tvMode, publishedResults.length]);

  // Smooth requestAnimationFrame auto-scroll loop in TV Mode (respects prefers-reduced-motion)
  useEffect(() => {
    if (!tvMode || !tvScrollOverflow || tvScrollPaused) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(64, now - lastTs);
      lastTs = now;
      const container = tvResultsScrollRef.current;
      const firstPass = tvResultsPassRef.current;

      if (container && firstPass && !tvHoverPausedRef.current) {
        const passHeight = firstPass.offsetHeight;
        if (passHeight > 0) {
          // Smooth 34px/sec scroll readable from 30+ feet away
          container.scrollTop += (dt / 1000) * 34;
          if (container.scrollTop >= passHeight) {
            container.scrollTop -= passHeight;
          }
        }
      }
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [tvMode, tvScrollOverflow, tvScrollPaused]);

  const handleSaveOfflineCopy = () => {
    saveOfflineSnapshotNow();
    setOfflineSavedFeedback(true);
    window.setTimeout(() => setOfflineSavedFeedback(false), 3000);
  };

  const filteredSchedule = useMemo(() => {
    return portalConfig.events.filter((e) => {
      if (!e.active) return false;
      if (groupFilter !== 'ALL' && e.groupCode !== groupFilter) return false;
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
      return true;
    });
  }, [portalConfig.events, groupFilter, categoryFilter]);

  const filteredResults = useMemo(() => {
    return publishedResults
      .filter((r) => {
        if (groupFilter !== 'ALL' && r.groupCode !== groupFilter) return false;
        if (genderFilter !== 'ALL' && r.gender !== genderFilter) return false;
        return true;
      })
      .sort((a, b) =>
        a.groupCode !== b.groupCode
          ? a.groupCode.localeCompare(b.groupCode)
          : a.gender !== b.gender
          ? a.gender.localeCompare(b.gender)
          : a.eventName.localeCompare(b.eventName)
      );
  }, [publishedResults, groupFilter, genderFilter]);

  const sortedTvResults = useMemo(() => {
    return [...publishedResults].sort((a, b) => {
      const aSec = (a.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
      const bSec = (b.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
      if (aSec !== bSec) return bSec - aSec;
      return a.groupCode !== b.groupCode
        ? a.groupCode.localeCompare(b.groupCode)
        : a.eventName.localeCompare(b.eventName);
    });
  }, [publishedResults]);

  const { circleStandings, subDivisionStandings, schoolStandings } = useMemo(() => {
    const circleMap = new Map<
      string,
      { name: string; subDivision: string; gold: number; silver: number; bronze: number; points: number }
    >();
    const subDivMap = new Map<string, { name: string; gold: number; silver: number; bronze: number; points: number }>();
    const schoolMap = new Map<
      string,
      { name: string; circle: string; gold: number; silver: number; bronze: number; points: number }
    >();
    const circleToSubDiv = new Map<string, string>();

    portalConfig.panchayats.forEach((p) => {
      const sd = p.subDivision || 'Other';
      circleToSubDiv.set(p.name.toLowerCase(), sd);
      circleMap.set(p.name, { name: p.name, subDivision: sd, gold: 0, silver: 0, bronze: 0, points: 0 });
      if (!subDivMap.has(sd)) {
        subDivMap.set(sd, { name: sd, gold: 0, silver: 0, bronze: 0, points: 0 });
      }
    });

    const record = (
      entry: { studentName: string; schoolName: string; panchayatName?: string },
      rank: 1 | 2 | 3
    ) => {
      if (!entry.studentName.trim()) return;
      const pts = rank === 1 ? 5 : rank === 2 ? 3 : 2;

      const circleKey = (entry.panchayatName || '').trim();
      if (circleKey) {
        const sd = circleToSubDiv.get(circleKey.toLowerCase()) || 'North 24 Parganas';
        const c = circleMap.get(circleKey) ?? {
          name: circleKey,
          subDivision: sd,
          gold: 0,
          silver: 0,
          bronze: 0,
          points: 0,
        };
        if (rank === 1) c.gold += 1;
        else if (rank === 2) c.silver += 1;
        else c.bronze += 1;
        c.points += pts;
        circleMap.set(circleKey, c);

        const sdiv = subDivMap.get(sd) ?? { name: sd, gold: 0, silver: 0, bronze: 0, points: 0 };
        if (rank === 1) sdiv.gold += 1;
        else if (rank === 2) sdiv.silver += 1;
        else sdiv.bronze += 1;
        sdiv.points += pts;
        subDivMap.set(sd, sdiv);
      }

      const schKey = entry.schoolName.trim();
      if (schKey) {
        const sch = schoolMap.get(schKey) ?? {
          name: schKey,
          circle: circleKey || 'North 24 Parganas DPSC',
          gold: 0,
          silver: 0,
          bronze: 0,
          points: 0,
        };
        if (rank === 1) sch.gold += 1;
        else if (rank === 2) sch.silver += 1;
        else sch.bronze += 1;
        sch.points += pts;
        schoolMap.set(schKey, sch);
      }
    };

    publishedResults.forEach((r) => {
      record(r.firstPlace, 1);
      record(r.secondPlace, 2);
      record(r.thirdPlace, 3);
    });

    const byScore = <T extends { points: number; gold: number; silver: number; name: string }>(a: T, b: T) =>
      b.points - a.points || b.gold - a.gold || b.silver - a.silver || a.name.localeCompare(b.name);

    return {
      circleStandings: [...circleMap.values()].sort(byScore),
      subDivisionStandings: [...subDivMap.values()].sort(byScore),
      schoolStandings: [...schoolMap.values()].sort(byScore),
    };
  }, [publishedResults, portalConfig.panchayats]);

  const topTvCircles = useMemo(() => circleStandings.filter((c) => c.points > 0).slice(0, 5), [circleStandings]);

  const combinedTickerNotices = useMemo<LiveTickerNotice[]>(() => {
    const mappedAdminNotices: LiveTickerNotice[] = liveNotices
      .filter((n) => n.active && n.text.trim().length > 0)
      .map((n) => ({
        id: `admin_notice_${n.id}`,
        message: n.text.trim(),
        type: n.priority === 'urgent' ? 'urgent' : 'info',
        isActive: true,
        updatedAt: n.updatedAt || n.createdAt,
      }));
    return [...liveTickerNotices, ...mappedAdminNotices];
  }, [liveTickerNotices, liveNotices]);

  const tvFallbackTickerNotices = useMemo<LiveTickerNotice[]>(() => {
    const list: LiveTickerNotice[] = [];
    callingDeskAlerts.forEach((alert) => {
      list.push({
        id: `tv_call_${alert.id}`,
        type: alert.callStage === 'Final Call' ? 'urgent' : 'info',
        message: `${alert.callStage.toUpperCase()}: ${alert.eventName} (${alert.categoryLabel}) — Report at ${alert.reportingArea}`,
        isActive: true,
      });
    });
    nowPlayingMatches.forEach((match) => {
      list.push({
        id: `tv_live_${match.id}`,
        type: 'info',
        message: `NOW PLAYING: ${match.eventName} · ${match.roundOrHeat} (${match.categoryLabel}) at ${match.courtOrTrack}`,
        isActive: true,
      });
    });
    if (portalConfig.announcement.trim()) {
      list.push({
        id: 'tv_portal_announcement',
        type: 'info',
        message: portalConfig.announcement.trim(),
        isActive: true,
      });
    }
    if (list.length === 0) {
      list.push({
        id: 'tv_default_venue_banner',
        type: 'info',
        message: `${portalConfig.circleName} · ${portalConfig.seasonLabel} · Venue: ${portalConfig.venue} · Live Calling Desk & Official Results Board`,
        isActive: true,
      });
    }
    return list;
  }, [callingDeskAlerts, nowPlayingMatches, portalConfig.announcement, portalConfig.circleName, portalConfig.seasonLabel, portalConfig.venue]);

  // ==================== BIG SCREEN / TV MODE (16:9 FULL-SCREEN DARK VENUE SCOREBOARD OR CEREMONIAL STAGE) ====================
  if (tvMode) {
    // Before Game Start or during Official Logo / Sports Logo / Website Launch, hide scoreboard completely
    if (!isGameStarted || effectiveStageMode !== 'match_live') {
      const stageDisplayMode: TvStageDisplayMode =
        effectiveStageMode === 'match_live' ? 'banner' : effectiveStageMode;
      return (
        <>
          <TvStageOverlay
            stage={tvStage}
            portalConfig={portalConfig}
            mode={stageDisplayMode}
            burstKey={stageBurstKey}
            tvMode
            soundEnabled={soundEnabled}
            audioBlocked={audioBlocked}
            onToggleSound={handleToggleSound}
            onExitTvMode={() => onToggleTvMode?.(false)}
          />

          {/* Grand Guest of Honor Welcome Spotlight still works anytime over standby/stage */}
          {guestWelcome?.isActive && guestOverlayMode === 'spotlight' && (
            <GuestWelcomeSpotlight
              guestWelcome={guestWelcome}
              burstKey={guestBurstKey}
              tvMode
              onMinimizeToTicker={handleMinimizeGuestToTicker}
              onDismiss={handleDismissGuestWelcome}
            />
          )}
        </>
      );
    }

    const renderTvResultCards = () =>
      sortedTvResults.map((res) => (
        <div
          key={res.id}
          className="rounded-2xl bg-[#182235] border border-slate-700/80 p-5 xl:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-slate-700/70 pb-3">
            <div>
              <p className="text-sm xl:text-base font-extrabold uppercase tracking-wider text-amber-400">
                Group {res.groupCode} · {res.gender}
              </p>
              <h3 className="font-display text-2xl xl:text-[28px] font-extrabold text-white leading-tight mt-0.5">
                {res.eventName}
              </h3>
            </div>
          </div>

          <div className="space-y-3">
            {[
              {
                label: '1ST · GOLD',
                data: res.firstPlace,
                badgeClass: 'text-amber-300',
                nameClass: 'text-white font-extrabold',
              },
              {
                label: '2ND · SILVER',
                data: res.secondPlace,
                badgeClass: 'text-slate-300',
                nameClass: 'text-slate-100 font-bold',
              },
              {
                label: '3RD · BRONZE',
                data: res.thirdPlace,
                badgeClass: 'text-orange-300',
                nameClass: 'text-slate-200 font-semibold',
              },
            ].map((slot) => (
              <div
                key={slot.label}
                className="flex items-center justify-between gap-4 rounded-xl bg-[#0F172A]/80 border border-slate-800 px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className={`font-mono text-sm xl:text-base font-extrabold tracking-wider ${slot.badgeClass}`}>
                      {slot.label}
                    </span>
                    {slot.data.chestNumber && (
                      <span className="font-mono text-sm xl:text-base font-bold text-cyan-300 tabular-nums">
                        CHEST #{slot.data.chestNumber}
                      </span>
                    )}
                  </div>
                  <p className={`text-xl xl:text-2xl truncate mt-0.5 ${slot.nameClass}`}>
                    {slot.data.studentName || '—'}
                  </p>
                  {(slot.data.schoolName || slot.data.panchayatName) && (
                    <p className="text-sm xl:text-base text-slate-300 truncate">
                      {[slot.data.schoolName, slot.data.panchayatName].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>

                {slot.data.performance && (
                  <span className="font-mono text-xl xl:text-2xl font-extrabold text-emerald-300 tabular-nums shrink-0">
                    {slot.data.performance}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      ));

    return (
      <div className="fixed inset-0 z-50 w-full h-dvh bg-[#070B14] text-slate-50 flex flex-col overflow-hidden">
        {/* Top Broadcast Bar */}
        <header className="bg-[#0F172A] border-b-2 border-[#EA580C]/70 px-5 xl:px-8 py-3 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <CircleCrest className="size-11 xl:size-13 ring-amber-400/70 bg-white" />
            <div className="min-w-0">
              <p className="text-xs xl:text-sm font-extrabold uppercase tracking-[0.14em] text-amber-400 truncate">
                {portalConfig.circleName} · {portalConfig.seasonLabel}
              </p>
              <h1 className="font-display text-xl xl:text-3xl font-extrabold text-white tracking-tight truncate">
                LIVE VENUE SCOREBOARD &amp; CALLING DESK
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 xl:gap-4 shrink-0">
            {!isOnline && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-200 text-xs xl:text-sm font-bold">
                <WifiOff className="size-4" />
                <span>OFFLINE CACHE · {formatSyncTimeLabel(lastSyncedAt)}</span>
              </div>
            )}

            <div className="text-right hidden sm:block">
              <p className="text-[11px] uppercase tracking-widest text-slate-400 font-bold">Venue Time</p>
              <p className="font-mono text-2xl xl:text-3xl font-extrabold text-amber-400 tabular-nums leading-none">
                {clockLabel}
              </p>
            </div>

            <button
              type="button"
              onClick={handleToggleSound}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs xl:text-sm font-bold transition-colors cursor-pointer ${
                !soundEnabled
                  ? 'bg-slate-800 border-slate-700 text-slate-300'
                  : audioBlocked
                  ? 'bg-amber-500 text-slate-950 border-amber-400 hover:bg-amber-400'
                  : 'bg-slate-800 border-slate-600 text-emerald-300 hover:border-emerald-400'
              }`}
              title="Toggle Calling Desk audio chime"
            >
              {soundEnabled ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
              <span className="hidden md:inline">
                {!soundEnabled ? 'Chime Muted' : audioBlocked ? 'Click to Enable Chime' : 'Chime Active'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleTvMode?.(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white text-xs xl:text-sm font-bold transition-colors cursor-pointer"
            >
              <Minimize2 className="size-4" />
              <span>Exit TV Mode</span>
            </button>
          </div>
        </header>

        {/* Main 16:9 Split Board */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-5 p-4 xl:p-6 overflow-y-auto lg:overflow-hidden">
          {/* Left Column: Calling Desk (Top) & Now Playing (Bottom) */}
          <div className="lg:col-span-5 flex flex-col gap-4 xl:gap-5 min-h-0">
            {/* Calling Desk Urgent Alerts */}
            <section className="flex-1 min-h-0 flex flex-col rounded-2xl bg-[#111827] border-2 border-red-500/50 overflow-hidden">
              <div className="bg-red-950/75 border-b border-red-500/35 px-5 py-3 flex items-center justify-between gap-2 shrink-0">
                <h2 className="font-display text-lg xl:text-xl font-extrabold uppercase tracking-wider text-red-200">
                  Calling Desk · Urgent Reporting
                </h2>
                <span className="font-mono text-base xl:text-lg font-extrabold text-amber-300 tabular-nums">
                  {callingDeskAlerts.length} ACTIVE
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5">
                {callingDeskAlerts.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-4 text-slate-400">
                    <p className="text-lg xl:text-xl font-semibold">No Active Calls</p>
                    <p className="text-sm xl:text-base mt-1">
                      Athletes will be alerted here with an audio chime as events are called.
                    </p>
                  </div>
                ) : (
                  callingDeskAlerts.map((alert) => {
                    const isFinal = alert.callStage === 'Final Call';
                    return (
                      <div
                        key={alert.id}
                        className={`rounded-xl border-2 p-4 xl:p-5 space-y-1.5 ${
                          isFinal
                            ? 'bg-red-950/55 border-red-400/70'
                            : 'bg-amber-950/45 border-amber-400/60'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`text-base xl:text-xl font-extrabold uppercase tracking-widest ${
                              isFinal ? 'text-red-300' : 'text-amber-300'
                            }`}
                          >
                            {alert.callStage}
                          </span>
                          <span className="text-sm xl:text-base font-bold text-slate-200">
                            {alert.categoryLabel}
                          </span>
                        </div>
                        <h3 className="font-display text-2xl xl:text-3xl font-extrabold text-white leading-tight">
                          {alert.eventName}
                        </h3>
                        <p className="text-lg xl:text-2xl font-bold text-amber-200 flex items-center gap-2 pt-1">
                          <MapPin className="size-5 xl:size-6 shrink-0 text-amber-400" />
                          <span>{alert.reportingArea}</span>
                        </p>
                        {alert.notes && (
                          <p className="text-sm xl:text-base text-slate-300 pt-0.5">{alert.notes}</p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* Now Playing Live Matches */}
            <section className="flex-1 min-h-0 flex flex-col rounded-2xl bg-[#111827] border-2 border-emerald-500/45 overflow-hidden">
              <div className="bg-emerald-950/65 border-b border-emerald-500/35 px-5 py-3 flex items-center justify-between gap-2 shrink-0">
                <h2 className="font-display text-lg xl:text-xl font-extrabold uppercase tracking-wider text-emerald-200">
                  Now Playing · Active Track &amp; Field
                </h2>
                <span className="font-mono text-base xl:text-lg font-extrabold text-emerald-300 tabular-nums">
                  {nowPlayingMatches.length} LIVE
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5">
                {nowPlayingMatches.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-4 text-slate-400">
                    <p className="text-lg xl:text-xl font-semibold">No Active Matches Marked Live</p>
                    <p className="text-sm xl:text-base mt-1">
                      Live heats, track lanes, and field rounds appear here immediately.
                    </p>
                  </div>
                ) : (
                  nowPlayingMatches.map((match) => (
                    <div
                      key={match.id}
                      className="rounded-xl border border-emerald-500/45 bg-emerald-950/35 p-4 xl:p-5 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-base xl:text-lg font-extrabold uppercase tracking-wider text-emerald-300">
                          {match.roundOrHeat}
                        </span>
                        <span className="text-sm xl:text-base font-bold text-slate-200">
                          {match.categoryLabel}
                        </span>
                      </div>
                      <h3 className="font-display text-2xl xl:text-3xl font-extrabold text-white leading-tight">
                        {match.eventName}
                      </h3>
                      <p className="font-mono text-lg xl:text-2xl font-bold text-cyan-300 pt-1">
                        {match.courtOrTrack}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>

          {/* Right Column: Auto-Scrolling Official Published Results */}
          <section className="lg:col-span-7 flex flex-col min-h-0 rounded-2xl bg-[#111827] border border-slate-700/80 overflow-hidden">
            <div className="bg-[#162033] border-b border-slate-700/80 px-5 py-3 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <Trophy className="size-6 text-amber-400 shrink-0" />
                <h2 className="font-display text-lg xl:text-xl font-extrabold uppercase tracking-wider text-amber-300 truncate">
                  Official Published Results
                </h2>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="font-mono text-sm xl:text-base font-bold text-slate-300 tabular-nums">
                  {sortedTvResults.length} DECLARED
                </span>
                {tvScrollOverflow && (
                  <button
                    type="button"
                    onClick={() => setTvScrollPaused((p) => !p)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-600 text-xs xl:text-sm font-bold text-slate-200 hover:border-amber-400 cursor-pointer"
                  >
                    {tvScrollPaused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
                    <span>{tvScrollPaused ? 'Resume Scroll' : 'Pause Scroll'}</span>
                  </button>
                )}
              </div>
            </div>

            {sortedTvResults.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400">
                <Award className="size-16 text-amber-400/40 mb-3" />
                <p className="font-display text-2xl xl:text-3xl font-bold text-slate-200">
                  Awaiting First Official Result
                </p>
                <p className="text-base xl:text-lg mt-2 max-w-lg">
                  Published 1st, 2nd, and 3rd place podium results will appear here automatically as events conclude.
                </p>
              </div>
            ) : (
              <div
                ref={tvResultsScrollRef}
                onMouseEnter={() => {
                  tvHoverPausedRef.current = true;
                }}
                onMouseLeave={() => {
                  tvHoverPausedRef.current = false;
                }}
                className="flex-1 min-h-0 overflow-y-auto p-4 xl:p-5 space-y-4"
              >
                <div ref={tvResultsPassRef} className="space-y-4">
                  {renderTvResultCards()}
                </div>
                {tvScrollOverflow && (
                  <div className="space-y-4 pt-2" aria-hidden="true">
                    {renderTvResultCards()}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Top Circles Medal Standings Strip */}
        {topTvCircles.length > 0 && (
          <div className="bg-[#0F172A] border-t border-slate-800 px-5 xl:px-8 py-2 flex items-center justify-between gap-6 shrink-0 text-sm xl:text-base">
            <div className="flex items-center gap-5 overflow-x-auto whitespace-nowrap">
              <span className="font-extrabold uppercase tracking-wider text-amber-400 shrink-0">
                Top Circles:
              </span>
              {topTvCircles.map((row, idx) => (
                <span key={row.name} className="font-mono font-bold text-slate-100 tabular-nums shrink-0">
                  <span className="text-amber-300">#{idx + 1}</span> {row.name}{' '}
                  <span className="text-emerald-300">({row.points} pts)</span>
                </span>
              ))}
            </div>

            <span className="hidden lg:inline font-mono text-xs text-slate-400 shrink-0">
              {portalConfig.venue}
            </span>
          </div>
        )}

        {/* Continuous Bottom Scrolling Ticker (live_notices + Admin liveNotices + minimized guest + live venue fallback) */}
        <LiveTickerBar
          tvMode
          notices={combinedTickerNotices}
          fallbackNotices={tvFallbackTickerNotices}
          minimizedGuest={guestWelcome?.isActive && guestOverlayMode === 'minimized' ? guestWelcome : null}
          onRestoreGuest={handleRestoreGuestSpotlight}
        />

        {/* Newly Approved Official Result Spotlight Overlay */}
        {spotlightResult && (
          <div className="fixed inset-0 z-40 flex items-center justify-center p-6 bg-slate-950/75 backdrop-blur-sm">
            <div className="w-full max-w-4xl rounded-3xl border-4 border-amber-400 bg-gradient-to-b from-[#162033] via-[#0F172A] to-[#0B1120] p-8 xl:p-10 shadow-[0_0_80px_rgba(245,158,11,0.35)] text-white space-y-6 relative">
              <button
                type="button"
                onClick={() => setSpotlightResult(null)}
                className="absolute top-5 right-5 p-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 cursor-pointer"
                aria-label="Dismiss result spotlight"
              >
                <X className="size-5" />
              </button>

              <div className="text-center space-y-2">
                <p className="inline-flex items-center gap-2 text-sm xl:text-base font-extrabold uppercase tracking-[0.2em] text-amber-300">
                  <Trophy className="size-5 text-amber-400" />
                  <span>Official Result Declared · Approved Live</span>
                </p>
                <h2 className="font-display text-3xl xl:text-5xl font-extrabold text-white leading-tight">
                  Group {spotlightResult.groupCode} ({spotlightResult.gender}) — {spotlightResult.eventName}
                </h2>
                <p className="inline-flex items-center gap-2 text-xs xl:text-sm font-bold text-emerald-300 bg-emerald-950/70 border border-emerald-500/40 px-4 py-1.5 rounded-full">
                  <Award className="size-4" />
                  <span>Digital Certificates Issued · Verify via QR or Chest No.</span>
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    place: '1ST · GOLD',
                    data: spotlightResult.firstPlace,
                    cardClass: 'border-amber-400/70 bg-amber-500/15',
                    labelClass: 'text-amber-300',
                  },
                  {
                    place: '2ND · SILVER',
                    data: spotlightResult.secondPlace,
                    cardClass: 'border-slate-400/60 bg-slate-500/15',
                    labelClass: 'text-slate-200',
                  },
                  {
                    place: '3RD · BRONZE',
                    data: spotlightResult.thirdPlace,
                    cardClass: 'border-orange-400/60 bg-orange-500/15',
                    labelClass: 'text-orange-300',
                  },
                ].map((slot) => (
                  <div
                    key={slot.place}
                    className={`rounded-2xl border-2 p-5 text-center space-y-1.5 ${slot.cardClass}`}
                  >
                    <p className={`font-mono text-sm font-extrabold tracking-widest ${slot.labelClass}`}>
                      {slot.place}
                    </p>
                    <p className="font-display text-2xl xl:text-3xl font-extrabold text-white leading-tight">
                      {slot.data.studentName || '—'}
                    </p>
                    {slot.data.schoolName && (
                      <p className="text-sm text-slate-200 font-semibold">{slot.data.schoolName}</p>
                    )}
                    {slot.data.panchayatName && (
                      <p className="text-xs text-slate-300 uppercase tracking-wide">
                        {slot.data.panchayatName}
                      </p>
                    )}
                    <div className="flex items-center justify-center gap-3 pt-1 font-mono text-xs xl:text-sm">
                      {slot.data.chestNumber && (
                        <span className="font-bold text-cyan-300">#{slot.data.chestNumber}</span>
                      )}
                      {slot.data.performance && (
                        <span className="font-bold text-emerald-300">{slot.data.performance}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Grand Guest of Honor Welcome Spotlight + Fireworks */}
        {guestWelcome?.isActive && guestOverlayMode === 'spotlight' && (
          <GuestWelcomeSpotlight
            guestWelcome={guestWelcome}
            burstKey={guestBurstKey}
            tvMode
            onMinimizeToTicker={handleMinimizeGuestToTicker}
            onDismiss={handleDismissGuestWelcome}
          />
        )}
      </div>
    );
  }

  const hasStandardBottomTicker =
    isGameStarted &&
    (combinedTickerNotices.length > 0 || Boolean(guestWelcome?.isActive && guestOverlayMode === 'minimized'));

  // ==================== STANDARD MODE (/result, /results, /schedule, #tally) ====================
  // Before Game Start, hide Calling Desk / Now Playing / Schedule / Results / Tally menus and show clean stage view
  if (!isGameStarted) {
    const preMatchMode: TvStageDisplayMode =
      effectiveStageMode === 'match_live' ? 'banner' : effectiveStageMode;
    return (
      <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-8 pb-12 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-line">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-saffron">
              {portalConfig.circleName} · {portalConfig.seasonLabel}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep tracking-tight">
              Big Screen &amp; Inauguration Stage
            </h1>
            <p className="text-sm text-ink-muted">
              Official logo launch, sports logo launch, website launch, and standby display prior to match start.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onToggleTvMode?.(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MonitorPlay className="size-4 text-amber-400" />
              Big Screen / TV Mode
            </button>
            <button
              type="button"
              onClick={() => setDeskDrawerOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-ochre-deep/30 bg-saffron-soft text-ochre-deep text-sm font-bold hover:border-saffron hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="size-4 text-saffron" />
              Desk Controls
            </button>
          </div>
        </div>

        <TvStageOverlay
          stage={tvStage}
          portalConfig={portalConfig}
          mode={preMatchMode}
          burstKey={stageBurstKey}
          tvMode={false}
        />

        {/* Desk Controls Drawer */}
        {deskDrawerOpen && (
          <div className="fixed inset-0 z-50 flex justify-end bg-ochre-deep/50 backdrop-blur-xs no-print">
            <div className="w-full max-w-2xl bg-canvas h-dvh overflow-y-auto shadow-2xl border-l border-line flex flex-col">
              <div className="sticky top-0 z-10 bg-white border-b border-line px-5 py-4 flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-saffron">
                    Venue Operations
                  </p>
                  <h2 className="font-display text-lg font-bold text-ochre-deep">
                    Stage, Launch &amp; Desk Controls
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setDeskDrawerOpen(false)}
                  aria-label="Close desk controls"
                  className="p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface cursor-pointer"
                >
                  <X className="size-5" />
                </button>
              </div>
              <DeskControlsManager mode="drawer" onCloseDrawer={() => setDeskDrawerOpen(false)} />
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`mx-auto max-w-6xl px-4 sm:px-6 pt-10 space-y-8 ${hasStandardBottomTicker ? 'pb-20' : 'pb-10'}`}>
      {/* Live ceremonial launch overlay triggered mid-event */}
      {isCeremonialLaunchActive && stageOverlayDismissedSig !== currentStageSig && (
        <TvStageOverlay
          stage={tvStage}
          portalConfig={portalConfig}
          mode={effectiveStageMode}
          burstKey={stageBurstKey}
          tvMode
          soundEnabled={soundEnabled}
          audioBlocked={audioBlocked}
          onToggleSound={handleToggleSound}
          onCloseOverlay={() => setStageOverlayDismissedSig(currentStageSig)}
        />
      )}

      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-line">
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-saffron">
            {portalConfig.circleName} · {portalConfig.seasonLabel}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-ochre-deep tracking-tight">
            {activeTab === 'results'
              ? 'Live Sports Center & Official Results'
              : 'District Schedule, Results & Medal Tally'}
          </h1>
          <p className="text-sm text-ink-muted">
            কলিং ডেস্ক, চলমান ইভেন্ট, প্রতিযোগিতার সময়সূচি এবং মহকুমা, চক্র ও বিদ্যালয়ভিত্তিক ফলাফল ও পয়েন্ট তালিকা
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveTab('results');
              onToggleTvMode?.(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MonitorPlay className="size-4 text-amber-400" />
            Big Screen / TV Mode
          </button>

          <a
            href="/#verify-certificate"
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-line bg-white text-ochre-deep text-sm font-semibold hover:border-saffron hover:text-saffron transition-colors whitespace-nowrap shrink-0"
          >
            <Award className="size-4 text-saffron" />
            Certificates
          </a>

          <button
            type="button"
            onClick={() => setDeskDrawerOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-ochre-deep/30 bg-saffron-soft text-ochre-deep text-sm font-bold hover:border-saffron hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="size-4 text-saffron" />
            Desk Controls
          </button>

          <button
            type="button"
            onClick={handleToggleSound}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              !soundEnabled
                ? 'border-line bg-white text-ink-muted hover:text-ink'
                : audioBlocked
                ? 'border-amber-400 bg-amber-50 text-amber-950'
                : 'border-emerald-300 bg-emerald-50 text-emerald-900'
            }`}
            title="Toggle Calling Desk alert chime"
          >
            {soundEnabled ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
            {!soundEnabled ? 'Muted' : audioBlocked ? 'Enable Chime' : 'Chime On'}
          </button>

          <button
            type="button"
            onClick={handleSaveOfflineCopy}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-line bg-white text-ochre-deep text-sm font-semibold hover:border-saffron hover:text-saffron transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Save the latest event schedule, live calls, and published results on this device for offline viewing"
          >
            {offlineSavedFeedback ? (
              <>
                <Check className="size-4 text-emerald-700" />
                Saved Offline
              </>
            ) : (
              <>
                <HardDriveDownload className="size-4 text-saffron" />
                Save Offline
              </>
            )}
          </button>

          {publishedResults.length > 0 && (
            <button
              type="button"
              onClick={() => void generateFinalResultsTallyPdf(publishedResults, portalConfig)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-saffron text-white text-sm font-bold hover:bg-saffron-hover shadow-[0_4px_14px_rgba(234,88,12,0.25)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="size-4" />
              Results PDF
            </button>
          )}
        </div>
      </div>

      {!isOnline && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <div className="flex items-center gap-2.5">
            <WifiOff className="size-4 text-saffron shrink-0" />
            <span>
              <strong>Offline Mode Active:</strong> Showing cached Calling Desk alerts, Now Playing matches, schedule, and published results stored on this device. Real-time sync will resume automatically once venue Wi-Fi reconnects.
            </span>
          </div>
          <span className="font-mono text-[11px] font-semibold text-ochre-deep whitespace-nowrap shrink-0">
            Last synced: {formatSyncTimeLabel(lastSyncedAt)}
          </span>
        </div>
      )}

      {/* Main Segmented Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap sm:inline-flex items-center p-1 bg-surface border border-line rounded-lg w-full sm:w-auto gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('schedule')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'schedule' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Calendar className="size-4 shrink-0" />
            Schedule ({filteredSchedule.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('results')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'results' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Medal className="size-4 shrink-0" />
            Live Results ({publishedResults.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('tally')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'tally' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Trophy className="size-4 shrink-0" />
            Medal Tally
          </button>
        </div>

        {activeTab !== 'tally' && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value as 'ALL' | GroupCode)}
              className="px-3 py-2 text-sm bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-saffron"
            >
              <option value="ALL">All Age Groups</option>
              <option value="A">Group A</option>
              <option value="B">Group B</option>
              <option value="C">Group C</option>
            </select>

            {activeTab === 'schedule' ? (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | EventCategory)}
                className="px-3 py-2 text-sm bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-saffron"
              >
                <option value="ALL">All Disciplines</option>
                <option value="Track">Track</option>
                <option value="Field">Field</option>
                <option value="Gymnastics & Yoga">Gymnastics &amp; Yoga</option>
              </select>
            ) : (
              <select
                value={genderFilter}
                onChange={(e) => setGenderFilter(e.target.value as 'ALL' | 'Boys' | 'Girls')}
                className="px-3 py-2 text-sm bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-saffron"
              >
                <option value="ALL">Boys &amp; Girls</option>
                <option value="Boys">Boys Only</option>
                <option value="Girls">Girls Only</option>
              </select>
            )}
          </div>
        )}
      </div>

      {/* Tab 1: Schedule */}
      {activeTab === 'schedule' && (
        <div className="bg-white border border-line rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                  <th className="py-3.5 px-4">Time</th>
                  <th className="py-3.5 px-4">Event Name</th>
                  <th className="py-3.5 px-4">Group &amp; Category</th>
                  <th className="py-3.5 px-4">Discipline</th>
                  <th className="py-3.5 px-4">Ground Zone</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {filteredSchedule.map((ev) => (
                  <tr key={ev.id} className="hover:bg-saffron-soft/40 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-saffron tabular-nums whitespace-nowrap">
                      {ev.scheduleTime}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-ink">{ev.name}</span>
                      <span className="text-xs text-ink-muted ml-2">{ev.nameBn}</span>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-ink">
                      Group {ev.groupCode} · {ev.gender === 'Both' ? 'Boys & Girls' : ev.gender}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-ink-muted">{ev.category}</td>
                    <td className="py-3.5 px-4 text-xs text-ink-muted">{ev.groundArea}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Live Sports Center (Calling Desk + Now Playing + Existing Published Results) */}
      {activeTab === 'results' && (
        <div className="space-y-8">
          {/* Top Real-Time Venue Sections: Calling Desk & Now Playing */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Calling Desk (Urgent Alerts) */}
            <section className="lg:col-span-6 bg-white border border-red-200 rounded-2xl overflow-hidden shadow-xs">
              <div className="bg-red-50/90 border-b border-red-200 px-5 py-3.5 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-red-700">
                    Calling Desk · Urgent Alerts
                  </p>
                  <h2 className="font-display text-lg font-bold text-ochre-deep">
                    Athlete Reporting Calls
                  </h2>
                </div>
                <span className="font-mono text-xs font-extrabold text-red-800 tabular-nums">
                  {callingDeskAlerts.length} ACTIVE
                </span>
              </div>

              <div className="p-4 sm:p-5 space-y-3">
                {callingDeskAlerts.length === 0 ? (
                  <p className="py-6 text-center text-sm text-ink-muted bg-surface rounded-xl border border-line">
                    No active reporting calls right now. New calls chime automatically when posted.
                  </p>
                ) : (
                  callingDeskAlerts.map((alert) => {
                    const isFinal = alert.callStage === 'Final Call';
                    return (
                      <div
                        key={alert.id}
                        className={`rounded-xl border p-4 space-y-1.5 ${
                          isFinal ? 'bg-red-50 border-red-300' : 'bg-amber-50/85 border-amber-300'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`text-xs font-extrabold uppercase tracking-wider ${
                              isFinal ? 'text-red-700' : 'text-amber-800'
                            }`}
                          >
                            {alert.callStage}
                          </span>
                          <span className="text-xs font-semibold text-ink-muted">{alert.categoryLabel}</span>
                        </div>
                        <h3 className="font-display text-lg font-extrabold text-ochre-deep">{alert.eventName}</h3>
                        <p className="text-sm font-semibold text-ink flex items-center gap-1.5">
                          <MapPin className="size-4 text-saffron shrink-0" />
                          <span>Reporting Area: {alert.reportingArea}</span>
                        </p>
                        {alert.notes && <p className="text-xs text-ink-muted">{alert.notes}</p>}
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* Now Playing (Live Matches) */}
            <section className="lg:col-span-6 bg-white border border-emerald-200 rounded-2xl overflow-hidden shadow-xs">
              <div className="bg-emerald-50/90 border-b border-emerald-200 px-5 py-3.5 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                    Now Playing · Live Events
                  </p>
                  <h2 className="font-display text-lg font-bold text-ochre-deep">
                    Active Track &amp; Field
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-extrabold text-emerald-900 tabular-nums">
                  <Radio className="size-3.5 text-emerald-700" />
                  {nowPlayingMatches.length} LIVE
                </span>
              </div>

              <div className="p-4 sm:p-5 space-y-3">
                {nowPlayingMatches.length === 0 ? (
                  <p className="py-6 text-center text-sm text-ink-muted bg-surface rounded-xl border border-line">
                    No matches currently in progress. Active track heats and field rounds appear here live.
                  </p>
                ) : (
                  nowPlayingMatches.map((match) => (
                    <div
                      key={match.id}
                      className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                          {match.roundOrHeat}
                        </span>
                        <span className="text-xs font-semibold text-ink-muted">{match.categoryLabel}</span>
                      </div>
                      <h3 className="font-display text-lg font-extrabold text-ochre-deep">{match.eventName}</h3>
                      <p className="font-mono text-xs sm:text-sm font-bold text-emerald-950">
                        Court / Track: {match.courtOrTrack}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>

          {/* Existing Published Results Grid */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold text-ochre-deep">
                Published Event Results ({filteredResults.length})
              </h2>
              <p className="text-xs text-ink-muted font-mono">
                Real-time synced · Last updated: {formatSyncTimeLabel(lastSyncedAt)}
              </p>
            </div>

            {filteredResults.length === 0 ? (
              <div className="bg-white border border-line rounded-xl p-12 text-center space-y-2">
                <Award className="size-10 text-ochre/50 mx-auto" />
                <h3 className="font-display text-lg font-bold text-ochre-deep">No Published Results Yet</h3>
                <p className="text-sm text-ink-muted max-w-md mx-auto">
                  Official 1st, 2nd, and 3rd place winners will appear here live as soon as the District Sports Committee publishes event outcomes.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredResults.map((res) => (
                  <div key={res.id} className="bg-white border border-line rounded-xl p-6 space-y-4">
                    <div className="flex items-center justify-between border-b border-line pb-3">
                      <div>
                        <p className="text-xs font-semibold text-saffron">
                          Group {res.groupCode} · {res.gender}
                        </p>
                        <h3 className="font-display text-lg font-bold text-ochre-deep">{res.eventName}</h3>
                      </div>
                    </div>
                    <div className="space-y-2.5 text-sm">
                      {[
                        { rank: '1st (Gold · 5 pts)', data: res.firstPlace, accent: 'text-ochre-deep font-bold' },
                        { rank: '2nd (Silver · 3 pts)', data: res.secondPlace, accent: 'text-ink font-semibold' },
                        { rank: '3rd (Bronze · 2 pts)', data: res.thirdPlace, accent: 'text-ink-muted font-medium' },
                      ].map((slot) => (
                        <div key={slot.rank} className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-xs text-ink-muted">{slot.rank}</p>
                            <p className={slot.accent}>
                              {slot.data.studentName || '—'}
                              {slot.data.chestNumber ? ` · #${slot.data.chestNumber}` : ''}
                            </p>
                            {(slot.data.schoolName || slot.data.panchayatName) && (
                              <p className="text-xs text-ink-muted">
                                {[slot.data.schoolName, slot.data.panchayatName].filter(Boolean).join(' · ')}
                              </p>
                            )}
                          </div>
                          {slot.data.performance && (
                            <span className="font-mono text-xs text-saffron font-semibold tabular-nums whitespace-nowrap">
                              {slot.data.performance}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Tab 3: Championship Medal Tally */}
      {activeTab === 'tally' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-ochre-deep">
                District Championship Trophy Standings
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Scoring: 1st Place = 5 pts · 2nd Place = 3 pts · 3rd Place = 2 pts
              </p>
            </div>

            <div className="inline-flex flex-wrap items-center p-1 bg-surface border border-line rounded-lg">
              <button
                type="button"
                onClick={() => setTallyScope('circle')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tallyScope === 'circle' ? 'bg-saffron text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                Circle-Wise Standings
              </button>
              <button
                type="button"
                onClick={() => setTallyScope('subdivision')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tallyScope === 'subdivision' ? 'bg-saffron text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                Sub-Division Standings
              </button>
              <button
                type="button"
                onClick={() => setTallyScope('school')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tallyScope === 'school' ? 'bg-saffron text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                School Standings
              </button>
            </div>
          </div>

          <div className="bg-white border border-line rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              {tallyScope === 'circle' ? (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                      <th className="py-3.5 px-4">Rank</th>
                      <th className="py-3.5 px-4">Participating Circle</th>
                      <th className="py-3.5 px-4">Sub-Division</th>
                      <th className="py-3.5 px-4 text-right">Gold (1st · 5)</th>
                      <th className="py-3.5 px-4 text-right">Silver (2nd · 3)</th>
                      <th className="py-3.5 px-4 text-right">Bronze (3rd · 2)</th>
                      <th className="py-3.5 px-4 text-right">Total Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-sm">
                    {circleStandings.map((row, idx) => (
                      <tr key={row.name} className={idx === 0 && row.points > 0 ? 'bg-amber-50/50' : 'hover:bg-saffron-soft/40'}>
                        <td className="py-3.5 px-4 font-mono text-xs font-bold text-ochre-deep tabular-nums">
                          #{idx + 1}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-ink">{row.name}</td>
                        <td className="py-3.5 px-4 text-xs text-ink-muted">{row.subDivision}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.gold}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.silver}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.bronze}</td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-saffron tabular-nums">
                          {row.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : tallyScope === 'subdivision' ? (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                      <th className="py-3.5 px-4">Rank</th>
                      <th className="py-3.5 px-4">Sub-Division</th>
                      <th className="py-3.5 px-4 text-right">Gold (1st · 5)</th>
                      <th className="py-3.5 px-4 text-right">Silver (2nd · 3)</th>
                      <th className="py-3.5 px-4 text-right">Bronze (3rd · 2)</th>
                      <th className="py-3.5 px-4 text-right">Total Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-sm">
                    {subDivisionStandings.map((row, idx) => (
                      <tr key={row.name} className={idx === 0 && row.points > 0 ? 'bg-amber-50/50' : 'hover:bg-saffron-soft/40'}>
                        <td className="py-3.5 px-4 font-mono text-xs font-bold text-ochre-deep tabular-nums">
                          #{idx + 1}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-ink">{row.name}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.gold}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.silver}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.bronze}</td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-saffron tabular-nums">
                          {row.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : schoolStandings.length === 0 ? (
                <div className="p-10 text-center text-sm text-ink-muted">
                  School points will compute automatically once the first event result is published.
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                      <th className="py-3.5 px-4">Rank</th>
                      <th className="py-3.5 px-4">School Name</th>
                      <th className="py-3.5 px-4">Circle</th>
                      <th className="py-3.5 px-4 text-right">Gold (1st · 5)</th>
                      <th className="py-3.5 px-4 text-right">Silver (2nd · 3)</th>
                      <th className="py-3.5 px-4 text-right">Bronze (3rd · 2)</th>
                      <th className="py-3.5 px-4 text-right">Total Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-sm">
                    {schoolStandings.map((row, idx) => (
                      <tr key={row.name} className="hover:bg-saffron-soft/40">
                        <td className="py-3.5 px-4 font-mono text-xs font-bold text-ochre-deep tabular-nums">
                          #{idx + 1}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-ink">{row.name}</td>
                        <td className="py-3.5 px-4 text-xs text-ink-muted">{row.circle}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.gold}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.silver}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.bronze}</td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-saffron tabular-nums">
                          {row.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PIN-Protected Slide-Over Desk Controls Drawer */}
      {deskDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#180B04]/60 backdrop-blur-xs no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="desk-controls-drawer-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeskDrawerOpen(false);
          }}
        >
          <div className="relative w-full max-w-xl h-full bg-canvas border-l border-line shadow-2xl flex flex-col overflow-hidden">
            <div className="bg-white border-b border-line px-5 py-4 flex items-center justify-between gap-4 shrink-0">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-saffron">
                  Venue Announcer &amp; Scorer
                </p>
                <h2 id="desk-controls-drawer-title" className="font-display text-lg font-extrabold text-ochre-deep">
                  Desk Controls
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDeskDrawerOpen(false)}
                aria-label="Close Desk Controls"
                className="p-2 rounded-xl text-ink-muted hover:text-ochre-deep hover:bg-surface transition-colors cursor-pointer"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              <DeskControlsManager mode="drawer" onCloseDrawer={() => setDeskDrawerOpen(false)} />
            </div>
          </div>
        </div>
      )}

      {/* Pinned Bottom Continuous Scrolling Notice Ticker */}
      <LiveTickerBar
        notices={combinedTickerNotices}
        minimizedGuest={guestWelcome?.isActive && guestOverlayMode === 'minimized' ? guestWelcome : null}
        onRestoreGuest={handleRestoreGuestSpotlight}
      />

      {/* Grand Guest of Honor Welcome Spotlight + Fireworks */}
      {guestWelcome?.isActive && guestOverlayMode === 'spotlight' && (
        <GuestWelcomeSpotlight
          guestWelcome={guestWelcome}
          burstKey={guestBurstKey}
          onMinimizeToTicker={handleMinimizeGuestToTicker}
          onDismiss={handleDismissGuestWelcome}
        />
      )}
    </div>
  );
}
