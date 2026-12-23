/**
 * Root forge (gameplay §3.4; pedagogy §3): one family per run.
 * game-designer, task C-CIT. Pure and deterministic from the rng (as the event puzzles are).
 *
 * 4–5 family words, bank members always among them. Stone: the root is shown as locked ingots; a first strike taps the
 * 3 root letters of one word; each word is built from its pattern letters (+1 spare tile so it is not just ordering).
 * Iron: the root is shown, every word is typed. Diamond: the root is hidden (an anchor word is heard) and one
 * look-alike intruder must be rejected.
 */
import type { CitadelTier, FamilyMember, ForgePuzzle, Rng, RootFamily, WordItem } from '../types';
import { letters, toRegularForm } from '../hebrew';

export const FORGE = {
  minWords: 4,
  maxWords: 5,
  /** Stone: extra tiles beside the pattern letters, drawn from the common pattern letters. */
  spareTiles: 1,
  spares: ['ו', 'י', 'ה', 'מ'],
} as const;

/** Indices of the root letters in the word, in order (final forms count as regular). Null when not found. */
export function rootIndices(word: string, root: string): number[] | null {
  const ls = letters(word).map(toRegularForm);
  const rs = letters(root).map(toRegularForm);
  const out: number[] = [];
  let from = 0;
  for (const r of rs) {
    const at = ls.indexOf(r, from);
    if (at < 0) return null;
    out.push(at);
    from = at + 1;
  }
  return out;
}

/**
 * The item a station records for a member: the bank item's id when it is one, else a practice-only id
 * ('x-<family>-<n>', outside the bank prefixes, so recordCitadelWord keeps it to stats).
 */
export function memberItem(family: RootFamily, member: FamilyMember): WordItem {
  const n = family.members.indexOf(member);
  return {
    kind: 'word', id: member.itemId ?? `x-${family.id}-${n < 0 ? member.text : n}`, text: member.text, speak: member.speak, hint: member.clue,
    grade: 6, biome: 'meadow', tags: ['root'], source: 'builtin', track: 'citadel', root: family.root, family: family.id,
  };
}

export function buildForge(family: RootFamily, tier: CitadelTier, rng: Rng): ForgePuzzle {
  const unique = family.members.filter((m, i, all) => all.findIndex((x) => x.text === m.text) === i && m.text !== family.intruder.text);
  const fits = unique.filter((m) => rootIndices(m.text, family.root) !== null);
  const usable = tier === 'stone' && fits.length > 0 ? fits : unique;
  const bank = rng.shuffle(usable.filter((m) => m.itemId));
  const other = rng.shuffle(usable.filter((m) => !m.itemId));
  const n = Math.min(usable.length, rng.int(FORGE.minWords, FORGE.maxWords));
  const chosen = rng.shuffle([...bank, ...other].slice(0, Math.max(n, Math.min(bank.length, FORGE.maxWords))));

  const words: ForgePuzzle['words'] = chosen.map((m) => {
    const w: ForgePuzzle['words'][number] = { text: m.text, clue: m.clue, speak: m.speak };
    if (m.itemId) w.itemId = m.itemId;
    if (tier === 'stone') {
      const idx = rootIndices(m.text, family.root);
      const ls = letters(m.text);
      const pattern = idx ? ls.filter((_, i) => !idx.includes(i)) : ls;
      const spares = Array.from({ length: FORGE.spareTiles }, () => rng.pick(FORGE.spares));
      w.tiles = rng.shuffle([...pattern, ...spares]);
    }
    return w;
  });

  const p: ForgePuzzle = { familyId: family.id, root: family.root, showRoot: tier !== 'diamond', words };
  if (tier === 'stone') {
    const tappable = words.filter((w) => rootIndices(w.text, family.root));
    if (tappable.length > 0) {
      const shortest = Math.min(...tappable.map((w) => letters(w.text).length));
      const word = rng.pick(tappable.filter((w) => letters(w.text).length === shortest)).text;
      p.rootTap = { word, letters: letters(word), rootIdx: rootIndices(word, family.root) as number[] };
    }
  }
  if (tier === 'diamond') p.intruder = { text: family.intruder.text, clue: family.intruder.clue };
  return p;
}
