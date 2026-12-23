// @vitest-environment happy-dom
/**
 * The multiplication-table frame (W-P2): the 11 × 11 layout, tiers as block looks, cracks,
 * the mirror-twin flight, row slides, the wall and the beacon, the site on the quarry, the
 * tap box, and the real view wiring (setTableMonument, WorldDebug.table, walking around it).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { TableMonumentView, TableTier } from '../../../src/core/types';
import {
  ATLAS_COLS, ATLAS_ROWS, CELL, FRAME_D, FRAME_H, FRAME_N, FRAME_W, FRAME_YAW, INSET, TILE, TILE_COUNT, TILE_PX, TableFrame, cellCenter, cellTile,
  crackMask, footprint, frameAtlasPixels, framePieces, frameStats, hasCrown, numberMask, pickFrameSite, pickSite, rayHitBox, tableChanges, tileInfo,
  type Site,
} from '../../../src/world/table-frame';
import { expandMathWorld, generateMathIsland } from '../../../src/world/math-gen';
import { generateIsland } from '../../../src/world/gen';
import { VoxelGrid } from '../../../src/world/grid';
import { createDevArt } from '../../../src/world/dev-art';
import { createIslandView } from '../../../src/world/view';

/** A view: tier per cell from a function of (r, c); foundation (row/col 1) at stone. */
function tview(tier: (r: number, c: number) => TableTier, opts: Partial<TableMonumentView> & { cracked?: (r: number, c: number) => boolean } = {}): TableMonumentView {
  const cells: TableMonumentView['cells'] = [];
  for (let r = 1; r <= 10; r++) for (let c = 1; c <= 10; c++) {
    const t: TableTier = r === 1 || c === 1 ? 2 : tier(Math.min(r, c), Math.max(r, c));
    cells.push({ r, c, tier: t, cracked: !!opts.cracked?.(Math.min(r, c), Math.max(r, c)) && t >= 2 });
  }
  return { cells, rowsCrafted: opts.rowsCrafted ?? [1], complete: opts.complete ?? false, gold: opts.gold ?? false };
}
const empty = () => tview(() => 0);
const SEEDS = [1, 2, 3, 7, 42, 99, 123, 2026];

