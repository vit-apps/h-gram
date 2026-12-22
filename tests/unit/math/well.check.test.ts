/**
 * checkWell (M3): hand-made answers for the edge cases of the review focus and
 * gameplay §0.1 (right value in the wrong form = nudge, no try used).
 */
import { describe, expect, it } from 'vitest';
import type { Fraction, MathAnswer, WellSpec } from '../../../src/core/types';
import { checkWell } from '../../../src/math/well';

function spec(a: Fraction, b: Fraction, form: WellSpec['form'], reduce = false): WellSpec {
  const N = a.n + b.n, D = a.d;
  let expected = form === 'fraction' ? { whole: 0, n: N, d: D } : { whole: Math.floor(N / D), n: N % D, d: D };
  if (reduce && expected.n > 0) {
    let g = expected.n; let x = expected.d;
    while (x) [g, x] = [x, g % x];
    expected = { ...expected, n: expected.n / g, d: expected.d / g };
  }
  return {
    game: 'well', itemId: 'm-fadd.3', step: 'plain', seed: 0, timerKey: 'frac-add',
    a, b, sum: { n: N, d: D }, form, reduce, expected,
    fields: form === 'mixed' ? ['whole', 'n', 'd'] : ['n', 'd'],
  };
}
const ans = (whole: number | null, n: number | null, d: number | null): MathAnswer => ({ game: 'well', whole, n, d });
const correct = { verdict: 'correct' };

describe('fraction form (fadd.1): 2/8 + 3/8', () => {
  const s = spec({ n: 2, d: 8 }, { n: 3, d: 8 }, 'fraction');
  it('5/8 is correct, with the whole box empty or 0', () => {
    expect(checkWell(s, ans(null, 5, 8))).toEqual(correct);
    expect(checkWell(s, ans(0, 5, 8))).toEqual(correct);
  });
  it('5/16 is wrong: adding the denominators', () => {
    expect(checkWell(s, ans(null, 5, 16))).toEqual({ verdict: 'wrong', expected: '5/8', misconception: 'added-denominators' });
  });
  it('10/16 has the right value: a nudge to simplify, not a miss', () => {
    expect(checkWell(s, ans(null, 10, 16))).toEqual({ verdict: 'nudge', reason: 'want-reduced' });
  });
  it('other wrong values are plain wrong', () => {
    expect(checkWell(s, ans(null, 6, 8))).toEqual({ verdict: 'wrong', expected: '5/8', misconception: 'other' });
    expect(checkWell(s, ans(null, 5, 7))).toEqual({ verdict: 'wrong', expected: '5/8', misconception: 'other' });
    expect(checkWell(s, ans(1, 5, 8))).toEqual({ verdict: 'wrong', expected: '5/8', misconception: 'other' });
  });
  it('missing or impossible boxes are wrong, never a crash', () => {
    for (const a of [ans(null, null, null), ans(null, 5, null), ans(null, null, 8), ans(null, 5, 0), ans(null, -5, -8), ans(null, 2.5, 4)]) {
      expect(checkWell(s, a).verdict).toBe('wrong');
    }
    expect(checkWell(s, { game: 'compare', choice: 'left' }).verdict).toBe('wrong');
  });
});

describe('fraction form, reducible sum: 1/8 + 1/8 = 2/8', () => {
  it('reduce off: 2/8 and 1/4 are both correct (1/4 is the same value, written simpler)', () => {
    const s = spec({ n: 1, d: 8 }, { n: 1, d: 8 }, 'fraction');
    expect(checkWell(s, ans(null, 2, 8))).toEqual(correct);
    expect(checkWell(s, ans(null, 1, 4))).toEqual(correct);
    expect(checkWell(s, ans(null, 4, 16))).toEqual({ verdict: 'nudge', reason: 'want-reduced' });
  });
  it('reduce on: 2/8 → nudge "want-reduced"; 1/4 correct; the expected is 1/4', () => {
    const s = spec({ n: 1, d: 8 }, { n: 1, d: 8 }, 'fraction', true);
    expect(checkWell(s, ans(null, 2, 8))).toEqual({ verdict: 'nudge', reason: 'want-reduced' });
    expect(checkWell(s, ans(null, 1, 4))).toEqual(correct);
    expect(checkWell(s, ans(null, 3, 8))).toEqual({ verdict: 'wrong', expected: '1/4', misconception: 'other' });
  });
});

