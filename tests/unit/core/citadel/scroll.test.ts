import { describe, expect, it } from 'vitest';
import { buildScroll, SCROLL as RULES, scrollWon } from '../../../../src/core/citadel/scroll';
import { rng, SCROLL } from './fixtures';

describe('buildScroll', () => {
  it('the 3 sentences in story order, the fuse at 1.5 × the dictation limit, 2 replays per sentence', () => {
    for (const tier of ['stone', 'iron', 'diamond'] as const) {
      expect(buildScroll(SCROLL, tier, rng(1))).toEqual({
        scrollId: 'sc-sea', sentenceIds: ['s-n1', 's-n2', 's-n3'], limitFactor: 1.5, replays: 2,
      });
    }
    expect(RULES.limitFactor).toBe(1.5);
    expect(RULES.replays).toBe(2);
  });

  it('deterministic and never shares the def\'s array', () => {
    const a = buildScroll(SCROLL, 'stone', rng(1));
    a.sentenceIds.push('x');
    expect(SCROLL.sentenceIds).toHaveLength(3);
    expect(buildScroll(SCROLL, 'stone', rng(2))).toEqual(buildScroll(SCROLL, 'stone', rng(3)));
  });
});

describe('scrollWon', () => {
  it('won with at most 2 wrong words after the fix pass', () => {
    expect([0, 1, 2, 3, 7].map(scrollWon)).toEqual([true, true, true, false, false]);
    expect(RULES.maxWrongWords).toBe(2);
  });
});
