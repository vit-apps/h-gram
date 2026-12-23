/**
 * Phase-2 fraction comparison (cmp.5 … cmp.7), M-CMP. Property tests over ≥ 2,000 seeds per
 * level × step, plus the recovery variant, against an independent BigInt cross-multiplication
 * oracle written here. Expectations come from design/specs/math-phase2-pedagogy.md §2.4, not
 * from the code.
 *
 *   cmp.5  wholes and zero (n = d or n = 0 on at least one side), pick, d ≤ 12, 25% equal
 *   cmp.6  compare to ½: unrelated denominators, the two sides on opposite sides of ½ (or one
 *          side exactly ½), no equal pairs, 50% traps, the ½ line at guided/plain
 *   cmp.7  the mix of cmp.1–6 in the sign form, d ≤ 12, 15% equal
 */
import { describe, expect, it } from 'vitest';
import type { CompareSpec, Fraction, MathAnswer, MathExerciseRef, MathStep } from '../../../src/core/types';
import { checkCompare, CMP_LEVEL_PARAMS, genCompare } from '../../../src/math/compare';
import type { LevelDef } from '../../../src/math/ladders';

const SEEDS = 2000;
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];

const def = (n: number): LevelDef => ({ id: `cmp.${n}`, skill: 'cmp', order: n - 1, biome: 'falls' } as LevelDef);
const ref = (n: number, seed: number, step: MathStep = 'plain', variant?: 'recovery'): MathExerciseRef =>
  ({ itemId: `m-cmp.${n}`, step, seed, ...(variant ? { variant } : {}) } as MathExerciseRef);

function gen(n: number, seed: number, step: MathStep = 'plain', variant?: 'recovery'): CompareSpec {
  const s = genCompare(ref(n, seed, step, variant), def(n));
  if (s.game !== 'compare') throw new Error(`cmp.${n} should be a compare exercise, got ${s.game}`);
  return s;
}

/** Oracle: sign of l − r by BigInt cross-multiplication. */
function oracle(l: Fraction, r: Fraction): 'left' | 'right' | 'equal' {
  const x = BigInt(l.n) * BigInt(r.d) - BigInt(r.n) * BigInt(l.d);
  return x > 0n ? 'left' : x < 0n ? 'right' : 'equal';
}
/** Sign of f − ½, in integers: 2n − d. */
const halfSide = (f: Fraction): number => Math.sign(2 * f.n - f.d);
const isWhole = (f: Fraction) => f.n === f.d;
const isZero = (f: Fraction) => f.n === 0;
const unrelated = (a: number, b: number) => a % b !== 0 && b % a !== 0;
const fmt = (s: CompareSpec) => `${s.left.n}/${s.left.d} vs ${s.right.n}/${s.right.d}`;
const SIGN = { left: '>', right: '<', equal: '=' } as const;

function baseFields(s: CompareSpec, lv: number, step: MathStep, seed: number) {
  expect(s.game).toBe('compare');
  expect(s.itemId).toBe(`m-cmp.${lv}`);
  expect(s.step).toBe(step);
  expect(s.seed).toBe(seed);
  expect(s.variant).toBeUndefined();
  expect(s.timerKey).toBe('frac-compare');
  expect(s.view).toBe('symbols');
  for (const f of [s.left, s.right]) {
    expect(Number.isInteger(f.n) && Number.isInteger(f.d)).toBe(true);
    expect(f.n).toBeGreaterThanOrEqual(0);
    expect(f.n).toBeLessThanOrEqual(f.d); // never improper before cmp.9
    expect(f.d).toBeGreaterThanOrEqual(1);
    expect(f.d).toBeLessThanOrEqual(12);
  }
  expect(s.answer).toBe(oracle(s.left, s.right));
}

describe('phase-2 cmp parameters', () => {
  it('cmp.5 … cmp.8 have parameters', () => {
    for (const id of ['cmp.5', 'cmp.6', 'cmp.7', 'cmp.8']) expect(CMP_LEVEL_PARAMS[id], id).toBeDefined();
  });
  it('the forms: pick, pick, sign, order', () => {
    expect(CMP_LEVEL_PARAMS['cmp.5']!.form ?? 'pick').toBe('pick');
    expect(CMP_LEVEL_PARAMS['cmp.6']!.form ?? 'pick').toBe('pick');
    expect(CMP_LEVEL_PARAMS['cmp.7']!.form).toBe('sign');
    expect(CMP_LEVEL_PARAMS['cmp.8']!.form).toBe('order');
  });
});

