/**
 * Ground drops (ADR-0043): spinning, bobbing mini-blocks the figure collects by
 * walking over them. One InstancedMesh for all drops and their collect effects,
 * textured from the block atlas through a per-instance tile offset.
 * DropSlots and dropTileBlock are pure (unit-tested); DropsView is the three.js edge.
 */
import * as THREE from 'three';
import type { BlockId, InventoryId } from '../core/types';
import { BLOCK_IDS } from './blocks-index';
import type { BlockAtlas } from './textures';
import { tileUV } from './textures';

/** Shape of a ground drop (mirrors core GroundDrop; the world never imports core rules). */
export interface DropLike { id: number; item: InventoryId; count: number; x: number; y: number; z: number }

/** Max drops drawn (same as the persisted cap in core PICKUP.maxGroundDrops). */
export const DROP_CAP = 24;
/** Extra instances for drops flying to the hotbar. */
const FX_SLOTS = 8;
const FX_SEC = 0.38;
const SCALE = 0.3;
/** Hit box edge for taps (bigger than the cube: small fingers). */
const HIT = 0.8;

const BLOCK_SET = new Set<string>(BLOCK_IDS);
const MATERIAL_TILE: Record<string, BlockId> = {
  stick: 'planks', coal: 'coal-ore', iron: 'iron-block', gold: 'gold-block', diamond: 'diamond-block',
  emerald: 'emerald-block', string: 'wool-white', apple: 'wool-red', 'golden-apple': 'gold-block',
};

/** Which block's textures draw a dropped item (materials and tools borrow a matching block). */
export function dropTileBlock(item: InventoryId): BlockId {
  if (BLOCK_SET.has(item)) return item as BlockId;
  return MATERIAL_TILE[item] ?? 'planks';
}

/** Stable instance slots for drop ids, reusing freed slots. Pure. */
export class DropSlots {
  private slot = new Map<number, number>();
  private free: number[] = [];
  /** Drop id per slot, -1 = free (lets the frame loop iterate without allocating). */
  private ids: Int32Array;

  constructor(readonly cap: number) {
    for (let i = cap - 1; i >= 0; i--) this.free.push(i);
    this.ids = new Int32Array(cap).fill(-1);
  }

  /** Make the slots match the list (first `cap` drops). Returns the ids that are new. */
  sync(drops: readonly { id: number }[]): number[] {
    const keep = new Set<number>();
    for (const d of drops) { if (keep.size >= this.cap) break; keep.add(d.id); }
    for (const [id] of this.slot) if (!keep.has(id)) this.release(id);
    const added: number[] = [];
    for (const id of keep) {
      if (this.slot.has(id)) continue;
      const s = this.free.pop();
      if (s === undefined) break;
      this.slot.set(id, s);
      this.ids[s] = id;
      added.push(id);
    }
    return added;
  }

  release(id: number): void {
    const s = this.slot.get(id);
    if (s === undefined) return;
    this.slot.delete(id);
    this.ids[s] = -1;
    this.free.push(s);
    this.free.sort((a, b) => b - a); // lowest slot is reused first
  }

  slotOf(id: number): number { return this.slot.get(id) ?? -1; }
  /** Drop id in a slot, or -1. */
  idAt(slot: number): number { return this.ids[slot] ?? -1; }
  count(): number { return this.slot.size; }
  entries(): IterableIterator<[number, number]> { return this.slot.entries(); }
}

interface Fx { active: boolean; t: number; x: number; y: number; z: number }

export class DropsView {
  readonly mesh: THREE.InstancedMesh;
  private slots = new DropSlots(DROP_CAP);
  private tiles: THREE.InstancedBufferAttribute;
  private mat: THREE.MeshLambertMaterial;
  // Per-slot state (drop slots 0..CAP-1, fx slots CAP..CAP+FX-1).
  private px = new Float32Array(DROP_CAP); private py = new Float32Array(DROP_CAP); private pz = new Float32Array(DROP_CAP);
  private phase = new Float32Array(DROP_CAP);
  private born = new Float32Array(DROP_CAP);
  private item: (InventoryId | null)[] = new Array(DROP_CAP).fill(null);
  private fx: Fx[] = Array.from({ length: FX_SLOTS }, () => ({ active: false, t: 0, x: 0, y: 0, z: 0 }));
  /** Recently removed drops, so collectFx still works when setDrops ran first. */
  private recent: { id: number; x: number; y: number; z: number; item: InventoryId }[] = [];
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler();
  private p = new THREE.Vector3(); private s = new THREE.Vector3(); private to = new THREE.Vector3();
  private box = new THREE.Box3(); private hitP = new THREE.Vector3();
  private time = 0;

