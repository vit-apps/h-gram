/**
 * Island navigation strings (screens-dev U6): the map's island tabs, the switch button, the portal, the island chip,
 * the math goal chip and the first-arrival welcome.
 *
 * Hebrew only; digits and "/" are allowed. Never put a math expression with spaces between numbers in a string
 * (an RTL paragraph renders it reversed); "1/4" is safe. Every function takes defaults so the i18n test can call it
 * with a placeholder and get clean text.
 */
import { CITADEL_COMMON } from '../citadel/common';

export const MATH_NAV = {
  /** The big button under the other island's path. */
  switchTo: 'עוברים לאי',
  switchAria: (island = ''): string => `עוברים אל ${island}`,
  switchFailed: 'לא הצלחנו לעבור לאי. נסו שוב',
  /** aria-label of the portal animation. */
  portalLabel: 'פורטל בין האיים',

  tabsLabel: 'בחירת אי',
  /** Tab marker for the island the child is on. */
  here: 'כאן אתם',
  /** Chip on the current biome of the island the child is NOT on: where the next visit continues. */
  resume: 'כאן תמשיכו',
  /** Tab status dots: the boss is ready, a night is waiting, never visited. */
  dots: { boss: 'הבוס מוכן', night: 'יש לילה באי', new: 'חדש!' },
  tabAria: (island = '', status = ''): string => (status ? `${island}, ${status}` : island),

  /** Toast when a biome of the other island is tapped (its path is only a preview until the child switches). */
  viewOnly: 'לחצו על ״עוברים לאי״ כדי לבחור שם מקום',

  /** "3 מתוך 4 שלבים": boss progress of a math biome. */
  levels: (done = 0, total = 0): string => `${done} מתוך ${total} שלבים`,
  forkLabel: 'שני שבילים. אפשר לבחור לאן ללכת',

  /** Locked biome that needs several bosses (the village): "פותחים אחרי שמנצחים את הבוס של X וגם של Y". */
  lockedBoth: (first = '', second = ''): string => `נפתח אחרי שמנצחים את הבוס של ${first} וגם של ${second}`,

  /** The diamond-pickaxe jump button on a biome card (math-phase2-gameplay §3.3). */
  jump: {
    button: 'קפיצת יהלום',
    aria: (biome = ''): string => `קפיצת יהלום ב${biome}: חמישה תרגילים קשים כדי לדלג קדימה`,
  },

  /** The ✨ dot on a beaten biome that grew new levels (the boss is back, stronger). */
  awake: {
    dot: 'חדש',
    aria: (biome = ''): string => `יש שלבים חדשים ב${biome} והבוס חזר`,
  },

  /** The HUD grid button on the math island (opens the multiplication table). */
  table: {
    label: 'לוח כפל',
    aria: 'פתיחת לוח הכפל',
  },

  /** The HUD citadel button on the word island, with the key count. */
  citadel: {
    label: 'מצודה',
    aria: (keys = 0): string => `${CITADEL_COMMON.name}, ${CITADEL_COMMON.keyCount(keys)}`,
  },

  /** The island chip on the world HUD (opens the map). */
  chipAria: (island = '', biome = ''): string => `${island}, ${biome}. פתיחת המפה`,

  /** The math island's goal chip (the word island keeps G.goal). */
  goal: {
    /** Before any step of this biome is learned: "כורים במחצבת הספרות". */
    mineIn: (biome = ''): string => `כורים ב${biome}`,
    /**
     * "גולם הספרות מתעורר: 1 מתוך 4 שלבים". The verb agrees with the boss. Never "1/4": on an island that teaches
     * fractions that reads as a quarter. The Hebrew word between the numbers also keeps them in order in RTL.
     * A one-step total reads "מתוך שלב אחד" (never "1 שלבים").
     */
    bossProgress: (boss = '', ready = 0, needed = 0, feminine = false): string =>
      `${boss} ${feminine ? 'מתעוררת' : 'מתעורר'}: ${ready} מתוך ${needed === 1 ? 'שלב אחד' : `${needed} שלבים`}`,
    /** One step to go. */
    bossAlmost: (boss = '', feminine = false): string => `עוד שלב אחד ו${boss} ${feminine ? 'מתעוררת' : 'מתעורר'}`,
    builder: 'הבנאי מחכה עם הזמנה',
    /** A beaten biome grew new levels and its boss is ready for the rematch. */
    rematch: (biome = ''): string => `שלבים חדשים! הבוס של ${biome} חזר חזק יותר`,
    /** A table row has all its blocks at stone: craft it. "7" is the row's number. */
    tableCraft: (row = 0): string => `אפשר ליצור את שורת ה־${row} בלוח הכפל`,
    /** Every row is crafted: the last challenge turns the frame into a wall. */
    tableWindow: 'מוכנים לאתגר האחרון של לוח הכפל',
    /** Cracked blocks in the table: "אבן אחת" / "3 אבנים". */
    tableRepair: (count = 1): string => (count === 1 ? 'אבן אחת בלוח הכפל נסדקה. בואו נתקן' : `${count} אבנים בלוח הכפל נסדקו. בואו נתקן`),
    /** The closest row: "עוד 2 אבנים לשורת ה־5". */
    tableRow: (row = 0, missing = 1): string => (missing === 1 ? `עוד אבן אחת לשורת ה־${row}` : `עוד ${missing} אבנים לשורת ה־${row}`),
    /** Word island: one more star on a station tier pays an emerald. */
    citadelStar: (station = '', tier = ''): string => `עוד כוכב אחד ב${station}, ${tier}, ומקבלים אזמרגד`,
  },
  /** aria-label of the builder's chip on the world (the visible label is MATH_COMMON.builder). */
  builderHere: 'הבנאי מחכה עם הזמנה',

  welcome: {
    /** After the first portal to the math island (the chest itself is added by the core switch). */
    chest: 'תיבת ברוכים הבאים! קיבלתם אבני ספרה, חרס, עץ ולפיד',
    /** A pulsing finger under the ones column of the very first exercise. */
    firstDigit: 'מתחילים מהאחדות',
    firstDigitAria: 'רמז: מתחילים לכתוב מעמודת האחדות',
  },
} as const;
