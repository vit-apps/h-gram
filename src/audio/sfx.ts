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
};

export const SFX_NAMES = Object.keys(SFX_RECIPES) as SfxName[];
