/**
 * Polygons (מקדש הקרניים), M-POLY: generator properties over ≥ 2,000 seeds per level × step (+ recovery),
 * against independent oracles written here:
 *   - segment kind by exact-rational point-in-polygon sampling (BigInt, winding number)
 *   - convexity by the signs of the cross products
 *   - diagonals = non-adjacent vertex pairs by index
 *   - poly.9: the quadrilateral classified from its sides and angles vs the class built from the diagonals
 * Level expectations are written out from the pedagogy spec, not read from the code.
 */
import { describe, expect, it } from 'vitest';
import type { GridPoint, MathExerciseRef, MathPart, MathStep, MathTile, PolySpec, SegmentKind } from '../../../src/core/types';
import type { LevelDef } from '../../../src/math/ladders';
import { MATH_LEVELS } from '../../../src/math/ladders';
import { POLY_LEVEL_PARAMS, POLY_TERMS, checkPoly, genPoly, polySolution } from '../../../src/math/poly';

const SEEDS = 2000;
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];
const def = (n: number): LevelDef => ({ id: `poly.${n}`, skill: 'poly', order: n - 1, biome: 'temple' });
const ref = (n: number, seed: number, step: MathStep = 'plain', variant?: 'recovery'): MathExerciseRef =>
  ({ itemId: `m-poly.${n}`, step, seed, ...(variant ? { variant } : {}) });
const gen = (n: number, seed: number, step: MathStep = 'plain', variant?: 'recovery'): PolySpec =>
  genPoly(ref(n, seed, step, variant), def(n));

// ───────────── oracles ─────────────
type B = bigint;
const big = (p: GridPoint): [B, B] => [BigInt(p[0]), BigInt(p[1])];
const orient = (a: [B, B], b: [B, B], c: [B, B]): B => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const sgn = (x: B): number => (x > 0n ? 1 : x < 0n ? -1 : 0);

function pointClass(poly: readonly GridPoint[], X: B, Y: B, S: B): 'in' | 'out' | 'on' {
  const p: [B, B] = [X, Y];
  const vs = poly.map((v): [B, B] => [BigInt(v[0]) * S, BigInt(v[1]) * S]);
  let wn = 0;
  for (let i = 0; i < vs.length; i++) {
    const a = vs[i]!, b = vs[(i + 1) % vs.length]!;
    const o = orient(a, b, p);
    const inBox = p[0] >= (a[0] < b[0] ? a[0] : b[0]) && p[0] <= (a[0] < b[0] ? b[0] : a[0])
      && p[1] >= (a[1] < b[1] ? a[1] : b[1]) && p[1] <= (a[1] < b[1] ? b[1] : a[1]);
    if (o === 0n && inBox) return 'on';
    if (a[1] <= p[1]) { if (b[1] > p[1] && o > 0n) wn++; } else if (b[1] <= p[1] && o < 0n) wn--;
  }
  return wn !== 0 ? 'in' : 'out';
}

interface Rat { n: B; d: B }
/** The open segment PQ: 64 rational samples plus one between every two boundary contacts. */
function oracleSegment(poly: readonly GridPoint[], P: GridPoint, Q: GridPoint): 'in' | 'out' | 'touch' {
  const p = big(P), q = big(Q), r: [B, B] = [q[0] - p[0], q[1] - p[1]];
  const contacts: Rat[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = big(poly[i]!), b = big(poly[(i + 1) % poly.length]!);
    const s: [B, B] = [b[0] - a[0], b[1] - a[1]];
    const ap: [B, B] = [a[0] - p[0], a[1] - p[1]];
    let d = r[0] * s[1] - r[1] * s[0];
    if (d === 0n) {
      if (ap[0] * r[1] - ap[1] * r[0] !== 0n) continue;
      const rr = r[0] * r[0] + r[1] * r[1];
      for (const e of [a, b]) {
        const t = (e[0] - p[0]) * r[0] + (e[1] - p[1]) * r[1];
        if (t > 0n && t < rr) contacts.push({ n: t, d: rr });
      }
      continue;
    }
    let tn = ap[0] * s[1] - ap[1] * s[0], un = ap[0] * r[1] - ap[1] * r[0];
    if (d < 0n) { d = -d; tn = -tn; un = -un; }
    if (tn > 0n && tn < d && un >= 0n && un <= d) contacts.push({ n: tn, d });
  }
  const less = (x: Rat, y: Rat) => x.n * y.d < y.n * x.d;
  const cuts = [{ n: 0n, d: 1n }, ...contacts.sort((x, y) => (less(x, y) ? -1 : less(y, x) ? 1 : 0)), { n: 1n, d: 1n }];
  const ts: Rat[] = [];
  for (let k = 1n; k <= 64n; k++) ts.push({ n: k, d: 65n });
  for (let i = 0; i + 1 < cuts.length; i++) ts.push({ n: cuts[i]!.n * cuts[i + 1]!.d + cuts[i + 1]!.n * cuts[i]!.d, d: 2n * cuts[i]!.d * cuts[i + 1]!.d });
  let on = contacts.length > 0;
  for (const t of ts) {
    const c = pointClass(poly, p[0] * t.d + r[0] * t.n, p[1] * t.d + r[1] * t.n, t.d);
    if (c === 'out') return 'out';
    if (c === 'on') on = true;
  }
  return on ? 'touch' : 'in';
}

