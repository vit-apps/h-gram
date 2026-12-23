// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../../src/app/contracts';
import type { Fraction, MathAnswer, MathCheck, MathStep, WellField, WellSpec } from '../../../../src/core/types';
import { MATH_WELL } from '../../../../src/i18n/math/well';
import { levelDef } from '../../../../src/math/ladders';
import { checkWell, genWell } from '../../../../src/math/well';
import type { KeypadKey, MathGameEnv, MathGameUi, MathTap } from '../../../../src/ui/screens/math/game-api';
// The particle bursts are never needed here, and the web animations they start stay alive in happy-dom (about 0.7 MB
// per game): without them thousands of games per test fit in memory.
vi.mock('../../../../src/ui/components/feedback', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../src/ui/components/feedback')>()),
  burstFrom: () => Promise.resolve(),
}));
import { boxIsComplete, createWellGame, fieldCap, IDLE_HELP_MS, POUR_STEP_MS, wellTargets } from '../../../../src/ui/screens/math/well';

// ───────────────────────── independent oracle (never calls the code under test) ─────────────────────────

const gcdOf = (a: number, b: number): number => (b === 0 ? a : gcdOf(b, a % b));

/** The right answer of a spec, worked out from the addends alone. */
function oracle(a: Fraction, b: Fraction): { N: number; D: number; whole: number; n: number } {
  const N = a.n + b.n;
  return { N, D: a.d, whole: Math.floor(N / a.d), n: N % a.d };
}

/** A hand-made spec (the fixture builder), so crafted edge cases don't depend on the generator. */
function makeSpec(
  an: number, bn: number, d: number, form: WellSpec['form'], step: MathStep = 'plain', reduce = false,
): WellSpec {
  const o = oracle({ n: an, d }, { n: bn, d });
  let expected: WellSpec['expected'];
  if (form === 'fraction') expected = { whole: 0, n: o.N, d };
  else if (form === 'fraction-or-whole') expected = o.N === d ? { whole: 1, n: 0, d } : { whole: 0, n: o.N, d };
  else expected = { whole: o.whole, n: o.n, d };
  if (reduce) {
    const g = gcdOf(expected.n, d);
    if (expected.n > 0) expected = { ...expected, n: expected.n / g, d: d / g };
  }
  return {
    game: 'well', itemId: 'm-fadd.1', step, seed: 1, timerKey: 'frac-add',
    a: { n: an, d }, b: { n: bn, d }, sum: { n: o.N, d }, form, reduce, expected,
    fields: form === 'mixed' ? ['whole', 'n', 'd'] : ['n', 'd'],
  };
}

function genSpec(level: 'fadd.1' | 'fadd.2' | 'fadd.3', seed: number, step: MathStep = 'plain', recovery = false): WellSpec {
  const def = levelDef(level)!;
  return genWell({ itemId: `m-${level}`, step, seed, ...(recovery ? { variant: 'recovery' as const } : {}) }, def);
}

// ───────────────────────── harness ─────────────────────────

interface Rig {
  stage: HTMLElement;
  env: MathGameEnv;
  now: { t: number };
  sfx: ReturnType<typeof vi.fn>;
  entry: ReturnType<typeof vi.fn>;
  finish: ReturnType<typeof vi.fn>;
  keypad: ReturnType<typeof vi.fn>;
  nudge: ReturnType<typeof vi.fn>;
  helpOpened: ReturnType<typeof vi.fn>;
  check: ReturnType<typeof vi.fn>;
  tick: (ms: number) => void;
  tickers: () => number;
}

function rig(step: MathStep = 'plain'): Rig {
  // Thousands of games run in one test and would not fit in memory: a game that is still pouring keeps its timers
  // (and its whole DOM) alive, so a new rig drops the pending timers of the games before it. A spy also remembers the
  // `this` of every call (env.stage: the whole DOM) for as long as vitest lives, so the spies are called through
  // plain arrow functions, which have no `this` to remember.
  disposeStanding();
  vi.clearAllTimers();
  const stage = document.createElement('div');
  stage.dir = 'ltr';
  document.body.appendChild(stage);
  const now = { t: 1000 };
  const ticks = new Set<(n: number) => void>();
  const sfx = vi.fn();
  const entry = vi.fn();
  const finish = vi.fn();
  const keypad = vi.fn();
  const nudge = vi.fn();
  const helpOpened = vi.fn();
  const check = vi.fn((s: WellSpec, a: MathAnswer): MathCheck => checkWell(s, a));
  const ctx = {
    audio: { sfx: (...a: unknown[]) => sfx(...a) },
    clock: {
      now: () => now.t,
      onTick: (cb: (n: number) => void) => { ticks.add(cb); return () => { ticks.delete(cb); }; },
      fake: true,
    },
    math: { check: (sp: WellSpec, an: MathAnswer) => check(sp, an) },
  } as unknown as AppCtx;
  const env = {
    ctx, stage, step,
    keypad: (...a: unknown[]) => keypad(...a),
    entry: (...a: unknown[]) => entry(...a),
    nudge: (...a: unknown[]) => nudge(...a),
    helpOpened: (...a: unknown[]) => helpOpened(...a),
    finish: (...a: unknown[]) => finish(...a),
  } as unknown as MathGameEnv;
  return {
    stage, env, now, sfx, entry, finish, keypad, nudge, helpOpened, check,
    tick: (ms) => { now.t += ms; ticks.forEach((cb) => cb(now.t)); },
    tickers: () => ticks.size,
  };
}

/** Every game started and not yet disposed: a game left standing keeps its whole DOM alive (a megabyte each in happy-dom). */
const standing = new Set<MathGameUi>();
const disposeStanding = (): void => { for (const u of standing) u.dispose(); standing.clear(); };

function start(r: Rig, spec: WellSpec): MathGameUi {
  const ui = createWellGame(r.env, { ...spec, step: r.env.step as MathStep });
  standing.add(ui);
  return ui;
}

// Walks the tree by hand: happy-dom keeps every querySelector result alive (about 0.5 MB per game), and these loops
// look at tens of thousands of games.
const findTestid = (el: Element, testid: string): HTMLElement | null => {
  for (const c of Array.from(el.children)) {
    if (c.getAttribute('data-testid') === testid) return c as HTMLElement;
    const hit = findTestid(c, testid);
    if (hit) return hit;
  }
  return null;
};
const q = (r: Rig, testid: string): HTMLElement | null => findTestid(r.stage, testid);
const must = (r: Rig, testid: string): HTMLElement => {
  const el = q(r, testid);
  if (!el) throw new Error(`no element ${testid}`);
  return el;
};
type Box = WellField;
const fieldText = (r: Rig, f: Box): string => must(r, `well-field-${f}`).textContent ?? '';
const fieldState = (r: Rig, f: Box): string | undefined => must(r, `well-field-${f}`).dataset.state;

/** One real tap: the keypad is owned by the host (onKey), everything else is clicked. */
function tap(r: Rig, ui: MathGameUi, t: MathTap): void {
  const m = /^mkey-(.+)$/.exec(t.testid);
  if (m) { ui.onKey(m[1] as KeypadKey); return; }
  must(r, t.testid).click();
}
const tapAll = (r: Rig, ui: MathGameUi): void => { for (const t of ui.solution()) tap(r, ui, t); };
const keys = (ui: MathGameUi, s: string): void => { for (const ch of s) ui.onKey(ch as KeypadKey); };
const field = (r: Rig, ui: MathGameUi, f: Box, digits: string): void => {
  must(r, `well-field-${f}`).click();
  keys(ui, digits);
};

/** Lets the pour animation run to its end. */
const finishPour = (): void => { vi.advanceTimersByTime(8000); };

/** How many sectors of a well are filled, and in which owner colours. */
function filled(r: Rig, well: number): { a: number; b: number; total: number } {
  const root = q(r, `well-${well}`);
  if (!root) return { a: 0, b: 0, total: 0 };
  const parts = [...root.querySelectorAll<SVGElement>('.well-part.is-full')];
  return {
    a: parts.filter((p) => p.getAttribute('data-owner') === 'a').length,
    b: parts.filter((p) => p.getAttribute('data-owner') === 'b').length,
    total: parts.length,
  };
}
const marked = (r: Rig): number => r.stage.querySelectorAll('.well-part.is-mark').length;

