/**
 * The math island's voxel world (אי המספרים). Pure and deterministic per seed.
 *
 * Layout (top view, 32×32, the default camera looks from +x +z):
 *   - quarry: the disc at the center (spawn, crane, crates, number-stones)
 *   - four lobes on the diagonals: towers behind (tall, so it never hides the island),
 *     valley to one side, wells in front (flat), canyon on the other side.
 *   - the fork: towers and wells both border the valley (valley → towers | wells), and
 *     they sit on opposite diagonals so they never overlap.
 *   - phase 2 (plan 2026-12-23 W-P2): an outer ring of four lobes in front of the island,
 *     where the 32×32 box had no room left. The grid grows to 44×16×44 toward +x +z (the
 *     camera side), so no existing coordinate moves (saved builds, ores, drops stay put).
 *     From the right to the left of the default view: falls (beyond wells), temple, village,
 *     farm (beside the canyon). The village sits between farm and temple, which it needs.
 *     Phase-2 lobes only take columns no phase-1 lobe owns, so every phase-1 world is
 *     byte-identical to what it was.
 * Each column belongs to the region with the strongest "inside-ness"; expanding a biome
 * only fills air cells (user builds are never touched), exactly as on the word island.
 *
 * Self-contained on purpose (no import from gen.ts): gen.ts dispatches math biomes here,
 * and a cycle between the two would be fragile.
 */
import type { BlockId, MathBiomeId, WorldSave } from '../core/types';
import { blockToByte } from './blocks-index';
import { VoxelGrid } from './grid';

/** The phase-1 box: phase-1 lobes never reach past it (their bytes stay as they were). */
const SIZE: [number, number, number] = [32, 16, 32];
/** The grid once a phase-2 lobe grows (grown toward +x +z only: no coordinate moves). */
export const MATH_SIZE_P2: readonly [number, number, number] = [44, 16, 44];
const CX = 16, CZ = 16;
const TOP_LIMIT = SIZE[1] - 1;
/** Column key stride (x + z * KS): wider than any math grid, so keys never alias. */
const KS = 64;

/** Append only: the view seeds each expansion with its index. */
export const MATH_BIOME_ORDER: readonly MathBiomeId[] = ['quarry', 'canyon', 'valley', 'towers', 'wells', 'falls', 'farm', 'temple', 'village'];
const PHASE2: ReadonlySet<MathBiomeId> = new Set<MathBiomeId>(['falls', 'farm', 'temple', 'village']);
/** The phase-2 lobes (grown into the outer ring). */
export function isPhase2Lobe(id: MathBiomeId): boolean { return PHASE2.has(id); }

/** Blocks each math biome's generator may place (tests and expandMathWorld). */
export const MATH_BIOME_PALETTE: Record<MathBiomeId, BlockId[]> = {
  quarry: ['terracotta', 'sand', 'sandstone', 'stone', 'number-stone', 'wood', 'planks'],
  canyon: ['rock-band', 'terracotta', 'sand', 'sandstone', 'stone', 'planks'],
  valley: ['grass', 'dirt', 'stone', 'coal-ore', 'rail', 'wood', 'planks', 'leaves', 'lantern', 'flower'],
  towers: ['slate', 'stone', 'brick', 'beam', 'wool-red'],
  wells: ['grass', 'dirt', 'stone', 'well-stone', 'water-glass', 'flower', 'wood', 'wool-white'],
  // Terraced falls: water streams down cascade-stone steps and pours off the rim.
  falls: ['grass', 'dirt', 'cascade-stone', 'water-glass', 'flower'],
  // Golden fields: hay plots inside wooden fences (area inside, perimeter outside), a barn.
  farm: ['grass', 'dirt', 'stone', 'hay', 'fence', 'wood', 'planks'],
  // Dark stone steps with a hexagon of glowing crystals (a polygon with a crystal on every corner).
  temple: ['stone', 'slate', 'temple-stone', 'crystal'],
  // Market awnings and lanterns between small houses.
  village: ['grass', 'dirt', 'stone', 'planks', 'brick', 'wood', 'market-stall', 'lantern', 'wool-red', 'wool-yellow'],
};

export function isMathBiome(id: string): id is MathBiomeId {
  return (MATH_BIOME_ORDER as readonly string[]).includes(id);
}

interface Region { biome: MathBiomeId; cx: number; cz: number; r: number; surface: number; amp: number; ang: number }

const LOBE_DIST = 9.5, LOBE_R = 5.6;
const DEG = Math.PI / 180;
/**
 * Lobe angles in the xz plane (x = cos, z = sin); the default camera sits at 45°.
 * towers 225° is straight behind; valley 295° and wells 5° follow at 70° steps, so the
 * valley borders both fork lobes while towers and wells (140° apart) never meet.
 */
const LOBES: [MathBiomeId, number, number, number][] = [
  // biome, angle, surface, amplitude
  ['towers', 225 * DEG, 9, 0.8],
  ['valley', 295 * DEG, 8, 0.8],
  ['wells', 5 * DEG, 7, 0.4],
  ['canyon', 135 * DEG, 9, 0.6],
];

