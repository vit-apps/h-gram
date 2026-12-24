/**
 * Checker, entry and crafting tests for the phase-2 column forms (M-COL, math-phase2-pedagogy §2.1):
 * the 200,000 cap, the worksheet items (94,637 + 59,286; 130,097 − 48,539), missing digits
 * (withBlanks, at most one per column), every misconception tag, and leading zeros.
 */
import { describe, expect, it } from 'vitest';
import {
  capFor, checkColumn, columnEntries, columnSpecFor, COLUMN_CAP, COLUMN_CAP_P2, forgotCarryDigit, genColumn, withBlanks,
} from '../../../src/math/column';
import { levelDef, type ColumnParams } from '../../../src/math/ladders';
import type { CellRef, ColumnSpec, MathAnswer, MathCheck, MathLevelItemId, MathStep } from '../../../src/core/types';

const BASE = { itemId: 'm-add.7' as MathLevelItemId, step: 'plain' as const, seed: 0 };
const add = (a: number, b: number, cap?: number) => columnSpecFor('+', a, b, BASE, cap);
const sub = (a: number, b: number, cap?: number) => columnSpecFor('-', a, b, { ...BASE, itemId: 'm-sub.7' }, cap);
/** Digits as written left to right ("734") → the answer row, ones first. */
const row = (s: string): MathAnswer => ({ game: 'column', digits: [...s].reverse().map((c) => (c === '_' ? null : Number(c))) });
/** Blank digits, in the blanks' order (ones first). */
const fill = (...digits: (number | null)[]): MathAnswer => ({ game: 'column', digits });
const cell = (col: number): CellRef => ({ row: 'result', col });
const wrong = (c: MathCheck) => {
  if (c.verdict !== 'wrong') throw new Error(`expected wrong, got ${JSON.stringify(c)}`);
  return c;
};

describe('the 200,000 cap (add.7, sub.7 only)', () => {
  it('the default cap stays 100,000; 200,000 is the hard ceiling', () => {
    expect(COLUMN_CAP).toBe(100000);
    expect(COLUMN_CAP_P2).toBe(200000);
    expect(() => add(99999, 2)).toThrow();
    expect(() => sub(100001, 2)).toThrow(); // a minuend above 100,000 needs the phase-2 cap
    expect(() => add(99999, 2, 300000)).toThrow(); // no cap above 200,000
  });

  it('under the phase-2 cap: up to exactly 200,000, never above', () => {
    expect(add(100000, 100000, COLUMN_CAP_P2).answer).toBe(200000);
    expect(add(99999, 99999, COLUMN_CAP_P2).answer).toBe(199998);
    expect(() => add(199999, 2, COLUMN_CAP_P2)).toThrow();
    expect(() => sub(200001, 2, COLUMN_CAP_P2)).toThrow();
    expect(sub(199999, 99999, COLUMN_CAP_P2).answer).toBe(100000);
  });

  it('capFor lifts the cap only for levels whose own limits pass 100,000', () => {
    const p = (extra: Partial<ColumnParams & { topRange: [number, number] }>): ColumnParams =>
      ({ kind: 'column', op: '+', topDigits: 5, bottomDigits: [3, 5], regroup: [2, 5], carryOut: false, maxResult: 100000, ...extra });
    expect(capFor(p({}))).toBe(100000);
    expect(capFor(p({ maxResult: 199998 }))).toBe(200000);
    expect(capFor(p({ op: '-' }))).toBe(100000);
    expect(capFor(p({ op: '-', topDigits: 6, topRange: [100001, 199999] }))).toBe(200000);
    for (const id of ['add.1', 'add.6', 'sub.6', 'add.8', 'sub.8']) {
      const d = levelDef(id);
      if (d?.params) expect(capFor(d.params), id).toBe(100000);
    }
    for (const id of ['add.7', 'sub.7']) {
      const d = levelDef(id);
      if (d?.params) expect(capFor(d.params), id).toBe(200000);
    }
  });
});

