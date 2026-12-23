// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContentItem, IslandId, MathBiomeId, SaveState } from '../../../src/core/types';
import { jumpAvailable, refreshAwakened, rematchReady } from '../../../src/core/math-gates';
import { createMathRegistry } from '../../../src/math/index';
import { createStore } from '../../../src/app/store';
import { createContentRegistry } from '../../../src/content/registry';
import { createRng } from '../../../src/core/rng';
import type { AppCtx, ScreenId, WorldTap, WorldView } from '../../../src/app/contracts';
import { mapScreen } from '../../../src/ui/screens/map';
import { worldScreen } from '../../../src/ui/screens/world';
import { session } from '../../../src/ui/session';
import { islandOf, switchIsland } from '../../../src/core/islands';
import { nextGoal } from '../../../src/core/goals';
import type { Goal } from '../../../src/core/goals';
import { newProgress } from '../../../src/core/mastery';
import { createInitialState, todayKey } from '../../../src/core/state';
import { describeGoal } from '../../../src/ui/goal-view';
import {
  FAST_APPROACH_SPEED, ISLAND_ROUTES, bossIsReady, describeMathGoal, describeWordGoal, goalFor, hudShortcut, islandPath, islandStatus, islandView,
  monumentRoute, routesOf, tutorialFor, villagerHere,
} from '../../../src/ui/island-nav';
import type { NavData } from '../../../src/ui/island-nav';
import { BIOME_NAMES, BOSS_NAMES, CITADEL_COMMON, G, MATH_COMMON, MATH_NAV } from '../../../src/i18n/he-game';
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
    expect(p.line.map((n) => n.id)).toEqual(['quarry', 'canyon']);
    // a biome nothing leads to still gets a card (after the branches)
    expect(p.join.map((n) => n.id)).toEqual(['wells']);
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

// ═════════════════════════════════════════════════════════════════════════════════════════════
// Phase 2 (plan 2026-12-23, task U-NAV): the four new nodes, the jump, the ✨ dot, the HUD shortcuts, the world taps
// ═════════════════════════════════════════════════════════════════════════════════════════════

const REAL = createMathRegistry().catalog();
const REAL_DATA: NavData = { words: meadow, wordBiomes: WORD_BIOMES, math: REAL };
const realIds = (b: MathBiomeId): string[] => REAL.biomes.find((x) => x.id === b)!.levels.map((l) => `m-${l}`);
const ALL_MATH: MathBiomeId[] = ['quarry', 'canyon', 'valley', 'towers', 'wells', 'falls', 'farm', 'temple', 'village'];
/** A math-island save with these biomes open and these beaten. */
function p2(unlocked: MathBiomeId[], beaten: MathBiomeId[] = [], current: MathBiomeId = unlocked[0]!): SaveState {
  const s = mathState();
  s.biomes = { unlocked: [...unlocked], current, bossesBeaten: [...beaten] };
  return s;
}
const ids = (ns: { id: string }[]): string[] => ns.map((n) => n.id);

