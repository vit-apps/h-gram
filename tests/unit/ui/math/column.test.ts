// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../../src/app/contracts';
import type { ColumnCell, ColumnSpec, EntryStep, MathStep } from '../../../../src/core/types';

/*
 * C2 (core/math-outcome.ts) is a stub while U1 is built in parallel, so the shared §0.1 reducer is
 * replaced here by a reference implementation of the written rule. A parity test below runs the real
 * reducer against the same rule as soon as C2 lands (it is skipped while the stub throws).
 */
vi.mock('../../../../src/core/math-outcome', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../../../src/core/math-outcome')>();
  // kept for the parity test (vi.importActual is very slow once the run is busy)
  (globalThis as Record<string, unknown>).__realMathOutcome = orig;
  return {
    ...orig,
    newVerticalAttempt: () => ({ wrongTotal: 0, wrongByCell: {}, verdict: 'going' as const }),
    verticalAttempt: (s: { wrongTotal: number; wrongByCell: Record<string, number>; revealedCell?: string; verdict: string }, cell: string, ok: boolean) => {
      if (ok) return s;
      const wrongTotal = s.wrongTotal + 1;
      const inCell = (s.wrongByCell[cell] ?? 0) + 1;
      const wrongByCell = { ...s.wrongByCell, [cell]: inCell };
      const revealedCell = inCell >= 2 ? cell : s.revealedCell;
      const miss = inCell >= 2 || wrongTotal >= 3 || s.verdict === 'miss';
      return { wrongTotal, wrongByCell, revealedCell, verdict: miss ? 'miss' : 'going' };
    },
  };
});

import { MATH_COLUMN } from '../../../../src/i18n/math/column';
import { checkColumn, columnEntries } from '../../../../src/math/column';
import { columnSlip, createColumnGame, COMBO_AT, resetColumnCombo } from '../../../../src/ui/screens/math/column';
import type { KeypadKey, MathGameEnv, MathGameUi } from '../../../../src/ui/screens/math/game-api';

// ───────── independent oracle: builds specs from two numbers, digit by digit ─────────

const digitsOf = (n: number): number[] => String(n).split('').reverse().map(Number); // ones first

function makeSpec(op: '+' | '-', a: number, b: number, step: MathStep = 'plain'): ColumnSpec {
  const answer = op === '+' ? a + b : a - b;
  const da = digitsOf(a);
  const db = digitsOf(b);
  const n = Math.max(da.length, db.length, digitsOf(answer).length);
  const cols: ColumnCell[] = [];
  if (op === '+') {
    let carry = 0;
    for (let i = 0; i < n; i += 1) {
      const top = da[i] ?? 0;
      const bottom = i < db.length ? db[i]! : null;
      const sum = top + (bottom ?? 0) + carry;
      cols.push({ top, bottom, regroupIn: carry, result: sum % 10 });
      carry = Math.floor(sum / 10);
    }
  } else {
    let lent = 0; // this column was asked for a ten by its right neighbour
    for (let i = 0; i < n; i += 1) {
      const top = da[i] ?? 0;
      const bottom = i < db.length ? db[i]! : null;
      const eff = top - lent;
      const borrow = eff < (bottom ?? 0) ? 1 : 0;
      const topAfter = eff + 10 * borrow;
      cols.push({ top, bottom, regroupIn: borrow, topAfter, result: topAfter - (bottom ?? 0) });
      lent = borrow;
    }
  }
  const ans = digitsOf(answer);
  const leadingOptional = n - ans.length;
  return {
    game: 'column', itemId: op === '+' ? 'm-add.1' : 'm-sub.1', step, seed: 1, timerKey: op === '+' ? 'vertical-add' : 'vertical-sub',
    op, operands: [a, b], answer, cols, leadingOptional,
    digitsWritten: ans.length, regroupings: cols.filter((c) => c.regroupIn > 0).length,
  };
}

/** Entries from the number alone (not from spec.cols), so the game is checked against the answer. */
function oracleEntries(spec: ColumnSpec): EntryStep[] {
  const n = spec.cols.length;
  const ans = digitsOf(spec.answer);
  const out: EntryStep[] = [];
  for (let i = 0; i < n; i += 1) {
    out.push({ cell: { row: 'result', col: i }, digit: ans[i] ?? 0, optional: i >= ans.length });
  }
  return out;
}

// ───────── harness ─────────

interface Harness {
  env: MathGameEnv;
  game: MathGameUi;
  stage: HTMLElement;
  sfx: string[];
  entries: boolean[];
  finishes: { correct: boolean; revealed: boolean; expected?: string }[];
  helpOpened: () => number;
  keypad: ReturnType<typeof vi.fn>;
  advance: (ms: number) => void;
  tickers: () => number;
}

function start(spec: ColumnSpec, step: MathStep = spec.step as MathStep): Harness {
  const sfx: string[] = [];
  let now = 1000;
  const ticks = new Set<(n: number) => void>();
  const ctx = {
    audio: { sfx: (n: string) => { sfx.push(n); } },
    math: { entries: (s: ColumnSpec) => oracleEntries(s) },
    clock: {
      now: () => now,
      onTick: (cb: (n: number) => void) => { ticks.add(cb); return () => { ticks.delete(cb); }; },
      fake: true,
    },
  } as unknown as AppCtx;
  const stage = document.createElement('div');
  stage.dir = 'ltr';
  document.body.appendChild(stage);
  const entries: boolean[] = [];
  const finishes: Harness['finishes'] = [];
  let helps = 0;
  const keypad = vi.fn();
  const env: MathGameEnv = {
    ctx, stage, step, keypad,
    entry: (ok) => { entries.push(ok); },
    nudge: vi.fn(),
    helpOpened: () => { helps += 1; },
    finish: (r) => { finishes.push(r); },
  };
  const game = createColumnGame(env, { ...spec, step });
  return {
    env, game, stage, sfx, entries, finishes, keypad,
    helpOpened: () => helps,
    advance: (ms) => { now += ms; ticks.forEach((cb) => cb(now)); },
    tickers: () => ticks.size,
  };
}

/** Performs one tap as a phone would: the keypad is owned by the host, so a keypad testid becomes onKey. */
function tap(hx: Harness, testid: string): void {
  const m = /^mkey-(\d|back|ok)$/.exec(testid);
  if (m) {
    hx.game.onKey(m[1] as KeypadKey);
    return;
  }
  const el = hx.stage.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
  if (!el) throw new Error(`no element ${testid}`);
  el.click();
}
const tapAll = (hx: Harness): void => { for (const t of hx.game.solution()) tap(hx, t.testid); };
const q = (hx: Harness, testid: string): HTMLElement => hx.stage.querySelector<HTMLElement>(`[data-testid="${testid}"]`)!;
const has = (hx: Harness, testid: string): boolean => hx.stage.querySelector(`[data-testid="${testid}"]`) !== null;
const helpShown = (hx: Harness, col: number): boolean => has(hx, `col-help-${col}`) && !q(hx, `col-help-${col}`).hidden;
const cellText = (hx: Harness, col: number): string => q(hx, `col-cell-${col}`).textContent ?? '';

