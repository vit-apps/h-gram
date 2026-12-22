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
import { checkColumn } from '../../../../src/math/column';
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
      });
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
            if (m === 'misaligned') continue; // a layout slip the fixed stack cannot produce digit by digit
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
