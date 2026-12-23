/**
 * Fraction comparison (מי גדול יותר?) and ordering (סידור שברים) (math-expert, M3 + M-CMP).
 *
 * The ladder (design/specs/math-ladders.md, math-phase2-pedagogy.md §2.4), one change per step:
 *   cmp.1  same denominator (מכנה שווה), picture             2/7 vs 5/7
 *   cmp.2  same numerator (מונה שווה), picture                1/3 vs 1/5, 2/3 vs 2/7
 *   cmp.3  related denominators (one divides the other),      3/4 vs 5/8, 2/4 = 1/2
 *          picture + symbols
 *   cmp.4  everything above mixed, symbols only (the picture flips in after the answer)
 *   ── phase 2 (the falls biome) ──
 *   cmp.5  wholes and zero: n = d (8/8, 1/1) or n = 0 (0/4) on a side, d ≤ 12, 25% equal
 *          (7/7 = 4/4, 0/4 = 0/8)                             8/8 vs 1/8, 1/1 vs 2/4, 5/10 vs 5/5
 *   cmp.6  compare to ½ (השוואה לחצי): unrelated denominators, one side below ½ and the other
 *          above it (or one side exactly ½), never equal; the ½ line at guided/plain
 *                                                            3/8 vs 7/10, 1/2 vs 5/7, 5/9 vs 2/6
 *   cmp.7  the mix of cmp.1–6 in the sign form (< = >), d ≤ 12, 15% equal
 *   cmp.8  order 4 fractions from the smallest (game 'order'): same d, unit fractions, same n
 * Phase-1 levels are proper fractions with d 2…10; phase 2 adds 0/d and d/d (never improper).
 *
 * Misconceptions built into the item mix:
 *   - "bigger denominator means bigger fraction": cmp.2 is all about it; cmp.3/4 and cmp.6 hold
 *     ~50% traps where the fraction with both bigger numbers is the smaller one (3/4 vs 5/8,
 *     3/8 vs 2/3), and ~50% where it isn't, so no shortcut pays off; cmp.5 has 5/10 vs 5/5;
 *     cmp.8's unit and same-numerator sets are ordered against it;
 *   - "different-looking fractions can't be equal": equivalents (2/4 = 1/2), equal wholes
 *     (7/7 = 4/4) and equal zeros (0/4 = 0/8, tagged `zero-numerator` when missed).
 * The answer side is balanced: the bigger fraction is left or right with equal chance.
 *
 * Level parameters live here, keyed by level id, because LevelDef (ladders.ts) is shared.
 */
import type { CompareSpec, Fraction, MathAnswer, MathCheck, MathExerciseRef, OrderSpec, Rng } from '../core/types';
import type { LevelDef } from './ladders';
import { cmpFrac, formatFraction, rngForRef } from './fractions';

/** whole-zero (cmp.5): a side is d/d or 0/d. half (cmp.6): the two sides on opposite sides of ½. */
export type CompareRelation = 'same-d' | 'same-n' | 'related' | 'whole-zero' | 'half';
export type OrderSet = 'same-d' | 'unit' | 'same-n';

export interface CompareLevelParams {
  view: CompareSpec['view'];
  /** Relative weights of the relation between the two fractions. */
  relations: Partial<Record<CompareRelation, number>>;
  /** Largest denominator. */
  maxD: number;
  /** Share of exercises whose answer is "שווה". */
  equalShare: number;
  /**
   * Equal pairs: the same fraction twice (cmp.1/2), a true equivalent with another denominator (cmp.3/4),
   * equal wholes or zeros (cmp.5: 7/7 = 4/4, 0/4 = 0/8), or both of the last two (cmp.7).
   */
  equalFrom: 'identical' | 'equivalent' | 'whole-zero' | 'mixed';
  /** same-n: share of unit fractions (numerator 1). */
  unitShare: number;
  /** related, half: share of traps (the fraction with both bigger numbers is the smaller one). */
  trapShare: number;
  /** Answer form: pick (absent; tap the bigger side), sign (< = >), or order (a separate game). */
  form?: 'pick' | 'sign' | 'order';
  /** whole-zero: share of unequal pairs with a zero side (the spec caps 0/d vs n/d at 30%: too easy). */
  zeroShare?: number;
  /** half: share of pairs with one side exactly ½ (half of them written 1/2). */
  halfExactShare?: number;
  /** half: draw the ½ line at guided and plain (gone at solo). */
  halfLine?: boolean;
  /** order: relative weights of the set kinds. */
  orderSets?: Partial<Record<OrderSet, number>>;
}

