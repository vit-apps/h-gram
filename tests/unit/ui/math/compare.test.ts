// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../../src/app/contracts';
import type { CompareSpec, Fraction, MathLevelItemId, MathStep } from '../../../../src/core/types';
import { checkCompare, genCompare } from '../../../../src/math/compare';
import { cmpFrac } from '../../../../src/math/fractions';
import { levelDef } from '../../../../src/math/ladders';
import { createCompareGame } from '../../../../src/ui/screens/math/compare';
import type { KeypadKey, MathGameEnv, MathGameUi, MathTap } from '../../../../src/ui/screens/math/game-api';
import { MATH_COMPARE } from '../../../../src/i18n/math/compare';

// ───────────────────────── fixtures ─────────────────────────

const LEVELS = ['cmp.1', 'cmp.2', 'cmp.3', 'cmp.4'] as const;
const VIEW_OF: Record<(typeof LEVELS)[number], CompareSpec['view']> = {
  'cmp.1': 'picture', 'cmp.2': 'picture', 'cmp.3': 'picture+symbols', 'cmp.4': 'symbols',
};

function gen(level: (typeof LEVELS)[number], seed: number, step: MathStep = 'plain', variant?: 'recovery'): CompareSpec {
  const def = levelDef(level)!;
  return genCompare({ itemId: `m-${level}` as MathLevelItemId, step, seed, ...(variant ? { variant } : {}) }, def);
}

/** A hand-made spec (so a test controls the exact fractions and the view). */
function make(left: Fraction, right: Fraction, view: CompareSpec['view'] = 'symbols'): CompareSpec {
  const c = cmpFrac(left, right);
  return {
    game: 'compare', itemId: 'm-cmp.4', step: 'plain', seed: 1, timerKey: 'frac-compare',
    left, right, answer: c > 0 ? 'left' : c < 0 ? 'right' : 'equal', view,
  };
}

interface Rig {
  stage: HTMLElement;
  ctx: AppCtx;
  env: MathGameEnv;
  sfx: ReturnType<typeof vi.fn>;
  entry: ReturnType<typeof vi.fn>;
  finish: ReturnType<typeof vi.fn>;
  keypad: ReturnType<typeof vi.fn>;
  nudge: ReturnType<typeof vi.fn>;
  helpOpened: ReturnType<typeof vi.fn>;
  check: ReturnType<typeof vi.fn>;
}

function rig(check?: (s: CompareSpec, a: unknown) => unknown): Rig {
  const stage = document.createElement('div');
  document.body.appendChild(stage);
  const sfx = vi.fn();
  const entry = vi.fn();
  const finish = vi.fn();
  const keypad = vi.fn();
  const nudge = vi.fn();
  const helpOpened = vi.fn();
  const checkFn = vi.fn(check ?? ((s: CompareSpec, a: unknown) => checkCompare(s, a as never)));
  const ctx = {
    audio: { sfx },
    clock: { now: () => 1000, onTick: () => () => undefined, fake: true },
    math: { check: checkFn },
  } as unknown as AppCtx;
  const env: MathGameEnv = { ctx, stage, step: 'plain', keypad, entry, nudge, helpOpened, finish };
  return { stage, ctx, env, sfx, entry, finish, keypad, nudge, helpOpened, check: checkFn };
}

function start(r: Rig, s: CompareSpec): MathGameUi {
  return createCompareGame(r.env, s);
}

function q<T extends Element = HTMLElement>(r: Rig, testid: string): T | null {
  return r.stage.querySelector<T>(`[data-testid="${testid}"]`);
}

function tap(r: Rig, t: MathTap): void {
  const el = q<HTMLButtonElement>(r, t.testid);
  if (!el) throw new Error(`no element ${t.testid}`);
  el.click();
}

function barParts(r: Rig, side: 'left' | 'right'): { total: number; on: number } {
  const parts = [...q(r, `cmp-bar-${side}`)!.querySelectorAll('.cmp-part')];
  return { total: parts.length, on: parts.filter((p) => p.classList.contains('on')).length };
}

beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => { vi.useRealTimers(); });

// ───────────────────────── rendering ─────────────────────────

