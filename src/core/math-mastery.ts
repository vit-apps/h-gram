/**
 * Math mastery: ladders and the fast-track for level and fact items (game-designer, C2; gameplay §0).
 *
 * Level items ('m-add.3') climb MATH_LADDER (guided → plain → solo), facts ('f-3x7') climb
 * FACT_LADDER (choose → type → missing). Both are stored as ordinary ItemProgress and use the word
 * island's Leitner rules (mastery.ts applyOutcomeForKind with the 'math-level' / 'math-fact' kinds),
 * so LEARNED_LEVEL = 2, LEVEL_UP_STREAK = 2 and DROP_FROM_LEVEL = 2 work unchanged: 4 correct
 * answers to learn an item, or 1 with the fast-track.
 */
import { FACT_LADDER, MATH_LADDER } from './types';
import type { FactStep, ItemKind, ItemProgress, MathItemId, MathOutcome, MathStep } from './types';

/**
 * Fast-track thresholds. Level items: under 0.6 × expected(ex) (core/timer.ts), because the word
 * island's fixed 8 s is meaningless for a 40 s vertical exercise. Facts: under 3 s.
 */
export const MATH_FAST_TRACK = { levelRatio: 0.6, factMs: 3_000 } as const;

export const isFactId = (id: string): boolean => id.startsWith('f-');

/** The progress kind of a math item id. */
export function mathKindOf(id: MathItemId): Extract<ItemKind, 'math-level' | 'math-fact'> {
  return isFactId(id) ? 'math-fact' : 'math-level';
}

export function mathLadder(id: MathItemId): readonly (MathStep | FactStep)[] {
  return isFactId(id) ? FACT_LADDER : MATH_LADDER;
}

/** The step for the item's current level (the first step when never seen). */
export function mathStepFor(id: MathItemId, p?: ItemProgress): MathStep | FactStep {
  const ladder = mathLadder(id);
  const level = Math.max(0, Math.min(ladder.length - 1, Math.floor(p?.level ?? 0)));
  return ladder[level] as MathStep | FactStep;
}

/**
 * +2 levels at once: the first-ever attempt at the item, correct, no wrong entry, no help, no reveal,
 * no timeout, not a recovery exercise, not the table challenge, and quick (facts < 3 s; others < 0.6 × expectedMs).
 * `p` is the progress as it was when the exercise was shown.
 */
export function isMathFastTrack(o: MathOutcome, p: ItemProgress, expectedMs: number): boolean {
  if (p.seen !== 0 || !o.correct || o.timedOut || o.revealed || o.helpUsed || o.wrongEntries > 0) return false;
  if (o.spec.variant === 'recovery') return false;
  // the table challenge is earned fact by fact (phase 2 §1.3): a row is never a shortcut to +2 levels
  if (o.spec.game === 'table') return false;
  if (o.spec.game === 'fact') return o.timeMs < MATH_FAST_TRACK.factMs;
  if (!Number.isFinite(expectedMs) || expectedMs <= 0) return false;
  return o.timeMs < MATH_FAST_TRACK.levelRatio * expectedMs;
}
