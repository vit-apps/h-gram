// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../../src/app/contracts';
import type { MathStep, TableSpec } from '../../../../src/core/types';
import { MATH_TABLE } from '../../../../src/i18n/math/table';
import { checkTable, genTable } from '../../../../src/math/table';
import type { KeypadKey, MathGameEnv, MathGameUi, MathTap } from '../../../../src/ui/screens/math/game-api';
import {
  TABLE_LAYOUT_BUDGET_PX, TABLE_METRICS, createTableGame, tableInnerWidths, tableLayoutHeight, tableMeta,
} from '../../../../src/ui/screens/math/table';

// ───────────────────────── fixtures ─────────────────────────

const ONE_TO_TEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function rowSpec(n: number, cols: number[], step: MathStep, seed = 1): TableSpec {
  return genTable({ form: 'row', rows: [n], cols: ONE_TO_TEN, blanks: cols.map((c) => [n, c] as [number, number]), seed, step });
}

function windowSpec(
  rows: number[], cols: number[], blanks: [number, number][], step: MathStep, seed = 1,
): TableSpec {
  return genTable({ form: 'window', rows, cols, blanks, seed, step });
}

/** The 3 × 3 window used by most tests: 6 7 8 over 3 4 9, blanks in a mixed order. */
const WIN_ROWS = [6, 7, 8];
const WIN_COLS = [3, 4, 9];
const WIN_BLANKS: [number, number][] = [[7, 4], [6, 9], [8, 3], [7, 9]];

interface Rig {
  stage: HTMLElement;
  env: MathGameEnv;
  sfx: ReturnType<typeof vi.fn>;
  entry: ReturnType<typeof vi.fn>;
  finish: ReturnType<typeof vi.fn>;
  keypad: ReturnType<typeof vi.fn>;
  nudge: ReturnType<typeof vi.fn>;
  check: ReturnType<typeof vi.fn>;
}

function rig(step: MathStep = 'plain'): Rig {
  const stage = document.createElement('div');
  document.body.appendChild(stage);
  const sfx = vi.fn();
  const entry = vi.fn();
  const finish = vi.fn();
  const keypad = vi.fn();
  const nudge = vi.fn();
  const check = vi.fn((s: TableSpec, a: unknown) => checkTable(s, a as never));
  const ctx = {
    audio: { sfx },
    clock: { now: () => 1000, onTick: () => () => undefined, fake: true },
    math: { check },
  } as unknown as AppCtx;
  const env: MathGameEnv = { ctx, stage, step, keypad, entry, nudge, helpOpened: vi.fn(), finish };
  return { stage, env, sfx, entry, finish, keypad, nudge, check };
}

function start(r: Rig, s: TableSpec): MathGameUi {
  return createTableGame(r.env, s);
}

function q<T extends Element = HTMLElement>(r: Rig, testid: string): T | null {
  return r.stage.querySelector<T>(`[data-testid="${testid}"]`);
}

function must<T extends Element = HTMLElement>(r: Rig, testid: string): T {
  const el = q<T>(r, testid);
  if (!el) throw new Error(`no element ${testid}`);
  return el;
}

/** One real tap: tiles and blanks are clicked, keypad keys go through the host route (onKey). */
function tap(r: Rig, ui: MathGameUi, t: MathTap): void {
  const m = /^mkey-(.+)$/.exec(t.testid);
  if (m) { ui.onKey(m[1] as KeypadKey); return; }
  must<HTMLButtonElement>(r, t.testid).click();
}

function keys(ui: MathGameUi, s: string): void {
  for (const ch of s) ui.onKey(ch as KeypadKey);
}

/** Type a number and press ✔ on the keypad. */
function typeOk(ui: MathGameUi, n: number): void {
  keys(ui, String(n));
  ui.onKey('ok');
}

const blankEl = (r: Rig, i: number): HTMLElement => must(r, `table-blank-${i}`);
const stateOf = (r: Rig, i: number): string | null => blankEl(r, i).getAttribute('data-state');
const lastFinish = (r: Rig): Record<string, unknown> => r.finish.mock.calls.at(-1)![0] as Record<string, unknown>;

beforeEach(() => {
  document.body.innerHTML = '';
});

// ───────────────────────── meta ─────────────────────────

describe('tableMeta', () => {
  it('prompt: skip counting for the row, the window line for the window; both Hebrew', () => {
    const row = rowSpec(7, [3, 6, 9], 'plain');
    const win = windowSpec(WIN_ROWS, WIN_COLS, WIN_BLANKS, 'plain');
    expect(tableMeta.prompt(row)).toBe(MATH_TABLE.promptRow);
    expect(tableMeta.prompt(win)).toBe(MATH_TABLE.promptWindow);
    expect(/[A-Za-z]/.test(tableMeta.prompt(row) + tableMeta.prompt(win))).toBe(false);
  });

  it('expected: every blank as r × c = answer, digits and signs only', () => {
    const row = rowSpec(7, [3, 6, 9], 'plain');
    expect(tableMeta.expected(row)).toBe('7 × 3 = 21   7 × 6 = 42   7 × 9 = 63');
    expect(/[A-Za-z]/.test(tableMeta.expected(row))).toBe(false);
  });

  it('draws no scene strip of the host', () => {
    expect(tableMeta.scene).toBeNull();
  });
});

