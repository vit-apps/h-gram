import type { BlockId } from '../core/types';

/** In-memory UI session state (not saved): hotbar slots, selected block, first-mount flag. */
export const session = {
  hotbar: [] as BlockId[],
  selected: null as BlockId | null,
  /** true after the first world mount of this page load (night "session start" check). */
  worldMounted: false,
  /** Wall-clock time of the last regenerated heart; the next hearts row on screen animates it once. */
  heartGainAt: 0,
  /** Boss fight in progress: hits landed so far and hits needed (the overlay shows the foe's health). */
  bossFight: null as { hits: number; max: number } | null,
  /** Math exercises solved in the current round: the bag on the top bar counts them (reset at a round's first exercise). */
  mathBag: 0,
  /** After a craft: the world shows the "place it" hint until this time (or until a block is placed). */
  placeHintUntil: 0,
  /** When the last night fight closed (null: none yet). Creatures wait NIGHT_APPROACH.cooldownMs after it. */
  lastFightEndAt: null as number | null,
  /** Spelling misses per item in this page load: the rule line shows from the second miss on an item. */
  itemMisses: new Map<string, number>(),
};
