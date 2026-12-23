/**
 * Property tests for vertical addition and subtraction (M1, math-ladders.md §2).
 * ≥ 2,000 seeds × every add/sub level × every step (and the recovery variant), each checked
 * against an INDEPENDENT oracle below (BigInt, string-digit schoolbook arithmetic, and the
 * low-part formulas for carries and borrows). The oracle never calls src/math.
 */
import { describe, expect, it } from 'vitest';
import { genColumn } from '../../../src/math/column';
import { MATH_LEVELS, type ColumnParams, type LevelDef } from '../../../src/math/ladders';
import type { ColumnSpec, MathExerciseRef, MathLevelItemId, MathStep } from '../../../src/core/types';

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
const topAfter = (a: number, b: number, i: number): number =>
  digitAt(a, i) - (i > 0 ? borrows(a, b, i - 1) : 0) + 10 * borrows(a, b, i);

function carryCount(a: number, b: number): number {
  let c = 0;
  for (let i = 1; i <= len(a + b); i++) c += carryInto(a, b, i);
  return c;
}
function borrowCount(a: number, b: number): number {
  let c = 0;
  for (let i = 0; i < len(a); i++) c += borrows(a, b, i);
  return c;
}
function zeroLenders(a: number, b: number): number {
  let c = 0;
  for (let i = 1; i < len(a); i++) if (digitAt(a, i) === 0 && borrows(a, b, i - 1)) c++;
  return c;
}
const ROUND_MINUENDS = [10000, 20000, 30000, 40000, 50000, 60000, 70000, 80000, 90000, 100000];

// ───────────────────────── Helpers ─────────────────────────

const SEEDS = 2000;
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];
/** The phase-1 levels add.1–6 / sub.1–6 (order 0–5). The phase-2 levels (add.7–8, sub.7–8) have their own suite, column-p2.property.test.ts. */
const PHASE1 = (list: readonly LevelDef[]): LevelDef[] => list.filter((d) => d.order <= 5);
const ADD1 = PHASE1(MATH_LEVELS.add), SUB1 = PHASE1(MATH_LEVELS.sub);
const LEVELS: LevelDef[] = [...ADD1, ...SUB1];

function paramsOf(def: LevelDef, step: MathStep): ColumnParams {
  const p = def.params!;
  return step === 'guided' && def.guided ? { ...p, ...def.guided } : p;
}

function ref(def: LevelDef, step: MathStep, seed: number, variant?: 'recovery'): MathExerciseRef {
  const r: MathExerciseRef = { itemId: `m-${def.id}` as MathLevelItemId, step, seed };
  if (variant) r.variant = variant;
  return r;
}

/** Every structural and arithmetic property of a column spec, against the oracle. */
function assertSpecSound(s: ColumnSpec): void {
  const [a, b] = s.operands;
  expect(Number.isInteger(a) && Number.isInteger(b) && a > 0 && b > 0).toBe(true);
  expect(len(a)).toBeGreaterThanOrEqual(len(b));
  if (s.op === '+') {
    expect(B(s.answer)).toBe(B(a) + B(b));
    expect(String(s.answer)).toBe(strAdd(String(a), String(b)));
    expect(s.cols.length).toBe(len(s.answer));
    expect(s.leadingOptional).toBe(0);
    expect(s.regroupings).toBe(carryCount(a, b));
    expect(s.timerKey).toBe('vertical-add');
  } else {
    expect(a).toBeGreaterThan(b);
    expect(B(s.answer)).toBe(B(a) - B(b));
    expect(String(s.answer)).toBe(strSub(String(a), String(b)));
    expect(s.cols.length).toBe(len(a));
    expect(s.leadingOptional).toBe(len(a) - len(s.answer));
    expect(s.regroupings).toBe(borrowCount(a, b));
    expect(s.timerKey).toBe('vertical-sub');
  }
  expect(s.answer).toBeGreaterThan(0);
  expect(s.answer).toBeLessThanOrEqual(100000);
  expect(s.digitsWritten).toBe(s.cols.length - s.leadingOptional);
  let rebuilt = 0n;
  s.cols.forEach((c, i) => {
    expect(c.top).toBe(i < len(a) ? digitAt(a, i) : 0);
    expect(c.bottom).toBe(i < len(b) ? digitAt(b, i) : null);
    expect(c.result).toBe(digitAt(s.answer, i));
    if (s.op === '+') {
      expect(c.regroupIn).toBe(carryInto(a, b, i));
      expect(c.topAfter).toBeUndefined();
      expect((c.top + (c.bottom ?? 0) + c.regroupIn) % 10).toBe(c.result);
    } else {
      expect(c.regroupIn).toBe(borrows(a, b, i));
      expect(c.topAfter).toBe(topAfter(a, b, i));
      expect(c.topAfter! - (c.bottom ?? 0)).toBe(c.result);
    }
    rebuilt += B(c.result) * P(i);
  });
  expect(rebuilt).toBe(B(s.answer));
  // the top column of a subtraction never borrows (minuend ≥ subtrahend)
  if (s.op === '-') expect(s.cols[s.cols.length - 1]!.regroupIn).toBe(0);
}

