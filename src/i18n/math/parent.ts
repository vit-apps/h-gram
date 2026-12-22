/**
 * Parents' math screens and the timer switch (screens-dev #2, P1).
 * Hebrew only (digits and the signs × / allowed), addressed to adults in the polite plural.
 * Skill, biome and island names come from MATH_COMMON (hebrew-expert); this file holds only the parents' wording.
 *
 * Never put two numbers separated by a space in a string ("3 7"): in an RTL line they render reversed.
 * "6×7" and "2 מתוך 5" (a word between) are safe.
 */

export const MATH_PARENT = {
  title: 'התקדמות בחשבון',
  intro: 'כך הילד או הילדה מתקדמים באי המספרים: כל שלב בכל נושא, לוח הכפל כולו במבט אחד, והמצב בשני האיים.',

  /** The card on the parents' home screen. */
  card: {
    title: 'התקדמות בחשבון',
    sub: 'חיבור, חיסור, כפל ושברים, ולוח הכפל במבט אחד',
  },

  islands: {
    title: 'שני האיים',
    here: 'כאן עכשיו',
    visited: 'ביקרו כאן',
    notVisited: 'עוד לא ביקרו כאן',
    bosses: (n: number, total: number): string =>
      n === 0 ? 'עוד לא הובס אף בוס' : `${n === 1 ? 'הובס בוס אחד' : `הובסו ${n} בוסים`} מתוך ${total}`,
    currentBiome: (name: string): string => `האזור הנוכחי: ${name}`,
    /** Level items (and, in the valley, facts) the child must have learned before the boss can be challenged. */
    bossProgress: (ready: number, needed: number): string => `לפני הבוס: נלמדו ${ready} מתוך ${needed}`,
    bossBeaten: 'הבוס של האזור הזה כבר הובס',
    bossMeterLabel: (ready: number, needed: number): string => `הכנה לבוס: ${ready} מתוך ${needed}`,
  },

  skills: {
    title: 'חשבון לפי נושא',
    help: 'לכל נושא יש כמה שלבים, מהקל אל הקשה. שלב נחשב נלמד אחרי כמה תשובות נכונות, וחוזרים אליו מדי פעם כדי שלא יישכח.',
    levelsLearned: (n: number, total: number): string => `נלמדו ${n} מתוך ${total} שלבים`,
  },

  /** The step the child is practising at (the exercise gets less help as it climbs). */
  steps: {
    guided: 'עם הדרכה',
    plain: 'רגיל',
    solo: 'לבד',
  },

  status: {
    unseen: 'עוד לא נראה',
    learning: 'בלימוד',
    learned: 'נלמד',
  },

  /** Where the item sits in the review schedule (0 = just missed, higher = reviewed less often). */
  box: (n: number, of = 6): string => `חזרה ${n + 1} מתוך ${of}`,
  boxHelp: 'מספר החזרה אומר כמה זמן מחכים עד התרגול הבא: ככל שהמספר גבוה יותר, התרגיל מוכר יותר.',
  /** Days since the item was last practised; null = never. */
  lastSeen: (days: number | null): string => {
    if (days === null || !Number.isFinite(days)) return 'עוד לא נראה';
    if (days <= 0) return 'היום';
    if (days === 1) return 'אתמול';
    if (days === 2) return 'שלשום';
    return `לפני ${days} ימים`;
  },
  levelRowAria: (level: string, status: string): string => `${level}: ${status}`,

  heat: {
    title: 'לוח הכפל',
    help: 'כל משבצת היא תרגיל כפל. 3×7 ו-7×3 הם אותו תרגיל, ולכן הם נצבעים יחד. התרגילים של 10 מופיעים בשורה נפרדת.',
    state: {
      learned: 'נלמד',
      'in-progress': 'בתהליך',
      'recent-miss': 'טעות לאחרונה',
      unseen: 'עוד לא נראה',
    },
    legendTitle: 'מקרא',
    learnedOf: (n: number, total: number): string => `נלמדו ${n} מתוך ${total} תרגילי כפל`,
    stripTitle: 'כפל ב-10',
    stripLearned: (n: number, total: number): string => `נלמדו ${n} מתוך ${total}`,
    gridAria: 'לוח הכפל, שורות וטורים מ-2 עד 9',
    stripAria: 'תרגילי הכפל ב-10',
    practiceTitle: 'כדאי לתרגל',
    practiceNone: 'אין כרגע טעויות אחרונות בלוח הכפל.',
    groupsTitle: 'לוחות הכפל שנפתחו במשחק',
    groupsHelp: 'המשחק מתחיל מלוח 2, 5 ו-10, ופותח את השאר בהדרגה.',
    /** The aria-label of one cell, e.g. "6×7: טעות לאחרונה". */
    cellAria: (a: number, b: number, state?: string): string => (state ? `${a}×${b}: ${state}` : `${a}×${b}`),
  },

  /** The fuse switch in the settings screen. */
  timers: {
    title: 'פתיל בקרבות',
    label: 'פתיל בקרבות מול בוסים ויצורים זריזים',
    help: 'כשהאפשרות פעילה, בקרב מול בוס ומול יצור זריז דולק פתיל. אם הוא נגמר, זו טעות רגילה: יורד לב אחד והתרגיל חוזר בלילה. הזמן מתחיל נדיב ומתאים את עצמו למהירות של הילד או הילדה. אין מספרים על המסך. כשהאפשרות כבויה אין שום פתיל, ובכל מקום אפשר לחשוב בלי לחץ.',
    on: 'פעיל',
    off: 'כבוי',
  },
} as const;