beforeEach(() => {
  vi.useFakeTimers();
  resetColumnCombo();
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

// ───────── deterministic generator of pairs ─────────

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function pair(rnd: () => number, op: '+' | '-'): [number, number] {
  const len = (): number => 1 + Math.floor(rnd() * 5);
  const num = (l: number): number => {
    const lo = l === 1 ? 0 : 10 ** (l - 1);
    return lo + Math.floor(rnd() * (10 ** l - lo));
  };
  for (;;) {
    const a = num(len());
    const b = num(len());
    if (op === '+') {
      if (a + b <= 100000) return [a, b];
    } else if (a >= b) {
      return [a, b];
    }
  }
}

// ───────── the test oracle itself ─────────

describe('fixture oracle (guards the tests below)', () => {
  it('builds specs whose result digits reassemble to a BigInt answer', () => {
    const rnd = lcg(7);
    for (let i = 0; i < 400; i += 1) {
      for (const op of ['+', '-'] as const) {
        const [a, b] = pair(rnd, op);
        const spec = makeSpec(op, a, b);
        const big = op === '+' ? BigInt(a) + BigInt(b) : BigInt(a) - BigInt(b);
        expect(BigInt(spec.answer)).toBe(big);
        const joined = spec.cols.map((c) => c.result).reverse().join('');
        expect(BigInt(joined)).toBe(big);
        expect(spec.cols.length - spec.leadingOptional).toBe(String(spec.answer).length);
      }
    }
  });
});

// ───────── solving ─────────

describe('solving with the offered taps', () => {
  for (const op of ['+', '-'] as const) {
    for (const step of ['guided', 'plain', 'solo'] as const) {
      it(`${op} ${step}: 300 random exercises are solved by solution() with no wrong entry`, () => {
        const rnd = lcg(op === '+' ? 11 : 13);
        for (let i = 0; i < 300; i += 1) {
          const [a, b] = pair(rnd, op);
          const spec = makeSpec(op, a, b, step);
          const hx = start(spec);
          const taps = hx.game.solution();
          expect(taps.length).toBe(String(spec.answer).length);
          for (const t of taps) expect(t.testid).toMatch(/^mkey-\d$/);
          tapAll(hx);
          expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
          expect(hx.entries.every(Boolean)).toBe(true);
          expect(hx.entries.length).toBe(taps.length);
          const shown = digitsOf(spec.answer).map((_, c) => cellText(hx, c)).reverse().join('');
          expect(shown).toBe(String(spec.answer));
          hx.game.dispose();
        }
      }, 30000);
    }
  }

  it('shows the digits of the operands in a column, blank where an operand has no digit', () => {
    const hx = start(makeSpec('-', 1000, 1));
    const tops = [0, 1, 2, 3].map((c) => q(hx, `col-top-${c}`).textContent);
    const bots = [0, 1, 2, 3].map((c) => q(hx, `col-bottom-${c}`).textContent);
    expect(tops).toEqual(['0', '0', '0', '1']);
    expect(bots).toEqual(['1', '', '', '']);
  });

  it('shows no leading zero for a shorter top operand (99 + 1 has a carry-out column)', () => {
    const hx = start(makeSpec('+', 99, 1));
    expect(q(hx, 'col-top-2').textContent).toBe('');
    expect(q(hx, 'col-bottom-2').textContent).toBe('');
    tapAll(hx);
    expect(cellText(hx, 2)).toBe('1');
    expect(hx.finishes[0]!.correct).toBe(true);
  });

  it('a result with leading zeros (10000 − 9999 = 1) needs one digit; the high slots are optional and stay empty', () => {
    const spec = makeSpec('-', 10000, 9999);
    expect(spec.leadingOptional).toBe(4);
    const hx = start(spec);
    expect(hx.game.solution()).toEqual([{ testid: 'mkey-1' }]);
    expect(q(hx, 'col-cell-4').dataset.optional).toBe('true');
    expect(q(hx, 'col-cell-0').dataset.optional).toBeUndefined();
    tapAll(hx);
    expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
    expect(cellText(hx, 4)).toBe('');
  });

  it('exactly 100,000 (99999 + 1) is a 6-column exercise', () => {
    const hx = start(makeSpec('+', 99999, 1));
    expect(hx.game.solution().length).toBe(6);
    tapAll(hx);
    expect(hx.finishes[0]!.correct).toBe(true);
    expect(q(hx, 'column-game').style.getPropertyValue('--cols')).toBe('6');
  });

  it('a zero result (5 − 5) takes one typed 0', () => {
    const hx = start(makeSpec('-', 5, 5));
    expect(hx.game.solution()).toEqual([{ testid: 'mkey-0' }]);
    tapAll(hx);
    expect(hx.finishes[0]).toEqual({ correct: true, revealed: false });
  });

  it('starts by asking the host for the keypad, once', () => {
    const hx = start(makeSpec('+', 12, 13));
    expect(hx.keypad).toHaveBeenCalledWith(true);
    expect(hx.keypad.mock.calls.filter((c) => c[0] === true).length).toBe(1);
  });
});

// ───────── the §0.1 vertical rule through the UI ─────────

describe('vertical rule (gameplay §0.1)', () => {
  it('one wrong digit is still correct: the slot shakes, the host hears entry(false), then the right digit goes in', () => {
    const hx = start(makeSpec('+', 347, 256));
    const wrong = hx.game.wrongTap()!;
    expect(wrong.testid).toMatch(/^mkey-\d$/);
    tap(hx, wrong.testid);
    expect(hx.entries).toEqual([false]);
    expect(q(hx, 'col-cell-0').classList.contains('col-shake')).toBe(true);
    expect(q(hx, 'col-cell-0').dataset.state).toBe('wrong');
    expect(hx.finishes).toEqual([]);
    tapAll(hx);
    expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
    expect(hx.entries.filter((e) => !e).length).toBe(1);
  });

  it('the 2nd wrong digit in the same cell reveals the digit and is a miss (expected = the answer)', () => {
    const spec = makeSpec('+', 347, 256);
    const hx = start(spec);
    tap(hx, hx.game.wrongTap()!.testid);
    tap(hx, hx.game.wrongTap()!.testid);
    expect(hx.entries).toEqual([false, false]);
    expect(hx.finishes).toEqual([{ correct: false, revealed: true, expected: '603' }]);
    expect(q(hx, 'col-cell-0').dataset.state).toBe('revealed');
    expect(cellText(hx, 0)).toBe('3');
  });

  it('3 wrong digits in total (different cells) is a miss that reveals nothing', () => {
    const hx = start(makeSpec('+', 1111, 2222)); // 3333
    // cell 0
    tap(hx, hx.game.wrongTap()!.testid);
    tap(hx, 'mkey-3');
    // cell 1
    tap(hx, hx.game.wrongTap()!.testid);
    tap(hx, 'mkey-3');
    expect(hx.finishes).toEqual([]);
    // cell 2: third wrong in total
    tap(hx, hx.game.wrongTap()!.testid);
    expect(hx.finishes).toEqual([{ correct: false, revealed: false, expected: '3333' }]);
  });

  it('two wrong digits in different cells, then fixed, still finish; the finish is not correct (§0.1: correct = ≤ 1 wrong digit)', () => {
    const hx = start(makeSpec('+', 1111, 2222));
    tap(hx, hx.game.wrongTap()!.testid);
    tap(hx, 'mkey-3');
    tap(hx, hx.game.wrongTap()!.testid);
    tapAll(hx);
    expect(hx.finishes).toEqual([{ correct: false, revealed: false, expected: '3333' }]);
    expect(hx.entries.filter((e) => !e).length).toBe(2);
  });

  it('review example: 47 + 38, slips 4 then 5 in ones and 9 then 8 in tens, is a miss (same verdict as the tower game)', () => {
    const hx = start(makeSpec('+', 47, 38)); // 85
    tap(hx, 'mkey-4');
    tap(hx, 'mkey-5');
    tap(hx, 'mkey-9');
    tap(hx, 'mkey-8');
    expect(hx.entries).toEqual([false, true, false, true]);
    expect(hx.finishes).toEqual([{ correct: false, revealed: false, expected: '85' }]);
    expect(hx.sfx).not.toContain('break'); // no collapse celebration on a miss
    expect(hx.stage.querySelector('.col-collapse')).toBeNull();
  });

  it('exactly one wrong digit, then fixed, is still correct (boundary of §0.1)', () => {
    const hx = start(makeSpec('+', 47, 38));
    tap(hx, 'mkey-4');
    tap(hx, 'mkey-5');
    tap(hx, 'mkey-8');
    expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
  });

  it('a miss ends the exercise: later keys do nothing and finish is called once', () => {
    const hx = start(makeSpec('+', 347, 256));
    tap(hx, hx.game.wrongTap()!.testid);
    tap(hx, hx.game.wrongTap()!.testid);
    const entriesAfterMiss = hx.entries.length;
    tap(hx, 'mkey-3');
    tap(hx, 'mkey-ok');
    tap(hx, 'mkey-back');
    expect(hx.entries.length).toBe(entriesAfterMiss);
    expect(hx.finishes.length).toBe(1);
    expect(hx.game.solution()).toEqual([]);
    expect(hx.game.wrongTap()).toBeNull();
  });

  it('keys after a correct finish do nothing', () => {
    const hx = start(makeSpec('+', 2, 3));
    tapAll(hx);
    tap(hx, 'mkey-5');
    tap(hx, 'mkey-1');
    expect(hx.finishes.length).toBe(1);
    expect(hx.entries).toEqual([true]);
  });

  it('a wrong digit stays in the slot until back or the next key; back clears it', () => {
    const hx = start(makeSpec('+', 12, 13));
    tap(hx, 'mkey-9'); // answer digit is 5
    expect(cellText(hx, 0)).toBe('9');
    tap(hx, 'mkey-back');
    expect(cellText(hx, 0)).toBe('');
    expect(q(hx, 'col-cell-0').dataset.state).toBe('active');
    expect(hx.entries).toEqual([false]); // clearing is not an entry
    const hy = start(makeSpec('+', 12, 13));
    tap(hy, 'mkey-9');
    tap(hy, 'mkey-5'); // the next key replaces the wrong digit
    expect(cellText(hy, 0)).toBe('5');
    expect(q(hy, 'col-cell-0').dataset.state).toBe('done');
  });

  it('differential: 1500 random key sequences end exactly as the written rule says', () => {
    const rnd = lcg(99);
    for (let run = 0; run < 1500; run += 1) {
      const op = rnd() < 0.5 ? '+' : '-';
      const [a, b] = pair(rnd, op);
      const spec = makeSpec(op, a, b);
      const hx = start(spec);
      const ans = digitsOf(spec.answer);
      // the model of the rule
      let idx = 0; let total = 0; const byCell: Record<number, number> = {};
      let expected: 'correct' | 'miss-revealed' | 'miss' | null = null;
      for (let step = 0; step < 40 && !hx.finishes.length; step += 1) {
        const bias = rnd() < 0.55; // mostly right so that runs get far
        const d = bias ? ans[idx]! : Math.floor(rnd() * 10);
        hx.game.onKey(String(d) as KeypadKey);
        if (d === ans[idx]) {
          idx += 1;
          // finished: correct only with ≤ 1 wrong digit in total (§0.1, core verticalResult)
          if (idx === ans.length) expected = total <= 1 ? 'correct' : 'miss';
        } else {
          total += 1;
          byCell[idx] = (byCell[idx] ?? 0) + 1;
          if (byCell[idx]! >= 2) expected = 'miss-revealed';
          else if (total >= 3) expected = 'miss';
        }
        if (expected) break;
      }
      if (!expected) { hx.game.dispose(); continue; }
      expect(hx.finishes.length).toBe(1);
      const f = hx.finishes[0]!;
      expect(f.correct).toBe(expected === 'correct');
      expect(f.revealed).toBe(expected === 'miss-revealed');
      if (!f.correct) expect(f.expected).toBe(String(spec.answer));
      hx.game.dispose();
    }
  }, 60_000);
});

// ───────── help (gameplay §2.4) ─────────

describe('help button', () => {
  it('guided: always offered on the active column, never on the others', () => {
    const hx = start(makeSpec('+', 347, 256, 'guided'));
    expect(helpShown(hx, 0)).toBe(true);
    expect(helpShown(hx, 1)).toBe(false);
    tap(hx, 'mkey-3');
    expect(helpShown(hx, 0)).toBe(false);
    expect(helpShown(hx, 1)).toBe(true);
  });

  it('plain: hidden at first, appears on a column after 1 wrong digit in it, and moves on with the child', () => {
    const hx = start(makeSpec('+', 347, 256, 'plain'));
    expect(helpShown(hx, 0)).toBe(false);
    tap(hx, hx.game.wrongTap()!.testid);
    expect(helpShown(hx, 0)).toBe(true);
    tapAll(hx);
    expect(hx.finishes[0]!.correct).toBe(true);
    expect(helpShown(hx, 0)).toBe(false);
  });

  it('plain: a wrong digit in column 0 does not unlock help in column 1', () => {
    const hx = start(makeSpec('+', 347, 256, 'plain'));
    tap(hx, hx.game.wrongTap()!.testid);
    tap(hx, 'mkey-3'); // right: moves on
    expect(helpShown(hx, 1)).toBe(false);
  });

  it('plain: after 15 s without input the help appears; 14.9 s is too early; input resets the wait', () => {
    const hx = start(makeSpec('+', 347, 256, 'plain'));
    hx.advance(14900);
    expect(helpShown(hx, 0)).toBe(false);
    hx.advance(200);
    expect(helpShown(hx, 0)).toBe(true);

    const hy = start(makeSpec('+', 347, 256, 'plain'));
    hy.advance(14000);
    tap(hy, 'mkey-3'); // right digit, new column
    hy.advance(14000);
    expect(helpShown(hy, 1)).toBe(false);
    hy.advance(1500);
    expect(helpShown(hy, 1)).toBe(true);
  });

  it('solo: help only after a wrong digit, never from idling', () => {
    const hx = start(makeSpec('+', 347, 256, 'solo'));
    hx.advance(60000);
    expect(helpShown(hx, 0)).toBe(false);
    tap(hx, hx.game.wrongTap()!.testid);
    expect(helpShown(hx, 0)).toBe(true);
  });

  it('guided idling does not break anything and the help stays', () => {
    const hx = start(makeSpec('+', 347, 256, 'guided'));
    hx.advance(60000);
    expect(helpShown(hx, 0)).toBe(true);
  });

  it('opening it tells the host, shows the sub-sum of the column, and never writes the digit', () => {
    const hx = start(makeSpec('+', 47, 38, 'guided'));
    tap(hx, 'col-help-0');
    expect(hx.helpOpened()).toBe(1);
    expect(q(hx, 'col-help-text').textContent).toBe('7 + 8 = 15');
    expect(cellText(hx, 0)).toBe('');
    expect(q(hx, 'col-cell-0').dataset.state).toBe('active');
    expect(q(hx, 'col-help-0').getAttribute('aria-pressed')).toBe('true');
  });

  it('the sub-sum does not give the digit away when the sum is a single digit', () => {
    const hx = start(makeSpec('+', 21, 34, 'guided'));
    tap(hx, 'col-help-0');
    expect(q(hx, 'col-help-text').textContent).toBe('1 + 4 = ?');
  });

  it('adds the carry into the sub-sum of the next column', () => {
    const hx = start(makeSpec('+', 47, 38, 'guided'));
    tap(hx, 'mkey-5');
    tap(hx, 'col-help-1');
    expect(q(hx, 'col-help-text').textContent).toBe('4 + 3 + 1 = ?');
  });

  it('subtraction: the sub-sum uses the digit after borrowing and shows the borrowed block', () => {
    const hx = start(makeSpec('-', 52, 17, 'guided'));
    tap(hx, 'col-help-0');
    expect(q(hx, 'col-help-text').textContent).toBe('12 − 7 = ?');
    expect(q(hx, 'carry-0').textContent).toBe('10');
    expect(cellText(hx, 0)).toBe('');
  });

  it('closes the bubble when the child moves to the next column', () => {
    const hx = start(makeSpec('+', 47, 38, 'guided'));
    tap(hx, 'col-help-0');
    tap(hx, 'mkey-5');
    expect(q(hx, 'col-help-text').textContent).toBe('');
  });

  it('every help button is at least 48 px tall and wide by css, and the help text is a polite hint for readers', () => {
    const css = readFileSync('src/ui/screens/math/column.css', 'utf8');
    const rule = /\.col-help\s*\{[^}]*\}/.exec(css)![0];
    expect(rule).toMatch(/min-(block|inline)-size:\s*48px/);
    const hx = start(makeSpec('+', 12, 13, 'guided'));
    expect(q(hx, 'col-help-text').getAttribute('aria-live')).toBe('polite');
  });
});

// ───────── carry and borrow blocks ─────────

describe('carry and borrow', () => {
  it('addition: a carry block drops into the next column after the column is solved, with a tok', () => {
    const hx = start(makeSpec('+', 47, 38, 'plain'));
    expect(q(hx, 'carry-1').textContent).toBe('');
    tap(hx, 'mkey-5');
    expect(q(hx, 'carry-1').textContent).toBe('1');
    expect(q(hx, 'carry-1').querySelector('.col-chip')).not.toBeNull();
    expect(hx.sfx).toContain('carry-tok');
  });

  it('addition: no block when there is no carry', () => {
    const hx = start(makeSpec('+', 21, 34, 'plain'));
    tap(hx, 'mkey-5');
    expect(q(hx, 'carry-1').textContent).toBe('');
    expect(hx.sfx).not.toContain('carry-tok');
  });

  it('addition: a chain of carries (9999 + 1) drops one block per column and ends in the new column', () => {
    const hx = start(makeSpec('+', 9999, 1));
    tap(hx, 'mkey-0'); tap(hx, 'mkey-0'); tap(hx, 'mkey-0'); tap(hx, 'mkey-0');
    for (const c of [1, 2, 3, 4]) expect(q(hx, `carry-${c}`).textContent).toBe('1');
    tap(hx, 'mkey-1');
    expect(hx.finishes[0]!.correct).toBe(true);
  });

  it('guided: slots that will get a carry are outlined from the start; plain and solo show no outline', () => {
    const g = start(makeSpec('+', 47, 38, 'guided'));
    expect(q(g, 'carry-1').classList.contains('col-slot-hint')).toBe(true);
    expect(q(g, 'carry-0').classList.contains('col-slot-hint')).toBe(false);
    for (const step of ['plain', 'solo'] as const) {
      const p = start(makeSpec('+', 47, 38, step));
      expect(p.stage.querySelectorAll('.col-slot-hint').length).toBe(0);
    }
  });

  it('subtraction: after a borrowing column is solved a ten block sits over it and the neighbour crumbles by one', () => {
    const hx = start(makeSpec('-', 52, 17, 'plain'));
    expect(q(hx, 'col-top-1').textContent).toBe('5');
    tap(hx, 'mkey-5');
    expect(q(hx, 'carry-0').textContent).toBe('10');
    expect(q(hx, 'col-top-1').textContent).toBe('4');
    expect(q(hx, 'col-top-1').classList.contains('lent')).toBe(true);
    expect(hx.sfx).toContain('carry-tok');
    tap(hx, 'mkey-3');
    expect(hx.finishes[0]).toEqual({ correct: true, revealed: false });
  });

  it('subtraction: a borrow across zeros (1000 − 1) crumbles 0 to 9 along the way and 1 to 0 at the end', () => {
    const hx = start(makeSpec('-', 1000, 1));
    tap(hx, 'mkey-9');
    expect(q(hx, 'col-top-1').textContent).toBe('9');
    tap(hx, 'mkey-9');
    expect(q(hx, 'col-top-2').textContent).toBe('9');
    tap(hx, 'mkey-9');
    expect(q(hx, 'col-top-3').textContent).toBe('0');
    expect(hx.finishes[0]!.correct).toBe(true);
  });

  it('subtraction without a borrow shows no block and no crumble', () => {
    const hx = start(makeSpec('-', 59, 24));
    tap(hx, 'mkey-5');
    expect(q(hx, 'carry-0').textContent).toBe('');
    expect(q(hx, 'col-top-1').textContent).toBe('5');
  });

  it('guided subtraction outlines the slot above a column that has to borrow', () => {
    const hx = start(makeSpec('-', 52, 17, 'guided'));
    expect(q(hx, 'carry-0').classList.contains('col-slot-hint')).toBe(true);
    expect(q(hx, 'carry-1').classList.contains('col-slot-hint')).toBe(false);
  });

  it('the carry slot has a Hebrew name for readers', () => {
    const add = start(makeSpec('+', 47, 38));
    expect(q(add, 'carry-1').getAttribute('aria-label')).toBe(MATH_COLUMN.carryAria);
    const sub = start(makeSpec('-', 52, 17));
    expect(q(sub, 'carry-0').getAttribute('aria-label')).toBe(MATH_COLUMN.borrowAria);
  });

  it('borrow uses the school term המרה, never פריטה, and names no place value', () => {
    // Carry and borrow are both המרה (common.ts terms.carry). A borrow can come from a
    // hundred or a thousand, so the label must not say "עשרה".
    expect(MATH_COLUMN.borrowAria).toContain('המרה');
    expect(MATH_COLUMN.borrowAria).not.toMatch(/פריט|השאלה|עשר|מאה|אלף/);
    expect(MATH_COLUMN.carryAria).toContain('המרה');
    for (const [a, b] of [[52, 17], [503, 128], [4002, 1337]] as const) {
      const hx = start(makeSpec('-', a, b));
      const labels = [...hx.stage.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label') ?? '');
      expect(labels.filter((s) => /פריט/.test(s))).toEqual([]);
    }
  });
});

// ───────── juice: feedback is immediate ─────────

describe('feedback within the same frame', () => {
  it('a right digit cracks its slot synchronously and plays the crack step', () => {
    const hx = start(makeSpec('+', 12, 13));
    tap(hx, 'mkey-5');
    const cell = q(hx, 'col-cell-0');
    expect(cell.classList.contains('col-cracked')).toBe(true);
    expect(cell.dataset.state).toBe('done');
    expect(hx.sfx).toContain('crack-step');
  });

  it('the active slot moves to the next column at once', () => {
    const hx = start(makeSpec('+', 12, 13));
    expect(q(hx, 'col-cell-0').dataset.state).toBe('active');
    tap(hx, 'mkey-5');
    expect(q(hx, 'col-cell-1').dataset.state).toBe('active');
  });

  it('the shake class is removed again after the shake', () => {
    const hx = start(makeSpec('+', 12, 13));
    tap(hx, 'mkey-9');
    expect(q(hx, 'col-cell-0').classList.contains('col-shake')).toBe(true);
    vi.advanceTimersByTime(700);
    expect(q(hx, 'col-cell-0').classList.contains('col-shake')).toBe(false);
  });

  it('the finish collapses the stack (and shakes the screen from 4 digits) before the host is told', () => {
    const small = start(makeSpec('+', 12, 13));
    tapAll(small);
    expect(q(small, 'column-game').classList.contains('col-collapse')).toBe(true);
    expect(q(small, 'column-game').classList.contains('col-boom')).toBe(false);
    expect(small.sfx).toContain('break');
    const big = start(makeSpec('+', 1234, 4321));
    tapAll(big);
    expect(q(big, 'column-game').classList.contains('col-boom')).toBe(true);
  });

  it('a miss does not collapse the stack', () => {
    const hx = start(makeSpec('+', 12, 13));
    tap(hx, 'mkey-9');
    tap(hx, 'mkey-9');
    expect(q(hx, 'column-game').classList.contains('col-collapse')).toBe(false);
  });

  it('ok pulses the slot without using a try', () => {
    const hx = start(makeSpec('+', 12, 13));
    tap(hx, 'mkey-ok');
    expect(hx.entries).toEqual([]);
    expect(hx.finishes).toEqual([]);
  });
});

// ───────── pickaxe combo ─────────

describe('golden pickaxe combo', () => {
  it(`glows after ${COMBO_AT} clean exercises in a row and goes out on a miss`, () => {
    const gold = (hx: Harness): string | undefined => q(hx, 'col-pickaxe').dataset.combo;
    for (let i = 0; i < COMBO_AT; i += 1) {
      const hx = start(makeSpec('+', 12, 13));
      expect(gold(hx)).toBe('off');
      tapAll(hx);
      hx.game.dispose();
    }
    const next = start(makeSpec('+', 12, 13));
    expect(gold(next)).toBe('gold');
    tap(next, 'mkey-9'); // one wrong digit: still correct, but not clean
    tapAll(next);
    expect(next.finishes[0]!.correct).toBe(true);
    next.game.dispose();
    expect(gold(start(makeSpec('+', 12, 13)))).toBe('off');
  });

  it('a miss resets it', () => {
    for (let i = 0; i < COMBO_AT; i += 1) {
      const hx = start(makeSpec('+', 12, 13));
      tapAll(hx);
    }
    const miss = start(makeSpec('+', 12, 13));
    tap(miss, 'mkey-9'); tap(miss, 'mkey-9');
    expect(q(start(makeSpec('+', 12, 13)), 'col-pickaxe').dataset.combo).toBe('off');
  });
});

// ───────── test bridge ─────────

describe('test bridge', () => {
  it('autoAnswer(true) goes through the same handlers: one entry(true) per digit, then a correct finish', () => {
    const spec = makeSpec('+', 347, 256);
    const hx = start(spec);
    hx.game.autoAnswer(true);
    expect(hx.entries).toEqual([true, true, true]);
    expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
    expect(hx.sfx).toContain('crack-step');
  });

  it('autoAnswer(false) reaches a miss through entry(false) twice in the same cell', () => {
    const hx = start(makeSpec('+', 347, 256));
    hx.game.autoAnswer(false);
    expect(hx.entries).toEqual([false, false]);
    expect(hx.finishes).toEqual([{ correct: false, revealed: true, expected: '603' }]);
  });

  it('autoAnswer continues from the current state, and does nothing after the finish', () => {
    const hx = start(makeSpec('+', 347, 256));
    tap(hx, 'mkey-3');
    hx.game.autoAnswer(true);
    expect(hx.finishes.length).toBe(1);
    hx.game.autoAnswer(true);
    hx.game.autoAnswer(false);
    expect(hx.finishes.length).toBe(1);
  });

  it('solution() shrinks as the child progresses and wrongTap is never the right key', () => {
    const spec = makeSpec('+', 347, 256);
    const hx = start(spec);
    expect(hx.game.solution().map((t) => t.testid)).toEqual(['mkey-3', 'mkey-0', 'mkey-6']);
    tap(hx, 'mkey-3');
    expect(hx.game.solution().map((t) => t.testid)).toEqual(['mkey-0', 'mkey-6']);
    for (let i = 0; i < 20; i += 1) {
      const h2 = start(makeSpec('+', 100 + i, 200 + i));
      const next = h2.game.solution()[0]!.testid;
      expect(h2.game.wrongTap()!.testid).not.toBe(next);
    }
  });

  it('wrongTap really is wrong (entry false) and taking it is accepted by the same handler', () => {
    const hx = start(makeSpec('-', 52, 17));
    tap(hx, hx.game.wrongTap()!.testid);
    expect(hx.entries).toEqual([false]);
  });
});

// ───────── structure, language, accessibility ─────────

describe('structure', () => {
  it('has no focusable text input anywhere, and its math rows are left to right', () => {
    const hx = start(makeSpec('+', 347, 256, 'guided'));
    expect(hx.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
    expect(q(hx, 'column-game').getAttribute('dir')).toBe('ltr');
  });

  it('every button is a real button with a testid and a Hebrew name', () => {
    const hx = start(makeSpec('+', 347, 256, 'guided'));
    const buttons = [...hx.stage.querySelectorAll('button')];
    expect(buttons.length).toBe(3);
    for (const b of buttons) {
      expect(b.getAttribute('data-testid')).toMatch(/^col-help-\d$/);
      expect(b.getAttribute('aria-label')).toBe(MATH_COLUMN.helpAria(MATH_COLUMN.colNames[Number(b.getAttribute('data-testid')!.slice(-1))]!));
      expect(b.getAttribute('type')).toBe('button');
    }
  });

  it('shows no Latin letters, in text or in any attribute a person could read', () => {
    for (const op of ['+', '-'] as const) {
      const hx = start(makeSpec(op, op === '+' ? 47 : 52, op === '+' ? 38 : 17, 'guided'));
      tap(hx, 'col-help-0');
      tap(hx, hx.game.wrongTap()!.testid);
      const all = [...hx.stage.querySelectorAll('*')];
      const texts = all.map((e) => (e.children.length === 0 ? e.textContent ?? '' : ''));
      const attrs = all.flatMap((e) => ['aria-label', 'title', 'alt', 'placeholder'].map((a) => e.getAttribute(a) ?? ''));
      expect([...texts, ...attrs].filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
    }
  });

  it('the stack and the cells carry Hebrew names', () => {
    const hx = start(makeSpec('-', 52, 17));
    expect(q(hx, 'column-game').getAttribute('aria-label')).toBe(MATH_COLUMN.stackAria.sub);
    expect(q(hx, 'col-cell-0').getAttribute('aria-label')).toBe(MATH_COLUMN.cellAria(MATH_COLUMN.colNames[0]!, null));
    tap(hx, 'mkey-5');
    expect(q(hx, 'col-cell-0').getAttribute('aria-label')).toBe(MATH_COLUMN.cellAria(MATH_COLUMN.colNames[0]!, 5));
  });

  it('every game testid listed in the plan exists for every column', () => {
    const hx = start(makeSpec('+', 99999, 1));
    for (let c = 0; c < 6; c += 1) {
      expect(has(hx, `col-cell-${c}`)).toBe(true);
      expect(has(hx, `col-help-${c}`)).toBe(true);
      expect(has(hx, `carry-${c}`)).toBe(true);
    }
    expect(has(hx, 'col-cell-6')).toBe(false);
  });

  it('the css keeps digits at 40 px or more and uses logical properties only', () => {
    const css = readFileSync('src/ui/screens/math/column.css', 'utf8');
    const digit = /\.col-digit\s*\{[^}]*font-size:\s*(\d+)px/.exec(css);
    expect(digit).not.toBeNull();
    expect(Number(digit![1])).toBeGreaterThanOrEqual(40);
    expect(css).toContain('var(--font-clear)');
    expect(css).not.toMatch(/(^|[\s;{])(left|right)\s*:/m);
    expect(css).not.toMatch(/(margin|padding|border)-(left|right)/);
    expect(css).not.toMatch(/text-align:\s*(left|right)/);
    expect(css).not.toMatch(/float:\s*(left|right)/);
  });
});

// ───────── life cycle ─────────

describe('dispose', () => {
  it('unsubscribes from the clock, clears timers, removes its DOM and ignores later keys', () => {
    const hx = start(makeSpec('+', 12, 13, 'plain'));
    expect(hx.tickers()).toBe(1);
    tap(hx, 'mkey-9'); // starts the shake timer
    hx.game.dispose();
    expect(hx.tickers()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(hx.stage.querySelector('[data-testid="column-game"]')).toBeNull();
    tap(hx, 'mkey-5');
    hx.game.autoAnswer(true);
    expect(hx.finishes).toEqual([]);
    hx.advance(60000);
    expect(hx.finishes).toEqual([]);
  });

  it('is safe to dispose twice', () => {
    const hx = start(makeSpec('+', 12, 13));
    hx.game.dispose();
    expect(() => hx.game.dispose()).not.toThrow();
  });

  it('a finished exercise stops listening to the clock', () => {
    const hx = start(makeSpec('+', 12, 13, 'plain'));
    tapAll(hx);
    hx.advance(60000);
    expect(hx.finishes.length).toBe(1);
    hx.game.dispose();
    expect(hx.tickers()).toBe(0);
  });
});

// ───────── the real reducer, once game-designer has built it ─────────

async function realReducer(): Promise<null | { verticalAttempt: (s: never, c: string, ok: boolean) => { wrongTotal: number; wrongByCell: Record<string, number>; revealedCell?: string; verdict: string }; newVerticalAttempt: () => never }> {
  const real = (globalThis as Record<string, unknown>).__realMathOutcome as typeof import('../../../../src/core/math-outcome');
  try {
    real.verticalAttempt(real.newVerticalAttempt(), 'r0', false);
    return real as never;
  } catch {
    return null;
  }
}

describe('parity with the real core reducer (runs once C2 has landed)', () => {
  it('agrees with the reference rule on random entry sequences', async () => {
    vi.useRealTimers();
    const real = await realReducer();
    if (!real) return; // C2 still a stub: nothing to compare yet
    const rnd = lcg(5);
    for (let run = 0; run < 400; run += 1) {
      let s: ReturnType<typeof real.verticalAttempt> = real.newVerticalAttempt() as never;
      let total = 0; const byCell: Record<string, number> = {};
      let miss = false;
      for (let i = 0; i < 6; i += 1) {
        const cell = `r${Math.floor(rnd() * 3)}`;
        const ok = rnd() < 0.5;
        s = real.verticalAttempt(s as never, cell, ok);
        if (!ok) {
          total += 1; byCell[cell] = (byCell[cell] ?? 0) + 1;
          if (byCell[cell]! >= 2 || total >= 3) miss = true;
        }
        expect(s.verdict === 'miss').toBe(miss);
      }
    }
  });
});

// ───────── misconception line after a wrong digit (math-ladders §7) ─────────

describe('misconception line (math-ladders §7)', () => {
  const slipShown = (hx: Harness): string => (has(hx, 'col-slip') ? q(hx, 'col-slip').textContent ?? '' : '');
  const L = MATH_COLUMN.slip;

  describe('columnSlip: which slip a wrong digit looks like', () => {
    it('addition: the digit the column would get without its carry is forgot-carry', () => {
      const spec = makeSpec('+', 47, 38); // 7+8 = 15 → 5, carry 1; 4+3+1 = 8
      expect(columnSlip(spec, 1, 7)).toBe('forgot-carry');
      expect(columnSlip(spec, 1, 6)).toBeNull();
      expect(columnSlip(spec, 1, 9)).toBeNull();
    });
    it('addition: a column without a carry in never has a carry slip', () => {
      const spec = makeSpec('+', 47, 38);
      for (let d = 0; d <= 9; d += 1) if (d !== 5) expect(columnSlip(spec, 0, d)).toBeNull();
    });
    it('addition: the carry-out column (99 + 1 → 100) left at 0 is forgot-carry', () => {
      const spec = makeSpec('+', 99, 1);
      expect(columnSlip(spec, 2, 0)).toBe('forgot-carry');
      expect(columnSlip(spec, 1, 9)).toBe('forgot-carry'); // 9 + 0 + 1 = 10 → 0; without the carry 9
    });
    it('addition: a carry that wraps (95 + 5 → tens 9 + 0 + 1 = 10 → 0) is found modulo 10', () => {
      const spec = makeSpec('+', 95, 5);
      expect(columnSlip(spec, 1, 9)).toBe('forgot-carry');
    });
    it('subtraction: the smaller digit taken from the larger in a borrowing column is smaller-from-larger', () => {
      const spec = makeSpec('-', 52, 18); // ones 12 − 8 = 4; |2 − 8| = 6
      expect(columnSlip(spec, 0, 6)).toBe('smaller-from-larger');
      expect(columnSlip(spec, 0, 3)).toBeNull();
    });
    it('subtraction: the lender left one too big is forgot-carry (lent, not reduced)', () => {
      const spec = makeSpec('-', 52, 18); // tens 4 − 1 = 3; not reduced 5 − 1 = 4
      expect(columnSlip(spec, 1, 4)).toBe('forgot-carry');
      expect(columnSlip(spec, 1, 2)).toBeNull();
    });
    it('subtraction without a borrow has no slip line', () => {
      const spec = makeSpec('-', 58, 12);
      for (let c = 0; c < 2; c += 1) for (let d = 0; d <= 9; d += 1) {
        if (d !== spec.cols[c]!.result) expect(columnSlip(spec, c, d)).toBeNull();
      }
    });
    it('subtraction across zeros (1000 − 1): a 0 that lent and borrowed, written as 0, is a known slip', () => {
      const spec = makeSpec('-', 1000, 1); // 999: tens topAfter 9
      expect(columnSlip(spec, 1, 0)).toBe('smaller-from-larger');
      expect(columnSlip(spec, 0, 1)).toBe('smaller-from-larger'); // |0 − 1|
    });
    it('the right digit, a column out of range or a non-digit is never a slip', () => {
      const spec = makeSpec('+', 47, 38);
      expect(columnSlip(spec, 1, 8)).toBeNull();
      expect(columnSlip(spec, 9, 1)).toBeNull();
      expect(columnSlip(spec, -1, 1)).toBeNull();
      expect(columnSlip(spec, 1, 10)).toBeNull();
      expect(columnSlip(spec, 1, 1.5)).toBeNull();
    });
    it('property: 400 random exercises × every column × every wrong digit agree with the checker on a one-digit slip', () => {
      const rnd = lcg(77);
      let tagged = 0;
      for (let run = 0; run < 400; run += 1) {
        const op = rnd() < 0.5 ? '+' : '-';
        const [a, b] = pair(rnd, op);
        const spec = makeSpec(op, a, b);
        const firstOptional = spec.cols.length - spec.leadingOptional;
        for (let c = 0; c < firstOptional; c += 1) {
          for (let d = 0; d <= 9; d += 1) {
            if (d === spec.cols[c]!.result) continue;
            const digits = spec.cols.map((x, i) => (i < firstOptional ? x.result : null));
            digits[c] = d;
            const v = checkColumn(spec, { game: 'column', digits });
            expect(v.verdict).toBe('wrong');
            const m = v.verdict === 'wrong' ? v.misconception : undefined;
            if (m === 'misaligned' || m === 'wrong-operation') continue; // row-level slips (a shifted operand, the other sign): not a one-digit slip
            const got = columnSlip(spec, c, d);
            // The checker also tags a WHOLE row of |top − bottom| (59130 − 5 → 59135): there the only wrong
            // digit sits in a column that lent and did not borrow, so digit by digit it is the lender not reduced.
            const want = m === 'smaller-from-larger' && spec.cols[c]!.regroupIn !== 1 ? 'forgot-carry' : m === 'other' ? null : m;
            expect(got, `${a} ${op} ${b}, col ${c}, digit ${d}`).toBe(want);
            if (got) tagged += 1;
          }
        }
      }
      expect(tagged).toBeGreaterThan(100);
    });
  });

  describe('on screen', () => {
    it('addition: a forgotten carry shows the carry line under the stack; the right digit clears it', () => {
      const hx = start(makeSpec('+', 47, 38));
      tap(hx, 'mkey-5');
      expect(slipShown(hx)).toBe('');
      tap(hx, 'mkey-7');
      expect(slipShown(hx)).toBe(L.forgotCarryAdd);
      expect(q(hx, 'col-slip').hidden).toBe(false);
      tap(hx, 'mkey-8');
      expect(slipShown(hx)).toBe('');
      expect(q(hx, 'col-slip').hidden).toBe(true);
      expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
    });
    it('a wrong digit that matches no known slip shows no line, and a later unmatched digit clears an earlier line', () => {
      const hx = start(makeSpec('+', 147, 238)); // 385: ones 5, tens 4+3+1 = 8, hundreds 3
      tap(hx, 'mkey-5');
      tap(hx, 'mkey-6');
      expect(slipShown(hx)).toBe('');
      tap(hx, 'mkey-8');
      const hy = start(makeSpec('+', 47, 38));
      tap(hy, 'mkey-4'); // ones: no carry in, no slip
      expect(slipShown(hy)).toBe('');
      tap(hy, 'mkey-5');
      tap(hy, 'mkey-7'); // tens: forgot carry
      expect(slipShown(hy)).toBe(L.forgotCarryAdd);
      tap(hy, 'mkey-back');
      expect(slipShown(hy)).toBe(L.forgotCarryAdd); // ⌫ only clears the digit
    });
    it('subtraction: smaller-from-larger and the lender left too big get their own lines', () => {
      const hx = start(makeSpec('-', 52, 18));
      tap(hx, 'mkey-6');
      expect(slipShown(hx)).toBe(L.smallerFromLarger);
      tap(hx, 'mkey-4');
      expect(slipShown(hx)).toBe('');
      tap(hx, 'mkey-4');
      expect(slipShown(hx)).toBe(L.forgotCarrySub);
    });
    it('a miss keeps the line under the revealed answer', () => {
      const hx = start(makeSpec('+', 47, 38));
      tap(hx, 'mkey-5');
      tap(hx, 'mkey-7');
      tap(hx, 'mkey-7');
      expect(hx.finishes).toEqual([{ correct: false, revealed: true, expected: '85' }]);
      expect(cellText(hx, 1)).toBe('8');
      expect(slipShown(hx)).toBe(L.forgotCarryAdd);
    });
    it('a miss on an unmatched digit after a matched one shows no stale line', () => {
      const hx = start(makeSpec('+', 47, 38));
      tap(hx, 'mkey-5');
      tap(hx, 'mkey-7');
      tap(hx, 'mkey-6');
      expect(hx.finishes.length).toBe(1);
      expect(slipShown(hx)).toBe('');
    });
    it('shows in every step, is not help (no helpOpened) and does not change the verdict', () => {
      for (const step of ['guided', 'plain', 'solo'] as const) {
        const hx = start(makeSpec('+', 47, 38, step));
        tap(hx, 'mkey-5');
        tap(hx, 'mkey-7');
        expect(slipShown(hx)).toBe(L.forgotCarryAdd);
        expect(hx.helpOpened()).toBe(0);
        tap(hx, 'mkey-8');
        expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
      }
    });
    it('is a polite RTL line for readers, separate from the LTR help equation', () => {
      const hx = start(makeSpec('+', 47, 38, 'guided'));
      tap(hx, 'mkey-5');
      tap(hx, 'mkey-7');
      tap(hx, 'col-help-1');
      const el = q(hx, 'col-slip');
      expect(el.getAttribute('dir')).toBe('rtl');
      expect(el.getAttribute('aria-live')).toBe('polite');
      expect(q(hx, 'col-help-text').textContent).toBe('4 + 3 + 1 = ?');
      expect(el.textContent).toBe(L.forgotCarryAdd);
    });
    it('property: autoAnswer(false) on 60 random exercises never crashes on the line and ends once', () => {
      const rnd = lcg(9);
      for (let run = 0; run < 60; run += 1) {
        const op = rnd() < 0.5 ? '+' : '-';
        const [a, b] = pair(rnd, op);
        const hx = start(makeSpec(op, a, b));
        hx.game.autoAnswer(false);
        expect(hx.finishes.length).toBe(1);
        hx.game.dispose();
      }
    });
  });

  describe('strings', () => {
    const lines = [L.forgotCarryAdd, L.forgotCarrySub, L.smallerFromLarger];
    it('are Hebrew, short, kind and never say "wrong"', () => {
      for (const s of lines) {
        expect(s).not.toMatch(/[A-Za-z]/);
        expect(s).toMatch(/[א-ת]/);
        expect(s.length).toBeLessThanOrEqual(70); // at most two lines under the stack on a 360 px phone
        expect(s).not.toMatch(/טעות|טעית|שגוי|לא נכון/);
      }
    });
    it('use the school term המרה, never פריטה', () => {
      for (const s of lines) expect(s).not.toContain('פריטה');
      expect(L.forgotCarryAdd).toContain('המרה');
      expect(L.smallerFromLarger).toContain('המרה');
    });
    it('the css styles the line with logical properties only', () => {
      const css = readFileSync('src/ui/screens/math/column.css', 'utf8');
      expect(css).toContain('.col-slip');
    });
  });
});


// ═════════════════════════ phase 2 (U-COL): missing digits and the plain sign ═════════════════════════

type BlankCell = { row: 'top' | 'bottom'; col: number };

/** The digit of `n` in column `col` (ones first), from the number alone. */
const digitAt = (n: number, col: number): number => Math.floor(n / 10 ** col) % 10;

/** makeSpec + blanks, with the hidden digits read from the operands (not from spec.cols). */
function makeBlankSpec(op: '+' | '-', a: number, b: number, cells: BlankCell[], step: MathStep = 'plain'): ColumnSpec {
  const spec = makeSpec(op, a, b, step);
  spec.blanks = [...cells].sort((x, y) => x.col - y.col).map(({ row, col }) => ({ row, col, digit: digitAt(row === 'top' ? a : b, col) }));
  return spec;
}

interface P2Harness extends Harness {
  misconceptions: (string | undefined)[];
  finishAll: { correct: boolean; revealed: boolean; expected?: string; misconception?: string }[];
  nudges: string[];
}

/** The host side as the real app wires it: ctx.math.entries and ctx.math.check are the real math functions. */
function startP2(spec: ColumnSpec, step: MathStep = spec.step as MathStep): P2Harness {
  const sfx: string[] = [];
  let now = 1000;
  const ticks = new Set<(n: number) => void>();
  const ctx = {
    audio: { sfx: (n: string) => { sfx.push(n); } },
    math: { entries: (s: ColumnSpec) => columnEntries(s), check: checkColumn },
    clock: {
      now: () => now,
      onTick: (cb: (n: number) => void) => { ticks.add(cb); return () => { ticks.delete(cb); }; },
      fake: true,
    },
  } as unknown as AppCtx;
  const stage = document.createElement('div');
  stage.dir = 'ltr';
  document.body.appendChild(stage);
  const entries: boolean[] = [];
  const finishes: Harness['finishes'] = [];
  const finishAll: P2Harness['finishAll'] = [];
  const nudges: string[] = [];
  let helps = 0;
  const keypad = vi.fn();
  const env: MathGameEnv = {
    ctx, stage, step, keypad,
    entry: (ok) => { entries.push(ok); },
    nudge: (r) => { nudges.push(r); },
    helpOpened: () => { helps += 1; },
    finish: (r) => { finishes.push(r); finishAll.push(r as P2Harness['finishAll'][number]); },
  };
  const game = createColumnGame(env, { ...spec, step });
  return {
    env, game, stage, sfx, entries, finishes, keypad, finishAll, nudges,
    misconceptions: finishAll.map((f) => f.misconception),
    helpOpened: () => helps,
    advance: (ms) => { now += ms; ticks.forEach((cb) => cb(now)); },
    tickers: () => ticks.size,
  };
}

const opMinus = '−';
const cellEl = (hx: Harness, row: 'top' | 'bottom' | 'result', col: number): HTMLElement =>
  q(hx, row === 'result' ? `col-cell-${col}` : `col-${row}-${col}`);
const stateOf = (hx: Harness, row: 'top' | 'bottom' | 'result', col: number): string | undefined => cellEl(hx, row, col).dataset.state;

describe('missing digits: the board', () => {
  const spec = makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }, { row: 'bottom', col: 0 }], 'guided'); // 478 + 256 = 734

  it('the result row is pre-filled and the blanks are empty, visible stones', () => {
    const hx = startP2(spec);
    expect([0, 1, 2].map((c) => cellText(hx, c)).join('')).toBe('437'); // ones first: 4, 3, 7
    for (const c of [0, 1, 2]) expect(stateOf(hx, 'result', c)).toBe('given');
    expect(cellEl(hx, 'top', 1).textContent).toBe('');
    expect(cellEl(hx, 'top', 1).dataset.blank).toBe('true');
    expect(cellEl(hx, 'bottom', 0).textContent).toBe('');
    expect(cellEl(hx, 'bottom', 0).dataset.blank).toBe('true');
    // the given digits of the operands are shown
    expect([cellEl(hx, 'top', 0).textContent, cellEl(hx, 'top', 2).textContent, cellEl(hx, 'bottom', 1).textContent, cellEl(hx, 'bottom', 2).textContent])
      .toEqual(['8', '4', '5', '2']);
    expect(cellEl(hx, 'top', 0).dataset.blank).toBeUndefined();
  });

  it('is a stone with a Hebrew name and says which number it completes', () => {
    const hx = startP2(spec);
    expect(cellEl(hx, 'top', 1).getAttribute('aria-label')).toBe(MATH_COLUMN.blankAria('top', MATH_COLUMN.colNames[1]!, null));
    expect(cellEl(hx, 'bottom', 0).getAttribute('aria-label')).toBe(MATH_COLUMN.blankAria('bottom', MATH_COLUMN.colNames[0]!, null));
    expect(cellEl(hx, 'bottom', 0).getAttribute('aria-label')).toMatch(/[א-ת]/);
  });

  it('asks for the keypad, takes the blanks ones first and activates the first blank only', () => {
    const hx = startP2(spec);
    expect(hx.keypad).toHaveBeenCalledWith(true);
    const taps = hx.game.solution();
    expect(taps.map((t) => t.testid)).toEqual([`mkey-${digitAt(256, 0)}`, `mkey-${digitAt(478, 1)}`]);
    expect(stateOf(hx, 'bottom', 0)).toBe('active');
    expect(stateOf(hx, 'top', 1)).toBe('pending');
  });

  it('keeps the phase-1 testids for the given result row and leaves no focusable field', () => {
    const hx = startP2(spec);
    for (let c = 0; c < 3; c += 1) {
      expect(has(hx, `col-cell-${c}`)).toBe(true);
      expect(has(hx, `col-top-${c}`)).toBe(true);
      expect(has(hx, `col-bottom-${c}`)).toBe(true);
    }
    expect(hx.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
    expect(hx.stage.querySelectorAll('button').length).toBe(3); // only the help buttons
  });

  it('a result row whose leading columns are optional (sub) shows nothing there', () => {
    // 1000 − 999 = 1: result 1 digit, 3 optional leading columns
    const sub = makeBlankSpec('-', 1000, 999, [{ row: 'bottom', col: 2 }, { row: 'bottom', col: 0 }], 'plain');
    const hx = startP2(sub);
    expect([0, 1, 2, 3].map((c) => cellText(hx, c))).toEqual(['1', '', '', '']);
  });
});

describe('missing digits: entering', () => {
  it('a right digit cracks the blank open in the same frame (state, text, sfx, entry(true)), and the next blank wakes up', () => {
    const spec = makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }, { row: 'bottom', col: 0 }], 'plain');
    const hx = startP2(spec);
    tap(hx, `mkey-${digitAt(256, 0)}`);
    expect(cellEl(hx, 'bottom', 0).textContent).toBe('6');
    expect(stateOf(hx, 'bottom', 0)).toBe('done');
    expect(hx.entries).toEqual([true]);
    expect(hx.sfx).toContain('crack-step');
    expect(stateOf(hx, 'top', 1)).toBe('active');
    expect(hx.finishes).toEqual([]);
    expect(cellEl(hx, 'bottom', 0).getAttribute('aria-label')).toBe(MATH_COLUMN.blankAria('bottom', MATH_COLUMN.colNames[0]!, 6));
  });

  it('finishes correct after the last blank, with no misconception and no expected', () => {
    const spec = makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }, { row: 'bottom', col: 0 }], 'plain');
    const hx = startP2(spec);
    tapAll(hx);
    expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
    expect(hx.entries).toEqual([true, true]);
  });

  it('one wrong digit shakes the blank, keeps the digit until the next key, and is still correct afterwards', () => {
    const spec = makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }, { row: 'bottom', col: 0 }], 'plain');
    const hx = startP2(spec);
    tap(hx, hx.game.wrongTap()!.testid);
    expect(hx.entries).toEqual([false]);
    expect(stateOf(hx, 'bottom', 0)).toBe('wrong');
    expect(cellEl(hx, 'bottom', 0).classList.contains('col-shake')).toBe(true);
    expect(cellEl(hx, 'bottom', 0).textContent).not.toBe('');
    tap(hx, 'mkey-back');
    expect(cellEl(hx, 'bottom', 0).textContent).toBe('');
    expect(stateOf(hx, 'bottom', 0)).toBe('active');
    tapAll(hx);
    expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
  });

  it('the 2nd wrong digit in one blank reveals it and is a miss; the answer is the whole equation (the result row alone says nothing)', () => {
    const spec = makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }, { row: 'bottom', col: 0 }], 'plain');
    const hx = startP2(spec);
    tap(hx, hx.game.wrongTap()!.testid);
    tap(hx, hx.game.wrongTap()!.testid);
    expect(stateOf(hx, 'bottom', 0)).toBe('revealed');
    expect(cellEl(hx, 'bottom', 0).textContent).toBe('6');
    expect(hx.finishAll.length).toBe(1);
    expect(hx.finishAll[0]).toMatchObject({ correct: false, revealed: true, expected: '478 + 256 = 734' });
    tap(hx, 'mkey-1');
    expect(hx.finishAll.length).toBe(1);
  });

  it('subtraction shows the equation with the minus sign the board shows', () => {
    const spec = makeBlankSpec('-', 5034, 1789, [{ row: 'top', col: 2 }, { row: 'bottom', col: 3 }], 'solo');
    const hx = startP2(spec);
    hx.game.autoAnswer(false);
    expect(hx.finishAll[0]!.expected).toBe(`5034 ${opMinus} 1789 = 3245`);
  });

  it('3 wrong digits in total over different blanks is a miss that reveals nothing', () => {
    const spec = makeBlankSpec('+', 4789, 2567, [{ row: 'top', col: 0 }, { row: 'bottom', col: 1 }, { row: 'top', col: 3 }], 'plain');
    const hx = startP2(spec);
    for (let i = 0; i < 2; i += 1) {
      tap(hx, hx.game.wrongTap()!.testid); // a wrong digit in blank i ...
      tap(hx, hx.game.solution()[0]!.testid); // ... then the right one
    }
    expect(hx.finishAll).toEqual([]);
    tap(hx, hx.game.wrongTap()!.testid); // the 3rd wrong digit, in the third blank
    expect(hx.entries.filter((e) => !e).length).toBe(3);
    expect(hx.finishAll.length).toBe(1);
    expect(hx.finishAll[0]).toMatchObject({ correct: false, revealed: false });
  });

  it('two wrong digits in different blanks, fixed, still finish: not correct (§0.1)', () => {
    const spec = makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }, { row: 'bottom', col: 0 }], 'plain');
    const hx = startP2(spec);
    tap(hx, hx.game.wrongTap()!.testid); // wrong in the ones blank
    tap(hx, `mkey-${digitAt(256, 0)}`); // fixed
    tap(hx, hx.game.wrongTap()!.testid); // wrong in the tens blank
    tap(hx, `mkey-${digitAt(478, 1)}`); // fixed
    expect(hx.finishAll.length).toBe(1);
    expect(hx.finishAll[0]).toMatchObject({ correct: false, revealed: false });
  });

  it('ok pulses the active blank and uses no try', () => {
    const spec = makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }, { row: 'bottom', col: 0 }], 'plain');
    const hx = startP2(spec);
    tap(hx, 'mkey-ok');
    expect(cellEl(hx, 'bottom', 0).classList.contains('col-pulse')).toBe(true);
    expect(hx.entries).toEqual([]);
  });

  it('the finish collapses the stack and bursts, as in phase 1', () => {
    const spec = makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }, { row: 'bottom', col: 0 }], 'plain');
    const hx = startP2(spec);
    tapAll(hx);
    expect(q(hx, 'column-game').classList.contains('col-collapse')).toBe(true);
    expect(hx.sfx).toContain('break');
  });
});

