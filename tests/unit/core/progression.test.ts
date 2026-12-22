import { describe, expect, it } from 'vitest';
import {
  BOSS, bossExercises, bossProgress, bossReady, bossWon, checkAchievements, HEARTS_REGEN, isPerfectRound, recordEventWord, recordExercise, winBoss,
} from '../../../src/core/progression';
import { completeQuest, questRounds, villagerList } from '../../../src/core/quests';
import { newProgress } from '../../../src/core/mastery';
import { createRng } from '../../../src/core/rng';
import { ALL_BIOME_IDS, createInitialState, previousDayKey, todayKey } from '../../../src/core/state';
import { invCount } from '../../../src/core/economy';
import type { ContentItem, ExerciseOutcome, ExerciseSpec, SaveState } from '../../../src/core/types';
import { BIOMES, DAY, NOW, sentence, state, word, WORLD } from './fixtures';

function meadow(nWords = 10, nSent = 6): ContentItem[] {
  const out: ContentItem[] = [];
  for (let i = 0; i < nWords; i++) out.push(word(`w-${i}`, 'בית'));
  for (let i = 0; i < nSent; i++) out.push(sentence(`s-${i}`, 'הילד רץ לגן', ['רץ']));
  return out;
}

function levelUp(s: SaveState, ids: string[], level: number) {
  for (const id of ids) s.progress[id] = { ...newProgress(NOW), seen: 4, correct: 4, level, lastSeen: NOW };
}

const hearType = (itemId: string): ExerciseSpec => ({ type: 'hear-type', itemId, answer: 'בית', speak: true });
const out = (spec: ExerciseSpec, correct: boolean, timeMs = 10_000): ExerciseOutcome => ({ spec, correct, timeMs, replayed: false });

describe('state', () => {
  it('initial state', () => {
    const s = createInitialState(NOW, WORLD);
    expect(s.hearts).toBe(5);
    expect(s.biomes).toEqual({ unlocked: ['meadow'], current: 'meadow', bossesBeaten: [] });
    expect(s.skins).toEqual(['classic']);
    expect(s.world).toBe(WORLD);
    expect(todayKey(NOW)).toBe('2026-12-13');
    expect(previousDayKey('2026-03-01')).toBe('2026-02-28');
    expect(previousDayKey('2027-01-01')).toBe('2026-12-31');
  });
});

describe('hearts earned by spelling', () => {
  it('every HEARTS_REGEN.everyCorrect-th correct answer (not recovery) gives a heart back', () => {
    const s = state();
    s.hearts = 2;
    for (let i = 1; i < HEARTS_REGEN.everyCorrect; i++) recordExercise(s, out(hearType(`w-${i}`), true), NOW + i);
    expect(s.hearts).toBe(2);
    recordExercise(s, out(hearType('w-x'), true), NOW + 100);
    expect(s.hearts).toBe(3);
    // wrong answers and recovery don't count; never above max
    const t = state();
    t.stats.totalCorrect = HEARTS_REGEN.everyCorrect - 1;
    t.hearts = 1;
    recordExercise(t, out(hearType('w-1'), false), NOW);
    recordExercise(t, out(hearType('w-1'), true), NOW, { context: 'recovery' });
    expect(t.hearts).toBe(1);
    const full = state();
    full.stats.totalCorrect = HEARTS_REGEN.everyCorrect - 1;
    recordExercise(full, out(hearType('w-1'), true), NOW);
    expect(full.hearts).toBe(5);
  });
});

