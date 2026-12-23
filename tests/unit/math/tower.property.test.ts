/**
 * Vertical multiplication (בניית המגדל): property tests against an independent string-digit / BigInt oracle (M2).
 * LevelDefs are built here (only id/skill/order/biome are read by genTower), so this file depends only on tower.ts.
 */
import { describe, expect, it } from 'vitest';
import {
  TOWER_LEVELS, TOWER_RECOVERY_FIRST, checkTower, genTower, towerAnswer, towerCarries, towerEntries, towerParamsFor,
} from '../../../src/math/tower';
import { MATH_LADDER } from '../../../src/core/types';
import type { CellRef, ColumnCell, MathExerciseRef, MathLevelId, MathStep, TowerSpec } from '../../../src/core/types';
import type { LevelDef } from '../../../src/math/ladders';

const SEEDS = 2000;
const LEVELS = ['mul.1', 'mul.2', 'mul.3', 'mul.4'] as const;
type MulLevel = (typeof LEVELS)[number];

const def = (id: MulLevel): LevelDef => ({ id: id as MathLevelId, skill: 'mul', order: LEVELS.indexOf(id), biome: 'towers' });
const ref = (id: MulLevel, step: MathStep, seed: number, variant?: 'recovery'): MathExerciseRef =>
  (variant ? { itemId: `m-${id}`, step, seed, variant } : { itemId: `m-${id}`, step, seed });

// ───────────── Independent oracle (string digits + BigInt; never calls tower.ts) ─────────────

/** Digits ones first, from the decimal string. */
const digits = (n: number | bigint): number[] => [...BigInt(n).toString()].reverse().map((c) => c.charCodeAt(0) - 48);
const len = (n: number | bigint) => BigInt(n).toString().length;
const fromDigits = (ds: readonly number[]): bigint => BigInt([...ds].reverse().join('') || '0');

interface OCell { top: number; bottom: number | null; carryIn: number; result: number }

/** Schoolbook a × m (m one digit), one cell per written digit, ones first. */
function oracleFloor(a: number, m: number): OCell[] {
  const ad = digits(a);
  const out: OCell[] = [];
  let carry = 0;
  for (const d of ad) {
    const t = d * m + carry;
    out.push({ top: d, bottom: m, carryIn: carry, result: t % 10 });
    carry = Math.floor(t / 10);
  }
  while (carry > 0) {
    out.push({ top: 0, bottom: null, carryIn: carry, result: carry % 10 });
    carry = Math.floor(carry / 10);
  }
  return out;
}

/** Schoolbook x + y (y already shifted), ones first; bottom null beyond y's digits. */
function oracleAdd(x: bigint, y: bigint): OCell[] {
  const xd = digits(x);
  const yd = digits(y);
  const n = Math.max(xd.length, yd.length);
  const out: OCell[] = [];
  let carry = 0;
  for (let i = 0; i < n; i++) {
    const t = (xd[i] ?? 0) + (yd[i] ?? 0) + carry;
    out.push({ top: xd[i] ?? 0, bottom: i < yd.length ? yd[i]! : null, carryIn: carry, result: t % 10 });
    carry = Math.floor(t / 10);
  }
  if (carry > 0) out.push({ top: 0, bottom: null, carryIn: carry, result: carry });
  return out;
}

/** Carries in the ladder's sense (math-ladders §4): a non-leftmost column of a with a_j × m + carry-in ≥ 10. */
function oracleLadderCarries(a: number, b: number): number {
  let n = 0;
  for (const m of digits(b)) {
    const ad = digits(a);
    let carry = 0;
    ad.forEach((d, j) => {
      const t = d * m + carry;
      carry = Math.floor(t / 10);
      if (j < ad.length - 1 && carry > 0) n++;
    });
  }
  return n;
}

const cellOf = (c: OCell): ColumnCell => ({ top: c.top, bottom: c.bottom, regroupIn: c.carryIn, result: c.result });
const PLACE: ColumnCell = { top: 0, bottom: null, regroupIn: 0, result: 0 };

function forLevel(id: MulLevel, fn: (spec: TowerSpec, step: MathStep, seed: number) => void, seeds = SEEDS): void {
  for (const step of MATH_LADDER) {
    for (let seed = 0; seed < seeds; seed++) fn(genTower(ref(id, step, seed), def(id)), step, seed);
  }
}

const carriesIn = (cells: readonly ColumnCell[]) => cells.filter((c) => c.regroupIn > 0).length;

