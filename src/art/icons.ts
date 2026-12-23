/**
 * Inventory and recipe icons as self-contained pixel SVG strings
 * (crispEdges, no text). Block icons are little isometric cubes sampled
 * straight from the block textures, so art and icons can never drift apart.
 */
import type { CitadelStation, CitadelTier, CraftId, InventoryId, MaterialId } from '../core/types';
import type { BlockArt } from './types';
import { BLOCK_ART } from './blocks';
import { Grid, blit, mix, newRaster, outline, patternToRaster, rasterToRects, rasterToSvg, shade, svgWrap, type Raster } from './kit';

type Pal = Record<string, string>;

// ───────────── isometric cube ─────────────

/** Isometric cube sampled from a block's top/side textures. `W` is the output size in pixels (32 for icons). */
export function cubeRaster(b: BlockArt, W = 32): Raster {
  const k = W / 32;
  const r = newRaster(W, W);
  const top = patternToRaster(b.top);
  const side = patternToRaster(b.side);
  const sample = (t: Raster, u: number, v: number): string => {
    const x = Math.min(15, Math.max(0, Math.floor(u * 16)));
    const y = Math.min(15, Math.max(0, Math.floor(v * 16)));
    return t.px[y * 16 + x] ?? '';
  };
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const px = (x + 0.5) / k;
      const py = (y + 0.5) / k;
      // top rhombus: apex (16,2), edges (14,7) and (-14,7)
      const dx = px - 16;
      const dy = py - 2;
      const u = (dx / 14 + dy / 7) / 2;
      const v = (dy / 7 - dx / 14) / 2;
      let c = '';
      if (u >= 0 && u < 1 && v >= 0 && v < 1) {
        c = sample(top, u, v);
      } else if (px >= 2 && px < 16) {
        // left face: origin (2,9)
        const lu = (px - 2) / 14;
        const lv = (py - 9 - 7 * lu) / 14;
        if (lv >= 0 && lv < 1) {
          const s = sample(side, lu, lv);
          c = s ? shade(s, 0.82) : '';
        }
      } else if (px >= 16 && px < 30) {
        // right face: origin (16,16)
        const ru = (px - 16) / 14;
        const rv = (py - 16 + 7 * ru) / 14;
        if (rv >= 0 && rv < 1) {
          const s = sample(side, ru, rv);
          c = s ? shade(s, 0.62) : '';
        }
      }
      r.px[y * W + x] = c;
    }
  }
  return r;
}

function flatRaster(b: BlockArt, useTop: boolean): Raster {
  return patternToRaster(useTop ? b.top : b.side);
}

// ───────────── hand-drawn items ─────────────

function line(g: Grid, x0: number, y0: number, x1: number, y1: number, c: string, thick = 1): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) {
    const t = n === 0 ? 0 : i / n;
    const x = Math.round(x0 + (x1 - x0) * t);
    const y = Math.round(y0 + (y1 - y0) * t);
    g.px(x, y, c);
    if (thick > 1) g.px(x + 1, y, c);
  }
}

function gridRaster(g: Grid, pal: Pal): Raster {
  return patternToRaster(g.pattern(pal));
}

function ingot(main: string, light: string, dark: string): Raster {
  const g = new Grid(16, 16);
  const pal: Pal = { m: main, l: light, d: dark, w: '#ffffff' };
  g.rect(2, 7, 10, 5, 'm').rect(2, 7, 10, 1, 'l').rect(2, 11, 10, 1, 'd').rect(2, 8, 1, 3, 'l');
  for (let y = 4; y < 7; y++) g.rect(2 + (7 - y), y, 10, 1, 'l');
  for (let i = 0; i < 3; i++) for (let y = 7 - (i + 1); y < 12 - (i + 1); y++) g.px(12 + i, y, 'd');
  g.px(4, 8, 'w').px(5, 8, 'w').px(6, 5, 'w');
  return gridRaster(g, pal);
}

function gem(art: string[], pal: Pal): Raster {
  const g = new Grid(16, 16);
  g.stamp(0, 2, art);
  return gridRaster(g, pal);
}

