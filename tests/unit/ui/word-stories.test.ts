import { describe, expect, it } from 'vitest';
import {
  WORD_STORIES, WORD_STORY_NAMES, WORD_STORY_SLOTS, WORD_UNIT_NAMES, fillStory, formatStoryNumber, renderStory,
} from '../../../src/i18n/math/word-stories';
import { WORD_NAMES, WORD_UNITS, WORD_VARIANTS, genWord } from '../../../src/math/word';
import type { LevelDef } from '../../../src/math/ladders';
import type { MathLevelId, WordTemplate, WordUnit } from '../../../src/core/types';

const TEMPLATES: readonly WordTemplate[] = ['W1', 'W2', 'W3', 'W4', 'W5', 'W6'];
const ALL_UNITS: readonly WordUnit[] = ['cards', 'flowers', 'trees', 'shekels', 'km', 'pages', 'books', 'blocks', 'emeralds', 'people'];
const LATIN = /[A-Za-z]/;
/** A spaced number expression: digit, spaces, a sign, spaces, digit (renders reversed in RTL). */
const SPACED_EXPR = /\d\s*[−+×:=<>/-]\s*\d|\d\s+[−+×:=<>/-]|[−+×:=<>/-]\s+\d/;
const SLOT = /\{(n\d+|name\d+|g\d*:[^{}|]*\|[^{}|]*)\}/g;

const textsOf = (t: WordTemplate, v: number): string[] => [WORD_STORIES[t][v]!.story, ...WORD_STORIES[t][v]!.ask];
const stripSlots = (s: string): string => s.replace(SLOT, (_m, inner: string) => (inner.startsWith('g') ? inner.slice(inner.indexOf(':') + 1).replace('|', '') : ''));
const LEVELS = ['word.1', 'word.2', 'word.3', 'word.4', 'word.5', 'word.6'];
const catalogLevel = (id: string): LevelDef => ({ id: id as MathLevelId, skill: 'word', order: LEVELS.indexOf(id), biome: 'village' } as LevelDef);
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

