/**
 * Strings of the well math game, מילוי הבאר (screens-dev U5; gameplay §7.5; phase 2: U-WELL).
 * The one game covers adding (filling the well), subtracting (draining it), converting an improper fraction
 * (buckets) and reading a picture (fadd.4).
 * Hebrew only; digits and math signs allowed. No Latin letters.
 * Never join two numbers with spaces in one string ("2 8"): in an RTL paragraph it renders reversed.
 * The visible equation, the fraction boxes and the help sum ("2 + 3 = ?") are built from separate
 * LTR parts in the game, not from these strings.
 */
export const MATH_WELL = {
  title: 'מילוי הבאר',

  /** The wells and the buckets (pictures). */
  wellAria: 'באר שמתמלאת במים',
  well2Aria: 'באר שנייה שעולה מהאדמה',
  wellMoreAria: 'באר נוספת שעולה מהאדמה',
  bucketAria: 'דלי שמתמלא במים',
  bucketMoreAria: 'עוד דלי שמתמלא במים',
  /** aria-label of the whole stage, by what the exercise asks. */
  stageAria: 'חיבור שברים: ממלאים באר',
  stageSubAria: 'חיסור שברים: מורידים מים מהבאר',
  stageConvertAria: 'שבר גדול: ממלאים דליים ובודקים כמה שלמים יש',
  stagePictureAria: 'קוראים את הציור, כותבים את השברים ופותרים',

  /** One fraction, read aloud: "2 מתוך 8". */
  fractionAria: (n: number | string, d: number | string): string => `${n} מתוך ${d}`,
  /** A mixed first operand, read aloud: "2 שלמים ו־3 מתוך 4". */
  mixedAria: (whole: number | string, fraction: string): string => `${whole} שלמים ו־${fraction}`,
  /** A first operand that is only whole wells ("1"). */
  wholeAria: (whole: number | string): string => `${whole} שלמים`,
  /** The equation, read aloud. */
  equationAria: (a: string, b: string): string => `${a} ועוד ${b} שווה כמה`,
  equationSubAria: (a: string, b: string): string => `${a} פחות ${b} שווה כמה`,
  equationConvertAria: (a: string): string => `${a} שווה כמה שלמים ושבר`,
  /** The picture of a fraction (fadd.4): the painted parts out of all the parts. */
  pictureAria: (shaded: number | string, parts: number | string): string => `ציור: ${shaded} מתוך ${parts} חלקים צבועים`,

  /** The boxes of the answer (and, in the picture level, of the two fractions). */
  fieldNames: {
    whole: 'שלם',
    n: 'מונה',
    d: 'מכנה',
    an: 'מונה של השבר הראשון',
    ad: 'מכנה של השבר הראשון',
    bn: 'מונה של השבר השני',
    bd: 'מכנה של השבר השני',
  },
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
  /** Subtraction: what is left in the well. */
  hintSub: 'כתבו כמה נשאר בבאר, כשבר',
  /** Conversion: the improper fraction as a whole and a fraction. */
  hintConvert: 'כתבו את השבר כמספר מעורב: שלם ושבר',
  /** The picture level: both fractions, then the sum. */
  hintPicture: 'כתבו כל שבר מהציור, ואחר כך את הסכום',

  /** The 🔦 button and the explanation bubble. */
  help: 'עזרה',
  helpAria: 'עזרה: סופרים חלקים',
  bubbleAria: 'הסבר לחיבור השברים',
  helpCount: 'סופרים כמה חלקים יש יחד',
  helpSameSize: 'החלקים באותו גודל, אז המכנה נשאר כמו שהוא',
  helpFull: 'באר מלאה היא שלם אחד',
  helpTakeAway: 'מורידים חלקים מהבאר, וסופרים כמה נשארו',
  helpBuckets: 'ממלאים דליים: בכל דלי מלא יש חלקים כמו המכנה',
  helpBucketWhole: 'כל דלי מלא הוא שלם אחד, והחלקים שנשארו הם השבר',
  helpPicture: 'סופרים את החלקים הצבועים, ואת כל החלקים בציור',

  /** After a miss caused by adding the denominators (2/8 + 3/8 = 5/16). */
  addedDenominators: 'החלקים באותו גודל, אז המכנה לא משתנה. מחברים רק את המונים',

  /** Words that float up (short, always kind). */
  full: 'באר מלאה!',
  overflow: 'גלשה!',
  drain: 'המים יורדים!',
} as const;