const DIAMOND_ART = [
  '....wwwwwwww....',
  '...wmmwwwwmmd...',
  '..wmmmwwwwmmmd..',
  '..wwwwwwwwwwdd..',
  '...mmmmwwdddd...',
  '....mmmwwddd....',
  '.....mmwwdd.....',
  '......mwwd......',
  '.......wd.......',
];
const EMERALD_ART = [
  '.....wwwwww.....',
  '....wmmmmmmd....',
  '...wmmwwwwmmd...',
  '...wmwmmmmwmd...',
  '...wmwmmmmwmd...',
  '...wmmwwwwmmd...',
  '....wmmmmmmd....',
  '.....dddddd.....',
];

function coal(): Raster {
  const g = new Grid(16, 16);
  g.stamp(0, 3, [
    '.....dddd.......',
    '...ddddddddd....',
    '..dlldddddddd...',
    '.dllddddddddmd..',
    '.dlddddddddddd..',
    '.dddddmddddddd..',
    '.ddddddddddldd..',
    '..dddddddddddd..',
    '..ddddddddddd...',
    '....dddddddd....',
  ]);
  g.px(5, 6, 'w').px(11, 8, 'w');
  return gridRaster(g, { d: '#2f2f34', l: '#5c5c66', m: '#44444c', w: '#8a8a96' });
}

function stick(): Raster {
  const g = new Grid(16, 16);
  line(g, 3, 13, 12, 4, 'b', 2);
  line(g, 4, 13, 13, 4, 'd');
  line(g, 3, 12, 11, 4, 'l');
  g.px(12, 3, 'b').px(13, 3, 'l').px(2, 14, 'd').px(3, 14, 'b');
  g.px(7, 9, 'd').px(8, 8, 'd').px(6, 10, 'l');
  return gridRaster(g, { b: '#8a5d3a', d: '#6b4a2c', l: '#b58650' });
}

function stringItem(): Raster {
  const g = new Grid(16, 16);
  for (let t = 0; t < 12; t++) {
    const x = 2 + t;
    const y = 11 - Math.round(3 * Math.sin(t * 0.75));
    g.px(x, y, 's').px(x, y + 1, 'h');
  }
  // a loose loop at the end
  for (let a = 0; a < 24; a++) {
    const th = (a / 24) * Math.PI * 2;
    g.px(Math.round(11 + 3 * Math.cos(th)), Math.round(5 + 2.5 * Math.sin(th)), 's');
  }
  g.px(3, 12, 'h').px(2, 11, 's').px(13, 10, 'h');
  return gridRaster(g, { s: '#f7f2e6', h: '#cfc8b4' });
}

function apple(gold: boolean): Raster {
  const g = new Grid(16, 16);
  const pal: Pal = gold
    ? { r: '#f6d24a', h: '#fff2a8', d: '#c99a1a', b: '#6b4a2c', g: '#4e9a35', w: '#ffffff' }
    : { r: '#d9453b', h: '#ff8a7a', d: '#a82f28', b: '#6b4a2c', g: '#4e9a35', w: '#ffffff' };
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const dx = (x + 0.5 - 8) / 6;
      const dy = (y + 0.5 - 9.3) / 5.6;
      // slight dimple on top
      const d2 = dx * dx + dy * dy - (y < 5 ? 0.12 * Math.max(0, 1 - Math.abs(x - 7.5) / 2) : 0);
      if (d2 < 1) g.px(x, y, d2 > 0.62 && x > 8 ? 'd' : y > 12 ? 'd' : 'r');
    }
  }
  g.rect(4, 6, 2, 1, 'h').px(4, 7, 'h').px(5, 5, 'h').px(6, 5, 'h');
  g.rect(8, 2, 1, 3, 'b');
  g.rect(9, 2, 3, 1, 'g').rect(10, 3, 2, 1, 'g').px(9, 3, 'g');
  if (gold) g.px(11, 7, 'w').px(12, 8, 'w').px(3, 10, 'w');
  return gridRaster(g, pal);
}

