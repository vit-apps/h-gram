/**
 * מדף השברים: the order math game (`order` specs, cmp.8; phase 2, plan 2026-12-23 §B and §A.3).
 *
 * Four water tanks stand in an LTR row. The child taps them from the smallest to the largest; each tank flies
 * up onto a staircase shelf with a rising pitch (crack-step: one semitone per place). When the fourth tank is
 * placed the whole order is judged at once by ctx.math.check (one try). Before that a tank can be taken back
 * (tap it again, or press the take-back button); this never costs anything.
 *
 * Testids (all buttons unless noted; the stage is dir="ltr", left = smallest):
 *   order-tile-<i>     the i-th tank of spec.items (i = index in spec.items). Tap = place it on the next shelf
 *                      place; tap a placed tank = take it and every tank after it back
 *   order-undo         take the last placed tank back (disabled while the shelf is empty or after the answer)
 *   order-shelf        the shelf (div); data-result="correct" | "wrong" after the answer
 *   order-slot-<k>     shelf place k = 0..3 (div); data-item = the index of the tank standing there, data-state =
 *                      empty | full | right | wrong (wrong = a place the child had wrong; it now shows the truth)
 *   order-sign-<k>     the "<" between place k and k+1 (div; shown once both places are full)
 *   order-note         the one-line caption after the answer (div, role=status)
 *   mx-order           the root (div)
 * Tile data: data-state = free | placed, data-slot = its place while placed.
 *
 * The right/wrong verdict always comes from ctx.math.check; this file never decides what the answer is (it reads
 * spec.answer only to show the truth after a miss and to drive the test bridge). Never a focusable input; no
 * keypad (tile game). The misconception of a miss goes to env.finish, where the host shows its one-line help.
 */
import type { Fraction, OrderSpec } from '../../../core/types';
import { MATH_ORDER as T } from '../../../i18n/math/order';
import { burstFrom, PARTICLE_PALETTES } from '../../components/feedback';
import { h } from '../../dom';
import type { KeypadKey, MathGameFactory, MathGameMeta, MathGameUi, MathTap } from './game-api';
import './order.css';

/** Host texts (prompt, the right answer after a miss, scene strip). */
export const orderMeta: MathGameMeta<'order'> = {
  prompt: () => T.prompt,
  expected: (spec: OrderSpec) => spec.answer.map((i) => `${spec.items[i]!.n}/${spec.items[i]!.d}`).join(' < '),
  scene: 'falls',
};

/** Tanks hold at most this many parts (the ladders stop at 10; this only guards a broken spec). */
const MAX_PARTS = 12;
/** How long a placed tank's landing class stays. */
const LAND_MS = 380;

/** A tank as parts: d parts (clamped), n of them filled. */
function partsOf(f: Fraction): { total: number; on: number } {
  const total = Math.max(1, Math.min(MAX_PARTS, Math.floor(Number.isFinite(f.d) ? f.d : 1)));
  const on = Math.max(0, Math.min(total, Math.floor(Number.isFinite(f.n) ? f.n : 0)));
  return { total, on };
}

/** The glass tank with its water: parts fill from the bottom. Decorative (the tile or slot carries the label). */
function tankEl(f: Fraction, i: number, mini: boolean): HTMLElement {
  const { total, on } = partsOf(f);
  const tank = h('div', { class: ['ord-tank', mini && 'is-mini'], 'data-i': String(i), role: 'img', 'aria-label': T.waterAria(f.n, f.d) });
  for (let k = 0; k < total; k += 1) tank.appendChild(h('i', { class: ['ord-part', k < on && 'on'] }));
  return tank;
}

