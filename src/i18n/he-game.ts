/**
 * Hebrew strings for the child-facing game screens. Hebrew only (digits are
 * fine). Never put Latin letters here: the no-Latin e2e check scans the DOM.
 */
import type {
  AchievementId, AnyBiomeId, BlockId, CraftId, ExerciseContext, ExerciseType, InventoryId, MaterialId,
  SkinId, SpellMisconception, SpellTag,
} from '../core/types';
import type { BossKind, MobKind, ScreenId } from '../app/contracts';
import { MATH_COMMON } from './math/common';

// math-island string tables (src/i18n/math/*, per-task files)
export * from './math/index';
// citadel string tables (src/i18n/citadel/*, per-task files)
export * from './citadel/index';

export const G = {
  appName: 'אי הבונים',
  tagline: 'כותבים נכון, בונים עולם',

  common: {
    back: 'חזרה',
    continue: 'המשך',
    ok: 'אישור',
    cancel: 'ביטול',
    close: 'סגירה',
    yes: 'כן',
    no: 'לא',
    skip: 'דילוג',
    next: 'הבא',
    done: 'סיום',
    start: 'בואו נתחיל',
    toWorld: 'חזרה לאי',
    locked: 'נעול',
    owned: 'כבר שלכם',
    select: 'בחירה',
    selected: 'נבחר',
  },

  splash: {
    tap: 'לשחק',
    hint: 'לחצו כדי להתחיל',
    streak: (n: number) => `${n} ימים ברצף`,
  },

  onboarding: {
    stepOf: (n: number, total: number) => `שלב ${n} מתוך ${total}`,
    welcomeTitle: 'ברוכים הבאים!',
    welcomeBody: 'כאן כותבים מילים נכון, ובזכותן כורים, בונים ומגינים על האי שלכם!',
    soundTest: 'בדיקת צליל',
    soundHint: 'לחצו על הכפתור. שומעים קול?',
    soundSpeech: 'שלום! ברוכים הבאים למשחק',
    noVoice: 'הטלפון עוד לא יודע לדבר עברית. אפשר לשחק גם ככה! מבוגר יכול להתקין קול בעברית בהגדרות הטלפון.',
    heard: 'שמעתי! בואו נמשיך',
    nameTitle: 'מה השם שלך?',
    nameHint: 'כתבו שם במקלדת שלמטה',
    namePlaceholder: 'השם שלך',
    defaultName: 'בונה',
    skinTitle: 'בחרו דמות',
    tutorialTitle: 'תרגיל ראשון',
    tutorialBody: 'בואו ננסה תרגיל אחד קטן. כאן לא מאבדים כלום!',
    tutorialDone: 'כל הכבוד! עכשיו יוצאים להרפתקה',
    tutorialMiss: 'לא נורא! מתאמנים ומשתפרים. עכשיו יוצאים להרפתקה',
    tutorialReward: 'המילה הראשונה הביאה לכם חומרים!',
    firstGoalNote: 'המשימה הראשונה מחכה לכם באי',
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
    heartsLabel: (n: number) => (n === 1 ? 'לב אחד' : `${n} לבבות`),
    level: (n: number) => `דרגה ${n}`,
    streak: (n: number) => (n === 1 ? 'יום אחד ברצף' : `${n} ימים ברצף`),
    selectBlock: 'בחרו בלוק מהתיק כדי לבנות',
    outOfBlocks: 'נגמרו הבלוקים! לכו לכרות עוד',
    noBreakBottom: 'את רצפת האי לא שוברים!',
    hotbar: 'סרגל בלוקים',
    slot: (n: number) => `משבצת ${n}`,
    needRest: 'הדמות עייפה וצריכה לנוח',
    needRestBtn: 'לתפוח הזהב',
    nightBanner: (mobs: string) => `לילה: ${mobs}`,
    bossAppears: 'בוס הופיע באי!',
    villagerHere: 'תושב הכפר צריך עזרה',
    /** Short labels for the compact chips under the HUD (the long texts above stay as aria-labels). */
    chipNight: (mobs: string) => mobs,
    chipBoss: 'הבוס הופיע',
    chipVillager: 'תושב הכפר',
    chipRest: 'לנוח',
    heartRegen: 'קיבלתם לב בחזרה!',
    placeHint: 'לחצו על בלוק ליד הדמות כדי לבנות',
    noMobsToFight: 'אין יצורים כרגע',
  },

  /** One short suggestion on the island (the goal chip). */
  goal: {
    rest: 'נחים ומחזירים כוח',
    night: (mobs: string) => `מגרשים ${mobs}!`,
    boss: 'הבוס מחכה לכם!',
    craft: (name: string) => `בואו ניצור ${name}!`,
    quest: 'תושב הכפר מחכה לעזרה שלכם',
    collect: (n: number, material: string, recipe: string) =>
      n === 1 ? `צריך עוד ${material} ל${recipe}` : `חסרים ${n} ${material} ל${recipe}`,
    mine: 'בואו לכרות עוד מילים!',
  },

  /** First-steps hint chip on the island (ADR-0043). */
  tutorial: {
    walk: 'לחצו על האי כדי ללכת',
    ring: 'לחצו על בלוק ליד הדמות',
    skipAria: 'דילוג על ההסבר',
  },

  /** The two-button ring that opens next to a block near the figure (ADR-0043). */
  ring: {
    break: 'לשבור',
    place: 'לבנות',
    noBlock: 'בחרו בלוק מהסרגל למטה',
    noRoom: 'אין כאן מקום',
    closeAria: 'סגירה',
  },

  /** The glowing rock: a 3-word round with rare loot (ADR-0043). */
  ore: {
    appeared: 'סלע נוצץ הופיע באי!',
    goal: 'לכו לסלע הנוצץ!',
    roundTitle: 'כורים את הסלע הנוצץ',
    lootOnGround: 'האוצר נפל על האי. לכו לאסוף!',
    stillHere: 'הסלע הנוצץ מחכה לכם. אפשר לנסות שוב',
  },

  mobs: (n: number): string => (n === 1 ? 'יצור אחד' : n === 2 ? 'שני יצורים' : `${n} יצורים`),

  exercise: {
    /** The hear button says "hear" until the word has played once, then "hear again" (ADR-0041). */
    hear: 'שמעו',
    hearAgain: 'שמעו שוב',
    hearWord: 'שמעו את המילה',
    hearWordAgain: 'שמעו את המילה שוב',
    clueTab: 'רמז',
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
    shieldSaved: 'המגן שמר עליכם! הלב נשאר',
    heartLost: 'ירד לב אחד. אפשר להחזיר אותו!',
    heartRecoverAria: 'תפוח זהב מחזיר את הלב',
    noHeartLoss: 'בלי לאבד לבבות',
    reveal: 'הנה התשובה',
    tapTile: 'לחצו על האות המתאימה',
    tapWordToFix: 'לחצו על המילה השגויה',
    fixWord: 'תקנו את המילה',
    typeSentence: 'כתבו את המשפט',
    typeWord: 'כתבו את המילה',
    typeMissing: 'כתבו את המילה החסרה',
    robot: {
      listen: 'הרובוט אומר משפט. הקשיבו ואמרו אחריו!',
      promptListen: 'הקשיבו לרובוט',
      hold: 'לחצו ואמרו אחריי',
      listening: 'אני מקשיב...',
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
      'sound-alike': 'איזו אות מתאימה כאן?',
      'hear-tiles': 'שמעו ובנו את המילה',
      'hear-type': 'שמעו וכתבו את המילה',
      'find-mob': 'איזו מילה כתובה לא נכון? מצאו אותה',
      'missing-word': 'שמעו וכתבו את המילה החסרה',
      dictation: 'שמעו וכתבו את כל המשפט',
      'broken-ai': 'הרובוט טעה! עזרו לו לתקן',
    } satisfies Record<ExerciseType, string>,
    context: {
      mining: 'כרייה',
      crafting: 'יצירה',
      mob: 'קרב ביצור',
      boss: 'קרב בבוס',
      recovery: 'תפוח זהב',
      quest: 'משימה',
      warmup: 'חימום',
    } satisfies Record<ExerciseContext, string>,
    praise: ['מצוין!', 'כל הכבוד!', 'יפה מאוד!', 'וואו!', 'מעולה!', 'אלופים!', 'בול!'],
    gentle: ['כמעט!', 'לא נורא!', 'עוד קצת!', 'זה קורה!'],
    soundAlikeTag: {
      'tet-tav': 'ט או ת',
      'kaf-kuf': 'כ או ק',
      'samech-sin': 'ס או ש',
      'alef-ayin': 'א או ע',
      'het-chaf': 'ח או כ',
      'vav-bet': 'ו או ב',
      'final-letters': 'אות סופית',
      'male-haser': 'ו או י באמצע',
      'he-alef-end': 'ה או א בסוף',
      'double-vav-yod': 'וו או יי',
      prefix: 'אות שימוש',
      'plural-suffix': 'ים או ות',
      basic: 'אות נכונה',
      root: 'אותיות השורש',
      binyan: 'צורת הפועל',
      'prefix-merge': 'ה׳ הידיעה',
      smichut: 'צירוף מילים',
      possessive: 'סיומת שייכות',
      homophone: 'מילים שנשמעות דומה',
      'final-inflect': 'אות סופית או רגילה',
      'mater-edge': 'ו או י: מקרה מיוחד',
    } satisfies Record<SpellTag, string>,
    /**
     * The rule line after the second miss on an item (spelling-advanced-pedagogy §1.4, testid `spell-rule`).
     * One per named misconception. Only correct spellings in the examples, never the mistake; no nikud.
     */
    spellRule: {
      'merge-he': 'אחרי ב, כ או ל, ה׳ הידיעה נבלעת בפנים: לים, בגן',
      'split-prefix': 'ו, ב, כ, ל, מ, ש ו־ה נצמדות למילה, בלי רווח: ובבית',
      'smichut-he': 'בצירוף של שתי מילים, ה׳ הידיעה באה על המילה השנייה: בית הספר',
      'final-mid': 'אות סופית באה רק בסוף המילה. כשהמילה ממשיכה, חוזרים לאות רגילה: עץ, עצים',
      'final-missing': 'בסוף כל מילה כותבים אות סופית, גם כשבאה אחריה עוד מילה: גן חיות',
      'hifil-yod': 'בפעלים כמו הדליק, כשמוסיפים ־תי או ־נו, ה־י׳ נעלמת: הדלקתי, הדלקנו',
      'piel-no-yod': 'בפעלים כמו טיפס ודיבר יש י׳ אחרי האות הראשונה: טיפסנו, דיברתי',
      'piel-extra-yod': 'בהווה של פעלים כמו דיבר וסיפר אין י׳: מדבר, מספרת',
      'lamed-he-alef': 'בודקים איך הפועל נגמר: קרא עם א׳, קנה עם ה׳. קראתי, קנתה',
      'hitpael-unswap': 'כשהשורש מתחיל בס, ש, צ או ז, ה־ת׳ עוברת אחרי האות הזאת: הסתכלתי, הצטערתי',
      'hitpael-unassimilate': 'אחרי צ׳ ה־ת׳ הופכת ל־ט׳, ואחרי ז׳ היא הופכת ל־ד׳: הצטרפו, הזדרזנו',
      'nifal-haser': 'בפעלים כמו להיכנס ולהיפגש יש י׳ אחרי ה־ה׳, וגם בעתיד: תיכנסו',
      'pual-haser': 'בפעלים כמו תוקן יש ו׳ אחרי האות הראשונה: תוקן, תוקנו',
      'plural-gender': 'יש מילים שהרבים שלהן מפתיע: שולחן, שולחנות. נמלה, נמלים',
      'plural-stem': 'ברבים יש מילים שמשתנות מבפנים: בית, בתים. יום, ימים',
      'vav-single': 'באמצע מילה, את הצליל ו כותבים בדרך כלל בשתי ו׳: תקווה, קווים',
      'yod-double-wrong': 'את הצליל י באמצע מילה כותבים בשתי י׳, אבל ליד ו׳ רק באחת: טייל, טיול',
      'holam-extra-vav': 'יש מילים שהצליל או נכתב בהן בלי ו׳: זאת, ראש, לא',
      'hiriq-extra-yod': 'לא כל צליל אי נכתב עם י׳: מכתב, עם, אם',
      'kubuts-no-vav': 'בכתיב מלא, הצליל או כמו בקופסה נכתב תמיד עם ו׳: קופסה, כולם, שולחן',
      'poss-yod': 'בסוף ־יו יש י׳ שלא שומעים, ובסוף ־יים כותבים שתי י׳: חבריו, ידיים',
    } satisfies Record<SpellMisconception, string>,
  },

  mining: {
    title: 'סבב כרייה',
    intro: 'כותבים נכון, כורים בלוקים!',
    round: (i: number, n: number) => `תרגיל ${i} מתוך ${n}`,
    noItems: 'אין תרגילים כרגע. נסו שוב עוד רגע',
    summaryTitle: 'סיכום הסבב',
    perfectTitle: 'סבב מושלם!',
    perfectBody: 'בונוס נדיר ותפוח במתנה!',
    correctCount: (c: number, n: number) => `${c} מתוך ${n} נכונות`,
    xp: (n: number) => `קיבלתם ${n} נקודות ניסיון`,
    again: 'עוד סבב',
    noDrops: 'הפעם לא נפלו חומרים. בסבב הבא ננסה שוב!',
    drops: 'מה אספתם',
    combo: (n: number) => `${n} ברצף! 🔥`,
    perfectBurst: 'מושלם!',
    bossBarAria: (ready: number, needed: number) => `${ready} מתוך ${needed} מילים עד שהבוס מתעורר`,
    bossAwake: 'הבוס מחכה לכם באי!',
  },

  apple: {
    title: 'תפוח זהב',
    body: 'רוצים להחזיר את הלב? כותבים את אותה מילה, הפעם בדרך קלה יותר.',
    accept: 'בואו ננסה',
    decline: 'לא עכשיו',
    won: 'הלב חזר!',
    lost: 'לא נורא, שום דבר לא אבד. ננסה שוב בפעם הבאה',
  },

  recovery: {
    title: 'הדמות צריכה לנוח',
    body: 'נגמרו הלבבות, אבל שום דבר לא נלקח מכם! כותבים מילה אחת קלה, והדמות חוזרת לכוחות.',
    start: 'לתפוח הזהב',
    next: 'מילה נוספת',
    healed: 'הדמות חזרה לכוחות!',
    healedBody: 'אפשר לחזור להרפתקה',
  },

  night: {
    title: 'הלילה יורד',
    body: 'מילים שהתבלבלנו בהן חזרו בתור יצורים. כותבים אותן נכון ומגרשים אותם!',
    fight: 'להילחם',
    mobLabel: (n: number) => `יצור ${n}`,
    defeated: 'הצלחתם! היצור נעלם',
    dayReturns: 'הבוקר חזר!',
    failed: 'היצור עדיין כאן. אפשר לנסות שוב',
    resting: 'צריך לנוח לפני קרב',
    xp: '3 נקודות ניסיון',
    nightFalls: 'ירד לילה על האי!',
    mobNear: 'יצור מתקרב!',
    left: (n: number) => `נשארו ${n}`,
  },

  boss: {
    title: 'הבוס',
    locked: 'הבוס עדיין ישן',
    ready: 'הבוס מחכה לכם!',
    reqWords: (done: number, total: number) => `למדו את המילים של העולם: ${done} מתוך ${total}`,
    reqMobs: 'גרשו את כל היצורים',
    reqHearts: 'לפחות 3 לבבות',
    fight: 'לקרב!',
    round: (i: number, n: number) => `סיבוב ${i} מתוך ${n}`,
    winTitle: 'ניצחתם את הבוס!',
    winUnlocked: (name: string) => `נפתח עולם חדש: ${name}`,
    winSkin: 'קיבלתם דמות חדשה!',
    loseTitle: 'כמעט ניצחתם!',
    loseBody: (c: number, n: number, need: number) => `עניתם נכון על ${c} מתוך ${n}. צריך ${need} כדי לנצח. אפשר לנסות שוב!`,
    retry: 'לנסות שוב',
    needRest: 'הלבבות נגמרו. נחים ואז חוזרים לבוס',
    healthAria: (left: number, max: number) => `לבוס נשארו ${left} מתוך ${max} חיים`,
    hit: ['בום!', 'פגיעה!', 'יפה!', 'עוד אחת!'],
    stomp: 'הבוס רוקע ברגליו!',
    defeated: 'הבוס נפל!',
    /** "עוד N מילים עד שהבוס מתעורר". `feminine` picks מתעוררת. */
    wordsToWake: (n: number, name: string, feminine: boolean): string => {
      const verb = feminine ? 'מתעוררת' : 'מתעורר';
      const more = n === 1 ? 'עוד מילה אחת' : n === 2 ? 'עוד שתי מילים' : `עוד ${n} מילים`;
      return `${more} עד ש${name} ${verb}`;
    },
  },

  quest: {
    title: 'תושב הכפר',
    questTab: 'משימה',
    tradeTab: 'מסחר',
    noQuest: 'תודה! אין לי משימה כרגע. משימות חדשות מגיעות מהרשימות של ההורים',
    ask: (title: string) => `אני צריך עזרה עם הרשימה: ${title}`,
    reward: 'בתמורה תקבלו אזמרגד',
    accept: 'בשמחה!',
    part: (i: number, n: number) => `חלק ${i} מתוך ${n}`,
    partDone: 'החלק הראשון הושלם! ממשיכים?',
    done: 'המשימה הושלמה!',
    doneBody: 'קיבלתם אזמרגד אחד',
    emeralds: (n: number) => `${n} אזמרגדים`,
    tradeTitle: 'אזמרגד אחד תמורת 4 בלוקים',
    tradeSkinTitle: 'דמויות מיוחדות ב-5 אזמרגדים',
    tradeNothing: 'עוד אין לי מה להציע לכם. חזרו אליי אחרי העולם הבא!',
    needEmerald: 'אין מספיק אזמרגדים',
    traded: 'העסקה בוצעה!',
    buy: 'לקנות',
    unlockedSkin: 'דמות חדשה!',
  },

  crafting: {
    title: 'שולחן יצירה',
    hint: 'בחרו מה ליצור, שמעו את שם החפץ וכתבו אותו',
    cost: 'צריך',
    yields: 'מקבלים',
    missing: 'חסרים חומרים',
    success: 'יצרתם!',
    fail: 'לא הפעם. החומרים נשארו אצלכם',
    empty: 'עוד אין מתכונים. צאו לכרות, והם יגיעו!',
    lockedBiome: 'ייפתח בעולם הבא',
    craftAria: 'מתכון',
    nextWorld: (n: number) => `בעולם הבא: ${n}`,
    goalMark: 'המתכון הבא',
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
    wearing: 'בשימוש עכשיו',
    wear: 'ללבוש',
    lockedHint: 'עוד לא נפתחה',
    changed: 'הדמות הוחלפה',
  },

  share: {
    title: 'צילום האי',
    intro: 'המצלמה מסתובבת סביב האי שבניתם ומצלמת סרטון קצר. אחר כך אפשר לשלוח אותו לחברים.',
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

  /** Special events (ADR-0042): treasure map, secret lock, wandering trader. Plural imperative or infinitive only. */
  events: {
    leaveTitle: 'לצאת מהחידה?',
    leaveBody: 'החידה תחכה לכם על האי, אבל תתחיל מההתחלה.',
    leaveStay: 'להמשיך לשחק',
    leaveGo: 'לצאת',
    appeared: 'אירוע מיוחד הופיע!',
    chip: 'אירוע מיוחד מחכה לכם',
    mapFound: 'מצאתם מפת אוצר!',
    names: {
      crossword: 'מפת אוצר',
      'secret-word': 'המנעול הסודי',
      'letter-chest': 'הסוחר הנודד',
    },
    intros: {
      crossword: 'כתבו כל מילה לפי הרמז ופתחו את המפה',
      'secret-word': 'נחשו את המילה הסודית ופתחו את המנעול',
      'letter-chest': 'הסוחר פיזר אותיות. בנו מהן את המילים שהוא מחפש',
    },
    notReady: 'האירוע הזה כבר לא מחכה. אפשר לחזור לאי',
    crossword: {
      title: 'מפת אוצר',
      across: 'מאוזן',
      down: 'מאונך',
      check: 'בדיקה',
      reveal: 'לגלות את המילה',
      solved: 'מצאתם הכול!',
      wrong: 'עוד לא מדויק. הטעויות מסומנות באדום',
      cell: (row: number, col: number) => `שורה ${row}, עמודה ${col}`,
      clue: (n: number, text: string) => `${n}. ${text}`,
      letters: (n: number) => `${n} אותיות`,
      grid: 'לוח המפה',
    },
    secret: {
      title: 'גלו את המילה הסודית',
      finalAtEnd: 'כמעט! בסוף המילה כותבים אות סופית',
      finalInMiddle: 'אות סופית באה רק בסוף המילה',
      triesLeft: (n: number) => (n === 1 ? 'נשאר ניסיון אחד' : `נשארו ${n} ניסיונות`),
      solved: 'המנעול נפתח!',
      unsolved: 'המילה הסודית היא',
      hit: 'במקום הנכון',
      near: 'נמצאת במילה, במקום אחר',
      miss: 'לא נמצאת במילה',
      empty: 'משבצת ריקה',
      row: (n: number) => `ניחוש ${n}`,
      board: 'לוח הניחושים',
    },
    chest: {
      title: 'בנו מילים מהאותיות של הסוחר',
      notTarget: 'מילה יפה! אבל הסוחר מחפש מילים אחרות',
      alreadyFound: 'את המילה הזאת כבר מצאתם',
      help: 'עזרה',
      found: 'מצאתם!',
      left: (n: number) => (n === 1 ? 'נשארה מילה אחת' : `נשארו ${n} מילים`),
      slot: (n: number, len: number) => `מילה ${n}, ${len} אותיות`,
      lettersAria: 'האותיות של הסוחר',
      build: 'המילה שלכם',
      allFound: 'מצאתם הכול!',
    },
    reward: {
      title: 'תיבת אוצר',
      open: 'פתחו את התיבה!',
      opened: 'התיבה נפתחה!',
      clean: 'פתרתם בלי עזרה! הנה אוצר נדיר',
      withHelp: 'המילים שקיבלו עזרה יחזרו אליכם לתרגול',
      xp: (n: number) => (n === 1 ? 'קיבלתם נקודת ניסיון אחת' : `קיבלתם ${n} נקודות ניסיון`),
      toWorld: 'חזרה לאי',
    },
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
  'crafting-table': 'שולחן יצירה',
  ...MATH_COMMON.blockNames,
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

export const BIOME_NAMES: Record<AnyBiomeId, string> = {
  meadow: 'האחו',
  forest: 'היער',
  desert: 'המדבר',
  mountains: 'ההרים',
  caves: 'המערות',
  fire: 'עולם האש',
  ...MATH_COMMON.biomeNames,
};

export const BIOME_BLURB: Record<AnyBiomeId, string> = {
  meadow: 'דשא ירוק ופרחים. כאן מתחילים',
  forest: 'עצים גבוהים וצמר רך',
  desert: 'חול חם וקקטוסים',
  mountains: 'שלג, קרח וברזל',
  caves: 'חושך, זהב ואבנים זוהרות',
  fire: 'לבה ויהלומים',
  ...MATH_COMMON.biomeBlurb,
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
  'citadel-knight': 'אביר המצודה',
  ...MATH_COMMON.skinNames,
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
  'citadel-knight': 'נצחו את דרקון הדיו במגילת הסיפור',
  ...MATH_COMMON.skinHints,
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
  'ink-dragon': 'דרקון הדיו',
  ...MATH_COMMON.bossNames,
};

/** Bosses whose Hebrew name is grammatically feminine (verbs agree: מתעוררת). */
export const BOSS_FEMININE: ReadonlySet<BossKind> = new Set<BossKind>(['sand-worm', ...MATH_COMMON.bossFeminine]);

export const ACHIEVEMENTS: Record<AchievementId, { name: string; desc: string; icon: string }> = {
  'first-block': { name: 'הבלוק הראשון', desc: 'התחילו לבנות על האי', icon: '🧱' },
  'first-craft': { name: 'היצירה הראשונה', desc: 'צרו חפץ ראשון', icon: '🧰' },
  'first-night': { name: 'הלילה הראשון', desc: 'גרשו יצור ראשון בלילה', icon: '🌙' },
  'first-boss': { name: 'ניצחון על בוס', desc: 'נצחו בוס ראשון', icon: '🐉' },
  'streak-3': { name: 'שלושה ימים ברצף', desc: 'שיחקו שלושה ימים ברצף', icon: '🔥' },
  'streak-7': { name: 'שבוע ברצף', desc: 'שיחקו שבעה ימים ברצף', icon: '🔥' },
  'streak-30': { name: 'חודש ברצף', desc: 'שיחקו שלושים יום ברצף', icon: '🔥' },
  'words-50': { name: 'חמישים מילים', desc: 'למדו 50 מילים', icon: '📖' },
  'words-200': { name: 'מאתיים מילים', desc: 'למדו 200 מילים', icon: '📚' },
  'words-500': { name: 'חמש מאות מילים', desc: 'למדו 500 מילים', icon: '🎓' },
  'first-diamond': { name: 'היהלום הראשון', desc: 'מצאו יהלום', icon: '💎' },
  'perfect-round': { name: 'סבב מושלם', desc: 'ענו נכון על כל התרגילים בסבב', icon: '⭐' },
  'builder-100': { name: 'מאה בלוקים', desc: 'הניחו 100 בלוקים', icon: '🏠' },
  'builder-1000': { name: 'אלף בלוקים', desc: 'הניחו 1000 בלוקים', icon: '🏰' },
  'quest-done': { name: 'עזרה לכפר', desc: 'השלימו משימה של תושב הכפר', icon: '🧑‍🌾' },
  'dictation-master': { name: 'הכתבה מושלמת', desc: 'כתבו משפט שלם בלי טעויות', icon: '✍️' },
  'robot-fixer': { name: 'הרובוט תוקן', desc: 'תקנו את הרובוט', icon: '🤖' },
  'all-biomes': { name: 'כל העולמות', desc: 'פתחו את כל העולמות', icon: '🗺️' },
  'math-all-biomes': MATH_COMMON.achievement,
  // phase 2 (final names, hebrew-expert HE1). Row 1 of the table is the free foundation, so "a full row" is row 2..10.
  'table-first-row': { name: 'השורה הראשונה', desc: 'צרו שורה שלמה בלוח הכפל', icon: '🔢' },
  'table-complete': { name: 'חומת הכפל', desc: 'השלימו את כל לוח הכפל', icon: '🏯' },
  'table-gold': { name: 'לוח של זהב', desc: 'הפכו את כל אבני לוח הכפל לזהב', icon: '🌟' },
  'math-island-complete': {
    name: 'כל אי המספרים שלכם',
    desc: `נצחו את הבוס של ${MATH_COMMON.biomeNames.village}`,
    icon: '🏆',
  },
  'citadel-open': { name: 'המצודה נפתחה', desc: 'פתחו את התחנה הראשונה במצודת האתגרים', icon: '🏰' },
  'root-shelf': { name: 'מדף השורשים', desc: 'השלימו 10 משפחות מילים בנפחיית השורשים', icon: '⚒️' },
  'detective-diamond': { name: 'בלש היהלום', desc: 'תקנו פתק בדרגת יהלום בלי לאבד פנס', icon: '🔍' },
  'arena-500': { name: 'חמש מאות בזירה', desc: 'צברו 500 נקודות בזירת האיות', icon: '🏟️' },
  'duel-flawless': { name: 'דו־קרב מושלם', desc: 'נצחו בדו־קרב המילים בלי לאבד פנס', icon: '⚔️' },
  'scroll-master': { name: 'ספריית המגילות', desc: 'השלימו את כל המגילות במצודה', icon: '📜' },
  'gold-seal-25': { name: 'עשרים וחמישה חותמות', desc: 'קבלו חותם זהב על 25 מילים', icon: '🥇' },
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
