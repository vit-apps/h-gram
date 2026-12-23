/**
 * Math phase 2 gates (task C-GATES; math-phase2-gameplay §3.2–§3.3): the diamond-pickaxe jump challenge and the
 * awakened boss. The catalog is inline (math-fixtures, plus a "grown" phase-2 copy), never src/math.
 */
import { describe, expect, it } from 'vitest';
import {
  JUMP, REMATCH, jumpAvailable, jumpLevels, newLevels, refreshAwakened, rematchPlan, rematchReady, settleJump, startJump,
  winRematch,
} from '../../../src/core/math-gates';
import { MATH_BOSS, mathBossProgress, mathBossReady } from '../../../src/core/math-progression';
import { islandOf, switchIsland } from '../../../src/core/islands';
import { createRng } from '../../../src/core/rng';
import { todayKey } from '../../../src/core/state';
import type {
  MathBiomeDef, MathBiomeId, MathCatalog, MathExerciseRef, MathLevelId, MathLevelItem, MathSkill, SaveState,
} from '../../../src/core/types';
import { DAY, MIN, NOW, WORLD } from './fixtures';
import { BIOMES, CAT, factsOf, learn, levelIds, mathState } from './math-fixtures';

// ───────────── a grown (phase-2) catalog: valley and towers gain levels (plan §A.6) ─────────────

const GROWN: Partial<Record<MathBiomeId, MathLevelId[]>> = {
  valley: ['add.7', 'sub.7', 'add.8', 'sub.8'],
  towers: ['mul.5', 'round.1', 'round.2', 'round.3', 'mul.6', 'round.4'],
};

function grownCatalog(): MathCatalog {
  const biomes: MathBiomeDef[] = BIOMES.map((b) => ({ ...b, levels: [...b.levels, ...(GROWN[b.id] ?? [])] }));
  const extra: MathLevelItem[] = [];
  for (const b of biomes) {
    for (const level of GROWN[b.id] ?? []) {
      const [skill, n] = level.split('.') as [MathSkill, string];
      extra.push({ kind: 'math-level', id: `m-${level}`, skill, level, biome: b.id, order: Number(n) - 1 });
    }
  }
  return { items: [...CAT.items, ...extra], biomes };
}
const CAT2 = grownCatalog();
const ids = (levels: readonly string[]) => levels.map((l) => `m-${l}`);

/** Math island with quarry, canyon, valley beaten; towers and wells open; current = `cur`. */
function afterValley(cur: MathBiomeId = 'towers'): SaveState {
  const s = mathState();
  s.biomes.unlocked = ['quarry', 'canyon', 'valley', 'towers', 'wells'];
  s.biomes.bossesBeaten = ['quarry', 'canyon', 'valley'];
  s.biomes.current = cur;
  return s;
}

const rounds = (s: SaveState) => islandOf(s, 'math')!.explore;
const levelOf = (r: MathExerciseRef) => r.itemId.slice(2) as MathLevelId;

// ───────────── the jump challenge ─────────────

describe('JUMP / REMATCH numbers', () => {
  it('5 exercises, pass at 4; rematch ≥ 3 from the new levels, +2 emeralds and an apple', () => {
    expect(JUMP.size).toBe(5);
    expect(JUMP.passAt).toBe(4);
    expect(REMATCH.fromNew).toBe(3);
    expect(REMATCH.reward).toEqual({ emerald: 2, apple: 1 });
  });
});

describe('jumpLevels: the biome hardest levels', () => {
  it('takes the top of each skill in turn (towers grown: mul.6 and round.4 first)', () => {
    const lv = jumpLevels(CAT2, 'towers');
    expect(lv).toHaveLength(5);
    expect(new Set(lv).size).toBe(5);
    expect(lv).toEqual(expect.arrayContaining(['round.4', 'mul.6', 'round.3', 'mul.5']));
    // easy → hard, in the biome list order
    const pos = lv.map((l) => CAT2.biomes.find((b) => b.id === 'towers')!.levels.indexOf(l));
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
  });

  it('valley grown: both skills, the newest levels', () => {
    expect(jumpLevels(CAT2, 'valley')).toEqual(['sub.6', 'add.7', 'sub.7', 'add.8', 'sub.8']);
  });

  it('a biome with fewer than 5 levels repeats its hardest ones (quarry: 4 levels)', () => {
    const lv = jumpLevels(CAT, 'quarry');
    expect(lv).toHaveLength(5);
    expect(new Set(lv)).toEqual(new Set(['add.1', 'add.2', 'add.3', 'add.4']));
    expect(lv.filter((l) => l === 'add.4')).toHaveLength(2);
  });

  it('a biome without level items in the catalog has none', () => {
    expect(jumpLevels(CAT, 'farm')).toEqual([]);
  });
});

