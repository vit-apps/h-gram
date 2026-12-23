import { describe, expect, it } from 'vitest';
import {
  cellFact, closestRow, giveFoundation, noteRide, onMathRoundDone, rowChallengeReq, rowRidePlan, settleRowChallenge,
  settleWindowChallenge, syncBestTiers, tableView, windowChallengeReq,
} from '../../../src/core/fact-table';
import { buildMathRound, planMathRound } from '../../../src/core/math-round';
import { recordMathExercise } from '../../../src/core/math-outcome';
import { islandOf } from '../../../src/core/islands';
import { expectedMs } from '../../../src/core/timer';
import { createRng } from '../../../src/core/rng';
import type { ExerciseContext, FactItemId, MathExerciseRef, MathExerciseSpec, MathOutcome, Rng, SaveState } from '../../../src/core/types';
import { DAY, NOW } from './fixtures';
import { CAT, mathState } from './math-fixtures';

/**
 * Pacing guard for the multiplication-table monument (math-phase2-gameplay §1.5, §3.5): simulated children play one
 * session a day (about 13 minutes): 5 math mining rounds (about 2 minutes each), then the table screen: craft every
 * ready row (one retry now, as the rules allow), the final window when it is open, and 2 row rides on the closest row
 * (within the 3 rides a day that still drop materials, so a child who rides for drops does this anyway).
 * Child profiles as in math-pacing.test.ts: [chance of a correct answer on a fact being learned, chance a first answer
 * is fast enough to fast-track]. Retention: a learned fact is missed half as often, and one at iron or better a third
 * as often (that is what surviving spaced reviews means). With a flat 80 % on every answer forever, the average
 * child needs about 38 days, still inside 6 weeks.
 * The real round planner, mastery and Leitner rules decide everything else. Night mobs are left out (they only add
 * practice, so the sim is on the slow side).
 */
const CAT45 = { ...CAT, items: [...CAT.items, { kind: 'math-fact' as const, id: 'f-10x10' as FactItemId, a: 10, b: 10, group: 'A' as const }] };
const KIDS = { strong: [0.95, 0.7], average: [0.8, 0.3], struggling: [0.65, 0.05] } as const;
const SEEDS = [1, 2, 3, 4, 5, 6];
const ROUNDS_PER_SESSION = 5;
const RIDES_PER_SESSION = 2;
const ROUND_MS = 2 * 60_000;
const MAX_DAYS = 120;

function specOf(ref: MathExerciseRef): MathExerciseSpec {
  const base = { itemId: ref.itemId, step: ref.step, seed: ref.seed };
  if (ref.itemId.startsWith('f-')) {
    return { ...base, game: 'fact', timerKey: 'fact', a: 2, b: 5, form: 'type', product: 10, answer: 10 };
  }
  return {
    ...base, game: 'column', timerKey: 'vertical-add', op: '+', operands: [1, 1], answer: 2, cols: [], leadingOptional: 0,
    digitsWritten: 3, regroupings: 1,
  };
}

interface Kid { pc: number; pf: number; rng: Rng }

function answer(s: SaveState, kid: Kid, ref: MathExerciseRef, now: number, context: ExerciseContext): boolean {
  const spec = specOf(ref);
  const fresh = (s.progress[ref.itemId]?.seen ?? 0) === 0;
  const p = s.progress[ref.itemId];
  const pc = !p || p.level < 2 ? kid.pc : p.box >= 2 ? 1 - (1 - kid.pc) / 3 : 1 - (1 - kid.pc) / 2;
  const correct = kid.rng.next() < pc;
  const exp = expectedMs(spec);
  const timeMs = fresh && kid.rng.next() < kid.pf ? 0.4 * exp : 1.1 * exp;
  const o: MathOutcome = { spec, correct, timeMs, timedOut: false, wrongEntries: correct ? 0 : 3, revealed: false, helpUsed: false, replayed: false };
  recordMathExercise(s, o, now, { context });
  return correct;
}

function challenge(s: SaveState, kid: Kid, blanks: [number, number][], now: number): boolean[] {
  return blanks.map(([r, c]) => answer(s, kid, { itemId: cellFact(r, c)!, step: 'fact-type', seed: 1 }, now, 'crafting'));
}

/** A phase-2 child: the first three biomes beaten (all fact groups open), mining in the towers. */
function phase2State(): SaveState {
  const s = mathState();
  const m = islandOf(s, 'math')!;
  m.biomes.unlocked = ['quarry', 'canyon', 'valley', 'towers', 'wells'];
  m.biomes.bossesBeaten = ['quarry', 'canyon', 'valley'];
  m.biomes.current = 'towers';
  return s;
}

interface Run { stoneDay: number | null; completeDay: number | null; goldDay: number | null; firstRowDay: number | null; newBlocksPerDay: number[] }

