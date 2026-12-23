/**
 * Fraction comparison (מי גדול יותר?), M3. Property tests over ≥ 2,000 seeds per
 * level × step, plus the recovery variant, against an independent BigInt
 * cross-multiplication oracle. Level expectations are written out here from the
 * ladder (design/specs/math-ladders.md, gameplay §1), not read from the code.
 */
import { describe, expect, it } from 'vitest';
import type { CompareSpec, Fraction, MathExerciseRef, MathStep } from '../../../src/core/types';
import { checkCompare, CMP_LEVEL_PARAMS, genCompare } from '../../../src/math/compare';
import type { LevelDef } from '../../../src/math/ladders';
import { MATH_LEVELS } from '../../../src/math/ladders';

const SEEDS = 2000;
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];

const def = (n: number): LevelDef => ({ id: `cmp.${n}`, skill: 'cmp', order: n - 1, biome: 'wells' });
const ref = (n: number, seed: number, step: MathStep = 'plain', variant?: 'recovery'): MathExerciseRef =>
  ({ itemId: `m-cmp.${n}`, step, seed, ...(variant ? { variant } : {}) });

/** Oracle: sign of a − b by BigInt cross-multiplication. */
function oracle(l: Fraction, r: Fraction): 'left' | 'right' | 'equal' {
  const x = BigInt(l.n) * BigInt(r.d) - BigInt(r.n) * BigInt(l.d);
  return x > 0n ? 'left' : x < 0n ? 'right' : 'equal';
}

type Rel = 'same-d' | 'same-n' | 'related' | 'identical';
function relation(s: CompareSpec): Rel | 'none' {
  const { left: l, right: r } = s;
  if (l.n === r.n && l.d === r.d) return 'identical';
  if (l.d === r.d) return 'same-d';
  if (l.n === r.n) return 'same-n';
  const big = Math.max(l.d, r.d), small = Math.min(l.d, r.d);
  if (big % small === 0) return 'related';
  return 'none';
}

interface LevelExpect { view: CompareSpec['view']; rels: Rel[]; maxD: number; equalMin: number; equalMax: number }
const EXPECT: Record<number, LevelExpect> = {
  1: { view: 'picture', rels: ['same-d', 'identical'], maxD: 10, equalMin: 0.1, equalMax: 0.2 },
  2: { view: 'picture', rels: ['same-n', 'identical'], maxD: 10, equalMin: 0.1, equalMax: 0.2 },
  3: { view: 'picture+symbols', rels: ['related'], maxD: 10, equalMin: 0.15, equalMax: 0.3 },
  4: { view: 'symbols', rels: ['same-d', 'same-n', 'related', 'identical'], maxD: 10, equalMin: 0.1, equalMax: 0.25 },
};

/** cmp.1–cmp.4 are compare levels (cmp.8 is the separate 'order' game); anything else fails the test loudly. */
function gen(n: number, seed: number, step: MathStep = 'plain', variant?: 'recovery'): CompareSpec {
  const s = genCompare(ref(n, seed, step, variant), def(n));
  if (s.game !== 'compare') throw new Error(`cmp.${n} generated a '${s.game}' spec, expected 'compare'`);
  return s;
}

describe('the cmp ladder parameters', () => {
  it('cover cmp.1 … cmp.4 (phase 2 appends cmp.5+, tested in compare-p2 / order), and exactly the ladder', () => {
    expect(Object.keys(CMP_LEVEL_PARAMS).sort().slice(0, 4)).toEqual(['cmp.1', 'cmp.2', 'cmp.3', 'cmp.4']);
    expect(Object.keys(CMP_LEVEL_PARAMS).sort()).toEqual(MATH_LEVELS.cmp.map((d) => d.id).sort());
  });
  it('every cmp level in MATH_LEVELS has parameters (once M1 fills the ladder)', () => {
    for (const d of MATH_LEVELS.cmp) expect(CMP_LEVEL_PARAMS[d.id], d.id).toBeDefined();
  });
  it('throws a clear error for an unknown level or a wrong skill', () => {
    expect(() => genCompare(ref(9, 1), def(9))).toThrow(/cmp\.9/);
    expect(() => genCompare(ref(1, 1), { ...def(1), skill: 'add' })).toThrow();
  });
});

