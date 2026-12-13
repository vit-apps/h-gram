import type { Rng } from '../types';
import { FINALS, isFinalLetter, letters, normalizeWord, toRegularForm } from '../hebrew';

/**
 * "מפת אוצר": a Hebrew mini-crossword. Pure. See design/specs/game-rules-tuning.md ("Special events").
 * Grid rows go top to bottom, columns left to right; across (מאוזן) entries read right to left, so an
 * across entry starts at its rightmost cell and letter i sits at col - i. Down (מאונך) goes top to bottom.
 * A crossing never sits on a final-form letter, so every cell has one exact form and checking is exact.
 */

export const CROSSWORD = {
  maxSize: 7,
  minEntries: 3,
  maxEntries: 5,
  /** Stop searching once a grid has this many entries. */
  goodEntries: 4,
  attempts: 24,
  /** Word order is weakest-first with this much rank jitter per attempt. */
  orderJitter: 4,
} as const;

export type Dir = 'across' | 'down';

export interface CrosswordWord {
  itemId: string;
  answer: string;
  clue: string;
}

export interface CrosswordEntry {
  itemId: string;
  /** Clue number (RTL reading order: rows top to bottom, each row right to left). */
  num: number;
  dir: Dir;
  /** Start cell: the rightmost cell for across, the top cell for down. */
  row: number;
  col: number;
  length: number;
  answer: string;
  clue: string;
}

export interface Crossword {
  width: number;
  height: number;
  /** cells[row][col]: the letter, or null for an empty (blocked) cell. */
  cells: (string | null)[][];
  entries: CrosswordEntry[];
}

interface Cell { ch: string; across: boolean; down: boolean; end: boolean }
interface Placed { w: CrosswordWord; ls: string[]; dir: Dir; r: number; c: number }

const key = (r: number, c: number) => `${r},${c}`;
const pos = (dir: Dir, r: number, c: number, i: number): [number, number] => (dir === 'across' ? [r, c - i] : [r + i, c]);
/** A letter that has a final form (or is one) can't be a crossing at the end of a word. */
const hasFinal = (l: string) => isFinalLetter(l) || toRegularForm(l) in FINALS;

class Grid {
  cells = new Map<string, Cell>();
  placed: Placed[] = [];
  minR = 0; maxR = -1; minC = 0; maxC = -1;

  at(r: number, c: number): Cell | undefined { return this.cells.get(key(r, c)); }

  /** Number of crossings if the word fits here, else -1. */
  fit(ls: string[], dir: Dir, r: number, c: number): number {
    const len = ls.length;
    const [br, bc] = dir === 'across' ? [r, c + 1] : [r - 1, c];
    const [ar, ac] = pos(dir, r, c, len);
    if (this.at(br, bc) || this.at(ar, ac)) return -1;
    let crossings = 0;
    let minR = this.minR, maxR = this.maxR, minC = this.minC, maxC = this.maxC;
    if (this.placed.length === 0) { minR = r; maxR = r; minC = c; maxC = c; }
    for (let i = 0; i < len; i++) {
      const [rr, cc] = pos(dir, r, c, i);
      const ch = ls[i] as string;
      const cell = this.at(rr, cc);
      if (cell) {
        if (cell.ch !== ch || cell[dir] || cell.across === cell.down) return -1;
        if (isFinalLetter(ch) || ((i === len - 1 || cell.end) && hasFinal(ch))) return -1;
        crossings += 1;
      } else {
        const side: [number, number][] = dir === 'across' ? [[rr - 1, cc], [rr + 1, cc]] : [[rr, cc - 1], [rr, cc + 1]];
        if (side.some(([sr, sc]) => this.at(sr, sc))) return -1;
      }
      minR = Math.min(minR, rr); maxR = Math.max(maxR, rr);
      minC = Math.min(minC, cc); maxC = Math.max(maxC, cc);
    }
    if (maxR - minR + 1 > CROSSWORD.maxSize || maxC - minC + 1 > CROSSWORD.maxSize) return -1;
    if (this.placed.length > 0 && crossings === 0) return -1;
    return crossings;
  }

  /** Bounding-box area after a placement (smaller = more compact). */
  areaWith(len: number, dir: Dir, r: number, c: number): number {
    const [er, ec] = pos(dir, r, c, len - 1);
    const h = Math.max(this.maxR, er) - Math.min(this.minR, r) + 1;
    const w = Math.max(this.maxC, c) - Math.min(this.minC, ec) + 1;
    return h * w;
  }

  put(w: CrosswordWord, ls: string[], dir: Dir, r: number, c: number): void {
    if (this.placed.length === 0) { this.minR = r; this.maxR = r; this.minC = c; this.maxC = c; }
    ls.forEach((ch, i) => {
      const [rr, cc] = pos(dir, r, c, i);
      const k = key(rr, cc);
      const cell = this.cells.get(k) ?? { ch, across: false, down: false, end: false };
      cell[dir] = true;
      if (i === ls.length - 1) cell.end = true;
      this.cells.set(k, cell);
      this.minR = Math.min(this.minR, rr); this.maxR = Math.max(this.maxR, rr);
      this.minC = Math.min(this.minC, cc); this.maxC = Math.max(this.maxC, cc);
    });
    this.placed.push({ w, ls, dir, r, c });
  }

