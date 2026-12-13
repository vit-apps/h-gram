import type { ContentItem, Grade, SentenceItem, WordItem } from '../core/types';
import { detectTags } from './tags';
import { hasNikud } from '../core/hebrew';
import { WORDS } from './bank-words';
import { toFullSpelling } from './full-spelling';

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

/** Result of parsing a parent's text. */
export interface ParseResult {
  items: ContentItem[];
  /** Lines that had no Hebrew (Latin only), for a Hebrew notice. */
  rejected: string[];
  /** Texts of items whose spelling was converted from nikud with an uncertain rule; present only when non-empty. */
  review?: string[];
}

/**
 * Turns a parent's pasted (or OCR'd) text into content items.
 *
 * - One item per line; a line may hold several words separated by commas/semicolons/tabs.
 * - A line (or sentence inside a line) with 2+ words and no commas becomes a sentence.
 * - Numbering and bullets are dropped; Latin words are dropped.
 * - Vocalized words (often כתיב חסר in children's books: שֻׁלְחָן) are converted to כתיב מלא
 *   (שולחן, see full-spelling.ts); the original vocalized text is kept as `speak`.
 *   A word that matches a built-in bank word takes the bank's spelling, `speak` and `variants`.
 *   Words converted with an uncertain rule are listed in `review`.
 * - Lines with Latin but no Hebrew are returned in `rejected` (for a Hebrew notice).
 * - Duplicates (same converted text) are merged; the first one keeps its place.
 */
export function parseParentText(text: string, listId: string): ParseResult {
  const rejected: string[] = [];
  const pieces: string[] = [];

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
      if (allSingle) pieces.push(...segments);
      else pieces.push(segments.join(' '));
    }
  }

  const byText = new Map<string, Converted>();
  for (const p of pieces) {
    const c = convertPiece(p);
    if (letterCount(c.text) < 2) continue;
    const existing = byText.get(c.text);
    if (!existing) { byText.set(c.text, c); continue; }
    if (!existing.speak && c.speak) existing.speak = c.speak;
    if (!existing.variants && c.variants) existing.variants = c.variants;
    existing.review = existing.review && c.review; // one sure occurrence is enough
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
      items.push(w);
    } else {
      const long = ws.filter((w) => letterCount(w) >= 3);
      const s: SentenceItem = { ...base, kind: 'sentence', focus: long.length > 0 ? long : ws };
      items.push(s);
    }
  }
  return review.length ? { items, rejected, review } : { items, rejected };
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

/** A cleaned piece (word or sentence, nikud kept) → stored text, speak, variants, review flag. */
function convertPiece(p: string): Converted {
  if (!hasNikud(p)) return { text: p, review: false };
  const words = p.split(' ');
  if (words.length === 1) {
    const c = convertWord(p);
    const speak = c.bank?.speak ?? p;
    return { text: c.text, speak, review: c.review, ...(c.variants ? { variants: c.variants } : {}) };
  }
  const converted = words.map(convertWord);
  return { text: converted.map((c) => c.text).join(' '), speak: p, review: converted.some((c) => c.review) };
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
