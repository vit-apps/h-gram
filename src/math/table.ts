/**
 * The multiplication-table challenge (math-phase2-pedagogy §5): a row as skip counting with blanks
 * (`7, 14, □, 28, 35, □, 49, 56, □, 70`), or a 3 × 3 window of לוח הכפל with its row and column headers.
 * math-expert (plan 2026-12-23 §C, task M-TABLE).
 *
 * core/fact-table.ts picks the cells (the row's weakest facts); this file only builds and checks the exercise.
 * Every blank is a real fact item (r, c in 2..10), so each blank can be recorded as a practice of its fact.
 *
 * Guided tiles (3 per blank: the answer and two distractors), built around real table errors:
 * 1. a skip-count slip: the answer ± n, one step too many or too few. Row form: n is the row (the skip step);
 *    window: the row or the column header (a step along the row or down the column). Always ≥ 2 · 2 − 2 > 0.
 * 2. one of, at random:
 *    - the neighbour product: the 2–10 table product nearest in value to the answer, other than the answer and
 *      distractor 1, random tie-break (7 × 8 = 56 vs 54 = 6 × 9), as for the fact game;
 *    - the reversed digits (56 → 65), only when valid: a two-digit answer with two different digits, a ones digit
 *      that is not 0, a result ≤ 100 that is not itself in the blank's row and not distractor 1.
 * The answer lands in a random position.
 */
import { createRng } from '../core/rng';
import type { CellRef, MathAnswer, MathCheck, Misconception, Rng, TableChallengeReq, TableSpec } from '../core/types';
import { factId } from './catalog';

/** Salt so a table challenge and a fact or level item that share a seed don't draw the same random stream. */
const TABLE_SALT = 0x7ab1e5ed;

/** Every product of the 2–10 table, ascending, without repeats. */
const PRODUCTS: readonly number[] = (() => {
  const set = new Set<number>();
  for (let x = 2; x <= 10; x++) for (let y = x; y <= 10; y++) set.add(x * y);
  return [...set].sort((u, v) => u - v);
})();

const isHeader = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 10;
const isFactor = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 2 && (x as number) <= 10;
const distinct = (xs: readonly number[]): boolean => new Set(xs).size === xs.length;

function validate(req: TableChallengeReq): void {
  const fail = (why: string): never => { throw new RangeError(`genTable: ${why}`); };
  const { form, rows, cols, blanks } = req;
  if (form !== 'row' && form !== 'window') fail(`unknown form ${String(form)}`);
  if (!rows.every(isHeader) || !distinct(rows)) fail(`bad rows ${JSON.stringify(rows)}`);
  if (!cols.every(isHeader) || !distinct(cols)) fail(`bad cols ${JSON.stringify(cols)}`);
  if (form === 'row') {
    if (rows.length !== 1) fail('a row challenge has exactly one row');
    if (cols.length !== 10 || cols.some((c, i) => c !== i + 1)) fail('a row challenge shows columns 1..10');
  } else if (rows.length !== 3 || cols.length !== 3) {
    fail('a window is 3 × 3');
  }
  if (blanks.length === 0) fail('no blanks');
  const seen = new Set<number>();
  for (const b of blanks) {
    const [r, c] = b;
    if (b.length !== 2 || !isFactor(r) || !isFactor(c)) fail(`blank ${JSON.stringify(b)} is not a fact (r, c in 2..10)`);
    if (!rows.includes(r) || !cols.includes(c)) fail(`blank ${JSON.stringify(b)} is outside the shown cells`);
    const key = r * 100 + c;
    if (seen.has(key)) fail(`repeated blank ${JSON.stringify(b)}`);
    seen.add(key);
  }
}

/** 56 → 65 when that is a valid distractor for a blank in row r; otherwise null. */
function reversedDigits(p: number, r: number, avoid: number): number | null {
  if (p < 10 || p > 99) return null;
  const tens = Math.floor(p / 10);
  const ones = p % 10;
  if (ones === 0 || ones === tens) return null;
  const rev = ones * 10 + tens;
  if (rev > 100 || rev === avoid) return null;
  if (rev % r === 0 && rev / r <= 10) return null; // already in row r (r × 1 … r × 10)
  return rev;
}

