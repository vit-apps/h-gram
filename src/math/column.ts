/**
 * Vertical addition and subtraction (מכרה העמודות): generator, checker, entry order (math-expert, M1).
 * Pedagogy and rules: design/specs/math-ladders.md §2. Column 0 is the ones column everywhere.
 *
 * The generator is constructive: it draws the regrouping count, then a valid regrouping pattern
 * (which columns carry or borrow, which minuend zeros lend), then digit pairs that produce exactly
 * that pattern. Every draw is re-validated against the level before it is returned.
 */
import type {
  CellRef, ColumnCell, ColumnSpec, EntryStep, MathAnswer, MathCheck, MathExerciseRef, MathItemId, MathStep, FactStep,
  Misconception, Rng,
} from '../core/types';
import { createRng } from '../core/rng';
import { hashSeed } from './hash';
import { columnParamsFor, recoveryColumnParams, type ColumnParams, type LevelDef } from './ladders';

const MAX_VALUE = 100000;

// ───────────────────────── Building a spec from two numbers ─────────────────────────

const digitsOf = (n: number): number[] => [...String(n)].reverse().map(Number);

interface SpecBase { itemId: MathItemId; step: MathStep | FactStep; seed: number; variant?: 'recovery' }

/**
 * The full column spec of `top op bottom` (schoolbook, ones first). Throws for operands the column
 * game can't show: non-positive or non-integers, a shorter top number, a negative difference or a
 * result above 100,000. Also used by tests and the UI dev pages to craft exact exercises.
 */
export function columnSpecFor(op: '+' | '-', top: number, bottom: number,
  base: SpecBase = { itemId: op === '+' ? 'm-add.1' : 'm-sub.1', step: 'plain', seed: 0 }): ColumnSpec {
  if (!Number.isSafeInteger(top) || !Number.isSafeInteger(bottom) || top <= 0 || bottom <= 0) {
    throw new RangeError(`column: bad operands ${top} ${op} ${bottom}`);
  }
  const td = digitsOf(top);
  const bd = digitsOf(bottom);
  if (bd.length > td.length) throw new RangeError('column: the top number must be the longer one');
  const answer = op === '+' ? top + bottom : top - bottom;
  if (answer <= 0 || answer > MAX_VALUE) throw new RangeError(`column: result ${answer} out of range`);

  const cols: ColumnCell[] = [];
  let regroupings = 0;
  if (op === '+') {
    let carry = 0;
    const n = String(answer).length;
    for (let i = 0; i < n; i++) {
      const t = td[i] ?? 0;
      const b = bd[i] ?? null;
      const s = t + (b ?? 0) + carry;
      cols.push({ top: t, bottom: b, regroupIn: carry, result: s % 10 });
      if (carry) regroupings++;
      carry = s >= 10 ? 1 : 0;
    }
  } else {
    let lent = 0; // the column on the right borrowed from this one
    for (let i = 0; i < td.length; i++) {
      const t = td[i]!;
      const b = bd[i] ?? null;
      const eff = t - lent;
      const borrow = eff < (b ?? 0) ? 1 : 0;
      const topAfter = eff + 10 * borrow;
      cols.push({ top: t, bottom: b, regroupIn: borrow, topAfter, result: topAfter - (b ?? 0) });
      regroupings += borrow;
      lent = borrow;
    }
  }
  const leadingOptional = cols.length - String(answer).length;
  const spec: ColumnSpec = {
    game: 'column', itemId: base.itemId, step: base.step, seed: base.seed,
    timerKey: op === '+' ? 'vertical-add' : 'vertical-sub',
    op, operands: [top, bottom], answer, cols, leadingOptional,
    digitsWritten: cols.length - leadingOptional, regroupings,
  };
  if (base.variant) spec.variant = base.variant;
  return spec;
}

// ───────────────────────── Level fit (the generator's own validation) ─────────────────────────

const ROUND_MINUENDS = [10000, 20000, 30000, 40000, 50000, 60000, 70000, 80000, 90000, 100000];

function zeroLenderCount(s: ColumnSpec): number {
  let z = 0;
  for (let i = 1; i < s.cols.length; i++) if (s.cols[i]!.top === 0 && s.cols[i - 1]!.regroupIn === 1) z++;
  return z;
}

const inRange = (x: number, r: readonly [number, number]): boolean => x >= r[0] && x <= r[1];

