/**
 * Phase-2 sounds (SND2): block-land octave pair, row-fuse chord, fence tock, tile slap, beam zap and
 * fizzle, merge chunk, cart whoosh, drain, hammer, bridge block, lava plop, case closed, combo, lantern out.
 * Each must be a real recipe (several voices, its own sound, not a copy), safe for a child, and keep the
 * character its design asks for. Recipes are called directly on a fake context.
 */
import { describe, expect, it } from 'vitest';
import { createAudio } from '../../../src/audio';
import {
  BLOCK_LAND_OCTAVE_SEMITONES,
  BLOCK_LAND_PAIR_SECONDS,
  COMBO_CHAIN_SECONDS,
  COMBO_LADDER,
  COMBO_MAX_STEPS,
  MATH_SFX_NAMES,
  PHASE2_SFX_NAMES,
  SFX_NAMES,
  SFX_RECIPES,
} from '../../../src/audio/sfx';
import { MAX_VOICE_PEAK, midiToFreq } from '../../../src/audio/synth';
import type { SfxName } from '../../../src/core/types';
import { capture, engine, rig, span, worstSum, type Voice } from './fakes';

const NAMES = [...PHASE2_SFX_NAMES] as SfxName[];
const f = midiToFreq;

function call(name: SfxName, r = rig(), t = 1): { voices: Voice[]; r: ReturnType<typeof rig> } {
  const voices = capture(r.ctx, () => SFX_RECIPES[name](r.synth, r.out, t));
  return { voices, r };
}
const tonal = (vs: Voice[]) => vs.filter((v) => v.kind === 'osc');
const noisy = (vs: Voice[]) => vs.filter((v) => v.kind === 'noise');
const sig = (name: SfxName) =>
  call(name).voices.map((v) => `${v.kind}/${v.wave}/${Math.round(v.f0)}/${(v.stop - v.start).toFixed(3)}`).join('|');
/** The same, but only the pitches and timings (peaks ignored), to catch a recipe that is a quieter or louder copy. */
const shape = (name: SfxName) =>
  call(name).voices.map((v) => `${v.kind}/${v.wave}/${Math.round(v.f0)}/${Math.round(v.f1)}/${(v.start - 1).toFixed(3)}/${(v.stop - v.start).toFixed(3)}`).join('|');

