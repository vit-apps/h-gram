import { describe, expect, it } from 'vitest';
import { EventMarker, markerSeed, pickMarkerCell } from '../../../src/world/event-marker';
import { generateIsland, expandWorld } from '../../../src/world/gen';
import { VoxelGrid } from '../../../src/world/grid';
import { blockToByte } from '../../../src/world/blocks-index';
import type { BlockId } from '../../../src/core/types';

const AIR = 0;
const GROUND_IDS: BlockId[] = ['grass', 'dirt', 'stone', 'sand', 'sandstone', 'snow', 'ice', 'lava-rock'];
const GROUND = new Set(GROUND_IDS.map(blockToByte));

function isRimNear(g: VoxelGrid, x: number, z: number, r: number): boolean {
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (g.topY(x + dx, z + dz) < 0) return true;
  return false;
}

function islands(): { g: VoxelGrid; avatar: { x: number; z: number } }[] {
  const out: { g: VoxelGrid; avatar: { x: number; z: number } }[] = [];
  for (const seed of [1, 2, 3, 7, 42, 99]) {
    const w = generateIsland(seed);
    out.push({ g: VoxelGrid.fromSave(w), avatar: w.avatar });
  }
  const big = expandWorld(expandWorld(generateIsland(5), 'forest', 11), 'desert', 12);
  out.push({ g: VoxelGrid.fromSave(big), avatar: big.avatar });
  return out;
}

describe('pickMarkerCell', () => {
  it('picks a free top cell near the island edge with headroom on solid ground', () => {
    for (const { g, avatar } of islands()) {
      for (const seed of [1, 2, 3, 4, 5]) {
        const c = pickMarkerCell(g, { avatar, seed })!;
        expect(c).not.toBeNull();
        // c.y is the empty cell the chest occupies, sitting on the column's top block.
        expect(g.topY(c.x, c.z)).toBe(c.y - 1);
        expect(GROUND.has(g.get(c.x, c.y - 1, c.z))).toBe(true);
        expect(g.get(c.x, c.y, c.z)).toBe(AIR);
        expect(g.get(c.x, c.y + 1, c.z)).toBe(AIR);
        expect(c.y + 1).toBeLessThan(g.sy);
        expect(isRimNear(g, c.x, c.z, 2)).toBe(true);
      }
    }
  });

  it("never uses the avatar's cell or its neighbours", () => {
    for (const { g } of islands()) {
      // Put the avatar on every candidate in turn: the result must move away.
      for (const seed of [1, 9, 23]) {
        const first = pickMarkerCell(g, { avatar: { x: -50, z: -50 }, seed })!;
        const moved = pickMarkerCell(g, { avatar: { x: first.x, z: first.z }, seed })!;
        expect(moved).not.toBeNull();
        expect(Math.max(Math.abs(moved.x - first.x), Math.abs(moved.z - first.z))).toBeGreaterThan(1);
      }
    }
  });

  it('keeps clear of other actors passed in avoid', () => {
    const { g, avatar } = islands()[0]!;
    const first = pickMarkerCell(g, { avatar, seed: 3 })!;
    const next = pickMarkerCell(g, { avatar, seed: 3, avoid: [{ x: first.x + 0.5, z: first.z + 0.5 }] })!;
    expect(Math.hypot(next.x - first.x, next.z - first.z)).toBeGreaterThan(1.5);
  });

  it('is stable for a seed and varies across seeds', () => {
    const { g, avatar } = islands()[1]!;
    const a = pickMarkerCell(g, { avatar, seed: 17 });
    const b = pickMarkerCell(g.clone(), { avatar, seed: 17 });
    expect(a).toEqual(b);
    const cells = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((s) => JSON.stringify(pickMarkerCell(g, { avatar, seed: s }))));
    expect(cells.size).toBeGreaterThan(1);
  });

  it('prefers the side facing the camera when a front yaw is given', () => {
    const { g, avatar } = islands()[0]!;
    const yaw = Math.PI / 4; // camera at +x +z of the centre
    for (const seed of [1, 2, 3, 4]) {
      const c = pickMarkerCell(g, { avatar, seed, frontYaw: yaw, center: { x: 16, z: 16 } })!;
      const ang = Math.atan2(c.x + 0.5 - 16, c.z + 0.5 - 16);
      const diff = Math.abs(Math.atan2(Math.sin(ang - yaw), Math.cos(ang - yaw)));
      expect(diff).toBeLessThanOrEqual(Math.PI / 3 + 1e-9);
    }
  });

  it('returns null on an empty world', () => {
    expect(pickMarkerCell(new VoxelGrid(8, 8, 8), { avatar: { x: 0, z: 0 }, seed: 1 })).toBeNull();
  });
});

