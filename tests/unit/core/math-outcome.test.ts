import { describe, expect, it, vi } from 'vitest';
import {
  MATH_XP, mathXpOf, newVerticalAttempt, recordMathExercise, VERTICAL_RULE, verticalAttempt, verticalResult,
} from '../../../src/core/math-outcome';
import type { VerticalAttemptState } from '../../../src/core/math-outcome';
import { expectedMs } from '../../../src/core/timer';
import { INTERVALS_MS, newProgress } from '../../../src/core/mastery';
import { knownItems } from '../../../src/core/progression';
import { createRng } from '../../../src/core/rng';
import { switchIsland } from '../../../src/core/islands';
import { todayKey } from '../../../src/core/state';
import type { ExerciseContext, MathItemId } from '../../../src/core/types';
import { colSpec, factSpec, mathState, outcome, prog } from './math-c2-fixtures';
import { DAY, MIN, NOW, state, WORLD } from './fixtures';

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

const col = colSpec('m-add.2', { digitsWritten: 3, regroupings: 1 });

describe('recordMathExercise: a correct answer', () => {
  it('level item: mastery on the 3-step ladder, +2 XP, +2 heart points, totals, daily, streak', () => {
    const s = mathState();
    recordMathExercise(s, outcome(col, { timeMs: 40_000 }), NOW, { context: 'mining' });
    expect(s.progress['m-add.2']).toMatchObject({ level: 0, streak: 1, box: 1, seen: 1, correct: 1, wrong: 0, lastSeen: NOW, due: NOW + INTERVALS_MS[1]! });
    expect(s.xp).toBe(2);
    expect(s.heartPoints).toBe(2);
    expect(s.stats).toMatchObject({ totalExercises: 1, totalCorrect: 1, streakDays: 1, lastPlayDay: todayKey(NOW) });
    expect(s.stats.daily).toEqual([{ day: todayKey(NOW), exercises: 1, correct: 1, minutes: expect.closeTo(40_000 / 60_000, 6) }]);
    expect(s.night.pendingMisses).toEqual([]);
  });

  it('fact: +1 XP and +1 heart point', () => {
    const s = mathState();
    recordMathExercise(s, outcome(factSpec('f-3x7'), { timeMs: 4_000 }), NOW, { context: 'mining' });
    expect(s.progress['f-3x7']).toMatchObject({ level: 0, streak: 1, correct: 1 });
    expect(s.xp).toBe(1);
    expect(s.heartPoints).toBe(1);
  });

  it('XP per item (gameplay §3.3): fact 1, level 2, mul.3 and mul.4 3', () => {
    expect(MATH_XP).toEqual({ fact: 1, level: 2, bigMul: 3 });
    const cases: [MathItemId, number][] = [
      ['f-2x2', 1], ['f-10x9', 1], ['m-add.1', 2], ['m-sub.6', 2], ['m-mul.1', 2], ['m-mul.2', 2], ['m-mul.3', 3], ['m-mul.4', 3],
      ['m-cmp.4', 2], ['m-fadd.3', 2],
    ];
    for (const [id, xp] of cases) {
      expect(mathXpOf(id), id).toBe(xp);
      const s = mathState();
      const spec = id.startsWith('f-') ? factSpec(id as `f-${number}x${number}`) : colSpec(id as `m-add.${number}`);
      recordMathExercise(s, outcome(spec), NOW, { context: 'mining' });
      expect(s.xp, id).toBe(xp);
      expect(s.heartPoints, id).toBe(id.startsWith('f-') ? 1 : 2);
    }
  });

  it('a timed-out "correct" flag still counts as a miss', () => {
    const s = mathState();
    recordMathExercise(s, outcome(col, { correct: true, timedOut: true }), NOW, { context: 'boss' });
    expect(s.progress['m-add.2']).toMatchObject({ correct: 0, wrong: 1 });
    expect(s.xp).toBe(0);
    expect(s.stats.totalCorrect).toBe(0);
    expect(s.night.pendingMisses).toEqual(['m-add.2']);
  });
});

