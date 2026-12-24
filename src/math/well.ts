/**
 * The fraction wells (math-expert): addition (מילוי הבאר), subtraction (draining the well) and
 * improper → mixed conversion (one-operand well), all with one denominator (מכנה).
 *
 * The ladders (design/specs/math-ladders.md, math-phase2-pedagogy §2.5), one change per step:
 *   fadd.1  sum < 1                      2/8 + 3/8 = 5/8              boxes: מונה, מכנה
 *   fadd.2  sum ≤ 1, ~30% exactly one    3/8 + 5/8 = 8/8 (= 1)        boxes: מונה, מכנה
 *   fadd.3  sum > 1 → mixed number       5/8 + 6/8 = 1 3/8            boxes: שלם, מונה, מכנה
 *   fadd.4  read the picture (no symbols): both addends are boxes too; sum ≤ 1, ~30% exactly one
 *           ▣□□ + ▣▣□ → 1/3 + 2/3 = 3/3; no half-shaded bar (see counted-empty below)
 *   fadd.5  big denominators 11–50 (50% from the worksheet's 12, 15, 17, 21, 36, 42, 50), sum < 1
 *   fadd.6  mixed + fraction: whole 1–3, d 3–10, 40% cross into the next whole (1 3/4 + 2/4 = 2 1/4)
 *   fsub.1  a/d − b/d, both proper, a > b, d 3–10                   7/9 − 2/9 = 5/9
 *   fsub.2  whole − fraction: d/d − b/d (50%) or 1 − b/d (50%)       1 − 3/8 = 5/8
 *   fmix.1  improper → mixed, with a picture: d 2–5, whole 1–3, never a whole result   7/2 = 3 1/2
 *   fmix.2  improper → mixed, symbols: d 2–10, value < 6, ~10% whole results (12/4 = 3)
 * Addition operands (מחוברים) are proper, non-zero fractions; a difference (הפרש) is never 0.
 *
 * The child fills the denominator box too, so "adding the denominators" (2/8 + 3/8 = 5/16) and
 * "subtracting the denominators" (7/9 − 2/9 = 5/0) can show and get their own misconception.
 * Reducing (צמצום) is never asked (5th-grade material), but a simpler equal answer (1/3 for 3/9, so
 * 12/9 → 1 1/3) is always accepted, and an equal answer with a denominator that does not come from the
 * well (10/16 for 5/8) is a nudge to simplify, never a miss: a right value must never be marked wrong.
 *
 * Collisions (plan Review Focus 6): the generators never emit an item where a tagged misconception's
 * value equals the answer. fadd.4 avoids half-shaded bars (and a sum of 2/3 of the well, where counting
 * the empty parts equals adding the denominators); fmix avoids quotient = remainder (15/4 → 3 3/4).
 *
 * Level parameters live here, keyed by level id, because LevelDef (ladders.ts) is shared.
 */
import type { Fraction, MathAnswer, MathCheck, MathExerciseRef, Misconception, MixedNumber, Rng, WellSpec } from '../core/types';
import type { LevelDef } from './ladders';
import { cmpFrac, formatMixed, fromMixed, gcd, reduce as reduceFrac, rngForRef, toMixed } from './fractions';

export interface WellLevelParams {
  form: WellSpec['form'];
  /** Ask for lowest terms (an option; false on every level so far). */
  reduce: boolean;
  fields: WellSpec['fields'];
  /** The raw result relative to 1. */
  sum: 'lt1' | 'le1' | 'gt1';
  minD: number;
  maxD: number;
  /** le1: share of sums that are exactly one whole. */
  wholeShare: number;
  /** Absent: '+'. */
  op?: '+' | '-' | 'convert';
  /** fadd.4: read the picture; the addends are boxes too. */
  ask?: 'picture';
  /** fadd.5: denominators taken from this list with probability `favouredShare`, else from the rest of the range. */
  favouredD?: number[];
  favouredShare?: number;
  /** fadd.6: the whole part of the first addend (inclusive range). */
  aWhole?: [number, number];
  /** fadd.6: share of items whose fraction parts reach the next whole (a.n + b.n ≥ d). */
  crossShare?: number;
  /** fsub.2: the minuend (מחוסר) is one whole, written d/d or 1. */
  minuendWhole?: boolean;
  /** fmix: the whole part of the answer (inclusive range). */
  quotient?: [number, number];
}

