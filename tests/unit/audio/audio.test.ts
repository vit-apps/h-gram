import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SfxName } from '../../../src/core/types';
import { createAudio } from '../../../src/audio';
import { SFX_NAMES, SFX_RECIPES } from '../../../src/audio/sfx';
import { FADE_SECONDS, MAX_LAYER_GAIN, TRACKS, type TrackName } from '../../../src/audio/music';
import { MASTER_GAIN, MAX_VOICE_PEAK } from '../../../src/audio/synth';

// ───────────────────────── Minimal fake AudioContext ─────────────────────────

interface ParamEvent { kind: string; value: number; time: number }

class FakeParam {
  value = 0;
  events: ParamEvent[] = [];
  setValueAtTime(value: number, time: number) { this.events.push({ kind: 'set', value, time }); this.value = value; return this; }
  linearRampToValueAtTime(value: number, time: number) { this.events.push({ kind: 'lin', value, time }); return this; }
  exponentialRampToValueAtTime(value: number, time: number) { this.events.push({ kind: 'exp', value, time }); return this; }
  setTargetAtTime(value: number, time: number) { this.events.push({ kind: 'target', value, time }); this.value = value; return this; }
  cancelScheduledValues() { return this; }
}

class FakeNode {
  out: FakeNode[] = [];
  connect(n: FakeNode) { this.out.push(n); return n; }
  disconnect() { this.out = []; }
}

class FakeGain extends FakeNode { gain = new FakeParam(); }
class FakeOsc extends FakeNode {
  type = 'sine';
  frequency = new FakeParam();
  detune = new FakeParam();
  started: number | null = null;
  stopped: number | null = null;
  onended: (() => void) | null = null;
  start(t: number) { this.started = t; }
  stop(t: number) { this.stopped = t; }
}
class FakeFilter extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
}
class FakeCompressor extends FakeNode {
  threshold = new FakeParam(); knee = new FakeParam(); ratio = new FakeParam();
  attack = new FakeParam(); release = new FakeParam();
}
class FakeBufferSource extends FakeNode {
  buffer: unknown = null;
  loop = false;
  started: number | null = null;
  stopped: number | null = null;
  onended: (() => void) | null = null;
  start(t: number) { this.started = t; }
  stop(t: number) { this.stopped = t; }
}

class FakeCtx {
  static last: FakeCtx | null = null;
  currentTime = 0;
  sampleRate = 8000;
  state: 'suspended' | 'running' = 'suspended';
  onstatechange: (() => void) | null = null;
  destination = new FakeNode();
  streamNode = Object.assign(new FakeNode(), { stream: { id: 'fake-stream' } });
  gains: FakeGain[] = [];
  oscs: FakeOsc[] = [];
  sources: FakeBufferSource[] = [];
  resume = vi.fn(async () => { this.setState('running'); });
  suspend = vi.fn(async () => { this.setState('suspended'); });
  constructor() { FakeCtx.last = this; }
  setState(s: 'suspended' | 'running') { this.state = s; this.onstatechange?.(); }
  createGain() { const g = new FakeGain(); this.gains.push(g); return g; }
  createOscillator() { const o = new FakeOsc(); this.oscs.push(o); return o; }
  createBiquadFilter() { return new FakeFilter(); }
  createDynamicsCompressor() { return new FakeCompressor(); }
  createBufferSource() { const s = new FakeBufferSource(); this.sources.push(s); return s; }
  createBuffer(_c: number, len: number) { return { getChannelData: () => new Float32Array(len) }; }
  createMediaStreamDestination() { return this.streamNode; }
}

const Ctor = FakeCtx as unknown as new () => AudioContext;

function fakeDoc(state: 'visible' | 'hidden' = 'visible') {
  const handlers: Array<() => void> = [];
  return {
    visibilityState: state as DocumentVisibilityState,
    addEventListener(_: string, h: () => void) { handlers.push(h); },
    fire() { handlers.forEach((h) => h()); },
  };
}

/** Advance the fake clock and the fake timers together. */
function advance(ctx: FakeCtx, seconds: number) {
  for (let i = 0; i < Math.round(seconds / 0.05); i++) {
    ctx.currentTime += 0.05;
    vi.advanceTimersByTime(50);
  }
}

function unlocked(doc = fakeDoc()) {
  const audio = createAudio({ contextCtor: Ctor, doc });
  audio.unlock();
  return { audio, ctx: FakeCtx.last!, doc };
}

/** All gain automation values that belong to note envelopes (not the buses). */
function envelopeValues(ctx: FakeCtx, skip: number): number[] {
  return ctx.gains.slice(skip).flatMap((g) => g.gain.events.map((e) => e.value));
}

