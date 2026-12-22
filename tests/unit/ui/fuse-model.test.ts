// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFuseModel } from '../../../src/ui/fuse-model';
import { createFuse } from '../../../src/ui/components/fuse';
import type { GameClock } from '../../../src/app/contracts';

/** A manual clock (the same shape as the ?fakeclock=1 clock): advance() runs the ticks. */
function manualClock(start = 0): GameClock & { advance(ms: number, step?: number): void; jump(ms: number): void; listeners: number } {
  let t = start;
  const subs = new Set<(n: number) => void>();
  return {
    fake: true,
    now: () => t,
    onTick(cb) { subs.add(cb); return () => { subs.delete(cb); }; },
    advance(ms, step = 16) {
      let left = ms;
      while (left > 0) {
        const d = Math.min(step, left);
        t += d;
        left -= d;
        for (const cb of [...subs]) cb(t);
      }
    },
    /** One coarse tick: time jumps, the listeners run once. */
    jump(ms) {
      t += ms;
      for (const cb of [...subs]) cb(t);
    },
    get listeners() { return subs.size; },
  };
}

// ───────────── the pure model ─────────────

describe('fuse model', () => {
  it('has burnt nothing before it starts', () => {
    const m = createFuseModel(5000);
    expect(m.elapsed(1234)).toBe(0);
    expect(m.tick(1234)).toEqual({ fraction: 0, expired: false });
  });

  it('expires exactly at the limit, not a millisecond before', () => {
    const m = createFuseModel(5000);
    m.start(1000);
    expect(m.tick(5999)).toEqual({ fraction: 4999 / 5000, expired: false });
    expect(m.tick(6000)).toEqual({ fraction: 1, expired: true });
    expect(m.tick(6001).expired).toBe(true);
    expect(m.tick(60000)).toEqual({ fraction: 1, expired: true });
  });

  it('reports the burnt share as it goes', () => {
    const m = createFuseModel(4000);
    m.start(0);
    expect(m.tick(1000).fraction).toBe(0.25);
    expect(m.tick(2000).fraction).toBe(0.5);
    expect(m.elapsed(3000)).toBe(3000);
  });

  it('excludes paused time (pause then resume)', () => {
    const m = createFuseModel(5000);
    m.start(0);
    m.pause(1000);
    m.resume(4000);
    expect(m.elapsed(6000)).toBe(3000);
    expect(m.tick(6999).expired).toBe(false);
    expect(m.tick(8000).expired).toBe(true);
  });

  it('stands still while paused', () => {
    const m = createFuseModel(5000);
    m.start(0);
    m.pause(1000);
    expect(m.elapsed(1000)).toBe(1000);
    expect(m.elapsed(900000)).toBe(1000);
    expect(m.tick(900000)).toEqual({ fraction: 0.2, expired: false });
  });

  it('the 600 ms wrong-digit shake pause delays the end by exactly 600 ms', () => {
    const m = createFuseModel(3000);
    m.start(0);
    m.pause(1000);
    m.resume(1600);
    expect(m.tick(3599).expired).toBe(false);
    expect(m.tick(3600).expired).toBe(true);
  });

  it('pause twice and resume twice are harmless', () => {
    const m = createFuseModel(5000);
    m.start(0);
    m.pause(1000);
    m.pause(2000); // still paused since 1000
    m.resume(3000);
    m.resume(4000); // not paused
    expect(m.elapsed(5000)).toBe(1000 + 2000);
  });

  it('ignores pause and resume before start', () => {
    const m = createFuseModel(5000);
    m.pause(100);
    m.resume(200);
    m.start(1000);
    expect(m.elapsed(2000)).toBe(1000);
  });

  it('start twice keeps the first start', () => {
    const m = createFuseModel(5000);
    m.start(1000);
    m.start(3000);
    expect(m.elapsed(3500)).toBe(2500);
  });

  it('never goes negative when a time arrives from before the start', () => {
    const m = createFuseModel(5000);
    m.start(1000);
    expect(m.elapsed(500)).toBe(0);
    expect(m.tick(500)).toEqual({ fraction: 0, expired: false });
  });

  it('a pause after the end does not un-expire it', () => {
    const m = createFuseModel(1000);
    m.start(0);
    expect(m.tick(1000).expired).toBe(true);
    m.pause(1200);
    m.resume(2000);
    expect(m.tick(2500).expired).toBe(true);
  });

  it('a pause at the very start burns nothing', () => {
    const m = createFuseModel(1000);
    m.start(0);
    m.pause(0);
    expect(m.tick(50000)).toEqual({ fraction: 0, expired: false });
    m.resume(50000);
    expect(m.tick(50999).expired).toBe(false);
    expect(m.tick(51000).expired).toBe(true);
  });

  it.each([0, -5, Number.NaN, Number.POSITIVE_INFINITY])('a nonsense limit (%s) never crashes and still behaves', (limit) => {
    const m = createFuseModel(limit);
    m.start(0);
    const r = m.tick(10);
    expect(Number.isFinite(r.fraction)).toBe(true);
    expect(r.fraction).toBeGreaterThanOrEqual(0);
    expect(r.fraction).toBeLessThanOrEqual(1);
  });

  it('matches a brute-force oracle over 400 random pause/resume sequences', () => {
    let seed = 7;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    for (let n = 0; n < 400; n += 1) {
      const limit = 500 + Math.floor(rnd() * 20000);
      const m = createFuseModel(limit);
      let now = Math.floor(rnd() * 1000);
      m.start(now);
      let paused = false;
      let burnt = 0; // oracle: running time, in 1 ms steps
      const steps = 5 + Math.floor(rnd() * 25);
      for (let i = 0; i < steps; i += 1) {
        const dt = Math.floor(rnd() * 1500);
        for (let k = 0; k < dt; k += 1) { if (!paused) burnt += 1; }
        now += dt;
        expect(m.elapsed(now)).toBe(burnt);
        expect(m.tick(now).expired).toBe(burnt >= limit);
        if (rnd() < 0.5) { if (paused) m.resume(now); else m.pause(now); paused = !paused; }
      }
    }
  });
});

