/**
 * checkWell, phase 2 (M-WELL): hand-built answers for every new nudge and tag (math-phase2-pedagogy §2.5),
 * the equivalent forms of Review Focus 3 (12/9 → 1 3/9 and 1 1/3 are both correct; 1 11/4 is a nudge),
 * and a 0 typed as the denominator (מכנה).
 */
import { describe, expect, it } from 'vitest';
import type { Fraction, MathAnswer, MixedNumber, WellSpec } from '../../../src/core/types';
import { fromMixed } from '../../../src/math/fractions';
import { checkWell } from '../../../src/math/well';

type Op = '+' | '-' | 'convert';
interface Build {
  op?: Op; a: Fraction; b: Fraction; aWhole?: number; ask?: 'picture';
  form: WellSpec['form']; fields: WellSpec['fields']; expected: MixedNumber;
}
function spec(x: Build): WellSpec {
  const D = x.a.d;
  const A = (x.aWhole ?? 0) * D + x.a.n;
  const op = x.op ?? '+';
  const N = op === '-' ? A - x.b.n : op === '+' ? A + x.b.n : A;
  return {
    game: 'well', itemId: 'm-fadd.4', step: 'plain', seed: 0, timerKey: 'frac-add',
    ...(x.op ? { op: x.op } : {}), a: x.a, b: x.b, ...(x.aWhole !== undefined ? { aWhole: x.aWhole } : {}),
    ...(x.ask ? { ask: x.ask } : {}), sum: { n: N, d: D }, form: x.form, reduce: false, expected: x.expected, fields: x.fields,
  };
}
const ans = (whole: number | null, n: number | null, d: number | null,
  addends?: { an: number | null; ad: number | null; bn: number | null; bd: number | null }): MathAnswer =>
  ({ game: 'well', whole, n, d, ...(addends ? { addends } : {}) });
const correct = { verdict: 'correct' };
const nudge = (reason: string) => ({ verdict: 'nudge', reason });
const wrong = (expected: string, misconception: string) => ({ verdict: 'wrong', expected, misconception });

describe('fmix (convert): 12/9 = 1 3/9', () => {
  const s = spec({ op: 'convert', a: { n: 12, d: 9 }, b: { n: 0, d: 9 }, form: 'mixed', fields: ['whole', 'n', 'd'], expected: { whole: 1, n: 3, d: 9 } });
  it('1 3/9 and 1 1/3 are both correct', () => {
    expect(checkWell(s, ans(1, 3, 9))).toEqual(correct);
    expect(checkWell(s, ans(1, 1, 3))).toEqual(correct);
  });
  it('12/9 unchanged (whole empty or 0) asks for the mixed form; 4/3 too', () => {
    expect(checkWell(s, ans(null, 12, 9))).toEqual(nudge('want-mixed'));
    expect(checkWell(s, ans(0, 12, 9))).toEqual(nudge('want-mixed'));
    expect(checkWell(s, ans(null, 4, 3))).toEqual(nudge('want-mixed'));
  });
  it('1 6/18 is a nudge to simplify', () => expect(checkWell(s, ans(1, 6, 18))).toEqual(nudge('want-reduced')));
  it('swapped quotient and remainder (3 1/9) is tagged', () => {
    expect(checkWell(s, ans(3, 1, 9))).toEqual(wrong('1 3/9', 'swapped-quotient-remainder'));
  });
  it('other wrong values are plain wrong; the added-denominators tag never fires on a conversion', () => {
    expect(checkWell(s, ans(1, 2, 9))).toEqual(wrong('1 3/9', 'other'));
    expect(checkWell(s, ans(null, 12, 18))).toEqual(wrong('1 3/9', 'other'));
  });
  it('a 0 denominator is wrong, not a crash, and not the subtraction tag', () => {
    expect(checkWell(s, ans(1, 3, 0))).toEqual(wrong('1 3/9', 'other'));
  });
});