function oracleConvex(vs: readonly GridPoint[]): boolean {
  const n = vs.length;
  const s = vs.map((_, i) => sgn(orient(big(vs[(i + n - 1) % n]!), big(vs[i]!), big(vs[(i + 1) % n]!))));
  return s.every((x) => x === s[0] && x !== 0);
}
function oracleNoThreeCollinear(vs: readonly GridPoint[]): boolean {
  for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) for (let k = j + 1; k < vs.length; k++) {
    if (orient(big(vs[i]!), big(vs[j]!), big(vs[k]!)) === 0n) return false;
  }
  return true;
}
/** Neighbours by index only: |i − j| is 1 or n − 1. */
const neighbours = (n: number, i: number, j: number) => Math.abs(i - j) === 1 || Math.abs(i - j) === n - 1;
const indexOfPoint = (vs: readonly GridPoint[], p: GridPoint) => vs.findIndex((v) => v[0] === p[0] && v[1] === p[1]);
/** p lies strictly inside the side a–b (collinear, strictly between). */
function onSideInterior(a: GridPoint, b: GridPoint, p: GridPoint): boolean {
  if (orient(big(a), big(b), big(p)) !== 0n) return false;
  const dot = (p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]);
  const ll = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  return dot > 0 && dot < ll;
}
const sideOf = (vs: readonly GridPoint[], p: GridPoint) => vs.findIndex((_, k) => onSideInterior(vs[k]!, vs[(k + 1) % vs.length]!, p));

/** The names the material uses, by vertex count. */
const NAME: Record<number, string> = { 3: 'triangle', 4: 'quadrilateral', 5: 'pentagon', 6: 'hexagon', 7: 'heptagon', 8: 'octagon', 10: 'decagon' };
const term = (t: MathTile | undefined) => (t && 'term' in t ? t.term : undefined);
const tileOf = (p: MathPart) => { if (p.kind !== 'tile') throw new Error('not a tile'); return p; };

/** poly.9 oracle: the set of true names from the sides and angles (squared lengths and dot products, inclusive definitions). */
function quadNamesFromSides(q: readonly GridPoint[]): Set<string> {
  const [A, B2, C, D] = q as [GridPoint, GridPoint, GridPoint, GridPoint];
  const vec = (a: GridPoint, b: GridPoint): [number, number] => [b[0] - a[0], b[1] - a[1]];
  const l2 = (v: [number, number]) => v[0] * v[0] + v[1] * v[1];
  const crs = (u: [number, number], v: [number, number]) => u[0] * v[1] - u[1] * v[0];
  const dt = (u: [number, number], v: [number, number]) => u[0] * v[0] + u[1] * v[1];
  const ab = vec(A, B2), bc = vec(B2, C), cd = vec(C, D), da = vec(D, A);
  const parallelogram = crs(ab, cd) === 0 && crs(bc, da) === 0;
  const allEqual = l2(ab) === l2(bc) && l2(bc) === l2(cd) && l2(cd) === l2(da);
  const rightAngle = dt(ab, bc) === 0;
  const oppEqual = l2(ab) === l2(cd) && l2(bc) === l2(da);
  const out = new Set<string>();
  if (allEqual && rightAngle) out.add('square');
  if (oppEqual && parallelogram && rightAngle) out.add('rectangle');
  if (allEqual) out.add('rhombus');
  if (parallelogram) out.add('parallelogram');
  if ((l2(ab) === l2(bc) && l2(cd) === l2(da)) || (l2(ab) === l2(da) && l2(bc) === l2(cd))) out.add('kite');
  return out;
}
const MOST_SPECIFIC = ['square', 'rectangle', 'rhombus', 'parallelogram', 'kite'];

