import type {
  BiomeDef, CitadelStation, CitadelTier, ContentItem, CraftId, FactItemId, MathBiomeId, MathCatalog, Recipe, SaveState,
} from './types';
import { CITADEL_STATIONS, CITADEL_TIERS } from './types';
import type { Drop } from './economy';
import { affordable, invCount, mobsWaiting, recipeUnlocked } from './economy';
import { mustRest } from './hearts';
import { bossProgress, bossReady } from './progression';
import { villagerList } from './quests';
import { eventsVisible, liveOffers, type EventKind } from './events';
import { exploreOf } from './explore';
import { mathBossProgress, mathBossReady } from './math-progression';
import { mathOrderReady } from './math-order';
import { closestRow, tableView } from './fact-table';
import { rematchReady } from './math-gates';
import { CITADEL } from './citadel';
import { todayKey } from './state';

/**
 * "What should I do next?" for the world screen. Pure; the UI turns it into one goal chip.
 * See design/specs/game-rules-tuning.md ("Wave 4 fun pass").
 */
export const GOAL = {
  /** Point at the boss once this few learned words are missing. */
  bossCloseWords: 5,
  /** A recipe counts as "close" when at most this many materials are missing in total. */
  collectMaxMissing: 6,
  /**
   * Math island: the closest table row is a goal only when at most this many of its cells still need a stone block.
   * About 1–2 facts are learned per round, one cell per row each, so 3 cells is "a round or two away"
   * (phase-2 gameplay §3.5: every session shows a goal chip 1–2 rounds away). A farther row would hide the boss goal.
   */
  tableCloseCells: 3,
  /** Word island: an unpaid one-off emerald is "in reach" when the tier's best run is exactly this many stars (one short of 3). */
  citadelStarsInReach: 2,
} as const;

export type Goal =
  | { kind: 'rest' }
  | { kind: 'night'; mobs: number }
  | { kind: 'boss' }
  | { kind: 'event'; event: EventKind }
  /** A glowing ore spot ('סלע נוצץ', ADR-0043): tap walks there. The one nearest the saved avatar cell. */
  | { kind: 'ore'; oreId: number }
  | { kind: 'craft'; recipe: CraftId }
  | { kind: 'boss-progress'; missing: number }
  /** Word island: the villager's list quest. Math island: the builder's daily order (core/math-order.ts). */
  | { kind: 'quest' }
  | { kind: 'collect'; recipe: CraftId; missing: Drop[] }
  | { kind: 'mine' }
  // ── phase 2 (plan 2026-12-23, task C-ROUND) ──
  /** Math island: the ✨ awakened boss of a beaten biome is ready for its rematch (math-phase2-gameplay §3.2). */
  | { kind: 'rematch'; biome: MathBiomeId }
  /** Math island: a table row is ready to craft (its 10 cells at stone, none cracked). The lowest ready row. */
  | { kind: 'table-craft'; row: number }
  /** Math island: every row is crafted, the final window challenge is open. */
  | { kind: 'table-window' }
  /** Math island: a cracked table block to repair (the first one, and how many are cracked). */
  | { kind: 'table-repair'; factId: FactItemId; count: number }
  /** Math island: the closest unfinished row, a round or two away ("עוד 2 אבנים לשורת ה־5"). */
  | { kind: 'table-row'; row: number; missing: number }
  /** Word island: a citadel station opened and was never played ("תחנה חדשה במצודה!"). */
  | { kind: 'citadel-station'; station: CitadelStation }
  /** Word island: one more star on this station tier pays its one-off emerald, and a run can start now. */
  | { kind: 'citadel-star'; station: CitadelStation; tier: CitadelTier };

function missingFor(state: SaveState, recipe: Recipe): Drop[] {
  const out: Drop[] = [];
  for (const [id, n] of Object.entries(recipe.cost)) {
    const lack = (n ?? 0) - invCount(state, id as Drop['id']);
    if (lack > 0) out.push({ id: id as Drop['id'], count: lack });
  }
  return out;
}

/**
 * The citadel goal (spelling-advanced-gameplay §5), or null: the first opened station never played (the scroll only with
 * enough hearts, as it puts hearts at stake), else the first unpaid emerald tier at GOAL.citadelStarsInReach stars whose run
 * can start now (a key, or the station's free first run today). The scroll has no tiers and no emerald stars. Read-only.
 * Night and 0 hearts are handled before this is asked.
 */
