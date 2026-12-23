// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BlockId, CraftId, InventoryId, MaterialId, SkinId } from '../../../src/core/types';
import type { BiomeId } from '../../../src/core/types';
import type { BossKind, MobKind } from '../../../src/app/contracts';
import type { BoxPart, Pattern, VoxelModel } from '../../../src/art/types';
import {
  ART, appIconSvg, bgPatternCss, bossPortraitSvg, heartSvg, logoSvg, mobPortraitSvg, robotSvg, skinPreviewSvg, stoneButtonBg, villagerPortraitSvg,
} from '../../../src/art';
import { CONFUSABLE_PAIRS, GLYPHS, REQUIRED_CHARS, ROWS, bitmap, buildOtf, otfToWoff2 } from '../../../scripts/gen-font.mjs';

const BLOCKS: BlockId[] = [
  'grass', 'dirt', 'stone', 'wood', 'planks', 'leaves', 'sand', 'sandstone', 'cactus',
  'snow', 'ice', 'glass', 'brick', 'coal-ore', 'iron-ore', 'gold-ore', 'diamond-ore',
  'iron-block', 'gold-block', 'diamond-block', 'emerald-block', 'lava-rock', 'glow-stone',
  'wool-red', 'wool-blue', 'wool-yellow', 'wool-white', 'flower', 'torch', 'door', 'bed',
  'chest', 'lantern', 'fence', 'bookshelf', 'crafting-table',
  // math island
  'number-stone', 'terracotta', 'rail', 'rock-band', 'beam', 'slate', 'well-stone', 'water-glass',
  // math phase 2
  'cascade-stone', 'hay', 'crystal', 'temple-stone', 'market-stall', 'number-lamp',
];
const MATERIALS: MaterialId[] = ['stick', 'coal', 'iron', 'gold', 'diamond', 'emerald', 'string', 'apple', 'golden-apple'];
const CRAFTS: CraftId[] = [...BLOCKS, 'sword', 'pickaxe', 'shield'];
const INVENTORY: InventoryId[] = [...BLOCKS, ...MATERIALS];
const MOBS: MobKind[] = ['slime', 'skeleton', 'spider', 'zombie', 'ghost', 'golem'];
const BOSSES: BossKind[] = [
  'sand-worm', 'treant', 'yeti', 'stone-giant', 'cave-dragon', 'fire-king',
  'digit-golem', 'borrow-crow', 'thunder-engine', 'tower-warden', 'well-spirit',
  // phase 2
  'mist-serpent', 'raging-bull', 'web-weaver', 'trickster-merchant', 'ink-dragon',
];
const SKINS: SkinId[] = [
  'classic', 'explorer', 'knight', 'desert-runner', 'mountain-climber', 'miner', 'fire-hero', 'ninja', 'astronaut',
  'digit-miner', 'canyon-ranger', 'rail-rider', 'tower-builder', 'well-keeper',
  // phase 2
  'falls-diver', 'fence-builder', 'beam-keeper', 'village-hero', 'table-master', 'citadel-knight',
];
const BIOMES: BiomeId[] = ['meadow', 'forest', 'desert', 'mountains', 'caves', 'fire'];

function checkPattern(p: Pattern, dims: Array<[number, number]>, label: string): void {
  const h = p.rows.length;
  const w = p.rows[0]?.length ?? 0;
  expect(dims.some(([dw, dh]) => dw === w && dh === h), `${label}: ${w}x${h} not in ${JSON.stringify(dims)}`).toBe(true);
  for (const row of p.rows) expect(row.length, `${label}: ragged row`).toBe(w);
  for (const row of p.rows) {
    for (const ch of row) {
      if (ch === '.') continue;
      expect(p.palette[ch], `${label}: char '${ch}' missing from palette`).toBeTruthy();
    }
  }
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
  }
}