function sword(): Raster {
  const g = new Grid(16, 16);
  line(g, 6, 10, 13, 3, 'm', 2);
  line(g, 7, 10, 14, 3, 'd');
  line(g, 6, 9, 12, 3, 'l');
  g.px(14, 2, 'l').px(13, 2, 'm');
  // crossguard and grip
  line(g, 3, 8, 7, 12, 'g', 2);
  line(g, 4, 9, 8, 13, 'h');
  line(g, 2, 14, 5, 11, 'b', 1);
  line(g, 3, 14, 6, 11, 'n');
  g.px(1, 15, 'g').px(2, 15, 'g').px(1, 14, 'g');
  return gridRaster(g, { m: '#c4cad6', d: '#8e96a6', l: '#f0f3f8', g: '#f2c94c', h: '#c99a1a', b: '#8a5d3a', n: '#6b4a2c' });
}

function pickaxe(): Raster {
  const g = new Grid(16, 16);
  line(g, 3, 14, 8, 4, 'b', 2);
  line(g, 4, 14, 9, 4, 'n');
  const head: Array<[number, number]> = [[1, 7], [2, 5], [3, 4], [5, 3], [7, 2], [9, 2], [11, 3], [12, 4], [13, 6], [14, 8]];
  for (let i = 0; i < head.length - 1; i++) {
    const [x0, y0] = head[i]!;
    const [x1, y1] = head[i + 1]!;
    line(g, x0, y0, x1, y1, 'm');
    line(g, x0, y0 + 1, x1, y1 + 1, 'm');
  }
  for (let i = 0; i < head.length - 1; i++) {
    const [x0, y0] = head[i]!;
    const [x1, y1] = head[i + 1]!;
    line(g, x0, y0 - 1 < 0 ? 0 : y0, x1, y1, 'l');
  }
  g.px(1, 8, 'd').px(14, 9, 'd').px(2, 7, 'd').px(13, 8, 'd');
  return gridRaster(g, { m: '#aab2c2', d: '#6e7688', l: '#dde2ec', b: '#8a5d3a', n: '#6b4a2c' });
}

function shield(): Raster {
  const g = new Grid(16, 16);
  const half = (y: number): number => (y < 9 ? 6 : Math.max(0, 6 - Math.floor((y - 8) * 1.1)));
  for (let y = 1; y <= 14; y++) {
    const hw = half(y);
    if (y > 8 && hw <= 0) continue;
    for (let x = 8 - hw; x < 8 + hw; x++) g.px(x, y, x < 8 ? 'u' : 'v');
  }
  // gold rim
  const filled = (x: number, y: number): boolean => g.get(x, y) !== '.';
  const rim: Array<[number, number]> = [];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (filled(x, y) && (!filled(x - 1, y) || !filled(x + 1, y) || !filled(x, y - 1) || !filled(x, y + 1))) rim.push([x, y]);
  for (const [x, y] of rim) g.px(x, y, 'g');
  // emblem: a gold cross
  g.rect(7, 3, 2, 9, 'g').rect(4, 5, 8, 2, 'g');
  g.rect(7, 3, 1, 9, 'h').px(4, 5, 'h');
  g.px(3, 3, 'w').px(4, 3, 'w');
  return gridRaster(g, { u: '#3f6fb5', v: '#2f5594', g: '#f2c94c', h: '#ffe98a', w: '#ffffff' });
}

const ITEMS: Record<MaterialId | 'sword' | 'pickaxe' | 'shield', () => Raster> = {
  stick,
  coal,
  iron: () => ingot('#cfd2d8', '#f0f1f4', '#8e919b'),
  gold: () => ingot('#f6cf45', '#ffe98a', '#c99a1a'),
  diamond: () => gem(DIAMOND_ART, { w: '#e8fffe', m: '#4fdcd6', d: '#259ab8' }),
  emerald: () => gem(EMERALD_ART, { w: '#d6ffe4', m: '#3fc46b', d: '#1f7a45' }),
  string: stringItem,
  apple: () => apple(false),
  'golden-apple': () => apple(true),
  sword,
  pickaxe,
  shield,
};

// ───────────── public API ─────────────

const cache = new Map<string, string>();

