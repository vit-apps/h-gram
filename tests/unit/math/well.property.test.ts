/**
 * Same-denominator addition (מילוי הבאר), M3: generator properties over ≥ 2,000
 * seeds per level × step (+ recovery), against an independent BigInt oracle.
 * Level expectations are written out from the ladder, not read from the code.
 */
import { describe, expect, it } from 'vitest';
import type { MathExerciseRef, MathStep, MixedNumber, WellSpec } from '../../../src/core/types';
import type { LevelDef } from '../../../src/math/ladders';
import { MATH_LEVELS } from '../../../src/math/ladders';
import { checkWell, FADD_LEVEL_PARAMS, genWell } from '../../../src/math/well';

const SEEDS = 2000;
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];
const def = (n: number): LevelDef => ({ id: `fadd.${n}`, skill: 'fadd', order: n - 1, biome: 'wells' });
const ref = (n: number, seed: number, step: MathStep = 'plain', variant?: 'recovery'): MathExerciseRef =>
  ({ itemId: `m-fadd.${n}`, step, seed, ...(variant ? { variant } : {}) });
const gen = (n: number, seed: number, step: MathStep = 'plain', variant?: 'recovery') => genWell(ref(n, seed, step, variant), def(n));

/** Oracle: the mixed form of N/D with BigInt division; fraction part reduced when asked (trial-division gcd). */
function oracleMixed(N: number, D: number, reduce: boolean): MixedNumber {
  const whole = Number(BigInt(N) / BigInt(D));
  let n = Number(BigInt(N) % BigInt(D));
  let d = D;
  if (reduce && n > 0) {
    for (let k = n; k >= 2; k--) if (n % k === 0 && d % k === 0) { n /= k; d /= k; break; }
  }
  return { whole, n, d };
}

interface LevelExpect {
  form: WellSpec['form']; fields: WellSpec['fields'];
  /** relation of the raw sum to 1 */
  sum: 'lt1' | 'le1' | 'gt1'; maxD: number; minD: number;
}
const EXPECT: Record<number, LevelExpect> = {
  1: { form: 'fraction', fields: ['n', 'd'], sum: 'lt1', minD: 3, maxD: 10 },
  2: { form: 'fraction-or-whole', fields: ['n', 'd'], sum: 'le1', minD: 2, maxD: 10 },
  3: { form: 'mixed', fields: ['whole', 'n', 'd'], sum: 'gt1', minD: 3, maxD: 10 },
};

describe('the fadd ladder parameters', () => {
  it('cover fadd.1 … fadd.3 (phase 2 appends fadd.4+, tested in well-p2), and exactly the ladder', () => {
    expect(Object.keys(FADD_LEVEL_PARAMS).sort().slice(0, 3)).toEqual(['fadd.1', 'fadd.2', 'fadd.3']);
    expect(Object.keys(FADD_LEVEL_PARAMS).sort()).toEqual(MATH_LEVELS.fadd.map((d) => d.id).sort());
  });
  it('every fadd level in MATH_LEVELS has parameters (once M1 fills the ladder)', () => {
    for (const d of MATH_LEVELS.fadd) expect(FADD_LEVEL_PARAMS[d.id], d.id).toBeDefined();
  });
  it('throws a clear error for an unknown level or a wrong skill', () => {
    expect(() => genWell(ref(7, 1), def(7))).toThrow(/fadd\.7/);
    expect(() => genWell(ref(1, 1), { ...def(1), skill: 'cmp' })).toThrow();
  });
});

