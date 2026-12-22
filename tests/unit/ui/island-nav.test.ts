import { describe, expect, it } from 'vitest';
import type { ContentItem, IslandId, SaveState } from '../../../src/core/types';
import { islandOf, switchIsland } from '../../../src/core/islands';
import { nextGoal } from '../../../src/core/goals';
import type { Goal } from '../../../src/core/goals';
import { newProgress } from '../../../src/core/mastery';
import { todayKey } from '../../../src/core/state';
import { describeGoal } from '../../../src/ui/goal-view';
import {
  FAST_APPROACH_SPEED, ISLAND_ROUTES, bossIsReady, describeMathGoal, goalFor, islandPath, islandStatus, islandView, routesOf,
  tutorialFor, villagerHere,
} from '../../../src/ui/island-nav';
import type { NavData } from '../../../src/ui/island-nav';
import { BIOME_NAMES, BOSS_NAMES, G, MATH_COMMON, MATH_NAV } from '../../../src/i18n/he-game';
import { FAST_MOB } from '../../../src/core/timer';
import { exploreOf } from '../../../src/core/explore';
import { BIOMES as WORD_BIOMES, NOW, RECIPES, WORLD, state as wordState, word } from '../core/fixtures';
import { BIOMES as MATH_BIOMES, CAT, LEVELS, learn, levelIds, mathState, prog } from '../core/math-fixtures';

const meadow: ContentItem[] = Array.from({ length: 20 }, (_, i) => word(`w-${i}`, 'בית'));
const DATA: NavData = { words: meadow, wordBiomes: WORD_BIOMES, math: CAT };
const learnWords = (s: SaveState, n: number): void => {
  for (let i = 0; i < n; i++) s.progress[`w-${i}`] = { ...newProgress(NOW), seen: 3, correct: 3, level: 2 };
};
const NIGHT = (mobs: string[]) => ({ active: true, mobs, lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] as string[] });

/** A save on the math island with the word island parked. */
const onMath = (): SaveState => mathState();
/** A save on the word island that has visited math (math parked). */
function onWordAfterMath(): SaveState {
  const s = mathState();
  switchIsland(s, 'word', () => structuredClone(WORLD));
  return s;
}
/** snapshot for "does not mutate" checks */
const snap = (s: SaveState): string => JSON.stringify(s);

describe('islandView', () => {
  it('is the state itself for the current island', () => {
    const s = onMath();
    expect(islandView(s, 'math')).toBe(s);
  });

  it('puts the parked island at the top level, without copying anything shared', () => {
    const s = onMath();
    s.parked.word!.biomes.current = 'forest';
    const v = islandView(s, 'word')!;
    expect(v.currentIsland).toBe('word');
    expect(v.biomes.current).toBe('forest');
    expect(v.progress).toBe(s.progress);
    expect(v.inventory).toBe(s.inventory);
    // the island the child is on is now the parked one in the view
    expect(islandOf(v, 'math')?.biomes.current).toBe('quarry');
  });

  it('is null for an island that was never visited', () => {
    expect(islandView(wordState(), 'math')).toBeNull();
  });

  it('can override the current biome without touching the save', () => {
    const s = onMath();
    const before = snap(s);
    const v = islandView(s, 'math', 'canyon')!;
    expect(v.biomes.current).toBe('canyon');
    expect(s.biomes.current).toBe('quarry');
    expect(snap(s)).toBe(before);
  });

  it('a fresh (never visited) island can be viewed when asked for (map preview)', () => {
    const s = wordState();
    const v = islandView(s, 'math', undefined, true)!;
    expect(v.currentIsland).toBe('math');
    expect(v.biomes).toEqual({ unlocked: ['quarry'], current: 'quarry', bossesBeaten: [] });
    expect(s.parked).toEqual({});
  });
});