function rasterFor(id: string): Raster {
  const b = (BLOCK_ART as Record<string, BlockArt | undefined>)[id];
  if (b) {
    if (b.cross) return outline(flatRaster(b, true));
    if (id === 'door') return outline(flatRaster(b, false));
    return outline(cubeRaster(b), mix('#2a2118', '#000000', 0.3));
  }
  const item = (ITEMS as Record<string, (() => Raster) | undefined>)[id];
  if (item) return outline(item());
  // unknown id: a plain grey cube so the UI never breaks
  return outline(cubeRaster(BLOCK_ART.stone));
}

export function iconSvg(id: InventoryId | CraftId): string {
  let s = cache.get(id);
  if (!s) {
    s = rasterToSvg(rasterFor(id));
    cache.set(id, s);
  }
  return s;
}

/** The 16×16 hand-drawn sprite of a non-block item (undefined for blocks). Used by drop art. */
export function itemRaster(id: string): Raster | undefined {
  return (ITEMS as Record<string, (() => Raster) | undefined>)[id]?.();
}

// ───────────── explore UI: ring buttons, tap hint, disabled state ─────────────

function cachedSvg(key: string, make: () => string): string {
  let s = cache.get(key);
  if (!s) {
    s = make();
    cache.set(key, s);
  }
  return s;
}

/** A 4-point star, 1px arms (3×3) or 2px arms (5×5). */
function star(r: Raster, cx: number, cy: number, big: boolean, core = '#ffffff', tip = '#ffe98a'): void {
  const put = (x: number, y: number, c: string): void => {
    if (x >= 0 && y >= 0 && x < r.w && y < r.h) r.px[y * r.w + x] = c;
  };
  put(cx, cy, core);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) put(cx + dx, cy + dy, big ? core : tip);
  if (big) for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]] as const) put(cx + dx, cy + dy, tip);
}

/**
 * The ⛏ ring button icon: the pickaxe sprite on a 22×22 canvas. With `sparkling`
 * (an ore spot) two gold stars twinkle around it.
 */
export function ringPickaxeSvg(sparkling: boolean): string {
  return cachedSvg(`ring-pick:${sparkling}`, () => {
    const r = newRaster(22, 22);
    blit(r, outline(pickaxe()), 2, 3);
    if (sparkling) {
      star(r, 17, 4, true);
      star(r, 4, 18, false);
    }
    return rasterToSvg(r);
  });
}

/**
 * Frame for the 🧱 ring button: a chunky stone slot, 22×22, with a 16×16 empty
 * middle where the selected block's icon sits (compose it on top).
 */
export function blockSlotFrameSvg(): string {
  return cachedSvg('block-slot', () => {
    const r = newRaster(22, 22);
    const dark = '#2a2118';
    const lit = '#b7b3ac';
    const mid = '#8e8c88';
    const shadow = '#5f5d5a';
    for (let y = 0; y < 22; y++) {
      for (let x = 0; x < 22; x++) {
        const edge = Math.min(x, y, 21 - x, 21 - y);
        if (edge > 2) continue;
        const corner = (x < 2 || x > 19) && (y < 2 || y > 19);
        if (corner && edge === 0) continue;
        let c: string;
        if (edge === 0) c = dark;
        else if (edge === 1) c = x + y < 21 ? lit : shadow;
        else c = x + y < 21 ? mid : shadow;
        r.px[y * 22 + x] = c;
      }
    }
    return rasterToSvg(r);
  });
}

const FINGER_ART = [
  '.....r.rr.r.....',
  '...r........r...',
  '................',
  '......ss........',
  '.....sSSs.......',
  '.....sSSs.......',
  '.....sSSs.......',
  '.....sSSsss.....',
  '.....sSSssssss..',
  '..ss.sssssssdss.',
  '.ssssssssssssds.',
  '.sSsssssssssssd.',
  '.sssssssssssssd.',
  '..ssssssssssssd.',
  '..sssssssssssdd.',
  '...ssssssssssd..',
  '....dsssssssdd..',
  '.....dddddddd...',
];

/** A pointing hand with tap ripples, 18×20 with outline: the tutorial's "press here" cue. */
export function tapFingerSvg(): string {
  return cachedSvg('tap-finger', () => {
    const g = new Grid(16, FINGER_ART.length);
    g.stamp(0, 0, FINGER_ART);
    const r = patternToRaster(g.pattern({ s: '#f0c08a', S: '#ffe0b8', d: '#c98f5a', r: '#ffffff' }));
    return rasterToSvg(outline(r));
  });
}

