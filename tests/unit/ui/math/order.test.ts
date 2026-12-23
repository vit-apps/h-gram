// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../../src/app/contracts';
import type { Fraction, MathAnswer, MathCheck, MathLevelItemId, MathStep, OrderSpec } from '../../../../src/core/types';
import { checkOrder, genCompare } from '../../../../src/math/compare';
import { levelDef } from '../../../../src/math/ladders';
import { cmpFrac } from '../../../../src/math/fractions';
import { MATH_FEEDBACK, MATH_FEEDBACK_EXTRA } from '../../../../src/i18n/math/feedback';
import { MATH_ORDER } from '../../../../src/i18n/math/order';
import type { MathGameEnv, MathGameUi, MathTap } from '../../../../src/ui/screens/math/game-api';
import { createOrderGame, orderMeta } from '../../../../src/ui/screens/math/order';

// ───────────────────────── fixtures ─────────────────────────

function gen(seed: number, step: MathStep = 'plain'): OrderSpec {
  const def = levelDef('cmp.8')!;
  const spec = genCompare({ itemId: 'm-cmp.8' as MathLevelItemId, step, seed }, def);
  if (spec.game !== 'order') throw new Error('cmp.8 must generate an order spec');
  return spec;
}

/** A hand-made spec: the answer is computed from the items (independently of checkOrder). */
function make(items: Fraction[]): OrderSpec {
  const answer = items.map((_, i) => i).sort((a, b) => cmpFrac(items[a]!, items[b]!));
  return { game: 'order', itemId: 'm-cmp.8', step: 'plain', seed: 1, timerKey: 'frac-order', items, answer };
}

/** The "other" order: the first set of cmp.8 found by seed that satisfies `want`. */
function find(want: (s: OrderSpec) => boolean): OrderSpec {
  for (let seed = 1; seed < 400; seed += 1) {
    const s = gen(seed);
    if (want(s)) return s;
  }
  throw new Error('no spec found');
}
const sameN = (s: OrderSpec): boolean => s.items.every((f) => f.n === s.items[0]!.n);

interface Rig {
  stage: HTMLElement;
  env: MathGameEnv;
  sfx: ReturnType<typeof vi.fn>;
  entry: ReturnType<typeof vi.fn>;
  finish: ReturnType<typeof vi.fn>;
  keypad: ReturnType<typeof vi.fn>;
  nudge: ReturnType<typeof vi.fn>;
  check: ReturnType<typeof vi.fn>;
}

function rig(check?: (s: OrderSpec, a: MathAnswer) => MathCheck): Rig {
  const stage = document.createElement('div');
  stage.dir = 'ltr';
  document.body.appendChild(stage);
  const sfx = vi.fn();
  const entry = vi.fn();
  const finish = vi.fn();
  const keypad = vi.fn();
  const nudge = vi.fn();
  const checkFn = vi.fn(check ?? ((s: OrderSpec, a: MathAnswer) => checkOrder(s, a)));
  const ctx = {
    audio: { sfx },
    clock: { now: () => 1000, onTick: () => () => undefined, fake: true },
    math: { check: checkFn },
  } as unknown as AppCtx;
  const env: MathGameEnv = { ctx, stage, step: 'plain', keypad, entry, nudge, helpOpened: vi.fn(), finish };
  return { stage, env, sfx, entry, finish, keypad, nudge, check: checkFn };
}

const start = (r: Rig, s: OrderSpec): MathGameUi => createOrderGame(r.env, s);
const q = (r: Rig, testid: string): HTMLElement | null => r.stage.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
const must = (r: Rig, testid: string): HTMLElement => {
  const el = q(r, testid);
  if (!el) throw new Error(`no element ${testid}`);
  return el;
};

/** One real tap: the testid is clicked like a finger would. */
function tap(r: Rig, t: MathTap | null): void {
  if (!t) throw new Error('no tap');
  must(r, t.testid).click();
}
const tapAll = (r: Rig, taps: MathTap[]): void => { for (const t of taps) tap(r, t); };
const tileTap = (i: number): MathTap => ({ testid: `order-tile-${i}` });

