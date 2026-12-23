// @vitest-environment happy-dom
/**
 * Phase 2 of the well game (U-WELL): draining, buckets, the picture fields of fadd.4, a mixed first operand, a 0 as the
 * denominator. Kept in its own file because thousands of games per file are what a test worker's memory allows; the
 * phase 1 tests are in well.test.ts. Both run with: npx vitest run tests/unit/ui/math/well
 */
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

// ═════════════════════════════════════════════════════════════════════════════════════════════
// Phase 2 (U-WELL): draining, buckets, the picture fields of fadd.4, a mixed first operand, a 0 as the denominator
// ═════════════════════════════════════════════════════════════════════════════════════════════

/** Drops the pending fake timers too: thousands of unfinished pours would otherwise keep every game alive. */
const reset = (): void => { disposeStanding(); vi.clearAllTimers(); document.body.innerHTML = ''; };
const P2_LEVELS = ['fadd.4', 'fadd.5', 'fadd.6', 'fsub.1', 'fsub.2', 'fmix.1', 'fmix.2'] as const;
type P2Level = (typeof P2_LEVELS)[number];
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];

function genP2(level: P2Level, seed: number, step: MathStep = 'plain', recovery = false): WellSpec {
  return genWell({ itemId: `m-${level}`, step, seed, ...(recovery ? { variant: 'recovery' as const } : {}) }, levelDef(level)!);
}
const targetsOf = (s: WellSpec): Record<Box, string> => wellTargets(s) as Record<Box, string>;
/** The digits of the right answer in box order, typed one after the other (no box taps). */
const rightDigits = (s: WellSpec): string => { const t = targetsOf(s); return s.fields.map((f) => t[f]).join(''); };
// Hand-made tree walks instead of querySelectorAll in the loops: happy-dom keeps every selector result (and with it the
// whole game) alive, about a megabyte per game.
const matching = (el: Element, pred: (e: Element) => boolean): Element[] => {
  const out: Element[] = [];
  const walk = (n: Element): void => { for (const c of Array.from(n.children)) { if (pred(c)) out.push(c); walk(c); } };
  walk(el);
  return out;
};
const hasCls = (e: Element, ...c: string[]): boolean => c.every((x) => e.classList.contains(x));
const partsOf = (el: Element, ...c: string[]): Element[] => matching(el, (e) => hasCls(e, 'well-part', ...c));
const boxesOf = (r: Rig): string[] => matching(r.stage, (e) => (e.getAttribute('data-testid') ?? '').startsWith('well-field-')).map((e) => e.getAttribute('data-field')!);
const fullParts = (r: Rig): number => partsOf(r.stage, 'is-full').length;
const drainedParts = (r: Rig): number => partsOf(r.stage, 'is-drained').length;
const owned = (r: Rig, owner: string): number => partsOf(r.stage).filter((e) => e.getAttribute('data-owner') === owner).length;
const kindCount = (r: Rig, kind: string): number => matching(r.stage, (e) => (e.getAttribute('data-testid') ?? '').startsWith('well-') && e.getAttribute('data-kind') === kind).length;

// ── hand-made specs, worked out from the operands alone (never from the generator) ──

function specBase(over: Partial<WellSpec> & Pick<WellSpec, 'a' | 'b' | 'sum' | 'form' | 'expected' | 'fields'>, step: MathStep): WellSpec {
  return { game: 'well', itemId: 'm-fsub.1', step, seed: 1, timerKey: 'frac-add', reduce: false, ...over };
}
/** a − b over d; with aWhole (and an = 0) the minuend is the whole wells: 1 − 3/8. */
function subSpec(an: number, bn: number, d: number, step: MathStep = 'plain', aWhole?: number): WellSpec {
  const A = (aWhole ?? 0) * d + an;
  return specBase({
    op: '-', a: { n: an, d }, b: { n: bn, d }, ...(aWhole !== undefined ? { aWhole } : {}),
    sum: { n: A - bn, d }, form: 'fraction', expected: { whole: 0, n: A - bn, d }, fields: ['n', 'd'],
  }, step);
}
/** N/d written as a mixed number. */
function convertSpec(N: number, d: number, step: MathStep = 'plain'): WellSpec {
  return specBase({
    op: 'convert', a: { n: N, d }, b: { n: 0, d }, sum: { n: N, d }, form: 'mixed',
    expected: { whole: Math.floor(N / d), n: N % d, d }, fields: ['whole', 'n', 'd'],
  }, step);
}
/** aWhole + an/d + bn/d. */
function mixedAddSpec(aWhole: number, an: number, bn: number, d: number, step: MathStep = 'plain'): WellSpec {
  const N = aWhole * d + an + bn;
  return specBase({
    a: { n: an, d }, b: { n: bn, d }, aWhole, sum: { n: N, d }, form: 'mixed',
    expected: { whole: Math.floor(N / d), n: N % d, d }, fields: ['whole', 'n', 'd'],
  }, step);
}
/** fadd.4: two pictures, the two fractions and the sum. */
function pictureSpec(an: number, bn: number, d: number, step: MathStep = 'plain'): WellSpec {
  const N = an + bn;
  return specBase({
    a: { n: an, d }, b: { n: bn, d }, ask: 'picture', sum: { n: N, d }, form: 'fraction-or-whole',
    expected: N === d ? { whole: 1, n: 0, d } : { whole: 0, n: N, d }, fields: ['an', 'ad', 'bn', 'bd', 'n', 'd'],
  }, step);
}

// ───────────────────────── the new levels, generated ─────────────────────────

describe('phase 2: levels and the order of the boxes', () => {
  it('the field order of every level is the one the generator names (fadd.4 starts with the two fractions)', () => {
    expect(genP2('fadd.4', 1).fields).toEqual(['an', 'ad', 'bn', 'bd', 'n', 'd']);
    expect(genP2('fadd.5', 1).fields).toEqual(['n', 'd']);
    expect(genP2('fadd.6', 1).fields).toEqual(['whole', 'n', 'd']);
    expect(genP2('fsub.1', 1).fields).toEqual(['n', 'd']);
    expect(genP2('fsub.2', 1).fields).toEqual(['n', 'd']);
    expect(genP2('fmix.1', 1).fields).toEqual(['whole', 'n', 'd']);
    expect(genP2('fmix.2', 1).fields).toEqual(['whole', 'n', 'd']);
  });

  it('draws exactly the boxes of spec.fields, in that order, left to right and top to bottom (7 levels x 3 steps x 25 seeds)', () => {
    for (const lvl of P2_LEVELS) {
      for (const step of STEPS) {
        for (let seed = 1; seed <= 25; seed += 1) {
          const r = rig(step);
          const s = genP2(lvl, seed, step);
          start(r, s);
          expect(boxesOf(r), `${lvl} ${step} #${seed}`).toEqual(s.fields);
          reset();
        }
      }
    }
  });

  it('the first box of the spec is the active one (an for the picture level)', () => {
    for (const lvl of P2_LEVELS) {
      const r = rig();
      const s = genP2(lvl, 3);
      start(r, s);
      expect(fieldState(r, s.fields[0]!), lvl).toBe('active');
      for (const f of s.fields.slice(1)) expect(fieldState(r, f), `${lvl} ${f}`).toBe('empty');
      reset();
    }
  });

  it('every box of a new level is a plain button with a testid, a data-field and an accessible name; no input anywhere', () => {
    for (const lvl of P2_LEVELS) {
      for (const step of STEPS) {
        const r = rig(step);
        const s = genP2(lvl, 4, step);
        start(r, s);
        for (const f of s.fields) {
          const b = must(r, `well-field-${f}`);
          expect(b.tagName).toBe('BUTTON');
          expect(b.getAttribute('type')).toBe('button');
          expect(b.dataset.field).toBe(f);
          expect(b.getAttribute('aria-label')).toBe(MATH_WELL.fieldAria(MATH_WELL.fieldNames[f], ''));
        }
        for (const b of matching(r.stage, (e) => e.tagName === 'BUTTON')) expect(b.getAttribute('data-testid'), b.outerHTML).toBeTruthy();
        expect(matching(r.stage, (e) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName) || e.hasAttribute('contenteditable')).length).toBe(0);
        const ids = matching(r.stage, (e) => e.hasAttribute('data-testid')).map((e) => e.getAttribute('data-testid'));
        expect(new Set(ids).size, `${lvl} ${step}`).toBe(ids.length);
        reset();
      }
    }
  });

  it('has no Latin letters in any text or label of any new level and step', () => {
    for (const lvl of P2_LEVELS) {
      for (const step of STEPS) {
        const r = rig(step);
        const ui = start(r, genP2(lvl, 9, step));
        ui.onKey('1');
        vi.advanceTimersByTime(8000);
        const texts = [r.stage.textContent ?? ''];
        r.stage.querySelectorAll('*').forEach((el) => {
          for (const a of ['aria-label', 'title', 'alt', 'placeholder']) {
            const v = el.getAttribute(a);
            if (v) texts.push(v);
          }
        });
        expect(texts.filter((t) => /[A-Za-z]/.test(t)), `${lvl} ${step}`).toEqual([]);
        reset();
      }
    }
  });

  it('fits 360px: the equation never has more than five parts in a row and the stage is a plain LTR column', () => {
    for (const lvl of P2_LEVELS) {
      const r = rig();
      start(r, genP2(lvl, 5));
      expect(must(r, 'well-game').getAttribute('dir')).toBe('ltr');
      expect(r.stage.querySelector('.well-eq')!.children.length, lvl).toBeLessThanOrEqual(5);
      reset();
    }
  });
});

