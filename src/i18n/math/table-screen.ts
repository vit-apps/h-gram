/**
 * Strings of the table screen (לוח הכפל; phase 2, plan 2026-12-23 §B, task U-TABLESCR; gameplay §1.7).
 * Hebrew only; digits and the math signs × = are allowed. No Latin letters.
 * Never put a spaced number expression in a string (it renders reversed inside an RTL paragraph): "62 / 100" and
 * "6 × 7 = 42" are built in the code and shown in a dir="ltr" box. Screen-reader labels spell the expression in
 * words, in the spoken order ("7 כפול 3 שווה 21"). hebrew-expert reviews (HE2).
 */
import { MATH_COMMON } from './common';

type N = number | string;
const plural = (n: number, one: string, many: (k: number) => string): string => (n === 1 ? one : many(n));

export const MATH_TABLE_SCREEN = {
  title: 'לוח הכפל',
  /** Shown to the parent above the board (read-only view). */
  readOnlyBanner: 'כך נראה הלוח של הילד או הילדה',
  /** Before anything is picked. */
  hint: 'לחצו על משבצת או על מספר שורה',

  /** The foundation toast: row 1 and column 1 come free on the first visit. */
  foundation: 'מסגרת הכפל קיבלה בסיס: שורה 1 ועמודה 1',

  // ── the top: progress, tiers, rows, cracks ──
  progressUnit: 'אבנים',
  progressAria: (lit: N): string => `${lit} מתוך 100 אבנים הודלקו`,
  tier: { 0: 'ריק', 1: 'רסיס', 2: 'אבן', 3: 'ברזל', 4: 'זהב' },
  tierCountAria: (tierName: string, n: N): string => `${n} בלוקים מסוג ${tierName}`,
  rowsAria: (n: N): string => `${n} מתוך 10 שורות נוצרו`,
  crackedChip: (n: number): string => plural(n, 'בלוק סדוק אחד לתיקון', (k) => `${k} בלוקים סדוקים לתיקון`),

  // ── the board's labels ──
  corner: 'לוח הכפל',
  colHeader: (c: N): string => `עמודה ${c}`,
  rowHeader: (r: N): string => `שורה ${r}`,
  rowHeaderState: {
    ready: 'מוכנה ליצירה',
    crafted: 'נוצרה',
    waits: 'מחכה לסיבוב הבא',
    gift: 'מתנה',
    needs: 'עוד לא מוכנה',
  },
  cellLabel: (r: N, c: N, v: N): string => `${r} כפול ${c} שווה ${v}`,
  cellUnknown: (r: N, c: N): string => `${r} כפול ${c}, עוד לא נודע`,
  cellShard: (r: N, c: N): string => `${r} כפול ${c}, רסיס אור`,
  cellCracked: (r: N, c: N, v: N): string => `${r} כפול ${c} שווה ${v}, הבלוק סדוק`,
  cellGift: (r: N, c: N, v: N): string => `${r} כפול ${c} שווה ${v}, מתנה`,

  // ── the zoom card ──
  closeCard: 'סגירה',
  tierLine: {
    0: 'עוד לא פגשתם את התרגיל הזה',
    1: 'רסיס אור: עוד כמה תשובות נכונות והוא נהיה אבן',
    2: 'אבן: התרגיל כבר שלכם!',
    3: 'ברזל: הזיכרון חזק, המשיכו כך',
    4: 'זהב: אתם אלופים בתרגיל הזה',
  },
  giftLine: 'משבצת מתנה: כפל ב־1 לא צריך לתרגל',
  crackedLine: 'הבלוק סדוק! שתי תשובות נכונות יתקנו אותו',
  twinLine: 'לבלוק יש תאום: התרגיל ההפוך נדלק איתו',
  rowTitle: (r: N): string => `שורת ה־${r}`,
  rowState: {
    gift: 'שורה 1 היא מתנה',
    crafted: 'השורה נוצרה וכבר במסגרת',
    waits: 'השורה מחכה לסיבוב הבא',
    ready: 'כל הבלוקים מוכנים. אפשר ליצור!',
    needs: (n: number): string => plural(n, 'חסר עוד בלוק אחד לשורה', (k) => `חסרים עוד ${k} בלוקים לשורה`),
  },
  ride: 'תרגול השורה',
  craft: 'יוצרים שורה',
  window: 'החלון האחרון',
  windowReady: 'כל השורות נוצרו! נשאר החלון האחרון',
  completeChip: 'לוח הכפל שלם!',
  goldChip: 'כל הלוח מזהב!',

  // ── payoffs ──
  rowPassTitle: 'השורה נוצרה!',
  rowPassBody: (r: N): string => `שורת ה־${r} נכנסה למסגרת`,
  rowReward: 'קיבלתם',
  rowRetryTitle: 'כמעט!',
  rowRetryBody: 'נסו שוב, הפעם עם משבצות אחרות מהשורה',
  retry: 'עוד ניסיון',
  later: 'אחר כך',
  rowWaitsTitle: 'השורה מחכה',
  rowWaitsBody: 'השורה מחכה לסיבוב הבא. סיבוב כרייה אחד ותוכלו לנסות שוב',
  rowDone: 'השורה נדלקה!',
  windowPassTitle: 'לוח הכפל שלם!',
  windowPassBody: 'מסגרת הכפל הפכה לחומה זוהרת',
  windowSkin: (name: string): string => `קיבלתם את התלבושת ${name}`,
  windowFailTitle: 'כמעט!',
  windowFailBody: 'אפשר לנסות את החלון שוב מתי שרוצים',
  skinName: MATH_COMMON.skinNames['table-master'],

  // ── the row ride ──
  rideDoneTitle: 'הרכיבה הסתיימה',
  rideScore: (n: N, total: N): string => `${n} מתוך ${total} נכון`,
  rideStones: (n: number): string => plural(n, 'אבן אחת חדשה ללוח', (k) => `${k} אבנים חדשות ללוח`),
  rideDrops: 'מצאתם בדרך',
  rideNoDrops: 'הלוח התחזק! עוד חומרים - מחר',
  rideReviewed: (n: number): string => plural(n, 'חיזקתם משבצת אחת בלוח!', (k) => `חיזקתם ${k} משבצות בלוח!`),
  ridesLeft: (n: number): string => (n === 0
    ? 'חומרים - מחר. רכיבה עדיין מחזקת את הלוח'
    : plural(n, 'עוד רכיבה אחת עם חומרים היום', (k) => `עוד ${k} רכיבות עם חומרים היום`)),
  rideEmpty: 'אין עכשיו תרגילים בשורה הזאת',
  rideAgain: 'עוד רכיבה',
  rideDone: 'סיום',
} as const;
