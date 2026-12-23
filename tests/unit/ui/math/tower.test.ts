// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../../src/app/contracts';
import { burstFrom } from '../../../../src/ui/components/feedback';
import type { MathItemId, MathStep, TowerSpec } from '../../../../src/core/types';
import { MATH_LEVELS } from '../../../../src/math/ladders';
import { checkTower, genTower, towerAnswer, towerEntries, towerSpecFor } from '../../../../src/math/tower';
import { MATH_TOWER } from '../../../../src/i18n/math/tower';
import {
  createTowerGame, estimateMarkRatio, TOWER_IDLE_HELP_MS, TOWER_LAYOUT_BUDGET_PX, TOWER_METRICS, towerBuildHeight, towerLayoutHeight,
  towerMiniature, towerNumber, towerPickHeight, towerSkyline, towerSlip,
} from '../../../../src/ui/screens/math/tower';
import type { KeypadKey, MathGameEnv, MathGameUi } from '../../../../src/ui/screens/math/game-api';

/*
 * Dust particles are DOM elements that a browser removes a microtask later; in a synchronous test loop of
 * thousands of taps happy-dom would keep all of them alive. The burst helper is spied instead: the tests below
 * assert WHEN the game asks for dust.
 */
vi.mock('../../../../src/ui/components/feedback', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../../../src/ui/components/feedback')>();
  return { ...orig, burstFrom: vi.fn(() => Promise.resolve()) };
});

// ───────── independent oracle: BigInt, digit by digit, from the two numbers only ─────────

const digitsOf = (n: bigint | number): number[] => String(n).split('').reverse().map(Number); // ones first

/** Expected digits of floor i (ones first, WITHOUT the placeholder zeros) and of the roof, from a and b alone. */
function oracle(a: number, b: number): { floors: number[][]; roof: number[] | null; answer: number } {
  const bd = digitsOf(b);
  const floors = bd.map((m) => digitsOf(BigInt(a) * BigInt(m)));
  return { floors, roof: bd.length > 1 ? digitsOf(BigInt(a) * BigInt(b)) : null, answer: Number(BigInt(a) * BigInt(b)) };
}

const mulDef = (id: string) => MATH_LEVELS.mul.find((d) => d.id === id)!;
const itemFor = (b: number): MathItemId => (b < 10 ? 'm-mul.1' : 'm-mul.3');
function makeSpec(a: number, b: number, step: MathStep = 'plain'): TowerSpec {
  return towerSpecFor(a, b, { itemId: itemFor(b), step, seed: 1 });
}

// ───────── harness ─────────

/** Every env.nudge of the last start(): an estimate must never cause one. */
const nudges: string[] = [];

interface Harness {
  env: MathGameEnv;
  game: MathGameUi;
  stage: HTMLElement;
  spec: TowerSpec;
  sfx: string[];
  entries: boolean[];
  finishes: { correct: boolean; revealed: boolean; expected?: string }[];
  helpOpened: () => number;
  keypad: ReturnType<typeof vi.fn>;
  advance: (ms: number) => void;
  tickers: () => number;
}

function start(spec: TowerSpec, step: MathStep = spec.step as MathStep): Harness {
  nudges.length = 0;
  const sfx: string[] = [];
  let now = 1000;
  const ticks = new Set<(n: number) => void>();
  const ctx = {
    audio: { sfx: (n: string) => { sfx.push(n); } },
    math: { entries: (s: TowerSpec) => towerEntries(s) },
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
    nudge: (r) => { nudges.push(String(r)); },
    helpOpened: () => { helps += 1; },
    finish: (r) => { finishes.push(r); },
  };
  const full = { ...spec, step };
  const game = createTowerGame(env, full);
  return {
    env, game, stage, spec: full, sfx, entries, finishes, keypad,
    helpOpened: () => helps,
    advance: (ms) => { now += ms; ticks.forEach((cb) => cb(now)); vi.advanceTimersByTime(ms); },
    tickers: () => ticks.size,
  };
}

/** One tap as a phone would do it: keypad testids go to onKey (the host owns the keypad), others are clicked. */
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
/** Frees one harness (loops make thousands of games; happy-dom must not keep them all). */
const release = (hx: Harness): void => { hx.game.dispose(); hx.stage.remove(); };
const key = (hx: Harness, k: KeypadKey): void => hx.game.onKey(k);
const q = (hx: Harness, testid: string): HTMLElement => hx.stage.querySelector<HTMLElement>(`[data-testid="${testid}"]`)!;
const has = (hx: Harness, testid: string): boolean => hx.stage.querySelector(`[data-testid="${testid}"]`) !== null;
const text = (hx: Harness, testid: string): string => q(hx, testid).textContent ?? '';
const cellId = (floor: number, col: number): string => `tower-cell-${floor}-${col}`;
const helpShown = (hx: Harness): boolean => has(hx, 'tower-help') && !q(hx, 'tower-help').hidden;
const bubbleShown = (hx: Harness): boolean => has(hx, 'tower-help-bubble') && !q(hx, 'tower-help-bubble').hidden;
/** The equation of the bubble, parts joined without spaces ("7×6+4=46"). */
const equation = (hx: Harness): string => [...q(hx, 'tower-help-bubble').querySelectorAll('.tw-eq > span')].map((e) => e.textContent).join('');

