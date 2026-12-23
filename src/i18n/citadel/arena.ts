/**
 * Strings of the citadel station arena (זירת האיות; plan 2026-12-23 §B). Hebrew only, no Latin letters.
 * Plural imperative or infinitive (ADR-0042). Owned by the station's build task; hebrew-expert reviews (HE2).
 *
 * Counted words follow Hebrew agreement: גל (masculine), מילה (feminine), לפיד (masculine), נקודה (feminine).
 * The arena never shows the word the child has to spell, so no string here carries a bank word.
 */
/** "גל 3". */
function wave(n: number): string {
  return `גל ${n}`;
}

/** The banner of a new wave. */
function waveStart(n: number): string {
  return `גל ${n}! היצורים בדרך`;
}

/** "מילה 2 מתוך 4". */
function wordOf(i: number, n: number): string {
  return `מילה ${i} מתוך ${n}`;
}

/** The personal best at the gate. */
function best(n: number): string {
  return `השיא שלכם: ${n}`;
}

/** "+30": the points of one word, shown above its gate. */
function points(n: number): string {
  return `+${n}`;
}

/** "קומבו ×2": the multiplier on the next word. */
function combo(n: number): string {
  return `קומבו ×${n}`;
}

/** A torch just lit: the child's streak earned a higher multiplier. */
function torchLit(multiplier: number): string {
  return multiplier >= 3 ? 'שני הלפידים בוערים! הניקוד כפול שלוש' : 'הלפיד הראשון נדלק! הניקוד כפול שניים';
}

/** The state of one gate, read to a screen reader. */
function gateLabel(i: number, state: 'waiting' | 'running' | 'knocked' | 'escaped'): string {
  const what = state === 'knocked' ? 'היצור נהדף' : state === 'escaped' ? 'היצור חמק' : state === 'running' ? 'היצור רץ אל הזירה' : 'השער סגור';
  return `שער ${i}: ${what}`;
}

/** "3 מילים נכונות": the correct words so far, for the screen reader of the score bar. */
function scoreAria(score: number, words: number): string {
  const w = words === 1 ? 'מילה נכונה אחת' : `${words} מילים נכונות`;
  return `ניקוד ${score}, ${w}`;
}

const KNOCKED = ['היצור נהדף!', 'בום! בחזרה אל השער!', 'איזו כתיבה מהירה!', 'עוד יצור נעלם!'] as const;

/** The line after a word that was knocked back: by the count of correct words (never at random, so a seed replays the same). */
function knockedLine(n: number): string {
  return KNOCKED[Math.abs(Math.floor(n)) % KNOCKED.length] ?? KNOCKED[0];
}

export const CITADEL_ARENA = {
  title: 'זירת האיות',
  prompt: 'כתבו מהר ונכון',
  /** Shown while the first wave gets ready. */
  intro: 'כל יצור נושא מילה. כתבו אותה נכון, ומהר, כדי להדוף אותו חזרה אל השער!',
  wave,
  waveStart,
  wordOf,
  score: 'ניקוד',
  scoreAria,
  best,
  noBest: 'עוד אין שיא. הניקוד הראשון שלכם קובע אותו!',
  newBest: 'שיא חדש!',
  points,
  combo,
  torchLit,
  torchesAria: 'לפידי הקומבו',
  /** Three correct words in a row light the next torch. */
  streakAria: 'מילים נכונות ברצף',
  torchOut: 'הקומבו התחיל מחדש',
  gatesAria: 'ארבעת השערים',
  gateLabel,
  knockedLine,
  escaped: 'היצור חמק לתוך הזירה',
  timedOut: 'הפתיל נשרף! היצור עבר',
  lastLantern: 'הפנס האחרון כבה. הזירה נסגרת',
  timeUp: 'שלוש הדקות נגמרו! איזו ריצה!',
  /** Shown when the child has too few known words for the arena. */
  empty: 'עוד אין מספיק מילים מוכרות כדי להיכנס לזירה. חזרו לכרות, ואז חזרו לכאן',
  emptyDone: 'הבנתי',
  emptyDoneLabel: 'חזרה אל המצודה',
} as const;
