/**
 * Area and perimeter of rectangles and squares (גדר ושדה, math-phase2-pedagogy §3.1). math-expert (plan 2026-12-23
 * §C, task M-RECT). "השטח בפנים וההיקף בחוץ": the fence blocks on the border are the היקף, the floor tiles inside the שטח.
 *
 * The ladder, one change per level:
 *   rect.1  area by counting squares on a 1 ס"מ grid      sides 1–6, area ≤ 24        4 × 3 → 12
 *   rect.2  perimeter by counting edges on the grid       sides 2–8                   4 × 3 → 14
 *   rect.3  missing side lengths from the labels          sides 2–12, squares 30%     8, 3 → 8, 3; square 5 → 5, 5, 5
 *   rect.4  area and perimeter from labels, with units    sides 2–10, squares 30%     6 × 2 → 12 סמ"ר, 16 ס"מ
 *   rect.5  the same with bigger sides                    long 11–30, short 2–9       25 × 4 → 100 מ"ר, 58 מ'
 *   rect.6  reverse square                                side 3–10 (not 4)           P 28 → 7 → 49; A 36 → 6 → 24
 *   rect.7  reverse rectangle                             sides 2–10                  A 24, side 4 → 6 → P 20
 *   rect.8  "גדול פי" multiple choice (AP2 (4))           width 2–10, factor 2–5      10, פי 3 → 300 (30, 13, 26)
 *
 * Part keys (the UI and the checker rely on them):
 *   number 'area' | 'perimeter'          the asked quantity (rect.1, 2, 4, 5; the last box of 6 and 7)
 *   number 'side-0'..'side-3'            rect.3: the unlabelled sides (0 top, 1 right, 2 bottom, 3 left)
 *   number 'side'                        rect.6 at guided, rect.7: the side found on the way
 *   tile 'area-exercise' | 'perimeter-exercise'   rect.4 at guided and plain, rect.5 at guided: 3 { math } tiles
 *   tile 'area-unit' | 'perimeter-unit'  rect.4–5: { term: family } (ס"מ) and { term: `${family}-sq` } (סמ"ר)
 *   tile 'area'                          rect.8: 4 { math } number tiles (the unit is spec.unit, square)
 * A number part carries `unit` when the unit is printed (no unit tile follows).
 *
 * Coincidences are rejected constructively: every candidate plot is built and kept only if, for every number part,
 * the answer equals no misconception value and the misconception values are pairwise distinct, and every tile part
 * has distinct strings and distinct values. That removes all of §3.1's collision families ({3, 6}, squares 2 and 4,
 * side 2 on the grid perimeter, rect.6 side 4, rect.8 w = k = 2) without listing them. An exercise is a pure function
 * of (itemId, step, seed, variant).
 */
import type {
  MathAnswer, MathCheck, MathExerciseRef, MathPart, MathStep, MathTile, Misconception, PartValue, RectSpec, Rng,
  UnitFamily,
} from '../core/types';
import { rngForRef } from './fractions';
import type { LevelDef, Range } from './ladders';

export interface RectLevelParams {
  ask: RectSpec['ask'];
  /** Share of squares (reverse-square: always 1; reverse-rect, times and long sides: 0). */
  squareShare: number;
  /** Both sides; with `longSide`, the short side. times: the width. */
  side: Range;
  longSide?: Range;
  maxArea?: number;
  /** times: the factor k ("גדול פי k"). */
  factor?: Range;
  grid: boolean;
  units: UnitFamily[];
  /** both: the steps that show the exercise tiles first. */
  exerciseTile: MathStep[];
  /** both: the unit is picked from 2 tiles (otherwise it is printed after the box). */
  unitTile: boolean;
  /** reverse-square: the steps that ask the side in a box of its own first. */
  sideBox: MathStep[];
}

const P = (ask: RectSpec['ask'], side: Range, extra: Partial<RectLevelParams> = {}): RectLevelParams => ({
  ask, side, squareShare: 0, grid: false, units: ['cm', 'm'], exerciseTile: [], unitTile: false, sideBox: [], ...extra,
});

