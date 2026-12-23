// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx, GameClock } from '../../../src/app/contracts';
import {
  answerCurrent, currentExercise, currentFuse, currentMathTaps, currentWrongTap, exerciseClosed,
} from '../../../src/app/exercise-bridge';
import { createStore } from '../../../src/app/store';
import { createRng } from '../../../src/core/rng';
import { createInitialState } from '../../../src/core/state';
import type { MathExerciseSpec, MathOutcome, Misconception } from '../../../src/core/types';
import { MATH_FEEDBACK } from '../../../src/i18n/math/feedback';
import { MATH_OVERLAY } from '../../../src/i18n/math/overlay';
import { expectedText, mathGameFailed, runMathOverlay } from '../../../src/ui/screens/math/overlay';
import type { MathGameEnv, MathGameRegistry, MathGameUi, KeypadKey } from '../../../src/ui/screens/math/game-api';
import { session } from '../../../src/ui/session';

function manualClock(): GameClock & { advance(ms: number, step?: number): void; listeners: number } {
  let t = 100000;
  const subs = new Set<(n: number) => void>();
  return {
    fake: true,
    now: () => t,
    onTick(cb) { subs.add(cb); return () => { subs.delete(cb); }; },
    advance(ms, step = 16) {
      let left = ms;
      while (left > 0) {
        const d = Math.min(step, left);
        t += d;
        left -= d;
        for (const cb of [...subs]) cb(t);
      }
    },
    get listeners() { return subs.size; },
  };
}

type TestCtx = AppCtx & { __sfx: string[]; __clock: ReturnType<typeof manualClock> };

function makeCtx(over: { hearts?: number; biome?: 'quarry' | 'meadow' } = {}): TestCtx {
  const state = createInitialState(0, { size: [1, 1, 1], blocks: '', avatar: { x: 0, z: 0 } });
  if (over.hearts !== undefined) state.hearts = over.hearts;
  if (over.biome) state.biomes.current = over.biome;
  const sfx: string[] = [];
  const clock = manualClock();
  const ctx = {
    channel: 'dev',
    store: createStore(state, async () => undefined),
    rng: createRng(5),
    tts: { available: () => false, sayItem: async () => undefined, say: async () => undefined, cancel: () => undefined },
    audio: { unlock: () => undefined, sfx: (n: string) => { sfx.push(n); }, music: () => undefined, setVolumes: () => undefined, stream: () => null },
    now: () => Date.now(),
    clock,
    toast: () => undefined,
    __sfx: sfx,
    __clock: clock,
  };
  return ctx as unknown as TestCtx;
}

const base = { itemId: 'm-add.1', step: 'guided', seed: 1 } as const;
const SPEC = {
  column: { ...base, game: 'column', timerKey: 'vertical-add', op: '+', operands: [12345, 54321], answer: 66666, cols: [], leadingOptional: 0, digitsWritten: 5, regroupings: 0 },
  columnSub: { ...base, itemId: 'm-sub.1', game: 'column', timerKey: 'vertical-sub', op: '-', operands: [100000, 99999], answer: 1, cols: [], leadingOptional: 5, digitsWritten: 6, regroupings: 5 },
  fact: { ...base, itemId: 'f-6x7', step: 'fact-type', game: 'fact', timerKey: 'fact', a: 7, b: 6, form: 'type', product: 42, answer: 42 },
  factMissing: { ...base, itemId: 'f-6x7', step: 'fact-missing', game: 'fact', timerKey: 'fact', a: 6, b: 7, form: 'missing', hidden: 'b', product: 42, answer: 7 },
  factChoose: { ...base, itemId: 'f-6x7', step: 'fact-choose', game: 'fact', timerKey: 'fact', a: 6, b: 7, form: 'choose', product: 42, answer: 42, options: [42, 48, 36] },
  tower: { ...base, itemId: 'm-mul.3', game: 'tower', timerKey: 'vertical-mul', a: 123, b: 45, answer: 5535, floors: [], roof: [], digitsWritten: 9, regroupings: 3 },
  compareLeft: { ...base, itemId: 'm-cmp.3', game: 'compare', timerKey: 'frac-compare', left: { n: 3, d: 4 }, right: { n: 5, d: 8 }, answer: 'left', view: 'picture' },
  compareRight: { ...base, itemId: 'm-cmp.3', game: 'compare', timerKey: 'frac-compare', left: { n: 1, d: 3 }, right: { n: 2, d: 3 }, answer: 'right', view: 'symbols' },
  compareEqual: { ...base, itemId: 'm-cmp.3', game: 'compare', timerKey: 'frac-compare', left: { n: 1, d: 2 }, right: { n: 2, d: 4 }, answer: 'equal', view: 'symbols' },
  wellMixed: { ...base, itemId: 'm-fadd.3', game: 'well', timerKey: 'frac-add', a: { n: 5, d: 8 }, b: { n: 6, d: 8 }, sum: { n: 11, d: 8 }, form: 'mixed', reduce: false, expected: { whole: 1, n: 3, d: 8 }, fields: ['whole', 'n', 'd'] },
  wellFraction: { ...base, itemId: 'm-fadd.1', game: 'well', timerKey: 'frac-add', a: { n: 1, d: 8 }, b: { n: 2, d: 8 }, sum: { n: 3, d: 8 }, form: 'fraction', reduce: false, expected: { whole: 0, n: 3, d: 8 }, fields: ['n', 'd'] },
  wellWhole: { ...base, itemId: 'm-fadd.2', game: 'well', timerKey: 'frac-add', a: { n: 3, d: 8 }, b: { n: 5, d: 8 }, sum: { n: 8, d: 8 }, form: 'fraction-or-whole', reduce: true, expected: { whole: 1, n: 0, d: 8 }, fields: ['n', 'd'] },
} satisfies Record<string, MathExerciseSpec>;