/** The level's own definition (digits, regrouping count and kind, limits). */
function assertFitsLevel(s: ColumnSpec, p: ColumnParams): { edge: boolean } {
  const [a, b] = s.operands;
  expect(s.op).toBe(p.op);
  const roundEdge = p.edge?.kind === 'round-minuend' && ROUND_MINUENDS.includes(a);
  const sumEdge = p.edge?.kind === 'sum-100000' && s.answer === 100000;
  if (roundEdge) expect([5, 6]).toContain(len(a));
  else expect(len(a)).toBe(p.topDigits);
  expect(len(b)).toBeGreaterThanOrEqual(p.bottomDigits[0]);
  expect(len(b)).toBeLessThanOrEqual(p.bottomDigits[1]);
  expect(s.regroupings).toBeGreaterThanOrEqual(p.regroup[0]);
  expect(s.regroupings).toBeLessThanOrEqual(p.regroup[1]);
  if (p.op === '+') {
    expect(s.answer).toBeLessThanOrEqual(p.maxResult);
    if (!p.carryOut && !sumEdge) expect(len(s.answer)).toBe(len(a));
  } else if (p.zeroLenders) {
    const z = zeroLenders(a, b);
    expect(z).toBeGreaterThanOrEqual(p.zeroLenders[0]);
    expect(z).toBeLessThanOrEqual(p.zeroLenders[1]);
  }
  return { edge: roundEdge || sumEdge };
}

// ───────────────────────── Tests ─────────────────────────

describe('the add/sub ladder data', () => {
  it('has 6 phase-1 levels per skill, in order, each with column params of the right op', () => {
    expect(ADD1.map((d) => d.id)).toEqual(['add.1', 'add.2', 'add.3', 'add.4', 'add.5', 'add.6']);
    expect(SUB1.map((d) => d.id)).toEqual(['sub.1', 'sub.2', 'sub.3', 'sub.4', 'sub.5', 'sub.6']);
    for (const d of LEVELS) {
      expect(d.params?.kind).toBe('column');
      expect(d.params?.op).toBe(d.skill === 'add' ? '+' : '-');
      expect(d.params!.bottomDigits[1]).toBeLessThanOrEqual(d.params!.topDigits);
    }
  });

  it('climbs one thing at a time: digits never shrink along a skill (phase 1)', () => {
    for (const list of [ADD1, SUB1]) {
      for (let i = 1; i < list.length; i++) expect(list[i]!.params!.topDigits).toBeGreaterThanOrEqual(list[i - 1]!.params!.topDigits);
    }
  });
});