/** Translucent "not available" cover for a 22×22 button: dark dither plus a pale diagonal slash. */
export function disabledOverlaySvg(): string {
  return cachedSvg('disabled-overlay', () => {
    const shade_ = newRaster(22, 22);
    const slash = newRaster(22, 22);
    for (let y = 0; y < 22; y++) {
      for (let x = 0; x < 22; x++) {
        if ((x + y) % 2 === 0) shade_.px[y * 22 + x] = '#2a2118';
        if (Math.abs(x - y) <= 1 && x > 2 && x < 19) slash.px[y * 22 + x] = '#e8e2d4';
      }
    }
    const body =
      rasterToRects(shade_).replace('<path fill=', '<path fill-opacity="0.5" fill=') +
      rasterToRects(slash).replace('<path fill=', '<path fill-opacity="0.85" fill=');
    return svgWrap(22, 22, body);
  });
}

// ───────────── phase 2 icons: the table grid, the citadel key, lanterns, stations, tier ores ─────────────

/** Mirror a raster left-right. */
function flipX(r: Raster): Raster {
  const out = newRaster(r.w, r.h);
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) out.px[y * r.w + x] = r.px[y * r.w + (r.w - 1 - x)] ?? '';
  return out;
}

const TABLE_PAL: Pal = {
  k: '#3a2a22', e: '#5a4838',
  s: '#9d9b96', S: '#c2c0ba', t: '#6d6b68',
  i: '#e6e8ee', I: '#ffffff', j: '#a9acb4',
  g: '#f6cf45', G: '#fff0a0', h: '#c99a1a',
};

/**
 * The multiplication table as a little board: 4 × 4 lit blocks, gold at the corner where the child began,
 * then iron, then stone, then dark cells still to be earned. 15×15, no text.
 */
export function tableGridRaster(): Raster {
  const g = new Grid(15, 15, 'k');
  const tiers = [['g', 'G', 'h'], ['i', 'I', 'j'], ['s', 'S', 't']] as const;
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      const d = i + j;
      const x = i * 4;
      const y = j * 4;
      if (d >= 4) {
        g.rect(x, y, 3, 3, 'e');
        continue;
      }
      const [main, hi, lo] = tiers[Math.min(2, Math.max(0, d - 1))]!;
      g.rect(x, y, 3, 3, main).rect(x, y, 3, 1, hi).px(x, y + 1, hi).rect(x + 1, y + 2, 2, 1, lo).px(x + 2, y + 1, lo);
    }
  }
  return patternToRaster(g.pattern(TABLE_PAL));
}
export function tableGridSvg(): string {
  return cachedSvg('table-grid', () => rasterToSvg(outline(tableGridRaster())));
}

const KEY_PAL: Pal = { y: '#f6cf45', G: '#fff0a0', o: '#c99a1a', d: '#8a6410', w: '#ffffff' };
/** The citadel key (מפתח): a gold key with a round bow, a long shaft and two teeth. 16×16. */
export function citadelKeyRaster(): Raster {
  const g = new Grid(16, 16);
  // the bow: a ring around (5,5)
  for (let y = 0; y < 11; y++) {
    for (let x = 0; x < 11; x++) {
      const d = Math.hypot(x + 0.5 - 5.5, y + 0.5 - 5.5);
      if (d > 5.1 || d < 2.4) continue;
      g.px(x, y, x + y < 7 ? 'G' : x + y > 11 ? 'o' : 'y');
    }
  }
  // the shaft, running down and to the right, and two teeth
  for (let i = 0; i < 8; i++) g.px(8 + i, 8 + i, 'y').px(9 + i, 8 + i, 'o').px(8 + i, 9 + i, 'o');
  g.px(8, 8, 'G').px(9, 9, 'G');
  g.rect(12, 14, 2, 1, 'o').px(13, 13, 'o').px(11, 13, 'd');
  g.rect(14, 11, 2, 1, 'o').px(14, 12, 'o');
  g.px(14, 15, 'd').px(15, 14, 'd').px(15, 12, 'd');
  g.px(2, 3, 'w').px(3, 2, 'w');
  return patternToRaster(g.pattern(KEY_PAL));
}
export function citadelKeySvg(): string {
  return cachedSvg('citadel-key', () => rasterToSvg(outline(citadelKeyRaster())));
}