describe('block textures', () => {
  it('has art for every BlockId and nothing else', () => {
    expect(Object.keys(ART.blocks).sort()).toEqual([...BLOCKS].sort());
  });
  it.each(BLOCKS)('%s: top/side/bottom are 16x16 with palette chars', (id) => {
    const b = ART.blocks[id];
    for (const face of ['top', 'side', 'bottom'] as const) checkPattern(b[face], [[16, 16]], `${id}/${face}`);
  });
  it('transparent blocks really have transparent pixels, opaque ones have none', () => {
    for (const id of BLOCKS) {
      const b = ART.blocks[id];
      const hasHole = ['top', 'side', 'bottom'].some((f) => b[f as 'top'].rows.some((r) => r.includes('.')));
      if (b.transparent) expect(hasHole, id).toBe(true);
      else expect(hasHole, `${id} is opaque but has holes`).toBe(false);
    }
  });
  it('flags light-emitting and cross blocks as designed', () => {
    for (const id of ['torch', 'lantern', 'glow-stone', 'lava-rock', 'crystal', 'number-lamp'] as BlockId[]) expect(ART.blocks[id].emissive).toBe(true);
    for (const id of ['flower', 'torch'] as BlockId[]) expect(ART.blocks[id].cross).toBe(true);
    for (const id of ['glass', 'leaves', 'flower', 'torch'] as BlockId[]) expect(ART.blocks[id].transparent).toBe(true);
  });
  it('different blocks do not share the same side texture', () => {
    const seen = new Map<string, string>();
    for (const id of BLOCKS) {
      const key = JSON.stringify(ART.blocks[id].side);
      expect(seen.has(key), `${id} duplicates ${seen.get(key)}`).toBe(false);
      seen.set(key, id);
    }
  });
});

describe('models', () => {
  it.each(MOBS)('mob %s', (k) => checkModel(ART.mobs[k], `mob ${k}`));
  it.each(BOSSES)('boss %s is taller than every mob', (k) => {
    checkModel(ART.bosses[k], `boss ${k}`);
    const top = (m: VoxelModel) => Math.max(...m.parts.map((p) => p.pos[1] + p.size[1] / 2));
    const tallestMob = Math.max(...MOBS.map((m) => top(ART.mobs[m])));
    expect(top(ART.bosses[k])).toBeGreaterThan(tallestMob);
  });
  it('villager', () => checkModel(ART.villager, 'villager'));
  it('has exactly the six mobs and the sixteen bosses (six word, nine math, the ink dragon)', () => {
    expect(Object.keys(ART.mobs).sort()).toEqual([...MOBS].sort());
    expect(Object.keys(ART.bosses).sort()).toEqual([...BOSSES].sort());
  });
});

describe('avatar', () => {
  it.each(SKINS)('skin %s uses the classic proportions', (s) => {
    const m = ART.avatar(s);
    checkModel(m, `avatar ${s}`);
    const get = (n: string) => m.parts.find((p) => p.name === n)!;
    expect(get('head').size).toEqual([8, 8, 8]);
    expect(get('body').size).toEqual([8, 12, 4]);
    for (const n of ['arm-l', 'arm-r', 'leg-l', 'leg-r']) expect(get(n).size).toEqual([4, 12, 4]);
    // feet on the ground, head on top: 32 units tall
    expect(get('head').pos[1] + 4).toBe(32);
  });
  it('all 20 skins (nine word, ten math, the citadel knight) are visibly different from each other', () => {
    const sigs = SKINS.map((s) => JSON.stringify(ART.avatar(s)));
    expect(new Set(sigs).size).toBe(SKINS.length);
    const previews = SKINS.map((s) => skinPreviewSvg(s));
    expect(new Set(previews).size).toBe(SKINS.length);
  });
  it('is cached per skin', () => {
    expect(ART.avatar('ninja')).toBe(ART.avatar('ninja'));
  });
});

const LATIN = /[A-Za-z]/;
function checkSvg(svg: string, label: string): void {
  expect(svg.startsWith('<svg'), label).toBe(true);
  expect(svg.endsWith('</svg>'), label).toBe(true);
  expect(svg, label).not.toMatch(/<text|<title|<desc|aria-label|<script|<foreignObject/i);
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(doc.querySelector('parsererror'), `${label}: parse error`).toBeNull();
  expect(doc.documentElement.tagName.toLowerCase(), label).toBe('svg');
  expect(doc.documentElement.getAttribute('viewBox'), label).toBeTruthy();
  expect(svg, label).toContain('crispEdges');
  // no text nodes with Latin letters
  const textOnly = svg.replace(/<[^>]*>/g, '');
  expect(textOnly, `${label}: text content`).not.toMatch(LATIN);
  expect(doc.querySelectorAll('path, rect').length, `${label}: empty`).toBeGreaterThan(0);
}

