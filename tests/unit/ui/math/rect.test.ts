// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../../src/app/contracts';
import type { MathAnswer, MathCheck, MathLevelItemId, MathPart, MathStep, PartValue, RectSpec } from '../../../../src/core/types';
import { MATH_RECT } from '../../../../src/i18n/math/rect';
import { MATH_FEEDBACK } from '../../../../src/i18n/math/feedback';
import { MATH_OVERLAY } from '../../../../src/i18n/math/overlay';
import { levelDef } from '../../../../src/math/ladders';
import { createMathRegistry } from '../../../../src/math/index';
import { genRect } from '../../../../src/math/rect';
import type { KeypadKey, MathGameEnv, MathGameUi, MathTap } from '../../../../src/ui/screens/math/game-api';
import {
  createRectGame, givenLines, quantityOf, rectGroups, rectMeta, termName, unitName,
} from '../../../../src/ui/screens/math/rect';

// ───────────────────────── fixtures ─────────────────────────

const REG = createMathRegistry();
const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `rect.${n}`);
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];

function gen(level: string, seed: number, step: MathStep = 'plain'): RectSpec {
  return genRect({ itemId: `m-${level}` as MathLevelItemId, step, seed }, levelDef(level)!);
}

/** The first generated spec (over seeds 1..600) of `level` at `step` that satisfies `want`. */
function find(level: string, step: MathStep, want: (s: RectSpec) => boolean): RectSpec {
  for (let seed = 1; seed < 600; seed += 1) {
    const s = gen(level, seed, step);
    if (want(s)) return s;
  }
  throw new Error(`no ${level}/${step} spec found`);
}

const has = (s: RectSpec, pred: (p: MathPart) => boolean): boolean => s.parts.some(pred);
const isUnitTile = (p: MathPart): boolean => p.kind === 'tile' && p.key.endsWith('-unit');
const isExTile = (p: MathPart): boolean => p.kind === 'tile' && p.key.endsWith('-exercise');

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

interface RigOver {
  check?: (s: RectSpec, a: MathAnswer) => MathCheck;
}

function rig(over: RigOver = {}): Rig {
  const stage = document.createElement('div');
  stage.dir = 'ltr';
  document.body.appendChild(stage);
  const sfx = vi.fn();
  const entry = vi.fn();
  const finish = vi.fn();
  const keypad = vi.fn();
  const nudge = vi.fn();
  const checkPart = vi.fn((s: RectSpec, i: number, v: PartValue) => REG.checkPart(s, i, v));
  const check = vi.fn((s: RectSpec, a: MathAnswer) => (over.check ? over.check(s, a) : REG.check(s, a)));
  const ctx = {
    audio: { sfx },
    clock: { now: () => 1000, onTick: () => () => undefined, fake: true },
    math: { check, checkPart },
  } as unknown as AppCtx;
  const env: MathGameEnv = { ctx, stage, step: 'plain', keypad, entry, nudge, helpOpened: vi.fn(), finish };
  return { stage, env, sfx, entry, finish, keypad, nudge, checkPart, check };
}

const start = (r: Rig, s: RectSpec): MathGameUi => createRectGame(r.env, s);
const q = (r: Rig, testid: string): HTMLElement | null => r.stage.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
const must = (r: Rig, testid: string): HTMLElement => {
  const el = q(r, testid);
  if (!el) throw new Error(`no element ${testid}`);
  return el;
};
const all = (r: Rig, sel: string): HTMLElement[] => [...r.stage.querySelectorAll<HTMLElement>(sel)];

/** One real tap: a keypad key reaches the game like the host routes it; anything else is clicked like a finger. */
function tap(r: Rig, ui: MathGameUi, t: MathTap | null): void {
  if (!t) throw new Error('no tap');
  const k = /^mkey-(\d|back|ok)$/.exec(t.testid);
  if (k) ui.onKey(k[1] as KeypadKey);
  else must(r, t.testid).click();
}
const tapAll = (r: Rig, ui: MathGameUi, taps: MathTap[]): void => { for (const t of taps) tap(r, ui, t); };
const key = (k: string): MathTap => ({ testid: `mkey-${k}` });
const typeNum = (r: Rig, ui: MathGameUi, n: number | string): void => { for (const ch of String(n)) tap(r, ui, key(ch)); };

/** The taps for one part, by its kind. */
function partTaps(p: MathPart): MathTap[] {
  if (p.kind === 'number') return [...String(p.answer)].map(key).concat(key('ok'));
  if (p.kind === 'tile') return [{ testid: `rect-opt-${p.answer}` }];
  return [];
}

beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => { vi.useRealTimers(); });

const WRONG = (r: Rig): Record<string, unknown> => r.finish.mock.calls[0]![0] as Record<string, unknown>;

// ───────────────────────── pure parts ─────────────────────────

describe('pure helpers', () => {
  it('names every unit family and its square unit in Hebrew, and nothing else', () => {
    for (const f of ['cm', 'm', 'mm', 'km']) {
      expect(unitName(f, false)).not.toBe('');
      expect(unitName(f, true)).not.toBe('');
      expect(unitName(f, true)).not.toBe(unitName(f, false));
      expect(termName(f)).toBe(unitName(f, false));
      expect(termName(`${f}-sq`)).toBe(unitName(f, true));
    }
    expect(unitName('parsec', false)).toBe('');
    expect(termName('nope')).toBe('');
  });

  it('puts the part keys of a level into the quantity they belong to', () => {
    expect(quantityOf('area')).toBe('area');
    expect(quantityOf('area-exercise')).toBe('area');
    expect(quantityOf('area-unit')).toBe('area');
    expect(quantityOf('perimeter-unit')).toBe('perimeter');
    expect(quantityOf('side')).toBe('side');
    expect(quantityOf('side-3')).toBe('side');
  });

  it('groups consecutive parts of one little exercise (exercise tile, number, unit tile)', () => {
    const s = find('rect.4', 'plain', (x) => has(x, isExTile));
    const g = rectGroups(s.parts);
    expect(g.map((x) => x.id)).toEqual(['area', 'perimeter']);
    expect(g.map((x) => x.parts)).toEqual([[0, 1, 2], [3, 4, 5]]);
    expect(rectGroups(gen('rect.3', 1).parts).every((x) => x.parts.length === 1)).toBe(true);
  });

  it('writes the given quantities as one number per line, with the right unit', () => {
    for (const level of ['rect.6', 'rect.7', 'rect.8']) {
      for (let seed = 1; seed <= 60; seed += 1) {
        const s = gen(level, seed, STEPS[seed % 3]!);
        const lines = givenLines(s);
        expect(lines.length, `${level}/${seed}`).toBeGreaterThanOrEqual(1);
        for (const l of lines) {
          expect(l, l).not.toMatch(/\d+\s+\d+/);
          expect(l.match(/\d+/g)!.length, l).toBe(1);
          expect(l).not.toMatch(/[A-Za-z]/);
        }
      }
    }
    expect(givenLines(gen('rect.4', 1))).toEqual([]);
    expect(givenLines(gen('rect.1', 1))).toEqual([]);
    const sq = find('rect.6', 'plain', (x) => x.given.area !== undefined);
    expect(givenLines(sq)[0]).toContain(unitName(sq.unit, true));
    expect(givenLines(sq)[0]).toBe(MATH_RECT.given.squareArea(sq.given.area!, `${sq.unit}-sq`));
    const per = find('rect.6', 'plain', (x) => x.given.perimeter !== undefined);
    expect(givenLines(per)[0]).toContain(unitName(per.unit, false));
    const times = gen('rect.8', 3);
    expect(givenLines(times)).toEqual([
      MATH_RECT.given.width(times.given.side!, times.unit),
      MATH_RECT.given.times(times.given.factor!),
    ]);
  });
});

// ───────────────────────── the host texts ─────────────────────────

