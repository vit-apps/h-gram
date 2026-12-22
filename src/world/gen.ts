/**
 * Floating-island generator. Pure and deterministic per seed.
 *
 * Layout (top view, 32×32): the meadow is a disc at the center; every later
 * biome is a lobe around it (ring at 72° steps). Each column belongs to the
 * region with the strongest "inside-ness"; expandWorld only fills air cells in
 * columns owned by the new biome, so user builds are never touched.
 */
import type { AnyBiomeId, BiomeId, BlockId, WorldSave } from '../core/types';
import { blockToByte } from './blocks-index';
import { VoxelGrid } from './grid';
import { expandMathWorld, isMathBiome, mathBiomeCenter } from './math-gen';

export { MATH_BIOME_PALETTE, generateMathIsland } from './math-gen';

export const WORLD_SIZE: [number, number, number] = [32, 16, 32];
const CX = 16, CZ = 16;

/** Blocks each biome's generator may place (used by tests and by expandWorld). */
export const BIOME_PALETTE: Record<BiomeId, BlockId[]> = {
  meadow: ['grass', 'dirt', 'stone', 'wood', 'leaves', 'flower'],
  forest: ['grass', 'dirt', 'stone', 'wood', 'leaves', 'flower'],
  desert: ['sand', 'sandstone', 'stone', 'cactus'],
  mountains: ['stone', 'snow', 'ice', 'iron-ore', 'dirt'],
  caves: ['stone', 'coal-ore', 'gold-ore', 'glow-stone', 'dirt'],
  fire: ['lava-rock', 'stone', 'diamond-ore', 'glow-stone'],
};

interface Region { biome: BiomeId; cx: number; cz: number; r: number; surface: number; amp: number }

const LOBE_ORDER: BiomeId[] = ['forest', 'desert', 'mountains', 'caves', 'fire'];

function regions(): Region[] {
  const out: Region[] = [{ biome: 'meadow', cx: CX, cz: CZ, r: 7.6, surface: 8, amp: 0.8 }];
  const surface: Record<string, [number, number]> = { forest: [8, 0.8], desert: [7, 0.6], mountains: [9, 3.2], caves: [9, 1.5], fire: [7, 1.2] };
  LOBE_ORDER.forEach((biome, i) => {
    // Forest (tall trees) sits behind the meadow as seen from the default camera; the rest go round.
    const a = (5 * Math.PI) / 4 + (i * 2 * Math.PI) / 5;
    const [s, amp] = surface[biome]!;
    out.push({ biome, cx: CX + Math.cos(a) * 10.6, cz: CZ + Math.sin(a) * 10.6, r: 5.4, surface: s, amp });
  });
  return out;
}
const REGIONS = regions();

// ───────────── deterministic noise ─────────────

