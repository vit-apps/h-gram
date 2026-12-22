// @vitest-environment happy-dom
/**
 * P1: the parents' math screens. Pure logic first (math-logic.ts), then the three screens' DOM
 * (parent-math, the timer switch in parent-settings, the card on parent-home), then the strings.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { AppCtx, ScreenId } from '../../../../src/app/contracts';
import { createInitialState } from '../../../../src/core/state';
import { createIslandState, switchIsland } from '../../../../src/core/islands';
import { mathBossProgress } from '../../../../src/core/math-progression';
import { bossProgress } from '../../../../src/core/progression';
import { INTERVALS_MS, LEARNED_LEVEL } from '../../../../src/core/mastery';
import { createRng } from '../../../../src/core/rng';
import type {
  FactItemId, ItemProgress, MathCatalog, MathItem, MathItemId, MathLevelId, MathSkill, SaveState,
} from '../../../../src/core/types';
import { factId, mathCatalog } from '../../../../src/math/catalog';
import { createMathRegistry } from '../../../../src/math/index';
import { MATH_PARENT } from '../../../../src/i18n/math/parent';
import { MATH_COMMON } from '../../../../src/i18n/math/common';
import {
  FACT_MAX, FACT_MIN, RECENT_MISS_MS, SKILL_ORDER, buildHeatMap, daysSince, factCellState, factItemId,
  islandRows, pendingMathMisses, skillRows, timersOn, type FactCellState,
} from '../../../../src/ui/screens/parents/math-logic';
import { parentMathScreen } from '../../../../src/ui/screens/parents/math';
import { restoredWorld, settingsScreen } from '../../../../src/ui/screens/parents/settings';
import { generateIsland, generateMathIsland } from '../../../../src/world/gen';
import { homeScreen } from '../../../../src/ui/screens/parents/home';
import { BIOMES, DAY, MIN, NOW, SAMPLE, WORLD } from '../../core/fixtures';

const CAT = mathCatalog();
const LATIN = /[A-Za-z]/;

const prog = (o: Partial<ItemProgress> = {}): ItemProgress =>
  ({ level: 0, box: 0, due: NOW, streak: 0, seen: 1, correct: 1, wrong: 0, lastSeen: NOW - DAY, ...o });
const learnedP = (o: Partial<ItemProgress> = {}) => prog({ level: 2, box: 3, seen: 6, correct: 6, ...o });
const learningP = (o: Partial<ItemProgress> = {}) => prog({ level: 1, box: 1, seen: 3, correct: 2, wrong: 1, streak: 1, ...o });
const missedP = (o: Partial<ItemProgress> = {}) => prog({ level: 1, box: 0, seen: 4, correct: 2, wrong: 2, streak: 0, lastSeen: NOW - 2 * DAY, ...o });

function wordState(): SaveState {
  return createInitialState(NOW, WORLD);
}

/** A save on the math island (the word island parked). */
function onMath(): SaveState {
  const s = wordState();
  switchIsland(s, 'math', () => WORLD);
  return s;
}

/** A save that has visited math and is back on the word island (math parked). */
function mathParked(): SaveState {
  const s = onMath();
  switchIsland(s, 'word', () => WORLD);
  return s;
}

const OPTS = { mathCatalog: CAT, wordContent: SAMPLE, wordBiomes: BIOMES };

// ───────────── fact ids ─────────────

describe('factItemId', () => {
  it('puts the smaller factor first, symmetric, matching the math catalog for every pair', () => {
    for (let a = 2; a <= 10; a++) {
      for (let b = 2; b <= 10; b++) {
        if (a === 10 && b === 10) continue;
        expect(factItemId(a, b), `${a}x${b}`).toBe(factId(a, b));
        expect(factItemId(a, b)).toBe(factItemId(b, a));
      }
    }
    expect(factItemId(7, 3)).toBe('f-3x7');
    expect(factItemId(4, 10)).toBe('f-10x4');
  });

  it('rejects numbers outside the tables', () => {
    for (const [a, b] of [[1, 5], [0, 3], [11, 2], [10, 10], [2.5, 3], [Number.NaN, 3]] as const) {
      expect(() => factItemId(a, b), `${a},${b}`).toThrow(RangeError);
    }
  });

  it('every id it makes exists in the real catalog (44 facts)', () => {
    const ids = new Set(CAT.items.map((i) => i.id));
    const made = new Set<string>();
    for (let a = FACT_MIN; a <= FACT_MAX; a++) for (let b = FACT_MIN; b <= FACT_MAX; b++) made.add(factItemId(a, b));
    for (let b = FACT_MIN; b <= FACT_MAX; b++) made.add(factItemId(10, b));
    expect(made.size).toBe(44);
    for (const id of made) expect(ids.has(id as never), id).toBe(true);
  });
});

// ───────────── cell state ─────────────

describe('factCellState', () => {
  const st = (p: ItemProgress | undefined, pending = false): FactCellState => factCellState(p, pending, NOW);

  it('no progress, or progress that was never answered, is unseen', () => {
    expect(st(undefined)).toBe('unseen');
    expect(st(prog({ seen: 0, correct: 0, level: 0 }))).toBe('unseen');
  });

  it('level 2 and above is learned', () => {
    expect(LEARNED_LEVEL).toBe(2);
    expect(st(learnedP())).toBe('learned');
    expect(st(learnedP({ level: 2 }))).toBe('learned');
    expect(st(prog({ level: 1, seen: 2 }))).toBe('in-progress');
    expect(st(prog({ level: 0, seen: 1 }))).toBe('in-progress');
  });

  it('a last answer that was wrong, in the last week, is a recent miss, even for a learned fact', () => {
    expect(st(missedP())).toBe('recent-miss');
    expect(st(missedP({ level: 2 }))).toBe('recent-miss');
    // boundary: exactly RECENT_MISS_MS ago still counts, one ms more does not
    expect(st(missedP({ lastSeen: NOW - RECENT_MISS_MS }))).toBe('recent-miss');
    expect(st(missedP({ lastSeen: NOW - RECENT_MISS_MS - 1 }))).toBe('in-progress');
    expect(st(missedP({ level: 2, lastSeen: NOW - RECENT_MISS_MS - 1 }))).toBe('learned');
  });

  it('a miss followed by a correct answer (streak > 0) is not a recent miss any more', () => {
    expect(st(missedP({ streak: 1 }))).toBe('in-progress');
  });

  it('an item that never missed is never a recent miss', () => {
    expect(st(prog({ box: 0, streak: 0, wrong: 0, seen: 2, correct: 2 }))).toBe('in-progress');
  });

  it('a pending miss (waiting for the night) always shows red, whatever the progress says', () => {
    expect(st(learnedP(), true)).toBe('recent-miss');
    expect(st(learningP(), true)).toBe('recent-miss');
  });

  it('a pending flag on an unseen fact (a stale id) stays unseen', () => {
    expect(st(undefined, true)).toBe('unseen');
  });
});

