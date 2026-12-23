/**
 * Phase-2 tower checks (math-phase2-pedagogy §2.3): crafted mul.5 answers (zero-times, forgot-carry in the zero
 * column) and the mul.6 estimate helper (worked examples and edges).
 */
import { describe, expect, it } from 'vitest';
import { checkTower, towerEstimate, towerEstimateRight, towerSpecFor } from '../../../src/math/tower';
import type { MathAnswer, MathCheck, TowerSpec } from '../../../src/core/types';

type Wrong = Extract<MathCheck, { verdict: 'wrong' }>;
/** The wrong-verdict fields (undefined on a correct or nudge verdict). */
const w = (r: MathCheck): Partial<Wrong> => r as Partial<Wrong>;

type Grid = (number | null)[];
/** Digits as written LTR in the notebook → the answer row, ones first. */
const row = (ltr: string, shift = 0): Grid => [...Array.from({ length: shift }, () => null), ...[...ltr].reverse().map(Number)];
const ans = (floors: Grid[], roof: Grid | null = null, estimate?: number | null): MathAnswer =>
  (estimate === undefined ? { game: 'tower', floors, roof } : { game: 'tower', floors, roof, estimate });

describe('mul.5 worked example: 509 × 62 = 31,558', () => {
  const s = towerSpecFor(509, 62);

  it('floors 1018 and 3054 (shift 1); the zero column writes only the carry', () => {
    expect(s.answer).toBe(31_558);
    expect(s.floors.map((f) => [f.value, f.shift])).toEqual([[1018, 0], [3054, 1]]);
    // 9 × 2 = 18 → carry 1 into the zero column → write 1
    expect(s.floors[0]!.cols[1]).toEqual({ top: 0, bottom: 2, regroupIn: 1, result: 1 });
    // 9 × 6 = 54 → carry 5 into the zero column → write 5
    expect(s.floors[1]!.cols[2]).toEqual({ top: 0, bottom: 6, regroupIn: 5, result: 5 });
  });

  it('right answer is correct', () => {
    expect(checkTower(s, ans([row('1018'), row('3054', 1)], row('31558'))).verdict).toBe('correct');
  });

  it('0 × 6 written as 6 (509 × 6 → 3,114) is zero-times', () => {
    const r = checkTower(s, ans([row('1018'), row('3114', 1)], row('32158')));
    expect(r).toMatchObject({ verdict: 'wrong', expected: '31558', misconception: 'zero-times' });
    expect(w(r).cells).toEqual(expect.arrayContaining([{ row: 'floor', floor: 1, col: 2 }, { row: 'floor', floor: 1, col: 3 }]));
  });

  it('0 × 2 written as 2 (509 × 2 → 1,038) is zero-times', () => {
    const r = checkTower(s, ans([row('1038'), row('3054', 1)], row('31578')));
    expect(r).toMatchObject({ verdict: 'wrong', misconception: 'zero-times' });
  });

  it('zero-times in both floors (as if 519 × 62) is zero-times', () => {
    const r = checkTower(s, ans([row('1038'), row('3114', 1)], row('32178')));
    expect(r).toMatchObject({ verdict: 'wrong', misconception: 'zero-times' });
  });

  it('a zero-times floor with the roof left blank is still zero-times', () => {
    expect(w(checkTower(s, ans([row('1018'), row('3114', 1)], []))).misconception).toBe('zero-times');
  });

  it('dropping the 5 carried into the zero column (3,004) is forgot-carry', () => {
    const r = checkTower(s, ans([row('1018'), row('3004', 1)], row('31058')));
    expect(r).toMatchObject({ verdict: 'wrong', misconception: 'forgot-carry' });
    expect(w(r).cells).toContainEqual({ row: 'floor', floor: 1, col: 2 });
  });

  it('leading zeros are fine', () => {
    expect(checkTower(s, ans([[...row('1018'), 0, 0], row('3054', 1)], [...row('31558'), 0])).verdict).toBe('correct');
  });

  it('an unrelated wrong floor is other', () => {
    expect(w(checkTower(s, ans([row('1018'), row('3777', 1)], row('38788')))).misconception).toBe('other');
  });
});

describe('zero-times without a carry into the zero column: 501 × 3 → 1,533', () => {
  it('is tagged zero-times', () => {
    const s = towerSpecFor(501, 3);
    expect(s.answer).toBe(1503);
    expect(w(checkTower(s, ans([row('1533')]))).misconception).toBe('zero-times');
  });
});

describe('zero-times never fires for a factor with no zero', () => {
  it('676 × 83 with a floor off by 10 × digit is not zero-times', () => {
    const s = towerSpecFor(676, 83);
    // 676 × 3 = 2028; 2028 + 30 = 2058 (what zero-times would give if 676 had a 0)
    expect(w(checkTower(s, ans([row('2058'), row('5408', 1)], row('56138')))).misconception).not.toBe('zero-times');
  });
});

describe('towerEstimate: each factor to its highest place, half up', () => {
  it('676 × 83 → 700 × 80 = 56,000; tiles 56,000 / 5,600 / 48,000', () => {
    const e = towerEstimate(676, 83);
    expect(e.value).toBe(56_000);
    expect(e.factors).toEqual([700, 80]);
    expect([...e.options].sort((x, y) => x - y)).toEqual([5_600, 48_000, 56_000]);
  });

  it('612 × 41: truncation (600 × 40) equals the estimate, so the third tile is a zero added (240,000)', () => {
    const e = towerEstimate(612, 41);
    expect(e.value).toBe(24_000);
    expect([...e.options].sort((x, y) => x - y)).toEqual([2_400, 24_000, 240_000]);
  });

  it('edges: 950 → 1,000, 949 → 900, 95 → 100, 15 → 20, 14 → 10', () => {
    expect(towerEstimate(950, 14).factors).toEqual([1000, 10]);
    expect(towerEstimate(949, 95).factors).toEqual([900, 100]);
    expect(towerEstimate(150, 15).factors).toEqual([200, 20]);
    expect(towerEstimate(999, 99).value).toBe(100_000);
  });

  it('options keep a fixed order without an rng: value, a zero dropped, the third tile', () => {
    expect(towerEstimate(676, 83).options).toEqual([56_000, 5_600, 48_000]);
  });

  it('rejects factors below 10', () => {
    expect(() => towerEstimate(676, 8)).toThrow();
    expect(() => towerEstimate(7, 83)).toThrow();
  });
});

describe('the estimate never decides the tower verdict', () => {
  const s: TowerSpec = { ...towerSpecFor(676, 83), estimate: towerEstimate(676, 83) };
  const right = ans([row('2028'), row('5408', 1)], row('56108'));

  it('a wrong tile with a right tower is correct', () => {
    expect(checkTower(s, { ...right, estimate: 5_600 } as MathAnswer).verdict).toBe('correct');
    expect(checkTower(s, { ...right, estimate: null } as MathAnswer).verdict).toBe('correct');
  });

  it('the right tile with a wrong tower is wrong', () => {
    expect(checkTower(s, ans([row('2028'), row('5408', 1)], row('56000'), 56_000)).verdict).toBe('wrong');
  });

  it('towerEstimateRight tells the UI whether the tile was the estimate', () => {
    expect(towerEstimateRight(s, 56_000)).toBe(true);
    expect(towerEstimateRight(s, 5_600)).toBe(false);
    expect(towerEstimateRight(s, null)).toBe(false);
    expect(towerEstimateRight(towerSpecFor(676, 83), 56_000)).toBe(false);
  });
});
