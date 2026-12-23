/**
 * Homophone duel (gameplay §3.2; pedagogy §7): best of 5, context sentences with `choice`.
 * game-designer, task C-CIT. Pure and deterministic from the rng (as the event puzzles are).
 *
 * Stone: read aloud, tap 1 of 2 swords. Iron: read silently, plus a 2nd gap when the sentence holds another word of
 * the pair. Diamond: heard, the gap word is typed. Stone prefers step-A sets, iron A–B, diamond any step; the same
 * pair is never asked twice in a row while another pair is left.
 */
import type { CitadelTier, DuelRound, HomophoneSet, Rng, SentenceItem } from '../types';
import { sentenceWords } from './bridge';

export const DUEL = {
  rounds: 5,
  /** Hits that knock the mirror knight out of the ring (the host's rule; 5-0 is the flawless win). */
  knockout: 3,
  steps: { stone: ['A'], iron: ['A', 'B'], diamond: ['A', 'B', 'C'] } as const satisfies Record<CitadelTier, readonly HomophoneSet['step'][]>,
} as const;

interface Candidate { s: SentenceItem; words: string[]; set: string; step: HomophoneSet['step'] }

function valid(s: SentenceItem): string[] | null {
  const c = s.choice;
  if (!c || c.options.length < 2 || new Set(c.options).size !== c.options.length) return null;
  const words = sentenceWords(s.text);
  const answer = words[c.index];
  if (answer === undefined || !c.options.includes(answer)) return null;
  return words;
}

/** Orders the picks so no two neighbours share a pair (greedy, most-left pair first; ties by the rng order). */
function spread(xs: Candidate[]): Candidate[] {
  const left = [...xs];
  const out: Candidate[] = [];
  while (left.length > 0) {
    const prev = out[out.length - 1]?.set;
    const counts = new Map<string, number>();
    for (const x of left) counts.set(x.set, (counts.get(x.set) ?? 0) + 1);
    let best = -1;
    for (let i = 0; i < left.length; i++) {
      const x = left[i] as Candidate;
      if (x.set === prev) continue;
      if (best < 0 || (counts.get(x.set) ?? 0) > (counts.get((left[best] as Candidate).set) ?? 0)) best = i;
    }
    if (best < 0) best = 0;
    out.push(...left.splice(best, 1));
  }
  return out;
}

function round(x: Candidate, tier: CitadelTier, rng: Rng): DuelRound {
  const c = x.s.choice as NonNullable<SentenceItem['choice']>;
  const gaps: DuelRound['gaps'] = [{ index: c.index, options: rng.shuffle(c.options), answer: x.words[c.index] as string }];
  if (tier === 'iron') {
    const second = x.words.findIndex((w, i) => i !== c.index && c.options.includes(w));
    if (second >= 0) gaps.push({ index: second, options: rng.shuffle(c.options), answer: x.words[second] as string });
    gaps.sort((a, b) => a.index - b.index);
  }
  return { sentenceId: x.s.id, words: x.words, gaps, readAloud: tier !== 'iron', typed: tier === 'diamond' };
}

/**
 * The run's rounds (up to 5, fewer when the content is short). `sentences` are the duel's context sentences (those
 * with `choice`); `sets` give each its pair and step. A sentence outside every set counts as step A, its own pair.
 */
export function buildDuel(sentences: readonly SentenceItem[], sets: readonly HomophoneSet[], tier: CitadelTier, rng: Rng): DuelRound[] {
  const setOf = new Map<string, HomophoneSet>();
  for (const h of sets) for (const id of h.sentenceIds) if (!setOf.has(id)) setOf.set(id, h);
  const seen = new Set<string>();
  const all: Candidate[] = [];
  for (const s of sentences) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    const words = valid(s);
    if (!words) continue;
    const h = setOf.get(s.id);
    all.push({ s, words, set: h?.id ?? `own:${[...(s.choice?.options ?? [])].sort().join('|')}`, step: h?.step ?? 'A' });
  }
  const allowed = new Set<string>(DUEL.steps[tier]);
  const shuffled = rng.shuffle(all);
  const preferred = shuffled.filter((x) => allowed.has(x.step));
  const rest = shuffled.filter((x) => !allowed.has(x.step));
  const picks = [...preferred, ...rest].slice(0, DUEL.rounds);
  return spread(picks).map((x) => round(x, tier, rng));
}