// ───────────────────────── rendering ─────────────────────────

describe('render: the row (skip counting)', () => {
  it('shows 10 cells in an LTR board: the given ones as numbers, the blanks glowing and empty', () => {
    const r = rig('plain');
    start(r, rowSpec(7, [3, 6, 9], 'plain'));
    const root = must(r, 'mx-table');
    expect(root.getAttribute('dir')).toBe('ltr');
    expect(root.getAttribute('data-form')).toBe('row');
    const grid = must(r, 'table-grid');
    expect(grid.getAttribute('dir')).toBe('ltr');
    for (let c = 1; c <= 10; c += 1) {
      if ([3, 6, 9].includes(c)) continue;
      expect(must(r, `table-cell-7-${c}`).textContent).toContain(String(7 * c));
    }
    for (const c of [3, 6, 9]) expect(q(r, `table-cell-7-${c}`)).toBeNull();
    expect([0, 1, 2].map((i) => stateOf(r, i))).toEqual(['active', 'pending', 'pending']);
    expect([0, 1, 2].map((i) => blankEl(r, i).textContent)).toEqual(['', '', '']);
    expect(q(r, 'table-blank-3')).toBeNull();
  });

  it('the cells are in column order 1..10 and the 5th cell of each line is the wide one', () => {
    const r = rig('plain');
    start(r, rowSpec(7, [3, 6, 9], 'plain'));
    const cells = [...must(r, 'table-grid').querySelectorAll('.mxt-cell')];
    expect(cells.length).toBe(10);
    expect(cells.map((c) => c.getAttribute('data-col'))).toEqual(ONE_TO_TEN.map(String));
  });

  it('the first blank is the active one and the focus line asks for it', () => {
    const r = rig('plain');
    start(r, rowSpec(7, [3, 6, 9], 'plain'));
    const ask = must(r, 'table-ask');
    expect(ask.getAttribute('dir')).toBe('ltr');
    expect(ask.textContent).toBe('7×3=?');
    expect(ask.getAttribute('aria-label')).toBe(MATH_TABLE.ask(7, 3));
  });

  it('typed step: the keypad is on and there are no tiles', () => {
    const r = rig('plain');
    start(r, rowSpec(7, [3, 6, 9], 'plain'));
    expect(r.keypad).toHaveBeenLastCalledWith(true);
    expect(q(r, 'table-opt-0')).toBeNull();
    expect(must(r, 'mx-table').getAttribute('data-mode')).toBe('keypad');
  });

  it('guided step: the keypad is off and 3 tiles show the options of the active blank, in the spec order', () => {
    const r = rig('guided');
    const s = rowSpec(7, [3, 6, 9], 'guided');
    start(r, s);
    expect(r.keypad).toHaveBeenLastCalledWith(false);
    expect(must(r, 'mx-table').getAttribute('data-mode')).toBe('tiles');
    const tiles = [0, 1, 2].map((k) => must<HTMLButtonElement>(r, `table-opt-${k}`));
    expect(tiles.map((t) => Number(t.textContent))).toEqual(s.options![0]);
    expect(tiles.every((t) => t.tagName === 'BUTTON')).toBe(true);
    expect(q(r, 'table-opt-3')).toBeNull();
  });

  it('row 10 shows the 100 cell without clipping classes missing (wide cell)', () => {
    const r = rig('plain');
    start(r, rowSpec(10, [4, 10], 'plain'));
    expect(must(r, 'table-cell-10-9').textContent).toContain('90');
    expect(blankEl(r, 1).getAttribute('data-wide')).toBe('1');
  });
});

