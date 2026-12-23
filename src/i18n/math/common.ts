/**
 * Math-island names and terms (hebrew-expert owns this file, HE1).
 * Hebrew only; digits and the math signs × − + = / are allowed. No Latin letters.
 *
 * Terms follow the Israeli elementary curriculum: מחובר + מחובר = סכום; מחוסר − מחסר = הפרש;
 * גורם × גורם = מכפלה; מונה/מכנה; מספר מעורב; carry and borrow are both "המרה".
 * Never put a math expression with spaces between numbers ("403 − 158") in a string:
 * in an RTL paragraph it renders reversed. "3/4" and "100,000" are safe.
 */
import type { FactGroup, IslandId, MathBiomeId, MathBlockId, MathSkill, MathSkinId } from '../../core/types';
import type { MathBossKind, MobKind } from '../../app/contracts';

/** Parents' phrase per skill level: the highest level the child has learned ("חיבור: …"). */
const LEVELS = {
  'add.1': 'עד 2 ספרות בלי המרה',
  'add.2': 'עד 2 ספרות עם המרה',
  'add.3': 'עד 3 ספרות עם המרה אחת',
  'add.4': 'עד 3 ספרות עם כמה המרות',
  'add.5': 'עד 4 ספרות',
  'add.6': 'עד 5 ספרות (סכום עד 100,000)',
  'sub.1': 'עד 2 ספרות בלי המרה',
  'sub.2': 'עד 2 ספרות עם המרה',
  'sub.3': 'עד 3 ספרות עם המרה אחת',
  'sub.4': 'עד 3 ספרות עם המרה דרך אפס (כמו 403 פחות 158)',
  'sub.5': 'עד 4 ספרות',
  'sub.6': 'עד 5 ספרות גם עם המרה דרך כמה אפסים',
  'mul.1': 'דו-ספרתי כפול חד-ספרתי',
  'mul.2': 'מספר בן 3 או 4 ספרות כפול חד-ספרתי',
  'mul.3': 'דו-ספרתי כפול דו-ספרתי',
  'mul.4': 'תלת-ספרתי כפול דו-ספרתי (מכפלה עד 100,000)',
  'cmp.1': 'אותו מכנה, בעזרת ציור',
  'cmp.2': 'אותו מונה, בעזרת ציור',
  'cmp.3': 'מכנה אחד כפולה של השני (כמו 3/4 ו-5/8), ציור ומספרים',
  'cmp.4': 'בלי ציור, רק מספרים',
  'fadd.1': 'מכנה שווה, הסכום קטן מ-1',
  'fadd.2': 'מכנה שווה, הסכום עד שלם אחד',
  'fadd.3': 'מכנה שווה, הסכום גדול מ-1 (מספר מעורב)',
  // phase 2 (math-phase2-pedagogy §2–§3; plan 2026-12-23 §A.6)
  'add.7': 'עד 5 ספרות עם כמה המרות (סכום עד 200,000)',
  'add.8': 'ספרות חסרות בתרגיל חיבור (עד 4 ספרות)',
  'sub.7': 'מספר בן 6 ספרות (עד 200,000) פחות מספר בן 4 או 5 ספרות',
  'sub.8': 'ספרות חסרות בתרגיל חיסור (עד 4 ספרות)',
  'mul.5': 'תלת-ספרתי עם אפס בעשרות כפול דו-ספרתי (כמו 509 כפול 62)',
  'mul.6': 'תלת-ספרתי כפול דו-ספרתי, עם אומדן לפני החישוב',
  'cmp.5': 'שברים השווים לשלם או לאפס (כמו 3/3 ו-0/4)',
  // not "השוואה לחצי": it reads as the imperative לחצי (press)
  'cmp.6': 'השוואה ל־1/2: גדול מחצי או קטן מחצי',
  'cmp.7': 'כל סוגי ההשוואה, בעזרת סימני גדול, קטן ושווה',
  'cmp.8': 'סידור 4 שברים מהקטן ביותר לגדול ביותר',
  'fadd.4': 'קריאת שני שברים מציור וחיבור שלהם',
  'fadd.5': 'מכנה שווה וגדול (עד 50), בלי ציור',
  'fadd.6': 'מספר מעורב ועוד שבר, מכנה שווה',
  'fsub.1': 'מכנה שווה, שני שברים קטנים מ-1',
  'fsub.2': 'שלם פחות שבר (כמו 1 פחות 3/8)',
  'fmix.1': 'שבר הגדול מ-1 כמספר מעורב, בעזרת ציור',
  'fmix.2': 'שבר הגדול מ-1 כמספר מעורב, בלי ציור',
  'round.1': 'עיגול לעשרות שלמות',
  'round.2': 'עיגול לעשרות או למאות שלמות',
  'round.3': 'עיגול של מספר אחד לעשרות, למאות, לאלפים ולרבבות',
  'round.4': 'אומדן של מכפלה בעזרת עיגול',
  'rect.1': 'שטח בספירת משבצות',
  'rect.2': 'היקף בספירה על רשת משבצות',
  'rect.3': 'אורכי צלעות חסרים במלבן ובריבוע',
  'rect.4': 'שטח והיקף לפי אורכי הצלעות, עם יחידות מידה',
  'rect.5': 'שטח והיקף כשצלע אחת ארוכה (עד 30)',
  'rect.6': 'ריבוע: מוצאים את הצלע מתוך ההיקף או השטח',
  'rect.7': 'מלבן: מוצאים צלע חסרה מתוך השטח או ההיקף',
  'rect.8': 'שטח של מלבן שאורכו גדול פי כמה מרוחבו',
  'poly.1': 'מספר הצלעות והקדקודים ושם המצולע',
  'poly.2': 'צלעות סמוכות וצלעות נגדיות',
  'poly.3': 'אלכסון או לא, ולמה (מצולעים קמורים)',
  'poly.4': 'אלכסונים גם במצולעים שאינם קמורים',
  'poly.5': 'כל האלכסונים מקדקוד אחד, בציור',
  'poly.6': 'מספר האלכסונים מקדקוד אחד, בלי ציור',
  'poly.7': 'חלוקת מצולע לשני מצולעים בעזרת אלכסון',
  'poly.8': 'מצולע קמור או לא קמור',
  'poly.9': 'זיהוי מרובע לפי האלכסונים שלו',
  'ops.1': 'שתי פעולות: חיבור וחיסור',
  'ops.2': 'שתי פעולות: כפל או חילוק לפני חיבור וחיסור',
  'ops.3': 'תרגילים עם סוגריים',
  'ops.4': 'שרשרת של כפל וחילוק, משמאל לימין',
  'ops.5': '4 פעולות עם סוגריים',
  // word.N = templates W1, W2, W5, W3, W6, W4 (plan §A.6)
  'word.1': 'בעיה בשני שלבים: חיבור וחיסור',
  'word.2': 'בעיה בשלב אחד: כפל',
  'word.3': 'בעיה של חלוקה לקבוצות שוות',
  'word.4': 'בעיה בשתי שאלות: ״פחות מ־״ ואחר כך הסך הכול',
  'word.5': 'בעיה בשלושה שלבים: שתי קבוצות שונות',
  'word.6': 'בעיה בשלושה שלבים: השוואה בין שתי כמויות',
} as const;

