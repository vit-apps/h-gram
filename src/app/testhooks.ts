import type { AppCtx, ScreenId } from './contracts';
import type {
  EventKind, EventsState, ExerciseContext, IslandId, IslandState, MathCatalog, MathExerciseRef, MathExerciseSpec, MathOutcome,
  SaveState,
} from '../core/types';
import { eventsOf } from '../core/events';
import { todayKey } from '../core/state';
import { islandOf } from '../core/islands';
import { INTERVALS_MS, newProgress } from '../core/mastery';
import { answerCurrent, currentExercise, currentFuse, currentMathTaps, currentWrongTap } from './exercise-bridge';
import { isManualClock } from './clock';
import { playMathItem } from '../ui/math-flow';
import { solveCurrentEvent } from '../ui/event-bridge';
import { exploreOf, NIGHT_APPROACH, oreKindFor, ORE_BLOCKS } from '../core/explore';
import type { OreBlock } from '../core/explore';
import type { InventoryId } from '../core/types';
import { syncExploreWorld, syncNightWorld } from '../ui/flow';

/** How many times expireFuse advances before it gives up (a fuse held by a timed pause needs more than one). */
const EXPIRE_TRIES = 8;

/**
 * Test hooks: window.__hgram, only when the URL has ?testhooks=1 (ADR-0021).
 * They let e2e tests set up state and answer exercises through the real UI path.
 * Math island additions: plan §D (ADR-0048 for the clock).
 */
