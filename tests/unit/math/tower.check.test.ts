/**
 * checkTower: crafted answers, leading zeros, the grey placeholder and the classic misconceptions (M2).
 */
import { describe, expect, it } from 'vitest';
import { checkTower, genTower, towerAnswer, towerSpecFor } from '../../../src/math/tower';
import type { MathAnswer, TowerSpec } from '../../../src/core/types';

type Grid = (number | null)[];
/** Digits as written LTR in the notebook → the answer row, ones first. */
const row = (ltr: string, shift = 0): Grid => [...Array.from({ length: shift }, () => null), ...[...ltr].reverse().map(Number)];
const ans = (floors: Grid[], roof: Grid | null = null): MathAnswer => ({ game: 'tower', floors, roof });

describe('towerSpecFor: a fixed exercise (used by the crafted checks)', () => {
  it('23 × 45: floors 115 and 92 (shift 1), roof 1035', () => {
    const s = towerSpecFor(23, 45);
    expect(s.floors.map((f) => [f.value, f.shift])).toEqual([[115, 0], [92, 1]]);
    expect(s.answer).toBe(1035);
    expect(s.roof!.map((c) => c.result)).toEqual([5, 3, 0, 1]);
    expect(s.digitsWritten).toBe(3 + 2 + 4);
  });

  it('27 × 3: one floor 81 with a carry of 2 into the tens', () => {
    const s = towerSpecFor(27, 3);
    expect(s.roof).toBeNull();
    expect(s.floors[0]!.cols).toEqual([
      { top: 7, bottom: 3, regroupIn: 0, result: 1 },
      { top: 2, bottom: 3, regroupIn: 2, result: 8 },
    ]);
    expect(s.regroupings).toBe(1);
  });

  it('99 × 9 = 891: the last carry is written as its own digit', () => {
    const s = towerSpecFor(99, 9);
    expect(s.floors[0]!.cols.map((c) => c.result)).toEqual([1, 9, 8]);
    expect(s.floors[0]!.cols[2]).toEqual({ top: 0, bottom: null, regroupIn: 8, result: 8 });
  });

  it('rejects inputs outside the tower shape', () => {
    expect(() => towerSpecFor(5, 3)).toThrow();
    expect(() => towerSpecFor(23, 1)).toThrow();
    expect(() => towerSpecFor(23, 100)).toThrow();
    expect(() => towerSpecFor(9999, 99)).toThrow(); // > 100,000
    expect(() => towerSpecFor(23, 40)).toThrow(); // b ends in 0: an all-zero floor
  });
});

describe('checkTower: correct answers', () => {
  it('23 × 45 written right', () => {
    const s = towerSpecFor(23, 45);
    expect(checkTower(s, ans([row('115'), row('92', 1)], row('1035')))).toEqual({ verdict: 'correct' });
  });

  it('the grey placeholder may be null or 0', () => {
    const s = towerSpecFor(23, 45);
    expect(checkTower(s, ans([row('115'), [null, 2, 9]], row('1035')))).toEqual({ verdict: 'correct' });
    expect(checkTower(s, ans([row('115'), [0, 2, 9]], row('1035')))).toEqual({ verdict: 'correct' });
  });

  it('leading zeros (extra high cells that are 0 or empty) are accepted', () => {
    const s = towerSpecFor(23, 45);
    expect(checkTower(s, ans([[5, 1, 1, 0], [null, 2, 9, 0, null]], [5, 3, 0, 1, 0, null]))).toEqual({ verdict: 'correct' });
    const one = towerSpecFor(27, 3);
    expect(checkTower(one, ans([[1, 8, 0, 0]]))).toEqual({ verdict: 'correct' });
  });

  it('a 1-digit multiplier: roof null, empty or all empty is fine', () => {
    const s = towerSpecFor(305, 4);
    expect(checkTower(s, ans([row('1220')], null))).toEqual({ verdict: 'correct' });
    expect(checkTower(s, ans([row('1220')], []))).toEqual({ verdict: 'correct' });
    expect(checkTower(s, ans([row('1220')], [null, null]))).toEqual({ verdict: 'correct' });
  });

  it('a 5-digit result: 999 × 99 = 98901', () => {
    const s = towerSpecFor(999, 99);
    expect(checkTower(s, ans([row('8991'), row('8991', 1)], row('98901')))).toEqual({ verdict: 'correct' });
  });

  it('exactly 100,000 is allowed: 625 × 160 is not a tower (b ends in 0) but 4000 × ... only via 1-digit: 3125 × 32 = 100000', () => {
    const s = towerSpecFor(3125, 32);
    expect(s.answer).toBe(100_000);
    expect(checkTower(s, ans([row('6250'), row('9375', 1)], row('100000')))).toEqual({ verdict: 'correct' });
  });
});

