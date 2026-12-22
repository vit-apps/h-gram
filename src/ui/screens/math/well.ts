/**
 * מילוי הבאר: adding fractions with the same denominator as a math game plug-in (screens-dev U5; gameplay §7.5).
 *
 * A round well is split into d parts. The two addends pour in as two colours of water (first a, then b); when
 * the sum is above one, the first well overflows and a second well rises from the ground for the rest. The child
 * writes the sum in boxes (the fraction bar between the numerator and the denominator, a whole box in front
 * on the mixed-number level) on the host's digit keypad:
 *   - a digit goes into the active box; a numerator that cannot grow any more moves the child on by itself;
 *     tapping a box picks it; ⌫ deletes (an empty box steps back to the one before); ✔ jumps to the first empty
 *     box, or judges the answer when every box is filled.
 *   - as the child writes, the parts they wrote are marked in gold in the wells, so the water they see and the
 *     number they write can be compared (the level "settles").
 *   - the verdict always comes from ctx.math.check (gameplay §0.1): a wrong value is a miss at once (one try);
 *     the right value in the wrong form (11/8 where a mixed number is asked) is a nudge: no try is used, the
 *     boxes are emptied and the child writes it again.
 *
 * Steps: guided numbers the parts and always offers help (🔦); plain offers help after 15 s without input;
 * solo keeps the wells empty until the answer (the water pours in afterwards as proof) and offers help only
 * after a nudge, where opening it pours the water so the child can count.
 *
 * Math rows are laid out left to right (dir="ltr") inside the RTL UI; digits use the clear font at 40 px or more.
 * There is no focusable text field here: the boxes are plain buttons.
 */
import type { Fraction, MathAnswer, WellSpec } from '../../../core/types';
import { MATH_WELL as T } from '../../../i18n/math/well';
import { burstFrom } from '../../components/feedback';
import { h, prefersReducedMotion } from '../../dom';
import { keypadTestid } from './game-api';
import type { KeypadKey, MathGameFactory, MathGameUi, MathTap } from './game-api';
import './well.css';

/** Plain only: the help appears after this long without input (gameplay §2.4). */
export const IDLE_HELP_MS = 15000;
/** Water pours into one part after another at this pace. */
export const POUR_STEP_MS = 90;
/** The pour starts this long after the game appears. */
const POUR_START_MS = 40;
/** Pause between the first well being full and the second one rising. */
const RISE_GAP_MS = 260;
/** The second well fills this long after it rose. */
const RISE_FILL_MS = 200;
const SHAKE_MS = 500;

type FieldId = 'whole' | 'n' | 'd';

const WATER = ['#3fa0ff', '#8fd0ff', '#d6efff', '#7ce04a'];
const SVG_NS = 'http://www.w3.org/2000/svg';

// ───────────────────────── pure parts ─────────────────────────

/** The text a child writes in each box for the right answer. Boxes the level does not show are never read. */
export function wellTargets(spec: WellSpec): Record<FieldId, string> {
  const e = spec.expected;
  const hasWhole = spec.fields.includes('whole');
  return {
    whole: String(e.whole),
    // without a whole box the whole number is written as a fraction: a full well is 8/8
    n: String(hasWhole ? e.n : e.whole * e.d + e.n),
    d: String(e.d),
  };
}

/**
 * How many digits a box takes. The whole box one. The denominator two, so that 10 (and the mistake 2/8 + 3/8 =
 * 5/16) can be written. The numerator one digit, unless the parts add up to ten or more (then a right or a nudged
 * answer such as 11/8 needs two).
 */
export function fieldCap(spec: WellSpec, f: FieldId): number {
  if (f === 'whole') return 1;
  if (f === 'd') return 2;
  return spec.a.n + spec.b.n >= 10 ? 2 : 1;
}

/**
 * The largest number worth writing in a box, so a first digit that can only lead past it ends the box.
 *   d: twice the well's denominator, the added-denominators mistake (2/10 + 3/10 = 5/20), which also covers 10.
 *   n: the parts count (the improper 11/8, or 0 11/8 on the mixed level, is a nudge); but once the whole box holds
 *      1 or more the rest is less than one well, so less than the denominator (5/9 + 5/9 = 1 1/9: the 1 ends it).
 */
function usefulMax(spec: WellSpec, f: FieldId, values: Record<FieldId, string>): number {
  const D = spec.a.d;
  if (f === 'whole') return 9;
  if (f === 'd') return Math.max(D, spec.a.d + spec.b.d);
  if (spec.fields.includes('whole') && Number(values.whole || '0') >= 1) return D - 1;
  return spec.a.n + spec.b.n;
}

