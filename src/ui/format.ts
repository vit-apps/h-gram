/** Small pure formatting / rule-display helpers (no DOM). */
import type { BiomeDef, BiomeId, BlockId, ContentItem, InventoryId, SaveState } from '../core/types';
import type { MobKind } from '../app/contracts';
import { bossProgress } from '../core/progression';

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/** XP level = floor(sqrt(xp/10)) (cosmetic, plan Game rules). */
export function xpInfo(xp: number): { level: number; pct: number; into: number; span: number } {
  const safe = Math.max(0, xp);
  const level = Math.floor(Math.sqrt(safe / 10));
  const base = level * level * 10;
  const next = (level + 1) * (level + 1) * 10;
  const span = next - base;
  const into = safe - base;
  return { level, pct: clamp(into / span, 0, 1), into, span };
}

const MOB_KINDS: MobKind[] = ['slime', 'skeleton', 'spider', 'zombie', 'ghost', 'golem'];

/** Stable creature look per word (FNV-1a hash). */
export function mobKindFor(itemId: string): MobKind {
  let hash = 2166136261;
  for (let i = 0; i < itemId.length; i += 1) {
    hash ^= itemId.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return MOB_KINDS[hash % MOB_KINDS.length]!;
}

export const MOB_ID_PREFIX = 'mob-';
export const mobIdFor = (itemId: string): string => `${MOB_ID_PREFIX}${itemId}`;
export const itemIdOfMob = (mobId: string): string =>
  mobId.startsWith(MOB_ID_PREFIX) ? mobId.slice(MOB_ID_PREFIX.length) : mobId;

/** Fixed order for hotbar / bag grids (placeable blocks only, most common first). */
export const PLACEABLE_ORDER: BlockId[] = [
  'grass', 'dirt', 'stone', 'wood', 'planks', 'leaves', 'sand', 'sandstone', 'cactus', 'snow', 'ice',
  'glass', 'brick', 'coal-ore', 'iron-ore', 'gold-ore', 'diamond-ore', 'iron-block', 'gold-block',
  'diamond-block', 'emerald-block', 'lava-rock', 'glow-stone', 'wool-white', 'wool-red', 'wool-blue',
  'wool-yellow', 'flower', 'torch', 'door', 'bed', 'chest', 'lantern', 'fence', 'bookshelf', 'crafting-table',
  // math island blocks (welcome chest and quests)
  'number-stone', 'terracotta', 'rail', 'rock-band', 'beam', 'slate', 'well-stone', 'water-glass',
];

export const MATERIAL_ORDER: InventoryId[] = [
  'stick', 'coal', 'iron', 'gold', 'diamond', 'emerald', 'string', 'apple', 'golden-apple',
];

/** Tools live in the same inventory map (cast: InventoryId does not list them). */
export const TOOL_ORDER: string[] = ['sword', 'pickaxe', 'shield'];

export const HOTBAR_SIZE = 9;

const PLACEABLE_SET = new Set<string>(PLACEABLE_ORDER);
export const isPlaceable = (id: string): id is BlockId => PLACEABLE_SET.has(id);

/**
 * Keep the hotbar in sync with the inventory: drop blocks that ran out, then
 * fill free slots with placeable blocks the child owns (common first).
 */
export function syncHotbar(slots: readonly BlockId[], inventory: Partial<Record<string, number>>): BlockId[] {
  const next = slots.filter((id) => (inventory[id] ?? 0) > 0);
  for (const id of PLACEABLE_ORDER) {
    if (next.length >= HOTBAR_SIZE) break;
    if ((inventory[id] ?? 0) > 0 && !next.includes(id)) next.push(id);
  }
  return next;
}

/** Put `id` first in the hotbar (the last slot falls off when full). */
export function pinToHotbar(slots: readonly BlockId[], id: BlockId): BlockId[] {
  return [id, ...slots.filter((s) => s !== id)].slice(0, HOTBAR_SIZE);
}

/** Share of a biome's built-in items at mastery level >= 2 (boss gate display). */
export function biomeProgress(
  content: readonly ContentItem[],
  state: SaveState,
  biome: BiomeId,
): { done: number; total: number; pct: number } {
  let total = 0;
  let done = 0;
  for (const item of content) {
    if (item.source !== 'builtin' || item.biome !== biome) continue;
    total += 1;
    if ((state.progress[item.id]?.level ?? 0) >= 2) done += 1;
  }
  return { done, total, pct: total === 0 ? 0 : done / total };
}

/**
 * Boss progress of ANY biome on the one scale everywhere (ready / needed learned words), from the
 * core `bossProgress` (which only looks at `biomes.current`).
 */
export function biomeBossProgress(
  content: ContentItem[],
  state: SaveState,
  biomes: readonly BiomeDef[],
  biome: BiomeId,
): { ready: number; needed: number; missing: number; pct: number } {
  const probe: SaveState = { ...state, biomes: { ...state.biomes, current: biome } };
  const bp = bossProgress(probe, content, biomes);
  return { ready: Math.min(bp.ready, bp.needed), needed: bp.needed, missing: bp.missing, pct: bp.needed === 0 ? 0 : Math.min(1, bp.ready / bp.needed) };
}

/** The block that "breaks" when this material drops (what the cracking block looks like in a mining round). */
export function blockForDrop(id: string): BlockId {
  switch (id) {
    case 'coal': return 'coal-ore';
    case 'iron': return 'iron-ore';
    case 'gold': return 'gold-ore';
    case 'diamond': return 'diamond-ore';
    case 'emerald': return 'emerald-block';
    case 'stick': return 'wood';
    case 'string': return 'wool-white';
    case 'apple':
    case 'golden-apple': return 'leaves';
    default: return isPlaceable(id) ? id : 'stone';
  }
}

/** Particle palette name for a block that is breaking. */
export function paletteForBlock(id: BlockId): 'stone' | 'dirt' | 'grass' | 'gold' {
  switch (id) {
    case 'dirt': case 'wood': case 'planks': case 'sand': case 'sandstone': case 'door': case 'bed': case 'chest': case 'fence': case 'bookshelf': case 'crafting-table': case 'brick':
      return 'dirt';
    case 'grass': case 'leaves': case 'cactus': case 'flower': case 'wool-white': case 'wool-red': case 'wool-blue': case 'wool-yellow':
      return 'grass';
    case 'gold-ore': case 'gold-block': case 'diamond-ore': case 'diamond-block': case 'emerald-block': case 'glow-stone': case 'torch': case 'lantern':
      return 'gold';
    default: return 'stone';
  }
}

/** Add `n` of `id` into a drop tally. */
export function tally(into: Map<string, number>, id: string, n: number): void {
  into.set(id, (into.get(id) ?? 0) + n);
}

export interface DropLike { id: string; count: number }

/** Sum drops of the same id, keeping first-seen order. */
export function mergeDrops<T extends DropLike>(drops: readonly T[]): T[] {
  const out: T[] = [];
  for (const d of drops) {
    const found = out.find((o) => o.id === d.id);
    if (found) found.count += d.count;
    else out.push({ ...d });
  }
  return out;
}