for (const lv of [1, 2, 3]) {
  const ex = EXPECT[lv]!;
  describe(`fadd.${lv} (${ex.form})`, () => {
    for (const step of STEPS) {
      it(`${SEEDS} seeds at ${step}: same denominator, raw sum, oracle expected, range, form`, () => {
        let exactlyOne = 0;
        const pairs = new Set<string>();
        const ds = new Set<number>();
        for (let seed = 0; seed < SEEDS; seed++) {
          const s = gen(lv, seed, step);
          expect(s.game).toBe('well');
          expect(s.itemId).toBe(`m-fadd.${lv}`);
          expect(s.step).toBe(step);
          expect(s.seed).toBe(seed);
          expect(s.variant).toBeUndefined();
          expect(s.timerKey).toBe('frac-add');
          expect(s.form).toBe(ex.form);
          expect(s.fields).toEqual(ex.fields);
          expect(s.reduce).toBe(false);
          // same denominator, proper non-zero addends (מחוברים)
          expect(s.a.d).toBe(s.b.d);
          const D = s.a.d;
          ds.add(D);
          expect(D).toBeGreaterThanOrEqual(ex.minD);
          expect(D).toBeLessThanOrEqual(ex.maxD);
          for (const f of [s.a, s.b]) {
            expect(Number.isInteger(f.n)).toBe(true);
            expect(f.n).toBeGreaterThanOrEqual(1);
            expect(f.n).toBeLessThan(D);
          }
          // sum is RAW: numerators added, denominator kept
          expect(s.sum).toEqual({ n: s.a.n + s.b.n, d: D });
          const N = s.a.n + s.b.n;
          if (ex.sum === 'lt1') expect(N).toBeLessThan(D);
          if (ex.sum === 'le1') expect(N).toBeLessThanOrEqual(D);
          if (ex.sum === 'gt1') expect(N).toBeGreaterThan(D);
          if (N === D) exactlyOne++;
          // expected: the oracle's value in the asked form
          const m = oracleMixed(N, D, s.reduce);
          if (ex.form === 'fraction') expect(s.expected).toEqual({ whole: 0, n: N, d: D });
          else expect(s.expected).toEqual(m);
          // value check by BigInt: whole·d + n over d equals N/D
          const e = s.expected;
          expect(BigInt(e.whole * e.d + e.n) * BigInt(D)).toBe(BigInt(N) * BigInt(e.d));
          expect(e.n).toBeLessThan(e.d);
          pairs.add(`${s.a.n}+${s.b.n}/${D}`);
        }
        if (lv === 2) {
          expect(exactlyOne / SEEDS).toBeGreaterThan(0.2);
          expect(exactlyOne / SEEDS).toBeLessThan(0.4);
        } else expect(exactlyOne).toBe(0);
        expect(pairs.size).toBeGreaterThan(80);
        for (let d = ex.minD; d <= ex.maxD; d++) expect(ds.has(d), `d=${d}`).toBe(true);
      });
    }

    it('is deterministic: the same ref gives a deep-equal spec', () => {
      for (let seed = 0; seed < 300; seed++) {
        for (const step of STEPS) {
          expect(gen(lv, seed, step)).toEqual(gen(lv, seed, step));
          expect(gen(lv, seed, step, 'recovery')).toEqual(gen(lv, seed, step, 'recovery'));
        }
      }
    });

    it('recovery: one level easier (fadd.1 stays), guided, small wells (≤ 6 parts), keyed by the item', () => {
      const lower = EXPECT[Math.max(1, lv - 1)]!;
      for (const step of STEPS) {
        for (let seed = 0; seed < SEEDS; seed++) {
          const s = gen(lv, seed, step, 'recovery');
          expect(s.itemId).toBe(`m-fadd.${lv}`);
          expect(s.variant).toBe('recovery');
          expect(s.step).toBe('guided');
          expect(s.form).toBe(lower.form);
          expect(s.fields).toEqual(lower.fields);
          expect(s.a.d).toBe(s.b.d);
          expect(s.a.d).toBeLessThanOrEqual(6);
          expect(s.a.d).toBeGreaterThanOrEqual(lower.minD);
          const N = s.a.n + s.b.n;
          expect(s.sum).toEqual({ n: N, d: s.a.d });
          if (lower.sum === 'lt1') expect(N).toBeLessThan(s.a.d);
          if (lower.sum === 'le1') expect(N).toBeLessThanOrEqual(s.a.d);
          if (lower.sum === 'gt1') expect(N).toBeGreaterThan(s.a.d);
          expect(checkWell(s, { game: 'well', whole: s.expected.whole || null, n: s.expected.n || null, d: s.expected.n ? s.expected.d : null }))
            .toEqual({ verdict: 'correct' });
        }
      }
    });
  });
}

describe('checker properties over generated specs', () => {
  const ans = (whole: number | null, n: number | null, d: number | null) => ({ game: 'well' as const, whole, n, d });

  for (const lv of [1, 2, 3]) {
    it(`fadd.${lv}: canonical answer correct; added denominators wrong with the misconception; off-by-one wrong`, () => {
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(lv, seed);
        const e = s.expected;
        const N = s.sum.n, D = s.sum.d;
        // canonical (whole box left empty when 0)
        expect(checkWell(s, ans(e.whole || null, e.n || null, e.n ? e.d : null))).toEqual({ verdict: 'correct' });
        // adding the denominators (מונה + מונה, מכנה + מכנה)
        const c = checkWell(s, ans(null, N, 2 * D));
        expect(c.verdict).toBe('wrong');
        if (c.verdict === 'wrong') expect(c.misconception).toBe('added-denominators');
        // numerator off by one
        expect(checkWell(s, ans(e.whole || null, e.n + 1, e.d)).verdict).toBe('wrong');
        if (e.n > 1) expect(checkWell(s, ans(e.whole || null, e.n - 1, e.d)).verdict).toBe('wrong');
        // the raw improper sum: correct below/at 1, a nudge (no try used) when a mixed number is asked
        const raw = checkWell(s, ans(null, N, D));
        if (lv === 3) expect(raw).toEqual({ verdict: 'nudge', reason: 'want-mixed' });
        else expect(raw).toEqual({ verdict: 'correct' });
        // an expanded equivalent (×2): the value is right, ask to simplify, never "wrong"
        const big = lv === 3 ? ans(e.whole, e.n * 2, e.d * 2) : ans(null, N * 2, D * 2);
        expect(checkWell(s, big)).toEqual({ verdict: 'nudge', reason: 'want-reduced' });
      }
    });
  }

  it('the expected string is the oracle in LTR display form', () => {
    for (let seed = 0; seed < 500; seed++) {
      for (const lv of [1, 2, 3]) {
        const s = gen(lv, seed);
        const c = checkWell(s, ans(null, 0, 1));
        expect(c.verdict).toBe('wrong');
        if (c.verdict !== 'wrong') continue;
        const e = s.expected;
        const want = e.n === 0 ? String(e.whole) : e.whole === 0 ? `${e.n}/${e.d}` : `${e.whole} ${e.n}/${e.d}`;
        expect(c.expected).toBe(want);
      }
    }
  });
});