describe('render', () => {
  it('is an LTR row with the three contract testids, all buttons', () => {
    const r = rig();
    start(r, gen('cmp.1', 1));
    expect(r.stage.querySelector('.cmp-game')!.getAttribute('dir')).toBe('ltr');
    expect(r.stage.querySelector('.cmp-row')!.getAttribute('dir')).toBe('ltr');
    for (const id of ['cmp-left', 'cmp-equal', 'cmp-right']) {
      const el = q(r, id)!;
      expect(el, id).not.toBeNull();
      expect(el.tagName).toBe('BUTTON');
    }
  });

  it('puts left, equal, right in that DOM order (the visual order of an LTR row)', () => {
    const r = rig();
    start(r, gen('cmp.1', 1));
    const ids = [...r.stage.querySelectorAll('.cmp-row > button')].map((b) => b.getAttribute('data-testid'));
    expect(ids).toEqual(['cmp-left', 'cmp-equal', 'cmp-right']);
  });

  it('keeps the Hebrew sentences RTL inside the LTR stage (so ! and ? land on the correct end)', () => {
    const r = rig();
    start(r, gen('cmp.3', 1));
    expect(r.stage.querySelector('.cmp-hint')!.getAttribute('dir')).toBe('rtl');
    expect(q(r, 'cmp-note')!.getAttribute('dir')).toBe('rtl');
  });

  it('never shows the keypad (tile game)', () => {
    const r = rig();
    start(r, gen('cmp.4', 1));
    expect(r.keypad).toHaveBeenCalledWith(false);
    expect(r.keypad).not.toHaveBeenCalledWith(true);
  });

  it('draws each bar with d parts and n of them filled, at every level and many seeds', () => {
    for (const lv of LEVELS) {
      for (let seed = 1; seed <= 60; seed += 1) {
        const r = rig();
        const s = gen(lv, seed);
        start(r, s);
        expect(barParts(r, 'left'), `${lv}/${seed}`).toEqual({ total: s.left.d, on: s.left.n });
        expect(barParts(r, 'right'), `${lv}/${seed}`).toEqual({ total: s.right.d, on: s.right.n });
        document.body.innerHTML = '';
      }
    }
  });

  it('picture view: bars only, no numerals', () => {
    const r = rig();
    start(r, make({ n: 3, d: 7 }, { n: 5, d: 7 }, 'picture'));
    expect(r.stage.querySelector('.cmp-frac')).toBeNull();
    expect(q(r, 'cmp-bar-left')!.getAttribute('data-covered')).toBe('false');
  });

  it('picture+symbols view: bars and numerals (numerator over denominator)', () => {
    const r = rig();
    start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }, 'picture+symbols'));
    const fracs = [...r.stage.querySelectorAll('.cmp-frac')];
    expect(fracs.length).toBe(2);
    expect(fracs[0]!.querySelector('.cmp-n')!.textContent).toBe('3');
    expect(fracs[0]!.querySelector('.cmp-d')!.textContent).toBe('4');
    expect(fracs[1]!.querySelector('.cmp-n')!.textContent).toBe('5');
    expect(fracs[1]!.querySelector('.cmp-d')!.textContent).toBe('8');
    expect(q(r, 'cmp-bar-left')!.getAttribute('data-covered')).toBe('false');
    for (const f of fracs) expect(f.getAttribute('dir')).toBe('ltr');
  });

  it('symbols view: numerals, and the picture is covered until the answer', () => {
    const r = rig();
    start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }, 'symbols'));
    expect(r.stage.querySelectorAll('.cmp-frac').length).toBe(2);
    expect(q(r, 'cmp-bar-left')!.getAttribute('data-covered')).toBe('true');
    expect(q(r, 'cmp-bar-right')!.getAttribute('data-covered')).toBe('true');
  });

  it('the view follows the level (cmp.1/2 picture, cmp.3 picture+symbols, cmp.4 symbols)', () => {
    for (const lv of LEVELS) {
      const r = rig();
      start(r, gen(lv, 3));
      expect(r.stage.querySelector('.cmp-game')!.getAttribute('data-view')).toBe(VIEW_OF[lv]);
      document.body.innerHTML = '';
    }
  });

  it('keeps the bars the same height for any denominator (whole = 1)', () => {
    const r = rig();
    start(r, make({ n: 1, d: 2 }, { n: 1, d: 10 }, 'picture'));
    const bars = [...r.stage.querySelectorAll('.cmp-bar')];
    expect(bars.length).toBe(2);
    // the heights come from one CSS rule, never from inline per-fraction styles
    for (const b of bars) expect((b as HTMLElement).style.blockSize).toBe('');
  });

  it('never has a focusable input (the OS keyboard must not open)', () => {
    const r = rig();
    start(r, gen('cmp.4', 2));
    expect(r.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
    for (const el of r.stage.querySelectorAll('button')) expect(el.getAttribute('tabindex')).toBe('-1');
    for (const el of r.stage.querySelectorAll('[tabindex]')) expect(Number(el.getAttribute('tabindex'))).toBeLessThan(0);
  });

  it('has no Latin letters in any visible text or label, before and after an answer', () => {
    const check = (rr: Rig) => {
      expect(rr.stage.textContent).not.toMatch(/[A-Za-z]/);
      for (const el of rr.stage.querySelectorAll('*')) {
        for (const name of ['aria-label', 'title', 'alt', 'placeholder']) {
          expect(el.getAttribute(name) ?? '').not.toMatch(/[A-Za-z]/);
        }
      }
    };
    for (const lv of LEVELS) {
      const r = rig();
      const ui = start(r, gen(lv, 5));
      check(r);
      ui.autoAnswer(false);
      check(r);
      document.body.innerHTML = '';
    }
  });

  it('labels the tiles and bars for screen readers, in Hebrew', () => {
    const r = rig();
    start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }, 'picture+symbols'));
    expect(q(r, 'cmp-left')!.getAttribute('aria-label')).toBe(MATH_COMPARE.sideAria(3, 4));
    expect(q(r, 'cmp-right')!.getAttribute('aria-label')).toBe(MATH_COMPARE.sideAria(5, 8));
    expect(q(r, 'cmp-equal')!.getAttribute('aria-label')).toBe(MATH_COMPARE.equalAria);
    expect(q(r, 'cmp-bar-left')!.querySelector('.cmp-bar')!.getAttribute('aria-label')).toBe(MATH_COMPARE.barAria(3, 4));
  });

  it('shows the hint for the view', () => {
    for (const lv of LEVELS) {
      const r = rig();
      start(r, gen(lv, 4));
      expect(r.stage.querySelector('.cmp-hint')!.textContent).toBe(MATH_COMPARE.hint[VIEW_OF[lv]]);
      document.body.innerHTML = '';
    }
  });

  it('the hint never repeats the question that the overlay already shows as the title', async () => {
    const { MATH_OVERLAY } = await import('../../../../src/i18n/math/overlay');
    for (const v of Object.values(MATH_COMPARE.hint)) {
      expect(v).not.toContain(MATH_OVERLAY.prompt.compare);
      expect(v).not.toContain(MATH_COMPARE.title);
      expect(v).not.toMatch(/איזה שבר|מי גדול/);
    }
    for (const lv of LEVELS) {
      const r = rig();
      start(r, gen(lv, 4));
      expect(r.stage.querySelector('.cmp-hint')!.textContent).not.toContain(MATH_OVERLAY.prompt.compare);
      document.body.innerHTML = '';
    }
  });

  it('renders odd fractions without throwing (0 filled, full, more than full)', () => {
    for (const [l, rr] of [[{ n: 0, d: 5 }, { n: 5, d: 5 }], [{ n: 7, d: 5 }, { n: 1, d: 1 }]] as [Fraction, Fraction][]) {
      const r = rig();
      expect(() => start(r, make(l, rr, 'picture+symbols'))).not.toThrow();
      expect(barParts(r, 'left').on).toBeLessThanOrEqual(barParts(r, 'left').total);
      expect(barParts(r, 'right').on).toBeLessThanOrEqual(barParts(r, 'right').total);
      document.body.innerHTML = '';
    }
  });
});