describe('recordMathExercise: the fast-track', () => {
  it('a level item answered first time, clean, under 0.6 × expected is learned at once', () => {
    const exp = expectedMs(col);
    expect(exp).toBeGreaterThan(0);
    const s = mathState();
    recordMathExercise(s, outcome(col, { timeMs: Math.floor(0.6 * exp) - 1 }), NOW, { context: 'mining' });
    expect(s.progress['m-add.2']!.level).toBe(2);
    const t = mathState();
    recordMathExercise(t, outcome(col, { timeMs: Math.ceil(0.6 * exp) + 1 }), NOW, { context: 'mining' });
    expect(t.progress['m-add.2']!.level).toBe(0);
  });

  it('facts fast-track under 3 s', () => {
    const s = mathState();
    recordMathExercise(s, outcome(factSpec('f-2x5'), { timeMs: 2_500 }), NOW, { context: 'mining' });
    expect(s.progress['f-2x5']!.level).toBe(2);
    const t = mathState();
    recordMathExercise(t, outcome(factSpec('f-2x5'), { timeMs: 3_500 }), NOW, { context: 'mining' });
    expect(t.progress['f-2x5']!.level).toBe(0);
  });

  it('one wrong digit (still correct) blocks the fast-track but counts as correct', () => {
    const s = mathState();
    recordMathExercise(s, outcome(col, { timeMs: 1_000, wrongEntries: 1 }), NOW, { context: 'mining' });
    expect(s.progress['m-add.2']).toMatchObject({ level: 0, streak: 1, correct: 1 });
  });

  it('only the first-ever attempt fast-tracks', () => {
    const s = mathState();
    s.progress['m-add.2'] = prog({ seen: 1, wrong: 1, due: NOW - 1 });
    recordMathExercise(s, outcome(col, { timeMs: 1_000 }), NOW, { context: 'mining' });
    expect(s.progress['m-add.2']).toMatchObject({ level: 0, streak: 1 });
  });
});

describe('recordMathExercise: help used (🔦)', () => {
  it('no fast-track, no box advance, but the correct and the streak count', () => {
    const s = mathState();
    recordMathExercise(s, outcome(col, { timeMs: 1_000, helpUsed: true }), NOW, { context: 'mining' });
    expect(s.progress['m-add.2']).toMatchObject({ level: 0, streak: 1, box: 0, correct: 1, due: NOW + INTERVALS_MS[0]! });
    recordMathExercise(s, outcome(col, { helpUsed: true }), NOW + 11 * MIN, { context: 'mining' });
    expect(s.progress['m-add.2']).toMatchObject({ level: 1, box: 0 });
    // rewards still come: it is a correct answer
    expect(s.xp).toBe(4);
    expect(s.heartPoints).toBe(4);
  });

  it('an on-time review with help keeps the box', () => {
    const s = mathState();
    s.progress['m-add.2'] = prog({ level: 2, box: 2, seen: 6, correct: 6, due: NOW - 1 });
    recordMathExercise(s, outcome(col, { helpUsed: true }), NOW, { context: 'mining' });
    expect(s.progress['m-add.2']).toMatchObject({ level: 2, box: 2, due: NOW + INTERVALS_MS[2]! });
  });
});