describe('checkTower: wrong answers and misconceptions', () => {
  it('forgot the carry in a floor: 27 × 3 written as 61', () => {
    const s = towerSpecFor(27, 3);
    expect(checkTower(s, ans([row('61')]))).toEqual({
      verdict: 'wrong', expected: '81', cells: [{ row: 'floor', floor: 0, col: 1 }], misconception: 'forgot-carry',
    });
  });

  it('forgot the carry when the leftmost product spills into a new column: 67 × 8 = 536 written as 486', () => {
    const s = towerSpecFor(67, 8);
    expect(checkTower(s, ans([row('486')]))).toEqual({
      verdict: 'wrong', expected: '536',
      cells: [{ row: 'floor', floor: 0, col: 1 }, { row: 'floor', floor: 0, col: 2 }],
      misconception: 'forgot-carry',
    });
    expect(checkTower(towerSpecFor(47, 6), ans([row('242')]))).toMatchObject({ misconception: 'forgot-carry' });
    expect(checkTower(towerSpecFor(305, 4), ans([row('1200')]))).toMatchObject({ misconception: 'forgot-carry' });
    expect(checkTower(towerSpecFor(78, 9), ans([row('632')]))).toMatchObject({ misconception: 'forgot-carry' }); // 702
    expect(checkTower(towerSpecFor(67, 8), ans([row('487')]))).toMatchObject({ misconception: 'other' });
  });

  it('forgot the carry in the second floor when it spills: 23 × 87 (floor 1 = 23 × 8 = 184 written as 164)', () => {
    const s = towerSpecFor(23, 87);
    const a = towerAnswer(s, true);
    a.floors[1] = row('164', 1);
    expect(checkTower(s, a)).toMatchObject({ verdict: 'wrong', misconception: 'forgot-carry' });
  });

  it('forgot the carry over a zero: 305 × 4 written as 200 (no thousands digit)', () => {
    const s = towerSpecFor(305, 4);
    const c = checkTower(s, ans([row('200')]));
    expect(c).toEqual({
      verdict: 'wrong', expected: '1220',
      cells: [{ row: 'floor', floor: 0, col: 1 }, { row: 'floor', floor: 0, col: 3 }],
      misconception: 'forgot-carry',
    });
  });

  it('forgot the carry in the roof: 23 × 45 with roof 035', () => {
    const s = towerSpecFor(23, 45);
    const c = checkTower(s, ans([row('115'), row('92', 1)], [5, 3, 0, null]));
    expect(c).toEqual({
      verdict: 'wrong', expected: '1035', cells: [{ row: 'roof', col: 3 }], misconception: 'forgot-carry',
    });
  });

  it('forgot the placeholder: roof = 115 + 92 = 207', () => {
    const s = towerSpecFor(23, 45);
    const c = checkTower(s, ans([row('115'), row('92', 1)], row('207')));
    expect(c.verdict).toBe('wrong');
    if (c.verdict === 'wrong') {
      expect(c.misconception).toBe('forgot-placeholder');
      expect(c.expected).toBe('1035');
    }
  });

  it('misaligned second floor: 92 written from the ones column', () => {
    const s = towerSpecFor(23, 45);
    const c = checkTower(s, ans([row('115'), [2, 9, null]], row('1035')));
    expect(c.verdict).toBe('wrong');
    if (c.verdict === 'wrong') expect(c.misconception).toBe('misaligned');
  });

  it('a random wrong digit → other, with that cell', () => {
    const s = towerSpecFor(23, 45);
    const c = checkTower(s, ans([row('125'), row('92', 1)], row('1035')));
    expect(c).toEqual({ verdict: 'wrong', expected: '1035', cells: [{ row: 'floor', floor: 0, col: 1 }], misconception: 'other' });
  });

  it('the first wrong part decides the misconception (floor before roof)', () => {
    const s = towerSpecFor(27, 34);
    // floor 0 = 27 × 4 = 108 written without the carry → 88? (7×4=28 → 8; 2×4=8 → 8): '88'
    const c = checkTower(s, ans([row('88'), row('81', 1)], row('918')));
    expect(c.verdict).toBe('wrong');
    if (c.verdict === 'wrong') expect(c.misconception).toBe('forgot-carry');
  });

  it('an empty required cell is wrong and flagged', () => {
    const s = towerSpecFor(23, 45);
    const c = checkTower(s, ans([[5, null, 1], row('92', 1)], row('1035')));
    expect(c.verdict).toBe('wrong');
    if (c.verdict === 'wrong') expect(c.cells).toEqual([{ row: 'floor', floor: 0, col: 1 }]);
  });

  it('a missing floor or a missing roof is wrong', () => {
    const s = towerSpecFor(23, 45);
    expect(checkTower(s, ans([row('115')], row('1035'))).verdict).toBe('wrong');
    expect(checkTower(s, ans([row('115'), row('92', 1)], null)).verdict).toBe('wrong');
  });

  it('a non-zero high digit beyond the expected cells is wrong', () => {
    const s = towerSpecFor(27, 3);
    const c = checkTower(s, ans([[1, 8, 3]]));
    expect(c.verdict).toBe('wrong');
    if (c.verdict === 'wrong') expect(c.cells).toEqual([{ row: 'floor', floor: 0, col: 2 }]);
  });

  it('a non-zero digit in the grey placeholder is wrong', () => {
    const s = towerSpecFor(23, 45);
    const c = checkTower(s, ans([row('115'), [7, 2, 9]], row('1035')));
    expect(c.verdict).toBe('wrong');
    if (c.verdict === 'wrong') expect(c.cells).toEqual([{ row: 'floor', floor: 1, col: 0 }]);
  });

  it('out-of-range "digits" (10, −1, 2.5, NaN) are wrong', () => {
    const s = towerSpecFor(27, 3);
    for (const bad of [10, -1, 2.5, Number.NaN]) {
      expect(checkTower(s, ans([[1, bad]])).verdict).toBe('wrong');
    }
  });

  it('an answer for another game is wrong', () => {
    const s = towerSpecFor(27, 3);
    expect(checkTower(s, { game: 'column', digits: [1, 8] })).toEqual({ verdict: 'wrong', expected: '81' });
  });
});