export const CMP_LEVEL_PARAMS: Record<string, CompareLevelParams> = {
  'cmp.1': { view: 'picture', relations: { 'same-d': 1 }, maxD: 10, equalShare: 0.12, equalFrom: 'identical', unitShare: 0, trapShare: 0 },
  'cmp.2': { view: 'picture', relations: { 'same-n': 1 }, maxD: 10, equalShare: 0.12, equalFrom: 'identical', unitShare: 0.5, trapShare: 0 },
  'cmp.3': { view: 'picture+symbols', relations: { related: 1 }, maxD: 10, equalShare: 0.2, equalFrom: 'equivalent', unitShare: 0, trapShare: 0.5 },
  'cmp.4': {
    view: 'symbols', relations: { 'same-d': 0.25, 'same-n': 0.25, related: 0.5 }, maxD: 10,
    equalShare: 0.15, equalFrom: 'equivalent', unitShare: 0.5, trapShare: 0.5,
  },
  // ── phase 2 ──
  'cmp.5': {
    view: 'symbols', form: 'pick', relations: { 'whole-zero': 1 }, maxD: 12,
    equalShare: 0.25, equalFrom: 'whole-zero', unitShare: 0, trapShare: 0, zeroShare: 0.25,
  },
  'cmp.6': {
    view: 'symbols', form: 'pick', relations: { half: 1 }, maxD: 12,
    equalShare: 0, equalFrom: 'equivalent', unitShare: 0, trapShare: 0.5, halfExactShare: 0.2, halfLine: true,
  },
  'cmp.7': {
    view: 'symbols', form: 'sign',
    relations: { 'same-d': 0.15, 'same-n': 0.15, related: 0.25, 'whole-zero': 0.2, half: 0.25 }, maxD: 12,
    equalShare: 0.15, equalFrom: 'mixed', unitShare: 0.5, trapShare: 0.5, zeroShare: 0.25, halfExactShare: 0.2,
  },
  'cmp.8': {
    view: 'symbols', form: 'order', relations: {}, maxD: 10,
    equalShare: 0, equalFrom: 'identical', unitShare: 0, trapShare: 0,
    orderSets: { 'same-d': 1, unit: 1, 'same-n': 1 },
  },
};

/** Recovery (golden apple): small bars. */
const RECOVERY_MAX_D = 6;

type Pair = [Fraction, Fraction];

function range(lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let i = lo; i <= hi; i++) out.push(i);
  return out;
}

function weightedPick<K extends string>(rng: Rng, weights: Partial<Record<K, number>>): K {
  const entries = (Object.entries(weights) as [K, number][]).filter(([, w]) => w > 0);
  if (entries.length === 0) throw new Error('compare: no relation weights');
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let x = rng.next() * total;
  for (const [k, w] of entries) {
    x -= w;
    if (x < 0) return k;
  }
  return entries[entries.length - 1]![0];
}

/** Pick from the first non-empty pool. */
function pickFrom(rng: Rng, ...pools: Pair[][]): Pair {
  const pool = pools.find((p) => p.length > 0);
  if (!pool) throw new Error('compare: empty pair pool');
  return rng.pick(pool);
}

/** The smaller fraction has both the bigger numerator and the bigger denominator. */
function isTrap(a: Fraction, b: Fraction): boolean {
  const c = cmpFrac(a, b);
  const [small, big] = c < 0 ? [a, b] : [b, a];
  return c !== 0 && small.n > big.n && small.d > big.d;
}

interface RelatedPool { traps: Pair[]; others: Pair[]; equal: Pair[] }
const relatedCache = new Map<number, RelatedPool>();

/**
 * Unordered related-denominator pairs (small d first, d2 a multiple of d1), split into traps,
 * other unequal pairs and equivalents. Equal numerators are left out: those are same-n pairs.
 */
function relatedPool(maxD: number): RelatedPool {
  const hit = relatedCache.get(maxD);
  if (hit) return hit;
  const traps: Pair[] = [], others: Pair[] = [], equal: Pair[] = [];
  for (const d1 of range(2, maxD)) {
    for (let d2 = d1 * 2; d2 <= maxD; d2 += d1) {
      for (const n1 of range(1, d1 - 1)) {
        for (const n2 of range(1, d2 - 1)) {
          if (n2 === n1) continue;
          const a = { n: n1, d: d1 }, b = { n: n2, d: d2 };
          const c = cmpFrac(a, b);
          if (c === 0) { equal.push([a, b]); continue; }
          // b has the bigger denominator; a trap is when it also has the bigger numerator yet is smaller
          if (n2 > n1 && c > 0) traps.push([a, b]);
          else others.push([a, b]);
        }
      }
    }
  }
  const pool = { traps, others, equal };
  relatedCache.set(maxD, pool);
  return pool;
}