function fits(s: ColumnSpec, p: ColumnParams): boolean {
  const [top, bottom] = s.operands;
  const tl = String(top).length;
  const bl = String(bottom).length;
  const roundEdge = p.edge?.kind === 'round-minuend' && ROUND_MINUENDS.includes(top);
  const sumEdge = p.edge?.kind === 'sum-100000' && s.answer === MAX_VALUE;
  if (s.op !== p.op) return false;
  if (!(roundEdge ? tl === 5 || tl === 6 : tl === p.topDigits)) return false;
  if (!inRange(bl, p.bottomDigits) || !inRange(s.regroupings, p.regroup)) return false;
  if (p.op === '+') {
    if (s.answer > p.maxResult) return false;
    if (!p.carryOut && !sumEdge && s.cols.length > tl) return false;
  } else if (p.zeroLenders && !inRange(zeroLenderCount(s), p.zeroLenders)) return false;
  return true;
}

// ───────────────────────── Constructive drawing ─────────────────────────

/** Subsets of {0..n-1} as sorted arrays. */
function subsets(n: number): number[][] {
  const out: number[][] = [];
  for (let m = 0; m < 1 << n; m++) {
    const s: number[] = [];
    for (let i = 0; i < n; i++) if (m & (1 << i)) s.push(i);
    out.push(s);
  }
  return out;
}

/** Pick a k uniformly among the feasible counts, then a pattern uniformly among those of size k. */
function pickPattern<T>(rng: Rng, patterns: T[], size: (t: T) => number): T | null {
  if (patterns.length === 0) return null;
  const sizes = [...new Set(patterns.map(size))].sort((x, y) => x - y);
  const k = rng.pick(sizes);
  return rng.pick(patterns.filter((t) => size(t) === k));
}

const range = (lo: number, hi: number): number[] => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
const fromDigits = (ds: number[]): number => ds.reduceRight((acc, d) => acc * 10 + d, 0);

/** Share of carry-into-a-new-column items in the levels that allow it (add.4, add.5). */
const CARRY_OUT_SHARE = 0.3;

function drawAdd(rng: Rng, p: ColumnParams): [number, number] | null {
  const n = p.topDigits;
  const m = rng.int(p.bottomDigits[0], p.bottomDigits[1]);
  // C = the columns that carry OUT
  const valid = subsets(n).filter((c) => {
    if (!inRange(c.length, p.regroup)) return false;
    if (c.includes(n - 1) && !p.carryOut) return false;
    // beyond the bottom number a column can only carry with a 9 on top and a carry in
    return c.every((i) => i < m || c.includes(i - 1));
  });
  // A carry into a new column is the exception, not the rule: with it, an add.4 item would also meet
  // "a new column" on top of "several carries" (one change per step, math-ladders §2).
  const intoNew = valid.filter((c) => c.includes(n - 1));
  const inside = valid.filter((c) => !c.includes(n - 1));
  const pool = intoNew.length && inside.length ? (rng.next() < CARRY_OUT_SHARE ? intoNew : inside) : valid;
  const carries = pickPattern(rng, pool, (c) => c.length);
  if (!carries) return null;
  const td: number[] = [];
  const bd: number[] = [];
  for (let i = 0; i < n; i++) {
    const cin = carries.includes(i - 1) ? 1 : 0;
    const cout = carries.includes(i);
    const tops = range(i === n - 1 ? 1 : 0, 9);
    const bots = i < m ? range(i === m - 1 ? 1 : 0, 9) : [0];
    const pairs: [number, number][] = [];
    for (const t of tops) for (const b of bots) if ((t + b + cin >= 10) === cout) pairs.push([t, b]);
    if (pairs.length === 0) return null;
    const [t, b] = rng.pick(pairs);
    td.push(t);
    if (i < m) bd.push(b);
  }
  return [fromDigits(td), fromDigits(bd)];
}

