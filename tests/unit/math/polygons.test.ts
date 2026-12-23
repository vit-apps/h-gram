/**
 * The polygon template library (M-POLY): template validity and the exact segment classifier,
 * checked against an independent oracle written here (BigInt rationals, winding number, sampling).
 *   - simple: no two non-neighbouring sides meet; neighbours meet only at their shared vertex
 *   - no three collinear vertices (anywhere)
 *   - convex flag == the signs of the cross products
 *   - classifySegment == sampling the open segment at 64 rational points plus between every boundary contact
 */
import { describe, expect, it } from 'vitest';
import type { GridPoint } from '../../../src/core/types';
import {
  POLY_TEMPLATES, POLY_NAME_BY_N, adjacent, classifyDiagonal, classifySegment, diagonalPairs, isConvex,
  reflexVertices, sideMidpoint, signedArea2, templatesWhere, transform,
} from '../../../src/math/polygons';

// ───────────── independent oracle (BigInt) ─────────────
type B = bigint;
const big = (p: GridPoint): [B, B] => [BigInt(p[0]), BigInt(p[1])];
const orient = (a: [B, B], b: [B, B], c: [B, B]): B => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const sgn = (x: B): number => (x > 0n ? 1 : x < 0n ? -1 : 0);

/** 'in' | 'out' | 'on' for the rational point (X/S, Y/S), by the winding number (Sunday), exact. */
function pointClass(poly: readonly GridPoint[], X: B, Y: B, S: B): 'in' | 'out' | 'on' {
  const p: [B, B] = [X, Y];
  const vs = poly.map((v): [B, B] => [BigInt(v[0]) * S, BigInt(v[1]) * S]);
  let wn = 0;
  for (let i = 0; i < vs.length; i++) {
    const a = vs[i]!, b = vs[(i + 1) % vs.length]!;
    const o = orient(a, b, p);
    const minX = a[0] < b[0] ? a[0] : b[0], maxX = a[0] < b[0] ? b[0] : a[0];
    const minY = a[1] < b[1] ? a[1] : b[1], maxY = a[1] < b[1] ? b[1] : a[1];
    if (o === 0n && p[0] >= minX && p[0] <= maxX && p[1] >= minY && p[1] <= maxY) return 'on';
    if (a[1] <= p[1]) { if (b[1] > p[1] && o > 0n) wn++; } else if (b[1] <= p[1] && o < 0n) wn--;
  }
  return wn !== 0 ? 'in' : 'out';
}

interface Rat { n: B; d: B }
const ratLess = (a: Rat, b: Rat): boolean => a.n * b.d < b.n * a.d;

/** Oracle class of the open segment PQ: sample points strictly between contacts + 64 uniform points. */
function oracleSegment(poly: readonly GridPoint[], P: GridPoint, Q: GridPoint): 'in' | 'out' | 'touch' {
  const p = big(P), q = big(Q), r: [B, B] = [q[0] - p[0], q[1] - p[1]];
  const contacts: Rat[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = big(poly[i]!), b = big(poly[(i + 1) % poly.length]!);
    const s: [B, B] = [b[0] - a[0], b[1] - a[1]];
    const den = r[0] * s[1] - r[1] * s[0];
    const ap: [B, B] = [a[0] - p[0], a[1] - p[1]];
    if (den === 0n) {
      if (ap[0] * r[1] - ap[1] * r[0] !== 0n) continue;
      const rr = r[0] * r[0] + r[1] * r[1];
      for (const e of [a, b]) {
        const t = (e[0] - p[0]) * r[0] + (e[1] - p[1]) * r[1];
        if (t > 0n && t < rr) contacts.push({ n: t, d: rr });
      }
      continue;
    }
    let tn = ap[0] * s[1] - ap[1] * s[0], un = ap[0] * r[1] - ap[1] * r[0], d = den;
    if (d < 0n) { d = -d; tn = -tn; un = -un; }
    if (tn > 0n && tn < d && un >= 0n && un <= d) contacts.push({ n: tn, d });
  }
  const ts: Rat[] = [];
  for (let k = 1n; k <= 64n; k++) ts.push({ n: k, d: 65n });
  const cuts = [{ n: 0n, d: 1n }, ...contacts.sort((x, y) => (ratLess(x, y) ? -1 : ratLess(y, x) ? 1 : 0)), { n: 1n, d: 1n }];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const x = cuts[i]!, y = cuts[i + 1]!;
    ts.push({ n: x.n * y.d + y.n * x.d, d: 2n * x.d * y.d });
  }
  let on = contacts.length > 0;
  for (const t of ts) {
    const c = pointClass(poly, p[0] * t.d + r[0] * t.n, p[1] * t.d + r[1] * t.n, t.d);
    if (c === 'out') return 'out';
    if (c === 'on') on = true;
  }
  return on ? 'touch' : 'in';
}

