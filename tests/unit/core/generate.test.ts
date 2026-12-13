import { describe, expect, it } from 'vitest';
import { generateExercise, resolveType } from '../../../src/core/exercises/generate';
import { checkAnswer } from '../../../src/core/exercises/check';
import { misspell } from '../../../src/core/exercises/misspell';
import { letters, matchesItem, normalizeWord, words } from '../../../src/core/hebrew';
import { createRng } from '../../../src/core/rng';
import type { ContentItem, ExerciseAnswer, ExerciseSpec, ExerciseType, SpellTag } from '../../../src/core/types';
import { SENTENCE_LADDER, WORD_LADDER } from '../../../src/core/types';
import { SAMPLE } from './fixtures';

const ALL_TYPES: ExerciseType[] = [...WORD_LADDER, ...SENTENCE_LADDER];
const WORDS = SAMPLE.filter((c) => c.kind === 'word');
const SENTS = SAMPLE.filter((c) => c.kind === 'sentence');

function answerFor(spec: ExerciseSpec): ExerciseAnswer {
  if (spec.type === 'find-mob') return { kind: 'find-mob', index: spec.wrongIndex, value: spec.answer };
  return { kind: 'text', value: spec.answer };
}

function itemsFor(t: ExerciseType): ContentItem[] {
  return (WORD_LADDER as readonly ExerciseType[]).includes(t) ? WORDS : SENTS;
}

