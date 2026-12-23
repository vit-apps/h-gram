/**
 * Strings of the tower math game, בניית המגדל (screens-dev U3; gameplay §7.3).
 * Hebrew only; digits and math signs allowed. No Latin letters.
 * Never join two numbers with spaces in one string ("7 6"): in an RTL paragraph it renders reversed.
 * The help equation ("7 × 6 + 4 = 46") is built from separate LTR parts in the game, not from these strings.
 */
export const MATH_TOWER = {
  title: 'בניית המגדל',
  /** aria-label of the whole tower. */
  towerAria: 'כפל במאונך: בונים מגדל',

  /** Place-value names, ones first. */
  colNames: ['אחדות', 'עשרות', 'מאות', 'אלפים', 'עשרות אלפים', 'מאות אלפים'],
  /** Fallback for a column beyond the table above. */
  colFallback: (n: number | string): string => `עמודה ${n}`,

  /** Where a cell is: a floor (one per digit of the bottom number) or the roof (the sum of the floors). */
  floorNames: ['קומה ראשונה', 'קומה שנייה'],
  floorFallback: (n: number | string): string => `קומה ${n}`,
  roofName: 'הגג',
  /** A cell: empty, or holding a digit. `where` is a floor name or the roof name. */
  cellAria: (where: string, colName: string, digit?: number | null): string =>
    typeof digit === 'number' ? `${where}, ${colName}: ${digit}` : `${where}, ${colName}: ריק`,

  /** The grey block that holds the place of the zero on the second floor. */
  placeholderAria: 'בלוק אפור שמחזיק את מקום האפס',
  /** A carry block that sits above a brick (the carried digit follows). */
  carryAria: (n: number | string): string => `המרה ${n}`,
  /** An empty place for a carry (guided steps outline it). */
  carrySlotAria: 'מקום להמרה',
  flagAria: 'דגל על הגג',

  /** One line under the tower in the guided step, by what the child is building now. */
  hint: {
    single: 'כפלו כל ספרה של המספר העליון במספר התחתון',
    floorOnes: 'קומה ראשונה: כפלו בספרת האחדות של המספר התחתון',
    floorTens: 'קומה שנייה: כפלו בספרת העשרות. הבלוק האפור שומר את מקום האפס',
    roof: 'הגג: חברו את שתי הקומות',
  },

  /** The 🔦 button and the explanation bubble. */
  help: 'עזרה',
  helpAria: 'עזרה בחישוב',
  bubbleAria: 'הסבר לחישוב',
  /** Help on a cell that only carries the digit down (roof) or holds the carry (last column of a floor). */
  bringDown: 'מורידים את הספרה כמו שהיא',
  carryOnly: 'זו ההמרה מהעמודה הקודמת',

  /**
   * One short line in the foot after a wrong digit that looks like a known slip (math-ladders §7,
   * shortened to fit the foot). Kind, never says "wrong".
   */
  slip: {
    /** A floor or the roof: the carry from the previous column was not added. */
    forgotCarry: 'לא לשכוח להוסיף את ההמרה מהעמודה הקודמת',
    /** The roof: the two floors were added without the shift of the second floor. */
    /** A floor: a 0 digit of the top number was multiplied as if it were 1 (the checker's zero-times). */
    zeroTimes: 'אפס כפול מספר הוא אפס. בעמודה הזאת כותבים רק את ההמרה',
    forgotPlaceholder: 'הקומה השנייה מתחילה אחרי הבלוק האפור. מחברים עמודה עם עמודה',
  },

  /**
   * mul.6: the estimate step (אומדן). Numbers arrive formatted ("56,000"); the sentences never say "wrong": a pick
   * that is not the estimate only shows the estimate.
   */
  estimate: {
    groupAria: 'שלוש אפשרויות לאומדן',
    tileAria: (n: number | string): string => `אומדן: בערך ${n}`,
    /** Guided foot, above the tiles. */
    hint: 'עגלו כל מספר למקום הגבוה ביותר, כפלו, ובחרו את האומדן',
    right: 'אומדן מצוין! עכשיו בונים את המגדל',
    near: (n: number | string): string => `האומדן הקרוב הוא ${n}. עכשיו בונים את המגדל`,
    /** After a correct tower: the product, then the estimate it came close to. */
    close: (product: number | string, est: number | string): string => `${product} קרוב ל־${est} ✔`,
  },

  /** The round summary's skyline of finished towers. */
  miniAria: (floors: number | string): string =>
    Number(floors) === 1 ? 'מגדל בן קומה אחת' : Number(floors) === 2 ? 'מגדל בן שתי קומות' : `מגדל בן ${floors} קומות`,
  skylineAria: (towers: number | string): string =>
    Number(towers) === 1 ? 'קו רקיע: מגדל אחד' : Number(towers) === 2 ? 'קו רקיע: שני מגדלים' : `קו רקיע: ${towers} מגדלים`,
} as const;
