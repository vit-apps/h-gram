// @vitest-environment happy-dom
/**
 * מקדש הקרניים (poly math game, screens-dev U-POLY): crystals and beams.
 * Real taps (a click on the element of a testid, the digit keypad through onKey), every verdict from the real
 * checkers of src/math/poly.ts, an independent oracle for the geometry the game draws, and the 360×640 fit up to
 * the decagon. Layout in pixels is geometry here (happy-dom has no layout): the CSS constants are mirrored in
 * POLY_VIEW and the e2e specs check the real thing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../../src/app/contracts';
import type { GridPoint, MathAnswer, MathCheck, MathPart, MathStep, NudgeReason, PartValue, PolySpec } from '../../../../src/core/types';
import { MATH_FEEDBACK } from '../../../../src/i18n/math/feedback';
import { MATH_POLY } from '../../../../src/i18n/math/poly';
import type { LevelDef } from '../../../../src/math/ladders';
import { checkPoly, checkPolyPart, genPoly, POLY_TERMS } from '../../../../src/math/poly';
import { createRng } from '../../../../src/core/rng';
import { POLY_TEMPLATES, adjacent, variantOf } from '../../../../src/math/polygons';
import type { MathGameEnv, MathGameUi, MathTap } from '../../../../src/ui/screens/math/game-api';
import {
  POLY_BOARD, POLY_VIEW, boardPixels, createPolyGame, diagonalFacts, fanTriangles, frameFor, isConvexPts, polyMeta,
  reflexIndices, splitHalves,
} from '../../../../src/ui/screens/math/poly';

// ───────────────────────── fixtures ─────────────────────────

const def = (n: number): LevelDef => ({ id: `poly.${n}`, skill: 'poly', order: n - 1, biome: 'temple' });
function gen(level: number, seed: number, step: MathStep = 'plain'): PolySpec {
  return genPoly({ itemId: `m-poly.${level}`, step, seed }, def(level));
}
function find(level: number, pred: (s: PolySpec) => boolean, step: MathStep = 'plain'): PolySpec {
  for (let seed = 1; seed < 6000; seed += 1) {
    const s = gen(level, seed, step);
    if (pred(s)) return s;
  }
  throw new Error(`no poly.${level} spec found`);
}
/** The level that generates an ask (poly.4 mixes is-diagonal and no-diagonal). */
function findAsk(a: PolySpec['ask'], extra: (s: PolySpec) => boolean = () => true, step: MathStep = 'plain'): PolySpec {
  const levels: Record<PolySpec['ask'], number> = {
    'count-name': 1, 'sides-relation': 2, 'is-diagonal': 3, 'no-diagonal': 4, 'diagonals-from': 5, rule: 6, split: 7, convex: 8, 'quad-name': 9,
  };
  return find(levels[a], (s) => s.ask === a && extra(s), step);
}

interface Rig {
  stage: HTMLElement;
  env: MathGameEnv;
  sfx: ReturnType<typeof vi.fn>;
  entry: ReturnType<typeof vi.fn>;
  finish: ReturnType<typeof vi.fn>;
  keypad: ReturnType<typeof vi.fn>;
  nudge: ReturnType<typeof vi.fn>;
  checkPart: ReturnType<typeof vi.fn>;
  check: ReturnType<typeof vi.fn>;
}

function rig(over: { checkPart?: (s: PolySpec, i: number, v: PartValue) => MathCheck } = {}): Rig {
  const stage = document.createElement('div');
  stage.dir = 'ltr';
  document.body.appendChild(stage);
  const sfx = vi.fn();
  const entry = vi.fn();
  const finish = vi.fn();
  const keypad = vi.fn();
  const nudge = vi.fn();
  const checkPart = vi.fn(over.checkPart ?? ((s: PolySpec, i: number, v: PartValue) => checkPolyPart(s, i, v)));
  const check = vi.fn((s: PolySpec, a: MathAnswer) => checkPoly(s, a));
  const ctx = {
    audio: { sfx },
    clock: { now: () => 1000, onTick: () => () => undefined, fake: true },
    math: { check, checkPart },
  } as unknown as AppCtx;
  const env: MathGameEnv = { ctx, stage, step: 'plain', keypad, entry, nudge, helpOpened: vi.fn(), finish };
  return { stage, env, sfx, entry, finish, keypad, nudge, checkPart, check };
}

const start = (r: Rig, s: PolySpec): MathGameUi => createPolyGame(r.env, s);
const q = (r: Rig, testid: string): HTMLElement | null => r.stage.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
const must = (r: Rig, testid: string): HTMLElement => {
  const el = q(r, testid);
  if (!el) throw new Error(`no element ${testid}`);
  return el;
};

/** One real tap: the element is clicked like a finger would; a keypad key goes through the host's onKey. */
function tap(r: Rig, ui: MathGameUi, t: MathTap | null): void {
  if (!t) throw new Error('no tap');
  const m = /^mkey-(\d|back|ok)$/.exec(t.testid);
  if (m) { ui.onKey(m[1] as Parameters<MathGameUi['onKey']>[0]); return; }
  must(r, t.testid).click();
}
const tapAll = (r: Rig, ui: MathGameUi, taps: MathTap[]): void => { for (const t of taps) tap(r, ui, t); };
const typeNumber = (r: Rig, ui: MathGameUi, n: number): void => {
  for (const ch of String(n)) ui.onKey(ch as Parameters<MathGameUi['onKey']>[0]);
  ui.onKey('ok');
};
const vertexTap = (i: number): MathTap => ({ testid: `poly-v-${i}` });
const tileTap = (i: number): MathTap => ({ testid: `poly-tile-${i}` });
const sideTap = (i: number): MathTap => ({ testid: `poly-side-${i}` });

vi.setConfig({ testTimeout: 60_000 });
beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => { vi.useRealTimers(); });

const partOf = (s: PolySpec, i: number): MathPart => s.parts[i] as MathPart;

/** All the ways a level can be played: one spec per ask, a few seeds each (the loops below widen it). */
const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

// ───────────────────────── render ─────────────────────────

