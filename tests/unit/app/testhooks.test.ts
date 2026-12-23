// @vitest-environment happy-dom
/**
 * The math-island test hooks (A1, plan §D): window.__hgram additions, installed only with ?testhooks=1.
 * A fake ctx: the real store, a manual clock, a spy WorldView, and a stubbed playMathItem.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const playMathItem = vi.fn();
vi.mock('../../../src/ui/math-flow', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  playMathItem: (...a: unknown[]) => playMathItem(...a),
}));

import type { AppCtx, FuseDebug, GameClock, MathRegistry, WorldView } from '../../../src/app/contracts';
import { createStore } from '../../../src/app/store';
import { createManualClock, createRealClock } from '../../../src/app/clock';
import { exerciseClosed, exerciseShown } from '../../../src/app/exercise-bridge';
import { installTestHooks } from '../../../src/app/testhooks';
import { createInitialState } from '../../../src/core/state';
import { createRng } from '../../../src/core/rng';
import { switchIsland } from '../../../src/core/islands';
import { INTERVALS_MS } from '../../../src/core/mastery';
import type { MathCatalog, MathExerciseSpec, SaveState } from '../../../src/core/types';

const NOW = 1_766_300_000_000;
const WORLD = { size: [2, 2, 2] as [number, number, number], blocks: btoa('\x01'.repeat(8)), avatar: { x: 0, z: 0 } };
const MATH_WORLD = { size: [2, 2, 2] as [number, number, number], blocks: btoa('\x02'.repeat(8)), avatar: { x: 1, z: 1 } };

const SPEC: MathExerciseSpec = {
  game: 'fact', itemId: 'f-3x7', step: 'fact-type', seed: 5, timerKey: 'fact',
  a: 3, b: 7, form: 'type', product: 21, answer: 21,
};

function spyWorld(): WorldView & Record<string, ReturnType<typeof vi.fn>> {
  const spies = new Map<string, ReturnType<typeof vi.fn>>();
  return new Proxy({}, {
    get(_t, k: string) {
      if (!spies.has(k)) spies.set(k, vi.fn(() => (k === 'debug' ? { island: 'word', fastMobs: 0 } : undefined)));
      return spies.get(k);
    },
  }) as WorldView & Record<string, ReturnType<typeof vi.fn>>;
}

interface Hg {
  island(): string;
  islandState(id: string): unknown;
  switchIsland(id: string): Promise<void>;
  math: {
    catalog(): unknown;
    generate(ref: unknown): MathExerciseSpec;
    play(ref: unknown, context?: string, timed?: boolean): Promise<unknown>;
    learn(ids: string[], level?: number): void;
  };
  currentExercise(): unknown;
  answerCurrent(c: boolean): boolean;
  mathTaps(): unknown;
  mathWrongTap(): unknown;
  fuse(): FuseDebug | null;
  clock: { fake(): boolean; advance(ms: number): boolean };
  expireFuse(): boolean;
  timers(): SaveState['timers'];
  forceNight(mobs: string[], fast?: string[]): void;
  state(): SaveState;
}

function makeCtx(clock: GameClock = createManualClock()) {
  const state = createInitialState(NOW, structuredClone(WORLD));
  const store = createStore(state, async () => {});
  const world = spyWorld();
  const math: MathRegistry = {
    catalog: vi.fn((): MathCatalog => ({ items: [{ kind: 'math-fact', id: 'f-3x7', a: 3, b: 7, group: 'C' }], biomes: [] })),
    get: vi.fn(),
    generate: vi.fn(() => structuredClone(SPEC)),
    check: vi.fn(),
    entries: vi.fn(() => []),
    generateTable: vi.fn(),
    checkPart: vi.fn(),
    opsStep: vi.fn(),
  };
  const ctx = {
    channel: 'dev', store, world, math, clock,
    rng: createRng(7),
    now: () => NOW,
    router: { go: vi.fn(async () => {}), back: vi.fn(async () => {}), current: () => 'world' },
    content: { all: () => [] },
    audio: { sfx: vi.fn(), music: vi.fn() },
    toast: vi.fn(),
    switchIsland: vi.fn(async (to: 'word' | 'math') => {
      store.update((s) => { switchIsland(s, to, () => structuredClone(MATH_WORLD)); });
    }),
  } as unknown as AppCtx;
  return { ctx, store, world, math };
}

function install(search: string, ctx: AppCtx): Hg {
  history.replaceState(null, '', `/${search}`);
  delete (window as unknown as { __hgram?: unknown }).__hgram;
  installTestHooks(ctx, { seed: 7 });
  return (window as unknown as { __hgram: Hg }).__hgram;
}

/** A fuse the bridge can report, driven by the manual clock (stands in for the U0 fuse). */
function fakeFuse(clock: GameClock, limitMs: number) {
  const start = clock.now();
  let expired = false;
  const off = clock.onTick((t) => {
    if (!expired && t - start >= limitMs) { expired = true; off(); }
  });
  return (): FuseDebug => ({ key: 'fact', limitMs, elapsedMs: Math.min(limitMs, clock.now() - start), paused: false, expired });
}

