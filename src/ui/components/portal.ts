/**
 * Island arrival effects (screens-dev U6):
 *  - `playPortal`: the 0.8 s "changing dimension" swirl that hides the island switch (gameplay §5.1).
 *  - `installDigitHint`: the one pulsing finger under the ones column of the very first math exercise (gameplay §7.6).
 *
 * Both live on `document.body`, outside any screen, so they survive the router swapping screens underneath.
 * CSS logical properties only (the one computed offset uses inset-inline-start, so it follows the RTL page).
 */
import type { Audio, SaveState } from '../../core/types';
import { isMathItemId } from '../../core/islands';
import { MATH_NAV } from '../../i18n/he-game';
import { portalSvg } from '../../art/ui';
import { h, markup, prefersReducedMotion, sleep } from '../dom';
import '../island-nav.css';

export interface PortalOpts {
  audio: Pick<Audio, 'sfx'>;
  /** Total length. Default 800 ms. */
  durationMs?: number;
  /** Runs while the swirl covers the screen: switch the island (and mount the new screen) here. */
  midpoint?: () => Promise<void> | void;
  /** Where the overlay goes. Default document.body. */
  host?: HTMLElement;
  /** Timer seam for tests. */
  wait?: (ms: number) => Promise<void>;
}

/** The swirl covers the screen after this share of the duration; the rest uncovers the new island. */
export const PORTAL_COVER_SHARE = 0.45;
export const PORTAL_MS = 800;

/** Sparkles that fly outward from the portal (fixed angles: the look is the same every time). */
const SPARKS = 10;

export async function playPortal(opts: PortalOpts): Promise<void> {
  const total = Math.max(0, opts.durationMs ?? PORTAL_MS);
  const wait = opts.wait ?? sleep;
  const reduced = prefersReducedMotion();
  const fx = h('div', {
    class: 'portal-fx', testid: 'portal', role: 'img', 'aria-label': MATH_NAV.portalLabel,
    style: { '--portal-ms': `${total}ms`, '--portal-cover': `${Math.round(total * PORTAL_COVER_SHARE)}ms` },
  },
  h('div', { class: 'portal-swirl' }),
  markup(portalSvg(), 'portal-arch'),
  ...Array.from({ length: SPARKS }, (_, i) => h('i', { class: 'portal-spark', style: { '--a': `${Math.round((360 / SPARKS) * i)}deg`, '--d': `${i % 3}` } })));
  if (reduced) fx.classList.add('portal-calm');
  (opts.host ?? document.body).appendChild(fx);
  opts.audio.sfx('portal');
  try {
    const cover = Math.round(total * PORTAL_COVER_SHARE);
    await wait(cover);
    await opts.midpoint?.();
    fx.classList.add('portal-out');
    await wait(Math.max(0, total - cover));
  } finally {
    fx.remove();
  }
}

// ───────────── the first-digit finger ─────────────

interface HintCtx { store: { get(): SaveState } }

/** "The child has answered a math exercise": any math item seen. */
export function hasMathProgress(state: SaveState): boolean {
  for (const [id, p] of Object.entries(state.progress)) if (isMathItemId(id) && p.seen > 0) return true;
  return false;
}

let active: (() => void) | null = null;

const HINT_MARGIN = 8;

/** Physical left edge of the pill: centred on `center`, but always inside the viewport (a 4-digit add puts the ones column at the right edge). */
export function clampHintLeft(center: number, width: number, view: number, margin = HINT_MARGIN): number {
  const max = view - margin - width;
  return Math.max(margin, Math.min(center - width / 2, max));
}

/**
 * Watches the page and, while the child has never answered a math exercise, puts a pulsing finger and
 * "מתחילים מהאחדות" under the ones column of the first column exercise that shows the digit keypad. It goes away on the
 * first keypad tap, or when the exercise closes (it comes back with the next one if no key was tapped).
 * One finger per page: a second install returns the running one's disposer.
 */