describe('rectMeta', () => {
  it('is a farm scene with a prompt per kind of question, all Hebrew and none empty', () => {
    expect(rectMeta.scene).toBe('farm');
    for (const level of LEVELS) {
      const p = rectMeta.prompt(gen(level, 1));
      expect(p.length, level).toBeGreaterThan(5);
      expect(p, level).not.toMatch(/[A-Za-z]/);
    }
    expect(rectMeta.prompt(gen('rect.4', 1))).toBe(MATH_RECT.prompt);
    expect(new Set(LEVELS.map((l) => rectMeta.prompt(gen(l, 1)))).size).toBeGreaterThanOrEqual(6);
  });

  it('gives the right answer as digits for the miss panel: the last number, or the right tile of rect.8, or every side of rect.3', () => {
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 40; seed += 1) {
        const s = gen(level, seed, STEPS[seed % 3]!);
        const e = rectMeta.expected(s);
        expect(e, `${level}/${seed}`).toMatch(/^[0-9 ,×+()−]+$/);
        if (level === 'rect.8') {
          const t = s.parts[0] as Extract<MathPart, { kind: 'tile' }>;
          expect(e).toBe((t.options[t.answer] as { math: string }).math);
        } else if (level === 'rect.3') {
          expect(e).toBe(s.parts.map((p) => String((p as Extract<MathPart, { kind: 'number' }>).answer)).join(', '));
        } else {
          const nums = s.parts.filter((p) => p.kind === 'number') as Extract<MathPart, { kind: 'number' }>[];
          expect(e).toBe(String(nums[nums.length - 1]!.answer));
        }
      }
    }
  });
});

// ───────────────────────── rendering ─────────────────────────

describe('render', () => {
  it('is an LTR board with the plot, the pen, the note strip, and no keypad for a tiles-only level', () => {
    const r = rig();
    start(r, gen('rect.8', 2));
    expect(must(r, 'mx-rect').getAttribute('dir')).toBe('ltr');
    expect(must(r, 'rect-plot')).not.toBeNull();
    expect(must(r, 'rect-pen')).not.toBeNull();
    expect(must(r, 'rect-floor')).not.toBeNull();
    expect(must(r, 'rect-fence')).not.toBeNull();
    expect(r.keypad).toHaveBeenCalledWith(false);
    expect(r.keypad).not.toHaveBeenCalledWith(true);
  });

  it('asks for the host keypad exactly when a part is a number', () => {
    for (const level of LEVELS) {
      const r = rig();
      const s = gen(level, 4);
      start(r, s);
      const wantPad = s.parts.some((p) => p.kind === 'number');
      expect(r.keypad, level).toHaveBeenCalledWith(wantPad);
      expect(r.keypad, level).toHaveBeenCalledTimes(1);
      document.body.innerHTML = '';
    }
  });

  it('never has a focusable input; every button is out of the tab order and is a real button', () => {
    for (const level of LEVELS) {
      for (const step of STEPS) {
        const r = rig();
        const ui = start(r, gen(level, 5, step));
        expect(r.stage.querySelector('input, textarea, select, [contenteditable]'), level).toBeNull();
        for (const b of all(r, '[data-testid^="rect-box-"], [data-testid^="rect-opt-"], [data-testid="rect-build"]')) {
          expect(b.tagName, b.dataset.testid).toBe('BUTTON');
          expect(b.getAttribute('tabindex'), b.dataset.testid).toBe('-1');
        }
        ui.dispose();
        document.body.innerHTML = '';
      }
    }
  });

  it('has a data-testid on every interactive element', () => {
    for (const level of LEVELS) {
      const r = rig();
      const ui = start(r, gen(level, 6));
      for (let guard = 0; guard < 12; guard += 1) {
        for (const b of all(r, 'button')) expect(b.getAttribute('data-testid'), level).toBeTruthy();
        const t = ui.solution()[0];
        if (!t) break;
        // advance one part
        const s = ui.solution();
        const cut = s.findIndex((x) => x.testid === 'mkey-ok');
        tapAll(r, ui, cut >= 0 ? s.slice(0, cut + 1) : s.slice(0, 1));
      }
      document.body.innerHTML = '';
    }
  });

  it('has Hebrew only: no Latin letter in any visible text or accessibility label, in any level, step or state', () => {
    const latin = /[A-Za-z]/;
    for (const level of LEVELS) {
      for (const step of STEPS) {
        for (let seed = 1; seed <= 6; seed += 1) {
          const r = rig();
          const s = gen(level, seed, step);
          const ui = start(r, s);
          const sweep = (label: string): void => {
            const texts: string[] = [r.stage.textContent ?? ''];
            for (const el of r.stage.querySelectorAll('*')) {
              for (const a of ['aria-label', 'title', 'alt', 'placeholder']) {
                const v = el.getAttribute(a);
                if (v) texts.push(v);
              }
            }
            expect(texts.filter((t) => latin.test(t)), `${level}/${step}/${seed} ${label}`).toEqual([]);
          };
          sweep('start');
          // half way, then the end
          const taps = ui.solution();
          tapAll(r, ui, taps.slice(0, Math.ceil(taps.length / 2)));
          sweep('half');
          ui.autoAnswer(true);
          sweep('done');
          document.body.innerHTML = '';
        }
      }
    }
  }, 60000);

  it('shows the printed side labels with their unit and the shape name on the pen that is not to scale', () => {
    const s = find('rect.4', 'plain', (x) => x.shape === 'rect');
    const r = rig();
    start(r, s);
    const labels = all(r, '.rc-label');
    expect(labels.length).toBe(s.labels.length);
    for (const l of labels) expect(l.textContent).toContain(unitName(s.unit, false));
    const printed = labels.map((l) => l.querySelector('.rc-num')!.textContent).sort();
    expect(printed).toEqual(s.labels.map((i) => String(i % 2 === 0 ? s.w : s.h)).sort());
    expect(must(r, 'rect-pen').textContent).toContain(MATH_RECT.shape.rect);
    expect(must(r, 'rect-pen').classList.contains('is-free')).toBe(true);
  });

  it('draws a square pen for a square (one printed side, the shape name ריבוע)', () => {
    const s = find('rect.4', 'plain', (x) => x.shape === 'square');
    const r = rig();
    start(r, s);
    expect(all(r, '.rc-label').length).toBe(1);
    expect(must(r, 'rect-pen').classList.contains('is-square')).toBe(true);
    expect(must(r, 'rect-pen').textContent).toContain(MATH_RECT.shape.square);
  });

  it('draws the grid levels with one tile per unit square and one fence segment per unit of length', () => {
    for (const level of ['rect.1', 'rect.2']) {
      for (let seed = 1; seed <= 30; seed += 1) {
        const r = rig();
        const s = gen(level, seed, STEPS[seed % 3]!);
        start(r, s);
        expect(all(r, '.rc-tile').length, `${level}/${seed}`).toBe(s.w * s.h);
        expect(all(r, '.rc-seg').length, `${level}/${seed}`).toBe(2 * (s.w + s.h));
        for (let side = 0; side < 4; side += 1) {
          expect(all(r, `.rc-seg[data-side="${side}"]`).length).toBe(side % 2 === 0 ? s.w : s.h);
        }
        document.body.innerHTML = '';
      }
    }
  });

  it('shows the given quantities of the reverse and times levels, and hides the line elsewhere', () => {
    const r = rig();
    const s = gen('rect.7', 3);
    start(r, s);
    expect(must(r, 'rect-given').hidden).toBe(false);
    expect(must(r, 'rect-given').getAttribute('dir')).toBe('rtl');
    expect(all(r, '.rc-line').map((e) => e.textContent)).toEqual(givenLines(s));
    document.body.innerHTML = '';
    const r2 = rig();
    start(r2, gen('rect.4', 3));
    expect(must(r2, 'rect-given').hidden).toBe(true);
  });

  it('puts the exercise tile first, then the number, then the unit tile, one small step at a time (rect.4)', () => {
    const s = find('rect.4', 'plain', (x) => has(x, isExTile));
    const r = rig();
    const ui = start(r, s);
    // step 1: three exercise tiles, no number box yet
    expect(all(r, '[data-testid^="rect-opt-"]').length).toBe(3);
    expect(q(r, 'rect-box-1')).toBeNull();
    tap(r, ui, { testid: `rect-opt-${(s.parts[0] as { answer: number }).answer}` });
    // step 2: the exercise is a chip, the number box waits for digits
    expect(q(r, 'rect-chip-0')).not.toBeNull();
    expect(all(r, '[data-testid^="rect-opt-"]').length).toBe(0);
    expect(must(r, 'rect-box-1').dataset.state).toBe('active');
    typeNum(r, ui, (s.parts[1] as { answer: number }).answer);
    tap(r, ui, key('ok'));
    // step 3: two unit tiles
    expect(all(r, '[data-testid^="rect-opt-"]').length).toBe(2);
    expect(must(r, 'rect-box-1').dataset.state).toBe('ok');
    expect(r.finish).not.toHaveBeenCalled();
  });
});

