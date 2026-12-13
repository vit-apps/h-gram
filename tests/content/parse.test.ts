import { describe, expect, it } from 'vitest';
import { parseParentText } from '../../src/content/parse';
import { toFullSpelling } from '../../src/content/full-spelling';
import type { ContentItem } from '../../src/core/types';
import { matchesItem, stripNikud } from '../../src/core/hebrew';

const texts = (items: ContentItem[]) => items.map((i) => i.text);

describe('parseParentText (Review Focus #1)', () => {
  it('converts vocalized defective spelling to full spelling; a bank word takes the bank spelling and speak', () => {
    const { items, review } = parseParentText('שֻׁלְחָן', 'l1');
    expect(items).toHaveLength(1);
    const it0 = items[0]!;
    expect(it0.text).toBe('שולחן');
    expect(it0.speak).toBe('שׁוּלְחָן'); // the bank's speak
    expect(it0.kind).toBe('word');
    expect(review).toBeUndefined();
  });

  it('keeps the original vocalized text as speak for a word that is not in the bank', () => {
    const { items } = parseParentText('חִטָּה', 'l1');
    expect(items[0]!.text).toBe('חיטה');
    expect(items[0]!.speak).toBe('חִטָּה');
  });

  it('has no speak when the source has no nikud', () => {
    const { items } = parseParentText('כיסא', 'l1');
    expect(items[0]!.speak).toBeUndefined();
  });

  it('drops "1." / "1)" / "(2)" numbering and a trailing comma', () => {
    const { items } = parseParentText('1. שֻׁלְחָן,\n2) כיסא\n(3) מנורה\n4 - ספר', 'l1');
    expect(texts(items)).toEqual(['שולחן', 'כיסא', 'מנורה', 'ספר']);
  });

  it('drops bullets "•", "-", "*" and Hebrew-letter numbering', () => {
    const { items } = parseParentText('• כיסא\n- דלת\n* חלון\nא. גינה\nב) פרח', 'l1');
    expect(texts(items)).toEqual(['כיסא', 'דלת', 'חלון', 'גינה', 'פרח']);
  });

  it('splits words separated by commas inside a line', () => {
    const { items } = parseParentText('תפוח, בננה, ענבים', 'l1');
    expect(texts(items)).toEqual(['תפוח', 'בננה', 'ענבים']);
    expect(items.every((i) => i.kind === 'word')).toBe(true);
  });

  it('splits words separated by semicolons and tabs', () => {
    const { items } = parseParentText('ים; שמש\tחול', 'l1');
    expect(texts(items)).toEqual(['ים', 'שמש', 'חול']);
  });

  it('treats a line of 2+ words as a sentence, with punctuation removed', () => {
    const { items } = parseParentText('הַיֶּלֶד, רָץ לַגַּן!', 'l1');
    expect(items).toHaveLength(1);
    const s = items[0]!;
    expect(s.kind).toBe('sentence');
    expect(s.text).toBe('הילד רץ לגן');
    expect(stripNikud(s.speak!)).toBe(s.text);
    if (s.kind === 'sentence') {
      expect(s.focus.length).toBeGreaterThan(0);
      for (const f of s.focus) expect(s.text.split(' ')).toContain(f);
    }
  });

  it('splits several sentences on one line at the period', () => {
    const { items } = parseParentText('אני אוכל תפוח. אחי שותה מים.', 'l1');
    expect(texts(items)).toEqual(['אני אוכל תפוח', 'אחי שותה מים']);
  });

  it('a two-word line is a sentence', () => {
    const { items } = parseParentText('בית ספר', 'l1');
    expect(items[0]!.kind).toBe('sentence');
  });

  it('rejects Latin-only lines and keeps the Hebrew lines', () => {
    const { items, rejected } = parseParentText('hello\nשלום\nHello World 123', 'l1');
    expect(texts(items)).toEqual(['שלום']);
    expect(rejected).toEqual(['hello', 'Hello World 123']);
  });

  it('drops Latin words inside a Hebrew line', () => {
    const { items, rejected } = parseParentText('כלב dog', 'l1');
    expect(texts(items)).toEqual(['כלב']);
    expect(rejected).toEqual([]);
  });

  it('ignores blank lines, whitespace and digit/punctuation-only lines', () => {
    const { items, rejected } = parseParentText('\n\n   \nכלב\n\n12.\n---\n\r\nחתול\n', 'l1');
    expect(texts(items)).toEqual(['כלב', 'חתול']);
    expect(rejected).toEqual([]);
  });

  it('merges duplicates (with and without nikud) and keeps the first position', () => {
    const { items } = parseParentText('כלב\nחתול\nכֶּלֶב\nכלב, חתול', 'l1');
    expect(texts(items)).toEqual(['כלב', 'חתול']);
    expect(items[0]!.speak).toBe('כֶּלֶב');
  });

  it('assigns parent ids, list id and source', () => {
    const { items } = parseParentText('כלב\nחתול', 'abc');
    expect(items.map((i) => i.id)).toEqual(['p-abc-1', 'p-abc-2']);
    for (const i of items) {
      expect(i.source).toBe('parent');
      expect(i.listId).toBe('abc');
      expect(i.tags.length).toBeGreaterThan(0);
    }
  });

  it('keeps a geresh as ׳ (ג׳ירפה), from an apostrophe too', () => {
    const { items } = parseParentText("ג'ירפה\nצ׳יפס", 'l1');
    expect(texts(items)).toEqual(['ג׳ירפה', 'צ׳יפס']);
  });

  it('handles Windows line endings and a maqaf', () => {
    const { items } = parseParentText('כלב\r\nבית־ספר', 'l1');
    expect(texts(items)).toEqual(['כלב', 'בית ספר']);
  });

  it('returns nothing for empty input', () => {
    expect(parseParentText('', 'l1')).toEqual({ items: [], rejected: [] });
  });
});

