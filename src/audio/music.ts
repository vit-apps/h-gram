/**
 * Four original, gentle loops (day / night / boss / arena) played by a small
 * look-ahead step sequencer. Each track is 32 eighth-note steps (4 bars); some
 * layers have an `alt` pattern that plays on every second pass, and note gains
 * get a few percent of random jitter, so a 20-minute session does not feel
 * like a tape loop. All layer gains are <= 0.25.
 *
 * The arena loop follows the combo: its tempo eases up with every combo torch and eases back down when
 * the streak ends, and more layers join as the combo grows (see ARENA_* below).
 */
import { midiToFreq as m, noise, tone, type Synth } from './synth';

export type TrackName = 'day' | 'night' | 'boss' | 'arena';
export type VoiceName = 'pluck' | 'bell' | 'pad' | 'bass' | 'sbass' | 'lead' | 'kick' | 'snare' | 'hat';
/** null = rest, number = one MIDI note, array = chord. */
export type Step = number | readonly number[] | null;

export interface Layer {
  voice: VoiceName;
  /** Per-note peak gain, <= 0.25. */
  gain: number;
  /** Note length in steps. */
  hold: number;
  notes: readonly Step[];
  /** Used instead of `notes` on odd passes through the loop. */
  alt?: readonly Step[];
  /** Combo-aware tracks only: the layer plays once the combo has reached this level (default 0 = always). */
  minCombo?: number;
}

/** How a combo-aware track's tempo follows the combo. */
export interface ComboTempo {
  /** Beats per minute added per combo level. */
  perCombo: number;
  /** The combo level where the tempo (and the layers) stop growing. */
  max: number;
  /** The tempo moves toward its target by at most this many bpm per step: quickly up... */
  up: number;
  /** ...and more slowly down, so a lost streak fades out instead of lurching. */
  down: number;
}

export interface Track {
  bpm: number;
  stepsPerBeat: number;
  steps: number;
  layers: readonly Layer[];
  /** Present on the arena loop only. */
  combo?: ComboTempo;
}

export const MAX_LAYER_GAIN = 0.25;
export const FADE_SECONDS = 0.8;

/** Build a step array of `len` rests with notes placed at the given steps. */
function sparse(len: number, at: Record<number, Step>): Step[] {
  const out: Step[] = new Array<Step>(len).fill(null);
  for (const [k, v] of Object.entries(at)) out[Number(k)] = v;
  return out;
}

/** Steps where a drum fires (note value is ignored). */
function hits(len: number, every: number, offset: number): Step[] {
  return Array.from({ length: len }, (_, i) => (i % every === offset ? 60 : null));
}

// ───────────────────────── Day: calm C-major pentatonic plucks ─────────────────────────
// Chords: C | Am | F | G. Melody stays on C D E G A.
const DAY: Track = {
  bpm: 92,
  stepsPerBeat: 2,
  steps: 32,
  layers: [
    {
      voice: 'pad', gain: 0.05, hold: 8,
      notes: sparse(32, { 0: [48, 55, 64], 8: [45, 52, 60], 16: [41, 48, 57], 24: [43, 50, 59] }),
    },
    {
      voice: 'bass', gain: 0.12, hold: 3,
      notes: sparse(32, { 0: 36, 4: 43, 8: 33, 12: 40, 16: 29, 20: 36, 24: 31, 28: 38 }),
    },
    {
      voice: 'pluck', gain: 0.13, hold: 2,
      notes: sparse(32, {
        0: 76, 2: 79, 4: 81, 6: 79,
        8: 81, 10: 79, 12: 76, 14: 74,
        16: 72, 18: 74, 20: 76, 22: 79,
        24: 74, 26: 79, 28: 74, 30: 72,
      }),
      alt: sparse(32, {
        0: 79, 3: 76, 4: 74, 6: 72,
        8: 76, 10: 79, 12: 81,
        16: 81, 18: 79, 20: 76, 22: 72,
        24: 74, 27: 76, 28: 74, 30: 72,
      }),
    },
    {
      voice: 'bell', gain: 0.05, hold: 4,
      notes: sparse(32, { 6: 91, 22: 88 }),
      alt: sparse(32, { 10: 88, 30: 91 }),
    },
  ],
};

