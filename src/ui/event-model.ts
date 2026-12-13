/**
 * Pure, DOM-free state behind the three event games (ADR-0042): the crossword board, the secret
 * word rows and the word-wheel build line. The core decides what is correct (it is passed in as a
 * function), this file only tracks what the child has typed and what the screen shows.
 */
import { isFinalLetter, toFinalForm, toRegularForm } from '../core/hebrew';

export type EventOutcome = 'correct' | 'practice' | 'miss';
export interface EventResult { itemId: string; outcome: EventOutcome }

// ───────────────────────── crossword ─────────────────────────

export interface CwEntry {
  itemId: string;
  /** Clue number from the core (RTL reading order). Computed here when missing. */
  num?: number;
  dir: 'across' | 'down';
  row: number;
  /** Physical column, 0 = leftmost. An across word starts at its RIGHTMOST cell (this col) and runs to lower cols; down starts at the top. */
  col: number;
  length: number;
  answer: string;
  clue: string;
}

export interface Cell { row: number; col: number }

export function entryCells(e: Pick<CwEntry, 'dir' | 'row' | 'col' | 'length'>): Cell[] {
  return Array.from({ length: e.length }, (_, k) => (e.dir === 'across' ? { row: e.row, col: e.col - k } : { row: e.row + k, col: e.col }));
}

/** Standard crossword numbering in RTL reading order (rows top to bottom, each row right to left); an across and a down starting in one cell share a number. */
export function numberEntries(entries: readonly Pick<CwEntry, 'row' | 'col'>[]): number[] {
  const starts = [...new Set(entries.map((e) => `${e.row},${e.col}`))]
    .map((k) => k.split(',').map(Number) as [number, number])
    .sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const numberOf = new Map(starts.map(([r, c], i) => [`${r},${c}`, i + 1]));
  return entries.map((e) => numberOf.get(`${e.row},${e.col}`)!);
}

export type CellState = 'empty' | 'filled' | 'locked' | 'wrong' | 'revealed';
export type CheckVerdict = 'right' | 'wrong' | 'incomplete';

/** Wrong checks on one entry before the "לגלות את המילה" button shows. */
export const REVEAL_AFTER_WRONG = 2;

const key = (r: number, c: number): string => `${r},${c}`;

export class CrosswordModel {
  readonly width: number;
  readonly height: number;
  readonly numbers: number[];
  selected = 0;
  /** Index (within the selected entry) of the cell the next letter goes into. */
  cursor = 0;
  private readonly cells: Cell[][];
  private readonly letters = new Map<string, string>();
  private readonly locked = new Set<string>();
  private readonly revealedCells = new Set<string>();
  private readonly wrongCells = new Set<string>();
  private readonly wrongCount: number[];
  private readonly solved: boolean[];
  private readonly revealed: boolean[];

  constructor(readonly entries: readonly CwEntry[], private readonly check: (entry: CwEntry, typed: string) => boolean) {
    this.cells = entries.map(entryCells);
    this.width = Math.max(0, ...this.cells.flat().map((c) => c.col + 1));
    this.height = Math.max(0, ...this.cells.flat().map((c) => c.row + 1));
    const computed = numberEntries(entries);
    this.numbers = entries.map((e, i) => e.num ?? computed[i]!);
    this.wrongCount = entries.map(() => 0);
    this.solved = entries.map(() => false);
    this.revealed = entries.map(() => false);
    this.select(0);
  }

  isCell(row: number, col: number): boolean {
    return this.cells.some((cs) => cs.some((c) => c.row === row && c.col === col));
  }

  cellsOf(i: number): readonly Cell[] { return this.cells[i] ?? []; }

  letterAt(row: number, col: number): string { return this.letters.get(key(row, col)) ?? ''; }

  cellState(row: number, col: number): CellState {
    const k = key(row, col);
    if (this.revealedCells.has(k)) return 'revealed';
    if (this.locked.has(k)) return 'locked';
    if (this.wrongCells.has(k)) return 'wrong';
    return this.letters.has(k) ? 'filled' : 'empty';
  }