/** cmp.6 buckets: one side written 1/2, one side another form of ½ (3/6), or strictly opposite sides. */
interface HalfPool { one: RelatedPool; half: RelatedPool; strict: RelatedPool }
const halfCache = new Map<number, HalfPool>();

/**
 * Unordered proper pairs with unrelated denominators (neither divides the other) and different
 * numerators, on opposite sides of ½ (2n − d of opposite signs) or with exactly one side equal to ½.
 */
function halfPool(maxD: number): HalfPool {
  const hit = halfCache.get(maxD);
  if (hit) return hit;
  const mk = (): RelatedPool => ({ traps: [], others: [], equal: [] });
  const pool: HalfPool = { one: mk(), half: mk(), strict: mk() };
  for (const d1 of range(2, maxD)) {
    for (const d2 of range(d1 + 1, maxD)) {
      if (d2 % d1 === 0) continue; // d1 < d2, so d1 never a multiple of d2
      for (const n1 of range(1, d1 - 1)) {
        for (const n2 of range(1, d2 - 1)) {
          if (n1 === n2) continue;
          const s1 = Math.sign(2 * n1 - d1), s2 = Math.sign(2 * n2 - d2);
          if (s1 * s2 > 0 || (s1 === 0 && s2 === 0)) continue;
          const a = { n: n1, d: d1 }, b = { n: n2, d: d2 };
          const half = s1 === 0 ? a : s2 === 0 ? b : null;
          const bucket = half === null ? pool.strict : half.d === 2 ? pool.one : pool.half;
          (isTrap(a, b) ? bucket.traps : bucket.others).push([a, b]);
        }
      }
    }
  }
  halfCache.set(maxD, pool);
  return pool;
}

/** cmp.5: an unequal pair with a whole (d/d) or a zero (0/d) on one side. */
function wholeZeroPair(rng: Rng, p: CompareLevelParams, maxD: number): Pair {
  if (rng.next() < (p.zeroShare ?? 0)) {
    const d = rng.pick(range(2, maxD));
    // 0/d vs n/d, or 0/d vs d/d (same denominator)
    const n = rng.next() < 0.6 ? rng.pick(range(1, d - 1)) : d;
    return [{ n: 0, d }, { n, d }];
  }
  const kind = rng.next();
  if (kind < 0.4) { // d/d vs n/d: 8/8 vs 1/8
    const d = rng.pick(range(2, maxD));
    return [{ n: d, d }, { n: rng.pick(range(1, d - 1)), d }];
  }
  if (kind < 0.8) { // n/n vs n/d, d > n: 5/5 vs 5/10 (the whole has the smaller denominator)
    const n = rng.pick(range(2, maxD - 1));
    return [{ n, d: n }, { n, d: rng.pick(range(n + 1, maxD)) }];
  }
  // 1/1 vs n/d, n ≥ 2: 1/1 vs 2/4, 1/1 vs 8/9
  const d = rng.pick(range(3, maxD));
  return [{ n: 1, d: 1 }, { n: rng.pick(range(2, d - 1)), d }];
}

/** Equal wholes (7/7 = 4/4, 1/1 = 3/3) or equal zeros (0/4 = 0/8), always with different denominators. */
function wholeZeroEqual(rng: Rng, maxD: number): Pair {
  const zero = rng.next() < 0.5;
  const [d1, d2] = rng.shuffle(range(zero ? 2 : 1, maxD)).slice(0, 2) as [number, number];
  return zero ? [{ n: 0, d: d1 }, { n: 0, d: d2 }] : [{ n: d1, d: d1 }, { n: d2, d: d2 }];
}

