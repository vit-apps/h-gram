/**
 * Strings of the math flows: the math round, boss, minecart ride, builder's order, night, rest and crafting
 * on the math island, plus the fuse hint of the boss fights on both islands (screens-dev U7).
 * Hebrew only; digits and the math signs × − + = / are allowed. No Latin letters.
 *
 * Never put a spaced number expression ("6 × 7") in a string: inside an RTL paragraph it renders reversed.
 * Counts are written as words where the grammar needs it ("שלב אחד", "שני שלבים").
 * Generic texts (summary, perfect round, hearts, "continue") come from G, not from here.
 */
import { CITADEL_COMMON } from '../citadel/common';

/** "עוד שלב אחד" / "עוד שני שלבים" / "עוד 5 שלבים": שלב is masculine. */
const stepsMore = (n: number): string => (n === 1 ? 'עוד שלב אחד' : n === 2 ? 'עוד שני שלבים' : `עוד ${n} שלבים`);

/** "אבן אחת התחזקה" / "שתי אבנים התחזקו" / "5 אבנים התחזקו": אבן is feminine. */
const stonesUpgraded = (n: number): string =>
  n === 1 ? 'אבן אחת התחזקה' : n === 2 ? 'שתי אבנים התחזקו' : `${n} אבנים התחזקו`;

/** "אבן אחת חדשה" / "שתי אבנים חדשות" / "5 אבנים חדשות". */
const stonesNew = (n: number): string =>
  n === 1 ? 'אבן אחת חדשה' : n === 2 ? 'שתי אבנים חדשות' : `${n} אבנים חדשות`;

export const MATH_FLOWS = {
  miningTitle: 'כורים במספרים',

  mining: {
    /** The summary's boss bar: "עוד 3 שלבים עד שגולם הספרות מתעורר". `feminine` picks מתעוררת. */
    bossToWake: (n: number, name: string, feminine?: boolean): string =>
      `${stepsMore(n)} עד ש${name} ${feminine ? 'מתעוררת' : 'מתעורר'}`,
    bossBarAria: (ready: number, needed: number): string => `${ready} מתוך ${needed} שלבים עד שהבוס מתעורר`,
    bossAwake: 'הבוס מחכה לכם באי!',
    skyline: 'המגדלים שבניתם',
    /** The perfect round's gift: its own star tile, apart from what the exercises dropped. */
    bonus: 'בונוס',
    bonusAria: 'בונוס לסבב מושלם',
    /** The level badge and the experience bar of the summary. */
    levelAria: (n: number): string => `דרגה ${n}`,
    xpBarAria: (into: number, span: number): string => `ניסיון לדרגה הבאה: ${into} מתוך ${span}`,
  },

  /**
   * The multiplication table after an exercise and in the round summary (phase 2, task U-FLOW; gameplay §1.5).
   * The expressions ("6 × 7 = 42") are built in the code (ui/math-flow.ts factLabel) and isolated left to right,
   * never typed into a string here.
   */
  table: {
    /** Toast when one fact became a stone: `expr` is the isolated expression. */
    newStone: (expr: string): string => `אבן חדשה ללוח: ${expr}`,
    /** Toast when several facts became stones at once (the first visit after an upgrade of the save). */
    newStones: (n: number): string => `${stonesNew(n)} בלוח הכפל!`,
    /** Toast when stones went up to iron or gold. */
    upgraded: (n: number): string => `${stonesUpgraded(n)} בלוח הכפל`,
    /** The line of the round summary. */
    summaryTitle: 'לוח הכפל',
    summaryStones: (n: number): string => `${stonesNew(n)} ללוח`,
    summaryUpgraded: stonesUpgraded,
    summaryShards: (n: number): string => (n === 1 ? 'רסיס אור אחד בלוח' : n === 2 ? 'שני רסיסי אור בלוח' : `${n} רסיסי אור בלוח`),
    summaryMore: (n: number): string => `ועוד ${n}`,
  },

  /** The citadel key and the stations that open after a finished word round (phase 2, task U-FLOW). */
  citadel: {
    keyEarned: CITADEL_COMMON.keyEarned,
    /** Toast for a station that opened: the name comes from CITADEL_COMMON.stations. */
    stationOpened: (name: string): string => `${CITADEL_COMMON.newStation} ${name}`,
  },

  boss: {
    /** Requirement line of the boss card. */
    reqLevels: (done: number, total: number): string => `שלבים שנלמדו בעולם: ${done} מתוך ${total}`,
    warmupTitle: 'חימום בקרון',
    warmupBody: 'שני תרגילי כפל מהירים. כל תשובה נכונה נותנת ניצוץ שמגן על לב אחד בקרב!',
    warmupGo: 'יוצאים לחימום',
    warmupDone: (sparks: number): string =>
      sparks === 0 ? 'אין ניצוצות הפעם, אבל הקרב עוד לפניכם!'
        : sparks === 1 ? 'יש לכם ניצוץ אחד!' : `יש לכם ${sparks} ניצוצות!`,
    fightGo: 'לקרב!',
    winReward: 'בונוס לניצחון הראשון: שני אזמרגדים ותפוח!',
    sparks: (n: number): string => `ניצוצות: ${n}`,
    sparkEarned: 'ניצוץ!',
    sparkUsed: 'הניצוץ הגן על הלב',
    /** The hint under the card when fuses are on (both islands). */
    fuseHint: 'בקרב הזה בוער פתיל. עונים לפני שהוא נגמר!',
  },

  ride: {
    title: 'מסילת הקרונות',
    body: 'שישה תרגילי כפל בקרון. ככל שעונים נכון ברצף, הקרון נוסע מהר יותר!',
    go: 'יוצאים לדרך',
    noOre: 'הסלע כבר לא כאן',
    perfect: 'מושלם! הקרון הגיע לתחנה',
  },

  order: {
    title: 'ההזמנה של הבנאי',
    orderTab: 'הזמנה',
    ask: 'צריך עזרה בבנייה! פותרים שני סבבים של תרגילים, והבנאי משלם.',
    reward: 'בתמורה תקבלו אזמרגד ואבני בנייה',
    accept: 'בשמחה!',
    needRound: 'קודם כורים סבב אחד באי, ואז חוזרים אליי',
    nightWaiting: 'קודם מגרשים את היצורים שבאי',
    doneToday: 'תודה! ההזמנה של היום כבר הושלמה. חזרו מחר',
    needHearts: 'צריך לנוח לפני ההזמנה',
    done: 'ההזמנה הושלמה!',
    doneBody: 'הבנאי שילם לכם אזמרגד ואבני בנייה',
    earned: 'מה קיבלתם',
  },

  night: {
    body: 'תרגילים שהתבלבלנו בהם חזרו בתור יצורים. פותרים אותם נכון ומגרשים אותם!',
    fastNote: 'יצור זריז! הפתיל שלו בוער. מי שמנצח אותו מקבל מתנה',
    fastWin: 'מתנה מהיצור הזריז!',
  },

  recovery: {
    body: 'נגמרו הלבבות, אבל שום דבר לא נלקח מכם! פותרים תרגיל קל אחד, והדמות מתאוששת.',
    next: 'תרגיל נוסף',
  },

  apple: {
    body: 'רוצים להחזיר את הלב? פותרים תרגיל דומה, הפעם בדרך קלה יותר.',
  },

  crafting: {
    hint: 'בחרו מה ליצור ופתרו תרגיל כפל אחד',
  },
} as const;
