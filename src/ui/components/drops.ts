import type { CraftId, InventoryId } from '../../core/types';
import { itemName } from '../../i18n/he-game';
import { h } from '../dom';
import { itemIcon } from './icons';

export interface DropEntry { id: string; count: number }

/** One "+3 icon" chip. */
export function dropChip(d: DropEntry, delayMs = 0): HTMLElement {
  return h('span', {
    class: 'drop-chip',
    style: { animationDelay: `${delayMs}ms` },
    testid: `drop-${d.id}`,
    'aria-label': `${d.count} ${itemName(d.id as InventoryId | CraftId)}`,
  }, itemIcon(d.id as InventoryId | CraftId), h('span', { class: 'drop-count' }, `+${d.count}`));
}

export function dropRow(drops: readonly DropEntry[]): HTMLElement {
  return h('div', { class: 'drop-row', testid: 'drop-row' }, drops.map((d, i) => dropChip(d, i * 90)));
}