describe('fmix: 15/4 = 3 3/4 (want-proper)', () => {
  // the generator never emits 15/4 (quotient = remainder), but the checker must still be right on it
  const s = spec({ op: 'convert', a: { n: 15, d: 4 }, b: { n: 0, d: 4 }, form: 'mixed', fields: ['whole', 'n', 'd'], expected: { whole: 3, n: 3, d: 4 } });
  it('1 11/4 took out only one whole: a nudge, no try used', () => {
    expect(checkWell(s, ans(1, 11, 4))).toEqual(nudge('want-proper'));
    expect(checkWell(s, ans(2, 7, 4))).toEqual(nudge('want-proper'));
  });
  it('3 3/4 is correct; quotient = remainder cannot be told apart, so it is just correct', () => {
    expect(checkWell(s, ans(3, 3, 4))).toEqual(correct);
  });
});

describe('fmix: a whole result, 12/4 = 3', () => {
  const s = spec({ op: 'convert', a: { n: 12, d: 4 }, b: { n: 0, d: 4 }, form: 'mixed', fields: ['whole', 'n', 'd'], expected: { whole: 3, n: 0, d: 4 } });
  it('3 alone, or 3 0/4, is correct', () => {
    expect(checkWell(s, ans(3, null, null))).toEqual(correct);
    expect(checkWell(s, ans(3, 0, 4))).toEqual(correct);
  });
  it('2 4/4 is want-proper; 12/4 and 3/1 are want-whole', () => {
    expect(checkWell(s, ans(2, 4, 4))).toEqual(nudge('want-proper'));
    expect(checkWell(s, ans(null, 12, 4))).toEqual(nudge('want-whole'));
    expect(checkWell(s, ans(null, 3, 1))).toEqual(nudge('want-whole'));
  });
  it('0 3/4 (quotient in the numerator, remainder 0 as the whole) is the swap', () => {
    expect(checkWell(s, ans(0, 3, 4))).toEqual(wrong('3', 'swapped-quotient-remainder'));
    expect(checkWell(s, ans(null, 3, 4))).toEqual(wrong('3', 'swapped-quotient-remainder'));
  });
});

describe('fmix: 23/6 = 3 5/6', () => {
  const s = spec({ op: 'convert', a: { n: 23, d: 6 }, b: { n: 0, d: 6 }, form: 'mixed', fields: ['whole', 'n', 'd'], expected: { whole: 3, n: 5, d: 6 } });
  it('5 3/6 is the swap', () => expect(checkWell(s, ans(5, 3, 6))).toEqual(wrong('3 5/6', 'swapped-quotient-remainder')));
  it('3 5/6 is correct, 3 5/12 is wrong', () => {
    expect(checkWell(s, ans(3, 5, 6))).toEqual(correct);
    expect(checkWell(s, ans(3, 5, 12))).toEqual(wrong('3 5/6', 'other'));
  });
});

describe('fsub.1: 7/9 − 2/9 = 5/9', () => {
  const s = spec({ op: '-', a: { n: 7, d: 9 }, b: { n: 2, d: 9 }, form: 'fraction', fields: ['n', 'd'], expected: { whole: 0, n: 5, d: 9 } });
  it('5/9 is correct', () => expect(checkWell(s, ans(null, 5, 9))).toEqual(correct));
  it('5/0 (the מכנים subtracted too) is subtracted-denominators', () => {
    expect(checkWell(s, ans(null, 5, 0))).toEqual(wrong('5/9', 'subtracted-denominators'));
    expect(checkWell(s, ans(null, 0, 0))).toEqual(wrong('5/9', 'subtracted-denominators'));
    expect(checkWell(s, ans(null, null, 0))).toEqual(wrong('5/9', 'subtracted-denominators'));
  });
  it('9/9 (added instead of subtracting) is added-instead, also as 1', () => {
    expect(checkWell(s, ans(null, 9, 9))).toEqual(wrong('5/9', 'added-instead'));
    expect(checkWell(s, ans(1, null, null))).toEqual(wrong('5/9', 'added-instead'));
  });
  it('10/18 is a nudge to simplify; 5/18 is plain wrong (no added-denominators tag on subtraction)', () => {
    expect(checkWell(s, ans(null, 10, 18))).toEqual(nudge('want-reduced'));
    expect(checkWell(s, ans(null, 5, 18))).toEqual(wrong('5/9', 'other'));
  });
});

