import type { Rng, SpellTag } from '../types';
import { CONFUSABLES, FINALS, isFinalLetter, letters, normalizeWord, toRegularForm } from '../hebrew';

/**
 * Plausible child misspellings, driven by the item's spelling-trap tags.
 * Always returns a string that differs from `word` after normalization.
 */

type Mutation = (ls: string[]) => string[] | null;

/** Replace letter at index with `to`, keeping final-form rules sane (a final letter only at the end). */
function setAt(ls: string[], i: number, to: string): string[] {
  const out = ls.slice();
  const atEnd = i === ls.length - 1;
  out[i] = atEnd ? (FINALS[to] ?? to) : toRegularForm(to);
  return out;
}

/** Inner letters regular, last letter final (used after reordering letters). */
function fixForms(ls: string[]): string[] {
  return ls.map((l, i) => (i === ls.length - 1 ? (FINALS[l] ?? l) : toRegularForm(l)));
}

const pairSwap = (pairs: [string, string][]): Mutation => (ls) => {
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i] as string;
    for (const [a, b] of pairs) {
      if (l === a) return setAt(ls, i, b);
      if (l === b) return setAt(ls, i, a);
    }
  }
  return null;
};

const MUTATIONS: Partial<Record<SpellTag, Mutation[]>> = {
  'tet-tav': [pairSwap([['ט', 'ת']])],
  'kaf-kuf': [pairSwap([['כ', 'ק'], ['ך', 'ק']])],
  'samech-sin': [pairSwap([['ס', 'ש']])],
  'alef-ayin': [pairSwap([['א', 'ע']])],
  'het-chaf': [pairSwap([['ח', 'כ'], ['ח', 'ך']])],
  'vav-bet': [pairSwap([['ב', 'ו']])],
  'final-letters': [
    (ls) => {
      const last = ls[ls.length - 1];
      if (last && isFinalLetter(last)) return [...ls.slice(0, -1), toRegularForm(last)];
      return null;
    },
  ],
  'male-haser': [
    (ls) => {
      // drop an inner vav/yod (כתיב חסר)
      for (let i = 1; i < ls.length - 1; i++) {
        if (ls[i] === 'ו' || ls[i] === 'י') return [...ls.slice(0, i), ...ls.slice(i + 1)];
      }
      return null;
    },
  ],
  'he-alef-end': [
    (ls) => {
      const last = ls[ls.length - 1];
      if (last === 'ה') return [...ls.slice(0, -1), 'א'];
      if (last === 'א') return [...ls.slice(0, -1), 'ה'];
      return null;
    },
  ],
  'double-vav-yod': [
    (ls) => {
      for (let i = 0; i < ls.length - 1; i++) {
        if ((ls[i] === 'ו' || ls[i] === 'י') && ls[i + 1] === ls[i]) return [...ls.slice(0, i), ...ls.slice(i + 1)];
      }
      return null;
    },
  ],
  'plural-suffix': [
    (ls) => {
      // ים → ימ (missing final mem) / ות → וט
      const n = ls.length;
      if (n >= 3 && ls[n - 2] === 'י' && ls[n - 1] === 'ם') return [...ls.slice(0, -1), 'מ'];
      if (n >= 3 && ls[n - 2] === 'ו' && ls[n - 1] === 'ת') return [...ls.slice(0, -1), 'ט'];
      return null;
    },
  ],
};

/** Generic fallbacks, tried when the tags give nothing: any confusable letter, final form, dropped mater. */
const GENERIC: Mutation[] = [
  ...(MUTATIONS['final-letters'] ?? []),
  ...(MUTATIONS['male-haser'] ?? []),
  (ls) => {
    for (let i = 0; i < ls.length; i++) {
      const alts = CONFUSABLES[ls[i] as string];
      if (alts && alts.length > 0) return setAt(ls, i, alts[0] as string);
    }
    return null;
  },
  (ls) => {
    // last resort: swap two adjacent different letters, or double a letter
    for (let i = 0; i < ls.length - 1; i++) {
      if (ls[i] !== ls[i + 1]) {
        const out = ls.slice();
        out[i] = ls[i + 1] as string;
        out[i + 1] = ls[i] as string;
        const fixed = fixForms(out);
        if (fixed.join('') !== fixForms(ls).join('')) return fixed;
      }
    }
    return ls.length > 0 ? [ls[0] as string, ...ls] : ['א'];
  },
];

/** All distinct misspellings reachable from the tags (then the generic ones). */
export function misspellCandidates(word: string, tags: readonly SpellTag[]): string[] {
  const base = normalizeWord(word);
  const ls = letters(base);
  const seen = new Set<string>([base]);
  const out: string[] = [];
  const tryAll = (muts: Mutation[]) => {
    for (const m of muts) {
      const r = m(ls);
      if (!r) continue;
      const s = r.join('');
      if (!seen.has(s)) { seen.add(s); out.push(s); }
    }
  };
  for (const t of tags) tryAll(MUTATIONS[t] ?? []);
  // every individual confusable at every position gives more variety for pick-correct
  if (out.length < 3) {
    for (let i = 0; i < ls.length && out.length < 6; i++) {
      for (const alt of CONFUSABLES[ls[i] as string] ?? []) {
        const s = setAt(ls, i, alt).join('');
        if (!seen.has(s)) { seen.add(s); out.push(s); }
      }
    }
  }
  if (out.length === 0) tryAll(GENERIC);
  return out;
}

/**
 * One plausible misspelling of `word`: never equal to `word` nor to anything in `avoid`
 * (pass the item's variants). Tag-driven mutations are preferred.
 */
export function misspell(word: string, tags: SpellTag[], rng: Rng, avoid: readonly string[] = []): string {
  const base = normalizeWord(word);
  const banned = new Set<string>([base, ...avoid.map(normalizeWord)]);
  const ls = letters(base);
  const tagged: string[] = [];
  for (const t of tags) {
    for (const m of MUTATIONS[t] ?? []) {
      const r = m(ls);
      if (r && !banned.has(r.join(''))) tagged.push(r.join(''));
    }
  }
  if (tagged.length > 0) return rng.pick(tagged);
  const all = misspellCandidates(base, tags).filter((s) => !banned.has(s));
  if (all.length > 0) return rng.pick(all);
  for (const extra of GENERIC) {
    const r = extra(ls);
    if (r && !banned.has(r.join(''))) return r.join('');
  }
  let s = base + 'א';
  while (banned.has(s)) s += 'א';
  return s;
}
