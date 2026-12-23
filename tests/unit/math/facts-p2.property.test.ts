/**
 * Multiplication facts, phase 2 (M-FACT): the `divide` form at `fact-missing` and the fact `f-10x10`.
 *
 * - 2,000 seeds per fact and step, 45 facts (36 + 8 anchors + 10 × 10), built here independently of catalog.ts.
 * - Oracles are independent of facts.ts: products by repeated BigInt addition, quotients by repeated subtraction.
 * - Phase-1 forms stay byte-identical: `phase1Reference` is a frozen copy of the phase-1 generator, and every
 *   spec whose form is not `divide` must deep-equal it for the same ref.
 */
import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng';
import { checkFact, genFact } from '../../../src/math/facts';
import { FACT_LADDER } from '../../../src/core/types';
import type { FactGroup, FactItemId, FactSpec, FactStep, MathExerciseRef, MathFactItem } from '../../../src/core/types';

const SEEDS = 2000;

function groupOf(a: number, b: number): FactGroup {
  const s = new Set([a, b]);
  if (s.has(2) || s.has(5) || s.has(10)) return 'A';
  if (s.has(3) || s.has(4)) return 'B';
  return 'C';
}

/** 36 facts 2..9 (a ≤ b) + 8 anchors 10×2..10×9 + the phase-2 fact 10×10. */
function allFacts(): MathFactItem[] {
  const out: MathFactItem[] = [];
  for (let a = 2; a <= 9; a++) {
    for (let b = a; b <= 9; b++) out.push({ kind: 'math-fact', id: `f-${a}x${b}` as FactItemId, a, b, group: groupOf(a, b) });
  }
  for (let b = 2; b <= 10; b++) out.push({ kind: 'math-fact', id: `f-10x${b}` as FactItemId, a: 10, b, group: 'A' });
  return out;
}

const FACTS = allFacts();
const F10x10 = FACTS.find((f) => f.id === 'f-10x10')!;
const ref = (item: MathFactItem, step: FactStep, seed: number, variant?: 'recovery'): MathExerciseRef =>
  (variant ? { itemId: item.id, step, seed, variant } : { itemId: item.id, step, seed });

function oracleProduct(a: number, b: number): number {
  let p = 0n;
  for (let i = 0; i < b; i++) p += BigInt(a);
  return Number(p);
}

/** Quotient by repeated subtraction; null when it does not divide exactly. */
function oracleQuotient(n: number, d: number): number | null {
  let r = BigInt(n);
  let q = 0;
  while (r >= BigInt(d)) { r -= BigInt(d); q++; }
  return r === 0n ? q : null;
}

/** Frozen copy of the phase-1 generator (before M-FACT). Not imported from src on purpose. */
const PHASE1_TABLE: readonly number[] = (() => {
  const set = new Set<number>();
  for (let x = 2; x <= 10; x++) for (let y = x; y <= 10; y++) set.add(x * y);
  return [...set].sort((u, v) => u - v);
})();
function phase1Reference(r: MathExerciseRef, item: MathFactItem): FactSpec {
  const recovery = r.variant === 'recovery';
  const step: FactStep = recovery ? 'fact-choose' : (r.step as FactStep);
  const form = ({ 'fact-choose': 'choose', 'fact-type': 'type', 'fact-missing': 'missing' } as const)[step];
  const rng = createRng((r.seed ^ 0x5f3759df) >>> 0);
  const swap = rng.next() < 0.5;
  const a = swap ? item.b : item.a;
  const b = swap ? item.a : item.b;
  const product = a * b;
  const spec: FactSpec = { game: 'fact', itemId: r.itemId, step, seed: r.seed, timerKey: 'fact', a, b, form, product, answer: product };
  if (recovery) spec.variant = 'recovery';
  if (form === 'missing') {
    const hidden = rng.next() < 0.5 ? 'a' : 'b';
    spec.hidden = hidden;
    spec.answer = hidden === 'a' ? a : b;
  } else if (form === 'choose') {
    const f = rng.next() < 0.5 ? a : b;
    const d1 = rng.next() < 0.5 ? product - f : product + f;
    let best = Number.POSITIVE_INFINITY;
    let near: number[] = [];
    for (const t of PHASE1_TABLE) {
      if (t === product || t === d1) continue;
      const dist = Math.abs(t - product);
      if (dist < best) { best = dist; near = [t]; } else if (dist === best) near.push(t);
    }
    spec.options = rng.shuffle([product, d1, rng.pick(near)]);
  }
  return spec;
}

const divisorOf = (s: FactSpec): number => (s.hidden === 'a' ? s.b : s.a);

function forAll(fn: (spec: FactSpec, item: MathFactItem, step: FactStep, seed: number) => void): void {
  for (const item of FACTS) {
    for (const step of FACT_LADDER) {
      for (let seed = 0; seed < SEEDS; seed++) fn(genFact(ref(item, step, seed), item), item, step, seed);
    }
  }
}

