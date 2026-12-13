import type { Rng, WordItem } from '../types';
import { letters, normalizeWord, toFinalForm, toRegularForm } from '../hebrew';
import type { EventWordOutcome } from '../progression';

/**
 * "הסוחר הנודד": a word-wheel letter chest. Pure. See design/specs/game-rules-tuning.md ("Special events").
 * The trader spills the letters of one seed word (regular forms, shuffled); the child builds the seed and
 * 2–4 shorter bank words whose letters fit inside it. The last letter of a build is finalized automatically,
 * because a tile is shared between words and a final tile can't be reused mid-word.
 */

export const CHEST = {
  minLetters: 4,
  maxLetters: 6,
  minTargets: 3,
  maxTargets: 5,
  /** Shortest target word. */
  minTargetLetters: 3,
  /** Seeds are tried weakest-first with this much rank jitter, so the same weak word doesn't always lead. */
  seedJitter: 4,
} as const;

export interface ChestTarget {
  itemId: string;
  /** The item's text (shown in the slot once found or revealed). */
  answer: string;
  /** The text plus every variant that fits the tiles. */
  accepted: string[];
  clue: string;
  /** Slot length: letters of the text. */
  length: number;
  /** From the child's known words (false = a wider-pool word met here for the first time). */
  known: boolean;
}

export interface LetterChest {
  /** Regular letter forms, shuffled; exactly the seed word's letters. */
  letters: string[];
  /** targets[0] is the seed (the longest). At least one target is a known word. */
  targets: ChestTarget[];
}

type ChestWord = Pick<WordItem, 'id' | 'text' | 'hint' | 'variants'>;

const regular = (s: string): string[] => letters(s).map(toRegularForm);

function counts(ls: readonly string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of ls) m.set(l, (m.get(l) ?? 0) + 1);
  return m;
}

function fitsIn(word: readonly string[], tiles: Map<string, number>): boolean {
  const need = counts(word);
  for (const [l, n] of need) if ((tiles.get(l) ?? 0) < n) return false;
  return true;
}

const singleWord = (s: string) => /^[א-ת]+$/.test(s);

function target(w: ChestWord, tiles: Map<string, number>, known: boolean): ChestTarget {
  const accepted = [w.text, ...(w.variants ?? []).filter((v) => singleWord(v) && v !== w.text && fitsIn(regular(v), tiles))];
  return { itemId: w.id, answer: w.text, accepted, clue: w.hint ?? '', length: letters(w.text).length, known };
}

/**
 * pool: the child's known event words, weakest first. wider: other eligible words that may fill up
 * the targets when the known pool has too few words inside the seed (known words are always used first).
 * Seeds come from the known pool first; a wider-pool seed is used only when it holds at least one known word.
 * Returns null when no seed of 4–6 letters holds at least 2 other words.
 */
export function buildLetterChest(pool: readonly ChestWord[], rng: Rng, wider: readonly ChestWord[] = []): LetterChest | null {
  const sized = (w: ChestWord) => { const n = letters(w.text).length; return n >= CHEST.minLetters && n <= CHEST.maxLetters; };
  const poolIds = new Set(pool.map((w) => w.id));
  const extra = rng.shuffle(wider.filter((w) => !poolIds.has(w.id)));
  // known seeds first (weakest first, jittered); then wider seeds, which must hold at least one known word
  const seeds = [
    ...pool.map((w, i) => ({ w, key: i + rng.next() * CHEST.seedJitter, known: true })).filter((x) => sized(x.w)).sort((a, b) => a.key - b.key),
    ...extra.filter(sized).map((w) => ({ w, key: 0, known: false })),
  ];

  for (const { w: seed, known: seedKnown } of seeds) {
    const n = letters(seed.text).length;
    const tiles = counts(regular(seed.text));
    const texts = new Set([seed.text, ...(seed.variants ?? [])]);
    const chosen: ChestTarget[] = [target(seed, tiles, seedKnown)];
    const tryAdd = (w: ChestWord, known: boolean) => {
      if (chosen.length >= CHEST.maxTargets || w.id === seed.id) return;
      const len = letters(w.text).length;
      if (len < CHEST.minTargetLetters || len > n || texts.has(w.text)) return;
      if (!fitsIn(regular(w.text), tiles)) return;
      const t = target(w, tiles, known);
      if (t.accepted.some((a) => texts.has(a))) return;
      for (const a of t.accepted) texts.add(a);
      chosen.push(t);
    };
    for (const w of pool) tryAdd(w, true);
    for (const w of extra) tryAdd(w, false);
    if (chosen.length < CHEST.minTargets || !chosen.some((t) => t.known)) continue;
    return { letters: shuffleAway(regular(seed.text), rng), targets: chosen };
  }
  return null;
}

/** Shuffle so the tiles don't spell the seed in order (when the letters allow it). */
function shuffleAway(ls: string[], rng: Rng): string[] {
  const orig = ls.join('');
  for (let i = 0; i < 12; i++) {
    const s = rng.shuffle(ls);
    if (s.join('') !== orig) return s;
  }
  return ls.slice();
}

export type ChestWordStatus = { kind: 'found'; index: number } | { kind: 'already'; index: number } | { kind: 'none' };

/** Built letters → text with the last letter finalized (שלומ → שלום). */
export function finalizeBuilt(built: string | readonly string[]): string {
  const raw = typeof built === 'string' ? built : built.join('');
  return toFinalForm(regular(normalizeWord(raw)).join(''));
}

/**
 * What a build means: a new target, a target already found, or nothing.
 * 'none' is never a mistake: the child may have built a real word the bank doesn't hold.
 */
export function chestWordStatus(chest: LetterChest, built: string | readonly string[], found: readonly number[] = []): ChestWordStatus {
  const text = finalizeBuilt(built);
  const index = chest.targets.findIndex((t) => t.accepted.includes(text));
  if (index < 0) return { kind: 'none' };
  return found.includes(index) ? { kind: 'already', index } : { kind: 'found', index };
}

/** Index of the newly found target, or -1 (no target, or one already found). Never recorded as a miss. */
export function matchChestWord(chest: LetterChest, built: string | readonly string[], found: readonly number[] = []): number {
  const st = chestWordStatus(chest, built, found);
  return st.kind === 'found' ? st.index : -1;
}

/**
 * Mastery outcome of one target: found without reveal = correct; revealed (or never found) = miss,
 * except a wider-pool word the child had never met, which counts as practice.
 */
export function chestOutcome(t: { found: boolean; revealed: boolean; known: boolean }): EventWordOutcome {
  if (t.found && !t.revealed) return 'correct';
  return t.known ? 'miss' : 'practice';
}