const LANTERN_PAL: Pal = {
  k: '#3a3a44', m: '#6d6d7a', g: '#ffd860', h: '#fff3b0', o: '#ffa030', w: '#ffffff', f: '#fff3b0',
  s: '#4a4a56', l: '#7a7a88', d: '#2a2a32',
};
/**
 * A lantern, one of the three that stake a citadel run. Lit: warm glass and tiny sparks of light.
 * Blown out: smoked grey glass and a wisp of smoke. 14×16.
 */
export function lanternRaster(lit: boolean): Raster {
  const g = new Grid(14, 16);
  // handle, cap, frame
  g.rect(5, 0, 4, 1, 'k').px(4, 1, 'k').px(9, 1, 'k').px(4, 2, 'k').px(9, 2, 'k');
  g.rect(3, 3, 8, 1, 'k').rect(4, 4, 6, 1, 'm');
  g.rect(3, 5, 1, 7, 'k').rect(10, 5, 1, 7, 'k').rect(6, 5, 2, 7, 'k');
  if (lit) {
    g.rect(4, 5, 2, 7, 'g').rect(8, 5, 2, 7, 'g');
    g.rect(4, 7, 2, 3, 'h').rect(8, 7, 2, 3, 'h').rect(4, 11, 2, 1, 'o').rect(8, 11, 2, 1, 'o');
    g.px(4, 5, 'f').px(8, 5, 'f');
    // sparks of light around it
    g.px(0, 8, 'f').px(13, 8, 'f').px(1, 4, 'w').px(12, 4, 'w').px(1, 12, 'f').px(12, 12, 'f');
  } else {
    g.rect(4, 5, 2, 7, 's').rect(8, 5, 2, 7, 's');
    g.px(4, 5, 'l').px(4, 6, 'l').px(8, 5, 'l').px(8, 6, 'l').rect(4, 11, 2, 1, 'd').rect(8, 11, 2, 1, 'd');
    // a wisp of smoke
    g.px(7, 2, 'l').px(8, 1, 'l').px(7, 0, 'l');
  }
  g.rect(3, 12, 8, 1, 'k').rect(4, 13, 6, 1, 'm').rect(5, 14, 4, 1, 'k');
  return patternToRaster(g.pattern(LANTERN_PAL));
}
export function lanternSvg(lit: boolean): string {
  return cachedSvg(`lantern:${lit}`, () => rasterToSvg(outline(lanternRaster(lit))));
}

const STATION_PAL: Pal = {
  k: '#2a2118', s: '#9d9b96', S: '#c2c0ba', t: '#6d6b68',
  p: '#b98349', q: '#8a5c30', P: '#d9a566',
  o: '#ff8a2a', y: '#ffd23f', r: '#d9453b', w: '#ffffff',
  c: '#9fd8ff', C: '#5aa6d8', v: '#f3e2b0', V: '#d9c58a', d: '#2f3b7a', u: '#6a8ad8',
  m: '#c4cad6', n: '#8e96a6', a: '#4e9a35', b: '#7ccb4a', e: '#59606e', f: '#3a3f4a',
};

function station(draw: (g: Grid) => void): Raster {
  const g = new Grid(16, 16);
  draw(g);
  return patternToRaster(g.pattern(STATION_PAL));
}

