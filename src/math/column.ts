/**
 * Vertical addition and subtraction (מכרה העמודות): generator, checker, entry order (math-expert, M1, M-COL).
 * Pedagogy and rules: design/specs/math-ladders.md §2 and math-phase2-pedagogy.md §2.1.
 * Column 0 is the ones column everywhere.
 *
 * Phase 2: add.7 / sub.7 go up to 200,000 (`topRange`), add.8 / sub.8 hide 2–3 operand digits
 * (`blanks`, at most one per column, so the filling is unique), and from add.5 / sub.5 on the solo step
 * shows a plain sign (`plainSign`) because rounds mix + and −.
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
import { columnParamsFor, recoveryColumnParams, type ColumnParams, type LevelDef, type Range } from './ladders';

/** The phase-1 cap (the user's 100,000), and the default of columnSpecFor. */
export const COLUMN_CAP = 100000;
/** The phase-2 cap for add.7 / sub.7 only (pedagogy Q1, plan decision 20): nothing above 200,000 ever. */
export const COLUMN_CAP_P2 = 200000;
/** The sum edge of add.6 (exactly 100,000). */
const SUM_EDGE = 100000;

/** Missing-digit params (add.8, sub.8), as M-LADDER adds them to ColumnParams. */
export interface BlankParams { count: Range; rows: readonly ('top' | 'bottom')[] }
/** ColumnParams with the two phase-2 fields (optional, so phase-1 params are unchanged). */
export type ColumnParamsP2 = ColumnParams & { topRange?: Range; blanks?: BlankParams };
export type ColumnBlank = NonNullable<ColumnSpec['blanks']>[number];

// ───────────────────────── Building a spec from two numbers ─────────────────────────

const digitsOf = (n: number): number[] => [...String(n)].reverse().map(Number);

interface SpecBase { itemId: MathItemId; step: MathStep | FactStep; seed: number; variant?: 'recovery' }

/**
 * The full column spec of `top op bottom` (schoolbook, ones first). Throws for operands the column
 * game can't show: non-positive or non-integers, a shorter top number, a negative difference, or a
 * result or operand above `cap` (100,000 by default; add.7 / sub.7 pass 200,000, the hard ceiling).
 * Also used by tests and the UI dev pages to craft exact exercises.
 */