// the loops below build thousands of games: give them room when the whole suite runs in parallel
vi.setConfig({ testTimeout: 60_000 });

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '';
});
afterEach(() => {
  disposeStanding();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

// ───────────────────────── fixture oracle guards ─────────────────────────

describe('fixture builder (guards the tests below)', () => {
  it('agrees with the real generator and checker on the right answer', () => {
    for (const lvl of ['fadd.1', 'fadd.2', 'fadd.3'] as const) {
      for (let seed = 1; seed <= 200; seed += 1) {
        const g = genSpec(lvl, seed);
        const mine = makeSpec(g.a.n, g.b.n, g.a.d, g.form);
        expect(mine.expected).toEqual(g.expected);
        expect(g.a.d).toBe(g.b.d);
        expect(g.sum).toEqual({ n: g.a.n + g.b.n, d: g.a.d });
      }
    }
  });
});

// ───────────────────────── pure helpers ─────────────────────────

describe('wellTargets', () => {
  it('fraction: the sum as n/d', () => {
    expect(wellTargets(makeSpec(2, 3, 8, 'fraction'))).toEqual({ whole: '0', n: '5', d: '8' });
  });
  it('fraction-or-whole: a sum of exactly one is written as d/d (no whole box)', () => {
    expect(wellTargets(makeSpec(3, 5, 8, 'fraction-or-whole'))).toEqual({ whole: '1', n: '8', d: '8' });
    expect(wellTargets(makeSpec(1, 1, 2, 'fraction-or-whole'))).toEqual({ whole: '1', n: '2', d: '2' });
    expect(wellTargets(makeSpec(4, 5, 10, 'fraction-or-whole'))).toEqual({ whole: '0', n: '9', d: '10' });
    expect(wellTargets(makeSpec(5, 5, 10, 'fraction-or-whole'))).toEqual({ whole: '1', n: '10', d: '10' });
  });
  it('mixed: whole, remainder and denominator', () => {
    expect(wellTargets(makeSpec(5, 6, 8, 'mixed'))).toEqual({ whole: '1', n: '3', d: '8' });
    expect(wellTargets(makeSpec(9, 9, 10, 'mixed'))).toEqual({ whole: '1', n: '8', d: '10' });
  });
  it('every target is accepted by the real checker (all levels, 300 seeds each)', () => {
    for (const lvl of ['fadd.1', 'fadd.2', 'fadd.3'] as const) {
      for (let seed = 1; seed <= 300; seed += 1) {
        const s = genSpec(lvl, seed);
        const t = wellTargets(s);
        const has = s.fields.includes('whole');
        const ans: MathAnswer = { game: 'well', whole: has ? Number(t.whole) : null, n: Number(t.n), d: Number(t.d) };
        expect(checkWell(s, ans).verdict, `${lvl} #${seed}`).toBe('correct');
      }
    }
  });
});

describe('fieldCap', () => {
  it('whole: one digit', () => expect(fieldCap(makeSpec(5, 6, 8, 'mixed'), 'whole')).toBe(1));
  it('n: one digit while the parts count stays below ten, two digits from ten parts', () => {
    expect(fieldCap(makeSpec(2, 3, 8, 'fraction'), 'n')).toBe(1);
    expect(fieldCap(makeSpec(5, 4, 10, 'fraction'), 'n')).toBe(1);   // 9 parts
    expect(fieldCap(makeSpec(5, 5, 10, 'fraction-or-whole'), 'n')).toBe(2); // 10 parts
    expect(fieldCap(makeSpec(6, 6, 8, 'mixed'), 'n')).toBe(2);       // 12 parts
  });
  it('d: always two digits (so 2/8 + 3/8 = 5/16 can be written)', () => {
    expect(fieldCap(makeSpec(2, 3, 8, 'fraction'), 'd')).toBe(2);
  });
});

describe('boxIsComplete (when the child moves on by itself)', () => {
  const vals = (v: Partial<Record<'whole' | 'n' | 'd', string>>): Record<'whole' | 'n' | 'd', string> => ({ whole: '', n: '', d: '', ...v });

  it('the whole box is complete after one digit', () => {
    const s = makeSpec(5, 6, 8, 'mixed');
    for (const x of ['0', '1', '9']) expect(boxIsComplete(s, 'whole', vals({ whole: x }))).toBe(true);
  });

  it('d with tenths: 1 and 2 wait (10 and the added-denominators 20), 3 or more is complete', () => {
    const s = makeSpec(1, 2, 10, 'fraction');
    expect(boxIsComplete(s, 'd', vals({ d: '1' }))).toBe(false);
    expect(boxIsComplete(s, 'd', vals({ d: '2' }))).toBe(false);
    for (const x of ['3', '5', '9']) expect(boxIsComplete(s, 'd', vals({ d: x }))).toBe(true);
    expect(boxIsComplete(s, 'd', vals({ d: '20' }))).toBe(true);
  });

  it('d with eighths: 1 waits (16), 2 or more is complete; with fifths 1 waits (10)', () => {
    const s8 = makeSpec(2, 3, 8, 'fraction');
    expect(boxIsComplete(s8, 'd', vals({ d: '1' }))).toBe(false);
    expect(boxIsComplete(s8, 'd', vals({ d: '2' }))).toBe(true);
    const s5 = makeSpec(1, 2, 5, 'fraction');
    expect(boxIsComplete(s5, 'd', vals({ d: '1' }))).toBe(false);
  });

  it('a leading 0 never starts a useful two-digit number', () => {
    const s = makeSpec(5, 5, 10, 'fraction-or-whole');
    expect(boxIsComplete(s, 'n', vals({ n: '0' }))).toBe(true);
    expect(boxIsComplete(s, 'd', vals({ d: '0' }))).toBe(true);
  });

  it('mixed with a whole of 1 or more: the numerator is below the denominator, so one digit completes it (5/9 + 5/9 = 1 1/9)', () => {
    const s = makeSpec(5, 5, 9, 'mixed');
    expect(fieldCap(s, 'n')).toBe(2);
    expect(boxIsComplete(s, 'n', vals({ whole: '1', n: '1' }))).toBe(true);
    expect(boxIsComplete(s, 'n', vals({ whole: '2', n: '1' }))).toBe(true);
  });

  it('mixed with a whole of 0 or an empty whole: 1 waits for the improper numerator (0 10/9 is a nudge)', () => {
    const s = makeSpec(5, 5, 9, 'mixed');
    expect(boxIsComplete(s, 'n', vals({ whole: '0', n: '1' }))).toBe(false);
    expect(boxIsComplete(s, 'n', vals({ whole: '', n: '1' }))).toBe(false);
    expect(boxIsComplete(s, 'n', vals({ whole: '0', n: '2' }))).toBe(true);   // 20 > 10 parts
  });

  it('fraction with ten or more parts: 1 waits, 2 or more completes; below ten parts one digit completes', () => {
    const s = makeSpec(6, 6, 8, 'fraction');
    expect(boxIsComplete(s, 'n', vals({ n: '1' }))).toBe(false);
    expect(boxIsComplete(s, 'n', vals({ n: '2' }))).toBe(true);
    expect(boxIsComplete(makeSpec(2, 3, 8, 'fraction'), 'n', vals({ n: '1' }))).toBe(true);
  });
});

describe('continuous typing (no box taps): every answer shape lands in the right boxes', () => {
  const levels = ['fadd.1', 'fadd.2', 'fadd.3'] as const;
  const typeAndOk = (ui: MathGameUi, s: string): void => { keys(ui, s); ui.onKey('ok'); };

  it('the right answer typed digit after digit is correct (all levels, 300 seeds each)', () => {
    for (const lvl of levels) {
      for (let seed = 1; seed <= 300; seed += 1) {
        const r = rig();
        const s = genSpec(lvl, seed);
        const ui = start(r, s);
        const t = wellTargets(s);
        typeAndOk(ui, (s.fields as ('whole' | 'n' | 'd')[]).map((f) => t[f]).join(''));
        for (const f of s.fields as ('whole' | 'n' | 'd')[]) expect(fieldText(r, f), `${lvl} #${seed} ${f}`).toBe(t[f]);
        expect(r.finish.mock.calls[0]?.[0], `${lvl} #${seed}`).toMatchObject({ correct: true });
        document.body.innerHTML = '';
      }
    }
  });

  it('the added-denominators answer typed digit after digit shows its hint (all levels, 300 seeds each)', () => {
    for (const lvl of levels) {
      for (let seed = 1; seed <= 300; seed += 1) {
        const r = rig();
        const s = genSpec(lvl, seed);
        const ui = start(r, s);
        const N = s.a.n + s.b.n;
        const wrongD = String(s.a.d + s.b.d);
        typeAndOk(ui, (s.fields.includes('whole') ? '0' : '') + String(N) + wrongD);
        expect(fieldText(r, 'd'), `${lvl} #${seed}`).toBe(String(s.expected.d));   // revealed after the miss
        expect(r.finish.mock.calls[0]?.[0], `${lvl} #${seed}`).toMatchObject({ correct: false });
        expect(r.check.mock.calls[0]![1], `${lvl} #${seed}`).toMatchObject({ n: N, d: Number(wrongD) });
        expect(must(r, 'well-hint').textContent, `${lvl} #${seed}`).toBe(MATH_WELL.addedDenominators);
        document.body.innerHTML = '';
      }
    }
  });

  it('the improper form on the mixed level (0, then N/D) typed digit after digit is a nudge (300 seeds)', () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const r = rig();
      const s = genSpec('fadd.3', seed);
      const ui = start(r, s);
      typeAndOk(ui, `0${s.a.n + s.b.n}${s.a.d}`);
      expect(r.nudge, `#${seed}`).toHaveBeenCalledWith('want-mixed');
      expect(r.finish, `#${seed}`).not.toHaveBeenCalled();
      document.body.innerHTML = '';
    }
  });

  it('tenths: 1/10 + 2/10 typed as 3, 2, 0 is 3/20 and names adding the denominators', () => {
    const r = rig();
    const ui = start(r, makeSpec(1, 2, 10, 'fraction'));
    keys(ui, '32');
    expect(fieldState(r, 'd')).toBe('active');   // 2 does not end the box: 20 is still possible
    keys(ui, '0');
    expect(fieldText(r, 'd')).toBe('20');
    ui.onKey('ok');
    expect(r.check.mock.calls[0]![1]).toMatchObject({ n: 3, d: 20 });
    expect(must(r, 'well-hint').textContent).toBe(MATH_WELL.addedDenominators);
  });

  it('tenths on the mixed level: 7/10 + 5/10 typed as 0 12/20 names adding the denominators', () => {
    const r = rig();
    const ui = start(r, makeSpec(7, 5, 10, 'mixed'));
    keys(ui, '01220');
    expect([fieldText(r, 'whole'), fieldText(r, 'n'), fieldText(r, 'd')]).toEqual(['0', '12', '20']);
    ui.onKey('ok');
    expect(r.check.mock.calls[0]![1]).toMatchObject({ whole: 0, n: 12, d: 20 });
    expect(must(r, 'well-hint').textContent).toBe(MATH_WELL.addedDenominators);
  });

  it('5/9 + 5/9 typed as 1, 1, 9 is 1 1/9 and right (the 1 ends the numerator box)', () => {
    const r = rig();
    const ui = start(r, makeSpec(5, 5, 9, 'mixed'));
    keys(ui, '11');
    expect(fieldText(r, 'n')).toBe('1');
    expect(fieldState(r, 'd')).toBe('active');
    keys(ui, '9');
    ui.onKey('ok');
    expect(fieldText(r, 'n')).toBe('1');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });

  it('5/9 + 5/9 with the whole box still empty: a lone 1 waits, and ✔ moves on to the next empty box', () => {
    const r = rig();
    const ui = start(r, makeSpec(5, 5, 9, 'mixed'));
    field(r, ui, 'n', '1');
    expect(fieldState(r, 'n')).toBe('active');
    ui.onKey('ok');                                // jumps to the first empty box: the whole
    expect(r.check).not.toHaveBeenCalled();
    expect(fieldState(r, 'whole')).toBe('active');
    keys(ui, '1');                                 // whole = 1, moves on to the numerator again
    must(r, 'well-field-d').click();
    keys(ui, '9');
    ui.onKey('ok');
    expect(r.check.mock.calls[0]![1]).toMatchObject({ whole: 1, n: 1, d: 9 });
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });

  it('a numerator waiting for a second digit can still be left with ✔ and the answer submitted', () => {
    const r = rig();
    const ui = start(r, makeSpec(5, 5, 9, 'mixed'));
    keys(ui, '01');                                // whole 0: n = 1 may grow to 10
    expect(fieldState(r, 'n')).toBe('active');
    ui.onKey('ok');
    expect(fieldState(r, 'd')).toBe('active');
    keys(ui, '9');
    ui.onKey('ok');
    expect(r.check.mock.calls[0]![1]).toMatchObject({ whole: 0, n: 1, d: 9 });
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false });
  });
});