/** True when the box cannot take a useful digit any more: the child moves on to the next box by itself. */
export function boxIsComplete(spec: WellSpec, f: FieldId, values: Record<FieldId, string>): boolean {
  const value = values[f];
  if (value.length >= fieldCap(spec, f)) return true;
  if (value === '') return false;
  // one more digit makes ten times as much or more: a leading 0, or a digit past the largest useful number
  const v = Number(value);
  return v === 0 || v * 10 > usefulMax(spec, f, values);
}

const toNum = (s: string): number | null => (s === '' ? null : Number(s));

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
  const D = spec.a.d;
  const N = spec.a.n + spec.b.n;
  const overflow = N > D;
  const order: FieldId[] = [...spec.fields];
  const targets = wellTargets(spec);
  const hasWhole = order.includes('whole');

  // ── state ──
  const values: Record<FieldId, string> = { whole: '', n: '', d: '' };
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

  // ── wells ──
  const parts: Part[] = [];
  const ownerOf = (g: number): string => (g < spec.a.n ? 'a' : g < N ? 'b' : '');

  function buildWell(index: 1 | 2): HTMLElement {
    const svg = svgEl('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true', focusable: 'false' });
    svg.appendChild(svgEl('circle', { cx: 50, cy: 50, r: 48, class: 'well-ring' }));
    svg.appendChild(svgEl('circle', { cx: 50, cy: 50, r: 46.5, class: 'well-bricks' }));
    svg.appendChild(svgEl('circle', { cx: 50, cy: 50, r: 43, class: 'well-hole' }));
    const base = index === 1 ? 0 : D;
    for (let i = 0; i < D; i += 1) {
      const g = base + i;
      const p = svgEl('path', { d: sectorPath(i, D), class: 'well-part', 'data-part': g, 'data-owner': ownerOf(g), style: `--i:${i}` });
      svg.appendChild(p);
      parts.push({ el: p, global: g });
    }
    if (guided) {
      for (let i = 0; i < D; i += 1) {
        const a = -Math.PI / 2 + (2 * Math.PI * (i + 0.5)) / D;
        const t = svgEl('text', {
          x: (50 + 27 * Math.cos(a)).toFixed(2), y: (50 + 27 * Math.sin(a)).toFixed(2), class: 'well-num',
          'text-anchor': 'middle', 'dominant-baseline': 'central',
        });
        t.textContent = String(base + i + 1);
        svg.appendChild(t);
      }
    }
    return h('div', {
      class: ['well-wrap', index === 2 && 'well-wrap-2'],
      testid: `well-${index}`,
      role: 'img',
      'aria-label': index === 1 ? T.wellAria : T.well2Aria,
      'data-open': index === 1 ? 'true' : 'false',
    }, svg);
  }

  const well1 = buildWell(1);
  const well2 = overflow ? buildWell(2) : null;
  const rainbow = h('div', { class: 'well-rainbow', testid: 'well-rainbow', 'aria-hidden': 'true', 'data-show': 'false' });
  const wellsRow = h('div', { class: 'well-wells' }, well1, well2, rainbow);

  // ── equation and answer boxes ──
  const frac = (f: Fraction, which: 'a' | 'b'): HTMLElement => h('div', {
    class: ['well-frac', `well-frac-${which}`],
    testid: `well-${which}`,
    role: 'img',
    'aria-label': T.fractionAria(f.n, f.d),
  }, h('span', { class: 'well-num-t' }, String(f.n)), h('span', { class: 'well-bar' }), h('span', { class: 'well-den-t' }, String(f.d)));
  const sign = (s: string): HTMLElement => h('span', { class: 'well-sign', 'aria-hidden': 'true' }, s);

  const fieldEls: Partial<Record<FieldId, HTMLButtonElement>> = {};
  const makeField = (f: FieldId): HTMLButtonElement => {
    const b = h('button', {
      type: 'button',
      class: 'well-field',
      testid: `well-field-${f}`,
      'data-field': f,
      'data-state': 'empty',
      'aria-label': T.fieldAria(T.fieldNames[f], ''),
    }) as HTMLButtonElement;
    b.addEventListener('click', () => select(f));
    fieldEls[f] = b;
    return b;
  };
  const fracAnswer = h('div', { class: ['well-frac', 'well-frac-ans'], role: 'group' },
    makeField('n'), h('span', { class: 'well-bar', role: 'img', 'aria-label': T.barAria }), makeField('d'));
  const answer = h('div', { class: 'well-answer', dir: 'ltr' }, hasWhole ? makeField('whole') : null, fracAnswer);

  const eq = h('div', {
    class: 'well-eq',
    dir: 'ltr',
    role: 'group',
    'aria-label': T.equationAria(T.fractionAria(spec.a.n, spec.a.d), T.fractionAria(spec.b.n, spec.b.d)),
  }, frac(spec.a, 'a'), sign('+'), frac(spec.b, 'b'), sign('='), answer);

  // ── hint line, help ──
  const hint = h('div', { class: 'well-hint', testid: 'well-hint', 'aria-live': 'polite' }, T.hint[spec.form]);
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
    'aria-label': T.stageAria,
    'data-step': step,
    'data-form': spec.form,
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

  function toggleHelp(): void {
    if (done || disposed) return;
    if (helpOpen) { closeHelp(); return; }
    helpOpen = true;
    const lines: HTMLElement[] = [
      h('span', { class: 'well-help-line' }, T.helpCount),
      h('span', { class: 'well-help-eq', testid: 'well-help-eq', dir: 'ltr' }, `${spec.a.n} + ${spec.b.n} = ?`),
      h('span', { class: 'well-help-line' }, T.helpSameSize),
    ];
    if (overflow) lines.push(h('span', { class: 'well-help-line' }, T.helpFull));
    bubble.replaceChildren(...lines);
    bubble.setAttribute('aria-label', T.bubbleAria);
    note.dataset.help = 'open';
    helpBtn.setAttribute('aria-pressed', 'true');
    restart(bubble, 'well-pop');
    ctx.audio.sfx('tap');
    env.helpOpened();
    startPour();   // solo: peeking at the water is the help
  }

  // ── the pour ──
  const fillWell = (index: 1 | 2): void => {
    for (const p of parts) {
      const inWell = index === 1 ? p.global < D : p.global >= D;
      if (inWell && p.global < N) p.el.classList.add('is-full');
    }
  };
  const openWell2 = (): void => {
    if (!well2) return;
    well2.dataset.open = 'true';
    ctx.audio.sfx('well-glug');
    say(T.overflow);
  };

  function startPour(): void {
    if (pourStarted || disposed) return;
    pourStarted = true;
    if (prefersReducedMotion()) {
      fillWell(1);
      if (well2) { well2.dataset.open = 'true'; fillWell(2); }
      ctx.audio.sfx('well-glug');
      root.dataset.pour = 'done';
      return;
    }
    later(POUR_START_MS, () => {
      fillWell(1);
      ctx.audio.sfx('well-glug');
      burst(well1, 8);
    });
    if (overflow) {
      const at = POUR_START_MS + D * POUR_STEP_MS + RISE_GAP_MS;
      later(at, openWell2);
      later(at + RISE_FILL_MS, () => { fillWell(2); root.dataset.pour = 'done'; });
    } else {
      later(POUR_START_MS + D * POUR_STEP_MS, () => { root.dataset.pour = 'done'; });
    }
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
    const kept = values[f].length >= cap ? '' : values[f];   // a full box is replaced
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
      const full = N === D;
      burst(answer, 14);
      if (full) {
        rainbow.dataset.show = 'true';
        ctx.audio.sfx('fountain');
        burst(well1, 26);
        say(T.full);
      }
      env.entry(true);
      env.finish({ correct: true, revealed: false });
      return;
    }

    // a miss: the right answer is shown in the boxes, and the water pours as the proof
    finalState = 'reveal';
    for (const f of order) values[f] = targets[f];
    root.classList.add('is-miss');
    renderFields();
    applyMarks();
    restart(answer, 'well-shake', SHAKE_MS);
    if (verdict.misconception === 'added-denominators') hint.textContent = T.addedDenominators;
    env.entry(false);
    env.finish({ correct: false, revealed: false, expected: verdict.expected });
  }

  /** A wrong answer that the checker agrees is wrong (never a nudge), for the test bridge. */
  function wrongAnswer(): Record<FieldId, string> {
    const t = targets;
    const num = (s: string): number => Number(s);
    const candidates: Record<FieldId, string>[] = [
      { ...t, d: String(num(t.d) * 2) },
      { ...t, n: String(num(t.n) + 1) },
      { ...t, n: String(Math.max(0, num(t.n) - 1)) },
      { ...t, d: String(num(t.d) + 1) },
      { ...t, whole: String((num(t.whole) + 1) % 10) },
    ];
    const fits = (c: Record<FieldId, string>): boolean => order.every((f) => c[f].length <= fieldCap(spec, f));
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
      for (const ch of v[f]) ui.onKey(ch as KeypadKey);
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
      typeAll(correct ? targets : wrongAnswer());
    },
    solution(): MathTap[] {
      if (done || disposed) return [];
      const taps: MathTap[] = [];
      for (const f of order) {
        const cur = values[f];
        const tgt = targets[f];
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
        const tgt = targets[f];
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