describe('islandStatus (tab dots)', () => {
  it('the math island is "new" until the first visit; the word island never is', () => {
    const s = wordState();
    expect(islandStatus(s, 'math', DATA)).toEqual({ island: 'math', visited: false, current: false, dots: ['new'] });
    expect(islandStatus(s, 'word', DATA)).toEqual({ island: 'word', visited: true, current: true, dots: [] });
  });

  it('"new" goes away after the first visit', () => {
    const s = onWordAfterMath();
    const st = islandStatus(s, 'math', DATA);
    expect(st.visited).toBe(true);
    expect(st.current).toBe(false);
    expect(st.dots).toEqual([]);
  });

  it('a parked WORD island shows boss ready (fire)', () => {
    const s = onMath();
    // the word island's own progress: 20 meadow words learned, parked
    learnWords(s, 20);
    expect(islandStatus(s, 'word', DATA).dots).toEqual(['boss']);
    expect(islandStatus(s, 'math', DATA).dots).toEqual([]);
  });

  it('a parked WORD island with a waiting night shows the moon, and the night hides the boss', () => {
    const s = onMath();
    learnWords(s, 20);
    s.parked.word!.night = NIGHT(['w-1', 'w-2']);
    expect(islandStatus(s, 'word', DATA).dots).toEqual(['night']);
  });

  it('a night with no mobs left is not a waiting night', () => {
    const s = onMath();
    s.parked.word!.night = NIGHT([]);
    expect(islandStatus(s, 'word', DATA).dots).toEqual([]);
  });

  it('a parked MATH island shows boss ready, then the moon for its own night', () => {
    const s = onWordAfterMath();
    learn(s, levelIds('quarry'));
    expect(islandStatus(s, 'math', DATA).dots).toEqual(['boss']);
    s.parked.math!.night = NIGHT(['m-add.1']);
    expect(islandStatus(s, 'math', DATA).dots).toEqual(['night']);
  });

  it('the math boss is not ready with only some levels learned, or below 3 hearts, or already beaten', () => {
    const s = onWordAfterMath();
    learn(s, levelIds('quarry').slice(0, 3));
    expect(islandStatus(s, 'math', DATA).dots).toEqual([]);
    learn(s, levelIds('quarry'));
    s.hearts = 2;
    expect(islandStatus(s, 'math', DATA).dots).toEqual([]);
    s.hearts = 5;
    s.parked.math!.biomes.bossesBeaten.push('quarry');
    expect(islandStatus(s, 'math', DATA).dots).toEqual([]);
  });

  it("the word island's night does not light the math tab and vice versa", () => {
    const s = onMath();
    s.parked.word!.night = NIGHT(['w-1']);
    expect(islandStatus(s, 'math', DATA).dots).toEqual([]);
    expect(islandStatus(s, 'word', DATA).dots).toEqual(['night']);
    // and the live island's own night is reported for the live island
    s.night = NIGHT(['m-add.1']);
    expect(islandStatus(s, 'math', DATA).dots).toEqual(['night']);
  });

  it('reports the same for the live island as the parked copy would (both islands, both directions)', () => {
    for (const [from, to] of [['math', 'word'], ['word', 'math']] as [IslandId, IslandId][]) {
      const s = from === 'math' ? onMath() : onWordAfterMath();
      learn(s, levelIds('quarry'));
      learnWords(s, 20);
      const before = islandStatus(s, 'math', DATA).dots;
      const beforeW = islandStatus(s, 'word', DATA).dots;
      switchIsland(s, to, () => structuredClone(WORLD));
      expect(islandStatus(s, 'math', DATA).dots).toEqual(before);
      expect(islandStatus(s, 'word', DATA).dots).toEqual(beforeW);
    }
  });

  it('never mutates the save', () => {
    const s = onMath();
    learnWords(s, 20);
    const before = snap(s);
    islandStatus(s, 'word', DATA);
    islandStatus(s, 'math', DATA);
    expect(snap(s)).toBe(before);
  });
});