export function columnSpecFor(op: '+' | '-', top: number, bottom: number,
  base: SpecBase = { itemId: op === '+' ? 'm-add.1' : 'm-sub.1', step: 'plain', seed: 0 },
  cap: number = COLUMN_CAP): ColumnSpec {
  if (!Number.isSafeInteger(top) || !Number.isSafeInteger(bottom) || top <= 0 || bottom <= 0) {
    throw new RangeError(`column: bad operands ${top} ${op} ${bottom}`);
  }
  if (cap > COLUMN_CAP_P2) throw new RangeError(`column: cap ${cap} is above ${COLUMN_CAP_P2}`);
  const td = digitsOf(top);
  const bd = digitsOf(bottom);
  if (bd.length > td.length) throw new RangeError('column: the top number must be the longer one');
  const answer = op === '+' ? top + bottom : top - bottom;
  if (answer <= 0 || answer > cap || top > cap) throw new RangeError(`column: result ${answer} out of range`);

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

function fits(s: ColumnSpec, p: ColumnParamsP2): boolean {
  const [top, bottom] = s.operands;
  const tl = String(top).length;
  const bl = String(bottom).length;
  const roundEdge = p.edge?.kind === 'round-minuend' && ROUND_MINUENDS.includes(top);
  const sumEdge = p.edge?.kind === 'sum-100000' && s.answer === SUM_EDGE;
  if (s.op !== p.op) return false;
  if (!(roundEdge ? tl === 5 || tl === 6 : tl === p.topDigits)) return false;
  if (p.topRange && !inRange(top, p.topRange)) return false;
  if (p.blanks && bl < p.blanks.count[0]) return false; // the blanks need that many two-digit columns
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
/** add.7 (sums up to 200,000): about 60% of the sums reach 100,000 or more (pedagogy §2.1). */
const CARRY_OUT_SHARE_P2 = 0.6;
/** sub.7 (minuend 100,001–199,999): about 70% of the differences have 5 digits (pedagogy §2.1). */
const SHORT_DIFF_SHARE = 0.7;

/** The digits the top number's leading column may hold: 1–9, narrowed by `topRange`. */
function leadDigits(p: ColumnParamsP2): number[] {
  if (!p.topRange) return range(1, 9);
  const unit = 10 ** (p.topDigits - 1);
  return range(Math.max(1, Math.floor(p.topRange[0] / unit)), Math.min(9, Math.floor(p.topRange[1] / unit)));
}

/** Choose between two sub-pools at a share (the first with probability `share`), when both are non-empty. */
function splitPool<T>(rng: Rng, all: T[], first: (t: T) => boolean, share: number): T[] {
  const a = all.filter(first);
  const b = all.filter((t) => !first(t));
  return a.length && b.length ? (rng.next() < share ? a : b) : all;
}

function drawAdd(rng: Rng, p: ColumnParamsP2): [number, number] | null {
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
  const share = p.maxResult > SUM_EDGE ? CARRY_OUT_SHARE_P2 : CARRY_OUT_SHARE;
  const pool = splitPool(rng, valid, (c) => c.includes(n - 1), share);
  const carries = pickPattern(rng, pool, (c) => c.length);
  if (!carries) return null;
  const td: number[] = [];
  const bd: number[] = [];
  for (let i = 0; i < n; i++) {
    const cin = carries.includes(i - 1) ? 1 : 0;
    const cout = carries.includes(i);
    const tops = i === n - 1 ? leadDigits(p) : range(0, 9);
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

function drawSub(rng: Rng, p: ColumnParamsP2): [number, number] | null {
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
  // sub.7: the top column holds a 1, so a borrow from it makes the difference one digit shorter
  const pool = p.topRange && leadDigits(p).join() === '1'
    ? splitPool(rng, patterns, (t) => t.s.includes(n - 2), SHORT_DIFF_SHARE) : patterns;
  const pat = pickPattern(rng, pool, (t) => t.s.length);
  if (!pat) return null;
  const td: number[] = [];
  const bd: number[] = [];
  for (let i = 0; i < n; i++) {
    const lent = pat.s.includes(i - 1) ? 1 : 0;
    const bor = pat.s.includes(i);
    let tops = i === n - 1 ? leadDigits(p) : range(0, 9);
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
    const top = rng.int(Math.max(10 ** (p.topDigits - 1), SUM_EDGE - 10 ** p.bottomDigits[1] + 1), SUM_EDGE - lo);
    return [top, SUM_EDGE - top];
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

/** The cap a level plays under: 200,000 only for the levels whose own limits go above 100,000. */
export function capFor(p: ColumnParamsP2): number {
  const top = p.op === '+' ? p.maxResult : (p.topRange?.[1] ?? 0);
  return top > COLUMN_CAP ? COLUMN_CAP_P2 : COLUMN_CAP;
}

/** Draws the operands for the params; every result is validated with `fits`. */
function drawOperands(rng: Rng, p: ColumnParamsP2): [number, number] {
  const cap = capFor(p);
  const build = (pair: [number, number] | null): [number, number] | null => {
    if (!pair) return null;
    try {
      return fits(columnSpecFor(p.op, pair[0], pair[1], undefined, cap), p) ? pair : null;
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

/** Sign attention starts at add.5 / sub.5 (order 4 in both skills), at the solo step only. */
const PLAIN_SIGN_FROM_ORDER = 4;

/**
 * One vertical add/sub exercise for the item's level. `variant: 'recovery'` plays the level below
 * at guided (the first level: its easier form); the spec keeps the item's id.
 */
export function genColumn(ref: MathExerciseRef, def: LevelDef): ColumnSpec {
  if (def.skill !== 'add' && def.skill !== 'sub') throw new Error(`genColumn: ${def.id} is not a column level`);
  const recovery = ref.variant === 'recovery';
  const step: MathStep = recovery ? 'guided' : toMathStep(ref.step);
  const p: ColumnParamsP2 = recovery ? recoveryColumnParams(def) : columnParamsFor(def, step);
  const rng = columnRng(ref);
  const [top, bottom] = drawOperands(rng, p);
  const base: SpecBase = { itemId: ref.itemId, step, seed: ref.seed };
  if (recovery) base.variant = 'recovery';
  let spec = columnSpecFor(p.op, top, bottom, base, capFor(p));
  if (p.blanks) spec = withBlanks(spec, drawBlanks(rng, spec, p.blanks));
  if (step === 'solo' && !recovery && def.order >= PLAIN_SIGN_FROM_ORDER) spec.plainSign = true;
  return spec;
}

// ───────────────────────── Missing digits (add.8, sub.8) ─────────────────────────

/**
 * The carry into column i as the child must use it: addition, the carry from column i − 1; subtraction,
 * 1 when column i − 1 borrowed from column i (its top digit is one less).
 */
function carryInto(spec: ColumnSpec, i: number): number {
  if (spec.op === '+') return spec.cols[i]!.regroupIn;
  return i > 0 ? spec.cols[i - 1]!.regroupIn : 0;
}

/**
 * Picks the blank cells: `count` distinct columns where both operands have a digit (a column with one
 * digit only copies the result digit), each with a row from `rows`. When some such column takes a carry,
 * at least one blank sits on a carry, so the item practices the regrouping it is about.
 */
function drawBlanks(rng: Rng, spec: ColumnSpec, bp: BlankParams): { row: 'top' | 'bottom'; col: number }[] {
  const eligible = range(0, String(spec.operands[1]).length - 1);
  const k = rng.int(bp.count[0], Math.min(bp.count[1], eligible.length));
  const carried = eligible.filter((i) => carryInto(spec, i) === 1);
  const chosen: number[] = [];
  if (carried.length) chosen.push(rng.pick(carried));
  while (chosen.length < k) {
    const rest = eligible.filter((i) => !chosen.includes(i));
    chosen.push(rng.pick(rest));
  }
  return chosen.sort((x, y) => x - y).map((col) => ({ row: rng.pick(bp.rows), col }));
}

/**
 * The spec with these operand cells hidden (ones first). Throws when a cell has no digit to hide, or
 * when two blanks share a column (then the filling would not be unique: x + y = 10 has many answers).
 * With at most one blank per column the filling is unique (math-phase2-pedagogy §2.1, the proof by
 * induction over the columns), so the blank digits are the only right answer.
 */
export function withBlanks(spec: ColumnSpec, cells: readonly { row: 'top' | 'bottom'; col: number }[]): ColumnSpec {
  if (cells.length === 0) throw new RangeError('column: no blanks');
  const [top, bottom] = spec.operands;
  const tl = String(top).length;
  const bl = String(bottom).length;
  const seen = new Set<number>();
  const blanks: ColumnBlank[] = [...cells].sort((x, y) => x.col - y.col).map(({ row, col }) => {
    if (!Number.isInteger(col) || col < 0 || col >= (row === 'top' ? tl : bl)) {
      throw new RangeError(`column: no ${row} digit in column ${col}`);
    }
    if (seen.has(col)) throw new RangeError(`column: two blanks in column ${col}`);
    seen.add(col);
    const c = spec.cols[col]!;
    return { row, col, digit: row === 'top' ? c.top : c.bottom! };
  });
  return { ...spec, blanks };
}

const MATH_STEPS: readonly string[] = ['guided', 'plain', 'solo'];
const FACT_STEPS: readonly string[] = ['fact-choose', 'fact-type', 'fact-missing'];
/** A level item asked at a fact step (a caller bug) plays the same-index math step. */
function toMathStep(s: MathStep | FactStep): MathStep {
  if (MATH_STEPS.includes(s)) return s as MathStep;
  return (MATH_STEPS[FACT_STEPS.indexOf(s)] ?? 'guided') as MathStep;
}

// ───────────────────────── Entries ─────────────────────────

/** Result row entries, ones first; high leading columns are optional. With blanks: the blank cells, ones first. */
export function columnEntries(spec: ColumnSpec): EntryStep[] {
  if (spec.blanks?.length) {
    return spec.blanks.map((b) => ({ cell: { row: b.row, col: b.col }, digit: b.digit, optional: false }));
  }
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
  if (spec.blanks?.length) return checkBlanks(spec, spec.blanks, a);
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
  const [top, bottom] = spec.operands;
  // 0. wrong-operation (first): the row is the other operation on the same operands, +/− swapped
  //    (addition: the bigger minus the smaller). Never the answer, since a + b ≠ a − b for b ≥ 1.
  //    A few rows are also a same-operation digit slip (27 + 5 → 22 is the carry left out; 70 − 1 → 71 is
  //    |0 − 1|). The tie goes to the sign only where the sign is the trap: a plain-sign item in a mixed round.
  const other = spec.op === '+' ? Math.abs(top - bottom) : top + bottom;
  const slip = sameOpMisconception(spec, raw, wrongCols);
  if (other > 0 && rowValue(raw) === other) {
    return spec.plainSign || (slip !== 'forgot-carry' && slip !== 'smaller-from-larger') ? 'wrong-operation' : slip;
  }
  // 0b. the same slip cut short (a plain-sign item at solo ends at the first miss, the rest of the row still empty):
  //     every digit written is the other operation's digit there, and at least one of them is not the answer's.
  if (spec.plainSign && other > 0 && partialOther(spec, raw, other)) return 'wrong-operation';
  return slip;
}

/**
 * The written cells (ones first) all show `other`'s digits, at least one differs from the answer, and some cell is empty.
 * A wrong digit that is also this operation's own slip there (|top − bottom|, the lender not reduced, the carry left out)
 * is not counted as the sign: 50 − 23 → _3 is 0 − 3 read as 3 − 0, the zero-in-the-minuend error, not 73 begun.
 */
function partialOther(spec: ColumnSpec, raw: readonly (number | null)[], other: number): boolean {
  const od = digitsOf(other);
  const ad = digitsOf(spec.answer);
  let wrote = false;
  let differs = false;
  let empty = false;
  const n = Math.max(spec.cols.length, raw.length, od.length);
  for (let i = 0; i < n; i++) {
    const d = raw[i];
    if (d === null || d === undefined) { empty = true; continue; }
    if (!isDigit(d) || d !== (od[i] ?? 0)) return false;
    wrote = true;
    if (d !== (ad[i] ?? 0)) {
      if (i < spec.cols.length && slipDigits(spec, i).includes(d)) return false;
      differs = true;
    }
  }
  return wrote && differs && empty;
}

/** The digits column i shows under this operation's own slips (smaller-from-larger, forgot-borrow, forgot-carry). */
function slipDigits(spec: ColumnSpec, i: number): number[] {
  const c = spec.cols[i]!;
  if (spec.op === '+') return c.regroupIn > 0 ? [(c.result - c.regroupIn + 10) % 10] : [];
  const out = [Math.abs(c.top - (c.bottom ?? 0))];
  if (i > 0 && spec.cols[i - 1]!.regroupIn === 1) out.push((c.result + 1) % 10);
  return out;
}

/** The misconceptions of the operation the child was asked for: misaligned, then the digit slips. */
function sameOpMisconception(spec: ColumnSpec, raw: readonly (number | null)[], wrongCols: number[]): Misconception {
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

/** The row as a number (ones first, empty cells as 0); null for garbage or an empty row. */
function rowValue(raw: readonly (number | null)[]): number | null {
  let v = 0;
  let any = false;
  for (let i = raw.length - 1; i >= 0; i--) {
    const d = raw[i];
    if (d === null || d === undefined) { v *= 10; continue; }
    if (!isDigit(d)) return null;
    any = true;
    v = v * 10 + d;
  }
  return any ? v : null;
}

/** `487 + 225 = 712`, left to right, with the minus sign the board shows. */
function equationText(spec: ColumnSpec): string {
  return `${spec.operands[0]} ${spec.op === '+' ? '+' : '\u2212'} ${spec.operands[1]} = ${spec.answer}`;
}

/** The operand with digit `d` written into column `col` (ones first). */
const setDigit = (n: number, col: number, d: number): number => n + (d - Math.floor(n / 10 ** col) % 10) * 10 ** col;

/**
 * Missing digits: right iff the filled-in equation holds (a right value is never marked wrong; by the
 * uniqueness proof that is exactly the hidden digits). Wrong blanks are flagged as top/bottom cells.
 */
function checkBlanks(spec: ColumnSpec, blanks: readonly ColumnBlank[], a: MathAnswer): MathCheck {
  const expected = equationText(spec);
  if (a.game !== 'column') return { verdict: 'wrong', expected, misconception: 'other' };
  const raw = a.digits;
  let [top, bottom] = spec.operands;
  let filled = true;
  blanks.forEach((b, j) => {
    const v = raw[j];
    if (!isDigit(v)) { filled = false; return; }
    if (b.row === 'top') top = setDigit(top, b.col, v);
    else bottom = setDigit(bottom, b.col, v);
  });
  const extra = raw.slice(blanks.length).some((v) => v !== null && v !== undefined);
  if (filled && !extra && (spec.op === '+' ? top + bottom : top - bottom) === spec.answer) return { verdict: 'correct' };
  const wrongIx = blanks.flatMap((b, j) => (raw[j] === b.digit ? [] : [j]));
  if (wrongIx.length === 0) return { verdict: 'wrong', expected, misconception: 'other' }; // only junk after the blanks
  const cells: CellRef[] = wrongIx.map((j) => ({ row: blanks[j]!.row, col: blanks[j]!.col }));
  const forgot = wrongIx.every((j) => raw[j] === forgotCarryDigit(spec, blanks[j]!));
  return { verdict: 'wrong', expected, cells, misconception: forgot ? 'forgot-carry' : 'other' };
}

/**
 * The digit a child writes in a blank when the carry into its column is left out; null when no carry
 * comes in. Addition: x + k + c ≡ r, so without c the child writes x + 1. Subtraction: a blank on top
 * (x − c − k ≡ r) becomes x − 1, a blank below (k − c − x ≡ r) becomes x + 1.
 */
export function forgotCarryDigit(spec: ColumnSpec, b: ColumnBlank): number | null {
  if (carryInto(spec, b.col) !== 1) return null;
  const up = spec.op === '-' && b.row === 'top' ? -1 : 1;
  return (b.digit + up + 10) % 10;
}
