/**
 * Strings of the citadel station forge (נפחיית השורשים; plan 2026-12-23 §B). Hebrew only, no Latin letters.
 * Plural imperative or infinitive (ADR-0042). Owned by the station's build task; hebrew-expert reviews (HE2).
 */

/** "מילה 2 מתוך 4". */
function wordOf(n: number, total: number): string {
  return `מילה ${n} מתוך ${total}`;
}

/** "מדף הגביעים: 3 מתוך 10" (the families the child already shelved). */
function trophies(n: number, total: number): string {
  return `מדף הגביעים: ${n} מתוך ${total}`;
}

/** "אות שורש נעולה: כ". */
function ingotAria(letter: string): string {
  return `אות שורש נעולה: ${letter}`;
}

/** "אות שורש חופשית: כ" (the ingot opened). */
function ingotOpenAria(letter: string): string {
  return `אות שורש פתוחה: ${letter}`;
}

/** "הפריט במדף: מכתב". */
function shelfAria(word: string): string {
  return `על המדף: ${word}`;
}

export const CITADEL_FORGE = {
  title: 'נפחיית השורשים',
  prompt: 'חשלו מילים מאותו שורש',
  /** The instruction line of each step. */
  promptStrike: 'הקישו על שלוש אותיות השורש במילה',
  promptStone: 'הניחו את האותיות החסרות, אותיות השורש כבר נעולות',
  /** A stone word whose letters are all root letters: nothing to place. */
  promptAnvil: 'כל האותיות הן אותיות השורש, הכו בסדן!',
  promptIron: 'כתבו את המילה במקלדת, השורש מעל הסדן',
  promptRoot: 'הקשיבו למילה וכתבו את שלוש אותיות השורש',
  promptDiamond: 'כתבו את המילה במקלדת',
  promptOdd: 'הקישו על המילה שלא שייכת למשפחה',
  /** The label of the root above the anvil. */
  rootLabel: 'השורש',
  rootHidden: 'השורש עוד נסתר',
  wordOf,
  hear: 'שמעו',
  hearLabel: 'השמעת המילה',
  /** The meaning clue's lead-in, read as "מי שכותב". */
  clueLabel: 'הרמז',
  /** A word the child cannot hear (no voice): the text is shown as a hint. */
  noVoice: 'אין קול במכשיר. הנה המילה:',
  ingotAria,
  ingotOpenAria,
  /** The tiles around the ingots, the blank slots and the typed line (aria only). */
  tilesLabel: 'אותיות להרכבה',
  slotLabel: 'מקום לאות',
  typedLabel: 'המילה שכתבתם',
  /** The shelf of the run and the trophy shelf. */
  shelfLabel: 'מדף המשפחה',
  shelfAria,
  trophies,
  /** The odd-one-out cards (diamond). */
  oddLabel: 'מילים לבדיקה',
  /** Feedback lines (aria-live, short). */
  strikeGood: 'המכה נחתה, השורש נפתח!',
  wrongRootLetter: 'האות הזאת לא בשורש',
  wrongRoot: 'זה לא השורש, הקשיבו שוב',
  rootFound: 'מצאתם את השורש!',
  wrongTile: 'האות הזאת לא מתאימה כאן',
  wrongWord: 'לא בדיוק, בדקו את האותיות',
  wordDone: 'המילה עלתה על המדף!',
  oddGood: 'תפסתם את המילה הזרה!',
  oddWrong: 'המילה הזאת דווקא מהמשפחה',
  allDone: 'המשפחה שלמה!',
  trophyWon: 'גביע חדש על מדף הגביעים!',
  /** Shown while no family can be forged (no content). */
  empty: 'אין עדיין משפחות לנפחייה',
} as const;