beforeEach(() => { playMathItem.mockReset(); });
afterEach(() => { exerciseClosed(); history.replaceState(null, '', '/'); });

describe('installation', () => {
  it('installs nothing without ?testhooks=1, even with ?fakeclock=1', () => {
    const { ctx } = makeCtx();
    history.replaceState(null, '', '/?fakeclock=1');
    delete (window as unknown as { __hgram?: unknown }).__hgram;
    installTestHooks(ctx, { seed: 7 });
    expect((window as unknown as { __hgram?: unknown }).__hgram).toBeUndefined();
  });

  it('installs the hooks with ?testhooks=1', () => {
    const hg = install('?testhooks=1', makeCtx().ctx);
    for (const k of ['island', 'islandState', 'switchIsland', 'mathTaps', 'mathWrongTap', 'fuse', 'expireFuse', 'timers', 'forceNight'] as const) {
      expect(typeof hg[k], k).toBe('function');
    }
    for (const k of ['catalog', 'generate', 'play', 'learn'] as const) expect(typeof hg.math[k], k).toBe('function');
  });
});

describe('islands', () => {
  it('island() is the current island; switchIsland goes through ctx.switchIsland', async () => {
    const { ctx } = makeCtx();
    const hg = install('?testhooks=1', ctx);
    expect(hg.island()).toBe('word');
    await hg.switchIsland('math');
    expect(ctx.switchIsland).toHaveBeenCalledWith('math');
    expect(hg.island()).toBe('math');
  });

  it('islandState returns a clone for the current and the parked island, null if never visited', async () => {
    const { ctx, store } = makeCtx();
    const hg = install('?testhooks=1', ctx);
    expect(hg.islandState('math')).toBeNull();
    const word = hg.islandState('word') as { world: unknown; biomes: { unlocked: string[] } };
    expect(word.world).toEqual(store.get().world);
    word.biomes.unlocked.push('fire');
    expect(store.get().biomes.unlocked).toEqual(['meadow']);
    await hg.switchIsland('math');
    const parked = hg.islandState('word') as { world: unknown };
    expect(parked.world).toEqual(WORLD);
    expect(parked).not.toBe(store.get().parked.word);
    expect((hg.islandState('math') as { biomes: { current: string } }).biomes.current).toBe('quarry');
  });

  it('forceNight sets the current island\'s night, keeps fast ⊆ mobs, and syncs the world', async () => {
    const { ctx, store, world } = makeCtx();
    const hg = install('?testhooks=1', ctx);
    hg.forceNight(['w-a', 'w-b'], ['w-b', 'w-zzz']);
    expect(store.get().night).toMatchObject({ active: true, mobs: ['w-a', 'w-b'], fast: ['w-b'] });
    expect(world.setNight).toHaveBeenCalledWith(true, false);
    expect(world.setMobs).toHaveBeenCalled();
    hg.forceNight([]);
    expect(store.get().night).toMatchObject({ active: false, mobs: [], fast: [] });
    // on the math island it sets the math night only
    await hg.switchIsland('math');
    hg.forceNight(['f-3x7'], ['f-3x7']);
    expect(store.get().night.mobs).toEqual(['f-3x7']);
    expect(store.get().parked.word!.night.mobs).toEqual([]);
  });

  it('forceNight keeps pending misses and lastNightDay', () => {
    const { ctx, store } = makeCtx();
    store.update((s) => { s.night.pendingMisses = ['w-x']; s.night.lastNightDay = '2026-12-20'; });
    const hg = install('?testhooks=1', ctx);
    hg.forceNight(['w-a']);
    expect(store.get().night.pendingMisses).toEqual(['w-x']);
    expect(store.get().night.lastNightDay).toBe('2026-12-20');
  });
});