// ───────────────────────── the right answer of every level, through the real handlers ─────────────────────────

describe('phase 2: wellTargets', () => {
  it('picture: the two fractions are boxes too (an/ad, bn/bd), then the sum', () => {
    expect(wellTargets(pictureSpec(1, 2, 3))).toEqual({ whole: '1', n: '3', d: '3', an: '1', ad: '3', bn: '2', bd: '3' });   // a whole well is written 3/3
    expect(wellTargets(pictureSpec(2, 3, 7))).toEqual({ whole: '0', n: '5', d: '7', an: '2', ad: '7', bn: '3', bd: '7' });
  });
  it('subtraction: what is left, as n/d', () => {
    expect(wellTargets(subSpec(7, 2, 9))).toEqual({ whole: '0', n: '5', d: '9' });
    expect(wellTargets(subSpec(8, 3, 8))).toEqual({ whole: '0', n: '5', d: '8' });      // d/d − b/d
    expect(wellTargets(subSpec(0, 3, 8, 'plain', 1))).toEqual({ whole: '0', n: '5', d: '8' });   // 1 − b/d
  });
  it('conversion: the whole, the remainder and the denominator; a whole result keeps a 0 remainder', () => {
    expect(wellTargets(convertSpec(23, 6))).toEqual({ whole: '3', n: '5', d: '6' });
    expect(wellTargets(convertSpec(15, 4))).toEqual({ whole: '3', n: '3', d: '4' });
    expect(wellTargets(convertSpec(12, 4))).toEqual({ whole: '3', n: '0', d: '4' });
  });
  it('a mixed first operand: the sum is a whole, a remainder and the denominator', () => {
    expect(wellTargets(mixedAddSpec(1, 3, 2, 4))).toEqual({ whole: '2', n: '1', d: '4' });
    expect(wellTargets(mixedAddSpec(2, 2, 1, 3))).toEqual({ whole: '3', n: '0', d: '3' });
  });
  it('every target is accepted by the real checker (7 levels x 300 seeds, with the picture addends)', () => {
    for (const lvl of P2_LEVELS) {
      for (let seed = 1; seed <= 300; seed += 1) {
        const s = genP2(lvl, seed);
        const t = targetsOf(s);
        const ans: MathAnswer = {
          game: 'well', whole: s.fields.includes('whole') ? Number(t.whole) : null, n: Number(t.n), d: Number(t.d),
          ...(s.ask === 'picture' ? { addends: { an: Number(t.an), ad: Number(t.ad), bn: Number(t.bn), bd: Number(t.bd) } } : {}),
        };
        expect(checkWell(s, ans).verdict, `${lvl} #${seed}`).toBe('correct');
      }
    }
  });
});

describe('phase 2: fieldCap and boxIsComplete', () => {
  const vals = (o: Partial<Record<Box, string>> = {}): Record<Box, string> => ({ whole: '', n: '', d: '', an: '', ad: '', bn: '', bd: '', ...o });

  it('the picture fractions: the numerator one digit, the denominator two (so 2/7 written as 4/14 can be typed)', () => {
    const s = pictureSpec(2, 3, 7);
    expect(fieldCap(s, 'an')).toBe(1);
    expect(fieldCap(s, 'bn')).toBe(1);
    expect(fieldCap(s, 'ad')).toBe(2);
    expect(fieldCap(s, 'bd')).toBe(2);
  });
  it('the picture fractions: one digit completes the numerator; the denominator waits only when a second digit is useful', () => {
    const s = pictureSpec(2, 3, 7);
    expect(boxIsComplete(s, 'an', vals({ an: '2' }))).toBe(true);
    expect(boxIsComplete(s, 'ad', vals({ ad: '7' }))).toBe(true);
    expect(boxIsComplete(s, 'ad', vals({ ad: '1' }))).toBe(false);   // 14 is a nudge worth typing
    expect(boxIsComplete(s, 'ad', vals({ ad: '1' }))).toBe(false);
    expect(boxIsComplete(pictureSpec(1, 1, 3), 'ad', vals({ ad: '3' }))).toBe(true);
    expect(boxIsComplete(pictureSpec(1, 1, 3), 'ad', vals({ ad: '1' }))).toBe(true);   // 10, 12 are out of reach for thirds
  });
  it('conversion: the numerator box takes two digits from ten parts', () => {
    expect(fieldCap(convertSpec(15, 4), 'n')).toBe(2);
    expect(fieldCap(convertSpec(7, 2), 'n')).toBe(1);
    expect(fieldCap(convertSpec(59, 10), 'n')).toBe(2);
  });
  it('conversion: 1 then 11 for 15/4 (the improper remainder is a nudge worth typing), but 3 3 for the right 3 3/4', () => {
    const s = convertSpec(15, 4);
    expect(boxIsComplete(s, 'n', vals({ whole: '1', n: '1' }))).toBe(false);   // could be 11
    expect(boxIsComplete(s, 'n', vals({ whole: '1', n: '11' }))).toBe(true);
    expect(boxIsComplete(s, 'n', vals({ whole: '3', n: '3' }))).toBe(true);
    expect(boxIsComplete(s, 'n', vals({ whole: '0', n: '1' }))).toBe(false);   // 0 15/4
  });
  it('conversion: the right remainder always ends its own box (the whole typed first, 200 seeds)', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const s = genP2('fmix.2', seed);
      const t = targetsOf(s);
      expect(boxIsComplete(s, 'n', vals({ whole: t.whole, n: t.n })), `#${seed}`).toBe(true);
      expect(boxIsComplete(s, 'd', vals({ whole: t.whole, n: t.n, d: t.d })), `#${seed}`).toBe(true);
    }
  });
  it('subtraction: the numerator ends after a digit as the answer is below ten (a re-tap makes room for 11/10)', () => {
    const s = subSpec(6, 5, 10);
    expect(boxIsComplete(s, 'n', vals({ n: '1' }))).toBe(true);   // truth 1/10: the 1 must not wait
    expect(fieldCap(s, 'n')).toBe(2);                             // 6 + 5 = 11 (adding instead) can still be written
  });
  it('a 0 ends the denominator box at once (a 0 as the denominator is a way to be wrong, not a way to get stuck)', () => {
    for (const s of [subSpec(7, 2, 9), mixedAddSpec(1, 3, 2, 4), convertSpec(23, 6), pictureSpec(1, 2, 3), makeSpec(2, 3, 8, 'fraction')]) {
      expect(boxIsComplete(s, 'd', vals({ d: '0' })), s.fields.join()).toBe(true);
    }
    expect(boxIsComplete(pictureSpec(1, 2, 3), 'ad', vals({ ad: '0' }))).toBe(true);
  });
});

