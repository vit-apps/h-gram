/**
 * מקדש הקרניים: the poly math game (`poly` specs, poly.1–9; phase 2, plan 2026-12-23 §B and §A.3).
 *
 * A polygon is a temple floor with a glowing crystal on every corner. The child taps crystals and sides, and a
 * beam of light fires between two crystals or fizzles against a wall. When the floor is solved it splits into
 * glowing triangles (diagonals-from) or two coloured halves (split). Every exercise is a list of parts (spec.parts)
 * that are opened one at a time, and each part is judged on its own by ctx.math.checkPart:
 *
 *   number      the shared digit keypad fills the box (sides, vertices, number of diagonals)
 *   tile        big answer tiles (a polygon name, a verdict, a reason, yes or no, an exercise like 20 − 3)
 *   shape       one of four small floors (which one has no diagonal?)
 *   vertex-set  tap every crystal the lit crystal reaches; a second tap takes a beam back. The set is judged by
 *               itself when the last right beam is fired (the floor splits), or by the "no more" button when the
 *               child stops early, or at once when a tapped crystal is not in the answer (a wall: the beam fizzles)
 *   vertex-pair tap two crystals: the beam between them splits the floor (any valid pair is right)
 *   side-pair   tap two sides (two adjacent sides)
 *
 * One try: the first wrong part ends the exercise as a miss (partResults shows how far the child got). A right
 * value in a less precise form (a quadrilateral named מלבן when it is a square) is a nudge: no try is used, the
 * tile greys out and the child picks again. The right/wrong verdict always comes from ctx.math.checkPart; this
 * file reads the spec's answer only to decide what a tap looks like (a beam or a fizzle) and what to show after
 * a miss, never to decide the verdict.
 *
 * Testids (buttons unless noted; the root is dir="ltr", the Hebrew texts are dir="rtl"):
 *   mx-poly            the root (div); data-ask, data-item, data-part (the open part), data-result after the end
 *   poly-board         the floor with the crystals (div; not drawn for "rule" and "no-diagonal")
 *   poly-floor         the floor polygon (svg); data-split once it has split
 *   poly-v-<i>         crystal i = vertex i of spec.vertices (a button when the exercise taps crystals, else a span);
 *                      data-state = idle | marked | pick | lit | wall | glow; data-x, data-y = percent of the board
 *   poly-side-<i>      side i (vertex i to i + 1) of a side-pair exercise; data-state = idle | pick | right | wrong
 *   poly-seg           the dashed segment of "is it a diagonal?" (svg g); data-state = idle | fire | fizzle
 *   poly-done          "no more beams" (vertex-set); disabled until a beam is fired
 *   poly-shape-<i>     the i-th floor of "which has no diagonal?"; data-state = idle | right | wrong
 *   poly-tile-<k>      the k-th option of the open tile part; data-state = idle | right | wrong | almost
 *   poly-num           the number box of the open number part (div); poly-tablet the "rule" tablet (div)
 *   poly-question      the question of the open part (div); poly-note the one line under it (div, role=status)
 * SVG marks for tests: [data-beam], [data-half], [data-tri], [data-seg], [data-diagonal], [data-mark].
 * Never a focusable input; every button has tabindex -1 (taps only); the keypad is the host's.
 */
import type { GridPoint, MathPart, MathTile, Misconception, NudgeReason, PartValue, PolySpec, SfxName } from '../../../core/types';
import { MATH_POLY as T } from '../../../i18n/math/poly';
import { burstFrom, PARTICLE_PALETTES } from '../../components/feedback';
import { h } from '../../dom';
import type { Child } from '../../dom';
import { keypadTestid } from './game-api';
import type { KeypadKey, MathGameFactory, MathGameMeta, MathGameUi, MathTap } from './game-api';
import './poly.css';

// ───────────────────────── layout constants (the CSS mirrors them) ─────────────────────────

/** The board's own coordinate system. The CSS keeps this aspect ratio, so one layout fits every phone. */
export const POLY_BOARD = { w: 340, h: 220, pad: 30 } as const;
/** Pixel sizes the layout test and poly.css agree on (poly.css: --poly-h, .poly-v, .poly-tile). */
export const POLY_VIEW = {
  /** Tap targets: crystals, sides, tiles. */
  hit: 48,
  /** Crystals closer than this (on a 360 px phone) overlap their hit areas too much. */
  minGap: 40,
  tile: 52,
  gap: 6,
  question: 26,
  numberBox: 56,
  note: 22,
  /** The host's top bar, instruction and the slim scene strip at their smallest. */
  chrome: 190,
  /** The shared two-row keypad. */
  keypad: 124,
} as const;

/** The board's size in px for a viewport: min(width, 30dvh clamped to 140..220 px, × aspect), as poly.css does. */
export function boardPixels(vw: number, vh: number): { w: number; h: number } {
  const hMax = Math.min(220, Math.max(140, vh * 0.3));
  const w = Math.min(vw - 12, (hMax * POLY_BOARD.w) / POLY_BOARD.h);
  return { w, h: (w * POLY_BOARD.h) / POLY_BOARD.w };
}

// ───────────────────────── geometry (pure) ─────────────────────────

type Pt = [number, number];
export interface Frame { map(p: readonly [number, number]): Pt; scale: number }
interface Board { readonly w: number; readonly h: number; readonly pad: number }

/** Fit points into a board: uniform scale, centred, y up as on paper. */
export function frameFor(points: readonly (readonly [number, number])[], board: Board = POLY_BOARD): Frame {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const bw = Math.max(1, maxX - minX), bh = Math.max(1, maxY - minY);
  const scale = Math.min((board.w - 2 * board.pad) / bw, (board.h - 2 * board.pad) / bh);
  const ox = (board.w - bw * scale) / 2, oy = (board.h - bh * scale) / 2;
  return { scale, map: (p) => [ox + (p[0] - minX) * scale, oy + (maxY - p[1]) * scale] };
}

