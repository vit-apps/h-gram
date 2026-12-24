import { describe, expect, it } from 'vitest';
import { SENTENCES } from '../../src/content/bank-sentences';
import { WORDS } from '../../src/content/bank-words';
import { FAMILIES } from '../../src/content/citadel/families';
import { HOMOPHONE_SENTENCES, HOMOPHONES } from '../../src/content/citadel/homophones';
import { ITEMS } from '../../src/content/citadel/items';
import { MARKED, PREFIX_SPLITS } from '../../src/content/citadel/prefix-split';
import { SCROLLS } from '../../src/content/citadel/scrolls';
import { detectTags } from '../../src/content/tags';
import { hasNikud, isHebrewOnly, matchesItem, stripNikud, toRegularForm, words } from '../../src/core/hebrew';
import type { ContentItem, SentenceItem, SpellTag, WordItem } from '../../src/core/types';

const BANK: ContentItem[] = [...WORDS, ...SENTENCES];
const bankById = new Map(BANK.map((i) => [i.id, i]));
const itemById = new Map(ITEMS.map((i) => [i.id, i]));
const anyById = (id: string) => itemById.get(id) ?? bankById.get(id);
const regular = (s: string) => [...s].map(toRegularForm).join('');
const NEW_TAGS: SpellTag[] = ['root', 'binyan', 'prefix-merge', 'smichut', 'possessive', 'homophone', 'final-inflect', 'mater-edge'];
const LETTERS = /^[א-ת]+$/;
const LOOK_ALIKE: Record<string, string> = { 'ט': 'ת', 'ת': 'ט', 'כ': 'ק', 'ק': 'כ', 'ח': 'כ', 'א': 'ע', 'ע': 'א', 'ס': 'ש', 'ש': 'ס', 'ב': 'ו', 'ו': 'ב' };
/** A choice-slot word without trailing punctuation (bank context sentences may carry a comma: "כן, יש קן"). */
const bare = (w: string | undefined) => (w ?? '').replace(/[,.?!:]/g, '');

/** True when the letters of `root` appear in `word` in order (finals read as regular letters). */
function holdsRoot(word: string, root: string): boolean {
  let i = 0;
  for (const ch of regular(word)) if (ch === root[i]) i++;
  return i === root.length;
}

describe('citadel items (w-adv / s-adv)', () => {
  it('ids are unique, follow w-adv- / s-adv-, and never clash with a bank id', () => {
    const ids = ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const i of ITEMS) {
      expect(i.id, i.id).toMatch(i.kind === 'word' ? /^w-adv-[a-z0-9-]+$/ : /^s-adv-[a-z0-9-]+$/);
      expect(bankById.has(i.id), i.id).toBe(false);
    }
  });

  it('every item is grade 6, track citadel, built-in', () => {
    for (const i of ITEMS) {
      expect([i.grade, i.track, i.source], i.id).toEqual([6, 'citadel', 'builtin']);
    }
  });

  it('text is Hebrew without nikud; speak has nikud on every word and strips to text', () => {
    const bad = ITEMS.filter((i) => !isHebrewOnly(i.text) || hasNikud(i.text) || !i.speak
      || stripNikud(i.speak) !== i.text || i.speak.split(' ').some((w) => w.length > 1 && !hasNikud(w))
      || (i.kind === 'word' && !LETTERS.test(i.text)))
      .map((i) => `${i.id}: ${i.text} / ${i.speak}`);
    expect(bad).toEqual([]);
  });

  it('no text repeats inside the citadel or with the bank', () => {
    const bankTexts = new Set(BANK.map((i) => i.text));
    const seen = new Set<string>();
    const bad: string[] = [];
    for (const i of ITEMS) {
      if (seen.has(i.text) || bankTexts.has(i.text)) bad.push(`${i.id}: ${i.text}`);
      seen.add(i.text);
    }
    expect(bad).toEqual([]);
  });

  it('every item carries a new tag, and its trap tags are ones detectTags can see', () => {
    const bad: string[] = [];
    for (const i of ITEMS) {
      if (!i.tags.some((t) => NEW_TAGS.includes(t))) bad.push(`${i.id}: no new tag`);
      if (new Set(i.tags).size !== i.tags.length) bad.push(`${i.id}: duplicate tag`);
      const possible = new Set(detectTags(i.text));
      const extra = i.tags.filter((t) => !NEW_TAGS.includes(t) && t !== 'basic' && !possible.has(t));
      if (extra.length) bad.push(`${i.id}: ${extra.join(',')}`);
    }
    expect(bad).toEqual([]);
  });

  it('sentences have 3–8 words, no punctuation, and focus words that appear verbatim', () => {
    const bad: string[] = [];
    for (const s of ITEMS.filter((i): i is SentenceItem => i.kind === 'sentence')) {
      const ws = s.text.split(' ');
      if (ws.length < 3 || ws.length > 8) bad.push(`${s.id}: ${ws.length} words`);
      if (ws.join(' ') !== words(s.text).join(' ')) bad.push(`${s.id}: punctuation`);
      if (s.focus.length === 0 || s.focus.some((f) => !ws.includes(f))) bad.push(`${s.id}: focus`);
    }
    expect(bad).toEqual([]);
  });

  it('words have a kid clue that never holds the word', () => {
    const bad = ITEMS.filter((i): i is WordItem => i.kind === 'word')
      .filter((w) => !w.hint || w.hint.length < 3 || w.hint.includes(w.text) || /[A-Za-z]/.test(w.hint))
      .map((w) => `${w.id}: ${w.hint}`);
    expect(bad).toEqual([]);
  });

  it('the pedagogy §1.2 exclusions are respected', () => {
    const BANNED = ['הכול', 'הכל', 'ייכנס', 'יכנס', 'להירדם', 'בריכה', 'שיער'];
    const bad = ITEMS.filter((i) => i.text.split(' ').some((w) => BANNED.some((b) => w === b || w.endsWith(b) && w.length - b.length <= 2)))
      .map((i) => i.id);
    expect(bad).toEqual([]);
  });

  it('a sentence with אמא also accepts אימא', () => {
    const s = ITEMS.find((i) => i.text.split(' ').some((w) => w.endsWith('אמא')));
    expect(s).toBeDefined();
    expect(matchesItem(s!.text.replace('אמא', 'אימא'), s!)).toBe(true);
  });
});

