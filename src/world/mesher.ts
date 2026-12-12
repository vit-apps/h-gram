/**
 * Chunk mesher. Pure: grid bytes in, typed arrays out (no three.js).
 *
 * Face culling + per-vertex ambient occlusion. No greedy merging: the atlas
 * tiles cannot repeat across a merged quad, and the island is small enough
 * (a few thousand visible faces) that culled faces are cheap.
 *
 * Cross plants are two diagonal planes, each emitted once per side.
 *
 * Three buckets so each gets one draw call per chunk:
 * - opaque: lit, solid cubes
 * - cutout: lit, alpha-tested (leaves, glass, flowers)
 * - emissive: lit + emissive map (torch, lantern, glow-stone, lava-rock)
 */
import type { VoxelGrid } from './grid';

export const FLAG = {
  CUBE: 1,
  /** Full cube that hides neighbor faces and casts AO. */
  OPAQUE: 2,
  CROSS: 4,
  CUTOUT: 8,
  EMISSIVE: 16,
} as const;

export const FACE_TOP = 0, FACE_SIDE = 1, FACE_BOTTOM = 2;

/** Per-byte render info, indexed by block byte. */
export class MeshTables {
  readonly flags = new Uint8Array(256);
  readonly tiles = new Uint16Array(256 * 3);
  constructor(readonly atlasCols: number, readonly atlasRows: number) {}
  define(byte: number, flags: number, tiles: [number, number, number]): void {
    this.flags[byte] = flags;
    this.tiles[byte * 3] = tiles[0];
    this.tiles[byte * 3 + 1] = tiles[1];
    this.tiles[byte * 3 + 2] = tiles[2];
  }
}

export interface MeshBucket {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
  indexCount: number;
}

export interface ChunkMesh { opaque: MeshBucket; cutout: MeshBucket; emissive: MeshBucket }

/** Growable scratch buffers, reused across calls (no per-remesh garbage beyond the output copies). */
class Builder {
  pos: Float32Array<ArrayBuffer> = new Float32Array(4096); nor: Float32Array<ArrayBuffer> = new Float32Array(4096);
  uv: Float32Array<ArrayBuffer> = new Float32Array(4096); col: Float32Array<ArrayBuffer> = new Float32Array(4096);
  idx = new Uint32Array(4096);
  v = 0; i = 0;
  reset(): void { this.v = 0; this.i = 0; }
  ensure(verts: number): void {
    const needV = (this.v + verts) * 3;
    if (needV > this.pos.length) {
      const n = Math.max(needV, this.pos.length * 2);
      this.pos = grow(this.pos, n); this.nor = grow(this.nor, n); this.col = grow(this.col, n);
      this.uv = grow(this.uv, (n / 3) * 2);
    }
    const needI = this.i + (verts / 4) * 6;
    if (needI > this.idx.length) {
      const b = new Uint32Array(Math.max(needI, this.idx.length * 2)); b.set(this.idx); this.idx = b;
    }
  }
  out(): MeshBucket {
    return {
      positions: this.pos.slice(0, this.v * 3), normals: this.nor.slice(0, this.v * 3),
      uvs: this.uv.slice(0, this.v * 2), colors: this.col.slice(0, this.v * 3),
      indices: this.idx.slice(0, this.i), vertexCount: this.v, indexCount: this.i,
    };
  }
}
function grow(a: Float32Array<ArrayBuffer>, n: number): Float32Array<ArrayBuffer> { const b = new Float32Array(n); b.set(a); return b; }

const BUILDERS = [new Builder(), new Builder(), new Builder()];

// Faces: normal, 4 corners (bl, br, tr, tl seen from outside, CCW), tile slot, and the two tangent axes.
interface FaceDef { n: [number, number, number]; c: [number, number, number][]; slot: number }
const FACES: FaceDef[] = [
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], slot: FACE_SIDE },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], slot: FACE_SIDE },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], slot: FACE_TOP },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], slot: FACE_BOTTOM },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], slot: FACE_SIDE },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], slot: FACE_SIDE },
];
const FACE_UV: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
/** AO brightness for 0..3 unoccluded neighbors (index = 3 - occluders). */
const AO_LEVELS = [0.5, 0.68, 0.84, 1];
/** Gentle baked face shade on top of the lights, so cube edges read on flat-lit sides. */
const FACE_SHADE = [0.9, 0.9, 1, 0.7, 0.96, 0.84];

// Each diagonal twice (once per side) so FrontSide materials light both sides from above.
const CROSS_QUADS: [number, number, number][][] = [
  [[0.15, 0, 0.15], [0.85, 0, 0.85], [0.85, 1, 0.85], [0.15, 1, 0.15]],
  [[0.85, 0, 0.85], [0.15, 0, 0.15], [0.15, 1, 0.15], [0.85, 1, 0.85]],
  [[0.85, 0, 0.15], [0.15, 0, 0.85], [0.15, 1, 0.85], [0.85, 1, 0.15]],
  [[0.15, 0, 0.85], [0.85, 0, 0.15], [0.85, 1, 0.15], [0.15, 1, 0.85]],
];

const UV_INSET = 0.002;

