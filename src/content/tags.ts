import type { SpellTag } from '../core/types';
import { words } from '../core/hebrew';

/**
 * Detects the spelling traps a text *could* train, from its letters alone.
 *
 * This is a deliberately generous heuristic ("which traps are possible here"):
 * - parent items are tagged with it directly;
 * - built-in items carry a hand-picked subset of it (checked by tests/content/bank.test.ts).
 *
 * Returns tags in a stable order (most salient first); ['basic'] if nothing applies.
 */
export function detectTags(text: string): SpellTag[] {
  const found = new Set<SpellTag>();
  for (const w of words(text)) {
    for (const t of detectWordTags(w)) found.add(t);
  }
  const ordered = TAG_ORDER.filter((t) => found.has(t));
  return ordered.length > 0 ? ordered : ['basic'];
}

const TAG_ORDER: SpellTag[] = [
  'final-letters', 'male-haser', 'double-vav-yod', 'he-alef-end', 'tet-tav', 'kaf-kuf',
  'samech-sin', 'alef-ayin', 'het-chaf', 'vav-bet', 'plural-suffix', 'prefix',
];

const PREFIX_LETTERS = 'ובכלמשה';

function detectWordTags(w: string): SpellTag[] {
  const tags: SpellTag[] = [];
  const last = w[w.length - 1] ?? '';
  if (/[ךםןףץ]/.test(w)) tags.push('final-letters');
  // A ו/י after the first letter may be a mater lectionis added in full spelling.
  if (/[וי]/.test(w.slice(1))) tags.push('male-haser');
  if (/וו|יי/.test(w)) tags.push('double-vav-yod');
  if (last === 'ה' || last === 'א') tags.push('he-alef-end');
  if (/[טת]/.test(w)) tags.push('tet-tav');
  if (/[כךק]/.test(w)) tags.push('kaf-kuf');
  if (/[סש]/.test(w)) tags.push('samech-sin');
  if (/[אע]/.test(w)) tags.push('alef-ayin');
  if (/[חכך]/.test(w)) tags.push('het-chaf');
  if (/[וב]/.test(w)) tags.push('vav-bet');
  if (w.length >= 4 && (w.endsWith('ים') || w.endsWith('ות'))) tags.push('plural-suffix');
  if (w.length >= 3 && PREFIX_LETTERS.includes(w[0] ?? '')) tags.push('prefix');
  return tags;
}