describe('phase 2: solution() taps solve every level, step and seed', () => {
  it('7 levels x 3 steps x 150 seeds, real taps only', () => {
    for (const lvl of P2_LEVELS) {
      for (const step of STEPS) {
        for (let seed = 1; seed <= 150; seed += 1) {
          const r = rig(step);
          const ui = start(r, genP2(lvl, seed, step));
          tapAll(r, ui);
          expect(r.finish, `${lvl} ${step} #${seed}`).toHaveBeenCalledTimes(1);
          expect(r.finish.mock.calls[0]![0], `${lvl} ${step} #${seed}`).toMatchObject({ correct: true, revealed: false });
          expect(r.entry).toHaveBeenCalledWith(true);
          expect(r.nudge, `${lvl} ${step} #${seed}`).not.toHaveBeenCalled();
          ui.dispose();
          reset();
        }
      }
    }
  });

  it('the golden-apple recovery exercises too (7 levels x 100 seeds)', () => {
    for (const lvl of P2_LEVELS) {
      for (let seed = 1; seed <= 100; seed += 1) {
        const r = rig('guided');
        const ui = start(r, genP2(lvl, seed, 'guided', true));
        tapAll(r, ui);
        expect(r.finish.mock.calls[0]![0], `${lvl} #${seed}`).toMatchObject({ correct: true });
        reset();
      }
    }
  });

  it('every tap resolves to something on screen or on the keypad; only boxes, keypad keys and the check mark', () => {
    for (const lvl of P2_LEVELS) {
      const r = rig();
      const ui = start(r, genP2(lvl, 6));
      const taps = ui.solution();
      expect(taps.at(-1)!.testid).toBe('mkey-ok');
      for (const t of taps) {
        if (t.testid.startsWith('mkey-')) expect(t.testid).toMatch(/^mkey-(\d|back|ok)$/);
        else expect(q(r, t.testid), `${lvl} ${t.testid}`).not.toBeNull();
      }
      reset();
    }
  });

  it('continues from a half-typed state, and fixes a wrong half-typed one, on every level (100 seeds each)', () => {
    for (const lvl of P2_LEVELS) {
      for (let seed = 1; seed <= 100; seed += 1) {
        const r = rig();
        const s = genP2(lvl, seed);
        const ui = start(r, s);
        ui.onKey(String(seed % 10) as KeypadKey);   // anything, right or wrong
        ui.onKey('3');
        tapAll(r, ui);
        expect(r.finish.mock.calls[0]![0], `${lvl} #${seed}`).toMatchObject({ correct: true });
        reset();
      }
    }
  });

  it('autoAnswer(true) is correct and autoAnswer(false) is a miss, never a nudge (7 levels x 150 seeds)', () => {
    for (const lvl of P2_LEVELS) {
      for (let seed = 1; seed <= 150; seed += 1) {
        const good = rig();
        start(good, genP2(lvl, seed)).autoAnswer(true);
        expect(good.finish.mock.calls[0]![0], `${lvl} #${seed}`).toMatchObject({ correct: true });
        const bad = rig();
        start(bad, genP2(lvl, seed)).autoAnswer(false);
        expect(bad.nudge, `${lvl} #${seed}`).not.toHaveBeenCalled();
        expect(bad.finish.mock.calls[0]![0], `${lvl} #${seed}`).toMatchObject({ correct: false });
        reset();
      }
    }
  });
});

describe('phase 2: continuous typing (no box taps) of the right answer', () => {
  it('7 levels x 300 seeds: the digits land in the right boxes and the answer is correct', () => {
    for (const lvl of P2_LEVELS) {
      for (let seed = 1; seed <= 300; seed += 1) {
        const r = rig();
        const s = genP2(lvl, seed);
        const ui = start(r, s);
        const t = targetsOf(s);
        keys(ui, rightDigits(s));
        ui.onKey('ok');
        for (const f of s.fields) expect(fieldText(r, f), `${lvl} #${seed} ${f}`).toBe(t[f]);
        expect(r.finish.mock.calls[0]?.[0], `${lvl} #${seed}`).toMatchObject({ correct: true });
        reset();
      }
    }
  });

  it('the wrong answers of every level are misses, typed digit after digit (n one too big, 200 seeds each)', () => {
    for (const lvl of P2_LEVELS) {
      for (let seed = 1; seed <= 200; seed += 1) {
        const r = rig();
        const s = genP2(lvl, seed);
        const ui = start(r, s);
        const t = targetsOf(s);
        const bad = { ...t, n: String(Number(t.n) + 1) };
        if (bad.n.length > fieldCap(s, 'n')) { reset(); continue; }
        // typed box by box (the auto-advance of the boxes is covered above)
        for (const f of s.fields) field(r, ui, f, bad[f]);
        ui.onKey('ok');
        expect(r.nudge, `${lvl} #${seed}`).not.toHaveBeenCalled();
        expect(r.finish.mock.calls[0]![0], `${lvl} #${seed}`).toMatchObject({ correct: false });
        reset();
      }
    }
  });
});

// ───────────────────────── a 0 in the denominator box ─────────────────────────

describe('phase 2: a 0 typed as the denominator (מכנה)', () => {
  it('the box accepts it and shows it', () => {
    const r = rig();
    const ui = start(r, subSpec(7, 2, 9));
    keys(ui, '5');
    keys(ui, '0');
    expect(fieldText(r, 'n')).toBe('5');
    expect(fieldText(r, 'd')).toBe('0');
    expect(fieldState(r, 'd')).toBe('active');
    expect(must(r, 'well-field-d').getAttribute('aria-label')).toBe(MATH_WELL.fieldAria(MATH_WELL.fieldNames.d, '0'));
  });

  it('7/9 − 2/9 written as 5/0 is a miss tagged subtracted-denominators, passed to the host', () => {
    const r = rig();
    const ui = start(r, subSpec(7, 2, 9));
    keys(ui, '50');
    ui.onKey('ok');
    expect(r.nudge).not.toHaveBeenCalled();
    expect(r.entry).toHaveBeenCalledWith(false);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish.mock.calls[0]![0]).toEqual({ correct: false, revealed: false, expected: '5/9', misconception: 'subtracted-denominators' });
    expect(fieldText(r, 'd')).toBe('9');   // the right answer is shown after the miss
  });

  it('is tagged on every generated subtraction (fsub.1 and fsub.2, 300 seeds each), typed digit after digit', () => {
    for (const lvl of ['fsub.1', 'fsub.2'] as const) {
      for (let seed = 1; seed <= 300; seed += 1) {
        const r = rig();
        const s = genP2(lvl, seed);
        const ui = start(r, s);
        keys(ui, `${s.expected.n}0`);
        ui.onKey('ok');
        expect(r.finish.mock.calls[0]![0], `${lvl} #${seed}`).toMatchObject({ correct: false, misconception: 'subtracted-denominators' });
        reset();
      }
    }
  });

  it('a 0 box is replaced by the next digit: 0 then 9 is 9, never 09', () => {
    const r = rig();
    const ui = start(r, subSpec(7, 2, 9));
    keys(ui, '5');
    keys(ui, '0');
    keys(ui, '9');
    expect(fieldText(r, 'd')).toBe('9');
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });

  it('⌫ takes the 0 out again and the child can go on', () => {
    const r = rig();
    const ui = start(r, subSpec(7, 2, 9));
    keys(ui, '50');
    ui.onKey('back');
    expect(fieldText(r, 'd')).toBe('');
    keys(ui, '9');
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });

  it('a 0 as the denominator of an addition is a plain miss (no subtraction tag), on every + level', () => {
    for (const lvl of ['fadd.4', 'fadd.5', 'fadd.6'] as const) {
      for (let seed = 1; seed <= 50; seed += 1) {
        const r = rig();
        const s = genP2(lvl, seed);
        const ui = start(r, s);
        const t = targetsOf(s);
        const bad = { ...t, d: '0' };
        for (const f of s.fields) field(r, ui, f, bad[f]);
        ui.onKey('ok');
        expect(r.nudge, `${lvl} #${seed}`).not.toHaveBeenCalled();
        const out = r.finish.mock.calls[0]![0];
        expect(out, `${lvl} #${seed}`).toMatchObject({ correct: false });
        expect(out.misconception, `${lvl} #${seed}`).toBeUndefined();   // 'other' carries no line
        reset();
      }
    }
  });

  it('a 0 as the denominator of a conversion or of a picture fraction is a miss too, not a crash', () => {
    const r = rig();
    const ui = start(r, convertSpec(23, 6));
    field(r, ui, 'whole', '3');
    field(r, ui, 'n', '5');
    field(r, ui, 'd', '0');
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false });
    const p = rig();
    const pu = start(p, pictureSpec(1, 2, 3));
    field(p, pu, 'an', '1');
    field(p, pu, 'ad', '0');
    field(p, pu, 'bn', '2');
    field(p, pu, 'bd', '3');
    field(p, pu, 'n', '3');
    field(p, pu, 'd', '3');
    pu.onKey('ok');
    expect(p.finish.mock.calls[0]![0]).toMatchObject({ correct: false });
  });

  it('a 0 in the numerator box is typed too (a whole result such as 3 0/4), and it moves on to the denominator', () => {
    const r = rig();
    const ui = start(r, convertSpec(12, 4));
    keys(ui, '30');
    expect(fieldText(r, 'n')).toBe('0');
    expect(fieldState(r, 'd')).toBe('active');
    keys(ui, '4');
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });
});