/** Every generated spec: shape, determinism, terms, and the solution passes. */
function common(spec: PolySpec, n: number, seed: number, step: MathStep, variant?: 'recovery') {
  expect(spec.game).toBe('poly');
  expect(spec.itemId).toBe(`m-poly.${n}`);
  expect(spec.seed).toBe(seed);
  expect(spec.step).toBe(variant ? 'guided' : step);
  expect(spec.timerKey).toBe('polygon');
  for (const v of spec.vertices) { expect(Number.isInteger(v[0]) && v[0] >= 0).toBe(true); expect(Number.isInteger(v[1]) && v[1] >= 0).toBe(true); }
  if (spec.vertices.length > 0) expect(oracleNoThreeCollinear(spec.vertices)).toBe(true);
  for (const p of spec.parts) {
    if (p.kind === 'tile') {
      expect(p.answer).toBeGreaterThanOrEqual(0);
      expect(p.answer).toBeLessThan(p.options.length);
      const keys = p.options.map((o) => ('term' in o ? `t:${o.term}` : `m:${o.math}`));
      expect(new Set(keys).size, 'distinct tiles').toBe(keys.length);
      for (const o of p.options) {
        if ('term' in o) expect((POLY_TERMS as readonly string[]).includes(o.term), o.term).toBe(true);
        else expect(/^[0-9 +−]+$/.test(o.math), o.math).toBe(true);
      }
      for (const x of p.alsoTrue ?? []) expect(x).not.toBe(p.answer);
    }
  }
  expect(checkPoly(spec, { game: 'poly', parts: polySolution(spec) })).toEqual({ verdict: 'correct' });
  expect(genPoly(ref(n, seed, step, variant), def(n))).toEqual(spec);
}

describe('the poly ladder parameters', () => {
  it('cover exactly poly.1 … poly.9 (poly.10 is deferred)', () => {
    expect(Object.keys(POLY_LEVEL_PARAMS).sort()).toEqual(['poly.1', 'poly.2', 'poly.3', 'poly.4', 'poly.5', 'poly.6', 'poly.7', 'poly.8', 'poly.9']);
  });
  it('every poly level in MATH_LEVELS has parameters (once M-LADDER fills the ladder)', () => {
    for (const d of MATH_LEVELS.poly) expect(POLY_LEVEL_PARAMS[d.id], d.id).toBeDefined();
  });
  it('throws a clear error for an unknown level or a wrong skill', () => {
    expect(() => gen(11, 1)).toThrow(/poly\.11/);
    expect(() => genPoly(ref(1, 1), { ...def(1), skill: 'rect' })).toThrow();
  });
  it('different seeds give different exercises', () => {
    for (let lv = 1; lv <= 9; lv++) {
      const seen = new Set<string>();
      for (let s = 0; s < 50; s++) seen.add(JSON.stringify(gen(lv, s)));
      expect(seen.size, `poly.${lv}`).toBeGreaterThan(20);
    }
  });
});

describe('recovery (golden apple): one level easier, at guided', () => {
  const BELOW: Record<number, string[]> = {
    1: ['count-name'], 2: ['count-name'], 3: ['sides-relation'], 4: ['is-diagonal'], 5: ['is-diagonal', 'no-diagonal'],
    6: ['diagonals-from'], 7: ['rule'], 8: ['split'], 9: ['convex'],
  };
  for (let lv = 1; lv <= 9; lv++) {
    it(`poly.${lv}: ${SEEDS} seeds`, () => {
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(lv, seed, 'solo', 'recovery');
        common(s, lv, seed, 'solo', 'recovery');
        expect(BELOW[lv]).toContain(s.ask);
        if (lv === 4) expect(oracleConvex(s.vertices)).toBe(true);   // poly.3: convex only
      }
    });
  }
});

