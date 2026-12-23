/**
 * Sides, vertices and diagonals of polygons: מקדש הקרניים (math-phase2-pedagogy §3.2). math-expert (M-POLY).
 *
 * The ladder (one change per step), all on the polygon library of polygons.ts (integer vertices, exact geometry):
 *   poly.1  count-name      count the sides and the vertices, name the polygon (n 3–8, concave included)
 *   poly.2  sides-relation  two sides: סמוכות / נגדיות (quadrilaterals) or סמוכות / לא סמוכות (n 5–6); or tap 2 adjacent sides
 *   poly.3  is-diagonal     diagonal or not, and why (convex; diag-in, side, vertex-to-side, curved)
 *   poly.4  is-diagonal     + diag-out (≥ 30% of the items) and side-to-side, concave; 20% "which shape has no diagonal?"
 *   poly.5  diagonals-from  draw every diagonal from the marked vertex, then count them (n 4–8, 40% concave)
 *   poly.6  rule            n − 3 without a picture (n 4–20), and back (k 1–17 → k + 3)
 *   poly.7  split           one diagonal splits the polygon into a p-gon and a q-gon
 *   poly.8  convex          is there a diagonal fully or partly outside? (n 4–8, 50% concave)
 *   poly.9  quad-name       name the quadrilateral from its diagonals (5 classes; less precise but true → want-precise)
 * An exercise is a pure function of (itemId, step, seed, variant). Level parameters live here (POLY_LEVEL_PARAMS);
 * ladders.ts lists the level ids.
 *
 * The UI names every `term` tile (src/i18n/math/poly.ts): see POLY_TERMS.
 * is-diagonal: the reason part exists only when the segment is not a diagonal, so the UI must reveal the parts one
 * at a time (the reason after a "not a diagonal" verdict); a wrong verdict ends the exercise.
 */
import type {
  GridPoint, MathAnswer, MathCheck, MathExerciseRef, MathPart, MathTile, Misconception, PartValue, PolySpec, Rng,
  SegmentKind,
} from '../core/types';
import type { LevelDef, Range } from './ladders';
import { rngForRef } from './fractions';
import {
  POLY_NAME_BY_N, type PolyTemplate, type QuadName, adjacent, classifyDiagonal, classifySegment, diagonalsWithClass,
  isConvex, sideMidpoint, templatesWhere, transform, variantOf,
} from './polygons';

// ───────────────────────── tiles ─────────────────────────

/** Every term key a poly tile can carry. src/i18n/math/poly.ts names each one (U-POLY). */
export const POLY_TERMS = [
  // polygon names (TB p36): משולש מרובע מחומש משושה משובע מתומן מעושר
  'triangle', 'quadrilateral', 'pentagon', 'hexagon', 'heptagon', 'octagon', 'decagon',
  // quadrilaterals (poly.9) and look-alikes (poly.1): ריבוע מלבן מעוין מקבילית דלתון טרפז
  'square', 'rectangle', 'rhombus', 'parallelogram', 'kite', 'trapezoid',
  // poly.2: סמוכות, נגדיות, לא סמוכות
  'adjacent', 'opposite', 'not-adjacent',
  // poly.3/4: אלכסון, לא אלכסון; the reasons: "זו צלע: הקדקודים סמוכים", "הקטע לא מחבר שני קדקודים", "זה לא קטע ישר"
  'diagonal', 'not-diagonal', 'reason-side', 'reason-not-vertex', 'reason-not-straight',
  // poly.8: כן, לא
  'yes', 'no',
] as const;
export type PolyTerm = (typeof POLY_TERMS)[number];

const term = (t: PolyTerm): MathTile => ({ term: t });
const termOf = (tile: MathTile | undefined): string | undefined => (tile && 'term' in tile ? tile.term : undefined);
/** Math tiles use the true minus sign (U+2212), as in the notebook. */
const MINUS = '−';

// ───────────────────────── level parameters ─────────────────────────