for (const lv of [1, 2, 3, 4]) {
  const ex = EXPECT[lv]!;
  describe(`cmp.${lv} (${ex.view})`, () => {
    for (const step of STEPS) {
      it(`${SEEDS} seeds at ${step}: oracle answer, relation, range, view, base fields`, () => {
        let equal = 0;
        let leftWins = 0, unequal = 0;
        const pairs = new Set<string>();
        for (let seed = 0; seed < SEEDS; seed++) {
          const s = gen(lv, seed, step);
          expect(s.game).toBe('compare');
          expect(s.itemId).toBe(`m-cmp.${lv}`);
          expect(s.step).toBe(step);
          expect(s.seed).toBe(seed);
          expect(s.variant).toBeUndefined();
          expect(s.timerKey).toBe('frac-compare');
          expect(s.view).toBe(ex.view);
          for (const f of [s.left, s.right]) {
            expect(Number.isInteger(f.n) && Number.isInteger(f.d)).toBe(true);
            expect(f.n).toBeGreaterThanOrEqual(1);       // never 0/d
            expect(f.n).toBeLessThan(f.d);               // proper fractions only
            expect(f.d).toBeGreaterThanOrEqual(2);
            expect(f.d).toBeLessThanOrEqual(ex.maxD);
          }
          expect(s.answer).toBe(oracle(s.left, s.right));
          const rel = relation(s);
          expect(ex.rels, `${s.left.n}/${s.left.d} vs ${s.right.n}/${s.right.d}`).toContain(rel);
          if (s.answer === 'equal') equal++;
          else { unequal++; if (s.answer === 'left') leftWins++; }
          pairs.add(`${s.left.n}/${s.left.d}|${s.right.n}/${s.right.d}`);
        }
        expect(equal / SEEDS).toBeGreaterThanOrEqual(ex.equalMin);
        expect(equal / SEEDS).toBeLessThanOrEqual(ex.equalMax);
        // the bigger one is on either side about equally often
        expect(leftWins / unequal).toBeGreaterThan(0.42);
        expect(leftWins / unequal).toBeLessThan(0.58);
        // real variety
        expect(pairs.size).toBeGreaterThan(lv === 3 ? 120 : 150);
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

    it('recovery: one level easier (cmp.1 stays), guided, small bars (≤ 6), never "equal", keyed by the item', () => {
      const lower = EXPECT[Math.max(1, lv - 1)]!;
      for (const step of STEPS) {
        for (let seed = 0; seed < SEEDS; seed++) {
          const s = gen(lv, seed, step, 'recovery');
          expect(s.itemId).toBe(`m-cmp.${lv}`);
          expect(s.variant).toBe('recovery');
          expect(s.step).toBe('guided');
          expect(s.view).toBe(lower.view);
          expect(s.view).not.toBe('symbols');
          expect(s.answer).not.toBe('equal');
          expect(s.answer).toBe(oracle(s.left, s.right));
          for (const f of [s.left, s.right]) {
            expect(f.d).toBeLessThanOrEqual(6);
            expect(f.n).toBeGreaterThanOrEqual(1);
            expect(f.n).toBeLessThan(f.d);
          }
          expect(lower.rels).toContain(relation(s));
        }
      }
    });
  });
}

describe('level-specific pedagogy', () => {
  it('cmp.1 uses every denominator 2..10', () => {
    const ds = new Set<number>();
    for (let seed = 0; seed < SEEDS; seed++) ds.add(gen(1, seed).left.d);
    expect([...ds].sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('cmp.2 mixes unit fractions (1/3 vs 1/5) and non-unit ones (2/3 vs 2/7)', () => {
    let unit = 0, nonUnit = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = gen(2, seed);
      if (s.answer === 'equal') continue;
      if (s.left.n === 1) unit++; else nonUnit++;
    }
    expect(unit / (unit + nonUnit)).toBeGreaterThan(0.3);
    expect(nonUnit / (unit + nonUnit)).toBeGreaterThan(0.3);
  });

  it('cmp.2: the bigger denominator is always the smaller fraction (the misconception never pays)', () => {
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = gen(2, seed);
      if (s.answer === 'equal') continue;
      const biggerD = s.left.d > s.right.d ? 'left' : 'right';
      expect(s.answer).not.toBe(biggerD);
    }
  });

  for (const lv of [3, 4]) {
    it(`cmp.${lv}: "bigger numbers = bigger fraction" is often wrong (traps like 3/4 vs 5/8) but not always`, () => {
      let trap = 0, other = 0;
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(lv, seed);
        if (s.answer === 'equal' || relation(s) !== 'related') continue;
        const { left: l, right: r } = s;
        // the side whose numerator AND denominator are both larger
        const bigNums = l.n > r.n && l.d > r.d ? 'left' : r.n > l.n && r.d > l.d ? 'right' : null;
        if (bigNums && bigNums !== s.answer) trap++; else other++;
      }
      const share = trap / (trap + other);
      expect(share).toBeGreaterThan(0.3);
      expect(share).toBeLessThan(0.7);
    });
  }

  it('cmp.3 equal pairs are true equivalents with different denominators (2/4 = 1/2), never identical', () => {
    let seen = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = gen(3, seed);
      if (s.answer !== 'equal') continue;
      seen++;
      expect(s.left.d).not.toBe(s.right.d);
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('cmp.4 mixes all three relations', () => {
    const rels = new Map<string, number>();
    for (let seed = 0; seed < SEEDS; seed++) {
      const r = relation(gen(4, seed));
      rels.set(r, (rels.get(r) ?? 0) + 1);
    }
    for (const r of ['same-d', 'same-n', 'related']) expect(rels.get(r) ?? 0, r).toBeGreaterThan(SEEDS * 0.15);
  });
});

describe('checkCompare', () => {
  const mk = (left: Fraction, right: Fraction, view: CompareSpec['view'] = 'symbols'): CompareSpec => ({
    game: 'compare', itemId: 'm-cmp.4', step: 'plain', seed: 0, timerKey: 'frac-compare',
    left, right, view, answer: oracle(left, right),
  });

  it('the oracle choice is correct and the two others are wrong, over generated specs', () => {
    for (const lv of [1, 2, 3, 4]) {
      for (let seed = 0; seed < 500; seed++) {
        const s = gen(lv, seed);
        for (const choice of ['left', 'right', 'equal'] as const) {
          const c = checkCompare(s, { game: 'compare', choice });
          if (choice === oracle(s.left, s.right)) expect(c).toEqual({ verdict: 'correct' });
          else {
            expect(c.verdict).toBe('wrong');
            if (c.verdict === 'wrong') expect(c.expected).not.toMatch(/[A-Za-z]/);
          }
        }
      }
    }
  });

  it('3/4 vs 5/8: picking 5/8 is "bigger denominator means bigger fraction"', () => {
    const s = mk({ n: 3, d: 4 }, { n: 5, d: 8 });
    expect(checkCompare(s, { game: 'compare', choice: 'left' })).toEqual({ verdict: 'correct' });
    expect(checkCompare(s, { game: 'compare', choice: 'right' }))
      .toEqual({ verdict: 'wrong', expected: '3/4 > 5/8', misconception: 'bigger-denominator-bigger' });
    expect(checkCompare(s, { game: 'compare', choice: 'equal' }))
      .toEqual({ verdict: 'wrong', expected: '3/4 > 5/8', misconception: 'other' });
  });

  it('1/3 vs 1/5 (same numerator): picking 1/5 is the denominator misconception', () => {
    const s = mk({ n: 1, d: 3 }, { n: 1, d: 5 }, 'picture');
    expect(checkCompare(s, { game: 'compare', choice: 'right' }))
      .toEqual({ verdict: 'wrong', expected: '1/3 > 1/5', misconception: 'bigger-denominator-bigger' });
  });

  it('2/4 vs 1/2 is equal; choosing a side is wrong, and picking 2/4 is the denominator misconception', () => {
    const s = mk({ n: 2, d: 4 }, { n: 1, d: 2 });
    expect(s.answer).toBe('equal');
    expect(checkCompare(s, { game: 'compare', choice: 'equal' })).toEqual({ verdict: 'correct' });
    expect(checkCompare(s, { game: 'compare', choice: 'left' }))
      .toEqual({ verdict: 'wrong', expected: '2/4 = 1/2', misconception: 'bigger-denominator-bigger' });
    expect(checkCompare(s, { game: 'compare', choice: 'right' }))
      .toEqual({ verdict: 'wrong', expected: '2/4 = 1/2', misconception: 'other' });
  });

  it('same denominator 2/7 vs 5/7: a wrong pick is "other"', () => {
    const s = mk({ n: 2, d: 7 }, { n: 5, d: 7 });
    expect(checkCompare(s, { game: 'compare', choice: 'left' }))
      .toEqual({ verdict: 'wrong', expected: '2/7 < 5/7', misconception: 'other' });
  });

  it('the expected string is LTR in visual order (left fraction first)', () => {
    expect((checkCompare(mk({ n: 1, d: 8 }, { n: 1, d: 2 }), { game: 'compare', choice: 'left' }) as { expected: string }).expected)
      .toBe('1/8 < 1/2');
  });

  it('judges by the fractions, not by a stale answer field', () => {
    const s = { ...mk({ n: 3, d: 4 }, { n: 5, d: 8 }), answer: 'right' as const };
    expect(checkCompare(s, { game: 'compare', choice: 'left' })).toEqual({ verdict: 'correct' });
  });

  it('an answer for another game is wrong, never a crash', () => {
    const s = mk({ n: 3, d: 4 }, { n: 5, d: 8 });
    expect(checkCompare(s, { game: 'fact', value: 3 }).verdict).toBe('wrong');
    expect(checkCompare(s, { game: 'compare', choice: 'up' as never }).verdict).toBe('wrong');
  });
});
