// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../../src/app/contracts';
import type { FactItemId, FactSpec, FactStep, MathFactItem } from '../../../../src/core/types';
import { checkFact, genFact } from '../../../../src/math/facts';
import {
  CART_CHAIN_MS, CART_SPEEDS, CART_JUMP_EVERY, cartRideStreak, cartSpeedForStreak, createCartGame, resetCartRide,
} from '../../../../src/ui/screens/math/cart';
import type { KeypadKey, MathGameEnv, MathGameUi, MathTap } from '../../../../src/ui/screens/math/game-api';
import { MATH_CART } from '../../../../src/i18n/math/cart';

// ───────────────────────── fixtures ─────────────────────────

const STEPS: FactStep[] = ['fact-choose', 'fact-type', 'fact-missing'];

function item(a: number, b: number): MathFactItem {
  if (a === 10 || b === 10) {
    const o = a === 10 ? b : a;
    return { kind: 'math-fact', id: `f-10x${o}` as FactItemId, a: 10, b: o, group: 'A' };
  }
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return { kind: 'math-fact', id: `f-${lo}x${hi}` as FactItemId, a: lo, b: hi, group: 'A' };
}

function spec(a: number, b: number, step: FactStep, seed = 1): FactSpec {
  const it = item(a, b);
  return genFact({ itemId: it.id, step, seed }, it);
}

/** A divide spec (the generator draws it at fact-missing, about half the time from the seed). */
function divideSpec(a: number, b: number, hidden?: 'a' | 'b'): FactSpec {
  for (let seed = 1; seed < 500; seed += 1) {
    const s = spec(a, b, 'fact-missing', seed);
    if (s.form === 'divide' && (hidden === undefined || s.hidden === hidden)) return s;
  }
  throw new Error(`no divide spec for ${a}x${b}`);
}

/** Every fact the game knows: 36 pairs 2..9 and the 8 ×10 anchors. */
function allPairs(): [number, number][] {
  const out: [number, number][] = [];
  for (let a = 2; a <= 9; a += 1) for (let b = a; b <= 9; b += 1) out.push([a, b]);
  for (let b = 2; b <= 9; b += 1) out.push([10, b]);
  return out;
}

interface Rig {
  stage: HTMLElement;
  ctx: AppCtx;
  env: MathGameEnv;
  now: { t: number };
  sfx: ReturnType<typeof vi.fn>;
  entry: ReturnType<typeof vi.fn>;
  finish: ReturnType<typeof vi.fn>;
  keypad: ReturnType<typeof vi.fn>;
  nudge: ReturnType<typeof vi.fn>;
  helpOpened: ReturnType<typeof vi.fn>;
}

function rig(step: FactStep = 'fact-choose', clockAt?: number): Rig {
  const stage = document.createElement('div');
  document.body.appendChild(stage);
  const now = { t: clockAt ?? 1000 };
  const sfx = vi.fn();
  const entry = vi.fn();
  const finish = vi.fn();
  const keypad = vi.fn();
  const nudge = vi.fn();
  const helpOpened = vi.fn();
  const ctx = {
    audio: { sfx },
    clock: { now: () => now.t, onTick: () => () => undefined, fake: true },
    math: { check: (s: FactSpec, a: unknown) => checkFact(s, a as never) },
  } as unknown as AppCtx;
  const env: MathGameEnv = { ctx, stage, step, keypad, entry, nudge, helpOpened, finish };
  return { stage, ctx, env, now, sfx, entry, finish, keypad, nudge, helpOpened };
}

function start(r: Rig, s: FactSpec): MathGameUi {
  return createCartGame(r.env, s);
}

function q<T extends Element = HTMLElement>(r: Rig, testid: string): T | null {
  return r.stage.querySelector<T>(`[data-testid="${testid}"]`);
}

/** One real tap: tiles are clicked, keypad keys go through the host route (onKey). */
function tap(r: Rig, ui: MathGameUi, t: MathTap): void {
  const m = /^mkey-(.+)$/.exec(t.testid);
  if (m) { ui.onKey(m[1] as KeypadKey); return; }
  const el = q<HTMLButtonElement>(r, t.testid);
  if (!el) throw new Error(`no element ${t.testid}`);
  el.click();
}

function keys(ui: MathGameUi, s: string): void {
  for (const ch of s) ui.onKey(ch as KeypadKey);
}

beforeEach(() => {
  document.body.innerHTML = '';
  resetCartRide();
});

// ───────────────────────── pure parts ─────────────────────────

describe('cart speed steps', () => {
  it('are 1.0 → 1.3 → 1.6 → 2.0 → 2.5', () => {
    expect([...CART_SPEEDS]).toEqual([1.0, 1.3, 1.6, 2.0, 2.5]);
  });

  it('follow the streak and stay on the top step', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 20].map(cartSpeedForStreak)).toEqual([1.0, 1.3, 1.6, 2.0, 2.5, 2.5, 2.5, 2.5]);
  });

  it('treat nonsense streaks as 0', () => {
    expect(cartSpeedForStreak(-3)).toBe(1.0);
    expect(cartSpeedForStreak(Number.NaN)).toBe(1.0);
  });

  it('the gap jump comes every 5 correct in a row', () => {
    expect(CART_JUMP_EVERY).toBe(5);
  });
});

// ───────────────────────── rendering ─────────────────────────