/** Generator parameters per level id (pedagogy §3.1; one row = one level). */
export const RECT_LEVEL_PARAMS: Record<string, RectLevelParams> = {
  'rect.1': P('area', [1, 6], { maxArea: 24, squareShare: 0.15, grid: true, units: ['cm'] }),
  'rect.2': P('perimeter', [2, 8], { squareShare: 0.15, grid: true, units: ['cm'] }),
  'rect.3': P('sides', [2, 12], { squareShare: 0.3 }),
  'rect.4': P('both', [2, 10], { squareShare: 0.3, units: ['cm', 'm', 'mm', 'km'], exerciseTile: ['guided', 'plain'], unitTile: true }),
  'rect.5': P('both', [2, 9], { longSide: [11, 30], maxArea: 270, exerciseTile: ['guided'], unitTile: true }),
  'rect.6': P('reverse-square', [2, 10], { squareShare: 1, sideBox: ['guided'] }),
  'rect.7': P('reverse-rect', [2, 10]),
  'rect.8': P('times', [2, 10], { factor: [2, 5] }),
};

/** Recovery (golden apple) of rect.1: small grid plots. */
const RECT1_RECOVERY: RectLevelParams = { ...(RECT_LEVEL_PARAMS['rect.1'] as RectLevelParams), side: [1, 4], maxArea: 12 };

// ───────────────────────── tags (shared by the generator's filter and the checker) ─────────────────────────

type Tagged = [number, Misconception][];
const MUL = '×';

/** The "other" side of a reverse-rect plot (w ≠ h, so the given side names one of them). */
const otherSide = (s: RectSpec): number => (s.given.side === s.w ? s.h : s.w);

/** A number part's misconception values, in the checking order of §3.1 (positive integers only). */
function numberTags(s: RectSpec, key: string): Tagged {
  const out: Tagged = [];
  const add = (v: number | undefined, t: Misconception): void => {
    if (v !== undefined && Number.isInteger(v) && v > 0) out.push([v, t]);
  };
  const a = s.w, b = s.h, sq = s.shape === 'square';
  switch (s.ask) {
    case 'area': case 'perimeter': case 'both':
      if (key === 'area') {
        add(2 * (a + b), 'area-perimeter-swap');
        // a square shows one side: s + s is "s × 2", the doubled side
        add(a + b, sq ? 'doubled-side' : 'half-perimeter');
      } else if (key === 'perimeter') {
        add(a * b, 'area-perimeter-swap');
        add(a + b, sq ? 'doubled-side' : 'half-perimeter');
        if (s.grid && b >= 2) add(2 * (a + b) - 4, 'counted-border-squares');
      }
      break;
    case 'reverse-square': {
      const { perimeter: per, area: ar } = s.given;
      if (key === 'side') {
        if (per !== undefined) add(per / 2, 'half-perimeter');
        if (ar !== undefined) { add(ar / 4, 'divided-area-by-4'); add(ar / 2, 'doubled-side'); }
      } else {
        add(key === 'area' ? per : ar, 'area-perimeter-swap');
        add(2 * a, 'doubled-side');
        add(a, 'stopped-at-side');
        if (key === 'perimeter' && ar !== undefined) add(ar / 4, 'divided-area-by-4');
      }
      break;
    }
    case 'reverse-rect': {
      const x = s.given.side as number, y = otherSide(s);
      const { perimeter: per, area: ar } = s.given;
      if (key === 'side') {
        if (ar !== undefined) { add(ar / 2 - x, 'area-perimeter-swap'); add(ar - x, 'half-perimeter'); }
        else if (per !== undefined) { add(per / x, 'area-perimeter-swap'); add(per - x, 'half-perimeter'); }
      } else {
        add(ar ?? per, 'area-perimeter-swap');
        add(x + y, 'half-perimeter');
        add(y, 'stopped-at-side');
      }
      break;
    }
    default: break;
  }
  return out;
}

interface Form { math: string; value: number; tag: Misconception | null }