/** Two closed segments share a point (exact). */
function segmentsMeet(a: GridPoint, b: GridPoint, c: GridPoint, d: GridPoint): boolean {
  const A = big(a), Bp = big(b), C = big(c), D = big(d);
  const o1 = sgn(orient(A, Bp, C)), o2 = sgn(orient(A, Bp, D)), o3 = sgn(orient(C, D, A)), o4 = sgn(orient(C, D, Bp));
  const onSeg = (p: [B, B], q: [B, B], x: [B, B]): boolean =>
    (x[0] >= (p[0] < q[0] ? p[0] : q[0])) && (x[0] <= (p[0] < q[0] ? q[0] : p[0]))
    && (x[1] >= (p[1] < q[1] ? p[1] : q[1])) && (x[1] <= (p[1] < q[1] ? q[1] : p[1]));
  if (o1 * o2 < 0 && o3 * o4 < 0) return true;
  return (o1 === 0 && onSeg(A, Bp, C)) || (o2 === 0 && onSeg(A, Bp, D)) || (o3 === 0 && onSeg(C, D, A)) || (o4 === 0 && onSeg(C, D, Bp));
}

function oracleSimple(vs: readonly GridPoint[]): boolean {
  const n = vs.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = vs[i]!, b = vs[(i + 1) % n]!, c = vs[j]!, d = vs[(j + 1) % n]!;
      const neighbours = j === i + 1 || (i === 0 && j === n - 1);
      if (!neighbours) { if (segmentsMeet(a, b, c, d)) return false; continue; }
      // neighbours: the far endpoint of one must not lie on the other (no overlap)
      const shared = j === i + 1 ? b : a;
      const far1 = j === i + 1 ? a : b, far2 = j === i + 1 ? d : c;
      if (sgn(orient(big(shared), big(far1), big(far2))) === 0) return false;
    }
  }
  return true;
}

function oracleThreeCollinear(vs: readonly GridPoint[]): boolean {
  for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) for (let k = j + 1; k < vs.length; k++) {
    if (orient(big(vs[i]!), big(vs[j]!), big(vs[k]!)) === 0n) return true;
  }
  return false;
}

/** Convex by cross products: every consecutive turn has the same strict sign. */
function oracleConvex(vs: readonly GridPoint[]): boolean {
  const n = vs.length;
  const signs = vs.map((_, i) => sgn(orient(big(vs[(i + n - 1) % n]!), big(vs[i]!), big(vs[(i + 1) % n]!))));
  return signs.every((s) => s === signs[0] && s !== 0);
}

const ALL_TRANSFORMS: [number, boolean][] = [0, 1, 2, 3].flatMap((r) => [[r, false], [r, true]] as [number, boolean][]);

describe('the polygon template library', () => {
  it('has unique ids and integer coordinates, n in 3…10, never 9', () => {
    expect(new Set(POLY_TEMPLATES.map((t) => t.id)).size).toBe(POLY_TEMPLATES.length);
    for (const t of POLY_TEMPLATES) {
      expect(t.vertices.length, t.id).toBeGreaterThanOrEqual(3);
      expect(t.vertices.length, t.id).toBeLessThanOrEqual(10);
      expect(t.vertices.length, t.id).not.toBe(9);
      for (const p of t.vertices) { expect(Number.isInteger(p[0])).toBe(true); expect(Number.isInteger(p[1])).toBe(true); }
    }
  });

  for (const t of POLY_TEMPLATES) {
    it(`${t.id}: simple, no three collinear vertices, convex flag == cross products`, () => {
      expect(oracleSimple(t.vertices), 'simple').toBe(true);
      expect(oracleThreeCollinear(t.vertices), 'three collinear').toBe(false);
      expect(oracleConvex(t.vertices), 'convex flag').toBe(t.convex);
      expect(isConvex(t.vertices)).toBe(t.convex);
      expect(reflexVertices(t.vertices).length === 0).toBe(t.convex);
    });
  }

  it('covers the families of the spec', () => {
    const ids = new Set(POLY_TEMPLATES.map((t) => t.id));
    for (const id of ['tri-thin', 'tri-obtuse', 'square', 'rectangle', 'trapezoid', 'parallelogram', 'kite', 'quad-irregular',
      'pentagon', 'hexagon', 'heptagon', 'octagon', 'decagon', 'dart', 'chevron', 'l-shape', 'notched-pentagon', 'house-notch']) {
      expect(ids.has(id), id).toBe(true);
    }
    for (let n = 3; n <= 8; n++) expect(templatesWhere(n, n, true).length, `convex ${n}`).toBeGreaterThan(0);
    for (let n = 4; n <= 8; n++) expect(templatesWhere(n, n, false).length, `concave ${n}`).toBeGreaterThan(0);
    expect(templatesWhere(3, 3, false)).toEqual([]);
  });

  it('every template has a name; the look-alike of a concave shape is false for it', () => {
    for (const t of POLY_TEMPLATES) {
      expect(POLY_NAME_BY_N[t.vertices.length], t.id).toBeDefined();
      if (t.looksLike) {
        expect(t.convex, t.id).toBe(false);
        expect(t.looksLike).not.toBe(POLY_NAME_BY_N[t.vertices.length]);
      }
    }
  });

  it('rectangle and square templates really are (sides and right angles)', () => {
    const sq = (a: GridPoint, b: GridPoint) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
    for (const id of ['square', 'square-tilted', 'rectangle']) {
      const vs = POLY_TEMPLATES.find((t) => t.id === id)!.vertices;
      for (let i = 0; i < 4; i++) {
        const a = vs[(i + 3) % 4]!, b = vs[i]!, c = vs[(i + 1) % 4]!;
        expect((a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1]) === 0, `${id} right angle ${i}`).toBe(true);
      }
      if (id !== 'rectangle') expect(sq(vs[0]!, vs[1]!)).toBe(sq(vs[1]!, vs[2]!));
    }
  });
});

