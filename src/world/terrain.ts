/** Voxel terrain: grid + chunk meshes (one geometry per chunk per bucket). */
import * as THREE from 'three';
import type { BlockId } from '../core/types';
import { blockToByte, byteToBlock } from './blocks-index';
import { VoxelGrid } from './grid';
import { FLAG, meshChunk, type MeshBucket } from './mesher';
import type { BlockAtlas } from './textures';
import { tileUV } from './textures';

export const CHUNK = 16;
const WOOD = blockToByte('wood');

interface Chunk {
  cx: number; cz: number;
  meshes: [THREE.Mesh, THREE.Mesh, THREE.Mesh];
  dirty: boolean;
}

export class Terrain {
  readonly group = new THREE.Group();
  grid = new VoxelGrid(32, 16, 32);
  private chunks: Chunk[] = [];
  private blocks = 0;
  readonly materials: [THREE.MeshLambertMaterial, THREE.MeshLambertMaterial, THREE.MeshLambertMaterial];
  /** Additive glow sprites over emissive blocks (visible at night). */
  readonly glow: THREE.Points;
  private glowDirty = true;
  /** Place "pop" cube. */
  private pop: THREE.Mesh;
  private popT = -1;

  constructor(private atlas: BlockAtlas) {
    const map = atlas.texture;
    this.materials = [
      new THREE.MeshLambertMaterial({ map, vertexColors: true }),
      new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.35 }),
      // Emitters are lit like everything else by day and glow through emissiveMap at night.
      new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.35, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.35 }),
    ];
    this.glow = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({
      map: glowTexture(), size: 2.6, sizeAttenuation: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, color: 0xffc070, opacity: 0, fog: false,
    }));
    this.glow.frustumCulled = false;
    this.group.add(this.glow);

    const popGeo = new THREE.BoxGeometry(1, 1, 1);
    popGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Array(24 * 3).fill(1), 3));
    this.pop = new THREE.Mesh(popGeo, this.materials[0]);
    this.pop.visible = false;
    this.group.add(this.pop);
  }

  load(grid: VoxelGrid): void {
    this.grid = grid;
    for (const c of this.chunks) for (const m of c.meshes) { m.geometry.dispose(); this.group.remove(m); }
    this.chunks = [];
    const nx = Math.ceil(grid.sx / CHUNK), nz = Math.ceil(grid.sz / CHUNK);
    for (let cz = 0; cz < nz; cz++) for (let cx = 0; cx < nx; cx++) {
      const meshes = this.materials.map((mat: THREE.Material, i) => {
        const m: THREE.Mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
        m.castShadow = i !== 2;
        m.receiveShadow = true;
        m.matrixAutoUpdate = false;
        this.group.add(m);
        return m;
      }) as unknown as [THREE.Mesh, THREE.Mesh, THREE.Mesh];
      this.chunks.push({ cx, cz, meshes, dirty: true });
    }
    this.blocks = grid.count();
    this.glowDirty = true;
    this.update(Infinity);
  }

  count(): number { return this.blocks; }

  get(x: number, y: number, z: number): BlockId | null {
    return byteToBlock(this.grid.get(x, y, z));
  }

  set(x: number, y: number, z: number, id: BlockId | null): void {
    const g = this.grid;
    if (!g.inBounds(x, y, z)) return;
    const before = g.get(x, y, z);
    const b = id ? blockToByte(id) : 0;
    if (before === b) return;
    g.set(x, y, z, b);
    if (before === 0) this.blocks++;
    if (b === 0) this.blocks--;
    // AO and culling read neighbors → neighbor chunks too.
    for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) this.markDirty(x + dx, z + dz);
    const f = this.atlas.tables.flags[b]! | this.atlas.tables.flags[before]!;
    if (f & FLAG.EMISSIVE) this.glowDirty = true;
    if (id && before === 0) this.startPop(x, y, z, id);
  }

  /** Solid for raycasts: any block. */
  solid = (x: number, y: number, z: number): boolean => this.grid.get(x, y, z) !== 0;

  /** Can stand on / collides (not cross plants, torches). */
  standable(x: number, y: number, z: number): boolean {
    const b = this.grid.get(x, y, z);
    return b !== 0 && (this.atlas.tables.flags[b]! & FLAG.CROSS) === 0;
  }

  /** Feet y on the terrain surface (ignores leaves, logs, plants). -1 if there is no ground. */
  groundY(x: number, z: number): number {
    const flags = this.atlas.tables.flags;
    for (let y = this.grid.sy - 1; y >= 0; y--) {
      const b = this.grid.get(x, y, z);
      if (b === 0 || b === WOOD || flags[b]! & (FLAG.CUTOUT | FLAG.CROSS)) continue;
      return y + 1;
    }
    return -1;
  }

  /** Standing height (feet y) at column x,z, closest to `nearY`. -1 if the column is empty. */
  standY(x: number, z: number, nearY: number): number {
    let best = -1, bestCost = Infinity;
    for (let y = this.grid.sy - 1; y >= 0; y--) {
      if (!this.standable(x, y, z) || this.standable(x, y + 1, z) || this.standable(x, y + 2, z)) continue;
      const feet = y + 1;
      const cost = feet > nearY + 1.5 ? (feet - nearY) * 3 : Math.abs(feet - nearY);
      if (cost < bestCost) { bestCost = cost; best = feet; }
    }
    return best;
  }

  private markDirty(x: number, z: number): void {
    if (x < 0 || z < 0 || x >= this.grid.sx || z >= this.grid.sz) return;
    const nx = Math.ceil(this.grid.sx / CHUNK);
    const c = this.chunks[Math.floor(z / CHUNK) * nx + Math.floor(x / CHUNK)];
    if (c) c.dirty = true;
  }

  /** Rebuild up to `budget` dirty chunks. Returns how many were rebuilt. */
  update(budget = 4): number {
    let n = 0;
    for (const c of this.chunks) {
      if (!c.dirty || n >= budget) continue;
      const x0 = c.cx * CHUNK, z0 = c.cz * CHUNK;
      const m = meshChunk(this.grid, this.atlas.tables, x0, z0, Math.min(x0 + CHUNK, this.grid.sx), Math.min(z0 + CHUNK, this.grid.sz));
      setGeometry(c.meshes[0], m.opaque);
      setGeometry(c.meshes[1], m.cutout);
      setGeometry(c.meshes[2], m.emissive);
      c.dirty = false;
      n++;
    }
    if (this.glowDirty) this.rebuildGlow();
    return n;
  }

  /** Per-frame animation (place pop). */
  animate(dt: number): void {
    if (this.popT < 0) return;
    this.popT += dt;
    const k = Math.min(1, this.popT / 0.16);
    const s = 1.02 + Math.sin(k * Math.PI) * 0.16;
    this.pop.scale.setScalar(s);
    if (k >= 1) { this.pop.visible = false; this.popT = -1; }
  }

  setNightGlow(t: number): void {
    (this.glow.material as THREE.PointsMaterial).opacity = 0.1 + t * 0.8;
    this.materials[2].emissiveIntensity = 0.35 + t * 0.6;
  }

  private startPop(x: number, y: number, z: number, id: BlockId): void {
    const tiles = this.atlas.tiles.get(id);
    const flags = this.atlas.tables.flags[blockToByte(id)]!;
    if (!tiles || flags & FLAG.CROSS) return;
    const uv = this.pop.geometry.getAttribute('uv') as THREE.BufferAttribute;
    const slots = [1, 1, 0, 2, 1, 1];
    for (let f = 0; f < 6; f++) {
      const [u0, v0, u1, v1] = tileUV(tiles[slots[f]!]!, this.atlas.cols, this.atlas.rows);
      const corners: [number, number][] = [[u0, v1], [u1, v1], [u0, v0], [u1, v0]];
      for (let k = 0; k < 4; k++) uv.setXY(f * 4 + k, corners[k]![0], corners[k]![1]);
    }
    uv.needsUpdate = true;
    this.pop.material = this.materials[flags & FLAG.EMISSIVE ? 2 : flags & FLAG.CUTOUT ? 1 : 0];
    this.pop.position.set(x + 0.5, y + 0.5, z + 0.5);
    this.pop.visible = true;
    this.popT = 0;
    this.animate(0);
  }

  private rebuildGlow(): void {
    this.glowDirty = false;
    const pts: number[] = [];
    const g = this.grid, flags = this.atlas.tables.flags;
    for (let i = 0; i < g.data.length; i++) {
      const b = g.data[i]!;
      if (b === 0 || !(flags[b]! & FLAG.EMISSIVE)) continue;
      // Only exposed emitters glow (skip buried lava-rock).
      const x = i % g.sx, z = Math.floor(i / g.sx) % g.sz, y = Math.floor(i / (g.sx * g.sz));
      if (g.get(x, y + 1, z) !== 0 && g.get(x + 1, y, z) !== 0 && g.get(x - 1, y, z) !== 0 && g.get(x, y, z + 1) !== 0 && g.get(x, y, z - 1) !== 0) continue;
      pts.push(x + 0.5, y + 0.6, z + 0.5);
    }
    this.glow.geometry.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.glow.geometry = geo;
  }

  dispose(): void {
    for (const c of this.chunks) for (const m of c.meshes) m.geometry.dispose();
    for (const m of this.materials) m.dispose();
    this.glow.geometry.dispose();
    (this.glow.material as THREE.PointsMaterial).map?.dispose();
    (this.glow.material as THREE.Material).dispose();
    this.pop.geometry.dispose();
  }
}

function setGeometry(mesh: THREE.Mesh, b: MeshBucket): void {
  mesh.geometry.dispose();
  const g = new THREE.BufferGeometry();
  if (b.indexCount > 0) {
    g.setAttribute('position', new THREE.BufferAttribute(b.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(b.normals, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(b.uvs, 2));
    g.setAttribute('color', new THREE.BufferAttribute(b.colors, 3));
    g.setIndex(new THREE.BufferAttribute(b.indices, 1));
    g.computeBoundingSphere();
  }
  mesh.geometry = g;
  mesh.visible = b.indexCount > 0;
}

function glowTexture(): THREE.Texture {
  // Pixelated round glow, 16×16, generated in code.
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(16, 16);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const d = Math.hypot(x - 7.5, y - 7.5) / 8;
    const a = Math.max(0, 1 - d);
    const o = (y * 16 + x) * 4;
    img.data[o] = 255; img.data[o + 1] = 255; img.data[o + 2] = 255;
    img.data[o + 3] = Math.round(Math.pow(a, 1.8) * 255 / 1) & ~31;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  return t;
}
