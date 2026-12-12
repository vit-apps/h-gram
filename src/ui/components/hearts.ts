import { MAX_HEARTS } from '../../core/types';
import { heartSvg } from '../../art/ui';
import { G } from '../../i18n/he-game';
import { h, markup, pulse } from '../dom';

export interface HeartsView {
  el: HTMLElement;
  set(count: number): void;
  /** Play the heart-break animation on the heart that was just lost. */
  animateLoss(): void;
  animateGain(): void;
}

/** Row of pixel hearts. `count` full hearts, the rest empty. */
export function createHearts(initial: number, opts: { testid?: string; max?: number } = {}): HeartsView {
  const max = opts.max ?? MAX_HEARTS;
  const el = h('div', { class: 'hearts', testid: opts.testid ?? 'hud-hearts', role: 'img' });
  const cells: HTMLElement[] = [];
  for (let i = 0; i < max; i += 1) {
    const cell = h('span', { class: 'heart' });
    cells.push(cell);
    el.appendChild(cell);
  }
  let current = -1;
  const set = (count: number) => {
    const n = Math.max(0, Math.min(max, Math.round(count)));
    el.setAttribute('aria-label', G.hud.heartsLabel(n));
    el.dataset.hearts = String(n);
    cells.forEach((cell, i) => {
      const full = i < n;
      if (cell.dataset.full === String(full)) return;
      cell.dataset.full = String(full);
      cell.replaceChildren(markup(heartSvg(full)));
      cell.classList.toggle('heart-empty', !full);
    });
    current = n;
  };
  set(initial);
  return {
    el,
    set,
    animateLoss() {
      const cell = cells[Math.max(0, current)];
      if (cell) pulse(cell, 'heart-break', 600);
    },
    animateGain() {
      const cell = cells[Math.max(0, current - 1)];
      if (cell) pulse(cell, 'heart-gain', 700);
    },
  };
}
