/**
 * createAudio(): the game's whole soundscape, synthesized with Web Audio.
 * No audio files. Without an AudioContext (tests, very old browsers) every
 * method is a safe no-op and stream() returns null.
 *
 * Graph: sfx bus + music bus -> compressor -> master (0.8) -> destination,
 * and master -> MediaStreamAudioDestinationNode for stream() (share clip).
 *
 * The context is created lazily in unlock() (must be called from a user
 * gesture) so browsers do not log autoplay warnings at page load.
 */
import type { Audio, SfxName } from '../core/types';
import { startTrack, type Sequencer } from './music';
import {
  PICKUP_CHAIN_SECONDS,
  PICKUP_MAX_STEPS,
  RATE_LIMITED_SFX,
  RATE_LIMIT_SECONDS,
  SFX_RECIPES,
} from './sfx';
import { buildGraph, clamp01, createSynth, rampTo, type Graph, type Synth } from './synth';

export interface AudioOptions {
  /** Override the AudioContext constructor (tests). `null` forces no-op mode. */
  contextCtor?: (new () => AudioContext) | null;
  /** Override the document used for visibility handling (tests). `null` = none. */
  doc?: { readonly visibilityState: string; addEventListener(type: 'visibilitychange', listener: () => void): void } | null;
}

type MusicTrack = Parameters<Audio['music']>[0];

export const DEFAULT_SFX_VOLUME = 0.8;
/** Flips closer together than this belong to one reveal and climb in pitch. */
const FLIP_CHAIN_SECONDS = 0.8;
export const DEFAULT_MUSIC_VOLUME = 0.6;

function detectCtor(): (new () => AudioContext) | null {
  const g = globalThis as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

function silentAudio(): Audio {
  return {
    unlock() {},
    sfx() {},
    music() {},
    setVolumes() {},
    stream: () => null,
  };
}

export function createAudio(opts: AudioOptions = {}): Audio {
  const Ctor = opts.contextCtor !== undefined ? opts.contextCtor : detectCtor();
  if (!Ctor) return silentAudio();
  const doc = opts.doc !== undefined ? opts.doc : typeof document !== 'undefined' ? document : null;

  let ctx: AudioContext | null = null;
  let graph: Graph | null = null;
  let synth: Synth | null = null;
  let broken = false;
  let unlocked = false;
  let sfxVol = DEFAULT_SFX_VOLUME;
  let flipStep = 0;
  let lastFlipAt = -Infinity;
  let pickupStep = 0;
  let lastPickupAt = -Infinity;
  /** Last time each rate-limited sfx actually played (context seconds). */
  const lastPlayed = new Map<string, number>();
  let musicVol = DEFAULT_MUSIC_VOLUME;
  let wanted: MusicTrack = 'none';
  let current: { name: MusicTrack; seq: Sequencer } | null = null;

  const running = (): boolean => !!ctx && ctx.state === 'running';

  function applyMusic(): void {
    if (!ctx || !graph || !synth || !running()) return;
    if (current ? current.name === wanted : wanted === 'none') return;
    const old = current;
    current = null;
    old?.seq.stop();
    if (wanted !== 'none') current = { name: wanted, seq: startTrack(synth, graph.musicBus, wanted) };
  }

  function ensure(): boolean {
    if (ctx) return true;
    if (broken) return false;
    try {
      const c = new Ctor!();
      const g = buildGraph(c);
      g.sfxBus.gain.value = sfxVol;
      g.musicBus.gain.value = musicVol;
      c.onstatechange = () => {
        try {
          applyMusic();
        } catch {
          /* ignore */
        }
      };
      ctx = c;
      graph = g;
      synth = createSynth(c);
      return true;
    } catch {
      broken = true;
      ctx = null;
      graph = null;
      synth = null;
      return false;
    }
  }

  doc?.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    try {
      if (doc.visibilityState === 'hidden') {
        if (ctx.state === 'running') void ctx.suspend().catch(() => {});
      } else if (unlocked && ctx.state !== 'running') {
        void ctx.resume().catch(() => {});
      }
    } catch {
      /* ignore */
    }
  });

  return {
    unlock() {
      try {
        if (!ensure() || !ctx) return;
        unlocked = true;
        if (ctx.state !== 'running' && doc?.visibilityState !== 'hidden') {
          void ctx.resume().then(applyMusic, () => {});
        }
        // iOS Safari: a silent one-sample buffer inside the gesture fully unlocks output.
        const src = ctx.createBufferSource();
        src.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
        src.connect(ctx.destination);
        src.start(0);
        applyMusic();
      } catch {
        /* audio must never break the game */
      }
    },

    sfx(name: SfxName) {
      try {
        const recipe = SFX_RECIPES[name];
        if (!recipe || !ctx || !graph || !synth || !running()) return;
        const now = ctx.currentTime;
        let variant = 0;
        if (name === ('tile-flip' as SfxName)) {
          // consecutive flips climb a ladder; a pause resets it (tiles flip one by one)
          variant = now - lastFlipAt < FLIP_CHAIN_SECONDS ? flipStep + 1 : 0;
          flipStep = variant;
          lastFlipAt = now;
        } else if (RATE_LIMITED_SFX.includes(name as (typeof RATE_LIMITED_SFX)[number])) {
          // bursts (a pile of drops collected in one frame) play once; swallowed calls change nothing
          if (now - (lastPlayed.get(name) ?? -Infinity) < RATE_LIMIT_SECONDS) return;
          lastPlayed.set(name, now);
          if (name === 'pickup') {
            // consecutive pickups climb a ladder; a pause longer than a second resets it
            pickupStep = now - lastPickupAt <= PICKUP_CHAIN_SECONDS ? Math.min(PICKUP_MAX_STEPS, pickupStep + 1) : 0;
            lastPickupAt = now;
            variant = pickupStep;
          }
        }
        recipe(synth, graph.sfxBus, now + 0.005, variant);
      } catch {
        /* ignore */
      }
    },

    music(track: MusicTrack) {
      try {
        wanted = track;
        applyMusic();
      } catch {
        /* ignore */
      }
    },

    setVolumes(sfx: number, music: number) {
      sfxVol = clamp01(sfx, sfxVol);
      musicVol = clamp01(music, musicVol);
      try {
        if (!ctx || !graph) return;
        rampTo(graph.sfxBus.gain, ctx, sfxVol);
        rampTo(graph.musicBus.gain, ctx, musicVol);
      } catch {
        /* ignore */
      }
    },

    stream() {
      return graph?.streamDest?.stream ?? null;
    },
  };
}