describe('render', () => {
  it('choose: 3 big answer blocks, testids fact-opt-<i>, in the spec order, keypad off', () => {
    const r = rig('fact-choose');
    const s = spec(7, 8, 'fact-choose');
    start(r, s);
    expect(r.keypad).toHaveBeenLastCalledWith(false);
    const opts = [0, 1, 2].map((i) => q(r, `fact-opt-${i}`));
    expect(opts.every(Boolean)).toBe(true);
    expect(opts.map((o) => Number(o!.textContent))).toEqual(s.options);
    expect(q(r, 'fact-opt-3')).toBeNull();
    for (const o of opts) expect(o!.tagName).toBe('BUTTON');
  });

  it('type and missing: keypad on, no answer blocks', () => {
    for (const step of ['fact-type', 'fact-missing'] as const) {
      const r = rig(step);
      start(r, spec(6, 7, step));
      expect(r.keypad).toHaveBeenLastCalledWith(true);
      expect(q(r, 'fact-opt-0')).toBeNull();
    }
  });

  it('shows both factors (display order of the spec) and a × sign, with an answer slot', () => {
    const r = rig('fact-type');
    const s = spec(6, 9, 'fact-type', 5);
    start(r, s);
    const eq = q(r, 'cart-eq')!;
    expect(eq.textContent).toContain(String(s.a));
    expect(eq.textContent).toContain(String(s.b));
    expect(eq.textContent).toContain('×');
    expect(q(r, 'cart-answer')).not.toBeNull();
    expect(eq.textContent).not.toContain(String(s.product));
  });

  it('missing: the product is shown and the slot sits where the hidden factor is', () => {
    for (let seed = 1; seed < 40; seed += 1) {
      const r = rig('fact-missing');
      const s = spec(6, 7, 'fact-missing', seed);
      if (s.form !== 'missing') continue; // the divide form has its own tests below
      start(r, s);
      const eq = q(r, 'cart-eq')!;
      expect(eq.textContent).toContain(String(s.product));
      const slot = q(r, 'cart-answer')!;
      const nums = [...eq.querySelectorAll('[data-part]')].map((e) => e.getAttribute('data-part'));
      // reading order of an LTR equation: first factor, ×, second factor, =, product
      expect(nums).toEqual(['a', 'times', 'b', 'eq', 'product']);
      const hiddenPart = s.hidden === 'a' ? 'a' : 'b';
      expect(slot.closest('[data-part]')!.getAttribute('data-part')).toBe(hiddenPart);
      // the known factor is displayed
      const known = s.hidden === 'a' ? s.b : s.a;
      expect(eq.querySelector(`[data-part="${s.hidden === 'a' ? 'b' : 'a'}"]`)!.textContent).toBe(String(known));
    }
  });

  it('missing: the spoken equation follows the visual order (the unknown is said where the slot is)', () => {
    const seen = new Set<string>();
    for (const [a, b] of allPairs()) {
      for (let seed = 1; seed < 12; seed += 1) {
        const r = rig('fact-missing');
        const s = spec(a, b, 'fact-missing', seed);
        if (s.form !== 'missing') continue;
        start(r, s);
        const label = q(r, 'cart-eq')!.getAttribute('aria-label')!;
        const hidden = s.hidden === 'a' ? 'a' : 'b';
        seen.add(hidden);
        const known = hidden === 'a' ? s.b : s.a;
        // tokens in reading order: first factor, כפול, second factor, שווה, product
        const words = label.split(' ');
        if (hidden === 'a') {
          expect(words).toEqual(['כמה', 'כפול', String(known), 'שווה', String(s.product)]);
        } else {
          expect(words).toEqual([String(known), 'כפול', 'כמה', 'שווה', String(s.product)]);
        }
        expect(label).toBe(MATH_CART.askMissing[hidden](known, s.product));
        r.stage.remove();
      }
    }
    // both sides really occur, so both labels are covered
    expect(seen).toEqual(new Set(['a', 'b']));
  });

  it('missing labels: exact Hebrew for both sides', () => {
    expect(MATH_CART.askMissing.a(6, 42)).toBe('כמה כפול 6 שווה 42');
    expect(MATH_CART.askMissing.b(6, 42)).toBe('6 כפול כמה שווה 42');
  });

  it('choose and type: the spoken equation is "a כפול b שווה כמה" in display order', () => {
    for (const step of ['fact-choose', 'fact-type'] as FactStep[]) {
      for (let seed = 1; seed < 10; seed += 1) {
        const r = rig(step);
        const s = spec(4, 8, step, seed);
        start(r, s);
        expect(q(r, 'cart-eq')!.getAttribute('aria-label')).toBe(`${s.a} כפול ${s.b} שווה כמה`);
        r.stage.remove();
      }
    }
  });

  it('math rows are laid out left to right inside the RTL UI', () => {
    for (const step of STEPS) {
      const r = rig(step);
      start(r, spec(4, 9, step));
      expect(q(r, 'cart-eq')!.getAttribute('dir')).toBe('ltr');
      expect(r.stage.querySelector('.cart-game')!.getAttribute('dir')).toBe('ltr');
    }
    const r = rig('fact-choose');
    start(r, spec(4, 9, 'fact-choose'));
    expect(r.stage.querySelector('.cart-opts')!.getAttribute('dir')).toBe('ltr');
  });

  it('never has a focusable input (the OS keyboard must not open)', () => {
    for (const step of STEPS) {
      const r = rig(step);
      start(r, spec(8, 8, step));
      expect(r.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
      for (const el of r.stage.querySelectorAll('button')) expect(el.getAttribute('tabindex')).toBe('-1');
      for (const el of r.stage.querySelectorAll('[tabindex]')) expect(Number(el.getAttribute('tabindex'))).toBeLessThan(0);
    }
  });

  it('has the cart and the streak counter with the contract testids', () => {
    const r = rig('fact-choose');
    start(r, spec(3, 4, 'fact-choose'));
    expect(q(r, 'cart')!.getAttribute('data-speed')).toBe('1.0');
    expect(q(r, 'streak')).not.toBeNull();
  });

  it('has no Latin letters in any visible text or label', () => {
    for (const step of STEPS) {
      const r = rig(step);
      start(r, spec(9, 9, step));
      expect(r.stage.textContent).not.toMatch(/[A-Za-z]/);
      for (const el of r.stage.querySelectorAll('*')) {
        for (const name of ['aria-label', 'title', 'alt', 'placeholder']) {
          expect(el.getAttribute(name) ?? '').not.toMatch(/[A-Za-z]/);
        }
      }
    }
  });
});

// ───────────────────────── divide (phase 2: product : shown = □) ─────────────────────────

/** The divide form as a choose exercise: the host's step says so (a divide spec itself always carries 3 options). */
function startDivide(s: FactSpec, mode: 'keypad' | 'choose', clockAt?: number): { r: Rig; ui: MathGameUi } {
  const r = rig(mode === 'choose' ? 'fact-choose' : 'fact-missing', clockAt);
  return { r, ui: start(r, s) };
}

describe('divide: render', () => {
  it('the generator really draws divide specs with 3 options, answer included', () => {
    const s = divideSpec(6, 7);
    expect(s.form).toBe('divide');
    expect(s.options).toHaveLength(3);
    expect(s.options).toContain(s.answer);
  });

  it('shows product : shown = slot, in this reading order, for every fact and both hidden sides', () => {
    const seen = new Set<string>();
    for (const [a, b] of allPairs()) {
      for (const hidden of ['a', 'b'] as const) {
        const s = divideSpec(a, b, hidden);
        const { r } = startDivide(s, 'keypad');
        const eq = q(r, 'cart-eq')!;
        const parts = [...eq.querySelectorAll('[data-part]')];
        expect(parts.map((e) => e.getAttribute('data-part'))).toEqual(['product', 'colon', 'shown', 'eq', 'answer']);
        const shown = hidden === 'a' ? s.b : s.a;
        expect(parts[0]!.textContent).toBe(String(s.product));
        expect(parts[1]!.textContent).toBe(':');
        expect(parts[2]!.textContent).toBe(String(shown));
        expect(parts[3]!.textContent).toBe('=');
        expect(q(r, 'cart-answer')!.closest('[data-part]')!.getAttribute('data-part')).toBe('answer');
        // the answer is NOT on screen, and no multiplication sign either
        expect(eq.textContent).not.toContain('×');
        expect(q(r, 'cart-answer')!.textContent).toBe('');
        seen.add(hidden);
        r.stage.remove();
      }
    }
    expect(seen).toEqual(new Set(['a', 'b']));
  });

  it('the answer is the factor that is not shown (product : shown)', () => {
    for (const [a, b] of allPairs()) {
      const s = divideSpec(a, b);
      const shown = s.hidden === 'a' ? s.b : s.a;
      expect(s.product / shown).toBe(s.answer);
    }
  });

  it('keypad mode: keypad on, no blocks; the hint is the divide hint', () => {
    const { r } = startDivide(divideSpec(6, 7), 'keypad');
    expect(r.keypad).toHaveBeenLastCalledWith(true);
    expect(q(r, 'fact-opt-0')).toBeNull();
    expect(r.stage.querySelector('.cart-game')!.getAttribute('data-mode')).toBe('keypad');
    expect(r.stage.querySelector('.cart-hint')!.textContent).toBe(MATH_CART.hint.divide);
  });

  it('choose mode (a choose step): 3 blocks in the spec order, keypad off, slot shows a question mark', () => {
    const s = divideSpec(7, 8);
    const { r } = startDivide(s, 'choose');
    expect(r.keypad).toHaveBeenLastCalledWith(false);
    expect([0, 1, 2].map((i) => Number(q(r, `fact-opt-${i}`)!.textContent))).toEqual(s.options);
    expect(q(r, 'fact-opt-3')).toBeNull();
    expect(q(r, 'cart-answer')!.textContent).toBe('?');
    expect(r.stage.querySelector('.cart-game')!.getAttribute('data-mode')).toBe('choose');
    // the equation stays a divide equation
    expect(q(r, 'cart-eq')!.textContent).toContain(':');
  });

  it('choose mode also for the golden-apple recovery variant and a spec step of fact-choose', () => {
    const rec: FactSpec = { ...divideSpec(7, 8), variant: 'recovery' };
    const r1 = rig('fact-missing');
    start(r1, rec);
    expect(q(r1, 'fact-opt-0')).not.toBeNull();
    const byStep: FactSpec = { ...divideSpec(7, 8), step: 'fact-choose' };
    const r2 = rig('fact-missing');
    start(r2, byStep);
    expect(q(r2, 'fact-opt-0')).not.toBeNull();
  });

  it('math rows are LTR and isolated, and the colon never leaves its place', () => {
    const { r } = startDivide(divideSpec(6, 9), 'keypad');
    const eq = q(r, 'cart-eq')!;
    expect(eq.getAttribute('dir')).toBe('ltr');
    expect(readFileSync('src/ui/screens/math/cart.css', 'utf8')).toMatch(/\.cart-eq\s*\{[^}]*unicode-bidi\s*:\s*isolate/);
    // every sign and number is its own part, never one string with spaces ("42 : 6")
    for (const p of eq.querySelectorAll('[data-part]')) expect(p.textContent).not.toMatch(/\s/);
  });

  it('never a focusable input; no Latin letters in text or labels (both modes)', () => {
    for (const mode of ['keypad', 'choose'] as const) {
      const { r } = startDivide(divideSpec(8, 9), mode);
      expect(r.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
      for (const el of r.stage.querySelectorAll('button')) expect(el.getAttribute('tabindex')).toBe('-1');
      expect(r.stage.textContent).not.toMatch(/[A-Za-z]/);
      for (const el of r.stage.querySelectorAll('*')) {
        for (const name of ['aria-label', 'title', 'alt', 'placeholder']) expect(el.getAttribute(name) ?? '').not.toMatch(/[A-Za-z]/);
      }
    }
  });
});

describe('divide: screen-reader labels', () => {
  it('the exact Hebrew sentence', () => {
    expect(MATH_CART.askDivide(42, 6)).toBe('42 חלקי 6 שווה כמה');
  });

  it('the spoken equation follows the visual order: product, חלקי, shown, שווה, כמה', () => {
    for (const [a, b] of allPairs()) {
      for (const hidden of ['a', 'b'] as const) {
        const s = divideSpec(a, b, hidden);
        const { r } = startDivide(s, 'keypad');
        const shown = hidden === 'a' ? s.b : s.a;
        const label = q(r, 'cart-eq')!.getAttribute('aria-label')!;
        expect(label.split(' ')).toEqual([String(s.product), 'חלקי', String(shown), 'שווה', 'כמה']);
        expect(q(r, 'cart-eq')!.getAttribute('role')).toBe('img');
        r.stage.remove();
      }
    }
  });

  it('the answer slot and the blocks have labels; the blocks say their number', () => {
    const s = divideSpec(6, 8);
    const { r } = startDivide(s, 'choose');
    expect(q(r, 'cart-answer')!.getAttribute('aria-label')).toBe(MATH_CART.answerSlot);
    expect(q(r, 'cart-answer')!.getAttribute('role')).toBe('textbox');
    expect(q(r, 'cart-answer')!.getAttribute('aria-readonly')).toBe('true');
    s.options!.forEach((v, i) => {
      expect(q(r, `fact-opt-${i}`)!.getAttribute('aria-label')).toBe(MATH_CART.option(v));
    });
  });

  it('the same label in both modes, the decorative parts are hidden from readers', () => {
    const s = divideSpec(9, 7);
    const a = startDivide(s, 'keypad').r;
    const b = startDivide(s, 'choose').r;
    expect(q(a, 'cart-eq')!.getAttribute('aria-label')).toBe(q(b, 'cart-eq')!.getAttribute('aria-label'));
    for (const el of a.stage.querySelectorAll('.cart-rails, .cart-wind, .cart-sparks')) expect(el.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('divide: keypad mode', () => {
  it('typing the answer and ✔ finishes correct once, with entry(true)', () => {
    for (const [a, b] of allPairs()) {
      const s = divideSpec(a, b);
      const { r, ui } = startDivide(s, 'keypad');
      keys(ui, String(s.answer));
      expect(q(r, 'cart-answer')!.textContent).toBe(String(s.answer));
      expect(r.finish).not.toHaveBeenCalled();
      ui.onKey('ok');
      expect(r.finish).toHaveBeenCalledTimes(1);
      expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true, revealed: false });
      expect(r.entry).toHaveBeenCalledWith(true);
      r.stage.remove();
    }
  });

  it('a wrong value is a miss at once with the expected answer revealed in the slot', () => {
    const s = divideSpec(7, 8);
    const { r, ui } = startDivide(s, 'keypad');
    keys(ui, String(s.answer + 1));
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, revealed: false, expected: String(s.answer) });
    expect(r.entry).toHaveBeenCalledWith(false);
    expect(q(r, 'cart-answer')!.textContent).toBe(String(s.answer));
    expect(q(r, 'cart-answer')!.classList.contains('is-reveal')).toBe(true);
  });

  it('typing the divisor that is on screen (the classic slip) is a miss', () => {
    const s = divideSpec(6, 7, 'a');
    const { r, ui } = startDivide(s, 'keypad');
    keys(ui, String(s.b));
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false });
  });

  it('⌫, empty ✔, leading zero, three-digit limit and input after the end', () => {
    const s = divideSpec(6, 7);
    const { r, ui } = startDivide(s, 'keypad');
    ui.onKey('ok');
    expect(r.finish).not.toHaveBeenCalled();
    keys(ui, '9');
    ui.onKey('back');
    expect(q(r, 'cart-answer')!.textContent).toBe('');
    keys(ui, '1234');
    expect(q(r, 'cart-answer')!.textContent).toBe('123');
    ui.onKey('back'); ui.onKey('back'); ui.onKey('back');
    keys(ui, `0${s.answer}`);
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
    keys(ui, '5');
    expect(q(r, 'cart-answer')!.textContent).toBe(`0${s.answer}`); // typing after the end changes nothing
  });

  it('real-tap solution: solution() taps finish correct, for every fact and both hidden sides', () => {
    for (const [a, b] of allPairs()) {
      for (const hidden of ['a', 'b'] as const) {
        const s = divideSpec(a, b, hidden);
        const { r, ui } = startDivide(s, 'keypad');
        keys(ui, '7'); // junk typed first: the solution clears it
        const taps = ui.solution();
        expect(taps.every((t) => /^mkey-/.test(t.testid))).toBe(true);
        expect(taps[taps.length - 1]).toEqual({ testid: 'mkey-ok' });
        for (const t of taps) tap(r, ui, t);
        expect(r.finish, `${a}x${b} ${hidden}`).toHaveBeenCalledTimes(1);
        expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
        r.stage.remove();
      }
    }
  });

  it('real-tap wrong: wrongTap() is a wrong digit, then ✔ commits it as a miss', () => {
    for (const [a, b] of allPairs()) {
      const s = divideSpec(a, b);
      const { r, ui } = startDivide(s, 'keypad');
      let guard = 0;
      while (r.finish.mock.calls.length === 0 && guard < 6) {
        const w = ui.wrongTap();
        expect(w).not.toBeNull();
        tap(r, ui, w!);
        guard += 1;
      }
      expect(r.finish).toHaveBeenCalledTimes(1);
      expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false });
      expect(ui.wrongTap()).toBeNull();
      expect(ui.solution()).toEqual([]);
      r.stage.remove();
    }
  });

  it('autoAnswer(true / false) reaches the right and the wrong finish', () => {
    const s = divideSpec(8, 6);
    const good = startDivide(s, 'keypad');
    good.ui.autoAnswer(true);
    expect(good.r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
    const bad = startDivide(s, 'keypad');
    bad.ui.autoAnswer(false);
    expect(bad.r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, expected: String(s.answer) });
  });

  it('uses ctx.math.check for the verdict (a checker that says wrong wins over a matching digit)', () => {
    const s = divideSpec(6, 7);
    const { r, ui } = startDivide(s, 'keypad');
    (r.ctx.math as { check: unknown }).check = () => ({ verdict: 'wrong', expected: String(s.answer), misconception: 'other' });
    keys(ui, String(s.answer));
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, misconception: 'other' });
  });
});

