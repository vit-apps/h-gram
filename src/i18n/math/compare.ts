/**
 * Strings of the compare math game, מי גדול יותר? (screens-dev U4).
 * Hebrew only; digits and the math signs > < = are allowed. No Latin letters.
 * Never join two numbers with spaces in one string ("3 4"): in an RTL paragraph it renders reversed,
 * so every string that holds two numbers has a Hebrew word between them.
 * The visible fractions and the sign are built from separate LTR parts in the game, not from these strings.
 */
import { MATH_FEEDBACK_EXTRA } from './feedback';

export const MATH_COMPARE = {
  title: 'מי גדול יותר?',

  /** One line above the two fractions, by view. */
  hint: {
    picture: 'אפשר גם ללחוץ על ״שווה״',
    'picture+symbols': 'אפשר גם ללחוץ על ״שווה״',
    symbols: 'התמונה תופיע אחרי התשובה',
  },

  /** The sign form (cmp.7): one line above the row, said as a picture the child can remember. */
  signHint: 'הסימן הוא פה: הוא נפתח אל הצד הגדול',
  /** The ½ line (cmp.6, guided and plain): one line above the bars. */
  halfHint: 'הקו הזוהר הוא החצי. מי עובר אותו?',

  /** The three sign tiles as a group (cmp.7), the ½ line and its label (cmp.6). */
  signsAria: 'בחירת הסימן',
  halfAria: 'קו החצי',
  halfLabel: '½',

  /** The middle button (equal) and its screen-reader label. */
  equalButton: 'שווה',
  equalAria: 'שווה, שני השברים שווים',

  /** The two fraction tiles. */
  sideAria: (n: number | string, d: number | string): string => `שבר ${n} חלקי ${d}`,
  /** The bar of a fraction: n filled parts out of d. */
  barAria: (n: number | string, d: number | string): string => `בלוק: ${n} מתוך ${d} חלקים צבועים`,
  /** The cover over the bar when only symbols are shown. */
  coverAria: 'התמונה תופיע אחרי התשובה',
  /** The crown of the bigger bar. */
  crownAria: 'הגדול יותר',
  /** The sign shown between the tiles once answered. */
  signAria: { left: 'השבר השמאלי גדול יותר', right: 'השבר הימני גדול יותר', equal: 'שווים' },

  /** Captions under the tiles after the answer (short, always kind). */
  caption: {
    bigger: 'הבלוק עם הכתר גדול יותר',
    equal: 'שווים בדיוק!',
    /** Wrong tap: show the truth gently. */
    truthBigger: 'זה הגדול יותר',
    truthEqual: 'הם שווים',
    /** The bigger-denominator misconception (chose the fraction with the bigger מכנה). */
    biggerDenominator: 'כשהמכנה גדול יותר, החלקים קטנים יותר',
    /** The sign form: a right answer (unequal), and the one generic line after a miss (it can't tell which mistake). */
    signRight: 'בול! הפה של הסימן פונה אל הגדול',
    signHelp: MATH_FEEDBACK_EXTRA.signHelp,
  },
} as const;