describe('fsub.1: 8/10 − 3/10 (equal forms)', () => {
  const s = spec({ op: '-', a: { n: 8, d: 10 }, b: { n: 3, d: 10 }, form: 'fraction', fields: ['n', 'd'], expected: { whole: 0, n: 5, d: 10 } });
  it('5/10 and 1/2 are correct', () => {
    expect(checkWell(s, ans(null, 5, 10))).toEqual(correct);
    expect(checkWell(s, ans(null, 1, 2))).toEqual(correct);
  });
  it('11/10 is added-instead (also as 1 1/10)', () => {
    expect(checkWell(s, ans(null, 11, 10))).toEqual(wrong('5/10', 'added-instead'));
    expect(checkWell(s, ans(1, 1, 10))).toEqual(wrong('5/10', 'added-instead'));
  });
});

describe('fsub.2: whole − fraction', () => {
  const dd = spec({ op: '-', a: { n: 6, d: 6 }, b: { n: 1, d: 6 }, form: 'fraction', fields: ['n', 'd'], expected: { whole: 0, n: 5, d: 6 } });
  const one = spec({ op: '-', a: { n: 0, d: 8 }, aWhole: 1, b: { n: 3, d: 8 }, form: 'fraction', fields: ['n', 'd'], expected: { whole: 0, n: 5, d: 8 } });
  it('6/6 − 1/6 = 5/6 and 1 − 3/8 = 5/8', () => {
    expect(checkWell(dd, ans(null, 5, 6))).toEqual(correct);
    expect(checkWell(one, ans(null, 5, 8))).toEqual(correct);
  });
  it('a 0 denominator is subtracted-denominators', () => {
    expect(checkWell(dd, ans(null, 5, 0))).toEqual(wrong('5/6', 'subtracted-denominators'));
    expect(checkWell(one, ans(null, 5, 0))).toEqual(wrong('5/8', 'subtracted-denominators'));
  });
  it('7/6 and 11/8 are added-instead', () => {
    expect(checkWell(dd, ans(null, 7, 6))).toEqual(wrong('5/6', 'added-instead'));
    expect(checkWell(one, ans(null, 11, 8))).toEqual(wrong('5/8', 'added-instead'));
    expect(checkWell(one, ans(1, 3, 8))).toEqual(wrong('5/8', 'added-instead'));
  });
  it('never tags dropped-whole on 1 − b/d (the difference is below one whole)', () => {
    expect(checkWell(one, ans(null, 3, 8))).toEqual(wrong('5/8', 'other'));
  });
});