const FADD_BASE = { reduce: false, wholeShare: 0 } as const;

export const FADD_LEVEL_PARAMS: Record<string, WellLevelParams> = {
  'fadd.1': { form: 'fraction', reduce: false, fields: ['n', 'd'], sum: 'lt1', minD: 3, maxD: 10, wholeShare: 0 },
  'fadd.2': { form: 'fraction-or-whole', reduce: false, fields: ['n', 'd'], sum: 'le1', minD: 2, maxD: 10, wholeShare: 0.3 },
  'fadd.3': { form: 'mixed', reduce: false, fields: ['whole', 'n', 'd'], sum: 'gt1', minD: 3, maxD: 10, wholeShare: 0 },
  // phase 2 (falls)
  'fadd.4': { ...FADD_BASE, form: 'fraction-or-whole', fields: ['an', 'ad', 'bn', 'bd', 'n', 'd'], sum: 'le1', minD: 3, maxD: 8, wholeShare: 0.3, ask: 'picture' },
  'fadd.5': { ...FADD_BASE, form: 'fraction', fields: ['n', 'd'], sum: 'lt1', minD: 11, maxD: 50,
    favouredD: [12, 15, 17, 21, 36, 42, 50], favouredShare: 0.5 },
  'fadd.6': { ...FADD_BASE, form: 'mixed', fields: ['whole', 'n', 'd'], sum: 'gt1', minD: 3, maxD: 10, aWhole: [1, 3], crossShare: 0.4 },
};

export const FSUB_LEVEL_PARAMS: Record<string, WellLevelParams> = {
  'fsub.1': { ...FADD_BASE, op: '-', form: 'fraction', fields: ['n', 'd'], sum: 'lt1', minD: 3, maxD: 10 },
  'fsub.2': { ...FADD_BASE, op: '-', form: 'fraction', fields: ['n', 'd'], sum: 'lt1', minD: 3, maxD: 10, minuendWhole: true },
};

export const FMIX_LEVEL_PARAMS: Record<string, WellLevelParams> = {
  'fmix.1': { ...FADD_BASE, op: 'convert', form: 'mixed', fields: ['whole', 'n', 'd'], sum: 'gt1', minD: 2, maxD: 5, quotient: [1, 3] },
  'fmix.2': { ...FADD_BASE, op: 'convert', form: 'mixed', fields: ['whole', 'n', 'd'], sum: 'gt1', minD: 2, maxD: 10, quotient: [1, 5], wholeShare: 0.1 },
};

const PARAMS_BY_SKILL: Record<string, Record<string, WellLevelParams>> = {
  fadd: FADD_LEVEL_PARAMS, fsub: FSUB_LEVEL_PARAMS, fmix: FMIX_LEVEL_PARAMS,
};

/** Recovery (golden apple): small wells. */
const RECOVERY_MAX_D = 6;

/** Numerator pairs (a.n, b.n), both 1…d−1, whose sum satisfies the relation to d. */
function numeratorPairs(d: number, rel: 'lt1' | 'eq1' | 'gt1' | 'ge1'): [number, number][] {
  const out: [number, number][] = [];
  for (let x = 1; x < d; x++) {
    for (let y = 1; y < d; y++) {
      const s = x + y;
      if ((rel === 'lt1' && s < d) || (rel === 'eq1' && s === d) || (rel === 'gt1' && s > d) || (rel === 'ge1' && s >= d)) out.push([x, y]);
    }
  }
  return out;
}

function range(lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let x = lo; x <= hi; x++) out.push(x);
  return out;
}

/**
 * fadd.4: counting the empty parts of a bar (d − shaded) must never give the right numerator, so no bar
 * (and no well) is half shaded; and the well's empty part must not equal "adding the denominators"
 * ((d − N)/d = N/2d ⇔ 3N = 2d), so each wrong answer has one clear tag.
 */