describe('diagonals', () => {
  it('diagonalPairs = all non-adjacent pairs = n(n − 3)/2', () => {
    for (let n = 3; n <= 20; n++) {
      const pairs = diagonalPairs(n);
      expect(pairs.length).toBe((n * (n - 3)) / 2);
      let brute = 0;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const gap = j - i;
        if (gap !== 1 && gap !== n - 1) brute++;
      }
      expect(pairs.length).toBe(brute);
      for (const [i, j] of pairs) { expect(adjacent(n, i, j)).toBe(false); expect(i).toBeLessThan(j); }
    }
  });

  for (const t of POLY_TEMPLATES) {
    it(`${t.id}: every segment between two vertices, under all 8 transforms, agrees with the sampling oracle`, () => {
      let outs = 0;
      for (const [rot, mir] of ALL_TRANSFORMS) {
        const vs = transform(t.vertices, rot, mir, 0);
        for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) {
          const mine = classifyDiagonal(vs, i, j);
          const oracle = oracleSegment(vs, vs[i]!, vs[j]!);
          if (adjacent(vs.length, i, j)) { expect(mine, 'a side is boundary, not in').not.toBe('in'); continue; }
          expect(mine, `${t.id} ${rot}${mir} ${i}-${j}`).toBe(oracle);
          expect(mine, 'no three collinear → no touching diagonal').not.toBe('touch');
          if (mine === 'out') outs++;
        }
      }
      // convex iff every diagonal is inside (TB p33)
      if (t.convex) expect(outs).toBe(0); else expect(outs).toBeGreaterThan(0);
    });
  }

  it('segments from a vertex to a side midpoint and between two side midpoints agree with the oracle', () => {
    let checked = 0;
    for (const t of POLY_TEMPLATES) {
      for (const [rot, mir] of ALL_TRANSFORMS) {
        const vs = transform(t.vertices, rot, mir, 0, 2);
        const n = vs.length;
        for (let k = 0; k < n; k++) {
          const m = sideMidpoint(vs, k);
          for (let i = 0; i < n; i++) {
            if (i === k || i === (k + 1) % n) continue;
            expect(classifySegment(vs, vs[i]!, m)).toBe(oracleSegment(vs, vs[i]!, m));
            checked++;
          }
          for (let k2 = k + 1; k2 < n; k2++) {
            const m2 = sideMidpoint(vs, k2);
            expect(classifySegment(vs, m, m2)).toBe(oracleSegment(vs, m, m2));
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('the classifier sees touches (a hand-made polygon with three collinear vertices)', () => {
    // a square with a vertex on the line between two others: (0,0) (2,2) (4,4) are collinear
    const vs: GridPoint[] = [[0, 0], [4, 0], [4, 4], [2, 2], [0, 4]];
    expect(classifyDiagonal(vs, 0, 2)).toBe('touch');
    expect(oracleSegment(vs, vs[0]!, vs[2]!)).toBe('touch');
    // a segment along a side
    expect(classifySegment([[0, 0], [4, 0], [4, 4], [0, 4]], [0, 0], [2, 0])).toBe('touch');
  });
});

describe('variants', () => {
  it('rotations, mirrors, relabelling and scaling keep the shape and move it to the origin', () => {
    const sq = (a: GridPoint, b: GridPoint) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
    const sideSeq = (vs: readonly GridPoint[]) => vs.map((v, i) => sq(v, vs[(i + 1) % vs.length]!));
    for (const t of POLY_TEMPLATES) {
      const base = sideSeq(t.vertices);
      for (const [rot, mir] of ALL_TRANSFORMS) {
        for (let start = 0; start < t.vertices.length; start++) {
          for (const scale of [1, 2]) {
            const vs = transform(t.vertices, rot, mir, start, scale);
            expect(vs.every((p) => !Object.is(p[0], -0) && !Object.is(p[1], -0)), 'no −0').toBe(true);
            expect(Math.min(...vs.map((p) => p[0]))).toBe(0);
            expect(Math.min(...vs.map((p) => p[1]))).toBe(0);
            expect(Math.abs(signedArea2(vs))).toBe(Math.abs(signedArea2(t.vertices)) * scale * scale);
            expect(oracleConvex(vs)).toBe(t.convex);
            expect(oracleSimple(vs)).toBe(true);
            // the side lengths are the template's, read cyclically from `start` (mirroring does not reorder vertices)
            const seq = sideSeq(vs).map((x) => x / (scale * scale));
            const rotated = base.map((_, i) => base[(i + start) % base.length]);
            expect(seq).toEqual(rotated);
          }
        }
      }
    }
  });
});