export function meshChunk(grid: VoxelGrid, t: MeshTables, x0: number, z0: number, x1: number, z1: number): ChunkMesh {
  for (const b of BUILDERS) b.reset();
  const flags = t.flags;
  const sy = grid.sy;
  const tw = 1 / t.atlasCols, th = 1 / t.atlasRows;
  const opaqueAt = (x: number, y: number, z: number) => (flags[grid.get(x, y, z)]! & FLAG.OPAQUE) !== 0;

  for (let y = 0; y < sy; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
    const b = grid.get(x, y, z);
    if (b === 0) continue;
    const f = flags[b]!;
    if (f === 0) continue;
    const bucket = BUILDERS[f & FLAG.EMISSIVE ? 2 : f & (FLAG.CUTOUT | FLAG.CROSS) ? 1 : 0]!;

    if (f & FLAG.CROSS) {
      const tile = t.tiles[b * 3 + FACE_SIDE]!;
      const [u0, v0, u1, v1] = tileRect(tile, t.atlasCols, tw, th);
      for (const q of CROSS_QUADS) {
        bucket.ensure(4);
        const base = bucket.v;
        for (let k = 0; k < 4; k++) {
          const c = q[k]!;
          pushVertex(bucket, x + c[0], y + c[1], z + c[2], 0, 1, 0,
            FACE_UV[k]![0] ? u1 : u0, FACE_UV[k]![1] ? v1 : v0, 1);
        }
        pushQuad(bucket, base, false);
      }
      continue;
    }

    for (let fi = 0; fi < 6; fi++) {
      const fd = FACES[fi]!;
      const nx = x + fd.n[0], ny = y + fd.n[1], nz = z + fd.n[2];
      const nb = grid.get(nx, ny, nz);
      if (nb !== 0) {
        const nf = flags[nb]!;
        if (nf & FLAG.OPAQUE) continue;
        if (nb === b && nf & FLAG.CUBE) continue;
      }
      const tile = t.tiles[b * 3 + fd.slot]!;
      const [u0, v0, u1, v1] = tileRect(tile, t.atlasCols, tw, th);
      bucket.ensure(4);
      const base = bucket.v;
      let ao0 = 3, ao1 = 3, ao2 = 3, ao3 = 3;
      for (let k = 0; k < 4; k++) {
        const c = fd.c[k]!;
        let ao = 3;
        {
          // Tangent offsets: for each axis that is not the normal axis, step toward the corner.
          let ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0, first = true;
          for (let a = 0; a < 3; a++) {
            if (fd.n[a] !== 0) continue;
            const s = c[a] ? 1 : -1;
            if (first) { if (a === 0) ax = s; else if (a === 1) ay = s; else az = s; first = false; }
            else { if (a === 0) bx = s; else if (a === 1) by = s; else bz = s; }
          }
          const s1 = opaqueAt(nx + ax, ny + ay, nz + az) ? 1 : 0;
          const s2 = opaqueAt(nx + bx, ny + by, nz + bz) ? 1 : 0;
          const cc = opaqueAt(nx + ax + bx, ny + ay + by, nz + az + bz) ? 1 : 0;
          ao = s1 && s2 ? 0 : 3 - (s1 + s2 + cc);
        }
        if (k === 0) ao0 = ao; else if (k === 1) ao1 = ao; else if (k === 2) ao2 = ao; else ao3 = ao;
        const shade = AO_LEVELS[ao]! * FACE_SHADE[fi]!;
        pushVertex(bucket, x + c[0], y + c[1], z + c[2], fd.n[0], fd.n[1], fd.n[2],
          FACE_UV[k]![0] ? u1 : u0, FACE_UV[k]![1] ? v1 : v0, shade);
      }
      // Flip the diagonal so AO gradients don't show a crease.
      pushQuad(bucket, base, ao0 + ao2 < ao1 + ao3);
    }
  }
  return { opaque: BUILDERS[0]!.out(), cutout: BUILDERS[1]!.out(), emissive: BUILDERS[2]!.out() };
}

function tileRect(tile: number, cols: number, tw: number, th: number): [number, number, number, number] {
  const col = tile % cols, row = Math.floor(tile / cols);
  // Canvas row 0 is the top of the texture (flipY) → v = 1 - row*th.
  const u0 = col * tw + UV_INSET, u1 = (col + 1) * tw - UV_INSET;
  const v1 = 1 - row * th - UV_INSET, v0 = 1 - (row + 1) * th + UV_INSET;
  return [u0, v0, u1, v1];
}

function pushVertex(b: Builder, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, shade: number): void {
  const p = b.v * 3, q = b.v * 2;
  b.pos[p] = x; b.pos[p + 1] = y; b.pos[p + 2] = z;
  b.nor[p] = nx; b.nor[p + 1] = ny; b.nor[p + 2] = nz;
  b.col[p] = shade; b.col[p + 1] = shade; b.col[p + 2] = shade;
  b.uv[q] = u; b.uv[q + 1] = v;
  b.v++;
}

function pushQuad(b: Builder, base: number, flip: boolean): void {
  const i = b.i;
  if (!flip) {
    b.idx[i] = base; b.idx[i + 1] = base + 1; b.idx[i + 2] = base + 2;
    b.idx[i + 3] = base; b.idx[i + 4] = base + 2; b.idx[i + 5] = base + 3;
  } else {
    b.idx[i] = base + 1; b.idx[i + 1] = base + 2; b.idx[i + 2] = base + 3;
    b.idx[i + 3] = base + 1; b.idx[i + 4] = base + 3; b.idx[i + 5] = base;
  }
  b.i += 6;
}
