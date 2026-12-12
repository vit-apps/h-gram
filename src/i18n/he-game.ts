/**
 * Hebrew strings for the child-facing game screens. Hebrew only (digits are
 * fine). Never put Latin letters here: the no-Latin e2e check scans the DOM.
 */
import type {
  AchievementId, BiomeId, BlockId, CraftId, ExerciseContext, ExerciseType, InventoryId, MaterialId,
  SkinId, SpellTag,
} from '../core/types';
import type { BossKind, MobKind, ScreenId } from '../app/contracts';

export const G = {
  appName: 'בונים מילים',
  tagline: 'כותבים נכון, בונים עולם',

  common: {
    back: 'חזרה',
    continue: 'המשך',
    ok: 'אישור',
    cancel: 'ביטול',
    close: 'סגירה',
    yes: 'כן',
    no: 'לא',
    skip: 'דלג',
    next: 'הבא',
    done: 'סיום',
    start: 'בואו נתחיל',
    toWorld: 'חזרה לאי',
    locked: 'נעול',
    owned: 'בבעלותך',
    select: 'בחירה',
    selected: 'נבחר',
  },

  splash: {
    tap: 'הקישו כדי להתחיל',
  },

  onboarding: {
    stepOf: (n: number, total: number) => `שלב ${n} מתוך ${total}`,
    welcomeTitle: 'ברוכים הבאים!',
    welcomeBody: 'כאן כותבים מילים נכון כדי לכרות, לבנות ולהגן על האי שלכם.',
    soundTest: 'בדיקת צליל',
    soundHint: 'לחצו ושמעו: האם שומעים קול?',
    soundSpeech: 'שלום! ברוכים הבאים למשחק',
    noVoice: 'לא נמצא קול בעברית בטלפון. המשחק יעבוד עם אותיות ותמונות, ואפשר להתקין קול בעברית בהגדרות הטלפון.',
    heard: 'שמעתי, בואו נמשיך',
    nameTitle: 'איך קוראים לכם?',
    nameHint: 'כתבו שם במקלדת שלמטה',
    namePlaceholder: 'השם שלכם',
    defaultName: 'חבר',
    skinTitle: 'בחרו דמות',
    tutorialTitle: 'תרגיל ראשון',
    tutorialBody: 'בואו ננסה תרגיל אחד קטן. אי אפשר לטעות כאן!',
    tutorialDone: 'כל הכבוד! אתם מוכנים להרפתקה',
    tutorialMiss: 'לא נורא, מי שמתאמן משתפר! אתם מוכנים להרפתקה',
    letsGo: 'יוצאים לדרך',
  },

  hud: {
    mine: 'כרייה',
    craft: 'יצירה',
    bag: 'תיק',
    map: 'מפה',
    film: 'צילום',
    parents: 'אזור הורים',
    parentsHold: 'החזיקו לחוץ שנייה כדי להיכנס לאזור ההורים',
    heartsLabel: (n: number) => `${n} לבבות`,
    level: (n: number) => `דרגה ${n}`,
    streak: (n: number) => `${n} ימים ברצף`,
    selectBlock: 'בחרו בלוק מהתיק כדי לבנות',
    outOfBlocks: 'נגמרו הבלוקים! לכו לכרות עוד',
    noBreakBottom: 'את הרצפה של האי אי אפשר לשבור',
    hotbar: 'סרגל בלוקים',
    slot: (n: number) => `משבצת ${n}`,
    mineHint: 'לחצו על כרייה כדי להתחיל',
    needRest: 'הדמות עייפה ונחה',
    needRestBtn: 'לתפוח הזהב',
    nightBanner: (mobs: string) => `לילה: ${mobs}`,
    bossAppears: 'בוס הופיע באי!',
    villagerHere: 'תושב הכפר צריך עזרה',
    noMobsToFight: 'אין יצורים כרגע',
  },

  mobs: (n: number): string => (n === 1 ? 'יצור אחד' : n === 2 ? 'שני יצורים' : `${n} יצורים`),

  exercise: {
    hearAgain: 'שמעו שוב',
    hearWord: 'שמעו את המילה',
    submit: 'בדיקה',
    backspace: 'מחיקה',
    space: 'רווח',
    geresh: 'גרש',
    keyboard: 'מקלדת',
    answerLine: 'התשובה שלכם',
    blank: 'אות חסרה',
    progress: (i: number, total: number) => `${i} מתוך ${total}`,
    hint: 'רמז',
    youWrote: 'כתבתם',
    correctIs: 'ככה כותבים',
    shieldSaved: 'המגן הגן עליכם! לא איבדתם לב',
    heartLost: 'איבדתם לב',
    noHeartLoss: 'בלי לאבד לבבות',
    reveal: 'הנה התשובה',
    tapTile: 'לחצו על אות',
    tapWordToFix: 'לחצו על המילה השגויה',
    fixWord: 'תקנו את המילה',
    typeSentence: 'כתבו את המשפט',
    typeWord: 'כתבו את המילה',
    typeMissing: 'כתבו את המילה החסרה',
    robot: {
      listen: 'הרובוט אומר משפט. הקשיבו ואמרו אחריו!',
      promptListen: 'הקשיבו לרובוט',
      hold: 'לחצו ואמרו אחריי',
      listening: 'מקשיבים...',
      heard: 'שמעתי אותך! עכשיו אני מקליד...',
      typing: 'הרובוט מקליד...',
      broken: 'אוי, הרובוט טעה! תקנו אותו',
      skipMic: 'דלגו על הדיבור',
      robotLabel: 'הרובוט',
    },
    prompt: {
      'missing-letter': 'איזו אות חסרה?',
      'pick-correct': 'איך כותבים נכון?',
      scramble: 'סדרו את האותיות למילה',
      'sound-alike': 'איזו אות נכונה?',
      'hear-tiles': 'שמעו ובנו את המילה',
      'hear-type': 'שמעו וכתבו את המילה',
      'find-mob': 'מצאו את המילה שנכתבה לא נכון',
      'missing-word': 'שמעו וכתבו את המילה החסרה',
      dictation: 'שמעו וכתבו את כל המשפט',
      'broken-ai': 'עזרו לרובוט לתקן',
    } satisfies Record<ExerciseType, string>,
    context: {
      mining: 'כרייה',
      crafting: 'יצירה',
      mob: 'קרב ביצור',
      boss: 'קרב הבוס',
      recovery: 'תפוח זהב',
      quest: 'משימה',
    } satisfies Record<ExerciseContext, string>,
    praise: ['מצוין!', 'כל הכבוד!', 'יפה מאוד!', 'וואו!', 'מעולה!', 'אלופים!', 'בול!'],
    gentle: ['כמעט!', 'לא נורא!', 'עוד קצת!', 'זה קורה!'],
    soundAlikeTag: {
      'tet-tav': 'ט או ת',
      'kaf-kuf': 'כ או ק',
      'samech-sin': 'ס או שׂ',
      'alef-ayin': 'א או ע',
      'het-chaf': 'ח או כ',
      'vav-bet': 'ו או ב',
      'final-letters': 'אות סופית',
      'male-haser': 'מלא או חסר',
      'he-alef-end': 'ה או א בסוף',
      'double-vav-yod': 'וו או יי',
      prefix: 'אות שימוש',
      'plural-suffix': 'סיומת רבים',
      basic: 'אות נכונה',
    } satisfies Record<SpellTag, string>,
  },

  mining: {
    title: 'סבב כרייה',
    intro: 'כותבים נכון, כורים בלוקים!',
    round: (i: number, n: number) => `תרגיל ${i} מתוך ${n}`,
    noItems: 'אין תרגילים כרגע. נסו שוב עוד רגע',
    summaryTitle: 'סיכום הסבב',
    perfectTitle: 'סבב מושלם!',
    perfectBody: 'בונוס נדיר ותפוח מתנה',
    correctCount: (c: number, n: number) => `${c} מתוך ${n} נכונות`,
    xp: (n: number) => `קיבלתם ${n} נקודות ניסיון`,
    again: 'עוד סבב',
    noDrops: 'הפעם לא נאספו חומרים. בסבב הבא יצליח!',
    drops: 'מה אספתם',
  },

  apple: {
    title: 'תפוח זהב',
    body: 'איבדתם לב. רוצים לנסות לקבל אותו בחזרה? נכתוב את המילה בצורה קלה יותר.',
    accept: 'בואו ננסה',
    decline: 'לא עכשיו',
    won: 'הלב חזר!',
    lost: 'נסו שוב בפעם הבאה, שום דבר לא אבד',
  },

  recovery: {
    title: 'הדמות צריכה לנוח',
    body: 'נגמרו הלבבות. אף אחד לא לוקח לכם כלום! כותבים מילה אחת בקלות והדמות חוזרת לכוחות.',
    start: 'לתפוח הזהב',
    next: 'מילה נוספת',
    healed: 'הדמות התאוששה!',
    healedBody: 'אפשר לחזור להרפתקה',
  },

  night: {
    title: 'הלילה יורד',
    body: 'מילים שהתבלבלנו בהן חזרו כיצורים. כותבים אותן נכון וגורשים אותם!',
    fight: 'להילחם',
    mobLabel: (n: number) => `יצור ${n}`,
    defeated: 'הצלחתם! היצור נעלם',
    dayReturns: 'הבוקר חזר!',
    failed: 'היצור עדיין כאן. אפשר לנסות שוב',
    resting: 'צריך לנוח לפני קרב',
    xp: '3 נקודות ניסיון',
    nightFalls: 'ירד לילה על האי!',
    left: (n: number) => `נשארו ${n}`,
  },

  boss: {
    title: 'הבוס',
    locked: 'הבוס עדיין ישן',
    ready: 'הבוס מחכה לכם!',
    reqWords: (done: number, total: number) => `שלטו במילים של העולם: ${done} מתוך ${total}`,
    reqMobs: 'גרשו את כל היצורים',
    reqHearts: 'לפחות 3 לבבות',
    fight: 'לקרב!',
    round: (i: number, n: number) => `סיבוב ${i} מתוך ${n}`,
    winTitle: 'ניצחתם את הבוס!',
    winUnlocked: (name: string) => `נפתח עולם חדש: ${name}`,
    winSkin: 'קיבלתם דמות חדשה!',
    loseTitle: 'כמעט ניצחתם!',
    loseBody: (c: number, n: number, need: number) => `ענו נכון על ${c} מתוך ${n}. צריך ${need} כדי לנצח. אפשר לנסות שוב!`,
    retry: 'לנסות שוב',
    needRest: 'הלבבות נגמרו. נחים ואז חוזרים לבוס',
  },

  quest: {
    title: 'תושב הכפר',
    questTab: 'משימה',
    tradeTab: 'מסחר',
    noQuest: 'תודה! אין לי משימה עכשיו. הורים יכולים להוסיף רשימות מילים',
    ask: (title: string) => `אני צריך עזרה עם הרשימה: ${title}`,
    reward: 'בתמורה תקבלו אזמרגד',
    accept: 'אני עוזר!',
    part: (i: number, n: number) => `חלק ${i} מתוך ${n}`,
    partDone: 'חלק ראשון הסתיים! מוכנים להמשך?',
    done: 'המשימה הושלמה!',
    doneBody: 'קיבלתם אזמרגד אחד',
    emeralds: (n: number) => `${n} אזמרגדים`,
    tradeTitle: 'אזמרגד אחד תמורת 4 בלוקים',
    tradeSkinTitle: 'דמויות מיוחדות ב-5 אזמרגדים',
    needEmerald: 'אין מספיק אזמרגדים',
    traded: 'העסקה בוצעה!',
    buy: 'לקנות',
    unlockedSkin: 'דמות חדשה!',
  },

  crafting: {
    title: 'שולחן יצירה',
    hint: 'בחרו מה ליצור, שמעו את שם החפץ וכתבו אותו',
    cost: 'דרוש',
    yields: 'מקבלים',
    missing: 'חסרים חומרים',
    success: 'יצרתם!',
    fail: 'לא הפעם. החומרים נשארו אצלכם',
    empty: 'עוד אין מתכונים. כרו וצאו להרפתקה!',
    lockedBiome: 'יפתח בעולם הבא',
    craftAria: 'מתכון',
  },

  inventory: {
    title: 'התיק שלי',
    empty: 'התיק ריק. לכו לכרות!',
    blocks: 'בלוקים',
    materials: 'חומרים',
    tools: 'כלים',
    pinned: 'הבלוק נוסף לסרגל',
    achievements: 'הישגים',
    skins: 'דמויות',
    count: (n: number) => `${n}`,
  },

  achievements: {
    title: 'הישגים',
    earned: (n: number, total: number) => `${n} מתוך ${total}`,
    unlocked: 'הישג חדש!',
    locked: 'עוד לא הושג',
  },

  skins: {
    title: 'הדמויות שלי',
    wearing: 'לובש עכשיו',
    wear: 'ללבוש',
    lockedHint: 'עוד לא נפתחה',
    changed: 'הדמות הוחלפה',
  },

  share: {
    title: 'צילום האי',
    intro: 'הסרטון הקצר מסתובב סביב האי שבניתם. אחר כך אפשר לשלוח אותו לחברים.',
    record: 'התחילו לצלם',
    countdown: 'מתחילים בעוד',
    recording: 'מצלמים את האי...',
    processing: 'מכינים את הסרטון...',
    ready: 'הסרטון מוכן!',
    send: 'שליחה',
    again: 'צילום חוזר',
    shared: 'נשלח! איזה אי יפה',
    saved: 'הסרטון נשמר בטלפון',
    cancelled: 'השליחה בוטלה',
    failed: 'הצילום לא הצליח במכשיר הזה',
    fileName: 'האי-שלי',
  },

  map: {
    title: 'מפת העולמות',
    current: 'כאן אתם',
    here: 'בחירה',
    locked: 'נעול',
    bossBeaten: 'הבוס נוצח',
    bossWaiting: 'הבוס מחכה',
    words: (done: number, total: number) => `${done} מתוך ${total} מילים`,
    switched: (name: string) => `עברתם אל ${name}`,
    lockedToast: 'צריך לנצח את הבוס של העולם הקודם',
  },

  parentGateTitle: 'אזור הורים',

  /** Names for toasts and summaries. */
  levelUp: (n: number) => `עליתם לדרגה ${n}!`,
  loading: 'רגע אחד...',
  error: 'משהו השתבש. נסו שוב',
} as const;

