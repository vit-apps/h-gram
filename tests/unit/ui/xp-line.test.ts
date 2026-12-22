// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { G } from '../../../src/i18n/he-game';
import { xpLine, xpPlan } from '../../../src/ui/components/xp-line';
import { xpInfo } from '../../../src/ui/format';

describe('xpPlan: what the bar does while the child watches', () => {
  it('no level-up: the bar just fills from where it was to where it is', () => {
    const p = xpPlan(12, 20); // level 1 (10..40): 2/30 → 10/30
    expect(p.levelBefore).toBe(1);
    expect(p.levelAfter).toBe(1);
    expect(p.fromPct).toBeCloseTo(xpInfo(12).pct * 100, 5);
    expect(p.steps).toEqual([{ toPct: xpInfo(20).pct * 100 }]);
  });

  it('one level-up: fill to the top, level pops, the bar starts again and fills to the new place', () => {
    const p = xpPlan(8, 21); // level 0 → 1
    expect(p.levelBefore).toBe(0);
    expect(p.levelAfter).toBe(1);
    expect(p.steps).toEqual([{ toPct: 100, levelUp: 1 }, { toPct: xpInfo(21).pct * 100 }]);
  });

  it('two level-ups in one round pop twice, in order', () => {
    const p = xpPlan(5, 45); // level 0 → 2 (40 = level 2)
    expect(p.levelAfter).toBe(2);
    expect(p.steps.map((s) => s.levelUp)).toEqual([1, 2, undefined]);
    expect(p.steps.map((s) => s.toPct).slice(0, 2)).toEqual([100, 100]);
  });

  it('exactly on the threshold counts as the new level, bar at the start', () => {
    const p = xpPlan(9, 10);
    expect(p.levelAfter).toBe(1);
    expect(p.steps.at(-1)!.toPct).toBe(0);
  });

  it('no gain: nothing to animate', () => {
    const p = xpPlan(30, 30);
    expect(p.steps).toEqual([{ toPct: xpInfo(30).pct * 100 }]);
    expect(p.levelBefore).toBe(p.levelAfter);
  });

  it('a negative or odd input never produces a bar outside 0..100', () => {
    for (const [a, b] of [[-5, 3], [0, 0], [1e6, 1e6 + 5], [3, 1]] as const) {
      const p = xpPlan(a, b);
      expect(p.fromPct).toBeGreaterThanOrEqual(0);
      expect(p.fromPct).toBeLessThanOrEqual(100);
      for (const s of p.steps) { expect(s.toPct).toBeGreaterThanOrEqual(0); expect(s.toPct).toBeLessThanOrEqual(100); }
    }
  });
});

describe('xpLine: the level badge and the bar in the summary', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });
  const q = (el: HTMLElement, id: string): HTMLElement | null => el.querySelector(`[data-testid="${id}"]`);

  it('starts at the old level and the old fill; no level-up line yet', () => {
    const sfx: string[] = [];
    const line = xpLine({ before: 8, after: 21, sfx: (n) => sfx.push(n), reduced: false });
    expect(q(line.el, 'level-badge')!.getAttribute('data-level')).toBe('0');
    expect(q(line.el, 'xp-bar')!.getAttribute('data-pct')).toBe(String(Math.round(xpInfo(8).pct * 100)));
    expect(q(line.el, 'level-up-line')).toBeNull();
  });

  it('plays: fills, the badge pops with a new level and a sound, the line says it, the bar settles', async () => {
    const sfx: string[] = [];
    const line = xpLine({ before: 8, after: 21, sfx: (n) => sfx.push(n), reduced: false });
    document.body.appendChild(line.el);
    const done = line.play();
    await vi.advanceTimersByTimeAsync(6000);
    await done;
    expect(q(line.el, 'level-badge')!.getAttribute('data-level')).toBe('1');
    expect(q(line.el, 'level-up-line')!.textContent).toBe(G.levelUp(1));
    expect(q(line.el, 'level-up-line')!.hidden).toBe(false);
    expect(q(line.el, 'xp-bar')!.getAttribute('data-pct')).toBe(String(Math.round(xpInfo(21).pct * 100)));
    expect(sfx).toEqual(['level-up']);
  });

  it('the badge pops at the moment of the level-up, not before the bar is full', async () => {
    const line = xpLine({ before: 8, after: 21, sfx: () => undefined, reduced: false });
    document.body.appendChild(line.el);
    void line.play();
    await vi.advanceTimersByTimeAsync(100);
    expect(q(line.el, 'xp-bar')!.getAttribute('data-state')).toBe('idle');
    await vi.advanceTimersByTimeAsync(400);
    expect(q(line.el, 'level-badge')!.getAttribute('data-level')).toBe('0');
    expect(q(line.el, 'xp-bar')!.getAttribute('data-state')).toBe('filling');
    await vi.advanceTimersByTimeAsync(6000);
    expect(q(line.el, 'level-badge')!.getAttribute('data-level')).toBe('1');
  });

  it('two level-ups pop twice and the line names the last one', async () => {
    const sfx: string[] = [];
    const line = xpLine({ before: 5, after: 45, sfx: (n) => sfx.push(n), reduced: false });
    document.body.appendChild(line.el);
    const done = line.play();
    await vi.advanceTimersByTimeAsync(12_000);
    await done;
    expect(sfx).toEqual(['level-up', 'level-up']);
    expect(q(line.el, 'level-up-line')!.textContent).toBe(G.levelUp(2));
  });

  it('no level-up: no line, the bar grows, silence', async () => {
    const sfx: string[] = [];
    const line = xpLine({ before: 12, after: 20, sfx: (n) => sfx.push(n), reduced: false });
    document.body.appendChild(line.el);
    const done = line.play();
    await vi.advanceTimersByTimeAsync(3000);
    await done;
    expect(q(line.el, 'level-up-line')).toBeNull();
    expect(q(line.el, 'xp-bar')!.getAttribute('data-pct')).toBe(String(Math.round(xpInfo(20).pct * 100)));
    expect(sfx).toEqual([]);
  });

  it('reduced motion: the end state at once, the sound still plays', async () => {
    const sfx: string[] = [];
    const line = xpLine({ before: 8, after: 21, sfx: (n) => sfx.push(n), reduced: true });
    document.body.appendChild(line.el);
    await line.play();
    expect(q(line.el, 'level-badge')!.getAttribute('data-level')).toBe('1');
    expect(q(line.el, 'level-up-line')).not.toBeNull();
    expect(sfx).toEqual(['level-up']);
  });

  it('the bar is a Hebrew progressbar; no Latin letters anywhere', () => {
    const line = xpLine({ before: 8, after: 21, sfx: () => undefined, reduced: true });
    const bar = q(line.el, 'xp-bar')!;
    expect(bar.getAttribute('role')).toBe('progressbar');
    expect(bar.getAttribute('aria-label')).toMatch(/[א-ת]/);
    line.el.querySelectorAll('[aria-label]').forEach((n) => expect(/[A-Za-z]/.test(n.getAttribute('aria-label')!)).toBe(false));
    expect(/[A-Za-z]/.test(line.el.textContent ?? '')).toBe(false);
  });

  it('play twice is harmless (the second call waits for the first)', async () => {
    const sfx: string[] = [];
    const line = xpLine({ before: 8, after: 21, sfx: (n) => sfx.push(n), reduced: false });
    document.body.appendChild(line.el);
    const a = line.play();
    const b = line.play();
    await vi.advanceTimersByTimeAsync(8000);
    await Promise.all([a, b]);
    expect(sfx).toEqual(['level-up']);
  });
});