describe('word-problem stories (HE-WORD)', () => {
  it('hold 3 variants per template, matching the generator', () => {
    expect(WORD_VARIANTS).toBe(3);
    for (const t of TEMPLATES) expect(WORD_STORIES[t]).toHaveLength(WORD_VARIANTS);
  });

  it('W3 asks two questions (א, ב); every other template asks one', () => {
    for (const t of TEMPLATES) for (const v of range(3)) {
      expect(WORD_STORIES[t][v]!.ask, `${t}/${v}`).toHaveLength(t === 'W3' ? 2 : 1);
    }
  });

  it('every template and variant uses exactly its slots (each number once, in the story)', () => {
    for (const t of TEMPLATES) for (const v of range(3)) {
      const { nums, names } = WORD_STORY_SLOTS[t];
      const all = textsOf(t, v).join('\n');
      const story = WORD_STORIES[t][v]!.story;
      const numSlots = [...all.matchAll(/\{n(\d+)\}/g)].map((m) => Number(m[1]));
      expect(numSlots.sort(), `${t}/${v} nums`).toEqual(range(nums));
      for (const i of range(nums)) expect(story.includes(`{n${i}}`), `${t}/${v} n${i} in story`).toBe(true);
      const nameSlots = new Set([...all.matchAll(/\{name(\d+)\}/g)].map((m) => Number(m[1])));
      expect([...nameSlots].sort(), `${t}/${v} names`).toEqual(range(names));
      for (const m of all.matchAll(/\{g(\d+):/g)) expect(Number(m[1]), `${t}/${v} gender ref`).toBeLessThan(names);
      // nothing else in braces
      expect(all.replace(SLOT, '').match(/[{}]/g), `${t}/${v} stray braces`).toBeNull();
    }
  });

  it('the slot counts match the generator (W1 3 numbers; W2, W3, W5 2; W4, W6 4; W4 two names)', () => {
    expect(WORD_STORY_SLOTS).toEqual({
      W1: { nums: 3, names: 1 }, W2: { nums: 2, names: 1 }, W3: { nums: 2, names: 1 },
      W4: { nums: 4, names: 2 }, W5: { nums: 2, names: 1 }, W6: { nums: 4, names: 1 },
    });
  });

  it('templates have no digits, no Latin letters outside slots, no spaced number expressions', () => {
    for (const t of TEMPLATES) for (const v of range(3)) for (const s of textsOf(t, v)) {
      const bare = stripSlots(s);
      expect(LATIN.test(bare), `${t}/${v}: ${s}`).toBe(false);
      expect(/\d/.test(bare), `${t}/${v}: ${s}`).toBe(false);
      expect(s.trim()).not.toBe('');
    }
  });

  it('name each template variant\'s unit in its story or question', () => {
    const word: Record<WordUnit, string> = {
      cards: 'קלפ', flowers: 'פרח', trees: 'עצים', shekels: 'שקל', km: 'קילומטר', pages: 'עמוד',
      books: 'ספרים', blocks: 'בלוק', emeralds: 'אזמרגד', people: 'ילד',
    };
    for (const t of TEMPLATES) for (const v of range(3)) {
      const unit = WORD_UNITS[t][v]!;
      const ask = WORD_STORIES[t][v]!.ask.join(' ');
      expect(ask.includes(word[unit]) || (t === 'W5' && WORD_STORIES[t][v]!.story.includes(word[unit])), `${t}/${v} ${unit}`).toBe(true);
    }
  });

  it('no brand or game names: collectible cards are קלפי אספנות', () => {
    const all = TEMPLATES.flatMap((t) => range(3).flatMap((v) => textsOf(t, v))).join(' ');
    expect(all).toContain('קלפי אספנות');
    for (const bad of ['פוקימון', 'פוקמון', 'מיינקראפט', 'מיינקרפט', 'לגו']) expect(all).not.toContain(bad);
  });

  it('12 Israeli first names, each with a gender, 6 and 6, unique, Hebrew letters only', () => {
    expect(WORD_STORY_NAMES).toHaveLength(WORD_NAMES);
    expect(new Set(WORD_STORY_NAMES.map((n) => n.name)).size).toBe(12);
    expect(WORD_STORY_NAMES.filter((n) => n.gender === 'm')).toHaveLength(6);
    expect(WORD_STORY_NAMES.filter((n) => n.gender === 'f')).toHaveLength(6);
    for (const n of WORD_STORY_NAMES) expect(n.name, n.name).toMatch(/^[א-ת]+$/);
  });

  it('name every WordUnit (₪ and ק"מ for the money and distance boxes), Hebrew only', () => {
    expect(Object.keys(WORD_UNIT_NAMES).sort()).toEqual([...ALL_UNITS].sort());
    for (const u of ALL_UNITS) {
      expect(WORD_UNIT_NAMES[u].trim(), u).not.toBe('');
      expect(LATIN.test(WORD_UNIT_NAMES[u]), u).toBe(false);
    }
    expect(WORD_UNIT_NAMES.shekels).toBe('₪');
    expect(WORD_UNIT_NAMES.km).toBe('ק״מ');
  });

  it('formats numbers ≥ 1,000 with a comma, smaller ones plain', () => {
    expect(formatStoryNumber(7)).toBe('7');
    expect(formatStoryNumber(999)).toBe('999');
    expect(formatStoryNumber(1000)).toBe('1,000');
    expect(formatStoryNumber(2265)).toBe('2,265');
    expect(formatStoryNumber(42364)).toBe('42,364');
    expect(formatStoryNumber(153923)).toBe('153,923');
    expect(formatStoryNumber(1234567)).toBe('1,234,567');
  });

  it('fills slots and gender agreement', () => {
    const iti = WORD_STORY_NAMES.findIndex((n) => n.gender === 'm');
    const noa = WORD_STORY_NAMES.findIndex((n) => n.gender === 'f');
    expect(fillStory('ל{name0} {g0:יש|יש} {n0}, {g0:הוא|היא} {g0:שמח|שמחה}', [2265], [iti]))
      .toBe(`ל${WORD_STORY_NAMES[iti]!.name} יש 2,265, הוא שמח`);
    expect(fillStory('{g0:הוא|היא} {g0:שמח|שמחה}', [], [noa])).toBe('היא שמחה');
    // {g:…} is feminine only when every name is
    expect(fillStory('{g:זכר|נקבה}', [], [noa, iti])).toBe('זכר');
    expect(fillStory('{g:זכר|נקבה}', [], [noa, noa])).toBe('נקבה');
  });

  it('every template, variant and gender combination renders clean Hebrew', () => {
    const m = WORD_STORY_NAMES.findIndex((n) => n.gender === 'm');
    const f = WORD_STORY_NAMES.findIndex((n) => n.gender === 'f');
    const f2 = WORD_STORY_NAMES.findIndex((n, i) => n.gender === 'f' && i !== f);
    const m2 = WORD_STORY_NAMES.findIndex((n, i) => n.gender === 'm' && i !== m);
    const nums = [2265, 879, 687, 58];
    for (const t of TEMPLATES) for (const variant of range(3)) {
      const combos = WORD_STORY_SLOTS[t].names === 2 ? [[m, m2], [m, f], [f, m], [f, f2]] : [[m], [f]];
      for (const names of combos) {
        const r = renderStory({ template: t, variant, nums: nums.slice(0, WORD_STORY_SLOTS[t].nums), names });
        for (const s of [r.story, ...r.ask]) {
          expect(s, `${t}/${variant}`).not.toMatch(/[{}]/);
          expect(LATIN.test(s), s).toBe(false);
          expect(SPACED_EXPR.test(s), s).toBe(false);
          expect(s).not.toMatch(/\s{2}|\s[,.?]/);
        }
        expect(r.story).toContain('2,265');
        for (const i of names) expect(`${r.story} ${r.ask.join(' ')}`).toContain(WORD_STORY_NAMES[i]!.name);
        // gendered pronouns follow the name
        if (WORD_STORY_SLOTS[t].names === 1) {
          const g = WORD_STORY_NAMES[names[0]!]!.gender;
          const all = `${r.story} ${r.ask.join(' ')}`;
          expect(/(^|\s)היא(\s|$)/.test(all) && g === 'm', `${t}/${variant} she for a boy`).toBe(false);
          expect(/(^|\s)הוא(\s|$)/.test(all) && g === 'f', `${t}/${variant} he for a girl`).toBe(false);
        }
      }
    }
  });

  it('renders every generated word item (all levels, many seeds) without leftovers', () => {
    for (const id of LEVELS) {
      const def = catalogLevel(id);
      for (let seed = 1; seed <= 60; seed++) {
        const spec = genWord({ itemId: `m-${id}`, step: 'solo', seed } as never, def);
        const r = renderStory(spec.story);
        expect(r.story).not.toMatch(/[{}]/);
        for (const n of spec.story.nums) expect(r.story).toContain(formatStoryNumber(n));
        expect(WORD_UNIT_NAMES[spec.unit]).toBeTruthy();
      }
    }
  });

  it('rejects a story with a missing number or name', () => {
    expect(() => fillStory('{n1}', [5], [0])).toThrow();
    expect(() => fillStory('{name1}', [5], [0])).toThrow();
  });
});
