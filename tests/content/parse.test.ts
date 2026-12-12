import { describe, expect, it } from 'vitest';
import { parseParentText } from '../../src/content/parse';
import type { ContentItem } from '../../src/core/types';
import { stripNikud } from '../../src/core/hebrew';

const texts = (items: ContentItem[]) => items.map((i) => i.text);

describe('parseParentText (Review Focus #1)', () => {
  it('moves nikud to speak and strips it from text', () => {
    const { items } = parseParentText('שֻׁלְחָן', 'l1');
    expect(items).toHaveLength(1);
    const it0 = items[0]!;
    expect(it0.text).toBe('שלחן');
    expect(it0.speak).toBe('שֻׁלְחָן');
    expect(stripNikud(it0.speak!)).toBe(it0.text);
    expect(it0.kind).toBe('word');
  });

  it('has no speak when the source has no nikud', () => {
    const { items } = parseParentText('כיסא', 'l1');
    expect(items[0]!.speak).toBeUndefined();
  });

  it('drops "1." / "1)" / "(2)" numbering and a trailing comma', () => {
    const { items } = parseParentText('1. שֻׁלְחָן,\n2) כיסא\n(3) מנורה\n4 - ספר', 'l1');
    expect(texts(items)).toEqual(['שלחן', 'כיסא', 'מנורה', 'ספר']);
  });

  it('drops bullets "•", "-", "*" and Hebrew-letter numbering', () => {
    const { items } = parseParentText('• כיסא\n- דלת\n* חלון\nא. גינה\nב) פרח', 'l1');
    expect(texts(items)).toEqual(['כיסא', 'דלת', 'חלון', 'גינה', 'פרח']);
  });

  it('splits words separated by commas inside a line', () => {
    const { items } = parseParentText('תפוח, בננה, ענבים', 'l1');
    expect(texts(items)).toEqual(['תפוח', 'בננה', 'ענבים']);
    expect(items.every((i) => i.kind === 'word')).toBe(true);
  });

  it('splits words separated by semicolons and tabs', () => {
    const { items } = parseParentText('ים; שמש\tחול', 'l1');
    expect(texts(items)).toEqual(['ים', 'שמש', 'חול']);
  });

  it('treats a line of 2+ words as a sentence, with punctuation removed', () => {
    const { items } = parseParentText('הַיֶּלֶד, רָץ לַגַּן!', 'l1');
    expect(items).toHaveLength(1);
    const s = items[0]!;
    expect(s.kind).toBe('sentence');
    expect(s.text).toBe('הילד רץ לגן');
    expect(stripNikud(s.speak!)).toBe(s.text);
    if (s.kind === 'sentence') {
      expect(s.focus.length).toBeGreaterThan(0);
      for (const f of s.focus) expect(s.text.split(' ')).toContain(f);
    }
  });

  it('splits several sentences on one line at the period', () => {
    const { items } = parseParentText('אני אוכל תפוח. אחי שותה מים.', 'l1');
    expect(texts(items)).toEqual(['אני אוכל תפוח', 'אחי שותה מים']);
  });

  it('a two-word line is a sentence', () => {
    const { items } = parseParentText('בית ספר', 'l1');
    expect(items[0]!.kind).toBe('sentence');
  });

  it('rejects Latin-only lines and keeps the Hebrew lines', () => {
    const { items, rejected } = parseParentText('hello\nשלום\nHello World 123', 'l1');
    expect(texts(items)).toEqual(['שלום']);
    expect(rejected).toEqual(['hello', 'Hello World 123']);
  });

  it('drops Latin words inside a Hebrew line', () => {
    const { items, rejected } = parseParentText('כלב dog', 'l1');
    expect(texts(items)).toEqual(['כלב']);
    expect(rejected).toEqual([]);
  });

  it('ignores blank lines, whitespace and digit/punctuation-only lines', () => {
    const { items, rejected } = parseParentText('\n\n   \nכלב\n\n12.\n---\n\r\nחתול\n', 'l1');
    expect(texts(items)).toEqual(['כלב', 'חתול']);
    expect(rejected).toEqual([]);
  });

  it('merges duplicates (with and without nikud) and keeps the first position', () => {
    const { items } = parseParentText('כלב\nחתול\nכֶּלֶב\nכלב, חתול', 'l1');
    expect(texts(items)).toEqual(['כלב', 'חתול']);
    expect(items[0]!.speak).toBe('כֶּלֶב');
  });

  it('assigns parent ids, list id and source', () => {
    const { items } = parseParentText('כלב\nחתול', 'abc');
    expect(items.map((i) => i.id)).toEqual(['p-abc-1', 'p-abc-2']);
    for (const i of items) {
      expect(i.source).toBe('parent');
      expect(i.listId).toBe('abc');
      expect(i.tags.length).toBeGreaterThan(0);
    }
  });

  it('keeps a geresh as ׳ (ג׳ירפה), from an apostrophe too', () => {
    const { items } = parseParentText("ג'ירפה\nצ׳יפס", 'l1');
    expect(texts(items)).toEqual(['ג׳ירפה', 'צ׳יפס']);
  });

  it('handles Windows line endings and a maqaf', () => {
    const { items } = parseParentText('כלב\r\nבית־ספר', 'l1');
    expect(texts(items)).toEqual(['כלב', 'בית ספר']);
  });

  it('returns nothing for empty input', () => {
    expect(parseParentText('', 'l1')).toEqual({ items: [], rejected: [] });
  });
});