describe('root families', () => {
  it('about 30 families, ids f-*, unique; roots are 3 regular letters', () => {
    expect(FAMILIES.length).toBeGreaterThanOrEqual(28);
    expect(FAMILIES.length).toBeLessThanOrEqual(32);
    expect(new Set(FAMILIES.map((f) => f.id)).size).toBe(FAMILIES.length);
    expect(new Set(FAMILIES.map((f) => f.root)).size).toBe(FAMILIES.length);
    for (const f of FAMILIES) {
      expect(f.id).toMatch(/^f-[a-z]+$/);
      expect(f.root, f.id).toMatch(/^[א-ת]{3}$/);
      expect(regular(f.root), f.id).toBe(f.root);
    }
  });

  it('4–6 members each; the root letters appear in order in every member', () => {
    const bad: string[] = [];
    for (const f of FAMILIES) {
      if (f.members.length < 4 || f.members.length > 6) bad.push(`${f.id}: ${f.members.length} members`);
      for (const m of f.members) if (!holdsRoot(m.text, f.root)) bad.push(`${f.id}: ${m.text}`);
    }
    expect(bad).toEqual([]);
  });

  it('the intruder is a look-alike that does not hold the root', () => {
    const bad: string[] = [];
    for (const f of FAMILIES) {
      const t = f.intruder.text;
      if (holdsRoot(t, f.root)) bad.push(`${f.id}: ${t} holds the root`);
      if (f.members.some((m) => m.text === t)) bad.push(`${f.id}: ${t} is a member`);
      // looks alike: it shares at least 2 of the root's letters, a sound-alike letter counting as the same (ט/ת, כ/ק…)
      const shared = [...f.root].filter((ch) => [...regular(t)].some((c) => c === ch || LOOK_ALIKE[c] === ch)).length;
      if (shared < 2) bad.push(`${f.id}: ${t} shares ${shared} root letters`);
      expect(f.intruder.itemId, f.id).toBeUndefined();
    }
    expect(bad).toEqual([]);
  });

  it('members and intruders: Hebrew letters, speak with nikud that strips to text, a clue', () => {
    const bad: string[] = [];
    for (const f of FAMILIES) {
      for (const m of [...f.members, f.intruder]) {
        if (!LETTERS.test(m.text) || !hasNikud(m.speak) || stripNikud(m.speak) !== m.text) bad.push(`${f.id}: ${m.text} / ${m.speak}`);
        if (!m.clue || m.clue.length < 3 || /[A-Za-z]/.test(m.clue) || hasNikud(m.clue)) bad.push(`${f.id}: clue of ${m.text}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('a clue never holds a member of its own family', () => {
    const bad: string[] = [];
    for (const f of FAMILIES) {
      for (const m of [...f.members, f.intruder]) {
        for (const other of f.members) if (m.clue.includes(other.text)) bad.push(`${f.id}: "${m.clue}" holds ${other.text}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('member texts are unique across families', () => {
    const all = FAMILIES.flatMap((f) => f.members.map((m) => m.text));
    expect(all.length - new Set(all).size).toBe(0);
  });

  it('a member that is a bank word points to that bank item; every other member to its citadel item', () => {
    const bankWord = new Map(WORDS.map((w) => [w.text, w.id]));
    const bad: string[] = [];
    for (const f of FAMILIES) {
      for (const m of f.members) {
        const bankId = bankWord.get(m.text);
        if (bankId) {
          if (m.itemId !== bankId) bad.push(`${f.id}: ${m.text} should be ${bankId}, is ${m.itemId}`);
          continue;
        }
        const item = m.itemId ? itemById.get(m.itemId) : undefined;
        if (!item || item.kind !== 'word') { bad.push(`${f.id}: ${m.text} has no citadel item`); continue; }
        if (item.text !== m.text || item.speak !== m.speak || item.hint !== m.clue || item.root !== f.root || item.family !== f.id) {
          bad.push(`${f.id}: ${m.text} item mismatch`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('each family has at least one bank member or none, and the bank members cover at least 25 words', () => {
    const bankMembers = FAMILIES.flatMap((f) => f.members.filter((m) => m.itemId && bankById.has(m.itemId)));
    expect(bankMembers.length).toBeGreaterThanOrEqual(25);
  });

  it('the three sound pairs: כתב/קטנ, טעמ/תאמ, עבד/אבד, both ways', () => {
    const byId = new Map(FAMILIES.map((f) => [f.id, f]));
    const pairs = FAMILIES.filter((f) => f.soundPair).map((f) => [f.root, byId.get(f.soundPair!)?.root].join('/'));
    expect(pairs.sort()).toEqual(['אבד/עבד', 'טעמ/תאמ', 'כתב/קטנ', 'עבד/אבד', 'קטנ/כתב', 'תאמ/טעמ'].sort());
    for (const f of FAMILIES.filter((x) => x.soundPair)) expect(byId.get(f.soundPair!)!.soundPair, f.id).toBe(f.id);
  });

  it('every citadel word belongs to a family', () => {
    const memberIds = new Set(FAMILIES.flatMap((f) => f.members.map((m) => m.itemId)));
    const orphans = ITEMS.filter((i) => i.kind === 'word' && !memberIds.has(i.id)).map((i) => i.id);
    expect(orphans).toEqual([]);
  });
});

describe('homophone sets', () => {
  const prefixOf = (word: string, base: string) => (word.endsWith(base) ? word.slice(0, word.length - base.length) : null);

  it('ids h-*, unique; 20+ sets across steps A, B and C; set words are distinct real words', () => {
    expect(new Set(HOMOPHONES.map((h) => h.id)).size).toBe(HOMOPHONES.length);
    expect(HOMOPHONES.length).toBeGreaterThanOrEqual(20);
    for (const step of ['A', 'B', 'C'] as const) expect(HOMOPHONES.filter((h) => h.step === step).length, step).toBeGreaterThanOrEqual(5);
    for (const h of HOMOPHONES) {
      expect(h.id).toMatch(/^h-[a-z]+$/);
      expect(h.words.length, h.id).toBeGreaterThanOrEqual(2);
      expect(new Set(h.words).size, h.id).toBe(h.words.length);
      for (const w of h.words) expect(LETTERS.test(w), `${h.id}: ${w}`).toBe(true);
    }
  });

  it('every sentence id resolves to a sentence with a choice, and belongs to one set only', () => {
    const ids = HOMOPHONES.flatMap((h) => h.sentenceIds);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      const s = anyById(id);
      expect(s?.kind, id).toBe('sentence');
      expect((s as SentenceItem).choice, id).toBeDefined();
    }
  });

  it('every citadel context sentence is in a set, and every row became an item', () => {
    const inSets = new Set(HOMOPHONES.flatMap((h) => h.sentenceIds));
    const rows = Object.values(HOMOPHONE_SENTENCES).flat().map(([slug]) => `s-adv-h-${slug}`);
    for (const id of rows) {
      expect(itemById.has(id), id).toBe(true);
      expect(inSets.has(id), id).toBe(true);
    }
    const choiceItems = ITEMS.filter((i) => i.kind === 'sentence' && i.choice).map((i) => i.id);
    expect(choiceItems.sort()).toEqual(rows.sort());
  });

  it('the answer is the word at choice.index, and is one of 2–3 distinct options', () => {
    for (const h of HOMOPHONES) {
      for (const id of h.sentenceIds) {
        const s = anyById(id) as SentenceItem;
        const { index, options } = s.choice!;
        const answer = bare(s.text.split(' ')[index]);
        expect(options, id).toContain(answer);
        expect(options.length, id).toBeGreaterThanOrEqual(2);
        expect(options.length, id).toBeLessThanOrEqual(3);
        expect(new Set(options).size, id).toBe(options.length);
        if (s.track === 'citadel') expect(s.focus, id).toEqual([answer]);
      }
    }
  });

  it('every option is a real word: a set word with the same prefix letters as the answer', () => {
    const bad: string[] = [];
    for (const h of HOMOPHONES) {
      for (const id of h.sentenceIds) {
        const s = anyById(id) as SentenceItem;
        const answer = bare(s.text.split(' ')[s.choice!.index]);
        const base = h.words.find((w) => prefixOf(answer, w) !== null && /^[ובכלמשה]*$/.test(prefixOf(answer, w)!));
        if (!base) { bad.push(`${id}: answer ${answer} is not a set word`); continue; }
        const p = prefixOf(answer, base)!;
        for (const o of s.choice!.options) if (!h.words.some((w) => p + w === o)) bad.push(`${id}: option ${o}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('each set word is the answer of at least one sentence (one context per meaning)', () => {
    const bad: string[] = [];
    for (const h of HOMOPHONES) {
      const answers = h.sentenceIds.map((id) => {
        const s = anyById(id) as SentenceItem;
        return bare(s.text.split(' ')[s.choice!.index]);
      });
      for (const w of h.words) if (!answers.some((a) => a === w || a.endsWith(w) && /^[ובכלמשה]+$/.test(a.slice(0, a.length - w.length)))) bad.push(`${h.id}: ${w}`);
    }
    expect(bad).toEqual([]);
  });

  it('only the answer matches: swapping in any other option gives a sentence that is marked wrong', () => {
    for (const h of HOMOPHONES) {
      for (const id of h.sentenceIds) {
        const s = anyById(id) as SentenceItem;
        const ws = s.text.split(' ');
        for (const o of s.choice!.options) {
          const swapped = ws.map((w, i) => (i === s.choice!.index ? w.replace(bare(ws[s.choice!.index]), o) : w)).join(' ');
          expect(matchesItem(swapped, s), `${id} with ${o}`).toBe(o === bare(ws[s.choice!.index]));
        }
      }
    }
  });
});

describe('prefix splits', () => {
  const PREFIX_CHAIN = /^ו?(?:כש|ש|מ)?[בכל]?ה?$/;

  it('every bank sentence tagged prefix has exactly one split, and every split is for such a sentence', () => {
    const tagged = SENTENCES.filter((s) => s.tags.includes('prefix')).map((s) => s.id).sort();
    const split = PREFIX_SPLITS.map((p) => p.sentenceId);
    expect(new Set(split).size).toBe(split.length);
    expect([...split].sort()).toEqual(tagged);
  });

  it('removing the marks reproduces the bank sentence exactly', () => {
    const bad = Object.entries(MARKED).filter(([id, m]) => bankById.get(id)?.text !== m.replace(/\|/g, ''))
      .map(([id, m]) => `${id}: ${m}`);
    expect(bad).toEqual([]);
  });

  it('every split word: text.split(" ")[index] === prefixes + stem, indices ascending', () => {
    const bad: string[] = [];
    for (const p of PREFIX_SPLITS) {
      const ws = (bankById.get(p.sentenceId) as SentenceItem).text.split(' ');
      if (p.words.length === 0) bad.push(`${p.sentenceId}: no prefixed word`);
      let last = -1;
      for (const w of p.words) {
        if (ws[w.index] !== w.prefixes + w.stem) bad.push(`${p.sentenceId}: ${w.index}`);
        if (w.index <= last) bad.push(`${p.sentenceId}: order`);
        last = w.index;
      }
    }
    expect(bad).toEqual([]);
  });

  it('prefixes are a valid chain (ו first, ה last; never ה after ב/כ/ל) and stems are 2+ letters', () => {
    const bad: string[] = [];
    for (const p of PREFIX_SPLITS) {
      for (const w of p.words) {
        if (!w.prefixes || !PREFIX_CHAIN.test(w.prefixes) || /[בכל]ה$/.test(w.prefixes)) bad.push(`${p.sentenceId}: ${w.prefixes}|${w.stem}`);
        if (w.stem.length < 2 || !LETTERS.test(w.stem)) bad.push(`${p.sentenceId}: stem ${w.stem}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('the hard cases: the ה of a word is not a prefix, the swallowed ה is not written', () => {
    const at = (id: string, i: number) => PREFIX_SPLITS.find((p) => p.sentenceId === id)!.words.find((w) => w.index === i);
    expect(at('s-snake-crawls', 0)).toEqual({ index: 0, prefixes: 'ה', stem: 'נחש' });
    expect(at('s-mountains-27', 1)).toBeUndefined(); // הרים = lifted
    expect(at('s-mountains-2', 3)).toEqual({ index: 3, prefixes: 'ה', stem: 'הר' });
    expect(at('s-fire-32', 2)).toEqual({ index: 2, prefixes: 'כש', stem: 'הר' }); // כשהר הגעש
    expect(at('s-fire-33', 0)).toEqual({ index: 0, prefixes: 'ה', stem: 'הפתעה' });
    expect(at('s-fire-18', 2)).toEqual({ index: 2, prefixes: 'ו', stem: 'התמדה' });
    expect(at('s-fire-39', 3)).toEqual({ index: 3, prefixes: 'וב', stem: 'מים' });
    expect(at('s-mountains-33', 3)).toEqual({ index: 3, prefixes: 'ב', stem: 'הרים' }); // בֶּהָרִים
  });
});

describe('scrolls', () => {
  it('12 scrolls, 4 per tier, unique ids and pictures', () => {
    expect(SCROLLS).toHaveLength(12);
    for (const t of ['stone', 'iron', 'diamond'] as const) expect(SCROLLS.filter((s) => s.tier === t), t).toHaveLength(4);
    expect(new Set(SCROLLS.map((s) => s.id)).size).toBe(12);
    expect(new Set(SCROLLS.map((s) => s.picture)).size).toBe(12);
    for (const s of SCROLLS) {
      expect(s.id).toMatch(/^sc-[a-z]+$/);
      expect(s.picture).toMatch(/^[a-z]+(-[a-z]+)*$/);
    }
  });

  it('3 citadel sentences each, at most 22 words, no sentence in two scrolls', () => {
    const used = new Set<string>();
    for (const sc of SCROLLS) {
      expect(sc.sentenceIds, sc.id).toHaveLength(3);
      let n = 0;
      for (const id of sc.sentenceIds) {
        const s = itemById.get(id);
        expect(s?.kind, id).toBe('sentence');
        expect(used.has(id), id).toBe(false);
        used.add(id);
        n += words(s!.text).length;
      }
      expect(n, sc.id).toBeLessThanOrEqual(22);
      expect(n, sc.id).toBeGreaterThanOrEqual(12);
    }
  });

  it('tiers grow: average length stone ≤ iron ≤ diamond', () => {
    const avg = (t: string) => {
      const sc = SCROLLS.filter((s) => s.tier === t);
      return sc.reduce((a, s) => a + s.sentenceIds.reduce((b, id) => b + words(itemById.get(id)!.text).length, 0), 0) / sc.length;
    };
    expect(avg('stone')).toBeLessThanOrEqual(avg('iron'));
    expect(avg('iron')).toBeLessThanOrEqual(avg('diamond'));
  });

  it('every citadel sentence without a choice is in a scroll', () => {
    const inScrolls = new Set(SCROLLS.flatMap((s) => s.sentenceIds));
    const orphans = ITEMS.filter((i) => i.kind === 'sentence' && !i.choice && !inScrolls.has(i.id)).map((i) => i.id);
    expect(orphans).toEqual([]);
  });
});

describe('review fixes 2026-12-24 (hebrew-expert)', () => {
  it('sc-notebook-2: חיפשתי has a shin dot (not sin) and no samech-sin tag', () => {
    const s = itemById.get('s-adv-sc-notebook-2')!;
    expect(s.speak!.split(' ')[0]).toBe('חִיפַּשְׁתִּי');
    expect(s.speak).not.toContain('ׂ');
    expect(s.tags).not.toContain('samech-sin');
    expect(s.tags).toContain('male-haser');
  });

  it('f-tpr intruder is the real word טופר (טוֹפֶר), not the non-word טפר', () => {
    const f = FAMILIES.find((x) => x.id === 'f-tpr')!;
    expect([f.intruder.text, f.intruder.speak]).toEqual(['טופר', 'טוֹפֶר']);
  });

  it('sc-rain-3: prefix-merge is backed by a focus word with a merged prefix (בדרך)', () => {
    const s = itemById.get('s-adv-sc-rain-3') as SentenceItem;
    expect(s.tags).toContain('prefix-merge');
    expect(s.focus).toContain('בדרך');
  });

  it('h-tal-2 is not tagged binyan', () => {
    expect(itemById.get('s-adv-h-tal-2')!.tags).not.toContain('binyan');
  });
});
