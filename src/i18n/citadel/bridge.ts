/**
 * Strings of the citadel station bridge (גשר המשפטים; plan 2026-12-23 §B). Hebrew only, no Latin letters.
 * Plural imperative or infinitive (ADR-0042). Owned by the station's build task; hebrew-expert reviews (HE2).
 */

/** "גשר 2 מתוך 3". */
function bridgeOf(n: number, total: number): string {
  return `גשר ${n} מתוך ${total}`;
}

/** The ה that drops after ב, כ or ל: "אחרי ל האות ה נופלת". */
function heFalls(after: string): string {
  return `אחרי ${after} האות ה נופלת`;
}

export const CITADEL_BRIDGE = {
  title: 'גשר המשפטים',
  /** The instruction line, by tier. */
  prompt: 'בנו את הגשר מהמשפט ששמעתם',
  promptIron: 'הדביקו תחילית למילים החשופות ובנו את הגשר',
  promptDiamond: 'כתבו במקלדת את המילים המסומנות ובנו את הגשר',
  /** The turn of a typed word (diamond). */
  promptTyped: 'עכשיו כתבו את המילה במקלדת',
  /** The turn of a bare block (iron), after it was picked. */
  promptGlue: 'בחרו תחילית והדביקו',
  /** A heard sentence the child cannot hear (no voice): the text is shown as a hint. */
  noVoice: 'אין קול במכשיר. הנה המשפט:',
  hear: 'שמעו שוב',
  hearLabel: 'השמעת המשפט',
  bridgeOf,
  /** The bare block's missing prefix slot. */
  ghost: '?',
  chipsLabel: 'תחיליות',
  glue: 'הדביקו',
  glueLabel: 'הדבקת התחילית למילה',
  /** Feedback lines (aria-live, short). */
  heFalls,
  heFallsRule: 'ה נפלה: אחרי ב, כ או ל היא כבר בפנים',
  wrongBlock: 'זו לא המילה הבאה, הקשיבו שוב',
  wrongPrefix: 'התחילית הזאת לא מתאימה למילה',
  glueMore: 'עוד לא מוכן, חסרה תחילית',
  wrongTyped: 'לא בדיוק, בדקו את האותיות',
  placed: 'יפה!',
  bridgeDone: 'הגשר מוכן, חוצים!',
  allDone: 'חציתם את כל הגשרים!',
  /** Shown while no sentence can be built (the pool is empty). */
  empty: 'אין עדיין משפטים לגשר',
} as const;