// ───────────────────────── a right answer ─────────────────────────

describe('right answers', () => {
  it('the bigger side gets the crown and the smaller one squishes (answer left)', () => {
    const r = rig();
    const ui = start(r, make({ n: 5, d: 7 }, { n: 2, d: 7 }, 'picture'));
    tap(r, { testid: 'cmp-left' });
    expect(q(r, 'cmp-left')!.classList.contains('is-bigger')).toBe(true);
    expect(q(r, 'cmp-left')!.classList.contains('is-correct')).toBe(true);
    expect(q(r, 'cmp-right')!.classList.contains('is-smaller')).toBe(true);
    expect(q(r, 'cmp-crown-left')!.hasAttribute('hidden')).toBe(false);
    expect(q(r, 'cmp-crown-right')!.hasAttribute('hidden')).toBe(true);
    expect(r.entry).toHaveBeenCalledWith(true);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
    ui.dispose();
  });

  it('works for the right side too', () => {
    const r = rig();
    start(r, make({ n: 1, d: 5 }, { n: 1, d: 3 }, 'picture'));
    tap(r, { testid: 'cmp-right' });
    expect(q(r, 'cmp-right')!.classList.contains('is-bigger')).toBe(true);
    expect(q(r, 'cmp-left')!.classList.contains('is-smaller')).toBe(true);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
  });

  it('equal: both bars bump together, a chime plays, and the sign is =', () => {
    const r = rig();
    start(r, make({ n: 1, d: 2 }, { n: 2, d: 4 }, 'picture+symbols'));
    tap(r, { testid: 'cmp-equal' });
    expect(q(r, 'cmp-left')!.classList.contains('is-equal')).toBe(true);
    expect(q(r, 'cmp-right')!.classList.contains('is-equal')).toBe(true);
    expect(q(r, 'cmp-equal')!.classList.contains('is-correct')).toBe(true);
    expect(r.sfx).toHaveBeenCalledWith('high-five');
    expect(q(r, 'cmp-sign')!.textContent).toBe('=');
    expect(q(r, 'cmp-crown-left')!.hasAttribute('hidden')).toBe(true);
    expect(q(r, 'cmp-crown-right')!.hasAttribute('hidden')).toBe(true);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
  });

  it('shows the sign of the relation between the tiles (> when the left is bigger, < when the right is)', () => {
    const a = rig();
    start(a, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(a, { testid: 'cmp-left' });
    expect(q(a, 'cmp-sign')!.textContent).toBe('>');
    expect(q(a, 'cmp-sign')!.getAttribute('dir')).toBe('ltr');
    document.body.innerHTML = '';
    const b = rig();
    start(b, make({ n: 5, d: 8 }, { n: 3, d: 4 }));
    tap(b, { testid: 'cmp-right' });
    expect(q(b, 'cmp-sign')!.textContent).toBe('<');
  });

  it('only the equal answer plays the chime (the host plays the other sounds)', () => {
    const r = rig();
    start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-left' });
    expect(r.sfx).not.toHaveBeenCalled();
  });

  it('reacts synchronously: the classes are set inside the click handler', () => {
    const r = rig();
    start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    q(r, 'cmp-left')!.click();
    // no timers advanced, no frames waited
    expect(r.stage.querySelector('.cmp-game')!.classList.contains('is-answered')).toBe(true);
    expect(q(r, 'cmp-left')!.classList.contains('is-correct')).toBe(true);
  });

  it('symbols view: the picture flips in after the answer, as proof', () => {
    const r = rig();
    start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }, 'symbols'));
    expect(q(r, 'cmp-bar-left')!.getAttribute('data-covered')).toBe('true');
    tap(r, { testid: 'cmp-left' });
    expect(q(r, 'cmp-bar-left')!.getAttribute('data-covered')).toBe('false');
    expect(q(r, 'cmp-bar-right')!.getAttribute('data-covered')).toBe('false');
    expect(barParts(r, 'left')).toEqual({ total: 4, on: 3 });
    expect(barParts(r, 'right')).toEqual({ total: 8, on: 5 });
  });

  it('shows a kind caption', () => {
    const r = rig();
    start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-left' });
    expect(q(r, 'cmp-note')!.textContent).toBe(MATH_COMPARE.caption.bigger);
    const e = rig();
    start(e, make({ n: 1, d: 2 }, { n: 2, d: 4 }));
    tap(e, { testid: 'cmp-equal' });
    expect(q(e, 'cmp-note')!.textContent).toBe(MATH_COMPARE.caption.equal);
  });
});

