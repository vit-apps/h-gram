import { describe, expect, it } from 'vitest';
import { raycastVoxels } from '../../../src/world/dda';

const solidSet = (cells: [number, number, number][]) => {
  const s = new Set(cells.map((c) => c.join(',')));
  return (x: number, y: number, z: number) => s.has(`${x},${y},${z}`);
};
const bounds: [number, number, number] = [8, 8, 8];

describe('raycastVoxels (DDA)', () => {
  it('hits a block straight down and reports the top face normal', () => {
    const hit = raycastVoxels(solidSet([[2, 1, 3]]), bounds, 2.5, 7.5, 3.5, 0, -1, 0, 50);
    expect(hit).not.toBeNull();
    expect([hit!.x, hit!.y, hit!.z]).toEqual([2, 1, 3]);
    expect([hit!.nx, hit!.ny, hit!.nz]).toEqual([0, 1, 0]);
    expect(hit!.t).toBeCloseTo(5.5);
  });

  it('hits along +x and reports the -x face', () => {
    const hit = raycastVoxels(solidSet([[5, 2, 2]]), bounds, 0.5, 2.5, 2.5, 1, 0, 0, 50);
    expect([hit!.x, hit!.y, hit!.z]).toEqual([5, 2, 2]);
    expect([hit!.nx, hit!.ny, hit!.nz]).toEqual([-1, 0, 0]);
    expect(hit!.t).toBeCloseTo(4.5);
  });

  it('starts outside the grid and enters it (camera rays)', () => {
    const hit = raycastVoxels(solidSet([[0, 0, 0]]), bounds, -10.5, 0.5, 0.5, 1, 0, 0, 100);
    expect([hit!.x, hit!.y, hit!.z]).toEqual([0, 0, 0]);
    expect([hit!.nx, hit!.ny, hit!.nz]).toEqual([-1, 0, 0]);
    expect(hit!.t).toBeCloseTo(10.5);
  });

  it('enters through the top of the grid on a diagonal ray', () => {
    const hit = raycastVoxels(solidSet([[4, 0, 4]]), bounds, 4.5 - 20, 0.99 + 20, 4.5, 1, -1, 0, 100);
    expect([hit!.x, hit!.y, hit!.z]).toEqual([4, 0, 4]);
    expect(hit!.ny).toBe(1);
  });

  it('returns the first block hit, not a later one', () => {
    const hit = raycastVoxels(solidSet([[3, 1, 1], [6, 1, 1]]), bounds, 0.5, 1.5, 1.5, 1, 0, 0, 50);
    expect(hit!.x).toBe(3);
  });

  it('returns null when it misses or exceeds max distance', () => {
    expect(raycastVoxels(solidSet([[3, 3, 3]]), bounds, 0.5, 0.5, 0.5, 0, 1, 0, 50)).toBeNull();
    expect(raycastVoxels(solidSet([[6, 0, 0]]), bounds, 0.5, 0.5, 0.5, 1, 0, 0, 3)).toBeNull();
    expect(raycastVoxels(solidSet([[0, 0, 0]]), bounds, -5, 20, -5, -1, 0, 0, 100)).toBeNull();
  });

  it('works with a non-normalized direction (t in units of the direction length)', () => {
    const hit = raycastVoxels(solidSet([[2, 0, 0]]), bounds, 0.5, 0.5, 0.5, 2, 0, 0, 50);
    expect(hit!.x).toBe(2);
    expect(hit!.t).toBeCloseTo(0.75);
  });
});