const STATION_DRAW: Record<CitadelStation, () => Raster> = {
  // bridge: two cliffs, a bridge of planks between them, lava below and a block plopping in
  bridge: () => station((g) => {
    g.rect(0, 5, 4, 11, 's').rect(0, 5, 4, 1, 'S').rect(3, 6, 1, 10, 't');
    g.rect(12, 5, 4, 11, 's').rect(12, 5, 4, 1, 'S').rect(12, 6, 1, 10, 't');
    g.rect(4, 5, 8, 2, 'p').rect(4, 5, 8, 1, 'P').rect(4, 7, 8, 1, 'q');
    for (const x of [6, 9]) g.px(x, 6, 'q');
    g.rect(4, 12, 8, 4, 'o').rect(4, 12, 8, 1, 'y').px(6, 14, 'y').px(10, 13, 'y').px(8, 15, 'r');
    g.rect(7, 9, 2, 2, 'p').px(7, 9, 'P').px(8, 10, 'q');
    g.px(2, 3, 'a').px(1, 4, 'a').px(14, 3, 'a').px(13, 4, 'a');
  }),
  // duel: two crossed blades and a spark where they meet
  duel: () => {
    const a = outline(ITEMS.sword());
    const out = newRaster(a.w, a.h);
    blit(out, flipX(a), 0, 0);
    blit(out, a, 0, 0);
    out.px[8 * out.w + 8] = '#ffffff';
    out.px[7 * out.w + 9] = '#ffe98a';
    return out;
  },
  // detective: a note with scribbles and a magnifying glass over it
  detective: () => station((g) => {
    g.rect(0, 0, 10, 13, 'v').rect(0, 0, 10, 1, 'V').rect(0, 12, 10, 1, 'V');
    for (const y of [2, 4, 6, 8]) g.rect(1, y, 7 - (y % 3), 1, 'u');
    g.rect(1, 10, 3, 1, 'r');
    // lens
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const d = Math.hypot(x + 0.5 - 10.5, y + 0.5 - 9.5);
        if (d < 4.6 && d >= 3.4) g.px(x, y, 'q');
        else if (d < 3.4) g.px(x, y, (x + y) % 5 === 0 ? 'w' : 'c');
      }
    }
    g.px(8, 7, 'w').px(9, 7, 'w').px(8, 8, 'w');
    for (let i = 0; i < 4; i++) g.px(13 + i - (i > 2 ? 1 : 0), 12 + i, 'q').px(14 + i - (i > 2 ? 1 : 0), 12 + i, 'p');
  }),
  // forge: an anvil with sparks flying
  forge: () => station((g) => {
    g.rect(0, 7, 3, 1, 'e').rect(1, 8, 2, 1, 'e');
    g.rect(3, 6, 12, 3, 'e').rect(3, 6, 12, 1, 'n');
    g.rect(5, 9, 6, 2, 'f').rect(4, 11, 8, 1, 'e').rect(3, 12, 10, 3, 'f').rect(3, 12, 10, 1, 'e');
    g.px(6, 7, 'n').px(7, 7, 'n');
    g.px(7, 3, 'y').px(10, 1, 'y').px(12, 3, 'o').px(5, 4, 'o').px(9, 4, 'w').px(8, 2, 'o').px(13, 1, 'y').px(4, 2, 'y');
    g.px(9, 3, 'y').px(8, 3, 'y').px(8, 4, 'o');
  }),
  // arena: a gate with a raised portcullis between two torches
  arena: () => station((g) => {
    g.rect(1, 4, 14, 12, 's').rect(1, 4, 14, 1, 'S').rect(1, 5, 14, 2, 't');
    g.rect(4, 7, 8, 9, 'k').rect(5, 6, 6, 1, 'k').rect(6, 5, 4, 1, 'k');
    for (const x of [5, 7, 9, 11]) g.rect(x, 7, 1, 5, 'm');
    g.rect(4, 11, 8, 1, 'n');
    // torches on the corners
    for (const x of [2, 13]) g.rect(x, 2, 1, 2, 'q').px(x, 1, 'y').px(x - 1, 1, 'o').px(x + 1, 1, 'o').px(x, 0, 'o');
    g.px(2, 8, 'S').px(13, 8, 'S').px(2, 12, 'S').px(13, 12, 'S');
  }),
  // scroll: a rolled scroll with a little block picture (sun and grass) and a drop of ink
  scroll: () => station((g) => {
    g.rect(1, 0, 14, 3, 'V').rect(1, 0, 14, 1, 'v').rect(0, 0, 1, 3, 'q').rect(15, 0, 1, 3, 'q');
    g.rect(1, 13, 14, 3, 'V').rect(1, 15, 14, 1, 'q').rect(0, 13, 1, 3, 'q').rect(15, 13, 1, 3, 'q');
    g.rect(2, 3, 12, 10, 'v');
    g.rect(3, 4, 10, 5, 'c').rect(3, 7, 10, 2, 'b').rect(3, 8, 10, 1, 'a').px(10, 5, 'y').px(11, 5, 'y').px(10, 6, 'y').px(11, 6, 'y');
    g.rect(3, 10, 8, 1, 'd').rect(3, 12, 5, 1, 'd').px(12, 11, 'u').px(12, 12, 'd');
  }),
};