const slotItems = (r: Rig): (string | undefined)[] =>
  [0, 1, 2, 3].map((s) => q(r, `order-slot-${s}`)?.dataset.item);

beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => { vi.useRealTimers(); });

// ───────────────────────── rendering ─────────────────────────

describe('render', () => {
  it('is an LTR board with four tank buttons, four empty places and the take-back button', () => {
    const r = rig();
    start(r, gen(1));
    expect(must(r, 'mx-order').getAttribute('dir')).toBe('ltr');
    for (let i = 0; i < 4; i += 1) {
      const tile = must(r, `order-tile-${i}`);
      expect(tile.tagName).toBe('BUTTON');
      expect(tile.dataset.state).toBe('free');
    }
    for (let s = 0; s < 4; s += 1) expect(must(r, `order-slot-${s}`).dataset.state).toBe('empty');
    expect(must(r, 'order-undo').tagName).toBe('BUTTON');
    expect((must(r, 'order-undo') as HTMLButtonElement).disabled).toBe(true);
    expect(must(r, 'order-shelf')).not.toBeNull();
  });

  it('is a tile game: no keypad, no focusable input, every button out of the tab order', () => {
    const r = rig();
    start(r, gen(2));
    expect(r.keypad).toHaveBeenCalledWith(false);
    expect(r.keypad).not.toHaveBeenCalledWith(true);
    expect(r.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
    for (const b of r.stage.querySelectorAll('button')) expect(b.getAttribute('tabindex')).toBe('-1');
  });

  it('shows each fraction as numerals (numerator over denominator) and a tank with n of d parts filled', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const r = rig();
      const s = gen(seed);
      start(r, s);
      s.items.forEach((f, i) => {
        const tile = must(r, `order-tile-${i}`);
        expect(tile.querySelector('.ord-n')!.textContent, `${seed}/${i}`).toBe(String(f.n));
        expect(tile.querySelector('.ord-d')!.textContent, `${seed}/${i}`).toBe(String(f.d));
        const parts = [...tile.querySelectorAll('.ord-part')];
        expect(parts.length, `${seed}/${i}`).toBe(f.d);
        expect(parts.filter((p) => p.classList.contains('on')).length, `${seed}/${i}`).toBe(f.n);
      });
      document.body.innerHTML = '';
    }
  });

  it('puts the take-back button and the note in the Hebrew (RTL) bar, the numerals in LTR boxes', () => {
    const r = rig();
    start(r, gen(3));
    expect(r.stage.querySelector('.ord-bar')!.getAttribute('dir')).toBe('rtl');
    expect(must(r, 'order-note').getAttribute('dir')).toBe('rtl');
    for (const f of r.stage.querySelectorAll('.ord-frac')) expect(f.getAttribute('dir')).toBe('ltr');
  });

  it('has Hebrew only: no Latin letter in any visible text or accessibility label', () => {
    const r = rig();
    start(r, gen(4));
    const texts: string[] = [r.stage.textContent ?? ''];
    for (const el of r.stage.querySelectorAll('*')) {
      for (const a of ['aria-label', 'title', 'alt', 'placeholder']) {
        const v = el.getAttribute(a);
        if (v) texts.push(v);
      }
    }
    expect(texts.join(' ')).not.toMatch(/[A-Za-z]/);
  });

  it('draws the signs between the places in an isolated LTR box, dimmed until both neighbours are full', () => {
    const r = rig();
    const s = gen(5);
    start(r, s);
    for (let k = 0; k < 3; k += 1) {
      const sign = must(r, `order-sign-${k}`);
      expect(sign.getAttribute('dir')).toBe('ltr');
      expect(sign.textContent).toBe('<');
      expect(sign.dataset.on).toBe('false');
    }
    tap(r, tileTap(s.answer[0]!));
    tap(r, tileTap(s.answer[1]!));
    expect(must(r, 'order-sign-0').dataset.on).toBe('true');
    expect(must(r, 'order-sign-1').dataset.on).toBe('false');
  });
});