describe('poly.1 count and name', () => {
  for (const step of STEPS) {
    it(`${SEEDS} seeds at ${step}`, () => {
      let concave = 0, lookAlike = 0;
      const ns = new Set<number>();
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(1, seed, step);
        common(s, 1, seed, step);
        expect(s.ask).toBe('count-name');
        const n = s.vertices.length;
        ns.add(n);
        expect(n).toBeGreaterThanOrEqual(3); expect(n).toBeLessThanOrEqual(8);
        expect(s.parts.map((p) => p.kind)).toEqual(['number', 'number', 'tile']);
        expect(s.parts[0]).toMatchObject({ key: 'sides', answer: n });
        expect(s.parts[1]).toMatchObject({ key: 'vertices', answer: n });
        const name = tileOf(s.parts[2]!);
        expect(name.options).toHaveLength(4);
        expect(term(name.options[name.answer])).toBe(NAME[n]);
        // no other option is true: only one polygon name per n, and no quadrilateral class names on a convex shape
        const others = name.options.filter((_, i) => i !== name.answer).map(term);
        for (const o of others) expect(o).not.toBe(NAME[n]);
        if (oracleConvex(s.vertices)) {
          for (const o of others) expect(['square', 'rectangle', 'rhombus', 'parallelogram', 'kite', 'trapezoid']).not.toContain(o);
        } else {
          concave++;
          if (others.some((o) => ['rectangle', 'square', 'trapezoid'].includes(o!))) lookAlike++;
        }
      }
      expect([...ns].sort()).toEqual([3, 4, 5, 6, 7, 8]);
      expect(concave / SEEDS).toBeGreaterThan(0.33); expect(concave / SEEDS).toBeLessThan(0.47);
      expect(lookAlike).toBeGreaterThan(0);
    });
  }
  it(`recovery: convex, at most 6 sides, guided (${SEEDS} seeds)`, () => {
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = gen(1, seed, 'solo', 'recovery');
      common(s, 1, seed, 'solo', 'recovery');
      expect(oracleConvex(s.vertices)).toBe(true);
      expect(s.vertices.length).toBeLessThanOrEqual(6);
    }
  });
});

describe('poly.2 adjacent and opposite sides', () => {
  for (const step of STEPS) {
    it(`${SEEDS} seeds at ${step}`, () => {
      let tap = 0;
      const answers = new Map<string, number>();
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(2, seed, step);
        common(s, 2, seed, step);
        expect(s.ask).toBe('sides-relation');
        const n = s.vertices.length;
        const part = s.parts[0]!;
        expect(s.parts).toHaveLength(1);
        if (part.kind === 'side-pair') {
          tap++;
          expect(n).toBeGreaterThanOrEqual(4); expect(n).toBeLessThanOrEqual(6);
          // oracle: two sides are adjacent iff they share a vertex (side i = vertex i → i + 1)
          const want: string[] = [];
          for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
            const vi = [i, (i + 1) % n], vj = [j, (j + 1) % n];
            if (vi.some((v) => vj.includes(v))) want.push(`${i},${j}`);
          }
          expect(part.valid.map(([a, b]) => `${Math.min(a, b)},${Math.max(a, b)}`).sort()).toEqual(want.sort());
          expect(s.sides).toBeUndefined();
          continue;
        }
        const t = tileOf(part);
        const [i, j] = s.sides!;
        expect(i).not.toBe(j);
        const share = [i, (i + 1) % n].some((v) => [j, (j + 1) % n].includes(v));
        const got = term(t.options[t.answer])!;
        if (n === 4) {
          expect(t.options.map(term)).toEqual(['adjacent', 'opposite']);
          expect(got).toBe(share ? 'adjacent' : 'opposite');
        } else {
          expect([5, 6]).toContain(n);
          expect(t.options.map(term)).toEqual(['adjacent', 'not-adjacent']);
          expect(got).toBe(share ? 'adjacent' : 'not-adjacent');
        }
        answers.set(`${n === 4}:${got}`, (answers.get(`${n === 4}:${got}`) ?? 0) + 1);
      }
      expect(tap / SEEDS).toBeGreaterThan(0.33); expect(tap / SEEDS).toBeLessThan(0.47);
      expect(answers.size).toBe(4);
    });
  }
});