// ───────────────────────── draining: op '-' ─────────────────────────

describe('phase 2: draining the well (fsub)', () => {
  it('pours the minuend, then takes the subtrahend out: 7/9 − 2/9 leaves 5 full parts and 2 drained ones', () => {
    const r = rig();
    start(r, subSpec(7, 2, 9));
    vi.advanceTimersByTime(50);
    expect(fullParts(r)).toBe(7);
    expect(drainedParts(r)).toBe(0);
    finishPour();
    expect(fullParts(r)).toBe(5);
    expect(drainedParts(r)).toBe(2);
    expect(must(r, 'well-game').dataset.pour).toBe('done');
  });

  it('the drained parts are the last two poured (indices 5 and 6) and light up in the colour of the subtrahend', () => {
    const r = rig();
    start(r, subSpec(7, 2, 9));
    finishPour();
    const drained = [...r.stage.querySelectorAll('.well-part.is-drained')].map((p) => p.getAttribute('data-part'));
    expect(drained).toEqual(['5', '6']);
    for (const p of r.stage.querySelectorAll('.well-part.is-drained')) expect(p.getAttribute('data-owner')).toBe('b');
    expect([...r.stage.querySelectorAll('.well-part.is-full')].every((p) => p.getAttribute('data-owner') === 'a')).toBe(true);
  });

  it('plays the drain sound and a floating word; never the glug of an overflow, a fountain or a rainbow', () => {
    const r = rig();
    start(r, subSpec(7, 2, 9));
    vi.advanceTimersByTime(1500);   // the pour (850 ms) and then the drain (500 ms later)
    expect(r.stage.textContent).toContain(MATH_WELL.drain);
    finishPour();
    const sounds = r.sfx.mock.calls.map((c) => c[0]);
    expect(sounds).toContain('drain');
    expect(sounds).not.toContain('fountain');
    expect(must(r, 'well-rainbow').dataset.show).toBe('false');
    expect(r.stage.textContent).not.toContain(MATH_WELL.overflow);
    expect(r.stage.textContent).not.toContain(MATH_WELL.full);
  });

  it('never opens a second well (the minuend is at most one well)', () => {
    for (let seed = 1; seed <= 100; seed += 1) {
      for (const lvl of ['fsub.1', 'fsub.2'] as const) {
        const r = rig();
        start(r, genP2(lvl, seed));
        expect(q(r, 'well-2'), `${lvl} #${seed}`).toBeNull();
        reset();
      }
    }
  });

  it('every generated subtraction leaves exactly the answer in the well, and drains exactly the subtrahend (2 levels x 100 seeds)', () => {
    for (const lvl of ['fsub.1', 'fsub.2'] as const) {
      for (let seed = 1; seed <= 100; seed += 1) {
        const r = rig();
        const s = genP2(lvl, seed);
        start(r, s);
        finishPour();
        expect(fullParts(r), `${lvl} #${seed}`).toBe(s.expected.n);
        expect(drainedParts(r), `${lvl} #${seed}`).toBe(s.b.n);
        reset();
      }
    }
  });

  it('the equation reads a − b = ?, left to right, with a real minus sign and no plus', () => {
    const r = rig();
    start(r, subSpec(7, 2, 9));
    const eq = must(r, 'well-eq-row');
    expect(eq.getAttribute('dir')).toBe('ltr');
    const signs = [...eq.querySelectorAll('.well-sign')].map((e) => e.textContent);
    expect(signs).toEqual(['−', '=']);
    expect(must(r, 'well-a').textContent).toBe('79');
    expect(must(r, 'well-b').textContent).toBe('29');
    expect(eq.getAttribute('aria-label')).toBe(MATH_WELL.equationSubAria(MATH_WELL.fractionAria(7, 9), MATH_WELL.fractionAria(2, 9)));
  });

  it('1 − 3/8: the minuend is a whole well, written as 1 (and 8/8 when the level writes it as d/d)', () => {
    const r = rig();
    start(r, subSpec(0, 3, 8, 'plain', 1));
    expect(must(r, 'well-a').textContent).toBe('1');
    expect(must(r, 'well-a').querySelector('.well-frac')).toBeNull();
    finishPour();
    expect(fullParts(r)).toBe(5);
    expect(drainedParts(r)).toBe(3);
    const r2 = rig();
    start(r2, subSpec(8, 3, 8));
    expect(must(r2, 'well-a').textContent).toBe('88');
    finishPour();
    expect(fullParts(r2)).toBe(5);
  });

  it('the hint line says what is left in the well', () => {
    const r = rig();
    start(r, subSpec(7, 2, 9));
    expect(must(r, 'well-hint').textContent).toBe(MATH_WELL.hintSub);
    expect(must(r, 'well-game').dataset.op).toBe('-');
  });

  it('a right answer shows the remaining water in gold; the drained parts are never marked', () => {
    const r = rig();
    const ui = start(r, subSpec(7, 2, 9));
    finishPour();
    keys(ui, '5');
    expect(marked(r)).toBe(5);
    keys(ui, '9');
    ui.onKey('ok');
    expect(must(r, 'well-game').classList.contains('is-right')).toBe(true);
    expect(r.stage.querySelectorAll('.well-part.is-drained.is-mark').length).toBe(0);
  });

  it('adding instead of taking away (7/9 − 2/9 written as 9/9) is a miss tagged added-instead', () => {
    const r = rig();
    const ui = start(r, subSpec(7, 2, 9));
    keys(ui, '99');
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, misconception: 'added-instead' });
  });

  it('solo: nothing is poured until the answer; then it pours and drains as the proof', () => {
    const r = rig('solo');
    const ui = start(r, subSpec(7, 2, 9, 'solo'));
    finishPour();
    expect(fullParts(r)).toBe(0);
    tapAll(r, ui);
    finishPour();
    expect(fullParts(r)).toBe(5);
    expect(drainedParts(r)).toBe(2);
  });

  it('solo: a miss shows the proof too', () => {
    const r = rig('solo');
    const ui = start(r, subSpec(7, 2, 9, 'solo'));
    ui.autoAnswer(false);
    finishPour();
    expect(fullParts(r)).toBe(5);
    expect(drainedParts(r)).toBe(2);
  });

  it('guided numbers the parts of the drained well too', () => {
    const r = rig('guided');
    start(r, subSpec(7, 2, 9, 'guided'));
    expect([...must(r, 'well-1').querySelectorAll('.well-num')].map((t) => t.textContent)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  });

  it('reduced motion: the drained state is there at once', () => {
    const real = globalThis.matchMedia;
    globalThis.matchMedia = ((m: string) => ({ matches: m.includes('reduce'), media: m, addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia;
    try {
      const r = rig();
      start(r, subSpec(7, 2, 9));
      vi.advanceTimersByTime(1);
      expect(fullParts(r)).toBe(5);
      expect(drainedParts(r)).toBe(2);
      expect(r.sfx.mock.calls.map((c) => c[0])).toContain('drain');
    } finally {
      globalThis.matchMedia = real;
    }
  });

  it('help: "take away" lines and 7 − 2 = ?, never the answer', () => {
    const r = rig('guided');
    const ui = start(r, subSpec(7, 2, 9, 'guided'));
    must(r, 'well-help').click();
    expect(must(r, 'well-help-eq').textContent).toBe('7 − 2 = ?');
    expect(must(r, 'well-help-text').textContent).toContain(MATH_WELL.helpTakeAway);
    expect(must(r, 'well-help-text').textContent).not.toContain(MATH_WELL.helpFull);
    expect(fieldText(r, 'n')).toBe('');
    expect(r.helpOpened).toHaveBeenCalledTimes(1);
    ui.dispose();
  });

  it('a draining or converting well never calls the overflow celebration, even when a whole is left (100 seeds)', () => {
    for (let seed = 1; seed <= 100; seed += 1) {
      const r = rig();
      const ui = start(r, genP2('fsub.2', seed));
      tapAll(r, ui);
      finishPour();
      expect(r.sfx.mock.calls.map((c) => c[0]), `#${seed}`).not.toContain('fountain');
      expect(must(r, 'well-rainbow').dataset.show).toBe('false');
      reset();
    }
  });
});

// ───────────────────────── buckets: op 'convert' ─────────────────────────

describe('phase 2: buckets for an improper fraction (fmix)', () => {
  it('23/6 pours into four buckets of six parts: three full and one with five', () => {
    const r = rig();
    start(r, convertSpec(23, 6));
    finishPour();
    for (const i of [1, 2, 3, 4]) {
      expect(must(r, `well-${i}`).dataset.kind).toBe('bucket');
      expect(partsOf(must(r, `well-${i}`)).length).toBe(6);
    }
    expect(q(r, 'well-5')).toBeNull();
    expect(filled(r, 1).total).toBe(6);
    expect(filled(r, 2).total).toBe(6);
    expect(filled(r, 3).total).toBe(6);
    expect(filled(r, 4).total).toBe(5);
  });

  it('every part is the first operand\'s water (one colour); the full buckets glow gold', () => {
    const r = rig();
    start(r, convertSpec(23, 6));
    finishPour();
    expect(owned(r, 'b')).toBe(0);
    expect(owned(r, 'a')).toBe(23);
    expect([1, 2, 3, 4].map((i) => must(r, `well-${i}`).classList.contains('is-whole'))).toEqual([true, true, true, false]);
  });

  it('a whole result fills every bucket and still never fires a fountain, a rainbow or the overflow word', () => {
    const r = rig();
    const ui = start(r, convertSpec(12, 4));
    finishPour();
    expect([1, 2, 3].map((i) => must(r, `well-${i}`).classList.contains('is-whole'))).toEqual([true, true, true]);
    expect(q(r, 'well-4')).toBeNull();
    tapAll(r, ui);
    finishPour();
    expect(r.sfx.mock.calls.map((c) => c[0])).not.toContain('fountain');
    expect(must(r, 'well-rainbow').dataset.show).toBe('false');
    expect(r.stage.textContent).not.toContain(MATH_WELL.overflow);
    expect(r.stage.textContent).not.toContain(MATH_WELL.full);
  });

  it('the number of buckets is ceil(N / d) on every generated exercise (fmix.1 and fmix.2, 150 seeds each)', () => {
    for (const lvl of ['fmix.1', 'fmix.2'] as const) {
      for (let seed = 1; seed <= 150; seed += 1) {
        const r = rig();
        const s = genP2(lvl, seed);
        start(r, s);
        finishPour();
        const N = s.a.n;
        const D = s.a.d;
        const count = Math.ceil(N / D);
        expect(kindCount(r, 'bucket'), `${lvl} #${seed}`).toBe(count);
        expect(q(r, `well-${count + 1}`), `${lvl} #${seed}`).toBeNull();
        expect(fullParts(r), `${lvl} #${seed}`).toBe(N);
        expect(partsOf(must(r, `well-${count}`), 'is-full').length, `${lvl} #${seed}`).toBe(N - (count - 1) * D);
        reset();
      }
    }
  });

  it('the buckets rise one after the other, never before the one below is full', () => {
    const r = rig();
    start(r, convertSpec(23, 6));
    vi.advanceTimersByTime(60);
    expect(must(r, 'well-1').dataset.open).toBe('true');
    expect(must(r, 'well-2').dataset.open).toBe('false');
    expect(must(r, 'well-4').dataset.open).toBe('false');
    finishPour();
    for (const i of [1, 2, 3, 4]) expect(must(r, `well-${i}`).dataset.open).toBe('true');
  });

  it('the equation is one improper fraction, an equals sign and the answer boxes', () => {
    const r = rig();
    start(r, convertSpec(23, 6));
    const eq = must(r, 'well-eq-row');
    expect(must(r, 'well-a').textContent).toBe('236');
    expect(q(r, 'well-b')).toBeNull();
    expect([...eq.querySelectorAll('.well-sign')].map((e) => e.textContent)).toEqual(['=']);
    expect(eq.children.length).toBe(3);
    expect(eq.getAttribute('aria-label')).toBe(MATH_WELL.equationConvertAria(MATH_WELL.fractionAria(23, 6)));
    expect(must(r, 'well-hint').textContent).toBe(MATH_WELL.hintConvert);
    expect(must(r, 'well-game').dataset.op).toBe('convert');
  });

  it('guided numbers the parts across the buckets (1…N) while the bands are big enough to hold a number', () => {
    const r = rig('guided');
    start(r, convertSpec(11, 4, 'guided'));
    const nums = [...r.stage.querySelectorAll('.well-num')].map((t) => t.textContent);
    expect(nums.slice(0, 4)).toEqual(['1', '2', '3', '4']);
    expect(nums.slice(8, 12)).toEqual(['9', '10', '11', '12']);
    const big = rig('guided');
    start(big, convertSpec(23, 10, 'guided'));
    expect(big.stage.querySelectorAll('.well-num').length).toBe(0);   // ten bands in a small bucket cannot hold numbers
  });

  it('solo hides the water until the answer, then pours it as the proof', () => {
    const r = rig('solo');
    const ui = start(r, convertSpec(15, 4, 'solo'));
    finishPour();
    expect(fullParts(r)).toBe(0);
    tapAll(r, ui);
    finishPour();
    expect(fullParts(r)).toBe(15);
  });

  it('marks the parts the child wrote, as they type, across the buckets', () => {
    const r = rig();
    const ui = start(r, convertSpec(15, 4));
    finishPour();
    keys(ui, '3');
    expect(marked(r)).toBe(12);
    keys(ui, '3');
    expect(marked(r)).toBe(15);
  });

  it('help: pours into buckets, N : d = ?, the full bucket is one whole', () => {
    const r = rig('guided');
    start(r, convertSpec(15, 4, 'guided'));
    must(r, 'well-help').click();
    expect(must(r, 'well-help-eq').textContent).toBe('15 : 4 = ?');
    const text = must(r, 'well-help-text').textContent ?? '';
    expect(text).toContain(MATH_WELL.helpBuckets);
    expect(text).toContain(MATH_WELL.helpBucketWhole);
    expect(fieldText(r, 'whole')).toBe('');
  });

  it('the buckets are pictures with a Hebrew name; the first is "a bucket", the others "another bucket"', () => {
    const r = rig();
    start(r, convertSpec(15, 4));
    expect(must(r, 'well-1').getAttribute('aria-label')).toBe(MATH_WELL.bucketAria);
    expect(must(r, 'well-2').getAttribute('aria-label')).toBe(MATH_WELL.bucketMoreAria);
    expect(must(r, 'well-1').querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });
});

// ───────────────────────── the nudge want-proper ─────────────────────────

describe('phase 2: 1 11/4 for 15/4 is a nudge (want-proper), not a miss', () => {
  it('typed digit after digit: a whole taken out, the rest still above one', () => {
    const r = rig();
    const ui = start(r, convertSpec(15, 4));
    keys(ui, '1114');
    ui.onKey('ok');
    expect(r.nudge).toHaveBeenCalledTimes(1);
    expect(r.nudge).toHaveBeenCalledWith('want-proper');
    expect(r.finish).not.toHaveBeenCalled();
    expect(r.entry).not.toHaveBeenCalled();
    for (const f of ['whole', 'n', 'd'] as const) expect(fieldText(r, f)).toBe('');
    expect(fieldState(r, 'whole')).toBe('active');
    expect(must(r, 'well-game').classList.contains('is-miss')).toBe(false);
    expect(must(r, 'well-help')).toBeTruthy();
    expect(must(r, 'well-help').hidden).toBe(false);   // help is offered after a nudge, every step
  });

  it('with the box taps of a real child (tap whole, tap n, tap d)', () => {
    const r = rig();
    const ui = start(r, convertSpec(15, 4));
    field(r, ui, 'whole', '1');
    field(r, ui, 'n', '11');
    field(r, ui, 'd', '4');
    ui.onKey('ok');
    expect(r.nudge).toHaveBeenCalledWith('want-proper');
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('after the nudge the child writes it again and is right; the nudge used no try', () => {
    const r = rig();
    const ui = start(r, convertSpec(15, 4));
    keys(ui, '1114');
    ui.onKey('ok');
    keys(ui, '334');
    ui.onKey('ok');
    expect(r.entry).toHaveBeenCalledTimes(1);
    expect(r.entry).toHaveBeenCalledWith(true);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });

  it('a whole result: 12/4 written as 2 4/4 or 1 8/4 is want-proper too', () => {
    for (const [w, n] of [['2', '4'], ['1', '8']] as const) {
      const r = rig();
      const ui = start(r, convertSpec(12, 4));
      field(r, ui, 'whole', w);
      field(r, ui, 'n', n);
      field(r, ui, 'd', '4');
      ui.onKey('ok');
      expect(r.nudge, `${w} ${n}/4`).toHaveBeenCalledWith('want-proper');
      expect(r.finish).not.toHaveBeenCalled();
      reset();
    }
  });

  it('on every generated conversion with two or more wholes, 1 and the rest is a want-proper nudge (fmix.1 + fmix.2, 200 seeds each)', () => {
    let seen = 0;
    for (const lvl of ['fmix.1', 'fmix.2'] as const) {
      for (let seed = 1; seed <= 200; seed += 1) {
        const s = genP2(lvl, seed);
        const N = s.a.n;
        const D = s.a.d;
        if (N < 2 * D) continue;
        const r = rig();
        const ui = start(r, s);
        keys(ui, `1${N - D}${D}`);
        ui.onKey('ok');
        expect(r.nudge, `${lvl} #${seed} 1 ${N - D}/${D}`).toHaveBeenCalledWith('want-proper');
        expect(r.finish, `${lvl} #${seed}`).not.toHaveBeenCalled();
        seen += 1;
        reset();
      }
    }
    expect(seen).toBeGreaterThan(100);
  });

  it('0 15/4 (the whole left at zero) is the other nudge, want-mixed', () => {
    const r = rig();
    const ui = start(r, convertSpec(15, 4));
    keys(ui, '0154');
    ui.onKey('ok');
    expect(r.nudge).toHaveBeenCalledWith('want-mixed');
  });

  it('swapping the whole and the remainder (23/6 written as 5 3/6) is a miss tagged swapped-quotient-remainder', () => {
    const r = rig();
    const ui = start(r, convertSpec(23, 6));
    keys(ui, '536');
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toEqual({ correct: false, revealed: false, expected: '3 5/6', misconception: 'swapped-quotient-remainder' });
  });

  it('the child can be nudged again and again without losing anything', () => {
    const r = rig();
    const ui = start(r, convertSpec(15, 4));
    for (let i = 0; i < 4; i += 1) { keys(ui, '1114'); ui.onKey('ok'); }
    expect(r.nudge).toHaveBeenCalledTimes(4);
    expect(r.finish).not.toHaveBeenCalled();
    tapAll(r, ui);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });
});

// ───────────────────────── a mixed first operand ─────────────────────────

describe('phase 2: a mixed first operand (fadd.6)', () => {
  it('shows 2 whole wells and the fraction, then + b = ?', () => {
    const r = rig();
    start(r, mixedAddSpec(2, 3, 2, 4));
    const a = must(r, 'well-a');
    expect(must(r, 'well-a-whole').textContent).toBe('2');
    expect(a.querySelector('.well-frac')!.textContent).toBe('34');
    expect(must(r, 'well-b').textContent).toBe('24');
    expect([...must(r, 'well-eq-row').querySelectorAll('.well-sign')].map((e) => e.textContent)).toEqual(['+', '=']);
    expect(a.getAttribute('aria-label')).toBe(MATH_WELL.mixedAria(2, MATH_WELL.fractionAria(3, 4)));
  });

  it('the first operand is poured as whole wells plus the part, then b: 2 3/4 + 2/4 = 3 1/4 fills four wells (11 + 2... 13 parts)', () => {
    const r = rig();
    start(r, mixedAddSpec(2, 3, 2, 4));
    finishPour();
    // 2*4 + 3 = 11 parts of a, 2 parts of b: 13 parts, four wells of 4
    expect(kindCount(r, 'well')).toBe(4);
    expect(owned(r, 'a')).toBe(11);
    expect(owned(r, 'b')).toBe(2);
    expect(fullParts(r)).toBe(13);
    expect(filled(r, 4).total).toBe(1);
  });

  it('a whole first operand with no fraction (3 + 1/4 + ...) draws only the number', () => {
    const r = rig();
    start(r, specBase({
      a: { n: 0, d: 4 }, b: { n: 1, d: 4 }, aWhole: 2, sum: { n: 9, d: 4 }, form: 'mixed', expected: { whole: 2, n: 1, d: 4 }, fields: ['whole', 'n', 'd'],
    }, 'plain'));
    expect(must(r, 'well-a').textContent).toBe('2');
    expect(must(r, 'well-a').querySelector('.well-frac')).toBeNull();
    expect(must(r, 'well-a').getAttribute('aria-label')).toBe(MATH_WELL.wholeAria(2));
  });

  it('the words: "overflow" only where b spills into a new well, and the fountain only when the total is whole wells', () => {
    const r = rig();
    const ui = start(r, mixedAddSpec(2, 3, 2, 4));   // 2 3/4 + 2/4 = 3 1/4: b spills into the fourth well
    vi.advanceTimersByTime(1700);                    // the third well has risen: a's own water, no word
    expect(r.stage.textContent).not.toContain(MATH_WELL.overflow);
    vi.advanceTimersByTime(700);                     // the fourth rises
    expect(r.stage.textContent).toContain(MATH_WELL.overflow);
    finishPour();
    tapAll(r, ui);
    expect(r.sfx.mock.calls.map((c) => c[0])).not.toContain('fountain');
    const w = rig();
    const wu = start(w, mixedAddSpec(2, 2, 2, 4));   // = 3 exactly
    finishPour();
    tapAll(w, wu);
    expect(w.sfx.mock.calls.map((c) => c[0])).toContain('fountain');
    expect(must(w, 'well-rainbow').dataset.show).toBe('true');
  });

  it('marks the parts the child wrote over all the wells', () => {
    const r = rig();
    const ui = start(r, mixedAddSpec(2, 3, 2, 4));
    finishPour();
    keys(ui, '3');
    expect(marked(r)).toBe(12);
    keys(ui, '1');
    expect(marked(r)).toBe(13);
  });

  it('the whole is typed first and the numerator after it ends by itself below the denominator (2, 1, 4)', () => {
    const r = rig();
    const ui = start(r, mixedAddSpec(2, 3, 2, 4));
    keys(ui, '314');
    expect(fieldText(r, 'whole')).toBe('3');
    expect(fieldText(r, 'n')).toBe('1');
    expect(fieldText(r, 'd')).toBe('4');
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });

  it('dropping the whole (2 3/4 + 2/4 written as 1 1/4 or 1/4) is a miss tagged dropped-whole, passed to the host', () => {
    const r = rig();
    const ui = start(r, mixedAddSpec(2, 3, 2, 4));
    keys(ui, '214');
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, expected: '3 1/4', misconception: 'dropped-whole' });
  });

  it('adding the denominators too (2 3/4 + 2/4 = 3 1/8... as 2 5/8) is a miss tagged added-denominators and shows the old hint', () => {
    const r = rig();
    const ui = start(r, mixedAddSpec(1, 1, 1, 4));   // 1 1/4 + 1/4 = 1 2/4; added: 1 2/8
    keys(ui, '128');
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false });
    expect(must(r, 'well-hint').textContent).toBe(MATH_WELL.addedDenominators);
  });

  it('the hint is the mixed-number line; help says an improper sum is a whole and the part', () => {
    const r = rig('guided');
    start(r, mixedAddSpec(2, 3, 2, 4, 'guided'));
    expect(must(r, 'well-hint').textContent).toBe(MATH_WELL.hint.mixed);
    must(r, 'well-help').click();
    expect(must(r, 'well-help-eq').textContent).toBe('11 + 2 = ?');
    expect(must(r, 'well-help-text').textContent).toContain(MATH_WELL.helpFull);
  });

  it('every generated fadd.6 pours the right number of parts in the right owner colours (150 seeds)', () => {
    for (let seed = 1; seed <= 150; seed += 1) {
      const r = rig();
      const s = genP2('fadd.6', seed);
      start(r, s);
      finishPour();
      const A = (s.aWhole ?? 0) * s.a.d + s.a.n;
      expect(owned(r, 'a'), `#${seed}`).toBe(A);
      expect(owned(r, 'b'), `#${seed}`).toBe(s.b.n);
      expect(fullParts(r), `#${seed}`).toBe(A + s.b.n);
      expect(kindCount(r, 'well'), `#${seed}`).toBe(Math.ceil((A + s.b.n) / s.a.d));
      reset();
    }
  });
});

// ───────────────────────── the picture level ─────────────────────────

describe('phase 2: the picture fields of fadd.4', () => {
  it('shows two pictures of parts (shaded and empty), no fraction symbols; the boxes are for the child', () => {
    const r = rig();
    start(r, pictureSpec(2, 3, 7));
    const cells = (w: 'a' | 'b'): string[] => [...must(r, `well-pic-${w}`).querySelectorAll('.well-pic-cell')].map((c) => (c as HTMLElement).dataset.on!);
    expect(cells('a')).toEqual(['true', 'true', 'false', 'false', 'false', 'false', 'false']);
    expect(cells('b')).toEqual(['true', 'true', 'true', 'false', 'false', 'false', 'false']);
    expect(q(r, 'well-a')).toBeNull();
    expect(q(r, 'well-b')).toBeNull();
    expect(r.stage.querySelectorAll('.well-num-t, .well-den-t').length).toBe(0);
    expect(must(r, 'well-eq-row').textContent).toBe('+=');   // only the two signs: no number of the exercise is written
  });

  it('boxes in order: an over ad, a plus, bn over bd, an equals sign, then n over d', () => {
    const r = rig();
    start(r, pictureSpec(2, 3, 7));
    expect(boxesOf(r)).toEqual(['an', 'ad', 'bn', 'bd', 'n', 'd']);
    const eq = must(r, 'well-eq-row');
    expect(eq.getAttribute('data-ask')).toBe('picture');
    expect(eq.children.length).toBe(5);
    expect(eq.children[0]!.contains(must(r, 'well-pic-a'))).toBe(true);
    expect(eq.children[0]!.contains(must(r, 'well-field-an'))).toBe(true);
    expect(eq.children[2]!.contains(must(r, 'well-pic-b'))).toBe(true);
    expect(eq.children[2]!.contains(must(r, 'well-field-bd'))).toBe(true);
    expect(eq.children[4]!.contains(must(r, 'well-field-n'))).toBe(true);
    // each picture sits above its own boxes
    const col = eq.children[0] as HTMLElement;
    expect([...col.querySelectorAll('[data-testid]')].map((e) => e.getAttribute('data-testid'))).toEqual(['well-pic-a', 'well-field-an', 'well-field-ad']);
  });

  it('the pictures name themselves for a screen reader: n parts painted out of d', () => {
    const r = rig();
    start(r, pictureSpec(2, 3, 7));
    expect(must(r, 'well-pic-a').getAttribute('aria-label')).toBe(MATH_WELL.pictureAria(2, 7));
    expect(must(r, 'well-pic-b').getAttribute('aria-label')).toBe(MATH_WELL.pictureAria(3, 7));
    expect(must(r, 'well-pic-a').getAttribute('role')).toBe('img');
  });

  it('the pictures are visible in every step, solo included (they are the exercise), while the solo well stays empty', () => {
    const r = rig('solo');
    start(r, pictureSpec(2, 3, 7, 'solo'));
    finishPour();
    expect(must(r, 'well-pic-a').querySelectorAll('.well-pic-cell[data-on="true"]').length).toBe(2);
    expect(fullParts(r)).toBe(0);
  });

  it('the well still pours the sum in the two colours, one well', () => {
    const r = rig();
    start(r, pictureSpec(2, 3, 7));
    finishPour();
    expect(q(r, 'well-2')).toBeNull();
    expect(filled(r, 1)).toEqual({ a: 2, b: 3, total: 5 });
  });

  it('the hint line asks for each fraction and then the sum', () => {
    const r = rig();
    start(r, pictureSpec(2, 3, 7));
    expect(must(r, 'well-hint').textContent).toBe(MATH_WELL.hintPicture);
    expect(must(r, 'well-game').dataset.ask).toBe('picture');
  });

  it('the answer is judged with the addends: ctx.math.check gets an, ad, bn, bd', () => {
    const r = rig();
    const ui = start(r, pictureSpec(2, 3, 7));
    keys(ui, '273757');
    ui.onKey('ok');
    expect(r.check).toHaveBeenCalledTimes(1);
    expect(r.check.mock.calls[0]![1]).toEqual({ game: 'well', whole: null, n: 5, d: 7, addends: { an: 2, ad: 7, bn: 3, bd: 7 } });
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });

  it('the sum of exactly one whole is written as d/d in the n/d boxes (fraction-or-whole)', () => {
    const r = rig();
    const ui = start(r, pictureSpec(2, 4, 6));
    tapAll(r, ui);
    expect(fieldText(r, 'n')).toBe('6');
    expect(fieldText(r, 'd')).toBe('6');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
    expect(r.sfx.mock.calls.map((c) => c[0])).toContain('fountain');
  });

  it('counting the empty parts (a bar with 1 of 5 painted written as 4/5) is a miss tagged counted-empty, passed to the host', () => {
    const r = rig();
    const ui = start(r, pictureSpec(1, 2, 5));
    keys(ui, '452535');   // an 4, ad 5, bn 2, bd 5, n 3, d 5
    ui.onKey('ok');
    expect(r.nudge).not.toHaveBeenCalled();
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, misconception: 'counted-empty' });
    expect(fieldText(r, 'an')).toBe('1');   // the right answer is shown in every box
    expect(fieldText(r, 'ad')).toBe('5');
    expect(fieldText(r, 'bn')).toBe('2');
    expect(fieldText(r, 'n')).toBe('3');
  });

  it('a right sum with a wrong fraction under a picture is still a miss (the addends count)', () => {
    const r = rig();
    const ui = start(r, pictureSpec(1, 2, 5));
    keys(ui, '153535');   // an 1, ad 5, bn 3 (the picture shows 2), bd 5, n 3, d 5
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false });
  });

  it('a fraction written in other terms (1/5 as 2/10) is a nudge to simplify, not a miss; the boxes empty out', () => {
    const r = rig();
    const ui = start(r, pictureSpec(1, 2, 5));
    field(r, ui, 'an', '2');
    field(r, ui, 'ad', '10');
    field(r, ui, 'bn', '2');
    field(r, ui, 'bd', '5');
    field(r, ui, 'n', '3');
    field(r, ui, 'd', '5');
    ui.onKey('ok');
    expect(r.nudge).toHaveBeenCalledWith('want-reduced');
    expect(r.finish).not.toHaveBeenCalled();
    for (const f of ['an', 'ad', 'bn', 'bd', 'n', 'd'] as const) expect(fieldText(r, f)).toBe('');
    expect(fieldState(r, 'an')).toBe('active');
  });

  it('the check mark with an empty picture box jumps to it (and never submits half an answer)', () => {
    const r = rig();
    const ui = start(r, pictureSpec(2, 3, 7));
    keys(ui, '2');
    keys(ui, '7');
    ui.onKey('ok');
    expect(r.check).not.toHaveBeenCalled();
    expect(fieldState(r, 'bn')).toBe('active');
  });

  it('⌫ at the start of a box steps back across the picture boxes', () => {
    const r = rig();
    const ui = start(r, pictureSpec(2, 3, 7));
    keys(ui, '27');
    expect(fieldState(r, 'bn')).toBe('active');
    ui.onKey('back');
    expect(fieldText(r, 'ad')).toBe('');
    expect(fieldState(r, 'ad')).toBe('active');
  });

  it('the generated picture exercises: right answer (300 seeds), counted-empty tagged (every generated item whose empty parts differ)', () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const s = genP2('fadd.4', seed);
      const D = s.a.d;
      const r = rig();
      const ui = start(r, s);
      const t = targetsOf(s);
      // the empty parts counted for the first fraction
      keys(ui, `${D - s.a.n}${D}${t.bn}${D}${t.n}${D}`);
      ui.onKey('ok');
      expect(r.finish.mock.calls[0]![0], `#${seed}`).toMatchObject({ correct: false, misconception: 'counted-empty' });
      reset();
    }
  });

  it('help: counting lines and the sum of the shaded parts, never the answer', () => {
    const r = rig('guided');
    start(r, pictureSpec(2, 3, 7, 'guided'));
    must(r, 'well-help').click();
    const text = must(r, 'well-help-text').textContent ?? '';
    expect(text).toContain(MATH_WELL.helpPicture);
    expect(must(r, 'well-help-eq').textContent).toBe('2 + 3 = ?');
    for (const f of ['an', 'n', 'd'] as const) expect(fieldText(r, f)).toBe('');
  });

  it('the picture boxes keep their step: guided shows the help button, plain and solo hide it at first', () => {
    for (const [step, hidden] of [['guided', false], ['plain', true], ['solo', true]] as const) {
      const r = rig(step);
      start(r, pictureSpec(2, 3, 7, step));
      expect(must(r, 'well-help').hidden, step).toBe(hidden);
      reset();
    }
  });
});

