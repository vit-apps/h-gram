/**
 * Vertical multiplication (בניית המגדל): floors (מכפלות חלקיות) and the roof (math-expert, M2).
 * Level contents: design/specs/math-ladders.md §4; the generator reads only `def.params` (TowerParams).
 *
 * Layout (all arrays ones first, LTR on screen):
 * - One floor per digit of the multiplier b (ones digit first). Floor i is a × (digit i of b); its
 *   `value` is that partial product WITHOUT the ×10, and `shift = i`.
 * - `floor.cols` uses ABSOLUTE columns (col 0 = the ones column of the whole tower). The first `shift`
 *   cells are the grey placeholder 0 (`{ top: 0, bottom: null, regroupIn: 0, result: 0 }`): pre-laid,
 *   never entered, not counted in `digitsWritten`. Then one cell per written digit:
 *   `top` = the multiplicand's digit (0 in the last column when only the carry is written there),
 *   `bottom` = the multiplier digit of this floor (null in that carry-only column),
 *   `regroupIn` = the carry INTO this column (0–8), `result` = the digit to write.
 * - The roof (b has 2 digits) is the column sum of floor 0 and the shifted floor 1:
 *   `top` = floor 0's digit, `bottom` = floor 1's digit incl. the placeholder 0 in col 0 (null beyond it),
 *   `regroupIn` = the carry into the column (0 or 1).
 * - `MathAnswer` for the tower uses the same absolute columns: `floors[i][col]`, `roof[col]`.
 *   Placeholder cells may be null or 0. Extra high cells may be null or 0 (a leading zero).
 * - Carries (`TowerParams.carries`, math-ladders §4): a column j of a that is not the leftmost, with
 *   a_j × digit + carry-in ≥ 10. The leftmost product is written in full (4 × 6 + 4 = 28), so it is not one.
 *   `regroupings` = those floor carries + the roof's carries (each roof column with a carry in).
 * - Extra rule on top of the params: the multiplicand never ends in 0, and a 2-digit multiplier never ends
 *   in 0 (no all-zero floor and no "just add a 0" shortcut that skips the algorithm).
 * - Recovery (golden apple): one level easier, played at `guided`; mul.1 → 2 digits × 2–5 with no carry
 *   (towerParamsFor). `itemId` stays the original item.
 */
import { createRng } from '../core/rng';
import type {
  CellRef, ColumnCell, EntryStep, MathAnswer, MathCheck, MathExerciseRef, MathStep, Misconception, Rng, TowerSpec,
} from '../core/types';
import type { LevelDef } from './ladders';

export type Range = readonly [number, number];

/** Generator input of one tower level (math-ladders.md §4). */
export interface TowerParams {
  /** Digits of the top factor a (inclusive). */
  aDigits: Range;
  /** Digits of the bottom factor b: 1 → one floor, no roof; 2 → two floors and a roof. */
  bDigits: 1 | 2;
  /** Values of b (2 digits: the ones digit is never 0). */
  bRange: Range;
  /** Carries inside the floors (ladder definition, see above), inclusive; null = any. */
  carries: Range | null;
  maxProduct: number;
}

/** The tower ladder, keyed by level id (math-ladders.md §4). */
export const TOWER_LEVELS: Readonly<Record<string, TowerParams>> = {
  'mul.1': { aDigits: [2, 2], bDigits: 1, bRange: [2, 9], carries: [0, 1], maxProduct: 100_000 },
  'mul.2': { aDigits: [3, 4], bDigits: 1, bRange: [2, 9], carries: [1, 3], maxProduct: 100_000 },
  'mul.3': { aDigits: [2, 2], bDigits: 2, bRange: [12, 99], carries: null, maxProduct: 100_000 },
  'mul.4': { aDigits: [3, 3], bDigits: 2, bRange: [12, 99], carries: null, maxProduct: 100_000 },
};

/** Golden-apple form of the first level: 2 digits × 2–5 with no carry. */
export const TOWER_RECOVERY_FIRST: TowerParams = { aDigits: [2, 2], bDigits: 1, bRange: [2, 5], carries: [0, 0], maxProduct: 100_000 };