describe('the worksheet items (December test)', () => {
  it('94,637 + 59,286 = 153,923: a carry into a sixth column', () => {
    const s = add(94637, 59286, COLUMN_CAP_P2);
    expect(s.answer).toBe(153923);
    expect(s.cols.length).toBe(6);
    expect(s.cols.map((c) => c.regroupIn)).toEqual([0, 1, 1, 0, 1, 1]);
    expect(s.regroupings).toBe(4);
    expect(checkColumn(s, row('153923'))).toEqual({ verdict: 'correct' });
    expect(checkColumn(s, row('0153923'))).toEqual({ verdict: 'correct' }); // a leading 0 is harmless
    expect(wrong(checkColumn(s, row('53923'))).cells).toEqual([cell(5)]); // the leading 1 is required
    expect(wrong(checkColumn(s, row('43813'))).misconception).toBe('forgot-carry'); // every carry left out;
  });

  it('130,097 − 48,539 = 81,558: a 6-digit minuend, the top column lends, zeros lend', () => {
    const s = sub(130097, 48539, COLUMN_CAP_P2);
    expect(s.answer).toBe(81558);
    expect(s.cols.length).toBe(6);
    expect(s.leadingOptional).toBe(1);
    expect(s.cols.map((c) => c.regroupIn)).toEqual([1, 0, 1, 1, 1, 0]);
    expect(s.cols[2]!.topAfter).toBe(10); // the 0 hundreds borrow
    expect(s.cols[3]!.topAfter).toBe(9); // the 0 thousands lend and borrow
    expect(s.cols[5]!.topAfter).toBe(0); // the top 1 lends: a 5-digit difference
    for (const a of ['81558', '081558', '_81558']) expect(checkColumn(s, row(a)), a).toEqual({ verdict: 'correct' });
    expect(wrong(checkColumn(s, row('181558'))).cells).toEqual([cell(5)]);
  });
});