// ───────────── name tables ─────────────

export const BLOCK_NAMES: Record<BlockId, string> = {
  grass: 'דשא',
  dirt: 'אדמה',
  stone: 'אבן',
  wood: 'גזע עץ',
  planks: 'קרשים',
  leaves: 'עלים',
  sand: 'חול',
  sandstone: 'אבן חול',
  cactus: 'קקטוס',
  snow: 'שלג',
  ice: 'קרח',
  glass: 'זכוכית',
  brick: 'לבנים',
  'coal-ore': 'עפרת פחם',
  'iron-ore': 'עפרת ברזל',
  'gold-ore': 'עפרת זהב',
  'diamond-ore': 'עפרת יהלום',
  'iron-block': 'גוש ברזל',
  'gold-block': 'גוש זהב',
  'diamond-block': 'גוש יהלום',
  'emerald-block': 'גוש אזמרגד',
  'lava-rock': 'סלע לבה',
  'glow-stone': 'אבן זוהרת',
  'wool-red': 'צמר אדום',
  'wool-blue': 'צמר כחול',
  'wool-yellow': 'צמר צהוב',
  'wool-white': 'צמר לבן',
  flower: 'פרח',
  torch: 'לפיד',
  door: 'דלת',
  bed: 'מיטה',
  chest: 'תיבה',
  lantern: 'פנס',
  fence: 'גדר',
  bookshelf: 'ספרייה',
  'crafting-table': 'שולחן עבודה',
};