  /** Entries that contain this cell. */
  entriesAt(row: number, col: number): number[] {
    const out: number[] = [];
    this.cells.forEach((cs, i) => { if (cs.some((c) => c.row === row && c.col === col)) out.push(i); });
    return out;
  }

  typedOf(i: number): string { return this.cellsOf(i).map((c) => this.letterAt(c.row, c.col)).join(''); }

  private isLockedAt(i: number, k: number): boolean {
    const c = this.cells[i]![k]!;
    return this.locked.has(key(c.row, c.col));
  }

  /** Where typing starts: the first cell of a fresh entry (a locked crossing letter just lets the cursor pass), else the first empty open cell. */
  private firstOpen(i: number): number {
    const cs = this.cells[i] ?? [];
    const open = cs.map((c, k) => ({ k, kk: key(c.row, c.col) })).filter(({ kk }) => !this.locked.has(kk));
    if (open.every(({ kk }) => !this.letters.has(kk))) return 0;
    const empty = open.find(({ kk }) => !this.letters.has(kk));
    return empty ? empty.k : Math.max(0, cs.length - 1);
  }

  select(i: number): void {
    if (i < 0 || i >= this.entries.length) return;
    this.selected = i;
    this.cursor = this.firstOpen(i);
  }

  /** Tap on a board cell: moves the cursor; a second tap on the cursor cell of a crossing flips across/down. */
  selectCell(row: number, col: number): void {
    const hits = this.entriesAt(row, col);
    if (hits.length === 0) return;
    const at = this.cells[this.selected]!.findIndex((c) => c.row === row && c.col === col);
    if (at >= 0) {
      if (this.cursor === at && hits.length > 1) {
        const other = hits.find((h) => h !== this.selected)!;
        this.selected = other;
        this.cursor = this.cells[other]!.findIndex((c) => c.row === row && c.col === col);
      } else {
        this.cursor = at;
      }
      return;
    }
    this.selected = hits[0]!;
    this.cursor = this.cells[this.selected]!.findIndex((c) => c.row === row && c.col === col);
  }

  /**
   * Types into the cursor cell and moves on. A locked cell (a crossing already solved) that already
   * shows this letter just lets the cursor pass, so typing the whole word works; otherwise locked
   * cells are skipped and the letter goes into the next open cell.
   */
  type(ch: string): boolean {
    if (this.entries.length === 0) return false;
    const cs = this.cells[this.selected]!;
    const last = cs.length - 1;
    let k = this.cursor;
    if (this.isLockedAt(this.selected, k) && this.letterAt(cs[k]!.row, cs[k]!.col) === ch) {
      this.cursor = Math.min(k + 1, last);
      return true;
    }
    while (k < cs.length && this.isLockedAt(this.selected, k)) k += 1;
    if (k >= cs.length) return false;
    const c = cs[k]!;
    this.letters.set(key(c.row, c.col), ch);
    this.wrongCells.delete(key(c.row, c.col));
    this.cursor = Math.min(k + 1, last);
    return true;
  }

  backspace(): boolean {
    if (this.entries.length === 0) return false;
    const cs = this.cells[this.selected]!;
    const clearable = (k: number): boolean => !this.isLockedAt(this.selected, k) && this.letters.has(key(cs[k]!.row, cs[k]!.col));
    let k = this.cursor;
    if (!clearable(k)) {
      k -= 1;
      while (k >= 0 && !clearable(k)) k -= 1;
    }
    if (k < 0) return false;
    const c = cs[k]!;
    this.letters.delete(key(c.row, c.col));
    this.wrongCells.delete(key(c.row, c.col));
    this.cursor = k;
    return true;
  }

  isSolved(i: number): boolean { return this.solved[i] === true; }
  isRevealed(i: number): boolean { return this.revealed[i] === true; }
  isDone(i: number): boolean { return this.isSolved(i) || this.isRevealed(i); }
  wrongChecks(i: number): number { return this.wrongCount[i] ?? 0; }
  canReveal(i: number): boolean { return !this.isDone(i) && this.wrongChecks(i) >= REVEAL_AFTER_WRONG; }
  allDone(): boolean { return this.entries.length > 0 && this.entries.every((_, i) => this.isDone(i)); }

