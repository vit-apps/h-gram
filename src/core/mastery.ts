import { FACT_LADDER, MATH_LADDER, SENTENCE_LADDER, WORD_LADDER } from './types';
import type { ContentItem, ExerciseType, FactStep, ItemKind, ItemProgress, MathStep, SpellTag } from './types';

/**
 * Mastery ladder + Leitner scheduling. See design/specs/game-rules-tuning.md.
 */

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

/** Leitner box → review interval. */
export const INTERVALS_MS: readonly number[] = [10 * MIN, 1 * DAY, 2 * DAY, 4 * DAY, 8 * DAY, 16 * DAY];

/** Correct answers in a row at a level before the level goes up. */
export const LEVEL_UP_STREAK = 2;
/** First-attempt answers faster than this (and correct) jump 2 levels. */
export const FAST_TRACK_MS = 8_000;
export const FAST_TRACK_LEVELS = 2;
export const MAX_BOX = INTERVALS_MS.length - 1;
/**
 * An item at this level or above counts as "learned" (boss readiness, round fill).
 * Below it, the item is still being learned.
 */
export const LEARNED_LEVEL = 2;
/**
 * A miss steps the level back only from this level up. The two recognition steps
 * (missing-letter / pick-correct, find-mob / missing-word) only lose the streak, so a
 * struggling child can't be stuck bouncing between them forever.
 */
export const DROP_FROM_LEVEL = 2;

/** Tags that make a real sound-alike trap (others fall back to scramble at word level 3). */
const NON_TRAP_TAGS: ReadonlySet<SpellTag> = new Set<SpellTag>(['basic', 'prefix', 'plural-suffix']);

export function trapTags(tags: readonly SpellTag[]): SpellTag[] {
  return tags.filter((t) => !NON_TRAP_TAGS.has(t));
}

export function ladderFor(item: Pick<ContentItem, 'kind'>): readonly ExerciseType[];
export function ladderFor(item: { kind: 'math-level' }): readonly MathStep[];
export function ladderFor(item: { kind: 'math-fact' }): readonly FactStep[];
export function ladderFor(item: { kind: ItemKind }): readonly (ExerciseType | MathStep | FactStep)[];
export function ladderFor(item: { kind: ItemKind }): readonly (ExerciseType | MathStep | FactStep)[] {
  switch (item.kind) {
    case 'word': return WORD_LADDER;
    case 'sentence': return SENTENCE_LADDER;
    case 'math-level': return MATH_LADDER;
    case 'math-fact': return FACT_LADDER;
  }
}

/** Options of applyOutcomeForKind. Word callers pass nothing and behave exactly as before. */
export interface OutcomeOptions {
  /**
   * Overrides the built-in fast-track rule (word: first attempt under FAST_TRACK_MS).
   * Math kinds have no built-in rule: their caller decides (core/math-mastery.ts isMathFastTrack).
   */
  fastTrack?: boolean;
  /** Help was used: the answer counts for the ladder (streak, level) but the Leitner box doesn't move. */
  noBoxAdvance?: boolean;
}

function typeAtLevel(item: Pick<ContentItem, 'kind' | 'tags'>, level: number): ExerciseType {
  const ladder = ladderFor(item);
  const idx = Math.max(0, Math.min(ladder.length - 1, level));
  const t = ladder[idx] as ExerciseType;
  if (t === 'sound-alike' && trapTags(item.tags).length === 0) return 'scramble';
  return t;
}

/** Exercise type for the item's current mastery level (level 0 when never seen). */
export function exerciseTypeFor(item: ContentItem, p?: ItemProgress): ExerciseType {
  return typeAtLevel(item, p?.level ?? 0);
}

/** Easier exercise used for the golden-apple recovery: ladder[max(0, level-2)]. */
export function recoveryType(item: ContentItem, p: ItemProgress): ExerciseType {
  return typeAtLevel(item, Math.max(0, p.level - 2));
}

export function newProgress(now: number): ItemProgress {
  return { level: 0, box: 0, due: now, streak: 0, seen: 0, correct: 0, wrong: 0, lastSeen: 0 };
}

/**
 * Same as applyOutcome but needs only the item kind (used when only the spec is known).
 * Math kinds (gameplay §0): the 3-step ladders, the fast-track only when `o.fastTrack`, and
 * `o.noBoxAdvance` when help was used.
 */
export function applyOutcomeForKind(
  p: ItemProgress,
  kind: ItemKind,
  correct: boolean,
  timeMs: number,
  now: number,
  o: OutcomeOptions = {},
): ItemProgress {
  const maxLevel = ladderFor({ kind }).length - 1;
  const firstAttempt = p.seen === 0;
  const wordKind = kind === 'word' || kind === 'sentence';
  const fastTrack = o.fastTrack ?? (wordKind && firstAttempt && timeMs < FAST_TRACK_MS);
  const next: ItemProgress = { ...p, seen: p.seen + 1, lastSeen: now };
  if (correct) {
    next.correct = p.correct + 1;
    if (fastTrack) {
      next.level = Math.min(maxLevel, p.level + FAST_TRACK_LEVELS);
      next.streak = 0;
    } else {
      next.streak = p.streak + 1;
      if (next.streak >= LEVEL_UP_STREAK) {
        next.level = Math.min(maxLevel, p.level + 1);
        next.streak = 0;
      }
    }
    // Leitner: only an on-time (or first) review earns a box. Extra practice before
    // the due date still climbs the ladder but doesn't push the next review further out.
    if (firstAttempt || now >= p.due) {
      // help used: reviewed again at the same box's interval, the box itself doesn't move
      next.box = o.noBoxAdvance ? p.box : Math.min(MAX_BOX, p.box + 1);
      next.due = now + (INTERVALS_MS[next.box] as number);
    }
  } else {
    next.wrong = p.wrong + 1;
    next.level = p.level >= DROP_FROM_LEVEL ? p.level - 1 : p.level;
    next.streak = 0;
    next.box = 0;
    next.due = now + (INTERVALS_MS[0] as number);
  }
  return next;
}

/**
 * Pure: returns the updated progress for one answer.
 * Correct: streak+1, level+1 at streak 2 (fast-track +2 on a quick first attempt), box+1 when on time.
 * Wrong: level-1 (only from DROP_FROM_LEVEL up), streak 0, box 0, due in 10 min. (Adding to pendingMisses is done by recordExercise.)
 */
export function applyOutcome(p: ItemProgress, item: ContentItem, correct: boolean, timeMs: number, now: number): ItemProgress {
  return applyOutcomeForKind(p, item.kind, correct, timeMs, now);
}
