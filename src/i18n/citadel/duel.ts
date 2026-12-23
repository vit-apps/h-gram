/**
 * Strings of the citadel station duel (דו־קרב המילים; plan 2026-12-23 §B). Hebrew only, no Latin letters.
 * Plural imperative or infinitive (ADR-0042). Owned by the station's build task; hebrew-expert reviews (HE2).
 *
 * Fiction: a duel ring with the mirror knight (אביר המראה), who looks like the child but in grey. Best of 5: every
 * right word is a hit that knocks him back one block, the 3rd hit knocks him out of the ring. A wrong word costs a
 * lantern (the host's), never a heart.
 */

/** "סיבוב 2 מתוך 5". */
function roundOf(n: number, total: number): string {
  return `סיבוב ${n} מתוך ${total}`;
}

/** The score as it reads on the pips: hits first. */
function score(hits: number, misses: number): string {
  return `${hits} : ${misses}`;
}

export const CITADEL_DUEL = {
  title: 'דו־קרב המילים',
  /** Stone and iron: the child taps a sword. */
  prompt: 'בחרו את המילה שמתאימה למשפט',
  /** Iron: the sentence is not read aloud. */
  promptRead: 'קראו את המשפט ובחרו את המילה שמתאימה',
  /** Diamond: the child types the gap word. */
  promptTyped: 'הקלידו את המילה שמתאימה למשפט',
  /** Iron, a sentence with two gaps: which gap is open now. */
  promptSecond: 'עוד מקום ריק במשפט: בחרו את המילה שמתאימה',
  knight: 'אביר המראה',
  you: 'אתם',
  roundOf,
  score,
  /** The ring, for screen readers. */
  ringLabel: (hits: number, rounds: number): string => `זירת הדו־קרב: ${hits} פגיעות מתוך ${rounds} סיבובים`,
  /** The sentence, with the gap(s). */
  sentenceLabel: 'המשפט',
  gapEmpty: 'מקום ריק',
  gapLabel: (word: string): string => `במקום הריק: ${word}`,
  /** A sword with a word on it. */
  swordLabel: (word: string): string => `חרב: ${word}`,
  hear: 'להקשיב שוב',
  next: 'להמשיך',
  pips: {
    now: 'סיבוב נוכחי',
    pending: 'סיבוב שעוד לא היה',
    hit: 'פגיעה',
    miss: 'החטאה',
  },
  /** Said when a word is right. One is picked per hit, so it never repeats twice in a row. */
  hitLines: ['פגיעה!', 'מדויק!', 'ישר בול!', 'איזו חרב!', 'הוא זז אחורה!'],
  hitStreak: (n: number): string => `${n} פגיעות ברצף!`,
  /** The mirror knight at the 3rd hit. */
  knockout: 'האביר עף מהזירה!',
  /** He is back for the last rounds. */
  knightBack: 'האביר חוזר לזירה: עוד סיבוב!',
  /** A wrong word: what the right spelling was. */
  missLine: (word: string): string => `כמעט! האיות הנכון: ${word}`,
  /** The end of the duel. */
  flawless: '5 : 0! ניצחון מושלם!',
  win: 'ניצחתם בדו־קרב!',
  tie: 'הדו־קרב הסתיים. עוד סיבוב ותנצחו!',
  lanternsOut: 'כל הפנסים כבו. האביר ניצח הפעם',
} as const;