// 270,000 specs per test: well over the 5 s default when the whole suite runs in parallel.
describe('genFact phase 2: 45 facts × 3 steps × 2,000 seeds', { timeout: 60_000 }, () => {
  it('fixture sanity: 45 facts, groups A 24 / B 11 / C 10', () => {
    expect(FACTS).toHaveLength(45);
    const n = (g: FactGroup) => FACTS.filter((f) => f.group === g).length;
    expect([n('A'), n('B'), n('C')]).toEqual([24, 11, 10]);
  });

  it('the product matches the oracle, and the answer is right for every form', () => {
    forAll((spec, item) => {
      expect(spec.product).toBe(oracleProduct(item.a, item.b));
      expect([spec.a, spec.b].sort((x, y) => x - y)).toEqual([item.a, item.b].sort((x, y) => x - y));
      switch (spec.form) {
        case 'choose':
        case 'type':
          expect(spec.answer).toBe(oracleProduct(spec.a, spec.b));
          break;
        case 'missing':
          expect(spec.answer).toBe(spec.hidden === 'a' ? spec.a : spec.b);
          expect(oracleProduct(spec.hidden === 'a' ? spec.b : spec.a, spec.answer)).toBe(spec.product);
          break;
        case 'divide':
          expect(spec.answer).toBe(oracleQuotient(spec.product, divisorOf(spec)));
          break;
      }
      expect(checkFact(spec, { game: 'fact', value: spec.answer }).verdict).toBe('correct');
    });
  });

  it('divide appears only at fact-missing and never in recovery', () => {
    forAll((spec, _item, step) => {
      if (spec.form === 'divide') expect(step).toBe('fact-missing');
    });
    for (const item of FACTS) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = genFact(ref(item, 'fact-missing', seed, 'recovery'), item);
        expect(s.form).toBe('choose');
        expect(s).toEqual(phase1Reference(ref(item, 'fact-missing', seed, 'recovery'), item));
      }
    }
  });

  it('divide: hidden is the answer factor, the other factor is the divisor, and the quotient is unique', () => {
    forAll((spec) => {
      if (spec.form !== 'divide') return;
      expect(spec.hidden === 'a' || spec.hidden === 'b').toBe(true);
      const hiddenFactor = spec.hidden === 'a' ? spec.a : spec.b;
      expect(spec.answer).toBe(hiddenFactor);
      expect(oracleProduct(divisorOf(spec), spec.answer)).toBe(spec.product);
      const sols: number[] = [];
      for (let x = 0; x <= 200; x++) if (oracleProduct(divisorOf(spec), x) === spec.product) sols.push(x);
      expect(sols).toEqual([spec.answer]);
    });
  });

  it('divide options: 3 distinct positive integers = {answer, answer ± 1 (not the divisor), divisor or answer + 2}', () => {
    let squares = 0;
    forAll((spec) => {
      if (spec.form !== 'divide') return;
      const opts = spec.options!;
      expect(opts).toHaveLength(3);
      expect(new Set(opts).size).toBe(3);
      for (const o of opts) { expect(Number.isInteger(o)).toBe(true); expect(o).toBeGreaterThan(0); }
      expect(opts).toContain(spec.answer);
      const d = divisorOf(spec);
      const rest = opts.filter((o) => o !== spec.answer);
      // the third tile is the divisor, or answer + 2 when the divisor equals the answer (a square)
      const third = d !== spec.answer ? d : spec.answer + 2;
      if (d === spec.answer) squares++;
      expect(rest).toContain(third);
      // the other tile is the near miss: exactly answer ± 1 and never the divisor
      const near = rest.filter((o) => o !== third);
      expect(near).toHaveLength(1);
      expect(Math.abs(near[0]! - spec.answer)).toBe(1);
      expect(near[0]).not.toBe(d);
    });
    expect(squares).toBeGreaterThan(0);
  });

  it('divide options: the answer lands in every position, and both ± 1 directions occur', () => {
    const item = FACTS.find((f) => f.id === 'f-6x9')!;
    const pos = new Set<number>();
    const dir = new Set<number>();
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = genFact(ref(item, 'fact-missing', seed), item);
      if (s.form !== 'divide') continue;
      pos.add(s.options!.indexOf(s.answer));
      for (const o of s.options!) if (Math.abs(o - s.answer) === 1) dir.add(o - s.answer);
    }
    expect(pos).toEqual(new Set([0, 1, 2]));
    expect(dir).toEqual(new Set([-1, 1]));
  });

  it('divide share at fact-missing is about 50% for every fact, and both divisors appear', () => {
    for (const item of FACTS) {
      let divide = 0;
      const divisors = new Set<number>();
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = genFact(ref(item, 'fact-missing', seed), item);
        expect(['missing', 'divide']).toContain(s.form);
        if (s.form === 'divide') { divide++; divisors.add(divisorOf(s)); }
      }
      const share = divide / SEEDS;
      expect(share, `${item.id} divide share ${share}`).toBeGreaterThan(0.45);
      expect(share, `${item.id} divide share ${share}`).toBeLessThan(0.55);
      expect(divisors).toEqual(new Set([item.a, item.b]));
    }
  });

  it('phase-1 forms are unchanged for the same seeds (every non-divide spec equals the frozen phase-1 generator)', () => {
    let compared = 0;
    forAll((spec, item, step, seed) => {
      if (spec.form === 'divide') {
        // the divide spec reuses the phase-1 draws: same display order and the same hidden factor
        const old = phase1Reference(ref(item, step, seed), item);
        expect([spec.a, spec.b, spec.hidden, spec.product, spec.answer]).toEqual([old.a, old.b, old.hidden, old.product, old.answer]);
        return;
      }
      expect(spec).toEqual(phase1Reference(ref(item, step, seed), item));
      compared++;
    });
    expect(compared).toBeGreaterThan(FACTS.length * SEEDS * 2);
  });

  it('missing (non-divide) specs carry no options, as in phase 1', () => {
    forAll((spec) => {
      if (spec.form === 'missing') expect(spec.options).toBeUndefined();
    });
  });

  it('determinism: the same ref gives a deep-equal divide spec', () => {
    for (const item of FACTS) {
      for (const seed of [0, 1, 7, 123456, 0xffffffff]) {
        expect(genFact(ref(item, 'fact-missing', seed), item)).toEqual(genFact(ref(item, 'fact-missing', seed), item));
      }
    }
  });

  it('checkFact on divide: the divisor and the product are wrong, with the quotient as expected', () => {
    forAll((spec) => {
      if (spec.form !== 'divide') return;
      const d = divisorOf(spec);
      if (d !== spec.answer) expect(checkFact(spec, { game: 'fact', value: d })).toEqual({ verdict: 'wrong', expected: String(spec.answer) });
      expect(checkFact(spec, { game: 'fact', value: spec.product }).verdict).toBe('wrong');
      expect(checkFact(spec, { game: 'fact', value: spec.answer + 1 }).verdict).toBe('wrong');
    });
  });
});