// ─────────────────────────────── Tests ───────────────────────────────

describe('genTower: structure against the oracle (every mul level × every step × 2,000 seeds)', () => {
  for (const id of LEVELS) {
    describe(id, () => {
      it('answer = a × b (BigInt), ≤ 100,000, integers', () => {
        forLevel(id, (s) => {
          expect(Number.isInteger(s.a) && Number.isInteger(s.b)).toBe(true);
          expect(BigInt(s.answer)).toBe(BigInt(s.a) * BigInt(s.b));
          expect(s.answer).toBeLessThanOrEqual(100_000);
        });
      });

      it('one floor per digit of b, ones digit first; value = a × digit (BigInt), shift = index', () => {
        forLevel(id, (s) => {
          const bd = digits(s.b);
          expect(s.floors).toHaveLength(bd.length);
          s.floors.forEach((f, i) => {
            expect(BigInt(f.value)).toBe(BigInt(s.a) * BigInt(bd[i]!));
            expect(f.shift).toBe(i);
          });
        });
      });

      it('floor cells: grey placeholder 0s first, then the schoolbook cells with carries (oracle)', () => {
        forLevel(id, (s) => {
          const bd = digits(s.b);
          s.floors.forEach((f, i) => {
            const want = [...Array.from({ length: f.shift }, () => PLACE), ...oracleFloor(s.a, bd[i]!).map(cellOf)];
            expect(f.cols).toEqual(want);
            expect(f.cols).toHaveLength(f.shift + len(f.value));
            // the cells reassemble to the floor value × 10^shift
            expect(fromDigits(f.cols.map((c) => c.result))).toBe(BigInt(f.value) * 10n ** BigInt(f.shift));
          });
        });
      });

      it('roof: null for a 1-digit b; else the column sum of the shifted floors = a × b (oracle)', () => {
        forLevel(id, (s) => {
          if (s.b < 10) {
            expect(s.roof).toBeNull();
            return;
          }
          const [f0, f1] = s.floors as [TowerSpec['floors'][0], TowerSpec['floors'][0]];
          const want = oracleAdd(BigInt(f0.value), BigInt(f1.value) * 10n).map(cellOf);
          expect(s.roof).toEqual(want);
          expect(fromDigits(s.roof!.map((c) => c.result))).toBe(BigInt(s.a) * BigInt(s.b));
          expect(s.roof).toHaveLength(len(s.answer));
          // the roof's bottom digit in the ones column is the grey placeholder 0
          expect(s.roof![0]!.bottom).toBe(0);
        });
      });

      it('the single floor is the answer when b has one digit', () => {
        forLevel(id, (s) => {
          if (s.b >= 10) return;
          expect(s.floors[0]!.value).toBe(s.answer);
        });
      });

      it('digitsWritten counts every entered digit and excludes the grey placeholder 0', () => {
        forLevel(id, (s) => {
          const floorDigits = s.floors.reduce((n, f) => n + len(f.value), 0);
          expect(s.digitsWritten).toBe(floorDigits + (s.roof ? len(s.answer) : 0));
          expect(s.digitsWritten).toBe(towerEntries(s).length);
        });
      });

      it('regroupings = the ladder\'s floor carries (oracle) + the roof\'s carries (oracle)', () => {
        forLevel(id, (s) => {
          const roofCarries = s.b >= 10
            ? oracleAdd(BigInt(s.floors[0]!.value), BigInt(s.floors[1]!.value) * 10n).filter((c) => c.carryIn > 0).length
            : 0;
          expect(s.regroupings).toBe(oracleLadderCarries(s.a, s.b) + roofCarries);
        });
      });

      it('towerCarries agrees with the oracle and the level\'s carry range holds', () => {
        const range = TOWER_LEVELS[id]!.carries;
        forLevel(id, (s) => {
          const k = oracleLadderCarries(s.a, s.b);
          expect(towerCarries(s.a, s.b)).toBe(k);
          if (range) {
            expect(k).toBeGreaterThanOrEqual(range[0]);
            expect(k).toBeLessThanOrEqual(range[1]);
          }
        });
      });

      it('carries are consistent: every cell is (top × m + carryIn) mod 10 and carries out correctly', () => {
        forLevel(id, (s) => {
          const bd = digits(s.b);
          s.floors.forEach((f, i) => {
            const m = bd[i]!;
            const cells = f.cols.slice(f.shift);
            cells.forEach((c, j) => {
              const t = c.top * m + c.regroupIn;
              expect(c.result).toBe(t % 10);
              const next = cells[j + 1];
              expect(next ? next.regroupIn : 0).toBe(Math.floor(t / 10));
            });
          });
          if (s.roof) {
            s.roof.forEach((c, j) => {
              const t = c.top + (c.bottom ?? 0) + c.regroupIn;
              expect(c.result).toBe(t % 10);
              const next = s.roof![j + 1];
              expect(next ? next.regroupIn : 0).toBe(Math.floor(t / 10));
            });
          }
        });
      });

      it('identity, game and timer key', () => {
        forLevel(id, (s, step, seed) => {
          expect(s.game).toBe('tower');
          expect(s.itemId).toBe(`m-${id}`);
          expect(s.step).toBe(step);
          expect(s.seed).toBe(seed);
          expect(s.variant).toBeUndefined();
          expect(s.timerKey).toBe('vertical-mul');
        }, 200);
      });

      it('towerEntries: floor 0 ones → … → floor 1 (after the placeholder) → roof ones → …, digits from the oracle', () => {
        forLevel(id, (s) => {
          const bd = digits(s.b);
          const want: { cell: CellRef; digit: number; optional: boolean }[] = [];
          bd.forEach((m, f) => {
            oracleFloor(s.a, m).forEach((c, j) => want.push({ cell: { row: 'floor', floor: f, col: f + j }, digit: c.result, optional: false }));
          });
          if (s.b >= 10) digits(s.answer).forEach((d, col) => want.push({ cell: { row: 'roof', col }, digit: d, optional: false }));
          expect(towerEntries(s)).toEqual(want);
        });
      });

      it('filling the entries into a blank answer checks correct', () => {
        forLevel(id, (s) => {
          const ans = towerAnswer(s);
          for (const e of towerEntries(s)) {
            if (e.cell.row === 'floor') ans.floors[e.cell.floor]![e.cell.col] = e.digit;
            else if (e.cell.row === 'roof') ans.roof![e.cell.col] = e.digit;
          }
          expect(checkTower(s, ans)).toEqual({ verdict: 'correct' });
        }, 500);
      });

      it('towerAnswer(spec, true) is the full correct answer', () => {
        forLevel(id, (s) => expect(checkTower(s, towerAnswer(s, true))).toEqual({ verdict: 'correct' }), 500);
      });

      it('changing any one entered digit makes it wrong and flags exactly that cell', () => {
        forLevel(id, (s, _step, seed) => {
          const es = towerEntries(s);
          const e = es[seed % es.length]!;
          const ans = towerAnswer(s, true);
          const bad = (e.digit + 1 + (seed % 9)) % 10;
          if (e.cell.row === 'floor') ans.floors[e.cell.floor]![e.cell.col] = bad;
          else if (e.cell.row === 'roof') ans.roof![e.cell.col] = bad;
          const c = checkTower(s, ans);
          expect(c.verdict).toBe('wrong');
          if (c.verdict === 'wrong') {
            expect(c.expected).toBe(String(s.answer));
            expect(c.cells).toEqual([e.cell]);
          }
        }, 300);
      });

      it('determinism: the same ref gives a deep-equal spec', () => {
        for (const step of MATH_LADDER) {
          for (const seed of [0, 1, 2, 99, 4242, 0xffffffff]) {
            expect(genTower(ref(id, step, seed), def(id))).toEqual(genTower(ref(id, step, seed), def(id)));
          }
        }
      });

      it('seeds give variety (≥ 100 distinct exercises in 300 seeds, mul.1 ≥ 60)', () => {
        const seen = new Set<string>();
        for (let seed = 0; seed < 300; seed++) {
          const s = genTower(ref(id, 'plain', seed), def(id));
          seen.add(`${s.a}x${s.b}`);
        }
        expect(seen.size).toBeGreaterThanOrEqual(id === 'mul.1' ? 60 : 100);
      });
    });
  }
});