/** Every exercise form the checker recognises for 'area-exercise' / 'perimeter-exercise' (tag null = right). */
function exerciseForms(s: RectSpec, key: string): Form[] {
  const a = s.w, b = s.h;
  if (s.shape === 'square') {
    const area: Form = { math: `${a} ${MUL} ${a}`, value: a * a, tag: null };
    const four = [{ math: `${a} ${MUL} 4`, value: 4 * a }, { math: `${a} + ${a} + ${a} + ${a}`, value: 4 * a }];
    const two = { math: `${a} ${MUL} 2`, value: 2 * a, tag: 'doubled-side' as const };
    return key === 'area-exercise'
      ? [area, ...four.map((f) => ({ ...f, tag: 'area-perimeter-swap' as const })), two]
      : [...four.map((f) => ({ ...f, tag: null })), { ...area, tag: 'area-perimeter-swap' }, two];
  }
  const per = 2 * (a + b);
  const perForms = [`${a} + ${b} + ${a} + ${b}`, `2 ${MUL} (${a} + ${b})`, `2 ${MUL} ${a} + 2 ${MUL} ${b}`];
  const prod: Form = { math: `${a} ${MUL} ${b}`, value: a * b, tag: null };
  const half: Form = { math: `${a} + ${b}`, value: a + b, tag: 'half-perimeter' };
  return key === 'area-exercise'
    ? [prod, ...perForms.map((math) => ({ math, value: per, tag: 'area-perimeter-swap' as const })), half]
    : [...perForms.map((math) => ({ math, value: per, tag: null })), { ...prod, tag: 'area-perimeter-swap' }, half];
}

/** rect.8's number tiles in construction order: the answer, then the distractors of AP2 (4). */
function timesForms(s: RectSpec): Form[] {
  const w = s.given.side as number, k = s.given.factor as number;
  const forms: Form[] = [
    { math: '', value: w * k * w, tag: null },
    { math: '', value: w * k, tag: 'length-only' },
    { math: '', value: w + k, tag: 'times-vs-more' },
    { math: '', value: 2 * (w + k), tag: 'area-perimeter-swap' },
  ];
  // a duplicate value is replaced by w × (w + k): "פי" read as "ב־"
  const seen = new Set<number>();
  const out = forms.map((f) => {
    const g = seen.has(f.value) ? { ...f, value: w * (w + k), tag: 'times-vs-more' as const } : f;
    seen.add(g.value);
    return g;
  });
  return out.map((f) => ({ ...f, math: String(f.value) }));
}

// ───────────────────────── the generator ─────────────────────────

interface Candidate { shape: 'rect' | 'square'; w: number; h: number; given: RectSpec['given'] }

function paramsFor(ref: MathExerciseRef, def: LevelDef): RectLevelParams {
  const own = RECT_LEVEL_PARAMS[def.id];
  if (!own) throw new Error(`genRect: no parameters for level ${def.id}`);
  if (ref.variant !== 'recovery') return own;
  const n = Number(def.id.slice('rect.'.length));
  return RECT_LEVEL_PARAMS[`rect.${n - 1}`] ?? RECT1_RECOVERY;
}

const range = ([lo, hi]: Range): number[] => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);

/** Every plot (and given quantity) the level allows for one shape, before the coincidence filter. */
function rawCandidates(p: RectLevelParams, shape: 'rect' | 'square'): Candidate[] {
  const out: Candidate[] = [];
  const fits = (w: number, h: number): boolean => p.maxArea === undefined || w * h <= p.maxArea;
  if (p.ask === 'times') {
    for (const width of range(p.side)) for (const k of range(p.factor ?? [2, 2])) {
      out.push({ shape: 'rect', w: width * k, h: width, given: { side: width, factor: k } });
    }
    return out;
  }
  const plots: [number, number][] = [];
  if (shape === 'square') {
    for (const s of range(p.side)) if (fits(s, s)) plots.push([s, s]);
  } else {
    const longs = range(p.longSide ?? p.side);
    for (const w of longs) for (const h of range(p.side)) if (w > h && fits(w, h)) plots.push([w, h]);
  }
  for (const [w, h] of plots) {
    if (p.ask === 'reverse-square') {
      out.push({ shape, w, h, given: { perimeter: 4 * w } }, { shape, w, h, given: { area: w * w } });
    } else if (p.ask === 'reverse-rect') {
      for (const side of [w, h]) out.push({ shape, w, h, given: { area: w * h, side } }, { shape, w, h, given: { perimeter: 2 * (w + h), side } });
    } else {
      out.push({ shape, w, h, given: {} });
    }
  }
  return out;
}

