import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MATH_BOSS } from '../../../../src/core/math-progression';
import { MATH_COMMON } from '../../../../src/i18n/math/common';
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
  'לוח הכפל: מעט בכל סבב',
  'הפתיל: משחק עם שעון',
  'איך קוראים את התקדמות החשבון',
  'למה אין רשימות חשבון',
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

  it('covers every phase-1 skill with its standard Hebrew name', () => {
    for (const skill of Object.values(MATH_COMMON.skillsFull)) expect(mathText, skill).toContain(skill);
    expect(mathText).toContain('100,000');
  });

  it('uses the final biome and boss names of the Hebrew expert, not the working names', () => {
    for (const n of Object.values(MATH_COMMON.biomeNames)) expect(mathText, n).toContain(n);
    for (const n of Object.values(MATH_COMMON.bossNames)) expect(mathText, n).toContain(n);
    for (const old of ['קניון החיסור', 'עורב ההשאלה', 'שומר הצריח']) expect(allText).not.toContain(old);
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
    // voice: the math games need no voice
    expect(get('התקנת קול בעברית בסמסונג ובאנדרואיד')).toMatch(/חשבון/);
  });
});

