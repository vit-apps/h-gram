import type { ContentItem, Grade, SentenceItem, WordItem } from '../core/types';
import { detectTags } from './tags';
import { hasNikud, stripNikud } from '../core/hebrew';
import { WORDS } from './bank-words';
import { toFullSpelling } from './full-spelling';
import { withWordVariants } from './sentence-variants';

const hasHebrew = (s: string) => /[\u05D0-\u05EA]/.test(s);
const hasLatin = (s: string) => /[A-Za-z]/.test(s);

const HEB = '\\u05D0-\\u05EA';
const NIKUD = '\\u0591-\\u05BD\\u05BF\\u05C1\\u05C2\\u05C4\\u05C5\\u05C7';

/** Leading list markers: "1.", "1)", "(1)", "12 -", "•", "-", "*", "א.", "ב)". */
const LIST_MARKER_RE = new RegExp(
  `^\\s*(?:\\(?\\d+\\s*[.)\\]:\\-–]?|[•·●▪◦○■□►✓✔*\\-–—]+|[${HEB}][.)])\\s*`,
);
/** A Latin word (possibly glued to digits/punctuation). */
const LATIN_TOKEN_RE = /\S*[A-Za-z]\S*/g;
/** Anything that is not a Hebrew letter, a nikud mark, a geresh/gershayim or whitespace. */
const JUNK_RE = new RegExp(`[^${HEB}${NIKUD}\\u05F3\\u05F4\\s]`, 'g');

/** Longest parent sentence kept as one item: the bank's 3–8 words, and short enough to type. */
export const MAX_SENTENCE_WORDS = 8;
export const MAX_SENTENCE_CHARS = 60;

/** Hebrew notes appended to `rejected` entries ("<text> (<note>)"). */
export const REJECT_NOTE = {
  long: 'משפט ארוך מדי',
  abbreviation: 'ראשי תיבות או קיצור',
} as const;

/** Result of parsing a parent's text. */
export interface ParseResult {
  items: ContentItem[];
  /**
   * Lines or pieces that did not become items:
   * - Latin-only lines, verbatim;
   * - Hebrew pieces skipped on purpose, as "<text> (<REJECT_NOTE>)": abbreviations (gershayim,
   *   abbreviation geresh) and long sentences that could not be split.
   */
  rejected: string[];
  /** Texts of items whose spelling was converted from nikud with an uncertain rule; present only when non-empty. */
  review?: string[];
}

/** One cleaned segment's words (nikud kept); a sentence piece is several segments (split at commas). */
type Piece = string[][];

/**
 * Turns a parent's pasted (or OCR'd) text into content items.
 *
 * - One item per line; a line may hold several words separated by commas/semicolons/tabs.
 * - A line (or sentence inside a line) with 2+ words becomes a sentence.
 * - A sentence over MAX_SENTENCE_WORDS words or MAX_SENTENCE_CHARS letters is split at commas,
 *   then before conjunctions (אבל, כי, ואז…), then before ו-words, into pieces of 2–8 words;
 *   when that is not possible it is rejected with REJECT_NOTE.long.
 * - Words with gershayim (צה״ל) or an abbreviation geresh (וכו׳, ד׳) are not spelling targets and
 *   can't be typed: the word, or the sentence holding it, is rejected with REJECT_NOTE.abbreviation.
 *   A geresh that stands for a sound (ג׳ירפה, ז׳קט, צ׳יפס, סנדוויץ׳) stays.
 * - Numbering and bullets are dropped; Latin words are dropped.
 * - Vocalized words (often כתיב חסר in children's books: שֻׁלְחָן) are converted to כתיב מלא
 *   (שולחן, see full-spelling.ts); the original vocalized text is kept as `speak`.
 *   A word that matches a built-in bank word takes the bank's spelling, `speak` and `variants`.
 *   Words converted with an uncertain rule are listed in `review`.
 * - Words and sentences get word-level `variants` (אמא → אימא, הכול → הכל), see sentence-variants.ts.
 * - Lines with Latin but no Hebrew are returned in `rejected` (for a Hebrew notice).
 * - Duplicates (same converted text) are merged; the first one keeps its place.
 */