/** parseParentText of one vocalized word → its stored text. */
const one = (w: string) => parseParentText(w, 'l1').items[0]?.text;
const flagged = (w: string) => parseParentText(w, 'l1').review ?? [];

describe('parseParentText: vocalized text → כתיב מלא', () => {
  it.each([
    ['שֻׁלְחָן', 'שולחן'], // kubutz → ו
    ['כִּסֵּא', 'כיסא'], // hiriq before a dagesh chazak → י
    ['סִפּוּר', 'סיפור'],
    ['תִּינוֹק', 'תינוק'], // yod already printed
    ['צִפּוֹר', 'ציפור'],
    ['דֹּב', 'דוב'], // holam → ו
    ['חֹרֶף', 'חורף'],
    ['מִטָּה', 'מיטה'],
    ['כֹּל', 'כל'], // exception
    ['רֹאשׁ', 'ראש'], // holam before a silent alef: no vav
    ['לֹא', 'לא'],
  ])('%s → %s', (src, want) => {
    expect(one(src)).toBe(want);
    expect(flagged(src)).toEqual([]);
  });

  it('merges שֻׁלְחָן and a typed שולחן into one item, in either order', () => {
    const a = parseParentText('שֻׁלְחָן\nשולחן', 'l1');
    expect(texts(a.items)).toEqual(['שולחן']);
    expect(a.items[0]!.speak).toBeDefined();
    const b = parseParentText('שולחן, שֻׁלְחָן', 'l1');
    expect(texts(b.items)).toEqual(['שולחן']);
    expect(b.items[0]!.speak).toBeDefined();
  });

  it('merges different printings of the same word (holam on the letter or on the vav)', () => {
    expect(texts(parseParentText('שָׁלֹום\nשָׁלוֹם\nשלום', 'l1').items)).toEqual(['שלום']);
  });

  it('dedupes on the converted form against a plain variant of a bank word (אִמָּא / אמא / אימא)', () => {
    const { items } = parseParentText('אִמָּא\nאמא', 'l1');
    expect(texts(items)).toEqual(['אמא']);
    expect(items[0]!.variants).toContain('אימא');
  });

  it('converts each word of a vocalized sentence and keeps the sentence as speak', () => {
    const { items, review } = parseParentText('הַיַּלְדָּה אוֹהֶבֶת סִפּוּרִים', 'l1');
    expect(items[0]!.kind).toBe('sentence');
    expect(items[0]!.text).toBe('הילדה אוהבת סיפורים');
    expect(items[0]!.speak).toBe('הַיַּלְדָּה אוֹהֶבֶת סִפּוּרִים');
    expect(review).toBeUndefined();
  });

  it('real words from early-grade books', () => {
    const cases: [string, string][] = [
      ['סֻכָּה', 'סוכה'], ['כֻּלָּם', 'כולם'], ['מְסֻכָּן', 'מסוכן'], ['קֻפְסָה', 'קופסה'],
      ['בֹּקֶר', 'בוקר'], ['אֹזֶן', 'אוזן'], ['כֹּבַע', 'כובע'], ['אֹכֶל', 'אוכל'], ['תֹּף', 'תוף'],
      ['יָרֹק', 'ירוק'], ['אָדֹם', 'אדום'], ['מְאֹד', 'מאוד'], ['פִּתְאֹם', 'פתאום'], ['גָּבֹהַּ', 'גבוה'],
      ['הַכֹּל', 'הכול'], ['בֹּא', 'בוא'], ['זֹאת', 'זאת'], ['שְׂמֹאל', 'שמאל'], ['פֹּה', 'פה'], ['אֵיפֹה', 'איפה'],
      ['גִּנָּה', 'גינה'], ['כִּתָּה', 'כיתה'], ['טִפָּה', 'טיפה'], ['מִלָּה', 'מילה'], ['רִמּוֹן', 'רימון'],
      ['קִפּוֹד', 'קיפוד'], ['גִּבּוֹר', 'גיבור'], ['עִפָּרוֹן', 'עיפרון'], ['דִּבֵּר', 'דיבר'], ['סִפֵּר', 'סיפר'],
      ['שִׁעוּר', 'שיעור'], ['צִלּוּם', 'צילום'], ['נִקּוּד', 'ניקוד'], ['הִכָּנֵס', 'היכנס'],
      ['רִאשׁוֹן', 'ראשון'], ['מִסְפָּר', 'מספר'], ['מִכְתָּב', 'מכתב'], ['שִׂמְחָה', 'שמחה'], ['דָּג', 'דג'],
      ['הִכִּיר', 'הכיר'], ['הִגִּיעַ', 'הגיע'], ['הִנֵּה', 'הנה'],
      ['תִּקְוָה', 'תקווה'], ['מִצְוָה', 'מצווה'], ['צַוָּאר', 'צוואר'], ['אֲוִיר', 'אוויר'], ['טַוָּס', 'טווס'],
      ['מָוֶת', 'מוות'], ['שָׁוֶה', 'שווה'], ['הַוֶּרֶד', 'הוורד'], ['צִוָּה', 'ציווה'], ['קַו', 'קו'],
      ['חַיָּל', 'חייל'], ['צַיָּר', 'צייר'], ['עָיֵף', 'עייף'], ['קְנִיָּה', 'קנייה'], ['עֲלִיָּה', 'עלייה'],
      ['הַיֶּלֶד', 'הילד'], ['הַיּוֹם', 'היום'], ['לְיַד', 'ליד'], ['מְיֻחָד', 'מיוחד'], ['לַיְלָה', 'לילה'],
      ['חַיִּים', 'חיים'], ['אֹתִיּוֹת', 'אותיות'],
      ['בַּיִת', 'בית'], ['זַיִת', 'זית'], ['עַיִן', 'עין'], ['קַיִץ', 'קיץ'],
      ['שָׁמַיִם', 'שמיים'], ['עֵינַיִם', 'עיניים'], ['רַגְלַיִם', 'רגליים'], ['יָדַיִם', 'ידיים'],
      ['מַיִם', 'מים'], ['יְרוּשָׁלַיִם', 'ירושלים'], ['צָהֳרַיִם', 'צוהריים'],
      ['מֹשֶׁה', 'משה'], ['תׇּכְנִית', 'תוכנית'], ['כׇּל', 'כל'],
    ];
    const got = cases.map(([src]) => one(src));
    expect(got).toEqual(cases.map(([, want]) => want));
    const unsure = cases.filter(([src]) => flagged(src).length > 0).map(([src]) => src);
    expect(unsure).toEqual([]);
  });

  it('gives הכול the common variant הכל', () => {
    expect(parseParentText('הַכֹּל', 'l1').items[0]!.variants).toEqual(['הכל']);
  });

  it('uses the bank spelling when the rules leave two readings open (בִּנְיָן, שַׁיָּרָה)', () => {
    expect(one('בִּנְיָן')).toBe('בניין');
    expect(one('שַׁיָּרָה')).toBe('שיירה');
    expect(one('מִתַּחַת')).toBe('מתחת');
    expect(flagged('בִּנְיָן\nשַׁיָּרָה\nמִתַּחַת')).toEqual([]);
  });

  it('flags uncertain words for review and leaves their letters as printed', () => {
    const { items, review } = parseParentText('מִשָּׁם\nיִפֹּל\nחַיָּה\nעָוֹן\nאֳרָנִים\nדוב', 'l1');
    expect(texts(items)).toEqual(['משם', 'יפול', 'חיה', 'עוון', 'אורנים', 'דוב']);
    expect(review).toEqual(['משם', 'יפול', 'חיה', 'עוון', 'אורנים']);
  });

  it('flags a word with partial nikud that the rules cannot finish', () => {
    const { items, review } = parseParentText('כִּפה', 'l1');
    expect(items[0]!.text).toBe('כפה');
    expect(review).toEqual(['כפה']);
  });

  it('does not flag a partially vocalized bank word (שֻׁלחן)', () => {
    const { items, review } = parseParentText('שֻׁלחן', 'l1');
    expect(items[0]!.text).toBe('שולחן');
    expect(review).toBeUndefined();
  });

  it('clears the review flag when the parent also typed the word without nikud', () => {
    const { items, review } = parseParentText('מִשָּׁם\nמשם', 'l1');
    expect(texts(items)).toEqual(['משם']);
    expect(review).toBeUndefined();
  });

  it('flags a sentence when one of its words is uncertain', () => {
    const { items, review } = parseParentText('הַחַיָּה רָצָה מִשָּׁם', 'l1');
    expect(items[0]!.text).toBe('החיה רצה משם');
    expect(review).toEqual(['החיה רצה משם']);
  });

  it('leaves unvocalized words exactly as typed, even when they are defective', () => {
    const { items, review } = parseParentText('שלחן', 'l1');
    expect(items[0]!.text).toBe('שלחן');
    expect(items[0]!.speak).toBeUndefined();
    expect(review).toBeUndefined();
  });
});

