/**
 * The multiplication-table frame on the math island (math-phase2-gameplay §1.1).
 *
 * An upright stone frame of 11 × 11 cells, standing on the quarry like a ruined gate:
 * the header row (1..10) along the top, the header column down the left, the "×" in the
 * corner and the 10 × 10 table below and right of them (1×1 at the top left, as on the
 * table screen; number rows are LTR inside the RTL UI). Each cell's look is its tier:
 * a dark socket, a shard of light, then engraved stone, polished iron and shimmering gold.
 * A cracked cell keeps its tier, dims and shows a crack.
 *
 * Pure parts (unit-tested, no DOM): the cell layout, the tile atlas pixels, the change
 * diff (mirror-twin flights, row slides), the site search, the ray hit.
 * WebGL edge: `TableFrame`, one merged geometry per material (3 draw calls), built from a
 * code-generated DataTexture (NearestFilter), rebuilt only when the view changes.
 */
import * as THREE from 'three';
import type { TableMonumentView, TableTier } from '../core/types';

// ───────────── layout ─────────────

/** Cells per side: the 10 × 10 table plus its header row and column. */
export const FRAME_N = 11;
/** World size of one cell (blocks). */
export const CELL = 0.42;
/** Cell slab depth, the stone border around the cells, the plinth under the frame. */
export const DEPTH = 0.45;
export const BORDER = 0.25;
export const PLINTH = 0.5;
/** Overall frame extents in its own space (x across, y up from the ground, z toward the viewer). */
export const FRAME_W = FRAME_N * CELL + BORDER * 2;
export const FRAME_H = PLINTH + FRAME_N * CELL + BORDER;
/** Extra height while the crown (rows 2, 5 and 10 crafted) stands on top. */
export const CROWN_H = 0.5;
export const FRAME_D = DEPTH + 0.3;

/** How far a cell sits back in its socket. Crafted rows are flush with the frame. */
export const INSET = { socket: 0.16, loose: 0.08, flush: 0 } as const;

export type Glow = 'none' | 'iron' | 'gold';

/** One cell slab of the frame, in frame space (center x, y; z offset of its front face). */
export interface FramePiece {
  /** Column 0..10 (0 = the header column) and row 0..10 (0 = the header row). */
  i: number; j: number;
  /** Table row/column (1..10) for table cells, 0 for headers. */
  r: number; c: number;
  tile: number;
  /** Back from the front plane (blocks). */
  inset: number;
  glow: Glow;
  /** Vertex brightness: sockets darker, the diagonal (squares) faintly brighter. */
  shade: number;
  x: number; y: number;
}

/** Frame-space center of cell (i, j): column i from the left, row j from the top. */
export function cellCenter(i: number, j: number): { x: number; y: number } {
  return { x: (i - (FRAME_N - 1) / 2) * CELL, y: PLINTH + (FRAME_N - 1 - j) * CELL + CELL / 2 };
}

type Cell = TableMonumentView['cells'][number];

/** The cell list as a lookup (r, c) → cell (missing cells read as empty). */
export function cellMap(view: TableMonumentView | null): Map<number, Cell> {
  const m = new Map<number, Cell>();
  if (view) for (const c of view.cells) m.set(c.r * 16 + c.c, c);
  return m;
}

/** Every piece of the frame for a view (121 slabs). `hidden` cells (r*16+c) are left out (in flight). */
export function framePieces(view: TableMonumentView, hidden?: ReadonlySet<number>): FramePiece[] {
  const cells = cellMap(view);
  const rows = new Set(view.rowsCrafted);
  const out: FramePiece[] = [];
  for (let j = 0; j < FRAME_N; j++) for (let i = 0; i < FRAME_N; i++) {
    const { x, y } = cellCenter(i, j);
    if (i === 0 || j === 0) {
      const tile = i === 0 && j === 0 ? TILE.corner : TILE.header + (i === 0 ? j : i) - 1;
      out.push({ i, j, r: 0, c: 0, tile, inset: 0, glow: 'none', shade: 1, x, y });
      continue;
    }
    const r = j, c = i;
    if (hidden?.has(r * 16 + c)) continue;
    const cell = cells.get(r * 16 + c);
    const tier: TableTier = cell?.tier ?? 0;
    const cracked = !!cell?.cracked && tier >= 2;
    const lit = tier >= 2;
    const inset = !lit ? INSET.socket : rows.has(r) ? INSET.flush : INSET.loose;
    const glow: Glow = !lit || cracked ? 'none' : tier === 4 ? 'gold' : tier === 3 ? 'iron' : 'none';
    let shade = lit ? (rows.has(r) ? 1.06 : 1) : 0.8;
    if (r === c) shade *= 1.16;
    out.push({ i, j, r, c, tile: cellTile(r, c, tier, cracked), inset, glow, shade, x, y });
  }
  return out;
}

/** Counts the debug hook reports (WorldDebug.table). */
export function frameStats(view: TableMonumentView): { lit: number; cracked: number; rows: number; complete: boolean; gold: boolean } {
  return {
    lit: view.cells.filter((c) => c.tier >= 2).length,
    cracked: view.cells.filter((c) => c.cracked).length,
    rows: view.rowsCrafted.length,
    complete: view.complete,
    gold: view.gold,
  };
}