describe('jumpAvailable', () => {
  it('on an unlocked, unbeaten, not boss-ready biome', () => {
    const s = afterValley();
    expect(jumpAvailable(s, CAT, 'towers', NOW)).toBe(true);
    expect(jumpAvailable(s, CAT, 'wells', NOW)).toBe(true);
  });

  it('works for a biome that is not the current one', () => {
    const s = afterValley('wells');
    expect(jumpAvailable(s, CAT, 'towers', NOW)).toBe(true);
  });

  it('never on a locked biome', () => {
    const s = mathState();
    expect(jumpAvailable(s, CAT, 'canyon', NOW)).toBe(false);
  });

  it('never on a beaten biome (that is the rematch)', () => {
    const s = afterValley();
    expect(jumpAvailable(s, CAT, 'valley', NOW)).toBe(false);
    expect(jumpAvailable(s, CAT2, 'valley', NOW)).toBe(false);
  });

  it('never when the biome boss is already ready (nothing to skip)', () => {
    const s = afterValley();
    learn(s, levelIds('towers'));
    expect(jumpAvailable(s, CAT, 'towers', NOW)).toBe(false);
  });

  it('never for a biome without level items (never for facts)', () => {
    const s = afterValley();
    s.biomes.unlocked.push('farm');
    expect(jumpAvailable(s, CAT, 'farm', NOW)).toBe(false);
  });

  it('works from the word island (math parked)', () => {
    const s = afterValley();
    switchIsland(s, 'word', () => structuredClone(WORLD));
    expect(jumpAvailable(s, CAT, 'towers', NOW)).toBe(true);
  });

  it('a math island never visited: quarry only', () => {
    const s = mathState();
    switchIsland(s, 'word', () => structuredClone(WORLD));
    delete s.parked.math;
    expect(jumpAvailable(s, CAT, 'quarry', NOW)).toBe(true);
    expect(jumpAvailable(s, CAT, 'canyon', NOW)).toBe(false);
  });

  it('once per biome per local day: a started try closes it for today, other biomes stay open', () => {
    const s = afterValley();
    startJump(s, CAT, 'towers', createRng(1), NOW);
    expect(jumpAvailable(s, CAT, 'towers', NOW)).toBe(false);
    expect(jumpAvailable(s, CAT, 'towers', NOW + 5 * MIN)).toBe(false);
    expect(jumpAvailable(s, CAT, 'wells', NOW)).toBe(true);
  });
});

describe('startJump', () => {
  it('5 solo refs of the hardest levels, level items only, distinct seeds, deterministic', () => {
    const s = afterValley();
    const refs = startJump(s, CAT2, 'towers', createRng(7), NOW);
    expect(refs).toHaveLength(JUMP.size);
    expect(refs.every((r) => r.step === 'solo')).toBe(true);
    expect(refs.every((r) => r.itemId.startsWith('m-'))).toBe(true);
    expect(refs.map(levelOf)).toEqual(jumpLevels(CAT2, 'towers'));
    expect(new Set(refs.map((r) => r.seed)).size).toBe(5);
    const again = startJump(afterValley(), CAT2, 'towers', createRng(7), NOW);
    expect(again).toEqual(refs);
  });

  it("marks today's try (an abandoned try counts as failed at the current round count)", () => {
    const s = afterValley();
    rounds(s).miningRoundsDone = 7;
    startJump(s, CAT, 'towers', createRng(1), NOW);
    expect(s.mathGates.jump.towers).toEqual({ day: todayKey(NOW), failedAtRound: 7 });
  });

  it('touches no progress', () => {
    const s = afterValley();
    const before = structuredClone(s.progress);
    startJump(s, CAT, 'towers', createRng(1), NOW);
    expect(s.progress).toEqual(before);
  });
});