describe('boss', () => {
  it('bossReady needs the threshold of built-in items at level ≥ 2', () => {
    const s = state();
    const c = meadow(); // 16 items → 0.6 → 10 needed
    const ids = c.map((x) => x.id);
    levelUp(s, ids.slice(0, 9), 2);
    expect(bossReady(s, c, BIOMES)).toBe(false);
    expect(bossProgress(s, c, BIOMES).missing).toBe(1);
    levelUp(s, ids.slice(9, 10), 2);
    expect(bossReady(s, c, BIOMES)).toBe(true);
    // parent items don't count
    const withParent = [...c, ...Array.from({ length: 20 }, (_, i) => word(`p-x-${i}`, 'גדר', { source: 'parent', listId: 'x' }))];
    expect(bossReady(s, withParent, BIOMES)).toBe(true);
  });

  it('the boss never asks for more than BOSS.maxReadyItems learned items', () => {
    const s = state();
    const c = meadow(100, 0); // 0.6 of 100 = 60, capped
    const ids = c.map((x) => x.id);
    levelUp(s, ids.slice(0, BOSS.maxReadyItems - 1), 2);
    const before = bossProgress(s, c, BIOMES);
    expect(before.missing).toBe(1);
    expect(Math.ceil(before.threshold * c.length)).toBe(BOSS.maxReadyItems);
    expect(bossReady(s, c, BIOMES)).toBe(false);
    levelUp(s, ids.slice(BOSS.maxReadyItems - 1, BOSS.maxReadyItems), 2);
    const after = bossProgress(s, c, BIOMES);
    expect(after.ratio).toBeGreaterThanOrEqual(after.threshold);
    expect(bossReady(s, c, BIOMES)).toBe(true);
  });

  it('bossReady is false with mobs waiting, hearts < 3, or the boss already beaten', () => {
    const s = state();
    const c = meadow();
    levelUp(s, c.map((x) => x.id), 3);
    expect(bossReady(s, c, BIOMES)).toBe(true);
    s.night = { active: true, mobs: ['w-1'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    expect(bossReady(s, c, BIOMES)).toBe(false);
    s.night = { active: false, mobs: [], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    s.hearts = 2;
    expect(bossReady(s, c, BIOMES)).toBe(false);
    s.hearts = 3;
    expect(bossReady(s, c, BIOMES)).toBe(true);
    s.biomes.bossesBeaten.push('meadow');
    expect(bossReady(s, c, BIOMES)).toBe(false);
  });

  it('bossExercises: 6 = 2 hear-type words, 2 sentences at their level, 2 dictations', () => {
    const s = state();
    const c = meadow();
    levelUp(s, ['s-0', 's-1'], 3);
    levelUp(s, ['s-2', 's-3'], 1);
    const ex = bossExercises(s, c, createRng(1));
    expect(ex.length).toBe(6);
    expect(new Set(ex.map((e) => e.itemId)).size).toBe(6);
    expect(ex.filter((e) => e.type === 'hear-type').length).toBe(2);
    expect(ex.filter((e) => e.type === 'dictation').length).toBe(2);
    const dict = ex.filter((e) => e.type === 'dictation').map((e) => e.itemId).sort();
    expect(dict).toEqual(['s-0', 's-1']); // best-known sentences get dictation
    expect(ex.filter((e) => e.type === 'missing-word').length).toBe(2); // level 1 sentences
  });

  it('bossExercises without sentences falls back to words', () => {
    const ex = bossExercises(state(), meadow(10, 0), createRng(1));
    expect(ex.length).toBe(6);
    expect(ex.every((e) => e.type === 'hear-type')).toBe(true);
  });

  it('winBoss unlocks the next biome and grants the skin', () => {
    const s = state();
    expect(bossWon(4)).toBe(true);
    expect(bossWon(3)).toBe(false);
    const r = winBoss(s, BIOMES);
    expect(r).toEqual({ unlocked: 'forest', skin: 'explorer' });
    expect(s.biomes.unlocked).toEqual(['meadow', 'forest']);
    expect(s.biomes.current).toBe('forest');
    expect(s.biomes.bossesBeaten).toEqual(['meadow']);
    expect(s.skins).toContain('explorer');
    s.biomes.current = 'fire';
    expect(winBoss(s, BIOMES)).toEqual({ unlocked: null, skin: 'fire-hero' });
  });
});

describe('recordExercise', () => {
  it('updates progress, stats, xp and pendingMisses', () => {
    const s = state();
    recordExercise(s, out(hearType('w-1'), false), NOW);
    expect(s.progress['w-1']!.wrong).toBe(1);
    expect(s.night.pendingMisses).toEqual(['w-1']);
    recordExercise(s, out(hearType('w-1'), false), NOW + 1);
    expect(s.night.pendingMisses).toEqual(['w-1']); // no duplicates
    recordExercise(s, out(hearType('w-2'), true, 3_000), NOW + 2);
    expect(s.progress['w-2']!.level).toBe(2); // fast-track
    expect(s.xp).toBe(2);
    expect(s.stats.totalExercises).toBe(3);
    expect(s.stats.totalCorrect).toBe(1);
    expect(s.stats.daily).toEqual([{ day: '2026-12-13', exercises: 3, correct: 1, minutes: expect.closeTo(23_000 / 60_000, 6) }]);
  });

  it('sentence specs use the sentence ladder cap', () => {
    const s = state();
    s.progress['s-1'] = { ...newProgress(NOW), level: 3, streak: 1, seen: 5, due: NOW };
    const spec: ExerciseSpec = { type: 'broken-ai', itemId: 's-1', shown: 'x', answer: 'y', speak: true };
    recordExercise(s, out(spec, true), NOW);
    expect(s.progress['s-1']!.level).toBe(3);
  });

  it('a wrong answer on a current mob does not re-queue it', () => {
    const s = state();
    s.night = { active: true, mobs: ['w-1'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    recordExercise(s, out(hearType('w-1'), false), NOW);
    expect(s.night.pendingMisses).toEqual([]);
  });

  it('recovery exercises only count stats', () => {
    const s = state();
    recordExercise(s, out(hearType('w-1'), false), NOW, { context: 'recovery' });
    recordExercise(s, out(hearType('w-1'), true), NOW, { context: 'recovery' });
    expect(s.progress['w-1']).toBeUndefined();
    expect(s.night.pendingMisses).toEqual([]);
    expect(s.xp).toBe(0);
    expect(s.stats.totalExercises).toBe(2);
  });

  it('streak: +1 after yesterday, reset to 1 after a gap, unchanged within a day', () => {
    const s = state();
    recordExercise(s, out(hearType('a'), true), NOW);
    expect(s.stats.streakDays).toBe(1);
    recordExercise(s, out(hearType('a'), true), NOW + 60_000);
    expect(s.stats.streakDays).toBe(1);
    recordExercise(s, out(hearType('a'), true), NOW + DAY);
    expect(s.stats.streakDays).toBe(2);
    recordExercise(s, out(hearType('a'), true), NOW + 2 * DAY);
    expect(s.stats.streakDays).toBe(3);
    recordExercise(s, out(hearType('a'), true), NOW + 5 * DAY);
    expect(s.stats.streakDays).toBe(1);
    expect(s.stats.lastPlayDay).toBe(todayKey(NOW + 5 * DAY));
  });

  it('perfect round', () => {
    expect(isPerfectRound([true, true, true, true, true])).toBe(true);
    expect(isPerfectRound([true, false])).toBe(false);
    expect(isPerfectRound([])).toBe(false);
  });
});

describe('achievements', () => {
  it('first-block, written once with its time', () => {
    const s = state();
    expect(checkAchievements(s, NOW)).toEqual([]);
    s.stats.blocksPlaced = 1;
    expect(checkAchievements(s, NOW)).toEqual(['first-block']);
    expect(s.achievements['first-block']).toBe(NOW);
    expect(checkAchievements(s, NOW + 1)).toEqual([]);
  });

  it('event achievements via hints', () => {
    const s = state();
    expect(checkAchievements(s, NOW, { crafted: true })).toEqual(['first-craft']);
    expect(checkAchievements(s, NOW, { perfectRound: true })).toEqual(['perfect-round']);
    const robot: ExerciseSpec = { type: 'broken-ai', itemId: 's-1', shown: 'x', answer: 'y', speak: true };
    expect(checkAchievements(s, NOW, { outcome: out(robot, true) })).toEqual(['robot-fixer']);
    const dict: ExerciseSpec = { type: 'dictation', itemId: 's-2', answer: 'y', speak: true };
    expect(checkAchievements(s, NOW, { outcome: out(dict, true) })).toEqual([]);
    s.progress['s-2'] = { ...newProgress(NOW), level: 3 };
    expect(checkAchievements(s, NOW, { outcome: out(dict, true) })).toEqual(['dictation-master']);
  });

  it('derived achievements: streaks, words, night, boss, diamond, quest, all-biomes', () => {
    const s = state();
    s.stats.streakDays = 7;
    levelUp(s, Array.from({ length: 50 }, (_, i) => `w-${i}`), 1);
    s.night.lastNightDay = todayKey(NOW);
    s.biomes.bossesBeaten = [...ALL_BIOME_IDS];
    s.inventory.diamond = 1;
    s.stats.blocksPlaced = 100;
    s.parentLists.push({ id: 'l', title: 'א', createdAt: NOW, active: true, items: [], questDone: true });
    const got = checkAchievements(s, NOW).sort();
    expect(got).toEqual([
      'all-biomes', 'builder-100', 'first-block', 'first-boss', 'first-diamond', 'first-night', 'quest-done',
      'streak-3', 'streak-7', 'words-50',
    ].sort());
    expect(s.skins).toContain('astronaut');
  });
});

describe('quests', () => {
  it('villager list, two rounds of 4, emerald reward', () => {
    const s = state();
    const items = Array.from({ length: 10 }, (_, i) => word(`p-l-${i}`, 'גדר', { source: 'parent', listId: 'l' }));
    expect(villagerList(s)).toBeNull();
    s.parentLists.push({ id: 'l', title: 'רשימה', createdAt: NOW, active: true, items, questDone: false });
    expect(villagerList(s)?.id).toBe('l');
    const rounds = questRounds(s, items, createRng(1), NOW, 'l');
    expect(rounds.map((r) => r.length)).toEqual([4, 4]);
    expect(new Set(rounds.flat()).size).toBe(8);
    expect(completeQuest(s, 'l')).toBe(true);
    expect(invCount(s, 'emerald')).toBe(1);
    expect(villagerList(s)).toBeNull();
    expect(completeQuest(s, 'l')).toBe(false);
    expect(checkAchievements(s, NOW)).toContain('quest-done');
  });
});

describe('recordEventWord (special events) shares recordExercise\'s bookkeeping', () => {
  /** A known word, seen before, so a fresh recordExercise can't fast-track either. */
  function known(): SaveState {
    const s = state();
    s.progress['w-1'] = { ...newProgress(NOW - DAY), seen: 3, correct: 2, wrong: 1, level: 2, streak: 1, box: 1, due: NOW - 1, lastSeen: NOW - DAY };
    s.stats.totalCorrect = HEARTS_REGEN.everyCorrect - 1;
    // heart regen counts points now (gameplay §3.3): one more correct word completes the heart
    s.heartPoints = HEARTS_REGEN.pointsPerHeart - HEARTS_REGEN.points;
    s.hearts = 3;
    return s;
  }
  const clone = (s: SaveState): SaveState => structuredClone(s);

  it("'correct' = a correct answer: mastery up, +2 XP, heart regen, stats and streak", () => {
    const a = known();
    const b = clone(a);
    recordExercise(a, out(hearType('w-1'), true, 0), NOW);
    recordEventWord(b, 'w-1', 'correct', NOW);
    expect(b).toEqual(a);
    expect(b.progress['w-1']!.level).toBe(3);
    expect(b.xp).toBe(2);
    expect(b.hearts).toBe(4);
  });

  it("'miss' = a wrong answer: mastery down, into pendingMisses, hearts untouched", () => {
    const a = known();
    const b = clone(a);
    recordExercise(a, out(hearType('w-1'), false, 0), NOW);
    recordEventWord(b, 'w-1', 'miss', NOW);
    expect(b).toEqual(a);
    expect(b.night.pendingMisses).toEqual(['w-1']);
    expect(b.progress['w-1']!.level).toBe(1);
    expect(b.hearts).toBe(3);
  });

  it("'practice' = recovery: stats and streak only, level unchanged", () => {
    const a = known();
    const b = clone(a);
    recordExercise(a, out(hearType('w-1'), true, 0), NOW, { context: 'recovery' });
    recordEventWord(b, 'w-1', 'practice', NOW);
    expect(b).toEqual(a);
    expect(b.progress['w-1']).toEqual(known().progress['w-1']);
    expect(b.stats.totalExercises).toBe(1);
    expect(b.stats.lastPlayDay).toBe(todayKey(NOW));
  });

  it('never fast-tracks, even on a first-ever answer', () => {
    const s = state();
    recordEventWord(s, 'w-new', 'correct', NOW);
    expect(s.progress['w-new']!.level).toBe(0);
    expect(s.progress['w-new']!.streak).toBe(1);
  });
});
