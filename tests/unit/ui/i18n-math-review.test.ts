/**
 * Hebrew review of the math-island strings (hebrew-expert, R4).
 * Guards the language rules a child or parent would notice: number agreement with 1,
 * Hebrew quote marks, the school terms, plural (gender-neutral) imperatives, and RTL-safe numbers.
 */
import { describe, expect, it } from 'vitest';
import * as MATH from '../../../src/i18n/math/index';
import { MATH_OVERLAY } from '../../../src/i18n/math/overlay';
import { MATH_BOSS } from '../../../src/core/math-progression';

const { MATH_COMMON, MATH_COLUMN, MATH_CART, MATH_TOWER, MATH_COMPARE, MATH_WELL, MATH_NAV, MATH_FLOWS, MATH_PARENT } = MATH;
const TABLES = { ...MATH, MATH_OVERLAY } as Record<string, unknown>;

/** Every display string, calling each function with several argument sets (1 is the grammar trap; totals are never 1). */
function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (typeof value === 'function') {
    for (const args of [[1, 4, 1], [2, 5, 2], [3, 8, 7], [7, 9, 12], ['דוגמה', 3, 4]] as unknown[][]) {
      const r = (value as (...a: unknown[]) => unknown)(...args);
      if (typeof r === 'string') out.push(r);
    }
  } else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => strings(v, out));
  return out;
}

function display(): string[] {
  const { bossFeminine: _ids, ...common } = MATH_COMMON;
  return strings({ ...TABLES, MATH_COMMON: common });
}