describe('layout: 11 × 11 upright, headers on the top and the left', () => {
  it('has 121 slabs: the corner, 10 + 10 headers and the 100 cells, 1×1 at the top left', () => {
    const ps = framePieces(empty());
    expect(FRAME_N).toBe(11);
    expect(ps).toHaveLength(121);
    const corner = ps.filter((p) => p.i === 0 && p.j === 0);
    expect(corner.map((p) => p.tile)).toEqual([TILE.corner]);
    for (let n = 1; n <= 10; n++) {
      expect(ps.find((p) => p.i === n && p.j === 0)!.tile).toBe(TILE.header + n - 1); // the header row: 1..10
      expect(ps.find((p) => p.i === 0 && p.j === n)!.tile).toBe(TILE.header + n - 1); // the header column
    }
    for (let r = 1; r <= 10; r++) for (let c = 1; c <= 10; c++) {
      const p = ps.find((q) => q.r === r && q.c === c)!;
      expect([p.i, p.j]).toEqual([c, r]);
    }
    // Row 1 is above row 10, column 1 left of column 10; the frame is centered across.
    expect(cellCenter(1, 1).y).toBeGreaterThan(cellCenter(1, 10).y);
    expect(cellCenter(1, 1).x).toBeLessThan(cellCenter(10, 1).x);
    expect(cellCenter(0, 0).x).toBeCloseTo(-cellCenter(10, 0).x);
    expect(cellCenter(10, 10).y).toBeGreaterThan(0); // the bottom row stands on the plinth
    expect(FRAME_W).toBeCloseTo(FRAME_N * CELL + 0.5);
    expect(FRAME_W).toBeLessThanOrEqual(5.5); // fits on the quarry beside the crane
    expect(FRAME_H).toBeLessThanOrEqual(7); // never towers over the island
  });

  it('shows tiers as block looks: socket, shard, then engraved stone / iron / gold with the product', () => {
    const v = tview((r, c) => (r === 2 ? 0 : r === 3 ? 1 : r === 4 ? 2 : r === 5 ? 3 : 4) as TableTier, { rowsCrafted: [1, 9] });
    const ps = framePieces(v);
    const at = (r: number, c: number) => ps.find((p) => p.r === r && p.c === c)!;
    expect(at(2, 7).tile).toBe(TILE.socket);
    expect(at(3, 7).tile).toBe(TILE.shard);
    expect(tileInfo(at(4, 7).tile)).toEqual({ product: 28, tier: 2, cracked: false });
    expect(tileInfo(at(5, 7).tile)).toEqual({ product: 35, tier: 3, cracked: false });
    expect(tileInfo(at(9, 9).tile)).toEqual({ product: 81, tier: 4, cracked: false });
    expect(tileInfo(at(7, 4).tile)).toEqual({ product: 28, tier: 2, cracked: false }); // the twin shows the same block
    // Sockets sit deep, loose blocks a little back, crafted rows flush with the frame.
    expect(at(2, 7).inset).toBe(INSET.socket);
    expect(at(4, 7).inset).toBe(INSET.loose);
    expect(at(9, 9).inset).toBe(INSET.flush);
    expect(at(1, 5).inset).toBe(INSET.flush);
    // Iron and gold glow, stone does not; the diagonal (squares) is a little brighter.
    expect(at(4, 7).glow).toBe('none');
    expect(at(5, 7).glow).toBe('iron');
    expect(at(8, 9).glow).toBe('gold');
    expect(at(6, 6).shade).toBeGreaterThan(at(6, 7).shade);
    expect(at(2, 7).shade).toBeLessThan(at(4, 7).shade);
  });

  it('a cracked block keeps its tier, shows the crack, and stops glowing', () => {
    const v = tview(() => 4, { cracked: (r, c) => r === 6 && c === 7 });
    const p = framePieces(v).find((q) => q.r === 7 && q.c === 6)!;
    expect(tileInfo(p.tile)).toEqual({ product: 42, tier: 4, cracked: true });
    expect(p.glow).toBe('none');
    expect(frameStats(v)).toMatchObject({ lit: 100, cracked: 2 });
  });

  it('hides cells in flight', () => {
    const ps = framePieces(empty(), new Set([7 * 16 + 3]));
    expect(ps).toHaveLength(120);
    expect(ps.some((p) => p.r === 7 && p.c === 3)).toBe(false);
  });

  it('frameStats and the crown', () => {
    const v = empty();
    expect(frameStats(v)).toEqual({ lit: 19, cracked: 0, rows: 1, complete: false, gold: false });
    expect(hasCrown(v)).toBe(false);
    expect(hasCrown({ ...v, rowsCrafted: [1, 2, 5] })).toBe(false);
    expect(hasCrown({ ...v, rowsCrafted: [1, 2, 5, 10] })).toBe(true);
    expect(hasCrown(null)).toBe(false);
  });
});