const REGIONS: Region[] = [
  { biome: 'quarry', cx: CX, cz: CZ, r: 7.6, surface: 8, amp: 0.5, ang: 0 },
  ...LOBES.map(([biome, ang, surface, amp]): Region => ({
    biome, ang, surface, amp, r: LOBE_R, cx: CX + Math.cos(ang) * LOBE_DIST, cz: CZ + Math.sin(ang) * LOBE_DIST,
  })),
];
/**
 * The outer ring (phase 2), at RING_DIST from the island center. Angles run from the right
 * of the default view (falls, beside wells) round the front to the left (farm, beside the
 * canyon). All four are low, so the camera side never hides the island behind them.
 */
const RING_DIST = 17.5, RING_R = 6.3;
const RING: [MathBiomeId, number, number, number][] = [
  // biome, angle, surface, amplitude
  ['falls', 340 * DEG, 8, 0.3],
  ['temple', 22 * DEG, 8, 0.25],
  ['village', 61 * DEG, 7, 0.3],
  ['farm', 100 * DEG, 7, 0.1],
];
const REGIONS_P2: Region[] = RING.map(([biome, ang, surface, amp]): Region => ({
  biome, ang, surface, amp, r: RING_R, cx: CX + Math.cos(ang) * RING_DIST, cz: CZ + Math.sin(ang) * RING_DIST,
}));
const ALL_REGIONS: Region[] = [...REGIONS, ...REGIONS_P2];
const REGION_OF = new Map(ALL_REGIONS.map((r) => [r.biome, r]));

// ───────────── deterministic noise (same recipe as gen.ts) ─────────────

