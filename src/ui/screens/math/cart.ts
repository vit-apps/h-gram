/**
 * מסילת הקרונות: the multiplication-facts game as a math game plug-in (screens-dev U2; gameplay §7.2).
 *
 * One game instance = one fact. Four forms (spec.form):
 *   choose   three big answer blocks (testids fact-opt-<i>, i = index in spec.options), no keypad
 *   type     a × b = [slot], the host's digit keypad fills the slot, ✔ submits
 *   missing  a × [slot] = product (or [slot] × b = product)
 *   divide   product : shown = [slot] (phase 2; `shown` is the factor that is not hidden, the answer the hidden one).
 *            The spec always carries 3 options. By default it is typed on the keypad like `missing` (it is drawn at
 *            the fact-missing step); it turns into the 3 big blocks when the exercise is a choose exercise
 *            (env.step or spec.step is 'fact-choose', or the golden-apple recovery variant).
 * One try: a wrong entry is a miss at once (gameplay §0.1). Typed leading zeros are accepted ("056").
 *
 * The cart: each right answer lays 3 rail pieces, speeds the cart up (1.0 → 1.3 → 1.6 → 2.0 → 2.5×, wind and
 * wheel sparks from 1.6×), and the cart hops across the screen (quicker for a quick answer). The 5th (and 10th, …)
 * right answer in a row jumps a gap with a spray of gold. A miss brakes the cart to 1.0 with a screech; it never
 * derails (nothing humiliating).
 *
 * The streak outlives one game instance (every fact is its own runMath call), so it lives in a small module-level
 * ride record. A game continues the ride when the previous answer was at most CART_CHAIN_MS ago on ctx.clock, so
 * the 6-fact minecart ride and the two boss warm-ups chain by themselves while the single fact of a mining round
 * is a fresh "hop". Flows may call resetCartRide() at a ride's start/end to be explicit.
 *
 * The right/wrong verdict always comes from ctx.math.check; this file never decides what the answer is.
 * Never a focusable input; the numbers row is dir="ltr" inside the RTL UI.
 */
import type { FactSpec } from '../../../core/types';
import { MATH_CART as T } from '../../../i18n/math/cart';
import { burstFrom, PARTICLE_PALETTES } from '../../components/feedback';
import { h, markup, prefersReducedMotion } from '../../dom';
import { keypadTestid } from './game-api';
import type { KeypadKey, MathGameFactory, MathGameUi, MathTap } from './game-api';
import './cart.css';

// ───────────────────────── ride state (survives between facts) ─────────────────────────

/** Cart speed per streak step: the streak is the index, the last step holds. */
export const CART_SPEEDS = [1.0, 1.3, 1.6, 2.0, 2.5] as const;
/** A fact continues the ride when the last answer was at most this long ago (ctx.clock ms). */
export const CART_CHAIN_MS = 12_000;
/** Every Nth right answer in a row jumps a gap. */
export const CART_JUMP_EVERY = 5;
/** Rail pieces laid per right answer. */
export const CART_RAILS_PER_RIGHT = 3;
/** Rail pieces drawn at most (older ones scroll out); the counter keeps the real total. */
export const CART_MAX_RAILS_SHOWN = 24;
/** Wind lines and wheel sparks start at this speed step (index into CART_SPEEDS: 1.6×). */
const FX_FROM_STEP = 2;
/** A typed answer holds at most this many digits (products stay below 100; a leading zero is allowed). */
const MAX_DIGITS = 3;
/** An answer faster than this is a "quick" hop. */
const QUICK_MS = 3000;

interface Ride { streak: number; at: number }
let ride: Ride = { streak: 0, at: Number.NEGATIVE_INFINITY };

/** The cart speed (×) for a streak of right answers. */
export function cartSpeedForStreak(streak: number): number {
  const i = Number.isFinite(streak) ? Math.max(0, Math.min(CART_SPEEDS.length - 1, Math.floor(streak))) : 0;
  return CART_SPEEDS[i]!;
}

/** The streak a fact starting at `now` (ctx.clock) continues: 0 once the chain window passed or the clock went back. */
export function cartRideStreak(now: number): number {
  if (!Number.isFinite(now) || now < ride.at || now - ride.at > CART_CHAIN_MS) return 0;
  return ride.streak;
}

/** Ends the ride: the next fact starts at speed 1.0. Flows call this at the start/end of a ride; tests between cases. */
export function resetCartRide(): void {
  ride = { streak: 0, at: Number.NEGATIVE_INFINITY };
}

// ───────────────────────── art ─────────────────────────