describe.each(LEVELS.map((d) => [d.id, d] as const))('%s', (_id, def) => {
  it.each(STEPS)(`${SEEDS} seeds at %s: correct against the oracle and inside the level`, (step) => {
    const p = paramsOf(def, step);
    const counts = new Map<number, number>();
    const bLens = new Set<number>();
    let edges = 0;
    const seen = new Set<string>();
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = genColumn(ref(def, step, seed), def);
      expect(s.game).toBe('column');
      expect(s.itemId).toBe(`m-${def.id}`);
      expect(s.step).toBe(step);
      expect(s.seed).toBe(seed);
      expect(s.variant).toBeUndefined();
      assertSpecSound(s);
      if (assertFitsLevel(s, p).edge) edges++;
      counts.set(s.regroupings, (counts.get(s.regroupings) ?? 0) + 1);
      bLens.add(len(s.operands[1]));
      seen.add(s.operands.join(s.op));
    }
    // every regrouping count of the range that can occur does occur, and every bottom length occurs
    // without the edge cases: the top column carries only with carryOut, and never borrows
    const maxPossible = p.op === '+' && p.carryOut ? p.topDigits : p.topDigits - 1;
    for (let k = p.regroup[0]; k <= Math.min(p.regroup[1], maxPossible); k++) {
      if (p.op === '-' && p.zeroLenders && k < p.zeroLenders[0] + 1) continue; // a zero lender needs ≥ 2 borrows
      expect(counts.get(k) ?? 0, `regroupings ${k}`).toBeGreaterThan(SEEDS * 0.03);
    }
    for (let l = p.bottomDigits[0]; l <= p.bottomDigits[1]; l++) expect(bLens.has(l), `bottom length ${l}`).toBe(true);
    if (p.edge) {
      expect(edges / SEEDS).toBeGreaterThan(p.edge.share * 0.5);
      expect(edges / SEEDS).toBeLessThan(p.edge.share * 2 + 0.02);
    }
    // variety: most seeds give a different exercise
    expect(seen.size).toBeGreaterThan(Math.min(SEEDS * 0.5, 200));
  });

  it('is deterministic: the same ref gives a deep-equal spec; the step does not change the numbers', () => {
    for (let seed = 0; seed < 300; seed++) {
      const r = ref(def, 'plain', seed * 7919);
      expect(genColumn(r, def)).toEqual(genColumn({ ...r }, def));
      if (!def.guided) expect(genColumn(ref(def, 'solo', seed * 7919), def).operands).toEqual(genColumn(r, def).operands);
    }
  });

  it(`recovery: ${SEEDS} seeds are easier (the level below at guided, or the first level's easy form)`, () => {
    const below = MATH_LEVELS[def.skill][def.order - 1];
    const p = below ? paramsOf(below, 'guided') : def.recovery!;
    expect(p).toBeDefined();
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = genColumn(ref(def, 'solo', seed, 'recovery'), def);
      expect(s.itemId).toBe(`m-${def.id}`);
      expect(s.step).toBe('guided');
      expect(s.variant).toBe('recovery');
      assertSpecSound(s);
      assertFitsLevel(s, p);
    }
  });
});

