/**
 * Low-level Web Audio helpers: the output graph plus one-shot `tone` / `noise`
 * voices with click-free envelopes. Everything here is pure scheduling on an
 * AudioContext; there are no audio files.
 *
 * Safety limits (the sound designer cannot listen, so they are enforced in code):
 *  - every voice peaks at <= MAX_VOICE_PEAK;
 *  - the master gain is MASTER_GAIN (<= 0.8) and a compressor sits before it;
 *  - every gain starts at a near-zero floor, is always ramped, and ends at 0
 *    before the source stops, so there are no clicks.
 */

export const MAX_VOICE_PEAK = 0.3;
export const MASTER_GAIN = 0.8;
const FLOOR = 0.0001;

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function clamp01(v: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(1, Math.max(0, v));
}

// ───────────────────────── Graph ─────────────────────────

export interface Graph {
  ctx: AudioContext;
  sfxBus: GainNode;
  musicBus: GainNode;
  master: GainNode;
  /** Receives the same mix as the speakers; feeds `Audio.stream()`. Null if unsupported. */
  streamDest: MediaStreamAudioDestinationNode | null;
}

/** sfx bus + music bus -> compressor -> master -> destination (+ stream destination). */
export function buildGraph(ctx: AudioContext): Graph {
  const master = ctx.createGain();
  master.gain.value = MASTER_GAIN;

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 20;
  comp.ratio.value = 4;
  comp.attack.value = 0.005;
  comp.release.value = 0.15;

  const sfxBus = ctx.createGain();
  const musicBus = ctx.createGain();
  sfxBus.connect(comp);
  musicBus.connect(comp);
  comp.connect(master);
  master.connect(ctx.destination);

  let streamDest: MediaStreamAudioDestinationNode | null = null;
  try {
    streamDest = ctx.createMediaStreamDestination();
    master.connect(streamDest);
  } catch {
    streamDest = null;
  }
  return { ctx, sfxBus, musicBus, master, streamDest };
}

/** Smoothly move a gain param (no zipper noise / clicks). */
export function rampTo(param: AudioParam, ctx: BaseAudioContext, value: number, timeConstant = 0.03): void {
  const now = ctx.currentTime;
  param.cancelScheduledValues(now);
  param.setTargetAtTime(value, now, timeConstant);
}

// ───────────────────────── Voices ─────────────────────────

export interface Synth {
  readonly ctx: AudioContext;
  noiseBuffer(): AudioBuffer;
}

export function createSynth(ctx: AudioContext): Synth {
  let buf: AudioBuffer | null = null;
  return {
    ctx,
    noiseBuffer() {
      if (!buf) {
        const len = Math.max(1, Math.floor(ctx.sampleRate));
        buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      return buf;
    },
  };
}

/** Attack -> (hold) -> exponential release, starting at the floor and ending at exactly 0. */
function envelope(g: AudioParam, t: number, dur: number, peak: number, attack: number, release?: number): number {
  const p = Math.min(MAX_VOICE_PEAK, Math.max(FLOOR * 2, peak));
  const a = Math.min(Math.max(0.003, attack), dur * 0.5);
  const rel = Math.min(dur - a, Math.max(0.01, release ?? dur - a));
  g.setValueAtTime(FLOOR, t);
  g.linearRampToValueAtTime(p, t + a);
  const holdUntil = t + dur - rel;
  if (holdUntil > t + a + 0.001) g.setValueAtTime(p, holdUntil);
  // Exponential decay to -34 dB (a true floor of 1e-4 decays far too fast for short notes), then a short linear fade to 0.
  g.exponentialRampToValueAtTime(Math.max(FLOOR, p * 0.02), t + dur);
  g.linearRampToValueAtTime(0, t + dur + 0.015);
  return t + dur + 0.03; // when the source may stop
}

export interface ToneOpts {
  type: OscillatorType;
  freq: number;
  /** Glide target; reached after `sweep` seconds (default: the whole duration). */
  freqEnd?: number;
  sweep?: number;
  t: number;
  dur: number;
  peak: number;
  attack?: number;
  /** Release length in seconds (default: decay over the whole note after the attack). */
  release?: number;
  /** Optional lowpass cutoff (Hz) to soften square/triangle edges. */
  lowpass?: number;
  detune?: number;
}

export function tone(s: Synth, out: AudioNode, o: ToneOpts): void {
  const ctx = s.ctx;
  const osc = ctx.createOscillator();
  osc.type = o.type;
  osc.frequency.setValueAtTime(o.freq, o.t);
  if (o.freqEnd !== undefined && o.freqEnd !== o.freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.freqEnd), o.t + (o.sweep ?? o.dur));
  }
  if (o.detune) osc.detune.value = o.detune;

  const g = ctx.createGain();
  const stopAt = envelope(g.gain, o.t, o.dur, o.peak, o.attack ?? 0.006, o.release);

  let node: AudioNode = osc;
  let filter: BiquadFilterNode | null = null;
  if (o.lowpass) {
    filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = o.lowpass;
    filter.Q.value = 0.7;
    node.connect(filter);
    node = filter;
  }
  node.connect(g);
  g.connect(out);

  osc.start(o.t);
  osc.stop(stopAt);
  osc.onended = () => {
    osc.disconnect();
    filter?.disconnect();
    g.disconnect();
  };
}

export interface NoiseOpts {
  t: number;
  dur: number;
  peak: number;
  attack?: number;
  release?: number;
  filter?: BiquadFilterType;
  freq?: number;
  freqEnd?: number;
  q?: number;
}

export function noise(s: Synth, out: AudioNode, o: NoiseOpts): void {
  const ctx = s.ctx;
  const src = ctx.createBufferSource();
  src.buffer = s.noiseBuffer();
  src.loop = true;

  const filt = ctx.createBiquadFilter();
  filt.type = o.filter ?? 'lowpass';
  filt.frequency.setValueAtTime(o.freq ?? 2000, o.t);
  if (o.freqEnd !== undefined) {
    filt.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), o.t + o.dur);
  }
  filt.Q.value = o.q ?? 0.8;

  const g = ctx.createGain();
  const stopAt = envelope(g.gain, o.t, o.dur, o.peak, o.attack ?? 0.004, o.release);

  src.connect(filt);
  filt.connect(g);
  g.connect(out);

  src.start(o.t, Math.random() * 0.5);
  src.stop(stopAt);
  src.onended = () => {
    src.disconnect();
    filt.disconnect();
    g.disconnect();
  };
}
