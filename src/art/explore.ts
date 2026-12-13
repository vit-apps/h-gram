/**
 * Art for the tap-and-walk world: sparkle sprite, reach circle and the
 * mini-block "drops" lying on the island. Pure patterns, no DOM; the world
 * turns them into textures. Ore glow masks live next to the ore blocks
 * (`ORE_GLOW`, `ORE_TINT` in blocks.ts) and are re-exported from the index.
 */
import type { BlockId, InventoryId } from '../core/types';
import type { BlockArt, Pattern } from './types';
import { BLOCK_ART } from './blocks';
import { itemRaster } from './icons';
import { Grid, mix, newRaster, patternToRaster, rasterToPattern, shade, type Raster } from './kit';

// ───────────── sparkle ─────────────

function frame(rows: string[]): Pattern {
  return { palette: { w: '#ffffff', h: '#dfe8f5' }, rows };
}

/**
 * 4-point sparkle in three growing frames (3, 5, 7 px). White and pale blue-grey,
 * so the world can tint it per ore with a material colour (see ORE_TINT).
 */
export const SPARKLE_FRAMES: Pattern[] = [
  frame(['.w.', 'www', '.w.']),
  frame(['..h..', '..w..', 'hwwwh', '..w..', '..h..']),
  frame(['...h...', '...w...', '..hwh..', 'hwwwwwh', '..hwh..', '...w...', '...h...']),
];

// ───────────── reach circle ─────────────

/** Suggested material opacity for the reach ring: visible on grass, sand and snow, never loud. */
export const REACH_RING_OPACITY = 0.45;

const RING_SIZE = 64;
const RING_RADIUS = 28;
const RING_DASHES = 18;
/** Share of each dash period that is drawn (the rest is gap). */
const RING_DUTY = 0.62;

let ringCache: Pattern | undefined;

/**
 * Soft dashed ring, 64×64 (draw it on a flat quad under the avatar). A light
 * 2px dash with a dark 1px rim on both sides: the light shows on grass and
 * at night, the rim on snow and sand. Centre is empty.
 */
export function reachRingPattern(): Pattern {
  if (ringCache) return ringCache;
  const g = new Grid(RING_SIZE, RING_SIZE);
  const c = (RING_SIZE - 1) / 2;
  for (let y = 0; y < RING_SIZE; y++) {
    for (let x = 0; x < RING_SIZE; x++) {
      const dx = x - c;
      const dy = y - c;
      const d = Math.hypot(dx, dy);
      const off = Math.abs(d - RING_RADIUS);
      if (off >= 2.3) continue;
      const a = (Math.atan2(dy, dx) + Math.PI * 2) % (Math.PI * 2);
      if (((a / (Math.PI * 2)) * RING_DASHES) % 1 > RING_DUTY) continue;
      g.px(x, y, off < 1.3 ? 'w' : 'k');
    }
  }
  ringCache = g.pattern({ w: '#fffbe8', k: '#3a2c1c' });
  return ringCache;
}

// ───────────── drops ─────────────

/**
 * Suggested cube scale for a ground drop (the 3D world used 0.3, which is a grey speck on a 360x640 phone).
 * 0.5 is about 1.7x: clearly a thing you pick up, still smaller than a placed block.
 */
export const DROP_SCALE = 0.5;

let haloCache: Pattern | undefined;

/**
 * Soft glow under/around a drop, 32x32, drawn on a flat quad with additive blending and a gentle pulse.
 * Three crisp warm rings (core, mid, rim) fading outward, so it reads as "pick me up" on grass, sand and
 * at night. Symmetric, empty corners. Colours are light so additive blending adds light, never a dark disc.
 */
export function dropHaloPattern(): Pattern {
  if (haloCache) return haloCache;
  const N = 32;
  const g = new Grid(N, N);
  const c = (N - 1) / 2;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const d = Math.hypot(x - c, y - c);
      if (d < 7) g.px(x, y, 'a');
      else if (d < 11) g.px(x, y, 'b');
      else if (d < 14.5) g.px(x, y, 'c');
      else if (d < 15.8) g.px(x, y, 'd');
    }
  }
  haloCache = g.pattern({ a: '#fff3c4', b: '#ffe28a', c: '#c9a13c', d: '#7a5e1c' });
  return haloCache;
}

/** Rim colour of every drop face: a warm light edge that makes the tiny cube pop against the ground. */
export const DROP_OUTLINE = '#fff3c4';

const dropCache = new Map<string, BlockArt>();

function brighten(p: Pattern, backing?: string): Pattern {
  const r = patternToRaster(p);
  const filled = r.px.filter(Boolean);
  const back =
    backing ??
    (filled.length ? filled.reduce((a, b) => mix(a, b, 1 / 2)) : '#8a7a66');
  const out = newRaster(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const edge = x === 0 || y === 0 || x === 15 || y === 15;
      const c = r.px[y * 16 + x] || shade(mix(back, '#2a2118', 0.3), 1);
      out.px[y * 16 + x] = edge ? DROP_OUTLINE : shade(c, 1.15);
    }
  }
  return rasterToPattern(out);
}

function dominant(r: Raster): string {
  const count = new Map<string, number>();
  for (const c of r.px) if (c) count.set(c, (count.get(c) ?? 0) + 1);
  let best = '#8a7a66';
  let n = 0;
  for (const [c, k] of count) if (k > n) (best = c), (n = k);
  return best;
}

/**
 * Textures for the mini-cube lying on the ground for an item. Blocks reuse their
 * block textures, 15% brighter with a light rim; no transparency, so glass and
 * flowers stay visible. Materials (coal, iron, ...) show their sprite on a
 * tile in the item's own colour.
 */
export function dropArt(id: InventoryId): BlockArt {
  let a = dropCache.get(id);
  if (a) return a;
  const block = (BLOCK_ART as Record<string, BlockArt | undefined>)[id as BlockId];
  if (block) {
    const side = brighten(block.side);
    a = { top: block.top === block.side ? side : brighten(block.top), side, bottom: block.bottom === block.side ? side : block.bottom === block.top ? brighten(block.top) : brighten(block.bottom) };
  } else {
    const item = itemRaster(id);
    const tile = item ? brighten(rasterToPattern(item), shade(dominant(item), 0.8)) : brighten({ palette: {}, rows: Array.from({ length: 16 }, () => '.'.repeat(16)) });
    a = { top: tile, side: tile, bottom: tile };
  }
  dropCache.set(id, a);
  return a;
}
