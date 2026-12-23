/**
 * חוות הגדרות: the rect math game (`rect` specs, rect.1–8; phase 2, plan 2026-12-23 §B and §C; gameplay spec §2.1).
 *
 * "השטח בפנים וההיקף בחוץ": a fence (wood) goes around the pen, floor tiles go inside it, and the two never look
 * alike. The pen is drawn on top of the board and fills as the child answers:
 *   - the number boxes, exercise tiles and unit tiles of the spec's `parts` are answered in order (a part is one
 *     small step); every part is checked at once by ctx.math.checkPart (feedback within the same tap);
 *   - a right number of the area lays the floor row by row, a right number of the perimeter builds the fence post
 *     by post (a "tock" for each post), a right side (rect.3) builds that side;
 *   - on the grid levels (rect.1 area, rect.2 perimeter) the child can also build by hand: each tap on the pen lays
 *     the next floor row (skip counting 4 + 4 + 4) or builds the next side of the fence (6 + 4 + 6 + 4). The counter
 *     shows the pieces at `guided` and `plain`, and the running total at `guided` only; at `solo` it is silent;
 *   - the right value in the wrong form (the area with the length unit, rect.4–5) is a nudge: no try is used, the
 *     wrong unit is dimmed and the child picks again (ctx.math.checkPart says nudge / want-unit);
 *   - a wrong number or exercise tile is a miss at once (one try): the pen completes to show the truth, the
 *     remaining parts show their right answers, and the misconception goes to env.finish;
 *   - when every part is right the whole answer is judged by ctx.math.check, the pen completes and an animal (a blocky
 *     sheep or chicken) hops into it.
 *
 * Input: the host's digit keypad for the number boxes (a digit, ⌫, ✔), big tiles for the choices. Never a focusable
 * input. Everything is synchronous: a tap reacts within the same frame; timers only decorate (post sounds).
 *
 * Testids (stage is dir="ltr"):
 *   mx-rect         the root (div); data-ask, data-mode (floor | fence | sides | plain), data-step, data-result
 *                   (correct | wrong, after the answer), data-active = the index of the part being answered
 *   rect-plot       the plot (div: the pen and, off the grid, the side labels)
 *   rect-pen        the pen (div); data-floor / data-fence = how much is built (rows laid / sides built)
 *   rect-build      grid levels: a button over the whole plot. Tap = lay the next floor row (area) or build the
 *                   next side of the fence (perimeter). Absent on the other levels
 *   rect-floor, rect-fence, rect-animal   the floor, the fence and the animal after a right answer (divs)
 *   rect-given      the given quantities of the reverse and times levels (div, one line per number)
 *   rect-note       the strip under the plot: hint, counter, quantity tags, or the closing line (div, role=status)
 *   rect-box-<i>    the number box of part i (button). On rect.3 the boxes stand on the sides of the pen; tap one
 *                   to pick it. data-state = todo | active | ok | miss | truth
 *   rect-opt-<k>    the k-th choice of the part being answered (button): exercise tiles, unit tiles, rect.8's number
 *                   tiles. data-state = free | tried | ok | wrong. Only the active part's choices exist
 *   rect-chip-<i>   the finished exercise or unit tile of part i (div)
 *   rect-tag-<q>    a finished quantity ("שטח 12 סמ״ר"); q = area | perimeter | side (div)
 *
 * The verdict always comes from ctx.math (checkPart per part, check for the whole). This file reads the spec's
 * answers only to reveal the truth after a miss and to drive the test bridge, never to decide right or wrong.
 */
import type { MathAnswer, MathCheck, MathPart, PartValue, RectSpec, UnitTag } from '../../../core/types';
import { MATH_RECT as T } from '../../../i18n/math/rect';
import { burstFrom, PARTICLE_PALETTES } from '../../components/feedback';
import { h, pulse } from '../../dom';
import { keypadTestid } from './game-api';
import type { KeypadKey, MathGameFactory, MathGameMeta, MathGameUi, MathTap } from './game-api';
import './rect.css';

// ───────────────────────── pure parts (exported for the tests) ─────────────────────────

/** The Hebrew name of a unit: the family's length unit, or its square unit. '' for a word unit or an unknown key. */
export function unitName(family: string, square: boolean): string {
  return T.units[square ? `${family}-sq` : family] ?? '';
}

/** The text of a { term } tile (a key the i18n names: 'cm', 'cm-sq', …). '' if the key is unknown. */
export function termName(term: string): string {
  return T.units[term] ?? '';
}

