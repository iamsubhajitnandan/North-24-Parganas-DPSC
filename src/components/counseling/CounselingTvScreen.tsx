import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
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

const SCHOOLS_PER_SET = 30;
const SET_DURATION_SECONDS = 15;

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
 * - Removes the 29-candidate merit board and hides all allotted candidate names on schools.
 * - Shows ONLY Current Calling and Next Calling in a compact strip.
 * - Displays all official schools in sets of 30 at a time, auto-rotating every 15 seconds.
 */
export function CounselingTvScreen({
  tvMode,
  activeCandidate,
  nextCandidate,
  schools,
  stats,
  soundEnabled,
  isFullscreen,
  canManage,
  onToggleSound,
  onToggleFullscreen,
  onNavigate,
  onOpenVerifierLogin,
  onRequestAdminLogin,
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
  soundEnabled: boolean;
  isFullscreen: boolean;
  canManage: boolean;
  onToggleSound: () => void;
  onToggleFullscreen: () => void;
  onNavigate?: (route: AppRoute) => void;
  onOpenVerifierLogin?: () => void;
  onRequestAdminLogin?: () => void;
}) {
  const totalSets = Math.max(1, Math.ceil(schools.length / SCHOOLS_PER_SET));
  const [currentSetIdx, setCurrentSetIdx] = useState(0);
  const [autoRotate, setAutoRotate] = useState(true);
  const [secondsLeft, setSecondsLeft] = useState(SET_DURATION_SECONDS);

  useEffect(() => {
    if (currentSetIdx >= totalSets) {
      setCurrentSetIdx(0);
      setSecondsLeft(SET_DURATION_SECONDS);
    }
  }, [currentSetIdx, totalSets]);

  // 1-second tick advancing to next set of 30 schools every 15 seconds
  useEffect(() => {
    if (!autoRotate || totalSets <= 1) return;
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setCurrentSetIdx((idx) => (idx + 1) % totalSets);
          return SET_DURATION_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [autoRotate, totalSets]);

  const jumpToSet = (idx: number) => {
    const safe = ((idx % totalSets) + totalSets) % totalSets;
    setCurrentSetIdx(safe);
    setSecondsLeft(SET_DURATION_SECONDS);
  };

  const setStart = currentSetIdx * SCHOOLS_PER_SET;
  const currentSetSchools = useMemo(
    () => schools.slice(setStart, setStart + SCHOOLS_PER_SET),
    [schools, setStart]
  );
  const rangeStart = schools.length === 0 ? 0 : setStart + 1;
  const rangeEnd = Math.min(setStart + SCHOOLS_PER_SET, schools.length);
  const progressPct = ((SET_DURATION_SECONDS - secondsLeft) / SET_DURATION_SECONDS) * 100;

  return (
    <div className="h-screen w-full bg-slate-950 text-white font-sans flex flex-col overflow-hidden">
      {/* 1. Slim Official Header + Counters */}
      <header className="bg-slate-950 border-b-2 border-orange-600 px-3 sm:px-5 py-2 shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <TvCouncilLogo className="size-9 sm:size-10" />
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base xl:text-lg font-extrabold tracking-tight text-white truncate uppercase">
              {EVENT_META.councilEn}
            </h1>
            <p className="text-[11px] font-semibold text-amber-400 truncate">
              {EVENT_META.title} · {EVENT_META.dateTime}
            </p>
          </div>
        </div>

        {/* Compact School Counters */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="px-2.5 py-1 rounded-lg bg-emerald-600 border border-emerald-500 text-xs font-extrabold tabular-nums whitespace-nowrap">
            Available: {stats.availableSchools}
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-orange-600 border border-orange-500 text-xs font-extrabold tabular-nums whitespace-nowrap">
            Taken: {stats.blockedSchools}
          </div>
          <div className="hidden md:block px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 tabular-nums whitespace-nowrap">
            Total Schools: {stats.totalSchools}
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

      {/* 2. Small Compact Calling Strip (ONLY Current Calling & Next Calling — no other candidate names!) */}
      <section
        aria-label="Current and Next Calling"
        className="shrink-0 bg-slate-900 border-b border-slate-700 px-3 sm:px-5 py-2 grid grid-cols-1 md:grid-cols-2 gap-2.5"
      >
        {/* Current Calling (Compact) */}
        <div
          className={`rounded-xl border px-3 py-1.5 flex items-center justify-between gap-2.5 min-w-0 ${
            activeCandidate?.status === 'allotted'
              ? 'bg-emerald-950/70 border-emerald-500'
              : activeCandidate?.status === 'absent'
                ? 'bg-red-950/70 border-red-500'
                : 'bg-orange-950/70 border-amber-400'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider shrink-0 whitespace-nowrap ${
                activeCandidate?.status === 'allotted'
                  ? 'bg-emerald-600 text-white'
                  : activeCandidate?.status === 'absent'
                    ? 'bg-red-600 text-white'
                    : 'bg-amber-400 text-slate-950'
              }`}
            >
              Current Calling
            </span>
            {activeCandidate ? (
              <>
                <span className="font-mono text-sm sm:text-base font-extrabold text-amber-300 tabular-nums shrink-0">
                  Sl {String(activeCandidate.sl).padStart(2, '0')}
                </span>
                <span className="text-sm sm:text-base font-extrabold text-white truncate">
                  {activeCandidate.name}
                </span>
              </>
            ) : (
              <span className="text-sm font-semibold text-slate-300">Waiting to call</span>
            )}
          </div>
          {activeCandidate && (
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase shrink-0 whitespace-nowrap ${
                activeCandidate.status === 'allotted'
                  ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
                  : activeCandidate.status === 'absent'
                    ? 'bg-red-500/25 text-red-200 border border-red-400/50'
                    : activeCandidate.status === 'calling'
                      ? 'bg-amber-400/25 text-amber-200 border border-amber-400/60'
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

        {/* Next Calling (Compact) */}
        <div className="rounded-xl bg-slate-800/90 border border-slate-600 px-3 py-1.5 flex items-center justify-between gap-2.5 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="px-2 py-0.5 rounded bg-sky-600 text-white text-[10px] font-extrabold uppercase tracking-wider shrink-0 whitespace-nowrap">
              Next Calling
            </span>
            {nextCandidate ? (
              <>
                <span className="font-mono text-sm sm:text-base font-extrabold text-sky-300 tabular-nums shrink-0">
                  Sl {String(nextCandidate.sl).padStart(2, '0')}
                </span>
                <span className="text-sm sm:text-base font-extrabold text-slate-100 truncate">
                  {nextCandidate.name}
                </span>
              </>
            ) : (
              <span className="text-sm font-semibold text-slate-400">Queue completed</span>
            )}
          </div>
          {nextCandidate && (
            <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/40 text-[10px] font-extrabold uppercase shrink-0 whitespace-nowrap">
              Get Ready
            </span>
          )}
        </div>
      </section>

      {/* 3. Main Full-Screen Rotating School Vacancy Board (Set of 30 at a time, 15s per set) */}
      <main className="flex-1 min-h-0 flex flex-col bg-slate-100 text-slate-900">
        {/* Rotation Bar + 15s Progress Line */}
        <div className="shrink-0 bg-white border-b border-slate-300 relative">
          <div className="px-3 sm:px-5 py-1.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="px-2.5 py-0.5 rounded-md bg-slate-950 text-amber-300 font-mono text-xs font-extrabold whitespace-nowrap">
                SET {currentSetIdx + 1} / {totalSets}
              </span>
              <span className="text-xs sm:text-sm font-extrabold text-slate-900 whitespace-nowrap">
                Schools {rangeStart}–{rangeEnd} of {schools.length}
              </span>
              <span className="hidden sm:inline text-xs font-semibold text-slate-500">
                (Sorted A–Z by Circle · No candidate names shown)
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {/* Set indicator pills */}
              <div className="hidden md:flex items-center gap-1 mr-1">
                {Array.from({ length: totalSets }, (_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => jumpToSet(idx)}
                    className={`min-w-[26px] h-6 px-1.5 rounded font-mono text-[11px] font-extrabold cursor-pointer transition-colors ${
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
                aria-label="Previous set of 30 schools"
                onClick={() => jumpToSet(currentSetIdx - 1)}
                className="p-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 cursor-pointer"
              >
                <ChevronLeft className="size-4" />
              </button>

              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-extrabold tabular-nums cursor-pointer transition-colors ${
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
                aria-label="Next set of 30 schools"
                onClick={() => jumpToSet(currentSetIdx + 1)}
                className="p-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 cursor-pointer"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>

          {/* 15-Second Countdown Bar */}
          <div className="h-1 w-full bg-slate-200">
            <div
              className="h-full bg-orange-600 transition-all duration-1000 linear"
              style={{ width: `${autoRotate ? progressPct : 0}%` }}
            />
          </div>
        </div>

        {/* 30 Schools Grid (3 columns × 10 rows fits all 30 on a single 16:9 screen without scrolling!) */}
        <div
          key={currentSetIdx}
          className="flex-1 min-h-0 p-2 sm:p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 lg:grid-rows-10 gap-1.5 sm:gap-2 overflow-y-auto lg:overflow-hidden"
        >
          {currentSetSchools.map((sc, localIdx) => {
            const serialNo = setStart + localIdx + 1;
            const isBlocked = sc.status === 'blocked';
            return (
              <div
                key={sc.udise}
                className={`rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 min-w-0 transition-colors ${
                  isBlocked
                    ? 'bg-orange-100 border-orange-500 text-orange-950'
                    : 'bg-white border-emerald-400/80 text-slate-950 shadow-xs'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`font-mono text-xs font-extrabold tabular-nums w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${
                      isBlocked ? 'bg-orange-600 text-white' : 'bg-slate-900 text-amber-300'
                    }`}
                  >
                    {serialNo}
                  </span>
                  <div className="min-w-0 leading-tight">
                    <p
                      className={`text-xs sm:text-[13px] xl:text-[15px] font-extrabold truncate ${
                        isBlocked ? 'line-through decoration-orange-700/70 text-orange-950' : 'text-slate-950'
                      }`}
                      title={sc.name}
                    >
                      {sc.name}
                    </p>
                    <p className="text-[10px] sm:text-[11px] font-bold text-slate-600 truncate mt-0.5">
                      <span className={isBlocked ? 'text-orange-800' : 'text-orange-700'}>
                        {sc.circle}
                      </span>
                      {sc.block ? ` · ${sc.block}` : ''}
                      {typeof sc.cwsnEnrolled === 'number' ? ` · CWSN: ${sc.cwsnEnrolled}` : ''}
                    </p>
                  </div>
                </div>

                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wide shrink-0 whitespace-nowrap ${
                    isBlocked
                      ? 'bg-orange-600 text-white'
                      : 'bg-emerald-600 text-white'
                  }`}
                >
                  {isBlocked ? 'Taken' : 'Available'}
                </span>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