/** The crown: rows 2, 5 and 10 all crafted (gameplay §1.5). */
export function hasCrown(view: TableMonumentView | null): boolean {
  return !!view && [2, 5, 10].every((r) => view.rowsCrafted.includes(r));
}

// ───────────── tiles ─────────────

/** Tile slots of the frame atlas. Cells: 3 tiers × (sound, cracked) × 100 products. */
export const TILE = {
  border: 0, socket: 1, shard: 2, corner: 3, crown: 4,
  /** Header numbers 1..10. */
  header: 5,
  /** First table-cell tile. */
  cells: 15,
} as const;
export const TILE_COUNT = TILE.cells + 600;
export const TILE_PX = 16;
export const ATLAS_COLS = 32;
export const ATLAS_ROWS = Math.ceil(TILE_COUNT / ATLAS_COLS);

/** Atlas tile of a table cell: sockets for tiers 0 and 1, then the engraved block of its tier. */
export function cellTile(r: number, c: number, tier: TableTier, cracked: boolean): number {
  if (tier <= 0) return TILE.socket;
  if (tier === 1) return TILE.shard;
  const look = (tier - 2) * 2 + (cracked ? 1 : 0);
  return TILE.cells + look * 100 + (r - 1) * 10 + (c - 1);
}

/** The inverse of cellTile for cell tiles (tests, debugging). */
export function tileInfo(tile: number): { product: number; tier: TableTier; cracked: boolean } | null {
  if (tile < TILE.cells || tile >= TILE_COUNT) return null;
  const k = tile - TILE.cells;
  const look = Math.floor(k / 100), cell = k % 100;
  const r = Math.floor(cell / 10) + 1, c = (cell % 10) + 1;
  return { product: r * c, tier: (Math.floor(look / 2) + 2) as TableTier, cracked: look % 2 === 1 };
}

/** 3×5 pixel digits (rows top to bottom). */
export const DIGITS: readonly string[][] = [
  ['111', '101', '101', '101', '111'], ['010', '110', '010', '010', '111'], ['111', '001', '111', '100', '111'],
  ['111', '001', '111', '001', '111'], ['101', '101', '111', '001', '001'], ['111', '100', '111', '001', '111'],
  ['111', '100', '111', '101', '111'], ['111', '001', '010', '010', '010'], ['111', '101', '111', '101', '111'],
  ['111', '101', '111', '001', '111'],
];
const TIMES = ['10001', '01010', '00100', '01010', '10001'];

/** Pixel mask (16×16, row-major, 1 = ink) of a number centered in a tile. */
export function numberMask(n: number): Uint8Array {
  const m = new Uint8Array(TILE_PX * TILE_PX);
  const s = String(n);
  const w = s.length * 4 - 1;
  const x0 = Math.floor((TILE_PX - w) / 2), y0 = Math.floor((TILE_PX - 5) / 2);
  for (let k = 0; k < s.length; k++) {
    const g = DIGITS[s.charCodeAt(k) - 48]!;
    for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) if (g[y]![x] === '1') m[(y0 + y) * TILE_PX + x0 + k * 4 + x] = 1;
  }
  return m;
}