describe('specific ladder rules', () => {
  const def = (id: string): LevelDef => LEVELS.find((d) => d.id === id)!;
  const gen = (id: string, step: MathStep, seed: number, variant?: 'recovery') => genColumn(ref(def(id), step, seed, variant), def(id));

  it('add.1 recovery has 0 carries and a 1-digit bottom number', () => {
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = gen('add.1', 'guided', seed, 'recovery');
      expect(s.regroupings).toBe(0);
      expect(len(s.operands[1])).toBe(1);
    }
  });

  it('sub.4 plain/solo always borrows across the zero in the tens; guided never does', () => {
    for (let seed = 0; seed < SEEDS; seed++) {
      for (const step of ['plain', 'solo'] as const) {
        const s = gen('sub.4', step, seed);
        expect(digitAt(s.operands[0], 1)).toBe(0);
        expect(s.cols[1]!.topAfter).toBe(9);
        expect(s.regroupings).toBe(2);
      }
      const g = gen('sub.4', 'guided', seed);
      expect(zeroLenders(g.operands[0], g.operands[1])).toBe(0);
      expect(g.regroupings).toBe(2);
    }
  });

  it('sub.3 never lends from a zero; sub.6 always does', () => {
    for (let seed = 0; seed < SEEDS; seed++) {
      const s3 = gen('sub.3', 'plain', seed);
      expect(zeroLenders(s3.operands[0], s3.operands[1])).toBe(0);
      const s6 = gen('sub.6', 'plain', seed);
      expect(zeroLenders(s6.operands[0], s6.operands[1])).toBeGreaterThanOrEqual(1);
    }
  });

  it('add.4 and add.5 sometimes carry into a new column; add.6 only to reach exactly 100,000', () => {
    let out4 = 0, out5 = 0, hundredK = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      const s4 = gen('add.4', 'plain', seed);
      if (s4.cols.length === 4) { out4++; expect(s4.cols[3]).toEqual({ top: 0, bottom: null, regroupIn: 1, result: 1 }); }
      if (gen('add.5', 'plain', seed).cols.length === 5) out5++;
      const s6 = gen('add.6', 'plain', seed);
      if (s6.cols.length === 6) { hundredK++; expect(s6.answer).toBe(100000); }
    }
    expect(out4).toBeGreaterThan(SEEDS * 0.1);
    expect(out5).toBeGreaterThan(SEEDS * 0.05);
    expect(hundredK).toBeGreaterThan(0);
  });

  it('add.4 and add.5: a new column is the exception (about 30%), so most items change one thing at a time', () => {
    const N = 4000;
    for (const id of ['add.4', 'add.5'] as const) {
      for (const step of ['guided', 'plain', 'solo'] as const) {
        let out = 0;
        for (let seed = 0; seed < N; seed++) {
          const s = gen(id, step, seed);
          // oracle: the sum is longer than the top number
          if (len(s.operands[0] + s.operands[1]) > len(s.operands[0])) out++;
        }
        const share = out / N;
        expect(share, `${id} ${step}`).toBeGreaterThan(0.2);
        expect(share, `${id} ${step}`).toBeLessThan(0.4);
      }
    }
  });

  it('add.4: several carries without a new column is the common case (478 + 356 style)', () => {
    let several = 0;
    for (let seed = 0; seed < 4000; seed++) {
      const s = gen('add.4', 'plain', seed);
      if (carryCount(s.operands[0], s.operands[1]) >= 2 && len(s.answer) === 3) several++;
    }
    expect(several / 4000).toBeGreaterThan(0.6);
  });

  it('sub.6 mixes in round minuends, including 100000 with a 6-column layout', () => {
    let r100k = 0;
    let longDiffGap = 0;
    for (let seed = 0; seed < SEEDS * 3; seed++) {
      const s = gen('sub.6', 'plain', seed);
      if (s.operands[0] === 100000) {
        r100k++;
        expect(s.cols.length).toBe(6);
        expect(s.cols[5]).toEqual({ top: 1, bottom: null, regroupIn: 0, topAfter: 0, result: 0 });
      }
      if (s.leadingOptional > 0) longDiffGap++;
    }
    expect(r100k).toBeGreaterThan(0);
    expect(longDiffGap).toBeGreaterThan(0);
  });

  it('5 regroupings in add.6 / sub.6 happen only through the edge cases', () => {
    for (let seed = 0; seed < SEEDS * 3; seed++) {
      const a6 = gen('add.6', 'plain', seed);
      if (a6.regroupings === 5) expect(a6.answer).toBe(100000);
      const s6 = gen('sub.6', 'plain', seed);
      if (s6.regroupings === 5) expect(s6.operands[0]).toBe(100000);
    }
  });

  it('subtraction leaves high columns optional when the difference is shorter (sub.2: 52 − 47 style)', () => {
    let short = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = gen('sub.2', 'plain', seed);
      if (s.answer < 10) { short++; expect(s.leadingOptional).toBe(1); expect(s.digitsWritten).toBe(1); }
    }
    expect(short).toBeGreaterThan(0);
  });

  it('the bottom number is never 0-led and the difference is never 0', () => {
    for (const d of LEVELS) {
      for (let seed = 0; seed < 500; seed++) {
        const s = genColumn(ref(d, 'plain', seed), d);
        expect(String(s.operands[1])[0]).not.toBe('0');
        expect(s.answer).not.toBe(0);
      }
    }
  });

  it('works for large and negative seeds alike', () => {
    for (const seed of [0, 1, -1, 2 ** 31, 2 ** 32 - 1, Number.MAX_SAFE_INTEGER, -987654321]) {
      for (const d of LEVELS) assertSpecSound(genColumn(ref(d, 'plain', seed), d));
    }
  });
});
