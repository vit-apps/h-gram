/**
 * Rounding and the product estimate, עיגול ואומדן (math-phase2-pedagogy §3.4). math-expert (plan 2026-12-23 §C, task M-ROUND).
 * An exercise is a pure function of (itemId, step, seed, variant).
 *
 * The ladder (one new thing per level):
 *   round.1  to tens, 2–3 digits, no carry past the place                  47 → 50; 45 → 50; 44 → 40
 *   round.2  to tens OR hundreds, 3–4 digits, carries past the place (30%)  396 → 400; 2,950 → 3,000
 *   round.3  the worksheet table: one number, 4 fields (10 / 100 / 1000 / 10000), 5 digits (20% 4 digits ≥ 5,000),
 *            the double-rounding trap (30%)                                  48,450 → 48,450 / 48,500 / 48,000 / 50,000
 *   round.4  estimate a product: 2–3 digits × 2 digits, each factor rounded to its highest place, half up
 *                                                                            676 × 83 → 700 × 80 = 56,000
 * Every level has the deciding digit exactly 5 in 20% of items (the "5 ומעלה" rule).
 *
 * Steps: `guided` round.1–3: each field is a pair of station tiles (the lower and the upper round number, LTR);
 * `plain` and `solo`: keypad numbers. round.4 at guided and plain: the exercise tile ('700 × 80'), then the
 * estimate number; at solo only the number. Recovery (golden apple): round.N plays round.(N−1) at guided;
 * round.1 plays 2-digit numbers without a half or a carry.
 *
 * Spec fields: `n` is the number (round.4: the exact product a × b); `places` is one place per field (round.4: the
 * places the two factors round to); `product` (round.4) is [a, b]. The checkers recompute every truth from these
 * fields (never from the stored `answer`s).
 *
 * Tags, in this order: wrong-place (the rounding at a neighbouring place), truncated (rounded down although the
 * rule says up), double-rounding (rounded from the previous column, or along the chain from the tens), not-zeroed
 * (the place is right but the lower digits were kept), other.
 */
import type { CellRef, MathAnswer, MathCheck, MathExerciseRef, Misconception, MathPart, MathTile, PartValue, Rng, RoundSpec } from '../core/types';
import type { LevelDef, Range } from './ladders';
import { rngForRef } from './fractions';

export type RoundPlace = 10 | 100 | 1000 | 10000;

export interface RoundLevelParams {
  /** single: one place per item (picked from `places`); table: every place, one field each; estimate: a × b. */
  kind: 'single' | 'table' | 'estimate';
  places: RoundPlace[];
  /** Digits of n (estimate: of the first factor). */
  digits: Range;
  /** estimate: digits of the second factor. */
  bDigits?: Range;
  /** table: share of 4-digit numbers (then n ≥ 5,000, so the ten-thousands field is 10,000). */
  shortShare?: number;
  /** The deciding digit is exactly 5 (at some place / in some factor). */
  halfShare: number;
  /** Rounding up carries past the place digit (it is 9): 396 → 400, 69,794 → 70,000. */
  cascadeShare: number;
  /** Rounding the previous column's value gives a different answer (table; estimate: the first factor). */
  doubleRoundTrap: number;
}

export const ROUND_LEVEL_PARAMS: Record<string, RoundLevelParams> = {
  'round.1': { kind: 'single', places: [10], digits: [2, 3], halfShare: 0.2, cascadeShare: 0, doubleRoundTrap: 0 },
  'round.2': { kind: 'single', places: [10, 100], digits: [3, 4], halfShare: 0.2, cascadeShare: 0.3, doubleRoundTrap: 0 },
  'round.3': { kind: 'table', places: [10, 100, 1000, 10000], digits: [4, 5], shortShare: 0.2,
    halfShare: 0.2, cascadeShare: 0.3, doubleRoundTrap: 0.3 },
  'round.4': { kind: 'estimate', places: [], digits: [2, 3], bDigits: [2, 2], halfShare: 0.2, cascadeShare: 0, doubleRoundTrap: 0.2 },
};

/** round.1's golden-apple form. */
const RECOVERY_1: RoundLevelParams = { kind: 'single', places: [10], digits: [2, 2], halfShare: 0, cascadeShare: 0, doubleRoundTrap: 0 };

