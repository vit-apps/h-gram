import type { WordItem } from '../core/types';
import { WORDS } from './bank-words';

/**
 * Built-in words kept out of the event word games (crossword, secret word,
 * letter chest). The UI passes NO_PUZZLE to the core pool/build functions;
 * core never imports content.
 *
 * - Items with accepted variants: a grid cell or a tile row can check only one
 *   spelling, and marking a valid variant wrong would teach a falsehood.
 * - Prefix-tagged items (לבית, לחנות, במערה…): they answer a question rather
 *   than name a thing, so they make confusing crossword answers and secret words.
 *   Computed from the tag, so new prefix words are covered automatically.
 * - A later item with the same text as an earlier one (the pool de-duplicates
 *   by text anyway; this keeps the review honest).
 * - Hand-picked words whose hint can't stand alone as a crossword clue.
 */

/** Hint is a synonym that also fits another common answer, or is too abstract for a clue. */
const WEAK_CLUE: Record<string, string> = {
  'w-caves-107': 'הרמז "בפנים" מתאים גם לתשובה אחרת',
  'w-fire-43': 'הרמז מופשט מדי לתשבץ',
};

function reasonsFor(words: readonly WordItem[]): Record<string, string> {
  const out: Record<string, string> = {};
  const seenText = new Set<string>();
  for (const w of words) {
    const why: string[] = [];
    if ((w.variants?.length ?? 0) > 0) why.push('יש לה כתיב נוסף');
    if (w.tags.includes('prefix')) why.push('מילה עם אות שימוש');
    if (seenText.has(w.text)) why.push('אותה מילה כבר במאגר');
    const weak = WEAK_CLUE[w.id];
    if (weak) why.push(weak);
    seenText.add(w.text);
    if (why.length > 0) out[w.id] = why.join(', ');
  }
  return out;
}

/** Item id → Hebrew reason, for the content review. */
export const NO_PUZZLE_REASONS: Readonly<Record<string, string>> = reasonsFor(WORDS);

/** Item ids that never appear in an event word game. */
export const NO_PUZZLE: readonly string[] = Object.keys(NO_PUZZLE_REASONS);