describe('wrong-operation (checked first)', () => {
  it('a plain-sign row cut short at the first miss: 52 − 37 with the sum 89 begun (ones 9) is wrong-operation', () => {
    const s = { ...columnSpecFor('-', 52, 37), plainSign: true };
    expect(wrong(checkColumn(s, row('_9'))).misconception).toBe('wrong-operation');
    expect(wrong(checkColumn({ ...s, plainSign: undefined }, row('_9'))).misconception).not.toBe('wrong-operation');
    expect(wrong(checkColumn(s, row('_5'))).misconception).not.toBe('wrong-operation'); // only the answer's digit so far
    expect(wrong(checkColumn(s, row('_7'))).misconception).not.toBe('wrong-operation'); // neither operation's digit
  });

  it('a cut-short row whose digit is also a same-operation slip is not wrong-operation: 50 − 23 → _3 (0 − 3 read as 3 − 0)', () => {
    for (const [a, b, r] of [[50, 23, '_3'], [75, 28, '_3'], [4005, 1238, '___3']] as const) {
      const s = { ...columnSpecFor('-', a, b), plainSign: true };
      const plain = wrong(checkColumn({ ...s, plainSign: undefined }, row(r))).misconception;
      expect(wrong(checkColumn(s, row(r))).misconception, `${a} − ${b}`).not.toBe('wrong-operation');
      expect(wrong(checkColumn(s, row(r))).misconception, `${a} − ${b}`).toBe(plain);
    }
    // still wrong-operation when no slip gives that digit: 61 − 29 → _0 (the sum 90 begun; |1 − 9| = 8)
    const t = { ...columnSpecFor('-', 61, 29), plainSign: true };
    expect(wrong(checkColumn(t, row('_0'))).misconception).toBe('wrong-operation');
  });

  it('addition answered as a subtraction: 456 + 278 → 178, also with leading zeros', () => {
    const s = columnSpecFor('+', 456, 278);
    for (const a of ['178', '0178']) {
      const w = wrong(checkColumn(s, row(a)));
      expect(w.misconception, a).toBe('wrong-operation');
      expect(w.cells).toEqual([cell(0), cell(1), cell(2)]);
    }
  });

  it('addition with the smaller number on top: 23 + 45 → 22 (the bigger minus the smaller)', () => {
    expect(wrong(checkColumn(columnSpecFor('+', 23, 45), row('22'))).misconception).toBe('wrong-operation');
  });

  it('a + a with an empty row is not wrong-operation (a − a = 0)', () => {
    const s = columnSpecFor('+', 23, 23);
    expect(wrong(checkColumn(s, { game: 'column', digits: [] })).misconception).not.toBe('wrong-operation');
    expect(wrong(checkColumn(s, row('00'))).misconception).not.toBe('wrong-operation');
  });

  it('subtraction answered as an addition, even past the layout: 62 − 38 → 100', () => {
    const w = wrong(checkColumn(columnSpecFor('-', 62, 38), row('100')));
    expect(w.misconception).toBe('wrong-operation');
    expect(w.cells).toEqual([cell(0), cell(1), cell(2)]);
  });

  it('the worksheet subtraction added: 130,097 − 48,539 → 178,636', () => {
    expect(wrong(checkColumn(sub(130097, 48539, COLUMN_CAP_P2), row('178636'))).misconception).toBe('wrong-operation');
  });

  it('the order: the same operands give wrong-operation for 433 and misaligned for 686 (456 + 23)', () => {
    expect(wrong(checkColumn(columnSpecFor('+', 456, 23), row('433'))).misconception).toBe('wrong-operation');
    expect(wrong(checkColumn(columnSpecFor('+', 456, 23), row('686'))).misconception).toBe('misaligned');
  });

  it('a tie with a same-operation slip: the slip without a plain sign, the sign on a plain-sign item', () => {
    const a = columnSpecFor('+', 27, 5); // 27 − 5 = 22 is also 27 + 5 with the carry left out
    const s = columnSpecFor('-', 70, 1); // 70 + 1 = 71 is also |0 − 1| in the ones
    expect(wrong(checkColumn(a, row('22'))).misconception).toBe('forgot-carry');
    expect(wrong(checkColumn(s, row('71'))).misconception).toBe('smaller-from-larger');
    expect(wrong(checkColumn({ ...a, plainSign: true }, row('22'))).misconception).toBe('wrong-operation');
    expect(wrong(checkColumn({ ...s, plainSign: true }, row('71'))).misconception).toBe('wrong-operation');
  });

  it('garbage in the row is never wrong-operation', () => {
    expect(wrong(checkColumn(columnSpecFor('+', 456, 278), { game: 'column', digits: [8, 7, 1.5] })).misconception).toBe('other');
  });
});

describe('every tag at least once on the result row', () => {
  it.each([
    ['forgot-carry', '+', 456, 278, '624'],
    ['forgot-carry', '-', 53, 17, '46'], // the lender's 5 not reduced
    ['misaligned', '+', 456, 23, '686'],
    ['smaller-from-larger', '-', 62, 38, '36'],
    ['wrong-operation', '-', 403, 158, '561'],
    ['wrong-operation', '+', 403, 158, '245'],
    ['other', '+', 456, 278, '999'],
  ] as const)('%s: %s %d %d → %s', (tag, op, a, b, written) => {
    expect(wrong(checkColumn(columnSpecFor(op, a, b), row(written))).misconception).toBe(tag);
  });
});