export type PolyLevelParams =
  | { ask: 'count-name'; n: Range; concaveShare: number }
  | { ask: 'sides-relation'; tapShare: number; concaveShare: number }
  | { ask: 'is-diagonal'; kinds: readonly (readonly [SegmentKind, number])[]; concaveShare: number; noDiagonalShare: number }
  | { ask: 'diagonals-from'; n: Range; concaveShare: number }
  | { ask: 'rule'; n: Range; k: Range; reverseShare: number }
  | { ask: 'split'; splits: readonly (readonly [number, number])[]; concaveShare: number }
  | { ask: 'convex'; n: Range; concaveShare: number }
  | { ask: 'quad-name' };

export const POLY_LEVEL_PARAMS: Record<string, PolyLevelParams> = {
  'poly.1': { ask: 'count-name', n: [3, 8], concaveShare: 0.4 },
  'poly.2': { ask: 'sides-relation', tapShare: 0.4, concaveShare: 0.3 },
  'poly.3': {
    ask: 'is-diagonal', concaveShare: 0, noDiagonalShare: 0,
    kinds: [['diag-in', 0.4], ['side', 0.2], ['vertex-to-side', 0.2], ['curved', 0.2]],
  },
  'poly.4': {
    ask: 'is-diagonal', concaveShare: 0.5, noDiagonalShare: 0.2,
    // of the is-diagonal items; 0.8 × 0.45 = 36% of all poly.4 items are diag-out (spec: ≥ 30%)
    kinds: [['diag-out', 0.45], ['diag-in', 0.15], ['side', 0.1], ['vertex-to-side', 0.1], ['side-to-side', 0.1], ['curved', 0.1]],
  },
  'poly.5': { ask: 'diagonals-from', n: [4, 8], concaveShare: 0.4 },
  'poly.6': { ask: 'rule', n: [4, 20], k: [1, 17], reverseShare: 0.4 },
  // p + q = n + 2: pentagon 3 + 4; hexagon 3 + 5, 4 + 4; heptagon 3 + 6, 4 + 5
  'poly.7': { ask: 'split', splits: [[3, 4], [3, 5], [4, 4], [3, 6], [4, 5]], concaveShare: 0.4 },
  'poly.8': { ask: 'convex', n: [4, 8], concaveShare: 0.5 },
  'poly.9': { ask: 'quad-name' },
};

/** Golden apple for poly.1: convex only, at most a hexagon. Later levels recover to the level below. */
const RECOVERY_POLY1: PolyLevelParams = { ask: 'count-name', n: [3, 6], concaveShare: 0 };

function paramsFor(ref: MathExerciseRef, def: LevelDef): PolyLevelParams {
  const own = POLY_LEVEL_PARAMS[def.id];
  if (!own) throw new Error(`genPoly: no parameters for level ${def.id}`);
  if (ref.variant !== 'recovery') return own;
  const k = Number(def.id.slice('poly.'.length));
  return k <= 1 ? RECOVERY_POLY1 : POLY_LEVEL_PARAMS[`poly.${k - 1}`] ?? own;
}

// ───────────────────────── helpers ─────────────────────────

function weighted<T>(rng: Rng, entries: readonly (readonly [T, number])[]): T {
  const total = entries.reduce((s, e) => s + e[1], 0);
  let x = rng.next() * total;
  for (const [v, w] of entries) { x -= w; if (x < 0) return v; }
  return (entries[entries.length - 1] as readonly [T, number])[0];
}

/** n uniform in the range (among n that have a template of that convexity), then a template. */
function pickTemplate(rng: Rng, lo: number, hi: number, convex: boolean): PolyTemplate {
  const pool = templatesWhere(lo, hi, convex);
  const ns = [...new Set(pool.map((t) => t.vertices.length))].sort((a, b) => a - b);
  const n = rng.pick(ns);
  return rng.pick(pool.filter((t) => t.vertices.length === n));
}

const sortPair = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);
const at = (vs: readonly GridPoint[], i: number): GridPoint => vs[((i % vs.length) + vs.length) % vs.length] as GridPoint;

// ───────────────────────── generator ─────────────────────────

type Body = Omit<PolySpec, 'game' | 'itemId' | 'step' | 'seed' | 'variant' | 'timerKey'>;