describe('settleJump: the pass threshold', () => {
  const run = (results: boolean[], cat = CAT2) => {
    const s = afterValley('wells');
    const refs = startJump(s, cat, 'towers', createRng(3), NOW);
    const r = settleJump(s, cat, 'towers', refs, results, NOW + MIN);
    return { s, refs, r };
  };

  it('5/5 passes; every jump level is learned at level 2, box 1', () => {
    const { s, refs, r } = run([true, true, true, true, true]);
    expect(r.passed).toBe(true);
    for (const ref of refs) {
      expect(r.learned).toContain(ref.itemId);
      expect(s.progress[ref.itemId]).toMatchObject({ level: 2, box: 1 });
    }
  });

  it('4/5 passes; the missed level is not in `learned`', () => {
    const { refs, r } = run([true, false, true, true, true]);
    expect(r.passed).toBe(true);
    expect(r.learned).not.toContain(refs[1]!.itemId);
    for (const i of [0, 2, 3, 4]) expect(r.learned).toContain(refs[i]!.itemId);
  });

  it('3/5 fails: nothing is marked', () => {
    const { s, r } = run([true, false, true, false, true]);
    expect(r).toEqual({ passed: false, learned: [] });
    expect(Object.keys(s.progress).filter((k) => k.startsWith('m-'))).toEqual([]);
  });

  it('0/5 fails', () => {
    expect(run([false, false, false, false, false]).r.passed).toBe(false);
  });

  it('missing results count as wrong', () => {
    const { r } = run([true, true, true]);
    expect(r.passed).toBe(false);
  });

  it('extra results beyond the refs are ignored', () => {
    const { r } = run([false, false, true, true, true, true, true]);
    expect(r.passed).toBe(false);
  });
});

