/**
 * Shared citadel strings (hub, host, lanterns, keys, tiers, chest). Final names (hebrew-expert, HE1).
 * Hebrew only, no Latin letters. Plural imperative or infinitive (ADR-0042).
 *
 * - detective: "בלש השגיאות", not the working name "הבלש המתקן": it says what the child hunts (the mistakes),
 *   and has the same "X of the Y" shape as the other five station names.
 * - lanterns are blown out by a mistake, so the strings say "לאבד פנס" (lose), never "לכבות פנס" (switch off).
 */
import type { CitadelStation, CitadelTier } from '../../core/types';

/** "פנס אחד", "שני פנסים", "3 פנסים" (פנס is masculine). */
function lanternCount(n: number): string {
  if (n === 1) return 'פנס אחד';
  if (n === 2) return 'שני פנסים';
  return `${n} פנסים`;
}

/** The lanterns left in a run: none, one, two, many. */
function lanternsLeft(n: number): string {
  if (n <= 0) return 'כל הפנסים כבו';
  if (n === 1) return 'נשאר פנס אחד';
  return `נשארו ${lanternCount(n)}`;
}

/** "אין מפתחות", "מפתח אחד", "שני מפתחות", "3 מפתחות" (מפתח is masculine). */
function keyCount(n: number): string {
  if (n <= 0) return 'אין מפתחות';
  if (n === 1) return 'מפתח אחד';
  if (n === 2) return 'שני מפתחות';
  return `${n} מפתחות`;
}

export const CITADEL_COMMON = {
  name: 'מצודת האתגרים',
  stations: {
    bridge: 'גשר המשפטים',
    duel: 'דו־קרב המילים',
    detective: 'בלש השגיאות',
    forge: 'נפחיית השורשים',
    arena: 'זירת האיות',
    scroll: 'מגילת הסיפור',
  } satisfies Record<CitadelStation, string>,
  /** Short tier names (chips, the tier picker). */
  tiers: { stone: 'אבן', iron: 'ברזל', diamond: 'יהלום' } satisfies Record<CitadelTier, string>,
  /** "דרגת אבן": the tier in a sentence ("נצחו בדרגת יהלום"). */
  tierNames: { stone: 'דרגת אבן', iron: 'דרגת ברזל', diamond: 'דרגת יהלום' } satisfies Record<CitadelTier, string>,
  lanterns: 'פנסים',
  lantern: 'פנס',
  lanternCount,
  lanternsLeft,
  /** A mistake blows out one lantern. */
  lanternLost: 'פנס אחד כבה',
  key: 'מפתח המצודה',
  keys: 'מפתחות המצודה',
  keyCount,
  /** Earned for each full mining round, at most 3. */
  keyEarned: 'קיבלתם מפתח למצודה!',
  seal: 'חותם זהב',
  dragon: 'דרקון הדיו',
  newStation: 'תחנה חדשה במצודה!',
  /** Shown by the signature stub screens until they are built. */
  soon: 'המצודה בבנייה',
} as const;
