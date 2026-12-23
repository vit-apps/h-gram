/**
 * Strings of the poly math game (מקדש הקרניים; phase 2, plan 2026-12-23 §B). Hebrew only; digits and the math signs
 * × − + = / : < > are allowed. No Latin letters. Never put a spaced number expression in a string (it renders
 * reversed inside an RTL paragraph): expressions are built in the code and shown in a dir="ltr" box.
 * Every function is total: any argument gives a string (the review tests call them with odd values).
 * Owned by the game's build task; hebrew-expert reviews (HE2).
 */

/** A polygon by its number of sides: the name, the plural, and the ל form (one place, so the grammar stays in step). */
const NAMES: Readonly<Record<number, { one: string; many: string }>> = {
  3: { one: 'משולש', many: 'משולשים' },
  4: { one: 'מרובע', many: 'מרובעים' },
  5: { one: 'מחומש', many: 'מחומשים' },
  6: { one: 'משושה', many: 'משושים' },
  7: { one: 'משובע', many: 'משובעים' },
  8: { one: 'מתומן', many: 'מתומנים' },
  10: { one: 'מעושר', many: 'מעושרים' },
};
const nameOf = (n: unknown): string => NAMES[Number(n)]?.one ?? 'מצולע';
const manyOf = (n: unknown): string => NAMES[Number(n)]?.many ?? 'מצולעים';

/** The 1-based number of a 0-based index (any other value reads as 1: the functions are total). */
const nth = (i: unknown): string => (Number.isFinite(Number(i)) ? String(Number(i) + 1) : '1');

/** "צלע אחת", "שתי צלעות", "7 צלעות". */
const sidesText = (n: unknown): string => {
  const k = Number(n);
  if (k === 1) return 'צלע אחת';
  if (k === 2) return 'שתי צלעות';
  return `${String(n)} צלעות`;
};
/** "אלכסון אחד", "שני אלכסונים", "11 אלכסונים". */
const diagonalsText = (n: unknown): string => {
  const k = Number(n);
  if (k === 1) return 'אלכסון אחד';
  if (k === 2) return 'שני אלכסונים';
  return `${String(n)} אלכסונים`;
};

