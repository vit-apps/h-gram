import { describe, expect, it } from 'vitest';
import { WORDS } from '../../src/content/bank-words';
import { NO_PUZZLE, NO_PUZZLE_REASONS } from '../../src/content/puzzle-exclusions';

describe('NO_PUZZLE (words kept out of the event word games)', () => {
  const ids = new Set(WORDS.map((w) => w.id));

  it('every listed id exists in the bank, once', () => {
    expect(NO_PUZZLE.filter((id) => !ids.has(id))).toEqual([]);
    expect(new Set(NO_PUZZLE).size).toBe(NO_PUZZLE.length);
  });

  it('lists every item with accepted variants', () => {
    const missing = WORDS.filter((w) => (w.variants?.length ?? 0) > 0 && !NO_PUZZLE.includes(w.id)).map((w) => w.id);
    expect(missing).toEqual([]);
    expect(NO_PUZZLE).toContain('w-mom');
  });

  it('lists every prefix-tagged item', () => {
    const missing = WORDS.filter((w) => w.tags.includes('prefix') && !NO_PUZZLE.includes(w.id)).map((w) => w.id);
    expect(missing).toEqual([]);
    expect(NO_PUZZLE).toContain('w-home');
    expect(NO_PUZZLE).toContain('w-to-the-shop');
  });

  it('keeps only the first of two items with the same text', () => {
    const first = new Map<string, string>();
    for (const w of WORDS) {
      const prev = first.get(w.text);
      if (prev) expect(NO_PUZZLE).toContain(w.id);
      else first.set(w.text, w.id);
    }
  });

  it('every excluded id has a Hebrew reason for the content review', () => {
    for (const id of NO_PUZZLE) expect(NO_PUZZLE_REASONS[id]).toMatch(/^[א-ת ,/()׳"]+$/);
  });

  it('leaves a large pool for the games', () => {
    expect(WORDS.length - NO_PUZZLE.length).toBeGreaterThan(600);
  });
});