describe('missing digits: withBlanks', () => {
  it('4□7 + □25 = 712 → 8 and 2 (the blank digits, ones first)', () => {
    const s = withBlanks(columnSpecFor('+', 487, 225), [{ row: 'bottom', col: 2 }, { row: 'top', col: 1 }]);
    expect(s.blanks).toEqual([{ row: 'top', col: 1, digit: 8 }, { row: 'bottom', col: 2, digit: 2 }]);
    expect(s.answer).toBe(712);
    expect(columnEntries(s)).toEqual([
      { cell: { row: 'top', col: 1 }, digit: 8, optional: false },
      { cell: { row: 'bottom', col: 2 }, digit: 2, optional: false },
    ]);
    expect(checkColumn(s, fill(8, 2))).toEqual({ verdict: 'correct' });
  });

  it('rejects two blanks in one column (4□7 + 2□5 has 10 fillings), missing digits and an empty list', () => {
    const s = columnSpecFor('+', 487, 25);
    expect(() => withBlanks(s, [{ row: 'top', col: 1 }, { row: 'bottom', col: 1 }])).toThrow(/two blanks/);
    expect(() => withBlanks(s, [{ row: 'bottom', col: 2 }])).toThrow(); // 25 has no hundreds
    expect(() => withBlanks(columnSpecFor('+', 865, 579), [{ row: 'top', col: 3 }])).toThrow(); // the carry-out column
    expect(() => withBlanks(s, [{ row: 'top', col: -1 }])).toThrow();
    expect(() => withBlanks(s, [])).toThrow();
  });

  it('the expected text is the whole equation, left to right', () => {
    expect(wrong(checkColumn(withBlanks(columnSpecFor('+', 487, 225), [{ row: 'top', col: 1 }]), fill(0))).expected)
      .toBe('487 + 225 = 712');
    expect(wrong(checkColumn(withBlanks(columnSpecFor('-', 642, 258), [{ row: 'top', col: 1 }]), fill(0))).expected)
      .toBe('642 − 258 = 384');
  });
});