// ───────────────────────── number parts (the digit keypad) ─────────────────────────

describe('number box', () => {
  const area = find('rect.1', 'plain', (s) => s.w * s.h >= 12);

  it('takes digits from the keypad, ⌫ removes the last, and shows them in an LTR box at 40 px in the stylesheet', () => {
    const r = rig();
    const ui = start(r, area);
    ui.onKey('1');
    ui.onKey('2');
    expect(must(r, 'rect-box-0').textContent).toBe('12');
    ui.onKey('back');
    expect(must(r, 'rect-box-0').textContent).toBe('1');
    ui.onKey('back');
    ui.onKey('back');
    expect(must(r, 'rect-box-0').textContent).toBe('');
    expect(must(r, 'rect-box-0').querySelector('.rc-digits')!.getAttribute('dir')).toBe('ltr');
  });

  it('ignores ✔ on an empty box: nothing is checked and no try is used', () => {
    const r = rig();
    const ui = start(r, area);
    ui.onKey('ok');
    expect(r.checkPart).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
    expect(r.entry).not.toHaveBeenCalled();
  });

  it('holds at most one more digit than the answer has, and a leading 0 is replaced by the next digit', () => {
    const r = rig();
    const ui = start(r, area);
    const len = String((area.parts[0] as { answer: number }).answer).length;
    for (let i = 0; i < 9; i += 1) ui.onKey('7');
    expect(must(r, 'rect-box-0').textContent!.length).toBe(len + 1);
    for (let i = 0; i < 9; i += 1) ui.onKey('back');
    ui.onKey('0');
    ui.onKey('5');
    expect(must(r, 'rect-box-0').textContent).toBe('5');
  });

  it('judges with ctx.math.checkPart on ✔: a right number locks green and ends a one-part level correct', () => {
    const r = rig();
    const ui = start(r, area);
    const a = (area.parts[0] as { answer: number }).answer;
    typeNum(r, ui, a);
    expect(r.checkPart).not.toHaveBeenCalled(); // typing alone never judges
    ui.onKey('ok');
    expect(r.checkPart).toHaveBeenCalledWith(area, 0, a);
    expect(r.check).toHaveBeenCalledTimes(1);
    expect(r.check).toHaveBeenCalledWith(area, { game: 'rect', parts: [a] });
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true] });
    expect(must(r, 'rect-box-0').dataset.state).toBe('ok');
    expect((must(r, 'rect-box-0') as HTMLButtonElement).disabled).toBe(true);
  });

  it('a wrong number is a miss at once (one try): the truth shows in the box, the misconception goes to the host', () => {
    const s = find('rect.2', 'plain', (x) => x.w !== x.h);
    const r = rig();
    const ui = start(r, s);
    // the area of the pen instead of the fence: the area-perimeter swap
    typeNum(r, ui, s.w * s.h);
    ui.onKey('ok');
    expect(r.entry).toHaveBeenCalledWith(false);
    expect(r.finish).toHaveBeenCalledTimes(1);
    const f = WRONG(r);
    expect(f.correct).toBe(false);
    expect(f.expected).toBe(String(2 * (s.w + s.h)));
    expect(f.misconception).toBe('area-perimeter-swap');
    expect(f.partResults).toEqual([false]);
    expect(MATH_FEEDBACK[f.misconception as 'area-perimeter-swap']).toBeTruthy();
    expect(must(r, 'rect-box-0').dataset.state).toBe('miss');
    expect(must(r, 'rect-box-0').textContent).toBe(String(2 * (s.w + s.h)));
    expect(must(r, 'rect-box-0').dataset.wrong).toBe(String(s.w * s.h));
    expect(must(r, 'mx-rect').dataset.result).toBe('wrong');
  });

  it('forwards no misconception for a wrong number that matches none (the host shows no line)', () => {
    const r = rig();
    const ui = start(r, area);
    typeNum(r, ui, 99);
    ui.onKey('ok');
    expect(WRONG(r).misconception).toBe('other');
  });

  it('ignores every key after the answer', () => {
    const r = rig();
    const ui = start(r, area);
    tapAll(r, ui, ui.solution());
    const calls = r.checkPart.mock.calls.length;
    ui.onKey('3');
    ui.onKey('ok');
    ui.onKey('back');
    expect(r.checkPart.mock.calls.length).toBe(calls);
    expect(r.finish).toHaveBeenCalledTimes(1);
  });
});

// ───────────────────────── tile parts ─────────────────────────

describe('exercise tile (rect.4 and rect.5)', () => {
  it('shows three exercise tiles, in an LTR box each, with exactly the tiles of the spec', () => {
    const s = find('rect.4', 'guided', (x) => x.shape === 'rect');
    const r = rig();
    start(r, s);
    const p = s.parts[0] as Extract<MathPart, { kind: 'tile' }>;
    const tiles = all(r, '[data-testid^="rect-opt-"]');
    expect(tiles.map((t) => t.textContent)).toEqual(p.options.map((o) => (o as { math: string }).math));
    for (const t of tiles) expect(t.querySelector('.rc-opt-text')!.getAttribute('dir')).toBe('ltr');
  });

  it('a right exercise tile becomes a chip and the number box opens; a wrong one is a miss with its misconception', () => {
    const s = find('rect.4', 'guided', (x) => x.shape === 'rect');
    const p = s.parts[0] as Extract<MathPart, { kind: 'tile' }>;
    const r = rig();
    const ui = start(r, s);
    const wrong = p.options.findIndex((_, k) => REG.checkPart(s, 0, k).verdict === 'wrong');
    tap(r, ui, { testid: `rect-opt-${wrong}` });
    expect(r.finish).toHaveBeenCalledTimes(1);
    const f = WRONG(r);
    expect(f.correct).toBe(false);
    expect(f.misconception).toBe((REG.checkPart(s, 0, wrong) as { misconception: string }).misconception);
    expect(f.expected).toBe((p.options[p.answer] as { math: string }).math);
    expect(f.partResults).toEqual(s.parts.map(() => false));
    expect(r.entry).toHaveBeenCalledWith(false);
  });

  it('names the area-perimeter swap when the perimeter exercise is picked for the area', () => {
    const s = find('rect.4', 'guided', (x) => x.shape === 'rect');
    const p = s.parts[0] as Extract<MathPart, { kind: 'tile' }>;
    const r = rig();
    const ui = start(r, s);
    const swap = p.options.findIndex((_, k) => (REG.checkPart(s, 0, k) as { misconception?: string }).misconception === 'area-perimeter-swap');
    expect(swap).toBeGreaterThanOrEqual(0);
    tap(r, ui, { testid: `rect-opt-${swap}` });
    expect(WRONG(r).misconception).toBe('area-perimeter-swap');
  });

  it('accepts an equivalent right form of the perimeter exercise (every tile ctx.math calls correct)', () => {
    let tested = 0;
    for (let seed = 1; seed < 200 && tested < 6; seed += 1) {
      const s = gen('rect.4', seed, 'guided');
      const pi = s.parts.findIndex((p) => p.kind === 'tile' && p.key === 'perimeter-exercise');
      const p = s.parts[pi] as Extract<MathPart, { kind: 'tile' }>;
      const alt = p.options.findIndex((_, k) => k !== p.answer && REG.checkPart(s, pi, k).verdict === 'correct');
      if (alt < 0) continue;
      tested += 1;
      const r = rig();
      const ui = start(r, s);
      // reach the perimeter exercise: the first group right
      for (let i = 0; i < pi; i += 1) tapAll(r, ui, partTaps(s.parts[i]!));
      tap(r, ui, { testid: `rect-opt-${alt}` });
      expect(r.finish).not.toHaveBeenCalled();
      expect(q(r, `rect-chip-${pi}`)!.textContent).toBe((p.options[alt] as { math: string }).math);
      document.body.innerHTML = '';
    }
  });
});