  /** ✔ on the selected entry. */
  checkSelected(): CheckVerdict {
    const i = this.selected;
    const entry = this.entries[i];
    if (!entry || this.isDone(i)) return 'incomplete';
    const cs = this.cells[i]!;
    if (cs.some((c) => !this.letters.has(key(c.row, c.col)))) return 'incomplete';
    const typed = this.typedOf(i);
    if (this.check(entry, typed)) {
      this.solved[i] = true;
      for (const c of cs) {
        this.locked.add(key(c.row, c.col));
        this.wrongCells.delete(key(c.row, c.col));
      }
      return 'right';
    }
    this.wrongCount[i] = this.wrongChecks(i) + 1;
    const want = Array.from(entry.answer);
    cs.forEach((c, k) => {
      const kk = key(c.row, c.col);
      if (!this.locked.has(kk) && this.letters.get(kk) !== want[k]) this.wrongCells.add(kk);
    });
    return 'wrong';
  }

  /** Writes the answer, locks the cells and counts the entry as a miss. */
  reveal(i: number): void {
    const entry = this.entries[i];
    if (!entry || this.isDone(i)) return;
    const want = Array.from(entry.answer);
    this.cells[i]!.forEach((c, k) => {
      const kk = key(c.row, c.col);
      this.letters.set(kk, want[k] ?? '');
      this.locked.add(kk);
      this.revealedCells.add(kk);
      this.wrongCells.delete(kk);
    });
    this.revealed[i] = true;
  }

  /** Next entry that still needs an answer, after the selected one (wraps); -1 when all done. */
  nextOpen(): number {
    const n = this.entries.length;
    for (let d = 1; d <= n; d += 1) {
      const i = (this.selected + d) % n;
      if (!this.isDone(i)) return i;
    }
    return -1;
  }

  results(): EventResult[] {
    return this.entries.map((e, i) => ({ itemId: e.itemId, outcome: this.isRevealed(i) ? 'miss' : 'correct' }));
  }
}

// ───────────────────────── secret word ─────────────────────────

export type Mark = 'hit' | 'near' | 'miss';
export type GuessVerdict = 'solved' | 'final-form-only' | 'wrong';
export const MAX_TRIES = 6;

export type SecretStep =
  | { kind: 'short' }
  | { kind: 'nudge-end' | 'nudge-middle' }
  | { kind: 'wrong' }
  | { kind: 'solved' }
  | { kind: 'lost' };

export class SecretModel {
  readonly length: number;
  readonly rows: { guess: string; marks: Mark[] }[] = [];
  status: 'playing' | 'solved' | 'lost' = 'playing';
  private cur: string[] = [];

  constructor(
    readonly answer: string,
    private readonly score: (answer: string, guess: string) => Mark[],
    private readonly verdict: (answer: string, guess: string) => GuessVerdict,
    readonly maxTries = MAX_TRIES,
  ) {
    this.length = Array.from(answer).length;
  }

  get triesLeft(): number { return this.maxTries - this.rows.length; }
  /** Guesses that counted (a nudge does not). */
  get guessesUsed(): number { return this.rows.length; }
  currentText(): string { return this.cur.join(''); }
  currentLetters(): readonly string[] { return this.cur; }

  type(ch: string): boolean {
    if (this.status !== 'playing' || this.cur.length >= this.length) return false;
    this.cur.push(ch);
    return true;
  }

  backspace(): boolean {
    if (this.status !== 'playing' || this.cur.length === 0) return false;
    this.cur.pop();
    return true;
  }

  submit(): SecretStep {
    if (this.status !== 'playing' || this.cur.length < this.length) return { kind: 'short' };
    const guess = this.cur.join('');
    const v = this.verdict(this.answer, guess);
    if (v === 'final-form-only') {
      const mid = Array.from(guess).slice(0, -1).some(isFinalLetter);
      return { kind: mid ? 'nudge-middle' : 'nudge-end' };
    }
    this.rows.push({ guess, marks: this.score(this.answer, guess) });
    this.cur = [];
    if (v === 'solved') {
      this.status = 'solved';
      return { kind: 'solved' };
    }
    if (this.rows.length >= this.maxTries) {
      this.status = 'lost';
      return { kind: 'lost' };
    }
    return { kind: 'wrong' };
  }

