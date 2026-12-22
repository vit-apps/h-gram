/**
 * Islands (ADR-0044/0045, the "swap model"). The island the child is on lives
 * at the top level of SaveState (world, biomes, night, events, explore,
 * orderDay), so every word-island code path keeps reading `state.night`,
 * `state.biomes` and so on, and operates on "the island I'm on". The other
 * island is stored under `state.parked`. Shared fields (hearts, xp, inventory,
 * progress, ...) are never touched by a switch, except the one-time welcome
 * chest on the first math visit (skipped when math progress already exists).
 *
 * Pure: no DOM, no imports of src/content or src/math.
 */
import type { InventoryId, IslandId, IslandState, SaveState, WorldSave } from './types';
import { ISLAND_KEYS } from './types';
import { defaultExploreState } from './explore';

/** One-time welcome chest on the first math-island visit (gameplay §7.6). */
export const MATH_WELCOME_CHEST: Partial<Record<InventoryId, number>> = { 'number-stone': 6, terracotta: 4, wood: 2, torch: 1 };

/** 'm-' math level items and 'f-' math facts. */
export const isMathItemId = (id: string): boolean => /^[mf]-/.test(id);
/** 'w-' words, 's-' sentences and 'p-' parent-list items. */
export const isWordItemId = (id: string): boolean => /^[wsp]-/.test(id);

/**
 * True when the shared progress already holds a math item ('m-' level or 'f-' fact).
 * Gates the welcome chest: a math island that migrate() had to drop regrows as a
 * first visit (created=true), but the child has been there, so no second chest.
 */
export const hasMathProgress = (state: SaveState): boolean => Object.keys(state.progress).some(isMathItemId);

/** The first biome of each island. */
const START_BIOME = { word: 'meadow', math: 'quarry' } as const satisfies Record<IslandId, IslandState['biomes']['current']>;

/** Fresh island state: word → meadow; math → quarry unlocked/current, nothing beaten. */
export function createIslandState(id: IslandId, world: WorldSave): IslandState {
  const start = START_BIOME[id];
  return {
    world,
    biomes: { unlocked: [start], current: start, bossesBeaten: [] },
    night: { active: false, mobs: [], lastNightDay: null, pendingMisses: [], fast: [] },
    events: { lastDailyDay: null, pending: [], done: {} },
    explore: defaultExploreState(),
    orderDay: null,
  };
}

/** The island-state fields of the top level, as live references. */
function topLevel(state: SaveState): IslandState {
  return {
    world: state.world,
    biomes: state.biomes,
    night: state.night,
    events: state.events,
    explore: state.explore,
    orderDay: state.orderDay,
  };
}

/** The island's state: live references for the current island, the parked copy otherwise, null if never visited. */
export function islandOf(state: SaveState, id: IslandId): IslandState | null {
  if (id === state.currentIsland) return topLevel(state);
  return state.parked[id] ?? null;
}

/**
 * Atomic switch. Parks the current island's top-level fields, unparks (or creates) `to`.
 * The caller must fold world.save() into state.world BEFORE calling. Returns created=true on a first visit;
 * on the first math visit it also adds the welcome chest (MATH_WELCOME_CHEST) to the shared inventory,
 * unless math progress already exists (the island was visited before and then dropped by migrate()).
 * Switching to the island the child is already on changes nothing.
 */
export function switchIsland(state: SaveState, to: IslandId, makeWorld: () => WorldSave): { created: boolean } {
  const from = state.currentIsland;
  if (to === from) return { created: false };

  const parkedTarget = state.parked[to];
  const created = parkedTarget === undefined;
  const target = parkedTarget ?? createIslandState(to, makeWorld());

  // Build the new parked record first, so a throwing makeWorld leaves the state untouched.
  const parked: SaveState['parked'] = { ...state.parked, [from]: topLevel(state) };
  delete parked[to];

  state.parked = parked;
  for (const k of ISLAND_KEYS) assignKey(state, target, k);
  state.currentIsland = to;

  if (created && to === 'math' && !hasMathProgress(state)) {
    for (const [id, n] of Object.entries(MATH_WELCOME_CHEST) as [InventoryId, number][]) {
      state.inventory[id] = (state.inventory[id] ?? 0) + n;
    }
  }
  return { created };
}

function assignKey<K extends keyof IslandState>(state: SaveState, src: IslandState, k: K): void {
  const dst: IslandState = state;
  dst[k] = src[k];
}
