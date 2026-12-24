import { describe, expect, it } from 'vitest';
import { SENTENCES } from '../../src/content/bank-sentences';
import { WORDS } from '../../src/content/bank-words';
import { citadelContent } from '../../src/content/citadel';
import {
  MISCONCEPTION_ORDER, MISCONCEPTIONS, REAL_WORDS, isRealWord, misconceptionDistractors, spellRuleFor,
} from '../../src/content/misconceptions';
import { G } from '../../src/i18n/he-game';
import { REAL_WORDS_EXTRA } from '../../src/content/real-words';
import { hasNikud, matchesItem, normalizeSentence, normalizeWord, stripNikud } from '../../src/core/hebrew';
import type { ContentItem, SentenceItem, SpellMisconception, WordItem } from '../../src/core/types';

/**
 * Task HE-MIS (plan 2026-12-23 §C; spelling-advanced-pedagogy §1.3 and §14): the 21 named misconception rules,
 * REAL_WORDS and misconceptionDistractors. The validity filter is checked over the whole bank.
 */

const BANK: ContentItem[] = [...WORDS, ...SENTENCES, ...citadelContent().items];

function word(text: string, speak: string, variants?: string[]): WordItem {
  return { id: `w-fx-${text}`, kind: 'word', text, speak, grade: 6, biome: 'fire', tags: ['basic'], source: 'builtin', ...(variants ? { variants } : {}) };
}
function sentence(text: string, speak: string, focus: string[]): SentenceItem {
  return { id: `s-fx-${text}`, kind: 'sentence', text, speak, focus, grade: 6, biome: 'fire', tags: ['basic'], source: 'builtin' };
}

