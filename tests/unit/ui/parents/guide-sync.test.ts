import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CITADEL, CITADEL_REWARD } from '../../../../src/core/citadel';
import { TABLE } from '../../../../src/core/fact-table';
import { JUMP, REMATCH } from '../../../../src/core/math-gates';
import { MATH_BOSS } from '../../../../src/core/math-progression';
import { CITADEL_COMMON } from '../../../../src/i18n/citadel/common';
import { MATH_COMMON } from '../../../../src/i18n/math/common';
import { MATH_GATES } from '../../../../src/i18n/math/gates';
import { MATH_OPS } from '../../../../src/i18n/math/ops';
import { MATH_ORDER } from '../../../../src/i18n/math/order';
import { MATH_ROUND } from '../../../../src/i18n/math/round';
import { MATH_TABLE_SCREEN } from '../../../../src/i18n/math/table-screen';
import { MATH_WELL } from '../../../../src/i18n/math/well';
import { GUIDE_SECTIONS } from '../../../../src/ui/screens/parents/guide-content';

/**
 * The parents' guide exists twice: `src/ui/screens/parents/guide-content.ts` (the in-game screen)
 * and `docs/guide/index.html` (the static page). They must say exactly the same thing.
 * This test renders the content the way the static page is built and compares them section by section.
 */

const HTML = readFileSync(join(process.cwd(), 'docs/guide/index.html'), 'utf8');
const LATIN = /[A-Za-z]/;

/** The math sections of the guide, in order. Both copies must contain every one of these titles. */
const MATH_TITLES = [
  'אי המספרים: חשבון בתוך המשחק',
  'עולמות ובוסים באי המספרים',
  'חמשת משחקי החשבון',
  'שבעת משחקי החשבון החדשים',
  'לוח הכפל: מעט בכל סבב',
  'חומת הכפל: בונים לוח כפל שלם',
  'קפיצת יהלום והבוסים שחוזרים',
  'הפתיל: משחק עם שעון',
  'איך קוראים את התקדמות החשבון',
  'למה אין רשימות חשבון',
];

/** The citadel sections (word island), in order; they sit between the events and the math island. */
const CITADEL_TITLES = [
  'מצודת האתגרים: משחקי איות למתקדמים',
  'ששת התחנות של המצודה',
  'איות מתקדם: להבין למה כותבים כך',
];

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Every line is a paragraph; consecutive lines that start with a bullet form one list. */
function renderBody(body: string): string {
  const out: string[] = [];
  let list: string[] = [];
  const flush = (): void => {
    if (list.length) out.push(`<ul>${list.map((l) => `<li>${l}</li>`).join('')}</ul>`);
    list = [];
  };
  for (const line of body.split(/\n+/)) {
    if (line.startsWith('• ')) list.push(esc(line.slice(2)));
    else {
      flush();
      out.push(`<p>${esc(line)}</p>`);
    }
  }
  flush();
  return out.join('');
}

interface HtmlSection { id: string; title: string; inner: string }

function htmlSections(): HtmlSection[] {
  const re = /<section class="card" id="([^"]+)">\s*<h2>([^<]*)<\/h2>\s*([\s\S]*?)\s*<\/section>/g;
  return [...HTML.matchAll(re)].map((m) => ({ id: m[1]!, title: m[2]!, inner: m[3]! }));
}

function htmlToc(): { href: string; title: string }[] {
  const toc = /<nav class="card toc"[\s\S]*?<\/nav>/.exec(HTML)?.[0] ?? '';
  return [...toc.matchAll(/<li><a href="#([^"]+)">([^<]*)<\/a><\/li>/g)].map((m) => ({ href: m[1]!, title: m[2]! }));
}

