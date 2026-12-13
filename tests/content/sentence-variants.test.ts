import { describe, expect, it } from 'vitest';
import { SENTENCES } from '../../src/content/bank-sentences';
import { createContentRegistry } from '../../src/content/registry';
import { sentenceVariants, wordAlternatives, MAX_SENTENCE_VARIANTS } from '../../src/content/sentence-variants';
import { matchesItem } from '../../src/core/hebrew';
import type { SaveState, SentenceItem } from '../../src/core/types';

const bank = (id: string) => SENTENCES.find((s) => s.id === id)!;

describe('word alternatives (R2)', () => {
  it('uses the bank word variants and the curated pairs, in both directions', () => {
    expect(wordAlternatives('אמא')).toEqual(['אימא']);
    expect(wordAlternatives('אימא')).toEqual(['אמא']);
    expect(wordAlternatives('הכול')).toEqual(['הכל']);
    expect(wordAlternatives('הכל')).toEqual(['הכול']);
    expect(wordAlternatives('קופסה')).toEqual(['קופסא']);
  });

  it('keeps a prefix in front of the variant (לאמא, בקופסה, שהכול)', () => {
    expect(wordAlternatives('לאמא')).toEqual(['לאימא']);
    expect(wordAlternatives('בקופסה')).toEqual(['בקופסא']);
    expect(wordAlternatives('שהכול')).toEqual(['שהכל']);
  });

  it('never touches כל, בכל, לכל (construct כׇּל is always written כל)', () => {
    for (const w of ['כל', 'בכל', 'לכל', 'מכל', 'אבא', 'שולחן']) expect(wordAlternatives(w), w).toEqual([]);
  });
});

describe('sentence variants (R2)', () => {
  it('bank sentences s-bread-table and s-cookies-oven accept אימא', () => {
    for (const id of ['s-bread-table', 's-cookies-oven']) {
      const s = bank(id);
      expect(matchesItem(s.text.replace('אמא', 'אימא'), s), id).toBe(true);
      expect(matchesItem(s.text, s), id).toBe(true);
    }
  });

  it('a sentence without variant words gets no variants field', () => {
    expect(bank('s-dad-door').variants).toBeUndefined();
  });

  it('generates every combination, capped at 16', () => {
    expect(sentenceVariants('אמא אמרה שהכול טוב')).toEqual(
      expect.arrayContaining(['אימא אמרה שהכול טוב', 'אמא אמרה שהכל טוב', 'אימא אמרה שהכל טוב']),
    );
    expect(sentenceVariants('אמא אמרה שהכול טוב')).toHaveLength(3);
    const many = 'אמא אמא אמא אמא אמא הכול';
    const v = sentenceVariants(many);
    expect(v.length).toBe(MAX_SENTENCE_VARIANTS);
    expect(MAX_SENTENCE_VARIANTS).toBe(16);
    expect(v).not.toContain(many);
    expect(new Set(v).size).toBe(v.length);
  });

  it('keeps a sentence’s own variants and adds the word-level ones', () => {
    expect(sentenceVariants('אמא בבית', ['אמא בביתה'])).toEqual(['אמא בביתה', 'אימא בבית']);
  });

  it('the registry adds variants to saved parent sentences that lack them', () => {
    const old: SentenceItem = {
      id: 'p-l1-1', kind: 'sentence', text: 'הכול טוב', grade: 3, biome: 'meadow', tags: ['basic'],
      source: 'parent', listId: 'l1', focus: ['הכול'],
    };
    const reg = createContentRegistry();
    reg.refreshParentItems({ parentLists: [{ id: 'l1', active: true, items: [old] }] } as unknown as SaveState);
    const got = reg.get('p-l1-1')!;
    expect(matchesItem('הכל טוב', got)).toBe(true);
  });
});
