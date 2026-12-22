// @vitest-environment happy-dom
/**
 * The math round's summary (review round 1): the perfect-round bonus is a gift (its own star tile), the level-up
 * plays inside the summary, and toasts wait until the summary has closed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Screen } from '../../../src/app/contracts';
import { G } from '../../../src/i18n/he-game';
import { MATH_FLOWS } from '../../../src/i18n/math/flows';
import { resetToastHolds, showToast } from '../../../src/ui/components/toast';
import { xpInfo } from '../../../src/ui/format';
import { mathMiningScreen } from '../../../src/ui/screens/math-mining';
import { session } from '../../../src/ui/session';
import { makeHarness } from './math-harness';
import type { Harness } from './math-harness';

let root: HTMLElement;
const mounted: Screen[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
  root = document.createElement('div');
  document.body.appendChild(root);
  session.bossFight = null;
});
afterEach(() => {
  for (const s of mounted.splice(0)) s.unmount();
  resetToastHolds();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

const q = <T extends HTMLElement = HTMLElement>(id: string): T | null => root.querySelector<T>(`[data-testid="${id}"]`);
const qa = (sel: string): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(sel)];

async function until(id: string, maxMs = 60_000): Promise<HTMLElement> {
  for (let t = 0; t < maxMs; t += 100) {
    const el = q(id);
    if (el) return el;
    await vi.advanceTimersByTimeAsync(100);
  }
  throw new Error(`[data-testid="${id}"] never showed up`);
}

async function playRound(h: Harness): Promise<void> {
  const s = mathMiningScreen();
  mounted.push(s);
  await s.mount(root, h.ctx, {});
  await until('mining-summary');
}

/** Real toasts into `root`, so the hold and the release can be seen. */
function realToasts(h: Harness): void {
  (h.ctx as { toast: (t: string) => void }).toast = (t) => showToast(root, t);
}
const shownToasts = (): string[] => qa('[data-testid="toast"]').map((t) => t.textContent ?? '');

describe('summary: the perfect-round bonus is a gift, not a duplicate', () => {
  it('a perfect round shows the drops merged into one tile per block and the bonus as its own star tile', async () => {
    const h = makeHarness({ island: 'math' });
    await playRound(h);
    const row = q('drop-row')!;
    const ids = [...row.querySelectorAll<HTMLElement>('.drop-chip')].map((c) => c.getAttribute('data-testid'));
    expect(new Set(ids).size, 'one tile per block in the main row').toBe(ids.length);
    const bonus = q('drop-bonus')!;
    expect(bonus).not.toBeNull();
    expect(row.contains(bonus)).toBe(false);
    expect(bonus.textContent).toContain(MATH_FLOWS.mining.bonus);
    expect(bonus.querySelector('.bonus-star')).not.toBeNull();
    expect(bonus.getAttribute('aria-label')).toBe(MATH_FLOWS.mining.bonusAria);
  });

  it('the bonus tile holds the gift: one more of the rarest block, and the apple', async () => {
    const h = makeHarness({ island: 'math' });
    await playRound(h);
    const items = qa('[data-testid="drop-bonus"] .bonus-item');
    expect(items.length).toBe(2);
    expect(q('bonus-apple')).not.toBeNull();
    for (const it of items) expect(it.textContent).toMatch(/\+1/);
  });

  it('a round with a miss has no bonus tile', async () => {
    const h = makeHarness({ island: 'math' });
    h.script((n) => ({ correct: n !== 1 }));
    await playRound(h);
    expect(q('drop-bonus')).toBeNull();
  });

  it('the inventory still got the drops and the bonus (nothing lost by the new layout)', async () => {
    const h = makeHarness({ island: 'math' });
    await playRound(h);
    expect(h.state().inventory.apple).toBeGreaterThanOrEqual(1);
  });
});

describe('summary: the level-up is its own animated line', () => {
  it('shows the level badge and the experience bar even without a level-up', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().xp = 12;
    h.script((n) => ({ correct: n !== 1 }));
    await playRound(h);
    expect(xpInfo(h.state().xp).level).toBe(1);
    expect(q('xp-line')).not.toBeNull();
    expect(q('level-badge')!.getAttribute('data-level')).toBe('1');
    expect(q('level-up-line')).toBeNull();
    await vi.advanceTimersByTimeAsync(4000);
    expect(q('xp-bar')!.getAttribute('data-pct')).toBe(String(Math.round(xpInfo(h.state().xp).pct * 100)));
  });

  it('a level-up round: the badge starts at the old level and pops to the new one while the child watches', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().xp = 8; // level 0; a round is worth more than 2 XP
    await playRound(h);
    const level = xpInfo(h.state().xp).level;
    expect(level).toBeGreaterThanOrEqual(1);
    expect(q('level-badge')!.getAttribute('data-level')).toBe('0');
    expect(q('level-up-line')).toBeNull();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(q('level-badge')!.getAttribute('data-level')).toBe(String(level));
    expect(q('level-up-line')!.textContent).toBe(G.levelUp(level));
    expect(q('xp-bar')!.getAttribute('data-state')).toBe('done');
    expect(h.sfx.filter((s) => s === 'level-up').length).toBeGreaterThanOrEqual(1);
  });

  it('the buttons are usable while the bar plays (nothing waits on the animation)', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().xp = 8;
    await playRound(h);
    q('mining-done')!.click();
    await vi.advanceTimersByTimeAsync(50);
    expect(h.went.at(-1)?.id).toBe('world');
  });

  it('no Latin letters in the summary', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().xp = 8;
    await playRound(h);
    await vi.advanceTimersByTimeAsync(10_000);
    const summary = q('mining-summary')!;
    expect(/[A-Za-z]/.test(summary.textContent ?? '')).toBe(false);
    summary.querySelectorAll('[aria-label]').forEach((n) => expect(/[A-Za-z]/.test(n.getAttribute('aria-label')!)).toBe(false));
  });
});

describe('summary: toasts wait until it has closed', () => {
  it('while the summary is open no toast shows; after it closes the achievement shows and the level-up toast does not', async () => {
    const h = makeHarness({ island: 'math' });
    realToasts(h);
    h.state().xp = 8;
    await playRound(h);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(shownToasts()).toEqual([]);
    const level = xpInfo(h.state().xp).level;
    q('mining-done')!.click();
    await vi.advanceTimersByTimeAsync(300);
    const toasts = shownToasts();
    expect(toasts.some((t) => t.includes(G.achievements.unlocked))).toBe(true);
    expect(toasts).not.toContain(G.levelUp(level));
  });

  it('the toast of a round that was cut short (the child left) is not lost: the hold is always released', async () => {
    const h = makeHarness({ island: 'math' });
    realToasts(h);
    const s = mathMiningScreen();
    mounted.push(s);
    await s.mount(root, h.ctx, {});
    await vi.advanceTimersByTimeAsync(300);
    s.unmount();
    await vi.advanceTimersByTimeAsync(5000);
    showToast(root, 'שלום');
    expect(shownToasts()).toContain('שלום');
  });

  it('after the summary closed, a later toast shows at once again', async () => {
    const h = makeHarness({ island: 'math' });
    realToasts(h);
    await playRound(h);
    q('mining-again')!.click();
    await vi.advanceTimersByTimeAsync(300);
    showToast(root, 'עוד הודעה');
    expect(shownToasts()).toContain('עוד הודעה');
  });
});
