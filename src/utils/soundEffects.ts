const SOUND_PREF_KEY = 'duokas_sound_enabled';

let audioCtx: AudioContext | null = null;
let masterCompressor: DynamicsCompressorNode | null = null;
let masterGain: GainNode | null = null;

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function ensureAudioGraph(): { ctx: AudioContext; destination: AudioNode } | null {
  const Ctor = getAudioContextClass();
  if (!Ctor) return null;

  if (!audioCtx || audioCtx.state === 'closed') {
    audioCtx = new Ctor();
    masterCompressor = null;
    masterGain = null;
  }

  if (!masterCompressor || !masterGain) {
    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(1.65, audioCtx.currentTime); // +65% boost

    masterCompressor = audioCtx.createDynamicsCompressor();
    masterCompressor.threshold.setValueAtTime(-10, audioCtx.currentTime);
    masterCompressor.knee.setValueAtTime(14, audioCtx.currentTime);
    masterCompressor.ratio.setValueAtTime(4, audioCtx.currentTime);
    masterCompressor.attack.setValueAtTime(0.004, audioCtx.currentTime);
    masterCompressor.release.setValueAtTime(0.15, audioCtx.currentTime);

    masterGain.connect(masterCompressor);
    masterCompressor.connect(audioCtx.destination);
  }

  return { ctx: audioCtx, destination: masterGain };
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
    const graph = ensureAudioGraph();
    if (graph && graph.ctx.state === 'suspended') {
      graph.ctx.resume().catch(() => {
        // Ignore autoplay restriction failures
      });
    }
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

function scheduleSteps(ctx: AudioContext, destination: AudioNode, steps: ToneStep[]): void {
  const baseTime = ctx.currentTime + 0.012;
  for (const step of steps) {
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const gainNode = ctx.createGain();
    const harmonicGain = ctx.createGain();

    osc.type = step.type ?? 'triangle';
    osc.frequency.setValueAtTime(step.freq, baseTime + step.startOffset);

    // Subtle octave shimmer so small mobile speakers project clearly
    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(step.freq * 2, baseTime + step.startOffset);

    const t0 = baseTime + step.startOffset;
    const tEnd = t0 + step.duration;

    gainNode.gain.setValueAtTime(0.0001, t0);
    gainNode.gain.linearRampToValueAtTime(step.gain, t0 + 0.014);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    harmonicGain.gain.setValueAtTime(0.0001, t0);
    harmonicGain.gain.linearRampToValueAtTime(step.gain * 0.28, t0 + 0.012);
    harmonicGain.gain.exponentialRampToValueAtTime(0.0001, tEnd * 0.99);

    osc.connect(gainNode);
    harmonic.connect(harmonicGain);
    gainNode.connect(destination);
    harmonicGain.connect(destination);

    osc.start(t0);
    harmonic.start(t0);
    osc.stop(tEnd + 0.025);
    harmonic.stop(tEnd + 0.025);
  }
}

function playSequence(steps: ToneStep[]): void {
  if (!isSoundEnabled()) return;
  try {
    const graph = ensureAudioGraph();
    if (!graph) return;

    if (graph.ctx.state === 'suspended') {
      graph.ctx
        .resume()
        .then(() => {
          scheduleSteps(graph.ctx, graph.destination, steps);
        })
        .catch(() => {
          // Ignore autoplay restriction failures
        });
      return;
    }

    scheduleSteps(graph.ctx, graph.destination, steps);
  } catch {
    // Ignore audio synthesis errors silently
  }
}

/** Crisp double-coin chime when adding income / wallet balance */
export function playWalletIncomeSound(): void {
  playSequence([
    { freq: 587.33, startOffset: 0, duration: 0.16, gain: 0.24, type: 'triangle' }, // D5
    { freq: 880, startOffset: 0.085, duration: 0.25, gain: 0.27, type: 'sine' }, // A5
    { freq: 1174.66, startOffset: 0.17, duration: 0.34, gain: 0.22, type: 'triangle' }, // D6
  ]);
}

/** Bright uplifting shimmer chime when depositing into shared or personal savings */
export function playSavingsDepositSound(): void {
  playSequence([
    { freq: 523.25, startOffset: 0, duration: 0.14, gain: 0.22, type: 'triangle' }, // C5
    { freq: 659.25, startOffset: 0.075, duration: 0.16, gain: 0.24, type: 'triangle' }, // E5
    { freq: 783.99, startOffset: 0.15, duration: 0.22, gain: 0.26, type: 'sine' }, // G5
    { freq: 1046.5, startOffset: 0.22, duration: 0.36, gain: 0.24, type: 'sine' }, // C6
  ]);
}

/** Warm returning chime when withdrawing from personal savings back into wallet */
export function playSavingsWithdrawSound(): void {
  playSequence([
    { freq: 659.25, startOffset: 0, duration: 0.15, gain: 0.22, type: 'sine' }, // E5
    { freq: 783.99, startOffset: 0.09, duration: 0.28, gain: 0.24, type: 'triangle' }, // G5
  ]);
}

/** Soft descending two-tone tick when recording an expense */
export function playExpenseSound(): void {
  playSequence([
    { freq: 523.25, startOffset: 0, duration: 0.11, gain: 0.16, type: 'sine' }, // C5
    { freq: 392.0, startOffset: 0.065, duration: 0.17, gain: 0.18, type: 'triangle' }, // G4
  ]);
}

/** Celebratory fanfare when reaching 100% of a savings target */
export function playGoalCompleteSound(): void {
  playSequence([
    { freq: 523.25, startOffset: 0, duration: 0.14, gain: 0.23, type: 'triangle' }, // C5
    { freq: 659.25, startOffset: 0.08, duration: 0.15, gain: 0.25, type: 'triangle' }, // E5
    { freq: 783.99, startOffset: 0.16, duration: 0.17, gain: 0.26, type: 'sine' }, // G5
    { freq: 1046.5, startOffset: 0.24, duration: 0.24, gain: 0.28, type: 'sine' }, // C6
    { freq: 1318.51, startOffset: 0.34, duration: 0.45, gain: 0.24, type: 'sine' }, // E6
  ]);
}
