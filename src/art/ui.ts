/**
 * UI art as SVG strings / CSS: logo, hearts, robot, portraits, stone button
 * tile, biome background tiles. Pixel art with crispEdges, no text anywhere.
 */
import type { AnyBiomeId, IslandId, SkinId } from '../core/types';
import type { BossKind, MobKind } from '../app/contracts';
import type { VoxelModel } from './types';
import { BLOCK_ART, NUMBER_STONE_COLORS, numberStonePattern } from './blocks';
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

const BIOME_TILE: Record<AnyBiomeId, { block: keyof typeof BLOCK_ART; face: 'top' | 'side'; tint: string }> = {
  meadow: { block: 'grass', face: 'top', tint: '#2f5a2a' },
  forest: { block: 'leaves', face: 'top', tint: '#1f4a28' },
  desert: { block: 'sand', face: 'top', tint: '#7a5a2a' },
  mountains: { block: 'snow', face: 'top', tint: '#3a5878' },
  caves: { block: 'stone', face: 'top', tint: '#2a2a33' },
  fire: { block: 'lava-rock', face: 'top', tint: '#3a1a14' },
  // math island: the ground of each biome, dimmed and tinted like the word biomes
  quarry: { block: 'number-stone', face: 'top', tint: '#5a3a22' },
  canyon: { block: 'rock-band', face: 'side', tint: '#5e2a1a' },
  valley: { block: 'rail', face: 'top', tint: '#2c3a2a' },
  towers: { block: 'slate', face: 'top', tint: '#2a3a5a' },
  wells: { block: 'well-stone', face: 'top', tint: '#2a4a5a' },
  // phase 2: the ground of each new biome (falls: wet cascade rock, farm: hay, temple: rune slabs, village: market awning)
  falls: { block: 'cascade-stone', face: 'top', tint: '#2a4a5a' },
  farm: { block: 'hay', face: 'top', tint: '#5a4a22' },
  temple: { block: 'temple-stone', face: 'top', tint: '#2a2840' },
  village: { block: 'market-stall', face: 'top', tint: '#5a3a2a' },
};