describe('math', () => {
  it('catalog and generate delegate to ctx.math (clones)', () => {
    const { ctx, math } = makeCtx();
    const hg = install('?testhooks=1', ctx);
    expect(hg.math.catalog()).toEqual(math.catalog());
    const ref = { itemId: 'f-3x7', step: 'fact-type', seed: 5 };
    expect(hg.math.generate(ref)).toEqual(SPEC);
    expect(math.generate).toHaveBeenCalledWith(ref);
  });

  it('play runs playMathItem with the context and timed flag, resolving with the outcome', async () => {
    const { ctx } = makeCtx();
    const hg = install('?testhooks=1', ctx);
    const outcome = { spec: SPEC, correct: true, timeMs: 10, timedOut: false, wrongEntries: 0, revealed: false, helpUsed: false, replayed: false };
    playMathItem.mockResolvedValue({ outcome, progressBefore: {}, heartLost: false, mustRest: false });
    const ref = { itemId: 'f-3x7', step: 'fact-type', seed: 5 };
    await expect(hg.math.play(ref)).resolves.toEqual(outcome);
    expect(playMathItem).toHaveBeenLastCalledWith(ctx, expect.any(HTMLElement), ref, { context: 'mining', timed: false });
    await hg.math.play(ref, 'boss', true);
    expect(playMathItem).toHaveBeenLastCalledWith(ctx, expect.any(HTMLElement), ref, { context: 'boss', timed: true });
  });

  it('learn marks items learned (level, correct ≥ 2, box 1, not due) and keeps their history', () => {
    const { ctx, store } = makeCtx();
    store.update((s) => { s.progress['m-add.1'] = { level: 0, box: 0, due: 0, streak: 0, seen: 9, correct: 5, wrong: 4, lastSeen: 1 }; });
    const hg = install('?testhooks=1', ctx);
    hg.math.learn(['m-add.1', 'f-2x5']);
    const p = store.get().progress;
    expect(p['m-add.1']).toMatchObject({ level: 2, box: 1, seen: 9, correct: 5, wrong: 4, lastSeen: NOW });
    expect(p['f-2x5']).toMatchObject({ level: 2, box: 1, correct: 2, seen: 2, wrong: 0 });
    for (const id of ['m-add.1', 'f-2x5']) expect(p[id]!.due).toBe(NOW + INTERVALS_MS[1]!);
    hg.math.learn(['m-add.2'], 1);
    expect(p['m-add.2']!.level).toBe(1);
  });
});

describe('the exercise bridge', () => {
  it('mathTaps, mathWrongTap and fuse read the current exercise; null without one', () => {
    const { ctx } = makeCtx();
    const hg = install('?testhooks=1', ctx);
    expect(hg.mathTaps()).toBeNull();
    expect(hg.mathWrongTap()).toBeNull();
    expect(hg.fuse()).toBeNull();
    const answer = vi.fn();
    const fuse: FuseDebug = { key: 'fact', limitMs: 20000, elapsedMs: 0, paused: false, expired: false };
    exerciseShown(SPEC, answer, { taps: () => [{ testid: 'mkey-2' }, { testid: 'mkey-1' }], wrongTap: () => ({ testid: 'mkey-9' }), fuse: () => fuse });
    expect(hg.currentExercise()).toEqual(SPEC);
    expect(hg.mathTaps()).toEqual([{ testid: 'mkey-2' }, { testid: 'mkey-1' }]);
    expect(hg.mathWrongTap()).toEqual({ testid: 'mkey-9' });
    expect(hg.fuse()).toEqual(fuse);
    expect(hg.answerCurrent(true)).toBe(true);
    expect(answer).toHaveBeenCalledWith(true);
  });
});

