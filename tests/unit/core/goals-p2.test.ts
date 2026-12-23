/**
 * Goal chips, phase 2 (task C-ROUND).
 * Math island (math-phase2-gameplay §1.6, §3.2): the ✨ awakened boss (a ready rematch) right after a ready boss; the
 * table goals after "boss almost ready" and before the far boss progress and mine: a row ready to craft (or the final
 * window) > a cracked block > the closest row, when it is a round or two away.
 * Word island (spelling-advanced-gameplay §5): rest → night → boss → event → a new station / an emerald star in reach →
 * ore → recipe → …
 * fact-table and math-gates are mocked: their bodies are built in parallel (C-TABLE, C-GATES).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GOAL, MATH_GOAL, nextGoal, nextMathGoal } from '../../../src/core/goals';
import { switchIsland } from '../../../src/core/islands';
import { createInitialState, todayKey } from '../../../src/core/state';
import { newProgress } from '../../../src/core/mastery';
import type { ContentItem, MathBiomeId, SaveState } from '../../../src/core/types';
import { CAT, learn as learnMath, levelIds } from './math-fixtures';
import { BIOMES, NOW, RECIPES, WORLD, state, word } from './fixtures';

const T = vi.hoisted(() => ({
  ready: [] as number[],
  cracked: [] as string[],
  windowReady: false,
  complete: false,
  closest: null as { row: number; missing: number } | null,
  rematch: [] as string[],
  calls: { view: 0, closest: 0, rematch: 0 },
}));
vi.mock('../../../src/core/fact-table', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../src/core/fact-table')>();
  return {
    ...real,
    tableView: () => {
      T.calls.view += 1;
      return {
        cells: [], rowsCrafted: [1], readyRows: [...T.ready], cracked: [...T.cracked], counts: { stone: 0, iron: 0, gold: 0 },
        lit: 19, windowReady: T.windowReady, complete: T.complete, gold: false,
      };
    },
    closestRow: () => { T.calls.closest += 1; return T.closest; },
  };
});
vi.mock('../../../src/core/math-gates', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../src/core/math-gates')>();
  return { ...real, rematchReady: (_s: unknown, _c: unknown, b: string) => { T.calls.rematch += 1; return T.rematch.includes(b); } };
});

beforeEach(() => {
  T.ready = []; T.cracked = []; T.windowReady = false; T.complete = false; T.closest = null; T.rematch = [];
  T.calls = { view: 0, closest: 0, rematch: 0 };
});

/** A math island after its first round, the frame visited (the foundation given). */
function math(): SaveState {
  const s = createInitialState(NOW, structuredClone(WORLD));
  switchIsland(s, 'math', () => structuredClone(WORLD));
  s.explore.miningRoundsDone = 1;
  s.table.foundationGiven = true;
  s.table.rowsCrafted = [1];
  return s;
}
const g = (s: SaveState) => nextMathGoal(s, CAT, NOW);
const ore = (s: SaveState) => s.explore.ores.push({ id: 7, block: 'coal-ore', x: 2, y: 1, z: 2, day: todayKey(NOW) });