const LEVEL_ORDER = ['mul.1', 'mul.2', 'mul.3', 'mul.4'] as const;

/**
 * The params genTower uses for (def, ref). Recovery is one level easier (mul.1 → TOWER_RECOVERY_FIRST), and it
 * is lowered only when `def` is the item's own level, so a registry that already passes the lower def
 * (itemId 'm-mul.3', def mul.2) is not lowered twice.
 */
export function towerParamsFor(def: LevelDef, ref: Pick<MathExerciseRef, 'itemId' | 'variant'>): TowerParams {
  const own = TOWER_LEVELS[def.id];
  if (def.skill !== 'mul' || !own) throw new Error(`genTower: ${def.id} is not a tower level`);
  if (ref.variant !== 'recovery' || ref.itemId !== `m-${def.id}`) return own;
  const i = LEVEL_ORDER.indexOf(def.id as (typeof LEVEL_ORDER)[number]);
  const below = i > 0 ? TOWER_LEVELS[LEVEL_ORDER[i - 1]!] : undefined;
  return below ?? TOWER_RECOVERY_FIRST;
}

const STEPS: readonly MathStep[] = ['guided', 'plain', 'solo'];
const MAX_RESULT = 100_000;
const TOWER_SALT = 0x2545f491;
const TRIES = 2000;

const digitsOf = (n: number): number[] => {
  const out: number[] = [];
  let x = n;
  do { out.push(x % 10); x = Math.floor(x / 10); } while (x > 0);
  return out;
};

function isMathStep(s: string): s is MathStep {
  return (STEPS as readonly string[]).includes(s);
}

// ───────────────────────── Spec building ─────────────────────────

const PLACEHOLDER_CELL = (): ColumnCell => ({ top: 0, bottom: null, regroupIn: 0, result: 0 });

/** Schoolbook a × m, ones first, preceded by `shift` placeholder cells. */
function buildFloor(a: number, m: number, shift: number): ColumnCell[] {
  const cols: ColumnCell[] = Array.from({ length: shift }, PLACEHOLDER_CELL);
  let carry = 0;
  for (const d of digitsOf(a)) {
    const t = d * m + carry;
    cols.push({ top: d, bottom: m, regroupIn: carry, result: t % 10 });
    carry = Math.floor(t / 10);
  }
  if (carry > 0) cols.push({ top: 0, bottom: null, regroupIn: carry, result: carry }); // carry ≤ 8: one digit
  return cols;
}

/** Column sum of two absolute digit rows (ones first); bottom null beyond the second row. */
function buildRoof(top: readonly number[], bottom: readonly number[]): ColumnCell[] {
  const n = Math.max(top.length, bottom.length);
  const cols: ColumnCell[] = [];
  let carry = 0;
  for (let i = 0; i < n; i++) {
    const x = top[i] ?? 0;
    const y = bottom[i];
    const t = x + (y ?? 0) + carry;
    cols.push({ top: x, bottom: y ?? null, regroupIn: carry, result: t % 10 });
    carry = Math.floor(t / 10);
  }
  if (carry > 0) cols.push({ top: 0, bottom: null, regroupIn: carry, result: carry });
  return cols;
}

/** Floor carries in the ladder's sense: carry cells that sit on a digit of a (not the carry-only column). */
const carriesInFloor = (cols: readonly ColumnCell[]) => cols.filter((c) => c.bottom !== null && c.regroupIn > 0).length;

/** Carries inside the floors of a × b (math-ladders §4 definition), over all floors. */
export function towerCarries(a: number, b: number): number {
  return digitsOf(b).reduce((n, m) => n + carriesInFloor(buildFloor(a, m, 0)), 0);
}

type TowerCore = Pick<TowerSpec, 'a' | 'b' | 'answer' | 'floors' | 'roof' | 'digitsWritten' | 'regroupings'>;