// ───────────────────────── a wrong answer ─────────────────────────

describe('wrong answers', () => {
  it('one try: a wrong tap is a miss at once, with the expected relation', () => {
    const r = rig();
    start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-right' });
    expect(r.entry).toHaveBeenCalledTimes(1);
    expect(r.entry).toHaveBeenCalledWith(false);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish).toHaveBeenCalledWith({ correct: false, revealed: false, expected: '3/4 > 5/8' });
  });

  it('marks the tapped tile wrong, shows the truth (crown on the real bigger one), never a harsh sound', () => {
    const r = rig();
    start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-right' });
    expect(q(r, 'cmp-right')!.classList.contains('is-wrong')).toBe(true);
    expect(q(r, 'cmp-left')!.classList.contains('is-bigger')).toBe(true);
    expect(q(r, 'cmp-left')!.classList.contains('is-correct')).toBe(false);
    expect(q(r, 'cmp-crown-left')!.hasAttribute('hidden')).toBe(false);
    expect(q(r, 'cmp-sign')!.textContent).toBe('>');
    expect(r.sfx).not.toHaveBeenCalled();
  });

  it('tapping "equal" on an unequal pair is wrong and reveals the sign', () => {
    const r = rig();
    start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-equal' });
    expect(q(r, 'cmp-equal')!.classList.contains('is-wrong')).toBe(true);
    expect(r.finish).toHaveBeenCalledWith({ correct: false, revealed: false, expected: '3/4 > 5/8' });
  });

  it('tapping a side on an equal pair is wrong and shows that they are equal', () => {
    const r = rig();
    start(r, make({ n: 1, d: 2 }, { n: 2, d: 4 }));
    tap(r, { testid: 'cmp-left' });
    expect(r.finish).toHaveBeenCalledWith({ correct: false, revealed: false, expected: '1/2 = 2/4' });
    expect(q(r, 'cmp-sign')!.textContent).toBe('=');
    expect(q(r, 'cmp-note')!.textContent).toBe(MATH_COMPARE.caption.truthEqual);
    expect(q(r, 'cmp-left')!.classList.contains('is-wrong')).toBe(true);
  });

  it('symbols view: the picture flips in after a wrong answer too', () => {
    const r = rig();
    start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }, 'symbols'));
    tap(r, { testid: 'cmp-right' });
    expect(q(r, 'cmp-bar-left')!.getAttribute('data-covered')).toBe('false');
    expect(q(r, 'cmp-bar-right')!.getAttribute('data-covered')).toBe('false');
  });

  it('explains the bigger-denominator mistake gently', () => {
    const r = rig();
    // 3/4 vs 5/8: the child taps 5/8 (bigger numbers, bigger denominator)
    start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-right' });
    expect(q(r, 'cmp-note')!.textContent).toBe(MATH_COMPARE.caption.biggerDenominator);
  });

  it('other wrong answers get the plain "this is the bigger one" caption', () => {
    const r = rig();
    // 2/3 vs 1/2: tapping the right (1/2, the smaller denominator) is wrong without that misconception
    start(r, make({ n: 2, d: 3 }, { n: 1, d: 2 }));
    tap(r, { testid: 'cmp-right' });
    expect(q(r, 'cmp-note')!.textContent).toBe(MATH_COMPARE.caption.truthBigger);
  });
});

