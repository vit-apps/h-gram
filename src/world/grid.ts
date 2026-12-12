/** Dense voxel grid of block bytes (see blocks-index.ts). Pure, DOM-free. */
import type { WorldSave } from '../core/types';

export class VoxelGrid {
  readonly data: Uint8Array;
  constructor(readonly sx: number, readonly sy: number, readonly sz: number, data?: Uint8Array) {
    this.data = data ?? new Uint8Array(sx * sy * sz);
  }

  static fromSave(w: WorldSave): VoxelGrid {
    const [sx, sy, sz] = w.size;
    return new VoxelGrid(sx, sy, sz, decodeBlocks(w.blocks, sx * sy * sz));
  }

  toSave(avatar: { x: number; z: number }): WorldSave {
    return { size: [this.sx, this.sy, this.sz], blocks: encodeBlocks(this.data), avatar: { x: avatar.x, z: avatar.z } };
  }

  clone(): VoxelGrid {
    return new VoxelGrid(this.sx, this.sy, this.sz, this.data.slice());
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz;
  }

  index(x: number, y: number, z: number): number {
    return x + z * this.sx + y * this.sx * this.sz;
  }

  /** Out-of-bounds reads are air. */
  get(x: number, y: number, z: number): number {
    if (!this.inBounds(x, y, z)) return 0;
    return this.data[x + z * this.sx + y * this.sx * this.sz]!;
  }

  /** Out-of-bounds writes are ignored. */
  set(x: number, y: number, z: number, b: number): void {
    if (!this.inBounds(x, y, z)) return;
    this.data[x + z * this.sx + y * this.sx * this.sz] = b;
  }

  /** Highest non-air y in the column, or -1. */
  topY(x: number, z: number): number {
    for (let y = this.sy - 1; y >= 0; y--) if (this.get(x, y, z) !== 0) return y;
    return -1;
  }

  count(): number {
    let n = 0;
    for (let i = 0; i < this.data.length; i++) if (this.data[i] !== 0) n++;
    return n;
  }
}

export function encodeBlocks(data: Uint8Array): string {
  let s = '';
  const CHUNK = 0x2000;
  for (let i = 0; i < data.length; i += CHUNK) {
    s += String.fromCharCode.apply(null, Array.from(data.subarray(i, i + CHUNK)));
  }
  return btoa(s);
}

/** Decodes to exactly `length` bytes (corrupt / short input is padded with air). */
export function decodeBlocks(s: string, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let bin = '';
  try { bin = atob(s); } catch { return out; }
  const n = Math.min(length, bin.length);
  for (let i = 0; i < n; i++) out[i] = bin.charCodeAt(i);
  return out;
}