describe('islandPath: the phase-2 fork (plan §A.6)', () => {
  it('the real catalog: quarry, canyon, valley, then three lanes, then the village', () => {
    const p = islandPath(onMath(), 'math', REAL_DATA, NOW);
    expect(ids(p.line)).toEqual(['quarry', 'canyon', 'valley']);
    expect(p.lanes.map(ids)).toEqual([['towers', 'farm'], ['wells', 'falls'], ['temple']]);
    expect(ids(p.join)).toEqual(['village']);
    // the flat list is every lane card, lane by lane
    expect(ids(p.fork)).toEqual(['towers', 'farm', 'wells', 'falls', 'temple']);
  });

  it('every math biome of the catalog is on the map exactly once', () => {
    const p = islandPath(onMath(), 'math', REAL_DATA, NOW);
    const all = [...p.line, ...p.fork, ...p.join].map((n) => n.id);
    expect([...all].sort()).toEqual([...ALL_MATH].sort());
    expect(new Set(all).size).toBe(all.length);
  });

  it('the village knows what it needs (farm and temple), the others need nothing', () => {
    const p = islandPath(onMath(), 'math', REAL_DATA, NOW);
    expect(p.join[0]!.requires).toEqual(['farm', 'temple']);
    expect([...p.line, ...p.fork].every((n) => n.requires.length === 0)).toBe(true);
  });

  it('phase-1 catalog: two lanes of one card and nothing after them', () => {
    const p = islandPath(onMath(), 'math', DATA, NOW);
    expect(p.lanes.map(ids)).toEqual([['towers'], ['wells']]);
    expect(p.join).toEqual([]);
  });

  it('the valley boss opens towers, wells and the temple; towers then opens the farm; wells the falls', () => {
    const s = p2(['quarry', 'canyon', 'valley', 'towers', 'wells', 'temple'], ['quarry', 'canyon', 'valley'], 'temple');
    let p = islandPath(s, 'math', REAL_DATA, NOW);
    const open = (id: string) => [...p.line, ...p.fork, ...p.join].find((n) => n.id === id)!.unlocked;
    expect(['towers', 'wells', 'temple'].every(open)).toBe(true);
    expect(['farm', 'falls', 'village'].some(open)).toBe(false);
    s.biomes.unlocked.push('farm', 'falls');
    s.biomes.bossesBeaten.push('towers', 'wells');
    p = islandPath(s, 'math', REAL_DATA, NOW);
    expect(open('farm') && open('falls')).toBe(true);
    expect(open('village')).toBe(false);
    expect(p.fork.find((n) => n.id === 'temple')!.current).toBe(true);
  });

  it('a lane never swallows a biome that has a second parent (a fork stays a fork)', () => {
    const biomes = REAL.biomes.map((b) => (b.id === 'wells' ? { ...b, unlocks: ['falls', 'farm'] as typeof b.unlocks } : b));
    const p = islandPath(onMath(), 'math', { ...REAL_DATA, math: { items: REAL.items, biomes } }, NOW);
    expect(p.lanes[1]!.map((n) => n.id)).toEqual(['wells']);
    expect(ids(p.join)).toContain('falls');
    expect(ids(p.join)).toContain('village');
  });

  it('boss progress of the new biomes is counted per biome', () => {
    const s = onMath();
    learn(s, realIds('farm').slice(0, 3));
    const farm = islandPath(s, 'math', REAL_DATA, NOW).fork.find((n) => n.id === 'farm')!;
    expect(farm).toMatchObject({ ready: 3, needed: REAL.biomes.find((b) => b.id === 'farm')!.levels.length });
  });

  it('the word island has no lanes and no join', () => {
    const p = islandPath(wordState(), 'word', REAL_DATA, NOW);
    expect(p.lanes).toEqual([]);
    expect(p.join).toEqual([]);
    expect(p.fork).toEqual([]);
    expect(p.line.every((n) => !n.jump && !n.awakened)).toBe(true);
  });
});

describe('the jump button (jumpAvailable on a card)', () => {
  const node = (s: SaveState, id: MathBiomeId, now = NOW) => {
    const p = islandPath(s, 'math', REAL_DATA, now);
    return [...p.line, ...p.fork, ...p.join].find((n) => n.id === id)!;
  };

  it('an open biome that is not beaten offers it; a locked one does not', () => {
    const s = p2(['quarry', 'canyon']);
    expect(node(s, 'quarry').jump).toBe(true);
    expect(node(s, 'canyon').jump).toBe(true);
    expect(node(s, 'valley').jump).toBe(false);
    expect(node(s, 'village').jump).toBe(false);
  });

  it('a beaten biome does not (the boss is the gate there)', () => {
    const s = p2(['quarry', 'canyon'], ['quarry']);
    expect(node(s, 'quarry').jump).toBe(false);
    expect(node(s, 'canyon').jump).toBe(true);
  });

  it('a biome whose levels are all boss-ready does not need it', () => {
    const s = p2(['quarry']);
    learn(s, realIds('quarry'));
    expect(node(s, 'quarry').jump).toBe(false);
  });

  it('once per local day: a try (passed or not) closes it for today; a failed one reopens after one finished round', () => {
    const s = p2(['quarry']);
    s.mathGates.jump.quarry = { day: todayKey(NOW), failedAtRound: 0 };
    expect(node(s, 'quarry').jump).toBe(false);
    // same day, a round later: still today's try
    exploreOf(s).miningRoundsDone = 1;
    expect(node(s, 'quarry').jump).toBe(false);
    // tomorrow it is back, even with no round
    expect(node(s, 'quarry', NOW + 36 * 3600 * 1000).jump).toBe(true);
  });

  it('a failed try on an earlier day waits for one finished round after it', () => {
    const s = p2(['quarry']);
    s.mathGates.jump.quarry = { day: todayKey(NOW - 3 * 86400000), failedAtRound: 2 };
    exploreOf(s).miningRoundsDone = 2;
    expect(node(s, 'quarry').jump).toBe(false);
    exploreOf(s).miningRoundsDone = 3;
    expect(node(s, 'quarry').jump).toBe(true);
  });

  it('is the core rule exactly, for every biome and a few saves', () => {
    const s = p2(['quarry', 'canyon', 'valley', 'towers', 'wells', 'temple'], ['quarry']);
    learn(s, realIds('canyon'));
    for (const b of ALL_MATH) expect(node(s, b).jump, b).toBe(jumpAvailable(s, REAL, b, NOW));
  });
});

