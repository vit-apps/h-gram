// @vitest-environment happy-dom
/**
 * Math island art (block-artist, tasks ART and ART2): 14 blocks, 9 bosses, 10 skins, island palettes, UI SVGs.
 * Properties only (shape, palette, identity features, determinism); the fun review judges the look.
 */
import { describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BiomeId, BlockId, IslandId, MathBlockId, MathSkinId, SkinId } from '../../../src/core/types';
import type { BossKind, MathBossKind, MobKind } from '../../../src/app/contracts';
import type { BoxPart, Pattern, VoxelModel } from '../../../src/art/types';
import {
  ART, DIGIT_FONT, FUSE_COLORS, FUSE_STEPS, NUMBER_STONE_COLORS, NUMBER_STONE_GLYPH, WELL_COLORS, bgPatternCss, bossPortraitSvg,
  cartSvg, fuseRaster, fuseSvg, islandTabSvg, numberStonePattern, numberStoneRaster, numberStoneSvg, portalSvg, skinPreviewSvg,
  towerFloorSvg, wellRaster, wellSvg, towerFloorRaster, portalRaster, cartRaster, islandTabRaster,
} from '../../../src/art';

import { cubeRaster } from '../../../src/art/icons';

const MATH_BLOCKS: MathBlockId[] = [
  'number-stone', 'terracotta', 'rail', 'rock-band', 'beam', 'slate', 'well-stone', 'water-glass',
  'cascade-stone', 'hay', 'crystal', 'temple-stone', 'market-stall', 'number-lamp',
];
const MATH_BOSSES: MathBossKind[] = [
  'digit-golem', 'borrow-crow', 'thunder-engine', 'tower-warden', 'well-spirit',
  'mist-serpent', 'raging-bull', 'web-weaver', 'trickster-merchant',
];
const MATH_SKINS: MathSkinId[] = [
  'digit-miner', 'canyon-ranger', 'rail-rider', 'tower-builder', 'well-keeper',
  'falls-diver', 'fence-builder', 'beam-keeper', 'village-hero', 'table-master',
];
const WORD_BOSSES: BossKind[] = ['sand-worm', 'treant', 'yeti', 'stone-giant', 'cave-dragon', 'fire-king', 'ink-dragon'];
const WORD_SKINS: SkinId[] = ['classic', 'explorer', 'knight', 'desert-runner', 'mountain-climber', 'miner', 'fire-hero', 'ninja', 'astronaut', 'citadel-knight'];
const WORD_BIOMES: BiomeId[] = ['meadow', 'forest', 'desert', 'mountains', 'caves', 'fire'];
const MATH_BIOMES = ['quarry', 'canyon', 'valley', 'towers', 'wells', 'falls', 'farm', 'temple', 'village'] as const;
const MOBS: MobKind[] = ['slime', 'skeleton', 'spider', 'zombie', 'ghost', 'golem'];

// ───────────── helpers ─────────────

