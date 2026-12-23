/**
 * Strings of the citadel station detective (בלש השגיאות; plan 2026-12-23 §B). Hebrew only, no Latin letters.
 * Plural imperative or infinitive (ADR-0042). Owned by the station's build task; hebrew-expert reviews (HE2).
 */

/** "יש כאן טעות אחת", "יש כאן שתי טעויות", "יש כאן 3 טעויות" (טעות is feminine). */
function errorCount(n: number): string {
  if (n === 1) return 'יש כאן טעות אחת';
  if (n === 2) return 'יש כאן שתי טעויות';
  return `יש כאן ${n} טעויות`;
}

/** Stone and iron: "נתפסו 1 מתוך 2" (the count is known). */
function caught(n: number, total: number): string {
  return `נתפסו ${n} מתוך ${total}`;
}

/** Diamond: the count stays hidden, so only what was fixed so far. */
function fixedSoFar(n: number): string {
  if (n <= 0) return 'עוד לא תיקנתם טעויות';
  if (n === 1) return 'תיקנתם טעות אחת';
  if (n === 2) return 'תיקנתם שתי טעויות';
  return `תיקנתם ${n} טעויות`;
}

/** The word's state, read to a screen reader: the word itself plus what was done to it. */
function wordLabel(word: string, state: 'open' | 'caught' | 'cleared' | 'missed' | 'selected'): string {
  if (state === 'caught') return `${word}, תוקנה`;
  if (state === 'cleared') return `${word}, כתובה נכון`;
  if (state === 'missed') return `${word}, פספסתם`;
  if (state === 'selected') return `${word}, נבחרה לתיקון`;
  return word;
}

export const CITADEL_DETECTIVE = {
  title: 'בלש השגיאות',
  /** The note's heading. */
  noteTitle: 'מכתב מהכפר',
  /** The instruction line, by tier (stone and iron show the count, diamond hides it). */
  prompt: 'הקישו על מילה שכתובה לא נכון וכתבו אותה נכון',
  promptDiamond: 'קראו בעיון. כמה טעויות יש? לא אומרים. כשסיימתם, לחצו על "הפתק מתוקן"',
  promptIron: 'הקישו על מילה שכתובה לא נכון. זהירות, מילה מסובכת יכולה להיות כתובה נכון',
  errorCount,
  caught,
  fixedSoFar,
  wordLabel,
  /** Stamps on the note. */
  stampCaught: 'נתפס!',
  stampMissed: 'פספסתם',
  stampHelped: 'התשובה',
  caseClosed: 'התיק נסגר!',
  /** The diamond finish button. */
  done: 'הפתק מתוקן',
  doneLabel: 'סיימתי לתקן את הפתק',
  /** The edit panel. */
  editHeading: 'כתבו את המילה נכון',
  editWas: 'כתוב בפתק:',
  editText: 'המילה שכתבתם',
  editEmpty: '…',
  cancel: 'ביטול',
  cancelLabel: 'ביטול התיקון',
  /** Feedback lines (aria-live, short). */
  hint: 'הקישו על מילה כדי לחקור אותה',
  selected: 'כתבו במקלדת את המילה נכון ולחצו על האישור',
  rightWord: 'המילה הזאת כתובה נכון. בלשים מאשימים בזהירות',
  rightWordTricky: 'מילה מסובכת, אבל היא כתובה נכון',
  wrongFix: 'לא בדיוק, בדקו את האותיות ונסו שוב',
  revealed: 'עדיין לא. הנה הכתיב הנכון',
  caughtLine: 'יפה, תפסתם טעות!',
  allCaught: 'מצאתם את כל הטעויות!',
  missedAtEnd: 'נשארו טעויות בפתק. הנה הן',
  /** The run ended because the lanterns are out: the open errors are shown. */
  lanternsOut: 'הפנסים כבו. הנה הטעויות שנשארו',
  /** Shown while no note can be built (no sentences at all). */
  empty: 'אין עדיין פתק לחקור',
} as const;
