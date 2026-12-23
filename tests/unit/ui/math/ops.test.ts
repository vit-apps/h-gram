// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../../src/app/contracts';
import type { MathAnswer, MathCheck, MathItemId, MathStep, Misconception, OpsSpec } from '../../../../src/core/types';
import { createMathRegistry } from '../../../../src/math/index';
import { parseOpsExpr } from '../../../../src/math/ops';
import { MATH_FEEDBACK } from '../../../../src/i18n/math/feedback';
import { MATH_OPS } from '../../../../src/i18n/math/ops';
import type { KeypadKey, MathGameEnv, MathGameUi, MathTap } from '../../../../src/ui/screens/math/game-api';
import {
  OPS_ROW_MAX, OPS_SCALES, createOpsGame, opsAtoms, opsCageNodes, opsChain, opsLayout, opsMeta, opsReady,
} from '../../../../src/ui/screens/math/ops';

// ───────────────────────── fixtures ─────────────────────────

const registry = createMathRegistry();
const LEVELS = [1, 2, 3, 4, 5] as const;

/** A spec from typed text (the worksheet way): the answer is the tree's value, computed by math/ops.ts. */
function make(text: string, step: MathStep = 'plain'): OpsSpec {
  return {
    game: 'ops', itemId: 'm-ops.1', step, seed: 1, timerKey: 'order-ops', ...parseOpsExpr(text),
    mode: step === 'solo' ? 'final' : 'step',
  };
}

/** A generated exercise of a level (the real generator). */
function gen(level: number, seed: number, step: MathStep = 'plain'): OpsSpec {
  const spec = registry.generate({ itemId: `m-ops.${level}` as MathItemId, step, seed });
  if (spec.game !== 'ops') throw new Error('ops.N must generate an ops spec');
  return spec;
}

interface Rig {
  stage: HTMLElement;
  env: MathGameEnv;
  sfx: ReturnType<typeof vi.fn>;
  entry: ReturnType<typeof vi.fn>;
  finish: ReturnType<typeof vi.fn>;
  keypad: ReturnType<typeof vi.fn>;
  nudge: ReturnType<typeof vi.fn>;
  check: ReturnType<typeof vi.fn>;
  opsStep: ReturnType<typeof vi.fn>;
  ui: MathGameUi | null;
}

function rig(check?: (s: OpsSpec, a: MathAnswer) => MathCheck): Rig {
  const stage = document.createElement('div');
  stage.dir = 'ltr';
  document.body.appendChild(stage);
  const sfx = vi.fn();
  const entry = vi.fn();
  const finish = vi.fn();
  const keypad = vi.fn();
  const nudge = vi.fn();
  const checkFn = vi.fn((s: OpsSpec, a: MathAnswer) => (check ? check(s, a) : registry.check(s, a)));
  const opsStepFn = vi.fn((s: OpsSpec, done: readonly number[], t: number) => registry.opsStep(s, done, t));
  const ctx = {
    audio: { sfx },
    clock: { now: () => 1000, onTick: () => () => undefined, fake: true },
    math: { check: checkFn, opsStep: opsStepFn },
  } as unknown as AppCtx;
  const env: MathGameEnv = { ctx, stage, step: 'plain', keypad, entry, nudge, helpOpened: vi.fn(), finish };
  return { stage, env, sfx, entry, finish, keypad, nudge, check: checkFn, opsStep: opsStepFn, ui: null };
}

function start(r: Rig, s: OpsSpec): MathGameUi {
  r.env.step = s.step;
  r.ui = createOpsGame(r.env, s);
  return r.ui;
}
const q = (r: Rig, testid: string): HTMLElement | null => r.stage.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
const must = (r: Rig, testid: string): HTMLElement => {
  const el = q(r, testid);
  if (!el) throw new Error(`no element ${testid}`);
  return el;
};

/** One real tap: tiles are clicked like a finger would; keypad keys go through the host route (onKey). */
function tap(r: Rig, t: MathTap | null): void {
  if (!t) throw new Error('no tap');
  const m = /^mkey-(.+)$/.exec(t.testid);
  if (m) { r.ui!.onKey(m[1] as KeypadKey); return; }
  must(r, t.testid).click();
}
const tapAll = (r: Rig, taps: MathTap[]): void => { for (const t of taps) tap(r, t); };
const op = (node: number): MathTap => ({ testid: `ops-op-${node}` });
const type = (r: Rig, digits: string): void => { for (const ch of digits) r.ui!.onKey(ch as KeypadKey); };
const ok = (r: Rig): void => r.ui!.onKey('ok');
/** Tap an operator, type its value, press ✔. */
function doStep(r: Rig, node: number, value: number): void {
  tap(r, op(node));
  type(r, String(value));
  ok(r);
}
const boardText = (r: Rig): string =>
  [...r.stage.querySelectorAll('.ops-board .ops-num, .ops-board .ops-op')].map((e) => (e.querySelector('.ops-sign')?.textContent ?? e.textContent)).join(' ');

beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => { vi.useRealTimers(); });

// ───────────────────────── the pure model ─────────────────────────

describe('model', () => {
  it('finds the cage around a pair of parentheses, and only there', () => {
    const s = make('48 − 3 × (54 : 6) + 5');
    // nodes in token order: 0 −, 1 ×, 2 :, 3 +
    expect([...opsCageNodes(s)]).toEqual([2]);
    expect(opsCageNodes(make('6 + 4 × 5')).size).toBe(0);
    const a = opsAtoms(s, new Map());
    expect(a.map((x) => x.k)).toEqual(['num', 'op', 'num', 'op', 'cage', 'op', 'num']);
  });

  it('readies exactly the nodes whose two operands are numbers (every legal order)', () => {
    const s = make('36 : 6 + 20 × 3 − 2');
    expect(opsReady(s, new Map())).toEqual([0, 2]);
    expect(opsReady(s, new Map([[0, 6]]))).toEqual([2]);
    expect(opsReady(s, new Map([[0, 6], [2, 60]]))).toEqual([1]);
    const lone = make('48 − 20 + 5');
    expect(opsReady(lone, new Map())).toEqual([0]);
  });

  it('agrees with ctx.math.opsStep on which taps are legal (100 generated exercises per level)', () => {
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 100; seed += 1) {
        const s = gen(level, seed);
        const resolved = new Map<number, number>();
        for (let guard = 0; guard < 8 && resolved.size < s.nodes.length; guard += 1) {
          const ready = new Set(opsReady(s, resolved));
          for (const n of s.nodes) {
            if (resolved.has(n.id)) continue;
            expect(registry.opsStep(s, [...resolved.keys()], n.id).valid, `L${level}/${seed} node ${n.id}`).toBe(ready.has(n.id));
          }
          const next = [...ready][0]!;
          resolved.set(next, s.nodes[next]!.value);
        }
      }
    }
  });

  it('writes the worksheet chain, one line per round of fusions', () => {
    expect(opsChain(make('6 + 4 × 5'))).toBe('6 + 20 = 26');
    expect(opsChain(make('48 − 20 + 5'))).toBe('28 + 5 = 33');
    expect(opsChain(make('48 − 3 × (54 : 6) + 5'))).toBe('48 − 3 × 9 + 5 = 48 − 27 + 5 = 21 + 5 = 26');
  });

  it('puts the chain and the prompts into the host meta', () => {
    const s = make('6 + 4 × 5');
    expect(opsMeta.expected(s)).toBe('6 + 20 = 26');
    expect(opsMeta.expected(s)).toBe(registry.check(s, { game: 'ops', steps: [], final: 1 }).verdict === 'wrong' ? (registry.check(s, { game: 'ops', steps: [], final: 1 }) as { expected: string }).expected : '');
    expect(opsMeta.prompt(s)).toBe(MATH_OPS.prompt);
    expect(opsMeta.prompt(make('6 + 4 × 5', 'solo'))).toBe(MATH_OPS.promptFinal);
    expect(opsMeta.scene).toBe('village');
  });
});

// ───────────────────────── rendering ─────────────────────────