/** One unequal pair of the relation, unordered. */
function unequalPair(rng: Rng, rel: CompareRelation, p: CompareLevelParams, maxD: number): Pair {
  if (rel === 'same-d') {
    const d = rng.pick(range(3, maxD)); // 1/2 is the only proper half, so d ≥ 3
    const [n1, n2] = rng.shuffle(range(1, d - 1)).slice(0, 2) as [number, number];
    return [{ n: n1, d }, { n: n2, d }];
  }
  if (rel === 'same-n') {
    const unit = rng.next() < p.unitShare;
    const n = unit ? 1 : rng.pick(range(2, maxD - 2));
    const [d1, d2] = rng.shuffle(range(n + 1, maxD)).slice(0, 2) as [number, number];
    return [{ n, d: d1 }, { n, d: d2 }];
  }
  if (rel === 'whole-zero') return wholeZeroPair(rng, p, maxD);
  if (rel === 'half') {
    const pool = halfPool(maxD);
    const exact = rng.next() < (p.halfExactShare ?? 0);
    const bucket = !exact ? pool.strict : rng.next() < 0.5 ? pool.one : pool.half;
    const wantTrap = rng.next() < p.trapShare;
    return wantTrap ? pickFrom(rng, bucket.traps, bucket.others) : pickFrom(rng, bucket.others, bucket.traps);
  }
  const pool = relatedPool(maxD);
  const wantTrap = rng.next() < p.trapShare;
  const first = wantTrap ? pool.traps : pool.others;
  return rng.pick(first.length > 0 ? first : pool.traps.length > 0 ? pool.traps : pool.others);
}

function equalPair(rng: Rng, p: CompareLevelParams, maxD: number): Pair {
  if (p.equalFrom === 'whole-zero') return wholeZeroEqual(rng, maxD);
  if (p.equalFrom === 'mixed') return rng.next() < 0.6 ? rng.pick(relatedPool(maxD).equal) : wholeZeroEqual(rng, maxD);
  if (p.equalFrom === 'equivalent') return rng.pick(relatedPool(maxD).equal);
  const d = rng.pick(range(2, maxD));
  const n = rng.pick(range(1, d - 1));
  return [{ n, d }, { n, d }];
}

/** Level params for the exercise: recovery uses the level below (cmp.1 stays cmp.1). */
function paramsFor(ref: MathExerciseRef, def: LevelDef): CompareLevelParams {
  const own = CMP_LEVEL_PARAMS[def.id];
  if (!own) throw new Error(`genCompare: no parameters for level ${def.id}`);
  if (ref.variant !== 'recovery') return own;
  const n = Number(def.id.slice('cmp.'.length));
  return CMP_LEVEL_PARAMS[`cmp.${n - 1}`] ?? own;
}

/** Indices of the items, smallest value first (cross-multiplication; values are distinct). */
function sortedIndices(items: Fraction[]): number[] {
  return items.map((_, i) => i).sort((i, j) => cmpFrac(items[i]!, items[j]!));
}

/** cmp.8: four distinct fractions of one set kind, shuffled, never already in order on the shelf. */
function genOrder(ref: MathExerciseRef, p: CompareLevelParams, rng: Rng): OrderSpec {
  const set = weightedPick(rng, p.orderSets ?? { 'same-d': 1 });
  let items: Fraction[];
  if (set === 'same-d') { // 2/5 1/5 4/5 3/5: needs 4 numerators, so d ≥ 5
    const d = rng.pick(range(5, p.maxD));
    items = rng.shuffle(range(1, d - 1)).slice(0, 4).map((n) => ({ n, d }));
  } else if (set === 'unit') { // 1/8 1/5 1/4 1/6
    items = rng.shuffle(range(2, p.maxD)).slice(0, 4).map((d) => ({ n: 1, d }));
  } else { // 2/3 2/5 2/7 2/9: 4 denominators above n, so n ≤ maxD − 4
    const n = rng.pick(range(2, p.maxD - 4));
    items = rng.shuffle(range(n + 1, p.maxD)).slice(0, 4).map((d) => ({ n, d }));
  }
  let answer = sortedIndices(items);
  for (let tries = 0; tries < 8 && answer.every((x, i) => x === i); tries++) {
    items = rng.shuffle(items);
    answer = sortedIndices(items);
  }
  if (answer.every((x, i) => x === i)) { // still sorted: swap the first two (deterministic, rare)
    items = [items[1]!, items[0]!, ...items.slice(2)];
    answer = sortedIndices(items);
  }
  return {
    game: 'order',
    itemId: ref.itemId,
    step: ref.step,
    seed: ref.seed,
    ...(ref.variant ? { variant: ref.variant } : {}),
    timerKey: 'frac-order',
    items,
    answer,
  };
}

/**
 * cmp.1–cmp.7 → a compare exercise; cmp.8 → an order exercise (game 'order').
 * recovery (golden apple, gameplay §6.3): one level easier at `guided`, keyed by the original
 * item: cmp.N → a cmp.(N−1) exercise (so cmp.8 → a cmp.7 sign pair); cmp.1 → cmp.1. Small bars
 * (≤ 6 parts), never "equal".
 */