describe('tiles and pixels', () => {
  it('every (product, tier, crack) has its own tile, and tileInfo inverts cellTile', () => {
    const seen = new Set<number>();
    for (const tier of [2, 3, 4] as TableTier[]) for (const cracked of [false, true]) for (let r = 1; r <= 10; r++) for (let c = 1; c <= 10; c++) {
      const t = cellTile(r, c, tier, cracked);
      expect(t).toBeGreaterThanOrEqual(TILE.cells);
      expect(t).toBeLessThan(TILE_COUNT);
      expect(seen.has(t)).toBe(false);
      seen.add(t);
      expect(tileInfo(t)).toEqual({ product: r * c, tier, cracked });
    }
    expect(cellTile(3, 4, 0, false)).toBe(TILE.socket);
    expect(cellTile(3, 4, 1, true)).toBe(TILE.shard);
    expect(tileInfo(TILE.header)).toBeNull();
    expect(ATLAS_COLS * ATLAS_ROWS).toBeGreaterThanOrEqual(TILE_COUNT);
  });

  it('engraves numbers in a crisp 3×5 pixel font, centered, distinct for 1..100', () => {
    const masks = new Set<string>();
    for (let n = 1; n <= 100; n++) {
      const m = numberMask(n);
      masks.add(m.join(''));
      let minX = 99, maxX = -1;
      for (let i = 0; i < m.length; i++) if (m[i]) { minX = Math.min(minX, i % TILE_PX); maxX = Math.max(maxX, i % TILE_PX); }
      const w = String(n).length * 4 - 1;
      expect(maxX - minX + 1).toBeLessThanOrEqual(w);
      expect(Math.abs(minX - (TILE_PX - 1 - maxX))).toBeLessThanOrEqual(2); // centered
    }
    expect(masks.size).toBe(100);
    // "1" is the classic pixel one with a flag and a foot: 8 ink pixels.
    expect(numberMask(1).reduce((a, b) => a + b, 0)).toBe(8);
    expect(crackMask().reduce((a, b) => a + b, 0)).toBeGreaterThan(10);
  });

  it('builds the atlas in code: opaque, gold brighter than stone, cracked darker, sockets dark', () => {
    const { width, height, data } = frameAtlasPixels();
    expect(width).toBe(ATLAS_COLS * TILE_PX);
    expect(height).toBe(ATLAS_ROWS * TILE_PX);
    const lum = (tile: number) => {
      const ox = (tile % ATLAS_COLS) * TILE_PX, oy = Math.floor(tile / ATLAS_COLS) * TILE_PX;
      let s = 0;
      for (let y = 0; y < TILE_PX; y++) for (let x = 0; x < TILE_PX; x++) {
        const o = ((oy + y) * width + ox + x) * 4;
        expect(data[o + 3]).toBe(255);
        s += data[o]! * 0.3 + data[o + 1]! * 0.59 + data[o + 2]! * 0.11;
      }
      return s / (TILE_PX * TILE_PX);
    };
    expect(lum(TILE.socket)).toBeLessThan(60);
    expect(lum(TILE.shard)).toBeGreaterThan(lum(TILE.socket));
    expect(lum(cellTile(6, 7, 4, false))).toBeGreaterThan(lum(cellTile(6, 7, 2, false)) - 10);
    expect(lum(cellTile(6, 7, 2, true))).toBeLessThan(lum(cellTile(6, 7, 2, false)) * 0.85);
    // The product is engraved: an ink pixel of "42" is dark on the stone block.
    const m = numberMask(42);
    const i = m.indexOf(1);
    const t = cellTile(6, 7, 2, false);
    const o = ((Math.floor(t / ATLAS_COLS) * TILE_PX + Math.floor(i / TILE_PX)) * width + (t % ATLAS_COLS) * TILE_PX + (i % TILE_PX)) * 4;
    expect(data[o]! + data[o + 1]! + data[o + 2]!).toBeLessThan(300);
  });
});

