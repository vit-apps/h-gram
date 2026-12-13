/** Pure helpers for editing parent lists. No DOM, no storage. */
import type { ContentItem, ParentList } from '../../../core/types';

export type ParseFn = (text: string, listId: string) => { items: ContentItem[]; rejected: string[]; review?: string[] };

/** Id without hyphens, so 'p-<listId>-<n>' stays unambiguous. */
export function newListId(lists: readonly ParentList[], now: number): string {
  let base = `l${now.toString(36)}`;
  const used = new Set(lists.map((l) => l.id));
  while (used.has(base)) base += 'x';
  return base;
}

/** Next free numeric suffix for 'p-<listId>-<n>'. */
export function nextItemNumber(listId: string, items: readonly ContentItem[]): number {
  const prefix = `p-${listId}-`;
  let max = 0;
  for (const it of items) {
    if (!it.id.startsWith(prefix)) continue;
    const n = Number(it.id.slice(prefix.length));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return max + 1;
}

/** Strips nikud and spaces differences so duplicates are detected by plain text. */
function plain(text: string): string {
  return text.replace(/[\u0591-\u05C7]/g, '').replace(/\s+/g, ' ').trim();
}

/** Gives freshly parsed items unique ids inside the list and marks them as parent items. */
export function adoptItems(listId: string, existing: readonly ContentItem[], fresh: readonly ContentItem[]): { items: ContentItem[]; skippedDuplicates: number } {
  const seen = new Set(existing.map((i) => plain(i.text)));
  let n = nextItemNumber(listId, existing);
  const items: ContentItem[] = [];
  let skippedDuplicates = 0;
  for (const it of fresh) {
    const key = plain(it.text);
    if (seen.has(key)) { skippedDuplicates++; continue; }
    seen.add(key);
    items.push({ ...it, id: `p-${listId}-${n++}`, listId, source: 'parent' });
  }
  return { items, skippedDuplicates };
}

export interface ReplaceResult {
  /** The updated item, or null when the new text was rejected (not Hebrew / empty). */
  item: ContentItem | null;
  /** True when the text changed, so an old recording no longer matches. */
  textChanged: boolean;
  /** True when the new text was converted from nikud with an uncertain rule: the parent should check its spelling. */
  review: boolean;
}

/**
 * Re-parses edited text for one item. Keeps id, list and (when the text is unchanged) the recording.
 * Uses the first parsed item; the rest of the line is ignored.
 */
export function reparseItem(parse: ParseFn, listId: string, old: ContentItem, newText: string): ReplaceResult {
  const { items, review = [] } = parse(newText, listId);
  const first = items[0];
  if (!first) return { item: null, textChanged: false, review: false };
  const textChanged = plain(first.text) !== plain(old.text);
  const next: ContentItem = { ...first, id: old.id, listId, source: 'parent' };
  if (!textChanged && old.audioId) next.audioId = old.audioId;
  else delete next.audioId;
  return { item: next, textChanged, review: review.includes(first.text) };
}

/** Audio ids that belong to a list's items. */
export function audioIdsOf(items: readonly ContentItem[]): string[] {
  const out: string[] = [];
  for (const it of items) if (it.audioId) out.push(it.audioId);
  return out;
}

/** Key under which an item's recording is stored in the 'audio' store. */
export function recordingKey(item: Pick<ContentItem, 'id'>): string {
  return `rec-${item.id}`;
}

/** Default Hebrew list title when the parent leaves it empty. */
export function cleanTitle(title: string, fallback: string): string {
  const t = title.replace(/\s+/g, ' ').trim();
  return t || fallback;
}

const HEBREW_RE = /[\u05D0-\u05EA]/;
const LATIN_RE = /[A-Za-z]/;
const LATIN_TOKEN_RE = /\S*[A-Za-z]\S*/g;

/**
 * Cleans OCR output before it goes into the textarea: removes Latin words, then drops lines that no
 * longer contain a Hebrew letter (Latin-only lines, page numbers, symbols). No Latin ever reaches the screen.
 */
export function stripLatin(text: string): string {
  return text
    .split(/\r?\n|\r/)
    .map((line) => line.replace(LATIN_TOKEN_RE, ' ').replace(/[ \t]+/g, ' ').trim())
    .filter((line) => HEBREW_RE.test(line))
    .join('\n');
}

/** Rejected lines that may be shown to the parent: Hebrew, never Latin (e.g. abbreviations). */
export function showableRejected(rejected: readonly string[]): string[] {
  return rejected.filter((r) => HEBREW_RE.test(r) && !LATIN_RE.test(r));
}