describe('settleJump: a pass makes the boss ready', () => {
  it('towers grown (10 levels): the easier untested levels are learned too, the boss is ready', () => {
    const s = afterValley('wells');
    const refs = startJump(s, CAT2, 'towers', createRng(3), NOW);
    const r = settleJump(s, CAT2, 'towers', refs, [true, true, false, true, true], NOW + MIN);
    expect(r.passed).toBe(true);
    // the untested easier levels (mul.1..mul.4, round.1/2 depending on the pick) are in `learned`
    const untested = CAT2.biomes.find((b) => b.id === 'towers')!.levels.filter((l) => !refs.map(levelOf).includes(l));
    expect(untested.length).toBeGreaterThan(0);
    for (const l of untested) expect(r.learned).toContain(`m-${l}`);
    // the jump moves the child to the biome, and its boss is ready
    expect(s.biomes.current).toBe('towers');
    expect(mathBossProgress(s, CAT2).missing).toBe(0);
    expect(mathBossReady(s, CAT2)).toBe(true);
  });

  it('the missed level counts for the boss but is due again at once (box 0)', () => {
    const s = afterValley();
    const refs = startJump(s, CAT2, 'towers', createRng(3), NOW);
    const missed = refs[2]!.itemId;
    // the flow recorded the miss as usual: box 0, due in 10 minutes
    s.progress[missed] = { level: 0, box: 0, due: NOW + 11 * MIN, streak: 0, seen: 1, correct: 0, wrong: 1, lastSeen: NOW + MIN };
    settleJump(s, CAT2, 'towers', refs, [true, true, false, true, true], NOW + MIN);
    const p = s.progress[missed]!;
    expect(p.level).toBeGreaterThanOrEqual(2);
    expect(p.box).toBe(0);
    expect(p.due).toBe(NOW + 11 * MIN);
    expect(p.wrong).toBe(1);
  });

  it('never lowers progress that is already above level 2, box 1', () => {
    const s = afterValley();
    const refs = startJump(s, CAT2, 'towers', createRng(3), NOW);
    const id = refs[4]!.itemId;
    s.progress[id] = { level: 2, box: 3, due: NOW + 4 * DAY, streak: 1, seen: 9, correct: 8, wrong: 1, lastSeen: NOW };
    settleJump(s, CAT2, 'towers', refs, [true, true, true, true, true], NOW + MIN);
    expect(s.progress[id]).toMatchObject({ level: 2, box: 3, due: NOW + 4 * DAY, correct: 8, seen: 9 });
  });

  it('a lifted item has box 1, a due date one day out, and counts as seen', () => {
    const s = afterValley();
    const refs = startJump(s, CAT2, 'towers', createRng(3), NOW);
    settleJump(s, CAT2, 'towers', refs, [true, true, true, true, true], NOW + MIN);
    const p = s.progress['m-mul.1']!;
    expect(p).toMatchObject({ level: 2, box: 1, due: NOW + MIN + DAY });
    expect(p.seen).toBeGreaterThan(0);
    expect(p.correct).toBeGreaterThanOrEqual(MATH_BOSS.minCorrect);
  });

  it('never touches facts (valley keeps its fact gate)', () => {
    const s = mathState();
    s.biomes.unlocked = ['quarry', 'canyon', 'valley'];
    s.biomes.bossesBeaten = ['quarry', 'canyon'];
    s.biomes.current = 'valley';
    const refs = startJump(s, CAT, 'valley', createRng(5), NOW);
    expect(refs.every((r) => r.itemId.startsWith('m-'))).toBe(true);
    settleJump(s, CAT, 'valley', refs, [true, true, true, true, true], NOW + MIN);
    expect(Object.keys(s.progress).some((k) => k.startsWith('f-'))).toBe(false);
    expect(mathBossReady(s, CAT)).toBe(false);
    learn(s, factsOf('C').slice(0, 6).map((f) => f.id));
    expect(mathBossReady(s, CAT)).toBe(true);
  });

  it('after a pass the jump is closed (the boss is ready), even the next day', () => {
    const s = afterValley();
    const refs = startJump(s, CAT2, 'towers', createRng(3), NOW);
    settleJump(s, CAT2, 'towers', refs, [true, true, true, true, true], NOW + MIN);
    expect(s.mathGates.jump.towers).toEqual({ day: todayKey(NOW), failedAtRound: null });
    expect(jumpAvailable(s, CAT2, 'towers', NOW + DAY)).toBe(false);
  });
});

describe('the reopen-after-one-round rule', () => {
  function failedYesterday() {
    const s = afterValley();
    rounds(s).miningRoundsDone = 4;
    const refs = startJump(s, CAT, 'towers', createRng(9), NOW);
    settleJump(s, CAT, 'towers', refs, [true, false, false, true, false], NOW + MIN);
    return s;
  }

  it('a failed try records the round count', () => {
    expect(failedYesterday().mathGates.jump.towers).toEqual({ day: todayKey(NOW), failedAtRound: 4 });
  });

  it('stays closed the same day, even after rounds (once per day)', () => {
    const s = failedYesterday();
    rounds(s).miningRoundsDone = 6;
    expect(jumpAvailable(s, CAT, 'towers', NOW + 2 * MIN)).toBe(false);
  });

  it('the next day it stays closed until one round is finished', () => {
    const s = failedYesterday();
    expect(jumpAvailable(s, CAT, 'towers', NOW + DAY)).toBe(false);
    rounds(s).miningRoundsDone = 5;
    expect(jumpAvailable(s, CAT, 'towers', NOW + DAY)).toBe(true);
  });

  it('the round counter of the math island counts even while parked', () => {
    const s = failedYesterday();
    rounds(s).miningRoundsDone = 5;
    switchIsland(s, 'word', () => structuredClone(WORLD));
    expect(jumpAvailable(s, CAT, 'towers', NOW + DAY)).toBe(true);
  });

  it('an abandoned try (started, never settled) behaves like a failed one', () => {
    const s = afterValley();
    rounds(s).miningRoundsDone = 2;
    startJump(s, CAT, 'towers', createRng(1), NOW);
    expect(jumpAvailable(s, CAT, 'towers', NOW + DAY)).toBe(false);
    rounds(s).miningRoundsDone = 3;
    expect(jumpAvailable(s, CAT, 'towers', NOW + DAY)).toBe(true);
  });

  it('a failed settle moves nothing in the biomes', () => {
    const s = failedYesterday();
    expect(s.biomes.current).toBe('towers');
    const w = afterValley('wells');
    const refs = startJump(w, CAT, 'towers', createRng(9), NOW);
    settleJump(w, CAT, 'towers', refs, [false, false, false, false, false], NOW + MIN);
    expect(w.biomes.current).toBe('wells');
  });
});