/** Phase 2 specs (just enough for the host: its texts come from each game's meta). */
const p2 = (s: object): MathExerciseSpec => s as unknown as MathExerciseSpec;
const NUM = (answer: number) => ({ kind: 'number', key: 'k', answer });
const SPEC2 = {
  order: p2({ ...base, itemId: 'm-cmp.8', game: 'order', timerKey: 'frac-order', items: [{ n: 1, d: 2 }, { n: 1, d: 4 }, { n: 3, d: 4 }, { n: 1, d: 8 }], answer: [3, 1, 0, 2] }),
  rect: p2({ ...base, itemId: 'm-rect.1', game: 'rect', timerKey: 'area-perimeter', shape: 'rect', w: 6, h: 4, unit: 'm', grid: false, labels: [0, 1], given: {}, ask: 'area', parts: [NUM(24)] }),
  poly: p2({ ...base, itemId: 'm-poly.1', game: 'poly', timerKey: 'polygon', ask: 'diagonals-from', vertices: [], parts: [NUM(3)] }),
  ops: p2({ ...base, itemId: 'm-ops.1', game: 'ops', timerKey: 'order-ops', tokens: [], nodes: [], root: 0, answer: 14, mode: 'final' }),
  word: p2({ ...base, itemId: 'm-word.1', game: 'word', timerKey: 'word-problem', story: { template: 'W1', variant: 0, nums: [3, 4], names: [0] }, steps: [], answer: 12, unit: 'cards', parts: [] }),
  round: p2({ ...base, itemId: 'm-round.1', game: 'round', timerKey: 'rounding', n: 4567, places: [10], parts: [NUM(4570)] }),
} as const;

interface Fake {
  env: MathGameEnv;
  ui: { [K in keyof MathGameUi]: ReturnType<typeof vi.fn> } & MathGameUi;
  spec: MathExerciseSpec;
}

/** Fake games: one factory for every kind, recording the env so the test can drive it like a real game would. */
function fakeGames(): { games: MathGameRegistry; made: Fake[]; last(): Fake } {
  const made: Fake[] = [];
  const factory = (env: MathGameEnv, spec: MathExerciseSpec): MathGameUi => {
    const ui = {
      onKey: vi.fn(),
      autoAnswer: vi.fn((ok: boolean) => env.finish({ correct: ok, revealed: false })),
      solution: vi.fn(() => [{ testid: 'sol-1' }, { testid: 'sol-2' }]),
      wrongTap: vi.fn(() => ({ testid: 'wrong-1' })),
      dispose: vi.fn(),
    };
    made.push({ env, ui: ui as unknown as Fake['ui'], spec });
    return ui;
  };
  const games = Object.fromEntries(
    ['column', 'fact', 'tower', 'compare', 'well', 'order', 'table', 'rect', 'poly', 'ops', 'round', 'word'].map((k) => [k, factory]),
  ) as unknown as MathGameRegistry;
  return { games, made, last: () => made[made.length - 1]! };
}

let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  root = document.createElement('div');
  document.body.appendChild(root);
  session.bossFight = null;
  exerciseClosed();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
});

const q = <T extends HTMLElement = HTMLElement>(sel: string): T | null => root.querySelector<T>(sel);
const tid = <T extends HTMLElement = HTMLElement>(id: string): T | null => q<T>(`[data-testid="${id}"]`);

function start(ctx: AppCtx, spec: MathExerciseSpec, opts: Parameters<typeof runMathOverlay>[3], fake = fakeGames()) {
  let outcome: MathOutcome | null = null;
  const p = runMathOverlay(root, ctx, spec, opts, fake.games).then((o) => { outcome = o; return o; });
  return { fake, p, outcome: () => outcome };
}
const settle = async (ms = 1300) => { await vi.advanceTimersByTimeAsync(ms); };

describe('math overlay: shell', () => {
  it('renders one overlay per spec with the same test ids as the word overlay', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true, progress: { index: 1, total: 5 } });
    const o = tid('exercise')!;
    expect(o).not.toBeNull();
    expect(o.getAttribute('data-type')).toBe('column');
    expect(o.getAttribute('data-context')).toBe('mining');
    expect(o.getAttribute('data-item')).toBe('m-add.1');
    expect(o.getAttribute('role')).toBe('dialog');
    expect(o.getAttribute('aria-modal')).toBe('true');
    expect(tid('exercise-hearts')).not.toBeNull();
    expect(tid('exercise-progress')).not.toBeNull();
    expect(tid('exercise-context')?.textContent).toBe('כרייה');
    expect(tid('exercise-prompt')?.textContent?.length).toBeGreaterThan(2);
    expect(tid('exercise-stage')).not.toBeNull();
  });

  it('starts the game of the spec kind with the stage, the step and the shared ctx', () => {
    const ctx = makeCtx();
    const fake = fakeGames();
    start(ctx, SPEC.compareLeft, { context: 'mining', heartsAtStake: true }, fake);
    expect(fake.made).toHaveLength(1);
    const { env, spec } = fake.last();
    expect(spec).toBe(SPEC.compareLeft);
    expect(env.ctx).toBe(ctx);
    expect(env.step).toBe('guided');
    expect(root.contains(env.stage)).toBe(true);
  });

  it('gives the game a left-to-right stage inside the right-to-left screen', () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    expect(fake.last().env.stage.getAttribute('dir')).toBe('ltr');
  });

  it('has no focusable input, only Hebrew visible text and Latin-free labels', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    expect(root.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
    expect(/[A-Za-z]/.test(root.textContent ?? '')).toBe(false);
    root.querySelectorAll('[aria-label], [title], [alt], [placeholder]').forEach((el) => {
      for (const a of ['aria-label', 'title', 'alt', 'placeholder']) expect(/[A-Za-z]/.test(el.getAttribute(a) ?? '')).toBe(false);
    });
  });

  it.each(Object.entries(SPEC))('shows a Hebrew instruction for %s', (_name, spec) => {
    const ctx = makeCtx();
    start(ctx, spec, { context: 'mining', heartsAtStake: true });
    const text = tid('exercise-prompt')!.textContent ?? '';
    expect(text).toMatch(/[א-ת]/);
    expect(/[A-Za-z]/.test(text)).toBe(false);
  });

  it('has no hearts but a "nothing at stake" chip when hearts are not at stake', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.fact, { context: 'recovery', heartsAtStake: false });
    expect(tid('exercise-hearts')).toBeNull();
    expect(tid('no-hearts-chip')).not.toBeNull();
  });

  it('the warm-up context has a Hebrew chip and no creature', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.fact, { context: 'warmup', heartsAtStake: false });
    expect(tid('exercise-context')?.textContent).toBe('חימום');
    expect(tid('foe-boss')).toBeNull();
    expect(tid('foe-mob')).toBeNull();
  });

  it('a mob fight shows the creature; a timed one also shows the fuse icon', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.fact, { context: 'mob', heartsAtStake: true });
    expect(tid('foe-mob')).not.toBeNull();
    expect(tid('fast-mob-badge')).toBeNull();
  });

  it('a timed mob fight marks the creature as fast (🧨, Hebrew label)', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.fact, { context: 'mob', heartsAtStake: true, timer: { key: 'fact', limitMs: 20000 } });
    const badge = tid('fast-mob-badge')!;
    expect(badge).not.toBeNull();
    expect(badge.textContent).toContain('🧨');
    expect(badge.getAttribute('aria-label')).toMatch(/[א-ת]/);
  });

  it('a boss fight shows the boss of the island biome with its health', () => {
    const ctx = makeCtx();
    ctx.store.update((s) => { s.biomes = { unlocked: ['quarry'], current: 'quarry', bossesBeaten: [] }; });
    session.bossFight = { hits: 1, max: 4 };
    start(ctx, SPEC.column, { context: 'boss', heartsAtStake: true, timer: { key: 'vertical-add', limitMs: 45000 } });
    expect(tid('foe-boss')).not.toBeNull();
    expect(tid('boss-hp')?.getAttribute('data-left')).toBe('3');
    expect(tid('fast-mob-badge')).toBeNull();
  });

  it('the keypad exists but stays hidden until the game asks for it', () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    const kp = tid('math-keypad')!;
    expect(kp).not.toBeNull();
    expect(kp.hidden).toBe(true);
    fake.last().env.keypad(true);
    expect(kp.hidden).toBe(false);
    expect(tid('mkey-5')).not.toBeNull();
    fake.last().env.keypad(false);
    expect(kp.hidden).toBe(true);
  });

  it('shows every math context in Hebrew', async () => {
    const { G } = await import('../../../src/i18n/he-game');
    expect(G.exercise.context.warmup).toMatch(/[א-ת]/);
  });
});