describe('divide: choose mode', () => {
  it('a right block finishes correct once and fills the slot', () => {
    for (const [a, b] of allPairs()) {
      const s = divideSpec(a, b);
      const { r, ui } = startDivide(s, 'choose');
      q<HTMLButtonElement>(r, `fact-opt-${s.options!.indexOf(s.answer)}`)!.click();
      expect(r.finish).toHaveBeenCalledTimes(1);
      expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
      expect(q(r, 'cart-answer')!.textContent).toBe(String(s.answer));
      ui.onKey('ok'); // keypad keys do nothing in the tile form
      expect(r.finish).toHaveBeenCalledTimes(1);
      r.stage.remove();
    }
  });

  it('every wrong block is a miss at once: it is marked and the right block is shown', () => {
    for (let seed = 1; seed < 6; seed += 1) {
      const s = divideSpec(6 + (seed % 3), 7);
      s.options!.forEach((v, i) => {
        if (v === s.answer) return;
        const { r } = startDivide(s, 'choose');
        const el = q<HTMLButtonElement>(r, `fact-opt-${i}`)!;
        el.click();
        expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, expected: String(s.answer) });
        expect(el.classList.contains('is-wrong')).toBe(true);
        expect(q(r, `fact-opt-${s.options!.indexOf(s.answer)}`)!.classList.contains('is-answer')).toBe(true);
        // further taps are ignored
        q<HTMLButtonElement>(r, `fact-opt-${s.options!.indexOf(s.answer)}`)!.click();
        expect(r.finish).toHaveBeenCalledTimes(1);
        r.stage.remove();
      });
    }
  });

  it('real-tap solution and wrongTap are block taps', () => {
    for (const [a, b] of allPairs()) {
      const s = divideSpec(a, b);
      const ok = startDivide(s, 'choose');
      expect(ok.ui.solution()).toEqual([{ testid: `fact-opt-${s.options!.indexOf(s.answer)}` }]);
      for (const t of ok.ui.solution()) tap(ok.r, ok.ui, t);
      expect(ok.r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });

      const bad = startDivide(s, 'choose');
      const w = bad.ui.wrongTap()!;
      expect(Number(q(bad.r, w.testid)!.textContent)).not.toBe(s.answer);
      tap(bad.r, bad.ui, w);
      expect(bad.r.finish.mock.calls[0]![0]).toMatchObject({ correct: false });
    }
  });

  it('autoAnswer picks the right / a wrong block', () => {
    const s = divideSpec(9, 8);
    const g = startDivide(s, 'choose');
    g.ui.autoAnswer(true);
    expect(g.r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
    const b = startDivide(s, 'choose');
    b.ui.autoAnswer(false);
    expect(b.r.finish.mock.calls[0]![0]).toMatchObject({ correct: false });
  });
});