// ───────────── heat map ─────────────

describe('buildHeatMap', () => {
  it('is an 8×8 grid for 2…9 plus a ×10 strip, with row and column order 2…9', () => {
    const m = buildHeatMap(wordState(), NOW);
    expect(m.rows).toHaveLength(8);
    for (const [r, row] of m.rows.entries()) {
      expect(row).toHaveLength(8);
      for (const [c, cell] of row.entries()) {
        expect(cell.a).toBe(r + 2);
        expect(cell.b).toBe(c + 2);
        expect(cell.id).toBe(factId(r + 2, c + 2));
        expect(cell.state).toBe('unseen');
      }
    }
    expect(m.strip.map((c) => [c.a, c.b])).toEqual([2, 3, 4, 5, 6, 7, 8, 9].map((b) => [10, b]));
    expect(m.strip.map((c) => c.id)).toEqual([2, 3, 4, 5, 6, 7, 8, 9].map((b) => `f-10x${b}`));
  });

  it('f-3x7 colours both (3,7) and (7,3)', () => {
    const s = wordState();
    s.progress['f-3x7'] = learnedP();
    const m = buildHeatMap(s, NOW);
    expect(m.rows[1]![5]!.state).toBe('learned'); // 3 × 7
    expect(m.rows[5]![1]!.state).toBe('learned'); // 7 × 3
    expect(m.rows[1]![5]!.id).toBe('f-3x7');
    expect(m.rows[5]![1]!.id).toBe('f-3x7');
    // and nothing else
    const colored = m.rows.flat().filter((c) => c.state !== 'unseen');
    expect(colored).toHaveLength(2);
    expect(m.strip.every((c) => c.state === 'unseen')).toBe(true);
  });

  it('a square fact (6×6) is a single cell on the diagonal', () => {
    const s = wordState();
    s.progress['f-6x6'] = learningP();
    const m = buildHeatMap(s, NOW);
    expect(m.rows.flat().filter((c) => c.state === 'in-progress')).toHaveLength(1);
    expect(m.rows[4]![4]!.state).toBe('in-progress');
  });

  it('anchors (f-10xN) appear only in the strip, never in the grid', () => {
    const s = wordState();
    s.progress['f-10x4'] = learnedP();
    s.progress['f-10x9'] = missedP();
    const m = buildHeatMap(s, NOW);
    expect(m.rows.flat().every((c) => c.state === 'unseen')).toBe(true);
    expect(m.strip.find((c) => c.b === 4)!.state).toBe('learned');
    expect(m.strip.find((c) => c.b === 9)!.state).toBe('recent-miss');
    expect(m.strip.filter((c) => c.state !== 'unseen')).toHaveLength(2);
  });

  it('the four states are told apart, with level, box and seen carried on the cell', () => {
    const s = wordState();
    s.progress['f-2x2'] = learnedP({ level: 2, box: 4, seen: 9 });
    s.progress['f-2x3'] = learningP({ level: 1, box: 2, seen: 5 });
    s.progress['f-2x4'] = missedP();
    const m = buildHeatMap(s, NOW);
    expect(m.rows[0]![0]).toMatchObject({ state: 'learned', level: 2, box: 4, seen: 9 });
    expect(m.rows[0]![1]).toMatchObject({ state: 'in-progress', level: 1, box: 2, seen: 5 });
    expect(m.rows[0]![2]!.state).toBe('recent-miss');
    expect(m.rows[0]![3]).toMatchObject({ state: 'unseen', level: 0, box: 0, seen: 0 });
  });

  it('counts each distinct fact once: 36 in the grid, 8 in the strip', () => {
    const s = wordState();
    s.progress['f-3x7'] = learnedP();
    s.progress['f-2x2'] = learnedP();
    s.progress['f-4x5'] = learningP();
    s.progress['f-8x9'] = missedP();
    s.progress['f-10x2'] = learnedP();
    const m = buildHeatMap(s, NOW);
    expect(m.tableCounts).toEqual({ learned: 2, 'in-progress': 1, 'recent-miss': 1, unseen: 32 });
    expect(m.stripCounts).toEqual({ learned: 1, 'in-progress': 0, 'recent-miss': 0, unseen: 7 });
    expect(Object.values(m.tableCounts).reduce((a, b) => a + b, 0)).toBe(36);
    expect(Object.values(m.stripCounts).reduce((a, b) => a + b, 0)).toBe(8);
  });

  it('lists the recent misses once each (grid and strip), smaller factor first, in table order', () => {
    const s = wordState();
    s.progress['f-8x9'] = missedP();
    s.progress['f-3x7'] = missedP();
    s.progress['f-10x6'] = missedP();
    s.progress['f-2x2'] = learnedP();
    const m = buildHeatMap(s, NOW);
    expect(m.practice.map((c) => c.id)).toEqual(['f-3x7', 'f-8x9', 'f-10x6']);
  });

  it('ignores progress of other kinds (words, math levels) and ids outside the tables', () => {
    const s = wordState();
    s.progress['w-table'] = learnedP();
    s.progress['s-run'] = missedP();
    s.progress['m-add.3'] = learnedP();
    s.progress['f-11x3'] = learnedP();
    s.progress['f-1x5'] = learnedP();
    s.progress['f-10x10'] = learnedP();
    const m = buildHeatMap(s, NOW);
    expect([...m.rows.flat(), ...m.strip].every((c) => c.state === 'unseen')).toBe(true);
  });

  it('reads pending math misses of the math island, also while it is parked', () => {
    const s = mathParked();
    s.progress['f-6x7'] = learnedP();
    s.parked.math!.night.pendingMisses = ['f-6x7', 'm-add.2'];
    expect(buildHeatMap(s, NOW).rows[4]![5]!.state).toBe('recent-miss');
    // ...and when the math island is the current one
    const t = onMath();
    t.progress['f-6x7'] = learnedP();
    t.night.pendingMisses = ['f-6x7'];
    expect(buildHeatMap(t, NOW).rows[5]![4]!.state).toBe('recent-miss');
  });

  it('a pending miss on the WORD island does not colour a math fact', () => {
    const s = wordState();
    s.progress['f-6x7'] = learnedP();
    s.night.pendingMisses = ['f-6x7']; // a stale or hand-made entry on the word island
    expect(buildHeatMap(s, NOW).rows[4]![5]!.state).toBe('learned');
  });

  it('never throws on a save with no math island, damaged progress or missing night fields', () => {
    const s = wordState();
    (s.progress as Record<string, unknown>)['f-3x7'] = null;
    (s.progress as Record<string, unknown>)['f-4x4'] = { level: 'x' };
    expect(() => buildHeatMap(s, NOW)).not.toThrow();
    const t = mathParked();
    delete (t.parked.math as unknown as { night?: unknown }).night;
    expect(() => buildHeatMap(t, NOW)).not.toThrow();
    expect(() => pendingMathMisses(t)).not.toThrow();
  });
});