describe('toFullSpelling (rules alone, no bank)', () => {
  it.each([
    ['שֻׁלְחָן', 'שולחן'], ['כִּסֵּא', 'כיסא'], ['סִפּוּר', 'סיפור'], ['צִפּוֹר', 'ציפור'],
    ['דֹּב', 'דוב'], ['חֹרֶף', 'חורף'], ['מִטָּה', 'מיטה'], ['כֹּל', 'כל'], ['רֹאשׁ', 'ראש'], ['לֹא', 'לא'],
    ['אִמָּא', 'אימא'], ['חֲוָיָה', 'חוויה'], ['שִׁוְיוֹן', 'שוויון'], ['כִּוּוּן', 'כיוון'], ['וִילוֹן', 'וילון'],
    ['הִשְׁלִים', 'השלים'], ['אֱלֹהִים', 'אלוהים'], ['רֹעֶה', 'רועה'], ['תֹּאַר', 'תואר'], ['יֹאכַל', 'יאכל'],
  ])('%s → %s', (src, want) => {
    const r = toFullSpelling(src);
    expect(r.text).toBe(want);
    expect(stripNikud(r.text)).toBe(r.text);
  });

  it('drops shin/sin dots and other marks without spelling information', () => {
    expect(toFullSpelling('שְׂמֹאל').text).toBe('שמאל');
    expect(toFullSpelling('שׁלחן')).toEqual({ text: 'שלחן', review: false }); // only a shin dot: unvocalized
  });

  it('a misplaced holam over the alef of ראש is not trusted', () => {
    expect(toFullSpelling('ראֹש').text).toBe('ראש');
  });

  it('marks uncertain cases', () => {
    for (const w of ['מִכָּאן', 'יִפֹּל', 'חַיָּה', 'אֳרָנִים', 'כִּפה']) expect(toFullSpelling(w).review, w).toBe(true);
    for (const w of ['שֻׁלְחָן', 'דֹּב', 'לֹא', 'כִּסֵּא', 'בַּיִת']) expect(toFullSpelling(w).review, w).toBe(false);
  });
});