/** Ready-to-use CSS declarations (a dim tiled texture of the biome's ground) for a screen background. */
export function bgPatternCss(biome: AnyBiomeId): string {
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

// ───────────── math island UI art ─────────────
//
// Pixel art for the five math games and the island switch. Every raster function is pure and
// returns a colour buffer (crisp, no text); every `*Svg` wraps it and is cached. Numbers are
// engraved as pixel shapes of the shared 3×5 font, never as text.

/** One stone with a carved numeral, 16×16 (no outline: it carries its own bevel). Not 0–9 → a blank stone. */
export function numberStoneRaster(d: number): Raster {
  return patternToRaster(numberStonePattern(d));
}

/** The column game's building block: a number stone showing digit `d`. Not 0–9 → a blank stone. */
export function numberStoneSvg(d: number): string {
  const ok = Number.isInteger(d) && d >= 0 && d <= 9;
  return cached(`stone:${ok ? d : 'blank'}`, () => rasterToSvg(numberStoneRaster(ok ? d : Number.NaN)));
}

const CART_PAL: Record<string, string> = {
  m: '#b4bac6', n: '#8b92a0', i: '#767d8c', j: '#5d6371', k: '#454a55', h: '#d9dde6', w: '#ffffff',
  g: '#f6cf45', G: '#fff0a0', o: '#c99a1a', c: '#2f2f36', p: '#ff9a8a', e: '#2b2433', s: '#7a3b4a',
};

/** The minecart with an ore pile and a friendly face, 28×20 plus a 1px outline. */
export function cartRaster(): Raster {
  const g = new Grid(28, 20);
  // ore heaped above the rim: gold nuggets with a few lumps of coal
  g.rect(6, 1, 16, 2, 'g').rect(8, 0, 5, 1, 'g').rect(15, 0, 4, 1, 'g');
  g.px(9, 0, 'G').px(10, 1, 'G').px(16, 0, 'G').px(18, 1, 'G').px(7, 2, 'o').px(13, 2, 'o').px(20, 2, 'o');
  g.rect(11, 1, 2, 2, 'c').px(11, 1, 'k').rect(19, 0, 2, 2, 'c').px(19, 0, 'k');
  // the box: steel rim, riveted body, darker lower band
  g.rect(0, 3, 28, 2, 'm').rect(0, 3, 28, 1, 'h');
  g.rect(1, 5, 26, 8, 'i').rect(1, 5, 26, 1, 'n').rect(1, 11, 26, 2, 'j');
  g.rect(0, 5, 1, 8, 'n').rect(27, 5, 1, 8, 'j');
  for (const x of [3, 24]) g.px(x, 6, 'h').px(x, 11, 'h');
  g.rect(13, 5, 2, 6, 'n').px(13, 5, 'h');
  // little face on the side: two eyes and a smile
  g.rect(6, 6, 3, 3, 'w').rect(7, 7, 2, 2, 'e').px(7, 7, 'w');
  g.rect(18, 6, 3, 3, 'w').rect(19, 7, 2, 2, 'e').px(19, 7, 'w');
  g.px(5, 9, 'p').px(6, 9, 'p').px(21, 9, 'p').px(22, 9, 'p');
  g.rect(10, 9, 8, 1, 's').px(9, 8, 's').px(18, 8, 's');
  // wheels
  for (const cx of [7, 20]) {
    g.rect(cx - 2, 13, 5, 7, 'k').rect(cx - 3, 14, 7, 5, 'k');
    g.rect(cx - 1, 15, 3, 3, 'm').px(cx, 16, 'k');
  }
  return outline(patternToRaster(g.pattern(CART_PAL)));
}
export function cartSvg(): string {
  return cached('cart', () => rasterToSvg(cartRaster()));
}

const FLOOR_PAL: Record<string, string> = {
  a: '#9c6a38', b: '#8a5a2e', d: '#5e3a1c', m: '#aaa49a', r: '#b4513c', s: '#a14532', t: '#c8654b', j: '#d6c9b2',
  q: '#9fd8ff', Q: '#d9f1ff', y: '#ffe37a',
};

/** One floor of the tower: timber beams above and below, a brick wall and a window. 32×14 plus outline. */
export function towerFloorRaster(): Raster {
  const g = new Grid(32, 14);
  g.rect(0, 0, 32, 14, 'j');
  // brick courses
  for (let row = 0; row < 3; row++) {
    const y = 2 + row * 3;
    const off = row % 2 === 0 ? 0 : 4;
    for (let x0 = off - 8; x0 < 32; x0 += 8) {
      for (let x = x0 + 1; x < x0 + 8; x++) {
        if (x < 0 || x >= 32) continue;
        g.px(x, y, 't').px(x, y + 1, 'r').px(x, y + 2, 's');
      }
    }
  }
  // timber beam above and below, uprights at both ends
  g.rect(0, 0, 32, 1, 'a').rect(0, 1, 32, 1, 'b').rect(0, 12, 32, 1, 'b').rect(0, 13, 32, 1, 'd');
  g.rect(0, 2, 2, 10, 'b').rect(30, 2, 2, 10, 'b').rect(0, 2, 1, 10, 'a').rect(31, 2, 1, 10, 'd');
  g.px(1, 1, 'm').px(30, 1, 'm').px(1, 12, 'm').px(30, 12, 'm');
  // window with a frame, a glint and a sunny curtain
  g.rect(12, 3, 8, 7, 'd').rect(13, 4, 6, 5, 'q').rect(13, 4, 2, 1, 'Q').px(13, 5, 'Q').rect(15, 4, 1, 5, 'd').rect(13, 6, 6, 1, 'd');
  g.rect(16, 7, 3, 2, 'y').px(17, 7, 'Q');
  g.rect(11, 10, 10, 1, 'a').rect(11, 11, 10, 1, 'b');
  return outline(patternToRaster(g.pattern(FLOOR_PAL)));
}
export function towerFloorSvg(): string {
  return cached('floor', () => rasterToSvg(towerFloorRaster()));
}

const PORTAL_PAL: Record<string, string> = {
  a: '#c8643a', b: '#b0542e', c: '#d8c08f', d: '#c0aa80', j: '#7a4a2a', g: '#ffd23f', h: '#fff0a0',
  T: '#6ff0e0', t: '#2bc4c4', u: '#1b7f9a', y: '#ffd23f', w: '#ffffff',
};

/** The island portal: an arch of terracotta and number stones around a swirl of turquoise and gold. 22×32 plus outline. */
export function portalRaster(): Raster {
  const W = 22;
  const H = 32;
  const g = new Grid(W, H);
  const cx = W / 2;
  const topCy = 11;
  const inArch = (x: number, y: number, rad: number, floorY: number): boolean => {
    const dx = x + 0.5 - cx;
    if (Math.abs(dx) > rad || y >= floorY) return false;
    return y + 0.5 >= topCy || dx * dx + (y + 0.5 - topCy) ** 2 <= rad * rad;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!inArch(x, y, 11, H)) continue;
      // stones: alternating terracotta and sandstone blocks, 4×4, with dark joints
      const bx = Math.floor((x + (Math.floor(y / 4) % 2) * 2) / 4);
      const by = Math.floor(y / 4);
      const terra = (bx + by) % 2 === 0;
      const edgeX = (x + (by % 2) * 2) % 4 === 0;
      const edgeY = y % 4 === 0;
      g.px(x, y, edgeX || edgeY ? 'j' : terra ? ((x + y) % 5 === 0 ? 'b' : 'a') : ((x + y) % 5 === 0 ? 'd' : 'c'));
    }
  }
  // threshold slab
  g.rect(0, 28, W, 4, 'c').rect(0, 28, W, 1, 'j').rect(0, 31, W, 1, 'j');
  for (let x = 0; x < W; x += 5) g.px(x, 29, 'd').px(x + 1, 30, 'd');
  // the opening: a spiral of colour around the centre
  const sx = cx;
  const sy = 17;
  for (let y = 0; y < 28; y++) {
    for (let x = 0; x < W; x++) {
      if (!inArch(x, y, 7, 28)) continue;
      const dx = x + 0.5 - sx;
      const dy = y + 0.5 - sy;
      const r = Math.hypot(dx, dy);
      const th = (Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI);
      const v = (th + r / 3.6) % 1;
      g.px(x, y, v < 0.22 ? 'T' : v < 0.5 ? 't' : v < 0.74 ? 'u' : 'y');
    }
  }
  // sparkles in the swirl, placed symmetrically
  for (const [x, y] of [[8, 12], [13, 12], [9, 22], [12, 22], [10, 17], [11, 17]] as const) g.px(x, y, 'w');
  // gold studs on the arch
  for (const [x, y] of [[2, 14], [19, 14], [2, 24], [19, 24], [10, 1], [11, 1]] as const) g.px(x, y, 'g');
  g.px(10, 2, 'h').px(11, 2, 'h');
  return outline(patternToRaster(g.pattern(PORTAL_PAL)));
}
export function portalSvg(): string {
  return cached('portal', () => rasterToSvg(portalRaster()));
}

