import { describe, expect, it } from 'vitest';
import {
  ChestModel, CrosswordModel, SecretModel, entryCells, numberEntries,
} from '../../../src/ui/event-model';
import type { ChestMatch, CwEntry, Mark } from '../../../src/ui/event-model';

// ───────── crossword ─────────
//   Grid (physical columns, 0 = leftmost; an across word starts at its rightmost cell, like the core builds it)
//   across שלום at row 0 from col 3 down to col 0 ; down שמש at col 3, rows 0..2 (shares the ש) ; down לבב at col 2
const ACROSS: CwEntry = { itemId: 'w-shalom', dir: 'across', row: 0, col: 3, length: 4, answer: 'שלום', clue: 'ברכה לחבר' };
const DOWN: CwEntry = { itemId: 'w-shemesh', dir: 'down', row: 0, col: 3, length: 3, answer: 'שמש', clue: 'מאירה ביום' };
const DOWN2: CwEntry = { itemId: 'w-lev', dir: 'down', row: 0, col: 2, length: 3, answer: 'לבב', clue: 'פועם בחזה' };
const check = (e: CwEntry, typed: string) => e.answer === typed;

function typeWord(m: CrosswordModel, s: string): void {
  for (const ch of Array.from(s)) m.type(ch);
}

describe('crossword model', () => {
  it('lays across entries from the rightmost cell leftwards and down entries from the top', () => {
    expect(entryCells(ACROSS)).toEqual([{ row: 0, col: 3 }, { row: 0, col: 2 }, { row: 0, col: 1 }, { row: 0, col: 0 }]);
    expect(entryCells(DOWN)).toEqual([{ row: 0, col: 3 }, { row: 1, col: 3 }, { row: 2, col: 3 }]);
  });

  it('numbers entries in RTL reading order; an across and a down starting in one cell share a number', () => {
    expect(numberEntries([ACROSS, DOWN])).toEqual([1, 1]);
    expect(numberEntries([ACROSS, DOWN, DOWN2])).toEqual([1, 1, 2]); // (0,3) is read before (0,2)
    const lower: CwEntry = { ...ACROSS, row: 2, col: 1, itemId: 'x' };
    expect(numberEntries([lower, DOWN])).toEqual([2, 1]);
  });

  it('uses the core clue numbers when the entries carry them', () => {
    const m = new CrosswordModel([{ ...ACROSS, num: 7 }, { ...DOWN, num: 7 }], check);
    expect(m.numbers).toEqual([7, 7]);
  });

  it('types into the selected entry and fills the crossing cell for both entries', () => {
    const m = new CrosswordModel([ACROSS, DOWN], check);
    m.select(0);
    typeWord(m, 'שלו');
    expect(m.letterAt(0, 3)).toBe('ש');
    expect(m.typedOf(0)).toBe('שלו');
    m.select(1);
    expect(m.typedOf(1)).toBe('ש');
    m.type('מ');
    expect(m.letterAt(1, 3)).toBe('מ');
  });

  it('backspace clears the last typed letter, then the one before', () => {
    const m = new CrosswordModel([ACROSS, DOWN], check);
    m.select(0);
    typeWord(m, 'של');
    expect(m.backspace()).toBe(true);
    expect(m.typedOf(0)).toBe('ש');
    expect(m.backspace()).toBe(true);
    expect(m.typedOf(0)).toBe('');
    expect(m.backspace()).toBe(false);
  });

  it('a correct check locks the cells green and counts as correct', () => {
    const m = new CrosswordModel([ACROSS, DOWN], check);
    m.select(0);
    typeWord(m, 'שלום');
    expect(m.checkSelected()).toBe('right');
    expect(m.isSolved(0)).toBe(true);
    expect(m.cellState(0, 0)).toBe('locked');
    // the crossing letter is now locked for the other entry and typing skips it
    m.select(1);
    expect(m.cursor).toBe(0);
    typeWord(m, 'מש');
    expect(m.checkSelected()).toBe('right');
    expect(m.allDone()).toBe(true);
    expect(m.results()).toEqual([
      { itemId: 'w-shalom', outcome: 'correct' },
      { itemId: 'w-shemesh', outcome: 'correct' },
    ]);
  });

  it('typing the whole crossing word works: a locked letter that matches lets the cursor pass', () => {
    const m = new CrosswordModel([ACROSS, DOWN], check);
    m.select(0);
    typeWord(m, 'שלום');
    m.checkSelected();
    m.select(1);
    typeWord(m, 'שמש'); // the first ש is already there and locked
    expect(m.typedOf(1)).toBe('שמש');
    expect(m.checkSelected()).toBe('right');
  });

  it('an incomplete entry is not checked and does not count as a wrong check', () => {
    const m = new CrosswordModel([ACROSS, DOWN], check);
    m.select(0);
    typeWord(m, 'של');
    expect(m.checkSelected()).toBe('incomplete');
    expect(m.wrongChecks(0)).toBe(0);
  });

  it('a wrong check keeps the letters, marks only the wrong ones, and offers a reveal after 2 wrong checks', () => {
    const m = new CrosswordModel([ACROSS, DOWN], check);
    m.select(0);
    typeWord(m, 'שלוף');
    expect(m.checkSelected()).toBe('wrong');
    expect(m.typedOf(0)).toBe('שלוף');
    expect(m.cellState(0, 0)).toBe('wrong'); // the 4th letter sits in the leftmost cell
    expect(m.cellState(0, 1)).toBe('filled');
    expect(m.canReveal(0)).toBe(false);
    expect(m.checkSelected()).toBe('wrong');
    expect(m.canReveal(0)).toBe(true);
    // editing the wrong cell clears its red mark
    m.backspace();
    expect(m.cellState(0, 0)).toBe('empty');
  });

  it('reveal fills the answer, locks it and counts as a miss; the event can still finish', () => {
    const m = new CrosswordModel([ACROSS, DOWN], check);
    m.select(0);
    typeWord(m, 'xxxx'.replace(/x/g, 'א'));
    m.checkSelected();
    m.checkSelected();
    m.reveal(0);
    expect(m.typedOf(0)).toBe('שלום');
    expect(m.isRevealed(0)).toBe(true);
    m.select(1);
    typeWord(m, 'מש');
    m.checkSelected();
    expect(m.allDone()).toBe(true);
    expect(m.results()).toEqual([
      { itemId: 'w-shalom', outcome: 'miss' },
      { itemId: 'w-shemesh', outcome: 'correct' },
    ]);
  });

  it('tapping a crossing cell toggles between the across and the down entry', () => {
    const m = new CrosswordModel([ACROSS, DOWN], check);
    m.selectCell(0, 1);
    expect(m.selected).toBe(0);
    expect(m.cursor).toBe(2);
    m.selectCell(0, 3);
    expect(m.selected).toBe(0); // already selected: first tap keeps it
    m.selectCell(0, 3);
    expect(m.selected).toBe(1); // second tap on the crossing flips direction
    m.selectCell(2, 3);
    expect(m.selected).toBe(1);
    expect(m.cursor).toBe(2);
  });

  it('reports the board size from the entries', () => {
    const m = new CrosswordModel([ACROSS, DOWN, DOWN2], check);
    expect(m.width).toBe(4);
    expect(m.height).toBe(3);
    expect(m.isCell(1, 2)).toBe(true);
    expect(m.isCell(1, 1)).toBe(false);
  });
});

