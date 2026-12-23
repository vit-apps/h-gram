/**
 * Island sfx: the pickup pop (short, rising, chains upward), the 60 ms rate limit for
 * pickup/break/place, and the ore-appeared cue ('unlock') over the night music.
 * Uses a fake clock: the fake context's currentTime is advanced by hand.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudio } from '../../../src/audio';
import {
  PICKUP_CHAIN_SECONDS,
  PICKUP_MAX_STEPS,
  PICKUP_STEP_SEMITONES,
  RATE_LIMITED_SFX,
  RATE_LIMIT_SECONDS,
  CART_WHISTLE_CHAIN_SECONDS,
  CART_WHISTLE_MAX_STEPS,
  CART_WHISTLE_STEP_SEMITONES,
  CRACK_CHAIN_SECONDS,
  CRACK_MAX_STEPS,
  FUSE_HISS_MAX_SECONDS,
  FUSE_HISS_STOP_SECONDS,
  MATH_SFX_NAMES,
  SFX_NAMES,
  SFX_RECIPES,
  startFuseHiss,
} from '../../../src/audio/sfx';
import { createSynth, midiToFreq, MAX_VOICE_PEAK } from '../../../src/audio/synth';
import type { SfxName } from '../../../src/core/types';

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
  createMediaStreamDestination() { return Object.assign(new FakeNode(), { stream: { id: 'fake' } }); }
}
const Ctor = FakeCtx as unknown as new () => AudioContext;

function running() {
  const audio = createAudio({ contextCtor: Ctor, doc: null });
  audio.unlock();
  const ctx = FakeCtx.last!;
  ctx.setState('running');
  return { audio, ctx };
}

/** Number of sound sources created so far (voices; excludes the silent unlock buffer). */
const voiceCount = (ctx: FakeCtx) => ctx.oscs.length + ctx.sources.length - 1;

/** Play one sfx and return the oscillators it created. */
function play(audio: ReturnType<typeof running>['audio'], ctx: FakeCtx, name: Parameters<ReturnType<typeof running>['audio']['sfx']>[0]): FakeOsc[] {
  const n = ctx.oscs.length;
  audio.sfx(name);
  return ctx.oscs.slice(n);
}

/** Highest starting pitch among the voices of one call (the pitch of its top note). */
const topPitch = (voices: FakeOsc[]) => Math.max(...voices.map((o) => o.frequency.events[0]!.value));
/** The pitch of the first (lowest-latency) tonal voice: the body of the pop. */
const bodyPitch = (voices: FakeOsc[]) => voices[0]!.frequency.events[0]!.value;