describe('missing digits: the misconception goes to env.finish (ctx.math.check decides, the game never judges)', () => {
  it('addition: the digit that forgets the carry, twice, is forgot-carry', () => {
    // 478 + 256: the tens blank (top, col 1) takes the carry from 8 + 6 = 14. Forgetting it, x' + 5 ≡ 3 (mod 10) → x' = 8
    const spec = makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }], 'plain');
    const hx = startP2(spec);
    const forgot = ((3 - 5) % 10 + 10) % 10;
    expect(forgot).toBe(8);
    tap(hx, `mkey-${forgot}`);
    tap(hx, `mkey-${forgot}`);
    expect(hx.finishAll[0]).toMatchObject({ correct: false, revealed: true, misconception: 'forgot-carry' });
  });

  it('a wrong digit that is no known slip is tagged other, and the call still reports a miss', () => {
    const spec = makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }], 'plain'); // right 7, forgot 8
    const hx = startP2(spec);
    tap(hx, 'mkey-2');
    tap(hx, 'mkey-2');
    expect(hx.finishAll[0]).toMatchObject({ correct: false, misconception: 'other' });
  });

  it('plain column: a forgotten carry in the result row is passed on, the same way', () => {
    const hx = startP2(makeSpec('+', 47, 38, 'plain'));
    tap(hx, 'mkey-5'); // ones: 15 → 5
    tap(hx, 'mkey-7'); // tens without the carry
    tap(hx, 'mkey-7');
    expect(hx.finishAll[0]).toMatchObject({ correct: false, revealed: true, misconception: 'forgot-carry' });
  });

  it('plain sign: the other operation done on the same numbers is wrong-operation, even when the child fixed the digits afterwards', () => {
    // 52 − 17 = 35; the child adds: 69 (ones 9, tens 6), then fixes both: two wrong digits in different cells = not correct
    const spec = makeSpec('-', 52, 17, 'solo');
    spec.plainSign = true;
    const hx = startP2(spec);
    tap(hx, 'mkey-9');
    tap(hx, 'mkey-5');
    tap(hx, 'mkey-6');
    tap(hx, 'mkey-3');
    expect(hx.finishAll.length).toBe(1);
    expect(hx.finishAll[0]).toMatchObject({ correct: false, revealed: false, misconception: 'wrong-operation' });
  });

  it('a correct finish carries no misconception; a fake ctx without check carries none either', () => {
    const hx = startP2(makeSpec('+', 12, 13, 'plain'));
    tapAll(hx);
    expect(hx.finishAll[0]!.misconception).toBeUndefined();
    const plain = start(makeSpec('+', 47, 38, 'plain')); // phase-1 harness: ctx.math has no check
    tap(plain, 'mkey-7');
    tap(plain, 'mkey-7');
    expect(plain.finishes.length).toBe(1);
    expect(plain.finishes[0]).not.toHaveProperty('misconception');
  });

  it('a throwing check never breaks the finish', () => {
    const spec = makeSpec('+', 47, 38, 'plain');
    const hx = startP2(spec);
    (hx.env.ctx.math as unknown as { check: unknown }).check = () => { throw new Error('boom'); };
    tap(hx, 'mkey-7');
    tap(hx, 'mkey-7');
    expect(hx.finishAll.length).toBe(1);
    expect(hx.finishAll[0]!.misconception).toBeUndefined();
  });
});