/** Digits shown in the DOM, in the checker's answer layout (blank cells are null; placeholders are 0). */
function readAnswer(hx: Harness): { floors: (number | null)[][]; roof: (number | null)[] | null } {
  const cell = (id: string): number | null => {
    const el = hx.stage.querySelector(`[data-testid="${id}"]`);
    const t = el?.textContent ?? '';
    return t === '' ? null : Number(t);
  };
  const floors = hx.spec.floors.map((f, i) => f.cols.map((_, col) => (col < f.shift ? 0 : cell(cellId(i, col)))));
  const roof = hx.spec.roof ? hx.spec.roof.map((_, col) => cell(`roof-cell-${col}`)) : null;
  return { floors, roof };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(burstFrom).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** A random valid tower exercise from the REAL generator: any of the four levels, any step. */
function randomSpec(rnd: () => number): TowerSpec {
  const level = (['mul.1', 'mul.2', 'mul.3', 'mul.4'] as const)[Math.floor(rnd() * 4)]!;
  const step = (['guided', 'plain', 'solo'] as const)[Math.floor(rnd() * 3)]!;
  return genTower({ itemId: `m-${level}` as MathItemId, step, seed: Math.floor(rnd() * 1e9) }, mulDef(level));
}

// ───────── the test oracle itself ─────────

describe('fixture oracle (guards the tests below)', () => {
  it('reassembles to the product, floor by floor', () => {
    for (const [a, b] of [[47, 36], [358, 7], [999, 99], [12, 3]] as const) {
      const o = oracle(a, b);
      const floorSum = o.floors.reduce((s, f, i) => s + BigInt(f.slice().reverse().join('')) * 10n ** BigInt(i), 0n);
      expect(floorSum).toBe(BigInt(a) * BigInt(b));
    }
  });
});

// ───────── structure of the tower ─────────

describe('the tower grid', () => {
  it('2-digit × 1 digit: one floor of 3 bricks, no roof, no placeholder, no second floor', () => {
    const hx = start(makeSpec(47, 6)); // 282
    for (let c = 0; c < 3; c += 1) expect(has(hx, cellId(0, c))).toBe(true);
    expect(has(hx, cellId(0, 3))).toBe(false);
    expect(has(hx, 'tower-floor-1')).toBe(false);
    expect(has(hx, 'tower-roof')).toBe(false);
    expect(has(hx, 'roof-cell-0')).toBe(false);
    expect(has(hx, 'placeholder-zero')).toBe(false);
  });

  it('2-digit × 2-digit: two floors and a roof; the second floor starts with the grey placeholder zero', () => {
    const hx = start(makeSpec(47, 36)); // 282 + 1410 = 1692
    for (let c = 0; c < 3; c += 1) expect(has(hx, cellId(0, c))).toBe(true);
    for (let c = 1; c <= 3; c += 1) expect(has(hx, cellId(1, c))).toBe(true);
    expect(has(hx, cellId(1, 0))).toBe(false); // the placeholder is not an entry cell
    for (let c = 0; c < 4; c += 1) expect(has(hx, `roof-cell-${c}`)).toBe(true);
    expect(has(hx, 'roof-cell-4')).toBe(false);
    const ph = q(hx, 'placeholder-zero');
    expect(ph.textContent).toBe('0');
    expect(ph.getAttribute('aria-label')).toBe(MATH_TOWER.placeholderAria);
    expect(ph.dataset.state).toBe('laid');
    expect(ph.tagName).not.toBe('BUTTON');
  });

  it('shows the two numbers: a on top, the × sign and b under it, in ones-first columns', () => {
    const hx = start(makeSpec(358, 47));
    expect(q(hx, 'tower-row-a').textContent).toBe('358');
    expect(q(hx, 'tower-row-b').textContent).toBe('×47');
  });

  it('shows the + sign on the second floor row', () => {
    const hx = start(makeSpec(47, 36));
    expect(q(hx, 'tower-floor-1').textContent).toBe('+0');
    expect(q(hx, 'tower-floor-0').textContent).toBe('');
  });

  it('the grid has exactly as many digit columns as the widest row, plus the sign column', () => {
    expect(q(start(makeSpec(999, 99)), 'tower-game').style.getPropertyValue('--tw-cols')).toBe('6'); // roof 98901 → 5 digits
    expect(q(start(makeSpec(47, 6)), 'tower-game').style.getPropertyValue('--tw-cols')).toBe('4');
    expect(q(start(makeSpec(2347, 6)), 'tower-game').style.getPropertyValue('--tw-cols')).toBe('6'); // 14082 → 5 digits
  });

  it('property: 300 generated exercises get exactly one cell per entry, in the entry order, and nothing else', () => {
    const rnd = lcg(11);
    for (let i = 0; i < 300; i += 1) {
      const spec = randomSpec(rnd);
      const hx = start(spec);
      const want = towerEntries(spec).map((e) => (e.cell.row === 'floor' ? cellId(e.cell.floor, e.cell.col) : `roof-cell-${e.cell.col}`));
      const got = [...hx.stage.querySelectorAll('[data-testid^="tower-cell-"], [data-testid^="roof-cell-"]')].map((e) => e.getAttribute('data-testid'));
      expect(got.slice().sort()).toEqual(want.slice().sort());
      // the first entry is active, all the others wait
      const states = want.map((id) => q(hx, id).dataset.state);
      expect(states[0]).toBe('active');
      expect(states.slice(1).every((s) => s === 'pending')).toBe(true);
      release(hx);
    }
  });

  it('asks the host for the keypad, once', () => {
    const hx = start(makeSpec(47, 6));
    expect(hx.keypad).toHaveBeenCalledTimes(1);
    expect(hx.keypad).toHaveBeenCalledWith(true);
  });
});

// ───────── solving ─────────

describe('solving with the offered taps', () => {
  for (const level of ['mul.1', 'mul.2', 'mul.3', 'mul.4'] as const) {
    for (const step of ['guided', 'plain', 'solo'] as const) {
      it(`${level} ${step}: 80 generated exercises are solved by solution(), with no wrong entry and the BigInt digits on screen`, () => {
        const rnd = lcg(level.length * 31 + step.length);
        for (let i = 0; i < 80; i += 1) {
          const spec = genTower({ itemId: `m-${level}` as MathItemId, step, seed: Math.floor(rnd() * 1e9) }, mulDef(level));
          const hx = start(spec, step);
          tapAll(hx);
          expect(hx.entries.every(Boolean)).toBe(true);
          expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
          // the screen shows the independent oracle's digits
          const o = oracle(spec.a, spec.b);
          o.floors.forEach((digits, f) => {
            digits.forEach((d, col) => expect(text(hx, cellId(f, col + f)), `${spec.a}×${spec.b} floor ${f} col ${col + f}`).toBe(String(d)));
          });
          if (o.roof) o.roof.forEach((d, col) => expect(text(hx, `roof-cell-${col}`)).toBe(String(d)));
          // and the shipped checker agrees that what is on screen is the right answer
          expect(checkTower(spec, { game: 'tower', ...readAnswer(hx) })).toEqual({ verdict: 'correct' });
          release(hx);
        }
      });
    }
  }

  it('hand-picked edge towers: 99 × 99, 999 × 99, 9999 × 9, 10001 × 9 ... and a × 1x with zeros in the product', () => {
    for (const [a, b] of [[99, 99], [998, 99], [9999, 9], [10001, 9], [11, 11], [101, 11], [505, 29], [909, 19], [25, 8], [50001, 2], [33333, 3]] as const) {
      if (a * b > 100000) continue;
      const hx = start(makeSpec(a, b));
      tapAll(hx);
      expect(hx.finishes, `${a}×${b}`).toEqual([{ correct: true, revealed: false }]);
      const o = oracle(a, b);
      if (o.roof) expect(o.roof.map((_, c) => text(hx, `roof-cell-${c}`)).reverse().join('')).toBe(String(a * b));
      else expect(o.floors[0]!.map((_, c) => text(hx, cellId(0, c))).reverse().join('')).toBe(String(a * b));
    }
  });

  it('a product that ends in 0 and a zero digit in a floor take a typed 0', () => {
    const hx = start(makeSpec(25, 8)); // 200
    expect(hx.game.solution().map((t) => t.testid)).toEqual(['mkey-0', 'mkey-0', 'mkey-2']);
    tapAll(hx);
    expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
  });

  it('the placeholder 0 is never part of the solution, the keypad types only the real digits', () => {
    const spec = makeSpec(47, 36);
    const hx = start(spec);
    expect(hx.game.solution().length).toBe(towerEntries(spec).length);
    expect(hx.game.solution().length).toBe(spec.digitsWritten);
  });
});

// ───────── the §0.1 rule, same as the column game ─────────

describe('vertical rule (gameplay §0.1)', () => {
  it('one wrong digit is still correct: the brick shakes, the host hears entry(false), then the right digit goes in', () => {
    const hx = start(makeSpec(47, 6));
    const wrong = hx.game.wrongTap()!;
    expect(wrong.testid).toMatch(/^mkey-\d$/);
    tap(hx, wrong.testid);
    expect(hx.entries).toEqual([false]);
    expect(q(hx, cellId(0, 0)).classList.contains('tw-shake')).toBe(true);
    expect(q(hx, cellId(0, 0)).dataset.state).toBe('wrong');
    expect(hx.finishes).toEqual([]);
    tapAll(hx);
    expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
    expect(hx.entries.filter((e) => !e).length).toBe(1);
  });

  it('the 2nd wrong digit in the same cell reveals the digit and is a miss (expected = the product)', () => {
    const hx = start(makeSpec(47, 6)); // 282
    tap(hx, hx.game.wrongTap()!.testid);
    tap(hx, hx.game.wrongTap()!.testid);
    expect(hx.entries).toEqual([false, false]);
    expect(hx.finishes).toEqual([{ correct: false, revealed: true, expected: '282' }]);
    expect(q(hx, cellId(0, 0)).dataset.state).toBe('revealed');
    expect(text(hx, cellId(0, 0))).toBe('2');
  });

  it('3 wrong digits in total (different cells) is a miss that reveals nothing', () => {
    const hx = start(makeSpec(47, 6)); // 2, 8, 2
    tap(hx, hx.game.wrongTap()!.testid);
    tap(hx, 'mkey-2');
    tap(hx, hx.game.wrongTap()!.testid);
    tap(hx, 'mkey-8');
    expect(hx.finishes).toEqual([]);
    tap(hx, hx.game.wrongTap()!.testid);
    expect(hx.finishes).toEqual([{ correct: false, revealed: false, expected: '282' }]);
  });

  it('two wrong digits in different cells, then fixed, still finish; the finish is not correct', () => {
    const hx = start(makeSpec(47, 6));
    tap(hx, hx.game.wrongTap()!.testid);
    tap(hx, 'mkey-2');
    tap(hx, hx.game.wrongTap()!.testid);
    tapAll(hx);
    expect(hx.finishes).toEqual([{ correct: false, revealed: false, expected: '282' }]);
    expect(hx.entries.filter((e) => !e).length).toBe(2);
  });

  it('a miss ends the exercise: later keys do nothing and finish is called once', () => {
    const hx = start(makeSpec(47, 6));
    tap(hx, hx.game.wrongTap()!.testid);
    tap(hx, hx.game.wrongTap()!.testid);
    const n = hx.entries.length;
    tap(hx, 'mkey-2');
    tap(hx, 'mkey-ok');
    tap(hx, 'mkey-back');
    expect(hx.entries.length).toBe(n);
    expect(hx.finishes.length).toBe(1);
    expect(hx.game.solution()).toEqual([]);
    expect(hx.game.wrongTap()).toBeNull();
  });

  it('keys after a correct finish do nothing', () => {
    const hx = start(makeSpec(12, 3));
    tapAll(hx);
    tap(hx, 'mkey-5');
    tap(hx, 'mkey-1');
    expect(hx.finishes.length).toBe(1);
    expect(hx.entries.every(Boolean)).toBe(true);
  });

  it('a wrong digit stays in the brick until back or the next key; back clears it and is not an entry', () => {
    const hx = start(makeSpec(12, 3)); // 36
    tap(hx, 'mkey-9'); // 6 is right
    expect(text(hx, cellId(0, 0))).toBe('9');
    tap(hx, 'mkey-back');
    expect(text(hx, cellId(0, 0))).toBe('');
    expect(q(hx, cellId(0, 0)).dataset.state).toBe('active');
    expect(hx.entries).toEqual([false]);
    tap(hx, 'mkey-6'); // right after the clear: done, and one wrong digit in total is still correct
    expect(text(hx, cellId(0, 0))).toBe('6');
    expect(q(hx, cellId(0, 0)).dataset.state).toBe('done');
    const hy = start(makeSpec(12, 3));
    tap(hx, 'mkey-3');
    expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
    tap(hy, 'mkey-9');
    tap(hy, 'mkey-6'); // without back: the next key simply replaces the wrong digit
    expect(text(hy, cellId(0, 0))).toBe('6');
    expect(q(hy, cellId(0, 0)).dataset.state).toBe('done');
  });

  it('back does not forgive a wrong digit: a second wrong one in the same brick still reveals it', () => {
    const hx = start(makeSpec(12, 3));
    tap(hx, 'mkey-9');
    tap(hx, 'mkey-back');
    tap(hx, 'mkey-9');
    expect(hx.finishes).toEqual([{ correct: false, revealed: true, expected: '36' }]);
    expect(q(hx, cellId(0, 0)).dataset.state).toBe('revealed');
  });

  it('back on an empty or finished brick does nothing, and never erases a right digit', () => {
    const hx = start(makeSpec(12, 3));
    tap(hx, 'mkey-back');
    expect(hx.entries).toEqual([]);
    tap(hx, 'mkey-6');
    tap(hx, 'mkey-back');
    expect(text(hx, cellId(0, 0))).toBe('6');
    expect(q(hx, cellId(0, 0)).dataset.state).toBe('done');
  });

  it('ok pulses the active brick without using a try', () => {
    const hx = start(makeSpec(12, 3));
    tap(hx, 'mkey-ok');
    expect(hx.entries).toEqual([]);
    expect(hx.finishes).toEqual([]);
    expect(q(hx, cellId(0, 0)).classList.contains('tw-pulse')).toBe(true);
    hx.advance(700);
    expect(q(hx, cellId(0, 0)).classList.contains('tw-pulse')).toBe(false);
  });

  it('differential: 800 random key sequences end exactly as the written rule says', () => {
    const rnd = lcg(5);
    for (let i = 0; i < 800; i += 1) {
      const spec = randomSpec(rnd);
      const hx = start(spec);
      const entries = towerEntries(spec);
      // reference model of §0.1
      let idx = 0; let wrongTotal = 0; const byCell: Record<number, number> = {};
      let verdict: 'going' | 'miss' = 'going'; let revealed = false; let finished = false;
      const nKeys = 4 + Math.floor(rnd() * 3 * entries.length);
      for (let k = 0; k < nKeys && !finished; k += 1) {
        const roll = rnd();
        const want = entries[idx]!.digit;
        const d = roll < 0.6 ? want : (want + 1 + Math.floor(rnd() * 9)) % 10;
        hx.game.onKey(String(d) as KeypadKey);
        if (d === want) {
          idx += 1;
          if (idx === entries.length) finished = true;
        } else {
          wrongTotal += 1;
          byCell[idx] = (byCell[idx] ?? 0) + 1;
          if (byCell[idx]! >= 2) { verdict = 'miss'; revealed = true; finished = true; }
          else if (wrongTotal >= 3) { verdict = 'miss'; finished = true; }
        }
      }
      if (!finished) {
        expect(hx.finishes, `seed ${spec.seed}`).toEqual([]);
        release(hx);
        continue;
      }
      const correct = verdict === 'going' && wrongTotal <= 1;
      expect(hx.finishes.length).toBe(1);
      expect(hx.finishes[0]!.correct).toBe(correct);
      expect(hx.finishes[0]!.revealed).toBe(revealed);
      if (!correct) expect(hx.finishes[0]!.expected).toBe(String(spec.answer));
      release(hx);
    }
  });
});

// ───────── help ─────────

describe('help button (gameplay §2.4)', () => {
  it('guided: always offered', () => {
    const hx = start(makeSpec(47, 6, 'guided'));
    expect(helpShown(hx)).toBe(true);
    tap(hx, 'mkey-2');
    expect(helpShown(hx)).toBe(true);
  });

  it('plain: hidden at first, appears after 1 wrong digit in the cell, then moves on with the child', () => {
    const hx = start(makeSpec(47, 6, 'plain'));
    expect(helpShown(hx)).toBe(false);
    tap(hx, hx.game.wrongTap()!.testid);
    expect(helpShown(hx)).toBe(true);
    tap(hx, 'mkey-2'); // right digit, next cell
    expect(helpShown(hx)).toBe(false);
  });

  it('a wrong digit in one cell does not unlock help in the next', () => {
    const hx = start(makeSpec(47, 6, 'solo'));
    tap(hx, hx.game.wrongTap()!.testid);
    tap(hx, 'mkey-2');
    expect(helpShown(hx)).toBe(false);
  });

  it('plain: after 15 s without input the help appears; 14.9 s is too early; input resets the wait', () => {
    const hx = start(makeSpec(47, 6, 'plain'));
    expect(TOWER_IDLE_HELP_MS).toBe(15000);
    hx.advance(14900);
    expect(helpShown(hx)).toBe(false);
    hx.advance(100);
    expect(helpShown(hx)).toBe(true);
    tap(hx, 'mkey-2'); // right: next cell, the wait starts again
    expect(helpShown(hx)).toBe(false);
    hx.advance(14000);
    tap(hx, 'mkey-ok'); // any input resets the wait
    hx.advance(14000);
    expect(helpShown(hx)).toBe(false);
    hx.advance(1000);
    expect(helpShown(hx)).toBe(true);
  });

  it('solo: help only after a wrong digit, never from idling', () => {
    const hx = start(makeSpec(47, 6, 'solo'));
    hx.advance(60000);
    expect(helpShown(hx)).toBe(false);
    expect(hx.tickers()).toBe(0); // no clock subscription is needed
    tap(hx, hx.game.wrongTap()!.testid);
    expect(helpShown(hx)).toBe(true);
  });

  it('opening it tells the host once, shows the sub-sum of the cell and never writes the digit', () => {
    const hx = start(makeSpec(47, 6, 'guided'));
    expect(bubbleShown(hx)).toBe(false);
    tap(hx, 'tower-help');
    expect(bubbleShown(hx)).toBe(true);
    expect(hx.helpOpened()).toBe(1);
    expect(equation(hx)).toBe('7×6=42');
    expect(text(hx, cellId(0, 0))).toBe('');
    expect(hx.entries).toEqual([]);
  });

  it('the sub-sum includes the carry', () => {
    const hx = start(makeSpec(47, 6, 'guided'));
    tap(hx, 'mkey-2');
    tap(hx, 'tower-help');
    expect(equation(hx)).toBe('4×6+4=28');
  });

  it('the sub-sum does not give the digit away when it is a single digit', () => {
    const hx = start(makeSpec(12, 3, 'guided'));
    tap(hx, 'tower-help');
    expect(equation(hx)).toBe('2×3=?');
  });

  it('the last column of a floor holds only the carry', () => {
    const hx = start(makeSpec(47, 6, 'guided'));
    tap(hx, 'mkey-2');
    tap(hx, 'mkey-8');
    tap(hx, 'tower-help');
    expect(q(hx, 'tower-help-bubble').textContent).toBe(MATH_TOWER.carryOnly);
    expect(has(hx, 'tower-help-bubble') && q(hx, 'tower-help-bubble').querySelector('.tw-eq')).toBeNull();
  });

  it('the roof sub-sum adds the two floors (and the placeholder 0 in the ones column)', () => {
    const hx = start(makeSpec(47, 36, 'guided')); // 282 / 141 → roof 1692
    tapAll(hx); // finishes; use a fresh run to stop at the roof
    const hy = start(makeSpec(47, 36, 'guided'));
    const upToRoof = hy.game.solution().slice(0, 3 + 3);
    for (const t of upToRoof) tap(hy, t.testid);
    tap(hy, 'tower-help');
    expect(equation(hy)).toBe('2+0=?');
    tap(hy, 'mkey-2');
    tap(hy, 'tower-help');
    expect(equation(hy)).toBe('8+1=?');
    tap(hy, 'mkey-9');
    tap(hy, 'tower-help');
    expect(equation(hy)).toBe('2+4=?'); // 282 → col 2 = 2; floor 1 col 2 = 4
  });

  it('a roof cell that only brings a digit down says so, a bare carry column says carry', () => {
    const spec = makeSpec(47, 36, 'guided');
    const crafted: TowerSpec = {
      ...spec,
      roof: spec.roof!.map((c, i) => (i === 3 ? { top: 5, bottom: null, regroupIn: 0, result: 5 } : c)),
    };
    const hx = start(crafted, 'guided');
    const roofStart = hx.game.solution().length - 4;
    // skip the floors with the real solution, then three roof digits of the crafted roof
    const taps = hx.game.solution();
    for (const t of taps.slice(0, roofStart + 3)) tap(hx, t.testid);
    tap(hx, 'tower-help');
    expect(q(hx, 'tower-help-bubble').textContent).toBe(MATH_TOWER.bringDown);
  });

  it('closes the bubble when the child moves to the next cell, and tapping the button again closes it', () => {
    const hx = start(makeSpec(47, 6, 'guided'));
    tap(hx, 'tower-help');
    expect(bubbleShown(hx)).toBe(true);
    tap(hx, 'tower-help');
    expect(bubbleShown(hx)).toBe(false);
    tap(hx, 'tower-help');
    tap(hx, 'mkey-2');
    expect(bubbleShown(hx)).toBe(false);
  });

  it('the help button is a real button of at least 48 px, with a Hebrew name and a testid', () => {
    const hx = start(makeSpec(47, 6, 'guided'));
    const btn = q(hx, 'tower-help');
    expect(btn.tagName).toBe('BUTTON');
    expect(btn.getAttribute('type')).toBe('button');
    expect(btn.getAttribute('aria-label')).toBe(MATH_TOWER.helpAria);
    const css = readFileSync('src/ui/screens/math/tower.css', 'utf8');
    const rule = /\.tw-help\s*\{[^}]*\}/.exec(css)![0];
    expect(Number(/min-width:\s*(\d+)px/.exec(rule)![1])).toBeGreaterThanOrEqual(48);
    expect(Number(/min-height:\s*(\d+)px/.exec(rule)![1])).toBeGreaterThanOrEqual(48);
  });

  it('a revealed or finished exercise has no help', () => {
    const hx = start(makeSpec(12, 3, 'guided'));
    tapAll(hx);
    expect(helpShown(hx)).toBe(false);
  });
});

