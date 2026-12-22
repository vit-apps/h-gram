/**
 * One synthesized recipe per SfxName: short, chunky, 8-bit-adjacent, pleasant.
 * Correct answers sound rewarding; wrong answers are soft and descending, never
 * harsh. Every voice peaks at <= 0.3 (enforced by synth.ts); recipes stay lower.
 */
import type { SfxName } from '../core/types';
import { midiToFreq as m, noise, tone, type Synth } from './synth';

/** `variant` is an optional small integer (0, 1, 2, ...) for recipes that vary per call. */
export type SfxRecipe = (s: Synth, out: AudioNode, t: number, variant?: number) => void;

/** Event sfx; also part of SfxName once types.ts lists them (the union is then a no-op). */
type SfxKey = SfxName | 'chest-open' | 'tile-flip';

/** Rising pentatonic ladder for consecutive tile flips (MIDI), capped so long words stay pleasant. */
export const TILE_FLIP_LADDER = [72, 74, 76, 79, 81, 84, 86, 88] as const;

/** Consecutive pickups closer together than this climb in pitch; a longer pause resets the chain. */
export const PICKUP_CHAIN_SECONDS = 1;
/** The chain stops climbing after this many steps (a long pile never gets shrill). */
export const PICKUP_MAX_STEPS = 4;
/** Whole-tone steps: 0, 2, 4, 6, 8 semitones above the base pop. */
export const PICKUP_STEP_SEMITONES = 2;

/** Island sfx that fire in bursts (multi-drop pickups, quick taps): at most one per window each. */
export const RATE_LIMITED_SFX = ['pickup', 'break', 'place'] as const;
export const RATE_LIMIT_SECONDS = 0.06;


// ───────────────────────── Math island: chains and constants ─────────────────────────

/** The math-island sound names (all also in SfxName). */
export const MATH_SFX_NAMES = [
  'crack-step', 'carry-tok', 'cart-whistle', 'cart-brake', 'tower-clunk', 'well-glug', 'fountain',
  'fuse-hiss', 'fuse-pop', 'portal', 'high-five',
] as const;

/** crack-step: MIDI note of the first column. Each further column (within the window) is one semitone up. */
export const CRACK_BASE_MIDI = 64;
/** A slow thinker still climbs; a longer pause means a new exercise and the scale restarts. */
export const CRACK_CHAIN_SECONDS = 4;
/** 7 columns (0..6 semitones) is more than any ladder level needs; longer runs stay on the top note. */
export const CRACK_MAX_STEPS = 6;

/** cart-whistle: calls closer together than this are one streak and climb in pitch. */
export const CART_WHISTLE_CHAIN_SECONDS = 8;
export const CART_WHISTLE_MAX_STEPS = 4;
/** Whole-tone steps, as the pickup pop. */
export const CART_WHISTLE_STEP_SEMITONES = 2;

/** Looping fuse hiss: fade-out length on stop(), and the hard limit after which it stops by itself. */
export const FUSE_HISS_STOP_SECONDS = 0.12;
export const FUSE_HISS_MAX_SECONDS = 60;
const HISS_LEVEL = 0.04;
const HISS_LEVEL_END = 0.06;
const HISS_CUTOFF = 3200;
const HISS_CUTOFF_END = 4600;
const HISS_FADE_IN = 0.12;

interface Chain { at: number; step: number }
interface Chains { crack: Chain | null; whistle: Chain | null }
/** Per-synth (= per audio engine) chain state, so two engines never share a climb. */
const chainsBySynth = new WeakMap<Synth, Chains>();
const chains = {
  get(s: Synth): Chains {
    let c = chainsBySynth.get(s);
    if (!c) chainsBySynth.set(s, (c = { crack: null, whistle: null }));
    return c;
  },
};

/** The next step of a chain: 0 on a fresh chain, else one more (up to `max`) while calls stay inside `window`. */
function chainStep(s: Synth, kind: keyof Chains, t: number, window: number, max: number): number {
  const c = chains.get(s);
  const last = c[kind];
  const step = last && t >= last.at && t - last.at <= window ? Math.min(max, last.step + 1) : 0;
  c[kind] = { at: t, step };
  return step;
}