/** A blocky ore cart, drawn as crisp rectangles (code-generated, no assets). Decorative. */
const CART_SVG = `<svg viewBox="0 0 39 25" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
<rect x="9" y="1" width="6" height="5" fill="#ffd24a"/><rect x="16" y="0" width="7" height="6" fill="#2f2f33"/><rect x="24" y="2" width="6" height="4" fill="#f4b400"/>
<rect x="9" y="1" width="6" height="2" fill="#fff0a0"/><rect x="24" y="2" width="6" height="2" fill="#fff0a0"/>
<rect x="3" y="6" width="33" height="3" fill="#a9acb4"/><rect x="3" y="6" width="33" height="1" fill="#d6d8de"/>
<rect x="4" y="9" width="31" height="9" fill="#6b6e75"/><rect x="4" y="9" width="31" height="2" fill="#8a8d94"/>
<rect x="4" y="16" width="31" height="2" fill="#4b4d53"/>
<rect x="6" y="11" width="2" height="5" fill="#4b4d53"/><rect x="18" y="11" width="2" height="5" fill="#4b4d53"/><rect x="31" y="11" width="2" height="5" fill="#4b4d53"/>
<rect x="7" y="18" width="8" height="7" fill="#1b1b1e"/><rect x="9" y="20" width="4" height="3" fill="#8a8d94"/>
<rect x="24" y="18" width="8" height="7" fill="#1b1b1e"/><rect x="26" y="20" width="4" height="3" fill="#8a8d94"/>
</svg>`;

// ───────────────────────── the game ─────────────────────────

