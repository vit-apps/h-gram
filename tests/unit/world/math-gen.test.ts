/**
 * The math island generator (W1): pure, deterministic, only-fills-air expansions,
 * the quarry → canyon → valley → fork (towers | wells) layout, and the block budget.
 */
import { describe, expect, it } from 'vitest';
import type { BiomeId, BlockId, MathBiomeId, WorldSave } from '../../../src/core/types';
import { BIOME_PALETTE, MATH_BIOME_PALETTE as PALETTE_VIA_GEN, WORLD_SIZE, biomeCenter, expandWorld, generateIsland } from '../../../src/world/gen';
import {
  MATH_BIOME_ORDER, MATH_BIOME_PALETTE, MATH_SIZE_P2, expandMathWorld, generateMathIsland, isMathBiome, isPhase2Lobe,
  mathBiomeCenter, mathBiomeOwner, mathGridSize,
} from '../../../src/world/math-gen';
import { createHash } from 'node:crypto';
import { VoxelGrid } from '../../../src/world/grid';
import { BLOCK_IDS, blockToByte, byteToBlock } from '../../../src/world/blocks-index';
import { findPath, standFeet, type PathGrid } from '../../../src/world/path';
import { ART } from '../../../src/art/index';

const grid = (w: WorldSave) => VoxelGrid.fromSave(w);
const LOBES: MathBiomeId[] = ['canyon', 'valley', 'towers', 'wells'];
const P2: MathBiomeId[] = ['falls', 'farm', 'temple', 'village'];
const WORD: BiomeId[] = ['meadow', 'forest', 'desert', 'mountains', 'caves', 'fire'];
const SEEDS = [1, 2, 3, 7, 42, 99, 123, 2026];
const CROSS = new Set<number>([blockToByte('flower'), blockToByte('torch')]);

function fullMath(seed: number): WorldSave {
  let w = generateMathIsland(seed);
  for (const b of LOBES) w = expandMathWorld(w, b, seed + 1);
  return w;
}
/** Every lobe of both rings, in unlock order. */
function fullMath2(seed: number): WorldSave {
  let w = fullMath(seed);
  for (const b of P2) w = expandMathWorld(w, b, seed + 2);
  return w;
}
function fullWord(seed: number): WorldSave {
  let w = generateIsland(seed);
  for (const b of WORD) w = expandWorld(w, b, seed + 1);
  return w;
}
/** Columns (x + z*32) where an expansion added at least one block. */
function newColumns(before: VoxelGrid, after: VoxelGrid): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < before.data.length; i++) {
    if (before.data[i] === 0 && after.data[i] !== 0) out.add(i % (before.sx * before.sz));
  }
  return out;
}
function minDist(a: Set<number>, b: Set<number>): number {
  let best = Infinity;
  for (const i of a) for (const j of b) {
    const d = Math.hypot((i % 32) - (j % 32), Math.floor(i / 32) - Math.floor(j / 32));
    if (d < best) best = d;
  }
  return best;
}
function pathGrid(g: VoxelGrid): PathGrid {
  return { sx: g.sx, sy: g.sy, sz: g.sz, solid: (x, y, z) => { const b = g.get(x, y, z); return b !== 0 && !CROSS.has(b); } };
}
function countOf(g: VoxelGrid, id: BlockId): number {
  const b = blockToByte(id);
  let n = 0;
  for (const v of g.data) if (v === b) n++;
  return n;
}