describe('math overlay: keypad routing', () => {
  it('routes a real keypad tap to the game, with the key', () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.keypad(true);
    const seq: KeypadKey[] = ['3', '0', 'back', '7', 'ok'];
    for (const k of seq) tid(`mkey-${k}`)!.click();
    expect(fake.last().ui.onKey.mock.calls.map((c) => c[0])).toEqual(seq);
  });

  it('plays the key sound on every tap', () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.keypad(true);
    tid('mkey-1')!.click();
    tid('mkey-2')!.click();
    expect(ctx.__sfx.filter((s) => s === 'key')).toHaveLength(2);
  });

  it('ignores the keypad once the exercise is over', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    const f = fake.last();
    f.env.keypad(true);
    f.env.finish({ correct: true, revealed: false });
    tid('mkey-1')?.click();
    expect(f.ui.onKey).not.toHaveBeenCalled();
  });
});

describe('math overlay: the test bridge', () => {
  it('exposes the spec, the solving taps, a wrong tap and no fuse (untimed)', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    expect(currentExercise()).toBe(SPEC.column);
    expect(currentMathTaps()).toEqual([{ testid: 'sol-1' }, { testid: 'sol-2' }]);
    expect(currentWrongTap()).toEqual({ testid: 'wrong-1' });
    expect(currentFuse()).toBeNull();
  });

  it('exposes the live fuse when timed', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.column, { context: 'boss', heartsAtStake: true, timer: { key: 'vertical-add', limitMs: 45000 } });
    expect(currentFuse()).toEqual({ key: 'vertical-add', limitMs: 45000, elapsedMs: 0, paused: false, expired: false });
    ctx.__clock.advance(5000);
    expect(currentFuse()?.elapsedMs).toBe(5000);
  });

  it('answerCurrent goes through the game\'s own handlers (autoAnswer), never straight to finish', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    expect(answerCurrent(true)).toBe(true);
    expect(fake.last().ui.autoAnswer).toHaveBeenCalledWith(true);
    await settle();
    expect((await p).correct).toBe(true);
  });

  it('answerCurrent(false) reaches a wrong finish through the game', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.fact, { context: 'mining', heartsAtStake: true });
    answerCurrent(false);
    expect(fake.last().ui.autoAnswer).toHaveBeenCalledWith(false);
    await settle(100);
    tid('exercise-continue')!.click();
    await settle(300);
    expect((await p).correct).toBe(false);
  });

  it('answerCurrent after the end does nothing', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: false });
    answerCurrent(true);
    expect(fake.last().ui.autoAnswer).not.toHaveBeenCalled();
  });

  it('after the end there are no taps and no wrong tap to offer', () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: false });
    expect(currentMathTaps()).toEqual([]);
    expect(currentWrongTap()).toBeNull();
  });

  it('clears the bridge when the overlay closes', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: false });
    await settle();
    await p;
    expect(currentExercise()).toBeNull();
    expect(currentMathTaps()).toBeNull();
    expect(currentFuse()).toBeNull();
  });
});