describe('divide: the cart ride', () => {
  it('a right divide answer speeds the cart up and lays rails like every other form', () => {
    const first = startDivide(divideSpec(6, 7), 'keypad');
    first.ui.autoAnswer(true);
    expect(q(first.r, 'cart')!.getAttribute('data-speed')).toBe('1.3');
    expect(q(first.r, 'cart-rails')!.getAttribute('data-rails')).toBe('3');
    expect(first.r.sfx).toHaveBeenCalledWith('cart-whistle');
    first.ui.dispose();
    // the next game, a multiplication fact, continues the ride
    const r2 = rig('fact-choose', 2000);
    const ui2 = start(r2, spec(3, 4, 'fact-choose'));
    expect(q(r2, 'cart')!.getAttribute('data-speed')).toBe('1.3');
    ui2.autoAnswer(true);
    expect(q(r2, 'cart')!.getAttribute('data-speed')).toBe('1.6');
  });

  it('a wrong divide answer brakes the cart', () => {
    const s = divideSpec(6, 7);
    const a = startDivide(s, 'keypad');
    a.ui.autoAnswer(true);
    a.ui.dispose();
    const b = rig('fact-missing', 1500);
    const ui = start(b, divideSpec(7, 8));
    ui.autoAnswer(false);
    expect(b.sfx).toHaveBeenCalledWith('cart-brake');
    expect(q(b, 'cart')!.getAttribute('data-speed')).toBe('1.0');
    expect(cartRideStreak(1600)).toBe(0);
  });

  it('dispose() removes the game and leaves no timers', () => {
    vi.useFakeTimers();
    try {
      const { r, ui } = startDivide(divideSpec(6, 7), 'keypad');
      ui.autoAnswer(true);
      ui.dispose();
      expect(r.stage.querySelector('.cart-game')).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

// ───────────────────────── choose ─────────────────────────

describe('choose', () => {
  it('a right block finishes correct, once, with entry(true)', () => {
    const r = rig('fact-choose');
    const s = spec(7, 8, 'fact-choose');
    start(r, s);
    const i = s.options!.indexOf(s.answer);
    q(r, `fact-opt-${i}`)!.click();
    expect(r.entry).toHaveBeenCalledTimes(1);
    expect(r.entry).toHaveBeenCalledWith(true);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true, revealed: false });
  });

  it('a wrong block is a miss at once (one try) with entry(false) and the expected answer', () => {
    const r = rig('fact-choose');
    const s = spec(7, 8, 'fact-choose');
    start(r, s);
    const wrong = s.options!.findIndex((o) => o !== s.answer);
    q(r, `fact-opt-${wrong}`)!.click();
    expect(r.entry).toHaveBeenCalledWith(false);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, revealed: false, expected: '56' });
  });

  it('marks the tapped block and shows which block was right', () => {
    const r = rig('fact-choose');
    const s = spec(6, 7, 'fact-choose');
    start(r, s);
    const right = s.options!.indexOf(s.answer);
    const wrong = s.options!.findIndex((o) => o !== s.answer);
    q(r, `fact-opt-${wrong}`)!.click();
    expect(q(r, `fact-opt-${wrong}`)!.classList.contains('is-wrong')).toBe(true);
    expect(q(r, `fact-opt-${right}`)!.classList.contains('is-answer')).toBe(true);
  });

  it('further taps after the exercise ended are ignored', () => {
    const r = rig('fact-choose');
    const s = spec(7, 8, 'fact-choose');
    start(r, s);
    const wrong = s.options!.findIndex((o) => o !== s.answer);
    const right = s.options!.indexOf(s.answer);
    q(r, `fact-opt-${wrong}`)!.click();
    q(r, `fact-opt-${right}`)!.click();
    q(r, `fact-opt-${wrong}`)!.click();
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.entry).toHaveBeenCalledTimes(1);
  });

  it('keypad keys are ignored in the tile form', () => {
    const r = rig('fact-choose');
    const ui = start(r, spec(7, 8, 'fact-choose'));
    keys(ui, '56');
    ui.onKey('ok');
    expect(r.finish).not.toHaveBeenCalled();
    expect(r.entry).not.toHaveBeenCalled();
  });
});