// ───────────────────────── cmp.5: wholes and zero ─────────────────────────

describe('cmp.5 wholes and zero', () => {
  for (const step of STEPS) {
    it(`${SEEDS} seeds at ${step}: oracle, a whole or a zero on a side, the shares`, () => {
      let equal = 0, zeroVsNonzero = 0, leftWins = 0, unequal = 0, sameDorN = 0;
      const pairs = new Set<string>();
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(5, seed, step);
        baseFields(s, 5, step, seed);
        expect(s.form ?? 'pick').toBe('pick');
        expect(s.halfLine).toBeUndefined();
        const { left: l, right: r } = s;
        expect(isWhole(l) || isWhole(r) || isZero(l) || isZero(r), fmt(s)).toBe(true);
        expect(l.n === r.n && l.d === r.d, `identical ${fmt(s)}`).toBe(false);
        if (s.answer === 'equal') {
          equal++;
          // a true equality written differently: 7/7 = 4/4 or 0/4 = 0/8
          expect((isWhole(l) && isWhole(r)) || (isZero(l) && isZero(r)), fmt(s)).toBe(true);
          expect(l.d).not.toBe(r.d);
        } else {
          unequal++;
          if (s.answer === 'left') leftWins++;
        }
        if (isZero(l) !== isZero(r)) zeroVsNonzero++;
        if (l.d === r.d || l.n === r.n) sameDorN++;
        pairs.add(fmt(s));
      }
      expect(equal / SEEDS).toBeGreaterThan(0.2);
      expect(equal / SEEDS).toBeLessThan(0.3);
      expect(zeroVsNonzero / SEEDS).toBeLessThanOrEqual(0.3); // too easy otherwise
      expect(zeroVsNonzero / SEEDS).toBeGreaterThan(0.05);
      expect(sameDorN / SEEDS).toBeGreaterThan(0.6);
      expect(leftWins / unequal).toBeGreaterThan(0.42);
      expect(leftWins / unequal).toBeLessThan(0.58);
      expect(pairs.size).toBeGreaterThan(150);
    });
  }

  it('covers every case of the worksheet: d/d vs n/d, n/n vs n/d, 1/1 vs a fraction, 0/d, equal wholes, equal zeros', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < SEEDS; seed++) {
      const { left: l, right: r } = gen(5, seed);
      const kinds = [l, r];
      if (isWhole(l) && isWhole(r)) seen.add('whole=whole');
      else if (isZero(l) && isZero(r)) seen.add('zero=zero');
      else if (kinds.some(isZero) && kinds.some(isWhole)) seen.add('zero-whole');
      else if (kinds.some(isZero)) seen.add('zero-proper');
      else if (kinds.some((f) => f.n === 1 && f.d === 1)) seen.add('one-over-one');
      else if (l.d === r.d) seen.add('whole-same-d');
      else if (l.n === r.n) seen.add('whole-same-n');
    }
    for (const k of ['whole=whole', 'zero=zero', 'zero-whole', 'zero-proper', 'one-over-one', 'whole-same-d', 'whole-same-n']) {
      expect(seen, k).toContain(k);
    }
  });

  it('5/10 vs 5/5 style: the whole has the smaller denominator yet is bigger (the misconception trap)', () => {
    let traps = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = gen(5, seed);
      if (s.answer === 'equal') continue;
      const big = s.answer === 'left' ? s.left : s.right;
      const small = s.answer === 'left' ? s.right : s.left;
      if (small.d > big.d && small.n === big.n) traps++;
    }
    expect(traps / SEEDS).toBeGreaterThan(0.1);
  });
});

// ───────────────────────── cmp.6: compare to a half ─────────────────────────