describe('checkTower: misconception detection over generated exercises', () => {
  /** All-carries-dropped version of a floor or the roof, in the answer layout. */
  function withoutCarries(s: TowerSpec, which: 'floor0' | 'roof'): MathAnswer {
    const a = towerAnswer(s, true);
    if (which === 'floor0') {
      a.floors[0] = s.floors[0]!.cols.map((c) => (c.bottom === null ? null : (c.top * c.bottom) % 10));
    } else {
      a.roof = s.roof!.map((c) => (c.bottom === null && c.top === 0 ? null : (c.top + (c.bottom ?? 0)) % 10));
    }
    return a;
  }

  const mk = (id: 'mul.1' | 'mul.2' | 'mul.3' | 'mul.4', seed: number) =>
    genTower({ itemId: `m-${id}`, step: 'plain', seed }, { id, skill: 'mul', order: 0, biome: 'towers' });

  it('dropping every carry in floor 0 is detected as forgot-carry whenever there was a carry', () => {
    for (const id of ['mul.1', 'mul.2', 'mul.3', 'mul.4'] as const) {
      for (let seed = 0; seed < 500; seed++) {
        const s = mk(id, seed);
        const c = checkTower(s, withoutCarries(s, 'floor0'));
        if (s.floors[0]!.cols.some((x) => x.regroupIn > 0)) {
          expect(c.verdict, `${s.a}×${s.b}`).toBe('wrong');
          if (c.verdict === 'wrong') expect(c.misconception).toBe('forgot-carry');
        } else {
          expect(c).toEqual({ verdict: 'correct' });
        }
      }
    }
  });

  it('writing every floor-0 product without its carry-in (the leftmost in full) is forgot-carry', () => {
    let spills = 0;
    for (const id of ['mul.1', 'mul.2', 'mul.3', 'mul.4'] as const) {
      for (let seed = 0; seed < 500; seed++) {
        const s = mk(id, seed);
        // oracle: digits of a, each product mod 10, the leftmost product in full
        const ad = [...String(s.a)].reverse().map(Number);
        const m = s.b % 10;
        let v = 0;
        ad.forEach((d, j) => { v += (j === ad.length - 1 ? d * m : (d * m) % 10) * 10 ** j; });
        if (v === s.a * m) continue;
        if (ad[ad.length - 1]! * m >= 10) spills++;
        const a = towerAnswer(s, true);
        a.floors[0] = [...String(v)].reverse().map(Number);
        const c = checkTower(s, a);
        expect(c.verdict, `${s.a}×${s.b}`).toBe('wrong');
        if (c.verdict === 'wrong') expect(c.misconception, `${s.a}×${s.b} → ${v}`).toBe('forgot-carry');
      }
    }
    expect(spills).toBeGreaterThan(200);
  });

  it('dropping every roof carry is detected as forgot-carry whenever the roof had a carry', () => {
    for (const id of ['mul.3', 'mul.4'] as const) {
      for (let seed = 0; seed < 500; seed++) {
        const s = mk(id, seed);
        const c = checkTower(s, withoutCarries(s, 'roof'));
        if (s.roof!.some((x) => x.regroupIn > 0)) {
          expect(c.verdict).toBe('wrong');
          if (c.verdict === 'wrong') expect(c.misconception).toBe('forgot-carry');
        } else {
          expect(c).toEqual({ verdict: 'correct' });
        }
      }
    }
  });

  it('adding the floors without the shift is detected as forgot-placeholder', () => {
    for (const id of ['mul.3', 'mul.4'] as const) {
      for (let seed = 0; seed < 500; seed++) {
        const s = mk(id, seed);
        const a = towerAnswer(s, true);
        const unshifted = s.floors[0]!.value + s.floors[1]!.value;
        a.roof = [...String(unshifted)].reverse().map(Number);
        const c = checkTower(s, a);
        expect(c.verdict).toBe('wrong');
        if (c.verdict === 'wrong') expect(c.misconception).toBe('forgot-placeholder');
      }
    }
  });

  it('writing the second floor from the ones column is detected as misaligned', () => {
    for (const id of ['mul.3', 'mul.4'] as const) {
      for (let seed = 0; seed < 500; seed++) {
        const s = mk(id, seed);
        const a = towerAnswer(s, true);
        a.floors[1] = [...String(s.floors[1]!.value)].reverse().map(Number);
        const c = checkTower(s, a);
        expect(c.verdict).toBe('wrong');
        if (c.verdict === 'wrong') expect(c.misconception).toBe('misaligned');
      }
    }
  });

  it('towerAnswer(spec) is blank: every required cell is empty and the answer is wrong', () => {
    for (let seed = 0; seed < 100; seed++) {
      const s = mk('mul.4', seed);
      const blank = towerAnswer(s);
      expect(blank.floors.map((f) => f.length)).toEqual(s.floors.map((f) => f.cols.length));
      expect(blank.roof!.length).toBe(s.roof!.length);
      expect([...blank.floors.flat(), ...blank.roof!].every((x) => x === null)).toBe(true);
      expect(checkTower(s, blank).verdict).toBe('wrong');
    }
  });
});