type RGB = [number, number, number];
const hex = (h: number): RGB => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
function noise(x: number, y: number, s: number): number {
  let h = Math.imul(x * 73856093 ^ y * 19349663 ^ s * 83492791, 0x27d4eb2f);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

interface Look { base: RGB; dark: RGB; light: RGB; rim: RGB; ink: RGB; inkHi: RGB; seed: number }
const LOOKS: Record<'stone' | 'iron' | 'gold' | 'frame', Look> = {
  // Warm sandstone, engraved brown.
  stone: { base: hex(0xdcbb82), dark: hex(0xc9a466), light: hex(0xf0d8a8), rim: hex(0xa8834c), ink: hex(0x5e3f1e), inkHi: hex(0xf6e4bc), seed: 3 },
  // Polished metal with a blue rim.
  iron: { base: hex(0xcfd9e4), dark: hex(0xb4c2d2), light: hex(0xf2f7fc), rim: hex(0x5f7390), ink: hex(0x22324a), inkHi: hex(0xffffff), seed: 5 },
  // Gold with a highlight streak.
  gold: { base: hex(0xffd24a), dark: hex(0xf0b42e), light: hex(0xfff3a6), rim: hex(0xbe8416), ink: hex(0x6e3f06), inkHi: hex(0xfff6c8), seed: 7 },
  // The frame's grey stone, light engraved numbers.
  frame: { base: hex(0x8d8a86), dark: hex(0x76736f), light: hex(0xa8a5a0), rim: hex(0x5c5955), ink: hex(0xf3ead2), inkHi: hex(0x3c3a37), seed: 11 },
};

/** The crack across a cracked block: a zigzag of pixels from the top edge down. */
export function crackMask(): Uint8Array {
  const m = new Uint8Array(TILE_PX * TILE_PX);
  let x = 4;
  for (let y = 1; y < 15; y++) {
    m[y * TILE_PX + x] = 1;
    if (y % 3 === 0) { x += y % 6 === 0 ? -2 : 3; m[y * TILE_PX + x] = 1; }
    if (y === 8) for (let k = 1; k <= 3; k++) m[(y + k) * TILE_PX + Math.min(14, x + k + 1)] = 1; // a branch
  }
  return m;
}
const CRACK = crackMask();

function paintBlock(px: (x: number, y: number, c: RGB) => void, look: Look, ink: Uint8Array | null, opts: { bevel: boolean; streak?: boolean }): void {
  for (let y = 0; y < TILE_PX; y++) for (let x = 0; x < TILE_PX; x++) {
    const n = noise(x, y, look.seed);
    let c: RGB = n < 0.3 ? look.dark : n > 0.9 ? look.light : look.base;
    if (opts.streak && (x + y === 6 || x + y === 7 || x + y === 18)) c = look.light;
    if (opts.bevel) {
      if (x === 0 || y === 15 || x === 15 || y === 0) c = look.rim;
      else if (x === 1 || y === 1) c = look.light;
      else if (x === 14 || y === 14) c = look.dark;
    }
    px(x, y, c);
  }
  if (!ink) return;
  for (let y = 0; y < TILE_PX; y++) for (let x = 0; x < TILE_PX; x++) {
    if (!ink[y * TILE_PX + x]) continue;
    px(x, y, look.ink);
    // Engraving: a lit lip under and right of each stroke.
    if (y + 1 < 15 && x + 1 < 15 && !ink[(y + 1) * TILE_PX + x + 1]) px(x + 1, y + 1, look.inkHi);
  }
}

/** RGBA pixels of the whole frame atlas (row 0 = the top of the image). Pure. */
export function frameAtlasPixels(): { width: number; height: number; data: Uint8Array } {
  const width = ATLAS_COLS * TILE_PX, height = ATLAS_ROWS * TILE_PX;
  const data = new Uint8Array(width * height * 4);
  const tile = (t: number, paint: (px: (x: number, y: number, c: RGB) => void) => void, dim = 1) => {
    const ox = (t % ATLAS_COLS) * TILE_PX, oy = Math.floor(t / ATLAS_COLS) * TILE_PX;
    paint((x, y, c) => {
      const o = ((oy + y) * width + ox + x) * 4;
      data[o] = Math.round(c[0] * dim); data[o + 1] = Math.round(c[1] * dim); data[o + 2] = Math.round(c[2] * dim); data[o + 3] = 255;
    });
  };
  tile(TILE.border, (px) => paintBlock(px, LOOKS.frame, null, { bevel: false }));
  const socket = (px: (x: number, y: number, c: RGB) => void, shard: boolean) => {
    for (let y = 0; y < TILE_PX; y++) for (let x = 0; x < TILE_PX; x++) {
      const edge = x === 0 || y === 0 || x === 15 || y === 15;
      const n = noise(x, y, 13);
      px(x, y, edge ? hex(0x4a4650) : n < 0.25 ? hex(0x221e28) : hex(0x2b2732));
    }
    if (!shard) return;
    // A crack of light and two shards (seen, not learned yet).
    for (let k = 0; k < 9; k++) px(4 + k, 11 - Math.round(k * 0.7) + (k % 2), hex(0xfff0a0));
    px(6, 5, hex(0xffe27a)); px(7, 5, hex(0xfff6c8)); px(7, 6, hex(0xffe27a));
    px(11, 12, hex(0xffe27a)); px(12, 12, hex(0xfff6c8));
  };
  tile(TILE.socket, (px) => socket(px, false));
  tile(TILE.shard, (px) => socket(px, true));
  const times = new Uint8Array(TILE_PX * TILE_PX);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) if (TIMES[y]![x] === '1') times[(5 + y) * TILE_PX + 5 + x] = 1;
  tile(TILE.corner, (px) => paintBlock(px, LOOKS.frame, times, { bevel: true }));
  tile(TILE.crown, (px) => paintBlock(px, LOOKS.gold, null, { bevel: true, streak: true }));
  for (let n = 1; n <= 10; n++) tile(TILE.header + n - 1, (px) => paintBlock(px, LOOKS.frame, numberMask(n), { bevel: true }));
  const looks = [LOOKS.stone, LOOKS.iron, LOOKS.gold];
  for (let tier = 2; tier <= 4; tier++) for (const cracked of [false, true]) for (let r = 1; r <= 10; r++) for (let c = 1; c <= 10; c++) {
    const look = looks[tier - 2]!;
    tile(cellTile(r, c, tier as TableTier, cracked), (px) => {
      paintBlock(px, look, numberMask(r * c), { bevel: true, streak: tier === 4 });
      if (cracked) for (let i = 0; i < CRACK.length; i++) if (CRACK[i]) px(i % TILE_PX, Math.floor(i / TILE_PX), hex(0x1c120a));
    }, cracked ? 0.74 : 1);
  }
  return { width, height, data };
}

// ───────────── changes: twin flights and row slides ─────────────

export interface TableChanges {
  /** Cells that reached stone (tier ≥ 2) and land in place now (r ≤ c: the first of a twin pair). */
  landed: { r: number; c: number }[];
  /** Twins flying across the diagonal a beat later: from the landed cell to its mirror. */
  flights: { from: { r: number; c: number }; to: { r: number; c: number } }[];
  /** Rows newly crafted (they slide into the frame). */
  rows: number[];
  /** Cells whose crack sealed (a "ting" sparkle). */
  repaired: { r: number; c: number }[];
}

/**
 * What changed between two views. The first view (prev = null) animates nothing: the frame
 * appears as it is (the welcome-back fly-in lives on the table screen).
 * Mirror twins: 3×7 and 7×3 are one fact. When the pair reaches stone, the upper cell
 * (r < c) lands and its twin (c, r) flies across the diagonal to its own cell.
 */