// ───────────────────────── type and missing ─────────────────────────

describe.each(['fact-type', 'fact-missing'] as const)('%s keypad entry', (step) => {
  const answerOf = (s: FactSpec) => String(s.answer);

  it('typing the answer and ✔ finishes correct', () => {
    const r = rig(step);
    const s = spec(7, 8, step, 3);
    const ui = start(r, s);
    keys(ui, answerOf(s));
    expect(q(r, 'cart-answer')!.textContent).toBe(answerOf(s));
    expect(r.finish).not.toHaveBeenCalled();
    ui.onKey('ok');
    expect(r.entry).toHaveBeenCalledWith(true);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true, revealed: false });
  });

  it('a wrong value is a miss with the expected answer', () => {
    const r = rig(step);
    const s = spec(7, 8, step, 3);
    const ui = start(r, s);
    keys(ui, String(s.answer + 1));
    ui.onKey('ok');
    expect(r.entry).toHaveBeenCalledWith(false);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, revealed: false, expected: answerOf(s) });
  });

  it('⌫ removes the last digit', () => {
    const r = rig(step);
    const s = spec(7, 8, step, 3);
    const ui = start(r, s);
    keys(ui, '9');
    keys(ui, '1');
    ui.onKey('back');
    expect(q(r, 'cart-answer')!.textContent).toBe('9');
    ui.onKey('back');
    ui.onKey('back');
    expect(q(r, 'cart-answer')!.textContent).toBe('');
  });

  it('✔ with nothing typed does nothing (no try is used)', () => {
    const r = rig(step);
    const ui = start(r, spec(7, 8, step, 3));
    ui.onKey('ok');
    expect(r.finish).not.toHaveBeenCalled();
    expect(r.entry).not.toHaveBeenCalled();
  });

  it('accepts a leading zero (056 is 56)', () => {
    const r = rig(step);
    const s = spec(7, 8, step, 3);
    const ui = start(r, s);
    keys(ui, `0${answerOf(s)}`);
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });

  it('holds at most 3 digits', () => {
    const r = rig(step);
    const ui = start(r, spec(7, 8, step, 3));
    keys(ui, '12345');
    expect(q(r, 'cart-answer')!.textContent).toBe('123');
  });

  it('ignores typing after the end', () => {
    const r = rig(step);
    const s = spec(7, 8, step, 3);
    const ui = start(r, s);
    keys(ui, String(s.answer + 1));
    ui.onKey('ok');
    keys(ui, answerOf(s));
    ui.onKey('ok');
    expect(r.finish).toHaveBeenCalledTimes(1);
  });

  it('reveals the right answer in the slot after a miss', () => {
    const r = rig(step);
    const s = spec(7, 8, step, 3);
    const ui = start(r, s);
    keys(ui, String(s.answer + 1));
    ui.onKey('ok');
    expect(q(r, 'cart-answer')!.textContent).toBe(answerOf(s));
    expect(q(r, 'cart-answer')!.classList.contains('is-reveal')).toBe(true);
  });

  it('uses the registry checker (ctx.math.check), not its own idea of the answer', () => {
    const r = rig(step);
    const s = spec(7, 8, step, 3);
    const check = vi.fn(() => ({ verdict: 'wrong', expected: '1' }) as const);
    (r.ctx.math as unknown as { check: unknown }).check = check;
    const ui = start(r, s);
    keys(ui, answerOf(s));
    ui.onKey('ok');
    expect(check).toHaveBeenCalledWith(s, { game: 'fact', value: s.answer });
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false });
  });
});