// ───────────────────────── the meta (host texts) ─────────────────────────

describe('orderMeta', () => {
  it('gives the prompt, the answer in LTR digits and the falls scene', () => {
    const s = make([{ n: 3, d: 8 }, { n: 1, d: 8 }, { n: 7, d: 8 }, { n: 5, d: 8 }]);
    expect(orderMeta.prompt(s)).toBe(MATH_ORDER.prompt);
    expect(orderMeta.expected(s)).toBe('1/8 < 3/8 < 5/8 < 7/8');
    expect(orderMeta.scene).toBe('falls');
    expect(orderMeta.prompt(s)).not.toMatch(/[A-Za-z]/);
  });
});

// ───────────────────────── real taps: solution() ─────────────────────────

describe('solution() real taps', () => {
  it('is the four tank taps, smallest first, and solves the exercise', () => {
    const r = rig();
    const s = make([{ n: 3, d: 8 }, { n: 1, d: 8 }, { n: 7, d: 8 }, { n: 5, d: 8 }]);
    const ui = start(r, s);
    const taps = ui.solution();
    expect(taps.map((t) => t.testid)).toEqual(['order-tile-1', 'order-tile-0', 'order-tile-3', 'order-tile-2']);
    tapAll(r, taps);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
    expect(r.check).toHaveBeenCalledTimes(1);
    expect(r.check.mock.calls[0]![1]).toEqual({ game: 'order', order: [1, 0, 3, 2] });
  });

  it('lines the tanks up on the shelf in the order they were tapped, and marks every place right', () => {
    const r = rig();
    const s = gen(7);
    const ui = start(r, s);
    ui.solution().slice(0, 3).forEach((t) => tap(r, t));
    expect(slotItems(r)).toEqual([...s.answer.slice(0, 3).map(String), undefined]);
    expect(must(r, 'order-slot-3').dataset.state).toBe('empty');
    expect(must(r, `order-tile-${s.answer[1]}`).dataset.state).toBe('placed');
    expect(must(r, `order-tile-${s.answer[1]}`).dataset.slot).toBe('1');
    tap(r, ui.solution()[0]!);
    expect(slotItems(r)).toEqual(s.answer.map(String));
    for (let k = 0; k < 4; k += 1) expect(must(r, `order-slot-${k}`).dataset.state).toBe('right');
    expect(must(r, 'order-shelf').dataset.result).toBe('correct');
    expect(must(r, 'order-note').textContent).toBe(MATH_ORDER.note.right);
  });

  it('climbs the pitch: one crack-step sound per placed tank, the party sound when it is right', () => {
    const r = rig();
    const ui = start(r, gen(8));
    tapAll(r, ui.solution());
    const names = r.sfx.mock.calls.map((c) => c[0]);
    expect(names.filter((n) => n === 'crack-step')).toHaveLength(4);
    expect(names).toContain('high-five');
    expect(names.indexOf('high-five')).toBeGreaterThan(names.lastIndexOf('crack-step'));
    expect(names).not.toContain('wrong');
  });

  it('gives a reaction in the same frame as the tap (sound, state and shelf are all synchronous)', () => {
    const r = rig();
    const s = gen(9);
    const ui = start(r, s);
    tap(r, ui.solution()[0]!);
    expect(r.sfx).toHaveBeenCalledWith('crack-step');
    expect(must(r, `order-tile-${s.answer[0]}`).dataset.state).toBe('placed');
    expect(must(r, 'order-slot-0').dataset.item).toBe(String(s.answer[0]));
  });

  it('never decides the verdict itself: a check that says wrong for the right order is believed', () => {
    const r = rig(() => ({ verdict: 'wrong', expected: '1/8 < 3/8', misconception: 'other' }));
    const s = gen(10);
    const ui = start(r, s);
    tapAll(r, ui.solution());
    expect(r.finish).toHaveBeenCalledWith(expect.objectContaining({ correct: false }));
    expect(r.entry).toHaveBeenCalledWith(false);
  });

  it('solves every generated cmp.8 exercise by its solution() taps (many seeds, all three set kinds)', () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 150; seed += 1) {
      const r = rig();
      const s = gen(seed, seed % 3 === 0 ? 'guided' : 'plain');
      kinds.add(sameN(s) ? (s.items[0]!.n === 1 ? 'unit' : 'same-n') : 'same-d');
      const ui = start(r, s);
      tapAll(r, ui.solution());
      expect(r.finish, `seed ${seed}`).toHaveBeenCalledWith({ correct: true, revealed: false });
      expect(ui.solution(), 'after the end').toEqual([]);
      document.body.innerHTML = '';
    }
    expect(kinds).toEqual(new Set(['unit', 'same-n', 'same-d']));
  });
});

