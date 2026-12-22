import { describe, expect, it } from 'vitest';
import { buildMathRound, planMathRound } from '../../../src/core/math-round';
import { recordMathExercise } from '../../../src/core/math-outcome';
import { mathBossProgress } from '../../../src/core/math-progression';
import { expectedMs } from '../../../src/core/timer';
import { countMiningRound } from '../../../src/core/explore';
import { NIGHT, shouldStartNight, startNight } from '../../../src/core/scheduler';
import { createRng } from '../../../src/core/rng';
import type { MathExerciseRef, MathExerciseSpec, MathOutcome } from '../../../src/core/types';
import { NOW } from './fixtures';
import { CAT, mathState } from './math-fixtures';

/**
 * Pacing guard for the math island (gameplay §1.3): simulated children play math rounds (about 2 minutes each)
 * until the quarry boss wakes. Same three child profiles as pacing.test.ts:
 * [chance of a correct answer, chance a first answer is fast enough to fast-track].
 * The spec handed to recordMathExercise is a minimal stand-in with the fields the timer and mastery read.
 */
const KIDS = { strong: [0.95, 0.7], average: [0.8, 0.3], struggling: [0.65, 0.05] } as const;
const SEEDS = [1, 2, 3, 4, 5];
const ROUND_MS = 2 * 60_000;

function digits(level: number): number {
  return level <= 2 ? 2 : level <= 4 ? 3 : level === 5 ? 4 : 5;
}

function specOf(ref: MathExerciseRef): MathExerciseSpec {
  const base = { itemId: ref.itemId, step: ref.step, seed: ref.seed };
  if (ref.itemId.startsWith('f-')) {
    return { ...base, game: 'fact', timerKey: 'fact', a: 2, b: 5, form: 'type', product: 10, answer: 10 };
  }
  const n = Number(ref.itemId.split('.')[1]);
  const d = digits(n);
  return {
    ...base, game: 'column', timerKey: 'vertical-add', op: '+', operands: [1, 1], answer: 2, cols: [], leadingOptional: 0,
    digitsWritten: d, regroupings: n === 1 ? 0 : n <= 3 ? 1 : 2,
  };
}

function simulate(pCorrect: number, pFast: number, seed: number): number {
  const rng = createRng(seed);
  const s = mathState();
  let now = NOW;
  let rounds = 0;
  while (rounds < 200 && mathBossProgress(s, CAT).missing > 0) {
    rounds += 1;
    now += ROUND_MS;
    const refs = planMathRound(s, CAT, buildMathRound(s, CAT, rng, now), rng);
    for (const ref of refs) {
      const spec = specOf(ref);
      const fresh = (s.progress[ref.itemId]?.seen ?? 0) === 0;
      const correct = rng.next() < pCorrect;
      const exp = expectedMs(spec);
      const timeMs = fresh && rng.next() < pFast ? 0.4 * exp : 1.1 * exp;
      const o: MathOutcome = { spec, correct, timeMs, timedOut: false, wrongEntries: correct ? 0 : 3, revealed: false, helpUsed: false, replayed: false };
      recordMathExercise(s, o, now, { context: 'mining' });
    }
  }
  return rounds;
}

const average = (kid: keyof typeof KIDS) => {
  const [pc, pf] = KIDS[kid];
  return SEEDS.reduce((a, seed) => a + simulate(pc, pf, seed), 0) / SEEDS.length;
};

describe('math pacing: rounds to the quarry boss', () => {
  it('a strong child: ≤ 6 rounds', () => {
    expect(average('strong')).toBeLessThanOrEqual(6);
  });

  it('an average child: ≤ 12 rounds', () => {
    expect(average('average')).toBeLessThanOrEqual(12);
  });

  it('a struggling child still gets there: ≤ 25 rounds', () => {
    expect(average('struggling')).toBeLessThanOrEqual(25);
  });

  it('every simulated child reaches the boss (no run hits the 200-round stop)', () => {
    for (const kid of Object.keys(KIDS) as (keyof typeof KIDS)[]) {
      const [pc, pf] = KIDS[kid];
      for (const seed of SEEDS) expect(simulate(pc, pf, seed)).toBeLessThan(200);
    }
  });
});

/**
 * Night pacing (gameplay §7.6 "by ~10 min"): rounds until the math island's first night falls, checked after each
 * completed round as the world screen does on mount (sessionStart false: still the same session).
 */
function roundsToFirstNight(pCorrect: number, pFast: number, seed: number): { rounds: number; mobs: number } {
  const rng = createRng(seed);
  const s = mathState();
  let now = NOW;
  for (let rounds = 1; rounds <= 50; rounds++) {
    now += ROUND_MS;
    const refs = planMathRound(s, CAT, buildMathRound(s, CAT, rng, now), rng);
    for (const ref of refs) {
      const spec = specOf(ref);
      const fresh = (s.progress[ref.itemId]?.seen ?? 0) === 0;
      const correct = rng.next() < pCorrect;
      const exp = expectedMs(spec);
      const timeMs = fresh && rng.next() < pFast ? 0.4 * exp : 1.1 * exp;
      const o: MathOutcome = { spec, correct, timeMs, timedOut: false, wrongEntries: correct ? 0 : 3, revealed: false, helpUsed: false, replayed: false };
      recordMathExercise(s, o, now, { context: 'mining' });
    }
    countMiningRound(s);
    if (shouldStartNight(s, now, false, CAT.items)) {
      startNight(s, CAT.items, now);
      if (s.night.active) return { rounds, mobs: s.night.mobs.length };
    }
  }
  return { rounds: 99, mobs: 0 };
}

describe('math pacing: rounds to the first math night', () => {
  const SEEDS_NIGHT = Array.from({ length: 20 }, (_, i) => i + 1);

  it('a 0-miss child gets a night within 4 rounds (no misses needed)', () => {
    for (const pFast of [0, 0.3, 0.7, 1]) {
      for (const seed of SEEDS_NIGHT) {
        const r = roundsToFirstNight(1, pFast, seed);
        expect(r.rounds).toBeLessThanOrEqual(4);
        expect(r.mobs).toBeGreaterThan(0);
      }
    }
  });

  it(`a 0-miss child's first night comes right after round ${NIGHT.firstMathNightRounds} and has 3 creatures`, () => {
    for (const seed of SEEDS_NIGHT) expect(roundsToFirstNight(1, 0.3, seed)).toEqual({ rounds: NIGHT.firstMathNightRounds, mobs: 3 });
  });

  it('every child profile meets the first math night within 4 rounds (about 8 minutes)', () => {
    for (const kid of Object.keys(KIDS) as (keyof typeof KIDS)[]) {
      const [pc, pf] = KIDS[kid];
      for (const seed of SEEDS_NIGHT) expect(roundsToFirstNight(pc, pf, seed).rounds).toBeLessThanOrEqual(4);
    }
  });
});