export const MATERIAL_NAMES: Record<MaterialId, string> = {
  stick: 'מקל',
  coal: 'פחם',
  iron: 'ברזל',
  gold: 'זהב',
  diamond: 'יהלום',
  emerald: 'אזמרגד',
  string: 'חוט',
  apple: 'תפוח',
  'golden-apple': 'תפוח זהב',
};

export const TOOL_NAMES: Record<'sword' | 'pickaxe' | 'shield', string> = {
  sword: 'חרב',
  pickaxe: 'מכוש',
  shield: 'מגן',
};

export function itemName(id: InventoryId | CraftId): string {
  return (
    (BLOCK_NAMES as Record<string, string>)[id] ??
    (MATERIAL_NAMES as Record<string, string>)[id] ??
    (TOOL_NAMES as Record<string, string>)[id] ??
    'חפץ'
  );
}

export const BIOME_NAMES: Record<BiomeId, string> = {
  meadow: 'האחו',
  forest: 'היער',
  desert: 'המדבר',
  mountains: 'ההרים',
  caves: 'המערות',
  fire: 'עולם האש',
};

export const BIOME_BLURB: Record<BiomeId, string> = {
  meadow: 'דשא ירוק ופרחים. כאן מתחילים',
  forest: 'עצים גבוהים וצמר רך',
  desert: 'חול חם וקקטוסים',
  mountains: 'שלג, קרח וברזל',
  caves: 'חושך, זהב ואבנים זוהרות',
  fire: 'לבה ויהלומים',
};