/** Every skill, biome and boss the game has: the guide names each one by its final Hebrew name. */
const SKILLS = Object.keys(MATH_COMMON.skillsFull) as (keyof typeof MATH_COMMON.skillsFull)[];
const BIOMES = Object.keys(MATH_COMMON.biomeNames) as (keyof typeof MATH_COMMON.biomeNames)[];
const BOSSES = Object.keys(MATH_COMMON.bossNames) as (keyof typeof MATH_COMMON.bossNames)[];
const section = (title: string): string => GUIDE_SECTIONS.find((x) => x.title === title)?.body ?? '';
const htmlInner = (title: string): string => htmlSections().find((x) => x.title === title)?.inner ?? '';

describe('parents guide: the two copies stay in sync', () => {
  it('the static page has one card per section, in the same order, with the same titles', () => {
    const secs = htmlSections();
    expect(secs.map((s) => s.title)).toEqual(GUIDE_SECTIONS.map((s) => s.title));
  });

  it('every section body is identical in both copies (paragraphs and bullets)', () => {
    const secs = htmlSections();
    GUIDE_SECTIONS.forEach((g, i) => {
      expect(secs[i]?.inner, `section ${i}: ${g.title}`).toBe(renderBody(g.body));
    });
  });

  it('the table of contents lists every section once, in order, and each link hits a card', () => {
    const toc = htmlToc();
    const secs = htmlSections();
    expect(toc.map((t) => t.title)).toEqual(GUIDE_SECTIONS.map((s) => s.title));
    expect(toc.map((t) => t.href)).toEqual(secs.map((s) => s.id));
    expect(new Set(secs.map((s) => s.id)).size).toBe(secs.length);
    for (const s of secs) expect(s.id).toMatch(/^[a-z][a-z0-9-]*$/);
  });

  it('section titles are unique and bodies are non-empty', () => {
    expect(new Set(GUIDE_SECTIONS.map((s) => s.title)).size).toBe(GUIDE_SECTIONS.length);
    for (const s of GUIDE_SECTIONS) expect(s.body.trim().length).toBeGreaterThan(40);
  });

  it('the page is Hebrew, right to left, and has no Latin letters in the visible text', () => {
    expect(HTML).toMatch(/<html lang="he" dir="rtl">/);
    const visible = HTML.replace(/<style>[\s\S]*?<\/style>/, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&[a-z]+;/g, ' ');
    expect(visible.match(LATIN)).toBeNull();
    // no Latin in attributes a person or a screen reader meets: title, aria-label
    expect(HTML.match(/(?:title|aria-label)="[^"]*[A-Za-z][^"]*"/g)).toBeNull();
  });
});