// ───────────────────────── the verdict comes from ctx.math ─────────────────────────

describe('the checker decides', () => {
  it('asks ctx.math.check with the compare answer shape', () => {
    const r = rig();
    const s = make({ n: 3, d: 4 }, { n: 5, d: 8 });
    start(r, s);
    tap(r, { testid: 'cmp-left' });
    expect(r.check).toHaveBeenCalledTimes(1);
    expect(r.check).toHaveBeenCalledWith(s, { game: 'compare', choice: 'left' });
  });

  it('sends right and equal choices as such', () => {
    const r = rig();
    const s = make({ n: 1, d: 2 }, { n: 2, d: 4 });
    start(r, s);
    tap(r, { testid: 'cmp-equal' });
    expect(r.check).toHaveBeenCalledWith(s, { game: 'compare', choice: 'equal' });
    const r2 = rig();
    start(r2, s);
    tap(r2, { testid: 'cmp-right' });
    expect(r2.check).toHaveBeenCalledWith(s, { game: 'compare', choice: 'right' });
  });

  it('follows a "wrong" verdict even when the tapped side looks right', () => {
    const r = rig(() => ({ verdict: 'wrong', expected: '9/9 = 9/9' }));
    start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-left' });
    expect(r.entry).toHaveBeenCalledWith(false);
    expect(r.finish).toHaveBeenCalledWith({ correct: false, revealed: false, expected: '9/9 = 9/9' });
  });

  it('follows a "correct" verdict', () => {
    const r = rig(() => ({ verdict: 'correct' }));
    start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-right' });
    expect(r.entry).toHaveBeenCalledWith(true);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
  });

  it('a nudge is not a thing for comparisons: it never calls nudge()', () => {
    const r = rig();
    start(r, gen('cmp.3', 3));
    tap(r, { testid: 'cmp-equal' });
    expect(r.nudge).not.toHaveBeenCalled();
    expect(r.helpOpened).not.toHaveBeenCalled();
  });
});