describe('missing digits: the checker', () => {
  const addS = (): ColumnSpec => withBlanks(columnSpecFor('+', 487, 225), [{ row: 'top', col: 1 }, { row: 'bottom', col: 2 }]);
  // 6□2 − □58 = 384 → 4 and 2
  const subS = (): ColumnSpec => withBlanks(columnSpecFor('-', 642, 258), [{ row: 'top', col: 1 }, { row: 'bottom', col: 2 }]);

  it('forgot-carry on a blank (addition): the tens 9 instead of 8, the hundreds 3 instead of 2', () => {
    let w = wrong(checkColumn(addS(), fill(9, 2)));
    expect(w.misconception).toBe('forgot-carry');
    expect(w.cells).toEqual([{ row: 'top', col: 1 }]);
    w = wrong(checkColumn(addS(), fill(9, 3)));
    expect(w.misconception).toBe('forgot-carry');
    expect(w.cells).toEqual([{ row: 'top', col: 1 }, { row: 'bottom', col: 2 }]);
  });

  it('forgot-carry on a blank (subtraction): on top one less, below one more', () => {
    const s = subS();
    expect(s.blanks!.map((b) => b.digit)).toEqual([4, 2]);
    expect(checkColumn(s, fill(4, 2))).toEqual({ verdict: 'correct' });
    expect(forgotCarryDigit(s, s.blanks![0]!)).toBe(3);
    expect(forgotCarryDigit(s, s.blanks![1]!)).toBe(3);
    expect(wrong(checkColumn(s, fill(3, 2)))).toMatchObject({ misconception: 'forgot-carry', cells: [{ row: 'top', col: 1 }] });
    expect(wrong(checkColumn(s, fill(4, 3)))).toMatchObject({ misconception: 'forgot-carry', cells: [{ row: 'bottom', col: 2 }] });
  });

  it('no carry into the column: no forgot-carry value', () => {
    const s = withBlanks(columnSpecFor('+', 123, 456), [{ row: 'top', col: 0 }, { row: 'bottom', col: 1 }]);
    expect(s.blanks!.every((b) => forgotCarryDigit(s, b) === null)).toBe(true);
    expect(wrong(checkColumn(s, fill(4, 5))).misconception).toBe('other');
  });

  it('a mix of a forgotten carry and another slip is other; one right, one wrong flags only the wrong one', () => {
    expect(wrong(checkColumn(addS(), fill(9, 7))).misconception).toBe('other');
    expect(wrong(checkColumn(addS(), fill(8, 7))).cells).toEqual([{ row: 'bottom', col: 2 }]);
  });

  it('a leading blank: a 0 is wrong (the digit is fixed), and so is an empty or non-digit entry', () => {
    const s = withBlanks(columnSpecFor('+', 487, 225), [{ row: 'top', col: 2 }, { row: 'bottom', col: 0 }]);
    expect(s.blanks).toEqual([{ row: 'bottom', col: 0, digit: 5 }, { row: 'top', col: 2, digit: 4 }]);
    expect(checkColumn(s, fill(5, 4))).toEqual({ verdict: 'correct' });
    expect(wrong(checkColumn(s, fill(5, 0))).cells).toEqual([{ row: 'top', col: 2 }]);
    expect(wrong(checkColumn(s, fill(5, null))).cells).toEqual([{ row: 'top', col: 2 }]);
    expect(wrong(checkColumn(s, fill(5))).cells).toEqual([{ row: 'top', col: 2 }]);
    expect(wrong(checkColumn(s, fill(5, 4.5))).cells).toEqual([{ row: 'top', col: 2 }]);
    expect(wrong(checkColumn(s, fill(15, 4))).cells).toEqual([{ row: 'bottom', col: 0 }]);
  });

  it('extra entries after the blanks: empty ones are ignored, digits make it wrong', () => {
    expect(checkColumn(addS(), fill(8, 2, null))).toEqual({ verdict: 'correct' });
    expect(wrong(checkColumn(addS(), fill(8, 2, 7))).misconception).toBe('other');
  });

  it('the result row typed instead of the blanks, or another game, is wrong', () => {
    expect(checkColumn(addS(), row('712')).verdict).toBe('wrong');
    expect(checkColumn(addS(), { game: 'fact', value: 8 }).verdict).toBe('wrong');
  });

  it('every filling of a crafted spec: correct exactly for the hidden digits', () => {
    for (const s of [addS(), subS()]) {
      let right = 0;
      for (let x = 0; x < 10; x++) for (let y = 0; y < 10; y++) {
        if (checkColumn(s, fill(x, y)).verdict === 'correct') {
          right++;
          expect([x, y]).toEqual(s.blanks!.map((b) => b.digit));
        }
      }
      expect(right).toBe(1);
    }
  });
});

describe('the registered levels (once M-LADDER has them)', () => {
  const gen = (id: string, step: MathStep, seed: number) => genColumn({ itemId: `m-${id}` as MathLevelItemId, step, seed }, levelDef(id)!);

  it.each(['add.7', 'sub.7', 'add.8', 'sub.8'])('%s: solo has a plain sign; the result entries or blanks check out', (id) => {
    if (!levelDef(id)?.params) return;
    for (let seed = 0; seed < 200; seed++) {
      const s = gen(id, 'solo', seed);
      expect(s.plainSign).toBe(true);
      const digits = s.blanks ? s.blanks.map((b) => b.digit) : columnEntries(s).map((e) => e.digit);
      expect(checkColumn(s, { game: 'column', digits })).toEqual({ verdict: 'correct' });
      expect(gen(id, 'plain', seed).plainSign).toBeUndefined();
    }
  });

  it('add.8 / sub.8 always carry blanks; add.7 / sub.7 never', () => {
    for (let seed = 0; seed < 200; seed++) {
      for (const id of ['add.8', 'sub.8']) if (levelDef(id)?.params) expect(gen(id, 'plain', seed).blanks?.length).toBeGreaterThanOrEqual(2);
      for (const id of ['add.7', 'sub.7']) if (levelDef(id)?.params) expect(gen(id, 'plain', seed).blanks).toBeUndefined();
    }
  });
});