/** The island switch icons, 32×32: the word island is the logo (block and pencil), the math island a number-stone block. */
export function islandTabRaster(island: IslandId): Raster {
  if (island === 'word') return logoRaster(32);
  const n = 32;
  const r = newRaster(n, n);
  const cw = Math.round(n * 0.78);
  blit(r, outline(cubeRaster(BLOCK_ART['number-stone'], cw), '#2a2118'), 0, Math.round(n * 0.2));
  // a gold plus and a little sparkle where the logo has its pencil and stars
  const put = (x: number, y: number, c: string): void => { if (x >= 0 && y >= 0 && x < n && y < n) r.px[y * n + x] = c; };
  for (const [dx, dy] of [[0, 0], [1, 0], [2, 0], [1, -1], [1, 1], [1, -2], [1, 2], [0, 1], [2, 1]] as const) put(25 + dx, 6 + dy, dx === 1 || dy === 0 ? '#ffd23f' : '#fff3a0');
  sparkle(r, 5, 4, '#fff3a0');
  sparkle(r, 28, 24, '#ffffff');
  return r;
}
export function islandTabSvg(island: IslandId): string {
  return cached(`tab:${island}`, () => rasterToSvg(islandTabRaster(island)));
}

// ───────────── the well (fraction picture) ─────────────