// ───────────── the awakened boss ─────────────

/** A v2-style save: valley and towers beaten in phase 1 with every phase-1 level learned. */
function v2Veteran(): SaveState {
  const s = afterValley('wells');
  s.biomes.bossesBeaten.push('towers');
  s.skins.push('rail-rider', 'tower-builder');
  learn(s, [...levelIds('quarry'), ...levelIds('canyon'), ...levelIds('valley'), ...levelIds('towers')]);
  learn(s, factsOf('C').slice(0, 6).map((f) => f.id));
  return s;
}

describe('newLevels', () => {
  it('the phase-1 catalog has no new levels', () => {
    expect(newLevels(CAT, 'valley')).toEqual([]);
    expect(newLevels(CAT, 'towers')).toEqual([]);
  });

  it('the grown catalog: the appended levels only', () => {
    expect(newLevels(CAT2, 'valley')).toEqual(GROWN.valley);
    expect(newLevels(CAT2, 'towers')).toEqual(GROWN.towers);
    expect(newLevels(CAT2, 'quarry')).toEqual([]);
  });

  it('phase-2 biomes never have "new" levels (their first boss covers them)', () => {
    const cat: MathCatalog = {
      items: [...CAT2.items, { kind: 'math-level', id: 'm-rect.1', skill: 'rect', level: 'rect.1', biome: 'farm', order: 0 }],
      biomes: [...CAT2.biomes, { id: 'farm', order: 6, unlocks: [], levels: ['rect.1'], blocks: [], rewardSkin: 'fence-builder' }],
    };
    expect(newLevels(cat, 'farm')).toEqual([]);
  });
});

describe('refreshAwakened', () => {
  it('a v2 save with valley beaten: nothing with the phase-1 catalog', () => {
    const s = v2Veteran();
    expect(refreshAwakened(s, CAT)).toEqual([]);
    expect(s.mathGates.awakened).toEqual([]);
  });

  it('the catalog grows: valley and towers awaken (✨), in biome order', () => {
    const s = v2Veteran();
    expect(refreshAwakened(s, CAT2)).toEqual(['valley', 'towers']);
    expect(s.mathGates.awakened).toEqual(['valley', 'towers']);
  });

  it('is idempotent: a second call adds nothing and returns []', () => {
    const s = v2Veteran();
    refreshAwakened(s, CAT2);
    expect(refreshAwakened(s, CAT2)).toEqual([]);
    expect(s.mathGates.awakened).toEqual(['valley', 'towers']);
  });

  it('only beaten biomes awaken (towers unbeaten: its new levels are simply part of the biome)', () => {
    const s = afterValley();
    expect(refreshAwakened(s, CAT2)).toEqual(['valley']);
  });

  it('not when every new level is already learned', () => {
    const s = afterValley();
    learn(s, ids(GROWN.valley!));
    expect(refreshAwakened(s, CAT2)).toEqual([]);
  });

  it('a won rematch never awakens again', () => {
    const s = v2Veteran();
    s.mathGates.rematchWon = ['valley'];
    expect(refreshAwakened(s, CAT2)).toEqual(['towers']);
  });

  it('stays awakened while the child learns the new levels (until the rematch is won)', () => {
    const s = v2Veteran();
    refreshAwakened(s, CAT2);
    learn(s, ids(GROWN.valley!));
    refreshAwakened(s, CAT2);
    expect(s.mathGates.awakened).toContain('valley');
  });

  it('works with the math island parked', () => {
    const s = v2Veteran();
    switchIsland(s, 'word', () => structuredClone(WORLD));
    expect(refreshAwakened(s, CAT2)).toEqual(['valley', 'towers']);
  });

  it('a math island never visited: nothing', () => {
    const s = mathState();
    switchIsland(s, 'word', () => structuredClone(WORLD));
    delete s.parked.math;
    expect(refreshAwakened(s, CAT2)).toEqual([]);
  });
});