describe('fadd.6: mixed + fraction', () => {
  const s = spec({ a: { n: 1, d: 4 }, aWhole: 1, b: { n: 2, d: 4 }, form: 'mixed', fields: ['whole', 'n', 'd'], expected: { whole: 1, n: 3, d: 4 } });
  const cross = spec({ a: { n: 3, d: 4 }, aWhole: 1, b: { n: 2, d: 4 }, form: 'mixed', fields: ['whole', 'n', 'd'], expected: { whole: 2, n: 1, d: 4 } });
  const two = spec({ a: { n: 2, d: 5 }, aWhole: 2, b: { n: 1, d: 5 }, form: 'mixed', fields: ['whole', 'n', 'd'], expected: { whole: 2, n: 3, d: 5 } });
  it('1 1/4 + 2/4 = 1 3/4; 1 3/4 + 2/4 = 2 1/4', () => {
    expect(checkWell(s, ans(1, 3, 4))).toEqual(correct);
    expect(checkWell(cross, ans(2, 1, 4))).toEqual(correct);
  });
  it('3/4 (only the fraction part) is dropped-whole, with the whole box empty or 0', () => {
    expect(checkWell(s, ans(null, 3, 4))).toEqual(wrong('1 3/4', 'dropped-whole'));
    expect(checkWell(s, ans(0, 3, 4))).toEqual(wrong('1 3/4', 'dropped-whole'));
  });
  it('crossing: 5/4 or 1 1/4 or 1/4 is dropped-whole', () => {
    expect(checkWell(cross, ans(null, 5, 4))).toEqual(wrong('2 1/4', 'dropped-whole'));
    expect(checkWell(cross, ans(1, 1, 4))).toEqual(wrong('2 1/4', 'dropped-whole'));
    expect(checkWell(cross, ans(null, 1, 4))).toEqual(wrong('2 1/4', 'dropped-whole'));
  });
  it('2 2/5 + 1/5: 3/5 and 1 3/5 are dropped-whole', () => {
    expect(checkWell(two, ans(null, 3, 5))).toEqual(wrong('2 3/5', 'dropped-whole'));
    expect(checkWell(two, ans(1, 3, 5))).toEqual(wrong('2 3/5', 'dropped-whole'));
  });
  it('added denominators (1 3/8) is checked first', () => {
    expect(checkWell(s, ans(1, 3, 8))).toEqual(wrong('1 3/4', 'added-denominators'));
  });
  it('7/4 (improper, whole 0) asks for the mixed form; 0 7/4 too', () => {
    expect(checkWell(s, ans(null, 7, 4))).toEqual(nudge('want-mixed'));
    expect(checkWell(s, ans(0, 7, 4))).toEqual(nudge('want-mixed'));
  });
  it('1 5/4 for 2 1/4 is want-proper', () => expect(checkWell(cross, ans(1, 5, 4))).toEqual(nudge('want-proper')));
  it('a whole too many is plain wrong (not dropped-whole)', () => {
    expect(checkWell(s, ans(2, 3, 4))).toEqual(wrong('1 3/4', 'other'));
  });
  it('a 0 denominator on addition is plain wrong', () => {
    expect(checkWell(s, ans(1, 3, 0))).toEqual(wrong('1 3/4', 'other'));
  });
});

describe('fadd.4: read the picture, 1/3 + 2/3 = 3/3', () => {
  const s = spec({ a: { n: 1, d: 3 }, b: { n: 2, d: 3 }, ask: 'picture', form: 'fraction-or-whole',
    fields: ['an', 'ad', 'bn', 'bd', 'n', 'd'], expected: { whole: 1, n: 0, d: 3 } });
  const right = { an: 1, ad: 3, bn: 2, bd: 3 };
  it('the addends and 3/3 (or 1) are correct', () => {
    expect(checkWell(s, ans(null, 3, 3, right))).toEqual(correct);
    expect(checkWell(s, ans(1, null, null, right))).toEqual(correct);
  });
  it('missing addends are wrong', () => {
    expect(checkWell(s, ans(null, 3, 3))).toEqual(wrong('1', 'other'));
    expect(checkWell(s, ans(null, 3, 3, { ...right, bn: null }))).toEqual(wrong('1', 'other'));
  });
  it('counting the empty parts of a bar is counted-empty', () => {
    expect(checkWell(s, ans(null, 3, 3, { ...right, an: 2 }))).toEqual(wrong('1', 'counted-empty'));
    expect(checkWell(s, ans(null, 3, 3, { ...right, bn: 1 }))).toEqual(wrong('1', 'counted-empty'));
  });
  it('counting the empty parts of a full well (0/3) is counted-empty', () => {
    expect(checkWell(s, ans(null, 0, 3, right))).toEqual(wrong('1', 'counted-empty'));
  });
  it('an addend with a 0 denominator is wrong, never a crash', () => {
    expect(checkWell(s, ans(null, 3, 3, { ...right, ad: 0 }))).toEqual(wrong('1', 'other'));
  });
  it('a wrong sum after right addends: added-denominators, else other', () => {
    expect(checkWell(s, ans(null, 3, 6, right))).toEqual(wrong('1', 'added-denominators'));
    expect(checkWell(s, ans(null, 2, 3, right))).toEqual(wrong('1', 'other'));
  });
});

