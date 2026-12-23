// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../../src/app/contracts';
import type { CompareSpec, Fraction, MathLevelItemId, MathStep } from '../../../../src/core/types';
import { checkCompare, genCompare } from '../../../../src/math/compare';
import { cmpFrac } from '../../../../src/math/fractions';
import { levelDef } from '../../../../src/math/ladders';
import { choiceToSign, createCompareGame, SIGN_CHOICE, SIGN_TILES, signToChoice } from '../../../../src/ui/screens/math/compare';
import type { KeypadKey, MathGameEnv, MathGameUi, MathTap } from '../../../../src/ui/screens/math/game-api';
import { MATH_COMPARE } from '../../../../src/i18n/math/compare';

// ───────────────────────── fixtures ─────────────────────────

const LEVELS = ['cmp.1', 'cmp.2', 'cmp.3', 'cmp.4'] as const;
const VIEW_OF: Record<(typeof LEVELS)[number], CompareSpec['view']> = {
  'cmp.1': 'picture', 'cmp.2': 'picture', 'cmp.3': 'picture+symbols', 'cmp.4': 'symbols',
};

function gen(level: (typeof LEVELS)[number], seed: number, step: MathStep = 'plain', variant?: 'recovery'): CompareSpec {
  const def = levelDef(level)!;
  return genCompare({ itemId: `m-${level}` as MathLevelItemId, step, seed, ...(variant ? { variant } : {}) }, def) as CompareSpec;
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
    expect(r.finish).toHaveBeenCalledWith({ correct: false, revealed: false, expected: '3/4 > 5/8', misconception: 'bigger-denominator-bigger' });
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
    expect(r.finish).toHaveBeenCalledWith({ correct: false, revealed: false, expected: '3/4 > 5/8', misconception: 'other' });
  });

  it('tapping a side on an equal pair is wrong and shows that they are equal', () => {
    const r = rig();
    start(r, make({ n: 1, d: 2 }, { n: 2, d: 4 }));
    tap(r, { testid: 'cmp-left' });
    expect(r.finish).toHaveBeenCalledWith({ correct: false, revealed: false, expected: '1/2 = 2/4', misconception: 'other' });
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

// ───────────────────────── phase 2: the sign form (cmp.7) ─────────────────────────

function genP2(level: 'cmp.5' | 'cmp.6' | 'cmp.7', seed: number, step: MathStep = 'plain', variant?: 'recovery'): CompareSpec {
  const def = levelDef(level)!;
  return genCompare({ itemId: `m-${level}` as MathLevelItemId, step, seed, ...(variant ? { variant } : {}) }, def) as CompareSpec;
}

/** A hand-made sign-form spec. */
function makeSign(left: Fraction, right: Fraction): CompareSpec {
  return { ...make(left, right, 'symbols'), itemId: 'm-cmp.7' as MathLevelItemId, form: 'sign' };
}

const TILE_ID = { '<': 'cmp-sign-lt', '=': 'cmp-sign-eq', '>': 'cmp-sign-gt' } as const;

describe('sign mapping (> is left, < is right, = is equal)', () => {
  it('maps each glyph to its choice and back', () => {
    expect(SIGN_CHOICE).toEqual({ '>': 'left', '<': 'right', '=': 'equal' });
    expect(signToChoice('>')).toBe('left');
    expect(signToChoice('<')).toBe('right');
    expect(signToChoice('=')).toBe('equal');
    for (const c of ['left', 'right', 'equal'] as const) expect(signToChoice(choiceToSign(c))).toBe(c);
  });

  it('lays the tiles out as printed: < then = then >', () => {
    expect(SIGN_TILES.map((t) => t.sign)).toEqual(['<', '=', '>']);
  });

  it('every tile sends its own choice to the checker (real tap on each tile)', () => {
    for (const [glyph, choice] of [['>', 'left'], ['<', 'right'], ['=', 'equal']] as const) {
      const r = rig();
      start(r, makeSign({ n: 3, d: 4 }, { n: 5, d: 8 }));
      tap(r, { testid: TILE_ID[glyph] });
      expect(r.check).toHaveBeenCalledTimes(1);
      expect(r.check.mock.calls[0]![1], glyph).toEqual({ game: 'compare', choice });
      document.body.innerHTML = '';
    }
  });

  it('3/4 > 5/8 is solved by the > tile; 5/8 < 3/4 by the < tile; 1/2 = 2/4 by the = tile', () => {
    const cases: [Fraction, Fraction, keyof typeof TILE_ID][] = [
      [{ n: 3, d: 4 }, { n: 5, d: 8 }, '>'], [{ n: 5, d: 8 }, { n: 3, d: 4 }, '<'], [{ n: 1, d: 2 }, { n: 2, d: 4 }, '='],
    ];
    for (const [l, rt, glyph] of cases) {
      const r = rig();
      const ui = start(r, makeSign(l, rt));
      expect(ui.solution()).toEqual([{ testid: TILE_ID[glyph] }]);
      tap(r, ui.solution()[0]!);
      expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
      document.body.innerHTML = '';
    }
  });
});

describe('sign form: bidi isolation and layout', () => {
  const css = readFileSync('src/ui/screens/math/compare.css', 'utf8');
  const block = (sel: string): string => {
    const m = css.match(new RegExp(`${sel.replace(/[.[\]="\s]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
    return m?.[1] ?? '';
  };

  it('the row, the tile group, every tile and every glyph are dir=ltr', () => {
    const r = rig();
    start(r, genP2('cmp.7', 3));
    expect(r.stage.querySelector('.cmp-row')!.getAttribute('dir')).toBe('ltr');
    expect(q(r, 'cmp-signs')!.getAttribute('dir')).toBe('ltr');
    expect(r.stage.querySelectorAll('.cmp-sign-tile').length).toBe(3);
    for (const el of r.stage.querySelectorAll('.cmp-sign-tile, .cmp-sign-glyph')) expect(el.getAttribute('dir')).toBe('ltr');
    expect(q(r, 'cmp-equation')!.getAttribute('dir')).toBe('ltr');
  });

  it('the stylesheet isolates the row, the group, the tiles, the glyphs and the equation (unicode-bidi: isolate)', () => {
    for (const sel of ['.cmp-game[data-form="sign"] .cmp-row', '.cmp-signs', '.cmp-sign-tile', '.cmp-sign-glyph', '.cmp-eq-line']) {
      const body = block(sel);
      expect(body, sel).not.toBe('');
      expect(body, sel).toMatch(/unicode-bidi\s*:\s*isolate/);
      expect(body, sel).toMatch(/direction\s*:\s*ltr/);
    }
  });

  it('visual order left to right: left fraction, then < = >, then the right fraction (DOM order of an LTR row)', () => {
    const r = rig();
    start(r, genP2('cmp.7', 4));
    const row = r.stage.querySelector('.cmp-row')!;
    expect([...row.children].map((c) => c.getAttribute('data-testid'))).toEqual(['cmp-left', 'cmp-signs', 'cmp-right']);
    const tiles = [...q(r, 'cmp-signs')!.children];
    expect(tiles.map((t) => t.textContent)).toEqual(['<', '=', '>']);
    expect(tiles.map((t) => t.getAttribute('data-testid'))).toEqual(['cmp-sign-lt', 'cmp-sign-eq', 'cmp-sign-gt']);
  });

  it('the tile glyphs are exactly < = > (ASCII, never the mirrored or RTL-marked forms)', () => {
    const r = rig();
    start(r, genP2('cmp.7', 5));
    for (const g of r.stage.querySelectorAll('.cmp-sign-glyph')) expect(g.textContent).toMatch(/^[<=>]$/);
    expect(r.stage.textContent).not.toMatch(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/);
  });

  it('the equation line reads left to right with the sign between the fractions, after the answer', () => {
    const cases: [Fraction, Fraction, string][] = [
      [{ n: 3, d: 4 }, { n: 5, d: 8 }, '3/4 > 5/8'], [{ n: 5, d: 8 }, { n: 3, d: 4 }, '5/8 < 3/4'], [{ n: 1, d: 2 }, { n: 2, d: 4 }, '1/2 = 2/4'],
    ];
    for (const [l, rt, text] of cases) {
      const r = rig();
      const ui = start(r, makeSign(l, rt));
      expect(q(r, 'cmp-equation')!.textContent).toBe('');
      ui.autoAnswer(true);
      expect(q(r, 'cmp-equation')!.textContent).toBe(text);
      document.body.innerHTML = '';
    }
  });

  it('the fractions are only shown: no button around them, no "equal" button, a tap on them does nothing', () => {
    const r = rig();
    start(r, genP2('cmp.7', 6));
    expect(q(r, 'cmp-equal')).toBeNull();
    for (const side of ['cmp-left', 'cmp-right']) {
      const el = q(r, side)!;
      expect(el.tagName).not.toBe('BUTTON');
      el.click();
    }
    expect(r.check).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
    expect(r.stage.querySelectorAll('button').length).toBe(3);
  });

  it('shows the numerals, covers the bars until the answer, and flips them in after it', () => {
    const r = rig();
    const ui = start(r, genP2('cmp.7', 7));
    expect(r.stage.querySelectorAll('.cmp-frac').length).toBe(2);
    expect(q(r, 'cmp-bar-left')!.getAttribute('data-covered')).toBe('true');
    ui.autoAnswer(false);
    expect(q(r, 'cmp-bar-left')!.getAttribute('data-covered')).toBe('false');
    expect(q(r, 'cmp-bar-right')!.getAttribute('data-covered')).toBe('false');
  });

  it('keeps the sign tiles 48px or more, and the glyphs 40px or more', () => {
    const body = block('.cmp-sign-tile');
    expect(Number(body.match(/min-block-size\s*:\s*(\d+)px/)?.[1])).toBeGreaterThanOrEqual(48);
    expect(Number(body.match(/min-inline-size\s*:\s*(\d+)px/)?.[1])).toBeGreaterThanOrEqual(48);
    expect(css).toMatch(/grid-template-columns\s*:\s*repeat\(3,\s*minmax\(48px/);
    expect(Number(block('.cmp-sign-glyph').match(/font-size\s*:\s*(\d+)px/)?.[1])).toBeGreaterThanOrEqual(40);
  });

  it('the row fits 360px: three 52px tiles and two fractions with at least 80px each', () => {
    // 360 - 2*8 (game padding) = 344; tiles 3*52 + 2*4 = 164; gaps 2*4 = 8; the rest is for the two fractions
    expect((344 - 164 - 8) / 2).toBeGreaterThanOrEqual(80);
    expect(block('.cmp-game[data-form="sign"] .cmp-bar-wrap')).toMatch(/inline-size\s*:\s*(\d+)px/);
    expect(Number(block('.cmp-game[data-form="sign"] .cmp-bar-wrap').match(/inline-size\s*:\s*(\d+)px/)![1])).toBeLessThanOrEqual(56);
  });

  it('has the sign hint, never the pick-form hint, and a non-sign game never gets the sign UI', () => {
    const r = rig();
    start(r, genP2('cmp.7', 8));
    expect(r.stage.querySelector('.cmp-hint')!.textContent).toBe(MATH_COMPARE.signHint);
    expect(r.stage.querySelector('.cmp-game')!.getAttribute('data-form')).toBe('sign');
    const p = rig();
    start(p, gen('cmp.4', 1));
    expect(q(p, 'cmp-signs')).toBeNull();
    expect(p.stage.querySelector('.cmp-game')!.getAttribute('data-form')).toBe('pick');
  });
});

describe('sign form: answering', () => {
  it('a right answer: the tapped tile is green, the equation proves it, a kind caption, no help line', () => {
    const r = rig();
    start(r, makeSign({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-sign-gt' });
    expect(q(r, 'cmp-sign-gt')!.classList.contains('is-correct')).toBe(true);
    expect(q(r, 'cmp-sign-gt')!.classList.contains('is-truth')).toBe(true);
    expect(q(r, 'cmp-note')!.textContent).toBe(MATH_COMPARE.caption.signRight);
    expect(r.entry).toHaveBeenCalledWith(true);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
  });

  it('the bigger fraction gets the crown, the smaller one squishes (same as the pick form)', () => {
    const r = rig();
    start(r, makeSign({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-sign-gt' });
    expect(q(r, 'cmp-left')!.classList.contains('is-bigger')).toBe(true);
    expect(q(r, 'cmp-right')!.classList.contains('is-smaller')).toBe(true);
    expect(q(r, 'cmp-crown-left')!.hasAttribute('hidden')).toBe(false);
  });

  it('equal: the = tile, the chime, and the "exactly equal" caption', () => {
    const r = rig();
    start(r, makeSign({ n: 1, d: 2 }, { n: 2, d: 4 }));
    tap(r, { testid: 'cmp-sign-eq' });
    expect(r.sfx).toHaveBeenCalledWith('high-five');
    expect(q(r, 'cmp-note')!.textContent).toBe(MATH_COMPARE.caption.equal);
    expect(q(r, 'cmp-left')!.classList.contains('is-equal')).toBe(true);
  });

  it('a miss: the tapped tile is red, the true tile glows, the one generic help line, the expected sign, the misconception', () => {
    const r = rig();
    start(r, makeSign({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-sign-lt' });
    expect(q(r, 'cmp-sign-lt')!.classList.contains('is-wrong')).toBe(true);
    expect(q(r, 'cmp-sign-gt')!.classList.contains('is-truth')).toBe(true);
    expect(q(r, 'cmp-equation')!.textContent).toBe('3/4 > 5/8');
    expect(q(r, 'cmp-note')!.textContent).toBe(MATH_COMPARE.caption.signHelp);
    expect(r.entry).toHaveBeenCalledWith(false);
    expect(r.finish).toHaveBeenCalledWith({ correct: false, revealed: false, expected: '3/4 > 5/8', misconception: 'bigger-denominator-bigger' });
  });

  it('one try: every tile is disabled after the first tap, and later taps do nothing', () => {
    const r = rig();
    start(r, makeSign({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-sign-lt' });
    for (const id of Object.values(TILE_ID)) expect((q(r, id) as HTMLButtonElement).disabled).toBe(true);
    tap(r, { testid: 'cmp-sign-gt' });
    expect(r.check).toHaveBeenCalledTimes(1);
    expect(r.finish).toHaveBeenCalledTimes(1);
  });

  it('the verdict is the checker\'s: a "correct" verdict for a tile that looks wrong is followed', () => {
    const r = rig(() => ({ verdict: 'correct' }));
    start(r, makeSign({ n: 3, d: 4 }, { n: 5, d: 8 }));
    tap(r, { testid: 'cmp-sign-lt' });
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
  });

  it('solution() solves cmp.7 for many seeds with real taps, in every step and as a recovery exercise', () => {
    const seen = new Set<string>();
    for (const step of ['guided', 'plain', 'solo'] as MathStep[]) {
      for (let seed = 1; seed <= 150; seed += 1) {
        const r = rig();
        const s = genP2('cmp.7', seed, step);
        const ui = start(r, s);
        const taps = ui.solution();
        expect(taps.length, `${step}/${seed}`).toBe(1);
        expect(taps[0]!.testid).toBe(`cmp-sign-${s.answer === 'left' ? 'gt' : s.answer === 'right' ? 'lt' : 'eq'}`);
        seen.add(taps[0]!.testid);
        for (const t of taps) tap(r, t);
        expect(r.finish, `${step}/${seed}`).toHaveBeenCalledWith({ correct: true, revealed: false });
        document.body.innerHTML = '';
      }
    }
    expect([...seen].sort()).toEqual(['cmp-sign-eq', 'cmp-sign-gt', 'cmp-sign-lt']);
  });

  it('wrongTap() is a wrong tile for many seeds; autoAnswer goes through the same handlers', () => {
    for (let seed = 1; seed <= 150; seed += 1) {
      const r = rig();
      const s = genP2('cmp.7', seed);
      const ui = start(r, s);
      const w = ui.wrongTap()!;
      expect(w.testid).not.toBe(ui.solution()[0]!.testid);
      tap(r, w);
      expect(r.finish).toHaveBeenCalledWith(expect.objectContaining({ correct: false, revealed: false }));
      document.body.innerHTML = '';
      const r2 = rig();
      start(r2, s).autoAnswer(true);
      expect(r2.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
      expect(r2.check.mock.calls[0]![1]).toEqual({ game: 'compare', choice: s.answer });
      document.body.innerHTML = '';
    }
  });

  it('is empty after the answer and after dispose(); dispose removes the game', () => {
    const r = rig();
    const ui = start(r, genP2('cmp.7', 9));
    tap(r, ui.solution()[0]!);
    expect(ui.solution()).toEqual([]);
    expect(ui.wrongTap()).toBeNull();
    const r2 = rig();
    const ui2 = start(r2, genP2('cmp.7', 9));
    ui2.dispose();
    expect(r2.stage.querySelector('.cmp-game')).toBeNull();
    expect(ui2.solution()).toEqual([]);
  });

  it('no focusable input, tabindex -1 on the tiles, no Latin letters before or after an answer, no keypad', () => {
    const r = rig();
    const ui = start(r, genP2('cmp.7', 10));
    const check = () => {
      expect(r.stage.textContent).not.toMatch(/[A-Za-z]/);
      for (const el of r.stage.querySelectorAll('*')) {
        for (const name of ['aria-label', 'title', 'alt', 'placeholder']) expect(el.getAttribute(name) ?? '').not.toMatch(/[A-Za-z]/);
      }
    };
    expect(r.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
    for (const el of r.stage.querySelectorAll('button')) expect(el.getAttribute('tabindex')).toBe('-1');
    expect(r.keypad).toHaveBeenCalledWith(false);
    check();
    ui.autoAnswer(false);
    check();
  });
});

// ───────────────────────── phase 2: the ½ line (cmp.6) ─────────────────────────

describe('the ½ line', () => {
  it('guided and plain cmp.6 draw a line across both bars, with the half hint; the bars are visible from the start', () => {
    for (const step of ['guided', 'plain'] as MathStep[]) {
      for (let seed = 1; seed <= 40; seed += 1) {
        const r = rig();
        const s = genP2('cmp.6', seed, step);
        expect(s.halfLine, `${step}/${seed}`).toBe(true);
        start(r, s);
        for (const side of ['left', 'right']) {
          const line = q(r, `cmp-half-${side}`)!;
          expect(line, `${step}/${seed}/${side}`).not.toBeNull();
          expect(q(r, `cmp-bar-${side}`)!.contains(line)).toBe(true);
          expect(line.getAttribute('aria-label')).toBe(MATH_COMPARE.halfAria);
          expect(line.textContent).toBe(MATH_COMPARE.halfLabel);
          expect(q(r, `cmp-bar-${side}`)!.getAttribute('data-covered')).toBe('false');
        }
        expect(r.stage.querySelector('.cmp-hint')!.textContent).toBe(MATH_COMPARE.halfHint);
        expect(r.stage.querySelector('.cmp-game')!.getAttribute('data-half')).toBe('true');
        document.body.innerHTML = '';
      }
    }
  });

  it('solo cmp.6 has no line, covers the bars again and uses the plain symbols hint', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const r = rig();
      const s = genP2('cmp.6', seed, 'solo');
      expect(s.halfLine).toBeUndefined();
      start(r, s);
      expect(q(r, 'cmp-half-left')).toBeNull();
      expect(q(r, 'cmp-half-right')).toBeNull();
      expect(q(r, 'cmp-bar-left')!.getAttribute('data-covered')).toBe('true');
      expect(r.stage.querySelector('.cmp-hint')!.textContent).toBe(MATH_COMPARE.hint.symbols);
      document.body.innerHTML = '';
    }
  });

  it('no other level draws it (cmp.1 to cmp.5, cmp.7)', () => {
    for (const lv of ['cmp.1', 'cmp.2', 'cmp.3', 'cmp.4'] as const) {
      const r = rig();
      start(r, gen(lv, 2));
      expect(r.stage.querySelector('.cmp-half')).toBeNull();
      document.body.innerHTML = '';
    }
    for (const lv of ['cmp.5', 'cmp.7'] as const) {
      const r = rig();
      start(r, genP2(lv, 2));
      expect(r.stage.querySelector('.cmp-half')).toBeNull();
      document.body.innerHTML = '';
    }
  });

  it('the line sits at half the bar height, never blocks a tap, and glows (and stops for reduced motion)', () => {
    const css = readFileSync('src/ui/screens/math/compare.css', 'utf8');
    const body = css.match(/\.cmp-half\s*\{([^}]*)\}/)![1]!;
    expect(body).toMatch(/inset-block-start\s*:\s*50%/);
    expect(body).toMatch(/pointer-events\s*:\s*none/);
    expect(body).toMatch(/animation\s*:\s*cmp-half-glow/);
    expect(css).toMatch(/prefers-reduced-motion[\s\S]*animation\s*:\s*none/);
  });

  it('cmp.6 is solved by real taps for many seeds, and a miss reports the checker\'s misconception', () => {
    for (const step of ['guided', 'plain', 'solo'] as MathStep[]) {
      for (let seed = 1; seed <= 100; seed += 1) {
        const r = rig();
        const ui = start(r, genP2('cmp.6', seed, step));
        for (const t of ui.solution()) tap(r, t);
        expect(r.finish, `${step}/${seed}`).toHaveBeenCalledWith({ correct: true, revealed: false });
        document.body.innerHTML = '';
      }
    }
    const r = rig();
    const ui = start(r, genP2('cmp.6', 3));
    tap(r, ui.wrongTap()!);
    expect(r.finish).toHaveBeenCalledTimes(1);
    const call = r.finish.mock.calls[0]![0] as { correct: boolean; misconception?: string };
    expect(call.correct).toBe(false);
    expect(['bigger-denominator-bigger', 'other', 'zero-numerator']).toContain(call.misconception);
  });

  it('the half line also works in the recovery variant of cmp.7 (which is a cmp.6 exercise at guided)', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const r = rig();
      const s = genP2('cmp.7', seed, 'plain', 'recovery');
      const ui = start(r, s);
      for (const t of ui.solution()) tap(r, t);
      expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
      document.body.innerHTML = '';
    }
  });
});

describe('phase 2 strings', () => {
  it('the new strings are Hebrew, non-empty and short', () => {
    for (const v of [MATH_COMPARE.signHint, MATH_COMPARE.halfHint, MATH_COMPARE.signsAria, MATH_COMPARE.halfAria, MATH_COMPARE.caption.signRight, MATH_COMPARE.caption.signHelp]) {
      expect(v.trim()).not.toBe('');
      expect(v).toMatch(/[\u05d0-\u05ea]/);
      expect(v).not.toMatch(/[A-Za-z]/);
      expect(v.length).toBeLessThan(60);
    }
    expect(MATH_COMPARE.halfLabel).toBe('\u00bd');
  });

  it('the sign help line is the one from the shared feedback file', async () => {
    const { MATH_FEEDBACK_EXTRA } = await import('../../../../src/i18n/math/feedback');
    expect(MATH_COMPARE.caption.signHelp).toBe(MATH_FEEDBACK_EXTRA.signHelp);
  });

  it('the new hints never repeat the prompt that the overlay shows', async () => {
    const { MATH_OVERLAY } = await import('../../../../src/i18n/math/overlay');
    for (const v of [MATH_COMPARE.signHint, MATH_COMPARE.halfHint]) {
      expect(v).not.toContain(MATH_OVERLAY.prompt['compare-sign']);
      expect(v).not.toContain(MATH_OVERLAY.prompt.compare);
    }
  });
});
