/**
 * Same-denominator fraction addition (מילוי הבאר) (math-expert, M3).
 *
 * The ladder (design/specs/math-ladders.md, gameplay §1), one change per step:
 *   fadd.1  sum < 1                      2/8 + 3/8 = 5/8              boxes: מונה, מכנה
 *   fadd.2  sum ≤ 1, ~30% exactly one    3/8 + 5/8 = 8/8 (= 1)        boxes: מונה, מכנה
 *   fadd.3  sum > 1 → mixed number       5/8 + 6/8 = 1 3/8            boxes: שלם, מונה, מכנה
 * Addends (מחוברים) are proper, non-zero fractions with the same denominator 2…10; at fadd.1 and
 * fadd.3 the denominator is ≥ 3 (with halves the sum can only be exactly 1).
 *
 * The child fills the denominator box too, so "adding the denominators" (2/8 + 3/8 = 5/16) can
 * show and gets its own misconception. Reducing (צמצום) is not asked in phase 1 (it is 5th-grade
 * material), but a simpler equal answer (1/4 for 2/8) is always accepted, and an equal answer with
 * a denominator that does not come from the well (10/16 for 5/8) is a nudge to simplify, never a
 * miss: a right value must never be marked wrong.
 *
 * Level parameters live here, keyed by level id, because LevelDef (ladders.ts) is shared;
 * ladders.ts lists fadd.1…fadd.3, and a test checks the two agree.
 */
import type { Fraction, MathAnswer, MathCheck, MathExerciseRef, MixedNumber, WellSpec } from '../core/types';
import type { LevelDef } from './ladders';
import { cmpFrac, formatMixed, gcd, reduce as reduceFrac, rngForRef, toMixed } from './fractions';

export interface WellLevelParams {
  form: WellSpec['form'];
  /** Ask for lowest terms (a phase-2 option; false on every phase-1 level). */
  reduce: boolean;
  fields: WellSpec['fields'];
  /** The raw sum relative to 1. */
  sum: 'lt1' | 'le1' | 'gt1';
  minD: number;
  maxD: number;
  /** le1: share of sums that are exactly one whole. */
  wholeShare: number;
}

export const FADD_LEVEL_PARAMS: Record<string, WellLevelParams> = {
  'fadd.1': { form: 'fraction', reduce: false, fields: ['n', 'd'], sum: 'lt1', minD: 3, maxD: 10, wholeShare: 0 },
  'fadd.2': { form: 'fraction-or-whole', reduce: false, fields: ['n', 'd'], sum: 'le1', minD: 2, maxD: 10, wholeShare: 0.3 },
  'fadd.3': { form: 'mixed', reduce: false, fields: ['whole', 'n', 'd'], sum: 'gt1', minD: 3, maxD: 10, wholeShare: 0 },
};

/** Recovery (golden apple): small wells. */
const RECOVERY_MAX_D = 6;

/** Numerator pairs (a.n, b.n) for denominator d whose sum satisfies the relation. */
function numeratorPairs(d: number, rel: 'lt1' | 'eq1' | 'gt1'): [number, number][] {
  const out: [number, number][] = [];
  for (let x = 1; x < d; x++) {
    for (let y = 1; y < d; y++) {
      const s = x + y;
      if ((rel === 'lt1' && s < d) || (rel === 'eq1' && s === d) || (rel === 'gt1' && s > d)) out.push([x, y]);
    }
  }
  return out;
}

function expectedOf(sum: Fraction, form: WellSpec['form'], reduce: boolean): MixedNumber {
  if (form === 'fraction') {
    const f = reduce ? reduceFrac(sum) : sum;
    return { whole: 0, n: f.n, d: f.d };
  }
  const m = toMixed(sum);
  if (reduce && m.n > 0) {
    const r = reduceFrac({ n: m.n, d: m.d });
    return { whole: m.whole, n: r.n, d: r.d };
  }
  return m;
}

/** Level params for the exercise: recovery uses the level below (fadd.1 stays fadd.1). */
function paramsFor(ref: MathExerciseRef, def: LevelDef): WellLevelParams {
  const own = FADD_LEVEL_PARAMS[def.id];
  if (!own) throw new Error(`genWell: no parameters for level ${def.id}`);
  if (ref.variant !== 'recovery') return own;
  const n = Number(def.id.slice('fadd.'.length));
  return FADD_LEVEL_PARAMS[`fadd.${n - 1}`] ?? own;
}

