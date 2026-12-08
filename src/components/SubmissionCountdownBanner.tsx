import { useEffect, useState } from 'react';
import { ArrowRight, Clock, UserPlus } from 'lucide-react';
import {
  DEFAULT_SUBMISSION_DEADLINE_ISO,
  DEFAULT_SUBMISSION_DEADLINE_LABEL,
} from '../data/defaults';
import type { AppRoute, PanchayatId } from '../types/sports';

interface TimeRemaining {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
}

function computeTimeRemaining(targetMs: number, nowMs: number): TimeRemaining {
  if (!Number.isFinite(targetMs)) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds, expired: false };
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function SubmissionCountdownBanner({
  registrationOpen,
  deadlineIso,
  deadlineLabel,
  onNavigate,
}: {
  registrationOpen: boolean;
  deadlineIso?: string;
  deadlineLabel?: string;
  onNavigate: (route: AppRoute, refCode?: string, panchayatId?: PanchayatId, loginMode?: 'admin' | 'si') => void;
}) {
  const effectiveIso = (deadlineIso || DEFAULT_SUBMISSION_DEADLINE_ISO).trim() || DEFAULT_SUBMISSION_DEADLINE_ISO;
  const effectiveLabel = (deadlineLabel || DEFAULT_SUBMISSION_DEADLINE_LABEL).trim() || DEFAULT_SUBMISSION_DEADLINE_LABEL;
  const parsedMs = new Date(effectiveIso).getTime();
  const targetMs = Number.isFinite(parsedMs) ? parsedMs : new Date(DEFAULT_SUBMISSION_DEADLINE_ISO).getTime();

  const [remaining, setRemaining] = useState<TimeRemaining>(() =>
    computeTimeRemaining(targetMs, Date.now())
  );

  useEffect(() => {
    const tick = () => {
      setRemaining(computeTimeRemaining(targetMs, Date.now()));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [targetMs]);

  const handleOpenEntry = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    onNavigate('register');
  };

  return (
    <section
      aria-label="Sub-Division Co-Ordinator Participant Entry and Submission Countdown"
      className="bg-gradient-to-r from-[#180B04] via-[#261207] to-[#431407] text-white border-b-2 border-saffron shadow-sm"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-3.5 sm:py-4">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
          {/* Left: Deadline & Sub-Division Entry Headline */}
          <div className="flex items-start gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-saffron/20 border border-saffron/40 text-gold shrink-0 mt-0.5">
              <Clock className="size-5" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-gold">
                Sub-Division Co-Ordinator Participant Entry · Cutoff: {effectiveLabel}
              </p>
              <p className="font-display text-sm sm:text-base font-extrabold text-white leading-snug">
                {remaining.expired
                  ? `Submission Deadline Reached (${effectiveLabel})`
                  : `Last Date & Time for Sub-Division Submission: ${effectiveLabel}`}
              </p>
              <p className="text-[11px] sm:text-xs text-white/75 leading-snug">
                উত্তর ২৪ পরগনা জেলা ৪২তম বার্ষিক ক্রীড়া ২০২৬ — মহকুমা কো-অর্ডিনেটর দ্বারা প্রতিযোগীদের নাম জমা দেওয়ার শেষ সময় — {effectiveLabel}
              </p>
            </div>
          </div>

          {/* Center & Right: Live Countdown + Direct Entry Link */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
            {/* Live Countdown Tiles */}
            <div
              className="grid grid-cols-4 gap-1.5 sm:gap-2"
              role="timer"
              aria-live="off"
              aria-label={`Time remaining: ${remaining.days} days, ${remaining.hours} hours, ${remaining.minutes} minutes, ${remaining.seconds} seconds`}
            >
              {[
                { label: 'Days', value: remaining.days },
                { label: 'Hours', value: remaining.hours },
                { label: 'Mins', value: remaining.minutes },
                { label: 'Secs', value: remaining.seconds },
              ].map((unit) => (
                <div
                  key={unit.label}
                  className="min-w-[54px] sm:min-w-[60px] rounded-xl bg-black/35 border border-white/15 px-2 py-1.5 text-center"
                >
                  <span className="block font-mono text-lg sm:text-xl font-extrabold text-gold leading-none tabular-nums">
                    {pad2(unit.value)}
                  </span>
                  <span className="block text-[9px] font-bold uppercase tracking-wider text-white/70 mt-1">
                    {unit.label}
                  </span>
                </div>
              ))}
            </div>

            {/* Prominent Direct Link for Participant Entry */}
            <a
              href="#register"
              onClick={handleOpenEntry}
              className="inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-3 rounded-xl bg-saffron hover:bg-saffron-hover text-white font-bold text-xs sm:text-sm shadow-[0_6px_18px_rgba(234,88,12,0.35)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="size-4 text-white shrink-0" />
              <span>
                {registrationOpen
                  ? 'Sub-Division Entry'
                  : 'Entry Portal'}
              </span>
              <ArrowRight className="size-4 shrink-0" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