export function tableChanges(prev: TableMonumentView | null, next: TableMonumentView): TableChanges {
  const out: TableChanges = { landed: [], flights: [], rows: [], repaired: [] };
  if (!prev) return out;
  const a = cellMap(prev), b = cellMap(next);
  const lit = (m: Map<number, Cell>, r: number, c: number) => (m.get(r * 16 + c)?.tier ?? 0) >= 2;
  for (let r = 1; r <= 10; r++) for (let c = r; c <= 10; c++) {
    const nowLit = lit(b, r, c), wasLit = lit(a, r, c);
    if (nowLit && !wasLit) {
      out.landed.push({ r, c });
      if (c !== r && r !== 1 && lit(b, c, r) && !lit(a, c, r)) out.flights.push({ from: { r, c }, to: { r: c, c: r } });
    } else if (r !== c && lit(b, c, r) && !lit(a, c, r)) {
      out.landed.push({ r: c, c: r }); // the mirror lit alone (never happens with real facts)
    }
  }
  for (const [k, cell] of b) {
    const was = a.get(k);
    if (was?.cracked && !cell.cracked && cell.tier >= 2) out.repaired.push({ r: cell.r, c: cell.c });
  }
  const before = new Set(prev.rowsCrafted);
  out.rows = next.rowsCrafted.filter((r) => !before.has(r)).sort((x, y) => x - y);
  return out;
}

// ───────────── site ─────────────

export interface SiteGrid {
  sx: number; sy: number; sz: number;
  get(x: number, y: number, z: number): number;
  topY(x: number, z: number): number;
}

export interface Site {
  /** Center of the base in world space (x, z) and the ground height the structure stands on. */
  x: number; z: number; y: number;
  /** Facing: local +z points to (sin yaw, cos yaw). */
  yaw: number;
  /** How far the lowest ground under it lies below y (the plinth reaches down to it). */
  drop: number;
}

export interface SiteSpec {
  /** Width across (local x) and depth (local z) of the base, height above the ground. */
  width: number; depth: number; height: number;
  /** Where to look first, and how far to search. */
  near: { x: number; z: number }; radius: number;
  yaw: number;
  /** Other facings to try, in order, when no spot fits at `yaw` (radians). */
  yaws?: number[];
  /** Columns that must stay clear (the spawn, the avatar). */
  avoid: { x: number; z: number; r: number }[];
  /** Max ground step under the base (blocks). */
  maxStep?: number;
}

/** Columns (x, z) whose cell square overlaps a rotated base rectangle centered at (cx, cz) (separating axes). */
export function footprint(cx: number, cz: number, yaw: number, width: number, depth: number): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const ac = Math.abs(c), as = Math.abs(s);
  const eps = 0.1;
  const cellOnLocal = 0.5 * (ac + as);
  const rectOnX = (width / 2) * ac + (depth / 2) * as, rectOnZ = (width / 2) * as + (depth / 2) * ac;
  const ext = Math.ceil(Math.hypot(width, depth) / 2) + 1;
  for (let x = Math.floor(cx) - ext; x <= Math.floor(cx) + ext; x++) for (let z = Math.floor(cz) - ext; z <= Math.floor(cz) + ext; z++) {
    const dx = x + 0.5 - cx, dz = z + 0.5 - cz;
    // Local axes of the rectangle: +x is (cos, -sin), +z is (sin, cos) (three.js rotation.y).
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) > width / 2 + cellOnLocal - eps || Math.abs(lz) > depth / 2 + cellOnLocal - eps) continue;
    if (Math.abs(dx) > 0.5 + rectOnX - eps || Math.abs(dz) > 0.5 + rectOnZ - eps) continue;
    out.push({ x, z });
  }
  return out;
}

/**
 * The nearest good spot to `near` for a structure: every column under it has ground at
 * most `maxStep` apart, nothing above the ground up to its height, and it keeps clear of
 * the avoid circles. Searched in rings of growing distance (deterministic). Null if none.
 */
export function pickSite(g: SiteGrid, spec: SiteSpec): Site | null {
  const maxStep = spec.maxStep ?? 1;
  const cands: { x: number; z: number; d: number }[] = [];
  const R = Math.ceil(spec.radius);
  for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) {
    const d = Math.hypot(dx, dz);
    if (d <= spec.radius) cands.push({ x: spec.near.x + dx, z: spec.near.z + dz, d });
  }
  cands.sort((a, b) => a.d - b.d || a.x - b.x || a.z - b.z);
  for (const yaw of [spec.yaw, ...(spec.yaws ?? [])]) for (const c of cands) {
    const cols = footprint(c.x, c.z, yaw, spec.width, spec.depth);
    let lo = Infinity, hi = -Infinity, ok = true;
    for (const p of cols) {
      if (p.x < 0 || p.z < 0 || p.x >= g.sx || p.z >= g.sz) { ok = false; break; }
      if (spec.avoid.some((a) => Math.hypot(p.x + 0.5 - a.x, p.z + 0.5 - a.z) < a.r)) { ok = false; break; }
      const t = g.topY(p.x, p.z);
      if (t < 0) { ok = false; break; }
      lo = Math.min(lo, t); hi = Math.max(hi, t);
    }
    if (!ok || hi - lo > maxStep) continue;
    // Clear above the highest ground (decorations, crates, the crane).
    const top = Math.min(g.sy, hi + 1 + Math.ceil(spec.height));
    for (const p of cols) {
      for (let y = g.topY(p.x, p.z) + 1; y < top && ok; y++) if (g.get(p.x, y, p.z) !== 0) ok = false;
      if (!ok) break;
    }
    if (!ok) continue;
    return { x: c.x, z: c.z, y: hi + 1, yaw, drop: hi - lo };
  }
  return null;
}