function drawSub(rng: Rng, p: ColumnParams): [number, number] | null {
  const n = p.topDigits;
  const m = rng.int(p.bottomDigits[0], p.bottomDigits[1]);
  // S = the columns that borrow (the top column never does); Z = minuend zeros that lend
  const patterns: { s: number[]; z: number[] }[] = [];
  for (const s of subsets(n - 1)) {
    if (!inRange(s.length, p.regroup)) continue;
    if (!s.every((i) => i < m || s.includes(i - 1))) continue;
    const interior = s.filter((i) => s.includes(i - 1));
    const forced = s.filter((i) => i >= m); // a column beyond the subtrahend can only borrow through a 0
    if (!p.zeroLenders) { patterns.push({ s, z: forced }); continue; }
    for (const z of subsets(interior.length).map((ix) => ix.map((j) => interior[j]!))) {
      if (forced.every((f) => z.includes(f)) && inRange(z.length, p.zeroLenders)) patterns.push({ s, z });
    }
  }
  const pat = pickPattern(rng, patterns, (t) => t.s.length);
  if (!pat) return null;
  const td: number[] = [];
  const bd: number[] = [];
  for (let i = 0; i < n; i++) {
    const lent = pat.s.includes(i - 1) ? 1 : 0;
    const bor = pat.s.includes(i);
    let tops = range(i === n - 1 ? 1 : 0, 9);
    if (pat.z.includes(i)) tops = [0];
    else if (p.zeroLenders && lent) tops = tops.filter((t) => t !== 0);
    const bots = i < m ? range(i === m - 1 ? 1 : 0, 9) : [0];
    const pairs: [number, number][] = [];
    for (const t of tops) for (const b of bots) if ((t - lent < b) === bor) pairs.push([t, b]);
    if (pairs.length === 0) return null;
    const [t, b] = rng.pick(pairs);
    td.push(t);
    if (i < m) bd.push(b);
  }
  return [fromDigits(td), fromDigits(bd)];
}

function drawEdge(rng: Rng, p: ColumnParams): [number, number] | null {
  if (p.edge?.kind === 'sum-100000') {
    const lo = 10 ** (p.bottomDigits[0] - 1);
    const top = rng.int(Math.max(10 ** (p.topDigits - 1), MAX_VALUE - 10 ** p.bottomDigits[1] + 1), MAX_VALUE - lo);
    return [top, MAX_VALUE - top];
  }
  if (p.edge?.kind === 'round-minuend') {
    const top = rng.pick(ROUND_MINUENDS);
    const m = rng.int(p.bottomDigits[0], p.bottomDigits[1]);
    const bottom = rng.int(10 ** (m - 1), Math.min(10 ** m - 1, top - 1));
    return [top, bottom];
  }
  return null;
}

const ATTEMPTS = 60;

/** Draws the operands for the params; every result is validated with `fits`. */
function drawOperands(rng: Rng, p: ColumnParams): [number, number] {
  const build = (pair: [number, number] | null): [number, number] | null => {
    if (!pair) return null;
    try {
      return fits(columnSpecFor(p.op, pair[0], pair[1]), p) ? pair : null;
    } catch {
      return null;
    }
  };
  if (p.edge && rng.next() < p.edge.share) {
    for (let k = 0; k < ATTEMPTS; k++) {
      const pair = build(drawEdge(rng, p));
      if (pair) return pair;
    }
  }
  for (let k = 0; k < ATTEMPTS; k++) {
    const pair = build(p.op === '+' ? drawAdd(rng, p) : drawSub(rng, p));
    if (pair) return pair;
  }
  // Unreachable for the shipped ladders (property-tested); never hand a child a broken exercise.
  throw new Error('column: could not draw an exercise for the level');
}

/** The exercise's RNG: a pure function of (itemId, seed, variant). The step is left out on purpose. */
export function columnRng(ref: MathExerciseRef): Rng {
  return createRng(hashSeed(`${ref.itemId}|${ref.seed}|${ref.variant ?? ''}`));
}

/**
 * One vertical add/sub exercise for the item's level. `variant: 'recovery'` plays the level below
 * at guided (the first level: its easier form); the spec keeps the item's id.
 */
export function genColumn(ref: MathExerciseRef, def: LevelDef): ColumnSpec {
  if (def.skill !== 'add' && def.skill !== 'sub') throw new Error(`genColumn: ${def.id} is not a column level`);
  const recovery = ref.variant === 'recovery';
  const step: MathStep = recovery ? 'guided' : toMathStep(ref.step);
  const p = recovery ? recoveryColumnParams(def) : columnParamsFor(def, step);
  const [top, bottom] = drawOperands(columnRng(ref), p);
  const base: SpecBase = { itemId: ref.itemId, step, seed: ref.seed };
  if (recovery) base.variant = 'recovery';
  return columnSpecFor(p.op, top, bottom, base);
}

