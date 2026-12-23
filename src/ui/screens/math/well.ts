/**
 * מילוי הבאר: fractions with one denominator as a math game plug-in (screens-dev U5; gameplay §7.5; phase 2: U-WELL).
 *
 * A round well is split into d parts. What the exercise asks decides what the water does:
 *   - '+' (fadd): the two addends pour in as two colours of water (first a, then b); when the sum is above one, the
 *     first well overflows and a second one rises from the ground for the rest (a third, a fourth ... when the
 *     first operand is a mixed number, fadd.6: 2 3/4 + 2/4, "aWhole" wells already full).
 *   - '-' (fsub): the minuend pours in, then the subtrahend lights up in its colour and drains out of the well
 *     (the water that is left is the answer). A draining well never celebrates an overflow.
 *   - 'convert' (fmix): the improper fraction N/d is poured into buckets of d parts each; every full bucket is one
 *     whole, the water in the last one is the fraction. One operand, no second well.
 *   - ask 'picture' (fadd.4): no numbers on the screen at all. Two bars of d parts (painted and empty) are the two
 *     fractions; the child writes both of them (an/ad, bn/bd) and then the sum.
 * The child writes the answer in boxes (the fraction bar between the numerator and the denominator, a whole box in
 * front on the mixed-number levels) on the host's digit keypad:
 *   - a digit goes into the active box; a numerator that cannot grow any more moves the child on by itself;
 *     tapping a box picks it; ⌫ deletes (an empty box steps back to the one before); ✔ jumps to the first empty
 *     box, or judges the answer when every box is filled.
 *   - a 0 is a digit like any other, also in the מכנה box: 7/9 − 2/9 written as 5/0 is a mistake with its own name
 *     (subtracted-denominators), never a stuck keypad. A lone 0 is replaced by the next digit.
 *   - as the child writes, the parts they wrote are marked in gold in the wells, so the water they see and the
 *     number they write can be compared (the level "settles").
 *   - the verdict always comes from ctx.math.check (gameplay §0.1): a wrong value is a miss at once (one try), and
 *     the misconception the checker named goes to the host with env.finish (the host shows its one kind line);
 *     the right value in the wrong form (11/8 where a mixed number is asked, 1 11/4 for 15/4) is a nudge: no try is
 *     used, the boxes are emptied and the child writes it again.
 *
 * Steps: guided numbers the parts and always offers help (🔦); plain offers help after 15 s without input;
 * solo keeps the wells empty until the answer (the water pours in afterwards as proof) and offers help only
 * after a nudge, where opening it pours the water so the child can count. The pictures of fadd.4 are the exercise,
 * so they are drawn in every step.
 *
 * Math rows are laid out left to right (dir="ltr") inside the RTL UI; digits use the clear font at 40 px or more.
 * There is no focusable text field here: the boxes are plain buttons.
 */
import type { Fraction, MathAnswer, Misconception, WellField, WellSpec } from '../../../core/types';
import { MATH_WELL as T } from '../../../i18n/math/well';
import { burstFrom } from '../../components/feedback';
import { h, prefersReducedMotion } from '../../dom';
import { keypadTestid } from './game-api';
import type { KeypadKey, MathGameFactory, MathGameUi, MathTap } from './game-api';
import './well.css';

/** Plain only: the help appears after this long without input (gameplay §2.4). */
export const IDLE_HELP_MS = 15000;
/** Water pours into one part after another at this pace (wells of up to twelve parts). */
export const POUR_STEP_MS = 90;
/** A well of many parts (fadd.5: up to 50) pours faster, so the whole well takes about a second. */
const POUR_BIG_TOTAL_MS = 1100;
/** The pour starts this long after the game appears. */
const POUR_START_MS = 40;
/** Pause between one well being full and the next one rising. */
const RISE_GAP_MS = 260;
/** The next well fills this long after it rose. */
const RISE_FILL_MS = 200;
/** Draining: this long after the pour the subtrahend lights up, and this long later it runs out. */
const DRAIN_GAP_MS = 500;
const DRAIN_MARK_MS = 380;
const SHAKE_MS = 500;
/** A well with more parts than this does not number them in guided (the numbers would be unreadable). */
const MAX_NUMBERED_PARTS = 12;
/** A bucket band must be at least this tall (in the 100-unit drawing) to hold a number. */
const MIN_NUMBERED_BAND = 11;

type FieldId = WellField;
type Op = '+' | '-' | 'convert';

