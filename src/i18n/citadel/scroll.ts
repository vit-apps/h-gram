/**
 * Strings of the citadel station scroll (מגילת הסיפור; plan 2026-12-23 §B). Hebrew only, no Latin letters.
 * Plural imperative or infinitive (ADR-0042). Owned by the station's build task; hebrew-expert reviews (HE2).
 *
 * Fiction: an ancient scroll guarded by the ink dragon (דרקון הדיו). Each sentence the child writes unrolls a third of
 * the scroll and shows a block picture; every word that stays wrong after the one fix pass leaves an ink blot on it and
 * costs a heart (the one place in the citadel where hearts are at stake). At most 2 blots win the scroll.
 */

/** "משפט 2 מתוך 3". */
function sentenceOf(n: number, total: number): string {
  return `משפט ${n} מתוך ${total}`;
}

/** "המשפט בן 6 מילים" (the word count is the only hint the child gets before writing). */
function wordsCount(n: number): string {
  return n === 1 ? 'המשפט בן מילה אחת' : `המשפט בן ${n} מילים`;
}

/** The speaker button: how many replays are left. */
function replaysLeft(n: number): string {
  if (n <= 0) return 'אין עוד הקשבות';
  return n === 1 ? 'הקשבה אחת נוספת' : `${n} הקשבות נוספות`;
}

/** The fix pass: which word is open and how many are left to fix. */
function fixLeft(n: number): string {
  return n === 1 ? 'עוד מילה אחת לתקן' : `עוד ${n} מילים לתקן`;
}

/** Heart cost line after a sentence. */
function heartsLost(n: number): string {
  return n === 1 ? 'לב אחד נשבר' : `${n} לבבות נשברו`;
}

/** Ink blots on the picture, for the picture's screen-reader label. */
function pictureLabel(unrolled: number, blots: number): string {
  const part = unrolled === 0 ? 'המגילה עוד סגורה' : unrolled === 3 ? 'המגילה נפתחה כולה' : `${unrolled} מתוך 3 חלקי המגילה נפתחו`;
  if (blots === 0) return part;
  return blots === 1 ? `${part}, עם כתם דיו אחד` : `${part}, עם ${blots} כתמי דיו`;
}

/** The end line when the scroll is won: with how many blots. */
function winBlots(n: number): string {
  return n === 1 ? 'ניצחתם! נשאר רק כתם דיו אחד' : `ניצחתם! נשארו רק ${n} כתמי דיו`;
}

export const CITADEL_SCROLL = {
  title: 'מגילת הסיפור',
  prompt: 'כתבו את הסיפור משפט אחרי משפט',
  dragon: 'דרקון הדיו',
  dragonLabel: 'דרקון הדיו שומר על המגילה',
  sentenceOf,
  wordsCount,
  replaysLeft,
  fixLeft,
  heartsLost,
  pictureLabel,
  winBlots,
  /** Write step. */
  promptWrite: 'הקשיבו וכתבו את המשפט',
  /** Fix step: one try per marked word. */
  promptFix: 'תקנו את המילים המסומנות: ניסיון אחד לכל מילה',
  /** The sentence line, for screen readers. */
  lineLabel: 'מה שכתבתם',
  wordsLabel: 'מילות המשפט',
  emptyLine: 'כתבו כאן',
  /** A word the child left out or that is missing in the fix chips. */
  missingWord: '…',
  wordLabel: (state: 'ok' | 'bad' | 'active' | 'fixed' | 'still-wrong', word: string): string => {
    switch (state) {
      case 'ok': return `מילה נכונה: ${word}`;
      case 'bad': return `מילה מסומנת: ${word}`;
      case 'active': return `מילה לתיקון עכשיו: ${word}`;
      case 'fixed': return `תוקנה: ${word}`;
      default: return `נשארה שגויה, האיות הנכון: ${word}`;
    }
  },
  /** Buttons. */
  hear: 'להקשיב שוב',
  hearAria: 'להקשיב שוב למשפט',
  check: 'לבדוק',
  skipFix: 'להשאיר כך',
  next: 'להמשיך',
  /** The sentence pips. */
  pips: {
    now: 'משפט נוכחי',
    pending: 'משפט שעוד לא היה',
    clean: 'משפט בלי כתמי דיו',
    smudged: 'משפט עם כתמי דיו',
  },
  /** Said when the fuse burns out while writing: what was typed so far is checked. */
  fuseBurnt: 'הפתיל נשרף! בודקים מה שכתבתם',
  /** Right words after the check. */
  allRight: ['מושלם! אין אף כתם!', 'כתבתם בול!', 'איזו כתיבה יפה!', 'המגילה נפתחת!'],
  /** Some words are marked. */
  someMarked: 'כמעט! המילים האדומות מחכות לתיקון',
  /** A fixed word. */
  fixedOk: 'תוקן!',
  shieldSaved: 'המגן הגן עליכם: לא נשבר לב',
  /** After a sentence with blots, before the next one. */
  sentenceBlots: (n: number): string => (n === 1 ? 'כתם אחד על המגילה' : `${n} כתמים על המגילה`),
  /** The end of the fight. */
  win: 'המגילה שלכם! הסיפור נכתב',
  lostByBlots: 'יותר מדי כתמי דיו. דרקון הדיו שומר על המגילה',
  lostByHearts: 'הלבבות נגמרו. דרקון הדיו שומר על המגילה',
} as const;
