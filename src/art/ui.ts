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
import { Grid, blit, mix, newRaster, outline, patternToRaster, rasterToSvg, shade, stretchPattern, svgWrap, rasterToRects, type Raster } from './kit';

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

// ───────────── special events: chest, map, lock, trader, clue sign ─────────────

const EVENT_PAL: Record<string, string> = {
  k: '#2a2118', // outline / dark
  a: '#b07a45', // wood
  b: '#8a5a2e', // wood shade
  c: '#c8915a', // wood light
  d: '#6b4a2c', // bands
  m: '#8a8d96', // metal
  l: '#c4c8d0', // metal light
  g: '#ffd23f', // gold
  h: '#fff3a0', // gold highlight
  o: '#c9961a', // gold shade
  w: '#ffffff',
  y: '#ffe37a', // glow
  e: '#3ddc84', // emerald
  r: '#e8353d', // red
  p: '#f3e2b0', // parchment
  q: '#d9b872', // parchment edge
  s: '#f0c08a', // skin
  t: '#2f9e9b', // teal cloak
  u: '#1f6f6e', // teal shade
  v: '#6a4fb0', // hat purple
  x: '#e0903a', // moustache
  n: '#9a5a5a', // cheek
  G: '#7bb35a', // map land
  B: '#59b8f2', // map water
  S: '#a9aeb8', // map rock
};

function eventSvg(g: Grid, border = '#2a2118'): string {
  return rasterToSvg(outline(patternToRaster(g.pattern(EVENT_PAL)), border));
}

/** Block-style treasure chest, 24×22 closed, 24×30 open (with glow and loot). */
export function chestSvg(open: boolean): string {
  return cached(`chest:${open}`, () => {
    if (!open) {
      const g = new Grid(22, 20);
      g.rect(1, 0, 20, 1, 'a').rect(0, 1, 22, 7, 'a').rect(1, 1, 20, 1, 'c').rect(0, 7, 22, 1, 'b');
      g.rect(0, 8, 22, 12, 'a').rect(0, 8, 22, 1, 'd').rect(1, 9, 20, 1, 'b').rect(0, 18, 22, 2, 'b');
      g.px(7, 12, 'b').px(7, 13, 'b').px(14, 15, 'b').px(14, 16, 'b').px(5, 4, 'c').px(16, 4, 'c').px(11, 3, 'b');
      // iron bands with studs
      for (const x of [2, 17]) {
        g.rect(x, 0, 3, 20, 'd').rect(x + 1, 0, 1, 20, 'm').px(x + 1, 3, 'l').px(x + 1, 13, 'l');
      }
      // gold latch
      g.rect(8, 6, 6, 6, 'o').rect(9, 6, 4, 5, 'g').rect(9, 6, 4, 1, 'h').px(10, 8, 'k').px(11, 8, 'k').px(10, 9, 'k').px(11, 9, 'k').px(10, 10, 'k').px(11, 10, 'k');
      return eventSvg(g);
    }
    const g = new Grid(22, 28);
    // glow beams and sparkles rising out of the chest
    g.rect(10, 0, 2, 3, 'w').rect(9, 3, 4, 3, 'y').rect(8, 6, 6, 2, 'y');
    g.px(4, 3, 'h').px(3, 4, 'h').px(5, 4, 'h').px(4, 5, 'h').px(17, 1, 'h').px(16, 2, 'h').px(18, 2, 'h').px(17, 3, 'h');
    g.px(2, 9, 'y').px(19, 8, 'y').px(6, 1, 'w').px(20, 6, 'w');
    // lid standing open at the back
    g.rect(3, 7, 16, 8, 'a').frame(3, 7, 16, 8, 'd').rect(4, 8, 14, 6, 'b').rect(4, 8, 14, 1, 'd');
    g.rect(5, 7, 2, 8, 'd').rect(15, 7, 2, 8, 'd');
    // body
    g.rect(0, 15, 22, 13, 'a').rect(0, 15, 22, 2, 'd').rect(1, 17, 20, 1, 'b').rect(0, 26, 22, 2, 'b');
    for (const x of [2, 17]) g.rect(x, 15, 3, 13, 'd').rect(x + 1, 15, 1, 13, 'm');
    g.px(8, 20, 'b').px(8, 21, 'b').px(13, 22, 'b').px(13, 23, 'b');
    // loot heaped over the rim
    g.rect(5, 12, 12, 1, 'g').rect(3, 13, 16, 3, 'g').rect(6, 12, 3, 1, 'h').px(4, 13, 'h').px(13, 13, 'h');
    g.px(7, 14, 'o').px(11, 15, 'o').px(16, 14, 'o').px(5, 15, 'o');
    g.rect(9, 10, 3, 3, 'e').px(9, 10, 'h').px(10, 11, 'w').rect(14, 11, 2, 2, 'e').px(14, 11, 'h');
    // latch
    g.rect(9, 19, 4, 4, 'o').rect(10, 19, 2, 3, 'g').px(10, 20, 'k').px(11, 20, 'k');
    return eventSvg(g);
  });
}