export function parseParentText(text: string, listId: string): ParseResult {
  const rejected: string[] = [];
  const pieces: Piece[] = [];

  for (const rawLine of text.split(/\r?\n|\r/)) {
    const original = rawLine.trim();
    if (!original) continue;
    let line = original;
    // Strip leading list markers, possibly stacked ("1. • שולחן").
    for (let prev = ''; prev !== line; ) {
      prev = line;
      line = line.replace(LIST_MARKER_RE, '');
    }
    if (!hasHebrew(line)) {
      if (hasLatin(line)) rejected.push(original);
      continue;
    }
    line = line.replace(LATIN_TOKEN_RE, ' ');
    for (const chunk of line.split(/[.!?؟…]+/)) {
      const segments = chunk.split(/[,;،\t]+/).map(cleanSegment).filter((s) => s.length > 0);
      if (segments.length === 0) continue;
      const allSingle = segments.every((s) => !s.includes(' '));
      if (allSingle) pieces.push(...segments.map((s) => [[s]]));
      else pieces.push(segments.map((s) => s.split(' ')));
    }
  }

  const byText = new Map<string, Converted>();
  const add = (c: Converted) => {
    if (letterCount(c.text) < 2) return;
    const existing = byText.get(c.text);
    if (!existing) { byText.set(c.text, c); return; }
    if (!existing.speak && c.speak) existing.speak = c.speak;
    if (!existing.variants && c.variants) existing.variants = c.variants;
    existing.review = existing.review && c.review; // one sure occurrence is enough
  };
  for (const piece of pieces) {
    const flat = piece.flat();
    if (flat.some(isAbbreviation)) {
      rejected.push(note(stripNikud(flat.join(' ')), REJECT_NOTE.abbreviation));
      continue;
    }
    if (flat.length === 1) { add(convertPiece(flat[0] as string)); continue; }
    const conv = flat.map(convertWord);
    const out = conv.map((c) => c.text);
    const parts = splitSentence(out, segmentStarts(piece));
    if (!parts) { rejected.push(note(out.join(' '), REJECT_NOTE.long)); continue; }
    for (const [a, b] of parts) {
      const src = flat.slice(a, b).join(' ');
      add({
        text: out.slice(a, b).join(' '), review: conv.slice(a, b).some((c) => c.review),
        ...(hasNikud(src) ? { speak: src } : {}),
      });
    }
  }

  const items: ContentItem[] = [];
  let n = 1;
  const review: string[] = [];
  for (const { text: t, speak, variants, review: unsure } of byText.values()) {
    if (unsure) review.push(t);
    const id = `p-${listId}-${n++}`;
    const ws = t.split(' ');
    const base = {
      id, text: t, grade: gradeFor(t), biome: 'meadow' as const, tags: detectTags(t),
      source: 'parent' as const, listId, ...(speak ? { speak } : {}), ...(variants ? { variants } : {}),
    };
    if (ws.length === 1) {
      const w: WordItem = { ...base, kind: 'word' };
      items.push(withWordVariants(w));
    } else {
      const long = ws.filter((w) => letterCount(w) >= 3);
      const s: SentenceItem = { ...base, kind: 'sentence', focus: long.length > 0 ? long : ws };
      items.push(withWordVariants(s));
    }
  }
  return review.length ? { items, rejected, review } : { items, rejected };
}

const note = (t: string, why: string) => `${t} (${why})`;

/** Gershayim, or a geresh that marks an abbreviation or a numeral rather than a sound (ג׳ ז׳ צ׳ ץ׳). */
function isAbbreviation(word: string): boolean {
  const w = stripNikud(word);
  if (w.includes('\u05F4')) return true;
  if (!w.includes('\u05F3')) return false;
  if (letterCount(w) < 2) return true; // ג׳ as a numeral ("כיתה ג׳")
  return [...w].some((ch, i) => ch === '\u05F3' && !'גזצץ'.includes(w[i - 1] ?? ''));
}

/** Word indices where a comma segment starts (except the first). */
function segmentStarts(piece: Piece): Set<number> {
  const out = new Set<number>();
  let i = 0;
  for (const seg of piece) { if (i > 0) out.add(i); i += seg.length; }
  return out;
}

/** Conjunctions a long sentence may be split before. */
const CONJUNCTIONS = new Set([
  'אבל', 'אך', 'אולם', 'כי', 'אז', 'ואז', 'וגם', 'או', 'לכן', 'ולכן', 'כאשר', 'וכאשר', 'ואילו', 'אלא', 'כדי', 'וכדי',
]);

