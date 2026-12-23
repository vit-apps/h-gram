/** A minimal fake AudioContext shared by the phase-2 audio tests (recipes are inspected through the fake nodes). */
import { vi } from 'vitest';
import { createAudio } from '../../../src/audio';
import { createSynth, type Synth } from '../../../src/audio/synth';

export interface ParamEvent { kind: string; value: number; time: number }

export class FakeParam {
  value = 0;
  events: ParamEvent[] = [];
  setValueAtTime(value: number, time: number) { this.events.push({ kind: 'set', value, time }); this.value = value; return this; }
  linearRampToValueAtTime(value: number, time: number) { this.events.push({ kind: 'lin', value, time }); return this; }
  exponentialRampToValueAtTime(value: number, time: number) { this.events.push({ kind: 'exp', value, time }); return this; }
  setTargetAtTime(value: number, time: number) { this.events.push({ kind: 'target', value, time }); this.value = value; return this; }
  cancelScheduledValues() { return this; }
}
export class FakeNode {
  out: FakeNode[] = [];
  connect(n: FakeNode) { this.out.push(n); return n; }
  disconnect() { this.out = []; }
}
export class FakeGain extends FakeNode { gain = new FakeParam(); }
export class FakeOsc extends FakeNode {
  type = 'sine';
  frequency = new FakeParam();
  detune = new FakeParam();
  started: number | null = null;
  stopped: number | null = null;
  start(t: number) { this.started = t; }
  stop(t: number) { this.stopped = t; }
}
export class FakeFilter extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
}
export class FakeBufferSource extends FakeNode {
  buffer: unknown = null;
  loop = false;
  started: number | null = null;
  stopped: number | null = null;
  start(t: number) { this.started = t; }
  stop(t: number) { this.stopped = t; }
}
export class FakeCtx {
  currentTime = 0;
  sampleRate = 8000;
  state: 'suspended' | 'running' = 'running';
  destination = new FakeNode();
  gains: FakeGain[] = [];
  oscs: FakeOsc[] = [];
  sources: FakeBufferSource[] = [];
  resume = vi.fn(async () => {});
  createGain() { const g = new FakeGain(); this.gains.push(g); return g; }
  createOscillator() { const o = new FakeOsc(); this.oscs.push(o); return o; }
  createBiquadFilter() { return new FakeFilter(); }
  createBufferSource() { const s = new FakeBufferSource(); this.sources.push(s); return s; }
  createBuffer(_c: number, len: number) { return { getChannelData: () => new Float32Array(len) }; }
}

export interface Voice {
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

/** Everything scheduled by `fn`, as plain voice records. */
export function capture(ctx: FakeCtx, fn: () => void): Voice[] {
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
export function worstSum(voices: Voice[]): number {
  let worst = 0;
  for (const v of voices) {
    const sum = voices.filter((w) => w.start <= v.start && w.stop > v.start).reduce((a, w) => a + w.peak, 0);
    worst = Math.max(worst, sum);
  }
  return worst;
}
export const span = (voices: Voice[]) => Math.max(...voices.map((v) => v.stop)) - Math.min(...voices.map((v) => v.start));

export function rig() {
  const ctx = new FakeCtx();
  const synth: Synth = createSynth(ctx as unknown as AudioContext);
  const out = new FakeNode() as unknown as AudioNode;
  return { ctx, synth, out };
}

/** A full createAudio() engine on a running fake context (no document), unlocked. */
export function engine() {
  let last: FakeCtx | null = null;
  class Ctx extends FakeCtx {
    constructor() { super(); last = this; }
    createDynamicsCompressor() {
      const p = () => new FakeGain().gain;
      return Object.assign(new FakeNode(), { threshold: p(), knee: p(), ratio: p(), attack: p(), release: p() });
    }
    createMediaStreamDestination() { return Object.assign(new FakeNode(), { stream: {} }); }
  }
  const audio = createAudio({ contextCtor: Ctx as unknown as new () => AudioContext, doc: null });
  audio.unlock();
  return { audio, ctx: last! };
}
