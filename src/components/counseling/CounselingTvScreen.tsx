import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  LogIn,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ASSET_IMAGES } from '../../data/defaults';
import {
  EVENT_META,
  type CounselingCandidate,
  type CounselingSchool,
} from '../../data/counselingData';
import type { AppRoute } from '../../types/sports';
import {
  AppointmentCelebrationOverlay,
  type AppointmentCelebrationPayload,
} from './CounselingPopups';

function TvCouncilLogo({ className = 'size-10' }: { className?: string }) {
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
      alt="DPSC North 24 Parganas Logo"
      referrerPolicy="no-referrer"
      onError={() => setErr(true)}
      className={`${className} rounded-full object-contain bg-white p-0.5 ring-2 ring-amber-400/90 shrink-0`}
    />
  );
}

/**
 * Full-screen Hall TV / Big Screen Display:
 * - Shows ONLY Current Calling and Next Calling in a compact strip (no other candidate names).
 * - Displays all official schools in Admin-configurable sets (default 12 per set, 10 seconds each).
 */
export function CounselingTvScreen({
  tvMode,
  activeCandidate,
  nextCandidate,
  schools,
  stats,
  schoolsPerSet = 12,
  secondsPerSet = 10,
  soundEnabled,
  isFullscreen,
  canManage,
  onToggleSound,
  onToggleFullscreen,
  onNavigate,
  onOpenVerifierLogin,
  onOpenApptDeskLogin,
  onRequestAdminLogin,
  celebration,
  onDismissCelebration,
}: {
  tvMode: boolean;
  activeCandidate: CounselingCandidate | null;
  nextCandidate: CounselingCandidate | null;
  schools: CounselingSchool[];
  stats: {
    totalCandidates: number;
    allotted: number;
    pending: number;
    absent: number;
    totalSchools: number;
    availableSchools: number;
    blockedSchools: number;
  };
  schoolsPerSet?: number;
  secondsPerSet?: number;
  soundEnabled: boolean;
  isFullscreen: boolean;
  canManage: boolean;
  onToggleSound: () => void;
  onToggleFullscreen: () => void;
  onNavigate?: (route: AppRoute) => void;
  onOpenVerifierLogin?: () => void;
  onOpenApptDeskLogin?: () => void;
  onRequestAdminLogin?: () => void;
  celebration?: AppointmentCelebrationPayload | null;
  onDismissCelebration?: () => void;
}) {
  const safePerSet = Math.min(40, Math.max(4, Math.round(schoolsPerSet || 12)));
  const safeSeconds = Math.min(120, Math.max(3, Math.round(secondsPerSet || 10)));

  const totalSets = Math.max(1, Math.ceil(schools.length / safePerSet));
  const [currentSetIdx, setCurrentSetIdx] = useState(0);
  const [autoRotate, setAutoRotate] = useState(true);
  const [secondsLeft, setSecondsLeft] = useState(safeSeconds);

  // Reset countdown immediately when Admin changes set size or interval
  useEffect(() => {
    setSecondsLeft(safeSeconds);
    setCurrentSetIdx((prev) => (prev >= totalSets ? 0 : prev));
  }, [safePerSet, safeSeconds, totalSets]);

  // 1-second tick advancing to next set automatically
  useEffect(() => {
    if (!autoRotate || totalSets <= 1) return;
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setCurrentSetIdx((idx) => (idx + 1) % totalSets);
          return safeSeconds;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [autoRotate, totalSets, safeSeconds]);

  const jumpToSet = (idx: number) => {
    const safe = ((idx % totalSets) + totalSets) % totalSets;
    setCurrentSetIdx(safe);
    setSecondsLeft(safeSeconds);
  };

  const setStart = currentSetIdx * safePerSet;
  const currentSetSchools = useMemo(
    () => schools.slice(setStart, setStart + safePerSet),
    [schools, setStart, safePerSet]
  );
  const rangeStart = schools.length === 0 ? 0 : setStart + 1;
  const rangeEnd = Math.min(setStart + safePerSet, schools.length);
  const progressPct = ((safeSeconds - secondsLeft) / safeSeconds) * 100;

  // Dynamic responsive grid & card modes tailored for BIG 16:9 Hall TVs (720p, 1080p, 1440p, 4K)
  const isStacked = safePerSet <= 24;
  const isLarge = safePerSet <= 9;
  const isDefault12 = safePerSet > 9 && safePerSet <= 12;
  const isMedium = safePerSet > 12 && safePerSet <= 18;
  const isCompact = safePerSet > 18 && safePerSet <= 24;

  const gridClass =
    safePerSet <= 6
      ? 'lg:grid-cols-2 lg:grid-rows-3'
      : safePerSet <= 8
        ? 'lg:grid-cols-2 lg:grid-rows-4'
        : safePerSet <= 9
          ? 'lg:grid-cols-3 lg:grid-rows-3'
          : safePerSet <= 12
            ? 'lg:grid-cols-3 lg:grid-rows-4'
            : safePerSet <= 15
              ? 'lg:grid-cols-3 lg:grid-rows-5'
              : safePerSet <= 18
                ? 'lg:grid-cols-3 lg:grid-rows-6'
                : safePerSet <= 24
                  ? 'lg:grid-cols-4 lg:grid-rows-6'
                  : 'lg:grid-cols-3 lg:grid-rows-10';

  // Big 16:9 TV fluid scaling driven by BOTH viewport width & height (no tiny 28px caps on 1080p/4K TVs!)
  const getSchoolNameClass = (name: string): string => {
    const len = name.trim().length;
    if (isLarge) {
      if (len > 42) return 'text-[clamp(16px,min(2.05vw,3.65vh),64px)] leading-[1.08]';
      if (len > 30) return 'text-[clamp(18px,min(2.35vw,4.15vh),72px)] leading-[1.08]';
      return 'text-[clamp(20px,min(2.75vw,4.85vh),84px)] leading-[1.06]';
    }
    if (isDefault12) {
      if (len > 42) return 'text-[clamp(14px,min(1.68vw,3vh),56px)] leading-[1.08]';
      if (len > 32) return 'text-[clamp(15.5px,min(1.98vw,3.5vh),64px)] leading-[1.08]';
      return 'text-[clamp(17px,min(2.28vw,4vh),72px)] leading-[1.06]';
    }
    if (isMedium) {
      if (len > 42) return 'text-[clamp(12px,min(1.28vw,2.25vh),40px)] leading-[1.06]';
      if (len > 30) return 'text-[clamp(13px,min(1.48vw,2.6vh),46px)] leading-[1.06]';
      return 'text-[clamp(14px,min(1.68vw,2.95vh),52px)] leading-[1.06]';
    }
    if (isCompact) {
      if (len > 38) return 'text-[clamp(10.5px,min(1.06vw,1.88vh),34px)] leading-[1.06]';
      if (len > 26) return 'text-[clamp(11.5px,min(1.22vw,2.15vh),38px)] leading-[1.06]';
      return 'text-[clamp(12.5px,min(1.38vw,2.45vh),42px)] leading-[1.05]';
    }
    // 25–40 schools per set
    if (len > 38) return 'text-[clamp(9.5px,min(0.95vw,1.65vh),28px)] leading-[1.04]';
    return 'text-[clamp(10.5px,min(1.12vw,1.95vh),32px)] leading-[1.04]';
  };

  return (
    <div className="h-screen w-full bg-slate-950 text-white font-sans flex flex-col overflow-hidden">
      {/* 1. Big 16:9 TV Official Header + Counters */}
      <header className="bg-slate-950 border-b-2 border-orange-600 px-3 sm:px-[1.4vw] py-[min(0.8vh,10px)] shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-[min(0.8vw,14px)] min-w-0">
          <TvCouncilLogo className="size-[clamp(34px,min(2.6vw,4.6vh),68px)]" />
          <div className="min-w-0">
            <h1 className="text-[clamp(14px,min(1.35vw,2.4vh),38px)] leading-tight font-extrabold tracking-tight text-white truncate uppercase">
              {EVENT_META.councilEn}
            </h1>
            <p className="text-[clamp(10px,min(0.82vw,1.45vh),22px)] leading-tight font-semibold text-amber-400 truncate">
              {EVENT_META.title} · {EVENT_META.dateTime}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-[min(0.55vw,10px)] shrink-0">
          <div className="px-[clamp(8px,0.85vw,22px)] py-[clamp(3px,0.5vh,10px)] rounded-lg bg-emerald-600 border border-emerald-400 text-[clamp(11px,min(0.98vw,1.75vh),28px)] font-extrabold tabular-nums whitespace-nowrap">
            Available: {stats.availableSchools}
          </div>
          <div className="px-[clamp(8px,0.85vw,22px)] py-[clamp(3px,0.5vh,10px)] rounded-lg bg-orange-600 border border-orange-400 text-[clamp(11px,min(0.98vw,1.75vh),28px)] font-extrabold tabular-nums whitespace-nowrap">
            Taken: {stats.blockedSchools}
          </div>
          <div className="hidden md:block px-[clamp(8px,0.85vw,22px)] py-[clamp(3px,0.5vh,10px)] rounded-lg bg-slate-800 border border-slate-600 text-[clamp(11px,min(0.98vw,1.75vh),28px)] font-bold text-slate-100 tabular-nums whitespace-nowrap">
            Total: {stats.totalSchools}
          </div>

          <button
            type="button"
            onClick={onToggleSound}
            title="Toggle chime sound"
            className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
              soundEnabled
                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {soundEnabled ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </button>

          {!tvMode && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-slate-200 cursor-pointer"
            >
              <ArrowLeft className="size-3.5" />
              Home
            </button>
          )}

          {!tvMode && onOpenVerifierLogin && (
            <button
              type="button"
              onClick={onOpenVerifierLogin}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-amber-400/60 text-amber-200 text-[11px] font-bold cursor-pointer"
            >
              <ClipboardCheck className="size-3.5" />
              Verifier
            </button>
          )}

          {!tvMode && onOpenApptDeskLogin && (
            <button
              type="button"
              onClick={onOpenApptDeskLogin}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-emerald-400/60 text-emerald-200 text-[11px] font-bold cursor-pointer"
            >
              <Award className="size-3.5" />
              Appt Desk
            </button>
          )}

          {canManage ? (
            <a
              href="/#counseling"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-[11px] font-bold"
            >
              Admin
            </a>
          ) : onRequestAdminLogin ? (
            <button
              type="button"
              onClick={onRequestAdminLogin}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-[11px] font-bold cursor-pointer"
            >
              <LogIn className="size-3.5" />
              Admin
            </button>
          ) : (
            <a
              href="/#admin"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-[11px] font-bold"
            >
              <LogIn className="size-3.5" />
              Admin
            </a>
          )}
        </div>
      </header>

      {/* 2. High-Contrast Calling Strip (ONLY Current Calling & Next Calling) */}
      <section
        aria-label="Current and Next Calling"
        className="shrink-0 bg-slate-900 border-b-2 border-slate-700 px-3 sm:px-[1.4vw] py-[min(0.75vh,10px)] grid grid-cols-1 md:grid-cols-2 gap-[min(1vw,16px)]"
      >
        {/* Current Calling */}
        <div
          className={`rounded-xl border-2 px-[clamp(10px,1vw,22px)] py-[clamp(4px,0.65vh,12px)] flex items-center justify-between gap-2.5 min-w-0 ${
            activeCandidate?.status === 'allotted'
              ? 'bg-emerald-950/80 border-emerald-400'
              : activeCandidate?.status === 'absent'
                ? 'bg-red-950/80 border-red-400'
                : 'bg-orange-950/80 border-amber-400'
          }`}
        >
          <div className="flex items-center gap-[min(0.7vw,14px)] min-w-0">
            <span
              className={`px-[clamp(6px,0.6vw,14px)] py-[clamp(2px,0.35vh,6px)] rounded text-[clamp(9.5px,min(0.78vw,1.4vh),22px)] font-extrabold uppercase tracking-wider shrink-0 whitespace-nowrap ${
                activeCandidate?.status === 'allotted'
                  ? 'bg-emerald-600 text-white'
                  : activeCandidate?.status === 'absent'
                    ? 'bg-red-600 text-white'
                    : 'bg-amber-400 text-slate-950'
              }`}
            >
              Current
            </span>
            {activeCandidate ? (
              <>
                <span className="font-mono text-[clamp(13px,min(1.28vw,2.28vh),38px)] font-extrabold text-amber-300 tabular-nums shrink-0">
                  Sl {String(activeCandidate.sl).padStart(2, '0')}
                </span>
                <span className="text-[clamp(13px,min(1.38vw,2.45vh),42px)] font-extrabold text-white truncate">
                  {activeCandidate.name}
                </span>
              </>
            ) : (
              <span className="text-[clamp(13px,min(1.15vw,2vh),32px)] font-semibold text-slate-300">
                Waiting to call
              </span>
            )}
          </div>
          {activeCandidate && (
            <span
              className={`px-[clamp(6px,0.6vw,14px)] py-[clamp(2px,0.35vh,6px)] rounded text-[clamp(9.5px,min(0.75vw,1.35vh),20px)] font-extrabold uppercase shrink-0 whitespace-nowrap ${
                activeCandidate.status === 'allotted'
                  ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/60'
                  : activeCandidate.status === 'absent'
                    ? 'bg-red-500/25 text-red-200 border border-red-400/60'
                    : activeCandidate.status === 'calling'
                      ? 'bg-amber-400/25 text-amber-200 border border-amber-400/70'
                      : 'bg-slate-700 text-slate-200'
              }`}
            >
              {activeCandidate.status === 'allotted'
                ? 'Allotted'
                : activeCandidate.status === 'absent'
                  ? 'Absent'
                  : activeCandidate.status === 'calling'
                    ? 'Now Inside'
                    : 'Selected'}
            </span>
          )}
        </div>

        {/* Next Calling */}
        <div className="rounded-xl bg-slate-800/95 border-2 border-slate-500 px-[clamp(10px,1vw,22px)] py-[clamp(4px,0.65vh,12px)] flex items-center justify-between gap-2.5 min-w-0">
          <div className="flex items-center gap-[min(0.7vw,14px)] min-w-0">
            <span className="px-[clamp(6px,0.6vw,14px)] py-[clamp(2px,0.35vh,6px)] rounded bg-sky-600 text-white text-[clamp(9.5px,min(0.78vw,1.4vh),22px)] font-extrabold uppercase tracking-wider shrink-0 whitespace-nowrap">
              Next
            </span>
            {nextCandidate ? (
              <>
                <span className="font-mono text-[clamp(13px,min(1.28vw,2.28vh),38px)] font-extrabold text-sky-300 tabular-nums shrink-0">
                  Sl {String(nextCandidate.sl).padStart(2, '0')}
                </span>
                <span className="text-[clamp(13px,min(1.38vw,2.45vh),42px)] font-extrabold text-slate-100 truncate">
                  {nextCandidate.name}
                </span>
              </>
            ) : (
              <span className="text-[clamp(13px,min(1.15vw,2vh),32px)] font-semibold text-slate-400">
                Queue completed
              </span>
            )}
          </div>
          {nextCandidate && (
            <span className="px-[clamp(6px,0.6vw,14px)] py-[clamp(2px,0.35vh,6px)] rounded bg-sky-500/20 text-sky-200 border border-sky-400/50 text-[clamp(9.5px,min(0.75vw,1.35vh),20px)] font-extrabold uppercase shrink-0 whitespace-nowrap">
              Get Ready
            </span>
          )}
        </div>
      </section>

      {/* 3. Main Full-Screen 16:9 Rotating School Vacancy Board */}
      <main className="flex-1 min-h-0 flex flex-col bg-slate-200 text-slate-900">
        {/* Rotation Bar + Countdown Line */}
        <div className="shrink-0 bg-white border-b-2 border-slate-300 relative">
          <div className="px-3 sm:px-[1.4vw] py-[min(0.55vh,8px)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-[min(0.8vw,14px)] min-w-0">
              <span className="px-[clamp(8px,0.75vw,18px)] py-[clamp(2px,0.3vh,6px)] rounded-md bg-slate-950 text-amber-300 font-mono text-[clamp(11px,min(0.95vw,1.7vh),26px)] font-extrabold whitespace-nowrap">
                SET {currentSetIdx + 1} / {totalSets}
              </span>
              <span className="text-[clamp(12px,min(1.05vw,1.88vh),28px)] font-extrabold text-slate-900 whitespace-nowrap">
                Schools {rangeStart}–{rangeEnd} of {schools.length}
              </span>
              <span className="hidden sm:inline text-[clamp(10px,min(0.82vw,1.45vh),22px)] font-semibold text-slate-500">
                (Sorted A–Z by Circle · {safePerSet}/set · {safeSeconds}s)
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="hidden xl:flex items-center gap-1 mr-1 flex-wrap justify-end max-w-[52vw]">
                {Array.from({ length: totalSets }, (_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => jumpToSet(idx)}
                    className={`min-w-[clamp(22px,1.5vw,40px)] h-[clamp(22px,2.4vh,40px)] px-1 rounded font-mono text-[clamp(10px,min(0.78vw,1.4vh),20px)] font-extrabold cursor-pointer transition-colors ${
                      idx === currentSetIdx
                        ? 'bg-orange-600 text-white'
                        : 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                    }`}
                  >
                    {idx + 1}
                  </button>
                ))}
              </div>

              <button
                type="button"
                aria-label="Previous school set"
                onClick={() => jumpToSet(currentSetIdx - 1)}
                className="p-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 cursor-pointer"
              >
                <ChevronLeft className="size-4" />
              </button>

              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                className={`inline-flex items-center gap-1 px-[clamp(8px,0.75vw,18px)] py-[clamp(3px,0.4vh,8px)] rounded text-[clamp(11px,min(0.92vw,1.65vh),24px)] font-extrabold tabular-nums cursor-pointer transition-colors ${
                  autoRotate
                    ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                    : 'bg-slate-700 text-amber-200 hover:bg-slate-800'
                }`}
              >
                {autoRotate ? <Pause className="size-3.5" /> : <Play className="size-3.5 fill-current" />}
                {autoRotate ? `${secondsLeft}s` : 'Paused'}
              </button>

              <button
                type="button"
                aria-label="Next school set"
                onClick={() => jumpToSet(currentSetIdx + 1)}
                className="p-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 cursor-pointer"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>

          <div className="h-[clamp(4px,0.5vh,9px)] w-full bg-slate-200">
            <div
              className="h-full bg-orange-600 transition-all duration-1000 linear"
              style={{ width: `${autoRotate ? progressPct : 0}%` }}
            />
          </div>
        </div>

        {/* Dynamic Big 16:9 TV School Grid */}
        <div
          key={`${currentSetIdx}-${safePerSet}`}
          className={`flex-1 min-h-0 p-[clamp(6px,min(0.8vw,1.3vh),22px)] grid grid-cols-1 sm:grid-cols-2 ${gridClass} ${
            isLarge || isDefault12
              ? 'gap-[clamp(8px,min(0.85vw,1.4vh),24px)]'
              : 'gap-[clamp(5px,min(0.55vw,0.9vh),16px)]'
          } overflow-y-auto lg:overflow-hidden`}
        >
          {currentSetSchools.map((sc, localIdx) => {
            const serialNo = setStart + localIdx + 1;
            const isBlocked = sc.status === 'blocked';
            const nameSizeClass = getSchoolNameClass(sc.name);

            if (isStacked) {
              return (
                <div
                  key={sc.udise}
                  className={`rounded-xl border-2 lg:border-[3px] flex flex-col justify-between min-w-0 min-h-0 overflow-hidden transition-colors ${
                    isLarge
                      ? 'px-[clamp(12px,1.1vw,34px)] py-[clamp(8px,1vh,26px)]'
                      : isDefault12
                        ? 'px-[clamp(10px,0.95vw,28px)] py-[clamp(6px,0.85vh,20px)]'
                        : isMedium
                          ? 'px-[clamp(8px,0.75vw,22px)] py-[clamp(4px,0.55vh,14px)]'
                          : 'px-[clamp(7px,0.6vw,18px)] py-[clamp(3px,0.45vh,10px)]'
                  } ${
                    isBlocked
                      ? 'bg-orange-100 border-orange-500 text-orange-950'
                      : 'bg-white border-emerald-600 text-slate-950 shadow-sm'
                  }`}
                >
                  {/* Top metadata row: Big Serial + Circle/Block/CWSN + Status Badge */}
                  <div className="flex items-center justify-between gap-2 min-w-0 shrink-0">
                    <div className="flex items-center gap-[clamp(6px,0.6vw,16px)] min-w-0">
                      <span
                        className={`font-mono font-extrabold tabular-nums rounded-lg flex items-center justify-center shrink-0 ${
                          isLarge
                            ? 'text-[clamp(14px,min(1.3vw,2.3vh),38px)] min-w-[clamp(32px,2.4vw,68px)] h-[clamp(28px,3.6vh,62px)] px-1.5'
                            : isDefault12
                              ? 'text-[clamp(13px,min(1.12vw,2vh),34px)] min-w-[clamp(28px,2.1vw,60px)] h-[clamp(24px,3.1vh,54px)] px-1.5'
                              : isMedium
                                ? 'text-[clamp(11px,min(0.88vw,1.55vh),26px)] min-w-[clamp(24px,1.7vw,48px)] h-[clamp(20px,2.4vh,42px)] px-1'
                                : 'text-[clamp(10px,min(0.75vw,1.35vh),22px)] min-w-[clamp(20px,1.5vw,42px)] h-[clamp(18px,2.1vh,36px)] px-1'
                        } ${
                          isBlocked ? 'bg-orange-600 text-white' : 'bg-slate-950 text-amber-300'
                        }`}
                      >
                        {serialNo}
                      </span>
                      <p
                        className={`font-bold text-slate-700 truncate ${
                          isLarge
                            ? 'text-[clamp(12px,min(1.05vw,1.88vh),30px)]'
                            : isDefault12
                              ? 'text-[clamp(11px,min(0.95vw,1.7vh),28px)]'
                              : isMedium
                                ? 'text-[clamp(9.5px,min(0.78vw,1.38vh),22px)]'
                                : 'text-[clamp(9px,min(0.66vw,1.18vh),18px)]'
                        }`}
                      >
                        <span className={isBlocked ? 'text-orange-800' : 'text-orange-700'}>
                          {sc.circle}
                        </span>
                        {!isCompact && sc.block ? ` · ${sc.block}` : ''}
                        {!isCompact && typeof sc.cwsnEnrolled === 'number'
                          ? ` · CWSN: ${sc.cwsnEnrolled}`
                          : ''}
                      </p>
                    </div>

                    <span
                      className={`rounded-md font-extrabold uppercase tracking-wide shrink-0 whitespace-nowrap ${
                        isLarge
                          ? 'px-[clamp(8px,0.75vw,22px)] py-[clamp(2px,0.38vh,8px)] text-[clamp(10.5px,min(0.9vw,1.6vh),26px)]'
                          : isDefault12
                            ? 'px-[clamp(7px,0.68vw,20px)] py-[clamp(2px,0.35vh,8px)] text-[clamp(10px,min(0.84vw,1.5vh),24px)]'
                            : isMedium
                              ? 'px-[clamp(6px,0.52vw,16px)] py-[clamp(1px,0.25vh,6px)] text-[clamp(9px,min(0.68vw,1.2vh),18px)]'
                              : 'px-[clamp(5px,0.45vw,12px)] py-[clamp(1px,0.22vh,5px)] text-[clamp(8.5px,min(0.6vw,1.08vh),16px)]'
                      } ${
                        isBlocked ? 'bg-orange-600 text-white' : 'bg-emerald-600 text-white'
                      }`}
                    >
                      {isBlocked ? 'Taken' : isCompact ? 'Avail' : 'Available'}
                    </span>
                  </div>

                  {/* Full-width School Name body — HUGE hall-readable, balanced wrapping, zero truncation */}
                  <div className="flex-1 min-h-0 flex items-center pt-[min(0.3vh,6px)]">
                    <p
                      className={`w-full font-extrabold uppercase tracking-tight break-words text-balance ${nameSizeClass} ${
                        isBlocked
                          ? 'line-through decoration-orange-700/80 text-orange-950'
                          : 'text-slate-950'
                      }`}
                      title={sc.name}
                    >
                      {sc.name}
                    </p>
                  </div>
                </div>
              );
            }

            // Ultra-dense sets (25–40 schools): full-flex wrapping row scaling cleanly up to 4K TVs
            return (
              <div
                key={sc.udise}
                className={`rounded-lg border-2 flex items-center justify-between gap-2 px-[clamp(6px,0.55vw,16px)] py-[clamp(2px,0.25vh,6px)] min-w-0 min-h-0 overflow-hidden transition-colors ${
                  isBlocked
                    ? 'bg-orange-100 border-orange-500 text-orange-950'
                    : 'bg-white border-emerald-600 text-slate-950 shadow-sm'
                }`}
              >
                <div className="flex items-center gap-[clamp(6px,0.5vw,14px)] min-w-0 flex-1">
                  <span
                    className={`font-mono font-extrabold tabular-nums rounded flex items-center justify-center shrink-0 text-[clamp(10px,min(0.8vw,1.4vh),22px)] min-w-[clamp(22px,1.55vw,44px)] h-[clamp(20px,2.5vh,42px)] px-1 ${
                      isBlocked ? 'bg-orange-600 text-white' : 'bg-slate-950 text-amber-300'
                    }`}
                  >
                    {serialNo}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`font-extrabold uppercase break-words text-balance ${nameSizeClass} ${
                        isBlocked
                          ? 'line-through decoration-orange-700/80 text-orange-950'
                          : 'text-slate-950'
                      }`}
                      title={sc.name}
                    >
                      {sc.name}
                    </p>
                  </div>
                </div>

                <span
                  className={`rounded font-extrabold uppercase tracking-wide shrink-0 whitespace-nowrap px-[clamp(5px,0.45vw,12px)] py-[clamp(1px,0.2vh,5px)] text-[clamp(8.5px,min(0.65vw,1.15vh),18px)] ${
                    isBlocked ? 'bg-orange-600 text-white' : 'bg-emerald-600 text-white'
                  }`}
                >
                  {isBlocked ? 'Taken' : 'Avail'}
                </span>
              </div>
            );
          })}
        </div>
      </main>

      <AppointmentCelebrationOverlay
        celebration={celebration || null}
        onClose={() => onDismissCelebration?.()}
      />
    </div>
  );
}
