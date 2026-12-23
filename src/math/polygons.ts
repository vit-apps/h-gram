/**
 * The polygon template library and its exact geometry (math-phase2-pedagogy §3.2). math-expert (M-POLY).
 *
 * Every polygon is a list of integer grid vertices, in order (either orientation). No floats anywhere:
 * every test is a cross product or a comparison of integers. A template is
 *   - simple (no two sides meet except neighbours at their shared vertex),
 *   - free of three collinear vertices (anywhere, not only consecutive): so a segment between two vertices
 *     never runs through a third vertex or along a side, and every diagonal is cleanly inside or outside,
 *   - flagged convex or concave; the flag agrees with the signs of the cross products (tests/unit/math/polygons.test.ts).
 * A variant is the template rotated by k × 90°, optionally mirrored, the first vertex relabelled, and translated
 * so the smallest x and y are 0. Rotations and mirrors keep all of the above.
 */
import type { GridPoint, Rng } from '../core/types';

/** The polygon names the material uses (TB p36 "דיון"); 9 (מתושע) is not used. */
export type PolyName = 'triangle' | 'quadrilateral' | 'pentagon' | 'hexagon' | 'heptagon' | 'octagon' | 'decagon';
/** Special names: the poly.9 quadrilaterals and the poly.1 "look-alike" distractors. */
export type QuadName = 'square' | 'rectangle' | 'rhombus' | 'parallelogram' | 'kite';
export type LookAlike = 'triangle' | 'rectangle' | 'square' | 'trapezoid';

export const POLY_NAME_BY_N: Readonly<Record<number, PolyName>> = {
  3: 'triangle', 4: 'quadrilateral', 5: 'pentagon', 6: 'hexagon', 7: 'heptagon', 8: 'octagon', 10: 'decagon',
};

export interface PolyTemplate {
  id: string;
  vertices: readonly GridPoint[];
  convex: boolean;
  /** A thin or strange shape (the "no diagonal" traps of DS p1). */
  odd?: boolean;
  /** poly.1: the convex shape a concave polygon resembles (an L-shape looks like a מלבן): misconception named-by-look. */
  looksLike?: LookAlike;
}

const T = (id: string, convex: boolean, vertices: GridPoint[], extra: Partial<PolyTemplate> = {}): PolyTemplate =>
  ({ id, convex, vertices, ...extra });

/** The library. Ids are stable (tests and debugging name them). */
export const POLY_TEMPLATES: readonly PolyTemplate[] = [
  // convex triangles: right, isosceles, scalene, and the strange ones of DS p1 (thin, obtuse)
  T('tri-right', true, [[0, 0], [4, 0], [0, 3]]),
  T('tri-iso', true, [[0, 0], [4, 0], [2, 4]]),
  T('tri-scalene', true, [[0, 0], [5, 1], [2, 4]]),
  T('tri-thin', true, [[0, 0], [8, 1], [1, 2]], { odd: true }),
  T('tri-obtuse', true, [[0, 0], [6, 0], [1, 2]], { odd: true }),
  // convex quadrilaterals
  T('square', true, [[0, 0], [3, 0], [3, 3], [0, 3]]),
  T('square-tilted', true, [[2, 0], [4, 2], [2, 4], [0, 2]]),
  T('rectangle', true, [[0, 0], [5, 0], [5, 3], [0, 3]]),
  T('trapezoid', true, [[0, 0], [6, 0], [4, 3], [1, 3]]),
  T('parallelogram', true, [[0, 0], [4, 0], [6, 3], [2, 3]]),
  T('kite', true, [[2, 0], [4, 2], [2, 6], [0, 2]]),
  T('quad-irregular', true, [[0, 0], [5, 1], [4, 4], [1, 3]]),
  T('quad-thin', true, [[0, 0], [7, 0], [8, 1], [1, 1]], { odd: true }),
  // convex, regular-looking
  T('pentagon', true, [[2, 0], [4, 1], [3, 4], [1, 4], [0, 1]]),
  T('hexagon', true, [[1, 0], [3, 0], [4, 2], [3, 4], [1, 4], [0, 2]]),
  T('heptagon', true, [[2, 0], [5, 0], [7, 2], [6, 5], [3, 6], [0, 4], [0, 1]]),
  T('octagon', true, [[2, 0], [4, 0], [6, 2], [6, 4], [4, 6], [2, 6], [0, 4], [0, 2]]),
  T('decagon', true, [[20, 10], [18, 16], [13, 20], [7, 20], [2, 16], [0, 10], [2, 4], [7, 0], [13, 0], [18, 4]]),
  // concave
  T('dart', false, [[0, 0], [6, 2], [0, 4], [2, 2]], { odd: true, looksLike: 'triangle' }),
  T('arrowhead', false, [[0, 0], [5, 1], [2, 2], [1, 5]], { odd: true, looksLike: 'triangle' }),
  T('notched-pentagon', false, [[0, 0], [6, 0], [5, 4], [3, 2], [1, 4]], { looksLike: 'trapezoid' }),
  T('chevron', false, [[0, 0], [3, 0], [5, 2], [3, 4], [0, 4], [2, 2]]),
  T('l-shape', false, [[0, 0], [5, 0], [5, 2], [2, 2], [2, 4], [0, 4]], { looksLike: 'rectangle' }),
  T('house-notch', false, [[0, 0], [2, 1], [4, 0], [4, 3], [2, 5], [0, 3]]),
  T('crown', false, [[1, 0], [7, 0], [8, 4], [6, 3], [4, 5], [2, 3], [0, 4]]),
  T('crown-8', false, [[1, 0], [8, 0], [9, 5], [7, 3], [5, 6], [3, 4], [1, 6], [0, 3]]),
];