export function genPoly(ref: MathExerciseRef, def: LevelDef): PolySpec {
  if (def.skill !== 'poly') throw new Error(`genPoly: level ${def.id} is not a polygon level`);
  const p = paramsFor(ref, def);
  const recovery = ref.variant === 'recovery';
  const step = recovery ? 'guided' : ref.step;
  const rng = rngForRef(ref);
  let body: Body;
  switch (p.ask) {
    case 'count-name': body = genCountName(rng, p); break;
    case 'sides-relation': body = genSidesRelation(rng, p); break;
    case 'is-diagonal': body = rng.next() < p.noDiagonalShare ? genNoDiagonal(rng) : genIsDiagonal(rng, p); break;
    case 'diagonals-from': body = genDiagonalsFrom(rng, p); break;
    case 'rule': body = genRule(rng, p); break;
    case 'split': body = genSplit(rng, p); break;
    case 'convex': body = genConvex(rng, p); break;
    case 'quad-name': body = genQuadName(rng, step !== 'solo'); break;
  }
  return {
    game: 'poly',
    itemId: ref.itemId,
    step,
    seed: ref.seed,
    ...(ref.variant ? { variant: ref.variant } : {}),
    timerKey: 'polygon',
    ...body,
  };
}

function genCountName(rng: Rng, p: Extract<PolyLevelParams, { ask: 'count-name' }>): Body {
  const concave = p.n[1] >= 4 && rng.next() < p.concaveShare;
  const t = pickTemplate(rng, concave ? Math.max(4, p.n[0]) : p.n[0], p.n[1], !concave);
  const vertices = variantOf(t, rng);
  const n = vertices.length;
  const right = POLY_NAME_BY_N[n] as PolyTerm;
  const wrong: PolyTerm[] = [];
  const candidates: (PolyTerm | undefined)[] = [t.looksLike, ...[n - 1, n + 1, n + 2, n - 2, n + 3, n - 3].map((k) => POLY_NAME_BY_N[k])];
  for (const c of candidates) if (c && c !== right && !wrong.includes(c) && wrong.length < 3) wrong.push(c);
  const options = rng.shuffle([right, ...wrong]);
  return {
    ask: 'count-name',
    vertices,
    parts: [
      { kind: 'number', key: 'sides', answer: n },
      { kind: 'number', key: 'vertices', answer: n },
      { kind: 'tile', key: 'name', options: options.map(term), answer: options.indexOf(right) },
    ],
  };
}

function genSidesRelation(rng: Rng, p: Extract<PolyLevelParams, { ask: 'sides-relation' }>): Body {
  const concave = rng.next() < p.concaveShare;
  if (rng.next() < p.tapShare) {
    const vertices = variantOf(pickTemplate(rng, 4, 6, !concave), rng);
    const n = vertices.length;
    const valid = vertices.map((_, i) => sortPair(i, (i + 1) % n));
    return { ask: 'sides-relation', vertices, parts: [{ kind: 'side-pair', key: 'adjacent-sides', valid }] };
  }
  const quad = rng.next() < 0.5;
  const vertices = variantOf(quad ? pickTemplate(rng, 4, 4, !concave) : pickTemplate(rng, 5, 6, !concave), rng);
  const n = vertices.length;
  const isAdjacent = rng.next() < 0.5;
  const i = rng.int(0, n - 1);
  let j: number;
  if (isAdjacent) j = (i + (rng.next() < 0.5 ? 1 : n - 1)) % n;
  else {
    const far: number[] = [];
    for (let k = 0; k < n; k++) if (k !== i && !adjacent(n, i, k)) far.push(k);
    j = rng.pick(far);
  }
  const options: PolyTerm[] = quad ? ['adjacent', 'opposite'] : ['adjacent', 'not-adjacent'];
  return {
    ask: 'sides-relation',
    vertices,
    sides: rng.next() < 0.5 ? [i, j] : [j, i],
    parts: [{ kind: 'tile', key: 'relation', options: options.map(term), answer: isAdjacent ? 0 : 1 }],
  };
}