  /** Every legal crossing placement of the word, best first (more crossings, then more compact). */
  best(ls: string[], rng: Rng): { dir: Dir; r: number; c: number } | null {
    let best: { dir: Dir; r: number; c: number; score: number } | null = null;
    for (const [k, cell] of this.cells) {
      if (cell.across && cell.down) continue;
      const [r, c] = k.split(',').map(Number) as [number, number];
      const dir: Dir = cell.across ? 'down' : 'across';
      ls.forEach((ch, i) => {
        if (ch !== cell.ch) return;
        const [sr, sc] = dir === 'down' ? [r - i, c] : [r, c + i];
        const x = this.fit(ls, dir, sr, sc);
        if (x < 1) return;
        const score = x * 100 - this.areaWith(ls.length, dir, sr, sc) + rng.next();
        if (!best || score > best.score) best = { dir, r: sr, c: sc, score };
      });
    }
    return best;
  }
}

function finish(g: Grid): Crossword {
  const height = g.maxR - g.minR + 1;
  const width = g.maxC - g.minC + 1;
  const cells: (string | null)[][] = Array.from({ length: height }, () => new Array<string | null>(width).fill(null));
  for (const [k, cell] of g.cells) {
    const [r, c] = k.split(',').map(Number) as [number, number];
    (cells[r - g.minR] as (string | null)[])[c - g.minC] = cell.ch;
  }
  const starts = [...new Set(g.placed.map((p) => key(p.r - g.minR, p.c - g.minC)))]
    .map((k) => k.split(',').map(Number) as [number, number])
    .sort((a, b) => a[0] - b[0] || b[1] - a[1])
    .map(([r, c]) => key(r, c));
  const entries: CrosswordEntry[] = g.placed.map((p) => {
    const row = p.r - g.minR;
    const col = p.c - g.minC;
    return {
      itemId: p.w.itemId, num: starts.indexOf(key(row, col)) + 1, dir: p.dir, row, col,
      length: p.ls.length, answer: p.w.answer, clue: p.w.clue,
    };
  });
  entries.sort((a, b) => a.num - b.num || (a.dir === 'across' ? -1 : 1));
  return { width, height, cells, entries };
}

/**
 * words: weakest first (core/events.ts eventPool → crossword words, no variants).
 * Greedy placement over several jittered orders; returns the first grid with ≥ goodEntries entries,
 * else the largest with ≥ minEntries, else null.
 */
export function buildCrossword(words: readonly CrosswordWord[], rng: Rng): Crossword | null {
  const seen = new Set<string>();
  const usable = words.filter((w) => {
    const n = letters(w.answer).length;
    if (seen.has(w.answer) || n < 2 || n > CROSSWORD.maxSize) return false;
    seen.add(w.answer);
    return true;
  });
  if (usable.length < CROSSWORD.minEntries) return null;
  let best: Grid | null = null;
  for (let a = 0; a < CROSSWORD.attempts; a++) {
    const order = usable
      .map((w, i) => ({ w, k: i + rng.next() * CROSSWORD.orderJitter }))
      .sort((x, y) => x.k - y.k)
      .map((x) => x.w);
    const g = new Grid();
    for (const w of order) {
      if (g.placed.length >= CROSSWORD.maxEntries) break;
      const ls = letters(w.answer);
      if (g.placed.length === 0) { g.put(w, ls, 'across', 0, 0); continue; }
      const at = g.best(ls, rng);
      if (at) g.put(w, ls, at.dir, at.r, at.c);
    }
    if (g.placed.length >= CROSSWORD.goodEntries) return finish(g);
    if (g.placed.length >= CROSSWORD.minEntries && (!best || g.placed.length > best.placed.length)) best = g;
  }
  return best ? finish(best) : null;
}

/** [row, col] of each letter of the entry, in reading order (across: right to left). */
export function entryCells(e: Pick<CrosswordEntry, 'dir' | 'row' | 'col' | 'length'>): [number, number][] {
  return Array.from({ length: e.length }, (_, i) => pos(e.dir, e.row, e.col, i));
}

const typedText = (typed: string | readonly string[]) => normalizeWord(typeof typed === 'string' ? typed : typed.join(''));

/** Exact: the item's text only (crossword items have no variants). Final letters must be right. */
export function checkEntry(e: Pick<CrosswordEntry, 'answer'>, typed: string | readonly string[]): boolean {
  return typedText(typed) === e.answer;
}

/** Letter indices of the entry that are wrong or missing in what was typed. */
export function entryDiff(e: Pick<CrosswordEntry, 'answer'>, typed: string | readonly string[]): number[] {
  const want = letters(e.answer);
  const got = letters(typedText(typed));
  return want.map((l, i) => (got[i] === l ? -1 : i)).filter((i) => i >= 0);
}