function pictureSafe(d: number, x: number, y: number): boolean {
  const N = x + y;
  return 2 * x !== d && 2 * y !== d && 2 * N !== d && 3 * N !== 2 * d;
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

/** Level params for the exercise: recovery uses the level below in the skill (the first level stays). */
function paramsFor(ref: MathExerciseRef, def: LevelDef): WellLevelParams {
  const table = PARAMS_BY_SKILL[def.skill];
  const own = table?.[def.id];
  if (!table || !own) throw new Error(`genWell: no parameters for level ${def.id}`);
  if (ref.variant !== 'recovery') return own;
  const n = Number(def.id.slice(def.skill.length + 1));
  return table[`${def.skill}.${n - 1}`] ?? own;
}

interface Drawn { a: Fraction; b: Fraction; aWhole?: number; N: number }

/** Addition, both operands proper fractions (fadd.1–5). The phase-1 path draws exactly as before. */
function drawAdd(p: WellLevelParams, maxD: number, rng: Rng): Drawn {
  let rel: 'lt1' | 'eq1' | 'gt1';
  if (p.sum === 'le1') rel = rng.next() < p.wholeShare ? 'eq1' : 'lt1';
  else rel = p.sum;
  // a sum below 1 needs at least thirds (1/2 + 1/2 is already a whole)
  const minD = rel === 'eq1' ? Math.max(2, p.minD) : Math.max(3, p.minD);
  let d: number;
  let pairs: (d: number) => [number, number][] = (x) => numeratorPairs(x, rel);
  if (p.ask === 'picture') {
    pairs = (x) => numeratorPairs(x, rel).filter(([u, v]) => pictureSafe(x, u, v));
    d = rng.pick(range(minD, maxD).filter((x) => pairs(x).length > 0));
  } else if (p.favouredD && p.favouredShare !== undefined) {
    const fav = p.favouredD.filter((x) => x >= minD && x <= maxD);
    const rest = range(minD, maxD).filter((x) => !fav.includes(x));
    d = rng.next() < p.favouredShare ? rng.pick(fav) : rng.pick(rest);
  } else {
    d = rng.pick(range(minD, maxD));
  }
  const [an, bn] = rng.pick(pairs(d));
  return { a: { n: an, d }, b: { n: bn, d }, N: an + bn };
}

/** fadd.6: aWhole + a/d + b/d; `crossShare` of the items reach the next whole. */
function drawAddMixed(p: WellLevelParams, maxD: number, rng: Rng): Drawn {
  const [w0, w1] = p.aWhole!;
  const w = rng.int(w0, w1);
  const cross = rng.next() < (p.crossShare ?? 0);
  const d = rng.pick(range(Math.max(3, p.minD), maxD));
  const [an, bn] = rng.pick(numeratorPairs(d, cross ? 'ge1' : 'lt1'));
  return { a: { n: an, d }, b: { n: bn, d }, aWhole: w, N: w * d + an + bn };
}

/** fsub.1: a/d − b/d with 1 ≤ b < a < d. fsub.2: d/d − b/d or 1 − b/d. The difference is never 0. */
function drawSub(p: WellLevelParams, maxD: number, rng: Rng): Drawn {
  const d = rng.pick(range(Math.max(3, p.minD), maxD));
  if (p.minuendWhole) {
    const asOne = rng.next() < 0.5;
    const bn = rng.int(1, d - 1);
    return asOne
      ? { a: { n: 0, d }, b: { n: bn, d }, aWhole: 1, N: d - bn }
      : { a: { n: d, d }, b: { n: bn, d }, N: d - bn };
  }
  const pairs: [number, number][] = [];
  for (let x = 2; x < d; x++) for (let y = 1; y < x; y++) pairs.push([x, y]);
  const [an, bn] = rng.pick(pairs);
  return { a: { n: an, d }, b: { n: bn, d }, N: an - bn };
}

/**
 * fmix: the improper fraction (q·d + r)/d. Rejects q = r, where swapping the quotient and the
 * remainder would give the right answer (15/4 → 3 3/4). A whole result (r = 0) has q ≥ 2.
 */
function drawConvert(p: WellLevelParams, maxD: number, rng: Rng): Drawn {
  const [q0, q1] = p.quotient!;
  const d = rng.pick(range(p.minD, maxD));
  let q: number, r: number;
  if (rng.next() < p.wholeShare) {
    q = rng.int(Math.max(2, q0), q1);
    r = 0;
  } else {
    const cands: [number, number][] = [];
    for (let x = q0; x <= q1; x++) for (let y = 1; y < d; y++) if (x !== y) cands.push([x, y]);
    [q, r] = rng.pick(cands);
  }
  const N = q * d + r;
  return { a: { n: N, d }, b: { n: 0, d }, N };
}

/**
 * recovery (golden apple, gameplay §6.3): one level easier at `guided`, keyed by the original item
 * (fadd.4 → fadd.3, fsub.2 → fsub.1, fmix.2 → fmix.1; the first level of a skill stays); small wells
 * (≤ 6 parts), except fadd.5 as the level below fadd.6, whose point is the big denominator.
 */
export function genWell(ref: MathExerciseRef, def: LevelDef): WellSpec {
  if (def.skill !== 'fadd' && def.skill !== 'fsub' && def.skill !== 'fmix') {
    throw new Error(`genWell: level ${def.id} is not a fraction-well level`);
  }
  const p = paramsFor(ref, def);
  const recovery = ref.variant === 'recovery';
  const maxD = recovery && p.minD <= RECOVERY_MAX_D ? Math.min(p.maxD, RECOVERY_MAX_D) : p.maxD;
  const rng = rngForRef(ref);
  const op = p.op ?? '+';

  const x = op === 'convert' ? drawConvert(p, maxD, rng)
    : op === '-' ? drawSub(p, maxD, rng)
    : p.aWhole ? drawAddMixed(p, maxD, rng)
    : drawAdd(p, maxD, rng);
  const sum = { n: x.N, d: x.a.d };
  return {
    game: 'well',
    itemId: ref.itemId,
    step: recovery ? 'guided' : ref.step,
    seed: ref.seed,
    ...(ref.variant ? { variant: ref.variant } : {}),
    timerKey: op === 'convert' ? 'frac-convert' : 'frac-add',
    ...(p.op ? { op: p.op } : {}),
    a: x.a,
    b: x.b,
    ...(x.aWhole !== undefined ? { aWhole: x.aWhole } : {}),
    ...(p.ask ? { ask: p.ask } : {}),
    sum,
    form: p.form,
    reduce: p.reduce,
    expected: expectedOf(sum, p.form, p.reduce),
    fields: [...p.fields],
  };
}

const isCount = (x: number | null | undefined): x is number => x !== null && x !== undefined && Number.isInteger(x) && x >= 0;
const same = (x: Fraction, y: Fraction): boolean => cmpFrac(x, y) === 0;

/** The tag of a wrong result value (the value is already known to differ from the truth). */
function wrongResultTag(spec: WellSpec, value: Fraction, whole: number, n: number, d: number, N: number): Misconception {
  const op = spec.op ?? '+';
  const D = spec.a.d;
  const W = spec.aWhole ?? 0;
  if (op === 'convert') {
    // 23/6 → 5 3/6: the remainder written as the whole and the quotient as the numerator
    return whole === N % D && n === Math.floor(N / D) && d === D ? 'swapped-quotient-remainder' : 'other';
  }
  if (op === '+') {
    // מונה + מונה, מכנה + מכנה (the whole of a mixed addend kept): 1 1/4 + 2/4 → 1 3/8
    if (same(value, { n: W * 2 * D + spec.a.n + spec.b.n, d: 2 * D })) return 'added-denominators';
  } else if (same(value, { n: W * D + spec.a.n + spec.b.n, d: D })) {
    return 'added-instead';
  }
  if (W > 0) {
    // short of the truth by a whole number of wholes: 1 1/4 + 2/4 → 3/4; 1 3/4 + 2/4 → 1 1/4
    const gap = N * value.d - value.n * D; // (truth − value) · D · value.d
    if (gap > 0 && gap % (D * value.d) === 0) return 'dropped-whole';
  }
  if (spec.ask === 'picture' && N <= D && same(value, { n: D - N, d: D })) return 'counted-empty';
  return 'other';
}

/**
 * Right value in the wrong form → nudge (no try used):
 *   want-proper   a whole taken out, but the fraction part is still ≥ 1 (15/4 → 1 11/4; 12/4 → 2 4/4)
 *   want-whole    4/4 where the whole number 1 is asked (mixed form or reduce on)
 *   want-mixed    11/8 where 1 3/8 is asked (also with the whole box 0: 0 11/8)
 *   want-reduced  an equal fraction that is not in the asked terms (reduce on: not lowest terms;
 *                 reduce off: a denominator that doesn't divide the well's, e.g. 10/16 for 5/8);
 *                 also for a picture addend (4/14 for a bar of 7 parts)
 * Wrong values carry a misconception:
 *   added-denominators (+)          5/16 for 2/8 + 3/8
 *   subtracted-denominators (−)     a 0 typed as the denominator: 7/9 − 2/9 → 5/0
 *   added-instead (−)               9/9 for 7/9 − 2/9
 *   dropped-whole (mixed operand)   3/4 for 1 1/4 + 2/4
 *   swapped-quotient-remainder      5 3/6 for 23/6
 *   counted-empty (picture)         the empty parts counted: 2/3 for a bar with 1 of 3 shaded
 *   other
 * The picture's addends are checked first; any wrong box makes the answer wrong.
 */
export function checkWell(spec: WellSpec, a: MathAnswer): MathCheck {
  const expected = formatMixed(spec.expected);
  const wrong = (misconception: Misconception): MathCheck => ({ verdict: 'wrong', expected, misconception });
  if (a.game !== 'well') return wrong('other');

  // the truth is recomputed from the operands (never trusts the stored sum)
  const op = spec.op ?? '+';
  const D = spec.a.d;
  const A = (spec.aWhole ?? 0) * D + spec.a.n;
  const N = op === '-' ? A - spec.b.n : op === '+' ? A + spec.b.n : A;
  const truth = { n: N, d: D };

  // fadd.4: the addends read from the picture
  let addendNudge = false;
  if (spec.ask === 'picture') {
    const ad = a.addends;
    if (!ad) return wrong('other');
    const boxes: [number | null, number | null, number][] = [[ad.an, ad.ad, spec.a.n], [ad.bn, ad.bd, spec.b.n]];
    for (const [bn, bd, shaded] of boxes) {
      if (!isCount(bn) || !isCount(bd) || bd === 0) return wrong('other');
      const v = { n: bn, d: bd };
      if (!same(v, { n: shaded, d: D })) return wrong(same(v, { n: D - shaded, d: D }) ? 'counted-empty' : 'other');
      if (spec.reduce ? gcd(bn, bd) > 1 : D % bd !== 0) addendNudge = true;
    }
  }

  // parse the result boxes: an empty whole box is 0; a whole number alone needs no fraction part
  const whole = a.whole === null ? 0 : a.whole;
  if (!isCount(whole)) return wrong('other');
  if (op === '-' && a.d === 0) return wrong('subtracted-denominators');
  let n: number, d: number, hasFrac: boolean;
  if (a.d === null) {
    if (a.n !== null && a.n !== 0) return wrong('other');   // a numerator with no denominator
    if (a.whole === null) return wrong('other');            // nothing entered
    n = 0; d = 1; hasFrac = false;
  } else {
    if (!isCount(a.d) || a.d === 0 || !isCount(a.n)) return wrong('other');
    n = a.n; d = a.d; hasFrac = n > 0;
  }
  const value = fromMixed({ whole, n, d });

  if (!same(value, truth)) return wrong(wrongResultTag(spec, value, whole, n, d, N));

  const sumIsWhole = N % D === 0;
  if (spec.form === 'mixed' && hasFrac && n >= d && whole >= 1) return { verdict: 'nudge', reason: 'want-proper' };
  if (sumIsWhole && hasFrac && (spec.form === 'mixed' || spec.reduce)) return { verdict: 'nudge', reason: 'want-whole' };
  if (spec.form === 'mixed' && hasFrac && n >= d) return { verdict: 'nudge', reason: 'want-mixed' };
  if (hasFrac && (spec.reduce ? gcd(n, d) > 1 : D % d !== 0)) return { verdict: 'nudge', reason: 'want-reduced' };
  if (addendNudge) return { verdict: 'nudge', reason: 'want-reduced' };
  return { verdict: 'correct' };
}