const ALL_SFX: SfxName[] = [
  'tap', 'correct', 'wrong', 'break', 'place', 'pickup', 'craft', 'heart-lose', 'heart-gain',
  'level-up', 'mob-defeat', 'night', 'day', 'boss', 'victory', 'unlock', 'robot', 'key',
  'chest-open', 'tile-flip',
  // math island
  'crack-step', 'carry-tok', 'cart-whistle', 'cart-brake', 'tower-clunk', 'well-glug', 'fountain',
  'fuse-hiss', 'fuse-pop', 'portal', 'high-five',
  // math phase 2 and the citadel
  'block-land', 'row-fuse', 'fence-tock', 'tile-slap', 'beam-zap', 'beam-fizzle', 'merge-chunk', 'cart-whoosh', 'drain',
  'hammer', 'bridge-block', 'lava-plop', 'case-closed', 'combo', 'lantern-out',
];

beforeEach(() => {
  vi.useFakeTimers();
  FakeCtx.last = null;
});
afterEach(() => {
  vi.useRealTimers();
});

describe('no AudioContext (no-op mode)', () => {
  it('never throws and stream() is null', () => {
    const a = createAudio({ contextCtor: null, doc: null });
    expect(() => {
      a.unlock();
      for (const n of ALL_SFX) a.sfx(n);
      a.music('day'); a.music('night'); a.music('boss'); a.music('none');
      a.setVolumes(0.5, 0.5);
      a.setVolumes(NaN, 7);
    }).not.toThrow();
    expect(a.stream()).toBeNull();
  });

  it('works with default detection in node (no AudioContext global)', () => {
    const a = createAudio();
    expect(() => { a.unlock(); a.sfx('tap'); a.music('day'); }).not.toThrow();
    expect(a.stream()).toBeNull();
  });

  it('survives a constructor that throws', () => {
    const Bad = class { constructor() { throw new Error('nope'); } } as unknown as new () => AudioContext;
    const a = createAudio({ contextCtor: Bad, doc: null });
    expect(() => { a.unlock(); a.sfx('tap'); a.music('day'); a.setVolumes(1, 1); }).not.toThrow();
    expect(a.stream()).toBeNull();
  });
});

describe('sfx recipes', () => {
  it('has exactly one recipe per SfxName', () => {
    expect([...SFX_NAMES].sort()).toEqual([...ALL_SFX].sort());
    for (const n of ALL_SFX) expect(typeof SFX_RECIPES[n]).toBe('function');
  });

  it.each(ALL_SFX)('%s plays click-free voices within the peak limit', (name) => {
    const { audio, ctx } = unlocked();
    ctx.setState('running');
    const busCount = ctx.gains.length;
    const before = ctx.oscs.length + ctx.sources.length;
    audio.sfx(name);
    const voices = ctx.oscs.length + ctx.sources.length - before;
    expect(voices).toBeGreaterThan(0);
    const envelopes = ctx.gains.slice(busCount);
    expect(envelopes.length).toBe(voices);
    for (const g of envelopes) {
      const ev = g.gain.events;
      // starts at a near-zero floor, never jumps straight to a loud value
      expect(ev[0]!.kind).toBe('set');
      expect(ev[0]!.value).toBeLessThanOrEqual(0.001);
      // ends at exactly zero
      expect(ev[ev.length - 1]!.value).toBe(0);
      for (const e of ev) expect(e.value).toBeLessThanOrEqual(MAX_VOICE_PEAK);
    }
    for (const o of [...ctx.oscs, ...ctx.sources.slice(1)]) { // sources[0] is the silent unlock buffer
      expect(o.started).not.toBeNull();
      expect(o.stopped).toBeGreaterThan(o.started!);
      // short: even the longest recipe finishes in under 2 s
      expect(o.stopped! - o.started!).toBeLessThan(2);
    }
  });

  it('is silent until the context is running', () => {
    const { audio, ctx } = unlocked();
    ctx.state = 'suspended';
    const before = ctx.oscs.length + ctx.sources.length;
    audio.sfx('correct');
    expect(ctx.oscs.length + ctx.sources.length).toBe(before);
  });
});

/** Worst-case mix: every voice at its envelope peak, summed while overlapping. */
function worstCasePeak(ctx: FakeCtx, skip: number): { peak: number; span: number } {
  const voices = ctx.gains.slice(skip).map((g) => {
    const ev = g.gain.events;
    return { start: ev[0]!.time, end: ev[ev.length - 1]!.time, peak: Math.max(...ev.map((e) => e.value)) };
  });
  let peak = 0;
  for (const v of voices) {
    const sum = voices.filter((w) => w.start <= v.start && w.end > v.start).reduce((a, w) => a + w.peak, 0);
    peak = Math.max(peak, sum);
  }
  const span = Math.max(...voices.map((v) => v.end)) - Math.min(...voices.map((v) => v.start));
  return { peak, span };
}