describe('render', () => {
  it('is an LTR root with the board, the crystals as buttons for the vertex asks, and no input', () => {
    const r = rig();
    const s = findAsk('diagonals-from');
    start(r, s);
    const root = must(r, 'mx-poly');
    expect(root.getAttribute('dir')).toBe('ltr');
    expect(root.dataset.ask).toBe('diagonals-from');
    expect(must(r, 'poly-board')).not.toBeNull();
    for (let i = 0; i < s.vertices.length; i += 1) {
      const el = must(r, `poly-v-${i}`);
      expect(el.dataset.state).toBe(i === s.marked ? 'marked' : 'idle');
    }
    expect(must(r, `poly-v-${s.marked}`).tagName).toBe('SPAN');
    const other = [...Array(s.vertices.length).keys()].find((i) => i !== s.marked)!;
    expect(must(r, `poly-v-${other}`).tagName).toBe('BUTTON');
    expect(r.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
  });

  it('keeps every button out of the tab order and every tap target at least 48px', () => {
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 12; seed += 1) {
        const r = rig();
        start(r, gen(level, seed));
        for (const b of r.stage.querySelectorAll('button')) expect(b.getAttribute('tabindex'), `poly.${level}/${seed}`).toBe('-1');
        document.body.innerHTML = '';
      }
    }
    expect(POLY_VIEW.hit).toBeGreaterThanOrEqual(48);
  });

  it('has Hebrew only: no Latin letter in any visible text or accessibility label, on every level', () => {
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 25; seed += 1) {
        const r = rig();
        const s = gen(level, seed);
        const ui = start(r, s);
        const texts: string[] = [r.stage.textContent ?? ''];
        for (const el of r.stage.querySelectorAll('*')) {
          for (const a of ['aria-label', 'title', 'alt', 'placeholder']) { const v = el.getAttribute(a); if (v) texts.push(v); }
        }
        expect(texts.join(' '), `poly.${level}/${seed}`).not.toMatch(/[A-Za-z]/);
        ui.dispose();
        document.body.innerHTML = '';
      }
    }
  });

  it('draws every ask without throwing and puts the question of the first part on screen', () => {
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 40; seed += 1) {
        const r = rig();
        const s = gen(level, seed, (['guided', 'plain', 'solo'] as const)[seed % 3]);
        start(r, s);
        expect(must(r, 'poly-question').textContent, `poly.${level}/${seed}`).not.toBe('');
        expect(r.finish).not.toHaveBeenCalled();
        document.body.innerHTML = '';
      }
    }
  });

  it('shows the keypad only while a number part is open', () => {
    const r = rig();
    const s = findAsk('count-name');
    const ui = start(r, s);
    expect(r.keypad).toHaveBeenLastCalledWith(true);
    typeNumber(r, ui, (partOf(s, 0) as { answer: number }).answer);
    expect(r.keypad).toHaveBeenLastCalledWith(true);
    typeNumber(r, ui, (partOf(s, 1) as { answer: number }).answer);
    expect(r.keypad).toHaveBeenLastCalledWith(false);
    const t = rig();
    start(t, findAsk('convex'));
    expect(t.keypad).not.toHaveBeenCalledWith(true);
  });

  it('draws the segment of "is it a diagonal?" dashed, and a wavy curve for a curved one', () => {
    const plain = findAsk('is-diagonal', (s) => s.segment?.kind === 'diag-in');
    const r1 = rig();
    start(r1, plain);
    expect(r1.stage.querySelectorAll('[data-seg="line"]').length).toBe(1);
    const curved = findAsk('is-diagonal', (s) => s.segment?.kind === 'curved');
    const r2 = rig();
    start(r2, curved);
    expect(r2.stage.querySelectorAll('[data-seg="curve"]').length).toBe(1);
    expect(r2.stage.querySelectorAll('[data-seg="line"]').length).toBe(0);
  });

  it('draws only the two diagonals for the quadrilateral name, and marks only when the spec asks', () => {
    const marked = findAsk('quad-name', (s) => s.diagonals?.marks === true);
    const r1 = rig();
    start(r1, marked);
    expect(r1.stage.querySelectorAll('[data-diagonal]').length).toBe(2);
    expect(r1.stage.querySelectorAll('.poly-wall').length).toBe(0);
    expect(r1.stage.querySelectorAll('[data-mark]').length).toBeGreaterThan(0);
    const bare = findAsk('quad-name', (s) => s.diagonals?.marks === false, 'solo');
    const r2 = rig();
    start(r2, bare);
    expect(r2.stage.querySelectorAll('[data-mark]').length).toBe(0);
  });

  it('shows the "rule" exercises as a tablet, with no board to tap', () => {
    const fwd = findAsk('rule', (s) => s.given?.n !== undefined);
    const r = rig();
    start(r, fwd);
    expect(q(r, 'poly-tablet')!.textContent).toContain(String(fwd.given!.n));
    expect(q(r, 'poly-v-0')).toBeNull();
    const rev = findAsk('rule', (s) => s.given?.k !== undefined);
    const r2 = rig();
    start(r2, rev);
    expect(q(r2, 'poly-tablet')!.textContent).toContain(String(rev.given!.k));
  });

  it('shows the four shapes of "which has no diagonal?" as big buttons', () => {
    const s = findAsk('no-diagonal');
    const r = rig();
    start(r, s);
    for (let i = 0; i < 4; i += 1) {
      const b = must(r, `poly-shape-${i}`);
      expect(b.tagName).toBe('BUTTON');
      expect(b.querySelectorAll('svg').length).toBe(1);
    }
  });
});

// ───────────────────────── vertex-set (poly.5) ─────────────────────────

