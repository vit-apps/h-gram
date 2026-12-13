/**
 * Walking paths (ADR-0043). Pure, DOM-free BFS over standable surface cells.
 *
 * A feet cell (x, y, z) is walkable when the block under it collides and the two
 * cells it occupies (feet and head) are free. Moves go to the 8 neighbours,
 * stepping up or down at most 1 block. Diagonals are only allowed on level ground
 * when both orthogonal cells are walkable too (no corner cutting).
 * The search is capped at pathNodeCap(grid) (scales with the island, so any reachable
 * cell is found); when the target is unreachable the path leads to the visited cell
 * nearest (straight-line) to the target.
 */

export interface PathGrid {
  sx: number; sy: number; sz: number;
  /** Collides / can be stood on (not plants, torches). Out of bounds = false. */
  solid(x: number, y: number, z: number): boolean;
}

export interface PathCell { x: number; y: number; z: number }

/** A target column ({x, z} cell), or a world-space point when `point` is true. */
export interface PathTarget { x: number; z: number; point?: boolean }

export interface PathResult {
  /** Cells to walk through, excluding the start cell. */
  path: PathCell[];
  status: 'arrived' | 'nearest';
  /** Nodes marked during the search (≤ pathNodeCap(grid)). */
  visited: number;
}

/** Floor of the search cap (tiny grids). */
export const MIN_PATH_NODES = 600;

/**
 * Search cap: three standable heights per column covers terraces, caves and builds,
 * so a reachable target is never given up on halfway (32x32 island: 3072 nodes).
 */
export function pathNodeCap(g: { sx: number; sz: number }): number {
  return Math.max(MIN_PATH_NODES, g.sx * g.sz * 3);
}

export function walkable(g: PathGrid, x: number, y: number, z: number): boolean {
  if (y < 1 || y >= g.sy || x < 0 || z < 0 || x >= g.sx || z >= g.sz) return false;
  return g.solid(x, y - 1, z) && !g.solid(x, y, z) && !g.solid(x, y + 1, z);
}

/** Feet height in a column closest to nearY, or -1 when nothing is standable. */
export function standFeet(g: PathGrid, x: number, z: number, nearY: number): number {
  let best = -1, bestD = Infinity;
  for (let y = 1; y < g.sy; y++) {
    if (!walkable(g, x, y, z)) continue;
    const d = Math.abs(y - nearY);
    if (d < bestD) { bestD = d; best = y; }
  }
  return best;
}

/** The walkable feet y in column (x, z) reachable from feet y0 (step ±1), or -1. */
function stepFeet(g: PathGrid, x0: number, y0: number, z0: number, x: number, z: number): number {
  if (walkable(g, x, y0, z)) return y0;
  // Step up: the head must clear the block above the current head.
  if (walkable(g, x, y0 + 1, z) && !g.solid(x0, y0 + 2, z0)) return y0 + 1;
  // Step down: the figure moves across at its current height first.
  if (walkable(g, x, y0 - 1, z) && !g.solid(x, y0 + 1, z)) return y0 - 1;
  return -1;
}

const DIRS: readonly (readonly [number, number])[] = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
];

/** Feet y after one move (dx, dz) from feet (x, y, z), or -1. Diagonals: level ground, no corner cutting. */
function neighbourFeet(g: PathGrid, x: number, y: number, z: number, dx: number, dz: number): number {
  const nx = x + dx, nz = z + dz;
  if (dx !== 0 && dz !== 0) {
    return walkable(g, nx, y, nz) && walkable(g, x + dx, y, z) && walkable(g, x, y, z + dz) ? y : -1;
  }
  return stepFeet(g, x, y, z, nx, nz);
}

/**
 * Every feet cell the figure can walk to from `start` (start included), same move
 * rules as findPath, capped at pathNodeCap. Empty when the start is not standable.
 */