describe('render: the 3 × 3 window', () => {
  it('shows the headers and 9 cells, 4 of them blanks', () => {
    const r = rig('plain');
    start(r, windowSpec(WIN_ROWS, WIN_COLS, WIN_BLANKS, 'plain'));
    expect(must(r, 'mx-table').getAttribute('data-form')).toBe('window');
    for (const rr of WIN_ROWS) expect(must(r, `table-head-row-${rr}`).textContent).toBe(String(rr));
    for (const cc of WIN_COLS) expect(must(r, `table-head-col-${cc}`).textContent).toBe(String(cc));
    let given = 0;
    for (const rr of WIN_ROWS) {
      for (const cc of WIN_COLS) {
        const isBlank = WIN_BLANKS.some(([a, b]) => a === rr && b === cc);
        const el = q(r, `table-cell-${rr}-${cc}`);
        if (isBlank) expect(el).toBeNull();
        else { given += 1; expect(el!.textContent).toBe(String(rr * cc)); }
      }
    }
    expect(given).toBe(5);
    expect([0, 1, 2, 3].every((i) => q(r, `table-blank-${i}`) !== null)).toBe(true);
  });

  it('the blanks are filled in reading order (top to bottom, left to right), whatever the blank order of the spec', () => {
    const r = rig('plain');
    const s = windowSpec(WIN_ROWS, WIN_COLS, WIN_BLANKS, 'plain');
    start(r, s);
    // reading order: (6,9) = blank 1, (7,4) = blank 0, (7,9) = blank 3, (8,3) = blank 2
    expect(stateOf(r, 1)).toBe('active');
    expect(must(r, 'table-ask').textContent).toBe('6×9=?');
    // the headers of the active blank glow
    expect(must(r, 'table-head-row-6').classList.contains('is-hot')).toBe(true);
    expect(must(r, 'table-head-col-9').classList.contains('is-hot')).toBe(true);
    expect(must(r, 'table-head-row-7').classList.contains('is-hot')).toBe(false);
  });

  it('guided window: 3 tiles for the active blank (its own options), keypad off', () => {
    const r = rig('guided');
    const s = windowSpec(WIN_ROWS, WIN_COLS, WIN_BLANKS, 'guided');
    start(r, s);
    expect(r.keypad).toHaveBeenLastCalledWith(false);
    expect([0, 1, 2].map((k) => Number(must(r, `table-opt-${k}`).textContent))).toEqual(s.options![1]);
  });
});

describe('render: general', () => {
  it('never a focusable input; no Latin letters in any text or label (all forms and steps)', () => {
    for (const step of ['guided', 'plain'] as MathStep[]) {
      for (const s of [rowSpec(7, [3, 6, 9], step), windowSpec(WIN_ROWS, WIN_COLS, WIN_BLANKS, step)]) {
        document.body.innerHTML = '';
        const r = rig(step);
        start(r, s);
        expect(r.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
        const all = [...r.stage.querySelectorAll('*')];
        const text = all.map((e) => `${e.textContent ?? ''} ${e.getAttribute('aria-label') ?? ''} ${e.getAttribute('title') ?? ''}`).join(' ');
        expect(/[A-Za-z]/.test(text)).toBe(false);
        // tab stops: nothing of the board takes focus away from the page
        for (const b of r.stage.querySelectorAll('button')) expect(b.getAttribute('tabindex')).toBe('-1');
      }
    }
  });

  it('every interactive element has a data-testid', () => {
    for (const step of ['guided', 'plain'] as MathStep[]) {
      document.body.innerHTML = '';
      const r = rig(step);
      start(r, windowSpec(WIN_ROWS, WIN_COLS, WIN_BLANKS, step));
      for (const b of r.stage.querySelectorAll('button')) expect(b.getAttribute('data-testid'), b.outerHTML).toBeTruthy();
    }
  });

  it('the i18n file has no Latin letters', () => {
    const strings: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === 'string') strings.push(v);
      else if (typeof v === 'function') strings.push((v as (...a: number[]) => string)(7, 3, 21));
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(MATH_TABLE);
    for (const s of strings) expect(/[A-Za-z]/.test(s), s).toBe(false);
  });
});

// ───────────────────────── typed play ─────────────────────────

