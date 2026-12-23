/**
 * The order game (cmp.8, סידור שברים "מהקטן ביותר לגדול ביותר"), M-CMP. ≥ 2,000 seeds per step
 * against an independent oracle: the values are sorted here by BigInt cross-multiplication and
 * compared with the stored answer. Expectations from design/specs/math-phase2-pedagogy.md §2.4
 * (FR p2): 4 distinct fractions; sets of the same denominator (d ≤ 10), unit fractions (d 2–10)
 * or the same numerator.
 */
import { describe, expect, it } from 'vitest';
import type { Fraction, MathAnswer, MathExerciseRef, MathStep, OrderSpec } from '../../../src/core/types';
import { checkOrder, genCompare } from '../../../src/math/compare';
import type { LevelDef } from '../../../src/math/ladders';

const SEEDS = 2000;
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];
const DEF = { id: 'cmp.8', skill: 'cmp', order: 7, biome: 'falls' } as LevelDef;
const ref = (seed: number, step: MathStep = 'plain'): MathExerciseRef =>
  ({ itemId: 'm-cmp.8', step, seed } as MathExerciseRef);

function gen(seed: number, step: MathStep = 'plain'): OrderSpec {
  const s = genCompare(ref(seed, step), DEF);
  if (s.game !== 'order') throw new Error(`cmp.8 should be an order exercise, got ${s.game}`);
  return s;
}

/** Oracle: indices sorted by value, smallest first (BigInt cross-multiplication, a stable insertion sort). */
function oracleOrder(items: Fraction[]): number[] {
  const idx = items.map((_, i) => i);
  for (let i = 1; i < idx.length; i++) {
    for (let j = i; j > 0; j--) {
      const a = items[idx[j - 1]!]!, b = items[idx[j]!]!;
      if (BigInt(a.n) * BigInt(b.d) > BigInt(b.n) * BigInt(a.d)) [idx[j - 1], idx[j]] = [idx[j]!, idx[j - 1]!];
      else break;
    }
  }
  return idx;
}
const distinctValues = (items: Fraction[]) => {
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (BigInt(items[i]!.n) * BigInt(items[j]!.d) === BigInt(items[j]!.n) * BigInt(items[i]!.d)) return false;
    }
  }
  return true;
};
type SetKind = 'same-d' | 'unit' | 'same-n';
function setKind(items: Fraction[]): SetKind | 'none' {
  if (items.every((f) => f.n === 1)) return 'unit';
  if (items.every((f) => f.d === items[0]!.d)) return 'same-d';
  if (items.every((f) => f.n === items[0]!.n)) return 'same-n';
  return 'none';
}
const fmtSeq = (items: Fraction[], order: number[]) => order.map((i) => `${items[i]!.n}/${items[i]!.d}`).join(' → ');
const ans = (order: number[]): MathAnswer => ({ game: 'order', order });

