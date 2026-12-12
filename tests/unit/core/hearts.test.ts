import { describe, expect, it } from 'vitest';
import { canFight, gainHeart, heartsAtStake, loseHeart, mustRest } from '../../../src/core/hearts';
import { addInv } from '../../../src/core/economy';
import { MAX_HEARTS } from '../../../src/core/types';
import { state } from './fixtures';

describe('hearts', () => {
  it('a wrong answer loses one heart, never below 0', () => {
    const s = state();
    expect(loseHeart(s, { shieldUsedThisRound: false })).toEqual({ lost: true, shieldUsed: false });
    expect(s.hearts).toBe(MAX_HEARTS - 1);
    s.hearts = 0;
    expect(loseHeart(s, { shieldUsedThisRound: false }).lost).toBe(false);
    expect(s.hearts).toBe(0);
  });

  it('the shield absorbs the first mistake of the round only', () => {
    const s = state();
    addInv(s, 'shield', 1);
    const first = loseHeart(s, { shieldUsedThisRound: false });
    expect(first).toEqual({ lost: false, shieldUsed: true });
    expect(s.hearts).toBe(5);
    const second = loseHeart(s, { shieldUsedThisRound: true });
    expect(second).toEqual({ lost: true, shieldUsed: false });
    expect(s.hearts).toBe(4);
  });

  it('mustRest at 0; mobs/boss need hearts', () => {
    const s = state();
    expect(mustRest(s)).toBe(false);
    expect(canFight(s)).toBe(true);
    s.hearts = 0;
    expect(mustRest(s)).toBe(true);
    expect(canFight(s)).toBe(false);
  });

  it('gain is capped at 5', () => {
    const s = state();
    s.hearts = 4;
    gainHeart(s);
    expect(s.hearts).toBe(5);
    gainHeart(s);
    expect(s.hearts).toBe(5);
  });

  it('hearts are at stake everywhere except recovery', () => {
    expect(heartsAtStake('mining')).toBe(true);
    expect(heartsAtStake('crafting')).toBe(true);
    expect(heartsAtStake('mob')).toBe(true);
    expect(heartsAtStake('boss')).toBe(true);
    expect(heartsAtStake('quest')).toBe(true);
    expect(heartsAtStake('recovery')).toBe(false);
  });

  it('nothing is lost at 0 hearts: inventory stays', () => {
    const s = state();
    const inv = { ...s.inventory };
    for (let i = 0; i < 8; i++) loseHeart(s, { shieldUsedThisRound: true });
    expect(s.hearts).toBe(0);
    expect(s.inventory).toEqual(inv);
  });
});
