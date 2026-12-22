/**
 * Island switching and world folding (A1, ADR-0045 swap model, plan Review Focus #2).
 *
 * The world view holds the blocks of the island the child is on; the store holds them in
 * `state.world` (top level = the current island). Every edit is folded into the store after a short
 * debounce. A switch must fold the current island's world FIRST and cancel the pending fold, so an
 * edit made just before switching stays on its own island and the old timer can never write one
 * island's blocks over the other's.
 *
 * Kept out of boot.ts so it can be unit-tested without three.js or the DOM.
 */
import type { Store, WorldView } from './contracts';
import type { IslandId, SaveState, WorldSave } from '../core/types';
import { switchIsland } from '../core/islands';

/** Debounce of the world fold (the store's own persist debounce comes on top). */
export const WORLD_FOLD_MS = 150;

export interface WorldFold {
  /** Fold the view's world into state.world after WORLD_FOLD_MS (restarts the timer). */
  schedule(): void;
  /** Drop a pending fold without folding. */
  cancel(): void;
  /** Fold now (pagehide, before a switch) and drop the pending timer. */
  foldNow(): void;
  pending(): boolean;
}

export function createWorldFold(store: Store, world: Pick<WorldView, 'save'>, delayMs = WORLD_FOLD_MS): WorldFold {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const cancel = (): void => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const foldNow = (): void => {
    cancel();
    store.update((s) => { s.world = world.save(); });
  };
  return {
    schedule() {
      cancel();
      timer = setTimeout(() => { timer = null; store.update((s) => { s.world = world.save(); }); }, delayMs);
    },
    cancel,
    foldNow,
    pending: () => timer !== null,
  };
}

/** Every world edit (setBlock, expandForBiome) schedules a fold (Review Focus #4 of the build plan). */
export function wrapWorldEdits(world: WorldView, fold: Pick<WorldFold, 'schedule'>): void {
  const origSetBlock = world.setBlock.bind(world);
  world.setBlock = (x, y, z, id) => { origSetBlock(x, y, z, id); fold.schedule(); };
  const origExpand = world.expandForBiome.bind(world);
  world.expandForBiome = (biome) => { origExpand(biome); fold.schedule(); };
}

/** True when the world is all air (or unreadable): a repaired save, which the app regrows. */
export function worldIsEmpty(b64: string): boolean {
  try {
    const bin = atob(b64);
    for (let i = 0; i < bin.length; i++) if (bin.charCodeAt(i) !== 0) return false;
    return true;
  } catch {
    return true;
  }
}

/** The world to show at boot: the saved one, or a fresh one from the CURRENT island's generator. */
export function worldForBoot(state: SaveState, makeWorld: (id: IslandId) => WorldSave): WorldSave {
  return worldIsEmpty(state.world.blocks) ? makeWorld(state.currentIsland) : state.world;
}

export interface IslandSwitchDeps {
  store: Store;
  world: WorldView;
  fold: WorldFold;
  /** A fresh world for an island that was never visited (or was dropped as unrepairable). */
  makeWorld(id: IslandId): WorldSave;
  /** After world.load: push night, mobs, explore, boss and villager of the new island into the view. */
  resync(info: { from: IslandId; to: IslandId; created: boolean }): void;
  /** Show the new island (router.go('world')); the switch resolves when this does. */
  show(): Promise<void>;
  /** True while something (an exercise) must not be interrupted: the switch is refused. */
  busy?: () => boolean;
}

/**
 * ctx.switchIsland. Steps, all synchronous up to show():
 *  1. cancel the pending fold and fold the view's world into the current island (state.world);
 *  2. in ONE store update: core switchIsland (park, unpark or create) and world.load(new island),
 *     so store subscribers never see the new state with the old island in the view; a failing load
 *     rolls the whole update back (no half switch, no welcome chest) and reloads the old island;
 *  3. ask the store to persist now (a kill right after the switch reopens on the new island);
 *  4. resync, then show.
 * Calls are serialized: a second switch waits for the first, and a failed one does not block the next.
 */
export function createIslandSwitcher(deps: IslandSwitchDeps): (to: IslandId) => Promise<void> {
  let chain: Promise<void> = Promise.resolve();
  const run = async (to: IslandId): Promise<void> => {
    const { store, world, fold } = deps;
    if (deps.busy?.()) throw new Error('switchIsland: an exercise is open');
    const from = store.get().currentIsland;
    if (to === from) { await deps.show(); return; }

    fold.foldNow();
    const before = structuredClone(store.get());
    let created = false;
    let failure: unknown = null;
    store.update((s) => {
      /** The view was touched: on failure it must get the old island back. */
      let viewTouched = false;
      try {
        created = switchIsland(s, to, () => deps.makeWorld(to)).created;
        viewTouched = true;
        world.load(s.world, s.biomes.unlocked, s.currentIsland);
      } catch (e) {
        failure = e;
        restore(s, before);
        if (viewTouched) {
          try { world.load(s.world, s.biomes.unlocked, s.currentIsland); } catch (e2) { console.error(e2); }
        }
      }
    });
    if (failure) throw failure;
    void store.flush();
    deps.resync({ from, to, created });
    await deps.show();
  };
  return (to) => {
    const p = chain.then(() => run(to));
    chain = p.catch(() => {});
    return p;
  };
}

/** Put every top-level field of `snap` back into `s` (in place: the store keeps its object). */
function restore(s: SaveState, snap: SaveState): void {
  const target = s as unknown as Record<string, unknown>;
  for (const k of Object.keys(target)) if (!(k in snap)) delete target[k];
  Object.assign(target, structuredClone(snap));
}