describe('vertex-set: tap the crystals the lit crystal reaches', () => {
  const concave = (s: PolySpec): boolean => !isConvexPts(s.vertices);

  it('fires a beam for each right crystal and takes it back on a second tap', () => {
    const r = rig();
    const s = findAsk('diagonals-from', (x) => (partOf(x, 0) as { answer: number[] }).answer.length >= 3);
    const answer = (partOf(s, 0) as { answer: number[] }).answer;
    const ui = start(r, s);
    expect(r.stage.querySelectorAll('[data-beam]').length).toBe(0);
    tap(r, ui, vertexTap(answer[0]!));
    expect(r.stage.querySelectorAll('[data-beam]').length).toBe(1);
    expect(must(r, `poly-v-${answer[0]}`).dataset.state).toBe('lit');
    expect(r.sfx).toHaveBeenCalledWith('beam-zap');
    tap(r, ui, vertexTap(answer[1]!));
    expect(r.stage.querySelectorAll('[data-beam]').length).toBe(2);
    // the second tap on the same crystal removes its beam
    tap(r, ui, vertexTap(answer[0]!));
    expect(r.stage.querySelectorAll('[data-beam]').length).toBe(1);
    expect(must(r, `poly-v-${answer[0]}`).dataset.state).toBe('idle');
    expect(r.finish).not.toHaveBeenCalled();
    // ... and it can be put back
    tap(r, ui, vertexTap(answer[0]!));
    expect(r.stage.querySelectorAll('[data-beam]').length).toBe(2);
  });

  it('judges the set with ctx.math.checkPart when the last right beam is fired, then asks for the count', () => {
    const r = rig();
    const s = findAsk('diagonals-from');
    const answer = (partOf(s, 0) as { answer: number[] }).answer;
    const ui = start(r, s);
    for (const v of answer) tap(r, ui, vertexTap(v));
    expect(r.checkPart).toHaveBeenCalledWith(s, 0, [...answer].sort((a, b) => a - b));
    expect(r.finish).not.toHaveBeenCalled();
    expect(q(r, 'poly-floor')!.dataset.split).toBeDefined();
    expect(r.keypad).toHaveBeenLastCalledWith(true);
    typeNumber(r, ui, s.vertices.length - 3);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true, true] });
  });

  it('splits a convex floor into glowing triangles (n - 2 of them), and a concave one does not pretend to', () => {
    const cv = findAsk('diagonals-from', (x) => isConvexPts(x.vertices));
    const r = rig();
    const ui = start(r, cv);
    for (const v of (partOf(cv, 0) as { answer: number[] }).answer) tap(r, ui, vertexTap(v));
    expect(r.stage.querySelectorAll('[data-tri]').length).toBe(cv.vertices.length - 2);
    const cc = findAsk('diagonals-from', concave);
    const r2 = rig();
    const ui2 = start(r2, cc);
    for (const v of (partOf(cc, 0) as { answer: number[] }).answer) tap(r2, ui2, vertexTap(v));
    expect(r2.stage.querySelectorAll('[data-tri]').length).toBe(0);
    expect(q(r2, 'poly-floor')!.dataset.split).toBeDefined();
  });

  it('a neighbour crystal is a wall: the beam fizzles, drew-side, a miss', () => {
    const r = rig();
    const s = findAsk('diagonals-from');
    const n = s.vertices.length;
    const ui = start(r, s);
    tap(r, ui, vertexTap((s.marked! + 1) % n));
    expect(r.sfx).toHaveBeenCalledWith('beam-fizzle');
    expect(r.entry).toHaveBeenCalledWith(false);
    expect(r.finish).toHaveBeenCalledTimes(1);
    const arg = r.finish.mock.calls[0]![0];
    expect(arg.correct).toBe(false);
    expect(arg.misconception).toBe('drew-side');
    expect(arg.partResults).toEqual([false, false]);
    expect(q(r, 'poly-note')!.textContent).toBe(MATH_POLY.wall);
    // the right beams are shown after the miss
    expect(r.stage.querySelectorAll('[data-beam]').length).toBeGreaterThan(0);
  });

  it('"no more" with beams missing is a miss; with a concave floor the outside one is named (missed-outside)', () => {
    const s = findAsk('diagonals-from', (x) => {
      const m = x.marked!;
      const ans = (partOf(x, 0) as { answer: number[] }).answer;
      const res = checkPolyPart(x, 0, ans.filter((v) => v !== ans[ans.length - 1]));
      return concave(x) && ans.length >= 2 && res.verdict === 'wrong' && res.misconception === 'missed-outside' && m >= 0;
    });
    const r = rig();
    const ui = start(r, s);
    const ans = (partOf(s, 0) as { answer: number[] }).answer;
    for (const v of ans.slice(0, -1)) tap(r, ui, vertexTap(v));
    const done = must(r, 'poly-done') as HTMLButtonElement;
    expect(done.disabled).toBe(false);
    done.click();
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish.mock.calls[0]![0].misconception).toBe('missed-outside');
  });

  it('the "no more" button is off until a beam is fired and off after the exercise ends', () => {
    const r = rig();
    const s = findAsk('diagonals-from');
    const ui = start(r, s);
    expect((must(r, 'poly-done') as HTMLButtonElement).disabled).toBe(true);
    tap(r, ui, vertexTap((partOf(s, 0) as { answer: number[] }).answer[0]!));
    expect((must(r, 'poly-done') as HTMLButtonElement).disabled).toBe(false);
    ui.autoAnswer(false);
    expect((must(r, 'poly-done') as HTMLButtonElement).disabled).toBe(true);
  });

  it('a wrong count after the floor splits is a miss with its misconception', () => {
    const r = rig();
    const s = findAsk('diagonals-from');
    const ui = start(r, s);
    for (const v of (partOf(s, 0) as { answer: number[] }).answer) tap(r, ui, vertexTap(v));
    typeNumber(r, ui, s.vertices.length - 2);
    const arg = r.finish.mock.calls[0]![0];
    expect(arg.correct).toBe(false);
    expect(arg.misconception).toBe('excluded-one-neighbour');
    expect(arg.partResults).toEqual([true, false]);
    expect(arg.expected).toBe(String(s.vertices.length - 3));
  });
});

// ───────────────────────── vertex-pair (poly.7) ─────────────────────────

describe('vertex-pair: one beam that splits the floor', () => {
  it('a first tap lights a crystal, tapping it again lets go', () => {
    const r = rig();
    const s = findAsk('split');
    const ui = start(r, s);
    tap(r, ui, vertexTap(0));
    expect(must(r, 'poly-v-0').dataset.state).toBe('pick');
    tap(r, ui, vertexTap(0));
    expect(must(r, 'poly-v-0').dataset.state).toBe('idle');
    expect(r.checkPart).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('every valid pair, in either tap order, splits the floor into two halves and is right', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const s = gen(7, seed);
      const valid = (partOf(s, 0) as { valid: [number, number][] }).valid;
      for (const [a, b] of valid) {
        for (const [x, y] of [[a, b], [b, a]] as const) {
          const r = rig();
          const ui = start(r, s);
          tap(r, ui, vertexTap(x));
          tap(r, ui, vertexTap(y));
          expect(r.checkPart, `seed ${seed}`).toHaveBeenCalledWith(s, 0, [x, y]);
          expect(r.finish, `seed ${seed}`).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true] });
          expect(r.stage.querySelectorAll('[data-half]').length).toBe(2);
          document.body.innerHTML = '';
        }
      }
    }
  });

  it('the two halves have the vertex counts the spec asks for', () => {
    const s = findAsk('split');
    const [a, b] = (partOf(s, 0) as { valid: [number, number][] }).valid[0]!;
    const n = s.vertices.length;
    const [h1, h2] = splitHalves(n, a, b);
    expect([h1.length, h2.length].sort()).toEqual([...s.split!].sort());
    // the two halves share exactly the two ends of the beam and together cover every vertex
    expect(h1.filter((v) => h2.includes(v)).sort()).toEqual([a, b].sort());
    expect(new Set([...h1, ...h2]).size).toBe(n);
  });

  it('a side is a wall: drew-side; an outside diagonal is "outside-cannot-split"; both are a miss', () => {
    const s = findAsk('split');
    const n = s.vertices.length;
    const r = rig();
    const ui = start(r, s);
    tap(r, ui, vertexTap(0));
    tap(r, ui, vertexTap(1 % n));
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, misconception: 'drew-side', partResults: [false] });
    expect(r.sfx).toHaveBeenCalledWith('beam-fizzle');
    // a valid split is shown after the miss
    expect(r.stage.querySelectorAll('[data-half]').length).toBe(2);

    const out = find(7, (x) => {
      const nn = x.vertices.length;
      for (let i = 0; i < nn; i += 1) for (let j = i + 2; j < nn; j += 1) {
        if (adjacent(nn, i, j)) continue;
        const c = checkPolyPart(x, 0, [i, j]);
        if (c.verdict === 'wrong' && c.misconception === 'outside-cannot-split') return true;
      }
      return false;
    });
    const nn = out.vertices.length;
    let pair: [number, number] = [0, 0];
    for (let i = 0; i < nn; i += 1) for (let j = i + 2; j < nn; j += 1) {
      const c = checkPolyPart(out, 0, [i, j]);
      if (!adjacent(nn, i, j) && c.verdict === 'wrong' && c.misconception === 'outside-cannot-split') pair = [i, j];
    }
    const r2 = rig();
    const ui2 = start(r2, out);
    tapAll(r2, ui2, [vertexTap(pair[0]), vertexTap(pair[1])]);
    expect(r2.finish.mock.calls[0]![0].misconception).toBe('outside-cannot-split');
  });

  it('names the polygon and its two halves in the prompt', () => {
    const s = findAsk('split');
    const text = polyMeta.prompt(s);
    expect(text).toContain('חלקו');
    expect(text).not.toMatch(/\d/);
    expect(text).toBe(MATH_POLY.splitPrompt(s.vertices.length, s.split![0], s.split![1]));
  });
});