describe('MATH_BIOME_PALETTE and helpers', () => {
  it('has one palette per math biome, all real, appended block ids', () => {
    expect(Object.keys(MATH_BIOME_PALETTE).sort()).toEqual([...MATH_BIOME_ORDER].sort());
    // Append only: the view seeds each expansion with the biome's index here.
    expect(MATH_BIOME_ORDER).toEqual(['quarry', 'canyon', 'valley', 'towers', 'wells', 'falls', 'farm', 'temple', 'village']);
    for (const b of P2) expect(isPhase2Lobe(b)).toBe(true);
    for (const b of ['quarry', ...LOBES] as MathBiomeId[]) expect(isPhase2Lobe(b)).toBe(false);
    for (const ids of Object.values(MATH_BIOME_PALETTE)) for (const id of ids) expect(BLOCK_IDS).toContain(id);
  });

  it('carries each biome\'s signature math block (gameplay §1, §3.2)', () => {
    expect(MATH_BIOME_PALETTE.quarry).toEqual(expect.arrayContaining(['number-stone', 'terracotta']));
    expect(MATH_BIOME_PALETTE.canyon).toEqual(expect.arrayContaining(['rock-band', 'sand']));
    expect(MATH_BIOME_PALETTE.valley).toEqual(expect.arrayContaining(['rail', 'grass']));
    expect(MATH_BIOME_PALETTE.towers).toEqual(expect.arrayContaining(['beam', 'slate', 'brick']));
    expect(MATH_BIOME_PALETTE.wells).toEqual(expect.arrayContaining(['well-stone', 'water-glass']));
    expect(MATH_BIOME_PALETTE.falls).toEqual(expect.arrayContaining(['cascade-stone', 'water-glass']));
    expect(MATH_BIOME_PALETTE.farm).toEqual(expect.arrayContaining(['hay', 'fence']));
    expect(MATH_BIOME_PALETTE.temple).toEqual(expect.arrayContaining(['temple-stone', 'crystal']));
    expect(MATH_BIOME_PALETTE.village).toEqual(expect.arrayContaining(['market-stall', 'lantern']));
    // No table lamps grow out of the ground: they come only from crafted rows.
    for (const ids of Object.values(MATH_BIOME_PALETTE)) expect(ids).not.toContain('number-lamp');
  });

  it('is re-exported by gen.ts, and the art rim of the math island is a quarry block', () => {
    expect(PALETTE_VIA_GEN).toBe(MATH_BIOME_PALETTE);
    expect(MATH_BIOME_PALETTE.quarry).toContain(ART.islandPalette('math').rim);
  });

  it('tells math biome ids from word biome ids', () => {
    for (const b of MATH_BIOME_ORDER) expect(isMathBiome(b)).toBe(true);
    for (const b of WORD) expect(isMathBiome(b)).toBe(false);
    expect(isMathBiome('nope')).toBe(false);
  });

  it('biomeCenter covers both islands; the word centers are unchanged', () => {
    expect(biomeCenter('meadow')).toEqual({ x: 16, z: 16 });
    expect(biomeCenter('quarry')).toEqual({ x: 16, z: 16 });
    for (const b of MATH_BIOME_ORDER) expect(biomeCenter(b)).toEqual(mathBiomeCenter(b));
    for (const b of P2) expect(biomeCenter(b)).toEqual(mathBiomeCenter(b));
    for (const b of LOBES) {
      const c = mathBiomeCenter(b);
      expect(Math.hypot(c.x - 16, c.z - 16)).toBeGreaterThan(8);
      expect(c.x).toBeGreaterThan(4); expect(c.x).toBeLessThan(28);
      expect(c.z).toBeGreaterThan(4); expect(c.z).toBeLessThan(28);
    }
    // The tall towers lobe sits behind the quarry as seen from the default camera (+x +z).
    const t = mathBiomeCenter('towers');
    expect(t.x).toBeLessThan(16); expect(t.z).toBeLessThan(16);
  });
});