function hash3(seed: number, x: number, y: number, z = 0): number {
  let h = (seed | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (x | 0), 0x85ebca6b);
  h = Math.imul(h ^ (y | 0), 0xc2b2ae35);
  h = Math.imul(h ^ (z | 0), 0x27d4eb2f);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function smooth(t: number): number { return t * t * (3 - 2 * t); }

function noise2(seed: number, x: number, z: number, scale: number): number {
  const fx = x / scale, fz = z / scale;
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const tx = smooth(fx - ix), tz = smooth(fz - iz);
  const a = hash3(seed, ix, iz), b = hash3(seed, ix + 1, iz), c = hash3(seed, ix, iz + 1), d = hash3(seed, ix + 1, iz + 1);
  return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
}

function inside(seed: number, r: Region, x: number, z: number): number {
  const dx = x - r.cx, dz = z - r.cz;
  const ang = Math.atan2(dz, dx);
  const wobble = (noise2(seed + 17, Math.cos(ang) * 6 + 50, Math.sin(ang) * 6 + 50, 3) - 0.5) * 2.4;
  return 1 - Math.hypot(dx, dz) / (r.r + wobble);
}

interface Column {
  region: Region; d: number;
  /** The runner-up region and its inside-ness (may be < 0): heights blend across borders. */
  next: Region | null; dNext: number;
}

function owner(seed: number, x: number, z: number): Column | null {
  if (x < 1 || z < 1 || x > SIZE[0] - 2 || z > SIZE[2] - 2) return null;
  let best: Region | null = null, d1 = -Infinity, next: Region | null = null, d2 = -Infinity;
  for (const r of REGIONS) {
    const d = inside(seed, r, x + 0.5, z + 0.5);
    if (d > d1) { next = best; d2 = d1; best = r; d1 = d; } else if (d > d2) { next = r; d2 = d; }
  }
  if (!best || d1 <= 0) return null;
  return { region: best, d: d1, next, dNext: d2 };
}

/**
 * Phase-2 owner: only where no phase-1 region owns the column (so phase-1 bytes never
 * change). Heights blend with the strongest other region of either ring.
 */
function ownerP2(seed: number, x: number, z: number): Column | null {
  if (x < 1 || z < 1 || x > MATH_SIZE_P2[0] - 2 || z > MATH_SIZE_P2[2] - 2) return null;
  if (owner(seed, x, z)) return null;
  let best: Region | null = null, d1 = -Infinity;
  for (const r of REGIONS_P2) {
    const d = inside(seed, r, x + 0.5, z + 0.5);
    if (d > d1) { best = r; d1 = d; }
  }
  if (!best || d1 <= 0) return null;
  let next: Region | null = null, d2 = -Infinity;
  for (const r of ALL_REGIONS) {
    if (r === best) continue;
    const d = inside(seed, r, x + 0.5, z + 0.5);
    if (d > d2) { next = r; d2 = d; }
  }
  return { region: best, d: d1, next, dNext: d2 };
}

function columnOwner(seed: number, x: number, z: number): Column | null {
  return owner(seed, x, z) ?? ownerP2(seed, x, z);
}

/** Which math biome owns column (x, z) for this seed (null = sky). */
export function mathBiomeOwner(seed: number, x: number, z: number): MathBiomeId | null {
  return columnOwner(seed, x, z)?.region.biome ?? null;
}

/** Center of a math biome's region (camera framing, boss placement). */
export function mathBiomeCenter(biome: MathBiomeId): { x: number; z: number } {
  const r = REGION_OF.get(biome)!;
  return { x: r.cx, z: r.cz };
}

/** Perpendicular / along-axis coordinates of (x, z) relative to a lobe's radial axis. */
function axial(r: Region, x: number, z: number): { along: number; across: number } {
  const ux = Math.cos(r.ang), uz = Math.sin(r.ang);
  const dx = x - r.cx, dz = z - r.cz;
  return { along: dx * ux + dz * uz, across: -dx * uz + dz * ux };
}

/** Border band (inside-ness) over which two regions' heights blend, so the child can walk across. */
const BLEND = 0.25;

function regionHeight(seed: number, r: Region, d: number, x: number, z: number): number {
  let h = r.surface + (noise2(seed + 3, x, z, 4) - 0.5) * 2 * r.amp;
  switch (r.biome) {
    case 'quarry':
      // A quarry: a flat floor with a raised ledge ring before the rim.
      if (d < 0.34) h += 1;
      break;
    case 'towers':
      h += Math.max(0, d) * 2.2; // slate cliffs rising toward the lobe center
      break;
    case 'valley':
      h += Math.sin((x + z) * 0.5) * 0.6; // rolling hills
      break;
    case 'falls':
      h += 0.4 - fallsTerrace(r, x, z); // four terraces stepping down toward the outer rim (the top one level with wells)
      break;
    case 'temple':
      h += d > 0.62 ? 2 : d > 0.4 ? 1 : 0; // a stepped platform, one block per step
      break;
    default:
      break;
  }
  return h;
}

/** Falls terrace 0 (inner, highest) .. 3 (outer rim) of a column, from its place on the lobe axis. */
function fallsTerrace(r: Region, x: number, z: number): number {
  const t = (axial(r, x, z).along + r.r) / (2 * r.r);
  return Math.max(0, Math.min(3, Math.floor(t * 4)));
}

function surfaceHeight(seed: number, c: Column, x: number, z: number): number {
  let h = regionHeight(seed, c.region, c.d, x, z);
  const border = !!c.next && c.dNext > -BLEND;
  if (border) {
    const w1 = c.d + BLEND, w2 = c.dNext + BLEND;
    h = (h * w1 + regionHeight(seed, c.next!, c.dNext, x, z) * w2) / (w1 + w2);
  } else if (c.d < 0.14) {
    h -= 1; // the outer rim droops so it reads as a rim
  }
  return Math.max(2, Math.min(TOP_LIMIT - 4, Math.round(h)));
}

function bottomHeight(seed: number, c: Column, top: number, x: number, z: number): number {
  const depthFrac = Math.pow(Math.min(1, Math.max(0, c.d) * 1.3), 0.8);
  const jag = depthFrac >= 1 ? 0 : (hash3(seed + 5, x, z) - 0.5) * 2.2;
  const lowest = c.region.biome === 'quarry' ? 0 : 2;
  const b = Math.round(top - 2 - (top - 2 - lowest) * depthFrac + jag);
  return Math.max(lowest, Math.min(top - 1, b));
}

// ───────────── per-biome column fill ─────────────

type Put = (x: number, y: number, z: number, id: BlockId) => void;

/**
 * Valley rail line: the lobe's radial axis from the quarry side to the station near the
 * rim, rasterised 4-connected (grid traversal) so every rail touches the next by a side.
 */
const RAIL_CELLS: ReadonlySet<number> = (() => {
  const r = REGION_OF.get('valley')!;
  const ux = Math.cos(r.ang), uz = Math.sin(r.ang);
  const x0 = r.cx - ux * r.r, z0 = r.cz - uz * r.r;
  const len = r.r * 2 - 1.6;
  const out = new Set<number>();
  let x = Math.floor(x0), z = Math.floor(z0);
  const sx = Math.sign(ux), sz = Math.sign(uz);
  let tMaxX = ux !== 0 ? ((sx > 0 ? x + 1 : x) - x0) / ux : Infinity;
  let tMaxZ = uz !== 0 ? ((sz > 0 ? z + 1 : z) - z0) / uz : Infinity;
  const dX = ux !== 0 ? Math.abs(1 / ux) : Infinity, dZ = uz !== 0 ? Math.abs(1 / uz) : Infinity;
  for (;;) {
    out.add(x + z * KS);
    if (Math.min(tMaxX, tMaxZ) > len) break;
    if (tMaxX < tMaxZ) { x += sx; tMaxX += dX; } else { z += sz; tMaxZ += dZ; }
  }
  return out;
})();

function onRail(x: number, z: number): boolean {
  return RAIL_CELLS.has(x + z * KS);
}

function columnBlock(seed: number, c: Column, x: number, y: number, z: number, top: number, rnd: number): BlockId {
  const depth = top - y;
  switch (c.region.biome) {
    case 'quarry':
      if (depth === 0) return rnd < 0.16 ? 'sand' : 'terracotta';
      if (depth <= 2) return rnd < 0.1 ? 'number-stone' : depth === 1 ? 'terracotta' : 'sandstone';
      return rnd < 0.06 ? 'number-stone' : depth <= 4 ? 'sandstone' : 'stone';
    case 'canyon':
      // Layered bands, one "place value" per layer.
      if (depth === 0) return rnd < 0.14 ? 'sand' : 'rock-band';
      if (depth >= 6) return 'stone';
      // Walls in bands of 3 (red, ochre, sand), the same height everywhere, like strata.
      return (['rock-band', 'terracotta', 'sandstone'] as const)[(y + Math.floor(hash3(seed + 41, 0, 0) * 3)) % 3]!;
    case 'valley':
      if (depth === 0) return onRail(x, z) ? 'rail' : 'grass';
      if (depth <= 2) return 'dirt';
      return rnd < 0.07 ? 'coal-ore' : 'stone';
    case 'towers':
      if (depth <= 3) return depth === 0 && rnd < 0.15 ? 'stone' : 'slate';
      return 'stone';
    case 'wells':
      if (depth === 0) return 'grass';
      if (depth <= 2) return 'dirt';
      return 'stone';
    case 'falls':
      if (depth === 0) return onStream(x, z) ? 'water-glass' : 'grass';
      if (depth <= 2) return 'dirt';
      return 'cascade-stone';
    case 'farm':
      if (depth === 0) return 'grass';
      if (depth <= 2) return 'dirt';
      return 'stone';
    case 'temple':
      if (depth === 0) return c.d > 0.4 ? 'temple-stone' : 'slate';
      if (depth <= 2) return c.d > 0.4 ? 'temple-stone' : 'slate';
      return 'stone';
    case 'village':
      if (depth === 0) return 'grass';
      if (depth <= 2) return 'dirt';
      return 'stone';
  }
}

/** The falls stream: the lobe's radial axis, from a spring near the middle out to the rim. */
function onStream(x: number, z: number): boolean {
  const r = REGION_OF.get('falls')!;
  const { along, across } = axial(r, x + 0.5, z + 0.5);
  return Math.abs(across) < 0.75 && along > -r.r * 0.35;
}

interface Col { x: number; z: number; d: number; top: number }

function fillColumn(seed: number, put: Put, c: Column, x: number, z: number): number {
  const top = surfaceHeight(seed, c, x, z);
  const bottom = bottomHeight(seed, c, top, x, z);
  for (let y = bottom; y <= top; y++) put(x, y, z, columnBlock(seed, c, x, y, z, top, hash3(seed + 11, x, y, z)));
  return top;
}

const dist2c = (x: number, z: number) => Math.hypot(x + 0.5 - CX, z + 0.5 - CZ);

/** Columns of `cols` whose square of half-size `h` around (x, z) is fully inside the biome at the same top. */
function flatSite(tops: Map<number, number>, x: number, z: number, h: number): number {
  const t = tops.get(x + z * KS);
  if (t === undefined) return -1;
  for (let dx = -h; dx <= h; dx++) for (let dz = -h; dz <= h; dz++) if (tops.get(x + dx + (z + dz) * KS) !== t) return -1;
  return t;
}

function decorateQuarry(seed: number, put: Put, cols: Col[], tops: Map<number, number>): void {
  // The crane, on the far side of the spawn as seen from the default camera (between the
  // canyon and towers lobes): a wood mast with a plank arm, holding a big 2×2×2 number-stone
  // clear of the spawn clearing.
  const mx = CX - 5, mz = CZ;
  const mt = tops.get(mx + mz * KS);
  if (mt !== undefined) {
    const h = Math.min(6, TOP_LIMIT - mt);
    const armY = mt + h;
    for (let y = mt + 1; y <= armY; y++) put(mx, y, mz, 'wood');
    for (let z = mz - 1; z >= mz - 3; z--) put(mx, armY, z, 'planks');
    for (let dx = -1; dx <= 0; dx++) for (let dz = -3; dz <= -2; dz++) for (const y of [armY - 1, armY - 2]) put(mx + dx, y, mz + dz, 'number-stone');
  }
  const clearing = (x: number, z: number) => dist2c(x, z) < 4.8;
  const crane = (x: number, z: number) => Math.abs(x - mx + 0.5) <= 2 && z <= mz + 1 && z >= mz - 4;
  const crates: [number, number][] = [];
  for (const { x, z, d, top } of cols) {
    if (top >= TOP_LIMIT - 2) continue;
    const r = hash3(seed + 23, x, z), r2 = hash3(seed + 29, x, z);
    if (clearing(x, z) || crane(x, z) || d < 0.2) continue;
    if (r < 0.06 && crates.every(([a, b]) => Math.hypot(a - x, b - z) >= 3)) {
      // A crate stack (planks), 1–2 high.
      const h = 1 + Math.floor(r2 * 2);
      for (let y = 1; y <= h; y++) put(x, top + y, z, 'planks');
      crates.push([x, z]);
    } else if (r > 0.93) {
      put(x, top + 1, z, 'number-stone'); // a loose engraved block lying around
    }
  }
}

/** The dry river: a 2-wide channel across the lobe (perpendicular to its axis), with a plank bridge. */
function carveCanyon(seed: number, g: VoxelGrid, created: Uint8Array, cols: Col[]): void {
  const r = REGION_OF.get('canyon')!;
  const shift = (hash3(seed + 31, 1, 1) - 0.5) * 1.2;
  const sand = blockToByte('sand'), planks = blockToByte('planks');
  for (const { x, z, d, top } of cols) {
    if (d < 0.22 || top < 5) continue;
    const { along, across } = axial(r, x + 0.5, z + 0.5);
    if (Math.abs(along - shift) > 1.05) continue;
    const bridge = Math.abs(across) < 1.2;
    for (const y of [top, top - 1]) {
      const i = g.index(x, y, z);
      if (created[i]) g.data[i] = 0;
    }
    const floor = g.index(x, top - 2, z);
    if (created[floor]) g.data[floor] = sand;
    if (bridge) {
      const i = g.index(x, top, z);
      if (created[i]) g.data[i] = planks;
    }
  }
}

function decorateValley(seed: number, put: Put, cols: Col[], tops: Map<number, number>): void {
  const r = REGION_OF.get('valley')!;
  // The station near the outer end of the line: a lantern on a post beside the rail, and a
  // coal cart on the other side. Walk back from the end until both sides have ground.
  const rails = cols.filter((c) => onRail(c.x, c.z))
    .sort((p, q) => axial(r, q.x + 0.5, q.z + 0.5).along - axial(r, p.x + 0.5, p.z + 0.5).along);
  const sides: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const free = (x: number, z: number, need: number) => {
    const t = tops.get(x + z * KS);
    return t !== undefined && !onRail(x, z) && t + need <= TOP_LIMIT ? t : -1;
  };
  let post = false, cart = false, postAt = -1;
  for (const c of rails) {
    if (post && cart) break;
    for (const [dx, dz] of sides) {
      const x = c.x + dx, z = c.z + dz;
      if (!post) {
        const t = free(x, z, 3);
        if (t >= 0) { put(x, t + 1, z, 'wood'); put(x, t + 2, z, 'wood'); put(x, t + 3, z, 'lantern'); post = true; postAt = x + z * KS; continue; }
      }
      if (post && !cart) {
        const t = free(x, z, 2);
        if (t >= 0 && x + z * KS !== postAt) { put(x, t + 1, z, 'planks'); put(x, t + 2, z, 'coal-ore'); cart = true; }
      }
    }
  }
  const trees: [number, number][] = [];
  for (const { x, z, d, top } of cols) {
    if (onRail(x, z)) continue;
    const { across } = axial(r, x + 0.5, z + 0.5);
    if (Math.abs(across) < 2) continue; // keep the track clear
    const a = hash3(seed + 23, x, z), b = hash3(seed + 29, x, z);
    if (d > 0.3 && a < 0.07 && top + 6 <= TOP_LIMIT && trees.every(([tx, tz]) => Math.hypot(tx - x, tz - z) >= 4)) {
      for (let y = 1; y <= 3; y++) put(x, top + y, z, 'wood');
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = 3; dy <= 4; dy++) {
        if (dy === 4 && Math.abs(dx) + Math.abs(dz) > 1) continue;
        if (dx === 0 && dz === 0 && dy === 3) continue;
        put(x + dx, top + dy, z + dz, 'leaves');
      }
      trees.push([x, z]);
    } else if (b > 0.9) {
      put(x, top + 1, z, 'flower');
    }
  }
}