describe('genTower: level ranges (math-ladders.md §4; one thing changes per level)', () => {
  it('mul.1: 2-digit × 2–9, the multiplicand does not end in 0, 0–1 carries', () => {
    forLevel('mul.1', (s) => {
      expect(len(s.a)).toBe(2);
      expect(s.a % 10).not.toBe(0);
      expect(s.b).toBeGreaterThanOrEqual(2);
      expect(s.b).toBeLessThanOrEqual(9);
      expect(oracleLadderCarries(s.a, s.b)).toBeLessThanOrEqual(1);
    });
  });

  it('mul.1: about half without a carry (uniform carry count)', () => {
    let none = 0;
    let total = 0;
    forLevel('mul.1', (s) => {
      total++;
      if (oracleLadderCarries(s.a, s.b) === 0) none++;
    });
    expect(none / total).toBeGreaterThan(0.4);
    expect(none / total).toBeLessThan(0.6);
  });

  it('mul.1: the leftmost product spilling into a new column (31 × 4 = 124) occurs', () => {
    let spill = 0;
    forLevel('mul.1', (s) => { if (oracleLadderCarries(s.a, s.b) === 0 && len(s.answer) === 3) spill++; });
    expect(spill).toBeGreaterThan(0);
  });

  it('mul.2: 3–4-digit × 2–9 with 1–3 carries; every carry count and both sizes appear at every step', () => {
    const seen = { guided: new Set<string>(), plain: new Set<string>(), solo: new Set<string>() };
    forLevel('mul.2', (s, step) => {
      expect(s.a).toBeGreaterThanOrEqual(101);
      expect(s.a).toBeLessThanOrEqual(9999);
      expect(s.a % 10).not.toBe(0);
      expect(s.b).toBeGreaterThanOrEqual(2);
      expect(s.b).toBeLessThanOrEqual(9);
      const k = oracleLadderCarries(s.a, s.b);
      expect(k).toBeGreaterThanOrEqual(1);
      expect(k).toBeLessThanOrEqual(3);
      seen[step].add(`${len(s.a)}:${k}`);
    });
    for (const step of MATH_LADDER) expect(seen[step]).toEqual(new Set(['3:1', '3:2', '4:1', '4:2', '4:3']));
  });

  it('mul.2: a zero inside the multiplicand (carry over a 0, e.g. 305 × 4) appears in ≥ 5%', () => {
    let zero = 0;
    let total = 0;
    forLevel('mul.2', (s) => {
      total++;
      if (digits(s.a).slice(1).includes(0)) zero++;
    });
    expect(zero / total).toBeGreaterThanOrEqual(0.05);
  });

  it('mul.3: 2-digit × 12–99, neither factor ends in 0', () => {
    forLevel('mul.3', (s) => {
      expect(len(s.a)).toBe(2);
      expect(s.a % 10).not.toBe(0);
      expect(s.b).toBeGreaterThanOrEqual(12);
      expect(s.b).toBeLessThanOrEqual(99);
      expect(s.b % 10).not.toBe(0);
      expect(s.floors).toHaveLength(2);
      expect(s.roof).not.toBeNull();
    });
  });

  it('mul.4: 3-digit × 12–99, neither factor ends in 0, result ≤ 100,000 with 5-digit results present', () => {
    let five = 0;
    forLevel('mul.4', (s) => {
      expect(len(s.a)).toBe(3);
      expect(s.a % 10).not.toBe(0);
      expect(s.b).toBeGreaterThanOrEqual(12);
      expect(s.b).toBeLessThanOrEqual(99);
      expect(s.b % 10).not.toBe(0);
      if (len(s.answer) === 5) five++;
    });
    expect(five).toBeGreaterThan(0);
  });

  it('mul.3 / mul.4: carries in the roof appear, and also exercises with a carry-free roof', () => {
    for (const id of ['mul.3', 'mul.4'] as const) {
      let carry = 0;
      let free = 0;
      forLevel(id, (s) => {
        if (carriesIn(s.roof!) > 0) carry++;
        else free++;
      });
      expect(carry, id).toBeGreaterThan(0);
      expect(free, id).toBeGreaterThan(0);
    }
  });

  it('the largest layout stays within 6 columns', () => {
    forLevel('mul.4', (s) => {
      const width = Math.max(len(s.a), len(s.b), ...s.floors.map((f) => f.cols.length), s.roof!.length);
      expect(width).toBeLessThanOrEqual(6);
    });
  });

  it('TOWER_LEVELS lists mul.1..mul.4 first (phase 2 appends mul.5+), matching the ladder table', () => {
    expect(Object.keys(TOWER_LEVELS).sort().slice(0, LEVELS.length)).toEqual([...LEVELS]);
    expect(TOWER_LEVELS['mul.1']).toMatchObject({ aDigits: [2, 2], bDigits: 1, bRange: [2, 9], carries: [0, 1] });
    expect(TOWER_LEVELS['mul.2']).toMatchObject({ aDigits: [3, 4], bDigits: 1, bRange: [2, 9], carries: [1, 3] });
    expect(TOWER_LEVELS['mul.3']).toMatchObject({ aDigits: [2, 2], bDigits: 2, bRange: [12, 99], carries: null });
    expect(TOWER_LEVELS['mul.4']).toMatchObject({ aDigits: [3, 3], bDigits: 2, bRange: [12, 99], carries: null });
    expect(TOWER_RECOVERY_FIRST).toMatchObject({ aDigits: [2, 2], bDigits: 1, bRange: [2, 5], carries: [0, 0] });
  });
});