// ───────────────────────── streak, speed, rails, jump ─────────────────────────

describe('streak and cart speed', () => {
  function playRight(r: Rig, step: FactStep = 'fact-choose', seed = 1): { ui: MathGameUi; s: FactSpec } {
    const s = spec(6, 7, step, seed);
    const ui = start(r, s);
    ui.autoAnswer(true);
    return { ui, s };
  }

  it('each right answer speeds the cart up: 1.0 → 1.3 → 1.6 → 2.0 → 2.5 and stays there', () => {
    const speeds: string[] = [];
    for (let i = 0; i < 7; i += 1) {
      const r = rig('fact-choose', 1000 + i * 1500);
      const ui = start(r, spec(6, 7, 'fact-choose', i));
      speeds.push(q(r, 'cart')!.getAttribute('data-speed')!);
      ui.autoAnswer(true);
    }
    expect(speeds).toEqual(['1.0', '1.3', '1.6', '2.0', '2.5', '2.5', '2.5']);
  });

  it('the speed attribute changes synchronously on the answer (juice within one frame)', () => {
    const r = rig('fact-choose');
    const { s } = playRight(r);
    void s;
    expect(q(r, 'cart')!.getAttribute('data-speed')).toBe('1.3');
    expect(q(r, 'cart')!.classList.contains('cart-boost')).toBe(true);
  });

  it('a miss brakes the cart to 1.0 and the next game starts at 1.0', () => {
    for (let i = 0; i < 4; i += 1) {
      const r = rig('fact-choose');
      start(r, spec(6, 7, 'fact-choose', i)).autoAnswer(true);
      r.now.t += 1000;
    }
    const r = rig('fact-choose');
    const ui = start(r, spec(6, 7, 'fact-choose', 9));
    expect(q(r, 'cart')!.getAttribute('data-speed')).toBe('2.5');
    ui.autoAnswer(false);
    expect(q(r, 'cart')!.getAttribute('data-speed')).toBe('1.0');
    expect(q(r, 'cart')!.classList.contains('cart-brake')).toBe(true);
    expect(r.sfx).toHaveBeenCalledWith('cart-brake');
    r.now.t += 1000;
    const r2 = rig('fact-choose', r.now.t);
    start(r2, spec(6, 7, 'fact-choose', 10));
    expect(q(r2, 'cart')!.getAttribute('data-speed')).toBe('1.0');
    expect(cartRideStreak(r.now.t)).toBe(0);
  });

  it('the cart never derails: no failure class, it stays on the track after a miss', () => {
    const r = rig('fact-choose');
    start(r, spec(6, 7, 'fact-choose')).autoAnswer(false);
    const cart = q(r, 'cart')!;
    expect(cart.className).not.toMatch(/derail|fall|crash/);
    expect(r.stage.contains(cart)).toBe(true);
  });

  it('the streak counter shows ×N from the second right answer', () => {
    const r1 = rig('fact-choose');
    start(r1, spec(6, 7, 'fact-choose', 1)).autoAnswer(true);
    expect(q(r1, 'streak')!.getAttribute('data-streak')).toBe('1');
    expect(q(r1, 'streak')!.hasAttribute('hidden')).toBe(true);
    r1.now.t += 800;
    const r2 = rig('fact-choose', r1.now.t);
    start(r2, spec(6, 7, 'fact-choose', 2)).autoAnswer(true);
    expect(q(r2, 'streak')!.getAttribute('data-streak')).toBe('2');
    expect(q(r2, 'streak')!.hasAttribute('hidden')).toBe(false);
    expect(q(r2, 'streak')!.textContent).toBe(MATH_CART.streakBadge(2));
    expect(q(r2, 'streak')!.textContent).toContain('2');
  });

  it('a new game continues the streak shown on the counter', () => {
    let t = 1000;
    let last: Rig | null = null;
    for (let i = 0; i < 3; i += 1) {
      last = rig('fact-choose', t);
      start(last, spec(6, 7, 'fact-choose', i)).autoAnswer(true);
      t += 1000;
    }
    const r = rig('fact-choose', t);
    start(r, spec(6, 7, 'fact-choose', 7));
    expect(q(r, 'streak')!.getAttribute('data-streak')).toBe('3');
  });

  it('wind lines and wheel sparks switch on from the third speed step (1.6×)', () => {
    const fx: boolean[] = [];
    for (let i = 0; i < 5; i += 1) {
      const r = rig('fact-choose', 1000 + i * 800);
      const ui = start(r, spec(6, 7, 'fact-choose', i));
      const cart = q(r, 'cart')!;
      fx.push(cart.classList.contains('has-wind') && cart.classList.contains('has-sparks'));
      ui.autoAnswer(true);
    }
    expect(fx).toEqual([false, false, true, true, true]);
  });

  it('lays 3 rail pieces per right answer; a miss lays none', () => {
    const r = rig('fact-choose');
    const ui = start(r, spec(6, 7, 'fact-choose', 1));
    expect(q(r, 'cart-rails')!.getAttribute('data-rails')).toBe('0');
    ui.autoAnswer(true);
    expect(q(r, 'cart-rails')!.getAttribute('data-rails')).toBe('3');
    expect(q(r, 'cart-rails')!.querySelectorAll('.cart-rail').length).toBe(3);

    resetCartRide();
    const r2 = rig('fact-choose');
    start(r2, spec(6, 7, 'fact-choose', 2)).autoAnswer(false);
    expect(q(r2, 'cart-rails')!.getAttribute('data-rails')).toBe('0');
    expect(q(r2, 'cart-rails')!.querySelectorAll('.cart-rail').length).toBe(0);
  });

  it('a continuing ride keeps its rails (3 per earlier right answer)', () => {
    let t = 1000;
    for (let i = 0; i < 2; i += 1) {
      const r = rig('fact-choose', t);
      start(r, spec(6, 7, 'fact-choose', i)).autoAnswer(true);
      t += 800;
    }
    const r = rig('fact-choose', t);
    start(r, spec(6, 7, 'fact-choose', 5));
    expect(q(r, 'cart-rails')!.getAttribute('data-rails')).toBe('6');
  });

  it('caps the rail pieces on screen', () => {
    let t = 1000;
    let r!: Rig;
    for (let i = 0; i < 12; i += 1) {
      r = rig('fact-choose', t);
      start(r, spec(6, 7, 'fact-choose', i)).autoAnswer(true);
      t += 500;
    }
    expect(q(r, 'cart-rails')!.querySelectorAll('.cart-rail').length).toBeLessThanOrEqual(24);
    expect(Number(q(r, 'cart-rails')!.getAttribute('data-rails'))).toBe(36);
  });

  it('jumps the gap on the 5th right answer in a row (and the 10th)', () => {
    let t = 1000;
    const jumped: boolean[] = [];
    for (let i = 0; i < 10; i += 1) {
      const r = rig('fact-choose', t);
      start(r, spec(6, 7, 'fact-choose', i)).autoAnswer(true);
      jumped.push(q(r, 'cart')!.classList.contains('cart-jump'));
      t += 800;
    }
    expect(jumped).toEqual([false, false, false, false, true, false, false, false, false, true]);
  });

  it('a pause longer than the chain window starts a fresh ride (a mining-round hop)', () => {
    const r = rig('fact-choose', 1000);
    start(r, spec(6, 7, 'fact-choose', 1)).autoAnswer(true);
    const r2 = rig('fact-choose', 1000 + CART_CHAIN_MS + 1);
    start(r2, spec(6, 7, 'fact-choose', 2));
    expect(q(r2, 'cart')!.getAttribute('data-speed')).toBe('1.0');
    expect(q(r2, 'streak')!.getAttribute('data-streak')).toBe('0');
  });

  it('a clock that moved backwards does not keep an old streak', () => {
    const r = rig('fact-choose', 50_000);
    start(r, spec(6, 7, 'fact-choose', 1)).autoAnswer(true);
    const r2 = rig('fact-choose', 100);
    start(r2, spec(6, 7, 'fact-choose', 2));
    expect(q(r2, 'cart')!.getAttribute('data-speed')).toBe('1.0');
  });

  it('resetCartRide() ends the ride', () => {
    const r = rig('fact-choose', 1000);
    start(r, spec(6, 7, 'fact-choose', 1)).autoAnswer(true);
    expect(cartRideStreak(1500)).toBe(1);
    resetCartRide();
    expect(cartRideStreak(1500)).toBe(0);
  });

  it('works for the typed forms too (the same streak)', () => {
    const r = rig('fact-type', 1000);
    const s = spec(6, 7, 'fact-type', 1);
    const ui = start(r, s);
    keys(ui, '42');
    ui.onKey('ok');
    expect(q(r, 'cart')!.getAttribute('data-speed')).toBe('1.3');
  });

  it('plays the whistle on a right answer and the brake on a miss', () => {
    const r = rig('fact-choose');
    start(r, spec(6, 7, 'fact-choose', 1)).autoAnswer(true);
    expect(r.sfx).toHaveBeenCalledWith('cart-whistle');
    expect(r.sfx).not.toHaveBeenCalledWith('cart-brake');
  });

  it('the hop is faster for a quick answer than for a slow one', () => {
    const quick = rig('fact-choose', 1000);
    const u1 = start(quick, spec(6, 7, 'fact-choose', 1));
    quick.now.t += 1200;
    u1.autoAnswer(true);
    resetCartRide();
    const slow = rig('fact-choose', 1000);
    const u2 = start(slow, spec(6, 7, 'fact-choose', 1));
    slow.now.t += 9000;
    u2.autoAnswer(true);
    const ms = (r: Rig) => Number(q(r, 'cart')!.style.getPropertyValue('--hop-ms').replace('ms', ''));
    expect(ms(quick)).toBeGreaterThan(0);
    expect(ms(quick)).toBeLessThan(ms(slow));
  });
});