describe('fraction-or-whole (fadd.2): 3/8 + 5/8 = 8/8', () => {
  const s = spec({ n: 3, d: 8 }, { n: 5, d: 8 }, 'fraction-or-whole');
  it('8/8 and 1 are both correct', () => {
    expect(checkWell(s, ans(null, 8, 8))).toEqual(correct);
    expect(checkWell(s, ans(1, null, null))).toEqual(correct);
    expect(checkWell(s, ans(1, 0, 8))).toEqual(correct);
    expect(checkWell(s, ans(1, 0, null))).toEqual(correct);
  });
  it('4/4 and 2/2 (still a whole well) are correct; 16/16 asks to simplify', () => {
    expect(checkWell(s, ans(null, 4, 4))).toEqual(correct);
    expect(checkWell(s, ans(null, 2, 2))).toEqual(correct);
    expect(checkWell(s, ans(null, 16, 16))).toEqual({ verdict: 'nudge', reason: 'want-reduced' });
  });
  it('the expected display is "1"', () => {
    expect(s.expected).toEqual({ whole: 1, n: 0, d: 8 });
    expect(checkWell(s, ans(null, 7, 8))).toEqual({ verdict: 'wrong', expected: '1', misconception: 'other' });
  });
  it('8/16 is adding the denominators', () => {
    expect(checkWell(s, ans(null, 8, 16))).toEqual({ verdict: 'wrong', expected: '1', misconception: 'added-denominators' });
  });
  it('a sum below 1 at fadd.2 behaves like the fraction form', () => {
    const t = spec({ n: 1, d: 5 }, { n: 2, d: 5 }, 'fraction-or-whole');
    expect(checkWell(t, ans(null, 3, 5))).toEqual(correct);
    expect(checkWell(t, ans(0, 3, 5))).toEqual(correct);
    expect(checkWell(t, ans(null, 3, 10))).toEqual({ verdict: 'wrong', expected: '3/5', misconception: 'added-denominators' });
  });
});

describe('mixed form (fadd.3): 5/8 + 6/8 = 11/8 = 1 3/8', () => {
  const s = spec({ n: 5, d: 8 }, { n: 6, d: 8 }, 'mixed');
  it('1 3/8 is correct', () => {
    expect(s.expected).toEqual({ whole: 1, n: 3, d: 8 });
    expect(checkWell(s, ans(1, 3, 8))).toEqual(correct);
  });
  it('11/8 has the right value: nudge "want-mixed" (no try used)', () => {
    expect(checkWell(s, ans(null, 11, 8))).toEqual({ verdict: 'nudge', reason: 'want-mixed' });
    expect(checkWell(s, ans(0, 11, 8))).toEqual({ verdict: 'nudge', reason: 'want-mixed' });
    expect(checkWell(s, ans(null, 22, 16))).toEqual({ verdict: 'nudge', reason: 'want-mixed' });
  });
  it('1 6/16 (reduce off): the value is right, asked to simplify', () => {
    expect(checkWell(s, ans(1, 6, 16))).toEqual({ verdict: 'nudge', reason: 'want-reduced' });
  });
  it('1 11/8 (whole written but the parts not taken away) is wrong', () => {
    expect(checkWell(s, ans(1, 11, 8))).toEqual({ verdict: 'wrong', expected: '1 3/8', misconception: 'other' });
  });
  it('11/16 is adding the denominators', () => {
    expect(checkWell(s, ans(null, 11, 16))).toEqual({ verdict: 'wrong', expected: '1 3/8', misconception: 'added-denominators' });
  });
  it('other wrong answers', () => {
    expect(checkWell(s, ans(1, 4, 8)).verdict).toBe('wrong');
    expect(checkWell(s, ans(2, 3, 8)).verdict).toBe('wrong');
    expect(checkWell(s, ans(1, null, null)).verdict).toBe('wrong');
    expect(checkWell(s, ans(null, 3, 8)).verdict).toBe('wrong');
  });
  it('reduce on: 1 2/8 → want-reduced, 1 1/4 correct (5/8 + 5/8)', () => {
    const t = spec({ n: 5, d: 8 }, { n: 5, d: 8 }, 'mixed', true);
    expect(t.expected).toEqual({ whole: 1, n: 1, d: 4 });
    expect(checkWell(t, ans(1, 2, 8))).toEqual({ verdict: 'nudge', reason: 'want-reduced' });
    expect(checkWell(t, ans(1, 1, 4))).toEqual(correct);
    expect(checkWell(t, ans(null, 10, 8))).toEqual({ verdict: 'nudge', reason: 'want-mixed' });
    expect(checkWell(t, ans(1, 1, 8))).toEqual({ verdict: 'wrong', expected: '1 1/4', misconception: 'other' });
  });
  it('a mixed form whose sum is a whole number asks for the whole (want-whole)', () => {
    // not produced by fadd.3 (addends are proper, so the sum is never exactly 1 there) but the checker handles it
    const t: WellSpec = { ...spec({ n: 3, d: 4 }, { n: 1, d: 4 }, 'mixed'), expected: { whole: 1, n: 0, d: 4 } };
    expect(checkWell(t, ans(1, null, null))).toEqual(correct);
    expect(checkWell(t, ans(null, 4, 4))).toEqual({ verdict: 'nudge', reason: 'want-whole' });
  });
});