// ───────────────────────── one try only ─────────────────────────

describe('one try', () => {
  it('ignores every tap after the first', () => {
    const r = rig();
    start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-right' });
    tap(r, { testid: 'cmp-left' });
    tap(r, { testid: 'cmp-equal' });
    expect(r.entry).toHaveBeenCalledTimes(1);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.check).toHaveBeenCalledTimes(1);
  });

  it('disables the tiles after the answer', () => {
    const r = rig();
    start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-left' });
    for (const id of ['cmp-left', 'cmp-right', 'cmp-equal']) expect(q<HTMLButtonElement>(r, id)!.disabled).toBe(true);
  });

  it('the host keys are ignored (tile game)', () => {
    const r = rig();
    const ui = start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    for (const k of ['0', '1', '9', 'back', 'ok'] as KeypadKey[]) ui.onKey(k);
    expect(r.entry).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
  });
});

// ───────────────────────── solution(), wrongTap(), autoAnswer() ─────────────────────────

describe('solution() and wrongTap()', () => {
  it('solution() solves every level for many seeds (real taps on real tiles)', () => {
    for (const lv of LEVELS) {
      for (let seed = 1; seed <= 150; seed += 1) {
        const r = rig();
        const ui = start(r, gen(lv, seed));
        const taps = ui.solution();
        expect(taps.length, `${lv}/${seed}`).toBe(1);
        for (const t of taps) tap(r, t);
        expect(r.finish, `${lv}/${seed}`).toHaveBeenCalledTimes(1);
        expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
        expect(r.entry).toHaveBeenCalledWith(true);
        document.body.innerHTML = '';
      }
    }
  });

  it('solution() uses the testid that matches the answer (left, right, equal all occur)', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 200; seed += 1) {
      const r = rig();
      const s = gen('cmp.4', seed);
      const ui = start(r, s);
      const t = ui.solution()[0]!;
      expect(t.testid).toBe(`cmp-${s.answer}`);
      seen.add(t.testid);
      document.body.innerHTML = '';
    }
    expect([...seen].sort()).toEqual(['cmp-equal', 'cmp-left', 'cmp-right']);
  });

  it('wrongTap() is a tap that is wrong, at every level', () => {
    for (const lv of LEVELS) {
      for (let seed = 1; seed <= 150; seed += 1) {
        const r = rig();
        const s = gen(lv, seed);
        const ui = start(r, s);
        const w = ui.wrongTap();
        expect(w, `${lv}/${seed}`).not.toBeNull();
        expect(w!.testid).not.toBe(`cmp-${s.answer}`);
        tap(r, w!);
        expect(r.entry).toHaveBeenCalledWith(false);
        expect(r.finish).toHaveBeenCalledWith(expect.objectContaining({ correct: false, revealed: false }));
        document.body.innerHTML = '';
      }
    }
  });

  it('wrongTap() prefers the bigger-denominator trap when there is one', () => {
    const r = rig();
    const ui = start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    expect(ui.wrongTap()!.testid).toBe('cmp-right');
  });

  it('both are empty/null once the exercise is done', () => {
    const r = rig();
    const ui = start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-left' });
    expect(ui.solution()).toEqual([]);
    expect(ui.wrongTap()).toBeNull();
  });

  it('both are empty/null after dispose()', () => {
    const r = rig();
    const ui = start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    ui.dispose();
    expect(ui.solution()).toEqual([]);
    expect(ui.wrongTap()).toBeNull();
  });
});