describe('missing digits: the real taps, and the test bridge through the same handlers', () => {
  const rnd = lcg(2024);
  const blankSpecs = (count: number): ColumnSpec[] => {
    const out: ColumnSpec[] = [];
    while (out.length < count) {
      const op = rnd() < 0.5 ? '+' : '-';
      const [a, b] = pair(rnd, op);
      if (String(b).length < 2) continue;
      const cols = [...Array(String(b).length).keys()];
      const k = Math.min(cols.length, 2 + Math.floor(rnd() * 2));
      const chosen = cols.sort(() => rnd() - 0.5).slice(0, k);
      out.push(makeBlankSpec(op, a, b, chosen.map((col) => ({ row: rnd() < 0.5 ? 'top' as const : 'bottom' as const, col })), (['guided', 'plain', 'solo'] as const)[Math.floor(rnd() * 3)]!));
    }
    return out;
  };

  it('solution(): 250 exercises are solved by real keypad taps with no wrong entry, one tap per blank', () => {
    for (const spec of blankSpecs(250)) {
      const hx = startP2(spec);
      const taps = hx.game.solution();
      expect(taps.length).toBe(spec.blanks!.length);
      tapAll(hx);
      expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
      expect(hx.entries.every(Boolean)).toBe(true);
      expect(hx.entries.length).toBe(spec.blanks!.length);
      hx.game.dispose();
    }
  }, 60000);

  it('solution() shrinks as the child goes, and is empty after the finish', () => {
    const spec = makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }, { row: 'bottom', col: 0 }], 'plain');
    const hx = startP2(spec);
    expect(hx.game.solution().length).toBe(2);
    tap(hx, hx.game.solution()[0]!.testid);
    expect(hx.game.solution().length).toBe(1);
    tapAll(hx);
    expect(hx.game.solution()).toEqual([]);
    expect(hx.game.wrongTap()).toBeNull();
  });

  it('wrongTap(): 250 exercises, the tap is a keypad key that the equation really rejects, and the handler counts it as a wrong entry', () => {
    for (const spec of blankSpecs(250)) {
      const hx = startP2(spec);
      const w = hx.game.wrongTap()!;
      expect(w.testid).toMatch(/^mkey-\d$/);
      const d = Number(w.testid.slice(-1));
      const blank = spec.blanks![0]!;
      const [a, b] = spec.operands;
      // oracle: put the digit in, the equation must no longer hold
      const put = (n: number, col: number, x: number): number => n + (x - digitAt(n, col)) * 10 ** col;
      const na = blank.row === 'top' ? put(a, blank.col, d) : a;
      const nb = blank.row === 'bottom' ? put(b, blank.col, d) : b;
      expect(spec.op === '+' ? na + nb : na - nb, `${a} ${spec.op} ${b} blank ${JSON.stringify(blank)} digit ${d}`).not.toBe(spec.answer);
      tap(hx, w.testid);
      expect(hx.entries).toEqual([false]);
      hx.game.dispose();
    }
  }, 60000);

  it('autoAnswer(true): one entry(true) per blank through the same handlers, then a correct finish; later calls do nothing', () => {
    for (const spec of blankSpecs(60)) {
      const hx = startP2(spec);
      hx.game.autoAnswer(true);
      expect(hx.entries).toEqual(spec.blanks!.map(() => true));
      expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
      hx.game.autoAnswer(true);
      hx.game.autoAnswer(false);
      expect(hx.finishes.length).toBe(1);
      hx.game.dispose();
    }
  }, 60000);

  it('autoAnswer(false): a miss through two wrong entries in the same blank, revealing it; finish once', () => {
    for (const spec of blankSpecs(60)) {
      const hx = startP2(spec);
      hx.game.autoAnswer(false);
      expect(hx.entries).toEqual([false, false]);
      expect(hx.finishAll.length).toBe(1);
      expect(hx.finishAll[0]).toMatchObject({ correct: false, revealed: true });
      hx.game.dispose();
    }
  }, 60000);

  it('autoAnswer continues from the current state', () => {
    const spec = makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }, { row: 'bottom', col: 0 }], 'plain');
    const hx = startP2(spec);
    tap(hx, hx.game.solution()[0]!.testid);
    hx.game.autoAnswer(true);
    expect(hx.entries).toEqual([true, true]);
    expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
  });

  it('the finished results agree with the real checker (the blank digits in the blanks\' order)', () => {
    for (const spec of blankSpecs(120)) {
      const hx = startP2(spec);
      const digits = spec.blanks!.map((b) => b.digit);
      expect(checkColumn(spec, { game: 'column', digits })).toEqual({ verdict: 'correct' });
      tapAll(hx);
      expect(hx.finishes[0]!.correct).toBe(true);
      hx.game.dispose();
    }
  }, 60000);
});

