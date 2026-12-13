/**
 * Ore spots, child-facing name 'סלע נוצץ' (ADR-0043): real ore voxels on natural
 * surface cells that pulse and sparkle so the child walks to them.
 * oreCandidateCells is pure (unit-tested); OresView is the three.js edge.
 * The glow is an additive shell over the block (no extra lights).
 */
import * as THREE from 'three';
import type { BlockId } from '../core/types';
import { blockToByte } from './blocks-index';
import { reachableFeet, type PathGrid } from './path';
import { inReachCell, type Reach } from './reach';
import type { BlockAtlas } from './textures';
import { tileUV } from './textures';

export type OreBlock = 'coal-ore' | 'iron-ore' | 'gold-ore' | 'diamond-ore';
/** Shape of an ore spot (mirrors core OreSpot). */
export interface OreLike { id: number; block: OreBlock; x: number; y: number; z: number; day: string }

export const MAX_ORES = 3;
const NATURAL: readonly BlockId[] = ['grass', 'dirt', 'stone', 'sand', 'snow', 'lava-rock'];
const NATURAL_BYTES = new Set(NATURAL.map(blockToByte));

interface CandGrid { sx: number; sy: number; sz: number; get(x: number, y: number, z: number): number }

/** Keep only spots the figure can break: some walkable feet cell (from `from`) has the spot in reach. */
export interface ReachFilter { grid: PathGrid; from: { x: number; y: number; z: number }; reach: Reach }

/**
 * Air cells sitting on the exposed top of a natural surface block (the block is
 * the column's highest one). The world does not track who placed a block, so
 * "natural" means the natural block types. Columns in `exclude` are skipped.
 * With `reachable`, a spot is kept only when the figure can walk to a cell (not in
 * the spot's own column) that has the spot in reach, so an ore never lands on a
 * tall pillar or on a part of the island the figure cannot get to.
 */
export function oreCandidateCells(
  g: CandGrid, exclude: readonly { x: number; z: number }[], reachable?: ReachFilter,
): { x: number; y: number; z: number }[] {
  const out: { x: number; y: number; z: number }[] = [];
  const canReach = reachable ? reachTester(reachable) : null;
  for (let z = 0; z < g.sz; z++) for (let x = 0; x < g.sx; x++) {
    if (exclude.some((e) => e.x === x && e.z === z)) continue;
    let top = -1;
    for (let y = g.sy - 1; y >= 0; y--) if (g.get(x, y, z) !== 0) { top = y; break; }
    if (top < 0 || top + 1 >= g.sy) continue;
    if (!NATURAL_BYTES.has(g.get(x, top, z))) continue;
    const c = { x, y: top + 1, z };
    if (canReach && !canReach(c)) continue;
    out.push(c);
  }
  return out;
}

function reachTester(f: ReachFilter): (c: { x: number; y: number; z: number }) => boolean {
  const { grid, reach } = f;
  // Walkable feet heights per column.
  const cols = new Map<number, number[]>();
  for (const p of reachableFeet(grid, f.from)) {
    const k = p.x + p.z * grid.sx;
    const ys = cols.get(k);
    if (ys) ys.push(p.y); else cols.set(k, [p.y]);
  }
  const r = Math.ceil(reach.radius);
  const feet = { x: 0, y: 0, z: 0 };
  return (c) => {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (dx === 0 && dz === 0) continue; // the ore fills its own column's top cell
      const x = c.x + dx, z = c.z + dz;
      if (x < 0 || z < 0 || x >= grid.sx || z >= grid.sz) continue;
      const ys = cols.get(x + z * grid.sx);
      if (!ys) continue;
      feet.x = x; feet.z = z;
      for (const y of ys) { feet.y = y; if (inReachCell(feet, c, reach)) return true; }
    }
    return false;
  };
}

/** Glow tint and sparkle colour per ore kind. */
const ORE_COLOR: Record<OreBlock, number> = {
  'coal-ore': 0xfff4dc, 'iron-ore': 0xffc89a, 'gold-ore': 0xffe14a, 'diamond-ore': 0x7ff6ff,
};
const SPARK_EVERY = 0.22;

interface Slot { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; ore: OreLike | null; spark: number; phase: number }

export class OresView {
  readonly group = new THREE.Group();
  private slots: Slot[] = [];

  constructor(private atlas: BlockAtlas) {
    for (let i = 0; i < MAX_ORES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: atlas.texture, transparent: true, opacity: 0, depthWrite: false, fog: false,
        blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.04, 1.04, 1.04), mat);
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.slots.push({ mesh, mat, ore: null, spark: 0, phase: i * 2.1 });
    }
  }

  set(ores: readonly OreLike[]): void {
    for (let i = 0; i < MAX_ORES; i++) {
      const s = this.slots[i]!, o = ores[i] ?? null;
      const changed = !s.ore || !o || s.ore.block !== o.block;
      s.ore = o ? { ...o } : null;
      s.mesh.visible = !!o;
      if (!o) continue;
      s.mesh.position.set(o.x + 0.5, o.y + 0.5, o.z + 0.5);
      s.mat.color.set(ORE_COLOR[o.block]);
      if (changed) this.setTile(s.mesh.geometry as THREE.BoxGeometry, o.block);
    }
  }

  private setTile(g: THREE.BoxGeometry, block: OreBlock): void {
    const [top, side] = this.atlas.tiles.get(block) ?? [0, 0, 0];
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const slots = [side, side, top, side, side, side];
    for (let f = 0; f < 6; f++) {
      const [u0, v0, u1, v1] = tileUV(slots[f]!, this.atlas.cols, this.atlas.rows);
      const corners: [number, number][] = [[u0, v1], [u1, v1], [u0, v0], [u1, v0]];
      for (let k = 0; k < 4; k++) uv.setXY(f * 4 + k, corners[k]![0], corners[k]![1]);
    }
    uv.needsUpdate = true;
  }

  count(): number { return this.slots.reduce((n, s) => n + (s.ore ? 1 : 0), 0); }

  /** Pulse the shells; `spark(x, y, z, color)` emits one rising sparkle. */
  update(dt: number, time: number, night: number, spark: (x: number, y: number, z: number, color: number) => void): void {
    for (let i = 0; i < MAX_ORES; i++) {
      const s = this.slots[i]!, o = s.ore;
      if (!o) continue;
      const pulse = 0.5 + 0.5 * Math.sin(time * 3.4 + s.phase);
      s.mat.opacity = (0.16 + 0.34 * pulse) * (1 + night * 0.4);
      const k = 1 + pulse * 0.025;
      s.mesh.scale.set(k, k, k);
      s.spark -= dt;
      if (s.spark <= 0) {
        s.spark = SPARK_EVERY * (0.7 + 0.6 * pulse);
        spark(o.x + 0.5, o.y + 0.9 + pulse * 0.2, o.z + 0.5, ORE_COLOR[o.block]);
      }
    }
  }

  dispose(): void {
    for (const s of this.slots) { s.mesh.geometry.dispose(); s.mat.dispose(); }
  }
}
