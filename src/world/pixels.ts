/** Pattern → pixels helpers. Pure (no DOM), so they are unit-testable. */
import type { Pattern } from '../art/types';

type RGBA = [number, number, number, number];
const cache = new Map<string, RGBA>();
const MISSING: RGBA = [255, 0, 255, 255];

export function parseColor(c: string): RGBA {
  const hit = cache.get(c);
  if (hit) return hit;
  let out: RGBA = MISSING;
  const s = c.trim().toLowerCase();
  const hex = /^#([0-9a-f]+)$/.exec(s)?.[1];
  if (hex && (hex.length === 3 || hex.length === 4)) {
    const v = hex.split('').map((h) => parseInt(h + h, 16));
    out = [v[0]!, v[1]!, v[2]!, v[3] ?? 255];
  } else if (hex && (hex.length === 6 || hex.length === 8)) {
    out = [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16), hex.length === 8 ? parseInt(hex.slice(6, 8), 16) : 255];
  } else if (s === 'transparent') {
    out = [0, 0, 0, 0];
  } else {
    const m = /^rgba?\(([^)]+)\)$/.exec(s);
    if (m) {
      const p = m[1]!.split(',').map((x) => parseFloat(x));
      if (p.length >= 3 && p.every((x) => !Number.isNaN(x))) {
        out = [p[0]!, p[1]!, p[2]!, Math.round((p[3] ?? 1) * 255)];
      }
    }
  }
  cache.set(c, out);
  return out;
}

export function patternSize(p: Pattern): [number, number] {
  let w = 0;
  for (const r of p.rows) w = Math.max(w, r.length);
  return [Math.max(1, w), Math.max(1, p.rows.length)];
}

/** RGBA bytes, row-major from the top row. '.' and unknown keys are transparent. */
export function patternToRGBA(p: Pattern, w = patternSize(p)[0], h = patternSize(p)[1]): Uint8ClampedArray {
  const [pw, ph] = patternSize(p);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const row = p.rows[Math.floor((y * ph) / h)] ?? '';
    for (let x = 0; x < w; x++) {
      const ch = row[Math.floor((x * pw) / w)];
      if (!ch || ch === '.') continue;
      const col = p.palette[ch];
      if (col === undefined) continue;
      const [r, g, b, a] = parseColor(col);
      const o = (y * w + x) * 4;
      out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = a;
    }
  }
  return out;
}

/** 0xRRGGBB per opaque pixel (weighted list), for particle colors. */
export function patternColors(p: Pattern): number[] {
  const out: number[] = [];
  for (const row of p.rows) for (const ch of row) {
    if (ch === '.') continue;
    const col = p.palette[ch];
    if (col === undefined) continue;
    const [r, g, b, a] = parseColor(col);
    if (a < 128) continue;
    out.push((r << 16) | (g << 8) | b);
  }
  return out;
}