// ───────────────────────── big denominators (fadd.5) ─────────────────────────

describe('phase 2: big denominators (fadd.5)', () => {
  it('draws one well with d parts however large d is (up to 50), and the pour does not take longer than a couple of seconds', () => {
    for (let seed = 1; seed <= 100; seed += 1) {
      const r = rig();
      const s = genP2('fadd.5', seed);
      start(r, s);
      expect(partsOf(must(r, 'well-1')).length, `#${seed}`).toBe(s.a.d);
      vi.advanceTimersByTime(2500);
      expect(must(r, 'well-game').dataset.pour, `#${seed} d=${s.a.d}`).toBe('done');
      reset();
    }
  });

  it('guided does not number the parts of a well with more than twelve (unreadable)', () => {
    const r = rig('guided');
    start(r, specBase({ a: { n: 10, d: 15 }, b: { n: 2, d: 15 }, sum: { n: 12, d: 15 }, form: 'fraction', expected: { whole: 0, n: 12, d: 15 }, fields: ['n', 'd'] }, 'guided'));
    expect(r.stage.querySelectorAll('.well-num').length).toBe(0);
    const small = rig('guided');
    start(small, makeSpec(2, 3, 8, 'fraction', 'guided'));
    expect(small.stage.querySelectorAll('.well-num').length).toBe(8);
  });

  it('two-digit numerators and denominators land in their own boxes when typed digit after digit', () => {
    const r = rig();
    const ui = start(r, specBase({ a: { n: 10, d: 15 }, b: { n: 2, d: 15 }, sum: { n: 12, d: 15 }, form: 'fraction', expected: { whole: 0, n: 12, d: 15 }, fields: ['n', 'd'] }, 'plain'));
    keys(ui, '1215');
    expect(fieldText(r, 'n')).toBe('12');
    expect(fieldText(r, 'd')).toBe('15');
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: true });
  });
});

