import { describe, expect, it } from 'vitest';
import { buildMathRound, planMathRound } from '../../../src/core/math-round';
import { recordMathExercise } from '../../../src/core/math-outcome';
import { mathBossProgress, mathBossReady, winMathBoss } from '../../../src/core/math-progression';
import { jumpAvailable, settleJump, startJump } from '../../../src/core/math-gates';
import { cellFact, closestRow, giveFoundation, noteRide, onMathRoundDone, rowRidePlan } from '../../../src/core/fact-table';
import { islandOf } from '../../../src/core/islands';
import { mathCatalog } from '../../../src/math/catalog';
import { expectedMs } from '../../../src/core/timer';
import { countMiningRound } from '../../../src/core/explore';
import { NIGHT, shouldStartNight, startNight } from '../../../src/core/scheduler';
import { createRng } from '../../../src/core/rng';
import type { MathBiomeId, MathExerciseRef, MathExerciseSpec, MathOutcome, Rng, SaveState } from '../../../src/core/types';
import { DAY, NOW } from './fixtures';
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

/**
 * Phase-2 pacing (gameplay phase 2 §3.5), on the real catalog (nine biomes, §A.6). A session is 6 activities of
 * about 2.5 minutes (≈ 15 min), one session a day. An activity is a math round, a boss fight (6 exercises, win at 4;
 * a lost fight is tried again later), a jump challenge or a row ride. After a win the child walks to the next
 * biome on the way to the village (the map lets them pick): quarry → canyon → valley → towers → temple → farm →
 * village. Profiles:
 * - strong ("too easy", §3.3): takes the jump challenge whenever the current biome offers it, and rides 2 table
 *   rows per session (in the valley the ×6–×9 row the boss's fact gate needs, else the closest row): the two
 *   accelerators phase 2 built for this child;
 * - average and struggling: rounds and bosses only (the slowest honest route).
 */
const REAL = mathCatalog();
const ROUTE: MathBiomeId[] = ['quarry', 'canyon', 'valley', 'towers', 'temple', 'farm', 'village'];
const SESSION_ACTS = 6;
/** The strong child's row rides per session (≈ 1 minute each; materials drop on the first 3 a day). */
const RIDES_PER_SESSION = 2;

function answer(s: SaveState, ref: MathExerciseRef, pCorrect: number, pFast: number, rng: Rng, now: number): boolean {
  const spec = specOf(ref);
  const fresh = (s.progress[ref.itemId]?.seen ?? 0) === 0;
  const correct = rng.next() < pCorrect;
  const exp = expectedMs(spec);
  const timeMs = fresh && rng.next() < pFast ? 0.4 * exp : 1.1 * exp;
  const o: MathOutcome = { spec, correct, timeMs, timedOut: false, wrongEntries: correct ? 0 : 3, revealed: false, helpUsed: false, replayed: false };
  recordMathExercise(s, o, now, { context: 'mining' });
  return correct;
}

/**
 * The row the strong child rides: in the valley while its fact gate is open, the ×6–×9 row with the most facts
 * still to learn (the boss needs group C); otherwise the goal chip's closest row.
 */
function rideRow(s: SaveState): number | null {
  const m = islandOf(s, 'math')!.biomes;
  if (m.current === 'valley' && mathBossProgress(s, REAL).missing > 0) {
    const todo = (r: number) => Array.from({ length: 9 }, (_, i) => cellFact(r, i + 2)!).filter((f) => (s.progress[f]?.level ?? 0) < 2).length;
    return [6, 7, 8, 9].sort((a, b) => todo(b) - todo(a))[0]!;
  }
  return closestRow(s, REAL)?.row ?? null;
}

