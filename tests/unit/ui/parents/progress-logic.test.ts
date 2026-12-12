import { describe, expect, it } from 'vitest';
import type { ContentItem, ItemProgress } from '../../../../src/core/types';
import {
  dayKey, hardestWords, isMastered, lastDaysSeries, masteredCount, masteryByTag, percent,
} from '../../../../src/ui/screens/parents/progress-logic';

const word = (id: string, text: string, tags: ContentItem['tags'] = ['basic']): ContentItem =>
  ({ id, kind: 'word', text, grade: 3, biome: 'meadow', tags, source: 'builtin' });
const sentence = (id: string, text: string, tags: ContentItem['tags'] = ['basic']): ContentItem =>
  ({ id, kind: 'sentence', text, focus: [], grade: 3, biome: 'meadow', tags, source: 'builtin' });
const prog = (p: Partial<ItemProgress>): ItemProgress =>
  ({ level: 0, box: 0, due: 0, streak: 0, seen: 0, correct: 0, wrong: 0, lastSeen: 0, ...p });

const items: Record<string, ContentItem> = {
  a: word('a', 'שולחן', ['final-letters', 'male-haser']),
  b: word('b', 'כיסא', ['samech-sin']),
  c: word('c', 'תפוח', ['tet-tav']),
  d: sentence('d', 'הילד אוכל תפוח', ['basic']),
};
const lookup = (id: string) => items[id];

describe('hardestWords', () => {
  it('ranks by wrong/seen, then misses, and skips clean or unknown items', () => {
    const progress = {
      a: prog({ seen: 4, wrong: 2 }),   // 0.5
      b: prog({ seen: 2, wrong: 2 }),   // 1.0
      c: prog({ seen: 10, wrong: 0 }),  // clean
      d: prog({ seen: 6, wrong: 3 }),   // 0.5, more misses than a
      zz: prog({ seen: 3, wrong: 3 }),  // unknown content
    };
    expect(hardestWords(progress, lookup).map((w) => w.id)).toEqual(['b', 'd', 'a']);
  });
  it('limits to N and exposes text and ratio', () => {
    const progress: Record<string, ItemProgress> = {};
    const many: Record<string, ContentItem> = {};
    for (let i = 0; i < 15; i++) { many[`w${i}`] = word(`w${i}`, `מילה${i}`); progress[`w${i}`] = prog({ seen: 10, wrong: 1 + (i % 5) }); }
    const out = hardestWords(progress, (id) => many[id], 10);
    expect(out).toHaveLength(10);
    expect(out[0]!.ratio).toBeCloseTo(0.5);
    expect(out[0]!.text).toMatch(/^מילה/);
  });
  it('is empty for no data', () => expect(hardestWords({}, lookup)).toEqual([]));
});

describe('mastery', () => {
  it('word is mastered from level 4, sentence from level 2', () => {
    expect(isMastered(items.a!, prog({ level: 3 }))).toBe(false);
    expect(isMastered(items.a!, prog({ level: 4 }))).toBe(true);
    expect(isMastered(items.d!, prog({ level: 1 }))).toBe(false);
    expect(isMastered(items.d!, prog({ level: 2 }))).toBe(true);
  });
  it('masteryByTag counts items once per tag and orders by item count, basic last', () => {
    const progress = {
      a: prog({ seen: 3, level: 5 }),  // final-letters, male-haser: mastered
      b: prog({ seen: 3, level: 1 }),  // samech-sin: not
      c: prog({ seen: 1, level: 4 }),  // tet-tav: mastered
      d: prog({ seen: 5, level: 3 }),  // basic: mastered
      e: prog({ seen: 5, level: 5 }),  // unknown
    };
    const m = masteryByTag(progress, lookup);
    expect(m.map((x) => x.tag)).toEqual(['final-letters', 'male-haser', 'samech-sin', 'tet-tav', 'basic']);
    expect(m.find((x) => x.tag === 'final-letters')).toMatchObject({ items: 1, mastered: 1, ratio: 1 });
    expect(m.find((x) => x.tag === 'samech-sin')).toMatchObject({ items: 1, mastered: 0, ratio: 0 });
  });
  it('ignores items never seen', () => {
    expect(masteryByTag({ a: prog({ seen: 0, level: 5 }) }, lookup)).toEqual([]);
  });
  it('masteredCount', () => {
    expect(masteredCount({ a: prog({ seen: 1, level: 4 }), b: prog({ seen: 1, level: 0 }), d: prog({ seen: 1, level: 2 }) }, lookup)).toBe(2);
  });
});

describe('lastDaysSeries', () => {
  const now = new Date(2026, 11, 13, 20, 0).getTime(); // Sun 13 Dec 2026
  it('returns 14 days oldest first, zero filled, ending today', () => {
    const s = lastDaysSeries([
      { day: '2026-12-13', exercises: 10, correct: 8, minutes: 12 },
      { day: '2026-12-10', exercises: 5, correct: 5, minutes: 6 },
      { day: '2026-11-01', exercises: 99, correct: 99, minutes: 99 }, // outside window
    ], now);
    expect(s).toHaveLength(14);
    expect(s[13]).toMatchObject({ day: '2026-12-13', exercises: 10, correct: 8, minutes: 12, weekday: 0, date: 13 });
    expect(s[10]).toMatchObject({ day: '2026-12-10', exercises: 5 });
    expect(s[0]!.day).toBe('2026-11-30');
    expect(s[0]!.exercises).toBe(0);
    expect(s.reduce((a, d) => a + d.exercises, 0)).toBe(15);
  });
  it('sums duplicate records of the same day and crosses year boundaries', () => {
    const jan = new Date(2027, 0, 2, 9).getTime();
    const s = lastDaysSeries([
      { day: '2026-12-31', exercises: 2, correct: 1, minutes: 1 },
      { day: '2026-12-31', exercises: 3, correct: 3, minutes: 2 },
    ], jan);
    expect(s[0]!.day).toBe('2026-12-20');
    expect(s.find((d) => d.day === '2026-12-31')).toMatchObject({ exercises: 5, correct: 4, minutes: 3 });
    expect(s[13]!.day).toBe('2027-01-02');
  });
  it('dayKey is local', () => expect(dayKey(new Date(2026, 0, 5, 23, 59).getTime())).toBe('2026-01-05'));
});

describe('percent', () => {
  it('rounds and guards zero', () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(0, 0)).toBe(0);
  });
});