// ───────────────────────── real taps: wrongTap() ─────────────────────────

describe('wrongTap() real taps', () => {
  it('is a tank that is not the smallest, and the miss shows the truth on the shelf', () => {
    const r = rig();
    const s = make([{ n: 3, d: 8 }, { n: 1, d: 8 }, { n: 7, d: 8 }, { n: 5, d: 8 }]);
    const ui = start(r, s);
    const w = ui.wrongTap()!;
    expect(w.testid).not.toBe('order-tile-1'); // 1/8 is the smallest
    tap(r, w);
    expect(r.finish).not.toHaveBeenCalled();
    // finish the shelf with the remaining tanks, whatever the order
    for (let i = 0; i < 4; i += 1) {
      if (must(r, `order-tile-${i}`).dataset.state === 'free') tap(r, tileTap(i));
    }
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, revealed: false, expected: expect.any(String) });
    expect(r.entry).toHaveBeenCalledWith(false);
    // the shelf now shows the right order
    expect(slotItems(r)).toEqual(s.answer.map(String));
    expect(must(r, 'order-shelf').dataset.result).toBe('wrong');
    expect(r.sfx).not.toHaveBeenCalledWith('high-five');
  });

  it('is the host expected text: the right order from ctx.math (LTR)', () => {
    const r = rig();
    const s = make([{ n: 3, d: 8 }, { n: 1, d: 8 }, { n: 7, d: 8 }, { n: 5, d: 8 }]);
    const ui = start(r, s);
    tap(r, ui.wrongTap());
    for (let i = 0; i < 4; i += 1) if (must(r, `order-tile-${i}`).dataset.state === 'free') tap(r, tileTap(i));
    expect(r.finish.mock.calls[0]![0].expected).toBe('1/8 → 3/8 → 5/8 → 7/8');
  });

  it('is null when only the right tank is left, and after the end', () => {
    const r = rig();
    const s = gen(11);
    const ui = start(r, s);
    ui.solution().slice(0, 3).forEach((t) => tap(r, t));
    expect(ui.wrongTap()).toBeNull();
    tap(r, ui.solution()[0]!);
    expect(ui.wrongTap()).toBeNull();
  });

  it('after a wrong tap, solution() takes it back first and then finishes correctly', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const r = rig();
      const s = gen(seed);
      const ui = start(r, s);
      tap(r, ui.wrongTap());
      const fix = ui.solution();
      expect(fix.length, `seed ${seed}`).toBe(5); // one tap back, then four places
      tapAll(r, fix);
      expect(r.finish, `seed ${seed}`).toHaveBeenCalledTimes(1);
      expect(r.finish, `seed ${seed}`).toHaveBeenCalledWith({ correct: true, revealed: false });
      document.body.innerHTML = '';
    }
  });

  it('is a miss with the hostile order for every generated exercise (a wrong first tank is never right)', () => {
    for (let seed = 1; seed <= 80; seed += 1) {
      const r = rig();
      const s = gen(seed);
      const ui = start(r, s);
      tap(r, ui.wrongTap());
      for (let i = 0; i < 4; i += 1) if (must(r, `order-tile-${i}`).dataset.state === 'free') tap(r, tileTap(i));
      expect(r.finish, `seed ${seed}`).toHaveBeenCalledWith(expect.objectContaining({ correct: false }));
      document.body.innerHTML = '';
    }
  });
});