// ───────────────────────── exact geometry (integers only) ─────────────────────────

/** (a − o) × (b − o): > 0 a left turn, < 0 a right turn, 0 collinear. */
export function cross(o: GridPoint, a: GridPoint, b: GridPoint): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

const at = (vs: readonly GridPoint[], i: number): GridPoint => vs[((i % vs.length) + vs.length) % vs.length] as GridPoint;

/** Convex iff every turn has the same strict sign (no straight angles, no reflex angle). */
export function isConvex(vs: readonly GridPoint[]): boolean {
  let sign = 0;
  for (let i = 0; i < vs.length; i++) {
    const c = Math.sign(cross(at(vs, i - 1), at(vs, i), at(vs, i + 1)));
    if (c === 0) return false;
    if (sign === 0) sign = c;
    else if (c !== sign) return false;
  }
  return true;
}

/** Two vertex indices are neighbours (they share a side). */
export function adjacent(n: number, i: number, j: number): boolean {
  const d = (((i - j) % n) + n) % n;
  return d === 1 || d === n - 1;
}

/** Two side indices share a vertex (side i joins vertex i and i + 1). */
export const sidesAdjacent = adjacent;

/** Every diagonal (i < j, not neighbours): n(n − 3)/2 of them. */
export function diagonalPairs(n: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (!adjacent(n, i, j)) out.push([i, j]);
  return out;
}

/** The interior angle at i is reflex (turns against the polygon's orientation). */
export function reflexVertices(vs: readonly GridPoint[]): number[] {
  const orient = Math.sign(signedArea2(vs));
  const out: number[] = [];
  for (let i = 0; i < vs.length; i++) if (Math.sign(cross(at(vs, i - 1), at(vs, i), at(vs, i + 1))) === -orient) out.push(i);
  return out;
}