type RGB = [number, number, number];
const rgb = (c: string): RGB => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const lum = (c: string): number => { const [r, g, b] = rgb(c); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const sat = (c: string): number => { const [r, g, b] = rgb(c); const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); return mx === 0 ? 0 : (mx - mn) / mx; };
function hue(c: string): number {
  const [r, g, b] = rgb(c);
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  if (d === 0) return 0;
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}
const dist = (a: RGB, b: RGB): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Colours of every opaque pixel of a pattern. */
function pixels(p: Pattern): string[][] {
  return p.rows.map((row) => [...row].map((ch) => (ch === '.' ? '' : p.palette[ch]!.toLowerCase())));
}
function avg(p: Pattern): RGB {
  let n = 0;
  const s: RGB = [0, 0, 0];
  for (const row of pixels(p)) for (const c of row) if (c) { const v = rgb(c); s[0] += v[0]; s[1] += v[1]; s[2] += v[2]; n++; }
  return [s[0] / n, s[1] / n, s[2] / n];
}
const toHex = (v: RGB): string => `#${v.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
function distinctColours(p: Pattern): Set<string> {
  return new Set(pixels(p).flat().filter(Boolean));
}

function checkPattern(p: Pattern, dims: Array<[number, number]>, label: string): void {
  const h = p.rows.length;
  const w = p.rows[0]?.length ?? 0;
  expect(dims.some(([dw, dh]) => dw === w && dh === h), `${label}: ${w}x${h} not in ${JSON.stringify(dims)}`).toBe(true);
  for (const row of p.rows) expect(row.length, `${label}: ragged row`).toBe(w);
  for (const row of p.rows) for (const ch of row) if (ch !== '.') expect(p.palette[ch], `${label}: char '${ch}' missing from palette`).toBeTruthy();
  for (const [k, v] of Object.entries(p.palette)) {
    expect(k.length, `${label}: palette key`).toBe(1);
    expect(k).not.toBe('.');
    expect(v, `${label}: colour ${v}`).toMatch(/^#[0-9a-fA-F]{6}$/);
  }
}

function checkModel(m: VoxelModel, label: string): void {
  expect(m.parts.length).toBeGreaterThanOrEqual(2);
  const names = new Set<string>();
  for (const part of m.parts as BoxPart[]) {
    expect(names.has(part.name), `${label}: duplicate part ${part.name}`).toBe(false);
    names.add(part.name);
    const [w, h, d] = part.size.map((v) => Math.max(1, Math.round(v))) as [number, number, number];
    const allowed: Array<[number, number]> = [[16, 16], [w, h], [d, h], [w, d]];
    checkPattern(part.faces.all, allowed, `${label}/${part.name}/all`);
    for (const key of ['front', 'back', 'top'] as const) {
      const p = part.faces[key];
      if (p) checkPattern(p, allowed, `${label}/${part.name}/${key}`);
    }
    for (const n of [...part.size, ...part.pos]) expect(Number.isFinite(n)).toBe(true);
    for (const n of part.size) expect(n).toBeGreaterThan(0);
  }
}

const top = (m: VoxelModel): number => Math.max(...m.parts.map((p) => p.pos[1] + p.size[1] / 2));
const bottom = (m: VoxelModel): number => Math.min(...m.parts.map((p) => p.pos[1] - p.size[1] / 2));
const part = (m: VoxelModel, name: string): BoxPart => {
  const p = m.parts.find((x) => x.name === name);
  expect(p, `part ${name}`).toBeTruthy();
  return p!;
};
const named = (m: VoxelModel, re: RegExp): BoxPart[] => m.parts.filter((p) => re.test(p.name));
const allColours = (m: VoxelModel): string[] => m.parts.flatMap((p) => Object.values(p.faces).flatMap((f) => Object.values((f as Pattern).palette)));
const countColour = (p: Pattern, pred: (c: string) => boolean): number => pixels(p).flat().filter((c) => c && pred(c)).length;

const LATIN = /[A-Za-z]/;
function checkSvg(svg: string, label: string): Document {
  expect(svg.startsWith('<svg'), label).toBe(true);
  expect(svg.endsWith('</svg>'), label).toBe(true);
  expect(svg, label).not.toMatch(/<text|<title|<desc|aria-label|<script|<foreignObject|<image|href=/i);
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(doc.querySelector('parsererror'), `${label}: parse error`).toBeNull();
  expect(doc.documentElement.tagName.toLowerCase(), label).toBe('svg');
  expect(doc.documentElement.getAttribute('viewBox'), label).toBeTruthy();
  expect(svg, label).toContain('crispEdges');
  expect(svg.replace(/<[^>]*>/g, ''), `${label}: text content`).not.toMatch(LATIN);
  expect(doc.querySelectorAll('path, rect').length, `${label}: empty`).toBeGreaterThan(0);
  expect(svg.length, `${label}: bytes`).toBeLessThan(9000);
  return doc;
}
const vbSize = (doc: Document): [number, number] => {
  const v = doc.documentElement.getAttribute('viewBox')!.split(/\s+/).map(Number);
  return [v[2]!, v[3]!];
};

interface Raster { w: number; h: number; px: string[] }
const at = (r: Raster, x: number, y: number): string => (x < 0 || y < 0 || x >= r.w || y >= r.h ? '' : (r.px[y * r.w + x] ?? '').toLowerCase());
const countR = (r: Raster, pred: (c: string) => boolean): number => r.px.filter((c) => c && pred(c.toLowerCase())).length;

// ───────────── hygiene ─────────────

describe('math art hygiene', () => {
  const dir = join(__dirname, '..', '..', '..', 'src', 'art');
  it('no PLACEHOLDER(math) marker is left in src/art', () => {
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts'))) {
      expect(readFileSync(join(dir, f), 'utf8'), f).not.toContain('PLACEHOLDER(math)');
    }
  });
  it('uses no external image, font or CDN reference', () => {
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts'))) {
      expect(readFileSync(join(dir, f), 'utf8'), f).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
    }
  });
  it('is deterministic: a fresh module load builds identical art', async () => {
    const a = JSON.stringify([MATH_BLOCKS.map((b) => ART.blocks[b]), MATH_BOSSES.map((b) => ART.bosses[b]), MATH_SKINS.map((s) => ART.avatar(s))]);
    vi.resetModules();
    const fresh = (await import('../../../src/art')).ART;
    const b = JSON.stringify([MATH_BLOCKS.map((x) => fresh.blocks[x]), MATH_BOSSES.map((x) => fresh.bosses[x]), MATH_SKINS.map((s) => fresh.avatar(s))]);
    expect(b).toBe(a);
  });
});

// ───────────── blocks ─────────────

describe('math blocks', () => {
  it.each(MATH_BLOCKS)('%s: three 16x16 faces with valid palettes and a limited colour set', (id) => {
    const b = ART.blocks[id];
    for (const face of ['top', 'side', 'bottom'] as const) checkPattern(b[face], [[16, 16]], `${id}/${face}`);
    const colours = new Set<string>();
    for (const face of ['top', 'side', 'bottom'] as const) distinctColours(b[face]).forEach((c) => colours.add(c));
    expect(colours.size, `${id} colours`).toBeGreaterThanOrEqual(4);
    expect(colours.size, `${id} colours`).toBeLessThanOrEqual(18);
  });

  it('only water-glass is transparent; every other math block is fully opaque; only the crystal and the number lamp glow', () => {
    for (const id of MATH_BLOCKS) {
      const b = ART.blocks[id];
      const holes = (['top', 'side', 'bottom'] as const).some((f) => b[f].rows.some((r) => r.includes('.')));
      if (id === 'water-glass') {
        expect(b.transparent).toBe(true);
        expect(holes).toBe(true);
      } else {
        expect(b.transparent, id).toBeFalsy();
        expect(holes, `${id} has holes`).toBe(false);
      }
      expect(b.cross, id).toBeFalsy();
      if (id === 'crystal' || id === 'number-lamp') expect(b.emissive, id).toBe(true);
      else expect(b.emissive, id).toBeFalsy();
    }
  });

  it('water-glass keeps a solid frame and a see-through, water-blue pane', () => {
    const b = ART.blocks['water-glass'];
    for (const f of ['top', 'side', 'bottom'] as const) {
      const px = pixels(b[f]);
      for (let i = 0; i < 16; i++) {
        expect(px[0]![i], `${f} top edge`).not.toBe('');
        expect(px[15]![i], `${f} bottom edge`).not.toBe('');
        expect(px[i]![0], `${f} left edge`).not.toBe('');
        expect(px[i]![15], `${f} right edge`).not.toBe('');
      }
      const holes = px.flat().filter((c) => !c).length;
      expect(holes / 256, `${f} hole share`).toBeGreaterThan(0.15);
      expect(holes / 256, `${f} hole share`).toBeLessThan(0.7);
    }
    const [r, , bl] = avg(b.side);
    expect(bl).toBeGreaterThan(r + 40);
  });

  it('never repeats a texture of any other block (side) and the math tops are all different', () => {
    const seen = new Map<string, string>();
    for (const id of Object.keys(ART.blocks) as BlockId[]) {
      const key = JSON.stringify(ART.blocks[id].side);
      expect(seen.has(key), `${id} duplicates ${seen.get(key)}`).toBe(false);
      seen.set(key, id);
    }
    const tops = new Set(MATH_BLOCKS.map((id) => JSON.stringify(ART.blocks[id].top)));
    expect(tops.size).toBe(MATH_BLOCKS.length);
  });

  it('a child can tell the fourteen blocks apart: average side colours differ pairwise', () => {
    const colours = MATH_BLOCKS.map((id) => avg(ART.blocks[id].side));
    for (let i = 0; i < colours.length; i++) {
      for (let j = i + 1; j < colours.length; j++) {
        expect(dist(colours[i]!, colours[j]!), `${MATH_BLOCKS[i]} vs ${MATH_BLOCKS[j]}`).toBeGreaterThanOrEqual(24);
      }
    }
  });

  it('also differ from the word-island blocks they could be mistaken for', () => {
    const pairs: Array<[MathBlockId, BlockId]> = [
      ['number-stone', 'stone'], ['number-stone', 'sandstone'], ['terracotta', 'brick'], ['beam', 'planks'], ['beam', 'wood'],
      ['slate', 'stone'], ['well-stone', 'stone'], ['rock-band', 'sandstone'], ['water-glass', 'glass'], ['rail', 'stone'],
      ['cascade-stone', 'stone'], ['cascade-stone', 'ice'], ['hay', 'wool-yellow'], ['hay', 'sand'], ['crystal', 'diamond-block'], ['crystal', 'ice'],
      ['temple-stone', 'stone'], ['temple-stone', 'lava-rock'], ['market-stall', 'wool-red'], ['market-stall', 'brick'], ['market-stall', 'planks'],
      ['number-lamp', 'glow-stone'], ['number-lamp', 'lantern'],
    ];
    for (const [m, w] of pairs) {
      expect(dist(avg(ART.blocks[m].side), avg(ART.blocks[w].side)), `${m} vs ${w}`).toBeGreaterThanOrEqual(14);
    }
  });

  it('the warm blocks are warm (terracotta, rock-band, beam, number-stone)', () => {
    for (const id of ['terracotta', 'rock-band', 'beam', 'number-stone'] as const) {
      const c = toHex(avg(ART.blocks[id].side));
      expect(hue(c), `${id} hue`).toBeGreaterThanOrEqual(5);
      expect(hue(c), `${id} hue`).toBeLessThanOrEqual(50);
      expect(sat(c), `${id} sat`).toBeGreaterThanOrEqual(0.2);
    }
    const [r, g] = avg(ART.blocks.terracotta.side);
    expect(r).toBeGreaterThan(g + 45);
  });

  it('slate is blue-grey, well-stone is a light grey with moss', () => {
    const [r, , b] = avg(ART.blocks.slate.side);
    expect(b).toBeGreaterThan(r + 12);
    const ws = ART.blocks['well-stone'];
    expect(lum(toHex(avg(ws.side)))).toBeGreaterThan(110);
    const moss = countColour(ws.top, (c) => { const [rr, gg, bb] = rgb(c); return gg > rr + 12 && gg > bb + 12; });
    expect(moss, 'moss pixels on top').toBeGreaterThanOrEqual(2);
  });

  it('number-stone has an engraved digit on its sides and a plain top', () => {
    const side = ART.blocks['number-stone'].side;
    expect(side).toEqual(numberStonePattern(8));
    const px = pixels(side);
    const engr = NUMBER_STONE_COLORS.engrave.toLowerCase();
    let n = 0;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (px[y]![x] === engr) n++;
    expect(n).toBeGreaterThanOrEqual(20);
    expect(n).toBeLessThanOrEqual(60);
    expect(countColour(ART.blocks['number-stone'].top, (c) => c === engr), 'top is plain').toBe(0);
  });

  it('rail: the top has two unbroken steel rails over sleepers on gravel; the side is a track bed', () => {
    const top = pixels(ART.blocks.rail.top);
    const railCols: number[] = [];
    for (let x = 0; x < 16; x++) {
      const col = top.map((row) => row[x]!);
      const uniform = col.every((c) => c === col[0]);
      if (uniform && sat(col[0]!) < 0.25 && lum(col[0]!) > 100) railCols.push(x);
    }
    expect(railCols.length, 'steel rail columns').toBeGreaterThanOrEqual(4);
    // two separate rails: some gap between the first and last rail column, and two groups
    const groups = railCols.filter((x, i) => i === 0 || x - railCols[i - 1]! > 1).length;
    expect(groups).toBe(2);
    expect(railCols[railCols.length - 1]! - railCols[0]!).toBeGreaterThanOrEqual(6);
    // between the rails: wooden sleepers (warm brown) alternate with gravel (grey)
    const mid = Math.round((railCols[0]! + railCols[railCols.length - 1]!) / 2);
    const brown = top.filter((row) => { const c = row[mid]!; return hue(c) >= 15 && hue(c) <= 45 && sat(c) > 0.25; }).length;
    const grey = top.filter((row) => sat(row[mid]!) < 0.2).length;
    expect(brown, 'sleeper rows').toBeGreaterThanOrEqual(4);
    expect(grey, 'gravel rows').toBeGreaterThanOrEqual(4);
    expect(JSON.stringify(ART.blocks.rail.side)).not.toBe(JSON.stringify(ART.blocks.rail.top));
  });

  it('rock-band: the side is horizontal bands of different colours (one band per place value)', () => {
    const px = pixels(ART.blocks['rock-band'].side);
    const modal = px.map((row) => {
      const cnt = new Map<string, number>();
      for (const c of row) cnt.set(c, (cnt.get(c) ?? 0) + 1);
      const [c, n] = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0]!;
      return { c, share: n / 16 };
    });
    expect(modal.filter((m) => m.share >= 0.6).length, 'rows dominated by one colour').toBeGreaterThanOrEqual(12);
    expect(new Set(modal.filter((m) => m.share >= 0.6).map((m) => m.c)).size, 'distinct band colours').toBeGreaterThanOrEqual(4);
    // the bands are warm, red-to-ochre
    for (const m of modal) expect(hue(m.c)).toBeLessThanOrEqual(60);
  });

  it('beam is darker timber than planks and has bolts or braces (a detail colour)', () => {
    const beam = avg(ART.blocks.beam.side);
    const planks = avg(ART.blocks.planks.side);
    expect(lum(toHex(beam))).toBeLessThan(lum(toHex(planks)) - 8);
    expect(distinctColours(ART.blocks.beam.side).size).toBeGreaterThanOrEqual(5);
  });

  it('math block icons (inventory/recipe) are valid and different from each other', () => {
    const icons = MATH_BLOCKS.map((id) => ART.icon(id));
    icons.forEach((s, i) => checkSvg(s, `icon ${MATH_BLOCKS[i]}`));
    expect(new Set(icons).size).toBe(MATH_BLOCKS.length);
  });
});

// ───────────── bosses ─────────────

describe('math bosses', () => {
  it.each(MATH_BOSSES)('%s: valid box model, taller than every mob, sized for the island camera', (k) => {
    const m = ART.bosses[k];
    checkModel(m, `boss ${k}`);
    const tallestMob = Math.max(...MOBS.map((x) => top(ART.mobs[x])));
    expect(top(m)).toBeGreaterThan(tallestMob + 4);
    expect(top(m)).toBeLessThanOrEqual(58);
    expect(bottom(m), 'stands on the ground').toBeGreaterThanOrEqual(-0.5);
    expect(bottom(m)).toBeLessThanOrEqual(2);
    for (const p of m.parts) {
      expect(Math.abs(p.pos[0]) + p.size[0] / 2, `${k}/${p.name} x`).toBeLessThanOrEqual(24);
      expect(p.pos[2] + p.size[2] / 2, `${k}/${p.name} z+`).toBeLessThanOrEqual(26);
      expect(p.pos[2] - p.size[2] / 2, `${k}/${p.name} z-`).toBeGreaterThanOrEqual(-48);
    }
    expect(m.parts.length).toBeGreaterThanOrEqual(8);
    expect(m.parts.length).toBeLessThanOrEqual(34);
  });

  it('all nine differ from each other, from the six word bosses and from the ink dragon', () => {
    const sig = [...MATH_BOSSES, ...WORD_BOSSES].map((k) => JSON.stringify(ART.bosses[k]));
    expect(new Set(sig).size).toBe(MATH_BOSSES.length + WORD_BOSSES.length);
    const portraits = MATH_BOSSES.map((k) => bossPortraitSvg(k));
    expect(new Set(portraits).size).toBe(MATH_BOSSES.length);
    portraits.forEach((p, i) => checkSvg(p, `portrait ${MATH_BOSSES[i]}`));
  });

  it('are friendly: big white-and-dark eyes on a face, no pure black, no scary red/black mix', () => {
    const faces: Partial<Record<BossKind, string>> = {
      'digit-golem': 'head', 'borrow-crow': 'head', 'thunder-engine': 'boiler', 'tower-warden': 'head', 'well-spirit': 'head',
    };
    for (const k of [...MATH_BOSSES, 'ink-dragon'] as BossKind[]) {
      const m = ART.bosses[k];
      const f = part(m, faces[k] ?? 'head').faces.front!;
      expect(countColour(f, (c) => c === '#ffffff'), `${k} eye whites`).toBeGreaterThanOrEqual(6);
      expect(countColour(f, (c) => lum(c) < 70), `${k} pupils`).toBeGreaterThanOrEqual(4);
      expect(allColours(m).map((c) => c.toLowerCase()), `${k} black`).not.toContain('#000000');
      // a smile or a mouth: some pixels in the lower half of the face are darker than the face background
      const rows = pixels(f);
      const lower = rows.slice(Math.floor(rows.length / 2)).flat().filter(Boolean);
      expect(lower.some((c) => lum(c) < 110), `${k} mouth`).toBe(true);
    }
  });

  it('digit-golem: built from numbered blocks that can be knocked out one by one', () => {
    const m = ART.bosses['digit-golem'];
    const digits = named(m, /^digit-\d+$/);
    expect(digits.length).toBeGreaterThanOrEqual(5);
    for (const d of digits) {
      const f = d.faces.front!;
      const l = pixels(f).flat().filter(Boolean).map(lum);
      const mean = l.reduce((a, b) => a + b, 0) / l.length;
      expect(l.filter((x) => x < mean * 0.6).length, `${d.name} engraved pixels`).toBeGreaterThanOrEqual(5);
    }
    // the engraved digits are readable numerals from the shared font
    const glyphs = digits.map((d) => JSON.stringify(d.faces.front));
    expect(new Set(glyphs).size, 'digit blocks show different numbers').toBeGreaterThanOrEqual(3);
    expect(named(m, /^leg-/).length).toBe(2);
    expect(named(m, /^arm-/).length).toBe(2);
  });

  it('borrow-crow: a big friendly crow with a beak and wings that holds a stolen digit', () => {
    const m = ART.bosses['borrow-crow'];
    for (const n of ['head', 'beak', 'wing-l', 'wing-r', 'digit-stolen', 'body']) part(m, n);
    expect(named(m, /^tail-/).length).toBeGreaterThanOrEqual(2);
    expect(named(m, /^leg-/).length).toBe(2);
    const beak = part(m, 'beak').faces.front!;
    const beakHue = hue(toHex(avg(beak)));
    expect(beakHue).toBeGreaterThanOrEqual(25);
    expect(beakHue).toBeLessThanOrEqual(50);
    expect(lum(toHex(avg(part(m, 'body').faces.front!)))).toBeLessThan(110);
    // the beak sticks out in front of the face, the stolen digit hangs from it
    expect(part(m, 'beak').pos[2] + part(m, 'beak').size[2] / 2).toBeGreaterThan(part(m, 'head').pos[2] + part(m, 'head').size[2] / 2);
    expect(part(m, 'digit-stolen').pos[1]).toBeLessThan(part(m, 'beak').pos[1]);
    expect(part(m, 'wing-l').swing).toBeTruthy();
  });

  it('thunder-engine: a locomotive with wheels, a chimney, a puff of steam and two wagons to uncouple', () => {
    const m = ART.bosses['thunder-engine'];
    expect(named(m, /^wheel-/).length).toBeGreaterThanOrEqual(4);
    expect(named(m, /^wagon-\d$/).length).toBe(2);
    expect(named(m, /^coupler-\d$/).length).toBe(2);
    for (const n of ['boiler', 'cab', 'chimney', 'steam']) part(m, n);
    // wagons trail behind the engine, one behind the other
    const w1 = part(m, 'wagon-1');
    const w2 = part(m, 'wagon-2');
    expect(w1.pos[2]).toBeLessThan(part(m, 'cab').pos[2]);
    expect(w2.pos[2]).toBeLessThan(w1.pos[2]);
    // the steam puff is the highest thing
    expect(part(m, 'steam').pos[1]).toBeGreaterThan(part(m, 'chimney').pos[1]);
    // wheels sit on the rails
    for (const w of named(m, /^wheel-/)) expect(w.pos[1] - w.size[1] / 2).toBeLessThanOrEqual(0.6);
  });

  it('tower-warden: stacked floors of an unfinished tower with a friendly builder on top', () => {
    const m = ART.bosses['tower-warden'];
    const floors = named(m, /^floor-\d$/).sort((a, b) => a.pos[1] - b.pos[1]);
    expect(floors.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < floors.length; i++) expect(floors[i]!.pos[1], 'floors stack upward').toBeGreaterThan(floors[i - 1]!.pos[1]);
    const highestFloor = Math.max(...floors.map((f) => f.pos[1] + f.size[1] / 2));
    expect(part(m, 'head').pos[1] - part(m, 'head').size[1] / 2).toBeGreaterThanOrEqual(highestFloor - 0.01);
    for (const n of ['body', 'hat', 'flag-pole', 'flag']) part(m, n);
    expect(part(m, 'flag').pos[1]).toBeGreaterThan(part(m, 'head').pos[1]);
    expect(named(m, /^arm-/).length).toBe(2);
    expect(named(m, /^scaffold-/).length, 'unfinished: scaffolding').toBeGreaterThanOrEqual(1);
  });

  it('well-spirit: a stone well ring with water and a blue spirit rising from it', () => {
    const m = ART.bosses['well-spirit'];
    expect(named(m, /^rim-/).length).toBeGreaterThanOrEqual(4);
    for (const n of ['water', 'body', 'head']) part(m, n);
    const [r, , b] = avg(part(m, 'body').faces.front!);
    expect(b).toBeGreaterThan(r + 40);
    const [wr, , wb] = avg(part(m, 'water').faces.top!);
    expect(wb).toBeGreaterThan(wr + 40);
    expect(part(m, 'head').pos[1]).toBeGreaterThan(part(m, 'body').pos[1]);
    expect(named(m, /^bubble-/).length).toBeGreaterThanOrEqual(2);
    // the rim ring is stone, not blue
    for (const rim of named(m, /^rim-/)) expect(sat(toHex(avg(rim.faces.all)))).toBeLessThan(0.35);
  });

  it('portraits are cached per boss', () => {
    expect(bossPortraitSvg('digit-golem')).toBe(bossPortraitSvg('digit-golem'));
  });
});

// ───────────── skins ─────────────

describe('math skins', () => {
  it.each(MATH_SKINS)('%s keeps the classic proportions and stands 32 units tall', (s) => {
    const m = ART.avatar(s);
    checkModel(m, `avatar ${s}`);
    const get = (n: string) => part(m, n);
    expect(get('head').size).toEqual([8, 8, 8]);
    expect(get('body').size).toEqual([8, 12, 4]);
    for (const n of ['arm-l', 'arm-r', 'leg-l', 'leg-r']) expect(get(n).size).toEqual([4, 12, 4]);
    expect(get('head').pos[1] + 4).toBe(32);
    expect(ART.avatar(s)).toBe(m);
  });

  it('every one of the 20 skins looks different (model and preview)', () => {
    const all = [...WORD_SKINS, ...MATH_SKINS];
    expect(new Set(all.map((s) => JSON.stringify(ART.avatar(s)))).size).toBe(20);
    expect(new Set(all.map((s) => skinPreviewSvg(s))).size).toBe(20);
    for (const s of MATH_SKINS) checkSvg(skinPreviewSvg(s), `skin ${s}`);
  });

  it('each math skin has its own signature accessory and a body colour of its biome', () => {
    const extras = (s: MathSkinId) => ART.avatar(s).parts.filter((p) => !/^(head|body|arm-[lr]|leg-[lr])$/.test(p.name));
    for (const s of MATH_SKINS) expect(extras(s).length, `${s} accessories`).toBeGreaterThanOrEqual(2);
    const names = MATH_SKINS.map((s) => extras(s).map((p) => p.name).sort().join(','));
    expect(new Set(names).size, 'accessory sets are all different').toBe(MATH_SKINS.length);
    const shirt = (s: MathSkinId) => toHex(avg(part(ART.avatar(s), 'body').faces.back!));
    expect(hue(shirt('canyon-ranger'))).toBeLessThanOrEqual(30); // red / ochre
    expect(hue(shirt('rail-rider'))).toBeGreaterThanOrEqual(190); // blue
    expect(hue(shirt('rail-rider'))).toBeLessThanOrEqual(240);
    expect(hue(shirt('well-keeper'))).toBeGreaterThanOrEqual(160); // teal
    expect(hue(shirt('well-keeper'))).toBeLessThanOrEqual(200);
    expect(hue(shirt('digit-miner'))).toBeGreaterThanOrEqual(25); // sandstone tan
    expect(hue(shirt('digit-miner'))).toBeLessThanOrEqual(50);
  });

  it('digit-miner wears a numbered block on its hat and a digit on the chest', () => {
    const m = ART.avatar('digit-miner');
    const hat = named(m, /^digit-/);
    expect(hat.length).toBeGreaterThanOrEqual(1);
    expect(hat[0]!.pos[1]).toBeGreaterThan(part(m, 'head').pos[1] + 3);
    const chest = pixels(part(m, 'body').faces.front!).flat().filter(Boolean);
    const mean = chest.map(lum).reduce((a, b) => a + b, 0) / chest.length;
    expect(chest.filter((c) => lum(c) < mean * 0.7).length).toBeGreaterThanOrEqual(8);
  });

  it('heads sit on bodies: no accessory floats away from the avatar', () => {
    for (const s of MATH_SKINS) {
      for (const p of ART.avatar(s).parts) {
        expect(Math.abs(p.pos[0]) + p.size[0] / 2, `${s}/${p.name} x`).toBeLessThanOrEqual(10);
        expect(p.pos[1] - p.size[1] / 2, `${s}/${p.name} y`).toBeGreaterThanOrEqual(-0.01);
        expect(p.pos[1] + p.size[1] / 2, `${s}/${p.name} y`).toBeLessThanOrEqual(40);
        expect(Math.abs(p.pos[2]) + p.size[2] / 2, `${s}/${p.name} z`).toBeLessThanOrEqual(9);
      }
    }
  });
});

// ───────────── island palettes ─────────────

describe('islandPalette', () => {
  const HEX = /^#[0-9a-f]{6}$/i;
  it.each(['word', 'math'] as IslandId[])('%s: valid colours and a real rim block', (id) => {
    const p = ART.islandPalette(id);
    for (const k of ['skyTop', 'skyBottom', 'fog', 'cloud', 'nightTint'] as const) expect(p[k], k).toMatch(HEX);
    expect(Object.keys(ART.blocks)).toContain(p.rim);
    expect(Object.keys(p).sort()).toEqual(['cloud', 'fog', 'nightTint', 'rim', 'skyBottom', 'skyTop']);
  });
  it('the word island keeps exactly the look it has today (sky.ts day colours)', () => {
    const p = ART.islandPalette('word');
    expect(p.skyTop.toLowerCase()).toBe('#4aa3f0');
    expect(p.skyBottom.toLowerCase()).toBe('#e9f6ff');
    expect(p.fog.toLowerCase()).toBe('#a9dcff');
    expect(p.cloud.toLowerCase()).toBe('#ffffff');
    expect(p.rim).toBe('dirt');
  });
  it('the math island is clearly a different place: warm sky, terracotta rim, readable gradient', () => {
    const w = ART.islandPalette('word');
    const m = ART.islandPalette('math');
    expect(m).not.toEqual(w);
    expect(m.rim).toBe('terracotta');
    expect(hue(m.skyTop)).toBeLessThanOrEqual(45);
    expect(hue(m.skyTop)).toBeGreaterThanOrEqual(10);
    expect(lum(m.skyBottom)).toBeGreaterThan(lum(m.skyTop));
    expect(lum(m.cloud)).toBeGreaterThanOrEqual(lum(m.skyBottom) - 5);
    expect(lum(m.nightTint)).toBeLessThan(lum(m.skyTop) - 60);
    expect(dist(rgb(m.skyTop), rgb(w.skyTop))).toBeGreaterThan(80);
    // the fog sits between the top and the bottom of the sky (no dark smudge at the horizon)
    expect(lum(m.fog)).toBeGreaterThan(lum(m.skyTop) - 5);
  });
  it('is stable across calls', () => {
    expect(ART.islandPalette('math')).toEqual(ART.islandPalette('math'));
  });
});

// ───────────── biome backgrounds ─────────────

describe('math biome backgrounds', () => {
  it('each math biome has its own tiled background, different from every word biome', () => {
    const css = [...WORD_BIOMES, ...MATH_BIOMES].map((b) => bgPatternCss(b));
    expect(new Set(css).size).toBe(WORD_BIOMES.length + MATH_BIOMES.length);
    for (const b of MATH_BIOMES) {
      const c = bgPatternCss(b);
      expect(c).toContain('background-image:url(');
      expect(c).toContain('image-rendering:pixelated');
      expect(c).not.toContain('"');
    }
  });
});

// ───────────── UI svgs ─────────────

describe('digit font and number stones', () => {
  // an independent oracle: the 3x5 numerals written out by hand
  const ORACLE: Record<number, string[]> = {
    0: ['###', '#.#', '#.#', '#.#', '###'],
    1: ['.#.', '##.', '.#.', '.#.', '###'],
    2: ['###', '..#', '###', '#..', '###'],
    3: ['###', '..#', '###', '..#', '###'],
    4: ['#.#', '#.#', '###', '..#', '..#'],
    5: ['###', '#..', '###', '..#', '###'],
    6: ['###', '#..', '###', '#.#', '###'],
    7: ['###', '..#', '..#', '.#.', '.#.'],
    8: ['###', '#.#', '###', '#.#', '###'],
    9: ['###', '#.#', '###', '..#', '###'],
  };
  it('DIGIT_FONT matches the hand-written numerals', () => {
    for (let d = 0; d <= 9; d++) expect(DIGIT_FONT[d], `digit ${d}`).toEqual(ORACLE[d]);
    expect(new Set(Object.values(DIGIT_FONT).map((g) => g.join('|'))).size).toBe(10);
  });

  it.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])('numberStoneSvg(%i) is a valid svg that shows exactly that numeral', (d) => {
    checkSvg(numberStoneSvg(d), `stone ${d}`);
    const r = numberStoneRaster(d);
    const { x, y, scale } = NUMBER_STONE_GLYPH;
    const engr = NUMBER_STONE_COLORS.engrave.toLowerCase();
    for (let j = 0; j < 5; j++) {
      for (let i = 0; i < 3; i++) {
        const on = ORACLE[d]![j]![i] === '#';
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            expect(at(r, x + i * scale + sx, y + j * scale + sy) === engr, `digit ${d} cell ${i},${j}`).toBe(on);
          }
        }
      }
    }
    // nothing else on the stone uses the engraving colour
    expect(countR(r, (c) => c === engr)).toBe(ORACLE[d]!.join('').split('').filter((c) => c === '#').length * scale * scale);
  });

  it('the ten stones are all different, the same size, and the numeral reads at 40px (>= 3 px per cell at 16 px)', () => {
    const svgs = Array.from({ length: 10 }, (_, d) => numberStoneSvg(d));
    expect(new Set(svgs).size).toBe(10);
    const sizes = new Set(svgs.map((s) => vbSize(checkSvg(s, 'size')).join('x')));
    expect(sizes.size).toBe(1);
    expect(NUMBER_STONE_GLYPH.scale).toBeGreaterThanOrEqual(2);
  });

  it('anything that is not a digit 0-9 gives a blank stone, never a crash', () => {
    const blank = numberStoneSvg(Number.NaN);
    for (const bad of [-1, 10, 3.5, Number.POSITIVE_INFINITY, 12345]) expect(numberStoneSvg(bad)).toBe(blank);
    checkSvg(blank, 'blank stone');
    for (let d = 0; d < 10; d++) expect(blank).not.toBe(numberStoneSvg(d));
    const r = numberStoneRaster(Number.NaN);
    expect(countR(r, (c) => c === NUMBER_STONE_COLORS.engrave.toLowerCase())).toBe(0);
  });

  it('is cached', () => {
    expect(numberStoneSvg(4)).toBe(numberStoneSvg(4));
  });
});

describe('cart, tower floor, portal, island tabs', () => {
  it('cartSvg: a friendly minecart with wheels and a pile of ore', () => {
    const svg = cartSvg();
    const [w, h] = vbSize(checkSvg(svg, 'cart'));
    expect(w).toBeGreaterThan(h);
    expect(w).toBeLessThanOrEqual(48);
    const r = cartRaster();
    expect(r.w).toBe(w);
    expect(r.h).toBe(h);
    expect(new Set(r.px.filter(Boolean)).size).toBeGreaterThanOrEqual(8);
    // two wheels: the bottom rows have two separate runs of dark-grey wheel pixels
    const wheelRow = r.h - 3;
    let runs = 0;
    let prev = false;
    for (let x = 0; x < r.w; x++) {
      const c = at(r, x, wheelRow);
      const on = !!c && lum(c) < 90 && c !== '#2a2118';
      if (on && !prev) runs++;
      prev = on;
    }
    expect(runs, 'wheel runs').toBeGreaterThanOrEqual(2);
    expect(countR(r, (c) => hue(c) >= 38 && hue(c) <= 55 && sat(c) > 0.6 && lum(c) > 150), 'gold ore').toBeGreaterThanOrEqual(3);
  });

  it('towerFloorSvg: a brick floor with a window and timber beams, wide and short so floors stack', () => {
    const svg = towerFloorSvg();
    const [w, h] = vbSize(checkSvg(svg, 'floor'));
    expect(w).toBeGreaterThan(h);
    expect(w).toBeLessThanOrEqual(48);
    const r = towerFloorRaster();
    expect(countR(r, (c) => hue(c) >= 180 && hue(c) <= 215 && lum(c) > 120), 'window glass').toBeGreaterThanOrEqual(4);
    expect(countR(r, (c) => hue(c) >= 15 && hue(c) <= 40 && lum(c) < 130 && sat(c) > 0.3), 'timber').toBeGreaterThanOrEqual(16);
    // stacking two floors keeps the seam symmetric: the top row and bottom row (below the outline) are the same beam colours
    const topRow = Array.from({ length: r.w - 2 }, (_, x) => at(r, x + 1, 1)).filter(Boolean);
    const botRow = Array.from({ length: r.w - 2 }, (_, x) => at(r, x + 1, r.h - 2)).filter(Boolean);
    expect(topRow.length).toBeGreaterThan(0);
    expect(new Set(topRow).size).toBeLessThanOrEqual(3);
    expect(new Set(botRow).size).toBeLessThanOrEqual(3);
  });

  it('portalSvg: an arch taller than wide, left-right symmetric, with a glowing swirl inside', () => {
    const svg = portalSvg();
    const [w, h] = vbSize(checkSvg(svg, 'portal'));
    expect(h).toBeGreaterThan(w);
    expect(h).toBeLessThanOrEqual(48);
    const r = portalRaster();
    for (let y = 0; y < r.h; y++) {
      for (let x = 0; x < Math.floor(r.w / 2); x++) {
        expect(!!at(r, x, y), `silhouette ${x},${y}`).toBe(!!at(r, r.w - 1 - x, y));
      }
    }
    const glow = countR(r, (c) => lum(c) > 150 && sat(c) > 0.35);
    expect(glow, 'glowing swirl pixels').toBeGreaterThanOrEqual(30);
    expect(countR(r, (c) => hue(c) >= 160 && hue(c) <= 200 && sat(c) > 0.4), 'turquoise').toBeGreaterThanOrEqual(15);
    expect(countR(r, (c) => hue(c) >= 38 && hue(c) <= 55 && sat(c) > 0.5), 'gold').toBeGreaterThanOrEqual(6);
    // the archway is open at the bottom (floor line stays in the frame, but the centre of the bottom row is the swirl, not stone)
    expect(at(r, Math.floor(r.w / 2), 4)).not.toBe('');
  });

  it('islandTabSvg: two different, same-size, valid icons (pencil block and number block)', () => {
    const word = islandTabSvg('word');
    const math = islandTabSvg('math');
    const dw = checkSvg(word, 'tab word');
    const dm = checkSvg(math, 'tab math');
    expect(word).not.toBe(math);
    expect(vbSize(dw)).toEqual(vbSize(dm));
    expect(vbSize(dw)[0]).toBeLessThanOrEqual(48);
    const rw = islandTabRaster('word');
    const rm = islandTabRaster('math');
    // the word tab is grass-green topped; the math tab is warm sandstone and carries the engraved numeral colour
    expect(countR(rw, (c) => hue(c) >= 85 && hue(c) <= 140 && sat(c) > 0.4)).toBeGreaterThanOrEqual(20);
    // the engraved numeral shows on the cube faces as dark warm-brown pixels (the outline colour excluded)
    expect(countR(rm, (c) => c !== '#2a2118' && hue(c) >= 20 && hue(c) <= 50 && lum(c) < 90)).toBeGreaterThanOrEqual(10);
    expect(countR(rm, (c) => hue(c) >= 85 && hue(c) <= 140 && sat(c) > 0.4)).toBe(0);
  });

  it('all of them are stable across calls', () => {
    expect(cartSvg()).toBe(cartSvg());
    expect(towerFloorSvg()).toBe(towerFloorSvg());
    expect(portalSvg()).toBe(portalSvg());
    expect(islandTabSvg('math')).toBe(islandTabSvg('math'));
  });
});

describe('wellSvg (parts, filled)', () => {
  const water = new Set(WELL_COLORS.water.map((c) => c.toLowerCase()));
  const dry = new Set(WELL_COLORS.dry.map((c) => c.toLowerCase()));
  const isWater = (c: string): boolean => water.has(c);
  const isDry = (c: string): boolean => dry.has(c);

  it('is a valid, square, small svg for every n up to 12 and every fill', () => {
    for (let n = 1; n <= 12; n++) {
      for (let k = 0; k <= n; k++) {
        const doc = checkSvg(wellSvg(n, k), `well ${k}/${n}`);
        const [w, h] = vbSize(doc);
        expect(w).toBe(h);
        expect(w).toBeLessThanOrEqual(48);
      }
    }
  });

  it('water share equals filled/parts within a few percent (sector areas are equal)', () => {
    for (const n of [2, 3, 4, 5, 6, 7, 8, 10, 12]) {
      for (let k = 0; k <= n; k++) {
        const r = wellRaster(n, k);
        const wc = countR(r, isWater);
        const dc = countR(r, isDry);
        expect(wc + dc, `${k}/${n} interior`).toBeGreaterThan(300);
        expect(wc / (wc + dc), `${k}/${n}`).toBeCloseTo(k / n, 1);
        expect(Math.abs(wc / (wc + dc) - k / n), `${k}/${n}`).toBeLessThan(0.05);
      }
    }
  });

  it('water share is right for every n from 2 to 16 and every fill (exhaustive)', () => {
    for (let n = 2; n <= 16; n++) {
      for (let k = 0; k <= n; k++) {
        const r = wellRaster(n, k);
        const wc = countR(r, isWater);
        const dc = countR(r, isDry);
        expect(wc + dc, `${k}/${n} interior`).toBeGreaterThan(250);
        expect(Math.abs(wc / (wc + dc) - k / n), `${k}/${n}`).toBeLessThan(0.065);
        if (k === 0) expect(wc, `${k}/${n} dry`).toBe(0);
        if (k === n) expect(dc, `${k}/${n} full`).toBe(0);
      }
    }
  });

  it('every sector is the same size: one filled part is 1/n of a full well', () => {
    for (const n of [2, 3, 4, 6, 8, 12]) {
      const one = countR(wellRaster(n, 1), isWater);
      const full = countR(wellRaster(n, n), isWater);
      expect(Math.abs(one - full / n) / (full / n), `n=${n}`).toBeLessThan(0.18);
    }
  });

  it('fills clockwise from twelve o\'clock: half a well is the right half, a quarter is the upper right', () => {
    const half = wellRaster(4, 2);
    const mid = half.w / 2;
    for (let y = 0; y < half.h; y++) for (let x = 0; x < half.w; x++) if (isWater(at(half, x, y))) expect(x + 0.5, `half ${x},${y}`).toBeGreaterThanOrEqual(mid - 1);
    const quarter = wellRaster(4, 1);
    for (let y = 0; y < quarter.h; y++) {
      for (let x = 0; x < quarter.w; x++) {
        if (isWater(at(quarter, x, y))) {
          expect(x + 0.5, `q x ${x},${y}`).toBeGreaterThanOrEqual(mid - 1);
          expect(y + 0.5, `q y ${x},${y}`).toBeLessThanOrEqual(mid + 1);
        }
      }
    }
  });

  it('shows the n parts: dividers appear between sectors (and not for a single part)', () => {
    const div = WELL_COLORS.divider.toLowerCase();
    expect(countR(wellRaster(1, 0), (c) => c === div)).toBe(0);
    expect(countR(wellRaster(2, 0), (c) => c === div)).toBeGreaterThan(10);
    expect(countR(wellRaster(8, 0), (c) => c === div)).toBeGreaterThan(countR(wellRaster(4, 0), (c) => c === div));
    expect(countR(wellRaster(8, 3), (c) => c === div)).toBe(countR(wellRaster(8, 0), (c) => c === div));
  });

  it('clamps nonsense instead of throwing', () => {
    expect(wellSvg(4, 9)).toBe(wellSvg(4, 4));
    expect(wellSvg(4, -2)).toBe(wellSvg(4, 0));
    expect(wellSvg(0, 0)).toBe(wellSvg(1, 0));
    expect(wellSvg(-3, 1)).toBe(wellSvg(1, 1));
    expect(wellSvg(4.9, 1.9)).toBe(wellSvg(4, 1));
    expect(wellSvg(Number.NaN, Number.NaN)).toBe(wellSvg(1, 0));
    expect(wellSvg(50, 3)).toBe(wellSvg(16, 3));
    checkSvg(wellSvg(Number.POSITIVE_INFINITY, 1), 'inf');
  });

  it('empty, partly full and full wells are all different pictures', () => {
    const s = new Set([wellSvg(4, 0), wellSvg(4, 1), wellSvg(4, 2), wellSvg(4, 3), wellSvg(4, 4)]);
    expect(s.size).toBe(5);
    expect(wellSvg(3, 1)).not.toBe(wellSvg(6, 2));
  });

  it('a full well sparkles (an extra highlight colour a partly filled one lacks)', () => {
    const colours = (r: Raster) => new Set(r.px.filter(Boolean));
    const full = colours(wellRaster(4, 4));
    const part = colours(wellRaster(4, 3));
    expect([...full].some((c) => !part.has(c))).toBe(true);
  });
});

describe('fuseSvg (progress)', () => {
  const rope = new Set(FUSE_COLORS.rope.map((c) => c.toLowerCase()));
  const ash = new Set(FUSE_COLORS.ash.map((c) => c.toLowerCase()));
  const spark = new Set(FUSE_COLORS.spark.map((c) => c.toLowerCase()));
  const steps = Array.from({ length: FUSE_STEPS + 1 }, (_, i) => i / FUSE_STEPS);

  it('every step is a valid svg of the same size, short and wide', () => {
    const sizes = new Set<string>();
    for (const p of steps) {
      const doc = checkSvg(fuseSvg(p), `fuse ${p}`);
      sizes.add(vbSize(doc).join('x'));
    }
    expect(sizes.size).toBe(1);
    const [w, h] = vbSize(checkSvg(fuseSvg(0), 'fuse'));
    expect(w).toBeGreaterThan(h * 3);
    expect(w).toBeLessThanOrEqual(80);
  });

  it('burns monotonically: rope shrinks, ash grows, the spark only moves one way', () => {
    let lastRope = Infinity;
    let lastAsh = -1;
    let lastX = -1;
    for (const p of steps) {
      const r = fuseRaster(p);
      const ropeN = countR(r, (c) => rope.has(c));
      const ashN = countR(r, (c) => ash.has(c));
      let sx = -1;
      let n = 0;
      for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (spark.has(at(r, x, y))) { sx += x; n++; }
      const cx = n ? (sx + 1) / n : -1;
      expect(ropeN, `rope at ${p}`).toBeLessThanOrEqual(lastRope);
      expect(ashN, `ash at ${p}`).toBeGreaterThanOrEqual(lastAsh);
      if (cx >= 0) {
        expect(cx, `spark at ${p}`).toBeGreaterThanOrEqual(lastX);
        lastX = cx;
      }
      lastRope = ropeN;
      lastAsh = ashN;
    }
  });

  it('starts all rope with a spark at the far end, ends all ash with the spark out', () => {
    const start = fuseRaster(0);
    const end = fuseRaster(1);
    expect(countR(start, (c) => ash.has(c))).toBe(0);
    expect(countR(start, (c) => spark.has(c)), 'lit at the start').toBeGreaterThan(0);
    expect(countR(end, (c) => rope.has(c))).toBe(0);
    expect(countR(end, (c) => spark.has(c)), 'no flame left at the end').toBe(0);
    expect(countR(end, (c) => ash.has(c))).toBeGreaterThan(10);
  });

  it('the fuse is attached to a little powder keg (friendly, not a bomb): a wood-banded barrel at the end', () => {
    const r = fuseRaster(0);
    expect(countR(r, (c) => hue(c) >= 15 && hue(c) <= 40 && sat(c) > 0.3), 'barrel wood').toBeGreaterThan(20);
    expect(countR(r, (c) => lum(c) < 20 && c !== '#2a2118'), 'no black bomb body').toBe(0);
  });

  it('clamps progress and rounds to a fixed number of steps (so at most FUSE_STEPS+1 distinct images)', () => {
    expect(fuseSvg(-0.5)).toBe(fuseSvg(0));
    expect(fuseSvg(7)).toBe(fuseSvg(1));
    expect(fuseSvg(Number.NaN)).toBe(fuseSvg(0));
    expect(fuseSvg(Number.NEGATIVE_INFINITY)).toBe(fuseSvg(0));
    expect(fuseSvg(Number.POSITIVE_INFINITY)).toBe(fuseSvg(1));
    const distinct = new Set(Array.from({ length: 1000 }, (_, i) => fuseSvg(i / 999)));
    expect(distinct.size).toBeLessThanOrEqual(FUSE_STEPS + 1);
    expect(distinct.size).toBeGreaterThanOrEqual(FUSE_STEPS);
  });

  it('no numbers or digits anywhere: the fuse never shows a countdown', () => {
    for (const p of steps) expect(fuseSvg(p).replace(/<[^>]*>/g, '')).toBe('');
  });
});

describe('confusable red-brown blocks (round summary shows terracotta next to brick)', () => {
  const reds: BlockId[] = ['terracotta', 'brick', 'lava-rock', 'wool-red', 'dirt', 'planks'];
  const sideDist = (a: BlockId, b: BlockId): number => dist(avg(ART.blocks[a].side), avg(ART.blocks[b].side));
  it('terracotta and brick differ by structure: brick has light mortar, terracotta has none', () => {
    const light = (id: BlockId): number => pixels(ART.blocks[id].side).flat().filter((c) => c && lum(c) > 170).length;
    expect(light('brick')).toBeGreaterThanOrEqual(40);
    expect(light('terracotta')).toBeLessThanOrEqual(10);
  });
  it('terracotta vs brick: icon cubes differ in at least a quarter of the opaque pixels', () => {
    const a = cubeRaster(ART.blocks.terracotta);
    const b = cubeRaster(ART.blocks.brick);
    let opaque = 0;
    let diff = 0;
    for (let i = 0; i < a.px.length; i++) {
      if (!a.px[i] && !b.px[i]) continue;
      opaque++;
      if (a.px[i] !== b.px[i]) diff++;
    }
    expect(opaque).toBeGreaterThan(300);
    expect(diff / opaque).toBeGreaterThanOrEqual(0.25);
  });
  it('no two red-brown block sides share a near-identical average colour', () => {
    for (let i = 0; i < reds.length; i++) for (let j = i + 1; j < reds.length; j++) {
      expect(sideDist(reds[i]!, reds[j]!), `${reds[i]} vs ${reds[j]}`).toBeGreaterThanOrEqual(14);
    }
  });
});