const MAP_ROWS = 26;
/** Parchment treasure map with a red X, a lake, hills and a dotted trail. */
export function treasureMapSvg(): string {
  return cached('map', () => {
    const g = new Grid(32, MAP_ROWS);
    // paper with torn corners
    g.rect(2, 1, 28, MAP_ROWS - 2, 'p').rect(3, 0, 26, 1, 'p').rect(3, MAP_ROWS - 1, 26, 1, 'p');
    g.px(2, 1, '.').px(29, 1, '.').px(2, MAP_ROWS - 2, '.').px(29, MAP_ROWS - 2, '.').px(10, MAP_ROWS - 2, 'q').px(11, MAP_ROWS - 2, 'q').px(22, 1, 'q').px(23, 1, 'q');
    g.rect(2, 3, 1, MAP_ROWS - 6, 'q').rect(29, 3, 1, MAP_ROWS - 6, 'q').rect(5, MAP_ROWS - 2, 20, 1, 'q').rect(5, 1, 14, 1, 'q');
    // rolled ends
    g.rect(0, 2, 3, MAP_ROWS - 4, 'c').rect(0, 2, 1, MAP_ROWS - 4, 'a').rect(29, 2, 3, MAP_ROWS - 4, 'c').rect(31, 2, 1, MAP_ROWS - 4, 'a');
    g.rect(1, 2, 1, MAP_ROWS - 4, 'h').rect(30, 2, 1, MAP_ROWS - 4, 'h');
    // land, lake, hills
    g.rect(6, 15, 9, 6, 'G').rect(7, 14, 6, 1, 'G').rect(5, 17, 1, 3, 'G');
    g.rect(17, 14, 8, 5, 'B').rect(18, 13, 6, 1, 'B').rect(19, 19, 4, 1, 'B').px(19, 15, 'w').px(20, 15, 'w');
    g.rect(5, 4, 7, 1, 'S').rect(4, 5, 9, 2, 'S').rect(3, 7, 11, 1, 'S').px(8, 3, 'S').px(7, 4, 'w').px(8, 4, 'w').px(9, 4, 'w');
    g.rect(9, 17, 1, 2, 'b').rect(8, 15, 3, 2, 'u').px(9, 14, 'u');
    // dotted trail from the hills to the X
    for (const [x, y] of [[13, 9], [15, 10], [17, 10], [19, 9], [20, 8], [21, 7], [22, 6]] as const) g.px(x, y, 'd');
    // red X
    for (let i = 0; i < 6; i++) {
      g.px(21 + i, 3 + i, 'r').px(26 - i, 3 + i, 'r').px(22 + i, 3 + i, 'r').px(25 - i, 3 + i, 'r');
    }
    return eventSvg(g);
  });
}

/** Golden padlock with three code reels (no digits, only pips) and a keyhole. */
export function lockSvg(): string {
  return cached('lock', () => {
    const g = new Grid(20, 24);
    // shackle
    g.rect(5, 0, 10, 2, 'm').rect(4, 1, 3, 9, 'm').rect(13, 1, 3, 9, 'm').rect(5, 0, 10, 1, 'l').px(4, 2, 'l').px(4, 3, 'l');
    g.rect(7, 2, 6, 8, '.');
    // body
    g.rect(0, 9, 20, 15, 'g').rect(0, 9, 20, 1, 'h').rect(0, 9, 1, 15, 'h').rect(19, 10, 1, 14, 'o').rect(1, 22, 19, 2, 'o');
    // code reels
    for (const x of [2, 8, 14]) {
      g.rect(x, 12, 4, 6, 'k').rect(x + 1, 13, 2, 4, 'p').px(x + 1, 14, 'r').px(x + 2, 15, 'k');
    }
    // keyhole
    g.rect(9, 19, 2, 2, 'k').px(9, 21, 'k').px(10, 21, 'k').px(8, 22, 'k').px(11, 22, 'k');
    return eventSvg(g);
  });
}