function decorateTowers(seed: number, put: Put, cols: Col[], tops: Map<number, number>): void {
  const placed: [number, number][] = [];
  const order = cols.filter((c) => c.d > 0.3).sort((a, b) => hash3(seed + 43, a.x, a.z) - hash3(seed + 43, b.x, b.z));
  for (const c of order) {
    if (placed.length >= 2) break;
    if (placed.some(([x, z]) => Math.hypot(x - c.x, z - c.z) < 5)) continue;
    // A 2×2 footprint (x..x+1, z..z+1), flat, with room for at least 3 floors and the flag.
    const t = c.top;
    let flat = true;
    for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) if (tops.get(c.x + dx + (c.z + dz) * KS) !== t) flat = false;
    const h = Math.min(4, TOP_LIMIT - 1 - t);
    if (!flat || h < 3) continue;
    for (let y = 1; y <= h; y++) {
      const id: BlockId = y % 2 === 0 ? 'beam' : 'brick'; // stacked floors of brick and beam
      for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) put(c.x + dx, t + y, c.z + dz, id);
    }
    put(c.x, t + h + 1, c.z, 'wool-red'); // the flag
    // Scaffolding beside the tower.
    const sx = c.x - 1, st = tops.get(sx + c.z * KS);
    if (st !== undefined && st === t) for (let y = 1; y < h; y++) put(sx, t + y, c.z, 'beam');
    placed.push([c.x, c.z]);
  }
}