const crossOf = (o: readonly number[], a: readonly number[], b: readonly number[]): number =>
  (a[0]! - o[0]!) * (b[1]! - o[1]!) - (a[1]! - o[1]!) * (b[0]! - o[0]!);
const wrap = (n: number, i: number): number => ((i % n) + n) % n;

/** 2 × the signed area (> 0 counter-clockwise). */
function area2(vs: readonly GridPoint[]): number {
  let s = 0;
  for (let i = 0; i < vs.length; i += 1) {
    const a = vs[i]!, b = vs[(i + 1) % vs.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s;
}

/** The corners that turn against the polygon's direction (the ones that point inwards): empty for a convex polygon. */
export function reflexIndices(vs: readonly GridPoint[]): number[] {
  const sign = Math.sign(area2(vs));
  const out: number[] = [];
  for (let i = 0; i < vs.length; i += 1) {
    const c = crossOf(vs[wrap(vs.length, i - 1)]!, vs[i]!, vs[wrap(vs.length, i + 1)]!);
    if (Math.sign(c) === -sign) out.push(i);
  }
  return out;
}
export const isConvexPts = (vs: readonly GridPoint[]): boolean => vs.length >= 3 && reflexIndices(vs).length === 0;

/** The n - 2 triangles of a fan from vertex m: (m, m + j, m + j + 1). */
export function fanTriangles(n: number, m: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let j = 1; j <= n - 2; j += 1) out.push([m, wrap(n, m + j), wrap(n, m + j + 1)]);
  return out;
}

/** The two polygons a diagonal a–b makes: a..b and b..a (vertex indices, both end at the beam's ends). */
export function splitHalves(n: number, a: number, b: number): [number[], number[]] {
  const lo = Math.min(a, b), hi = Math.max(a, b);
  const one: number[] = [];
  for (let i = lo; i <= hi; i += 1) one.push(i);
  const two: number[] = [];
  for (let i = hi; i <= lo + n; i += 1) two.push(i % n);
  return [one, two];
}

export interface DiagonalFacts { bisect1: boolean; bisect2: boolean; equal: boolean; perpendicular: boolean }

/** What the two diagonals of a quadrilateral tell, on exact integers: who bisects whom, equal length, right angle. */
export function diagonalFacts(d1: readonly [GridPoint, GridPoint], d2: readonly [GridPoint, GridPoint]): DiagonalFacts {
  const [a, c] = d1, [b, d] = d2;
  const u: Pt = [c[0] - a[0], c[1] - a[1]];
  const v: Pt = [d[0] - b[0], d[1] - b[1]];
  const den = u[0] * v[1] - u[1] * v[0];
  const ab: Pt = [b[0] - a[0], b[1] - a[1]];
  // the crossing point is a + t u = b + s v
  const tn = ab[0] * v[1] - ab[1] * v[0];
  const sn = ab[0] * u[1] - ab[1] * u[0];
  return {
    bisect1: den !== 0 && 2 * tn === den,
    bisect2: den !== 0 && 2 * sn === den,
    equal: u[0] * u[0] + u[1] * u[1] === v[0] * v[0] + v[1] * v[1],
    perpendicular: u[0] * v[0] + u[1] * v[1] === 0,
  };
}

/** Where two diagonals cross (floats, for drawing only). */
function crossing(d1: readonly [Pt, Pt], d2: readonly [Pt, Pt]): Pt {
  const [a, c] = d1, [b, d] = d2;
  const u: Pt = [c[0] - a[0], c[1] - a[1]], v: Pt = [d[0] - b[0], d[1] - b[1]];
  const den = u[0] * v[1] - u[1] * v[0] || 1;
  const t = ((b[0] - a[0]) * v[1] - (b[1] - a[1]) * v[0]) / den;
  return [a[0] + t * u[0], a[1] + t * u[1]];
}

// ───────────────────────── svg strings ─────────────────────────

const r1 = (x: number): string => String(Math.round(x * 10) / 10);
const P = (p: Pt): string => `${r1(p[0])},${r1(p[1])}`;
type Attr = string | number | undefined;
const attrs = (o: Record<string, Attr>): string =>
  Object.entries(o).filter((e) => e[1] !== undefined).map(([k, v]) => `${k}="${String(v)}"`).join(' ');
const tag = (name: string, o: Record<string, Attr>): string => `<${name} ${attrs(o)}/>`;
const segLine = (a: Pt, b: Pt, o: Record<string, Attr>): string => tag('line', { x1: r1(a[0]), y1: r1(a[1]), x2: r1(b[0]), y2: r1(b[1]), ...o });
const polygonOf = (pts: readonly Pt[], ids: readonly number[], o: Record<string, Attr>): string =>
  tag('polygon', { points: ids.map((i) => P(pts[i]!)).join(' '), ...o });

/** A wavy line between two points (an S curve): "this is not a straight segment". */
function wavePath(a: Pt, b: Pt): string {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const off = Math.min(26, len * 0.22);
  const c1: Pt = [a[0] + dx / 3 + nx * off, a[1] + dy / 3 + ny * off];
  const c2: Pt = [a[0] + (2 * dx) / 3 - nx * off, a[1] + (2 * dy) / 3 - ny * off];
  return `M${P(a)} C${P(c1)} ${P(c2)} ${P(b)}`;
}

/** A small floor of a "which has no diagonal?" shape. */
const SHAPE_BOARD: Board = { w: 140, h: 100, pad: 14 };
function shapeSvg(shape: readonly GridPoint[]): string {
  const f = frameFor(shape, SHAPE_BOARD);
  const pts = shape.map((p) => f.map(p));
  const ids = pts.map((_, i) => i);
  return `<svg class="poly-svg poly-svg-mini" viewBox="0 0 ${SHAPE_BOARD.w} ${SHAPE_BOARD.h}" aria-hidden="true" focusable="false">`
    + polygonOf(pts, ids, { class: 'poly-floor' })
    + polygonOf(pts, ids, { class: 'poly-wall', fill: 'none' })
    + pts.map((p) => tag('circle', { class: 'poly-dot', cx: r1(p[0]), cy: r1(p[1]), r: 4.5 })).join('')
    + '</svg>';
}

/** The picture of the "rule" tablet: a regular polygon with its crystals (decoration only). */
function ruleSvg(n: number): string {
  const count = Math.max(3, Math.min(24, n));
  const cx = 70, cy = 62, rad = 52;
  const pts: Pt[] = [];
  for (let i = 0; i < count; i += 1) {
    const ang = -Math.PI / 2 + (2 * Math.PI * i) / count;
    pts.push([cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)]);
  }
  return '<svg class="poly-svg poly-svg-rule" viewBox="0 0 140 124" aria-hidden="true" focusable="false">'
    + polygonOf(pts, pts.map((_, i) => i), { class: 'poly-floor' })
    + polygonOf(pts, pts.map((_, i) => i), { class: 'poly-wall', fill: 'none' })
    + pts.map((p) => tag('circle', { class: 'poly-dot', cx: r1(p[0]), cy: r1(p[1]), r: count > 12 ? 3 : 4.5 })).join('')
    + '</svg>';
}

