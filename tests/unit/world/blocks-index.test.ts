import { describe, expect, it } from 'vitest';
import { BLOCK_IDS, blockToByte, byteToBlock } from '../../../src/world/blocks-index';

describe('blocks-index', () => {
  it('lists every block id once', () => {
    expect(BLOCK_IDS.length).toBe(50);
    expect(new Set(BLOCK_IDS).size).toBe(BLOCK_IDS.length);
  });

  it('keeps the byte of every pre-math block (append-only; saved worlds decode identically)', () => {
    // literal snapshot of the 36 v1 ids in byte order (byte = index + 1). Never edit these lines.
    const V1 = [
      'grass', 'dirt', 'stone', 'wood', 'planks', 'leaves', 'sand', 'sandstone', 'cactus',
      'snow', 'ice', 'glass', 'brick', 'coal-ore', 'iron-ore', 'gold-ore', 'diamond-ore',
      'iron-block', 'gold-block', 'diamond-block', 'emerald-block', 'lava-rock', 'glow-stone',
      'wool-red', 'wool-blue', 'wool-yellow', 'wool-white', 'flower', 'torch', 'door', 'bed',
      'chest', 'lantern', 'fence', 'bookshelf', 'crafting-table',
    ] as const;
    expect(BLOCK_IDS.slice(0, 36)).toEqual(V1);
    V1.forEach((id, i) => {
      expect(blockToByte(id)).toBe(i + 1);
      expect(byteToBlock(i + 1)).toBe(id);
    });
    expect(blockToByte('crafting-table')).toBe(36);
  });

  it('appends the 8 math blocks at bytes 37..44', () => {
    const MATH = ['number-stone', 'terracotta', 'rail', 'rock-band', 'beam', 'slate', 'well-stone', 'water-glass'] as const;
    expect(BLOCK_IDS.slice(36, 44)).toEqual(MATH);
    // math phase 2, bytes 45..50 (append only)
    expect(BLOCK_IDS.slice(44)).toEqual(['cascade-stone', 'hay', 'crystal', 'temple-stone', 'market-stall', 'number-lamp']);
    expect(blockToByte('number-lamp')).toBe(50);
    MATH.forEach((id, i) => {
      expect(blockToByte(id)).toBe(37 + i);
      expect(byteToBlock(37 + i)).toBe(id);
    });
    expect(byteToBlock(51)).toBeNull();
  });

  it('round-trips every block through its byte (index + 1)', () => {
    BLOCK_IDS.forEach((id, i) => {
      expect(blockToByte(id)).toBe(i + 1);
      expect(byteToBlock(i + 1)).toBe(id);
    });
  });

  it('keeps the first ids stable for saved worlds', () => {
    expect(blockToByte('grass')).toBe(1);
    expect(blockToByte('dirt')).toBe(2);
    expect(blockToByte('stone')).toBe(3);
  });

  it('maps 0 and unknown bytes to null', () => {
    expect(byteToBlock(0)).toBeNull();
    expect(byteToBlock(200)).toBeNull();
    expect(byteToBlock(-1)).toBeNull();
  });
});
