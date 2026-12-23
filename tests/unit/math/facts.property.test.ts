/**
 * Multiplication facts (מסילת הקרונות): property tests against an independent oracle (M2).
 * The fact items are built here, not via catalog.ts, so this file depends only on facts.ts.
 */
import { describe, expect, it } from 'vitest';
import { checkFact, factValueFromKeys, genFact } from '../../../src/math/facts';
import { FACT_LADDER } from '../../../src/core/types';
import type { FactGroup, FactItemId, FactSpec, FactStep, MathExerciseRef, MathFactItem } from '../../../src/core/types';

const SEEDS = 500;

function groupOf(a: number, b: number): FactGroup {
  const s = new Set([a, b]);
  if (s.has(2) || s.has(5) || s.has(10)) return 'A';
  if (s.has(3) || s.has(4)) return 'B';
  return 'C';
}

/** 36 facts 2..9 (a ≤ b) + 8 anchors 10×2..10×9, built independently of catalog.ts. */
function allFacts(): MathFactItem[] {
  const out: MathFactItem[] = [];
  for (let a = 2; a <= 9; a++) {
    for (let b = a; b <= 9; b++) out.push({ kind: 'math-fact', id: `f-${a}x${b}` as FactItemId, a, b, group: groupOf(a, b) });
  }
  for (let b = 2; b <= 9; b++) out.push({ kind: 'math-fact', id: `f-10x${b}` as FactItemId, a: 10, b, group: 'A' });
  return out;
}

const FACTS = allFacts();
const ref = (item: MathFactItem, step: FactStep, seed: number, variant?: 'recovery'): MathExerciseRef =>
  (variant ? { itemId: item.id, step, seed, variant } : { itemId: item.id, step, seed });

/** Independent oracle: repeated addition in BigInt. */
function oracleProduct(a: number, b: number): number {
  let p = 0n;
  for (let i = 0; i < b; i++) p += BigInt(a);
  return Number(p);
}

function forAll(fn: (spec: FactSpec, item: MathFactItem, step: FactStep, seed: number) => void): void {
  for (const item of FACTS) {
    for (const step of FACT_LADDER) {
      for (let seed = 0; seed < SEEDS; seed++) fn(genFact(ref(item, step, seed), item), item, step, seed);
    }
  }
}

