/** Turns the core "what next?" goal into the world's goal chip: text, icon, where a tap leads, what pulses. */
import type { BossKind, ScreenId } from '../app/contracts';
import type { Goal } from '../core/goals';
import { EVENT_EMOJI } from './screens/event-kit';
import { BOSS_FEMININE, BOSS_NAMES, G, itemName } from '../i18n/he-game';

/** Which element of the world HUD gently pulses for this goal. */
export type GoalTarget = 'mine' | 'craft' | 'night' | 'boss' | 'quest' | 'rest' | 'event' | 'ore';

export interface GoalView {
  kind: Goal['kind'];
  icon: string;
  text: string;
  route: ScreenId;
  /** Recipe to highlight on the crafting screen. */
  recipe?: string;
  target: GoalTarget;
  /** For the 'ore' goal: the glowing rock to walk to (a tap does not leave the island). */
  oreId?: number;
}

export function describeGoal(goal: Goal, boss: BossKind): GoalView {
  switch (goal.kind) {
    case 'rest':
      return { kind: 'rest', icon: '😴', text: G.goal.rest, route: 'recovery', target: 'rest' };
    case 'night':
      return { kind: 'night', icon: '🌙', text: G.goal.night(G.mobs(goal.mobs)), route: 'night', target: 'night' };
    case 'boss':
      return { kind: 'boss', icon: '🐉', text: G.goal.boss, route: 'boss', target: 'boss' };
    case 'craft':
      return { kind: 'craft', icon: '🧰', text: G.goal.craft(itemName(goal.recipe)), route: 'crafting', recipe: goal.recipe, target: 'craft' };
    case 'boss-progress':
      return {
        kind: 'boss-progress', icon: '⛏', route: 'mining', target: 'mine',
        text: G.boss.wordsToWake(goal.missing, BOSS_NAMES[boss], BOSS_FEMININE.has(boss)),
      };
    case 'event':
      return { kind: 'event', icon: EVENT_EMOJI[goal.event], text: G.events.chip, route: 'event', target: 'event' };
    case 'ore':
      return { kind: 'ore', icon: '✨', text: G.ore.goal, route: 'world', target: 'ore', oreId: goal.oreId };
    case 'quest':
      return { kind: 'quest', icon: '🧑‍🌾', text: G.goal.quest, route: 'quest', target: 'quest' };
    case 'collect': {
      const first = goal.missing[0];
      const text = first
        ? G.goal.collect(first.count, itemName(first.id), itemName(goal.recipe))
        : G.goal.craft(itemName(goal.recipe));
      return { kind: 'collect', icon: '⛏', text, route: 'mining', recipe: goal.recipe, target: 'mine' };
    }
    case 'mine':
      return { kind: 'mine', icon: '⛏', text: G.goal.mine, route: 'mining', target: 'mine' };
    default:
      // The phase-2 kinds (table, rematch, citadel) are described by island-nav's describePhase2 before this is asked.
      return { kind: 'mine', icon: '⛏', text: G.goal.mine, route: 'mining', target: 'mine' };
  }
}