function citadelGoal(state: SaveState, now: number): Goal | null {
  const c = state.citadel;
  if (!c || c.opened.length === 0) return null;
  for (const st of c.opened) {
    if (c.recent[st]?.length || c.stars[st]?.some((n) => n > 0)) continue;
    if (st === 'scroll' && state.hearts < CITADEL.scrollMinHearts) continue;
    return { kind: 'citadel-station', station: st };
  }
  const today = todayKey(now);
  for (const st of CITADEL_STATIONS) {
    if (st === 'scroll' || !c.opened.includes(st)) continue;
    if (c.keys <= 0 && c.dailyFree[st] === today) continue;
    const stars = c.stars[st] ?? [0, 0, 0];
    const paid = c.emeraldPaid[st] ?? [];
    const tier = CITADEL_TIERS.find((t, k) => stars[k] === GOAL.citadelStarsInReach && !paid.includes(t));
    if (tier) return { kind: 'citadel-star', station: st, tier };
  }
  return null;
}

/**
 * Priority: rest → night → boss ready → a waiting special event → a new citadel station / an emerald star in reach →
 * an ore spot → a new affordable recipe → boss almost awake →
 * villager quest → the closest new recipe (what's missing) → words until the boss → mine.
 * "New" recipe = the child owns none of its result yet. Recipes are taken in table order.
 */
export function nextGoal(
  state: SaveState, content: ContentItem[], biomes: readonly BiomeDef[], recipes: readonly Recipe[], now: number = Date.now(),
): Goal {
  if (mustRest(state)) return { kind: 'rest' };
  if (mobsWaiting(state)) return { kind: 'night', mobs: state.night.mobs.length };
  if (bossReady(state, content, biomes)) return { kind: 'boss' };
  // a waiting event (daily gift or boss map) is the next most exciting thing; read-only check
  const live = eventsVisible(state) ? liveOffers(state, now)[0] : undefined;
  if (live) return { kind: 'event', event: live.kind };
  // the citadel (phase 2): a chosen challenge, after the daily gift and before the ore spot (spelling-advanced §5)
  const cit = citadelGoal(state, now);
  if (cit) return cit;
  // an ore spot: an exciting, spelling-gated target on the island (rest and night returned above)
  const ore = nearestOre(state);
  if (ore !== null) return { kind: 'ore', oreId: ore };

  const fresh = recipes.filter((r) => recipeUnlocked(state, r) && invCount(state, r.id) === 0);
  const craftable = fresh.find((r) => affordable(state, r));
  if (craftable) return { kind: 'craft', recipe: craftable.id };

  const beaten = state.biomes.bossesBeaten.includes(state.biomes.current);
  const missingWords = beaten ? 0 : bossProgress(state, content, biomes).missing;
  if (missingWords > 0 && missingWords <= GOAL.bossCloseWords) return { kind: 'boss-progress', missing: missingWords };

  if (villagerList(state)) return { kind: 'quest' };

  let best: { recipe: Recipe; missing: Drop[]; total: number } | null = null;
  for (const r of fresh) {
    const missing = missingFor(state, r);
    const total = missing.reduce((a, d) => a + d.count, 0);
    if (total <= GOAL.collectMaxMissing && (!best || total < best.total)) best = { recipe: r, missing, total };
  }
  if (best) return { kind: 'collect', recipe: best.recipe.id, missing: best.missing };

  if (missingWords > 0) return { kind: 'boss-progress', missing: missingWords };
  return { kind: 'mine' };
}

/** The math island's goal priority (gameplay §5.3). No events or list quests there in phase 1. */
export const MATH_GOAL = {
  /**
   * 'quest' here is the builder's daily order (the math island has no list quests). Before the island's first
   * completed math round (explore.miningRoundsDone === 0) everything after rest and night is replaced by 'mine'.
   */
  order: ['rest', 'night', 'boss', 'ore', 'quest', 'craft', 'boss-progress', 'mine'] as const satisfies readonly Goal['kind'][],
  /**
   * Phase 2: the full order. The first 'boss-progress' is "boss almost ready" (≤ bossCloseLevels missing), the second the
   * far boss progress. The table goals sit between them (math-phase2-gameplay §1.6) and only once the frame has its
   * foundation; the rematch right after a ready boss (§3.2).
   */
  fullOrder: [
    'rest', 'night', 'boss', 'rematch', 'ore', 'quest', 'craft', 'boss-progress',
    'table-craft', 'table-window', 'table-repair', 'table-row', 'boss-progress', 'mine',
  ] as const satisfies readonly Goal['kind'][],
  /**
   * "Boss almost ready" on the math island: at most this many level items (plus the valley facts gate) missing. 2 levels is
   * about one or two rounds at the usual pace (a level is learned in 1–2 rounds), the same horizon as GOAL.tableCloseCells.
   */
  bossCloseLevels: 2,
} as const;