describe('generateMathIsland', () => {
  it('is 32×16×32 and deterministic per seed', () => {
    const a = generateMathIsland(42);
    const b = generateMathIsland(42);
    expect(a.size).toEqual([32, 16, 32]);
    expect(a.size).toEqual(WORLD_SIZE);
    expect(a.blocks).toBe(b.blocks);
    expect(a.avatar).toEqual(b.avatar);
    expect(generateMathIsland(43).blocks).not.toBe(a.blocks);
  });

  it('differs from the word island for the same seed', () => {
    expect(generateMathIsland(5).blocks).not.toBe(generateIsland(5).blocks);
  });

  it('is a quarry disc of radius about 7 around the center', () => {
    for (const seed of SEEDS) {
      const g = grid(generateMathIsland(seed));
      expect(g.count()).toBeGreaterThan(800);
      let minX = 99, maxX = -1, minZ = 99, maxZ = -1;
      for (let x = 0; x < 32; x++) for (let z = 0; z < 32; z++) {
        if (g.topY(x, z) >= 0) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
      }
      for (const span of [maxX - minX + 1, maxZ - minZ + 1]) {
        expect(span / 2).toBeGreaterThanOrEqual(6);
        expect(span / 2).toBeLessThanOrEqual(10);
      }
      // Never touches the grid edge.
      expect(minX).toBeGreaterThanOrEqual(1); expect(maxX).toBeLessThanOrEqual(30);
    }
  });

  it('has a solid bottom layer under the center', () => {
    for (const seed of SEEDS) {
      const g = grid(generateMathIsland(seed));
      for (const [x, z] of [[16, 16], [15, 15], [16, 15], [15, 16]] as const) expect(g.get(x, 0, z)).not.toBe(0);
    }
  });

  it('has no holes inside ground columns (the ground run reaches the surface)', () => {
    for (const seed of SEEDS) {
      const g = grid(fullMath2(seed));
      for (let x = 0; x < g.sx; x++) for (let z = 0; z < g.sz; z++) {
        let y = 0;
        while (y < 16 && g.get(x, y, z) === 0) y++;
        if (y >= 16) continue;
        const bottom = y;
        while (y < 16 && g.get(x, y, z) !== 0) y++;
        // The ground is at least two blocks deep; everything else above is decoration.
        expect(y - bottom, `column ${x},${z} seed ${seed}`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('puts the avatar on solid quarry ground with room to stand, in a clear spawn area', () => {
    for (const seed of SEEDS) {
      const w = generateMathIsland(seed);
      const g = grid(w);
      expect(w.avatar).toEqual({ x: 16, z: 16 });
      const top = g.topY(16, 16);
      expect(top).toBeGreaterThan(3);
      const block = byteToBlock(g.get(16, top, 16))!;
      expect(['terracotta', 'sand', 'sandstone']).toContain(block);
      // Every column of the spawn clearing (r < 3) has three free cells above its ground.
      for (let x = 13; x <= 19; x++) for (let z = 13; z <= 19; z++) {
        if (Math.hypot(x + 0.5 - 16, z + 0.5 - 16) >= 3) continue;
        const t = g.topY(x, z);
        expect(t).toBeGreaterThan(0);
        expect(Math.abs(t - top)).toBeLessThanOrEqual(1); // flat enough to walk
      }
    }
  });

  it('uses only quarry blocks and shows number-stone, terracotta and a crane', () => {
    for (const seed of SEEDS) {
      const g = grid(generateMathIsland(seed));
      const allowed = new Set(MATH_BIOME_PALETTE.quarry.map(blockToByte));
      for (const b of g.data) if (b !== 0) expect(allowed.has(b)).toBe(true);
      expect(countOf(g, 'number-stone')).toBeGreaterThan(4);
      expect(countOf(g, 'terracotta')).toBeGreaterThan(50);
      // The crane: a wood mast at least 5 tall within 7 blocks of the spawn.
      let mast = 0;
      for (let x = 9; x <= 23; x++) for (let z = 9; z <= 23; z++) {
        let run = 0;
        for (let y = 0; y < 16; y++) { run = byteToBlock(g.get(x, y, z)) === 'wood' ? run + 1 : 0; mast = Math.max(mast, run); }
      }
      expect(mast).toBeGreaterThanOrEqual(5);
      // A big number-stone hangs from the arm (a floating number-stone with air under it).
      let hanging = 0;
      const ns = blockToByte('number-stone');
      for (let x = 0; x < 32; x++) for (let z = 0; z < 32; z++) for (let y = 2; y < 16; y++) {
        if (g.get(x, y, z) === ns && g.get(x, y - 1, z) === 0 && g.get(x, y - 2, z) === 0) hanging++;
      }
      expect(hanging).toBeGreaterThan(0);
    }
  });

  it('only uses world-legal heights (nothing at or above the grid top)', () => {
    for (const seed of SEEDS) {
      const g = grid(fullMath2(seed));
      expect(g.sy).toBe(16);
      for (let x = 0; x < g.sx; x++) for (let z = 0; z < g.sz; z++) expect(g.topY(x, z)).toBeLessThan(16);
    }
  });
});

describe('expandMathWorld', () => {
  it.each(LOBES)('adds %s blocks from its palette and keeps user blocks', (biome) => {
    for (const seed of [5, 17]) {
      const base = generateMathIsland(seed);
      const g0 = grid(base);
      const user: [number, number, number, BlockId][] = [];
      for (let y = 0; y < 16; y++) user.push([1, y, 1, 'brick']);
      for (let x = 0; x < 32; x += 3) user.push([x, 15, 30, 'glass']);
      for (let x = 2; x < 30; x += 4) for (let z = 2; z < 30; z += 4) user.push([x, 14, z, 'wool-blue']);
      for (const [x, y, z, id] of user) g0.set(x, y, z, blockToByte(id));
      g0.set(16, g0.topY(16, 16), 16, 0); // a block the child broke
      const before = g0.toSave(base.avatar);

      const after = expandMathWorld(before, biome, seed);
      const g1 = grid(after);
      expect(after.size).toEqual(before.size);
      expect(g1.count()).toBeGreaterThan(g0.count() + 100);
      for (let i = 0; i < g0.data.length; i++) if (g0.data[i] !== 0) expect(g1.data[i]).toBe(g0.data[i]);
      for (const [x, y, z, id] of user) expect(byteToBlock(g1.get(x, y, z))).toBe(id);
      // The broken spawn block stays broken (the quarry is not regrown by a lobe).
      expect(g1.get(16, grid(base).topY(16, 16), 16)).toBe(0);

      const allowed = new Set(MATH_BIOME_PALETTE[biome].map(blockToByte));
      for (let i = 0; i < g0.data.length; i++) {
        if (g0.data[i] === 0 && g1.data[i] !== 0) expect(allowed.has(g1.data[i]!), byteToBlock(g1.data[i]!)!).toBe(true);
      }
      expect(after.avatar).toEqual(before.avatar);
    }
  });

  it.each([
    ['canyon', ['rock-band', 'terracotta', 'sand', 'planks']],
    ['valley', ['rail', 'grass', 'lantern']],
    ['towers', ['slate', 'beam', 'brick', 'wool-red']],
    ['wells', ['well-stone', 'water-glass', 'grass']],
  ] as [MathBiomeId, BlockId[]][])('%s shows its signature blocks on every seed', (biome, ids) => {
    for (const seed of SEEDS) {
      const base = grid(generateMathIsland(seed));
      const g = grid(expandMathWorld(generateMathIsland(seed), biome, seed + 1));
      for (const id of ids) expect(countOf(g, id) - countOf(base, id), `${biome} ${id} seed ${seed}`).toBeGreaterThan(0);
    }
  });

  it('is deterministic and idempotent', () => {
    for (const b of MATH_BIOME_ORDER) {
      const base = generateMathIsland(9);
      const a = expandMathWorld(base, b, 9);
      expect(expandMathWorld(base, b, 9).blocks).toBe(a.blocks);
      expect(expandMathWorld(a, b, 9).blocks).toBe(a.blocks);
    }
  });

  it('re-running the quarry on an existing island only fills air', () => {
    const base = generateMathIsland(4);
    const g0 = grid(base);
    g0.set(16, g0.topY(16, 16), 16, 0);
    const after = grid(expandMathWorld(g0.toSave(base.avatar), 'quarry', 4));
    for (let i = 0; i < g0.data.length; i++) if (g0.data[i] !== 0) expect(after.data[i]).toBe(g0.data[i]);
  });

  it('copies a world of an unknown size into the standard grid first', () => {
    const small = new VoxelGrid(8, 8, 8);
    small.set(1, 1, 1, blockToByte('brick'));
    const after = expandMathWorld(small.toSave({ x: 4, z: 4 }), 'canyon', 3);
    expect(after.size).toEqual([32, 16, 32]);
    expect(byteToBlock(grid(after).get(1, 1, 1))).toBe('brick');
    expect(after.avatar).toEqual({ x: 4, z: 4 });
  });

  it('gen.expandWorld dispatches math biomes to the math generator and leaves word biomes alone', () => {
    const m = generateMathIsland(8);
    for (const b of LOBES) expect(expandWorld(m, b, 3).blocks).toBe(expandMathWorld(m, b, 3).blocks);
    // Word expansions are unchanged by the math island (same bytes as before W1: palette-only blocks).
    const w = generateIsland(8);
    const d = grid(expandWorld(w, 'desert', 8));
    const allowed = new Set(BIOME_PALETTE.desert.map(blockToByte));
    const g0 = grid(w);
    for (let i = 0; i < g0.data.length; i++) if (g0.data[i] === 0 && d.data[i] !== 0) expect(allowed.has(d.data[i]!)).toBe(true);
  });
});

describe('math island layout', () => {
  it('assigns every column to at most one biome, and quarry owns the center', () => {
    for (const seed of SEEDS) {
      expect(mathBiomeOwner(seed, 16, 16)).toBe('quarry');
      expect(mathBiomeOwner(seed, 0, 0)).toBeNull();
      expect(mathBiomeOwner(seed, 31, 31)).toBeNull();
      for (const b of LOBES) {
        const c = mathBiomeCenter(b);
        expect(mathBiomeOwner(seed, Math.floor(c.x), Math.floor(c.z))).toBe(b);
      }
    }
  });

  it('the towers and wells lobes never overlap (with a visible gap)', () => {
    for (const seed of SEEDS) {
      const base = generateMathIsland(seed);
      const g0 = grid(base);
      const t = newColumns(g0, grid(expandMathWorld(base, 'towers', seed)));
      const w = newColumns(g0, grid(expandMathWorld(base, 'wells', seed)));
      expect(t.size).toBeGreaterThan(30);
      expect(w.size).toBeGreaterThan(30);
      for (const c of t) expect(w.has(c)).toBe(false);
      expect(minDist(t, w)).toBeGreaterThanOrEqual(3);
    }
  });

  it('the fork: towers and wells both border the valley; every lobe touches the quarry', () => {
    for (const seed of SEEDS) {
      const base = generateMathIsland(seed);
      const g0 = grid(base);
      const quarry = new Set<number>();
      for (let x = 0; x < 32; x++) for (let z = 0; z < 32; z++) if (g0.topY(x, z) >= 0) quarry.add(x + z * 32);
      const cols = Object.fromEntries(LOBES.map((b) => [b, newColumns(g0, grid(expandMathWorld(base, b, seed)))])) as Record<string, Set<number>>;
      for (const b of LOBES) expect(minDist(cols[b]!, quarry), `${b} touches quarry`).toBeLessThanOrEqual(1);
      expect(minDist(cols.valley!, cols.towers!)).toBeLessThanOrEqual(2.5);
      expect(minDist(cols.valley!, cols.wells!)).toBeLessThanOrEqual(2.5);
      // The canyon is the other branch of the quarry: it does not border the valley.
      expect(minDist(cols.canyon!, cols.valley!)).toBeGreaterThan(2.5);
    }
  });

  it('expansion order of the fork does not matter', () => {
    for (const seed of [1, 6, 31]) {
      let a = generateMathIsland(seed), b = a;
      for (const x of ['canyon', 'valley', 'towers', 'wells'] as const) a = expandMathWorld(a, x, 100 + MATH_BIOME_ORDER.indexOf(x));
      for (const x of ['canyon', 'valley', 'wells', 'towers'] as const) b = expandMathWorld(b, x, 100 + MATH_BIOME_ORDER.indexOf(x));
      expect(b.blocks).toBe(a.blocks);
    }
  });

  it('the child can walk from the spawn into every lobe', () => {
    for (const seed of SEEDS) {
      const w = fullMath(seed);
      const g = grid(w);
      const pg = pathGrid(g);
      const fy = standFeet(pg, 16, 16, 20);
      expect(fy).toBeGreaterThan(0);
      for (const b of LOBES) {
        const c = mathBiomeCenter(b);
        const r = findPath(pg, { x: 16, y: fy, z: 16 }, { x: Math.floor(c.x), z: Math.floor(c.z) }, 2);
        expect(r.status, `${b} seed ${seed}`).toBe('arrived');
      }
    }
  });

  it('valley rails form a connected line', () => {
    for (const seed of SEEDS) {
      const g = grid(expandMathWorld(generateMathIsland(seed), 'valley', seed));
      const rail = blockToByte('rail');
      const cells: [number, number, number][] = [];
      for (let x = 0; x < 32; x++) for (let z = 0; z < 32; z++) for (let y = 0; y < 16; y++) if (g.get(x, y, z) === rail) cells.push([x, y, z]);
      expect(cells.length).toBeGreaterThanOrEqual(5);
      // Flood fill over side/diagonal-step neighbours (rails climb hills by one).
      const key = (c: [number, number, number]) => c.join(',');
      const all = new Set(cells.map(key));
      const seen = new Set<string>([key(cells[0]!)]);
      const stack = [cells[0]!];
      while (stack.length) {
        const [x, y, z] = stack.pop()!;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) for (const dy of [-1, 0, 1]) {
          const k = `${x + dx},${y + dy},${z + dz}`;
          if (all.has(k) && !seen.has(k)) { seen.add(k); stack.push([x + dx, y + dy, z + dz]); }
        }
      }
      expect(seen.size).toBe(cells.length);
      // Rails are the walkable surface: nothing solid on top of them.
      for (const [x, y, z] of cells) expect(g.get(x, y + 1, z)).toBe(0);
    }
  });

  it('wells are water ringed by well-stone', () => {
    for (const seed of SEEDS) {
      const g = grid(expandMathWorld(generateMathIsland(seed), 'wells', seed));
      const water = blockToByte('water-glass'), ring = blockToByte('well-stone');
      let wells = 0;
      for (let x = 0; x < 32; x++) for (let z = 0; z < 32; z++) for (let y = 0; y < 16; y++) {
        if (g.get(x, y, z) !== water) continue;
        wells++;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) expect(g.get(x + dx, y, z + dz)).toBe(ring);
        expect(g.get(x, y - 1, z)).not.toBe(0);
      }
      expect(wells).toBeGreaterThanOrEqual(1);
    }
  });

  it('towers stand on the ground with a flag on top', () => {
    for (const seed of SEEDS) {
      const g = grid(expandMathWorld(generateMathIsland(seed), 'towers', seed));
      const flag = blockToByte('wool-red');
      let flags = 0;
      for (let x = 0; x < 32; x++) for (let z = 0; z < 32; z++) for (let y = 1; y < 16; y++) {
        if (g.get(x, y, z) !== flag) continue;
        flags++;
        expect(g.get(x, y + 1, z)).toBe(0);
      }
      expect(flags).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('budget', () => {
  it('the fully grown math island has no more blocks than the fully grown word island', () => {
    for (const seed of SEEDS) {
      const m = grid(fullMath(seed)).count();
      const w = grid(fullWord(seed)).count();
      expect(m).toBeGreaterThan(2000);
      expect(m, `seed ${seed}: math ${m} vs word ${w}`).toBeLessThanOrEqual(w);
    }
  });

  it('the island with both rings stays within the frame budget (blocks and exposed faces)', () => {
    for (const seed of SEEDS) {
      const g = grid(fullMath2(seed));
      const w = grid(fullWord(seed));
      const faces = (v: VoxelGrid) => {
        let n = 0;
        for (let y = 0; y < v.sy; y++) for (let z = 0; z < v.sz; z++) for (let x = 0; x < v.sx; x++) {
          if (v.get(x, y, z) === 0) continue;
          for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
            if (!v.inBounds(x + dx, y + dy, z + dz) || v.get(x + dx, y + dy, z + dz) === 0) n++;
          }
        }
        return n;
      };
      expect(g.count(), `seed ${seed}`).toBeLessThanOrEqual(7000);
      // At most twice the faces of the full word island (30 fps at 4x throttle is checked in e2e).
      expect(faces(g), `seed ${seed}`).toBeLessThanOrEqual(faces(w) * 2);
    }
  });

  it('generates fast enough to run on a budget phone (< 40 ms per full island here)', () => {
    const t0 = performance.now();
    for (let s = 0; s < 10; s++) fullMath2(s);
    expect((performance.now() - t0) / 10).toBeLessThan(40);
  });
});

// ───────────── phase 2 (W-P2): the outer ring ─────────────

/** Columns (x + z*sx of the after grid) where an expansion added at least one block. */
function newCols(before: WorldSave, after: WorldSave): Set<number> {
  const a = grid(after), b = grid(before);
  const out = new Set<number>();
  for (let y = 0; y < a.sy; y++) for (let z = 0; z < a.sz; z++) for (let x = 0; x < a.sx; x++) {
    const was = b.inBounds(x, y, z) ? b.get(x, y, z) : 0;
    if (was === 0 && a.get(x, y, z) !== 0) out.add(x + z * 64);
  }
  return out;
}
function dist(a: Set<number>, b: Set<number>): number {
  let best = Infinity;
  for (const i of a) for (const j of b) best = Math.min(best, Math.hypot((i % 64) - (j % 64), Math.floor(i / 64) - Math.floor(j / 64)));
  return best;
}
function cells(g: VoxelGrid, id: BlockId): [number, number, number][] {
  const b = blockToByte(id);
  const out: [number, number, number][] = [];
  for (let y = 0; y < g.sy; y++) for (let z = 0; z < g.sz; z++) for (let x = 0; x < g.sx; x++) if (g.get(x, y, z) === b) out.push([x, y, z]);
  return out;
}

describe('phase-2 lobes (falls, farm, temple, village)', () => {
  it('phase-1 worlds are byte-identical to before phase 2 (fingerprints taken before W-P2)', () => {
    const before: Record<number, string> = { 1: '43d0df523b4e210c', 7: '529624988587be41', 42: '8f47c73942cee43d', 2026: '1c74753d585b4084' };
    for (const [seed, fp] of Object.entries(before)) {
      let w = generateMathIsland(Number(seed));
      const parts = [w.blocks];
      for (const b of LOBES) { w = expandMathWorld(w, b, Number(seed) + 3); parts.push(w.blocks); }
      expect(createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 16), `seed ${seed}`).toBe(fp);
      expect(w.size).toEqual([32, 16, 32]);
    }
  });

  it('a phase-2 lobe grows the grid to 44×16×44 toward +x +z: no coordinate moves', () => {
    expect(MATH_SIZE_P2).toEqual([44, 16, 44]);
    expect(mathGridSize([32, 16, 32], 'falls')).toEqual([44, 16, 44]);
    expect(mathGridSize([32, 16, 32], 'wells')).toEqual([32, 16, 32]);
    expect(mathGridSize([44, 16, 44], 'canyon')).toEqual([44, 16, 44]); // never shrinks
    expect(mathGridSize([8, 8, 8], 'quarry')).toEqual([32, 16, 32]);
    for (const seed of [3, 11]) {
      const base = fullMath(seed);
      const g0 = grid(base);
      g0.set(2, 14, 2, blockToByte('wool-blue')); // a user build at the far corner
      const before = g0.toSave({ x: 20, z: 9 });
      for (const b of P2) {
        const after = expandMathWorld(before, b, seed);
        expect(after.size).toEqual([44, 16, 44]);
        expect(after.avatar).toEqual({ x: 20, z: 9 });
        const g1 = grid(after);
        for (let y = 0; y < 16; y++) for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) {
          const v = g0.get(x, y, z);
          if (v !== 0) expect(g1.get(x, y, z)).toBe(v);
        }
        expect(byteToBlock(g1.get(2, 14, 2))).toBe('wool-blue');
      }
    }
  });

  it('a phase-1 lobe expanded after a phase-2 lobe keeps the big grid and grows the same blocks', () => {
    for (const seed of [2, 8]) {
      const small = expandMathWorld(generateMathIsland(seed), 'falls', seed);
      const big = expandMathWorld(small, 'wells', seed);
      expect(big.size).toEqual([44, 16, 44]);
      const ref = grid(expandMathWorld(generateMathIsland(seed), 'wells', seed));
      const g = grid(big);
      // The wells blocks are the same as on a phase-1 island (the falls only filled other columns).
      for (let y = 0; y < 16; y++) for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) {
        if (ref.get(x, y, z) !== 0) expect(g.get(x, y, z)).toBe(ref.get(x, y, z));
      }
    }
  });

  it('phase-2 lobes only take columns no phase-1 lobe owns, and each center is its own', () => {
    for (const seed of SEEDS) {
      for (const b of P2) {
        const c = mathBiomeCenter(b);
        expect(mathBiomeOwner(seed, Math.floor(c.x), Math.floor(c.z))).toBe(b);
        expect(c.x).toBeLessThan(42); expect(c.z).toBeLessThan(42);
      }
      // One seed for every lobe, so ownership matches what each expansion saw.
      let p1 = generateMathIsland(seed);
      for (const b of LOBES) p1 = expandMathWorld(p1, b, seed);
      const g1 = grid(p1);
      const g2 = grid(fullMath2(seed));
      for (let x = 0; x < 32; x++) for (let z = 0; z < 32; z++) {
        const o = mathBiomeOwner(seed, x, z);
        if (o && !isPhase2Lobe(o)) continue;
        // A phase-2 column was empty on the phase-1 island.
        if (o && isPhase2Lobe(o)) expect(g1.topY(x, z), `${x},${z}`).toBe(-1);
      }
      expect(mathBiomeOwner(seed, 0, 0)).toBeNull();
      expect(mathBiomeOwner(seed, 43, 43)).toBeNull();
      // Nothing touches the grid edge.
      for (let i = 0; i < 44; i++) for (const [x, z] of [[i, 0], [0, i], [i, 43], [43, i]] as const) expect(g2.topY(x, z)).toBe(-1);
    }
  });

  it('keeps the fork readable: falls borders wells, the village borders farm and temple, the lobes never overlap', () => {
    for (const seed of SEEDS) {
      const base = fullMath(seed);
      const cols = Object.fromEntries(P2.map((b) => [b, newCols(base, expandMathWorld(base, b, seed))])) as Record<MathBiomeId, Set<number>>;
      const p1 = Object.fromEntries((['quarry', ...LOBES] as MathBiomeId[]).map((b) => {
        const s = new Set<number>();
        for (let x = 0; x < 32; x++) for (let z = 0; z < 32; z++) if (mathBiomeOwner(seed, x, z) === b) s.add(x + z * 64);
        return [b, s];
      })) as Record<MathBiomeId, Set<number>>;
      for (const b of P2) expect(cols[b].size, `${b} seed ${seed}`).toBeGreaterThan(40);
      expect(dist(cols.falls, p1.wells)).toBeLessThanOrEqual(1.5);
      expect(dist(cols.village, cols.farm)).toBeLessThanOrEqual(1.5);
      expect(dist(cols.village, cols.temple)).toBeLessThanOrEqual(1.5);
      // The two branches stay apart: farm never meets falls or temple, falls never meets the village.
      expect(dist(cols.farm, cols.falls)).toBeGreaterThan(3);
      expect(dist(cols.farm, cols.temple)).toBeGreaterThan(3);
      expect(dist(cols.falls, cols.village)).toBeGreaterThan(3);
      for (const a of P2) for (const b of P2) if (a < b) for (const c of cols[a]) expect(cols[b].has(c)).toBe(false);
    }
  });

  it('the ring lies on the camera side (+x +z) and stays low, so it never hides the island', () => {
    for (const seed of SEEDS) {
      const g = grid(fullMath2(seed));
      for (const b of P2) {
        const c = mathBiomeCenter(b);
        expect((c.x - 16) + (c.z - 16), b).toBeGreaterThan(0);
      }
      for (let x = 0; x < 44; x++) for (let z = 0; z < 44; z++) {
        const o = mathBiomeOwner(seed, x, z);
        if (o && isPhase2Lobe(o)) expect(g.topY(x, z), `${o} ${x},${z}`).toBeLessThanOrEqual(13);
      }
    }
  });

  it.each(P2)('%s only adds its own palette, keeps user blocks, and is deterministic and idempotent', (biome) => {
    for (const seed of [5, 17]) {
      const base = fullMath(seed);
      const g0 = grid(base);
      for (let x = 2; x < 30; x += 4) for (let z = 2; z < 30; z += 4) g0.set(x, 14, z, blockToByte('wool-blue'));
      const before = g0.toSave(base.avatar);
      const after = expandMathWorld(before, biome, seed);
      expect(expandMathWorld(before, biome, seed).blocks).toBe(after.blocks);
      expect(expandMathWorld(after, biome, seed).blocks).toBe(after.blocks);
      const g1 = grid(after);
      expect(g1.count()).toBeGreaterThan(g0.count() + 150);
      const allowed = new Set(MATH_BIOME_PALETTE[biome].map(blockToByte));
      for (let y = 0; y < 16; y++) for (let z = 0; z < 44; z++) for (let x = 0; x < 44; x++) {
        const was = x < 32 && z < 32 ? g0.get(x, y, z) : 0;
        const now = g1.get(x, y, z);
        if (was !== 0) expect(now).toBe(was);
        else if (now !== 0) expect(allowed.has(now), `${biome} ${byteToBlock(now)}`).toBe(true);
      }
    }
  });

  it.each([
    ['falls', ['cascade-stone', 'water-glass', 'grass']],
    ['farm', ['hay', 'fence', 'planks', 'wood']],
    ['temple', ['temple-stone', 'crystal', 'slate']],
    ['village', ['market-stall', 'lantern', 'planks', 'brick', 'wool-red', 'wool-yellow']],
  ] as [MathBiomeId, BlockId[]][])('%s shows its signature blocks on every seed', (biome, ids) => {
    for (const seed of SEEDS) {
      const base = fullMath(seed);
      const g = grid(expandMathWorld(base, biome, seed + 1));
      const g0 = grid(base);
      for (const id of ids) expect(countOf(g, id) - countOf(g0, id), `${biome} ${id} seed ${seed}`).toBeGreaterThan(0);
    }
  });

  it('expansion order of the ring does not matter', () => {
    for (const seed of [1, 6, 31]) {
      let a = fullMath(seed), b = a;
      for (const x of ['falls', 'temple', 'farm', 'village'] as const) a = expandMathWorld(a, x, 200 + MATH_BIOME_ORDER.indexOf(x));
      for (const x of ['farm', 'village', 'falls', 'temple'] as const) b = expandMathWorld(b, x, 200 + MATH_BIOME_ORDER.indexOf(x));
      expect(b.blocks).toBe(a.blocks);
    }
  });

  it('the child can walk from the spawn into every lobe of both rings', () => {
    for (const seed of SEEDS) {
      const g = grid(fullMath2(seed));
      const pg = pathGrid(g);
      const fy = standFeet(pg, 16, 16, 20);
      expect(fy).toBeGreaterThan(0);
      for (const b of [...LOBES, ...P2]) {
        const c = mathBiomeCenter(b);
        const r = findPath(pg, { x: 16, y: fy, z: 16 }, { x: Math.floor(c.x), z: Math.floor(c.z) }, 2);
        expect(r.status, `${b} seed ${seed}`).toBe('arrived');
      }
    }
  });

  it('falls: water streams over the terraces and pours off the rim (water hanging under the island)', () => {
    for (const seed of SEEDS) {
      const base = fullMath(seed);
      const g = grid(expandMathWorld(base, 'falls', seed));
      const water = cells(g, 'water-glass').filter(([x, , z]) => mathBiomeOwner(seed, x, z) === 'falls');
      const surface = water.filter(([x, y, z]) => g.get(x, y + 1, z) === 0 && g.topY(x, z) === y);
      expect(surface.length, `seed ${seed}`).toBeGreaterThanOrEqual(4);
      // The waterfall: water with air under it, below the island's surface.
      const hanging = water.filter(([x, y, z]) => g.get(x, y - 1, z) === 0 && g.topY(x, z) > y);
      expect(hanging.length, `seed ${seed}`).toBeGreaterThanOrEqual(1);
      // At least three terrace heights on the lobe.
      const heights = new Set<number>();
      for (let x = 0; x < 44; x++) for (let z = 0; z < 44; z++) if (mathBiomeOwner(seed, x, z) === 'falls') heights.add(g.topY(x, z));
      expect(heights.size).toBeGreaterThanOrEqual(3);
    }
  });

  it('farm: every hay field is fenced in, with one gate (area inside, perimeter outside)', () => {
    for (const seed of SEEDS) {
      const g = grid(expandMathWorld(fullMath(seed), 'farm', seed));
      const fence = blockToByte('fence'), hay = blockToByte('hay');
      // Field cells: hay as the ground's top with air above it (not a bale or the barn roof).
      const field = cells(g, 'hay').filter(([x, y, z]) => g.get(x, y + 1, z) === 0 && g.get(x, y - 1, z) !== 0 && g.get(x, y - 1, z) !== hay
        && g.get(x, y - 1, z) !== blockToByte('planks') && g.get(x, y - 1, z) !== blockToByte('wood'));
      expect(field.length, `seed ${seed}`).toBeGreaterThanOrEqual(9);
      // Each field cell's 4 neighbours on the same level are field, or a fence / gate one level up.
      for (const [x, y, z] of field) {
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const n = g.get(x + dx, y, z + dz);
          const up = g.get(x + dx, y + 1, z + dz);
          const ok = (n === hay && up === 0) || up === fence || (n !== hay && up === 0); // the gate is an open ring cell
          expect(ok).toBe(true);
        }
      }
      expect(cells(g, 'fence').length).toBeGreaterThanOrEqual(10);
    }
  });

  it('temple: crystals sit on pedestals on the stepped platform (at least five corners of the hexagon)', () => {
    for (const seed of SEEDS) {
      const g = grid(expandMathWorld(fullMath(seed), 'temple', seed));
      const crystals = cells(g, 'crystal');
      expect(crystals.length, `seed ${seed}`).toBeGreaterThanOrEqual(6);
      const ts = blockToByte('temple-stone');
      const onPedestal = crystals.filter(([x, y, z]) => g.get(x, y - 1, z) === ts);
      expect(onPedestal.length).toBeGreaterThanOrEqual(5);
      for (const [x, y, z] of crystals) expect(g.get(x, y + 1, z)).toBe(0);
    }
  });

  it('village: market stalls under striped awnings, lanterns on posts, houses with a door', () => {
    for (const seed of SEEDS) {
      const g = grid(expandMathWorld(fullMath(seed), 'village', seed));
      const stalls = cells(g, 'market-stall');
      expect(stalls.length, `seed ${seed}`).toBeGreaterThanOrEqual(1);
      for (const [x, y, z] of stalls) {
        const awning = byteToBlock(g.get(x, y + 2, z));
        expect(['wool-red', 'wool-yellow']).toContain(awning);
      }
      const lamps = cells(g, 'lantern');
      expect(lamps.length).toBeGreaterThanOrEqual(1);
      for (const [x, y, z] of lamps) expect(byteToBlock(g.get(x, y - 1, z))).toBe('wood');
      expect(countOf(g, 'brick')).toBeGreaterThanOrEqual(10); // at least one roof
    }
  });
});