const SKILLS = {
  add: 'חיבור',
  sub: 'חיסור',
  mul: 'כפל',
  cmp: 'השוואת שברים',
  fadd: 'חיבור שברים',
  fsub: 'חיסור שברים',
  fmix: 'מספר מעורב',
  round: 'עיגול',
  rect: 'שטח והיקף',
  poly: 'מצולעים',
  ops: 'סדר פעולות',
  word: 'בעיות מילוליות',
} as const satisfies Record<MathSkill, string>;

const NOT_STARTED = 'עוד אין שלב שנלמד';

/** The parents' phrase for one level id; an unknown level (ladder grew) reads "שלב N". */
function levelPhrase(id: string): string {
  const known = (LEVELS as Record<string, string>)[String(id)];
  if (known) return known;
  const n = /\.(\d+)$/.exec(String(id))?.[1];
  return n ? `שלב ${n}` : 'שלב';
}

/**
 * "חיבור: עד 3 ספרות עם כמה המרות"; null = nothing learned yet in this skill.
 * An unknown skill id (a stale save) reads "חשבון", so an id never reaches the screen.
 */
function skillProgress(skill: MathSkill, highestLearned: string | null): string {
  const name = (SKILLS as Record<string, string>)[String(skill)] ?? 'חשבון';
  return `${name}: ${highestLearned ? levelPhrase(highestLearned) : NOT_STARTED}`;
}

/** Fast (timed) creature: an indefinite name plus an adjective that agrees in gender. */
function fastName(name: string, feminine = false): string {
  return `${name} ${feminine ? 'זריזה' : 'זריז'}`;
}

/**
 * Final biome names (HE1). Every name is a construct state "place of the thing", so it reads well after "של"
 * ("הבוס של היכל הגבישים").
 * - canyon: מכתש, not "קניון": קניון is read first as a shopping mall; layered rock bands are a מכתש (מכתש רמון).
 * - temple: היכל הגבישים, not the working name "מקדש הקרניים": מקדש calls up בית המקדש, and a child reads
 *   קרניים first as horns (next to a farm with a bull). The biome is dark stone with glowing crystals.
 */
