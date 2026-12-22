import { describe, expect, it } from 'vitest';
import { nextGoal, nextMathGoal, GOAL } from '../../../src/core/goals';
import { affordable, invCount, type Drop } from '../../../src/core/economy';
import { countMiningRound } from '../../../src/core/explore';
import { MATH_WELCOME_CHEST, switchIsland } from '../../../src/core/islands';
import { CAT, levelIds, learn as learnMath, mathState } from './math-fixtures';
import { newProgress } from '../../../src/core/mastery';
import { todayKey } from '../../../src/core/state';
import { exploreOf } from '../../../src/core/explore';
import type { ContentItem, SaveState } from '../../../src/core/types';
import { BIOMES, NOW, RECIPES, WORLD, state, word } from './fixtures';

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
    s.night = { active: true, mobs: ['w-1', 'w-2'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    expect(goal(s)).toEqual({ kind: 'night', mobs: 2 });
    s.night = { active: false, mobs: [], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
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
    s.night = { active: true, mobs: ['w-1'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    expect(goal(s).kind).toBe('night');
    s.night = { active: false, mobs: [], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    s.hearts = 0;
    expect(goal(s).kind).toBe('rest');
    s.hearts = 5;
    s.events.pending.push({ kind: 'crossword', source: 'boss', day: todayKey(NOW), seed: 1 });
    expect(nextGoal(s, meadow, BIOMES, RECIPES, NOW)).toEqual({ kind: 'event', event: 'crossword' });
  });
});

describe('nextMathGoal: the first tap on a new math island goes to the quarry (§7.6 0:05)', () => {
  const fresh = (): SaveState => mathState();

  it('a fresh math island holding the welcome gift says mine, not craft', () => {
    const s = fresh();
    for (const [id, n] of Object.entries(MATH_WELCOME_CHEST)) expect(invCount(s, id as Drop['id'])).toBeGreaterThanOrEqual(n as number);
    expect(RECIPES.some((r) => affordable(s, r))).toBe(true); // the gift's wood makes a word recipe affordable
    expect(exploreOf(s).miningRoundsDone).toBe(0);
    expect(nextMathGoal(s, CAT, NOW, RECIPES)).toEqual({ kind: 'mine' });
  });

  it('mine wins over every goal but rest and night until one math round is done', () => {
    const s = fresh();
    s.inventory.planks = 6; // crafting table affordable as well
    s.explore.ores.push({ id: 1, block: 'coal-ore', x: 1, y: 1, z: 1, day: todayKey(NOW) });
    learnMath(s, levelIds('quarry')); // even a ready boss waits for the first round
    expect(nextMathGoal(s, CAT, NOW, RECIPES)).toEqual({ kind: 'mine' });
  });

  it('rest and night still come first', () => {
    const s = fresh();
    s.night = { active: true, mobs: ['m-add.1'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    expect(nextMathGoal(s, CAT, NOW, RECIPES)).toEqual({ kind: 'night', mobs: 1 });
    s.hearts = 0;
    expect(nextMathGoal(s, CAT, NOW, RECIPES)).toEqual({ kind: 'rest' });
  });

  it('after one completed math round the usual order returns (craft is offered again)', () => {
    const s = fresh();
    countMiningRound(s);
    expect(nextMathGoal(s, CAT, NOW, RECIPES).kind).toBe('craft');
  });

  it('the gate reads the math island only: word-island rounds do not open it', () => {
    const s = state();
    countMiningRound(s);
    countMiningRound(s);
    switchIsland(s, 'math', () => structuredClone(WORLD));
    expect(nextMathGoal(s, CAT, NOW, RECIPES)).toEqual({ kind: 'mine' });
  });

  it('the word island’s nextGoal is not gated (a fresh player still crafts planks)', () => {
    expect(nextGoal(state(), meadow, BIOMES, RECIPES).kind).toBe('craft');
  });
});
