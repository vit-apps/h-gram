import { describe, expect, it } from 'vitest';
import { VoxelGrid, decodeBlocks, encodeBlocks } from '../../../src/world/grid';

describe('VoxelGrid', () => {
  it('uses index = x + z*sx + y*sx*sz', () => {
    const g = new VoxelGrid(4, 3, 5);
    g.set(1, 2, 3, 7);
    expect(g.data[1 + 3 * 4 + 2 * 4 * 5]).toBe(7);
    expect(g.get(1, 2, 3)).toBe(7);
  });

  it('reads out-of-bounds cells as air and ignores out-of-bounds writes', () => {
    const g = new VoxelGrid(2, 2, 2);
    expect(g.get(-1, 0, 0)).toBe(0);
    expect(g.get(0, 2, 0)).toBe(0);
    g.set(5, 5, 5, 3);
    expect(g.count()).toBe(0);
  });

  it('round-trips through base64 save form', () => {
    const g = new VoxelGrid(32, 16, 32);
    for (let i = 0; i < g.data.length; i += 7) g.data[i] = (i % 36) + 1;
    const s = encodeBlocks(g.data);
    expect(typeof s).toBe('string');
    const back = decodeBlocks(s, g.data.length);
    expect(Array.from(back)).toEqual(Array.from(g.data));
    const fromSave = VoxelGrid.fromSave({ size: [32, 16, 32], blocks: s, avatar: { x: 1, z: 2 } });
    expect(fromSave.count()).toBe(g.count());
  });

  it('pads or truncates a corrupt blocks string to the expected length', () => {
    expect(decodeBlocks('', 10).length).toBe(10);
    expect(decodeBlocks('not base64 !!', 10).length).toBe(10);
  });

  it('finds the top solid cell of a column', () => {
    const g = new VoxelGrid(2, 8, 2);
    g.set(0, 0, 0, 1);
    g.set(0, 4, 0, 1);
    expect(g.topY(0, 0)).toBe(4);
    expect(g.topY(1, 1)).toBe(-1);
  });
});
