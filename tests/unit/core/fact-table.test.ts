import { describe, expect, it } from 'vitest';
import {
  TABLE, cellFact, closestRow, closestRowFacts, giveFoundation, markTableSeen, noteRide, onMathRoundDone, rideDropsAllowed, cappedRideDrops, ridesLeftToday,
  rowChallengeReq, rowRidePlan, settleRowChallenge, settleWindowChallenge, syncBestTiers, tableView, tierOf,
  windowChallengeReq,
} from '../../../src/core/fact-table';
import { recordMathExercise } from '../../../src/core/math-outcome';
import { checkAchievements } from '../../../src/core/progression';
import { invCount } from '../../../src/core/economy';
import type { FactItemId, ItemProgress, MathOutcome, SaveState } from '../../../src/core/types';
import { DAY, NOW } from './fixtures';
import { CAT, mathState } from './math-fixtures';

/** f-10x10 joins the catalog with M-TABLE; the core tests use the fixture plus that anchor. */
const CAT45 = { ...CAT, items: [...CAT.items, { kind: 'math-fact' as const, id: 'f-10x10' as FactItemId, a: 10, b: 10, group: 'A' as const }] };

const P = (extra: Partial<ItemProgress> = {}): ItemProgress =>
  ({ level: 2, box: 1, due: NOW + DAY, streak: 0, seen: 4, correct: 4, wrong: 0, lastSeen: NOW, ...extra });

const rowFacts = (r: number): FactItemId[] => {
  const out: FactItemId[] = [];
  for (let c = 2; c <= 10; c++) out.push(cellFact(r, c)!);
  return out;
};
const ALL_FACTS: FactItemId[] = [...new Set(Array.from({ length: 9 }, (_, i) => rowFacts(i + 2)).flat())];

function learnRow(s: SaveState, r: number, extra: Partial<ItemProgress> = {}): void {
  for (const f of rowFacts(r)) s.progress[f] = P(extra);
}

function fresh(): SaveState {
  const s = mathState();
  giveFoundation(s);
  return s;
}

function factOutcome(id: FactItemId, correct: boolean, variant?: 'recovery'): MathOutcome {
  const [a, b] = id.slice(2).split('x').map(Number) as [number, number];
  return {
    spec: { itemId: id, step: 'fact-type', seed: 1, game: 'fact', timerKey: 'fact', a, b, form: 'type', product: a * b, answer: a * b, ...(variant ? { variant } : {}) },
    correct, timeMs: 6_000, timedOut: false, wrongEntries: correct ? 0 : 1, revealed: false, helpUsed: false, replayed: false,
  } as MathOutcome;
}

describe('tierOf: the cell look from ItemProgress', () => {
  it('0 unseen, 1 seen but not learned, 2 learned, 3 box ≥ 2, 4 box ≥ 4', () => {
    expect(tierOf(undefined)).toBe(0);
    expect(tierOf(P({ seen: 0, correct: 0, level: 0, box: 0 }))).toBe(0);
    expect(tierOf(P({ level: 0, box: 1, seen: 1, correct: 1 }))).toBe(1);
    expect(tierOf(P({ level: 1, box: 0, seen: 3, correct: 0, wrong: 3 }))).toBe(1);
    expect(tierOf(P({ level: 2, box: 0 }))).toBe(2);
    expect(tierOf(P({ level: 2, box: 1 }))).toBe(2);
    expect(tierOf(P({ level: 2, box: 2 }))).toBe(3);
    expect(tierOf(P({ level: 2, box: 3 }))).toBe(3);
    expect(tierOf(P({ level: 2, box: 4 }))).toBe(4);
    expect(tierOf(P({ level: 2, box: 5 }))).toBe(4);
  });

  it('a high box on a fact that is not learned is still a shard (boxes alone never make a block)', () => {
    expect(tierOf(P({ level: 1, box: 4 }))).toBe(1);
  });
});