/** The wandering trader: hat, big moustache, loaded backpack, lantern in hand. */
export function traderPortraitSvg(): string {
  return cached('trader', () => {
    const g = new Grid(26, 32);
    // backpack behind the shoulders with a red bedroll on top and a hanging pot
    g.rect(1, 9, 24, 18, 'b').rect(1, 9, 24, 2, 'a').rect(0, 5, 26, 4, 'r').rect(0, 5, 26, 1, 'n').rect(4, 5, 1, 4, 'k').rect(21, 5, 1, 4, 'k');
    g.rect(1, 20, 4, 6, 'd').rect(21, 20, 4, 6, 'd').px(2, 22, 'g').px(22, 22, 'g');
    g.rect(0, 14, 2, 4, 'm').px(0, 14, 'l');
    // cloak, belt, boots
    g.rect(6, 18, 14, 12, 't').rect(6, 18, 14, 1, 'u').rect(6, 25, 14, 2, 'd').rect(12, 25, 2, 2, 'g').rect(6, 28, 14, 2, 'u');
    g.rect(7, 30, 5, 2, 'k').rect(14, 30, 5, 2, 'k');
    // arms and lantern
    g.rect(4, 19, 3, 8, 't').rect(19, 19, 3, 6, 't').rect(4, 26, 3, 2, 's').rect(19, 25, 3, 2, 's');
    g.rect(21, 25, 4, 5, 'd').rect(22, 26, 2, 3, 'y').px(22, 26, 'w').rect(22, 24, 2, 1, 'd');
    // head
    g.rect(8, 8, 10, 10, 's').rect(7, 12, 1, 4, 's').rect(18, 12, 1, 4, 's');
    g.rect(10, 11, 2, 2, 'k').rect(15, 11, 2, 2, 'k').px(10, 11, 'w').px(15, 11, 'w');
    g.px(9, 13, 'n').px(17, 13, 'n');
    g.rect(9, 14, 8, 2, 'x').rect(8, 15, 1, 2, 'x').rect(17, 15, 1, 2, 'x').rect(12, 16, 2, 1, 'k');
    g.rect(10, 17, 6, 1, 'x');
    // purple hat with gold band and a feather
    g.rect(5, 7, 16, 2, 'v').rect(8, 1, 10, 7, 'v').rect(8, 6, 10, 1, 'g').rect(8, 1, 10, 1, 'v').px(9, 2, 'v');
    g.rect(14, 2, 1, 3, 'w').rect(15, 0, 1, 2, 'w').px(16, 1, 'w');
    g.px(6, 8, 'k').px(19, 8, 'k');
    return eventSvg(g);
  });
}

/**
 * CSS `background-image` value for the clue sign: a seamless 16×16 parchment
 * tile with faint grain (keeps dark text readable). Use with
 * `background-size: 32px 32px; image-rendering: pixelated;`; the block edge
 * and the pixel shadow come from `border` and `box-shadow`.
 */
export function clueSignBg(): string {
  const g = new Grid(16, 16, 'p');
  for (const [x, y, w] of [[1, 2, 5], [9, 5, 6], [3, 9, 7], [11, 12, 4], [0, 14, 3], [7, 0, 4]] as const) g.rect(x, y, w, 1, 'q');
  for (const [x, y] of [[8, 2], [13, 8], [2, 5], [6, 12], [14, 1], [4, 15]] as const) g.px(x, y, 'h');
  const pal = { p: EVENT_PAL.p!, q: mix(EVENT_PAL.p!, EVENT_PAL.q!, 0.55), h: mix(EVENT_PAL.p!, '#ffffff', 0.5) };
  return dataUrl(rasterToSvg(patternToRaster(g.pattern(pal))));
}
