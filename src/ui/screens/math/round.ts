/**
 * גבעות העיגול: the round math game (`round` specs, round.1 to round.4; phase 2, plan 2026-12-23 §B and §A.3).
 *
 * The number to round sits on a sign. Under it a cart stands on a rail between two stations (the lower and the
 * upper round number, e.g. 48,000 and 49,000); the cart's place on the rail is where the number lies between them.
 * The child names the nearer station ("5 ומעלה – מעגלים למעלה"); afterwards the cart rolls downhill to it with a
 * whoosh, wrong or right (it never derails). The line under the board says the school rule with the digit that decides.
 *
 *   guided   (round.1 to round.3) the stations are two big buttons (tile parts). The rail shows the numbers.
 *   plain    the stations are closed ("?"); the keypad types the rounded number. The stations open after the answer.
 *   solo     like plain, with the cart parked in the middle (no hint at all of which station is nearer).
 *   round.3  the worksheet table: four boxes (tens, hundreds, thousands, ten-thousands) in a 2 x 2 grid, one number.
 *            The boxes are answered in order, or in any order by tapping a box. One rail shows the active box.
 *   round.4  the estimate: the sign shows the two factors; guided and plain first pick the rounded exercise from three
 *            tiles (700 × 80), then the estimate is typed. Solo is the estimate only. No rail.
 *
 * Every part is checked live by ctx.math.checkPart (the verdict never comes from here). A wrong part shows the truth,
 * counts as a miss and the table goes on; at the end ctx.math.check judges the whole exercise and the one finish()
 * carries partResults (one per part) and the first misconception. A nudge uses no try (the box is emptied).
 * The cart's roll is only CSS: when a part is answered the next part is live at once (a ghost cart rolls on its own,
 * pointer-events none); the last part finishes synchronously.
 *
 * Testids (the stage is dir="ltr"; the ask line, labels and note are dir="rtl"):
 *   mx-round            the root (data-active = the active part, data-step, data-result after the finish)
 *   round-ask           the one line above the board (div, rtl)
 *   round-n             the sign: the number (data-value = digits) or the two factors "a × b" (data-value "a×b")
 *   round-rail          the rail (div; not in round.4)
 *   round-station-<j>   j = 0 the lower, 1 the upper station of the active part. A BUTTON when the part is a tile
 *                       part (guided), a div ("?" until the part is answered) otherwise. data-value = the number
 *   round-cart          the cart (div). data-pos = 0.1..0.9 (where the number lies between the stations; 0.5 at
 *                       solo), data-at = start | lo | up (after the part is answered: the station it rolled to)
 *   round-ghost         the cart that rolls on while the next part is already live (div, pointer-events none)
 *   round-opt-<j>       round.4: the j-th tile of the exercise part (button), text "700 × 80"
 *   round-field-<i>     the i-th part's box (button; disabled once answered, and always in round.4). data-key = the
 *                       part's key, data-state = idle | active | right | wrong, data-value = typed digits (active) or
 *                       the right value (answered), data-given = what the child answered when it was wrong
 *   round-note          the one line under the board (div, role=status)
 * Keypad keys come through onKey (the host's keypad, testids mkey-*). Never a focusable input; no Latin on screen.
 */
import type { Misconception, MathPart, PartValue, RoundSpec } from '../../../core/types';
import { MATH_ROUND as T } from '../../../i18n/math/round';
import { burstFrom, PARTICLE_PALETTES } from '../../components/feedback';
import { h, markup, prefersReducedMotion } from '../../dom';
import { keypadTestid } from './game-api';
import type { KeypadKey, MathGameFactory, MathGameMeta, MathGameUi, MathTap } from './game-api';
import './round.css';

type TilePart = Extract<MathPart, { kind: 'tile' }>;
type NumberPart = Extract<MathPart, { kind: 'number' }>;

// ───────────────────────── pure parts ─────────────────────────

/** 48300 → "48,300". Digits only in, so no sign or decimals to handle. */
export function groupDigits(digits: string): string {
  let out = '';
  for (let i = 0; i < digits.length; i += 1) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ',';
    out += digits[i];
  }
  return out;
}