describe('leading zeros and empty whole box', () => {
  it('a typed leading 0 is just the number (the keypad parses "05" as 5)', () => {
    const s = spec({ n: 2, d: 8 }, { n: 3, d: 8 }, 'fraction');
    expect(checkWell(s, ans(0, 5, 8))).toEqual(correct);
  });
});

describe('exhaustive soundness: the verdict follows the value (BigInt oracle)', () => {
  // every answer whole 0..2 (or empty), n 0..20 (or empty), d 1..20 (or empty) against sums of every level shape
  const shapes: [Fraction, Fraction, WellSpec['form']][] = [
    [{ n: 2, d: 8 }, { n: 3, d: 8 }, 'fraction'],
    [{ n: 1, d: 6 }, { n: 2, d: 6 }, 'fraction'],
    [{ n: 1, d: 3 }, { n: 1, d: 3 }, 'fraction-or-whole'],
    [{ n: 4, d: 10 }, { n: 6, d: 10 }, 'fraction-or-whole'],
    [{ n: 1, d: 2 }, { n: 1, d: 2 }, 'fraction-or-whole'],
    [{ n: 5, d: 8 }, { n: 6, d: 8 }, 'mixed'],
    [{ n: 4, d: 6 }, { n: 5, d: 6 }, 'mixed'],
    [{ n: 9, d: 10 }, { n: 9, d: 10 }, 'mixed'],
  ];
  const opt = (lo: number, hi: number) => [null, ...Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)];
  for (const [a, b, form] of shapes) {
    for (const reduce of [false, true]) {
      it(`${a.n}/${a.d} + ${b.n}/${b.d}, ${form}, reduce ${reduce}`, () => {
        const s = spec(a, b, form, reduce);
        const N = BigInt(a.n + b.n), D = BigInt(a.d);
        let right = 0;
        for (const w of opt(0, 2)) for (const n of opt(0, 20)) for (const d of opt(1, 20)) {
          const c = checkWell(s, ans(w, n, d));
          // oracle: is the entry a well-formed number, and does its value equal N/D?
          const wellFormed = d === null ? (n === null || n === 0) && w !== null : n !== null;
          if (!wellFormed) { expect(c.verdict, `${w} ${n}/${d}`).toBe('wrong'); continue; }
          const W = BigInt(w ?? 0), Nn = BigInt(n ?? 0), Dd = BigInt(d ?? 1);
          const equal = (W * Dd + Nn) * D === N * Dd;
          if (equal) {
            right++;
            expect(c.verdict, `${w} ${n}/${d}`).not.toBe('wrong');
          } else {
            expect(c.verdict, `${w} ${n}/${d}`).toBe('wrong');
          }
        }
        expect(right).toBeGreaterThan(0);
        // the canonical expected is always plainly correct
        const e = s.expected;
        expect(checkWell(s, ans(e.whole || null, e.n || null, e.n ? e.d : null))).toEqual(correct);
      });
    }
  }
});