describe('math overlay: entries, nudges, help', () => {
  it('a wrong entry is counted, plays a soft sound, shakes and costs no heart', () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    const { env } = fake.last();
    env.entry(false);
    env.entry(false);
    env.entry(false);
    expect(ctx.__sfx.filter((s) => s === 'wrong')).toHaveLength(3);
    expect(ctx.store.get().hearts).toBe(5);
    expect(tid('exercise-stage')!.classList.contains('mx-shake')).toBe(true);
  });

  it('a right entry is silent in the host (the game owns its reward sound) and counts nothing wrong', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    const { env } = fake.last();
    env.entry(true);
    env.entry(true);
    expect(ctx.__sfx).toEqual([]);
    env.finish({ correct: true, revealed: false });
    await settle();
    expect((await p).wrongEntries).toBe(0);
  });

  it('a wrong entry pauses the fuse for 600 ms of clock time, then it burns on', () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'boss', heartsAtStake: true, timer: { key: 'vertical-add', limitMs: 45000 } });
    ctx.__clock.advance(1000);
    fake.last().env.entry(false);
    expect(currentFuse()?.paused).toBe(true);
    ctx.__clock.advance(599, 1);
    expect(currentFuse()?.paused).toBe(true);
    ctx.__clock.advance(1, 1);
    expect(currentFuse()?.paused).toBe(false);
    ctx.__clock.advance(1000);
    expect(currentFuse()?.elapsedMs).toBe(2000);
  });

  it('a right entry does not pause the fuse', () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'boss', heartsAtStake: true, timer: { key: 'vertical-add', limitMs: 45000 } });
    fake.last().env.entry(true);
    expect(currentFuse()?.paused).toBe(false);
  });

  it('the wrong-entry shake delays a timeout by exactly 600 ms', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, { context: 'boss', heartsAtStake: true, timer: { key: 'vertical-add', limitMs: 2000 } });
    ctx.__clock.advance(1900, 1);
    fake.last().env.entry(false); // pause until +2500; 100 ms of fuse left
    ctx.__clock.advance(599, 1); // 2499
    expect(currentFuse()?.expired).toBe(false);
    ctx.__clock.advance(100, 1); // 2599
    expect(currentFuse()?.expired).toBe(false);
    ctx.__clock.advance(1, 1); // 2600
    expect(currentFuse()?.expired).toBe(true);
    await settle(100);
    tid('exercise-continue')!.click();
    await settle(300);
    const o = await p;
    expect(o.timedOut).toBe(true);
    expect(o.wrongEntries).toBe(1);
  });

  it('a nudge shows a message, uses no try, costs nothing and does not end the exercise', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.wellMixed, { context: 'mining', heartsAtStake: true });
    const { env } = fake.last();
    env.nudge('want-mixed');
    const msg = tid('math-nudge')!;
    expect(msg.textContent).toBe(MATH_OVERLAY.nudge['want-mixed']);
    expect(ctx.store.get().hearts).toBe(5);
    expect(ctx.__sfx).not.toContain('wrong');
    expect(tid('exercise-feedback')).toBeNull();
    env.finish({ correct: true, revealed: false });
    await settle();
    const o = await p;
    expect(o.correct).toBe(true);
    expect(o.wrongEntries).toBe(0);
  });

  it('a nudge does not pause the fuse and does not count as wrong', () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.wellMixed, { context: 'boss', heartsAtStake: true, timer: { key: 'frac-add', limitMs: 45000 } });
    fake.last().env.nudge('want-reduced');
    expect(currentFuse()?.paused).toBe(false);
  });

  it.each(['want-mixed', 'want-reduced', 'want-whole'] as const)('nudge %s has its own Hebrew message', (reason) => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.wellMixed, { context: 'mining', heartsAtStake: true });
    fake.last().env.nudge(reason);
    expect(tid('math-nudge')!.textContent).toMatch(/^כמעט!/);
  });

  it('the nudge message goes away by itself', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.wellMixed, { context: 'mining', heartsAtStake: true });
    fake.last().env.nudge('want-mixed');
    await settle(3500);
    expect(tid('math-nudge')).toBeNull();
  });

  it('a second nudge replaces the first (one message at a time)', () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.wellMixed, { context: 'mining', heartsAtStake: true });
    fake.last().env.nudge('want-mixed');
    fake.last().env.nudge('want-reduced');
    expect(root.querySelectorAll('[data-testid="math-nudge"]')).toHaveLength(1);
    expect(tid('math-nudge')!.textContent).toBe(MATH_OVERLAY.nudge['want-reduced']);
  });

  it('help marks the outcome, and a correct finish stays correct', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.helpOpened();
    fake.last().env.finish({ correct: true, revealed: false });
    await settle();
    const o = await p;
    expect(o.helpUsed).toBe(true);
    expect(o.correct).toBe(true);
  });

  it('help does not pause the fuse', () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'boss', heartsAtStake: true, timer: { key: 'vertical-add', limitMs: 45000 } });
    fake.last().env.helpOpened();
    expect(currentFuse()?.paused).toBe(false);
  });

  it('entries and nudges after the end are ignored', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    const { env } = fake.last();
    env.finish({ correct: true, revealed: false });
    env.entry(false);
    env.nudge('want-mixed');
    env.helpOpened();
    expect(ctx.__sfx.filter((s) => s === 'wrong')).toHaveLength(0);
    expect(tid('math-nudge')).toBeNull();
    await settle();
    const o = await p;
    expect(o.wrongEntries).toBe(0);
    expect(o.helpUsed).toBe(false);
  });
});