const IS_DIAGONAL: Record<SegmentKind, boolean> = {
  'diag-in': true, 'diag-out': true, side: false, 'vertex-to-side': false, 'side-to-side': false, curved: false,
};
const VERDICT: PolyTerm[] = ['diagonal', 'not-diagonal'];
const REASONS: PolyTerm[] = ['reason-side', 'reason-not-vertex', 'reason-not-straight'];
/** The one reason that is right for each non-diagonal kind (each fails exactly one clause of the definition). */
const REASON_OF: Partial<Record<SegmentKind, PolyTerm>> = {
  side: 'reason-side', 'vertex-to-side': 'reason-not-vertex', 'side-to-side': 'reason-not-vertex', curved: 'reason-not-straight',
};

function segmentCandidates(vs: readonly GridPoint[], kind: SegmentKind): [GridPoint, GridPoint][] {
  const n = vs.length;
  const out: [GridPoint, GridPoint][] = [];
  switch (kind) {
    case 'diag-in':
    case 'curved':
    case 'diag-out':
      for (const d of diagonalsWithClass(vs)) {
        if (d.cls === (kind === 'diag-out' ? 'out' : 'in')) out.push([at(vs, d.pair[0]), at(vs, d.pair[1])]);
      }
      break;
    case 'side':
      for (let i = 0; i < n; i++) out.push([at(vs, i), at(vs, i + 1)]);
      break;
    case 'vertex-to-side':
      for (let k = 0; k < n; k++) {
        const m = sideMidpoint(vs, k);
        for (let i = 0; i < n; i++) {
          if (i === k || i === (k + 1) % n) continue;
          if (classifySegment(vs, at(vs, i), m) === 'in') out.push([at(vs, i), m]);
        }
      }
      break;
    case 'side-to-side':
      for (let k = 0; k < n; k++) for (let k2 = k + 1; k2 < n; k2++) {
        const a = sideMidpoint(vs, k), b = sideMidpoint(vs, k2);
        if (classifySegment(vs, a, b) === 'in') out.push([a, b]);
      }
      break;
  }
  return out;
}

function genIsDiagonal(rng: Rng, p: Extract<PolyLevelParams, { ask: 'is-diagonal' }>): Body {
  const kind = weighted(rng, p.kinds);
  for (let tries = 0; tries < 100; tries++) {
    const concave = kind === 'diag-out' || rng.next() < p.concaveShare;
    const needsDiagonal = kind === 'diag-in' || kind === 'diag-out' || kind === 'curved';
    // vertices ×2 so that side midpoints are grid points (the same scale for every kind: it leaks nothing)
    const vertices = variantOf(pickTemplate(rng, needsDiagonal || concave ? 4 : 3, 8, !concave), rng, 2);
    const cands = segmentCandidates(vertices, kind);
    if (cands.length === 0) continue;
    const [a, b] = rng.pick(cands);
    const [from, to] = kind !== 'vertex-to-side' && rng.next() < 0.5 ? [b, a] : [a, b];
    const parts: MathPart[] = [{ kind: 'tile', key: 'verdict', options: VERDICT.map(term), answer: IS_DIAGONAL[kind] ? 0 : 1 }];
    const reason = REASON_OF[kind];
    if (reason) parts.push({ kind: 'tile', key: 'reason', options: REASONS.map(term), answer: REASONS.indexOf(reason) });
    return { ask: 'is-diagonal', vertices, segment: { from, to, kind }, parts };
  }
  throw new Error(`genPoly: no ${kind} segment found`);   // unreachable: every template has every kind (tests)
}

function genNoDiagonal(rng: Rng): Body {
  const odd = rng.next() < 0.6;
  const triangles = templatesWhere(3, 3).filter((t) => (t.odd ?? false) === odd);
  const tri = rng.pick(triangles);
  const trap = rng.pick(templatesWhere(4, 4).filter((t) => t.odd));
  const others = rng.shuffle(templatesWhere(4, 8).filter((t) => t.id !== trap.id)).slice(0, 2);
  const shapes = rng.shuffle([tri, trap, ...others]);
  return {
    ask: 'no-diagonal',
    vertices: [],
    shapes: shapes.map((t) => variantOf(t, rng)),
    parts: [{ kind: 'shape', key: 'no-diagonal', answer: shapes.indexOf(tri) }],
  };
}

