import type {
  AnyBiomeId, BiomeDef, BiomeId, BlockId, CraftId, ExerciseType, InventoryId, ItemProgress, Recipe, Rng, SaveState, SkinId,
  ContentItem,
} from './types';

/**
 * Drops, inventory, crafting, building, trades, XP. Pure rules; no DOM.
 * rollDrop / perfectRoundBonus / mobDrop are pure: apply their result with applyDrops.
 */

export type ToolId = 'sword' | 'pickaxe' | 'shield';
/** Anything that can sit in the inventory. Tools are stored under their CraftId key. */
export type StackId = InventoryId | ToolId;
export interface Drop { id: InventoryId; count: number }

/** The inventory record typed loosely so tools (CraftId ∖ InventoryId) fit. */
function inv(state: SaveState): Record<string, number> {
  return state.inventory as Record<string, number>;
}

export function invCount(state: SaveState, id: StackId | CraftId): number {
  return inv(state)[id] ?? 0;
}

export function hasTool(state: SaveState, tool: ToolId): boolean {
  return invCount(state, tool) > 0;
}

export function addInv(state: SaveState, id: StackId | CraftId, n: number): void {
  if (!(n > 0)) return;
  const i = inv(state);
  i[id] = (i[id] ?? 0) + Math.floor(n);
}

/** Removes n if available; false (and no change) otherwise. */
export function takeInv(state: SaveState, id: StackId | CraftId, n: number): boolean {
  const i = inv(state);
  const have = i[id] ?? 0;
  if (n <= 0) return true;
  if (have < n) return false;
  const left = have - n;
  if (left === 0) delete i[id];
  else i[id] = left;
  return true;
}

export function applyDrops(state: SaveState, drops: readonly Drop[]): void {
  for (const d of drops) addInv(state, d.id, d.count);
}

// ───────────── drops ─────────────

/** Weighted common-block table per biome. Wood is in every biome so planks never run dry. */
export const COMMON_DROPS: Record<AnyBiomeId, readonly [BlockId, number][]> = {
  meadow: [['grass', 2], ['dirt', 2], ['wood', 3], ['flower', 2], ['leaves', 1]],
  forest: [['wood', 4], ['leaves', 2], ['dirt', 1], ['flower', 2]],
  desert: [['sand', 4], ['sandstone', 2], ['cactus', 1], ['wood', 1]],
  mountains: [['snow', 3], ['stone', 3], ['ice', 1], ['wood', 1]],
  caves: [['stone', 4], ['dirt', 1], ['wood', 2]],
  fire: [['lava-rock', 3], ['stone', 2], ['wood', 1]],
  // math island (gameplay §3.2; game-designer C3, see game-rules-tuning.md "Math island")
  quarry: [['number-stone', 3], ['terracotta', 2], ['wood', 3], ['stone', 1]],
  canyon: [['rock-band', 3], ['sand', 2], ['wood', 2], ['stone', 1]],
  valley: [['rail', 2], ['grass', 2], ['wood', 3], ['coal-ore', 0.5]],
  towers: [['beam', 3], ['slate', 2], ['brick', 1], ['wood', 2]],
  wells: [['well-stone', 2], ['water-glass', 2], ['flower', 2], ['grass', 1], ['wood', 2]],
  // phase 2 (C-RULES; game-rules-tuning.md "Math phase 2"): the signature block heaviest, wood everywhere, no rare
  // trade block (glass, brick) and never the table lamp (a row reward only)
  falls: [['cascade-stone', 3], ['water-glass', 2], ['flower', 1], ['grass', 1], ['wood', 2]],
  farm: [['hay', 3], ['fence', 2], ['grass', 2], ['wood', 3], ['flower', 1]],
  temple: [['temple-stone', 3], ['crystal', 1], ['stone', 2], ['wood', 2]],
  village: [['market-stall', 3], ['wool-red', 1], ['wool-yellow', 1], ['dirt', 1], ['wood', 3]],
};

export const DROP = {
  commonCount: 3,
  stickChance: 0.5,   // wood/leaves → +1 stick
  stringChance: 0.5,  // flower → +1 string
  tier1CoalChance: 0.15,
  tier2CoalChance: 0.3,
  tier3IronChance: 0.4,
  tier4GoldChance: 0.4,
  tier5DiamondChance: 0.25,
  /** Rare (tier 3+) chances are multiplied by this while night mobs wait. */
  nightRareFactor: 0.5,
  mobStringChance: 0.5,
} as const;

export function itemTier(item: Pick<ContentItem, 'grade'>, p?: Pick<ItemProgress, 'level'>): number {
  return Math.max(0, item.grade - 2) + Math.floor((p?.level ?? 0) / 2);
}

function weighted<T>(table: readonly [T, number][], rng: Rng): T {
  const total = table.reduce((s, [, w]) => s + w, 0);
  let r = rng.next() * total;
  for (const [v, w] of table) {
    r -= w;
    if (r < 0) return v;
  }
  return (table[table.length - 1] as [T, number])[0];
}