const WATER = ['#3fa0ff', '#8fd0ff', '#d6efff', '#7ce04a'];
const SVG_NS = 'http://www.w3.org/2000/svg';
const MINUS = '−';

// ───────────────────────── pure parts ─────────────────────────

/** The parts of the water, worked out from the operands. */
export interface WellGeometry {
  op: Op;
  /** The denominator: parts per well (or bucket). */
  D: number;
  /** The first operand in parts: aWhole × d + a.n (convert: the improper numerator). */
  A: number;
  /** The second operand in parts (convert: 0). */
  B: number;
  /** Parts poured before anything drains: A + B for '+', A otherwise. */
  poured: number;
  /** Parts left after the exercise: the numerator of the right answer over d. */
  left: number;
  /** Wells (buckets) needed to hold the poured water. */
  containers: number;
}

export function wellGeometry(spec: WellSpec): WellGeometry {
  const op: Op = spec.op ?? '+';
  const D = spec.a.d;
  const A = (spec.aWhole ?? 0) * D + spec.a.n;
  const B = op === 'convert' ? 0 : spec.b.n;
  const poured = op === '+' ? A + B : A;
  const left = op === '-' ? A - B : poured;
  return { op, D, A, B, poured, left, containers: Math.max(1, Math.ceil(poured / D)) };
}

/** The text a child writes in each box for the right answer. Boxes the level does not show are never read. */
export type WellTargets = Record<'whole' | 'n' | 'd', string> & Partial<Record<'an' | 'ad' | 'bn' | 'bd', string>>;

export function wellTargets(spec: WellSpec): WellTargets {
  const e = spec.expected;
  const hasWhole = spec.fields.includes('whole');
  const t: WellTargets = {
    whole: String(e.whole),
    // without a whole box the whole number is written as a fraction: a full well is 8/8
    n: String(hasWhole ? e.n : e.whole * e.d + e.n),
    d: String(e.d),
  };
  if (spec.ask === 'picture') {
    // the two fractions of the picture, as the bars show them
    t.an = String(spec.a.n);
    t.ad = String(spec.a.d);
    t.bn = String(spec.b.n);
    t.bd = String(spec.b.d);
  }
  return t;
}

/**
 * How many digits a box takes. The whole box one. The denominators two, so that 10 (and the mistake 2/8 + 3/8 =
 * 5/16) can be written. A picture numerator one (its bars have fewer than ten parts). The result numerator one
 * digit, unless the parts add up to ten or more (then a right or a nudged answer such as 11/8 needs two).
 */
export function fieldCap(spec: WellSpec, f: FieldId): number {
  switch (f) {
    case 'whole': return 1;
    case 'd': case 'ad': case 'bd': return 2;
    case 'an': case 'bn': return spec.a.d >= 10 ? 2 : 1;
    case 'n': {
      const g = wellGeometry(spec);
      // subtraction: adding instead (7 + 2) is the largest number that is worth a place
      return (g.op === '-' ? g.A + g.B : g.poured) >= 10 ? 2 : 1;
    }
  }
}

/**
 * The largest number worth writing in a box, so a first digit that can only lead past it ends the box.
 *   d: twice the well's denominator, the added-denominators mistake (2/10 + 3/10 = 5/20), which also covers 10.
 *   ad, bd: the same, for the fractions of the picture (4/14 for a bar of 7 parts is a nudge worth typing).
 *   an, bn: the parts of the bar.
 *   n: the parts count (the improper 11/8, or 0 11/8 on the mixed level, is a nudge); for a subtraction the parts
 *      that are left (the answer is below ten, so one digit ends the box). Once the whole box holds 1 or more:
 *      what is left of the right value after that many wholes, but never less than a well's worth: 5/9 + 5/9 =
 *      1 1/9: the 1 ends it; 15/4 as 1 11/4: the first 1 waits for the second.
 */
function usefulMax(spec: WellSpec, f: FieldId, values: Partial<Record<FieldId, string>>): number {
  const g = wellGeometry(spec);
  if (f === 'whole') return 9;
  if (f === 'd') return Math.max(g.D, spec.a.d + spec.b.d);
  if (f === 'ad' || f === 'bd') return 2 * g.D;
  if (f === 'an' || f === 'bn') return g.D;
  const wholes = spec.fields.includes('whole') ? Number(values.whole || '0') : 0;
  if (wholes >= 1) return Math.max(g.left - wholes * g.D, g.D - 1);
  return g.left;
}

