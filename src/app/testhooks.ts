import type { AppCtx, ScreenId } from './contracts';
import type {
  CitadelReward, CitadelState, CitadelStation, CitadelTier, EventKind, EventsState, ExerciseContext, IslandId, IslandState,
  MathBiomeId, MathCatalog, MathExerciseRef, MathExerciseSpec, MathGatesState, MathOutcome, SaveState,
} from '../core/types';
import type { MathCheck, PartsSpec, PartValue } from '../core/math-types';
import { eventsOf } from '../core/events';
import { todayKey } from '../core/state';
import { islandOf } from '../core/islands';
import { INTERVALS_MS, LEARNED_LEVEL, newProgress } from '../core/mastery';
import {
  answerCitadel, answerCurrent, currentCitadel, currentCitadelTaps, currentCitadelWrongTap, currentExercise, currentFuse,
  currentMathTaps, currentWrongTap, onCitadelSettled,
} from './exercise-bridge';
import { giveFoundation, syncBestTiers, tableView } from '../core/fact-table';
import type { TableView } from '../core/fact-table';
import { CITADEL, startRun } from '../core/citadel';
import { CITADEL_STATIONS } from '../core/types';
import { playRowChallenge, playRowRide, playWindowChallenge } from '../ui/screens/math-table';
import { startCheck } from '../ui/screens/citadel';
import { reconcileMath } from './phase2-sync';
import { getDb } from './db-handle';
import { MAIN_KEY, STATE_STORE, txDone } from '../data/db';
import { isManualClock } from './clock';
import { playMathItem } from '../ui/math-flow';
import { solveCurrentEvent } from '../ui/event-bridge';
import { exploreOf, NIGHT_APPROACH, oreKindFor, ORE_BLOCKS } from '../core/explore';
import type { OreBlock } from '../core/explore';
import type { InventoryId } from '../core/types';
import { syncExploreWorld, syncNightWorld } from '../ui/flow';

/** The parts games (ctx.math.checkPart). */
const PARTS_GAMES: readonly string[] = ['rect', 'poly', 'round', 'word'];
/** math.learnFacts: the table tier → the Leitner box (fact-table tierOf: box 1 stone, 2 iron, 4 gold). */
const TIER_BOX = { 2: 1, 3: 2, 4: 4 } as const;
const POLL_MS = 50;

/** How many times expireFuse advances before it gives up (a fuse held by a timed pause needs more than one). */
const EXPIRE_TRIES = 8;

/** Resolves once `done()` is true (checked every POLL_MS). */
function waitFor(done: () => boolean): Promise<void> {
  return new Promise((resolve) => {
    if (done()) { resolve(); return; }
    const t = setInterval(() => { if (done()) { clearInterval(t); resolve(); } }, POLL_MS);
  });
}

/**
 * Test hooks: window.__hgram, only when the URL has ?testhooks=1 (ADR-0021).
 * They let e2e tests set up state and answer exercises through the real UI path.
 * Math island additions: plan §D (ADR-0048 for the clock).
 */