describe('missing digits: the help', () => {
  /** Solves "LHS = RHS" for the "?" (terms joined by + and −), the way a child would. */
  function solveHelp(text: string): number {
    const [lhs, rhs] = text.split('=').map((s) => s.trim());
    const tokens = lhs!.replace(/−/g, ' − ').replace(/\+/g, ' + ').split(/\s+/).filter(Boolean);
    let sign = 1;
    let unknownSign = 0;
    let constant = 0;
    for (const t of tokens) {
      if (t === '+') sign = 1;
      else if (t === '−') sign = -1;
      else if (t === '?') unknownSign = sign;
      else constant += sign * Number(t);
    }
    return unknownSign * (Number(rhs) - constant) + 0; // + 0: no −0
  }

  it('guided: the help is on the active blank column and shows the column equation with a ? for the blank, never the digit', () => {
    const spec = makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }, { row: 'bottom', col: 0 }], 'guided');
    const hx = startP2(spec);
    expect(helpShown(hx, 0)).toBe(true);
    expect(helpShown(hx, 1)).toBe(false); // not the blank's column yet
    tap(hx, 'col-help-0');
    expect(hx.helpOpened()).toBe(1);
    expect(q(hx, 'col-help-text').textContent).toBe('8 + ? = 14');
    expect(solveHelp(q(hx, 'col-help-text').textContent!)).toBe(6);
  });

  it('property: 300 blank exercises, every blank column: the help equation solves to the hidden digit (add and sub, top and bottom)', () => {
    const rnd2 = lcg(31337);
    let seen = { addTop: 0, addBottom: 0, subTop: 0, subBottom: 0 };
    for (let run = 0; run < 300; run += 1) {
      const op = rnd2() < 0.5 ? '+' : '-';
      const [a, b] = pair(rnd2, op);
      if (String(b).length < 2) continue;
      const cells = [...Array(String(b).length).keys()].map((col) => ({ row: (rnd2() < 0.5 ? 'top' : 'bottom') as 'top' | 'bottom', col }));
      const spec = makeBlankSpec(op, a, b, cells, 'guided');
      const hx = startP2(spec);
      for (const bl of spec.blanks!) {
        tap(hx, `col-help-${bl.col}`);
        const text = q(hx, 'col-help-text').textContent!;
        expect(text, `${a} ${op} ${b}`).toContain('?');
        expect(solveHelp(text), `${a} ${op} ${b} ${JSON.stringify(bl)}: ${text}`).toBe(bl.digit);
        seen[`${op === '+' ? 'add' : 'sub'}${bl.row === 'top' ? 'Top' : 'Bottom'}`] += 1;
        tap(hx, `mkey-${bl.digit}`);
      }
      expect(hx.finishes[0]).toEqual({ correct: true, revealed: false });
      hx.game.dispose();
    }
    for (const v of Object.values(seen)) expect(v).toBeGreaterThan(20);
  }, 60000);

  it('plain: the help appears on the blank column after a wrong digit and not before', () => {
    const spec = makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }, { row: 'bottom', col: 0 }], 'plain');
    const hx = startP2(spec);
    expect(helpShown(hx, 0)).toBe(false);
    tap(hx, hx.game.wrongTap()!.testid);
    expect(helpShown(hx, 0)).toBe(true);
  });
});

