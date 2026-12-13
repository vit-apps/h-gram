import type { BiomeDef, ContentItem, CraftId, Recipe, SaveState } from './types';
import type { Drop } from './economy';
import { affordable, invCount, mobsWaiting, recipeUnlocked } from './economy';
import { mustRest } from './hearts';
import { bossProgress, bossReady } from './progression';
import { villagerList } from './quests';
import { eventsVisible, liveOffers, type EventKind } from './events';
import { exploreOf } from './explore';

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
  const a = state.world.avatar;
  const ore = exploreOf(state).ores.reduce<{ id: number; d: number } | null>((best, o) => {
    const d = Math.hypot(o.x - a.x, o.z - a.z);
    return !best || d < best.d ? { id: o.id, d } : best;
  }, null);
  if (ore) return { kind: 'ore', oreId: ore.id };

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