  constructor(private atlas: BlockAtlas) {
    const total = DROP_CAP + FX_SLOTS;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    // Face kind per vertex: 1 = top, 0 = side / bottom (BoxGeometry order: +x -x +y -y +z -z).
    const face = new Float32Array(24);
    for (let k = 8; k < 12; k++) face[k] = 1;
    geo.setAttribute('aTop', new THREE.BufferAttribute(face, 1));
    this.tiles = new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4);
    geo.setAttribute('aTiles', this.tiles);
    const [a0, b0, a1, b1] = tileUV(0, atlas.cols, atlas.rows);
    const tileSize = new THREE.Vector2(a1 - a0, b1 - b0);
    this.mat = new THREE.MeshLambertMaterial({
      map: atlas.texture, emissive: 0xffffff, emissiveMap: atlas.texture, emissiveIntensity: 0.22,
    });
    this.mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTileSize = { value: tileSize };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aTop;\nattribute vec4 aTiles;\nuniform vec2 uTileSize;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef USE_MAP
  vMapUv = mix(aTiles.zw, aTiles.xy, aTop) + uv * uTileSize;
#endif
#ifdef USE_EMISSIVEMAP
  vEmissiveMapUv = mix(aTiles.zw, aTiles.xy, aTop) + uv * uTileSize;
#endif`);
    };
    this.mat.customProgramCacheKey = () => 'h-gram-drops';
    this.mesh = new THREE.InstancedMesh(geo, this.mat, total);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    for (let i = 0; i < total; i++) this.hide(i);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private setTiles(i: number, item: InventoryId): void {
    const t = this.atlas.tiles.get(dropTileBlock(item)) ?? [0, 0, 0];
    const [tu, tv] = tileUV(t[0], this.atlas.cols, this.atlas.rows);
    const [su, sv] = tileUV(t[1], this.atlas.cols, this.atlas.rows);
    this.tiles.setXYZW(i, tu, tv, su, sv);
    this.tiles.needsUpdate = true;
  }

  private hide(i: number): void {
    this.m.makeScale(0, 0, 0);
    this.mesh.setMatrixAt(i, this.m);
  }

  set(drops: readonly DropLike[]): void {
    const before = new Map<number, number>(this.slots.entries());
    const added = new Set(this.slots.sync(drops));
    for (const [id, s] of before) {
      if (this.slots.slotOf(id) >= 0) continue;
      const it = this.item[s];
      if (it) this.remember(id, this.px[s]!, this.py[s]!, this.pz[s]!, it);
      this.item[s] = null;
      this.hide(s);
    }
    for (const d of drops) {
      const s = this.slots.slotOf(d.id);
      if (s < 0) continue;
      // Small stable offset so drops in one cell do not overlap exactly.
      const jx = (((d.id * 37) % 7) - 3) * 0.05, jz = (((d.id * 53) % 7) - 3) * 0.05;
      this.px[s] = d.x + 0.5 + jx; this.py[s] = d.y; this.pz[s] = d.z + 0.5 + jz;
      if (this.item[s] !== d.item) { this.item[s] = d.item; this.setTiles(s, d.item); }
      if (added.has(d.id)) { this.phase[s] = (d.id * 1.37) % (Math.PI * 2); this.born[s] = this.time; }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private remember(id: number, x: number, y: number, z: number, item: InventoryId): void {
    this.recent.push({ id, x, y, z, item });
    if (this.recent.length > 8) this.recent.shift();
  }

  /** Pop + fly toward the bottom bar. Works before or after the drop left the list. */
  collect(id: number): void {
    let x: number, y: number, z: number, item: InventoryId;
    const s = this.slots.slotOf(id);
    if (s >= 0 && this.item[s]) {
      x = this.px[s]!; y = this.py[s]! + 0.3; z = this.pz[s]!; item = this.item[s]!;
      this.slots.release(id);
      this.item[s] = null;
      this.hide(s);
    } else {
      const r = this.recent.find((o) => o.id === id);
      if (!r) return;
      x = r.x; y = r.y + 0.3; z = r.z; item = r.item;
      this.recent.splice(this.recent.indexOf(r), 1);
    }
    let k = this.fx.findIndex((f) => !f.active);
    if (k < 0) k = 0;
    const f = this.fx[k]!;
    f.active = true; f.t = 0; f.x = x; f.y = y; f.z = z;
    this.setTiles(DROP_CAP + k, item);
  }

  /** Nearest drop under a tap ray (enlarged hit box), or null. */
  hit(ray: THREE.Ray): { id: number; t: number } | null {
    let best: { id: number; t: number } | null = null;
    for (let s = 0; s < DROP_CAP; s++) {
      const id = this.slots.idAt(s);
      if (id < 0) continue;
      const cx = this.px[s]!, cy = this.py[s]! + 0.3, cz = this.pz[s]!;
      this.box.min.set(cx - HIT / 2, cy - HIT / 2, cz - HIT / 2);
      this.box.max.set(cx + HIT / 2, cy + HIT / 2, cz + HIT / 2);
      if (!ray.intersectBox(this.box, this.hitP)) continue;
      const t = this.hitP.distanceTo(ray.origin);
      if (!best || t < best.t) best = { id, t };
    }
    return best;
  }

  /** World position of a drop (feet-level centre) for walking there. */
  position(id: number): { x: number; y: number; z: number } | null {
    const s = this.slots.slotOf(id);
    return s < 0 ? null : { x: this.px[s]!, y: this.py[s]!, z: this.pz[s]! };
  }

  count(): number { return this.slots.count(); }

  update(dt: number, camera: THREE.Camera): void {
    this.time += dt;
    const t = this.time;
    for (let s = 0; s < DROP_CAP; s++) {
      if (this.slots.idAt(s) < 0) continue;
      const age = t - this.born[s]!;
      // Spawn: hop out of the broken block with a little overshoot, then bob and spin.
      const k = Math.min(1, age / 0.35);
      const pop = k < 1 ? Math.sin(k * Math.PI) * 0.45 : 0;
      const grow = k < 1 ? 0.4 + 0.6 * k + Math.sin(k * Math.PI) * 0.25 : 1;
      const bob = Math.sin(t * 2.6 + this.phase[s]!) * 0.07;
      this.p.set(this.px[s]!, this.py[s]! + 0.27 + bob + pop, this.pz[s]!);
      this.e.set(0.35, t * 1.8 + this.phase[s]!, 0);
      this.q.setFromEuler(this.e);
      this.s.setScalar(SCALE * grow);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(s, this.m);
    }
    for (let k = 0; k < FX_SLOTS; k++) {
      const f = this.fx[k]!;
      if (!f.active) continue;
      f.t += dt;
      const u = Math.min(1, f.t / FX_SEC);
      // Toward the bottom bar: a point just in front of the camera, low in the view.
      this.to.set(0, -0.8, 0.2).unproject(camera);
      const popK = Math.min(1, u / 0.3);
      const flyK = u <= 0.3 ? 0 : (u - 0.3) / 0.7;
      const ease = flyK * flyK;
      this.p.set(f.x, f.y + Math.sin(popK * Math.PI) * 0.35, f.z).lerp(this.to, ease);
      this.e.set(0.35, t * 6, 0);
      this.q.setFromEuler(this.e);
      this.s.setScalar(SCALE * (1 + Math.sin(popK * Math.PI) * 0.5) * (1 - ease * 0.6));
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(DROP_CAP + k, this.m);
      if (u >= 1) { f.active = false; this.hide(DROP_CAP + k); }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.mesh.dispose();
  }
}