// ───────── carries ─────────

describe('carry blocks', () => {
  it('a carry drops onto the next brick after the digit is right, with a tok', () => {
    const hx = start(makeSpec(47, 6)); // 7×6=42: write 2 carry 4
    expect(q(hx, 'tower-carry-0-1').dataset.state).toBe('none');
    tap(hx, 'mkey-2');
    const c = q(hx, 'tower-carry-0-1');
    expect(c.dataset.state).toBe('drop');
    expect(c.textContent).toBe('4');
    expect(c.getAttribute('aria-label')).toBe(MATH_TOWER.carryAria(4));
    expect(hx.sfx).toContain('carry-tok');
    expect(q(hx, 'tower-carry-0-2').dataset.state).toBe('none'); // not yet
    tap(hx, 'mkey-8');
    expect(q(hx, 'tower-carry-0-2').textContent).toBe('2');
  });

  it('a wrong digit drops no carry', () => {
    const hx = start(makeSpec(47, 6));
    tap(hx, 'mkey-9');
    expect(q(hx, 'tower-carry-0-1').dataset.state).toBe('none');
    expect(hx.sfx).not.toContain('carry-tok');
  });

  it('no carry, no block, no tok', () => {
    const hx = start(makeSpec(12, 3));
    tapAll(hx);
    expect(hx.sfx).not.toContain('carry-tok');
    expect(hx.stage.querySelectorAll('.tw-carry[data-state="drop"]').length).toBe(0);
  });

  it('guided outlines every place that will get a carry from the start; plain and solo outline nothing', () => {
    const g = start(makeSpec(47, 6, 'guided'));
    expect(q(g, 'tower-carry-0-1').dataset.state).toBe('slot');
    expect(q(g, 'tower-carry-0-2').dataset.state).toBe('slot');
    expect(q(g, 'tower-carry-0-1').getAttribute('aria-label')).toBe(MATH_TOWER.carrySlotAria);
    for (const step of ['plain', 'solo'] as const) {
      const hx = start(makeSpec(47, 6, step));
      expect(hx.stage.querySelectorAll('.tw-carry[data-state="slot"]').length).toBe(0);
    }
  });

  it('property: for 200 generated towers every carry cell gets its block with the right digit exactly when the previous brick is right', () => {
    const rnd = lcg(77);
    for (let i = 0; i < 200; i += 1) {
      const spec = randomSpec(rnd);
      const hx = start(spec);
      const entries = towerEntries(spec);
      const cellOf = (e: typeof entries[number]) => (e.cell.row === 'floor' ? spec.floors[e.cell.floor]!.cols[e.cell.col]! : spec.roof![e.cell.col]!);
      const carryId = (e: typeof entries[number]) => (e.cell.row === 'floor' ? `tower-carry-${e.cell.floor}-${e.cell.col}` : `roof-carry-${e.cell.col}`);
      const expectedCarries = entries.filter((e) => cellOf(e).regroupIn > 0);
      // every carry place exists from the start
      for (const e of expectedCarries) expect(has(hx, carryId(e))).toBe(true);
      let drops = 0;
      entries.forEach((e, k) => {
        tap(hx, `mkey-${e.digit}`);
        const next = entries[k + 1];
        if (next && cellOf(next).regroupIn > 0 && next.cell.row === e.cell.row
          && (next.cell.row === 'roof' || (next.cell as { floor: number }).floor === (e.cell as { floor: number }).floor)) {
          const el = q(hx, carryId(next));
          expect(el.dataset.state).toBe('drop');
          expect(el.textContent).toBe(String(cellOf(next).regroupIn));
          drops += 1;
        }
      });
      expect(drops).toBe(expectedCarries.length);
      release(hx);
    }
  });
});

