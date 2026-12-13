// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { BlockId, InventoryId } from '../../../src/core/types';
import type { Pattern } from '../../../src/art/types';
import {
  ART, DROP_OUTLINE, ORE_BLOCKS, ORE_GLOW, ORE_TINT, REACH_RING_OPACITY, SPARKLE_FRAMES, blockSlotFrameSvg, disabledOverlaySvg,
  DROP_SCALE, dropArt, dropHaloPattern, reachRingPattern, ringPickaxeSvg, tapFingerSvg,
} from '../../../src/art';
import { patternToRaster } from '../../../src/art/kit';

const LATIN = /[A-Za-z]/;

function checkPattern(p: Pattern, w: number, h: number, label: string): void {
  expect(p.rows.length, label).toBe(h);
  for (const row of p.rows) expect(row.length, `${label}: ragged`).toBe(w);
  for (const row of p.rows) for (const ch of row) if (ch !== '.') expect(p.palette[ch], `${label}: '${ch}'`).toBeTruthy();
  for (const v of Object.values(p.palette)) expect(v, label).toMatch(/^#[0-9a-fA-F]{6}$/);
}

function lum(c: string): number {
  const n = parseInt(c.slice(1), 16);
  return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
}
function meanLum(p: Pattern): number {
  const px = patternToRaster(p).px.filter(Boolean);
  return px.reduce((s, c) => s + lum(c), 0) / Math.max(1, px.length);
}
function opaque(p: Pattern): number {
  return patternToRaster(p).px.filter(Boolean).length;
}

function checkSvg(svg: string, label: string): Document {
  expect(svg.startsWith('<svg'), label).toBe(true);
  expect(svg, label).toContain('crispEdges');
  expect(svg, label).not.toMatch(/<text|<title|<desc|aria-label|<script|<image|href=/i);
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(doc.querySelector('parsererror'), label).toBeNull();
  expect(svg.replace(/<[^>]*>/g, ''), label).not.toMatch(LATIN);
  expect(doc.querySelectorAll('path, rect').length, label).toBeGreaterThan(0);
  return doc;
}

describe('ore glow', () => {
  it.each(ORE_BLOCKS)('%s: mask is a valid 16x16 tile that sits inside the ore texture', (id) => {
    const mask = ORE_GLOW[id];
    checkPattern(mask, 16, 16, id);
    expect(opaque(mask), 'chunky clusters read from a phone').toBeGreaterThanOrEqual(44);
    expect(opaque(mask)).toBeLessThan(120);
    const m = patternToRaster(mask);
    const base = patternToRaster(ART.blocks[id].side);
    m.px.forEach((c, i) => {
      if (c) expect(base.px[i], `${id} pixel ${i}`).toBe(c);
    });
  });

  it.each(ORE_BLOCKS)('%s: glints stand clearly above the host rock', (id) => {
    expect(lum(ORE_GLOW[id].palette.w!)).toBeGreaterThan(meanLum(ART.blocks.stone.side) + 50);
    expect(Object.values(ORE_GLOW[id].palette).some((c) => lum(c) > 190)).toBe(true);
    expect(ORE_TINT[id]).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('ore spots are not confusable with the glow-stone block', () => {
    const glow = new Set(Object.values(ART.blocks['glow-stone'].side.palette).map((c) => c.toLowerCase()));
    const gl = patternToRaster(ART.blocks['glow-stone'].side).px.filter(Boolean);
    for (const id of ORE_BLOCKS) {
      const px = patternToRaster(ART.blocks[id].side).px.filter(Boolean);
      const shared = px.filter((c) => glow.has(c.toLowerCase())).length / px.length;
      expect(shared, `${id} shares colours with glow-stone`).toBeLessThan(0.05);
      // mostly grey rock, glow-stone has none
      const grey = px.filter((c) => {
        const n = parseInt(c.slice(1), 16);
        const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
        return Math.max(r, g, b) - Math.min(r, g, b) < 14 && lum(c) > 60 && lum(c) < 150;
      }).length / px.length;
      expect(grey, `${id} rock`).toBeGreaterThan(0.45);
    }
    const glowGrey = gl.filter((c) => {
      const n = parseInt(c.slice(1), 16);
      return Math.max((n >> 16) & 255, (n >> 8) & 255, n & 255) - Math.min((n >> 16) & 255, (n >> 8) & 255, n & 255) < 14;
    }).length;
    expect(glowGrey / gl.length).toBeLessThan(0.1);
  });

  it('the four ore blocks stay different from one another', () => {
    const keys = ORE_BLOCKS.map((id) => ART.blocks[id].side.rows.join('') + JSON.stringify(ART.blocks[id].side.palette));
    expect(new Set(keys).size).toBe(4);
  });
});

describe('sparkle sprite', () => {
  it('has growing, symmetric 4-point frames', () => {
    expect(SPARKLE_FRAMES.length).toBeGreaterThanOrEqual(3);
    let prev = 0;
    SPARKLE_FRAMES.forEach((p, i) => {
      const size = p.rows.length;
      checkPattern(p, size, size, `sparkle ${i}`);
      expect(size % 2, 'odd size has a centre pixel').toBe(1);
      const c = (size - 1) / 2;
      expect(p.rows[c]![c]).not.toBe('.');
      // arms on all four sides, empty corners
      expect(p.rows[0]![c]).not.toBe('.');
      expect(p.rows[size - 1]![c]).not.toBe('.');
      expect(p.rows[c]![0]).not.toBe('.');
      expect(p.rows[c]![size - 1]).not.toBe('.');
      expect(p.rows[0]![0]).toBe('.');
      // mirror symmetry
      for (let y = 0; y < size; y++) expect(p.rows[y]).toBe([...p.rows[y]!].reverse().join(''));
      expect(p.rows).toEqual([...p.rows].reverse());
      expect(size).toBeGreaterThanOrEqual(prev);
      prev = size;
    });
  });
});

describe('reach ring', () => {
  const ring = reachRingPattern();
  it('is a 64x64 dashed ring with an empty centre', () => {
    checkPattern(ring, 64, 64, 'reach');
    expect(ring.rows[32]![32]).toBe('.');
    expect(ring.rows[0]![0]).toBe('.');
    // walk the circle: it must have several gaps (dashes)
    let transitions = 0;
    let last = false;
    for (let i = 0; i < 360; i++) {
      const a = (i / 360) * Math.PI * 2;
      const x = Math.round(31.5 + 28 * Math.cos(a));
      const y = Math.round(31.5 + 28 * Math.sin(a));
      const on = ring.rows[y]![x] !== '.';
      if (on !== last) transitions++;
      last = on;
    }
    expect(transitions).toBeGreaterThanOrEqual(16);
  });
  it('has a light dash and a dark rim so it reads on sand, snow and grass', () => {
    const cols = Object.values(ring.palette).map(lum);
    expect(Math.max(...cols)).toBeGreaterThan(200);
    expect(Math.min(...cols)).toBeLessThan(80);
  });
  it('is subtle: a low recommended opacity', () => {
    expect(REACH_RING_OPACITY).toBeGreaterThan(0.2);
    expect(REACH_RING_OPACITY).toBeLessThanOrEqual(0.6);
  });
  it('is deterministic', () => {
    expect(reachRingPattern()).toEqual(ring);
  });
});

describe('drop art', () => {
  const ids: InventoryId[] = ['grass', 'dirt', 'wood', 'leaves', 'glass', 'coal', 'iron', 'gold', 'diamond', 'apple', 'torch'];
  it.each(ids)('%s: three valid 16x16 faces', (id) => {
    const a = dropArt(id);
    for (const f of ['top', 'side', 'bottom'] as const) checkPattern(a[f], 16, 16, `${id}.${f}`);
  });
  it('is cached', () => {
    expect(dropArt('stone')).toBe(dropArt('stone'));
  });
  it.each(['stone', 'dirt', 'wood', 'planks'] as BlockId[])('%s: brighter than the placed block with a rim', (id) => {
    const a = dropArt(id);
    expect(meanLum(a.side)).toBeGreaterThan(meanLum(ART.blocks[id].side));
    // 1px light rim around the tile
    const rim = patternToRaster(a.side);
    for (let i = 0; i < 16; i++) {
      for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i]] as const) expect(rim.px[y * 16 + x], `rim ${x},${y}`).toBe(DROP_OUTLINE);
    }
  });
  it('material drops are not empty tiles', () => {
    for (const id of ['coal', 'iron', 'gold', 'diamond'] as const) {
      expect(opaque(dropArt(id).side), id).toBeGreaterThan(200);
    }
  });
  it('keeps the glass drop see-through free: a solid cube so it is visible on the ground', () => {
    expect(dropArt('glass').transparent).toBeFalsy();
  });
});

