/**
 * Fraction helpers (M3). Every function is checked exhaustively over a range
 * against an independent oracle: BigInt cross-multiplication, trial-division
 * gcd and BigInt integer division. The oracle never calls src/math.
 */
import { describe, expect, it } from 'vitest';
import {
  cmpFrac, fracEquals, formatFraction, formatMixed, gcd, isReduced, reduce, rngForRef, toMixed,
} from '../../../src/math/fractions';

/** Oracle: the largest k dividing both, by trial (gcd(0, 0) = 0). */
function gcdOracle(a: number, b: number): number {
  a = Math.abs(a); b = Math.abs(b);
  if (a === 0) return b;
  if (b === 0) return a;
  for (let k = Math.min(a, b); k >= 1; k--) if (a % k === 0 && b % k === 0) return k;
  return 1;
}
const sign = (x: bigint): -1 | 0 | 1 => (x > 0n ? 1 : x < 0n ? -1 : 0);

describe('gcd', () => {
  it('matches trial division for 0..60 × 0..60', () => {
    for (let a = 0; a <= 60; a++) for (let b = 0; b <= 60; b++) expect(gcd(a, b), `${a},${b}`).toBe(gcdOracle(a, b));
  });
  it('is symmetric and ignores sign', () => {
    expect(gcd(-12, 18)).toBe(6);
    expect(gcd(12, -18)).toBe(6);
    expect(gcd(18, 12)).toBe(6);
    expect(gcd(0, 0)).toBe(0);
    expect(gcd(7, 0)).toBe(7);
  });
  it('rejects non-integers', () => {
    expect(() => gcd(1.5, 3)).toThrow();
    expect(() => gcd(Number.NaN, 3)).toThrow();
  });
});

describe('reduce', () => {
  it('gives the lowest terms with the same value, for n 0..40, d 1..40', () => {
    for (let d = 1; d <= 40; d++) {
      for (let n = 0; n <= 40; n++) {
        const r = reduce({ n, d });
        const g = gcdOracle(n, d);
        if (n === 0) expect(r).toEqual({ n: 0, d: 1 });
        else expect(r).toEqual({ n: n / g, d: d / g });
        // same value (BigInt cross-multiplication)
        expect(BigInt(r.n) * BigInt(d)).toBe(BigInt(n) * BigInt(r.d));
        expect(gcdOracle(r.n, r.d)).toBe(1);
      }
    }
  });
  it('classic cases', () => {
    expect(reduce({ n: 2, d: 8 })).toEqual({ n: 1, d: 4 });
    expect(reduce({ n: 8, d: 8 })).toEqual({ n: 1, d: 1 });
    expect(reduce({ n: 6, d: 16 })).toEqual({ n: 3, d: 8 });
    expect(reduce({ n: 3, d: 8 })).toEqual({ n: 3, d: 8 });
  });
  it('does not mutate its input', () => {
    const f = { n: 4, d: 6 };
    reduce(f);
    expect(f).toEqual({ n: 4, d: 6 });
  });
  it('rejects a zero, negative or non-integer denominator and a negative numerator', () => {
    expect(() => reduce({ n: 1, d: 0 })).toThrow();
    expect(() => reduce({ n: 1, d: -4 })).toThrow();
    expect(() => reduce({ n: 1.5, d: 4 })).toThrow();
    expect(() => reduce({ n: -1, d: 4 })).toThrow();
  });
});

describe('isReduced', () => {
  it('matches the oracle gcd = 1 (0/d counts as reduced only as 0/1)', () => {
    for (let d = 1; d <= 30; d++) for (let n = 1; n <= 30; n++) expect(isReduced({ n, d })).toBe(gcdOracle(n, d) === 1);
    expect(isReduced({ n: 0, d: 1 })).toBe(true);
    expect(isReduced({ n: 0, d: 8 })).toBe(false);
  });
});