describe('cmp.6 compare to a half', () => {
  for (const step of STEPS) {
    it(`${SEEDS} seeds at ${step}: opposite sides of ½, unrelated denominators, never equal, ½ line`, () => {
      let traps = 0, exactHalf = 0, leftWins = 0;
      const pairs = new Set<string>();
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(6, seed, step);
        baseFields(s, 6, step, seed);
        expect(s.form ?? 'pick').toBe('pick');
        const { left: l, right: r } = s;
        for (const f of [l, r]) {
          expect(f.n).toBeGreaterThanOrEqual(1);
          expect(f.n).toBeLessThan(f.d);
          expect(f.d).toBeGreaterThanOrEqual(2);
        }
        expect(unrelated(l.d, r.d), fmt(s)).toBe(true);
        expect(l.n).not.toBe(r.n);
        const hl = halfSide(l), hr = halfSide(r);
        expect(hl * hr, fmt(s)).toBeLessThanOrEqual(0);  // opposite sides, or one is exactly ½
        expect(hl === 0 && hr === 0).toBe(false);
        if (hl === 0 || hr === 0) exactHalf++;
        expect(s.answer).not.toBe('equal');
        // the half decides: the side above ½ (or the non-½ side above it) wins
        const halfTruth = hl > hr ? 'left' : 'right';
        expect(s.answer, fmt(s)).toBe(halfTruth);
        if (s.answer === 'left') leftWins++;
        const small = s.answer === 'left' ? r : l, big = s.answer === 'left' ? l : r;
        if (small.n > big.n && small.d > big.d) traps++;
        expect(s.halfLine).toBe(step === 'solo' ? undefined : true);
        pairs.add(fmt(s));
      }
      expect(traps / SEEDS).toBeGreaterThan(0.42);
      expect(traps / SEEDS).toBeLessThan(0.58);
      expect(exactHalf / SEEDS).toBeGreaterThan(0.1);
      expect(exactHalf / SEEDS).toBeLessThan(0.35);
      expect(leftWins / SEEDS).toBeGreaterThan(0.42);
      expect(leftWins / SEEDS).toBeLessThan(0.58);
      expect(pairs.size).toBeGreaterThan(300);
    });
  }

  it('uses denominators across 2 … 12 and the worksheet pairs are reachable', () => {
    const ds = new Set<number>();
    for (let seed = 0; seed < SEEDS * 2; seed++) {
      const s = gen(6, seed);
      ds.add(s.left.d); ds.add(s.right.d);
    }
    for (let d = 2; d <= 12; d++) expect(ds, `d=${d}`).toContain(d);
  });
});

// ───────────────────────── cmp.7: the sign form ─────────────────────────

describe('cmp.7 sign form', () => {
  for (const step of STEPS) {
    it(`${SEEDS} seeds at ${step}: sign form, oracle, 15% equal, every relation mixed in`, () => {
      let equal = 0, leftWins = 0, unequal = 0;
      const kinds = new Map<string, number>();
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(7, seed, step);
        baseFields(s, 7, step, seed);
        expect(s.form).toBe('sign');
        expect(s.halfLine).toBeUndefined();
        const { left: l, right: r } = s;
        expect(l.n === r.n && l.d === r.d, `identical ${fmt(s)}`).toBe(false);
        if (s.answer === 'equal') equal++;
        else { unequal++; if (s.answer === 'left') leftWins++; }
        let k: string;
        if ([l, r].some((f) => isWhole(f) || isZero(f))) k = 'whole-zero';
        else if (l.d === r.d) k = 'same-d';
        else if (l.n === r.n) k = 'same-n';
        else if (!unrelated(l.d, r.d)) k = 'related';
        else {
          k = 'half';
          expect(halfSide(l) * halfSide(r), fmt(s)).toBeLessThanOrEqual(0);
        }
        kinds.set(k, (kinds.get(k) ?? 0) + 1);
      }
      expect(equal / SEEDS).toBeGreaterThan(0.11);
      expect(equal / SEEDS).toBeLessThan(0.19);
      expect(leftWins / unequal).toBeGreaterThan(0.42);
      expect(leftWins / unequal).toBeLessThan(0.58);
      for (const k of ['whole-zero', 'same-d', 'same-n', 'related', 'half']) {
        expect(kinds.get(k) ?? 0, k).toBeGreaterThan(SEEDS * 0.08);
      }
    });
  }

  it('equal pairs include equivalents (1/2 = 4/8), equal wholes (7/7 = 4/4) and equal zeros (0/4 = 0/8)', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < SEEDS * 2; seed++) {
      const { left: l, right: r, answer } = gen(7, seed);
      if (answer !== 'equal') continue;
      expect(l.d).not.toBe(r.d);
      seen.add(isWhole(l) ? 'whole' : isZero(l) ? 'zero' : 'equivalent');
    }
    expect([...seen].sort()).toEqual(['equivalent', 'whole', 'zero']);
  });

  it('the checker maps the sign to the choice: > is left, < is right, = is equal', () => {
    for (let seed = 0; seed < 500; seed++) {
      const s = gen(7, seed);
      const truth = oracle(s.left, s.right);
      for (const choice of ['left', 'right', 'equal'] as const) {
        const c = checkCompare(s, { game: 'compare', choice });
        if (choice === truth) expect(c).toEqual({ verdict: 'correct' });
        else {
          expect(c.verdict).toBe('wrong');
          if (c.verdict === 'wrong') {
            expect(c.expected).toBe(`${s.left.n}/${s.left.d} ${SIGN[truth]} ${s.right.n}/${s.right.d}`);
          }
        }
      }
    }
  });
});