// ───────────────────────── side-pair (poly.2, tap form) ─────────────────────────

describe('side-pair: two adjacent sides', () => {
  const tapForm = (s: PolySpec): boolean => s.parts[0]?.kind === 'side-pair';

  it('puts one button on every side and lights the picked side', () => {
    const s = findAsk('sides-relation', tapForm);
    const r = rig();
    const ui = start(r, s);
    for (let i = 0; i < s.vertices.length; i += 1) expect(must(r, `poly-side-${i}`).tagName).toBe('BUTTON');
    tap(r, ui, sideTap(0));
    expect(must(r, 'poly-side-0').dataset.state).toBe('pick');
    tap(r, ui, sideTap(0));
    expect(must(r, 'poly-side-0').dataset.state).toBe('idle');
  });

  it('two sides that share a vertex are right, in either order', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const s = gen(2, seed);
      if (!tapForm(s)) continue;
      const valid = (partOf(s, 0) as { valid: [number, number][] }).valid;
      for (const [a, b] of valid) {
        for (const [x, y] of [[a, b], [b, a]] as const) {
          const r = rig();
          const ui = start(r, s);
          tapAll(r, ui, [sideTap(x), sideTap(y)]);
          expect(r.checkPart).toHaveBeenCalledWith(s, 0, [x, y]);
          expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true] });
          document.body.innerHTML = '';
        }
      }
    }
  });

  it('two sides that do not touch are a miss', () => {
    const s = findAsk('sides-relation', (x) => tapForm(x) && x.vertices.length >= 5);
    const r = rig();
    const ui = start(r, s);
    tapAll(r, ui, [sideTap(0), sideTap(2)]);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, partResults: [false] });
  });
});

// ───────────────────────── shape (poly.4: no diagonal) ─────────────────────────

describe('shape: which polygon has no diagonal', () => {
  it('the triangle is right and the beams try and fail on it', () => {
    const s = findAsk('no-diagonal');
    const answer = (partOf(s, 0) as { answer: number }).answer;
    const r = rig();
    const ui = start(r, s);
    tap(r, ui, { testid: `poly-shape-${answer}` });
    expect(r.checkPart).toHaveBeenCalledWith(s, 0, answer);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true] });
    expect(r.sfx).toHaveBeenCalledWith('beam-fizzle');
    expect(must(r, `poly-shape-${answer}`).dataset.state).toBe('right');
  });

  it('any other shape is a miss and the triangle is shown', () => {
    const s = findAsk('no-diagonal');
    const answer = (partOf(s, 0) as { answer: number }).answer;
    const wrong = [0, 1, 2, 3].find((i) => i !== answer)!;
    const r = rig();
    const ui = start(r, s);
    tap(r, ui, { testid: `poly-shape-${wrong}` });
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, partResults: [false] });
    expect(must(r, `poly-shape-${wrong}`).dataset.state).toBe('wrong');
    expect(must(r, `poly-shape-${answer}`).dataset.state).toBe('right');
  });
});

// ───────────────────────── tile parts and number parts ─────────────────────────

