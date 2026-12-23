/**
 * Strings of the cart math game (מסילת הקרונות; screens-dev U2).
 * Hebrew only; digits and the math signs × = are allowed. No Latin letters.
 * Never join two numbers with spaces in one string ("7 8"): in an RTL paragraph it renders reversed.
 * The visible equation is built from separate LTR parts in the game, not from these strings.
 */
export const MATH_CART = {
  title: 'מסילת הקרונות',

  /** One line above the equation, per form. */
  hint: {
    choose: 'איזו תשובה נכונה?',
    type: 'כתבו את התוצאה',
    missing: 'איזה מספר חסר?',
    divide: 'כמה יוצא בחילוק?',
  },

  /** Screen-reader labels of the equation. */
  ask: (a: number | string, b: number | string): string => `${a} כפול ${b} שווה כמה`,
  /** Keyed by the hidden factor, so the spoken order matches the visual one ("6 × ? = 42" → "6 כפול כמה שווה 42"). */
  askMissing: {
    a: (known: number | string, product: number | string): string => `כמה כפול ${known} שווה ${product}`,
    b: (known: number | string, product: number | string): string => `${known} כפול כמה שווה ${product}`,
  },
  /** Division fact "42 : 6 = ?": the spoken order matches the visual one (product, divisor, the unknown last). */
  askDivide: (product: number | string, divisor: number | string): string => `${product} חלקי ${divisor} שווה כמה`,
  answerSlot: 'התשובה שלכם',
  option: (n: number | string): string => `תשובה ${n}`,

  /** The cart, its track and the streak counter. */
  cartLabel: 'קרון על המסילה',
  trackLabel: 'מסילה',
  streakLabel: (n: number): string =>
    n === 1 ? 'רצף של תשובה נכונה אחת' : n === 2 ? 'רצף של שתי תשובות נכונות' : `רצף של ${n} תשובות נכונות`,
  /** The "×4" shown on the cart from the second right answer in a row. */
  streakBadge: (n: number): string => `×${n}`,

  /** Words that float up (short, always kind). */
  speedUp: 'מהר יותר!',
  jump: 'קפיצה!',
} as const;