describe('fadd.4: 2/7 + 3/7 = 5/7 (the addends in other terms)', () => {
  const s = spec({ a: { n: 2, d: 7 }, b: { n: 3, d: 7 }, ask: 'picture', form: 'fraction-or-whole',
    fields: ['an', 'ad', 'bn', 'bd', 'n', 'd'], expected: { whole: 0, n: 5, d: 7 } });
  const right = { an: 2, ad: 7, bn: 3, bd: 7 };
  it('right', () => expect(checkWell(s, ans(null, 5, 7, right))).toEqual(correct));
  it('an addend as 4/14 is a nudge to simplify, never wrong', () => {
    expect(checkWell(s, ans(null, 5, 7, { ...right, an: 4, ad: 14 }))).toEqual(nudge('want-reduced'));
  });
  it('the sum counted empty (2/7) is counted-empty; an addend counted empty (5/7) too', () => {
    expect(checkWell(s, ans(null, 2, 7, right))).toEqual(wrong('5/7', 'counted-empty'));
    expect(checkWell(s, ans(null, 5, 7, { ...right, an: 5 }))).toEqual(wrong('5/7', 'counted-empty'));
  });
  it('a wrong addend is reported even when the sum is right', () => {
    expect(checkWell(s, ans(null, 5, 7, { ...right, bn: 5 }))).toEqual(wrong('5/7', 'other'));
    // 4/7 is the empty part of the second bar (7 − 3)
    expect(checkWell(s, ans(null, 5, 7, { ...right, bn: 4 }))).toEqual(wrong('5/7', 'counted-empty'));
  });
});

describe('fadd.5: 13/50 + 17/50 = 30/50', () => {
  const s = spec({ a: { n: 13, d: 50 }, b: { n: 17, d: 50 }, form: 'fraction', fields: ['n', 'd'], expected: { whole: 0, n: 30, d: 50 } });
  it('30/50, 3/5, 15/25 are correct; 60/100 a nudge', () => {
    expect(checkWell(s, ans(null, 30, 50))).toEqual(correct);
    expect(checkWell(s, ans(null, 3, 5))).toEqual(correct);
    expect(checkWell(s, ans(null, 15, 25))).toEqual(correct);
    expect(checkWell(s, ans(null, 60, 100))).toEqual(nudge('want-reduced'));
  });
  it('30/100 is added-denominators', () => expect(checkWell(s, ans(null, 30, 100))).toEqual(wrong('30/50', 'added-denominators')));
});

describe('phase-1 behaviour is unchanged', () => {
  const s = spec({ a: { n: 5, d: 8 }, b: { n: 6, d: 8 }, form: 'mixed', fields: ['whole', 'n', 'd'], expected: { whole: 1, n: 3, d: 8 } });
  it('fadd.3: 3/8 is plain wrong (no dropped-whole without a mixed operand); 11/8 is want-mixed', () => {
    expect(checkWell(s, ans(null, 3, 8))).toEqual(wrong('1 3/8', 'other'));
    expect(checkWell(s, ans(null, 11, 8))).toEqual(nudge('want-mixed'));
    expect(checkWell(s, ans(0, 11, 8))).toEqual(nudge('want-mixed'));
    expect(checkWell(s, ans(1, 3, 0))).toEqual(wrong('1 3/8', 'other'));
  });
});

describe('fromMixed (fractions.ts)', () => {
  it('turns a mixed number into one fraction over its denominator', () => {
    expect(fromMixed({ whole: 1, n: 3, d: 8 })).toEqual({ n: 11, d: 8 });
    expect(fromMixed({ whole: 0, n: 5, d: 9 })).toEqual({ n: 5, d: 9 });
    expect(fromMixed({ whole: 3, n: 0, d: 4 })).toEqual({ n: 12, d: 4 });
  });
  it('rejects a 0 denominator', () => expect(() => fromMixed({ whole: 1, n: 1, d: 0 })).toThrow());
});
