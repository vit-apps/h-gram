import type { BlockId } from '../core/types';

/** In-memory UI session state (not saved): hotbar slots, selected block, first-mount flag. */
export const session = {
  hotbar: [] as BlockId[],
  selected: null as BlockId | null,
  /** true after the first world mount of this page load (night "session start" check). */
  worldMounted: false,
};