describe('unit tile and the want-unit nudge (no try used)', () => {
  const s = find('rect.4', 'plain', (x) => has(x, isUnitTile) && has(x, isExTile));
  const unitIdx = s.parts.findIndex(isUnitTile);

  /** Answer everything before the first unit tile with real taps. */
  function toUnit(r: Rig, ui: MathGameUi): void {
    for (let i = 0; i < unitIdx; i += 1) tapAll(r, ui, partTaps(s.parts[i]!));
  }

  it('shows the two unit tiles in a Hebrew box: a length unit and its square unit', () => {
    const r = rig();
    const ui = start(r, s);
    toUnit(r, ui);
    const opts = all(r, '[data-testid^="rect-opt-"]');
    expect(opts.map((o) => o.textContent).sort()).toEqual([unitName(s.unit, false), unitName(s.unit, true)].sort());
    for (const o of opts) expect(o.querySelector('.rc-opt-text')!.getAttribute('dir')).toBe('rtl');
  });

  it('a wrong unit is a nudge: env.nudge("want-unit"), no entry, no finish, and the wrong tile is dimmed and locked', () => {
    const r = rig();
    const ui = start(r, s);
    toUnit(r, ui);
    const p = s.parts[unitIdx] as Extract<MathPart, { kind: 'tile' }>;
    const wrong = 1 - p.answer;
    tap(r, ui, { testid: `rect-opt-${wrong}` });
    expect(r.nudge).toHaveBeenCalledTimes(1);
    expect(r.nudge).toHaveBeenCalledWith('want-unit');
    expect(MATH_OVERLAY.nudge['want-unit']).toBeTruthy();
    expect(r.entry).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
    const tile = must(r, `rect-opt-${wrong}`) as HTMLButtonElement;
    expect(tile.dataset.state).toBe('tried');
    expect(tile.disabled).toBe(true);
    // the number stays locked in; the part is still open
    expect(must(r, `rect-box-${unitIdx - 1}`).dataset.state).toBe('ok');
    expect(must(r, 'mx-rect').dataset.active).toBe(String(unitIdx));
    // tapping the dimmed tile again does nothing
    tile.click();
    expect(r.nudge).toHaveBeenCalledTimes(1);
  });

  it('after the nudge the right unit carries on to the next part, and the whole level still ends right', () => {
    const r = rig();
    const ui = start(r, s);
    toUnit(r, ui);
    const p = s.parts[unitIdx] as Extract<MathPart, { kind: 'tile' }>;
    tap(r, ui, { testid: `rect-opt-${1 - p.answer}` });
    tapAll(r, ui, ui.solution());
    expect(r.nudge).toHaveBeenCalledTimes(1);
    expect(r.entry.mock.calls.filter((c) => c[0] === false).length).toBe(0);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: s.parts.map(() => true) });
  });

  it('a nudge on the unit leaves no try used even for both quantities (two nudges, still correct)', () => {
    const two = find('rect.5', 'plain', (x) => x.parts.filter(isUnitTile).length === 2);
    const r = rig();
    const ui = start(r, two);
    for (let i = 0; i < two.parts.length; i += 1) {
      const p = two.parts[i]!;
      if (isUnitTile(p)) tap(r, ui, { testid: `rect-opt-${1 - (p as { answer: number }).answer}` });
      tapAll(r, ui, partTaps(p));
    }
    expect(r.nudge).toHaveBeenCalledTimes(2);
    expect(r.nudge.mock.calls.every((c) => c[0] === 'want-unit')).toBe(true);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(WRONG(r).correct).toBe(true);
    expect(r.entry).not.toHaveBeenCalledWith(false);
  });

  it('every want-unit nudge comes from ctx.math.checkPart (the game never decides it)', () => {
    const r = rig();
    const ui = start(r, s);
    toUnit(r, ui);
    const p = s.parts[unitIdx] as Extract<MathPart, { kind: 'tile' }>;
    r.checkPart.mockClear();
    tap(r, ui, { testid: `rect-opt-${1 - p.answer}` });
    expect(r.checkPart).toHaveBeenCalledTimes(1);
    expect(r.checkPart).toHaveBeenCalledWith(s, unitIdx, 1 - p.answer);
  });

  it('the area box prints its unit only through the tile: an exercise level with a unit tile prints no unit after the box', () => {
    const r = rig();
    const ui = start(r, s);
    toUnit(r, ui);
    // before the unit is picked the box has a "?" placeholder or the choices, never a printed unit text
    expect(all(r, '.rc-eq > .rc-unit:not(.is-pending)').length).toBe(0);
    const p = s.parts[unitIdx] as Extract<MathPart, { kind: 'tile' }>;
    tap(r, ui, { testid: `rect-opt-${p.answer}` });
    // the quantity is finished: it moves into a tag that carries the picked unit
    expect(must(r, 'rect-tag-area').textContent).toContain(unitName(s.unit, true));
  });
});

describe('number tiles (rect.8, "פי")', () => {
  it('shows four number tiles at 40 px or more in a 2 × 2 grid; the right one finishes correct', () => {
    const s = gen('rect.8', 5);
    const r = rig();
    const ui = start(r, s);
    const p = s.parts[0] as Extract<MathPart, { kind: 'tile' }>;
    const tiles = all(r, '[data-testid^="rect-opt-"]');
    expect(tiles.map((t) => t.textContent)).toEqual(p.options.map((o) => (o as { math: string }).math));
    expect(must(r, 'mx-rect').querySelector('.rc-choices')!.classList.contains('is-numbers')).toBe(true);
    tap(r, ui, { testid: `rect-opt-${p.answer}` });
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true] });
    expect(r.check).toHaveBeenCalledWith(s, { game: 'rect', parts: [p.answer] });
  });

  it('each wrong tile is a miss with the misconception ctx.math names (length only, times vs more, swap)', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 40; seed += 1) {
      const s = gen('rect.8', seed);
      const p = s.parts[0] as Extract<MathPart, { kind: 'tile' }>;
      for (let k = 0; k < 4; k += 1) {
        if (k === p.answer) continue;
        const r = rig();
        const ui = start(r, s);
        tap(r, ui, { testid: `rect-opt-${k}` });
        const f = WRONG(r);
        expect(f.correct).toBe(false);
        expect(f.misconception).toBe((REG.checkPart(s, 0, k) as { misconception: string }).misconception);
        expect(f.expected).toBe((p.options[p.answer] as { math: string }).math);
        expect(must(r, `rect-opt-${k}`).dataset.state).toBe('wrong');
        expect(must(r, `rect-opt-${p.answer}`).dataset.state).toBe('ok');
        seen.add(String(f.misconception));
        document.body.innerHTML = '';
      }
    }
    expect([...seen].sort()).toEqual(['area-perimeter-swap', 'length-only', 'times-vs-more']);
  });

  it('a tile key press from the keypad does nothing but hint (no try, no check)', () => {
    const r = rig();
    const ui = start(r, gen('rect.8', 2));
    ui.onKey('3');
    ui.onKey('ok');
    expect(r.checkPart).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
  });
});

// ───────────────────────── building the pen ─────────────────────────