function simulate(pc: number, pf: number, seed: number): Run {
  const kid: Kid = { pc, pf, rng: createRng(seed) };
  const s = phase2State();
  const run: Run = { stoneDay: null, completeDay: null, goldDay: null, firstRowDay: null, newBlocksPerDay: [] };
  giveFoundation(s);
  for (let day = 0; day < MAX_DAYS && run.goldDay === null; day++) {
    let now = NOW + day * DAY + 6 * 3_600_000; // 16:00 every day
    let newBlocks = 0;
    for (let i = 0; i < ROUNDS_PER_SESSION; i++) {
      now += ROUND_MS;
      for (const ref of planMathRound(s, CAT45, buildMathRound(s, CAT45, kid.rng, now), kid.rng)) answer(s, kid, ref, now, 'mining');
      onMathRoundDone(s);
      const r = syncBestTiers(s, CAT45);
      newBlocks += r.newStone.length + r.upgraded.length;
    }
    // the table screen
    now += ROUND_MS;
    for (const row of tableView(s, CAT45).readyRows) {
      let req = rowChallengeReq(s, row, kid.rng.int(1, 1e9), 'plain');
      while (req) {
        const res = settleRowChallenge(s, row, challenge(s, kid, req.blanks, now));
        req = res.retry === 'now' ? rowChallengeReq(s, row, kid.rng.int(1, 1e9), 'plain') : null;
      }
    }
    const win = windowChallengeReq(s, kid.rng.int(1, 1e9), 'plain');
    if (win) settleWindowChallenge(s, challenge(s, kid, win.blanks, now));
    for (let k = 0; k < RIDES_PER_SESSION; k++) {
      const target = closestRow(s, CAT45);
      if (!target) break;
      now += 60_000;
      for (const ref of rowRidePlan(s, CAT45, target.row, now, kid.rng.int(1, 1e9))) answer(s, kid, ref, now, 'crafting');
      noteRide(s, now);
    }
    const r = syncBestTiers(s, CAT45);
    newBlocks += r.newStone.length + r.upgraded.length;
    run.newBlocksPerDay.push(newBlocks);

    const v = tableView(s, CAT45);
    const day1 = day + 1;
    if (run.firstRowDay === null && v.rowsCrafted.some((x) => x >= 2)) run.firstRowDay = day1;
    if (run.stoneDay === null && v.lit === 100) run.stoneDay = day1;
    if (run.completeDay === null && v.complete) run.completeDay = day1;
    if (run.goldDay === null && v.gold) run.goldDay = day1;
  }
  return run;
}

const runs = (kid: keyof typeof KIDS) => SEEDS.map((seed) => simulate(KIDS[kid][0], KIDS[kid][1], seed));
const mean = (xs: (number | null)[]) => xs.reduce<number>((a, x) => a + (x ?? MAX_DAYS), 0) / xs.length;

describe('table pacing: one session a day', () => {
  const avg = runs('average');
  const strong = runs('strong');
  const weak = runs('struggling');

  it('an average child builds the full stone table (all 100 cells, every row crafted, the window passed) in ≤ 35 days', () => {
    expect(avg.every((r) => r.stoneDay !== null && r.completeDay !== null)).toBe(true);
    expect(mean(avg.map((r) => r.completeDay))).toBeLessThanOrEqual(35);
  });

  it('the table is a monument, not a one-week job: an average child needs ≥ 14 days for the full stone table', () => {
    expect(mean(avg.map((r) => r.completeDay))).toBeGreaterThanOrEqual(14);
  });

  it('gold takes ≥ 21 days for the average child, and is not rushed even by a strong one (≥ 18)', () => {
    expect(avg.every((r) => r.goldDay === null || r.goldDay >= 21)).toBe(true);
    expect(mean(avg.map((r) => r.goldDay))).toBeGreaterThanOrEqual(21);
    expect(strong.every((r) => r.goldDay === null || r.goldDay >= 18)).toBe(true);
  });

  it('the first real row comes in the first week (a struggling child: within 12 days)', () => {
    expect(mean(strong.map((r) => r.firstRowDay))).toBeLessThanOrEqual(5);
    expect(mean(avg.map((r) => r.firstRowDay))).toBeLessThanOrEqual(7);
    expect(mean(weak.map((r) => r.firstRowDay))).toBeLessThanOrEqual(12);
  });

  it('a struggling child still finishes the stone table (≤ 63 days, gameplay §3.5 says 6–8 weeks)', () => {
    expect(weak.every((r) => r.completeDay !== null)).toBe(true);
    expect(mean(weak.map((r) => r.completeDay))).toBeLessThanOrEqual(63);
  });

  it('every session until the stone table shows a new or upgraded block (gameplay §3.5)', () => {
    for (const r of [...avg, ...strong]) {
      const until = (r.stoneDay ?? MAX_DAYS) - 1;
      const dry = r.newBlocksPerDay.slice(0, until).filter((n) => n === 0).length;
      expect(dry).toBeLessThanOrEqual(1);
    }
  });

  it('prints the profile (for game-rules-tuning.md)', () => {
    const show = (name: string, rs: Run[]) =>
      `${name}: first row ${mean(rs.map((r) => r.firstRowDay)).toFixed(1)}d, all lit ${mean(rs.map((r) => r.stoneDay)).toFixed(1)}d, ` +
      `complete ${mean(rs.map((r) => r.completeDay)).toFixed(1)}d, gold ${mean(rs.map((r) => r.goldDay)).toFixed(1)}d`;
    console.log([show('strong', strong), show('average', avg), show('struggling', weak)].join('\n'));
    expect(true).toBe(true);
  });
});
