/**
 * UI art as SVG strings / CSS: logo, hearts, robot, portraits, stone button
 * tile, biome background tiles. Pixel art with crispEdges, no text anywhere.
 */
import type { BiomeId, SkinId } from '../core/types';
import type { BossKind, MobKind } from '../app/contracts';
import type { VoxelModel } from './types';
import { BLOCK_ART } from './blocks';
import { MOBS, VILLAGER } from './mobs';
import { BOSSES } from './bosses';
import { avatarModel } from './avatar';
import { cubeRaster } from './icons';
import { Grid, blit, newRaster, outline, patternToRaster, rasterToSvg, shade, stretchPattern, svgWrap, rasterToRects, type Raster } from './kit';

// ───────────── logo & app icon ─────────────

function pencil(r: Raster, ax: number, ay: number, bx: number, by: number, halfW: number): void {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  for (let y = 0; y < r.h; y++) {
    for (let x = 0; x < r.w; x++) {
      const px = x + 0.5 - ax;
      const py = y + 0.5 - ay;
      const t = (px * ux + py * uy) / len;
      const perp = px * -uy + py * ux;
      if (t < 0 || t > 1) continue;
      let w = halfW;
      if (t > 0.8) w = halfW * Math.max(0.12, 1 - (t - 0.8) / 0.2);
      if (Math.abs(perp) > w) continue;
      const side = perp / halfW;
      let c: string;
      if (t < 0.1) c = side < 0 ? '#ff9ab0' : '#e8708f'; // eraser
      else if (t < 0.18) c = side < -0.3 ? '#e4e8ee' : '#9aa3b2'; // ferrule
      else if (t < 0.8) c = side < -0.35 ? '#ffe37a' : side > 0.45 ? '#e0a21f' : '#f6c52f'; // body
      else if (t < 0.93) c = side < 0 ? '#f6dcb0' : '#d9b27e'; // wood
      else c = '#3a3a44'; // graphite tip
      r.px[y * r.w + x] = c;
    }
  }
}

function sparkle(r: Raster, x: number, y: number, c: string): void {
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const px = x + dx;
    const py = y + dy;
    if (px >= 0 && py >= 0 && px < r.w && py < r.h) r.px[py * r.w + px] = c;
  }
}

/** Grass block + pencil + sparkle in an n×n pixel raster. */
export function logoRaster(n: number): Raster {
  const r = newRaster(n, n);
  const cw = Math.round(n * 0.78);
  const cube = outline(cubeRaster(BLOCK_ART.grass, cw), '#2a2118');
  blit(r, cube, 0, Math.round(n * 0.2));
  pencil(r, n * 0.9, n * 0.12, n * 0.5, n * 0.86, Math.max(2.4, n * 0.055));
  sparkle(r, Math.round(n * 0.14), Math.round(n * 0.16), '#fff3a0');
  sparkle(r, Math.round(n * 0.3), Math.round(n * 0.07), '#ffffff');
  return r;
}

/** Transparent logo mark (block + pencil). */
export function logoSvg(): string {
  return rasterToSvg(logoRaster(64));
}

/** Square app icon with sky background; `maskable` keeps everything inside the 80% safe zone. */
export function appIconSvg(maskable: boolean): string {
  const N = 64;
  const bg = newRaster(N, N);
  for (let y = 0; y < N; y++) {
    const c = y < 22 ? '#59b8f2' : y < 40 ? '#7ccaf7' : '#9bd8fa';
    for (let x = 0; x < N; x++) bg.px[y * N + x] = c;
  }
  // dithered band edges
  for (let x = 0; x < N; x++) {
    if (x % 2 === 0) bg.px[22 * N + x] = '#7ccaf7';
    else bg.px[21 * N + x] = '#7ccaf7';
    if (x % 2 === 0) bg.px[40 * N + x] = '#9bd8fa';
    else bg.px[39 * N + x] = '#9bd8fa';
  }
  const cloud = (cx: number, cy: number) => {
    for (const [dx, dy, w] of [[0, 0, 10], [2, -1, 6], [-1, 1, 12]] as const) {
      for (let i = 0; i < w; i++) {
        const x = cx + dx + i;
        const y = cy + dy;
        if (x >= 0 && x < N) bg.px[y * N + x] = '#ffffff';
      }
    }
  };
  cloud(4, 9);
  cloud(46, 52);
  const size = maskable ? 40 : 52;
  const logo = logoRaster(size);
  blit(bg, logo, Math.round((N - size) / 2), Math.round((N - size) / 2));
  return rasterToSvg(bg);
}

// ───────────── hearts ─────────────