describe('tiles and numbers in order', () => {
  it('poly.1: sides, vertices, name; every part judged by checkPart in order', () => {
    const s = findAsk('count-name');
    const n = s.vertices.length;
    const nameTile = partOf(s, 2) as { answer: number };
    const r = rig();
    const ui = start(r, s);
    expect(q(r, 'poly-tile-0')).toBeNull();
    typeNumber(r, ui, n);
    expect(r.checkPart).toHaveBeenLastCalledWith(s, 0, n);
    expect(r.finish).not.toHaveBeenCalled();
    typeNumber(r, ui, n);
    expect(r.checkPart).toHaveBeenLastCalledWith(s, 1, n);
    const tiles = [...r.stage.querySelectorAll('[data-testid^="poly-tile-"]')];
    expect(tiles.length).toBe(4);
    tap(r, ui, tileTap(nameTile.answer));
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true, true, true] });
  });

  it('a wrong number ends the exercise at once with the rest of the parts unanswered', () => {
    const s = findAsk('count-name');
    const r = rig();
    const ui = start(r, s);
    typeNumber(r, ui, s.vertices.length + 1);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, partResults: [false, false, false], expected: String(s.vertices.length) });
    expect(r.entry).toHaveBeenCalledWith(false);
  });

  it('a concave polygon named after what it looks like gets named-by-look', () => {
    const s = findAsk('count-name', (x) => {
      if (isConvexPts(x.vertices)) return false;
      const p = partOf(x, 2) as { options: { term?: string }[] };
      return p.options.some((o) => o.term === 'rectangle' || o.term === 'triangle' || o.term === 'trapezoid' || o.term === 'square');
    });
    const p = partOf(s, 2) as { options: { term?: string }[] };
    const look = p.options.findIndex((o) => o.term === 'rectangle' || o.term === 'triangle' || o.term === 'trapezoid' || o.term === 'square');
    const r = rig();
    const ui = start(r, s);
    typeNumber(r, ui, s.vertices.length);
    typeNumber(r, ui, s.vertices.length);
    tap(r, ui, tileTap(look));
    expect(r.finish.mock.calls[0]![0].misconception).toBe('named-by-look');
  });

  it('the keypad: digits, back, and ok on an empty box does nothing', () => {
    const s = findAsk('count-name');
    const r = rig();
    const ui = start(r, s);
    ui.onKey('ok');
    expect(r.checkPart).not.toHaveBeenCalled();
    ui.onKey('1');
    ui.onKey('2');
    expect(must(r, 'poly-num').textContent).toContain('12');
    ui.onKey('back');
    expect(must(r, 'poly-num').textContent).toContain('1');
    expect(must(r, 'poly-num').textContent).not.toContain('12');
    ui.onKey('back');
    ui.onKey('back');
    expect(must(r, 'poly-num').textContent).toContain(MATH_POLY.numPlaceholder);
    // at most three digits
    for (const k of ['1', '2', '3', '4'] as const) ui.onKey(k);
    expect(must(r, 'poly-num').textContent).toContain('123');
    expect(must(r, 'poly-num').textContent).not.toContain('1234');
  });

  it('poly.3: "not a diagonal" opens the reason tiles only after the verdict; the reason ends it', () => {
    const s = findAsk('is-diagonal', (x) => x.parts.length === 2 && x.segment?.kind === 'side');
    const verdict = partOf(s, 0) as { answer: number };
    const reason = partOf(s, 1) as { answer: number; options: unknown[] };
    const r = rig();
    const ui = start(r, s);
    expect([...r.stage.querySelectorAll('[data-testid^="poly-tile-"]')].length).toBe(2);
    tap(r, ui, tileTap(verdict.answer));
    expect(r.finish).not.toHaveBeenCalled();
    expect([...r.stage.querySelectorAll('[data-testid^="poly-tile-"]')].length).toBe(reason.options.length);
    tap(r, ui, tileTap(reason.answer));
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true, true] });
  });

  it('a wrong reason is a miss and the segment fizzles', () => {
    const s = findAsk('is-diagonal', (x) => x.parts.length === 2);
    const verdict = partOf(s, 0) as { answer: number };
    const reason = partOf(s, 1) as { answer: number };
    const r = rig();
    const ui = start(r, s);
    tap(r, ui, tileTap(verdict.answer));
    tap(r, ui, tileTap([0, 1, 2].find((i) => i !== reason.answer)!));
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, partResults: [true, false] });
    expect(r.sfx).toHaveBeenCalledWith('beam-fizzle');
  });

  it('a diagonal verdict is one part: the beam lights and the exercise is done', () => {
    const s = findAsk('is-diagonal', (x) => x.parts.length === 1);
    const r = rig();
    const ui = start(r, s);
    tap(r, ui, tileTap((partOf(s, 0) as { answer: number }).answer));
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true] });
    expect(r.sfx).toHaveBeenCalledWith('beam-zap');
    expect(q(r, 'poly-seg')!.dataset.state).toBe('fire');
  });

  it('the wrong verdict names the misconception for the host (a side called a diagonal)', () => {
    const s = findAsk('is-diagonal', (x) => x.segment?.kind === 'side');
    const verdict = partOf(s, 0) as { answer: number };
    const r = rig();
    const ui = start(r, s);
    tap(r, ui, tileTap(1 - verdict.answer));
    expect(r.finish.mock.calls[0]![0].misconception).toBe('side-is-diagonal');
    expect(Object.keys(MATH_FEEDBACK)).toContain('side-is-diagonal');
  });

  it('poly.9: a true but less precise name is a nudge: no try used, the tile greys, the right one still finishes', () => {
    const s = findAsk('quad-name', (x) => ((partOf(x, 0) as { alsoTrue?: number[] }).alsoTrue ?? []).length > 0);
    const part = partOf(s, 0) as { answer: number; alsoTrue: number[] };
    const r = rig();
    const ui = start(r, s);
    tap(r, ui, tileTap(part.alsoTrue[0]!));
    expect(r.nudge).toHaveBeenCalledWith('want-precise' satisfies NudgeReason);
    expect(r.finish).not.toHaveBeenCalled();
    expect(r.entry).not.toHaveBeenCalledWith(false);
    expect(must(r, `poly-tile-${part.alsoTrue[0]}`).dataset.state).toBe('almost');
    expect((must(r, `poly-tile-${part.alsoTrue[0]}`) as HTMLButtonElement).disabled).toBe(true);
    tap(r, ui, tileTap(part.answer));
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true] });
  });

  it('poly.9: rectangle called rhombus is rectangle-perpendicular', () => {
    const s = findAsk('quad-name', (x) => {
      const p = partOf(x, 0) as { answer: number; options: { term: string }[] };
      return p.options[p.answer]!.term === 'rectangle';
    });
    const p = partOf(s, 0) as { options: { term: string }[] };
    const r = rig();
    const ui = start(r, s);
    tap(r, ui, tileTap(p.options.findIndex((o) => o.term === 'rhombus')));
    expect(r.finish.mock.calls[0]![0].misconception).toBe('rectangle-perpendicular');
  });

  it('poly.8: yes or no', () => {
    const s = findAsk('convex');
    const answer = (partOf(s, 0) as { answer: number }).answer;
    const r = rig();
    const ui = start(r, s);
    tap(r, ui, tileTap(answer));
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true] });
    const r2 = rig();
    const ui2 = start(r2, s);
    tap(r2, ui2, tileTap(1 - answer));
    expect(r2.finish.mock.calls[0]![0]).toMatchObject({ correct: false, partResults: [false] });
  });

  it('poly.8: after the answer the reflex crystals of a concave polygon glow', () => {
    const s = findAsk('convex', (x) => !isConvexPts(x.vertices));
    const r = rig();
    const ui = start(r, s);
    ui.autoAnswer(true);
    const glowing = [...r.stage.querySelectorAll('[data-testid^="poly-v-"][data-state="glow"]')];
    expect(glowing.length).toBe(reflexIndices(s.vertices).length);
    expect(glowing.length).toBeGreaterThan(0);
  });

  it('poly.6: the exercise tile (an LTR box), then the number', () => {
    const s = findAsk('rule');
    const tile = partOf(s, 0) as { answer: number };
    const num = partOf(s, 1) as { answer: number };
    const r = rig();
    const ui = start(r, s);
    const t = must(r, `poly-tile-${tile.answer}`);
    expect(t.querySelector('[dir="ltr"]')).not.toBeNull();
    tap(r, ui, tileTap(tile.answer));
    expect(r.keypad).toHaveBeenLastCalledWith(true);
    typeNumber(r, ui, num.answer);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true, true] });
  });

  it('poly.6: the reverse exercise counts sides, and k - 3 is "subtracted-instead"', () => {
    const s = findAsk('rule', (x) => x.given?.k !== undefined && x.given.k >= 4);
    const tile = partOf(s, 0) as { answer: number };
    const num = partOf(s, 1) as { answer: number };
    const r = rig();
    const ui = start(r, s);
    tap(r, ui, tileTap(tile.answer));
    typeNumber(r, ui, num.answer - 6);
    expect(r.finish.mock.calls[0]![0].misconception).toBe('subtracted-instead');
  });
});

// ───────────────────────── the line under a solved board ─────────────────────────