describe('markerSeed', () => {
  it('is a stable distinct number per kind', () => {
    expect(markerSeed('map')).toBe(markerSeed('map'));
    expect(new Set([markerSeed('map'), markerSeed('chest'), markerSeed('trader')]).size).toBe(3);
  });
});

describe('EventMarker', () => {
  const setup = () => {
    const w = generateIsland(1);
    const g = VoxelGrid.fromSave(w);
    const m = new EventMarker();
    const env = { grid: g, avatar: w.avatar, avoid: [] as { x: number; z: number }[], frontYaw: Math.PI / 4, center: { x: 16, z: 16 } };
    return { g, m, env };
  };

  it('reports nothing until a kind is set, then a placed visible marker', () => {
    const { m, env } = setup();
    expect(m.debugInfo()).toBeNull();
    m.setKind('map', env);
    const d = m.debugInfo()!;
    expect(d.kind).toBe('map');
    expect(d.visible).toBe(true);
    expect(typeof d.x).toBe('number');
    m.setKind(null, env);
    expect(m.debugInfo()).toBeNull();
    expect(m.visible()).toBe(false);
  });

  it('is hidden at night and comes back by day at the same cell', () => {
    const { m, env } = setup();
    m.setKind('trader', env);
    const before = m.debugInfo()!;
    m.setNight(true);
    expect(m.visible()).toBe(false);
    expect(m.debugInfo()!.visible).toBe(false);
    m.setNight(false);
    expect(m.visible()).toBe(true);
    expect(m.debugInfo()).toEqual(before);
  });

  it('keeps its cell while untouched, and moves when its cell or ground changes', () => {
    const { g, m, env } = setup();
    m.setKind('chest', env);
    const c = m.cell()!;
    m.blockChanged(c.x + 5, 3, c.z + 5, env);
    expect(m.cell()).toEqual(c);
    g.set(c.x, c.y, c.z, blockToByte('planks'));
    m.blockChanged(c.x, c.y, c.z, env);
    const c2 = m.cell()!;
    expect(c2).not.toEqual(c);
    expect(g.get(c2.x, c2.y, c2.z)).toBe(AIR);
    g.set(c2.x, c2.y - 1, c2.z, 0);
    m.blockChanged(c2.x, c2.y - 1, c2.z, env);
    const c3 = m.cell()!;
    expect(g.get(c3.x, c3.y - 1, c3.z)).not.toBe(AIR);
  });

  it('hit-tests a generous box around the chest only while visible', () => {
    const { m, env } = setup();
    m.setKind('map', env);
    const c = m.cell()!;
    // Ray straight down onto the chest centre.
    const t = m.hit(c.x + 0.5, c.y + 10, c.z + 0.5, 0, -1, 0);
    expect(t).not.toBeNull();
    expect(t!).toBeGreaterThan(8);
    expect(t!).toBeLessThan(10.5);
    expect(m.hit(c.x + 6, c.y + 10, c.z + 6, 0, -1, 0)).toBeNull();
    m.setNight(true);
    expect(m.hit(c.x + 0.5, c.y + 10, c.z + 0.5, 0, -1, 0)).toBeNull();
  });
});