describe('syncBestTiers', () => {
  it('lifts bestTier from progress and reports new stones and upgrades', () => {
    const s = fresh();
    s.progress['f-3x7'] = P();
    s.progress['f-2x2'] = P({ level: 0, seen: 1, correct: 1 });
    let r = syncBestTiers(s, CAT45);
    expect(r.newStone).toEqual(['f-3x7']);
    expect(r.upgraded).toEqual([]);
    expect(s.table.bestTier['f-3x7']).toBe(2);
    expect(s.table.bestTier['f-2x2']).toBe(1);
    s.progress['f-3x7'] = P({ box: 2 });
    r = syncBestTiers(s, CAT45);
    expect(r).toEqual({ newStone: [], upgraded: ['f-3x7'] });
    expect(s.table.bestTier['f-3x7']).toBe(3);
    expect(syncBestTiers(s, CAT45)).toEqual({ newStone: [], upgraded: [] });
  });

  it('a fact going straight from unseen to iron counts as a new stone, not an upgrade', () => {
    const s = fresh();
    s.progress['f-4x6'] = P({ box: 3 });
    expect(syncBestTiers(s, CAT45)).toEqual({ newStone: ['f-4x6'], upgraded: [] });
  });

  it('never lowers bestTier: a miss demotes the fact, the tier stays and the cell cracks', () => {
    const s = fresh();
    s.progress['f-6x7'] = P({ box: 4 });
    syncBestTiers(s, CAT45);
    expect(s.table.bestTier['f-6x7']).toBe(4);
    recordMathExercise(s, factOutcome('f-6x7', false), NOW + DAY, { context: 'mining' });
    expect(s.progress['f-6x7']!.level).toBe(1);
    syncBestTiers(s, CAT45);
    expect(s.table.bestTier['f-6x7']).toBe(4);
    const v = tableView(s, CAT45);
    const cell = v.cells.find((c) => c.r === 6 && c.c === 7)!;
    expect(cell.tier).toBe(4);
    expect(cell.cracked).toBe(true);
    expect(v.cracked).toEqual(['f-6x7']);
  });

  it('only writes table fact ids (no level items, nothing outside 2..10)', () => {
    const s = fresh();
    s.progress['m-add.1'] = P();
    for (const f of ALL_FACTS) s.progress[f] = P();
    syncBestTiers(s, CAT45);
    expect(Object.keys(s.table.bestTier).sort()).toEqual([...ALL_FACTS].sort());
    expect(Object.keys(s.table.bestTier)).toHaveLength(45);
  });
});

describe('cracks and their repair', () => {
  it('two correct answers outside recovery seal the crack', () => {
    const s = fresh();
    s.progress['f-4x8'] = P();
    syncBestTiers(s, CAT45);
    recordMathExercise(s, factOutcome('f-4x8', false), NOW, { context: 'mining' });
    expect(tableView(s, CAT45).cracked).toEqual(['f-4x8']);
    recordMathExercise(s, factOutcome('f-4x8', true), NOW + 60_000, { context: 'mining' });
    expect(tableView(s, CAT45).cracked).toEqual(['f-4x8']);
    recordMathExercise(s, factOutcome('f-4x8', true), NOW + 120_000, { context: 'mining' });
    expect(tableView(s, CAT45).cracked).toEqual([]);
  });

  it('the recovery apple never changes a cell', () => {
    const s = fresh();
    s.progress['f-4x8'] = P();
    s.progress['f-5x5'] = P({ level: 0, seen: 0, correct: 0, box: 0 });
    syncBestTiers(s, CAT45);
    recordMathExercise(s, factOutcome('f-4x8', false), NOW, { context: 'mining' });
    const before = JSON.stringify(tableView(s, CAT45));
    for (let i = 0; i < 6; i++) {
      recordMathExercise(s, factOutcome('f-4x8', true, 'recovery'), NOW + i * 60_000, { context: 'recovery' });
      recordMathExercise(s, factOutcome('f-5x5', true), NOW + i * 60_000, { context: 'recovery' });
    }
    syncBestTiers(s, CAT45);
    expect(JSON.stringify(tableView(s, CAT45))).toBe(before);
  });

  it('drilling one fact on one day reaches stone but never iron or gold', () => {
    const s = fresh();
    for (let i = 0; i < 30; i++) recordMathExercise(s, factOutcome('f-7x8', true), NOW + i * 60_000, { context: 'mining' });
    syncBestTiers(s, CAT45);
    expect(s.table.bestTier['f-7x8']).toBe(2);
  });
});

