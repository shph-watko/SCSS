// Dual-engine notification audio (pre-synthesized PCM WAV HTMLAudioElement + Web Audio API fallback)
// with touchend/click capture unlocking so chimes play reliably on mobile & desktop browsers.

interface ChimeNote {
  freq: number;
  delay: number;
  dur: number;
  gain: number;
  type?: OscillatorType;
}

const SAMPLE_RATE = 22050;

function encodePcmWavDataUri(notes: ChimeNote[]): string {
  const totalDurationSec =
    notes.reduce((maxEnd, n) => Math.max(maxEnd, n.delay + n.dur), 0) + 0.05;
  const numSamples = Math.max(1, Math.ceil(totalDurationSec * SAMPLE_RATE));
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / SAMPLE_RATE;
    let sample = 0;
    for (const note of notes) {
      const localT = t - note.delay;
      if (localT >= 0 && localT <= note.dur) {
        const attack = Math.min(1, localT / 0.012);
        const decay = Math.exp((-4.5 * localT) / note.dur);
        const phase = 2 * Math.PI * note.freq * localT;
        const fundamental = Math.sin(phase);
        const overtone = note.type === 'triangle' ? 0.25 * Math.sin(phase * 2) : 0.12 * Math.sin(phase * 2);
        sample += (fundamental + overtone) * attack * decay * note.gain;
      }
    }
    const clamped = Math.max(-0.95, Math.min(0.95, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';

const MESSAGE_CHIME_NOTES: ChimeNote[] = [
  { freq: 880, delay: 0, dur: 0.18, gain: 0.42, type: 'sine' },
  { freq: 1318.51, delay: 0.1, dur: 0.36, gain: 0.46, type: 'triangle' },
];

const ADMIN_CHIME_NOTES: ChimeNote[] = [
  { freq: 783.99, delay: 0, dur: 0.2, gain: 0.42, type: 'triangle' },
  { freq: 1174.66, delay: 0.11, dur: 0.38, gain: 0.46, type: 'sine' },
];

const REPORT_CHIME_NOTES: ChimeNote[] = [
  { freq: 659.25, delay: 0, dur: 0.22, gain: 0.36, type: 'sine' },
  { freq: 987.77, delay: 0.09, dur: 0.32, gain: 0.38, type: 'triangle' },
];

const CLAIM_CHIME_NOTES: ChimeNote[] = [
  { freq: 783.99, delay: 0, dur: 0.2, gain: 0.36, type: 'sine' },
  { freq: 987.77, delay: 0.08, dur: 0.24, gain: 0.36, type: 'sine' },
  { freq: 1174.66, delay: 0.16, dur: 0.38, gain: 0.4, type: 'triangle' },
];

type ChimeKey = 'message' | 'admin' | 'report' | 'claim';

let cachedUris: Record<ChimeKey, string> | null = null;
const cachedAudioPool: Partial<Record<ChimeKey, HTMLAudioElement>> = {};
let sharedAudioCtx: AudioContext | null = null;
let sharedSilentAudio: HTMLAudioElement | null = null;
let audioPrimed = false;
let unlockListenersInstalled = false;
let pendingChimeNotes: ChimeNote[] | null = null;
let lastChimePlayedAt = 0;

function getWavUri(key: ChimeKey): string {
  if (!cachedUris) {
    cachedUris = {
      message: encodePcmWavDataUri(MESSAGE_CHIME_NOTES),
      admin: encodePcmWavDataUri(ADMIN_CHIME_NOTES),
      report: encodePcmWavDataUri(REPORT_CHIME_NOTES),
      claim: encodePcmWavDataUri(CLAIM_CHIME_NOTES),
    };
  }
  return cachedUris[key];
}

function getOrCreateAudioPlayer(key: ChimeKey): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  let player = cachedAudioPool[key];
  if (!player) {
    player = new Audio(getWavUri(key));
    player.preload = 'auto';
    player.volume = 0.85;
    cachedAudioPool[key] = player;
  }
  return player;
}

function ensureAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

function isAudioCtxInactive(ctx: AudioContext): boolean {
  // iOS Safari can set state to 'interrupted' as well as 'suspended'
  return ctx.state !== 'running';
}

function unlockAudioFromGesture(): void {
  try {
    const ctx = ensureAudioContext();
    if (ctx) {
      if (isAudioCtxInactive(ctx)) {
        void ctx
          .resume()
          .then(() => {
            if (ctx.state === 'running' && pendingChimeNotes) {
              const queued = pendingChimeNotes;
              pendingChimeNotes = null;
              playWebAudioFallback(queued, false);
            }
          })
          .catch(() => {});
      }
      if (ctx.state === 'running') {
        const buffer = ctx.createBuffer(1, 1, SAMPLE_RATE);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
      }
    }

    if (typeof Audio !== 'undefined' && !audioPrimed) {
      if (!sharedSilentAudio) {
        sharedSilentAudio = new Audio(SILENT_WAV_DATA_URI);
        sharedSilentAudio.preload = 'auto';
      }
      // Pre-warm primary chime players while inside user gesture
      getOrCreateAudioPlayer('message');
      sharedSilentAudio.volume = 0.01;
      const p = sharedSilentAudio.play();
      if (p && typeof p.then === 'function') {
        void p
          .then(() => {
            sharedSilentAudio?.pause();
            if (sharedSilentAudio) sharedSilentAudio.currentTime = 0;
            audioPrimed = true;
            if (pendingChimeNotes) {
              const queued = pendingChimeNotes;
              pendingChimeNotes = null;
              playWebAudioFallback(queued, false);
            }
          })
          .catch(() => {});
      }
    } else if (pendingChimeNotes) {
      const queued = pendingChimeNotes;
      pendingChimeNotes = null;
      playWebAudioFallback(queued, false);
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Installs passive capture listeners (including touchend & click required by iOS Safari)
 * to unlock both HTMLAudioElement and AudioContext on the first user interaction.
 */
export function initNotificationAudioUnlock(): () => void {
  if (typeof window === 'undefined' || unlockListenersInstalled) {
    return () => {};
  }
  unlockListenersInstalled = true;

  const handleGesture = () => {
    unlockAudioFromGesture();
  };

  window.addEventListener('touchend', handleGesture, { capture: true, passive: true });
  window.addEventListener('click', handleGesture, { capture: true, passive: true });
  window.addEventListener('pointerdown', handleGesture, { capture: true, passive: true });
  window.addEventListener('keydown', handleGesture, { capture: true, passive: true });

  return () => {
    window.removeEventListener('touchend', handleGesture, true);
    window.removeEventListener('click', handleGesture, true);
    window.removeEventListener('pointerdown', handleGesture, true);
    window.removeEventListener('keydown', handleGesture, true);
    unlockListenersInstalled = false;
  };
}

function scheduleTone(
  ctx: AudioContext,
  frequency: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain: number,
  type: OscillatorType = 'sine'
): void {
  const startTime = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(startTime + durationSec + 0.02);
}

function playWebAudioFallback(notes: ChimeNote[], queueIfSuspended = true): void {
  try {
    const ctx = ensureAudioContext();
    if (!ctx) return;

    const triggerNotes = () => {
      pendingChimeNotes = null;
      for (const n of notes) {
        scheduleTone(ctx, n.freq, n.delay, n.dur, Math.min(0.32, n.gain * 0.7), n.type ?? 'sine');
      }
    };

    if (isAudioCtxInactive(ctx)) {
      if (queueIfSuspended) {
        pendingChimeNotes = notes;
      }
      void ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            triggerNotes();
          }
        })
        .catch(() => {});
    } else {
      triggerNotes();
    }
  } catch {
    // Non-fatal
  }
}

function playChime(key: ChimeKey, notes: ChimeNote[]): void {
  const now = Date.now();
  if (now - lastChimePlayedAt < 220) {
    return;
  }
  lastChimePlayedAt = now;

  // Prefer already-running Web Audio Context for crisp, zero-latency chimes
  try {
    const ctx = ensureAudioContext();
    if (ctx && ctx.state === 'running') {
      pendingChimeNotes = null;
      for (const n of notes) {
        scheduleTone(ctx, n.freq, n.delay, n.dur, Math.min(0.34, n.gain * 0.75), n.type ?? 'sine');
      }
      return;
    }
  } catch {
    // Fall back to HTMLAudioElement below
  }

  try {
    const player = getOrCreateAudioPlayer(key);
    if (player) {
      if (!player.paused) {
        player.pause();
      }
      player.currentTime = 0;
      player.volume = 0.85;
      const playPromise = player.play();
      if (playPromise && typeof playPromise.then === 'function') {
        void playPromise
          .then(() => {
            audioPrimed = true;
            pendingChimeNotes = null;
          })
          .catch(() => {
            playWebAudioFallback(notes, true);
          });
      }
      return;
    }
  } catch {
    // Fall back to Web Audio API below
  }
  playWebAudioFallback(notes, true);
}

/**
 * Requests browser/mobile Notification permission when triggered from a user interaction.
 */
export function requestBrowserNotificationPermission(): void {
  try {
    unlockAudioFromGesture();
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'default'
    ) {
      void Notification.requestPermission().catch(() => {});
    }
  } catch {
    // Ignore unsupported environments
  }
}

/**
 * Triggers a gentle mobile vibration pattern if supported by the device.
 */
export function triggerMobileHaptic(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([90, 45, 110]);
    }
  } catch {
    // Ignore unsupported devices
  }
}

export function playReportSuccessChime(): void {
  playChime('report', REPORT_CHIME_NOTES);
}

export function playClaimSuccessChime(): void {
  playChime('claim', CLAIM_CHIME_NOTES);
}

export function playMessageNotificationChime(): void {
  playChime('message', MESSAGE_CHIME_NOTES);
}

export function playAdminNotificationChime(): void {
  playChime('message', MESSAGE_CHIME_NOTES);
}
