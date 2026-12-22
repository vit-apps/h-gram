import { describe, expect, it, vi } from 'vitest';
import { HEARTS_REGEN, recordEventWord, recordExercise } from '../../../src/core/progression';
import type { EventWordOutcome } from '../../../src/core/progression';
import { recordMathExercise } from '../../../src/core/math-outcome';
import { switchIsland } from '../../../src/core/islands';
import { createRng } from '../../../src/core/rng';
import { MAX_HEARTS } from '../../../src/core/types';
import type { ExerciseContext, ExerciseOutcome, ExerciseSpec, SaveState } from '../../../src/core/types';
import { colSpec, factSpec, mathState, outcome } from './math-c2-fixtures';
import { NOW, state, WORLD } from './fixtures';

// expectedMs is C1's (timer). Until it lands, fall back to the spec rule (see the fixture file).
vi.mock('../../../src/core/timer', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../src/core/timer')>();
  const fx = await import('./math-c2-fixtures');
  return {
    ...real,
    expectedMs: (ex: Parameters<typeof real.expectedMs>[0]) => {
      try { return real.expectedMs(ex); } catch (e) { if (fx.isPlaceholder(e)) return fx.specExpectedMs(ex); throw e; }
    },
  };
});

const hearType = (itemId: string): ExerciseSpec => ({ type: 'hear-type', itemId, answer: 'בית', speak: true });
const wordOut = (itemId: string, correct: boolean): ExerciseOutcome => ({ spec: hearType(itemId), correct, timeMs: 10_000, replayed: false });

