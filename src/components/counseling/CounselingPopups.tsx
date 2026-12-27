import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Award, BellRing, CheckCircle2, Sparkles, X } from 'lucide-react';

export interface ForwardedAlertPayload {
  id: string;
  sl: number;
  name: string;
  verifiedByName: string;
  at: string;
}

export interface AppointmentCelebrationPayload {
  id: string;
  sl: number;
  name: string;
  schoolName: string;
  circle: string;
  at: string;
}

const POPUP_DURATION_MS = 3000;

/**
 * Big 3-second pop-up displayed on the Appointment Desk whenever Verification Desk
 * forwards a verified candidate. Includes "Take Action" and "Close" buttons and an
 * animated 3-second auto-dismiss bar.
 */
export function ForwardedCandidatePopup({
  alert,
  onTakeAction,
  onClose,
}: {
  alert: ForwardedAlertPayload | null;
  onTakeAction: (sl: number) => void;
  onClose: () => void;
}) {
  const [progress, setProgress] = useState(100);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!alert) return;
    setProgress(100);
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const pct = Math.max(0, 100 - (elapsed / POPUP_DURATION_MS) * 100);
      setProgress(pct);
      if (elapsed < POPUP_DURATION_MS) {
        rafId = requestAnimationFrame(tick);
      } else {
        onCloseRef.current();
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [alert]);

  if (!alert) return null;

  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      aria-label="Candidate Forwarded from Verification Desk"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
    >
      <div className="w-full max-w-xl rounded-3xl bg-white border-4 border-emerald-500 shadow-2xl overflow-hidden animate-[popupEnter_180ms_ease-out]">
        <div className="bg-gradient-to-r from-emerald-700 via-emerald-600 to-teal-600 px-6 py-4 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-11 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
              <BellRing className="size-6 text-amber-300 animate-bounce" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-widest text-emerald-100">
                Verification Complete · Forwarded Now
              </p>
              <h2 className="text-xl font-extrabold leading-tight truncate">
                New Candidate Ready at Desk
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notification"
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-200 p-5 flex items-center gap-4">
            <div className="px-4 py-3 rounded-xl bg-slate-950 text-amber-300 font-mono text-2xl font-extrabold tabular-nums shrink-0">
              SL {String(alert.sl).padStart(2, '0')}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                Candidate Name
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold text-slate-950 leading-tight break-words">
                {alert.name}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-sm text-slate-700 font-semibold">
            <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
              <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
              Forwarded by: <strong className="text-slate-950 truncate">{alert.verifiedByName || 'Verification Desk'}</strong>
            </span>
            <span className="text-xs font-mono text-slate-500 shrink-0">
              Auto-close {Math.max(1, Math.ceil((progress / 100) * 3))}s
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <button
              type="button"
              onClick={() => onTakeAction(alert.sl)}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-base font-extrabold shadow-md cursor-pointer"
            >
              Take Action
              <ArrowRight className="size-5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-3.5 rounded-xl border-2 border-slate-300 hover:bg-slate-100 text-slate-800 text-base font-extrabold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        {/* Animated 3-second countdown bar */}
        <div className="h-2 w-full bg-slate-200 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-amber-400 via-orange-500 to-emerald-600"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <style>{`
        @keyframes popupEnter {
          0% { transform: scale(0.88); opacity: 0; }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>
    </div>
  );
}

interface FireworkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  alpha: number;
  decay: number;
}

const FIREWORK_COLORS = [
  '#fbbf24', // amber gold
  '#f97316', // saffron orange
  '#34d399', // emerald
  '#38bdf8', // sky
  '#fb7185', // rose
  '#fde047', // bright yellow
  '#c084fc', // violet
  '#ffffff', // sparkle white
];

/**
 * Full-screen 3-second celebratory TV overlay displayed when Appointment Desk issues
 * an Appointment Letter with a school. Renders crisp 60fps canvas fireworks/crackers,
 * huge Candidate Name and School Name, and auto-closes within 3 seconds.
 */
export function AppointmentCelebrationOverlay({
  celebration,
  onClose,
}: {
  celebration: AppointmentCelebrationPayload | null;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [progress, setProgress] = useState(100);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!celebration) return;
    setProgress(100);
    const start = performance.now();
    const canvas = canvasRef.current;
    const ctx = canvas ? canvas.getContext('2d') : null;
    const particles: FireworkParticle[] = [];

    const resize = () => {
      if (!canvas) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const spawnBurst = (cx: number, cy: number, count = 48) => {
      const primaryColor = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
      const secondaryColor = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
        const speed = 2.5 + Math.random() * 6.5;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.5,
          color: i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? primaryColor : secondaryColor,
          size: 2.5 + Math.random() * 3.8,
          alpha: 1,
          decay: 0.011 + Math.random() * 0.014,
        });
      }
    };

    // Launch staggered cracker/firework bursts immediately and across the 3 seconds
    const w = window.innerWidth;
    const h = window.innerHeight;
    const burstSchedule: Array<{ delay: number; x: number; y: number; count: number; fired?: boolean }> = [
      { delay: 0, x: w * 0.2, y: h * 0.28, count: 56 },
      { delay: 80, x: w * 0.8, y: h * 0.26, count: 56 },
      { delay: 320, x: w * 0.5, y: h * 0.18, count: 64 },
      { delay: 650, x: w * 0.15, y: h * 0.62, count: 48 },
      { delay: 780, x: w * 0.85, y: h * 0.58, count: 48 },
      { delay: 1100, x: w * 0.34, y: h * 0.24, count: 52 },
      { delay: 1300, x: w * 0.68, y: h * 0.25, count: 52 },
      { delay: 1650, x: w * 0.22, y: h * 0.45, count: 48 },
      { delay: 1850, x: w * 0.78, y: h * 0.42, count: 48 },
      { delay: 2150, x: w * 0.5, y: h * 0.2, count: 56 },
    ];

    let rafId = 0;
    const animate = (now: number) => {
      const elapsed = now - start;
      const pct = Math.max(0, 100 - (elapsed / POPUP_DURATION_MS) * 100);
      setProgress(pct);

      for (const b of burstSchedule) {
        if (!b.fired && elapsed >= b.delay) {
          b.fired = true;
          spawnBurst(b.x, b.y, b.count);
        }
      }

      if (ctx && canvas) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.085; // gravity
          p.vx *= 0.985; // drag
          p.vy *= 0.985;
          p.alpha -= p.decay;

          if (p.alpha <= 0) {
            particles.splice(i, 1);
            continue;
          }

          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      if (elapsed < POPUP_DURATION_MS) {
        rafId = requestAnimationFrame(animate);
      } else {
        onCloseRef.current();
      }
    };

    rafId = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [celebration]);

  if (!celebration) return null;

  return (
    <div
      role="status"
      aria-live="assertive"
      aria-label="Appointment Issued Celebration"
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 sm:p-8 bg-slate-950/88 backdrop-blur-sm overflow-hidden"
    >
      {/* 60fps Fireworks / Crackers Canvas */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none fixed inset-0 w-full h-full"
      />

      {/* Ambient radial celebration glow */}
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_center,rgba(251,191,36,0.22),transparent_60%)]" />

      {/* Main TV Celebration Card */}
      <div className="relative z-10 w-full max-w-5xl rounded-3xl border-4 border-amber-400 bg-gradient-to-br from-slate-950 via-emerald-950 to-slate-950 text-white shadow-[0_0_90px_rgba(251,191,36,0.45)] overflow-hidden animate-[celebratePop_260ms_cubic-bezier(0.22,1,0.36,1)]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss celebration"
          className="absolute top-4 right-4 z-20 p-2 rounded-full bg-white/10 hover:bg-white/25 text-white cursor-pointer"
        >
          <X className="size-6" />
        </button>

        <div className="px-6 sm:px-12 py-8 sm:py-12 text-center space-y-5 sm:space-y-7">
          <div className="inline-flex items-center gap-2.5 px-5 py-2 rounded-full bg-amber-400 text-slate-950 text-xs sm:text-lg font-extrabold uppercase tracking-widest shadow-lg">
            <Sparkles className="size-5 sm:size-6" />
            Appointment Letter Issued
            <Award className="size-5 sm:size-6" />
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-3 flex-wrap justify-center">
              <span className="px-4 py-1.5 rounded-xl bg-orange-600 text-white font-mono text-lg sm:text-3xl font-extrabold tabular-nums">
                SL {String(celebration.sl).padStart(2, '0')}
              </span>
              <span className="text-sm sm:text-xl font-bold uppercase tracking-widest text-amber-300">
                Congratulations!
              </span>
            </div>
            <h2 className="text-[clamp(28px,min(4.8vw,8vh),76px)] leading-[1.06] font-extrabold text-white uppercase tracking-tight break-words text-balance drop-shadow-lg">
              {celebration.name}
            </h2>
          </div>

          <div className="mx-auto max-w-4xl rounded-2xl border-2 border-emerald-400/80 bg-emerald-950/75 px-5 sm:px-10 py-5 sm:py-7 shadow-inner">
            <p className="text-xs sm:text-lg font-bold uppercase tracking-widest text-emerald-300 mb-2">
              Allotted School
            </p>
            <p className="text-[clamp(22px,min(3.6vw,6vh),60px)] leading-[1.1] font-extrabold text-amber-300 uppercase break-words text-balance">
              {celebration.schoolName}
            </p>
            {celebration.circle && (
              <p className="mt-2 text-sm sm:text-2xl font-bold text-emerald-200 uppercase tracking-wide">
                Circle: {celebration.circle}
              </p>
            )}
          </div>
        </div>

        {/* 3-second auto-close progress bar */}
        <div className="h-2.5 w-full bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-amber-300 via-orange-500 to-emerald-400"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <style>{`
        @keyframes celebratePop {
          0% { transform: scale(0.8); opacity: 0; }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>
    </div>
  );
}