describe('tableView', () => {
  it('maps all 100 cells row-major, mirror twins share fact and tier', () => {
    const s = fresh();
    s.progress['f-3x7'] = P({ box: 2 });
    s.progress['f-10x4'] = P({ box: 4 });
    syncBestTiers(s, CAT45);
    const v = tableView(s, CAT45);
    expect(v.cells).toHaveLength(100);
    for (let r = 1; r <= 10; r++) {
      for (let c = 1; c <= 10; c++) {
        const cell = v.cells[(r - 1) * 10 + (c - 1)]!;
        expect([cell.r, cell.c]).toEqual([r, c]);
        expect(cell.factId).toBe(cellFact(r, c));
        const twin = v.cells[(c - 1) * 10 + (r - 1)]!;
        expect(twin.factId).toBe(cell.factId);
        expect(twin.tier).toBe(cell.tier);
        expect(twin.cracked).toBe(cell.cracked);
      }
    }
    expect(v.cells.find((c) => c.r === 7 && c.c === 3)!.tier).toBe(3);
    expect(v.cells.find((c) => c.r === 4 && c.c === 10)!.tier).toBe(4);
    expect(v.cells.find((c) => c.r === 5 && c.c === 6)!.tier).toBe(0);
  });

  it('counts cells by tier (the foundation is stone) and lit = cells ≥ stone', () => {
    const s = fresh();
    s.progress['f-3x7'] = P();          // 2 cells stone
    s.progress['f-5x5'] = P({ box: 2 }); // 1 cell iron (the diagonal)
    s.progress['f-2x8'] = P({ box: 4 }); // 2 cells gold
    s.progress['f-6x9'] = P({ level: 1, seen: 1, correct: 1 }); // shard: not lit
    syncBestTiers(s, CAT45);
    const v = tableView(s, CAT45);
    expect(v.counts).toEqual({ stone: 19 + 2, iron: 1, gold: 2 });
    expect(v.lit).toBe(19 + 2 + 1 + 2);
  });

  it('before the foundation, row 1 and column 1 are dark sockets', () => {
    const s = mathState();
    const v = tableView(s, CAT45);
    expect(v.lit).toBe(0);
    expect(v.cells.filter((c) => c.factId === null).every((c) => c.tier === 0)).toBe(true);
    expect(v.rowsCrafted).toEqual([]);
    expect(v.readyRows).toEqual([]);
  });

  it('works from progress alone (before the first sync, as right after the v2 migration)', () => {
    const s = fresh();
    s.progress['f-3x7'] = P();
    const v = tableView(s, CAT45);
    expect(v.cells.find((c) => c.r === 3 && c.c === 7)!.tier).toBe(2);
    expect(v.cells.find((c) => c.r === 3 && c.c === 7)!.fresh).toBe(true);
  });

  it('the fly-in: fresh while bestTier is above shownTier, cleared by markTableSeen', () => {
    const s = fresh();
    s.progress['f-3x7'] = P();
    syncBestTiers(s, CAT45);
    expect(tableView(s, CAT45).cells.filter((c) => c.fresh).map((c) => [c.r, c.c])).toEqual([[3, 7], [7, 3]]);
    markTableSeen(s);
    expect(s.table.shownTier['f-3x7']).toBe(2);
    expect(tableView(s, CAT45).cells.some((c) => c.fresh)).toBe(false);
    s.progress['f-3x7'] = P({ box: 2 });
    syncBestTiers(s, CAT45);
    expect(tableView(s, CAT45).cells.filter((c) => c.fresh)).toHaveLength(2);
  });

  it('the foundation turns iron and gold with the whole table, and gold means all 100 cells gold', () => {
    const s = fresh();
    for (const f of ALL_FACTS) s.progress[f] = P({ box: 2 });
    syncBestTiers(s, CAT45);
    let v = tableView(s, CAT45);
    expect(v.counts).toEqual({ stone: 0, iron: 100, gold: 0 });
    expect(v.gold).toBe(false);
    for (const f of ALL_FACTS) s.progress[f] = P({ box: 4 });
    syncBestTiers(s, CAT45);
    v = tableView(s, CAT45);
    expect(v.counts.gold).toBe(100);
    expect(v.gold).toBe(true);
    expect(checkAchievements(s, NOW)).toContain('table-gold');
  });
});

describe('the foundation', () => {
  it('gives the 19 cells and row 1 once', () => {
    const s = mathState();
    expect(giveFoundation(s)).toBe(true);
    expect(s.table.foundationGiven).toBe(true);
    expect(s.table.rowsCrafted).toEqual([1]);
    expect(giveFoundation(s)).toBe(false);
    expect(s.table.rowsCrafted).toEqual([1]);
    const v = tableView(s, CAT45);
    expect(v.lit).toBe(19);
    expect(v.cells.filter((c) => c.factId === null)).toHaveLength(19);
    expect(v.rowsCrafted).toEqual([1]);
    // row 1 crafted is not the first-row achievement (that is a real row)
    expect(checkAchievements(s, NOW)).not.toContain('table-first-row');
  });
});

