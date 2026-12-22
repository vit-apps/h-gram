/**
 * Fraction comparison (מי גדול יותר?) (math-expert, M3).
 *
 * The ladder (design/specs/math-ladders.md, gameplay §1), one change per step:
 *   cmp.1  same denominator (מכנה שווה), picture             2/7 vs 5/7
 *   cmp.2  same numerator (מונה שווה), picture                1/3 vs 1/5, 2/3 vs 2/7
 *   cmp.3  related denominators (one divides the other),      3/4 vs 5/8, 2/4 = 1/2
 *          picture + symbols
 *   cmp.4  everything above mixed, symbols only (the picture flips in after the answer)
 * Proper fractions only (0 < n < d), denominators 2…10, so every bar fits the picture.
 *
 * Misconceptions built into the item mix:
 *   - "bigger denominator means bigger fraction": cmp.2 is all about it (the bigger מכנה is
 *     always the smaller fraction); cmp.3/4 contain ~50% traps like 3/4 vs 5/8, where the
 *     fraction with the bigger numbers is the smaller one, and ~50% where it isn't, so no
 *     shortcut ("bigger numbers win" or "bigger numbers lose") pays off;
 *   - "different-looking fractions can't be equal": cmp.3/4 equal pairs are true equivalents
 *     (2/4 = 1/2, 6/8 = 3/4).
 * The answer side is balanced: the bigger fraction is left or right with equal chance.
 *
 * Level parameters live here, keyed by level id, because LevelDef (ladders.ts) is shared;
 * ladders.ts lists the ids cmp.1…cmp.4, and a test checks the two agree.
 */
import type { CompareSpec, Fraction, MathAnswer, MathCheck, MathExerciseRef, Rng } from '../core/types';
import type { LevelDef } from './ladders';
import { cmpFrac, formatFraction, rngForRef } from './fractions';

export type CompareRelation = 'same-d' | 'same-n' | 'related';

export interface CompareLevelParams {
  view: CompareSpec['view'];
  /** Relative weights of the relation between the two fractions. */
  relations: Partial<Record<CompareRelation, number>>;
  /** Largest denominator. */
  maxD: number;
  /** Share of exercises whose answer is "שווה". */
  equalShare: number;
  /** Equal pairs: the same fraction twice (cmp.1/2) or a true equivalent with another denominator (cmp.3/4). */
  equalFrom: 'identical' | 'equivalent';
  /** same-n: share of unit fractions (numerator 1). */
  unitShare: number;
  /** related: share of traps (the fraction with both bigger numbers is the smaller one). */
  trapShare: number;
}

export const CMP_LEVEL_PARAMS: Record<string, CompareLevelParams> = {
  'cmp.1': { view: 'picture', relations: { 'same-d': 1 }, maxD: 10, equalShare: 0.12, equalFrom: 'identical', unitShare: 0, trapShare: 0 },
  'cmp.2': { view: 'picture', relations: { 'same-n': 1 }, maxD: 10, equalShare: 0.12, equalFrom: 'identical', unitShare: 0.5, trapShare: 0 },
  'cmp.3': { view: 'picture+symbols', relations: { related: 1 }, maxD: 10, equalShare: 0.2, equalFrom: 'equivalent', unitShare: 0, trapShare: 0.5 },
  'cmp.4': {
    view: 'symbols', relations: { 'same-d': 0.25, 'same-n': 0.25, related: 0.5 }, maxD: 10,
    equalShare: 0.15, equalFrom: 'equivalent', unitShare: 0.5, trapShare: 0.5,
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
  const pool = relatedPool(maxD);
  const wantTrap = rng.next() < p.trapShare;
  const first = wantTrap ? pool.traps : pool.others;
  return rng.pick(first.length > 0 ? first : pool.traps.length > 0 ? pool.traps : pool.others);
}

function equalPair(rng: Rng, p: CompareLevelParams, maxD: number): Pair {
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

/**
 * recovery (golden apple, gameplay §6.3): one level easier at `guided`, keyed by the original
 * item: cmp.N → a cmp.(N−1) exercise; cmp.1 → cmp.1. Small bars (≤ 6 parts), never "equal".
 */
export function genCompare(ref: MathExerciseRef, def: LevelDef): CompareSpec {
  if (def.skill !== 'cmp') throw new Error(`genCompare: level ${def.id} is not a comparison level`);
  const p = paramsFor(ref, def);
  const recovery = ref.variant === 'recovery';
  const maxD = recovery ? Math.min(p.maxD, RECOVERY_MAX_D) : p.maxD;
  const rng = rngForRef(ref);

  const equal = !recovery && rng.next() < p.equalShare;
  let pair: Pair;
  if (equal) pair = equalPair(rng, p, maxD);
  else pair = unequalPair(rng, weightedPick(rng, p.relations), p, maxD);
  const [left, right] = rng.next() < 0.5 ? pair : [pair[1], pair[0]];

  const c = cmpFrac(left, right);
  return {
    game: 'compare',
    itemId: ref.itemId,
    step: recovery ? 'guided' : ref.step,
    seed: ref.seed,
    ...(ref.variant ? { variant: ref.variant } : {}),
    timerKey: 'frac-compare',
    left: { ...left },
    right: { ...right },
    answer: c > 0 ? 'left' : c < 0 ? 'right' : 'equal',
    view: p.view,
  };
}

const SIGN = { left: '>', right: '<', equal: '=' } as const;

/** The truth is recomputed from the fractions (never trusts a stored answer). */
export function checkCompare(spec: CompareSpec, a: MathAnswer): MathCheck {
  const c = cmpFrac(spec.left, spec.right);
  const truth = c > 0 ? 'left' : c < 0 ? 'right' : 'equal';
  const expected = `${formatFraction(spec.left)} ${SIGN[truth]} ${formatFraction(spec.right)}`;
  if (a.game !== 'compare' || !(a.choice === 'left' || a.choice === 'right' || a.choice === 'equal')) {
    return { verdict: 'wrong', expected, misconception: 'other' };
  }
  if (a.choice === truth) return { verdict: 'correct' };
  if (a.choice !== 'equal') {
    const chosen = a.choice === 'left' ? spec.left : spec.right;
    const other = a.choice === 'left' ? spec.right : spec.left;
    if (chosen.d > other.d) return { verdict: 'wrong', expected, misconception: 'bigger-denominator-bigger' };
  }
  return { verdict: 'wrong', expected, misconception: 'other' };
}