export const createOrderGame: MathGameFactory<'order'> = (env, spec: OrderSpec): MathGameUi => {
  const { ctx } = env;
  const k = spec.items.length;

  /** Indices of spec.items in the order the child placed them. */
  let placed: number[] = [];
  let done = false;
  let disposed = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  /** A timer the game owns: dispose() cancels all of them, so nothing touches a removed DOM later. */
  const later = (fn: () => void, ms: number): void => {
    const id = setTimeout(() => { timers.delete(id); if (!disposed) fn(); }, ms);
    timers.add(id);
  };

  // ── DOM ──

  const tiles: HTMLButtonElement[] = spec.items.map((f, i) => h('button', {
    type: 'button',
    class: 'ord-tile',
    tabindex: '-1',
    testid: `order-tile-${i}`,
    'data-i': String(i),
    'data-state': 'free',
    'aria-label': T.tileAria(f.n, f.d),
    onclick: () => tapTile(i),
  },
    tankEl(f, i, false),
    h('div', { class: 'ord-frac', dir: 'ltr', 'aria-hidden': 'true' },
      h('span', { class: 'ord-n' }, String(f.n)),
      h('span', { class: 'ord-line' }),
      h('span', { class: 'ord-d' }, String(f.d))),
    h('span', { class: 'ord-badge', 'aria-hidden': 'true' }),
  ));

  const slots: HTMLElement[] = Array.from({ length: k }, (_, s) => h('div', {
    class: 'ord-slot',
    testid: `order-slot-${s}`,
    'data-state': 'empty',
    'data-slot': String(s),
    style: { '--s': s, '--of': k },
    'aria-label': T.slotEmptyAria(s + 1),
  }, h('span', { class: 'ord-slot-no', 'aria-hidden': 'true' }, T.slotNumber(s + 1))));

  const signs: HTMLElement[] = Array.from({ length: Math.max(0, k - 1) }, (_, s) => h('div', {
    class: 'ord-sign',
    testid: `order-sign-${s}`,
    dir: 'ltr',
    'data-on': 'false',
    'aria-hidden': 'true',
  }, '<'));

  /** The shelf row: slot, sign, slot, sign... in LTR order. */
  const shelfRow = h('div', { class: 'ord-shelf-row', dir: 'ltr' });
  slots.forEach((slot, s) => {
    shelfRow.appendChild(slot);
    if (signs[s]) shelfRow.appendChild(signs[s]!);
  });
  const rainbow = h('div', { class: 'ord-rainbow', 'aria-hidden': 'true' });
  const shelf = h('div', { class: 'ord-shelf', testid: 'order-shelf', role: 'group', 'aria-label': T.shelfAria }, rainbow, shelfRow, h('div', { class: 'ord-plank', 'aria-hidden': 'true' }));

  const noteEl = h('div', { class: 'ord-note', testid: 'order-note', dir: 'rtl', role: 'status', 'aria-live': 'polite' });
  const undoBtn = h('button', {
    type: 'button',
    class: 'ord-undo',
    tabindex: '-1',
    testid: 'order-undo',
    'aria-label': T.undoAria,
    disabled: true,
    onclick: undo,
  }, T.undo);

  const root = h('div', { class: 'mx-order', testid: 'mx-order', dir: 'ltr', 'data-item': spec.itemId },
    h('div', { class: 'ord-hint', dir: 'rtl' }, T.hint),
    h('div', { class: 'ord-tiles', dir: 'ltr', role: 'group', 'aria-label': T.boardAria }, ...tiles),
    shelf,
    h('div', { class: 'ord-bar', dir: 'rtl' }, noteEl, undoBtn),
  );
  env.stage.appendChild(root);
  env.keypad(false);

  // ── drawing the state (all synchronous: a tap reacts within the same frame) ──

  function fillSlot(slot: HTMLElement, s: number, i: number, state: 'full' | 'right' | 'wrong'): void {
    const f = spec.items[i]!;
    slot.dataset.state = state;
    slot.dataset.item = String(i);
    slot.setAttribute('aria-label', T.slotFullAria(s + 1, f.n, f.d));
    slot.replaceChildren(tankEl(f, i, true), h('span', { class: 'ord-slot-no', 'aria-hidden': 'true' }, T.slotNumber(s + 1)));
  }

  function emptySlot(slot: HTMLElement, s: number): void {
    slot.dataset.state = 'empty';
    delete slot.dataset.item;
    slot.classList.remove('is-landing');
    slot.setAttribute('aria-label', T.slotEmptyAria(s + 1));
    slot.replaceChildren(h('span', { class: 'ord-slot-no', 'aria-hidden': 'true' }, T.slotNumber(s + 1)));
  }

  function render(): void {
    tiles.forEach((tile, i) => {
      const at = placed.indexOf(i);
      const f = spec.items[i]!;
      tile.dataset.state = at >= 0 ? 'placed' : 'free';
      if (at >= 0) tile.dataset.slot = String(at); else delete tile.dataset.slot;
      tile.setAttribute('aria-label', at >= 0 ? T.tilePlacedAria(f.n, f.d, at + 1) : T.tileAria(f.n, f.d));
      const badge = tile.querySelector('.ord-badge');
      if (badge) badge.textContent = at >= 0 ? T.slotNumber(at + 1) : '';
    });
    slots.forEach((slot, s) => {
      if (s < placed.length) {
        if (slot.dataset.item !== String(placed[s])) fillSlot(slot, s, placed[s]!, 'full');
      } else if (slot.dataset.state !== 'empty') {
        emptySlot(slot, s);
      }
    });
    signs.forEach((sign, s) => { sign.dataset.on = s + 1 < placed.length ? 'true' : 'false'; });
    undoBtn.disabled = done || placed.length === 0;
  }

  // ── input ──

  function tapTile(i: number): void {
    if (done || disposed) return;
    const at = placed.indexOf(i);
    if (at >= 0) {
      // a placed tank goes back, and every tank after it (the shelf stays a clean run from the left)
      placed = placed.slice(0, at);
      ctx.audio.sfx('tap');
      render();
      return;
    }
    if (placed.length >= k) return;
    placed = [...placed, i];
    const slot = slots[placed.length - 1]!;
    ctx.audio.sfx('crack-step'); // one semitone higher for each place within a few seconds: the shelf climbs
    render();
    slot.classList.remove('is-landing');
    void slot.offsetWidth; // restart the landing animation when the same place is filled again
    slot.classList.add('is-landing');
    later(() => slot.classList.remove('is-landing'), LAND_MS);
    if (placed.length === k) judge();
  }

  function undo(): void {
    if (done || disposed || placed.length === 0) return;
    placed = placed.slice(0, -1);
    ctx.audio.sfx('tap');
    render();
  }

  /** The one place the order is judged and the exercise ends. Everything visual is done before finish(). */
  function judge(): void {
    done = true;
    tiles.forEach((t) => { t.disabled = true; });
    undoBtn.disabled = true;
    const order = [...placed];
    const verdict = ctx.math.check(spec, { game: 'order', order });
    if (verdict.verdict === 'nudge') {
      // not part of this game's rules, but a nudge never uses the try: take the last tank back and go on
      done = false;
      placed = placed.slice(0, -1);
      tiles.forEach((t) => { t.disabled = false; });
      render();
      env.nudge(verdict.reason);
      return;
    }
    const right = verdict.verdict === 'correct';
    const misconception = verdict.verdict === 'wrong' ? verdict.misconception : undefined;
    const wrongCells = new Set<number>(
      verdict.verdict === 'wrong' ? (verdict.cells ?? []).flatMap((c) => (c.row === 'part' ? [c.col] : [])) : [],
    );

    root.classList.add('is-answered');
    root.dataset.result = right ? 'correct' : 'wrong';
    shelf.dataset.result = right ? 'correct' : 'wrong';
    if (right) {
      slots.forEach((slot) => { slot.dataset.state = 'right'; });
      signs.forEach((sign) => { sign.dataset.on = 'true'; });
      noteEl.textContent = T.note.right;
      ctx.audio.sfx('high-five');
      void burstFrom(root, shelf, { count: 24, palette: PARTICLE_PALETTES.gold, spread: 140 });
    } else {
      // the truth lands on the shelf, the places that were wrong are marked
      slots.forEach((slot, s) => {
        const fixed = spec.answer[s];
        if (fixed !== undefined) fillSlot(slot, s, fixed, 'right');
        if (wrongCells.size === 0 || wrongCells.has(s)) slot.classList.add('is-fixed');
        slot.dataset.state = wrongCells.size > 0 && !wrongCells.has(s) ? 'right' : 'wrong';
      });
      signs.forEach((sign) => { sign.dataset.on = 'true'; });
      noteEl.textContent = misconception === 'bigger-denominator-bigger'
        ? T.note.unitFractions
        : misconception === 'reversed-order' ? T.note.reversed : T.note.other;
    }
    env.entry(right);
    env.finish(right
      ? { correct: true, revealed: false }
      : {
        correct: false,
        revealed: false,
        expected: verdict.verdict === 'wrong' ? verdict.expected : '',
        ...(misconception ? { misconception } : {}),
      });
  }

  // ── test bridge ──

  const tileTap = (i: number): MathTap => ({ testid: `order-tile-${i}` });

  /** Length of the prefix the child has placed correctly. */
  function goodPrefix(): number {
    let n = 0;
    while (n < placed.length && placed[n] === spec.answer[n]) n += 1;
    return n;
  }

  /** The taps that solve the exercise from the current state: take back from the first wrong tank, then place the rest. */
  function solution(): MathTap[] {
    if (done || disposed) return [];
    const good = goodPrefix();
    const taps: MathTap[] = [];
    if (placed.length > good) taps.push(tileTap(placed[good]!));
    for (let s = good; s < k; s += 1) taps.push(tileTap(spec.answer[s]!));
    return taps;
  }

  /** One tap that is wrong for the next place: a free tank that is not the next smallest (null when none is left). */
  function wrongTap(): MathTap | null {
    if (done || disposed) return null;
    const next = goodPrefix() === placed.length ? spec.answer[placed.length] : undefined;
    for (let i = 0; i < k; i += 1) {
      if (!placed.includes(i) && i !== next) return tileTap(i);
    }
    return null;
  }

  /** Reach a finish through the same handlers as real taps: place the tanks in the right (or a wrong) order. */
  function autoAnswer(correct: boolean): void {
    if (done || disposed) return;
    if (correct) {
      for (const t of solution()) {
        if (done) break;
        tapTile(Number(t.testid.slice('order-tile-'.length)));
      }
      return;
    }
    // wrong: the right order with the first two tanks swapped (distinct values, so it is always wrong)
    const wrong = [...spec.answer];
    if (k > 1) [wrong[0], wrong[1]] = [wrong[1]!, wrong[0]!];
    if (placed.length > 0) tapTile(placed[0]!); // take everything back, then place the wrong order
    for (const i of wrong) {
      if (done) break;
      tapTile(i);
    }
  }

  /** Tile game: the host's keypad keys do nothing. */
  function onKey(key: KeypadKey): void {
    void key;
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