/** The printed unit of a number part (nothing for a word unit: rect parts never carry one). */
function unitOfTag(tag: UnitTag | undefined): string {
  return tag && 'family' in tag ? unitName(tag.family, tag.square) : '';
}

/** The unit key of a number part's printed unit ('cm', 'cm-sq'; '' for none). */
function unitKeyOfTag(tag: UnitTag | undefined): string {
  return tag && 'family' in tag ? (tag.square ? `${tag.family}-sq` : tag.family) : '';
}

/** The quantity a part key belongs to: 'area-exercise' → 'area', 'side-2' → 'side', 'side' → 'side'. */
export function quantityOf(key: string): 'area' | 'perimeter' | 'side' {
  if (key.startsWith('area')) return 'area';
  if (key.startsWith('perimeter')) return 'perimeter';
  return 'side';
}

const isExerciseKey = (key: string): boolean => key.endsWith('-exercise');
const isUnitKey = (key: string): boolean => key.endsWith('-unit');

/** The parts of one little exercise: its exercise tile, its number box, its unit tile (any may be missing). */
export interface PartGroup { id: string; parts: number[] }

/** Consecutive parts with the same group id belong together: area-exercise, area, area-unit. */
export function rectGroups(parts: readonly MathPart[]): PartGroup[] {
  const out: PartGroup[] = [];
  parts.forEach((p, i) => {
    const id = p.key.replace(/-(exercise|unit)$/, '');
    const last = out[out.length - 1];
    if (last && last.id === id) last.parts.push(i);
    else out.push({ id, parts: [i] });
  });
  return out;
}

/** The given quantities of a spec as separate lines (one number per line; the i18n sentences). */
export function givenLines(spec: RectSpec): string[] {
  const len = spec.unit;
  const sq = `${spec.unit}-sq`;
  const g = spec.given;
  switch (spec.ask) {
    case 'reverse-square':
      return g.perimeter !== undefined ? [T.given.squarePerimeter(g.perimeter, len)] : g.area !== undefined ? [T.given.squareArea(g.area, sq)] : [];
    case 'reverse-rect':
      return [
        g.area !== undefined ? T.given.rectArea(g.area, sq) : g.perimeter !== undefined ? T.given.rectPerimeter(g.perimeter, len) : '',
        g.side !== undefined ? T.given.oneSide(g.side, len) : '',
      ].filter((s) => s !== '');
    case 'times':
      return [g.side !== undefined ? T.given.width(g.side, len) : '', g.factor !== undefined ? T.given.times(g.factor) : ''].filter((s) => s !== '');
    default: return [];
  }
}

/** The right answer as digits and math signs, for the host's feedback after a miss. */
function expectedOf(spec: RectSpec): string {
  if (spec.ask === 'sides') return spec.parts.flatMap((p) => (p.kind === 'number' ? [String(p.answer)] : [])).join(', ');
  for (let i = spec.parts.length - 1; i >= 0; i -= 1) {
    const p = spec.parts[i]!;
    if (p.kind === 'number') return String(p.answer);
    if (p.kind === 'tile') {
      const o = p.options[p.answer];
      if (o && 'math' in o) return o.math;
    }
  }
  return '';
}

/** Host texts (prompt, the right answer after a miss, scene strip). */
export const rectMeta: MathGameMeta<'rect'> = {
  prompt: (spec: RectSpec) => T.prompts[spec.ask] ?? T.prompt,
  expected: expectedOf,
  scene: 'farm',
};

/** The posts of one fence post-sound burst: one "tock" every this many ms. */
const TOCK_MS = 55;
/** A box shows at most this many digits more than the right answer has. */
const EXTRA_DIGITS = 1;
const MAX_DIGITS = 5;

type Show = 'todo' | 'ok' | 'miss' | 'truth';
type Mode = 'floor' | 'fence' | 'sides' | 'plain';