// ───────────────────────── test bridge ─────────────────────────

describe('solution() and wrongTap()', () => {
  it('choose: solution is the one tap on the right block, wrongTap a wrong block', () => {
    const r = rig('fact-choose');
    const s = spec(7, 8, 'fact-choose');
    const ui = start(r, s);
    const sol = ui.solution();
    expect(sol).toEqual([{ testid: `fact-opt-${s.options!.indexOf(s.answer)}` }]);
    const w = ui.wrongTap()!;
    expect(w.testid).toMatch(/^fact-opt-[012]$/);
    expect(w.testid).not.toBe(sol[0]!.testid);
  });

  it('type: solution is the digits then ✔ (clearing what is typed first)', () => {
    const r = rig('fact-type');
    const s = spec(7, 8, 'fact-type');
    const ui = start(r, s);
    expect(ui.solution().map((t) => t.testid)).toEqual(['mkey-5', 'mkey-6', 'mkey-ok']);
    keys(ui, '71');
    expect(ui.solution().map((t) => t.testid)).toEqual(['mkey-back', 'mkey-back', 'mkey-5', 'mkey-6', 'mkey-ok']);
  });

  it('every fact, every form, several seeds: the solution taps finish correct', () => {
    for (const [a, b] of allPairs()) {
      for (const step of STEPS) {
        for (const seed of [1, 2, 3, 4]) {
          const r = rig(step);
          resetCartRide();
          const s = spec(a, b, step, seed);
          const ui = start(r, s);
          for (const t of ui.solution()) tap(r, ui, t);
          expect(r.finish, `${a}x${b} ${step} seed ${seed}`).toHaveBeenCalledTimes(1);
          expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
        }
      }
    }
  });

  it('every fact, every form: tapping wrongTap() until it ends is a miss', () => {
    for (const [a, b] of allPairs()) {
      for (const step of STEPS) {
        for (const seed of [1, 2]) {
          const r = rig(step);
          resetCartRide();
          const s = spec(a, b, step, seed);
          const ui = start(r, s);
          let guard = 0;
          while (r.finish.mock.calls.length === 0 && guard < 6) {
            const w = ui.wrongTap();
            expect(w, `${a}x${b} ${step}`).not.toBeNull();
            tap(r, ui, w!);
            guard += 1;
          }
          expect(r.finish, `${a}x${b} ${step} seed ${seed}`).toHaveBeenCalledTimes(1);
          expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false });
        }
      }
    }
  });

  it('typed wrongTap is a wrong digit first, then ✔ commits it', () => {
    const r = rig('fact-type');
    const s = spec(7, 8, 'fact-type');
    const ui = start(r, s);
    const first = ui.wrongTap()!;
    expect(first.testid).toMatch(/^mkey-\d$/);
    expect(first.testid).not.toBe('mkey-5');
    tap(r, ui, first);
    expect(ui.wrongTap()).toEqual({ testid: 'mkey-ok' });
  });

  it('wrongTap is null once the exercise has ended', () => {
    const r = rig('fact-choose');
    const ui = start(r, spec(7, 8, 'fact-choose'));
    ui.autoAnswer(true);
    expect(ui.wrongTap()).toBeNull();
    expect(ui.solution()).toEqual([]);
  });
});