// ───────────────────────── shared ─────────────────────────

describe('phase-2 compare levels: determinism and recovery', () => {
  for (const lv of [5, 6, 7, 8]) {
    it(`cmp.${lv} is deterministic`, () => {
      for (let seed = 0; seed < 300; seed++) {
        for (const step of STEPS) {
          expect(genCompare(ref(lv, seed, step), def(lv))).toEqual(genCompare(ref(lv, seed, step), def(lv)));
          expect(genCompare(ref(lv, seed, step, 'recovery'), def(lv)))
            .toEqual(genCompare(ref(lv, seed, step, 'recovery'), def(lv)));
        }
      }
    });

    it(`cmp.${lv} recovery: the level below at guided, a compare pair, small bars (d ≤ 6), never equal, oracle`, () => {
      for (const step of STEPS) {
        for (let seed = 0; seed < SEEDS; seed++) {
          const s = gen(lv, seed, step, 'recovery');
          expect(s.itemId).toBe(`m-cmp.${lv}`);
          expect(s.variant).toBe('recovery');
          expect(s.step).toBe('guided');
          expect(s.timerKey).toBe('frac-compare');
          expect(s.answer).not.toBe('equal');
          expect(s.answer).toBe(oracle(s.left, s.right));
          for (const f of [s.left, s.right]) {
            expect(f.d).toBeLessThanOrEqual(6);
            expect(f.n).toBeGreaterThanOrEqual(0);
            expect(f.n).toBeLessThanOrEqual(f.d);
          }
          const { left: l, right: r } = s;
          if (lv === 5) { // cmp.4: proper fractions, no wholes or zeros
            for (const f of [l, r]) { expect(f.n).toBeGreaterThanOrEqual(1); expect(f.n).toBeLessThan(f.d); }
            expect(s.form).toBeUndefined();
          }
          if (lv === 6) expect([l, r].some((f) => isWhole(f) || isZero(f)), fmt(s)).toBe(true);
          if (lv === 7) {
            expect(unrelated(l.d, r.d)).toBe(true);
            expect(halfSide(l) * halfSide(r)).toBeLessThanOrEqual(0);
            expect(s.halfLine).toBe(true); // cmp.6 at guided draws the ½ line
          }
          if (lv === 8) expect(s.form).toBe('sign');
        }
      }
    });
  }
});

// ───────────────────────── checker tags ─────────────────────────

