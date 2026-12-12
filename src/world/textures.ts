/** Canvas textures from code-generated pixel patterns (DOM edge). */
import * as THREE from 'three';
import type { ArtLibrary, BlockArt, Pattern } from '../art/types';
import type { BlockId } from '../core/types';
import { BLOCK_IDS, blockToByte } from './blocks-index';
import { FLAG, MeshTables } from './mesher';
import { patternColors, patternSize, patternToRGBA } from './pixels';

export const TILE = 16;

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

export function drawPattern(ctx: CanvasRenderingContext2D, p: Pattern, x: number, y: number, w?: number, h?: number): void {
  const [pw, ph] = patternSize(p);
  const W = w ?? pw, H = h ?? ph;
  const img = ctx.createImageData(W, H);
  img.data.set(patternToRGBA(p, W, H));
  ctx.putImageData(img, x, y);
}

export function pixelTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

const FALLBACK: Pattern = { palette: { m: '#ff00ff', k: '#000000' }, rows: Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => ((x >> 2) + (y >> 2)) % 2 ? 'm' : 'k').join('')) };

export interface BlockAtlas {
  texture: THREE.CanvasTexture;
  tables: MeshTables;
  /** Tile index per block face slot [top, side, bottom]. */
  tiles: Map<BlockId, [number, number, number]>;
  cols: number;
  rows: number;
  /** Particle colors per block (weighted). */
  colors: Map<BlockId, number[]>;
  dispose(): void;
}

export function buildBlockAtlas(art: ArtLibrary): BlockAtlas {
  const unique: Pattern[] = [];
  const indexOf = new Map<Pattern, number>();
  const tileOf = (p: Pattern | undefined): number => {
    const q = p ?? FALLBACK;
    let i = indexOf.get(q);
    if (i === undefined) { i = unique.length; unique.push(q); indexOf.set(q, i); }
    return i;
  };
  const tiles = new Map<BlockId, [number, number, number]>();
  const colors = new Map<BlockId, number[]>();
  for (const id of BLOCK_IDS) {
    const b: BlockArt | undefined = art.blocks[id];
    tiles.set(id, [tileOf(b?.top), tileOf(b?.side), tileOf(b?.bottom)]);
    const cs = patternColors(b?.side ?? FALLBACK).concat(patternColors(b?.top ?? FALLBACK));
    colors.set(id, cs.length ? cs : [0x888888]);
  }
  const cols = 16;
  const rows = Math.max(1, Math.ceil(unique.length / cols));
  const canvas = makeCanvas(cols * TILE, rows * TILE);
  const ctx = canvas.getContext('2d')!;
  unique.forEach((p, i) => drawPattern(ctx, p, (i % cols) * TILE, Math.floor(i / cols) * TILE, TILE, TILE));

  const tables = new MeshTables(cols, rows);
  for (const id of BLOCK_IDS) {
    const b = art.blocks[id];
    let f = 0;
    if (b?.cross) f = FLAG.CROSS | FLAG.CUTOUT;
    else if (b?.transparent) f = FLAG.CUBE | FLAG.CUTOUT;
    else f = FLAG.CUBE | FLAG.OPAQUE;
    if (b?.emissive) f |= FLAG.EMISSIVE;
    tables.define(blockToByte(id), f, tiles.get(id)!);
  }
  const texture = pixelTexture(canvas);
  return { texture, tables, tiles, cols, rows, colors, dispose: () => texture.dispose() };
}

/** UV rect [u0, v0, u1, v1] of an atlas tile (flipY texture). */
export function tileUV(tile: number, cols: number, rows: number): [number, number, number, number] {
  const c = tile % cols, r = Math.floor(tile / cols);
  const e = 0.002;
  return [c / cols + e, 1 - (r + 1) / rows + e, (c + 1) / cols - e, 1 - r / rows - e];
}
