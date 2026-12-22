/**
 * Pure fuse model: elapsed time with pauses, expiry from the limit on (screens-dev U0).
 * Times are passed in (they come from ctx.clock); nothing here reads a clock or the DOM.
 */

export interface FuseModel {
  /** Lights the fuse at `now`. A second start is ignored. */
  start(now: number): void;
  /** Stops the burning at `now` (ignored when not started or already paused). */
  pause(now: number): void;
  /** Burns on from `now` (ignored when not paused). The paused time never counts. */
  resume(now: number): void;
  /** fraction: burnt share 0..1. expired is true from the limit on (and stays true). */
  tick(now: number): { fraction: number; expired: boolean };
  /** ms burnt so far (paused time excluded; never negative). */
  elapsed(now: number): number;
}

/** A limit that is not a positive finite number would never (or always) expire: use 1 ms for ≤ 0 / NaN, and cap infinity. */
function sanitizeLimit(limitMs: number): number {
  if (Number.isNaN(limitMs) || limitMs < 1) return 1;
  return Number.isFinite(limitMs) ? limitMs : Number.MAX_SAFE_INTEGER;
}

export function createFuseModel(limitMs: number): FuseModel {
  const limit = sanitizeLimit(limitMs);
  let startedAt: number | null = null;
  /** Set while paused. */
  let pausedAt: number | null = null;
  /** Total length of the finished pauses. */
  let pausedTotal = 0;

  const elapsed = (now: number): number => {
    if (startedAt === null) return 0;
    const upTo = pausedAt ?? now;
    return Math.max(0, upTo - startedAt - pausedTotal);
  };

  return {
    start(now) {
      if (startedAt === null) startedAt = now;
    },
    pause(now) {
      if (startedAt === null || pausedAt !== null) return;
      pausedAt = Math.max(now, startedAt);
    },
    resume(now) {
      if (pausedAt === null) return;
      pausedTotal += Math.max(0, now - pausedAt);
      pausedAt = null;
    },
    elapsed,
    tick(now) {
      const e = elapsed(now);
      return { fraction: Math.min(1, e / limit), expired: e >= limit };
    },
  };
}