describe('row readiness and the row challenge', () => {
  it('a row is ready when its 9 facts are learned and none is cracked', () => {
    const s = fresh();
    learnRow(s, 5);
    s.progress['f-5x9'] = P({ level: 1 });
    expect(tableView(s, CAT45).readyRows).toEqual([]);
    expect(rowChallengeReq(s, 5, 1, 'plain')).toBeNull();
    s.progress['f-5x9'] = P();
    expect(tableView(s, CAT45).readyRows).toEqual([5]);
    // learning row 5 also fills column 5 of rows 2, 3, ...; row 2 needs its own facts
    expect(tableView(s, CAT45).readyRows).not.toContain(2);
  });

  it('a cracked cell blocks a fresh row', () => {
    const s = fresh();
    learnRow(s, 5);
    syncBestTiers(s, CAT45);
    s.progress['f-5x7'] = P({ level: 1 });
    expect(tableView(s, CAT45).readyRows).toEqual([]);
    expect(rowChallengeReq(s, 5, 1, 'plain')).toBeNull();
  });

  it('needs the foundation; row 1 and crafted rows are never offered', () => {
    const s = mathState();
    learnRow(s, 5);
    expect(rowChallengeReq(s, 5, 1, 'plain')).toBeNull();
    giveFoundation(s);
    expect(rowChallengeReq(s, 1, 1, 'plain')).toBeNull();
    expect(rowChallengeReq(s, 5, 1, 'plain')).not.toBeNull();
  });

  it('the request: one row, columns 1..10, 3 blanks of 3 different facts in that row, weakest first', () => {
    const s = fresh();
    learnRow(s, 7, { box: 3, correct: 10, seen: 10 });
    s.progress['f-7x8'] = P({ box: 1, correct: 4, seen: 6, wrong: 2 });
    s.progress['f-6x7'] = P({ box: 1, correct: 4, seen: 5, wrong: 1 });
    s.progress['f-7x9'] = P({ box: 2 });
    const req = rowChallengeReq(s, 7, 42, 'guided')!;
    expect(req.form).toBe('row');
    expect(req.rows).toEqual([7]);
    expect(req.cols).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(req.seed).toBe(42);
    expect(req.step).toBe('guided');
    expect(req.blanks).toHaveLength(TABLE.rowBlanks);
    expect(req.blanks.every(([r, c]) => r === 7 && c >= 2 && c <= 10)).toBe(true);
    expect(new Set(req.blanks.map(([r, c]) => cellFact(r, c))).size).toBe(3);
    expect(req.blanks.map(([r, c]) => cellFact(r, c)).sort()).toEqual(['f-6x7', 'f-7x8', 'f-7x9']);
  });

  it('is deterministic per seed, and different seeds break ties differently', () => {
    const s = fresh();
    learnRow(s, 4);
    const a = rowChallengeReq(s, 4, 7, 'plain');
    expect(rowChallengeReq(s, 4, 7, 'plain')).toEqual(a);
    const sets = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) sets.add(JSON.stringify(rowChallengeReq(s, 4, seed, 'plain')!.blanks));
    expect(sets.size).toBeGreaterThan(5);
  });

  it('row 10 uses the anchors f-10xN and the cell f-10x10', () => {
    const s = fresh();
    learnRow(s, 10);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      for (const [r, c] of rowChallengeReq(s, 10, seed, 'plain')!.blanks) seen.add(cellFact(r, c)!);
    }
    expect([...seen].every((f) => f.startsWith('f-10x'))).toBe(true);
    expect(seen.has('f-10x10')).toBe(true);
  });

  it('pass at 2 of 3: the row is crafted, 10 number lamps and 1 emerald, the first-row achievement', () => {
    const s = fresh();
    learnRow(s, 5);
    const lamps = invCount(s, 'number-lamp');
    const em = invCount(s, 'emerald');
    const r = settleRowChallenge(s, 5, [true, false, true]);
    expect(r).toEqual({ passed: true, retry: null, reward: { 'number-lamp': 10, emerald: 1 } });
    expect(invCount(s, 'number-lamp')).toBe(lamps + 10);
    expect(invCount(s, 'emerald')).toBe(em + 1);
    expect(s.table.rowsCrafted).toEqual([1, 5]);
    expect(tableView(s, CAT45).readyRows).toEqual([]);
    expect(checkAchievements(s, NOW)).toContain('table-first-row');
    // settling a crafted row again pays nothing
    expect(settleRowChallenge(s, 5, [true, true, true])).toEqual({ passed: true, retry: null, reward: {} });
    expect(invCount(s, 'emerald')).toBe(em + 1);
    expect(s.table.rowsCrafted).toEqual([1, 5]);
  });

  it('rowsCrafted stays sorted and unique', () => {
    const s = fresh();
    for (const r of [9, 3, 6]) { learnRow(s, r); settleRowChallenge(s, r, [true, true, true]); }
    expect(s.table.rowsCrafted).toEqual([1, 3, 6, 9]);
  });

  it('a fail allows one retry now (cracks from the misses allowed), the second fail makes the row wait', () => {
    const s = fresh();
    learnRow(s, 5);
    syncBestTiers(s, CAT45);
    const req = rowChallengeReq(s, 5, 3, 'plain')!;
    // the child misses two blanks and gets one: each is recorded as practice, so the two misses crack
    req.blanks.forEach(([r, c], i) => recordMathExercise(s, factOutcome(cellFact(r, c)!, i === 2), NOW + 1_000, { context: 'crafting' }));
    expect(settleRowChallenge(s, 5, [false, false, true])).toEqual({ passed: false, retry: 'now', reward: {} });
    expect(s.table.rowFails[5]).toBe(1);
    const again = rowChallengeReq(s, 5, 4, 'plain');
    expect(again).not.toBeNull();
    // new facts: none of the cracked ones, none of the first challenge's blanks
    const firstFacts = new Set(req.blanks.map(([r, c]) => cellFact(r, c)));
    expect(again!.blanks.some(([r, c]) => firstFacts.has(cellFact(r, c)))).toBe(false);
    expect(tableView(s, CAT45).readyRows).toEqual([5]);
    expect(settleRowChallenge(s, 5, [true, false, false])).toEqual({ passed: false, retry: 'next-round', reward: {} });
    expect(s.table.rowFails[5]).toBe(2);
    expect(rowChallengeReq(s, 5, 5, 'plain')).toBeNull();
    expect(tableView(s, CAT45).readyRows).toEqual([]);
    // settling while it waits changes nothing
    expect(settleRowChallenge(s, 5, [true, true, true])).toEqual({ passed: false, retry: 'next-round', reward: {} });
    expect(s.table.rowsCrafted).toEqual([1]);
  });

  it('the wait survives a reload (rowFails is in the save) and a finished mining round clears it', () => {
    const s = fresh();
    learnRow(s, 2);
    settleRowChallenge(s, 2, [false, false, false]);
    settleRowChallenge(s, 2, [false, true, false]);
    const reloaded: SaveState = JSON.parse(JSON.stringify(s));
    expect(rowChallengeReq(reloaded, 2, 9, 'plain')).toBeNull();
    onMathRoundDone(reloaded);
    expect(reloaded.table.rowFails).toEqual({});
    expect(rowChallengeReq(reloaded, 2, 9, 'plain')).not.toBeNull();
    expect(settleRowChallenge(reloaded, 2, [true, true, false]).passed).toBe(true);
    expect(reloaded.table.rowFails[2]).toBeUndefined();
  });

  it('after a cleared wait, a row with cracks needs its repairs first', () => {
    const s = fresh();
    learnRow(s, 2);
    syncBestTiers(s, CAT45);
    s.progress['f-2x3'] = P({ level: 1 });
    settleRowChallenge(s, 2, [false, false, false]);
    expect(rowChallengeReq(s, 2, 1, 'plain')).not.toBeNull();
    onMathRoundDone(s);
    expect(rowChallengeReq(s, 2, 1, 'plain')).toBeNull();
  });

  it('a retry with too few sound facts fills up with cracked ones (always 3 blanks)', () => {
    const s = fresh();
    learnRow(s, 3);
    syncBestTiers(s, CAT45);
    for (const f of rowFacts(3).slice(0, 8)) s.progress[f] = P({ level: 1 });
    settleRowChallenge(s, 3, [false, false, true]);
    const req = rowChallengeReq(s, 3, 1, 'plain')!;
    expect(req.blanks).toHaveLength(3);
    expect(req.blanks.map(([r, c]) => cellFact(r, c))).toContain(rowFacts(3)[8]);
  });
});