export interface FuseHiss {
  /** False once stopped (or if the audio context could not start it). */
  readonly active: boolean;
  /** 0..1 of the fuse burnt: the sizzle brightens a little. Ignored when stopped or not finite. */
  progress(fraction: number): void;
  /** Fades out in FUSE_HISS_STOP_SECONDS and releases everything. Safe to call twice. */
  stop(): void;
}

/**
 * A continuous quiet fuse sizzle that lasts until stop(): one looped noise source, high-passed, with a slow
 * shimmer. It is auto-stopped after FUSE_HISS_MAX_SECONDS so a forgotten handle can never hiss forever.
 * Never throws: if the context fails, the returned handle is inactive and does nothing.
 */
export function startFuseHiss(s: Synth, out: AudioNode, t?: number): FuseHiss {
  const ctx = s.ctx;
  const inert: FuseHiss = { active: false, progress() {}, stop() {} };
  try {
    const t0 = t ?? ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = s.noiseBuffer();
    src.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = HISS_CUTOFF;
    hp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(HISS_LEVEL, t0 + HISS_FADE_IN);
    const depth = ctx.createGain();
    depth.gain.value = 0.012;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 5.5;
    src.connect(hp);
    hp.connect(g);
    g.connect(out);
    lfo.connect(depth);
    depth.connect(g.gain);
    src.start(t0, Math.random() * 0.5);
    lfo.start(t0);
    src.stop(t0 + FUSE_HISS_MAX_SECONDS);
    lfo.stop(t0 + FUSE_HISS_MAX_SECONDS);
    src.onended = () => {
      for (const n of [src, hp, g, depth, lfo] as AudioNode[]) {
        try { n.disconnect(); } catch { /* already gone */ }
      }
    };

    let active = true;
    return {
      get active() { return active; },
      progress(fraction: number) {
        if (!active || typeof fraction !== 'number' || !Number.isFinite(fraction)) return;
        try {
          const f = Math.min(1, Math.max(0, fraction));
          const now = Math.max(ctx.currentTime, t0);
          hp.frequency.setTargetAtTime(HISS_CUTOFF + (HISS_CUTOFF_END - HISS_CUTOFF) * f, now, 0.4);
          g.gain.setTargetAtTime(HISS_LEVEL + (HISS_LEVEL_END - HISS_LEVEL) * f, now, 0.4);
        } catch { /* ignore */ }
      },
      stop() {
        if (!active) return;
        active = false;
        try {
          const now = Math.max(ctx.currentTime, t0);
          const end = now + FUSE_HISS_STOP_SECONDS;
          g.gain.cancelScheduledValues(now);
          g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
          g.gain.linearRampToValueAtTime(0, end);
          src.stop(end + 0.02);
          lfo.stop(end + 0.02);
        } catch { /* ignore */ }
      },
    };
  } catch {
    return inert;
  }
}

