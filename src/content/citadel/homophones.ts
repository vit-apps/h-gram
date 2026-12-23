/**
 * Homophone sets (pedagogy §7; gameplay §3.2): the words and the ids of their context sentences (with `choice`).
 * hebrew-expert (plan 2026-12-23 §C, task HE-CIT). Content only; tests in tests/content/citadel.test.ts.
 *
 * Row A reuses the bank's step-A context sentences (s-fire-46…57, task HE-A), so a duel on them records mastery
 * normally. Every other set has its own context sentences (HOMOPHONE_SENTENCES → 's-adv-h-<set>-<n>' in ITEMS).
 * Rules for every context sentence:
 * - no punctuation, so `text.split(' ')[choice.index]` is the answer;
 * - every option is a real word: a set word, with the same prefix letters as the answer (בתור / בטור);
 * - only the answer makes sense in the sentence. A sentence where another option could also be read as correct
 *   (e.g. "עמדנו בטור לגלידה") is not used; that option is left out of `options` or the sentence is rewritten.
 * Sets marked `near` in the comment sound close, not the same (תּוֹר / טוּר): context still decides.
 */
import type { HomophoneSet, SpellTag } from '../../core/types';

/** [slug, text, speak, choice index, options (answer first), tags] */
export type HomophoneRow = [slug: string, text: string, speak: string, index: number, options: string[], tags: SpellTag[]];

const HP = 'homophone' as const;