/** One or more worked examples per rule (pedagogy §1.3 table), with the exact distractor each must give. */
const EXAMPLES: { rule: SpellMisconception; item: ContentItem; want: string }[] = [
  { rule: 'merge-he', item: word('לים', 'לַיָּם'), want: 'להים' },
  { rule: 'merge-he', item: word('בגינה', 'בַּגִּינָּה'), want: 'בהגינה' },
  { rule: 'merge-he', item: word('באוהל', 'בָּאוֹהֶל'), want: 'בהאוהל' },
  { rule: 'merge-he', item: word('בהרים', 'בֶּהָרִים'), want: 'בההרים' },
  { rule: 'merge-he', item: word('שבגינה', 'שֶׁבַּגִּינָּה'), want: 'שבהגינה' },
  { rule: 'merge-he', item: sentence('אנחנו הולכים לים', 'אֲנַחְנוּ הוֹלְכִים לַיָּם', ['לים']), want: 'אנחנו הולכים להים' },
  { rule: 'split-prefix', item: word('ובבית', 'וּבַבַּיִת'), want: 'ו בבית' },
  { rule: 'split-prefix', item: word('כשהשמש', 'כְּשֶׁהַשֶּׁמֶשׁ'), want: 'כש השמש' },
  { rule: 'split-prefix', item: word('מהעץ', 'מֵהָעֵץ'), want: 'מ העץ' },
  { rule: 'smichut-he', item: word('בית הספר', 'בֵּית הַסֵּפֶר'), want: 'הבית ספר' },
  { rule: 'smichut-he', item: word('כדור הארץ', 'כַּדּוּר הָאָרֶץ'), want: 'הכדור ארץ' },
  { rule: 'final-mid', item: word('עצים', 'עֵצִים'), want: 'עץים' },
  { rule: 'final-mid', item: word('ענפים', 'עֲנָפִים'), want: 'ענףים' },
  { rule: 'final-mid', item: word('מלכה', 'מַלְכָּה'), want: 'מלךה' },
  { rule: 'final-missing', item: word('גן חיות', 'גַּן חַיּוֹת'), want: 'גנ חיות' },
  { rule: 'final-missing', item: word('מלך האש', 'מֶלֶךְ הָאֵשׁ'), want: 'מלכ האש' },
  { rule: 'hifil-yod', item: word('הדלקתי', 'הִדְלַקְתִּי'), want: 'הדליקתי' },
  { rule: 'hifil-yod', item: word('הגענו', 'הִגַּעְנוּ'), want: 'הגיענו' },
  { rule: 'hifil-yod', item: word('הצלחנו', 'הִצְלַחְנוּ'), want: 'הצליחנו' },
  { rule: 'piel-no-yod', item: word('טיפסנו', 'טִיפַּסְנוּ'), want: 'טפסנו' },
  { rule: 'piel-no-yod', item: word('קיבלתי', 'קִיבַּלְתִּי'), want: 'קבלתי' },
  { rule: 'piel-extra-yod', item: word('מדבר', 'מְדַבֵּר'), want: 'מדיבר' },
  { rule: 'piel-extra-yod', item: word('משחק', 'מְשַׂחֵק'), want: 'משיחק' },
  { rule: 'lamed-he-alef', item: word('קראתי', 'קָרָאתִי'), want: 'קריתי' },
  { rule: 'lamed-he-alef', item: word('קנתה', 'קָנְתָה'), want: 'קנאתה' },
  { rule: 'lamed-he-alef', item: word('שתינו', 'שָׁתִינוּ'), want: 'שתאנו' },
  { rule: 'lamed-he-alef', item: word('נמצאה', 'נִמְצְאָה'), want: 'נמצתה' },
  { rule: 'hitpael-unswap', item: word('הסתכלתי', 'הִסְתַּכַּלְתִּי'), want: 'התסכלתי' },
  { rule: 'hitpael-unswap', item: word('הצטערתי', 'הִצְטַעַרְתִּי'), want: 'התצערתי' },
  { rule: 'hitpael-unswap', item: word('השתמשנו', 'הִשְׁתַּמַּשְׁנוּ'), want: 'התשמשנו' },
  { rule: 'hitpael-unassimilate', item: word('הצטרפו', 'הִצְטָרְפוּ'), want: 'הצתרפו' },
  { rule: 'hitpael-unassimilate', item: word('הזדרזנו', 'הִזְדָּרַזְנוּ'), want: 'הזתרזנו' },
  { rule: 'nifal-haser', item: word('להיכנס', 'לְהִיכָּנֵס'), want: 'להכנס' },
  { rule: 'nifal-haser', item: word('להישאר', 'לְהִישָּׁאֵר'), want: 'להשאר' },
  { rule: 'pual-haser', item: word('תוקנו', 'תּוּקְּנוּ'), want: 'תקנו' },
  { rule: 'pual-haser', item: word('צולמה', 'צוּלְּמָה'), want: 'צלמה' },
  { rule: 'plural-gender', item: word('שולחנות', 'שׁוּלְחָנוֹת'), want: 'שולחנים' },
  { rule: 'plural-gender', item: word('נמלים', 'נְמָלִים'), want: 'נמלות' },
  { rule: 'plural-gender', item: word('הציפורים', 'הַצִּיפּוֹרִים'), want: 'הציפורות' },
  { rule: 'plural-stem', item: word('בתים', 'בָּתִּים'), want: 'ביתים' },
  { rule: 'plural-stem', item: word('עפרונות', 'עֶפְרוֹנוֹת'), want: 'עיפרונות' },
  { rule: 'vav-single', item: word('תקווה', 'תִּקְווָה'), want: 'תקוה' },
  { rule: 'vav-single', item: word('קווים', 'קַווִּים'), want: 'קוים' },
  { rule: 'vav-single', item: word('מזוודה', 'מִזְווָדָה'), want: 'מזודה' },
  { rule: 'yod-double-wrong', item: word('טיול', 'טִיּוּל'), want: 'טייול' },
  { rule: 'yod-double-wrong', item: word('בניין', 'בִּנְייָן'), want: 'בנין' },
  { rule: 'yod-double-wrong', item: word('שתייה', 'שְׁתִייָּה'), want: 'שתיה' },
  { rule: 'holam-extra-vav', item: word('זאת', 'זֹאת'), want: 'זואת' },
  { rule: 'holam-extra-vav', item: word('ראש', 'רֹאשׁ'), want: 'רואש' },
  { rule: 'hiriq-extra-yod', item: word('מכתב', 'מִכְתָּב'), want: 'מיכתב' },
  { rule: 'hiriq-extra-yod', item: word('עם', 'עִם'), want: 'עים' },
  { rule: 'hiriq-extra-yod', item: word('משפחה', 'מִשְׁפָּחָה'), want: 'מישפחה' },
  { rule: 'kubuts-no-vav', item: word('קופסה', 'קוּפְסָה', ['קופסא']), want: 'קפסה' },
  { rule: 'kubuts-no-vav', item: word('אוזניים', 'אוֹזְנַיִים'), want: 'אזניים' },
  { rule: 'kubuts-no-vav', item: word('שולחן', 'שׁוּלְחָן'), want: 'שלחן' },
  { rule: 'poss-yod', item: word('ידיים', 'יָדַיִים'), want: 'ידים' },
  { rule: 'poss-yod', item: word('רגליים', 'רַגְלַיִים'), want: 'רגלים' },
];

