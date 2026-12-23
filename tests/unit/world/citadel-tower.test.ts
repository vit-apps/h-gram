// @vitest-environment happy-dom
/**
 * The citadel tower (W-P2): one block per star spiralling up, a crown per full tier, a
 * banner per open station, the site on the meadow, and the real view wiring (setCitadel,
 * WorldDebug.citadel, word island only).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { CitadelView } from '../../../src/core/types';
import {
  CitadelTower, MAX_FLOORS, MAX_STARS, RING, TOWER_SPAN, normalizeView, pickTowerSite, towerBlocks, towerHeight,
} from '../../../src/world/citadel-tower';
import { footprint } from '../../../src/world/table-frame';
import { BLOCK_IDS } from '../../../src/world/blocks-index';
import { expandWorld, generateIsland } from '../../../src/world/gen';
import { generateMathIsland } from '../../../src/world/math-gen';
import { VoxelGrid } from '../../../src/world/grid';
import { createDevArt } from '../../../src/world/dev-art';
import { buildBlockAtlas } from '../../../src/world/textures';
import { createIslandView } from '../../../src/world/view';
import * as THREE from 'three';

const cv = (floors: number, crowns: CitadelView['crowns'] = [], opened: CitadelView['opened'] = ['bridge']): CitadelView => ({ floors, crowns, opened });
const key = (b: { x: number; y: number; z: number }) => `${b.x},${b.y},${b.z}`;
const wall = (v: CitadelView) => towerBlocks(v).filter((b) => b.y >= 1 && b.x >= 1 && b.x <= 3 && b.z >= 1 && b.z <= 3 && !(b.x === 2 && b.z === 2));

describe('towerBlocks', () => {
  it('appears with the first station: a foundation plate, a flag, a banner', () => {
    const bs = towerBlocks(cv(0));
    expect(bs.filter((b) => b.y === 0 && b.block === 'stone')).toHaveLength(9);
    expect(bs.some((b) => b.block === 'wool-red' && b.y > 0)).toBe(true); // the flag
    expect(wall(cv(0)).filter((b) => b.block !== 'wood' && b.block !== 'wool-red')).toHaveLength(0);
  });

  it('grows exactly one wall block per star, spiralling up 8 blocks a floor', () => {
    for (let n = 0; n <= MAX_STARS; n++) {
      const blocks = towerBlocks(cv(n)).filter((b) => b.y >= 1 && b.y <= MAX_FLOORS && (b.x !== 2 || b.z !== 2) && b.x >= 1 && b.x <= 3 && b.z >= 1 && b.z <= 3);
      // Flag and roof live on the middle column; banners outside; crowns above the walls.
      const walls = blocks.filter((b) => b.y <= Math.ceil(n / RING));
      expect(walls.length, `stars ${n}`).toBe(n);
    }
    // The 9th star starts floor 2 right above the first block.
    const first = towerBlocks(cv(1)).find((b) => b.y === 1 && !(b.x === 2 && b.z === 2) && b.x >= 1 && b.x <= 3 && b.z >= 1 && b.z <= 3)!;
    const ninth = towerBlocks(cv(9)).filter((b) => b.y === 2 && b.x >= 1 && b.x <= 3 && b.z >= 1 && b.z <= 3 && !(b.x === 2 && b.z === 2));
    expect(ninth.map((b) => [b.x, b.z])).toEqual([[first.x, first.z]]);
    expect(MAX_STARS).toBe(54);
    expect(MAX_FLOORS).toBe(7);
  });

  it('has a door on the front, windows above, no two blocks in one cell, only real blocks', () => {
    for (const v of [cv(0), cv(5), cv(17, ['stone']), cv(54, ['stone', 'iron', 'diamond'], ['bridge', 'duel', 'detective', 'forge', 'arena', 'scroll'])]) {
      const bs = towerBlocks(v);
      const keys = bs.map(key);
      expect(new Set(keys).size, JSON.stringify(v)).toBe(keys.length);
      for (const b of bs) {
        expect(BLOCK_IDS).toContain(b.block);
        expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x).toBeLessThan(TOWER_SPAN);
        expect(b.z).toBeGreaterThanOrEqual(0); expect(b.z).toBeLessThan(TOWER_SPAN);
        expect(b.y).toBeGreaterThanOrEqual(0);
      }
    }
    const full = towerBlocks(cv(24));
    expect(full.filter((b) => b.block === 'door').map((b) => [b.x, b.z])).toEqual([[2, 3], [2, 3]]); // front (+z), two high
    expect(full.some((b) => b.block === 'glass')).toBe(true);
  });

  it('puts one crown per full tier on top, stacked in tier order, battlements on the last', () => {
    const v = cv(54, ['diamond', 'stone', 'iron']); // any order in the view
    const bs = towerBlocks(v);
    const ring = (id: string) => bs.filter((b) => b.block === id);
    const y = (id: string) => Math.min(...ring(id).map((b) => b.y));
    expect(ring('stone').length).toBeGreaterThan(8);
    expect(ring('iron-block')).toHaveLength(8);
    expect(ring('diamond-block')).toHaveLength(12); // a ring plus 4 battlements
    const walls = wall(cv(54)).filter((b) => b.block !== 'wood' && b.block !== 'wool-red');
    expect(Math.max(...walls.map((b) => b.y))).toBe(MAX_FLOORS);
    expect(y('stone')).toBe(0); // the plate; the stone crown ring sits on the walls
    expect(ring('stone').filter((b) => b.y === MAX_FLOORS + 1)).toHaveLength(8);
    expect(y('iron-block')).toBe(MAX_FLOORS + 2);
    expect(y('diamond-block')).toBe(y('iron-block') + 1);
    expect(towerHeight(v)).toBeLessThanOrEqual(15);
    expect(towerBlocks(cv(54)).some((b) => b.block === 'iron-block')).toBe(false);
  });

  it('hangs one banner per opened station, each its own colour', () => {
    const all: CitadelView['opened'] = ['bridge', 'duel', 'detective', 'forge', 'arena', 'scroll'];
    for (let k = 1; k <= 6; k++) {
      const bs = towerBlocks(cv(30, [], all.slice(0, k)));
      const outside = bs.filter((b) => b.x === 0 || b.x === 4 || b.z === 0 || b.z === 4);
      expect(outside.filter((b) => b.block !== 'wood')).toHaveLength(k);
      expect(new Set(outside.filter((b) => b.block !== 'wood').map((b) => b.block)).size).toBe(k);
    }
  });

  it('normalizes bad views and adds footings on uneven ground', () => {
    expect(normalizeView({ floors: -3, crowns: ['iron', 'iron'], opened: [] })).toEqual({ floors: 0, crowns: ['iron'], opened: [] });
    expect(normalizeView({ floors: 999, crowns: [], opened: [] }).floors).toBe(MAX_STARS);
    expect(normalizeView({ floors: Number.NaN, crowns: [], opened: [] }).floors).toBe(0);
    const flat = towerBlocks(cv(3));
    const up = towerBlocks(cv(3), 2);
    expect(up.length).toBe(flat.length + 18);
    expect(up.filter((b) => b.y < 2).every((b) => b.block === 'stone')).toBe(true);
  });
});

describe('pickTowerSite', () => {
  it('finds a clear meadow spot beside the spawn on every seed (also on the fully grown island)', () => {
    for (const seed of [1, 2, 3, 7, 42, 99, 123, 2026]) {
      let w = generateIsland(seed);
      for (const b of ['forest', 'desert', 'mountains', 'caves', 'fire'] as const) w = expandWorld(w, b, seed + 1);
      const g = VoxelGrid.fromSave(w);
      const s = pickTowerSite(g, { x: 16, z: 16 }, { x: 16, z: 16 });
      expect(s, `seed ${seed}`).not.toBeNull();
      expect(s!.x % 1).toBe(0.5); // a cell center: the tower sits on the grid
      for (const p of footprint(s!.x, s!.z, 0, 3, 3)) {
        const t = g.topY(p.x, p.z);
        expect(t).toBeGreaterThanOrEqual(s!.y - 1 - s!.drop);
        expect(t).toBeLessThan(s!.y);
        expect(Math.hypot(p.x + 0.5 - 16.5, p.z + 0.5 - 16.5)).toBeGreaterThanOrEqual(2.2);
      }
      expect(Math.hypot(s!.x - 16, s!.z - 16)).toBeLessThan(8);
      expect(s!.x - 16 - (s!.z - 16), `seed ${seed}: left of the spawn on screen`).toBeLessThan(0);
    }
  });
});

describe('CitadelTower (three.js, no renderer)', () => {
  beforeAll(() => {
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) { return fakeCtx(this); } as never;
  });

  it('meshes the blocks with the island materials, grows per star, sparkles a new star', () => {
    const atlas = buildBlockAtlas(createDevArt());
    const mats = [new THREE.MeshLambertMaterial(), new THREE.MeshLambertMaterial(), new THREE.MeshLambertMaterial()];
    let sparks = 0;
    const t = new CitadelTower(atlas, mats, () => { sparks++; });
    expect(t.group.visible).toBe(false);
    t.set(cv(0));
    t.place({ x: 10.5, z: 14.5, y: 9, yaw: 0, drop: 0 });
    expect(t.group.visible).toBe(true);
    expect(t.group.position.toArray()).toEqual([8, 9, 12]);
    const tris = () => t.group.children.reduce((n, o) => n + (((o as THREE.Mesh).geometry?.index?.count) ?? 0), 0);
    const t0 = tris();
    t.set(cv(12));
    expect(tris()).toBeGreaterThan(t0);
    expect(sparks).toBeGreaterThan(0);
    expect(t.blocksHigh()).toBeGreaterThanOrEqual(3);
    expect(t.hit({ x: 10.5, y: 11, z: 30 }, { x: 0, y: 0, z: -1 })).not.toBeNull();
    expect(t.hit({ x: 20.5, y: 11, z: 30 }, { x: 0, y: 0, z: -1 })).toBeNull();
    expect(t.columns()).toHaveLength(9);
    const st = t.standCell()!;
    expect(t.columns().some((c) => c.x === st.x && c.z === st.z)).toBe(false);
    t.set(null);
    expect(t.group.visible).toBe(false);
    t.dispose();
    atlas.dispose();
  });
});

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

describe('WorldView.setCitadel', () => {
  beforeAll(() => {
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) { return fakeCtx(this); } as never;
  });

  it('shows the tower on the word island only and reports it in WorldDebug.citadel', async () => {
    const view = createIslandView(createDevArt());
    expect(view.debug().citadel ?? null).toBeNull();
    view.load(generateIsland(5), ['meadow'], 'word');
    view.setCitadel(cv(11, ['stone']));
    expect(view.debug().citadel).toEqual({ floors: 11, crowns: 1 });
    const tower = (view as unknown as { tower: CitadelTower }).tower;
    expect(tower.group.visible).toBe(true);
    const cols = new Set(tower.columns().map((c) => `${c.x},${c.z}`));
    for (const c of view.oreCandidates()) expect(cols.has(`${c.x},${c.z}`)).toBe(false);
    // Walk to it.
    const p = view.walkTo({ actor: 'citadel' }, 1);
    const ins = (await import('../../../src/world/view')).inspectWorldView(view)!;
    for (let k = 0; k < 200; k++) ins.step(0.05);
    expect(await p).toBe('arrived');
    // The math island hides it.
    view.load(generateMathIsland(5), ['quarry'], 'math');
    expect(tower.group.visible).toBe(false);
    expect(await view.walkTo({ actor: 'citadel' })).toBe('nearest');
    view.load(generateIsland(5), ['meadow'], 'word');
    expect(tower.group.visible).toBe(true);
    view.setCitadel(null);
    expect(view.debug().citadel ?? null).toBeNull();
    expect(tower.group.visible).toBe(false);
    view.dispose();
  });
});
