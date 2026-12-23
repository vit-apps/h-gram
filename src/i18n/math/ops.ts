/**
 * Strings of the ops math game (מכונת הסדר; phase 2, plan 2026-12-23 §B). Hebrew only; digits and the math signs
 * × − + = / : < > are allowed. No Latin letters. Never put a spaced number expression in a string (it renders
 * reversed inside an RTL paragraph): expressions are built in the code and shown in a dir="ltr" box.
 * Every string that holds two numbers has a Hebrew word between them.
 * Owned by the game's build task; hebrew-expert reviews (HE2).
 */
export const MATH_OPS = {
  title: 'מכונת הסדר',
  /** The host's instruction line (step by step: guided, plain). */
  prompt: 'פתרו לפי סדר פעולות החשבון, צעד אחרי צעד',
  /** The host's instruction line at solo: only the final answer is typed. */
  promptFinal: 'פתרו לפי סדר פעולות החשבון וכתבו את התוצאה',

  /** The line under the expression: what to do now. */
  hint: {
    pick: 'לוחצים על הפעולה שעושים קודם',
    type: 'כותבים את התוצאה',
    final: 'כותבים את התוצאה הסופית',
    done: 'מצוין! כל הגושים התמזגו',
  },

  /** The expression row and the machine, for a screen reader. */
  boardAria: 'התרגיל: גושי מספרים ופעולות',
  workAria: 'המכונה: כאן כותבים את תוצאת הפעולה',
  slotAria: 'תוצאת הפעולה',
  answerSlotAria: 'התוצאה הסופית',
  /** A number block; a block that came out of a fusion. */
  numAria: (v: number | string): string => `גוש המספר ${v}`,
  fusedAria: (v: number | string): string => `גוש מתוצאת פעולה: ${v}`,
  /** The operation buttons (the sign itself is a drawn symbol). */
  opAria: {
    '+': 'פעולת חיבור, לוחצים כדי לפתור אותה עכשיו',
    '-': 'פעולת חיסור, לוחצים כדי לפתור אותה עכשיו',
    '×': 'פעולת כפל, לוחצים כדי לפתור אותה עכשיו',
    ':': 'פעולת חילוק, לוחצים כדי לפתור אותה עכשיו',
  },
  /** The static sign at solo (not a button). */
  opStaticAria: {
    '+': 'חיבור',
    '-': 'חיסור',
    '×': 'כפל',
    ':': 'חילוק',
  },
  /** The glass cage around a pair of parentheses. */
  cageAria: 'סוגריים: קודם פותרים את מה שבתוכם',
  /** The gem at the end. */
  gemAria: 'יהלום: הגוש האחרון יצא מהמכונה',

  /** The rule strip (shown from the start at guided, after a miss otherwise): the order of the work. */
  rule: {
    aria: 'סדר הפעולות: סוגריים, אחר כך כפל וחילוק, אחר כך חיבור וחיסור',
    steps: ['סוגריים', 'כפל וחילוק', 'חיבור וחיסור'],
    /** The small symbols drawn in front of each step (math signs only, each pair shown in an LTR box). */
    signs: [['(', ')'], ['×', ':'], ['+', '−']],
    /** Same rank: one line under the strip, only after a mix-up inside one rank. */
    sameRank: 'באותה דרגה פותרים לפי הסדר, משמאל לימין',
  },

  /** The overall note after a miss (the host shows the full help line and the right answer itself). */
  note: {
    wrongTap: 'לא מתחילים מהפעולה הזאת. בודקים את הסדר',
    wrongValue: 'התוצאה לא מתאימה לשני הגושים',
    wrongFinal: 'התוצאה הסופית שונה. בודקים את הסדר',
  },
} as const;