/** The segment's kind recomputed from geometry (curved can't be seen in geometry: it is a pair of non-adjacent vertices). */
function checkSegment(s: PolySpec) {
  const seg = s.segment!;
  const vs = s.vertices;
  const n = vs.length;
  const fi = indexOfPoint(vs, seg.from), ti = indexOfPoint(vs, seg.to);
  const cls = oracleSegment(vs, seg.from, seg.to);
  switch (seg.kind) {
    case 'diag-in': case 'curved':
      expect(fi >= 0 && ti >= 0 && !neighbours(n, fi, ti)).toBe(true);
      expect(cls).toBe('in');
      break;
    case 'diag-out':
      expect(fi >= 0 && ti >= 0 && !neighbours(n, fi, ti)).toBe(true);
      expect(cls).toBe('out');
      expect(oracleConvex(vs)).toBe(false);
      break;
    case 'side':
      expect(fi >= 0 && ti >= 0 && neighbours(n, fi, ti)).toBe(true);
      break;
    case 'vertex-to-side': {
      expect(fi).toBeGreaterThanOrEqual(0);
      expect(ti).toBe(-1);
      const k = sideOf(vs, seg.to);
      expect(k).toBeGreaterThanOrEqual(0);
      expect([k, (k + 1) % n]).not.toContain(fi);     // not on a side through the vertex
      expect(cls).toBe('in');
      break;
    }
    case 'side-to-side': {
      expect(fi).toBe(-1); expect(ti).toBe(-1);
      const k1 = sideOf(vs, seg.from), k2 = sideOf(vs, seg.to);
      expect(k1).toBeGreaterThanOrEqual(0); expect(k2).toBeGreaterThanOrEqual(0); expect(k1).not.toBe(k2);
      expect(cls).toBe('in');
      break;
    }
  }
  // answer key: a diagonal iff both ends are non-adjacent vertices and the segment is straight
  const isDiag = seg.kind !== 'curved' && fi >= 0 && ti >= 0 && !neighbours(n, fi, ti);
  const verdict = tileOf(s.parts[0]!);
  expect(verdict.options.map(term)).toEqual(['diagonal', 'not-diagonal']);
  expect(term(verdict.options[verdict.answer])).toBe(isDiag ? 'diagonal' : 'not-diagonal');
  if (isDiag) { expect(s.parts).toHaveLength(1); return; }
  expect(s.parts).toHaveLength(2);
  const reason = tileOf(s.parts[1]!);
  expect(reason.options.map(term)).toEqual(['reason-side', 'reason-not-vertex', 'reason-not-straight']);
  const want = seg.kind === 'curved' ? 'reason-not-straight' : fi >= 0 && ti >= 0 ? 'reason-side' : 'reason-not-vertex';
  expect(term(reason.options[reason.answer])).toBe(want);
}

describe('poly.3 diagonal or not (convex)', () => {
  for (const step of STEPS) {
    it(`${SEEDS} seeds at ${step}`, () => {
      const kinds = new Map<SegmentKind, number>();
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(3, seed, step);
        common(s, 3, seed, step);
        expect(s.ask).toBe('is-diagonal');
        expect(oracleConvex(s.vertices)).toBe(true);
        checkSegment(s);
        kinds.set(s.segment!.kind, (kinds.get(s.segment!.kind) ?? 0) + 1);
      }
      expect([...kinds.keys()].sort()).toEqual(['curved', 'diag-in', 'side', 'vertex-to-side']);
      expect(kinds.get('diag-in')! / SEEDS).toBeGreaterThan(0.33);
    });
  }
  it(`recovery is poly.2 at guided (${SEEDS} seeds)`, () => {
    for (let seed = 0; seed < SEEDS; seed++) {
      const s = gen(3, seed, 'solo', 'recovery');
      common(s, 3, seed, 'solo', 'recovery');
      expect(s.ask).toBe('sides-relation');
    }
  });
});