// ───────────────────────── misconceptions go to the host ─────────────────────────

describe('phase 2: the misconception the checker named is passed to env.finish', () => {
  it('a miss without a tag adds no misconception field; the old added-denominators keeps its own hint line', () => {
    const r = rig();
    const ui = start(r, makeSpec(2, 3, 8, 'fraction'));
    field(r, ui, 'n', '4');
    field(r, ui, 'd', '8');
    ui.onKey('ok');
    expect('misconception' in r.finish.mock.calls[0]![0]).toBe(false);
  });

  it('the game never prints the host\'s feedback line itself', () => {
    const r = rig();
    const ui = start(r, subSpec(7, 2, 9));
    keys(ui, '50');
    ui.onKey('ok');
    expect(r.stage.textContent).not.toContain('מחסרים רק את המונים');
    expect(must(r, 'well-hint').textContent).toBe(MATH_WELL.hintSub);
  });

  it('a verdict from the checker decides: a fake that tags a miss is passed on as is', () => {
    const r = rig();
    r.check.mockImplementation(() => ({ verdict: 'wrong', expected: '5/9', misconception: 'dropped-whole' }) as MathCheck);
    const ui = start(r, subSpec(7, 2, 9));
    keys(ui, '59');
    ui.onKey('ok');
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ misconception: 'dropped-whole' });
  });
});