const PLACE_KEY: Record<RoundPlace, string> = { 10: 'tens', 100: 'hundreds', 1000: 'thousands', 10000: 'ten-thousands' };
const MAX_TRIES = 400;

// ───────────────────────── Rounding helpers ─────────────────────────

/** Half up ("5 ומעלה – מעגלים למעלה"), for non-negative integers. */
export function roundTo(n: number, p: number): number {
  return Math.floor((n + p / 2) / p) * p;
}
const floorTo = (n: number, p: number): number => n - (n % p);
const digitAt = (n: number, pos: number): number => Math.floor(n / 10 ** pos) % 10;
const zeros = (p: number): number => Math.round(Math.log10(p));
const highestPlace = (x: number): number => 10 ** (String(x).length - 1);

/** The two stations around n at place p (the lower and the upper round number). */
export function roundStations(n: number, p: number): [number, number] {
  const lo = floorTo(n, p);
  return [lo, lo + p];
}
/** Rounding the previous column's (correct) value: round(round(n, p/10), p). */
const fromPrevious = (n: number, p: number): number => roundTo(roundTo(n, p / 10), p);
/** Rounding along the chain from the tens: 1,445 → 1,450 → 1,500 → 2,000. */
function chained(n: number, p: number): number {
  let c = roundTo(n, 10);
  for (let q = 100; q <= p; q *= 10) c = roundTo(c, q);
  return c;
}
const roundsUp = (n: number, p: number): boolean => roundTo(n, p) > floorTo(n, p);
const isHalfAt = (n: number, p: number): boolean => digitAt(n, zeros(p) - 1) === 5;
const isCascadeAt = (n: number, p: number): boolean => roundsUp(n, p) && digitAt(n, zeros(p)) === 9;
const isTrapAt = (n: number, p: number): boolean => p >= 100 && fromPrevious(n, p) !== roundTo(n, p);
/** The trap value can be named: it is not the rounding at the next place up (9,450: 10,000 is both). */
const isNameableTrapAt = (n: number, p: number): boolean => isTrapAt(n, p) && fromPrevious(n, p) !== roundTo(n, p * 10);

// ───────────────────────── Generators ─────────────────────────

function randomDigits(rng: Rng, len: number, minTop = 1): number[] {
  const ds: number[] = [];
  for (let i = 0; i < len; i++) ds.push(rng.int(0, 9));
  ds[len - 1] = rng.int(minTop, 9);
  return ds; // ones first
}
const valueOf = (ds: readonly number[]): number => ds.reduce((s, d, i) => s + d * 10 ** i, 0);

function genSingle(rng: Rng, p: RoundLevelParams): { n: number; places: RoundPlace[] } {
  // The features are drawn once, before the retries, so a rejection never biases the shares.
  const place = rng.pick(p.places);
  const wantHalf = rng.next() < p.halfShare;
  const wantCascade = rng.next() < p.cascadeShare;
  let last = { n: 47, places: [10 as RoundPlace] };
  for (let t = 0; t < MAX_TRIES; t++) {
    const len = rng.int(p.digits[0], p.digits[1]);
    const k = zeros(place);
    const ds = randomDigits(rng, len);
    if (wantHalf) ds[k - 1] = 5;
    if (wantCascade) {
      ds[k] = 9;
      if (!wantHalf) ds[k - 1] = rng.int(6, 9);
    }
    const n = valueOf(ds);
    last = { n, places: [place] };
    if (n % place === 0 || String(n).length !== len) continue;
    if (isHalfAt(n, place) !== wantHalf || isCascadeAt(n, place) !== wantCascade) continue;
    return last;
  }
  return last;
}

