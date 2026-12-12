import type { BiomeId, CraftId, Grade, SentenceItem, SpellTag, WordItem } from '../../core/types';

/**
 * Compact row formats for the hand-written bank files. `text` and `speak` are
 * written separately on purpose: tests check stripNikud(speak) === text, which
 * catches a slip in either.
 */
export type WordRow = [
  slug: string, grade: Grade, text: string, speak: string, hint: string, tags: SpellTag[],
  extra?: { variants?: string[]; craftId?: CraftId; id?: string },
];
export type SentenceRow = [slug: string, grade: Grade, text: string, speak: string, focus: string[], tags: SpellTag[]];

/** Short aliases for spelling tags, to keep the bank rows readable. */
export const TT = 'tet-tav' as const;      // ט / ת
export const KQ = 'kaf-kuf' as const;      // כ / ק
export const SS = 'samech-sin' as const;   // ס / שׂ
export const AA = 'alef-ayin' as const;    // א / ע
export const HC = 'het-chaf' as const;     // ח / כ
export const VB = 'vav-bet' as const;      // ו / ב
export const FL = 'final-letters' as const;
export const MH = 'male-haser' as const;
export const HA = 'he-alef-end' as const;
export const DV = 'double-vav-yod' as const;
export const PR = 'prefix' as const;
export const PL = 'plural-suffix' as const;
export const BA = 'basic' as const;

export function makeWords(biome: BiomeId, rows: WordRow[]): WordItem[] {
  return rows.map(([slug, grade, text, speak, hint, tags, extra]) => ({
    id: extra?.id ?? `w-${slug}`, kind: 'word', text, speak, hint, grade, biome, tags, source: 'builtin',
    ...(extra?.variants ? { variants: extra.variants } : {}),
    ...(extra?.craftId ? { craftId: extra.craftId } : {}),
  }));
}

export function makeSentences(biome: BiomeId, rows: SentenceRow[]): SentenceItem[] {
  return rows.map(([slug, grade, text, speak, focus, tags]) => ({
    id: `s-${slug}`, kind: 'sentence', text, speak, focus, grade, biome, tags, source: 'builtin',
  }));
}
