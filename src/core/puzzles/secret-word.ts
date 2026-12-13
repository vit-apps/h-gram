import type { WordItem, Rng } from '../types';
import { letters, toRegularForm } from '../hebrew';
import type { EventWordOutcome } from '../progression';

/**
 * "המנעול הסודי": a Wordle-style lock. Pure. See design/specs/game-rules-tuning.md ("Special events").
 * Tiles are scored by regular letter form (ם counts as מ), but a solve needs the exact final form;
 * a guess that differs only in final forms gets a nudge and does not use up a try.
 */

export const MAX_GUESSES = 6;
/** Preferred lengths, in order. 4 first: the audience is 7–10 and the goal is spelling feedback, not deduction. */
export const SECRET_LENGTHS: readonly number[] = [4, 5];
/** Pick among this many of the weakest words of the chosen length. */
const PICK_WINDOW = 3;

export type TileScore = 'hit' | 'near' | 'miss';
export type GuessVerdict = 'solved' | 'final-form-only' | 'wrong';

export interface SecretWord {
  itemId: string;
  answer: string;
  clue: string;
  length: number;
}

/** pool: weakest first (core/events.ts eventPool). Prefers 4 letters, else 5; null when neither exists. */
export function pickSecretWord(pool: readonly Pick<WordItem, 'id' | 'text' | 'hint'>[], rng: Rng): SecretWord | null {
  for (const len of SECRET_LENGTHS) {
    const cands = pool.filter((w) => letters(w.text).length === len).slice(0, PICK_WINDOW);
    if (cands.length === 0) continue;
    const w = rng.pick(cands);
    return { itemId: w.id, answer: w.text, clue: w.hint ?? '', length: len };
  }
  return null;
}

const regular = (s: string): string[] => letters(s).map(toRegularForm);

/** Wordle scoring with duplicate-letter rules, by regular form. guess must have the answer's length. */
export function scoreGuess(answer: string, guess: string): TileScore[] {
  const a = regular(answer);
  const g = regular(guess);
  const out: TileScore[] = g.map((l, i) => (a[i] === l ? 'hit' : 'miss'));
  // answer letters not matched by a hit are available for 'near', each once
  const left = new Map<string, number>();
  a.forEach((l, i) => { if (g[i] !== l) left.set(l, (left.get(l) ?? 0) + 1); });
  g.forEach((l, i) => {
    if (out[i] === 'hit') return;
    const n = left.get(l) ?? 0;
    if (n > 0) { out[i] = 'near'; left.set(l, n - 1); }
  });
  return out;
}

/** 'final-form-only': same letters by regular form, only a final form is off. It uses no try. */
export function guessVerdict(answer: string, guess: string): GuessVerdict {
  const a = letters(answer);
  const g = letters(guess);
  if (g.length !== a.length) return 'wrong';
  if (g.join('') === a.join('')) return 'solved';
  return regular(guess).join('') === regular(answer).join('') ? 'final-form-only' : 'wrong';
}

const RANK: Record<TileScore, number> = { miss: 0, near: 1, hit: 2 };

/** Best state per regular letter over all scored guesses, for colouring the keyboard. */
export function keyStates(answer: string, guesses: readonly string[]): Map<string, TileScore> {
  const out = new Map<string, TileScore>();
  for (const guess of guesses) {
    const g = regular(guess);
    scoreGuess(answer, guess).forEach((sc, i) => {
      const l = g[i] as string;
      const cur = out.get(l);
      if (!cur || RANK[sc] > RANK[cur]) out.set(l, sc);
    });
  }
  return out;
}

/** Mastery outcome: solved in 1–3 guesses = correct, 4–6 = practice, unsolved (null) = miss. */
export function secretOutcome(solvedAtGuess: number | null): EventWordOutcome {
  if (solvedAtGuess === null) return 'miss';
  return solvedAtGuess <= 3 ? 'correct' : 'practice';
}