describe('poly.4 diagonal or not, concave and the outside diagonal; which shape has no diagonal', () => {
  for (const step of STEPS) {
    it(`${SEEDS} seeds at ${step}: diag-out ≥ 30%, no-diagonal ≈ 20%`, () => {
      const kinds = new Map<string, number>();
      let concave = 0;
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(4, seed, step);
        common(s, 4, seed, step);
        if (s.ask === 'no-diagonal') {
          kinds.set('no-diagonal', (kinds.get('no-diagonal') ?? 0) + 1);
          expect(s.vertices).toEqual([]);
          expect(s.shapes).toHaveLength(4);
          const part = s.parts[0]!;
          expect(part.kind).toBe('shape');
          if (part.kind !== 'shape') continue;
          // exactly one shape has no diagonal: the triangle (n(n − 3)/2 = 0 iff n = 3)
          const zero = s.shapes!.map((sh, i) => ({ i, d: (sh.length * (sh.length - 3)) / 2 })).filter((x) => x.d === 0);
          expect(zero.map((x) => x.i)).toEqual([part.answer]);
          for (const sh of s.shapes!) { expect(oracleNoThreeCollinear(sh)).toBe(true); expect(sh.length).not.toBe(9); }
          expect(s.shapes!.some((sh) => sh.length === 4), 'a quadrilateral trap').toBe(true);
          continue;
        }
        expect(s.ask).toBe('is-diagonal');
        if (!oracleConvex(s.vertices)) concave++;
        checkSegment(s);
        kinds.set(s.segment!.kind, (kinds.get(s.segment!.kind) ?? 0) + 1);
      }
      expect([...kinds.keys()].sort()).toEqual(['curved', 'diag-in', 'diag-out', 'no-diagonal', 'side', 'side-to-side', 'vertex-to-side']);
      expect(kinds.get('diag-out')! / SEEDS).toBeGreaterThanOrEqual(0.3);
      expect(kinds.get('no-diagonal')! / SEEDS).toBeGreaterThan(0.15);
      expect(kinds.get('no-diagonal')! / SEEDS).toBeLessThan(0.25);
      expect(concave / SEEDS).toBeGreaterThan(0.4);
    });
  }
});

describe('poly.5 every diagonal from the marked vertex', () => {
  for (const step of [...STEPS, 'recovery'] as const) {
    it(`${SEEDS} seeds at ${step}`, () => {
      let concave = 0, withOutside = 0;
      for (let seed = 0; seed < SEEDS; seed++) {
        const st: MathStep = step === 'recovery' ? 'plain' : step;
        const s = gen(5, seed, st, step === 'recovery' ? 'recovery' : undefined);
        common(s, 5, seed, st, step === 'recovery' ? 'recovery' : undefined);
        if (step === 'recovery') { expect(['is-diagonal', 'no-diagonal']).toContain(s.ask); continue; }   // poly.4 at guided
        expect(s.ask).toBe('diagonals-from');
        const n = s.vertices.length;
        expect(n).toBeGreaterThanOrEqual(4); expect(n).toBeLessThanOrEqual(8);
        const m = s.marked!;
        expect(m).toBeGreaterThanOrEqual(0); expect(m).toBeLessThan(n);
        const want: number[] = [];
        for (let j = 0; j < n; j++) if (j !== m && !neighbours(n, m, j)) want.push(j);
        expect(want).toHaveLength(n - 3);
        const [set, count] = s.parts;
        expect(set).toEqual({ kind: 'vertex-set', key: 'targets', answer: want });
        expect(count).toEqual({ kind: 'number', key: 'count', answer: n - 3 });
        if (!oracleConvex(s.vertices)) {
          concave++;
          if (want.some((j) => oracleSegment(s.vertices, s.vertices[m]!, s.vertices[j]!) === 'out')) withOutside++;
        }
      }
      if (step === 'recovery') return;
      expect(concave / SEEDS).toBeGreaterThan(0.33); expect(concave / SEEDS).toBeLessThan(0.47);
      expect(withOutside).toBe(concave);   // a concave item always has an outside diagonal to find
    });
  }
});

