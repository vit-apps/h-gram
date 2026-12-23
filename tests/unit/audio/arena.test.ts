/**
 * The arena loop (SND2): a calm G-major loop whose tempo and layers follow the combo.
 * Pure helpers are tested directly; the sequencer is driven on a fake context with fake timers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ARENA_BASE_BPM,
  ARENA_BPM_PER_COMBO,
  ARENA_MAX_COMBO,
  FADE_SECONDS,
  MAX_LAYER_GAIN,
  TRACKS,
  arenaBpm,
  arenaComboAfter,
  clampCombo,
  easeBpm,
  startTrack,
  trackBpm,
  type TrackName,
} from '../../../src/audio/music';
import { createSynth, MAX_VOICE_PEAK } from '../../../src/audio/synth';
import { engine, FakeCtx, FakeNode, type FakeOsc } from './fakes';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const arena = TRACKS.arena;

/** Advance the fake clock and the fake timers together (50 ms ticks). */
function advance(ctx: FakeCtx, seconds: number, each?: () => void) {
  for (let i = 0; i < Math.round(seconds / 0.05); i++) {
    ctx.currentTime += 0.05;
    vi.advanceTimersByTime(50);
    each?.();
  }
}

function start(name: TrackName = 'arena') {
  const ctx = new FakeCtx();
  const synth = createSynth(ctx as unknown as AudioContext);
  const bus = new FakeNode() as unknown as AudioNode;
  const seq = startTrack(synth, bus, name);
  return { ctx, seq };
}

/** Start times of the kick drum (the only sine voice that begins at 130 Hz). */
const kicks = (ctx: FakeCtx): number[] =>
  ctx.oscs.filter((o: FakeOsc) => o.type === 'sine' && o.frequency.events[0]!.value === 130).map((o) => o.started!);
/** The gaps between neighbouring numbers. */
const gaps = (xs: number[]) => xs.slice(1).map((x, i) => x - xs[i]!);

describe('the arena track: shape and character', () => {
  it('is a registered track with the shared limits: 32 steps, gains <= 0.25, alt patterns the same length', () => {
    expect(arena).toBeDefined();
    expect(arena.steps).toBe(32);
    expect(arena.stepsPerBeat).toBe(2);
    for (const l of arena.layers) {
      expect(l.gain).toBeLessThanOrEqual(MAX_LAYER_GAIN);
      expect(l.notes).toHaveLength(32);
      if (l.alt) expect(l.alt).toHaveLength(32);
      if (l.minCombo !== undefined) expect(Number.isInteger(l.minCombo)).toBe(true);
    }
  });

  it('is its own music: not the day, night or boss loop', () => {
    const key = (n: TrackName) => JSON.stringify(TRACKS[n].layers.map((l) => [l.voice, l.notes]));
    for (const other of ['day', 'night', 'boss'] as const) {
      expect(key('arena')).not.toBe(key(other));
      expect(arena.bpm).not.toBe(TRACKS[other].bpm);
    }
  });

  it('is calm at rest (no combo): a pad, a bass and a plucked tune, with no drums at all', () => {
    const base = arena.layers.filter((l) => (l.minCombo ?? 0) === 0).map((l) => l.voice).sort();
    expect(base).toEqual(['bass', 'pad', 'pluck']);
  });

  it('gets busier with the combo: layers join at 1, 2, 3 and 4, in that order (kick, snare+bell, hat, arpeggio)', () => {
    const at = (c: number) => arena.layers.filter((l) => l.minCombo === c).map((l) => l.voice).sort();
    expect(at(1)).toEqual(['kick']);
    expect(at(2)).toEqual(['bell', 'snare']);
    expect(at(3)).toEqual(['hat']);
    expect(at(4)).toEqual(['lead']);
    for (const l of arena.layers) expect(l.minCombo ?? 0).toBeLessThanOrEqual(ARENA_MAX_COMBO);
  });

  it('varies from pass to pass so 20 minutes is not a tape loop: tune, bass and bells have alternates that really differ', () => {
    for (const v of ['pluck', 'bass', 'bell', 'lead'] as const) {
      const l = arena.layers.find((x) => x.voice === v)!;
      expect(l.alt, v).toBeDefined();
      expect(JSON.stringify(l.alt)).not.toBe(JSON.stringify(l.notes));
    }
  });

  it('the tune and bells stay on the G major pentatonic (G A B D E: nothing can clash) and the bass follows G | Em | C | D', () => {
    const allowed = new Set([0, 2, 4, 7, 9]); // semitones above G
    const tonic = 7; // G
    const rel = (n: number) => (n - tonic + 120) % 12;
    for (const v of ['pluck', 'bell'] as const) {
      const l = arena.layers.find((x) => x.voice === v)!;
      for (const pat of [l.notes, l.alt!]) for (const n of pat) if (typeof n === 'number') expect(allowed.has(rel(n)), `${v} ${n}`).toBe(true);
    }
    const bass = arena.layers.find((x) => x.voice === 'bass')!;
    const rootsPerBar = [0, 8, 16, 24].map((s) => bass.notes[s]);
    expect(rootsPerBar).toEqual([43, 40, 36, 38]);
  });
});

