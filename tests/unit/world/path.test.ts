import { describe, expect, it } from 'vitest';
import { findPath, MIN_PATH_NODES, pathNodeCap, reachableFeet, standFeet, type PathGrid } from '../../../src/world/path';

/** A tiny solid-cell grid for path tests. */
function makeGrid(sx: number, sy: number, sz: number): PathGrid & { fill(x: number, y: number, z: number): void; floor(y: number): void; clear(x: number, y: number, z: number): void } {
  const cells = new Uint8Array(sx * sy * sz);
  const idx = (x: number, y: number, z: number) => x + z * sx + y * sx * sz;
  const inb = (x: number, y: number, z: number) => x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz;
  return {
    sx, sy, sz,
    solid: (x, y, z) => inb(x, y, z) && cells[idx(x, y, z)] === 1,
    fill(x, y, z) { cells[idx(x, y, z)] = 1; },
    clear(x, y, z) { cells[idx(x, y, z)] = 0; },
    floor(y) { for (let x = 0; x < sx; x++) for (let z = 0; z < sz; z++) cells[idx(x, y, z)] = 1; },
  };
}

describe('findPath', () => {
  it('walks a flat floor to the target cell', () => {
    const g = makeGrid(10, 6, 10);
    g.floor(0);
    const r = findPath(g, { x: 1, y: 1, z: 1 }, { x: 6, z: 4 });
    expect(r.status).toBe('arrived');
    const last = r.path[r.path.length - 1]!;
    expect(last).toEqual({ x: 6, y: 1, z: 4 });
    // 8-neighbour BFS: Chebyshev distance steps.
    expect(r.path.length).toBe(5);
    for (const c of r.path) expect(c.y).toBe(1);
  });

  it('an already-reached target gives an empty path and arrives', () => {
    const g = makeGrid(5, 4, 5);
    g.floor(0);
    const r = findPath(g, { x: 2, y: 1, z: 2 }, { x: 2, z: 2 });
    expect(r.status).toBe('arrived');
    expect(r.path).toEqual([]);
  });

  it('steps up one block but refuses a two-block step', () => {
    const g = makeGrid(8, 6, 3);
    g.floor(0);
    // A one-high step at x=3.., then a wall two higher at x=5.
    for (let x = 3; x < 8; x++) for (let z = 0; z < 3; z++) g.fill(x, 1, z);
    for (let x = 5; x < 8; x++) for (let z = 0; z < 3; z++) { g.fill(x, 2, z); g.fill(x, 3, z); }
    const up = findPath(g, { x: 0, y: 1, z: 1 }, { x: 4, z: 1 });
    expect(up.status).toBe('arrived');
    expect(up.path[up.path.length - 1]).toEqual({ x: 4, y: 2, z: 1 });
    const tooHigh = findPath(g, { x: 0, y: 1, z: 1 }, { x: 6, z: 1 });
    expect(tooHigh.status).toBe('nearest');
    const end = tooHigh.path[tooHigh.path.length - 1]!;
    expect(end.x).toBe(4); // closest reachable cell to x=6
  });

  it('steps down one block but not two', () => {
    const g = makeGrid(6, 6, 1);
    g.floor(0);
    for (let x = 0; x < 2; x++) { g.fill(x, 1, 0); g.fill(x, 2, 0); }
    // From the top of a two-high ledge (feet 3) down to the floor (feet 1): refused.
    const r = findPath(g, { x: 0, y: 3, z: 0 }, { x: 4, z: 0 });
    expect(r.status).toBe('nearest');
    g.clear(1, 2, 0); // now a one-high step at x=1
    const r2 = findPath(g, { x: 0, y: 3, z: 0 }, { x: 4, z: 0 });
    expect(r2.status).toBe('arrived');
    expect(r2.path.map((c) => c.y)).toEqual([2, 1, 1, 1]);
  });

  it('needs 2-high headroom', () => {
    const g = makeGrid(5, 6, 1);
    g.floor(0);
    g.fill(2, 2, 0); // a low ceiling at x=2: feet 1, head 2 blocked
    const r = findPath(g, { x: 0, y: 1, z: 0 }, { x: 4, z: 0 });
    expect(r.status).toBe('nearest');
    expect(r.path[r.path.length - 1]).toEqual({ x: 1, y: 1, z: 0 });
  });

  it('falls back to the nearest reachable cell for an unreachable target (gap)', () => {
    const g = makeGrid(12, 4, 3);
    for (let x = 0; x < 5; x++) for (let z = 0; z < 3; z++) g.fill(x, 0, z);
    for (let x = 8; x < 12; x++) for (let z = 0; z < 3; z++) g.fill(x, 0, z);
    const r = findPath(g, { x: 0, y: 1, z: 1 }, { x: 10, z: 1 });
    expect(r.status).toBe('nearest');
    expect(r.path[r.path.length - 1]).toEqual({ x: 4, y: 1, z: 1 });
  });

  it('stopWithin ends the walk once close enough', () => {
    const g = makeGrid(10, 4, 3);
    g.floor(0);
    const r = findPath(g, { x: 0, y: 1, z: 1 }, { x: 8.5, z: 1.5, point: true }, 1.3);
    expect(r.status).toBe('arrived');
    const last = r.path[r.path.length - 1]!;
    expect(Math.hypot(last.x + 0.5 - 8.5, last.z + 0.5 - 1.5)).toBeLessThanOrEqual(1.3);
    expect(last.x).toBe(7);
  });

  it('never cuts a corner diagonally past a wall', () => {
    const g = makeGrid(3, 4, 3);
    g.floor(0);
    g.fill(1, 1, 0); g.fill(1, 2, 0); // wall at (1,0)
    const r = findPath(g, { x: 0, y: 1, z: 0 }, { x: 2, z: 0 });
    expect(r.status).toBe('arrived');
    for (const c of r.path) expect(c.x === 1 && c.z === 0).toBe(false);
    // Diagonal (0,0)->(1,1) would cut past the wall at (1,0): must go via (0,1).
    expect(r.path[0]).toEqual({ x: 0, y: 1, z: 1 });
  });

  it('crosses a whole flat 32x32 island (no stop halfway)', () => {
    const g = makeGrid(32, 4, 32);
    g.floor(0);
    for (const [from, to] of [[[2, 16], [29, 16]], [[16, 16], [1, 1]], [[2, 2], [29, 29]], [[0, 0], [31, 31]]] as const) {
      const r = findPath(g, { x: from[0], y: 1, z: from[1] }, { x: to[0], z: to[1] });
      expect(r.status).toBe('arrived');
      expect(r.path[r.path.length - 1]).toEqual({ x: to[0], y: 1, z: to[1] });
    }
  });

  it('caps the search at pathNodeCap (scales with the grid, never below the minimum)', () => {
    expect(pathNodeCap({ sx: 32, sz: 32 })).toBeGreaterThanOrEqual(32 * 32 * 2);
    expect(pathNodeCap({ sx: 4, sz: 4 })).toBe(MIN_PATH_NODES);
    const g = makeGrid(64, 3, 64);
    g.floor(0);
    // An unreachable target (a hole column): the search visits everything, within the cap.
    g.clear(63, 0, 63);
    const r = findPath(g, { x: 0, y: 1, z: 0 }, { x: 63, z: 63 });
    expect(r.visited).toBeLessThanOrEqual(pathNodeCap(g));
    expect(r.status).toBe('nearest');
    expect(r.path.length).toBeGreaterThan(0);
  });

  it('reachableFeet floods every standable cell the figure can walk to', () => {
    const g = makeGrid(8, 6, 1);
    g.floor(0);
    g.fill(6, 1, 0); g.fill(6, 2, 0); // a 2-high wall at x=6: x=7 is cut off
    const cells = reachableFeet(g, { x: 0, y: 1, z: 0 });
    const xs = cells.map((c) => c.x).sort((a, b) => a - b);
    expect(xs).toEqual([0, 1, 2, 3, 4, 5]);
    expect(cells.every((c) => c.y === 1)).toBe(true);
  });

  it('standFeet finds the feet height in a column near a y', () => {
    const g = makeGrid(3, 8, 3);
    g.fill(1, 0, 1); g.fill(1, 4, 1);
    expect(standFeet(g, 1, 1, 1)).toBe(1);
    expect(standFeet(g, 1, 1, 6)).toBe(5);
    expect(standFeet(g, 0, 0, 3)).toBe(-1);
  });
});