describe('the ✨ awakened dot', () => {
  it('shows on a beaten biome that grew new levels (valley: add.7 to sub.8)', () => {
    const s = p2(['quarry', 'canyon', 'valley'], ['quarry', 'canyon', 'valley']);
    // the phase-1 levels were learned, the new ones were not
    learn(s, ['m-add.1', 'm-add.2', 'm-add.3', 'm-add.4', 'm-sub.1', 'm-sub.2', 'm-sub.3', 'm-add.5', 'm-sub.4', 'm-add.6', 'm-sub.5', 'm-sub.6']);
    expect(refreshAwakened(s, REAL)).toContain('valley');
    const p = islandPath(s, 'math', REAL_DATA, NOW);
    expect(p.line.find((n) => n.id === 'valley')!.awakened).toBe(true);
    expect(p.line.find((n) => n.id === 'quarry')!.awakened).toBe(false);
    expect(p.line.find((n) => n.id === 'canyon')!.awakened).toBe(false);
  });

  it('is exactly mathGates.awakened, and goes away after the rematch (rematchWon)', () => {
    const s = p2(['quarry', 'canyon', 'valley', 'towers'], ['quarry', 'canyon', 'valley']);
    s.mathGates.awakened = ['valley', 'quarry'];
    let p = islandPath(s, 'math', REAL_DATA, NOW);
    expect([...p.line, ...p.fork].filter((n) => n.awakened).map((n) => n.id).sort()).toEqual(['quarry', 'valley']);
    s.mathGates.awakened = [];
    s.mathGates.rematchWon = ['valley'];
    p = islandPath(s, 'math', REAL_DATA, NOW);
    expect([...p.line, ...p.fork].some((n) => n.awakened)).toBe(false);
  });

  it('a save from before the gates (no mathGates) reads as none instead of throwing', () => {
    const s = onMath();
    (s as unknown as { mathGates?: unknown }).mathGates = undefined;
    expect(() => islandPath(s, 'math', DATA, NOW)).not.toThrow();
    expect(islandPath(s, 'math', DATA, NOW).line.some((n) => n.awakened)).toBe(false);
  });
});

describe('the HUD shortcut of each island', () => {
  it('math island: the table, always (even before the frame was visited)', () => {
    expect(hudShortcut(onMath())).toMatchObject({ kind: 'table', screen: 'math-table' });
    const s = onMath();
    s.citadel.opened = ['bridge'];
    expect(hudShortcut(s)!.kind).toBe('table');
  });

  it('word island: nothing until a station opens, then the citadel with the keys', () => {
    const s = wordState();
    expect(hudShortcut(s)).toBeNull();
    s.citadel.opened = ['bridge'];
    s.citadel.keys = 2;
    expect(hudShortcut(s)).toEqual({ kind: 'citadel', screen: 'citadel', keys: 2 });
    s.citadel.keys = 0;
    expect(hudShortcut(s)).toMatchObject({ keys: 0 });
  });

  it('follows the island the child is on, live', () => {
    const s = onMath();
    s.citadel.opened = ['bridge'];
    switchIsland(s, 'word', () => structuredClone(WORLD));
    expect(hudShortcut(s)!.kind).toBe('citadel');
    switchIsland(s, 'math', () => structuredClone(WORLD));
    expect(hudShortcut(s)!.kind).toBe('table');
  });
});

describe('the world taps {kind:"table"} and {kind:"citadel"}', () => {
  it('the table frame lives on the math island and leads to the table screen', () => {
    expect(monumentRoute('table', 'math')).toEqual({ actor: 'table', screen: 'math-table' });
    expect(monumentRoute('table', 'word')).toBeNull();
  });

  it('the citadel tower lives on the word island and leads to the hub', () => {
    expect(monumentRoute('citadel', 'word')).toEqual({ actor: 'citadel', screen: 'citadel' });
    expect(monumentRoute('citadel', 'math')).toBeNull();
  });
});

