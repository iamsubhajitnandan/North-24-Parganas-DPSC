import { useEffect, useRef } from 'react';

interface FireworkRocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  decay: number;
  color: string;
  kind: 'spark' | 'confetti';
  rotation: number;
  spin: number;
}

const CELEBRATION_COLORS = [
  '#fbbf24', // Marigold Gold
  '#f97316', // Radiant Saffron
  '#fde68a', // Pale Champagne Gold
  '#ffffff', // Crisp Alabaster
  '#34d399', // Victory Emerald
  '#fb7185', // Crimson Rose
];

/**
 * Lightweight HTML5 Canvas celebratory cracking fireworks + golden confetti burst overlay.
 * Automatically fades out after ~6.5 seconds and honors prefers-reduced-motion.
 */
export function FireworksConfettiCanvas({ burstKey }: { burstKey: string | number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const rockets: FireworkRocket[] = [];
    const particles: SparkParticle[] = [];

    const spawnBurst = (cx: number, cy: number, count = 46) => {
      const baseColor = CELEBRATION_COLORS[Math.floor(Math.random() * CELEBRATION_COLORS.length)];
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
        const speed = 2.2 + Math.random() * 5.8;
        const useConfetti = i % 3 === 0;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.8,
          size: useConfetti ? 4 + Math.random() * 4 : 2 + Math.random() * 2.2,
          alpha: 1,
          decay: useConfetti ? 0.0085 + Math.random() * 0.005 : 0.013 + Math.random() * 0.01,
          color: Math.random() < 0.55 ? baseColor : CELEBRATION_COLORS[Math.floor(Math.random() * CELEBRATION_COLORS.length)],
          kind: useConfetti ? 'confetti' : 'spark',
          rotation: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 0.22,
        });
      }
    };

    const launchRocket = () => {
      const startX = width * (0.14 + Math.random() * 0.72);
      rockets.push({
        x: startX,
        y: height + 10,
        vx: (Math.random() - 0.5) * 2.1,
        vy: -(8.8 + Math.random() * 3.8),
        targetY: height * (0.16 + Math.random() * 0.34),
        color: CELEBRATION_COLORS[Math.floor(Math.random() * CELEBRATION_COLORS.length)],
      });
    };

    // Immediate opening grand bursts left, center, and right
    spawnBurst(width * 0.24, height * 0.28, 42);
    spawnBurst(width * 0.5, height * 0.22, 54);
    spawnBurst(width * 0.76, height * 0.28, 42);

    // Gentle top confetti shower
    for (let i = 0; i < 65; i++) {
      particles.push({
        x: Math.random() * width,
        y: -20 - Math.random() * 140,
        vx: (Math.random() - 0.5) * 2.4,
        vy: 1.6 + Math.random() * 2.6,
        size: 5 + Math.random() * 4.5,
        alpha: 0.95,
        decay: 0.0042 + Math.random() * 0.003,
        color: CELEBRATION_COLORS[i % CELEBRATION_COLORS.length],
        kind: 'confetti',
        rotation: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.16,
      });
    }

    const startTime = performance.now();
    let nextLaunchAt = startTime + 450;
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      ctx.clearRect(0, 0, width, height);

      if (elapsed < 5200 && now >= nextLaunchAt) {
        launchRocket();
        if (Math.random() < 0.45) launchRocket();
        nextLaunchAt = now + 520 + Math.random() * 520;
      }

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.x += r.vx;
        r.y += r.vy;
        r.vy += 0.12;

        ctx.save();
        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = r.color;
        ctx.fill();
        ctx.restore();

        if (r.y <= r.targetY || r.vy >= -0.8) {
          spawnBurst(r.x, r.y, 44);
          rockets.splice(i, 1);
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.985;
        p.vy = p.kind === 'confetti' ? p.vy + 0.055 : p.vy + 0.085;
        p.alpha -= p.decay;
        p.rotation += p.spin;

        if (p.alpha <= 0.02 || p.y > height + 30) {
          particles.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.fillStyle = p.color;

        if (p.kind === 'confetti') {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.62);
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (elapsed < 7200 || particles.length > 0 || rockets.length > 0) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      ctx.clearRect(0, 0, width, height);
    };
  }, [burstKey]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-[60] pointer-events-none"
    />
  );
}