describe('tableChanges: twin flights, row slides, repairs', () => {
  it('animates nothing for the first view', () => {
    expect(tableChanges(null, tview(() => 4))).toEqual({ landed: [], flights: [], rows: [], repaired: [] });
  });

  it('a fact reaching stone lands its upper cell, and its mirror twin flies across the diagonal', () => {
    const a = empty();
    const b = tview((r, c) => (r === 3 && c === 7 ? 2 : 0));
    const ch = tableChanges(a, b);
    expect(ch.landed).toEqual([{ r: 3, c: 7 }]);
    expect(ch.flights).toEqual([{ from: { r: 3, c: 7 }, to: { r: 7, c: 3 } }]);
    // A square has no twin.
    expect(tableChanges(a, tview((r, c) => (r === 6 && c === 6 ? 2 : 0))).flights).toEqual([]);
    // Shards and upgrades (stone → iron) don't land anything.
    expect(tableChanges(a, tview((r, c) => (r === 3 && c === 7 ? 1 : 0))).landed).toEqual([]);
    expect(tableChanges(b, tview((r, c) => (r === 3 && c === 7 ? 3 : 0))).landed).toEqual([]);
  });

  it('the foundation lights without flights; a crafted row slides in; a sealed crack sparkles', () => {
    const before = tview(() => 0);
    const none = { ...before, cells: before.cells.map((c) => ({ ...c, tier: 0 as TableTier })), rowsCrafted: [] };
    expect(tableChanges(none, before).flights).toEqual([]);
    const ready = tview((r) => (r === 5 || r === 2 ? 2 : 0));
    const crafted = { ...ready, rowsCrafted: [1, 5] };
    expect(tableChanges(ready, crafted).rows).toEqual([5]);
    const cracked = tview(() => 2, { cracked: (r, c) => r === 4 && c === 8 });
    const sealed = tview(() => 2);
    expect(tableChanges(cracked, sealed).repaired.map((x) => `${x.r}x${x.c}`).sort()).toEqual(['4x8', '8x4']);
  });
});

describe('site and tap box', () => {
  it('footprint covers the rotated base', () => {
    expect(footprint(5.5, 5.5, 0, 3, 1)).toHaveLength(3);
    expect(footprint(5.5, 5.5, 0, 3, 3)).toHaveLength(9);
    const rot = footprint(10, 10, Math.PI / 4, 6.5, 1);
    expect(rot.length).toBeGreaterThan(6);
    // Along the diagonal x - z (the frame faces +x +z).
    for (const p of rot) expect(Math.abs((p.x + 0.5 - 10) + (p.z + 0.5 - 10))).toBeLessThan(1.8);
  });

  it('finds a clear spot on the quarry of every seed, behind the spawn, never on it, never in the air', () => {
    for (let seed = 0; seed < 60; seed++) {
      const g = VoxelGrid.fromSave(generateMathIsland(seed));
      const s = pickFrameSite(g, { x: 16, z: 16 }, { x: 16, z: 16 });
      expect(s, `seed ${seed}`).not.toBeNull();
      // Facing the default camera, give or take 45°.
      expect(Math.abs(s!.yaw - FRAME_YAW)).toBeLessThanOrEqual(0.8 + 1e-9);
      expect(s!.drop).toBeGreaterThanOrEqual(0);
      expect(s!.drop).toBeLessThanOrEqual(2);
      const cols = footprint(s!.x, s!.z, s!.yaw, FRAME_W + 0.5, FRAME_D + 0.25);
      for (const p of cols) {
        const t = g.topY(p.x, p.z);
        // Every column has ground within the plinth's reach, and nothing above it up to the frame top.
        expect(t, `seed ${seed} ${p.x},${p.z}`).toBeGreaterThanOrEqual(s!.y - 1 - s!.drop);
        expect(t).toBeLessThan(s!.y);
        for (let y = t + 1; y < Math.min(16, s!.y + FRAME_H); y++) expect(g.get(p.x, y, p.z)).toBe(0);
        expect(Math.hypot(p.x + 0.5 - 16.5, p.z + 0.5 - 16.5), `seed ${seed}`).toBeGreaterThanOrEqual(2);
      }
      // Behind the spawn (the camera looks from +x +z) and close to it: "next to the arrival point".
      expect((s!.x - 16) + (s!.z - 16), `seed ${seed}`).toBeLessThan(0);
      expect(Math.hypot(s!.x - 16, s!.z - 16)).toBeLessThan(7);
      expect(pickFrameSite(g, { x: 16, z: 16 }, { x: 16, z: 16 })).toEqual(s); // deterministic
    }
    // No room at all: null.
    expect(pickSite(new VoxelGrid(4, 4, 4), { width: 6, depth: 1, height: 6, yaw: 0, radius: 3, near: { x: 2, z: 2 }, avoid: [] })).toBeNull();
  });

  it('rayHitBox: hit from the front, miss beside, null behind; works rotated', () => {
    const site: Site = { x: 10, z: 10, y: 8, yaw: Math.PI / 4, drop: 0 };
    const dir = { x: -1, y: 0, z: -1 };
    expect(rayHitBox(site, 6, 6, 1, { x: 20, y: 10, z: 20 }, dir)).toBeGreaterThan(0);
    expect(rayHitBox(site, 6, 6, 1, { x: 20, y: 10, z: 20 }, { x: 1, y: 0, z: 1 })).toBeNull();
    expect(rayHitBox(site, 6, 6, 1, { x: 20, y: 20, z: 20 }, dir)).toBeNull(); // above it
    // Beside: shifted along the frame's own x (cos 45, -sin 45) by more than half its width.
    expect(rayHitBox(site, 6, 6, 1, { x: 20 + 3, y: 10, z: 20 - 3 }, dir)).toBeNull();
    expect(rayHitBox(site, 6, 6, 1, { x: 20 + 1.5, y: 10, z: 20 - 1.5 }, dir)).not.toBeNull();
  });
});