/** The ready rematch of an awakened biome (the current biome first, then the awakened order), or null. Read-only. */
function readyRematch(state: SaveState, cat: MathCatalog): MathBiomeId | null {
  const awake = state.mathGates?.awakened ?? [];
  if (awake.length === 0) return null;
  const cur = state.biomes.current as MathBiomeId;
  const order = awake.includes(cur) ? [cur, ...awake.filter((b) => b !== cur)] : awake;
  return order.find((b) => rematchReady(state, cat, b)) ?? null;
}

/**
 * The table goal (math-phase2-gameplay §1.6), or null: a row ready to craft (the lowest) or the final window > a cracked
 * block > the closest row when ≤ GOAL.tableCloseCells cells are missing. Asked only once the frame has its foundation (its
 * first visit), so a math island that has not met the table keeps the phase-1 goals. Read-only.
 */
function tableGoal(state: SaveState, cat: MathCatalog): Goal | null {
  if (!state.table?.foundationGiven) return null;
  const view = tableView(state, cat);
  const ready = [...view.readyRows].sort((a, b) => a - b)[0];
  if (ready !== undefined) return { kind: 'table-craft', row: ready };
  if (view.windowReady) return { kind: 'table-window' };
  const crack = view.cracked[0];
  if (crack) return { kind: 'table-repair', factId: crack, count: view.cracked.length };
  if (view.complete) return null;
  const close = closestRow(state, cat);
  if (close && close.missing > 0 && close.missing <= GOAL.tableCloseCells) return { kind: 'table-row', row: close.row, missing: close.missing };
  return null;
}

/** The ore spot nearest the saved avatar cell, or null. */
function nearestOre(state: SaveState): number | null {
  const a = state.world.avatar;
  const best = exploreOf(state).ores.reduce<{ id: number; d: number } | null>((acc, o) => {
    const d = Math.hypot(o.x - a.x, o.z - a.z);
    return !acc || d < acc.d ? { id: o.id, d } : acc;
  }, null);
  return best ? best.id : null;
}

/**
 * The math island's goal (call only while the child is on it): rest → night → mine until the first completed math
 * round (the quarry first, §7.6 0:05) → boss ready → a ready rematch (✨, phase 2) → ore (the minecart
 * ride) → the builder's order ({ kind: 'quest' }; the UI routes it to math-order) → a new affordable recipe → boss almost
 * ready (≤ MATH_GOAL.bossCloseLevels) → the table (phase 2: row to craft / window > crack > closest row) → boss progress
 * ("עוד N שלבים") → mine.
 * Boss progress shows whenever the current boss is not beaten (a named goal from the first round, §7.6); its
 * `missing` counts level items, plus the valley's facts gate. Recipes are the word island's (pass the same table as
 * nextGoal; they unlock with the word island's biomes, ADR-0050). Read-only.
 */
export function nextMathGoal(state: SaveState, cat: MathCatalog, now: number, recipes: readonly Recipe[] = []): Goal {
  if (mustRest(state)) return { kind: 'rest' };
  if (mobsWaiting(state)) return { kind: 'night', mobs: state.night.mobs.length };
  // first visit: the quarry first ('כורים במחצבה', §7.6 0:05); the welcome gift's wood must not lead to crafting
  if (exploreOf(state).miningRoundsDone === 0) return { kind: 'mine' };
  if (mathBossReady(state, cat)) return { kind: 'boss' };
  const rematch = readyRematch(state, cat);
  if (rematch) return { kind: 'rematch', biome: rematch };
  const ore = nearestOre(state);
  if (ore !== null) return { kind: 'ore', oreId: ore };
  if (mathOrderReady(state, now)) return { kind: 'quest' };
  const craftable = recipes.find((r) => recipeUnlocked(state, r) && invCount(state, r.id) === 0 && affordable(state, r));
  if (craftable) return { kind: 'craft', recipe: craftable.id };
  const beaten = state.biomes.bossesBeaten.includes(state.biomes.current);
  const missing = beaten ? 0 : mathBossProgress(state, cat).missing;
  if (missing > 0 && missing <= MATH_GOAL.bossCloseLevels) return { kind: 'boss-progress', missing };
  const table = tableGoal(state, cat);
  if (table) return table;
  if (missing > 0) return { kind: 'boss-progress', missing };
  return { kind: 'mine' };
}
