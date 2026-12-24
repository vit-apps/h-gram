/**
 * Phase-2 boot wiring (plan 2026-12-23, task A2):
 * - `reconcileMath`: on load and after an island switch, on the math island, opens what today's catalog says the
 *   beaten bosses open (core reconcileUnlocks; the view grows the new biomes) and marks awakened bosses (core
 *   refreshAwakened); on the word island, opens the citadel stations the child already earned (core openStations), so a
 *   migrated save that beat the bosses before phase 2 does not have to finish a word round first; on any island it
 *   lifts the table's best tiers (core syncBestTiers).
 * - `createStructureSync`: pushes the table frame (math island) and the citadel tower (word island) into the world
 *   view on every store change; only the current island's structure is shown, and the view is only touched when the
 *   structure changed.
 */
import type { ContentRegistry, MathRegistry, Store, WorldView } from './contracts';
import type { MathBiomeId, SaveState, TableMonumentView, CitadelView } from '../core/types';
import type { WorldFold } from './island-switch';
import { reconcileUnlocks } from '../core/math-progression';
import { refreshAwakened } from '../core/math-gates';
import { syncBestTiers, tableView } from '../core/fact-table';
import { citadelView, openStations } from '../core/citadel';

interface Deps { store: Store; world: WorldView; math: MathRegistry }

/** Returns the math biomes opened by this call (the world view was grown for them). */
export function reconcileMath(deps: Deps & { content: Pick<ContentRegistry, 'all'> }): MathBiomeId[] {
  const cat = deps.math.catalog();
  let opened: MathBiomeId[] = [];
  deps.store.update((s) => {
    // the math island's biomes only while it is the one shown (the view grows the opened ones; a parked island is
    // reconciled when the child switches to it)
    if (s.currentIsland === 'math') {
      opened = reconcileUnlocks(s, cat);
      refreshAwakened(s, cat);
    }
    // the citadel tower is the word island's: open what its beaten bosses / fast lanes already earned (silently:
    // the fanfare is for a station opened by a round, flow.afterWordRound)
    if (s.currentIsland === 'word') openStations(s, deps.content.all());
    syncBestTiers(s, cat);
  });
  for (const b of opened) deps.world.expandForBiome(b);
  return opened;
}

/**
 * The boot-time reconcile: a biome opened under today's catalog is folded into state.world at once, so it lands in the
 * same persist as biomes.unlocked. Otherwise a crash before the next fold leaves it unlocked with no terrain for good:
 * the next boot finds it already unlocked and never grows it again (world.load does not regrow unlocked biomes).
 */
export function reconcileMathAtBoot(
  deps: Deps & { content: Pick<ContentRegistry, 'all'>; fold: Pick<WorldFold, 'foldNow'> },
): MathBiomeId[] {
  const opened = reconcileMath(deps);
  if (opened.length > 0) deps.fold.foldNow();
  return opened;
}

/** The world frame's view of the table (the screen's TableView without the screen-only fields). */
export function tableMonumentOf(state: SaveState, deps: Pick<Deps, 'math'>): TableMonumentView {
  const v = tableView(state, deps.math.catalog());
  return {
    cells: v.cells.map(({ r, c, tier, cracked }) => ({ r, c, tier, cracked })),
    rowsCrafted: [...v.rowsCrafted],
    complete: v.complete,
    gold: v.gold,
  };
}

export function createStructureSync(deps: Deps): { sync(force?: boolean): void; dispose(): void } {
  let lastTable: string | null = null;
  let lastCitadel: string | null = null;
  const sync = (force = false): void => {
    const s = deps.store.get();
    const math = s.currentIsland === 'math';
    const table: TableMonumentView | null = math ? tableMonumentOf(s, deps) : null;
    const tower: CitadelView | null = math ? null : citadelView(s);
    const tk = JSON.stringify(table);
    const ck = JSON.stringify(tower);
    if (force || tk !== lastTable) {
      lastTable = tk;
      deps.world.setTableMonument(table);
    }
    if (force || ck !== lastCitadel) {
      lastCitadel = ck;
      deps.world.setCitadel(tower);
    }
  };
  const off = deps.store.subscribe(() => sync());
  sync(true);
  return { sync, dispose: off };
}