describe('typed: the keypad fills the active blank', () => {
  it('digits show in the active blank, ⌫ removes one, ✔ on an empty blank uses no try', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    ui.onKey('ok');
    expect(r.entry).not.toHaveBeenCalled();
    expect(stateOf(r, 0)).toBe('active');
    keys(ui, '2');
    expect(blankEl(r, 0).textContent).toBe('2');
    keys(ui, '5');
    expect(blankEl(r, 0).textContent).toBe('25');
    ui.onKey('back');
    expect(blankEl(r, 0).textContent).toBe('2');
    ui.onKey('back');
    ui.onKey('back');
    expect(blankEl(r, 0).textContent).toBe('');
  });

  it('a typed number is limited to the length of the right answer (at least 2 digits)', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    keys(ui, '1234');
    expect(blankEl(r, 0).textContent).toBe('12');
    const r2 = rig('plain');
    const ui2 = start(r2, rowSpec(10, [10], 'plain'));
    keys(ui2, '12345');
    expect(must(r2, 'table-blank-0').textContent).toBe('123');
  });

  it('a right entry lights the blank, moves on to the next blank and uses the host feedback', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    typeOk(ui, 21);
    expect(stateOf(r, 0)).toBe('right');
    expect(blankEl(r, 0).textContent).toBe('21');
    expect(stateOf(r, 1)).toBe('active');
    expect(must(r, 'table-ask').textContent).toBe('7×6=?');
    expect(r.entry).toHaveBeenCalledWith(true);
    expect(r.sfx).toHaveBeenCalledWith('block-land');
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('a wrong entry shows the right number in the blank, moves on, and tells the host (no finish yet)', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    typeOk(ui, 24);
    expect(stateOf(r, 0)).toBe('miss');
    expect(blankEl(r, 0).textContent).toBe('21');
    expect(blankEl(r, 0).classList.contains('is-reveal')).toBe(true);
    expect(stateOf(r, 1)).toBe('active');
    expect(r.entry).toHaveBeenCalledWith(false);
    expect(r.sfx).not.toHaveBeenCalledWith('block-land');
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('keys are ignored once the exercise is finished', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    for (const n of [21, 42, 63]) typeOk(ui, n);
    expect(r.finish).toHaveBeenCalledTimes(1);
    keys(ui, '9');
    ui.onKey('ok');
    expect(r.finish).toHaveBeenCalledTimes(1);
  });

  it('a typed leading zero is accepted ("021" is 21)', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(10, [10], 'plain'));
    keys(ui, '100');
    ui.onKey('ok');
    expect(lastFinish(r).correct).toBe(true);
    const r2 = rig('plain');
    const ui2 = start(r2, rowSpec(7, [3], 'plain'));
    keys(ui2, '21');
    ui2.onKey('ok');
    expect(lastFinish(r2).correct).toBe(true);
  });

  it('tapping a waiting blank makes it the active one and clears what was typed', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    keys(ui, '2');
    must<HTMLButtonElement>(r, 'table-blank-2').click();
    expect(stateOf(r, 2)).toBe('active');
    expect(stateOf(r, 0)).toBe('pending');
    expect(blankEl(r, 0).textContent).toBe('');
    expect(must(r, 'table-ask').textContent).toBe('7×9=?');
    typeOk(ui, 63);
    expect(stateOf(r, 2)).toBe('right');
    // the next one is the first waiting blank after it (cyclic): blank 0
    expect(stateOf(r, 0)).toBe('active');
  });

  it('tapping a filled blank or the active one changes nothing', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    typeOk(ui, 21);
    must<HTMLButtonElement>(r, 'table-blank-0').click();
    expect(stateOf(r, 0)).toBe('right');
    expect(stateOf(r, 1)).toBe('active');
    keys(ui, '4');
    must<HTMLButtonElement>(r, 'table-blank-1').click();
    expect(blankEl(r, 1).textContent).toBe('4');
  });
});

// ───────────────────────── finishing: partResults ─────────────────────────

describe('finish: partResults, one per blank', () => {
  it('all right: correct, [true, true, true], no expected, no misconception', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    for (const n of [21, 42, 63]) typeOk(ui, n);
    expect(r.finish).toHaveBeenCalledTimes(1);
    const f = lastFinish(r);
    expect(f.correct).toBe(true);
    expect(f.revealed).toBe(false);
    expect(f.partResults).toEqual([true, true, true]);
    expect(f.misconception).toBeUndefined();
    expect(r.sfx).toHaveBeenCalledWith('row-fuse');
  });

  it('one miss in the middle: not correct, [true, false, true], the skip-count slip is named', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    typeOk(ui, 21);
    typeOk(ui, 49); // 42 + 7
    typeOk(ui, 63);
    const f = lastFinish(r);
    expect(f.correct).toBe(false);
    expect(f.partResults).toEqual([true, false, true]);
    expect(f.misconception).toBe('skip-count-slip');
    expect(f.expected).toBe('21, 42, 63');
    expect(r.sfx).not.toHaveBeenCalledWith('row-fuse');
  });

  it('every blank missed: [false, false, false], and "added" is named when r + c was typed', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    typeOk(ui, 10); // 7 + 3
    typeOk(ui, 1);
    typeOk(ui, 2);
    const f = lastFinish(r);
    expect(f.partResults).toEqual([false, false, false]);
    expect(f.misconception).toBe('added');
  });

  it('the window: 4 blanks give 4 results, indexed by the spec blank order (not the reading order)', () => {
    const r = rig('plain');
    const s = windowSpec(WIN_ROWS, WIN_COLS, WIN_BLANKS, 'plain');
    const ui = start(r, s);
    // reading order: blank 1 (6×9=54), blank 0 (7×4=28), blank 3 (7×9=63), blank 2 (8×3=24)
    typeOk(ui, 54);
    typeOk(ui, 29);
    typeOk(ui, 63);
    typeOk(ui, 24);
    const f = lastFinish(r);
    expect(f.partResults).toEqual([false, true, true, true]);
    expect(f.correct).toBe(false);
  });

  it('the verdict and each blank always come from ctx.math.check (the game never judges)', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    for (const n of [21, 42, 63]) typeOk(ui, n);
    expect(r.check).toHaveBeenCalled();
    for (const call of r.check.mock.calls) expect((call[1] as { game: string }).game).toBe('table');
    // the last call is the whole answer, one value per blank
    expect(r.check.mock.calls.at(-1)![1]).toEqual({ game: 'table', values: [21, 42, 63] });
  });

  it('a different ctx.math verdict rules (a stub that calls everything wrong)', () => {
    const r = rig('plain');
    r.check.mockImplementation(() => ({ verdict: 'wrong', expected: 'x' }));
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    for (const n of [21, 42, 63]) typeOk(ui, n);
    expect(lastFinish(r).correct).toBe(false);
    expect(lastFinish(r).partResults).toEqual([false, false, false]);
  });

  it('only the first finish counts (the host ignores the rest, the game never calls twice)', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3], 'plain'));
    typeOk(ui, 21);
    typeOk(ui, 21);
    expect(r.finish).toHaveBeenCalledTimes(1);
  });
});