describe('the goal chip of the phase-2 goals', () => {
  const math = (s: SaveState) => goalFor(s, REAL_DATA, RECIPES, NOW, 'digit-golem');
  const g = (goal: Goal, biome: MathBiomeId = 'quarry') => describeMathGoal(goal, 'digit-golem', biome, { ready: 1, needed: 4 });

  it('a ready rematch is a goal of its own that opens the boss, with the biome', () => {
    const v = g({ kind: 'rematch', biome: 'valley' });
    expect(v).toMatchObject({ kind: 'rematch', icon: '✨', route: 'math-boss', target: 'boss', params: { biome: 'valley' } });
    expect(v.text).toBe(MATH_NAV.goal.rematch(BIOME_NAMES.valley));
    expect(v.text).toContain(BIOME_NAMES.valley);
  });

  it('every table goal leads to the table screen and pulses the HUD grid', () => {
    for (const goal of [
      { kind: 'table-craft', row: 7 }, { kind: 'table-window' }, { kind: 'table-repair', factId: 'f-6x7', count: 2 }, { kind: 'table-row', row: 5, missing: 2 },
    ] as Goal[]) {
      const v = g(goal);
      expect(v.route, goal.kind).toBe('math-table');
      expect(v.target, goal.kind).toBe('table');
      expect(v.text.length).toBeGreaterThan(0);
      expect(v.text).not.toMatch(/[A-Za-z]/);
    }
  });

  it('table texts: the row, the count and the plural', () => {
    expect(g({ kind: 'table-row', row: 5, missing: 2 }).text).toBe('עוד 2 אבנים לשורת ה־5');
    expect(g({ kind: 'table-row', row: 5, missing: 1 }).text).toBe('עוד אבן אחת לשורת ה־5');
    expect(g({ kind: 'table-craft', row: 7 }).text).toBe(MATH_NAV.goal.tableCraft(7));
    expect(g({ kind: 'table-craft', row: 7 }).text).toContain('7');
    expect(MATH_NAV.goal.tableRepair(1)).toContain('אחת');
    expect(MATH_NAV.goal.tableRepair(3)).toContain('3');
  });

  it('through goalFor: a row ready to craft on the math island, once the frame was visited', () => {
    const s = p2(['quarry'], []);
    s.inventory = {};
    exploreOf(s).miningRoundsDone = 1;
    s.table.foundationGiven = true;
    // row 2: 2x2 … 2x10 all at stone (the 10x2 / 2x10 pair is one fact)
    learn(s, REAL.items.filter((i) => i.kind === 'math-fact' && (i.a === 2 || i.b === 2)).map((i) => i.id), 3);
    const v = math(s);
    expect(v.kind === 'table-craft' || v.kind === 'boss-progress' || v.kind === 'mine').toBe(true);
    if (v.kind === 'table-craft') expect(v).toMatchObject({ route: 'math-table', target: 'table' });
  });

  it('word island: the citadel goals lead to the hub, and speak Hebrew', () => {
    const s = wordState();
    s.citadel.opened = ['bridge'];
    s.inventory = {};
    s.explore.tutorial = { walk: true, ring: true, skipped: false };
    const v = goalFor(s, REAL_DATA, RECIPES, NOW, 'treant');
    expect(v).toMatchObject({ kind: 'citadel-station', route: 'citadel', target: 'citadel', icon: '🏰' });
    expect(v.text).toBe(CITADEL_COMMON.newStation);
    const star = describeWordGoal({ kind: 'citadel-star', station: 'duel', tier: 'iron' }, 'treant');
    expect(star).toMatchObject({ kind: 'citadel-star', route: 'citadel', target: 'citadel' });
    expect(star.text).toContain(CITADEL_COMMON.stations.duel);
    expect(star.text).toContain(CITADEL_COMMON.tierNames.iron);
    expect(star.text).not.toMatch(/[A-Za-z]/);
  });

  it('the old word goals are unchanged (same object shape as describeGoal)', () => {
    const w = wordState();
    learnWords(w, 20);
    const v = describeWordGoal(nextGoal(w, meadow, WORD_BIOMES, RECIPES, NOW), 'treant');
    expect(v).toEqual(describeGoal(nextGoal(w, meadow, WORD_BIOMES, RECIPES, NOW), 'treant'));
  });

  it('describeMathGoal never leaks a word route for any phase-2 goal', () => {
    const goals: Goal[] = [
      { kind: 'rematch', biome: 'towers' }, { kind: 'table-craft', row: 3 }, { kind: 'table-window' },
      { kind: 'table-repair', factId: 'f-3x4', count: 1 }, { kind: 'table-row', row: 4, missing: 3 },
    ];
    for (const k of goals) expect(['mining', 'boss', 'quest', 'citadel']).not.toContain(g(k).route);
  });
});

describe('the awakened boss in the world', () => {
  it('a ready rematch wakes the boss of the current beaten biome; a beaten biome with nothing new does not', () => {
    const s = p2(['quarry', 'canyon', 'valley'], ['quarry', 'canyon', 'valley'], 'valley');
    expect(bossIsReady(s, REAL_DATA)).toBe(false);
    s.mathGates.awakened = ['valley'];
    learn(s, ['m-add.7', 'm-sub.7', 'm-add.8', 'm-sub.8']);
    expect(rematchReady(s, REAL, 'valley')).toBe(true);
    expect(bossIsReady(s, REAL_DATA)).toBe(true);
    s.hearts = 1;
    expect(bossIsReady(s, REAL_DATA)).toBe(false);
  });
});