function tableOptions(form: TableSpec['form'], r: number, c: number, rng: Rng): number[] {
  const p = r * c;
  const step = form === 'row' ? r : (rng.next() < 0.5 ? r : c);
  const d1 = rng.next() < 0.5 ? p - step : p + step;
  const rev = reversedDigits(p, r, d1);
  let d2: number;
  if (rev !== null && rng.next() < 0.5) {
    d2 = rev;
  } else {
    let best = Number.POSITIVE_INFINITY;
    let near: number[] = [];
    for (const t of PRODUCTS) {
      if (t === p || t === d1) continue;
      const dist = Math.abs(t - p);
      if (dist < best) { best = dist; near = [t]; } else if (dist === best) near.push(t);
    }
    d2 = rng.pick(near);
  }
  return rng.shuffle([p, d1, d2]);
}

/** The exercise for cells core/fact-table.ts picked. itemId = the fact of the first blank. Throws RangeError on a bad request. */
export function genTable(req: TableChallengeReq): TableSpec {
  validate(req);
  const [r0, c0] = req.blanks[0]!;
  const blanks = req.blanks.map(([r, c]) => [r, c] as [number, number]);
  const spec: TableSpec = {
    game: 'table', itemId: factId(r0, c0), step: req.step, seed: req.seed, timerKey: 'table',
    form: req.form, rows: req.rows.slice(), cols: req.cols.slice(), blanks,
    answers: blanks.map(([r, c]) => r * c),
  };
  if (req.step === 'guided') {
    const rng = createRng((req.seed ^ TABLE_SALT) >>> 0);
    spec.options = blanks.map(([r, c]) => tableOptions(req.form, r, c, rng));
  }
  return spec;
}

const isRight = (v: number | null | undefined, want: number): boolean =>
  typeof v === 'number' && Number.isInteger(v) && v === want;

/** One boolean per blank (MathOutcome.partResults): the row passes at 2/3, the window at 3/4 (core decides). */
export function tablePartResults(spec: TableSpec, a: MathAnswer): boolean[] {
  const values = a.game === 'table' ? a.values : [];
  return spec.answers.map((want, i) => isRight(values[i], want));
}

/**
 * The tag of one wrong typed value at (r, c): ± a step is a skip-count slip (row form: ± r; window: ± r or ± c),
 * r + c is `added`; anything else is `other`. A slip wins over `added` where both fit (2 × 4: 6 = 8 − 2 = 2 + 4),
 * since a skip-counting row makes the slip the likelier error.
 */
function tagOf(form: TableSpec['form'], r: number, c: number, v: number): Misconception {
  const p = r * c;
  const steps = form === 'row' ? [r] : [r, c];
  if (steps.some((s) => v === p - s || v === p + s)) return 'skip-count-slip';
  if (v === r + c) return 'added';
  return 'other';
}

/**
 * Correct iff every blank is r × c (values are numbers, so leading zeros typed on the keypad are already gone).
 * Wrong carries cells = the wrong blanks ({ row: 'part', col: i }), expected = every answer, LTR ('21, 42, 63'),
 * and the misconception of the first wrong blank with a specific tag (else `other`; empty blanks give no tag).
 */
export function checkTable(spec: TableSpec, a: MathAnswer): MathCheck {
  const expected = spec.answers.join(', ');
  if (a.game !== 'table') return { verdict: 'wrong', expected };
  const results = tablePartResults(spec, a);
  const lengthOk = a.values.length === spec.answers.length;
  if (lengthOk && results.every(Boolean)) return { verdict: 'correct' };

  const cells: CellRef[] = [];
  let misconception: Misconception | undefined;
  results.forEach((ok, i) => {
    if (ok) return;
    cells.push({ row: 'part', col: i });
    const v = a.values[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) return;
    const [r, c] = spec.blanks[i]!;
    const tag = tagOf(spec.form, r, c, v);
    if (misconception === undefined || (misconception === 'other' && tag !== 'other')) misconception = tag;
  });
  const out: MathCheck = { verdict: 'wrong', expected };
  if (cells.length > 0) out.cells = cells;
  if (misconception !== undefined) out.misconception = misconception;
  return out;
}
