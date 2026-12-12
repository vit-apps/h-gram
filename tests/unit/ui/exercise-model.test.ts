import { describe, expect, it } from 'vitest';
import { checkAnswer } from '../../../src/core/exercises/check';
import { generateExercise } from '../../../src/core/exercises/generate';
import { createRng } from '../../../src/core/rng';
import type { ContentItem, ExerciseType } from '../../../src/core/types';
import {
  TextBuffer, TileTray, diffSegments, findMobCorrectWord, makeAnswerFor, splitForDiff,
} from '../../../src/ui/exercise-model';

describe('TextBuffer', () => {
  it('inserts at the caret and deletes backwards', () => {
    const b = new TextBuffer('שלחן');
    expect(b.value()).toBe('שלחן');
    b.setCaret(1); // after ש
    b.insert('ו');
    expect(b.toString()).toBe('שולחן');
    expect(b.caret).toBe(2);
    b.backspace();
    expect(b.toString()).toBe('שלחן');
  });

  it('tapping letter k then backspace removes exactly that letter', () => {
    const b = new TextBuffer('שולחנ');
    b.setCaret(5); // after the wrong final נ (index 4)
    b.backspace();
    b.insert('ן');
    expect(b.toString()).toBe('שולחן');
  });

  it('keeps the caret in range', () => {
    const b = new TextBuffer('אב');
    b.setCaret(99);
    expect(b.caret).toBe(2);
    b.setCaret(-5);
    expect(b.caret).toBe(0);
    expect(b.backspace()).toBe(false);
  });

  it('refuses leading and double spaces and trims the value', () => {
    const b = new TextBuffer('');
    expect(b.insert(' ')).toBe(false);
    b.insert('א');
    expect(b.insert(' ')).toBe(true);
    expect(b.insert(' ')).toBe(false);
    b.insert('ב');
    b.insert(' ');
    expect(b.value()).toBe('א ב');
  });

  it('respects the max length', () => {
    const b = new TextBuffer('', 3);
    ['א', 'ב', 'ג', 'ד'].forEach((c) => b.insert(c));
    expect(b.toString()).toBe('אבג');
  });
});

describe('TileTray', () => {
  it('handles repeated letters by id', () => {
    const t = new TileTray(['ל', 'ל', 'ה']);
    expect(t.place(1)).toBe(true);
    expect(t.place(1)).toBe(false);
    t.place(0);
    expect(t.value()).toBe('לל');
    expect(t.tray().map((x) => x.id)).toEqual([2]);
    expect(t.complete()).toBe(false);
    t.place(2);
    expect(t.complete()).toBe(true);
    t.remove(1);
    expect(t.value()).toBe('לה');
    t.clear();
    expect(t.value()).toBe('');
  });
});

describe('diff display', () => {
  it('splits words by letter and sentences by word', () => {
    expect(splitForDiff('שולחן')).toEqual({ units: ['ש', 'ו', 'ל', 'ח', 'ן'], byWord: false });
    expect(splitForDiff('הילד רץ').byWord).toBe(true);
  });
  it('marks the differing positions', () => {
    const { segments } = diffSegments('שולחן', [1]);
    expect(segments.map((s) => s.bad)).toEqual([false, true, false, false, false]);
    const w = diffSegments('הילד רץ מהר', [2]);
    expect(w.segments.map((s) => s.text)).toEqual(['הילד', 'רץ', 'מהר']);
    expect(w.segments[2]?.bad).toBe(true);
  });
});

const WORD: ContentItem = {
  kind: 'word', id: 'w-shulchan', text: 'שולחן', speak: 'שֻׁלְחָן', hint: 'עומדים סביבו בארוחה',
  grade: 3, biome: 'meadow', tags: ['final-letters', 'male-haser'], source: 'builtin',
};
const SENTENCE: ContentItem = {
  kind: 'sentence', id: 's-1', text: 'הילד אוכל תפוח אדום', focus: ['תפוח'],
  grade: 3, biome: 'meadow', tags: ['basic'], source: 'builtin',
};
const TYPES: [ExerciseType, ContentItem][] = [
  ['missing-letter', WORD], ['pick-correct', WORD], ['scramble', WORD], ['sound-alike', WORD],
  ['hear-tiles', WORD], ['hear-type', WORD],
  ['find-mob', SENTENCE], ['missing-word', SENTENCE], ['dictation', SENTENCE], ['broken-ai', SENTENCE],
];

describe('makeAnswerFor (test hook answers, through the real core checker)', () => {
  for (const [type, item] of TYPES) {
    it(`${type}: correct passes, wrong fails`, () => {
      const spec = generateExercise(item, type, { rng: createRng(7), pool: [WORD, SENTENCE], tts: true });
      expect(checkAnswer(spec, makeAnswerFor(spec, true), item).correct).toBe(true);
      expect(checkAnswer(spec, makeAnswerFor(spec, false), item).correct).toBe(false);
    });
  }

  it('find-mob accepts a sentence-valued answer', () => {
    const spec = generateExercise(SENTENCE, 'find-mob', { rng: createRng(3), pool: [], tts: true });
    if (spec.type !== 'find-mob') throw new Error('type');
    expect(findMobCorrectWord({ ...spec, answer: 'הילד אוכל תפוח אדום' })).toBe(SENTENCE.text.split(' ')[spec.wrongIndex]);
  });
});