export function installTestHooks(ctx: AppCtx, info: { seed: number; freezeSaves?: () => void }): void {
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
    /** The math or word overlay first, else the current citadel step (plan §D). */
    answerCurrent: (correct: boolean): boolean => answerCurrent(correct) || answerCitadel(correct),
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
      /** Facts at stone (2), iron (3) or gold (4): learned, box 1 / 2 / 4, not due (table setups). */
      learnFacts: (ids: string[], tier: 2 | 3 | 4): void => {
        const box = TIER_BOX[tier];
        if (box === undefined) throw new Error(`math.learnFacts: tier ${String(tier)}`);
        const now = ctx.now();
        ctx.store.update((s) => {
          for (const id of ids) {
            const p = s.progress[id] ?? newProgress(now);
            s.progress[id] = {
              ...p,
              level: Math.max(p.level, LEARNED_LEVEL),
              box,
              due: now + INTERVALS_MS[box]!,
              streak: 0,
              seen: Math.max(p.seen, 2),
              correct: Math.max(p.correct, 2),
              lastSeen: now,
            };
          }
        });
      },
      /** Sets the math island's unlocked biomes, then reconciles (plan §D). */
      unlock: (biomes: MathBiomeId[]): void => setMathBiomes(biomes, null),
      /** Sets the math island's beaten biomes (they are unlocked too), then reconciles. */
      beat: (biomes: MathBiomeId[]): void => setMathBiomes(null, biomes),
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
    // ── phase 2: the table monument ──
    table: {
      view: (): TableView => structuredClone(tableView(ctx.store.get(), ctx.math.catalog())),
      /** The row challenge, the same call as the screen's craft button. */
      craft: async (row: number): Promise<MathOutcome> => {
        const r = await playRowChallenge(ctx, row);
        if (!r) throw new Error(`table.craft: row ${row} is not ready`);
        return structuredClone(r.outcome);
      },
      window: async (): Promise<MathOutcome> => {
        const r = await playWindowChallenge(ctx);
        if (!r) throw new Error('table.window: the window is not ready');
        return structuredClone(r.outcome);
      },
      ride: async (row: number): Promise<void> => {
        const r = await playRowRide(ctx, row);
        if (!r) throw new Error(`table.ride: row ${row} has nothing to ride`);
      },
      giveFoundation: (): void => {
        ctx.store.update((s) => {
          giveFoundation(s);
          syncBestTiers(s, ctx.math.catalog());
        });
      },
    },
    // ── phase 2: the jump challenge and the gates ──
    jump: {
      /** Opens math-jump, taps its start button and resolves with the outcomes once the verdict shows. */
      start: async (biome: MathBiomeId): Promise<MathOutcome[]> => {
        await ctx.router.go('math-jump', { biome });
        const go = document.querySelector<HTMLButtonElement>('[data-testid="jump-go"]');
        if (!go) {
          const reason = document.querySelector('[data-testid="jump-unavailable"]')?.getAttribute('data-reason');
          throw new Error(`jump.start: ${reason ?? 'unavailable'}`);
        }
        const outcomes: MathOutcome[] = [];
        const run = ctx.runMath;
        ctx.runMath = async (spec, opts) => {
          const o = await run(spec, opts);
          if (ctx.router.current() === 'math-jump') outcomes.push(structuredClone(o));
          return o;
        };
        try {
          go.click();
          await waitFor(() => !!document.querySelector('[data-testid="jump-win"], [data-testid="jump-fail"]')
            || ctx.router.current() !== 'math-jump');
        } finally {
          ctx.runMath = run;
        }
        return outcomes;
      },
    },
    gates: (): MathGatesState => structuredClone(ctx.store.get().mathGates),
    // ── phase 2: the citadel ──
    citadel: {
      state: (): CitadelState => structuredClone(ctx.store.get().citadel),
      open: (stations: CitadelStation[]): void => {
        const known = stations.filter((x, i) => CITADEL_STATIONS.includes(x) && stations.indexOf(x) === i);
        ctx.store.update((s) => { s.citadel.opened = known; });
      },
      keys: (n: number): void => {
        ctx.store.update((s) => { s.citadel.keys = Math.max(0, Math.min(CITADEL.maxKeys, Math.floor(n))); });
      },
      /**
       * A run through the hub path (startCheck, startRun, the station screen); resolves with the chest when the run
       * is settled, or null when the station screen is left without one.
       */
      play: (station: CitadelStation, tier: CitadelTier): Promise<CitadelReward | null> => {
        const now = ctx.now();
        const can = startCheck(ctx.store.get(), station, tier, now);
        if (!can.ok) return Promise.reject(new Error(`citadel.play: ${can.reason}`));
        let free = false;
        ctx.store.update((s) => { free = startRun(s, station, tier, now).free; });
        return new Promise((resolve, reject) => {
          let opened = false;
          let done = false;
          let off = (): void => {};
          const timer = setInterval(() => {
            if (ctx.router.current() === 'citadel-station') opened = true;
            else if (opened) finish(null);
          }, POLL_MS * 2);
          const finish = (v: CitadelReward | null): void => {
            if (done) return;
            done = true;
            off();
            clearInterval(timer);
            resolve(v);
          };
          off = onCitadelSettled((r) => finish(structuredClone(r)));
          ctx.router.go('citadel-station', { station, tier, free: free ? '1' : '0' }).then(
            () => { opened = true; },
            (e: unknown) => { done = true; off(); clearInterval(timer); reject(e); },
          );
        });
      },
      current: currentCitadel,
    },
    citadelTaps: currentCitadelTaps,
    citadelWrongTap: currentCitadelWrongTap,
    /** ctx.math.checkPart on the current exercise (a parts game). */
    mathPart: (index: number, value: PartValue): MathCheck => {
      const spec = currentExercise();
      if (!spec || !('game' in spec) || !PARTS_GAMES.includes(spec.game)) throw new Error('mathPart: no parts game is open');
      return structuredClone(ctx.math.checkPart(spec as PartsSpec, index, value));
    },
    save: {
      /** Writes a raw record to `main` (no more saves from this page) and reloads. */
      loadRecord: async (json: unknown): Promise<void> => {
        await ctx.store.flush();
        info.freezeSaves?.();
        const db = await getDb();
        const tx = db.transaction(STATE_STORE, 'readwrite');
        tx.objectStore(STATE_STORE).put(json, MAIN_KEY);
        await txDone(tx);
        setTimeout(() => location.reload(), 0);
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
  /** Sets the math island's unlocked / beaten biomes (a never-visited island has none to set). */
  function setMathBiomes(unlocked: MathBiomeId[] | null, beaten: MathBiomeId[] | null): void {
    const added: MathBiomeId[] = [];
    ctx.store.update((s) => {
      const m = islandOf(s, 'math');
      if (!m) throw new Error('math island never visited');
      const b = m.biomes;
      const before = [...b.unlocked];
      if (unlocked) b.unlocked = [...new Set(unlocked)] as typeof b.unlocked;
      if (beaten) {
        b.bossesBeaten = [...new Set(beaten)] as typeof b.bossesBeaten;
        for (const x of beaten) if (!b.unlocked.includes(x)) b.unlocked.push(x);
      }
      if (s.currentIsland === 'math') added.push(...(b.unlocked as MathBiomeId[]).filter((x) => !before.includes(x)));
    });
    for (const x of added) ctx.world.expandForBiome(x);
    reconcileMath(ctx);
  }
  (window as unknown as { __hgram: typeof api & typeof mathApi }).__hgram = Object.assign(api, mathApi);
}