// ───────────────────────── structure, contract, RTL and no-input rules ─────────────────────────

describe('structure', () => {
  it('shows the keypad and renders an LTR stage with no focusable input', () => {
    const r = rig();
    start(r, genSpec('fadd.1', 3));
    expect(r.keypad).toHaveBeenCalledWith(true);
    const root = must(r, 'well-game');
    expect(root.getAttribute('dir')).toBe('ltr');
    expect(root.parentElement).toBe(r.stage);
    expect(r.stage.querySelectorAll('input, textarea, select, [contenteditable], [contenteditable=""], [contenteditable="true"]').length).toBe(0);
  });

  it('has the n and d boxes for fraction levels and a whole box only for mixed', () => {
    for (const lvl of ['fadd.1', 'fadd.2'] as const) {
      const r = rig();
      start(r, genSpec(lvl, 2));
      expect(q(r, 'well-field-n')).not.toBeNull();
      expect(q(r, 'well-field-d')).not.toBeNull();
      expect(q(r, 'well-field-whole')).toBeNull();
      document.body.innerHTML = '';
    }
    const r = rig();
    start(r, genSpec('fadd.3', 2));
    for (const f of ['whole', 'n', 'd']) expect(q(r, `well-field-${f}`)).not.toBeNull();
  });

  it('lays the answer out left to right: whole, then numerator over denominator', () => {
    const r = rig();
    start(r, genSpec('fadd.3', 4));
    const whole = must(r, 'well-field-whole');
    const n = must(r, 'well-field-n');
    const d = must(r, 'well-field-d');
    const order = [...r.stage.querySelectorAll('[data-testid^="well-field-"]')];
    expect(order.indexOf(whole)).toBeLessThan(order.indexOf(n));
    expect(order.indexOf(n)).toBeLessThan(order.indexOf(d));
  });

  it('every interactive element is a plain button with a data-testid', () => {
    for (const lvl of ['fadd.1', 'fadd.2', 'fadd.3'] as const) {
      for (const step of ['guided', 'plain', 'solo'] as MathStep[]) {
        const r = rig(step);
        start(r, genSpec(lvl, 5, step));
        const buttons = [...r.stage.querySelectorAll('button')];
        expect(buttons.length).toBeGreaterThanOrEqual(2);
        for (const b of buttons) {
          expect(b.getAttribute('type')).toBe('button');
          expect(b.getAttribute('data-testid'), b.outerHTML).toBeTruthy();
        }
        expect(r.stage.querySelectorAll('a, [tabindex]:not(button)').length).toBe(0);
        document.body.innerHTML = '';
      }
    }
  });

  it('testids are unique inside the stage', () => {
    const r = rig('guided');
    start(r, genSpec('fadd.3', 9, 'guided'));
    const ids = [...r.stage.querySelectorAll('[data-testid]')].map((e) => e.getAttribute('data-testid'));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has no Latin letters in any visible text or accessibility label', () => {
    for (const lvl of ['fadd.1', 'fadd.2', 'fadd.3'] as const) {
      for (const step of ['guided', 'plain', 'solo'] as MathStep[]) {
        const r = rig(step);
        const ui = start(r, genSpec(lvl, 7, step));
        ui.onKey('1');
        const texts = [r.stage.textContent ?? ''];
        r.stage.querySelectorAll('*').forEach((el) => {
          for (const a of ['aria-label', 'title', 'alt', 'placeholder', 'aria-description']) {
            const v = el.getAttribute(a);
            if (v) texts.push(v);
          }
        });
        expect(texts.filter((t) => /[A-Za-z]/.test(t))).toEqual([]);
        document.body.innerHTML = '';
      }
    }
  });

  it('keeps the correct answer out of the boxes before the child answers', () => {
    const r = rig();
    start(r, genSpec('fadd.3', 11));
    for (const f of ['whole', 'n', 'd'] as const) expect(fieldText(r, f)).toBe('');
  });

  it('the first box is active at the start', () => {
    const r = rig();
    start(r, genSpec('fadd.3', 11));
    expect(fieldState(r, 'whole')).toBe('active');
    expect(fieldState(r, 'n')).toBe('empty');
    const r2 = rig();
    start(r2, genSpec('fadd.1', 11));
    expect(fieldState(r2, 'n')).toBe('active');
  });

  it('shows the two addends as fractions in the well colours', () => {
    const r = rig();
    const s = genSpec('fadd.1', 6);
    start(r, s);
    const text = (id: string): string => must(r, id).textContent ?? '';
    expect(text('well-a')).toBe(`${s.a.n}${s.a.d}`);
    expect(text('well-b')).toBe(`${s.b.n}${s.b.d}`);
    expect(must(r, 'well-a').className).toContain('well-frac-a');
    expect(must(r, 'well-b').className).toContain('well-frac-b');
  });
});