describe('combo tempo (pure)', () => {
  it('no combo is the base tempo; each level adds the same step; the top level caps', () => {
    expect(arenaBpm(0)).toBe(ARENA_BASE_BPM);
    expect(arenaBpm(1)).toBe(ARENA_BASE_BPM + ARENA_BPM_PER_COMBO);
    for (let c = 1; c <= ARENA_MAX_COMBO; c++) expect(arenaBpm(c)).toBeGreaterThan(arenaBpm(c - 1));
    expect(arenaBpm(ARENA_MAX_COMBO)).toBe(ARENA_BASE_BPM + ARENA_BPM_PER_COMBO * ARENA_MAX_COMBO);
    expect(arenaBpm(ARENA_MAX_COMBO + 50)).toBe(arenaBpm(ARENA_MAX_COMBO));
  });

  it('stays friendly: calm at rest (<= 110 bpm) and never frantic at the top (<= 150 bpm, under 1.5x)', () => {
    expect(arenaBpm(0)).toBeLessThanOrEqual(110);
    expect(arenaBpm(0)).toBeGreaterThanOrEqual(90);
    expect(arenaBpm(ARENA_MAX_COMBO)).toBeLessThanOrEqual(150);
    expect(arenaBpm(ARENA_MAX_COMBO) / arenaBpm(0)).toBeLessThan(1.5);
    expect(arenaBpm(ARENA_MAX_COMBO)).toBeGreaterThan(arenaBpm(0) * 1.2); // but the speed-up is felt
  });

  it('bad combo values count as 0 or are rounded down: NaN, Infinity, negatives, fractions, strings', () => {
    expect(clampCombo(NaN, 6)).toBe(0);
    expect(clampCombo(Infinity, 6)).toBe(0);
    expect(clampCombo(-3, 6)).toBe(0);
    expect(clampCombo(2.9, 6)).toBe(2);
    expect(clampCombo('4' as unknown as number, 6)).toBe(0);
    expect(arenaBpm(NaN)).toBe(ARENA_BASE_BPM);
    expect(arenaBpm(2.5)).toBe(arenaBpm(2));
  });

  it('the other tracks ignore the combo: a fixed tempo', () => {
    for (const n of ['day', 'night', 'boss'] as const) {
      expect(trackBpm(TRACKS[n], 5)).toBe(TRACKS[n].bpm);
      expect(TRACKS[n].combo).toBeUndefined();
    }
  });

  it('easeBpm moves toward the target, faster up than down, and never overshoots', () => {
    expect(easeBpm(100, 135, 1.5, 0.5)).toBe(101.5);
    expect(easeBpm(134.5, 135, 1.5, 0.5)).toBe(135);
    expect(easeBpm(135, 100, 1.5, 0.5)).toBe(134.5);
    expect(easeBpm(100.2, 100, 1.5, 0.5)).toBe(100);
    expect(easeBpm(120, 120, 1.5, 0.5)).toBe(120);
    expect(arena.combo!.up).toBeGreaterThan(arena.combo!.down);
  });

  it('arenaComboAfter: a torch adds one level, a miss or a lost lantern ends the streak, other sounds change nothing', () => {
    expect(arenaComboAfter(0, 'combo')).toBe(1);
    expect(arenaComboAfter(3, 'combo')).toBe(4);
    expect(arenaComboAfter(ARENA_MAX_COMBO, 'combo')).toBe(ARENA_MAX_COMBO);
    expect(arenaComboAfter(4, 'wrong')).toBe(0);
    expect(arenaComboAfter(4, 'lantern-out')).toBe(0);
    for (const n of ['correct', 'tap', 'key', 'tile-flip', 'beam-zap']) expect(arenaComboAfter(3, n)).toBe(3);
    expect(arenaComboAfter(NaN, 'correct')).toBe(0);
  });
});