describe('drop halo and size', () => {
  it('suggests a drop about 1.5x to 2x the old 0.3 scale', () => {
    expect(DROP_SCALE).toBeGreaterThanOrEqual(0.45);
    expect(DROP_SCALE).toBeLessThanOrEqual(0.6);
  });
  it('halo is a symmetric soft ring with an empty corner and a bright core ring', () => {
    const p = dropHaloPattern();
    checkPattern(p, 32, 32, 'halo');
    expect(p.rows[0]![0]).toBe('.');
    expect(p.rows).toEqual([...p.rows].reverse());
    for (const row of p.rows) expect(row).toBe([...row].reverse().join(''));
    expect(opaque(p)).toBeGreaterThan(200);
    expect(dropHaloPattern()).toBe(p);
  });
});

describe('explore icons', () => {
  it.each([
    ['ring pickaxe', ringPickaxeSvg(false)],
    ['ring pickaxe sparkling', ringPickaxeSvg(true)],
    ['block slot frame', blockSlotFrameSvg()],
    ['tap finger', tapFingerSvg()],
    ['disabled overlay', disabledOverlaySvg()],
  ])('%s is a clean pixel svg', (label, svg) => {
    checkSvg(svg, label);
  });

  it('the sparkling pickaxe differs from the plain one', () => {
    expect(ringPickaxeSvg(true)).not.toBe(ringPickaxeSvg(false));
  });

  it('the slot frame leaves its middle empty so the block icon can sit in it', () => {
    const doc = checkSvg(blockSlotFrameSvg(), 'frame');
    const [w, h] = doc.documentElement.getAttribute('viewBox')!.split(/\s+/).slice(2).map(Number) as [number, number];
    expect(w).toBeGreaterThanOrEqual(20);
    // rasterise the path data back: the centre 8x8 must not be covered
    const covered = new Set<string>();
    for (const p of doc.querySelectorAll('path')) {
      for (const m of p.getAttribute('d')!.matchAll(/M(\d+) (\d+)h(\d+)v(\d+)/g)) {
        const [x, y, rw, rh] = [1, 2, 3, 4].map((i) => Number(m[i]));
        for (let j = 0; j < rh!; j++) for (let i = 0; i < rw!; i++) covered.add(`${x! + i},${y! + j}`);
      }
    }
    for (let y = h / 2 - 4; y < h / 2 + 4; y++) for (let x = w / 2 - 4; x < w / 2 + 4; x++) expect(covered.has(`${x},${y}`), `${x},${y}`).toBe(false);
    expect(covered.size).toBeGreaterThan(40);
  });

  it('the disabled overlay is translucent', () => {
    expect(disabledOverlaySvg()).toMatch(/fill-opacity="0\.\d+"/);
  });

  it('icons are deterministic', () => {
    expect(tapFingerSvg()).toBe(tapFingerSvg());
    expect(ringPickaxeSvg(true)).toBe(ringPickaxeSvg(true));
  });
});