describe('phase-2 sounds: every name is a real recipe', () => {
  it('lists the 15 names, all in SFX_NAMES, none already a math-island name', () => {
    expect(NAMES).toHaveLength(15);
    expect(new Set(NAMES).size).toBe(15);
    for (const n of NAMES) {
      expect(SFX_NAMES).toContain(n);
      expect((MATH_SFX_NAMES as readonly string[]).includes(n)).toBe(false);
    }
  });

  it.each(NAMES)('%s: a layered recipe (not a one-note blip), with its own body', (name) => {
    expect(typeof SFX_RECIPES[name]).toBe('function');
    const { voices } = call(name);
    // the stand-ins were a single plain voice; a real recipe layers at least three
    expect(voices.length, name).toBeGreaterThanOrEqual(3);
    expect(SFX_RECIPES[name].toString()).not.toMatch(/PLACEHOLDER/);
    expect(SFX_RECIPES[name].toString()).not.toMatch(/SFX_RECIPES\[/); // not delegating to another sound
  });

  it('no two sounds in the whole game schedule the same voices, and none is a re-scaled copy of another', () => {
    const sigs = SFX_NAMES.map(sig);
    expect(new Set(sigs).size).toBe(SFX_NAMES.length);
    const shapes = SFX_NAMES.map(shape);
    expect(new Set(shapes).size).toBe(SFX_NAMES.length);
  });

  it('no new sound shares its pitch material with an older sound (different first notes and lengths)', () => {
    const older = SFX_NAMES.filter((n) => !NAMES.includes(n));
    for (const n of NAMES) {
      const first = call(n).voices.map((v) => `${v.wave}${Math.round(v.f0)}`).join(',');
      for (const o of older) {
        expect(first, `${n} vs ${o}`).not.toBe(call(o).voices.map((v) => `${v.wave}${Math.round(v.f0)}`).join(','));
      }
    }
  });
});

describe('phase-2 sounds: safe for a child (never loud, never harsh)', () => {
  it.each(NAMES)('%s: every voice is click-free, under the voice peak limit and short', (name) => {
    const { voices } = call(name);
    for (const v of voices) {
      const ev = v.gain.gain.events;
      expect(ev[0]!.kind).toBe('set');
      expect(ev[0]!.value).toBeLessThanOrEqual(0.001); // starts at the floor: no click
      expect(ev.at(-1)!.value).toBe(0); // ends at 0 before the source stops
      for (const e of ev) expect(e.value).toBeLessThanOrEqual(MAX_VOICE_PEAK);
      expect(v.stop).toBeGreaterThan(v.start);
      expect(v.stop - v.start).toBeLessThan(2);
    }
    expect(span(voices)).toBeLessThan(2);
    expect(worstSum(voices)).toBeLessThanOrEqual(MAX_VOICE_PEAK * 2); // many layers, but never more than two full voices
  });

  it.each(NAMES)('%s: no sawtooth, no raw squares, no shrill pitches', (name) => {
    for (const v of tonal(call(name).voices)) {
      expect(v.wave).not.toBe('sawtooth');
      if (v.wave === 'square') {
        expect(v.lowpass).not.toBeNull();
        expect(v.lowpass!).toBeLessThanOrEqual(3500);
      }
      expect(Math.max(v.f0, v.f1)).toBeLessThan(3000);
      expect(Math.min(v.f0, v.f1)).toBeGreaterThan(20);
    }
  });

  it('none is louder than the loudest older sound (worst-case summed peak), and all are quiet enough for a budget speaker', () => {
    const older = SFX_NAMES.filter((n) => !NAMES.includes(n));
    const loudestOld = Math.max(...older.map((n) => worstSum(call(n).voices)));
    for (const n of NAMES) {
      const w = worstSum(call(n).voices);
      expect(w, n).toBeLessThanOrEqual(loudestOld);
      expect(w, n).toBeLessThanOrEqual(0.55);
    }
  });

  it('the feedback for a wrong or lost moment is gentle: soft voices, low total, no square waves', () => {
    for (const n of ['beam-fizzle', 'lava-plop', 'lantern-out'] as const) {
      const { voices } = call(n);
      expect(worstSum(voices), n).toBeLessThanOrEqual(0.3);
      expect(Math.max(...voices.map((v) => v.peak)), n).toBeLessThanOrEqual(0.17);
      expect(voices.some((v) => v.wave === 'square'), n).toBe(false);
    }
  });

  it('is deterministic: the same first call on a fresh synth makes the same notes', () => {
    for (const n of NAMES) {
      const a = call(n).voices.map((v) => [v.kind, v.wave, v.start, v.stop, v.f0, v.f1, v.peak]);
      const b = call(n).voices.map((v) => [v.kind, v.wave, v.start, v.stop, v.f0, v.f1, v.peak]);
      expect(a, n).toEqual(b);
    }
  });

  it('everything starts at the requested time or later', () => {
    for (const n of NAMES) for (const v of call(n, rig(), 5).voices) expect(v.start, n).toBeGreaterThanOrEqual(5);
  });
});

describe('block-land: the octave pair', () => {
  it('the twin (a call right after a landing) is the same sound exactly one octave higher, a little lighter', () => {
    const r = rig();
    const base = call('block-land', r, 1).voices;
    const twin = call('block-land', r, 1.3).voices;
    expect(twin).toHaveLength(base.length);
    expect(BLOCK_LAND_OCTAVE_SEMITONES).toBe(12);
    for (let i = 0; i < base.length; i++) {
      if (base[i]!.kind !== 'osc') continue;
      expect(twin[i]!.f0 / base[i]!.f0).toBeCloseTo(2, 5);
      expect(twin[i]!.f1 / base[i]!.f1).toBeCloseTo(2, 5);
      expect(twin[i]!.stop - twin[i]!.start).toBeCloseTo(base[i]!.stop - base[i]!.start, 5);
      expect(twin[i]!.peak).toBeLessThan(base[i]!.peak);
    }
  });

  it('the pair is over after the twin: the next call is a base landing again, and so on (base, twin, base, twin)', () => {
    const r = rig();
    const bodyOf = (t: number) => call('block-land', r, t).voices[0]!.f0;
    const a = bodyOf(1);
    const b = bodyOf(1.3);
    const c = bodyOf(1.6);
    const d = bodyOf(1.9);
    expect(b).toBeCloseTo(a * 2, 5);
    expect(c).toBeCloseTo(a, 5);
    expect(d).toBeCloseTo(a * 2, 5);
  });

  it('a landing later than the pair window is a new block (base pitch), never a twin', () => {
    const r = rig();
    const a = call('block-land', r, 1).voices[0]!.f0;
    const later = call('block-land', r, 1 + BLOCK_LAND_PAIR_SECONDS + 0.05).voices[0]!.f0;
    expect(later).toBeCloseTo(a, 5);
    // exactly inside the window it is the twin
    const r2 = rig();
    call('block-land', r2, 1);
    expect(call('block-land', r2, 1 + BLOCK_LAND_PAIR_SECONDS).voices[0]!.f0).toBeCloseTo(a * 2, 5);
  });

  it('two engines keep separate pairs', () => {
    const r1 = rig();
    const r2 = rig();
    const a = call('block-land', r1, 1).voices[0]!.f0;
    expect(call('block-land', r2, 1.2).voices[0]!.f0).toBeCloseTo(a, 5);
  });

  it('is a soft stone tonk: a low body, short, with a dust puff', () => {
    const { voices } = call('block-land');
    expect(Math.min(...tonal(voices).map((v) => v.f0))).toBeLessThan(150);
    expect(span(voices)).toBeLessThan(0.3);
    expect(noisy(voices).length).toBeGreaterThanOrEqual(1);
  });
});

describe('row-fuse: the rising chord', () => {
  it('stacks six notes upward (each later and higher), ends them together, then a thump and a sparkle', () => {
    const { voices } = call('row-fuse');
    const chord = tonal(voices).filter((v) => v.wave === 'triangle' && v.f0 > f(55));
    expect(chord).toHaveLength(6);
    for (let i = 1; i < chord.length; i++) {
      expect(chord[i]!.start).toBeGreaterThan(chord[i - 1]!.start);
      expect(chord[i]!.f0).toBeGreaterThan(chord[i - 1]!.f0);
      expect(chord[i]!.stop).toBeCloseTo(chord[0]!.stop, 2); // they release as one chord
    }
    // a major chord on C: root, third and fifth are all present (60, 64, 67)
    const pcs = new Set(chord.map((v) => Math.round(12 * Math.log2(v.f0 / 440) + 69) % 12));
    expect([...pcs].sort((a, b) => a - b)).toEqual([0, 4, 7]);
    const low = tonal(voices).filter((v) => v.f0 < f(50));
    expect(low.length).toBeGreaterThanOrEqual(1);
    expect(Math.max(...tonal(voices).map((v) => v.f0))).toBeGreaterThan(f(90)); // the sparkle
  });

  it('is a bigger moment than one answer: longer than 1 s and fuller than correct', () => {
    const rowFuse = call('row-fuse').voices;
    expect(span(rowFuse)).toBeGreaterThan(1);
    expect(span(rowFuse)).toBeLessThan(1.6);
    expect(rowFuse.length).toBeGreaterThan(call('correct').voices.length);
  });
});

describe('table, fence and merge knocks', () => {
  it('fence-tock is a short hollow wooden knock: a low-mid body, a click, under 150 ms', () => {
    const { voices } = call('fence-tock');
    expect(span(voices)).toBeLessThan(0.15);
    expect(noisy(voices).length).toBeGreaterThanOrEqual(1);
    const body = tonal(voices)[0]!;
    expect(body.f1).toBeLessThan(body.f0); // it drops
    expect(body.f0).toBeLessThan(f(64));
    expect(body.lowpass).not.toBeNull();
  });

  it('fence-tock is drier and lower than carry-tok', () => {
    const tock = tonal(call('fence-tock').voices)[0]!;
    const tok = tonal(call('carry-tok').voices)[0]!;
    expect(tock.f0).toBeLessThan(tok.f0);
  });

  it('tile-slap is flat and noisy: two noise layers around a low pad of body, no ringing pitch', () => {
    const { voices } = call('tile-slap');
    expect(noisy(voices).length).toBeGreaterThanOrEqual(2);
    for (const v of tonal(voices)) expect(v.f0).toBeLessThan(f(60));
    expect(span(voices)).toBeLessThan(0.2);
  });

  it('merge-chunk is a heavy low chunk (under 150 Hz body) with a small ching afterwards', () => {
    const { voices } = call('merge-chunk');
    const t = tonal(voices);
    const body = t[0]!;
    expect(body.f0).toBeLessThan(150);
    const ching = t.filter((v) => v.f0 > f(72));
    expect(ching.length).toBeGreaterThanOrEqual(2);
    for (const c of ching) expect(c.start).toBeGreaterThan(body.start);
    expect(span(voices)).toBeLessThan(0.4);
  });

  it('fence-tock, tile-slap and merge-chunk are three different registers (the child can tell them apart)', () => {
    const avg = (n: SfxName) => { const t = tonal(call(n).voices); return t.reduce((a, v) => a + Math.log2(v.f0), 0) / t.length; };
    const a = [avg('fence-tock'), avg('tile-slap'), avg('merge-chunk')];
    expect(new Set(a.map((x) => x.toFixed(2))).size).toBe(3);
  });
});

describe('beam-zap and beam-fizzle', () => {
  it('zap rises fast by about two octaves, shimmers and ends with a crystal ting', () => {
    const { voices } = call('beam-zap');
    const rise = tonal(voices)[0]!;
    expect(rise.f1 / rise.f0).toBeGreaterThan(Math.pow(2, 1.5));
    expect(noisy(voices).some((v) => v.f1 > v.f0)).toBe(true); // a noise sweep upward
    const ting = tonal(voices).filter((v) => v.start > rise.start + 0.1);
    expect(ting.length).toBeGreaterThanOrEqual(2);
    expect(span(voices)).toBeLessThan(0.45);
  });

  it('fizzle falls: every tonal voice glides down, softly, and the hiss is high-passed noise', () => {
    const { voices } = call('beam-fizzle');
    for (const v of tonal(voices)) expect(v.f1).toBeLessThan(v.f0);
    expect(noisy(voices).some((v) => v.filterType === 'highpass')).toBe(true);
    expect(Math.max(...voices.map((v) => v.peak))).toBeLessThanOrEqual(0.1);
  });

  it('zap and fizzle are opposites: one up, one down, and the fizzle is quieter', () => {
    const zap = call('beam-zap').voices;
    const fizzle = call('beam-fizzle').voices;
    expect(tonal(zap)[0]!.f1).toBeGreaterThan(tonal(zap)[0]!.f0);
    expect(tonal(fizzle)[0]!.f1).toBeLessThan(tonal(fizzle)[0]!.f0);
    expect(worstSum(fizzle)).toBeLessThan(worstSum(zap) + 0.05);
  });
});

describe('cart-whoosh and drain', () => {
  it('whoosh: air up then air down (two sweeps in opposite directions), a low rumble and three rail ticks', () => {
    const { voices } = call('cart-whoosh');
    const sweeps = noisy(voices).filter((v) => v.stop - v.start > 0.2);
    expect(sweeps).toHaveLength(2);
    expect(sweeps[0]!.f1).toBeGreaterThan(sweeps[0]!.f0);
    expect(sweeps[1]!.f1).toBeLessThan(sweeps[1]!.f0);
    expect(sweeps[1]!.start).toBeGreaterThan(sweeps[0]!.start);
    expect(noisy(voices).filter((v) => v.stop - v.start < 0.1)).toHaveLength(3);
    expect(tonal(voices).some((v) => v.f0 < 100)).toBe(true);
    expect(span(voices)).toBeGreaterThan(0.5);
    expect(span(voices)).toBeLessThan(1);
  });

  it('drain: four bubbles that sink, each later and lower than the one before, spaced wider and wider', () => {
    const { voices } = call('drain');
    const bubbles = tonal(voices).filter((v) => v.wave === 'sine' && v.stop - v.start < 0.2);
    expect(bubbles).toHaveLength(4);
    const starts = bubbles.map((b) => b.start);
    for (let i = 0; i < 4; i++) {
      expect(bubbles[i]!.f1).toBeLessThan(bubbles[i]!.f0); // each bubble glides down
      if (i > 0) expect(bubbles[i]!.f0).toBeLessThan(bubbles[i - 1]!.f0);
    }
    const gaps = starts.slice(1).map((s, i) => s - starts[i]!);
    expect(gaps[1]!).toBeGreaterThan(gaps[0]!);
    expect(gaps[2]!).toBeGreaterThan(gaps[1]!);
    expect(span(voices)).toBeLessThan(1.1);
  });

  it('drain is the opposite of well-glug: it sinks where the glug climbs', () => {
    const glug = tonal(call('well-glug').voices).filter((v) => v.wave === 'sine');
    for (const g of glug) expect(g.f1).toBeGreaterThan(g.f0);
    for (const d of tonal(call('drain').voices).filter((v) => v.wave === 'sine')) expect(d.f1).toBeLessThan(d.f0);
  });
});

describe('citadel sounds', () => {
  it('hammer: a low dull strike, a spark of noise and a ring that outlasts the strike (a bright ting)', () => {
    const { voices } = call('hammer');
    const strike = tonal(voices).find((v) => v.wave === 'triangle' && v.f0 < 200)!;
    const ring = tonal(voices).filter((v) => v.wave === 'sine' && v.f0 > f(80));
    expect(ring.length).toBeGreaterThanOrEqual(2);
    for (const r of ring) expect(r.stop - r.start).toBeGreaterThan(strike.stop - strike.start);
    expect(Math.max(...ring.map((r) => r.stop - r.start))).toBeGreaterThan(0.3);
    expect(noisy(voices).some((v) => v.filterType === 'highpass')).toBe(true); // sparks
    expect(noisy(voices).some((v) => v.filterType === 'bandpass')).toBe(true); // the strike click
    expect(span(voices)).toBeLessThan(0.6);
  });

  it('bridge-block: a slide first, then a thunk, then a bright click-in a beat after that', () => {
    const { voices } = call('bridge-block');
    const slide = noisy(voices).find((v) => v.filterType === 'bandpass')!;
    expect(slide.f1).toBeGreaterThan(slide.f0);
    const thunk = tonal(voices).find((v) => v.wave === 'triangle')!;
    expect(thunk.start).toBeGreaterThan(slide.start);
    expect(thunk.f0).toBeLessThan(f(60));
    const clicks = tonal(voices).filter((v) => v.wave === 'sine');
    expect(clicks.length).toBeGreaterThanOrEqual(2);
    for (const c of clicks) expect(c.start).toBeGreaterThan(thunk.start);
    expect(span(voices)).toBeLessThan(0.4);
  });

  it('lava-plop: a funny round bloop that rises, a second smaller one, a warm low glop; never scary', () => {
    const { voices } = call('lava-plop');
    const bloops = tonal(voices).filter((v) => v.wave === 'sine' && v.f1 > v.f0);
    expect(bloops.length).toBeGreaterThanOrEqual(2);
    expect(bloops[1]!.start).toBeGreaterThan(bloops[0]!.start);
    expect(bloops[1]!.peak).toBeLessThan(bloops[0]!.peak);
    expect(tonal(voices).some((v) => v.f0 < 100 && v.lowpass !== null)).toBe(true);
    expect(span(voices)).toBeLessThan(0.5);
  });

  it('case-closed: a soft stamp thump, then a three-note major chime that resolves upward (rewarding)', () => {
    const { voices } = call('case-closed');
    const stamp = tonal(voices).find((v) => v.f0 < 100)!;
    const chord = tonal(voices).filter((v) => v.wave === 'triangle' && v.f0 > f(77) && v.peak < 0.1);
    expect(chord).toHaveLength(3);
    const ratios = chord.map((v) => 12 * Math.log2(v.f0 / chord[0]!.f0));
    expect(ratios.map((x) => Math.round(x))).toEqual([0, 5, 9]); // 79, 84, 88: a major chord over the 4th
    for (const c of chord) { expect(c.start).toBeGreaterThan(stamp.start); expect(c.start).toBeCloseTo(chord[0]!.start, 3); }
    const lead = tonal(voices).find((v) => v.start > stamp.start && v.start < chord[0]!.start && v.f0 > f(70))!;
    expect(lead.f0).toBeLessThan(chord[0]!.f0); // 74 -> 79: it steps up into the chord
    expect(span(voices)).toBeGreaterThan(0.6);
    expect(span(voices)).toBeLessThan(1.2);
  });

  it('lantern-out: a sigh that sinks, a wick hiss and a breath; soft and short', () => {
    const { voices } = call('lantern-out');
    for (const v of tonal(voices)) expect(v.f1).toBeLessThan(v.f0);
    expect(noisy(voices).some((v) => v.filterType === 'highpass')).toBe(true);
    expect(noisy(voices).some((v) => v.filterType === 'lowpass')).toBe(true);
    expect(span(voices)).toBeLessThan(0.55);
    expect(worstSum(voices)).toBeLessThanOrEqual(0.25);
  });

  it('lantern-out does not copy the wrong sound, and is softer than it', () => {
    expect(sig('lantern-out')).not.toBe(sig('wrong'));
    expect(worstSum(call('lantern-out').voices)).toBeLessThan(worstSum(call('wrong').voices));
  });
});

describe('combo: one rung higher per torch', () => {
  const lead = (vs: Voice[]) => tonal(vs).filter((v) => v.wave === 'triangle')[0]!.f0;

  it('climbs the pentatonic ladder on every call in a row, then holds the top rung', () => {
    const r = rig();
    const pitches: number[] = [];
    for (let i = 0; i < COMBO_LADDER.length + 3; i++) pitches.push(lead(call('combo', r, 1 + i * 5).voices));
    for (let i = 0; i <= COMBO_MAX_STEPS; i++) expect(pitches[i]!).toBeCloseTo(f(COMBO_LADDER[i]!), 3);
    for (let i = 1; i <= COMBO_MAX_STEPS; i++) expect(pitches[i]!).toBeGreaterThan(pitches[i - 1]!);
    for (let i = COMBO_MAX_STEPS + 1; i < pitches.length; i++) expect(pitches[i]!).toBe(pitches[COMBO_MAX_STEPS]);
    expect(Math.max(...COMBO_LADDER) + 12).toBeLessThan(96);
  });

  it('every rung is a pentatonic step within the major scale of C (never a clash)', () => {
    const allowed = new Set([0, 2, 4, 7, 9]);
    for (const n of COMBO_LADDER) expect(allowed.has(n % 12), String(n)).toBe(true);
    for (let i = 1; i < COMBO_LADDER.length; i++) expect(COMBO_LADDER[i]!).toBeGreaterThan(COMBO_LADDER[i - 1]!);
  });

  it('survives the slow gaps between torches (a word takes seconds) but restarts after COMBO_CHAIN_SECONDS', () => {
    expect(COMBO_CHAIN_SECONDS).toBeGreaterThanOrEqual(20);
    const r = rig();
    const first = lead(call('combo', r, 1).voices);
    const second = lead(call('combo', r, 1 + 12).voices);
    expect(second).toBeGreaterThan(first);
    const third = lead(call('combo', r, 1 + 12 + COMBO_CHAIN_SECONDS).voices); // exactly at the limit: still a streak
    expect(third).toBeGreaterThan(second);
    const restarted = lead(call('combo', r, 1 + 12 + COMBO_CHAIN_SECONDS + COMBO_CHAIN_SECONDS + 1).voices);
    expect(restarted).toBe(first);
  });

  it('a wrong answer or a lost lantern ends the streak: the next torch starts low again', () => {
    for (const breaker of ['wrong', 'lantern-out'] as const) {
      const r = rig();
      const first = lead(call('combo', r, 1).voices);
      lead(call('combo', r, 2).voices);
      expect(lead(call('combo', r, 3).voices)).toBeGreaterThan(first);
      call(breaker, r, 4);
      expect(lead(call('combo', r, 5).voices), breaker).toBe(first);
    }
  });

  it('is a bright pluck pair with a soft "fwoomf", short and bright: under 0.5 s', () => {
    const { voices } = call('combo');
    expect(noisy(voices).length).toBeGreaterThanOrEqual(1);
    const t = tonal(voices);
    expect(t.length).toBeGreaterThanOrEqual(3);
    // the second note is a fifth above the first (7 semitones), a beat later
    expect(t[1]!.f0 / t[0]!.f0).toBeCloseTo(Math.pow(2, 7 / 12), 3);
    expect(t[1]!.start).toBeGreaterThan(t[0]!.start);
    expect(span(voices)).toBeLessThan(0.5);
  });

  it('two engines keep separate streaks', () => {
    const r1 = rig();
    const r2 = rig();
    const a = lead(call('combo', r1, 1).voices);
    call('combo', r1, 2);
    expect(lead(call('combo', r2, 3).voices)).toBe(a);
  });
});

describe('phase-2 sounds through createAudio', () => {
  it('all 15 make voices on the sfx bus and respect the sfx volume', () => {
    const { audio, ctx } = engine();
    audio.setVolumes(0, 1);
    for (const n of NAMES) {
      const before = ctx.gains.length;
      audio.sfx(n);
      expect(ctx.gains.length - before, n).toBeGreaterThan(2);
      ctx.currentTime += 5;
    }
  });

  it('silent while suspended and a no-op without a context', () => {
    const { audio, ctx } = engine();
    ctx.state = 'suspended';
    for (const n of NAMES) expect(() => audio.sfx(n)).not.toThrow();
    expect(ctx.oscs).toHaveLength(0);
    const silent = createAudio({ contextCtor: null, doc: null });
    for (const n of NAMES) expect(() => silent.sfx(n)).not.toThrow();
  });

  it('block-land called twice a beat apart makes an octave pair; a third call starts the next pair', () => {
    const { audio, ctx } = engine();
    const body = () => { const n = ctx.oscs.length; audio.sfx('block-land'); return ctx.oscs[n]!.frequency.events[0]!.value; };
    const a = body();
    ctx.currentTime += 0.3;
    const b = body();
    ctx.currentTime += 0.3;
    const c = body();
    expect(b / a).toBeCloseTo(2, 5);
    expect(c / a).toBeCloseTo(1, 5);
  });

  it('combo climbs through the engine and a wrong answer resets it', () => {
    const { audio, ctx } = engine();
    const lead = () => {
      const n = ctx.oscs.length;
      audio.sfx('combo');
      return ctx.oscs[n]!.frequency.events[0]!.value;
    };
    const a = lead();
    ctx.currentTime += 3;
    const b = lead();
    expect(b).toBeGreaterThan(a);
    audio.sfx('wrong');
    ctx.currentTime += 3;
    expect(lead()).toBe(a);
  });

  it('a minute of play with every phase-2 sound never leaves a voice running (every source stops)', () => {
    const { audio, ctx } = engine();
    for (let i = 0; i < 40; i++) {
      for (const n of NAMES) audio.sfx(n);
      ctx.currentTime += 1.5;
    }
    for (const o of ctx.oscs) { expect(o.stopped).not.toBeNull(); expect(o.stopped!).toBeGreaterThan(o.started!); }
    for (const s of ctx.sources.slice(1)) { expect(s.stopped).not.toBeNull(); expect(s.stopped!).toBeGreaterThan(s.started!); }
  });
});
