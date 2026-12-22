/**
 * Recording one math exercise, and the §0.1 vertical rule shared by the column and tower UIs
 * (game-designer, C2; gameplay §0, §3.3).
 */
import type { ExerciseContext, MathItemId, MathOutcome, SaveState } from './types';
import { applyAnswer, HEARTS_REGEN } from './progression';
import { newProgress } from './mastery';
import { isFactId, isMathFastTrack, mathKindOf } from './math-mastery';
import { expectedMs } from './timer';

/** XP per correct math answer (gameplay §3.3): a 3 s fact earns less than a 40 s column; mul.3–4 earn most. */
export const MATH_XP = { fact: 1, level: 2, bigMul: 3 } as const;

const BIG_MUL = /^m-mul\.(3|4)$/;

/** XP of one correct answer for the item (core/math-economy.ts mathXp uses the same numbers). */
export function mathXpOf(id: MathItemId): number {
  if (isFactId(id)) return MATH_XP.fact;
  return BIG_MUL.test(id) ? MATH_XP.bigMul : MATH_XP.level;
}

/**
 * Records one answered math exercise through progression.ts applyAnswer (the word island's single
 * bookkeeping path): mastery on the math ladders (fast-track per isMathFastTrack with
 * timer.ts expectedMs, no box advance when help was used), the current island's pendingMisses on a
 * miss (not when the item is a current mob), XP (mathXpOf), heart points (fact 1, other 2), totals,
 * today's DailyStat and the streak.
 *
 * - A timeout is a miss even if `correct` is set.
 * - context 'recovery', or a 'recovery' variant exercise: stats and streak only.
 * - context 'warmup' (math boss charge-up): recorded like any other answer; a miss goes to tonight's misses.
 * Hearts are not touched here except by regen: losing a heart is the caller's (hearts.ts loseHeart).
 * Timer adaptation is the caller's too (timer.ts recordTimerSample / onTimeout / onTimedWrong).
 */
export function recordMathExercise(state: SaveState, o: MathOutcome, now: number, opts: { context: ExerciseContext }): void {
  const id = o.spec.itemId;
  const correct = o.correct && !o.timedOut;
  const statsOnly = opts.context === 'recovery' || o.spec.variant === 'recovery';
  const p = state.progress[id] ?? newProgress(now);
  const fastTrack = correct && !statsOnly && isMathFastTrack({ ...o, correct }, p, expectedMs(o.spec));
  applyAnswer(state, {
    id,
    kind: mathKindOf(id),
    correct,
    timeMs: o.timeMs,
    masteryTimeMs: o.timeMs,
    statsOnly,
    points: isFactId(id) ? HEARTS_REGEN.factPoints : HEARTS_REGEN.points,
    xp: mathXpOf(id),
    mastery: { fastTrack, noBoxAdvance: o.helpUsed },
  }, now);
}

// ───────────── §0.1 the vertical rule ─────────────

/** §0.1: ≤ 1 wrong digit is still correct; the 2nd wrong in one cell reveals it (miss); 3 wrong in total is a miss. */
export const VERTICAL_RULE = { okWrong: 1, revealAfterWrongInCell: 2, missAfterWrongTotal: 3 } as const;

export interface VerticalAttemptState {
  wrongTotal: number;
  wrongByCell: Record<string, number>;
  /** The cell whose digit was revealed (2nd wrong there). */
  revealedCell?: string;
  verdict: 'going' | 'miss';
}

/** The state before the first entry. */
export function newVerticalAttempt(): VerticalAttemptState {
  return { wrongTotal: 0, wrongByCell: {}, verdict: 'going' };
}

/**
 * Pure reducer: one entry (ok or wrong) in the cell `cellKey` (any stable key, e.g. 'r0' or 'f1:2').
 * A right entry changes nothing. A wrong one counts; the 2nd wrong in the same cell reveals that
 * digit and ends the exercise as a miss, and so does the 3rd wrong in total. After a miss, entries
 * are ignored. Two wrongs in different cells don't stop the child, but the finish is not correct
 * (verticalResult).
 */
export function verticalAttempt(s: VerticalAttemptState, cellKey: string, ok: boolean): VerticalAttemptState {
  if (s.verdict === 'miss' || ok) return s;
  const inCell = (s.wrongByCell[cellKey] ?? 0) + 1;
  const next: VerticalAttemptState = {
    ...s,
    wrongTotal: s.wrongTotal + 1,
    wrongByCell: { ...s.wrongByCell, [cellKey]: inCell },
  };
  if (inCell >= VERTICAL_RULE.revealAfterWrongInCell) return { ...next, revealedCell: cellKey, verdict: 'miss' };
  if (next.wrongTotal >= VERTICAL_RULE.missAfterWrongTotal) return { ...next, verdict: 'miss' };
  return next;
}

/** The outcome of a finished (or stopped) vertical exercise: correct iff no miss and ≤ okWrong wrong digits. */
export function verticalResult(s: VerticalAttemptState): { correct: boolean; revealed: boolean } {
  return {
    correct: s.verdict === 'going' && s.wrongTotal <= VERTICAL_RULE.okWrong,
    revealed: s.revealedCell !== undefined,
  };
}
