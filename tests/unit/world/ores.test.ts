import { describe, expect, it } from 'vitest';
import { oreCandidateCells } from '../../../src/world/ores';
import { placeCellFor } from '../../../src/world/reach';
import { VoxelGrid } from '../../../src/world/grid';
import { blockToByte } from '../../../src/world/blocks-index';
import { generateIsland } from '../../../src/world/gen';

const B = blockToByte;

describe('oreCandidateCells', () => {
  it('returns the air cell on top of exposed natural surface blocks only', () => {
    const g = new VoxelGrid(6, 6, 1);
    g.set(0, 0, 0, B('grass'));
    g.set(1, 0, 0, B('planks'));            // player-ish block: not natural
    g.set(2, 0, 0, B('stone'));
    g.set(2, 1, 0, B('leaves'));            // covered: not exposed
    g.set(3, 0, 0, B('sand'));
    g.set(4, 0, 0, B('snow'));
    g.set(5, 0, 0, B('lava-rock'));
    const c = oreCandidateCells(g, []);
    expect(c).toEqual([
      { x: 0, y: 1, z: 0 }, { x: 3, y: 1, z: 0 }, { x: 4, y: 1, z: 0 }, { x: 5, y: 1, z: 0 },
    ]);
  });

  it('skips excluded columns (avatar, actors) and the top layer', () => {
    const g = new VoxelGrid(3, 2, 1);
    g.set(0, 0, 0, B('dirt'));
    g.set(1, 0, 0, B('dirt'));
    g.set(2, 1, 0, B('dirt')); // y+1 is out of bounds: no room
    expect(oreCandidateCells(g, [{ x: 1, z: 0 }])).toEqual([{ x: 0, y: 1, z: 0 }]);
  });

  it('with a reach filter, drops spots the figure can never reach (a dirt pillar)', () => {
    const g = new VoxelGrid(8, 10, 3);
    for (let x = 0; x < 8; x++) for (let z = 0; z < 3; z++) g.set(x, 0, z, B('grass'));
    // A 3-block dirt pillar at (5, 1..3, 1): its top cell (5, 4, 1) is 3 above the feet (1).
    for (let y = 1; y <= 3; y++) g.set(5, y, 1, B('dirt'));
    // A 1-block dirt step at (2, 1, 1): its top cell (2, 2, 1) is in reach.
    g.set(2, 1, 1, B('dirt'));
    const solid = (x: number, y: number, z: number) => g.inBounds(x, y, z) && g.get(x, y, z) !== 0;
    const pg = { sx: g.sx, sy: g.sy, sz: g.sz, solid };
    const reach = { radius: 2.25, up: 2, down: 2 };
    const all = oreCandidateCells(g, []);
    expect(all).toContainEqual({ x: 5, y: 4, z: 1 });
    const ok = oreCandidateCells(g, [], { grid: pg, from: { x: 0, y: 1, z: 1 }, reach });
    expect(ok).not.toContainEqual({ x: 5, y: 4, z: 1 });
    expect(ok).toContainEqual({ x: 2, y: 2, z: 1 });
    expect(ok).toContainEqual({ x: 7, y: 1, z: 2 });
  });

  it('with a reach filter, drops spots on a part of the island the figure cannot walk to', () => {
    const g = new VoxelGrid(9, 6, 1);
    for (let x = 0; x < 9; x++) g.set(x, 0, 0, B('grass'));
    // A 3-high wall at x=4 cuts the strip; x >= 7 is more than radius 2.25 from any reachable cell.
    for (let y = 1; y <= 3; y++) g.set(4, y, 0, B('planks'));
    const solid = (x: number, y: number, z: number) => g.inBounds(x, y, z) && g.get(x, y, z) !== 0;
    const ok = oreCandidateCells(g, [], { grid: { sx: g.sx, sy: g.sy, sz: g.sz, solid }, from: { x: 0, y: 1, z: 0 }, reach: { radius: 2.25, up: 2, down: 2 } });
    const xs = ok.map((c) => c.x);
    expect(xs).toEqual([0, 1, 2, 3, 5]);
  });

  it('finds plenty of spots on a generated island', () => {
    const g = VoxelGrid.fromSave(generateIsland(7));
    expect(oreCandidateCells(g, []).length).toBeGreaterThan(40);
  });
});

describe('placeCellFor', () => {
  const g = new VoxelGrid(6, 6, 6);
  for (let x = 0; x < 6; x++) for (let z = 0; z < 6; z++) g.set(x, 0, z, B('grass'));
  const feet = { x: 1, y: 1, z: 1 };

  it('is the empty cell next to the tapped face', () => {
    expect(placeCellFor(g, { x: 3, y: 0, z: 3, nx: 0, ny: 1, nz: 0 }, feet)).toEqual({ x: 3, y: 1, z: 3 });
  });

  it('is null out of bounds, occupied, inside, or on the avatar feet / head cell', () => {
    expect(placeCellFor(g, { x: 3, y: 0, z: 5, nx: 0, ny: 0, nz: 1 }, feet)).toBeNull();
    expect(placeCellFor(g, { x: 3, y: 0, z: 3, nx: 1, ny: 0, nz: 0 }, feet)).toBeNull(); // (4,0,3) is grass
    expect(placeCellFor(g, { x: 3, y: 0, z: 3, nx: 0, ny: 0, nz: 0 }, feet)).toBeNull();
    expect(placeCellFor(g, { x: 1, y: 0, z: 1, nx: 0, ny: 1, nz: 0 }, feet)).toBeNull(); // feet cell
    const g2 = g.clone();
    g2.set(2, 2, 1, B('stone'));
    expect(placeCellFor(g2, { x: 2, y: 2, z: 1, nx: -1, ny: 0, nz: 0 }, feet)).toBeNull(); // head cell
  });
});