describe('the pen fills as the child answers', () => {
  it('a right area lays the whole floor; a right perimeter builds the whole fence (rect.4)', () => {
    const s = find('rect.4', 'solo', (x) => x.shape === 'rect');
    const r = rig();
    const ui = start(r, s);
    const pen = must(r, 'rect-pen');
    expect(must(r, 'rect-floor').classList.contains('is-laid')).toBe(false);
    expect(pen.dataset.fence).toBe('0');
    // solo: [area, area-unit, perimeter, perimeter-unit]
    tapAll(r, ui, partTaps(s.parts[0]!));
    expect(must(r, 'rect-floor').classList.contains('is-laid')).toBe(true);
    expect(pen.dataset.fence).toBe('0');
    expect(r.sfx).toHaveBeenCalledWith('tile-slap');
    tapAll(r, ui, partTaps(s.parts[1]!));
    tapAll(r, ui, partTaps(s.parts[2]!));
    expect(pen.dataset.fence).toBe('4');
    expect(r.sfx).toHaveBeenCalledWith('fence-tock');
    expect(all(r, '.rc-rail.is-built').length).toBe(4);
  });

  it('writes each finished quantity as a tag with its unit (area first, then the perimeter)', () => {
    const s = find('rect.4', 'solo', (x) => x.shape === 'rect');
    const r = rig();
    const ui = start(r, s);
    expect(all(r, '.rc-tag').length).toBe(0);
    tapAll(r, ui, partTaps(s.parts[0]!));
    tapAll(r, ui, partTaps(s.parts[1]!));
    const tag = must(r, 'rect-tag-area');
    expect(tag.textContent).toContain(MATH_RECT.names.area);
    expect(tag.textContent).toContain(String(s.w * s.h));
    expect(tag.textContent).toContain(unitName(s.unit, true));
    expect(tag.querySelector('.rc-num')!.getAttribute('dir')).toBe('ltr');
    tapAll(r, ui, partTaps(s.parts[2]!));
    tapAll(r, ui, partTaps(s.parts[3]!));
    expect(must(r, 'rect-note').textContent).toContain(MATH_RECT.note.right);
  });

  it('rect.3: each right side builds that side of the fence; the boxes stand on the sides of the pen, not in a sheet', () => {
    const s = find('rect.3', 'plain', (x) => x.shape === 'rect');
    const r = rig();
    const ui = start(r, s);
    expect(must(r, 'mx-rect').dataset.mode).toBe('sides');
    const boxes = all(r, '[data-testid^="rect-box-"]');
    expect(boxes.length).toBe(s.parts.length);
    for (const b of boxes) expect(b.closest('.rc-lab')).not.toBeNull();
    const first = s.parts[0] as Extract<MathPart, { kind: 'number' }>;
    const side = Number(first.key.slice('side-'.length));
    expect(all(r, `.rc-rail[data-side="${side}"].is-built`).length).toBe(0);
    tapAll(r, ui, partTaps(first));
    expect(all(r, `.rc-rail[data-side="${side}"].is-built`).length).toBe(1);
    expect(must(r, 'rect-pen').dataset.fence).toBe('1');
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('rect.3: a box can be picked by a tap in any order, the typed digits of the box left behind are dropped', () => {
    const s = find('rect.3', 'guided', (x) => x.shape === 'square');
    expect(s.parts.length).toBe(3);
    const r = rig();
    const ui = start(r, s);
    ui.onKey('9');
    must(r, 'rect-box-2').click();
    expect(must(r, 'rect-box-2').dataset.state).toBe('active');
    expect(must(r, 'rect-box-0').dataset.state).toBe('todo');
    expect(must(r, 'rect-box-0').textContent).toBe('');
    tapAll(r, ui, partTaps(s.parts[2]!));
    expect(must(r, 'rect-box-2').dataset.state).toBe('ok');
    // the lowest open box comes next
    expect(must(r, 'mx-rect').dataset.active).toBe('0');
    tapAll(r, ui, partTaps(s.parts[0]!));
    tapAll(r, ui, partTaps(s.parts[1]!));
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true, true, true] });
  });

  it('rect.3: solution() finishes from any picked box', () => {
    const s = find('rect.3', 'guided', (x) => x.shape === 'square');
    const r = rig();
    const ui = start(r, s);
    must(r, 'rect-box-1').click();
    ui.onKey('4');
    tapAll(r, ui, ui.solution());
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(WRONG(r).correct).toBe(true);
  });

  it('rect.3: a wrong side is a miss: every other box shows its truth and the fence completes', () => {
    const s = find('rect.3', 'plain', (x) => x.shape === 'rect');
    const r = rig();
    const ui = start(r, s);
    const a = (s.parts[0] as Extract<MathPart, { kind: 'number' }>).answer;
    typeNum(r, ui, a + 1);
    tap(r, ui, key('ok'));
    expect(WRONG(r).correct).toBe(false);
    expect(WRONG(r).partResults).toEqual([false, false]);
    expect(must(r, 'rect-box-0').dataset.state).toBe('miss');
    expect(must(r, 'rect-box-1').dataset.state).toBe('truth');
    expect(must(r, 'rect-box-1').textContent).toBe(String((s.parts[1] as { answer: number }).answer));
    expect(must(r, 'rect-pen').dataset.fence).toBe('4');
  });
});

describe('building by hand on the grid levels', () => {
  it('rect.1: each tap on the pen lays the next floor row with a slap, and the counter skip-counts (guided adds the total)', () => {
    const s = find('rect.1', 'guided', (x) => x.h >= 2);
    const r = rig();
    start(r, s);
    expect(must(r, 'rect-note').textContent).toBe(MATH_RECT.hintFloor);
    const build = must(r, 'rect-build');
    expect(build.tagName).toBe('BUTTON');
    build.click();
    expect(must(r, 'rect-pen').dataset.floor).toBe('1');
    expect(all(r, '.rc-tile.is-laid').length).toBe(s.w);
    expect(r.sfx).toHaveBeenCalledWith('tile-slap');
    expect(must(r, 'rect-note').querySelector('.rc-count')!.textContent).toBe(`${s.w}=${s.w}`);
    build.click();
    expect(all(r, '.rc-tile.is-laid').length).toBe(2 * s.w);
    const text = must(r, 'rect-note').querySelector('.rc-count')!.textContent;
    expect(text).toBe(`${s.w}+${s.w}=${2 * s.w}`);
    expect(r.finish).not.toHaveBeenCalled();
    expect(r.checkPart).not.toHaveBeenCalled();
  });

  it('rect.1: plain shows the pieces only (no total), solo shows no number at all', () => {
    const plain = find('rect.1', 'plain', (x) => x.h >= 2);
    const r = rig();
    start(r, plain);
    must(r, 'rect-build').click();
    must(r, 'rect-build').click();
    expect(must(r, 'rect-note').querySelector('.rc-count')!.textContent).toBe(`${plain.w}+${plain.w}`);
    document.body.innerHTML = '';
    const solo = find('rect.1', 'solo', (x) => x.h >= 2);
    const r2 = rig();
    start(r2, solo);
    must(r2, 'rect-build').click();
    expect(all(r2, '.rc-count').length).toBe(0);
    expect(all(r2, '.rc-tile.is-laid').length).toBe(solo.w);
  });

  it('rect.1: the taps stop when the floor is full, and the building never judges anything', () => {
    const s = find('rect.1', 'plain', (x) => x.h >= 2);
    const r = rig();
    start(r, s);
    for (let i = 0; i < s.h + 3; i += 1) must(r, 'rect-build').click();
    expect(all(r, '.rc-tile.is-laid').length).toBe(s.w * s.h);
    expect(must(r, 'rect-pen').dataset.floor).toBe(String(s.h));
    expect(r.sfx.mock.calls.filter((c) => c[0] === 'tile-slap').length).toBe(s.h);
    expect(r.check).not.toHaveBeenCalled();
  });

  it('rect.2: each tap builds the next side post by post, a tock for every post (first at once, the rest on a beat)', () => {
    vi.useFakeTimers();
    const s = find('rect.2', 'plain', (x) => x.w >= 4);
    const r = rig();
    start(r, s);
    expect(must(r, 'rect-note').textContent).toBe(MATH_RECT.hintFence);
    must(r, 'rect-build').click();
    // the top side: s.w segments, the first tock at once
    expect(all(r, '.rc-seg.is-built').length).toBe(s.w);
    expect(r.sfx.mock.calls.filter((c) => c[0] === 'fence-tock').length).toBe(1);
    vi.advanceTimersByTime(1000);
    expect(r.sfx.mock.calls.filter((c) => c[0] === 'fence-tock').length).toBe(s.w);
    must(r, 'rect-build').click();
    expect(all(r, '.rc-seg.is-built').length).toBe(s.w + s.h);
    expect(must(r, 'rect-pen').dataset.fence).toBe('2');
  });

  it('rect.2: the counter shows the side lengths in the order built (6 + 4 + 6 + 4)', () => {
    const s = find('rect.2', 'plain', (x) => x.w !== x.h);
    const r = rig();
    start(r, s);
    for (let i = 0; i < 4; i += 1) must(r, 'rect-build').click();
    expect(must(r, 'rect-note').querySelector('.rc-count')!.textContent).toBe(`${s.w}+${s.h}+${s.w}+${s.h}`);
    expect(must(r, 'rect-pen').dataset.fence).toBe('4');
    must(r, 'rect-build').click(); // a fifth tap builds nothing
    expect(must(r, 'rect-note').querySelector('.rc-count')!.textContent).toBe(`${s.w}+${s.h}+${s.w}+${s.h}`);
  });

  it('has no build button on the levels that are not drawn on a grid', () => {
    for (const level of ['rect.3', 'rect.4', 'rect.5', 'rect.6', 'rect.7', 'rect.8']) {
      const r = rig();
      start(r, gen(level, 2));
      expect(q(r, 'rect-build'), level).toBeNull();
      document.body.innerHTML = '';
    }
  });

  it('the build button is a no-op after the answer', () => {
    const s = find('rect.1', 'plain', (x) => x.h >= 2);
    const r = rig();
    const ui = start(r, s);
    tapAll(r, ui, ui.solution());
    const laid = all(r, '.rc-tile.is-laid').length;
    must(r, 'rect-build').click();
    expect(all(r, '.rc-tile.is-laid').length).toBe(laid);
  });

  it('building by hand does not change what the child must type', () => {
    const s = find('rect.1', 'guided', (x) => x.h >= 2);
    const r = rig();
    const ui = start(r, s);
    const before = ui.solution();
    must(r, 'rect-build').click();
    must(r, 'rect-build').click();
    expect(ui.solution()).toEqual(before);
  });
});