describe('math overlay: finishing', () => {
  it('a correct finish resolves a full outcome, keeps the hearts and closes by itself', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    ctx.__clock.advance(7300);
    fake.last().env.finish({ correct: true, revealed: false });
    expect(ctx.__sfx).toContain('correct');
    expect(tid('exercise')!.classList.contains('is-correct')).toBe(true);
    await settle();
    expect(await p).toEqual({
      spec: SPEC.column, correct: true, timeMs: 7300, timedOut: false,
      wrongEntries: 0, revealed: false, helpUsed: false, replayed: false,
    });
    expect(ctx.store.get().hearts).toBe(5);
    expect(root.querySelector('[data-testid="exercise"]')).toBeNull();
  });

  it('a tap on the overlay a moment later skips the celebration', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: false });
    await settle(400);
    expect(tid('exercise')).not.toBeNull();
    tid('exercise')!.click();
    await settle(300);
    expect((await p).correct).toBe(true);
    expect(root.querySelector('[data-testid="exercise"]')).toBeNull();
  });

  it('the click that belongs to the finishing tap does not skip the celebration', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: false });
    tid('exercise')!.click(); // the click event that follows the finishing tap
    await settle(200);
    tid('exercise')!.click();
    await settle(100);
    expect(root.querySelector('[data-testid="exercise"]:not(.ex-out)')).not.toBeNull();
    await settle(1300);
    expect((await p).correct).toBe(true);
    expect(root.querySelector('[data-testid="exercise"]')).toBeNull();
  });

  it('only the first finish counts', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    const { env } = fake.last();
    env.finish({ correct: true, revealed: false });
    env.finish({ correct: false, revealed: true });
    await settle();
    const o = await p;
    expect(o.correct).toBe(true);
    expect(o.revealed).toBe(false);
    expect(ctx.store.get().hearts).toBe(5);
  });

  it('a wrong finish costs exactly one heart, shows the right answer and waits for "continue"', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    const { env } = fake.last();
    env.entry(false);
    env.entry(false);
    env.finish({ correct: false, revealed: true, expected: '66666' });
    expect(ctx.store.get().hearts).toBe(4);
    expect(tid('exercise-expected')!.getAttribute('data-expected')).toBe('66666');
    expect(tid('heart-lost-note')).not.toBeNull();
    expect(tid('exercise')!.classList.contains('is-wrong')).toBe(true);
    expect(ctx.__sfx).toContain('wrong');
    await settle(2000);
    expect(root.querySelector('[data-testid="exercise"]')).not.toBeNull(); // still waiting
    tid('exercise-continue')!.click();
    await settle(300);
    const o = await p;
    expect(o).toMatchObject({ correct: false, timedOut: false, wrongEntries: 2, revealed: true });
    expect(ctx.store.get().hearts).toBe(4);
  });

  it('a heart is lost at most once per exercise, however many wrong things happen', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    const { env } = fake.last();
    for (let i = 0; i < 6; i += 1) env.entry(false);
    expect(ctx.store.get().hearts).toBe(5);
    env.finish({ correct: false, revealed: true });
    env.finish({ correct: false, revealed: true });
    ctx.__clock.advance(100000);
    expect(ctx.store.get().hearts).toBe(4);
  });

  it('with nothing at stake a wrong finish costs no heart and shows no heart note', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.fact, { context: 'recovery', heartsAtStake: false });
    fake.last().env.finish({ correct: false, revealed: false });
    expect(ctx.store.get().hearts).toBe(5);
    expect(tid('heart-lost-note')).toBeNull();
    tid('exercise-continue')!.click();
    await settle(300);
    expect((await p).correct).toBe(false);
  });

  it('a boss spark absorbs the heart loss: no heart lost, a note, and the miss still counts', async () => {
    const ctx = makeCtx();
    const absorb = vi.fn(() => true);
    const { fake, p } = start(ctx, SPEC.column, { context: 'boss', heartsAtStake: true, absorbHeartLoss: absorb });
    fake.last().env.finish({ correct: false, revealed: false });
    expect(absorb).toHaveBeenCalledTimes(1);
    expect(ctx.store.get().hearts).toBe(5);
    expect(tid('spark-note')).not.toBeNull();
    expect(tid('heart-lost-note')).toBeNull();
    tid('exercise-continue')!.click();
    await settle(300);
    expect((await p).correct).toBe(false);
  });

  it('when the spark is gone the heart goes', () => {
    const ctx = makeCtx();
    const absorb = vi.fn(() => false);
    const { fake } = start(ctx, SPEC.column, { context: 'boss', heartsAtStake: true, absorbHeartLoss: absorb });
    fake.last().env.finish({ correct: false, revealed: false });
    expect(absorb).toHaveBeenCalledTimes(1);
    expect(ctx.store.get().hearts).toBe(4);
  });

  it('never asks the spark on a correct finish or when hearts are not at stake', async () => {
    const ctx = makeCtx();
    const absorb = vi.fn(() => true);
    const a = start(ctx, SPEC.column, { context: 'boss', heartsAtStake: true, absorbHeartLoss: absorb });
    a.fake.last().env.finish({ correct: true, revealed: false });
    await settle();
    await a.p;
    const b = start(ctx, SPEC.column, { context: 'warmup', heartsAtStake: false, absorbHeartLoss: absorb });
    b.fake.last().env.finish({ correct: false, revealed: false });
    expect(absorb).not.toHaveBeenCalled();
  });

  it('never goes below zero hearts', () => {
    const ctx = makeCtx({ hearts: 0 });
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: false, revealed: false });
    expect(ctx.store.get().hearts).toBe(0);
  });

  it('shows the equation from the spec when the game gives no expected text', () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.fact, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: false, revealed: false });
    expect(tid('exercise-expected')!.getAttribute('data-expected')).toBe('7 × 6 = 42');
    expect(tid('exercise-expected')!.getAttribute('dir')).toBe('ltr');
  });

  it('the answer text is left-to-right even though the screen is right-to-left', () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.wellMixed, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: false, revealed: false });
    expect(tid('exercise-expected')!.getAttribute('dir')).toBe('ltr');
    expect(tid('exercise-expected')!.textContent).toBe('1 3/8');
  });

  it('measures time from the game clock (not the wall clock)', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.fact, { context: 'mining', heartsAtStake: true });
    await vi.advanceTimersByTimeAsync(9000); // real timers move; the game clock does not
    ctx.__clock.advance(2500);
    fake.last().env.finish({ correct: true, revealed: false });
    await settle();
    expect((await p).timeMs).toBe(2500);
  });

  it('disposes the game exactly once and stops the fuse when it closes', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, { context: 'boss', heartsAtStake: true, timer: { key: 'vertical-add', limitMs: 45000 } });
    fake.last().env.finish({ correct: true, revealed: false });
    await settle();
    await p;
    expect(fake.last().ui.dispose).toHaveBeenCalledTimes(1);
    expect(ctx.__clock.listeners).toBe(0);
  });

  it('locks the stage once it is over (late taps cannot reach the game)', () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    expect(tid('exercise-stage')!.classList.contains('is-locked')).toBe(false);
    fake.last().env.finish({ correct: true, revealed: false });
    expect(tid('exercise-stage')!.classList.contains('is-locked')).toBe(true);
  });

  it('the praise word is Hebrew', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: false });
    expect(/[A-Za-z]/.test(root.textContent ?? '')).toBe(false);
  });
});

