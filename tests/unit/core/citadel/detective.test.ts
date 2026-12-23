import { describe, expect, it } from 'vitest';
import { buildDetective, DETECTIVE } from '../../../../src/core/citadel/detective';
import type { ContentItem, SpellDistractor, SpellMisconception } from '../../../../src/core/types';
import { NOTE_SENTENCES, rng, sentence } from './fixtures';

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const none = (): SpellDistractor[] => [];
const byId = (id: string) => NOTE_SENTENCES.find((s) => s.id === id)!;

/** A fake misconception source: a rule for some words only. */
const RULES: Record<string, SpellDistractor[]> = {
  'לים': [{ text: 'להים', rule: 'merge-he' }],
  'ארמון': [{ text: 'ארמונ', rule: 'final-missing' }],
  'המשפחה': [{ text: 'המישפחה', rule: 'hiriq-extra-yod' }, { text: 'ה משפחה', rule: 'split-prefix' }],
  'בכיתה': [{ text: 'בהכיתה', rule: 'merge-he' }],
  'לחוף': [{ text: 'להחוף', rule: 'merge-he' }],
};
const fromRules = (item: ContentItem) => RULES[item.text] ?? [];

describe('buildDetective', () => {
  it('stone: 2 sentences, 2 errors, count shown, no decoy', () => {
    for (const seed of SEEDS) {
      const p = buildDetective(NOTE_SENTENCES, none, 'stone', rng(seed));
      expect(p.sentenceIds).toHaveLength(2);
      expect(p.errors).toHaveLength(2);
      expect(p.countShown).toBe(true);
      expect(p.decoys).toEqual([]);
    }
  });

  it('iron: 3 sentences, 3 errors, count shown, 1 decoy on a correct word', () => {
    for (const seed of SEEDS) {
      const p = buildDetective(NOTE_SENTENCES, none, 'iron', rng(seed));
      expect(p.sentenceIds).toHaveLength(3);
      expect(p.errors).toHaveLength(3);
      expect(p.countShown).toBe(true);
      expect(p.decoys).toHaveLength(1);
      const d = p.decoys[0]!;
      expect(p.errors.some((e) => e.s === d.s && e.w === d.w)).toBe(false);
      const right = byId(p.sentenceIds[d.s]!).text.split(' ')[d.w];
      expect(p.shown[d.s]![d.w]).toBe(right);
    }
  });

  it('diamond: 4 sentences, 2–4 errors, count hidden', () => {
    const counts = new Set<number>();
    for (const seed of SEEDS) {
      const p = buildDetective(NOTE_SENTENCES, none, 'diamond', rng(seed));
      expect(p.sentenceIds).toHaveLength(4);
      expect(p.errors.length).toBeGreaterThanOrEqual(DETECTIVE.diamond.minErrors);
      expect(p.errors.length).toBeLessThanOrEqual(DETECTIVE.diamond.maxErrors);
      expect(p.countShown).toBe(false);
      counts.add(p.errors.length);
    }
    expect(counts).toEqual(new Set([2, 3, 4]));
  });

  it('one error per word; the shown word is the wrong one, everything else is the text', () => {
    for (const seed of SEEDS) {
      for (const tier of ['stone', 'iron', 'diamond'] as const) {
        const p = buildDetective(NOTE_SENTENCES, fromRules, tier, rng(seed));
        const keys = p.errors.map((e) => `${e.s}:${e.w}`);
        expect(new Set(keys).size).toBe(keys.length);
        p.sentenceIds.forEach((id, s) => {
          const right = byId(id).text.split(' ');
          expect(p.shown[s]).toHaveLength(right.length);
          right.forEach((w, i) => {
            const e = p.errors.find((x) => x.s === s && x.w === i);
            if (e) {
              expect(e.right).toBe(w);
              expect(p.shown[s]![i]).toBe(e.wrong);
              expect(e.wrong).not.toBe(w);
              expect(e.wrong).not.toMatch(/\s/);
            } else {
              expect(p.shown[s]![i]).toBe(w);
            }
          });
        });
      }
    }
  });

  it('errors spread over the sentences: stone and iron have one per sentence', () => {
    for (const seed of SEEDS) {
      for (const tier of ['stone', 'iron'] as const) {
        const p = buildDetective(NOTE_SENTENCES, none, tier, rng(seed));
        expect(new Set(p.errors.map((e) => e.s)).size).toBe(p.sentenceIds.length);
      }
    }
  });

  it('distractors come first: a word with a rule gets the rule; one rule per error', () => {
    let named = 0;
    for (const seed of SEEDS) {
      const p = buildDetective(NOTE_SENTENCES, fromRules, 'diamond', rng(seed));
      for (const e of p.errors) {
        const rules = RULES[e.right]?.filter((d) => !/\s/.test(d.text));
        if (rules?.length) {
          named += 1;
          expect(rules.map((d) => d.text)).toContain(e.wrong);
          expect(e.rule).toBe(rules.find((d) => d.text === e.wrong)!.rule);
        } else {
          expect(e.rule).toBeUndefined();
        }
      }
    }
    expect(named).toBeGreaterThan(0);
  });

  it('words with a distractor are chosen before words without one', () => {
    const s1 = sentence('s-q1', 'ביום שישי נסענו עם המשפחה לים', ['לים'], { tags: ['prefix'] });
    const s2 = sentence('s-q2', 'בסוף חבר שלי מצא אותה בכיתה', ['בכיתה'], { tags: ['prefix'] });
    for (const seed of SEEDS) {
      const p = buildDetective([s1, s2], fromRules, 'stone', rng(seed));
      expect(p.errors.every((e) => e.rule !== undefined)).toBe(true);
    }
  });

  it('different rules are preferred across the errors of one note', () => {
    const s1 = sentence('s-q1', 'נסענו לים', ['לים']);
    const s2 = sentence('s-q2', 'ישבנו בכיתה עם המשפחה', ['בכיתה', 'המשפחה']);
    for (const seed of SEEDS) {
      const p = buildDetective([s1, s2], fromRules, 'stone', rng(seed));
      const rules = p.errors.map((e) => e.rule as SpellMisconception);
      expect(new Set(rules).size).toBe(rules.length);
    }
  });

  it('without distractors, misspell plants the error (a real trap, never the same word)', () => {
    for (const seed of SEEDS) {
      const p = buildDetective(NOTE_SENTENCES, none, 'iron', rng(seed));
      for (const e of p.errors) {
        expect(e.rule).toBeUndefined();
        expect(e.wrong).not.toBe(e.right);
        expect(e.wrong.length).toBeGreaterThan(0);
      }
    }
  });

  it('a word that differs in a sentence variant is never an error target', () => {
    const s = sentence('s-v', 'אמא קוראת ספר יפה', ['קוראת'], { variants: ['אימא קוראת ספר יפה'] });
    for (const seed of SEEDS) {
      const p = buildDetective([s, ...NOTE_SENTENCES.slice(0, 1)], none, 'stone', rng(seed));
      const at = p.sentenceIds.indexOf('s-v');
      expect(p.errors.some((e) => e.s === at && e.w === 0)).toBe(false);
    }
  });

  it('keeps the input order of the chosen sentences and prefers one biome', () => {
    for (const seed of SEEDS) {
      const p = buildDetective(NOTE_SENTENCES, none, 'diamond', rng(seed));
      const idx = p.sentenceIds.map((id) => NOTE_SENTENCES.findIndex((s) => s.id === id));
      expect(idx).toEqual([...idx].sort((a, b) => a - b));
      // 5 forest sentences, 1 meadow: a 4-sentence note is all forest
      expect(p.sentenceIds.every((id) => byId(id).biome === 'forest')).toBe(true);
    }
  });

  it('deterministic from the rng', () => {
    for (const tier of ['stone', 'iron', 'diamond'] as const) {
      expect(buildDetective(NOTE_SENTENCES, fromRules, tier, rng(9))).toEqual(buildDetective(NOTE_SENTENCES, fromRules, tier, rng(9)));
    }
  });

  it('fewer sentences: a smaller note; none: an empty note', () => {
    const p = buildDetective(NOTE_SENTENCES.slice(0, 1), none, 'iron', rng(1));
    expect(p.sentenceIds).toHaveLength(1);
    expect(p.errors.length).toBeGreaterThanOrEqual(1);
    expect(buildDetective([], none, 'stone', rng(1))).toMatchObject({ sentenceIds: [], shown: [], errors: [] });
  });
});
