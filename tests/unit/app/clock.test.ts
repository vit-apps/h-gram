/**
 * src/app/clock.ts (A1, ADR-0048): the GameClock behind every fuse and exercise time.
 * The manual clock (?fakeclock=1 together with ?testhooks=1) is driven only by advance().
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FAKE_CLOCK_START, FRAME_MS, MAX_TICKS_PER_ADVANCE, createManualClock, createRealClock, fakeClockRequested, pickClock,
} from '../../../src/app/clock';

describe('manual clock', () => {
  it('is fake, starts at a positive time and does not move by itself', async () => {
    const c = createManualClock();
    expect(c.fake).toBe(true);
    expect(c.now()).toBe(FAKE_CLOCK_START);
    expect(FAKE_CLOCK_START).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 20));
    expect(c.now()).toBe(FAKE_CLOCK_START);
  });

  it('accepts a custom start', () => {
    expect(createManualClock(5).now()).toBe(5);
  });

  it('advance moves now() by exactly ms', () => {
    const c = createManualClock(0);
    c.advance(1234);
    expect(c.now()).toBe(1234);
    c.advance(0.5);
    expect(c.now()).toBe(1234.5);
  });

  it('advance fires the ticks in order: frame by frame, increasing, ending exactly at the target', () => {
    const c = createManualClock(0);
    const seen: number[] = [];
    c.onTick((t) => seen.push(t));
    c.advance(50);
    expect(seen).toEqual([16, 32, 48, 50]);
    expect(seen.every((t, i) => i === 0 || t > seen[i - 1]!)).toBe(true);
    expect(seen.at(-1)).toBe(c.now());
  });

  it('a tick passes the same time now() returns during the tick', () => {
    const c = createManualClock(0);
    const pairs: [number, number][] = [];
    c.onTick((t) => pairs.push([t, c.now()]));
    c.advance(40);
    for (const [t, n] of pairs) expect(t).toBe(n);
  });

  it('subscribers are called in subscription order within each tick', () => {
    const c = createManualClock(0);
    const log: string[] = [];
    c.onTick((t) => log.push(`a${t}`));
    c.onTick((t) => log.push(`b${t}`));
    c.onTick((t) => log.push(`c${t}`));
    c.advance(20);
    expect(log).toEqual(['a16', 'b16', 'c16', 'a20', 'b20', 'c20']);
  });

  it('unsubscribe stops further ticks, and is idempotent', () => {
    const c = createManualClock(0);
    const cb = vi.fn();
    const off = c.onTick(cb);
    c.advance(16);
    off();
    off();
    c.advance(100);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('a subscriber removed during a tick does not get that tick; one added during a tick starts on the next', () => {
    const c = createManualClock(0);
    const log: string[] = [];
    let offB: () => void = () => {};
    c.onTick((t) => {
      log.push(`a${t}`);
      if (t === 16) {
        offB();
        c.onTick((u) => log.push(`late${u}`));
      }
    });
    offB = c.onTick((t) => log.push(`b${t}`));
    c.advance(32);
    expect(log).toEqual(['a16', 'a32', 'late32']);
  });

  it('the same callback subscribed twice gets two independent subscriptions', () => {
    const c = createManualClock(0);
    const cb = vi.fn();
    const off1 = c.onTick(cb);
    c.onTick(cb);
    c.advance(16);
    expect(cb).toHaveBeenCalledTimes(2);
    off1();
    c.advance(16);
    expect(cb).toHaveBeenCalledTimes(3);
  });

  it('a throwing subscriber does not stop the others or the clock', () => {
    const c = createManualClock(0);
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const good = vi.fn();
    c.onTick(() => { throw new Error('boom'); });
    c.onTick(good);
    c.advance(32);
    expect(good).toHaveBeenCalledTimes(2);
    expect(c.now()).toBe(32);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it('advance called from inside a tick is queued: time never goes backwards and every tick is in order', () => {
    const c = createManualClock(0);
    const seen: number[] = [];
    let nested = false;
    c.onTick((t) => {
      seen.push(t);
      if (!nested) { nested = true; c.advance(10); }
    });
    c.advance(32);
    expect(c.now()).toBe(42);
    expect(seen).toEqual([16, 32, 42]);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThan(seen[i - 1]!);
  });

  it('advance(0) and invalid values do not tick or move time', () => {
    const c = createManualClock(100);
    const cb = vi.fn();
    c.onTick(cb);
    c.advance(0);
    expect(() => c.advance(-5)).toThrow();
    expect(() => c.advance(Number.NaN)).toThrow();
    expect(() => c.advance(Number.POSITIVE_INFINITY)).toThrow();
    expect(cb).not.toHaveBeenCalled();
    expect(c.now()).toBe(100);
  });

  it('a custom step is honoured', () => {
    const c = createManualClock(0);
    const seen: number[] = [];
    c.onTick((t) => seen.push(t));
    c.advance(1000, 250);
    expect(seen).toEqual([250, 500, 750, 1000]);
  });

  it('a very long advance is capped in ticks but still lands exactly on the target', () => {
    const c = createManualClock(0);
    let n = 0;
    let last = 0;
    c.onTick((t) => { n += 1; last = t; });
    c.advance(10 * 60 * 1000);
    expect(n).toBeLessThanOrEqual(MAX_TICKS_PER_ADVANCE);
    expect(n).toBeGreaterThan(100);
    expect(last).toBe(600_000);
    expect(c.now()).toBe(600_000);
  });

  it('a big step is never bigger than the advance itself', () => {
    const c = createManualClock(0);
    const seen: number[] = [];
    c.onTick((t) => seen.push(t));
    c.advance(5, 1000);
    expect(seen).toEqual([5]);
  });

  it('listeners() reports live subscriptions (for leak checks)', () => {
    const c = createManualClock(0);
    expect(c.listeners()).toBe(0);
    const off = c.onTick(() => {});
    expect(c.listeners()).toBe(1);
    off();
    expect(c.listeners()).toBe(0);
  });

  it('FRAME_MS is one 60 fps frame', () => {
    expect(FRAME_MS).toBe(16);
  });
});

describe('real clock', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('is not fake and reads performance.now', () => {
    const c = createRealClock();
    expect(c.fake).toBe(false);
    const a = c.now();
    const b = c.now();
    expect(b).toBeGreaterThanOrEqual(a);
    expect(Math.abs(a - performance.now())).toBeLessThan(50);
  });

  it('shares one animation-frame loop between subscribers and stops it when the last one leaves', () => {
    const frames: ((t: number) => void)[] = [];
    let cancelled = 0;
    vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => { frames.push(cb); return frames.length; });
    vi.stubGlobal('cancelAnimationFrame', () => { cancelled += 1; });
    const c = createRealClock();
    const a = vi.fn();
    const b = vi.fn();
    const offA = c.onTick(a);
    const offB = c.onTick(b);
    expect(frames).toHaveLength(1);
    frames.shift()!(0);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    // the tick value is the clock's own now(), not the rAF timestamp
    expect(a.mock.calls[0]![0]).toBeGreaterThan(0);
    expect(frames).toHaveLength(1);
    offA();
    frames.shift()!(0);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
    offB();
    expect(cancelled).toBe(1);
    const before = frames.length;
    c.onTick(a);
    expect(frames.length).toBe(before + 1);
  });

  it('a throwing subscriber does not stop the loop', () => {
    const frames: ((t: number) => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => { frames.push(cb); return frames.length; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const c = createRealClock();
    const good = vi.fn();
    c.onTick(() => { throw new Error('x'); });
    c.onTick(good);
    frames.shift()!(0);
    expect(good).toHaveBeenCalledTimes(1);
    expect(frames).toHaveLength(1);
    err.mockRestore();
  });

  it('falls back to timers when there is no requestAnimationFrame', async () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    vi.stubGlobal('cancelAnimationFrame', undefined);
    const c = createRealClock();
    const cb = vi.fn();
    const off = c.onTick(cb);
    await new Promise((r) => setTimeout(r, 80));
    off();
    const n = cb.mock.calls.length;
    expect(n).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 60));
    expect(cb.mock.calls.length).toBe(n);
  });
});

describe('choosing the clock from the URL', () => {
  it('fakeclock=1 counts only together with testhooks=1', () => {
    expect(fakeClockRequested('?testhooks=1&fakeclock=1')).toBe(true);
    expect(fakeClockRequested('?fakeclock=1&seed=7&testhooks=1')).toBe(true);
    expect(fakeClockRequested('?fakeclock=1')).toBe(false);
    expect(fakeClockRequested('?testhooks=1')).toBe(false);
    expect(fakeClockRequested('?testhooks=1&fakeclock=0')).toBe(false);
    expect(fakeClockRequested('?testhooks=1&fakeclock=true')).toBe(false);
    expect(fakeClockRequested('')).toBe(false);
  });

  it('pickClock gives a manual clock (with advance) or the real one', () => {
    const fake = pickClock('?testhooks=1&fakeclock=1');
    expect(fake.fake).toBe(true);
    expect(typeof (fake as { advance?: unknown }).advance).toBe('function');
    const real = pickClock('?seed=7');
    expect(real.fake).toBe(false);
    expect((real as { advance?: unknown }).advance).toBeUndefined();
  });
});