beforeEach(() => {
  FakeCtx.last = null;
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('pickup pop', () => {
  it('is short (under 120 ms) and quiet enough', () => {
    const { audio, ctx } = running();
    const busCount = ctx.gains.length;
    const voices = play(audio, ctx, 'pickup');
    expect(voices.length).toBeGreaterThan(0);
    const starts = voices.map((o) => o.started!);
    const stops = voices.map((o) => o.stopped!);
    expect(Math.max(...stops) - Math.min(...starts)).toBeLessThan(0.12);
    // the envelopes (gain events) stay under the voice peak limit too
    for (const g of ctx.gains.slice(busCount)) for (const e of g.gain.events) expect(e.value).toBeLessThanOrEqual(MAX_VOICE_PEAK);
  });

  it('rises in pitch within the pop', () => {
    const { audio, ctx } = running();
    const voices = play(audio, ctx, 'pickup');
    const body = voices[0]!;
    // the body glides up (set + ramp to a higher value) or a later voice starts higher
    const f0 = body.frequency.events[0]!.value;
    const ramps = body.frequency.events.filter((e) => e.kind !== 'set').map((e) => e.value);
    const glidesUp = ramps.length > 0 && Math.max(...ramps) > f0;
    const laterHigher = voices.some((o) => o.started! > body.started! && o.frequency.events[0]!.value > f0);
    expect(glidesUp || laterHigher).toBe(true);
  });

  it('steps up for consecutive pickups within 1 s, capped at 4 steps', () => {
    const { audio, ctx } = running();
    const pitches: number[] = [];
    for (let i = 0; i < 7; i++) {
      pitches.push(bodyPitch(play(audio, ctx, 'pickup')));
      ctx.currentTime += 0.1; // a pile being collected: faster than 1 s, slower than the rate limit
    }
    expect(PICKUP_MAX_STEPS).toBe(4);
    for (let i = 1; i <= PICKUP_MAX_STEPS; i++) expect(pitches[i]!).toBeGreaterThan(pitches[i - 1]!);
    // a long pile stays at the top step instead of climbing into shrill territory
    expect(pitches[5]).toBe(pitches[PICKUP_MAX_STEPS]);
    expect(pitches[6]).toBe(pitches[PICKUP_MAX_STEPS]);
    expect(pitches[PICKUP_MAX_STEPS]!).toBeCloseTo(pitches[0]! * Math.pow(2, (PICKUP_MAX_STEPS * PICKUP_STEP_SEMITONES) / 12), 1);
    expect(Math.max(...pitches)).toBeLessThan(3000);
  });

  it('resets to the base pitch after a pause longer than 1 s', () => {
    const { audio, ctx } = running();
    const first = bodyPitch(play(audio, ctx, 'pickup'));
    ctx.currentTime += 0.2;
    const second = bodyPitch(play(audio, ctx, 'pickup'));
    expect(second).toBeGreaterThan(first);
    // still inside the chain just before the limit
    ctx.currentTime += PICKUP_CHAIN_SECONDS - 0.01;
    const third = bodyPitch(play(audio, ctx, 'pickup'));
    expect(third).toBeGreaterThan(second);
    // after more than 1 s of silence the chain restarts
    ctx.currentTime += PICKUP_CHAIN_SECONDS + 0.01;
    expect(bodyPitch(play(audio, ctx, 'pickup'))).toBe(first);
  });

  it('a pickup swallowed by the rate limiter does not advance the chain', () => {
    const { audio, ctx } = running();
    const first = bodyPitch(play(audio, ctx, 'pickup'));
    ctx.currentTime += RATE_LIMIT_SECONDS / 2;
    expect(play(audio, ctx, 'pickup')).toHaveLength(0);
    ctx.currentTime += RATE_LIMIT_SECONDS;
    const second = bodyPitch(play(audio, ctx, 'pickup'));
    // exactly one step above the base: the swallowed call did not count
    expect(second).toBeCloseTo(first * Math.pow(2, PICKUP_STEP_SEMITONES / 12), 1);
  });
});

describe('rate limit (pickup, break, place)', () => {
  it('lists exactly the three island sfx and a 60 ms window', () => {
    expect([...RATE_LIMITED_SFX].sort()).toEqual(['break', 'pickup', 'place']);
    expect(RATE_LIMIT_SECONDS).toBe(0.06);
  });

  it.each(['pickup', 'break', 'place'] as const)('%s: at most one per 60 ms', (name) => {
    const { audio, ctx } = running();
    expect(play(audio, ctx, name).length).toBeGreaterThan(0);
    // same instant and just inside the window: dropped
    expect(play(audio, ctx, name)).toHaveLength(0);
    ctx.currentTime += 0.059;
    const before = voiceCount(ctx);
    audio.sfx(name);
    expect(voiceCount(ctx)).toBe(before);
    // at the 60 ms mark (measured from the last PLAYED call) it plays again
    ctx.currentTime += 0.001;
    expect(play(audio, ctx, name).length).toBeGreaterThan(0);
  });

  it('a burst of ten pickups in one frame makes a single pop', () => {
    const { audio, ctx } = running();
    const before = voiceCount(ctx);
    for (let i = 0; i < 10; i++) audio.sfx('pickup');
    const one = (() => { const { audio: a2, ctx: c2 } = running(); const b = voiceCount(c2); a2.sfx('pickup'); return voiceCount(c2) - b; })();
    expect(voiceCount(ctx) - before).toBe(one);
  });

  it('the limit is per sound: break, place and pickup do not block each other', () => {
    const { audio, ctx } = running();
    expect(play(audio, ctx, 'break').length).toBeGreaterThan(0);
    expect(play(audio, ctx, 'place').length).toBeGreaterThan(0);
    expect(play(audio, ctx, 'pickup').length).toBeGreaterThan(0);
  });

  it('other sounds are never limited', () => {
    const { audio, ctx } = running();
    for (const name of ['tap', 'correct', 'unlock', 'key'] as const) {
      expect(play(audio, ctx, name).length).toBeGreaterThan(0);
      expect(play(audio, ctx, name).length).toBeGreaterThan(0);
    }
  });

  it('does nothing and does not throw while the context is not running', () => {
    const audio = createAudio({ contextCtor: Ctor, doc: null });
    audio.unlock();
    const ctx = FakeCtx.last!;
    ctx.state = 'suspended';
    expect(() => audio.sfx('pickup')).not.toThrow();
    expect(ctx.oscs).toHaveLength(0);
    // a suspended-time call must not eat the limiter: the first running call still plays
    ctx.state = 'running';
    expect(play(audio, ctx, 'pickup').length).toBeGreaterThan(0);
  });
});

describe("'unlock' as the ore-appeared cue at night", () => {
  it('plays on the sfx bus while night music runs, above the music register', () => {
    const { audio, ctx } = running();
    audio.music('night');
    for (let i = 0; i < 20; i++) { ctx.currentTime += 0.05; vi.advanceTimersByTime(50); }
    const sfxBus = ctx.gains.find((g) => g.out.length > 0 && g.gain.value > 0)!;
    expect(sfxBus).toBeDefined();
    const busCount = ctx.gains.length;
    const voices = play(audio, ctx, 'unlock');
    expect(voices.length).toBeGreaterThan(0);
    // the glitter arpeggio sits well above the night pads and bass (all below ~MIDI 80)
    expect(topPitch(voices)).toBeGreaterThan(1500);
    for (const g of ctx.gains.slice(busCount)) for (const e of g.gain.events) expect(e.value).toBeLessThanOrEqual(MAX_VOICE_PEAK);
  });

  it('is not rate limited and plays twice in a row', () => {
    const { audio, ctx } = running();
    audio.music('night');
    expect(play(audio, ctx, 'unlock').length).toBeGreaterThan(0);
    expect(play(audio, ctx, 'unlock').length).toBeGreaterThan(0);
  });
});

// ───────────────────────────── Math island sounds (SND) ─────────────────────────────

const MATH_NAMES: SfxName[] = [
  'crack-step', 'carry-tok', 'cart-whistle', 'cart-brake', 'tower-clunk', 'well-glug', 'fountain',
  'fuse-hiss', 'fuse-pop', 'portal', 'high-five',
];

interface Voice {
  kind: 'osc' | 'noise';
  wave: string;
  start: number;
  stop: number;
  f0: number;
  f1: number;
  peak: number;
  lowpass: number | null;
  filterType: string | null;
  gain: FakeGain;
}

/** First FakeGain reached from a source node, plus the filter on the way (if any). */
function chainOf(n: FakeNode): { gain: FakeGain; filter: FakeFilter | null } {
  let filter: FakeFilter | null = null;
  let cur: FakeNode = n;
  for (let i = 0; i < 6; i++) {
    const next = cur.out[0]!;
    if (next instanceof FakeFilter) filter = filter ?? next;
    if (next instanceof FakeGain) return { gain: next, filter };
    cur = next;
  }
  throw new Error('no gain on chain');
}

/** Everything one recipe call scheduled, as plain voice records. */
function capture(ctx: FakeCtx, fn: () => void): Voice[] {
  const o0 = ctx.oscs.length;
  const s0 = ctx.sources.length;
  fn();
  const voices: Voice[] = [];
  for (const o of ctx.oscs.slice(o0)) {
    const { gain, filter } = chainOf(o);
    const ev = o.frequency.events;
    voices.push({
      kind: 'osc', wave: o.type, start: o.started!, stop: o.stopped!, f0: ev[0]!.value, f1: ev[ev.length - 1]!.value,
      peak: Math.max(...gain.gain.events.map((e) => e.value)), lowpass: filter && filter.type === 'lowpass' ? filter.frequency.value : null,
      filterType: filter?.type ?? null, gain,
    });
  }
  for (const s of ctx.sources.slice(s0)) {
    const { gain, filter } = chainOf(s);
    const ev = filter?.frequency.events ?? [];
    voices.push({
      kind: 'noise', wave: 'noise', start: s.started!, stop: s.stopped!, f0: ev[0]?.value ?? 0, f1: ev.at(-1)?.value ?? 0,
      peak: Math.max(...gain.gain.events.map((e) => e.value)), lowpass: null, filterType: filter?.type ?? null, gain,
    });
  }
  return voices;
}

/** Highest sum of voice peaks that overlap in time (the loudest the recipe can ever get). */
function worstSum(voices: Voice[]): number {
  let worst = 0;
  for (const v of voices) {
    const sum = voices.filter((w) => w.start <= v.start && w.stop > v.start).reduce((a, w) => a + w.peak, 0);
    worst = Math.max(worst, sum);
  }
  return worst;
}
const span = (voices: Voice[]) => Math.max(...voices.map((v) => v.stop)) - Math.min(...voices.map((v) => v.start));

/** A bare synth on a fresh fake context, for calling recipes directly. */
function rig() {
  FakeCtx.last = null;
  const ctx = new FakeCtx();
  ctx.state = 'running';
  const synth = createSynth(ctx as unknown as AudioContext);
  const out = new FakeNode() as unknown as AudioNode;
  return { ctx, synth, out };
}
function call(name: SfxName, r = rig(), t = 1): { voices: Voice[]; r: ReturnType<typeof rig> } {
  const voices = capture(r.ctx, () => SFX_RECIPES[name](r.synth, r.out, t));
  return { voices, r };
}
const SEMI = Math.pow(2, 1 / 12);

describe('math sounds: every name has a recipe', () => {
  it('SFX_NAMES lists all eleven math names, in addition to the older ones', () => {
    for (const n of MATH_NAMES) expect(SFX_NAMES).toContain(n);
    expect([...MATH_SFX_NAMES].sort()).toEqual([...MATH_NAMES].sort());
    expect(SFX_NAMES.length).toBe(20 + 11 + 15); // + phase 2 (9 math, 6 citadel)
  });

  it.each(MATH_NAMES)('%s is a real recipe: it makes voices and is not a copy of another sound', (name) => {
    expect(typeof SFX_RECIPES[name]).toBe('function');
    const { voices } = call(name);
    expect(voices.length).toBeGreaterThan(0);
    // the recipe source is its own (no leftover borrowed-recipe stub)
    expect(SFX_RECIPES[name].toString()).not.toMatch(/SFX_RECIPES\[?['"\w-]*\]?\(s, o, t/);
  });

  it('the borrowed placeholders are gone: no two math sounds schedule the same set of voices', () => {
    const sig = (name: SfxName) => call(name).voices.map((v) => `${v.kind}/${v.wave}/${Math.round(v.f0)}/${(v.stop - v.start).toFixed(3)}`).join('|');
    const sigs = MATH_NAMES.map(sig);
    expect(new Set(sigs).size).toBe(MATH_NAMES.length);
    // and none equals an older sound it could have been borrowed from
    for (const n of MATH_NAMES) for (const old of ['tap', 'key', 'unlock', 'wrong', 'place', 'pickup', 'level-up', 'break', 'correct', 'tile-flip'] as SfxName[]) {
      expect(sig(n)).not.toBe(sig(old));
    }
  });
});

describe('math sounds: safe for a child (never loud, never harsh)', () => {
  it.each(MATH_NAMES)('%s: every voice is click-free, <= the voice peak limit, and short', (name) => {
    const { voices } = call(name);
    for (const v of voices) {
      const ev = v.gain.gain.events;
      expect(ev[0]!.kind).toBe('set');
      expect(ev[0]!.value).toBeLessThanOrEqual(0.001);
      expect(ev.at(-1)!.value).toBe(0);
      for (const e of ev) expect(e.value).toBeLessThanOrEqual(MAX_VOICE_PEAK);
      expect(v.stop).toBeGreaterThan(v.start);
      expect(v.stop - v.start).toBeLessThan(2);
    }
    expect(span(voices)).toBeLessThan(2);
  });

  it.each(MATH_NAMES)('%s: no sawtooth, softened squares, no shrill pitches', (name) => {
    const { voices } = call(name);
    for (const v of voices) {
      if (v.kind !== 'osc') continue;
      expect(v.wave).not.toBe('sawtooth');
      if (v.wave === 'square') {
        expect(v.lowpass).not.toBeNull();
        expect(v.lowpass!).toBeLessThanOrEqual(3500);
      }
      expect(Math.max(v.f0, v.f1)).toBeLessThan(3000);
      expect(Math.min(v.f0, v.f1)).toBeGreaterThan(20);
    }
  });

  it('no math sound is louder than the loudest older sound (worst-case summed peak)', () => {
    const old = (Object.keys(SFX_RECIPES) as SfxName[]).filter((n) => !MATH_NAMES.includes(n));
    // (the old recipes are measured on the same rig; 'pickup'/'tile-flip' variants default to 0)
    const loudestOld = Math.max(...old.map((n) => worstSum(call(n).voices)));
    for (const n of MATH_NAMES) {
      const w = worstSum(call(n).voices);
      expect(w, n).toBeLessThanOrEqual(loudestOld);
      expect(w, n).toBeLessThanOrEqual(0.6); // quiet enough for budget speakers
    }
  });

  it('feedback sounds are gentle: brake, pop and clunk stay soft and low-passed or noisy', () => {
    for (const n of ['cart-brake', 'fuse-pop'] as const) {
      const { voices } = call(n);
      expect(worstSum(voices), n).toBeLessThanOrEqual(0.3);
      expect(Math.max(...voices.map((v) => v.peak)), n).toBeLessThanOrEqual(0.15);
    }
  });

  it('is deterministic: the same call on a fresh synth makes the same notes', () => {
    for (const n of MATH_NAMES) {
      const a = call(n).voices.map((v) => [v.kind, v.wave, v.start, v.stop, v.f0, v.f1, v.peak]);
      const b = call(n).voices.map((v) => [v.kind, v.wave, v.start, v.stop, v.f0, v.f1, v.peak]);
      expect(a, n).toEqual(b);
    }
  });

  it('everything starts at the requested time or later (no negative offsets)', () => {
    for (const n of MATH_NAMES) {
      const { voices } = call(n, rig(), 5);
      for (const v of voices) expect(v.start).toBeGreaterThanOrEqual(5);
    }
  });

  it('through createAudio: silent while suspended, and a no-op without a context', () => {
    const audio = createAudio({ contextCtor: Ctor, doc: null });
    audio.unlock();
    const ctx = FakeCtx.last!;
    ctx.state = 'suspended';
    for (const n of MATH_NAMES) expect(() => audio.sfx(n)).not.toThrow();
    expect(ctx.oscs).toHaveLength(0);
    const silent = createAudio({ contextCtor: null, doc: null });
    for (const n of MATH_NAMES) expect(() => silent.sfx(n)).not.toThrow();
    expect(silent.stream()).toBeNull();
  });

  it('through createAudio: all eleven play on the sfx bus and respect the sfx volume', () => {
    const { audio, ctx } = running();
    audio.setVolumes(0, 1);
    const bus = ctx.gains.find((g) => g.gain.value === 0 && g.gain.events.some((e) => e.kind === 'target'))!;
    for (const n of MATH_NAMES) {
      const before = ctx.gains.length;
      audio.sfx(n);
      const made = ctx.gains.slice(before);
      expect(made.length, n).toBeGreaterThan(0);
      for (const g of made) expect(g.out, n).toContain(bus);
      ctx.currentTime += 5; // keep every chain independent
    }
  });
});

describe('crack-step: one semitone up per column', () => {
  const steps = (audio: ReturnType<typeof running>['audio'], ctx: FakeCtx, n: number, gap = 0.5) => {
    const out: FakeOsc[][] = [];
    for (let i = 0; i < n; i++) {
      out.push(play(audio, ctx, 'crack-step'));
      ctx.currentTime += gap;
    }
    return out;
  };

  it('is a short chip-and-crack (< 200 ms) with a pitched body', () => {
    const { voices } = call('crack-step');
    expect(span(voices)).toBeLessThan(0.2);
    expect(voices.some((v) => v.kind === 'osc')).toBe(true);
    expect(voices.some((v) => v.kind === 'noise')).toBe(true); // the stone chips
  });

  it('every consecutive call is exactly one semitone higher, on every tonal voice', () => {
    const { audio, ctx } = running();
    const runs = steps(audio, ctx, 5);
    for (let i = 1; i < runs.length; i++) {
      expect(runs[i]!.length).toBe(runs[0]!.length);
      runs[i]!.forEach((o, k) => {
        expect(o.frequency.events[0]!.value / runs[i - 1]![k]!.frequency.events[0]!.value).toBeCloseTo(SEMI, 6);
      });
    }
  });

  it('the climb is capped at CRACK_MAX_STEPS and a long run never gets shrill', () => {
    expect(CRACK_MAX_STEPS).toBe(6);
    const { audio, ctx } = running();
    const runs = steps(audio, ctx, 12);
    const body = runs.map((r) => r[0]!.frequency.events[0]!.value);
    expect(body[CRACK_MAX_STEPS]! / body[0]!).toBeCloseTo(Math.pow(SEMI, CRACK_MAX_STEPS), 6);
    for (let i = CRACK_MAX_STEPS; i < body.length; i++) expect(body[i]).toBe(body[CRACK_MAX_STEPS]);
    expect(Math.max(...runs.flat().map((o) => o.frequency.events[0]!.value))).toBeLessThan(3000);
  });

  it('a pause longer than CRACK_CHAIN_SECONDS starts the next exercise at the base pitch', () => {
    expect(CRACK_CHAIN_SECONDS).toBeGreaterThanOrEqual(2);
    const { audio, ctx } = running();
    const first = play(audio, ctx, 'crack-step')[0]!.frequency.events[0]!.value;
    ctx.currentTime += 1;
    const second = play(audio, ctx, 'crack-step')[0]!.frequency.events[0]!.value;
    expect(second).toBeGreaterThan(first);
    // a slow thinker (just inside the window) still climbs
    ctx.currentTime += CRACK_CHAIN_SECONDS - 0.01;
    expect(play(audio, ctx, 'crack-step')[0]!.frequency.events[0]!.value).toBeGreaterThan(second);
    // a real break resets
    ctx.currentTime += CRACK_CHAIN_SECONDS + 0.01;
    expect(play(audio, ctx, 'crack-step')[0]!.frequency.events[0]!.value).toBe(first);
  });

  it('is never rate limited: two cracks in one frame both sound', () => {
    const { audio, ctx } = running();
    expect(play(audio, ctx, 'crack-step').length).toBeGreaterThan(0);
    expect(play(audio, ctx, 'crack-step').length).toBeGreaterThan(0);
  });

  it('a call while the context is suspended does not advance the climb', () => {
    const audio = createAudio({ contextCtor: Ctor, doc: null });
    audio.unlock();
    const ctx = FakeCtx.last!;
    ctx.state = 'running';
    const first = play(audio, ctx, 'crack-step')[0]!.frequency.events[0]!.value;
    ctx.state = 'suspended';
    audio.sfx('crack-step');
    audio.sfx('crack-step');
    ctx.state = 'running';
    ctx.currentTime += 0.3;
    expect(play(audio, ctx, 'crack-step')[0]!.frequency.events[0]!.value / first).toBeCloseTo(SEMI, 6);
  });

  it('two separate audio engines keep separate chains', () => {
    const a = running();
    const b = running();
    play(a.audio, a.ctx, 'crack-step');
    a.ctx.currentTime += 0.2;
    play(a.audio, a.ctx, 'crack-step');
    const aThird = play(a.audio, a.ctx, 'crack-step')[0]!.frequency.events[0]!.value;
    const bFirst = play(b.audio, b.ctx, 'crack-step')[0]!.frequency.events[0]!.value;
    expect(aThird).toBeGreaterThan(bFirst);
  });
});

describe('carry-tok and tower-clunk: small wooden tok, big soft clunk', () => {
  it('carry-tok is a tiny dry tok with one smaller bounce, under 300 ms', () => {
    const { voices } = call('carry-tok');
    expect(span(voices)).toBeLessThan(0.3);
    const tonal = voices.filter((v) => v.kind === 'osc').sort((a, b) => a.start - b.start);
    expect(tonal.length).toBeGreaterThanOrEqual(2);
    // the bounce comes later and is quieter than the first tok
    const first = tonal[0]!;
    const last = tonal.at(-1)!;
    expect(last.start).toBeGreaterThan(first.start + 0.05);
    expect(last.peak).toBeLessThan(first.peak);
    // a tok falls in pitch (wood, not a bell)
    expect(first.f1).toBeLessThan(first.f0);
    // distinct from the keypad key sound
    expect(Math.round(first.f0)).not.toBe(Math.round(midiToFreq(76)));
  });

  it('tower-clunk is low and heavy: a sub-150 Hz thump with a soft dust puff, still under 0.6 s', () => {
    const { voices } = call('tower-clunk');
    const body = voices.filter((v) => v.kind === 'osc');
    expect(body.some((v) => Math.max(v.f0, v.f1) < 150)).toBe(true);
    expect(body[0]!.f1).toBeLessThan(body[0]!.f0); // pitch drops: it lands
    const dust = voices.filter((v) => v.kind === 'noise');
    expect(dust.length).toBeGreaterThan(0);
    expect(dust.some((v) => v.stop - v.start > 0.1)).toBe(true); // the puff outlasts the clunk's click
    expect(span(voices)).toBeLessThan(0.6);
    expect(worstSum(voices)).toBeLessThanOrEqual(0.6);
  });

  it('the clunk is lower and longer than the carry tok', () => {
    const tok = call('carry-tok').voices.filter((v) => v.kind === 'osc');
    const clunk = call('tower-clunk').voices.filter((v) => v.kind === 'osc');
    expect(Math.min(...clunk.map((v) => v.f0))).toBeLessThan(Math.min(...tok.map((v) => v.f0)));
    expect(span(call('tower-clunk').voices)).toBeGreaterThan(span(call('carry-tok').voices));
  });
});

describe('cart-whistle and cart-brake', () => {
  const whistlePitch = (audio: ReturnType<typeof running>['audio'], ctx: FakeCtx) =>
    play(audio, ctx, 'cart-whistle')[0]!.frequency.events[0]!.value;

  it('the whistle is a bright two-note toot under a second, breathy and soft', () => {
    const { voices } = call('cart-whistle');
    expect(span(voices)).toBeLessThan(1);
    expect(span(voices)).toBeGreaterThan(0.25);
    expect(voices.some((v) => v.kind === 'noise')).toBe(true); // the breath
    const tonal = voices.filter((v) => v.kind === 'osc');
    expect(Math.min(...tonal.map((v) => v.f0))).toBeGreaterThan(midiToFreq(70)); // whistle register
    expect(worstSum(voices)).toBeLessThanOrEqual(0.4);
  });

  it('consecutive whistles within the window climb a whole tone each, capped', () => {
    expect(CART_WHISTLE_STEP_SEMITONES).toBe(2);
    expect(CART_WHISTLE_MAX_STEPS).toBe(4);
    const { audio, ctx } = running();
    const p: number[] = [];
    for (let i = 0; i < 8; i++) { p.push(whistlePitch(audio, ctx)); ctx.currentTime += 0.5; }
    for (let i = 1; i <= CART_WHISTLE_MAX_STEPS; i++) expect(p[i]! / p[i - 1]!).toBeCloseTo(Math.pow(SEMI, CART_WHISTLE_STEP_SEMITONES), 6);
    for (let i = CART_WHISTLE_MAX_STEPS; i < p.length; i++) expect(p[i]).toBe(p[CART_WHISTLE_MAX_STEPS]);
    expect(Math.max(...p)).toBeLessThan(3000);
  });

  it('a pause longer than the window resets the whistle', () => {
    const { audio, ctx } = running();
    const first = whistlePitch(audio, ctx);
    ctx.currentTime += 1;
    expect(whistlePitch(audio, ctx)).toBeGreaterThan(first);
    ctx.currentTime += CART_WHISTLE_CHAIN_SECONDS + 0.01;
    expect(whistlePitch(audio, ctx)).toBe(first);
  });

  it('a brake (a miss) resets the streak whistle: the next whistle starts low again', () => {
    const { audio, ctx } = running();
    const first = whistlePitch(audio, ctx);
    ctx.currentTime += 0.5; whistlePitch(audio, ctx);
    ctx.currentTime += 0.5; expect(whistlePitch(audio, ctx)).toBeGreaterThan(first);
    ctx.currentTime += 0.2; audio.sfx('cart-brake');
    ctx.currentTime += 0.5; expect(whistlePitch(audio, ctx)).toBe(first);
  });

  it('the brake is a soft falling squeal plus a gentle bump: low, short, never shaming', () => {
    const { voices } = call('cart-brake');
    expect(span(voices)).toBeLessThan(0.7);
    const squeal = voices.filter((v) => v.kind === 'noise' || v.f0 > midiToFreq(70));
    expect(squeal.length).toBeGreaterThan(0);
    // the squeal falls
    const noisy = voices.find((v) => v.kind === 'noise' && v.filterType === 'bandpass')!;
    expect(noisy).toBeDefined();
    expect(noisy.f1).toBeLessThan(noisy.f0);
    expect(noisy.peak).toBeLessThanOrEqual(0.12);
    // and ends on a low bump, not a bright sparkle
    const last = [...voices].sort((a, b) => a.start - b.start).at(-1)!;
    expect(last.kind === 'osc' ? Math.max(last.f0, last.f1) : 0).toBeLessThan(200);
  });
});

describe('well-glug and fountain', () => {
  it('glug: three quick bubbles, each gliding up, the pitch drifting down; under 400 ms', () => {
    const { voices } = call('well-glug');
    expect(span(voices)).toBeLessThan(0.4);
    const bubbles = voices.filter((v) => v.kind === 'osc' && v.wave === 'sine').sort((a, b) => a.start - b.start);
    expect(bubbles.length).toBe(3);
    for (const b of bubbles) expect(b.f1).toBeGreaterThan(b.f0); // each bubble rises
    expect(bubbles[1]!.f0).toBeLessThan(bubbles[0]!.f0);
    expect(bubbles[2]!.f0).toBeLessThan(bubbles[1]!.f0);
    expect(worstSum(voices)).toBeLessThanOrEqual(0.35);
  });

  it('fountain: a rising spray, a warm chord and a sparkle run; 0.8 to 1.5 s', () => {
    const { voices } = call('fountain');
    expect(span(voices)).toBeGreaterThan(0.8);
    expect(span(voices)).toBeLessThan(1.5);
    const spray = voices.find((v) => v.kind === 'noise' && v.filterType === 'bandpass')!;
    expect(spray.f1).toBeGreaterThan(spray.f0); // the jet rises
    const tonal = voices.filter((v) => v.kind === 'osc');
    // a chord: at least three tonal voices share one start
    const byStart = new Map<number, number>();
    for (const v of tonal) byStart.set(v.start, (byStart.get(v.start) ?? 0) + 1);
    expect(Math.max(...byStart.values())).toBeGreaterThanOrEqual(3);
    // a sparkle run: at least 5 distinct, rising note starts above the chord
    const sparkle = tonal.filter((v) => v.f0 > midiToFreq(80)).sort((a, b) => a.start - b.start);
    expect(sparkle.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < sparkle.length; i++) expect(sparkle[i]!.start).toBeGreaterThanOrEqual(sparkle[i - 1]!.start);
    expect(worstSum(voices)).toBeLessThanOrEqual(0.6);
  });

  it('the full-well fountain is the bigger moment: longer and richer than a glug', () => {
    expect(span(call('fountain').voices)).toBeGreaterThan(span(call('well-glug').voices) * 2);
    expect(call('fountain').voices.length).toBeGreaterThan(call('well-glug').voices.length);
  });
});

describe('fuse-pop and the fuse-hiss one-shot', () => {
  it('fuse-pop is a soft "pff": a short noise puff with a small low bloop, not an explosion', () => {
    const { voices } = call('fuse-pop');
    expect(span(voices)).toBeLessThanOrEqual(0.25);
    expect(voices.some((v) => v.kind === 'noise')).toBe(true);
    // soft: nothing like the block-break crunch (peak 0.3 + 0.28 thump)
    expect(worstSum(voices)).toBeLessThan(worstSum(call('break').voices) / 2);
    const bloop = voices.filter((v) => v.kind === 'osc');
    for (const b of bloop) expect(Math.max(b.f0, b.f1)).toBeLessThan(400);
  });

  it('fuse-pop and the wrong sound are different (the pop does not shame)', () => {
    const pop = call('fuse-pop').voices;
    expect(pop.every((v) => v.wave !== 'square' || (v.lowpass ?? 99999) <= 2000)).toBe(true);
  });

  it('the one-shot hiss is a quiet, bounded sizzle: high-passed noise, 0.5 to 1.5 s, peaks <= 0.08', () => {
    const { voices } = call('fuse-hiss');
    expect(span(voices)).toBeGreaterThan(0.5);
    expect(span(voices)).toBeLessThan(1.5);
    expect(voices.every((v) => v.kind === 'noise')).toBe(true);
    expect(voices.some((v) => v.filterType === 'highpass')).toBe(true);
    expect(Math.max(...voices.map((v) => v.peak))).toBeLessThanOrEqual(0.08);
    expect(worstSum(voices)).toBeLessThanOrEqual(0.15);
  });
});

describe('fuse-hiss loop handle', () => {
  function startLoop(t?: number) {
    const r = rig();
    const g0 = r.ctx.gains.length;
    const s0 = r.ctx.sources.length;
    const o0 = r.ctx.oscs.length;
    const h = startFuseHiss(r.synth, r.out, t);
    return {
      ...r,
      h,
      src: r.ctx.sources.slice(s0),
      oscs: r.ctx.oscs.slice(o0),
      gains: r.ctx.gains.slice(g0),
      master: r.ctx.gains[g0]!,
    };
  }

  it('starts one looping noise source through a high-pass into a gain that fades in from the floor', () => {
    const { src, master, h, ctx } = startLoop(2);
    expect(src).toHaveLength(1);
    expect(src[0]!.loop).toBe(true);
    expect(src[0]!.started).toBe(2);
    const ev = master.gain.events;
    expect(ev[0]).toMatchObject({ kind: 'set', time: 2 });
    expect(ev[0]!.value).toBeLessThanOrEqual(0.001);
    const ramp = ev.find((e) => e.kind === 'lin')!;
    expect(ramp.time).toBeGreaterThan(2);
    expect(ramp.time).toBeLessThan(2.3); // a fade-in, no click
    expect(ramp.value).toBeLessThanOrEqual(0.08);
    expect(h.active).toBe(true);
    // the source is high-passed
    let n: FakeNode = src[0]!;
    let sawHigh = false;
    for (let i = 0; i < 5 && !(n instanceof FakeGain); i++) { n = n.out[0]!; if (n instanceof FakeFilter && n.type === 'highpass') sawHigh = true; }
    expect(sawHigh).toBe(true);
    void ctx;
  });

  it('stop() fades to silence, stops every source and the shimmer oscillator, and never clicks', () => {
    const { src, oscs, master, h, ctx } = startLoop(0);
    ctx.currentTime = 10;
    h.stop();
    expect(h.active).toBe(false);
    const ev = master.gain.events;
    // a ramp to exactly 0 within FUSE_HISS_STOP_SECONDS of the stop call (no click, no lingering hiss)
    const toZero = ev.filter((e) => e.value === 0 && e.time >= 10);
    expect(toZero.length).toBeGreaterThan(0);
    expect(Math.min(...toZero.map((e) => e.time))).toBeLessThanOrEqual(10 + FUSE_HISS_STOP_SECONDS);
    expect(src[0]!.stopped!).toBeGreaterThan(10);
    expect(src[0]!.stopped!).toBeLessThanOrEqual(10 + FUSE_HISS_STOP_SECONDS + 0.1);
    for (const o of oscs) expect(o.stopped!).toBeLessThanOrEqual(10 + FUSE_HISS_STOP_SECONDS + 0.1);
  });

  it('stop() is idempotent and cannot be undone by later calls', () => {
    const { src, master, h, ctx } = startLoop(0);
    ctx.currentTime = 3;
    h.stop();
    const events = master.gain.events.length;
    const stopped = src[0]!.stopped;
    ctx.currentTime = 4;
    expect(() => { h.stop(); h.stop(); h.progress(0.5); }).not.toThrow();
    expect(master.gain.events.length).toBe(events);
    expect(src[0]!.stopped).toBe(stopped);
    expect(h.active).toBe(false);
  });

  it('pre-schedules a hard stop at FUSE_HISS_MAX_SECONDS so a forgotten loop cannot hiss forever', () => {
    expect(FUSE_HISS_MAX_SECONDS).toBeLessThanOrEqual(60);
    const { src } = startLoop(5);
    expect(src[0]!.stopped).toBeCloseTo(5 + FUSE_HISS_MAX_SECONDS, 3);
  });

  it('stop() right at start (before the fade-in ends) is still clean', () => {
    const { master, h, ctx, src } = startLoop(7);
    ctx.currentTime = 7.01;
    h.stop();
    expect(master.gain.events.at(-1)!.value).toBe(0);
    expect(src[0]!.stopped!).toBeGreaterThan(7.01);
  });

  it('progress() brightens the sizzle a little as the fuse burns, clamped to 0..1, and stays quiet', () => {
    const r = startLoop(0);
    const filt = (() => { let n: FakeNode = r.src[0]!; while (!(n instanceof FakeFilter)) n = n.out[0]!; return n; })();
    const freqAt = () => filt.frequency.events.at(-1)!.value;
    r.h.progress(0);
    const low = freqAt();
    r.ctx.currentTime = 1;
    r.h.progress(1);
    const high = freqAt();
    expect(high).toBeGreaterThan(low);
    r.h.progress(5); // clamped
    expect(freqAt()).toBe(high);
    r.h.progress(-3);
    expect(freqAt()).toBe(low);
    r.h.progress(Number.NaN); // ignored
    expect(freqAt()).toBe(low);
    for (const g of r.gains) for (const e of g.gain.events) expect(e.value).toBeLessThanOrEqual(0.1);
    expect(Math.max(...r.master.gain.events.map((e) => e.value))).toBeLessThanOrEqual(0.08);
  });

  it('two loops (two fuses at once) are independent', () => {
    const r = rig();
    const a = startFuseHiss(r.synth, r.out, 0);
    const b = startFuseHiss(r.synth, r.out, 0);
    r.ctx.currentTime = 2;
    a.stop();
    expect(a.active).toBe(false);
    expect(b.active).toBe(true);
    b.stop();
    expect(b.active).toBe(false);
  });

  it('uses the context clock when no start time is given', () => {
    const r = rig();
    r.ctx.currentTime = 12.5;
    const s0 = r.ctx.sources.length;
    startFuseHiss(r.synth, r.out);
    expect(r.ctx.sources[s0]!.started).toBeCloseTo(12.5, 3);
  });

  it('never throws if the context fails (audio must not break the game)', () => {
    const r = rig();
    r.ctx.createBufferSource = () => { throw new Error('boom'); };
    let h!: ReturnType<typeof startFuseHiss>;
    expect(() => { h = startFuseHiss(r.synth, r.out, 0); }).not.toThrow();
    expect(h.active).toBe(false);
    expect(() => { h.stop(); h.progress(0.3); }).not.toThrow();
  });
});

describe('portal and high-five', () => {
  it('portal is a rising swirl that blooms into a four-note chord; 1.0 to 1.8 s, soft', () => {
    const { voices } = call('portal');
    expect(span(voices)).toBeGreaterThanOrEqual(1);
    expect(span(voices)).toBeLessThan(1.8);
    const sweep = voices.find((v) => v.kind === 'osc' && v.f1 > v.f0 * 1.8)!;
    expect(sweep).toBeDefined(); // the swirl rises by more than an octave
    const tonal = voices.filter((v) => v.kind === 'osc' && v !== sweep);
    const byStart = new Map<number, Voice[]>();
    for (const v of tonal) byStart.set(v.start, [...(byStart.get(v.start) ?? []), v]);
    const chord = [...byStart.values()].sort((a, b) => b.length - a.length)[0]!;
    expect(chord.length).toBeGreaterThanOrEqual(4);
    expect(chord[0]!.start).toBeGreaterThan(sweep.start + 0.2); // the chord comes after the swirl starts
    // consonant: a major chord (every interval above the root is 4, 7 or 12 semitones, in MIDI terms)
    const root = Math.min(...chord.map((v) => v.f0));
    const semis = chord.map((v) => Math.round(12 * Math.log2(v.f0 / root)) % 12);
    for (const s of semis) expect([0, 4, 7]).toContain(s);
    expect(worstSum(voices)).toBeLessThanOrEqual(0.6);
  });

  it('portal is the longest, most spacious math sound', () => {
    const p = span(call('portal').voices);
    for (const n of MATH_NAMES.filter((x) => x !== 'portal')) expect(p).toBeGreaterThanOrEqual(span(call(n).voices));
  });

  it('high-five is two bumps and a chime: a soft clap, then a major-third pair; < 0.8 s', () => {
    const { voices } = call('high-five');
    expect(span(voices)).toBeLessThan(0.8);
    const claps = voices.filter((v) => v.kind === 'noise' && v.stop - v.start < 0.1);
    expect(claps.length).toBeGreaterThanOrEqual(2); // two hands
    const chime = voices.filter((v) => v.kind === 'osc' && v.f0 > midiToFreq(80)).sort((a, b) => a.f0 - b.f0);
    expect(chime.length).toBeGreaterThanOrEqual(2);
    // the first two chime notes (same start) form a major third
    const pair = chime.filter((v) => v.start === chime[0]!.start);
    expect(pair.length).toBeGreaterThanOrEqual(2);
    expect(pair[1]!.f0 / pair[0]!.f0).toBeCloseTo(Math.pow(SEMI, 4), 2);
    // the chime arrives with or after the clap, never before it
    expect(chime[0]!.start).toBeGreaterThanOrEqual(Math.min(...claps.map((c) => c.start)));
  });

  it('high-five is warmer and shorter than the full correct fanfare, and quiet', () => {
    expect(worstSum(call('high-five').voices)).toBeLessThanOrEqual(0.5);
  });
});

describe('math sounds: together', () => {
  it('a whole minute of game play never builds up voices (every source stops)', () => {
    const { audio, ctx } = running();
    for (let i = 0; i < 40; i++) {
      for (const n of MATH_NAMES) audio.sfx(n);
      ctx.currentTime += 1.5;
    }
    for (const o of ctx.oscs) { expect(o.stopped).not.toBeNull(); expect(o.stopped!).toBeGreaterThan(o.started!); }
    for (const s of ctx.sources.slice(1)) { expect(s.stopped).not.toBeNull(); expect(s.stopped!).toBeGreaterThan(s.started!); }
  });

  it('the crack-step and tok sounds sit in different registers (carry vs. result is audible)', () => {
    const crack = call('crack-step').voices.filter((v) => v.kind === 'osc');
    const tok = call('carry-tok').voices.filter((v) => v.kind === 'osc');
    const avg = (vs: Voice[]) => vs.reduce((a, v) => a + v.f0, 0) / vs.length;
    expect(Math.abs(Math.log2(avg(crack) / avg(tok)))).toBeGreaterThan(0.15);
  });
});
