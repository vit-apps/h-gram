/**
 * Strings of the citadel hub (task U-CITHUB; spelling-advanced-gameplay §1–§4): the station tiles, the lock reasons,
 * the tier picker, the suggestion, the keys, the seal count and the start button.
 * Hebrew only, no Latin letters. Plural imperative or infinitive (ADR-0042). Never a spaced number expression in a
 * string (RTL reverses it): counts are written as words, "3 מתוך 9".
 *
 * Station names, tier names, lanterns and the key come from ./common (HE1). This file adds no duplicate of them.
 * It imports nothing from he-game.ts (he-game re-exports this folder), so the biome names arrive as arguments.
 */
import type { CitadelStation, CitadelTier } from '../../core/types';
import { CITADEL_COMMON } from './common';

/** "אין כוכבים", "כוכב אחד", "שני כוכבים", "3 כוכבים" (כוכב is masculine). */
function starCount(n: number): string {
  if (n <= 0) return 'אין כוכבים';
  if (n === 1) return 'כוכב אחד';
  if (n === 2) return 'שני כוכבים';
  return `${n} כוכבים`;
}

/** "אין חותמי זהב", "חותם זהב אחד", "שני חותמי זהב", "5 חותמי זהב". */
function sealCount(n: number): string {
  if (n <= 0) return 'אין עדיין חותמי זהב';
  if (n === 1) return 'חותם זהב אחד';
  if (n === 2) return 'שני חותמי זהב';
  return `${n} חותמי זהב`;
}

/** "המילים שלכם": the thing the fast lane counts. */
const laneNoun = (kind: 'word' | 'sentence', count: number): string =>
  kind === 'sentence' ? `${count} משפטים` : `${count} מילים`;

/** "האבן", "הברזל", "היהלום": the tier with the definite article, for sentences. */
export const CITADEL_HUB_TIER_THE = {
  stone: 'האבן',
  iron: 'הברזל',
  diamond: 'היהלום',
} satisfies Record<CitadelTier, string>;

export const CITADEL_HUB = {
  /**
   * The status panel. No rules paragraphs on screen (review e1p2): the key rule is an icon (pickaxe → key) beside the
   * key slots, and these sentences are its spoken label only.
   */
  keysAria: (n: number): string => CITADEL_COMMON.keyCount(n),
  keyRuleAria: (max: number): string => `כל סיבוב כרייה נותן מפתח אחד, עד ${max} מפתחות`,
  sealCount,
  starsTotal: (n: number, max: number): string => `${n} מתוך ${max} כוכבים`,

  /** A station tile. */
  tileStars: (n: number, max: number): string => `${n} מתוך ${max}`,
  tileFree: 'חינם',
  tileAria: (name: string, lockedText: string | null): string => (lockedText ? `${name}, ${lockedText}` : name),
  /** The one chip on a locked (silhouette) tile: the biome whose boss opens it. The full reason shows on tap. */
  opensAfter: (biome: string): string => `אחרי ${biome}`,

  /** What each station is, in a line (infinitive). */
  blurbs: {
    bridge: 'לבנות גשר ממילים בסדר הנכון ולחבר להן אותיות קידומת',
    duel: 'לבחור את המילה שמתאימה למשפט: המשמעות מחליטה על האיות',
    detective: 'למצוא את הטעויות שהתחבאו בפתק',
    forge: 'לחשל מילים ממשפחה אחת לפי השורש שלהן',
    arena: 'לכתוב מהר ככל האפשר ולשבור שיא',
    scroll: 'להקשיב לסיפור קצר ולכתוב אותו. כאן הלבבות על הכף!',
  } satisfies Record<CitadelStation, string>,

  /** Why a closed station is closed. `biome` is the Hebrew name of the biome whose boss opens it. */
  lockedByStation: (prevStationName: string): string => `קודם לפתוח את ${prevStationName}`,
  lockedByBoss: (biome: string, kind: 'word' | 'sentence', count: number): string =>
    `לפתיחה: להביס את הבוס של ${biome}, או לשלוט ב־${laneNoun(kind, count)}`,
  lockedScroll: (biome: string, stars: number, tier: CitadelTier): string =>
    `לפתיחה: להביס את הבוס של ${biome}, או לקבל ${starCount(stars)} בדרגת ${CITADEL_HUB_TIER_THE[tier]} בכל חמש התחנות`,

  /** The tier picker. */
  tierTitle: 'בחרו דרגה',
  suggested: 'מומלץ',
  tierStarsAria: (tierName: string, n: number): string => `דרגת ${tierName}: ${starCount(n)}`,
  /** Why a tier is closed: "נפתחת אחרי 2 כוכבים בדרגת האבן". */
  tierLocked: (needStars: number, belowTier: CitadelTier): string =>
    `נפתחת אחרי ${starCount(needStars)} בדרגת ${CITADEL_HUB_TIER_THE[belowTier]}`,
  /** The gentle step down after two weak runs: "נסו את דרגת הברזל". */
  tryTier: (tier: CitadelTier): string => `נסו את דרגת ${CITADEL_HUB_TIER_THE[tier]}`,
  tierLockedMark: 'נעולה',

  /** The cost line. */
  freeRun: 'ההרצה הראשונה היום בתחנה הזאת: חינם!',
  costsKey: 'ההרצה עולה מפתח אחד',
  scrollHearts: 'במגילה הלבבות על הכף',

  /** Why Start is disabled (CitadelBlock of core/citadel.ts, plus the island). */
  blocks: {
    locked: 'התחנה עדיין נעולה',
    'no-key': 'נגמרו המפתחות. כל סיבוב כרייה נותן מפתח חדש',
    night: 'המצודה סגורה בלילה. קודם להביס את היצורים',
    'no-hearts': 'אין לבבות. קודם לנוח ולהחזיר לבבות',
    'tier-locked': 'הדרגה הזאת עדיין נעולה',
    'mobs-waiting': 'יש יצורים שמחכים מול המצודה. קודם להביס אותם',
    'scroll-hearts': 'המגילה דורשת לפחות 3 לבבות. קודם לנוח ולהחזיר לבבות',
    'not-word-island': 'המצודה נמצאת באי המילים',
  },

  start: 'יוצאים לדרך',
  startAria: (stationName: string, tierName: string): string => `יוצאים ל${stationName} בדרגת ${tierName}`,
  back: 'חזרה',
  /** The router refused to open the run; the key was returned. */
  startFailed: 'משהו השתבש. המפתח חזר אליכם',
} as const;
