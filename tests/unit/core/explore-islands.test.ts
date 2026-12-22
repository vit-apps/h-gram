/**
 * Cross-island rules (C3): ore caps per island and in total, events on the word island only,
 * recipes and trades reachable from the math island, and the math island's goal chip.
 */
import { describe, expect, it } from 'vitest';
import { ORE, countMiningRound, exploreOf, maybeSpawnOre, oreSpawnsTodayTotal, type Cell } from '../../../src/core/explore';
import { canCraft, recipeUnlocked, tradeableBlocks, tradeEmeraldForBlocks } from '../../../src/core/economy';
import { dailyEventReady, eventsVisible, EVENTS } from '../../../src/core/events';
import { MATH_GOAL, nextGoal, nextMathGoal } from '../../../src/core/goals';
import { switchIsland } from '../../../src/core/islands';
import { createRng } from '../../../src/core/rng';
import { createInitialState, todayKey } from '../../../src/core/state';
import type { Recipe, SaveState, WorldSave } from '../../../src/core/types';
import { BIOMES as WORD_BIOMES, DAY, MIN, NOW, RECIPES, SAMPLE, WORLD } from './fixtures';
import { BIOMES as MATH_BIOMES, CAT, factsOf, learn, levelIds, prog } from './math-fixtures';

const BIG: WorldSave = { size: [32, 8, 32], blocks: '', avatar: { x: 0, z: 0 } };
const cands: Cell[] = [];
for (let x = 4; x < 30; x += 4) for (let z = 4; z < 30; z += 4) cands.push({ x, y: 2, z });

function twoIslands(): SaveState {
  const s = createInitialState(NOW, structuredClone(BIG));
  switchIsland(s, 'math', () => structuredClone(BIG));
  switchIsland(s, 'word', () => structuredClone(BIG));
  // enough biomes for an ore cap of 3 on both islands, and a round played on each
  s.biomes.unlocked = ['meadow', 'forest', 'desert', 'mountains'];
  s.parked.math!.biomes.unlocked = ['quarry', 'canyon', 'valley', 'towers'];
  s.explore.miningRoundsDone = 5;
  s.parked.math!.explore.miningRoundsDone = 5;
  return s;
}

/** Spawn on the current island until refused (the child mines each ore at once). */
function spawnAll(s: SaveState, now: number, trigger: 'round' | 'daily' = 'round', tries = 20): number {
  let n = 0;
  for (let i = 0; i < tries; i++) {
    const ore = maybeSpawnOre(s, cands, createRng(i + 1 + n * 31), now, trigger, { x: 0, z: 0 });
    if (ore) { n++; exploreOf(s).ores = []; }
  }
  return n;
}
const other = (s: SaveState) => (s.currentIsland === 'word' ? 'math' : 'word');
const flip = (s: SaveState) => switchIsland(s, other(s), () => structuredClone(BIG));

