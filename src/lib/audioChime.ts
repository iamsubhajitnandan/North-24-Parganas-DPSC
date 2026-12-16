let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export async function unlockVenueAudio(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  return ctx.state === 'running';
}

export function isVenueAudioUnlocked(): boolean {
  if (!sharedAudioCtx) return false;
  return sharedAudioCtx.state === 'running';
}

/**
 * Plays a subtle, warm two-tone stadium PA chime using Web Audio API.
 * Uses zero external sound files and respects browser autoplay restrictions safely.
 */
export async function playCallingDeskChime(isFinalCall = false): Promise<'played' | 'blocked' | 'unsupported'> {
  const ctx = getAudioContext();
  if (!ctx) return 'unsupported';

  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return 'blocked';
    }
  }

  if (ctx.state !== 'running') {
    return 'blocked';
  }

  try {
    const now = ctx.currentTime;
    const notes = isFinalCall
      ? [
          { freq: 783.99, start: 0, duration: 0.24 }, // G5
          { freq: 1046.5, start: 0.16, duration: 0.34 }, // C6
          { freq: 1318.5, start: 0.34, duration: 0.45 }, // E6
        ]
      : [
          { freq: 783.99, start: 0, duration: 0.28 }, // G5
          { freq: 1046.5, start: 0.18, duration: 0.48 }, // C6
        ];

    notes.forEach((n) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);

      gain.gain.setValueAtTime(0.0001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(0.11, now + n.start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.duration + 0.03);
    });

    return 'played';
  } catch {
    return 'blocked';
  }
}