function genDiagonalsFrom(rng: Rng, p: Extract<PolyLevelParams, { ask: 'diagonals-from' }>): Body {
  const concave = rng.next() < p.concaveShare;
  const vertices = variantOf(pickTemplate(rng, p.n[0], p.n[1], !concave), rng);
  const n = vertices.length;
  let marks = vertices.map((_, i) => i);
  if (concave) {
    // a concave item marks a vertex with a diagonal outside: the one the child must not miss (missed-outside)
    const withOut = marks.filter((i) => marks.some((j) => j !== i && !adjacent(n, i, j) && classifyDiagonal(vertices, i, j) === 'out'));
    if (withOut.length > 0) marks = withOut;
  }
  const marked = rng.pick(marks);
  const answer = vertices.map((_, j) => j).filter((j) => j !== marked && !adjacent(n, marked, j));
  return {
    ask: 'diagonals-from',
    vertices,
    marked,
    parts: [
      { kind: 'vertex-set', key: 'targets', answer },
      { kind: 'number', key: 'count', answer: n - 3 },
    ],
  };
}

function genRule(rng: Rng, p: Extract<PolyLevelParams, { ask: 'rule' }>): Body {
  if (rng.next() < p.reverseShare) {
    const k = rng.int(p.k[0], p.k[1]);
    const opts = rng.shuffle([3, 2, 1]);
    return {
      ask: 'rule',
      vertices: [],
      given: { k },
      parts: [
        { kind: 'tile', key: 'exercise', options: opts.map((d) => ({ math: `${k} + ${d}` })), answer: opts.indexOf(3) },
        { kind: 'number', key: 'sides', answer: k + 3 },
      ],
    };
  }
  const n = rng.int(p.n[0], p.n[1]);
  const opts = rng.shuffle([3, 2, 1]);
  return {
    ask: 'rule',
    vertices: [],
    given: { n },
    parts: [
      { kind: 'tile', key: 'exercise', options: opts.map((d) => ({ math: `${n} ${MINUS} ${d}` })), answer: opts.indexOf(3) },
      { kind: 'number', key: 'count', answer: n - 3 },
    ],
  };
}

/** The inside diagonals that split the polygon into a p-gon and a q-gon. */
export function splitPairs(vs: readonly GridPoint[], split: readonly [number, number]): [number, number][] {
  const n = vs.length;
  const want = [...split].sort((a, b) => a - b).join();
  return diagonalsWithClass(vs)
    .filter((d) => d.cls === 'in' && [d.pair[1] - d.pair[0] + 1, n - (d.pair[1] - d.pair[0]) + 1].sort((a, b) => a - b).join() === want)
    .map((d) => d.pair);
}

function genSplit(rng: Rng, p: Extract<PolyLevelParams, { ask: 'split' }>): Body {
  for (let tries = 0; tries < 100; tries++) {
    const [a, b] = rng.pick(p.splits);
    const split = sortPair(a, b);
    const n = split[0] + split[1] - 2;
    const concave = rng.next() < p.concaveShare && templatesWhere(n, n, false).length > 0;
    const vertices = variantOf(pickTemplate(rng, n, n, !concave), rng);
    const valid = splitPairs(vertices, split);
    if (valid.length === 0) continue;
    return { ask: 'split', vertices, split, parts: [{ kind: 'vertex-pair', key: 'split', valid }] };
  }
  throw new Error('genPoly: no split found');   // unreachable: every convex polygon has every split
}

function genConvex(rng: Rng, p: Extract<PolyLevelParams, { ask: 'convex' }>): Body {
  const concave = rng.next() < p.concaveShare;
  const vertices = variantOf(pickTemplate(rng, p.n[0], p.n[1], !concave), rng);
  return {
    ask: 'convex',
    vertices,
    parts: [{ kind: 'tile', key: 'outside', options: (['yes', 'no'] as PolyTerm[]).map(term), answer: concave ? 0 : 1 }],
  };
}

// ───────────────────────── poly.9: quadrilaterals from their diagonals ─────────────────────────