describe('ore caps per island and in total (§3.4)', () => {
  it('numbers: per island unchanged (4), 5 in total, 1 guaranteed per island', () => {
    expect(ORE.maxSpawnsPerDay).toBe(4);
    expect(ORE.maxSpawnsPerDayTotal).toBe(5);
    expect(ORE.dailyGuaranteed).toBe(1);
  });

  it('word-only play is unchanged: 4 a day', () => {
    const s = twoIslands();
    expect(spawnAll(s, NOW)).toBe(4);
  });

  it('switching islands can’t exceed 5 a day in total', () => {
    const s = twoIslands();
    expect(spawnAll(s, NOW)).toBe(4);
    flip(s);
    expect(spawnAll(s, NOW)).toBe(1);
    flip(s);
    expect(spawnAll(s, NOW)).toBe(0);
    expect(oreSpawnsTodayTotal(s, NOW)).toBe(5);
  });

  it('property: any switch/spawn sequence stays ≤ 4 per island and ≤ 5 in total per day', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rng = createRng(seed);
      const s = twoIslands();
      let now = NOW;
      for (let step = 0; step < 40; step++) {
        const r = rng.next();
        if (r < 0.25) flip(s);
        else if (r < 0.3) now += 3 * 60 * MIN; // same day mostly; may cross midnight
        else {
          const ore = maybeSpawnOre(s, cands, rng, now, rng.next() < 0.5 ? 'round' : 'daily', { x: 0, z: 0 });
          if (ore && rng.next() < 0.8) exploreOf(s).ores = [];
        }
        const day = todayKey(now);
        const per = [s.explore, s.parked[other(s)]!.explore].map((e) => (e.oreDay === day ? e.oreSpawnsToday : 0));
        for (const n of per) expect(n).toBeLessThanOrEqual(ORE.maxSpawnsPerDay);
        expect(per[0]! + per[1]!).toBeLessThanOrEqual(ORE.maxSpawnsPerDayTotal);
        expect(oreSpawnsTodayTotal(s, now)).toBe(per[0]! + per[1]!);
      }
    }
  });

  it('the daily guaranteed ore still comes on the second island after 4 on the first', () => {
    const s = twoIslands();
    expect(spawnAll(s, NOW)).toBe(4);
    flip(s);
    expect(maybeSpawnOre(s, cands, createRng(1), NOW, 'daily', { x: 0, z: 0 })).not.toBeNull();
  });

  it('a day on the other island does not count once it is over', () => {
    const s = twoIslands();
    expect(spawnAll(s, NOW)).toBe(4);
    flip(s);
    expect(spawnAll(s, NOW + DAY)).toBe(4);
  });

  it('the math island needs its own first round (miningRoundsDone is per island)', () => {
    const s = twoIslands();
    flip(s);
    s.explore.miningRoundsDone = 0;
    expect(maybeSpawnOre(s, cands, createRng(1), NOW, 'daily', { x: 0, z: 0 })).toBeNull();
    countMiningRound(s);
    expect(maybeSpawnOre(s, cands, createRng(1), NOW, 'round', { x: 0, z: 0 })).not.toBeNull();
  });

  it('a one-island save (math never visited) behaves as before', () => {
    const s = createInitialState(NOW, structuredClone(BIG));
    s.biomes.unlocked = ['meadow', 'forest', 'desert', 'mountains'];
    s.explore.miningRoundsDone = 3;
    expect(spawnAll(s, NOW)).toBe(4);
    expect(oreSpawnsTodayTotal(s, NOW)).toBe(4);
  });

  it('ore kinds on the math island follow the math biome table', () => {
    const s = twoIslands();
    flip(s);
    s.biomes.current = 'quarry';
    for (let i = 0; i < 30; i++) {
      const ore = maybeSpawnOre(s, cands, createRng(i + 1), NOW + i * DAY, 'daily', { x: 0, z: 0 });
      exploreOf(s).ores = [];
      if (ore) expect(['coal-ore', 'iron-ore']).toContain(ore.block);
    }
  });
});

describe('events: word island only; the gate counts both islands (§5.3)', () => {
  /** 12+ known meadow words for the event pool. */
  function eventReady(): SaveState {
    const s = createInitialState(NOW, structuredClone(WORLD));
    const content = SAMPLE;
    for (const c of content) s.progress[c.id] = prog(1);
    return s;
  }
  const content = Array.from({ length: 14 }, (_, i) => ({ ...SAMPLE[0]!, id: `w-e${i}`, text: ['שולחן', 'כלבים', 'ספרים', 'בתים', 'שמשה', 'לחמים', 'ילדה', 'גינה', 'פרחים', 'עצים', 'אבנים', 'דגים', 'סוסים', 'פילים'][i]!, hint: 'רמז' }));

  it('eventsVisible is false on the math island, even in the day with hearts', () => {
    const s = eventReady();
    expect(eventsVisible(s)).toBe(true);
    switchIsland(s, 'math', () => WORLD);
    expect(eventsVisible(s)).toBe(false);
    switchIsland(s, 'word', () => WORLD);
    expect(eventsVisible(s)).toBe(true);
  });

  it('a math round opens the word island’s daily event (stats.daily is shared)', () => {
    const s = eventReady();
    for (const c of content) s.progress[c.id] = prog(1);
    switchIsland(s, 'math', () => WORLD);
    s.stats.daily.push({ day: todayKey(NOW), exercises: EVENTS.roundGate, correct: 5, minutes: 2 });
    expect(dailyEventReady(s, content, NOW)).toBeNull(); // never offered on the math island
    switchIsland(s, 'word', () => WORLD);
    expect(dailyEventReady(s, content, NOW)).not.toBeNull();
  });
});