export const SKIN_NAMES: Record<SkinId, string> = {
  classic: 'קלאסי',
  explorer: 'חוקר',
  knight: 'אביר',
  'desert-runner': 'רץ המדבר',
  'mountain-climber': 'מטפס הרים',
  miner: 'כורה',
  'fire-hero': 'גיבור האש',
  ninja: 'נינג׳ה',
  astronaut: 'אסטרונאוט',
};

export const SKIN_HINTS: Record<SkinId, string> = {
  classic: 'הדמות שמתחילים איתה',
  explorer: 'נצחו את הבוס של האחו',
  knight: 'נצחו את הבוס של היער',
  'desert-runner': 'נצחו את הבוס של המדבר',
  'mountain-climber': 'נצחו את הבוס של ההרים',
  miner: 'נצחו את הבוס של המערות',
  'fire-hero': 'נצחו את הבוס של עולם האש',
  ninja: 'קנו מתושב הכפר ב-5 אזמרגדים',
  astronaut: 'קנו מתושב הכפר או פתחו את כל העולמות',
};

export const MOB_NAMES: Record<MobKind, string> = {
  slime: 'ג׳לי',
  skeleton: 'שלד',
  spider: 'עכביש',
  zombie: 'זומבי',
  ghost: 'רוח רפאים',
  golem: 'גולם',
};