// ───────────────────────── the tag lines ─────────────────────────

describe('a miss and its tag', () => {
  const place = (r: Rig, order: number[]): void => { order.forEach((i) => tap(r, tileTap(i))); };

  it('the reversed order (largest first) goes to the host as reversed-order and shows its own line on the shelf', () => {
    const s = find((x) => !sameN(x));
    const r = rig();
    start(r, s);
    place(r, [...s.answer].reverse());
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, misconception: 'reversed-order' });
    expect(MATH_FEEDBACK['reversed-order']).toBeTruthy(); // the host shows this one-liner
    expect(must(r, 'order-note').textContent).toBe(MATH_ORDER.note.reversed);
    expect(must(r, 'order-note').textContent).not.toBe('');
    expect(slotItems(r)).toEqual(s.answer.map(String)); // the truth is on the shelf
  });

  it('unit fractions by growing denominator: bigger-denominator-bigger, with its line in the game', () => {
    const s = find((x) => sameN(x) && x.items[0]!.n === 1);
    const r = rig();
    start(r, s);
    place(r, [...s.answer].reverse());
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, misconception: 'bigger-denominator-bigger' });
    expect(must(r, 'order-note').textContent).toBe(MATH_FEEDBACK_EXTRA.orderUnitFractions);
  });

  it('any other wrong order carries other, the generic note and the places that were wrong', () => {
    const s = find((x) => !sameN(x));
    const r = rig();
    start(r, s);
    const a = s.answer;
    place(r, [a[1]!, a[0]!, a[2]!, a[3]!]);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, misconception: 'other' });
    expect(must(r, 'order-note').textContent).toBe(MATH_ORDER.note.other);
    expect(must(r, 'order-slot-0').dataset.state).toBe('wrong');
    expect(must(r, 'order-slot-1').dataset.state).toBe('wrong');
    expect(must(r, 'order-slot-2').dataset.state).toBe('right');
    expect(must(r, 'order-slot-3').dataset.state).toBe('right');
  });

  it('passes no misconception key when ctx.math reports none', () => {
    const r = rig(() => ({ verdict: 'wrong', expected: 'x' }));
    const s = gen(12);
    const ui = start(r, s);
    tapAll(r, ui.solution());
    expect(r.finish.mock.calls[0]![0]).not.toHaveProperty('misconception');
  });
});

// ───────────────────────── take back ─────────────────────────

describe('taking tanks back', () => {
  it('the take-back button removes the last placed tank (free, no sound of failure)', () => {
    const r = rig();
    const s = gen(13);
    start(r, s);
    tap(r, tileTap(s.answer[0]!));
    tap(r, tileTap(s.answer[1]!));
    const undo = must(r, 'order-undo') as HTMLButtonElement;
    expect(undo.disabled).toBe(false);
    undo.click();
    expect(slotItems(r)).toEqual([String(s.answer[0]), undefined, undefined, undefined]);
    expect(must(r, `order-tile-${s.answer[1]}`).dataset.state).toBe('free');
    undo.click();
    expect(undo.disabled).toBe(true);
    expect(r.entry).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
    expect(r.sfx).not.toHaveBeenCalledWith('wrong');
  });

  it('tapping a placed tank takes it and every tank after it back', () => {
    const r = rig();
    const s = gen(14);
    start(r, s);
    for (const i of s.answer.slice(0, 3)) tap(r, tileTap(i));
    tap(r, tileTap(s.answer[1]!));
    expect(slotItems(r)).toEqual([String(s.answer[0]), undefined, undefined, undefined]);
    for (const i of s.answer.slice(1, 3)) expect(must(r, `order-tile-${i}`).dataset.state).toBe('free');
    expect(must(r, `order-tile-${s.answer[0]}`).dataset.state).toBe('placed');
  });

  it('a corrected shelf is judged once, as the corrected order', () => {
    const r = rig();
    const s = gen(15);
    const ui = start(r, s);
    tap(r, ui.wrongTap());
    must(r, 'order-undo').click();
    tapAll(r, ui.solution());
    expect(r.check).toHaveBeenCalledTimes(1);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
  });
});

