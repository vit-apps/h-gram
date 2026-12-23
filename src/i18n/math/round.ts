/**
 * Strings of the round math game (גבעות העיגול; phase 2, plan 2026-12-23 §B). Hebrew only; digits and the math
 * signs × − + = / : < > are allowed. No Latin letters. Never put a spaced number expression in a string (it renders
 * reversed inside an RTL paragraph): expressions are built in the code and shown in a dir="ltr" box.
 * Every string that holds two numbers has a Hebrew word between them.
 * Owned by the game's build task; hebrew-expert reviews (HE2).
 */
export const MATH_ROUND = {
  title: 'גבעות העיגול',

  /** The host's instruction line, by the shape of the exercise (one place, a table of places, an estimate). */
  prompt: 'עגלו את המספר',
  promptTable: 'עגלו את המספר לפי הכותרות',
  promptEstimate: 'אמדו: בערך כמה יוצא?',

  /** The one line above the board for the part the child is on. Keys are the generator's part keys. */
  ask: {
    tens: 'עגלו לעשרות שלמות',
    hundreds: 'עגלו למאות שלמות',
    thousands: 'עגלו לאלפים שלמים',
    'ten-thousands': 'עגלו לרבבות שלמות',
    /** round.4, the tile step: which exercise do we get after rounding the two numbers. */
    exercise: 'עגלו כל מספר למקום הגבוה שלו. איזה תרגיל מתקבל?',
    /** round.4, the number step. */
    estimate: 'אומדן: כמה בערך יוצא?',
  },
  /** A part key that has no line of its own. */
  askFallback: 'מה התשובה?',

  /** The short title of a field box (a column of the school table). */
  label: {
    tens: 'עשרות',
    hundreds: 'מאות',
    thousands: 'אלפים',
    'ten-thousands': 'רבבות',
    exercise: 'תרגיל',
    estimate: 'אומדן',
  },
  /** A part key that has no title of its own. */
  labelFallback: (i: number | string): string => `חלק ${i}`,

  /** The big sign of the number to round, and the one of the two factors. */
  plateAria: (n: number | string): string => `המספר לעיגול: ${n}`,
  plateFactorsAria: (a: number | string, b: number | string): string => `מכפלה לאומדן: ${a} כפול ${b}`,

  /** The rail, the cart and the two stations. */
  railAria: 'מסילה בין שתי תחנות',
  cartAria: (n: number | string): string => `קרון עם המספר ${n}`,
  stationAria: (n: number | string): string => `תחנה ${n}`,
  stationHiddenAria: 'תחנה שעוד לא נחשפה',
  /** The "?" on a station the child has to name. */
  stationHidden: '?',

  /** The tiles of round.4. */
  optionAria: (text: string): string => `תרגיל ${text}`,

  /** A field box. */
  fieldAria: (label: string, value: number | string | null): string =>
    value === null ? `${label}: ריק` : `${label}: ${value}`,
  fieldRightAria: (label: string, value: number | string): string => `${label}: ${value}, נכון`,
  fieldWrongAria: (label: string, value: number | string): string => `${label}: התשובה הנכונה ${value}`,

  /** The one line under the board after a part: the school rule, with the digit that decides. */
  note: {
    /** The digit below the rounding place decides: 5 or more rounds up. */
    up: (d: number | string): string => `הספרה ${d} היא 5 או יותר, אז מעגלים למעלה`,
    down: (d: number | string): string => `הספרה ${d} קטנה מ־5, אז מעגלים למטה`,
    half: 'הספרה 5: חמש ומעלה, מעגלים למעלה',
    /** round.4 after the tile step. */
    factors: 'כל מספר מעוגל למקום הגבוה שלו, ואז מכפילים',
  },
} as const;
