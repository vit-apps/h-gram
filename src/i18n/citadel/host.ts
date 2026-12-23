/**
 * The citadel station host's strings (task U-CITHOST): the leave dialog, the lanterns bar and the run's chest.
 * Hebrew only, no Latin letters. Plural imperative or infinitive (ADR-0042). Station, tier and lantern names live in
 * common.ts; the host reads them from there.
 */

/** "מילה אחת", "שתי מילים", "7 מילים" (מילה is feminine). */
function wordCount(n: number): string {
  if (n === 1) return 'מילה אחת';
  if (n === 2) return 'שתי מילים';
  return `${n} מילים`;
}

export const CITADEL_HOST = {
  /** The back button asks first: the key of the run is already spent. */
  leave: {
    title: 'לצאת מהריצה?',
    body: 'המילים שכבר כתבתם נשמרות, אבל המפתח של הריצה כבר נוצל.',
    stay: 'להמשיך לשחק',
    go: 'לצאת',
  },
  /** The lantern row's label: "נשארו שני פנסים". The count itself is C.lanternsLeft. */
  lanternsAria: 'הפנסים של הריצה',
  /** A short line over the stage when a lantern goes out. */
  lanternOut: 'פנס אחד כבה',
  /** The stage could not be built (a bad link or a station that failed to open). */
  unknownStation: 'התחנה הזאת לא קיימת במצודה',
  /** The chest. */
  chest: {
    title: 'סוף הריצה',
    /** The headline by the stars of the run. */
    headline: {
      3: 'מושלם! אף פנס לא כבה',
      2: 'כמעט מושלם!',
      1: 'סיימתם את הריצה!',
      0: 'הפנסים כבו',
    } as Record<number, string>,
    /** Shown only at 0 stars: a gentle push, never a scolding. */
    retry: 'לא נורא. עוד ריצה, ויש כוכבים!',
    starsAria: (n: number) => (n === 1 ? 'כוכב אחד' : n === 0 ? 'אין כוכבים' : `${n} כוכבים`),
    wordCount,
    words: (n: number) => `${wordCount(n)} נכתבו נכון`,
    score: (n: number) => `הניקוד: ${n}`,
    newBest: 'שיא חדש!',
    skin: (name: string) => `מראה חדש: ${name}`,
    scrollWon: 'המגילה נכתבה!',
    open: 'לפתוח את התיבה',
    opened: 'התיבה נפתחה!',
    toHub: 'חזרה למצודה',
    toWorld: 'חזרה לאי',
    /** The summary's accessible label. */
    aria: 'סיכום הריצה',
  },
} as const;