// ───────────── skills ─────────────

describe('skillRows', () => {
  it('lists the five skills in teaching order with every level of the catalog', () => {
    expect(SKILL_ORDER).toEqual(['add', 'sub', 'mul', 'cmp', 'fadd']);
    const rows = skillRows({}, CAT);
    expect(rows.map((r) => r.skill)).toEqual(SKILL_ORDER);
    const total = rows.reduce((n, r) => n + r.levels.length, 0);
    expect(total).toBe(CAT.items.filter((i) => i.kind === 'math-level').length);
    for (const r of rows) {
      expect(r.levels.map((l) => l.order)).toEqual([...r.levels.map((l) => l.order)].sort((a, b) => a - b));
      expect(r.highestLearned).toBeNull();
      expect(r.started).toBe(false);
      expect(r.learnedCount).toBe(0);
      expect(r.levels.every((l) => l.status === 'unseen' && l.lastSeen === null && l.box === null)).toBe(true);
    }
  });

  it('the highest learned level is the last learned one in ladder order', () => {
    const p = { 'm-add.1': learnedP(), 'm-add.2': learnedP(), 'm-add.3': learnedP(), 'm-add.4': learningP() };
    const add = skillRows(p, CAT).find((r) => r.skill === 'add')!;
    expect(add.highestLearned).toBe('add.3');
    expect(add.learnedCount).toBe(3);
    expect(add.started).toBe(true);
  });

  it('a gap does not hide a higher learned level (add.1 unseen, add.3 learned)', () => {
    const add = skillRows({ 'm-add.3': learnedP() }, CAT).find((r) => r.skill === 'add')!;
    expect(add.highestLearned).toBe('add.3');
    expect(add.levels.find((l) => l.id === 'add.1')!.status).toBe('unseen');
  });

  it('a skill that is only being learned has no highest learned level but is started', () => {
    const sub = skillRows({ 'm-sub.1': learningP() }, CAT).find((r) => r.skill === 'sub')!;
    expect(sub.highestLearned).toBeNull();
    expect(sub.started).toBe(true);
    expect(sub.levels[0]!.status).toBe('learning');
  });

  it('per level: step name from the ladder, box, last seen, counts', () => {
    const p = {
      'm-mul.1': prog({ level: 0, box: 0, seen: 1, lastSeen: NOW - 3 * DAY }),
      'm-mul.2': prog({ level: 1, box: 2, seen: 4, correct: 3, wrong: 1, lastSeen: NOW - DAY }),
      'm-mul.3': learnedP({ box: 5, lastSeen: NOW - 10 * MIN, seen: 12, correct: 11, wrong: 1 }),
    };
    const mul = skillRows(p, CAT).find((r) => r.skill === 'mul')!;
    const [l1, l2, l3, l4] = mul.levels;
    expect(l1).toMatchObject({ id: 'mul.1', itemId: 'm-mul.1', step: 'guided', status: 'learning', box: 0, lastSeen: NOW - 3 * DAY });
    expect(l2).toMatchObject({ step: 'plain', status: 'learning', box: 2, seen: 4, correct: 3, wrong: 1 });
    expect(l3).toMatchObject({ step: 'solo', status: 'learned', box: 5, seen: 12 });
    expect(l4).toMatchObject({ id: 'mul.4', step: null, status: 'unseen' });
  });

  it('progress that exists but was never answered reads as unseen', () => {
    const add = skillRows({ 'm-add.1': prog({ seen: 0, correct: 0, level: 0, lastSeen: 0 }) }, CAT).find((r) => r.skill === 'add')!;
    expect(add.levels[0]).toMatchObject({ status: 'unseen', lastSeen: null, step: null, box: null });
    expect(add.started).toBe(false);
  });

  it('clamps a level beyond the ladder to the last step', () => {
    const add = skillRows({ 'm-add.1': learnedP({ level: 9 }) }, CAT).find((r) => r.skill === 'add')!;
    expect(add.levels[0]!.step).toBe('solo');
    expect(add.levels[0]!.status).toBe('learned');
  });

  it('words and facts never leak into a skill row', () => {
    const rows = skillRows({ 'w-table': learnedP(), 'f-3x7': learnedP() }, CAT);
    expect(rows.every((r) => !r.started)).toBe(true);
  });

  it('a catalog with a longer ladder just gets more rows (phase 2 needs no change)', () => {
    const big: MathCatalog = {
      biomes: CAT.biomes,
      items: [
        ...CAT.items,
        { kind: 'math-level', id: 'm-add.7', skill: 'add', level: 'add.7' as MathLevelId, biome: 'valley', order: 6 },
        { kind: 'math-level', id: 'm-div.1' as MathItemId, skill: 'div' as MathSkill, level: 'div.1' as MathLevelId, biome: 'valley', order: 0 } as MathItem,
      ],
    };
    const rows = skillRows({ 'm-add.7': learnedP(), 'm-div.1': learnedP() }, big);
    expect(rows.find((r) => r.skill === 'add')!.highestLearned).toBe('add.7');
    expect(rows.map((r) => r.skill)).toEqual([...SKILL_ORDER, 'div']);
  });

  it('does not mutate the progress it reads', () => {
    const p = { 'm-add.1': learnedP() };
    const copy = JSON.stringify(p);
    skillRows(p, CAT);
    expect(JSON.stringify(p)).toBe(copy);
  });
});