// ───────── secret word ─────────

/** A tiny scorer for the model tests (the real one lives in core/puzzles/secret-word). */
function score(answer: string, guess: string): Mark[] {
  const a = Array.from(answer);
  const g = Array.from(guess);
  const out: Mark[] = g.map(() => 'miss');
  const left = [...a];
  g.forEach((c, i) => { if (a[i] === c) { out[i] = 'hit'; left[i] = ''; } });
  g.forEach((c, i) => {
    if (out[i] === 'hit') return;
    const k = left.indexOf(c);
    if (k >= 0) { out[i] = 'near'; left[k] = ''; }
  });
  return out;
}
const verdict = (answer: string, guess: string) => {
  if (answer === guess) return 'solved' as const;
  const reg = (s: string) => s.replace(/ם/g, 'מ').replace(/ן/g, 'נ');
  return reg(answer) === reg(guess) ? ('final-form-only' as const) : ('wrong' as const);
};

function guess(m: SecretModel, word: string) {
  for (const ch of Array.from(word)) m.type(ch);
  return m.submit();
}

describe('secret word model', () => {
  it('rejects a guess that is too short without using a try', () => {
    const m = new SecretModel('שלום', score, verdict);
    for (const ch of 'של') m.type(ch);
    expect(m.submit().kind).toBe('short');
    expect(m.rows).toHaveLength(0);
    expect(m.triesLeft).toBe(6);
  });

  it('scores a wrong guess, uses a try and colours keys by the best state', () => {
    const m = new SecretModel('שלום', score, verdict);
    const r = guess(m, 'לשכב');
    expect(r.kind).toBe('wrong');
    expect(m.rows[0]!.marks).toEqual(['near', 'near', 'miss', 'miss']);
    expect(m.triesLeft).toBe(5);
    expect(m.keyStates().get('ש')).toBe('near');
    expect(m.keyStates().get('כ')).toBe('miss');
    guess(m, 'שלמה');
    expect(m.keyStates().get('ש')).toBe('hit');
  });

  it('a final-form-only guess nudges and uses no try (end vs middle)', () => {
    const m = new SecretModel('שלום', score, verdict);
    expect(guess(m, 'שלומ').kind).toBe('nudge-end');
    expect(m.rows).toHaveLength(0);
    expect(m.triesLeft).toBe(6);
    expect(m.currentText()).toBe('שלומ'); // the letters stay so the child can fix the last one
  });

  it('solved in 1-3 guesses is correct, 4-6 is practice, unsolved is a miss', () => {
    const quick = new SecretModel('שלום', score, verdict);
    expect(guess(quick, 'שלום').kind).toBe('solved');
    expect(quick.status).toBe('solved');
    expect(quick.outcome()).toBe('correct');

    const slow = new SecretModel('שלום', score, verdict);
    for (let i = 0; i < 3; i += 1) guess(slow, 'אאאא');
    expect(guess(slow, 'שלום').kind).toBe('solved');
    expect(slow.guessesUsed).toBe(4);
    expect(slow.outcome()).toBe('practice');

    const lost = new SecretModel('שלום', score, verdict);
    for (let i = 0; i < 5; i += 1) expect(guess(lost, 'אאאא').kind).toBe('wrong');
    expect(guess(lost, 'אאאא').kind).toBe('lost');
    expect(lost.status).toBe('lost');
    expect(lost.outcome()).toBe('miss');
  });

  it('ignores typing after the game is over and limits the row to the word length', () => {
    const m = new SecretModel('שלום', score, verdict);
    for (const ch of 'שלומאב') m.type(ch);
    expect(m.currentText()).toBe('שלומא'.slice(0, 4));
    m.backspace();
    m.type('ם');
    expect(m.submit().kind).toBe('solved');
    expect(m.type('א')).toBe(false);
  });
});