/** The citadel's own context sentences, by set. */
export const HOMOPHONE_SENTENCES: Readonly<Record<string, readonly HomophoneRow[]>> = {
  // ── A ──
  af: [
    ['af-1', 'לליצן בקרקס יש אף אדום', 'לַלֵּיצָן בַּקִּרְקָס יֵשׁ אַף אָדוֹם', 3, ['אף', 'עף'], [HP, 'alef-ayin', 'prefix']],
    ['af-2', 'העפיפון עף גבוה מעל הגג', 'הָעֲפִיפוֹן עָף גָּבוֹהַּ מֵעַל הַגַּג', 1, ['עף', 'אף'], [HP, 'alef-ayin', 'prefix']],
  ],
  // ── B ──
  ba: [
    ['ba-1', 'אבא בא הביתה בערב', 'אַבָּא בָּא הַבַּיְתָה בָּעֶרֶב', 1, ['בא', 'בה'], [HP, 'he-alef-end', 'alef-ayin']],
    ['ba-2', 'זאת הקופסה ששומרים בה צעצועים', 'זֹאת הַקּוּפְסָה שֶׁשּׁוֹמְרִים בָּהּ צַעֲצוּעִים', 3, ['בה', 'בא'], [HP, 'he-alef-end', 'prefix']],
  ],
  matsa: [
    ['matsa-1', 'בפסח אוכלים מצה עם גבינה', 'בְּפֶסַח אוֹכְלִים מַצָּה עִם גְּבִינָה', 2, ['מצה', 'מצא'], [HP, 'he-alef-end', 'prefix']],
    ['matsa-2', 'הכלב מצא את הכדור בדשא', 'הַכֶּלֶב מָצָא אֶת הַכַּדּוּר בַּדֶּשֶׁא', 1, ['מצא', 'מצה'], [HP, 'he-alef-end', 'prefix']],
  ],
  kala: [
    ['kala-1', 'המשימה הייתה קלה מאוד', 'הַמְּשִׂימָה הָיְיתָה קַלָּה מְאוֹד', 2, ['קלה', 'כלה'], [HP, 'kaf-kuf', 'prefix']],
    ['kala-2', 'דודה שלי הייתה כלה יפה', 'דּוֹדָה שֶׁלִּי הָיְיתָה כַּלָּה יָפָה', 3, ['כלה', 'קלה'], [HP, 'kaf-kuf', 'he-alef-end']],
  ],
  machar: [
    ['machar-1', 'מחר נלך לבקר את סבתא', 'מָחָר נֵלֵךְ לְבַקֵּר אֶת סַבְתָּא', 0, ['מחר', 'מכר'], [HP, 'het-chaf', 'kaf-kuf']],
    ['machar-2', 'השכן מכר לנו את האופניים שלו', 'הַשָּׁכֵן מָכַר לָנוּ אֶת הָאוֹפַנַּיִים שֶׁלּוֹ', 1, ['מכר', 'מחר'], [HP, 'het-chaf', 'prefix']],
  ],
  kara: [
    ['kara-1', 'סבא קרא לנו סיפור לפני השינה', 'סַבָּא קָרָא לָנוּ סִיפּוּר לִפְנֵי הַשֵּׁינָה', 1, ['קרא', 'קרה', 'כרה'], [HP, 'kaf-kuf', 'he-alef-end']],
    // "מה קרא בטיול" could be read as a sentence, so קרא is not offered here.
    ['kara-2', 'סיפרנו לאמא מה קרה בטיול', 'סִיפַּרְנוּ לְאִמָּא מָה קָרָה בַּטִּיּוּל', 3, ['קרה', 'קרע', 'כרה'], [HP, 'he-alef-end', 'alef-ayin']],
    // "אחי קרא את נייר העטיפה" could be read as a sentence, so קרא is not offered here.
    ['kara-3', 'אחי קרע את נייר העטיפה של המתנה', 'אָחִי קָרַע אֶת נְיַיר הָעֲטִיפָה שֶׁל הַמַּתָּנָה', 1, ['קרע', 'קרה'], [HP, 'alef-ayin', 'kaf-kuf']],
    ['kara-4', 'הכורה כרה מנהרה ארוכה בהר', 'הַכּוֹרֶה כָּרָה מִנְהָרָה אֲרוּכָּה בָּהָר', 1, ['כרה', 'קרא', 'קרה'], [HP, 'kaf-kuf', 'he-alef-end']],
  ],
  kore: [
    ['kore-1', 'אבא קורא עיתון בכל בוקר', 'אַבָּא קוֹרֵא עִיתּוֹן בְּכָל בּוֹקֶר', 1, ['קורא', 'כורה'], [HP, 'kaf-kuf', 'he-alef-end']],
    ['kore-2', 'סבא שלי היה כורה פחם', 'סַבָּא שֶׁלִּי הָיָה כּוֹרֶה פֶּחָם', 3, ['כורה', 'קורא'], [HP, 'kaf-kuf', 'he-alef-end']],
    // "תמיד קורא משהו מעניין" could be read as a sentence, so קורא is not offered here.
    ['kore-3', 'בטיול תמיד קורה משהו מעניין', 'בַּטִּיּוּל תָּמִיד קוֹרֶה מַשֶּׁהוּ מְעַנְיֵין', 2, ['קורה', 'כורה'], [HP, 'kaf-kuf', 'prefix']],
  ],
  // near: תּוֹר / טוּר
  tor: [
    ['tor-1', 'הגיע התור שלי לקפוץ', 'הִגִּיעַ הַתּוֹר שֶׁלִּי לִקְפּוֹץ', 1, ['התור', 'הטור'], [HP, 'tet-tav', 'prefix']],
    ['tor-2', 'כתבנו את המספרים בטור', 'כָּתַבְנוּ אֶת הַמִּסְפָּרִים בְּטוּר', 3, ['בטור', 'בתור'], [HP, 'tet-tav', 'prefix']],
  ],
  // ── C ──
  simcha: [
    ['simcha-1', 'הייתה שמחה גדולה במסיבה', 'הָיְיתָה שִׂמְחָה גְּדוֹלָה בַּמְּסִיבָּה', 1, ['שמחה', 'שימחה'], [HP, 'male-haser', 'samech-sin']],
    ['simcha-2', 'המתנה שימחה את כל הילדים', 'הַמַּתָּנָה שִׂימְּחָה אֶת כָּל הַיְּלָדִים', 1, ['שימחה', 'שמחה'], [HP, 'male-haser', 'binyan']],
  ],
  tafach: [
    ['tafach-1', 'הבצק תפח יפה בתנור', 'הַבָּצֵק תָּפַח יָפֶה בַּתַּנּוּר', 1, ['תפח', 'טפח'], [HP, 'tet-tav', 'het-chaf']],
    ['tafach-2', 'המאמן טפח לי על הכתף', 'הַמְּאַמֵּן טָפַח לִי עַל הַכָּתֵף', 1, ['טפח', 'תפח'], [HP, 'tet-tav', 'het-chaf']],
  ],
  taram: [
    ['taram-1', 'סבא תרם ספרים לספרייה של השכונה', 'סַבָּא תָּרַם סְפָרִים לַסִּפְרִייָּה שֶׁל הַשְּׁכוּנָה', 1, ['תרם', 'טרם'], [HP, 'tet-tav', 'final-letters']],
    ['taram-2', 'השמש טרם זרחה כשיצאנו לטיול', 'הַשֶּׁמֶשׁ טֶרֶם זָרְחָה כְּשֶׁיָּצָאנוּ לַטִּיּוּל', 1, ['טרם', 'תרם'], [HP, 'tet-tav', 'final-letters']],
  ],
  taa: [
    ['taa-1', 'הגדי תעה ביער עד שמצא את אמא', 'הַגְּדִי תָּעָה בַּיַּעַר עַד שֶׁמָּצָא אֶת אִמָּא', 1, ['תעה', 'טעה'], [HP, 'tet-tav', 'alef-ayin']],
    ['taa-2', 'אחי טעה בתרגיל ותיקן אותו מיד', 'אָחִי טָעָה בַּתַּרְגִּיל וְתִיקֵּן אוֹתוֹ מִיָּד', 1, ['טעה', 'תעה'], [HP, 'tet-tav', 'alef-ayin']],
  ],
  // near: טַל / תֵּל
  tal: [
    ['tal-1', 'בבוקר הדשא היה רטוב מהטל', 'בַּבּוֹקֶר הַדֶּשֶׁא הָיָה רָטוֹב מֵהַטַּל', 4, ['מהטל', 'מהתל'], [HP, 'tet-tav', 'prefix']],
    ['tal-2', 'טיפסנו על תל עתיק ליד הכפר', 'טִיפַּסְנוּ עַל תֵּל עַתִּיק לְיַד הַכְּפָר', 2, ['תל', 'טל'], [HP, 'tet-tav', 'binyan']],
  ],
  // near: עַל / אֶל
  al: [
    ['al-1', 'הלכנו אל הים ועלינו על סלע', 'הָלַכְנוּ אֶל הַיָּם וְעָלִינוּ עַל סֶלַע', 1, ['אל', 'על'], [HP, 'alef-ayin', 'prefix']],
    ['al-2', 'הכובע שלי מונח על המדף', 'הַכּוֹבַע שֶׁלִּי מוּנָּח עַל הַמַּדָּף', 3, ['על', 'אל'], [HP, 'alef-ayin', 'prefix']],
  ],
  // near: עָלֶה / אֵלֶּה
  ele: [
    ['ele-1', 'אלה הספרים שקיבלתי ליום ההולדת', 'אֵלֶּה הַסְּפָרִים שֶׁקִּיבַּלְתִּי לְיוֹם הַהוּלֶּדֶת', 0, ['אלה', 'עלה'], [HP, 'alef-ayin', 'he-alef-end']],
    ['ele-2', 'עלה ירוק נפל לתוך השלולית', 'עָלֶה יָרוֹק נָפַל לְתוֹךְ הַשְּׁלוּלִית', 0, ['עלה', 'אלה'], [HP, 'alef-ayin', 'he-alef-end']],
  ],
  // context pair (pedagogy §4.5): the future gets the י, the past doesn't
  nipagesh: [
    ['nipagesh-1', 'ניפגש מחר בגינה ליד הבית', 'נִיפָּגֵשׁ מָחָר בַּגִּינָּה לְיַד הַבַּיִת', 0, ['ניפגש', 'נפגש'], [HP, 'binyan', 'male-haser']],
    ['nipagesh-2', 'אתמול הוא נפגש עם חבר מהכיתה', 'אֶתְמוֹל הוּא נִפְגַּשׁ עִם חָבֵר מֵהַכִּיתָּה', 2, ['נפגש', 'ניפגש'], [HP, 'binyan', 'male-haser']],
  ],
};