// ───────────────────────── the animal ─────────────────────────

describe('the animal hops into the finished pen', () => {
  it('appears only after a right answer, is a sheep or a chicken by the seed, and the pen is complete', () => {
    const kinds = new Set<string>();
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 4; seed += 1) {
        const s = gen(level, seed, STEPS[seed % 3]!);
        const r = rig();
        const ui = start(r, s);
        expect(q(r, 'rect-animal'), `${level}/${seed}`).toBeNull();
        tapAll(r, ui, ui.solution());
        const a = must(r, 'rect-animal');
        expect(a.dataset.kind).toBe(s.seed % 2 === 0 ? 'sheep' : 'chicken');
        expect(a.getAttribute('role')).toBe('img');
        expect(a.getAttribute('aria-label')).toBe(MATH_RECT.animalAria[a.dataset.kind as 'sheep' | 'chicken']);
        expect(a.classList.contains('is-hopping')).toBe(true);
        expect(a.closest('[data-testid="rect-pen"]')).not.toBeNull();
        expect(must(r, 'rect-pen').dataset.fence).toBe('4');
        expect(must(r, 'rect-floor').classList.contains('is-laid')).toBe(true);
        expect(must(r, 'mx-rect').dataset.result).toBe('correct');
        expect(r.sfx).toHaveBeenCalledWith('high-five');
        expect(r.entry).toHaveBeenCalledWith(true);
        expect(must(r, 'rect-note').textContent).toBe(MATH_RECT.note.right);
        kinds.add(a.dataset.kind!);
        document.body.innerHTML = '';
      }
    }
    expect([...kinds].sort()).toEqual(['chicken', 'sheep']);
  });

  it('does not appear after a miss, but the pen still completes to show the truth', () => {
    const s = gen('rect.4', 3, 'solo');
    const r = rig();
    const ui = start(r, s);
    ui.autoAnswer(false);
    expect(q(r, 'rect-animal')).toBeNull();
    expect(must(r, 'rect-pen').dataset.fence).toBe('4');
    expect(must(r, 'rect-floor').classList.contains('is-laid')).toBe(true);
    expect(must(r, 'rect-note').textContent).toBe(MATH_RECT.note.wrong);
  });

  it('the grid pen gets its animal too (floor and fence are full)', () => {
    const s = gen('rect.1', 4, 'solo');
    const r = rig();
    const ui = start(r, s);
    tapAll(r, ui, ui.solution());
    expect(q(r, 'rect-animal')).not.toBeNull();
    expect(all(r, '.rc-tile.is-laid').length).toBe(s.w * s.h);
  });
});

// ───────────────────────── a miss in the middle ─────────────────────────

describe('a miss half way', () => {
  it('rect.4: a wrong perimeter after a right area ends the exercise; partResults are true for the parts answered right', () => {
    const s = find('rect.4', 'plain', (x) => x.shape === 'rect' && has(x, isExTile));
    const r = rig();
    const ui = start(r, s);
    // area exercise, area, area unit: right
    for (let i = 0; i < 3; i += 1) tapAll(r, ui, partTaps(s.parts[i]!));
    // the perimeter exercise: right; then a wrong perimeter number
    tapAll(r, ui, partTaps(s.parts[3]!));
    const per = (s.parts[4] as { answer: number }).answer;
    typeNum(r, ui, s.w * s.h === per ? per + 1 : s.w * s.h);
    tap(r, ui, key('ok'));
    const f = WRONG(r);
    expect(f.correct).toBe(false);
    expect(f.partResults).toEqual([true, true, true, true, false, false]);
    expect(f.expected).toBe(String(per));
    expect(f.misconception).toBe('area-perimeter-swap');
    expect(must(r, 'rect-box-4').dataset.state).toBe('miss');
    expect(r.check).not.toHaveBeenCalled(); // the miss ended it before the whole answer was judged
  });

  it('shows the group of the missed part with its truth, locked', () => {
    const s = find('rect.4', 'plain', (x) => x.shape === 'rect' && has(x, isExTile));
    const r = rig();
    const ui = start(r, s);
    for (let i = 0; i < 3; i += 1) tapAll(r, ui, partTaps(s.parts[i]!));
    const p = s.parts[3] as Extract<MathPart, { kind: 'tile' }>;
    const wrong = p.options.findIndex((_, k) => REG.checkPart(s, 3, k).verdict === 'wrong');
    tap(r, ui, { testid: `rect-opt-${wrong}` });
    expect(must(r, `rect-opt-${wrong}`).dataset.state).toBe('wrong');
    expect(must(r, `rect-opt-${p.answer}`).dataset.state).toBe('ok');
    for (const b of all(r, '[data-testid^="rect-opt-"]')) expect((b as HTMLButtonElement).disabled).toBe(true);
    expect(WRONG(r).partResults).toEqual([true, true, true, false, false, false]);
  });
});

// ───────────────────────── the whole answer is judged by ctx.math ─────────────────────────

describe('the final verdict', () => {
  it('calls ctx.math.check once with every part value (numbers as typed, tiles as the option index)', () => {
    const s = find('rect.4', 'plain', (x) => has(x, isExTile));
    const r = rig();
    const ui = start(r, s);
    tapAll(r, ui, ui.solution());
    expect(r.check).toHaveBeenCalledTimes(1);
    const [spec, answer] = r.check.mock.calls[0]!;
    expect(spec).toBe(s);
    expect(answer).toEqual({ game: 'rect', parts: s.parts.map((p) => (p as { answer: number }).answer) });
  });

  it('trusts the check over the parts: a wrong whole answer is a miss with the check\'s misconception', () => {
    const s = gen('rect.2', 3);
    const r = rig({ check: () => ({ verdict: 'wrong', expected: '1', misconception: 'half-perimeter', cells: [{ row: 'part', col: 0 }] }) });
    const ui = start(r, s);
    tapAll(r, ui, ui.solution());
    expect(WRONG(r).correct).toBe(false);
    expect(WRONG(r).misconception).toBe('half-perimeter');
    expect(q(r, 'rect-animal')).toBeNull();
  });

  it('a nudge from the whole check never uses the try: the last part opens again', () => {
    const s = gen('rect.2', 3);
    const r = rig({ check: () => ({ verdict: 'nudge', reason: 'want-unit' }) });
    const ui = start(r, s);
    tapAll(r, ui, ui.solution());
    expect(r.finish).not.toHaveBeenCalled();
    expect(r.nudge).toHaveBeenCalledWith('want-unit');
    expect(must(r, 'rect-box-0').dataset.state).toBe('active');
    expect(must(r, 'rect-box-0').textContent).toBe('');
  });
});

// ───────────────────────── test bridge ─────────────────────────