/** Twice the signed area (shoelace). */
export function signedArea2(vs: readonly GridPoint[]): number {
  let s = 0;
  for (let i = 0; i < vs.length; i++) {
    const a = at(vs, i), b = at(vs, i + 1);
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s;
}

/**
 * Crossing-number point-in-polygon for an integer point that is NOT on the boundary (callers guarantee it).
 */
function strictlyInside(vs: readonly GridPoint[], p: GridPoint): boolean {
  let inside = false;
  for (let i = 0; i < vs.length; i++) {
    const a = at(vs, i), b = at(vs, i + 1);
    if ((a[1] > p[1]) !== (b[1] > p[1])) {
      const t = (p[0] - a[0]) * (b[1] - a[1]) - (b[0] - a[0]) * (p[1] - a[1]);
      if (b[1] > a[1] ? t < 0 : t > 0) inside = !inside;
    }
  }
  return inside;
}

/** Where an open segment lies relative to a polygon. */
export type SegmentClass = 'in' | 'out' | 'touch';

/**
 * Classify the open segment PQ (P, Q on the polygon's boundary or anywhere):
 *   'touch' it meets the boundary at a vertex or runs along a side (other than at P and Q themselves),
 *   'out'   it properly crosses a side, or lies wholly outside,
 *   'in'    it lies wholly in the interior.
 * Exact: every contact parameter is compared as an integer fraction.
 */
export function classifySegment(vs: readonly GridPoint[], P: GridPoint, Q: GridPoint): SegmentClass {
  const r: GridPoint = [Q[0] - P[0], Q[1] - P[1]];
  let crossed = false;
  for (let k = 0; k < vs.length; k++) {
    const A = at(vs, k), B = at(vs, k + 1);
    const s: GridPoint = [B[0] - A[0], B[1] - A[1]];
    const ap: GridPoint = [A[0] - P[0], A[1] - P[1]];
    let den = r[0] * s[1] - r[1] * s[0];
    let tn = ap[0] * s[1] - ap[1] * s[0];       // t = tn / den on PQ
    let un = ap[0] * r[1] - ap[1] * r[0];       // u = un / den on AB
    if (den === 0) {
      if (tn !== 0) continue;                    // parallel, not collinear
      // collinear: project A and B on PQ (parameter × |r|²) and look for overlap with the open (0, 1)
      const rr = r[0] * r[0] + r[1] * r[1];
      const ta = ap[0] * r[0] + ap[1] * r[1];
      const tb = (B[0] - P[0]) * r[0] + (B[1] - P[1]) * r[1];
      const lo = Math.min(ta, tb), hi = Math.max(ta, tb);
      if (hi > 0 && lo < rr) return 'touch';
      continue;
    }
    if (den < 0) { den = -den; tn = -tn; un = -un; }
    if (tn <= 0 || tn >= den) continue;          // the contact is at P, at Q, or off the segment
    if (un < 0 || un > den) continue;            // off the side
    if (un === 0 || un === den) return 'touch';  // through a vertex
    crossed = true;
  }
  if (crossed) return 'out';
  // no contact: the open segment is wholly inside or wholly outside; test its midpoint (doubled coordinates)
  const doubled = vs.map((v): GridPoint => [2 * v[0], 2 * v[1]]);
  return strictlyInside(doubled, [P[0] + Q[0], P[1] + Q[1]]) ? 'in' : 'out';
}

/** The class of the diagonal (or side) between vertices i and j. */
export function classifyDiagonal(vs: readonly GridPoint[], i: number, j: number): SegmentClass {
  return classifySegment(vs, at(vs, i), at(vs, j));
}

/** Every diagonal with its class. */
export function diagonalsWithClass(vs: readonly GridPoint[]): { pair: [number, number]; cls: SegmentClass }[] {
  return diagonalPairs(vs.length).map((pair) => ({ pair, cls: classifyDiagonal(vs, pair[0], pair[1]) }));
}

/** The midpoint of side k, in coordinates already doubled by the caller (vs must have even coordinates). */
export function sideMidpoint(vs: readonly GridPoint[], k: number): GridPoint {
  const a = at(vs, k), b = at(vs, k + 1);
  if ((a[0] + b[0]) % 2 !== 0 || (a[1] + b[1]) % 2 !== 0) throw new Error('sideMidpoint: odd coordinates');
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

// ───────────────────────── variants ─────────────────────────

/** A variant: rotate k × 90°, mirror, relabel the first vertex, scale, translate to the origin. */
export function transform(vs: readonly GridPoint[], rot: number, mirror: boolean, start: number, scale = 1): GridPoint[] {
  let pts = vs.map((p): GridPoint => [p[0], p[1]]);
  for (let k = 0; k < ((rot % 4) + 4) % 4; k++) pts = pts.map(([x, y]): GridPoint => [-y, x]);
  if (mirror) pts = pts.map(([x, y]): GridPoint => [-x, y]);
  const n = pts.length;
  pts = pts.map((_, i) => pts[(((i + start) % n) + n) % n] as GridPoint);
  const minX = Math.min(...pts.map((p) => p[0]));
  const minY = Math.min(...pts.map((p) => p[1]));
  // `+ 0` turns a −0 (from negating a 0) into 0
  return pts.map(([x, y]): GridPoint => [(x - minX) * scale + 0, (y - minY) * scale + 0]);
}

/** A random variant of the template. */
export function variantOf(t: PolyTemplate, rng: Rng, scale = 1): GridPoint[] {
  return transform(t.vertices, rng.int(0, 3), rng.next() < 0.5, rng.int(0, t.vertices.length - 1), scale);
}

/** Templates with n vertices in [lo, hi] and the convexity asked (undefined = either). */
export function templatesWhere(lo: number, hi: number, convex?: boolean): PolyTemplate[] {
  return POLY_TEMPLATES.filter((t) => t.vertices.length >= lo && t.vertices.length <= hi && (convex === undefined || t.convex === convex));
}