describe('parents guide: the math section', () => {
  const titles = GUIDE_SECTIONS.map((s) => s.title);
  const math = GUIDE_SECTIONS.filter((s) => MATH_TITLES.includes(s.title));
  const mathText = math.map((s) => `${s.title}\n${s.body}`).join('\n');
  const allText = GUIDE_SECTIONS.map((s) => `${s.title}\n${s.body}`).join('\n');

  it('both copies contain the same math section titles', () => {
    const htmlTitles = htmlSections().map((s) => s.title);
    for (const t of MATH_TITLES) {
      expect(titles, `guide-content.ts is missing: ${t}`).toContain(t);
      expect(htmlTitles, `docs/guide/index.html is missing: ${t}`).toContain(t);
    }
    // the math sections sit together, in the planned order
    const idx = MATH_TITLES.map((t) => titles.indexOf(t));
    idx.slice(1).forEach((v, i) => expect(v - idx[i]!, `${MATH_TITLES[i + 1]} follows ${MATH_TITLES[i]}`).toBe(1));
  });

  it('explains the two islands, what is shared, and what stays separate', () => {
    expect(mathText).toContain(MATH_COMMON.islands.word);
    expect(mathText).toContain(MATH_COMMON.islands.math);
    expect(mathText).toContain('עוברים לאי');
    expect(mathText).toMatch(/לבבות/);
    expect(mathText).toMatch(/תיק|אזמרג/);
    expect(mathText).toMatch(/לא איבד דבר/);
  });

  it('names the five games by their game names', () => {
    for (const name of ['מכרה העמודות', 'מסילת הקרונות', 'בניית המגדל', 'מי גדול יותר?', 'מילוי הבאר']) {
      expect(mathText, name).toContain(name);
    }
  });

  it('covers every skill (all 12) with its standard Hebrew name', () => {
    expect(SKILLS).toHaveLength(12);
    for (const k of SKILLS) expect(mathText, k).toContain(MATH_COMMON.skillsFull[k]);
    expect(mathText).toContain('100,000');
    expect(mathText).toContain('200,000'); // add.7 and sub.7 lift the cap
  });

  it('uses the final biome and boss names of the Hebrew expert (all 9 biomes, all 9 bosses), not the working names', () => {
    expect(BIOMES).toHaveLength(9);
    expect(BOSSES).toHaveLength(9);
    for (const b of BIOMES) expect(mathText, b).toContain(MATH_COMMON.biomeNames[b]);
    for (const b of BOSSES) expect(mathText, b).toContain(MATH_COMMON.bossNames[b]);
    // every biome and boss also sits in the worlds section, where a parent looks for it
    const worlds = section('עולמות ובוסים באי המספרים');
    for (const b of BIOMES) expect(worlds, b).toContain(MATH_COMMON.biomeNames[b]);
    for (const b of BOSSES) expect(worlds, b).toContain(MATH_COMMON.bossNames[b]);
    for (const old of ['קניון החיסור', 'עורב ההשאלה', 'שומר הצריח', 'מקדש הקרניים', 'אדון הלוח']) {
      expect(allText, old).not.toContain(old);
    }
  });

  it('names the seven new games by the names the game shows, and describes the four that have no own title', () => {
    const seven = section('שבעת משחקי החשבון החדשים');
    for (const name of [MATH_ORDER.title, MATH_OPS.title, MATH_ROUND.title]) expect(seven, name).toContain(name);
    for (const biome of [MATH_COMMON.biomeNames.farm, MATH_COMMON.biomeNames.temple, MATH_COMMON.biomeNames.village]) {
      expect(seven, biome).toContain(biome);
    }
    expect(seven).toContain('לוח הכפל');
    expect(seven).toMatch(/השטח בפנים וההיקף בחוץ/);
    expect(seven).toMatch(/אלכסון/);
    expect(seven).toMatch(/כפתור שמקריא/);
  });

  it('the sign rule is explained: greater-than and less-than always read left to right', () => {
    const seven = section('שבעת משחקי החשבון החדשים');
    expect(seven).toMatch(/משמאל לימין/);
    expect(seven).toMatch(/לא יתהפכו/);
  });

  it('uses the standard school terms (המרה, מונה, מכנה, מספר מעורב) and never the dropped ones', () => {
    for (const t of [MATH_COMMON.terms.carry, MATH_COMMON.terms.numerator, MATH_COMMON.terms.denominator, MATH_COMMON.terms.mixedNumber]) {
      expect(mathText, t).toContain(t);
    }
    for (const dropped of ['פריטה', 'שארית']) expect(mathText, dropped).not.toContain(dropped);
  });

  it('explains the fuse: where it applies, what a timeout costs, how it adapts, and the parents switch', () => {
    const fuse = GUIDE_SECTIONS.find((s) => s.title === 'הפתיל: משחק עם שעון')!.body;
    expect(fuse).toMatch(/בוס/);
    expect(fuse).toMatch(/זריז/);
    expect(fuse).toMatch(/לב אחד/);
    expect(fuse).toMatch(/הגדרות/);
    expect(fuse).toMatch(/כיבוי|לכבות|כבו/);
    expect(fuse).toMatch(/מספרים|ספירה לאחור/); // says that no number counts down
    expect(fuse).toMatch(/בהתחלה|נדיב/);
    expect(fuse).toMatch(/כרייה/); // mining is never timed
  });

  it('explains the fact heat map and the per-island progress', () => {
    const prog = GUIDE_SECTIONS.find((s) => s.title === 'איך קוראים את התקדמות החשבון')!.body;
    expect(prog).toMatch(/ירוק/);
    expect(prog).toMatch(/צהוב/);
    expect(prog).toMatch(/אדום/);
    expect(prog).toMatch(/אפור/);
    expect(prog).toMatch(/לוח הכפל/);
    expect(prog).toMatch(/אי המילים/);
    expect(prog).toMatch(/אי המספרים/);
  });

  it('states the math boss first-win reward exactly as MATH_BOSS.reward pays it (a regular apple, not a golden one)', () => {
    // MATH_BOSS.reward = { emerald: 2, apple: 1 }: תפוח (inventory apple) and תפוח זהב (the retry exercise) are different things
    expect(MATH_BOSS.reward).toEqual({ emerald: 2, apple: 1 });
    const worlds = GUIDE_SECTIONS.find((s) => s.title === 'עולמות ובוסים באי המספרים')!.body;
    const line = worlds.split('\n').find((l) => l.includes('ניצחון ראשון'));
    expect(line, 'the boss bullet names the first-win reward').toBeDefined();
    expect(line).toContain('שני אזמרגדים ותפוח.');
    expect(line).not.toContain('תפוח זהב');
    // the static page says the same
    const html = htmlSections().find((s) => s.title === 'עולמות ובוסים באי המספרים')!.inner;
    expect(html).toContain('ניצחון ראשון נותן דמות חדשה, שני אזמרגדים ותפוח.');
    expect(html).not.toContain('שני אזמרגדים ותפוח זהב');
  });

  it('every quoted hint in the games section is a line the game really shows (MATH_WELL.addedDenominators)', () => {
    const games = GUIDE_SECTIONS.find((s) => s.title === 'חמשת משחקי החשבון')!.body;
    expect(games).toContain(`״${MATH_WELL.addedDenominators}״`);
    expect(games).not.toContain('המכנה נשאר אותו דבר');
    const html = htmlSections().find((s) => s.title === 'חמשת משחקי החשבון')!.inner;
    expect(html).toContain(`״${esc(MATH_WELL.addedDenominators)}״`);
    expect(html).not.toContain('המכנה נשאר אותו דבר');
  });

  it('the progress section names the exact label of a topic not started yet (MATH_COMMON.notStarted)', () => {
    const prog = GUIDE_SECTIONS.find((s) => s.title === 'איך קוראים את התקדמות החשבון')!.body;
    expect(prog).toContain(`מסומן ״${MATH_COMMON.notStarted}״`);
    expect(prog).not.toContain('מסומן כך');
    const html = htmlSections().find((s) => s.title === 'איך קוראים את התקדמות החשבון')!.inner;
    expect(html).toContain(`מסומן ״${esc(MATH_COMMON.notStarted)}״`);
    expect(html).not.toContain('מסומן כך');
  });

  it('says why there are no math lists', () => {
    const body = GUIDE_SECTIONS.find((s) => s.title === 'למה אין רשימות חשבון')!.body;
    expect(body).toMatch(/יוצר/);
    expect(body).toMatch(/רשימ/);
  });

  it('never writes a spaced math expression: in a right-to-left paragraph it would render reversed', () => {
    // e.g. "403 − 158" or "7 × 8 = 56"; "3/4", "100,000" and a lone sign are safe
    const spaced = /\d\s*[×−+=÷*xX-]\s*\d/;
    for (const s of math) {
      const hits = (s.title + '\n' + s.body).split('\n').filter((l) => spaced.test(l));
      expect(hits, `spaced math expression in "${s.title}"`).toEqual([]);
    }
    // the same holds for the rest of the guide
    expect(allText.split('\n').filter((l) => /\d\s*[×−=÷]\s*\d/.test(l))).toEqual([]);
  });

  it('has no Latin letters and no emoji (the guide is plain Hebrew text)', () => {
    expect(allText.match(LATIN)).toBeNull();
    expect(allText.match(/\p{Extended_Pictographic}/u)).toBeNull();
  });

  it('the existing sections that math changes mention the new rules', () => {
    const get = (t: string): string => GUIDE_SECTIONS.find((s) => s.title === t)?.body ?? '';
    // hearts: a timeout is a normal mistake, and a long exercise costs at most one heart
    expect(get('לבבות ותפוח הזהב')).toMatch(/פתיל|זמן/);
    // night: each island has its own night
    expect(get('לילה ויצורים: חזרה על תרגול בזמן הנכון')).toMatch(/אי/);
    // backup: both islands are in the file, and an old backup still works
    expect(get('גיבוי ושחזור')).toMatch(/אי המספרים/);
    // settings: the timer switch
    expect(get('הגדרות וקלט קולי')).toMatch(/פתיל/);
    // voice: the math games need no voice (except the read-aloud button of a story), the citadel needs one
    expect(get('התקנת קול בעברית בסמסונג ובאנדרואיד')).toMatch(/חשבון/);
    expect(get('התקנת קול בעברית בסמסונג ובאנדרואיד')).toMatch(/מגילת הסיפור/);
    // phase 2: the citadel and the table in hearts, night, backup and settings
    expect(get('לבבות ותפוח הזהב')).toMatch(/פנסים/);
    expect(get('לילה ויצורים: חזרה על תרגול בזמן הנכון')).toMatch(/מצודת האתגרים/);
    expect(get('גיבוי ושחזור')).toMatch(/לוח הכפל/);
    expect(get('גיבוי ושחזור')).toMatch(/המצודה/);
    expect(get('גיבוי ושחזור')).toMatch(/גרסה ישנה/);
    expect(get('הגדרות וקלט קולי')).toMatch(/הזירה/);
    expect(get('איך קוראים את מסך ההתקדמות')).toMatch(/מצודת האתגרים/);
    expect(get('איך קוראים את התקדמות החשבון')).toMatch(/לוח הכפל של הילד/);
  });
});