describe('genFact: every fact × every step × 500 seeds', () => {
  it('fixture sanity: 44 facts, groups A 23 / B 11 / C 10', () => {
    expect(FACTS).toHaveLength(44);
    const n = (g: FactGroup) => FACTS.filter((f) => f.group === g).length;
    expect([n('A'), n('B'), n('C')]).toEqual([23, 11, 10]);
  });

  it('product === a × b (oracle) and the factors are the item factors in some order', () => {
    forAll((spec, item) => {
      expect(spec.game).toBe('fact');
      expect(spec.product).toBe(oracleProduct(item.a, item.b));
      expect(spec.product).toBe(oracleProduct(spec.a, spec.b));
      expect([spec.a, spec.b].sort((x, y) => x - y)).toEqual([item.a, item.b].sort((x, y) => x - y));
    });
  });

  it('carries the ref identity and the fact timer key', () => {
    forAll((spec, item, step, seed) => {
      expect(spec.itemId).toBe(item.id);
      expect(spec.step).toBe(step);
      expect(spec.seed).toBe(seed);
      expect(spec.variant).toBeUndefined();
      expect(spec.timerKey).toBe('fact');
    });
  });

  it('form follows the step (fact-missing also draws the phase-2 divide form, plan 2026-12-23 decision 11)', () => {
    const want: Record<FactStep, FactSpec['form'][]> = { 'fact-choose': ['choose'], 'fact-type': ['type'], 'fact-missing': ['missing', 'divide'] };
    forAll((spec, _item, step) => expect(want[step]).toContain(spec.form));
  });

  it('the display order is randomized: both orders appear for every non-square fact', () => {
    for (const item of FACTS) {
      if (item.a === item.b) continue;
      for (const step of FACT_LADDER) {
        const firsts = new Set<number>();
        for (let seed = 0; seed < 100; seed++) firsts.add(genFact(ref(item, step, seed), item).a);
        expect(firsts, `${item.id} ${step}`).toEqual(new Set([item.a, item.b]));
      }
    }
  });

  it('display order is roughly balanced (40–60% over all seeds)', () => {
    let first = 0;
    let total = 0;
    for (const item of FACTS) {
      if (item.a === item.b) continue;
      for (let seed = 0; seed < SEEDS; seed++) {
        total++;
        if (genFact(ref(item, 'fact-type', seed), item).a === item.a) first++;
      }
    }
    expect(first / total).toBeGreaterThan(0.4);
    expect(first / total).toBeLessThan(0.6);
  });

  it('type: answer is the product, no options, nothing hidden', () => {
    forAll((spec, _item, step) => {
      if (step !== 'fact-type') return;
      expect(spec.answer).toBe(spec.product);
      expect(spec.options).toBeUndefined();
      expect(spec.hidden).toBeUndefined();
    });
  });

  it('choose: exactly 3 distinct positive integer options, one is the answer', () => {
    forAll((spec, _item, step) => {
      if (step !== 'fact-choose') return;
      expect(spec.answer).toBe(spec.product);
      expect(spec.hidden).toBeUndefined();
      const o = spec.options!;
      expect(o).toHaveLength(3);
      expect(new Set(o).size).toBe(3);
      for (const v of o) {
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThan(0);
      }
      expect(o.filter((v) => v === spec.answer)).toHaveLength(1);
    });
  });

  /** The 2–10 table, built independently (repeated addition, factors 2..10). */
  const TABLE = new Set<number>();
  for (let x = 2; x <= 10; x++) for (let y = 2; y <= 10; y++) TABLE.add(oracleProduct(x, y));

  /** Is d the table product nearest to p, excluding p and `other`? */
  const isNearest = (d: number, p: number, other: number): boolean => {
    if (!TABLE.has(d) || d === p || d === other) return false;
    const dist = Math.abs(d - p);
    for (const t of TABLE) if (t !== p && t !== other && Math.abs(t - p) < dist) return false;
    return true;
  };

  it('choose: one ±factor distractor (product ± a displayed factor) and one nearest-table neighbour product', () => {
    forAll((spec, _item, step) => {
      if (step !== 'fact-choose') return;
      const p = spec.product;
      const ds = spec.options!.filter((v) => v !== p);
      const offF = (v: number) => [p + spec.a, p - spec.a, p + spec.b, p - spec.b].includes(v);
      const [d0, d1] = ds as [number, number];
      const ok = (offF(d0) && isNearest(d1, p, d0)) || (offF(d1) && isNearest(d0, p, d1));
      expect(ok, `${spec.a}×${spec.b}: ${ds}`).toBe(true);
    });
  });

  it('choose: the classic confusion appears: 7 × 8 offers 54 (6 × 9) as the neighbour', () => {
    const item = FACTS.find((f) => f.id === 'f-7x8')!;
    let with54 = 0;
    for (let seed = 0; seed < 200; seed++) if (genFact(ref(item, 'fact-choose', seed), item).options!.includes(54)) with54++;
    expect(with54).toBeGreaterThan(150);
  });

  it('choose: both ±factor directions and both factors are used', () => {
    const item = FACTS.find((f) => f.id === 'f-6x7')!;
    const seen = new Set<number>();
    for (let seed = 0; seed < 300; seed++) {
      for (const v of genFact(ref(item, 'fact-choose', seed), item).options!) seen.add(v);
    }
    for (const v of [36, 48, 35, 49]) expect(seen.has(v), String(v)).toBe(true);
  });

  it('choose: the right answer appears in every position', () => {
    const pos = new Set<number>();
    const item = FACTS.find((f) => f.id === 'f-6x7')!;
    for (let seed = 0; seed < 200; seed++) pos.add(genFact(ref(item, 'fact-choose', seed), item).options!.indexOf(42));
    expect(pos).toEqual(new Set([0, 1, 2]));
  });

  it('choose: both signs of each distractor appear (no "always the biggest is wrong" shortcut)', () => {
    let below = 0;
    let above = 0;
    forAll((spec, _item, step) => {
      if (step !== 'fact-choose') return;
      for (const d of spec.options!) {
        if (d < spec.product) below++;
        if (d > spec.product) above++;
      }
    });
    const share = below / (below + above);
    expect(share).toBeGreaterThan(0.3);
    expect(share).toBeLessThan(0.7);
  });

  it('choose: the answer is not always the middle value', () => {
    let middle = 0;
    let total = 0;
    forAll((spec, _item, step) => {
      if (step !== 'fact-choose') return;
      total++;
      const sorted = [...spec.options!].sort((x, y) => x - y);
      if (sorted[1] === spec.answer) middle++;
    });
    // the answer is the middle value only when the two distractors fall on opposite sides
    expect(middle / total).toBeLessThan(0.7);
    expect(middle / total).toBeGreaterThan(0.2);
  });

  it('missing: the hidden factor is the answer and it is the unique solution of visible × ? = product', () => {
    forAll((spec, _item, step) => {
      if (step !== 'fact-missing' || spec.form === 'divide') return; // divide (with options) is covered by facts-p2
      expect(spec.hidden === 'a' || spec.hidden === 'b').toBe(true);
      expect(spec.options).toBeUndefined();
      const hidden = spec.hidden === 'a' ? spec.a : spec.b;
      const visible = spec.hidden === 'a' ? spec.b : spec.a;
      expect(spec.answer).toBe(hidden);
      const solutions: number[] = [];
      for (let x = 0; x <= 200; x++) if (oracleProduct(visible, x) === spec.product) solutions.push(x);
      expect(solutions).toEqual([spec.answer]);
    });
  });

  it('missing: both hidden positions appear', () => {
    const item = FACTS.find((f) => f.id === 'f-3x8')!;
    const seen = new Set<string>();
    for (let seed = 0; seed < 100; seed++) seen.add(genFact(ref(item, 'fact-missing', seed), item).hidden!);
    expect(seen).toEqual(new Set(['a', 'b']));
  });

  it('determinism: the same ref gives a deep-equal spec', () => {
    for (const item of FACTS) {
      for (const step of FACT_LADDER) {
        for (const seed of [0, 1, 7, 123456, 0xffffffff]) {
          expect(genFact(ref(item, step, seed), item)).toEqual(genFact(ref(item, step, seed), item));
        }
      }
    }
  });

  it('different seeds give different exercises (not a constant)', () => {
    const item = FACTS.find((f) => f.id === 'f-7x8')!;
    const keys = new Set<string>();
    for (let seed = 0; seed < 50; seed++) keys.add(JSON.stringify(genFact(ref(item, 'fact-choose', seed), item)));
    expect(keys.size).toBeGreaterThan(5);
  });

  it('recovery variant: always the 3-option choose form, step fact-choose, never hidden', () => {
    for (const item of FACTS) {
      for (const step of FACT_LADDER) {
        for (let seed = 0; seed < 50; seed++) {
          const spec = genFact(ref(item, step, seed, 'recovery'), item);
          expect(spec.variant).toBe('recovery');
          expect(spec.form).toBe('choose');
          expect(spec.step).toBe('fact-choose');
          expect(spec.options).toHaveLength(3);
          expect(spec.options).toContain(spec.product);
          expect(spec.answer).toBe(spec.product);
        }
      }
    }
  });

  it('every correct answer checks correct; every other value 0..200 checks wrong', () => {
    for (const item of FACTS) {
      for (const step of FACT_LADDER) {
        for (let seed = 0; seed < 20; seed++) {
          const spec = genFact(ref(item, step, seed), item);
          for (let v = 0; v <= 200; v++) {
            const c = checkFact(spec, { game: 'fact', value: v });
            if (v === spec.answer) expect(c).toEqual({ verdict: 'correct' });
            else expect(c).toEqual({ verdict: 'wrong', expected: String(spec.answer) });
          }
        }
      }
    }
  });

  it('rejects an item that does not match the ref, or a non-fact step', () => {
    const item = FACTS[0]!;
    const other = FACTS[1]!;
    expect(() => genFact(ref(other, 'fact-type', 1), item)).toThrow();
    expect(() => genFact({ itemId: item.id, step: 'plain', seed: 1 }, item)).toThrow();
  });
});

