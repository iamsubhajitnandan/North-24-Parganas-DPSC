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
  schoolsPerSet?: number;
  secondsPerSet?: number;
  soundEnabled: boolean;
  isFullscreen: boolean;
  canManage: boolean;
  onToggleSound: () => void;
  onToggleFullscreen: () => void;
  onNavigate?: (route: AppRoute) => void;
  onOpenVerifierLogin?: () => void;
  onRequestAdminLogin?: () => void;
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

  // Dynamic responsive grid & typography so smaller sets (e.g., 12) look big & bold across the hall
  const isSpacious = safePerSet <= 12;
  const isMedium = safePerSet > 12 && safePerSet <= 18;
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
                  ? 'lg:grid-cols-3 lg:grid-rows-8'
                  : 'lg:grid-cols-3 lg:grid-rows-10';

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

      {/* 2. Compact Calling Strip (ONLY Current Calling & Next Calling) */}
      <section
        aria-label="Current and Next Calling"
        className="shrink-0 bg-slate-900 border-b border-slate-700 px-3 sm:px-5 py-2 grid grid-cols-1 md:grid-cols-2 gap-2.5"
      >
        {/* Current Calling */}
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

        {/* Next Calling */}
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

      {/* 3. Main Full-Screen Rotating School Vacancy Board */}
      <main className="flex-1 min-h-0 flex flex-col bg-slate-100 text-slate-900">
        {/* Rotation Bar + Countdown Line */}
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
                (Sorted A–Z by Circle · {safePerSet}/set · {safeSeconds}s)
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="hidden xl:flex items-center gap-1 mr-1 flex-wrap justify-end max-w-[460px]">
                {Array.from({ length: totalSets }, (_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => jumpToSet(idx)}
                    className={`min-w-[24px] h-6 px-1.5 rounded font-mono text-[11px] font-extrabold cursor-pointer transition-colors ${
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
                aria-label="Next school set"
                onClick={() => jumpToSet(currentSetIdx + 1)}
                className="p-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 cursor-pointer"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>

          <div className="h-1 w-full bg-slate-200">
            <div
              className="h-full bg-orange-600 transition-all duration-1000 linear"
              style={{ width: `${autoRotate ? progressPct : 0}%` }}
            />
          </div>
        </div>

        {/* Dynamic School Grid */}
        <div
          key={`${currentSetIdx}-${safePerSet}`}
          className={`flex-1 min-h-0 p-2.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 ${gridClass} ${
            isSpacious ? 'gap-2.5 sm:gap-3.5' : 'gap-1.5 sm:gap-2'
          } overflow-y-auto lg:overflow-hidden`}
        >
          {currentSetSchools.map((sc, localIdx) => {
            const serialNo = setStart + localIdx + 1;
            const isBlocked = sc.status === 'blocked';
            return (
              <div
                key={sc.udise}
                className={`rounded-xl border-2 flex items-center justify-between gap-3 min-w-0 transition-colors ${
                  isSpacious ? 'px-3.5 py-2.5 sm:px-4 sm:py-3' : 'px-2.5 py-1.5'
                } ${
                  isBlocked
                    ? 'bg-orange-100 border-orange-500 text-orange-950'
                    : 'bg-white border-emerald-500/80 text-slate-950 shadow-sm'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span
                    className={`font-mono font-extrabold tabular-nums rounded-lg flex items-center justify-center shrink-0 ${
                      isSpacious
                        ? 'text-base sm:text-lg w-10 h-10 sm:w-11 sm:h-11'
                        : isMedium
                          ? 'text-sm w-8 h-8'
                          : 'text-xs w-7 h-7'
                    } ${
                      isBlocked ? 'bg-orange-600 text-white' : 'bg-slate-950 text-amber-300'
                    }`}
                  >
                    {serialNo}
                  </span>
                  <div className="min-w-0 flex-1 leading-snug">
                    <p
                      className={`font-extrabold ${
                        isSpacious
                          ? 'text-sm sm:text-base xl:text-[21px] leading-tight line-clamp-2'
                          : isMedium
                            ? 'text-sm sm:text-[15px] xl:text-[17px] truncate'
                            : 'text-xs sm:text-[13px] xl:text-[15px] truncate'
                      } ${
                        isBlocked ? 'line-through decoration-orange-700/70 text-orange-950' : 'text-slate-950'
                      }`}
                      title={sc.name}
                    >
                      {sc.name}
                    </p>
                    <p
                      className={`font-bold text-slate-600 truncate mt-0.5 ${
                        isSpacious ? 'text-xs sm:text-sm' : 'text-[10px] sm:text-[11px]'
                      }`}
                    >
                      <span className={isBlocked ? 'text-orange-800' : 'text-orange-700'}>
                        {sc.circle}
                      </span>
                      {sc.block ? ` · ${sc.block}` : ''}
                      {typeof sc.cwsnEnrolled === 'number' ? ` · CWSN: ${sc.cwsnEnrolled}` : ''}
                    </p>
                  </div>
                </div>

                <span
                  className={`rounded-lg font-extrabold uppercase tracking-wide shrink-0 whitespace-nowrap ${
                    isSpacious
                      ? 'px-3 py-1.5 text-xs sm:text-sm'
                      : 'px-2 py-0.5 text-[10px]'
                  } ${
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