function hash3(seed: number, x: number, y: number, z = 0): number {
  let h = (seed | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (x | 0), 0x85ebca6b);
  h = Math.imul(h ^ (y | 0), 0xc2b2ae35);
  h = Math.imul(h ^ (z | 0), 0x27d4eb2f);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function smooth(t: number): number { return t * t * (3 - 2 * t); }

/** 2D value noise in [0,1). */
function noise2(seed: number, x: number, z: number, scale: number): number {
  const fx = x / scale, fz = z / scale;
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const tx = smooth(fx - ix), tz = smooth(fz - iz);
  const a = hash3(seed, ix, iz), b = hash3(seed, ix + 1, iz), c = hash3(seed, ix, iz + 1), d = hash3(seed, ix + 1, iz + 1);
  return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
}

/** How deep inside a region a column is: 1 at the center, 0 at the (noisy) rim, < 0 outside. */
function inside(seed: number, r: Region, x: number, z: number): number {
  const dx = x - r.cx, dz = z - r.cz;
  const ang = Math.atan2(dz, dx);
  const wobble = (noise2(seed + 17, Math.cos(ang) * 6 + 50, Math.sin(ang) * 6 + 50, 3) - 0.5) * 2.4;
  return 1 - Math.hypot(dx, dz) / (r.r + wobble);
}

interface Column { region: Region; d: number }

function owner(seed: number, x: number, z: number): Column | null {
  let best: Column | null = null;
  for (const r of REGIONS) {
    const d = inside(seed, r, x + 0.5, z + 0.5);
    if (d > 0 && (!best || d > best.d)) best = { region: r, d };
  }
  // Leave a one-cell margin so the island never touches the grid edge.
  if (x < 1 || z < 1 || x > WORLD_SIZE[0] - 2 || z > WORLD_SIZE[2] - 2) return null;
  return best;
}

function surfaceHeight(seed: number, c: Column, x: number, z: number): number {
  const r = c.region;
  let h = r.surface + (noise2(seed + 3, x, z, 4) - 0.5) * 2 * r.amp;
  if (r.biome === 'mountains') h += c.d * 4; // a peak toward the lobe center
  if (r.biome === 'meadow') h += c.d * 0.8;
  // Edges droop a little so the rim reads as a rim.
  if (c.d < 0.15) h -= 1;
  return Math.max(2, Math.min(WORLD_SIZE[1] - 3, Math.round(h)));
}

function bottomHeight(seed: number, c: Column, top: number, x: number, z: number): number {
  // Inverted cone: deep in the middle, thin at the rim, jagged underneath.
  const depthFrac = Math.pow(Math.min(1, Math.max(0, c.d) * 1.3), 0.8);
  const jag = depthFrac >= 1 ? 0 : (hash3(seed + 5, x, z) - 0.5) * 2.2;
  const lowest = c.region.biome === 'meadow' ? 0 : 2;
  const b = Math.round(top - 2 - (top - 2 - lowest) * depthFrac + jag);
  return Math.max(lowest, Math.min(top - 1, b));
}

// ───────────── per-biome column fill ─────────────

type Put = (x: number, y: number, z: number, id: BlockId) => void;

function fillColumn(seed: number, put: Put, c: Column, x: number, z: number): number {
  const top = surfaceHeight(seed, c, x, z);
  const bottom = bottomHeight(seed, c, top, x, z);
  const biome = c.region.biome;
  for (let y = bottom; y <= top; y++) {
    const depth = top - y;
    const rnd = hash3(seed + 11, x, y, z);
    put(x, y, z, columnBlock(biome, depth, y, top, rnd));
  }
  return top;
}

function columnBlock(biome: BiomeId, depth: number, y: number, top: number, rnd: number): BlockId {
  switch (biome) {
    case 'meadow':
    case 'forest':
      if (depth === 0) return 'grass';
      if (depth <= 2) return 'dirt';
      return 'stone';
    case 'desert':
      if (depth <= 2) return 'sand';
      return depth <= 5 ? 'sandstone' : 'stone';
    case 'mountains':
      if (depth === 0) return top >= 11 ? 'snow' : 'stone';
      if (depth === 1 && top >= 13) return 'snow';
      if (rnd < 0.09) return 'iron-ore';
      return 'stone';
    case 'caves':
      if (depth === 0 && rnd < 0.5) return 'dirt';
      if (rnd < 0.1) return 'coal-ore';
      if (rnd < 0.14 && y < top - 2) return 'gold-ore';
      return 'stone';
    case 'fire':
      if (depth === 0) return rnd < 0.7 ? 'lava-rock' : 'stone';
      if (rnd < 0.07) return 'diamond-ore';
      return rnd < 0.22 ? 'lava-rock' : 'stone';
  }
}

function tree(put: Put, x: number, groundY: number, z: number, height: number): void {
  const topY = groundY + height;
  for (let y = groundY + 1; y <= topY; y++) put(x, y, z, 'wood');
  const big = height >= 5;
  for (let dy = big ? -2 : -1; dy <= 1; dy++) {
    const rad = dy >= 0 ? 1 : 2;
    for (let dx = -rad; dx <= rad; dx++) for (let dz = -rad; dz <= rad; dz++) {
      if (rad === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
      if (dy === 1 && Math.abs(dx) + Math.abs(dz) > 1) continue;
      if (dx === 0 && dz === 0 && dy <= 0) continue;
      put(x + dx, topY + dy, z + dz, 'leaves');
    }
  }
}

interface Col { x: number; z: number; d: number; top: number }

function decorate(seed: number, put: Put, biome: BiomeId, cols: Col[]): void {
  // A clearing in the middle: the avatar spawns there, the villager stands there, kids build there.
  const avoidCenter = (x: number, z: number) => Math.hypot(x + 0.5 - CX, z + 0.5 - CZ) < 3;
  const clearing = (x: number, z: number) => Math.hypot(x + 0.5 - CX, z + 0.5 - CZ) < 4.8;
  const trees: [number, number][] = [];
  const spacing = biome === 'forest' ? 3.2 : 4.5;
  const farFromTrees = (x: number, z: number) => trees.every(([tx, tz]) => Math.hypot(tx - x, tz - z) >= spacing);
  for (const { x, z, d, top } of cols) {
    if (top >= WORLD_SIZE[1] - 1) continue;
    const r = hash3(seed + 23, x, z);
    const r2 = hash3(seed + 29, x, z);
    switch (biome) {
      case 'meadow':
      case 'forest': {
        const treeChance = biome === 'forest' ? 0.35 : 0.12;
        const h = biome === 'forest' ? 5 + Math.floor(r2 * 2) : 4;
        const ok = d > 0.25 && !clearing(x, z) && top + h + 2 < WORLD_SIZE[1] && farFromTrees(x, z);
        if (ok && r < treeChance) { tree(put, x, top, z, h); trees.push([x, z]); }
        else if (r > 0.9 && !avoidCenter(x, z)) put(x, top + 1, z, 'flower');
        break;
      }
      case 'desert':
        if (d > 0.2 && r < 0.05) {
          const h = 1 + Math.floor(r2 * 3);
          for (let y = 1; y <= h; y++) put(x, top + y, z, 'cactus');
        }
        break;
      case 'mountains':
        if (top <= 9 && r < 0.2 && d > 0.3) put(x, top + 1, z, 'ice');
        break;
      case 'caves':
        if (r < 0.05 && d > 0.2) put(x, top + 1, z, 'glow-stone');
        break;
      case 'fire':
        if (r < 0.05 && d > 0.25) {
          const h = 1 + Math.floor(r2 * 3);
          for (let y = 1; y <= h; y++) put(x, top + y, z, y === h ? 'glow-stone' : 'lava-rock');
        }
        break;
    }
  }
}

/** Carve a little cave tunnel through the caves lobe (only air cells it created itself are relevant). */
function carveCave(seed: number, g: VoxelGrid, created: Uint8Array, tops: Map<number, number>): void {
  const r = REGIONS.find((q) => q.biome === 'caves')!;
  const glow = blockToByte('glow-stone');
  const a = hash3(seed + 31, 1, 1) * Math.PI;
  const dx = Math.cos(a), dz = Math.sin(a);
  for (let s = -6; s <= 6; s += 0.5) {
    const x = Math.floor(r.cx + dx * s), z = Math.floor(r.cz + dz * s);
    const top = tops.get(x + z * g.sx) ?? -1;
    if (top < 5) continue;
    for (const y of [top - 2, top - 3]) {
      for (const [ox, oz] of [[0, 0], [1, 0], [0, 1]] as const) {
        const i = g.index(x + ox, y, z + oz);
        if (g.inBounds(x + ox, y, z + oz) && created[i]) g.data[i] = 0;
      }
    }
    const ceil = g.index(x, top - 1, z);
    if (created[ceil] && hash3(seed + 37, x, z) < 0.25) g.data[ceil] = glow;
  }
}

function build(seed: number, base: VoxelGrid, biome: BiomeId): VoxelGrid {
  const g = base.clone();
  const created = new Uint8Array(g.data.length);
  const put: Put = (x, y, z, id) => {
    if (!g.inBounds(x, y, z)) return;
    const i = g.index(x, y, z);
    if (g.data[i] !== 0) return; // never overwrite anything that exists
    g.data[i] = blockToByte(id);
    created[i] = 1;
  };
  const cols: Col[] = [];
  const tops = new Map<number, number>();
  for (let x = 0; x < g.sx; x++) for (let z = 0; z < g.sz; z++) {
    const c = owner(seed, x, z);
    if (!c || c.region.biome !== biome) continue;
    const top = fillColumn(seed, put, c, x, z);
    cols.push({ x, z, d: c.d, top });
    tops.set(x + z * g.sx, top);
  }
  if (biome === 'caves') carveCave(seed, g, created, tops);
  decorate(seed, put, biome, cols);
  return g;
}

export function generateIsland(seed: number): WorldSave {
  const empty = new VoxelGrid(...WORLD_SIZE);
  const g = build(seed, empty, 'meadow');
  return g.toSave({ x: CX, z: CZ });
}

/**
 * Grows the island with a biome lobe. Only fills air; existing blocks (user builds) are kept.
 * Math biomes are grown by the math island generator (math-gen.ts).
 */
export function expandWorld(world: WorldSave, biome: AnyBiomeId, seed: number): WorldSave {
  if (isMathBiome(biome)) return expandMathWorld(world, biome, seed);
  const g0 = VoxelGrid.fromSave(world);
  if (g0.sx !== WORLD_SIZE[0] || g0.sy !== WORLD_SIZE[1] || g0.sz !== WORLD_SIZE[2]) {
    // Unknown size: copy into a standard grid first.
    const std = new VoxelGrid(...WORLD_SIZE);
    for (let y = 0; y < Math.min(g0.sy, std.sy); y++) for (let z = 0; z < Math.min(g0.sz, std.sz); z++) for (let x = 0; x < Math.min(g0.sx, std.sx); x++) std.set(x, y, z, g0.get(x, y, z));
    return build(seed, std, biome).toSave(world.avatar);
  }
  if (biome === 'meadow' && g0.count() > 0) {
    // The meadow is the starting island; re-running it only fills air too.
    return build(seed, g0, 'meadow').toSave(world.avatar);
  }
  return build(seed, g0, biome).toSave(world.avatar);
}

/** Center of a biome's region on its island (for camera framing / boss placement). */
export function biomeCenter(biome: AnyBiomeId): { x: number; z: number } {
  if (isMathBiome(biome)) return mathBiomeCenter(biome);
  const r = REGIONS.find((q) => q.biome === biome)!;
  return { x: r.cx, z: r.cz };
}
