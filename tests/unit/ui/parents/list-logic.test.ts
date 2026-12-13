import { describe, expect, it } from 'vitest';
import type { ContentItem, ParentList } from '../../../../src/core/types';
import { adoptItems, audioIdsOf, cleanTitle, newListId, showableRejected, stripLatin, nextItemNumber, recordingKey, reparseItem, type ParseFn } from '../../../../src/ui/screens/parents/list-logic';

const mk = (id: string, text: string, extra: Partial<ContentItem> = {}): ContentItem =>
  ({ id, kind: 'word', text, grade: 3, biome: 'meadow', tags: ['basic'], source: 'parent', listId: 'l1', ...extra }) as ContentItem;

const parse: ParseFn = (text, listId) => {
  const items: ContentItem[] = [];
  const rejected: string[] = [];
  text.split('\n').map((s) => s.trim()).filter(Boolean).forEach((line, i) => {
    if (/^[a-z ]+$/i.test(line)) rejected.push(line);
    else items.push(mk(`p-${listId}-${i + 1}`, line.replace(/[\u0591-\u05C7]/g, ''), { speak: line }));
  });
  return { items, rejected };
};

describe('ids', () => {
  it('newListId has no hyphen and is unique', () => {
    const lists = [{ id: newListId([], 1000) } as ParentList];
    const second = newListId(lists, 1000);
    expect(second).not.toBe(lists[0]!.id);
    expect(second).not.toContain('-');
  });
  it('nextItemNumber follows the highest suffix', () => {
    expect(nextItemNumber('l1', [])).toBe(1);
    expect(nextItemNumber('l1', [mk('p-l1-1', 'א'), mk('p-l1-7', 'ב'), mk('p-other-9', 'ג')])).toBe(8);
  });
  it('recordingKey', () => expect(recordingKey({ id: 'p-l1-3' })).toBe('rec-p-l1-3'));
});

describe('adoptItems', () => {
  it('renumbers after existing items and drops duplicates (nikud-insensitive)', () => {
    const existing = [mk('p-l1-1', 'שולחן'), mk('p-l1-2', 'כיסא')];
    const fresh = [mk('p-l1-1', 'שׁוּלְחָן'), mk('p-l1-2', 'מחברת'), mk('p-l1-3', 'מחברת')];
    const { items, skippedDuplicates } = adoptItems('l1', existing, fresh);
    expect(items.map((i) => [i.id, i.text])).toEqual([['p-l1-3', 'מחברת']]);
    expect(skippedDuplicates).toBe(2);
    expect(items[0]).toMatchObject({ source: 'parent', listId: 'l1' });
  });
});

describe('reparseItem', () => {
  it('keeps id and recording when the text is unchanged (even with nikud added)', () => {
    const old = mk('p-l1-4', 'שולחן', { audioId: 'rec-p-l1-4' });
    const r = reparseItem(parse, 'l1', old, 'שׁוּלְחָן');
    expect(r.textChanged).toBe(false);
    expect(r.item).toMatchObject({ id: 'p-l1-4', text: 'שולחן', audioId: 'rec-p-l1-4', speak: 'שׁוּלְחָן' });
  });
  it('drops the recording when the text changes', () => {
    const old = mk('p-l1-4', 'שולחן', { audioId: 'rec-p-l1-4' });
    const r = reparseItem(parse, 'l1', old, 'כיסא');
    expect(r.textChanged).toBe(true);
    expect(r.item!.audioId).toBeUndefined();
    expect(r.item!.id).toBe('p-l1-4');
  });
  it('passes the spelling review flag through for the edited item', () => {
    const withReview: ParseFn = (text, listId) => ({ ...parse(text, listId), review: ['כיסא'] });
    expect(reparseItem(withReview, 'l1', mk('p-l1-1', 'שולחן'), 'כִּיסֵּא').review).toBe(true);
    expect(reparseItem(withReview, 'l1', mk('p-l1-1', 'שולחן'), 'מחברת').review).toBe(false);
    expect(reparseItem(parse, 'l1', mk('p-l1-1', 'שולחן'), 'מחברת').review).toBe(false);
  });
  it('returns null for rejected text', () => {
    expect(reparseItem(parse, 'l1', mk('p-l1-1', 'א'), 'hello').item).toBeNull();
  });
});

describe('misc', () => {
  it('audioIdsOf', () => expect(audioIdsOf([mk('1', 'א', { audioId: 'x' }), mk('2', 'ב')])).toEqual(['x']));
  it('cleanTitle', () => {
    expect(cleanTitle('  מילים   לשבוע 3 ', 'רשימה')).toBe('מילים לשבוע 3');
    expect(cleanTitle('   ', 'רשימה')).toBe('רשימה');
  });
});

describe('stripLatin (OCR text before it reaches the textarea)', () => {
  it('drops Latin-only lines and Latin words, keeps Hebrew lines', () => {
    expect(stripLatin('שולחן\nhello world\nספר book\n  \nמחברת')).toBe('שולחן\nספר\nמחברת');
  });
  it('drops lines with no Hebrew letters at all (page numbers, symbols)', () => {
    expect(stripLatin('12\n---\nכיסא')).toBe('כיסא');
  });
  it('leaves nikud and punctuation of Hebrew lines alone', () => {
    expect(stripLatin('שֻׁלְחָן, כיסא.')).toBe('שֻׁלְחָן, כיסא.');
  });
});

describe('showableRejected', () => {
  it('keeps only rejected lines that are Hebrew and contain no Latin', () => {
    expect(showableRejected(['hello', 'צה״ל', 'ספר hello', '12'])).toEqual(['צה״ל']);
  });
});