function genTable(rng: Rng, p: RoundLevelParams): { n: number; places: RoundPlace[] } {
  const places = p.places;
  const short = rng.next() < (p.shortShare ?? 0);
  const len = short ? p.digits[0] : p.digits[1];
  const wantHalf = rng.next() < p.halfShare;
  const wantCascade = rng.next() < p.cascadeShare;
  const wantTrap = rng.next() < p.doubleRoundTrap;
  let n = 48452;
  for (let t = 0; t < MAX_TRIES; t++) {
    const ds = randomDigits(rng, len, short ? 5 : 1);
    if (wantTrap) {
      // deciding digit 4, the digit below it ≥ 5: the previous column rounds up into a 5
      const tp = rng.pick(places.filter((q) => q >= 100 && zeros(q) - 1 < len));
      const k = zeros(tp);
      ds[k - 1] = 4;
      ds[k - 2] = rng.int(wantHalf ? 5 : 6, 9);
    }
    if (wantCascade) {
      const cp = rng.pick(places.filter((q) => zeros(q) < len));
      const k = zeros(cp);
      ds[k] = 9;
      ds[k - 1] = rng.int(wantHalf ? 5 : 6, 9);
    }
    if (wantHalf) {
      const hp = rng.pick(places);
      ds[zeros(hp) - 1] = 5;
    }
    n = valueOf(ds);
    if (n % 10 === 0 || String(n).length !== len || (short && n < 5000)) continue;
    if (places.some((q) => isHalfAt(n, q)) !== wantHalf) continue;
    if (places.some((q) => isCascadeAt(n, q)) !== wantCascade) continue;
    const trap = places.some((q) => isTrapAt(n, q));
    if (trap !== wantTrap) continue;
    if (wantTrap && !places.some((q) => isNameableTrapAt(n, q))) continue;
    return { n, places: [...places] };
  }
  return { n, places: [...places] };
}

/** One factor of round.4, never a multiple of its highest place. */
function genFactor(rng: Rng, len: number, half: boolean, trap: boolean): number {
  const ds = randomDigits(rng, len);
  const k = len - 1; // the highest place's position; the deciding digit is at k − 1
  if (trap) { ds[k - 1] = 4; ds[k - 2] = rng.int(5, 9); }
  else if (half) ds[k - 1] = 5;
  return valueOf(ds);
}

interface Estimate { a: number; b: number }

function genEstimate(rng: Rng, p: RoundLevelParams): Estimate {
  const bLen = p.bDigits ?? [2, 2];
  const wantHalf = rng.next() < p.halfShare;
  const wantTrap = rng.next() < p.doubleRoundTrap;
  let last: Estimate = { a: 676, b: 83 };
  for (let t = 0; t < MAX_TRIES; t++) {
    const aLen = wantTrap ? Math.max(3, p.digits[0]) : rng.int(p.digits[0], p.digits[1]);
    const halfInA = !wantTrap && rng.next() < 0.5;
    const a = genFactor(rng, aLen, wantHalf && halfInA, wantTrap);
    const b = genFactor(rng, rng.int(bLen[0], bLen[1]), wantHalf && !halfInA, false);
    last = { a, b };
    const ha = highestPlace(a); const hb = highestPlace(b);
    if (a % ha === 0 || b % hb === 0) continue;
    const half = isHalfAt(a, ha) || isHalfAt(b, hb);
    const cascade = roundTo(a, ha) >= ha * 10 || roundTo(b, hb) >= hb * 10;
    const trap = ha >= 100 && isTrapAt(a, ha);
    if (half !== wantHalf || trap !== wantTrap) continue;
    if (cascade && p.cascadeShare === 0) continue;
    return last;
  }
  return last;
}

/** The estimate's factor candidates: correct, stations, the lower-place rounding, the double rounding. */
interface FactorView { c: number; lo: number; up: number; w: number | null; dr: number | null }
function factorView(x: number): FactorView {
  const h = highestPlace(x);
  const [lo, up] = roundStations(x, h);
  const c = roundTo(x, h);
  const w = h >= 100 && roundTo(x, h / 10) !== c ? roundTo(x, h / 10) : null;
  const dr = h >= 100 && fromPrevious(x, h) !== c ? fromPrevious(x, h) : null;
  return { c, lo, up, w, dr };
}
const pairText = (fa: number, fb: number): string => `${fa} × ${fb}`;

function estimateTiles(rng: Rng, a: number, b: number): { options: MathTile[]; answer: number } {
  const A = factorView(a); const B = factorView(b);
  const other = (v: FactorView) => (v.c === v.lo ? v.up : v.lo);
  const candidates: [number, number][] = [
    [A.lo, B.lo],
    ...(A.dr !== null ? [[A.dr, B.c] as [number, number]] : []),
    ...(A.w !== null ? [[A.w, B.c] as [number, number]] : []),
    [other(A), B.c],
    [A.c, other(B)],
    [A.up, B.up],
  ];
  const chosen: string[] = [pairText(A.c, B.c)];
  for (const [fa, fb] of candidates) {
    const s = pairText(fa, fb);
    if (!chosen.includes(s)) chosen.push(s);
    if (chosen.length === 3) break;
  }
  const order = rng.shuffle(chosen);
  return { options: order.map((math) => ({ math })), answer: order.indexOf(chosen[0]!) };
}