export const createCartGame: MathGameFactory<'fact'> = (env, spec: FactSpec): MathGameUi => {
  const { ctx } = env;
  const startedAt = ctx.clock.now();
  const options = spec.options && spec.options.length > 0 ? spec.options : [spec.answer];
  const answerText = String(spec.answer);
  const divide = spec.form === 'divide';
  /** Answered by tapping one of the 3 blocks (no keypad): the choose form, and a divide that is a choose exercise. */
  const tiles = spec.form === 'choose'
    || (divide && (env.step === 'fact-choose' || spec.step === 'fact-choose' || spec.variant === 'recovery'));

  let streak = cartRideStreak(startedAt);
  let rails = streak * CART_RAILS_PER_RIGHT;
  let typed = '';
  let done = false;
  let disposed = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  /** A timer the game owns: dispose() cancels all of them, so nothing touches a removed DOM later. */
  const later = (fn: () => void, ms: number): void => {
    const id = setTimeout(() => { timers.delete(id); if (!disposed) fn(); }, ms);
    timers.add(id);
  };
  /** Add a class for a while (restarts if already on). */
  const flash = (el: Element, cls: string, ms: number): void => {
    el.classList.remove(cls);
    void (el as HTMLElement).offsetWidth;
    el.classList.add(cls);
    later(() => el.classList.remove(cls), ms);
  };

  // ── DOM ──

  const cartEl = h('div', { class: 'cart', testid: 'cart', role: 'img', 'aria-label': T.cartLabel },
    h('span', { class: 'cart-sprite' }, markup(CART_SVG)),
    h('span', { class: 'cart-sparks', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    h('div', { class: 'cart-streak', testid: 'streak', role: 'status', 'aria-label': T.streakLabel(streak) }),
  );
  const streakEl = cartEl.querySelector<HTMLElement>('.cart-streak')!;
  const railsEl = h('div', { class: 'cart-rails', testid: 'cart-rails', 'aria-hidden': 'true' });
  const trackEl = h('div', { class: 'cart-track', testid: 'cart-track', role: 'img', 'aria-label': T.trackLabel },
    h('div', { class: 'cart-ground', 'aria-hidden': 'true' }),
    railsEl,
    h('div', { class: 'cart-wind', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    cartEl,
  );

  const slotEl = h('span', {
    class: 'cart-slot',
    testid: 'cart-answer',
    role: 'textbox',
    'aria-readonly': 'true',
    'aria-label': T.answerSlot,
  });
  const num = (n: number) => h('span', { class: 'cart-num' }, String(n));
  const part = (name: string, ...kids: (Node | string)[]) => h('span', { class: 'cart-part', 'data-part': name }, ...kids);
  // reading order of an LTR equation: first factor, ×, second factor, =, product (divide: product, :, shown, =, answer)
  const known = spec.hidden === 'a' ? spec.b : spec.a;
  let eqParts: HTMLElement[];
  let eqLabel: string;
  if (divide) {
    eqParts = [
      part('product', num(spec.product)),
      part('colon', h('span', { class: 'cart-sign' }, ':')),
      part('shown', num(known)),
      part('eq', h('span', { class: 'cart-sign' }, '=')),
      part('answer', slotEl),
    ];
    eqLabel = T.askDivide(spec.product, known);
  } else {
    const missing = spec.form === 'missing';
    eqParts = [
      missing && spec.hidden === 'a' ? part('a', slotEl) : part('a', num(spec.a)),
      part('times', h('span', { class: 'cart-sign' }, '×')),
      missing && spec.hidden === 'b' ? part('b', slotEl) : part('b', num(spec.b)),
      part('eq', h('span', { class: 'cart-sign' }, '=')),
      missing ? part('product', num(spec.product)) : part('product', slotEl),
    ];
    eqLabel = missing ? T.askMissing[spec.hidden === 'a' ? 'a' : 'b'](known, spec.product) : T.ask(spec.a, spec.b);
  }
  const eqEl = h('div', {
    class: 'cart-eq',
    testid: 'cart-eq',
    dir: 'ltr',
    role: 'img',
    'aria-label': eqLabel,
  }, ...eqParts);

  const optEls: HTMLButtonElement[] = [];
  const optsEl = h('div', { class: 'cart-opts', dir: 'ltr' });
  if (tiles) {
    options.forEach((value, i) => {
      const el = h('button', {
        type: 'button',
        class: 'cart-opt',
        tabindex: '-1',
        testid: `fact-opt-${i}`,
        'aria-label': T.option(value),
        onclick: () => pickOption(i),
      }, String(value));
      optEls.push(el);
      optsEl.appendChild(el);
    });
  }

  const root = h('div', { class: 'cart-game', dir: 'ltr', 'data-form': spec.form, 'data-mode': tiles ? 'choose' : 'keypad' },
    h('div', { class: 'cart-hint' }, T.hint[spec.form]),
    trackEl,
    eqEl,
    tiles ? optsEl : null,
  );
  env.stage.appendChild(root);
  env.keypad(!tiles);

  // ── view updates (all synchronous: a right input reacts within the same frame) ──

  function renderSlot(): void {
    if (tiles) { slotEl.textContent = '?'; return; }
    slotEl.textContent = typed;
    slotEl.dataset.value = typed;
  }

  function renderStreak(bump = false): void {
    streakEl.dataset.streak = String(streak);
    streakEl.textContent = T.streakBadge(streak);
    streakEl.setAttribute('aria-label', T.streakLabel(streak));
    streakEl.toggleAttribute('hidden', streak < 2);
    if (bump && streak >= 2) flash(streakEl, 'is-bump', 450);
  }

  function renderSpeed(): void {
    const step = Math.max(0, Math.min(CART_SPEEDS.length - 1, Math.floor(streak)));
    const speed = CART_SPEEDS[step]!;
    cartEl.dataset.speed = speed.toFixed(1);
    root.style.setProperty('--cart-speed', String(speed));
    const fx = step >= FX_FROM_STEP;
    cartEl.classList.toggle('has-wind', fx);
    cartEl.classList.toggle('has-sparks', fx);
    trackEl.classList.toggle('has-wind', fx);
  }

  function renderRails(addedNow = 0): void {
    railsEl.dataset.rails = String(rails);
    const target = Math.min(CART_MAX_RAILS_SHOWN, rails);
    while (railsEl.children.length < target) {
      const idx = railsEl.children.length;
      const fresh = addedNow > 0 && idx >= target - addedNow;
      railsEl.appendChild(h('i', { class: ['cart-rail', fresh && 'cart-rail-new'], style: fresh ? { '--i': idx - (target - addedNow) } : undefined }));
    }
    while (railsEl.children.length > CART_MAX_RAILS_SHOWN) railsEl.firstElementChild?.remove();
  }

  /** A word that floats up over the stage (own timer, so dispose() can cancel it). */
  function say(text: string): void {
    const el = h('div', { class: 'float-word', 'aria-hidden': 'true' }, text);
    root.appendChild(el);
    later(() => el.remove(), 1400);
  }

  function burst(from: Element, count: number): void {
    if (prefersReducedMotion()) return;
    void burstFrom(root, from, { count, palette: PARTICLE_PALETTES.gold, spread: 120 });
  }

  renderSlot();
  renderStreak();
  renderSpeed();
  renderRails();

  // ── outcomes ──

  function onRight(chosen: Element | null): void {
    const now = ctx.clock.now();
    const prevStep = Math.min(CART_SPEEDS.length - 1, streak);
    streak += 1;
    rails += CART_RAILS_PER_RIGHT;
    ride = { streak, at: now };

    renderSpeed();
    renderRails(CART_RAILS_PER_RIGHT);
    renderStreak(true);

    // the hop across the screen: quicker answers cross faster, and the cart's own speed counts
    const elapsed = Math.max(0, now - startedAt);
    const hopMs = Math.max(400, Math.round((elapsed < QUICK_MS ? 700 : 1100) / cartSpeedForStreak(streak)));
    cartEl.style.setProperty('--hop-ms', `${hopMs}ms`);
    flash(cartEl, 'cart-boost', 450);
    flash(cartEl, 'cart-hop', hopMs + 50);

    const jumped = streak % CART_JUMP_EVERY === 0;
    if (jumped) {
      flash(cartEl, 'cart-jump', 850);
      burst(cartEl, 26);
      say(T.jump);
    } else if (Math.min(CART_SPEEDS.length - 1, streak) > prevStep && streak >= 2) {
      say(T.speedUp);
    }

    if (chosen) chosen.classList.add('is-correct');
    slotEl.classList.add('is-right');
    if (tiles) slotEl.textContent = answerText;
    burst(chosen ?? slotEl, 14);
    ctx.audio.sfx('cart-whistle');
  }

  function onMiss(chosen: Element | null): void {
    streak = 0;
    ride = { streak: 0, at: ctx.clock.now() };
    renderSpeed();
    renderStreak();
    flash(cartEl, 'cart-brake', 650);
    ctx.audio.sfx('cart-brake');

    if (chosen) chosen.classList.add('is-wrong');
    if (tiles) {
      optEls[options.indexOf(spec.answer)]?.classList.add('is-answer');
      slotEl.textContent = answerText;
    } else {
      slotEl.textContent = answerText;
    }
    slotEl.classList.add('is-reveal');
  }

  /** The one place an answer is judged and the exercise ends. Everything visual is done before finish(). */
  function submit(value: number, chosen: Element | null): void {
    if (done || disposed) return;
    done = true;
    optEls.forEach((el) => { el.disabled = true; });
    const verdict = ctx.math.check(spec, { game: 'fact', value });
    const right = verdict.verdict === 'correct';
    if (right) onRight(chosen); else onMiss(chosen);
    env.entry(right);
    if (right) env.finish({ correct: true, revealed: false });
    else if (verdict.verdict === 'wrong' && verdict.misconception) {
      env.finish({ correct: false, revealed: false, expected: answerText, misconception: verdict.misconception });
    } else env.finish({ correct: false, revealed: false, expected: answerText });
  }

  function pickOption(i: number): void {
    if (done || disposed) return;
    const value = options[i];
    if (value === undefined) return;
    submit(value, optEls[i] ?? null);
  }

  // ── keypad ──

  function onKey(k: KeypadKey): void {
    if (done || disposed || tiles) return;
    if (k === 'back') {
      typed = typed.slice(0, -1);
      renderSlot();
    } else if (k === 'ok') {
      if (typed === '') return; // nothing typed: no try is used
      submit(Number.parseInt(typed, 10), slotEl);
    } else if (typed.length < MAX_DIGITS) {
      typed += k;
      renderSlot();
    }
  }

  // ── test bridge ──

  function solution(): MathTap[] {
    if (done || disposed) return [];
    if (tiles) return [{ testid: `fact-opt-${Math.max(0, options.indexOf(spec.answer))}` }];
    const taps: MathTap[] = [];
    for (let i = 0; i < typed.length; i += 1) taps.push({ testid: keypadTestid('back') });
    for (const ch of answerText) taps.push({ testid: keypadTestid(ch as KeypadKey) });
    taps.push({ testid: keypadTestid('ok') });
    return taps;
  }

  /**
   * One tap that is wrong for the next expected entry. Tiles: a wrong block (the miss is at once).
   * Typed forms commit with ✔: first a wrong digit, then ✔ (the second call returns that ✔).
   */
  function wrongTap(): MathTap | null {
    if (done || disposed) return null;
    if (tiles) {
      const i = options.findIndex((o) => o !== spec.answer);
      return i < 0 ? null : { testid: `fact-opt-${i}` };
    }
    if (typed === '') return { testid: keypadTestid(answerText[0] === '1' ? '2' : '1') };
    if (Number.parseInt(typed, 10) !== spec.answer) return { testid: keypadTestid('ok') };
    // what is typed is right: one more digit makes it wrong (or step back when the box is full)
    return { testid: keypadTestid(typed.length < MAX_DIGITS ? '0' : 'back') };
  }

  function autoAnswer(correct: boolean): void {
    if (done || disposed) return;
    if (tiles) {
      const i = correct ? options.indexOf(spec.answer) : options.findIndex((o) => o !== spec.answer);
      pickOption(Math.max(0, i));
      return;
    }
    while (typed.length > 0) onKey('back');
    const value = correct ? answerText : String(spec.answer + 1);
    for (const ch of value) onKey(ch as KeypadKey);
    onKey('ok');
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
