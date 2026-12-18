import { useEffect, useState } from 'react';
import { Award, Minimize2, Sparkles, X } from 'lucide-react';
import type { GuestWelcomeConfig } from '../types/sports';
import { FireworksConfettiCanvas } from './FireworksConfettiCanvas';

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'DG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function GuestWelcomeSpotlight({
  guestWelcome,
  burstKey,
  autoMinimizeSeconds = 18,
  tvMode = false,
  onMinimizeToTicker,
  onDismiss,
}: {
  guestWelcome: GuestWelcomeConfig;
  burstKey: number;
  autoMinimizeSeconds?: number;
  tvMode?: boolean;
  onMinimizeToTicker: () => void;
  onDismiss: () => void;
}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const [countdown, setCountdown] = useState(autoMinimizeSeconds);

  const isAutoMinimize = guestWelcome.displayMode !== 'pinned';

  useEffect(() => {
    setPhotoFailed(false);
    setCountdown(autoMinimizeSeconds);
  }, [burstKey, autoMinimizeSeconds, guestWelcome.photoUrl]);

  useEffect(() => {
    if (!isAutoMinimize) return;
    if (countdown <= 0) {
      onMinimizeToTicker();
      return;
    }
    const timer = window.setTimeout(() => {
      setCountdown((c) => c - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [isAutoMinimize, countdown, onMinimizeToTicker]);

  return (
    <>
      <FireworksConfettiCanvas burstKey={burstKey} />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="guest-welcome-spotlight-name"
        className="fixed inset-0 z-[55] flex items-center justify-center p-4 sm:p-8 bg-[#120703]/85 backdrop-blur-md no-print"
      >
        <div
          className={`relative w-full ${
            tvMode ? 'max-w-5xl p-8 xl:p-12' : 'max-w-2xl p-6 sm:p-9'
          } rounded-3xl bg-gradient-to-br from-[#2B1306] via-[#1C0C04] to-[#120703] border-2 border-amber-400/90 shadow-[0_28px_90px_rgba(251,191,36,0.28)] text-center text-amber-50 overflow-hidden`}
        >
          {/* Decorative Corner Accents */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-3 rounded-2xl border border-amber-300/30"
          />

          {/* Top Controls */}
          <div className="relative z-10 flex items-center justify-between gap-3 mb-5 sm:mb-7">
            <div className="inline-flex items-center gap-2 text-amber-300 font-display text-xs sm:text-sm font-extrabold uppercase tracking-[0.16em]">
              <Sparkles className="size-4 text-amber-400 shrink-0" />
              <span>North 24 Parganas DPSC · Protocol Welcome</span>
            </div>

            <div className="flex items-center gap-2">
              {isAutoMinimize && (
                <span className="font-mono text-xs text-amber-200/90 tabular-nums">
                  Ticker in {countdown}s
                </span>
              )}
              <button
                type="button"
                onClick={onMinimizeToTicker}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300/40 bg-amber-400/15 hover:bg-amber-400/25 text-amber-100 text-xs font-bold cursor-pointer"
                title="Minimize into scrolling marquee ticker"
              >
                <Minimize2 className="size-3.5" />
                <span>Minimize</span>
              </button>
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Close Guest Welcome Banner"
                className="p-1.5 rounded-lg border border-white/15 bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>

          {/* Framed Portrait or Monogram Crest Fallback */}
          <div className="relative z-10 flex flex-col items-center space-y-5">
            <div className="relative">
              {guestWelcome.photoUrl && !photoFailed ? (
                <img
                  src={guestWelcome.photoUrl}
                  alt={guestWelcome.guestName}
                  referrerPolicy="no-referrer"
                  onError={() => setPhotoFailed(true)}
                  className={`${
                    tvMode ? 'size-44 xl:size-56' : 'size-32 sm:size-40'
                  } rounded-full object-cover ring-4 ring-amber-400 shadow-[0_0_45px_rgba(251,191,36,0.4)] bg-white`}
                />
              ) : (
                <div
                  className={`${
                    tvMode ? 'size-44 xl:size-56' : 'size-32 sm:size-40'
                  } rounded-full ring-4 ring-amber-400 shadow-[0_0_45px_rgba(251,191,36,0.35)] bg-gradient-to-br from-saffron to-amber-600 flex flex-col items-center justify-center text-white`}
                >
                  <Award className={tvMode ? 'size-12 mb-1 text-amber-100' : 'size-8 mb-1 text-amber-100'} />
                  <span className={`font-display font-extrabold tracking-tight ${tvMode ? 'text-4xl xl:text-5xl' : 'text-2xl sm:text-3xl'}`}>
                    {getInitials(guestWelcome.guestName)}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-2 sm:space-y-3 max-w-3xl">
              <p
                className={`font-display font-bold text-amber-300 ${
                  tvMode ? 'text-xl xl:text-2xl' : 'text-sm sm:text-base'
                }`}
              >
                {guestWelcome.welcomeMessage}
              </p>

              <h2
                id="guest-welcome-spotlight-name"
                className={`font-display font-extrabold text-white tracking-tight leading-tight ${
                  tvMode ? 'text-4xl sm:text-5xl xl:text-6xl' : 'text-2xl sm:text-4xl'
                }`}
              >
                {guestWelcome.guestName}
              </h2>

              {guestWelcome.designation && (
                <p
                  className={`font-semibold text-amber-100/95 ${
                    tvMode ? 'text-2xl xl:text-3xl' : 'text-base sm:text-xl'
                  }`}
                >
                  {guestWelcome.designation}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