// ───────────────────────── Night: slow A-minor pads and sparse bells ─────────────────────────
// Chords: Am | Fmaj7 | Dm | Em.
const NIGHT: Track = {
  bpm: 64,
  stepsPerBeat: 2,
  steps: 32,
  layers: [
    {
      voice: 'pad', gain: 0.05, hold: 8,
      notes: sparse(32, {
        0: [45, 52, 57, 60], 8: [41, 48, 52, 57], 16: [38, 45, 50, 53], 24: [40, 47, 52, 55],
      }),
    },
    {
      voice: 'bass', gain: 0.1, hold: 7,
      notes: sparse(32, { 0: 33, 8: 29, 16: 26, 24: 28 }),
    },
    {
      voice: 'bell', gain: 0.09, hold: 4,
      notes: sparse(32, { 2: 76, 5: 72, 10: 69, 13: 72, 18: 74, 21: 69, 26: 76, 29: 67 }),
      alt: sparse(32, { 3: 72, 6: 76, 9: 81, 14: 76, 17: 72, 20: 69, 22: 74, 25: 67, 28: 64 }),
    },
  ],
};

// ───────────────────────── Boss: driving 4/4 in D minor ─────────────────────────
// Chords: Dm | Bb | C | A. Kick on every quarter, backbeat on 2 and 4.
const BOSS_ARP: Step[] = [
  62, 65, 69, 74, 69, 65, 69, 65,   // Dm
  58, 62, 65, 70, 65, 62, 65, 62,   // Bb
  60, 64, 67, 72, 67, 64, 67, 64,   // C
  57, 61, 64, 69, 64, 61, 64, 61,   // A
];
const bossBass = (r: number): Step[] => [r, null, r, r, r, null, r, r];

const BOSS: Track = {
  bpm: 132,
  stepsPerBeat: 2,
  steps: 32,
  layers: [
    { voice: 'kick', gain: 0.14, hold: 1, notes: hits(32, 2, 0) },
    { voice: 'snare', gain: 0.06, hold: 1, notes: hits(32, 4, 2) },
    { voice: 'hat', gain: 0.025, hold: 1, notes: hits(32, 2, 1) },
    {
      voice: 'sbass', gain: 0.08, hold: 1,
      notes: [...bossBass(50), ...bossBass(46), ...bossBass(48), ...bossBass(45)],
    },
    {
      voice: 'pad', gain: 0.035, hold: 8,
      notes: sparse(32, { 0: [50, 57, 65], 8: [46, 53, 62], 16: [48, 55, 64], 24: [45, 52, 61] }),
    },
    {
      voice: 'lead', gain: 0.06, hold: 1,
      notes: BOSS_ARP,
      alt: BOSS_ARP.map((n, i) => (typeof n === 'number' && i % 8 === 0 ? n + 12 : n)),
    },
  ],
};

// ───────────────────────── Arena: a bright G-major loop that speeds up with the combo ─────────────────────────
// Chords: G | Em | C | D, four bars of eight steps. Combo 0 is calm (pad, bass, plucked tune); the kick joins at
// combo 1, snare and bells at 2, hats at 3 and an arpeggio at 4. The tempo rises ARENA_BPM_PER_COMBO per level.

/** Tempo with no combo, the step per combo level, and the level where both stop growing. */
export const ARENA_BASE_BPM = 100;
export const ARENA_BPM_PER_COMBO = 7;
export const ARENA_MAX_COMBO = 6;

const arenaBass = (r: number, alt: boolean): Step[] =>
  alt ? [r, null, r + 7, null, r + 12, null, null, r + 7] : [r, null, null, r, r + 12, null, r + 7, null];

const ARENA_ARP: Step[] = [
  67, 71, 74, 71, 67, 71, 74, 79,   // G
  64, 67, 71, 67, 64, 67, 71, 76,   // Em
  64, 67, 72, 67, 64, 67, 72, 76,   // C
  66, 69, 74, 69, 66, 69, 74, 78,   // D
];

