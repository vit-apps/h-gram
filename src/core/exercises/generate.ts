import type { ContentItem, ExerciseSpec, ExerciseType, Rng, SpellTag } from '../types';
import { CONFUSABLES, FINALS, isFinalLetter, letters, matchesItem, normalizeWord, toRegularForm, words } from '../hebrew';
import { ladderFor, trapTags } from '../mastery';
import { misspell, misspellCandidates } from './misspell';

export interface GenerateCtx {
  rng: Rng;
  /** Content pool (reserved for pool-based distractors; generation is item-local today). */
  pool: ContentItem[];
  /** A Hebrew voice (or parent recording) is available. */
  tts: boolean;
}

/** Types that need speech; without TTS they fall back to the nearest visual type. */
const NO_TTS_FALLBACK: Partial<Record<ExerciseType, ExerciseType>> = {
  'hear-type': 'scramble',
  'hear-tiles': 'scramble',
  'dictation': 'find-mob',
  'missing-word': 'find-mob',
  'broken-ai': 'find-mob',
};

/** Letters used to pad option/tile sets when an item has too few confusables. */
const FILLER = ['א', 'ב', 'ד', 'ה', 'ו', 'י', 'ל', 'מ', 'ר', 'ש', 'ת'];

/**
 * The type that will actually be generated: coerces a type to the item's ladder
 * (word → hear-type, sentence → dictation), sound-alike → scramble without a trap tag,
 * and applies the no-TTS fallback.
 */
export function resolveType(item: ContentItem, type: ExerciseType, tts: boolean): ExerciseType {
  let t = type;
  if (!ladderFor(item).includes(t)) t = item.kind === 'word' ? 'hear-type' : 'dictation';
  if (t === 'sound-alike' && trapTags(item.tags).length === 0) t = 'scramble';
  if (!tts) t = NO_TTS_FALLBACK[t] ?? t;
  return t;
}

export function generateExercise(item: ContentItem, type: ExerciseType, ctx: GenerateCtx): ExerciseSpec {
  const { rng, tts } = ctx;
  const t = resolveType(item, type, tts);
  const hint = item.kind === 'word' && item.hint ? { hint: item.hint } : {};
  const itemId = item.id;
  switch (t) {
    case 'missing-letter': {
      const { display, blank, options, answer } = blankLetter(item, rng, null);
      return { type: t, itemId, display, blank, options, answer, ...hint, speak: tts };
    }
    case 'sound-alike': {
      const tags = rng.shuffle(trapTags(item.tags));
      for (const tag of tags) {
        const r = blankLetter(item, rng, tag);
        if (r.usedTag) return { type: t, itemId, display: r.display, blank: r.blank, options: r.options, answer: r.answer, tag, ...hint, speak: true };
      }
      const r = blankLetter(item, rng, null);
      return { type: t, itemId, display: r.display, blank: r.blank, options: r.options, answer: r.answer, tag: tags[0] ?? 'basic', ...hint, speak: true };
    }
    case 'pick-correct': {
      const answer = normalizeWord(item.text);
      const wrong = rng.shuffle(misspellCandidates(answer, item.tags).filter((s) => !matchesItem(s, item)));
      const distractors = wrong.slice(0, 2);
      for (let i = 0; distractors.length < 2 && i < 10; i++) {
        const s = misspell(answer, item.tags, rng, item.variants ?? []);
        if (!distractors.includes(s)) distractors.push(s);
      }
      return { type: t, itemId, options: rng.shuffle([answer, ...distractors]), answer, ...hint, speak: tts };
    }
    case 'scramble':
      return { type: t, itemId, tiles: scrambleTiles(letters(item.text), rng), answer: normalizeWord(item.text), ...hint, speak: tts };
    case 'hear-tiles': {
      const ls = letters(item.text);
      const decoys = decoyLetters(ls, 2, rng);
      return { type: t, itemId, tiles: scrambleTiles([...ls, ...decoys], rng), answer: normalizeWord(item.text), ...hint, speak: true };
    }
    case 'hear-type':
      // the meaning clue tells sound-alike words apart without giving away letters (ADR-0041)
      return { type: t, itemId, answer: item.kind === 'word' ? normalizeWord(item.text) : item.text, ...hint, speak: true };
    case 'find-mob': {
      const ws = words(item.text);
      const i = focusIndex(item, ws, rng);
      const right = ws[i] as string;
      const wrong = misspellInSentence(item, ws, i, rng);
      const shown = ws.slice();
      shown[i] = wrong;
      return { type: t, itemId, words: shown, wrongIndex: i, answer: right, speak: tts };
    }
    case 'missing-word': {
      const ws = words(item.text);
      const blank = focusIndex(item, ws, rng);
      const answer = ws[blank] as string;
      const shown = ws.slice();
      shown[blank] = '_';
      return { type: t, itemId, words: shown, blank, answer, speak: true };
    }
    case 'dictation':
      return { type: t, itemId, answer: item.text, speak: true };
    case 'broken-ai': {
      const ws = words(item.text);
      const i = focusIndex(item, ws, rng);
      const shown = ws.slice();
      shown[i] = misspellInSentence(item, ws, i, rng);
      // a second planted error in longer sentences, half the time
      const others = ws.map((w, k) => k).filter((k) => k !== i && letters(ws[k] as string).length >= 3);
      if (ws.length >= 4 && others.length > 0 && rng.next() < 0.5) {
        const k = rng.pick(others);
        shown[k] = misspell(ws[k] as string, [], rng);
      }
      if (matchesItem(shown.join(' '), item)) shown[i] = (ws[i] as string) + 'א';
      return { type: t, itemId, shown: shown.join(' '), answer: item.text, speak: true };
    }
  }
}