// ───────────────────────── solving through real taps ─────────────────────────

describe('solution() taps', () => {
  it('solve every generated exercise of every level and step (3 levels × 3 steps × 150 seeds)', () => {
    for (const lvl of ['fadd.1', 'fadd.2', 'fadd.3'] as const) {
      for (const step of ['guided', 'plain', 'solo'] as MathStep[]) {
        for (let seed = 1; seed <= 150; seed += 1) {
          const r = rig(step);
          const ui = start(r, genSpec(lvl, seed, step));
          tapAll(r, ui);
          expect(r.finish, `${lvl} ${step} #${seed}`).toHaveBeenCalledTimes(1);
          expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true, revealed: false });
          expect(r.entry).toHaveBeenCalledTimes(1);
          expect(r.entry).toHaveBeenCalledWith(true);
          expect(r.nudge).not.toHaveBeenCalled();
          ui.dispose();
          document.body.innerHTML = '';
        }
      }
    }
  });

  it('solve the golden-apple recovery exercises too', () => {
    for (const lvl of ['fadd.1', 'fadd.2', 'fadd.3'] as const) {
      for (let seed = 1; seed <= 100; seed += 1) {
        const r = rig('guided');
        const ui = start(r, genSpec(lvl, seed, 'guided', true));
        tapAll(r, ui);
        expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
        document.body.innerHTML = '';
      }
    }
  });

  it('is all taps of boxes and keypad keys, ending with the check mark', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    expect(ui.solution().map((t) => t.testid)).toEqual([
      'well-field-n', 'mkey-5', 'well-field-d', 'mkey-8', 'mkey-ok',
    ]);
    const r2 = rig();
    const ui2 = start(r2, makeSpec(5, 6, 8, 'mixed'));
    expect(ui2.solution().map((t) => t.testid)).toEqual([
      'well-field-whole', 'mkey-1', 'well-field-n', 'mkey-3', 'well-field-d', 'mkey-8', 'mkey-ok',
    ]);
  });

  it('every solution tap resolves to something that exists on screen or on the keypad', () => {
    const r = rig();
    const ui = start(r, genSpec('fadd.3', 21));
    for (const t of ui.solution()) {
      if (t.testid.startsWith('mkey-')) expect(t.testid).toMatch(/^mkey-(\d|back|ok)$/);
      else expect(q(r, t.testid), t.testid).not.toBeNull();
    }
  });

  it('continues from the current state (a half-typed answer) and still solves', () => {
    const r = rig();
    const ui = start(r, makeSpec(5, 6, 8, 'mixed'));
    keys(ui, '1');
    expect(ui.solution().map((t) => t.testid)).not.toContain('mkey-1,mkey-1');
    tapAll(r, ui);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });

  it('fixes a wrong half-typed answer by deleting first, then solves', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    keys(ui, '7');           // wrong numerator, the box moved on to the denominator
    tapAll(r, ui);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
    expect(fieldText(r, 'n')).toBe('5');
  });

  it('is empty once the exercise is over', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    tapAll(r, ui);
    expect(ui.solution()).toEqual([]);
    expect(ui.wrongTap()).toBeNull();
  });

  it('sends the verdict question to ctx.math.check with the boxes the level shows', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    tapAll(r, ui);
    expect(r.check).toHaveBeenCalledTimes(1);
    expect(r.check.mock.calls[0]![1]).toEqual({ game: 'well', whole: null, n: 5, d: 8 });
    const r2 = rig();
    const ui2 = start(r2, makeSpec(5, 6, 8, 'mixed'));
    tapAll(r2, ui2);
    expect(r2.check.mock.calls[0]![1]).toEqual({ game: 'well', whole: 1, n: 3, d: 8 });
  });

  it('never decides the verdict itself: a checker that says "wrong" makes a miss', () => {
    const r = rig();
    r.check.mockReturnValue({ verdict: 'wrong', expected: '5/8' });
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    tapAll(r, ui);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, expected: '5/8' });
    const r2 = rig();
    r2.check.mockReturnValue({ verdict: 'correct' });
    const ui2 = start(r2, makeSpec(2, 3, 8, 'fraction'));
    keys(ui2, '99');
    ui2.onKey('ok');
    expect(r2.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });
});

// ───────────────────────── a wrong answer is a miss (one try) ─────────────────────────

describe('wrong answers', () => {
  it('a wrong value is a miss: entry(false), finish(correct:false) with the expected text', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    field(r, ui, 'n', '6');
    field(r, ui, 'd', '8');
    expect(r.finish).not.toHaveBeenCalled();   // nothing is judged until the check mark
    ui.onKey('ok');
    expect(r.entry).toHaveBeenCalledTimes(1);
    expect(r.entry).toHaveBeenCalledWith(false);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish.mock.calls[0]![0]).toEqual({ correct: false, revealed: false, expected: '5/8' });
  });

  it('the expected text of a mixed number is LTR display ("1 3/8")', () => {
    const r = rig();
    const ui = start(r, makeSpec(5, 6, 8, 'mixed'));
    field(r, ui, 'whole', '1');
    field(r, ui, 'n', '4');
    field(r, ui, 'd', '8');
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0].expected).toBe('1 3/8');
  });

  it('shows the right answer in the boxes after a miss', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    field(r, ui, 'n', '6');
    field(r, ui, 'd', '8');
    ui.onKey('ok');
    expect(fieldText(r, 'n')).toBe('5');
    expect(fieldText(r, 'd')).toBe('8');
    expect(fieldState(r, 'n')).toBe('reveal');
  });

  it('names "adding the denominators" with a kind hint (2/8 + 3/8 = 5/16)', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    field(r, ui, 'n', '5');
    field(r, ui, 'd', '16');
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, expected: '5/8' });
    expect(must(r, 'well-hint').textContent).toBe(MATH_WELL.addedDenominators);
  });

  it('shows the usual hint line (not the misconception) for any other miss', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    field(r, ui, 'n', '4');
    field(r, ui, 'd', '8');
    ui.onKey('ok');
    expect(must(r, 'well-hint').textContent).not.toBe(MATH_WELL.addedDenominators);
  });

  it('a heart is the host\'s business: the game reports exactly one entry', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    ui.autoAnswer(false);
    ui.onKey('ok');
    ui.onKey('ok');
    expect(r.entry).toHaveBeenCalledTimes(1);
    expect(r.finish).toHaveBeenCalledTimes(1);
  });

  it('after the end, taps and keys do nothing', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    ui.autoAnswer(false);
    const before = r.stage.innerHTML;
    ui.onKey('3');
    ui.onKey('back');
    must(r, 'well-field-n').click();
    expect(r.stage.innerHTML).toBe(before);
    const checks = r.check.mock.calls.length;
    ui.onKey('ok');
    expect(r.check.mock.calls.length).toBe(checks);   // nothing is judged again
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.entry).toHaveBeenCalledTimes(1);
  });

  it('every misconception-free wrong answer typed by real taps is a miss (200 seeds, all levels)', () => {
    for (const lvl of ['fadd.1', 'fadd.2', 'fadd.3'] as const) {
      for (let seed = 1; seed <= 200; seed += 1) {
        const r = rig();
        const s = genSpec(lvl, seed);
        const ui = start(r, s);
        const wt = wellTargets(s);
        const has = s.fields.includes('whole');
        // numerator one too big, same denominator and whole: never equal to the sum
        const n = String(Number(wt.n) + 1);
        if (n.length > fieldCap(s, 'n')) { document.body.innerHTML = ''; continue; }
        if (has) field(r, ui, 'whole', wt.whole);
        field(r, ui, 'n', n);
        field(r, ui, 'd', wt.d);
        ui.onKey('ok');
        expect(r.nudge, `${lvl} #${seed}`).not.toHaveBeenCalled();
        expect(r.finish.mock.calls[0]![0].correct, `${lvl} #${seed}`).toBe(false);
        document.body.innerHTML = '';
      }
    }
  });
});