describe('toMixed', () => {
  it('whole + n/d with 0 ≤ n < d and the same value, denominator kept (not reduced)', () => {
    for (let d = 1; d <= 24; d++) {
      for (let n = 0; n <= 60; n++) {
        const m = toMixed({ n, d });
        const W = BigInt(n) / BigInt(d);
        const R = BigInt(n) % BigInt(d);
        expect(m).toEqual({ whole: Number(W), n: Number(R), d });
        expect(m.n).toBeGreaterThanOrEqual(0);
        expect(m.n).toBeLessThan(d);
        expect(BigInt(m.whole) * BigInt(d) + BigInt(m.n)).toBe(BigInt(n));
      }
    }
  });
  it('edge answers from the review focus', () => {
    expect(toMixed({ n: 8, d: 8 })).toEqual({ whole: 1, n: 0, d: 8 });
    expect(toMixed({ n: 11, d: 8 })).toEqual({ whole: 1, n: 3, d: 8 });
    expect(toMixed({ n: 5, d: 8 })).toEqual({ whole: 0, n: 5, d: 8 });
    expect(toMixed({ n: 0, d: 8 })).toEqual({ whole: 0, n: 0, d: 8 });
  });
  it('rejects a bad denominator', () => {
    expect(() => toMixed({ n: 3, d: 0 })).toThrow();
  });
});

describe('cmpFrac', () => {
  it('equals the sign of the BigInt cross product for all n 0..14, d 1..14 pairs', () => {
    const fr: { n: number; d: number }[] = [];
    for (let d = 1; d <= 14; d++) for (let n = 0; n <= 14; n++) fr.push({ n, d });
    for (const a of fr) {
      for (const b of fr) {
        const want = sign(BigInt(a.n) * BigInt(b.d) - BigInt(b.n) * BigInt(a.d));
        expect(cmpFrac(a, b), `${a.n}/${a.d} ? ${b.n}/${b.d}`).toBe(want);
        expect(fracEquals(a, b)).toBe(want === 0);
      }
    }
  });
  it('classic comparisons', () => {
    expect(cmpFrac({ n: 3, d: 4 }, { n: 5, d: 8 })).toBe(1);
    expect(cmpFrac({ n: 2, d: 4 }, { n: 1, d: 2 })).toBe(0);
    expect(cmpFrac({ n: 1, d: 5 }, { n: 1, d: 3 })).toBe(-1);
  });
  it('is antisymmetric', () => {
    for (let i = 0; i < 300; i++) {
      const a = { n: i % 13, d: 1 + (i % 11) };
      const b = { n: (i * 7) % 13, d: 1 + ((i * 3) % 11) };
      expect(cmpFrac(a, b)).toBe(-cmpFrac(b, a) || 0);
    }
  });
  it('rejects a zero denominator', () => {
    expect(() => cmpFrac({ n: 1, d: 0 }, { n: 1, d: 2 })).toThrow();
  });
});

describe('formatting (LTR display strings)', () => {
  it('fractions and mixed numbers', () => {
    expect(formatFraction({ n: 3, d: 8 })).toBe('3/8');
    expect(formatMixed({ whole: 1, n: 3, d: 8 })).toBe('1 3/8');
    expect(formatMixed({ whole: 0, n: 5, d: 8 })).toBe('5/8');
    expect(formatMixed({ whole: 1, n: 0, d: 8 })).toBe('1');
    expect(formatMixed({ whole: 0, n: 0, d: 8 })).toBe('0');
  });
  it('never contains Latin letters', () => {
    for (let w = 0; w < 3; w++) for (let n = 0; n < 9; n++) expect(formatMixed({ whole: w, n, d: 9 })).not.toMatch(/[A-Za-z]/);
  });
});

describe('rngForRef', () => {
  it('is deterministic per ref and differs across seeds, steps and variants', () => {
    const r = (ref: Parameters<typeof rngForRef>[0]) => {
      const g = rngForRef(ref);
      return [g.next(), g.next(), g.next()];
    };
    const base = { itemId: 'm-cmp.1' as const, step: 'guided' as const, seed: 42 };
    expect(r(base)).toEqual(r({ ...base }));
    expect(r(base)).not.toEqual(r({ ...base, seed: 43 }));
    expect(r(base)).not.toEqual(r({ ...base, step: 'plain' }));
    expect(r(base)).not.toEqual(r({ ...base, variant: 'recovery' }));
    expect(r(base)).not.toEqual(r({ ...base, itemId: 'm-cmp.2' }));
  });
});
