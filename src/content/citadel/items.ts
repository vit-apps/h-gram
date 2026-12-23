/**
 * The advanced items (grade 6, track 'citadel'): family members that are not bank words, homophone context sentences, scroll sentences. Ids 'w-adv-<slug>' / 's-adv-<slug>'. Every item has `speak` with full nikud.
 * hebrew-expert (plan 2026-12-23 §C, task HE-CIT). Content only; tests in tests/content/citadel.test.ts.
 *
 * Built from the content tables, so each text and its nikud are written once:
 * - 'w-adv-<root>-<n>': the family members of FAMILIES with no bank item (hint = the member's clue; root, family set).
 * - 's-adv-h-<set>-<n>': the context sentences of HOMOPHONE_SENTENCES (`choice` = the answer slot; focus = the answer).
 * - 's-adv-sc-<scroll>-<n>': the scroll sentences of SCROLL_SPECS.
 * `biome` is a placeholder ('fire', the top biome): citadel items are never in byBiome() or all().
 */
import type { ContentItem, SentenceItem, SpellTag, WordItem } from '../../core/types';
import { detectTags } from '../tags';
import { withWordVariants } from '../sentence-variants';
import { FAMILIES, FAMILY_TRAPS } from './families';
import { HOMOPHONE_SENTENCES } from './homophones';
import { SCROLL_SPECS } from './scrolls';

const BASE = { grade: 6, biome: 'fire', source: 'builtin', track: 'citadel' } as const;

function familyWords(): WordItem[] {
  const out: WordItem[] = [];
  for (const f of FAMILIES) {
    const traps = FAMILY_TRAPS[f.id] ?? [];
    for (const m of f.members) {
      if (!m.itemId?.startsWith('w-adv-')) continue;
      const seen = new Set(detectTags(m.text));
      const tags: SpellTag[] = ['root', ...traps.filter((t) => seen.has(t))];
      out.push({ ...BASE, id: m.itemId, kind: 'word', text: m.text, speak: m.speak, hint: m.clue, tags, root: f.root, family: f.id });
    }
  }
  return out;
}

function sentence(id: string, text: string, speak: string, focus: string[], tags: SpellTag[], choice?: SentenceItem['choice']): SentenceItem {
  return withWordVariants({ ...BASE, id, kind: 'sentence', text, speak, focus, tags, ...(choice ? { choice } : {}) }) as SentenceItem;
}

function homophoneSentences(): SentenceItem[] {
  return Object.values(HOMOPHONE_SENTENCES).flatMap((rows) => rows.map(([slug, text, speak, index, options, tags]) => {
    const answer = text.split(' ')[index] ?? '';
    return sentence(`s-adv-h-${slug}`, text, speak, [answer], tags, { index, options: [...options] });
  }));
}

function scrollSentences(): SentenceItem[] {
  return SCROLL_SPECS.flatMap(({ slug, rows }) => rows.map(([text, speak, focus, tags], n) =>
    sentence(`s-adv-sc-${slug}-${n + 1}`, text, speak, focus, tags)));
}

export const ITEMS: readonly ContentItem[] = [...familyWords(), ...homophoneSentences(), ...scrollSentences()];
