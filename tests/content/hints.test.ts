import { describe, expect, it } from 'vitest';
import { WORDS } from '../../src/content/bank-words';
import { toRegularForm } from '../../src/core/hebrew';

/**
 * Hint quality for the clue card (exercise screen) and the crossword clues.
 * A hint must fit 2 lines at 20 px on a 360 px screen, and must never hand the
 * child the spelling: no answer, no variant, no stem, no word of the same family.
 */

const MAX_HINT = 32;
/** Hebrew letters, spaces and basic punctuation. No nikud, digits or Latin. */
const HINT_CHARS = /^[א-ת ,.!?\-–()׳״"']+$/;

const reg = (s: string): string => Array.from(s).map(toRegularForm).join('');

const PREFIX_LETTERS = 'הובכלמש';
/** Plural / feminine endings, in regular letter form (ם → מ), longest first. */
const ENDINGS = ['ייה', 'יימ', 'ימ', 'ות', 'ה'];

/** The answer minus prefix letters and plural or feminine endings, while at least 3 letters remain. */
function stemOf(text: string): string {
  let s = reg(text);
  for (const end of ENDINGS) {
    if (s.endsWith(end) && s.length - end.length >= 3) { s = s.slice(0, -end.length); break; }
  }
  while (s.length - 1 >= 3 && PREFIX_LETTERS.includes(s[0] as string)) s = s.slice(1);
  return s;
}

/**
 * Reviewed false positives of the stem check: the stem appears inside an
 * unrelated word of the hint. Keyed by item id, value is the stem.
 */
const STEM_ALLOW: Record<string, string> = {};

/**
 * Word families (same root, same meaning field). A hint of any member must not
 * contain any member. Includes non-bank forms that would leak the spelling.
 */
const FAMILIES: string[][] = [
  ['מלך', 'מלכה', 'ממלכה', 'מלכות', 'המלך'],
  ['ספר', 'ספרים', 'ספרייה', 'סיפור', 'סיפורים'],
  ['מים', 'מימייה'],
  ['שמש', 'שמשייה'],
  ['מגדל', 'מגדלור', 'מגדלים'],
  ['צילום', 'מצלמה', 'מצלמים', 'צלם'],
  ['בית', 'לבית', 'הביתה'],
  ['מפתח', 'מפתחות', 'פותח', 'פותחים', 'פותחת'],
  ['מגבת', 'מתנגבים', 'לנגב'],
  ['תלמיד', 'לומד', 'לומדים', 'ללמוד', 'למד'],
  ['שיר', 'שרים', 'לשיר'],
  ['קסם', 'קסמים', 'קוסם', 'הקוסם'],
  ['מטוס', 'טייס', 'טס', 'מטיס', 'טסים'],
  ['בורג', 'ברגים', 'מברג'],
  ['מלח', 'מלוח', 'מלוחה'],
  ['מקרר', 'קריר', 'קר'],
  ['מכתב', 'כותבים', 'כתב', 'לכתוב'],
  ['חלוק', 'חלק', 'חלקה'],
  ['מנוחה', 'לנוח', 'נחים'],
  ['מזרח', 'זורחת', 'זריחה'],
  ['צוואר', 'צווארון'],
  ['כבל', 'רכבל'],
  ['צפון', 'מצפן'],
  ['קרח', 'קרחון', 'הקרחונים', 'קרחונים'],
  ['מגלשיים', 'גולשים', 'לגלוש'],
  ['רחוק', 'מרחק'],
  ['צמח', 'צמחים', 'צמחייה'],
  ['מחצבה', 'חוצבים'],
  ['כורים', 'מכרה', 'מכרות', 'מהמכרה'],
  ['חפרפרת', 'חופרת'],
  ['חבר', 'חברים', 'חבורה'],
  ['אור', 'תאורה', 'כשהאור'],
  ['אבן', 'אבנים', 'מאובן', 'לאבן'],
  ['להבה', 'להבות', 'שלהבת', 'בלהבות'],
  ['אודם', 'אדום', 'אדומה'],
  ['ניצחון', 'לניצחון', 'מנצחים', 'לנצח'],
  ['אחווה', 'אחים'],
  ['ציידים', 'צייד', 'צדים'],
  ['כבאי', 'כבאים', 'והכבאים', 'מכבה', 'מכבים', 'לכבות'],
  ['בנאי', 'בונה', 'בונים'],
  ['מעופף', 'עף', 'עפה'],
  ['כישוף', 'מכשפה', 'מכשף'],
  ['מגילה', 'מגולגל', 'גליל'],
  ['שאלות', 'שאלה', 'שואלים', 'ששואלים'],
  ['התרגשות', 'מרגישים', 'להתרגש', 'מרגש'],
];

describe('word hints (clue card and crossword clue)', () => {
  it('every built-in word has a non-empty hint of at most 32 characters', () => {
    const bad = WORDS.filter((w) => !w.hint || w.hint.trim().length === 0 || w.hint.length > MAX_HINT)
      .map((w) => `${w.id} ${w.text}: ${w.hint ?? ''} (${w.hint?.length ?? 0})`);
    expect(bad).toEqual([]);
  });

  it('hints are Hebrew letters, spaces and basic punctuation only', () => {
    const bad = WORDS.filter((w) => !HINT_CHARS.test(w.hint ?? '')).map((w) => `${w.id}: ${w.hint}`);
    expect(bad).toEqual([]);
  });

  it('no hint contains the answer or a variant (final forms ignored)', () => {
    const bad = WORDS.filter((w) => [w.text, ...(w.variants ?? [])].some((t) => reg(w.hint ?? '').includes(reg(t))))
      .map((w) => `${w.id} ${w.text}: ${w.hint}`);
    expect(bad).toEqual([]);
  });

  it("no hint contains the answer's stem", () => {
    const bad = WORDS.filter((w) => {
      const st = stemOf(w.text);
      return st.length >= 3 && STEM_ALLOW[w.id] !== st && reg(w.hint ?? '').includes(st);
    }).map((w) => `${w.id} ${w.text} [${stemOf(w.text)}]: ${w.hint}`);
    expect(bad).toEqual([]);
  });

  it('stem allowlist entries are still needed (no stale entries)', () => {
    const stale = Object.entries(STEM_ALLOW).filter(([id, st]) => {
      const w = WORDS.find((x) => x.id === id);
      return !w || stemOf(w.text) !== st || !reg(w.hint ?? '').includes(st);
    });
    expect(stale).toEqual([]);
  });

  it('no hint contains a word of the same family', () => {
    const bad: string[] = [];
    for (const w of WORDS) {
      const h = reg(w.hint ?? '');
      for (const fam of FAMILIES) {
        if (!fam.some((m) => reg(m) === reg(w.text))) continue;
        for (const m of fam) if (h.includes(reg(m))) bad.push(`${w.id} ${w.text} [${m}]: ${w.hint}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('the stem helper strips prefixes and endings only while 3 letters remain', () => {
    expect(stemOf('ספרים')).toBe('ספר');
    expect(stemOf('שמשייה')).toBe('שמש');
    expect(stemOf('לבית')).toBe('בית');
    expect(stemOf('מלכה')).toBe('מלכ');
    expect(stemOf('עץ')).toBe('עצ');
  });
});
