import { describe, expect, it } from 'vitest';
import { WORDS } from '../../../src/content/bank-words';
import { SENTENCES } from '../../../src/content/bank-sentences';
import { BIOMES } from '../../../src/content/biomes';
import { createRng } from '../../../src/core/rng';
import { buildRound } from '../../../src/core/scheduler';
import { planRound } from '../../../src/core/round-plan';
import { bossProgress, recordExercise } from '../../../src/core/progression';
import type { ContentItem, ExerciseSpec } from '../../../src/core/types';
import { NOW, state } from './fixtures';

/**
 * Pacing guard on the real meadow bank: simulated children play 5-item rounds (about one minute each)
 * until the first boss wakes. See design/specs/game-rules-tuning.md, "Wave 4 fun pass".
 * Child model: [chance of a correct answer, chance a first answer is fast enough to fast-track].
 */
const content: ContentItem[] = [...WORDS, ...SENTENCES];
const KIDS = { strong: [0.95, 0.7], average: [0.8, 0.3], struggling: [0.65, 0.05] } as const;
const SEEDS = [1, 2, 3, 4, 5];

function simulate(pCorrect: number, pFast: number, seed: number): { rounds: number; boringRounds: number } {
  const rng = createRng(seed);
  const s = state();
  let now = NOW;
  let rounds = 0;
  let boringRounds = 0;
  while (rounds < 300 && bossProgress(s, content, BIOMES).missing > 0) {
    rounds += 1;
    now += 60_000;
    const plan = planRound(s, content, buildRound(s, content, rng, now), rng);
    const perType = new Map<string, number>();
    for (const p of plan) perType.set(p.type, (perType.get(p.type) ?? 0) + 1);
    if (Math.max(...perType.values()) >= 4) boringRounds += 1;
    for (const p of plan) {
      const fresh = (s.progress[p.itemId]?.seen ?? 0) === 0;
      const correct = rng.next() < pCorrect;
      const timeMs = fresh && rng.next() < pFast ? 5_000 : 15_000;
      const spec = { type: p.type, itemId: p.itemId } as ExerciseSpec;
      recordExercise(s, { spec, correct, timeMs, replayed: false }, now);
    }
  }
  return { rounds, boringRounds };
}

function average(kid: keyof typeof KIDS): { rounds: number; boring: number } {
  const [pc, pf] = KIDS[kid];
  const runs = SEEDS.map((seed) => simulate(pc, pf, seed));
  const rounds = runs.reduce((a, r) => a + r.rounds, 0) / runs.length;
  const boring = runs.reduce((a, r) => a + r.boringRounds, 0) / runs.reduce((a, r) => a + r.rounds, 0);
  return { rounds, boring };
}

describe('pacing: first boss on the real meadow bank', () => {
  it('a strong child meets the first boss inside one session (≤ 20 rounds)', () => {
    expect(average('strong').rounds).toBeLessThanOrEqual(20);
  });

  it('an average child meets it in about two to three sessions (≤ 45 rounds)', () => {
    expect(average('average').rounds).toBeLessThanOrEqual(45);
  });

  it('a struggling child still gets there (≤ 80 rounds), instead of never', () => {
    expect(average('struggling').rounds).toBeLessThanOrEqual(80);
  });

  it('rounds with 4+ identical exercise types are rare (≤ 5%)', () => {
    for (const kid of Object.keys(KIDS) as (keyof typeof KIDS)[]) {
      expect(average(kid).boring).toBeLessThanOrEqual(0.05);
    }
  });
});