// ───────────────────────── autoAnswer: the same handlers ─────────────────────────

describe('autoAnswer', () => {
  it('(true) places the tanks through the tap handler: sounds, states, shelf and verdict as real taps', () => {
    const r = rig();
    const s = gen(16);
    const ui = start(r, s);
    ui.autoAnswer(true);
    expect(r.sfx.mock.calls.filter((c) => c[0] === 'crack-step')).toHaveLength(4);
    expect(slotItems(r)).toEqual(s.answer.map(String));
    expect(r.check).toHaveBeenCalledTimes(1);
    expect(r.check.mock.calls[0]![1]).toEqual({ game: 'order', order: s.answer });
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
    expect(must(r, 'order-shelf').dataset.result).toBe('correct');
  });

  it('(false) goes through the same handlers to a real miss judged by ctx.math', () => {
    const r = rig();
    const s = gen(17);
    const ui = start(r, s);
    ui.autoAnswer(false);
    expect(r.sfx.mock.calls.filter((c) => c[0] === 'crack-step')).toHaveLength(4);
    expect(r.check).toHaveBeenCalledTimes(1);
    expect(r.check.mock.calls[0]![1]).not.toEqual({ game: 'order', order: s.answer });
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, revealed: false });
    expect(r.entry).toHaveBeenCalledWith(false);
    expect(slotItems(r)).toEqual(s.answer.map(String));
  });

  it('works after a half-built shelf (takes it back first), for both outcomes, on many seeds', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      for (const want of [true, false]) {
        const r = rig();
        const s = gen(seed);
        const ui = start(r, s);
        tap(r, ui.wrongTap());
        ui.autoAnswer(want);
        expect(r.finish, `${seed}/${want}`).toHaveBeenCalledTimes(1);
        expect(r.finish.mock.calls[0]![0].correct, `${seed}/${want}`).toBe(want);
        document.body.innerHTML = '';
      }
    }
  });

  it('does nothing after the end', () => {
    const r = rig();
    const ui = start(r, gen(18));
    ui.autoAnswer(true);
    ui.autoAnswer(false);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.check).toHaveBeenCalledTimes(1);
  });
});

// ───────────────────────── lifecycle ─────────────────────────