function sessionsTo(target: MathBiomeId, kid: keyof typeof KIDS, seed: number, maxSessions = 80): number {
  const [pCorrect, pFast] = KIDS[kid];
  const accelerate = kid === 'strong';
  const rng = createRng(seed);
  const s = mathState();
  giveFoundation(s);
  const isl = () => islandOf(s, 'math')!.biomes;
  const reached = () => isl().unlocked.includes(target);
  for (let session = 1; session <= maxSessions; session++) {
    let now = NOW + (session - 1) * DAY;
    let acts = 0;
    const tick = () => { acts += 1; now += ROUND_MS; };
    let rides = 0;
    while (acts < SESSION_ACTS) {
      if (reached()) return session;
      tick();
      const cur = isl().current as MathBiomeId;
      if (accelerate && jumpAvailable(s, REAL, cur, now)) {
        const refs = startJump(s, REAL, cur, rng, now);
        settleJump(s, REAL, cur, refs, refs.map((r) => answer(s, r, pCorrect, pFast, rng, now)), now);
        continue;
      }
      const row = accelerate && rides < RIDES_PER_SESSION && !mathBossReady(s, REAL) ? rideRow(s) : null;
      if (row !== null) {
        for (const r of rowRidePlan(s, REAL, row, now, rng.int(1, 1e9))) answer(s, r, pCorrect, pFast, rng, now);
        noteRide(s, now);
        rides += 1;
        continue;
      }
      if (mathBossReady(s, REAL)) {
        let right = 0;
        for (let i = 0; i < 6; i++) if (rng.next() < pCorrect) right += 1;
        if (right >= 4) {
          winMathBoss(s, REAL);
          const next = ROUTE.find((b) => isl().unlocked.includes(b) && !isl().bossesBeaten.includes(b));
          if (next) isl().current = next;
        }
        continue;
      }
      for (const ref of planMathRound(s, REAL, buildMathRound(s, REAL, rng, now), rng)) answer(s, ref, pCorrect, pFast, rng, now);
      countMiningRound(s);
      onMathRoundDone(s);
    }
    if (process.env.DBG) console.log(kid, seed, session, isl().current, JSON.stringify(mathBossProgress(s, REAL)));
    if (reached()) return session;
  }
  return 99;
}

const sessionsAvg = (kid: keyof typeof KIDS, target: MathBiomeId) =>
  SEEDS.reduce((a, seed) => a + sessionsTo(target, kid, seed), 0) / SEEDS.length;

describe('math pacing, phase 2 (§3.5): sessions to the new content', () => {
  it('a strong 4th grader reaches the village in ≤ 10 sessions (every seed)', () => {
    for (const seed of SEEDS) expect(sessionsTo('village', 'strong', seed), `seed ${seed}`).toBeLessThanOrEqual(10);
  });

  it('a strong child meets the first phase-2 levels (valley: add.7 … sub.8) by session 2', () => {
    for (const seed of SEEDS) expect(sessionsTo('valley', 'strong', seed), `seed ${seed}`).toBeLessThanOrEqual(2);
  });

  it('a strong child opens the first phase-2 biome (temple) within a week', () => {
    for (const seed of SEEDS) expect(sessionsTo('temple', 'strong', seed), `seed ${seed}`).toBeLessThanOrEqual(7);
  });

  it('an average child meets the first phase-2 levels (valley) within 2 weeks of one session a day', () => {
    expect(sessionsAvg('average', 'valley')).toBeLessThanOrEqual(14);
  });

  /** Sessions from arriving in the valley to beating its boss (the first phase-2 boss; towers opens on the win). */
  const valleyStay = (kid: keyof typeof KIDS, seed: number) => sessionsTo('towers', kid, seed) - sessionsTo('valley', kid, seed);

  it('no valley wall: an average child beats the first phase-2 boss (valley) in about a week (≤ 7 sessions on average)', () => {
    expect(SEEDS.reduce((a, seed) => a + valleyStay('average', seed), 0) / SEEDS.length).toBeLessThanOrEqual(7);
  });

  it('no valley wall: a struggling child beats the valley boss within 20 sessions (every seed)', () => {
    for (const seed of SEEDS) expect(valleyStay('struggling', seed), `seed ${seed}`).toBeLessThanOrEqual(20);
  });

  it('an average child reaches the first phase-2 biome (temple) within 2 weeks', () => {
    expect(sessionsAvg('average', 'temple')).toBeLessThanOrEqual(14);
  });

  it('the village is a real climb: even a strong child needs more than 3 sessions', () => {
    expect(sessionsAvg('strong', 'village')).toBeGreaterThan(3);
  });
});

