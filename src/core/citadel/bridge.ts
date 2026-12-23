/**
 * Sentence bridge (gameplay §3.1): 3 sentences per run.
 * game-designer, task C-CIT. Pure and deterministic from the rng (as the event puzzles are).
 *
 * Stone: the shuffled word blocks of a heard sentence (prefixes glued). Iron: 1–2 prefixed words come bare and the
 * child glues the prefix from the chip shelf. Diamond: the prefixed words (1–3) are typed in full; the rest are blocks.
 * Prefixes come only from the Hebrew expert's split map (code can't tell ה|נחש from הר). A split whose
 * prefixes + stem don't spell its word is ignored.
 */
import type { BridgePuzzle, CitadelTier, PrefixSplit, Rng, SentenceItem } from '../types';

export const BRIDGE = {
  sentences: 3,
  /** Shorter sentences make a trivial bridge. */
  minWords: 3,
  /** Iron: bare words per sentence. */
  minBare: 1,
  maxBare: 2,
  /** Diamond: typed words per sentence (typing more on a phone is a wall, not a challenge). */
  maxTyped: 3,
  chips: ['ו', 'ה', 'ב', 'כ', 'ל', 'מ', 'ש'],
  /** Sentences are picked from the first `window × sentences` of the pool (the pool comes weakest first). */
  window: 2,
} as const;

/** Words of a sentence as shown on blocks (split on spaces; punctuation stays on its word). */
export function sentenceWords(text: string): string[] {
  return text.trim().split(/\s+/).filter((w) => w.length > 0);
}

/** The split entries that really spell their word in this sentence. */
function validSplits(words: readonly string[], split: PrefixSplit | undefined): PrefixSplit['words'] {
  if (!split) return [];
  return split.words.filter((w) => w.prefixes.length > 0 && w.stem.length > 0 && words[w.index] === w.prefixes + w.stem);
}

/** `k` distinct entries, chosen at random from the first `window × k` of `xs`. */
export function pickFromTop<T>(xs: readonly T[], k: number, rng: Rng, window: number = BRIDGE.window): T[] {
  const top = xs.slice(0, Math.max(k, window * k));
  return rng.shuffle(top).slice(0, k);
}

/** A shuffle that differs from the original order whenever that is possible. */
export function shuffleAway<T>(xs: readonly T[], rng: Rng, same: (a: T, b: T) => boolean): T[] {
  let out = rng.shuffle(xs);
  const distinct = xs.some((x) => !same(x, xs[0] as T));
  for (let tries = 0; distinct && tries < 8 && out.every((x, i) => same(x, xs[i] as T)); tries++) out = rng.shuffle(xs);
  if (distinct && out.every((x, i) => same(x, xs[i] as T))) out = [...out.slice(1), out[0] as T];
  return out;
}

function puzzle(s: SentenceItem, splits: PrefixSplit['words'], tier: CitadelTier, rng: Rng): BridgePuzzle {
  const words = sentenceWords(s.text);
  const base: BridgePuzzle = { sentenceId: s.id, words, blocks: [], chips: [], typed: [] };
  type Block = BridgePuzzle['blocks'][number];
  let blocks: Block[];
  if (tier === 'iron' && splits.length > 0) {
    const n = Math.min(splits.length, rng.int(BRIDGE.minBare, BRIDGE.maxBare));
    const bare = new Map(rng.shuffle(splits).slice(0, n).map((w) => [w.index, w]));
    blocks = words.map((text, i) => {
      const b = bare.get(i);
      return b ? { text: b.stem, bare: { stem: b.stem, prefixes: b.prefixes } } : { text };
    });
    base.chips = [...BRIDGE.chips];
  } else if (tier === 'diamond' && splits.length > 0) {
    const n = Math.min(splits.length, BRIDGE.maxTyped);
    base.typed = rng.shuffle(splits).slice(0, n).map((w) => w.index).sort((a, b) => a - b);
    blocks = words.filter((_, i) => !base.typed.includes(i)).map((text) => ({ text }));
  } else {
    blocks = words.map((text) => ({ text }));
  }
  base.blocks = shuffleAway(blocks, rng, (a, b) => a.text === b.text && !!a.bare === !!b.bare);
  return base;
}

/**
 * The run's bridges. `sentences` should be the citadel pool's sentences (weakest first); `splits` the content's
 * prefix map. Iron and diamond prefer sentences with a valid split and fill with plain ones only when short.
 */
export function buildBridge(sentences: readonly SentenceItem[], splits: readonly PrefixSplit[], tier: CitadelTier, rng: Rng): BridgePuzzle[] {
  const bySentence = new Map(splits.map((p) => [p.sentenceId, p]));
  const usable = sentences
    .filter((s, i, all) => all.findIndex((x) => x.id === s.id) === i)
    .map((s) => ({ s, words: validSplits(sentenceWords(s.text), bySentence.get(s.id)) }))
    .filter((x) => sentenceWords(x.s.text).length >= BRIDGE.minWords);
  let picked: typeof usable;
  if (tier === 'stone') {
    picked = pickFromTop(usable, BRIDGE.sentences, rng);
  } else {
    const split = usable.filter((x) => x.words.length > 0);
    picked = pickFromTop(split, BRIDGE.sentences, rng);
    if (picked.length < BRIDGE.sentences) {
      const plain = usable.filter((x) => x.words.length === 0);
      picked.push(...pickFromTop(plain, BRIDGE.sentences - picked.length, rng));
    }
  }
  return picked.map((x) => puzzle(x.s, x.words, tier, rng));
}