/** The rule must stay silent here: the error would be a real word, or the pattern is not the rule's. */
const SILENT: { rule: SpellMisconception; item: ContentItem; why: string }[] = [
  { rule: 'lamed-he-alef', item: word('קראה', 'קָרְאָה'), why: 'קרתה is a real word (קרה)' },
  { rule: 'yod-double-wrong', item: word('טייל', 'טִייֵּל'), why: 'טיל is a real word (context only)' },
  { rule: 'poss-yod', item: word('חבריו', 'חֲבֵרָיו'), why: 'חברו is a real word (context only)' },
  { rule: 'poss-yod', item: word('סתיו', 'סְתָיו'), why: 'the יו of סתיו is not a suffix' },
  { rule: 'piel-no-yod', item: word('סיפרה', 'סִיפְּרָה'), why: 'ספרה is a real word' },
  { rule: 'piel-no-yod', item: word('כיסא', 'כִּיסֵּא'), why: 'a noun, not a piel past' },
  { rule: 'piel-no-yod', item: word('סיפור', 'סִיפּוּר'), why: 'a noun, not a piel past' },
  { rule: 'piel-no-yod', item: word('טיילנו', 'טִייַּלְנוּ'), why: 'the יי is a doubled consonant' },
  { rule: 'nifal-haser', item: word('ניפגש', 'נִיפָּגֵשׁ'), why: 'נפגש is a real word (the past)' },
  { rule: 'nifal-haser', item: word('ניצחון', 'נִיצָּחוֹן'), why: 'a noun' },
  { rule: 'merge-he', item: word('כחול', 'כָּחוֹל'), why: 'כ is part of the word' },
  { rule: 'merge-he', item: word('באבנים', 'בַּאֲבָנִים'), why: 'patah before hataf: no article' },
  { rule: 'merge-he', item: word('כלב', 'כֶּלֶב'), why: 'כ is part of the word' },
  { rule: 'merge-he', item: word('ברד', 'בָּרָד'), why: 'ב is part of the word' },
  { rule: 'split-prefix', item: word('שלי', 'שֶׁלִּי'), why: 'one word for a child' },
  { rule: 'split-prefix', item: word('הפרה', 'הַפָּרָה'), why: 'the article is not split' },
  { rule: 'split-prefix', item: word('מצוק', 'מָצוֹק'), why: 'מ is part of the word' },
  { rule: 'hifil-yod', item: word('הדליק', 'הִדְלִיק'), why: 'the י is right in the 3rd person' },
  { rule: 'hifil-yod', item: word('התכרבלנו', 'הִתְכַּרְבַּלְנוּ'), why: 'a hitpael' },
  { rule: 'hitpael-unswap', item: word('נסתר', 'נִסְתָּר'), why: 'a nifal, no swap' },
  { rule: 'vav-single', item: word('כיוון', 'כִּיווּן'), why: 'one consonant ו and one vowel ו' },
  { rule: 'vav-single', item: word('מצוות', 'מִצְווֹת'), why: 'one consonant ו and one vowel ו (מצות is real)' },
  { rule: 'kubuts-no-vav', item: word('תפוח', 'תַּפּוּחַ'), why: 'a true shuruk' },
  { rule: 'kubuts-no-vav', item: word('סוכר', 'סוּכָּר'), why: 'סכר is a real word' },
  { rule: 'final-mid', item: word('שמיים', 'שָׁמַיִים'), why: 'not שם + a suffix' },
  { rule: 'hiriq-extra-yod', item: word('אמא', 'אִמָּא', ['אימא']), why: 'אימא is a variant' },
  { rule: 'holam-extra-vav', item: word('שמאל', 'שְׂמֹאל'), why: 'שמואל is a real word' },
  { rule: 'yod-double-wrong', item: word('ביום', 'בְּיוֹם'), why: 'the י starts the word after a prefix' },
];

/** A lexicon built independently of the code under test: bank texts, bank-sentence words, REAL_WORDS. */
const LEXICON = new Set<string>([
  ...REAL_WORDS_EXTRA.map(normalizeWord),
  ...BANK.flatMap((i) => [i.text, ...(i.variants ?? [])].flatMap((t) => {
    const n = normalizeSentence(t);
    return i.kind === 'word' ? [n, ...n.split(' ')] : n.split(' ');
  })),
]);