describe('economy across islands (ADR-0050)', () => {
  const torch: Recipe = RECIPES.find((r) => r.id === 'torch')!;
  const chest: Recipe = RECIPES.find((r) => r.id === 'chest')!;

  it('recipes follow the word island’s biomes wherever the child is', () => {
    const s = createInitialState(NOW, structuredClone(WORLD));
    s.biomes.unlocked = ['meadow', 'forest'];
    switchIsland(s, 'math', () => WORLD);
    expect(s.biomes.unlocked).toEqual(['quarry']);
    expect(recipeUnlocked(s, torch)).toBe(true);
    expect(recipeUnlocked(s, chest)).toBe(true);
    expect(recipeUnlocked(s, RECIPES.find((r) => r.id === 'glass')!)).toBe(false);
    s.inventory.planks = 8;
    expect(canCraft(s, chest)).toBe(true);
  });

  it('word-island behaviour unchanged on the word island', () => {
    const s = createInitialState(NOW, structuredClone(WORLD));
    expect(recipeUnlocked(s, torch)).toBe(true);
    expect(recipeUnlocked(s, chest)).toBe(false);
    s.biomes.unlocked.push('forest');
    expect(recipeUnlocked(s, chest)).toBe(true);
  });

  it('tradeable blocks are the union of both islands (word trades reachable from the math island)', () => {
    const s = createInitialState(NOW, structuredClone(WORLD));
    s.biomes.unlocked = ['meadow', 'forest'];
    const wordOnly = tradeableBlocks(s, WORD_BIOMES);
    expect(wordOnly).toEqual(['torch', 'bed', 'door', 'bookshelf']);
    switchIsland(s, 'math', () => WORLD);
    expect(tradeableBlocks(s, WORD_BIOMES)).toEqual(wordOnly);
    // the wells biome adds glass (a rare block) once it is open on the math island
    const both = [...WORD_BIOMES, ...MATH_BIOMES];
    expect(tradeableBlocks(s, both)).toEqual(wordOnly);
    s.biomes.unlocked.push('wells');
    expect(tradeableBlocks(s, both)).toEqual(['torch', 'bed', 'door', 'glass', 'bookshelf']);
    switchIsland(s, 'word', () => WORLD);
    expect(tradeableBlocks(s, both)).toEqual(['torch', 'bed', 'door', 'glass', 'bookshelf']);
    s.inventory.emerald = 1;
    expect(tradeEmeraldForBlocks(s, 'glass', both)).toBe(true);
  });
});

