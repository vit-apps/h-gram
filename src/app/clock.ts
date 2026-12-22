/**
 * The game clock (ADR-0048): fuses and exercise times read only `ctx.clock`.
 *
 * - Real: performance.now() plus one shared animation-frame loop (timers as a fallback).
 * - Manual (`?testhooks=1&fakeclock=1`): time moves only when a test calls advance(). It drives the
 *   fuses and the exercise `timeMs` only; Date.now(), three.js and the store's debounce stay real.
 *
 * The manual clock is honoured only together with the test hooks: on its own it would freeze every
 * exercise at timeMs = 0 (every answer "fast"), with no way to move it.
 */
import type { GameClock } from './contracts';

/** One frame at 60 fps: the manual clock's default tick step. */
export const FRAME_MS = 16;
/** A long advance is ticked in at most this many frames (the step grows instead). */
export const MAX_TICKS_PER_ADVANCE = 2000;
/** Where the manual clock starts (positive, so no code mistakes it for "unset"). */
export const FAKE_CLOCK_START = 1000;

export interface ManualClock extends GameClock {
  readonly fake: true;
  /**
   * Moves time forward by `ms`, ticking every subscriber frame by frame (`stepMs`, default one frame)
   * and ending exactly at the target. Called from inside a tick, it is queued and runs after the
   * current advance, so ticks always arrive in increasing time order.
   */
  advance(ms: number, stepMs?: number): void;
  /** Live subscriptions (leak checks in tests). */
  listeners(): number;
}

type Sub = { cb: (now: number) => void; live: boolean };

/** Calls every live subscriber of a snapshot; one that throws never stops the others. */
function fire(subs: readonly Sub[], now: number): void {
  for (const s of subs) {
    if (!s.live) continue;
    try { s.cb(now); } catch (e) { console.error(e); }
  }
}

function subscribe(list: Sub[], cb: (now: number) => void, onEmpty?: () => void): () => void {
  const sub: Sub = { cb, live: true };
  list.push(sub);
  return () => {
    if (!sub.live) return;
    sub.live = false;
    const i = list.indexOf(sub);
    if (i >= 0) list.splice(i, 1);
    if (list.length === 0) onEmpty?.();
  };
}

export function createManualClock(start = FAKE_CLOCK_START): ManualClock {
  let t = start;
  const subs: Sub[] = [];
  const queue: { ms: number; step: number }[] = [];
  let running = false;

  const run = (ms: number, stepMs: number): void => {
    const target = t + ms;
    const step = Math.min(ms, Math.max(stepMs, ms / MAX_TICKS_PER_ADVANCE));
    const from = t;
    for (let k = 1; ; k++) {
      const next = from + k * step;
      t = next >= target - 1e-9 ? target : next;
      fire([...subs], t);
      if (t === target) break;
    }
  };

  return {
    fake: true,
    now: () => t,
    onTick: (cb) => subscribe(subs, cb),
    listeners: () => subs.length,
    advance(ms, stepMs = FRAME_MS) {
      if (!Number.isFinite(ms) || ms < 0) throw new RangeError(`clock.advance: bad ms ${ms}`);
      if (!Number.isFinite(stepMs) || stepMs <= 0) throw new RangeError(`clock.advance: bad step ${stepMs}`);
      if (ms === 0) return;
      queue.push({ ms, step: stepMs });
      if (running) return;
      running = true;
      try {
        while (queue.length > 0) {
          const job = queue.shift()!;
          run(job.ms, job.step);
        }
      } finally {
        running = false;
        queue.length = 0;
      }
    },
  };
}

export function createRealClock(): GameClock {
  const now = (): number => performance.now();
  const subs: Sub[] = [];
  let handle: { cancel: () => void } | null = null;

  const schedule = (): void => {
    if (typeof requestAnimationFrame === 'function') {
      const id = requestAnimationFrame(frame);
      handle = { cancel: () => { if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id); } };
    } else {
      const id = setTimeout(frame, FRAME_MS);
      handle = { cancel: () => clearTimeout(id) };
    }
  };
  function frame(): void {
    handle = null;
    if (subs.length === 0) return;
    fire([...subs], now());
    if (subs.length > 0 && handle === null) schedule();
  }
  const stop = (): void => { handle?.cancel(); handle = null; };

  return {
    fake: false,
    now,
    onTick(cb) {
      const off = subscribe(subs, cb, stop);
      if (handle === null) schedule();
      return off;
    },
  };
}

/** `?fakeclock=1`, honoured only together with `?testhooks=1`. */
export function fakeClockRequested(search: string): boolean {
  const q = new URLSearchParams(search);
  return q.get('testhooks') === '1' && q.get('fakeclock') === '1';
}

/** The clock for this page load. */
export function pickClock(search: string): GameClock | ManualClock {
  return fakeClockRequested(search) ? createManualClock() : createRealClock();
}

/** Narrowing helper for the test hooks. */
export function isManualClock(c: GameClock): c is ManualClock {
  return c.fake && typeof (c as Partial<ManualClock>).advance === 'function';
}
