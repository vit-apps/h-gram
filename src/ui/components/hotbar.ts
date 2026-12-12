import type { BlockId } from '../../core/types';
import { G, itemName } from '../../i18n/he-game';
import { HOTBAR_SIZE } from '../format';
import { h } from '../dom';
import { itemIcon } from './icons';

export interface HotbarView {
  el: HTMLElement;
  update(slots: readonly BlockId[], counts: (id: BlockId) => number, selected: BlockId | null): void;
}

/** Nine-slot hotbar. Slots hold blocks; the selected one has a bright frame. */
export function createHotbar(onSelect: (id: BlockId) => void): HotbarView {
  const el = h('div', { class: 'hotbar', role: 'toolbar', 'aria-label': G.hud.hotbar, testid: 'hotbar' });
  const cells: HTMLButtonElement[] = [];
  for (let i = 0; i < HOTBAR_SIZE; i += 1) {
    const cell = h('button', {
      type: 'button', class: 'slot', tabindex: '-1', testid: `hotbar-slot-${i}`,
      'aria-label': G.hud.slot(i + 1),
    });
    cells.push(cell);
    el.appendChild(cell);
  }
  return {
    el,
    update(slots, counts, selected) {
      cells.forEach((cell, i) => {
        const id = slots[i];
        cell.replaceChildren();
        cell.onclick = null;
        cell.classList.toggle('slot-empty', !id);
        cell.classList.toggle('slot-selected', !!id && id === selected);
        cell.removeAttribute('data-block');
        if (!id) {
          cell.setAttribute('aria-label', G.hud.slot(i + 1));
          return;
        }
        cell.dataset.block = id;
        cell.setAttribute('aria-label', itemName(id));
        cell.append(itemIcon(id), h('span', { class: 'slot-count' }, counts(id)));
        cell.onclick = () => onSelect(id);
      });
    },
  };
}