describe('genTower: recovery variant (golden apple: one level easier, guided)', () => {
  it('mul.1 recovery: 2 digits × 2–5 with no carry', () => {
    for (const step of MATH_LADDER) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = genTower(ref('mul.1', step, seed, 'recovery'), def('mul.1'));
        expect(s.variant).toBe('recovery');
        expect(s.step).toBe('guided');
        expect(s.itemId).toBe('m-mul.1');
        expect(len(s.a)).toBe(2);
        expect(s.b).toBeGreaterThanOrEqual(2);
        expect(s.b).toBeLessThanOrEqual(5);
        expect(oracleLadderCarries(s.a, s.b)).toBe(0);
        expect(BigInt(s.answer)).toBe(BigInt(s.a) * BigInt(s.b));
      }
    }
  });

  const lower: Record<string, (s: TowerSpec) => boolean> = {
    'mul.2': (s) => len(s.a) === 2 && s.b <= 9 && oracleLadderCarries(s.a, s.b) <= 1,
    'mul.3': (s) => len(s.a) >= 3 && s.b <= 9 && oracleLadderCarries(s.a, s.b) >= 1,
    'mul.4': (s) => len(s.a) === 2 && len(s.b) === 2,
  };

  it('mul.N recovery (N > 1) is a guided mul.(N−1) exercise, keyed by the original item', () => {
    for (const id of ['mul.2', 'mul.3', 'mul.4'] as const) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = genTower(ref(id, 'solo', seed, 'recovery'), def(id));
        expect(s.itemId).toBe(`m-${id}`);
        expect(s.step).toBe('guided');
        expect(s.variant).toBe('recovery');
        expect(lower[id]!(s), `${id} ${s.a}×${s.b}`).toBe(true);
        expect(BigInt(s.answer)).toBe(BigInt(s.a) * BigInt(s.b));
      }
    }
  });

  it('not lowered twice when the caller already passes the lower def', () => {
    const prev = { 'mul.2': 'mul.1', 'mul.3': 'mul.2', 'mul.4': 'mul.3' } as const;
    for (const id of ['mul.2', 'mul.3', 'mul.4'] as const) {
      expect(towerParamsFor(def(prev[id]), { itemId: `m-${id}`, variant: 'recovery' })).toBe(TOWER_LEVELS[prev[id]]);
      expect(towerParamsFor(def(id), { itemId: `m-${id}`, variant: 'recovery' })).toBe(TOWER_LEVELS[prev[id]]);
      for (let seed = 0; seed < 300; seed++) {
        const s = genTower(ref(id, 'guided', seed, 'recovery'), def(prev[id]));
        expect(lower[id]!(s), `${id} ${s.a}×${s.b}`).toBe(true);
      }
    }
    expect(towerParamsFor(def('mul.1'), { itemId: 'm-mul.1', variant: 'recovery' })).toBe(TOWER_RECOVERY_FIRST);
    expect(towerParamsFor(def('mul.3'), { itemId: 'm-mul.3' })).toBe(TOWER_LEVELS['mul.3']);
  });

  it('recovery is deterministic', () => {
    for (const id of LEVELS) {
      expect(genTower(ref(id, 'plain', 77, 'recovery'), def(id))).toEqual(genTower(ref(id, 'plain', 77, 'recovery'), def(id)));
    }
  });
});

describe('genTower: bad input', () => {
  it('throws for a non-mul level or an unknown mul level', () => {
    expect(() => genTower({ itemId: 'm-add.1', step: 'plain', seed: 1 }, { id: 'add.1', skill: 'add', order: 0, biome: 'quarry' })).toThrow();
    expect(() => genTower({ itemId: 'm-mul.9', step: 'plain', seed: 1 }, { id: 'mul.9', skill: 'mul', order: 8, biome: 'towers' })).toThrow();
  });

  it('throws for a fact step', () => {
    expect(() => genTower({ itemId: 'm-mul.1', step: 'fact-type', seed: 1 }, def('mul.1'))).toThrow();
  });
});
