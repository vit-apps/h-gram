/**
 * Strings of the column math game, מכרה העמודות (screens-dev U1).
 * Hebrew only; digits and math signs allowed. The help equation ("7 + 8 = 15") is built from
 * digits and signs, so it needs no string here.
 */
/**
 * "עמודת האחדות", "עמודת עשרות האלפים": the column name in the construct state (ה on the last word).
 * The fallback name ("עמודה 7") already says עמודה and is used as is.
 */
const BLANK_ROW = { top: 'המספר העליון', bottom: 'המספר התחתון' } as const;

const ofColumn = (colName: string): string => {
  const name = String(colName);
  if (name.startsWith('עמודה')) return name;
  const words = name.split(' ');
  words[words.length - 1] = `ה${words[words.length - 1]}`;
  return `עמודת ${words.join(' ')}`;
};

export const MATH_COLUMN = {
  title: 'מכרה העמודות',
  /** aria-label of the whole stack, by operation. */
  stackAria: { add: 'חיבור במאונך', sub: 'חיסור במאונך' },
  /** Place-value names, ones first. */
  colNames: ['אחדות', 'עשרות', 'מאות', 'אלפים', 'עשרות אלפים', 'מאות אלפים'],
  /** Fallback for a column beyond the table above. */
  colFallback: (n: number | string) => `עמודה ${n}`,
  /** A result slot: empty, or holding a digit. */
  cellAria: (colName: string, digit?: number | null) =>
    typeof digit === 'number' ? `${colName}: ${digit}` : `${colName}: ריק`,
  /**
   * Missing digits (add.8, sub.8): the operand a blank belongs to, and the blank itself, empty or holding a digit.
   * The result row is already filled in, so the name says which number the child is completing.
   */
  blankRow: BLANK_ROW,
  blankAria: (row: 'top' | 'bottom', colName: string, digit?: number | null) =>
    `${row === 'bottom' ? BLANK_ROW.bottom : BLANK_ROW.top}, ${colName}: ${typeof digit === 'number' ? digit : 'ספרה חסרה'}`,
  /** The block above a column: a carry in addition, a ten borrowed in subtraction. */
  carryAria: 'המרה',
  /** School term: borrowing is also המרה (a ten from the next column becomes ten ones). */
  borrowAria: 'המרה מהעמודה השכנה',
  /** The 🔦 button of a column. */
  help: 'עזרה',
  helpAria: (colName: string) => `עזרה ב${ofColumn(colName)}`,
  /** The help bubble. */
  bubbleAria: (colName: string) => `הסבר ל${ofColumn(colName)}`,
  /**
   * One short line after a wrong digit that looks like a known slip (math-ladders §7, shortened for
   * the space under the stack). Kind, never says "wrong"; borrowing is המרה too.
   */
  slip: {
    /** Addition: the carry into this column was not added. */
    forgotCarryAdd: 'לא לשכוח להוסיף את ההמרה מהעמודה הקודמת',
    /** Subtraction: this column lent a ten and was not reduced. */
    forgotCarrySub: 'העמודה הזו נתנה המרה, אז נשאר בה אחד פחות',
    /** Missing digit in a subtraction: the column on the right took a ten from this one. */
    forgotCarrySubBlank: 'העמודה הקודמת לקחה המרה מכאן, אז נשאר כאן אחד פחות',
    /** Subtraction: the smaller digit was taken from the larger one. */
    smallerFromLarger: 'מחסרים את הספרה התחתונה מהעליונה. אם העליונה קטנה יותר, עושים המרה',
  },
  /** The golden-pickaxe combo mark (3 clean exercises in a row). */
  comboAria: 'מכוש זהב',
} as const;
