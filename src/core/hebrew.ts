import type { ContentItem } from './types';

/**
 * Hebrew text helpers. Pure, DOM-free.
 * Answer key: כתיב מלא without nikud; listed variants also match.
 */

/** Nikud + cantillation marks (keeps maqaf U+05BE, paseq U+05C0, sof pasuq U+05C3, nun hafukha U+05C6). */
const NIKUD_RE = /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/g;
const HEB_LETTER_RE = /[\u05D0-\u05EA]/;
const GERESH = '\u05F3'; // geresh
const GERSHAYIM = '\u05F4'; // gershayim

export function stripNikud(s: string): string {
  return s.normalize('NFD').replace(NIKUD_RE, '').normalize('NFC');
}

export function hasNikud(s: string): boolean {
  return /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/.test(s.normalize('NFD'));
}

function unifyQuotes(s: string): string {
  return s.replace(/['`\u2018\u2019]/g, GERESH).replace(/["\u201C\u201D]/g, GERSHAYIM);
}

/**
 * One word: strips nikud, punctuation and spaces; ASCII ' / " become ׳ / ״.
 * Geresh is kept only right after a letter (צ׳יפס); gershayim only between letters (צה״ל).
 */
export function normalizeWord(s: string): string {
  const src = Array.from(unifyQuotes(stripNikud(s)));
  let out = '';
  for (let i = 0; i < src.length; i++) {
    const ch = src[i] as string;
    if (HEB_LETTER_RE.test(ch)) out += ch;
    else if (ch === GERESH && out.length > 0 && !out.endsWith(GERESH)) out += ch;
    else if (ch === GERSHAYIM && out.length > 0) out += ch;
  }
  // gershayim only between letters
  while (out.endsWith(GERSHAYIM)) out = out.slice(0, -1);
  return out;
}

/** Sentence: nikud and punctuation removed, hyphen/maqaf → space, single spaces, trimmed. */
export function normalizeSentence(s: string): string {
  return stripNikud(s)
    .replace(/[-\u05BE\u2013\u2014]/g, ' ')
    .split(/\s+/)
    .map(normalizeWord)
    .filter((w) => w.length > 0)
    .join(' ');
}

/** Letters (graphemes) of a word; a geresh stays attached to its letter ('צ׳'). Spaces/punctuation dropped. */
export function letters(s: string): string[] {
  const out: string[] = [];
  for (const ch of unifyQuotes(stripNikud(s))) {
    if (HEB_LETTER_RE.test(ch)) out.push(ch);
    else if (ch === GERESH && out.length > 0 && !(out[out.length - 1] as string).endsWith(GERESH)) {
      out[out.length - 1] += ch;
    }
  }
  return out;
}

export function words(s: string): string[] {
  const n = normalizeSentence(s);
  return n ? n.split(' ') : [];
}

/** Non-final → final form. */
export const FINALS: Record<string, string> = { 'כ': 'ך', 'מ': 'ם', 'נ': 'ן', 'פ': 'ף', 'צ': 'ץ' };
const FINAL_TO_REGULAR: Record<string, string> = Object.fromEntries(
  Object.entries(FINALS).map(([k, v]) => [v, k]),
);

export function isFinalLetter(ch: string): boolean {
  return ch in FINAL_TO_REGULAR;
}

export function toRegularForm(ch: string): string {
  return FINAL_TO_REGULAR[ch] ?? ch;
}

/** Converts the last letter of the word to its final form (if it has one). */
export function toFinalForm(word: string): string {
  const chars = Array.from(word);
  const last = chars[chars.length - 1];
  if (last === undefined) return word;
  const fin = FINALS[last];
  if (fin) chars[chars.length - 1] = fin;
  return chars.join('');
}

/** Letters a child commonly confuses with each letter (sound-alike or shape traps). */
export const CONFUSABLES: Record<string, string[]> = {
  'ט': ['ת'],
  'ת': ['ט'],
  'כ': ['ק', 'ח', 'ך'],
  'ק': ['כ'],
  'ך': ['כ', 'ח'],
  'ח': ['כ', 'ה'],
  'ס': ['ש', 'צ'],
  'ש': ['ס'],
  'א': ['ע', 'ה'],
  'ע': ['א'],
  'ה': ['א', 'ח'],
  'ו': ['ב'],
  'ב': ['ו', 'פ'],
  'פ': ['ב', 'ף'],
  'ף': ['פ'],
  'מ': ['ם', 'נ'],
  'ם': ['מ'],
  'נ': ['ן', 'מ'],
  'ן': ['נ'],
  'צ': ['ץ', 'ס'],
  'ץ': ['צ'],
  'ד': ['ר'],
  'ר': ['ד'],
  'ג': ['ק'],
  'י': ['ו'],
  'ז': ['צ'],
  'ל': ['ר'],
};

const ALLOWED_CHAR_RE = /[\u0590-\u05FF\s.,!?:;'"()\-\u2013\u2014\u2018\u2019\u201C\u201D\u2026]/u;

/** True if s has at least one Hebrew letter and only Hebrew letters/marks, whitespace and punctuation (no Latin, no digits). */
export function isHebrewOnly(s: string): boolean {
  if (!HEB_LETTER_RE.test(s)) return false;
  for (const ch of s) if (!ALLOWED_CHAR_RE.test(ch)) return false;
  return true;
}

/** Correct if the normalized answer equals the item's text or any variant. Final-letter errors are wrong. */
export function matchesItem(answer: string, item: Pick<ContentItem, 'text'> & { variants?: string[] }): boolean {
  const a = normalizeSentence(answer);
  if (!a) return false;
  if (a === normalizeSentence(item.text)) return true;
  return (item.variants ?? []).some((v) => normalizeSentence(v) === a);
}

/** Edit-distance alignment; returns indices into `exp` that are substituted, missing, or next to an insertion. */
function diffSeq(exp: string[], act: string[]): number[] {
  const n = exp.length;
  const m = act.length;
  const d: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 0; i <= n; i++) d[i]![0] = i;
  for (let j = 0; j <= m; j++) d[0]![j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = exp[i - 1] === act[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
    }
  }
  const marks = new Set<number>();
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    const cur = d[i]![j]!;
    if (i > 0 && j > 0 && exp[i - 1] === act[j - 1] && cur === d[i - 1]![j - 1]!) {
      i--; j--;
    } else if (i > 0 && j > 0 && cur === d[i - 1]![j - 1]! + 1) {
      marks.add(i - 1); i--; j--;
    } else if (i > 0 && cur === d[i - 1]![j]! + 1) {
      marks.add(i - 1); i--;
    } else {
      // extra element in actual: mark the expected position where it was inserted
      if (n > 0) marks.add(Math.min(i, n - 1));
      j--;
    }
  }
  return [...marks].sort((a, b) => a - b);
}

/** Letter indices (into letters(expected)) that differ from actual. */
export function diffLetters(expected: string, actual: string): number[] {
  return diffSeq(letters(expected), letters(actual));
}

/** Word indices (into words(expected)) that differ from actual. */
export function diffWords(expected: string, actual: string): number[] {
  return diffSeq(words(expected), words(actual));
}