export function installDigitHint(ctx: HintCtx, doc: Document = document): () => void {
  if (active) return active;
  let hint: HTMLElement | null = null;
  let anchor: Element | null = null;
  let obs: MutationObserver | null = null;

  const removeHint = (): void => { hint?.remove(); hint = null; anchor = null; };
  const dispose = (): void => {
    removeHint();
    obs?.disconnect();
    obs = null;
    doc.removeEventListener('pointerdown', onDown, true);
    doc.removeEventListener('click', onDown, true);
    if (active === dispose) active = null;
  };
  function onDown(ev: Event): void {
    const t = ev.target;
    if (hint && t instanceof Element && t.closest('[data-testid^="mkey-"]')) dispose();
  }
  /** The bottom edge a box will have once it stops animating: the 🔦 button grows in from scale 0.6, and a transformed rect would
   *  put the finger on its lower half. The scale is about the centre, so centre + half the layout height is the settled edge
   *  (plus its 3px drop shadow). */
  const fullBottom = (el: HTMLElement): number => {
    const r = el.getBoundingClientRect();
    return r.top + r.height / 2 + Math.max(el.offsetHeight, r.height) / 2 + 3;
  };
  /** Below the ones cell, and below anything that opens under it (the 🔦 button, its explanation bubble). */
  const anchorBottom = (cell: Element): number => {
    let bottom = cell.getBoundingClientRect().bottom;
    const help = doc.querySelector<HTMLElement>('[data-testid="col-help-0"]');
    if (help && !help.hidden) bottom = Math.max(bottom, fullBottom(help));
    const bubble = doc.querySelector<HTMLElement>('[data-testid="col-help-text"]');
    if (bubble?.textContent) bottom = Math.max(bottom, bubble.getBoundingClientRect().bottom);
    return bottom;
  };
  /** The page is RTL: the inline start is the right edge, so convert the physical left into an inline-start offset. */
  const place = (el: HTMLElement, cell: Element): void => {
    const r = cell.getBoundingClientRect();
    const view = doc.documentElement.clientWidth || (doc.defaultView?.innerWidth ?? 0);
    const width = el.offsetWidth;
    const left = clampHintLeft(r.left + r.width / 2, width, view);
    const rtl = (doc.defaultView?.getComputedStyle(doc.body).direction ?? 'rtl') === 'rtl';
    el.style.setProperty('inset-block-start', `${Math.round(anchorBottom(cell) + 6)}px`);
    el.style.setProperty('inset-inline-start', `${Math.round(rtl ? view - (left + width) : left)}px`);
  };
  const show = (cell: Element): void => {
    anchor = cell;
    hint = h('div', {
      class: 'digit-hint', testid: 'digit-hint', role: 'status', 'aria-label': MATH_NAV.welcome.firstDigitAria,
    }, h('span', { class: 'digit-hint-finger', 'aria-hidden': 'true' }, '👆'), h('span', { class: 'digit-hint-text' }, MATH_NAV.welcome.firstDigit));
    doc.body.appendChild(hint);
    place(hint, cell);
  };
  const check = (): void => {
    if (hasMathProgress(ctx.store.get())) { dispose(); return; }
    // the miss / timeout panel replaces the keypad: the finger gives way so it never covers the panel's title
    const keyUp = doc.querySelector('[data-testid="mkey-0"]') !== null && doc.querySelector('[data-testid="exercise-feedback"]') === null;
    if (hint) {
      if (!anchor || !doc.body.contains(anchor) || !keyUp) removeHint();
      else place(hint, anchor);
      return;
    }
    const cell = doc.querySelector('[data-testid="col-cell-0"]');
    if (keyUp && cell) show(cell);
  };

  doc.addEventListener('pointerdown', onDown, true);
  doc.addEventListener('click', onDown, true);
  obs = new MutationObserver(check);
  obs.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'], characterData: true });
  active = dispose;
  check();
  return dispose;
}