describe('daysSince', () => {
  const at = (y: number, m: number, d: number, h: number, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();

  it('counts calendar days, not 24-hour blocks', () => {
    expect(daysSince(at(2026, 12, 13, 23, 59), at(2026, 12, 14, 0, 1))).toBe(1);
    expect(daysSince(at(2026, 12, 13, 0, 1), at(2026, 12, 13, 23, 59))).toBe(0);
    expect(daysSince(at(2026, 12, 10, 8), at(2026, 12, 13, 7))).toBe(3);
  });

  it('works across a month and a year', () => {
    expect(daysSince(at(2026, 12, 30, 20), at(2027, 1, 2, 9))).toBe(3);
    expect(daysSince(at(2026, 2, 27, 20), at(2026, 3, 1, 9))).toBe(2);
  });

  it('never goes negative (a clock set backwards)', () => {
    expect(daysSince(at(2026, 12, 14, 9), at(2026, 12, 13, 9))).toBe(0);
  });

  it('survives the clock change at the end of summer time (23- and 25-hour days)', () => {
    // a calendar-day count must not drift by one around a DST switch, whatever the machine's zone
    for (const [y, m, d] of [[2026, 3, 27], [2026, 10, 25], [2026, 11, 1]] as const) {
      expect(daysSince(at(y, m, d, 12), at(y, m, d + 1, 12))).toBe(1);
      expect(daysSince(at(y, m, d, 0, 30), at(y, m, d + 2, 23, 30))).toBe(2);
    }
  });
});

// ───────────── islands ─────────────

describe('islandRows', () => {
  it('a new save: the word island is here, the math island was never visited', () => {
    const [word, math] = islandRows(wordState(), OPTS);
    expect(word).toMatchObject({ island: 'word', visited: true, current: true, biomesTotal: 6, beaten: 0, currentBiome: 'meadow', currentBeaten: false });
    expect(math).toMatchObject({ island: 'math', visited: false, current: false, biomesTotal: 5, beaten: 0, currentBiome: null, boss: null });
  });

  it('the word island figures come from the word island, also while the math island is the current one', () => {
    const s = wordState();
    s.biomes = { unlocked: ['meadow', 'forest', 'desert'], current: 'forest', bossesBeaten: ['meadow'] };
    // 3 of the forest's items learned
    const forest = SAMPLE.filter((c) => c.biome === 'forest');
    const view = (st: SaveState) => bossProgress(st, SAMPLE, BIOMES);
    for (const it of forest) s.progress[it.id] = learnedP();
    const expected = view(s);
    const onWord = islandRows(s, OPTS)[0]!;
    expect(onWord.boss).toEqual({ ready: expected.ready, needed: expected.needed });

    switchIsland(s, 'math', () => WORLD); // now the TOP LEVEL is the math island
    const parked = islandRows(s, OPTS)[0]!;
    expect(parked).toMatchObject({ island: 'word', current: false, visited: true, beaten: 1, currentBiome: 'forest' });
    expect(parked.boss).toEqual({ ready: expected.ready, needed: expected.needed });
    expect(islandRows(s, OPTS)[1]).toMatchObject({ island: 'math', current: true, visited: true });
  });

  it('math figures are the same while the math island is current and while it is parked', () => {
    const s = onMath();
    s.biomes = { unlocked: ['quarry', 'canyon'], current: 'canyon', bossesBeaten: ['quarry'] };
    for (const id of ['m-sub.1', 'm-sub.2', 'm-sub.3']) s.progress[id] = learnedP({ correct: 5 });
    s.progress['m-sub.4'] = learningP();
    const direct = mathBossProgress(s, CAT);
    const cur = islandRows(s, OPTS)[1]!;
    expect(cur).toMatchObject({ visited: true, current: true, beaten: 1, currentBiome: 'canyon', biomesTotal: 5, currentBeaten: false });
    expect(cur.boss).toEqual({ ready: direct.ready, needed: direct.needed });
    expect(direct.ready).toBe(3);

    switchIsland(s, 'word', () => WORLD);
    const parked = islandRows(s, OPTS)[1]!;
    expect(parked).toMatchObject({ visited: true, current: false, beaten: 1, currentBiome: 'canyon' });
    expect(parked.boss).toEqual({ ready: direct.ready, needed: direct.needed });
  });

  it('a learned level answered right only once does not count as ready (same rule as the boss)', () => {
    const s = onMath();
    s.progress['m-add.1'] = learnedP({ correct: 1 });
    s.progress['m-add.2'] = learnedP({ correct: 2 });
    expect(islandRows(s, OPTS)[1]!.boss).toEqual({ ready: 1, needed: 4 });
  });

  it('the valley counts the group-C facts in needed', () => {
    const s = onMath();
    s.biomes = { unlocked: ['quarry', 'canyon', 'valley'], current: 'valley', bossesBeaten: ['quarry', 'canyon'] };
    expect(islandRows(s, OPTS)[1]!.boss).toEqual({ ready: 0, needed: 3 + 6 });
  });

  it('a beaten current biome shows no boss meter', () => {
    const s = onMath();
    s.biomes = { unlocked: ['quarry', 'canyon'], current: 'quarry', bossesBeaten: ['quarry'] };
    const m = islandRows(s, OPTS)[1]!;
    expect(m.currentBeaten).toBe(true);
    expect(m.boss).toBeNull();
  });

  it('counts only known, distinct beaten biomes (a stale or doubled id never inflates the count)', () => {
    const s = onMath();
    (s.biomes as { bossesBeaten: string[] }).bossesBeaten = ['quarry', 'quarry', 'meadow', 'nonsense'];
    expect(islandRows(s, OPTS)[1]!.beaten).toBe(1);
    const w = mathParked();
    (w.biomes as { bossesBeaten: string[] }).bossesBeaten = ['meadow', 'meadow', 'quarry'];
    expect(islandRows(w, OPTS)[0]!.beaten).toBe(1);
  });

  it('a save whose parked word island is gone reads as not visited instead of throwing', () => {
    const s = onMath();
    delete s.parked.word;
    expect(() => islandRows(s, OPTS)).not.toThrow();
    expect(islandRows(s, OPTS)[0]).toMatchObject({ visited: false, boss: null });
  });

  it('createIslandState math starts at the quarry with nothing beaten', () => {
    const m = createIslandState('math', WORLD);
    const s = wordState();
    s.parked.math = m;
    expect(islandRows(s, OPTS)[1]).toMatchObject({ visited: true, beaten: 0, currentBiome: 'quarry' });
  });
});

describe('timersOn', () => {
  it('defaults to on, and only an explicit false turns it off', () => {
    expect(timersOn({ timers: true } as SaveState['settings'])).toBe(true);
    expect(timersOn({ timers: false } as SaveState['settings'])).toBe(false);
    expect(timersOn({} as SaveState['settings'])).toBe(true);
  });
});

// ───────────── screens ─────────────

interface Harness { ctx: AppCtx; state: SaveState; went: string[]; toasts: string[] }

function makeCtx(state: SaveState): Harness {
  const went: string[] = [];
  const toasts: string[] = [];
  const math = createMathRegistry();
  const ctx = {
    channel: 'dev', rng: createRng(5), now: () => NOW,
    store: {
      get: () => state,
      update: (r: (s: SaveState) => void) => r(state),
      subscribe: () => () => undefined,
      flush: async () => undefined,
    },
    content: {
      get: (id: string) => SAMPLE.find((i) => i.id === id), all: () => SAMPLE, byBiome: () => SAMPLE,
      recipes: () => [], biomes: () => BIOMES, refreshParentItems: () => undefined,
    },
    math,
    tts: { available: () => true, sayItem: async () => undefined, say: async () => undefined, cancel: () => undefined },
    stt: { available: () => false, listenOnce: async () => '' },
    audio: { unlock() {}, sfx() {}, music() {}, setVolumes() {}, stream: () => null },
    world: { load() {} },
    router: { go: async (id: ScreenId) => { went.push(id); }, back: async () => undefined, current: () => 'parent-math' as ScreenId },
    runExercise: async () => { throw new Error('no'); },
    toast: (t: string) => { toasts.push(t); },
  } as unknown as AppCtx;
  return { ctx, state, went, toasts };
}

async function mount(factory: () => import('../../../../src/app/contracts').Screen, h: Harness) {
  const root = document.createElement('div');
  document.body.append(root);
  const screen = factory();
  await screen.mount(root, h.ctx, {});
  return { root, screen };
}

const q = (root: ParentNode, id: string) => root.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const qa = (root: ParentNode, sel: string) => [...root.querySelectorAll(sel)] as HTMLElement[];

function visibleLatin(root: HTMLElement): string[] {
  const bad: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (LATIN.test(n.textContent ?? '')) bad.push(n.textContent ?? '');
  root.querySelectorAll('*').forEach((e) => {
    for (const a of ['aria-label', 'title', 'alt', 'placeholder', 'aria-valuetext', 'aria-description']) {
      const v = e.getAttribute(a);
      if (v && LATIN.test(v)) bad.push(`${a}=${v}`);
    }
  });
  return bad;
}

/** A busy save: both islands visited, progress on every skill and a mix of fact states. */
function busyState(): SaveState {
  const s = onMath();
  s.biomes = { unlocked: ['quarry', 'canyon'], current: 'canyon', bossesBeaten: ['quarry'] };
  Object.assign(s.progress, {
    'm-add.1': learnedP({ correct: 4 }), 'm-add.2': learnedP({ correct: 4 }), 'm-add.3': learnedP({ correct: 3 }), 'm-add.4': learningP(),
    'm-sub.1': learnedP({ correct: 3 }), 'm-sub.2': learningP({ lastSeen: NOW }),
    'm-mul.1': learningP({ lastSeen: NOW - 5 * DAY }),
    'f-2x2': learnedP(), 'f-2x5': learnedP(), 'f-5x5': learnedP(), 'f-3x7': learningP(), 'f-6x7': missedP(), 'f-10x3': learnedP(), 'f-10x7': missedP(),
    'w-table': learnedP(),
  });
  switchIsland(s, 'word', () => WORLD);
  s.biomes = { unlocked: ['meadow', 'forest'], current: 'forest', bossesBeaten: ['meadow'] };
  return s;
}

describe('parent-math screen', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('mounts full-screen on a brand-new save: Hebrew only, every section present, no throw', async () => {
    const h = makeCtx(wordState());
    const { root, screen } = await mount(parentMathScreen, h);
    expect(screen.fullscreen).toBe(true);
    expect(root.querySelector('.pa')).not.toBeNull();
    for (const id of ['math-islands', 'math-skills', 'math-heatmap', 'math-back']) expect(q(root, id), id).not.toBeNull();
    expect(visibleLatin(root)).toEqual([]);
    screen.unmount();
    expect(root.querySelector('.pa')).toBeNull();
  });

  it('is RTL, and the numbers grid is LTR like a notebook', async () => {
    const h = makeCtx(busyState());
    const { root } = await mount(parentMathScreen, h);
    expect(root.querySelector('.pa')!.getAttribute('dir')).toBe('rtl');
    expect(q(root, 'heat-grid')!.getAttribute('dir')).toBe('ltr');
    expect(q(root, 'heat-strip')!.getAttribute('dir')).toBe('ltr');
  });

  it('back button goes to the parents home', async () => {
    const h = makeCtx(wordState());
    const { root } = await mount(parentMathScreen, h);
    q(root, 'math-back')!.click();
    expect(h.went).toEqual(['parent-home']);
  });

  it('shows both islands with their own figures; the unvisited math island says so', async () => {
    const fresh = makeCtx(wordState());
    const a = await mount(parentMathScreen, fresh);
    expect(q(a.root, 'island-word')!.textContent).toContain(MATH_COMMON.islands.word);
    expect(q(a.root, 'island-math')!.textContent).toContain(MATH_COMMON.islands.math);
    expect(q(a.root, 'island-math')!.textContent).toContain(MATH_PARENT.islands.notVisited);
    expect(q(a.root, 'island-math')!.getAttribute('data-visited')).toBe('false');
    expect(q(a.root, 'island-math-boss')).toBeNull();
    expect(q(a.root, 'island-word-boss')).not.toBeNull();
  });

  it('marks the island the child is on now', async () => {
    const s = busyState(); // back on the word island
    const a = await mount(parentMathScreen, makeCtx(s));
    expect(q(a.root, 'island-word')!.getAttribute('data-current')).toBe('true');
    expect(q(a.root, 'island-math')!.getAttribute('data-current')).toBe('false');
    expect(q(a.root, 'island-math')!.getAttribute('data-visited')).toBe('true');
    a.screen.unmount();
    document.body.innerHTML = '';

    switchIsland(s, 'math', () => WORLD);
    const b = await mount(parentMathScreen, makeCtx(s));
    expect(q(b.root, 'island-word')!.getAttribute('data-current')).toBe('false');
    expect(q(b.root, 'island-math')!.getAttribute('data-current')).toBe('true');
  });

  it('island cards show beaten count, the current biome name and the boss meter (math parked)', async () => {
    const s = busyState();
    const { root } = await mount(parentMathScreen, makeCtx(s));
    const math = q(root, 'island-math')!;
    expect(math.textContent).toContain(MATH_COMMON.biomeNames.canyon);
    expect(math.textContent).toContain(MATH_PARENT.islands.bosses(1, 5));
    const direct = mathBossProgress(s, CAT);
    expect(q(root, 'island-math-boss')!.textContent).toContain(MATH_PARENT.islands.bossProgress(direct.ready, direct.needed));
    expect(q(root, 'island-word-boss')).not.toBeNull();
  });

  it('shows one block per skill with the highest learned level in the parents\' phrase', async () => {
    const { root } = await mount(parentMathScreen, makeCtx(busyState()));
    for (const k of SKILL_ORDER) expect(q(root, `skill-${k}`), k).not.toBeNull();
    expect(q(root, 'skill-add-title')!.textContent).toBe(MATH_COMMON.skillProgress('add', 'add.3'));
    expect(q(root, 'skill-sub-title')!.textContent).toBe(MATH_COMMON.skillProgress('sub', 'sub.1'));
    // started but nothing learned, and untouched skills
    expect(q(root, 'skill-mul-title')!.textContent).toBe(MATH_COMMON.skillProgress('mul', null));
    expect(q(root, 'skill-fadd-title')!.textContent).toBe(MATH_COMMON.skillProgress('fadd', null));
  });

  it('every level has a row with step, box and last seen', async () => {
    const { root } = await mount(parentMathScreen, makeCtx(busyState()));
    const row = q(root, 'level-add.3')!;
    expect(row.getAttribute('data-status')).toBe('learned');
    expect(row.textContent).toContain(MATH_COMMON.levelPhrase('add.3'));
    expect(row.textContent).toContain(MATH_PARENT.steps.solo);
    expect(row.textContent).toContain(MATH_PARENT.lastSeen(1));
    expect(q(root, 'level-sub.2')!.textContent).toContain(MATH_PARENT.lastSeen(0));
    expect(q(root, 'level-mul.1')!.textContent).toContain(MATH_PARENT.lastSeen(5));
    const untouched = q(root, 'level-fadd.1')!;
    expect(untouched.getAttribute('data-status')).toBe('unseen');
    expect(untouched.textContent).toContain(MATH_PARENT.status.unseen);
    expect(qa(root, '[data-testid^="level-"]')).toHaveLength(CAT.items.filter((i) => i.kind === 'math-level').length);
  });

  it('draws the 8×8 grid and the ×10 strip with the state of every cell', async () => {
    const { root } = await mount(parentMathScreen, makeCtx(busyState()));
    expect(qa(root, '[data-testid^="heat-"][data-fact]').filter((e) => !e.closest('[data-testid="heat-strip"]'))).toHaveLength(64);
    expect(qa(q(root, 'heat-strip')!, '[data-fact]')).toHaveLength(8);
    const state = (id: string) => q(root, id)!.getAttribute('data-state');
    expect(state('heat-3-7')).toBe('in-progress');
    expect(state('heat-7-3')).toBe('in-progress');
    expect(q(root, 'heat-3-7')!.getAttribute('data-fact')).toBe('f-3x7');
    expect(q(root, 'heat-7-3')!.getAttribute('data-fact')).toBe('f-3x7');
    expect(state('heat-6-7')).toBe('recent-miss');
    expect(state('heat-7-6')).toBe('recent-miss');
    expect(state('heat-2-2')).toBe('learned');
    expect(state('heat-5-2')).toBe('learned');
    expect(state('heat-9-9')).toBe('unseen');
    expect(state('heat-x10-3')).toBe('learned');
    expect(state('heat-x10-7')).toBe('recent-miss');
    expect(state('heat-x10-9')).toBe('unseen');
  });

  it('the strip has no cell in the grid and the grid has no ×10', async () => {
    const { root } = await mount(parentMathScreen, makeCtx(busyState()));
    expect(q(root, 'heat-10-3')).toBeNull();
    expect(q(root, 'heat-3-10')).toBeNull();
    expect(q(q(root, 'heat-grid')!, 'heat-x10-3')).toBeNull();
  });

  it('colour is never the only signal: every cell has a glyph and a Hebrew label', async () => {
    const { root } = await mount(parentMathScreen, makeCtx(busyState()));
    const cells = qa(root, '[data-fact]');
    expect(cells.length).toBe(72);
    for (const c of cells) {
      const st = c.getAttribute('data-state') as FactCellState;
      const label = c.getAttribute('aria-label')!;
      expect(label, c.getAttribute('data-testid')!).toContain(MATH_PARENT.heat.state[st]);
      expect(label).toMatch(/\d×\d/);
      expect(c.getAttribute('role')).toBe('img');
      if (st === 'unseen') expect(c.textContent).toBe('');
      else expect(c.textContent!.length).toBeGreaterThan(0);
    }
  });

  it('cells are not tappable (a 34 px target would break the 48 px rule): no buttons in the grid', async () => {
    const { root } = await mount(parentMathScreen, makeCtx(busyState()));
    expect(qa(q(root, 'math-heatmap')!, 'button, a, input, [tabindex]')).toEqual([]);
  });

  it('shows the counts, the legend, the practice list and the open tables', async () => {
    const { root } = await mount(parentMathScreen, makeCtx(busyState()));
    const hm = buildHeatMap(busyState(), NOW);
    expect(q(root, 'heat-summary')!.textContent).toContain(MATH_PARENT.heat.learnedOf(hm.tableCounts.learned, 36));
    for (const st of ['learned', 'in-progress', 'recent-miss', 'unseen'] as const) {
      expect(q(root, `legend-${st}`)!.textContent).toContain(MATH_PARENT.heat.state[st]);
    }
    const practice = q(root, 'heat-practice')!.textContent!;
    expect(practice).toContain('6×7');
    expect(practice).toContain('10×7');
    expect(q(root, 'heat-groups')!.textContent).toContain(MATH_COMMON.factGroups.A);
  });

  it('the practice list says so when there is nothing to practise', async () => {
    const { root } = await mount(parentMathScreen, makeCtx(wordState()));
    expect(q(root, 'heat-practice-empty')).not.toBeNull();
    expect(q(root, 'heat-practice')).toBeNull();
  });

  it('opens the skill blocks that were started and keeps untouched ones closed', async () => {
    const { root } = await mount(parentMathScreen, makeCtx(busyState()));
    expect(q(root, 'skill-add')!.hasAttribute('open')).toBe(true);
    expect(q(root, 'skill-fadd')!.hasAttribute('open')).toBe(false);
  });

  it('is Hebrew only with a busy save, including every aria-label and title', async () => {
    const { root } = await mount(parentMathScreen, makeCtx(busyState()));
    expect(visibleLatin(root)).toEqual([]);
    expect(root.textContent!.length).toBeGreaterThan(300);
  });

  it('every interactive element carries a data-testid', async () => {
    const { root } = await mount(parentMathScreen, makeCtx(busyState()));
    const bad = qa(root, 'button, a, summary, input, [role="switch"]').filter((e) => !e.getAttribute('data-testid'));
    expect(bad).toEqual([]);
  });

  it('data-testids are unique inside the screen', async () => {
    const { root } = await mount(parentMathScreen, makeCtx(busyState()));
    const ids = qa(root, '[data-testid]').map((e) => e.getAttribute('data-testid')!);
    const dups = ids.filter((id, i) => ids.indexOf(id) !== i);
    expect(dups).toEqual([]);
  });

  it('survives a save without a parked math island and with missing optional fields', async () => {
    const s = wordState();
    delete (s as unknown as { timers?: unknown }).timers;
    const h = makeCtx(s);
    await expect(mount(parentMathScreen, h)).resolves.toBeTruthy();
  });

  it('reflects the save at mount time (no stale caching across two mounts)', async () => {
    const s = wordState();
    const h = makeCtx(s);
    const a = await mount(parentMathScreen, h);
    expect(q(a.root, 'heat-2-3')!.getAttribute('data-state')).toBe('unseen');
    a.screen.unmount();
    s.progress['f-2x3'] = learnedP();
    const b = await mount(parentMathScreen, h);
    expect(q(b.root, 'heat-2-3')!.getAttribute('data-state')).toBe('learned');
  });

  it('does not write to the save', async () => {
    const s = busyState();
    const before = JSON.stringify(s);
    await mount(parentMathScreen, makeCtx(s));
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('timer switch (parent-settings)', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('is on by default and writes settings.timers when tapped, both ways', async () => {
    const s = wordState();
    const h = makeCtx(s);
    const { root } = await mount(settingsScreen, h);
    const sw = q(root, 'setting-timers')!;
    expect(sw).not.toBeNull();
    expect(sw.getAttribute('role')).toBe('switch');
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(s.settings.timers).toBe(true);

    sw.click();
    expect(s.settings.timers).toBe(false);
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(q(root, 'setting-timers-state')!.textContent).toBe(MATH_PARENT.timers.off);

    sw.click();
    expect(s.settings.timers).toBe(true);
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(q(root, 'setting-timers-state')!.textContent).toBe(MATH_PARENT.timers.on);
  });

  it('shows the saved off state when opened', async () => {
    const s = wordState();
    s.settings.timers = false;
    const { root } = await mount(settingsScreen, makeCtx(s));
    expect(q(root, 'setting-timers')!.getAttribute('aria-checked')).toBe('false');
    expect(q(root, 'setting-timers-state')!.textContent).toBe(MATH_PARENT.timers.off);
  });

  it('a save without the setting reads as on, and tapping turns it off', async () => {
    const s = wordState();
    delete (s.settings as { timers?: boolean }).timers;
    const { root } = await mount(settingsScreen, makeCtx(s));
    const sw = q(root, 'setting-timers')!;
    expect(sw.getAttribute('aria-checked')).toBe('true');
    sw.click();
    expect(s.settings.timers).toBe(false);
  });

  it('leaves the other settings untouched', async () => {
    const s = wordState();
    const before = { ...s.settings };
    const { root } = await mount(settingsScreen, makeCtx(s));
    q(root, 'setting-timers')!.click();
    expect({ ...s.settings, timers: before.timers }).toEqual(before);
  });

  it('explains itself in Hebrew and the settings screen stays Latin free', async () => {
    const { root } = await mount(settingsScreen, makeCtx(wordState()));
    expect(q(root, 'setting-timers-help')!.textContent).toBe(MATH_PARENT.timers.help);
    expect(visibleLatin(root)).toEqual([]);
  });

  it('the switch is at least 48 px tall by its class contract (same control as the voice switch)', async () => {
    const { root } = await mount(settingsScreen, makeCtx(wordState()));
    expect(q(root, 'setting-timers')!.classList.contains('pa-switch')).toBe(true);
    expect(q(root, 'voice-input-switch')!.classList.contains('pa-switch')).toBe(true);
  });
});

describe('restoredWorld (parent-settings restore, review: damaged world on the math island)', () => {
  const SEED = 4242;
  const air = (n: number) => btoa(String.fromCharCode(...new Array(n).fill(0)));
  const solid = () => generateIsland(7);

  it('regrows a damaged (all-air) world on the math island with the MATH generator', () => {
    const s = onMath();
    s.world = { ...s.world, blocks: air(64) };
    const w = restoredWorld(s, SEED);
    expect(w).toEqual(generateMathIsland(SEED));
    expect(w).not.toEqual(generateIsland(SEED));
  });

  it('regrows a damaged world on the word island with the word generator', () => {
    const s = wordState();
    s.world = { ...s.world, blocks: air(64) };
    const w = restoredWorld(s, SEED);
    expect(w).toEqual(generateIsland(SEED));
    expect(w).not.toEqual(generateMathIsland(SEED));
  });

  it('word island parked after a math visit (back on word): word generator', () => {
    const s = mathParked();
    s.world = { ...s.world, blocks: air(16) };
    expect(restoredWorld(s, SEED)).toEqual(generateIsland(SEED));
  });

  it('an empty or unreadable blocks string counts as damaged, per island', () => {
    const m = onMath();
    m.world = { ...m.world, blocks: '' };
    expect(restoredWorld(m, SEED)).toEqual(generateMathIsland(SEED));
    const m2 = onMath();
    m2.world = { ...m2.world, blocks: '%%%not base64%%%' };
    expect(restoredWorld(m2, SEED)).toEqual(generateMathIsland(SEED));
    const w = wordState();
    w.world = { ...w.world, blocks: '%%%' };
    expect(restoredWorld(w, SEED)).toEqual(generateIsland(SEED));
  });

  it('keeps an intact world as is (same object), on either island', () => {
    const m = onMath();
    const keepM = solid();
    m.world = keepM;
    expect(restoredWorld(m, SEED)).toBe(keepM);
    const w = wordState();
    const keepW = generateMathIsland(3);
    w.world = keepW;
    expect(restoredWorld(w, SEED)).toBe(keepW);
  });

  it('does not touch the parked island or the rest of the save', () => {
    const s = onMath();
    s.world = { ...s.world, blocks: air(8) };
    const before = JSON.stringify({ ...s, world: null });
    restoredWorld(s, SEED);
    expect(JSON.stringify({ ...s, world: null })).toBe(before);
    expect(s.world.blocks).toBe(air(8));
  });
});

describe('parent-home math card', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('has a math card that goes to parent-math', async () => {
    const h = makeCtx(wordState());
    const { root } = await mount(homeScreen, h);
    const card = q(root, 'home-math')!;
    expect(card).not.toBeNull();
    expect(card.textContent).toContain(MATH_PARENT.card.title);
    card.click();
    expect(h.went).toEqual(['parent-math']);
    expect(visibleLatin(root)).toEqual([]);
  });

  it('keeps the four existing cards', async () => {
    const { root } = await mount(homeScreen, makeCtx(wordState()));
    for (const id of ['home-lists', 'home-progress', 'home-settings', 'home-guide']) expect(q(root, id), id).not.toBeNull();
  });
});

// ───────────── strings ─────────────

describe('MATH_PARENT strings', () => {
  function collect(x: unknown, out: string[] = []): string[] {
    if (typeof x === 'string') out.push(x);
    else if (typeof x === 'function') {
      const f = x as (...a: unknown[]) => unknown;
      for (const args of [[0], [1], [2], [3], [5], [14], [1, 5], [3, 36], [2, 'דוגמה'], ['דוגמה', 3], [6, 7, 'נלמד']]) {
        if (args.length < f.length) continue; // fewer arguments than the function declares: not a real call
        try { const r = (x as (...a: unknown[]) => unknown)(...args); if (typeof r === 'string') out.push(r); } catch { /* arity */ }
      }
    } else if (Array.isArray(x)) x.forEach((v) => collect(v, out));
    else if (x && typeof x === 'object') Object.values(x).forEach((v) => collect(v, out));
    return out;
  }

  it('are Hebrew only, non-empty, with no undefined or NaN leaking out of the functions', () => {
    const all = collect(MATH_PARENT);
    expect(all.length).toBeGreaterThan(40);
    expect(all.filter((s) => LATIN.test(s))).toEqual([]);
    expect(all.filter((s) => s.trim() === '')).toEqual([]);
    expect(all.filter((s) => /undefined|NaN|\[object/.test(s))).toEqual([]);
  });

  it('never write two numbers separated by a space (they reverse in an RTL line)', () => {
    const all = collect(MATH_PARENT);
    expect(all.filter((s) => /\d [×−+=] ?\d|\d \d/.test(s))).toEqual([]);
  });

  it('name every state, step and status the screens use', () => {
    for (const k of ['learned', 'in-progress', 'recent-miss', 'unseen'] as const) expect(MATH_PARENT.heat.state[k]).toBeTruthy();
    for (const k of ['guided', 'plain', 'solo'] as const) expect(MATH_PARENT.steps[k]).toBeTruthy();
    for (const k of ['unseen', 'learning', 'learned'] as const) expect(MATH_PARENT.status[k]).toBeTruthy();
    expect(new Set(Object.values(MATH_PARENT.heat.state)).size).toBe(4);
  });

  it('say today, yesterday, the day before, then a count of days', () => {
    expect(MATH_PARENT.lastSeen(0)).toBe('היום');
    expect(MATH_PARENT.lastSeen(1)).toBe('אתמול');
    expect(MATH_PARENT.lastSeen(2)).toBe('שלשום');
    expect(MATH_PARENT.lastSeen(5)).toBe('לפני 5 ימים');
    expect(MATH_PARENT.lastSeen(null)).toBe(MATH_PARENT.status.unseen);
  });

  it('count beaten bosses with the right number words', () => {
    expect(MATH_PARENT.islands.bosses(0, 5)).toContain('עוד');
    expect(MATH_PARENT.islands.bosses(1, 5)).toContain('אחד');
    expect(MATH_PARENT.islands.bosses(3, 5)).toContain('3');
  });

  it('keep the box interval within the Leitner box count', () => {
    expect(MATH_PARENT.box(0)).toContain('1');
    expect(MATH_PARENT.box(INTERVALS_MS.length - 1)).toContain(String(INTERVALS_MS.length));
  });
});