describe('poly.6 the rule n − 3, forward and back', () => {
  for (const step of STEPS) {
    it(`${SEEDS} seeds at ${step}`, () => {
      let reverse = 0;
      const ns = new Set<number>(), ks = new Set<number>();
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(6, seed, step);
        common(s, 6, seed, step);
        expect(s.ask).toBe('rule');
        expect(s.vertices).toEqual([]);
        const ex = tileOf(s.parts[0]!);
        const num = s.parts[1]!;
        expect(num.kind).toBe('number');
        if (num.kind !== 'number') continue;
        const val = (t: MathTile) => {
          if (!('math' in t)) throw new Error('math tile');
          const [a, op, b] = t.math.split(' ');
          return op === '+' ? Number(a) + Number(b) : Number(a) - Number(b);
        };
        if (s.given!.k !== undefined) {
          reverse++;
          const k = s.given!.k;
          ks.add(k);
          expect(k).toBeGreaterThanOrEqual(1); expect(k).toBeLessThanOrEqual(17);
          expect(num).toMatchObject({ key: 'sides', answer: k + 3 });
          expect(val(ex.options[ex.answer]!)).toBe(k + 3);
          expect(ex.options.map(val).sort((a, b) => a - b)).toEqual([k + 1, k + 2, k + 3]);
        } else {
          const n = s.given!.n!;
          ns.add(n);
          expect(n).toBeGreaterThanOrEqual(4); expect(n).toBeLessThanOrEqual(20);
          expect(num).toMatchObject({ key: 'count', answer: n - 3 });
          expect(val(ex.options[ex.answer]!)).toBe(n - 3);
          expect(ex.options.map(val).sort((a, b) => a - b)).toEqual([n - 3, n - 2, n - 1]);
          // brute force: the diagonals from vertex 0 of an n-gon
          let brute = 0;
          for (let j = 1; j < n; j++) if (!neighbours(n, 0, j)) brute++;
          expect(brute).toBe(n - 3);
        }
      }
      expect(reverse / SEEDS).toBeGreaterThan(0.33); expect(reverse / SEEDS).toBeLessThan(0.47);
      expect(ns.size).toBe(17); expect(ks.size).toBe(17);
    });
  }
});

describe('poly.7 split with one diagonal', () => {
  const ALLOWED = new Map([[5, ['3,4']], [6, ['3,5', '4,4']], [7, ['3,6', '4,5']]]);
  for (const step of STEPS) {
    it(`${SEEDS} seeds at ${step}: valid = every inside diagonal with the right counts (oracle)`, () => {
      let concave = 0;
      const seen = new Set<string>();
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(7, seed, step);
        common(s, 7, seed, step);
        expect(s.ask).toBe('split');
        const n = s.vertices.length;
        const [p, q] = s.split!;
        expect(ALLOWED.get(n)).toContain(`${p},${q}`);
        seen.add(`${n}:${p},${q}`);
        if (!oracleConvex(s.vertices)) concave++;
        // oracle: walk the boundary on each side of the diagonal and count the vertices
        const want: string[] = [];
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          if (neighbours(n, i, j)) continue;
          if (oracleSegment(s.vertices, s.vertices[i]!, s.vertices[j]!) !== 'in') continue;
          let one = 1; for (let k = i; k !== j; k = (k + 1) % n) one++;
          let two = 1; for (let k = j; k !== i; k = (k + 1) % n) two++;
          if ([one, two].sort((a, b) => a - b).join() === `${p},${q}`) want.push(`${i},${j}`);
        }
        const part = s.parts[0]!;
        expect(part.kind).toBe('vertex-pair');
        if (part.kind !== 'vertex-pair') continue;
        expect(want.length).toBeGreaterThan(0);
        expect(part.valid.map(([a, b]) => `${Math.min(a, b)},${Math.max(a, b)}`).sort()).toEqual(want.sort());
      }
      expect(seen.size).toBe(5);
      expect(concave).toBeGreaterThan(SEEDS * 0.2);
    });
  }
});