describe('rematchReady: the phase-1 readiness rule, new levels only', () => {
  function awakened(): SaveState {
    const s = v2Veteran();
    refreshAwakened(s, CAT2);
    return s;
  }

  it('not ready while a new level is not learned', () => {
    const s = awakened();
    learn(s, ids(GROWN.valley!.slice(0, 3)));
    expect(rematchReady(s, CAT2, 'valley')).toBe(false);
  });

  it('ready once every new level is learned with ≥ 2 right (old levels and facts do not matter)', () => {
    const s = awakened();
    learn(s, ids(GROWN.valley!));
    // an old level demoted and the fact gate gone: still ready (new levels only)
    s.progress['m-sub.5'] = { ...s.progress['m-sub.5']!, level: 1 };
    for (const f of factsOf('C')) delete s.progress[f.id];
    expect(rematchReady(s, CAT2, 'valley')).toBe(true);
  });

  it('a learned new level with fewer than 2 right does not count', () => {
    const s = awakened();
    learn(s, ids(GROWN.valley!));
    s.progress['m-sub.8'] = { ...s.progress['m-sub.8']!, correct: 1 };
    expect(rematchReady(s, CAT2, 'valley')).toBe(false);
  });

  it('not with mobs on the math island, nor with fewer than 3 hearts', () => {
    const s = awakened();
    learn(s, ids(GROWN.valley!));
    s.hearts = 2;
    expect(rematchReady(s, CAT2, 'valley')).toBe(false);
    s.hearts = 5;
    s.night.active = true;
    s.night.mobs = ['m-add.1'];
    expect(rematchReady(s, CAT2, 'valley')).toBe(false);
  });

  it('not for a biome that is not awakened, or whose rematch was won', () => {
    const s = awakened();
    learn(s, ids(GROWN.valley!));
    expect(rematchReady(s, CAT2, 'wells')).toBe(false);
    winRematch(s, 'valley');
    expect(rematchReady(s, CAT2, 'valley')).toBe(false);
  });

  it('works with the math island parked (the map is on the word island)', () => {
    const s = awakened();
    learn(s, ids(GROWN.valley!));
    switchIsland(s, 'word', () => structuredClone(WORLD));
    expect(rematchReady(s, CAT2, 'valley')).toBe(true);
  });
});