function decorateWells(seed: number, put: Put, cols: Col[], tops: Map<number, number>): void {
  const wells: [number, number][] = [];
  const order = cols.filter((c) => c.d > 0.25).sort((a, b) => hash3(seed + 47, a.x, a.z) - hash3(seed + 47, b.x, b.z));
  for (const c of order) {
    if (wells.length >= 2) break;
    if (wells.some(([x, z]) => Math.hypot(x - c.x, z - c.z) < 5)) continue;
    const t = flatSite(tops, c.x, c.z, 1);
    if (t < 0 || t + 2 > TOP_LIMIT) continue;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      put(c.x + dx, t + 1, c.z + dz, dx === 0 && dz === 0 ? 'water-glass' : 'well-stone');
    }
    wells.push([c.x, c.z]);
  }
  // A windmill: a wood mast with a plus of white sails.
  const far = (x: number, z: number) => wells.every(([a, b]) => Math.hypot(a - x, b - z) >= 4);
  let mill = false;
  for (const c of order) {
    if (mill) break;
    if (c.d < 0.3 || !far(c.x, c.z) || c.top + 7 > TOP_LIMIT) continue;
    if (![[2, -2], [-2, 2], [1, -1], [-1, 1]].every(([dx, dz]) => tops.has(c.x + dx! + (c.z + dz!) * KS))) continue;
    const t = c.top;
    for (let y = 1; y <= 5; y++) put(c.x, t + y, c.z, 'wood');
    const hub = t + 5;
    // Sails in the plane facing the default camera (+x +z diagonal → plane along x - z).
    for (const k of [1, 2]) {
      put(c.x + k, hub, c.z - k, 'wool-white'); put(c.x - k, hub, c.z + k, 'wool-white');
      put(c.x, hub + k, c.z, 'wool-white');
    }
    put(c.x, hub - 1, c.z, 'wood');
    mill = true;
  }
  for (const { x, z, top } of cols) {
    if (hash3(seed + 29, x, z) > 0.88 && wells.every(([a, b]) => Math.max(Math.abs(a - x), Math.abs(b - z)) > 1)) put(x, top + 1, z, 'flower');
  }
}

