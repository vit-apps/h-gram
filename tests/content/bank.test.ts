import { describe, expect, it } from 'vitest';
import { SENTENCES } from '../../src/content/bank-sentences';
import { WORDS } from '../../src/content/bank-words';
import { BIOME_VOLUME, BIOMES } from '../../src/content/biomes';
import { detectTags } from '../../src/content/tags';
import { hasNikud, isHebrewOnly, stripNikud, words } from '../../src/core/hebrew';
import type { BiomeId, ContentItem, SpellTag } from '../../src/core/types';

const ALL: ContentItem[] = [...WORDS, ...SENTENCES];
const TRAP_TAGS: SpellTag[] = [
  'tet-tav', 'kaf-kuf', 'samech-sin', 'alef-ayin', 'het-chaf', 'vav-bet', 'final-letters',
  'male-haser', 'he-alef-end', 'double-vav-yod', 'prefix', 'plural-suffix',
];

describe('built-in bank', () => {
  it('ids are unique and follow w-/s- prefixes', () => {
    const seen = new Set<string>();
    const dup: string[] = [];
    for (const i of ALL) {
      if (seen.has(i.id)) dup.push(i.id);
      seen.add(i.id);
      expect(i.id).toMatch(i.kind === 'word' ? /^w-[a-z0-9-]+$/ : /^s-[a-z0-9-]+$/);
    }
    expect(dup).toEqual([]);
  });

  it('no word or sentence text appears twice inside a biome', () => {
    const seen = new Map<string, string>();
    const dup: string[] = [];
    for (const i of ALL) {
      const key = `${i.biome}:${i.text}`;
      const prev = seen.get(key);
      if (prev) dup.push(`${i.text} (${prev}, ${i.id})`);
      seen.set(key, i.id);
    }
    expect(dup).toEqual([]);
  });

  // Cross-biome repeats are reported (and listed in design/content-review), not failed:
  // a word may legitimately come back in a later biome, but each repeat costs a slot.
  it('reports words repeated across biomes', () => {
    const first = new Map<string, string>();
    const repeats: string[] = [];
    for (const i of ALL) {
      const prev = first.get(i.text);
      if (prev) repeats.push(`${i.text} (${prev}, ${i.id})`);
      else first.set(i.text, i.id);
    }
    if (repeats.length) console.warn(`${repeats.length} texts repeat across biomes:\n${repeats.join('\n')}`);
    expect(Array.isArray(repeats)).toBe(true);
  });

  // Words: Hebrew letters (and geresh) only. Sentences: anything core isHebrewOnly accepts
  // (letters, spaces, punctuation), but no nikud and no digits/Latin.
  const PLAIN_WORD = /^[\u05D0-\u05EA\u05F3]+$/;
  const ok = (s: string, kind: 'word' | 'sentence') =>
    isHebrewOnly(s) && !hasNikud(s) && s === s.trim() && !/\s{2,}/.test(s)
    && (kind === 'sentence' || PLAIN_WORD.test(s));

  it('text is Hebrew only, without nikud (words: letters only); variants too', () => {
    const bad = ALL.filter((i) => !ok(i.text, i.kind)
      || (i.variants ?? []).some((v) => !ok(v, i.kind) || v === i.text)).map((i) => i.id);
    expect(bad).toEqual([]);
  });

  it('every item has a speak with nikud, and stripNikud(speak) === text', () => {
    const bad = ALL.filter((i) => !i.speak || !hasNikud(i.speak) || stripNikud(i.speak) !== i.text)
      .map((i) => `${i.id}: ${i.text} / ${i.speak}`);
    expect(bad).toEqual([]);
  });

  it('every word in speak carries nikud (no word left unpointed)', () => {
    const bad = ALL.filter((i) => (i.speak ?? '').split(' ').some((w) => w.length > 1 && !hasNikud(w)))
      .map((i) => `${i.id}: ${i.speak}`);
    expect(bad).toEqual([]);
  });

  it('items are built-in, with a kind-consistent shape and a grade allowed for the biome', () => {
    const grades = new Map(BIOMES.map((b) => [b.id, b.grades as number[]]));
    for (const i of ALL) {
      expect(i.source).toBe('builtin');
      expect(grades.get(i.biome), i.id).toContain(i.grade);
      expect(i.tags.length, i.id).toBeGreaterThan(0);
      expect(new Set(i.tags).size, i.id).toBe(i.tags.length);
      if (i.kind === 'word') expect(i.text.includes(' '), i.id).toBe(false);
    }
  });

  it("word tags are a subset of detectTags(text) ('basic' always allowed)", () => {
    const bad: string[] = [];
    for (const i of ALL) {
      const possible = new Set(detectTags(i.text));
      const extra = i.tags.filter((t) => t !== 'basic' && !possible.has(t));
      if (extra.length) bad.push(`${i.id}: ${extra.join(',')}`);
    }
    expect(bad).toEqual([]);
  });

  it('every word has a hint that does not contain the word', () => {
    const bad = WORDS.filter((w) => !w.hint || w.hint.length < 3 || stripNikud(w.hint).includes(w.text)
      || (w.variants ?? []).some((v) => w.hint!.includes(v)))
      .map((w) => `${w.id}: ${w.hint}`);
    expect(bad).toEqual([]);
  });

  it('hints are Hebrew only (no Latin)', () => {
    const bad = WORDS.filter((w) => /[A-Za-z]/.test(w.hint ?? '')).map((w) => w.id);
    expect(bad).toEqual([]);
  });

  it('sentences have 3–8 words and their focus words appear verbatim', () => {
    const bad: string[] = [];
    for (const s of SENTENCES) {
      const ws = words(s.text);
      if (ws.length < 3 || ws.length > 8) bad.push(`${s.id}: ${ws.length} words`);
      if (s.focus.length === 0) bad.push(`${s.id}: no focus`);
      for (const f of s.focus) if (!ws.includes(f)) bad.push(`${s.id}: focus ${f}`);
    }
    expect(bad).toEqual([]);
  });

  it('per-biome volumes match the plan (±10%)', () => {
    for (const b of Object.keys(BIOME_VOLUME) as BiomeId[]) {
      const v = BIOME_VOLUME[b];
      const nw = WORDS.filter((w) => w.biome === b).length;
      const ns = SENTENCES.filter((s) => s.biome === b).length;
      expect(nw, `${b} words`).toBeGreaterThanOrEqual(Math.ceil(v.words * 0.9));
      expect(nw, `${b} words`).toBeLessThanOrEqual(Math.floor(v.words * 1.1));
      expect(ns, `${b} sentences`).toBeGreaterThanOrEqual(Math.ceil(v.sentences * 0.9));
      expect(ns, `${b} sentences`).toBeLessThanOrEqual(Math.floor(v.sentences * 1.1));
    }
  });

  it('every trap tag is represented by at least 15 items', () => {
    for (const t of TRAP_TAGS) {
      expect(ALL.filter((i) => i.tags.includes(t)).length, t).toBeGreaterThanOrEqual(15);
    }
  });
});
