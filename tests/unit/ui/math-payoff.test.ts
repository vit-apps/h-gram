// @vitest-environment happy-dom
/**
 * The payoff of a math exercise (review round 1): one celebration at a time, praise in the free band above the
 * board, a scene strip above the board, answer blocks that collapse into drops flying to the bag, and a boss
 * that is big, shows its hit blocks and reacts to every answer.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx, GameClock } from '../../../src/app/contracts';
import { exerciseClosed } from '../../../src/app/exercise-bridge';
import { createStore } from '../../../src/app/store';
import { createRng } from '../../../src/core/rng';
import { createInitialState } from '../../../src/core/state';
import type { MathExerciseSpec, MathOutcome } from '../../../src/core/types';
import { MATH_OVERLAY } from '../../../src/i18n/math/overlay';
import { runMathOverlay, skipsGenericPraise } from '../../../src/ui/screens/math/overlay';
import type { MathGameEnv, MathGameRegistry, MathGameUi } from '../../../src/ui/screens/math/game-api';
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
  session.mathBag = 0;
  exerciseClosed();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

const q = <T extends HTMLElement = HTMLElement>(sel: string): T | null => root.querySelector<T>(sel);
const tid = <T extends HTMLElement = HTMLElement>(id: string): T | null => q<T>(`[data-testid="${id}"]`);

function start(ctx: AppCtx, spec: MathExerciseSpec, opts: Parameters<typeof runMathOverlay>[3], fake = fakeGames()) {
  let outcome: MathOutcome | null = null;
  const p = runMathOverlay(root, ctx, spec, opts, fake.games).then((o) => { outcome = o; return o; });
  return { fake, p, outcome: () => outcome };
}
const settle = async (ms = 1300) => { await vi.advanceTimersByTimeAsync(ms); };

const SCENE_GAMES = ['column', 'tower', 'compare', 'well'] as const;

describe('skipsGenericPraise: one celebration at a time', () => {
  it('a well whose sum reaches a whole (full or overflowing) celebrates by itself', () => {
    expect(skipsGenericPraise(SPEC.wellMixed)).toBe(true);
    expect(skipsGenericPraise(SPEC.wellWhole)).toBe(true);
  });
  it('a well below one, and every other game, gets the normal praise', () => {
    expect(skipsGenericPraise(SPEC.wellFraction)).toBe(false);
    for (const s of [SPEC.column, SPEC.tower, SPEC.fact, SPEC.compareLeft, SPEC.compareEqual]) expect(skipsGenericPraise(s)).toBe(false);
  });
});

describe('praise: a free band above the board, readable', () => {
  it('lives in the head (with the instruction), never inside the stage or loose on the overlay', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.tower, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: false });
    const praise = tid('exercise-praise')!;
    expect(praise).not.toBeNull();
    expect(praise.textContent).toMatch(/[א-ת]/);
    expect(tid('exercise-head')!.contains(praise)).toBe(true);
    expect(tid('exercise-stage')!.contains(praise)).toBe(false);
    expect(q('.ex-overlay > .float-word')).toBeNull();
    await settle();
  });

  it('is hidden-instruction + shown-praise while celebrating, and drawn solid (no fade class)', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: false });
    expect(tid('exercise-head')!.classList.contains('is-praising')).toBe(true);
    expect(tid('exercise-praise')!.classList.contains('mx-praise')).toBe(true);
    await settle();
  });

  it('a well that overflows shows no generic praise (its own label is the celebration)', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.wellMixed, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: false });
    expect(tid('exercise-praise')).toBeNull();
    expect(tid('exercise-head')!.classList.contains('is-praising')).toBe(false);
    await settle();
  });

  it('a well below one still praises', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.wellFraction, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: false });
    expect(tid('exercise-praise')).not.toBeNull();
    await settle();
  });

  it('a miss shows no praise', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: false, revealed: false });
    expect(tid('exercise-praise')).toBeNull();
    await settle(100);
  });

  it('a boss hit shows the boss cheer in the same slot', async () => {
    const ctx = makeCtx({ biome: 'quarry' });
    session.bossFight = { hits: 0, max: 4 };
    const { fake } = start(ctx, SPEC.column, { context: 'boss', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: false });
    expect(tid('exercise-head')!.contains(tid('exercise-praise'))).toBe(true);
    await settle();
  });
});

describe('scene: the empty top band becomes a place', () => {
  it.each(SCENE_GAMES)('%s has a scene strip right above the stage', (game) => {
    const ctx = makeCtx();
    const spec = ({ column: SPEC.column, tower: SPEC.tower, compare: SPEC.compareLeft, well: SPEC.wellFraction })[game];
    start(ctx, spec, { context: 'mining', heartsAtStake: true });
    const scene = tid('exercise-scene')!;
    expect(scene).not.toBeNull();
    expect(scene.getAttribute('data-scene')).toBe(game);
    expect(scene.getAttribute('aria-hidden')).toBe('true');
    expect(scene.nextElementSibling).toBe(tid('exercise-stage'));
  });

  it('the minecart facts have no extra scene: the track is the scene', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.fact, { context: 'mining', heartsAtStake: true });
    expect(tid('exercise-scene')).toBeNull();
  });

  it('the scene reacts to a right answer (the quarry wall cracks, the sky brightens)', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    expect(tid('exercise-scene')!.classList.contains('is-cleared')).toBe(false);
    fake.last().env.finish({ correct: true, revealed: false });
    expect(tid('exercise-scene')!.classList.contains('is-cleared')).toBe(true);
    await settle();
  });

  it('the tower scene holds a roof with a lowered flag; a right answer drops the roof and raises the flag', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.tower, { context: 'mining', heartsAtStake: true });
    const crown = tid('tower-crown')!;
    expect(crown).not.toBeNull();
    expect(tid('exercise-scene')!.contains(crown)).toBe(true);
    expect(tid('exercise-stage')!.contains(crown)).toBe(false);
    expect(tid('tower-flag')!.dataset.state).toBe('down');
    fake.last().env.finish({ correct: true, revealed: false });
    expect(tid('tower-flag')!.dataset.state).toBe('up');
    expect(tid('exercise-scene')!.classList.contains('is-cleared')).toBe(true);
    await settle();
  });

  it('a missed tower keeps the flag down and the roof up in the sky', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.tower, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: false, revealed: false });
    expect(tid('tower-flag')!.dataset.state).toBe('down');
    await settle(100);
  });

  it('only the tower has a roof in its scene', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    expect(tid('tower-crown')).toBeNull();
  });

  it('the flag and the roof drop are drawn by the overlay stylesheet (the flag is hidden until it is raised)', () => {
    const css = readFileSync('src/ui/screens/math/overlay.css', 'utf8');
    expect(css).toMatch(/\.sc-flag\[data-state="up"\]\s*\{[^}]*block-size:\s*26px/);
    expect(css).toMatch(/\.sc-flag\s*\{[^}]*block-size:\s*0/);
    expect(css).toMatch(/@keyframes mx-roof-drop/);
  });

  it('the scene does not react to a miss', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: false, revealed: false });
    expect(tid('exercise-scene')!.classList.contains('is-cleared')).toBe(false);
    await settle(100);
  });

  it('the scene is pure decoration: no text, no label, no focusable thing', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.tower, { context: 'mining', heartsAtStake: true });
    const scene = tid('exercise-scene')!;
    expect(scene.textContent).toBe('');
    expect(scene.querySelector('[aria-label], [title], button, a, [tabindex]')).toBeNull();
  });
});

describe('scene strips of the phase 2 games (U-HOST)', () => {
  const CASES = [
    ['order', 'falls'], ['rect', 'farm'], ['poly', 'temple'], ['ops', 'village'], ['word', 'village'], ['round', 'tower'],
  ] as const;
  const css = readFileSync('src/ui/screens/math/overlay.css', 'utf8');

  it.each(CASES)('%s plays in the %s scene, right above the stage', (game, scene) => {
    start(makeCtx(), SPEC2[game], { context: 'mining', heartsAtStake: true });
    const el = tid('exercise-scene')!;
    expect(el).not.toBeNull();
    expect(el.getAttribute('data-scene')).toBe(scene);
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.nextElementSibling).toBe(tid('exercise-stage'));
  });

  it('the multiplication table has no scene strip (the game draws its own)', () => {
    const spec = { ...base, itemId: 'm-table.1', game: 'table', timerKey: 'table', form: 'row', rows: [3], cols: [1, 2, 3], blanks: [[3, 2]], answers: [6] } as unknown as MathExerciseSpec;
    start(makeCtx(), spec, { context: 'mining', heartsAtStake: true });
    expect(tid('exercise-scene')).toBeNull();
  });

  it.each(['falls', 'farm', 'temple', 'village'] as const)('the %s strip is pure decoration with its four layers', (scene) => {
    const game = ({ falls: 'order', farm: 'rect', temple: 'poly', village: 'ops' } as const)[scene];
    start(makeCtx(), SPEC2[game], { context: 'mining', heartsAtStake: true });
    const el = tid('exercise-scene')!;
    expect(el.textContent).toBe('');
    expect(el.querySelector('[aria-label], [title], button, a, input, [tabindex]')).toBeNull();
    for (const c of ['sc-a', 'sc-b', 'sc-c', 'sc-d']) expect(el.querySelector(`.${c}`), c).not.toBeNull();
    expect(el.querySelector('.sc-crown')).toBeNull();
  });

  it.each(CASES)('%s: the scene reacts to a right answer and not to a miss', async (game) => {
    const a = start(makeCtx(), SPEC2[game], { context: 'mining', heartsAtStake: true });
    a.fake.last().env.finish({ correct: false, revealed: false });
    expect(tid('exercise-scene')!.classList.contains('is-cleared')).toBe(false);
    await settle(100);
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    const b = start(makeCtx(), SPEC2[game], { context: 'mining', heartsAtStake: true });
    b.fake.last().env.finish({ correct: true, revealed: false });
    expect(tid('exercise-scene')!.classList.contains('is-cleared')).toBe(true);
    await settle();
  });

  it('a boss fight shows the big boss, not a scene, for the phase 2 games too', () => {
    session.bossFight = { hits: 0, max: 4 };
    start(makeCtx(), SPEC2.rect, { context: 'boss', heartsAtStake: true });
    expect(tid('exercise-scene')).toBeNull();
  });

  it.each(['falls', 'farm', 'temple', 'village'] as const)('the stylesheet draws the %s strip: all four layers, a reaction to a right answer, its own look instead of the sky', (scene) => {
    const sel = `.mx-scene[data-scene="${scene}"]`;
    const has = (re: RegExp) => expect(css, String(re)).toMatch(re);
    const esc = sel.replace(/[.[\]"]/g, '\\$&');
    has(new RegExp(`${esc}\\s*\\{[^}]*background`));
    for (const layer of ['sc-a', 'sc-b', 'sc-c', 'sc-d']) has(new RegExp(`${esc}\\s+\\.${layer}[^{]*\\{`));
    has(new RegExp(`${esc}\\.is-cleared`));
    // the generic cloud (box-shadow puffs) must not leak into the new places
    has(new RegExp(`${esc}\\s+\\.sc-a[^{]*\\{[^}]*box-shadow`));
  });

  it('every animation the new strips use stops for reduced motion', () => {
    const calm = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(calm).toMatch(/\.mx-scene::before/);
    expect(calm).toMatch(/\.mx-scene::after/);
    expect(calm).toMatch(/\.mx-scene > i/);
  });

  it('the stylesheet uses logical properties only and no text of its own', () => {
    expect(css).not.toMatch(/(^|[\s;{])(margin|padding|border)-(left|right)\s*:/m);
    expect(css).not.toMatch(/(^|[\s;{])(left|right)\s*:/m);
    expect(css).not.toMatch(/text-align\s*:\s*(left|right)/);
    for (const m of css.matchAll(/(?<![-\w])content\s*:\s*([^;]+);/g)) expect(m[1]!.trim()).toBe('""');
  });

  it('keeps Latin letters out of the phase 2 strips and their miss panel', async () => {
    for (const game of ['order', 'rect', 'poly', 'ops', 'word'] as const) {
      document.body.innerHTML = '';
      root = document.createElement('div');
      document.body.appendChild(root);
      const { fake } = start(makeCtx(), SPEC2[game], { context: 'mining', heartsAtStake: true });
      fake.last().env.finish({ correct: false, revealed: false, misconception: 'wrong-operation' });
      expect(/[A-Za-z]/.test(root.textContent ?? '')).toBe(false);
      root.querySelectorAll('[aria-label], [title], [alt]').forEach((el) => {
        for (const a of ['aria-label', 'title', 'alt']) expect(/[A-Za-z]/.test(el.getAttribute(a) ?? '')).toBe(false);
      });
    }
  });
});

describe('the bag: the answer collapses into drops that fly to it', () => {
  it('the bag is on the top bar, empty at the start of a round', () => {
    const ctx = makeCtx();
    session.mathBag = 0;
    start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    const bag = tid('exercise-bag')!;
    expect(bag).not.toBeNull();
    expect(tid('exercise-top')!.contains(bag)).toBe(true);
    expect(bag.getAttribute('data-count')).toBe('0');
    expect(bag.getAttribute('aria-label')).toMatch(/[א-ת]/);
  });

  it('the bag chip does not borrow the inventory screen\'s column-layout class', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    expect(tid('exercise-bag')!.classList.contains('bag')).toBe(false);
    expect(tid('exercise-bag')!.classList.contains('mx-bag')).toBe(true);
  });

  it('a right answer flies 3 or 4 drops, and the count bumps when they arrive', async () => {
    const ctx = makeCtx();
    session.mathBag = 0;
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: false });
    const drops = root.querySelectorAll('[data-testid="bag-drop"]');
    expect(drops.length).toBeGreaterThanOrEqual(3);
    expect(drops.length).toBeLessThanOrEqual(4);
    expect(tid('exercise-bag')!.getAttribute('data-count')).toBe('0');
    await vi.advanceTimersByTimeAsync(900);
    expect(tid('exercise-bag')!.getAttribute('data-count')).toBe('1');
    expect(tid('exercise-bag')!.classList.contains('is-bumped')).toBe(true);
    expect(ctx.__sfx).toContain('pickup');
    await settle();
  });

  it('the stage blocks collapse while the drops leave', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.tower, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: false });
    await vi.advanceTimersByTimeAsync(400);
    expect(tid('exercise-stage')!.classList.contains('is-collapsing')).toBe(true);
    await settle();
  });

  it('the count survives to the next exercise of the round', async () => {
    const ctx = makeCtx();
    session.mathBag = 0;
    const first = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true, progress: { index: 0, total: 5 } });
    first.fake.last().env.finish({ correct: true, revealed: false });
    await settle();
    await first.p;
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true, progress: { index: 1, total: 5 } });
    expect(tid('exercise-bag')!.getAttribute('data-count')).toBe('1');
  });

  it('a new round starts with an empty bag (the first exercise resets it)', () => {
    const ctx = makeCtx();
    session.mathBag = 4;
    start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true, progress: { index: 0, total: 5 } });
    expect(tid('exercise-bag')!.getAttribute('data-count')).toBe('0');
    expect(session.mathBag).toBe(0);
  });

  it('a skipped celebration still counts the answer', async () => {
    const ctx = makeCtx();
    session.mathBag = 0;
    const first = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    first.fake.last().env.finish({ correct: true, revealed: false });
    await vi.advanceTimersByTimeAsync(400);
    tid('exercise')!.click();
    await settle(400);
    expect(session.mathBag).toBe(1);
  });

  it('a miss flies nothing and keeps the count', async () => {
    const ctx = makeCtx();
    session.mathBag = 2;
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true, progress: { index: 2, total: 5 } });
    fake.last().env.finish({ correct: false, revealed: false });
    expect(root.querySelectorAll('[data-testid="bag-drop"]')).toHaveLength(0);
    await settle(100);
    expect(session.mathBag).toBe(2);
  });

  it('a revealed (helped to the end) right answer still counts', async () => {
    const ctx = makeCtx();
    session.mathBag = 0;
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: true });
    await settle();
    expect(session.mathBag).toBe(1);
  });

  it('drops are removed when the overlay closes (nothing left behind)', async () => {
    const ctx = makeCtx();
    const { fake } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: false });
    await settle(2000);
    expect(root.querySelectorAll('[data-testid="bag-drop"]')).toHaveLength(0);
  });
});

describe('boss fight: a big boss with hit blocks that reacts', () => {
  const bossOpts = { context: 'boss', heartsAtStake: true, timer: { key: 'vertical-add', limitMs: 45000 } } as const;
  const setup = (hits = 0) => {
    const ctx = makeCtx({ biome: 'quarry' });
    session.bossFight = { hits, max: 4 };
    return ctx;
  };

  it('is the big layout: boss art in the foe area, 4 hit blocks under it', () => {
    const ctx = setup();
    start(ctx, SPEC.column, bossOpts);
    expect(tid('exercise')!.classList.contains('ex-boss')).toBe(true);
    expect(tid('foe-boss')!.classList.contains('foe-lg')).toBe(true);
    expect(tid('boss-hp')!.querySelectorAll('.hp-seg')).toHaveLength(4);
    expect(tid('boss-hp')!.getAttribute('data-left')).toBe('4');
    expect(tid('exercise-scene')).toBeNull();
  });

  it('shows the blocks left from the fight so far', () => {
    const ctx = setup(3);
    start(ctx, SPEC.column, bossOpts);
    expect(tid('boss-hp')!.getAttribute('data-left')).toBe('1');
    expect(tid('boss-hp')!.querySelectorAll('.hp-seg-off')).toHaveLength(3);
  });

  it('shows all four blocks even when the fight state was not set (a test-hook boss)', () => {
    const ctx = makeCtx({ biome: 'quarry' });
    session.bossFight = null;
    start(ctx, SPEC.column, bossOpts);
    expect(tid('boss-hp')!.getAttribute('data-left')).toBe('4');
  });

  it('a right answer cracks one block with chips and the boss flinches', async () => {
    const ctx = setup(1);
    const { fake } = start(ctx, SPEC.column, bossOpts);
    fake.last().env.finish({ correct: true, revealed: false });
    expect(tid('boss-hp')!.getAttribute('data-left')).toBe('2');
    expect(tid('boss-hp')!.querySelectorAll('.hp-seg-break')).toHaveLength(1);
    expect(tid('foe-boss')!.querySelector('.foe-art')!.classList.contains('foe-hit')).toBe(true);
    expect(ctx.__sfx).toContain('correct');
    await vi.advanceTimersByTimeAsync(300);
    expect(ctx.__sfx).toContain('break');
    await settle();
  });

  it('the miss makes the boss laugh (bob and a laugh bubble), the blocks stay', async () => {
    const ctx = setup(1);
    const { fake } = start(ctx, SPEC.column, bossOpts);
    fake.last().env.finish({ correct: false, revealed: false });
    expect(tid('boss-hp')!.getAttribute('data-left')).toBe('3');
    expect(tid('foe-boss')!.querySelector('.foe-art')!.classList.contains('foe-laugh')).toBe(true);
    expect(tid('boss-laugh')!.textContent).toBe(MATH_OVERLAY.boss.laugh);
    await settle(100);
  });

  it('a timeout also makes the boss laugh', async () => {
    const ctx = setup();
    start(ctx, SPEC.column, bossOpts);
    ctx.__clock.advance(46_000);
    expect(tid('foe-boss')!.querySelector('.foe-art')!.classList.contains('foe-laugh')).toBe(true);
    await settle(100);
  });

  it('the boss has an accessible name and the blocks a Hebrew count', () => {
    const ctx = setup(2);
    start(ctx, SPEC.column, bossOpts);
    expect(tid('boss-hp')!.getAttribute('aria-label')).toMatch(/[א-ת]/);
    expect(tid('foe-boss')!.querySelector('[role="img"]')!.getAttribute('aria-label')).toMatch(/[א-ת]/);
  });

  it('a mob fight keeps the small creature (no big boss layout, no blocks)', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.fact, { context: 'mob', heartsAtStake: true });
    expect(tid('exercise')!.classList.contains('ex-boss')).toBe(false);
    expect(tid('boss-hp')).toBeNull();
    expect(tid('foe-mob')!.classList.contains('foe-lg')).toBe(false);
  });
});

describe('boss warm-up: the boss waits small in the corner', () => {
  it('shows the boss and "warm-up 1/2", no blocks and no big layout', () => {
    const ctx = makeCtx({ biome: 'quarry' });
    start(ctx, SPEC.fact, { context: 'warmup', heartsAtStake: false, progress: { index: 0, total: 2 } });
    expect(tid('warmup-boss')).not.toBeNull();
    expect(tid('warmup-label')!.textContent).toBe(MATH_OVERLAY.boss.warmup(1, 2));
    expect(tid('warmup-label')!.textContent).toMatch(/[א-ת]/);
    expect(tid('boss-hp')).toBeNull();
    expect(tid('exercise')!.classList.contains('ex-boss')).toBe(false);
  });

  it('counts on: the second warm-up says 2/2', () => {
    const ctx = makeCtx({ biome: 'quarry' });
    start(ctx, SPEC.fact, { context: 'warmup', heartsAtStake: false, progress: { index: 1, total: 2 } });
    expect(tid('warmup-label')!.textContent).toBe(MATH_OVERLAY.boss.warmup(2, 2));
  });

  it('the boss reacts to the warm-up answer too (hit on right, laugh on a miss)', async () => {
    const ctx = makeCtx({ biome: 'quarry' });
    const a = start(ctx, SPEC.fact, { context: 'warmup', heartsAtStake: false, progress: { index: 0, total: 2 } });
    a.fake.last().env.finish({ correct: true, revealed: false });
    expect(tid('warmup-boss')!.classList.contains('foe-hit')).toBe(true);
    await settle();
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    const b = start(ctx, SPEC.fact, { context: 'warmup', heartsAtStake: false, progress: { index: 1, total: 2 } });
    b.fake.last().env.finish({ correct: false, revealed: false });
    expect(tid('warmup-boss')!.classList.contains('foe-laugh')).toBe(true);
    await settle(100);
  });

  it('other contexts have no warm-up boss', () => {
    const ctx = makeCtx();
    start(ctx, SPEC.fact, { context: 'mining', heartsAtStake: true });
    expect(tid('warmup-boss')).toBeNull();
  });
});

describe('overall', () => {
  it('the happy ending still resolves after the same time and never leaves loose praise or drops', async () => {
    const ctx = makeCtx();
    const { fake, p } = start(ctx, SPEC.column, { context: 'mining', heartsAtStake: true });
    fake.last().env.finish({ correct: true, revealed: false });
    await settle(1300);
    expect((await p).correct).toBe(true);
    expect(root.querySelector('.float-word')).toBeNull();
  });

  it('keeps Latin letters out of everything the new parts add', async () => {
    const ctx = makeCtx({ biome: 'quarry' });
    session.bossFight = { hits: 0, max: 4 };
    const { fake } = start(ctx, SPEC.column, { context: 'boss', heartsAtStake: true });
    fake.last().env.finish({ correct: false, revealed: false });
    expect(/[A-Za-z]/.test(root.textContent ?? '')).toBe(false);
    root.querySelectorAll('[aria-label], [title], [alt]').forEach((el) => {
      for (const a of ['aria-label', 'title', 'alt']) expect(/[A-Za-z]/.test(el.getAttribute(a) ?? '')).toBe(false);
    });
    await settle(100);
  });
});
