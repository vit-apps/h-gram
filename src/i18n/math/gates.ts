/**
 * Strings of the jump challenge and the awakened boss (math-phase2-gameplay §3.2–§3.3; task U-GATES).
 * Hebrew only, no Latin letters. Digits are fine; never put a spaced number expression in a string (RTL reverses it).
 * Counts that need grammar are written as words ("שלב אחד", "שני שלבים").
 *
 * The awakened boss name comes from MATH_COMMON.awakenedBossName ("גולם הספרות הגדול", "רוח הבאר הגדולה").
 */

/** "שלב אחד נלמד" / "שני שלבים נלמדו" / "5 שלבים נלמדו": שלב is masculine. */
const stepsLearned = (n: number): string =>
  n === 1 ? 'שלב אחד נלמד' : n === 2 ? 'שני שלבים נלמדו' : `${n} שלבים נלמדו`;

export const MATH_GATES = {
  jumpTitle: 'קפיצת יהלום',
  jumped: 'קפצתם!',
  newDot: 'חדש',

  jump: {
    /** The card before the jump. */
    intro: 'חמישה תרגילים מהשלבים הקשים ביותר, בלי סיכון ללבבות. ארבעה נכונים וקופצים קדימה!',
    introFuse: 'בכל תרגיל בוער פתיל. עונים לפני שהוא נגמר!',
    introOnce: 'אפשר לנסות פעם אחת ביום',
    target: (biomeName: string): string => `היעד: ${biomeName}`,
    go: 'קופצים!',
    pipsAria: (i: number, n: number): string => `תרגיל ${i} מתוך ${n}`,
    /** The mine shaft under the card: one ore layer per exercise, dug from the top. */
    shaftAria: (dug: number, n: number): string => `פיר המכרה: נחפרו ${dug} שכבות מתוך ${n}`,

    /** Why the jump cannot start (the card says it instead of a button). */
    unavailable: {
      unknown: 'האי הזה לא קיים',
      locked: 'האי הזה עדיין נעול',
      beaten: 'הבוס של האי הזה כבר נוצח',
      ready: 'הבוס כבר מחכה לכם, אין צורך לקפוץ',
      today: 'כבר ניסיתם היום. אפשר לנסות שוב מחר',
      afterRound: 'כורים סבב אחד באי, ואז אפשר לנסות שוב',
    },

    /** The win. */
    score: (right: number, total: number): string => `${right} מתוך ${total} נכונים`,
    learned: stepsLearned,
    missed: 'התרגיל שפספסתם יחזור אליכם בסבב הכרייה הבא',
    bossReady: 'הבוס מחכה לכם!',
    bossAsleep: 'הבוס עוד ישן. הכרטיס שלו מראה מה עוד חסר',
    toBoss: 'לבוס!',
    toMap: 'למפה',

    /** The fall: nothing is lost. */
    failTitle: 'כמעט קפצתם!',
    failBody: (right: number, total: number): string =>
      `עניתם נכון על ${right} מתוך ${total}. צריך ארבעה כדי לקפוץ. התשובות הנכונות נספרו כרגיל, ואפשר לנסות שוב אחרי סבב כרייה אחד`,
  },

  rematch: {
    title: 'הבוס חזר!',
    blurb: 'יש שלבים חדשים באי, והבוס חזר חזק יותר. מנצחים אותו שוב ומקבלים פרס',
    reqNew: (done: number, total: number): string => `שלבים חדשים שנלמדו: ${done} מתוך ${total}`,
    fightNote: 'קרב של שישה תרגילים, לפחות שלושה מהשלבים החדשים. ארבעה נכונים מנצחים',
    reward: 'פרס הניצחון: שני אזמרגדים ותפוח!',
    winTitle: (name: string, feminine: boolean): string => `${name} ${feminine ? 'נפלה' : 'נפל'}!`,
    winReward: 'קיבלתם שני אזמרגדים ותפוח',
    gone: 'אין כרגע בוס גדול באי הזה',
  },
} as const;