describe('poly.8 convex or not', () => {
  for (const step of STEPS) {
    it(`${SEEDS} seeds at ${step}: yes iff some diagonal is not inside iff a cross product changes sign`, () => {
      let concave = 0;
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(8, seed, step);
        common(s, 8, seed, step);
        expect(s.ask).toBe('convex');
        const n = s.vertices.length;
        expect(n).toBeGreaterThanOrEqual(4); expect(n).toBeLessThanOrEqual(8);
        let outside = false;
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          if (!neighbours(n, i, j) && oracleSegment(s.vertices, s.vertices[i]!, s.vertices[j]!) !== 'in') outside = true;
        }
        expect(outside).toBe(!oracleConvex(s.vertices));
        if (outside) concave++;
        const t = tileOf(s.parts[0]!);
        expect(t.options.map(term)).toEqual(['yes', 'no']);
        expect(term(t.options[t.answer])).toBe(outside ? 'yes' : 'no');
      }
      expect(concave / SEEDS).toBeGreaterThan(0.43); expect(concave / SEEDS).toBeLessThan(0.57);
    });
  }
});

describe('poly.9 name the quadrilateral from its diagonals', () => {
  for (const step of STEPS) {
    it(`${SEEDS} seeds at ${step}: the class from the diagonals == the class from sides and angles`, () => {
      const classes = new Map<string, number>();
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(9, seed, step);
        common(s, 9, seed, step);
        expect(s.ask).toBe('quad-name');
        const q = s.vertices;
        expect(q).toHaveLength(4);
        expect(oracleConvex(q), 'a convex quadrilateral').toBe(true);
        const d = s.diagonals!;
        expect(d.d1).toEqual([q[0], q[2]]); expect(d.d2).toEqual([q[1], q[3]]);
        expect(d.marks).toBe(step !== 'solo');
        const name = tileOf(s.parts[0]!);
        expect(name.options.map(term).sort()).toEqual(['kite', 'parallelogram', 'rectangle', 'rhombus', 'square']);
        const truth = quadNamesFromSides(q);
        const answer = term(name.options[name.answer])!;
        const mostSpecific = MOST_SPECIFIC.find((c) => truth.has(c));
        expect(answer, JSON.stringify(q)).toBe(mostSpecific);
        const also = (name.alsoTrue ?? []).map((i) => term(name.options[i])!).sort();
        expect(also).toEqual([...truth].filter((c) => c !== answer).sort());
        classes.set(answer, (classes.get(answer) ?? 0) + 1);

        // visibility, from the diagonals: the crossing point O = P1 + t (P3 − P1)
        const [P1, P2, P3, P4] = q as [GridPoint, GridPoint, GridPoint, GridPoint];
        const u: [number, number] = [P3[0] - P1[0], P3[1] - P1[1]], v: [number, number] = [P4[0] - P2[0], P4[1] - P2[1]];
        const den = u[0] * v[1] - u[1] * v[0];
        const w: [number, number] = [P2[0] - P1[0], P2[1] - P1[1]];
        const t = (w[0] * v[1] - w[1] * v[0]) / den, r = (w[0] * u[1] - w[1] * u[0]) / den;
        expect(t > 0 && t < 1 && r > 0 && r < 1, 'O strictly inside both').toBe(true);
        const lu = Math.hypot(...u), lv = Math.hypot(...v);
        const perpendicular = u[0] * v[0] + u[1] * v[1] === 0;
        const equal = u[0] ** 2 + u[1] ** 2 === v[0] ** 2 + v[1] ** 2;
        if (!equal) expect(Math.max(lu, lv) / Math.min(lu, lv)).toBeGreaterThanOrEqual(answer === 'kite' ? 0 : 1.4);
        if (!perpendicular) {
          const ang = (Math.acos(Math.abs(u[0] * v[0] + u[1] * v[1]) / (lu * lv)) * 180) / Math.PI;
          expect(ang).toBeGreaterThanOrEqual(35); expect(ang).toBeLessThanOrEqual(65);
        }
        for (const x of [t, r]) if (x !== 0.5) expect(Math.abs(x - 0.5) / 0.5, 'O well off the middle').toBeGreaterThanOrEqual(0.3);
      }
      expect([...classes.keys()].sort()).toEqual(['kite', 'parallelogram', 'rectangle', 'rhombus', 'square']);
      for (const c of classes.values()) expect(c / SEEDS).toBeGreaterThan(0.15);
    });
  }
});