describe('TableFrame (three.js object, no renderer)', () => {
  const fx = () => {
    const log = { sparks: 0, bursts: 0 };
    return { log, env: { spark: () => { log.sparks++; }, burst: () => { log.bursts++; } } };
  };
  const site: Site = { x: 12, z: 12, y: 9, yaw: Math.PI / 4, drop: 0 };
  const verts = (f: TableFrame) => {
    let n = 0;
    f.group.traverse((o) => { const g = (o as { geometry?: { getAttribute(n: string): { count: number } | undefined } }).geometry; n += g?.getAttribute('position')?.count ?? 0; });
    return n;
  };

  it('is hidden until it has both a view and a site; merges all slabs into few meshes', () => {
    const { env } = fx();
    const f = new TableFrame(env);
    expect(f.group.visible).toBe(false);
    f.set(empty());
    expect(f.group.visible).toBe(false);
    f.place(site);
    expect(f.group.visible).toBe(true);
    expect(f.group.position.toArray()).toEqual([12, 9, 12]);
    const meshes = f.group.children.filter((o) => (o as { isMesh?: boolean }).isMesh);
    expect(meshes.length).toBeLessThanOrEqual(7); // 3 cell meshes, the stone, the beam (2), the halo
    expect(verts(f)).toBeGreaterThanOrEqual(121 * 24);
    f.set(null);
    expect(f.group.visible).toBe(false);
    f.dispose();
  });

  it('flies the mirror twin and lands it with a burst; never allocates a new animation per frame', () => {
    const { env, log } = fx();
    const f = new TableFrame(env);
    f.place(site);
    f.set(empty());
    f.set(tview((r, c) => (r === 3 && c === 7 ? 2 : 0)));
    expect(f.animating()).toBe(1);
    expect(log.sparks).toBeGreaterThan(0); // the landing cell sparkles
    for (let k = 0; k < 40; k++) f.update(0.05, k * 0.05, 0);
    expect(f.animating()).toBe(0);
    expect(log.bursts).toBe(1);
    f.dispose();
  });

  it('slides a crafted row in; a crown, the wall at night and the beacon beam', () => {
    const { env, log } = fx();
    const f = new TableFrame(env);
    f.place(site);
    const v = tview(() => 2, { rowsCrafted: [1, 2, 5] });
    f.set(v);
    f.set({ ...v, rowsCrafted: [1, 2, 5, 10] });
    expect(f.animating()).toBe(1);
    for (let k = 0; k < 40; k++) f.update(0.05, k * 0.05, 0);
    expect(log.bursts).toBeGreaterThan(0); // dust as the row lands
    const beam = () => f.group.children.filter((o) => o.visible && (o as { renderOrder: number }).renderOrder === 2).length;
    expect(beam()).toBe(0);
    const full = tview(() => 4, { rowsCrafted: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], complete: true, gold: true });
    f.set(full);
    expect(beam()).toBe(2);
    const before = log.sparks;
    for (let k = 0; k < 10; k++) f.update(0.1, k * 0.1, 1);
    expect(log.sparks).toBeGreaterThan(before); // sparks rise from the beacon
    f.dispose();
  });

  it('the tap box follows the site; columns() and standCell() are in front of and under the frame', () => {
    const { env } = fx();
    const f = new TableFrame(env);
    expect(f.hit({ x: 30, y: 12, z: 30 }, { x: -1, y: -0.1, z: -1 })).toBeNull();
    f.set(empty());
    f.place(site);
    expect(f.hit({ x: 30, y: 12, z: 30 }, { x: -1, y: -0.1, z: -1 })).not.toBeNull();
    const cols = f.columns();
    expect(cols.length).toBeGreaterThan(6);
    const s = f.standCell()!;
    expect(cols.some((c) => c.x === s.x && c.z === s.z)).toBe(false);
    expect(s.x + s.z).toBeGreaterThan(24); // in front (+x +z)
    f.dispose();
  });
});