// ───────────── phase-2 lobes ─────────────

/**
 * Falls: the stream's rim column pours off the island (water hanging under the rim), the
 * terrace risers show cascade-stone, and a few flowers line the banks.
 */
function decorateFalls(seed: number, g: VoxelGrid, created: Uint8Array, put: Put, cols: Col[], tops: Map<number, number>): void {
  const r = REGION_OF.get('falls')!;
  const ux = Math.cos(r.ang), uz = Math.sin(r.ang);
  const cascade = blockToByte('cascade-stone');
  for (const { x, z, top } of cols) {
    // Risers: a terrace edge (a lower falls neighbour) shows cascade-stone on top.
    if (!onStream(x, z)) {
      const lower = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).some(([dx, dz]) => {
        const t = tops.get(x + dx + (z + dz) * KS);
        return t !== undefined && t < top;
      });
      const i = g.index(x, top, z);
      if (lower) { if (created[i]) g.data[i] = cascade; } else if (hash3(seed + 29, x, z) > 0.9 && top + 1 <= TOP_LIMIT) put(x, top + 1, z, 'flower');
      continue;
    }
    // The waterfall: the outermost stream column (sky just outward) hangs water under its ground.
    const ox = Math.floor(x + 0.5 + ux * 1.2), oz = Math.floor(z + 0.5 + uz * 1.2);
    if (tops.has(ox + oz * KS) || mathBiomeOwner(seed, ox, oz) !== null) continue;
    // The ground run's bottom (the hanging water below it is not ground: re-runs stay idempotent).
    const water = blockToByte('water-glass');
    let bottom = top;
    while (bottom > 0 && g.get(x, bottom - 1, z) !== 0 && g.get(x, bottom - 1, z) !== water) bottom--;
    for (let y = bottom - 1; y >= Math.max(1, bottom - 6); y--) put(x, y, z, 'water-glass');
  }
}

/** Farm: up to two fenced hay plots (gate toward the lobe center), hay bales and a small barn. */
function decorateFarm(seed: number, put: Put, g: VoxelGrid, created: Uint8Array, cols: Col[], tops: Map<number, number>): void {
  const r = REGION_OF.get('farm')!;
  const hay = blockToByte('hay');
  const used = new Set<number>();
  const plots: [number, number, number, number][] = [];
  const order = cols.filter((c) => c.d > 0.2).sort((a, b) => hash3(seed + 53, a.x, a.z) - hash3(seed + 53, b.x, b.z));
  const sizes: [number, number][] = [[3, 3], [3, 2]];
  for (const [w, h] of sizes) {
    for (const c of order) {
      // Interior x..x+w-1, z..z+h-1; the fence ring one cell around it.
      const x0 = c.x - 1, z0 = c.z - 1, x1 = c.x + w, z1 = c.z + h;
      let ok = c.top + 1 <= TOP_LIMIT;
      for (let x = x0 - 1; ok && x <= x1 + 1; x++) for (let z = z0 - 1; ok && z <= z1 + 1; z++) {
        const k = x + z * KS;
        const ring = x >= x0 && x <= x1 && z >= z0 && z <= z1;
        if (ring && tops.get(k) !== c.top) ok = false;
        if (used.has(k)) ok = false;
      }
      if (!ok) continue;
      // The gate: the ring cell nearest the lobe center (never a corner).
      let gate = -1, best = Infinity;
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const edge = x === x0 || x === x1 || z === z0 || z === z1;
        const corner = (x === x0 || x === x1) && (z === z0 || z === z1);
        if (!edge || corner) continue;
        const d = Math.hypot(x + 0.5 - r.cx, z + 0.5 - r.cz);
        if (d < best) { best = d; gate = x + z * KS; }
      }
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const edge = x === x0 || x === x1 || z === z0 || z === z1;
        if (edge) { if (x + z * KS !== gate) put(x, c.top + 1, z, 'fence'); continue; }
        const i = g.index(x, c.top, z);
        if (created[i]) g.data[i] = hay; // the field: area inside the fence
      }
      for (let x = x0 - 1; x <= x1 + 1; x++) for (let z = z0 - 1; z <= z1 + 1; z++) used.add(x + z * KS);
      plots.push([x0, z0, x1, z1]);
      break;
    }
  }
  // The barn: 3×3, wood corner posts, plank walls with a door toward the center, a hay roof.
  // Its ground may step by one: walls start on each column's own ground.
  for (const c of order) {
    let ok = true, top = -1, low = Infinity;
    for (let dx = -1; ok && dx <= 1; dx++) for (let dz = -1; ok && dz <= 1; dz++) {
      const k = c.x + dx + (c.z + dz) * KS;
      const t = tops.get(k);
      if (t === undefined || used.has(k)) { ok = false; break; }
      top = Math.max(top, t); low = Math.min(low, t);
    }
    if (!ok || top - low > 1 || top + 4 > TOP_LIMIT) continue;
    const toC = Math.atan2(r.cz - c.z, r.cx - c.x);
    const door: [number, number] = Math.abs(Math.cos(toC)) > Math.abs(Math.sin(toC)) ? [Math.sign(Math.cos(toC)), 0] : [0, Math.sign(Math.sin(toC))];
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const corner = dx !== 0 && dz !== 0;
      const t = tops.get(c.x + dx + (c.z + dz) * KS)!;
      if (dx !== 0 || dz !== 0) for (let y = t + 1; y <= top + 2; y++) {
        if (dx === door[0] && dz === door[1] && y > t) continue; // the door
        put(c.x + dx, y, c.z + dz, corner ? 'wood' : 'planks');
      }
      put(c.x + dx, top + 3, c.z + dz, 'hay');
    }
    put(c.x, top + 4, c.z, 'hay');
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) used.add(c.x + dx + (c.z + dz) * KS);
    break;
  }
  // Hay bales: a few loose blocks on the grass.
  let bales = 0;
  for (const c of order) {
    if (bales >= 3) break;
    if (used.has(c.x + c.z * KS) || c.top + 1 > TOP_LIMIT || hash3(seed + 59, c.x, c.z) > 0.25) continue;
    put(c.x, c.top + 1, c.z, 'hay');
    used.add(c.x + c.z * KS);
    bales++;
  }
}

