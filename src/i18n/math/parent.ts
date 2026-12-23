/**
 * Parents' math screens and the timer switch (screens-dev #2, P1 + P2).
 * Hebrew only (digits and the signs × / allowed), addressed to adults in the polite plural.
 * Skill, biome and island names come from MATH_COMMON, station and tier names from CITADEL_COMMON (hebrew-expert);
 * this file holds only the parents' wording.
 *
 * Never put two numbers separated by a space in a string ("3 7"): in an RTL line they render reversed.
 * "6×7" and "2 מתוך 5" (a word between) are safe.
 */

import { CITADEL_COMMON } from '../citadel/common';

/** Three star glyphs, filled up to n: "★★☆". The glyphs are a second signal next to the Hebrew aria-label. */
function starGlyphs(n: number): string {
  const k = Number.isFinite(n) ? Math.max(0, Math.min(3, Math.floor(n))) : 0;
  return '★'.repeat(k) + '☆'.repeat(3 - k);
}

export const MATH_PARENT = {
  title: 'התקדמות בחשבון',
  intro: 'כך הילד או הילדה מתקדמים באי המספרים: כל שלב בכל נושא, לוח הכפל במשחק ובמבט אחד, והמצב בשני האיים, כולל מצודת האתגרים באי המילים.',

  /** The card on the parents' home screen. */
  card: {
    title: 'התקדמות בחשבון',
    sub: 'כל נושאי החשבון, לוח הכפל, ומצודת האתגרים',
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
    /** Where a level lives on the math island: "באזור: מפלי השברים". */
    levelArea: (name: string): string => `באזור: ${name}`,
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
    title: 'מפת תרגילי הכפל',
    help: 'כל משבצת היא תרגיל כפל. 3×7 ו-7×3 הם אותו תרגיל, ולכן הם נצבעים יחד. התרגילים של 10, כולל 10×10, מופיעים בשורה נפרדת.',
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

  /** The multiplication-table monument on the math island (the child builds the whole table block by block). */
  table: {
    title: 'לוח הכפל במשחק',
    help: 'על אי המספרים בונים לוח כפל של 10 על 10. כל תרגיל שנלמד מדליק בלוח בלוק: אבן, ואחרי חזרות מוצלחות ברזל ואז זהב. כשכל התרגילים של שורה מוכנים, יוצרים את השורה כולה.',
    notStarted: 'הילד או הילדה עוד לא פתחו את לוח הכפל במשחק.',
    lit: (n: number, total: number): string => `הודלקו ${n} מתוך ${total} אבנים`,
    rows: (n: number, total: number): string => `נוצרו ${n} מתוך ${total} שורות`,
    tiers: { stone: 'אבן', iron: 'ברזל', gold: 'זהב' },
    tierCount: (tierName: string, n: number): string => `${tierName}: ${n}`,
    ready: (n: number): string => (n === 1 ? 'שורה אחת מוכנה ליצירה' : `${n} שורות מוכנות ליצירה`),
    cracked: (n: number): string => (n === 1 ? 'בלוק סדוק אחד לתיקון' : `${n} בלוקים סדוקים לתיקון`),
    complete: 'הלוח הושלם: הוא הפך לקיר שמאיר את האי בלילה.',
    gold: 'כל הלוח זהב!',
    /** The button that opens the child's table screen, read only. */
    viewChild: 'לראות את הלוח כמו שהילד או הילדה רואים',
    viewChildHelp: 'הלוח נפתח לצפייה בלבד: אי אפשר ליצור בו שורות ושום דבר לא ישתנה.',
  },

  /** The citadel of the word island: stations, stars per tier, keys and gold seals. */
  citadel: {
    title: CITADEL_COMMON.name,
    help: 'במצודה משחקים באיות במשחקים מיוחדים, בשלוש דרגות: אבן, ברזל ויהלום. בכל דרגה אפשר לקבל עד שלושה כוכבים.',
    howToOpen: 'התחנות נפתחות אחרי ניצחון על בוסים באי המילים, או כשהילד או הילדה כבר שולטים בהרבה מילים.',
    opened: 'פתוחה',
    locked: 'עוד נעולה',
    stationAria: (name: string, status: string): string => `${name}: ${status}`,
    tierStars: (tierName: string, n: number): string => `${tierName} ${starGlyphs(n)}`,
    tierStarsAria: (tierName: string, n: number): string => `דרגת ${tierName}: ${n} מתוך 3 כוכבים`,
    openedCount: (n: number, total: number): string => `נפתחו ${n} מתוך ${total} תחנות`,
    starsTotal: (n: number, max: number): string => `${n} מתוך ${max} כוכבים בכל התחנות`,
    crowns: (n: number): string => (n === 1 ? 'כתר אחד במגדל' : `${n} כתרים במגדל`),
    keys: (n: number): string => CITADEL_COMMON.keyCount(n),
    keysHelp: 'כל סיבוב כרייה שלם באי המילים נותן מפתח, עד שלושה.',
    sealed: (n: number): string => (n <= 0 ? 'עוד אין מילים עם חותם זהב' : n === 1 ? 'מילה אחת עם חותם זהב' : `${n} מילים עם חותם זהב`),
    sealsStarted: (n: number): string => (n <= 0 ? 'אין מילים בדרך לחותם' : n === 1 ? 'מילה אחת בדרך לחותם' : `${n} מילים בדרך לחותם`),
    sealHelp: 'מילה מקבלת חותם זהב אחרי שנכתבה נכון בשלוש תחנות שונות.',
    arena: (score: number): string => (score <= 0 ? 'בזירת האיות עוד אין שיא' : `שיא בזירת האיות: ${score}`),
    scrolls: (n: number, total: number | null): string =>
      total === null ? (n === 1 ? 'מגילה אחת נוצחה' : `${n} מגילות נוצחו`) : `נוצחו ${n} מתוך ${total} מגילות`,
    families: (n: number): string => (n === 1 ? 'משפחת שורש אחת על המדף' : `${n} משפחות שורש על המדף`),
    /** What the stars of one station add up to: "5 מתוך 9 כוכבים". */
    stationStars: (n: number, max: number): string => `${n} מתוך ${max} כוכבים`,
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
