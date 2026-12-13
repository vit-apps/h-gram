/**
 * The action ring (ADR-0043): two big buttons that open next to a block near the figure.
 * Pickaxe = break, block = build. On a glowing ore only the pickaxe shows.
 * The ring is dumb: the world screen decides what each button does and what the build button may do.
 */
import type { BlockId } from '../../core/types';
import { G } from '../../i18n/he-game';
import { h, pulse } from '../dom';
import { itemIcon } from './icons';

/** Why the build button is (or is not) usable. */
export type PlaceState = 'ok' | 'no-block' | 'out-of-blocks' | 'no-room';

export interface RingPlace {
  state: PlaceState;
  /** The selected hotbar block (null when nothing is selected). */
  block: BlockId | null;
  /** How many of it are left. */
  count: number;
}

export interface ActionRingOpts {
  /** The screen container the ring is placed in. */
  host: HTMLElement;
  /** Where the tapped block is on screen, in px relative to `host` (null: centre of the island area). */
  anchor: { x: number; y: number } | null;
  /** A glowing ore: only the pickaxe. */
  ore: boolean;
  place: RingPlace;
  onBreak(): void;
  onPlace(): void;
  onClose(): void;
}

export interface ActionRing {
  el: HTMLElement;
  /** Show or clear a short inline hint under the buttons. */
  hint(text: string | null): void;
  /** Re-evaluate the build button (selection or count changed). */
  setPlace(place: RingPlace): void;
  /** Wiggle the pickaxe: "go and mine more". */
  nudgeBreak(): void;
  /** Move the ring to a new anchor. */
  reposition(anchor: { x: number; y: number } | null): void;
  destroy(): void;
}

const MARGIN = 8;
/** Keep the ring below the HUD and banners, above the goal chip, buttons and hotbar. */
const TOP_RESERVED = 112;
const BOTTOM_RESERVED = 250;
/** Gap between the block centre and the ring when it sits below the block (clear of the figure, whose feet stand at block level). */
const GAP_BELOW = 44;
/** Gap when the ring has to sit above the block: clears the figure's head when the block is next to it. */
const GAP_ABOVE = 72;

function hintFor(place: RingPlace): string | null {
  switch (place.state) {
    case 'no-block': return G.ring.noBlock;
    case 'out-of-blocks': return G.hud.outOfBlocks;
    case 'no-room': return G.ring.noRoom;
    case 'ok': return null;
  }
}

/** Put the ring beside the anchor, clamped inside the host so it is never cut off (360x640 and up). */
function placeRing(ring: HTMLElement, host: HTMLElement, anchor: { x: number; y: number } | null): void {
  const hostW = host.clientWidth || host.getBoundingClientRect().width;
  const hostH = host.clientHeight || host.getBoundingClientRect().height;
  // layout size, not getBoundingClientRect: the pop-in animation scales the ring while it is measured
  const w = ring.offsetWidth || 190;
  const hgt = ring.offsetHeight || 90;
  const ax = anchor?.x ?? hostW / 2;
  const ay = anchor?.y ?? hostH * 0.45;
  let left = ax - w / 2;
  // prefer below the block: above it the ring covers the figure standing next to the block
  let top = ay + GAP_BELOW;
  const above = top + hgt > hostH - BOTTOM_RESERVED;
  if (above) top = ay - GAP_ABOVE - hgt;
  // above the block the hint goes on top, so only the buttons sit next to the figure's head
  ring.classList.toggle('ring-above', above);
  const maxLeft = Math.max(MARGIN, hostW - w - MARGIN);
  const maxTop = Math.max(TOP_RESERVED, hostH - BOTTOM_RESERVED - hgt);
  left = Math.min(Math.max(MARGIN, left), maxLeft);
  top = Math.min(Math.max(TOP_RESERVED, top), maxTop);
  // logical properties only: the inline start is the right edge in RTL
  const rtl = getComputedStyle(host).direction === 'rtl';
  ring.style.insetInlineStart = `${Math.round(rtl ? hostW - (left + w) : left)}px`;
  ring.style.insetBlockStart = `${Math.round(top)}px`;
}

export function createActionRing(opts: ActionRingOpts): ActionRing {
  const breakBtn = h('button', {
    type: 'button', class: ['ring-btn', 'ring-break', opts.ore && 'ring-ore'], testid: 'ring-break', 'aria-label': G.ring.break,
    onclick: () => opts.onBreak(),
  }, h('span', { class: 'ring-ico', 'aria-hidden': 'true' }, '⛏'), h('span', { class: 'ring-label' }, G.ring.break));

  const placeIco = h('span', { class: 'ring-ico', 'aria-hidden': 'true' });
  const placeCount = h('span', { class: 'ring-count num', 'aria-hidden': 'true' });
  const placeBtn = h('button', {
    type: 'button', class: 'ring-btn ring-place', testid: 'ring-place', 'aria-label': G.ring.place,
    onclick: () => opts.onPlace(),
  }, placeIco, placeCount, h('span', { class: 'ring-label' }, G.ring.place));

  const closeBtn = h('button', {
    type: 'button', class: 'ring-close', testid: 'ring-close', 'aria-label': G.ring.closeAria,
    onclick: () => opts.onClose(),
  }, h('span', { 'aria-hidden': 'true' }, '✕'));

  const hintEl = h('div', { class: 'ring-hint', testid: 'ring-hint', role: 'status', hidden: true });
  const row = h('div', { class: 'ring-row' }, breakBtn, ...(opts.ore ? [] : [placeBtn]), closeBtn);
  const el = h('div', { class: ['action-ring', opts.ore && 'action-ring-ore'], testid: 'action-ring', role: 'group' }, row, hintEl);

  function hint(text: string | null): void {
    hintEl.hidden = !text;
    hintEl.textContent = text ?? '';
  }

  let lastState: PlaceState | null = null;
  function setPlace(place: RingPlace): void {
    if (opts.ore) return;
    placeIco.replaceChildren(place.block ? itemIcon(place.block) : h('span', { class: 'ring-brick', 'aria-hidden': 'true' }));
    placeCount.textContent = place.block ? String(place.count) : '';
    const usable = place.state === 'ok';
    placeBtn.disabled = !usable;
    placeBtn.classList.toggle('is-disabled', !usable);
    hint(hintFor(place));
    // out of blocks: wiggle the pickaxe once, as a nudge to go and mine more
    if (place.state === 'out-of-blocks' && lastState !== 'out-of-blocks') pulse(breakBtn, 'nudge', 600);
    lastState = place.state;
  }

  setPlace(opts.place);
  opts.host.appendChild(el);
  placeRing(el, opts.host, opts.anchor);

  return {
    el,
    hint,
    setPlace,
    nudgeBreak: () => pulse(breakBtn, 'nudge', 600),
    reposition: (anchor) => placeRing(el, opts.host, anchor),
    destroy: () => el.remove(),
  };
}