describe('the final window', () => {
  function allRows(s: SaveState): void {
    for (const f of ALL_FACTS) s.progress[f] = P();
    for (let r = 2; r <= 10; r++) settleRowChallenge(s, r, [true, true, true]);
  }

  it('is ready only when all 10 rows are crafted', () => {
    const s = fresh();
    for (const f of ALL_FACTS) s.progress[f] = P();
    for (let r = 2; r <= 9; r++) settleRowChallenge(s, r, [true, true, true]);
    expect(tableView(s, CAT45).windowReady).toBe(false);
    expect(windowChallengeReq(s, 1, 'plain')).toBeNull();
    settleRowChallenge(s, 10, [true, true, true]);
    expect(tableView(s, CAT45).windowReady).toBe(true);
  });

  it('the request: 3 × 3 window from rows and columns 2..10, 4 blanks of different facts inside it', () => {
    const s = fresh();
    allRows(s);
    for (let seed = 1; seed <= 300; seed++) {
      const req = windowChallengeReq(s, seed, 'solo')!;
      expect(req.form).toBe('window');
      expect(req.rows).toHaveLength(3);
      expect(req.cols).toHaveLength(3);
      expect(new Set(req.rows).size).toBe(3);
      expect(new Set(req.cols).size).toBe(3);
      expect([...req.rows, ...req.cols].every((x) => x >= 2 && x <= 10)).toBe(true);
      expect(req.rows).toEqual([...req.rows].sort((a, b) => a - b));
      expect(req.blanks).toHaveLength(TABLE.windowBlanks);
      for (const [r, c] of req.blanks) {
        expect(req.rows).toContain(r);
        expect(req.cols).toContain(c);
      }
      expect(new Set(req.blanks.map(([r, c]) => cellFact(r, c))).size).toBe(4);
      expect(req.step).toBe('solo');
    }
    expect(windowChallengeReq(s, 5, 'plain')).toEqual(windowChallengeReq(s, 5, 'plain'));
  });

  it('rows are mixed across seeds (not always the same window)', () => {
    const s = fresh();
    allRows(s);
    const rows = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) rows.add(windowChallengeReq(s, seed, 'plain')!.rows.join());
    expect(rows.size).toBeGreaterThan(20);
  });

  it('pass at 3 of 4: the wall, table-master, +3 emeralds, table-complete; once only', () => {
    const s = fresh();
    allRows(s);
    const em = invCount(s, 'emerald');
    expect(settleWindowChallenge(s, [true, false, true, false])).toEqual({ passed: false, skin: null });
    expect(s.table.complete).toBe(false);
    expect(invCount(s, 'emerald')).toBe(em);
    expect(settleWindowChallenge(s, [true, false, true, true])).toEqual({ passed: true, skin: 'table-master' });
    expect(s.table.complete).toBe(true);
    expect(s.skins).toContain('table-master');
    expect(invCount(s, 'emerald')).toBe(em + 3);
    expect(checkAchievements(s, NOW)).toContain('table-complete');
    const v = tableView(s, CAT45);
    expect(v.complete).toBe(true);
    expect(v.windowReady).toBe(false);
    expect(windowChallengeReq(s, 1, 'plain')).toBeNull();
    expect(settleWindowChallenge(s, [true, true, true, true])).toEqual({ passed: true, skin: null });
    expect(invCount(s, 'emerald')).toBe(em + 3);
    expect(s.skins.filter((k) => k === 'table-master')).toHaveLength(1);
  });

  it('a window settle before all rows are crafted does nothing', () => {
    const s = fresh();
    expect(settleWindowChallenge(s, [true, true, true, true])).toEqual({ passed: false, skin: null });
    expect(s.table.complete).toBe(false);
  });
});