/** A common stack of the current biome (of the island the child is on), with the stick/string side drops. Pure. */
export function commonDrop(state: SaveState, rng: Rng, count: number = DROP.commonCount): Drop[] {
  const block = weighted(COMMON_DROPS[state.biomes.current], rng);
  const out: Drop[] = [{ id: block, count }];
  if ((block === 'wood' || block === 'leaves') && rng.next() < DROP.stickChance) out.push({ id: 'stick', count: 1 });
  if (block === 'flower' && rng.next() < DROP.stringChance) out.push({ id: 'string', count: 1 });
  return out;
}

export function mobsWaiting(state: SaveState): boolean {
  return state.night.active && state.night.mobs.length > 0;
}

/**
 * Drop for one correct mining answer. Pure (apply with applyDrops).
 * tier = (grade-2) + floor(level/2); pass the progress as it was when the exercise was shown.
 * Pickaxe adds +1 to every stack; tier-3+ rare chances are halved while mobs wait.
 */
export function rollDrop(item: ContentItem, p: ItemProgress | undefined, state: SaveState, rng: Rng): Drop[] {
  return withPickaxe(state, tierDrop(itemTier(item, p), state, rng));
}

/**
 * The tier table shared by word drops (rollDrop) and math drops (core/math-economy.ts), without the pickaxe.
 * Tier ≤ 1: a common stack of `commonCount` (+ coal at tier 1); 2: stone/planks ×2 (+ coal); 3: iron or stone ×2;
 * 4: gold or iron; 5: diamond or gold. Rare (tier 3+) chances use nightRareFactor while the current island's mobs wait.
 */
export function tierDrop(tier: number, state: SaveState, rng: Rng, commonCount: number = DROP.commonCount): Drop[] {
  const rare = mobsWaiting(state) ? DROP.nightRareFactor : 1;
  let out: Drop[];
  if (tier <= 1) {
    out = commonDrop(state, rng, commonCount);
    if (tier === 1 && rng.next() < DROP.tier1CoalChance) out.push({ id: 'coal', count: 1 });
  } else if (tier === 2) {
    out = [{ id: rng.next() < 0.5 ? 'stone' : 'planks', count: 2 }];
    if (rng.next() < DROP.tier2CoalChance) out.push({ id: 'coal', count: 1 });
  } else if (tier === 3) {
    out = rng.next() < DROP.tier3IronChance * rare ? [{ id: 'iron', count: 1 }] : [{ id: 'stone', count: 2 }];
  } else if (tier === 4) {
    out = [{ id: rng.next() < DROP.tier4GoldChance * rare ? 'gold' : 'iron', count: 1 }];
  } else {
    out = [{ id: rng.next() < DROP.tier5DiamondChance * rare ? 'diamond' : 'gold', count: 1 }];
  }
  return out;
}

/** The pickaxe adds +1 to every stack. */
export function withPickaxe(state: SaveState, drops: Drop[]): Drop[] {
  return hasTool(state, 'pickaxe') ? drops.map((d) => ({ id: d.id, count: d.count + 1 })) : drops;
}

/** Rarity rank used by the perfect-round bonus (higher = rarer). */
export const RARITY: Partial<Record<InventoryId, number>> = {
  emerald: 10, diamond: 9, gold: 8, iron: 7, coal: 6, string: 5, stick: 4, planks: 3, stone: 3,
};

/** Perfect round (5/5): +1 of the rarest material dropped that round, plus +1 apple. Pure. */
export function perfectRoundBonus(drops: readonly Drop[], _state: SaveState): Drop[] {
  let best: InventoryId | null = null;
  let bestRank = -1;
  for (const d of drops) {
    const r = RARITY[d.id] ?? 1;
    if (r > bestRank) { best = d.id; bestRank = r; }
  }
  const out: Drop[] = [];
  if (best) out.push({ id: best, count: 1 });
  out.push({ id: 'apple', count: 1 });
  return out;
}

/** Drop for defeating a night mob: a common drop of the current biome, often with string. Pure. */
export function mobDrop(state: SaveState, rng: Rng): Drop[] {
  const out = commonDrop(state, rng);
  if (rng.next() < DROP.mobStringChance && !out.some((d) => d.id === 'string')) out.push({ id: 'string', count: 1 });
  return out;
}

// ───────────── XP ─────────────

export const XP = { correct: 2, perfectRound: 5, mob: 3 } as const;

export function addXp(state: SaveState, n: number): void {
  state.xp += Math.max(0, n);
}

/** Cosmetic XP level. */
export function xpLevel(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 10));
}

/** XP progress inside the current level, 0..1 (for the XP bar). */
export function xpFraction(xp: number): number {
  const l = xpLevel(xp);
  const lo = 10 * l * l;
  const hi = 10 * (l + 1) * (l + 1);
  return (xp - lo) / (hi - lo);
}

// ───────────── crafting ─────────────

/**
 * Unlocked biomes of every island the child has visited, by island (ADR-0050). The current island is the top
 * level; the others are parked. Read directly (not via core/islands.ts) to keep this module free of import cycles.
 */