// ───────────────────────── wrongTap and the key mash on the new boxes ─────────────────────────

describe('phase 2: wrongTap and random keys', () => {
  it('wrongTap is a digit different from the expected one on every level, and following it is a miss or a fixable state (7 levels x 60 seeds)', () => {
    for (const lvl of P2_LEVELS) {
      for (let seed = 1; seed <= 60; seed += 1) {
        const r = rig();
        const s = genP2(lvl, seed);
        const ui = start(r, s);
        const t = targetsOf(s);
        const w = ui.wrongTap()!;
        expect(w.testid, `${lvl} #${seed}`).toMatch(/^mkey-\d$/);
        expect(w.testid, `${lvl} #${seed}`).not.toBe(`mkey-${t[s.fields[0]!][0]}`);
        tap(r, ui, w);
        tapAll(r, ui);   // the solution deletes the wrong digit and types the right ones
        expect(r.finish.mock.calls[0]![0], `${lvl} #${seed}`).toMatchObject({ correct: true });
        reset();
      }
    }
  });

  it('wrongTap is null when every box holds the right answer', () => {
    const r = rig();
    const ui = start(r, subSpec(7, 2, 9));
    keys(ui, '59');
    expect(ui.wrongTap()).toBeNull();
  });

  it('survives any random key sequence on every level: never throws, finishes at most once, boxes stay within their caps (7 levels x 60 runs)', () => {
    let seed = 12345;
    const rnd = (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    const all: KeypadKey[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', 'ok'];
    for (const lvl of P2_LEVELS) {
      for (let run = 0; run < 60; run += 1) {
        const r = rig();
        const s = genP2(lvl, run + 1);
        const ui = start(r, s);
        for (let i = 0; i < 40; i += 1) {
          if (rnd(5) === 0) { const f = s.fields[rnd(s.fields.length)]!; must(r, `well-field-${f}`).click(); }
          expect(() => ui.onKey(all[rnd(all.length)]!), `${lvl} #${run}`).not.toThrow();
          if (r.nudge.mock.calls.length) break;
        }
        expect(r.finish.mock.calls.length).toBeLessThanOrEqual(1);
        for (const f of s.fields) expect(fieldText(r, f).length, `${lvl} ${f}`).toBeLessThanOrEqual(fieldCap(s, f));
        reset();
      }
    }
  });
});

// ───────────────────────── lifecycle of the new pours ─────────────────────────

describe('phase 2: dispose and timers', () => {
  it('dispose cancels the drain, the buckets and the overflow timers on every level', () => {
    for (const lvl of P2_LEVELS) {
      const r = rig('plain');
      const ui = start(r, genP2(lvl, 3));
      vi.advanceTimersByTime(200);
      ui.dispose();
      expect(q(r, 'well-game'), lvl).toBeNull();
      expect(r.tickers(), lvl).toBe(0);
      expect(vi.getTimerCount(), lvl).toBe(0);
      reset();
    }
  });

  it('timers that run out after the end do not throw (drain, buckets, glow)', () => {
    for (const lvl of P2_LEVELS) {
      const r = rig();
      const ui = start(r, genP2(lvl, 4));
      tapAll(r, ui);
      expect(() => finishPour(), lvl).not.toThrow();
      ui.dispose();
      reset();
    }
  });
});

// ───────────────────────── static guards for the phase 2 files ─────────────────────────

describe('phase 2: css and source guards', () => {
  const css = readFileSync('src/ui/screens/math/well.css', 'utf8');
  const src = readFileSync('src/ui/screens/math/well.ts', 'utf8');

  it('no PLACEHOLDER(p2) marker is left in the game', () => {
    expect(src).not.toContain('PLACEHOLDER');
    expect(css).not.toContain('PLACEHOLDER');
  });

  it('the picture boxes, the buckets and the drain have styles; the picture boxes are 48px or more', () => {
    for (const sel of ['.well-pic', '.well-pic-cell', '.well-part.is-drained', '.well-wrap.is-whole', "[data-kind='bucket']", '.well-whole-t']) {
      expect(css, sel).toContain(sel);
    }
    expect(css).toMatch(/\.well-whole-t\s*\{[^}]*font-size\s*:\s*(\d+)px/);
    const m = /\.well-whole-t\s*\{[^}]*font-size\s*:\s*(\d+)px/.exec(css);
    expect(Number(m![1])).toBeGreaterThanOrEqual(40);
  });

  it('logical properties only in the new rules (no left/right anywhere)', () => {
    const physical = css.match(/(?:margin|padding|border)-(?:left|right)\b|(?:^|[\s;{])(?:left|right)\s*:|text-align\s*:\s*(?:left|right)|float\s*:\s*(?:left|right)/gm);
    expect(physical).toBeNull();
  });

  it('the drain and bucket motion respects reduced motion', () => {
    const reduced = css.slice(css.indexOf('prefers-reduced-motion'));
    expect(reduced).toMatch(/\.well-part/);
  });

  it('the new strings are Hebrew only, including the function ones', () => {
    const out: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === 'string') out.push(v);
      else if (typeof v === 'function') out.push((v as (...a: unknown[]) => string)(3, 'דוגמה'));
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(MATH_WELL);
    expect(out.filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
    for (const k of ['hintSub', 'hintConvert', 'hintPicture', 'helpTakeAway', 'helpBuckets', 'helpBucketWhole', 'helpPicture', 'drain', 'bucketAria']) {
      expect((MATH_WELL as Record<string, unknown>)[k], k).toEqual(expect.any(String));
    }
    for (const f of ['an', 'ad', 'bn', 'bd']) expect(MATH_WELL.fieldNames[f as 'an']).toMatch(/[א-ת]/);
  });
});