describe('islandPath (the biome path of one island)', () => {
  it('word island: six biomes in a line and no fork', () => {
    const s = wordState();
    const p = islandPath(s, 'word', DATA);
    expect(p.island).toBe('word');
    expect(p.fork).toEqual([]);
    expect(p.line.map((n) => n.id)).toEqual(WORD_BIOMES.map((b) => b.id));
    const first = p.line[0]!;
    expect(first).toMatchObject({ id: 'meadow', unlocked: true, current: true, beaten: false });
  });

  it('word island progress per biome is ready/needed learned words', () => {
    const s = wordState();
    learnWords(s, 5);
    const first = islandPath(s, 'word', DATA).line[0]!;
    expect(first.ready).toBe(5);
    expect(first.needed).toBe(12);
    expect(first.pct).toBeCloseTo(5 / 12);
  });

  it('math island: quarry, canyon and valley in a line, then the two-way fork', () => {
    const s = onMath();
    const p = islandPath(s, 'math', DATA);
    expect(p.line.map((n) => n.id)).toEqual(['quarry', 'canyon', 'valley']);
    expect(p.fork.map((n) => n.id)).toEqual(['towers', 'wells']);
    expect(p.line[0]).toMatchObject({ unlocked: true, current: true });
    expect([p.line[1], p.line[2], ...p.fork].every((n) => !n!.unlocked && !n!.current)).toBe(true);
  });

  it('the fork opens both branches when the valley boss is beaten', () => {
    const s = onMath();
    s.biomes = { unlocked: ['quarry', 'canyon', 'valley', 'towers', 'wells'], current: 'towers', bossesBeaten: ['quarry', 'canyon', 'valley'] };
    const p = islandPath(s, 'math', DATA);
    expect(p.fork.every((n) => n.unlocked)).toBe(true);
    expect(p.fork.find((n) => n.id === 'towers')!.current).toBe(true);
    expect(p.fork.find((n) => n.id === 'wells')!.current).toBe(false);
    expect(p.line.every((n) => n.beaten)).toBe(true);
    expect(p.fork.every((n) => !n.beaten)).toBe(true);
  });

  it('math boss progress is per biome, not only for the current one', () => {
    const s = onMath();
    learn(s, levelIds('quarry').slice(0, 2));
    learn(s, levelIds('canyon').slice(0, 3));
    const p = islandPath(s, 'math', DATA);
    const by = Object.fromEntries([...p.line, ...p.fork].map((n) => [n.id, n]));
    expect(by.quarry).toMatchObject({ ready: 2, needed: 4 });
    expect(by.canyon).toMatchObject({ ready: 3, needed: 5 });
    expect(by.towers).toMatchObject({ ready: 0, needed: LEVELS.towers.length });
    expect(by.wells).toMatchObject({ ready: 0, needed: LEVELS.wells.length });
    expect(by.quarry!.pct).toBeCloseTo(0.5);
  });

  it('the valley counts its fact gate (6 of the group C facts) in the needed total', () => {
    const s = onMath();
    const valley = islandPath(s, 'math', DATA).line.find((n) => n.id === 'valley')!;
    expect(valley.needed).toBe(LEVELS.valley.length + 6);
  });

  it('the parked math island is read while the child is on the word island', () => {
    const s = onWordAfterMath();
    s.parked.math!.biomes = { unlocked: ['quarry', 'canyon'], current: 'canyon', bossesBeaten: ['quarry'] };
    learn(s, levelIds('canyon').slice(0, 1));
    const p = islandPath(s, 'math', DATA);
    expect(p.line[0]).toMatchObject({ id: 'quarry', beaten: true, unlocked: true, current: false });
    expect(p.line[1]).toMatchObject({ id: 'canyon', unlocked: true, current: true, ready: 1 });
  });

  it('an island never visited previews as a fresh one (quarry open)', () => {
    const s = wordState();
    const p = islandPath(s, 'math', DATA);
    expect(p.line[0]).toMatchObject({ id: 'quarry', unlocked: true, current: true, ready: 0, needed: 4 });
    expect(p.line.slice(1).every((n) => !n.unlocked)).toBe(true);
    expect(s.parked).toEqual({});
  });

  it('shows the word island correctly while the child is on math', () => {
    const s = onMath();
    s.parked.word!.biomes = { unlocked: ['meadow', 'forest'], current: 'forest', bossesBeaten: ['meadow'] };
    const p = islandPath(s, 'word', DATA);
    expect(p.line[0]).toMatchObject({ id: 'meadow', beaten: true, current: false });
    expect(p.line[1]).toMatchObject({ id: 'forest', unlocked: true, current: true });
  });

  it('a malformed catalog gives an empty path instead of throwing', () => {
    const s = onMath();
    const p = islandPath(s, 'math', { ...DATA, math: { items: [], biomes: [] } });
    expect(p.line).toEqual([]);
    expect(p.fork).toEqual([]);
  });

  it('a fork is whatever the catalog says (a biome that unlocks two), not hard-coded ids', () => {
    const s = onMath();
    const biomes = MATH_BIOMES.map((b) => (b.id === 'canyon' ? { ...b, unlocks: ['valley', 'towers'] as typeof b.unlocks } : b.id === 'valley' ? { ...b, unlocks: [] as typeof b.unlocks } : b));
    const p = islandPath(s, 'math', { ...DATA, math: { items: CAT.items, biomes } });
    expect(p.fork.map((n) => n.id)).toEqual(['valley', 'towers']);
    expect(p.line.map((n) => n.id)).toEqual(['quarry', 'canyon', 'wells']);
  });

  it('never mutates the save', () => {
    const s = onWordAfterMath();
    learn(s, levelIds('quarry'));
    const before = snap(s);
    islandPath(s, 'math', DATA);
    islandPath(s, 'word', DATA);
    expect(snap(s)).toBe(before);
  });
});