// ───────── letter chest ─────────

const TARGETS = [
  { itemId: 'w-shalom', answer: 'שלום', accepted: ['שלום'], clue: 'ברכה', length: 4 },
  { itemId: 'w-shem', answer: 'שם', accepted: ['שם'], clue: 'איך קוראים לך', length: 2 },
  { itemId: 'w-lev', answer: 'לב', accepted: ['לב'], clue: 'פועם', length: 2 },
];
const match = (built: string, done: readonly number[]): ChestMatch => {
  const index = TARGETS.findIndex((t) => t.accepted.some((a) => a.replace(/ם/g, 'מ') === built.replace(/ם/g, 'מ')));
  if (index < 0) return { kind: 'none' };
  return { kind: done.includes(index) ? 'already' : 'found', index };
};

function build(m: ChestModel, word: string): void {
  for (const ch of Array.from(word)) {
    const id = m.tiles.findIndex((t, i) => t === ch && !m.usedIds().includes(i));
    expect(id).toBeGreaterThanOrEqual(0);
    m.pressTile(id);
  }
}

describe('letter chest model', () => {
  const letters = ['ש', 'ל', 'ו', 'מ'];

  it('builds from tiles; a tile can be used once; backspace returns the last tile', () => {
    const m = new ChestModel(letters, TARGETS, match);
    m.pressTile(0);
    expect(m.pressTile(0)).toBe(false);
    m.pressTile(1);
    expect(m.built()).toBe('של');
    expect(m.backspace()).toBe(true);
    expect(m.built()).toBe('ש');
    m.clear();
    expect(m.built()).toBe('');
  });

  it('finds a target (auto-final) and fills its slot', () => {
    const m = new ChestModel(letters, TARGETS, match);
    build(m, 'שלומ');
    expect(m.displayBuilt()).toBe('שלום');
    const r = m.submit();
    expect(r).toEqual({ kind: 'found', index: 0 });
    expect(m.isFound(0)).toBe(true);
    expect(m.built()).toBe('');
  });

  it('a real word that is not a target gets the friendly answer and is no miss', () => {
    const m = new ChestModel(['ש', 'ל', 'ו', 'ם', 'א'], TARGETS, match);
    build(m, 'של');
    expect(m.submit()).toEqual({ kind: 'not-target' });
    expect(m.results()).toEqual([]);
    expect(m.built()).toBe('של'); // stays so the child can adjust
  });

  it('a target found twice answers "already found"', () => {
    const m = new ChestModel(letters, TARGETS, match);
    build(m, 'של');
    m.clear();
    build(m, 'שמ');
    expect(m.submit().kind).toBe('found');
    build(m, 'שמ');
    expect(m.submit()).toEqual({ kind: 'already', index: 1 });
  });

  it('help on a word the child had never met counts as practice, not a miss', () => {
    const wider = [{ ...TARGETS[0]!, known: false }, TARGETS[1]!, TARGETS[2]!];
    const m = new ChestModel(letters, wider, match);
    m.help();
    expect(m.results()).toEqual([{ itemId: 'w-shalom', outcome: 'practice' }]);
  });

  it('needs at least two letters to submit', () => {
    const m = new ChestModel(letters, TARGETS, match);
    m.pressTile(0);
    expect(m.submit()).toEqual({ kind: 'short' });
  });

  it('help reveals the first open target (a miss), and the game ends when all are found or revealed', () => {
    const m = new ChestModel(letters, TARGETS, match);
    expect(m.help()).toBe(0);
    expect(m.isRevealed(0)).toBe(true);
    build(m, 'שמ');
    m.submit();
    build(m, 'לב'.replace('ב', 'ו'));
    m.clear();
    expect(m.allDone()).toBe(false);
    expect(m.help()).toBe(2);
    expect(m.allDone()).toBe(true);
    expect(m.results()).toEqual([
      { itemId: 'w-shalom', outcome: 'miss' },
      { itemId: 'w-shem', outcome: 'correct' },
      { itemId: 'w-lev', outcome: 'miss' },
    ]);
  });
});