const ARENA: Track = {
  bpm: ARENA_BASE_BPM,
  stepsPerBeat: 2,
  steps: 32,
  combo: { perCombo: ARENA_BPM_PER_COMBO, max: ARENA_MAX_COMBO, up: 1.5, down: 0.5 },
  layers: [
    {
      voice: 'pad', gain: 0.05, hold: 8,
      notes: sparse(32, { 0: [55, 59, 62], 8: [52, 55, 59], 16: [52, 55, 60], 24: [50, 54, 57] }),
    },
    {
      voice: 'bass', gain: 0.11, hold: 2,
      notes: [...arenaBass(43, false), ...arenaBass(40, false), ...arenaBass(36, false), ...arenaBass(38, false)],
      alt: [...arenaBass(43, true), ...arenaBass(40, true), ...arenaBass(36, true), ...arenaBass(38, true)],
    },
    {
      voice: 'pluck', gain: 0.12, hold: 2,
      notes: sparse(32, {
        0: 74, 2: 71, 3: 74, 4: 79, 6: 76, 7: 74,
        8: 71, 10: 76, 12: 74, 13: 71, 14: 67,
        16: 76, 18: 74, 19: 76, 20: 79, 22: 76, 23: 74,
        24: 74, 26: 71, 28: 69, 29: 71, 30: 74,
      }),
      alt: sparse(32, {
        0: 79, 3: 76, 4: 74, 6: 71, 7: 74,
        8: 76, 11: 74, 12: 71, 14: 74,
        16: 79, 19: 76, 20: 74, 22: 76, 23: 79,
        24: 81, 26: 79, 28: 74, 30: 71, 31: 69,
      }),
    },
    { voice: 'kick', gain: 0.1, hold: 1, minCombo: 1, notes: hits(32, 4, 0) },
    { voice: 'snare', gain: 0.045, hold: 1, minCombo: 2, notes: hits(32, 4, 2) },
    {
      voice: 'bell', gain: 0.05, hold: 4, minCombo: 2,
      notes: sparse(32, { 6: 91, 22: 86 }),
      alt: sparse(32, { 10: 86, 30: 91 }),
    },
    { voice: 'hat', gain: 0.02, hold: 1, minCombo: 3, notes: hits(32, 2, 1) },
    {
      voice: 'lead', gain: 0.04, hold: 1, minCombo: 4,
      notes: ARENA_ARP,
      alt: ARENA_ARP.map((n, i) => (typeof n === 'number' && i % 8 === 4 ? n + 12 : n)),
    },
  ],
};

export const TRACKS: Record<TrackName, Track> = { day: DAY, night: NIGHT, boss: BOSS, arena: ARENA };

// ───────────────────────── Combo tempo ─────────────────────────

/** A combo level as a whole number in 0..max; anything that is not a finite number counts as 0. */
export function clampCombo(combo: number, max: number): number {
  if (typeof combo !== 'number' || !Number.isFinite(combo)) return 0;
  return Math.min(max, Math.max(0, Math.floor(combo)));
}

/** The tempo a track settles at for a combo level (fixed for tracks that ignore the combo). */
export function trackBpm(track: Track, combo: number): number {
  return track.combo ? track.bpm + track.combo.perCombo * clampCombo(combo, track.combo.max) : track.bpm;
}

/** The arena tempo (bpm) for a combo level. */
export const arenaBpm = (combo: number): number => trackBpm(ARENA, combo);

/** One step of tempo easing: from `current` toward `target`, at most `up` / `down` bpm per step. */
export function easeBpm(current: number, target: number, up: number, down: number): number {
  if (target > current) return Math.min(target, current + up);
  return Math.max(target, current - down);
}

/**
 * The arena combo after a sound effect, for the engine to feed `Sequencer.setCombo`: a torch ('combo')
 * adds one level; a miss ('wrong') or a lost lantern ('lantern-out') ends the streak; anything else changes nothing.
 */
export function arenaComboAfter(combo: number, sfx: string): number {
  const c = clampCombo(combo, ARENA_MAX_COMBO);
  if (sfx === 'combo') return Math.min(ARENA_MAX_COMBO, c + 1);
  if (sfx === 'wrong' || sfx === 'lantern-out') return 0;
  return c;
}

// ───────────────────────── Voices ─────────────────────────