describe('the row ride', () => {
  it('needed facts (unlearned, cracked) come first and twice, then due, then weakest; steps follow progress', () => {
    const s = fresh();
    learnRow(s, 6, { box: 3, due: NOW + 3 * DAY });
    s.progress['f-6x9'] = P({ box: 3, due: NOW - 1 });               // due
    s.progress['f-6x8'] = P({ box: 1, due: NOW + DAY, correct: 2, seen: 5, wrong: 3 }); // weakest learned
    delete s.progress['f-2x6'];                                       // unseen
    s.progress['f-3x6'] = P({ level: 1, box: 0 });                    // cracked (best stone)
    syncBestTiers(s, CAT45);
    s.table.bestTier['f-3x6'] = 2;
    const refs = rowRidePlan(s, CAT45, 6, NOW, 11);
    expect(refs).toHaveLength(TABLE.rideSize);
    const ids = refs.map((r) => r.itemId);
    // the cracked fact is nearer to a block than the unseen one, so it leads: A B due A B weakest
    expect(ids).toEqual(['f-3x6', 'f-2x6', 'f-6x9', 'f-3x6', 'f-2x6', 'f-6x8']);
    expect(ids.every((id) => rowFacts(6).includes(id as FactItemId))).toBe(true);
    expect(refs.find((r) => r.itemId === 'f-2x6')!.step).toBe('fact-choose');
    expect(refs.find((r) => r.itemId === 'f-3x6')!.step).toBe('fact-type');
    expect(refs.find((r) => r.itemId === 'f-6x9')!.step).toBe('fact-missing');
    expect(refs.every((r) => r.variant === undefined)).toBe(true);
    expect(new Set(refs.map((r) => r.seed)).size).toBe(6);
    expect(rowRidePlan(s, CAT45, 6, NOW, 11)).toEqual(refs);
  });

  it('at most 3 needed facts repeat (A B C A B C); a sound row gives 6 different facts', () => {
    const s = fresh();
    let ids = rowRidePlan(s, CAT45, 7, NOW, 3).map((r) => r.itemId);
    expect(ids).toHaveLength(6);
    expect(new Set(ids).size).toBe(3);
    expect(ids.slice(3)).toEqual(ids.slice(0, 3));
    learnRow(s, 7);
    ids = rowRidePlan(s, CAT45, 7, NOW, 3).map((r) => r.itemId);
    expect(new Set(ids).size).toBe(6);
    s.progress['f-7x8'] = P({ level: 0, seen: 1, correct: 0, wrong: 1 });
    ids = rowRidePlan(s, CAT45, 7, NOW, 3).map((r) => r.itemId);
    expect(ids[0]).toBe('f-7x8');
    expect(ids[3]).toBe('f-7x8');
    expect(new Set(ids).size).toBe(5);
  });

  it('a ride never repeats a fact back to back', () => {
    const s = fresh();
    for (let seed = 1; seed <= 50; seed++) {
      for (let row = 2; row <= 10; row++) {
        const ids = rowRidePlan(s, CAT45, row, NOW, seed).map((r) => r.itemId);
        for (let i = 1; i < ids.length; i++) expect(ids[i]).not.toBe(ids[i - 1]);
      }
      // vary the row's state between seeds
      s.progress[cellFact(2 + (seed % 9), 2 + ((seed * 7) % 9))!] = P();
    }
  });

  it('row 1 has no facts to ride; facts missing from the catalog are skipped', () => {
    const s = fresh();
    expect(rowRidePlan(s, CAT45, 1, NOW, 1)).toEqual([]);
    learnRow(s, 10);
    const ids = rowRidePlan(s, CAT, 10, NOW, 1).map((r) => r.itemId);
    expect(ids).toHaveLength(6);
    expect(ids).not.toContain('f-10x10');
    expect(rowRidePlan(s, CAT45, 10, NOW, 1).map((r) => r.itemId)).toContain('f-10x10');
  });

  it('material drops on the first 3 rides of each local day only', () => {
    const s = fresh();
    const morning = new Date(2026, 11, 23, 8, 0).getTime();
    for (let i = 0; i < TABLE.rideDropsPerDay; i++) {
      expect(rideDropsAllowed(s, morning + i * 60_000)).toBe(true);
      noteRide(s, morning + i * 60_000);
    }
    expect(rideDropsAllowed(s, morning + 10 * 60_000)).toBe(false);
    noteRide(s, morning + 11 * 60_000);
    expect(rideDropsAllowed(s, new Date(2026, 11, 23, 23, 59).getTime())).toBe(false);
    expect(s.table.ridesToday).toBe(4);
    // a new local day (just after midnight) resets the count
    const next = new Date(2026, 11, 24, 0, 1).getTime();
    expect(rideDropsAllowed(s, next)).toBe(true);
    noteRide(s, next);
    expect(s.table.rideDay).toBe('2026-12-24');
    expect(s.table.ridesToday).toBe(1);
  });
});