function unitTiles(f: UnitFamily, square: boolean, rng: Rng | null): { options: MathTile[]; answer: number } {
  const opts: MathTile[] = [{ term: f }, { term: `${f}-sq` }];
  const flip = rng ? rng.next() < 0.5 : false;
  const options = flip ? [opts[1] as MathTile, opts[0] as MathTile] : opts;
  return { options, answer: options.findIndex((o) => 'term' in o && o.term === (square ? `${f}-sq` : f)) };
}

/** The 3 exercise tiles of rect.4–5: the right form (perimeter: one of the 3 equivalent forms) and two slips. */
function exerciseTiles(s: RectSpec, key: 'area-exercise' | 'perimeter-exercise', rng: Rng | null): { options: MathTile[]; answer: number } {
  const forms = exerciseForms(s, key);
  const pickOne = (fs: Form[]): Form => (rng ? rng.pick(fs) : fs[0] as Form);
  const right = pickOne(forms.filter((f) => f.tag === null));
  const swap = pickOne(forms.filter((f) => f.tag === 'area-perimeter-swap'));
  const other = forms.find((f) => f.tag !== null && f.tag !== 'area-perimeter-swap') as Form;
  const set = rng ? rng.shuffle([right, swap, other]) : [right, swap, other];
  return { options: set.map((f) => ({ math: f.math })), answer: set.indexOf(right) };
}

/** Build the parts of a candidate plot (rng null: a deterministic probe for the coincidence filter). */
function buildParts(s: RectSpec, p: RectLevelParams, step: MathStep, rng: Rng | null): MathPart[] {
  const len = { family: s.unit, square: false };
  const sqr = { family: s.unit, square: true };
  switch (s.ask) {
    case 'area': return [{ kind: 'number', key: 'area', answer: s.w * s.h, unit: sqr }];
    case 'perimeter': return [{ kind: 'number', key: 'perimeter', answer: 2 * (s.w + s.h), unit: len }];
    case 'sides':
      return [0, 1, 2, 3].filter((i) => !s.labels.includes(i))
        .map((i): MathPart => ({ kind: 'number', key: `side-${i}`, answer: i % 2 === 0 ? s.w : s.h, unit: len }));
    case 'both': {
      const ex = p.exerciseTile.includes(step);
      const quantity = (q: 'area' | 'perimeter'): MathPart[] => [
        ...(ex ? [{ kind: 'tile', key: `${q}-exercise`, ...exerciseTiles(s, `${q}-exercise`, rng) } as MathPart] : []),
        q === 'area'
          ? { kind: 'number', key: 'area', answer: s.w * s.h, ...(p.unitTile ? {} : { unit: sqr }) }
          : { kind: 'number', key: 'perimeter', answer: 2 * (s.w + s.h), ...(p.unitTile ? {} : { unit: len }) },
        ...(p.unitTile ? [{ kind: 'tile', key: `${q}-unit`, ...unitTiles(s.unit, q === 'area', rng) } as MathPart] : []),
      ];
      return [...quantity('area'), ...quantity('perimeter')];
    }
    case 'reverse-square': {
      const fin: MathPart = s.given.perimeter !== undefined
        ? { kind: 'number', key: 'area', answer: s.w * s.w, unit: sqr }
        : { kind: 'number', key: 'perimeter', answer: 4 * s.w, unit: len };
      return p.sideBox.includes(step) ? [{ kind: 'number', key: 'side', answer: s.w, unit: len }, fin] : [fin];
    }
    case 'reverse-rect':
      return [
        { kind: 'number', key: 'side', answer: otherSide(s), unit: len },
        s.given.area !== undefined
          ? { kind: 'number', key: 'perimeter', answer: 2 * (s.w + s.h), unit: len }
          : { kind: 'number', key: 'area', answer: s.w * s.h, unit: sqr },
      ];
    case 'times': {
      const forms = timesForms(s);
      const set = rng ? rng.shuffle(forms) : forms;
      return [{ kind: 'tile', key: 'area', options: set.map((f) => ({ math: f.math })), answer: set.indexOf(forms[0] as Form) }];
    }
  }
}