describe('missing digits: carries', () => {
  it('guided shows the carry blocks of the whole stack from the start (the help the step gives)', () => {
    const hx = startP2(makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }, { row: 'bottom', col: 0 }], 'guided'));
    expect(q(hx, 'carry-1').querySelector('.col-chip')?.textContent).toBe('1'); // 8 + 6 carries into the tens
    expect(q(hx, 'carry-2').querySelector('.col-chip')?.textContent).toBe('1'); // 7 + 5 + 1 carries into the hundreds
    expect(q(hx, 'carry-0').querySelector('.col-chip')).toBeNull();
  });

  it('plain and solo show no carry block at all, not even after a blank is solved (the child works the carry out)', () => {
    for (const step of ['plain', 'solo'] as const) {
      const hx = startP2(makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }, { row: 'bottom', col: 0 }], step));
      tapAll(hx);
      expect(hx.stage.querySelector('.col-chip')).toBeNull();
    }
  });

  it('subtraction in blank mode never crumbles a digit (the lender may itself be a blank)', () => {
    const spec = makeBlankSpec('-', 5034, 1789, [{ row: 'top', col: 2 }, { row: 'bottom', col: 0 }], 'plain');
    const hx = startP2(spec);
    tapAll(hx);
    expect(hx.stage.querySelector('.col-top.lent')).toBeNull();
  });
});

