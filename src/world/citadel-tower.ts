/**
 * The citadel tower on the word island (spelling-advanced-gameplay §4.3).
 *
 * The tower appears when the first station opens and grows one block per star: the
 * stars lay the wall of a 3 × 3 tower block by block, spiralling up (8 blocks make a
 * floor), so every single star shows. Each full tier puts a crown on top: a ring of
 * battlements in stone, iron or diamond. A banner hangs on the wall for every open station.
 *
 * Pure parts (unit-tested): `towerBlocks` (the block list in tower space).
 * WebGL edge: `CitadelTower` meshes the blocks with the island's own mesher, block atlas
 * and materials (3 draw calls), rebuilt only when the view changes.
 */
import * as THREE from 'three';
import type { BlockId, CitadelStation, CitadelTier, CitadelView } from '../core/types';
import { CITADEL_STATIONS, CITADEL_TIERS } from '../core/types';
import type { BlockAtlas } from './textures';
import { blockToByte } from './blocks-index';
import { VoxelGrid } from './grid';
import { meshChunk, type MeshBucket } from './mesher';
import { footprint, pickSite, rayHitBox, type Site, type SiteGrid } from './table-frame';

/** Blocks per floor (the 3 × 3 ring), the most floors (6 stations × 3 tiers × 3 stars). */
export const RING = 8;
export const MAX_STARS = CITADEL_STATIONS.length * CITADEL_TIERS.length * 3;
export const MAX_FLOORS = Math.ceil(MAX_STARS / RING);
/** Tower space: x and z in 0..4 (the 3 × 3 tower at 1..3, banners on 0 and 4), y from the ground. */
export const TOWER_SPAN = 5;

/** The ring in laying order, starting at the front-left corner (front = +z) going round. */
const RING_CELLS: readonly [number, number][] = [[1, 3], [2, 3], [3, 3], [3, 2], [3, 1], [2, 1], [1, 1], [1, 2]];
/** The door: the front middle of the ground floor. */
const DOOR: readonly [number, number] = [2, 3];
const CROWN_BLOCK: Record<CitadelTier, BlockId> = { stone: 'stone', iron: 'iron-block', diamond: 'diamond-block' };
/** One banner colour per station, in station order. */
const BANNER: Record<CitadelStation, BlockId> = {
  bridge: 'wool-red', duel: 'wool-blue', detective: 'wool-yellow', forge: 'lava-rock', arena: 'wool-white', scroll: 'bookshelf',
};
/** Where a station's banner hangs: outside the wall, two per side (left, back, right). */
const BANNER_AT: readonly [number, number][] = [[0, 2], [2, 0], [4, 2], [0, 1], [4, 1], [2, 4]];

export interface TowerBlock { x: number; y: number; z: number; block: BlockId }

/** Wall material by height: stone at the base, brick in the middle floors, stone bricks of glass windows above. */
function wallBlock(floor: number, cell: number): BlockId {
  if (floor % 2 === 1 && cell % 2 === 1 && floor > 0) return 'glass'; // windows on the side middles
  return floor < 2 ? 'stone' : floor < 5 ? 'brick' : 'stone';
}

/** Clamp a view to sane numbers (the tower trusts nothing). */
export function normalizeView(v: CitadelView): { floors: number; crowns: CitadelTier[]; opened: CitadelStation[] } {
  const floors = Math.max(0, Math.min(MAX_STARS, Math.floor(Number.isFinite(v.floors) ? v.floors : 0)));
  const crowns = CITADEL_TIERS.filter((t) => v.crowns.includes(t));
  const opened = CITADEL_STATIONS.filter((s) => v.opened.includes(s));
  return { floors, crowns, opened };
}

/**
 * The tower's blocks for a view. `floors` counts stars (one block each). Layer 0 is the
 * foundation (always, with the door frame), stars start at layer 1. Crowns stack on top
 * of the highest layer in tier order. Banners hang outside at layer 2 (when there is a
 * wall behind them, else on a post).
 */
export function towerBlocks(view: CitadelView, drop = 0): TowerBlock[] {
  const out = towerBlocksOnGround(view);
  if (drop <= 0) return out;
  // Uneven ground: stone footings under the plate, down to the lowest ground.
  for (const b of out) b.y += drop;
  for (let y = 0; y < drop; y++) for (let x = 1; x <= 3; x++) for (let z = 1; z <= 3; z++) out.push({ x, y, z, block: 'stone' });
  return out;
}