const fits = (ws: string[]) => ws.length >= 2 && ws.length <= MAX_SENTENCE_WORDS && ws.join(' ').length <= MAX_SENTENCE_CHARS;

/**
 * [start, end) word ranges of a sentence: the whole sentence when it fits, otherwise the fewest
 * pieces of 2–8 words / ≤ 60 letters, cutting only at commas, then also before conjunctions,
 * then also before ו-words. Null when no such split exists.
 */
function splitSentence(ws: string[], commas: Set<number>): [number, number][] | null {
  if (fits(ws)) return [[0, ws.length]];
  const conj = new Set(ws.map((w, i) => (i > 0 && CONJUNCTIONS.has(w) ? i : -1)).filter((i) => i > 0));
  const vav = new Set(ws.map((w, i) => (i > 0 && w.startsWith('ו') && letterCount(w) >= 3 ? i : -1)).filter((i) => i > 0));
  const tiers = [commas, new Set([...commas, ...conj]), new Set([...commas, ...conj, ...vav])];
  for (const cuts of tiers) {
    const r = fewestPieces(ws, cuts);
    if (r) return r;
  }
  return null;
}

function fewestPieces(ws: string[], cuts: Set<number>): [number, number][] | null {
  const n = ws.length;
  const points = [0, ...[...cuts].sort((a, b) => a - b), n];
  const best = new Map<number, [number, number][]>([[0, []]]);
  for (const end of points.slice(1)) {
    for (const start of points) {
      if (start >= end) break;
      const prev = best.get(start);
      if (!prev || !fits(ws.slice(start, end))) continue;
      const cur = best.get(end);
      if (!cur || prev.length + 1 < cur.length) best.set(end, [...prev, [start, end]]);
    }
  }
  return best.get(n) ?? null;
}

interface Converted { text: string; speak?: string; variants?: string[]; review: boolean }

let bankIndex: Map<string, WordItem> | null = null;
/** Built-in words by text and by accepted variant. */
function bankWord(w: string): WordItem | undefined {
  if (!bankIndex) {
    bankIndex = new Map();
    for (const item of WORDS) for (const v of item.variants ?? []) bankIndex.set(v, item);
    for (const item of WORDS) bankIndex.set(item.text, item); // main spellings win over variants
  }
  return bankIndex.get(w);
}
const isBankWord = (w: string) => bankWord(w) !== undefined;

/** One word: כתיב מלא spelling (bank spelling when it is a bank word). */
function convertWord(w: string): { text: string; review: boolean; variants?: string[]; bank?: WordItem } {
  if (!hasNikud(w)) return { text: w, review: false };
  const r = toFullSpelling(w, isBankWord);
  const bank = bankWord(r.text);
  if (bank) return { text: bank.text, review: false, bank, ...(bank.variants ? { variants: bank.variants } : {}) };
  return r;
}

/** One cleaned word (nikud kept) → stored text, speak, variants, review flag. */
function convertPiece(p: string): Converted {
  if (!hasNikud(p)) return { text: p, review: false };
  const c = convertWord(p);
  const speak = c.bank?.speak ?? p;
  return { text: c.text, speak, review: c.review, ...(c.variants ? { variants: c.variants } : {}) };
}

/** Normalises one segment to Hebrew words (nikud kept) separated by single spaces. */
function cleanSegment(seg: string): string {
  return seg
    .replace(/־/g, ' ') // maqaf joins words
    .replace(new RegExp(`([${HEB}][${NIKUD}]*)['’‘׳](?=[${HEB}]|\\s|$)`, 'g'), '$1׳') // geresh (ג׳ירפה)
    .replace(new RegExp(`([${HEB}][${NIKUD}]*)["”“״](?=[${HEB}])`, 'g'), '$1״') // gershayim (צה״ל)
    .replace(JUNK_RE, ' ')
    .replace(new RegExp(`(^|\\s)[${NIKUD}\\u05F3\\u05F4]+`, 'g'), '$1') // stray marks with no letter
    .replace(/\s+/g, ' ')
    .trim();
}

function letterCount(s: string): number {
  return (s.match(/[א-ת]/g) ?? []).length;
}

/** Rough grade from length: parents' lists have no grade, this only tunes drop tiers. */
function gradeFor(t: string): Grade {
  if (t.includes(' ')) return 3;
  const n = letterCount(t);
  if (n <= 3) return 2;
  if (n <= 5) return 3;
  if (n <= 7) return 4;
  return 5;
}
