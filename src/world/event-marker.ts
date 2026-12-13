/**
 * Special-event marker on the island (a glowing chest). Pure, DOM-free:
 * cell placement, night hiding, relayout on block edits and an analytic hit box.
 * The view (view.ts) owns the mesh and the beacon particles.
 */
import type { BlockId } from '../core/types';
import { blockToByte } from './blocks-index';
import type { VoxelGrid } from './grid';

export type EventMarkerKind = 'map' | 'chest' | 'trader';

export interface MarkerCell { x: number; y: number; z: number }

export interface MarkerEnv {
  grid: VoxelGrid;
  /** Avatar column; the marker never lands on it or next to it. */
  avatar: { x: number; z: number };
  /** Other actors' feet positions (villager, boss) to keep clear of. */
  avoid?: readonly { x: number; z: number }[];
  /** Default camera yaw: prefer rim cells on the side the child sees. */
  frontYaw?: number;
  center?: { x: number; z: number };
}

/** Natural surface blocks the chest may sit on (not leaves, plants, user builds). */
const GROUND_IDS: readonly BlockId[] = ['grass', 'dirt', 'stone', 'sand', 'sandstone', 'snow', 'ice', 'lava-rock'];
const GROUND = new Set(GROUND_IDS.map(blockToByte));
/** Columns within this many cells of open air count as the edge. */
const EDGE = 2;
/** Clearance (cell-centre distance) from other actors. */
const AVOID_R = 1.5;
/** Half-angle of the preferred front arc. */
const FRONT_ARC = Math.PI / 3;

const KIND_SEED: Record<EventMarkerKind, number> = { map: 0x6d61, chest: 0x6368, trader: 0x7472 };

export function markerSeed(kind: EventMarkerKind): number { return KIND_SEED[kind]; }

function hash32(n: number): number {
  let h = (n | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function nearEdge(g: VoxelGrid, x: number, z: number): boolean {
  for (let dx = -EDGE; dx <= EDGE; dx++) for (let dz = -EDGE; dz <= EDGE; dz++) if (g.topY(x + dx, z + dz) < 0) return true;
  return false;
}

/**
 * Picks the chest cell: an empty cell on top of a natural ground column near the rim,
 * with one more empty cell above, away from the avatar and other actors.
 * Deterministic for (grid, options). Returns null when no cell qualifies.
 */
export function pickMarkerCell(g: VoxelGrid, o: Omit<MarkerEnv, 'grid'> & { seed: number }): MarkerCell | null {
  const all: MarkerCell[] = [];
  const front: MarkerCell[] = [];
  const ax = Math.floor(o.avatar.x), az = Math.floor(o.avatar.z);
  for (let z = 0; z < g.sz; z++) for (let x = 0; x < g.sx; x++) {
    const ty = g.topY(x, z);
    if (ty < 0 || ty + 2 >= g.sy) continue;
    if (!GROUND.has(g.get(x, ty, z))) continue;
    if (Math.max(Math.abs(x - ax), Math.abs(z - az)) <= 1) continue;
    if (o.avoid?.some((p) => Math.hypot(x + 0.5 - p.x, z + 0.5 - p.z) <= AVOID_R)) continue;
    if (!nearEdge(g, x, z)) continue;
    const c = { x, y: ty + 1, z };
    all.push(c);
    if (o.frontYaw !== undefined && o.center) {
      const ang = Math.atan2(x + 0.5 - o.center.x, z + 0.5 - o.center.z);
      const d = Math.abs(Math.atan2(Math.sin(ang - o.frontYaw), Math.cos(ang - o.frontYaw)));
      if (d <= FRONT_ARC) front.push(c);
    }
  }
  const pool = front.length ? front : all;
  if (!pool.length) return null;
  return pool[hash32(o.seed) % pool.length]!;
}

export interface MarkerDebug { kind: EventMarkerKind; x: number; y: number; z: number; visible: boolean }

/** Marker state: kind, placed cell, night hiding. */
export class EventMarker {
  private kind: EventMarkerKind | null = null;
  private at: MarkerCell | null = null;
  private night = false;

  setKind(kind: EventMarkerKind | null, env: MarkerEnv): void {
    if (kind === this.kind && (kind === null || this.at)) return;
    this.kind = kind;
    this.relayout(env);
  }

  current(): EventMarkerKind | null { return this.kind; }

  setNight(night: boolean): void { this.night = night; }

  /** Re-place from scratch (after load / biome expansion / actor changes). */
  relayout(env: MarkerEnv): void {
    this.at = this.kind ? pickMarkerCell(env.grid, { ...env, seed: markerSeed(this.kind) }) : null;
  }

  /** A block changed: move only if the chest's cell, headroom or ground was touched. */
  blockChanged(x: number, y: number, z: number, env: MarkerEnv): void {
    const c = this.at;
    if (!c || x !== c.x || z !== c.z || y < c.y - 1 || y > c.y + 1) return;
    this.relayout(env);
  }

  cell(): MarkerCell | null { return this.at; }

  visible(): boolean { return !!this.kind && !!this.at && !this.night; }

  debugInfo(): MarkerDebug | null {
    if (!this.kind || !this.at) return null;
    return { kind: this.kind, x: this.at.x, y: this.at.y, z: this.at.z, visible: this.visible() };
  }

  /**
   * Ray vs a finger-friendly box around the chest (slightly larger than the block).
   * Returns the entry distance along the ray (in direction units) or null.
   */
  hit(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): number | null {
    if (!this.visible()) return null;
    const c = this.at!;
    const lo = [c.x - 0.2, c.y, c.z - 0.2], hi = [c.x + 1.2, c.y + 1.4, c.z + 1.2];
    const o = [ox, oy, oz], d = [dx, dy, dz];
    let t0 = 0, t1 = Infinity;
    for (let i = 0; i < 3; i++) {
      const di = d[i]!, oi = o[i]!;
      if (Math.abs(di) < 1e-9) { if (oi < lo[i]! || oi > hi[i]!) return null; continue; }
      let a = (lo[i]! - oi) / di, b = (hi[i]! - oi) / di;
      if (a > b) { const s = a; a = b; b = s; }
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) return null;
    }
    return t0;
  }
}