describe('routes', () => {
  it('the word island keeps its screens', () => {
    expect(ISLAND_ROUTES.word).toEqual({ mine: 'mining', boss: 'boss', villager: 'quest', ore: 'mining' });
  });

  it('the math island routes mining, boss, villager and ore to the math-* screens', () => {
    expect(ISLAND_ROUTES.math).toEqual({ mine: 'math-mining', boss: 'math-boss', villager: 'math-order', ore: 'math-ride' });
  });

  it('routesOf follows the island the child is on, live', () => {
    const s = onMath();
    expect(routesOf(s).mine).toBe('math-mining');
    switchIsland(s, 'word', () => structuredClone(WORLD));
    expect(routesOf(s).mine).toBe('mining');
  });
});

describe('boss, villager and tutorial per island', () => {
  it('bossIsReady asks the word rules on the word island and the math rules on the math island', () => {
    const w = wordState();
    learnWords(w, 20);
    expect(bossIsReady(w, DATA)).toBe(true);

    const m = onMath();
    learnWords(m, 20); // word progress does not open the math boss
    expect(bossIsReady(m, DATA)).toBe(false);
    learn(m, levelIds('quarry'));
    expect(bossIsReady(m, DATA)).toBe(true);
    m.hearts = 1;
    expect(bossIsReady(m, DATA)).toBe(false);
  });

  it('villagerHere is the parent list quest on the word island, the builder order on the math island', () => {
    const w = wordState();
    expect(villagerHere(w, NOW)).toBe(false);
    w.parentLists.push({ id: 'l1', title: 'רשימה', createdAt: NOW, items: [word('p-1', 'בית', { source: 'parent' })], active: true, questDone: false });
    expect(villagerHere(w, NOW)).toBe(true);

    const m = onMath();
    m.parentLists = w.parentLists; // a word-island quest never calls the builder
    expect(villagerHere(m, NOW)).toBe(false);
    // the builder: one math round today (a level item and a fact seen today)
    m.explore.miningRoundsDone = 1;
    m.progress['m-add.1'] = prog(1, { lastSeen: NOW });
    m.progress['f-2x5'] = prog(1, { lastSeen: NOW });
    expect(villagerHere(m, NOW)).toBe(true);
    m.orderDay = todayKey(NOW);
    expect(villagerHere(m, NOW)).toBe(false);
  });

  it('the first-steps tutorial only runs on the word island', () => {
    const w = wordState();
    expect(tutorialFor(w)).toBe('walk');
    const m = onMath();
    expect(tutorialFor(m)).toBeNull();
    switchIsland(m, 'word', () => structuredClone(WORLD));
    expect(tutorialFor(m)).toBe('walk');
  });
});