const QUADS: QuadName[] = ['square', 'rectangle', 'rhombus', 'parallelogram', 'kite'];
/** Inclusive definitions: the names that are also true for the most specific one (pedagogy §3.2 table). */
export const QUAD_ALSO_TRUE: Readonly<Record<QuadName, readonly QuadName[]>> = {
  square: ['rectangle', 'rhombus', 'parallelogram', 'kite'],
  rectangle: ['parallelogram'],
  rhombus: ['parallelogram', 'kite'],
  parallelogram: [],
  kite: [],
};

type V = [number, number];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1];
const len2 = (a: V): number => dot(a, a);
const rot90 = (a: V): V => [-a[1], a[0]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k];

/** Primitive directions for the perpendicular classes (square, rhombus, kite). */
const DIRS: V[] = [[1, 0], [1, 1], [2, 1], [1, 2], [1, -1], [2, -1], [1, -2], [3, 1]];
/** The acute angle between the lines is in [35°, 65°] (cos² in [0.18, 0.67], inside [cos² 65°, cos² 35°]). */
export function angleOk(u: V, v: V): boolean {
  const d2 = dot(u, v) ** 2, ll = len2(u) * len2(v);
  return 100 * d2 >= 18 * ll && 100 * d2 <= 67 * ll;
}
/** Small integer vectors, for the non-perpendicular classes. */
const VECS: V[] = [];
for (let x = -7; x <= 7; x++) for (let y = 0; y <= 7; y++) if ((y > 0 || x > 0) && x * x + y * y >= 5) VECS.push([x, y]);
/** rectangle: equal half-diagonals, a visible angle. */
const RECT_PAIRS: [V, V][] = [];
/** parallelogram: unequal (length ratio ≥ 1.4, i.e. squared ratio ≥ 1.96), a visible angle, short enough. */
const PARA_PAIRS: [V, V][] = [];
for (const u of VECS) for (const v of VECS) {
  if (!angleOk(u, v)) continue;
  if (len2(u) === len2(v) && len2(u) <= 50) RECT_PAIRS.push([u, v]);
  const lo = Math.min(len2(u), len2(v)), hi = Math.max(len2(u), len2(v));
  if (100 * hi >= 196 * lo && hi <= 45) PARA_PAIRS.push([u, v]);
}

/** Half-diagonal multipliers for unequal (≥ 1.4) and for "not bisected" (the parts ≥ 2 : 1, so O is ≥ 1/6 off the middle). */
const UNEQUAL: [number, number][] = [[1, 2], [2, 3], [1, 3], [3, 5], [2, 5]];
const OFF_CENTRE: [number, number][] = [[1, 2], [1, 3], [2, 5], [1, 4], [2, 4]];

function genQuadName(rng: Rng, marks: boolean): Body {
  const cls = rng.pick(QUADS);
  // the crossing point is the origin; d1 = P1P3 along u, d2 = P2P4 along v
  let p1: V, p3: V, p2: V, p4: V;
  switch (cls) {
    case 'square': case 'rhombus': {
      let dir = rng.pick(DIRS);
      const [s, t] = cls === 'square' ? (() => { const k = len2(dir) > 2 ? 1 : rng.int(1, 2); return [k, k]; })()
        : ((): [number, number] => { const pr = rng.pick(UNEQUAL); return rng.next() < 0.5 ? pr : [pr[1], pr[0]]; })();
      if (cls === 'rhombus' && len2(dir) > 2) dir = rng.pick(DIRS.slice(0, 2));   // keep the picture small
      const u = mul(dir, s), v = mul(rot90(dir), t);
      p1 = u; p3 = mul(u, -1); p2 = v; p4 = mul(v, -1);
      break;
    }
    case 'rectangle': case 'parallelogram': {
      const [u, v] = rng.pick(cls === 'rectangle' ? RECT_PAIRS : PARA_PAIRS);
      p1 = u; p3 = mul(u, -1); p2 = v; p4 = mul(v, -1);
      break;
    }
    case 'kite': {
      const dir = rng.pick(DIRS.slice(0, 4));
      const [a, b] = ((): [number, number] => { const pr = rng.pick(OFF_CENTRE); return rng.next() < 0.5 ? pr : [pr[1], pr[0]]; })();
      const c = rng.int(1, 2);
      p1 = mul(dir, a); p3 = mul(dir, -b); p2 = mul(rot90(dir), c); p4 = mul(rot90(dir), -c);
      break;
    }
  }
  const quad = transform([p1, p2, p3, p4], rng.int(0, 3), rng.next() < 0.5, 0);
  const [q1, q2, q3, q4] = quad as [GridPoint, GridPoint, GridPoint, GridPoint];
  const options = rng.shuffle(QUADS);
  const alsoTrue = QUAD_ALSO_TRUE[cls].map((x) => options.indexOf(x)).sort((a, b) => a - b);
  return {
    ask: 'quad-name',
    vertices: quad,
    diagonals: { d1: [q1, q3], d2: [q2, q4], marks },
    parts: [{ kind: 'tile', key: 'name', options: options.map(term), answer: options.indexOf(cls), ...(alsoTrue.length ? { alsoTrue } : {}) }],
  };
}

