/** Inventory / recipe / skin icons (art) wrapped as DOM. */
import type { CraftId, InventoryId } from '../../core/types';
import { ART } from '../../art/index';
import { markup } from '../dom';

export function itemIcon(id: InventoryId | CraftId, cls = ''): HTMLElement {
  return markup(ART.icon(id), `item-ico ${cls}`.trim());
}