/** The changed tokens: [orig span, cand span] after removing the common token prefix and suffix. */
function changedSpan(orig: string, cand: string): [string[], string[]] {
  const o = normalizeSentence(orig).split(' ');
  const c = normalizeSentence(cand).split(' ');
  let p = 0;
  while (p < o.length && p < c.length && o[p] === c[p]) p++;
  let q = 0;
  while (q < o.length - p && q < c.length - p && o[o.length - 1 - q] === c[c.length - 1 - q]) q++;
  return [o.slice(p, o.length - q), c.slice(p, c.length - q)];
}

/** Letters changed inside one word: the lengths of the two middles after the common prefix/suffix. */
function letterEdit(a: string, b: string): [number, number] {
  const x = [...a];
  const y = [...b];
  let p = 0;
  while (p < x.length && p < y.length && x[p] === y[p]) p++;
  let q = 0;
  while (q < x.length - p && q < y.length - p && x[x.length - 1 - q] === y[y.length - 1 - q]) q++;
  return [x.length - p - q, y.length - p - q];
}

/** Expected token-span shape of each rule's one change spot. */
const SPAN: Partial<Record<SpellMisconception, [number, number]>> = { 'split-prefix': [1, 2], 'smichut-he': [2, 2] };

describe('the 21 rules', () => {
  it('every misconception id has a rule, in the pedagogy order', () => {
    expect(MISCONCEPTION_ORDER).toHaveLength(21);
    expect(new Set(MISCONCEPTION_ORDER).size).toBe(21);
    for (const id of MISCONCEPTION_ORDER) expect(typeof MISCONCEPTIONS[id]).toBe('function');
    expect(Object.keys(MISCONCEPTIONS).sort()).toEqual([...MISCONCEPTION_ORDER].sort());
  });

  it('every rule has at least one worked example', () => {
    const covered = new Set(EXAMPLES.map((e) => e.rule));
    expect(MISCONCEPTION_ORDER.filter((id) => !covered.has(id))).toEqual([]);
  });

  it('the fixtures are well-formed (speak strips to text)', () => {
    for (const { item } of [...EXAMPLES, ...SILENT]) expect(stripNikud(item.speak ?? '')).toBe(item.text);
  });

  for (const e of EXAMPLES) {
    it(`${e.rule}: ${e.item.text} → ${e.want}`, () => {
      expect(MISCONCEPTIONS[e.rule](e.item.text, e.item)).toBe(e.want);
      expect(misconceptionDistractors(e.item)).toContainEqual({ text: e.want, rule: e.rule });
    });
  }

  for (const s of SILENT) {
    it(`${s.rule} stays silent on ${s.item.text} (${s.why})`, () => {
      expect(MISCONCEPTIONS[s.rule](s.item.text, s.item)).toBeNull();
    });
  }

  it('without speak, the nikud rules stay silent (only the word-list rules can fire)', () => {
    const lists = new Set<SpellMisconception>(['smichut-he', 'final-mid', 'final-missing', 'plural-gender', 'plural-stem']);
    for (const e of EXAMPLES) {
      const bareItem = { ...e.item, speak: undefined } as ContentItem;
      for (const d of misconceptionDistractors(bareItem)) expect(lists.has(d.rule)).toBe(true);
    }
  });

  it('is pure and deterministic', () => {
    for (const i of BANK.slice(0, 200)) expect(misconceptionDistractors(i)).toEqual(misconceptionDistractors(i));
  });
});

describe('REAL_WORDS', () => {
  it('is the explicit list: Hebrew letters only, no nikud, no duplicates', () => {
    expect(REAL_WORDS).toBe(REAL_WORDS_EXTRA);
    for (const w of REAL_WORDS) {
      expect(hasNikud(w)).toBe(false);
      expect(w).toMatch(/^[א-ת]+$/);
    }
    expect(new Set(REAL_WORDS).size).toBe(REAL_WORDS.length);
  });

  it('includes the pedagogy §1.3 words', () => {
    for (const w of ['ספרה', 'דבר', 'הרגש', 'הסבר', 'חכמה', 'מילות', 'ביצות', 'שנות', 'טיל', 'ידי', 'עיני', 'ידו', 'חברו', 'מבית', 'להגן', 'קנאה']) {
      expect(REAL_WORDS).toContain(w);
    }
  });

  it('isRealWord knows every bank text and every bank-sentence word', () => {
    for (const i of BANK) {
      if (i.kind === 'word') expect(isRealWord(i.text)).toBe(true);
      else for (const w of normalizeSentence(i.text).split(' ')) expect(isRealWord(w)).toBe(true);
    }
    expect(isRealWord('להים')).toBe(false);
  });
});