describe('the arena sequencer: the tempo follows the combo', () => {
  it('starts calm: the base tempo, and no kick drum while the combo is 0', () => {
    const { ctx, seq } = start();
    expect(seq.bpm).toBe(ARENA_BASE_BPM);
    advance(ctx, 12);
    expect(ctx.oscs.length).toBeGreaterThan(10);
    expect(kicks(ctx)).toHaveLength(0);
    seq.stop();
  });

  it('each combo level settles at its own tempo: the kick gap is exactly two beats at that bpm, shrinking with the combo', () => {
    const settled: number[] = [];
    for (let c = 1; c <= ARENA_MAX_COMBO; c++) {
      const { ctx, seq } = start();
      seq.setCombo(c);
      advance(ctx, 40);
      expect(seq.bpm).toBe(arenaBpm(c));
      const g = gaps(kicks(ctx)).slice(-4);
      for (const x of g) expect(x).toBeCloseTo(120 / arenaBpm(c), 3);
      settled.push(g.at(-1)!);
      seq.stop();
    }
    for (let i = 1; i < settled.length; i++) expect(settled[i]!).toBeLessThan(settled[i - 1]!);
  });

  it('a higher combo is audibly faster: the top tempo moves the loop at least 25% quicker than combo 1', () => {
    expect(120 / arenaBpm(1) / (120 / arenaBpm(ARENA_MAX_COMBO))).toBeGreaterThan(1.25);
  });

  it('speeds up smoothly when the combo grows (no jump): every step raises the tempo by at most the ease step', () => {
    const { ctx, seq } = start();
    seq.setCombo(1);
    advance(ctx, 20);
    let prev = seq.bpm;
    seq.setCombo(5);
    const seen: number[] = [];
    advance(ctx, 12, () => { seen.push(seq.bpm); });
    for (const b of seen) { expect(b - prev).toBeLessThanOrEqual(arena.combo!.up + 1e-9); expect(b).toBeGreaterThanOrEqual(prev); prev = b; }
    expect(seq.bpm).toBe(arenaBpm(5));
    expect(new Set(seen).size).toBeGreaterThan(5); // it passed through intermediate tempos
  });

  it('slows back down gently when the streak ends: after a second it is still fast, and it never undershoots the base', () => {
    const { ctx, seq } = start();
    seq.setCombo(6);
    advance(ctx, 20);
    expect(seq.bpm).toBe(arenaBpm(6));
    seq.setCombo(0);
    advance(ctx, 1);
    expect(seq.bpm).toBeGreaterThan(arenaBpm(6) - 6); // a gentle glide, not a lurch
    const seen: number[] = [];
    advance(ctx, 60, () => { seen.push(seq.bpm); });
    for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeLessThanOrEqual(seen[i - 1]!);
    expect(Math.min(...seen)).toBe(ARENA_BASE_BPM);
    expect(seq.bpm).toBe(ARENA_BASE_BPM);
  });

  it('clamps and sanitises setCombo (99, -1, NaN, 2.7)', () => {
    const { ctx, seq } = start();
    seq.setCombo(99);
    advance(ctx, 40);
    expect(seq.bpm).toBe(arenaBpm(ARENA_MAX_COMBO));
    seq.setCombo(NaN);
    advance(ctx, 90);
    expect(seq.bpm).toBe(ARENA_BASE_BPM);
    seq.setCombo(2.7);
    advance(ctx, 40);
    expect(seq.bpm).toBe(arenaBpm(2));
    seq.setCombo(-1);
    advance(ctx, 40);
    expect(seq.bpm).toBe(ARENA_BASE_BPM);
    seq.stop();
  });

  it('layers phase in with the combo: kicks from 1, hats from 3, and more voices per loop at every level', () => {
    const counts: number[] = [];
    for (const c of [0, 1, 2, 3, 4]) {
      const { ctx, seq } = start();
      seq.setCombo(c);
      advance(ctx, 40); // settle the tempo, then count one clean loop
      const n0 = ctx.oscs.length + ctx.sources.length;
      const loop = (arena.steps * 60) / arenaBpm(c) / arena.stepsPerBeat;
      advance(ctx, loop);
      counts.push(ctx.oscs.length + ctx.sources.length - n0);
      expect(kicks(ctx).length > 0, `kick at combo ${c}`).toBe(c >= 1);
      seq.stop();
    }
    // note: loops are exactly one pass at settled tempo, so the counts compare like with like
    for (let i = 1; i < counts.length; i++) expect(counts[i]!, `combo ${i} vs ${i - 1}`).toBeGreaterThan(counts[i - 1]!);
  });

  it('changing the combo never restarts the loop: no extra track gain, and the same sequencer keeps playing', () => {
    const { ctx, seq } = start();
    advance(ctx, 2);
    const gains = ctx.gains.length;
    seq.setCombo(3);
    seq.setCombo(0);
    seq.setCombo(6);
    advance(ctx, 5);
    // only note envelopes were added (every new gain belongs to a voice), never another track-level gain
    expect(ctx.gains.slice(0, 1)[0]!.gain.events.map((e) => e.value)).toEqual([0, 1]);
    expect(ctx.gains.length).toBeGreaterThan(gains);
    seq.stop();
  });

  it('the other tracks ignore setCombo: same tempo, same notes', () => {
    for (const n of ['day', 'night', 'boss'] as const) {
      const { ctx, seq } = start(n);
      seq.setCombo(6);
      expect(seq.bpm).toBe(TRACKS[n].bpm);
      advance(ctx, 6);
      expect(seq.bpm).toBe(TRACKS[n].bpm);
      seq.stop();
    }
  });

  it('keeps every voice under the peak limit, schedules only a short look-ahead, and every voice stops', () => {
    const { ctx, seq } = start();
    seq.setCombo(ARENA_MAX_COMBO);
    advance(ctx, 40, () => {
      const farthest = Math.max(0, ...ctx.oscs.map((o) => o.started ?? 0));
      expect(farthest).toBeLessThanOrEqual(ctx.currentTime + 0.5);
    });
    for (const g of ctx.gains.slice(1)) for (const e of g.gain.events) expect(e.value).toBeLessThanOrEqual(MAX_VOICE_PEAK);
    for (const o of ctx.oscs) expect(o.stopped!).toBeGreaterThan(o.started!);
    seq.stop();
  });

  it('stop() fades the track out over FADE_SECONDS and stops scheduling', () => {
    const { ctx, seq } = start();
    advance(ctx, 3);
    const t = ctx.currentTime;
    seq.stop();
    const out = ctx.gains[0]!.gain.events.at(-1)!;
    expect(out).toMatchObject({ kind: 'lin', value: 0 });
    expect(out.time - t).toBeCloseTo(FADE_SECONDS, 5);
    const n = ctx.oscs.length;
    advance(ctx, 3);
    expect(ctx.oscs.length).toBe(n);
    seq.setCombo(4); // after stop: harmless
    expect(() => seq.stop()).not.toThrow();
  });

  it('a long session never repeats exactly: the second pass plays a different tune and bass line than the first', () => {
    const { ctx, seq } = start();
    advance(ctx, 40); // combo 0: the tempo is fixed, so a pass is exactly 9.6 s
    const pass = (arena.steps * 60) / ARENA_BASE_BPM / arena.stepsPerBeat;
    const origin = ctx.oscs[0]!.started!;
    const melody = (n: number) => ctx.oscs
      .filter((o) => o.type === 'triangle' && o.frequency.events[0]!.value >= 392 && o.started! >= origin + n * pass - 0.01 && o.started! < origin + (n + 1) * pass - 0.01)
      .map((o) => Math.round(o.frequency.events[0]!.value));
    const first = melody(0);
    const second = melody(1);
    expect(first.length).toBeGreaterThan(15);
    expect(second.length).toBeGreaterThan(15);
    expect(second).not.toEqual(first);
    expect(melody(2)).toEqual(first); // and it returns after two passes
    seq.stop();
  });
});

describe('the arena through createAudio', () => {
  it('audio.music("arena") plays the arena loop and "none" stops it (the runtime already accepts the name)', () => {
    const { audio, ctx } = engine();
    audio.music('arena' as never);
    vi.advanceTimersByTime(0);
    advance(ctx, 6);
    expect(ctx.oscs.length).toBeGreaterThan(10);
    // calm at rest: bass and plucks only (a kick would be a sine starting at 130 Hz)
    expect(kicks(ctx)).toHaveLength(0);
    audio.music('none');
    advance(ctx, 2);
    const n = ctx.oscs.length;
    advance(ctx, 3);
    expect(ctx.oscs.length).toBe(n);
  });

  it('switching day -> arena -> boss crossfades, and a repeated request for the arena is a no-op', () => {
    const { audio, ctx } = engine();
    audio.music('day');
    advance(ctx, 2);
    audio.music('arena' as never);
    const g = ctx.gains.length;
    audio.music('arena' as never);
    expect(ctx.gains.length).toBe(g);
    advance(ctx, 2);
    audio.music('boss');
    advance(ctx, 2);
    expect(ctx.oscs.length).toBeGreaterThan(30);
  });
});
