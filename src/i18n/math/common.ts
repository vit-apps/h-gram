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
} as const;

const SKILLS = {
  add: 'חיבור',
  sub: 'חיסור',
  mul: 'כפל',
  cmp: 'השוואת שברים',
  fadd: 'חיבור שברים',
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

export const MATH_COMMON = {
  islands: {
    word: 'אי המילים',
    math: 'אי המספרים',
  } satisfies Record<IslandId, string>,

  biomeNames: {
    quarry: 'מחצבת הספרות',
    // מכתש, not "קניון": קניון is read first as a shopping mall; layered rock bands are a מכתש (מכתש רמון)
    canyon: 'מכתש החיסור',
    valley: 'עמק הקרונות',
    towers: 'הרי המגדלים',
    wells: 'אחו הבארות',
  } satisfies Record<MathBiomeId, string>,

  biomeBlurb: {
    quarry: 'אבני ספרות ומנוף עץ. כאן מתחילים לחבר',
    canyon: 'שכבות סלע אדומות וגשרי חבלים',
    valley: 'גבעות ירוקות, מסילות וקרונות',
    towers: 'צוקים כחולים ומגדלים גבוהים',
    wells: 'דשא רך, בארות אבן וטחנת רוח',
  } satisfies Record<MathBiomeId, string>,

  bossNames: {
    'digit-golem': 'גולם הספרות',
    // the crow snatches a digit; "השאלה" is not the school term for borrowing (it is המרה)
    'borrow-crow': 'העורב החטפן',
    'thunder-engine': 'קטר הרעם',
    'tower-warden': 'שומר המגדל',
    'well-spirit': 'רוח הבאר',
  } satisfies Record<MathBossKind, string>,

  /** Bosses whose Hebrew name is grammatically feminine (verbs agree). רוח is feminine. */
  bossFeminine: ['well-spirit'] as readonly MathBossKind[],

  skinNames: {
    'digit-miner': 'כורה הספרות',
    'canyon-ranger': 'סייר המכתש',
    'rail-rider': 'רוכב המסילה',
    'tower-builder': 'בונה המגדלים',
    'well-keeper': 'שומר הבארות',
  } satisfies Record<MathSkinId, string>,

  skinHints: {
    'digit-miner': 'נצחו את הבוס של מחצבת הספרות',
    'canyon-ranger': 'נצחו את הבוס של מכתש החיסור',
    'rail-rider': 'נצחו את הבוס של עמק הקרונות',
    'tower-builder': 'נצחו את הבוס של הרי המגדלים',
    'well-keeper': 'נצחו את הבוס של אחו הבארות',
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
  } satisfies Record<MathBlockId, string>,

  achievement: {
    name: 'כל עולמות המספרים',
    desc: 'נצחו את הבוסים של הרי המגדלים ושל אחו הבארות',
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