describe('the line under a solved board is a true sentence about what was seen', () => {
  const solved = (s: PolySpec): Rig => { const r = rig(); const ui = start(r, s); ui.autoAnswer(true); return r; };
  const noteOf = (r: Rig): string => must(r, 'poly-note').textContent ?? '';

  it('convex: "not convex" when the answer was yes, "convex" when it was no', () => {
    const yes = findAsk('convex', (x) => !isConvexPts(x.vertices));
    expect(noteOf(solved(yes))).toBe(MATH_POLY.won['convex-yes']);
    const no = findAsk('convex', (x) => isConvexPts(x.vertices));
    expect(noteOf(solved(no))).toBe(MATH_POLY.won['convex-no']);
  });

  it('is-diagonal: says what the beam did', () => {
    const d = findAsk('is-diagonal', (x) => x.parts.length === 1);
    expect(noteOf(solved(d))).toBe(MATH_POLY.won['diagonal-yes']);
    const nd = findAsk('is-diagonal', (x) => x.parts.length === 2);
    expect(noteOf(solved(nd))).toBe(MATH_POLY.won['diagonal-no']);
  });

  it('diagonals-from: the floor splits only when it is convex', () => {
    const cv = findAsk('diagonals-from', (x) => isConvexPts(x.vertices));
    expect(noteOf(solved(cv))).toBe(MATH_POLY.won['diagonals-split']);
    const cc = findAsk('diagonals-from', (x) => !isConvexPts(x.vertices));
    expect(noteOf(solved(cc))).toBe(MATH_POLY.won['diagonals-from']);
  });

  it('answer tiles read right to left (the first option is on the right), math tiles stay LTR', () => {
    const r = rig();
    start(r, findAsk('convex'));
    expect(r.stage.querySelector('.poly-tiles')!.getAttribute('dir')).toBe('rtl');
    const r2 = rig();
    start(r2, findAsk('rule'));
    for (const m of r2.stage.querySelectorAll('.poly-math')) expect(m.getAttribute('dir')).toBe('ltr');
    expect(r2.stage.querySelectorAll('.poly-math').length).toBe(3);
  });

  it('the open part is on the root, so a test can follow the exercise', () => {
    const r = rig();
    const s = findAsk('count-name');
    const ui = start(r, s);
    expect(must(r, 'mx-poly').dataset.part).toBe('0');
    typeNumber(r, ui, s.vertices.length);
    expect(must(r, 'mx-poly').dataset.part).toBe('1');
    typeNumber(r, ui, s.vertices.length);
    expect(must(r, 'mx-poly').dataset.part).toBe('2');
    ui.autoAnswer(true);
    expect(must(r, 'mx-poly').dataset.result).toBe('correct');
  });
});

// ───────────────────────── real taps: solution(), wrongTap(), autoAnswer ─────────────────────────

describe('the test bridge: solution(), wrongTap() and autoAnswer() use the same handlers as taps', () => {
  it('solution() solves every level at every step, through real taps only', () => {
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 60; seed += 1) {
        const s = gen(level, seed, (['guided', 'plain', 'solo'] as const)[seed % 3]);
        const r = rig();
        const ui = start(r, s);
        tapAll(r, ui, ui.solution());
        expect(r.finish, `poly.${level}/${seed}`).toHaveBeenCalledTimes(1);
        expect(r.finish.mock.calls[0]![0], `poly.${level}/${seed}`).toEqual({ correct: true, revealed: false, partResults: s.parts.map(() => true) });
        expect(ui.solution()).toEqual([]);
        document.body.innerHTML = '';
      }
    }
  });

  it('solution() works from the middle of an exercise too', () => {
    const s = findAsk('diagonals-from', (x) => (partOf(x, 0) as { answer: number[] }).answer.length >= 3);
    const r = rig();
    const ui = start(r, s);
    const first = (partOf(s, 0) as { answer: number[] }).answer[0]!;
    tap(r, ui, vertexTap(first));
    expect(ui.solution().map((t) => t.testid)).not.toContain(`poly-v-${first}`);
    tapAll(r, ui, ui.solution());
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true, true] });

    const c = findAsk('count-name');
    const r2 = rig();
    const ui2 = start(r2, c);
    ui2.onKey('9');
    tapAll(r2, ui2, ui2.solution());
    expect(r2.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true, true, true] });
  });

  it('wrongTap() leads to a wrong finish on every level (a pair or a number needs its follow-up tap)', () => {
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 60; seed += 1) {
        const s = gen(level, seed);
        const r = rig();
        const ui = start(r, s);
        for (let guard = 0; guard < 6 && r.finish.mock.calls.length === 0; guard += 1) {
          const t = ui.wrongTap();
          if (t === null) {
            // the only exercise with no wrong tap: every name is true of a square (all are "less precise")
            expect(level, `poly.${level}/${seed}`).toBe(9);
            expect((partOf(s, 0) as { alsoTrue?: number[] }).alsoTrue?.length).toBe(4);
            break;
          }
          tap(r, ui, t);
          if (r.finish.mock.calls.length === 0 && /^mkey-\d$/.test(t!.testid)) ui.onKey('ok');
        }
        if (r.finish.mock.calls.length === 0) { ui.autoAnswer(false); }
        expect(r.finish, `poly.${level}/${seed}`).toHaveBeenCalledTimes(1);
        expect(r.finish.mock.calls[0]![0].correct, `poly.${level}/${seed}`).toBe(false);
        expect(ui.wrongTap()).toBeNull();
        document.body.innerHTML = '';
      }
    }
  });

  it('wrongTap() is never a tile that is right or only less precise', () => {
    for (let seed = 1; seed <= 80; seed += 1) {
      const s = gen(9, seed);
      const r = rig();
      const ui = start(r, s);
      const t = ui.wrongTap();
      const p = partOf(s, 0) as { answer: number; alsoTrue?: number[] };
      if (t === null) { expect(p.alsoTrue?.length).toBe(4); continue; }
      const k = Number(t.testid.slice('poly-tile-'.length));
      expect(k).not.toBe(p.answer);
      expect(p.alsoTrue ?? []).not.toContain(k);
    }
  });

  it('autoAnswer(true) and autoAnswer(false) finish once, right and wrong, on every level', () => {
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 40; seed += 1) {
        for (const correct of [true, false]) {
          const s = gen(level, seed);
          const r = rig();
          const ui = start(r, s);
          ui.autoAnswer(correct);
          expect(r.finish, `poly.${level}/${seed}/${correct}`).toHaveBeenCalledTimes(1);
          expect(r.finish.mock.calls[0]![0].correct).toBe(correct);
          ui.autoAnswer(correct);
          expect(r.finish).toHaveBeenCalledTimes(1);
          document.body.innerHTML = '';
        }
      }
    }
  });

  it('the verdict always comes from ctx.math: a checker that says "wrong" to everything makes a miss', () => {
    const s = findAsk('convex');
    const r = rig({ checkPart: () => ({ verdict: 'wrong', expected: '', misconception: 'other' }) });
    const ui = start(r, s);
    tap(r, ui, tileTap((partOf(s, 0) as { answer: number }).answer));
    expect(r.finish.mock.calls[0]![0].correct).toBe(false);
    const r2 = rig({ checkPart: () => ({ verdict: 'correct' }) });
    const ui2 = start(r2, s);
    tap(r2, ui2, tileTap(1 - (partOf(s, 0) as { answer: number }).answer));
    expect(r2.finish.mock.calls[0]![0].correct).toBe(true);
  });

  it('a nudge from the checker uses no try, whatever the tile is', () => {
    const s = findAsk('convex');
    const r = rig({ checkPart: () => ({ verdict: 'nudge', reason: 'want-precise' }) });
    const ui = start(r, s);
    tap(r, ui, tileTap(0));
    expect(r.nudge).toHaveBeenCalledWith('want-precise');
    expect(r.finish).not.toHaveBeenCalled();
  });
});