describe('parseParentText: sentence variants (R2)', () => {
  it('a parent "הכול טוב" accepts "הכל טוב" (with and without nikud)', () => {
    for (const src of ['הַכֹּל טוֹב', 'הכול טוב']) {
      const s = parseParentText(src, 'l1').items[0]!;
      expect(s.kind).toBe('sentence');
      expect(s.text).toBe('הכול טוב');
      expect(matchesItem('הכל טוב', s), src).toBe(true);
    }
  });

  it('a parent sentence with אמא accepts אימא', () => {
    const s = parseParentText('אִמָּא הָלְכָה לַגַּן', 'l1').items[0]!;
    expect(s.text).toBe('אמא הלכה לגן');
    expect(matchesItem('אימא הלכה לגן', s)).toBe(true);
  });

  it('a plain typed word gets the word variants too', () => {
    expect(parseParentText('הכל', 'l1').items[0]!.variants).toEqual(['הכול']);
  });
});

const LONG = 'הילדים הלכו לטיול ארוך ביער הגדול וראו שם ציפורים צבעוניות ופרחים יפים ושמחו מאוד כל היום כולו';

describe('parseParentText: long sentences (R4)', () => {
  it('the probe line is 94 characters', () => {
    expect(LONG.length).toBe(94);
  });

  it('splits a 94-character line at conjunction boundaries into sentences of ≤ 8 words and ≤ 60 characters', () => {
    const { items, rejected } = parseParentText(LONG, 'l1');
    expect(rejected).toEqual([]);
    expect(items.length).toBeGreaterThan(1);
    for (const i of items) {
      expect(i.kind).toBe('sentence');
      expect(i.text.split(' ').length).toBeLessThanOrEqual(8);
      expect(i.text.length).toBeLessThanOrEqual(60);
    }
    expect(items.map((i) => i.text).join(' ')).toBe(LONG);
  });

  it('splits at commas first', () => {
    const line = 'בבוקר קמנו מוקדם ואכלנו ארוחת בוקר טעימה, אחר כך הלכנו לגן החיות הגדול שבעיר';
    const { items } = parseParentText(line, 'l1');
    expect(items.map((i) => i.text)).toEqual([
      'בבוקר קמנו מוקדם ואכלנו ארוחת בוקר טעימה', 'אחר כך הלכנו לגן החיות הגדול שבעיר',
    ]);
  });

  it('keeps a vocalized speak per split piece', () => {
    const { items } = parseParentText('הַיְּלָדִים שִׂחֲקוּ בַּחָצֵר הַגְּדוֹלָה שֶׁל בֵּית הַסֵּפֶר, וְאַחַר כָּךְ הֵם אָכְלוּ אֲרוּחַת צָהֳרַיִם טְעִימָה', 'l1');
    expect(items.length).toBe(2);
    for (const i of items) expect(i.speak!.split(' ')).toHaveLength(i.text.split(' ').length);
    expect(items[1]!.speak!.startsWith('וְאַחַר')).toBe(true);
  });

  it('rejects a long line with no place to split, with a Hebrew note', () => {
    const line = 'הילדים הגדולים מהשכונה השכנה שיחקו בחצר הגדולה והירוקה של בית הספר הישן';
    const solid = 'הילדים הגדולים מהשכונה השכנה שיחקו בחצר הגדולה הירוקה של בית הספר הישן';
    const { items, rejected } = parseParentText(solid, 'l1');
    expect(items).toEqual([]);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatch(/ארוך/);
    expect(rejected[0]).not.toMatch(/[A-Za-z]/);
    expect(parseParentText(line, 'l1').rejected).toEqual([]);
  });

  it('leaves a short sentence alone', () => {
    expect(parseParentText('אני אוהב לשחק בכדור עם חברים', 'l1').items).toHaveLength(1);
  });
});