/** No coincidences: every number answer is no tag value, tag values are pairwise distinct; tiles are distinct. */
function teaches(s: RectSpec): boolean {
  return s.parts.every((part) => {
    if (part.kind === 'number') {
      const vals = numberTags(s, part.key).map(([v]) => v);
      return !vals.includes(part.answer) && new Set(vals).size === vals.length;
    }
    if (part.kind !== 'tile' || part.key.endsWith('-unit')) return true;
    if (s.ask === 'times') {
      const vals = timesForms(s).map((f) => f.value);
      return new Set(vals).size === vals.length;
    }
    // exercise tiles: distinct strings; one value per tag class (null = right), and the classes' values distinct
    const forms = exerciseForms(s, part.key);
    const strs = forms.map((f) => f.math);
    const classValue = new Map<string, Set<number>>();
    for (const f of forms) {
      const k = f.tag ?? 'right';
      classValue.set(k, (classValue.get(k) ?? new Set<number>()).add(f.value));
    }
    const perClass = [...classValue.values()];
    return new Set(strs).size === strs.length
      && perClass.every((v) => v.size === 1)
      && new Set(perClass.flatMap((v) => [...v])).size === perClass.length;
  });
}

function skeleton(ref: MathExerciseRef, step: MathStep, p: RectLevelParams, c: Candidate, unit: UnitFamily, labels: number[]): RectSpec {
  return {
    game: 'rect', itemId: ref.itemId, step, seed: ref.seed, ...(ref.variant ? { variant: ref.variant } : {}),
    timerKey: 'area-perimeter', shape: c.shape, w: c.w, h: c.h, unit, grid: p.grid, labels, given: c.given, ask: p.ask, parts: [],
  };
}

const POOL = new Map<string, Candidate[]>();
/** The plots that teach (cached per level params, step and shape; the filter does not depend on the seed). */
function pool(key: string, p: RectLevelParams, step: MathStep, shape: 'rect' | 'square'): Candidate[] {
  const k = `${key}|${step}|${shape}`;
  const hit = POOL.get(k);
  if (hit) return hit;
  const ok = rawCandidates(p, shape).filter((c) => {
    const s = skeleton({ itemId: 'm-rect.1', step, seed: 0 }, step, p, c, 'cm', probeLabels(p, c));
    s.parts = buildParts(s, p, step, null);
    return teaches(s);
  });
  POOL.set(k, ok);
  return ok;
}

function probeLabels(p: RectLevelParams, c: Candidate): number[] {
  if (p.ask === 'sides') return c.shape === 'square' ? [0] : [0, 1];
  return [];
}

function labelsFor(p: RectLevelParams, c: Candidate, rng: Rng): number[] {
  if (p.grid) return [];
  switch (p.ask) {
    case 'sides': case 'both':
      return c.shape === 'square' ? [rng.int(0, 3)] : [rng.pick([0, 2]), rng.pick([1, 3])];
    case 'reverse-rect': return [c.given.side === c.w ? rng.pick([0, 2]) : rng.pick([1, 3])];
    case 'times': return [rng.pick([1, 3])];
    default: return [];
  }
}

/**
 * recovery (golden apple): the level below at `guided`, keyed by the original item; rect.1 → small grid plots.
 */