export function genCompare(ref: MathExerciseRef, def: LevelDef): CompareSpec | OrderSpec {
  if (def.skill !== 'cmp') throw new Error(`genCompare: level ${def.id} is not a comparison level`);
  const p = paramsFor(ref, def);
  const recovery = ref.variant === 'recovery';
  const rng = rngForRef(ref);
  if (p.form === 'order') return genOrder(ref, p, rng);
  const maxD = recovery ? Math.min(p.maxD, RECOVERY_MAX_D) : p.maxD;

  const equal = !recovery && rng.next() < p.equalShare;
  let pair: Pair;
  if (equal) pair = equalPair(rng, p, maxD);
  else pair = unequalPair(rng, weightedPick(rng, p.relations), p, maxD);
  const [left, right] = rng.next() < 0.5 ? pair : [pair[1], pair[0]];

  const step = recovery ? 'guided' : ref.step;
  const c = cmpFrac(left, right);
  return {
    game: 'compare',
    itemId: ref.itemId,
    step,
    seed: ref.seed,
    ...(ref.variant ? { variant: ref.variant } : {}),
    timerKey: 'frac-compare',
    left: { ...left },
    right: { ...right },
    answer: c > 0 ? 'left' : c < 0 ? 'right' : 'equal',
    view: p.view,
    ...(p.form === 'sign' ? { form: 'sign' as const } : {}),
    ...(p.halfLine && step !== 'solo' ? { halfLine: true } : {}),
  };
}

const SIGN = { left: '>', right: '<', equal: '=' } as const;

/**
 * The truth is recomputed from the fractions (never trusts a stored answer). The sign form uses
 * the same choices (`>` ⇔ left, `<` ⇔ right, `=` ⇔ equal). Tags, in order: zero-numerator (0/4 vs 0/8
 * called unequal), bigger-denominator-bigger (picked the side with the bigger מכנה), else other.
 */
export function checkCompare(spec: CompareSpec, a: MathAnswer): MathCheck {
  const c = cmpFrac(spec.left, spec.right);
  const truth = c > 0 ? 'left' : c < 0 ? 'right' : 'equal';
  const expected = `${formatFraction(spec.left)} ${SIGN[truth]} ${formatFraction(spec.right)}`;
  if (a.game !== 'compare' || !(a.choice === 'left' || a.choice === 'right' || a.choice === 'equal')) {
    return { verdict: 'wrong', expected, misconception: 'other' };
  }
  if (a.choice === truth) return { verdict: 'correct' };
  if (a.choice !== 'equal') {
    if (spec.left.n === 0 && spec.right.n === 0) return { verdict: 'wrong', expected, misconception: 'zero-numerator' };
    const chosen = a.choice === 'left' ? spec.left : spec.right;
    const other = a.choice === 'left' ? spec.right : spec.left;
    if (chosen.d > other.d) return { verdict: 'wrong', expected, misconception: 'bigger-denominator-bigger' };
  }
  return { verdict: 'wrong', expected, misconception: 'other' };
}

/**
 * cmp.8: the exact order, smallest first; recomputed from the items. Tags:
 *   - bigger-denominator-bigger: a same-numerator set (unit fractions included) exactly reversed,
 *     i.e. ordered by growing מכנה;
 *   - reversed-order: any other exact reverse (largest first);
 *   - other, with `cells` = the wrong slots ({ row: 'part', col: slot }).
 * Expected: '1/10 → 1/8 → 1/5 → 1/2' (LTR, as in the notebook).
 */
export function checkOrder(spec: OrderSpec, a: MathAnswer): MathCheck {
  const truth = sortedIndices(spec.items);
  const expected = truth.map((i) => formatFraction(spec.items[i]!)).join(' → ');
  const k = spec.items.length;
  if (a.game !== 'order' || !Array.isArray(a.order) || a.order.length !== k) {
    return { verdict: 'wrong', expected, misconception: 'other' };
  }
  const order = a.order;
  const seen = new Set<number>();
  for (const x of order) if (Number.isInteger(x) && x >= 0 && x < k) seen.add(x);
  if (seen.size !== k) return { verdict: 'wrong', expected, misconception: 'other' };
  if (order.every((x, i) => x === truth[i])) return { verdict: 'correct' };
  if (order.every((x, i) => x === truth[k - 1 - i])) {
    const sameN = spec.items.every((f) => f.n === spec.items[0]!.n);
    return { verdict: 'wrong', expected, misconception: sameN ? 'bigger-denominator-bigger' : 'reversed-order' };
  }
  const cells = order.flatMap((x, i) => (x !== truth[i] ? [{ row: 'part' as const, col: i }] : []));
  return { verdict: 'wrong', expected, cells, misconception: 'other' };
}