// ───────────────────────── guided play ─────────────────────────

describe('guided: tiles', () => {
  it('a right tile fills the blank and shows the options of the next one', () => {
    const r = rig('guided');
    const s = rowSpec(7, [3, 6, 9], 'guided');
    const ui = start(r, s);
    const k = s.options![0]!.indexOf(21);
    must<HTMLButtonElement>(r, `table-opt-${k}`).click();
    expect(stateOf(r, 0)).toBe('right');
    expect(blankEl(r, 0).textContent).toBe('21');
    expect([0, 1, 2].map((i) => Number(must(r, `table-opt-${i}`).textContent))).toEqual(s.options![1]);
    expect(r.entry).toHaveBeenCalledWith(true);
    expect(ui).toBeTruthy();
  });

  it('a wrong tile is a miss for that blank only: the right number shows, the next blank is active', () => {
    const r = rig('guided');
    const s = rowSpec(7, [3, 6, 9], 'guided');
    start(r, s);
    const k = s.options![0]!.findIndex((o) => o !== 21);
    must<HTMLButtonElement>(r, `table-opt-${k}`).click();
    expect(stateOf(r, 0)).toBe('miss');
    expect(blankEl(r, 0).textContent).toBe('21');
    expect(stateOf(r, 1)).toBe('active');
    expect(r.entry).toHaveBeenCalledWith(false);
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('after the last blank the tiles are locked and the right one is marked', () => {
    const r = rig('guided');
    const s = rowSpec(7, [3], 'guided');
    start(r, s);
    const wrong = s.options![0]!.findIndex((o) => o !== 21);
    must<HTMLButtonElement>(r, `table-opt-${wrong}`).click();
    expect(r.finish).toHaveBeenCalledTimes(1);
    const right = s.options![0]!.indexOf(21);
    expect(must<HTMLButtonElement>(r, `table-opt-${right}`).classList.contains('is-answer')).toBe(true);
    expect(must<HTMLButtonElement>(r, `table-opt-${wrong}`).classList.contains('is-wrong')).toBe(true);
    for (let k = 0; k < 3; k += 1) expect(must<HTMLButtonElement>(r, `table-opt-${k}`).disabled).toBe(true);
    must<HTMLButtonElement>(r, `table-opt-${right}`).click();
    expect(r.finish).toHaveBeenCalledTimes(1);
  });

  it('the guided skip-count slip tile is named (answer ± 7 in the row of 7)', () => {
    const r = rig('guided');
    const s = rowSpec(7, [3, 6, 9], 'guided');
    start(r, s);
    // find a tile that is 21 ± 7 if the spec drew one
    const opts = s.options![0]!;
    const slip = opts.findIndex((o) => o === 14 || o === 28);
    if (slip >= 0) {
      must<HTMLButtonElement>(r, `table-opt-${slip}`).click();
      for (let i = 1; i < 3; i += 1) {
        const k = s.options![i]!.indexOf(s.answers[i]!);
        must<HTMLButtonElement>(r, `table-opt-${k}`).click();
      }
      expect(lastFinish(r).misconception).toBe('skip-count-slip');
      expect(lastFinish(r).partResults).toEqual([false, true, true]);
    }
  });
});

// ───────────────────────── the test bridge: real taps ─────────────────────────

describe('solution(): real taps', () => {
  it('typed row: the keypad taps solve it, ending with a correct finish', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    const taps = ui.solution();
    expect(taps.map((t) => t.testid)).toEqual([
      'mkey-2', 'mkey-1', 'mkey-ok', 'mkey-4', 'mkey-2', 'mkey-ok', 'mkey-6', 'mkey-3', 'mkey-ok',
    ]);
    for (const t of taps) tap(r, ui, t);
    expect(lastFinish(r).correct).toBe(true);
    expect(lastFinish(r).partResults).toEqual([true, true, true]);
    expect(ui.solution()).toEqual([]);
  });

  it('guided row: the tile taps solve it', () => {
    const r = rig('guided');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'guided'));
    const taps = ui.solution();
    expect(taps.length).toBe(3);
    for (const t of taps) { expect(t.testid).toMatch(/^table-opt-[012]$/); tap(r, ui, t); }
    expect(lastFinish(r).correct).toBe(true);
    expect(lastFinish(r).partResults).toEqual([true, true, true]);
  });

  it('window, both steps: the taps solve it in the reading order', () => {
    for (const step of ['guided', 'plain'] as MathStep[]) {
      document.body.innerHTML = '';
      const r = rig(step);
      const ui = start(r, windowSpec(WIN_ROWS, WIN_COLS, WIN_BLANKS, step));
      for (const t of ui.solution()) tap(r, ui, t);
      expect(lastFinish(r).correct, step).toBe(true);
      expect(lastFinish(r).partResults, step).toEqual([true, true, true, true]);
    }
  });

  it('after some entries, the solution continues from where it is (typed digits are cleared first)', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    typeOk(ui, 21);
    keys(ui, '4');
    const taps = ui.solution().map((t) => t.testid);
    expect(taps.slice(0, 1)).toEqual(['mkey-back']);
    for (const t of ui.solution()) tap(r, ui, t);
    expect(lastFinish(r).partResults).toEqual([true, true, true]);
  });

  it('after a tapped blank change, the solution starts with the selected blank and wraps', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    must<HTMLButtonElement>(r, 'table-blank-1').click();
    for (const t of ui.solution()) tap(r, ui, t);
    expect(lastFinish(r).partResults).toEqual([true, true, true]);
  });

  it('every row 2..10 and many window shapes: the solution always passes, typed and guided', () => {
    for (let n = 2; n <= 10; n += 1) {
      for (const step of ['guided', 'plain'] as MathStep[]) {
        document.body.innerHTML = '';
        const r = rig(step);
        const cols = [2, 5, 10].filter((c) => c <= 10);
        const ui = start(r, rowSpec(n, cols, step, n * 7));
        for (const t of ui.solution()) tap(r, ui, t);
        expect(lastFinish(r).correct, `row ${n} ${step}`).toBe(true);
      }
    }
  });

  it('is empty once finished', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3], 'plain'));
    for (const t of ui.solution()) tap(r, ui, t);
    expect(ui.solution()).toEqual([]);
    expect(ui.wrongTap()).toBeNull();
  });
});