/**
 * recovery (golden apple, gameplay §6.3): one level easier at `guided`, keyed by the original
 * item: fadd.3 → a fadd.2 exercise, fadd.2 → fadd.1, fadd.1 → fadd.1; small wells (≤ 6 parts).
 */
export function genWell(ref: MathExerciseRef, def: LevelDef): WellSpec {
  if (def.skill !== 'fadd') throw new Error(`genWell: level ${def.id} is not a fraction-addition level`);
  const p = paramsFor(ref, def);
  const recovery = ref.variant === 'recovery';
  const maxD = recovery ? Math.min(p.maxD, RECOVERY_MAX_D) : p.maxD;
  const rng = rngForRef(ref);

  let rel: 'lt1' | 'eq1' | 'gt1';
  if (p.sum === 'le1') rel = rng.next() < p.wholeShare ? 'eq1' : 'lt1';
  else rel = p.sum;
  // a sum below 1 needs at least thirds (1/2 + 1/2 is already a whole)
  const minD = rel === 'eq1' ? Math.max(2, p.minD) : Math.max(3, p.minD);
  const ds: number[] = [];
  for (let d = minD; d <= maxD; d++) ds.push(d);
  const d = rng.pick(ds);
  const [an, bn] = rng.pick(numeratorPairs(d, rel));

  const a = { n: an, d };
  const b = { n: bn, d };
  const sum = { n: an + bn, d };
  return {
    game: 'well',
    itemId: ref.itemId,
    step: recovery ? 'guided' : ref.step,
    seed: ref.seed,
    ...(ref.variant ? { variant: ref.variant } : {}),
    timerKey: 'frac-add',
    a,
    b,
    sum,
    form: p.form,
    reduce: p.reduce,
    expected: expectedOf(sum, p.form, p.reduce),
    fields: [...p.fields],
  };
}

const isCount = (x: number | null): x is number => x !== null && Number.isInteger(x) && x >= 0;

/**
 * Right value in the wrong form → nudge (no try used):
 *   want-mixed    11/8 where 1 3/8 is asked (also an improper fraction part, 0 11/8)
 *   want-whole    4/4 where the whole number 1 is asked (mixed form or reduce on)
 *   want-reduced  an equal fraction that is not in the asked terms (reduce on: not lowest terms;
 *                 reduce off: a denominator that doesn't divide the well's, e.g. 10/16 for 5/8)
 * Wrong values carry a misconception: 'added-denominators' (5/16 for 2/8 + 3/8) or 'other'.
 */
export function checkWell(spec: WellSpec, a: MathAnswer): MathCheck {
  const expected = formatMixed(spec.expected);
  const wrong = (misconception: 'added-denominators' | 'other'): MathCheck => ({ verdict: 'wrong', expected, misconception });
  if (a.game !== 'well') return wrong('other');

  // the truth is recomputed from the addends (never trusts the stored sum)
  const D = spec.a.d;
  const N = spec.a.n + spec.b.n;
  const sum = { n: N, d: D };

  // parse the boxes: an empty whole box is 0; a whole number alone needs no fraction part
  const whole = a.whole === null ? 0 : a.whole;
  if (!isCount(whole)) return wrong('other');
  let n: number, d: number, hasFrac: boolean;
  if (a.d === null) {
    if (a.n !== null && a.n !== 0) return wrong('other');   // a numerator with no denominator
    if (a.whole === null) return wrong('other');            // nothing entered
    n = 0; d = 1; hasFrac = false;
  } else {
    if (!isCount(a.d) || a.d === 0 || !isCount(a.n)) return wrong('other');
    n = a.n; d = a.d; hasFrac = n > 0;
  }
  const value = { n: whole * d + n, d };

  if (cmpFrac(value, sum) !== 0) {
    if (cmpFrac(value, { n: N, d: spec.a.d + spec.b.d }) === 0) return wrong('added-denominators');
    return wrong('other');
  }

  const sumIsWhole = N % D === 0;
  if (sumIsWhole && hasFrac && (spec.form === 'mixed' || spec.reduce)) return { verdict: 'nudge', reason: 'want-whole' };
  if (spec.form === 'mixed' && hasFrac && n >= d) return { verdict: 'nudge', reason: 'want-mixed' };
  if (hasFrac) {
    if (spec.reduce ? gcd(n, d) > 1 : D % d !== 0) return { verdict: 'nudge', reason: 'want-reduced' };
  }
  return { verdict: 'correct' };
}
