/**
 * Voxel ray traversal (Amanatides & Woo). Pure. Used for taps instead of
 * mesh raycasting: exact, allocation-light and independent of the meshes.
 */
export interface RayHit {
  x: number; y: number; z: number;
  /** Outward normal of the face the ray entered through. 0,0,0 if the origin is inside the block. */
  nx: number; ny: number; nz: number;
  /** Ray parameter of the hit (origin + t·dir). */
  t: number;
}

/**
 * @param solid   true if the cell blocks the ray
 * @param bounds  grid size; cells outside are empty
 * @param maxT    max ray parameter
 */
export function raycastVoxels(
  solid: (x: number, y: number, z: number) => boolean,
  bounds: readonly [number, number, number],
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  maxT: number,
): RayHit | null {
  // Clip the ray to the grid box (slab method) so camera rays start at the grid.
  let tEnter = 0, tExit = maxT;
  let enterAxis = -1;
  const o = [ox, oy, oz], d = [dx, dy, dz];
  for (let a = 0; a < 3; a++) {
    const oa = o[a]!, da = d[a]!, size = bounds[a]!;
    if (Math.abs(da) < 1e-12) {
      if (oa < 0 || oa >= size) return null;
      continue;
    }
    let t0 = (0 - oa) / da, t1 = (size - oa) / da;
    if (t0 > t1) { const tmp = t0; t0 = t1; t1 = tmp; }
    if (t0 > tEnter) { tEnter = t0; enterAxis = a; }
    if (t1 < tExit) tExit = t1;
    if (tEnter > tExit) return null;
  }

  const eps = 1e-9;
  const px = ox + dx * (tEnter + eps), py = oy + dy * (tEnter + eps), pz = oz + dz * (tEnter + eps);
  let x = clampCell(Math.floor(px), bounds[0]);
  let y = clampCell(Math.floor(py), bounds[1]);
  let z = clampCell(Math.floor(pz), bounds[2]);

  const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
  let tMaxX = dx !== 0 ? ((dx > 0 ? x + 1 : x) - ox) / dx : Infinity;
  let tMaxY = dy !== 0 ? ((dy > 0 ? y + 1 : y) - oy) / dy : Infinity;
  let tMaxZ = dz !== 0 ? ((dz > 0 ? z + 1 : z) - oz) / dz : Infinity;

  let nx = 0, ny = 0, nz = 0;
  if (enterAxis === 0) nx = -stepX;
  else if (enterAxis === 1) ny = -stepY;
  else if (enterAxis === 2) nz = -stepZ;
  let t = tEnter;

  for (;;) {
    if (t > maxT) return null;
    if (x < 0 || y < 0 || z < 0 || x >= bounds[0] || y >= bounds[1] || z >= bounds[2]) return null;
    if (solid(x, y, z)) return { x, y, z, nx, ny, nz, t };
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX; t = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0;
    } else if (tMaxY < tMaxZ) {
      y += stepY; t = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0;
    } else {
      z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ;
    }
    if (t > tExit + eps) return null;
  }
}

function clampCell(v: number, size: number): number {
  return v < 0 ? 0 : v >= size ? size - 1 : v;
}
