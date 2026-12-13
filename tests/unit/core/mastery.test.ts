import { describe, expect, it } from 'vitest';
import {
  applyOutcome, exerciseTypeFor, INTERVALS_MS, ladderFor, newProgress, recoveryType,
} from '../../../src/core/mastery';
import { SENTENCE_LADDER, WORD_LADDER } from '../../../src/core/types';
import { MIN, NOW, sentence, word } from './fixtures';

const w = word('w-table', 'שולחן', { tags: ['final-letters'] });
const basic = word('w-sun', 'שמש', { tags: ['basic', 'prefix'] });
const s = sentence('s-run', 'הילד רץ לגן', ['רץ']);

describe('mastery', () => {
  it('intervals match the plan', () => {
    expect(INTERVALS_MS[0]).toBe(10 * MIN);
    expect(INTERVALS_MS.length).toBe(6);
    expect(ladderFor(w)).toBe(WORD_LADDER);
    expect(ladderFor(s)).toBe(SENTENCE_LADDER);
  });

  it('two corrects raise the level', () => {
    let p = applyOutcome(newProgress(NOW), w, false, 20_000, NOW); // seen once, level 0
    p = applyOutcome(p, w, true, 20_000, NOW + 1);
    expect(p.level).toBe(0);
    expect(p.streak).toBe(1);
    p = applyOutcome(p, w, true, 20_000, NOW + 2);
    expect(p.level).toBe(1);
    expect(p.streak).toBe(0);
  });

  it('a slow first correct answer does not fast-track', () => {
    const p = applyOutcome(newProgress(NOW), w, true, 9_000, NOW);
    expect(p.level).toBe(0);
    expect(p.streak).toBe(1);
    expect(p.box).toBe(1);
  });

  it('a wrong answer drops the level and resets box/due', () => {
    const p0 = { ...newProgress(NOW), level: 3, box: 4, streak: 1, seen: 5, due: NOW - 1 };
    const p = applyOutcome(p0, w, false, 5_000, NOW);
    expect(p.level).toBe(2);
    expect(p.box).toBe(0);
    expect(p.streak).toBe(0);
    expect(p.due).toBe(NOW + 10 * MIN);
    expect(p.wrong).toBe(1);
    expect(applyOutcome({ ...p0, level: 0 }, w, false, 1, NOW).level).toBe(0);
  });

  it('a miss on the two recognition steps keeps the level; streak, box and due still reset', () => {
    const p0 = { ...newProgress(NOW), level: 1, box: 2, streak: 1, seen: 4, due: NOW - 1 };
    const p = applyOutcome(p0, w, false, 5_000, NOW);
    expect(p.level).toBe(1);
    expect(p.streak).toBe(0);
    expect(p.box).toBe(0);
    expect(p.due).toBe(NOW + 10 * MIN);
    // from level 2 up, a miss still steps back
    expect(applyOutcome({ ...p0, level: 2 }, w, false, 5_000, NOW).level).toBe(1);
    expect(applyOutcome({ ...p0, level: 1 }, s, false, 5_000, NOW).level).toBe(1);
  });

  it('fast-track is +2 only on the first attempt under 8 s', () => {
    const first = applyOutcome(newProgress(NOW), w, true, 5_000, NOW);
    expect(first.level).toBe(2);
    const later = applyOutcome({ ...newProgress(NOW), seen: 1, due: NOW }, w, true, 5_000, NOW);
    expect(later.level).toBe(0);
    const wrongFirst = applyOutcome(newProgress(NOW), w, false, 1_000, NOW);
    expect(wrongFirst.level).toBe(0);
  });

  it('levels are capped by the ladder', () => {
    const p = applyOutcome({ ...newProgress(NOW), level: 3, streak: 1, seen: 9, due: NOW }, s, true, 1, NOW);
    expect(p.level).toBe(3);
    const fast = applyOutcome({ ...newProgress(NOW), level: 2 }, s, true, 1, NOW);
    expect(fast.level).toBe(3);
  });

  it('box climbs on on-time reviews only', () => {
    const p = { ...newProgress(NOW), box: 2, seen: 3, due: NOW + 1000 };
    const early = applyOutcome(p, w, true, 1, NOW);
    expect(early.box).toBe(2);
    expect(early.due).toBe(NOW + 1000);
    const onTime = applyOutcome(p, w, true, 1, NOW + 1000);
    expect(onTime.box).toBe(3);
    expect(onTime.due).toBe(NOW + 1000 + (INTERVALS_MS[3] as number));
    const top = applyOutcome({ ...p, box: 5, due: NOW }, w, true, 1, NOW);
    expect(top.box).toBe(5);
  });

  it('level 3 for a basic-only word is scramble; for a trap word sound-alike', () => {
    const p = { ...newProgress(NOW), level: 3 };
    expect(exerciseTypeFor(basic, p)).toBe('scramble');
    expect(exerciseTypeFor(w, p)).toBe('sound-alike');
    expect(exerciseTypeFor(w)).toBe('missing-letter');
    expect(exerciseTypeFor(s, { ...p, level: 2 })).toBe('dictation');
  });

  it('recoveryType is two steps easier', () => {
    expect(recoveryType(w, { ...newProgress(NOW), level: 5 })).toBe('sound-alike');
    expect(recoveryType(basic, { ...newProgress(NOW), level: 5 })).toBe('scramble');
    expect(recoveryType(w, { ...newProgress(NOW), level: 1 })).toBe('missing-letter');
    expect(recoveryType(s, { ...newProgress(NOW), level: 3 })).toBe('missing-word');
  });
});
