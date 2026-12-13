// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { createActionRing } from '../../../src/ui/components/action-ring';
import type { RingPlace } from '../../../src/ui/components/action-ring';
import { createTutorialHint } from '../../../src/ui/components/tutorial-hint';
import { describeGoal } from '../../../src/ui/goal-view';
import { G } from '../../../src/i18n/he-game';

function host(): HTMLElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return el;
}
const ok: RingPlace = { state: 'ok', block: 'grass', count: 5 };

function ring(over: Partial<Parameters<typeof createActionRing>[0]> = {}) {
  const calls = { brk: vi.fn(), place: vi.fn(), close: vi.fn() };
  const r = createActionRing({
    host: host(), anchor: { x: 100, y: 300 }, ore: false, place: ok,
    onBreak: calls.brk, onPlace: calls.place, onClose: calls.close, ...over,
  });
  const q = (id: string) => r.el.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
  return { r, calls, q };
}

describe('action ring', () => {
  it('has a pickaxe and a block button and routes clicks', () => {
    const { calls, q } = ring();
    q('ring-break')!.click();
    q('ring-place')!.click();
    q('ring-close')!.click();
    expect(calls.brk).toHaveBeenCalledOnce();
    expect(calls.place).toHaveBeenCalledOnce();
    expect(calls.close).toHaveBeenCalledOnce();
  });

  it('shows the selected block count on the build button', () => {
    const { q } = ring();
    expect(q('ring-place')!.textContent).toContain('5');
    expect(q('ring-place')!.disabled).toBe(false);
  });

  it('disables the build button with an inline hint: no block, none left, no room', () => {
    const cases: [RingPlace, string][] = [
      [{ state: 'no-block', block: null, count: 0 }, G.ring.noBlock],
      [{ state: 'out-of-blocks', block: 'grass', count: 0 }, G.hud.outOfBlocks],
      [{ state: 'no-room', block: 'grass', count: 3 }, G.ring.noRoom],
    ];
    for (const [place, text] of cases) {
      const { q } = ring({ place });
      expect(q('ring-place')!.disabled, text).toBe(true);
      expect(q('ring-hint')!.hidden).toBe(false);
      expect(q('ring-hint')!.textContent).toBe(text);
    }
  });

  it('updates when the selection changes', () => {
    const { r, q } = ring({ place: { state: 'no-block', block: null, count: 0 } });
    expect(q('ring-place')!.disabled).toBe(true);
    r.setPlace(ok);
    expect(q('ring-place')!.disabled).toBe(false);
    expect(q('ring-hint')!.hidden).toBe(true);
  });

  it('on a glowing ore only the pickaxe shows', () => {
    const { q } = ring({ ore: true });
    expect(q('ring-break')).not.toBeNull();
    expect(q('ring-place')).toBeNull();
  });

  it('stays inside the screen: clamped to a 360 px wide host', () => {
    const h = host();
    Object.defineProperty(h, 'clientWidth', { value: 360 });
    Object.defineProperty(h, 'clientHeight', { value: 640 });
    const r = createActionRing({ host: h, anchor: { x: 2, y: 5 }, ore: false, place: ok, onBreak() {}, onPlace() {}, onClose() {} });
    const start = parseInt(r.el.style.insetInlineStart || '0', 10);
    const top = parseInt(r.el.style.insetBlockStart || '0', 10);
    expect(start).toBeGreaterThanOrEqual(8);
    expect(top).toBeGreaterThanOrEqual(100);
    expect(top).toBeLessThanOrEqual(640 - 250);
  });

  it('every control has a Hebrew aria-label and no Latin', () => {
    const { r } = ring();
    for (const b of Array.from(r.el.querySelectorAll('button'))) {
      const label = b.getAttribute('aria-label') ?? '';
      expect(label).not.toBe('');
      expect(label).not.toMatch(/[A-Za-z]/);
    }
  });
});

describe('tutorial hint', () => {
  it('shows the step text, hides on request, and skips', () => {
    const skip = vi.fn();
    const t = createTutorialHint(skip);
    expect(t.el.hidden).toBe(true);
    t.set('walk');
    expect(t.el.hidden).toBe(false);
    expect(t.el.textContent).toContain(G.tutorial.walk);
    t.set('ring');
    expect(t.el.textContent).toContain(G.tutorial.ring);
    t.setHidden(true);
    expect(t.el.hidden).toBe(true);
    t.setHidden(false);
    expect(t.el.hidden).toBe(false);
    t.el.querySelector<HTMLButtonElement>('[data-testid="tutorial-skip"]')!.click();
    expect(skip).toHaveBeenCalledOnce();
    t.set(null);
    expect(t.el.hidden).toBe(true);
  });
});

describe('goal view: ore', () => {
  it('tells the child to go to the glowing rock and keeps the ore id', () => {
    const v = describeGoal({ kind: 'ore', oreId: 4 }, 'treant');
    expect(v.text).toBe(G.ore.goal);
    expect(v.oreId).toBe(4);
    expect(v.route).toBe('world');
  });
});

describe('strings', () => {
  it('uses the approved Hebrew for the ore spot and the touch verb', () => {
    const all = JSON.stringify([G.tutorial, G.ring, G.ore, G.night.mobNear, G.hud.placeHint]);
    expect(all).not.toContain('מחצב');
    expect(all).not.toContain('הקישו');
    expect(all).toContain('סלע נוצץ');
    expect(G.tutorial.walk).toBe('לחצו על האי כדי ללכת');
  });
});