describe('autoAnswer()', () => {
  it('autoAnswer(true) goes through the same path as a tap (check, entry, finish)', () => {
    for (const lv of LEVELS) {
      const r = rig();
      const ui = start(r, gen(lv, 11));
      ui.autoAnswer(true);
      expect(r.check).toHaveBeenCalledTimes(1);
      expect(r.entry).toHaveBeenCalledWith(true);
      expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
      expect(r.stage.querySelector('.cmp-game')!.classList.contains('is-answered')).toBe(true);
      document.body.innerHTML = '';
    }
  });

  it('autoAnswer(false) is a wrong answer with the same visuals as a real wrong tap', () => {
    for (const lv of LEVELS) {
      const r = rig();
      const ui = start(r, gen(lv, 12));
      ui.autoAnswer(false);
      expect(r.entry).toHaveBeenCalledWith(false);
      expect(r.finish).toHaveBeenCalledWith(expect.objectContaining({ correct: false, revealed: false, expected: expect.any(String) }));
      expect(r.stage.querySelector('.is-wrong')).not.toBeNull();
      document.body.innerHTML = '';
    }
  });

  it('is a no-op after the exercise is over', () => {
    const r = rig();
    const ui = start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    ui.autoAnswer(true);
    ui.autoAnswer(false);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.entry).toHaveBeenCalledTimes(1);
  });

  it('autoAnswer and a real tap give the same DOM state', () => {
    const s = make({ n: 3, d: 4 }, { n: 5, d: 8 }, 'symbols');
    const a = rig();
    start(a, s);
    tap(a, { testid: 'cmp-left' });
    const c = rig();
    start(c, s).autoAnswer(true);
    // the particle layer has random sizes; everything else must match exactly
    const html = (rr: Rig) => { rr.stage.querySelectorAll('.particles').forEach((n) => n.remove()); return rr.stage.innerHTML; };
    expect(html(c)).toBe(html(a));
  });
});

// ───────────────────────── dispose and timers ─────────────────────────