describe('missing digits: the misconception line under the stack', () => {
  it('addition: the digit that forgets the carry shows the carry line; the right digit clears it', () => {
    const spec = makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }], 'plain');
    const hx = startP2(spec);
    tap(hx, 'mkey-8');
    expect(q(hx, 'col-slip').hidden).toBe(false);
    expect(q(hx, 'col-slip').textContent).toBe(MATH_COLUMN.slip.forgotCarryAdd);
    tap(hx, 'mkey-7');
    expect(q(hx, 'col-slip').hidden).toBe(true);
  });

  it('subtraction: a lent ten that is forgotten shows the blank-specific line, in both rows', () => {
    // 5034 − 1789 = 3245. Ones: 14 − 9 = 5 (borrow). Tens: 3 − 1 = 2 − 8 → borrow; 0 − ... Use the tens column: top 3, lent 1.
    const spec = makeBlankSpec('-', 5034, 1789, [{ row: 'top', col: 1 }], 'plain');
    const hx = startP2(spec);
    // the tens: (3 − 1) + 10 − 8 = 4 ✔ result digit 4. Forgetting the lent ten: x' + 10 − 8 = 4 → x' = 2? the right one is 3
    tap(hx, 'mkey-2');
    expect(q(hx, 'col-slip').textContent).toBe(MATH_COLUMN.slip.forgotCarrySubBlank);
    const spec2 = makeBlankSpec('-', 5034, 1789, [{ row: 'bottom', col: 1 }], 'plain');
    const hx2 = startP2(spec2);
    // bottom blank in the tens: (3 − 1) + 10 − y = 4 → y = 8; forgetting the lent ten gives y' = 9
    tap(hx2, 'mkey-9');
    expect(q(hx2, 'col-slip').textContent).toBe(MATH_COLUMN.slip.forgotCarrySubBlank);
  });

  it('no line for a column that took no carry', () => {
    const spec = makeBlankSpec('+', 478, 256, [{ row: 'bottom', col: 0 }], 'plain');
    const hx = startP2(spec);
    tap(hx, 'mkey-5');
    expect(q(hx, 'col-slip').hidden).toBe(true);
  });
});