function towerBlocksOnGround(view: CitadelView): TowerBlock[] {
  const v = normalizeView(view);
  const out: TowerBlock[] = [];
  // The foundation: a 3 × 3 plate.
  for (let x = 1; x <= 3; x++) for (let z = 1; z <= 3; z++) out.push({ x, y: 0, z, block: 'stone' });
  for (let k = 0; k < v.floors; k++) {
    const floor = Math.floor(k / RING), cell = k % RING;
    const [x, z] = RING_CELLS[cell]!;
    const y = 1 + floor;
    const door = floor < 2 && x === DOOR[0] && z === DOOR[1];
    out.push({ x, y, z, block: door ? 'door' : wallBlock(floor, cell) });
  }
  // The roof over every full floor's middle, so the tower reads as solid from above.
  const full = Math.floor(v.floors / RING);
  if (full > 0) out.push({ x: 2, y: full, z: 2, block: 'planks' });
  const wallTop = v.floors === 0 ? 0 : Math.ceil(v.floors / RING);
  let y = wallTop + 1;
  // Crowns: one ring per full tier, stacked in tier order; the top one carries battlements.
  v.crowns.forEach((tier, i) => {
    for (let c = 0; c < RING; c++) {
      const [x, z] = RING_CELLS[c]!;
      out.push({ x, y, z, block: CROWN_BLOCK[tier] });
    }
    y++;
    if (i === v.crowns.length - 1) {
      for (const [x, z] of [[1, 1], [3, 1], [1, 3], [3, 3]] as const) out.push({ x, y, z, block: CROWN_BLOCK[tier] });
    }
  });
  // A flag on top: a wood pole and a red cloth.
  const top = y;
  out.push({ x: 2, y: top, z: 2, block: 'wood' });
  out.push({ x: 2, y: top + 1, z: 2, block: 'wood' });
  out.push({ x: 2, y: top + 1, z: 1, block: 'wool-red' });
  v.opened.forEach((s, i) => {
    const [x, z] = BANNER_AT[i]!;
    const by = Math.min(2, Math.max(1, wallTop));
    out.push({ x, y: by, z, block: BANNER[s] });
    // A short post under it when there is no wall to hang on yet.
    for (let py = 1; py < by; py++) out.push({ x, y: py, z, block: 'wood' });
  });
  return out;
}

/** Tower height in blocks (for the tap box and the site search). */
export function towerHeight(view: CitadelView): number {
  let h = 0;
  for (const b of towerBlocks(view)) h = Math.max(h, b.y + 1);
  return h;
}

/** Site for the tower: the meadow, left of the spawn as the default camera sees it, clear of trees. */
export function pickTowerSite(g: SiteGrid, avatar: { x: number; z: number }, center: { x: number; z: number }): Site | null {
  const spec = {
    // The 3 × 3 tower itself (banners may hang over a bush).
    width: 3, depth: 3, height: MAX_FLOORS + 7, yaw: 0, radius: 7,
    avoid: [{ x: avatar.x + 0.5, z: avatar.z + 0.5, r: 2.2 }, { x: center.x, z: center.z, r: 2.2 }],
    // Cell centers (x + 0.5): the tower is grid-aligned.
    near: { x: Math.floor(center.x - 5) + 0.5, z: Math.floor(center.z + 1) + 0.5 }, maxStep: 1,
  };
  return pickSite(g, spec) ?? pickSite(g, { ...spec, near: { x: Math.floor(center.x) + 0.5, z: Math.floor(center.z) + 0.5 }, radius: 11, maxStep: 2 });
}

// ───────────── WebGL edge ─────────────

