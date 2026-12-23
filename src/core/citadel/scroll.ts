/**
 * Story scroll, the citadel boss (gameplay §3.6).
 * game-designer, task C-CIT. Pure and deterministic from the rng (as the event puzzles are).
 *
 * A dictation of the scroll's 3 connected sentences, in story order. Each sentence: 2 replays, one fix pass, and a
 * fuse at 1.5 × the dictation limit. Won with at most 2 wrong words left after the fixes. The tier is the scroll's
 * own (ScrollDef.tier): the hub offers the scrolls of the chosen tier.
 */
import type { CitadelTier, Rng, ScrollDef, ScrollPuzzle } from '../types';

export const SCROLL = {
  limitFactor: 1.5,
  replays: 2,
  fixPasses: 1,
  maxWrongWords: 2,
} as const;

export function buildScroll(scroll: ScrollDef, tier: CitadelTier, rng: Rng): ScrollPuzzle {
  void tier; void rng; // the scroll is fixed content; the signature matches the other builders
  return { scrollId: scroll.id, sentenceIds: [...scroll.sentenceIds], limitFactor: SCROLL.limitFactor, replays: SCROLL.replays };
}

/** The scroll is won when no more than SCROLL.maxWrongWords words are still wrong after the fix pass. */
export function scrollWon(wrongWordsAfterFix: number): boolean {
  return wrongWordsAfterFix <= SCROLL.maxWrongWords;
}