export const WELL_COLORS = {
  water: ['#3d9be9', '#6cbcf5'],
  dry: ['#4a4f5c', '#434855'],
  divider: '#c9d3d6',
  rim: ['#a9b5b8', '#98a5a9', '#bcc7c9', '#7d888c'],
  sparkle: ['#ffffff', '#d6f3ff'],
} as const;

const WELL_SIZE = 36;
const WELL_R_IN = 13.5;
const WELL_R_OUT = 17.6;
const WELL_MAX_PARTS = 16;

/** Clamp a well to 1..16 parts and 0..parts filled; NaN counts as 1 part, nothing filled. */
function normWell(parts: number, filled: number): [number, number] {
  const n = Number.isNaN(parts) ? 1 : Math.min(WELL_MAX_PARTS, Math.max(1, Math.floor(parts)));
  const k = Number.isNaN(filled) ? 0 : Math.min(n, Math.max(0, Math.floor(filled)));
  return [n, k];
}

/**
 * A round well seen from above, cut into `parts` equal sectors; the first `filled` sectors,
 * clockwise from twelve o'clock, hold water. Out-of-range input is clamped, never thrown.
 * A full well sparkles. 36×36 plus outline.
 */
export function wellRaster(parts: number, filled: number): Raster {
  const [n, k] = normWell(parts, filled);
  const r = newRaster(WELL_SIZE, WELL_SIZE);
  const c = WELL_SIZE / 2;
  const sector = (2 * Math.PI) / n;
  // a stone post in the middle; thicker when many thin sectors meet there
  const hub = n > 6 ? 4 : 2.2;
  for (let y = 0; y < WELL_SIZE; y++) {
    for (let x = 0; x < WELL_SIZE; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const rad = Math.hypot(dx, dy);
      let col = '';
      if (rad > WELL_R_OUT) continue;
      if (rad > WELL_R_IN) {
        // cobbled rim, lit from the top left
        const lit = (-dx - dy) / (2 * WELL_R_OUT);
        const h = (x * 7 + y * 13 + (x >> 1) * 5 + (y >> 1)) % 5;
        col = lit > 0.35 ? WELL_COLORS.rim[2] : lit < -0.35 ? WELL_COLORS.rim[3] : h === 0 ? WELL_COLORS.rim[1] : WELL_COLORS.rim[0];
      } else {
        const th = (Math.atan2(dx, -dy) + 2 * Math.PI) % (2 * Math.PI);
        const idx = Math.floor(th / sector) % n;
        const nearest = Math.round(th / sector);
        const perp = rad * Math.sin(Math.abs(th - nearest * sector));
        const ripple = (x * 3 + y * 7) % 11 < 2;
        if (n > 1 && rad > hub && perp < 0.55) col = WELL_COLORS.divider;
        else if (rad <= hub && n > 1) col = WELL_COLORS.rim[0];
        else col = idx < k ? WELL_COLORS.water[ripple ? 1 : 0] : WELL_COLORS.dry[ripple ? 1 : 0];
      }
      r.px[y * WELL_SIZE + x] = col;
    }
  }
  if (k === n) {
    // a full well sparkles
    for (const [x, y, w] of [[12, 12, 0], [24, 10, 1], [10, 24, 1], [25, 25, 0]] as const) {
      const spark = WELL_COLORS.sparkle;
      for (const [ddx, ddy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const px = x + ddx;
        const py = y + ddy;
        const here = r.px[py * WELL_SIZE + px] ?? '';
        if (here === WELL_COLORS.water[0] || here === WELL_COLORS.water[1]) r.px[py * WELL_SIZE + px] = spark[ddx === 0 && ddy === 0 ? 0 : w];
      }
    }
  }
  return outline(r);
}
export function wellSvg(parts: number, filled: number): string {
  const [n, k] = normWell(parts, filled);
  return cached(`well:${n}:${k}`, () => rasterToSvg(wellRaster(n, k)));
}

// ───────────── the fuse (timer, no numbers) ─────────────

export const FUSE_STEPS = 24;
export const FUSE_COLORS = {
  rope: ['#e8d9a8', '#cbb77c'],
  ash: ['#5b5560', '#443f4a'],
  spark: ['#fff7c0', '#ffd23f', '#ff9d1c'],
} as const;

const FUSE_PAL: Record<string, string> = {
  r: FUSE_COLORS.rope[0], R: FUSE_COLORS.rope[1], x: FUSE_COLORS.ash[0], X: FUSE_COLORS.ash[1],
  w: FUSE_COLORS.spark[0], y: FUSE_COLORS.spark[1], o: FUSE_COLORS.spark[2],
  a: '#a06b3a', b: '#8a5a2e', c: '#b9824a', d: '#5e3a1c', m: '#8e8898', n: '#6e6a74',
};
const FUSE_X0 = 4;
const FUSE_LEN = 48;

/**
 * The burning fuse, 64×10 plus outline. `progress` is the burnt share, 0 = just lit, 1 = burnt out
 * (the same fraction the fuse model reports); it is clamped and rounded to FUSE_STEPS steps.
 * The rope runs left to right into a small powder keg; flip it with CSS for a right-to-left layout.
 */
export function fuseRaster(progress: number): Raster {
  const p = Number.isNaN(progress) ? 0 : Math.min(1, Math.max(0, progress));
  const burnt = Math.round(p * FUSE_STEPS) * (FUSE_LEN / FUSE_STEPS);
  const g = new Grid(64, 10);
  // the keg: wooden staves, two iron hoops, a friendly lighter-wood lid
  const kx = FUSE_X0 + FUSE_LEN;
  g.rect(kx, 0, 12, 10, 'a').rect(kx, 0, 12, 1, 'c').rect(kx, 9, 12, 1, 'd');
  for (const x of [kx + 3, kx + 7]) g.rect(x, 1, 1, 8, 'b');
  g.rect(kx, 2, 12, 1, 'm').rect(kx, 7, 12, 1, 'm').px(kx + 1, 2, 'n').px(kx + 10, 7, 'n');
  g.rect(kx + 1, 3, 2, 3, 'c').px(kx + 1, 3, 'c');
  // the rope: alternating twists; ash behind the flame, rope ahead of it
  for (let i = 0; i < FUSE_LEN; i++) {
    const x = FUSE_X0 + i;
    if (i < burnt) g.px(x, 4, (i + 1) % 2 ? 'x' : 'X').px(x, 5, i % 2 ? 'x' : 'X');
    else g.px(x, 4, i % 2 ? 'r' : 'R').px(x, 5, i % 2 ? 'R' : 'r');
  }
  if (burnt < FUSE_LEN) {
    const sx = FUSE_X0 + burnt;
    g.rect(sx, 4, 2, 2, 'w');
    g.px(sx - 1, 3, 'o').px(sx + 1, 3, 'y').px(sx, 2, 'y').px(sx + 1, 6, 'o').px(sx - 1, 6, 'y').px(sx, 7, 'o').px(sx - 2, 5, 'o');
  }
  return outline(patternToRaster(g.pattern(FUSE_PAL)));
}
export function fuseSvg(progress: number): string {
  const p = Number.isNaN(progress) ? 0 : Math.min(1, Math.max(0, progress));
  const step = Math.round(p * FUSE_STEPS);
  return cached(`fuse:${step}`, () => rasterToSvg(fuseRaster(step / FUSE_STEPS)));
}