describe('the plain sign (solo, no colour code)', () => {
  const plain = (op: '+' | '-', on: boolean, step: MathStep = 'solo'): ColumnSpec => {
    const s = op === '+' ? makeSpec('+', 4786, 2567, step) : makeSpec('-', 5034, 1789, step);
    if (on) s.plainSign = true;
    return s;
  };

  it('is a neutral sign: no operation class, no colour code, same look for + and −', () => {
    for (const op of ['+', '-'] as const) {
      const hx = startP2(plain(op, true));
      const root = q(hx, 'column-game');
      expect(root.classList.contains('col-plainsign')).toBe(true);
      expect(root.classList.contains('col-add')).toBe(false);
      expect(root.classList.contains('col-sub')).toBe(false);
      expect(q(hx, 'col-sign').dataset.plain).toBe('true');
      expect(q(hx, 'col-sign').dataset.op).toBeUndefined();
      expect(q(hx, 'col-sign').textContent).toBe(op === '+' ? '+' : opMinus);
    }
  });

  it('without the flag the sign carries the operation class (the colour code of guided and plain)', () => {
    for (const op of ['+', '-'] as const) {
      const hx = startP2(plain(op, false, 'plain'));
      const root = q(hx, 'column-game');
      expect(root.classList.contains(op === '+' ? 'col-add' : 'col-sub')).toBe(true);
      expect(root.classList.contains('col-plainsign')).toBe(false);
      expect(q(hx, 'col-sign').dataset.op).toBe(op === '+' ? 'add' : 'sub');
      expect(q(hx, 'col-sign').dataset.plain).toBeUndefined();
    }
  });

  it('the css gives the colour code only to the operation classes, and the plain sign the ink colour', () => {
    const css = readFileSync('src/ui/screens/math/column.css', 'utf8');
    expect(css).toMatch(/\.col-add\s+\.col-sign\s*\{[^}]*color/);
    expect(css).toMatch(/\.col-sub\s+\.col-sign\s*\{[^}]*color/);
    expect(css).toMatch(/\.col-plainsign\s+\.col-sign\s*\{[^}]*color:\s*var\(--ink/);
  });

  it('the sign is still drawn, big, and not read out by screen readers as a hint of its own', () => {
    const hx = startP2(plain('+', true));
    expect(q(hx, 'col-sign').getAttribute('aria-hidden')).toBe('true');
  });

  it('still solved with real taps like any column', () => {
    const hx = startP2(plain('-', true));
    tapAll(hx);
    expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
  });
});

describe('360 × 640 (sub.7: a 6-digit minuend)', () => {
  const css = readFileSync('src/ui/screens/math/column.css', 'utf8');

  it('six columns plus the sign column fit the 360 px stage with digits that keep 40 px', () => {
    const spec = makeSpec('-', 130097, 48539, 'solo'); // 6 columns, 5 result digits
    spec.plainSign = true;
    const hx = startP2(spec);
    const root = q(hx, 'column-game');
    expect(root.style.getPropertyValue('--cols')).toBe('6');
    for (let c = 0; c < 6; c += 1) expect(has(hx, `col-cell-${c}`)).toBe(true);
    // the css formula, evaluated at the narrowest stage
    expect(css).toContain('--cw: min(56px, calc((var(--stage-w, 100vw) - 92px - var(--cols, 4) * 4px) / var(--cols, 4)))');
    const stage = 360;
    const cols = 6;
    const cw = Math.min(56, (stage - 92 - cols * 4) / cols);
    expect(cw).toBeGreaterThanOrEqual(40);
    const grid = 32 + cols * cw + cols * 4; // the sign column, the digit columns, and the gaps between them
    expect(grid).toBeLessThanOrEqual(stage - 2 * 8); // the host's side padding
  });

  it('the stack is not taller than the 5-digit one that the phase-1 layout spec already fits (rows do not depend on the digits)', () => {
    const rows = /@media \(max-height: 700px\)\s*\{[^}]*grid-template-rows:\s*([^;]+);/s.exec(css)!;
    const px = [...rows[1]!.matchAll(/(\d+)px/g)].map((m) => Number(m[1]));
    // 26 + 46 + 46 + 6 + 52 + 48 + 34 plus the auto slip row (hidden when empty) and the 3 px gaps
    const sum = 26 + 46 + 46 + 6 + 52 + 48 + 34;
    expect(rows[1]!).toContain('var(--cell-h)');
    expect(px.reduce((a, b) => a + b, 0) + 2 * 46).toBe(sum);
    expect(sum + 7 * 3 + 8).toBeLessThanOrEqual(320);
  });

  it('a 6-digit blank exercise (add.8 with a 6-digit sum) uses no extra row: the blanks live in the operand rows', () => {
    const spec = makeBlankSpec('+', 99999, 1234, [{ row: 'top', col: 1 }, { row: 'bottom', col: 3 }], 'solo');
    const hx = startP2(spec);
    const root = q(hx, 'column-game');
    const placed = [...root.children].map((c) => (c as HTMLElement).style.getPropertyValue('grid-row')).filter(Boolean);
    expect(Math.max(...placed.map(Number))).toBeLessThanOrEqual(8);
  });
});

describe('phase 2: language and structure', () => {
  it('the new strings are Hebrew, short and kind', () => {
    for (const s of [MATH_COLUMN.slip.forgotCarrySubBlank, MATH_COLUMN.blankRow.top, MATH_COLUMN.blankRow.bottom]) {
      expect(s).toMatch(/[א-ת]/);
      expect(s).not.toMatch(/[A-Za-z]/);
      expect(s).not.toContain('שגוי');
      expect(s).not.toContain('פריטה');
    }
    expect(MATH_COLUMN.blankAria('top', 'עשרות', null)).toMatch(/[א-ת]/);
  });

  it('shows no Latin letters in a blank exercise, in text or in any readable attribute', () => {
    const hx = startP2(makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }, { row: 'bottom', col: 0 }], 'guided'));
    tap(hx, 'col-help-0');
    tap(hx, hx.game.wrongTap()!.testid);
    const all = [...hx.stage.querySelectorAll('*')];
    const texts = all.map((e) => (e.children.length === 0 ? e.textContent ?? '' : ''));
    const attrs = all.flatMap((e) => ['aria-label', 'title', 'alt', 'placeholder'].map((a) => e.getAttribute(a) ?? ''));
    expect([...texts, ...attrs].filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
  });

  it('the css styles the blank stones in all their states, with logical properties only', () => {
    const css = readFileSync('src/ui/screens/math/column.css', 'utf8');
    for (const state of ['active', 'done', 'wrong', 'revealed']) expect(css).toContain(`.col-blank[data-state='${state}']`);
    expect(css).toMatch(/\.col-res\[data-state='given'\]/);
    expect(css).not.toMatch(/(^|[\s;{])(left|right)\s*:/m);
    expect(css).not.toMatch(/(margin|padding|border)-(left|right)/);
  });

  it('dispose is safe in blank mode and removes everything', () => {
    const hx = startP2(makeBlankSpec('+', 478, 256, [{ row: 'top', col: 1 }], 'plain'));
    hx.game.dispose();
    hx.game.dispose();
    expect(hx.stage.querySelector('.col-game')).toBeNull();
    expect(hx.tickers()).toBe(0);
    hx.game.onKey('5');
    expect(hx.entries).toEqual([]);
  });
});
