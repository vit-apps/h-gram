import { describe, expect, it } from 'vitest';
import type { BiomeId, BlockId } from '../../../src/core/types';
import { BIOME_PALETTE, WORLD_SIZE, expandWorld, generateIsland } from '../../../src/world/gen';
import { VoxelGrid } from '../../../src/world/grid';
import { blockToByte, byteToBlock } from '../../../src/world/blocks-index';

const grid = (w: ReturnType<typeof generateIsland>) => VoxelGrid.fromSave(w);
const ALL: BiomeId[] = ['meadow', 'forest', 'desert', 'mountains', 'caves', 'fire'];

describe('generateIsland', () => {
  it('is 32×16×32 and deterministic per seed', () => {
    const a = generateIsland(42);
    const b = generateIsland(42);
    expect(a.size).toEqual([32, 16, 32]);
    expect(WORLD_SIZE).toEqual([32, 16, 32]);
    expect(a.blocks).toBe(b.blocks);
    expect(a.avatar).toEqual(b.avatar);
    expect(generateIsland(43).blocks).not.toBe(a.blocks);
  });

  it('builds a meadow island of radius about 7 around the center', () => {
    const g = grid(generateIsland(7));
    const blocks = g.count();
    expect(blocks).toBeGreaterThan(800);
    let minX = 99, maxX = -1;
    for (let x = 0; x < 32; x++) for (let z = 0; z < 32; z++) {
      if (g.topY(x, z) >= 0) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
    }
    const radius = (maxX - minX + 1) / 2;
    expect(radius).toBeGreaterThanOrEqual(6);
    expect(radius).toBeLessThanOrEqual(10);
  });

  it('has a solid bottom layer under the center and no holes inside columns', () => {
    for (const seed of [1, 2, 3, 99]) {
      const g = grid(generateIsland(seed));
      expect(g.get(16, 0, 16)).not.toBe(0);
      expect(g.get(15, 0, 15)).not.toBe(0);
      // Terrain columns are contiguous from their lowest block to the ground surface.
      const wood = blockToByte('wood'), leaves = blockToByte('leaves'), flower = blockToByte('flower');
      for (let x = 0; x < 32; x++) for (let z = 0; z < 32; z++) {
        let seenSolid = false, gap = false;
        for (let y = 0; y < 16; y++) {
          const b = g.get(x, y, z);
          if (b === wood || b === leaves || b === flower) break;
          if (b !== 0) { expect(gap && seenSolid).toBe(false); seenSolid = true; }
          else if (seenSolid) gap = true;
        }
      }
    }
  });

  it('puts the avatar on top of ground, with room to stand', () => {
    for (const seed of [1, 5, 123]) {
      const w = generateIsland(seed);
      const g = grid(w);
      const { x, z } = w.avatar;
      const top = g.topY(x, z);
      expect(top).toBeGreaterThan(0);
      expect(byteToBlock(g.get(x, top, z))).toBe('grass');
      expect(g.get(x, top + 1, z)).toBe(0);
      expect(g.get(x, top + 2, z)).toBe(0);
    }
  });

  it('uses only meadow blocks', () => {
    const g = grid(generateIsland(11));
    const allowed = new Set(BIOME_PALETTE.meadow.map(blockToByte));
    for (const b of g.data) if (b !== 0) expect(allowed.has(b)).toBe(true);
  });

  it('has trees and grass on top', () => {
    const g = grid(generateIsland(3));
    const ids = new Set(Array.from(g.data).map((b) => byteToBlock(b)));
    expect(ids.has('grass')).toBe(true);
    expect(ids.has('wood')).toBe(true);
    expect(ids.has('leaves')).toBe(true);
  });
});

describe('expandWorld', () => {
  it.each(ALL.filter((b) => b !== 'meadow'))('adds %s blocks from its palette and keeps user blocks', (biome) => {
    const base = generateIsland(5);
    const g0 = grid(base);
    // A user build: a brick tower and a glass block floating in the air, plus a removed block.
    const user: [number, number, number, BlockId][] = [];
    for (let y = 0; y < 16; y++) user.push([1, y, 1, 'brick']);
    for (let x = 0; x < 32; x += 3) user.push([x, 15, 30, 'glass']);
    for (const [x, y, z, id] of user) g0.set(x, y, z, blockToByte(id));
    g0.set(16, g0.topY(16, 16), 16, 0);
    const before = g0.toSave(base.avatar);

    const after = expandWorld(before, biome, 5);
    const g1 = grid(after);
    expect(after.size).toEqual(before.size);
    expect(g1.count()).toBeGreaterThan(g0.count() + 100);

    // Nothing that existed is removed or changed.
    for (let i = 0; i < g0.data.length; i++) if (g0.data[i] !== 0) expect(g1.data[i]).toBe(g0.data[i]);
    for (const [x, y, z, id] of user) expect(byteToBlock(g1.get(x, y, z))).toBe(id);

    // Every new block comes from the biome palette.
    const allowed = new Set(BIOME_PALETTE[biome].map(blockToByte));
    const counts = new Map<number, number>();
    for (let i = 0; i < g0.data.length; i++) {
      if (g0.data[i] === 0 && g1.data[i] !== 0) {
        expect(allowed.has(g1.data[i]!)).toBe(true);
        counts.set(g1.data[i]!, (counts.get(g1.data[i]!) ?? 0) + 1);
      }
    }
    // The biome's signature block shows up.
    const signature: Record<string, BlockId> = { forest: 'leaves', desert: 'sand', mountains: 'snow', caves: 'coal-ore', fire: 'lava-rock' };
    expect(counts.get(blockToByte(signature[biome]!)) ?? 0).toBeGreaterThan(0);
    // The avatar is untouched.
    expect(after.avatar).toEqual(before.avatar);
  });

  it('is deterministic and idempotent', () => {
    const base = generateIsland(9);
    const a = expandWorld(base, 'desert', 9);
    expect(expandWorld(base, 'desert', 9).blocks).toBe(a.blocks);
    expect(expandWorld(a, 'desert', 9).blocks).toBe(a.blocks);
  });

  it('can grow all biomes without running out of the grid', () => {
    let w = generateIsland(2);
    for (const b of ALL) w = expandWorld(w, b, 2);
    const g = grid(w);
    expect(g.count()).toBeGreaterThan(2500);
  });
});
