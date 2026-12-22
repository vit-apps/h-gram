/**
 * Strings of the well math game, מילוי הבאר (screens-dev U5; gameplay §7.5).
 * Hebrew only; digits and math signs allowed. No Latin letters.
 * Never join two numbers with spaces in one string ("2 8"): in an RTL paragraph it renders reversed.
 * The visible equation, the fraction boxes and the help sum ("2 + 3 = ?") are built from separate
 * LTR parts in the game, not from these strings.
 */
export const MATH_WELL = {
  title: 'מילוי הבאר',

  /** The wells (pictures). */
  wellAria: 'באר שמתמלאת במים',
  well2Aria: 'באר שנייה שעולה מהאדמה',
  /** aria-label of the whole stage. */
  stageAria: 'חיבור שברים: ממלאים באר',

  /** One fraction, read aloud: "2 מתוך 8". */
  fractionAria: (n: number | string, d: number | string): string => `${n} מתוך ${d}`,
  /** The equation, read aloud. */
  equationAria: (a: string, b: string): string => `${a} ועוד ${b} שווה כמה`,

  /** The three boxes of the answer. */
  fieldNames: { whole: 'שלם', n: 'מונה', d: 'מכנה' },
  /** A box: empty, or holding digits. */
  fieldAria: (name: string, value?: string | null): string =>
    typeof value === 'string' && value !== '' ? `${name}: ${value}` : `${name}: ריק`,
  /** The fraction bar between the numerator and the denominator. */
  barAria: 'קו שבר',

  /** One line under the equation, by the form the level asks for. */
  hint: {
    fraction: 'כתבו את הסכום כשבר',
    'fraction-or-whole': 'כתבו את הסכום כשבר',
    mixed: 'כתבו את הסכום כמספר מעורב: שלם ושבר',
  },

  /** The 🔦 button and the explanation bubble. */
  help: 'עזרה',
  helpAria: 'עזרה: סופרים חלקים',
  bubbleAria: 'הסבר לחיבור השברים',
  helpCount: 'סופרים כמה חלקים יש יחד',
  helpSameSize: 'החלקים באותו גודל, אז המכנה נשאר כמו שהוא',
  helpFull: 'באר מלאה היא שלם אחד',

  /** After a miss caused by adding the denominators (2/8 + 3/8 = 5/16). */
  addedDenominators: 'החלקים באותו גודל, אז המכנה לא משתנה. מחברים רק את המונים',

  /** Words that float up (short, always kind). */
  full: 'באר מלאה!',
  overflow: 'גלשה!',
} as const;