// ───────────────────────── checks ─────────────────────────

const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);

/** The LTR display of a part's answer: numbers only (tiles, vertices and shapes are shown by the game itself). */
function partExpected(part: MathPart): string {
  return part.kind === 'number' ? String(part.answer) : '';
}
function specExpected(spec: PolySpec): string {
  return spec.parts.map(partExpected).filter((s) => s !== '').join(' ');
}

/** The value of a math tile 'a − b' / 'a + b' (the rule exercise tiles). */
function tileValue(tile: MathTile | undefined): number | null {
  if (!tile || !('math' in tile)) return null;
  const m = /^(\d+) ([+−]) (\d+)$/.exec(tile.math);
  if (!m) return null;
  return m[2] === '+' ? Number(m[1]) + Number(m[3]) : Number(m[1]) - Number(m[3]);
}

/** The misconception of a wrong count of diagonals from one vertex (forward) or of sides (reverse). */
function countMisconception(spec: PolySpec, key: string, value: number): Misconception {
  if (key === 'sides' && spec.ask === 'rule' && spec.given?.k !== undefined) {
    const k = spec.given.k;
    if (value === k + 1) return 'counted-all-others';
    if (value === k + 2) return 'excluded-one-neighbour';
    if (k >= 4 && value === k - 3) return 'subtracted-instead';
    return 'other';
  }
  if (key === 'count') {
    const n = spec.ask === 'rule' ? spec.given?.n : spec.vertices.length;
    if (n === undefined) return 'other';
    if (value === n - 1) return 'counted-all-others';
    if (value === n - 2) return 'excluded-one-neighbour';
    if (value === n) return 'counted-all';
  }
  return 'other';
}

function tileMisconception(spec: PolySpec, part: Extract<MathPart, { kind: 'tile' }>, value: number): Misconception {
  const picked = part.options[value];
  const t = termOf(picked);
  switch (spec.ask) {
    case 'count-name':
      return part.key === 'name' && !isConvex(spec.vertices) && (t === 'rectangle' || t === 'square' || t === 'trapezoid' || t === 'triangle')
        ? 'named-by-look' : 'other';
    case 'is-diagonal': {
      const kind = spec.segment?.kind;
      if (part.key !== 'verdict' || !kind) return 'other';
      if (t === 'not-diagonal') return kind === 'diag-out' ? 'outside-not-diagonal' : 'other';
      if (kind === 'side') return 'side-is-diagonal';
      if (kind === 'vertex-to-side' || kind === 'side-to-side') return 'not-vertex-is-diagonal';
      if (kind === 'curved') return 'curve-is-diagonal';
      return 'other';
    }
    case 'rule': {
      const v = tileValue(picked);
      if (v === null) return 'other';
      return countMisconception(spec, spec.given?.k !== undefined ? 'sides' : 'count', v);
    }
    case 'quad-name':
      return termOf(part.options[part.answer]) === 'rectangle' && (t === 'square' || t === 'rhombus') ? 'rectangle-perpendicular' : 'other';
    default:
      return 'other';
  }
}

