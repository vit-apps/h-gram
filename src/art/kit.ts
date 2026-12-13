/**
 * Pixel-art toolkit shared by every art module: a tiny seeded RNG, a drawing
 * grid that produces `Pattern`s, and an SVG rasteriser that turns a colour
 * buffer into crisp `<rect>` runs. Pure functions only (no DOM).
 */
import type { Pattern } from './types';

/** Deterministic PRNG (mulberry32): art must look identical on every device. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick one char from `chars` using optional integer weights. */
export function pick(r: () => number, chars: string, weights?: number[]): string {
  if (!weights) return chars[Math.floor(r() * chars.length)] ?? chars[0]!;
  const total = weights.reduce((s, w) => s + w, 0);
  let t = r() * total;
  for (let i = 0; i < chars.length; i++) {
    t -= weights[i] ?? 0;
    if (t < 0) return chars[i]!;
  }
  return chars[chars.length - 1]!;
}

/** A mutable char grid; '.' is transparent. */
export class Grid {
  readonly cells: string[][];
  constructor(readonly w: number, readonly h: number, fill = '.') {
    this.cells = Array.from({ length: h }, () => Array.from({ length: w }, () => fill));
  }
  get(x: number, y: number): string {
    return this.cells[y]?.[x] ?? '.';
  }
  px(x: number, y: number, c: string): this {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.cells[y]![x] = c;
    return this;
  }
  rect(x: number, y: number, w: number, h: number, c: string): this {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c);
    return this;
  }
  /** Outline rectangle (1px). */
  frame(x: number, y: number, w: number, h: number, c: string): this {
    this.rect(x, y, w, 1, c).rect(x, y + h - 1, w, 1, c).rect(x, y, 1, h, c).rect(x + w - 1, y, 1, h, c);
    return this;
  }
  /** Stamp ascii art; '.' leaves the cell unchanged, ' ' too. */
  stamp(x: number, y: number, art: string[], map?: Record<string, string>): this {
    art.forEach((line, j) => {
      [...line].forEach((ch, i) => {
        if (ch === '.' || ch === ' ') return;
        this.px(x + i, y + j, map?.[ch] ?? ch);
      });
    });
    return this;
  }
  /** Fill the whole grid with random picks. */
  noise(r: () => number, chars: string, weights?: number[]): this {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) this.cells[y]![x] = pick(r, chars, weights);
    return this;
  }
  /** Scatter `n` single pixels of `c`, only onto cells for which `on` (default any non-transparent) holds. */
  speckle(r: () => number, c: string, n: number, on?: (cur: string) => boolean): this {
    for (let i = 0; i < n; i++) {
      const x = Math.floor(r() * this.w);
      const y = Math.floor(r() * this.h);
      const cur = this.get(x, y);
      if (on ? on(cur) : cur !== '.') this.px(x, y, c);
    }
    return this;
  }
  rows(): string[] {
    return this.cells.map((row) => row.join(''));
  }
  pattern(palette: Record<string, string>): Pattern {
    return { palette: { ...palette }, rows: this.rows() };
  }
}

/** Build a pattern in one call. */
export function paint(w: number, h: number, palette: Record<string, string>, draw: (g: Grid) => void, fill = '.'): Pattern {
  const g = new Grid(w, h, fill);
  draw(g);
  return g.pattern(palette);
}

// ───────────── colour helpers ─────────────