// ───────────────────────── host texts ─────────────────────────

const MAX_DIGITS = 3;
const termName = (t: MathTile | undefined): string =>
  !t ? '' : 'math' in t ? t.math : T.terms[t.term] ?? T.termFallback;

/** The right answer of one part, as text (digits, or the Hebrew name); '' when the part has no short text. */
function partText(part: MathPart, spec: PolySpec): string {
  switch (part.kind) {
    case 'number': return String(part.answer);
    case 'tile': return termName(part.options[part.answer]);
    case 'shape': return T.terms.triangle ?? '';
    case 'vertex-set': return String(part.answer.length);
    case 'vertex-pair': return spec.split ? T.splitResult(spec.split[0], spec.split[1]) : '';
    case 'side-pair': return T.expected.adjacentSides;
  }
}

/** The right answer of the whole exercise (the host shows it after a timeout). */
function expectedOf(spec: PolySpec): string {
  switch (spec.ask) {
    case 'count-name': return `${spec.vertices.length} ${partText(spec.parts[2] as MathPart, spec)}`;
    case 'diagonals-from': return partText(spec.parts[1] ?? (spec.parts[0] as MathPart), spec);
    case 'rule': return partText(spec.parts[1] as MathPart, spec);
    case 'is-diagonal': return spec.parts.map((p) => partText(p, spec)).join(': ');
    default: return spec.parts.map((p) => partText(p, spec)).filter((s) => s !== '').join(' ');
  }
}

function promptOf(spec: PolySpec): string {
  if (spec.ask === 'split' && spec.split) return T.splitPrompt(spec.vertices.length, spec.split[0], spec.split[1]);
  if (spec.ask === 'sides-relation') return spec.parts[0]?.kind === 'side-pair' ? T.prompts['sides-tap'] : T.prompts['sides-relation'];
  return T.prompts[spec.ask as keyof typeof T.prompts] ?? T.prompt;
}

/** Host texts (prompt, the right answer after a miss, scene strip). */
export const polyMeta: MathGameMeta<'poly'> = {
  prompt: promptOf,
  expected: expectedOf,
  scene: 'temple',
};

// ───────────────────────── the game ─────────────────────────

type VState = 'idle' | 'marked' | 'pick' | 'lit' | 'wall' | 'glow';
type BeamKind = 'fire' | 'fizzle' | 'reveal';
interface Beam { a: number; b: number; kind: BeamKind; fresh: boolean }