export const BOSS_NAMES: Record<BossKind, string> = {
  treant: 'עץ הענק',
  'stone-giant': 'ענק האבן',
  'sand-worm': 'תולעת החול',
  yeti: 'אדם השלג',
  'cave-dragon': 'דרקון המערה',
  'fire-king': 'מלך האש',
};

export const ACHIEVEMENTS: Record<AchievementId, { name: string; desc: string; icon: string }> = {
  'first-block': { name: 'הבלוק הראשון', desc: 'התחילו לבנות על האי', icon: '🧱' },
  'first-craft': { name: 'יוצר ראשון', desc: 'צרו חפץ ראשון', icon: '🧰' },
  'first-night': { name: 'הלילה הראשון', desc: 'גרשו יצור ראשון בלילה', icon: '🌙' },
  'first-boss': { name: 'מנצחי הבוס', desc: 'נצחו בוס ראשון', icon: '🐉' },
  'streak-3': { name: 'שלושה ימים ברצף', desc: 'שיחקו שלושה ימים ברצף', icon: '🔥' },
  'streak-7': { name: 'שבוע ברצף', desc: 'שיחקו שבעה ימים ברצף', icon: '🔥' },
  'streak-30': { name: 'חודש ברצף', desc: 'שיחקו שלושים יום ברצף', icon: '🔥' },
  'words-50': { name: 'חמישים מילים', desc: 'למדו 50 מילים', icon: '📖' },
  'words-200': { name: 'מאתיים מילים', desc: 'למדו 200 מילים', icon: '📚' },
  'words-500': { name: 'חמש מאות מילים', desc: 'למדו 500 מילים', icon: '🎓' },
  'first-diamond': { name: 'היהלום הראשון', desc: 'מצאו יהלום', icon: '💎' },
  'perfect-round': { name: 'סבב מושלם', desc: 'ענו נכון על כל התרגילים בסבב', icon: '⭐' },
  'builder-100': { name: 'בנאי', desc: 'הניחו 100 בלוקים', icon: '🏠' },
  'builder-1000': { name: 'בנאי מומחה', desc: 'הניחו 1000 בלוקים', icon: '🏰' },
  'quest-done': { name: 'עוזר הכפר', desc: 'השלימו משימה של תושב הכפר', icon: '🧑‍🌾' },
  'dictation-master': { name: 'אלוף ההכתבה', desc: 'כתבו משפט שלם בלי טעויות', icon: '✍️' },
  'robot-fixer': { name: 'מתקן הרובוטים', desc: 'תקנו את הרובוט', icon: '🤖' },
  'all-biomes': { name: 'מגלי העולמות', desc: 'פתחו את כל העולמות', icon: '🗺️' },
};

export const ACHIEVEMENT_ORDER: AchievementId[] = Object.keys(ACHIEVEMENTS) as AchievementId[];

export const SCREEN_TITLES: Partial<Record<ScreenId, string>> = {
  crafting: G.crafting.title,
  inventory: G.inventory.title,
  achievements: G.achievements.title,
  skins: G.skins.title,
  share: G.share.title,
  map: G.map.title,
  quest: G.quest.title,
  boss: G.boss.title,
  night: G.night.title,
  recovery: G.recovery.title,
  mining: G.mining.title,
};