/** The default camera's yaw: the frame faces it when it can. */
export const FRAME_YAW = Math.PI / 4;

/**
 * The frame's spot: behind the spawn as the default camera sees it (the quarry's gate),
 * facing the camera, or turned up to 45° either way when the crane or crates are in the
 * way. Falls back to anywhere on the island (still clear of the avatar).
 */
export function pickFrameSite(g: SiteGrid, center: { x: number; z: number }, avatar: { x: number; z: number }): Site | null {
  const base = { width: FRAME_W + 0.5, depth: FRAME_D + 0.25, height: FRAME_H + CROWN_H, yaw: FRAME_YAW, maxStep: 2 };
  const turns = [-0.4, 0.4, -0.8, 0.8].map((d) => FRAME_YAW + d);
  const me = { x: avatar.x + 0.5, z: avatar.z + 0.5, r: 2 };
  return pickSite(g, {
    ...base, yaws: turns, radius: 5, near: { x: Math.round(center.x - 3), z: Math.round(center.z - 3) },
    avoid: [{ x: center.x + 0.5, z: center.z + 0.5, r: 3.2 }, me],
  }) ?? pickSite(g, { ...base, yaws: [...turns, 0, Math.PI / 2], radius: 14, near: { x: Math.round(center.x), z: Math.round(center.z) }, avoid: [{ x: center.x + 0.5, z: center.z + 0.5, r: 2 }, me] });
}

/** Ray vs. an oriented box (site space: centered on x/z, from the ground up). Returns t or null. */
export function rayHitBox(site: Site, w: number, h: number, d: number, o: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }): number | null {
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
  // World → local: inverse rotation about y.
  const ox = o.x - site.x, oz = o.z - site.z, oy = o.y - site.y;
  const lox = ox * c - oz * s, loz = ox * s + oz * c;
  const ldx = dir.x * c - dir.z * s, ldz = dir.x * s + dir.z * c;
  let t0 = -Infinity, t1 = Infinity;
  const slab = (p: number, v: number, lo: number, hi: number): boolean => {
    if (Math.abs(v) < 1e-9) return p >= lo && p <= hi;
    let a = (lo - p) / v, b = (hi - p) / v;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    return t0 <= t1;
  };
  if (!slab(lox, ldx, -w / 2, w / 2) || !slab(oy, dir.y, 0, h) || !slab(loz, ldz, -d / 2, d / 2)) return null;
  if (t1 < 0) return null;
  return Math.max(0, t0);
}

// ───────────── WebGL edge ─────────────