describe('render (step mode)', () => {
  it('is an LTR board of number blocks and operator buttons, in token order, with the keypad on', () => {
    const r = rig();
    start(r, make('48 − 20 + 5'));
    expect(must(r, 'mx-ops').getAttribute('dir')).toBe('ltr');
    expect(must(r, 'mx-ops').dataset.mode).toBe('step');
    expect(must(r, 'ops-board').getAttribute('dir')).toBe('ltr');
    expect(boardText(r)).toBe('48 − 20 + 5');
    expect(must(r, 'ops-num-0').dataset.value).toBe('48');
    expect(must(r, 'ops-num-2').dataset.value).toBe('20');
    for (const n of [0, 1]) {
      const b = must(r, `ops-op-${n}`);
      expect(b.tagName).toBe('BUTTON');
      expect(b.getAttribute('aria-label')).toBeTruthy();
    }
    expect(r.keypad).toHaveBeenCalledWith(true);
    expect(r.keypad).not.toHaveBeenCalledWith(false);
  });

  it('has no focusable input and keeps every button out of the tab order', () => {
    const r = rig();
    start(r, make('30 : (5 × 2) + 9'));
    expect(r.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
    for (const b of r.stage.querySelectorAll('button')) expect(b.getAttribute('tabindex')).toBe('-1');
  });

  it('draws parentheses as a glass cage around the blocks inside', () => {
    const r = rig();
    start(r, make('48 − 3 × (54 : 6) + 5'));
    const cage = must(r, 'ops-cage-2');
    expect([...cage.querySelectorAll('.ops-num')].map((e) => e.textContent)).toEqual(['54', '6']);
    expect(cage.querySelector('[data-testid="ops-op-2"]')).not.toBeNull();
    expect(r.stage.querySelectorAll('.ops-cage').length).toBe(1);
  });

  it('shows the rule strip from the start at guided only; plain and solo keep it hidden', () => {
    for (const [step, shown] of [['guided', 'true'], ['plain', 'false'], ['solo', 'false']] as const) {
      const r = rig();
      start(r, make('6 + 4 × 5', step));
      expect(must(r, 'ops-rules').dataset.shown, step).toBe(shown);
      expect(r.stage.querySelectorAll('.ops-rule').length).toBe(3);
      document.body.innerHTML = '';
    }
  });

  it('asks to pick an operator first, and the keypad does nothing before one is chosen', () => {
    const r = rig();
    start(r, make('6 + 4 × 5'));
    expect(must(r, 'ops-work').dataset.state).toBe('pick');
    expect(must(r, 'ops-work').textContent).toContain(MATH_OPS.hint.pick);
    type(r, '12');
    ok(r);
    expect(r.finish).not.toHaveBeenCalled();
    expect(r.check).not.toHaveBeenCalled();
  });

  it('draws only Hebrew words, digits and math signs (no Latin letter in text or aria-label)', () => {
    const r = rig();
    start(r, make('48 − 3 × (54 : 6) + 5', 'guided'));
    const texts = [r.stage.textContent ?? '', ...[...r.stage.querySelectorAll('[aria-label],[title],[placeholder]')]
      .flatMap((e) => [e.getAttribute('aria-label'), e.getAttribute('title'), e.getAttribute('placeholder')]).filter((x): x is string => !!x)];
    expect(texts.filter((t) => /[A-Za-z]/.test(t))).toEqual([]);
  });
});

describe('render (final mode)', () => {
  it('shows the whole expression with plain signs, no operator button, and one result box', () => {
    const r = rig();
    start(r, make('48 − 3 × (54 : 6) + 5', 'solo'));
    expect(must(r, 'mx-ops').dataset.mode).toBe('final');
    expect(r.stage.querySelectorAll('button').length).toBe(0);
    expect(boardText(r)).toBe('48 − 3 × 54 : 6 + 5');
    expect(r.stage.querySelectorAll('.ops-cage').length).toBe(1);
    expect(must(r, 'ops-work').dataset.state).toBe('final');
    expect(must(r, 'ops-slot').getAttribute('role')).toBe('textbox');
    expect(must(r, 'ops-work').textContent).toContain(MATH_OPS.hint.final);
    expect(r.keypad).toHaveBeenCalledWith(true);
  });
});

// ───────────────────────── step mode ─────────────────────────

describe('step mode', () => {
  it('fuses the blocks when the right value is typed, one step at a time, until a gem is left', () => {
    const r = rig();
    start(r, make('48 − 20 + 5'));
    doStep(r, 0, 28);
    expect(r.finish).not.toHaveBeenCalled();
    expect(boardText(r)).toBe('28 + 5');
    expect(must(r, 'ops-fused-0').dataset.value).toBe('28');
    expect(must(r, 'ops-fused-0').classList.contains('is-fresh')).toBe(true);
    expect(r.sfx).toHaveBeenCalledWith('merge-chunk');
    doStep(r, 1, 33);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
    expect(must(r, 'mx-ops').dataset.result).toBe('correct');
    expect(must(r, 'ops-gem')).not.toBeNull();
    expect(must(r, 'ops-fused-1').dataset.value).toBe('33');
    expect(r.sfx).toHaveBeenCalledWith('high-five');
  });

  it('glows the two blocks of the chosen operation and shows the sum in the machine', () => {
    const r = rig();
    start(r, make('6 + 4 × 5'));
    tap(r, op(1));
    expect(must(r, 'ops-op-1').classList.contains('is-active')).toBe(true);
    expect(must(r, 'ops-num-2').classList.contains('is-operand')).toBe(true);
    expect(must(r, 'ops-num-4').classList.contains('is-operand')).toBe(true);
    expect(must(r, 'ops-num-0').classList.contains('is-operand')).toBe(false);
    const work = must(r, 'ops-work');
    expect(work.dataset.state).toBe('type');
    expect([...work.querySelectorAll('.ops-mini')].map((e) => e.textContent)).toEqual(['4', '×', '5']);
    type(r, '2');
    expect(must(r, 'ops-slot').dataset.value).toBe('2');
  });

  it('accepts two different valid first taps (36 : 6 first, or 20 × 3 first) and finishes right either way', () => {
    for (const order of [[0, 2, 1, 3], [2, 0, 1, 3]]) {
      const r = rig();
      const s = make('36 : 6 + 20 × 3 − 2');
      start(r, s);
      for (const n of order) doStep(r, n, s.nodes[n]!.value);
      expect(r.finish, `order ${order}`).toHaveBeenCalledTimes(1);
      expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
      expect(r.entry).not.toHaveBeenCalledWith(false);
      document.body.innerHTML = '';
    }
  });

  it('asks ctx.math.opsStep for every tap and ctx.math.check for the verdict (never decides itself)', () => {
    const r = rig();
    start(r, make('48 − 20 + 5'));
    doStep(r, 0, 28);
    expect(r.opsStep).toHaveBeenCalledWith(expect.objectContaining({ game: 'ops' }), [], 0);
    doStep(r, 1, 33);
    const last = r.check.mock.calls.at(-1)!;
    expect(last[1]).toEqual({ game: 'ops', steps: [{ node: 0, value: 28 }, { node: 1, value: 33 }], final: 33 });
  });

  it('takes the chosen operator back when it is tapped again (free), and lets the child switch to another ready one', () => {
    const r = rig();
    start(r, make('36 : 6 + 20 × 3 − 2'));
    tap(r, op(0));
    type(r, '6');
    tap(r, op(0));
    expect(must(r, 'ops-work').dataset.state).toBe('pick');
    tap(r, op(2));
    expect(must(r, 'ops-slot').dataset.value).toBe('');
    expect(must(r, 'ops-op-2').classList.contains('is-active')).toBe(true);
    expect(r.finish).not.toHaveBeenCalled();
    expect(r.entry).not.toHaveBeenCalled();
  });

  it('edits the typed value with back, caps it at three digits and ignores ✔ on an empty box', () => {
    const r = rig();
    start(r, make('6 + 4 × 5'));
    tap(r, op(1));
    ok(r);
    expect(r.finish).not.toHaveBeenCalled();
    type(r, '1234');
    expect(must(r, 'ops-slot').dataset.value).toBe('123');
    r.ui!.onKey('back'); r.ui!.onKey('back'); r.ui!.onKey('back');
    expect(must(r, 'ops-slot').dataset.value).toBe('');
    type(r, '20');
    ok(r);
    expect(boardText(r)).toBe('6 + 20');
  });

  it('accepts a typed leading zero', () => {
    const r = rig();
    start(r, make('6 + 4 × 5'));
    tap(r, op(1));
    type(r, '020');
    ok(r);
    expect(boardText(r)).toBe('6 + 20');
  });
});

describe('a wrong tap is tagged on the spot', () => {
  const cases: [string, number, Misconception][] = [
    ['40 − 18 : 3', 0, 'left-to-right'],
    ['30 : (5 × 2) + 9', 0, 'ignored-parentheses'],
    ['48 − 20 + 5', 1, 'mul-before-div'],
    ['24 : 3 × 2 + 21 : 7', 1, 'mul-before-div'],
  ];
  for (const [text, node, tag] of cases) {
    it(`${text}: tapping node ${node} first is one miss, tagged ${tag}, with the rule strip lit`, () => {
      const r = rig();
      const s = make(text);
      start(r, s);
      expect(registry.opsStep(s, [], node)).toEqual({ valid: false, misconception: tag });
      tap(r, op(node));
      expect(r.finish).toHaveBeenCalledTimes(1);
      expect(r.finish).toHaveBeenCalledWith({ correct: false, revealed: false, expected: opsChain(s), misconception: tag });
      expect(opsChain(s)).toBe((registry.check(s, { game: 'ops', steps: [], final: 0 }) as { expected: string }).expected);
      expect(r.entry).toHaveBeenCalledWith(false);
      expect(must(r, 'mx-ops').dataset.result).toBe('wrong');
      expect(must(r, 'ops-rules').dataset.shown).toBe('true');
      expect(must(r, `ops-op-${node}`).classList.contains('is-wrong')).toBe(true);
      expect(r.stage.querySelectorAll('.ops-rule[data-hot="true"]').length).toBeGreaterThan(0);
      expect(MATH_FEEDBACK[tag]).toBeTruthy(); // the host has a line for the tag it is given
    });
  }

  it('lights the parentheses step for ignored-parentheses, and the order of rank for left-to-right', () => {
    const a = rig();
    start(a, make('30 : (5 × 2) + 9'));
    tap(a, op(0));
    expect(must(a, 'ops-rule-0').dataset.hot).toBe('true');
    expect(must(a, 'ops-rule-1').dataset.hot).toBe('false');
    document.body.innerHTML = '';
    const b = rig();
    start(b, make('40 − 18 : 3'));
    tap(b, op(0));
    expect(must(b, 'ops-rule-1').dataset.hot).toBe('true');
    expect(must(b, 'ops-rule-0').dataset.hot).toBe('false');
  });

  it('is the end of the exercise: later taps and keys change nothing, and finish counts once', () => {
    const r = rig();
    start(r, make('48 − 20 + 5'));
    tap(r, op(1));
    tap(r, op(0));
    type(r, '28');
    ok(r);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect((must(r, 'ops-op-0') as HTMLButtonElement).disabled).toBe(true);
  });

  it('a wrong tap after some right steps is tagged by what is still pending', () => {
    const r = rig();
    const s = make('36 : 6 + 20 × 3 − 2');
    start(r, s);
    doStep(r, 0, 6);
    tap(r, op(3)); // − before the + and the ×: the blocks next to it are not numbers yet
    expect(r.finish).toHaveBeenCalledTimes(1);
    const call = r.finish.mock.calls[0]![0] as { correct: boolean; misconception?: Misconception };
    expect(call.correct).toBe(false);
    expect(call.misconception).toBe(registry.opsStep(s, [0], 3).valid ? undefined : (registry.opsStep(s, [0], 3) as { misconception: Misconception }).misconception);
  });

  it('a wrong typed value is the miss (one try), with no misconception line for plain "other"', () => {
    const r = rig();
    start(r, make('48 − 20 + 5'));
    tap(r, op(0));
    type(r, '27');
    ok(r);
    expect(r.finish).toHaveBeenCalledTimes(1);
    const call = r.finish.mock.calls[0]![0] as Record<string, unknown>;
    expect(call.correct).toBe(false);
    expect(call.expected).toBe('28 + 5 = 33');
    expect('misconception' in call).toBe(false);
    expect(r.entry).toHaveBeenCalledWith(false);
    expect(must(r, 'ops-slot').classList.contains('is-wrong')).toBe(true);
    expect(must(r, 'ops-slot').dataset.value).toBe('27');
  });
});

// ───────────────────────── final mode ─────────────────────────

describe('final mode (solo)', () => {
  it('judges the typed answer once: right is a gem', () => {
    const r = rig();
    const s = make('48 − 3 × (54 : 6) + 5', 'solo');
    start(r, s);
    type(r, String(s.answer));
    ok(r);
    expect(s.answer).toBe(26);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
    expect(r.check).toHaveBeenCalledWith(s, { game: 'ops', steps: [], final: 26 });
    expect(q(r, 'ops-gem')).not.toBeNull();
  });

  it('tags a wrong answer by the wrong order that gives it', () => {
    // 6 + 4 × 5: strictly left to right is 50
    const a = rig();
    start(a, make('6 + 4 × 5', 'solo'));
    type(a, '50'); ok(a);
    expect(a.finish).toHaveBeenCalledWith({ correct: false, revealed: false, expected: '6 + 20 = 26', misconception: 'left-to-right' });
    document.body.innerHTML = '';
    // 30 : (5 × 2) + 9 = 12; without the parentheses 30 : 5 × 2 + 9 = 21
    const b = rig();
    start(b, make('30 : (5 × 2) + 9', 'solo'));
    type(b, '21'); ok(b);
    expect((b.finish.mock.calls[0]![0] as { misconception?: string }).misconception).toBe('ignored-parentheses');
    document.body.innerHTML = '';
    // 24 : 3 × 2 + 21 : 7 = 19; × before : gives 24 : 6 + 3 = 7
    const c = rig();
    start(c, make('24 : 3 × 2 + 21 : 7', 'solo'));
    type(c, '7'); ok(c);
    expect((c.finish.mock.calls[0]![0] as { misconception?: string }).misconception).toBe('mul-before-div');
    expect(must(c, 'ops-rules').dataset.shown).toBe('true');
    expect(must(c, 'ops-rule-note').hasAttribute('hidden')).toBe(false);
  });

  it('a plain wrong number is a miss with no misconception line', () => {
    const r = rig();
    start(r, make('6 + 4 × 5', 'solo'));
    type(r, '27'); ok(r);
    const call = r.finish.mock.calls[0]![0] as Record<string, unknown>;
    expect(call.correct).toBe(false);
    expect('misconception' in call).toBe(false);
    expect(r.entry).toHaveBeenCalledWith(false);
  });

  it('does nothing on ✔ with an empty box, and lets back edit', () => {
    const r = rig();
    start(r, make('6 + 4 × 5', 'solo'));
    ok(r);
    expect(r.finish).not.toHaveBeenCalled();
    type(r, '29');
    r.ui!.onKey('back');
    type(r, '6');
    ok(r);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
  });

  it('is a nudge, not a miss, when ctx.math says so (no try used)', () => {
    const r = rig(() => ({ verdict: 'nudge', reason: 'want-unit' }));
    start(r, make('6 + 4 × 5', 'solo'));
    type(r, '26'); ok(r);
    expect(r.nudge).toHaveBeenCalledWith('want-unit');
    expect(r.finish).not.toHaveBeenCalled();
  });
});

// ───────────────────────── the test bridge ─────────────────────────

describe('real-tap solution', () => {
  it('solves every generated exercise of every level with real taps, in step and final mode', () => {
    for (const level of LEVELS) {
      for (const step of ['guided', 'plain', 'solo'] as const) {
        for (let seed = 1; seed <= 25; seed += 1) {
          const r = rig();
          const s = gen(level, seed, step);
          const ui = start(r, s);
          const taps = ui.solution();
          expect(taps.length, `L${level}/${step}/${seed}`).toBeGreaterThan(0);
          for (const t of taps) expect(t.testid, `${level}/${seed}`).toMatch(/^(ops-op-\d+|mkey-(\d|back|ok))$/);
          tapAll(r, taps);
          expect(r.finish, `L${level}/${step}/${seed} ${opsChain(s)}`).toHaveBeenCalledTimes(1);
          expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
          expect(r.entry).not.toHaveBeenCalledWith(false);
          document.body.innerHTML = '';
        }
      }
    }
  });

  it('has one operator tap per node in step mode and ends with ✔', () => {
    const r = rig();
    const s = make('48 − 3 × (54 : 6) + 5');
    const taps = start(r, s).solution();
    expect(taps.filter((t) => t.testid.startsWith('ops-op-')).length).toBe(4);
    expect(taps.at(-1)).toEqual({ testid: 'mkey-ok' });
    expect(taps.map((t) => t.testid).slice(0, 4)).toEqual(['ops-op-2', 'mkey-9', 'mkey-ok', 'ops-op-1']);
  });

  it('is only the answer and ✔ in final mode', () => {
    const r = rig();
    const taps = start(r, make('6 + 4 × 5', 'solo')).solution();
    expect(taps.map((t) => t.testid)).toEqual(['mkey-2', 'mkey-6', 'mkey-ok']);
  });

  it('continues from the current state (half-typed value, steps already done)', () => {
    const r = rig();
    const s = make('48 − 20 + 5');
    const ui = start(r, s);
    doStep(r, 0, 28);
    tap(r, op(1));
    type(r, '9');
    tapAll(r, ui.solution());
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
    expect(ui.solution()).toEqual([]);
  });

  it('works through the hook path a tester uses: solution() taps are valid testids of the live DOM', () => {
    const r = rig();
    const s = gen(5, 7, 'plain');
    const ui = start(r, s);
    for (let i = 0; i < 40 && r.finish.mock.calls.length === 0; i += 1) {
      const t = ui.solution()[0]!;
      if (!t.testid.startsWith('mkey-')) expect(q(r, t.testid), t.testid).not.toBeNull();
      tap(r, t);
    }
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
  });
});

describe('wrongTap', () => {
  it('is an operator that is not ready while one is waiting to be chosen, and ends the exercise at once', () => {
    const r = rig();
    const s = make('48 − 20 + 5');
    const ui = start(r, s);
    const t = ui.wrongTap();
    expect(t).toEqual({ testid: 'ops-op-1' });
    tap(r, t);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect((r.finish.mock.calls[0]![0] as { correct: boolean }).correct).toBe(false);
    expect(ui.wrongTap()).toBeNull();
  });

  it('is a wrong digit and then ✔ while a result is being typed', () => {
    const r = rig();
    const ui = start(r, make('48 − 20 + 5'));
    tap(r, op(0));
    const d = ui.wrongTap()!;
    expect(d.testid).toBe('mkey-1');
    tap(r, d);
    expect(ui.wrongTap()).toEqual({ testid: 'mkey-ok' });
    tap(r, ui.wrongTap());
    expect((r.finish.mock.calls[0]![0] as { correct: boolean }).correct).toBe(false);
  });

  it('is wrong even when the typed value is already right, and for answers starting with 1', () => {
    const r = rig();
    const ui = start(r, make('6 + 4 × 5', 'solo'));
    type(r, '26');
    expect(ui.wrongTap()).toEqual({ testid: 'mkey-0' });
    const r2 = rig();
    const ui2 = start(r2, make('12 + 4 : 2', 'solo'));
    expect(ui2.wrongTap()).toEqual({ testid: 'mkey-1' }); // answer 14: 1 is not it
    const r3 = rig();
    const s3 = make('9 − 4 × 2', 'solo'); // answer 1
    const ui3 = start(r3, s3);
    expect(s3.answer).toBe(1);
    expect(ui3.wrongTap()).toEqual({ testid: 'mkey-2' });
  });

  it('is null in step mode when every open operator is ready, and ends a full run through taps', () => {
    const r = rig();
    const ui = start(r, make('6 + 4 × 5'));
    expect(ui.wrongTap()).toEqual({ testid: 'ops-op-0' });
    doStep(r, 1, 20);
    expect(ui.wrongTap()).toBeNull();
  });

  it('every generated exercise can be missed by following wrongTap, once', () => {
    for (const level of LEVELS) {
      for (const step of ['plain', 'solo'] as const) {
        for (let seed = 1; seed <= 20; seed += 1) {
          const r = rig();
          const ui = start(r, gen(level, seed, step));
          for (let i = 0; i < 6 && r.finish.mock.calls.length === 0; i += 1) {
            const t = ui.wrongTap();
            if (t) { tap(r, t); continue; }
            tap(r, ui.solution()[0]!);
          }
          expect(r.finish, `L${level}/${step}/${seed}`).toHaveBeenCalledTimes(1);
          expect((r.finish.mock.calls[0]![0] as { correct: boolean }).correct).toBe(false);
          document.body.innerHTML = '';
        }
      }
    }
  });
});

describe('autoAnswer', () => {
  it('reaches a right finish through the real handlers, in both modes', () => {
    for (const step of ['plain', 'solo'] as const) {
      const r = rig();
      start(r, gen(5, 3, step)).autoAnswer(true);
      expect(r.finish).toHaveBeenCalledTimes(1);
      expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
      expect(r.sfx).toHaveBeenCalledWith('high-five');
      document.body.innerHTML = '';
    }
  });

  it('reaches a wrong finish through the real handlers, in both modes, and only once', () => {
    for (const level of LEVELS) {
      for (const step of ['plain', 'solo'] as const) {
        const r = rig();
        const ui = start(r, gen(level, 4, step));
        ui.autoAnswer(false);
        ui.autoAnswer(false);
        ui.autoAnswer(true);
        expect(r.finish, `L${level}/${step}`).toHaveBeenCalledTimes(1);
        expect((r.finish.mock.calls[0]![0] as { correct: boolean }).correct).toBe(false);
        expect(r.entry).toHaveBeenCalledWith(false);
        document.body.innerHTML = '';
      }
    }
  });

  it('continues from a half-done state', () => {
    const r = rig();
    const s = make('48 − 20 + 5');
    const ui = start(r, s);
    doStep(r, 0, 28);
    ui.autoAnswer(true);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false });
  });
});

