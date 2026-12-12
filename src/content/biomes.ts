import type { BiomeDef } from '../core/types';

/**
 * Biome table, exactly as in design/plans/2026-12-13-h-gram-build-plan.md ("Biomes, content volume, recipes").
 * bossThreshold: meadow 0.35, other biomes 0.5 (lead decision, game designer pacing analysis).
 */
export const BIOMES: BiomeDef[] = [
  {
    id: 'meadow', order: 0, grades: [2], bossThreshold: 0.35, rewardSkin: 'explorer',
    blocks: ['grass', 'dirt', 'stone', 'wood', 'planks', 'leaves', 'flower', 'crafting-table', 'door', 'bed', 'torch', 'fence'],
  },
  {
    id: 'forest', order: 1, grades: [2, 3], bossThreshold: 0.5, rewardSkin: 'knight',
    blocks: ['chest', 'bookshelf', 'wool-white', 'wool-red', 'wool-blue', 'wool-yellow'],
  },
  {
    id: 'desert', order: 2, grades: [3], bossThreshold: 0.5, rewardSkin: 'desert-runner',
    blocks: ['sand', 'sandstone', 'cactus', 'glass', 'brick'],
  },
  {
    id: 'mountains', order: 3, grades: [3, 4], bossThreshold: 0.5, rewardSkin: 'mountain-climber',
    blocks: ['snow', 'ice', 'iron-ore', 'iron-block', 'lantern'],
  },
  {
    id: 'caves', order: 4, grades: [4], bossThreshold: 0.5, rewardSkin: 'miner',
    blocks: ['coal-ore', 'gold-ore', 'gold-block', 'glow-stone'],
  },
  {
    id: 'fire', order: 5, grades: [5], bossThreshold: 0.5, rewardSkin: 'fire-hero',
    blocks: ['lava-rock', 'diamond-ore', 'diamond-block', 'emerald-block'],
  },
];

/** Boss kind per biome (plan table); used by art/ui. */
export const BIOME_BOSS = {
  meadow: 'treant', forest: 'stone-giant', desert: 'sand-worm',
  mountains: 'yeti', caves: 'cave-dragon', fire: 'fire-king',
} as const;

/** Planned content volume per biome (words / sentences), ±10% allowed. */
export const BIOME_VOLUME = {
  meadow: { words: 130, sentences: 20 },
  forest: { words: 140, sentences: 40 },
  desert: { words: 140, sentences: 45 },
  mountains: { words: 140, sentences: 50 },
  caves: { words: 130, sentences: 50 },
  fire: { words: 120, sentences: 45 },
} as const;