const BIOMES = {
  quarry: 'מחצבת הספרות',
  canyon: 'מכתש החיסור',
  valley: 'עמק הקרונות',
  towers: 'הרי המגדלים',
  wells: 'אחו הבארות',
  falls: 'מפלי השברים',
  farm: 'חוות הגדרות',
  temple: 'היכל הגבישים',
  village: 'כפר הסיפורים',
} as const satisfies Record<MathBiomeId, string>;

const BOSSES = {
  'digit-golem': 'גולם הספרות',
  // the crow snatches a digit; "השאלה" is not the school term for borrowing (it is המרה)
  'borrow-crow': 'העורב החטפן',
  'thunder-engine': 'קטר הרעם',
  'tower-warden': 'שומר המגדל',
  'well-spirit': 'רוח הבאר',
  'mist-serpent': 'נחש הערפל',
  // a farm animal that ends fenced in and calm, never hurt
  'raging-bull': 'השור המשתולל',
  // a spider that weaves false lines between the crystals (feminine: אורגת)
  'web-weaver': 'אורגת הקורים',
  'trickster-merchant': 'הסוחר הערמומי',
} as const satisfies Record<MathBossKind, string>;

/** Bosses whose Hebrew name is grammatically feminine (verbs agree). רוח and אורגת are feminine; the rest masculine. */
const BOSS_FEMININE: readonly MathBossKind[] = ['well-spirit', 'web-weaver'];

/**
 * The awakened (rematch) boss: the same name plus "הגדול" / "הגדולה" (math-phase2-gameplay §3.2).
 * "גולם הספרות הגדול", "רוח הבאר הגדולה". An unknown kind reads "הבוס הגדול", so an id never reaches the screen.
 */
function awakenedBossName(kind: MathBossKind): string {
  const name = (BOSSES as Record<string, string>)[String(kind)];
  if (!name) return 'הבוס הגדול';
  return `${name} ${BOSS_FEMININE.includes(kind) ? 'הגדולה' : 'הגדול'}`;
}

const beat = (b: MathBiomeId): string => `נצחו את הבוס של ${BIOMES[b]}`;