describe('f-10x10', () => {
  it('every step gives 10 × 10 = 100', () => {
    for (const step of FACT_LADDER) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = genFact(ref(F10x10, step, seed), F10x10);
        expect([s.a, s.b, s.product]).toEqual([10, 10, 100]);
        expect(s.answer).toBe(step === 'fact-choose' || step === 'fact-type' ? 100 : 10);
      }
    }
  });

  it('choose: 100 plus two distinct positive distractors (90 or 110, and a neighbour table product)', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = genFact(ref(F10x10, 'fact-choose', seed), F10x10);
      const o = s.options!;
      expect(new Set(o).size).toBe(3);
      expect(o).toContain(100);
      for (const v of o) expect(v).toBeGreaterThan(0);
      seen.add([...o].sort((x, y) => x - y).join(','));
    }
    expect(seen).toEqual(new Set(['81,90,100', '90,100,110']));
  });

  it('missing and divide: 10 × ? = 100 and 100 : 10 = ?, options for divide are {10, 9 or 11, 12}', () => {
    const forms = new Set<string>();
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = genFact(ref(F10x10, 'fact-missing', seed), F10x10);
      forms.add(s.form);
      expect(s.answer).toBe(10);
      if (s.form === 'divide') {
        const sorted = [...s.options!].sort((x, y) => x - y).join(',');
        expect(['9,10,12', '10,11,12']).toContain(sorted);
      }
    }
    expect(forms).toEqual(new Set(['missing', 'divide']));
  });
});

describe('divide: fixed examples', () => {
  it('6 : 3 = 2 offers 2, 1 (3 is the divisor) and 3', () => {
    const item = FACTS.find((f) => f.id === 'f-2x3')!;
    let checked = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = genFact(ref(item, 'fact-missing', seed), item);
      if (s.form !== 'divide' || divisorOf(s) !== 3) continue;
      expect([...s.options!].sort((x, y) => x - y)).toEqual([1, 2, 3]);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('fixed examples: 42 : 6 = 7 offers 7, 6 or 8 (not 6, so 8), and 6', () => {
    const item = FACTS.find((f) => f.id === 'f-6x7')!;
    let checked = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = genFact(ref(item, 'fact-missing', seed), item);
      if (s.form !== 'divide' || divisorOf(s) !== 6) continue;
      expect(s.answer).toBe(7);
      expect([...s.options!].sort((x, y) => x - y)).toEqual([6, 7, 8]);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });
});
