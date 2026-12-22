import type { BiomeDef, ContentItem, CraftId, MathCatalog, Recipe, SaveState } from './types';
import type { Drop } from './economy';
import { affordable, invCount, mobsWaiting, recipeUnlocked } from './economy';
import { mustRest } from './hearts';
import { bossProgress, bossReady } from './progression';
import { villagerList } from './quests';
import { eventsVisible, liveOffers, type EventKind } from './events';
import { exploreOf } from './explore';
import { mathBossProgress, mathBossReady } from './math-progression';
import { mathOrderReady } from './math-order';

/**
 * "What should I do next?" for the world screen. Pure; the UI turns it into one goal chip.
 * See design/specs/game-rules-tuning.md ("Wave 4 fun pass").
 */
export const GOAL = {
  /** Point at the boss once this few learned words are missing. */
  bossCloseWords: 5,
  /** A recipe counts as "close" when at most this many materials are missing in total. */
  collectMaxMissing: 6,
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
  | { kind: 'mine' };

function missingFor(state: SaveState, recipe: Recipe): Drop[] {
  const out: Drop[] = [];
  for (const [id, n] of Object.entries(recipe.cost)) {
    const lack = (n ?? 0) - invCount(state, id as Drop['id']);
    if (lack > 0) out.push({ id: id as Drop['id'], count: lack });
  }
  return out;
}

/**
 * Priority: rest → night → boss ready → a waiting special event → an ore spot → a new affordable recipe → boss almost awake →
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
} as const;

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
 * round (the quarry first, §7.6 0:05) → boss ready → ore (the minecart
 * ride) → the builder's order ({ kind: 'quest' }; the UI routes it to math-order) → a new affordable recipe → boss progress ("עוד N שלבים") → mine.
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
  const ore = nearestOre(state);
  if (ore !== null) return { kind: 'ore', oreId: ore };
  if (mathOrderReady(state, now)) return { kind: 'quest' };
  const craftable = recipes.find((r) => recipeUnlocked(state, r) && invCount(state, r.id) === 0 && affordable(state, r));
  if (craftable) return { kind: 'craft', recipe: craftable.id };
  const beaten = state.biomes.bossesBeaten.includes(state.biomes.current);
  const missing = beaten ? 0 : mathBossProgress(state, cat).missing;
  if (missing > 0) return { kind: 'boss-progress', missing };
  return { kind: 'mine' };
}
