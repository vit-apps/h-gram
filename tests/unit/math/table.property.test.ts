/**
 * The multiplication-table challenge (M-TABLE): property tests against an independent oracle.
 * The oracle is built here from plain loops (r × c, the 2–10 products, the row values), not from table.ts.
 */
import { describe, expect, it } from 'vitest';
import { checkTable, genTable, tablePartResults } from '../../../src/math/table';
import type { MathAnswer, MathStep, TableChallengeReq, TableSpec } from '../../../src/core/types';

const SEEDS = 300;
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];
const ONE_TO_TEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** Every product of the 2–10 table, as an independent oracle. */
const TABLE_PRODUCTS = new Set<number>();
for (let x = 2; x <= 10; x++) for (let y = 2; y <= 10; y++) TABLE_PRODUCTS.add(x * y);

/** The oracle's fact id: smaller factor first, the ×10 facts as 'f-10xN'. */
function oracleId(r: number, c: number): string {
  if (r === 10 || c === 10) return `f-10x${r === 10 ? c : r}`;
  return `f-${Math.min(r, c)}x${Math.max(r, c)}`;
}

/** A tiny independent LCG so the test's choices don't depend on src/core/rng.ts. */
function lcg(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function pickDistinct(rand: () => number, pool: number[], k: number): number[] {
  const p = pool.slice();
  const out: number[] = [];
  while (out.length < k && p.length > 0) out.push(p.splice(Math.floor(rand() * p.length), 1)[0]!);
  return out;
}

function rowReq(n: number, seed: number, step: MathStep): TableChallengeReq {
  const rand = lcg(seed * 31 + n);
  const cols = pickDistinct(rand, [2, 3, 4, 5, 6, 7, 8, 9, 10], 3).sort((a, b) => a - b);
  return { form: 'row', rows: [n], cols: ONE_TO_TEN.slice(), blanks: cols.map((c) => [n, c] as [number, number]), seed, step };
}

function windowReq(seed: number, step: MathStep): TableChallengeReq {
  const rand = lcg(seed * 7 + 3);
  const r0 = 2 + Math.floor(rand() * 8); // 2..9 → rows r0..r0+2 clipped to ≤ 10
  const c0 = 2 + Math.floor(rand() * 8);
  const rows = [r0, r0 + 1, r0 + 2].map((x) => Math.min(x, 10)).filter((x, i, a) => a.indexOf(x) === i);
  while (rows.length < 3) rows.unshift(rows[0]! - 1);
  const cols = [c0, c0 + 1, c0 + 2].map((x) => Math.min(x, 10)).filter((x, i, a) => a.indexOf(x) === i);
  while (cols.length < 3) cols.unshift(cols[0]! - 1);
  const cells: [number, number][] = [];
  for (const r of rows) for (const c of cols) cells.push([r, c]);
  const blanks = pickDistinct(rand, cells.map((_, i) => i), 4).map((i) => cells[i]!);
  return { form: 'window', rows, cols, blanks, seed, step };
}

function* allReqs(): Generator<TableChallengeReq> {
  for (let seed = 1; seed <= SEEDS; seed++) {
    for (const step of STEPS) {
      for (let n = 2; n <= 10; n++) yield rowReq(n, seed, step);
      yield windowReq(seed, step);
    }
  }
}

const answerOf = (spec: TableSpec, values: (number | null)[]): MathAnswer => ({ game: 'table', values });

describe('genTable: every cell of the 10 × 10 grid', () => {
  it('a single blank at (r, c) asks r × c for all r, c in 2..10, with the right item id', () => {
    for (let r = 2; r <= 10; r++) {
      for (let c = 2; c <= 10; c++) {
        for (const step of STEPS) {
          const row = genTable({ form: 'row', rows: [r], cols: ONE_TO_TEN.slice(), blanks: [[r, c]], seed: r * 100 + c, step });
          expect(row.answers).toEqual([r * c]);
          expect(row.itemId).toBe(oracleId(r, c));
          const win = genTable({
            form: 'window', rows: [r - 1, r, Math.min(r + 1, 10) === r ? r - 2 : r + 1].sort((a, b) => a - b),
            cols: [c - 1, c, Math.min(c + 1, 10) === c ? c - 2 : c + 1].sort((a, b) => a - b),
            blanks: [[r, c]], seed: r * 7 + c, step,
          });
          expect(win.answers).toEqual([r * c]);
          expect(win.itemId).toBe(oracleId(r, c));
        }
      }
    }
  });

  it('the guided options of every cell are 3 distinct positive integers including r × c', () => {
    for (let r = 2; r <= 10; r++) {
      for (let c = 2; c <= 10; c++) {
        for (let seed = 1; seed <= 60; seed++) {
          const s = genTable({ form: 'row', rows: [r], cols: ONE_TO_TEN.slice(), blanks: [[r, c]], seed, step: 'guided' });
          const o = s.options![0]!;
          expect(o).toHaveLength(3);
          expect(new Set(o).size).toBe(3);
          expect(o).toContain(r * c);
          for (const v of o) expect(Number.isInteger(v) && v > 0).toBe(true);
        }
      }
    }
  });
});

describe('genTable: properties over thousands of requests', () => {
  it('answers[i] = r × c of blanks[i]; blanks are real facts (r, c ≥ 2) inside the headers', () => {
    let count = 0;
    for (const req of allReqs()) {
      const s = genTable(req);
      count++;
      expect(s.game).toBe('table');
      expect(s.form).toBe(req.form);
      expect(s.rows).toEqual(req.rows);
      expect(s.cols).toEqual(req.cols);
      expect(s.blanks).toEqual(req.blanks);
      expect(s.answers).toHaveLength(s.blanks.length);
      s.blanks.forEach(([r, c], i) => {
        expect(r).toBeGreaterThanOrEqual(2);
        expect(c).toBeGreaterThanOrEqual(2);
        expect(r).toBeLessThanOrEqual(10);
        expect(c).toBeLessThanOrEqual(10);
        expect(s.rows).toContain(r);
        expect(s.cols).toContain(c);
        expect(s.answers[i]).toBe(r * c);
      });
      expect(s.itemId).toBe(oracleId(s.blanks[0]![0], s.blanks[0]![1]));
      expect(s.timerKey).toBe('table');
      expect(s.step).toBe(req.step);
      expect(s.seed).toBe(req.seed);
    }
    expect(count).toBeGreaterThan(5000);
  });

  it('guided: one option list per blank, 3 distinct positive integers with the answer; plain/solo: no options', () => {
    for (const req of allReqs()) {
      const s = genTable(req);
      if (req.step !== 'guided') { expect(s.options).toBeUndefined(); continue; }
      expect(s.options).toHaveLength(s.blanks.length);
      s.options!.forEach((o, i) => {
        expect(o).toHaveLength(3);
        expect(new Set(o).size).toBe(3);
        expect(o).toContain(s.answers[i]);
        for (const v of o) expect(Number.isInteger(v) && v > 0).toBe(true);
      });
    }
  });

  it('every distractor is a named misconception: ± a factor (row: ± n), a 2–10 table product, or the reversed digits', () => {
    for (const req of allReqs()) {
      if (req.step !== 'guided') continue;
      const s = genTable(req);
      s.options!.forEach((o, i) => {
        const [r, c] = s.blanks[i]!;
        const p = r * c;
        const slips = s.form === 'row' ? [p - r, p + r] : [p - r, p + r, p - c, p + c];
        const rev = p >= 10 && p <= 99 ? Number(String(p).split('').reverse().join('')) : -1;
        const ds = o.filter((v) => v !== p);
        expect(ds).toHaveLength(2);
        // the first kind is always present: exactly one option is a skip-count slip
        expect(ds.some((v) => slips.includes(v))).toBe(true);
        for (const v of ds) {
          const known = slips.includes(v) || TABLE_PRODUCTS.has(v) || v === rev;
          expect(known).toBe(true);
        }
        // a reversed-digit distractor is never in the row and never above 100
        if (rev > 0 && ds.includes(rev) && !slips.includes(rev) && !TABLE_PRODUCTS.has(rev)) {
          expect(rev).toBeLessThanOrEqual(100);
          for (let k = 1; k <= 10; k++) expect(rev).not.toBe(r * k);
        }
      });
    }
  });

  it('a reversed-digit distractor is never a value of the blank\'s row', () => {
    for (const req of allReqs()) {
      if (req.step !== 'guided') continue;
      const s = genTable(req);
      s.options!.forEach((o, i) => {
        const [r, c] = s.blanks[i]!;
        const p = r * c;
        if (p < 10 || p > 99) return;
        const rev = Number(String(p).split('').reverse().join(''));
        if (rev === p || !o.includes(rev)) return;
        const isSlip = rev === p - r || rev === p + r || (s.form === 'window' && (rev === p - c || rev === p + c));
        const isNeighbour = TABLE_PRODUCTS.has(rev);
        if (isSlip || isNeighbour) return; // chosen as another kind
        for (let k = 1; k <= 10; k++) expect(rev).not.toBe(r * k);
      });
    }
  });

  it('reversed digits do appear for some cells (e.g. 7 × 8 = 56 → 65)', () => {
    let seen = false;
    for (let seed = 1; seed <= 200 && !seen; seed++) {
      const s = genTable({ form: 'row', rows: [7], cols: ONE_TO_TEN.slice(), blanks: [[7, 8]], seed, step: 'guided' });
      if (s.options![0]!.includes(65)) seen = true;
    }
    expect(seen).toBe(true);
  });

  it('the answer lands in every position across seeds (no tell)', () => {
    const pos = new Set<number>();
    for (let seed = 1; seed <= 100; seed++) {
      const s = genTable({ form: 'row', rows: [6], cols: ONE_TO_TEN.slice(), blanks: [[6, 7]], seed, step: 'guided' });
      pos.add(s.options![0]!.indexOf(42));
    }
    expect(pos).toEqual(new Set([0, 1, 2]));
  });

  it('is deterministic: the same request gives the same spec', () => {
    for (const req of allReqs()) {
      if (req.seed > 40) break;
      expect(genTable(req)).toEqual(genTable(JSON.parse(JSON.stringify(req)) as TableChallengeReq));
    }
  });

  it('does not mutate the request', () => {
    const req = windowReq(5, 'guided');
    const copy = JSON.parse(JSON.stringify(req));
    const s = genTable(req);
    expect(req).toEqual(copy);
    s.blanks[0]![0] = 99;
    s.rows[0] = 99;
    expect(req).toEqual(copy);
  });
});

describe('genTable: invalid requests are refused', () => {
  const ok: TableChallengeReq = { form: 'row', rows: [7], cols: ONE_TO_TEN.slice(), blanks: [[7, 3]], seed: 1, step: 'guided' };
  const bad: [string, Partial<TableChallengeReq>][] = [
    ['no blanks', { blanks: [] }],
    ['a blank in row 1', { rows: [1], blanks: [[1, 3]] }],
    ['a blank in column 1', { blanks: [[7, 1]] }],
    ['a blank outside the row', { blanks: [[6, 3]] }],
    ['a repeated blank', { blanks: [[7, 3], [7, 3]] }],
    ['an 11 column', { cols: [...ONE_TO_TEN, 11], blanks: [[7, 11]] }],
    ['a row form with two rows', { rows: [6, 7] }],
    ['a row form without columns 1..10', { cols: [2, 3, 4] }],
    ['a non-integer factor', { blanks: [[7, 2.5]] }],
    ['a window with 2 rows', { form: 'window', rows: [6, 7], cols: [2, 3, 4] }],
    ['a window with a repeated column', { form: 'window', rows: [6, 7, 8], cols: [3, 3, 4], blanks: [[7, 3]] }],
  ];
  for (const [name, patch] of bad) {
    it(name, () => {
      expect(() => genTable({ ...ok, ...patch })).toThrow(RangeError);
    });
  }
  it('a window with row and column 1 headers is fine as long as the blanks are real facts', () => {
    const s = genTable({ form: 'window', rows: [1, 2, 3], cols: [1, 2, 3], blanks: [[2, 2], [3, 2], [2, 3], [3, 3]], seed: 4, step: 'plain' });
    expect(s.answers).toEqual([4, 6, 6, 9]);
  });
});

describe('checkTable', () => {
  it('all blanks right → correct; also a typed value with leading zeros (keys "056" → 56)', () => {
    for (const req of allReqs()) {
      const s = genTable(req);
      expect(checkTable(s, answerOf(s, s.answers.slice()))).toEqual({ verdict: 'correct' });
      expect(tablePartResults(s, answerOf(s, s.answers.slice()))).toEqual(s.answers.map(() => true));
    }
    const s = genTable({ form: 'row', rows: [7], cols: ONE_TO_TEN.slice(), blanks: [[7, 8]], seed: 1, step: 'plain' });
    expect(checkTable(s, answerOf(s, [Number.parseInt('056', 10)]))).toEqual({ verdict: 'correct' });
  });

  it('wrong blanks are reported as part cells, in blank order, with the expected values', () => {
    for (const req of allReqs()) {
      if (req.seed > 60) break;
      const s = genTable(req);
      const rand = lcg(req.seed + s.blanks.length);
      const wrongIdx = s.blanks.map((_, i) => i).filter(() => rand() < 0.5);
      if (wrongIdx.length === 0) wrongIdx.push(0);
      const values = s.answers.map((v, i) => (wrongIdx.includes(i) ? v + 1000 : v));
      const res = checkTable(s, answerOf(s, values));
      expect(res.verdict).toBe('wrong');
      if (res.verdict !== 'wrong') continue;
      expect(res.cells).toEqual(wrongIdx.map((i) => ({ row: 'part', col: i })));
      expect(res.expected).toBe(s.answers.join(', '));
      expect(res.misconception).toBe('other');
      expect(tablePartResults(s, answerOf(s, values))).toEqual(s.answers.map((_, i) => !wrongIdx.includes(i)));
    }
  });

  it('tags ± n as skip-count-slip and n + c as added, over the full grid', () => {
    for (let r = 2; r <= 10; r++) {
      for (let c = 2; c <= 10; c++) {
        const s = genTable({ form: 'row', rows: [r], cols: ONE_TO_TEN.slice(), blanks: [[r, c]], seed: 9, step: 'plain' });
        const p = r * c;
        for (const v of [p - r, p + r]) {
          const res = checkTable(s, answerOf(s, [v]));
          expect(res).toMatchObject({ verdict: 'wrong', misconception: 'skip-count-slip', cells: [{ row: 'part', col: 0 }] });
        }
        if (r + c !== p) {
          const res = checkTable(s, answerOf(s, [r + c]));
          const want = r + c === p - r || r + c === p + r ? 'skip-count-slip' : 'added';
          expect(res).toMatchObject({ verdict: 'wrong', misconception: want });
        }
      }
    }
  });

  it('window: ± either header is a skip-count slip (a step along the row or down the column)', () => {
    const s = genTable({ form: 'window', rows: [6, 7, 8], cols: [3, 4, 5], blanks: [[7, 4]], seed: 2, step: 'plain' });
    for (const v of [21, 35, 24, 32]) expect(checkTable(s, answerOf(s, [v]))).toMatchObject({ misconception: 'skip-count-slip' });
    expect(checkTable(s, answerOf(s, [11]))).toMatchObject({ misconception: 'added' });
    expect(checkTable(s, answerOf(s, [29]))).toMatchObject({ misconception: 'other' });
  });

  it('the tag is the first diagnosable wrong blank; empty blanks are wrong without a tag of their own', () => {
    const s = genTable({ form: 'row', rows: [7], cols: ONE_TO_TEN.slice(), blanks: [[7, 3], [7, 6], [7, 9]], seed: 3, step: 'plain' });
    expect(checkTable(s, answerOf(s, [21, 50, 70]))).toMatchObject({
      verdict: 'wrong', misconception: 'skip-count-slip', cells: [{ row: 'part', col: 1 }, { row: 'part', col: 2 }],
    });
    expect(checkTable(s, answerOf(s, [null, 13, 63]))).toMatchObject({ verdict: 'wrong', misconception: 'added' });
    const empty = checkTable(s, answerOf(s, [null, 42, 63]));
    expect(empty).toMatchObject({ verdict: 'wrong', cells: [{ row: 'part', col: 0 }] });
    expect(empty.verdict === 'wrong' && empty.misconception).toBeFalsy();
  });

  it('a foreign answer, a short or long value list, or a non-integer is wrong', () => {
    const s = genTable({ form: 'row', rows: [4], cols: ONE_TO_TEN.slice(), blanks: [[4, 3], [4, 7]], seed: 1, step: 'solo' });
    expect(checkTable(s, { game: 'fact', value: 12 }).verdict).toBe('wrong');
    expect(checkTable(s, answerOf(s, [12])).verdict).toBe('wrong');
    expect(checkTable(s, answerOf(s, [12, 28, 5])).verdict).toBe('wrong');
    expect(checkTable(s, answerOf(s, [12, 28.0000001])).verdict).toBe('wrong');
    expect(checkTable(s, answerOf(s, [12, Number.NaN])).verdict).toBe('wrong');
    expect(tablePartResults(s, answerOf(s, [12]))).toEqual([true, false]);
  });
});