export const MATH_POLY = {
  title: 'מקדש הקרניים',
  /** The host's instruction line when nothing more specific applies. */
  prompt: 'מצולעים, צלעות ואלכסונים',

  /** The host's instruction line for each kind of exercise (one short line). */
  prompts: {
    'count-name': 'סופרים ומכנים את המצולע',
    'sides-relation': 'צלעות סמוכות ונגדיות',
    'sides-tap': 'מצאו שתי צלעות סמוכות',
    'is-diagonal': 'אלכסון או לא?',
    'no-diagonal': 'מצולע בלי אלכסון',
    'diagonals-from': 'שולחים קרניים מהקדקוד הזוהר',
    rule: 'מחשבים בלי ציור',
    convex: 'האם יש אלכסון שיוצא החוצה?',
    'quad-name': 'מה שמו של המרובע?',
  },
  /** split: "חלקו את המשושה בקרן אחת למשולש ולמחומש" (equal halves: "לשני מרובעים"). */
  splitPrompt: (n: number | string, p: number | string, q: number | string): string => {
    const head = `חלקו את ה${nameOf(n)} בקרן אחת`;
    return String(p) === String(q) ? `${head} לשני ${manyOf(p)}` : `${head} ל${nameOf(p)} ול${nameOf(q)}`;
  },

  /** The two halves, for the feedback after a miss: "משולש ומחומש" (equal halves: "שני מרובעים"). */
  splitResult: (p: number | string, q: number | string): string =>
    String(p) === String(q) ? `שני ${manyOf(p)}` : `${nameOf(p)} ו${nameOf(q)}`,

  /** The question line above the answer panel, per kind of exercise and part key. */
  q: {
    'count-name': { sides: 'כמה צלעות יש למצולע?', vertices: 'וכמה קדקודים?', name: 'ומה שמו של המצולע?' },
    'sides-relation': { relation: 'איך הצלעות המסומנות קשורות זו לזו?', 'adjacent-sides': 'לחצו על שתי צלעות סמוכות' },
    'is-diagonal': { verdict: 'הקטע המקווקו הוא אלכסון?', reason: 'למה הוא לא אלכסון?' },
    'no-diagonal': { 'no-diagonal': 'באיזה מצולע אי אפשר להעביר אלכסון?' },
    'diagonals-from': { targets: 'לחצו על כל קדקוד שהקרן מגיעה אליו', count: 'כמה אלכסונים יצאו מהקדקוד?' },
    rule: {
      'exercise-count': 'איזה תרגיל נותן את מספר האלכסונים?',
      'exercise-sides': 'איזה תרגיל נותן את מספר הצלעות?',
      count: 'כמה אלכסונים יוצאים מכל קדקוד?',
      sides: 'כמה צלעות יש למצולע?',
    },
    split: { split: 'לחצו על שני קדקודים: הקרן תעבור ביניהם' },
    convex: { outside: 'יש אלכסון שנמצא, כולו או חלקו, מחוץ למצולע?' },
    'quad-name': { name: 'מה שמו של המרובע?' },
  } as Readonly<Record<string, Readonly<Record<string, string>>>>,
  /** The question when the key is unknown (never shown for a generated exercise). */
  qFallback: 'מה התשובה?',

  /** The tablet of the "rule" exercises (no picture). */
  ruleForward: (n: number | string): string => `במצולע בעל ${sidesText(n)}`,
  ruleReverse: (k: number | string): string => `מכל קדקוד של מצולע יוצאים ${diagonalsText(k)}`,

  /** A number box: the label under the digits. */
  numLabel: { sides: 'צלעות', vertices: 'קדקודים', count: 'אלכסונים' } as Readonly<Record<string, string>>,
  numPlaceholder: '?',
  /** The button that closes a set of beams that is not complete yet. */
  noMore: 'אין עוד קרניים',

  /** The names of every term tile (the keys are the POLY_TERMS of src/math/poly.ts). */
  terms: {
    triangle: 'משולש',
    quadrilateral: 'מרובע',
    pentagon: 'מחומש',
    hexagon: 'משושה',
    heptagon: 'משובע',
    octagon: 'מתומן',
    decagon: 'מעושר',
    square: 'ריבוע',
    rectangle: 'מלבן',
    rhombus: 'מעוין',
    parallelogram: 'מקבילית',
    kite: 'דלתון',
    trapezoid: 'טרפז',
    adjacent: 'סמוכות',
    opposite: 'נגדיות',
    'not-adjacent': 'לא סמוכות',
    diagonal: 'אלכסון',
    'not-diagonal': 'לא אלכסון',
    'reason-side': 'זו צלע: הקדקודים סמוכים',
    'reason-not-vertex': 'הקטע לא מחבר שני קדקודים',
    'reason-not-straight': 'זה לא קטע ישר',
    yes: 'כן',
    no: 'לא',
  } as Readonly<Record<string, string>>,
  /** A tile whose key has no name (never for a generated exercise). */
  termFallback: '?',

  /** Floating words and the line under the board. */
  wall: 'זה קיר!',
  fizzle: 'הקרן נעלמה',
  won: {
    'count-name': 'מספר הצלעות שווה למספר הקדקודים',
    'sides-adjacent': 'צלעות סמוכות נפגשות בקדקוד',
    'sides-apart': 'הצלעות האלה לא נפגשות בקדקוד',
    'diagonal-yes': 'אלכסון מחבר שני קדקודים שאינם סמוכים',
    'diagonal-no': 'הקרן נעלמה: זה לא אלכסון',
    'no-diagonal': 'במשולש כל שני קדקודים הם שכנים',
    'diagonals-from': 'מצאתם את כל הקרניים!',
    'diagonals-split': 'הרצפה התחלקה למשולשים!',
    rule: 'מספר הקדקודים פחות 3',
    split: 'הרצפה התחלקה לשניים!',
    'convex-yes': 'המצולע אינו קמור',
    'convex-no': 'המצולע קמור',
    'quad-name': 'האלכסונים מספרים מה צורת המרובע',
  } as Readonly<Record<string, string>>,

  /** Names for a screen reader (never Latin). */
  boardAria: 'רצפת המקדש עם קריסטלים בפינות',
  crystalAria: (i: number | string): string => `קריסטל ${nth(i)}`,
  crystalMarkedAria: (i: number | string): string => `קריסטל זוהר ${nth(i)}`,
  crystalBeamAria: (i: number | string): string => `קריסטל ${nth(i)}, יוצאת אליו קרן. לחיצה מסירה אותה`,
  sideAria: (i: number | string): string => `צלע ${nth(i)}`,
  sideOnAria: (i: number | string): string => `צלע ${nth(i)} נבחרה`,
  shapeAria: (i: number | string): string => `מצולע ${nth(i)} מתוך 4`,
  numberAria: (label: string): string => `מספר ${label}`,
  panelAria: 'תשובות',

  /** The right answer of the whole exercise, for the host's feedback after a timeout (an LTR box). */
  expected: {
    adjacentSides: 'צלעות סמוכות',
  },
} as const;
