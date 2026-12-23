/**
 * One kind line per phase-2 misconception (math-phase2-pedagogy §7). Final text: hebrew-expert, HE1.
 * A game shows the line of the misconception its live check (ctx.math.checkPart / opsStep / check) reports, at most
 * one line, never the word "wrong". Hebrew only, no Latin letters; never a spaced number expression in a string.
 *
 * Voice: plural imperative or infinitive ("בדקו", "מחסרים"), or "we" when it softens ("חיברנו רק שתיים").
 * Each line names the rule, not the child's error, so it also helps when read aloud.
 * The nudges (want-unit, want-proper, want-precise) live in MATH_OVERLAY.nudge.
 */
import type { Misconception } from '../../core/types';

export const MATH_FEEDBACK: Partial<Record<Misconception, string>> = {
  // column (sign attention) and word problems (one operation flipped)
  'wrong-operation': 'רגע, איזו פעולה צריך כאן? שימו לב לסימן ולשאלה',
  // tower mul.5: 0 × n read as n
  'zero-times': 'אפס כפול כל מספר זה אפס. בעמודה הזאת כותבים רק את ההמרה',
  // compare and order
  'reversed-order': 'כמעט! מסדרים הפוך: מתחילים מהשבר הקטן ביותר',
  'zero-numerator': 'אפס חלקים מכל שלם זה אפס, ולכן השברים שווים',
  // the well: subtraction, mixed numbers, the picture
  'subtracted-denominators': 'מחסרים רק את המונים. המכנה, גודל החלקים, לא משתנה',
  'added-instead': 'כאן מחסרים: המים יוצאים מהבאר',
  'dropped-whole': 'לא לשכוח את השלמים!',
  'swapped-quotient-remainder': 'קודם בודקים כמה שלמים יוצאים, והם נכתבים לפני השבר. מה שנשאר הוא המונה',
  'counted-empty': 'סופרים את החלקים הצבועים, לא את הריקים',
  // rect: area and perimeter
  'area-perimeter-swap': 'השטח בפנים, ההיקף בחוץ: שטח זה אורך כפול רוחב, היקף זה סכום כל הצלעות',
  'half-perimeter': 'למלבן יש ארבע צלעות. חיברנו רק שתיים',
  'doubled-side': 'בריבוע ארבע צלעות שוות: היקף זה צלע כפול 4, ושטח זה צלע כפול צלע',
  'counted-border-squares': 'סופרים את קטעי הגדר, לא את המשבצות שליד הגדר',
  'stopped-at-side': 'מצאנו את הצלע! עכשיו עוד שלב אחד',
  'divided-area-by-4': 'השטח הוא צלע כפול צלע. איזה מספר כפול עצמו נותן את השטח?',
  'times-vs-more': '״גדול פי 3״ זה כפול 3, ו״גדול ב־3״ זה ועוד 3',
  'length-only': 'מצאנו את האורך! עכשיו השטח: אורך כפול רוחב',
  // poly: sides, vertices, diagonals
  'named-by-look': 'השם של מצולע תלוי במספר הצלעות שלו. ספרו אותן!',
  'outside-not-diagonal': 'גם קטע שיוצא מהמצולע הוא אלכסון: הוא מחבר שני קדקודים שאינם סמוכים',
  'side-is-diagonal': 'זו צלע של המצולע, לא אלכסון: הקדקודים שלה סמוכים',
  'not-vertex-is-diagonal': 'אלכסון מחבר שני קדקודים. בדקו את שני הקצוות של הקטע',
  'curve-is-diagonal': 'אלכסון הוא קטע ישר, לא קו מעוקל',
  'drew-side': 'זו צלע: שני הקדקודים האלה סמוכים',
  'missed-outside': 'יש עוד אלכסון, גם אם הוא יוצא מהמצולע',
  'counted-all-others': 'מקדקוד לא מותחים אלכסון לעצמו ולשני השכנים שלו: מספר הקדקודים פחות 3',
  'excluded-one-neighbour': 'מקדקוד לא מותחים אלכסון לעצמו ולשני השכנים שלו: מספר הקדקודים פחות 3',
  'counted-all': 'מקדקוד לא מותחים אלכסון לעצמו ולשני השכנים שלו: מספר הקדקודים פחות 3',
  'subtracted-instead': 'מספר הקדקודים גדול ב־3 ממספר האלכסונים שיוצאים מקדקוד אחד',
  'outside-cannot-split': 'אלכסון שיוצא מהמצולע לא מחלק אותו לשני מצולעים',
  'wrong-split': 'ספרו את הקדקודים של כל חלק. שני הקצוות של האלכסון שייכים לשני החלקים',
  'rectangle-perpendicular': 'האלכסונים שווים באורכם אבל לא מאונכים: זה מלבן. במעוין הם מאונכים זה לזה',
  // ops: order of operations (the math row is LTR, so "משמאל לימין" is right)
  'left-to-right': 'קודם כפל וחילוק, אחר כך חיבור וחיסור',
  'mul-before-div': 'פעולות מאותה דרגה פותרים לפי הסדר, משמאל לימין',
  'ignored-parentheses': 'קודם פותרים את מה שבסוגריים',
  // round
  'wrong-place': 'בדקו לאיזה מקום מעגלים: עשרות, מאות, אלפים או רבבות',
  'truncated': 'הספרה שמימין למקום העיגול היא 5 או יותר? מעגלים למעלה',
  'double-rounding': 'מעגלים תמיד מהמספר המקורי',
  'not-zeroed': 'אחרי העיגול כל הספרות שמימין הופכות לאפס',
  // word problems
  'one-step-only': 'מצאנו חלק מהדרך! מה עוד שואלים?',
  'compared-unit-values': 'קודם מחשבים כמה יש לכל אחד בסך הכול, ורק אז משווים',
  'missed-group': 'יש בסיפור שתי קבוצות. חשבו את שתיהן וחברו',
  // the table row (skip counting)
  'skip-count-slip': 'בשורה הזאת כל צעד מוסיף את אותו מספר',
  added: 'כאן כופלים, לא מחברים',
};

/**
 * Lines with no tag of their own (math-phase2-pedagogy §2.4). U-CMP and U-ORDER may show them; they are not
 * keyed by Misconception so that the phase-1 compare caption for bigger-denominator-bigger stays the only line there.
 */
export const MATH_FEEDBACK_EXTRA = {
  /** The sign form (cmp.7): a reversed sign can't be told apart from a wrong comparison, so the help is generic. */
  signHelp: 'הצד הפתוח של הסימן פונה אל השבר הגדול',
  /** The order game (cmp.8) with unit fractions sorted by growing denominator (bigger-denominator-bigger). */
  orderUnitFractions: 'כשהמונה הוא 1, ככל שהמכנה גדול יותר, החלקים קטנים יותר',
} as const;