describe('checkFact', () => {
  const item: MathFactItem = { kind: 'math-fact', id: 'f-7x8', a: 7, b: 8, group: 'C' };
  const typed = genFact({ itemId: 'f-7x8', step: 'fact-type', seed: 3 }, item);

  it('correct value → correct', () => {
    expect(checkFact(typed, { game: 'fact', value: 56 })).toEqual({ verdict: 'correct' });
  });

  it('wrong value → wrong with the expected answer as text', () => {
    expect(checkFact(typed, { game: 'fact', value: 54 })).toEqual({ verdict: 'wrong', expected: '56' });
  });

  it('reversed digits (65 for 56) → wrong', () => {
    expect(checkFact(typed, { game: 'fact', value: 65 }).verdict).toBe('wrong');
  });

  it('a non-integer or non-finite value → wrong', () => {
    for (const v of [56.5, Number.NaN, Number.POSITIVE_INFINITY, -56]) {
      expect(checkFact(typed, { game: 'fact', value: v }).verdict).toBe('wrong');
    }
  });

  it('an answer for another game → wrong', () => {
    expect(checkFact(typed, { game: 'compare', choice: 'left' }).verdict).toBe('wrong');
  });

  it('missing form: the factor, not the product', () => {
    const miss = genFact({ itemId: 'f-7x8', step: 'fact-missing', seed: 5 }, item);
    expect(checkFact(miss, { game: 'fact', value: miss.answer })).toEqual({ verdict: 'correct' });
    expect(checkFact(miss, { game: 'fact', value: 56 }).verdict).toBe('wrong');
  });

  it('anchor ×10: missing 10 needs two digits', () => {
    const anchor: MathFactItem = { kind: 'math-fact', id: 'f-10x4', a: 10, b: 4, group: 'A' };
    let found = false;
    for (let seed = 0; seed < 100 && !found; seed++) {
      const s = genFact({ itemId: 'f-10x4', step: 'fact-missing', seed }, anchor);
      if (s.answer === 10) {
        found = true;
        expect(checkFact(s, { game: 'fact', value: factValueFromKeys('10')! })).toEqual({ verdict: 'correct' });
        expect(checkFact(s, { game: 'fact', value: factValueFromKeys('1')! }).verdict).toBe('wrong');
      }
    }
    expect(found).toBe(true);
  });
});