describe('event sfx (tile-flip, chest-open)', () => {
  it('chest-open is about 900 ms and never clips', () => {
    const { audio, ctx } = unlocked();
    ctx.setState('running');
    const busCount = ctx.gains.length;
    audio.sfx('chest-open');
    const { peak, span } = worstCasePeak(ctx, busCount);
    expect(span).toBeGreaterThan(0.8);
    expect(span).toBeLessThan(1.0);
    expect(peak).toBeLessThanOrEqual(0.9);
    expect(peak).toBeLessThanOrEqual(0.6); // quiet enough for budget speakers
  });

  it('tile-flip is a short click that never clips', () => {
    const { audio, ctx } = unlocked();
    ctx.setState('running');
    const busCount = ctx.gains.length;
    audio.sfx('tile-flip');
    const { peak, span } = worstCasePeak(ctx, busCount);
    expect(span).toBeLessThan(0.15);
    expect(peak).toBeLessThanOrEqual(0.5);
  });

  it('tile-flip rises with each consecutive flip and resets after a pause', () => {
    const { audio, ctx } = unlocked();
    ctx.setState('running');
    const pitches: number[] = [];
    const flip = () => {
      const n = ctx.oscs.length;
      audio.sfx('tile-flip');
      const o = ctx.oscs[n]!; // first voice is the tonal body
      pitches.push(o.frequency.events[0]!.value);
    };
    flip(); flip(); flip(); flip(); flip();
    for (let i = 1; i < pitches.length; i++) expect(pitches[i]!).toBeGreaterThan(pitches[i - 1]!);
    // the ladder is capped: a long word does not climb into shrill territory
    for (let i = 0; i < 12; i++) flip();
    expect(Math.max(...pitches)).toBeLessThan(2500);
    ctx.currentTime += 2;
    flip();
    expect(pitches.at(-1)).toBe(pitches[0]);
  });

  it('respects the sfx volume (voices go through the sfx bus)', () => {
    const { audio, ctx } = unlocked();
    ctx.setState('running');
    audio.setVolumes(0, 1);
    const bus = ctx.gains.find((g) => g.gain.value === 0 && g.gain.events.some((e) => e.kind === 'target'))!;
    expect(bus).toBeDefined();
    const n = ctx.gains.length;
    audio.sfx('chest-open');
    audio.sfx('tile-flip');
    const envelopes = ctx.gains.slice(n);
    expect(envelopes.length).toBeGreaterThan(0);
    for (const g of envelopes) expect(g.out).toContain(bus);
  });
});

describe('unlock, graph and volumes', () => {
  it('creates the context lazily on unlock and resumes it', async () => {
    const audio = createAudio({ contextCtor: Ctor, doc: fakeDoc() });
    expect(FakeCtx.last).toBeNull();
    expect(audio.stream()).toBeNull();
    audio.unlock();
    const ctx = FakeCtx.last!;
    expect(ctx.resume).toHaveBeenCalled();
    await Promise.resolve();
    expect(ctx.state).toBe('running');
  });

  it('master gain is <= 0.8 and feeds the destination and the stream', () => {
    const { audio, ctx } = unlocked();
    const master = ctx.gains.find((g) => g.out.includes(ctx.destination as unknown as FakeNode));
    expect(master).toBeDefined();
    expect(master!.gain.value).toBeLessThanOrEqual(0.8);
    expect(master!.gain.value).toBe(MASTER_GAIN);
    expect(master!.out).toContain(ctx.streamNode);
    expect(audio.stream()).toBe(ctx.streamNode.stream);
  });

  it('setVolumes clamps to 0..1, ignores NaN and ramps instead of jumping', () => {
    const { audio, ctx } = unlocked();
    audio.setVolumes(5, -3);
    const targets = ctx.gains.flatMap((g) => g.gain.events.filter((e) => e.kind === 'target').map((e) => e.value));
    expect(targets).toContain(1);
    expect(targets).toContain(0);
    expect(targets.every((v) => v >= 0 && v <= 1)).toBe(true);
    audio.setVolumes(NaN, 0.5);
    const last = ctx.gains.flatMap((g) => g.gain.events.filter((e) => e.kind === 'target'));
    expect(last.some((e) => e.value === 0.5)).toBe(true);
    expect(last.every((e) => Number.isFinite(e.value))).toBe(true);
  });

  it('setVolumes before unlock is applied to the buses on creation', () => {
    const audio = createAudio({ contextCtor: Ctor, doc: fakeDoc() });
    audio.setVolumes(0.25, 2);
    audio.unlock();
    const values = FakeCtx.last!.gains.map((g) => g.gain.value);
    expect(values).toContain(0.25);
    expect(values).toContain(1);
  });
});