describe('heart points (gameplay §3.3)', () => {
  it('the constants: a heart per 10 points, word/level answers 2, facts 1', () => {
    expect(HEARTS_REGEN).toMatchObject({ pointsPerHeart: 10, points: 2, factPoints: 1, everyCorrect: 5 });
    expect(HEARTS_REGEN.everyCorrect * HEARTS_REGEN.points).toBe(HEARTS_REGEN.pointsPerHeart);
  });

  it('word-only play: a heart on exactly every 5th correct answer', () => {
    const s = state();
    s.hearts = 1;
    const gainedAt: number[] = [];
    for (let i = 1; i <= 20; i++) {
      const before = s.hearts;
      recordExercise(s, wordOut(`w-${i}`, true), NOW + i);
      if (s.hearts > before) gainedAt.push(i);
      if (s.hearts === MAX_HEARTS) s.hearts = 1;
    }
    expect(gainedAt).toEqual([5, 10, 15, 20]);
    expect(s.heartPoints).toBe(0);
  });

  it('facts give 1 point: 10 facts are one heart', () => {
    const s = mathState();
    s.hearts = 2;
    for (let i = 0; i < 9; i++) recordMathExercise(s, outcome(factSpec('f-2x2'), { timeMs: 4_000 }), NOW + i, { context: 'mining' });
    expect(s.hearts).toBe(2);
    expect(s.heartPoints).toBe(9);
    recordMathExercise(s, outcome(factSpec('f-2x3'), { timeMs: 4_000 }), NOW + 10, { context: 'mining' });
    expect(s.hearts).toBe(3);
    expect(s.heartPoints).toBe(0);
  });

  it('level answers give 2 points; points carry over (9 + 2 = a heart and 1 left)', () => {
    const s = mathState();
    s.hearts = 2;
    s.heartPoints = 9;
    recordMathExercise(s, outcome(colSpec('m-add.1')), NOW, { context: 'mining' });
    expect(s.hearts).toBe(3);
    expect(s.heartPoints).toBe(1);
  });

  it('mixed play: 4 words (8) + 2 facts (2) = a heart', () => {
    const s = state();
    s.hearts = 3;
    for (let i = 0; i < 4; i++) recordExercise(s, wordOut(`w-${i}`, true), NOW + i);
    switchIsland(s, 'math', () => WORLD);
    recordMathExercise(s, outcome(factSpec('f-2x2'), { timeMs: 4_000 }), NOW + 5, { context: 'mining' });
    expect(s.hearts).toBe(3);
    recordMathExercise(s, outcome(factSpec('f-2x5'), { timeMs: 4_000 }), NOW + 6, { context: 'mining' });
    expect(s.hearts).toBe(4);
  });

  it('points are shared across islands (a switch never touches them)', () => {
    const s = state();
    recordExercise(s, wordOut('w-1', true), NOW);
    switchIsland(s, 'math', () => WORLD);
    expect(s.heartPoints).toBe(2);
    recordMathExercise(s, outcome(factSpec('f-2x2'), { timeMs: 4_000 }), NOW + 1, { context: 'mining' });
    switchIsland(s, 'word', () => WORLD);
    expect(s.heartPoints).toBe(3);
  });

  it('wrong answers, recovery and event practice give no points', () => {
    const s = mathState();
    s.heartPoints = 8;
    s.hearts = 1;
    recordMathExercise(s, outcome(colSpec('m-add.1'), { correct: false }), NOW, { context: 'mining' });
    recordMathExercise(s, outcome(colSpec('m-add.1')), NOW, { context: 'recovery' });
    recordMathExercise(s, outcome(colSpec('m-add.1', { variant: 'recovery' })), NOW, { context: 'mining' });
    recordExercise(s, wordOut('w-1', false), NOW);
    recordExercise(s, wordOut('w-1', true), NOW, { context: 'recovery' });
    recordEventWord(s, 'w-2', 'practice', NOW);
    recordEventWord(s, 'w-2', 'miss', NOW);
    expect(s.heartPoints).toBe(8);
    expect(s.hearts).toBe(1);
  });

  it('with full hearts the points are still spent (as the old rule: the 5th answer does not bank a heart)', () => {
    const s = state();
    s.heartPoints = 8;
    recordExercise(s, wordOut('w-1', true), NOW);
    expect(s.hearts).toBe(MAX_HEARTS);
    expect(s.heartPoints).toBe(0);
  });

  it('a damaged counter (≥ 10 or not a number) is repaired by the next correct answer, at most one heart', () => {
    const s = state();
    s.hearts = 1;
    s.heartPoints = 57;
    recordExercise(s, wordOut('w-1', true), NOW);
    expect(s.hearts).toBe(2);
    expect(s.heartPoints).toBe(9);
    const t = state();
    t.hearts = 1;
    t.heartPoints = Number.NaN;
    recordExercise(t, wordOut('w-1', true), NOW);
    expect(t.hearts).toBe(1);
    expect(t.heartPoints).toBe(2);
  });

  it('property: 1,000 random word-only histories match the v1 rule (a heart when totalCorrect hits a multiple of 5)', () => {
    const rng = createRng(5150);
    const contexts: ExerciseContext[] = ['mining', 'mob', 'boss', 'quest', 'crafting'];
    for (let run = 0; run < 1_000; run++) {
      // a migrated save: heartPoints seeded from totalCorrect as in data/save.ts upgradeV1
      const s: SaveState = state();
      s.stats.totalCorrect = rng.int(0, 400);
      s.heartPoints = (s.stats.totalCorrect % 5) * 2;
      s.hearts = rng.int(0, MAX_HEARTS);
      // v1 oracle
      let v1Correct = s.stats.totalCorrect;
      let v1Hearts = s.hearts;
      const n = rng.int(1, 60);
      for (let i = 0; i < n; i++) {
        // the UI takes hearts away on some misses; do the same to both
        if (rng.next() < 0.15) { s.hearts = Math.max(0, s.hearts - 1); v1Hearts = Math.max(0, v1Hearts - 1); }
        const correct = rng.next() < 0.75;
        if (rng.next() < 0.2) {
          const o: EventWordOutcome = correct ? 'correct' : 'miss';
          recordEventWord(s, `w-${rng.int(0, 30)}`, o, NOW + i);
        } else {
          recordExercise(s, wordOut(`w-${rng.int(0, 30)}`, correct), NOW + i, { context: rng.pick(contexts) });
        }
        if (correct) {
          if ((v1Correct + 1) % 5 === 0) v1Hearts = Math.min(MAX_HEARTS, v1Hearts + 1);
          v1Correct += 1;
        }
        expect(s.hearts).toBe(v1Hearts);
        expect(s.stats.totalCorrect).toBe(v1Correct);
        expect(s.heartPoints).toBe((v1Correct % 5) * 2);
      }
    }
  });
});