describe('parents guide: the multiplication wall (חומת הכפל)', () => {
  const wall = section('חומת הכפל: בונים לוח כפל שלם');
  const wallHtml = htmlInner('חומת הכפל: בונים לוח כפל שלם');

  it('says the name of the wall and the names of the buttons exactly as the screen shows them', () => {
    expect(wall).toContain(MATH_COMMON.table.wall);
    expect(wall).toContain(`״${MATH_TABLE_SCREEN.craft}״`);
    expect(wall).toContain(`״${MATH_TABLE_SCREEN.rowState.waits}״`);
    expect(wall).toContain(`״${MATH_TABLE_SCREEN.window}״`);
    expect(wall).toContain(MATH_COMMON.skinNames['table-master']);
    // the block is "פנס מספרים" (singular); the guide says the plural of the same name
    expect(MATH_COMMON.blockNames['number-lamp']).toBe('פנס מספרים');
    expect(wall).toContain('פנסי מספרים');
    expect(wallHtml).toContain(`״${esc(MATH_TABLE_SCREEN.craft)}״`);
  });

  it('every number in the text is the number the rules use (TABLE, in words)', () => {
    // the row challenge: 3 blanks, pass at 2; the window: 4 blanks, pass at 3; a ride: 6 facts, 3 drops a day
    expect([TABLE.rowBlanks, TABLE.rowPassAt, TABLE.windowBlanks, TABLE.windowPassAt, TABLE.rideSize, TABLE.rideDropsPerDay]).toEqual([3, 2, 4, 3, 6, 3]);
    expect(wall).toContain('ושלושה מספרים חסרים');
    expect(wall).toContain('שני מספרים נכונים מתוך שלושה מספיקים');
    expect(wall).toContain('ארבעה מספרים חסרים, ושלושה נכונים מספיקים');
    expect(wall).toContain('שישה תרגילים מהשורה');
    expect(wall).toContain('רק בשלוש הנסיעות הראשונות בכל יום');
    // the retry gate: a second failure makes the row wait (maxRowFails)
    expect(TABLE.maxRowFails).toBe(2);
    expect(wall).toContain('אחרי כישלון שני');
    // the warm-up grows at 3 crafted rows (said in the worlds section)
    expect(TABLE.bossWarmupRows).toBe(3);
    expect(section('עולמות ובוסים באי המספרים')).toContain('שלוש שורות בלוח הכפל');
  });

  it('explains the anti-farming rules: no buying, time-based iron and gold, a crack is never a loss', () => {
    expect(wall).toMatch(/אי אפשר לקנות בלוק/);
    expect(wall).toMatch(/לא מקדם אותם/);
    expect(wall).toMatch(/סדק/);
    expect(wall).toMatch(/שתי תשובות נכונות מתקנות/);
    expect(wall).toMatch(/לא נעלם לעולם/);
  });

  it('names the tiers (stone, iron, gold) and says that no row has a fuse or hearts at stake', () => {
    for (const tier of ['אבן', 'ברזל', 'זהב', 'רסיס אור']) expect(wall, tier).toContain(tier);
    expect(wall).toMatch(/אין פתיל ואין לבבות על הכף/);
  });
});