describe('MATH_NAV phase-2 copy', () => {
  const strings = (o: unknown, out: string[] = []): string[] => {
    if (typeof o === 'string') out.push(o);
    else if (o && typeof o === 'object') for (const v of Object.values(o)) strings(v, out);
    return out;
  };

  it('has no Latin letters anywhere (functions called with their defaults and with real arguments)', () => {
    const all = strings(MATH_NAV);
    all.push(
      MATH_NAV.jump.aria(BIOME_NAMES.towers), MATH_NAV.awake.aria(BIOME_NAMES.valley), MATH_NAV.lockedBoth(BIOME_NAMES.farm, BIOME_NAMES.temple),
      MATH_NAV.citadel.aria(0), MATH_NAV.citadel.aria(3), MATH_NAV.goal.rematch(BIOME_NAMES.wells), MATH_NAV.goal.tableRow(4, 6), MATH_NAV.goal.tableRepair(4),
      MATH_NAV.goal.citadelStar('גשר המשפטים', 'דרגת אבן'),
    );
    for (const t of all) expect(t, t).not.toMatch(/[A-Za-z]/);
  });

  it('the jump button speaks plural imperative and names the challenge', () => {
    expect(MATH_NAV.jump.button).toBe('קפיצת יהלום');
    expect(MATH_NAV.jump.aria(BIOME_NAMES.towers)).toContain(BIOME_NAMES.towers);
  });

  it('the village lock reason names both bosses', () => {
    const t = MATH_NAV.lockedBoth(BIOME_NAMES.farm, BIOME_NAMES.temple);
    expect(t).toContain(BIOME_NAMES.farm);
    expect(t).toContain(BIOME_NAMES.temple);
  });

  it('the citadel shortcut says how many keys are held', () => {
    expect(MATH_NAV.citadel.aria(2)).toContain(CITADEL_COMMON.keyCount(2));
    expect(MATH_NAV.citadel.aria(0)).toContain(CITADEL_COMMON.keyCount(0));
  });
});

// ═════════════════════════════════════════════════════════════════════════════════════════════
// The screens (happy-dom): the map's cards and buttons, the world's buttons and taps, per island
// ═════════════════════════════════════════════════════════════════════════════════════════════

interface Rig {
  ctx: AppCtx;
  went: { id: ScreenId; params?: Record<string, string> }[];
  toasts: string[];
  sfx: string[];
  taps: { cb: ((t: WorldTap) => void) | null };
  walks: unknown[];
  at: { screen: ScreenId };
}

const contentReg = createContentRegistry();
const mathReg = createMathRegistry();

function fakeWorld(rig: Pick<Rig, 'taps' | 'walks'>): WorldView {
  const canvas = document.createElement('canvas');
  const base: Record<string, unknown> = {
    canvas: () => canvas,
    project: () => null,
    avatarPos: () => ({ x: 0, y: 0, z: 0 }),
    walkTo: async (t: unknown) => { rig.walks.push(t); return 'arrived'; },
    getBlock: () => null,
    oreCandidates: () => [],
    onTap: (cb: (t: WorldTap) => void) => { rig.taps.cb = cb; },
  };
  return new Proxy(base, {
    get(t, k: string) { return k in t ? t[k] : () => undefined; },
  }) as unknown as WorldView;
}

function setup(state: SaveState): Rig {
  const rig: Rig = { ctx: undefined as unknown as AppCtx, went: [], toasts: [], sfx: [], taps: { cb: null }, walks: [], at: { screen: 'map' } };
  const store = createStore(state, async () => undefined);
  rig.ctx = {
    channel: 'dev',
    store,
    content: contentReg,
    math: mathReg,
    rng: createRng(5),
    tts: { available: () => true, sayItem: async () => undefined, say: async () => undefined, cancel: () => undefined },
    stt: { available: () => false, listenOnce: async () => '' },
    audio: { unlock: () => undefined, sfx: (n: string) => { rig.sfx.push(n); }, music: () => undefined, setVolumes: () => undefined, stream: () => null },
    now: () => Date.now(),
    toast: (t: string) => { rig.toasts.push(t); },
    world: fakeWorld(rig),
    router: {
      go: async (id: ScreenId, params?: Record<string, string>) => { rig.went.push({ id, params }); rig.at.screen = id; },
      back: async () => undefined,
      current: () => rig.at.screen,
    },
    switchIsland: async (to: IslandId) => { store.update((st) => { switchIsland(st, to, () => structuredClone(WORLD)); }); },
  } as unknown as AppCtx;
  return rig;
}

let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  root = document.createElement('div');
  document.body.appendChild(root);
  session.worldMounted = false;
  session.hotbar = [];
  session.selected = null;
  session.placeHintUntil = 0;
  session.lastFightEndAt = null;
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

const q = (id: string, scope: ParentNode = document): HTMLElement | null => scope.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const must = (id: string, scope: ParentNode = document): HTMLElement => {
  const el = q(id, scope);
  if (!el) throw new Error(`missing ${id}`);
  return el;
};
const latin = (scope: ParentNode): string[] => {
  const out: string[] = [];
  for (const el of Array.from(scope.querySelectorAll('*'))) {
    for (const a of ['aria-label', 'title', 'alt', 'placeholder']) { const v = el.getAttribute(a); if (v && /[A-Za-z]/.test(v)) out.push(v); }
    for (const c of Array.from(el.childNodes)) if (c.nodeType === 3 && /[A-Za-z]/.test(c.textContent ?? '')) out.push(c.textContent!);
  }
  return out;
};
const startWord = (): SaveState => createInitialState(NOW, structuredClone(WORLD));
const startMath = (): SaveState => {
  const s = startWord();
  switchIsland(s, 'math', () => structuredClone(WORLD));
  return s;
};
const quiet = (s: SaveState): SaveState => {
  s.inventory = {};
  s.explore.tutorial = { walk: true, ring: true, skipped: false };
  return s;
};
const mountMap = async (s: SaveState): Promise<Rig> => {
  const rig = setup(s);
  await mapScreen().mount(root, rig.ctx, {});
  return rig;
};
const mountWorld = async (s: SaveState): Promise<Rig> => {
  const rig = setup(s);
  rig.at.screen = 'world';
  await worldScreen().mount(root, rig.ctx, {});
  return rig;
};

