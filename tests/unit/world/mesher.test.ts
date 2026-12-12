import { describe, expect, it } from 'vitest';
import { FLAG, MeshTables, meshChunk, type MeshBucket } from '../../../src/world/mesher';
import { VoxelGrid } from '../../../src/world/grid';

// byte 1 = opaque stone-like, 2 = cutout glass, 3 = cross flower, 4 = emissive cube, 5 = emissive cross torch
function tables(): MeshTables {
  const t = new MeshTables(4, 4);
  t.define(1, FLAG.CUBE | FLAG.OPAQUE, [0, 1, 2]);
  t.define(2, FLAG.CUBE | FLAG.CUTOUT, [3, 3, 3]);
  t.define(3, FLAG.CROSS | FLAG.CUTOUT, [4, 4, 4]);
  t.define(4, FLAG.CUBE | FLAG.OPAQUE | FLAG.EMISSIVE, [5, 5, 5]);
  t.define(5, FLAG.CROSS | FLAG.EMISSIVE, [6, 6, 6]);
  return t;
}
const quads = (b: MeshBucket) => b.indexCount / 6;

describe('meshChunk', () => {
  it('emits 6 faces for a lone block, with consistent array sizes', () => {
    const g = new VoxelGrid(4, 4, 4);
    g.set(1, 1, 1, 1);
    const m = meshChunk(g, tables(), 0, 0, 4, 4);
    expect(quads(m.opaque)).toBe(6);
    expect(m.opaque.vertexCount).toBe(24);
    expect(m.opaque.positions.length).toBe(24 * 3);
    expect(m.opaque.normals.length).toBe(24 * 3);
    expect(m.opaque.uvs.length).toBe(24 * 2);
    expect(m.opaque.colors.length).toBe(24 * 3);
    expect(quads(m.cutout)).toBe(0);
  });

  it('culls the shared face between two opaque blocks', () => {
    const g = new VoxelGrid(4, 4, 4);
    g.set(1, 1, 1, 1);
    g.set(2, 1, 1, 1);
    expect(quads(meshChunk(g, tables(), 0, 0, 4, 4).opaque)).toBe(10);
  });

  it('keeps faces of an opaque block that touch glass, and culls glass-glass', () => {
    const g = new VoxelGrid(4, 4, 4);
    g.set(1, 1, 1, 1);
    g.set(2, 1, 1, 2);
    g.set(3, 1, 1, 2);
    const m = meshChunk(g, tables(), 0, 0, 4, 4);
    expect(quads(m.opaque)).toBe(6);
    // two glass cubes: 12 - 2 (shared glass-glass) - 1 (face toward the opaque block) = 9
    expect(quads(m.cutout)).toBe(9);
  });

  it('meshes cross blocks as 2 double-sided planes (4 quads) and emissive blocks into their own bucket', () => {
    const g = new VoxelGrid(4, 4, 4);
    g.set(0, 0, 0, 3);
    g.set(2, 0, 2, 5);
    g.set(3, 3, 3, 4);
    const m = meshChunk(g, tables(), 0, 0, 4, 4);
    expect(quads(m.cutout)).toBe(4);
    expect(quads(m.emissive)).toBe(4 + 6);
  });

  it('only meshes the requested column range', () => {
    const g = new VoxelGrid(4, 4, 4);
    g.set(0, 0, 0, 1);
    g.set(3, 0, 3, 1);
    expect(quads(meshChunk(g, tables(), 0, 0, 2, 2).opaque)).toBe(6);
    expect(quads(meshChunk(g, tables(), 2, 2, 4, 4).opaque)).toBe(6);
  });

  it('winds every face counter-clockwise around its outward normal', () => {
    const g = new VoxelGrid(3, 3, 3);
    g.set(1, 1, 1, 1);
    const { opaque: b } = meshChunk(g, tables(), 0, 0, 3, 3);
    for (let i = 0; i < b.indexCount; i += 3) {
      const [a, c, d] = [b.indices[i]!, b.indices[i + 1]!, b.indices[i + 2]!];
      const p = (k: number) => [b.positions[k * 3]!, b.positions[k * 3 + 1]!, b.positions[k * 3 + 2]!];
      const [pa, pb, pc] = [p(a), p(c), p(d)];
      const u = [pb[0]! - pa[0]!, pb[1]! - pa[1]!, pb[2]! - pa[2]!];
      const v = [pc[0]! - pa[0]!, pc[1]! - pa[1]!, pc[2]! - pa[2]!];
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const nn = [b.normals[a * 3]!, b.normals[a * 3 + 1]!, b.normals[a * 3 + 2]!];
      expect(n[0]! * nn[0]! + n[1]! * nn[1]! + n[2]! * nn[2]!).toBeGreaterThan(0);
    }
  });

  it('darkens vertices next to occluding neighbors (ambient occlusion)', () => {
    const g = new VoxelGrid(4, 4, 4);
    g.set(1, 0, 1, 1);
    const lone = meshChunk(g, tables(), 0, 0, 4, 4).opaque;
    const maxLone = Math.min(...Array.from(lone.colors));
    g.set(2, 1, 1, 1); // a block beside and above → the top face of (1,0,1) gets darker corners
    const occluded = meshChunk(g, tables(), 0, 0, 4, 4).opaque;
    expect(Math.min(...Array.from(occluded.colors))).toBeLessThan(maxLone);
  });

  it('maps tiles to atlas UVs inside the tile rectangle', () => {
    const g = new VoxelGrid(2, 2, 2);
    g.set(0, 0, 0, 1);
    const t = tables();
    const { opaque } = meshChunk(g, t, 0, 0, 2, 2);
    // atlas is 4×4 tiles → every UV in [0,1], and every face covers less than one tile
    for (const v of opaque.uvs) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    const us = Array.from(opaque.uvs).filter((_, i) => i % 2 === 0);
    expect(Math.max(...us)).toBeLessThanOrEqual(0.75);
  });
});