function unlockedByIsland(state: SaveState): { word: readonly AnyBiomeId[]; all: Set<AnyBiomeId> } {
  const parked = state.parked ?? {};
  const word = state.currentIsland === 'math' ? parked.word?.biomes.unlocked ?? [] : state.biomes.unlocked;
  const all = new Set<AnyBiomeId>(state.biomes.unlocked);
  for (const isl of Object.values(parked)) for (const b of isl?.biomes.unlocked ?? []) all.add(b);
  return { word, all };
}

/**
 * Recipes unlock with the WORD island's biomes, wherever the child is (ADR-0050): the math island uses the same
 * recipes, so a recipe open on the word island is open on the math island too, and the math biomes open none.
 */
export function recipeUnlocked(state: SaveState, recipe: Recipe): boolean {
  return unlockedByIsland(state).word.includes(recipe.biome);
}

export function affordable(state: SaveState, recipe: Recipe): boolean {
  return Object.entries(recipe.cost).every(([id, n]) => invCount(state, id as InventoryId) >= (n ?? 0));
}

/** The recipe's biome is unlocked and the inventory covers its cost. */
export function canCraft(state: SaveState, recipe: Recipe): boolean {
  return recipeUnlocked(state, recipe) && affordable(state, recipe);
}

/** Pays the cost and adds `yields` of the result. No-op if the cost can't be paid. Call only after a correct answer. */
export function payRecipe(state: SaveState, recipe: Recipe): void {
  if (!affordable(state, recipe)) return;
  for (const [id, n] of Object.entries(recipe.cost)) takeInv(state, id as InventoryId, n ?? 0);
  addInv(state, recipe.id, recipe.yields);
}

/** Crafting exercise: hear-type, or hear-tiles while the recipe word is below level 4. */
export function craftExerciseType(p?: ItemProgress): ExerciseType {
  return (p?.level ?? 0) >= 4 ? 'hear-type' : 'hear-tiles';
}

// ───────────── building ─────────────

/** Place: uses 1 of the block. False if none in the inventory. */
export function placeBlock(state: SaveState, block: BlockId): boolean {
  if (!takeInv(state, block, 1)) return false;
  state.stats.blocksPlaced += 1;
  return true;
}

/**
 * Break: returns the block to the inventory. The island's bottom layer (y = 0) can't be broken.
 * @deprecated Since ADR-0043 the world screen uses `breakToDrop` (core/explore.ts): the block falls on the ground
 * and is collected by walking over it. Kept for back-compat (old callers and tests).
 */
export function breakBlock(state: SaveState, block: BlockId, y: number): boolean {
  if (y <= 0) return false;
  addInv(state, block, 1);
  return true;
}

// ───────────── villager trades ─────────────

export const TRADE = { blocksPerEmerald: 4, skinCost: 5 } as const;
export const TRADE_SKINS: readonly SkinId[] = ['ninja', 'astronaut'];
/** Rare blocks the villager offers (only those of unlocked biomes are tradeable). */
export const RARE_TRADE_BLOCKS: readonly BlockId[] = [
  // Meadow: so the first emerald from the villager already buys something fun (lead, 2026-12-13).
  'torch', 'bed', 'door',
  'glass', 'brick', 'bookshelf', 'lantern', 'iron-block', 'glow-stone', 'gold-block', 'diamond-block', 'emerald-block',
];

/** Anything with an id and a block list: word BiomeDefs and math MathBiomeDefs both fit. */
export type BiomeBlocks = Pick<BiomeDef, 'blocks'> & { id: AnyBiomeId };

/**
 * Rare blocks the villager trades: those of every unlocked biome on EITHER island (ADR-0050), so the word trades
 * stay reachable from the math island. Pass the word biomes, the math biomes, or both.
 */
export function tradeableBlocks(state: SaveState, biomes: readonly BiomeBlocks[]): BlockId[] {
  const open = unlockedByIsland(state).all;
  const unlocked = new Set<BlockId>();
  for (const b of biomes) if (open.has(b.id)) for (const id of b.blocks) unlocked.add(id);
  return RARE_TRADE_BLOCKS.filter((b) => unlocked.has(b));
}

/** 1 emerald → 4 of an unlocked rare block. */
export function tradeEmeraldForBlocks(state: SaveState, block: BlockId, biomes: readonly BiomeBlocks[]): boolean {
  if (!tradeableBlocks(state, biomes).includes(block)) return false;
  if (!takeInv(state, 'emerald', 1)) return false;
  addInv(state, block, TRADE.blocksPerEmerald);
  return true;
}

/** 5 emeralds → ninja or astronaut skin (if not owned). */
export function tradeEmeraldsForSkin(state: SaveState, skin: SkinId): boolean {
  if (!TRADE_SKINS.includes(skin) || state.skins.includes(skin)) return false;
  if (!takeInv(state, 'emerald', TRADE.skinCost)) return false;
  state.skins.push(skin);
  return true;
}