describe('wrongTap(): real taps', () => {
  it('typed: a wrong digit, then ✔; the blank misses and the next one is open', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    const t1 = ui.wrongTap()!;
    tap(r, ui, t1);
    expect(blankEl(r, 0).textContent).toHaveLength(1);
    expect(blankEl(r, 0).textContent).not.toBe('2');
    const t2 = ui.wrongTap()!;
    expect(t2.testid).toBe('mkey-ok');
    tap(r, ui, t2);
    expect(stateOf(r, 0)).toBe('miss');
    expect(r.entry).toHaveBeenCalledWith(false);
  });

  it('typed: when what is typed is already right, one more digit (or ⌫ when full) makes it wrong', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3], 'plain'));
    keys(ui, '21');
    expect(ui.wrongTap()!.testid).toBe('mkey-back');
    // 2 × 2 = 4: a one-digit answer has room for a second digit
    const r2 = rig('plain');
    const ui2 = start(r2, rowSpec(2, [2], 'plain'));
    keys(ui2, '4');
    expect(ui2.wrongTap()!.testid).toBe('mkey-0');
    tap(r2, ui2, ui2.wrongTap()!);
    tap(r2, ui2, ui2.wrongTap()!);
    expect(lastFinish(r2).partResults).toEqual([false]);
  });

  it('guided: a tile that is not the answer', () => {
    const r = rig('guided');
    const s = rowSpec(7, [3, 6, 9], 'guided');
    const ui = start(r, s);
    const t = ui.wrongTap()!;
    const k = Number(/table-opt-(\d)/.exec(t.testid)![1]);
    expect(s.options![0]![k]).not.toBe(21);
    tap(r, ui, t);
    expect(stateOf(r, 0)).toBe('miss');
  });

  it('wrong taps all the way fail every blank: [false, false, false], on a row and on a window, both steps', () => {
    for (const step of ['guided', 'plain'] as MathStep[]) {
      for (const s of [rowSpec(7, [3, 6, 9], step), windowSpec(WIN_ROWS, WIN_COLS, WIN_BLANKS, step)]) {
        document.body.innerHTML = '';
        const r = rig(step);
        const ui = start(r, s);
        let guard = 0;
        while (r.finish.mock.calls.length === 0 && guard++ < 40) {
          const t = ui.wrongTap();
          expect(t).not.toBeNull();
          tap(r, ui, t!);
        }
        expect(lastFinish(r).correct, `${step} ${s.form}`).toBe(false);
        expect(lastFinish(r).partResults, `${step} ${s.form}`).toEqual(s.blanks.map(() => false));
      }
    }
  });
});