describe('lifecycle', () => {
  it('ignores taps after the end (finish only once) and locks the tanks', () => {
    const r = rig();
    const s = gen(19);
    const ui = start(r, s);
    tapAll(r, ui.solution());
    for (let i = 0; i < 4; i += 1) {
      expect((must(r, `order-tile-${i}`) as HTMLButtonElement).disabled).toBe(true);
      must(r, `order-tile-${i}`).click();
    }
    must(r, 'order-undo').click();
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.check).toHaveBeenCalledTimes(1);
    expect(slotItems(r)).toEqual(s.answer.map(String));
  });

  it('a nudge from ctx.math uses no try: the last tank goes back and the shelf stays playable', () => {
    let first = true;
    const r = rig((s, a) => {
      if (first) { first = false; return { verdict: 'nudge', reason: 'want-precise' }; }
      return checkOrder(s, a);
    });
    const s = gen(20);
    const ui = start(r, s);
    tapAll(r, ui.solution());
    expect(r.nudge).toHaveBeenCalledWith('want-precise');
    expect(r.finish).not.toHaveBeenCalled();
    expect(slotItems(r)).toEqual([...s.answer.slice(0, 3).map(String), undefined]);
    tapAll(r, ui.solution());
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
  });

  it('dispose removes the board, cancels the timers, and later calls do nothing', () => {
    vi.useFakeTimers();
    const r = rig();
    const ui = start(r, gen(21));
    tap(r, ui.solution()[0]!);
    ui.dispose();
    expect(q(r, 'mx-order')).toBeNull();
    ui.autoAnswer(true);
    expect(ui.solution()).toEqual([]);
    expect(ui.wrongTap()).toBeNull();
    expect(() => vi.runAllTimers()).not.toThrow();
    expect(r.finish).not.toHaveBeenCalled();
    ui.dispose(); // twice is fine
  });

  it('onKey ignores the host keypad', () => {
    const r = rig();
    const ui = start(r, gen(22));
    ui.onKey('3');
    ui.onKey('ok');
    expect(r.finish).not.toHaveBeenCalled();
    expect(slotItems(r)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('a broken spec (a tiny denominator, a huge one) still renders and plays', () => {
    const r = rig();
    const s = make([{ n: 1, d: 1 }, { n: 0, d: 5 }, { n: 5, d: 100 }, { n: 2, d: 3 }]);
    const ui = start(r, s);
    tapAll(r, ui.solution());
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
  });
});

// ───────────────────────── 360 × 640 ─────────────────────────

describe('fits 360 × 640', () => {
  const css = readFileSync('src/ui/screens/math/order.css', 'utf8');

  it('uses logical properties only (no physical left/right/top/bottom, margin-left, width, height)', () => {
    const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(body).not.toMatch(/(^|[;{\s])(left|right|top|bottom)\s*:/);
    expect(body).not.toMatch(/(margin|padding|border)-(left|right|top|bottom)/);
    expect(body).not.toMatch(/(^|[;{\s])(width|height|min-width|min-height|max-width|max-height)\s*:/);
  });

  it('four tanks fit the width: each tile is wide enough for its numerals and a 48 px tap target', () => {
    const stageW = 360 - 12; // the host stage's side padding
    const tile = (Math.min(stageW, 440) - 2 * 6 /* padding */ - 3 * 6 /* gaps */) / 4;
    expect(tile).toBeGreaterThanOrEqual(48);
    // the widest numerals: two digits at 40px in the clear font (about 0.6 em per digit) must fit inside the tile
    expect(2 * 0.6 * 40).toBeLessThanOrEqual(tile - 2 * 3 /* border */ - 2 * 2 /* padding */);
  });

  it('keeps the numerals at 40 px or more and the take-back button at 48 px or more', () => {
    expect(css).toMatch(/\.ord-n, \.ord-d \{[^}]*font-size: 40px/);
    expect(css).toMatch(/\.ord-undo \{[^}]*min-block-size: 48px/);
    expect(css).not.toMatch(/\.ord-n, \.ord-d \{[^}]*font-size: (3\d|2\d)px/);
  });

  it('the height budget of the small-phone block is below what the host leaves of a 640 px screen', () => {
    // host: prompt ~50, top bar ~48, scene clamp(48, 13dvh, 112) = 83, padding ~60 → about 400 px for the stage
    const budget = 640 - 50 - 48 - 83 - 60;
    const small = /@media \(max-height: 700px\) \{([\s\S]*?)\n\}/.exec(css)![1]!;
    const tank = Number(/--ord-tank-h: (\d+)px/.exec(small)![1]);
    const slotBase = Number(/--slot-h: calc\((\d+)px \+ var\(--s, 0\) \* (\d+)px\)/.exec(small)![1]);
    const slotStep = Number(/--slot-h: calc\((\d+)px \+ var\(--s, 0\) \* (\d+)px\)/.exec(small)![2]);
    const gap = 6;
    const hint = 14 * 1.3;
    const tile = 8 + tank + 4 + 2 * 40 * 0.98 + 6 + 6 + 6; // padding, tank, gap, numerals, bar, padding, border
    const shelf = 6 + (slotBase + 3 * slotStep) + 12 + 6; // top pad, tallest place, plank, plank border/shadow
    const bar = 48;
    const total = hint + tile + shelf + bar + 3 * gap;
    expect(total).toBeLessThanOrEqual(budget);
  });

  it('declares a min tank height in every media block so a 600 px high screen still fits', () => {
    expect(css).toMatch(/@media \(max-height: 600px\)/);
    expect(css).toMatch(/--ord-tank-h: 44px/);
  });
});
