import { useMemo, useState } from 'react';
import { Award, Maximize2, Megaphone, Sparkles } from 'lucide-react';
import type { GuestWelcomeConfig, LiveTickerNotice } from '../types/sports';

interface TickerItem {
  id: string;
  type: 'info' | 'urgent' | 'guest';
  message: string;
  photoUrl?: string;
  isGuestMinimized?: boolean;
}

function SafeCircularBadge({
  src,
  alt,
  type,
  tvMode,
}: {
  src?: string;
  alt: string;
  type: TickerItem['type'];
  tvMode: boolean;
}) {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${
          tvMode ? 'size-9 xl:size-10' : 'size-7'
        } rounded-full object-cover border border-amber-300/80 bg-white shrink-0`}
      />
    );
  }

  if (type === 'guest') {
    return (
      <span
        className={`${
          tvMode ? 'size-9 xl:size-10' : 'size-7'
        } rounded-full bg-amber-400/20 border border-amber-400/60 flex items-center justify-center text-amber-300 shrink-0`}
      >
        <Award className={tvMode ? 'size-5' : 'size-3.5'} />
      </span>
    );
  }

  return null;
}

export function LiveTickerBar({
  notices,
  minimizedGuest,
  onRestoreGuest,
  tvMode = false,
}: {
  notices: LiveTickerNotice[];
  minimizedGuest?: GuestWelcomeConfig | null;
  onRestoreGuest?: () => void;
  tvMode?: boolean;
}) {
  const items = useMemo<TickerItem[]>(() => {
    const list: TickerItem[] = [];

    if (minimizedGuest?.isActive) {
      const designationText = minimizedGuest.designation ? ` (${minimizedGuest.designation})` : '';
      list.push({
        id: '__minimized_guest__',
        type: 'guest',
        message: `${minimizedGuest.welcomeMessage} — ${minimizedGuest.guestName}${designationText}`,
        photoUrl: minimizedGuest.photoUrl || undefined,
        isGuestMinimized: true,
      });
    }

    notices.forEach((n) => {
      list.push({
        id: n.id,
        type: n.type,
        message: n.message,
        photoUrl: n.photoUrl || undefined,
      });
    });

    return list;
  }, [notices, minimizedGuest]);

  const animationSeconds = useMemo(() => {
    const totalChars = items.reduce((sum, item) => sum + item.message.length + 18, 0);
    return Math.max(20, Math.min(75, Math.round(totalChars * 0.24)));
  }, [items]);

  if (items.length === 0) return null;

  const renderTrackPass = (passKey: string, ariaHidden = false) => (
    <div key={passKey} aria-hidden={ariaHidden} className="inline-flex items-center gap-10 pr-10 shrink-0">
      {items.map((item) => {
        const badgeLabel =
          item.type === 'urgent'
            ? 'URGENT'
            : item.type === 'guest'
            ? 'GUEST OF HONOR'
            : 'LIVE NOTICE';
        const tagClasses =
          item.type === 'urgent'
            ? 'bg-red-600 text-white'
            : item.type === 'guest'
            ? 'bg-amber-400 text-slate-950'
            : 'bg-orange-500 text-white';

        return (
          <div key={`${passKey}-${item.id}`} className="inline-flex items-center gap-3 shrink-0">
            <span
              className={`px-2 py-0.5 rounded text-[10px] ${
                tvMode ? 'xl:text-xs px-2.5 py-1' : ''
              } font-extrabold uppercase tracking-wider shrink-0 ${tagClasses}`}
            >
              {badgeLabel}
            </span>

            <SafeCircularBadge src={item.photoUrl} alt={badgeLabel} type={item.type} tvMode={tvMode} />

            <span
              className={`${
                tvMode
                  ? 'text-lg xl:text-2xl font-bold text-amber-50'
                  : 'text-xs sm:text-sm font-semibold text-amber-50'
              } whitespace-nowrap`}
            >
              {item.message}
            </span>

            {item.isGuestMinimized && onRestoreGuest && !ariaHidden && (
              <button
                type="button"
                onClick={onRestoreGuest}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-300/60 bg-amber-500/20 text-amber-200 hover:bg-amber-400/30 text-[11px] font-bold cursor-pointer shrink-0"
              >
                <Maximize2 className="size-3" />
                Spotlight
              </button>
            )}

            <span className="text-amber-400/70 pl-4 font-bold" aria-hidden="true">
              ✦
            </span>
          </div>
        );
      })}
    </div>
  );

  return (
    <aside
      aria-label="Live Venue Scrolling Announcements"
      className={
        tvMode
          ? 'w-full bg-[#160B04] border-t-2 border-amber-400/80 text-white flex items-center shrink-0 overflow-hidden'
          : 'fixed bottom-0 inset-x-0 z-40 bg-[#1B0D05]/95 backdrop-blur-md border-t-2 border-saffron text-white shadow-[0_-8px_28px_rgba(24,11,4,0.28)] flex items-center overflow-hidden no-print'
      }
    >
      {/* Left Fixed Anchor Label */}
      <div
        className={`flex items-center gap-2 bg-saffron text-white font-display font-extrabold uppercase tracking-wider shrink-0 z-10 ${
          tvMode ? 'px-5 xl:px-6 py-3.5 text-sm xl:text-base' : 'px-3.5 sm:px-4 py-3 text-xs'
        }`}
      >
        {items.some((i) => i.type === 'guest') ? (
          <Sparkles className={tvMode ? 'size-5 shrink-0' : 'size-3.5 shrink-0'} />
        ) : (
          <Megaphone className={tvMode ? 'size-5 shrink-0' : 'size-3.5 shrink-0'} />
        )}
        <span className="hidden sm:inline">Live Desk</span>
      </div>

      {/* Continuous Side-to-Side Marquee Container */}
      <div
        className={`notice-marquee-container flex-1 min-w-0 overflow-hidden flex items-center ${
          tvMode ? 'py-2.5' : 'py-2'
        }`}
      >
        <div
          className="notice-marquee-track items-center"
          style={{ animationDuration: `${animationSeconds}s` }}
        >
          {renderTrackPass('pass-1', false)}
          {renderTrackPass('pass-2', true)}
        </div>
      </div>

      {minimizedGuest?.isActive && onRestoreGuest && (
        <button
          type="button"
          onClick={onRestoreGuest}
          className={`shrink-0 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
            tvMode ? 'px-4 xl:px-5 py-3.5 text-xs xl:text-sm' : 'px-3 py-3 text-xs'
          }`}
          title="Re-open Guest of Honor Welcome Spotlight"
        >
          <Award className="size-4 shrink-0" />
          <span className="hidden md:inline">Guest Spotlight</span>
        </button>
      )}
    </aside>
  );
}