describe('math island: the table goals (gameplay §1.6)', () => {
  it('a row ready to craft > a cracked block > the closest row', () => {
    const s = math();
    T.ready = [5, 2];
    T.cracked = ['f-3x7', 'f-4x4'];
    T.closest = { row: 10, missing: 1 };
    expect(g(s)).toEqual({ kind: 'table-craft', row: 2 });
    T.ready = [];
    expect(g(s)).toEqual({ kind: 'table-repair', factId: 'f-3x7', count: 2 });
    T.cracked = [];
    expect(g(s)).toEqual({ kind: 'table-row', row: 10, missing: 1 });
  });

  it('the final window counts as "ready to craft"; a finished wall has no table goals', () => {
    const s = math();
    T.windowReady = true;
    T.cracked = ['f-6x7'];
    expect(g(s)).toEqual({ kind: 'table-window' });
    T.windowReady = false;
    T.complete = true;
    T.closest = null;
    expect(g(s).kind).toBe('table-repair'); // a crack on the wall still wants repair
    T.cracked = [];
    expect(g(s)).toEqual({ kind: 'boss-progress', missing: 4 });
  });

  it(`the closest row is a goal only when it is a round or two away (≤ ${GOAL.tableCloseCells} cells)`, () => {
    const s = math();
    T.closest = { row: 5, missing: GOAL.tableCloseCells };
    expect(g(s)).toEqual({ kind: 'table-row', row: 5, missing: GOAL.tableCloseCells });
    T.closest = { row: 5, missing: GOAL.tableCloseCells + 1 };
    expect(g(s)).toEqual({ kind: 'boss-progress', missing: 4 });
    T.closest = { row: 5, missing: 0 }; // 0 missing but not ready (e.g. waiting after 2 fails): not a "closest row" chip
    expect(g(s)).toEqual({ kind: 'boss-progress', missing: 4 });
  });

  it('after "boss almost ready": a boss 1–2 levels away beats the table; a far boss comes after it', () => {
    const s = math();
    T.ready = [2];
    learnMath(s, levelIds('quarry').slice(0, 2)); // 2 of 4 missing
    expect(g(s)).toEqual({ kind: 'boss-progress', missing: MATH_GOAL.bossCloseLevels });
    const far = math();
    learnMath(far, levelIds('quarry').slice(0, 1)); // 3 missing
    expect(g(far)).toEqual({ kind: 'table-craft', row: 2 });
    T.ready = [];
    expect(g(far)).toEqual({ kind: 'boss-progress', missing: 3 });
  });

  it('after the boss, the ore spot, the builder order and a new recipe', () => {
    const s = math();
    T.ready = [2];
    learnMath(s, levelIds('quarry'));
    expect(g(s)).toEqual({ kind: 'boss' });
    const o = math();
    ore(o);
    expect(g(o)).toEqual({ kind: 'ore', oreId: 7 });
  });

  it('a beaten biome with no far boss: the table goal, then mine', () => {
    const s = math();
    s.biomes.bossesBeaten = ['quarry'];
    T.closest = { row: 2, missing: 2 };
    expect(g(s)).toEqual({ kind: 'table-row', row: 2, missing: 2 });
    T.closest = { row: 2, missing: 9 };
    expect(g(s)).toEqual({ kind: 'mine' });
  });

  it('rest, night and the first round still come first', () => {
    T.ready = [2];
    const s = math();
    s.hearts = 0;
    expect(g(s)).toEqual({ kind: 'rest' });
    s.hearts = 5;
    s.night = { active: true, mobs: ['f-2x5'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    expect(g(s)).toEqual({ kind: 'night', mobs: 1 });
    const first = math();
    first.explore.miningRoundsDone = 0;
    expect(g(first)).toEqual({ kind: 'mine' });
  });

  it('before the frame was visited (no foundation) the table is not asked: phase-1 goals unchanged', () => {
    const s = math();
    s.table.foundationGiven = false;
    T.ready = [2];
    expect(g(s)).toEqual({ kind: 'boss-progress', missing: 4 });
    expect(T.calls.view + T.calls.closest).toBe(0);
  });
});

describe('math island: the ✨ awakened boss (gameplay §3.2)', () => {
  it('a ready rematch comes right after a ready boss, before the ore spot and the table', () => {
    const s = math();
    s.biomes.unlocked = ['quarry', 'canyon', 'valley', 'towers'];
    s.biomes.bossesBeaten = ['quarry', 'canyon', 'valley'];
    s.biomes.current = 'towers';
    s.mathGates.awakened = ['valley'];
    T.rematch = ['valley'];
    T.ready = [2];
    ore(s);
    expect(g(s)).toEqual({ kind: 'rematch', biome: 'valley' });
    learnMath(s, levelIds('towers'));
    expect(g(s)).toEqual({ kind: 'boss' });
  });

  it('awakened but not ready: no rematch chip (the map shows the ✨ dot)', () => {
    const s = math();
    s.mathGates.awakened = ['quarry'];
    s.biomes.bossesBeaten = ['quarry'];
    expect(g(s).kind).not.toBe('rematch');
    expect(T.calls.rematch).toBe(1);
  });

  it('the current biome first when several are awake; nothing asked when none is', () => {
    const s = math();
    const beaten: MathBiomeId[] = ['quarry', 'canyon', 'valley'];
    s.biomes.unlocked = [...beaten, 'towers'];
    s.biomes.bossesBeaten = beaten;
    s.biomes.current = 'valley';
    s.mathGates.awakened = ['canyon', 'valley'];
    T.rematch = ['canyon', 'valley'];
    expect(g(s)).toEqual({ kind: 'rematch', biome: 'valley' });
    s.biomes.current = 'towers';
    expect(g(s)).toEqual({ kind: 'rematch', biome: 'canyon' });
    T.calls.rematch = 0;
    expect(g(math()).kind).not.toBe('rematch');
    expect(T.calls.rematch).toBe(0);
  });

  it('MATH_GOAL documents both orders; the phase-1 order is unchanged', () => {
    expect(MATH_GOAL.order).toEqual(['rest', 'night', 'boss', 'ore', 'quest', 'craft', 'boss-progress', 'mine']);
    expect(MATH_GOAL.fullOrder).toEqual([
      'rest', 'night', 'boss', 'rematch', 'ore', 'quest', 'craft', 'boss-progress',
      'table-craft', 'table-window', 'table-repair', 'table-row', 'boss-progress', 'mine',
    ]);
  });
});

// ───────────── word island: the citadel goals ─────────────
const meadow: ContentItem[] = Array.from({ length: 20 }, (_, i) => word(`w-${i}`, 'בית'));
const wg = (s: SaveState) => nextGoal(s, meadow, BIOMES, RECIPES, NOW);
function learnWords(s: SaveState, n: number): void {
  for (let i = 0; i < n; i++) s.progress[`w-${i}`] = { ...newProgress(NOW), seen: 3, correct: 3, level: 2 };
}

describe('word island: a new station or an emerald star in reach (spelling-advanced-gameplay §5)', () => {
  it('a newly opened station (never played) is suggested before the ore spot and the recipe', () => {
    const s = state();
    expect(wg(s)).toEqual({ kind: 'craft', recipe: 'planks' });
    s.citadel.opened = ['bridge'];
    s.explore.ores.push({ id: 3, block: 'coal-ore', x: 1, y: 1, z: 1, day: todayKey(NOW) });
    expect(wg(s)).toEqual({ kind: 'citadel-station', station: 'bridge' });
    s.citadel.recent.bridge = [1];
    expect(wg(s)).toEqual({ kind: 'ore', oreId: 3 });
  });

  it('after rest, the night, a ready boss and a waiting event', () => {
    const s = state();
    s.citadel.opened = ['bridge'];
    s.events.pending.push({ kind: 'crossword', source: 'boss', day: todayKey(NOW), seed: 1 });
    expect(wg(s)).toEqual({ kind: 'event', event: 'crossword' });
    s.events.pending = [];
    learnWords(s, 20);
    expect(wg(s)).toEqual({ kind: 'boss' });
    s.night = { active: true, mobs: ['w-1'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    expect(wg(s).kind).toBe('night');
    s.hearts = 0;
    expect(wg(s).kind).toBe('rest');
  });

  it('the first unplayed station in opening order', () => {
    const s = state();
    s.citadel.opened = ['bridge', 'duel', 'detective'];
    s.citadel.recent.bridge = [3];
    expect(wg(s)).toEqual({ kind: 'citadel-station', station: 'duel' });
  });

  it('a new scroll waits for enough hearts (it puts hearts at stake)', () => {
    const s = state();
    s.citadel.opened = ['scroll'];
    s.hearts = 2;
    expect(wg(s).kind).not.toBe('citadel-station');
    s.hearts = 5;
    expect(wg(s)).toEqual({ kind: 'citadel-station', station: 'scroll' });
  });

  it('an emerald star in reach: best 2 stars on a tier whose one-off emerald is unpaid', () => {
    const s = state();
    s.citadel.opened = ['bridge', 'duel'];
    s.citadel.recent = { bridge: [2], duel: [3] };
    s.citadel.stars = { bridge: [3, 1, 0], duel: [3, 2, 0] };
    s.citadel.emeraldPaid = { bridge: ['stone'], duel: ['stone'] };
    expect(wg(s)).toEqual({ kind: 'citadel-star', station: 'duel', tier: 'iron' });
    s.citadel.emeraldPaid.duel = ['stone', 'iron'];
    expect(wg(s)).toEqual({ kind: 'craft', recipe: 'planks' });
  });

  it('only when a run can start now: a key, or the free first run of the day', () => {
    const s = state();
    s.citadel.opened = ['bridge'];
    s.citadel.recent = { bridge: [2] };
    s.citadel.stars = { bridge: [2, 0, 0] };
    s.citadel.keys = 0;
    expect(wg(s)).toEqual({ kind: 'citadel-star', station: 'bridge', tier: 'stone' }); // the daily free run
    s.citadel.dailyFree.bridge = todayKey(NOW);
    expect(wg(s).kind).toBe('craft');
    s.citadel.keys = 1;
    expect(wg(s)).toEqual({ kind: 'citadel-star', station: 'bridge', tier: 'stone' });
  });

  it('a new station beats an emerald star; the scroll never offers emerald stars', () => {
    const s = state();
    s.citadel.opened = ['bridge', 'scroll', 'duel'];
    s.citadel.recent = { bridge: [2], scroll: [0] };
    s.citadel.stars = { bridge: [2, 0, 0], scroll: [2, 2, 2] };
    expect(wg(s)).toEqual({ kind: 'citadel-station', station: 'duel' });
    s.citadel.recent.duel = [3];
    s.citadel.stars.duel = [3, 0, 0];
    s.citadel.emeraldPaid = { duel: ['stone'] };
    expect(wg(s)).toEqual({ kind: 'citadel-star', station: 'bridge', tier: 'stone' });
    s.citadel.stars.bridge = [3, 0, 0];
    s.citadel.emeraldPaid.bridge = ['stone'];
    expect(wg(s).kind).toBe('craft');
  });

  it('a closed citadel changes nothing (phase-1 word goals)', () => {
    const s = state();
    expect(s.citadel.opened).toEqual([]);
    expect(wg(s)).toEqual({ kind: 'craft', recipe: 'planks' });
  });

  it('the math island never shows citadel goals', () => {
    const s = math();
    s.citadel.opened = ['bridge'];
    expect(g(s).kind).not.toBe('citadel-station');
  });
});