// ───────── the placeholder zero ─────────

describe('placeholder zero', () => {
  it('is laid from the start in every step, in the ones column of the second floor, and cannot be tapped', () => {
    for (const step of ['guided', 'plain', 'solo'] as const) {
      const hx = start(makeSpec(47, 36, step));
      const ph = q(hx, 'placeholder-zero');
      expect(ph.dataset.state).toBe('laid');
      expect(ph.closest('[data-testid="tower-floor-1"]')).not.toBeNull();
      expect(ph.tagName).not.toBe('BUTTON');
      expect(ph.getAttribute('tabindex')).toBeNull();
    }
  });

  it('stays put and is not counted: typing never targets it, the second floor starts at the tens brick', () => {
    const hx = start(makeSpec(47, 36));
    for (const t of hx.game.solution().slice(0, 3)) tap(hx, t.testid); // floor 0
    expect(q(hx, cellId(1, 1)).dataset.state).toBe('active');
    expect(text(hx, 'placeholder-zero')).toBe('0');
  });
});

// ───────── juice ─────────

describe('feedback within the same frame', () => {
  it('a right digit slots its brick in synchronously and plays "place"', () => {
    const hx = start(makeSpec(47, 6));
    tap(hx, 'mkey-2');
    const c = q(hx, cellId(0, 0));
    expect(c.dataset.state).toBe('done');
    expect(c.classList.contains('tw-brick-in')).toBe(true);
    expect(hx.sfx).toContain('place');
  });

  it('the active brick moves to the next one at once', () => {
    const hx = start(makeSpec(47, 6));
    tap(hx, 'mkey-2');
    expect(q(hx, cellId(0, 1)).dataset.state).toBe('active');
    expect(q(hx, cellId(0, 2)).dataset.state).toBe('pending');
  });

  it('the shake class is removed again after the shake, the wrong digit stays', () => {
    const hx = start(makeSpec(47, 6));
    tap(hx, 'mkey-9');
    expect(q(hx, cellId(0, 0)).classList.contains('tw-shake')).toBe(true);
    hx.advance(700);
    expect(q(hx, cellId(0, 0)).classList.contains('tw-shake')).toBe(false);
    expect(text(hx, cellId(0, 0))).toBe('9');
  });

  it('a right digit puffs a little dust from its brick, a finished floor a big one, a wrong digit none', () => {
    const hx = start(makeSpec(47, 6)); // 282
    tap(hx, 'mkey-9');
    expect(burstFrom).not.toHaveBeenCalled();
    tap(hx, 'mkey-2');
    expect(burstFrom).toHaveBeenCalledTimes(1);
    expect(vi.mocked(burstFrom).mock.calls[0]![1]).toBe(q(hx, cellId(0, 0)));
    tap(hx, 'mkey-8');
    tap(hx, 'mkey-2'); // last brick: its own puff and the floor's
    expect(burstFrom).toHaveBeenCalledTimes(4);
    const floorPuff = vi.mocked(burstFrom).mock.calls[3]!;
    expect(floorPuff[1]).toBe(q(hx, 'tower-floor-0'));
    expect(floorPuff[2]!.count).toBeGreaterThan(vi.mocked(burstFrom).mock.calls[0]![2]!.count!);
  });

  it('a finished floor clunks into place (the roof too)', () => {
    const hx = start(makeSpec(47, 36));
    const taps = hx.game.solution();
    for (const t of taps.slice(0, 2)) tap(hx, t.testid);
    expect(q(hx, 'tower-floor-0').classList.contains('tw-floor-done')).toBe(false);
    expect(hx.sfx.filter((s) => s === 'tower-clunk').length).toBe(0);
    tap(hx, taps[2]!.testid);
    expect(q(hx, 'tower-floor-0').classList.contains('tw-floor-done')).toBe(true);
    expect(hx.sfx.filter((s) => s === 'tower-clunk').length).toBe(1);
    for (const t of taps.slice(3, 6)) tap(hx, t.testid);
    expect(q(hx, 'tower-floor-1').classList.contains('tw-floor-done')).toBe(true);
    expect(hx.sfx.filter((s) => s === 'tower-clunk').length).toBe(2);
    for (const t of taps.slice(6)) tap(hx, t.testid);
    expect(q(hx, 'tower-roof').classList.contains('tw-floor-done')).toBe(true);
    expect(hx.sfx.filter((s) => s === 'tower-clunk').length).toBe(3);
    expect(hx.finishes.length).toBe(1);
  });

  it('the game draws no flag and no roof sign beside the result row: the overlay drops the roof and flag on top of the tower', () => {
    for (const [a2, b2] of [[47, 6], [47, 36]] as const) {
      const hx = start(makeSpec(a2, b2));
      expect(hx.stage.querySelector('[data-testid="tower-flag"]')).toBeNull();
      expect(hx.stage.querySelector('.tw-flagcell, .tw-flag')).toBeNull();
      tapAll(hx);
      expect(hx.stage.querySelector('[data-testid="tower-flag"]')).toBeNull();
      expect(hx.sfx.filter((s) => s === 'tower-clunk').length).toBe(b2 < 10 ? 1 : 3);
    }
  });

  it('the finish is reported in the same tick as the last digit', () => {
    const hx = start(makeSpec(12, 3));
    tap(hx, 'mkey-6');
    expect(hx.finishes).toEqual([]);
    tap(hx, 'mkey-3');
    expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
  });

  it('the game does its own motion only with classes (reduced motion is handled by css)', () => {
    const css = readFileSync('src/ui/screens/math/tower.css', 'utf8');
    expect(css).toContain('prefers-reduced-motion');
  });
});

// ───────── test bridge ─────────

describe('test bridge', () => {
  it('autoAnswer(true) goes through the same handlers: one entry(true) per digit, then a correct finish', () => {
    const spec = makeSpec(47, 36);
    const hx = start(spec);
    hx.game.autoAnswer(true);
    expect(hx.entries).toEqual(Array(spec.digitsWritten).fill(true));
    expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
    expect(hx.sfx).toContain('place');
  });

  it('autoAnswer(false) reaches a miss through entry(false) twice in the same cell', () => {
    const hx = start(makeSpec(47, 6));
    hx.game.autoAnswer(false);
    expect(hx.entries).toEqual([false, false]);
    expect(hx.finishes).toEqual([{ correct: false, revealed: true, expected: '282' }]);
  });

  it('autoAnswer(false) after one wrong digit in the cell needs only one more', () => {
    const hx = start(makeSpec(47, 6));
    tap(hx, hx.game.wrongTap()!.testid);
    hx.game.autoAnswer(false);
    expect(hx.entries).toEqual([false, false]);
    expect(hx.finishes.length).toBe(1);
  });

  it('autoAnswer continues from the current state, and does nothing after the finish', () => {
    const hx = start(makeSpec(47, 6));
    tap(hx, 'mkey-2');
    hx.game.autoAnswer(true);
    expect(hx.finishes.length).toBe(1);
    hx.game.autoAnswer(true);
    hx.game.autoAnswer(false);
    expect(hx.finishes.length).toBe(1);
  });

  it('solution() shrinks as the child progresses and wrongTap is never the right key', () => {
    const hx = start(makeSpec(47, 6));
    expect(hx.game.solution().map((t) => t.testid)).toEqual(['mkey-2', 'mkey-8', 'mkey-2']);
    tap(hx, 'mkey-2');
    expect(hx.game.solution().map((t) => t.testid)).toEqual(['mkey-8', 'mkey-2']);
    const rnd = lcg(3);
    for (let i = 0; i < 100; i += 1) {
      const h2 = start(randomSpec(rnd));
      expect(h2.game.wrongTap()!.testid).not.toBe(h2.game.solution()[0]!.testid);
      release(h2);
    }
  });

  it('wrongTap really is wrong (entry false) and is accepted by the same handler', () => {
    const hx = start(makeSpec(358, 7));
    tap(hx, hx.game.wrongTap()!.testid);
    expect(hx.entries).toEqual([false]);
  });

  it('after a wrong digit sits in the brick, solution() still starts with the right digit for it', () => {
    const hx = start(makeSpec(47, 6));
    tap(hx, hx.game.wrongTap()!.testid);
    expect(hx.game.solution()[0]!.testid).toBe('mkey-2');
  });

  it('property: autoAnswer(true) solves 150 generated exercises and autoAnswer(false) misses all of them', () => {
    const rnd = lcg(21);
    for (let i = 0; i < 150; i += 1) {
      const spec = randomSpec(rnd);
      const a = start(spec);
      a.game.autoAnswer(true);
      expect(a.finishes).toEqual([{ correct: true, revealed: false }]);
      const b = start(spec);
      b.game.autoAnswer(false);
      expect(b.finishes).toEqual([{ correct: false, revealed: true, expected: String(spec.answer) }]);
      release(a);
      release(b);
    }
  });
});

// ───────── structure, language, accessibility ─────────

