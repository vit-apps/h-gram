/**
 * The burning fuse next to an exercise (screens-dev U0, ADR-0047).
 *
 * A picture, never a number: a block of dynamite, a rope that gets shorter and a flame that walks
 * toward it. It reads only the GameClock, so under ?fakeclock=1 it is driven by the test.
 *
 * It pauses for named reasons (the voice playing, the wrong-digit shake, the page being hidden) and
 * burns on only when no reason is left. A timed hold (pauseFor) is released at its exact clock time,
 * even when the clock ticks coarsely, so a pause always lasts exactly as long as it should.
 */
import type { FuseDebug, GameClock } from '../../app/contracts';
import type { TimerKey } from '../../core/types';
import { MATH_OVERLAY } from '../../i18n/math/overlay';
import { h } from '../dom';
import { createFuseModel } from '../fuse-model';
import './fuse.css';

export interface FuseView {
  el: HTMLElement;
  /** Holds the fuse for `reason` (default 'manual') until resume(reason). */
  pause(reason?: string): void;
  resume(reason?: string): void;
  /** Holds the fuse for `ms` of clock time (default reason 'shake'); a longer hold wins. */
  pauseFor(ms: number, reason?: string): void;
  /** Stops for good: onExpire never fires after stop(). */
  stop(): void;
  debug(): FuseDebug;
}

/**
 * The timer an exercise should really get: a limit that is not a positive finite number is a bug upstream,
 * and must never make a child time out at once, so it means "untimed".
 */
export function usableTimer(timer: { key: TimerKey; limitMs: number } | null | undefined): { key: TimerKey; limitMs: number } | null {
  if (!timer || !Number.isFinite(timer.limitMs) || timer.limitMs <= 0) return null;
  return timer;
}

/** Burnt share from which the fuse looks urgent (colour and shiver only, never a number). */
const LOW_FROM = 0.75;
/** The rope is drawn in 0.5 % steps: more would only repaint. */
const RENDER_STEPS = 200;

/** `key` only labels debug() (FuseDebug.key). */
export function createFuse(clock: GameClock, limitMs: number, onExpire: () => void, key: TimerKey): FuseView {
  const model = createFuseModel(limitMs);
  /** reason → clock time the hold ends (Infinity = until resume(reason)). */
  const holds = new Map<string, number>();
  let fired = false;
  let stopped = false;
  /** Clock time the fuse ended (stop or expiry): debug() stands still from then on. */
  let endedAt: number | null = null;
  let lastBurn = '';
  let unsubscribe: (() => void) | null = null;

  const el = h('div', { class: 'fuse', testid: 'exercise-fuse', role: 'img', 'aria-label': MATH_OVERLAY.fuse, 'data-key': key },
    h('span', { class: 'fuse-bomb', 'aria-hidden': 'true' }),
    h('span', { class: 'fuse-track', 'aria-hidden': 'true' },
      h('span', { class: 'fuse-rope' }),
      h('span', { class: 'fuse-flame' }),
    ),
  );

  /** Keep the model's paused state in line with the holds, at clock time `at`. */
  const sync = (at: number): void => {
    if (holds.size > 0) model.pause(at);
    else model.resume(at);
  };

  /** End every timed hold that is due by `now`, oldest first, resuming at each exact end. */
  const releaseDue = (now: number): void => {
    if (holds.size === 0) return;
    const due: [string, number][] = [];
    for (const [reason, until] of holds) if (Number.isFinite(until) && until <= now) due.push([reason, until]);
    due.sort((a, b) => a[1] - b[1]);
    for (const [reason, until] of due) {
      holds.delete(reason);
      sync(until);
    }
  };

  const render = (now: number): void => {
    const { fraction } = model.tick(now);
    const q = Math.round(fraction * RENDER_STEPS) / RENDER_STEPS;
    const burn = String(q);
    if (burn !== lastBurn) {
      lastBurn = burn;
      el.style.setProperty('--burn', burn);
      el.classList.toggle('fuse-low', fraction >= LOW_FROM);
    }
    el.classList.toggle('is-paused', holds.size > 0 && !fired);
  };

  const teardown = (): void => {
    stopped = true;
    endedAt ??= clock.now();
    unsubscribe?.();
    unsubscribe = null;
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
  };

  const expire = (): void => {
    if (fired || stopped) return;
    fired = true;
    teardown();
    el.style.setProperty('--burn', '1');
    lastBurn = '1';
    el.classList.remove('is-paused');
    el.classList.add('is-out', 'fuse-low');
    onExpire();
  };

  const onTick = (now: number): void => {
    if (stopped || fired) return;
    releaseDue(now);
    render(now);
    if (model.tick(now).expired) expire();
  };

  const hold = (reason: string, until: number): void => {
    if (stopped || fired) return;
    const now = clock.now();
    releaseDue(now);
    const prev = holds.get(reason);
    holds.set(reason, prev === undefined ? until : Math.max(prev, until));
    sync(now);
    render(now);
  };

  const release = (reason: string): void => {
    if (stopped || fired) return;
    const now = clock.now();
    releaseDue(now);
    if (holds.delete(reason)) sync(now);
    render(now);
  };

  function onVisibility(): void {
    if (document.visibilityState === 'hidden') hold('hidden', Number.POSITIVE_INFINITY);
    else release('hidden');
  }

  model.start(clock.now());
  render(clock.now());
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
    if (document.visibilityState === 'hidden') hold('hidden', Number.POSITIVE_INFINITY);
  }
  unsubscribe = clock.onTick(onTick);

  return {
    el,
    pause(reason = 'manual') {
      // an explicit pause overrides a timed hold of the same reason
      if (stopped || fired) return;
      const now = clock.now();
      releaseDue(now);
      holds.set(reason, Number.POSITIVE_INFINITY);
      sync(now);
      render(now);
    },
    resume(reason = 'manual') {
      release(reason);
    },
    pauseFor(ms, reason = 'shake') {
      hold(reason, clock.now() + Math.max(0, ms));
    },
    stop() {
      teardown();
    },
    debug() {
      const now = endedAt ?? clock.now();
      if (!stopped && !fired) releaseDue(now);
      return { key, limitMs, elapsedMs: model.elapsed(now), paused: holds.size > 0, expired: fired };
    },
  };
}
