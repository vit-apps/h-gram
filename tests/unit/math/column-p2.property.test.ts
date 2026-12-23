/**
 * Property tests for the phase-2 column levels (M-COL, math-phase2-pedagogy §2.1 and §8):
 * add.7 / sub.7 up to 200,000, the missing-digit levels add.8 / sub.8, and the plain sign at solo.
 * ≥ 2,000 seeds × every level × every step, plus the recovery variant. Every spec is checked against
 * an INDEPENDENT oracle below (BigInt, string-digit schoolbook arithmetic, and a brute force over all
 * 10^k fillings of the blanks). The oracle never calls src/math.
 *
 * The levels are defined here exactly as the plan fixes them (§A.6, pedagogy §2.1), because M-LADDER
 * registers them in parallel. Once ladders.ts has them, the registered defs run through the same suite.
 */
import { describe, expect, it } from 'vitest';
import { checkColumn, columnEntries, genColumn } from '../../../src/math/column';
import { MATH_LEVELS, levelDef, recoveryColumnParams, type ColumnParams, type LevelDef, type Range } from '../../../src/math/ladders';
import type { ColumnSpec, MathAnswer, MathExerciseRef, MathLevelItemId, MathStep } from '../../../src/core/types';

// ───────────────────────── Oracle ─────────────────────────

const B = (n: number): bigint => BigInt(n);
const P = (i: number): bigint => 10n ** BigInt(i);
const digitAt = (n: number, i: number): number => Number((B(n) / P(i)) % 10n);
const len = (n: number): number => String(n).length;

function strAdd(a: string, b: string): string {
  let i = a.length - 1, j = b.length - 1, carry = 0, out = '';
  while (i >= 0 || j >= 0 || carry) {
    const s = (i >= 0 ? a.charCodeAt(i--) - 48 : 0) + (j >= 0 ? b.charCodeAt(j--) - 48 : 0) + carry;
    out = String(s % 10) + out;
    carry = s >= 10 ? 1 : 0;
  }
  return out.replace(/^0+(?=\d)/, '');
}

function strSub(a: string, b: string): string {
  let i = a.length - 1, j = b.length - 1, borrow = 0, out = '';
  while (i >= 0) {
    let s = (a.charCodeAt(i--) - 48) - borrow - (j >= 0 ? b.charCodeAt(j--) - 48 : 0);
    borrow = s < 0 ? 1 : 0;
    if (s < 0) s += 10;
    out = String(s) + out;
  }
  if (j >= 0 || borrow) throw new Error('strSub: a < b');
  return out.replace(/^0+(?=\d)/, '');
}

/** Addition: carry INTO column i iff the low parts overflow. */
const carryInto = (a: number, b: number, i: number): number =>
  i === 0 ? 0 : (B(a) % P(i)) + (B(b) % P(i)) >= P(i) ? 1 : 0;
/** Subtraction: column i borrows from i+1 iff the low part of a is smaller. */
const borrows = (a: number, b: number, i: number): number => (B(a) % P(i + 1) < B(b) % P(i + 1) ? 1 : 0);

function regroupCount(op: '+' | '-', a: number, b: number): number {
  let c = 0;
  if (op === '+') for (let i = 1; i <= len(a + b); i++) c += carryInto(a, b, i);
  else for (let i = 0; i < len(a); i++) c += borrows(a, b, i);
  return c;
}

/** The carry a child must take into column i: addition from column i−1; subtraction, the lend to column i−1. */
const carryIn = (op: '+' | '-', a: number, b: number, i: number): number =>
  op === '+' ? carryInto(a, b, i) : i > 0 ? borrows(a, b, i - 1) : 0;

/** Replace the digit of n (as a string) in column col (ones first). */
function withDigit(n: string, col: number, d: number): string {
  const ix = n.length - 1 - col;
  return n.slice(0, ix) + String(d) + n.slice(ix + 1);
}

