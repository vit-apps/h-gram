import type { ContentItem, Grade, SentenceItem, WordItem } from '../core/types';
import { detectTags } from './tags';
import { hasNikud, stripNikud } from '../core/hebrew';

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

/**
 * Turns a parent's pasted (or OCR'd) text into content items.
 *
 * - One item per line; a line may hold several words separated by commas/semicolons/tabs.
 * - A line (or sentence inside a line) with 2+ words and no commas becomes a sentence.
 * - Numbering and bullets are dropped; nikud is moved to `speak`; Latin words are dropped.
 * - Lines with Latin but no Hebrew are returned in `rejected` (for a Hebrew notice).
 * - Duplicates (same text without nikud) are merged; the first one keeps its place.
 */
export function parseParentText(text: string, listId: string): { items: ContentItem[]; rejected: string[] } {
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

  const byText = new Map<string, { text: string; speak?: string }>();
  for (const p of pieces) {
    const plain = stripNikud(p);
    if (letterCount(plain) < 2) continue;
    const existing = byText.get(plain);
    const speak = hasNikud(p) ? p : undefined;
    if (!existing) byText.set(plain, speak ? { text: plain, speak } : { text: plain });
    else if (!existing.speak && speak) existing.speak = speak;
  }

  const items: ContentItem[] = [];
  let n = 1;
  for (const { text: t, speak } of byText.values()) {
    const id = `p-${listId}-${n++}`;
    const ws = t.split(' ');
    const base = {
      id, text: t, grade: gradeFor(t), biome: 'meadow' as const, tags: detectTags(t),
      source: 'parent' as const, listId, ...(speak ? { speak } : {}),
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
  return { items, rejected };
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