// ───────────────────────── layout at 360 × 640 ─────────────────────────

describe('layout (360 x 640 with the keypad)', () => {
  const LONGEST = '48 − 3 × (54 : 6) + 5';

  it('fits the longest expression of the worksheet in two rows within the width of a 360 px phone', () => {
    const s = make(LONGEST);
    const l = opsLayout(s);
    expect(l.rows.length).toBeLessThanOrEqual(2);
    for (const w of l.widths) expect(w).toBeLessThanOrEqual(OPS_ROW_MAX);
    expect(OPS_ROW_MAX).toBeLessThanOrEqual(360 - 2 * 12);
    expect(l.scale).toBeGreaterThanOrEqual(0.85);
    expect(l.height).toBeLessThanOrEqual(250);
  });

  it('keeps every row within the width and the stage within 250 px, for 400 generated exercises per level', () => {
    const scales = new Map<number, number>();
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 400; seed += 1) {
        const s = gen(level, seed);
        const l = opsLayout(s);
        expect(Math.max(...l.widths), `L${level}/${seed} ${opsChain(s)}`).toBeLessThanOrEqual(OPS_ROW_MAX);
        expect(l.height, `L${level}/${seed}`).toBeLessThanOrEqual(250);
        expect(l.rows.length).toBeLessThanOrEqual(3);
        expect(OPS_SCALES).toContain(l.scale);
        scales.set(l.scale, (scales.get(l.scale) ?? 0) + 1);
      }
    }
    // the biggest blocks are the norm: the small sizes are rare fallbacks
    const total = [...scales.values()].reduce((a, b) => a + b, 0);
    expect((scales.get(1) ?? 0) / total).toBeGreaterThan(0.5);
  });

  it('never needs more width as the blocks fuse (the layout only shrinks)', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const s = gen(5, seed);
      const first = opsLayout(s);
      const resolved = new Map<number, number>();
      for (let guard = 0; guard < 6 && resolved.size < s.nodes.length; guard += 1) {
        const next = opsReady(s, resolved)[0]!;
        resolved.set(next, s.nodes[next]!.value);
        const l = opsLayout(s, opsAtoms(s, resolved), first.scale);
        expect(Math.max(...l.widths)).toBeLessThanOrEqual(OPS_ROW_MAX);
        expect(l.rows.length).toBeLessThanOrEqual(first.rows.length);
      }
    }
  });

  it('draws exactly the rows the layout computes, with the size as a css variable', () => {
    const r = rig();
    const s = make(LONGEST);
    start(r, s);
    expect(r.stage.querySelectorAll('.ops-row').length).toBe(opsLayout(s).rows.length);
    expect(must(r, 'mx-ops').style.getPropertyValue('--ops-s')).toBe(String(opsLayout(s).scale));
    // an operator travels with the block after it: no row starts with... the first row starts with a number
    const first = r.stage.querySelector('.ops-row')!.firstElementChild!;
    expect(first.classList.contains('ops-num')).toBe(true);
  });

  it('gives every operator a 48 px tap target in the css and sets the number size at 40 px or more at full scale', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/ui/screens/math/ops.css', 'utf8');
    expect(css).toMatch(/\.ops-op \{[^}]*inline-size: 48px;[^}]*block-size: 48px;/s);
    expect(css).toMatch(/\.ops-num \{[^}]*font-size: calc\(40px \* var\(--ops-s\)\);/s);
    expect(css).not.toMatch(/\b(margin|padding|border)-(left|right)\b|\b(left|right)\s*:/);
  });
});

// ───────────────────────── lifecycle ─────────────────────────

describe('lifecycle', () => {
  it('dispose removes the board and silences later input and timers', () => {
    vi.useFakeTimers();
    const r = rig();
    const s = make('48 − 20 + 5');
    const ui = start(r, s);
    doStep(r, 0, 28);
    ui.dispose();
    expect(q(r, 'mx-ops')).toBeNull();
    vi.advanceTimersByTime(5000);
    ui.onKey('1');
    ui.autoAnswer(true);
    expect(ui.solution()).toEqual([]);
    expect(ui.wrongTap()).toBeNull();
    expect(r.finish).not.toHaveBeenCalled();
    ui.dispose();
  });

  it('finishes only once even when the right answer is autoAnswered twice', () => {
    const r = rig();
    const ui = start(r, make('6 + 4 × 5'));
    ui.autoAnswer(true);
    ui.autoAnswer(true);
    expect(r.finish).toHaveBeenCalledTimes(1);
  });
});