export const MATH_COMMON = {
  islands: {
    word: 'אי המילים',
    math: 'אי המספרים',
  } satisfies Record<IslandId, string>,

  biomeNames: BIOMES,

  biomeBlurb: {
    quarry: 'אבני ספרות ומנוף עץ. כאן מתחילים לחבר',
    canyon: 'שכבות סלע אדומות וגשרי חבלים',
    valley: 'גבעות ירוקות, מסילות וקרונות',
    towers: 'צוקים כחולים ומגדלים גבוהים',
    wells: 'דשא רך, בארות אבן וטחנת רוח',
    falls: 'מפלים, ערפל וגשרי אבן',
    farm: 'שדות זהובים וגדרות עץ',
    temple: 'אבן כהה וגבישים זוהרים',
    village: 'דוכני שוק ופנסים',
  } satisfies Record<MathBiomeId, string>,

  bossNames: BOSSES,

  /** Bosses whose Hebrew name is grammatically feminine (verbs agree). רוח and אורגת are feminine. */
  bossFeminine: BOSS_FEMININE,
  /** The rematch name with an agreeing adjective: awakenedBossName('well-spirit') → 'רוח הבאר הגדולה'. */
  awakenedBossName,

  skinNames: {
    'digit-miner': 'כורה הספרות',
    'canyon-ranger': 'סייר המכתש',
    'rail-rider': 'רוכב המסילה',
    'tower-builder': 'בונה המגדלים',
    'well-keeper': 'שומר הבארות',
    'falls-diver': 'צולל המפלים',
    'fence-builder': 'בונה הגדרות',
    // not a third "שומר" (שומר הבארות, שומר המגדל): a wizard of glowing crystals and light beams
    'beam-keeper': 'קוסם הגבישים',
    'village-hero': 'גיבור הכפר',
    // "אדון הלוח" reads as "Mr. Board"; אלוף is the word children use for a champion
    'table-master': 'אלוף לוח הכפל',
  } satisfies Record<MathSkinId, string>,

  skinHints: {
    'digit-miner': beat('quarry'),
    'canyon-ranger': beat('canyon'),
    'rail-rider': beat('valley'),
    'tower-builder': beat('towers'),
    'well-keeper': beat('wells'),
    'falls-diver': beat('falls'),
    'fence-builder': beat('farm'),
    'beam-keeper': beat('temple'),
    'village-hero': beat('village'),
    'table-master': 'השלימו את כל לוח הכפל',
  } satisfies Record<MathSkinId, string>,

  blockNames: {
    'number-stone': 'אבן ספרה',
    terracotta: 'חרס',
    rail: 'מסילה',
    'rock-band': 'סלע שכבות',
    beam: 'קורה',
    slate: 'צפחה',
    'well-stone': 'אבן באר',
    'water-glass': 'זכוכית מים',
    'cascade-stone': 'אבן מפל',
    hay: 'חציר',
    crystal: 'גביש',
    'temple-stone': 'אבן היכל',
    'market-stall': 'דוכן שוק',
    'number-lamp': 'פנס מספרים',
  } satisfies Record<MathBlockId, string>,

  /**
   * The multiplication-table monument (math-phase2-gameplay §1). `tiers` is indexed by TableTier:
   * 0 empty socket, 1 a shard of light (seen), 2 stone (learned), 3 iron, 4 gold.
   */
  table: {
    name: 'לוח הכפל',
    /** The finished table (all 100 cells and the window challenge): a glowing wall. */
    wall: 'חומת הכפל',
    tiers: ['שקע ריק', 'רסיס אור', 'אבן', 'ברזל', 'זהב'] as readonly string[],
    /** A cell whose fact was forgotten: it keeps its tier and shows a crack until repaired. */
    cracked: 'סדוק',
  },

  achievement: {
    name: 'כל עולמות המספרים',
    desc: `נצחו את הבוסים של ${BIOMES.towers} ושל ${BIOMES.wells}`,
    icon: '🔢',
  },

  /** The math island's villager. */
  builder: 'הבנאי',

  /** Name of a fast (timed) creature: fastName('זומבי') → 'זומבי זריז'; pass feminine for רוח רפאים. */
  fastName,
  /** Ready-made fast names per mob kind (gender already agreed). */
  fastMobNames: {
    slime: 'ג׳לי זריז',
    skeleton: 'שלד זריז',
    spider: 'עכביש זריז',
    zombie: 'זומבי זריז',
    ghost: 'רוח רפאים זריזה',
    golem: 'גולם זריז',
  } satisfies Record<MobKind, string>,
  /** Label of the 🧨 fuse icon in the night list and fight header (aria-label). */
  fastLabel: 'יצור זריז',

  /** Short skill names (chips, headings). */
  skills: SKILLS,
  /** Full skill names (parents' screens, the guide). */
  skillsFull: {
    add: 'חיבור במאונך',
    sub: 'חיסור במאונך',
    mul: 'כפל במאונך',
    cmp: 'השוואת שברים',
    fadd: 'חיבור שברים עם מכנה שווה',
    fsub: 'חיסור שברים עם מכנה שווה',
    fmix: 'שבר הגדול מ־1 כמספר מעורב',
    round: 'עיגול ואומדן',
    rect: 'שטח והיקף של מלבן וריבוע',
    poly: 'צלעות, קדקודים ואלכסונים',
    ops: 'סדר פעולות חשבון',
    word: 'בעיות מילוליות בכמה שלבים',
  } satisfies Record<MathSkill, string>,

  /** Standard terms (math-expert reviews). */
  terms: {
    addend: 'מחובר',
    sum: 'סכום',
    /** a in a − b: the number we subtract FROM. */
    minuend: 'מחוסר',
    /** b in a − b: the number we subtract. */
    subtrahend: 'מחסר',
    difference: 'הפרש',
    factor: 'גורם',
    product: 'מכפלה',
    numerator: 'מונה',
    denominator: 'מכנה',
    fraction: 'שבר',
    /** The Ministry's term (also heard: "שבר מעורב"); matches the well nudge "כתבו כמספר מעורב". */
    mixedNumber: 'מספר מעורב',
    whole: 'שלם',
    /** Carry and borrow alike. */
    carry: 'המרה',
  },

  /** Place values, index = column (0 = ones). */
  places: ['אחדות', 'עשרות', 'מאות', 'אלפים', 'עשרות אלפים', 'מאות אלפים'] as readonly string[],

  /** Name of the multiplication-fact family (the heat map, the cart). */
  facts: 'לוח הכפל',
  factGroups: {
    A: 'לוח הכפל של 2, 5 ו-10',
    B: 'לוח הכפל של 3 ו-4',
    C: 'לוח הכפל של 6 עד 9',
  } satisfies Record<FactGroup, string>,

  /** Parents' phrase per level id (the highest learned level of a skill). */
  levels: LEVELS,
  /** Shown after the skill name when no level of it is learned yet. */
  notStarted: NOT_STARTED,
  levelPhrase,
  skillProgress,
} as const;