describe('factValueFromKeys (keypad digits → value)', () => {
  it('a leading 0 typed is accepted', () => {
    expect(factValueFromKeys('056')).toBe(56);
    expect(factValueFromKeys('0056')).toBe(56);
    const item: MathFactItem = { kind: 'math-fact', id: 'f-7x8', a: 7, b: 8, group: 'C' };
    const spec = genFact({ itemId: 'f-7x8', step: 'fact-type', seed: 9 }, item);
    expect(checkFact(spec, { game: 'fact', value: factValueFromKeys('056')! })).toEqual({ verdict: 'correct' });
  });

  it('plain digits', () => {
    expect(factValueFromKeys('7')).toBe(7);
    expect(factValueFromKeys('81')).toBe(81);
    expect(factValueFromKeys('100')).toBe(100);
    expect(factValueFromKeys('0')).toBe(0);
    expect(factValueFromKeys('00')).toBe(0);
  });

  it('nothing typed, or a non-digit → null', () => {
    expect(factValueFromKeys('')).toBeNull();
    expect(factValueFromKeys('5a')).toBeNull();
    expect(factValueFromKeys('-5')).toBeNull();
    expect(factValueFromKeys(' 5')).toBeNull();
    expect(factValueFromKeys('٥')).toBeNull();
  });
});