/** A tile's text: a math tile is digits and signs (the generator never gives a term tile here). */
function tileText(p: TilePart, j: number): string {
  const t = p.options[j];
  return t && 'math' in t ? t.math : '';
}

/** "48278" → "48,278"; "700 × 80" and anything else is shown as it is. */
function shown(text: string): string {
  return /^\d+$/.test(text) ? groupDigits(text) : text;
}

/** The right value of a part as text (the number, or the text of the right tile). Display only, never a verdict. */
function truthText(p: MathPart): string {
  if (p.kind === 'number') return String(p.answer);
  if (p.kind === 'tile') return tileText(p, p.answer);
  return '';
}

/** Host texts (prompt, the right answer after a miss, scene strip). */
export const roundMeta: MathGameMeta<'round'> = {
  prompt: (spec: RoundSpec) => (spec.product ? T.promptEstimate : spec.places.length > 1 ? T.promptTable : T.prompt),
  expected: (spec: RoundSpec) => {
    if (spec.product) {
      const tile = spec.parts.find((p): p is TilePart => p.kind === 'tile');
      const num = spec.parts.find((p): p is NumberPart => p.kind === 'number');
      const est = num ? String(num.answer) : '';
      return tile ? `${truthText(tile)} = ${est}` : est;
    }
    return spec.parts.map(truthText).filter((t) => t !== '').join('   ');
  },
  scene: 'tower',
};

// ───────────────────────── constants ─────────────────────────

/** A typed answer holds at most this many digits (100,000 is the biggest: 99,999 to the ten-thousands). */
const MAX_DIGITS = 6;
/** The cart never sits on a station: its place on the rail is kept inside this band. */
const POS_MIN = 0.1;
const POS_MAX = 0.9;
/** The cart's x on the rail, in percent of the rail: the stations stand at 25 % and 75 %. */
const X_LO = 25;
const X_UP = 75;
/** The roll of the cart (CSS duration) and how long its ghost lives. */
const ROLL_MS = 700;

/** A blocky ore cart, crisp rectangles (code-generated, no assets). Decorative. */
const CART_SVG = `<svg viewBox="0 0 39 25" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
<rect x="9" y="1" width="6" height="5" fill="#ffd24a"/><rect x="16" y="0" width="7" height="6" fill="#2f2f33"/><rect x="24" y="2" width="6" height="4" fill="#f4b400"/>
<rect x="3" y="6" width="33" height="3" fill="#a9acb4"/><rect x="3" y="6" width="33" height="1" fill="#d6d8de"/>
<rect x="4" y="9" width="31" height="9" fill="#6b6e75"/><rect x="4" y="9" width="31" height="2" fill="#8a8d94"/>
<rect x="4" y="16" width="31" height="2" fill="#4b4d53"/>
<rect x="7" y="18" width="8" height="7" fill="#1b1b1e"/><rect x="9" y="20" width="4" height="3" fill="#8a8d94"/>
<rect x="24" y="18" width="8" height="7" fill="#1b1b1e"/><rect x="26" y="20" width="4" height="3" fill="#8a8d94"/>
</svg>`;

// ───────────────────────── the game ─────────────────────────

