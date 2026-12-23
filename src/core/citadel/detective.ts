/**
 * Proofreading detective (gameplay §3.3; pedagogy §11): errors from named misconceptions, then misspell.
 * game-designer, task C-CIT. Pure and deterministic from the rng (as the event puzzles are).
 *
 * A note of 2–4 bank sentences on one theme (one biome when it can), errors planted one per word. Each error comes
 * from the content's misconception distractors when the word has one (the named rule, unused rules first), else from
 * `misspell` on the sentence's trap tags. Stone and iron put one error in each sentence; diamond spreads 2–4.
 * Iron adds one decoy: a correct word with a trap letter. Words that differ in a sentence variant are never targets.
 */
import type { CitadelTier, ContentItem, DetectivePuzzle, Rng, SentenceItem, SpellDistractor, SpellMisconception, WordItem } from '../types';
import { CONFUSABLES, letters, normalizeWord } from '../hebrew';
import { trapTags } from '../mastery';
import { misspell } from '../exercises/misspell';
import { sentenceWords } from './bridge';

export const DETECTIVE = {
  stone: { sentences: 2, minErrors: 2, maxErrors: 2, decoys: 0 },
  iron: { sentences: 3, minErrors: 3, maxErrors: 3, decoys: 1 },
  diamond: { sentences: 4, minErrors: 2, maxErrors: 4, decoys: 0 },
  /** A target word has at least this many letters (one-letter words make unfair errors). */
  minLetters: 2,
} as const satisfies Record<CitadelTier, { sentences: number; minErrors: number; maxErrors: number; decoys: number }> & { minLetters: number };

/** Leading and trailing punctuation of a token, so an error keeps the sentence's punctuation. */
function parts(token: string): { pre: string; core: string; post: string } {
  const m = /^([^א-ת]*)(.*?)([^א-ת]*)$/u.exec(token);
  return { pre: m?.[1] ?? '', core: m?.[2] ?? token, post: m?.[3] ?? '' };
}

interface Target { s: number; w: number; token: string; options: SpellDistractor[]; focus: boolean }

/** Sentences on one theme: a biome with enough sentences (random among them), else the largest; input order kept. */
function pickNote(sentences: readonly SentenceItem[], n: number, rng: Rng): SentenceItem[] {
  const uniq = sentences.filter((s, i, all) => all.findIndex((x) => x.id === s.id) === i && sentenceWords(s.text).length > 0);
  if (uniq.length <= n) return uniq;
  const groups = new Map<string, SentenceItem[]>();
  for (const s of uniq) groups.set(s.biome, [...(groups.get(s.biome) ?? []), s]);
  const big = [...groups.values()].filter((g) => g.length >= n);
  let chosen: SentenceItem[];
  if (big.length > 0) {
    chosen = rng.shuffle(rng.pick(big)).slice(0, n);
  } else {
    const largest = [...groups.values()].sort((a, b) => b.length - a.length)[0] as SentenceItem[];
    const others = uniq.filter((s) => !largest.includes(s));
    chosen = [...largest, ...rng.shuffle(others).slice(0, n - largest.length)];
  }
  const at = new Map(uniq.map((s, i) => [s.id, i]));
  return chosen.sort((a, b) => (at.get(a.id) ?? 0) - (at.get(b.id) ?? 0));
}

function targetsOf(s: SentenceItem, si: number, distractors: (item: ContentItem) => SpellDistractor[]): Target[] {
  const tokens = sentenceWords(s.text);
  const variants = (s.variants ?? []).map(sentenceWords);
  const focus = new Set(s.focus.map(normalizeWord));
  const out: Target[] = [];
  tokens.forEach((token, w) => {
    const { core } = parts(token);
    if (letters(core).length < DETECTIVE.minLetters || letters(core).join('') !== core) return;
    if (variants.some((v) => v.length !== tokens.length || v[w] !== token)) return;
    const item: WordItem = { kind: 'word', id: `${s.id}#${w}`, text: core, grade: s.grade, biome: s.biome, tags: s.tags, source: s.source };
    const banned = new Set([core, ...variants.map((v) => parts(v[w] ?? '').core)]);
    const options = distractors(item).filter((d) => d.text.length > 0 && !/\s/.test(d.text) && !banned.has(d.text));
    out.push({ s: si, w, token, options, focus: focus.has(core) });
  });
  return out;
}