describe('parents guide: the jump challenge and the awakened boss', () => {
  const jump = section('קפיצת יהלום והבוסים שחוזרים');

  it('quotes the button and the banner exactly, and says who can try and how often', () => {
    expect(jump).toContain(`״${MATH_GATES.jumpTitle}״`);
    expect(jump).toContain(`״${MATH_GATES.jumped}״`);
    expect(jump).toContain(`״${MATH_GATES.newDot}״`);
    expect(jump).toMatch(/פעם אחת ביום לכל עולם/);
    expect(jump).toMatch(/אף פעם לא בלוח הכפל/);
    expect(jump).toMatch(/לא קורה שום דבר רע/);
    expect(jump).toMatch(/אחרי סבב כרייה אחד/);
  });

  it('every number is the one the rules use: 5 exercises, 4 right pass, a rematch of 6 with 3 new, 2 emeralds and an apple', () => {
    expect([JUMP.size, JUMP.passAt]).toEqual([5, 4]);
    expect(jump).toContain('חמישה תרגילים');
    expect(jump).toContain('ארבעה נכונים או חמישה');
    expect(jump).toContain('שלושה נכונים או פחות');
    expect([REMATCH.fightSize, REMATCH.fromNew, REMATCH.reward]).toEqual([6, 3, { emerald: 2, apple: 1 }]);
    expect(jump).toContain('הקרב הוא שישה תרגילים, ולפחות שלושה מהם מהשלבים החדשים');
    expect(jump).toContain('שני אזמרגדים ותפוח, פעם אחת בלבד ובלי דמות נוספת');
    expect(jump).not.toContain('תפוח זהב');
  });

  it('gives the rematch name the way the game does ("גולם הספרות הגדול")', () => {
    expect(jump).toContain(MATH_COMMON.awakenedBossName('digit-golem'));
    expect(MATH_COMMON.awakenedBossName('digit-golem')).toBe('גולם הספרות הגדול');
  });
});