/** True when the box cannot take a useful digit any more: the child moves on to the next box by itself. */
export function boxIsComplete(spec: WellSpec, f: FieldId, values: Partial<Record<FieldId, string>>): boolean {
  const value = values[f] ?? '';
  if (value.length >= fieldCap(spec, f)) return true;
  if (value === '') return false;
  // one more digit makes ten times as much or more: a leading 0 (a 0 is a complete box: also as the denominator),
  // or a digit past the largest useful number
  const v = Number(value);
  return v === 0 || v * 10 > usefulMax(spec, f, values);
}

const toNum = (s: string): number | null => (s === '' ? null : Number(s));

/** Parts that pour one after another: this many ms between two parts. */
function pourStep(d: number): number {
  return d <= MAX_NUMBERED_PARTS ? POUR_STEP_MS : Math.max(8, Math.floor(POUR_BIG_TOTAL_MS / d));
}

/** The corner of sector i of d, going clockwise from twelve o'clock. */
function sectorPath(i: number, d: number): string {
  const cx = 50;
  const r = 41;
  const at = (k: number): [number, number] => {
    const a = -Math.PI / 2 + (2 * Math.PI * k) / d;
    return [cx + r * Math.cos(a), cx + r * Math.sin(a)];
  };
  const [x0, y0] = at(i);
  const [x1, y1] = at(i + 1);
  const fix = (v: number): string => v.toFixed(2);
  return `M${cx} ${cx} L${fix(x0)} ${fix(y0)} A${r} ${r} 0 0 1 ${fix(x1)} ${fix(y1)} Z`;
}