// ───────────────────────── nudges: the right value in the wrong form uses no try ─────────────────────────

describe('nudges', () => {
  it('11/8 where a mixed number is asked: nudge want-mixed, no miss, no entry', () => {
    const r = rig();
    const ui = start(r, makeSpec(5, 6, 8, 'mixed'));
    field(r, ui, 'whole', '0');
    field(r, ui, 'n', '11');
    field(r, ui, 'd', '8');
    ui.onKey('ok');
    expect(r.nudge).toHaveBeenCalledTimes(1);
    expect(r.nudge).toHaveBeenCalledWith('want-mixed');
    expect(r.entry).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('after a nudge the boxes are empty again, the first box is active, and the child can still solve it', () => {
    const r = rig();
    const ui = start(r, makeSpec(5, 6, 8, 'mixed'));
    field(r, ui, 'whole', '0');
    field(r, ui, 'n', '11');
    field(r, ui, 'd', '8');
    ui.onKey('ok');
    for (const f of ['whole', 'n', 'd'] as const) expect(fieldText(r, f)).toBe('');
    expect(fieldState(r, 'whole')).toBe('active');
    tapAll(r, ui);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
    expect(r.entry).toHaveBeenCalledTimes(1);
    expect(r.entry).toHaveBeenCalledWith(true);
  });

  it('the child can be nudged again and again without losing anything', () => {
    const r = rig();
    const ui = start(r, makeSpec(5, 6, 8, 'mixed'));
    for (let i = 0; i < 5; i += 1) {
      field(r, ui, 'whole', '0');
      field(r, ui, 'n', '11');
      field(r, ui, 'd', '8');
      ui.onKey('ok');
    }
    expect(r.nudge).toHaveBeenCalledTimes(5);
    expect(r.entry).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('the number of the nudge is the checker\'s (want-whole)', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 2, 4, 'mixed'));    // 4/4 = 1: a whole number is asked for
    field(r, ui, 'whole', '0');
    field(r, ui, 'n', '4');
    field(r, ui, 'd', '4');
    ui.onKey('ok');
    expect(r.nudge).toHaveBeenCalledWith('want-whole');
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('the number of the nudge is the checker\'s (want-reduced)', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 4, 8, 'fraction', 'plain', true));  // 6/8 → 3/4 asked
    field(r, ui, 'n', '6');
    field(r, ui, 'd', '8');
    ui.onKey('ok');
    expect(r.nudge).toHaveBeenCalledWith('want-reduced');
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('a nudge shows the help button in every step, and the hint of the form', () => {
    for (const step of ['plain', 'solo'] as MathStep[]) {
      const r = rig(step);
      const ui = start(r, makeSpec(5, 6, 8, 'mixed', step));
      expect(must(r, 'well-help').hidden).toBe(true);
      field(r, ui, 'whole', '0');
      field(r, ui, 'n', '11');
      field(r, ui, 'd', '8');
      ui.onKey('ok');
      expect(must(r, 'well-help').hidden).toBe(false);
      document.body.innerHTML = '';
    }
  });

  it('a nudged answer in a real generated level-3 exercise: improper fraction → nudge, then 1 n/d → correct', () => {
    for (let seed = 1; seed <= 100; seed += 1) {
      const r = rig();
      const s = genSpec('fadd.3', seed);
      const ui = start(r, s);
      const N = s.a.n + s.b.n;
      if (String(N).length > fieldCap(s, 'n')) { document.body.innerHTML = ''; continue; }
      field(r, ui, 'whole', '0');
      field(r, ui, 'n', String(N));
      field(r, ui, 'd', String(s.a.d));
      ui.onKey('ok');
      expect(r.nudge, `#${seed}`).toHaveBeenCalledWith('want-mixed');
      tapAll(r, ui);
      expect(r.finish.mock.calls[0]![0], `#${seed}`).toMatchObject({ correct: true });
      document.body.innerHTML = '';
    }
  });
});

// ───────────────────────── equivalent right answers ─────────────────────────

describe('right answers in other shapes', () => {
  it('8/8 and 1/1 are both right for a sum of one whole (fraction-or-whole)', () => {
    for (const [n, d] of [['8', '8'], ['1', '1'], ['4', '4'], ['2', '2']] as const) {
      const r = rig();
      const ui = start(r, makeSpec(3, 5, 8, 'fraction-or-whole'));
      field(r, ui, 'n', n);
      field(r, ui, 'd', d);
      ui.onKey('ok');
      expect(r.finish.mock.calls[0]![0], `${n}/${d}`).toMatchObject({ correct: true });
      document.body.innerHTML = '';
    }
  });

  it('a simpler equal fraction is right (4/8 + 2/8 = 3/4)', () => {
    const r = rig();
    const ui = start(r, makeSpec(4, 2, 8, 'fraction'));
    field(r, ui, 'n', '3');
    field(r, ui, 'd', '4');
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });

  it('a two-digit numerator is typed with two digits (10/10)', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    field(r, ui, 'n', '5');
    field(r, ui, 'd', '8');
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
    // typed as "0" then "5": the n box holds two digits
    const r2 = rig();
    const s2 = makeSpec(5, 5, 10, 'fraction-or-whole');   // N = 10: two-digit numerator allowed
    const ui2 = start(r2, s2);
    field(r2, ui2, 'n', '10');
    field(r2, ui2, 'd', '10');
    ui2.onKey('ok');
    expect(r2.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });

  it('the denominator 10 is typed with two digits', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 10, 'fraction'));
    tapAll(r, ui);
    expect(fieldText(r, 'd')).toBe('10');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });
});

// ───────────────────────── typing rules ─────────────────────────

