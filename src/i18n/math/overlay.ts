/**
 * Strings of the math overlay host, the digit keypad and the fuse (screens-dev U0).
 * Hebrew only; digits and the math signs × − + = / are allowed. No Latin letters.
 *
 * Never put a spaced number expression ("6 × 7") in a string: inside an RTL paragraph it renders
 * reversed. Expressions are built in the code and shown in a dir="ltr" box.
 *
 * NOTE (lead): this file is not yet re-exported from src/i18n/math/index.ts (U0 does not own it).
 * Add `export * from './overlay';` there; the overlay imports this file directly meanwhile.
 */
import type { NudgeReason } from '../../core/types';

export const MATH_OVERLAY = {
  /** Instruction line under the top bar, per game (and per fact form). */
  prompt: {
    add: 'חברו את המספרים',
    sub: 'פתרו את תרגיל החיסור',
    mul: 'כפלו את המספרים',
    'fact-choose': 'בחרו את התוצאה',
    'fact-type': 'כתבו את התוצאה',
    'fact-missing': 'איזה מספר חסר?',
    'fact-divide': 'כמה יוצא בחילוק?',
    compare: 'איזה שבר גדול יותר?',
    well: 'חברו את השברים',
    // phase 2 forms of the phase-1 games (hebrew-expert reviews in HE2)
    'add-blanks': 'מצאו את הספרות החסרות',
    'sub-blanks': 'מצאו את הספרות החסרות',
    'mul-estimate': 'קודם אומדן: בערך כמה יוצא?',
    'compare-sign': 'בחרו את הסימן המתאים',
    'well-sub': 'חסרו את השברים',
    'well-convert': 'כמה שלמים יש בשבר?',
    'well-picture': 'כתבו את התרגיל שבציור ופתרו',
  },

  /** The digit keypad (the function keys reuse G.exercise.backspace / G.exercise.submit). */
  keypad: 'מקלדת ספרות',

  /** The burning fuse is a picture: a label, never a number. */
  fuse: 'פתיל בוער',

  /** A fuse that ran out: a regular miss, said gently. */
  timeout: {
    title: 'נגמר הזמן!',
    body: 'הפתיל כבה. לא נורא, נתרגל את זה שוב',
  },

  /** The boss spark took the hit instead of a heart. */
  sparkSaved: 'הניצוץ שמר עליכם! הלב נשאר',

  /** Label above the right answer after a miss. */
  correctIs: 'התשובה הנכונה',

  /** The right answer of a comparison of equal fractions. */
  equalFractions: 'השברים שווים',

  /** The bag on the top bar: what the answers of this round put in it (a count, never a number to beat). */
  bag: {
    aria: (n: number): string => (n === 0 ? 'התיק ריק' : n === 1 ? 'בתיק יש תרגיל אחד שנפתר' : `בתיק יש ${n} תרגילים שנפתרו`),
  },

  /** The boss next to the exercise. */
  boss: {
    /** The corner label of the two warm-up facts: "חימום 1/2" (a slash between digits keeps its order inside the right-to-left line). */
    warmup: (n: number, total: number): string => `חימום ${n}/${total}`,
    warmupAria: (n: number, total: number): string => `חימום ${n} מתוך ${total}`,
    /** The boss laughs at a miss (a short bubble next to it). */
    laugh: 'חה חה חה!',
  },

  /** Right value, wrong form: no try is used, the child just writes it again. */
  nudge: {
    'want-mixed': 'כמעט! כתבו כמספר מעורב',
    'want-reduced': 'כמעט! כתבו את השבר מצומצם',
    'want-whole': 'כמעט! כתבו כמספר שלם',
    'want-unit': 'כמעט! שטח מודדים ביחידות רבועות, היקף ביחידות אורך',
    'want-proper': 'כמעט! אפשר להוציא עוד שלם מהשבר',
    'want-precise': 'נכון! ויש לו שם מדויק יותר. מה הוא?',
  } satisfies Record<NudgeReason, string>,
} as const;