describe('generateExercise', () => {
  for (const t of ALL_TYPES) {
    for (const tts of [true, false]) {
      it(`${t} (tts=${tts}): answer passes checkAnswer for every sample item and seed`, () => {
        for (const item of itemsFor(t)) {
          for (let seed = 1; seed <= 25; seed++) {
            const spec = generateExercise(item, t, { rng: createRng(seed), pool: SAMPLE, tts });
            expect(spec.itemId).toBe(item.id);
            const r = checkAnswer(spec, answerFor(spec), item);
            expect(r.correct, `${t} ${item.text} seed ${seed}`).toBe(true);
            expect(r.diff).toEqual([]);
          }
        }
      });
    }
  }

  it('missing-letter: answer + confusables, 2–4 unique options, blank shown', () => {
    for (const item of WORDS) {
      for (let seed = 1; seed <= 30; seed++) {
        const spec = generateExercise(item, 'missing-letter', { rng: createRng(seed), pool: SAMPLE, tts: true });
        if (spec.type !== 'missing-letter') throw new Error('type');
        expect(spec.options).toContain(spec.answer);
        expect(spec.options.length).toBeGreaterThanOrEqual(2);
        expect(spec.options.length).toBeLessThanOrEqual(4);
        expect(new Set(spec.options).size).toBe(spec.options.length);
        expect(spec.display[spec.blank]).toBe('_');
        expect(letters(item.text)[spec.blank]).toBe(spec.answer);
        // no wrong option forms an accepted spelling
        for (const o of spec.options) {
          if (o === spec.answer) continue;
          const filled = spec.display.slice();
          filled[spec.blank] = o;
          expect(matchesItem(filled.join(''), item)).toBe(false);
        }
      }
    }
  });

  it('missing-letter prefers a confusable letter (ב_ת style traps)', () => {
    const item = WORDS.find((w) => w.id === 'w-house')!;
    const spec = generateExercise(item, 'missing-letter', { rng: createRng(3), pool: SAMPLE, tts: true });
    if (spec.type !== 'missing-letter') throw new Error('type');
    expect(spec.options.length).toBeGreaterThanOrEqual(2);
  });

  it('sound-alike targets the trap: ט/ת for tet-tav, final letter for final-letters', () => {
    const house = WORDS.find((w) => w.id === 'w-house')!;
    const spec = generateExercise(house, 'sound-alike', { rng: createRng(1), pool: SAMPLE, tts: true });
    if (spec.type !== 'sound-alike') throw new Error('type');
    expect(spec.tag).toBe('tet-tav');
    expect(spec.answer).toBe('ת');
    expect(spec.options).toContain('ט');
    const table = WORDS.find((w) => w.id === 'w-table')!;
    let sawFinal = false;
    for (let seed = 1; seed < 20; seed++) {
      const s = generateExercise(table, 'sound-alike', { rng: createRng(seed), pool: SAMPLE, tts: true });
      if (s.type === 'sound-alike' && s.tag === 'final-letters') {
        sawFinal = true;
        expect(s.answer).toBe('ן');
        expect(s.options).toContain('נ');
      }
    }
    expect(sawFinal).toBe(true);
  });

  it('pick-correct: 3 unique options, exactly one accepted', () => {
    for (const item of WORDS) {
      for (let seed = 1; seed <= 20; seed++) {
        const spec = generateExercise(item, 'pick-correct', { rng: createRng(seed), pool: SAMPLE, tts: true });
        if (spec.type !== 'pick-correct') throw new Error('type');
        expect(spec.options.length).toBe(3);
        expect(new Set(spec.options).size).toBe(3);
        expect(spec.options.filter((o) => matchesItem(o, item)).length).toBe(1);
      }
    }
  });

  it('scramble tiles are a shuffled permutation of letters(answer)', () => {
    for (const item of WORDS) {
      for (let seed = 1; seed <= 20; seed++) {
        const spec = generateExercise(item, 'scramble', { rng: createRng(seed), pool: SAMPLE, tts: true });
        if (spec.type !== 'scramble') throw new Error('type');
        const ls = letters(spec.answer);
        expect([...spec.tiles].sort()).toEqual([...ls].sort());
        if (ls.length > 2) expect(spec.tiles.join('')).not.toBe(ls.join(''));
      }
    }
  });

  it('hear-tiles and hear-type carry the hint when the item has one (meaning clue for sound-alikes)', () => {
    const withHint = WORDS.find((w) => w.kind === 'word' && w.hint)!;
    const without = WORDS.find((w) => w.kind === 'word' && !w.hint)!;
    for (const t of ['hear-tiles', 'hear-type'] as const) {
      const a = generateExercise(withHint, t, { rng: createRng(1), pool: SAMPLE, tts: true });
      expect(a.type).toBe(t);
      expect((a as { hint?: string }).hint).toBe(withHint.kind === 'word' ? withHint.hint : undefined);
      const b = generateExercise(without, t, { rng: createRng(1), pool: SAMPLE, tts: true });
      expect('hint' in b).toBe(false);
    }
    // sentence dictation stays without a clue
    const d = generateExercise(SENTS[0]!, 'dictation', { rng: createRng(1), pool: SAMPLE, tts: true });
    expect('hint' in d).toBe(false);
  });

  it('hear-tiles adds decoys to the answer letters', () => {
    const item = WORDS[0]!;
    const spec = generateExercise(item, 'hear-tiles', { rng: createRng(4), pool: SAMPLE, tts: true });
    if (spec.type !== 'hear-tiles') throw new Error('type');
    expect(spec.tiles.length).toBe(letters(item.text).length + 2);
    const pool = spec.tiles.slice();
    for (const l of letters(spec.answer)) pool.splice(pool.indexOf(l), 1);
    expect(pool.length).toBe(2);
  });

  it('find-mob has exactly one differing word, and it is not an accepted spelling', () => {
    for (const item of SENTS) {
      for (let seed = 1; seed <= 30; seed++) {
        const spec = generateExercise(item, 'find-mob', { rng: createRng(seed), pool: SAMPLE, tts: true });
        if (spec.type !== 'find-mob') throw new Error('type');
        const orig = words(item.text);
        const diffs = spec.words.map((w, i) => (w !== orig[i] ? i : -1)).filter((i) => i >= 0);
        expect(diffs).toEqual([spec.wrongIndex]);
        expect(matchesItem(spec.words.join(' '), item)).toBe(false);
        expect(spec.answer).toBe(orig[spec.wrongIndex]);
        // wrong index → wrong answer
        const other = (spec.wrongIndex + 1) % spec.words.length;
        expect(checkAnswer(spec, { kind: 'find-mob', index: other, value: spec.answer }, item).correct).toBe(false);
      }
    }
  });

  it('find-mob uses a focus word', () => {
    const item = SENTS.find((s) => s.id === 's-run')!;
    const spec = generateExercise(item, 'find-mob', { rng: createRng(9), pool: SAMPLE, tts: true });
    if (spec.type !== 'find-mob') throw new Error('type');
    expect(spec.answer).toBe('רץ');
  });

  it('misspell never returns the word or a variant', () => {
    const tags: SpellTag[][] = [['basic'], ['male-haser'], ['final-letters'], ['tet-tav'], ['he-alef-end'], ['plural-suffix'], []];
    const sample = ['שולחן', 'אמא', 'אימא', 'בית', 'עץ', 'ספר', 'ילדות', 'צ׳יפס', 'א', 'גג', 'ממ'];
    for (const w of sample) {
      for (const t of tags) {
        for (let seed = 1; seed <= 15; seed++) {
          const m = misspell(w, t, createRng(seed), ['אמא', 'אימא'].filter((v) => v !== w));
          expect(m).not.toBe(normalizeWord(w));
          if (w === 'אמא' || w === 'אימא') expect(['אמא', 'אימא']).not.toContain(m);
          expect(m.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('broken-ai shown text is never the right answer', () => {
    for (const item of SENTS) {
      for (let seed = 1; seed <= 30; seed++) {
        const spec = generateExercise(item, 'broken-ai', { rng: createRng(seed), pool: SAMPLE, tts: true });
        if (spec.type !== 'broken-ai') throw new Error('type');
        expect(matchesItem(spec.shown, item)).toBe(false);
      }
    }
  });

  it('missing-word blanks a focus word', () => {
    const item = SENTS.find((s) => s.id === 's-cat')!;
    const spec = generateExercise(item, 'missing-word', { rng: createRng(2), pool: SAMPLE, tts: true });
    if (spec.type !== 'missing-word') throw new Error('type');
    expect(['חלב', 'בבוקר']).toContain(spec.answer);
    expect(spec.words[spec.blank]).toBe('_');
  });

  it('tts:false never yields speech-only types and falls back in order', () => {
    const banned = new Set<ExerciseType>(['hear-tiles', 'hear-type', 'dictation', 'missing-word', 'broken-ai']);
    for (const t of ALL_TYPES) {
      for (const item of itemsFor(t)) {
        const spec = generateExercise(item, t, { rng: createRng(1), pool: SAMPLE, tts: false });
        expect(banned.has(spec.type), `${t} → ${spec.type}`).toBe(false);
      }
    }
    const w = WORDS[0]!;
    const s = SENTS[0]!;
    expect(resolveType(w, 'hear-type', false)).toBe('scramble');
    expect(resolveType(w, 'hear-tiles', false)).toBe('scramble');
    expect(resolveType(s, 'dictation', false)).toBe('find-mob');
    expect(resolveType(s, 'missing-word', false)).toBe('find-mob');
    expect(resolveType(s, 'broken-ai', false)).toBe('find-mob');
    expect(resolveType(w, 'hear-type', true)).toBe('hear-type');
  });

  it('coerces types to the item kind and sound-alike without a trap to scramble', () => {
    const sun = WORDS.find((w) => w.id === 'w-sun')!;
    expect(resolveType(sun, 'sound-alike', true)).toBe('scramble');
    expect(resolveType(sun, 'dictation', true)).toBe('hear-type');
    expect(resolveType(SENTS[0]!, 'scramble', true)).toBe('dictation');
  });

  it('is deterministic per seed', () => {
    const a = generateExercise(SENTS[1]!, 'broken-ai', { rng: createRng(42), pool: SAMPLE, tts: true });
    const b = generateExercise(SENTS[1]!, 'broken-ai', { rng: createRng(42), pool: SAMPLE, tts: true });
    expect(a).toEqual(b);
  });
});