// ───────────────────────── life cycle ─────────────────────────

describe('life cycle', () => {
  it('ignores every tap and key after the exercise has ended, and finishes only once', () => {
    const s = findAsk('convex');
    const r = rig();
    const ui = start(r, s);
    ui.autoAnswer(true);
    expect(r.finish).toHaveBeenCalledTimes(1);
    tap(r, ui, tileTap(0));
    tap(r, ui, tileTap(1));
    ui.onKey('5');
    ui.onKey('ok');
    expect(r.finish).toHaveBeenCalledTimes(1);
    for (const b of r.stage.querySelectorAll<HTMLButtonElement>('button')) expect(b.disabled).toBe(true);
  });

  it('dispose() removes the board and stops later work', () => {
    vi.useFakeTimers();
    const s = findAsk('diagonals-from');
    const r = rig();
    const ui = start(r, s);
    tap(r, ui, vertexTap((partOf(s, 0) as { answer: number[] }).answer[0]!));
    ui.dispose();
    expect(q(r, 'mx-poly')).toBeNull();
    expect(() => vi.runAllTimers()).not.toThrow();
    ui.dispose();
    expect(r.finish).not.toHaveBeenCalled();
    // a late tap on the removed board does nothing
    expect(ui.solution()).toEqual([]);
    expect(ui.wrongTap()).toBeNull();
  });
});

// ───────────────────────── meta ─────────────────────────

describe('polyMeta', () => {
  it('gives a Hebrew prompt for every ask, the temple scene, and an expected text', () => {
    expect(polyMeta.scene).toBe('temple');
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 30; seed += 1) {
        const s = gen(level, seed);
        const p = polyMeta.prompt(s);
        expect(p, `poly.${level}`).toMatch(/[֐-׿]/);
        expect(p).not.toMatch(/[A-Za-z]/);
        const e = polyMeta.expected(s);
        expect(e, `poly.${level}/${seed}`).not.toBe('');
        expect(e).not.toMatch(/[A-Za-z]/);
      }
    }
  });

  it('expected: the numbers of a counting exercise, the name of a tile exercise', () => {
    const c = findAsk('count-name');
    expect(polyMeta.expected(c)).toContain(String(c.vertices.length));
    const d = findAsk('diagonals-from');
    expect(polyMeta.expected(d)).toBe(String(d.vertices.length - 3));
    const rule = findAsk('rule');
    expect(polyMeta.expected(rule)).toBe(String((partOf(rule, 1) as { answer: number }).answer));
    const quad = findAsk('quad-name');
    const part = partOf(quad, 0) as { answer: number; options: { term: string }[] };
    expect(polyMeta.expected(quad)).toBe(MATH_POLY.terms[part.options[part.answer]!.term]);
  });
});

// ───────────────────────── the Hebrew names ─────────────────────────

describe('i18n', () => {
  it('names every term tile of the generator, in Hebrew', () => {
    for (const t of POLY_TERMS) {
      const name = MATH_POLY.terms[t];
      expect(name, t).toBeTruthy();
      expect(name).toMatch(/^[֐-׿ :]+$/);
    }
  });

  it('has a question line for every part key the generator makes', () => {
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 60; seed += 1) {
        const s = gen(level, seed);
        for (const p of s.parts) {
          const key = s.ask === 'rule' && p.key === 'exercise' ? (s.given?.k !== undefined ? 'exercise-sides' : 'exercise-count') : p.key;
          expect(MATH_POLY.q[s.ask]?.[key], `${s.ask}/${key}`).toBeTruthy();
        }
      }
    }
  });

  it('every function is total (odd arguments never throw or print Latin letters)', () => {
    for (const v of [1, 4, 'דוגמה', 7, 12]) {
      for (const text of [MATH_POLY.splitPrompt(v, 3, 5), MATH_POLY.ruleForward(v), MATH_POLY.ruleReverse(v), MATH_POLY.crystalAria(v), MATH_POLY.sideAria(v), MATH_POLY.shapeAria(v)]) {
        expect(text).not.toMatch(/[A-Za-z]|NaN|undefined/);
      }
    }
    expect(MATH_POLY.ruleReverse(1)).toBe('מכל קדקוד של מצולע יוצאים אלכסון אחד');
    expect(MATH_POLY.ruleForward(2)).toBe('במצולע בעל שתי צלעות');
    expect(MATH_POLY.splitPrompt(6, 4, 4)).toBe('חלקו את המשושה בקרן אחת לשני מרובעים');
    expect(MATH_POLY.splitPrompt(6, 3, 5)).toBe('חלקו את המשושה בקרן אחת למשולש ולמחומש');
  });
});

// ───────────────────────── geometry the game draws (independent oracle) ─────────────────────────

describe('geometry', () => {
  it('isConvexPts agrees with the convex flag of every template and every variant', () => {
    for (const t of POLY_TEMPLATES) {
      expect(isConvexPts(t.vertices), t.id).toBe(t.convex);
    }
  });

  it('reflexIndices: none for a convex polygon, at least one for a concave one, and each is a real reflex corner', () => {
    for (const t of POLY_TEMPLATES) {
      const idx = reflexIndices(t.vertices);
      if (t.convex) expect(idx, t.id).toEqual([]);
      else expect(idx.length, t.id).toBeGreaterThan(0);
    }
    // the L shape has exactly one reflex corner, at (2, 2)
    const l = POLY_TEMPLATES.find((t) => t.id === 'l-shape')!;
    expect(reflexIndices(l.vertices).map((i) => l.vertices[i])).toEqual([[2, 2]]);
  });

  it('fanTriangles(n, m): n - 2 triangles that all use the marked vertex and tile the fan in order', () => {
    for (const n of [4, 5, 6, 7, 8]) {
      for (let m = 0; m < n; m += 1) {
        const tris = fanTriangles(n, m);
        expect(tris.length).toBe(n - 2);
        for (const t of tris) {
          expect(t).toContain(m);
          expect(new Set(t).size).toBe(3);
        }
        // every vertex appears, and consecutive triangles share a diagonal from m
        expect(new Set(tris.flat()).size).toBe(n);
        for (let i = 1; i < tris.length; i += 1) {
          const shared = tris[i]!.filter((v) => tris[i - 1]!.includes(v));
          expect(shared.length).toBe(2);
        }
      }
    }
  });

  it('splitHalves cover the polygon and share the ends of the beam', () => {
    for (let n = 4; n <= 8; n += 1) {
      for (let a = 0; a < n; a += 1) for (let b = a + 2; b < n; b += 1) {
        if (a === 0 && b === n - 1) continue;
        const [h1, h2] = splitHalves(n, a, b);
        expect(h1[0]).toBe(a);
        expect(h1[h1.length - 1]).toBe(b);
        expect(h1.length + h2.length).toBe(n + 2);
      }
    }
  });

  it('diagonalFacts matches the class of every generated quadrilateral (poly.9, 300 seeds)', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 300; seed += 1) {
      const s = gen(9, seed, 'guided');
      const p = partOf(s, 0) as { answer: number; options: { term: string }[] };
      const cls = p.options[p.answer]!.term;
      const f = diagonalFacts(s.diagonals!.d1, s.diagonals!.d2);
      seen.add(cls);
      switch (cls) {
        case 'square': expect(f, `${seed}`).toEqual({ bisect1: true, bisect2: true, equal: true, perpendicular: true }); break;
        case 'rectangle': expect(f, `${seed}`).toEqual({ bisect1: true, bisect2: true, equal: true, perpendicular: false }); break;
        case 'rhombus': expect(f, `${seed}`).toEqual({ bisect1: true, bisect2: true, equal: false, perpendicular: true }); break;
        case 'parallelogram': expect(f, `${seed}`).toEqual({ bisect1: true, bisect2: true, equal: false, perpendicular: false }); break;
        case 'kite':
          expect(f.perpendicular, `${seed}`).toBe(true);
          expect(f.bisect1 !== f.bisect2, `${seed}`).toBe(true);
          break;
      }
    }
    expect([...seen].sort()).toEqual(['kite', 'parallelogram', 'rectangle', 'rhombus', 'square']);
  });
});