export const createPolyGame: MathGameFactory<'poly'> = (env, spec: PolySpec): MathGameUi => {
  const { ctx } = env;
  const parts = spec.parts;
  const n = spec.vertices.length;
  const hasBoard = n >= 3 && spec.ask !== 'rule';
  const tapsCrystals = parts.some((p) => p.kind === 'vertex-set' || p.kind === 'vertex-pair');
  const tapsSides = parts.some((p) => p.kind === 'side-pair');

  // the picture: every point the board shows goes into one frame
  const framePoints: GridPoint[] = [...spec.vertices];
  if (spec.segment) framePoints.push(spec.segment.from, spec.segment.to);
  const frame = hasBoard ? frameFor(framePoints) : null;
  const pts: Pt[] = frame ? spec.vertices.map((p) => frame.map(p)) : [];
  const toPct = (p: Pt): Pt => [(p[0] / POLY_BOARD.w) * 100, (p[1] / POLY_BOARD.h) * 100];

  // ── state ──
  let idx = 0;                                  // the open part
  const results: boolean[] = parts.map(() => false);
  let typed = '';
  let done = false;
  let disposed = false;
  let set = new Set<number>();                  // vertex-set: crystals with a beam
  let pickV: number | null = null;              // vertex-pair: the first crystal
  let pickS: number | null = null;              // side-pair: the first side
  let wallV: number | null = null;
  let glowV = new Set<number>();
  let litV = new Set<number>();
  let beams: Beam[] = [];
  let tris: [number, number, number][] = [];
  let halves: [number[], number[]] | null = null;
  let floorSplit = false;
  let floorLit = false;
  let sidesLit = false;
  let sideTone = new Map<number, 'pick' | 'right' | 'wrong'>();
  let segState: 'idle' | 'fire' | 'fizzle' = 'idle';
  let diagonalsLit = false;

  const part = (): MathPart | undefined => parts[idx];
  const sfx = (name: SfxName): void => { ctx.audio.sfx(name); };

  // ── DOM: the board ──
  const svgHost = h('div', { class: 'poly-svgs', 'aria-hidden': 'true' });
  const crystals: HTMLElement[] = [];
  const sideBtns: HTMLElement[] = [];
  const board = h('div', { class: 'poly-board', testid: 'poly-board', role: 'group', 'aria-label': T.boardAria, 'data-state': 'idle' }, svgHost);

  if (hasBoard) {
    const interactiveCrystals = tapsCrystals;
    for (let i = 0; i < n; i += 1) {
      const [px, py] = toPct(pts[i]!);
      const isMarked = spec.marked === i && spec.ask === 'diagonals-from';
      const live = interactiveCrystals && !isMarked;
      const gem = h('i', { class: 'poly-gem', 'aria-hidden': 'true' });
      const el = h(live ? 'button' : 'span', {
        ...(live ? { type: 'button', tabindex: '-1', onclick: () => tapCrystal(i) } : {}),
        class: 'poly-v',
        testid: `poly-v-${i}`,
        'data-state': isMarked ? 'marked' : 'idle',
        'data-x': r1(px),
        'data-y': r1(py),
        style: { '--x': r1(px), '--y': r1(py) },
        'aria-label': isMarked ? T.crystalMarkedAria(i) : T.crystalAria(i),
        ...(live ? {} : { role: 'img' }),
      }, gem);
      crystals.push(el);
      board.appendChild(el);
    }
    if (tapsSides) {
      for (let i = 0; i < n; i += 1) {
        const a = pts[i]!, b = pts[(i + 1) % n]!;
        const [px, py] = toPct([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
        const el = h('button', {
          type: 'button', tabindex: '-1', class: 'poly-side', testid: `poly-side-${i}`, 'data-state': 'idle',
          style: { '--x': r1(px), '--y': r1(py) }, 'aria-label': T.sideAria(i), onclick: () => tapSide(i),
        }, h('i', { class: 'poly-knot', 'aria-hidden': 'true' }));
        sideBtns.push(el);
        board.appendChild(el);
      }
    }
  }

  // ── DOM: the shapes of "which has no diagonal?" ──
  const shapeBtns: HTMLButtonElement[] = [];
  const shapesGrid = h('div', { class: 'poly-shapes', role: 'group', 'aria-label': T.panelAria });
  if (spec.ask === 'no-diagonal' && spec.shapes) {
    spec.shapes.forEach((shape, i) => {
      const b = h('button', {
        type: 'button', tabindex: '-1', class: 'poly-shape', testid: `poly-shape-${i}`, 'data-state': 'idle',
        'aria-label': T.shapeAria(i), onclick: () => tapShape(i),
      });
      b.innerHTML = shapeSvg(shape);
      shapeBtns.push(b);
      shapesGrid.appendChild(b);
    });
  }

  // ── DOM: the tablet of the "rule" exercises ──
  const tablet = h('div', { class: 'poly-tablet', testid: 'poly-tablet', dir: 'rtl' });
  if (spec.ask === 'rule') {
    const n0 = spec.given?.n;
    const k0 = spec.given?.k;
    const text = n0 !== undefined ? T.ruleForward(n0) : k0 !== undefined ? T.ruleReverse(k0) : '';
    tablet.appendChild(h('p', { class: 'poly-tablet-text' }, text));
    if (n0 !== undefined) {
      const pic = h('div', { class: 'poly-tablet-pic' });
      pic.innerHTML = ruleSvg(n0);
      tablet.appendChild(pic);
    }
  }

  // ── DOM: the answer panel ──
  const question = h('div', { class: 'poly-question', testid: 'poly-question', dir: 'rtl', role: 'status', 'aria-live': 'polite' });
  const panel = h('div', { class: 'poly-panel', role: 'group', 'aria-label': T.panelAria });
  const note = h('div', { class: 'poly-note', testid: 'poly-note', dir: 'rtl', role: 'status', 'aria-live': 'polite' });
  const doneBtn = h('button', {
    type: 'button', tabindex: '-1', class: 'poly-done', testid: 'poly-done', disabled: true, onclick: () => noMore(),
  }, T.noMore);
  let numEl: HTMLElement | null = null;
  let tileBtns: HTMLButtonElement[] = [];

  const root = h('div', { class: 'mx-poly', testid: 'mx-poly', dir: 'ltr', 'data-ask': spec.ask, 'data-item': spec.itemId, 'data-part': '0' },
    spec.ask === 'no-diagonal' ? shapesGrid : spec.ask === 'rule' ? tablet : board,
    question, panel, note);
  env.stage.appendChild(root);

  // ── drawing ──

  function drawSvg(): void {
    if (!hasBoard) return;
    const ids = pts.map((_, i) => i);
    let s = `<svg class="poly-svg" viewBox="0 0 ${POLY_BOARD.w} ${POLY_BOARD.h}" focusable="false">`;
    if (spec.ask === 'quad-name' && spec.diagonals) {
      s += quadSvg();
    } else {
      s += polygonOf(pts, ids, {
        class: ['poly-floor', floorLit && 'is-lit', floorSplit && 'is-split'].filter(Boolean).join(' '),
        'data-testid': 'poly-floor', ...(floorSplit ? { 'data-split': '1' } : {}),
      });
      if (halves) {
        s += halves.map((hv, i) => polygonOf(pts, hv, { class: `poly-half h${i}`, 'data-half': i })).join('');
      }
      s += tris.map((t, i) => polygonOf(pts, t, { class: `poly-tri t${i % 3}`, 'data-tri': i, style: `--i:${i}` })).join('');
      s += polygonOf(pts, ids, { class: ['poly-wall', sidesLit && 'is-counted'].filter(Boolean).join(' '), fill: 'none' });
      if (sidesLit) {
        s += pts.map((p, i) => segLine(p, pts[(i + 1) % n]!, { class: 'poly-count', style: `--i:${i}` })).join('');
      }
      for (const [i, tone] of sideTone) {
        s += segLine(pts[i]!, pts[(i + 1) % n]!, { class: `poly-side-hi ${tone}` });
      }
      if (spec.segment && frame) s += segmentSvg();
      s += beams.map((b) => {
        const a = pts[b.a]!, c = pts[b.b]!;
        const cls = `${b.kind}${b.fresh ? ' is-new' : ''}`;
        return segLine(a, c, { class: `poly-beam-glow ${cls}` }) + segLine(a, c, { class: `poly-beam ${cls}`, 'data-beam': `${b.a}-${b.b}`, 'data-kind': b.kind });
      }).join('');
    }
    s += '</svg>';
    svgHost.innerHTML = s;
    for (const b of beams) b.fresh = false;
  }

  function segmentSvg(): string {
    const seg = spec.segment!;
    const a = frame!.map(seg.from), b = frame!.map(seg.to);
    const curved = seg.kind === 'curved';
    const body = curved
      ? tag('path', { class: 'poly-seg-line', d: wavePath(a, b), fill: 'none', 'data-seg': 'curve' })
      : segLine(a, b, { class: 'poly-seg-line', 'data-seg': 'line' });
    const dots = [a, b].map((p) => tag('circle', { class: 'poly-seg-end', cx: r1(p[0]), cy: r1(p[1]), r: 4 })).join('');
    return `<g class="poly-seg is-${segState}" data-testid="poly-seg" data-state="${segState}">${body}${dots}</g>`;
  }

  function quadSvg(): string {
    const dg = spec.diagonals!;
    const f = frame!;
    const [a, c] = [f.map(dg.d1[0]), f.map(dg.d1[1])];
    const [b, d] = [f.map(dg.d2[0]), f.map(dg.d2[1])];
    const o = crossing([a, c], [b, d]);
    const lit = diagonalsLit ? ' is-lit' : '';
    let s = segLine(a, c, { class: `poly-diag${lit}`, 'data-diagonal': 1 }) + segLine(b, d, { class: `poly-diag${lit}`, 'data-diagonal': 2 });
    if (dg.marks) s += marksSvg(dg, a, c, b, d, o);
    if (diagonalsLit) s += tag('circle', { class: 'poly-spark', cx: r1(o[0]), cy: r1(o[1]), r: 7 });
    return s;
  }

  /** Ticks on the halves that are equal, and a square where the diagonals meet at a right angle. */
  function marksSvg(dg: NonNullable<PolySpec['diagonals']>, a: Pt, c: Pt, b: Pt, d: Pt, o: Pt): string {
    const facts = diagonalFacts(dg.d1, dg.d2);
    // equal diagonals that bisect each other have four equal halves: one kind of tick for all four
    const ticks1 = 1;
    const ticks2 = facts.equal && facts.bisect1 && facts.bisect2 ? 1 : 2;
    const tick = (from: Pt, to: Pt, count: number): string => {
      const mid: Pt = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
      const dx = to[0] - from[0], dy = to[1] - from[1];
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      let out = '';
      for (let k = 0; k < count; k += 1) {
        const shift = (k - (count - 1) / 2) * 5;
        const cx = mid[0] + ux * shift, cy = mid[1] + uy * shift;
        out += segLine([cx - uy * 6, cy + ux * 6], [cx + uy * 6, cy - ux * 6], { class: 'poly-tick', 'data-mark': 'tick' });
      }
      return out;
    };
    let s = '';
    if (facts.bisect1) s += tick(a, o, ticks1) + tick(o, c, ticks1);
    if (facts.bisect2) s += tick(b, o, ticks2) + tick(o, d, ticks2);
    if (facts.perpendicular) {
      const du: Pt = [c[0] - a[0], c[1] - a[1]], dv: Pt = [d[0] - b[0], d[1] - b[1]];
      const lu = Math.hypot(du[0], du[1]) || 1, lv = Math.hypot(dv[0], dv[1]) || 1;
      const e1: Pt = [(du[0] / lu) * 11, (du[1] / lu) * 11], e2: Pt = [(dv[0] / lv) * 11, (dv[1] / lv) * 11];
      s += tag('polyline', {
        class: 'poly-right', 'data-mark': 'right', fill: 'none',
        points: `${P([o[0] + e1[0], o[1] + e1[1]])} ${P([o[0] + e1[0] + e2[0], o[1] + e1[1] + e2[1]])} ${P([o[0] + e2[0], o[1] + e2[1]])}`,
      });
    }
    return s;
  }

  function vState(i: number): VState {
    if (spec.marked === i && spec.ask === 'diagonals-from') return 'marked';
    if (wallV === i) return 'wall';
    if (glowV.has(i)) return 'glow';
    if (set.has(i) || litV.has(i)) return 'lit';
    if (pickV === i) return 'pick';
    return 'idle';
  }

  function paintCrystals(): void {
    const open = !done && (part()?.kind === 'vertex-set' || part()?.kind === 'vertex-pair');
    crystals.forEach((el, i) => {
      const st = vState(i);
      el.dataset.state = st;
      if (el instanceof HTMLButtonElement) {
        el.disabled = !open;
        el.setAttribute('aria-label', st === 'lit' && set.has(i) ? T.crystalBeamAria(i) : T.crystalAria(i));
      }
    });
    sideBtns.forEach((el, i) => {
      const t = sideTone.get(i);
      el.dataset.state = t ?? 'idle';
      (el as HTMLButtonElement).disabled = done || part()?.kind !== 'side-pair';
      el.setAttribute('aria-label', t === 'pick' ? T.sideOnAria(i) : T.sideAria(i));
    });
  }

  function paintDone(): void {
    doneBtn.disabled = done || part()?.kind !== 'vertex-set' || set.size === 0;
  }

  function render(): void {
    drawSvg();
    paintCrystals();
    paintDone();
  }

  // ── the answer panel ──

  function questionText(p: MathPart): string {
    const table = T.q[spec.ask];
    const key = spec.ask === 'rule' && p.key === 'exercise' ? (spec.given?.k !== undefined ? 'exercise-sides' : 'exercise-count') : p.key;
    return table?.[key] ?? T.qFallback;
  }

  function paintNum(): void {
    if (!numEl) return;
    numEl.textContent = typed === '' ? T.numPlaceholder : typed;
    numEl.dataset.empty = typed === '' ? 'true' : 'false';
  }

  function openPart(): void {
    const p = part();
    root.dataset.part = String(idx);
    typed = '';
    numEl = null;
    tileBtns = [];
    panel.replaceChildren();
    if (!p) return;
    question.textContent = questionText(p);
    env.keypad(p.kind === 'number');
    if (p.kind === 'number') {
      numEl = h('div', { class: 'poly-num', testid: 'poly-num', dir: 'ltr', role: 'status', 'aria-label': T.numberAria(T.numLabel[p.key] ?? ''), 'data-empty': 'true' }, T.numPlaceholder);
      panel.appendChild(h('div', { class: 'poly-numrow' }, numEl, h('span', { class: 'poly-num-label', dir: 'rtl' }, T.numLabel[p.key] ?? '')));
    } else if (p.kind === 'tile') {
      const long = p.options.some((o) => termName(o).length > 14);
      const math = p.options.every((o) => 'math' in o);
      const cols = long ? 1 : math || p.options.length === 5 ? Math.min(3, p.options.length) : 2;
      tileBtns = p.options.map((o, k) => h('button', {
        type: 'button', tabindex: '-1', class: 'poly-tile', testid: `poly-tile-${k}`, 'data-state': 'idle', onclick: () => tapTile(k),
      }, tileFace(o)));
      panel.appendChild(h('div', { class: 'poly-tiles', dir: 'rtl', style: { '--cols': cols } }, ...tileBtns));
    } else if (p.kind === 'vertex-set') {
      panel.appendChild(h('div', { class: 'poly-donebar' }, doneBtn));
    }
    render();
  }

  function tileFace(o: MathTile): Child {
    return 'math' in o ? h('span', { class: 'poly-math', dir: 'ltr' }, o.math) : h('span', { class: 'poly-term' }, termName(o));
  }

  // ── judging ──

  /** Ask the checker about the open part. The only place a verdict is made. */
  function judge(value: PartValue): void {
    if (done || disposed) return;
    const res = ctx.math.checkPart(spec, idx, value);
    if (res.verdict === 'correct') partRight(value);
    else if (res.verdict === 'nudge') nudged(res.reason, value);
    else lose(res.misconception, res.expected, value);
  }

  function nudged(reason: NudgeReason, value: PartValue): void {
    const p = part();
    if (p?.kind === 'tile' && typeof value === 'number') {
      const b = tileBtns[value];
      if (b) { b.dataset.state = 'almost'; b.disabled = true; }
    }
    sfx('tap');
    env.nudge(reason);
  }

  function partRight(value: PartValue): void {
    const p = part()!;
    results[idx] = true;
    const last = idx === parts.length - 1;
    afterRight(p, value);
    env.entry(true);
    if (last) { win(); return; }
    idx += 1;
    set = new Set(); pickV = null; pickS = null;
    openPart();
  }

  /** What a right part looks like (a beam, a glow, a split floor). */
  function afterRight(p: MathPart, value: PartValue): void {
    let played = false;
    switch (p.kind) {
      case 'vertex-set': {
        floorSplit = true;
        if (isConvexPts(spec.vertices) && spec.marked !== undefined) tris = fanTriangles(n, spec.marked);
        sfx('tile-slap');
        played = true;
        break;
      }
      case 'vertex-pair': {
        const [a, b] = value as [number, number];
        beams = [{ a, b, kind: 'fire', fresh: true }];
        litV = new Set([a, b]);
        pickV = null;
        halves = splitHalves(n, a, b);
        floorSplit = true;
        sfx('beam-zap');
        played = true;
        break;
      }
      case 'side-pair': {
        const [a, b] = value as [number, number];
        sideTone = new Map([[a, 'right'], [b, 'right']]);
        pickS = null;
        break;
      }
      case 'tile': {
        const t = p.options[value as number];
        const name = t && 'term' in t ? t.term : '';
        if (spec.ask === 'is-diagonal' && p.key === 'verdict' && name === 'diagonal') { segState = 'fire'; sfx('beam-zap'); played = true; }
        if (spec.ask === 'is-diagonal' && p.key === 'reason') { segState = 'fizzle'; sfx('beam-fizzle'); played = true; }
        if (spec.ask === 'sides-relation') sideTone = new Map([[spec.sides?.[0] ?? 0, 'right'], [spec.sides?.[1] ?? 1, 'right']]);
        if (spec.ask === 'convex') { glowV = new Set(reflexIndices(spec.vertices)); sfx('tile-slap'); played = true; }
        if (spec.ask === 'quad-name') { diagonalsLit = true; sfx('beam-zap'); played = true; }
        if (spec.ask === 'count-name') floorLit = true;
        if (spec.ask === 'rule' && p.key === 'exercise') tablet.classList.add('is-ok');
        const btn = tileBtns[value as number];
        if (btn) btn.dataset.state = 'right';
        break;
      }
      case 'number': {
        if (spec.ask === 'count-name' && p.key === 'sides') sidesLit = true;
        if (spec.ask === 'count-name' && p.key === 'vertices') glowV = new Set(spec.vertices.map((_, i) => i));
        numEl?.classList.add('is-right');
        break;
      }
      case 'shape': {
        shapeBtns[value as number]?.setAttribute('data-state', 'right');
        sfx('beam-fizzle');
        played = true;
        break;
      }
    }
    if (!played) sfx('correct');
    render();
  }

  function win(): void {
    done = true;
    root.dataset.result = 'correct';
    board.dataset.state = 'won';
    lockAll();
    render();
    void burstFrom(root, hasBoard ? board : root, { count: 22, palette: PARTICLE_PALETTES.gold, spread: 130 });
    note.textContent = wonText();
    env.finish({ correct: true, revealed: false, partResults: [...results] });
  }

  /** The one line under a solved board: a true sentence about what the child just saw. */
  function wonText(): string {
    const first = parts[0];
    const term = (p: MathPart | undefined): string => {
      if (p?.kind !== 'tile') return '';
      const o = p.options[p.answer];
      return o && 'term' in o ? o.term : '';
    };
    switch (spec.ask) {
      case 'sides-relation': return first?.kind === 'side-pair' || term(first) === 'adjacent' ? T.won['sides-adjacent']! : T.won['sides-apart']!;
      case 'is-diagonal': return term(first) === 'diagonal' ? T.won['diagonal-yes']! : T.won['diagonal-no']!;
      case 'diagonals-from': return isConvexPts(spec.vertices) ? T.won['diagonals-split']! : T.won['diagonals-from']!;
      case 'convex': return term(first) === 'yes' ? T.won['convex-yes']! : T.won['convex-no']!;
      default: return T.won[spec.ask] ?? '';
    }
  }

  function lose(misconception: Misconception | undefined, expected: string, value: PartValue): void {
    const p = part()!;
    done = true;
    results[idx] = false;
    revealMiss(p, value, misconception);
    root.dataset.result = 'wrong';
    board.dataset.state = 'lost';
    lockAll();
    render();
    env.entry(false);
    const shown = partText(p, spec) || expected;
    env.finish({
      correct: false,
      revealed: false,
      ...(shown ? { expected: shown } : {}),
      partResults: [...results],
      ...(misconception ? { misconception } : {}),
    });
  }

  /** After a miss: what the child did, and what was right. */
  function revealMiss(p: MathPart, value: PartValue, misconception: Misconception | undefined): void {
    const pair = Array.isArray(value) && value.length === 2 ? (value as [number, number]) : null;
    switch (p.kind) {
      case 'tile': {
        const mine = tileBtns[value as number];
        if (mine) mine.dataset.state = 'wrong';
        const right = tileBtns[p.answer];
        if (right) right.dataset.state = 'right';
        if (spec.ask === 'is-diagonal') { segState = p.key === 'reason' ? 'fizzle' : 'idle'; }
        sfx('beam-fizzle');
        break;
      }
      case 'shape': {
        shapeBtns[value as number]?.setAttribute('data-state', 'wrong');
        shapeBtns[p.answer]?.setAttribute('data-state', 'right');
        break;
      }
      case 'number':
        numEl?.classList.add('is-wrong');
        break;
      case 'vertex-set': {
        const mine = Array.isArray(value) ? (value as number[]) : [];
        const bad = mine.filter((v) => !p.answer.includes(v));
        beams = [
          ...p.answer.map((v): Beam => ({ a: spec.marked ?? 0, b: v, kind: 'reveal', fresh: true })),
          ...bad.map((v): Beam => ({ a: spec.marked ?? 0, b: v, kind: 'fizzle', fresh: true })),
        ];
        const w = bad[0];
        if (w !== undefined) wallV = w;
        if (misconception === 'drew-side') note.textContent = T.wall;
        else if (bad.length > 0) note.textContent = T.fizzle;
        sfx('beam-fizzle');
        break;
      }
      case 'vertex-pair': {
        if (pair) {
          beams = [{ a: pair[0], b: pair[1], kind: 'fizzle', fresh: true }];
          litV = new Set(pair);
        }
        const ok = p.valid[0];
        if (ok) halves = splitHalves(n, ok[0], ok[1]);
        floorSplit = false;
        note.textContent = misconception === 'drew-side' ? T.wall : T.fizzle;
        sfx('beam-fizzle');
        break;
      }
      case 'side-pair': {
        sideTone = new Map<number, 'pick' | 'right' | 'wrong'>(pair ? [[pair[0], 'wrong'], [pair[1], 'wrong']] : []);
        const ok = p.valid[0];
        if (ok) { sideTone.set(ok[0], 'right'); sideTone.set(ok[1], 'right'); }
        sfx('beam-fizzle');
        break;
      }
    }
  }

  function lockAll(): void {
    for (const b of tileBtns) b.disabled = true;
    for (const b of shapeBtns) b.disabled = true;
    doneBtn.disabled = true;
    paintCrystals();
  }

  // ── input ──

  function tapTile(k: number): void {
    if (done || disposed || part()?.kind !== 'tile') return;
    sfx('tap');
    judge(k);
  }

  function tapShape(i: number): void {
    if (done || disposed || part()?.kind !== 'shape') return;
    sfx('tap');
    judge(i);
  }

  function tapCrystal(i: number): void {
    if (done || disposed) return;
    const p = part();
    if (p?.kind === 'vertex-set') {
      if (i === spec.marked) return;
      if (set.has(i)) {
        set.delete(i);
        beams = beams.filter((b) => b.b !== i);
        sfx('tap');
        render();
        return;
      }
      if (!p.answer.includes(i)) {
        // not in the answer: the beam hits a wall. The checker names what kind of wall.
        judge([...set, i].sort((a, b) => a - b));
        return;
      }
      set.add(i);
      beams = [...beams.filter((b) => b.b !== i), { a: spec.marked ?? 0, b: i, kind: 'fire', fresh: true }];
      sfx('beam-zap');
      render();
      if (set.size === p.answer.length) judge([...set].sort((a, b) => a - b));
    } else if (p?.kind === 'vertex-pair') {
      if (pickV === null) { pickV = i; sfx('tap'); render(); return; }
      if (pickV === i) { pickV = null; sfx('tap'); render(); return; }
      const first = pickV;
      pickV = null;
      judge([first, i]);
    }
  }

  function tapSide(i: number): void {
    if (done || disposed || part()?.kind !== 'side-pair') return;
    if (pickS === null) { pickS = i; sideTone = new Map([[i, 'pick']]); sfx('tap'); render(); return; }
    if (pickS === i) { pickS = null; sideTone = new Map(); sfx('tap'); render(); return; }
    const first = pickS;
    pickS = null;
    judge([first, i]);
  }

  function noMore(): void {
    if (done || disposed || part()?.kind !== 'vertex-set' || set.size === 0) return;
    judge([...set].sort((a, b) => a - b));
  }

  function onKey(k: KeypadKey): void {
    if (done || disposed || part()?.kind !== 'number') return;
    if (k === 'ok') {
      if (typed !== '') judge(Number(typed));
      return;
    }
    if (k === 'back') { typed = typed.slice(0, -1); paintNum(); return; }
    if (typed.length >= MAX_DIGITS) return;
    typed += k;
    paintNum();
  }

  // ── test bridge ──

  const key = (k: string): MathTap => ({ testid: keypadTestid(k as KeypadKey) });
  const vTap = (i: number): MathTap => ({ testid: `poly-v-${i}` });
  const sTap = (i: number): MathTap => ({ testid: `poly-side-${i}` });

  function pairTaps(valid: readonly [number, number][], first: number | null, mk: (i: number) => MathTap): MathTap[] {
    const pair = valid[0]!;
    if (first === null) return [mk(pair[0]), mk(pair[1])];
    const mate = valid.find((v) => v.includes(first));
    if (mate) return [mk(mate[0] === first ? mate[1] : mate[0])];
    return [mk(first), mk(pair[0]), mk(pair[1])];
  }

  function tapsOf(i: number): MathTap[] {
    const p = parts[i]!;
    const live = i === idx;
    switch (p.kind) {
      case 'number': {
        const out: MathTap[] = [];
        if (live) for (let c = 0; c < typed.length; c += 1) out.push(key('back'));
        for (const ch of String(p.answer)) out.push(key(ch));
        out.push(key('ok'));
        return out;
      }
      case 'tile': return [{ testid: `poly-tile-${p.answer}` }];
      case 'shape': return [{ testid: `poly-shape-${p.answer}` }];
      case 'vertex-set': return p.answer.filter((v) => !(live && set.has(v))).map(vTap);
      case 'vertex-pair': return pairTaps(p.valid, live ? pickV : null, vTap);
      case 'side-pair': return pairTaps(p.valid, live ? pickS : null, sTap);
    }
  }

  /** The taps that solve the exercise from where the child is now (every part from the open one on). */
  function solution(): MathTap[] {
    if (done || disposed) return [];
    const out: MathTap[] = [];
    for (let i = idx; i < parts.length; i += 1) out.push(...tapsOf(i));
    return out;
  }

  /** One tap that is wrong for the next entry (a pair needs a second tap after the first one). */
  function wrongTap(): MathTap | null {
    if (done || disposed) return null;
    const p = part();
    if (!p) return null;
    switch (p.kind) {
      case 'number': {
        const ans = String(p.answer);
        if (typed.length >= MAX_DIGITS) return key('ok');
        const d = typed.length < ans.length ? (Number(ans[typed.length]) + 1) % 10 : 0;
        return key(String(d));
      }
      case 'tile': {
        const k = p.options.findIndex((_, i) => i !== p.answer && !(p.alsoTrue ?? []).includes(i) && !tileBtns[i]?.disabled);
        return k >= 0 ? { testid: `poly-tile-${k}` } : null;
      }
      case 'shape': {
        const k = (spec.shapes ?? []).findIndex((_, i) => i !== p.answer);
        return k >= 0 ? { testid: `poly-shape-${k}` } : null;
      }
      case 'vertex-set': {
        const m = spec.marked ?? -1;
        const next = (m + 1) % n;
        if (!p.answer.includes(next) && next !== m) return vTap(next);
        const other = spec.vertices.findIndex((_, i) => i !== m && !p.answer.includes(i));
        return other >= 0 ? vTap(other) : null;
      }
      case 'vertex-pair': {
        if (pickV === null) return vTap(p.valid[0]![0]);
        for (let off = 1; off < n; off += 1) {
          const u = (pickV + off) % n;
          if (!p.valid.some((v) => v.includes(pickV!) && v.includes(u))) return vTap(u);
        }
        return null;
      }
      case 'side-pair': {
        if (pickS === null) return sTap(0);
        for (let off = 1; off < n; off += 1) {
          const u = (pickS + off) % n;
          if (!p.valid.some((v) => v.includes(pickS!) && v.includes(u))) return sTap(u);
        }
        return null;
      }
    }
  }

  /** The same handlers as a finger: keypad keys go to onKey, everything else is a click on its element. */
  function perform(t: MathTap): void {
    const m = /^mkey-(\d|back|ok)$/.exec(t.testid);
    if (m) { onKey(m[1] as KeypadKey); return; }
    root.querySelector<HTMLElement>(`[data-testid="${t.testid}"]`)?.click();
  }

  function autoAnswer(correct: boolean): void {
    if (done || disposed) return;
    if (correct) {
      for (const t of solution()) {
        if (done) break;
        perform(t);
      }
      return;
    }
    for (let guard = 0; guard < 8 && !done; guard += 1) {
      const t = wrongTap();
      if (!t) break;
      perform(t);
      if (!done && part()?.kind === 'number' && typed !== '') perform(key('ok'));
    }
    // nothing wrong was left to tap (never for a generated exercise): end the exercise as a miss anyway
    if (!done) {
      const p = part();
      if (p) lose('other', '', null);
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    root.remove();
  }

  openPart();
  return { onKey, autoAnswer, solution, wrongTap, dispose };
};