/** Frame-space quads of a box (6 faces, 4 vertices each). */
const FACES: { n: [number, number, number]; v: [number, number, number][] }[] = [
  { n: [0, 0, 1], v: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { n: [0, 0, -1], v: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
  { n: [1, 0, 0], v: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
  { n: [-1, 0, 0], v: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
  { n: [0, 1, 0], v: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
  { n: [0, -1, 0], v: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] },
];

interface BoxSpec { x: number; y: number; z: number; w: number; h: number; d: number; tile: number; shade: number }

/** Merged box geometry; the front and back faces show the whole tile, the sides a strip of it. */
export function boxesGeometry(boxes: readonly BoxSpec[]): THREE.BufferGeometry {
  const n = boxes.length * 24;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
  const idx = new Uint32Array(boxes.length * 36);
  let v = 0, i = 0;
  const tw = 1 / ATLAS_COLS, th = 1 / ATLAS_ROWS, e = 0.0015;
  for (const b of boxes) {
    const tc = b.tile % ATLAS_COLS, tr = Math.floor(b.tile / ATLAS_COLS);
    // DataTexture rows run bottom-up: tile row tr spans v from 1 - (tr + 1) * th to 1 - tr * th (data is written top-down, flipped on upload).
    const u0 = tc * tw + e, u1 = (tc + 1) * tw - e, v0 = 1 - (tr + 1) * th + e, v1 = 1 - tr * th - e;
    for (const f of FACES) {
      const side = f.n[2] === 0;
      for (let k = 0; k < 4; k++) {
        const [a, bb, c] = f.v[k]!;
        pos[v * 3] = b.x + (a * b.w) / 2; pos[v * 3 + 1] = b.y + (bb * b.h) / 2; pos[v * 3 + 2] = b.z + (c * b.d) / 2;
        nor[v * 3] = f.n[0]; nor[v * 3 + 1] = f.n[1]; nor[v * 3 + 2] = f.n[2];
        const uk = k === 1 || k === 2 ? 1 : 0, vk = k >= 2 ? 1 : 0;
        // Sides sample a thin strip near the tile's edge (its rim color), not the squashed number.
        const su = side ? (uk ? 0.12 : 0) : uk, sv = vk;
        uv[v * 2] = u0 + (u1 - u0) * su; uv[v * 2 + 1] = v0 + (v1 - v0) * sv;
        const s = b.shade * (f.n[1] < 0 ? 0.6 : side ? 0.85 : 1);
        col[v * 3] = s; col[v * 3 + 1] = s; col[v * 3 + 2] = s;
        v++;
      }
      const base = v - 4;
      idx[i++] = base; idx[i++] = base + 1; idx[i++] = base + 2; idx[i++] = base; idx[i++] = base + 2; idx[i++] = base + 3;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

/** The slab of a piece (frame space). */
function pieceBox(p: FramePiece): BoxSpec {
  return { x: p.x, y: p.y, z: -p.inset, w: CELL * 0.98, h: CELL * 0.98, d: DEPTH, tile: p.tile, shade: p.shade };
}

/** The stone around the cells: posts, top beam, plinth, and the crown when earned. */
export function frameStructure(crown: boolean, drop = 0): BoxSpec[] {
  const W = FRAME_N * CELL, top = PLINTH + W;
  // The plinth reaches down to the lowest ground under the frame (it hides a crate or a ledge).
  const ph = PLINTH + drop;
  const out: BoxSpec[] = [
    { x: 0, y: PLINTH - ph / 2, z: 0, w: FRAME_W + 0.5, h: ph, d: FRAME_D + 0.25, tile: TILE.border, shade: 0.95 },
    { x: -(W + BORDER) / 2, y: PLINTH + W / 2, z: 0, w: BORDER, h: W, d: FRAME_D, tile: TILE.border, shade: 1 },
    { x: (W + BORDER) / 2, y: PLINTH + W / 2, z: 0, w: BORDER, h: W, d: FRAME_D, tile: TILE.border, shade: 1 },
    { x: 0, y: top + BORDER / 2, z: 0, w: FRAME_W, h: BORDER, d: FRAME_D, tile: TILE.border, shade: 1 },
    // The back plate behind the sockets (so the frame never shows the sky through an empty cell).
    { x: 0, y: PLINTH + W / 2, z: -DEPTH / 2 - INSET.socket - 0.04, w: W, h: W, d: 0.08, tile: TILE.socket, shade: 0.55 },
  ];
  if (crown) {
    const y = top + BORDER + CROWN_H / 2;
    for (let k = 0; k < 7; k++) {
      const x = (k - 3) * (FRAME_W / 7);
      const tall = k === 3 ? 1.6 : k % 2 === 0 ? 1 : 0.6;
      out.push({ x, y: top + BORDER + (CROWN_H * tall) / 2, z: 0, w: 0.36, h: CROWN_H * tall, d: 0.36, tile: TILE.crown, shade: 1.05 });
    }
    void y;
  }
  return out;
}

interface Anim {
  mesh: THREE.Mesh;
  t: number; dur: number; delay: number;
  kind: 'flight' | 'slide';
  /** Frame-space start and end of the moving piece(s). */
  from: THREE.Vector3; to: THREE.Vector3;
  hidden: number[];
  started: boolean;
  onLand: (() => void) | null;
}

/** Hooks the view gives the frame (particles, the light at night). */
export interface FrameEnv {
  spark(x: number, y: number, z: number, color: number): void;
  burst(x: number, y: number, z: number, colors: number[]): void;
}

const GOLD_COLORS = [0xffd24a, 0xfff3a6, 0xf0b42e];
const STONE_COLORS = [0xdcbb82, 0xc9a466, 0xf0d8a8];
const MAX_FLIGHTS = 6;
const BEAM_H = 48;

/** Small radial glow (RGBA) for the ground halo of the wall at night. */
function haloPixels(n: number): Uint8Array {
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2);
    const a = Math.max(0, 1 - r);
    const o = (y * n + x) * 4;
    d[o] = 255; d[o + 1] = 226; d[o + 2] = 150; d[o + 3] = Math.round(a * a * 255) & ~15;
  }
  return d;
}

/**
 * The frame on the island. `set(view)` rebuilds the merged geometry (and starts the twin
 * flights and row slides); `update` animates; nothing allocates per frame.
 */
export class TableFrame {
  readonly group = new THREE.Group();
  private texture: THREE.DataTexture;
  private mats: Record<Glow, THREE.MeshLambertMaterial>;
  private meshes: Record<Glow, THREE.Mesh>;
  private structure: THREE.Mesh;
  private beam: THREE.Mesh;
  private beamCore: THREE.Mesh;
  private halo: THREE.Mesh;
  private haloTex: THREE.DataTexture;
  private view: TableMonumentView | null = null;
  private shown: TableMonumentView | null = null;
  private anims: Anim[] = [];
  private hidden = new Set<number>();
  private dirty = false;
  private crown = false;
  private sparkT = 0;
  site: Site | null = null;
  private v = new THREE.Vector3();

  constructor(private env: FrameEnv) {
    const px = frameAtlasPixels();
    // Upload with the top row first: flip the rows into GL order (row 0 = bottom).
    const flipped = new Uint8Array(px.data.length);
    const row = px.width * 4;
    for (let y = 0; y < px.height; y++) flipped.set(px.data.subarray(y * row, (y + 1) * row), (px.height - 1 - y) * row);
    this.texture = new THREE.DataTexture(flipped, px.width, px.height, THREE.RGBAFormat);
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.needsUpdate = true;
    const mat = () => new THREE.MeshLambertMaterial({ map: this.texture, vertexColors: true, emissive: 0xffffff, emissiveMap: this.texture, emissiveIntensity: 0 });
    this.mats = { none: mat(), iron: mat(), gold: mat() };
    this.meshes = {
      none: new THREE.Mesh(new THREE.BufferGeometry(), this.mats.none),
      iron: new THREE.Mesh(new THREE.BufferGeometry(), this.mats.iron),
      gold: new THREE.Mesh(new THREE.BufferGeometry(), this.mats.gold),
    };
    this.structure = new THREE.Mesh(new THREE.BufferGeometry(), this.mats.none);
    for (const m of [...Object.values(this.meshes), this.structure]) { m.castShadow = true; m.receiveShadow = true; this.group.add(m); }
    const beamMat = (opacity: number, color: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.beam = new THREE.Mesh(new THREE.BoxGeometry(1.1, BEAM_H, 1.1), beamMat(0.28, 0xffe9a0));
    this.beamCore = new THREE.Mesh(new THREE.BoxGeometry(0.45, BEAM_H, 0.45), beamMat(0.6, 0xfffbe0));
    for (const b of [this.beam, this.beamCore]) { b.position.y = FRAME_H + CROWN_H + BEAM_H / 2; b.visible = false; b.renderOrder = 2; this.group.add(b); }
    this.haloTex = new THREE.DataTexture(haloPixels(32), 32, 32, THREE.RGBAFormat);
    this.haloTex.magFilter = THREE.NearestFilter; this.haloTex.minFilter = THREE.NearestFilter; this.haloTex.needsUpdate = true;
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshBasicMaterial({
      map: this.haloTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.position.y = 0.06;
    this.halo.visible = false;
    this.group.add(this.halo);
    this.group.visible = false;
  }

  /** Place on the island (null hides). */
  place(site: Site | null): void {
    this.site = site;
    if (site) { this.group.position.set(site.x, site.y, site.z); this.group.rotation.y = site.yaw; }
    this.group.visible = !!site && !!this.view;
    this.dirty = true;
    this.rebuild();
  }

  current(): TableMonumentView | null { return this.view; }

  set(view: TableMonumentView | null): void {
    const prev = this.view;
    this.view = view;
    this.group.visible = !!view && !!this.site;
    if (!view) { this.clearAnims(); this.shown = null; return; }
    const ch = this.site && this.group.visible ? tableChanges(prev, view) : null;
    this.crown = hasCrown(view);
    if (ch) this.startAnims(ch);
    this.shown = view;
    this.dirty = true;
    this.rebuild();
    const beam = view.gold;
    this.beam.visible = beam; this.beamCore.visible = beam;
    this.halo.visible = view.complete;
    if (ch) for (const r of ch.repaired) {
      const p = cellCenter(r.c, r.r);
      this.worldOf(p.x, p.y, 0.3);
      for (let k = 0; k < 4; k++) this.env.spark(this.v.x, this.v.y, this.v.z, 0xffffff);
    }
  }

  private clearAnims(): void {
    for (const a of this.anims) { this.group.remove(a.mesh); a.mesh.geometry.dispose(); }
    this.anims = [];
    this.hidden.clear();
  }

  private startAnims(ch: TableChanges): void {
    const view = this.view!;
    const cells = cellMap(view);
    const piece = (r: number, c: number): FramePiece => framePieces({ ...view, cells: [cells.get(r * 16 + c) ?? { r, c, tier: 0, cracked: false }] })
      .find((p) => p.r === r && p.c === c)!;
    let delay = 0;
    // Landing cells pop, then their twins fly across the diagonal a beat later.
    for (const f of ch.flights.slice(0, MAX_FLIGHTS)) {
      const to = cellCenter(f.to.c, f.to.r), from = cellCenter(f.from.c, f.from.r);
      const p = piece(f.to.r, f.to.c);
      const g = boxesGeometry([{ ...pieceBox(p), x: 0, y: 0, z: 0 }]);
      const mesh = new THREE.Mesh(g, this.mats[p.glow]);
      mesh.visible = false;
      this.group.add(mesh);
      const k = f.to.r * 16 + f.to.c;
      this.hidden.add(k);
      const a: Anim = {
        mesh, t: 0, dur: 0.7, delay: delay + 0.35, kind: 'flight', started: false,
        from: new THREE.Vector3(from.x, from.y, 0.3), to: new THREE.Vector3(to.x, to.y, -p.inset), hidden: [k],
        onLand: () => { this.worldOf(to.x, to.y, 0.3); this.env.burst(this.v.x - 0.5, this.v.y - 0.5, this.v.z - 0.5, p.glow === 'gold' ? GOLD_COLORS : STONE_COLORS); },
      };
      this.anims.push(a);
      delay += 0.25;
    }
    for (const l of ch.landed.slice(0, MAX_FLIGHTS * 2)) {
      const c = cellCenter(l.c, l.r);
      this.worldOf(c.x, c.y, 0.3);
      for (let k = 0; k < 3; k++) this.env.spark(this.v.x, this.v.y, this.v.z, 0xfff0a0);
    }
    // A crafted row slides into the frame from the front.
    for (const r of ch.rows) {
      const ps = framePieces(view).filter((p) => p.r === r);
      if (!ps.length) continue;
      const y = ps[0]!.y;
      const g = boxesGeometry(ps.map((p) => ({ ...pieceBox(p), y: 0 })));
      const mesh = new THREE.Mesh(g, this.mats.none);
      mesh.visible = false;
      this.group.add(mesh);
      const keys = ps.map((p) => p.r * 16 + p.c);
      for (const k of keys) this.hidden.add(k);
      this.anims.push({
        mesh, t: 0, dur: 0.6, delay, kind: 'slide', started: false,
        from: new THREE.Vector3(0, y, 1.6), to: new THREE.Vector3(0, y, 0), hidden: keys,
        onLand: () => {
          for (let k = -4; k <= 4; k += 2) { this.worldOf(k * CELL, y, 0.4); this.env.burst(this.v.x - 0.5, this.v.y - 0.5, this.v.z - 0.5, [0xb8b0a0, 0xd8d0c0]); }
        },
      });
      delay += 0.4;
    }
  }

  /** Frame-space point → world (into this.v). */
  private worldOf(x: number, y: number, z: number): void {
    this.v.set(x, y, z);
    this.group.updateMatrixWorld();
    this.v.applyMatrix4(this.group.matrixWorld);
  }

  private rebuild(): void {
    if (!this.dirty || !this.shown) return;
    this.dirty = false;
    const ps = framePieces(this.shown, this.hidden);
    for (const glow of ['none', 'iron', 'gold'] as Glow[]) {
      const m = this.meshes[glow];
      m.geometry.dispose();
      m.geometry = boxesGeometry(ps.filter((p) => p.glow === glow).map(pieceBox));
    }
    this.structure.geometry.dispose();
    this.structure.geometry = boxesGeometry(frameStructure(this.crown, this.site?.drop ?? 0));
  }

  /** Per frame: flights, slides, glow and shimmer, the beam. No allocation. */
  update(dt: number, time: number, nightT: number): void {
    if (!this.group.visible || !this.view) return;
    for (let i = 0; i < this.anims.length; i++) {
      const a = this.anims[i]!;
      if (a.delay > 0) { a.delay -= dt; continue; }
      a.mesh.visible = true;
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      a.mesh.position.lerpVectors(a.from, a.to, e);
      if (a.kind === 'flight') {
        a.mesh.position.z += Math.sin(k * Math.PI) * 1.4; // an arc out of the frame and back
        a.mesh.rotation.y = k * Math.PI * 2;
      }
      if (k >= 1) {
        a.onLand?.();
        this.group.remove(a.mesh);
        a.mesh.geometry.dispose();
        for (const h of a.hidden) this.hidden.delete(h);
        this.anims.splice(i, 1); i--;
        this.dirty = true;
      }
    }
    this.rebuild();
    const v = this.view;
    const wall = v.complete ? nightT : 0;
    this.mats.none.emissiveIntensity = wall * 0.5;
    this.mats.iron.emissiveIntensity = 0.1 + nightT * 0.3 + wall * 0.2;
    this.mats.gold.emissiveIntensity = 0.22 + Math.sin(time * 2.2) * 0.1 + nightT * 0.45;
    if (this.halo.visible) (this.halo.material as THREE.MeshBasicMaterial).opacity = wall * 0.55;
    if (v.gold) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 1.6);
      (this.beam.material as THREE.MeshBasicMaterial).opacity = 0.18 + pulse * 0.14 + nightT * 0.15;
      (this.beamCore.material as THREE.MeshBasicMaterial).opacity = 0.45 + pulse * 0.2;
      this.sparkT -= dt;
      if (this.sparkT <= 0) {
        this.sparkT = 0.25;
        this.worldOf(0, FRAME_H + CROWN_H + 0.4, 0);
        this.env.spark(this.v.x, this.v.y, this.v.z, 0xfff3a6);
      }
    }
  }

  /** Ray hit (world space) against the frame's box, or null. */
  hit(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }): number | null {
    if (!this.group.visible || !this.site) return null;
    const st = this.site;
    return rayHitBox({ ...st, y: st.y - st.drop }, FRAME_W + 0.5, st.drop + FRAME_H + (this.crown ? CROWN_H : 0), FRAME_D + 0.25, o, d);
  }

  /** Columns under the frame (walls for walking and ore spots). */
  columns(): { x: number; z: number }[] {
    if (!this.site || !this.view) return [];
    return footprint(this.site.x, this.site.z, this.site.yaw, FRAME_W + 0.5, FRAME_D + 0.25);
  }

  /** Where to stand to use the frame: two blocks in front of it. */
  standCell(): { x: number; z: number } | null {
    if (!this.site) return null;
    return { x: Math.floor(this.site.x + Math.sin(this.site.yaw) * 2.2), z: Math.floor(this.site.z + Math.cos(this.site.yaw) * 2.2) };
  }

  /** Test/debug: live animations. */
  animating(): number { return this.anims.length; }

  dispose(): void {
    this.clearAnims();
    for (const m of [...Object.values(this.meshes), this.structure, this.beam, this.beamCore, this.halo]) m.geometry.dispose();
    for (const m of Object.values(this.mats)) m.dispose();
    for (const b of [this.beam, this.beamCore, this.halo]) (b.material as THREE.Material).dispose();
    this.texture.dispose();
    this.haloTex.dispose();
  }
}