function paramsFor(ref: MathExerciseRef, def: LevelDef): RoundLevelParams {
  const own = ROUND_LEVEL_PARAMS[def.id];
  if (!own) throw new RangeError(`genRound: unknown level ${def.id}`);
  if (ref.variant !== 'recovery') return own;
  const n = Number(def.id.slice('round.'.length));
  return ROUND_LEVEL_PARAMS[`round.${n - 1}`] ?? RECOVERY_1;
}

export function genRound(ref: MathExerciseRef, def: LevelDef): RoundSpec {
  if (def.skill !== 'round') throw new Error(`genRound: level ${def.id} is not a rounding level`);
  const p = paramsFor(ref, def);
  const recovery = ref.variant === 'recovery';
  const step = recovery ? 'guided' : ref.step;
  const rng = rngForRef(ref);
  const base = {
    game: 'round' as const, itemId: ref.itemId, step, seed: ref.seed,
    ...(ref.variant ? { variant: ref.variant } : {}), timerKey: 'rounding' as const,
  };

  if (p.kind === 'estimate') {
    const { a, b } = genEstimate(rng, p);
    const parts: MathPart[] = [];
    if (step !== 'solo') parts.push({ kind: 'tile', key: 'exercise', ...estimateTiles(rng, a, b) });
    parts.push({ kind: 'number', key: 'estimate', answer: roundTo(a, highestPlace(a)) * roundTo(b, highestPlace(b)) });
    return { ...base, n: a * b, places: [highestPlace(a) as RoundPlace, highestPlace(b) as RoundPlace], product: [a, b], parts };
  }

  const { n, places } = p.kind === 'table' ? genTable(rng, p) : genSingle(rng, p);
  const parts = places.map((q): MathPart => {
    const answer = roundTo(n, q);
    if (step !== 'guided') return { kind: 'number', key: PLACE_KEY[q], answer };
    const [lo, up] = roundStations(n, q);
    return { kind: 'tile', key: PLACE_KEY[q], options: [{ math: String(lo) }, { math: String(up) }], answer: answer === lo ? 0 : 1 };
  });
  return { ...base, n, places, parts };
}

// ───────────────────────── Checkers ─────────────────────────

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const tileText = (t: MathTile | undefined): string | null => (t && 'math' in t ? t.math : null);
const parsePair = (s: string | null): [number, number] | null => {
  const m = s ? /^(\d+) × (\d+)$/.exec(s) : null;
  return m ? [Number(m[1]), Number(m[2])] : null;
};
const wrong = (expected: string, index: number, misconception: Misconception): MathCheck =>
  ({ verdict: 'wrong', expected, cells: [{ row: 'part', col: index }], misconception });

/** The tag of a wrong rounding v of n at place p (v ≠ the right value). */
function roundingTag(n: number, p: number, v: number): Misconception {
  const correct = roundTo(n, p);
  const neighbours = [p / 10, p * 10].filter((q) => q >= 10);
  if (neighbours.some((q) => roundTo(n, q) === v)) return 'wrong-place';
  if (roundsUp(n, p) && v === floorTo(n, p)) return 'truncated';
  if (p >= 100 && (v === fromPrevious(n, p) || v === chained(n, p))) return 'double-rounding';
  if (n % p !== 0 && v === correct + (n % p)) return 'not-zeroed';
  return 'other';
}

type Tag = Misconception;