describe('genCompare cmp.8 → the order game', () => {
  for (const step of STEPS) {
    it(`${SEEDS} seeds at ${step}: 4 distinct proper fractions, answer = an independent sort`, () => {
      const kinds = new Map<string, number>();
      const sets = new Set<string>();
      const firstSlot = new Map<number, number>();
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(seed, step);
        expect(s.itemId).toBe('m-cmp.8');
        expect(s.step).toBe(step);
        expect(s.seed).toBe(seed);
        expect(s.variant).toBeUndefined();
        expect(s.timerKey).toBe('frac-order');
        expect(s.items).toHaveLength(4);
        for (const f of s.items) {
          expect(Number.isInteger(f.n) && Number.isInteger(f.d)).toBe(true);
          expect(f.n).toBeGreaterThanOrEqual(1);
          expect(f.n).toBeLessThan(f.d);
          expect(f.d).toBeGreaterThanOrEqual(2);
          expect(f.d).toBeLessThanOrEqual(10);
        }
        expect(distinctValues(s.items)).toBe(true);
        expect([...s.answer].sort()).toEqual([0, 1, 2, 3]);
        expect(s.answer).toEqual(oracleOrder(s.items));
        // never already sorted on the shelf (tapping left to right would be no exercise)
        expect(s.answer).not.toEqual([0, 1, 2, 3]);
        const k = setKind(s.items);
        expect(k, fmtSeq(s.items, [0, 1, 2, 3])).not.toBe('none');
        kinds.set(k, (kinds.get(k) ?? 0) + 1);
        sets.add(fmtSeq(s.items, s.answer));
        firstSlot.set(s.answer[0]!, (firstSlot.get(s.answer[0]!) ?? 0) + 1);
      }
      for (const k of ['same-d', 'unit', 'same-n']) {
        expect(kinds.get(k) ?? 0, k).toBeGreaterThan(SEEDS * 0.25);
        expect(kinds.get(k) ?? 0, k).toBeLessThan(SEEDS * 0.42);
      }
      // the smallest one sits anywhere on the shelf
      for (let i = 0; i < 4; i++) expect(firstSlot.get(i) ?? 0, `slot ${i}`).toBeGreaterThan(SEEDS * 0.15);
      expect(sets.size).toBeGreaterThan(300);
    });
  }

  it('same-n sets are not unit fractions (2/3 2/5 2/7 2/9), unit sets use d 2 … 10', () => {
    const unitDs = new Set<number>();
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = gen(seed);
      const k = setKind(s.items);
      if (k === 'same-n') expect(s.items[0]!.n).toBeGreaterThanOrEqual(2);
      if (k === 'unit') for (const f of s.items) unitDs.add(f.d);
    }
    expect([...unitDs].sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('is deterministic', () => {
    for (let seed = 0; seed < 300; seed++) for (const step of STEPS) expect(gen(seed, step)).toEqual(gen(seed, step));
  });
});

describe('checkOrder', () => {
  const mk = (items: Fraction[]): OrderSpec => ({
    game: 'order', itemId: 'm-cmp.8', step: 'plain', seed: 0, timerKey: 'frac-order', items, answer: oracleOrder(items),
  } as OrderSpec);

  it('the worksheet: 1/8 1/5 1/4 1/6 → 1/8 → 1/6 → 1/5 → 1/4', () => {
    const s = mk([{ n: 1, d: 8 }, { n: 1, d: 5 }, { n: 1, d: 4 }, { n: 1, d: 6 }]);
    expect(checkOrder(s, ans([0, 3, 1, 2]))).toEqual({ verdict: 'correct' });
  });

  it('unit fractions exactly reversed (by growing denominator) is bigger-denominator-bigger', () => {
    const s = mk([{ n: 1, d: 8 }, { n: 1, d: 5 }, { n: 1, d: 10 }, { n: 1, d: 2 }]);
    expect(checkOrder(s, ans([2, 0, 1, 3]))).toEqual({ verdict: 'correct' });
    expect(checkOrder(s, ans([3, 1, 0, 2]))).toEqual({
      verdict: 'wrong', expected: '1/10 → 1/8 → 1/5 → 1/2', misconception: 'bigger-denominator-bigger',
    });
  });

  it('same numerator exactly reversed is also bigger-denominator-bigger', () => {
    const s = mk([{ n: 2, d: 3 }, { n: 2, d: 9 }, { n: 2, d: 5 }, { n: 2, d: 7 }]);
    const truth = oracleOrder(s.items);
    const c = checkOrder(s, ans([...truth].reverse()));
    expect(c.verdict === 'wrong' && c.misconception).toBe('bigger-denominator-bigger');
  });

  it('same denominator exactly reversed is reversed-order', () => {
    const s = mk([{ n: 2, d: 5 }, { n: 1, d: 5 }, { n: 4, d: 5 }, { n: 3, d: 5 }]);
    expect(checkOrder(s, ans([1, 0, 3, 2]))).toEqual({ verdict: 'correct' });
    expect(checkOrder(s, ans([2, 3, 0, 1]))).toEqual({
      verdict: 'wrong', expected: '1/5 → 2/5 → 3/5 → 4/5', misconception: 'reversed-order',
    });
  });

  it('any other wrong order is other, with the wrong slots as part cells', () => {
    const s = mk([{ n: 3, d: 10 }, { n: 5, d: 10 }, { n: 8, d: 10 }, { n: 1, d: 10 }]);
    // truth: 3 0 1 2; the child swapped the middle two
    expect(checkOrder(s, ans([3, 1, 0, 2]))).toEqual({
      verdict: 'wrong', expected: '1/10 → 3/10 → 5/10 → 8/10', misconception: 'other',
      cells: [{ row: 'part', col: 1 }, { row: 'part', col: 2 }],
    });
  });

  it('every one of the 24 orders of generated sets: exactly one is correct, the tags follow the rules', () => {
    const perms: number[][] = [];
    const permute = (pre: number[], rest: number[]) => {
      if (rest.length === 0) { perms.push(pre); return; }
      rest.forEach((x, i) => permute([...pre, x], [...rest.slice(0, i), ...rest.slice(i + 1)]));
    };
    permute([], [0, 1, 2, 3]);
    for (let seed = 0; seed < 300; seed++) {
      const s = gen(seed);
      const truth = oracleOrder(s.items);
      const rev = [...truth].reverse();
      const sameN = s.items.every((f) => f.n === s.items[0]!.n);
      let correct = 0;
      for (const p of perms) {
        const c = checkOrder(s, ans(p));
        if (p.join() === truth.join()) { expect(c).toEqual({ verdict: 'correct' }); correct++; continue; }
        expect(c.verdict).toBe('wrong');
        if (c.verdict !== 'wrong') continue;
        expect(c.expected).toBe(fmtSeq(s.items, truth));
        expect(c.expected).not.toMatch(/[A-Za-z]/);
        if (p.join() === rev.join()) {
          expect(c.misconception).toBe(sameN ? 'bigger-denominator-bigger' : 'reversed-order');
          expect(c.cells).toBeUndefined();
        } else {
          expect(c.misconception).toBe('other');
          const wrong = p.map((x, i) => (x !== truth[i] ? i : -1)).filter((i) => i >= 0);
          expect(c.cells).toEqual(wrong.map((col) => ({ row: 'part', col })));
        }
      }
      expect(correct).toBe(1);
    }
  });

  it('judges by the fractions, not by a stale answer field', () => {
    const s = { ...mk([{ n: 1, d: 5 }, { n: 3, d: 5 }, { n: 2, d: 5 }, { n: 4, d: 5 }]), answer: [3, 2, 1, 0] };
    expect(checkOrder(s, ans([0, 2, 1, 3]))).toEqual({ verdict: 'correct' });
  });

  it('a malformed answer is wrong, never a crash', () => {
    const s = mk([{ n: 1, d: 5 }, { n: 3, d: 5 }, { n: 2, d: 5 }, { n: 4, d: 5 }]);
    for (const bad of [[], [0, 2, 1], [0, 2, 1, 3, 3], [0, 0, 1, 3], [0, 2, 1, 7], [0, 2, 1.5, 3], [0, 2, -1, 3]]) {
      const c = checkOrder(s, ans(bad));
      expect(c.verdict, JSON.stringify(bad)).toBe('wrong');
      if (c.verdict === 'wrong') { expect(c.misconception).toBe('other'); expect(c.expected).toBe('1/5 → 2/5 → 3/5 → 4/5'); }
    }
    expect(checkOrder(s, { game: 'compare', choice: 'left' }).verdict).toBe('wrong');
  });
});
