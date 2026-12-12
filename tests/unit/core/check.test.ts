import { describe, expect, it } from 'vitest';
import { checkAnswer } from '../../../src/core/exercises/check';
import type { ExerciseSpec } from '../../../src/core/types';
import { sentence, word } from './fixtures';

const table = word('w-table', 'שולחן', { tags: ['final-letters'] });
const mom = word('w-mom', 'אמא', { variants: ['אימא'] });
const run = sentence('s-run', 'הילד רץ לגן.', ['רץ']);
const text = (value: string) => ({ kind: 'text' as const, value });

describe('checkAnswer', () => {
  it('a final-letter error is wrong and the diff points at the last letter', () => {
    const spec: ExerciseSpec = { type: 'hear-type', itemId: table.id, answer: 'שולחן', speak: true };
    const r = checkAnswer(spec, text('שולחנ'), table);
    expect(r.correct).toBe(false);
    expect(r.expected).toBe('שולחן');
    expect(r.diff).toEqual([4]);
  });

  it('a missing mater is wrong with the diff on that letter', () => {
    const spec: ExerciseSpec = { type: 'hear-type', itemId: table.id, answer: 'שולחן', speak: true };
    const r = checkAnswer(spec, text('שלחן'), table);
    expect(r.correct).toBe(false);
    expect(r.diff).toContain(1);
  });

  it('a listed variant is correct', () => {
    const spec: ExerciseSpec = { type: 'hear-type', itemId: mom.id, answer: 'אמא', speak: true };
    expect(checkAnswer(spec, text('אימא'), mom).correct).toBe(true);
    expect(checkAnswer(spec, text('אמא'), mom).correct).toBe(true);
    expect(checkAnswer(spec, text('עמא'), mom).correct).toBe(false);
  });

  it('missing-letter accepts the letter or the full word', () => {
    const spec: ExerciseSpec = {
      type: 'missing-letter', itemId: table.id, display: ['ש', 'ו', 'ל', 'ח', '_'], blank: 4,
      options: ['ן', 'נ'], answer: 'ן', speak: true,
    };
    expect(checkAnswer(spec, text('ן'), table).correct).toBe(true);
    const wrong = checkAnswer(spec, text('נ'), table);
    expect(wrong).toEqual({ correct: false, expected: 'שולחן', diff: [4] });
    expect(checkAnswer(spec, text('שולחן'), table).correct).toBe(true);
    expect(checkAnswer(spec, text(''), table).correct).toBe(false);
  });

  it('dictation ignores punctuation and nikud, diffs by word', () => {
    const spec: ExerciseSpec = { type: 'dictation', itemId: run.id, answer: run.text, speak: true };
    expect(checkAnswer(spec, text('הַיֶּלֶד רץ, לגן'), run).correct).toBe(true);
    const r = checkAnswer(spec, text('הילד רס לגן'), run);
    expect(r).toEqual({ correct: false, expected: 'הילד רץ לגן', diff: [1] });
  });

  it('find-mob needs the right word index and the right fix', () => {
    const spec: ExerciseSpec = { type: 'find-mob', itemId: run.id, words: ['הילד', 'רס', 'לגן'], wrongIndex: 1, answer: 'רץ', speak: true };
    expect(checkAnswer(spec, { kind: 'find-mob', index: 1, value: 'רץ' }, run).correct).toBe(true);
    expect(checkAnswer(spec, { kind: 'find-mob', index: 1, value: 'רצ' }, run).correct).toBe(false);
    expect(checkAnswer(spec, { kind: 'find-mob', index: 0, value: 'רץ' }, run)).toEqual({ correct: false, expected: 'הילד רץ לגן', diff: [1] });
  });

  it('missing-word accepts the word or the whole sentence', () => {
    const spec: ExerciseSpec = { type: 'missing-word', itemId: run.id, words: ['הילד', '_', 'לגן'], blank: 1, answer: 'רץ', speak: true };
    expect(checkAnswer(spec, text('רץ'), run).correct).toBe(true);
    expect(checkAnswer(spec, text('הילד רץ לגן'), run).correct).toBe(true);
    expect(checkAnswer(spec, text('רצ'), run).diff).toEqual([1]);
  });
});