export const createRectGame: MathGameFactory<'rect'> = (env, spec: RectSpec): MathGameUi => {
  const { ctx } = env;
  const parts = spec.parts;
  const n = parts.length;
  const groups = rectGroups(parts);
  const groupOfPart = (i: number): PartGroup | undefined => groups.find((g) => g.parts.includes(i));
  const mode: Mode = spec.ask === 'sides' ? 'sides' : spec.grid && spec.ask === 'area' ? 'floor' : spec.grid && spec.ask === 'perimeter' ? 'fence' : 'plain';
  const hasNumber = parts.some((p) => p.kind === 'number');
  const lenName = unitName(spec.unit, false);

  // per-part state
  const show: Show[] = parts.map(() => 'todo');
  const typed: string[] = parts.map(() => '');
  /** The value the child gave (a number, or the option index for a tile); null until a part is accepted. */
  const values: PartValue[] = parts.map(() => null);
  /** Options already tried and rejected (a nudge) per tile part. */
  const tried: Set<number>[] = parts.map(() => new Set<number>());
  /** The wrong option of the missed tile (shown with the truth). */
  const wrongPick: (number | null)[] = parts.map(() => null);
  let active = 0;
  let done = false;
  let disposed = false;
  let missAt = -1;
  /** Build-by-hand state (grid levels): rows laid, sides built, pieces counted. */
  let laid = 0;
  const fenced = [false, false, false, false];
  let floored = false;
  const pieces: number[] = [];
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number): void => {
    const id = setTimeout(() => { timers.delete(id); if (!disposed) fn(); }, ms);
    timers.add(id);
  };

  const firstTodo = (): number => show.findIndex((s) => s === 'todo');
  active = Math.max(0, firstTodo());

  // ───────────── the pen ─────────────

  const sideLen = (s: number): number => (s % 2 === 0 ? spec.w : spec.h);
  /** Elements of each fence side (segments on the grid, one rail off it) and each floor row. */
  const sideEls: HTMLElement[][] = [[], [], [], []];
  const floorRows: HTMLElement[][] = [];

  const penStyle = { '--w': spec.w, '--h': spec.h };
  const pen = h('div', { class: ['rc-pen', spec.grid ? 'is-grid' : 'is-free', spec.shape === 'square' && 'is-square'], testid: 'rect-pen', style: penStyle, 'data-floor': '0', 'data-fence': '0' });
  const floor = h('div', { class: 'rc-floor', testid: 'rect-floor' });
  const fence = h('div', { class: 'rc-fence', testid: 'rect-fence' });
  if (spec.grid) {
    for (let r = 0; r < spec.h; r += 1) {
      const row: HTMLElement[] = [];
      for (let c = 0; c < spec.w; c += 1) {
        const tile = h('i', { class: 'rc-tile', 'data-row': String(r), 'data-col': String(c), style: { '--c': c } });
        row.push(tile);
        floor.appendChild(tile);
      }
      floorRows.push(row);
    }
    for (let s = 0; s < 4; s += 1) {
      for (let k = 0; k < sideLen(s); k += 1) {
        const seg = h('i', { class: 'rc-seg', 'data-side': String(s), style: { '--i': k, '--k': k, '--s': s } });
        sideEls[s]!.push(seg);
        fence.appendChild(seg);
      }
    }
  } else {
    for (let s = 0; s < 4; s += 1) {
      const rail = h('i', { class: 'rc-rail', 'data-side': String(s), style: { '--s': s } });
      sideEls[s]!.push(rail);
      fence.appendChild(rail);
    }
    floorRows.push([floor]);
  }
  for (let c = 0; c < 4; c += 1) fence.appendChild(h('i', { class: 'rc-corner', 'data-corner': String(c) }));
  pen.append(floor, fence);
  if (!spec.grid) pen.appendChild(h('span', { class: 'rc-shape-name', dir: 'rtl', 'aria-hidden': 'true' }, T.shape[spec.shape]));

  const setPenData = (): void => {
    pen.dataset.floor = String(floored ? floorRows.length : laid);
    pen.dataset.fence = String(fenced.filter(Boolean).length);
  };

  function buildSide(s: number, delay = 0): void {
    if (fenced[s]) return;
    fenced[s] = true;
    for (const el of sideEls[s]!) el.classList.add('is-built');
    const len = sideEls[s]!.length;
    // post by post: the first tock at once, the rest every TOCK_MS
    for (let k = 0; k < len; k += 1) {
      const at = delay + k * TOCK_MS;
      if (at === 0) ctx.audio.sfx('fence-tock');
      else later(() => ctx.audio.sfx('fence-tock'), at);
    }
    setPenData();
  }

  function buildFence(): void {
    let delay = 0;
    for (let s = 0; s < 4; s += 1) {
      if (!fenced[s]) { buildSide(s, delay); delay += sideEls[s]!.length * TOCK_MS; }
    }
    setPenData();
  }

  function layRows(upTo: number): void {
    for (let r = laid; r < upTo; r += 1) for (const el of floorRows[r] ?? []) el.classList.add('is-laid');
    laid = Math.max(laid, upTo);
    setPenData();
  }

  function fillFloor(): void {
    if (floored) return;
    layRows(floorRows.length);
    floor.classList.add('is-laid');
    floored = true;
    setPenData();
  }

  // ───────────── the DOM ─────────────

  const labelEls = [0, 1, 2, 3].map((s) => h('div', { class: ['rc-lab', `rc-lab-${s}`], 'data-side': String(s) }));
  const plot = h('div', { class: ['rc-plot', spec.grid && 'is-grid-plot'], testid: 'rect-plot', role: 'group', 'aria-label': T.plotAria(T.shape[spec.shape]) });
  if (spec.grid) {
    plot.appendChild(pen);
  } else {
    plot.append(labelEls[0]!, labelEls[3]!, pen, labelEls[1]!, labelEls[2]!);
  }
  const buildBtn = mode === 'floor' || mode === 'fence'
    ? h('button', {
      type: 'button',
      class: 'rc-build',
      tabindex: '-1',
      testid: 'rect-build',
      'aria-label': mode === 'floor' ? T.buildFloorAria : T.buildFenceAria,
      onclick: build,
    })
    : null;
  if (buildBtn) plot.appendChild(buildBtn);

  const lines = givenLines(spec);
  const givenEl = h('div', { class: 'rc-given', testid: 'rect-given', dir: 'rtl', hidden: lines.length === 0 },
    ...lines.map((t) => h('div', { class: 'rc-line' }, t)));
  const strip = h('div', { class: 'rc-strip', testid: 'rect-note', role: 'status', 'aria-live': 'polite' });
  const sheet = h('div', { class: 'rc-sheet', hidden: mode === 'sides' });

  const root = h('div', {
    class: ['mx-rect', `is-${spec.shape}`],
    testid: 'mx-rect',
    dir: 'ltr',
    'data-item': spec.itemId,
    'data-ask': spec.ask,
    'data-mode': mode,
    'data-step': spec.step,
  }, plot, givenEl, strip, sheet);
  env.stage.appendChild(root);
  env.keypad(hasNumber);

  // ───────────── drawing the state (synchronous) ─────────────

  const stateAttr = (i: number): string => (show[i] === 'todo' ? (i === active && !done ? 'active' : 'todo') : String(show[i]));

  /** A tile's text: a math string stays as written (always an LTR box), a term is its Hebrew name. */
  function optText(p: Extract<MathPart, { kind: 'tile' }>, k: number): string {
    const o = p.options[k];
    return o === undefined ? '' : 'math' in o ? o.math : termName(o.term);
  }

  function numberBox(i: number, inPlot: boolean): HTMLElement {
    const p = parts[i] as Extract<MathPart, { kind: 'number' }>;
    const st = stateAttr(i);
    const text = show[i] === 'ok' ? String(values[i]) : show[i] === 'miss' || show[i] === 'truth' ? String(p.answer) : typed[i]!;
    const name = inPlot ? T.sideNames[Number(p.key.slice('side-'.length))] ?? '' : T.names[quantityOf(p.key)];
    const box = h('button', {
      type: 'button',
      class: ['rc-box', inPlot && 'is-on-side'],
      tabindex: '-1',
      testid: `rect-box-${i}`,
      'data-part': String(i),
      'data-state': st,
      ...(show[i] === 'miss' && typed[i] !== '' ? { 'data-wrong': typed[i] } : {}),
      disabled: show[i] !== 'todo',
      'aria-label': inPlot ? T.sideBoxAria(name, text) : T.boxAria(name, text),
      onclick: () => selectPart(i),
    },
    h('span', { class: 'rc-digits', dir: 'ltr' }, text),
    st === 'active' ? h('i', { class: 'rc-caret', 'aria-hidden': 'true' }) : null);
    return box;
  }

  function optionButtons(i: number): HTMLElement[] {
    const p = parts[i] as Extract<MathPart, { kind: 'tile' }>;
    return p.options.map((_, k) => {
      const isRight = (show[i] === 'ok' && values[i] === k) || ((show[i] === 'miss' || show[i] === 'truth') && k === p.answer);
      const isWrong = show[i] === 'miss' && wrongPick[i] === k;
      const isTried = tried[i]!.has(k);
      const text = optText(p, k);
      const math = 'math' in (p.options[k] ?? {});
      return h('button', {
        type: 'button',
        class: ['rc-opt', math ? 'is-math' : 'is-term'],
        tabindex: '-1',
        testid: `rect-opt-${k}`,
        'data-part': String(i),
        'data-state': isRight ? 'ok' : isWrong ? 'wrong' : isTried ? 'tried' : 'free',
        disabled: show[i] !== 'todo' || isTried,
        'aria-label': T.choiceAria(text),
        onclick: () => pick(i, k),
      }, h('span', { class: 'rc-opt-text', dir: math ? 'ltr' : 'rtl' }, text));
    });
  }

  /** The finished tile of part i as a small chip (an exercise "6 × 2", a unit "סמ״ר"). */
  function chipOf(i: number): HTMLElement {
    const p = parts[i] as Extract<MathPart, { kind: 'tile' }>;
    const k = show[i] === 'ok' ? Number(values[i]) : p.answer;
    const text = optText(p, k);
    return h('div', { class: ['rc-chip', isUnitKey(p.key) ? 'is-unit' : 'is-ex'], testid: `rect-chip-${i}`, 'data-state': show[i], 'aria-label': T.choiceAria(text) },
      h('span', { class: 'rc-chip-text', dir: 'ltr' }, text));
  }

  function renderLabels(): void {
    if (spec.grid) return;
    for (let s = 0; s < 4; s += 1) {
      const cell = labelEls[s]!;
      const boxIdx = parts.findIndex((p) => p.kind === 'number' && p.key === `side-${s}`);
      if (boxIdx >= 0) {
        cell.replaceChildren(numberBox(boxIdx, true), h('span', { class: 'rc-unit', dir: 'rtl' }, unitOfTag((parts[boxIdx] as Extract<MathPart, { kind: 'number' }>).unit)));
        cell.dataset.kind = 'box';
      } else if (spec.labels.includes(s)) {
        const v = sideLen(s);
        cell.replaceChildren(h('div', { class: 'rc-label', role: 'img', 'aria-label': T.sideLabelAria(T.sideNames[s] ?? '', v, spec.unit) },
          h('span', { class: 'rc-num', dir: 'ltr' }, String(v)), h('span', { class: 'rc-unit', dir: 'rtl' }, lenName)));
        cell.dataset.kind = 'label';
      } else {
        cell.replaceChildren();
        cell.dataset.kind = 'none';
      }
    }
  }

  /** The finished number of group g as a tag with its unit (the unit tile's pick once it is answered). */
  function tagOf(g: PartGroup): HTMLElement | null {
    const q = quantityOf(g.id);
    if (mode === 'sides') return null;
    const numI = g.parts.find((i) => parts[i]!.kind === 'number' || (parts[i]!.kind === 'tile' && !isExerciseKey(parts[i]!.key) && !isUnitKey(parts[i]!.key)));
    if (numI === undefined || show[numI] !== 'ok') return null;
    const p = parts[numI]!;
    const value = p.kind === 'number' ? String(values[numI]) : optText(p as Extract<MathPart, { kind: 'tile' }>, Number(values[numI]));
    const unitI = g.parts.find((i) => parts[i]!.kind === 'tile' && isUnitKey(parts[i]!.key));
    let unitKey = p.kind === 'number' ? unitKeyOfTag(p.unit) : q === 'area' ? `${spec.unit}-sq` : spec.unit;
    if (unitI !== undefined) {
      const up = parts[unitI] as Extract<MathPart, { kind: 'tile' }>;
      const o = show[unitI] === 'ok' ? up.options[Number(values[unitI])] : undefined;
      unitKey = o && 'term' in o ? o.term : '';
    }
    const unit = termName(unitKey);
    return h('div', { class: ['rc-tag', `is-${q}`], testid: `rect-tag-${q}`, 'aria-label': T.tagAria(T.names[q], value, unitKey) },
      h('span', { class: 'rc-tag-name', dir: 'rtl' }, T.names[q]),
      h('span', { class: 'rc-num', dir: 'ltr' }, value),
      unit ? h('span', { class: 'rc-unit', dir: 'rtl' }, unit) : null);
  }

  /** The counter of the build-by-hand levels: 4 + 4 + 4 (and, at guided, = 12). */
  function counterEl(): HTMLElement {
    const sum = pieces.reduce((a, b) => a + b, 0);
    const kids: (HTMLElement | string)[] = [];
    pieces.forEach((v, k) => {
      if (k > 0) kids.push(h('span', { class: 'rc-plus' }, '+'));
      kids.push(h('span', { class: 'rc-num' }, String(v)));
    });
    if (spec.step === 'guided') kids.push(h('span', { class: 'rc-plus' }, '='), h('span', { class: 'rc-num is-total' }, String(sum)));
    return h('div', { class: 'rc-count', dir: 'ltr' }, ...kids);
  }

  function renderStrip(): void {
    strip.replaceChildren();
    if (done) {
      strip.appendChild(h('div', { class: 'rc-closing', dir: 'rtl' }, root.dataset.result === 'correct' ? T.note.right : T.note.wrong));
      return;
    }
    const tags = groups.map(tagOf).filter((t): t is HTMLElement => t !== null);
    if (tags.length > 0) {
      strip.append(...tags);
    } else if (pieces.length > 0 && spec.step !== 'solo') {
      strip.appendChild(counterEl());
    } else if (pieces.length === 0 && mode === 'floor') {
      strip.appendChild(h('div', { class: 'rc-hint', dir: 'rtl' }, T.hintFloor));
    } else if (pieces.length === 0 && mode === 'fence') {
      strip.appendChild(h('div', { class: 'rc-hint', dir: 'rtl' }, T.hintFence));
    }
  }

  function focusGroup(): PartGroup | undefined {
    if (!done && active >= 0 && active < n) return groupOfPart(active);
    if (missAt >= 0) return groupOfPart(missAt);
    return groups[groups.length - 1];
  }

  function renderSheet(): void {
    sheet.replaceChildren();
    if (mode === 'sides') return;
    const g = focusGroup();
    if (!g) return;
    const exI = g.parts.find((i) => parts[i]!.kind === 'tile' && isExerciseKey(parts[i]!.key));
    const numI = g.parts.find((i) => parts[i]!.kind === 'number');
    const unitI = g.parts.find((i) => parts[i]!.kind === 'tile' && isUnitKey(parts[i]!.key));
    const answerTileI = g.parts.find((i) => parts[i]!.kind === 'tile' && !isExerciseKey(parts[i]!.key) && !isUnitKey(parts[i]!.key));
    const isActive = (i: number | undefined): boolean => i !== undefined && !done && i === active && show[i] === 'todo';

    if (exI !== undefined) {
      if (isActive(exI) || show[exI] === 'miss') sheet.appendChild(h('div', { class: 'rc-choices is-ex', role: 'group', 'aria-label': T.choicesAria }, ...optionButtons(exI)));
      else sheet.appendChild(h('div', { class: 'rc-chiprow' }, chipOf(exI)));
    }
    if (answerTileI !== undefined) {
      sheet.appendChild(h('div', { class: 'rc-choices is-numbers', role: 'group', 'aria-label': T.choicesAria }, ...optionButtons(answerTileI)));
    }
    if (numI !== undefined && !isActive(exI)) {
      const np = parts[numI] as Extract<MathPart, { kind: 'number' }>;
      const eq = h('div', { class: 'rc-eq', dir: 'ltr' },
        h('span', { class: 'rc-name', dir: 'rtl' }, T.names[quantityOf(np.key)]),
        h('span', { class: 'rc-eqsign', 'aria-hidden': 'true' }, '='),
        numberBox(numI, false));
      if (unitI !== undefined) {
        if (isActive(unitI)) eq.appendChild(h('div', { class: 'rc-choices is-units', role: 'group', 'aria-label': T.choicesAria }, ...optionButtons(unitI)));
        else if (show[unitI] === 'todo') eq.appendChild(h('span', { class: 'rc-unit is-pending', 'aria-hidden': 'true' }, '?'));
        else eq.appendChild(chipOf(unitI));
      } else {
        eq.appendChild(h('span', { class: 'rc-unit', dir: 'rtl' }, unitOfTag(np.unit)));
      }
      sheet.appendChild(eq);
    }
  }

  function render(): void {
    root.dataset.active = String(done ? -1 : active);
    renderLabels();
    renderSheet();
    renderStrip();
  }

  // ───────────── building by hand (grid levels) ─────────────

  function build(): void {
    if (done || disposed) return;
    if (mode === 'floor') {
      if (laid >= floorRows.length) return;
      layRows(laid + 1);
      pieces.push(spec.w);
      ctx.audio.sfx('tile-slap');
    } else if (mode === 'fence') {
      const s = fenced.findIndex((f) => !f);
      if (s < 0) return;
      buildSide(s);
      pieces.push(sideLen(s));
    } else {
      return;
    }
    pulse(pen, 'rc-bump', 220);
    renderStrip();
  }

  // ───────────── answering ─────────────

  const capOf = (i: number): number => Math.min(MAX_DIGITS, String((parts[i] as Extract<MathPart, { kind: 'number' }>).answer).length + EXTRA_DIGITS);

  function selectPart(i: number): void {
    if (done || disposed || mode !== 'sides') return;
    if (show[i] !== 'todo' || parts[i]!.kind !== 'number' || i === active) return;
    typed[active] = '';
    active = i;
    ctx.audio.sfx('tap');
    render();
  }

  function typeDigit(d: string): void {
    const i = active;
    if (parts[i]?.kind !== 'number') return;
    const cur = typed[i]!;
    if (cur.length >= capOf(i) && cur !== '0') return;
    typed[i] = cur === '0' ? d : cur + d;
    render();
  }

  function backspace(): void {
    if (parts[active]?.kind !== 'number') return;
    typed[active] = typed[active]!.slice(0, -1);
    render();
  }

  function submitNumber(): void {
    const i = active;
    if (parts[i]?.kind !== 'number') return;
    if (typed[i] === '') {
      const box = sheet.querySelector<HTMLElement>(`[data-testid="rect-box-${i}"]`) ?? labelEls.flatMap((c) => [...c.querySelectorAll<HTMLElement>(`[data-testid="rect-box-${i}"]`)])[0];
      if (box) pulse(box, 'rc-nope', 400);
      return;
    }
    judgePart(i, Number(typed[i]));
  }

  function pick(i: number, k: number): void {
    if (done || disposed || i !== active || show[i] !== 'todo' || parts[i]!.kind !== 'tile') return;
    if (tried[i]!.has(k)) return;
    judgePart(i, k);
  }

  function judgePart(i: number, value: number): void {
    const verdict: MathCheck = ctx.math.checkPart(spec, i, value);
    if (verdict.verdict === 'correct') { accept(i, value); return; }
    if (verdict.verdict === 'nudge') {
      // the right value in the wrong form: no try is used
      if (parts[i]!.kind === 'tile') tried[i]!.add(value); else typed[i] = '';
      ctx.audio.sfx('tap');
      env.nudge(verdict.reason);
      render();
      pulse(sheet, 'rc-wobble', 350);
      return;
    }
    miss(i, value, verdict);
  }

  function accept(i: number, value: number): void {
    show[i] = 'ok';
    values[i] = value;
    const p = parts[i]!;
    const isQuantity = p.kind === 'number' || (p.kind === 'tile' && !isExerciseKey(p.key) && !isUnitKey(p.key));
    if (isQuantity) {
      const q = quantityOf(p.key);
      if (q === 'area') { fillFloor(); ctx.audio.sfx('tile-slap'); }
      else if (q === 'perimeter') { buildFence(); }
      else if (/^side-\d$/.test(p.key)) { buildSide(Number(p.key.slice('side-'.length))); }
      else { ctx.audio.sfx('place'); }
      pulse(pen, 'rc-bump', 260);
    } else {
      ctx.audio.sfx('place');
    }
    const next = firstTodo();
    if (next < 0) { render(); conclude(); return; }
    active = next;
    render();
    pulse(sheet, 'rc-pop', 300);
  }

  /** Every part is right: the whole answer is judged once, by ctx.math.check. */
  function conclude(): void {
    const answer: MathAnswer = { game: 'rect', parts: [...values] };
    const verdict = ctx.math.check(spec, answer);
    if (verdict.verdict === 'correct') { celebrate(); return; }
    if (verdict.verdict === 'nudge') {
      // not part of this game's rules (every part was accepted), but a nudge never uses the try: reopen the last part
      const last = n - 1;
      show[last] = 'todo';
      values[last] = null;
      typed[last] = '';
      active = last;
      env.nudge(verdict.reason);
      render();
      return;
    }
    const first = verdict.cells?.find((c) => c.row === 'part')?.col ?? n - 1;
    show[first] = 'todo';
    miss(first, Number(values[first] ?? -1), verdict);
  }

  function expectedAt(i: number): string {
    const p = parts[i];
    if (!p) return '';
    if (p.kind === 'number') return String(p.answer);
    if (p.kind === 'tile') {
      const o = p.options[p.answer];
      return o && 'math' in o ? o.math : '';
    }
    return '';
  }

  /** A wrong number or tile: the try is used. The pen completes with the truth, the other parts show theirs. */
  function miss(i: number, value: number, verdict: Extract<MathCheck, { verdict: 'wrong' }>): void {
    done = true;
    missAt = i;
    show[i] = 'miss';
    if (parts[i]!.kind === 'tile') wrongPick[i] = value; else typed[i] = String(value);
    for (let j = 0; j < n; j += 1) if (show[j] === 'todo') show[j] = 'truth';
    root.dataset.result = 'wrong';
    root.classList.add('is-answered');
    fillFloor();
    buildFence();
    render();
    pulse(plot, 'rc-shake', 500);
    env.entry(false);
    env.finish({
      correct: false,
      revealed: false,
      expected: expectedAt(i),
      partResults: show.map((s) => s === 'ok'),
      ...(verdict.misconception ? { misconception: verdict.misconception } : {}),
    });
  }

  function celebrate(): void {
    done = true;
    root.dataset.result = 'correct';
    root.classList.add('is-answered');
    fillFloor();
    buildFence();
    const kind = spec.seed % 2 === 0 ? 'sheep' : 'chicken';
    const animal = h('div', { class: ['rc-animal', 'is-hopping'], testid: 'rect-animal', 'data-kind': kind, role: 'img', 'aria-label': T.animalAria[kind] },
      h('i', { class: 'an-body' }), h('i', { class: 'an-head' }), h('i', { class: 'an-leg an-leg-a' }), h('i', { class: 'an-leg an-leg-b' }));
    pen.appendChild(animal);
    render();
    ctx.audio.sfx('high-five');
    void burstFrom(root, pen, { count: 22, palette: PARTICLE_PALETTES.gold, spread: 130 });
    env.entry(true);
    env.finish({ correct: true, revealed: false, partResults: parts.map(() => true) });
  }

  // ───────────── test bridge ─────────────

  const digitTap = (ch: string): MathTap => ({ testid: keypadTestid(ch as KeypadKey) });

  /** The taps that solve the exercise from the current state (the active part first, then the others in order). */
  function solution(): MathTap[] {
    if (done || disposed) return [];
    const taps: MathTap[] = [];
    const order = [active, ...parts.map((_, i) => i).filter((i) => i !== active && show[i] === 'todo')];
    order.forEach((i, at) => {
      const p = parts[i]!;
      if (show[i] !== 'todo') return;
      if (p.kind === 'number') {
        const target = String(p.answer);
        let cur = at === 0 ? typed[i]! : '';
        if (!target.startsWith(cur)) {
          for (let b = 0; b < cur.length; b += 1) taps.push(digitTap('back'));
          cur = '';
        }
        for (const ch of target.slice(cur.length)) taps.push(digitTap(ch));
        taps.push(digitTap('ok'));
      } else if (p.kind === 'tile') {
        taps.push({ testid: `rect-opt-${p.answer}` });
      }
    });
    return taps;
  }

  /** One tap that is wrong for the next expected entry (a wrong tile, a wrong digit; null when nothing applies). */
  function wrongTap(): MathTap | null {
    if (done || disposed) return null;
    const p = parts[active];
    if (!p) return null;
    if (p.kind === 'tile') {
      const options = p.options.map((_, k) => k).filter((k) => k !== p.answer && !tried[active]!.has(k));
      const miss1 = options.find((k) => ctx.math.checkPart(spec, active, k).verdict === 'wrong');
      const any = miss1 ?? options.find((k) => ctx.math.checkPart(spec, active, k).verdict !== 'correct');
      return any === undefined ? null : { testid: `rect-opt-${any}` };
    }
    if (p.kind !== 'number') return null;
    const target = String(p.answer);
    const cur = typed[active]!;
    if (cur === target) return digitTap('back');
    if (target.startsWith(cur)) return digitTap(String((Number(target[cur.length]) + 1) % 10));
    return digitTap('0');
  }

  /** Performs one tap through the same handlers as a real tap. */
  function perform(t: MathTap): void {
    const key = /^mkey-(\d|back|ok)$/.exec(t.testid);
    if (key) { onKey(key[1] as KeypadKey); return; }
    const opt = /^rect-opt-(\d+)$/.exec(t.testid);
    if (opt) { pick(active, Number(opt[1])); return; }
    const box = /^rect-box-(\d+)$/.exec(t.testid);
    if (box) selectPart(Number(box[1]));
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
    // wrong: go on right until a part that can be missed, and miss it (a unit slip is only a nudge)
    let guard = 0;
    while (!done && active >= 0 && guard < 40) {
      guard += 1;
      const p = parts[active]!;
      if (p.kind === 'number') {
        while (typed[active] !== '') onKey('back');
        for (const ch of String(p.answer + 1)) onKey(ch as KeypadKey);
        onKey('ok');
      } else if (p.kind === 'tile') {
        const bad = p.options.map((_, k) => k).find((k) => ctx.math.checkPart(spec, active, k).verdict === 'wrong');
        pick(active, bad ?? p.answer);
      } else {
        break;
      }
    }
  }

  /** The host's keypad keys: only a number box listens; a tile part pulses its choices as a hint. */
  function onKey(k: KeypadKey): void {
    if (done || disposed) return;
    if (parts[active]?.kind !== 'number') {
      const choices = sheet.querySelector<HTMLElement>('.rc-choices');
      if (choices) pulse(choices, 'rc-wobble', 350);
      return;
    }
    if (k === 'back') backspace();
    else if (k === 'ok') submitNumber();
    else typeDigit(k);
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    for (const id of timers) clearTimeout(id);
    timers.clear();
    root.remove();
  }

  render();
  return { onKey, autoAnswer, solution, wrongTap, dispose };
};