describe('recordMathExercise: a miss', () => {
  it('mastery down (from solo), into the current island misses once, no XP and no points', () => {
    const s = mathState();
    s.progress['m-add.2'] = prog({ level: 2, box: 3, seen: 6, correct: 6 });
    recordMathExercise(s, outcome(col, { correct: false, wrongEntries: 3 }), NOW, { context: 'mining' });
    recordMathExercise(s, outcome(col, { correct: false, revealed: true }), NOW + 1, { context: 'mining' });
    expect(s.progress['m-add.2']).toMatchObject({ level: 1, box: 0, wrong: 2, due: NOW + 1 + 10 * MIN });
    expect(s.night.pendingMisses).toEqual(['m-add.2']);
    expect(s.xp).toBe(0);
    expect(s.heartPoints).toBe(0);
    expect(s.stats).toMatchObject({ totalExercises: 2, totalCorrect: 0 });
  });

  it("a mob's miss does not go into the misses (the mob just stays)", () => {
    const s = mathState();
    s.night = { active: true, mobs: ['f-3x7'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    recordMathExercise(s, outcome(factSpec('f-3x7'), { correct: false }), NOW, { context: 'mob' });
    expect(s.night.pendingMisses).toEqual([]);
    expect(s.night.mobs).toEqual(['f-3x7']);
    expect(s.progress['f-3x7']!.wrong).toBe(1);
  });

  it('a math miss lands on the math island only; the parked word night is untouched', () => {
    const s = state();
    s.night.pendingMisses = ['w-bread'];
    switchIsland(s, 'math', () => WORLD);
    recordMathExercise(s, outcome(col, { correct: false }), NOW, { context: 'mining' });
    expect(s.night.pendingMisses).toEqual(['m-add.2']);
    expect(s.parked.word!.night.pendingMisses).toEqual(['w-bread']);
    switchIsland(s, 'word', () => WORLD);
    expect(s.night.pendingMisses).toEqual(['w-bread']);
    expect(s.parked.math!.night.pendingMisses).toEqual(['m-add.2']);
  });
});

describe('recordMathExercise: contexts', () => {
  it("'recovery' changes stats and streak only", () => {
    const s = mathState();
    s.stats.lastPlayDay = todayKey(NOW - DAY);
    s.stats.streakDays = 2;
    const before = structuredClone(s);
    recordMathExercise(s, outcome(col, { timeMs: 1_000 }), NOW, { context: 'recovery' });
    recordMathExercise(s, outcome(col, { correct: false }), NOW + 1, { context: 'recovery' });
    expect(s.progress).toEqual(before.progress);
    expect(s.xp).toBe(0);
    expect(s.heartPoints).toBe(0);
    expect(s.night).toEqual(before.night);
    expect(s.stats).toMatchObject({ totalExercises: 2, totalCorrect: 1, streakDays: 3, lastPlayDay: todayKey(NOW) });
  });

  it("a 'recovery' variant is stats-only in any context (it is an easier exercise, not proof)", () => {
    const s = mathState();
    recordMathExercise(s, outcome(colSpec('m-add.1', { variant: 'recovery' })), NOW, { context: 'mining' });
    expect(s.progress).toEqual({});
    expect(s.xp).toBe(0);
    expect(s.stats.totalCorrect).toBe(1);
  });

  it("'warmup' records mastery normally; a warm-up miss goes to tonight's misses", () => {
    const s = mathState();
    recordMathExercise(s, outcome(factSpec('f-2x5'), { timeMs: 4_000 }), NOW, { context: 'warmup' });
    recordMathExercise(s, outcome(factSpec('f-5x5'), { correct: false, timedOut: true, timeMs: 20_000 }), NOW, { context: 'warmup' });
    expect(s.progress['f-2x5']!.correct).toBe(1);
    expect(s.progress['f-5x5']!.wrong).toBe(1);
    expect(s.night.pendingMisses).toEqual(['f-5x5']);
    expect(s.xp).toBe(1);
  });

  it('every non-recovery context records mastery the same way', () => {
    const contexts: ExerciseContext[] = ['mining', 'crafting', 'mob', 'boss', 'quest', 'warmup'];
    const results = contexts.map((context) => {
      const s = mathState();
      recordMathExercise(s, outcome(col), NOW, { context });
      return s.progress['m-add.2'];
    });
    for (const r of results) expect(r).toEqual(results[0]);
  });

  it('counted minutes are capped at 3 per exercise', () => {
    const s = mathState();
    recordMathExercise(s, outcome(col, { timeMs: 60 * MIN }), NOW, { context: 'mining' });
    expect(s.stats.daily[0]!.minutes).toBe(3);
  });
});

describe('knownItems ("words I know") counts word items only', () => {
  it('math level and fact items never count toward words-N', () => {
    const s = state();
    s.progress['w-a'] = { ...newProgress(NOW), correct: 1, seen: 1 };
    s.progress['s-b'] = { ...newProgress(NOW), correct: 2, seen: 2 };
    s.progress['p-l-1'] = { ...newProgress(NOW), correct: 1, seen: 1 };
    s.progress['w-never'] = { ...newProgress(NOW), correct: 0, seen: 3 };
    s.progress['m-add.1'] = { ...newProgress(NOW), correct: 5, seen: 5 };
    s.progress['f-3x7'] = { ...newProgress(NOW), correct: 5, seen: 5 };
    expect(knownItems(s)).toBe(3);
  });
});

// ───────────── §0.1 vertical rule ─────────────

/** Independent oracle of gameplay §0.1, written from the table (not from the reducer). */
function oracle(entries: [string, boolean][]): { stoppedAt: number | null; correct: boolean; revealed: string | null } {
  const per = new Map<string, number>();
  let total = 0;
  for (let i = 0; i < entries.length; i++) {
    const [cell, ok] = entries[i]!;
    if (ok) continue;
    total += 1;
    per.set(cell, (per.get(cell) ?? 0) + 1);
    if (per.get(cell) === 2) return { stoppedAt: i, correct: false, revealed: cell };
    if (total === 3) return { stoppedAt: i, correct: false, revealed: null };
  }
  return { stoppedAt: null, correct: total <= 1, revealed: null };
}

describe('verticalAttempt (§0.1)', () => {
  const run = (entries: [string, boolean][]) => entries.reduce<VerticalAttemptState>((s, [c, ok]) => verticalAttempt(s, c, ok), newVerticalAttempt());

  it('the constants', () => {
    expect(VERTICAL_RULE).toEqual({ okWrong: 1, revealAfterWrongInCell: 2, missAfterWrongTotal: 3 });
  });

  it('right entries change nothing; the reducer is pure', () => {
    const s0 = newVerticalAttempt();
    const s1 = verticalAttempt(s0, 'r0', true);
    expect(s1).toEqual(s0);
    const s2 = verticalAttempt(s1, 'r0', false);
    expect(s1).toEqual({ wrongTotal: 0, wrongByCell: {}, verdict: 'going' });
    expect(s2).not.toBe(s1);
    expect(s2.wrongByCell).not.toBe(s1.wrongByCell);
  });

  it('1 wrong digit: still going, and still correct at the finish', () => {
    const s = run([['r0', true], ['r1', false], ['r1', true], ['r2', true]]);
    expect(s).toEqual({ wrongTotal: 1, wrongByCell: { r1: 1 }, verdict: 'going' });
    expect(verticalResult(s)).toEqual({ correct: true, revealed: false });
  });

  it('2 wrong in the same cell: that digit is revealed → miss', () => {
    const s = run([['r0', true], ['r1', false], ['r1', false]]);
    expect(s).toMatchObject({ wrongTotal: 2, verdict: 'miss', revealedCell: 'r1' });
    expect(verticalResult(s)).toEqual({ correct: false, revealed: true });
  });

  it('2 wrong in different cells: the child finishes, but it is not correct', () => {
    const s = run([['r0', false], ['r0', true], ['r1', false], ['r1', true]]);
    expect(s.verdict).toBe('going');
    expect(s.revealedCell).toBeUndefined();
    expect(verticalResult(s)).toEqual({ correct: false, revealed: false });
  });

  it('3 wrong in total (all different cells) → miss, nothing revealed', () => {
    const s = run([['r0', false], ['r1', false], ['f1:2', false]]);
    expect(s).toMatchObject({ wrongTotal: 3, verdict: 'miss' });
    expect(s.revealedCell).toBeUndefined();
    expect(verticalResult(s)).toEqual({ correct: false, revealed: false });
  });

  it('after a miss, more input changes nothing', () => {
    const s = run([['r1', false], ['r1', false]]);
    expect(verticalAttempt(s, 'r2', false)).toEqual(s);
    expect(verticalAttempt(s, 'r2', true)).toEqual(s);
  });

  it('property: 5,000 random entry sequences agree with the §0.1 oracle', () => {
    const rng = createRng(2026);
    for (let i = 0; i < 5_000; i++) {
      const cells = Array.from({ length: rng.int(1, 9) }, (_, k) => `c${k}`);
      const entries: [string, boolean][] = [];
      for (const c of cells) {
        while (rng.next() < 0.25) entries.push([c, false]);
        entries.push([c, true]);
      }
      const o = oracle(entries);
      let s = newVerticalAttempt();
      let stoppedAt: number | null = null;
      entries.forEach(([c, ok], k) => {
        const before = s.verdict;
        s = verticalAttempt(s, c, ok);
        if (before === 'going' && s.verdict === 'miss') stoppedAt = k;
      });
      expect(stoppedAt).toBe(o.stoppedAt);
      expect(verticalResult(s).correct).toBe(o.correct);
      expect(s.revealedCell ?? null).toBe(o.revealed);
      expect(verticalResult(s).revealed).toBe(o.revealed !== null);
    }
  });
});
