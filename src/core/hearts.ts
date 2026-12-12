import type { ExerciseContext, SaveState } from './types';
import { MAX_HEARTS } from './types';
import { hasTool } from './economy';

/** Hearts are lost on wrong answers in every context except recovery. */
export function heartsAtStake(context: ExerciseContext): boolean {
  return context !== 'recovery';
}

/**
 * Wrong answer: lose 1 heart, unless a shield is owned and it hasn't been used this round
 * (the shield absorbs the round's first mistake). Never goes below 0.
 */
export function loseHeart(state: SaveState, ctx: { shieldUsedThisRound: boolean }): { lost: boolean; shieldUsed: boolean } {
  if (hasTool(state, 'shield') && !ctx.shieldUsedThisRound) return { lost: false, shieldUsed: true };
  if (state.hearts <= 0) return { lost: false, shieldUsed: false };
  state.hearts -= 1;
  return { lost: true, shieldUsed: false };
}

export function gainHeart(state: SaveState): void {
  state.hearts = Math.min(MAX_HEARTS, state.hearts + 1);
}

/** 0 hearts → the recovery ("rest") screen is forced; mobs and the boss can't be engaged. */
export function mustRest(state: SaveState): boolean {
  return state.hearts <= 0;
}

/** Mobs and the boss need at least one heart. */
export function canFight(state: SaveState): boolean {
  return state.hearts > 0;
}