describe('icons', () => {
  it.each([...new Set<string>([...INVENTORY, ...CRAFTS])])('icon %s is a parseable svg without text', (id) => {
    checkSvg(ART.icon(id as InventoryId), `icon ${id}`);
  });
  it('every icon is unique', () => {
    const all = [...new Set<string>([...INVENTORY, ...CRAFTS])];
    expect(new Set(all.map((id) => ART.icon(id as InventoryId))).size).toBe(all.length);
  });
  it('is stable across calls', () => {
    expect(ART.icon('diamond')).toBe(ART.icon('diamond'));
  });
});

describe('ui art', () => {
  it('logo, hearts, robot, portraits, app icons', () => {
    checkSvg(logoSvg(), 'logo');
    checkSvg(appIconSvg(false), 'appicon');
    checkSvg(appIconSvg(true), 'maskable');
    checkSvg(heartSvg(true), 'heart');
    checkSvg(heartSvg(false), 'heart empty');
    expect(heartSvg(true)).not.toBe(heartSvg(false));
    const robots = (['idle', 'talk', 'broken'] as const).map((m) => robotSvg(m));
    robots.forEach((r, i) => checkSvg(r, `robot ${i}`));
    expect(new Set(robots).size).toBe(3);
    checkSvg(villagerPortraitSvg(), 'villager');
    for (const k of MOBS) checkSvg(mobPortraitSvg(k), `mob ${k}`);
    for (const k of BOSSES) checkSvg(bossPortraitSvg(k), `boss ${k}`);
    for (const s of SKINS) checkSvg(skinPreviewSvg(s), `skin ${s}`);
  });
  it('stone button and biome backgrounds are css-safe data urls', () => {
    const stone = stoneButtonBg();
    expect(stone).toMatch(/^url\('data:image\/svg\+xml/);
    expect(stone).not.toContain('"');
    const seen = new Set<string>();
    for (const b of BIOMES) {
      const css = bgPatternCss(b);
      expect(css).toContain('background-image:url(');
      expect(css).toContain('image-rendering:pixelated');
      expect(css).not.toContain('"');
      seen.add(css);
    }
    expect(seen.size).toBe(BIOMES.length);
  });
});

describe('pixel font', () => {
  const dir = join(__dirname, '..', '..', '..', 'src', 'font');
  it('has every required character on an 8x11 grid', () => {
    for (const ch of REQUIRED_CHARS) {
      const bm = bitmap(ch);
      expect(bm, `missing ${ch}`).not.toBeNull();
      expect(bm!.width, ch).toBeLessThanOrEqual(8);
      expect(bm!.rows.length).toBe(ROWS);
      expect(bm!.rows.some((r) => r.some(Boolean)), `${ch} is empty`).toBe(true);
    }
    expect(Object.keys(GLYPHS).filter((c) => /[א-ת]/.test(c)).length).toBe(27);
  });
  it('keeps confusable letters clearly distinct (>= 3 differing pixels)', () => {
    for (const [a, b] of CONFUSABLE_PAIRS) {
      const A = bitmap(a)!;
      const B = bitmap(b)!;
      let diff = 0;
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < 8; x++) if (!!A.rows[y]![x] !== !!B.rows[y]![x]) diff++;
      expect(diff, `${a} vs ${b}`).toBeGreaterThanOrEqual(3);
    }
  });
  it('draws the key shapes the way the printed letters look', () => {
    const ink = (ch: string) => bitmap(ch)!.rows.map((r) => r.map((b) => (b ? '#' : '.')).join(''));
    const w = (ch: string) => bitmap(ch)!.width;
    // closed outline? flood-fill the empty cells from outside the glyph box; interior cells that stay empty = closed
    const enclosed = (ch: string): number => {
      const rows = bitmap(ch)!.rows;
      const W = w(ch) + 2;
      const H = ROWS + 2;
      const on = (x: number, y: number) => !!rows[y - 1]?.[x - 1];
      const seen = new Set<string>(['0,0']);
      const stack: Array<[number, number]> = [[0, 0]];
      while (stack.length) {
        const [x, y] = stack.pop()!;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || on(nx, ny) || seen.has(`${nx},${ny}`)) continue;
          seen.add(`${nx},${ny}`);
          stack.push([nx, ny]);
        }
      }
      let inside = 0;
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (!on(x, y) && !seen.has(`${x},${y}`)) inside++;
      return inside;
    };
    // ם and ס are closed outlines (not filled); ם has square corners, ס has cut (round) corners
    expect(enclosed('ם'), 'ם closed').toBeGreaterThan(0);
    expect(enclosed('ס'), 'ס closed').toBeGreaterThan(0);
    expect(ink('ם')[1]![0]).toBe('#'); // sharp top-left corner
    expect(ink('ם')[8]![5]).toBe('#'); // sharp bottom-right corner
    expect(ink('ם')[2]![1]).toBe('.'); // hollow inside
    expect(ink('ס')[1]![0]).toBe('.'); // round corner
    // ט is open at the top, מ is open at the bottom, ב/כ/נ/ג are open shapes
    for (const ch of 'טמבכנגדהחת') expect(enclosed(ch), `${ch} must be open`).toBe(0);
    // ט: gap in the top row between its left stem and its curl
    expect(ink('ט')[1]!.slice(1, 3)).toBe('..');
    // מ: open gap on the bottom row between the left leg and the right foot
    expect(ink('מ')[8]!.slice(1, 4)).toBe('...');
    // נ is narrow with a base; כ is wider, rounded on its RIGHT and open to the LEFT (like a reversed C, not a Latin C)
    expect(w('נ')).toBeLessThan(w('כ'));
    expect(ink('נ')[8]).toBe('#####');
    const kaf = ink('כ');
    const kafW = w('כ');
    for (let y = 2; y <= 7; y++) expect(kaf[y]![0], `כ row ${y}: leftmost column must be empty (open left)`).toBe('.');
    for (let y = 3; y <= 6; y++) expect(kaf[y]![kafW - 1], `כ row ${y}: right side must be solid`).toBe('#');
    expect(kaf[1]![kafW - 1], 'כ rounded top-right corner').toBe('.');
    expect(kaf[8]![kafW - 1], 'כ rounded bottom-right corner').toBe('.');
    expect(kaf[1]![0]).toBe('#'); // top bar reaches the left edge
    expect(kaf[8]![0]).toBe('#'); // bottom bar reaches the left edge
    // ב keeps its square corner and a base that extends past the stem; כ has neither
    expect(ink('ב')[1]!.endsWith('#.')).toBe(true);
    expect(ink('ב')[8]![w('ב') - 1]).toBe('#');
    expect(ink('ב')[3]![w('ב') - 2]).toBe('#');
  });
  it('final letters descend below the baseline, regular ones do not', () => {
    for (const ch of 'ךןףץ') expect(bitmap(ch)!.rows[10]!.some(Boolean), ch).toBe(true);
    for (const ch of 'אבגדהוזחטיכמנסעפצרשתם') expect(bitmap(ch)!.rows[9]!.some(Boolean), ch).toBe(false);
  });
  it('ships a valid woff2 that matches the generator', () => {
    const file = join(dir, 'pixel-hebrew.woff2');
    expect(existsSync(file)).toBe(true);
    const buf = readFileSync(file);
    expect(buf.toString('latin1', 0, 4)).toBe('wOF2');
    expect(buf.readUInt32BE(8)).toBe(buf.length);
    expect(buf.equals(otfToWoff2(buildOtf()))).toBe(true);
  });
  it('font.css declares HgramPixel with a relative url', () => {
    const css = readFileSync(join(dir, 'font.css'), 'utf8');
    expect(css).toContain('@font-face');
    expect(css).toMatch(/font-family:\s*'HgramPixel'/);
    expect(css).toMatch(/url\('\.\/pixel-hebrew\.woff2'\)/);
  });
});

describe('PWA icons', () => {
  it.each(['icon-192.png', 'icon-512.png', 'maskable-512.png'])('%s is a PNG of the right size', (f) => {
    const buf = readFileSync(join(__dirname, '..', '..', '..', 'public', 'icons', f));
    expect(buf.subarray(1, 4).toString('latin1')).toBe('PNG');
    const size = f.includes('192') ? 192 : 512;
    expect(buf.readUInt32BE(16)).toBe(size);
    expect(buf.readUInt32BE(20)).toBe(size);
  });
});
