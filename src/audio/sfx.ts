/**
 * One synthesized recipe per SfxName: short, chunky, 8-bit-adjacent, pleasant.
 * Correct answers sound rewarding; wrong answers are soft and descending, never
 * harsh. Every voice peaks at <= 0.3 (enforced by synth.ts); recipes stay lower.
 */
import type { SfxName } from '../core/types';
import { midiToFreq as m, noise, tone, type Synth } from './synth';

export type SfxRecipe = (s: Synth, out: AudioNode, t: number) => void;

export const SFX_RECIPES: Record<SfxName, SfxRecipe> = {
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

  // Item pickup: quick two-note bloop upward
  pickup(s, o, t) {
    tone(s, o, { type: 'square', freq: m(79), t, dur: 0.06, peak: 0.1, lowpass: 3500 });
    tone(s, o, { type: 'square', freq: m(86), t: t + 0.06, dur: 0.12, peak: 0.1, lowpass: 3500 });
    tone(s, o, { type: 'sine', freq: m(91), t: t + 0.06, dur: 0.12, peak: 0.06 });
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

  // Robot line: three cheerful bleeps
  robot(s, o, t) {
    tone(s, o, { type: 'square', freq: m(69), freqEnd: m(76), t, dur: 0.08, peak: 0.1, lowpass: 2200 });
    tone(s, o, { type: 'square', freq: m(64), t: t + 0.1, dur: 0.08, peak: 0.1, lowpass: 2200 });
    tone(s, o, { type: 'square', freq: m(72), freqEnd: m(60), t: t + 0.2, dur: 0.14, peak: 0.1, lowpass: 2200 });
    tone(s, o, { type: 'triangle', freq: m(57), t, dur: 0.34, peak: 0.08 });
  },
};

export const SFX_NAMES = Object.keys(SFX_RECIPES) as SfxName[];