export const createRoundGame: MathGameFactory<'round'> = (env, spec: RoundSpec): MathGameUi => {
  const { ctx } = env;
  const parts = spec.parts;
  const total = parts.length;
  const estimate = Boolean(spec.product);
  const results: (boolean | null)[] = parts.map(() => null);
  const given: PartValue[] = parts.map(() => null);
  const guided = parts.some((p) => p.kind === 'tile') && !estimate;
  const solo = env.step === 'solo' || spec.step === 'solo';

  let active = 0;
  let typed = '';
  let done = false;
  let disposed = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  /** A timer the game owns: dispose() cancels all of them, so nothing touches a removed DOM later. */
  const later = (fn: () => void, ms: number): void => {
    const id = setTimeout(() => { timers.delete(id); if (!disposed) fn(); }, ms);
    timers.add(id);
  };

  const rounds = (i: number): number | undefined => (estimate ? undefined : spec.places[i]);
  const isTile = (i: number): boolean => parts[i]?.kind === 'tile';
  const tileTestid = (i: number, j: number): string => (parts[i]?.key === 'exercise' ? `round-opt-${j}` : `round-station-${j}`);

  // ── DOM ──

  const askEl = h('div', { class: 'rd-ask', testid: 'round-ask', dir: 'rtl' });
  const plateText = estimate
    ? `${groupDigits(String(spec.product![0]))} × ${groupDigits(String(spec.product![1]))}`
    : groupDigits(String(spec.n));
  const plateEl = h('div', {
    class: 'rd-plate rd-digits',
    testid: 'round-n',
    dir: 'ltr',
    'data-value': estimate ? `${spec.product![0]}×${spec.product![1]}` : String(spec.n),
    role: 'img',
    'aria-label': estimate ? T.plateFactorsAria(spec.product![0], spec.product![1]) : T.plateAria(spec.n),
  }, plateText);

  // the rail (rounding specs only)
  const stationsEl = h('div', { class: 'rd-stations', dir: 'ltr' });
  const cartEl = h('div', { class: 'rd-cart', testid: 'round-cart', 'data-at': 'start', 'data-pos': '0.5', role: 'img', 'aria-label': T.cartAria(spec.n) },
    h('span', { class: 'rd-sprite' }, markup(CART_SVG)));
  const trackEl = h('div', { class: 'rd-track', 'aria-hidden': 'true' },
    h('i', { class: 'rd-pole', style: { '--x': `${X_LO}%` } }),
    h('i', { class: 'rd-pole', style: { '--x': `${X_UP}%` } }),
    h('div', { class: 'rd-rails' }),
    cartEl,
  );
  const railEl = estimate ? null : h('div', { class: 'rd-rail', testid: 'round-rail', role: 'group', 'aria-label': T.railAria }, stationsEl, trackEl);

  const optsEl = h('div', { class: 'rd-opts', dir: 'ltr' });
  const fieldEls: HTMLButtonElement[] = parts.map((p, i) => {
    const label = (T.label as Record<string, string>)[p.key] ?? T.labelFallback(i + 1);
    return h('button', {
      type: 'button',
      class: 'rd-field',
      tabindex: '-1',
      testid: `round-field-${i}`,
      'data-key': p.key,
      'data-state': 'idle',
      'data-value': '',
      onclick: () => pickField(i),
    },
      h('span', { class: 'rd-label', dir: 'rtl' }, label),
      h('span', { class: 'rd-value rd-digits', dir: 'ltr' }),
    );
  });
  const fieldsEl = h('div', { class: 'rd-fields', dir: 'ltr', 'data-count': String(total), 'data-layout': estimate ? 'stack' : 'grid', role: 'group' }, ...fieldEls);
  const noteEl = h('div', { class: 'rd-note', testid: 'round-note', dir: 'rtl', role: 'status', 'aria-live': 'polite' });

  const root = h('div', { class: 'mx-round', testid: 'mx-round', dir: 'ltr', 'data-item': spec.itemId, 'data-step': spec.step, 'data-active': '0', 'data-form': estimate ? 'estimate' : total > 1 ? 'table' : 'single' },
    askEl, plateEl, railEl, estimate ? optsEl : null, fieldsEl, noteEl);
  env.stage.appendChild(root);

  // ── what the rail shows for a part ──

  /** The stations of part i: the lower and the upper round number. */
  function stationsOf(i: number): [number, number] | null {
    const p = rounds(i);
    if (p === undefined) return null;
    const lo = spec.n - (spec.n % p);
    return [lo, lo + p];
  }

  /** Where the number lies between the stations of part i (0 to 1). */
  function fractionOf(i: number): number {
    const p = rounds(i);
    if (p === undefined || solo) return 0.5;
    return Math.max(POS_MIN, Math.min(POS_MAX, (spec.n % p) / p));
  }

  /** The station the cart rolls to for part i: the right one (from the part's truth, never from the child). */
  function destOf(i: number): 'lo' | 'up' {
    const part = parts[i];
    const st = stationsOf(i);
    if (!part || !st) return 'lo';
    const truth = Number(truthText(part));
    return truth >= st[1] ? 'up' : 'lo';
  }

  const cartX = (i: number, at: 'start' | 'lo' | 'up'): number =>
    at === 'lo' ? X_LO : at === 'up' ? X_UP : X_LO + (X_UP - X_LO) * fractionOf(i);

  // ── view (all synchronous: a tap reacts within the same frame) ──

  /** The part shown on the board: the active one, or the last one answered once the game is over. */
  let shownPart = 0;

  function renderStations(i: number): void {
    const st = stationsOf(i);
    if (!st) return;
    const part = parts[i]!;
    const tile = part.kind === 'tile' ? part : null;
    const answered = results[i] !== null;
    const open = tile !== null || answered;
    const dest = answered ? destOf(i) : null;
    const cells: HTMLElement[] = [0, 1].map((j) => {
      const value = tile ? Number(tileText(tile, j)) : st[j]!;
      const text = open ? (Number.isFinite(value) ? groupDigits(String(value)) : tileText(tile!, j)) : T.stationHidden;
      const state = !answered ? 'idle' : j === (dest === 'up' ? 1 : 0) ? 'answer' : 'other';
      const chosenWrong = answered && results[i] === false && tile !== null && given[i] === j;
      const common = {
        class: ['rd-station', 'rd-digits', answered && state === 'answer' && 'is-answer', chosenWrong && 'is-wrong', !open && 'is-closed'],
        testid: `round-station-${j}`,
        'data-value': open ? String(value) : '',
        'data-state': state,
        'aria-label': open ? T.stationAria(Number.isFinite(value) ? value : text) : T.stationHiddenAria,
      };
      if (tile && !answered && !done) {
        return h('button', { ...common, type: 'button', tabindex: '-1', onclick: () => pickTile(j) }, text);
      }
      if (tile) return h('button', { ...common, type: 'button', tabindex: '-1', disabled: true }, text);
      return h('div', common, text);
    });
    stationsEl.replaceChildren(...cells);
  }

  function renderCart(i: number): void {
    if (estimate) return;
    const answered = results[i] !== null;
    const at: 'start' | 'lo' | 'up' = answered ? destOf(i) : 'start';
    const pos = fractionOf(i);
    const fresh = at === 'start' && cartEl.dataset.at !== 'start';
    if (fresh) cartEl.classList.add('is-reset'); // a new part: the cart appears at its place without rolling
    cartEl.dataset.at = at;
    cartEl.dataset.pos = String(Number(pos.toFixed(4)));
    cartEl.style.setProperty('--x', `${cartX(i, at)}%`);
    if (fresh) { void cartEl.offsetWidth; cartEl.classList.remove('is-reset'); }
    if (at === 'start' && !fresh) cartEl.classList.remove('is-reset');
  }

  function renderOpts(i: number): void {
    const part = parts[i];
    if (!estimate || !part || part.kind !== 'tile' || results[i] !== null || done) {
      optsEl.replaceChildren();
      optsEl.hidden = true;
      return;
    }
    optsEl.hidden = false;
    optsEl.replaceChildren(...part.options.map((_, j) => {
      const text = tileText(part, j);
      return h('button', {
        type: 'button',
        class: 'rd-opt rd-digits',
        tabindex: '-1',
        dir: 'ltr',
        testid: `round-opt-${j}`,
        'aria-label': T.optionAria(text),
        onclick: () => pickTile(j),
      }, text);
    }));
  }

  function renderFields(): void {
    parts.forEach((p, i) => {
      const el = fieldEls[i]!;
      const label = (T.label as Record<string, string>)[p.key] ?? T.labelFallback(i + 1);
      const res = results[i];
      const isActive = !done && i === active && res === null;
      const state = res === null ? (isActive ? 'active' : 'idle') : res ? 'right' : 'wrong';
      const valueEl = el.querySelector<HTMLElement>('.rd-value')!;
      let value = '';
      let text = '';
      if (res !== null) {
        value = truthText(p);
        text = shown(value);
      } else if (isActive && p.kind === 'number') {
        value = typed;
        text = typed === '' ? '' : groupDigits(typed);
      }
      el.dataset.state = state;
      el.dataset.value = value;
      if (res === false) {
        const g = given[i];
        el.dataset.given = p.kind === 'tile' && typeof g === 'number' ? tileText(p, g) : String(g ?? '');
      } else delete el.dataset.given;
      valueEl.textContent = text;
      el.classList.toggle('is-caret', isActive && p.kind === 'number');
      el.disabled = res !== null || estimate || done;
      // round.4: the chosen exercise appears only once it is answered (the tiles are the question until then)
      el.hidden = estimate && p.kind === 'tile' && res === null;
      el.setAttribute('aria-label', res === null
        ? T.fieldAria(label, typed !== '' && isActive ? typed : null)
        : res ? T.fieldRightAria(label, text) : T.fieldWrongAria(label, text));
    });
  }

  function noteFor(i: number): string {
    const p = rounds(i);
    if (p === undefined) return parts[i]?.key === 'exercise' || results.every((r) => r !== null) ? T.note.factors : '';
    const d = Math.floor(spec.n / (p / 10)) % 10;
    return d === 5 ? T.note.half : d > 5 ? T.note.up(d) : T.note.down(d);
  }

  function render(): void {
    shownPart = done ? lastAnswered : active;
    root.dataset.active = String(active);
    const part = parts[shownPart];
    askEl.textContent = (T.ask as Record<string, string>)[part?.key ?? ''] ?? T.askFallback;
    if (railEl) { renderStations(shownPart); renderCart(shownPart); }
    renderOpts(shownPart);
    renderFields();
    if (!done) env.keypad(part?.kind === 'number');
  }

  /** The index of the part answered last (the board shows it after the finish). */
  let lastAnswered = 0;

  function nextOpen(from: number): number {
    for (let k = 1; k <= total; k += 1) {
      const idx = (from + k) % total;
      if (results[idx] === null) return idx;
    }
    return from;
  }

  // ── the cart rolls on, whatever the child does next ──

  function spawnGhost(fromX: number, toX: number): void {
    if (!railEl) return;
    const ghost = h('div', { class: 'rd-ghost', testid: 'round-ghost', 'aria-hidden': 'true', style: { '--from': `${fromX}%`, '--to': `${toX}%`, '--roll-ms': `${ROLL_MS}ms` } },
      h('span', { class: 'rd-sprite' }, markup(CART_SVG)));
    trackEl.appendChild(ghost);
    later(() => ghost.remove(), ROLL_MS + 60);
  }

  function burst(from: Element, count: number): void {
    if (prefersReducedMotion()) return;
    void burstFrom(root, from, { count, palette: PARTICLE_PALETTES.gold, spread: 120 });
  }

  // ── judging ──

  /** Judge part i with a value. The one place a part is answered. */
  function judge(i: number, value: PartValue): void {
    const verdict = ctx.math.checkPart(spec, i, value);
    if (verdict.verdict === 'nudge') {
      // right value in the wrong form: no try is used, the box is emptied
      typed = '';
      env.nudge(verdict.reason);
      render();
      return;
    }
    const right = verdict.verdict === 'correct';
    const fromX = railEl ? cartX(i, 'start') : 0;
    results[i] = right;
    given[i] = value;
    lastAnswered = i;
    typed = '';
    const last = results.every((r) => r !== null);
    if (last) done = true; else active = nextOpen(i);
    env.entry(right);
    render();

    // effects: only CSS and cosmetic timers, nothing the next tap waits for
    if (railEl) {
      ctx.audio.sfx('cart-whoosh');
      if (!last) spawnGhost(fromX, cartX(i, destOf(i)));
    }
    noteEl.textContent = noteFor(i);
    root.dataset.last = String(i);
    const box = fieldEls[i]!;
    if (right) burst(box, 12);
    if (last) finalize();
  }

  function finalize(): void {
    const verdict = ctx.math.check(spec, { game: 'round', parts: given });
    const partResults = results.map((r) => r === true);
    const correct = verdict.verdict === 'correct';
    root.dataset.result = correct ? 'correct' : 'wrong';
    if (correct) {
      burst(plateEl, 22);
      env.finish({ correct: true, revealed: false, partResults });
      return;
    }
    const misconception: Misconception | undefined = verdict.verdict === 'wrong' ? verdict.misconception : undefined;
    env.finish({
      correct: false,
      revealed: false,
      partResults,
      expected: verdict.verdict === 'wrong' ? verdict.expected : roundMeta.expected(spec),
      ...(misconception ? { misconception } : {}),
    });
  }

  // ── input ──

  function pickTile(j: number): void {
    if (done || disposed || !isTile(active)) return;
    const part = parts[active] as TilePart;
    if (j < 0 || j >= part.options.length) return;
    ctx.audio.sfx('tap');
    judge(active, j);
  }

  function pickField(i: number): void {
    if (done || disposed || estimate || results[i] !== null || i === active) return;
    active = i;
    typed = '';
    render();
  }

  function onKey(k: KeypadKey): void {
    if (done || disposed || parts[active]?.kind !== 'number') return;
    if (k === 'back') {
      typed = typed.slice(0, -1);
      render();
    } else if (k === 'ok') {
      if (typed === '') return; // nothing typed: no try is used
      judge(active, Number.parseInt(typed, 10));
    } else if (typed.length < MAX_DIGITS && !(typed === '' && k === '0')) {
      typed += k;
      render();
    }
  }

  render();

  // ── test bridge ──

  /** The taps that answer part i right, from a clean box. */
  function tapsFor(i: number, typedNow: string): MathTap[] {
    const part = parts[i]!;
    if (part.kind === 'tile') return [{ testid: tileTestid(i, part.answer) }];
    if (part.kind !== 'number') return [];
    const taps: MathTap[] = [];
    for (let c = 0; c < typedNow.length; c += 1) taps.push({ testid: keypadTestid('back') });
    for (const ch of String(part.answer)) taps.push({ testid: keypadTestid(ch as KeypadKey) });
    taps.push({ testid: keypadTestid('ok') });
    return taps;
  }

  /** The taps that solve the exercise from the current state, in the order the game moves on. */
  function solution(): MathTap[] {
    if (done || disposed) return [];
    const open = results.map((r) => r === null);
    const taps: MathTap[] = [];
    let i = active;
    let typedNow = typed;
    for (let n = open.filter(Boolean).length; n > 0; n -= 1) {
      taps.push(...tapsFor(i, typedNow));
      typedNow = '';
      open[i] = false;
      for (let k = 1; k <= total; k += 1) {
        const idx = (i + k) % total;
        if (open[idx]) { i = idx; break; }
      }
    }
    return taps;
  }

  /** One tap that is wrong for the next entry. A number commits with ✔: first a wrong digit, then ✔. */
  function wrongTap(): MathTap | null {
    if (done || disposed) return null;
    const part = parts[active]!;
    if (part.kind === 'tile') {
      const j = part.options.findIndex((_, x) => x !== part.answer);
      return j < 0 ? null : { testid: tileTestid(active, j) };
    }
    if (part.kind !== 'number') return null;
    const answerText = String(part.answer);
    if (typed === '') return { testid: keypadTestid(answerText[0] === '1' ? '2' : '1') };
    if (Number.parseInt(typed, 10) !== part.answer) return { testid: keypadTestid('ok') };
    // what is typed is right: one more digit makes it wrong (or step back when the box is full)
    return { testid: keypadTestid(typed.length < MAX_DIGITS ? '5' : 'back') };
  }

  /** Reach a finish through the same handlers as real input: the first part wrong (if asked), the rest right. */
  function autoAnswer(correct: boolean): void {
    if (done || disposed) return;
    let wantWrong = !correct;
    for (let guard = 0; guard < total * 3 && !done; guard += 1) {
      const part = parts[active]!;
      if (part.kind === 'tile') {
        const wrongIdx = part.options.findIndex((_, x) => x !== part.answer);
        pickTile(wantWrong && wrongIdx >= 0 ? wrongIdx : part.answer);
      } else if (part.kind === 'number') {
        while (typed.length > 0) onKey('back');
        for (const ch of String(wantWrong ? part.answer + 1 : part.answer)) onKey(ch as KeypadKey);
        onKey('ok');
      } else {
        break;
      }
      wantWrong = false;
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    for (const id of timers) clearTimeout(id);
    timers.clear();
    root.remove();
  }

  return { onKey, autoAnswer, solution, wrongTap, dispose };
};