describe('rematchPlan: the fight composition', () => {
  function ready(): SaveState {
    const s = v2Veteran();
    refreshAwakened(s, CAT2);
    learn(s, ids([...GROWN.valley!, ...GROWN.towers!]));
    return s;
  }

  for (const biome of ['valley', 'towers'] as const) {
    it(`${biome}: 2 fact warm-ups and 6 fight exercises, ≥ 3 from the new levels`, () => {
      for (let seed = 1; seed <= 40; seed++) {
        const { warmups, fight } = rematchPlan(ready(), CAT2, biome, createRng(seed), NOW);
        expect(warmups).toHaveLength(MATH_BOSS.warmups);
        expect(warmups.every((r) => r.itemId.startsWith('f-'))).toBe(true);
        expect(fight).toHaveLength(6);
        const fresh = fight.filter((r) => GROWN[biome]!.includes(levelOf(r)));
        expect(fresh.length).toBeGreaterThanOrEqual(REMATCH.fromNew);
        // never easier than plain / fact-type
        expect(fight.every((r) => r.step !== 'guided' && r.step !== 'fact-choose')).toBe(true);
        // every seed distinct (warm-ups and fight)
        const seeds = [...warmups, ...fight].map((r) => r.seed);
        expect(new Set(seeds).size).toBe(seeds.length);
      }
    });
  }

  it('the new levels come last (easy → hard) and the final is the hardest new level', () => {
    const { fight } = rematchPlan(ready(), CAT2, 'valley', createRng(2), NOW);
    const isNew = fight.map((r) => GROWN.valley!.includes(levelOf(r)));
    expect(isNew.indexOf(true)).toBeGreaterThan(0);
    expect(isNew.slice(isNew.indexOf(true)).every(Boolean)).toBe(true);
    expect(levelOf(fight[5]!)).toBe('sub.8');
  });

  it('valley: 4 new levels (all of them) after 2 old slots of the phase-1 fight', () => {
    const { fight } = rematchPlan(ready(), CAT2, 'valley', createRng(2), NOW);
    expect(fight.slice(2).map(levelOf)).toEqual(GROWN.valley);
    expect(fight[0]!.itemId.startsWith('f-')).toBe(true); // F('C')
    expect(levelOf(fight[1]!)).toBe('sub.6');
  });

  it('towers: 4 new levels spread over the 6, ending with round.4', () => {
    const { fight } = rematchPlan(ready(), CAT2, 'towers', createRng(2), NOW);
    const fresh = fight.slice(2).map(levelOf);
    expect(fresh).toHaveLength(4);
    expect(fresh.every((l) => GROWN.towers!.includes(l))).toBe(true);
    expect(fresh[3]).toBe('round.4');
    expect(new Set(fresh).size).toBe(4);
  });

  it('the fight steps follow progress (a solo new level stays solo)', () => {
    const s = ready();
    s.progress['m-sub.8'] = { ...s.progress['m-sub.8']!, level: 2 };
    s.progress['m-add.7'] = { ...s.progress['m-add.7']!, level: 0 };
    const { fight } = rematchPlan(s, CAT2, 'valley', createRng(2), NOW);
    expect(fight.find((r) => r.itemId === 'm-sub.8')!.step).toBe('solo');
    expect(fight.find((r) => r.itemId === 'm-add.7')!.step).toBe('plain');
  });

  it('deterministic for a seed; does not mutate the state', () => {
    const s = ready();
    const before = structuredClone(s);
    const a = rematchPlan(s, CAT2, 'valley', createRng(11), NOW);
    expect(s).toEqual(before);
    expect(rematchPlan(ready(), CAT2, 'valley', createRng(11), NOW)).toEqual(a);
  });

  it('a biome with a single new level still gets 3 new-level slots', () => {
    const cat: MathCatalog = {
      items: [...CAT.items, { kind: 'math-level', id: 'm-add.7', skill: 'add', level: 'add.7', biome: 'valley', order: 6 }],
      biomes: CAT.biomes.map((b) => (b.id === 'valley' ? { ...b, levels: [...b.levels, 'add.7' as MathLevelId] } : b)),
    };
    const s = v2Veteran();
    refreshAwakened(s, cat);
    learn(s, ['m-add.7']);
    const { fight } = rematchPlan(s, cat, 'valley', createRng(4), NOW);
    expect(fight).toHaveLength(6);
    expect(fight.filter((r) => r.itemId === 'm-add.7')).toHaveLength(3);
  });
});

describe('winRematch: the reward', () => {
  it('+2 emeralds and an apple, no second skin; the biome leaves awakened', () => {
    const s = v2Veteran();
    refreshAwakened(s, CAT2);
    const inv = { ...s.inventory };
    const skins = [...s.skins];
    winRematch(s, 'valley');
    expect(s.inventory.emerald ?? 0).toBe((inv.emerald ?? 0) + 2);
    expect(s.inventory.apple ?? 0).toBe((inv.apple ?? 0) + 1);
    expect(s.skins).toEqual(skins);
    expect(s.mathGates.awakened).toEqual(['towers']);
    expect(s.mathGates.rematchWon).toEqual(['valley']);
  });

  it('pays once: a second win (or a win of a biome that is not awakened) gives nothing', () => {
    const s = v2Veteran();
    refreshAwakened(s, CAT2);
    winRematch(s, 'valley');
    const inv = { ...s.inventory };
    winRematch(s, 'valley');
    winRematch(s, 'wells');
    expect(s.inventory).toEqual(inv);
    expect(s.mathGates.rematchWon).toEqual(['valley']);
  });

  it('the biome stays beaten and current does not move', () => {
    const s = v2Veteran();
    refreshAwakened(s, CAT2);
    winRematch(s, 'valley');
    expect(s.biomes.bossesBeaten).toContain('valley');
    expect(s.biomes.current).toBe('wells');
  });
});