describe('parents guide: the citadel (מצודת האתגרים)', () => {
  const titles = GUIDE_SECTIONS.map((s) => s.title);
  const text = CITADEL_TITLES.map((t) => `${t}\n${section(t)}`).join('\n');

  it('both copies have the three citadel sections, together, between the events and the math island', () => {
    const htmlTitles = htmlSections().map((s) => s.title);
    for (const t of CITADEL_TITLES) {
      expect(titles, t).toContain(t);
      expect(htmlTitles, t).toContain(t);
    }
    const idx = CITADEL_TITLES.map((t) => titles.indexOf(t));
    idx.slice(1).forEach((v, i) => expect(v - idx[i]!).toBe(1));
    expect(idx[0]! - titles.indexOf('אירועים מיוחדים: חידות מילים')).toBe(1);
    expect(titles.indexOf(MATH_TITLES[0]!) - idx[2]!).toBe(1);
  });

  it('uses the names of the citadel as the game shows them: the six stations, the tiers, lanterns, key, seal, dragon, skin', () => {
    expect(text).toContain(CITADEL_COMMON.name);
    for (const name of Object.values(CITADEL_COMMON.stations)) expect(text, name).toContain(name);
    for (const name of Object.values(CITADEL_COMMON.tiers)) expect(text, name).toContain(name);
    expect(text).toContain(CITADEL_COMMON.lantern);
    expect(text).toContain(CITADEL_COMMON.lanterns.slice(0, -1)); // the plural stem "פנס"
    expect(text).toContain(CITADEL_COMMON.seal);
    expect(text).toContain(CITADEL_COMMON.dragon);
    expect(text).toContain('אביר המצודה');
    expect(text).toContain(`״${CITADEL_COMMON.newStation}״`);
    expect(text).toContain('מפתח המצודה');
  });

  it('every number is the one the rules use: 3 keys, 3 lanterns, 2 stars to open a tier, 3 hearts for the scroll', () => {
    expect([CITADEL.maxKeys, CITADEL.lanterns, CITADEL.tierOpenStars, CITADEL.scrollMinHearts, CITADEL.scrollStars]).toEqual([3, 3, 2, 3, 2]);
    expect(section('מצודת האתגרים: משחקי איות למתקדמים')).toContain('אפשר להחזיק עד שלושה');
    expect(section('מצודת האתגרים: משחקי איות למתקדמים')).toContain('בכל ריצה יש שלושה פנסים');
    expect(section('מצודת האתגרים: משחקי איות למתקדמים')).toContain('אחרי שני כוכבים באבן, ויהלום אחרי שני כוכבים בברזל');
    expect(section('ששת התחנות של המצודה')).toContain('צריך לפחות שלושה לבבות');
    expect(CITADEL_REWARD.scrollEmeralds).toBe(2);
    expect(section('ששת התחנות של המצודה')).toContain('שני אזמרגדים');
  });

  it('opens each station with the boss the rules name, in the Hebrew names of the word island', () => {
    const boss: Record<string, string> = { meadow: 'האחו', forest: 'היער', desert: 'המדבר', mountains: 'ההרים', caves: 'המערות', fire: 'עולם האש' };
    const body = section('ששת התחנות של המצודה');
    for (const [station, name] of Object.entries(CITADEL_COMMON.stations)) {
      const line = body.split('\n').find((l) => l.startsWith(`• ${name}`));
      expect(line, `a bullet for ${name}`).toBeDefined();
      const open = CITADEL.openAtBoss[station as keyof typeof CITADEL.openAtBoss];
      expect(line, `${name} opens after ${open}`).toContain(`הבוס של ${boss[open]}`);
    }
  });

  it('says the safe things: hearts are not at stake (except the scroll), nothing is lost, the ladders did not change, the citadel is optional', () => {
    const c = section('מצודת האתגרים: משחקי איות למתקדמים');
    expect(c).toMatch(/לא לבבות, לא בלוקים ולא התקדמות/);
    expect(c).toMatch(/לא חובה/);
    expect(c).toMatch(/לא משפיעה על פתיחת העולמות ועל הבוסים/);
    expect(c).toMatch(/פסק זמן בזירה לא נחשב טעות איות/);
    expect(section('דרגות, עולמות ובוסים')).toMatch(/סולם התרגילים עצמו לא השתנה/);
    expect(section('לבבות ותפוח הזהב')).toMatch(/מגילת הסיפור/);
    expect(section('ששת התחנות של המצודה')).toMatch(/רק כאן במצודה, הלבבות על הכף/);
  });

  it('the advanced-spelling section explains the named mistakes and keeps contested spellings out', () => {
    const a = section('איות מתקדם: להבין למה כותבים כך');
    expect(a).toMatch(/הטעויות האמיתיות/);
    expect(a).toMatch(/אחרי טעות שנייה באותו כלל/);
    expect(a).toMatch(/ויכוח על הכתיב/);
    expect(a).toMatch(/אמא ואימא/);
  });
});