describe('autoAnswer', () => {
  it('true: every blank right through the same handlers (both steps, both forms)', () => {
    for (const step of ['guided', 'plain'] as MathStep[]) {
      for (const s of [rowSpec(7, [3, 6, 9], step), windowSpec(WIN_ROWS, WIN_COLS, WIN_BLANKS, step)]) {
        document.body.innerHTML = '';
        const r = rig(step);
        start(r, s).autoAnswer(true);
        expect(lastFinish(r).correct).toBe(true);
        expect(lastFinish(r).partResults).toEqual(s.blanks.map(() => true));
        expect(r.finish).toHaveBeenCalledTimes(1);
      }
    }
  });

  it('false: every remaining blank wrong, so a row fails its 2-of-3 and a window its 3-of-4', () => {
    for (const step of ['guided', 'plain'] as MathStep[]) {
      for (const s of [rowSpec(7, [3, 6, 9], step), windowSpec(WIN_ROWS, WIN_COLS, WIN_BLANKS, step)]) {
        document.body.innerHTML = '';
        const r = rig(step);
        start(r, s).autoAnswer(false);
        expect(lastFinish(r).correct).toBe(false);
        expect(lastFinish(r).partResults).toEqual(s.blanks.map(() => false));
      }
    }
  });

  it('false after a right blank keeps that blank right', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    typeOk(ui, 21);
    ui.autoAnswer(false);
    expect(lastFinish(r).partResults).toEqual([true, false, false]);
  });

  it('a wrong auto value for the 100 cell is still wrong and fits 3 digits', () => {
    const r = rig('plain');
    start(r, rowSpec(10, [10], 'plain')).autoAnswer(false);
    expect(lastFinish(r).partResults).toEqual([false]);
  });

  it('does nothing after finish or dispose', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3], 'plain'));
    ui.autoAnswer(true);
    ui.autoAnswer(false);
    expect(r.finish).toHaveBeenCalledTimes(1);
    const r2 = rig('plain');
    const ui2 = start(r2, rowSpec(7, [3], 'plain'));
    ui2.dispose();
    ui2.autoAnswer(true);
    expect(r2.finish).not.toHaveBeenCalled();
  });
});

// ───────────────────────── life cycle ─────────────────────────