const MATH_STEPS: readonly string[] = ['guided', 'plain', 'solo'];
const FACT_STEPS: readonly string[] = ['fact-choose', 'fact-type', 'fact-missing'];
/** A level item asked at a fact step (a caller bug) plays the same-index math step. */
function toMathStep(s: MathStep | FactStep): MathStep {
  if (MATH_STEPS.includes(s)) return s as MathStep;
  return (MATH_STEPS[FACT_STEPS.indexOf(s)] ?? 'guided') as MathStep;
}

// ───────────────────────── Entries ─────────────────────────

/** Result row entries, ones first; high leading columns are optional. */
export function columnEntries(spec: ColumnSpec): EntryStep[] {
  const firstOptional = spec.cols.length - spec.leadingOptional;
  return spec.cols.map((c, i) => ({ cell: { row: 'result', col: i }, digit: c.result, optional: i >= firstOptional }));
}

// ───────────────────────── Checker ─────────────────────────

const isDigit = (d: unknown): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 9;

/** The digit the child wrote in column i (null/garbage → null). */
const childAt = (digits: readonly (number | null)[], i: number): number | null => {
  const d = digits[i];
  return isDigit(d) ? d : null;
};

export function checkColumn(spec: ColumnSpec, a: MathAnswer): MathCheck {
  const expected = String(spec.answer);
  if (a.game !== 'column') return { verdict: 'wrong', expected, misconception: 'other' };
  const raw = a.digits;
  const n = spec.cols.length;
  const firstOptional = n - spec.leadingOptional;
  const wrongCols: number[] = [];
  for (let i = 0; i < Math.max(n, raw.length); i++) {
    const v = raw[i];
    const empty = v === null || v === undefined;
    if (!empty && !isDigit(v)) { wrongCols.push(i); continue; }
    if (i < firstOptional) {
      if (empty || v !== spec.cols[i]!.result) wrongCols.push(i);
    } else if (!empty && v !== 0) wrongCols.push(i); // optional or beyond the layout: empty or 0
  }
  if (wrongCols.length === 0) return { verdict: 'correct' };
  const cells: CellRef[] = wrongCols.map((col) => ({ row: 'result', col }));
  return { verdict: 'wrong', expected, cells, misconception: misconceptionOf(spec, raw, wrongCols) };
}

function misconceptionOf(spec: ColumnSpec, raw: readonly (number | null)[], wrongCols: number[]): Misconception {
  const cols = spec.cols;
  const n = cols.length;
  const [top, bottom] = spec.operands;
  // anything written beyond the layout (non-zero) is no known pattern
  if (wrongCols.some((i) => i >= n)) return 'other';
  const val = (i: number): number => childAt(raw, i) ?? 0;

  // 1. misaligned: the shorter number aligned to the left
  const gap = String(top).length - String(bottom).length;
  if (gap > 0) {
    const shifted = bottom * 10 ** gap;
    const alt = spec.op === '+' ? top + shifted : top - shifted;
    if (alt >= 0 && alt !== spec.answer) {
      const altDigits = digitsOf(alt);
      let same = true;
      for (let i = 0; i < n; i++) if (val(i) !== (altDigits[i] ?? 0)) { same = false; break; }
      if (same) return 'misaligned';
    }
  }

  if (spec.op === '-') {
    // 2. smaller-from-larger: |top − bottom| of the original digits. Either the whole row is that pattern
    //    (52 − 37 → 25: the ones 7 − 2 = 5 happen to be right, so the borrowing column is not a wrong one),
    //    or every wrong column shows it and one of them borrowed (the child did it only in some columns).
    const sfl = (i: number): number => Math.abs(cols[i]!.top - (cols[i]!.bottom ?? 0));
    const wholeRow = cols.every((_, i) => val(i) === sfl(i));
    const someCols = wrongCols.every((i) => val(i) === sfl(i)) && wrongCols.some((i) => cols[i]!.regroupIn === 1);
    if (wholeRow || someCols) return 'smaller-from-larger';
    // 3. forgot to reduce the lender: the lender's digit is one too big
    if (wrongCols.every((i) => i > 0 && cols[i - 1]!.regroupIn === 1 && val(i) === (cols[i]!.result + 1) % 10)) return 'forgot-carry';
    return 'other';
  }
  // 3. forgot-carry (addition): each wrong column is its digit without the carry into it
  if (wrongCols.every((i) => cols[i]!.regroupIn > 0 && val(i) === (cols[i]!.result - cols[i]!.regroupIn + 10) % 10)) {
    return 'forgot-carry';
  }
  return 'other';
}