const HEART = [
  '..XX.XX..',
  '.XXXXXXX.',
  'XXXXXXXXX',
  'XXXXXXXXX',
  '.XXXXXXX.',
  '..XXXXX..',
  '...XXX...',
  '....X....',
];

export function heartSvg(full: boolean): string {
  const g = new Grid(9, 8);
  g.stamp(0, 0, HEART, { X: full ? 'r' : 'e' });
  if (full) {
    g.px(1, 2, 'h').px(2, 1, 'h').px(3, 1, 'h').px(1, 3, 'h');
    g.px(6, 5, 'd').px(5, 6, 'd').px(7, 4, 'd').px(7, 3, 'd').px(4, 7, 'd').px(6, 6, 'd');
  } else {
    g.px(1, 2, 'f').px(2, 1, 'f');
  }
  const pal: Record<string, string> = full
    ? { r: '#e8353d', h: '#ff9a9f', d: '#a8222c' }
    : { e: '#4a3d4f', f: '#6a5a70' };
  const out = outline(patternToRaster(g.pattern(pal)), full ? '#3a0f14' : '#1f1824');
  return rasterToSvg(out);
}

// ───────────── robot ─────────────

export function robotSvg(mood: 'idle' | 'talk' | 'broken'): string {
  const g = new Grid(20, 20);
  const pal = {
    m: '#b8c4d4', l: '#e4ecf6', d: '#6e7b8f', k: '#2b3340', c: '#4de2ff', w: '#ffffff', y: '#ffd23f', o: '#ff8a3c', r: '#e8353d', g: '#7bff9a',
  };
  // antenna
  g.rect(9, 2, 2, 3, 'd');
  // head
  g.rect(3, 5, 14, 9, 'm').rect(3, 5, 14, 1, 'l').rect(3, 13, 14, 1, 'd').rect(3, 5, 1, 9, 'l').rect(16, 5, 1, 9, 'd');
  // ears
  g.rect(1, 8, 2, 3, 'd').rect(17, 8, 2, 3, 'd');
  // visor
  g.rect(5, 7, 10, 3, 'k');
  // neck + shoulders
  g.rect(8, 14, 4, 2, 'd').rect(4, 16, 12, 3, 'm').rect(4, 16, 12, 1, 'l').rect(4, 18, 12, 1, 'd');
  g.rect(9, 17, 2, 1, 'c');
  if (mood === 'idle') {
    g.rect(2, 0, 0, 0, 'y');
    g.rect(8, 0, 4, 2, 'g').px(9, 0, 'w');
    g.rect(6, 8, 2, 2, 'c').rect(12, 8, 2, 2, 'c').px(6, 8, 'w').px(12, 8, 'w');
    g.rect(7, 11, 6, 1, 'k').rect(6, 10, 1, 1, 'k').rect(13, 10, 1, 1, 'k');
  } else if (mood === 'talk') {
    g.rect(8, 0, 4, 2, 'y').px(9, 0, 'w');
    g.rect(6, 8, 2, 2, 'c').rect(12, 8, 2, 2, 'c').px(6, 8, 'w').px(12, 8, 'w');
    g.rect(7, 10, 6, 3, 'k').rect(8, 11, 4, 1, 'o');
    // sound waves
    g.px(19, 7, 'c').px(19, 11, 'c').px(18, 9, 'c').px(0, 7, 'c').px(0, 11, 'c').px(1, 9, 'c');
    g.px(19, 6, 'c').px(19, 12, 'c').px(0, 6, 'c').px(0, 12, 'c');
  } else {
    // broken: bent antenna with a spark, cracked head, one dead eye, loose bolt
    g.rect(8, 0, 2, 1, 'd').rect(10, 1, 2, 1, 'd').rect(9, 2, 0, 0, 'd');
    g.px(12, 0, 'y').px(11, 0, 'o').px(13, 1, 'y').px(12, 2, 'o');
    g.rect(6, 8, 2, 2, 'c').px(6, 8, 'w');
    g.px(12, 8, 'r').px(13, 9, 'r').px(13, 8, 'r').px(12, 9, 'r');
    g.px(12, 8, 'k').px(13, 9, 'k');
    g.px(7, 11, 'k').px(8, 12, 'k').px(9, 11, 'k').px(10, 12, 'k').px(11, 11, 'k').px(12, 12, 'k');
    // crack
    g.px(14, 5, 'k').px(13, 6, 'k').px(14, 7, 'd');
    g.px(4, 13, 'k').px(5, 12, 'd');
    g.px(1, 14, 'd').px(1, 15, 'd').px(0, 16, 'd');
  }
  return rasterToSvg(outline(patternToRaster(g.pattern(pal)), '#1c2230'));
}

// ───────────── portraits (front view of any voxel model) ─────────────