function buildTower(a: number, b: number): TowerCore {
  const bd = digitsOf(b);
  const floors = bd.map((m, i) => ({ value: a * m, shift: i, cols: buildFloor(a, m, i) }));
  const roof = floors.length === 2
    ? buildRoof(floors[0]!.cols.map((c) => c.result), floors[1]!.cols.map((c) => c.result))
    : null;
  const digitsWritten = floors.reduce((n, f) => n + f.cols.length - f.shift, 0) + (roof?.length ?? 0);
  const regroupings = floors.reduce((n, f) => n + carriesInFloor(f.cols), 0)
    + (roof ? roof.filter((c) => c.regroupIn > 0).length : 0);
  return { a, b, answer: a * b, floors, roof, digitsWritten, regroupings };
}

function assertTowerShape(a: number, b: number): void {
  const ok = Number.isInteger(a) && Number.isInteger(b) && a >= 10 && b >= 2 && b <= 99
    && !(b >= 10 && b % 10 === 0) && a * b <= MAX_RESULT;
  if (!ok) throw new Error(`tower: ${a} × ${b} is not a tower exercise`);
}

// ───────────────────────── Drawing (a, b) from the params ─────────────────────────

/** The multipliers the params allow (1 digit: 2–9; 2 digits: ones digit ≠ 0), ascending. */
function multipliers(p: TowerParams): number[] {
  const [lo, hi] = p.bDigits === 1 ? [2, 9] : [11, 99];
  const out: number[] = [];
  for (let b = Math.max(lo, p.bRange[0]); b <= Math.min(hi, p.bRange[1]); b++) if (b % 10 !== 0) out.push(b);
  return out;
}

/** An n-digit multiplicand not ending in 0, uniform. */
const drawA = (rng: Rng, n: number): number => rng.int(10 ** (n - 2), 10 ** (n - 1) - 1) * 10 + rng.int(1, 9);

function fits(a: number, b: number, p: TowerParams, carries: (k: number) => boolean): boolean {
  return a * b <= Math.min(p.maxProduct, MAX_RESULT) && carries(towerCarries(a, b));
}

/**
 * Uniform digit count, then a uniform carry count among the feasible ones, then a uniform pair with exactly
 * that many carries (bounded rejection). If the bounded search ever fails, a deterministic scan from a random
 * start finds a pair that fits the params; params that admit no pair at all throw.
 */
function drawPair(rng: Rng, p: TowerParams): [number, number] {
  const bs = multipliers(p);
  const [nLo, nHi] = p.aDigits;
  if (bs.length === 0 || nLo < 2 || nHi > 5 || nLo > nHi) throw new Error('genTower: params admit no exercise');
  const n = rng.int(nLo, nHi);
  const maxCarries = (n - 1) * p.bDigits;
  const range = p.carries;
  const ks: number[] = [];
  if (range) for (let k = Math.max(0, range[0]); k <= Math.min(maxCarries, range[1]); k++) ks.push(k);
  const k = ks.length > 0 ? rng.pick(ks) : null;
  const exact = (c: number) => (range === null ? true : c === k);
  const inRange = (c: number) => (range === null ? true : c >= range[0] && c <= range[1]);

  for (let i = 0; i < TRIES; i++) {
    const a = drawA(rng, n);
    const b = rng.pick(bs);
    if (fits(a, b, p, exact)) return [a, b];
  }
  // Fallback (not expected in practice): scan every pair of the params from a random start.
  const pairs: [number, number][] = [];
  for (let m = nLo; m <= nHi; m++) {
    for (let a = 10 ** (m - 1) + 1; a < 10 ** m; a++) {
      if (a % 10 === 0) continue;
      for (const b of bs) pairs.push([a, b]);
    }
  }
  const start = rng.int(0, pairs.length - 1);
  for (let i = 0; i < pairs.length; i++) {
    const [a, b] = pairs[(start + i) % pairs.length]!;
    if (fits(a, b, p, inRange)) return [a, b];
  }
  throw new Error('genTower: params admit no exercise');
}