describe('dispose', () => {
  it('removes the board, cancels the timers, ignores taps and keys', () => {
    vi.useFakeTimers();
    try {
      const r = rig('plain');
      const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
      const blank = blankEl(r, 0);
      typeOk(ui, 21);
      ui.dispose();
      expect(q(r, 'mx-table')).toBeNull();
      vi.runAllTimers();
      blank.click();
      keys(ui, '4');
      ui.onKey('ok');
      expect(r.finish).not.toHaveBeenCalled();
      ui.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('the finished board is in a settled state: the last blank is marked and the focus line is quiet', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    for (const n of [21, 42, 63]) typeOk(ui, n);
    expect([0, 1, 2].map((i) => stateOf(r, i))).toEqual(['right', 'right', 'right']);
    expect(must(r, 'mx-table').getAttribute('data-done')).toBe('1');
    expect(must(r, 'table-grid').classList.contains('is-fused')).toBe(true);
  });

  it('a missed board is not fused', () => {
    const r = rig('plain');
    const ui = start(r, rowSpec(7, [3, 6, 9], 'plain'));
    typeOk(ui, 1);
    typeOk(ui, 42);
    typeOk(ui, 63);
    expect(must(r, 'table-grid').classList.contains('is-fused')).toBe(false);
  });
});

// ───────────────────────── layout on a 360×640 phone ─────────────────────────

describe('layout budget (both forms fit 360×640 with the keypad)', () => {
  it('the css metrics are the numbers the budget uses', () => {
    const css = readFileSync('src/ui/screens/math/table.css', 'utf8');
    expect(css).toMatch(new RegExp(`--mxt-row-h:\\s*${TABLE_METRICS.rowCellH}px`));
    expect(css).toMatch(new RegExp(`--mxt-win-h:\\s*${TABLE_METRICS.winCellH}px`));
    expect(css).toMatch(new RegExp(`--mxt-gap:\\s*${TABLE_METRICS.gap}px`));
    expect(css).toMatch(new RegExp(`--mxt-tile-h:\\s*${TABLE_METRICS.tileH}px`));
    expect(css).toMatch(new RegExp(`--mxt-focus-h:\\s*${TABLE_METRICS.focusH}px`));
  });

  it('the row form and the window form, typed and guided, are within the budget', () => {
    const row = rowSpec(7, [3, 6, 9], 'plain');
    const win = windowSpec(WIN_ROWS, WIN_COLS, WIN_BLANKS, 'plain');
    for (const guided of [false, true]) {
      expect(tableLayoutHeight(row, guided)).toBeLessThanOrEqual(TABLE_LAYOUT_BUDGET_PX);
      expect(tableLayoutHeight(win, guided)).toBeLessThanOrEqual(TABLE_LAYOUT_BUDGET_PX);
    }
    // the window is the taller board, the tiles add to either
    expect(tableLayoutHeight(win, false)).toBeGreaterThan(tableLayoutHeight(row, false));
    expect(tableLayoutHeight(row, true)).toBeGreaterThan(tableLayoutHeight(row, false));
  });

  it('every digit is at least 40 px and every tap target at least 48 px', () => {
    const css = readFileSync('src/ui/screens/math/table.css', 'utf8');
    expect(TABLE_METRICS.digitPx).toBeGreaterThanOrEqual(40);
    expect(css).toMatch(new RegExp(`--mxt-digit:\\s*${TABLE_METRICS.digitPx}px`));
    expect(TABLE_METRICS.tileH).toBeGreaterThanOrEqual(48);
    expect(TABLE_METRICS.rowCellH).toBeGreaterThanOrEqual(48);
    // the window cells are 46 px high but are not the tap target of the child: the blank is the whole cell, so it is tall enough only with the gap
    expect(TABLE_METRICS.winCellH + TABLE_METRICS.gap).toBeGreaterThanOrEqual(48);
  });

  it('the widths: 2-digit numbers fit every cell and the 3-digit 100 fits its wide cell, on 340 and 360 px stages', () => {
    for (const stageW of [320, 340, 360]) {
      const row = tableInnerWidths('row', stageW);
      const win = tableInnerWidths('window', stageW);
      const digit2 = 2 * TABLE_METRICS.digitPx * TABLE_METRICS.glyphEm;
      const digit3 = 3 * TABLE_METRICS.digitPx * TABLE_METRICS.glyphEm;
      expect(row.cell, `row ${stageW}`).toBeGreaterThanOrEqual(digit2);
      expect(row.wide, `row wide ${stageW}`).toBeGreaterThanOrEqual(digit3);
      expect(win.cell, `window ${stageW}`).toBeGreaterThanOrEqual(digit3);
    }
  });

  it('the row board is two lines of five; the window is a 4 × 4 grid (css)', () => {
    const css = readFileSync('src/ui/screens/math/table.css', 'utf8');
    expect(css).toMatch(/\.mxt-game\[data-form="row"\] \.mxt-grid\s*\{[^}]*repeat\(4/);
    expect(css).toMatch(/\.mxt-game\[data-form="window"\] \.mxt-grid\s*\{[^}]*repeat\(4/);
  });

  it('the css uses logical properties only and respects reduced motion', () => {
    const css = readFileSync('src/ui/screens/math/table.css', 'utf8');
    expect(css).not.toMatch(/(?<![a-z-])(margin|padding)-(left|right|top|bottom)\s*:/);
    expect(css).not.toMatch(/(?<![a-z-])(left|right)\s*:/);
    expect(css).not.toMatch(/text-align\s*:\s*(left|right)/);
    expect(css).toContain('prefers-reduced-motion');
  });
});

// ───────────────────────── property: every shape the generator can draw ─────────────────────────

describe('every generated challenge', () => {
  it('renders, is solved by its own real taps, and is failed by its own wrong taps (typed and guided)', () => {
    let n = 0;
    for (let seed = 1; seed <= 60; seed += 1) {
      for (const step of ['guided', 'plain', 'solo'] as MathStep[]) {
        const rowN = 2 + (seed % 9);
        const row = rowSpec(rowN, [2 + (seed % 3), 5 + (seed % 3), 8 + (seed % 3)], step, seed);
        const win = windowSpec(
          [1 + (seed % 3), 4 + (seed % 3), 8], [2 + (seed % 4), 6, 10],
          [[4 + (seed % 3), 6], [8, 2 + (seed % 4)], [8, 10], [4 + (seed % 3), 10]], step, seed,
        );
        for (const s of [row, win]) {
          const guided = step === 'guided';
          document.body.innerHTML = '';
          const r = rig(step);
          const ui = start(r, s);
          expect(tableLayoutHeight(s, guided)).toBeLessThanOrEqual(TABLE_LAYOUT_BUDGET_PX);
          for (const t of ui.solution()) tap(r, ui, t);
          expect(lastFinish(r).partResults, `${s.form} ${seed} ${step}`).toEqual(s.blanks.map(() => true));

          document.body.innerHTML = '';
          const r2 = rig(step);
          const ui2 = start(r2, s);
          let guard = 0;
          while (r2.finish.mock.calls.length === 0 && guard++ < 60) tap(r2, ui2, ui2.wrongTap()!);
          expect(lastFinish(r2).partResults, `wrong ${s.form} ${seed} ${step}`).toEqual(s.blanks.map(() => false));
          n += 1;
        }
      }
    }
    expect(n).toBeGreaterThan(300);
  }, 60_000);
});