/** Schedule one note of a layer. `hold` is in seconds. */
export function playVoice(s: Synth, out: AudioNode, voice: VoiceName, midi: number, t: number, hold: number, gain: number): void {
  const f = m(midi);
  switch (voice) {
    case 'pluck':
      tone(s, out, { type: 'triangle', freq: f, t, dur: 0.7, peak: gain, attack: 0.006, lowpass: 2600 });
      break;
    case 'bell':
      tone(s, out, { type: 'sine', freq: f, t, dur: 1.8, peak: gain, attack: 0.005 });
      tone(s, out, { type: 'sine', freq: f * 2, t, dur: 0.9, peak: gain * 0.25, attack: 0.005 });
      break;
    case 'pad': {
      const a = Math.min(1.0, hold * 0.4);
      for (const detune of [-6, 6]) {
        tone(s, out, { type: 'triangle', freq: f, t, dur: hold + 1.0, peak: gain * 0.6, attack: a, release: 1.0, lowpass: 800, detune });
      }
      break;
    }
    case 'bass':
      tone(s, out, { type: 'triangle', freq: f, t, dur: hold, peak: gain, attack: 0.01, release: 0.15, lowpass: 600 });
      break;
    case 'sbass':
      tone(s, out, { type: 'square', freq: f, t, dur: Math.max(0.06, hold * 0.9), peak: gain, attack: 0.008, release: 0.06, lowpass: 500 });
      break;
    case 'lead':
      tone(s, out, { type: 'square', freq: f, t, dur: Math.min(0.5, hold + 0.1), peak: gain, attack: 0.005, lowpass: 1800 });
      break;
    case 'kick':
      tone(s, out, { type: 'sine', freq: 130, freqEnd: 45, sweep: 0.12, t, dur: 0.22, peak: gain, attack: 0.003 });
      break;
    case 'snare':
      noise(s, out, { t, dur: 0.14, peak: gain, filter: 'bandpass', freq: 1800, q: 0.8 });
      tone(s, out, { type: 'triangle', freq: 200, freqEnd: 140, t, dur: 0.08, peak: gain * 0.5 });
      break;
    case 'hat':
      noise(s, out, { t, dur: 0.04, peak: gain, filter: 'highpass', freq: 7000 });
      break;
  }
}

// ───────────────────────── Sequencer ─────────────────────────

const LOOKAHEAD = 0.35;
const TICK_MS = 80;

export interface Sequencer {
  /** Fade the track's gain to 0 over FADE_SECONDS, stop scheduling, then free the nodes. */
  stop(): void;
  /** Combo level for tracks that follow it (the arena): tempo and layers ease toward it. A no-op for the others. */
  setCombo(combo: number): void;
  /** The tempo (bpm) the next step will be scheduled at. */
  readonly bpm: number;
}

/**
 * Start a track on `musicBus` with a FADE_SECONDS fade-in. Its notes go through
 * a private gain node so the old and new tracks can crossfade.
 */
export function startTrack(s: Synth, musicBus: AudioNode, name: TrackName): Sequencer {
  const ctx = s.ctx;
  const track = TRACKS[name];
  const stepSeconds = (bpm: number): number => 60 / bpm / track.stepsPerBeat;
  const ct = track.combo;
  let combo = 0;
  let bpm = track.bpm;

  const trackGain = ctx.createGain();
  trackGain.connect(musicBus);
  const t0 = ctx.currentTime;
  trackGain.gain.setValueAtTime(0, t0);
  trackGain.gain.linearRampToValueAtTime(1, t0 + FADE_SECONDS);

  let next = t0 + 0.05;
  let step = 0;
  let loop = 0;
  let stopped = false;

  const scheduleStep = (idx: number, at: number, pass: number, stepDur: number): void => {
    for (const layer of track.layers) {
      if ((layer.minCombo ?? 0) > combo) continue;
      const pattern = layer.alt && pass % 2 === 1 ? layer.alt : layer.notes;
      const ev = pattern[idx];
      if (ev === null || ev === undefined) continue;
      const jitter = 1 + (Math.random() - 0.5) * 0.16;
      const gain = Math.min(MAX_LAYER_GAIN, layer.gain * jitter);
      const notes = typeof ev === 'number' ? [ev] : ev;
      for (const n of notes) playVoice(s, trackGain, layer.voice, n, at, layer.hold * stepDur, gain);
    }
  };

  const tick = (): void => {
    if (stopped) return;
    try {
      while (next < ctx.currentTime + LOOKAHEAD) {
        const stepDur = stepSeconds(bpm);
        scheduleStep(step, next, loop, stepDur);
        next += stepDur;
        if (ct) bpm = easeBpm(bpm, trackBpm(track, combo), ct.up, ct.down);
        step += 1;
        if (step >= track.steps) {
          step = 0;
          loop += 1;
        }
      }
    } catch {
      /* never let audio errors escape the timer */
    }
  };

  tick();
  const timer = setInterval(tick, TICK_MS);

  return {
    setCombo(c: number) {
      if (ct) combo = clampCombo(c, ct.max);
    },
    get bpm() {
      return bpm;
    },
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      const now = ctx.currentTime;
      trackGain.gain.cancelScheduledValues(now);
      trackGain.gain.setValueAtTime(trackGain.gain.value, now);
      trackGain.gain.linearRampToValueAtTime(0, now + FADE_SECONDS);
      // Free the node once silent (notes already scheduled end on their own).
      setTimeout(() => {
        try {
          trackGain.disconnect();
        } catch {
          /* already disconnected */
        }
      }, (FADE_SECONDS + 0.2) * 1000);
    },
  };
}