describe('math strings: form', () => {
  it('the overlay table is Hebrew only too (it is not yet in index.ts)', () => {
    const all = strings(MATH_OVERLAY);
    expect(all.length).toBeGreaterThan(10);
    expect(all.filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
  });

  it('use Hebrew quote marks (״ and ׳), never ASCII " or \'', () => {
    expect(display().filter((s) => /["']/.test(s))).toEqual([]);
  });

  it('have no double spaces, no space before punctuation, no leading or trailing space', () => {
    const bad = display().filter((s) => /\s{2}|\s[.,!?:]|^\s|\s$/.test(s));
    expect(bad).toEqual([]);
  });

  it('never join two numbers with only spaces or a spaced sign (RTL renders it reversed)', () => {
    const bad = display().filter((s) => /\d\s+\d|\d\s+[×−+=<>-]\s+\d/.test(s));
    expect(bad).toEqual([]);
  });

  it('no count of 1 meets a plural noun ("1 חלקים", "רצף של 1 תשובות")', () => {
    const plural = 'חלקים|תשובות|מגדלים|קומות|שלבים|בוסים|ימים|ניצוצות|תרגילים|תרגילי|מגדלים';
    const re = new RegExp(`(^|[^\\d,/])1 (${plural})(?![\\u0590-\\u05FF])`);
    expect(display().filter((s) => re.test(s))).toEqual([]);
  });
});

describe('math strings: grammar of counts', () => {
  it('cart streak: one, two, many', () => {
    expect(MATH_CART.streakLabel(1)).toBe('רצף של תשובה נכונה אחת');
    expect(MATH_CART.streakLabel(2)).toBe('רצף של שתי תשובות נכונות');
    expect(MATH_CART.streakLabel(5)).toBe('רצף של 5 תשובות נכונות');
  });

  it('tower mini and skyline: one, two, many', () => {
    expect(MATH_TOWER.miniAria(1)).toBe('מגדל בן קומה אחת');
    expect(MATH_TOWER.miniAria(2)).toBe('מגדל בן שתי קומות');
    expect(MATH_TOWER.miniAria(3)).toBe('מגדל בן 3 קומות');
    expect(MATH_TOWER.skylineAria(1)).toBe('קו רקיע: מגדל אחד');
    expect(MATH_TOWER.skylineAria(2)).toBe('קו רקיע: שני מגדלים');
    expect(MATH_TOWER.skylineAria(4)).toBe('קו רקיע: 4 מגדלים');
  });

  it('compare bar reads "n מתוך d חלקים" (correct for n = 1)', () => {
    expect(MATH_COMPARE.barAria(1, 4)).toBe('בלוק: 1 מתוך 4 חלקים צבועים');
    expect(MATH_COMPARE.barAria(3, 8)).toBe('בלוק: 3 מתוך 8 חלקים צבועים');
  });

  it('boss wake-up line agrees in number and gender', () => {
    expect(MATH_FLOWS.mining.bossToWake(1, 'גולם הספרות')).toBe('עוד שלב אחד עד שגולם הספרות מתעורר');
    expect(MATH_FLOWS.mining.bossToWake(2, 'רוח הבאר', true)).toBe('עוד שני שלבים עד שרוח הבאר מתעוררת');
    expect(MATH_FLOWS.mining.bossToWake(4, 'העורב החטפן')).toBe('עוד 4 שלבים עד שהעורב החטפן מתעורר');
  });

  it('parents: bosses and days', () => {
    expect(MATH_PARENT.islands.bosses(0, 5)).toBe('עוד לא הובס אף בוס');
    expect(MATH_PARENT.islands.bosses(1, 5)).toBe('הובס בוס אחד מתוך 5');
    expect(MATH_PARENT.islands.bosses(3, 5)).toBe('הובסו 3 בוסים מתוך 5');
    expect(MATH_PARENT.lastSeen(1)).toBe('אתמול');
    expect(MATH_PARENT.lastSeen(2)).toBe('שלשום');
    expect(MATH_PARENT.lastSeen(9)).toBe('לפני 9 ימים');
  });

  it('warm-up sparks: none, one, many', () => {
    expect(MATH_FLOWS.boss.warmupDone(1)).toBe('יש לכם ניצוץ אחד!');
    expect(MATH_FLOWS.boss.warmupDone(2)).toBe('יש לכם 2 ניצוצות!');
    expect(MATH_FLOWS.boss.warmupDone(0)).toContain('אין ניצוצות');
  });
});

describe('math strings: school terms (Israeli curriculum)', () => {
  it('place values are the same three tables: אחדות, עשרות, מאות...', () => {
    expect(MATH_COLUMN.colNames).toEqual([...MATH_COMMON.places]);
    expect(MATH_TOWER.colNames).toEqual([...MATH_COMMON.places]);
    expect(MATH_COMMON.places.slice(0, 3)).toEqual(['אחדות', 'עשרות', 'מאות']);
  });

  it('carry and borrow are both "המרה"; never השאלה or פריטה', () => {
    expect(MATH_COLUMN.carryAria).toContain('המרה');
    expect(MATH_COLUMN.borrowAria).toContain('המרה');
    expect(MATH_TOWER.carryAria(1)).toContain('המרה');
    expect(display().filter((s) => /השאלה|פריט/.test(s))).toEqual([]);
  });

  it('subtraction terms: מחוסר − מחסר = הפרש; fractions: מונה/מכנה, מספר מעורב', () => {
    expect(MATH_COMMON.terms).toMatchObject({
      minuend: 'מחוסר', subtrahend: 'מחסר', difference: 'הפרש', sum: 'סכום', addend: 'מחובר',
      factor: 'גורם', product: 'מכפלה', numerator: 'מונה', denominator: 'מכנה', mixedNumber: 'מספר מעורב',
    });
    expect(MATH_WELL.fieldNames).toEqual({
      whole: 'שלם', n: 'מונה', d: 'מכנה',
      // phase 2 (fadd.4, the picture level): the boxes of the two fractions use the same terms
      an: 'מונה של השבר הראשון', ad: 'מכנה של השבר הראשון', bn: 'מונה של השבר השני', bd: 'מכנה של השבר השני',
    });
    expect(MATH_OVERLAY.nudge['want-mixed']).toContain(MATH_COMMON.terms.mixedNumber);
  });

  it('column help names the column in a correct construct state ("עמודת האחדות", "עמודת עשרות האלפים")', () => {
    expect(MATH_COLUMN.helpAria('אחדות')).toBe('עזרה בעמודת האחדות');
    expect(MATH_COLUMN.helpAria('עשרות אלפים')).toBe('עזרה בעמודת עשרות האלפים');
    expect(MATH_COLUMN.bubbleAria('מאות')).toBe('הסבר לעמודת המאות');
    expect(MATH_COLUMN.bubbleAria('מאות אלפים')).toBe('הסבר לעמודת מאות האלפים');
    // the fallback name already says "עמודה"
    expect(MATH_COLUMN.helpAria(MATH_COLUMN.colFallback(7))).toBe('עזרה בעמודה 7');
  });

  it('the keypad holds digits: "מקלדת ספרות" (the guide says the same)', () => {
    expect(MATH_OVERLAY.keypad).toBe('מקלדת ספרות');
  });

  it('subtraction prompt cannot be misread as "חָסְרוּ" (were missing)', () => {
    expect(MATH_OVERLAY.prompt.sub).not.toMatch(/(^|\s)חסרו(\s|$)/);
  });
});

describe('math strings: voice (warm, gender-neutral, plural)', () => {
  it('child-facing imperatives are plural, never masculine or feminine singular', () => {
    const singular = /(^|[\s״:,.!?])(לחצי|בחר|בחרי|כתוב|כתבי|פתור|פתרי|נצח|נצחי|גרש|גרשי|חבר|חברי|נסה|נסי|עבור לאי)(?=$|[\s״:,.!?])/;
    expect(display().filter((s) => singular.test(s))).toEqual([]);
  });

  it('mob names agree in gender: רוח is feminine, the rest masculine', () => {
    expect(MATH_COMMON.fastMobNames.ghost).toBe('רוח רפאים זריזה');
    for (const [k, v] of Object.entries(MATH_COMMON.fastMobNames)) if (k !== 'ghost') expect(v, k).toMatch(/ זריז$/);
    expect(MATH_COMMON.fastName('רוח רפאים', true)).toBe('רוח רפאים זריזה');
    expect([...MATH_COMMON.bossFeminine]).toEqual(['well-spirit', 'web-weaver']); // phase 2: אורגת הקורים
  });

  it('the first-win line names the real reward (2 emeralds and an apple, not a golden apple)', () => {
    expect(MATH_BOSS.reward).toEqual({ emerald: 2, apple: 1 });
    expect(MATH_FLOWS.boss.winReward).toContain('שני אזמרגדים');
    expect(MATH_FLOWS.boss.winReward).toContain('תפוח');
    expect(MATH_FLOWS.boss.winReward).not.toContain('תפוח זהב');
  });

  it('the boss requirement line is a statement, not an ambiguous "למדו"', () => {
    expect(MATH_FLOWS.boss.reqLevels(2, 4)).toBe('שלבים שנלמדו בעולם: 2 מתוך 4');
  });

  it('compare texts: the equal button is quoted, the picture "appears"', () => {
    expect(MATH_COMPARE.hint.picture).toBe('אפשר גם ללחוץ על ״שווה״');
    expect(MATH_COMPARE.hint.symbols).toBe('התמונה תופיע אחרי התשובה');
    expect(MATH_COMPARE.coverAria).toBe(MATH_COMPARE.hint.symbols);
    expect(MATH_COMPARE.caption.equal).toBe('שווים בדיוק!');
  });

  it('nav toast quotes the button label with ״', () => {
    expect(MATH_NAV.viewOnly).toBe(`לחצו על ״${MATH_NAV.switchTo}״ כדי לבחור שם מקום`);
  });

  it('parents: the timer switch reads "מול בוס ומול יצור זריז"', () => {
    expect(MATH_PARENT.timers.label).toBe('פתיל בקרבות מול בוסים ויצורים זריזים');
    expect(MATH_PARENT.timers.help).toContain('בקרב מול בוס ומול יצור זריז');
    expect(MATH_PARENT.timers.help).not.toContain('נחשב כטעות');
  });

  it('parents: polite plural, no singular address', () => {
    const all = strings(MATH_PARENT);
    expect(all.filter((s) => /(^|\s)(אתה|שלך|לך)(\s|$|[.,!?])/.test(s))).toEqual([]);
  });

  it('כתיב מלא spot checks (no defective spellings)', () => {
    const defective = /(^|\s)(שניה|ישכח|אלי(?!י)|כח)(\s|$|[.,!?])/;
    expect(display().filter((s) => defective.test(s))).toEqual([]);
    expect(MATH_TOWER.floorNames[1]).toBe('קומה שנייה');
  });
});