// ───────────── helpers ─────────────

/** Which letters each trap is about, and which options to offer at that spot. */
function trapSpot(tag: SpellTag, ls: string[]): { index: number; options: string[] }[] {
  const spots: { index: number; options: string[] }[] = [];
  const last = ls.length - 1;
  const add = (i: number, opts: string[]) => spots.push({ index: i, options: opts });
  const pairAt = (pair: string[]) => {
    ls.forEach((l, i) => {
      const reg = toRegularForm(l);
      if (pair.includes(reg) || pair.includes(l)) {
        add(i, pair.map((p) => (i === last ? (FINALS[p] ?? p) : p)));
      }
    });
  };
  switch (tag) {
    case 'tet-tav': pairAt(['ט', 'ת']); break;
    case 'kaf-kuf': pairAt(['כ', 'ק']); break;
    case 'samech-sin': pairAt(['ס', 'ש']); break;
    case 'alef-ayin': pairAt(['א', 'ע']); break;
    case 'het-chaf': pairAt(['ח', 'כ']); break;
    case 'vav-bet': pairAt(['ו', 'ב']); break;
    case 'final-letters': {
      const l = ls[last];
      if (l && isFinalLetter(l)) add(last, [l, toRegularForm(l)]);
      break;
    }
    case 'he-alef-end': {
      const l = ls[last];
      if (l === 'ה' || l === 'א') add(last, ['ה', 'א']);
      break;
    }
    case 'male-haser':
    case 'double-vav-yod':
      for (let i = 1; i < last; i++) if (ls[i] === 'ו' || ls[i] === 'י') add(i, ['ו', 'י']);
      break;
    default: break;
  }
  return spots;
}

function blankLetter(item: ContentItem, rng: Rng, tag: SpellTag | null): {
  display: string[]; blank: number; options: string[]; answer: string; usedTag: boolean;
} {
  const ls = letters(item.text);
  const answerWithout = (i: number, l: string) => {
    const copy = ls.slice();
    copy[i] = l;
    return copy.join('');
  };
  let blank: number;
  let options: string[];
  let usedTag = false;
  const spots = tag ? trapSpot(tag, ls) : [];
  if (spots.length > 0) {
    const s = rng.pick(spots);
    blank = s.index;
    options = s.options.slice();
    usedTag = true;
  } else {
    const withConf = ls.map((l, i) => (CONFUSABLES[l] ? i : -1)).filter((i) => i >= 0);
    blank = withConf.length > 0 ? rng.pick(withConf) : rng.int(0, Math.max(0, ls.length - 1));
    const a = ls[blank] as string;
    options = [a, ...rng.shuffle(CONFUSABLES[a] ?? []).slice(0, 2)];
  }
  const answer = ls[blank] as string;
  if (!options.includes(answer)) options.unshift(answer);
  // no option may form another accepted spelling; no duplicates
  options = [...new Set(options)].filter((o) => o === answer || !matchesItem(answerWithout(blank, o), item));
  const fillers = rng.shuffle(FILLER);
  for (const f of fillers) {
    if (options.length >= 3) break;
    if (!options.includes(f) && !matchesItem(answerWithout(blank, f), item)) options.push(f);
  }
  options = rng.shuffle(options.slice(0, 4));
  if (!options.includes(answer)) options[0] = answer;
  const display = ls.slice();
  display[blank] = '_';
  return { display, blank, options, answer, usedTag };
}

function scrambleTiles(tiles: string[], rng: Rng): string[] {
  if (tiles.length < 2 || new Set(tiles).size < 2) return tiles.slice();
  const orig = tiles.join('|');
  for (let i = 0; i < 12; i++) {
    const s = rng.shuffle(tiles);
    if (s.join('|') !== orig) return s;
  }
  return [...tiles.slice(1), tiles[0] as string];
}

function decoyLetters(ls: string[], n: number, rng: Rng): string[] {
  const inWord = new Set(ls);
  const pool = new Set<string>();
  for (const l of ls) for (const c of CONFUSABLES[l] ?? []) if (!inWord.has(c)) pool.add(c);
  const out = rng.shuffle([...pool]).slice(0, n);
  for (const f of rng.shuffle(FILLER)) {
    if (out.length >= n) break;
    if (!inWord.has(f) && !out.includes(f)) out.push(f);
  }
  return out;
}

/** Index of a focus word in the sentence (random among focus words), else the longest word. */
export function focusIndex(item: ContentItem, ws: string[], rng: Rng): number {
  const focus = item.kind === 'sentence' ? item.focus : [];
  const idx = focus.map((f) => ws.indexOf(normalizeWord(f))).filter((i) => i >= 0);
  if (idx.length > 0) return rng.pick(idx);
  let best = 0;
  ws.forEach((w, i) => { if (letters(w).length > letters(ws[best] ?? '').length) best = i; });
  return best;
}

/** Misspell word i of the sentence so that the whole sentence matches neither text nor any variant. */
function misspellInSentence(item: ContentItem, ws: string[], i: number, rng: Rng): string {
  const w = ws[i] as string;
  const ok = (cand: string) => {
    const s = ws.slice();
    s[i] = cand;
    return cand !== w && !matchesItem(s.join(' '), item);
  };
  const first = misspell(w, item.tags, rng);
  if (ok(first)) return first;
  for (const c of misspellCandidates(w, item.tags)) if (ok(c)) return c;
  let c = w + 'א';
  while (!ok(c)) c += 'א';
  return c;
}