function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function toHex(r: number, g: number, b: number): string {
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${f(r)}${f(g)}${f(b)}`;
}
/** Multiply brightness (f < 1 darkens, > 1 lightens toward white). */
export function shade(c: string, f: number): string {
  const [r, g, b] = hex(c);
  if (f <= 1) return toHex(r * f, g * f, b * f);
  const t = f - 1;
  return toHex(r + (255 - r) * t, g + (255 - g) * t, b + (255 - b) * t);
}
export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hex(a);
  const [r2, g2, b2] = hex(b);
  return toHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

// ───────────── SVG output ─────────────

/** A colour buffer: row-major CSS colours, '' = transparent. */
export interface Raster {
  w: number;
  h: number;
  px: string[];
}

export function newRaster(w: number, h: number): Raster {
  return { w, h, px: new Array<string>(w * h).fill('') };
}

export function patternToRaster(p: Pattern): Raster {
  const h = p.rows.length;
  const w = p.rows[0]?.length ?? 0;
  const r = newRaster(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = p.rows[y]![x]!;
      r.px[y * w + x] = ch === '.' ? '' : (p.palette[ch] ?? '');
    }
  }
  return r;
}

/** Nearest-neighbour stretch of a pattern into a w×h raster. */
export function stretchPattern(p: Pattern, w: number, h: number): Raster {
  const src = patternToRaster(p);
  const out = newRaster(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = Math.min(src.w - 1, Math.floor((x * src.w) / w));
      const sy = Math.min(src.h - 1, Math.floor((y * src.h) / h));
      out.px[y * w + x] = src.px[sy * src.w + sx] ?? '';
    }
  }
  return out;
}

/** Merge a raster into horizontal runs, then stack identical runs vertically. Returns SVG body. */
export function rasterToRects(r: Raster, ox = 0, oy = 0): string {
  const byColor = new Map<string, string[]>();
  // find vertical merges of equal-width runs
  const used = new Array<boolean>(r.w * r.h).fill(false);
  for (let y = 0; y < r.h; y++) {
    for (let x = 0; x < r.w; x++) {
      const c = r.px[y * r.w + x]!;
      if (!c || used[y * r.w + x]) continue;
      let w = 1;
      while (x + w < r.w && r.px[y * r.w + x + w] === c && !used[y * r.w + x + w]) w++;
      let h = 1;
      outer: while (y + h < r.h) {
        for (let i = 0; i < w; i++) {
          if (r.px[(y + h) * r.w + x + i] !== c || used[(y + h) * r.w + x + i]) break outer;
        }
        h++;
      }
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) used[(y + j) * r.w + x + i] = true;
      const rect = `M${x + ox} ${y + oy}h${w}v${h}h${-w}z`;
      const list = byColor.get(c) ?? [];
      list.push(rect);
      byColor.set(c, list);
    }
  }
  let out = '';
  for (const [c, paths] of byColor) out += `<path fill="${c}" d="${paths.join('')}"/>`;
  return out;
}

export function svgWrap(w: number, h: number, body: string, extra = ''): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" shape-rendering="crispEdges"${extra}>${body}</svg>`;
}

export function rasterToSvg(r: Raster): string {
  return svgWrap(r.w, r.h, rasterToRects(r));
}

/** Draw `src` onto `dst` at (x, y), skipping transparent pixels. */
export function blit(dst: Raster, src: Raster, x: number, y: number): void {
  for (let j = 0; j < src.h; j++) {
    for (let i = 0; i < src.w; i++) {
      const c = src.px[j * src.w + i];
      const dx = x + i;
      const dy = y + j;
      if (c && dx >= 0 && dy >= 0 && dx < dst.w && dy < dst.h) dst.px[dy * dst.w + dx] = c;
    }
  }
}

/** Add a 1px outline around the opaque pixels (grows the raster by 1px per side). */
export function outline(r: Raster, color = '#2a2118'): Raster {
  const out = newRaster(r.w + 2, r.h + 2);
  const at = (x: number, y: number): string => (x < 0 || y < 0 || x >= r.w || y >= r.h ? '' : (r.px[y * r.w + x] ?? ''));
  for (let y = -1; y <= r.h; y++) {
    for (let x = -1; x <= r.w; x++) {
      const c = at(x, y);
      out.px[(y + 1) * out.w + x + 1] = c || (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1) ? color : '');
    }
  }
  return out;
}

// ───────────── raster <-> pattern ─────────────

const PATTERN_KEYS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/** Quantise a colour buffer into a `Pattern` (palette keys are assigned in order of first use). */
export function rasterToPattern(r: Raster): Pattern {
  const palette: Record<string, string> = {};
  const keyOf = new Map<string, string>();
  const rows: string[] = [];
  for (let y = 0; y < r.h; y++) {
    let row = '';
    for (let x = 0; x < r.w; x++) {
      const c = r.px[y * r.w + x] ?? '';
      if (!c) {
        row += '.';
        continue;
      }
      let k = keyOf.get(c);
      if (!k) {
        k = PATTERN_KEYS[Math.min(keyOf.size, PATTERN_KEYS.length - 1)]!;
        keyOf.set(c, k);
        palette[k] = c;
      }
      row += k;
    }
    rows.push(row);
  }
  return { palette, rows };
}

/** Perceived brightness 0..255 of a `#rrggbb` colour. */
export function luminance(c: string): number {
  const [r, g, b] = hex(c);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
