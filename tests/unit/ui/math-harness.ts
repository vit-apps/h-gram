/**
 * A fake AppCtx for the math flows and screens (screens-dev U7): the real store, the real math registry and
 * the real word content, with scripted overlays (runMath / runExercise) that behave like the real hosts:
 * they take one heart on a miss when hearts are at stake (or ask absorbHeartLoss first).
 */
import { vi } from 'vitest';
import type { AppCtx, ExerciseRunOptions, GameClock, ScreenId } from '../../../src/app/contracts';
import { createStore } from '../../../src/app/store';
import { createContentRegistry } from '../../../src/content/registry';
import { switchIsland } from '../../../src/core/islands';
import { createRng } from '../../../src/core/rng';
import { createInitialState } from '../../../src/core/state';
import type { ExerciseOutcome, ExerciseSpec, IslandId, MathExerciseSpec, MathOutcome, SaveState } from '../../../src/core/types';
import { createMathRegistry } from '../../../src/math/index';
import { loseHeartNow } from '../../../src/ui/flow';

export const NOW = new Date(2026, 11, 13, 10, 0, 0).getTime();
export const DAY = 24 * 60 * 60_000;
const WORLD = { size: [1, 1, 1] as [number, number, number], blocks: '', avatar: { x: 0, z: 0 } };

export function manualClock(): GameClock & { advance(ms: number): void } {
  let t = 100_000;
  const subs = new Set<(n: number) => void>();
  return {
    fake: true,
    now: () => t,
    onTick(cb) { subs.add(cb); return () => { subs.delete(cb); }; },
    advance(ms) { t += ms; for (const cb of [...subs]) cb(t); },
  };
}

/** What a scripted exercise does. Anything not given: right in 5 s, no help. */
export interface Script {
  correct?: boolean;
  timedOut?: boolean;
  timeMs?: number;
  helpUsed?: boolean;
  wrongEntries?: number;
  revealed?: boolean;
}
export type ScriptFn = (n: number, spec: MathExerciseSpec | ExerciseSpec, opts: ExerciseRunOptions) => Script;

export interface MathRun { spec: MathExerciseSpec; opts: ExerciseRunOptions }
export interface WordRun { spec: ExerciseSpec; opts: ExerciseRunOptions }

export interface Harness {
  ctx: AppCtx;
  state: () => SaveState;
  went: { id: ScreenId; params?: Record<string, string> }[];
  toasts: string[];
  sfx: string[];
  mathRuns: MathRun[];
  wordRuns: WordRun[];
  clock: ReturnType<typeof manualClock>;
  world: Record<string, ReturnType<typeof vi.fn>>;
  /** Replace the script of the overlays (default: always right). */
  script(fn: ScriptFn | Script): void;
}

export function makeHarness(over: { island?: IslandId; hearts?: number; seed?: number; timers?: boolean; now?: number } = {}): Harness {
  const now = over.now ?? NOW;
  const state = createInitialState(now, structuredClone(WORLD));
  if (over.island === 'math') switchIsland(state, 'math', () => structuredClone(WORLD));
  if (over.hearts !== undefined) state.hearts = over.hearts;
  if (over.timers === false) state.settings.timers = false;
  const went: Harness['went'] = [];
  const toasts: string[] = [];
  const sfx: string[] = [];
  const mathRuns: MathRun[] = [];
  const wordRuns: WordRun[] = [];
  const clock = manualClock();
  let scriptFn: ScriptFn = () => ({});
  const worldFns: Record<string, ReturnType<typeof vi.fn>> = {};
  const world = new Proxy(worldFns, {
    get(t, k: string) {
      if (!(k in t)) t[k] = vi.fn(() => undefined);
      return t[k];
    },
  });
  worldFns.defeatMob = vi.fn(async () => undefined);
  worldFns.avatarPos = vi.fn(() => ({ x: 0, y: 0, z: 0 }));
  worldFns.oreCandidates = vi.fn(() => []);
  worldFns.getBlock = vi.fn(() => null);
  worldFns.save = vi.fn(() => structuredClone(WORLD));

  const ctx = {
    channel: 'dev',
    store: createStore(state, async () => undefined),
    content: createContentRegistry(),
    math: createMathRegistry(),
    rng: createRng(over.seed ?? 11),
    tts: { available: () => true, sayItem: async () => undefined, say: async () => undefined, cancel: () => undefined },
    stt: { available: () => false, listenOnce: async () => '' },
    audio: { unlock: () => undefined, sfx: (n: string) => { sfx.push(n); }, music: () => undefined, setVolumes: () => undefined, stream: () => null },
    world,
    now: () => now,
    clock,
    toast: (t: string) => { toasts.push(t); },
    router: {
      go: async (id: ScreenId, params?: Record<string, string>) => { went.push({ id, params }); },
      back: async () => undefined,
      current: () => 'world' as ScreenId,
    },
    async runMath(spec: MathExerciseSpec, opts: ExerciseRunOptions): Promise<MathOutcome> {
      mathRuns.push({ spec, opts });
      const sc = scriptFn(mathRuns.length - 1, spec, opts);
      const timedOut = sc.timedOut ?? false;
      const correct = timedOut ? false : sc.correct ?? true;
      if (!correct && opts.heartsAtStake && !opts.absorbHeartLoss?.()) loseHeartNow(ctx);
      return {
        spec, correct, timedOut,
        timeMs: timedOut && opts.timer ? opts.timer.limitMs : sc.timeMs ?? 5000,
        wrongEntries: sc.wrongEntries ?? (correct ? 0 : 2), revealed: sc.revealed ?? false,
        helpUsed: sc.helpUsed ?? false, replayed: false,
      };
    },
    async runExercise(spec: ExerciseSpec, opts: ExerciseRunOptions): Promise<ExerciseOutcome> {
      wordRuns.push({ spec, opts });
      const sc = scriptFn(wordRuns.length - 1, spec, opts);
      const timedOut = sc.timedOut ?? false;
      const correct = timedOut ? false : sc.correct ?? true;
      if (!correct && opts.heartsAtStake && !opts.absorbHeartLoss?.()) loseHeartNow(ctx);
      return { spec, correct, timeMs: timedOut && opts.timer ? opts.timer.limitMs : sc.timeMs ?? 5000, replayed: false, ...(timedOut ? { timedOut: true } : {}) };
    },
    async switchIsland() { /* not under test here */ },
  } as unknown as AppCtx;

  return {
    ctx, state: () => ctx.store.get(), went, toasts, sfx, mathRuns, wordRuns, clock, world,
    script(fn) { scriptFn = typeof fn === 'function' ? fn : () => fn; },
  };
}

/** Give the child a learned (level ≥ 2) or in-progress item. */
export function setProgress(state: SaveState, id: string, level: number, extra: Partial<SaveState['progress'][string]> = {}): void {
  state.progress[id] = { level, box: 1, due: NOW + DAY, streak: 0, seen: 4, correct: 4, wrong: 0, lastSeen: NOW, ...extra };
}
