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
} from '../../../src/audio/sfx';
import { MAX_VOICE_PEAK } from '../../../src/audio/synth';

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
