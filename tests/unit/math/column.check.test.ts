/**
 * Checker and entry-order tests for the column game (M1, math-ladders.md §2).
 * Crafted exercises (columnSpecFor) for the edge answers of the plan's Review Focus #3, and the
 * misconception detection on hand-made wrong answers; then properties over generated specs.
 */
import { describe, expect, it } from 'vitest';
import { checkColumn, columnEntries, columnSpecFor, genColumn } from '../../../src/math/column';
import { MATH_LEVELS } from '../../../src/math/ladders';
import type { CellRef, ColumnSpec, MathAnswer, MathCheck, MathLevelItemId } from '../../../src/core/types';

const add = (a: number, b: number) => columnSpecFor('+', a, b);
const sub = (a: number, b: number) => columnSpecFor('-', a, b);
/** Digits as written left to right ("734") → the answer row, ones first. */
const row = (s: string): MathAnswer => ({ game: 'column', digits: [...s].reverse().map((c) => (c === '_' ? null : Number(c))) });
const cell = (col: number): CellRef => ({ row: 'result', col });
const wrong = (c: MathCheck) => {
  if (c.verdict !== 'wrong') throw new Error(`expected wrong, got ${JSON.stringify(c)}`);
  return c;
};

describe('columnSpecFor (crafted exercises)', () => {
  it('builds the cells of 456 + 278 = 734', () => {
    const s = add(456, 278);
    expect(s.answer).toBe(734);
    expect(s.cols).toEqual([
      { top: 6, bottom: 8, regroupIn: 0, result: 4 },
      { top: 5, bottom: 7, regroupIn: 1, result: 3 },
      { top: 4, bottom: 2, regroupIn: 1, result: 7 },
    ]);
    expect(s.regroupings).toBe(2);
    expect(s.digitsWritten).toBe(3);
  });

  it('builds 403 − 158 = 245 with the borrow across the zero', () => {
    const s = sub(403, 158);
    expect(s.answer).toBe(245);
    expect(s.cols).toEqual([
      { top: 3, bottom: 8, regroupIn: 1, topAfter: 13, result: 5 },
      { top: 0, bottom: 5, regroupIn: 1, topAfter: 9, result: 4 },
      { top: 4, bottom: 1, regroupIn: 0, topAfter: 3, result: 2 },
    ]);
    expect(s.regroupings).toBe(2);
  });

  it('rejects a minuend smaller than the subtrahend, a shorter top number and non-integers', () => {
    expect(() => sub(37, 52)).toThrow();
    expect(() => add(5, 23)).toThrow();
    expect(() => add(1.5, 2)).toThrow();
    expect(() => add(99999, 2)).toThrow(); // above 100,000
  });
});

describe('edge answers (Review Focus #3)', () => {
  it('10000 − 9999 = 1: four optional leading columns, empty or 0', () => {
    const s = sub(10000, 9999);
    expect(s.answer).toBe(1);
    expect(s.leadingOptional).toBe(4);
    expect(s.digitsWritten).toBe(1);
    for (const a of ['____1', '00001', '0_0_1', '1', '01']) expect(checkColumn(s, row(a)), a).toEqual({ verdict: 'correct' });
    const w = wrong(checkColumn(s, row('00301')));
    expect(w.cells).toEqual([cell(2)]);
    expect(w.expected).toBe('1');
  });

  it('100000 − 99999 = 1 with a 6-digit minuend', () => {
    const s = sub(100000, 99999);
    expect(s.cols.length).toBe(6);
    expect(s.leadingOptional).toBe(5);
    expect(s.regroupings).toBe(5);
    expect(checkColumn(s, row('1'))).toEqual({ verdict: 'correct' });
    expect(checkColumn(s, row('000001'))).toEqual({ verdict: 'correct' });
  });

  it('10000 − 1 = 9999 has one optional column', () => {
    const s = sub(10000, 1);
    expect(s.leadingOptional).toBe(1);
    expect(checkColumn(s, row('9999'))).toEqual({ verdict: 'correct' });
    expect(checkColumn(s, row('09999'))).toEqual({ verdict: 'correct' });
    expect(wrong(checkColumn(s, row('999'))).cells).toEqual([cell(3)]);
  });

  it('a sum of exactly 100,000 needs its leading 1', () => {
    const s = add(62418, 37582);
    expect(s.answer).toBe(100000);
    expect(s.cols.length).toBe(6);
    expect(checkColumn(s, row('100000'))).toEqual({ verdict: 'correct' });
    expect(wrong(checkColumn(s, row('00000'))).cells).toEqual([cell(5)]);
  });

  it('a leading 0 before a full answer is harmless (0123 = 123)', () => {
    const s = add(100, 23);
    expect(checkColumn(s, row('123'))).toEqual({ verdict: 'correct' });
    expect(checkColumn(s, row('0123'))).toEqual({ verdict: 'correct' });
    expect(checkColumn(s, row('00123'))).toEqual({ verdict: 'correct' });
    expect(wrong(checkColumn(s, row('1123'))).cells).toEqual([cell(3)]);
  });
});