describe('the clock hooks', () => {
  it('clock.fake() reflects ctx.clock; advance moves the manual clock and runs the ticks', () => {
    const clock = createManualClock(0);
    const hg = install('?testhooks=1&fakeclock=1', makeCtx(clock).ctx);
    expect(hg.clock.fake()).toBe(true);
    const ticks: number[] = [];
    clock.onTick((t) => ticks.push(t));
    expect(hg.clock.advance(40)).toBe(true);
    expect(clock.now()).toBe(40);
    expect(ticks).toEqual([16, 32, 40]);
  });

  it('with the real clock, advance and expireFuse do nothing and say so', () => {
    const hg = install('?testhooks=1', makeCtx(createRealClock()).ctx);
    expect(hg.clock.fake()).toBe(false);
    expect(hg.clock.advance(1000)).toBe(false);
    exerciseShown(SPEC, () => {}, { fuse: () => ({ key: 'fact', limitMs: 1000, elapsedMs: 0, paused: false, expired: false }) });
    expect(hg.expireFuse()).toBe(false);
  });

  it('expireFuse advances to limit + 1 on the current fuse', () => {
    const clock = createManualClock(0);
    const hg = install('?testhooks=1&fakeclock=1', makeCtx(clock).ctx);
    expect(hg.expireFuse()).toBe(false); // no exercise
    clock.advance(500);
    const dbg = fakeFuse(clock, 20000);
    exerciseShown(SPEC, () => {}, { fuse: dbg });
    clock.advance(3000);
    expect(hg.expireFuse()).toBe(true);
    expect(dbg().expired).toBe(true);
    expect(clock.now()).toBe(500 + 20000 + 1);
  });

  it('expireFuse gets past a timed hold (the wrong-digit shake)', () => {
    const clock = createManualClock(0);
    const hg = install('?testhooks=1&fakeclock=1', makeCtx(clock).ctx);
    let elapsed = 0;
    let held = 600;
    let expired = false;
    clock.onTick(() => {}); // the fuse below advances by its own tick
    let last = clock.now();
    clock.onTick((t) => {
      let d = t - last;
      last = t;
      const h = Math.min(held, d);
      held -= h; d -= h;
      elapsed += d;
      if (elapsed >= 1000) expired = true;
    });
    exerciseShown(SPEC, () => {}, { fuse: () => ({ key: 'fact', limitMs: 1000, elapsedMs: Math.min(1000, elapsed), paused: held > 0, expired }) });
    expect(hg.expireFuse()).toBe(true);
    expect(expired).toBe(true);
  });

  it('expireFuse gives up on a fuse that never burns (hidden page) and on one already expired', () => {
    const clock = createManualClock(0);
    const hg = install('?testhooks=1&fakeclock=1', makeCtx(clock).ctx);
    exerciseShown(SPEC, () => {}, { fuse: () => ({ key: 'fact', limitMs: 1000, elapsedMs: 0, paused: true, expired: false }) });
    expect(hg.expireFuse()).toBe(false);
    exerciseShown(SPEC, () => {}, { fuse: () => ({ key: 'fact', limitMs: 1000, elapsedMs: 1000, paused: false, expired: true }) });
    expect(hg.expireFuse()).toBe(false);
    exerciseShown(SPEC, () => {}, {});
    expect(hg.expireFuse()).toBe(false);
  });

  it('timers() is a clone of the adaptation state', () => {
    const { ctx, store } = makeCtx();
    store.update((s) => { s.timers = { fact: { factor: 2.5, ratios: [1, 2], timeoutsInRow: 1 } }; });
    const hg = install('?testhooks=1', ctx);
    const t = hg.timers();
    expect(t).toEqual(store.get().timers);
    t.fact!.factor = 9;
    expect(store.get().timers.fact!.factor).toBe(2.5);
  });
});