// ───────────────────────── 360 × 640, up to the decagon ─────────────────────────

describe('fits 360 × 640', () => {
  const px = boardPixels(360, 640);
  const k = px.w / POLY_BOARD.w;

  it('the board is narrower than the 360px screen and keeps its aspect ratio', () => {
    expect(px.w).toBeLessThanOrEqual(360 - 2 * 6);
    expect(px.w / px.h).toBeCloseTo(POLY_BOARD.w / POLY_BOARD.h, 5);
    expect(px.h).toBeGreaterThanOrEqual(130);
  });

  it('every template, decagon included, sits inside the padded board, in every variant', () => {
    const decagon = POLY_TEMPLATES.find((t) => t.id === 'decagon')!;
    expect(decagon.vertices.length).toBe(10);
    for (const t of POLY_TEMPLATES) {
      for (let seed = 1; seed <= 6; seed += 1) {
        const vs = variantOf(t, createRng(seed));
        const f = frameFor(vs);
        for (const p of vs) {
          const [x, y] = f.map(p);
          expect(x, t.id).toBeGreaterThanOrEqual(POLY_BOARD.pad - 0.01);
          expect(x, t.id).toBeLessThanOrEqual(POLY_BOARD.w - POLY_BOARD.pad + 0.01);
          expect(y, t.id).toBeGreaterThanOrEqual(POLY_BOARD.pad - 0.01);
          expect(y, t.id).toBeLessThanOrEqual(POLY_BOARD.h - POLY_BOARD.pad + 0.01);
        }
      }
    }
  });

  it('crystals of tap exercises are far enough apart for a thumb, up to the decagon', () => {
    const close: string[] = [];
    for (const t of POLY_TEMPLATES) {
      const f = frameFor(t.vertices);
      const pts = t.vertices.map((p) => f.map(p));
      let min = Infinity;
      for (let i = 0; i < pts.length; i += 1) for (let j = i + 1; j < pts.length; j += 1) {
        min = Math.min(min, Math.hypot(pts[i]![0] - pts[j]![0], pts[i]![1] - pts[j]![1]) * k);
      }
      if (min < POLY_VIEW.minGap) close.push(`${t.id}: ${min.toFixed(1)}px`);
    }
    expect(close).toEqual([]);
  });

  it('the decagon\'s ten crystals are all tappable buttons that do not leave the board', () => {
    const decagon = POLY_TEMPLATES.find((t) => t.id === 'decagon')!;
    const f = frameFor(decagon.vertices);
    for (const p of decagon.vertices) {
      const [x, y] = f.map(p);
      const hx = (POLY_VIEW.hit / 2) / k;
      expect(x - hx).toBeGreaterThanOrEqual(-0.5);
      expect(x + hx).toBeLessThanOrEqual(POLY_BOARD.w + 0.5);
      expect(y - hx).toBeGreaterThanOrEqual(-0.5);
      expect(y + hx).toBeLessThanOrEqual(POLY_BOARD.h + 0.5);
    }
  });

  it('the tallest panel (3 reason tiles or 5 names) plus the board plus the question fit above the keypad budget', () => {
    // budget at 360 × 640: top bar + instruction + scene take POLY_VIEW.chrome px, the keypad POLY_VIEW.keypad px
    const panel = Math.max(3 * (POLY_VIEW.tile + POLY_VIEW.gap), 2 * (POLY_VIEW.tile + POLY_VIEW.gap));
    const withTiles = px.h + POLY_VIEW.question + panel + 2 * POLY_VIEW.gap + POLY_VIEW.note;
    expect(withTiles + POLY_VIEW.chrome).toBeLessThanOrEqual(640);
    // number parts: the keypad is open, the panel is one box
    const withKeypad = px.h + POLY_VIEW.question + POLY_VIEW.numberBox + 2 * POLY_VIEW.gap + POLY_VIEW.note;
    expect(withKeypad + POLY_VIEW.chrome + POLY_VIEW.keypad).toBeLessThanOrEqual(640);
  });

  it('every exercise of every level builds a board whose crystals are inside it (real DOM)', () => {
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 30; seed += 1) {
        const s = gen(level, seed);
        const r = rig();
        start(r, s);
        for (const el of r.stage.querySelectorAll<HTMLElement>('[data-testid^="poly-v-"]')) {
          const x = Number(el.dataset.x);
          const y = Number(el.dataset.y);
          expect(x, `poly.${level}/${seed}`).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(100);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThanOrEqual(100);
        }
        document.body.innerHTML = '';
      }
    }
  });

  it('a 10-gon exercise (a decagon spec) builds ten tappable crystals', () => {
    const decagon = POLY_TEMPLATES.find((t) => t.id === 'decagon')!;
    const spec: PolySpec = {
      game: 'poly', itemId: 'm-poly.5', step: 'plain', seed: 1, timerKey: 'polygon', ask: 'diagonals-from',
      vertices: decagon.vertices.map((p) => [...p] as GridPoint), marked: 0,
      parts: [
        { kind: 'vertex-set', key: 'targets', answer: [2, 3, 4, 5, 6, 7, 8] },
        { kind: 'number', key: 'count', answer: 7 },
      ],
    };
    const r = rig();
    const ui = start(r, spec);
    for (let i = 1; i < 10; i += 1) expect(must(r, `poly-v-${i}`).tagName).toBe('BUTTON');
    tapAll(r, ui, ui.solution());
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true, true] });
  });
});