/** The tag of a wrong factor pair (fa, fb) for a × b. */
function pairTag(A: FactorView, B: FactorView, fa: number, fb: number): Tag {
  const inSet = (f: number, set: (number | null)[]) => set.includes(f);
  const tries: [Tag, (number | null)[], (number | null)[]][] = [
    ['wrong-place', [A.c, A.w], [B.c, B.w]],
    ['truncated', [A.c, A.lo], [B.c, B.lo]],
    ['double-rounding', [A.c, A.dr], [B.c, B.dr]],
  ];
  for (const [tag, sa, sb] of tries) {
    if (inSet(fa, sa) && inSet(fb, sb) && !(fa === A.c && fb === B.c)) return tag;
  }
  return 'other';
}
/** The tag of a wrong estimate value: the product of a tagged factor pair. */
function productTag(A: FactorView, B: FactorView, v: number): Tag {
  const tries: [Tag, (number | null)[], (number | null)[]][] = [
    ['wrong-place', [A.c, A.w], [B.c, B.w]],
    ['truncated', [A.c, A.lo], [B.c, B.lo]],
    ['double-rounding', [A.c, A.dr], [B.c, B.dr]],
  ];
  for (const [tag, sa, sb] of tries) {
    for (const fa of sa) for (const fb of sb) {
      if (fa === null || fb === null || (fa === A.c && fb === B.c)) continue;
      if (fa * fb === v) return tag;
    }
  }
  return 'other';
}

function expectedOf(spec: RoundSpec): string {
  if (spec.product) {
    const [a, b] = spec.product;
    const ca = roundTo(a, highestPlace(a)); const cb = roundTo(b, highestPlace(b));
    return `${pairText(ca, cb)} = ${ca * cb}`;
  }
  return spec.places.map((p) => String(roundTo(spec.n, p))).join('   ');
}

/** The live check of part `index` (MathRegistry.checkPart). */
export function checkRoundPart(spec: RoundSpec, index: number, value: PartValue): MathCheck {
  const part = spec.parts[index];
  if (!part || !Number.isInteger(index)) return wrong(expectedOf(spec), index, 'other');

  if (spec.product) {
    const [a, b] = spec.product;
    const A = factorView(a); const B = factorView(b);
    if (part.key === 'exercise' && part.kind === 'tile') {
      const expected = pairText(A.c, B.c);
      if (!isCount(value) || value >= part.options.length) return wrong(expected, index, 'other');
      const pair = parsePair(tileText(part.options[value]));
      if (!pair) return wrong(expected, index, 'other');
      if (pair[0] === A.c && pair[1] === B.c) return { verdict: 'correct' };
      return wrong(expected, index, pairTag(A, B, pair[0], pair[1]));
    }
    const est = A.c * B.c;
    if (!isCount(value)) return wrong(String(est), index, 'other');
    if (value === est) return { verdict: 'correct' };
    return wrong(String(est), index, productTag(A, B, value));
  }

  const p = spec.places[index];
  if (p === undefined) return wrong(expectedOf(spec), index, 'other');
  const correct = roundTo(spec.n, p);
  let v: number;
  if (part.kind === 'tile') {
    if (!isCount(value) || value >= part.options.length) return wrong(String(correct), index, 'other');
    const t = tileText(part.options[value]);
    if (t === null || !/^\d+$/.test(t)) return wrong(String(correct), index, 'other');
    v = Number(t);
  } else {
    if (!isCount(value)) return wrong(String(correct), index, 'other');
    v = value;
  }
  if (v === correct) return { verdict: 'correct' };
  return wrong(String(correct), index, roundingTag(spec.n, p, v));
}

export function checkRound(spec: RoundSpec, a: MathAnswer): MathCheck {
  const expected = expectedOf(spec);
  if (a.game !== 'round' || !('parts' in a) || !Array.isArray(a.parts) || a.parts.length !== spec.parts.length) {
    return { verdict: 'wrong', expected, misconception: 'other' };
  }
  const cells: CellRef[] = [];
  let tag: Tag | undefined;
  a.parts.forEach((v, i) => {
    const r = checkRoundPart(spec, i, v);
    if (r.verdict === 'correct') return;
    cells.push({ row: 'part', col: i });
    if (tag === undefined) tag = r.verdict === 'wrong' ? (r.misconception ?? 'other') : 'other';
  });
  if (cells.length === 0) return { verdict: 'correct' };
  return { verdict: 'wrong', expected, cells, misconception: tag ?? 'other' };
}

/** The parts' expected values for the test hooks' tap sequences (one PartValue per part). */
export function roundSolution(spec: RoundSpec): PartValue[] {
  return spec.parts.map((p: MathPart): PartValue => {
    switch (p.kind) {
      case 'number': case 'tile': case 'shape': return p.answer;
      case 'vertex-set': return [...p.answer];
      case 'vertex-pair': case 'side-pair': return p.valid[0] ?? null;
    }
  });
}