describe('solution(), wrongTap(), autoAnswer()', () => {
  it('solution() solves every level at every step by real taps, from the start', () => {
    for (const level of LEVELS) {
      for (const step of STEPS) {
        for (let seed = 1; seed <= 25; seed += 1) {
          const s = gen(level, seed, step);
          const r = rig();
          const ui = start(r, s);
          tapAll(r, ui, ui.solution());
          const tag = `${level}/${step}/${seed}`;
          expect(r.finish, tag).toHaveBeenCalledTimes(1);
          expect(r.finish.mock.calls[0]![0], tag).toEqual({ correct: true, revealed: false, partResults: s.parts.map(() => true) });
          expect(r.entry.mock.calls.filter((c) => c[0] === false), tag).toEqual([]);
          expect(ui.solution(), tag).toEqual([]);
          document.body.innerHTML = '';
        }
      }
    }
  }, 60000);

  it('solution() only names taps that exist: keypad keys, or a testid that is on screen when it is tapped', () => {
    for (const level of LEVELS) {
      const s = gen(level, 9, 'guided');
      const r = rig();
      const ui = start(r, s);
      for (const t of ui.solution()) {
        if (!t.testid.startsWith('mkey-')) expect(q(r, t.testid), `${level} ${t.testid}`).not.toBeNull();
        tap(r, ui, t);
      }
      document.body.innerHTML = '';
    }
  });

  it('solution() continues from a half-typed box: right digits stay, wrong digits are removed first', () => {
    const s = find('rect.2', 'plain', (x) => (2 * (x.w + x.h)) >= 10);
    const ans = String(2 * (s.w + s.h));
    const r = rig();
    const ui = start(r, s);
    ui.onKey(ans[0] as KeypadKey);
    expect(ui.solution()).toEqual([...ans.slice(1)].map(key).concat(key('ok')));
    ui.onKey(String((Number(ans[0]) + 1) % 10) as KeypadKey);
    expect(ui.solution()[0]).toEqual(key('back'));
    tapAll(r, ui, ui.solution());
    expect(WRONG(r).correct).toBe(true);
  });

  it('wrongTap() is a wrong tile for a tile part (a miss) and a wrong digit for a number part; null when done', () => {
    // tile
    const t = gen('rect.8', 7);
    const r = rig();
    const ui = start(r, t);
    const w = ui.wrongTap()!;
    expect(w.testid).toMatch(/^rect-opt-\d$/);
    expect(Number(w.testid.slice('rect-opt-'.length))).not.toBe((t.parts[0] as { answer: number }).answer);
    tap(r, ui, w);
    expect(WRONG(r).correct).toBe(false);
    expect(ui.wrongTap()).toBeNull();
    document.body.innerHTML = '';
    // number
    const n = gen('rect.2', 7);
    const r2 = rig();
    const ui2 = start(r2, n);
    const wd = ui2.wrongTap()!;
    expect(wd.testid).toMatch(/^mkey-\d$/);
    const target = String((n.parts[0] as { answer: number }).answer);
    expect(wd.testid).not.toBe(`mkey-${target[0]}`);
    tap(r2, ui2, wd);
    ui2.onKey('ok');
    expect(WRONG(r2).correct).toBe(false);
  });

  it('wrongTap() on a unit tile is the wrong unit (a nudge) and on a full right box is ⌫', () => {
    const s = find('rect.4', 'solo', (x) => x.shape === 'rect');
    const r = rig();
    const ui = start(r, s);
    tapAll(r, ui, partTaps(s.parts[0]!).slice(0, -1));
    expect(ui.wrongTap()).toEqual(key('back'));
    tap(r, ui, key('ok'));
    const w = ui.wrongTap()!;
    expect(w.testid).toBe(`rect-opt-${1 - (s.parts[1] as { answer: number }).answer}`);
    tap(r, ui, w);
    expect(r.nudge).toHaveBeenCalledWith('want-unit');
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('autoAnswer(true) finishes right and autoAnswer(false) finishes wrong, on every level and step, exactly once', () => {
    for (const level of LEVELS) {
      for (const step of STEPS) {
        for (let seed = 1; seed <= 8; seed += 1) {
          for (const correct of [true, false]) {
            const s = gen(level, seed, step);
            const r = rig();
            const ui = start(r, s);
            ui.autoAnswer(correct);
            const tag = `${level}/${step}/${seed}/${correct}`;
            expect(r.finish, tag).toHaveBeenCalledTimes(1);
            expect((r.finish.mock.calls[0]![0] as { correct: boolean }).correct, tag).toBe(correct);
            ui.autoAnswer(!correct);
            ui.autoAnswer(correct);
            expect(r.finish, tag).toHaveBeenCalledTimes(1);
            document.body.innerHTML = '';
          }
        }
      }
    }
  }, 60000);

  it('autoAnswer(false) after a nudge-only part still misses (a unit slip alone is not a miss)', () => {
    const s = find('rect.5', 'plain', (x) => has(x, isUnitTile));
    const r = rig();
    const ui = start(r, s);
    ui.autoAnswer(false);
    expect(WRONG(r).correct).toBe(false);
  });

  it('autoAnswer(false) reports a misconception when the wrong number matches one, and still a partResults array', () => {
    const s = gen('rect.6', 4, 'plain');
    const r = rig();
    const ui = start(r, s);
    ui.autoAnswer(false);
    const f = WRONG(r);
    expect(Array.isArray(f.partResults)).toBe(true);
    expect((f.partResults as boolean[]).length).toBe(s.parts.length);
  });

  it('everything is dead after the answer and after dispose()', () => {
    const s = gen('rect.4', 2);
    const r = rig();
    const ui = start(r, s);
    ui.autoAnswer(true);
    expect(ui.solution()).toEqual([]);
    expect(ui.wrongTap()).toBeNull();
    const s2 = gen('rect.4', 2);
    const r2 = rig();
    const ui2 = start(r2, s2);
    ui2.dispose();
    expect(ui2.solution()).toEqual([]);
    expect(ui2.wrongTap()).toBeNull();
    ui2.autoAnswer(true);
    expect(r2.finish).not.toHaveBeenCalled();
  });
});

// ───────────────────────── robustness ─────────────────────────

describe('robustness', () => {
  it('survives any mix of random taps without throwing, and finishes at most once', () => {
    let seedState = 12345;
    const rnd = (n: number): number => {
      seedState = (seedState * 1103515245 + 12345) & 0x7fffffff;
      return seedState % n;
    };
    const keys: KeypadKey[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', 'ok'];
    for (const level of LEVELS) {
      for (let run = 0; run < 12; run += 1) {
        const s = gen(level, run + 1, STEPS[run % 3]!);
        const r = rig();
        const ui = start(r, s);
        for (let i = 0; i < 60; i += 1) {
          const pick = rnd(4);
          if (pick === 0) ui.onKey(keys[rnd(keys.length)]!);
          else if (pick === 1) {
            const btns = all(r, 'button');
            if (btns.length > 0) btns[rnd(btns.length)]!.click();
          } else if (pick === 2) {
            const w = ui.wrongTap();
            if (w) tap(r, ui, w);
          } else {
            const sol = ui.solution();
            if (sol.length > 0) tap(r, ui, sol[0]!);
          }
        }
        expect(r.finish.mock.calls.length, `${level}/${run}`).toBeLessThanOrEqual(1);
        document.body.innerHTML = '';
      }
    }
  }, 60000);

  it('dispose() removes the board and cancels the post sounds', () => {
    vi.useFakeTimers();
    const s = find('rect.2', 'plain', (x) => x.w >= 5);
    const r = rig();
    const ui = start(r, s);
    must(r, 'rect-build').click();
    const tocks = r.sfx.mock.calls.filter((c) => c[0] === 'fence-tock').length;
    ui.dispose();
    expect(q(r, 'mx-rect')).toBeNull();
    vi.advanceTimersByTime(2000);
    expect(r.sfx.mock.calls.filter((c) => c[0] === 'fence-tock').length).toBe(tocks);
    ui.dispose(); // twice is fine
  });

  it('a spec with no parts does not throw and can be answered by the bridge without a finish', () => {
    const s = { ...gen('rect.1', 1), parts: [] } as RectSpec;
    const r = rig();
    expect(() => start(r, s)).not.toThrow();
  });

  it('never calls ctx.math.checkPart for a part that is not the active one', () => {
    const s = find('rect.4', 'plain', (x) => has(x, isExTile));
    const r = rig();
    const ui = start(r, s);
    // a click on a later option of another part cannot exist; typing digits while a tile is active does not judge
    ui.onKey('5');
    ui.onKey('ok');
    expect(r.checkPart).not.toHaveBeenCalled();
  });
});

// ───────────────────────── 360 × 640 ─────────────────────────

describe('fits 360 × 640', () => {
  const css = readFileSync('src/ui/screens/math/rect.css', 'utf8');
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');

  it('uses logical properties only (no physical left/right/top/bottom, margin-left, width, height)', () => {
    expect(body).not.toMatch(/(^|[;{\s])(left|right|top|bottom)\s*:/);
    expect(body).not.toMatch(/(margin|padding|border)-(left|right|top|bottom)/);
    expect(body).not.toMatch(/(^|[;{\s])(width|height|min-width|min-height|max-width|max-height)\s*:/);
  });

  it('keeps the number box and the number tiles at 40 px or more', () => {
    expect(css).toMatch(/\.rc-box \{[^}]*font-size: 40px/);
    expect(css).toMatch(/\.rc-choices\.is-numbers \.rc-opt \{[^}]*font-size: 40px/);
  });

  it('keeps every tap target at 48 px or more: the choices, the boxes and the build button', () => {
    expect(css).toMatch(/\.rc-opt \{[^}]*min-block-size: 48px/);
    expect(css).toMatch(/\.rc-opt \{[^}]*min-inline-size: 64px/);
    expect(css).toMatch(/\.rc-box \{[^}]*min-block-size: 52px/);
    expect(css).toMatch(/\.rc-box\.is-on-side \{[^}]*min-block-size: 48px/);
    expect(css).toMatch(/\.rc-lab\[data-kind="box"\] \{[^}]*min-block-size: 48px/);
    expect(css).toMatch(/\.rc-build \{[^}]*min-block-size: 48px/);
    expect(css).toMatch(/\.rc-build \{[^}]*min-inline-size: 48px/);
    // the small-phone block never shrinks a tap target below 48
    const small = /@media \(max-height: 700px\) \{([\s\S]*?)\n\}/.exec(css)![1]!;
    expect(small).not.toMatch(/\.rc-(opt|box|build|lab)[^{]*\{[^}]*min-block-size: (\d|[1-3]\d|4[0-7])px/);
  });

  it('the stage height at 640 leaves room: the tallest layout (exercise tiles in 2 rows, or the 2 × 2 number tiles) fits what the host leaves', () => {
    // host: top bar ~48, fuse ~14, prompt ~46, keypad ~126, gaps/padding ~60 → about 340 for scene + stage; the scene may shrink to 48
    const budget = 640 - 48 - 14 - 46 - 126 - 60 - 48;
    const small = /@media \(max-height: 700px\) \{([\s\S]*?)\n\}/.exec(css)![1]!;
    const penH = Number(/--rc-pen-h: (\d+)px/.exec(small)![1]);
    const plotH = Number(/--rc-plot-h: (\d+)px/.exec(small)![1]);
    const gap = 4;
    // free pen: one label row (26) over/under the pen, or the two for a pen with labels on top and bottom
    const freePlot = 4 + 26 + penH + 4;
    const given = 2 * 17 * 1.25;
    const strip = 28;
    const exerciseSheet = 2 * 48 + 4; // two rows of tiles (long forms wrap)
    const numbersSheet = 2 * 52 + 4;  // rect.8: 2 × 2
    const eqSheet = 32 + 4 + 52;      // chip row + the equation row
    expect(freePlot + gap + strip + gap + exerciseSheet).toBeLessThanOrEqual(budget);
    expect(freePlot + gap + given + gap + numbersSheet).toBeLessThanOrEqual(budget);
    expect(freePlot + gap + given + gap + strip + gap + eqSheet).toBeLessThanOrEqual(budget);
    // the grid pen's plot (rect.1 and rect.2 have a one-line strip and the number row)
    expect(plotH + gap + strip + gap + 52).toBeLessThanOrEqual(budget);
  });

  it('declares a smaller plot in the 600 px high block', () => {
    expect(css).toMatch(/@media \(max-height: 600px\)/);
    const tiny = /@media \(max-height: 600px\) \{([\s\S]*?)\n\}/.exec(css)![1]!;
    expect(Number(/--rc-plot-h: (\d+)px/.exec(tiny)![1])).toBeLessThan(Number(/--rc-plot-h: (\d+)px/.exec(/@media \(max-height: 700px\) \{([\s\S]*?)\n\}/.exec(css)![1]!)![1]));
  });

  it('fits the width: the 2 × 2 number tiles, the rect.5 unit row and the side boxes of rect.3', () => {
    const stage = 360 - 12; // the host stage's side padding
    const inner = stage - 2 * 6; // .mx-rect padding-inline
    // 3 digits at 40 px (about 0.6 em per digit) + the tile's padding and border must fit half the row
    const tileW = (inner - 6) / 2;
    expect(3 * 0.6 * 40 + 2 * 12 + 2 * 3).toBeLessThanOrEqual(tileW);
    // name (about 50) + "=" (30) + box (72) + two unit tiles (2 × 76 + 6) + 3 gaps of 8; it may wrap, but should not need to
    expect(50 + 30 + 72 + 2 * 76 + 6 + 3 * 8).toBeLessThanOrEqual(inner);
    // rect.3: a side column must hold a box (60) and a short unit name (about 30) next to a pen of 3 × its height
    const penH = Number(/\.mx-rect\[data-mode="sides"\] \{ --rc-pen-h: (\d+)px; \}/.exec(css)![1]);
    const column = (inner - 3 * penH - 2 * 4) / 2;
    expect(60 + 4 + 28).toBeLessThanOrEqual(column);
  });

  it('the grid pen fits the plot: the largest grid (8 × 7 for the perimeter) keeps cells of 12 px or more', () => {
    const small = /@media \(max-height: 700px\) \{([\s\S]*?)\n\}/.exec(css)![1]!;
    const fence = Number(/data-mode="fence"\] \{ --rc-plot-h: (\d+)px; \}/.exec(small)![1]);
    const cell = (fence - 2 * 8) / 7;
    expect(cell).toBeGreaterThanOrEqual(12);
    // 8 columns of 12 px and the posts fit the stage width
    expect(8 * 12 + 2 * 8).toBeLessThanOrEqual(360 - 12 - 12);
  });

  it('draws the cell size from the plot height and the stage width (so a tall grid never overflows)', () => {
    expect(css).toMatch(/--cell: min\(34px, \(var\(--rc-plot-h\) - 2 \* var\(--rc-post\)\) \/ var\(--h\), \(min\(100vw, 480px\) - 56px\) \/ var\(--w\)\)/);
  });

  it('silences every animation under reduced motion', () => {
    const block = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/.exec(css)![1]!;
    for (const sel of ['.rc-tile.is-laid', '.rc-seg.is-built', '.rc-rail.is-built', '.rc-animal.is-hopping', '.rc-pop', '.rc-shake']) {
      expect(block, sel).toContain(sel);
    }
    expect(block).toContain('animation: none');
  });
});

// ───────────────────────── strings ─────────────────────────

describe('the strings', () => {
  function strings(value: unknown, out: string[] = []): string[] {
    if (typeof value === 'string') out.push(value);
    else if (typeof value === 'function') {
      const r = (value as (...a: unknown[]) => unknown)('דוגמה', 3, 'דוגמה');
      if (typeof r === 'string') out.push(r);
    } else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
    else if (value && typeof value === 'object') Object.values(value).forEach((v) => strings(v, out));
    return out;
  }

  it('are Hebrew only (digits and math signs allowed), none empty, with no spaced number expression', () => {
    const all2 = strings(MATH_RECT);
    expect(all2.length).toBeGreaterThan(30);
    expect(all2.filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
    expect(all2.filter((s) => s.trim() === '')).toEqual([]);
    expect(all2.filter((s) => /\d\s+\d/.test(s))).toEqual([]);
  });

  it('name every unit the ladders can ask for, and every square unit differs from its length unit', () => {
    for (const f of ['cm', 'm', 'mm', 'km']) {
      expect(MATH_RECT.units[f]).toBeTruthy();
      expect(MATH_RECT.units[`${f}-sq`]).toBeTruthy();
    }
    expect(new Set(Object.values(MATH_RECT.units)).size).toBe(8);
  });

  it('has a prompt for every kind of question the generator asks', () => {
    const asks = new Set(LEVELS.flatMap((l) => [1, 2, 3].map((seed) => gen(l, seed).ask)));
    for (const a of asks) expect(MATH_RECT.prompts[a], a).toBeTruthy();
    expect(asks.size).toBe(7);
  });
});
