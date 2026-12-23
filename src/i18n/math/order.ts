/**
 * Strings of the order math game (מדף השברים; phase 2, plan 2026-12-23 §B). Hebrew only; digits and the math
 * signs × − + = / : < > are allowed. No Latin letters. Never put a spaced number expression in a string (it
 * renders reversed inside an RTL paragraph): expressions are built in the code and shown in a dir="ltr" box.
 * Every string that holds two numbers has a Hebrew word between them.
 * Owned by the game's build task; hebrew-expert reviews (HE2).
 */
import { MATH_FEEDBACK_EXTRA } from './feedback';

export const MATH_ORDER = {
  title: 'מדף השברים',
  /** The host's instruction line. */
  prompt: 'סדרו את השברים מהקטן לגדול',
  /** One line above the tanks: where to start. */
  hint: 'לוחצים קודם על הקטן ביותר',

  /** The whole board and the shelf, for a screen reader. */
  boardAria: 'ארבע מיכלי מים',
  shelfAria: 'המדף: משמאל הקטן ביותר, מימין הגדול ביותר',
  /** A tank: "שבר 3 חלקי 8"; once placed, its place on the shelf is said too. */
  tileAria: (n: number | string, d: number | string): string => `שבר ${n} חלקי ${d}`,
  tilePlacedAria: (n: number | string, d: number | string, slot: number): string =>
    `שבר ${n} חלקי ${d}, על המדף במקום ${slot}. לחיצה מחזירה אותו`,
  /** The tank picture: n filled parts out of d. */
  waterAria: (n: number | string, d: number | string): string => `מיכל מים: ${n} מתוך ${d} חלקים מלאים`,
  /** A place on the shelf. */
  slotEmptyAria: (slot: number): string => `מקום ${slot} על המדף, ריק`,
  slotFullAria: (slot: number, n: number | string, d: number | string): string => `מקום ${slot} על המדף: שבר ${n} חלקי ${d}`,
  /** The small number of a place. */
  slotNumber: (slot: number): string => String(slot),

  /** The take-back button (takes the last tank off the shelf). */
  undo: 'חזרה',
  undoAria: 'מחזירים את המיכל האחרון מהמדף',

  /** One line under the shelf after the answer (the host shows MATH_FEEDBACK of a tagged miss itself). */
  note: {
    right: 'מצוין! כל שבר גדול מהקודם לו',
    /** Largest first (the host panel says the full line; this one only points at the shelf). */
    reversed: 'המדף הפוך: הקטן ביותר צריך להיות ראשון',
    /** Unit fractions listed by growing מכנה (same line as in the feedback table). */
    unitFractions: MATH_FEEDBACK_EXTRA.orderUnitFractions,
    other: 'כך הם מסודרים על המדף: מהקטן לגדול',
  },
} as const;