const own = (set: string): string[] => (HOMOPHONE_SENTENCES[set] ?? []).map(([slug]) => `s-adv-h-${slug}`);

export const HOMOPHONES: readonly HomophoneSet[] = [
  // ── A: the bank's step-A context sentences (fire-step-a.ts) + one new pair ──
  { id: 'h-im', words: ['עם', 'אם'], sentenceIds: ['s-fire-46', 's-fire-47'], step: 'A' },
  { id: 'h-et', words: ['עט', 'את'], sentenceIds: ['s-fire-48', 's-fire-49'], step: 'A' },
  { id: 'h-lo', words: ['לא', 'לו'], sentenceIds: ['s-fire-50', 's-fire-51'], step: 'A' },
  { id: 'h-kol', words: ['כל', 'קול'], sentenceIds: ['s-fire-52', 's-fire-53'], step: 'A' },
  { id: 'h-ken', words: ['כן', 'קן'], sentenceIds: ['s-fire-54', 's-fire-55'], step: 'A' },
  { id: 'h-or', words: ['אור', 'עור'], sentenceIds: ['s-fire-56', 's-fire-57'], step: 'A' },
  { id: 'h-af', words: ['אף', 'עף'], sentenceIds: own('af'), step: 'A' },
  // ── B ──
  { id: 'h-ba', words: ['בא', 'בה'], sentenceIds: own('ba'), step: 'B' },
  { id: 'h-matsa', words: ['מצא', 'מצה'], sentenceIds: own('matsa'), step: 'B' },
  { id: 'h-kala', words: ['קלה', 'כלה'], sentenceIds: own('kala'), step: 'B' },
  { id: 'h-machar', words: ['מחר', 'מכר'], sentenceIds: own('machar'), step: 'B' },
  { id: 'h-kara', words: ['קרא', 'קרה', 'קרע', 'כרה'], sentenceIds: own('kara'), step: 'B' },
  { id: 'h-kore', words: ['קורא', 'כורה', 'קורה'], sentenceIds: own('kore'), step: 'B' },
  { id: 'h-tor', words: ['תור', 'טור'], sentenceIds: own('tor'), step: 'B' },
  // ── C ──
  { id: 'h-simcha', words: ['שמחה', 'שימחה'], sentenceIds: own('simcha'), step: 'C' },
  { id: 'h-tafach', words: ['תפח', 'טפח'], sentenceIds: own('tafach'), step: 'C' },
  { id: 'h-taram', words: ['תרם', 'טרם'], sentenceIds: own('taram'), step: 'C' },
  { id: 'h-taa', words: ['תעה', 'טעה'], sentenceIds: own('taa'), step: 'C' },
  { id: 'h-tal', words: ['טל', 'תל'], sentenceIds: own('tal'), step: 'C' },
  { id: 'h-al', words: ['על', 'אל'], sentenceIds: own('al'), step: 'C' },
  { id: 'h-ele', words: ['עלה', 'אלה'], sentenceIds: own('ele'), step: 'C' },
  { id: 'h-nipagesh', words: ['ניפגש', 'נפגש'], sentenceIds: own('nipagesh'), step: 'C' },
];