/** How many errors each sentence gets: one each first (stone, iron), then round robin in random order. */
function allocate(total: number, sizes: readonly number[], rng: Rng): number[] {
  const out = sizes.map(() => 0);
  const order = rng.shuffle(sizes.map((_, i) => i));
  let left = total;
  while (left > 0) {
    let placed = false;
    for (const i of order) {
      if (left === 0) break;
      if ((out[i] as number) < (sizes[i] as number)) { out[i] = (out[i] as number) + 1; left -= 1; placed = true; }
    }
    if (!placed) break;
  }
  return out;
}

const TRAP_LETTERS = new Set(['ט', 'ת', 'כ', 'ק', 'ס', 'ש', 'א', 'ע', 'ח', 'ך']);

/**
 * The note. `sentences` are bank sentences the child knows (weakest first, or a scroll's sentences in order);
 * `distractors` is the content's misconceptionDistractors (an empty answer falls back to misspell).
 */
export function buildDetective(sentences: readonly SentenceItem[], distractors: (item: ContentItem) => SpellDistractor[], tier: CitadelTier, rng: Rng): DetectivePuzzle {
  const rule = DETECTIVE[tier];
  const note = pickNote(sentences, rule.sentences, rng);
  const shown = note.map((s) => sentenceWords(s.text));
  const targets = note.map((s, i) => targetsOf(s, i, distractors));
  const wanted = rng.int(rule.minErrors, rule.maxErrors);
  const perSentence = allocate(wanted, targets.map((t) => t.length), rng);

  const errors: DetectivePuzzle['errors'] = [];
  const used = new Set<SpellMisconception>();
  // sentences with the fewest named rules choose first, so the rich ones can still pick an unused rule
  const order = note.map((_, i) => i).sort((a, b) =>
    new Set((targets[a] as Target[]).flatMap((t) => t.options.map((o) => o.rule))).size
    - new Set((targets[b] as Target[]).flatMap((t) => t.options.map((o) => o.rule))).size || a - b);
  for (const si of order) {
    let pool = rng.shuffle(targets[si] as Target[]);
    for (let k = 0; k < (perSentence[si] as number); k++) {
      const score = (t: Target) => (t.options.some((o) => !used.has(o.rule)) ? 0 : t.options.length > 0 ? 1 : t.focus ? 2 : 3);
      pool = [...pool].sort((a, b) => score(a) - score(b));
      const t = pool.shift();
      if (!t) break;
      const { pre, core, post } = parts(t.token);
      let wrong: string;
      let named: SpellMisconception | undefined;
      if (t.options.length > 0) {
        const fresh = t.options.filter((o) => !used.has(o.rule));
        const d = rng.pick(fresh.length > 0 ? fresh : t.options);
        wrong = d.text;
        named = d.rule;
        used.add(d.rule);
      } else {
        const s = note[si] as SentenceItem;
        wrong = misspell(core, trapTags(s.tags), rng);
      }
      const shownWrong = pre + wrong + post;
      (shown[si] as string[])[t.w] = shownWrong;
      errors.push(named ? { s: si, w: t.w, wrong: shownWrong, right: t.token, rule: named } : { s: si, w: t.w, wrong: shownWrong, right: t.token });
    }
  }
  errors.sort((a, b) => a.s - b.s || a.w - b.w);

  const decoys: DetectivePuzzle['decoys'] = [];
  if (rule.decoys > 0) {
    const hit = new Set(errors.map((e) => `${e.s}:${e.w}`));
    const free = targets.flat().filter((t) => !hit.has(`${t.s}:${t.w}`));
    const tricky = (t: Target) => letters(parts(t.token).core).some((l) => TRAP_LETTERS.has(l) && (CONFUSABLES[l]?.length ?? 0) > 0);
    const ranked = rng.shuffle(free).sort((a, b) => Number(tricky(b)) - Number(tricky(a)) || Number(b.focus) - Number(a.focus));
    for (const t of ranked.slice(0, rule.decoys)) decoys.push({ s: t.s, w: t.w });
  }

  return { sentenceIds: note.map((s) => s.id), shown, errors, decoys, countShown: tier !== 'diamond' };
}