describe('wrong answers flag the right cells', () => {
  it('one wrong digit', () => {
    const w = wrong(checkColumn(add(456, 278), row('834')));
    expect(w.cells).toEqual([cell(2)]);
    expect(w.expected).toBe('734');
  });

  it('a missing required digit counts as wrong', () => {
    expect(wrong(checkColumn(add(456, 278), row('_34'))).cells).toEqual([cell(2)]);
    expect(wrong(checkColumn(add(456, 278), { game: 'column', digits: [] })).cells).toEqual([cell(0), cell(1), cell(2)]);
  });

  it('cells are listed ones first', () => {
    expect(wrong(checkColumn(add(456, 278), row('999'))).cells).toEqual([cell(0), cell(1), cell(2)]);
  });

  it('non-digits and another game are wrong, never correct', () => {
    const s = add(23, 45);
    expect(wrong(checkColumn(s, { game: 'column', digits: [18, -5] })).cells).toEqual([cell(0), cell(1)]);
    expect(wrong(checkColumn(s, { game: 'column', digits: [8.5, 6] })).cells).toEqual([cell(0)]);
    expect(checkColumn(s, { game: 'fact', value: 68 }).verdict).toBe('wrong');
  });
});

describe('misconceptions', () => {
  it('forgot-carry (addition): 456 + 278 → 624', () => {
    expect(wrong(checkColumn(add(456, 278), row('624'))).misconception).toBe('forgot-carry');
  });

  it('forgot-carry into a new column: 865 + 579 → 334 (and 0334)', () => {
    expect(wrong(checkColumn(add(865, 579), row('334'))).misconception).toBe('forgot-carry');
    expect(wrong(checkColumn(add(865, 579), row('0334'))).misconception).toBe('forgot-carry');
  });

  it('forgot only one of the carries is still forgot-carry: 456 + 278 → 634', () => {
    expect(wrong(checkColumn(add(456, 278), row('634'))).misconception).toBe('forgot-carry');
  });

  it('smaller-from-larger: 62 − 38 → 36; 402 − 158 → 356', () => {
    expect(wrong(checkColumn(sub(62, 38), row('36'))).misconception).toBe('smaller-from-larger');
    expect(wrong(checkColumn(sub(402, 158), row('356'))).misconception).toBe('smaller-from-larger');
  });

  it('smaller-from-larger even when one column happens to be right: 52 − 37 → 25 (7 − 2 = 5 = 12 − 7)', () => {
    expect(wrong(checkColumn(sub(52, 37), row('25'))).misconception).toBe('smaller-from-larger');
    expect(wrong(checkColumn(sub(83, 38), row('55'))).misconception).toBe('smaller-from-larger'); // 8 − 3 = 5 = 13 − 8
    expect(wrong(checkColumn(sub(731, 286), row('555'))).misconception).toBe('smaller-from-larger');
    expect(wrong(checkColumn(sub(1052, 37), row('1025'))).misconception).toBe('smaller-from-larger');
  });

  it('a row that only repeats the true digits is never smaller-from-larger', () => {
    expect(checkColumn(sub(52, 37), row('15'))).toEqual({ verdict: 'correct' });
    expect(wrong(checkColumn(sub(52, 37), row('16'))).misconception).toBe('other');
  });

  it('forgot-carry (subtraction: lent a ten but did not reduce): 62 − 38 → 34', () => {
    expect(wrong(checkColumn(sub(62, 38), row('34'))).misconception).toBe('forgot-carry');
  });

  it('misaligned (the shorter number aligned to the left): 345 + 23 → 575; 586 − 23 → 356', () => {
    expect(wrong(checkColumn(add(345, 23), row('575'))).misconception).toBe('misaligned');
    expect(wrong(checkColumn(sub(586, 23), row('356'))).misconception).toBe('misaligned');
  });

  it('anything else is other', () => {
    expect(wrong(checkColumn(add(456, 278), row('735'))).misconception).toBe('other');
    expect(wrong(checkColumn(sub(62, 38), row('25'))).misconception).toBe('other');
  });
});

describe('columnEntries', () => {
  it('is the result row, ones first, with the leading optional columns marked', () => {
    expect(columnEntries(sub(10000, 9999))).toEqual([
      { cell: cell(0), digit: 1, optional: false },
      { cell: cell(1), digit: 0, optional: true },
      { cell: cell(2), digit: 0, optional: true },
      { cell: cell(3), digit: 0, optional: true },
      { cell: cell(4), digit: 0, optional: true },
    ]);
    expect(columnEntries(add(865, 579)).map((e) => [e.digit, e.optional])).toEqual([[4, false], [4, false], [4, false], [1, false]]);
  });
});