/** Temple: a hexagon of crystals on pedestals around the platform top, with one on the altar. */
function decorateTemple(seed: number, put: Put, cols: Col[], tops: Map<number, number>): void {
  const r = REGION_OF.get('temple')!;
  // The platform's highest columns (d > 0.62); the hexagon goes round their middle.
  const high = cols.filter((c) => c.d > 0.62);
  if (high.length === 0) return;
  let ax = 0, az = 0;
  for (const c of high) { ax += c.x; az += c.z; }
  ax = Math.round(ax / high.length); az = Math.round(az / high.length);
  const spin = hash3(seed + 61, 2, 3) * Math.PI / 3;
  const R = 2.6;
  const placed = new Set<number>();
  for (let k = 0; k < 6; k++) {
    const a = spin + (k * Math.PI) / 3;
    const x = Math.round(ax + Math.cos(a) * R), z = Math.round(az + Math.sin(a) * R);
    const t = tops.get(x + z * KS);
    if (t === undefined || placed.has(x + z * KS) || t + 2 > TOP_LIMIT) continue;
    put(x, t + 1, z, 'temple-stone');
    put(x, t + 2, z, 'crystal');
    placed.add(x + z * KS);
  }
  const at = tops.get(ax + az * KS);
  if (at !== undefined && at + 1 <= TOP_LIMIT) { put(ax, at + 1, az, 'crystal'); placed.add(ax + az * KS); }
  // Two tall gate pillars at the lower step, toward the island center.
  const toC = Math.atan2(CZ - r.cz, CX - r.cx);
  for (const side of [-1, 1]) {
    const a = toC + side * 0.5;
    const x = Math.round(r.cx + Math.cos(a) * r.r * 0.62), z = Math.round(r.cz + Math.sin(a) * r.r * 0.62);
    const t = tops.get(x + z * KS);
    if (t === undefined || t + 4 > TOP_LIMIT || placed.has(x + z * KS)) continue;
    placed.add(x + z * KS);
    for (let y = 1; y <= 3; y++) put(x, t + y, z, 'temple-stone');
    put(x, t + 4, z, 'crystal');
  }
}