export function installTestHooks(ctx: AppCtx, info: { seed: number }): void {
  if (new URLSearchParams(location.search).get('testhooks') !== '1') return;
  const api = {
    seed: info.seed,
    state: (): SaveState => structuredClone(ctx.store.get()),
    setState: (patch: Partial<SaveState>) => ctx.store.update((s) => {
      Object.assign(s, patch);
      // pre-math specs patch a v1-shaped night (no `fast`): keep the v2 save valid
      if (patch.night && !Array.isArray(s.night.fast)) s.night.fast = [];
    }),
    world: () => ctx.world.debug(),
    go: (id: ScreenId, params?: Record<string, string>) => ctx.router.go(id, params),
    screen: () => ctx.router.current(),
    currentExercise,
    answerCurrent,
    flush: () => ctx.store.flush(),
    content: () => ctx.content.all().length,
    events: (): EventsState => structuredClone(eventsOf(ctx.store.get())),
    startEvent: (kind: EventKind, source: 'daily' | 'boss' = 'daily') => {
      ctx.store.update((s) => {
        const ev = eventsOf(s);
        ev.pending = ev.pending.filter((o) => o.kind !== kind);
        ev.pending.push({ kind, source, day: todayKey(ctx.now()), seed: ctx.rng.int(1, 2 ** 31 - 2) });
      });
      void ctx.router.go('event');
    },
    solveEvent: solveCurrentEvent,
    /** Viewport CSS px of the top-face centre of a cell (for real touch taps). */
    tapScreenOfCell: (x: number, y: number, z: number): { x: number; y: number } | null => {
      const p = ctx.world.project(x + 0.5, y + 0.97, z + 0.5);
      if (!p) return null;
      const r = ctx.world.canvas().getBoundingClientRect();
      return { x: p.x + r.left, y: p.y + r.top };
    },
    /** A tap on a cell through the real WorldView tap path: pointer events on the canvas. */
    tapCell: (x: number, y: number, z: number): boolean => {
      const p = api.tapScreenOfCell(x, y, z);
      if (!p) return false;
      const c = ctx.world.canvas();
      const init = { clientX: p.x, clientY: p.y, pointerId: 91, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true };
      c.dispatchEvent(new PointerEvent('pointerdown', init));
      c.dispatchEvent(new PointerEvent('pointerup', init));
      return true;
    },
    /** Put an ore spot on a free candidate cell (any distance); returns it or null. */
    spawnOre: (kind?: OreBlock) => {
      const me = ctx.world.avatarPos();
      const cands = ctx.world.oreCandidates()
        .filter((c) => Math.hypot(c.x + 0.5 - me.x, c.z + 0.5 - me.z) >= 3)
        .sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z));
      const at = cands[0];
      if (!at) return null;
      let spot: ReturnType<typeof exploreOf>['ores'][number] | null = null;
      ctx.store.update((s) => {
        const ex = exploreOf(s);
        const block = kind && ORE_BLOCKS.includes(kind) ? kind : oreKindFor(s, ctx.rng);
        spot = { id: ex.nextId++, block, x: at.x, y: at.y + 1, z: at.z, day: todayKey(ctx.now()) };
        ex.ores.push(spot);
      });
      const o = spot as unknown as { x: number; y: number; z: number; block: OreBlock };
      ctx.world.setBlock(o.x, o.y, o.z, o.block);
      syncExploreWorld(ctx);
      return structuredClone(spot);
    },
    /** Drop one item on the ground at column x,z (on the top surface). */
    dropAt: (x: number, z: number, item: InventoryId) => {
      let y = 0;
      for (let yy = ctx.store.get().world.size[1] - 1; yy >= 0; yy--) if (ctx.world.getBlock(x, yy, z)) { y = yy + 1; break; }
      let drop: unknown = null;
      ctx.store.update((s) => {
        const ex = exploreOf(s);
        const d = { id: ex.nextId++, item, count: 1, x, y, z };
        ex.drops.push(d);
        drop = d;
      });
      syncExploreWorld(ctx);
      return structuredClone(drop);
    },
    explore: () => structuredClone(exploreOf(ctx.store.get())),
    /** Start the night approach after `ms` instead of the 8 s grace. */
    forceNightApproach: (ms: number) => {
      setTimeout(() => ctx.world.setMobApproach({ speed: NIGHT_APPROACH.speed, contactDist: NIGHT_APPROACH.contactDist }), ms);
    },
  };
  const clock = ctx.clock;
  const advance = (ms: number): boolean => {
    if (!isManualClock(clock)) return false;
    clock.advance(ms);
    return true;
  };
  const mathApi = {
    // ── islands ──
    island: (): IslandId => ctx.store.get().currentIsland,
    /** A clone of the island's state (also for the parked one), null if never visited. */
    islandState: (id: IslandId): IslandState | null => {
      const st = islandOf(ctx.store.get(), id);
      return st ? structuredClone(st) : null;
    },
    /** The same path as the map button, without the portal animation. */
    switchIsland: (id: IslandId): Promise<void> => ctx.switchIsland(id),
    /** Sets the current island's night (active, mobs, fast ⊆ mobs) and syncs the world. */
    forceNight: (mobs: string[], fast: string[] = []): void => {
      ctx.store.update((s) => {
        s.night.active = mobs.length > 0;
        s.night.mobs = [...mobs];
        s.night.fast = fast.filter((id, i) => mobs.includes(id) && fast.indexOf(id) === i);
      });
      syncNightWorld(ctx, false);
    },
    math: {
      catalog: (): MathCatalog => structuredClone(ctx.math.catalog()),
      /** The spec without showing it (tests compute their expectations). */
      generate: (ref: MathExerciseRef): MathExerciseSpec => structuredClone(ctx.math.generate(ref)),
      /** One math exercise through playMathItem (full settle: mastery, drops, hearts). */
      play: async (ref: MathExerciseRef, context: ExerciseContext = 'mining', timed = false): Promise<MathOutcome> => {
        const root = document.getElementById('ui') ?? document.body;
        const r = await playMathItem(ctx, root, ref, { context, timed });
        return structuredClone(r.outcome);
      },
      /** Marks items learned (level, correct ≥ 2, box 1, not due) for boss-readiness setups; history is kept. */
      learn: (ids: string[], level = 2): void => {
        const now = ctx.now();
        ctx.store.update((s) => {
          for (const id of ids) {
            const p = s.progress[id] ?? newProgress(now);
            s.progress[id] = {
              ...p,
              level,
              box: 1,
              due: now + INTERVALS_MS[1]!,
              streak: 0,
              seen: Math.max(p.seen, 2),
              correct: Math.max(p.correct, 2),
              lastSeen: now,
            };
          }
        });
      },
    },
    // ── the current exercise (word or math) ──
    mathTaps: currentMathTaps,
    mathWrongTap: currentWrongTap,
    fuse: currentFuse,
    // ── the clock ──
    clock: {
      fake: (): boolean => clock.fake,
      /** Advances the manual clock and runs its ticks; false (nothing done) with the real clock. */
      advance,
    },
    /**
     * Advances to limit + 1 on the current fuse (again, if a timed hold such as the wrong-digit shake
     * swallowed part of it). False with the real clock, without a running fuse, or when the fuse does
     * not burn (paused until resumed, e.g. a hidden page).
     */
    expireFuse: (): boolean => {
      if (!isManualClock(clock)) return false;
      const first = currentFuse();
      if (!first || first.expired) return false;
      for (let i = 0; i < EXPIRE_TRIES; i++) {
        const f = currentFuse();
        if (!f) return true; // the exercise closed while the clock ran: it timed out
        if (f.expired) return true;
        clock.advance(Math.max(1, f.limitMs - f.elapsedMs + 1));
        const g = currentFuse();
        if (g && !g.expired && g.elapsedMs <= f.elapsedMs) return false; // no progress: held for good
      }
      return currentFuse()?.expired ?? true;
    },
    timers: (): SaveState['timers'] => structuredClone(ctx.store.get().timers),
  };
  (window as unknown as { __hgram: typeof api & typeof mathApi }).__hgram = Object.assign(api, mathApi);
}