describe('math overlay: the fuse', () => {
  const timed = { context: 'boss' as const, heartsAtStake: true, timer: { key: 'vertical-add' as const, limitMs: 45000 } };

  it('shows the fuse above the exercise only when timed', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    expect(tid('exercise-fuse')).toBeNull();
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    start(ctx, SPEC.column, timed);
    expect(tid('exercise-fuse')).not.toBeNull();
    expect(tid('exercise')!.classList.contains('is-timed')).toBe(true);
  });

  it('shows no numbers anywhere on the fuse', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.fact, { context: 'boss', heartsAtStake: true, timer: { key: 'fact', limitMs: 20000 } });
    ctx.__clock.advance(8000);
    expect(/[0-9]/.test(tid('exercise-fuse')!.textContent ?? '')).toBe(false);
  });

  it('a timeout is a regular miss: one heart, the answer shown, timedOut set, time = limit', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, timed);
    ctx.__clock.advance(44999, 1);
    expect(tid('exercise-feedback')).toBeNull();
    ctx.__clock.advance(1, 1);
    expect(ctx.__sfx).toContain('fuse-pop');
    expect(ctx.store.get().hearts).toBe(4);
    expect(tid('exercise-feedback')).not.toBeNull();
    expect(tid('timeout-note')).not.toBeNull();
    expect(tid('exercise-expected')!.getAttribute('data-expected')).toBe('12345 + 54321 = 66666');
    expect(fake.last().ui.dispose).not.toHaveBeenCalled();
    tid('exercise-continue')!.click();
    await settle(300);
    expect(await p).toEqual({
      spec: SPEC.column, correct: false, timeMs: 45000, timedOut: true,
      wrongEntries: 0, revealed: false, helpUsed: false, replayed: false,
    });
    expect(ctx.store.get().hearts).toBe(4);
  });

  it('the timeout time is the limit even when the clock jumped far past it', async () => {
    const ctx = makeCtx();
    const { p } = start(ctx, SPEC.column, timed);
    ctx.__clock.advance(600000, 600000);
    tid('exercise-continue')!.click();
    await settle(300);
    expect((await p).timeMs).toBe(45000);
  });

  it('after a timeout the game is locked: keys and finish are ignored, one heart total', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, timed);
    fake.last().env.keypad(true);
    ctx.__clock.advance(45000);
    tid('mkey-4')?.click();
    expect(fake.last().ui.onKey).not.toHaveBeenCalled();
    fake.last().env.finish({ correct: true, revealed: false });
    fake.last().env.entry(false);
    expect(ctx.store.get().hearts).toBe(4);
    expect(tid('exercise-stage')!.classList.contains('is-locked')).toBe(true);
    tid('exercise-continue')!.click();
    await settle(300);
    const o = await p;
    expect(o.correct).toBe(false);
    expect(o.wrongEntries).toBe(0);
  });

  it('a timeout with hearts not at stake costs no heart (warm-up)', async () => {
    const ctx = makeCtx();
    const { p } = start(ctx, SPEC.fact, { context: 'warmup', heartsAtStake: false, timer: { key: 'fact', limitMs: 20000 } });
    ctx.__clock.advance(20000);
    expect(ctx.store.get().hearts).toBe(5);
    tid('exercise-continue')!.click();
    await settle(300);
    expect((await p).timedOut).toBe(true);
  });

  it('a timeout honours the boss spark', async () => {
    const ctx = makeCtx();
    const absorb = vi.fn(() => true);
    const { p } = start(ctx, SPEC.column, { ...timed, absorbHeartLoss: absorb });
    ctx.__clock.advance(45000);
    expect(absorb).toHaveBeenCalledTimes(1);
    expect(ctx.store.get().hearts).toBe(5);
    expect(tid('spark-note')).not.toBeNull();
    tid('exercise-continue')!.click();
    await settle(300);
    await p;
  });

  it('finishing in time stops the fuse for good: no late timeout, no second heart', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, timed);
    ctx.__clock.advance(30000);
    fake.last().env.finish({ correct: true, revealed: false });
    ctx.__clock.advance(600000, 1000);
    await settle();
    const o = await p;
    expect(o.timedOut).toBe(false);
    expect(o.correct).toBe(true);
    expect(ctx.store.get().hearts).toBe(5);
    expect(ctx.__sfx).not.toContain('fuse-pop');
  });

  it('a wrong finish before the end also stops the fuse (no second miss from the same exercise)', () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, timed);
    fake.last().env.finish({ correct: false, revealed: true });
    ctx.__clock.advance(600000, 1000);
    expect(ctx.store.get().hearts).toBe(4);
    expect(ctx.__sfx.filter((s) => s === 'fuse-pop')).toHaveLength(0);
  });

  it('the fuse waits while the page is hidden', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.column, timed);
    ctx.__clock.advance(1000);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    ctx.__clock.advance(600000, 1000);
    expect(currentFuse()?.paused).toBe(true);
    expect(currentFuse()?.expired).toBe(false);
    expect(ctx.store.get().hearts).toBe(5);
  });

  it('plays the hiss once when the fuse is lit', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.column, timed);
    expect(ctx.__sfx.filter((s) => s === 'fuse-hiss')).toHaveLength(1);
    const ctx2 = makeCtx();
    start(ctx2, SPEC.column, { context: 'mining', heartsAtStake: true });
    expect(ctx2.__sfx).not.toContain('fuse-hiss');
  });

  it('timer null or absent means untimed', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.column, { context: 'boss', heartsAtStake: true, timer: null });
    expect(tid('exercise-fuse')).toBeNull();
    expect(currentFuse()).toBeNull();
    ctx.__clock.advance(10 * 60 * 1000, 1000);
    expect(tid('exercise-feedback')).toBeNull();
  });

  it('a fuse with a bad limit never crashes the exercise', () => {
    const ctx = makeCtx();
    expect(() => start(ctx, SPEC.column, { context: 'boss', heartsAtStake: true, timer: { key: 'vertical-add', limitMs: Number.NaN } })).not.toThrow();
  });
});