describe('dispose()', () => {
  it('removes the game from the stage', () => {
    const r = rig();
    const ui = start(r, gen('cmp.1', 1));
    expect(r.stage.querySelector('.cmp-game')).not.toBeNull();
    ui.dispose();
    expect(r.stage.querySelector('.cmp-game')).toBeNull();
  });

  it('is idempotent', () => {
    const r = rig();
    const ui = start(r, gen('cmp.1', 1));
    ui.dispose();
    expect(() => ui.dispose()).not.toThrow();
  });

  it('cancels the pending timers: nothing fires after dispose', () => {
    vi.useFakeTimers();
    const r = rig();
    const ui = start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-left' });
    ui.dispose();
    expect(() => vi.advanceTimersByTime(10_000)).not.toThrow();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('taps after dispose do nothing', () => {
    const r = rig();
    const ui = start(r, make({ n: 3, d: 4 }, { n: 5, d: 8 }));
    const left = q(r, 'cmp-left')!;
    ui.dispose();
    left.click();
    ui.autoAnswer(true);
    expect(r.entry).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('two games on the same stage in a row (host reuse) leave one tree', () => {
    const r = rig();
    const a = start(r, gen('cmp.1', 1));
    a.autoAnswer(true);
    a.dispose();
    const b = start(r, gen('cmp.2', 2));
    expect(r.stage.querySelectorAll('.cmp-game').length).toBe(1);
    b.dispose();
  });
});

// ───────────────────────── recovery and robustness ─────────────────────────

describe('recovery and robustness', () => {
  it('a golden-apple (recovery) exercise renders and solves like any other', () => {
    for (const lv of LEVELS) {
      for (let seed = 1; seed <= 20; seed += 1) {
        const r = rig();
        const ui = start(r, gen(lv, seed, 'guided', 'recovery'));
        for (const t of ui.solution()) tap(r, t);
        expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
        document.body.innerHTML = '';
      }
    }
  });

  it('the expected string of a miss is the checker\'s own, at every level', () => {
    for (const lv of LEVELS) {
      for (let seed = 1; seed <= 40; seed += 1) {
        const r = rig();
        const s = gen(lv, seed);
        const ui = start(r, s);
        const w = ui.wrongTap()!;
        tap(r, w);
        const choice = w.testid.slice('cmp-'.length) as 'left' | 'right' | 'equal';
        const verdict = checkCompare(s, { game: 'compare', choice });
        expect(verdict.verdict).toBe('wrong');
        const call = r.finish.mock.calls[0]![0] as { expected: string };
        expect(call.expected).toBe((verdict as { expected: string }).expected);
        expect(call.expected).toMatch(/^\d+\/\d+ [<>=] \d+\/\d+$/);
        document.body.innerHTML = '';
      }
    }
  });

  it('the stage may be reused by a game with no ctx.audio.sfx calls on wrong answers', () => {
    const r = rig();
    start(r, gen('cmp.2', 9));
    tap(r, { testid: 'cmp-equal' });
    expect(r.sfx).not.toHaveBeenCalledWith('wrong');
  });
});

// ───────────────────────── static guards on the files ─────────────────────────

describe('css and strings', () => {
  const css = readFileSync('src/ui/screens/math/compare.css', 'utf8');

  it('uses logical properties only', () => {
    const physical = css.match(/(?:margin|padding|border)-(?:left|right)\b|(?:^|[\s;{])(?:left|right)\s*:|text-align\s*:\s*(?:left|right)|float\s*:\s*(?:left|right)|background-position(?:-x)?\s*:/gm);
    expect(physical).toBeNull();
  });

  it('keeps tap targets at 48px or more', () => {
    for (const sel of ['cmp-side', 'cmp-equal']) {
      const heights = [...css.matchAll(new RegExp(`\\.${sel}\\s*\\{[^}]*?min-(?:height|block-size)\\s*:\\s*(\\d+)px`, 'g'))].map((m) => Number(m[1]));
      expect(heights.length, sel).toBeGreaterThan(0);
      for (const v of heights) expect(v, sel).toBeGreaterThanOrEqual(48);
      const widths = [...css.matchAll(new RegExp(`\\.${sel}\\s*\\{[^}]*?min-(?:width|inline-size)\\s*:\\s*(\\d+)px`, 'g'))].map((m) => Number(m[1]));
      expect(widths.length, sel).toBeGreaterThan(0);
      for (const v of widths) expect(v, sel).toBeGreaterThanOrEqual(48);
    }
  });

  it('keeps digits at 40px or more', () => {
    const sizes = [...css.matchAll(/\.cmp-(?:n|d|sign)\b[^{]*\{[^}]*?font-size\s*:\s*(?:clamp\()?(\d+)px/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(0);
    for (const v of sizes) expect(v).toBeGreaterThanOrEqual(40);
  });

  it('respects reduced motion', () => {
    expect(css).toMatch(/prefers-reduced-motion/);
  });

  it('is scoped under .cmp-game', () => {
    const selectors = css.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}@]+(?=\{)/g) ?? [];
    for (const sel of selectors) {
      const s = sel.trim();
      if (!s || /^(media|keyframes)\b/.test(s) || /^(from|to|\d+%|[\d%,\s]+)$/.test(s)) continue;
      for (const part of s.split(',')) expect(part.trim(), part).toMatch(/^\.cmp-game\b|^\.cmp-/);
    }
  });

  it('the strings are Hebrew only and non-empty', () => {
    const all: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === 'string') all.push(v);
      else if (typeof v === 'function') all.push(String((v as (...a: unknown[]) => unknown)(3, 8)));
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(MATH_COMPARE);
    expect(all.length).toBeGreaterThan(12);
    for (const s of all) {
      expect(s.trim()).not.toBe('');
      expect(s).not.toMatch(/[A-Za-z]/);
    }
  });

  it('never joins two numbers with only spaces (RTL renders it reversed)', () => {
    for (const f of [MATH_COMPARE.sideAria, MATH_COMPARE.barAria]) {
      expect(f(3, 8)).not.toMatch(/\d\s+\d/);
    }
  });

  it('the title is the game name', () => {
    expect(MATH_COMPARE.title).toBe('מי גדול יותר?');
  });
});
