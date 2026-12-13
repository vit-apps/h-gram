import { describe, expect, it } from 'vitest';
import {
  buildCrossword, checkEntry, CROSSWORD, entryCells, entryDiff, type Crossword, type CrosswordWord,
} from '../../../src/core/puzzles/crossword';
import { FINALS, isFinalLetter, letters, toRegularForm } from '../../../src/core/hebrew';
import { createRng } from '../../../src/core/rng';
import { WORDS } from '../../../src/content/bank-words';

const real = (biomes: string[]): CrosswordWord[] =>
  WORDS.filter((w) => biomes.includes(w.biome) && /^[א-ת]{3,6}$/.test(w.text) && w.hint && !w.variants?.length)
    .map((w) => ({ itemId: w.id, answer: w.text, clue: w.hint as string }));

const hasFinal = (l: string) => isFinalLetter(l) || toRegularForm(l) in FINALS;

/** Every structural rule of the grid. Throws with a reason. */
function validate(cw: Crossword): void {
  expect(cw.width).toBeLessThanOrEqual(CROSSWORD.maxSize);
  expect(cw.height).toBeLessThanOrEqual(CROSSWORD.maxSize);
  expect(cw.entries.length).toBeGreaterThanOrEqual(CROSSWORD.minEntries);
  expect(cw.entries.length).toBeLessThanOrEqual(CROSSWORD.maxEntries);
  expect(new Set(cw.entries.map((e) => e.answer)).size).toBe(cw.entries.length);
  const owner = new Map<string, number[]>();
  cw.entries.forEach((e, k) => {
    const ls = letters(e.answer);
    expect(e.length).toBe(ls.length);
    entryCells(e).forEach(([r, c], i) => {
      expect(r).toBeGreaterThanOrEqual(0);
      expect(c).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThan(cw.height);
      expect(c).toBeLessThan(cw.width);
      // letters agree at crossings: the grid holds exactly this word's letter
      expect(cw.cells[r]?.[c]).toBe(ls[i]);
      const key = `${r},${c}`;
      owner.set(key, [...(owner.get(key) ?? []), k]);
    });
    // across entries are anchored on the right: the cell after the end (to the left) and before the start (to the right) are empty
    const before = e.dir === 'across' ? [e.row, e.col + 1] : [e.row - 1, e.col];
    const after = e.dir === 'across' ? [e.row, e.col - e.length] : [e.row + e.length, e.col];
    expect(cw.cells[before[0] as number]?.[before[1] as number] ?? null).toBeNull();
    expect(cw.cells[after[0] as number]?.[after[1] as number] ?? null).toBeNull();
  });
  // every non-empty cell belongs to some entry; crossings are never on a final-form letter at the end of a word
  for (let r = 0; r < cw.height; r++) {
    for (let c = 0; c < cw.width; c++) {
      const ch = cw.cells[r]?.[c];
      if (ch == null) { expect(owner.has(`${r},${c}`)).toBe(false); continue; }
      const own = owner.get(`${r},${c}`) ?? [];
      expect(own.length).toBeGreaterThanOrEqual(1);
      expect(own.length).toBeLessThanOrEqual(2);
      if (own.length === 2) {
        expect(isFinalLetter(ch)).toBe(false);
        for (const k of own) {
          const e = cw.entries[k]!;
          const idx = entryCells(e).findIndex(([rr, cc]) => rr === r && cc === c);
          if (idx === e.length - 1) expect(hasFinal(ch)).toBe(false);
        }
        const dirs = own.map((k) => cw.entries[k]!.dir);
        expect(new Set(dirs).size).toBe(2);
      }
    }
  }
  // no touching parallels: two orthogonally adjacent filled cells must be consecutive cells of one entry
  for (let r = 0; r < cw.height; r++) {
    for (let c = 0; c < cw.width; c++) {
      if (cw.cells[r]?.[c] == null) continue;
      for (const [dr, dc] of [[0, 1], [1, 0]] as const) {
        if (cw.cells[r + dr]?.[c + dc] == null) continue;
        const dir = dr === 0 ? 'across' : 'down';
        const a = owner.get(`${r},${c}`) ?? [];
        const b = owner.get(`${r + dr},${c + dc}`) ?? [];
        expect(a.some((k) => b.includes(k) && cw.entries[k]!.dir === dir)).toBe(true);
      }
    }
  }
  // connected: every entry crosses another, and the crossing graph is one component
  const adj = cw.entries.map(() => new Set<number>());
  for (const own of owner.values()) if (own.length === 2) { adj[own[0]!]!.add(own[1]!); adj[own[1]!]!.add(own[0]!); }
  adj.forEach((s) => expect(s.size).toBeGreaterThan(0));
  const seen = new Set([0]);
  const stack = [0];
  while (stack.length) for (const n of adj[stack.pop()!]!) if (!seen.has(n)) { seen.add(n); stack.push(n); }
  expect(seen.size).toBe(cw.entries.length);
}

describe('crossword', () => {
  for (const biomes of [['meadow'], ['meadow', 'forest'], ['meadow', 'forest', 'desert']]) {
    it(`200 seeds on ${biomes.join('+')}: null or a valid grid, mostly valid`, () => {
      const pool = real(biomes);
      let ok = 0;
      for (let s = 1; s <= 200; s++) {
        const rng = createRng(s);
        const cw = buildCrossword(rng.shuffle(pool).slice(0, 12), rng);
        if (!cw) continue;
        ok += 1;
        validate(cw);
      }
      expect(ok).toBeGreaterThanOrEqual(180);
    });
  }

  it('entries are numbered in RTL reading order and carry clue, answer and item id', () => {
    const pool = real(['meadow']);
    const cw = buildCrossword(pool.slice(0, 12), createRng(4));
    expect(cw).not.toBeNull();
    if (!cw) return;
    const starts = [...new Set(cw.entries.map((e) => `${e.row},${e.col}`))]
      .map((k) => k.split(',').map(Number) as [number, number])
      .sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    for (const e of cw.entries) {
      expect(e.num).toBe(starts.findIndex(([r, c]) => r === e.row && c === e.col) + 1);
      const src = pool.find((w) => w.itemId === e.itemId);
      expect(src?.answer).toBe(e.answer);
      expect(src?.clue).toBe(e.clue);
    }
  });

  it('checkEntry is exact; entryDiff marks the wrong letters', () => {
    const e = { itemId: 'x', num: 1, dir: 'across' as const, row: 0, col: 3, length: 4, answer: 'שלום', clue: 'רמז' };
    expect(checkEntry(e, 'שלום')).toBe(true);
    expect(checkEntry(e, 'שלומ')).toBe(false);
    expect(checkEntry(e, 'סלום')).toBe(false);
    expect(entryDiff(e, ['ס', 'ל', 'ו', 'מ'])).toEqual([0, 3]);
    expect(entryCells(e)).toEqual([[0, 3], [0, 2], [0, 1], [0, 0]]);
  });

  it('too few words → null', () => {
    expect(buildCrossword(real(['meadow']).slice(0, 2), createRng(1))).toBeNull();
  });

  it('is deterministic per seed', () => {
    const pool = real(['meadow']).slice(0, 15);
    expect(buildCrossword(pool, createRng(5))).toEqual(buildCrossword(pool, createRng(5)));
  });
});