describe('math overlay: robustness', () => {
  it('a game that fails to start does not trap the child: a miss without a heart, the overlay is gone', async () => {
    const ctx = makeCtx();
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const games = {
      column: () => { throw new Error('boom'); }, fact: () => { throw new Error('boom'); }, tower: () => { throw new Error('boom'); },
      compare: () => { throw new Error('boom'); }, well: () => { throw new Error('boom'); },
    } as unknown as MathGameRegistry;
    const p = runMathOverlay(root, ctx, SPEC.column, { context: 'mining', heartsAtStake: true }, games);
    await settle(400);
    const o = await p;
    expect(o).toMatchObject({ correct: false, timedOut: false, wrongEntries: 0 });
    expect(ctx.store.get().hearts).toBe(5);
    expect(root.querySelector('[data-testid="exercise"]')).toBeNull();
    expect(currentExercise()).toBeNull();
    expect(err).toHaveBeenCalled();
  });

  it('a game that fails to start is marked as failed, so the flow can skip settling it (no mastery loss, no creature)', async () => {
    const ctx = makeCtx();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const games = {
      column: () => { throw new Error('boom'); }, fact: () => { throw new Error('boom'); }, tower: () => { throw new Error('boom'); },
      compare: () => { throw new Error('boom'); }, well: () => { throw new Error('boom'); },
    } as unknown as MathGameRegistry;
    const before = JSON.stringify(ctx.store.get());
    const o = await runMathOverlay(root, ctx, SPEC.column, { context: 'boss', heartsAtStake: true, timer: { key: 'vertical-add', limitMs: 20_000 } }, games);
    expect(mathGameFailed(o)).toBe(true);
    expect(o).toMatchObject({ correct: false, revealed: false, timedOut: false, helpUsed: false, wrongEntries: 0 });
    // the overlay itself changed nothing in the save: no heart, no pending miss, no progress
    expect(JSON.stringify(ctx.store.get())).toBe(before);
    expect(root.querySelector('[data-testid="exercise-fuse"]')).toBeNull();
  });

  it('a game that fails to start under every context is marked failed and costs no heart', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const games = { column: () => { throw new Error('boom'); } } as unknown as MathGameRegistry;
    for (const context of ['mining', 'boss', 'mob', 'quest', 'crafting', 'recovery'] as const) {
      const ctx = makeCtx();
      const o = await runMathOverlay(root, ctx, SPEC.column, { context, heartsAtStake: context !== 'recovery' }, games);
      expect(mathGameFailed(o), context).toBe(true);
      expect(ctx.store.get().hearts, context).toBe(5);
      expect(root.childElementCount, context).toBe(0);
    }
  });

  it('a normal miss, a timeout, a reveal and a win are never marked as failed', async () => {
    const cases = [
      { correct: true, revealed: false },
      { correct: false, revealed: false },
      { correct: false, revealed: true },
    ];
    for (const r of cases) {
      const ctx = makeCtx();
      const { p, fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
      fake.last().env.finish(r);
      await settle();
      tid('exercise-continue')?.click();
      await settle(300);
      const o = await p;
      expect(mathGameFailed(o), JSON.stringify(r)).toBe(false);
      expect('failed' in o, JSON.stringify(r)).toBe(false);
    }
    const ctx = makeCtx();
    const { p } = start(ctx, SPEC.column, { context: 'boss', heartsAtStake: true, timer: { key: 'vertical-add', limitMs: 45000 } });
    ctx.__clock.advance(45000, 1);
    tid('exercise-continue')!.click();
    await settle(300);
    const o = await p;
    expect(o.timedOut).toBe(true);
    expect(mathGameFailed(o)).toBe(false);
  });

  it('mathGameFailed is false for a plain outcome object from elsewhere (word bridge, tests)', () => {
    const plain = { spec: SPEC.column, correct: false, timeMs: 0, timedOut: false, wrongEntries: 0, revealed: false, helpUsed: false, replayed: false };
    expect(mathGameFailed(plain)).toBe(false);
  });

  it('a game whose dispose throws still lets the overlay close', async () => {
    const ctx = makeCtx();
    const fake = fakeGames();
    const { p } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true }, fake);
    fake.last().ui.dispose.mockImplementation(() => { throw new Error('x'); });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fake.last().env.finish({ correct: true, revealed: false });
    await settle();
    expect((await p).correct).toBe(true);
  });

  it('two exercises one after the other do not leak state', async () => {
    const ctx = makeCtx();
    const a = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    a.fake.last().env.entry(false);
    a.fake.last().env.helpOpened();
    a.fake.last().env.finish({ correct: true, revealed: false });
    await settle();
    await a.p;
    const b = start(ctx, SPEC.fact, { context: 'mining', heartsAtStake: true });
    b.fake.last().env.finish({ correct: true, revealed: false });
    await settle();
    expect(await b.p).toMatchObject({ wrongEntries: 0, helpUsed: false });
    expect(currentExercise()).toBeNull();
  });
});

describe('expectedText', () => {
  it('writes vertical sums as an equation, left to right', () => {
    expect(expectedText(SPEC.column)).toBe('12345 + 54321 = 66666');
    expect(expectedText(SPEC.columnSub)).toBe('100000 − 99999 = 1');
    expect(expectedText(SPEC.tower)).toBe('123 × 45 = 5535');
  });

  it('writes a fact as the whole fact, in the order it was shown, whatever form it was asked in', () => {
    expect(expectedText(SPEC.fact)).toBe('7 × 6 = 42');
    expect(expectedText(SPEC.factChoose)).toBe('6 × 7 = 42');
    expect(expectedText(SPEC.factMissing)).toBe('6 × 7 = 42');
  });

  it('names the bigger fraction, or says they are equal', () => {
    expect(expectedText(SPEC.compareLeft)).toBe('3/4');
    expect(expectedText(SPEC.compareRight)).toBe('2/3');
    expect(expectedText(SPEC.compareEqual)).toBe(MATH_OVERLAY.equalFractions);
  });

  it('writes the well answer in the asked form: mixed, fraction, whole', () => {
    expect(expectedText(SPEC.wellMixed)).toBe('1 3/8');
    expect(expectedText(SPEC.wellFraction)).toBe('3/8');
    expect(expectedText(SPEC.wellWhole)).toBe('1');
  });

  it('writes zero as 0', () => {
    expect(expectedText({ ...SPEC.wellFraction, expected: { whole: 0, n: 0, d: 8 } })).toBe('0');
  });

  it('never contains a Latin letter', () => {
    for (const spec of Object.values(SPEC)) expect(/[A-Za-z]/.test(expectedText(spec))).toBe(false);
  });
});

describe('overlay strings (src/i18n/math/overlay.ts)', () => {
  function strings(v: unknown, out: string[] = []): string[] {
    if (typeof v === 'string') out.push(v);
    else if (typeof v === 'function') { const r = (v as (...a: unknown[]) => unknown)(3, 5); if (typeof r === 'string') out.push(r); }
    else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
    else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out));
    return out;
  }

  it('are Hebrew only (digits and math signs allowed), non-empty', () => {
    const all = strings(MATH_OVERLAY);
    expect(all.length).toBeGreaterThan(15);
    expect(all.filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
    expect(all.filter((s) => s.trim() === '')).toEqual([]);
  });

  it('give every game kind an instruction', () => {
    for (const spec of Object.values(SPEC)) {
      const ctx = makeCtx();
      document.body.innerHTML = '';
      root = document.createElement('div');
      document.body.appendChild(root);
      start(ctx, spec, { context: 'mining', heartsAtStake: true });
      expect(tid('exercise-prompt')!.textContent).toMatch(/[א-ת]/);
    }
  });

  it('never put a spaced number expression in a string (it would render reversed in RTL)', () => {
    for (const s of strings(MATH_OVERLAY)) expect(/\d\s[+×−=/-]\s\d/.test(s)).toBe(false);
  });
});