/** All fillings of the blanks (10^k of them) that make the equation true, as digit arrays. */
function bruteForce(s: ColumnSpec): number[][] {
  const blanks = s.blanks!;
  const k = blanks.length;
  const sols: number[][] = [];
  for (let m = 0; m < 10 ** k; m++) {
    const ds = blanks.map((_, j) => Math.floor(m / 10 ** j) % 10);
    let top = String(s.operands[0]);
    let bot = String(s.operands[1]);
    blanks.forEach((bl, j) => {
      if (bl.row === 'top') top = withDigit(top, bl.col, ds[j]!);
      else bot = withDigit(bot, bl.col, ds[j]!);
    });
    const value = s.op === '+' ? BigInt(top) + BigInt(bot) : BigInt(top) - BigInt(bot);
    if (value === B(s.answer)) sols.push(ds);
  }
  return sols;
}

// ───────────────────────── The levels (plan §A.6, pedagogy §2.1) ─────────────────────────

const col = (op: '+' | '-', topDigits: number, bottomDigits: Range, regroup: Range,
  extra: Record<string, unknown> = {}): ColumnParams =>
  ({ kind: 'column', op, topDigits, bottomDigits, regroup, carryOut: false, maxResult: 100000, ...extra }) as ColumnParams;

const BLANKS = { count: [2, 3] as Range, rows: ['top', 'bottom'] as ('top' | 'bottom')[] };
const ADD7 = col('+', 5, [5, 5], [3, 5], { carryOut: true, maxResult: 199998 });
const SUB7 = col('-', 6, [4, 5], [2, 5], { topRange: [100001, 199999] });

const PLAN_DEFS: LevelDef[] = [
  { id: 'add.7', skill: 'add', order: 6, biome: 'valley', params: ADD7 },
  { id: 'sub.7', skill: 'sub', order: 6, biome: 'valley', params: SUB7 },
  // "3–4 digits" on top: both widths are run (M-LADDER picks one)
  { id: 'add.8', skill: 'add', order: 7, biome: 'valley', recovery: ADD7,
    params: col('+', 3, [3, 3], [1, 3], { carryOut: true, maxResult: 1998, blanks: BLANKS }) },
  { id: 'add.8', skill: 'add', order: 7, biome: 'valley', recovery: ADD7,
    params: col('+', 4, [3, 4], [1, 3], { carryOut: true, maxResult: 19998, blanks: BLANKS }) },
  { id: 'sub.8', skill: 'sub', order: 7, biome: 'valley', recovery: SUB7,
    params: col('-', 3, [3, 3], [1, 2], { blanks: BLANKS }) },
  { id: 'sub.8', skill: 'sub', order: 7, biome: 'valley', recovery: SUB7,
    params: col('-', 4, [3, 4], [1, 3], { blanks: BLANKS }) },
];
const REGISTERED = ['add.7', 'sub.7', 'add.8', 'sub.8'].map((id) => levelDef(id)).filter((d): d is LevelDef => !!d?.params);
const DEFS: [string, LevelDef][] = [
  ...PLAN_DEFS.map((d) => [`plan ${d.id} (top ${d.params!.topDigits})`, d] as [string, LevelDef]),
  ...REGISTERED.map((d) => [`registered ${d.id}`, d] as [string, LevelDef]),
];

type P2 = ColumnParams & { topRange?: Range; blanks?: { count: Range; rows: readonly ('top' | 'bottom')[] } };

const SEEDS = 2000;
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];

function ref(def: LevelDef, step: MathStep, seed: number, variant?: 'recovery'): MathExerciseRef {
  const r: MathExerciseRef = { itemId: `m-${def.id}` as MathLevelItemId, step, seed };
  if (variant) r.variant = variant;
  return r;
}

function paramsOf(def: LevelDef, step: MathStep): P2 {
  return (step === 'guided' && def.guided ? { ...def.params!, ...def.guided } : def.params!) as P2;
}