export function stationIconRaster(st: CitadelStation): Raster {
  const make = STATION_DRAW[st] ?? STATION_DRAW.scroll;
  const r = make();
  // the duel is already outlined (it reuses the outlined sword)
  return st === 'duel' ? r : outline(r);
}
export function stationIconSvg(st: CitadelStation): string {
  return cachedSvg(`station:${st}`, () => rasterToSvg(stationIconRaster(st)));
}

const ORE_ICON_PAL: Pal = {
  a: '#8e8c88', l: '#b3b1ac', d: '#6d6b68', D: '#55534f',
  // iron flecks
  i: '#d9a97c', I: '#f1cfa8', j: '#a8774f',
  // diamond facets
  m: '#4fdcd6', M: '#c8fffb', n: '#259ab8', w: '#ffffff',
};
/** A rock chunk, shaded from its top-left, 16×14 (rows 1–14 of a 16 high canvas). */
function rockChunk(g: Grid): void {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const dx = (x + 0.5 - 8) / 7.2;
      const dy = (y + 0.5 - 8.8) / 5.8;
      const d2 = dx * dx + dy * dy - (y < 5 ? 0.18 : 0) - (x > 12 && y < 6 ? 0.25 : 0);
      if (d2 >= 1) continue;
      const lit = x + y < 14 && d2 < 0.8;
      const dark = x + y > 19 || d2 > 0.78 && x + y > 15;
      g.px(x, y, lit ? 'l' : dark ? 'D' : (x * 3 + y * 5) % 7 === 0 ? 'd' : 'a');
    }
  }
  g.px(4, 8, 'd').px(5, 9, 'd').px(11, 7, 'd').px(10, 8, 'd');
}
/** The three tier ores: a plain stone chunk, a chunk with iron flecks, a chunk with diamond facets. 16×16. */
export function tierOreRaster(tier: CitadelTier): Raster {
  const g = new Grid(16, 16);
  rockChunk(g);
  if (tier === 'stone') {
    // a pale vein only
    g.px(6, 6, 'l').px(7, 7, 'l').px(8, 8, 'l');
  } else if (tier === 'iron') {
    for (const [x, y] of [[4, 6], [5, 6], [4, 7], [9, 5], [10, 5], [8, 10], [9, 10], [9, 11], [12, 8]] as const) g.px(x, y, 'i');
    for (const [x, y] of [[4, 6], [9, 5], [8, 10]] as const) g.px(x, y, 'I');
    for (const [x, y] of [[5, 7], [10, 6], [10, 11]] as const) g.px(x, y, 'j');
  } else {
    // diamond: three bright gems pushing out of the rock
    for (const [x, y] of [[4, 5], [5, 5], [4, 6], [5, 6], [5, 7], [10, 9], [11, 9], [10, 10], [11, 10], [8, 4], [9, 4], [8, 5]] as const) g.px(x, y, 'm');
    for (const [x, y] of [[4, 5], [10, 9], [8, 4]] as const) g.px(x, y, 'M');
    for (const [x, y] of [[5, 7], [11, 10], [9, 5]] as const) g.px(x, y, 'n');
    g.px(4, 4, 'w').px(12, 8, 'w').px(7, 3, 'w');
  }
  return patternToRaster(g.pattern(ORE_ICON_PAL));
}
export function tierOreSvg(tier: CitadelTier): string {
  return cachedSvg(`tier-ore:${tier}`, () => rasterToSvg(outline(tierOreRaster(tier))));
}