describe('autoAnswer()', () => {
  it.each(STEPS)('%s: goes through the same handlers (entry is called) and finishes', (step) => {
    for (const correct of [true, false]) {
      const r = rig(step);
      resetCartRide();
      const ui = start(r, spec(8, 9, step, 2));
      ui.autoAnswer(correct);
      expect(r.entry).toHaveBeenCalledTimes(1);
      expect(r.entry).toHaveBeenCalledWith(correct);
      expect(r.finish).toHaveBeenCalledTimes(1);
      expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct });
    }
  });

  it('clears half-typed digits first', () => {
    const r = rig('fact-type');
    const ui = start(r, spec(8, 9, 'fact-type', 2));
    keys(ui, '99');
    ui.autoAnswer(true);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });

  it('is a no-op after the exercise ended', () => {
    const r = rig('fact-choose');
    const ui = start(r, spec(8, 9, 'fact-choose', 2));
    ui.autoAnswer(true);
    ui.autoAnswer(false);
    expect(r.finish).toHaveBeenCalledTimes(1);
  });
});

// ───────────────────────── lifecycle ─────────────────────────

describe('dispose()', () => {
  it('removes the game from the stage and ignores later input', () => {
    const r = rig('fact-type');
    const ui = start(r, spec(8, 9, 'fact-type', 2));
    expect(r.stage.children.length).toBeGreaterThan(0);
    ui.dispose();
    expect(r.stage.children.length).toBe(0);
    keys(ui, '72');
    ui.onKey('ok');
    ui.autoAnswer(true);
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('leaves no timer behind (a disposed hop must not touch the DOM later)', () => {
    vi.useFakeTimers();
    try {
      const r = rig('fact-choose');
      const ui = start(r, spec(8, 9, 'fact-choose', 2));
      ui.autoAnswer(true);
      ui.dispose();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not end the ride (a hop that was interrupted keeps the streak)', () => {
    const r = rig('fact-choose', 1000);
    start(r, spec(6, 7, 'fact-choose', 1)).autoAnswer(true);
    const ui = start(rig('fact-choose', 1500), spec(6, 7, 'fact-choose', 2));
    ui.dispose();
    expect(cartRideStreak(1600)).toBe(1);
  });
});

describe('robustness', () => {
  it('survives a host that tears the game down inside finish()', () => {
    for (const step of STEPS) {
      for (const correct of [true, false]) {
        const r = rig(step);
        resetCartRide();
        let ui!: MathGameUi;
        r.finish.mockImplementation(() => ui.dispose());
        ui = start(r, spec(7, 9, step, 4));
        expect(() => ui.autoAnswer(correct)).not.toThrow();
        expect(r.stage.children.length).toBe(0);
      }
    }
  });

  it('every visual reaction is done before finish() is called (the host may remove the stage at once)', () => {
    const r = rig('fact-choose');
    const s = spec(7, 8, 'fact-choose');
    start(r, s);
    let speedAtFinish = '';
    let railsAtFinish = '';
    r.finish.mockImplementation(() => {
      speedAtFinish = q(r, 'cart')!.getAttribute('data-speed')!;
      railsAtFinish = q(r, 'cart-rails')!.getAttribute('data-rails')!;
    });
    q(r, `fact-opt-${s.options!.indexOf(s.answer)}`)!.click();
    expect(speedAtFinish).toBe('1.3');
    expect(railsAtFinish).toBe('3');
  });

  it('a spec without options still renders one block with the answer', () => {
    const r = rig('fact-choose');
    const s = { ...spec(7, 8, 'fact-choose'), options: undefined } as FactSpec;
    const ui = start(r, s);
    expect(q(r, 'fact-opt-0')!.textContent).toBe('56');
    expect(ui.solution()).toEqual([{ testid: 'fact-opt-0' }]);
    expect(ui.wrongTap()).toBeNull();
  });

  it('a verdict other than correct is a miss', () => {
    const r = rig('fact-type');
    (r.ctx.math as unknown as { check: unknown }).check = () => ({ verdict: 'nudge', reason: 'want-whole' });
    const ui = start(r, spec(7, 8, 'fact-type'));
    keys(ui, '56');
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false });
  });

  it('the stage only ever gets the game root (the host owns everything else on it)', () => {
    const r = rig('fact-missing');
    start(r, spec(7, 8, 'fact-missing'));
    expect(r.stage.children.length).toBe(1);
    expect(r.stage.firstElementChild!.classList.contains('cart-game')).toBe(true);
  });

  it('two games on the same stage in a row (host reuse) do not leak rails or timers', () => {
    const r = rig('fact-choose');
    const a = start(r, spec(7, 8, 'fact-choose', 1));
    a.autoAnswer(true);
    a.dispose();
    const b = start(r, spec(7, 8, 'fact-choose', 2));
    expect(r.stage.querySelectorAll('.cart-game').length).toBe(1);
    expect(q(r, 'cart-rails')!.getAttribute('data-rails')).toBe('3');
    b.dispose();
  });
});

// ───────────────────────── static guards on the files ─────────────────────────

describe('css and strings', () => {
  const css = readFileSync('src/ui/screens/math/cart.css', 'utf8');

  it('uses logical properties only', () => {
    const physical = css.match(/(?:margin|padding|border)-(?:left|right)\b|(?:^|[\s;{])(?:left|right)\s*:|text-align\s*:\s*(?:left|right)|float\s*:\s*(?:left|right)|background-position(?:-x)?\s*:/gm);
    expect(physical).toBeNull();
  });

  it('keeps tap targets at 48px or more and digits at 40px or more', () => {
    const minHeights = [...css.matchAll(/\.cart-opt\s*\{[^}]*?min-(?:height|block-size)\s*:\s*(\d+)px/g)].map((m) => Number(m[1]));
    expect(minHeights.length).toBeGreaterThan(0);
    for (const v of minHeights) expect(v).toBeGreaterThanOrEqual(48);
    const sizes = [...css.matchAll(/\.cart-(?:num|slot|opt)\b[^{]*\{[^}]*?font-size\s*:\s*(?:clamp\()?(\d+)px/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(0);
    for (const v of sizes) expect(v).toBeGreaterThanOrEqual(40);
  });

  it('respects reduced motion', () => {
    // the global rule in styles.css covers CSS animations; the game must not rely on JS-only motion
    expect(css).toMatch(/prefers-reduced-motion/);
  });

  it('the strings are Hebrew only and non-empty', () => {
    const all: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === 'string') all.push(v);
      else if (typeof v === 'function') all.push(String((v as (...a: unknown[]) => unknown)(7, 8)));
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(MATH_CART);
    expect(all.length).toBeGreaterThan(5);
    for (const s of all) {
      expect(s.trim()).not.toBe('');
      expect(s).not.toMatch(/[A-Za-z]/);
    }
    expect(MATH_CART.title).toBe('מסילת הקרונות');
  });
});