describe('parseParentText: geresh and gershayim (R5)', () => {
  it('skips words and sentences with gershayim and reports them', () => {
    const { items, rejected } = parseParentText('צה״ל\nכלב\nנסענו לבית החולים של צה"ל', 'l1');
    expect(texts(items)).toEqual(['כלב']);
    expect(rejected).toHaveLength(2);
    for (const r of rejected) expect(r).toMatch(/ראשי תיבות/);
  });

  it('skips an abbreviation geresh (וכו׳, כיתה ד׳, פרופ׳)', () => {
    const { items, rejected } = parseParentText("וכו'\nכיתה ד׳\nפרופ׳\nג׳\nשולחן", 'l1');
    expect(texts(items)).toEqual(['שולחן']);
    expect(rejected).toHaveLength(4);
  });

  it('keeps a geresh that stands for a sound (ג׳ ז׳ צ׳ ץ׳)', () => {
    const { items, rejected } = parseParentText('ג׳ירפה\nז׳קט\nצ׳יפס\nסנדוויץ׳\nאכלתי צ׳יפס טעים', 'l1');
    expect(texts(items)).toEqual(['ג׳ירפה', 'ז׳קט', 'צ׳יפס', 'סנדוויץ׳', 'אכלתי צ׳יפס טעים']);
    expect(rejected).toEqual([]);
  });
});

describe('vav exceptions (R6)', () => {
  it('דָּוִד is written דוד (Academy exception), also with a prefix', () => {
    expect(toFullSpelling('דָּוִד')).toEqual({ text: 'דוד', review: false });
    expect(toFullSpelling('לְדָוִד').text).toBe('לדוד');
    expect(one('דָּוִד')).toBe('דוד');
    expect(flagged('דָּוִד')).toEqual([]);
  });

  it('דּוֹד (uncle) stays דוד; other consonantal vavs still double', () => {
    expect(toFullSpelling('דּוֹד').text).toBe('דוד');
    expect(toFullSpelling('תִּקְוָה').text).toBe('תקווה');
    expect(toFullSpelling('הַוֶּרֶד').text).toBe('הוורד');
  });

  it('חַוָּה is flagged (the name חוה vs. the farm חווה)', () => {
    const r = toFullSpelling('חַוָּה');
    expect(r.text).toBe('חווה');
    expect(r.review).toBe(true);
  });
});