describe('music', () => {
  it('layer gains are at most 0.25 and every track has 16-32 steps', () => {
    for (const t of Object.values(TRACKS)) {
      expect(t.steps).toBeGreaterThanOrEqual(16);
      expect(t.steps).toBeLessThanOrEqual(32);
      for (const l of t.layers) {
        expect(l.gain).toBeLessThanOrEqual(MAX_LAYER_GAIN);
        expect(l.notes.length).toBe(t.steps);
        if (l.alt) expect(l.alt.length).toBe(t.steps);
      }
    }
  });

  it.each(['day', 'night', 'boss'] as Exclude<TrackName, 'arena'>[])('%s schedules notes, loops, and stays under the peak limit', (name) => {
    const { audio, ctx } = unlocked();
    const busCount = ctx.gains.length;
    audio.music(name);
    const t = TRACKS[name];
    const loopSeconds = (t.steps * 60) / t.bpm / t.stepsPerBeat;
    advance(ctx, loopSeconds * 2 + 1); // two passes: exercises the alt patterns
    expect(ctx.oscs.length + ctx.sources.length).toBeGreaterThan(20);
    for (const v of envelopeValues(ctx, busCount + 1)) expect(v).toBeLessThanOrEqual(MAX_VOICE_PEAK);
    // scheduling stays near real time (look-ahead only), not the whole loop at once
    const farthest = Math.max(...ctx.oscs.map((o) => o.started ?? 0));
    expect(farthest).toBeLessThanOrEqual(ctx.currentTime + 0.5);
  });

  it('crossfades about 0.8 s: fade-in on the new track, fade-out on the old', () => {
    const { audio, ctx } = unlocked();
    const base = ctx.gains.length;
    audio.music('day');
    const dayGain = ctx.gains[base]!;
    const t0 = ctx.currentTime;
    expect(dayGain.gain.events[0]).toMatchObject({ kind: 'set', value: 0 });
    expect(dayGain.gain.events[1]).toMatchObject({ kind: 'lin', value: 1 });
    expect(dayGain.gain.events[1]!.time - t0).toBeCloseTo(FADE_SECONDS, 5);
    expect(FADE_SECONDS).toBeGreaterThan(0.7);
    expect(FADE_SECONDS).toBeLessThan(0.9);
    advance(ctx, 2);

    const t1 = ctx.currentTime;
    const gainsBefore = ctx.gains.length;
    audio.music('night');
    const nightGain = ctx.gains[gainsBefore]!;
    expect(nightGain.gain.events[1]!.time - t1).toBeCloseTo(FADE_SECONDS, 5);
    const out = dayGain.gain.events.at(-1)!;
    expect(out).toMatchObject({ kind: 'lin', value: 0 });
    expect(out.time - t1).toBeCloseTo(FADE_SECONDS, 5);
  });

  it('is a no-op for the same track, and "none" stops scheduling', () => {
    const { audio, ctx } = unlocked();
    audio.music('day');
    advance(ctx, 1);
    const gains = ctx.gains.length;
    audio.music('day');
    expect(ctx.gains.length).toBe(gains);
    audio.music('none');
    advance(ctx, 1);
    const oscs = ctx.oscs.length;
    advance(ctx, 3);
    expect(ctx.oscs.length).toBe(oscs);
  });

  it('a track requested before unlock starts once the context runs', () => {
    const audio = createAudio({ contextCtor: Ctor, doc: fakeDoc() });
    audio.music('boss');
    audio.unlock();
    const ctx = FakeCtx.last!;
    ctx.setState('running');
    advance(ctx, 1);
    expect(ctx.oscs.length).toBeGreaterThan(0);
  });
});

describe('visibility', () => {
  it('hidden suspends the context, visible resumes it', async () => {
    const { ctx, doc } = unlocked();
    ctx.setState('running');
    doc.visibilityState = 'hidden';
    doc.fire();
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(ctx.state).toBe('suspended');
    ctx.resume.mockClear();
    doc.visibilityState = 'visible';
    doc.fire();
    expect(ctx.resume).toHaveBeenCalledTimes(1);
  });

  it('does not try to resume before the first user gesture', () => {
    const doc = fakeDoc();
    createAudio({ contextCtor: Ctor, doc });
    doc.visibilityState = 'visible';
    expect(() => doc.fire()).not.toThrow();
    expect(FakeCtx.last).toBeNull();
  });
});