export function genTower(ref: MathExerciseRef, def: LevelDef): TowerSpec {
  const p = towerParamsFor(def, ref);
  if (!isMathStep(ref.step)) throw new Error(`genTower: ${ref.step} is not a level step`);
  const recovery = ref.variant === 'recovery';
  const step: MathStep = recovery ? 'guided' : ref.step;
  const rng = createRng((ref.seed ^ TOWER_SALT) >>> 0);

  const [a, b] = drawPair(rng, p);
  assertTowerShape(a, b);

  const spec: TowerSpec = {
    game: 'tower', itemId: ref.itemId, step, seed: ref.seed, timerKey: 'vertical-mul',
    ...buildTower(a, b),
  };
  if (recovery) spec.variant = 'recovery';
  return spec;
}

/**
 * A tower spec for a fixed a × b (crafted tests, parents' examples, tutorials).
 * a ≥ 10; b 2–99 not ending in 0 when it has 2 digits; a × b ≤ 100,000.
 */
export function towerSpecFor(
  a: number, b: number,
  base: Pick<TowerSpec, 'itemId' | 'step' | 'seed'> = { itemId: b < 10 ? 'm-mul.1' : 'm-mul.3', step: 'plain', seed: 0 },
): TowerSpec {
  assertTowerShape(a, b);
  return { game: 'tower', ...base, timerKey: 'vertical-mul', ...buildTower(a, b) };
}

// ───────────────────────── Entries and answers ─────────────────────────

/** Floor 0 ones → … → floor 1 (from col 1; the grey placeholder 0 is not an entry) → roof ones → …. */
export function towerEntries(spec: TowerSpec): EntryStep[] {
  const out: EntryStep[] = [];
  spec.floors.forEach((f, floor) => {
    for (let col = f.shift; col < f.cols.length; col++) {
      out.push({ cell: { row: 'floor', floor, col }, digit: f.cols[col]!.result, optional: false });
    }
  });
  spec.roof?.forEach((c, col) => out.push({ cell: { row: 'roof', col }, digit: c.result, optional: false }));
  return out;
}

type TowerAnswer = Extract<MathAnswer, { game: 'tower' }>;

/** An answer in the checker's layout: blank (all null), or `filled` with the right digits (placeholders 0). */
export function towerAnswer(spec: TowerSpec, filled = false): TowerAnswer {
  return {
    game: 'tower',
    floors: spec.floors.map((f) => f.cols.map((c) => (filled ? c.result : null))),
    roof: spec.roof ? spec.roof.map((c) => (filled ? c.result : null)) : null,
  };
}

// ───────────────────────── Checker ─────────────────────────

type Cells = readonly (number | null | undefined)[];

const isDigit = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 9;
const blankOrZero = (x: number | null | undefined) => x === null || x === undefined || x === 0;

/** Column indexes where a row differs from the expected cells (placeholders: blank or 0; beyond: blank or 0). */
function wrongCols(expected: readonly ColumnCell[], shift: number, got: Cells | null | undefined): number[] {
  const g = got ?? [];
  const bad: number[] = [];
  const n = Math.max(expected.length, g.length);
  for (let col = 0; col < n; col++) {
    const v = g[col];
    if (col < shift || col >= expected.length) {
      if (!blankOrZero(v)) bad.push(col);
    } else if (!isDigit(v) || v !== expected[col]!.result) {
      bad.push(col);
    }
  }
  return bad;
}

/** Digits (ones first) → value; null if any cell isn't a digit/blank. Blank cells count as 0. */
function valueOf(row: Cells | null | undefined): number | null {
  if (!row) return null;
  let v = 0;
  for (let i = row.length - 1; i >= 0; i--) {
    const x = row[i];
    if (x === null || x === undefined) { v *= 10; continue; }
    if (!isDigit(x)) return null;
    v = v * 10 + x;
  }
  return v;
}

/** Every wrong cell holds the digit the column would have without its carry (blank in a carry-only column). */
function looksLikeForgotCarry(cols: readonly ColumnCell[], bad: readonly number[], got: Cells, noCarry: (c: ColumnCell) => number | null): boolean {
  if (bad.length === 0) return false;
  return bad.every((col) => {
    const c = cols[col];
    if (!c || c.regroupIn === 0) return false;
    const want = noCarry(c);
    const v = got[col];
    return want === null ? blankOrZero(v) : v === want;
  });
}