describe('typing', () => {
  it('a digit goes into the active box; a numerator that cannot grow moves on to the denominator', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    expect(fieldState(r, 'n')).toBe('active');
    keys(ui, '5');
    expect(fieldText(r, 'n')).toBe('5');
    expect(fieldState(r, 'n')).toBe('filled');
    expect(fieldState(r, 'd')).toBe('active');
    keys(ui, '8');
    expect(fieldText(r, 'd')).toBe('8');
  });

  it('the whole box takes one digit and moves on at once', () => {
    const r = rig();
    const ui = start(r, makeSpec(5, 6, 8, 'mixed'));
    keys(ui, '1');
    expect(fieldText(r, 'whole')).toBe('1');
    expect(fieldState(r, 'n')).toBe('active');
  });

  it('with ten or more parts and a whole of 0 the numerator waits for a second digit', () => {
    const r = rig();
    const ui = start(r, makeSpec(6, 6, 8, 'mixed'));   // N = 12
    keys(ui, '0');                    // whole 0: the improper 12/8 is still possible
    keys(ui, '1');
    expect(fieldState(r, 'n')).toBe('active');
    keys(ui, '2');
    expect(fieldText(r, 'n')).toBe('12');
    expect(fieldState(r, 'd')).toBe('active');
  });

  it('a digit typed into a full box replaces it', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    keys(ui, '5');
    must(r, 'well-field-n').click();
    keys(ui, '7');
    expect(fieldText(r, 'n')).toBe('7');
  });

  it('the denominator holds at most two digits; a third replaces', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    field(r, ui, 'd', '163');
    expect(fieldText(r, 'd')).toBe('3');
  });

  it('tapping a box makes it the active one', () => {
    const r = rig();
    const ui = start(r, makeSpec(5, 6, 8, 'mixed'));
    must(r, 'well-field-d').click();
    expect(fieldState(r, 'd')).toBe('active');
    keys(ui, '8');
    expect(fieldText(r, 'd')).toBe('8');
    expect(fieldText(r, 'whole')).toBe('');
  });

  it('exactly one box is active at a time', () => {
    const r = rig();
    const ui = start(r, makeSpec(5, 6, 8, 'mixed'));
    for (const seq of ['1', '3', '8']) {
      keys(ui, seq);
      const active = [...r.stage.querySelectorAll('[data-testid^="well-field-"]')].filter((e) => (e as HTMLElement).dataset.state === 'active');
      expect(active.length).toBeLessThanOrEqual(1);
    }
  });

  it('back deletes the last digit of the active box', () => {
    const r = rig();
    const ui = start(r, makeSpec(6, 6, 8, 'fraction'));   // N = 12, 2-digit n
    keys(ui, '1');
    ui.onKey('back');
    expect(fieldText(r, 'n')).toBe('');
  });

  it('back on an empty box steps to the previous box and deletes its last digit', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    keys(ui, '5');                    // n = 5, now on d (empty)
    ui.onKey('back');
    expect(fieldText(r, 'n')).toBe('');
    expect(fieldState(r, 'n')).toBe('active');
  });

  it('back with nothing typed anywhere does nothing', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    ui.onKey('back');
    expect(fieldState(r, 'n')).toBe('active');
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('the check mark with an empty box does not submit: it jumps to the first empty box', () => {
    const r = rig();
    const ui = start(r, makeSpec(5, 6, 8, 'mixed'));
    keys(ui, '1');
    keys(ui, '3');
    must(r, 'well-field-whole').click();
    ui.onKey('ok');
    expect(r.check).not.toHaveBeenCalled();
    expect(fieldState(r, 'd')).toBe('active');
    expect(r.entry).not.toHaveBeenCalled();
  });

  it('the check mark with nothing typed does not throw and does not submit', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    expect(() => ui.onKey('ok')).not.toThrow();
    expect(r.check).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('boxes carry an accessible name with the value', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    expect(must(r, 'well-field-n').getAttribute('aria-label')).toBe(MATH_WELL.fieldAria(MATH_WELL.fieldNames.n, ''));
    keys(ui, '5');
    expect(must(r, 'well-field-n').getAttribute('aria-label')).toBe(MATH_WELL.fieldAria(MATH_WELL.fieldNames.n, '5'));
  });

  it('survives any random key sequence: never throws, never finishes twice, boxes stay within their caps', () => {
    let seed = 12345;
    const rnd = (): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const all: KeypadKey[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', 'ok'];
    for (let run = 0; run < 150; run += 1) {
      const lvl = (['fadd.1', 'fadd.2', 'fadd.3'] as const)[run % 3]!;
      const r = rig((['guided', 'plain', 'solo'] as MathStep[])[run % 3]!);
      const s = genSpec(lvl, run + 1, r.env.step as MathStep);
      const ui = start(r, s);
      for (let i = 0; i < 40 && r.finish.mock.calls.length === 0; i += 1) {
        const roll = rnd();
        if (roll < 0.15 && s.fields.length) must(r, `well-field-${s.fields[Math.floor(rnd() * s.fields.length)]}`).click();
        else ui.onKey(all[Math.floor(rnd() * all.length)]!);
        for (const f of s.fields as ('whole' | 'n' | 'd')[]) expect(fieldText(r, f).length).toBeLessThanOrEqual(fieldCap(s, f));
      }
      expect(r.finish.mock.calls.length).toBeLessThanOrEqual(1);
      expect(r.entry.mock.calls.length).toBeLessThanOrEqual(1);
      document.body.innerHTML = '';
    }
  });
});

// ───────────────────────── the test bridge ─────────────────────────

describe('autoAnswer', () => {
  it('(true) reaches a correct finish through the same handlers', () => {
    for (const lvl of ['fadd.1', 'fadd.2', 'fadd.3'] as const) {
      for (let seed = 1; seed <= 60; seed += 1) {
        const r = rig();
        const ui = start(r, genSpec(lvl, seed));
        ui.autoAnswer(true);
        expect(r.finish, `${lvl} #${seed}`).toHaveBeenCalledTimes(1);
        expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
        expect(r.entry).toHaveBeenCalledWith(true);
        document.body.innerHTML = '';
      }
    }
  });

  it('(false) reaches a miss, never a nudge, through the same handlers', () => {
    for (const lvl of ['fadd.1', 'fadd.2', 'fadd.3'] as const) {
      for (let seed = 1; seed <= 100; seed += 1) {
        const r = rig();
        const ui = start(r, genSpec(lvl, seed));
        ui.autoAnswer(false);
        expect(r.nudge, `${lvl} #${seed}`).not.toHaveBeenCalled();
        expect(r.finish, `${lvl} #${seed}`).toHaveBeenCalledTimes(1);
        expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false });
        expect(r.entry).toHaveBeenCalledTimes(1);
        expect(r.entry).toHaveBeenCalledWith(false);
        document.body.innerHTML = '';
      }
    }
  });

  it('goes through ctx.math.check (the handler path), not around it', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    ui.autoAnswer(true);
    expect(r.check).toHaveBeenCalledTimes(1);
  });

  it('works from a half-typed or wrongly typed state', () => {
    const r = rig();
    const ui = start(r, makeSpec(5, 6, 8, 'mixed'));
    keys(ui, '1');
    keys(ui, '7');
    ui.autoAnswer(true);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });

  it('does nothing after the end', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    ui.autoAnswer(true);
    ui.autoAnswer(false);
    expect(r.finish).toHaveBeenCalledTimes(1);
  });
});

describe('wrongTap', () => {
  it('is a keypad digit different from the next expected digit', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    const w = ui.wrongTap()!;
    expect(w.testid).toMatch(/^mkey-\d$/);
    expect(w.testid).not.toBe('mkey-5');
  });

  it('is wrong for the entry the child is on now (follows the boxes)', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    keys(ui, '5');
    const w = ui.wrongTap()!;
    expect(w.testid).toMatch(/^mkey-\d$/);
    expect(w.testid).not.toBe('mkey-8');
  });

  it('typing it and finishing the boxes is a miss', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const r = rig();
      const s = genSpec('fadd.1', seed);
      const ui = start(r, s);
      tap(r, ui, ui.wrongTap()!);
      for (const t of ui.solution()) tap(r, ui, t);
      // the solution deletes the wrong digit and types the right ones: the exercise ends correct
      expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
      document.body.innerHTML = '';
    }
  });

  it('is null when every box already holds the right answer', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    keys(ui, '5');
    keys(ui, '8');
    expect(ui.wrongTap()).toBeNull();
  });
});

// ───────────────────────── help (🔦) ─────────────────────────