function bucketGeometry(b: MeshBucket): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  if (b.indexCount > 0) {
    g.setAttribute('position', new THREE.BufferAttribute(b.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(b.normals, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(b.uvs, 2));
    g.setAttribute('color', new THREE.BufferAttribute(b.colors, 3));
    g.setIndex(new THREE.BufferAttribute(b.indices, 1));
    g.computeBoundingSphere();
  }
  return g;
}

/** The tower on the island, built from real block faces with the island's materials. */
export class CitadelTower {
  readonly group = new THREE.Group();
  private meshes: THREE.Mesh[];
  private view: CitadelView | null = null;
  private height = 0;
  site: Site | null = null;
  /** Crown sparkle timer. */
  private sparkT = 0;
  private v = new THREE.Vector3();

  constructor(private atlas: BlockAtlas, materials: readonly THREE.Material[], private spark: (x: number, y: number, z: number, color: number) => void) {
    this.meshes = materials.slice(0, 3).map((m, i) => {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
      mesh.castShadow = i !== 2;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    });
    this.group.visible = false;
  }

  current(): CitadelView | null { return this.view; }

  place(site: Site | null): void {
    this.site = site;
    // Tower space (0..4) is centered on the site (a cell center, so the blocks sit on the grid).
    if (site) this.group.position.set(site.x - TOWER_SPAN / 2, site.y - site.drop, site.z - TOWER_SPAN / 2);
    this.group.visible = !!site && !!this.view;
    this.build(null);
  }

  set(view: CitadelView | null): void {
    const prev = this.view;
    this.view = view;
    this.group.visible = !!view && !!this.site;
    this.build(prev);
  }

  private build(prev: CitadelView | null): void {
    const view = this.view;
    if (!view) return;
    const drop = this.site?.drop ?? 0;
    const blocks = towerBlocks(view, drop);
    let h = 1;
    for (const b of blocks) h = Math.max(h, b.y + 1);
    this.height = h;
    const g = new VoxelGrid(TOWER_SPAN, h, TOWER_SPAN);
    for (const b of blocks) g.set(b.x, b.y, b.z, blockToByte(b.block));
    const m = meshChunk(g, this.atlas.tables, 0, 0, TOWER_SPAN, TOWER_SPAN);
    const buckets = [m.opaque, m.cutout, m.emissive];
    this.meshes.forEach((mesh, i) => {
      mesh.geometry.dispose();
      mesh.geometry = bucketGeometry(buckets[i]!);
      mesh.visible = buckets[i]!.indexCount > 0;
    });
    // A new star: a puff of sparks at the newest block.
    if (prev && this.site && normalizeView(view).floors > normalizeView(prev).floors) {
      const k = normalizeView(view).floors - 1;
      const floor = Math.floor(k / RING), [x, z] = RING_CELLS[k % RING]!;
      this.v.set(this.group.position.x + x + 0.5, this.group.position.y + drop + floor + 1.5, this.group.position.z + z + 0.5);
      for (let n = 0; n < 6; n++) this.spark(this.v.x, this.v.y, this.v.z, 0xfff0a0);
    }
  }

  update(dt: number): void {
    if (!this.group.visible || !this.view || this.view.crowns.length === 0) return;
    this.sparkT -= dt;
    if (this.sparkT > 0) return;
    this.sparkT = 0.5;
    const top = this.group.position.y + this.height;
    const diamond = this.view.crowns.includes('diamond');
    this.spark(this.group.position.x + 2.5, top, this.group.position.z + 2.5, diamond ? 0x8ff4ff : 0xfff0a0);
  }

  hit(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }): number | null {
    if (!this.group.visible || !this.site) return null;
    // The 3 × 3 tower plus its banners, from the lowest ground up.
    return rayHitBox({ ...this.site, y: this.site.y - this.site.drop }, 3.6, this.height, 3.6, o, d);
  }

  /** Columns the tower stands on (walls for walking, no ore spots). */
  columns(): { x: number; z: number }[] {
    if (!this.site || !this.view) return [];
    return footprint(this.site.x, this.site.z, 0, 3, 3);
  }

  standCell(): { x: number; z: number } | null {
    if (!this.site) return null;
    return { x: Math.floor(this.site.x), z: Math.floor(this.site.z + 2.6) };
  }

  /** Tower height in blocks (0 when hidden). */
  /** Tower height in blocks above the site's ground (0 when hidden). */
  blocksHigh(): number { return this.view ? this.height - (this.site?.drop ?? 0) : 0; }

  dispose(): void {
    for (const m of this.meshes) m.geometry.dispose();
  }
}