// ───────────── the fuse on screen ─────────────

describe('fuse view', () => {
  afterEach(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.body.innerHTML = '';
  });

  const expiries = () => {
    const fn = vi.fn();
    return fn;
  };

  it('is a Hebrew-labelled picture with a test id and no numbers on it', () => {
    const clock = manualClock();
    const f = createFuse(clock, 10000, () => undefined, 'vertical-add');
    document.body.appendChild(f.el);
    expect(f.el.getAttribute('data-testid')).toBe('exercise-fuse');
    expect(f.el.getAttribute('role')).toBe('img');
    const label = f.el.getAttribute('aria-label') ?? '';
    expect(label).toMatch(/[א-ת]/);
    expect(/[A-Za-z0-9]/.test(label)).toBe(false);
    clock.advance(3000);
    expect(/[0-9]/.test(f.el.textContent ?? '')).toBe(false);
    expect(f.el.querySelector('input, button, [tabindex]')).toBeNull();
    f.stop();
  });

  it('calls onExpire exactly at the limit, once', () => {
    const clock = manualClock();
    const onExpire = expiries();
    const f = createFuse(clock, 4000, onExpire, 'fact');
    clock.advance(3999, 1);
    expect(onExpire).not.toHaveBeenCalled();
    expect(f.debug().expired).toBe(false);
    clock.advance(1, 1);
    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(f.debug().expired).toBe(true);
    clock.advance(10000);
    clock.jump(5000);
    expect(onExpire).toHaveBeenCalledTimes(1);
    f.stop();
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('expires even when time jumps past the limit in one tick', () => {
    const clock = manualClock();
    const onExpire = expiries();
    createFuse(clock, 4000, onExpire, 'fact');
    clock.jump(60000);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('stop() prevents the expiry and unsubscribes from the clock', () => {
    const clock = manualClock();
    const onExpire = expiries();
    const f = createFuse(clock, 4000, onExpire, 'fact');
    expect(clock.listeners).toBe(1);
    clock.advance(2000);
    f.stop();
    expect(clock.listeners).toBe(0);
    clock.advance(60000);
    expect(onExpire).not.toHaveBeenCalled();
    expect(f.debug().expired).toBe(false);
  });

  it('stop() twice is harmless', () => {
    const clock = manualClock();
    const f = createFuse(clock, 4000, () => undefined, 'fact');
    f.stop();
    expect(() => f.stop()).not.toThrow();
  });

  it('burns down the rope (the --burn variable) and shows urgency late, never a number', () => {
    const clock = manualClock();
    const f = createFuse(clock, 10000, () => undefined, 'vertical-sub');
    document.body.appendChild(f.el);
    expect(f.el.style.getPropertyValue('--burn')).toBe('0');
    expect(f.el.classList.contains('fuse-low')).toBe(false);
    clock.advance(5000);
    expect(Number(f.el.style.getPropertyValue('--burn'))).toBeCloseTo(0.5, 2);
    expect(f.el.classList.contains('fuse-low')).toBe(false);
    clock.advance(3000);
    expect(f.el.classList.contains('fuse-low')).toBe(true);
    f.stop();
  });

  it('marks the burnt-out fuse', () => {
    const clock = manualClock();
    const f = createFuse(clock, 1000, () => undefined, 'fact');
    clock.advance(1000);
    expect(f.el.classList.contains('is-out')).toBe(true);
    expect(f.el.style.getPropertyValue('--burn')).toBe('1');
  });

  it('pause() and resume() stop and restart the burning (excluding the paused time)', () => {
    const clock = manualClock();
    const onExpire = expiries();
    const f = createFuse(clock, 4000, onExpire, 'fact');
    clock.advance(1000);
    f.pause();
    expect(f.debug().paused).toBe(true);
    expect(f.el.classList.contains('is-paused')).toBe(true);
    clock.advance(20000);
    expect(onExpire).not.toHaveBeenCalled();
    expect(f.debug().elapsedMs).toBe(1000);
    f.resume();
    expect(f.debug().paused).toBe(false);
    expect(f.el.classList.contains('is-paused')).toBe(false);
    clock.advance(2999, 1);
    expect(onExpire).not.toHaveBeenCalled();
    clock.advance(1, 1);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('stays paused until every reason is released (tts and manual)', () => {
    const clock = manualClock();
    const f = createFuse(clock, 4000, () => undefined, 'hear-type');
    f.pause('tts');
    f.pause('manual');
    clock.advance(1000);
    f.resume('tts');
    expect(f.debug().paused).toBe(true);
    clock.advance(1000);
    f.resume('manual');
    expect(f.debug().paused).toBe(false);
    clock.advance(1000);
    expect(f.debug().elapsedMs).toBe(1000);
    f.stop();
  });

  it('resume of a reason that is not held is harmless', () => {
    const clock = manualClock();
    const f = createFuse(clock, 4000, () => undefined, 'fact');
    f.resume('tts');
    clock.advance(500);
    expect(f.debug().elapsedMs).toBe(500);
    f.stop();
  });

  it('pauseFor(600) holds the fuse for exactly 600 ms of clock time', () => {
    const clock = manualClock();
    const onExpire = expiries();
    const f = createFuse(clock, 3000, onExpire, 'vertical-add');
    clock.advance(1000);
    f.pauseFor(600);
    expect(f.debug().paused).toBe(true);
    clock.advance(599, 1);
    expect(f.debug().paused).toBe(true);
    clock.advance(1, 1);
    expect(f.debug().paused).toBe(false);
    clock.advance(1999, 1); // 1000 burnt before the hold, 1999 after it
    expect(onExpire).not.toHaveBeenCalled();
    clock.advance(1, 1);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('pauseFor is exact even when the clock ticks coarsely (one jump over the whole pause)', () => {
    const clock = manualClock();
    const f = createFuse(clock, 10000, () => undefined, 'vertical-add');
    clock.advance(1000);
    f.pauseFor(600);
    clock.jump(2000); // the pause ended at +600; 1400 ms burnt after it
    expect(f.debug().paused).toBe(false);
    expect(f.debug().elapsedMs).toBe(1000 + 1400);
    f.stop();
  });

  it('a second shake while one is running extends the hold, never shortens it', () => {
    const clock = manualClock();
    const f = createFuse(clock, 10000, () => undefined, 'vertical-add');
    f.pauseFor(600);
    clock.advance(400, 1);
    f.pauseFor(600); // until 1000
    clock.advance(599, 1); // 999
    expect(f.debug().paused).toBe(true);
    clock.advance(1, 1);
    expect(f.debug().paused).toBe(false);
    expect(f.debug().elapsedMs).toBe(0);
    f.stop();
  });

  it('pauseFor and a manual hold together: the fuse waits for both', () => {
    const clock = manualClock();
    const f = createFuse(clock, 10000, () => undefined, 'vertical-add');
    f.pause('tts');
    f.pauseFor(600);
    clock.advance(2000);
    expect(f.debug().paused).toBe(true);
    f.resume('tts');
    expect(f.debug().paused).toBe(false);
    f.stop();
  });

  it('pauses while the page is hidden and resumes when it is shown again', () => {
    const clock = manualClock();
    const f = createFuse(clock, 4000, () => undefined, 'fact');
    clock.advance(1000);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(f.debug().paused).toBe(true);
    clock.advance(30000);
    expect(f.debug().elapsedMs).toBe(1000);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(f.debug().paused).toBe(false);
    clock.advance(500);
    expect(f.debug().elapsedMs).toBe(1500);
    f.stop();
  });

  it('starts paused when the page is already hidden', () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    const clock = manualClock();
    const f = createFuse(clock, 4000, () => undefined, 'fact');
    clock.advance(10000);
    expect(f.debug().paused).toBe(true);
    expect(f.debug().elapsedMs).toBe(0);
    f.stop();
  });

  it('stop() removes the visibility listener (a hidden page cannot touch a stopped fuse)', () => {
    const clock = manualClock();
    const f = createFuse(clock, 4000, () => undefined, 'fact');
    f.stop();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(f.debug().paused).toBe(false);
  });

  it('being hidden does not release a hold of another reason when the page comes back', () => {
    const clock = manualClock();
    const f = createFuse(clock, 4000, () => undefined, 'hear-type');
    f.pause('tts');
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(f.debug().paused).toBe(true);
    f.resume('tts');
    expect(f.debug().paused).toBe(false);
    f.stop();
  });

  it('debug() reports the key, the limit, the elapsed time and the state', () => {
    const clock = manualClock();
    const f = createFuse(clock, 8000, () => undefined, 'frac-add');
    clock.advance(2500);
    expect(f.debug()).toEqual({ key: 'frac-add', limitMs: 8000, elapsedMs: 2500, paused: false, expired: false });
    f.stop();
  });

  it('keeps no work after the end: expired fuse has no clock listener', () => {
    const clock = manualClock();
    createFuse(clock, 500, () => undefined, 'fact');
    clock.advance(600);
    expect(clock.listeners).toBe(0);
  });

  it('survives an onExpire that stops the fuse itself', () => {
    const clock = manualClock();
    let view: ReturnType<typeof createFuse> | null = null;
    view = createFuse(clock, 500, () => { view?.stop(); }, 'fact');
    expect(() => clock.advance(600)).not.toThrow();
  });

  it('an exercise-sized fuse works at both ends of the range (45 s and 200 s)', () => {
    for (const limit of [20000, 45000, 200000]) {
      const clock = manualClock();
      const onExpire = expiries();
      createFuse(clock, limit, onExpire, 'vertical-mul');
      clock.advance(limit - 100, 100);
      expect(onExpire).not.toHaveBeenCalled();
      clock.advance(100, 100);
      expect(onExpire).toHaveBeenCalledTimes(1);
    }
  });
});