describe('help', () => {
  it('guided: always visible; plain and solo: hidden at first', () => {
    const g = rig('guided');
    start(g, makeSpec(2, 3, 8, 'fraction', 'guided'));
    expect(must(g, 'well-help').hidden).toBe(false);
    document.body.innerHTML = '';
    for (const step of ['plain', 'solo'] as MathStep[]) {
      const r = rig(step);
      start(r, makeSpec(2, 3, 8, 'fraction', step));
      expect(must(r, 'well-help').hidden).toBe(true);
      document.body.innerHTML = '';
    }
  });

  it('plain: appears after 15 s without input; input restarts the wait; solo never by idling', () => {
    const r = rig('plain');
    const ui = start(r, makeSpec(2, 3, 8, 'fraction', 'plain'));
    r.tick(IDLE_HELP_MS - 100);
    expect(must(r, 'well-help').hidden).toBe(true);
    keys(ui, '5');                 // input restarts the idle clock
    r.tick(IDLE_HELP_MS - 100);
    expect(must(r, 'well-help').hidden).toBe(true);
    r.tick(200);
    expect(must(r, 'well-help').hidden).toBe(false);
    const s = rig('solo');
    start(s, makeSpec(2, 3, 8, 'fraction', 'solo'));
    s.tick(IDLE_HELP_MS * 4);
    expect(must(s, 'well-help').hidden).toBe(true);
  });

  it('opening it shows "a + b = ?" for the numerators, never the answer, and marks helpUsed', () => {
    const r = rig('guided');
    const s = makeSpec(2, 3, 8, 'fraction', 'guided');
    start(r, s);
    must(r, 'well-help').click();
    expect(r.helpOpened).toHaveBeenCalledTimes(1);
    const bubble = must(r, 'well-help-text');
    const eq = bubble.querySelector('[data-testid="well-help-eq"]')!;
    expect(eq.textContent).toBe('2 + 3 = ?');
    expect(eq.closest('[dir="ltr"]')).not.toBeNull();
    expect(bubble.textContent).toContain(MATH_WELL.helpSameSize);
    expect(must(r, 'well-help').getAttribute('aria-pressed')).toBe('true');
  });

  it('never writes a digit into a box', () => {
    const r = rig('guided');
    start(r, makeSpec(2, 3, 8, 'fraction', 'guided'));
    must(r, 'well-help').click();
    expect(fieldText(r, 'n')).toBe('');
    expect(fieldText(r, 'd')).toBe('');
  });

  it('on the mixed level it also says that a full well is one whole', () => {
    const r = rig('guided');
    start(r, makeSpec(5, 6, 8, 'mixed', 'guided'));
    must(r, 'well-help').click();
    expect(must(r, 'well-help-text').textContent).toContain(MATH_WELL.helpFull);
  });

  it('is only a tap away: a click on it never submits or changes the boxes', () => {
    const r = rig('guided');
    const ui = start(r, makeSpec(2, 3, 8, 'fraction', 'guided'));
    keys(ui, '5');
    must(r, 'well-help').click();
    expect(fieldText(r, 'n')).toBe('5');
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('a correct answer after help is still reported as correct (the host marks helpUsed)', () => {
    const r = rig('guided');
    const ui = start(r, makeSpec(2, 3, 8, 'fraction', 'guided'));
    must(r, 'well-help').click();
    tapAll(r, ui);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
    expect(r.helpOpened).toHaveBeenCalled();
  });

  it('solo: opening the help after a nudge pours the picture so the child can count', () => {
    const r = rig('solo');
    const ui = start(r, makeSpec(5, 6, 8, 'mixed', 'solo'));
    finishPour();
    expect(filled(r, 1).total).toBe(0);
    field(r, ui, 'whole', '0');
    field(r, ui, 'n', '11');
    field(r, ui, 'd', '8');
    ui.onKey('ok');                  // nudge
    must(r, 'well-help').click();
    finishPour();
    expect(filled(r, 1).total).toBe(8);
  });
});

// ───────────────────────── the wells (the picture) ─────────────────────────

describe('wells', () => {
  it('well one has d parts; well two exists only when the sum is above one', () => {
    const r = rig();
    start(r, makeSpec(2, 3, 8, 'fraction'));
    expect(must(r, 'well-1').querySelectorAll('.well-part').length).toBe(8);
    expect(q(r, 'well-2')).toBeNull();
    const m = rig();
    start(m, makeSpec(5, 6, 8, 'mixed'));
    expect(must(m, 'well-2').querySelectorAll('.well-part').length).toBe(8);
  });

  it('the parts are in the colour of their addend: first a, then b', () => {
    const r = rig();
    const s = makeSpec(2, 3, 8, 'fraction');
    start(r, s);
    finishPour();
    expect(filled(r, 1)).toEqual({ a: 2, b: 3, total: 5 });
    const parts = [...must(r, 'well-1').querySelectorAll('.well-part.is-full')].map((p) => p.getAttribute('data-owner'));
    expect(parts).toEqual(['a', 'a', 'b', 'b', 'b']);
  });

  it('a sum of exactly one fills the well', () => {
    const r = rig();
    start(r, makeSpec(3, 5, 8, 'fraction-or-whole'));
    finishPour();
    expect(filled(r, 1).total).toBe(8);
    expect(q(r, 'well-2')).toBeNull();
  });

  it('a sum above one overflows into the second well (5/8 + 6/8: 8 + 3 parts)', () => {
    const r = rig();
    start(r, makeSpec(5, 6, 8, 'mixed'));
    finishPour();
    expect(filled(r, 1)).toEqual({ a: 5, b: 3, total: 8 });
    expect(filled(r, 2)).toEqual({ a: 0, b: 3, total: 3 });
    expect(must(r, 'well-2').dataset.open).toBe('true');
  });

  it('the second well rises only after the first one is full', () => {
    const r = rig();
    start(r, makeSpec(5, 6, 8, 'mixed'));
    expect(must(r, 'well-2').dataset.open).toBe('false');
    vi.advanceTimersByTime(POUR_STEP_MS);
    expect(must(r, 'well-2').dataset.open).toBe('false');
    finishPour();
    expect(must(r, 'well-2').dataset.open).toBe('true');
  });

  it('pours with a glug, and glugs again at the overflow', () => {
    const r = rig();
    start(r, makeSpec(2, 3, 8, 'fraction'));
    finishPour();
    expect(r.sfx.mock.calls.filter((c) => c[0] === 'well-glug').length).toBe(1);
    const m = rig();
    start(m, makeSpec(5, 6, 8, 'mixed'));
    finishPour();
    expect(m.sfx.mock.calls.filter((c) => c[0] === 'well-glug').length).toBe(2);
  });

  it('the overflow word floats above the wells and never uses the full-screen float-word that covered the pies', () => {
    const r = rig('guided');
    start(r, makeSpec(5, 6, 8, 'mixed', 'guided'));
    for (let i = 0; i < 200 && must(r, 'well-2').dataset.open !== 'true'; i += 1) vi.advanceTimersByTime(20);
    const say = must(r, 'well-say');
    expect(say.textContent).toBe(MATH_WELL.overflow);
    expect(say.classList.contains('float-word')).toBe(false);
    expect(r.stage.querySelector('.float-word')).toBeNull();
    const css = readFileSync('src/ui/screens/math/well.css', 'utf8');
    const rule = css.slice(css.indexOf('.well-say {'), css.indexOf('}', css.indexOf('.well-say {')));
    expect(rule).toMatch(/inset-block-end:\s*calc\(100%/);
    expect(rule).not.toMatch(/inset-block-start/);
  });

  it('the "full well" word is the same floating word and goes away by itself', () => {
    const r = rig('guided');
    const ui = start(r, makeSpec(4, 4, 8, 'mixed', 'guided'));
    finishPour();
    ui.autoAnswer(true);
    expect(q(r, 'well-say')?.textContent).toBe(MATH_WELL.full);
    vi.advanceTimersByTime(1500);
    expect(q(r, 'well-say')).toBeNull();
  });

  it('guided numbers the parts, counting on into the second well (1…8, then 9…11)', () => {
    const r = rig('guided');
    start(r, makeSpec(5, 6, 8, 'mixed', 'guided'));
    const nums = (id: string): string[] => [...must(r, id).querySelectorAll('.well-num')].map((e) => e.textContent ?? '');
    expect(nums('well-1')).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
    expect(nums('well-2').slice(0, 3)).toEqual(['9', '10', '11']);
    const p = rig('plain');
    start(p, makeSpec(5, 6, 8, 'mixed', 'plain'));
    expect(p.stage.querySelectorAll('.well-num').length).toBe(0);
  });

  it('solo keeps the picture hidden until the answer, then pours it as proof', () => {
    const r = rig('solo');
    const ui = start(r, makeSpec(2, 3, 8, 'fraction', 'solo'));
    finishPour();
    expect(filled(r, 1).total).toBe(0);
    expect(r.sfx.mock.calls.some((c) => c[0] === 'well-glug')).toBe(false);
    tapAll(r, ui);
    finishPour();
    expect(filled(r, 1).total).toBe(5);
  });

  it('solo pours the right picture after a miss too', () => {
    const r = rig('solo');
    const ui = start(r, makeSpec(2, 3, 8, 'fraction', 'solo'));
    ui.autoAnswer(false);
    finishPour();
    expect(filled(r, 1).total).toBe(5);
  });

  it('marks the parts the child wrote as they type, in both wells', () => {
    const r = rig('plain');
    const ui = start(r, makeSpec(5, 6, 8, 'mixed', 'plain'));
    expect(marked(r)).toBe(0);
    keys(ui, '1');                       // whole 1 = 8 parts
    expect(marked(r)).toBe(8);
    keys(ui, '3');                       // + 3 parts
    expect(marked(r)).toBe(11);
    expect(must(r, 'well-2').querySelectorAll('.well-part.is-mark').length).toBe(3);
    must(r, 'well-field-n').click();
    ui.onKey('back');
    expect(marked(r)).toBe(8);
  });

  it('the mark never goes beyond the wells that exist', () => {
    const r = rig('plain');
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    keys(ui, '5');
    expect(marked(r)).toBe(5);
    must(r, 'well-field-n').click();
    keys(ui, '9');
    expect(marked(r)).toBe(8);
  });

  it('a right answer lights the wells; a miss does not', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    tapAll(r, ui);
    expect(must(r, 'well-game').classList.contains('is-right')).toBe(true);
    const m = rig();
    const ui2 = start(m, makeSpec(2, 3, 8, 'fraction'));
    ui2.autoAnswer(false);
    expect(must(m, 'well-game').classList.contains('is-right')).toBe(false);
    expect(must(m, 'well-game').classList.contains('is-miss')).toBe(true);
  });

  it('exactly one whole: a fountain, a rainbow and the fountain sound', () => {
    const r = rig();
    const ui = start(r, makeSpec(3, 5, 8, 'fraction-or-whole'));
    tapAll(r, ui);
    expect(r.sfx.mock.calls.some((c) => c[0] === 'fountain')).toBe(true);
    expect(must(r, 'well-rainbow').dataset.show).toBe('true');
  });

  it('a sum below one has no fountain and no rainbow', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    tapAll(r, ui);
    expect(r.sfx.mock.calls.some((c) => c[0] === 'fountain')).toBe(false);
    expect(must(r, 'well-rainbow').dataset.show).toBe('false');
  });

  it('the pictures are decorative: hidden from the accessibility tree except their label', () => {
    const r = rig();
    start(r, makeSpec(2, 3, 8, 'fraction'));
    const svg = must(r, 'well-1').querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(must(r, 'well-1').getAttribute('aria-label')).toBe(MATH_WELL.wellAria);
  });
});

// ───────────────────────── lifecycle ─────────────────────────

describe('dispose', () => {
  it('removes the game, cancels every timer and unsubscribes from the clock', () => {
    const r = rig('plain');
    const ui = start(r, makeSpec(5, 6, 8, 'mixed', 'plain'));
    expect(r.tickers()).toBe(1);
    ui.dispose();
    expect(q(r, 'well-game')).toBeNull();
    expect(r.tickers()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is safe twice and after the end', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    tapAll(r, ui);
    expect(() => { ui.dispose(); ui.dispose(); }).not.toThrow();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keys after dispose do nothing', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    ui.dispose();
    ui.onKey('5');
    ui.autoAnswer(true);
    expect(r.finish).not.toHaveBeenCalled();
    expect(r.check).not.toHaveBeenCalled();
  });

  it('timers that run out after the end do not throw (pour, glow)', () => {
    const r = rig();
    const ui = start(r, makeSpec(5, 6, 8, 'mixed'));
    tapAll(r, ui);
    expect(() => finishPour()).not.toThrow();
    ui.dispose();
  });
});

// ───────────────────────── reduced motion ─────────────────────────

describe('reduced motion', () => {
  it('pours at once with no waiting', () => {
    const real = globalThis.matchMedia;
    globalThis.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia;
    try {
      const r = rig();
      start(r, makeSpec(5, 6, 8, 'mixed'));
      vi.advanceTimersByTime(1);
      expect(filled(r, 1).total).toBe(8);
    } finally {
      globalThis.matchMedia = real;
    }
  });
});

// ───────────────────────── static guards on the files ─────────────────────────

describe('css and strings', () => {
  const css = readFileSync('src/ui/screens/math/well.css', 'utf8');

  it('uses logical properties only', () => {
    const physical = css.match(/(?:margin|padding|border)-(?:left|right)\b|(?:^|[\s;{])(?:left|right)\s*:|text-align\s*:\s*(?:left|right)|float\s*:\s*(?:left|right)|background-position(?:-x)?\s*:/gm);
    expect(physical).toBeNull();
  });

  it('keeps tap targets at 48px or more and exercise digits at 40px or more', () => {
    const block = (sel: string): string => new RegExp(`${sel.replace(/[.]/g, '\\.')}\\s*\\{([^}]*)\\}`, 'm').exec(css)?.[1] ?? '';
    for (const sel of ['.well-field', '.well-help']) {
      const b = block(sel);
      const h = /min-block-size\s*:\s*(\d+)px/.exec(b);
      const w = /min-inline-size\s*:\s*(\d+)px/.exec(b);
      expect(Number(h?.[1]), `${sel} min-block-size`).toBeGreaterThanOrEqual(48);
      expect(Number(w?.[1]), `${sel} min-inline-size`).toBeGreaterThanOrEqual(48);
    }
    for (const sel of ['.well-field', '.well-frac .well-num-t', '.well-frac .well-den-t']) {
      const m = /font-size\s*:\s*(\d+)px/.exec(block(sel));
      expect(Number(m?.[1]), `${sel} font-size`).toBeGreaterThanOrEqual(40);
    }
  });

  it('uses the clear font for digits', () => {
    expect(css).toMatch(/font-family\s*:\s*var\(--font-clear\)/);
    expect(css).not.toMatch(/HgramPixel|--font-pixel/);
  });

  it('has no external resources', () => {
    expect(css).not.toMatch(/url\(|@import|https?:/);
  });

  it('has a reduced-motion rule', () => {
    expect(css).toMatch(/prefers-reduced-motion/);
  });

  it('the strings are Hebrew only (digits and math signs allowed)', () => {
    const out: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === 'string') out.push(v);
      else if (typeof v === 'function') {
        const r = (v as (...a: unknown[]) => unknown)('דוגמה', 3);
        if (typeof r === 'string') out.push(r);
      } else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(MATH_WELL);
    expect(out.length).toBeGreaterThan(15);
    expect(out.filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
    expect(out.filter((s) => s.trim() === '')).toEqual([]);
  });

  it('no string joins two numbers with a space (would render reversed in RTL)', () => {
    const out: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === 'string') out.push(v);
      else if (typeof v === 'function') out.push((v as (...a: unknown[]) => string)(3, 8));
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(MATH_WELL);
    expect(out.filter((s) => /\d\s\d/.test(s))).toEqual([]);
  });

  it('the game file has no Latin text in markup or aria labels (only testids and class names)', () => {
    const src = readFileSync('src/ui/screens/math/well.ts', 'utf8');
    const ariaLiterals = [...src.matchAll(/'aria-label'\s*:\s*'([^']*)'/g)].map((m) => m[1]!);
    expect(ariaLiterals.filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
    expect(src).not.toMatch(/<input|<textarea|contenteditable|inputmode/i);
  });
});