/** Arithmetic and layout against the oracle, and the 200,000 cap. */
function assertSound(s: ColumnSpec): void {
  const [a, b] = s.operands;
  expect(Number.isInteger(a) && Number.isInteger(b) && a > 0 && b > 0).toBe(true);
  expect(len(a)).toBeGreaterThanOrEqual(len(b));
  if (s.op === '+') {
    expect(B(s.answer)).toBe(B(a) + B(b));
    expect(String(s.answer)).toBe(strAdd(String(a), String(b)));
    expect(s.cols.length).toBe(len(s.answer));
  } else {
    expect(B(s.answer)).toBe(B(a) - B(b));
    expect(String(s.answer)).toBe(strSub(String(a), String(b)));
    expect(s.cols.length).toBe(len(a));
    expect(s.leadingOptional).toBe(len(a) - len(s.answer));
  }
  expect(s.regroupings).toBe(regroupCount(s.op, a, b));
  expect(s.answer).toBeGreaterThan(0);
  expect(s.answer).toBeLessThanOrEqual(200000);
  expect(a).toBeLessThan(200000);
  expect(s.digitsWritten).toBe(s.cols.length - s.leadingOptional);
  s.cols.forEach((c, i) => {
    expect(c.top).toBe(i < len(a) ? digitAt(a, i) : 0);
    expect(c.bottom).toBe(i < len(b) ? digitAt(b, i) : null);
    expect(c.result).toBe(digitAt(s.answer, i));
    expect(c.regroupIn).toBe(s.op === '+' ? carryInto(a, b, i) : borrows(a, b, i));
  });
}

/** The level's own definition. */
function assertFits(s: ColumnSpec, p: P2): void {
  const [a, b] = s.operands;
  expect(s.op).toBe(p.op);
  // the phase-1 edges (add.6 / sub.6 at guided are the recovery of add.7 / sub.7)
  const roundEdge = p.edge?.kind === 'round-minuend' && a % 10000 === 0 && a <= 100000;
  const sumEdge = p.edge?.kind === 'sum-100000' && s.answer === 100000;
  if (roundEdge) expect([5, 6]).toContain(len(a));
  else expect(len(a)).toBe(p.topDigits);
  expect(len(b)).toBeGreaterThanOrEqual(p.bottomDigits[0]);
  expect(len(b)).toBeLessThanOrEqual(p.bottomDigits[1]);
  expect(s.regroupings).toBeGreaterThanOrEqual(p.regroup[0]);
  expect(s.regroupings).toBeLessThanOrEqual(p.regroup[1]);
  if (p.topRange) {
    expect(a).toBeGreaterThanOrEqual(p.topRange[0]);
    expect(a).toBeLessThanOrEqual(p.topRange[1]);
  }
  if (p.op === '+') {
    expect(s.answer).toBeLessThanOrEqual(p.maxResult);
    if (!p.carryOut && !sumEdge) expect(len(s.answer)).toBe(len(a));
  }
  if (p.blanks) assertBlanks(s, p.blanks);
  else expect(s.blanks).toBeUndefined();
}

function assertBlanks(s: ColumnSpec, bp: NonNullable<P2['blanks']>): void {
  const [a, b] = s.operands;
  const bl = s.blanks!;
  expect(bl.length).toBeGreaterThanOrEqual(bp.count[0]);
  expect(bl.length).toBeLessThanOrEqual(bp.count[1]);
  const colsUsed = bl.map((x) => x.col);
  expect(new Set(colsUsed).size).toBe(bl.length); // at most one blank per column
  expect(colsUsed).toEqual([...colsUsed].sort((x, y) => x - y)); // ones first
  for (const x of bl) {
    expect(bp.rows).toContain(x.row);
    expect(x.col).toBeLessThan(len(b)); // both operands have a digit there
    expect(x.digit).toBe(digitAt(x.row === 'top' ? a : b, x.col));
  }
  // the brute force over all 10^k fillings: exactly one solution, the hidden digits
  const sols = bruteForce(s);
  expect(sols).toEqual([bl.map((x) => x.digit)]);
  // a blank sits on a carry whenever a blankable column takes one
  const carried = range(0, len(b) - 1).filter((i) => carryIn(s.op, a, b, i) === 1);
  if (carried.length) expect(bl.some((x) => carried.includes(x.col))).toBe(true);
}

const range = (lo: number, hi: number): number[] => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
const resultRow = (n: number): MathAnswer => ({ game: 'column', digits: [...String(n)].reverse().map(Number) });