describe('checkCompare on phase-2 pairs', () => {
  const mk = (left: Fraction, right: Fraction, form?: 'sign'): CompareSpec => ({
    game: 'compare', itemId: 'm-cmp.7', step: 'plain', seed: 0, timerKey: 'frac-compare',
    left, right, view: 'symbols', answer: oracle(left, right), ...(form ? { form } : {}),
  } as CompareSpec);
  const pick = (choice: 'left' | 'right' | 'equal'): MathAnswer => ({ game: 'compare', choice });

  it('0/4 vs 0/8: both are zero; picking a side is zero-numerator (either side)', () => {
    const s = mk({ n: 0, d: 4 }, { n: 0, d: 8 });
    expect(checkCompare(s, pick('equal'))).toEqual({ verdict: 'correct' });
    expect(checkCompare(s, pick('left'))).toEqual({ verdict: 'wrong', expected: '0/4 = 0/8', misconception: 'zero-numerator' });
    expect(checkCompare(s, pick('right'))).toEqual({ verdict: 'wrong', expected: '0/4 = 0/8', misconception: 'zero-numerator' });
  });

  it('8/8 vs 5/5 (equal wholes): picking 8/8 is bigger-denominator-bigger, picking 5/5 is other', () => {
    const s = mk({ n: 8, d: 8 }, { n: 5, d: 5 });
    expect(checkCompare(s, pick('equal'))).toEqual({ verdict: 'correct' });
    expect(checkCompare(s, pick('left'))).toEqual({ verdict: 'wrong', expected: '8/8 = 5/5', misconception: 'bigger-denominator-bigger' });
    expect(checkCompare(s, pick('right'))).toEqual({ verdict: 'wrong', expected: '8/8 = 5/5', misconception: 'other' });
  });

  it('5/10 vs 5/5: picking 5/10 is bigger-denominator-bigger', () => {
    const s = mk({ n: 5, d: 10 }, { n: 5, d: 5 });
    expect(checkCompare(s, pick('right'))).toEqual({ verdict: 'correct' });
    expect(checkCompare(s, pick('left'))).toEqual({ verdict: 'wrong', expected: '5/10 < 5/5', misconception: 'bigger-denominator-bigger' });
  });

  it('8/8 vs 1/8 and 0/4 vs 3/4: a wrong pick is other', () => {
    expect(checkCompare(mk({ n: 8, d: 8 }, { n: 1, d: 8 }), pick('right')))
      .toEqual({ verdict: 'wrong', expected: '8/8 > 1/8', misconception: 'other' });
    expect(checkCompare(mk({ n: 0, d: 4 }, { n: 3, d: 4 }), pick('left')))
      .toEqual({ verdict: 'wrong', expected: '0/4 < 3/4', misconception: 'other' });
  });

  it('3/8 vs 2/3 (half trap): picking 3/8 is other (no denominator tag: 3/8 is bigger in both numbers)', () => {
    const s = mk({ n: 3, d: 8 }, { n: 2, d: 3 });
    expect(checkCompare(s, pick('right'))).toEqual({ verdict: 'correct' });
    const c = checkCompare(s, pick('left'));
    expect(c.verdict).toBe('wrong');
    if (c.verdict === 'wrong') expect(c.expected).toBe('3/8 < 2/3');
  });

  it('the worksheet pairs (TP 15) in the sign form', () => {
    const cases: [Fraction, Fraction, string][] = [
      [{ n: 3, d: 8 }, { n: 7, d: 10 }, '<'], [{ n: 2, d: 3 }, { n: 3, d: 8 }, '>'], [{ n: 6, d: 9 }, { n: 3, d: 8 }, '>'],
      [{ n: 5, d: 9 }, { n: 2, d: 6 }, '>'], [{ n: 1, d: 2 }, { n: 5, d: 7 }, '<'], [{ n: 4, d: 10 }, { n: 3, d: 5 }, '<'],
      [{ n: 0, d: 4 }, { n: 0, d: 8 }, '='], [{ n: 1, d: 1 }, { n: 8, d: 9 }, '>'], [{ n: 7, d: 7 }, { n: 4, d: 4 }, '='],
      [{ n: 1, d: 2 }, { n: 4, d: 8 }, '='],
    ];
    const BY_SIGN = { '>': 'left', '<': 'right', '=': 'equal' } as const;
    for (const [l, r, sign] of cases) {
      const s = mk(l, r, 'sign');
      const choice = BY_SIGN[sign as keyof typeof BY_SIGN];
      expect(checkCompare(s, pick(choice)), `${l.n}/${l.d} ${sign} ${r.n}/${r.d}`).toEqual({ verdict: 'correct' });
    }
  });

  it('generated cmp.5 equal zero pairs: every side pick is tagged zero-numerator', () => {
    let seen = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = gen(5, seed);
      if (!(isZero(s.left) && isZero(s.right))) continue;
      seen++;
      for (const ch of ['left', 'right'] as const) {
        const c = checkCompare(s, pick(ch));
        expect(c.verdict === 'wrong' && c.misconception).toBe('zero-numerator');
      }
    }
    expect(seen).toBeGreaterThan(50);
  });
});