function vertexSetMisconception(spec: PolySpec, part: Extract<MathPart, { kind: 'vertex-set' }>, set: Set<number>): Misconception {
  const n = spec.vertices.length;
  const m = spec.marked;
  if (m === undefined) return 'other';
  if ([...set].some((v) => v !== m && adjacent(n, m, v))) return 'drew-side';
  const answer = new Set(part.answer);
  if ([...set].some((v) => !answer.has(v))) return 'other';
  const missing = part.answer.filter((v) => !set.has(v));
  if (missing.length > 0 && missing.every((v) => classifyDiagonal(spec.vertices, m, v) === 'out')) return 'missed-outside';
  return 'other';
}

function pairMisconception(spec: PolySpec, a: number, b: number): Misconception {
  const n = spec.vertices.length;
  if (adjacent(n, a, b)) return 'drew-side';
  return classifyDiagonal(spec.vertices, a, b) === 'out' ? 'outside-cannot-split' : 'wrong-split';
}

const samePair = (x: readonly [number, number], a: number, b: number): boolean =>
  (x[0] === a && x[1] === b) || (x[0] === b && x[1] === a);

/** The live check of part `index` (MathRegistry.checkPart). A nudge uses no try. */
export function checkPolyPart(spec: PolySpec, index: number, value: PartValue): MathCheck {
  const part = spec.parts[index];
  const expected = part ? partExpected(part) : specExpected(spec);
  const wrong = (misconception: Misconception = 'other'): MathCheck => ({ verdict: 'wrong', expected, misconception });
  if (!part || value === null || value === undefined) return wrong();
  switch (part.kind) {
    case 'number':
      if (!isInt(value)) return wrong();
      return value === part.answer ? { verdict: 'correct' } : wrong(countMisconception(spec, part.key, value));
    case 'tile':
      if (!isInt(value) || value < 0 || value >= part.options.length) return wrong();
      if (value === part.answer) return { verdict: 'correct' };
      if (part.alsoTrue?.includes(value)) return { verdict: 'nudge', reason: 'want-precise' };
      return wrong(tileMisconception(spec, part, value));
    case 'shape':
      if (!isInt(value)) return wrong();
      return value === part.answer ? { verdict: 'correct' } : wrong();
    case 'vertex-set': {
      if (!Array.isArray(value) || !value.every((v) => isInt(v) && v >= 0 && v < spec.vertices.length)) return wrong();
      const set = new Set(value);
      if (set.size === part.answer.length && part.answer.every((v) => set.has(v))) return { verdict: 'correct' };
      return wrong(vertexSetMisconception(spec, part, set));
    }
    case 'vertex-pair':
    case 'side-pair': {
      if (!Array.isArray(value) || value.length !== 2) return wrong();
      const [a, b] = value;
      const n = spec.vertices.length;
      if (!isInt(a) || !isInt(b) || a < 0 || b < 0 || a >= n || b >= n || a === b) return wrong();
      if (part.valid.some((x) => samePair(x, a, b))) return { verdict: 'correct' };
      return part.kind === 'vertex-pair' && spec.ask === 'split' ? wrong(pairMisconception(spec, a, b)) : wrong();
    }
  }
}

/**
 * The whole exercise: every part in order. The first wrong part decides (with its misconception); otherwise a
 * nudge (a true but less precise name) if any; otherwise correct. A missing part is wrong.
 */
export function checkPoly(spec: PolySpec, a: MathAnswer): MathCheck {
  const expected = specExpected(spec);
  if (a.game !== 'poly' || !Array.isArray((a as { parts?: unknown }).parts)) return { verdict: 'wrong', expected, misconception: 'other' };
  let nudge: MathCheck | null = null;
  for (let i = 0; i < spec.parts.length; i++) {
    const r = checkPolyPart(spec, i, a.parts[i] ?? null);
    if (r.verdict === 'wrong') return { ...r, expected };
    if (r.verdict === 'nudge' && !nudge) nudge = r;
  }
  return nudge ?? { verdict: 'correct' };
}

/** The parts' expected values for the test hooks' tap sequences (one PartValue per part). */
export function polySolution(spec: PolySpec): PartValue[] {
  return spec.parts.map((p: MathPart): PartValue => {
    switch (p.kind) {
      case 'number': case 'tile': case 'shape': return p.answer;
      case 'vertex-set': return [...p.answer];
      case 'vertex-pair': case 'side-pair': return p.valid[0] ?? null;
    }
  });
}