describe('structure', () => {
  it('has no focusable text input anywhere, and the whole tower is left to right', () => {
    const hx = start(makeSpec(47, 36, 'guided'));
    expect(hx.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
    expect(q(hx, 'tower-game').getAttribute('dir')).toBe('ltr');
  });

  it('the only buttons are the help button (a real button with a testid and a Hebrew name)', () => {
    const hx = start(makeSpec(47, 36, 'guided'));
    const buttons = [...hx.stage.querySelectorAll('button')];
    expect(buttons.length).toBe(1);
    expect(buttons[0]!.getAttribute('data-testid')).toBe('tower-help');
    expect(hx.stage.querySelectorAll('[tabindex]').length).toBe(0);
  });

  it('shows no Latin letters, in text or in any attribute a person could read, in every state', () => {
    const hx = start(makeSpec(47, 36, 'guided'));
    tap(hx, 'tower-help');
    tap(hx, hx.game.wrongTap()!.testid);
    for (const t of hx.game.solution().slice(0, 7)) tap(hx, t.testid);
    tap(hx, 'tower-help');
    const all = [...hx.stage.querySelectorAll('*')];
    const texts = all.map((e) => (e.children.length === 0 ? e.textContent ?? '' : ''));
    const attrs = all.flatMap((e) => ['aria-label', 'title', 'alt', 'placeholder'].map((a) => e.getAttribute(a) ?? ''));
    expect([...texts, ...attrs].filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
  });

  it('the tower, the cells and the roof carry Hebrew names', () => {
    const hx = start(makeSpec(47, 36));
    expect(q(hx, 'tower-game').getAttribute('aria-label')).toBe(MATH_TOWER.towerAria);
    expect(q(hx, cellId(0, 0)).getAttribute('aria-label')).toBe(MATH_TOWER.cellAria(MATH_TOWER.floorNames[0]!, MATH_TOWER.colNames[0]!, null));
    expect(q(hx, cellId(1, 2)).getAttribute('aria-label')).toBe(MATH_TOWER.cellAria(MATH_TOWER.floorNames[1]!, MATH_TOWER.colNames[2]!, null));
    expect(q(hx, 'roof-cell-3').getAttribute('aria-label')).toBe(MATH_TOWER.cellAria(MATH_TOWER.roofName, MATH_TOWER.colNames[3]!, null));
    tap(hx, 'mkey-2');
    expect(q(hx, cellId(0, 0)).getAttribute('aria-label')).toBe(MATH_TOWER.cellAria(MATH_TOWER.floorNames[0]!, MATH_TOWER.colNames[0]!, 2));
  });

  it('guided shows a one-line hint that follows the child from floor to roof; plain and solo show none', () => {
    const hx = start(makeSpec(47, 36, 'guided'));
    expect(q(hx, 'tower-hint').textContent).toBe(MATH_TOWER.hint.floorOnes);
    const taps = hx.game.solution();
    for (const t of taps.slice(0, 3)) tap(hx, t.testid);
    expect(q(hx, 'tower-hint').textContent).toBe(MATH_TOWER.hint.floorTens);
    for (const t of taps.slice(3, 6)) tap(hx, t.testid);
    expect(q(hx, 'tower-hint').textContent).toBe(MATH_TOWER.hint.roof);
    const one = start(makeSpec(47, 6, 'guided'));
    expect(q(one, 'tower-hint').textContent).toBe(MATH_TOWER.hint.single);
    for (const step of ['plain', 'solo'] as const) expect(has(start(makeSpec(47, 36, step)), 'tower-hint')).toBe(false);
  });

  it('guided outlines the current floor; the outline follows the child', () => {
    const hx = start(makeSpec(47, 36, 'guided'));
    expect(q(hx, 'tower-floor-0').dataset.current).toBe('true');
    expect(q(hx, 'tower-floor-1').dataset.current).toBe('false');
    for (const t of hx.game.solution().slice(0, 3)) tap(hx, t.testid);
    expect(q(hx, 'tower-floor-0').dataset.current).toBe('false');
    expect(q(hx, 'tower-floor-1').dataset.current).toBe('true');
    const plain = start(makeSpec(47, 36, 'plain'));
    expect(q(plain, 'tower-floor-0').dataset.current).toBeUndefined();
  });

  it('every game testid listed in the plan exists', () => {
    const hx = start(makeSpec(47, 36));
    for (const id of ['tower-cell-0-0', 'roof-cell-0', 'placeholder-zero']) expect(has(hx, id)).toBe(true);
  });

  it('the css keeps digits at 40 px or more, uses the clear font and logical properties only', () => {
    const css = readFileSync('src/ui/screens/math/tower.css', 'utf8');
    const digit = /\.tw-digit\s*\{[^}]*font-size:\s*(\d+)px/.exec(css);
    expect(digit).not.toBeNull();
    expect(Number(digit![1])).toBeGreaterThanOrEqual(40);
    expect(css).toContain('var(--font-clear)');
    expect(css).not.toMatch(/(^|[\s;{])(left|right)\s*:/m);
    expect(css).not.toMatch(/(margin|padding|border)-(left|right)/);
    expect(css).not.toMatch(/text-align:\s*(left|right)/);
    expect(css).not.toMatch(/float:\s*(left|right)/);
    expect(css).not.toMatch(/(^|[\s;{])(top|bottom)\s*:/m);
  });

  it('every css class the game uses is defined', () => {
    const css = readFileSync('src/ui/screens/math/tower.css', 'utf8');
    const hx = start(makeSpec(47, 36, 'guided'));
    tap(hx, 'tower-help');
    tapAll(hx);
    const used = new Set<string>();
    hx.stage.querySelectorAll('[class]').forEach((e) => e.classList.forEach((c) => { if (c.startsWith('tw-')) used.add(c); }));
    for (const c of ['tw-shake', 'tw-pulse', 'tw-brick-in', 'tw-floor-done']) used.add(c);
    for (const c of used) expect(css, c).toContain(`.${c}`);
  });
});

// ───────── layout on a 360×640 phone ─────────

describe('layout budget', () => {
  it('the css cell size matches the numbers the budget uses', () => {
    const css = readFileSync('src/ui/screens/math/tower.css', 'utf8');
    expect(css).toMatch(/--tw-h:\s*42px/);
    expect(css).toMatch(/--tw-gap:\s*6px/);
    expect(css).toMatch(/--tw-w:\s*min\(52px/);
  });

  it('the largest tower (3 digits × 2 digits: 5 rows) fits the budget with its hint row', () => {
    const big = makeSpec(998, 99);
    expect(towerLayoutHeight(big)).toBeLessThanOrEqual(TOWER_LAYOUT_BUDGET_PX);
    expect(towerLayoutHeight(makeSpec(47, 6))).toBeLessThan(towerLayoutHeight(big));
  });

  it('every generated tower fits the budget', () => {
    const rnd = lcg(9);
    for (let i = 0; i < 500; i += 1) expect(towerLayoutHeight(randomSpec(rnd))).toBeLessThanOrEqual(TOWER_LAYOUT_BUDGET_PX);
  });

  it('even the widest tower has 6 columns of at least 40 px on a 360 px phone', () => {
    const cols = Number(q(start(makeSpec(999, 99)), 'tower-game').style.getPropertyValue('--tw-cols'));
    const stageW = 360;
    const w = Math.min(52, (stageW - 56 - (cols - 1) * 4) / cols);
    expect(cols).toBe(6);
    expect(w).toBeGreaterThanOrEqual(40);
  });
});

// ───────── round summary pieces ─────────

describe('miniature and skyline (round summary)', () => {
  it('a miniature has one block per floor plus a roof for a 2-digit multiplier, and a flag', () => {
    const one = towerMiniature(makeSpec(47, 6));
    const two = towerMiniature(makeSpec(47, 36));
    expect(one.querySelectorAll('.tw-mini-floor').length).toBe(1);
    expect(two.querySelectorAll('.tw-mini-floor').length).toBe(3);
    expect(one.querySelector('.tw-mini-flag')).not.toBeNull();
    expect(two.getAttribute('aria-label')).toBe(MATH_TOWER.miniAria(3));
    expect(two.getAttribute('data-testid')).toBe('tower-mini');
  });

  it('a skyline puts the towers side by side and names how many', () => {
    const sky = towerSkyline([makeSpec(47, 6), makeSpec(47, 36), makeSpec(358, 7)]);
    expect(sky.getAttribute('data-testid')).toBe('tower-skyline');
    expect(sky.querySelectorAll('[data-testid="tower-mini"]').length).toBe(3);
    expect(sky.getAttribute('aria-label')).toBe(MATH_TOWER.skylineAria(3));
    expect(sky.getAttribute('dir')).toBe('ltr');
  });

  it('an empty skyline is an empty row, not an error', () => {
    expect(towerSkyline([]).children.length).toBe(0);
  });

  it('has no Latin letters', () => {
    const sky = towerSkyline([makeSpec(47, 36)]);
    const all = [sky, ...sky.querySelectorAll('*')];
    expect(all.map((e) => e.getAttribute('aria-label') ?? '').filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
  });
});

// ───────── life cycle ─────────

describe('dispose', () => {
  it('unsubscribes from the clock, clears timers, removes its DOM and ignores later keys', () => {
    const hx = start(makeSpec(47, 6, 'plain'));
    expect(hx.tickers()).toBe(1);
    tap(hx, 'mkey-9'); // starts the shake timer
    hx.game.dispose();
    expect(hx.tickers()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(hx.stage.querySelector('[data-testid="tower-game"]')).toBeNull();
    tap(hx, 'mkey-2');
    hx.game.autoAnswer(true);
    expect(hx.finishes).toEqual([]);
    hx.advance(60000);
    expect(hx.finishes).toEqual([]);
  });

  it('is safe to dispose twice', () => {
    const hx = start(makeSpec(47, 6));
    hx.game.dispose();
    expect(() => hx.game.dispose()).not.toThrow();
  });

  it('a finished exercise stops listening to the clock', () => {
    const hx = start(makeSpec(12, 3, 'plain'));
    tapAll(hx);
    hx.advance(60000);
    expect(hx.finishes.length).toBe(1);
    hx.game.dispose();
    expect(hx.tickers()).toBe(0);
  });

  it('two games in a row on one stage do not leak into each other', () => {
    const stage = document.createElement('div');
    document.body.appendChild(stage);
    const a = start(makeSpec(47, 6));
    a.game.dispose();
    const b = start(makeSpec(12, 3));
    expect(b.stage.querySelectorAll('[data-testid="tower-game"]').length).toBe(1);
  });
});

// ───────── misconception line after a wrong digit (math-ladders §7) ─────────

describe('misconception line (math-ladders §7)', () => {
  const L = MATH_TOWER.slip;
  const slipShown = (hx: Harness): string => (has(hx, 'tower-slip') && !q(hx, 'tower-slip').hidden ? q(hx, 'tower-slip').textContent ?? '' : '');
  const floorCell = (floor: number, col: number) => ({ row: 'floor' as const, floor, col });
  const roofCell = (col: number) => ({ row: 'roof' as const, col });

  describe('towerSlip: which slip a wrong digit looks like', () => {
    it('a floor digit without its carry is forgot-carry (47 × 6: tens 4 × 6 + 4 = 28, without the carry 4)', () => {
      const spec = makeSpec(47, 6);
      expect(towerSlip(spec, floorCell(0, 1), 4)).toBe('forgot-carry');
      expect(towerSlip(spec, floorCell(0, 1), 3)).toBeNull();
      for (let d = 0; d <= 9; d += 1) if (d !== 2) expect(towerSlip(spec, floorCell(0, 0), d)).toBeNull(); // no carry into the ones
    });
    it('the carry-only cell of a floor left at 0 is forgot-carry', () => {
      const spec = makeSpec(47, 6); // 282: the hundreds hold only the carry 2
      expect(towerSlip(spec, floorCell(0, 2), 0)).toBe('forgot-carry');
      expect(towerSlip(spec, floorCell(0, 2), 1)).toBeNull();
    });
    it('a big carry (99 × 9: 9 × 9 + 8 = 89) is found too', () => {
      const spec = makeSpec(99, 9); // 891
      expect(towerSlip(spec, floorCell(0, 1), 1)).toBe('forgot-carry'); // 81 → 1 without the 8
    });
    it('the roof: the digit of the floors added without the shift is forgot-placeholder (47 × 36)', () => {
      const spec = makeSpec(47, 36); // 282 + 1410 = 1692; unshifted 282 + 141 = 423
      expect(towerSlip(spec, roofCell(0), 3)).toBe('forgot-placeholder');
      expect(towerSlip(spec, roofCell(1), 2)).toBe('forgot-placeholder');
      expect(towerSlip(spec, roofCell(2), 4)).toBe('forgot-placeholder');
      expect(towerSlip(spec, roofCell(0), 5)).toBeNull();
    });
    it('the roof: a digit without its carry is forgot-carry (99 × 99: 891 + 8910)', () => {
      const spec = makeSpec(99, 99); // 891 + 8910 = 9801; roof col 3: 0 + 8 + 1 = 9; without the carry 8
      expect(spec.roof![3]!.regroupIn).toBe(1);
      const unshifted = digitsOf(891 + 891); // 1782
      expect(unshifted[3]).not.toBe(8);
      expect(towerSlip(spec, roofCell(3), 8)).toBe('forgot-carry');
      // col 2 (8 + 9 + 1 = 18 → 8): without the carry 7, which is also the unshifted digit: the placeholder wins
      expect(unshifted[2]).toBe(7);
      expect(towerSlip(spec, roofCell(2), 7)).toBe('forgot-placeholder');
    });
    it('the right digit, a cell that does not exist or a non-digit is never a slip', () => {
      const spec = makeSpec(47, 6);
      expect(towerSlip(spec, floorCell(0, 1), 8)).toBeNull();
      expect(towerSlip(spec, floorCell(3, 1), 4)).toBeNull();
      expect(towerSlip(spec, floorCell(0, 9), 4)).toBeNull();
      expect(towerSlip(spec, roofCell(0), 4)).toBeNull(); // one floor: no roof
      expect(towerSlip(spec, floorCell(0, 1), 11)).toBeNull();
      expect(towerSlip(spec, floorCell(0, 1), -1)).toBeNull();
    });
    it('the placeholder cell of the second floor is never asked and never a slip', () => {
      const spec = makeSpec(47, 36);
      for (let d = 1; d <= 9; d += 1) expect(towerSlip(spec, floorCell(1, 0), d)).toBeNull();
    });
    it('property: 300 generated towers × every floor cell × every wrong digit agree with the checker on a one-digit slip', () => {
      const rnd = lcg(31);
      let tagged = 0;
      for (let run = 0; run < 300; run += 1) {
        const spec = randomSpec(rnd);
        spec.floors.forEach((f, floor) => {
          for (let col = f.shift; col < f.cols.length; col += 1) {
            for (let d = 0; d <= 9; d += 1) {
              if (d === f.cols[col]!.result) continue;
              const ans = towerAnswer(spec, true);
              ans.floors[floor]![col] = d;
              const v = checkTower(spec, ans);
              expect(v.verdict).toBe('wrong');
              const m = v.verdict === 'wrong' ? v.misconception : undefined;
              if (m === 'misaligned') continue; // the grey block is pre-laid, the screen cannot misalign
              const got = towerSlip(spec, floorCell(floor, col), d);
              expect(got, `${spec.a} × ${spec.b} floor ${floor} col ${col} digit ${d}`).toBe(m === 'other' ? null : m);
              if (got) tagged += 1;
            }
          }
        });
      }
      expect(tagged).toBeGreaterThan(100);
    });
    it('property: on the roof a one-digit forgot-carry of the checker is a known slip on screen too, and every slip is a real pattern', () => {
      const rnd = lcg(41);
      let seen = 0;
      for (let run = 0; run < 400; run += 1) {
        const spec = randomSpec(rnd);
        if (!spec.roof) continue;
        const unshifted = digitsOf(spec.floors[0]!.value + spec.floors[1]!.value);
        spec.roof.forEach((c, col) => {
          for (let d = 0; d <= 9; d += 1) {
            if (d === c.result) continue;
            const ans = towerAnswer(spec, true);
            ans.roof![col] = d;
            const v = checkTower(spec, ans);
            const m = v.verdict === 'wrong' ? v.misconception : undefined;
            const got = towerSlip(spec, roofCell(col), d);
            if (m === 'forgot-carry' || m === 'forgot-placeholder') expect(got).not.toBeNull();
            if (got === 'forgot-placeholder') expect(unshifted[col]).toBe(d);
            if (got === 'forgot-carry') {
              expect(c.regroupIn).toBeGreaterThan(0);
              expect(m).toBe('forgot-carry');
            }
            if (got) seen += 1;
          }
        });
      }
      expect(seen).toBeGreaterThan(50);
    });
    it('property: a whole roof written as the unshifted sum is the checker\'s forgot-placeholder, and each of its wrong digits says so on screen', () => {
      const rnd = lcg(43);
      let towers = 0;
      for (let run = 0; run < 300; run += 1) {
        const spec = randomSpec(rnd);
        if (!spec.roof) continue;
        const alt = spec.floors[0]!.value + spec.floors[1]!.value;
        const altD = digitsOf(alt);
        if (altD.length > spec.roof.length) continue;
        const ans = towerAnswer(spec, true);
        ans.roof = spec.roof.map((_, col) => (col < altD.length ? altD[col]! : null));
        const v = checkTower(spec, ans);
        expect(v.verdict === 'wrong' && v.misconception).toBe('forgot-placeholder');
        spec.roof.forEach((c, col) => {
          const d = altD[col];
          if (d === undefined || d === c.result) return;
          expect(towerSlip(spec, roofCell(col), d)).toBe('forgot-placeholder');
        });
        towers += 1;
      }
      expect(towers).toBeGreaterThan(30);
    });
  });

  describe('on screen', () => {
    it('a floor digit without its carry shows the carry line in the foot; the right digit clears it', () => {
      const hx = start(makeSpec(47, 6));
      key(hx, '2');
      expect(slipShown(hx)).toBe('');
      key(hx, '4');
      expect(slipShown(hx)).toBe(L.forgotCarry);
      expect(q(hx, 'tower-slip').closest('.tw-foot')).not.toBeNull();
      key(hx, '8');
      expect(slipShown(hx)).toBe('');
      key(hx, '2');
      expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
    });
    it('the roof: adding the floors without the shift shows the placeholder line', () => {
      const hx = start(makeSpec(47, 36));
      for (const t of hx.game.solution().slice(0, 6)) tap(hx, t.testid);
      key(hx, '3');
      expect(slipShown(hx)).toBe(L.forgotPlaceholder);
      key(hx, '2');
      expect(slipShown(hx)).toBe('');
    });
    it('an unmatched wrong digit shows no line and clears an earlier one; ⌫ keeps it', () => {
      const hx = start(makeSpec(47, 6));
      key(hx, '5'); // ones: no carry in
      expect(slipShown(hx)).toBe('');
      key(hx, '2');
      key(hx, '4');
      expect(slipShown(hx)).toBe(L.forgotCarry);
      key(hx, 'back');
      expect(slipShown(hx)).toBe(L.forgotCarry);
      key(hx, '3'); // 3rd wrong digit overall: a miss, with no matching line
      expect(hx.finishes.length).toBe(1);
      expect(slipShown(hx)).toBe('');
    });
    it('a miss keeps the line under the revealed digit', () => {
      const hx = start(makeSpec(47, 6));
      key(hx, '2');
      key(hx, '4');
      key(hx, '4');
      expect(hx.finishes).toEqual([{ correct: false, revealed: true, expected: '282' }]);
      expect(text(hx, cellId(0, 1))).toBe('8');
      expect(slipShown(hx)).toBe(L.forgotCarry);
    });
    it('guided: the line takes the place of the hint while it shows, the hint comes back after the right digit', () => {
      const hx = start(makeSpec(47, 6, 'guided'));
      key(hx, '2');
      key(hx, '4');
      expect(slipShown(hx)).toBe(L.forgotCarry);
      expect(q(hx, 'tower-hint').hidden).toBe(true);
      key(hx, '8');
      expect(q(hx, 'tower-hint').hidden).toBe(false);
      expect(q(hx, 'tower-hint').textContent).toBe(MATH_TOWER.hint.single);
    });
    it('shows in every step, is not help and does not change the verdict', () => {
      for (const step of ['guided', 'plain', 'solo'] as const) {
        const hx = start(makeSpec(47, 6, step));
        key(hx, '2');
        key(hx, '4');
        expect(slipShown(hx)).toBe(L.forgotCarry);
        expect(hx.helpOpened()).toBe(0);
        key(hx, '8');
        key(hx, '2');
        expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
        release(hx);
      }
    });
    it('is a polite RTL line, and the help bubble still opens over it', () => {
      const hx = start(makeSpec(47, 6));
      key(hx, '2');
      key(hx, '4');
      const el = q(hx, 'tower-slip');
      expect(el.getAttribute('aria-live')).toBe('polite');
      expect(el.closest('[dir="rtl"]')).not.toBeNull();
      tap(hx, 'tower-help');
      expect(bubbleShown(hx)).toBe(true);
      expect(slipShown(hx)).toBe(L.forgotCarry);
    });
    it('shows no Latin letters while the line is up', () => {
      const hx = start(makeSpec(47, 36, 'guided'));
      for (const t of hx.game.solution().slice(0, 6)) tap(hx, t.testid);
      key(hx, '3');
      const all = [...hx.stage.querySelectorAll('*')];
      const texts = all.map((e) => (e.children.length === 0 ? e.textContent ?? '' : ''));
      expect(texts.filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
    });
    it('property: autoAnswer(false) on 60 generated towers ends once and never throws', () => {
      const rnd = lcg(53);
      for (let run = 0; run < 60; run += 1) {
        const hx = start(randomSpec(rnd));
        hx.game.autoAnswer(false);
        expect(hx.finishes.length).toBe(1);
        release(hx);
      }
    });
  });

  describe('strings and css', () => {
    const lines = [L.forgotCarry, L.forgotPlaceholder, L.zeroTimes];
    it('are Hebrew, short, kind and never say "wrong"', () => {
      for (const s of lines) {
        expect(s).not.toMatch(/[A-Za-z]/);
        expect(s).toMatch(/[א-ת]/);
        expect(s.length).toBeLessThanOrEqual(64); // two lines of the foot on a 360 px phone
        expect(s).not.toMatch(/טעות|טעית|שגוי|לא נכון/);
        expect(s).not.toMatch(/\d\s+\d/); // two numbers joined with a space render reversed in RTL
      }
      expect(L.forgotCarry).toContain('המרה');
      expect(L.forgotPlaceholder).toContain('הבלוק האפור');
    });
    it('the line lives in the foot, so the layout budget is unchanged', () => {
      const css = readFileSync('src/ui/screens/math/tower.css', 'utf8');
      expect(css).toContain('.tw-slip');
      expect(towerLayoutHeight(makeSpec(999, 99))).toBeLessThanOrEqual(TOWER_LAYOUT_BUDGET_PX);
    });
  });
});


// ───────── mul.6: the estimate step ─────────

describe('estimate step (mul.6)', () => {
  const E = MATH_TOWER.estimate;
  /** A real mul.6 exercise from the generator. */
  const est6 = (seed: number, step: MathStep = 'plain'): TowerSpec =>
    genTower({ itemId: 'm-mul.6' as MathItemId, step, seed }, mulDef('mul.6'));
  /** 676 × 83 with the estimate 700 × 80 = 56,000 (the worked example of the worksheet). */
  const worked = (step: MathStep = 'plain', options = [5600, 56000, 560000]): TowerSpec => ({
    ...makeSpec(676, 83, step),
    estimate: { value: 56000, factors: [700, 80], options },
  });
  const tiles = (hx: Harness): HTMLElement[] => [...hx.stage.querySelectorAll<HTMLElement>('[data-testid^="estimate-tile-"]')];
  const buildHidden = (hx: Harness): boolean => Boolean(q(hx, 'tower-build').hidden);
  const lineText = (hx: Harness): string => (q(hx, 'tower-estimate-line').hidden ? '' : q(hx, 'tower-estimate-line').textContent ?? '');
  const tileIdx = (hx: Harness, value: number): number => hx.spec.estimate!.options.indexOf(value);

  it('the generator makes mul.6 with an estimate, and the worked example is 56,108', () => {
    expect(est6(1).estimate).toBeDefined();
    expect(worked().answer).toBe(56108);
  });

  it('shows three tiles with the three option values, the numbers on top and the floors not yet laid', () => {
    const hx = start(worked());
    expect(tiles(hx).map((t) => t.textContent)).toEqual(['5,600', '56,000', '560,000']);
    expect(has(hx, 'tower-row-a') && has(hx, 'tower-row-b')).toBe(true);
    expect(has(hx, 'tower-estimate')).toBe(true);
    expect(buildHidden(hx)).toBe(true);
    expect(q(hx, 'tower-estimate').hidden).toBe(false);
    expect(has(hx, 'tower-estimate-mark') && q(hx, 'tower-estimate-mark').hidden).toBe(true);
    release(hx);
  });

  it('a spec without an estimate shows no tiles, no line, no mark: mul.1-5 are unchanged', () => {
    const hx = start(makeSpec(676, 83));
    expect(tiles(hx)).toHaveLength(0);
    expect(has(hx, 'tower-estimate')).toBe(false);
    expect(has(hx, 'tower-estimate-mark')).toBe(false);
    expect(buildHidden(hx)).toBe(false);
    release(hx);
  });

  it('the tiles are real buttons of at least 48 px with a testid and a Hebrew name', () => {
    const css = readFileSync('src/ui/screens/math/tower.css', 'utf8');
    expect(css).toMatch(/--tw-tile:\s*48px/);
    expect(TOWER_METRICS.tileH).toBe(48);
    const hx = start(worked());
    for (const t of tiles(hx)) {
      expect(t.tagName).toBe('BUTTON');
      expect(t.getAttribute('aria-label')).toMatch(/[א-ת]/);
      expect(t.getAttribute('aria-label')).not.toMatch(/[A-Za-z]/);
    }
    release(hx);
  });

  it('a digit key before the pick does nothing but bounce the tiles: no entry, no brick, still picking', () => {
    const hx = start(worked());
    key(hx, '5'); key(hx, 'back'); key(hx, 'ok');
    expect(hx.entries).toEqual([]);
    expect(hx.finishes).toEqual([]);
    expect(buildHidden(hx)).toBe(true);
    release(hx);
  });

  describe('a wrong estimate never makes the outcome incorrect', () => {
    it('picking the wrong tile: no entry(false), no nudge, no finish, no wrong sound, and the tower rises', () => {
      for (const wrong of [5600, 560000]) {
        const hx = start(worked());
        tap(hx, `estimate-tile-${tileIdx(hx, wrong)}`);
        expect(hx.entries).toEqual([]);
        expect(nudges).toEqual([]);
        expect(hx.finishes).toEqual([]);
        expect(hx.sfx).not.toContain('wrong');
        expect(buildHidden(hx)).toBe(false);
        expect(q(hx, 'tower-estimate').hidden).toBe(true);
        release(hx);
      }
    });

    it('a wrong estimate and a perfect tower is a correct finish, not revealed, with no wrong entry', () => {
      for (const wrong of [5600, 560000]) {
        const hx = start(worked());
        tap(hx, `estimate-tile-${tileIdx(hx, wrong)}`);
        tapAll(hx);
        expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
        expect(hx.entries.every((e) => e)).toBe(true);
        release(hx);
      }
    });

    it('the same tower is correct whichever tile was picked (property over 120 generated mul.6, every tile)', () => {
      for (let seed = 1; seed <= 120; seed += 1) {
        const base = est6(seed, (['guided', 'plain', 'solo'] as const)[seed % 3]);
        for (let i = 0; i < 3; i += 1) {
          const hx = start(base);
          tap(hx, `estimate-tile-${i}`);
          tapAll(hx);
          expect(hx.finishes, `seed ${seed} tile ${i}`).toEqual([{ correct: true, revealed: false }]);
          expect(nudges).toEqual([]);
          release(hx);
        }
      }
    });

    it('a miss in the tower is a miss with a right estimate too, and the estimate changes nothing about it', () => {
      for (const pickedValue of [56000, 5600]) {
        const hx = start(worked());
        tap(hx, `estimate-tile-${tileIdx(hx, pickedValue)}`);
        hx.game.autoAnswer(false);
        expect(hx.finishes).toHaveLength(1);
        expect(hx.finishes[0]).toMatchObject({ correct: false, expected: '56108' });
        release(hx);
      }
    });

    it('one wrong digit after a wrong estimate is still correct (§0.1); the two never add up', () => {
      const hx = start(worked());
      tap(hx, `estimate-tile-${tileIdx(hx, 560000)}`);
      tap(hx, hx.game.wrongTap()!.testid);
      expect(hx.entries).toEqual([false]);
      tapAll(hx);
      expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
      release(hx);
    });

    it('a second tap on a tile after the pick does nothing', () => {
      const hx = start(worked());
      tap(hx, `estimate-tile-${tileIdx(hx, 56000)}`);
      const before = hx.sfx.length;
      q(hx, 'estimate-tile-0').click();
      expect(hx.sfx.length).toBe(before);
      expect(hx.finishes).toEqual([]);
      release(hx);
    });
  });

  describe('solution() includes the estimate tap', () => {
    it('starts with the right tile, then the digits: tapping exactly it solves the exercise', () => {
      const hx = start(worked());
      const taps = hx.game.solution();
      expect(taps[0]).toEqual({ testid: `estimate-tile-${tileIdx(hx, 56000)}` });
      expect(taps.length).toBe(1 + towerEntries(hx.spec).length);
      expect(taps.slice(1).every((t) => /^mkey-\d$/.test(t.testid))).toBe(true);
      for (const t of taps) tap(hx, t.testid);
      expect(hx.finishes).toEqual([{ correct: true, revealed: false }]);
      release(hx);
    });

    it('after the pick the estimate tap is gone and solution() only has the digits', () => {
      const hx = start(worked());
      tap(hx, `estimate-tile-0`);
      const taps = hx.game.solution();
      expect(taps.length).toBe(towerEntries(hx.spec).length);
      expect(taps.every((t) => /^mkey-\d$/.test(t.testid))).toBe(true);
      release(hx);
    });

    it('wrongTap() before the pick is a tile that is not the estimate, and tapping it is harmless', () => {
      const hx = start(worked());
      const w = hx.game.wrongTap()!;
      expect(w.testid).toMatch(/^estimate-tile-\d$/);
      expect(w.testid).not.toBe(hx.game.solution()[0]!.testid);
      tap(hx, w.testid);
      expect(hx.entries).toEqual([]);
      expect(hx.game.wrongTap()!.testid).toMatch(/^mkey-\d$/);
      release(hx);
    });

    it('every generated mul.6 is solved by its solution(), whatever the step (property, 150)', () => {
      for (let seed = 1; seed <= 150; seed += 1) {
        const hx = start(est6(seed, (['guided', 'plain', 'solo'] as const)[seed % 3]));
        for (const t of hx.game.solution()) tap(hx, t.testid);
        expect(hx.finishes, `seed ${seed}`).toEqual([{ correct: true, revealed: false }]);
        release(hx);
      }
    });

    it('autoAnswer goes through the same handlers: true picks the right tile, false picks a wrong one, neither counts', () => {
      const a = start(worked());
      a.game.autoAnswer(true);
      expect(a.finishes).toEqual([{ correct: true, revealed: false }]);
      expect(a.entries.every((e) => e)).toBe(true);
      const b = start(worked());
      b.game.autoAnswer(false);
      expect(b.finishes).toHaveLength(1);
      expect(b.finishes[0]!.correct).toBe(false);
      release(a); release(b);
    });
  });

  describe('feedback', () => {
    it('the right tile: a kind line, the "place" sound and gold dust; the wrong tile: the estimate shown, a soft sound, no "wrong"', () => {
      const r = start(worked());
      tap(r, `estimate-tile-${tileIdx(r, 56000)}`);
      expect(lineText(r)).toBe(E.right);
      expect(r.sfx).toContain('place');
      expect(vi.mocked(burstFrom)).toHaveBeenCalled();
      release(r);
      const w = start(worked());
      vi.mocked(burstFrom).mockClear();
      tap(w, `estimate-tile-${tileIdx(w, 5600)}`);
      expect(lineText(w)).toBe(E.near('56,000'));
      expect(w.sfx).not.toContain('wrong');
      expect(w.sfx).toContain('carry-tok');
      release(w);
    });

    it('the pick line goes with the first key, and the guided hint comes back', () => {
      const hx = start(worked('guided'));
      expect(q(hx, 'tower-hint').textContent).toBe(E.hint);
      tap(hx, `estimate-tile-0`);
      expect(lineText(hx)).not.toBe('');
      expect(q(hx, 'tower-hint').hidden).toBe(true);
      key(hx, String(hx.game.solution()[0]!.testid.slice(-1)) as KeypadKey);
      expect(lineText(hx)).toBe('');
      expect(q(hx, 'tower-hint').hidden).toBe(false);
      expect(q(hx, 'tower-hint').textContent).not.toBe(E.hint);
      release(hx);
    });

    it('the sentences are Hebrew, kind, never say "wrong" and join no two numbers with a space', () => {
      for (const s of [E.hint, E.right, E.near('56,000'), E.close('56,108', '56,000'), E.groupAria, E.tileAria('56,000')]) {
        expect(s).toMatch(/[א-ת]/);
        expect(s.replace('✔', '')).not.toMatch(/[A-Za-z]/);
        expect(s).not.toMatch(/טעות|טעית|שגוי|לא נכון/);
        expect(s).not.toMatch(/\d\s+\d/);
      }
    });
  });

  describe('the dotted line after the tower', () => {
    const solved = (spec: TowerSpec, pickValue: number): Harness => {
      const hx = start(spec);
      tap(hx, `estimate-tile-${spec.estimate!.options.indexOf(pickValue)}`);
      tapAll(hx);
      return hx;
    };

    it('reads "56,108 קרוב ל־56,000 ✔" in the foot and shows the dotted line over the tower', () => {
      const hx = solved(worked(), 56000);
      expect(lineText(hx)).toBe('56,108 קרוב ל־56,000 ✔');
      expect(q(hx, 'tower-estimate-line').closest('.tw-foot')).not.toBeNull();
      expect(q(hx, 'tower-estimate-mark').hidden).toBe(false);
      expect(q(hx, 'tower-estimate-mark').closest('.tw-build')).not.toBeNull();
      release(hx);
    });

    it('is the same line for a wrong pick: it always names the right estimate', () => {
      const hx = solved(worked(), 5600);
      expect(lineText(hx)).toBe('56,108 קרוב ל־56,000 ✔');
      release(hx);
    });

    it('the line is there when the host reads the result (it is drawn before finish)', () => {
      let seen = '';
      const sp = worked();
      const hx = start(sp);
      const orig = hx.env.finish;
      hx.env.finish = (r) => { seen = q(hx, 'tower-estimate-line').textContent ?? ''; orig(r); };
      tap(hx, 'estimate-tile-0');
      tapAll(hx);
      expect(seen).toBe('56,108 קרוב ל־56,000 ✔');
      release(hx);
    });

    it('a miss shows no check mark and no dotted line', () => {
      const hx = start(worked());
      tap(hx, `estimate-tile-${tileIdx(hx, 56000)}`);
      hx.game.autoAnswer(false);
      expect(lineText(hx)).toBe('');
      expect(q(hx, 'tower-estimate-mark').hidden).toBe(true);
      release(hx);
    });

    it('the dotted line sits at estimate / answer of the tower height, never below 0.2 and at most a hair above the roof', () => {
      expect(estimateMarkRatio(56000, 56108)).toBeCloseTo(0.998, 3);
      expect(estimateMarkRatio(60000, 56108)).toBe(1.03);
      expect(estimateMarkRatio(100, 56108)).toBe(0.2);
      expect(estimateMarkRatio(0, 5)).toBe(1);
      expect(estimateMarkRatio(5, 0)).toBe(1);
      const hx = solved(worked(), 56000);
      expect(q(hx, 'tower-estimate-mark').style.getPropertyValue('--tw-est-ratio')).toBe(String(estimateMarkRatio(56000, 56108)));
      release(hx);
    });

    it('every generated mul.6 ends with "<product> קרוב ל־<estimate> ✔" and a ratio in range (property, 150)', () => {
      for (let seed = 1; seed <= 150; seed += 1) {
        const sp = est6(seed);
        const hx = solved(sp, sp.estimate!.value);
        expect(lineText(hx), `seed ${seed}`).toBe(`${towerNumber(sp.answer)} קרוב ל־${towerNumber(sp.estimate!.value)} ✔`);
        const ratio = Number(q(hx, 'tower-estimate-mark').style.getPropertyValue('--tw-est-ratio'));
        expect(ratio).toBeGreaterThanOrEqual(0.2);
        expect(ratio).toBeLessThanOrEqual(1.03);
        release(hx);
      }
    });

    it('formats numbers the same on every phone', () => {
      expect([0, 7, 999, 1000, 56108, 100000].map(towerNumber)).toEqual(['0', '7', '999', '1,000', '56,108', '100,000']);
    });
  });

  describe('help and the clock', () => {
    it('no help button while the tiles are up, not even in guided; it comes with the tower', () => {
      const hx = start(worked('guided'));
      expect(helpShown(hx)).toBe(false);
      tap(hx, 'estimate-tile-0');
      expect(helpShown(hx)).toBe(true);
      release(hx);
    });

    it('idle time on the tiles does not unlock help, and the 15 s wait starts after the pick', () => {
      const hx = start(worked('plain'));
      hx.advance(TOWER_IDLE_HELP_MS + 1000);
      tap(hx, 'estimate-tile-0');
      expect(helpShown(hx)).toBe(false);
      hx.advance(TOWER_IDLE_HELP_MS - 100);
      expect(helpShown(hx)).toBe(false);
      hx.advance(200);
      expect(helpShown(hx)).toBe(true);
      release(hx);
    });

    it('asks for the keypad once and keeps it up during the tiles (the layout does not jump)', () => {
      const hx = start(worked());
      expect(hx.keypad.mock.calls).toEqual([[true]]);
      release(hx);
    });

    it('dispose during the pick removes everything, and a late tile tap is ignored', () => {
      const hx = start(worked());
      const t = tiles(hx)[0]!;
      hx.game.dispose();
      t.click();
      expect(hx.finishes).toEqual([]);
      expect(hx.stage.querySelector('[data-testid="tower-game"]')).toBeNull();
      hx.stage.remove();
    });
  });

  describe('structure and layout', () => {
    it('no focusable input, no Latin letters in any text or attribute, in every phase', () => {
      const hx = start(worked('guided'));
      const check = (): void => {
        expect(hx.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
        const bits: string[] = [hx.stage.textContent ?? ''];
        hx.stage.querySelectorAll('*').forEach((e) => { for (const a of ['aria-label', 'title', 'alt', 'placeholder']) bits.push(e.getAttribute(a) ?? ''); });
        expect(bits.join(' ').replace('✔', '')).not.toMatch(/[A-Za-z]/);
      };
      check();
      tap(hx, 'estimate-tile-0');
      check();
      tapAll(hx);
      check();
      expect(q(hx, 'tower-game').dir).toBe('ltr');
      expect(q(hx, 'tower-estimate-line').closest('[dir="rtl"]')).not.toBeNull();
      release(hx);
    });

    it('the 7-row layout (numbers, three tiles, two floors, roof) fits 360×640: both phases are within the budget', () => {
      const sp = worked();
      expect(towerPickHeight()).toBeLessThanOrEqual(TOWER_LAYOUT_BUDGET_PX);
      expect(towerBuildHeight(sp)).toBeLessThanOrEqual(TOWER_LAYOUT_BUDGET_PX);
      expect(towerLayoutHeight(sp)).toBeLessThanOrEqual(TOWER_LAYOUT_BUDGET_PX);
      expect(towerLayoutHeight(sp)).toBe(Math.max(towerPickHeight(), towerBuildHeight(sp)));
      // the tiles and the tower share one place: together they would not fit, so they must never show together
      expect(towerPickHeight() + towerBuildHeight(sp)).toBeGreaterThan(TOWER_LAYOUT_BUDGET_PX);
    });

    it('the tiles and the tower are never up at the same time, in any phase', () => {
      const hx = start(worked());
      const up = (): [boolean, boolean] => [!q(hx, 'tower-estimate').hidden, !buildHidden(hx)];
      expect(up()).toEqual([true, false]);
      tap(hx, 'estimate-tile-0');
      expect(up()).toEqual([false, true]);
      tapAll(hx);
      expect(up()).toEqual([false, true]);
      release(hx);
    });

    it('every generated mul.6 fits the budget (500)', () => {
      for (let seed = 1; seed <= 500; seed += 1) expect(towerLayoutHeight(est6(seed))).toBeLessThanOrEqual(TOWER_LAYOUT_BUDGET_PX);
    });

    it('the estimate foot line, the dotted line and the tiles live inside the budgeted blocks (no extra row in the css)', () => {
      const css = readFileSync('src/ui/screens/math/tower.css', 'utf8');
      expect(css).toMatch(/\.tw-est-mark\s*\{[^}]*position:\s*absolute/);
      expect(css).toMatch(/\.tw-est-line\s*\{/);
      expect(css).toMatch(/\.tw-build\[hidden\]\s*\{\s*display:\s*none/);
      expect(css).toMatch(/\.tw-est\[hidden\]\s*\{\s*display:\s*none/);
    });

    it('the css of the estimate uses logical properties and the clear font, and every class the step uses is defined', () => {
      const css = readFileSync('src/ui/screens/math/tower.css', 'utf8');
      expect(css).not.toMatch(/(^|[\s;{])(left|right|top|bottom)\s*:/m);
      expect(css).not.toMatch(/(margin|padding|border)-(left|right|top|bottom)/);
      const hx = start(worked('guided'));
      tap(hx, 'estimate-tile-0');
      tapAll(hx);
      const used = new Set<string>(['tw-est-mark-in', 'tw-est-line-in', 'tw-build-in']);
      hx.stage.querySelectorAll('[class]').forEach((e) => e.classList.forEach((c) => { if (c.startsWith('tw-')) used.add(c); }));
      for (const c of used) expect(css, c).toContain(`.${c}`);
      expect(css).toMatch(/\.tw-est-tile\[data-state="right"\]/);
      release(hx);
    });

    it('the tile number is a 40 px digit in the clear font', () => {
      const hx = start(worked());
      for (const t of tiles(hx)) expect(t.querySelector('.tw-digit')).not.toBeNull();
      release(hx);
    });
  });

  describe('zero-times slip on screen (mul.5)', () => {
    it('509 × 2: writing 2 + carry in the zero column (0 × 2 read as 2) shows the zero-times line', () => {
      const hx = start(makeSpec(509, 2));
      const zero = hx.spec.floors[0]!.cols[1]!;
      expect(zero.top).toBe(0);
      const wrong = (zero.bottom! + zero.regroupIn) % 10;
      expect(wrong).not.toBe(zero.result);
      key(hx, String(hx.game.solution()[0]!.testid.slice(-1)) as KeypadKey); // the ones digit
      key(hx, String(wrong) as KeypadKey);
      expect(q(hx, 'tower-slip').hidden).toBe(false);
      expect(q(hx, 'tower-slip').textContent).toBe(MATH_TOWER.slip.zeroTimes);
      release(hx);
    });
  });
});