const floorNoCarry = (c: ColumnCell): number | null => (c.bottom === null ? null : (c.top * c.bottom) % 10);

/**
 * The values a floor a × m takes when the child drops the carry into some of its columns (a set of column
 * indexes, ones first; index = digits of a means "did not write the last carry"). The carries out of each
 * column follow what the child actually got there: 67 × 8 without the 5 → 6, 48 → 486.
 */
function floorValuesWithoutCarries(a: number, m: number): Set<number> {
  const ad = digitsOf(a);
  const out = new Set<number>();
  for (let drop = 1; drop < 1 << (ad.length + 1); drop++) {
    if (drop & 1) continue; // nothing carries into the ones
    let carry = 0;
    let v = 0;
    ad.forEach((d, j) => {
      const t = d * m + (drop & (1 << j) ? 0 : carry);
      v += (t % 10) * 10 ** j;
      carry = Math.floor(t / 10);
    });
    if (!(drop & (1 << ad.length))) v += carry * 10 ** ad.length;
    out.add(v);
  }
  out.delete(a * m);
  return out;
}

/** The floor's own digits (from its shift) as a value, when the placeholders are blank or 0. */
function floorValue(f: TowerSpec['floors'][number], got: Cells): number | null {
  for (let col = 0; col < f.shift; col++) if (!blankOrZero(got[col])) return null;
  return valueOf(got.slice(f.shift));
}
const roofNoCarry = (c: ColumnCell): number | null => (c.bottom === null && c.top === 0 ? null : (c.top + (c.bottom ?? 0)) % 10);

export function checkTower(spec: TowerSpec, a: MathAnswer): MathCheck {
  const expected = String(spec.answer);
  if (a.game !== 'tower') return { verdict: 'wrong', expected };

  const cells: CellRef[] = [];
  let misconception: Misconception | undefined;

  spec.floors.forEach((f, floor) => {
    const got = a.floors[floor] ?? [];
    const bad = wrongCols(f.cols, f.shift, got);
    for (const col of bad) cells.push({ row: 'floor', floor, col });
    if (bad.length === 0 || misconception) return;
    if (f.shift > 0 && valueOf(got) === f.value && valueOf(got) !== null) misconception = 'misaligned';
    else if (looksLikeForgotCarry(f.cols, bad, got, floorNoCarry)) misconception = 'forgot-carry';
    else if (floorValuesWithoutCarries(spec.a, f.cols[f.shift]!.bottom!).has(floorValue(f, got) ?? -1)) misconception = 'forgot-carry';
    else misconception = 'other';
  });
  // Extra floors beyond b's digits must be empty.
  for (let floor = spec.floors.length; floor < a.floors.length; floor++) {
    (a.floors[floor] ?? []).forEach((v, col) => { if (!blankOrZero(v)) cells.push({ row: 'floor', floor, col }); });
  }

  if (spec.roof) {
    const got = a.roof ?? [];
    const bad = wrongCols(spec.roof, 0, got);
    for (const col of bad) cells.push({ row: 'roof', col });
    if (bad.length > 0 && !misconception) {
      const f0 = valueOf(a.floors[0]);
      const f1 = valueOf((a.floors[1] ?? []).slice(spec.floors[1]!.shift));
      const roofV = valueOf(got);
      if (f0 !== null && f1 !== null && roofV !== null && roofV === f0 + f1) misconception = 'forgot-placeholder';
      else if (looksLikeForgotCarry(spec.roof, bad, got, roofNoCarry)) misconception = 'forgot-carry';
      else misconception = 'other';
    }
  } else {
    (a.roof ?? []).forEach((v, col) => { if (!blankOrZero(v)) cells.push({ row: 'roof', col }); });
  }

  if (cells.length === 0) return { verdict: 'correct' };
  return { verdict: 'wrong', expected, cells, misconception: misconception ?? 'other' };
}
