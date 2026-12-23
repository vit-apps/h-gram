/**
 * Strings of the rect math game (חוות הגדרות; phase 2, plan 2026-12-23 §B). Hebrew only; digits and the math signs
 * × − + = / : < > are allowed. No Latin letters. Never put a spaced number expression in a string (it renders
 * reversed inside an RTL paragraph): expressions are built in the code and shown in a dir="ltr" box.
 * Every string holds at most one number (a quantity and its unit: "28 מ׳"); a second number goes in a line of its own.
 * Owned by the game's build task; hebrew-expert reviews (HE2).
 *
 * The unit tables are keyed by the unit family and by `${family}-sq` (the key a spec's { term } tile names).
 * Keys are code, never shown; only the values are text.
 */
const UNITS: Readonly<Record<string, string>> = {
  cm: 'ס״מ', 'cm-sq': 'סמ״ר',
  m: 'מ׳', 'm-sq': 'מ״ר',
  mm: 'מ״מ', 'mm-sq': 'ממ״ר',
  km: 'ק״מ', 'km-sq': 'קמ״ר',
};

/** A phrase, a number, its unit (looked up by key; unknown key = no unit) and an optional tail, joined with single spaces. */
function line(head: string, n: number | string, unit: string | number, tail = ''): string {
  return [head, String(n), UNITS[String(unit)] ?? '', tail].filter((p) => p !== '').join(' ');
}

export const MATH_RECT = {
  title: 'חוות הגדרות',
  /** The generic instruction line (levels that ask for both). */
  prompt: 'השטח בפנים, ההיקף בחוץ',
  /** The host's instruction line per kind of question. */
  prompts: {
    area: 'כמה משבצות רצפה יש בתוך הגדר? זה השטח',
    perimeter: 'כמה קטעי גדר יש מסביב לשדה? זה ההיקף',
    sides: 'השלימו את אורכי הצלעות החסרות',
    both: 'השטח בפנים, ההיקף בחוץ',
    'reverse-square': 'קודם מוצאים את הצלע, ואז עונים',
    'reverse-rect': 'קודם מוצאים את הצלע החסרה, ואז עונים',
    times: 'קראו היטב: מה שטח המלבן?',
  },

  /** The shape names (printed in the middle of a pen that is not drawn to scale). */
  shape: { rect: 'מלבן', square: 'ריבוע' },

  /** Unit names: length units, and their square units (the area). Keyed by family and by `${family}-sq`. */
  units: UNITS,

  /** What a number box is called. */
  names: { area: 'שטח', perimeter: 'היקף', side: 'צלע' },
  /** The four sides of the pen, for a screen reader (top, right, bottom, left). */
  sideNames: ['למעלה', 'מימין', 'למטה', 'משמאל'],

  /**
   * The text of a given quantity, one number per line. `unit` is a unit key ('cm', 'cm-sq', …): the Hebrew name is
   * looked up here, so a caller never has to put a unit name next to a number itself.
   */
  given: {
    squarePerimeter: (n: number | string, unit: string | number): string => line('גדר באורך', n, unit, 'סוגרת ריבוע'),
    squareArea: (n: number | string, unit: string | number): string => line('שטח הריבוע הוא', n, unit),
    rectArea: (n: number | string, unit: string | number): string => line('שטח המלבן הוא', n, unit),
    rectPerimeter: (n: number | string, unit: string | number): string => line('היקף המלבן הוא', n, unit),
    oneSide: (n: number | string, unit: string | number): string => line('אחת הצלעות היא', n, unit),
    width: (n: number | string, unit: string | number): string => line('רוחב המלבן', n, unit),
    times: (k: number | string): string => `אורכו גדול פי ${k} מרוחבו`,
  },

  /** The line above the build area: how to start. */
  hintFloor: 'לוחצים על השדה: כל לחיצה מניחה שורת רצפה',
  hintFence: 'לוחצים על השדה: כל לחיצה בונה צלע של גדר',
  /** The build button (the whole pen is the button). */
  buildFloorAria: 'מניחים שורת רצפה בשדה',
  buildFenceAria: 'בונים צלע של גדר סביב השדה',
  /** The pen, for a screen reader. */
  plotAria: (shape: string | number): string => `שדה בצורת ${shape}`,
  /** A side label printed on the pen: "אורך הצלע 8 ס״מ". */
  sideLabelAria: (side: string | number, n: number | string, unit: string | number): string => line(`צלע ${side}:`, n, unit),

  /** A number box: empty or holding digits. */
  boxAria: (name: string | number, value?: string | number | null): string =>
    typeof value === 'string' && value !== '' ? `${name}: ${value}` : `${name}: ריק`,
  /** A box on a side of the pen (rect.3). */
  sideBoxAria: (side: string | number, value?: string | number | null): string =>
    typeof value === 'string' && value !== '' ? `צלע ${side}: ${value}` : `צלע ${side}: ריק`,
  /** A choice tile; `text` is the exercise or unit as shown. */
  choiceAria: (text: string | number): string => `בחירה: ${text}`,
  choicesAria: 'בחירה אחת מתוך כמה',
  /** The quantity chips that appear as the pen fills: "שטח 12 סמ״ר". */
  tagAria: (name: string | number, value: string | number, unit: string | number): string => line(`${name}:`, value, unit),

  /** The animal that hops into a finished pen. */
  animalAria: { sheep: 'כבשה קופצת לתוך הגדר', chicken: 'תרנגולת קופצת לתוך הגדר' },

  /** One line under the pen after the answer. */
  note: {
    right: 'הגדר מוכנה! השטח בפנים וההיקף בחוץ',
    wrong: 'כך נראה השדה: הרצפה בפנים והגדר בחוץ',
  },
} as const;
