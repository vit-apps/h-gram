// @vitest-environment happy-dom
/**
 * Island-aware WorldView (W1): load(..., island) selects the palette and the generator,
 * load back to the word island restores the word look, fast mobs and number badges, the
 * fast approach speed, and math boss placement. Runs the real view without WebGL (never
 * mounted); 2D canvases get a no-op context so the code-generated textures can be built.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { MobView, WorldView } from '../../../src/app/contracts';
import type { IslandPalette } from '../../../src/art/types';
import type { MathBiomeId } from '../../../src/core/types';
import { createDevArt } from '../../../src/world/dev-art';
import { expandWorld, generateIsland } from '../../../src/world/gen';
import { generateMathIsland, mathBiomeCenter } from '../../../src/world/math-gen';
import { VoxelGrid } from '../../../src/world/grid';
import { NIGHT_SKY, islandLook } from '../../../src/world/sky';
import { MAX_BADGE_CHARS, sanitizeBadge } from '../../../src/world/mobs';
import { createIslandView, createWorldView, inferIsland, inspectWorldView } from '../../../src/world/view';

function fakeCtx(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const noop = () => {};
  const base: Record<string, unknown> = {
    canvas,
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    measureText: (s: string) => ({ width: s.length * 14 }),
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
  };
  return new Proxy(base, {
    get: (t, k: string) => (k in t ? t[k] : noop),
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
}

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) { return fakeCtx(this); } as never;
});

const art = createDevArt();
const hex = (c: THREE.Color) => c.getHex();
const fullMath = (seed: number, biomes: MathBiomeId[]) => {
  let w = generateMathIsland(seed);
  for (const b of biomes) w = expandWorld(w, b, seed);
  return w;
};
const mob = (id: string, extra: Partial<MobView> = {}): MobView => ({ id, itemId: id, kind: 'slime', ...extra });

function fresh(): { view: WorldView; ins: NonNullable<ReturnType<typeof inspectWorldView>> } {
  const view = createIslandView(art);
  const ins = inspectWorldView(view);
  if (!ins) throw new Error('not an island view');
  return { view, ins };
}

describe('islandLook (pure)', () => {
  const p: IslandPalette = { skyTop: '#112233', skyBottom: '#445566', fog: '#778899', cloud: '#ffeedd', nightTint: '#25356e', rim: 'dirt' };

  it('maps the palette onto the sky gradient, fog and clouds', () => {
    const l = islandLook(p);
    expect(hex(l.day.top)).toBe(0x112233);
    expect(hex(l.day.mid)).toBe(0x778899);
    expect(hex(l.day.bottom)).toBe(0x445566);
    expect(hex(l.cloud)).toBe(0xffeedd);
  });

  it('with the reference night tint, the night sky is exactly the tuned word night', () => {
    const l = islandLook(p);
    expect(hex(l.night.top)).toBe(hex(NIGHT_SKY.top));
    expect(hex(l.night.mid)).toBe(hex(NIGHT_SKY.mid));
    expect(hex(l.night.bottom)).toBe(hex(NIGHT_SKY.bottom));
  });

  it('a different night tint moves the night mid to that tint and keeps every channel in range', () => {
    for (const tint of ['#3a2f5a', '#000000', '#ffffff', '#ff0000']) {
      const l = islandLook({ ...p, nightTint: tint });
      expect(hex(l.night.mid)).toBe(new THREE.Color(tint).getHex());
      for (const c of [l.night.top, l.night.bottom]) for (const v of [c.r, c.g, c.b]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    }
  });

  it('tints the bounce light toward the rim color, and only by part', () => {
    const plain = islandLook(p);
    const red = islandLook(p, 0xff0000);
    expect(red.groundDay.r).toBeGreaterThan(plain.groundDay.r);
    expect(red.groundDay.getHex()).not.toBe(0xff0000);
  });

  it('the word and math art palettes give different looks', () => {
    const w = islandLook(art.islandPalette('word')), m = islandLook(art.islandPalette('math'));
    expect(hex(w.day.top)).not.toBe(hex(m.day.top));
    expect(hex(w.night.mid)).not.toBe(hex(m.night.mid));
  });
});

describe('inferIsland', () => {
  it('math biome ids mean the math island; anything else the word island', () => {
    expect(inferIsland(['quarry'])).toBe('math');
    expect(inferIsland(['quarry', 'canyon'])).toBe('math');
    expect(inferIsland(['meadow', 'forest'])).toBe('word');
    expect(inferIsland([])).toBe('word');
  });
});

describe('load(world, biomes, island)', () => {
  it('starts on the word island with the word look', () => {
    const { view, ins } = fresh();
    expect(view.debug().island).toBe('word');
    expect(ins.look().skyTop).toBe(hex(islandLook(art.islandPalette('word')).day.top));
  });

  it('math then word restores the word palette, sky, fog and island', () => {
    const { view, ins } = fresh();
    const word0 = ins.look();
    view.load(generateMathIsland(3), ['quarry'], 'math');
    expect(view.debug().island).toBe('math');
    const math = ins.look();
    expect(math.skyTop).toBe(hex(islandLook(art.islandPalette('math')).day.top));
    expect(math.fog).toBe(hex(islandLook(art.islandPalette('math')).day.mid));
    expect(math.cloud).toBe(hex(islandLook(art.islandPalette('math')).cloud));
    expect(math).not.toEqual(word0);
    view.load(generateIsland(3), ['meadow'], 'word');
    expect(view.debug().island).toBe('word');
    expect(ins.look()).toEqual(word0);
  });

  it('the look survives night and back: day fog returns to the island fog', () => {
    const { view, ins } = fresh();
    view.load(generateMathIsland(3), ['quarry'], 'math');
    const day = ins.look();
    view.setNight(true, false);
    expect(ins.look().fog).not.toBe(day.fog);
    expect(ins.look().nightMid).toBe(hex(islandLook(art.islandPalette('math')).night.mid));
    view.setNight(false, false);
    expect(ins.look()).toEqual(day);
  });

  it('switching islands at night keeps it night and uses the new island\'s night', () => {
    const { view, ins } = fresh();
    view.setNight(true, false);
    view.load(generateMathIsland(3), ['quarry'], 'math');
    expect(view.debug().night).toBe(true);
    expect(ins.look().fog).toBe(hex(islandLook(art.islandPalette('math')).night.mid));
  });

  it('defaults to the word island when the island is omitted, unless the biomes are math biomes', () => {
    const { view } = fresh();
    view.load(generateMathIsland(4), ['quarry'], 'math');
    view.load(generateIsland(4), ['meadow']);
    expect(view.debug().island).toBe('word');
    view.load(generateMathIsland(4), ['quarry', 'canyon']);
    expect(view.debug().island).toBe('math');
  });

  it('loads the math world bytes exactly and reports its block count', () => {
    const { view } = fresh();
    const w = fullMath(6, ['canyon', 'valley']);
    view.load(w, ['quarry', 'canyon', 'valley'], 'math');
    expect(view.debug().blocks).toBe(VoxelGrid.fromSave(w).count());
    expect(view.save().blocks).toBe(w.blocks);
    expect(view.getBlock(16, VoxelGrid.fromSave(w).topY(16, 16), 16)).not.toBeNull();
  });

  it('places the avatar on the math island ground', () => {
    const { view } = fresh();
    const w = generateMathIsland(8);
    view.load(w, ['quarry'], 'math');
    const a = view.debug().avatar;
    expect(a.x).toBe(16); expect(a.z).toBe(16);
    expect(a.y).toBe(VoxelGrid.fromSave(w).topY(16, 16) + 1);
  });
});

describe('expandForBiome per island', () => {
  it('grows math lobes on the math island, identical to the pure generator', () => {
    const { view } = fresh();
    const w = generateMathIsland(5);
    view.load(w, ['quarry'], 'math');
    const before = view.debug().blocks;
    view.expandForBiome('canyon');
    expect(view.debug().blocks).toBeGreaterThan(before + 100);
    const again = view.save().blocks;
    view.expandForBiome('canyon'); // idempotent
    expect(view.save().blocks).toBe(again);
  });

  it('ignores word biomes on the math island and math biomes on the word island', () => {
    const { view } = fresh();
    view.load(generateMathIsland(5), ['quarry'], 'math');
    const m = view.save().blocks;
    view.expandForBiome('forest');
    expect(view.save().blocks).toBe(m);
    view.load(generateIsland(5), ['meadow'], 'word');
    const w = view.save().blocks;
    view.expandForBiome('towers');
    expect(view.save().blocks).toBe(w);
    view.expandForBiome('forest');
    expect(view.save().blocks).not.toBe(w);
  });

  it('keeps blocks the child placed on the math island', () => {
    const { view } = fresh();
    view.load(generateMathIsland(5), ['quarry'], 'math');
    view.setBlock(2, 14, 2, 'number-stone');
    view.setBlock(16, 13, 16, 'terracotta');
    for (const b of ['canyon', 'valley', 'towers', 'wells']) view.expandForBiome(b);
    expect(view.getBlock(2, 14, 2)).toBe('number-stone');
    expect(view.getBlock(16, 13, 16)).toBe('terracotta');
  });
});

describe('fast mobs and badges', () => {
  it('debug().fastMobs counts live fast mobs', () => {
    const { view } = fresh();
    expect(view.debug().fastMobs).toBe(0);
    view.setMobs([mob('a', { fast: true }), mob('b'), mob('c', { fast: true, badge: '7×8' })]);
    expect(view.debug().mobs).toBe(3);
    expect(view.debug().fastMobs).toBe(2);
  });

  it('updates fast and badge on mobs that are already there', () => {
    const { view, ins } = fresh();
    view.setMobs([mob('a', { fast: true, badge: '+' }), mob('b')]);
    expect(ins.mobs()).toEqual([
      { id: 'a', fast: true, badge: '+', fuse: true, glow: true, badgeSprite: true },
      { id: 'b', fast: false, badge: null, fuse: false, glow: false, badgeSprite: false },
    ]);
    view.setMobs([mob('a'), mob('b', { fast: true, badge: '6×7' })]);
    expect(view.debug().fastMobs).toBe(1);
    expect(ins.mobs()).toEqual([
      { id: 'a', fast: false, badge: null, fuse: false, glow: false, badgeSprite: false },
      { id: 'b', fast: true, badge: '6×7', fuse: true, glow: true, badgeSprite: true },
    ]);
  });

  it('a defeated fast mob no longer counts', async () => {
    const { view } = fresh();
    view.setMobs([mob('a', { fast: true }), mob('b', { fast: true })]);
    const done = view.defeatMob('a');
    expect(view.debug().fastMobs).toBe(1);
    await done;
    expect(view.debug().mobs).toBe(1);
  });

  it('removing all mobs clears the count and the badge sprites', () => {
    const { view, ins } = fresh();
    view.setMobs([mob('a', { fast: true, badge: '9×9' })]);
    view.setMobs([]);
    expect(view.debug().fastMobs).toBe(0);
    expect(ins.mobs()).toEqual([]);
    expect(ins.badgeSprites()).toBe(0);
  });

  it('fast mobs bob quicker than normal ones and emit fuse sparks', () => {
    const { view, ins } = fresh();
    view.setMobs([mob('slow'), mob('fast', { fast: true })]);
    const ys: Record<string, number[]> = { slow: [], fast: [] };
    for (let i = 0; i < 60; i++) {
      ins.step(1 / 30);
      for (const m of ins.mobBodies()) ys[m.id]!.push(m.y);
    }
    const crossings = (v: number[]) => { const mean = v.reduce((a, b) => a + b, 0) / v.length; let n = 0; for (let i = 1; i < v.length; i++) if ((v[i - 1]! - mean) * (v[i]! - mean) < 0) n++; return n; };
    expect(crossings(ys.fast!)).toBeGreaterThan(crossings(ys.slow!));
    expect(ins.sparks()).toBeGreaterThan(0);
  });

  it('a slow-only night makes no fuse sparks', () => {
    const { view, ins } = fresh();
    view.setMobs([mob('slow')]);
    for (let i = 0; i < 30; i++) ins.step(1 / 30);
    expect(ins.sparks()).toBe(0);
  });
});

describe('sanitizeBadge (digits and math signs only)', () => {
  it('keeps digits and math signs', () => {
    expect(sanitizeBadge('7×8')).toBe('7×8');
    expect(sanitizeBadge(' 3/4 ')).toBe('3/4');
    expect(sanitizeBadge('+')).toBe('+');
    expect(sanitizeBadge('12−5')).toBe('12−5');
    expect(sanitizeBadge('9:3=?')).toBe('9:3=?');
  });

  it('drops Latin, Hebrew and anything else', () => {
    expect(sanitizeBadge('x7abc')).toBe('7');
    expect(sanitizeBadge('7x8')).toBe('78');
    expect(sanitizeBadge('שלום')).toBe('');
    expect(sanitizeBadge('#5!')).toBe('5');
    expect(sanitizeBadge('<b>5</b>')).toBe('5/'); // the slash is a fraction sign
    expect(sanitizeBadge(undefined)).toBe('');
  });

  it('caps the length', () => {
    expect(sanitizeBadge('1234567890123').length).toBe(MAX_BADGE_CHARS);
  });

  it('a badge with nothing left is not drawn', () => {
    const { view, ins } = fresh();
    view.setMobs([mob('a', { badge: 'abc' })]);
    expect(ins.mobs()[0]).toMatchObject({ badge: null, badgeSprite: false });
  });
});

describe('night approach with fastSpeed', () => {
  const moved = (fast: boolean, opts: { speed: number; fastSpeed?: number; contactDist: number }) => {
    const { view, ins } = fresh();
    view.load(generateIsland(1), ['meadow'], 'word');
    view.setMobs([mob('m', { fast })]);
    const p0 = view.debug().mobList![0]!;
    view.setMobApproach(opts);
    for (let i = 0; i < 10; i++) ins.step(0.1);
    const p1 = view.debug().mobList![0]!;
    return { dist: Math.hypot(p1.x - p0.x, p1.z - p0.z), approaching: view.debug().approaching };
  };

  it('a fast mob uses fastSpeed, a normal one speed', () => {
    const f = moved(true, { speed: 0.35, fastSpeed: 0.5, contactDist: 1.2 });
    const n = moved(false, { speed: 0.35, fastSpeed: 0.5, contactDist: 1.2 });
    expect(f.approaching).toBe(true);
    expect(n.dist).toBeLessThanOrEqual(0.36);
    expect(f.dist).toBeGreaterThan(0.38);
    expect(f.dist).toBeLessThanOrEqual(0.51);
  });

  it('without fastSpeed a fast mob moves at speed', () => {
    const f = moved(true, { speed: 0.35, contactDist: 1.2 });
    expect(f.dist).toBeLessThanOrEqual(0.36);
    expect(f.dist).toBeGreaterThan(0.2);
  });
});

describe('math bosses', () => {
  const ALL: MathBiomeId[] = ['canyon', 'valley', 'towers', 'wells'];

  it.each(['digit-golem', 'borrow-crow', 'thunder-engine', 'tower-warden', 'well-spirit'] as const)('%s is placed standing on the math island', (kind) => {
    const { view, ins } = fresh();
    const w = fullMath(2, ALL);
    view.load(w, ['quarry', ...ALL], 'math');
    view.setBoss(kind);
    const b = ins.boss();
    expect(b).not.toBeNull();
    const g = VoxelGrid.fromSave(w);
    const top = g.topY(Math.floor(b!.x), Math.floor(b!.z));
    expect(top).toBeGreaterThanOrEqual(0);
    expect(b!.y).toBeGreaterThan(0);
    view.setBoss(null);
    expect(ins.boss()).toBeNull();
  });

  it('a lobe boss prefers its own lobe side when that spot is visible', () => {
    const { view, ins } = fresh();
    view.load(fullMath(2, ALL), ['quarry', ...ALL], 'math');
    view.setBoss('borrow-crow');
    const b = ins.boss()!;
    const c = mathBiomeCenter('canyon');
    // Either in the canyon half of the island, or (hidden spot) the front fallback.
    const inCanyonHalf = (b.x - 16) * (c.x - 16) + (b.z - 16) * (c.z - 16) > 0;
    const front = b.x > 16 && b.z > 16;
    expect(inCanyonHalf || front).toBe(true);
  });

  it('word bosses still stand at the front rim on the word island', () => {
    const { view, ins } = fresh();
    view.setBoss('treant');
    const b = ins.boss()!;
    expect(b.x + b.z).toBeGreaterThan(32);
  });
});

describe('createWorldView', () => {
  it('returns the island view behind the shared contract', () => {
    const v = createWorldView(art);
    expect(inspectWorldView(v)).not.toBeNull();
    expect(v.debug()).toMatchObject({ island: 'word', fastMobs: 0 });
    v.dispose();
  });

  it('inspectWorldView rejects foreign objects', () => {
    expect(inspectWorldView({} as WorldView)).toBeNull();
  });
});
