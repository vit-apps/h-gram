import type { ContentItem, ParentList, Rng, SaveState } from './types';
import { addInv } from './economy';
import { buildRound } from './scheduler';

/** Villager quests built from active parent lists. */
export const QUEST = { maxItems: 8, roundSize: 4, emeraldReward: 1 } as const;

/** The list the villager asks about: first active list with items and questDone = false. Null → villager hidden. */
export function villagerList(state: SaveState): ParentList | null {
  return state.parentLists.find((l) => l.active && !l.questDone && l.items.length > 0) ?? null;
}

/** Up to 8 items of the list, split into rounds of 4. */
export function questRounds(state: SaveState, content: ContentItem[], rng: Rng, now: number, listId: string): string[][] {
  const ids = buildRound(state, content, rng, now, { size: QUEST.maxItems, listId });
  const rounds: string[][] = [];
  for (let i = 0; i < ids.length; i += QUEST.roundSize) rounds.push(ids.slice(i, i + QUEST.roundSize));
  return rounds;
}

/** Quest finished: +1 emerald and the list's questDone = true (then checkAchievements gives 'quest-done'). */
export function completeQuest(state: SaveState, listId: string): boolean {
  const list = state.parentLists.find((l) => l.id === listId);
  if (!list || list.questDone) return false;
  list.questDone = true;
  addInv(state, 'emerald', QUEST.emeraldReward);
  return true;
}
