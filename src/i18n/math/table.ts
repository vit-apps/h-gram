/**
 * Strings of the table math game (לוח הכפל; phase 2, plan 2026-12-23 §B, task U-TABLE). Hebrew only; digits and the
 * math signs × = are allowed. No Latin letters. Never put a spaced number expression in a string (it renders
 * reversed inside an RTL paragraph): expressions are built in the code and shown in a dir="ltr" box.
 * Screen-reader labels spell the expression in words, in the spoken order ("7 כפול 3 שווה 21").
 * hebrew-expert reviews (HE2).
 */
export const MATH_TABLE = {
  title: 'לוח הכפל',
  /** The host's instruction line (fallback; the game picks the row or window line). */
  prompt: 'השלימו את לוח הכפל',
  /** The row: skip counting. */
  promptRow: 'משלימים את השורה: סופרים בקפיצות',
  /** The 3 × 3 window of the table. */
  promptWindow: 'משלימים את המשבצות החסרות בלוח',
  /** Shown by the signature stub until the game is built (still imported by the table screen stub; U-TABLESCR replaces it). */
  soon: 'המשחק בבנייה',
  /** The table screen (task U-TABLESCR). */
  screenTitle: 'לוח הכפל',

  /** Screen-reader labels of the two boards. */
  rowAria: (n: number | string): string => `שורת ה־${n}: סופרים בקפיצות של ${n}`,
  windowAria: 'חלון מתוך לוח הכפל',
  corner: 'לוח הכפל',
  rowHeader: (r: number | string): string => `שורה ${r}`,
  colHeader: (c: number | string): string => `עמודה ${c}`,
  /** A given cell: "7 כפול 3 שווה 21" (the product is optional so a label can also name just the cell). */
  cellLabel: (r: number | string, c: number | string, v?: number | string): string =>
    v === undefined ? `${r} כפול ${c}` : `${r} כפול ${c} שווה ${v}`,
  /** A blank that waits / the one being filled. */
  blankLabel: (r: number | string, c: number | string): string => `חסר: ${r} כפול ${c}`,
  activeLabel: (r: number | string, c: number | string): string => `עכשיו: ${r} כפול ${c} שווה כמה`,
  /** A filled blank: right, or missed (with the right number). */
  rightLabel: (r: number | string, c: number | string, v?: number | string): string =>
    v === undefined ? `נכון: ${r} כפול ${c}` : `נכון: ${r} כפול ${c} שווה ${v}`,
  missLabel: (r: number | string, c: number | string, v?: number | string): string =>
    v === undefined ? `${r} כפול ${c}, כך נכון` : `${r} כפול ${c} שווה ${v}, כך נכון`,
  /** The line over the board: which cell is being filled. */
  ask: (r: number | string, c: number | string): string => `${r} כפול ${c} שווה כמה`,
  answerSlot: 'התשובה שלכם',
  option: (n: number | string): string => `תשובה ${n}`,

  /** Words that float up when the whole board lights. Short, kind. */
  rowDone: 'השורה נדלקה!',
  windowDone: 'החלון נדלק!',
} as const;