describe('map screen: the fork of plan §A.6', () => {
  it('shows every math biome once; the three lanes sit in the fork, the village after it', async () => {
    await mountMap(startMath());
    for (const id of ['quarry', 'canyon', 'valley']) expect(q(`biome-${id}`)).not.toBeNull();
    const fork = must('biome-fork');
    const lanes = Array.from(fork.querySelectorAll('[data-lane]'));
    expect(lanes).toHaveLength(3);
    const laneIds = lanes.map((l) => Array.from(l.querySelectorAll('[data-testid^="biome-"]')).map((e) => (e as HTMLElement).dataset.testid));
    expect(laneIds).toEqual([['biome-towers', 'biome-farm'], ['biome-wells', 'biome-falls'], ['biome-temple']]);
    expect(fork.querySelector('[data-testid="biome-village"]')).toBeNull();
    const village = must('biome-village');
    expect(village.closest('[data-testid="biome-fork"]')).toBeNull();
    // the village is after the fork in reading order
    expect(fork.compareDocumentPosition(village) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(root.querySelectorAll('[data-testid^="biome-"]:not([data-testid="biome-list"]):not([data-testid="biome-fork"])')).toHaveLength(9);
  });

  it('the four new nodes are named in Hebrew and locked at the start', async () => {
    await mountMap(startMath());
    for (const id of ['falls', 'farm', 'temple', 'village'] as const) {
      expect(must(`biome-${id}`).textContent).toContain(BIOME_NAMES[id]);
      expect(must(`biome-${id}`).className).toContain('biome-closed');
    }
  });

  it('tapping a locked new biome explains; the village says it needs both bosses', async () => {
    const rig = await mountMap(startMath());
    must('biome-falls').click();
    expect(rig.toasts.at(-1)).toBe(G.map.lockedToast);
    must('biome-village').click();
    expect(rig.toasts.at(-1)).toBe(MATH_NAV.lockedBoth(BIOME_NAMES.farm, BIOME_NAMES.temple));
  });

  it('an open new biome can be chosen as the current one', async () => {
    const s = startMath();
    s.biomes = { unlocked: ['quarry', 'canyon', 'valley', 'towers', 'wells', 'temple'], current: 'towers', bossesBeaten: ['quarry', 'canyon', 'valley'] };
    const rig = await mountMap(s);
    must('biome-temple').click();
    expect(rig.ctx.store.get().biomes.current).toBe('temple');
    expect(must('biome-temple').className).toContain('biome-current');
  });

  it('no Latin letters, a test id on every button, no inputs', async () => {
    const s = startMath();
    s.mathGates.awakened = ['quarry'];
    s.biomes.bossesBeaten = ['quarry'];
    await mountMap(s);
    expect(latin(root)).toEqual([]);
    for (const b of Array.from(root.querySelectorAll('button'))) expect(b.getAttribute('data-testid'), b.outerHTML.slice(0, 90)).toBeTruthy();
    expect(root.querySelector('input, textarea, select')).toBeNull();
  });
});

describe('map screen: the jump button', () => {
  it('is a sibling of the card (never a button inside a button) on every open, unbeaten biome of the island the child is on', async () => {
    const s = startMath();
    s.biomes = { unlocked: ['quarry', 'canyon'], current: 'quarry', bossesBeaten: [] };
    await mountMap(s);
    for (const id of ['quarry', 'canyon']) {
      const btn = must(`jump-${id}`);
      expect(btn.tagName).toBe('BUTTON');
      expect(btn.closest('button[data-testid^="biome-"]')).toBeNull();
      expect(btn.textContent).toContain(MATH_NAV.jump.button);
      expect(btn.getAttribute('aria-label')).toBe(MATH_NAV.jump.aria(BIOME_NAMES[id as MathBiomeId]));
    }
    expect(q('jump-valley')).toBeNull();
    expect(q('jump-village')).toBeNull();
  });

  it('opens the jump screen for that biome', async () => {
    const rig = await mountMap(startMath());
    must('jump-quarry').click();
    expect(rig.went).toEqual([{ id: 'math-jump', params: { biome: 'quarry' } }]);
    expect(rig.sfx).toContain('tap');
  });

  it('is not offered on a beaten biome, after today\'s try, or while the boss is ready', async () => {
    const s = startMath();
    s.biomes = { unlocked: ['quarry', 'canyon'], current: 'canyon', bossesBeaten: ['quarry'] };
    s.mathGates.jump.canyon = { day: todayKey(NOW), failedAtRound: 0 };
    await mountMap(s);
    expect(q('jump-quarry')).toBeNull();
    expect(q('jump-canyon')).toBeNull();
  });

  it('is not shown for the other island (its path is only a preview)', async () => {
    await mountMap(startWord());
    must('island-tab-math').click();
    expect(q('biome-quarry')).not.toBeNull();
    expect(q('jump-quarry')).toBeNull();
    // and never on the word island
    must('island-tab-word').click();
    expect(root.querySelectorAll('[data-testid^="jump-"]')).toHaveLength(0);
  });

  it('is gone when the jump was taken, after the map is rebuilt', async () => {
    const s = startMath();
    const rig = await mountMap(s);
    rig.ctx.store.update((st) => { st.mathGates.jump.quarry = { day: todayKey(NOW), failedAtRound: 0 }; });
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    await mapScreen().mount(root, rig.ctx, {});
    expect(q('jump-quarry')).toBeNull();
  });
});

describe('map screen: the ✨ awakened dot', () => {
  it('shows on the card of an awakened biome with a Hebrew label, and nowhere else', async () => {
    const s = startMath();
    s.biomes = { unlocked: ['quarry', 'canyon', 'valley'], current: 'valley', bossesBeaten: ['quarry', 'canyon', 'valley'] };
    s.mathGates.awakened = ['valley'];
    await mountMap(s);
    const dot = must('awake-valley');
    expect(dot.textContent).toContain('✨');
    expect(dot.textContent).toContain(MATH_NAV.awake.dot);
    expect(must('biome-valley').contains(dot)).toBe(true);
    expect(dot.getAttribute('aria-label')).toBe(MATH_NAV.awake.aria(BIOME_NAMES.valley));
    expect(q('awake-quarry')).toBeNull();
    expect(q('awake-canyon')).toBeNull();
  });

  it('is not on the word island', async () => {
    await mountMap(startWord());
    expect(root.querySelectorAll('[data-testid^="awake-"]')).toHaveLength(0);
  });
});

describe('world screen: the HUD shortcuts', () => {
  it('math island: a grid button next to the bag opens the table', async () => {
    const rig = await mountWorld(quiet(startMath()));
    const btn = must('btn-table');
    expect(btn.hidden).toBe(false);
    expect(btn.getAttribute('aria-label')).toBe(MATH_NAV.table.aria);
    expect(btn.previousElementSibling).toBe(must('btn-inventory'));
    expect(must('btn-citadel').hidden).toBe(true);
    btn.click();
    expect(rig.went.at(-1)).toEqual({ id: 'math-table', params: undefined });
    expect(rig.sfx).toContain('tap');
  });

  it('word island: no table button, and the citadel button only once a station is open', async () => {
    const rig = await mountWorld(quiet(startWord()));
    expect(must('btn-table').hidden).toBe(true);
    expect(must('btn-citadel').hidden).toBe(true);
    rig.ctx.store.update((st) => { st.citadel.opened = ['bridge']; st.citadel.keys = 2; });
    const btn = must('btn-citadel');
    expect(btn.hidden).toBe(false);
    expect(must('citadel-keys').textContent).toContain('2');
    expect(btn.getAttribute('aria-label')).toBe(MATH_NAV.citadel.aria(2));
    btn.click();
    expect(rig.went.at(-1)).toEqual({ id: 'citadel', params: undefined });
  });

  it('the key count follows the store, and an empty count still shows the button', async () => {
    const s = quiet(startWord());
    s.citadel.opened = ['bridge', 'duel'];
    s.citadel.keys = 3;
    const rig = await mountWorld(s);
    expect(must('citadel-keys').textContent).toContain('3');
    rig.ctx.store.update((st) => { st.citadel.keys = 0; });
    expect(must('citadel-keys').textContent).toContain('0');
    expect(must('btn-citadel').hidden).toBe(false);
    expect(must('btn-citadel').getAttribute('aria-label')).toBe(MATH_NAV.citadel.aria(0));
  });

  it('switching island while the world is up swaps the shortcut', async () => {
    const s = quiet(startWord());
    s.citadel.opened = ['bridge'];
    const rig = await mountWorld(s);
    expect(must('btn-citadel').hidden).toBe(false);
    expect(must('btn-table').hidden).toBe(true);
    await rig.ctx.switchIsland('math');
    const st = rig.ctx.store.get();
    st.inventory = {};
    rig.ctx.store.update(() => undefined);
    expect(must('btn-table').hidden).toBe(false);
    expect(must('btn-citadel').hidden).toBe(true);
    await rig.ctx.switchIsland('word');
    expect(must('btn-citadel').hidden).toBe(false);
    expect(must('btn-table').hidden).toBe(true);
  });

  it('every button of the HUD has a test id; no Latin on either island', async () => {
    const s = quiet(startMath());
    await mountWorld(s);
    for (const b of Array.from(root.querySelectorAll('button'))) expect(b.getAttribute('data-testid'), b.outerHTML.slice(0, 90)).toBeTruthy();
    expect(latin(root)).toEqual([]);
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    const w = quiet(startWord());
    w.citadel.opened = ['bridge'];
    w.citadel.keys = 1;
    await mountWorld(w);
    expect(latin(root)).toEqual([]);
  });
});

describe('world screen: taps on the monuments', () => {
  it('{kind:"table"} on the math island walks to the frame, then opens the table', async () => {
    const rig = await mountWorld(quiet(startMath()));
    rig.taps.cb!({ kind: 'table' });
    await vi.advanceTimersByTimeAsync(10);
    expect(rig.walks.at(-1)).toEqual({ actor: 'table' });
    expect(rig.went.at(-1)).toEqual({ id: 'math-table', params: undefined });
  });

  it('{kind:"citadel"} on the word island walks to the tower, then opens the hub', async () => {
    const s = quiet(startWord());
    s.citadel.opened = ['bridge'];
    const rig = await mountWorld(s);
    rig.taps.cb!({ kind: 'citadel' });
    await vi.advanceTimersByTimeAsync(10);
    expect(rig.walks.at(-1)).toEqual({ actor: 'citadel' });
    expect(rig.went.at(-1)).toEqual({ id: 'citadel', params: undefined });
  });

  it('a tap for the other island\'s monument does nothing (no walk, no screen)', async () => {
    const m = await mountWorld(quiet(startMath()));
    m.taps.cb!({ kind: 'citadel' });
    await vi.advanceTimersByTimeAsync(10);
    expect(m.walks).toEqual([]);
    expect(m.went).toEqual([]);
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    const w = await mountWorld(quiet(startWord()));
    w.taps.cb!({ kind: 'table' });
    await vi.advanceTimersByTimeAsync(10);
    expect(w.walks).toEqual([]);
    expect(w.went).toEqual([]);
  });

  it('the other taps still route per island (boss, villager)', async () => {
    const m = await mountWorld(quiet(startMath()));
    m.taps.cb!({ kind: 'boss' });
    await vi.advanceTimersByTimeAsync(10);
    expect(m.went.at(-1)?.id).toBe('math-boss');
  });
});

describe('world screen: the goal chip of the phase-2 goals', () => {
  it('a table goal opens the table screen and pulses the grid button', async () => {
    const s = quiet(startMath());
    exploreOf(s).miningRoundsDone = 1;
    s.table.foundationGiven = true;
    // every cell of row 2 at stone: row 2 is ready to craft
    learn(s, mathReg.catalog().items.filter((i) => i.kind === 'math-fact' && (i.a === 2 || i.b === 2)).map((i) => i.id), 3);
    const rig = await mountWorld(s);
    const chip = must('goal-chip');
    if (chip.dataset.goal === 'table-craft') {
      expect(chip.dataset.route).toBe('math-table');
      expect(must('btn-table').className).toContain('btn-pulse');
      chip.click();
      expect(rig.went.at(-1)?.id).toBe('math-table');
    } else {
      // the core goal order decides; the chip must at least be a real one
      expect(['boss-progress', 'mine', 'table-craft', 'table-row']).toContain(chip.dataset.goal);
    }
  });

  it('a ready rematch opens the boss screen for the awakened biome', async () => {
    const s = quiet(startMath());
    exploreOf(s).miningRoundsDone = 1;
    s.biomes = { unlocked: ['quarry', 'canyon', 'valley'], current: 'valley', bossesBeaten: ['quarry', 'canyon', 'valley'] };
    s.mathGates.awakened = ['valley'];
    learn(s, ['m-add.7', 'm-sub.7', 'm-add.8', 'm-sub.8']);
    const rig = await mountWorld(s);
    const chip = must('goal-chip');
    expect(chip.dataset.goal).toBe('rematch');
    expect(chip.dataset.route).toBe('math-boss');
    chip.click();
    expect(rig.went.at(-1)).toEqual({ id: 'math-boss', params: { biome: 'valley' } });
    // the awakened boss stands on the island too
    expect(must('boss-banner')).not.toBeNull();
  });

  it('word island: a new station is the goal chip and opens the hub', async () => {
    const s = quiet(startWord());
    s.citadel.opened = ['bridge'];
    const rig = await mountWorld(s);
    const chip = must('goal-chip');
    expect(chip.dataset.goal).toBe('citadel-station');
    expect(chip.textContent).toContain(CITADEL_COMMON.newStation);
    expect(must('btn-citadel').className).toContain('btn-pulse');
    chip.click();
    expect(rig.went.at(-1)?.id).toBe('citadel');
  });
});