describe('nextMathGoal (§5.3 order)', () => {
  /** A math island after its first completed round (before it, the goal is always mine: see goals.test.ts). */
  function math(): SaveState {
    const s = createInitialState(NOW, structuredClone(WORLD));
    switchIsland(s, 'math', () => structuredClone(WORLD));
    s.explore.miningRoundsDone = 1;
    return s;
  }
  const ore = (s: SaveState, id: number, x: number, z: number) => s.explore.ores.push({ id, block: 'coal-ore', x, y: 1, z, day: todayKey(NOW) });

  it('a brand-new math island: mine (the quarry first); after round 1, boss progress (the named goal)', () => {
    const s = math();
    s.explore.miningRoundsDone = 0;
    expect(nextMathGoal(s, CAT, NOW)).toEqual({ kind: 'mine' });
    expect(nextMathGoal(math(), CAT, NOW)).toEqual({ kind: 'boss-progress', missing: 4 });
  });

  it('rest first', () => {
    const s = math();
    s.hearts = 0;
    s.night = { active: true, mobs: ['m-add.1'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    expect(nextMathGoal(s, CAT, NOW)).toEqual({ kind: 'rest' });
  });

  it('then the night (this island’s mobs only)', () => {
    const s = math();
    s.night = { active: true, mobs: ['m-add.1', 'f-2x5'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    expect(nextMathGoal(s, CAT, NOW)).toEqual({ kind: 'night', mobs: 2 });
    const t = math();
    t.parked.word!.night = { active: true, mobs: ['w-a'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    expect(nextMathGoal(t, CAT, NOW).kind).not.toBe('night');
  });

  it('then the boss when ready', () => {
    const s = math();
    learn(s, levelIds('quarry'));
    ore(s, 9, 3, 3);
    expect(nextMathGoal(s, CAT, NOW)).toEqual({ kind: 'boss' });
  });

  it('then the nearest ore (the minecart ride)', () => {
    const s = math();
    s.world.avatar = { x: 0, z: 0 };
    ore(s, 1, 9, 9);
    ore(s, 2, 2, 1);
    s.explore.miningRoundsDone = 1;
    s.progress['m-add.1'] = prog(1);
    s.progress['f-2x5'] = prog(0);
    expect(nextMathGoal(s, CAT, NOW)).toEqual({ kind: 'ore', oreId: 2 });
  });

  it('then the builder’s order', () => {
    const s = math();
    s.explore.miningRoundsDone = 1;
    s.progress['m-add.1'] = prog(1);
    s.progress['f-2x5'] = prog(0);
    expect(nextMathGoal(s, CAT, NOW)).toEqual({ kind: 'quest' }); // the builder's order (no list quests on the math island)
  });

  it('then a new affordable recipe (word-island recipes, unlocked by the word island)', () => {
    const s = math();
    const goal = nextMathGoal(s, CAT, NOW, RECIPES);
    expect(goal).toEqual({ kind: 'craft', recipe: 'planks' }); // starter wood
    s.inventory.planks = 1; // owns planks now
    s.inventory.wood = 0;
    expect(nextMathGoal(s, CAT, NOW, RECIPES).kind).toBe('boss-progress');
  });

  it('then boss progress, counting the valley’s fact gate', () => {
    const s = math();
    s.biomes = { unlocked: ['quarry', 'canyon', 'valley'], current: 'valley', bossesBeaten: ['quarry', 'canyon'] };
    learn(s, levelIds('valley'));
    learn(s, factsOf('C').slice(0, 4).map((f) => f.id));
    s.orderDay = todayKey(NOW); // today's builder order already done
    expect(nextMathGoal(s, CAT, NOW)).toEqual({ kind: 'boss-progress', missing: 2 });
  });

  it('then mine (boss ready but hearts < 3, or nothing left)', () => {
    const s = math();
    learn(s, levelIds('quarry'));
    s.hearts = 2;
    expect(nextMathGoal(s, CAT, NOW)).toEqual({ kind: 'mine' });
    const t = math();
    t.biomes.bossesBeaten = ['quarry'];
    expect(nextMathGoal(t, CAT, NOW)).toEqual({ kind: 'mine' });
  });

  it('never suggests a word event, a parent-list quest or a collect goal on the math island', () => {
    const s = math();
    s.parked.word!.events.pending.push({ kind: 'crossword', source: 'boss', day: todayKey(NOW), seed: 1 });
    s.parentLists.push({ id: 'l1', title: 'רשימה', createdAt: NOW, active: true, items: [SAMPLE[0]!], questDone: false });
    for (let i = 0; i < 5; i++) {
      const g = nextMathGoal(s, CAT, NOW, RECIPES);
      expect(['event', 'quest', 'collect']).not.toContain(g.kind); // no order today either (no math round yet)
    }
  });

  it('MATH_GOAL documents the order', () => {
    expect(MATH_GOAL.order).toEqual(['rest', 'night', 'boss', 'ore', 'quest', 'craft', 'boss-progress', 'mine']);
  });

  it('the word island’s nextGoal is unchanged (still works after a math visit)', () => {
    const s = math();
    switchIsland(s, 'word', () => WORLD);
    expect(nextGoal(s, SAMPLE, WORD_BIOMES, RECIPES, NOW)).toEqual({ kind: 'craft', recipe: 'planks' });
  });
});