export function reachableFeet(g: PathGrid, start: PathCell): PathCell[] {
  let sy = start.y;
  if (!walkable(g, start.x, sy, start.z)) sy = standFeet(g, start.x, start.z, start.y);
  if (sy < 0) return [];
  const key = (x: number, y: number, z: number) => x + z * g.sx + y * g.sx * g.sz;
  const seen = new Set<number>([key(start.x, sy, start.z)]);
  const out: PathCell[] = [{ x: start.x, y: sy, z: start.z }];
  const cap = pathNodeCap(g);
  for (let head = 0; head < out.length && out.length < cap; head++) {
    const c = out[head]!;
    for (const [dx, dz] of DIRS) {
      const ny = neighbourFeet(g, c.x, c.y, c.z, dx, dz);
      if (ny < 0) continue;
      const nk = key(c.x + dx, ny, c.z + dz);
      if (seen.has(nk)) continue;
      seen.add(nk);
      out.push({ x: c.x + dx, y: ny, z: c.z + dz });
      if (out.length >= cap) break;
    }
  }
  return out;
}

/**
 * @param start      the avatar's feet cell
 * @param target     where to go
 * @param stopWithin arrive once the cell centre is within this horizontal distance
 *                   of the target (0 = the target cell itself)
 */
export function findPath(g: PathGrid, start: PathCell, target: PathTarget, stopWithin = 0): PathResult {
  const px = target.point ? target.x : Math.floor(target.x) + 0.5;
  const pz = target.point ? target.z : Math.floor(target.z) + 0.5;
  const tx = Math.floor(px), tz = Math.floor(pz);
  const goal = (x: number, z: number): boolean =>
    stopWithin > 0 ? Math.hypot(x + 0.5 - px, z + 0.5 - pz) <= stopWithin + 1e-9 : x === tx && z === tz;

  let sy = start.y;
  if (!walkable(g, start.x, sy, start.z)) sy = standFeet(g, start.x, start.z, start.y);
  if (sy < 0) return { path: [], status: 'nearest', visited: 0 };

  const key = (x: number, y: number, z: number) => x + z * g.sx + y * g.sx * g.sz;
  const parent = new Map<number, number>();
  const qx: number[] = [start.x], qy: number[] = [sy], qz: number[] = [start.z];
  const startKey = key(start.x, sy, start.z);
  parent.set(startKey, -1);
  let found = -1;
  let bestKey = startKey, bestD = Math.hypot(start.x + 0.5 - px, start.z + 0.5 - pz);
  if (goal(start.x, start.z)) found = startKey;

  const cap = pathNodeCap(g);
  for (let head = 0; found < 0 && head < qx.length && parent.size < cap; head++) {
    const x = qx[head]!, y = qy[head]!, z = qz[head]!;
    const k = key(x, y, z);
    for (const [dx, dz] of DIRS) {
      const nx = x + dx, nz = z + dz;
      const ny = neighbourFeet(g, x, y, z, dx, dz);
      if (ny < 0) continue;
      const nk = key(nx, ny, nz);
      if (parent.has(nk)) continue;
      if (parent.size >= cap) break;
      parent.set(nk, k);
      qx.push(nx); qy.push(ny); qz.push(nz);
      const d = Math.hypot(nx + 0.5 - px, nz + 0.5 - pz);
      if (d < bestD - 1e-9) { bestD = d; bestKey = nk; }
      if (goal(nx, nz)) { found = nk; break; }
    }
  }

  const end = found >= 0 ? found : bestKey;
  const path: PathCell[] = [];
  const layer = g.sx * g.sz;
  for (let k = end; k !== startKey && k >= 0; k = parent.get(k) ?? -1) {
    const y = Math.floor(k / layer), r = k - y * layer;
    path.push({ x: r % g.sx, y, z: Math.floor(r / g.sx) });
  }
  path.reverse();
  return { path, status: found >= 0 ? 'arrived' : 'nearest', visited: parent.size };
}