/** Village: two small houses, two market stalls with striped awnings, lantern posts. */
function decorateVillage(seed: number, put: Put, cols: Col[], tops: Map<number, number>): void {
  const r = REGION_OF.get('village')!;
  const used = new Set<number>();
  const order = cols.filter((c) => c.d > 0.22).sort((a, b) => hash3(seed + 67, a.x, a.z) - hash3(seed + 67, b.x, b.z));
  const clear = (x: number, z: number, h: number, flat: number) => {
    const t = tops.get(x + z * KS);
    if (t === undefined || t + 5 > TOP_LIMIT) return -1;
    for (let dx = -h; dx <= h; dx++) for (let dz = -h; dz <= h; dz++) {
      const k = x + dx + (z + dz) * KS;
      if (used.has(k)) return -1;
      if (Math.abs(dx) <= flat && Math.abs(dz) <= flat && tops.get(k) !== t) return -1;
    }
    return t;
  };
  const mark = (x: number, z: number, h: number) => {
    for (let dx = -h; dx <= h; dx++) for (let dz = -h; dz <= h; dz++) used.add(x + dx + (z + dz) * KS);
  };
  const doorTo = (x: number, z: number): [number, number] => {
    const a = Math.atan2(r.cz - z, r.cx - x);
    return Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? [Math.sign(Math.cos(a)), 0] : [0, Math.sign(Math.sin(a))];
  };
  let houses = 0;
  for (const c of order) {
    if (houses >= 2) break;
    const t = clear(c.x, c.z, 2, 1);
    if (t < 0) continue;
    const door = doorTo(c.x, c.z);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const corner = dx !== 0 && dz !== 0;
      if (dx !== 0 || dz !== 0) for (let y = 1; y <= 2; y++) {
        if (dx === door[0] && dz === door[1]) continue;
        put(c.x + dx, t + y, c.z + dz, corner ? 'wood' : 'planks');
      }
      put(c.x + dx, t + 3, c.z + dz, 'brick');
    }
    put(c.x, t + 4, c.z, 'brick');
    mark(c.x, c.z, 2);
    houses++;
  }
  let stalls = 0;
  for (const c of order) {
    if (stalls >= 2) break;
    const t = clear(c.x, c.z, 1, 1);
    if (t < 0) continue;
    // A counter of two market-stall blocks between two posts, under a striped awning.
    const alongX = hash3(seed + 71, c.x, c.z) < 0.5;
    const ax = alongX ? 1 : 0, az = alongX ? 0 : 1;
    put(c.x, t + 1, c.z, 'market-stall');
    put(c.x - ax, t + 1, c.z - az, 'wood'); put(c.x - ax, t + 2, c.z - az, 'wood');
    put(c.x + ax, t + 1, c.z + az, 'wood'); put(c.x + ax, t + 2, c.z + az, 'wood');
    for (let k = -1; k <= 1; k++) put(c.x + ax * k, t + 3, c.z + az * k, (k + stalls) % 2 === 0 ? 'wool-red' : 'wool-yellow');
    mark(c.x, c.z, 1);
    stalls++;
  }
  let lamps = 0;
  for (const c of order) {
    if (lamps >= 3) break;
    const t = clear(c.x, c.z, 1, 0);
    if (t < 0) continue;
    put(c.x, t + 1, c.z, 'wood'); put(c.x, t + 2, c.z, 'lantern');
    mark(c.x, c.z, 1);
    lamps++;
  }
}

// ───────────── build ─────────────

function build(seed: number, base: VoxelGrid, biome: MathBiomeId): VoxelGrid {
  const g = base.clone();
  const created = new Uint8Array(g.data.length);
  const p2 = PHASE2.has(biome);
  // A phase-1 lobe stays inside its phase-1 box, exactly as before phase 2 (byte-identical).
  const bx = p2 ? g.sx : Math.min(g.sx, SIZE[0]), bz = p2 ? g.sz : Math.min(g.sz, SIZE[2]);
  const put: Put = (x, y, z, id) => {
    if (!g.inBounds(x, y, z) || x >= bx || z >= bz) return;
    const i = g.index(x, y, z);
    if (g.data[i] !== 0) return; // never overwrite anything that exists
    g.data[i] = blockToByte(id);
    created[i] = 1;
  };
  const cols: Col[] = [];
  const tops = new Map<number, number>();
  for (let x = 0; x < bx; x++) for (let z = 0; z < bz; z++) {
    const c = p2 ? ownerP2(seed, x, z) : owner(seed, x, z);
    if (!c || c.region.biome !== biome) continue;
    const top = fillColumn(seed, put, c, x, z);
    cols.push({ x, z, d: c.d, top });
    tops.set(x + z * KS, top);
  }
  switch (biome) {
    case 'quarry': decorateQuarry(seed, put, cols, tops); break;
    case 'canyon': carveCanyon(seed, g, created, cols); break;
    case 'valley': decorateValley(seed, put, cols, tops); break;
    case 'towers': decorateTowers(seed, put, cols, tops); break;
    case 'wells': decorateWells(seed, put, cols, tops); break;
    case 'falls': decorateFalls(seed, g, created, put, cols, tops); break;
    case 'farm': decorateFarm(seed, put, g, created, cols, tops); break;
    case 'temple': decorateTemple(seed, put, cols, tops); break;
    case 'village': decorateVillage(seed, put, cols, tops); break;
  }
  return g;
}

/** The math island on its first visit: the quarry only (the lobes grow as bosses fall). */
export function generateMathIsland(seed: number): WorldSave {
  return build(seed, new VoxelGrid(...SIZE), 'quarry').toSave({ x: CX, z: CZ });
}

/** Grid size a world needs for a biome: never smaller than it is (a grown island never shrinks). */
export function mathGridSize(size: readonly number[], biome: MathBiomeId): [number, number, number] {
  const need = PHASE2.has(biome) ? MATH_SIZE_P2 : SIZE;
  return [Math.max(size[0] ?? 0, need[0]), Math.max(size[1] ?? 0, need[1]), Math.max(size[2] ?? 0, need[2])];
}

/**
 * Grows the math island with a biome. Only fills air; existing blocks (user builds) are kept.
 * A world smaller than the biome needs is first copied into a larger grid at the same
 * coordinates (a phase-2 lobe grows it to 44×16×44 toward +x +z).
 */
export function expandMathWorld(world: WorldSave, biome: MathBiomeId, seed: number): WorldSave {
  const g0 = VoxelGrid.fromSave(world);
  const [sx, sy, sz] = mathGridSize(world.size, biome);
  if (g0.sx !== sx || g0.sy !== sy || g0.sz !== sz) {
    const std = new VoxelGrid(sx, sy, sz);
    for (let y = 0; y < g0.sy; y++) for (let z = 0; z < g0.sz; z++) for (let x = 0; x < g0.sx; x++) std.set(x, y, z, g0.get(x, y, z));
    return build(seed, std, biome).toSave(world.avatar);
  }
  return build(seed, g0, biome).toSave(world.avatar);
}