describe('math overlay: the one-line feedback after a miss (U-HOST)', () => {
  const LINE = 'math-feedback-line';
  const wrongWith = async (spec: MathExerciseSpec, misconception?: Misconception, opts: Partial<Parameters<typeof runMathOverlay>[3]> = {}) => {
    const ctx = makeCtx();
    const run = start(ctx, spec, { context: 'mining', heartsAtStake: true, ...opts });
    run.fake.last().env.finish({ correct: false, revealed: false, ...(misconception ? { misconception } : {}) });
    return { ctx, ...run };
  };

  it('shows the kind line of the misconception after a miss, inside the feedback panel', async () => {
    await wrongWith(SPEC2.rect, 'area-perimeter-swap');
    const line = tid(LINE)!;
    expect(line).not.toBeNull();
    expect(line.textContent).toBe(MATH_FEEDBACK['area-perimeter-swap']);
    expect(tid('exercise-feedback')!.contains(line)).toBe(true);
    expect(tid('exercise-stage')!.contains(line)).toBe(false);
  });

  it('shows exactly one line, between the right answer and the continue button', async () => {
    await wrongWith(SPEC.column, 'wrong-operation');
    expect(root.querySelectorAll(`[data-testid="${LINE}"]`).length).toBe(1);
    const panel = tid('exercise-feedback')!;
    const kids = [...panel.children];
    const iExp = kids.indexOf(tid('exercise-expected')!);
    const iLine = kids.indexOf(tid(LINE)!);
    const iBtn = kids.findIndex((k) => k.contains(tid('exercise-continue')));
    expect(iLine).toBeGreaterThan(iExp);
    expect(iLine).toBeLessThan(iBtn);
  });

  it('shows no line after a miss without a misconception', async () => {
    await wrongWith(SPEC.column);
    expect(tid('exercise-feedback')).not.toBeNull();
    expect(tid(LINE)).toBeNull();
  });

  it('shows no line for a misconception that has no line of its own (the phase 1 tags)', async () => {
    for (const m of ['forgot-carry', 'smaller-from-larger', 'misaligned', 'forgot-placeholder', 'bigger-denominator-bigger', 'added-denominators', 'other'] as const) {
      expect(MATH_FEEDBACK[m], m).toBeUndefined();
      document.body.innerHTML = '';
      root = document.createElement('div');
      document.body.appendChild(root);
      await wrongWith(SPEC.column, m);
      expect(tid(LINE), m).toBeNull();
    }
  });

  it('never shows a line after a right answer', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: false, misconception: 'wrong-operation' });
    expect(tid(LINE)).toBeNull();
    expect(tid('exercise-feedback')).toBeNull();
    await settle();
    expect((await p).correct).toBe(true);
  });

  it('never shows a line on a nudge, and a nudge does not end the exercise', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.wellMixed, { context: 'mining', heartsAtStake: true });
    fake.last().env.nudge('want-mixed');
    fake.last().env.nudge('want-unit');
    expect(tid('math-nudge')).not.toBeNull();
    expect(tid(LINE)).toBeNull();
    expect(root.textContent).not.toContain(MATH_FEEDBACK['wrong-operation']!);
    expect(tid('exercise-feedback')).toBeNull();
    expect(ctx.store.get().hearts).toBe(5);
  });

  it('a nudge before the miss leaves no trace: the line is the miss\'s own', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.wellMixed, { context: 'mining', heartsAtStake: true });
    fake.last().env.nudge('want-mixed');
    fake.last().env.finish({ correct: false, revealed: false });
    expect(tid(LINE)).toBeNull();
  });

  it('shows no line after a timeout, even if the game had a misconception in mind', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.fact, { context: 'mining', heartsAtStake: true, timer: { limitMs: 4000, key: 'fact' } as never });
    fake.last().env.nudge('want-whole');
    ctx.__clock.advance(4200);
    await settle(10);
    expect(tid('exercise-feedback')!.getAttribute('data-reason')).toBe('timeout');
    expect(tid(LINE)).toBeNull();
  });

  it('shows the line for a revealed miss too (the child was helped to the end and still missed)', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC2.poly, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: false, revealed: true, misconception: 'counted-all' });
    expect(tid(LINE)!.textContent).toBe(MATH_FEEDBACK['counted-all']);
  });

  it('only the first finish counts: a later finish cannot change the line', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: false, revealed: false, misconception: 'wrong-operation' });
    fake.last().env.finish({ correct: false, revealed: false, misconception: 'zero-times' });
    expect(tid(LINE)!.textContent).toBe(MATH_FEEDBACK['wrong-operation']);
  });

  it('works with hearts not at stake, in a boss fight and in the warm-up, next to the other notes', async () => {
    await wrongWith(SPEC.column, 'zero-times', { context: 'warmup', heartsAtStake: false });
    expect(tid(LINE)!.textContent).toBe(MATH_FEEDBACK['zero-times']);
    expect(tid('heart-lost-note')).toBeNull();
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    session.bossFight = { hits: 0, max: 4 };
    await wrongWith(SPEC.column, 'zero-times', { context: 'boss', heartsAtStake: true, absorbHeartLoss: () => true });
    expect(tid(LINE)!.textContent).toBe(MATH_FEEDBACK['zero-times']);
    expect(tid('spark-note')).not.toBeNull();
  });

  it('the line is plain text: no focus target, no Latin letters, no label', async () => {
    await wrongWith(SPEC.column, 'wrong-operation');
    const line = tid(LINE)!;
    expect(line.querySelector('button, a, input, [tabindex]')).toBeNull();
    expect(line.hasAttribute('tabindex')).toBe(false);
    expect(/[A-Za-z]/.test(line.textContent ?? '')).toBe(false);
  });

  it('does not leak into the next exercise of the round', async () => {
    const ctx = makeCtx();
    const a = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    a.fake.last().env.finish({ correct: false, revealed: false, misconception: 'wrong-operation' });
    tid('exercise-continue')!.click();
    await settle(300);
    expect(tid('exercise')).toBeNull();
    const b = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    b.fake.last().env.finish({ correct: false, revealed: false });
    expect(tid(LINE)).toBeNull();
  });

  it.each(Object.keys(MATH_FEEDBACK) as Misconception[])('renders the line of %s', async (m) => {
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    await wrongWith(SPEC.column, m);
    expect(tid(LINE)!.textContent).toBe(MATH_FEEDBACK[m]);
    expect(/[A-Za-z]/.test(root.textContent ?? '')).toBe(false);
  });
});

describe('math overlay: the phase 2 games run in the host', () => {
  it.each(Object.entries(SPEC2))('%s starts, shows a Hebrew instruction and the answer of its own meta after a miss', async (_k, spec) => {
    const ctx = makeCtx();
    const { fake } = start(ctx, spec, { context: 'mining', heartsAtStake: true });
    expect(tid('exercise')!.getAttribute('data-type')).toBe(spec.game);
    expect(tid('exercise-prompt')!.textContent).toMatch(/[א-ת]/);
    fake.last().env.finish({ correct: false, revealed: false });
    expect(tid('exercise-expected')!.getAttribute('data-expected')).toBe(expectedText(spec));
    expect(/[A-Za-z]/.test(root.textContent ?? '')).toBe(false);
  });
});