/** The checker and the entries agree with the oracle on this spec. */
function assertCheckable(s: ColumnSpec): void {
  const [a, b] = s.operands;
  if (s.blanks) {
    const digits = s.blanks.map((x) => x.digit);
    expect(checkColumn(s, { game: 'column', digits })).toEqual({ verdict: 'correct' });
    expect(columnEntries(s)).toEqual(s.blanks.map((x) => ({ cell: { row: x.row, col: x.col }, digit: x.digit, optional: false })));
    // forgot-carry on a blank: the digit without the carry into its column (never the right digit)
    s.blanks.forEach((x, j) => {
      if (carryIn(s.op, a, b, x.col) !== 1) return;
      const k = x.row === 'top' ? digitAt(b, x.col) : digitAt(a, x.col);
      const r = digitAt(s.answer, x.col);
      // the column equation without the carry, solved by trying 0..9 (oracle, not the formula in src)
      const forgot = range(0, 9).filter((y) => (s.op === '+' ? (y + k) % 10 === r
        : x.row === 'top' ? ((y - k) % 10 + 10) % 10 === r : ((k - y) % 10 + 10) % 10 === r));
      expect(forgot.length).toBe(1);
      expect(forgot[0]).not.toBe(x.digit);
      const ds = [...digits];
      ds[j] = forgot[0]!;
      const c = checkColumn(s, { game: 'column', digits: ds });
      expect(c).toMatchObject({ verdict: 'wrong', misconception: 'forgot-carry', cells: [{ row: x.row, col: x.col }] });
    });
  } else {
    expect(checkColumn(s, resultRow(s.answer))).toEqual({ verdict: 'correct' });
    // wrong-operation: the other operation on the same operands; never a coincidence with the answer
    const other = s.op === '+' ? Math.abs(a - b) : a + b;
    expect(other).not.toBe(s.answer);
    if (other > 0) {
      const c = checkColumn(s, resultRow(other));
      expect(c.verdict).toBe('wrong');
      // a tie with a same-operation digit slip goes to the sign only on a plain-sign item
      if (s.plainSign) expect(c).toMatchObject({ misconception: 'wrong-operation' });
      else expect(['wrong-operation', 'forgot-carry', 'smaller-from-larger']).toContain((c as { misconception?: string }).misconception);
    }
  }
}

// ───────────────────────── Tests ─────────────────────────

