const SOUND_PREF_KEY = 'duokas_sound_enabled';

let audioCtx: AudioContext | null = null;

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function ensureAudioContext(): AudioContext | null {
  const Ctor = getAudioContextClass();
  if (!Ctor) return null;
  if (!audioCtx || audioCtx.state === 'closed') {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {
      // Ignore autoplay restriction failures
    });
  }
  return audioCtx;
}

export function isSoundEnabled(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_PREF_KEY);
    if (raw === 'false') return false;
  } catch {
    // ignore
  }
  return true;
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREF_KEY, String(enabled));
  } catch {
    // ignore
  }
}

/**
 * Call synchronously inside user click/submit handlers before async Firestore calls
 * so mobile browsers unlock AudioContext for playback once the write resolves.
 */
export function primeAudio(): void {
  if (!isSoundEnabled()) return;
  try {
    ensureAudioContext();
  } catch {
    // ignore
  }
}

interface ToneStep {
  freq: number;
  startOffset: number;
  duration: number;
  gain: number;
  type?: OscillatorType;
}

function playSequence(steps: ToneStep[]): void {
  if (!isSoundEnabled()) return;
  try {
    const ctx = ensureAudioContext();
    if (!ctx) return;

    const baseTime = ctx.currentTime + 0.015;
    for (const step of steps) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = step.type ?? 'triangle';
      osc.frequency.setValueAtTime(step.freq, baseTime + step.startOffset);

      const t0 = baseTime + step.startOffset;
      const tEnd = t0 + step.duration;

      gainNode.gain.setValueAtTime(0.0001, t0);
      gainNode.gain.linearRampToValueAtTime(step.gain, t0 + 0.015);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, tEnd);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(t0);
      osc.stop(tEnd + 0.02);
    }
  } catch {
    // Ignore audio synthesis errors silently
  }
}

/** Crisp double-coin chime when adding income / wallet balance */
export function playWalletIncomeSound(): void {
  playSequence([
    { freq: 587.33, startOffset: 0, duration: 0.14, gain: 0.12, type: 'sine' }, // D5
    { freq: 880, startOffset: 0.085, duration: 0.24, gain: 0.14, type: 'sine' }, // A5
    { freq: 1174.66, startOffset: 0.17, duration: 0.32, gain: 0.11, type: 'triangle' }, // D6
  ]);
}

/** Bright uplifting shimmer chime when depositing into shared or personal savings */
export function playSavingsDepositSound(): void {
  playSequence([
    { freq: 523.25, startOffset: 0, duration: 0.13, gain: 0.11, type: 'triangle' }, // C5
    { freq: 659.25, startOffset: 0.075, duration: 0.15, gain: 0.12, type: 'triangle' }, // E5
    { freq: 783.99, startOffset: 0.15, duration: 0.2, gain: 0.13, type: 'sine' }, // G5
    { freq: 1046.5, startOffset: 0.22, duration: 0.34, gain: 0.12, type: 'sine' }, // C6
  ]);
}

/** Warm returning chime when withdrawing from personal savings back into wallet */
export function playSavingsWithdrawSound(): void {
  playSequence([
    { freq: 659.25, startOffset: 0, duration: 0.14, gain: 0.11, type: 'sine' }, // E5
    { freq: 783.99, startOffset: 0.09, duration: 0.26, gain: 0.12, type: 'triangle' }, // G5
  ]);
}

/** Celebratory fanfare when reaching 100% of a savings target */
export function playGoalCompleteSound(): void {
  playSequence([
    { freq: 523.25, startOffset: 0, duration: 0.13, gain: 0.12, type: 'triangle' }, // C5
    { freq: 659.25, startOffset: 0.08, duration: 0.14, gain: 0.13, type: 'triangle' }, // E5
    { freq: 783.99, startOffset: 0.16, duration: 0.15, gain: 0.14, type: 'sine' }, // G5
    { freq: 1046.5, startOffset: 0.24, duration: 0.22, gain: 0.15, type: 'sine' }, // C6
    { freq: 1318.51, startOffset: 0.34, duration: 0.44, gain: 0.12, type: 'sine' }, // E6
  ]);
}