  /** Best known state per regular-form letter (hit beats near beats miss). */
  keyStates(): Map<string, Mark> {
    const rank: Record<Mark, number> = { miss: 0, near: 1, hit: 2 };
    const out = new Map<string, Mark>();
    for (const row of this.rows) {
      Array.from(row.guess).forEach((ch, i) => {
        const letter = toRegularForm(ch);
        const mark = row.marks[i] ?? 'miss';
        const prev = out.get(letter);
        if (!prev || rank[mark] > rank[prev]) out.set(letter, mark);
      });
    }
    return out;
  }

  /** Solved in 1-3 guesses = correct, 4-6 = practice, unsolved = miss. */
  outcome(): EventOutcome {
    if (this.status !== 'solved') return 'miss';
    return this.guessesUsed <= 3 ? 'correct' : 'practice';
  }
}

// ───────────────────────── word wheel (letter chest) ─────────────────────────

export interface ChestTarget {
  itemId: string;
  answer: string;
  accepted: readonly string[];
  clue: string;
  length: number;
  /** false = a word from the wider pool the child had not met yet: help on it counts as practice, not a miss. */
  known?: boolean;
}

/** What a built word means (core chestWordStatus): a new target, a target already done, or nothing. */
export type ChestMatch = { kind: 'found' | 'already'; index: number } | { kind: 'none' };

export type ChestStep =
  | { kind: 'short' }
  | { kind: 'not-target' }
  | { kind: 'already'; index: number }
  | { kind: 'found'; index: number };

export class ChestModel {
  private readonly line: number[] = [];
  private readonly found = new Set<number>();
  private readonly revealedSet = new Set<number>();

  /** `tiles` are regular-form letters; `match` classifies a built word, given the indexes already found or revealed. */
  constructor(
    readonly tiles: readonly string[],
    readonly targets: readonly ChestTarget[],
    private readonly match: (built: string, done: readonly number[]) => ChestMatch,
  ) {}

  usedIds(): readonly number[] { return this.line; }
  isUsed(id: number): boolean { return this.line.includes(id); }
  built(): string { return this.line.map((id) => this.tiles[id]).join(''); }
  /** The build line as the child sees it: the last letter in its final form. */
  displayBuilt(): string { return toFinalForm(this.built()); }

  pressTile(id: number): boolean {
    if (id < 0 || id >= this.tiles.length || this.line.includes(id)) return false;
    this.line.push(id);
    return true;
  }

  backspace(): boolean { return this.line.pop() !== undefined; }
  clear(): void { this.line.length = 0; }

  isFound(i: number): boolean { return this.found.has(i); }
  isRevealed(i: number): boolean { return this.revealedSet.has(i); }
  isDone(i: number): boolean { return this.found.has(i) || this.revealedSet.has(i); }
  allDone(): boolean { return this.targets.length > 0 && this.targets.every((_, i) => this.isDone(i)); }
  foundCount(): number { return this.targets.filter((_, i) => this.isDone(i)).length; }

  submit(): ChestStep {
    if (this.line.length < 2) return { kind: 'short' };
    const done = this.targets.map((_, i) => i).filter((i) => this.isDone(i));
    const m = this.match(this.built(), done);
    if (m.kind === 'none') return { kind: 'not-target' };
    this.clear();
    if (m.kind === 'already' || this.isDone(m.index)) return { kind: 'already', index: m.index };
    this.found.add(m.index);
    return { kind: 'found', index: m.index };
  }

  /** The help button: shows the first open target (counts as a miss). Returns its index or -1. */
  help(): number {
    const i = this.targets.findIndex((_, k) => !this.isDone(k));
    if (i >= 0) this.revealedSet.add(i);
    return i;
  }

  results(): EventResult[] {
    return this.targets.flatMap((t, i): EventResult[] =>
      this.found.has(i) ? [{ itemId: t.itemId, outcome: 'correct' }]
        : this.revealedSet.has(i) ? [{ itemId: t.itemId, outcome: t.known === false ? 'practice' : 'miss' }]
          : []);
  }
}