describe.each(DEFS)('%s', (_name, def) => {
  it.each(STEPS)(`${SEEDS} seeds at %s: correct against the oracle and inside the level`, (step) => {
    const p = paramsOf(def, step);
    const counts = new Map<number, number>();
    const bLens = new Set<number>();
    const blankCounts = new Map<number, number>();
    const rows = new Set<string>();
    const seen = new Set<string>();
    let big = 0;
    let shortDiff = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = genColumn(ref(def, step, seed), def);
      expect(s.itemId).toBe(`m-${def.id}`);
      expect(s.step).toBe(step);
      expect(s.variant).toBeUndefined();
      assertSound(s);
      assertFits(s, p);
      assertCheckable(s);
      // sign attention at solo (every phase-2 column level is ≥ add.5 / sub.5)
      if (step === 'solo') expect(s.plainSign).toBe(true);
      else expect(s.plainSign).toBeUndefined();
      counts.set(s.regroupings, (counts.get(s.regroupings) ?? 0) + 1);
      bLens.add(len(s.operands[1]));
      if (s.blanks) {
        blankCounts.set(s.blanks.length, (blankCounts.get(s.blanks.length) ?? 0) + 1);
        for (const x of s.blanks) rows.add(x.row);
      }
      if (s.answer >= 100000) big++;
      if (s.op === '-' && len(s.answer) < len(s.operands[0])) shortDiff++;
      seen.add(s.operands.join(s.op));
    }
    const maxPossible = p.op === '+' && p.carryOut ? p.topDigits : p.topDigits - 1;
    for (let k = p.regroup[0]; k <= Math.min(p.regroup[1], maxPossible); k++) {
      expect(counts.get(k) ?? 0, `regroupings ${k}`).toBeGreaterThan(SEEDS * 0.03);
    }
    for (let l = p.bottomDigits[0]; l <= p.bottomDigits[1]; l++) expect(bLens.has(l), `bottom length ${l}`).toBe(true);
    if (p.blanks) {
      for (let k = p.blanks.count[0]; k <= p.blanks.count[1]; k++) {
        expect(blankCounts.get(k) ?? 0, `${k} blanks`).toBeGreaterThan(SEEDS * 0.1);
      }
      for (const r of p.blanks.rows) expect(rows.has(r), `a blank on ${r}`).toBe(true);
    }
    if (p.op === '+' && p.maxResult > 100000) {
      expect(big / SEEDS).toBeGreaterThan(0.5); // about 60% reach 100,000 (pedagogy §2.1)
      expect(big / SEEDS).toBeLessThan(0.7);
    }
    if (p.topRange) {
      expect(shortDiff / SEEDS).toBeGreaterThan(0.6); // about 70% of the differences have 5 digits
      expect(shortDiff / SEEDS).toBeLessThan(0.8);
    }
    expect(seen.size).toBeGreaterThan(SEEDS * 0.9);
  });

  it('is deterministic, and the step changes neither the numbers nor the blanks', () => {
    for (let seed = 0; seed < 300; seed++) {
      const r = ref(def, 'plain', seed * 7919);
      const s = genColumn(r, def);
      expect(genColumn({ ...r }, def)).toEqual(s);
      const solo = genColumn(ref(def, 'solo', seed * 7919), def);
      expect(solo.operands).toEqual(s.operands);
      expect(solo.blanks).toEqual(s.blanks);
    }
  });

  it(`recovery: ${SEEDS} seeds play the recovery params at guided, with a coloured sign`, () => {
    const p = recoveryColumnParams(def) as P2;
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = genColumn(ref(def, 'solo', seed, 'recovery'), def);
      expect(s.itemId).toBe(`m-${def.id}`);
      expect(s.step).toBe('guided');
      expect(s.variant).toBe('recovery');
      expect(s.plainSign).toBeUndefined();
      assertSound(s);
      assertFits(s, p);
      assertCheckable(s);
    }
  });
});

describe('sign attention on the phase-1 levels', () => {
  it('plainSign is set at solo from add.5 / sub.5 on, and never below or at another step', () => {
    for (const def of [...MATH_LEVELS.add, ...MATH_LEVELS.sub]) {
      for (let seed = 0; seed < 200; seed++) {
        for (const step of STEPS) {
          const s = genColumn(ref(def, step, seed), def);
          if (step === 'solo' && def.order >= 4) expect(s.plainSign, def.id).toBe(true);
          else expect(s.plainSign, `${def.id} ${step}`).toBeUndefined();
        }
        expect(genColumn(ref(def, 'solo', seed, 'recovery'), def).plainSign).toBeUndefined();
      }
    }
  });

  it('a plain-sign item answered with the other operation is always wrong-operation', () => {
    let n = 0;
    for (const def of [...MATH_LEVELS.add, ...MATH_LEVELS.sub]) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = genColumn(ref(def, 'solo', seed), def);
        if (!s.plainSign || s.blanks) continue;
        const [a, b] = s.operands;
        const other = s.op === '+' ? Math.abs(a - b) : a + b;
        if (other === 0) continue;
        n++;
        expect(checkColumn(s, resultRow(other))).toMatchObject({ verdict: 'wrong', misconception: 'wrong-operation' });
      }
    }
    expect(n).toBeGreaterThan(SEEDS * 3);
  });

  it('the phase-1 levels stay under 100,000 and never get blanks', () => {
    for (const def of [...MATH_LEVELS.add, ...MATH_LEVELS.sub]) {
      if (def.order > 5) continue; // the phase-2 levels, once registered
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = genColumn(ref(def, 'plain', seed), def);
        expect(s.answer).toBeLessThanOrEqual(100000);
        expect(s.operands[0]).toBeLessThanOrEqual(100000);
        expect(s.blanks).toBeUndefined();
      }
    }
  });
});
