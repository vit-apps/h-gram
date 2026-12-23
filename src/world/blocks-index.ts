/**
 * Block id ↔ byte mapping for the saved voxel grid. Byte = index + 1; 0 = air.
 * APPEND ONLY: reordering breaks every saved world.
 */
import type { BlockId } from '../core/types';

export const BLOCK_IDS: readonly BlockId[] = [
  'grass', 'dirt', 'stone', 'wood', 'planks', 'leaves', 'sand', 'sandstone', 'cactus',
  'snow', 'ice', 'glass', 'brick', 'coal-ore', 'iron-ore', 'gold-ore', 'diamond-ore',
  'iron-block', 'gold-block', 'diamond-block', 'emerald-block', 'lava-rock', 'glow-stone',
  'wool-red', 'wool-blue', 'wool-yellow', 'wool-white', 'flower', 'torch', 'door', 'bed',
  'chest', 'lantern', 'fence', 'bookshelf', 'crafting-table',
  // math island (bytes 37..44)
  'number-stone', 'terracotta', 'rail', 'rock-band', 'beam', 'slate', 'well-stone', 'water-glass',
  // math phase 2 (bytes 45..50; append only)
  'cascade-stone', 'hay', 'crystal', 'temple-stone', 'market-stall', 'number-lamp',
];

const BYTE_OF = new Map<BlockId, number>(BLOCK_IDS.map((id, i) => [id, i + 1]));

export function blockToByte(id: BlockId): number {
  const b = BYTE_OF.get(id);
  if (b === undefined) throw new Error(`unknown block ${id}`);
  return b;
}

export function byteToBlock(b: number): BlockId | null {
  if (b <= 0) return null;
  return BLOCK_IDS[b - 1] ?? null;
}
