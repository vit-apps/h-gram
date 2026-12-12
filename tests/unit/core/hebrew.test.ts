import { describe, expect, it } from 'vitest';
import {
  diffLetters, diffWords, hasNikud, isHebrewOnly, letters, matchesItem, normalizeSentence, normalizeWord,
  stripNikud, toFinalForm, words, CONFUSABLES, FINALS,
} from '../../../src/core/hebrew';

describe('hebrew', () => {
  it('stripNikud removes vowel points and dagesh/shin dots', () => {
    expect(stripNikud('שֻׁלְחָן')).toBe('שלחן');
    expect(stripNikud('הַיֶּלֶד')).toBe('הילד');
    expect(hasNikud('שֻׁלְחָן')).toBe(true);
    expect(hasNikud('שולחן')).toBe(false);
  });

  it('normalizeSentence strips nikud and punctuation', () => {
    expect(normalizeSentence('הַיֶּלֶד, רָץ!')).toBe('הילד רץ');
    expect(normalizeSentence('  אמא   קוראת.  ספר ')).toBe('אמא קוראת ספר');
    expect(normalizeSentence('בית-ספר')).toBe('בית ספר');
  });

  it('normalizeWord keeps geresh after a letter', () => {
    expect(normalizeWord("צ'יפס")).toBe('צ׳יפס');
    expect(normalizeWord(' "שלום" ')).toBe('שלום');
    expect(letters('צ׳יפס')).toEqual(['צ׳', 'י', 'פ', 'ס']);
  });

  it('letters and words', () => {
    expect(letters('שולחן')).toEqual(['ש', 'ו', 'ל', 'ח', 'ן']);
    expect(words('הילד, רץ לגן!')).toEqual(['הילד', 'רץ', 'לגן']);
    expect(words('')).toEqual([]);
  });

  it('final forms', () => {
    expect(toFinalForm('שולחנ')).toBe('שולחן');
    expect(toFinalForm('ספר')).toBe('ספר');
    expect(Object.keys(FINALS).sort()).toEqual(['כ', 'מ', 'נ', 'פ', 'צ'].sort());
    expect(CONFUSABLES['ט']).toContain('ת');
  });

  it('isHebrewOnly', () => {
    expect(isHebrewOnly('הילד רץ, מהר!')).toBe(true);
    expect(isHebrewOnly('שֻׁלְחָן')).toBe(true);
    expect(isHebrewOnly('hello')).toBe(false);
    expect(isHebrewOnly('שלום hello')).toBe(false);
    expect(isHebrewOnly('3 ילדים')).toBe(false);
    expect(isHebrewOnly('...')).toBe(false);
  });

  it('matchesItem accepts variants and rejects final-letter errors', () => {
    expect(matchesItem('אימא', { text: 'אמא', variants: ['אימא'] })).toBe(true);
    expect(matchesItem('אמא', { text: 'אמא', variants: ['אימא'] })).toBe(true);
    expect(matchesItem('שולחנ', { text: 'שולחן' })).toBe(false);
    expect(matchesItem('שלחן', { text: 'שולחן' })).toBe(false);
    expect(matchesItem(' שֻׁולְחָן ', { text: 'שולחן' })).toBe(true);
    expect(matchesItem('הילד רץ', { text: 'הילד רץ.' })).toBe(true);
    expect(matchesItem('', { text: 'שולחן' })).toBe(false);
  });

  it('diffLetters marks the differing expected letters', () => {
    expect(diffLetters('שולחן', 'שלחן')).toContain(1);
    expect(diffLetters('שולחן', 'שולחנ')).toEqual([4]);
    expect(diffLetters('בית', 'בית')).toEqual([]);
    expect(diffLetters('בית', 'ביט')).toEqual([2]);
    expect(diffLetters('בית', 'בייית').length).toBeGreaterThan(0);
  });

  it('diffWords marks the differing words', () => {
    expect(diffWords('הילד רץ לגן', 'הילד רס לגן')).toEqual([1]);
    expect(diffWords('הילד רץ לגן', 'הילד לגן')).toEqual([1]);
    expect(diffWords('הילד רץ לגן', 'הילד רץ לגן')).toEqual([]);
  });
});
