import type { CheckResult, ContentItem, ExerciseAnswer, ExerciseSpec } from '../types';
import { diffLetters, diffWords, letters, matchesItem, normalizeSentence, normalizeWord, words } from '../hebrew';

/**
 * Checks a child's answer. Word exercises diff by letter index, sentence exercises by word index.
 * Final-letter errors are wrong; listed variants are right.
 */
export function checkAnswer(spec: ExerciseSpec, answer: ExerciseAnswer, item: ContentItem): CheckResult {
  const value = answer.value;
  switch (spec.type) {
    case 'missing-letter':
    case 'sound-alike': {
      const expected = normalizeWord(item.text);
      if (letters(value).length <= 1) {
        const correct = normalizeWord(value) === spec.answer;
        return { correct, expected, diff: correct ? [] : [spec.blank] };
      }
      return wordResult(value, item);
    }
    case 'pick-correct':
    case 'scramble':
    case 'hear-tiles':
    case 'hear-type':
      return item.kind === 'word' ? wordResult(value, item) : sentenceResult(value, item);
    case 'find-mob': {
      const expected = normalizeSentence(item.text);
      if (answer.kind === 'find-mob') {
        const fixed = spec.words.slice();
        if (answer.index >= 0 && answer.index < fixed.length) fixed[answer.index] = answer.value;
        const correct = answer.index === spec.wrongIndex && matchesItem(fixed.join(' '), item);
        return { correct, expected, diff: correct ? [] : [spec.wrongIndex] };
      }
      return sentenceResult(value, item);
    }
    case 'missing-word': {
      const expected = normalizeSentence(item.text);
      if (words(value).length <= 1) {
        const filled = spec.words.slice();
        filled[spec.blank] = value;
        const correct = matchesItem(filled.join(' '), item);
        return { correct, expected, diff: correct ? [] : [spec.blank] };
      }
      return sentenceResult(value, item);
    }
    case 'dictation':
    case 'broken-ai':
      return sentenceResult(value, item);
  }
}

function wordResult(value: string, item: ContentItem): CheckResult {
  const expected = normalizeWord(item.text);
  const correct = matchesItem(value, item);
  return { correct, expected, diff: correct ? [] : diffLetters(expected, value) };
}

function sentenceResult(value: string, item: ContentItem): CheckResult {
  const expected = normalizeSentence(item.text);
  const correct = matchesItem(value, item);
  return { correct, expected, diff: correct ? [] : diffWords(expected, value) };
}