/** A bucket: a pail wider at the top, from y = 22 to y = 92 in the 100-unit drawing. */
const BUCKET_TOP = 22;
const BUCKET_BOTTOM = 92;
const bucketLeft = (y: number): number => 28 - (BUCKET_BOTTOM - y) / 7;
const bucketRight = (y: number): number => 100 - bucketLeft(y);
/** Band i (counted from the bottom) of d. */
function bandPath(i: number, d: number): string {
  const band = (BUCKET_BOTTOM - BUCKET_TOP) / d;
  const yb = BUCKET_BOTTOM - i * band;
  const yt = yb - band;
  const f = (v: number): string => v.toFixed(2);
  return `M${f(bucketLeft(yb))} ${f(yb)} L${f(bucketRight(yb))} ${f(yb)} L${f(bucketRight(yt))} ${f(yt)} L${f(bucketLeft(yt))} ${f(yt)} Z`;
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

// ───────────────────────── the game ─────────────────────────

interface Part { el: SVGElement; global: number }

export const createWellGame: MathGameFactory<'well'> = (env, spec) => {
  const ctx = env.ctx;
  const step = env.step;
  const guided = step === 'guided';
  const plain = step === 'plain';
  const solo = step === 'solo';
  const geo = wellGeometry(spec);
  const { op, D, A, B, poured, left } = geo;
  const C = geo.containers;
  const picture = spec.ask === 'picture';
  const bucket = op === 'convert';
  const kind = bucket ? 'bucket' : 'well';
  const pace = pourStep(D);
  const order: FieldId[] = [...spec.fields];
  const targets = wellTargets(spec);
  const targetOf = (f: FieldId): string => targets[f] ?? '';
  const hasWhole = order.includes('whole');

  // ── state ──
  const values: Record<FieldId, string> = { whole: '', n: '', d: '', an: '', ad: '', bn: '', bd: '' };
  let active: FieldId = order[0]!;
  let done = false;
  let disposed = false;
  let nudged = false;
  let helpOpen = false;
  let idleHelp = false;
  let pourStarted = false;
  let finalState: 'right' | 'reveal' | null = null;
  let lastInputAt = ctx.clock.now();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (ms: number, fn: () => void): void => {
    const t = setTimeout(() => { timers.delete(t); if (!disposed) fn(); }, ms);
    timers.add(t);
  };

  // ── wells (or buckets) ──
  const parts: Part[] = [];
  /** The colour of a part's water: the first operand's, then the second's. */
  const ownerOf = (g: number): string => {
    if (g < A) return 'a';
    if (op === '+' && g < A + B) return 'b';
    return '';
  };

  function buildContainer(index: number): HTMLElement {
    const svg = svgEl('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true', focusable: 'false' });
    const base = (index - 1) * D;
    const band = (BUCKET_BOTTOM - BUCKET_TOP) / D;
    if (bucket) {
      svg.appendChild(svgEl('path', { d: 'M24 26 C 24 -2, 76 -2, 76 26', class: 'bucket-handle' }));
      svg.appendChild(svgEl('path', {
        d: `M${bucketLeft(BUCKET_TOP)} ${BUCKET_TOP} L${bucketRight(BUCKET_TOP)} ${BUCKET_TOP} L${bucketRight(BUCKET_BOTTOM)} ${BUCKET_BOTTOM} L${bucketLeft(BUCKET_BOTTOM)} ${BUCKET_BOTTOM} Z`,
        class: 'bucket-body',
      }));
    } else {
      svg.appendChild(svgEl('circle', { cx: 50, cy: 50, r: 48, class: 'well-ring' }));
      svg.appendChild(svgEl('circle', { cx: 50, cy: 50, r: 46.5, class: 'well-bricks' }));
      svg.appendChild(svgEl('circle', { cx: 50, cy: 50, r: 43, class: 'well-hole' }));
    }
    for (let i = 0; i < D; i += 1) {
      const g = base + i;
      const p = svgEl('path', { d: bucket ? bandPath(i, D) : sectorPath(i, D), class: 'well-part', 'data-part': g, 'data-owner': ownerOf(g), style: `--i:${i}` });
      svg.appendChild(p);
      parts.push({ el: p, global: g });
    }
    if (bucket) svg.appendChild(svgEl('path', { d: `M${bucketLeft(BUCKET_TOP) - 2} ${BUCKET_TOP} L${bucketRight(BUCKET_TOP) + 2} ${BUCKET_TOP}`, class: 'bucket-rim' }));
    const numbered = guided && (bucket ? band >= MIN_NUMBERED_BAND : D <= MAX_NUMBERED_PARTS);
    if (numbered) {
      for (let i = 0; i < D; i += 1) {
        let x: number;
        let y: number;
        if (bucket) {
          x = 50;
          y = BUCKET_BOTTOM - (i + 0.5) * band;
        } else {
          const a = -Math.PI / 2 + (2 * Math.PI * (i + 0.5)) / D;
          x = 50 + 27 * Math.cos(a);
          y = 50 + 27 * Math.sin(a);
        }
        const t = svgEl('text', {
          x: x.toFixed(2), y: y.toFixed(2), class: 'well-num', 'text-anchor': 'middle', 'dominant-baseline': 'central',
          ...(bucket ? { style: `font-size:${Math.min(15, band * 0.85).toFixed(1)}px` } : {}),
        });
        t.textContent = String(base + i + 1);
        svg.appendChild(t);
      }
    }
    const aria = bucket
      ? (index === 1 ? T.bucketAria : T.bucketMoreAria)
      : (index === 1 ? T.wellAria : index === 2 ? T.well2Aria : T.wellMoreAria);
    return h('div', {
      class: ['well-wrap', index >= 2 && 'well-wrap-2', bucket && 'well-wrap-bucket'],
      testid: `well-${index}`,
      role: 'img',
      'aria-label': aria,
      'data-open': index === 1 ? 'true' : 'false',
      'data-kind': kind,
    }, svg);
  }

  const containers: HTMLElement[] = Array.from({ length: C }, (_, i) => buildContainer(i + 1));
  const rainbow = h('div', { class: 'well-rainbow', testid: 'well-rainbow', 'aria-hidden': 'true', 'data-show': 'false' });
  const wellsRow = h('div', { class: 'well-wells', 'data-kind': kind }, ...containers, rainbow);

  // ── equation and answer boxes ──
  const fracParts = (f: Fraction): HTMLElement[] => [
    h('span', { class: 'well-num-t' }, String(f.n)), h('span', { class: 'well-bar' }), h('span', { class: 'well-den-t' }, String(f.d)),
  ];
  /** The symbolic fraction of an operand (testid well-a / well-b), with the colour of its water. */
  const frac = (f: Fraction, which: 'a' | 'b', withMeta = true): HTMLElement => h('div', {
    class: ['well-frac', `well-frac-${which}`],
    testid: withMeta ? `well-${which}` : undefined,
    role: withMeta ? 'img' : undefined,
    'aria-label': withMeta ? T.fractionAria(f.n, f.d) : undefined,
  }, ...fracParts(f));
  const sign = (s: string): HTMLElement => h('span', { class: 'well-sign', 'aria-hidden': 'true' }, s);

  /** The first operand: a fraction, a mixed number (fadd.6), or only whole wells (fsub.2: 1). */
  function operandA(): HTMLElement {
    const w = spec.aWhole;
    if (w === undefined || w === 0) return frac(spec.a, 'a');
    const wholeOnly = spec.a.n === 0;
    return h('div', {
      class: ['well-mixed', 'well-mixed-a'],
      testid: 'well-a',
      role: 'img',
      'aria-label': wholeOnly ? T.wholeAria(w) : T.mixedAria(w, T.fractionAria(spec.a.n, spec.a.d)),
    }, h('span', { class: 'well-whole-t', testid: 'well-a-whole' }, String(w)), wholeOnly ? null : frac(spec.a, 'a', false));
  }

  const fieldEls: Partial<Record<FieldId, HTMLButtonElement>> = {};
  const makeField = (f: FieldId): HTMLButtonElement => {
    const owner = f === 'an' || f === 'ad' ? 'a' : f === 'bn' || f === 'bd' ? 'b' : undefined;
    const b = h('button', {
      type: 'button',
      class: 'well-field',
      testid: `well-field-${f}`,
      'data-field': f,
      'data-state': 'empty',
      'data-owner': owner,
      'aria-label': T.fieldAria(T.fieldNames[f], ''),
    }) as HTMLButtonElement;
    b.addEventListener('click', () => select(f));
    fieldEls[f] = b;
    return b;
  };
  const barEl = (): HTMLElement => h('span', { class: 'well-bar', role: 'img', 'aria-label': T.barAria });

  /** fadd.4: a bar of d parts (painted and empty) over the two boxes of its fraction. */
  const pictureColumn = (which: 'a' | 'b'): HTMLElement => {
    const f = which === 'a' ? spec.a : spec.b;
    const cells = Array.from({ length: f.d }, (_, i) => h('span', { class: 'well-pic-cell', 'data-on': i < f.n ? 'true' : 'false' }));
    const pic = h('div', {
      class: ['well-pic', `well-pic-${which}`],
      testid: `well-pic-${which}`,
      role: 'img',
      'aria-label': T.pictureAria(f.n, f.d),
      style: { '--cells': f.d },
    }, ...cells);
    const boxes = h('div', { class: ['well-frac', 'well-frac-in', `well-frac-${which}`], role: 'group' },
      makeField(which === 'a' ? 'an' : 'bn'), barEl(), makeField(which === 'a' ? 'ad' : 'bd'));
    return h('div', { class: ['well-col', `well-col-${which}`] }, pic, boxes);
  };

  const eqChildren: (HTMLElement | null)[] = [];
  if (picture) eqChildren.push(pictureColumn('a'), sign('+'), pictureColumn('b'), sign('='));
  else if (op === 'convert') eqChildren.push(operandA(), sign('='));
  else eqChildren.push(operandA(), sign(op === '-' ? MINUS : '+'), frac(spec.b, 'b'), sign('='));
  const fracAnswer = h('div', { class: ['well-frac', 'well-frac-ans'], role: 'group' }, makeField('n'), barEl(), makeField('d'));
  const answer = h('div', { class: 'well-answer', dir: 'ltr' }, hasWhole ? makeField('whole') : null, fracAnswer);
  eqChildren.push(answer);

  const fractionA = T.fractionAria(spec.a.n, spec.a.d);
  const fractionB = T.fractionAria(spec.b.n, spec.b.d);
  const operandAria = spec.aWhole && spec.aWhole > 0
    ? (spec.a.n === 0 ? T.wholeAria(spec.aWhole) : T.mixedAria(spec.aWhole, fractionA))
    : fractionA;
  const eqAria = picture ? T.stagePictureAria
    : op === '-' ? T.equationSubAria(operandAria, fractionB)
    : op === 'convert' ? T.equationConvertAria(fractionA)
    : T.equationAria(operandAria, fractionB);
  const eq = h('div', {
    class: 'well-eq',
    dir: 'ltr',
    role: 'group',
    testid: 'well-eq-row',
    'aria-label': eqAria,
    'data-ask': picture ? 'picture' : undefined,
  }, ...eqChildren);

  // ── hint line, help ──
  const hintText = picture ? T.hintPicture : op === '-' ? T.hintSub : op === 'convert' ? T.hintConvert : T.hint[spec.form];
  const hint = h('div', { class: 'well-hint', testid: 'well-hint', 'aria-live': 'polite' }, hintText);
  const bubble = h('div', { class: 'well-help-text', testid: 'well-help-text', 'aria-live': 'polite' });
  const note = h('div', { class: 'well-note', 'data-help': 'closed' }, hint, bubble);
  const helpBtn = h('button', {
    type: 'button',
    class: 'well-help',
    testid: 'well-help',
    'aria-label': T.helpAria,
    'aria-pressed': 'false',
    hidden: !guided,
  }, '🔦') as HTMLButtonElement;
  helpBtn.addEventListener('click', () => toggleHelp());

  const root = h('div', {
    class: ['well-game', `well-${step}`],
    testid: 'well-game',
    dir: 'ltr',
    role: 'group',
    'aria-label': picture ? T.stagePictureAria : op === '-' ? T.stageSubAria : op === 'convert' ? T.stageConvertAria : T.stageAria,
    'data-step': step,
    'data-form': spec.form,
    'data-op': op,
    'data-ask': picture ? 'picture' : undefined,
    style: { '--count': C, '--step': `${pace}ms` },
  }, wellsRow, eq, note, helpBtn);
  env.stage.appendChild(root);
  env.keypad(true);

  // ── view helpers ──
  const say = (text: string): void => {
    const el = h('div', { class: 'well-say', testid: 'well-say', 'aria-hidden': 'true' }, text);
    root.appendChild(el);
    later(1400, () => el.remove());
  };
  const burst = (from: Element, count: number): void => {
    if (prefersReducedMotion()) return;
    void burstFrom(root, from, { count, palette: WATER, spread: 110 });
  };
  const restart = (el: Element, cls: string, ms?: number): void => {
    el.classList.remove(cls);
    void (el as HTMLElement).offsetWidth;
    el.classList.add(cls);
    if (ms) later(ms, () => el.classList.remove(cls));
  };

  const stateOf = (f: FieldId): string => {
    if (finalState) return finalState;
    if (active === f) return 'active';
    return values[f] === '' ? 'empty' : 'filled';
  };
  function renderFields(): void {
    for (const f of order) {
      const el = fieldEls[f]!;
      el.textContent = values[f];
      el.dataset.state = stateOf(f);
      el.setAttribute('aria-label', T.fieldAria(T.fieldNames[f], values[f]));
      if (!done && active === f) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
    }
  }

  /** The parts the child wrote so far (whole × d + numerator), marked in gold in the wells. */
  function applyMarks(): void {
    const w = hasWhole ? (toNum(values.whole) ?? 0) : 0;
    const typed = w * D + (toNum(values.n) ?? 0);
    for (const p of parts) p.el.classList.toggle('is-mark', p.global < typed);
  }

  function refreshHelp(): void {
    helpBtn.hidden = done || !(guided || idleHelp || nudged);
  }

  function closeHelp(): void {
    helpOpen = false;
    bubble.textContent = '';
    note.dataset.help = 'closed';
    helpBtn.setAttribute('aria-pressed', 'false');
  }

  function helpLines(): HTMLElement[] {
    const line = (text: string): HTMLElement => h('span', { class: 'well-help-line' }, text);
    const sum = (text: string): HTMLElement => h('span', { class: 'well-help-eq', testid: 'well-help-eq', dir: 'ltr' }, text);
    if (op === '-') return [line(T.helpTakeAway), sum(`${A} ${MINUS} ${B} = ?`), line(T.helpSameSize)];
    if (op === 'convert') return [line(T.helpBuckets), sum(`${A} : ${D} = ?`), line(T.helpBucketWhole)];
    const lines = [line(picture ? T.helpPicture : T.helpCount), sum(`${A} + ${B} = ?`), line(T.helpSameSize)];
    if (C > 1) lines.push(line(T.helpFull));
    return lines;
  }

  function toggleHelp(): void {
    if (done || disposed) return;
    if (helpOpen) { closeHelp(); return; }
    helpOpen = true;
    bubble.replaceChildren(...helpLines());
    bubble.setAttribute('aria-label', T.bubbleAria);
    note.dataset.help = 'open';
    helpBtn.setAttribute('aria-pressed', 'true');
    restart(bubble, 'well-pop');
    ctx.audio.sfx('tap');
    env.helpOpened();
    startPour();   // solo: peeking at the water is the help
  }

  // ── the pour ──
  /** Container k (1-based) takes the parts of its range that are poured; a full bucket glows as one whole. */
  const fillContainer = (k: number): void => {
    const lo = (k - 1) * D;
    let n = 0;
    for (const p of parts) {
      if (p.global >= lo && p.global < lo + D && p.global < poured) { p.el.classList.add('is-full'); n += 1; }
    }
    if (bucket && n === D) containers[k - 1]!.classList.add('is-whole');
  };
  const openContainer = (k: number): void => {
    const el = containers[k - 1];
    if (!el) return;
    el.dataset.open = 'true';
    ctx.audio.sfx('well-glug');
    // a well that rises because the second operand spills over it (not because the first one is already that big)
    if (op === '+' && (k - 1) * D >= A) say(T.overflow);
  };

  /** The parts of the subtrahend: the last ones poured. */
  const drainParts = op === '-' ? parts.filter((p) => p.global >= A - B && p.global < A) : [];
  const drainOut = (): void => {
    for (const p of drainParts) { p.el.classList.remove('is-full'); p.el.classList.add('is-drained'); }
  };
  function startDrain(): void {
    for (const p of drainParts) p.el.setAttribute('data-owner', 'b');   // the subtrahend lights up in its colour
    ctx.audio.sfx('drain');
    say(T.drain);
    burst(containers[0]!, 10);
    later(DRAIN_MARK_MS, () => { drainOut(); root.dataset.pour = 'done'; });
  }

  function startPour(): void {
    if (pourStarted || disposed) return;
    pourStarted = true;
    if (prefersReducedMotion()) {
      for (let k = 1; k <= C; k += 1) { containers[k - 1]!.dataset.open = 'true'; fillContainer(k); }
      ctx.audio.sfx('well-glug');
      if (op === '-') {
        for (const p of drainParts) p.el.setAttribute('data-owner', 'b');
        drainOut();
        ctx.audio.sfx('drain');
      }
      root.dataset.pour = 'done';
      return;
    }
    let t = POUR_START_MS;
    later(t, () => {
      fillContainer(1);
      ctx.audio.sfx('well-glug');
      burst(containers[0]!, 8);
    });
    t += D * pace;
    for (let k = 2; k <= C; k += 1) {
      t += RISE_GAP_MS;
      later(t, () => openContainer(k));
      t += RISE_FILL_MS;
      later(t, () => fillContainer(k));
      if (k < C) t += D * pace;
    }
    if (op === '-') later(t + DRAIN_GAP_MS, startDrain);
    else later(t, () => { root.dataset.pour = 'done'; });
  }

  // ── input ──
  function select(f: FieldId): void {
    if (done || disposed) return;
    active = f;
    lastInputAt = ctx.clock.now();
    ctx.audio.sfx('tap');
    renderFields();
  }

  function typeDigit(ch: string): void {
    const f = active;
    const cap = fieldCap(spec, f);
    // a full box is replaced, and a lone 0 gives way to the next digit (never 05)
    const kept = values[f].length >= cap || values[f] === '0' ? '' : values[f];
    values[f] = kept + ch;
    lastInputAt = ctx.clock.now();
    const next = order[order.indexOf(f) + 1];
    if (next && boxIsComplete(spec, f, values)) active = next;
    renderFields();
    applyMarks();
  }

  function backspace(): void {
    lastInputAt = ctx.clock.now();
    let f = active;
    if (values[f] === '') {
      const prev = order[order.indexOf(f) - 1];
      if (!prev) return;
      f = prev;
      active = prev;
    }
    values[f] = values[f].slice(0, -1);
    renderFields();
    applyMarks();
  }

  function pressOk(): void {
    const empty = order.find((f) => values[f] === '');
    if (empty) {
      active = empty;
      renderFields();
      restart(fieldEls[empty]!, 'well-pulse', 400);
      return;
    }
    submit();
  }

  const answerOf = (v: Record<FieldId, string>): MathAnswer => ({
    game: 'well', whole: hasWhole ? toNum(v.whole) : null, n: toNum(v.n), d: toNum(v.d),
    ...(picture ? { addends: { an: toNum(v.an), ad: toNum(v.ad), bn: toNum(v.bn), bd: toNum(v.bd) } } : {}),
  });

  function submit(): void {
    if (done || disposed) return;
    const verdict = ctx.math.check(spec, answerOf(values));

    if (verdict.verdict === 'nudge') {
      // the right value in the wrong form: no try is used, the child writes it again
      nudged = true;
      env.nudge(verdict.reason);
      for (const f of order) values[f] = '';
      active = order[0]!;
      renderFields();
      applyMarks();
      restart(answer, 'well-shake', SHAKE_MS);
      refreshHelp();
      lastInputAt = ctx.clock.now();
      return;
    }

    done = true;
    closeHelp();
    refreshHelp();
    startPour();
    if (verdict.verdict === 'correct') {
      finalState = 'right';
      root.classList.add('is-right');
      renderFields();
      // only a well that fills up celebrates: a draining well or a bucket never does
      const full = op === '+' && poured % D === 0;
      burst(answer, 14);
      if (full) {
        rainbow.dataset.show = 'true';
        ctx.audio.sfx('fountain');
        burst(containers[0]!, 26);
        say(T.full);
      }
      env.entry(true);
      env.finish({ correct: true, revealed: false });
      return;
    }

    // a miss: the right answer is shown in the boxes, and the water pours as the proof
    finalState = 'reveal';
    for (const f of order) values[f] = targetOf(f);
    root.classList.add('is-miss');
    renderFields();
    applyMarks();
    restart(answer, 'well-shake', SHAKE_MS);
    if (verdict.misconception === 'added-denominators') hint.textContent = T.addedDenominators;
    env.entry(false);
    // the host shows the one kind line of the misconception (never "other": it has none)
    const misconception: Misconception | undefined = verdict.misconception !== 'other' ? verdict.misconception : undefined;
    env.finish({ correct: false, revealed: false, expected: verdict.expected, ...(misconception ? { misconception } : {}) });
  }

  /** A wrong answer that the checker agrees is wrong (never a nudge), for the test bridge. */
  function wrongAnswer(): Record<FieldId, string> {
    const t = (f: FieldId): string => targetOf(f);
    const num = (s: string): number => Number(s);
    const base = Object.fromEntries(order.map((f) => [f, t(f)])) as Record<FieldId, string>;
    const candidates: Record<FieldId, string>[] = [
      { ...base, d: String(num(t('d')) * 2) },
      { ...base, n: String(num(t('n')) + 1) },
      { ...base, n: String(Math.max(0, num(t('n')) - 1)) },
      { ...base, d: String(num(t('d')) + 1) },
      { ...base, whole: String((num(t('whole')) + 1) % 10) },
    ];
    const fits = (c: Record<FieldId, string>): boolean => order.every((f) => (c[f] ?? '').length <= fieldCap(spec, f));
    for (const c of candidates) {
      if (fits(c) && ctx.math.check(spec, answerOf(c)).verdict === 'wrong') return c;
    }
    return candidates[0]!;
  }

  /** Types a whole answer through the real handlers: pick the box, empty it with ⌫, type the digits. */
  function typeAll(v: Record<FieldId, string>): void {
    for (const f of order) {
      if (done) return;
      fieldEls[f]!.click();
      while (values[f] !== '') ui.onKey('back');
      for (const ch of v[f] ?? '') ui.onKey(ch as KeypadKey);
    }
    ui.onKey('ok');
  }

  const unsubscribe = plain
    ? ctx.clock.onTick((now) => {
        if (done || disposed || idleHelp) return;
        if (now - lastInputAt >= IDLE_HELP_MS) { idleHelp = true; refreshHelp(); }
      })
    : () => undefined;

  renderFields();
  if (!solo) startPour();

  const digitTap = (ch: string): MathTap => ({ testid: keypadTestid(ch as KeypadKey) });

  const ui: MathGameUi = {
    onKey(k: KeypadKey): void {
      if (done || disposed) return;
      if (k === 'back') { backspace(); return; }
      if (k === 'ok') { pressOk(); return; }
      if (helpOpen) closeHelp();   // typing is the child's next move: the help bubble makes room
      typeDigit(k);
    },
    autoAnswer(correct: boolean): void {
      if (done || disposed) return;
      typeAll(correct ? Object.fromEntries(order.map((f) => [f, targetOf(f)])) as Record<FieldId, string> : wrongAnswer());
    },
    solution(): MathTap[] {
      if (done || disposed) return [];
      const taps: MathTap[] = [];
      for (const f of order) {
        const cur = values[f];
        const tgt = targetOf(f);
        if (cur === tgt) continue;
        taps.push({ testid: `well-field-${f}` });
        let have = cur;
        if (!tgt.startsWith(cur)) {
          for (let i = 0; i < cur.length; i += 1) taps.push(digitTap('back'));
          have = '';
        }
        for (const ch of tgt.slice(have.length)) taps.push(digitTap(ch));
      }
      taps.push(digitTap('ok'));
      return taps;
    },
    wrongTap(): MathTap | null {
      if (done || disposed) return null;
      for (const f of order) {
        const cur = values[f];
        const tgt = targetOf(f);
        if (cur === tgt) continue;
        if (tgt.startsWith(cur)) return digitTap(String((Number(tgt[cur.length]) + 1) % 10));
        return digitTap('0');   // the box holds a wrong digit: any digit is a wrong move
      }
      return null;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      unsubscribe();
      for (const t of timers) clearTimeout(t);
      timers.clear();
      root.remove();
    },
  };

  return ui;
};