describe('the ride cap stays soft', () => {
  it('ridesLeftToday counts down from the daily cap and resets on a new local day', () => {
    const s = fresh();
    const morning = new Date(2026, 11, 23, 8, 0).getTime();
    expect(ridesLeftToday(s, morning)).toBe(TABLE.rideDropsPerDay);
    for (let i = 1; i <= TABLE.rideDropsPerDay + 1; i++) {
      noteRide(s, morning + i * 60_000);
      expect(ridesLeftToday(s, morning + i * 60_000)).toBe(Math.max(0, TABLE.rideDropsPerDay - i));
    }
    expect(ridesLeftToday(s, new Date(2026, 11, 24, 0, 1).getTime())).toBe(TABLE.rideDropsPerDay);
  });

  it('a capped ride with a right answer still pays one stone unit, a ride with none pays nothing', () => {
    expect(cappedRideDrops(6)).toEqual([{ id: 'stone', count: TABLE.cappedRideStone }]);
    expect(cappedRideDrops(1)).toEqual([{ id: 'stone', count: 1 }]);
    expect(cappedRideDrops(0)).toEqual([]);
  });
});

describe('the closest row (goal chip and the round tie-break)', () => {
  it('is the unfinished row missing the fewest cells, with the facts it still needs', () => {
    const s = fresh();
    learnRow(s, 4);
    s.progress['f-4x7'] = P({ level: 1 });
    delete s.progress['f-4x9'];
    learnRow(s, 8);
    for (const f of rowFacts(8).slice(4)) delete s.progress[f];
    // row 4 needs 2 (a shard and an unseen fact), row 8 needs 5
    expect(closestRow(s, CAT45)).toEqual({ row: 4, missing: 2 });
    expect(closestRowFacts(s, CAT45).sort()).toEqual(['f-4x7', 'f-4x9']);
  });

  it('a cracked cell counts as missing; mirror cells count in every row they sit in', () => {
    const s = fresh();
    learnRow(s, 9);
    syncBestTiers(s, CAT45);
    s.progress['f-3x9'] = P({ level: 1 });
    expect(closestRow(s, CAT45)).toEqual({ row: 9, missing: 1 });
    expect(closestRowFacts(s, CAT45)).toEqual(['f-3x9']);
  });

  it('ties go to the easy rows first (2, 5, 10, then 3, 4, then 6..9)', () => {
    const s = fresh();
    expect(closestRow(s, CAT45)).toEqual({ row: 2, missing: 9 });
    learnRow(s, 2);
    settleRowChallenge(s, 2, [true, true, true]);
    // learning row 2 filled column 2 of every row: rows 3..10 each miss 8
    expect(closestRow(s, CAT45)).toEqual({ row: 5, missing: 8 });
  });

  it('prefers a row that still needs blocks over a ready one; a ready row is reported only when nothing else is left', () => {
    const s = fresh();
    learnRow(s, 5);
    s.progress['f-3x7'] = P();
    const c = closestRow(s, CAT45)!;
    expect(c.missing).toBeGreaterThan(0);
    expect(c.row).not.toBe(5);
    for (const f of ALL_FACTS) s.progress[f] = P();
    for (let r = 2; r <= 9; r++) settleRowChallenge(s, r, [true, true, true]);
    expect(closestRow(s, CAT45)).toEqual({ row: 10, missing: 0 });
    expect(closestRowFacts(s, CAT45)).toEqual([]);
    settleRowChallenge(s, 10, [true, true, true]);
    expect(closestRow(s, CAT45)).toBeNull();
    expect(closestRowFacts(s, CAT45)).toEqual([]);
  });

  it('closestRowFacts skips facts that are not in the catalog', () => {
    const s = fresh();
    for (const f of rowFacts(10)) if (f !== 'f-10x10') s.progress[f] = P();
    for (let r = 2; r <= 9; r++) { learnRow(s, r); }
    for (const f of ALL_FACTS) if (f !== 'f-10x10') s.progress[f] = P();
    expect(closestRowFacts(s, CAT45)).toEqual(['f-10x10']);
    expect(closestRowFacts(s, CAT)).toEqual([]);
  });
});
