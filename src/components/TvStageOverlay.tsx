import { useEffect, useState } from 'react';
import { Award, Globe, Minimize2, RotateCcw, Trophy, Volume2, VolumeX, X } from 'lucide-react';
import { CircleCrest } from './Layout';
import { FireworksConfettiCanvas } from './FireworksConfettiCanvas';
import type { PortalConfig, TvStageConfig, TvStageDisplayMode } from '../types/sports';

const DEFAULT_WEBSITE_URL = 'https://www.n24pgsdpsc.in';

interface TvStageOverlayProps {
  stage: TvStageConfig | null;
  portalConfig: PortalConfig;
  mode: TvStageDisplayMode;
  burstKey: number;
  tvMode?: boolean;
  soundEnabled?: boolean;
  audioBlocked?: boolean;
  onToggleSound?: () => void;
  onExitTvMode?: () => void;
  onCloseOverlay?: () => void;
}

export function TvStageOverlay({
  stage,
  portalConfig,
  mode,
  burstKey,
  tvMode = true,
  soundEnabled = true,
  audioBlocked = false,
  onToggleSound,
  onExitTvMode,
  onCloseOverlay,
}: TvStageOverlayProps) {
  const [replayCount, setReplayCount] = useState(0);
  const [countdown, setCountdown] = useState<number>(0);
  const effectiveBurstKey = `${mode}-${burstKey}-${replayCount}`;

  // Trigger a stylish 3-2-1 countdown intro on Website Launch
  useEffect(() => {
    if (mode !== 'website_launch') {
      setCountdown(0);
      return;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setCountdown(0);
      return;
    }
    setCountdown(3);
    const t1 = window.setTimeout(() => setCountdown(2), 950);
    const t2 = window.setTimeout(() => setCountdown(1), 1900);
    const t3 = window.setTimeout(() => setCountdown(0), 2850);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [mode, burstKey, replayCount]);

  const bannerUrl = stage?.bannerImageUrl?.trim() || '';
  const bannerTitle = stage?.bannerTitle?.trim() || '';
  const bannerSubtitle = stage?.bannerSubtitle?.trim() || '';

  const officialLogoUrl = stage?.officialLogoUrl?.trim() || '';
  const officialLogoTitle = stage?.officialLogoTitle?.trim() || 'District Primary School Council';
  const officialLogoSubtitle =
    stage?.officialLogoSubtitle?.trim() || 'North 24 Parganas · Official Council Emblem';

  const sportsLogoUrl = stage?.sportsLogoUrl?.trim() || '';
  const sportsLogoTitle = stage?.sportsLogoTitle?.trim() || portalConfig.seasonLabel || '42nd Annual Sports Meet 2026';
  const sportsLogoSubtitle =
    stage?.sportsLogoSubtitle?.trim() || 'District Primary School Council · North 24 Parganas';

  const websiteUrl = stage?.websiteUrl?.trim() || DEFAULT_WEBSITE_URL;
  const websiteTitle = stage?.websiteTitle?.trim() || 'Official Digital Portal Launched';
  const websiteSubtitle =
    stage?.websiteSubtitle?.trim() || 'District Primary School Council · North 24 Parganas';

  const handleReplay = () => {
    setReplayCount((c) => c + 1);
  };

  // Discreet floating controls on TV screen (low visual interference, revealed brighter on hover)
  const renderControls = () => (
    <div
      className={`${
        tvMode ? 'fixed top-4 right-4 z-[65] opacity-30 hover:opacity-100 focus-within:opacity-100' : 'absolute top-3 right-3 z-30'
      } flex items-center gap-2 transition-opacity duration-200 no-print`}
    >
      {mode !== 'banner' && (
        <button
          type="button"
          onClick={handleReplay}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-white/20 text-amber-200 text-xs font-semibold backdrop-blur-sm cursor-pointer"
          title="Replay launch animation"
        >
          <RotateCcw className="size-3.5" />
          <span className="hidden sm:inline">Replay</span>
        </button>
      )}
      {tvMode && onToggleSound && (
        <button
          type="button"
          onClick={onToggleSound}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold backdrop-blur-sm cursor-pointer ${
            !soundEnabled
              ? 'bg-slate-900/80 border-white/20 text-slate-300'
              : audioBlocked
              ? 'bg-amber-500 border-amber-300 text-slate-950'
              : 'bg-slate-900/80 border-emerald-400/50 text-emerald-300'
          }`}
          title="Toggle ceremonial fanfare audio"
        >
          {soundEnabled ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
          <span className="hidden sm:inline">
            {!soundEnabled ? 'Muted' : audioBlocked ? 'Enable Audio' : 'Audio On'}
          </span>
        </button>
      )}
      {onCloseOverlay && (
        <button
          type="button"
          onClick={onCloseOverlay}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-white/20 text-white text-xs font-semibold backdrop-blur-sm cursor-pointer"
        >
          <X className="size-3.5" />
          <span className="hidden sm:inline">Close</span>
        </button>
      )}
      {tvMode && onExitTvMode && (
        <button
          type="button"
          onClick={onExitTvMode}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-white/20 text-white text-xs font-semibold backdrop-blur-sm cursor-pointer"
        >
          <Minimize2 className="size-3.5" />
          <span className="hidden sm:inline">Exit TV</span>
        </button>
      )}
    </div>
  );

  const outerClass = tvMode
    ? 'fixed inset-0 z-[52] w-full h-dvh overflow-hidden flex flex-col'
    : 'relative w-full min-h-[540px] rounded-2xl overflow-hidden flex flex-col border border-line shadow-lg';

  // ==================== MODE 1: PRE-MATCH STANDBY BANNER ====================
  if (mode === 'banner') {
    return (
      <div className={`${outerClass} bg-[#060911] text-white`}>
        {renderControls()}

        {bannerUrl ? (
          <div className="relative flex-1 w-full h-full flex items-center justify-center bg-[#060911] overflow-hidden">
            {/* Soft ambient blurred backdrop matching the uploaded poster */}
            <img
              src={bannerUrl}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-30 pointer-events-none"
            />
            <img
              src={bannerUrl}
              alt={bannerTitle || 'District Primary School Council Banner'}
              className="relative z-10 w-full h-full object-contain"
            />
            {(bannerTitle || bannerSubtitle) && (
              <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-6 sm:px-12 pt-16 pb-7 sm:pb-10 text-center">
                {bannerTitle && (
                  <h1 className="font-display text-2xl sm:text-4xl xl:text-5xl font-bold text-white tracking-tight">
                    {bannerTitle}
                  </h1>
                )}
                {bannerSubtitle && (
                  <p className="text-sm sm:text-lg xl:text-xl text-amber-200 mt-1.5 font-medium">
                    {bannerSubtitle}
                  </p>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Clean, dignified default slate before any banner image is uploaded */
          <div className="relative flex-1 w-full h-full flex flex-col items-center justify-center px-6 sm:px-12 text-center bg-gradient-to-br from-[#0B1220] via-[#121A2D] to-[#1D1107]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                background:
                  'radial-gradient(circle at 50% 42%, rgba(251, 191, 36, 0.45) 0%, rgba(234, 88, 12, 0.12) 38%, transparent 72%)',
              }}
            />
            <div className="relative z-10 max-w-4xl flex flex-col items-center space-y-6">
              {officialLogoUrl ? (
                <div className="size-32 sm:size-40 xl:size-48 rounded-full p-2.5 bg-white shadow-[0_0_60px_rgba(251,191,36,0.28)] ring-2 ring-amber-400/70 flex items-center justify-center overflow-hidden">
                  <img
                    src={officialLogoUrl}
                    alt="DPSC Official Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
              ) : (
                <CircleCrest className="size-28 sm:size-36 xl:size-44 ring-amber-400/80 bg-white shadow-[0_0_60px_rgba(251,191,36,0.28)]" />
              )}

              <div className="space-y-2.5">
                <p className="text-sm sm:text-base xl:text-lg font-semibold text-amber-300 tracking-wide">
                  District Primary School Council · North 24 Parganas
                </p>
                <h1 className="font-display text-3xl sm:text-5xl xl:text-6xl font-bold text-white leading-tight">
                  {bannerTitle || portalConfig.seasonLabel || '42nd Annual Sports Meet 2026'}
                </h1>
                <p className="text-base sm:text-xl text-slate-300 max-w-2xl mx-auto">
                  {bannerSubtitle || 'উত্তর ২৪ পরগণা জেলা প্রাথমিক বিদ্যালয় সংসদ · নর্থ ২৪ পরগণা'}
                </p>
              </div>
              <p className="text-sm sm:text-base font-mono text-amber-200/90 tracking-wide pt-2">
                {websiteUrl}
              </p>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== MODE 2 & 3: OFFICIAL LOGO LAUNCHING & SPORTS LOGO LAUNCHING ====================
  if (mode === 'official_logo_launch' || mode === 'sports_logo_launch') {
    const isSports = mode === 'sports_logo_launch';
    const logoUrl = isSports ? sportsLogoUrl : officialLogoUrl;
    const heading = isSports ? sportsLogoTitle : officialLogoTitle;
    const subtitle = isSports ? sportsLogoSubtitle : officialLogoSubtitle;
    const kicker = isSports ? 'Official Sports Logo Unveiling' : 'Official Logo Unveiling';
    const bengaliLine = isSports
      ? '৪২তম বার্ষিক জেলা প্রাথমিক বিদ্যালয় ক্রীড়া প্রতিযোগিতা ২০২৬'
      : 'উত্তর ২৪ পরগণা জেলা প্রাথমিক বিদ্যালয় সংসদ';

    return (
      <div
        key={effectiveBurstKey}
        className={`${outerClass} ${
          isSports
            ? 'bg-gradient-to-br from-[#1A0904] via-[#130C18] to-[#060911]'
            : 'bg-gradient-to-br from-[#060C1F] via-[#0B1530] to-[#1A1006]'
        } text-white`}
      >
        <FireworksConfettiCanvas burstKey={effectiveBurstKey} />
        {renderControls()}

        {/* Subtle rotating radial light beams */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 flex items-center justify-center overflow-hidden"
        >
          <div
            className="stage-rays-spin w-[160vmax] h-[160vmax] opacity-25"
            style={{
              background: isSports
                ? 'repeating-conic-gradient(from 0deg, rgba(249,115,22,0.22) 0deg 8deg, transparent 8deg 24deg)'
                : 'repeating-conic-gradient(from 0deg, rgba(251,191,36,0.22) 0deg 7deg, transparent 7deg 22deg)',
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background: isSports
                ? 'radial-gradient(circle at 50% 46%, rgba(249,115,22,0.26) 0%, rgba(19,12,24,0.45) 45%, #060911 82%)'
                : 'radial-gradient(circle at 50% 46%, rgba(251,191,36,0.24) 0%, rgba(11,21,48,0.5) 45%, #060C1F 82%)',
            }}
          />
        </div>

        {/* Center Ceremonial Unveiling Stage */}
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 sm:px-12 py-10 text-center">
          <p
            className={`stage-text-rise text-sm sm:text-base xl:text-lg font-semibold tracking-[0.14em] uppercase mb-7 ${
              isSports ? 'text-orange-300' : 'text-amber-300'
            }`}
          >
            {kicker}
          </p>

          {/* Expanding glow rings + illuminated logo medallion */}
          <div className="relative flex items-center justify-center mb-8 sm:mb-10">
            <div
              aria-hidden="true"
              className={`stage-ring-pulse absolute inset-0 rounded-full border-2 ${
                isSports ? 'border-orange-400/70' : 'border-amber-300/70'
              }`}
            />
            <div
              aria-hidden="true"
              className={`stage-ring-pulse absolute -inset-6 rounded-full border ${
                isSports ? 'border-amber-400/40' : 'border-amber-200/35'
              }`}
              style={{ animationDelay: '0.8s' }}
            />

            <div
              className={`stage-logo-unveil relative overflow-hidden ${
                tvMode
                  ? 'size-60 sm:size-72 xl:size-88'
                  : 'size-48 sm:size-60'
              } rounded-full p-5 sm:p-7 bg-gradient-to-b from-white via-[#FFFDF7] to-[#FEF3C7] ring-4 ${
                isSports
                  ? 'ring-orange-400 shadow-[0_0_90px_rgba(249,115,22,0.55),0_0_40px_rgba(251,191,36,0.35)]'
                  : 'ring-amber-400 shadow-[0_0_90px_rgba(251,191,36,0.5),0_0_40px_rgba(251,191,36,0.28)]'
              } flex items-center justify-center`}
            >
              {/* Luminous diagonal sheen sweep */}
              <div
                aria-hidden="true"
                className="stage-sheen-sweep pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/75 to-transparent"
              />
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={heading}
                  className="relative z-10 w-full h-full object-contain drop-shadow-sm"
                />
              ) : isSports ? (
                <Trophy className="relative z-10 size-28 sm:size-36 text-saffron" />
              ) : (
                <Award className="relative z-10 size-28 sm:size-36 text-amber-600" />
              )}
            </div>
          </div>

          <div className="max-w-4xl space-y-2.5 sm:space-y-3">
            <h1 className="stage-text-rise font-display text-3xl sm:text-5xl xl:text-6xl font-bold text-white leading-tight">
              {heading}
            </h1>
            <p
              className={`stage-text-rise-late text-lg sm:text-2xl xl:text-3xl font-medium ${
                isSports ? 'text-amber-200' : 'text-amber-200'
              }`}
            >
              {subtitle}
            </p>
            <p className="stage-text-rise-late text-base sm:text-xl text-slate-300 pt-1">
              {bengaliLine}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ==================== MODE 4: WEBSITE LAUNCHING (https://www.n24pgsdpsc.in) ====================
  return (
    <div
      key={effectiveBurstKey}
      className={`${outerClass} bg-gradient-to-br from-[#050B18] via-[#0B162C] to-[#1B0E05] text-white`}
    >
      {countdown === 0 && <FireworksConfettiCanvas burstKey={effectiveBurstKey} />}
      {renderControls()}

      {/* Atmospheric spotlight glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 44%, rgba(251,191,36,0.22) 0%, rgba(234,88,12,0.12) 32%, rgba(14,116,144,0.12) 55%, transparent 80%)',
        }}
      />

      {countdown > 0 ? (
        /* Theatrical 3 - 2 - 1 Website Launch Countdown */
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center">
          <p className="text-sm sm:text-lg xl:text-xl font-semibold tracking-[0.18em] uppercase text-amber-300 mb-6">
            Launching Official Website
          </p>
          <div
            key={countdown}
            className="stage-countdown-pop font-display text-[110px] sm:text-[180px] xl:text-[230px] font-bold leading-none text-white drop-shadow-[0_0_55px_rgba(251,191,36,0.65)] tabular-nums"
          >
            {countdown}
          </div>
          <p className="text-base sm:text-xl text-slate-300 mt-6">
            District Primary School Council · North 24 Parganas
          </p>
        </div>
      ) : (
        /* Grand Revealed Website URL Stage */
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 sm:px-12 py-10 text-center">
          <div className="stage-logo-unveil mb-6 sm:mb-8">
            {officialLogoUrl ? (
              <div className="size-24 sm:size-32 xl:size-36 rounded-full p-2.5 bg-white ring-2 ring-amber-400 shadow-[0_0_45px_rgba(251,191,36,0.45)] flex items-center justify-center overflow-hidden mx-auto">
                <img
                  src={officialLogoUrl}
                  alt="DPSC Official Logo"
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <CircleCrest className="size-24 sm:size-32 xl:size-36 ring-amber-400 bg-white shadow-[0_0_45px_rgba(251,191,36,0.45)] mx-auto" />
            )}
          </div>

          <p className="stage-text-rise text-sm sm:text-base xl:text-lg font-semibold uppercase tracking-[0.18em] text-amber-300 mb-3">
            Now Live · Official Portal
          </p>

          <h1 className="stage-text-rise font-display text-3xl sm:text-5xl xl:text-6xl font-bold text-white leading-tight max-w-4xl">
            {websiteTitle}
          </h1>

          <p className="stage-text-rise-late text-base sm:text-2xl text-slate-200 mt-2 max-w-3xl">
            {websiteSubtitle}
          </p>

          {/* Hero Luminous Website URL Showcase */}
          <div className="stage-text-rise-late mt-8 sm:mt-10 w-full max-w-4xl">
            <div className="stage-url-glow relative overflow-hidden rounded-2xl bg-[#0D1A33]/95 border-2 border-amber-400/80 px-6 sm:px-10 py-5 sm:py-7 inline-flex items-center justify-center gap-4 max-w-full">
              {/* Sweeping glass highlight */}
              <div
                aria-hidden="true"
                className="stage-sheen-sweep pointer-events-none absolute inset-y-0 w-1/4 bg-gradient-to-r from-transparent via-amber-200/25 to-transparent"
              />
              <Globe className="size-7 sm:size-10 xl:size-12 text-amber-400 shrink-0 relative z-10" />
              <span className="relative z-10 font-mono text-xl sm:text-4xl xl:text-5xl font-bold text-white tracking-tight break-all sm:break-normal">
                {websiteUrl}
              </span>
            </div>
          </div>

          <p className="stage-text-rise-late text-sm sm:text-lg text-amber-200/90 mt-6">
            উত্তর ২৪ পরগণা জেলা প্রাথমিক বিদ্যালয় সংসদ · অফিসিয়াল ওয়েবসাইট শুভ উদ্বোধন
          </p>
        </div>
      )}
    </div>
  );
}
