/**
 * Real Hebrew words that a misconception rule can produce by accident (spelling-advanced-pedagogy §1.3, filter 2).
 * A distractor that is a real word is never shown outside the context formats: the child would be told that a word
 * they know is "wrong". Every bank text and every word of a bank sentence is added at runtime (misconceptions.ts);
 * this list holds the real words that are NOT in the bank. No nikud, כתיב מלא. hebrew-expert (task HE-MIS).
 *
 * Grouped by the rule that would produce them, so a reviewer can see why each word is here.
 */
export const REAL_WORDS_EXTRA: readonly string[] = [
  // pedagogy §1.3 (the spec's own list)
  'ספרה', 'דבר', 'הרגש', 'הסבר', 'חכמה', 'מילות', 'ביצות', 'שנות', 'טיל', 'ידי', 'עיני', 'ידו', 'חברו', 'מבית',
  'להגן', 'קנאה',
  // piel-no-yod: the piel past without its י is often a qal word (סיפרה → ספרה "digit", כיבו → כבו "went out")
  'שמח', 'שמחה', 'חלקנו', 'חלקתי', 'חלק', 'כבו', 'כבה', 'גלינו', 'חפשו', 'ספר', 'ספרו', 'ספרנו', 'ספרתי', 'למד',
  'למדה', 'למדו', 'למדנו', 'למדתי', 'שחק', 'דברנו', 'דברו', 'שברנו', 'שבר', 'שברו', 'קבלה', 'גדלה', 'גדלו', 'גדל',
  'שלמה', 'שלמו', 'חזקה', 'חזקו', 'קשרה', 'קשרו', 'ברכה', 'ברכו', 'מלאה', 'מלאו', 'נקה', 'צירה',
  // piel-extra-yod
  'מכיר', 'מגיש', 'מביא', 'מבין', 'מכין', 'מסיר', 'מקים', 'משים', 'מנים',
  // lamed-he-alef: ל"א and ל"ה roots are both real (קרא / קרה, מצא / מצה)
  'קורה', 'קרה', 'קרתה', 'נפלה', 'מצה', 'קנאתי', 'נקרה', 'צמה', 'כיסה', 'ראה', 'רואה', 'יצה', 'מלאתי',
  // nifal-haser: the future without its י is the past (ניפגש → נפגש)
  'נפגש', 'נכנס', 'נשאר', 'נזהר', 'נפתח', 'נשמר', 'נלחם', 'נגמר', 'נרדם', 'אכנס', 'תכנסו', 'נכנסו', 'נפגשו',
  // pual-haser: the pual without its ו is a piel or a noun (תוקן → תקן "standard")
  'תקן', 'צלם', 'סדר', 'בשל', 'קבל', 'כבד', 'שלם', 'מסדר', 'מסדרת', 'מסדרים', 'מסדרות', 'מצלם', 'מתקן',
  'מבשל', 'מכבד', 'משלם', 'מקבל',
  // plural-gender
  'מפתחים', 'מכרים', 'לבנות', 'ערות', 'שמים', 'יונות', 'אבות', 'קולות',
  // plural-stem
  'אישים', 'יומים', 'שניים', 'כליים',
  // vav-single: one ו instead of two can spell another word
  'רוח', 'טוס', 'חוה', 'סודר', 'מצות', 'צוה', 'קוה', 'גוה', 'שוה',
  // yod-double-wrong: one י instead of two can spell another word
  'ציר', 'חיל', 'מטילים', 'שירה', 'מעין', 'טיס', 'צידה', 'הינו', 'חיה', 'חית', 'ביתי',
  // holam-extra-vav
  'שמואל', 'לוא', 'מואב',
  // hiriq-extra-yod
  'שימחה', 'אים', 'מין', 'עיר', 'שיר', 'מיכה', 'דיבר', 'סיפר', 'גינה', 'בינה', 'פינה', 'ליבה', 'חיבר',
  // kubuts-no-vav: the ו is the only thing between two words (סוכר / סכר, מסוכן / מסכן)
  'סכר', 'מסכן', 'אלם', 'בבה', 'עצמה', 'כלה', 'כלם', 'חמה', 'דבים', 'קמה', 'סלם', 'גמה', 'חלה', 'פנה',
  // poss-yod: the dual / plural ending without its silent י
  'אופנים', 'משקפים', 'מגפים', 'ציפורנים', 'עיניך', 'ידיך', 'חברה', 'חבריה', 'מים',
  // smichut-he and split-prefix: single words that are real (the phrase as a whole is the error)
  'הבית', 'הכדור', 'ההר', 'המלך', 'האור', 'הגן', 'היום', 'החוף', 'הארמון',
  // common short words a rule might reach (function words, pronouns)
  'עם', 'אם', 'את', 'אות', 'לו', 'לא', 'כל', 'קול', 'כן', 'קן', 'אל', 'על', 'עד', 'עוד', 'זה', 'זו', 'זאת', 'הוא',
  'היא', 'הם', 'הן', 'אני', 'אנחנו', 'אתה', 'אתם', 'אתן', 'שלי', 'שלך', 'שלו', 'שלה', 'שלנו', 'שלכם', 'שלהם',
  'מי', 'מה', 'איך', 'איפה', 'למה', 'כמה', 'מתי', 'גם', 'רק', 'כבר', 'עכשיו', 'פה', 'שם', 'כאן', 'היה', 'הייתה',
  'לך', 'לכם', 'לנו', 'להם', 'בו', 'בה', 'בי', 'בך', 'אותו', 'אותה', 'אותי', 'איתו', 'איתה', 'איתי', 'עליו',
  'עליה', 'עלי', 'אליו', 'אליה', 'אלי', 'דור', 'בן', 'בת', 'אב', 'גן', 'רד', 'רץ', 'באים', 'באי', 'באה',
];
