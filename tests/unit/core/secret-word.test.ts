import { describe, expect, it } from 'vitest';
import {
  guessVerdict, keyStates, MAX_GUESSES, pickSecretWord, scoreGuess, secretOutcome,
} from '../../../src/core/puzzles/secret-word';
import { createRng } from '../../../src/core/rng';
import { word } from './fixtures';

describe('secret word: scoring', () => {
  it('exact hits', () => {
    expect(scoreGuess('שלום', 'שלום')).toEqual(['hit', 'hit', 'hit', 'hit']);
  });

  it('duplicate letters follow the Wordle rule (answer שלום, guess ששון)', () => {
    // ש at 0 is a hit; the second ש has no unmatched ש left in the answer → miss.
    expect(scoreGuess('שלום', 'ששון')).toEqual(['hit', 'miss', 'hit', 'miss']);
  });

  it('a near letter is counted once per unmatched answer letter', () => {
    // answer ילדה: ד in the guess at 0 → near; the second ד → miss.
    expect(scoreGuess('ילדה', 'דדאא')).toEqual(['near', 'miss', 'miss', 'miss']);
    expect(scoreGuess('ילדה', 'הדלי')).toEqual(['near', 'near', 'near', 'near']);
  });

  it('letters are compared by regular form (ם counts as מ)', () => {
    expect(scoreGuess('שלום', 'שלומ')).toEqual(['hit', 'hit', 'hit', 'hit']);
    expect(scoreGuess('מלון', 'נלום')).toEqual(['near', 'hit', 'hit', 'near']);
  });

  it('keyboard states keep the best state per regular letter, and finals colour their base', () => {
    const ks = keyStates('שלום', ['ששון', 'מלאך']);
    expect(ks.get('ש')).toBe('hit');
    expect(ks.get('ו')).toBe('hit');
    expect(ks.get('נ')).toBe('miss');
    expect(ks.get('מ')).toBe('near');
    expect(ks.get('ל')).toBe('hit');
    expect(ks.get('כ')).toBe('miss');
  });
});

describe('secret word: verdict', () => {
  it('solved only on the exact spelling', () => {
    expect(guessVerdict('שלום', 'שלום')).toBe('solved');
    expect(guessVerdict('שלום', 'שלוש')).toBe('wrong');
  });

  it("'final-form-only' for a missing final letter at the end (שלומ vs שלום)", () => {
    expect(guessVerdict('שלום', 'שלומ')).toBe('final-form-only');
  });

  it("'final-form-only' for a final letter used mid-word", () => {
    expect(guessVerdict('נמלה', 'ןמלה')).toBe('final-form-only');
    expect(guessVerdict('מלון', 'םלון')).toBe('final-form-only');
  });

  it('a wrong length is wrong', () => {
    expect(guessVerdict('שלום', 'שלו')).toBe('wrong');
  });
});

describe('secret word: picking and outcome', () => {
  it('prefers 4 letters, else 5, never other lengths', () => {
    const pool = [word('a', 'חתול'), word('b', 'ארנבת'), word('c', 'כלב'), word('d', 'שמיים')];
    for (let s = 1; s < 20; s++) expect(pickSecretWord(pool, createRng(s))?.itemId).toBe('a');
    const five = [word('b', 'ארנבת'), word('c', 'כלב')];
    expect(pickSecretWord(five, createRng(1))?.answer).toBe('ארנבת');
    expect(pickSecretWord([word('c', 'כלב'), word('e', 'מטרייה')], createRng(1))).toBeNull();
  });

  it('carries the hint as the clue and the letter count', () => {
    const p = pickSecretWord([word('a', 'חתול', { hint: 'חיה שאומרת מיאו' })], createRng(3));
    expect(p).toEqual({ itemId: 'a', answer: 'חתול', clue: 'חיה שאומרת מיאו', length: 4 });
  });

  it('1–3 guesses = correct, 4–6 = practice, unsolved = miss; 6 tries', () => {
    expect(MAX_GUESSES).toBe(6);
    expect([1, 2, 3].map(secretOutcome)).toEqual(['correct', 'correct', 'correct']);
    expect([4, 5, 6].map(secretOutcome)).toEqual(['practice', 'practice', 'practice']);
    expect(secretOutcome(null)).toBe('miss');
  });
});