describe('the validity filter over the whole bank (pedagogy §1.3, §14)', () => {
  const all = BANK.flatMap((item) => misconceptionDistractors(item).map((d) => ({ item, d })));

  it('the bank yields named distractors for most rules', () => {
    const fired = new Set(all.map((x) => x.d.rule));
    expect(fired.size).toBeGreaterThanOrEqual(15);
    expect(all.length).toBeGreaterThan(500);
  });

  it('a distractor is never the text or a variant', () => {
    const bad = all.filter(({ item, d }) => matchesItem(d.text, item) || normalizeSentence(d.text) === normalizeSentence(item.text));
    expect(bad.map(({ item, d }) => `${item.id}: ${d.text}`)).toEqual([]);
  });

  it('a distractor has no nikud and only Hebrew letters and single spaces', () => {
    const bad = all.filter(({ d }) => hasNikud(d.text) || !/^[א-ת]+( [א-ת]+)*$/.test(d.text));
    expect(bad.map(({ d }) => d.text)).toEqual([]);
  });

  it('the changed word is not a real word (REAL_WORDS, bank texts, bank-sentence words)', () => {
    const bad = all.filter(({ item, d }) => {
      const [, c] = changedSpan(item.text, d.text);
      const joined = c.join(' ');
      if (LEXICON.has(joined)) return true;
      return c.length === 1 && LEXICON.has(c[0] as string);
    });
    expect(bad.map(({ item, d }) => `${item.id} ${d.rule}: ${d.text}`)).toEqual([]);
  });

  it('a distractor differs from the text at one spot', () => {
    const bad = all.filter(({ item, d }) => {
      const [o, c] = changedSpan(item.text, d.text);
      const [wo, wc] = SPAN[d.rule] ?? [1, 1];
      if (o.length !== wo || c.length !== wc) return true;
      if (wo === 1 && wc === 1) {
        const [x, y] = letterEdit(o[0] as string, c[0] as string);
        return x > 2 || y > 2 || (x === 0 && y === 0);
      }
      return false;
    });
    expect(bad.map(({ item, d }) => `${item.id} ${d.rule}: ${item.text} → ${d.text}`)).toEqual([]);
  });

  it('one rule per distractor: texts are distinct within an item, and every rule id is known', () => {
    for (const item of BANK) {
      const ds = misconceptionDistractors(item);
      expect(new Set(ds.map((d) => normalizeSentence(d.text))).size).toBe(ds.length);
      expect(new Set(ds.map((d) => d.rule)).size).toBe(ds.length);
      for (const d of ds) expect(MISCONCEPTION_ORDER).toContain(d.rule);
    }
  });

  it('a distractor keeps the letters in order except the rule\'s own spot (sounds like the answer)', () => {
    // Every rule moves at most two letters (a silent ו/י/א/ה, a final form, a swap of two letters) or a space.
    const bad = all.filter(({ item, d }) => {
      const a = normalizeSentence(item.text).replace(/ /g, '');
      const b = normalizeSentence(d.text).replace(/ /g, '');
      const [x, y] = letterEdit(a, b);
      return x > 2 || y > 2;
    });
    // smichut-he moves the article to the other noun: allowed to span the first word
    expect(bad.filter(({ d }) => d.rule !== 'smichut-he').map(({ item, d }) => `${d.rule}: ${item.text} → ${d.text}`)).toEqual([]);
  });
});

describe('spellRuleFor and the rule lines (pedagogy §1.4)', () => {
  const bank: ContentItem[] = [...WORDS, ...SENTENCES];
  it('names the rule of the written distractor, else the item main trap, else nothing', () => {
    let named = 0;
    for (const item of bank) {
      const ds = misconceptionDistractors(item);
      if (ds.length === 0) { expect(spellRuleFor(item, 'אאא')).toBeNull(); continue; }
      named++;
      for (const d of ds) expect(spellRuleFor(item, d.text)).toBe(d.rule);
      expect(spellRuleFor(item, 'אאא')).toBe(ds[0]!.rule);
    }
    expect(named).toBeGreaterThan(0);
  });
  it('every rule has one short Hebrew line, no Latin, no nikud', () => {
    const lines = G.exercise.spellRule as Record<SpellMisconception, string>;
    expect(Object.keys(lines).sort()).toEqual([...MISCONCEPTION_ORDER].sort());
    for (const id of MISCONCEPTION_ORDER) {
      const s = lines[id];
      expect(s, id).toMatch(/[א-ת]/);
      expect(s, id).not.toMatch(/[A-Za-z]/);
      expect(hasNikud(s), id).toBe(false);
      expect(s.length, id).toBeLessThanOrEqual(80);
    }
  });
});