// ───────────── the real view ─────────────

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

describe('WorldView.setTableMonument', () => {
  beforeAll(() => {
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) { return fakeCtx(this); } as never;
  });
  const art = createDevArt();

  it('shows the frame on the math island only and reports it in WorldDebug.table', () => {
    const view = createIslandView(art);
    expect(view.debug().table ?? null).toBeNull();
    view.load(generateMathIsland(7), ['quarry'], 'math');
    view.setTableMonument(empty());
    expect(view.debug().table).toEqual({ lit: 19, cracked: 0, rows: 1, complete: false, gold: false });
    // The frame's columns are walls: no ore spot lands under it.
    const s = (view as unknown as { tableFrame: TableFrame }).tableFrame;
    expect(s.group.visible).toBe(true);
    const cols = new Set(s.columns().map((c) => `${c.x},${c.z}`));
    for (const c of view.oreCandidates()) expect(cols.has(`${c.x},${c.z}`)).toBe(false);
    // The word island hides it, and switching back shows it again (no flights on reload).
    view.load(generateIsland(7), ['meadow'], 'word');
    expect(s.group.visible).toBe(false);
    expect(view.debug().table?.lit).toBe(19); // what was set stays reported
    view.load(generateMathIsland(7), ['quarry'], 'math');
    expect(s.group.visible).toBe(true);
    expect(s.animating()).toBe(0);
    view.setTableMonument(null);
    expect(view.debug().table ?? null).toBeNull();
    expect(s.group.visible).toBe(false);
    view.dispose();
  });

  it('stays put when the island grows, and the child can walk to it', async () => {
    const view = createIslandView(art);
    let w = generateMathIsland(3);
    w = expandMathWorld(w, 'canyon', 3);
    view.load(w, ['quarry', 'canyon'], 'math');
    view.setTableMonument(tview(() => 2, { rowsCrafted: [1, 2] }));
    const s = (view as unknown as { tableFrame: TableFrame }).tableFrame;
    const at = { ...s.site! };
    view.expandForBiome('valley');
    view.expandForBiome('falls');
    expect(s.site).toEqual(at);
    expect(view.debug().table?.lit).toBe(100);
    const p = view.walkTo({ actor: 'table' }, 1);
    const ins = (await import('../../../src/world/view')).inspectWorldView(view)!;
    for (let k = 0; k < 200; k++) ins.step(0.05);
    expect(await p).toBe('arrived');
    const a = view.avatarPos();
    const stand = s.standCell()!;
    expect(Math.hypot(a.x - (stand.x + 0.5), a.z - (stand.z + 0.5))).toBeLessThanOrEqual(1.6);
    view.dispose();
  });
});