export function genRect(ref: MathExerciseRef, def: LevelDef): RectSpec {
  if (def.skill !== 'rect') throw new Error(`genRect: level ${def.id} is not an area-and-perimeter level`);
  const p = paramsFor(ref, def);
  const recovery = ref.variant === 'recovery';
  const step: MathStep = recovery ? 'guided' : (['guided', 'plain', 'solo'].includes(ref.step) ? ref.step as MathStep : 'plain');
  const key = recovery ? `${def.id}~r` : def.id;
  const rng = rngForRef(ref);

  let shape: 'rect' | 'square' = rng.next() < p.squareShare ? 'square' : 'rect';
  let cands = pool(key, p, step, shape);
  if (cands.length === 0) { shape = shape === 'square' ? 'rect' : 'square'; cands = pool(key, p, step, shape); }
  if (cands.length === 0) throw new Error(`genRect: no teaching plot for ${def.id} at ${step}`);
  const c = rng.pick(cands);
  const unit = rng.pick(p.units);
  const s = skeleton(ref, step, p, c, unit, labelsFor(p, c, rng));
  s.parts = buildParts(s, p, step, rng);
  return s;
}

// ───────────────────────── the checker ─────────────────────────

const OK: MathCheck = { verdict: 'correct' };
const miss = (expected: string, misconception: Misconception, index: number): MathCheck =>
  ({ verdict: 'wrong', expected, misconception, cells: [{ row: 'part', col: index }] });

const tileText = (t: MathTile | undefined): string => (t === undefined ? '' : 'math' in t ? t.math : t.term);

/** The live check of part `index` (MathRegistry.checkPart). A right value is never wrong; a wrong unit is a nudge. */
export function checkRectPart(spec: RectSpec, index: number, value: PartValue): MathCheck {
  const part = spec.parts[index];
  if (!part) return { verdict: 'wrong', expected: '', misconception: 'other', cells: [{ row: 'part', col: index }] };
  if (part.kind === 'number') {
    const expected = String(part.answer);
    if (typeof value !== 'number') return miss(expected, 'other', index);
    if (value === part.answer) return OK;
    const hit = numberTags(spec, part.key).find(([v]) => v === value);
    return miss(expected, hit ? hit[1] : 'other', index);
  }
  if (part.kind !== 'tile') return miss('', 'other', index);
  const expected = tileText(part.options[part.answer]);
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= part.options.length) {
    return miss(expected, 'other', index);
  }
  if (value === part.answer) return OK;
  if (part.alsoTrue?.includes(value)) return { verdict: 'nudge', reason: 'want-precise' };
  // the unit tile comes after its (right) number: the right number with the wrong unit is a nudge
  if (part.key.endsWith('-unit')) return { verdict: 'nudge', reason: 'want-unit' };
  const picked = tileText(part.options[value]);
  const forms = spec.ask === 'times' ? timesForms(spec) : exerciseForms(spec, part.key);
  const form = forms.find((f) => f.math === picked);
  if (form && form.tag === null) return OK; // an equivalent right form (2 × (a + b) for a + b + a + b)
  return miss(expected, form?.tag ?? 'other', index);
}

/** The whole answer: the first wrong part decides (every wrong part in cells); otherwise a nudge; otherwise correct. */
export function checkRect(spec: RectSpec, a: MathAnswer): MathCheck {
  const values: PartValue[] = a.game === 'rect' && 'parts' in a ? a.parts : [];
  const results = spec.parts.map((_, i) => checkRectPart(spec, i, values[i] ?? null));
  const wrongs = results.map((r, i) => [r, i] as const).filter(([r]) => r.verdict === 'wrong');
  const first = wrongs[0];
  if (first) {
    const r = first[0] as Extract<MathCheck, { verdict: 'wrong' }>;
    return { verdict: 'wrong', expected: r.expected, misconception: r.misconception ?? 'other',
      cells: wrongs.map(([, i]) => ({ row: 'part' as const, col: i })) };
  }
  return results.find((r) => r.verdict === 'nudge') ?? OK;
}

/** The parts' expected values for the test hooks' tap sequences (one PartValue per part). */
export function rectSolution(spec: RectSpec): PartValue[] {
  return spec.parts.map((p: MathPart): PartValue => {
    switch (p.kind) {
      case 'number': case 'tile': case 'shape': return p.answer;
      case 'vertex-set': return [...p.answer];
      case 'vertex-pair': case 'side-pair': return p.valid[0] ?? null;
    }
  });
}
