import type { ContentItem } from '../core/types';
import { WORDS } from './bank-words';

/**
 * Word-level spelling variants carried into sentences (review R2).
 *
 * A sentence's answer key is its text plus `variants`. A word that has an accepted second
 * spelling (אמא / אימא) must be accepted inside a sentence too, so every sentence gets the
 * combinations of its words' variants, capped at MAX_SENTENCE_VARIANTS.
 */

export const MAX_SENTENCE_VARIANTS = 16;

/**
 * Curated pairs we are sure of, accepted in both directions (on top of the bank words' variants).
 * - אמא / אימא: the Academy writes אימא; אמא is the common spelling.
 * - הכול / הכל: the Academy writes הכול (הַכֹּל); הכל is common and accepted.
 * Left out on purpose: כל / כול (כׇּל in construct is always כל: "בכל יום", "לכל ילד"),
 * and אבא, which has no second spelling.
 */
const CURATED: [string, string][] = [
  ['אמא', 'אימא'],
  ['הכול', 'הכל'],
];

/** Prefix letters that may stand before a listed word. Longest first, so "וה" wins over "ו". */
const PREFIXES = ['כשה', 'ושה', 'ומה', 'וה', 'וב', 'ול', 'וכ', 'ומ', 'וש', 'שה', 'מה', 'שב', 'של', 'כש', 'ה', 'ו', 'ב', 'ל', 'כ', 'ש', 'מ', ''];

let index: Map<string, string[]> | null = null;

/** Every spelling of a word group → the other spellings in the group. */
function variantIndex(): Map<string, string[]> {
  if (index) return index;
  const groups: string[][] = [
    ...WORDS.filter((w) => w.variants?.length).map((w) => [w.text, ...(w.variants as string[])]),
    ...CURATED,
  ];
  const m = new Map<string, Set<string>>();
  for (const g of groups) {
    for (const a of g) {
      const set = m.get(a) ?? new Set<string>();
      for (const b of g) if (b !== a) set.add(b);
      m.set(a, set);
    }
  }
  index = new Map([...m].map(([k, v]) => [k, [...v]]));
  return index;
}

/** Other accepted spellings of one word (no nikud), keeping a prefix (לאמא → לאימא). */
export function wordAlternatives(word: string): string[] {
  const idx = variantIndex();
  for (const p of PREFIXES) {
    if (!word.startsWith(p)) continue;
    const alts = idx.get(word.slice(p.length));
    if (alts) return alts.map((a) => p + a);
  }
  return [];
}

/**
 * Variants for a sentence: its own listed variants first, then every combination of word
 * alternatives (the text itself excluded), at most MAX_SENTENCE_VARIANTS in all.
 */
export function sentenceVariants(text: string, own: string[] = []): string[] {
  const out = new Set(own.filter((v) => v !== text));
  const options = text.split(' ').map((w) => [w, ...wordAlternatives(w)]);
  if (options.some((o) => o.length > 1)) {
    let combos: string[][] = [[]];
    for (const opts of options) {
      const next: string[][] = [];
      for (const c of combos) for (const o of opts) next.push([...c, o]);
      // Every partial combination yields at least one full one, so trimming early is safe.
      combos = next.slice(0, MAX_SENTENCE_VARIANTS + 1);
    }
    for (const c of combos) {
      const v = c.join(' ');
      if (v !== text) out.add(v);
    }
  }
  return [...out].slice(0, MAX_SENTENCE_VARIANTS);
}

/** The item with word-level variants added (words and sentences); unchanged when there are none. */
export function withWordVariants<T extends ContentItem>(item: T): T {
  const own = item.variants ?? [];
  const variants = item.kind === 'sentence'
    ? sentenceVariants(item.text, own)
    : [...new Set([...own, ...wordAlternatives(item.text)])].filter((v) => v !== item.text);
  if (variants.length === own.length && variants.every((v, i) => v === own[i])) return item;
  return { ...item, variants };
}