export function modelRaster(m: VoxelModel): Raster {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of m.parts) {
    minX = Math.min(minX, p.pos[0] - p.size[0] / 2);
    maxX = Math.max(maxX, p.pos[0] + p.size[0] / 2);
    minY = Math.min(minY, p.pos[1] - p.size[1] / 2);
    maxY = Math.max(maxY, p.pos[1] + p.size[1] / 2);
  }
  const w = Math.ceil(maxX - minX);
  const h = Math.ceil(maxY - minY);
  const r = newRaster(w, h);
  const parts = [...m.parts].sort((a, b) => a.pos[2] + a.size[2] / 2 - (b.pos[2] + b.size[2] / 2));
  for (const p of parts) {
    const x0 = Math.round(p.pos[0] - p.size[0] / 2 - minX);
    const x1 = Math.round(p.pos[0] + p.size[0] / 2 - minX);
    const y0 = Math.round(maxY - (p.pos[1] + p.size[1] / 2));
    const y1 = Math.round(maxY - (p.pos[1] - p.size[1] / 2));
    const tile = stretchPattern(p.faces.front ?? p.faces.all, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
    blit(r, tile, x0, y0);
  }
  return r;
}

function portrait(m: VoxelModel): string {
  const r = outline(modelRaster(m));
  // soft ground shadow under the feet
  const sh = newRaster(r.w, r.h + 2);
  blit(sh, r, 0, 0);
  const y = r.h;
  for (let x = 2; x < r.w - 2; x++) sh.px[y * sh.w + x] = 'rgba(0,0,0,0.22)';
  for (let x = 4; x < r.w - 4; x++) sh.px[(y + 1) * sh.w + x] = 'rgba(0,0,0,0.14)';
  return rasterToSvg(sh);
}

const portraitCache = new Map<string, string>();
function cached(key: string, make: () => string): string {
  let s = portraitCache.get(key);
  if (!s) {
    s = make();
    portraitCache.set(key, s);
  }
  return s;
}

export function villagerPortraitSvg(): string {
  return cached('villager', () => portrait(VILLAGER));
}
export function mobPortraitSvg(kind: MobKind): string {
  return cached(`mob:${kind}`, () => portrait(MOBS[kind]));
}
export function bossPortraitSvg(kind: BossKind): string {
  return cached(`boss:${kind}`, () => portrait(BOSSES[kind]));
}
export function skinPreviewSvg(skin: SkinId): string {
  return cached(`skin:${skin}`, () => portrait(avatarModel(skin)));
}

// ───────────── CSS tiles ─────────────

function dataUrl(svg: string): string {
  // single quotes + fully escaped payload: safe inside style="..." attributes and cssText alike
  const enc = encodeURIComponent(svg).replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `url('data:image/svg+xml;charset=utf-8,${enc}')`;
}

/**
 * CSS `background-image` value: a seamless 16×16 stone tile. Use with
 * `background-size: 32px 32px; image-rendering: pixelated;` and add the
 * bevel with `box-shadow: inset 2px 2px 0 …`.
 */
export function stoneButtonBg(): string {
  return dataUrl(rasterToSvg(patternToRaster(BLOCK_ART.stone.top)));
}

const BIOME_TILE: Record<BiomeId, { block: keyof typeof BLOCK_ART; face: 'top' | 'side'; tint: string }> = {
  meadow: { block: 'grass', face: 'top', tint: '#2f5a2a' },
  forest: { block: 'leaves', face: 'top', tint: '#1f4a28' },
  desert: { block: 'sand', face: 'top', tint: '#7a5a2a' },
  mountains: { block: 'snow', face: 'top', tint: '#3a5878' },
  caves: { block: 'stone', face: 'top', tint: '#2a2a33' },
  fire: { block: 'lava-rock', face: 'top', tint: '#3a1a14' },
};

/** Ready-to-use CSS declarations (a dim tiled texture of the biome's ground) for a screen background. */
export function bgPatternCss(biome: BiomeId): string {
  const def = BIOME_TILE[biome] ?? BIOME_TILE.meadow;
  const p = BLOCK_ART[def.block][def.face];
  const raster = stretchPattern(p, 16, 16);
  // darken + tint so UI stays readable on top
  const dim = newRaster(16, 16);
  for (let i = 0; i < raster.px.length; i++) {
    const c = raster.px[i] || def.tint;
    dim.px[i] = mixToward(shade(c, 0.55), def.tint, 0.45);
  }
  const svg = svgWrap(16, 16, rasterToRects(dim));
  return `background-color:${def.tint};background-image:${dataUrl(svg)};background-size:64px 64px;image-rendering:pixelated;`;
}

function mixToward(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('')}`;
}