describe('goalFor (the goal chip)', () => {
  const math = (s: SaveState) => goalFor(s, DATA, RECIPES, NOW, 'digit-golem');
  /** The starter kit buys planks at once; these cases are about the goals that come after crafting. */
  const bare = (s: SaveState): SaveState => { s.inventory = {}; return s; };

  it('the word island is exactly the existing goal chip', () => {
    const s = wordState();
    learnWords(s, 20);
    expect(goalFor(s, DATA, RECIPES, NOW, 'treant')).toEqual(describeGoal(nextGoal(s, meadow, WORD_BIOMES, RECIPES, NOW), 'treant'));
    expect(goalFor(s, DATA, RECIPES, NOW, 'treant').route).toBe('boss');
  });

  it('a fresh math island says where to mine (the quarry) and routes to the math round', () => {
    const g = math(bare(onMath()));
    // first visit (no round yet): the plain 'mine' goal (goals.ts, gameplay §7.6 0:05)
    expect(g).toMatchObject({ kind: 'mine', route: 'math-mining', target: 'mine', icon: '⛏' });
    expect(g.text).toBe(MATH_NAV.goal.mineIn(BIOME_NAMES.quarry));
    expect(g.text).toBe('כורים במחצבת הספרות');
  });

  it('after the first round with nothing learned it is boss progress, with the same quarry text', () => {
    const s = bare(onMath());
    exploreOf(s).miningRoundsDone = 1;
    const g = math(s);
    expect(g).toMatchObject({ kind: 'boss-progress', route: 'math-mining', target: 'mine', icon: '⛏' });
    expect(g.text).toBe('כורים במחצבת הספרות');
  });

  it('on the first visit the quarry beats everything but rest and night: ore, a ready boss, an affordable recipe', () => {
    const s = onMath();
    s.inventory = { ...s.inventory, planks: 6 };
    s.explore.ores.push({ id: 7, x: 1, y: 1, z: 1, block: 'iron-ore', day: todayKey(NOW) });
    learn(s, levelIds('quarry'));
    expect(math(s)).toMatchObject({ kind: 'mine', route: 'math-mining' });
    s.night = NIGHT(['m-add.1']);
    expect(math(s)).toMatchObject({ kind: 'night', route: 'night' });
    s.hearts = 0;
    expect(math(s)).toMatchObject({ kind: 'rest', route: 'recovery' });
  });

  it('with some steps learned it names the boss and the progress', () => {
    const s = bare(onMath());
    exploreOf(s).miningRoundsDone = 1; // a child who learned steps has played a round (goals.ts: mine until then)
    learn(s, levelIds('quarry').slice(0, 1));
    expect(math(s).text).toBe('גולם הספרות מתעורר: 1 מתוך 4 שלבים');
    learn(s, levelIds('quarry').slice(0, 2));
    expect(math(s).text).toBe('גולם הספרות מתעורר: 2 מתוך 4 שלבים');
  });

  it('boss progress never writes "ready/needed": on a fractions island 1/4 reads as a quarter', () => {
    const s = bare(onMath());
    exploreOf(s).miningRoundsDone = 1;
    learn(s, levelIds('quarry').slice(0, 1));
    expect(math(s).text).not.toMatch(/\d\s*\/\s*\d/);
    expect(math(s).text).toContain('מתוך');
    for (const [r, n] of [[0, 4], [1, 4], [3, 4], [2, 5], [10, 12]] as const) {
      const t = MATH_NAV.goal.bossProgress('גולם הספרות', r, n);
      expect(t).toBe(`גולם הספרות מתעורר: ${r} מתוך ${n} שלבים`);
      expect(t).not.toContain('/');
      expect(MATH_NAV.goal.bossProgress('רוח הבאר', r, n, true)).toBe(`רוח הבאר מתעוררת: ${r} מתוך ${n} שלבים`);
    }
    // a one-step total never meets a plural noun ("מתוך 1 שלבים")
    expect(MATH_NAV.goal.bossProgress('גולם הספרות', 0, 1)).toBe('גולם הספרות מתעורר: 0 מתוך שלב אחד');
    expect(MATH_NAV.goal.bossProgress('רוח הבאר', 1, 1, true)).toBe('רוח הבאר מתעוררת: 1 מתוך שלב אחד');
  });

  it('one step before the boss it says so', () => {
    const s = bare(onMath());
    exploreOf(s).miningRoundsDone = 1;
    learn(s, levelIds('quarry').slice(0, 3));
    const g = math(s);
    expect(g.text).toBe(MATH_NAV.goal.bossAlmost(BOSS_NAMES['digit-golem']));
    expect(g.route).toBe('math-mining');
  });

  it('a ready boss opens the math boss', () => {
    const s = onMath();
    exploreOf(s).miningRoundsDone = 1;
    learn(s, levelIds('quarry'));
    expect(math(s)).toMatchObject({ kind: 'boss', route: 'math-boss', target: 'boss', icon: '🐉' });
  });

  it('a feminine boss gets a feminine verb', () => {
    const s = bare(onMath());
    s.biomes = { unlocked: ['quarry', 'canyon', 'valley', 'towers', 'wells'], current: 'wells', bossesBeaten: ['quarry', 'canyon', 'valley'] };
    exploreOf(s).miningRoundsDone = 1;
    learn(s, levelIds('wells').slice(0, 2));
    const g = goalFor(s, DATA, RECIPES, NOW, 'well-spirit');
    expect(g.text).toContain('רוח הבאר מתעוררת');
    expect(g.text).toContain(`2 מתוך ${levelIds('wells').length}`);
    expect(g.text).not.toMatch(/\d\s*\/\s*\d/);
  });

  it('a glowing rock keeps the island and carries the ore id; it pays the minecart ride', () => {
    const s = onMath();
    exploreOf(s).miningRoundsDone = 1;
    s.explore.ores.push({ id: 7, x: 1, y: 1, z: 1, block: 'iron-ore', day: todayKey(NOW) });
    const g = math(s);
    expect(g).toMatchObject({ kind: 'ore', route: 'world', target: 'ore', oreId: 7 });
    expect(g.text).toBe(G.ore.goal);
  });

  it("the builder's order routes to math-order", () => {
    const s = onMath();
    s.explore.miningRoundsDone = 1;
    s.progress['m-add.1'] = prog(1, { lastSeen: NOW });
    s.progress['f-2x5'] = prog(1, { lastSeen: NOW });
    const g = math(s);
    expect(g).toMatchObject({ kind: 'quest', route: 'math-order', target: 'quest', icon: '📜' });
    expect(g.text).toBe(MATH_NAV.goal.builder);
  });

  it('rest and night come first and reuse the shared screens', () => {
    const s = onMath();
    s.hearts = 0;
    expect(math(s)).toMatchObject({ kind: 'rest', route: 'recovery' });
    s.hearts = 5;
    s.night = NIGHT(['m-add.1', 'f-2x5']);
    const g = math(s);
    expect(g).toMatchObject({ kind: 'night', route: 'night' });
    expect(g.text).toBe(G.goal.night(G.mobs(2)));
  });

  it('a recipe the child can afford is suggested on the math island too, and goes to crafting', () => {
    const s = onMath();
    exploreOf(s).miningRoundsDone = 1;
    s.inventory = { ...s.inventory, planks: 6 };
    expect(math(s)).toMatchObject({ kind: 'craft', route: 'crafting', recipe: 'crafting-table' });
  });

  it('describeMathGoal never leaks a word-island route', () => {
    const progress = { ready: 1, needed: 4 };
    const kinds: Goal[] = [
      { kind: 'rest' }, { kind: 'night', mobs: 1 }, { kind: 'boss' }, { kind: 'ore', oreId: 1 }, { kind: 'quest' },
      { kind: 'craft', recipe: 'planks' }, { kind: 'boss-progress', missing: 3 }, { kind: 'mine' }, { kind: 'collect', recipe: 'planks', missing: [{ id: 'wood', count: 2 }] },
      { kind: 'event', event: 'crossword' },
    ];
    for (const k of kinds) {
      const v = describeMathGoal(k, 'digit-golem', 'quarry', progress);
      expect(['mining', 'boss', 'quest']).not.toContain(v.route);
      expect(v.text.length).toBeGreaterThan(0);
    }
  });
});

describe('fast creature speed', () => {
  it('uses the core constant (0.5 blocks/s, gameplay 4.1)', () => {
    expect(FAST_APPROACH_SPEED).toBe(FAST_MOB.approachSpeed);
    expect(FAST_APPROACH_SPEED).toBe(0.5);
  });
});

describe('MATH_NAV copy', () => {
  it('has the exact switch label from the spec', () => {
    expect(MATH_NAV.switchTo).toBe('עוברים לאי');
  });

  it('island names come from the shared table', () => {
    expect(MATH_COMMON.islands).toEqual({ word: 'אי המילים', math: 'אי המספרים' });
  });
});