export const SFX_RECIPES: Record<SfxKey, SfxRecipe> = {
  // UI tick
  tap(s, o, t) {
    tone(s, o, { type: 'square', freq: m(79), t, dur: 0.05, peak: 0.14, lowpass: 3000 });
    tone(s, o, { type: 'triangle', freq: m(67), t, dur: 0.06, peak: 0.22 });
  },

  // Keyboard key: softer and lower than tap so fast typing is not tiring
  key(s, o, t) {
    tone(s, o, { type: 'triangle', freq: m(76), freqEnd: m(74), t, dur: 0.05, peak: 0.24, lowpass: 2500 });
  },

  // Rewarding major arpeggio with a sparkling tail
  correct(s, o, t) {
    [72, 76, 79].forEach((n, i) => {
      const at = t + i * 0.07;
      tone(s, o, { type: 'triangle', freq: m(n), t: at, dur: 0.16, peak: 0.2 });
      tone(s, o, { type: 'square', freq: m(n), t: at, dur: 0.1, peak: 0.04, lowpass: 3000 });
    });
    const end = t + 0.21;
    tone(s, o, { type: 'triangle', freq: m(84), t: end, dur: 0.4, peak: 0.2 });
    tone(s, o, { type: 'sine', freq: m(88), t: end, dur: 0.35, peak: 0.1 });
  },

  // Gentle descending "oh well": soft sines, no buzz
  wrong(s, o, t) {
    tone(s, o, { type: 'triangle', freq: m(64), freqEnd: m(62.5), t, dur: 0.15, peak: 0.18, lowpass: 1400 });
    tone(s, o, { type: 'triangle', freq: m(60), freqEnd: m(58), t: t + 0.15, dur: 0.28, peak: 0.18, lowpass: 1200 });
  },

  // Block break: crunchy noise burst plus a low thump
  break(s, o, t) {
    noise(s, o, { t, dur: 0.22, peak: 0.3, filter: 'lowpass', freq: 2500, freqEnd: 400 });
    noise(s, o, { t, dur: 0.06, peak: 0.1, filter: 'bandpass', freq: 1500, q: 1.2 });
    tone(s, o, { type: 'square', freq: m(48), freqEnd: m(36), t, dur: 0.14, peak: 0.28, lowpass: 600 });
  },

  // Block place: solid "thunk"
  place(s, o, t) {
    tone(s, o, { type: 'triangle', freq: m(55), freqEnd: m(43), t, dur: 0.12, peak: 0.3 });
    noise(s, o, { t, dur: 0.06, peak: 0.2, filter: 'lowpass', freq: 700 });
  },

  // Item pickup: a short bright pop (< 120 ms) that glides up. `variant` is the chain step
  // (0..PICKUP_MAX_STEPS): consecutive pickups climb a whole-tone ladder so a pile sounds rewarding.
  pickup(s, o, t, variant = 0) {
    const step = Math.min(PICKUP_MAX_STEPS, Math.max(0, Math.floor(variant))) * PICKUP_STEP_SEMITONES;
    tone(s, o, { type: 'square', freq: m(76 + step), freqEnd: m(83 + step), sweep: 0.05, t, dur: 0.08, peak: 0.1, attack: 0.004, lowpass: 3500 });
    tone(s, o, { type: 'sine', freq: m(88 + step), freqEnd: m(95 + step), sweep: 0.05, t: t + 0.01, dur: 0.07, peak: 0.07, attack: 0.004 });
  },

  // Crafting: three hammer taps, then a sparkle
  craft(s, o, t) {
    [0, 0.11, 0.22].forEach((d) => {
      noise(s, o, { t: t + d, dur: 0.035, peak: 0.13, filter: 'bandpass', freq: 2000, q: 1 });
      tone(s, o, { type: 'triangle', freq: m(60), freqEnd: m(55), t: t + d, dur: 0.08, peak: 0.18 });
    });
    tone(s, o, { type: 'triangle', freq: m(84), t: t + 0.36, dur: 0.3, peak: 0.17 });
    tone(s, o, { type: 'sine', freq: m(91), t: t + 0.4, dur: 0.3, peak: 0.1 });
  },

  // Slow sag down: sad but soft
  'heart-lose'(s, o, t) {
    tone(s, o, { type: 'triangle', freq: m(69), freqEnd: m(57), t, dur: 0.4, peak: 0.2, lowpass: 1500 });
    tone(s, o, { type: 'sine', freq: m(57), freqEnd: m(45), t, dur: 0.4, peak: 0.1 });
  },

  // Warm rising sparkle
  'heart-gain'(s, o, t) {
    tone(s, o, { type: 'sine', freq: m(79), t, dur: 0.14, peak: 0.16 });
    tone(s, o, { type: 'sine', freq: m(84), t: t + 0.08, dur: 0.14, peak: 0.16 });
    tone(s, o, { type: 'sine', freq: m(91), t: t + 0.16, dur: 0.3, peak: 0.14 });
    tone(s, o, { type: 'triangle', freq: m(84), t: t + 0.16, dur: 0.3, peak: 0.08 });
  },

  // Short fanfare run ending on a chord
  'level-up'(s, o, t) {
    [72, 76, 79, 84, 88].forEach((n, i) => {
      const at = t + i * 0.08;
      tone(s, o, { type: 'triangle', freq: m(n), t: at, dur: 0.14, peak: 0.16 });
      tone(s, o, { type: 'square', freq: m(n), t: at, dur: 0.1, peak: 0.05, lowpass: 3200 });
    });
    [84, 88, 91].forEach((n) => tone(s, o, { type: 'triangle', freq: m(n), t: t + 0.42, dur: 0.6, peak: 0.12 }));
  },

  // Poof (mob vanishes) then a small happy pling
  'mob-defeat'(s, o, t) {
    noise(s, o, { t, dur: 0.25, peak: 0.18, filter: 'bandpass', freq: 1800, freqEnd: 300, q: 0.9 });
    tone(s, o, { type: 'square', freq: m(60), freqEnd: m(36), t, dur: 0.22, peak: 0.14, lowpass: 1200 });
    tone(s, o, { type: 'triangle', freq: m(84), t: t + 0.22, dur: 0.2, peak: 0.14 });
    tone(s, o, { type: 'triangle', freq: m(88), t: t + 0.3, dur: 0.3, peak: 0.14 });
  },

  // Dusk: slow descending minor figure over a soft drone
  night(s, o, t) {
    [69, 67, 64].forEach((n, i) => {
      tone(s, o, { type: 'triangle', freq: m(n), t: t + i * 0.28, dur: 0.5, peak: 0.15, lowpass: 1200 });
    });
    tone(s, o, { type: 'sine', freq: m(45), t, dur: 1.1, peak: 0.12, attack: 0.15 });
  },

  // Dawn: bright rising notes
  day(s, o, t) {
    [67, 72, 76].forEach((n, i) => {
      tone(s, o, { type: 'triangle', freq: m(n), t: t + i * 0.09, dur: 0.25, peak: 0.15 });
    });
    tone(s, o, { type: 'sine', freq: m(84), t: t + 0.3, dur: 0.5, peak: 0.14 });
    tone(s, o, { type: 'triangle', freq: m(88), t: t + 0.3, dur: 0.5, peak: 0.08 });
  },

  // Boss appears: low, rumbly hits (serious but friendly)
  boss(s, o, t) {
    [0, 0.4].forEach((d) => {
      tone(s, o, { type: 'square', freq: m(38), t: t + d, dur: 0.35, peak: 0.2, lowpass: 500 });
      tone(s, o, { type: 'triangle', freq: m(50), t: t + d, dur: 0.35, peak: 0.1 });
    });
    tone(s, o, { type: 'square', freq: m(45), freqEnd: m(41), t: t + 0.8, dur: 0.5, peak: 0.2, lowpass: 500 });
    tone(s, o, { type: 'triangle', freq: m(57), freqEnd: m(53), t: t + 0.8, dur: 0.5, peak: 0.1 });
    noise(s, o, { t, dur: 1.1, peak: 0.12, attack: 0.2, filter: 'lowpass', freq: 200 });
  },

  // Boss beaten: fanfare, held chord, high shimmer
  victory(s, o, t) {
    [72, 76, 79, 84].forEach((n, i) => {
      const at = t + i * 0.12;
      const dur = i === 3 ? 0.3 : 0.14;
      tone(s, o, { type: 'triangle', freq: m(n), t: at, dur, peak: 0.17 });
      tone(s, o, { type: 'square', freq: m(n), t: at, dur: dur * 0.8, peak: 0.05, lowpass: 3200 });
    });
    [79, 84, 88].forEach((n) => tone(s, o, { type: 'triangle', freq: m(n), t: t + 0.6, dur: 0.8, peak: 0.13 }));
    tone(s, o, { type: 'sine', freq: m(96), t: t + 0.8, dur: 0.4, peak: 0.06 });
  },

  // Chest/lock opening: two clicks then a glittering arpeggio
  unlock(s, o, t) {
    [0, 0.09].forEach((d) => {
      noise(s, o, { t: t + d, dur: 0.03, peak: 0.1, filter: 'highpass', freq: 4000 });
    });
    [84, 88, 91, 96].forEach((n, i) => {
      tone(s, o, { type: 'triangle', freq: m(n), t: t + 0.15 + i * 0.06, dur: 0.18, peak: 0.13 });
    });
  },

  // Tile flip: a dry wooden click with a small pitched body; pitch climbs with the tile index
  'tile-flip'(s, o, t, variant = 0) {
    const i = Math.min(TILE_FLIP_LADDER.length - 1, Math.max(0, Math.floor(variant)));
    const n = TILE_FLIP_LADDER[i]!;
    tone(s, o, { type: 'triangle', freq: m(n), freqEnd: m(n - 3), sweep: 0.05, t, dur: 0.07, peak: 0.2, attack: 0.004, lowpass: 3200 });
    noise(s, o, { t, dur: 0.03, peak: 0.1, filter: 'bandpass', freq: 1800 + i * 120, q: 1.4 });
  },

  // Chest opening (~0.9 s): wooden creak, a soft thunk of the lid, then a sparkle arpeggio
  'chest-open'(s, o, t) {
    tone(s, o, { type: 'triangle', freq: m(45), freqEnd: m(52), t, dur: 0.3, peak: 0.1, attack: 0.08, lowpass: 900 });
    tone(s, o, { type: 'triangle', freq: m(52), freqEnd: m(49), t: t + 0.1, dur: 0.2, peak: 0.06, attack: 0.05, lowpass: 900 });
    noise(s, o, { t, dur: 0.3, peak: 0.06, attack: 0.1, filter: 'bandpass', freq: 500, freqEnd: 900, q: 5 });
    tone(s, o, { type: 'triangle', freq: m(50), freqEnd: m(41), t: t + 0.26, dur: 0.1, peak: 0.16 });
    [72, 76, 79, 84, 88, 91].forEach((n, i) => {
      const at = t + 0.32 + i * 0.07;
      tone(s, o, { type: 'triangle', freq: m(n), t: at, dur: i === 5 ? 0.22 : 0.17, peak: 0.1 });
      tone(s, o, { type: 'sine', freq: m(n + 12), t: at, dur: 0.12, peak: 0.04 });
    });
  },

  // Robot line: three cheerful bleeps
  robot(s, o, t) {
    tone(s, o, { type: 'square', freq: m(69), freqEnd: m(76), t, dur: 0.08, peak: 0.1, lowpass: 2200 });
    tone(s, o, { type: 'square', freq: m(64), t: t + 0.1, dur: 0.08, peak: 0.1, lowpass: 2200 });
    tone(s, o, { type: 'square', freq: m(72), freqEnd: m(60), t: t + 0.2, dur: 0.14, peak: 0.1, lowpass: 2200 });
    tone(s, o, { type: 'triangle', freq: m(57), t, dur: 0.34, peak: 0.08 });
  },

  // ───────────────────────── Math island ─────────────────────────

  // Column mine: a stone slot cracks open (chips + a short pitched knock). Each consecutive column
  // within CRACK_CHAIN_SECONDS is exactly one semitone higher, so a 5-digit answer climbs a small scale.
  'crack-step'(s, o, t) {
    const step = chainStep(s, 'crack', t, CRACK_CHAIN_SECONDS, CRACK_MAX_STEPS);
    tone(s, o, { type: 'triangle', freq: m(CRACK_BASE_MIDI + step), freqEnd: m(CRACK_BASE_MIDI + step - 3), t, dur: 0.09, peak: 0.22, attack: 0.004, lowpass: 3000 });
    tone(s, o, { type: 'sine', freq: m(CRACK_BASE_MIDI + 24 + step), freqEnd: m(CRACK_BASE_MIDI + 22 + step), t: t + 0.01, dur: 0.07, peak: 0.06, attack: 0.004 });
    noise(s, o, { t, dur: 0.05, peak: 0.12, attack: 0.002, filter: 'bandpass', freq: 2400, q: 1.2 });
  },

  // Carry block lands on the next column: a small dry wooden "tok" and one smaller bounce
  'carry-tok'(s, o, t) {
    tone(s, o, { type: 'triangle', freq: m(67), freqEnd: m(58), t, dur: 0.07, peak: 0.22, attack: 0.003, lowpass: 2200 });
    noise(s, o, { t, dur: 0.02, peak: 0.08, attack: 0.002, filter: 'bandpass', freq: 1400, q: 1.2 });
    tone(s, o, { type: 'triangle', freq: m(62), freqEnd: m(55), t: t + 0.1, dur: 0.06, peak: 0.11, attack: 0.003, lowpass: 2000 });
  },

  // Minecart whistle: a bright two-note toot with a little breath. A streak (calls within
  // CART_WHISTLE_CHAIN_SECONDS) climbs a whole tone per call; a brake resets it.
  'cart-whistle'(s, o, t) {
    const k = chainStep(s, 'whistle', t, CART_WHISTLE_CHAIN_SECONDS, CART_WHISTLE_MAX_STEPS) * CART_WHISTLE_STEP_SEMITONES;
    tone(s, o, { type: 'sine', freq: m(81 + k), t, dur: 0.14, peak: 0.12, attack: 0.02 });
    tone(s, o, { type: 'sine', freq: m(81 + k), t, dur: 0.14, peak: 0.07, attack: 0.02, detune: 9 });
    tone(s, o, { type: 'sine', freq: m(86 + k), freqEnd: m(87 + k), sweep: 0.2, t: t + 0.2, dur: 0.32, peak: 0.12, attack: 0.02 });
    tone(s, o, { type: 'sine', freq: m(86 + k), freqEnd: m(87 + k), sweep: 0.2, t: t + 0.2, dur: 0.32, peak: 0.07, attack: 0.02, detune: 9 });
    noise(s, o, { t, dur: 0.5, peak: 0.04, attack: 0.03, filter: 'bandpass', freq: 2600, q: 2 });
  },

  // Miss on the rails: a soft falling squeal and a gentle bump. Never derails, never shames.
  'cart-brake'(s, o, t) {
    chains.get(s)!.whistle = null;
    noise(s, o, { t, dur: 0.34, peak: 0.08, attack: 0.03, filter: 'bandpass', freq: 3200, freqEnd: 900, q: 7 });
    tone(s, o, { type: 'sine', freq: m(88), freqEnd: m(76), t, dur: 0.34, peak: 0.04, attack: 0.03, lowpass: 2500 });
    tone(s, o, { type: 'triangle', freq: m(48), freqEnd: m(41), t: t + 0.34, dur: 0.14, peak: 0.12, attack: 0.006, lowpass: 500 });
    noise(s, o, { t: t + 0.34, dur: 0.1, peak: 0.06, filter: 'lowpass', freq: 400 });
  },

  // A finished tower floor: a heavy but soft clunk, a wooden knock, a dust puff
  'tower-clunk'(s, o, t) {
    tone(s, o, { type: 'triangle', freq: m(43), freqEnd: m(34), t, dur: 0.2, peak: 0.26, attack: 0.004 });
    tone(s, o, { type: 'triangle', freq: m(55), freqEnd: m(47), t, dur: 0.1, peak: 0.12, attack: 0.004, lowpass: 900 });
    noise(s, o, { t, dur: 0.025, peak: 0.08, attack: 0.002, filter: 'bandpass', freq: 1200, q: 1 });
    noise(s, o, { t: t + 0.02, dur: 0.3, peak: 0.06, attack: 0.03, filter: 'lowpass', freq: 900, freqEnd: 300 });
  },

  // Water pours into the well: three quick bubbles, each rising, the pitch drifting down
  'well-glug'(s, o, t) {
    [67, 64, 60].forEach((n, i) => {
      const at = t + [0, 0.1, 0.19][i]!;
      const peak = [0.15, 0.13, 0.11][i]!;
      tone(s, o, { type: 'sine', freq: m(n), freqEnd: m(n + 8), sweep: 0.06, t: at, dur: 0.08, peak, attack: 0.004 });
      tone(s, o, { type: 'triangle', freq: m(n + 12), freqEnd: m(n + 20), sweep: 0.06, t: at, dur: 0.06, peak: 0.05, attack: 0.004, lowpass: 1800 });
    });
    noise(s, o, { t, dur: 0.06, peak: 0.04, filter: 'bandpass', freq: 1800, q: 1 });
  },

  // A full well: a rising jet of spray, a warm chord, a sparkle run, a held shimmer
  fountain(s, o, t) {
    noise(s, o, { t, dur: 0.7, peak: 0.08, attack: 0.15, filter: 'bandpass', freq: 1200, freqEnd: 4200, q: 0.8 });
    [60, 64, 67].forEach((n) => tone(s, o, { type: 'triangle', freq: m(n), t: t + 0.05, dur: 0.6, peak: 0.07, attack: 0.03 }));
    [84, 88, 91, 96, 100].forEach((n, i) => {
      tone(s, o, { type: 'sine', freq: m(n), t: t + 0.2 + i * 0.07, dur: 0.2, peak: 0.05 });
    });
    tone(s, o, { type: 'sine', freq: m(96), t: t + 0.6, dur: 0.4, peak: 0.07 });
    tone(s, o, { type: 'sine', freq: m(91), t: t + 0.6, dur: 0.4, peak: 0.05 });
  },

  // One-shot fuse sizzle: quiet high-passed hiss with a few crackles. For a continuous hiss that
  // lasts as long as the fuse, use startFuseHiss() below.
  'fuse-hiss'(s, o, t) {
    noise(s, o, { t, dur: 1, peak: 0.045, attack: 0.12, filter: 'highpass', freq: 3500, q: 0.7 });
    noise(s, o, { t, dur: 0.9, peak: 0.02, attack: 0.1, filter: 'highpass', freq: 6000, q: 0.7 });
    [0.18, 0.47, 0.71].forEach((d) => noise(s, o, { t: t + d, dur: 0.012, peak: 0.05, filter: 'highpass', freq: 4500 }));
  },

  // The fuse runs out: a soft "pff" and a small low bloop. Not an explosion.
  'fuse-pop'(s, o, t) {
    noise(s, o, { t, dur: 0.12, peak: 0.1, attack: 0.004, filter: 'bandpass', freq: 2200, freqEnd: 500, q: 0.7 });
    noise(s, o, { t, dur: 0.18, peak: 0.06, attack: 0.01, filter: 'lowpass', freq: 800 });
    tone(s, o, { type: 'sine', freq: m(57), freqEnd: m(48), t, dur: 0.12, peak: 0.1, attack: 0.006 });
  },

  // Arrival on the other island: a rising swirl that blooms into a shimmering major chord
  portal(s, o, t) {
    tone(s, o, { type: 'sine', freq: m(48), freqEnd: m(84), t, dur: 0.9, peak: 0.07, attack: 0.12 });
    tone(s, o, { type: 'triangle', freq: m(55), freqEnd: m(79), t, dur: 0.9, peak: 0.04, attack: 0.12, lowpass: 1800 });
    noise(s, o, { t, dur: 0.9, peak: 0.04, attack: 0.2, filter: 'bandpass', freq: 600, freqEnd: 3000, q: 1.2 });
    [72, 76, 79, 84].forEach((n) => tone(s, o, { type: 'triangle', freq: m(n), t: t + 0.55, dur: 1, peak: 0.07, attack: 0.05 }));
    tone(s, o, { type: 'sine', freq: m(96), t: t + 0.8, dur: 0.6, peak: 0.04, attack: 0.05 });
  },

  // Equal bars: two soft hand-claps together, then a bright major-third chime
  'high-five'(s, o, t) {
    noise(s, o, { t, dur: 0.045, peak: 0.1, attack: 0.002, filter: 'bandpass', freq: 1800, q: 1 });
    noise(s, o, { t: t + 0.012, dur: 0.045, peak: 0.07, attack: 0.002, filter: 'bandpass', freq: 1100, q: 1 });
    tone(s, o, { type: 'triangle', freq: m(55), freqEnd: m(45), t, dur: 0.08, peak: 0.12, attack: 0.004 });
    tone(s, o, { type: 'triangle', freq: m(84), t: t + 0.05, dur: 0.4, peak: 0.09 });
    tone(s, o, { type: 'triangle', freq: m(88), t: t + 0.05, dur: 0.4, peak: 0.09 });
    tone(s, o, { type: 'sine', freq: m(96), t: t + 0.12, dur: 0.35, peak: 0.05 });
  },
};

export const SFX_NAMES = Object.keys(SFX_RECIPES) as SfxName[];