describe('properties over generated exercises (every phase-1 add/sub level, 1,000 seeds)', () => {
  // Phase 1 only (order 0–5): add.7–8 / sub.7–8 (missing digits, above 100,000) are covered by column-p2.check.test.ts.
  const ADD1 = MATH_LEVELS.add.filter((l) => l.order <= 5), SUB1 = MATH_LEVELS.sub.filter((l) => l.order <= 5);
  const levels = [...ADD1, ...SUB1];
  const gen = (id: string, seed: number): ColumnSpec => {
    const d = levels.find((l) => l.id === id)!;
    return genColumn({ itemId: `m-${id}` as MathLevelItemId, step: 'plain', seed }, d);
  };
  /** The answer typed from the oracle's digit string (never from the spec's cells). */
  const typed = (s: ColumnSpec): (number | null)[] => [...String(s.operands[0] + (s.op === '+' ? s.operands[1] : -s.operands[1]))].reverse().map(Number);

  it.each(levels.map((l) => l.id))('%s: the true answer is correct; any single changed digit is wrong at that cell', (id) => {
    for (let seed = 0; seed < 1000; seed++) {
      const s = gen(id, seed);
      const digits = typed(s);
      expect(checkColumn(s, { game: 'column', digits })).toEqual({ verdict: 'correct' });
      const padded = [...digits, ...Array<number>(s.cols.length - digits.length).fill(0)];
      expect(checkColumn(s, { game: 'column', digits: padded })).toEqual({ verdict: 'correct' });
      const i = seed % digits.length;
      const changed = digits.slice();
      changed[i] = ((changed[i] as number) + 1 + (seed % 9)) % 10;
      const w = wrong(checkColumn(s, { game: 'column', digits: changed }));
      expect(w.cells).toEqual([cell(i)]);
      expect(w.expected).toBe(String(s.answer));
      const entries = columnEntries(s);
      expect(entries.filter((e) => !e.optional).map((e) => e.digit)).toEqual(digits);
    }
  });

  it('the no-carry row of every carrying addition is detected as forgot-carry (or misaligned when shorter)', () => {
    for (const l of ADD1) {
      for (let seed = 0; seed < 500; seed++) {
        const s = gen(l.id, seed);
        if (s.regroupings === 0) continue;
        const [a, b] = s.operands.map(String) as [string, string];
        const noCarry: number[] = [];
        for (let i = 0; i < a.length; i++) noCarry.push(((Number(a[a.length - 1 - i]) + Number(b[b.length - 1 - i] ?? 0)) % 10));
        const w = wrong(checkColumn(s, { game: 'column', digits: noCarry }));
        expect(['forgot-carry', 'misaligned']).toContain(w.misconception);
        if (a.length === b.length) expect(w.misconception).toBe('forgot-carry');
      }
    }
  });

  it('the |top − bottom| row of a same-length subtraction is smaller-from-larger when a borrowing digit differs', () => {
    let hits = 0;
    for (const l of SUB1) {
      for (let seed = 0; seed < 500; seed++) {
        const s = gen(l.id, seed);
        const [a, b] = s.operands.map(String) as [string, string];
        if (a.length !== b.length || s.regroupings === 0) continue;
        const bug: number[] = [];
        for (let i = 0; i < a.length; i++) bug.push(Math.abs(Number(a[a.length - 1 - i]) - Number(b[b.length - 1 - i])));
        if (Number([...bug].reverse().join('')) === s.answer) continue;
        hits++;
        expect(wrong(checkColumn(s, { game: 'column', digits: bug })).misconception).toBe('smaller-from-larger');
      }
    }
    expect(hits).toBeGreaterThan(500);
  });

  it('the |top − bottom| row of any borrowing subtraction (shorter bottom too) is smaller-from-larger or misaligned', () => {
    let hits = 0;
    for (const l of SUB1) {
      for (let seed = 0; seed < 500; seed++) {
        const s = gen(l.id, seed);
        const [a, b] = s.operands.map(String) as [string, string];
        const bug: number[] = [];
        for (let i = 0; i < a.length; i++) bug.push(Math.abs(Number(a[a.length - 1 - i]) - Number(b[b.length - 1 - i] ?? 0)));
        if (Number([...bug].reverse().join('')) === s.answer) continue;
        hits++;
        expect(['smaller-from-larger', 'misaligned']).toContain(wrong(checkColumn(s, { game: 'column', digits: bug })).misconception);
      }
    }
    expect(hits).toBeGreaterThan(1000);
  });
});
