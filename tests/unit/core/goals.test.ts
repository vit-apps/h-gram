import { describe, expect, it } from 'vitest';
import { nextGoal, GOAL } from '../../../src/core/goals';
import { newProgress } from '../../../src/core/mastery';
import { todayKey } from '../../../src/core/state';
import { exploreOf } from '../../../src/core/explore';
import type { ContentItem, SaveState } from '../../../src/core/types';
import { BIOMES, NOW, RECIPES, state, word } from './fixtures';

const meadow: ContentItem[] = Array.from({ length: 20 }, (_, i) => word(`w-${i}`, 'בית'));

function learn(s: SaveState, n: number): void {
  for (let i = 0; i < n; i++) s.progress[`w-${i}`] = { ...newProgress(NOW), seen: 3, correct: 3, level: 2 };
}

const goal = (s: SaveState) => nextGoal(s, meadow, BIOMES, RECIPES);

describe('nextGoal (what the world screen suggests next)', () => {
  it('a fresh player is told to craft planks from the starter wood', () => {
    expect(goal(state())).toEqual({ kind: 'craft', recipe: 'planks' });
  });

  it('rest comes first, then the night, then a ready boss', () => {
    const s = state();
    learn(s, 20);
    s.hearts = 0;
    expect(goal(s).kind).toBe('rest');
    s.hearts = 5;
    s.night = { active: true, mobs: ['w-1', 'w-2'], lastNightDay: todayKey(NOW), pendingMisses: [] };
    expect(goal(s)).toEqual({ kind: 'night', mobs: 2 });
    s.night = { active: false, mobs: [], lastNightDay: todayKey(NOW), pendingMisses: [] };
    expect(goal(s)).toEqual({ kind: 'boss' });
  });

  it('suggests a new affordable recipe, not one the child already owns', () => {
    const s = state();
    s.inventory = { planks: 6 };
    expect(goal(s)).toEqual({ kind: 'craft', recipe: 'crafting-table' });
    s.inventory = { planks: 6, 'crafting-table': 1 };
    expect(goal(s)).toEqual({ kind: 'craft', recipe: 'door' });
  });

  it('when nothing new is affordable, names the closest recipe and what is missing', () => {
    const s = state();
    s.inventory = { planks: 3, string: 1, 'crafting-table': 1, door: 1, fence: 1 };
    const g = goal(s);
    expect(g.kind).toBe('collect');
    if (g.kind !== 'collect') return;
    expect(g.recipe).toBe('bed');
    expect(g.missing).toEqual([{ id: 'string', count: 2 }]);
  });

  it('when the boss is close, it points at the boss', () => {
    const s = state();
    s.inventory = { planks: 3, 'crafting-table': 1, door: 1, fence: 1 };
    const needed = Math.ceil(0.6 * meadow.length); // 12
    learn(s, needed - GOAL.bossCloseWords);
    expect(goal(s)).toEqual({ kind: 'boss-progress', missing: GOAL.bossCloseWords });
  });

  it('the villager quest is suggested when nothing more urgent is waiting', () => {
    const s = state();
    s.inventory = { 'crafting-table': 1, door: 1, fence: 1, bed: 1, torch: 1 };
    s.parentLists.push({ id: 'l1', title: 'שבוע', createdAt: NOW, active: true, items: [word('p-l1-1', 'גדר', { source: 'parent', listId: 'l1' })], questDone: false });
    expect(goal(s)).toEqual({ kind: 'quest' });
  });

  it('falls back to words-until-boss, then to plain mining', () => {
    const s = state();
    s.inventory = { 'crafting-table': 1, door: 1, fence: 1, bed: 1, torch: 1, planks: 1 };
    // nothing is close: every remaining recipe misses a lot
    const g = goal(s);
    expect(['collect', 'boss-progress']).toContain(g.kind);
    s.biomes.bossesBeaten = ['meadow'];
    for (const r of RECIPES) (s.inventory as Record<string, number>)[r.id] = 1;
    expect(goal(s)).toEqual({ kind: 'mine' });
  });

  it('a waiting ore spot comes after an event and before a new recipe; rest and night still come first', () => {
    const s = state();
    s.world.avatar = { x: 0, z: 0 };
    const ex = exploreOf(s);
    ex.ores.push({ id: 4, block: 'coal-ore', x: 9, y: 3, z: 9, day: todayKey(NOW) }, { id: 5, block: 'iron-ore', x: 2, y: 3, z: 1, day: todayKey(NOW) });
    // the starter wood makes 'craft planks' available, yet the ore wins and the nearest ore is named
    expect(goal(s)).toEqual({ kind: 'ore', oreId: 5 });
    s.night = { active: true, mobs: ['w-1'], lastNightDay: todayKey(NOW), pendingMisses: [] };
    expect(goal(s).kind).toBe('night');
    s.night = { active: false, mobs: [], lastNightDay: todayKey(NOW), pendingMisses: [] };
    s.hearts = 0;
    expect(goal(s).kind).toBe('rest');
    s.hearts = 5;
    s.events.pending.push({ kind: 'crossword', source: 'boss', day: todayKey(NOW), seed: 1 });
    expect(nextGoal(s, meadow, BIOMES, RECIPES, NOW)).toEqual({ kind: 'event', event: 'crossword' });
  });
});
