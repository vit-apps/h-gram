// @vitest-environment happy-dom
/**
 * Phase 2 art (block-artist, task ART2): 6 blocks, 4 math bosses and the ink dragon, 6 skins, and the icons
 * (table grid, citadel key, lanterns, the six stations, the three tier ores). Properties only: shape, palette,
 * identity features, friendliness, determinism. The fun review judges the look.
 */
import { describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { BlockId, CitadelStation, CitadelTier, MathSkinId, SkinId } from '../../../src/core/types';
import type { BossKind, MathBossKind } from '../../../src/app/contracts';
import type { BoxPart, Pattern, VoxelModel } from '../../../src/art/types';
import {
  ART, bgPatternCss, bossPortraitSvg, citadelKeyRaster, citadelKeySvg, lanternRaster, lanternSvg, skinPreviewSvg,
  stationIconRaster, stationIconSvg, tableGridRaster, tableGridSvg, tierOreRaster, tierOreSvg,
} from '../../../src/art';
import { createDevArt } from '../../../src/world/dev-art';

const P2_BLOCKS: BlockId[] = ['cascade-stone', 'hay', 'crystal', 'temple-stone', 'market-stall', 'number-lamp'];
const P2_BOSSES: MathBossKind[] = ['mist-serpent', 'raging-bull', 'web-weaver', 'trickster-merchant'];
const P2_SKINS: SkinId[] = ['falls-diver', 'fence-builder', 'beam-keeper', 'village-hero', 'table-master', 'citadel-knight'];
const STATIONS: CitadelStation[] = ['bridge', 'duel', 'detective', 'forge', 'arena', 'scroll'];
const TIERS: CitadelTier[] = ['stone', 'iron', 'diamond'];
const WORD_BOSSES: BossKind[] = ['sand-worm', 'treant', 'yeti', 'stone-giant', 'cave-dragon', 'fire-king'];
const MOBS = ['slime', 'skeleton', 'spider', 'zombie', 'ghost', 'golem'] as const;

// ───────────── helpers ─────────────

type RGB = [number, number, number];
const rgb = (c: string): RGB => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const lum = (c: string): number => { const [r, g, b] = rgb(c); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const sat = (c: string): number => { const [r, g, b] = rgb(c); const mx = Math.max(r, g, b); return mx === 0 ? 0 : (mx - Math.min(r, g, b)) / mx; };
function hue(c: string): number {
  const [r, g, b] = rgb(c);
  const mx = Math.max(r, g, b);
  const d = mx - Math.min(r, g, b);
  if (d === 0) return 0;
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}
const dist = (a: RGB, b: RGB): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const toHex = (v: RGB): string => `#${v.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;

function pixels(p: Pattern): string[][] {
  return p.rows.map((row) => [...row].map((ch) => (ch === '.' ? '' : p.palette[ch]!.toLowerCase())));
}
function avg(p: Pattern): RGB {
  let n = 0;
  const s: RGB = [0, 0, 0];
  for (const row of pixels(p)) for (const c of row) if (c) { const v = rgb(c); s[0] += v[0]; s[1] += v[1]; s[2] += v[2]; n++; }
  return [s[0] / n, s[1] / n, s[2] / n];
}
const count = (p: Pattern, pred: (c: string) => boolean): number => pixels(p).flat().filter((c) => c && pred(c)).length;
const colCount = (p: Pattern, x: number, pred: (c: string) => boolean): number => pixels(p).filter((row) => row[x] && pred(row[x]!)).length;
const rowCount = (p: Pattern, y: number, pred: (c: string) => boolean): number => pixels(p)[y]!.filter((c) => c && pred(c)).length;
const isWater = (c: string): boolean => { const [r, , b] = rgb(c); return b > r + 40 && lum(c) > 130; };

const part = (m: VoxelModel, name: string): BoxPart => {
  const p = m.parts.find((x) => x.name === name);
  expect(p, `part ${name}`).toBeTruthy();
  return p!;
};
const named = (m: VoxelModel, re: RegExp): BoxPart[] => m.parts.filter((p) => re.test(p.name));
const top = (m: VoxelModel): number => Math.max(...m.parts.map((p) => p.pos[1] + p.size[1] / 2));
const bottom = (m: VoxelModel): number => Math.min(...m.parts.map((p) => p.pos[1] - p.size[1] / 2));
const allColours = (m: VoxelModel): string[] => m.parts.flatMap((p) => Object.values(p.faces).flatMap((f) => Object.values((f as Pattern).palette)));
const modelAvg = (p: BoxPart, face: 'front' | 'back' | 'top' | 'all' = 'front'): RGB => avg(p.faces[face] ?? p.faces.all);

const LATIN = /[A-Za-z]/;
function checkSvg(svg: string, label: string): Document {
  expect(svg.startsWith('<svg'), label).toBe(true);
  expect(svg.endsWith('</svg>'), label).toBe(true);
  expect(svg, label).not.toMatch(/<text|<title|<desc|aria-label|<script|<foreignObject|<image|href=/i);
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(doc.querySelector('parsererror'), `${label}: parse error`).toBeNull();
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
/** Transparent pixels that cannot reach the border through transparent pixels: the holes (a key's bow, a lens). */
function enclosed(r: Raster): number {
  const seen = new Set<number>();
  const stack: number[] = [];
  const push = (x: number, y: number): void => {
    if (x < 0 || y < 0 || x >= r.w || y >= r.h || at(r, x, y) || seen.has(y * r.w + x)) return;
    seen.add(y * r.w + x);
    stack.push(y * r.w + x);
  };
  for (let x = 0; x < r.w; x++) { push(x, 0); push(x, r.h - 1); }
  for (let y = 0; y < r.h; y++) { push(0, y); push(r.w - 1, y); }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % r.w;
    const y = Math.floor(i / r.w);
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
  }
  let holes = 0;
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (!at(r, x, y) && !seen.has(y * r.w + x)) holes++;
  return holes;
}

// ───────────── hygiene ─────────────

describe('phase 2 art hygiene', () => {
  const artDir = join(__dirname, '..', '..', '..', 'src', 'art');
  const files = [
    ...readdirSync(artDir).filter((f) => f.endsWith('.ts')).map((f) => join(artDir, f)),
    join(__dirname, '..', '..', '..', 'src', 'world', 'dev-art.ts'),
  ];
  it('no PLACEHOLDER(p2) marker and no stand-in comment is left in the art files', () => {
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toContain('PLACEHOLDER(p2)');
      expect(text, f).not.toMatch(/stand-in/i);
    }
  });
  it('the art tests carry no PHASE2_STANDIN filter any more', () => {
    for (const f of readdirSync(__dirname).filter((x) => x.endsWith('.test.ts') && x !== 'phase2-art.test.ts')) {
      expect(readFileSync(join(__dirname, f), 'utf8'), f).not.toContain('PHASE2_STANDIN');
    }
  });
  it('is deterministic: a fresh module load builds identical phase-2 art', async () => {
    const snap = (a: typeof ART) => JSON.stringify([
      P2_BLOCKS.map((b) => a.blocks[b]), [...P2_BOSSES, 'ink-dragon' as BossKind].map((b) => a.bosses[b]), P2_SKINS.map((s) => a.avatar(s)),
      P2_BLOCKS.map((b) => a.icon(b)),
    ]);
    const before = snap(ART);
    const svgs = JSON.stringify([tableGridSvg(), citadelKeySvg(), lanternSvg(true), lanternSvg(false), STATIONS.map(stationIconSvg), TIERS.map(tierOreSvg)]);
    vi.resetModules();
    const fresh = await import('../../../src/art');
    expect(snap(fresh.ART)).toBe(before);
    expect(JSON.stringify([
      fresh.tableGridSvg(), fresh.citadelKeySvg(), fresh.lanternSvg(true), fresh.lanternSvg(false), STATIONS.map(fresh.stationIconSvg), TIERS.map(fresh.tierOreSvg),
    ])).toBe(svgs);
  });
});

// ───────────── blocks ─────────────

describe('phase 2 blocks', () => {
  it('every phase-2 block has its own side, top and icon (none reuses an older texture)', () => {
    const others = (Object.keys(ART.blocks) as BlockId[]).filter((b) => !P2_BLOCKS.includes(b));
    for (const id of P2_BLOCKS) {
      for (const face of ['top', 'side'] as const) {
        const key = JSON.stringify(ART.blocks[id][face]);
        for (const o of others) expect(key, `${id}/${face} equals ${o}/${face}`).not.toBe(JSON.stringify(ART.blocks[o][face]));
      }
    }
    const sides = P2_BLOCKS.map((b) => JSON.stringify(ART.blocks[b].side));
    expect(new Set(sides).size).toBe(6);
    const icons = P2_BLOCKS.map((b) => ART.icon(b));
    expect(new Set(icons).size).toBe(6);
    icons.forEach((s, i) => checkSvg(s, `icon ${P2_BLOCKS[i]}`));
  });

  it('every phase-2 block has a distinct top, side and bottom', () => {
    for (const id of P2_BLOCKS) {
      const b = ART.blocks[id];
      expect(new Set([JSON.stringify(b.top), JSON.stringify(b.side), JSON.stringify(b.bottom)]).size, id).toBe(3);
    }
  });

  it('cascade-stone: teal wet rock with three streaks of falling water and foam at the foot', () => {
    const b = ART.blocks['cascade-stone'];
    const [r, g, bl] = avg(b.side);
    expect(bl).toBeGreaterThan(r + 25);
    expect(g).toBeGreaterThan(r + 15);
    const streaks = Array.from({ length: 16 }, (_, x) => x).filter((x) => colCount(b.side, x, isWater) >= 9);
    expect(streaks.length, 'water columns').toBeGreaterThanOrEqual(3);
    const foam = pixels(b.side)[15]!.filter((c) => c && lum(c) > 200).length;
    expect(foam, 'foam on the bottom row').toBeGreaterThanOrEqual(4);
    // the top is wet flagstone with puddles, not streaks
    expect(count(b.top, isWater)).toBeGreaterThanOrEqual(8);
    expect(Array.from({ length: 16 }, (_, x) => x).filter((x) => colCount(b.top, x, isWater) >= 9).length).toBe(0);
  });

  it('hay: a golden bale with straw strands and two twine bands around it', () => {
    const b = ART.blocks.hay;
    const c = toHex(avg(b.side));
    expect(hue(c)).toBeGreaterThanOrEqual(35);
    expect(hue(c)).toBeLessThanOrEqual(55);
    expect(sat(c)).toBeGreaterThanOrEqual(0.35);
    const twine = (x: string): boolean => lum(x) < 100 && hue(x) >= 15 && hue(x) <= 45;
    const bands = Array.from({ length: 16 }, (_, x) => x).filter((x) => colCount(b.side, x, twine) >= 12);
    expect(bands.length, 'twine columns').toBeGreaterThanOrEqual(4);
    const groups = bands.filter((x, i) => i === 0 || x - bands[i - 1]! > 1).length;
    expect(groups, 'two bands').toBe(2);
    const topBands = Array.from({ length: 16 }, (_, y) => y).filter((y) => rowCount(b.top, y, twine) >= 12);
    expect(topBands.length, 'twine rows on top').toBeGreaterThanOrEqual(4);
    expect(distinctColours(b.side)).toBeGreaterThanOrEqual(6);
  });

  it('crystal: an opaque cyan block that glows, with bright facets and a starburst on top', () => {
    const b = ART.blocks.crystal;
    expect(b.emissive).toBe(true);
    expect(b.transparent).toBeFalsy();
    const c = toHex(avg(b.side));
    expect(hue(c)).toBeGreaterThanOrEqual(185);
    expect(hue(c)).toBeLessThanOrEqual(215);
    expect(count(b.side, (x) => lum(x) > 200)).toBeGreaterThanOrEqual(8);
    expect(count(b.top, (x) => x === '#ffffff')).toBeGreaterThanOrEqual(2);
    expect(distinctColours(b.side)).toBeGreaterThanOrEqual(5);
    // darker and bluer than the diamond block it could be mistaken for
    expect(dist(avg(b.side), avg(ART.blocks['diamond-block'].side))).toBeGreaterThanOrEqual(30);
  });

  it('temple-stone: dark violet slabs with a cyan diamond rune inlaid in the side', () => {
    const b = ART.blocks['temple-stone'];
    expect(lum(toHex(avg(b.side)))).toBeLessThan(90);
    const [r, , bl] = avg(b.side);
    expect(bl).toBeGreaterThan(r);
    const cyan = (c: string): boolean => hue(c) >= 175 && hue(c) <= 200 && sat(c) > 0.4 && lum(c) > 100;
    const n = count(b.side, cyan);
    expect(n, 'rune pixels').toBeGreaterThanOrEqual(10);
    expect(n, 'rune pixels').toBeLessThanOrEqual(60);
    // the rune is symmetric left-right (a polygon, not a scribble)
    const px = pixels(b.side);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) expect(cyan(px[y]![x]!) , `rune ${x},${y}`).toBe(cyan(px[y]![15 - x]!));
    expect(count(b.top, cyan)).toBeGreaterThanOrEqual(2);
  });

  it('market-stall: a red-and-cream striped awning with a scalloped hem over a wooden counter with fruit', () => {
    const b = ART.blocks['market-stall'];
    const px = pixels(b.side);
    const red = (c: string): boolean => hue(c) < 12 || hue(c) > 350 ? sat(c) > 0.5 : false;
    const cream = (c: string): boolean => lum(c) > 215 && sat(c) < 0.25;
    // awning rows alternate red and cream in pairs of columns
    for (const y of [1, 3]) {
      let flips = 0;
      for (let x = 1; x < 16; x++) if (red(px[y]![x]!) !== red(px[y]![x - 1]!)) flips++;
      expect(flips, `stripe flips on row ${y}`).toBeGreaterThanOrEqual(6);
      expect(rowCount(b.side, y, red)).toBeGreaterThanOrEqual(6);
      expect(rowCount(b.side, y, cream)).toBeGreaterThanOrEqual(6);
    }
    // the counter below is wooden brown
    const wood = (c: string): boolean => hue(c) >= 15 && hue(c) <= 40 && sat(c) > 0.3 && lum(c) < 170;
    expect(rowCount(b.side, 13, wood)).toBeGreaterThanOrEqual(12);
    // fruit: red and green and yellow dots on the counter
    expect(rowCount(b.side, 9, (c) => hue(c) > 80 && hue(c) < 150) + rowCount(b.side, 9, (c) => hue(c) >= 45 && hue(c) <= 55 && sat(c) > 0.6)).toBeGreaterThanOrEqual(2);
    // the roof (top) is striped too, in columns
    expect(count(b.top, red)).toBeGreaterThanOrEqual(60);
    expect(count(b.top, cream)).toBeGreaterThanOrEqual(60);
  });

  it('number-lamp: sandstone frame, a glowing window and a carved multiplication cross on the sides only', () => {
    const b = ART.blocks['number-lamp'];
    expect(b.emissive).toBe(true);
    expect(b.transparent).toBeFalsy();
    const glow = (c: string): boolean => lum(c) > 190 && hue(c) >= 35 && hue(c) <= 60 && sat(c) > 0.3;
    expect(count(b.side, glow), 'glow on the side').toBeGreaterThanOrEqual(40);
    expect(count(b.top, glow), 'glow on top').toBeGreaterThanOrEqual(60);
    const amber = (c: string): boolean => c === '#d9871a';
    const n = count(b.side, amber);
    expect(n, 'cross pixels').toBeGreaterThanOrEqual(10);
    expect(n, 'cross pixels').toBeLessThanOrEqual(14);
    expect(count(b.top, amber), 'no cross on top').toBe(0);
    // the cross is an X: both diagonals are carved
    const px = pixels(b.side);
    for (let i = 0; i < 6; i++) {
      expect(amber(px[5 + i]![5 + i]!), `diag ${i}`).toBe(true);
      expect(amber(px[5 + i]![10 - i]!), `anti ${i}`).toBe(true);
    }
    // a sandstone frame like the number stones
    expect(px[0]![5]).not.toBe(px[8]![8]);
    const [r, g, bl] = rgb(px[1]![1]!);
    expect(r).toBeGreaterThan(bl + 30);
    expect(g).toBeGreaterThan(bl);
    // distinct from the glow-stone and the lantern
    expect(dist(avg(b.side), avg(ART.blocks['glow-stone'].side))).toBeGreaterThanOrEqual(20);
    expect(dist(avg(b.side), avg(ART.blocks.lantern.side))).toBeGreaterThanOrEqual(20);
  });

  it('the new biome backgrounds are four different tiles, and none repeats an older biome', () => {
    const css = ['falls', 'farm', 'temple', 'village'].map((b) => bgPatternCss(b as 'falls'));
    const older = ['quarry', 'canyon', 'valley', 'towers', 'wells', 'meadow', 'forest', 'desert', 'mountains', 'caves', 'fire'].map((b) => bgPatternCss(b as 'quarry'));
    expect(new Set([...css, ...older]).size).toBe(css.length + older.length);
  });
});

function distinctColours(p: Pattern): number {
  return new Set(pixels(p).flat().filter(Boolean)).size;
}

// ───────────── bosses ─────────────

describe('phase 2 bosses (friendly faces)', () => {
  const ALL: BossKind[] = [...P2_BOSSES, 'ink-dragon'];

  it.each(ALL)('%s: a valid box model, taller than every mob, standing on the ground, sized for the camera', (k) => {
    const m = ART.bosses[k];
    expect(m.parts.length).toBeGreaterThanOrEqual(8);
    expect(m.parts.length).toBeLessThanOrEqual(34);
    const names = new Set<string>();
    for (const p of m.parts) {
      expect(names.has(p.name), `duplicate ${p.name}`).toBe(false);
      names.add(p.name);
      for (const n of [...p.size, ...p.pos]) expect(Number.isFinite(n)).toBe(true);
      for (const n of p.size) expect(n).toBeGreaterThan(0);
      expect(Math.abs(p.pos[0]) + p.size[0] / 2, `${k}/${p.name} x`).toBeLessThanOrEqual(24);
      expect(p.pos[2] + p.size[2] / 2, `${k}/${p.name} z+`).toBeLessThanOrEqual(26);
      expect(p.pos[2] - p.size[2] / 2, `${k}/${p.name} z-`).toBeGreaterThanOrEqual(-48);
    }
    const tallestMob = Math.max(...MOBS.map((x) => top(ART.mobs[x])));
    expect(top(m)).toBeGreaterThan(tallestMob + 4);
    expect(top(m)).toBeLessThanOrEqual(58);
    expect(bottom(m)).toBeGreaterThanOrEqual(-0.5);
    expect(bottom(m)).toBeLessThanOrEqual(2);
  });

  it.each(ALL)('%s: big white eyes with dark pupils and glints, a smile, a blush, never pure black or red-on-black', (k) => {
    const m = ART.bosses[k];
    const f = part(m, 'head').faces.front!;
    const px = pixels(f);
    expect(count(f, (c) => c === '#ffffff'), 'eye whites').toBeGreaterThanOrEqual(10);
    expect(count(f, (c) => lum(c) < 70), 'pupils').toBeGreaterThanOrEqual(4);
    expect(allColours(m).map((c) => c.toLowerCase())).not.toContain('#000000');
    // the eyes are in the upper half, the smile in the lower half
    const upper = px.slice(0, Math.ceil(px.length / 2)).flat().filter(Boolean);
    const lower = px.slice(Math.ceil(px.length / 2)).flat().filter(Boolean);
    expect(upper.filter((c) => c === '#ffffff').length, 'whites up high').toBeGreaterThanOrEqual(6);
    expect(lower.some((c) => lum(c) < 110), 'a mouth').toBe(true);
    // a rosy blush on the cheeks (pink, warm, light)
    expect(count(f, (c) => hue(c) >= 335 && lum(c) > 150 && sat(c) > 0.25), 'blush').toBeGreaterThanOrEqual(2);
    // no scary eye colours: nothing saturated red anywhere near the pupils
    const [er] = rgb(allColours(m)[0]!);
    expect(Number.isFinite(er)).toBe(true);
    for (const row of px) for (const c of row) if (c && lum(c) < 70) expect(hue(c) < 15 || hue(c) > 345 ? sat(c) : 0, 'dark pupils are not red').toBeLessThan(0.45);
  });

  it('all five differ from every older boss and from each other, with portraits', () => {
    const older: BossKind[] = [...WORD_BOSSES, 'digit-golem', 'borrow-crow', 'thunder-engine', 'tower-warden', 'well-spirit'];
    const sig = [...ALL, ...older].map((k) => JSON.stringify(ART.bosses[k]));
    expect(new Set(sig).size).toBe(sig.length);
    const portraits = ALL.map((k) => bossPortraitSvg(k));
    expect(new Set(portraits).size).toBe(5);
    portraits.forEach((p, i) => checkSvg(p, `portrait ${ALL[i]}`));
    for (const k of ALL) expect(bossPortraitSvg(k)).toBe(bossPortraitSvg(k));
  });

  it('mist-serpent: a teal serpent rising in an S out of a pool in front of a waterfall, with mist and bubbles', () => {
    const m = ART.bosses['mist-serpent'];
    const bodies = named(m, /^body-\d$/).sort((a, b) => a.pos[1] - b.pos[1]);
    expect(bodies.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < bodies.length; i++) {
      expect(bodies[i]!.pos[1], 'rises').toBeGreaterThan(bodies[i - 1]!.pos[1]);
      expect(Math.sign(bodies[i]!.pos[0]), 'zig-zags left and right').not.toBe(Math.sign(bodies[i - 1]!.pos[0]));
    }
    expect(part(m, 'head').pos[1] - part(m, 'head').size[1] / 2).toBeGreaterThanOrEqual(Math.max(...bodies.map((b) => b.pos[1] + b.size[1] / 2)) - 0.01);
    for (const n of ['cascade', 'pool', 'tail-tip', 'crest']) part(m, n);
    expect(named(m, /^fin-[lr]$/).length).toBe(2);
    expect(named(m, /^mist-\d$/).length).toBeGreaterThanOrEqual(3);
    expect(named(m, /^bubble-\d$/).length).toBeGreaterThanOrEqual(2);
    const [r, , b] = modelAvg(bodies[0]!, 'all');
    expect(b).toBeGreaterThan(r + 30);
    const [wr, , wb] = modelAvg(part(m, 'pool'), 'top');
    expect(wb).toBeGreaterThan(wr + 30);
    // the waterfall is behind everything else
    expect(part(m, 'cascade').pos[2]).toBeLessThan(Math.min(...bodies.map((x) => x.pos[2])) - 8);
    expect(part(m, 'cascade').pos[1] + part(m, 'cascade').size[1] / 2).toBeGreaterThan(part(m, 'head').pos[1]);
  });

  it('raging-bull: a boxy brown bull on four legs with cream horns and a gold nose ring, snorting happy puffs next to a broken fence', () => {
    const m = ART.bosses['raging-bull'];
    for (const n of ['body', 'hump', 'head', 'tail', 'tail-tuft', 'nose-ring']) part(m, n);
    expect(named(m, /^leg-[fb]-[lr]$/).length).toBe(4);
    expect(named(m, /^horn-[lr]$/).length).toBe(2);
    expect(named(m, /^horn-tip-[lr]$/).length).toBe(2);
    expect(named(m, /^ear-[lr]$/).length).toBe(2);
    expect(named(m, /^puff-[lr]$/).length).toBe(2);
    expect(named(m, /^fence-/).length, 'a broken fence').toBeGreaterThanOrEqual(3);
    // longer than wide: it walks along z, and the head is out in front
    const body = part(m, 'body');
    expect(body.size[2]).toBeGreaterThan(body.size[0]);
    expect(part(m, 'head').pos[2]).toBeGreaterThan(body.pos[2] + body.size[2] / 2 - 4);
    expect(part(m, 'puff-l').pos[2]).toBeGreaterThan(part(m, 'head').pos[2]);
    // a brown coat, cream horns, a gold ring
    const coat = toHex(modelAvg(body, 'all'));
    expect(hue(coat)).toBeGreaterThanOrEqual(15);
    expect(hue(coat)).toBeLessThanOrEqual(35);
    for (const h of named(m, /^horn-[lr]$/)) expect(lum(toHex(modelAvg(h, 'all')))).toBeGreaterThan(190);
    const ring = toHex(modelAvg(part(m, 'nose-ring')));
    expect(hue(ring)).toBeGreaterThanOrEqual(38);
    expect(hue(ring)).toBeLessThanOrEqual(55);
    // legs mirror each other and swing in opposite phase front and back
    const fl = part(m, 'leg-f-l');
    const bl = part(m, 'leg-b-l');
    expect(Math.sign(fl.swing ?? 0)).toBe(-Math.sign(bl.swing ?? 0));
    expect(part(m, 'leg-f-r').pos[0]).toBe(-fl.pos[0]);
    // the puffs are white, not smoke-black
    expect(lum(toHex(modelAvg(part(m, 'puff-l'))))).toBeGreaterThan(220);
    // no red eyes or red anywhere on the bull itself: it is raging in name only
    expect(count(part(m, 'head').faces.front!, (c) => hue(c) < 10 && sat(c) > 0.7 && lum(c) < 140)).toBe(0);
  });

  it('web-weaver: a violet spider with eight legs, a pink bow, cyan crystals on her back, hanging from a web', () => {
    const m = ART.bosses['web-weaver'];
    for (const n of ['abdomen', 'head', 'thread', 'web-top', 'web-l', 'web-r', 'bow-knot']) part(m, n);
    const legs = named(m, /^leg-/);
    expect(legs.length).toBe(16);
    expect(named(m, /^leg-l\d-up$/).length).toBe(4);
    expect(named(m, /^leg-r\d-up$/).length).toBe(4);
    for (const l of named(m, /^leg-l\d-/)) {
      const twin = part(m, l.name.replace('leg-l', 'leg-r'));
      expect(twin.pos[0], `${l.name} mirrored`).toBe(-l.pos[0]);
      expect(twin.pos[1]).toBe(l.pos[1]);
      expect(twin.pos[2]).toBe(l.pos[2]);
    }
    // each leg goes out and then down to the floor
    for (const d of named(m, /^leg-[lr]\d-down$/)) expect(d.pos[1] - d.size[1] / 2).toBeLessThanOrEqual(0.5);
    expect(named(m, /^crystal-\d$/).length).toBeGreaterThanOrEqual(2);
    for (const c of named(m, /^crystal-\d$/)) {
      const col = toHex(modelAvg(c, 'all'));
      expect(hue(col)).toBeGreaterThanOrEqual(175);
      expect(hue(col)).toBeLessThanOrEqual(200);
    }
    // the bow is pink, sits on top of the head
    for (const n of ['bow-l', 'bow-r', 'bow-knot']) {
      expect(hue(toHex(modelAvg(part(m, n), 'all')))).toBeGreaterThanOrEqual(320);
      expect(part(m, n).pos[1]).toBeGreaterThan(part(m, 'head').pos[1] + part(m, 'head').size[1] / 2 - 1);
    }
    // violet body, no black or red
    const body = toHex(modelAvg(part(m, 'abdomen'), 'all'));
    expect(hue(body)).toBeGreaterThanOrEqual(240);
    expect(hue(body)).toBeLessThanOrEqual(285);
    // she hangs from the web above her by a thread
    expect(part(m, 'web-top').pos[1]).toBeGreaterThan(part(m, 'thread').pos[1]);
    expect(part(m, 'thread').pos[1]).toBeGreaterThan(part(m, 'abdomen').pos[1]);
    // four eyes: two big ones with pupils and two small sparkles above them
    const f = part(m, 'head').faces.front!;
    expect(count(f, (c) => c === '#ffffff')).toBeGreaterThanOrEqual(16);
  });

  it('trickster-merchant: a purple merchant with a winking eye and a curly moustache behind a striped stall with a rigged scale', () => {
    const m = ART.bosses['trickster-merchant'];
    for (const n of ['stall', 'stall-trim', 'scale-post', 'beam-l', 'beam-r', 'pan-l', 'pan-r', 'chain-l', 'chain-r', 'body', 'head', 'hat-brim', 'hat', 'feather', 'coin-bag', 'coins-1', 'coins-2']) part(m, n);
    expect(named(m, /^arm-[lr]$/).length).toBe(2);
    // the scale is rigged: the left side hangs lower than the right
    expect(part(m, 'pan-l').pos[1]).toBeLessThan(part(m, 'pan-r').pos[1] - 1);
    expect(part(m, 'beam-l').pos[1]).toBeLessThan(part(m, 'beam-r').pos[1]);
    expect(part(m, 'pan-l').pos[0]).toBeLessThan(part(m, 'scale-post').pos[0]);
    expect(part(m, 'pan-r').pos[0]).toBeGreaterThan(part(m, 'scale-post').pos[0]);
    // the stall is in front of the merchant and hides his legs; the hat is on top of his head
    expect(part(m, 'stall').pos[2]).toBeGreaterThan(part(m, 'body').pos[2]);
    expect(part(m, 'stall').pos[1] + part(m, 'stall').size[1] / 2).toBeLessThan(part(m, 'head').pos[1]);
    expect(part(m, 'hat').pos[1]).toBeGreaterThan(part(m, 'head').pos[1]);
    expect(part(m, 'feather').pos[1]).toBeGreaterThan(part(m, 'hat').pos[1]);
    // the awning trim is red and cream
    const trim = part(m, 'stall-trim').faces.front!;
    expect(count(trim, (c) => hue(c) < 12 && sat(c) > 0.5)).toBeGreaterThanOrEqual(10);
    expect(count(trim, (c) => lum(c) > 215 && sat(c) < 0.3)).toBeGreaterThanOrEqual(10);
    // purple robe, gold buttons, gold coins
    const robe = toHex(modelAvg(part(m, 'body'), 'back'));
    expect(hue(robe)).toBeGreaterThanOrEqual(260);
    expect(hue(robe)).toBeLessThanOrEqual(295);
    expect(count(part(m, 'body').faces.front!, (c) => hue(c) >= 38 && hue(c) <= 55 && sat(c) > 0.6)).toBeGreaterThanOrEqual(3);
    // one eye winks: the left half of the face has a round white eye, the right half only a thin dark line
    const face = pixels(part(m, 'head').faces.front!);
    const half = Math.floor(face[0]!.length / 2);
    const whites = (from: number, to: number): number => face.slice(0, 6).flatMap((row) => row.slice(from, to)).filter((c) => c === '#ffffff').length;
    expect(whites(0, half)).toBeGreaterThanOrEqual(8);
    expect(whites(half, face[0]!.length)).toBe(0);
    // a moustache: a wide dark-brown band under the nose
    const stache = face.slice(5, 9).flat().filter((c) => c && hue(c) >= 15 && hue(c) <= 40 && lum(c) < 90).length;
    expect(stache).toBeGreaterThanOrEqual(8);
  });

  it('ink-dragon: an ink-blue dragon sitting on an unrolled scroll, quill-feather horns and tail, parchment wings and belly', () => {
    const m = ART.bosses['ink-dragon'];
    for (const n of ['scroll-base', 'body', 'head', 'tail-quill', 'ink-drop-1', 'ink-drop-2']) part(m, n);
    expect(named(m, /^roll-[lr]$/).length).toBe(2);
    expect(named(m, /^horn-[lr]$/).length).toBe(2);
    expect(named(m, /^wing-[lr]$/).length).toBe(2);
    expect(named(m, /^arm-[lr]$/).length).toBe(2);
    expect(named(m, /^leg-[lr]$/).length).toBe(2);
    expect(named(m, /^tail-\d$/).length).toBeGreaterThanOrEqual(3);
    const body = toHex(modelAvg(part(m, 'body'), 'back'));
    expect(hue(body)).toBeGreaterThanOrEqual(215);
    expect(hue(body)).toBeLessThanOrEqual(245);
    expect(sat(body)).toBeGreaterThan(0.4);
    // parchment: the base, the rolls, the wings and the belly are all pale warm yellow
    for (const n of ['scroll-base', 'roll-l', 'wing-l', 'wing-r']) {
      const c = toHex(modelAvg(part(m, n), 'all'));
      expect(hue(c), n).toBeGreaterThanOrEqual(35);
      expect(hue(c), n).toBeLessThanOrEqual(55);
      expect(lum(c), n).toBeGreaterThan(190);
    }
    expect(count(part(m, 'body').faces.front!, (c) => hue(c) >= 35 && hue(c) <= 55 && lum(c) > 190)).toBeGreaterThanOrEqual(30);
    // it sits on the scroll: the feet are on the base, the base is on the floor
    const base = part(m, 'scroll-base');
    expect(base.pos[1] - base.size[1] / 2).toBeCloseTo(0, 5);
    for (const l of named(m, /^leg-/)) expect(l.pos[1] - l.size[1] / 2).toBeGreaterThanOrEqual(base.pos[1] + base.size[1] / 2 - 0.01);
    // quill feathers (pale blue) for horns and at the tail tip, sticking up above the head
    for (const h of named(m, /^horn-/)) expect(h.pos[1]).toBeGreaterThan(part(m, 'head').pos[1] + 4);
    expect(part(m, 'tail-quill').pos[2]).toBeLessThan(part(m, 'tail-3').pos[2]);
    // the whole thing is friendly blue-and-parchment: no red on the body or the horns
    expect(count(part(m, 'head').faces.front!, (c) => (hue(c) < 15 || hue(c) > 345) && sat(c) > 0.6)).toBe(0);
  });
});

// ───────────── skins ─────────────

describe('phase 2 skins', () => {
  const accessories = (s: SkinId): BoxPart[] => ART.avatar(s).parts.filter((p) => !/^(head|body|arm-[lr]|leg-[lr])$/.test(p.name));
  const shirt = (s: SkinId): RGB => modelAvg(part(ART.avatar(s), 'body'), 'back');

  it.each(P2_SKINS)('%s keeps the classic proportions, stands 32 units tall and is cached', (s) => {
    const m = ART.avatar(s);
    expect(part(m, 'head').size).toEqual([8, 8, 8]);
    expect(part(m, 'body').size).toEqual([8, 12, 4]);
    for (const n of ['arm-l', 'arm-r', 'leg-l', 'leg-r']) expect(part(m, n).size).toEqual([4, 12, 4]);
    expect(part(m, 'head').pos[1] + 4).toBe(32);
    expect(ART.avatar(s)).toBe(m);
    checkSvg(skinPreviewSvg(s), `preview ${s}`);
  });

  it.each(P2_SKINS)('%s: accessories sit on the avatar (nothing floats away) and there are at least two', (s) => {
    expect(accessories(s).length).toBeGreaterThanOrEqual(2);
    const names = new Set<string>();
    for (const p of ART.avatar(s).parts) {
      expect(names.has(p.name), `duplicate ${p.name}`).toBe(false);
      names.add(p.name);
      expect(Math.abs(p.pos[0]) + p.size[0] / 2, `${s}/${p.name} x`).toBeLessThanOrEqual(10);
      expect(p.pos[1] - p.size[1] / 2, `${s}/${p.name} y`).toBeGreaterThanOrEqual(-0.01);
      expect(p.pos[1] + p.size[1] / 2, `${s}/${p.name} y`).toBeLessThanOrEqual(40);
      expect(Math.abs(p.pos[2]) + p.size[2] / 2, `${s}/${p.name} z`).toBeLessThanOrEqual(9);
    }
  });

  it('the six look different from every other skin: model, preview and body colour', () => {
    const all = (Object.keys(ART.blocks).length > 0 ? [
      'classic', 'explorer', 'knight', 'desert-runner', 'mountain-climber', 'miner', 'fire-hero', 'ninja', 'astronaut',
      'digit-miner', 'canyon-ranger', 'rail-rider', 'tower-builder', 'well-keeper', ...P2_SKINS,
    ] : []) as SkinId[];
    expect(new Set(all.map((s) => JSON.stringify(ART.avatar(s)))).size).toBe(all.length);
    expect(new Set(all.map((s) => skinPreviewSvg(s))).size).toBe(all.length);
    const sets = P2_SKINS.map((s) => accessories(s).map((p) => p.name).sort().join(','));
    expect(new Set(sets).size, 'accessory sets differ').toBe(6);
    // the shirt colours of the six are pairwise far apart, and far from the older skins' shirts
    for (let i = 0; i < P2_SKINS.length; i++) {
      for (const other of all) {
        if (other === P2_SKINS[i]) continue;
        expect(dist(shirt(P2_SKINS[i]!), shirt(other)), `${P2_SKINS[i]} vs ${other}`).toBeGreaterThanOrEqual(24);
      }
    }
  });

  it('each skin wears the colours of its place', () => {
    const h = (s: SkinId): number => hue(toHex(shirt(s)));
    expect(h('falls-diver')).toBeGreaterThanOrEqual(180); // aqua
    expect(h('falls-diver')).toBeLessThanOrEqual(200);
    expect(h('fence-builder')).toBeGreaterThanOrEqual(65); // green work shirt
    expect(h('fence-builder')).toBeLessThanOrEqual(95);
    expect(h('beam-keeper')).toBeGreaterThanOrEqual(255); // violet robe
    expect(h('beam-keeper')).toBeLessThanOrEqual(285);
    expect(h('village-hero')).toBeGreaterThanOrEqual(35); // cream tabard
    expect(h('village-hero')).toBeLessThanOrEqual(55);
    expect(h('table-master')).toBeGreaterThanOrEqual(335); // a wine-red robe with a gold crown
    expect(h('table-master')).toBeLessThanOrEqual(350);
    expect(h('citadel-knight')).toBeGreaterThanOrEqual(215); // dark steel blue
    expect(h('citadel-knight')).toBeLessThanOrEqual(235);
    expect(lum(toHex(shirt('citadel-knight')))).toBeLessThan(100);
  });

  it('falls-diver: goggles, a snorkel and an air tank', () => {
    const m = ART.avatar('falls-diver');
    for (const n of ['goggles', 'goggle-strap', 'snorkel', 'tank']) part(m, n);
    expect(part(m, 'goggles').pos[1]).toBeGreaterThan(part(m, 'head').pos[1]);
    expect(part(m, 'tank').pos[2]).toBeLessThan(part(m, 'body').pos[2]);
    expect(count(part(m, 'goggles').faces.front!, (c) => hue(c) >= 195 && hue(c) <= 215 && sat(c) > 0.6)).toBeGreaterThanOrEqual(8);
    expect(hue(toHex(modelAvg(part(m, 'tank'), 'back')))).toBeLessThanOrEqual(35);
  });

  it('fence-builder: a straw hat, overalls and two fence planks on the back', () => {
    const m = ART.avatar('fence-builder');
    for (const n of ['farm-brim', 'farm-crown', 'plank-1', 'plank-2', 'hay-stalk']) part(m, n);
    expect(part(m, 'farm-brim').size[0]).toBeGreaterThan(part(m, 'head').size[0]);
    expect(part(m, 'plank-1').pos[2]).toBeLessThan(part(m, 'body').pos[2]);
    expect(part(m, 'plank-2').pos[2]).toBeLessThan(part(m, 'body').pos[2]);
    const bib = pixels(part(m, 'body').faces.front!);
    expect(bib.flat().filter((c) => c && hue(c) >= 205 && hue(c) <= 235 && sat(c) > 0.4).length, 'blue overalls').toBeGreaterThanOrEqual(24);
  });

  it('beam-keeper: a circlet with a cyan gem, crystals on both shoulders and a cloak', () => {
    const m = ART.avatar('beam-keeper');
    for (const n of ['circlet', 'circlet-gem', 'crystal-l', 'crystal-r', 'cloak']) part(m, n);
    expect(part(m, 'crystal-l').pos[0]).toBe(-part(m, 'crystal-r').pos[0] + (part(m, 'crystal-l').pos[0] + part(m, 'crystal-r').pos[0]));
    expect(Math.sign(part(m, 'crystal-l').pos[0])).toBe(-Math.sign(part(m, 'crystal-r').pos[0]));
    for (const n of ['circlet-gem', 'crystal-l', 'crystal-r']) {
      const c = toHex(modelAvg(part(m, n), 'all'));
      expect(hue(c), n).toBeGreaterThanOrEqual(175);
      expect(hue(c), n).toBeLessThanOrEqual(200);
    }
    expect(count(part(m, 'body').faces.front!, (c) => hue(c) >= 175 && hue(c) <= 200 && sat(c) > 0.5)).toBeGreaterThanOrEqual(6);
  });

  it('village-hero: a feathered cap with a bell, a red cape and a red-and-gold stripe down the tabard', () => {
    const m = ART.avatar('village-hero');
    for (const n of ['cap', 'cap-feather', 'bell', 'cape']) part(m, n);
    expect(part(m, 'bell').pos[1]).toBeGreaterThan(part(m, 'cap').pos[1]);
    const cape = toHex(modelAvg(part(m, 'cape'), 'back'));
    expect(hue(cape) < 15 || hue(cape) > 345).toBe(true);
    const f = part(m, 'body').faces.front!;
    expect(count(f, (c) => (hue(c) < 15 || hue(c) > 345) && sat(c) > 0.5)).toBeGreaterThanOrEqual(8);
    expect(count(f, (c) => hue(c) >= 40 && hue(c) <= 55 && sat(c) > 0.6)).toBeGreaterThanOrEqual(3);
  });

  it('table-master: a gold crown with three peaks and a 3x3 grid of stone, iron and gold squares on the chest and on the back board', () => {
    const m = ART.avatar('table-master');
    for (const n of ['crown', 'crown-peak-1', 'crown-peak-2', 'crown-peak-3', 'board']) part(m, n);
    expect(part(m, 'crown-peak-2').size[1]).toBeGreaterThan(part(m, 'crown-peak-1').size[1]);
    expect(part(m, 'board').pos[2]).toBeLessThan(part(m, 'body').pos[2]);
    for (const [pat, label] of [[part(m, 'body').faces.front!, 'chest'], [part(m, 'board').faces.back!, 'board']] as const) {
      const tiers = new Set(pixels(pat).flat().filter((c) => c === '#8e8c88' || c === '#d6d8dd' || c === '#f2c94c'));
      expect(tiers.size, `${label}: three tiers`).toBe(3);
    }
    // 9 squares of 2×2 = 36 tier pixels on the chest
    const chest = part(m, 'body').faces.front!;
    expect(count(chest, (c) => c === '#8e8c88' || c === '#d6d8dd' || c === '#f2c94c')).toBe(36);
  });

  it('citadel-knight: not the old silver knight: a steel-blue helm with a quill plume, pauldrons, a parchment tabard and a lantern', () => {
    const m = ART.avatar('citadel-knight');
    for (const n of ['helm', 'plume', 'pauldron-l', 'pauldron-r', 'lantern']) part(m, n);
    expect(JSON.stringify(m)).not.toBe(JSON.stringify(ART.avatar('knight')));
    const tabard = part(m, 'body').faces.front!;
    expect(count(tabard, (c) => hue(c) >= 40 && hue(c) <= 50 && lum(c) > 200)).toBeGreaterThanOrEqual(30);
    expect(count(tabard, (c) => c === '#2f3b7a'), 'an ink quill').toBeGreaterThanOrEqual(4);
    // the lantern hangs at the belt and glows warm
    const lamp = part(m, 'lantern');
    expect(lamp.pos[1]).toBeLessThan(part(m, 'body').pos[1]);
    expect(hue(toHex(modelAvg(lamp, 'all')))).toBeGreaterThanOrEqual(35);
    expect(hue(toHex(modelAvg(lamp, 'all')))).toBeLessThanOrEqual(55);
    // the plume is ink blue and pale blue, above the helm
    expect(part(m, 'plume').pos[1]).toBeGreaterThan(part(m, 'helm').pos[1] + 2);
    expect(hue(toHex(modelAvg(part(m, 'plume'), 'all')))).toBeGreaterThanOrEqual(215);
  });

  it('math skins are still typed as math skins (the six are 5 math plus the citadel knight)', () => {
    const math: MathSkinId[] = ['falls-diver', 'fence-builder', 'beam-keeper', 'village-hero', 'table-master'];
    for (const s of math) expect(ART.avatar(s)).toBeTruthy();
  });
});

// ───────────── icons ─────────────

describe('phase 2 icons', () => {
  it('tableGridSvg: a 4x4 board of lit blocks, gold then iron then stone then dark, no text', () => {
    const doc = checkSvg(tableGridSvg(), 'table grid');
    const [w, h] = vbSize(doc);
    expect(w).toBe(h);
    expect(w).toBeLessThanOrEqual(24);
    const r = tableGridRaster();
    expect(r.w).toBe(15);
    expect(r.h).toBe(15);
    expect(countR(r, (c) => hue(c) >= 40 && hue(c) <= 52 && sat(c) > 0.6 && lum(c) > 180), 'gold').toBeGreaterThanOrEqual(6);
    expect(countR(r, (c) => lum(c) > 215 && sat(c) < 0.1), 'iron').toBeGreaterThanOrEqual(4);
    expect(countR(r, (c) => c === '#9d9b96'), 'stone').toBeGreaterThanOrEqual(4);
    // 16 cells of 3x3 separated by one-pixel gaps: the gap columns are all dark
    for (const x of [3, 7, 11]) for (let y = 0; y < 15; y++) expect(at(r, x, y), `gap ${x},${y}`).toBe('#3a2a22');
    for (const y of [3, 7, 11]) for (let x = 0; x < 15; x++) expect(at(r, x, y), `gap ${x},${y}`).toBe('#3a2a22');
    // the corner where the child began is the best tier, the far corner is still dark
    expect(at(r, 1, 1)).not.toBe(at(r, 13, 13));
    expect(at(r, 13, 13)).toBe('#5a4838');
    expect(tableGridSvg()).toBe(tableGridSvg());
  });

  it('citadelKeySvg: a gold key with a ring bow, a diagonal shaft and teeth', () => {
    const doc = checkSvg(citadelKeySvg(), 'key');
    const [w, h] = vbSize(doc);
    expect(w).toBe(h);
    const r = citadelKeyRaster();
    expect(enclosed(r), 'the hole of the bow').toBeGreaterThanOrEqual(4);
    expect(countR(r, (c) => hue(c) >= 38 && hue(c) <= 52 && sat(c) > 0.6), 'gold').toBeGreaterThanOrEqual(30);
    // the bow is at the top left, the shaft ends at the bottom right
    const lit = (x0: number, y0: number, x1: number, y1: number): number => {
      let n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (at(r, x, y)) n++;
      return n;
    };
    expect(lit(0, 0, 8, 8)).toBeGreaterThan(lit(8, 0, 16, 8));
    expect(lit(8, 8, 16, 16)).toBeGreaterThan(lit(0, 8, 8, 16));
    expect(lit(12, 12, 16, 16), 'the tip').toBeGreaterThanOrEqual(5);
  });

  it('lanternSvg: lit glows warm with sparks; blown out is grey with a wisp of smoke; same size', () => {
    const lit = lanternRaster(true);
    const out = lanternRaster(false);
    const dl = checkSvg(lanternSvg(true), 'lantern lit');
    const dout = checkSvg(lanternSvg(false), 'lantern out');
    expect(vbSize(dl)).toEqual(vbSize(dout));
    expect(lanternSvg(true)).not.toBe(lanternSvg(false));
    expect(countR(lit, (c) => hue(c) >= 38 && hue(c) <= 52 && sat(c) > 0.4 && lum(c) > 190), 'glow').toBeGreaterThanOrEqual(8);
    expect(countR(out, (c) => hue(c) >= 25 && hue(c) <= 60 && sat(c) > 0.4 && lum(c) > 150), 'no glow when out').toBe(0);
    expect(countR(lit, (c) => c === '#fff3b0'), 'sparks').toBeGreaterThanOrEqual(8);
    expect(lanternSvg(true)).toBe(lanternSvg(true));
  });

  it('stationIconSvg: six valid, same-size, different icons', () => {
    const svgs = STATIONS.map((s) => stationIconSvg(s));
    expect(new Set(svgs).size).toBe(6);
    const sizes = svgs.map((s, i) => vbSize(checkSvg(s, `station ${STATIONS[i]}`)));
    for (const sz of sizes) expect(sz).toEqual(sizes[0]);
    expect(sizes[0]![0]).toBeLessThanOrEqual(24);
    for (const s of STATIONS) expect(stationIconSvg(s)).toBe(stationIconSvg(s));
    // an unknown station never breaks the hub
    expect(() => stationIconSvg('nope' as CitadelStation)).not.toThrow();
  });

  it('each station reads as its own thing', () => {
    const warm = (c: string): boolean => hue(c) >= 15 && hue(c) <= 40 && sat(c) > 0.7 && lum(c) > 130;
    const r = (s: CitadelStation): Raster => stationIconRaster(s);
    // bridge: lava below, planks across
    expect(countR(r('bridge'), warm), 'lava').toBeGreaterThanOrEqual(10);
    expect(countR(r('bridge'), (c) => c === '#b98349' || c === '#d9a566'), 'planks').toBeGreaterThanOrEqual(10);
    // duel: steel blades, gold guards, a spark where they cross
    expect(countR(r('duel'), (c) => lum(c) > 180 && sat(c) < 0.15), 'steel').toBeGreaterThanOrEqual(12);
    expect(countR(r('duel'), (c) => hue(c) >= 40 && hue(c) <= 52 && sat(c) > 0.6), 'gold').toBeGreaterThanOrEqual(4);
    const duel = r('duel');
    let asym = 0;
    for (let y = 0; y < duel.h; y++) for (let x = 0; x < duel.w; x++) if (!!at(duel, x, y) !== !!at(duel, duel.w - 1 - x, y)) asym++;
    expect(asym, 'two swords cross: the silhouette is left-right symmetric').toBe(0);
    // detective: a glass lens over a note
    expect(countR(r('detective'), (c) => hue(c) >= 195 && hue(c) <= 215 && lum(c) > 190), 'glass').toBeGreaterThanOrEqual(10);
    expect(countR(r('detective'), (c) => c === '#f3e2b0'), 'paper').toBeGreaterThanOrEqual(30);
    // forge: a dark anvil and sparks
    expect(countR(r('forge'), (c) => lum(c) < 100 && sat(c) < 0.25), 'anvil').toBeGreaterThanOrEqual(30);
    expect(countR(r('forge'), (c) => hue(c) >= 25 && hue(c) <= 52 && sat(c) > 0.7), 'sparks').toBeGreaterThanOrEqual(6);
    // arena: stone gate, a barred opening, two torches
    expect(countR(r('arena'), (c) => c === '#9d9b96' || c === '#c2c0ba' || c === '#6d6b68'), 'stone').toBeGreaterThanOrEqual(60);
    expect(countR(r('arena'), (c) => c === '#c4cad6'), 'bars').toBeGreaterThanOrEqual(8);
    expect(countR(r('arena'), (c) => c === '#ffd23f' || c === '#ff8a2a'), 'torch flames').toBeGreaterThanOrEqual(6);
    // scroll: parchment, a picture (sky blue, grass green, sun) and ink-blue lines
    expect(countR(r('scroll'), (c) => c === '#f3e2b0' || c === '#d9c58a'), 'parchment').toBeGreaterThanOrEqual(60);
    expect(countR(r('scroll'), (c) => c === '#4e9a35' || c === '#7ccb4a'), 'grass').toBeGreaterThanOrEqual(10);
    expect(countR(r('scroll'), (c) => c === '#2f3b7a'), 'ink').toBeGreaterThanOrEqual(8);
  });

  it('tierOreSvg: stone, iron and diamond are three different chunks of the same rock, with the right flecks', () => {
    const svgs = TIERS.map((t) => tierOreSvg(t));
    expect(new Set(svgs).size).toBe(3);
    const sizes = svgs.map((s, i) => vbSize(checkSvg(s, `ore ${TIERS[i]}`)));
    for (const sz of sizes) expect(sz).toEqual(sizes[0]);
    const [st, ir, di] = TIERS.map((t) => tierOreRaster(t)) as [Raster, Raster, Raster];
    // the same silhouette for every tier: a child reads the colour, not the shape
    for (let i = 0; i < st.px.length; i++) expect(!!st.px[i], `silhouette ${i}`).toBe(!!ir.px[i]);
    for (let i = 0; i < st.px.length; i++) expect(!!st.px[i], `silhouette ${i}`).toBe(!!di.px[i]);
    const peach = (c: string): boolean => hue(c) >= 20 && hue(c) <= 35 && sat(c) > 0.3 && lum(c) > 130;
    const cyan = (c: string): boolean => hue(c) >= 170 && hue(c) <= 200 && sat(c) > 0.5;
    expect(countR(st, peach)).toBe(0);
    expect(countR(st, cyan)).toBe(0);
    expect(countR(ir, peach), 'iron flecks').toBeGreaterThanOrEqual(6);
    expect(countR(ir, cyan)).toBe(0);
    expect(countR(di, cyan), 'diamond facets').toBeGreaterThanOrEqual(10);
    expect(countR(di, peach)).toBe(0);
    expect(tierOreSvg('iron')).toBe(tierOreSvg('iron'));
  });
});

// ───────────── dev art ─────────────

describe('dev art (world-dev.html) covers phase 2 without stand-ins', () => {
  const dev = createDevArt();
  it('has every phase-2 block, boss and skin', () => {
    for (const b of P2_BLOCKS) expect(dev.blocks[b], b).toBeTruthy();
    for (const k of [...P2_BOSSES, 'ink-dragon' as BossKind]) expect(dev.bosses[k], k).toBeTruthy();
    for (const s of P2_SKINS) expect(dev.avatar(s).parts.length, s).toBeGreaterThan(0);
    expect(dev.blocks.crystal.emissive).toBe(true);
    expect(dev.blocks['number-lamp'].emissive).toBe(true);
  });
  it('no phase-2 block repeats another block of the dev library', () => {
    const seen = new Map<string, string>();
    for (const id of Object.keys(dev.blocks) as BlockId[]) {
      const key = JSON.stringify(dev.blocks[id].side.rows) + JSON.stringify(Object.values(dev.blocks[id].side.palette));
      if (!P2_BLOCKS.includes(id)) { seen.set(key, id); continue; }
      expect(seen.has(key), `${id} repeats ${seen.get(key)}`).toBe(false);
    }
  });
  it('the phase-2 bosses and skins are not clones of each other', () => {
    const ks = [...P2_BOSSES, 'ink-dragon' as BossKind];
    expect(new Set(ks.map((k) => JSON.stringify(dev.bosses[k]))).size).toBe(ks.length);
    expect(new Set(P2_SKINS.map((s) => JSON.stringify(dev.avatar(s)))).size).toBe(P2_SKINS.length);
  });
});
