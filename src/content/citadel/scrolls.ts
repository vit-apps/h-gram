/**
 * The 12 scrolls (pedagogy §10 paragraphs; gameplay §3.6): 3 sentences each, 4 per tier, sentence ids in ITEMS.
 * hebrew-expert (plan 2026-12-23 §C, task HE-CIT). Content only; tests in tests/content/citadel.test.ts.
 *
 * Each scroll is a tiny first-person ("I" / "we") story, so no line is gendered toward the child.
 * Stone: 15–17 words, everyday words. Iron: 16–19 words, more prefixes, ה-merges and plurals.
 * Diamond: 18–20 words, verb patterns (הִתְפַּעֵל, הִפְעִיל), doubled ו/י, and compounds.
 * `picture` is the art key of the block picture the scroll reveals (art owner: one generated scene per key).
 */
import type { CitadelTier, ScrollDef, SpellTag } from '../../core/types';

/** [text, speak, focus (the trap words), tags] */
export type ScrollRow = [text: string, speak: string, focus: string[], tags: SpellTag[]];

interface ScrollSpec { slug: string; tier: CitadelTier; picture: string; rows: [ScrollRow, ScrollRow, ScrollRow] }

export const SCROLL_SPECS: readonly ScrollSpec[] = [
  // ── stone ──
  { slug: 'sea', tier: 'stone', picture: 'sandcastle', rows: [
    ['ביום שישי נסענו עם המשפחה לים', 'בְּיוֹם שִׁישִּׁי נָסַעְנוּ עִם הַמִּשְׁפָּחָה לַיָּם', ['נסענו', 'לים'], ['prefix-merge', 'homophone', 'samech-sin']],
    ['בנינו ארמון גדול מחול רטוב', 'בָּנִינוּ אַרְמוֹן גָּדוֹל מֵחוֹל רָטוֹב', ['ארמון', 'רטוב'], ['final-letters', 'tet-tav', 'binyan']],
    ['כשהגלים הגיעו צחקנו ורצנו לחוף', 'כְּשֶׁהַגַּלִּים הִגִּיעוּ צָחַקְנוּ וְרַצְנוּ לַחוֹף', ['כשהגלים', 'צחקנו'], ['prefix-merge', 'kaf-kuf', 'final-letters']],
  ] },
  { slug: 'notebook', tier: 'stone', picture: 'notebook', rows: [
    ['בבוקר איבדתי את המחברת שלי', 'בַּבּוֹקֶר אִיבַּדְתִּי אֶת הַמַּחְבֶּרֶת שֶׁלִּי', ['איבדתי', 'המחברת'], ['root', 'binyan', 'het-chaf']],
    ['חיפשתי בכל מקום ולא מצאתי', 'חִיפַּשְׁתִּי בְּכָל מָקוֹם וְלֹא מָצָאתִי', ['חיפשתי', 'מצאתי'], ['binyan', 'homophone', 'male-haser']],
    ['בסוף חבר שלי מצא אותה בכיתה', 'בַּסּוֹף חָבֵר שֶׁלִּי מָצָא אוֹתָהּ בַּכִּיתָּה', ['מצא', 'בכיתה'], ['prefix-merge', 'he-alef-end', 'het-chaf']],
  ] },
  { slug: 'puppy', tier: 'stone', picture: 'puppy', rows: [
    ['השבוע אימצנו כלבה קטנה ומתוקה', 'הַשָּׁבוּעַ אִימַּצְנוּ כַּלְבָּה קְטַנָּה וּמְתוּקָה', ['אימצנו', 'ומתוקה'], ['binyan', 'root', 'kaf-kuf']],
    ['היא אוהבת לשחק עם כדור אדום', 'הִיא אוֹהֶבֶת לְשַׂחֵק עִם כַּדּוּר אָדוֹם', ['לשחק', 'עם'], ['homophone', 'samech-sin', 'kaf-kuf']],
    ['כל ערב אנחנו מטיילים איתה בגינה', 'כָּל עֶרֶב אֲנַחְנוּ מְטַיְּילִים אִיתָּהּ בַּגִּינָּה', ['מטיילים', 'איתה'], ['mater-edge', 'possessive', 'prefix-merge']],
  ] },
  { slug: 'garden', tier: 'stone', picture: 'garden', rows: [
    ['בכיתה שלנו שתלנו עגבניות ומלפפונים', 'בַּכִּיתָּה שֶׁלָּנוּ שָׁתַלְנוּ עַגְבָנִיּוֹת וּמְלָפְפוֹנִים', ['שתלנו', 'עגבניות'], ['prefix-merge', 'tet-tav', 'plural-suffix']],
    ['כל בוקר השקינו את השתילים', 'כָּל בּוֹקֶר הִשְׁקֵינוּ אֶת הַשְּׁתִילִים', ['השקינו', 'השתילים'], ['binyan', 'kaf-kuf', 'tet-tav']],
    ['אחרי חודש קטפנו ירקות טעימים', 'אַחֲרֵי חוֹדֶשׁ קָטַפְנוּ יְרָקוֹת טְעִימִים', ['קטפנו', 'טעימים'], ['root', 'tet-tav', 'kaf-kuf']],
  ] },
  // ── iron ──
  { slug: 'birthday', tier: 'iron', picture: 'cake', rows: [
    ['ביום ההולדת שלי הזמנתי את כל הכיתה', 'בְּיוֹם הַהוּלֶּדֶת שֶׁלִּי הִזְמַנְתִּי אֶת כָּל הַכִּיתָּה', ['ההולדת', 'הזמנתי'], ['smichut', 'binyan', 'tet-tav']],
    ['אמא הכינה עוגת שוקולד ענקית', 'אִמָּא הֵכִינָה עוּגַת שׁוֹקוֹלָד עֲנָקִית', ['הכינה', 'ענקית'], ['binyan', 'alef-ayin', 'kaf-kuf']],
    ['כולם שרו לי והתרגשתי מאוד', 'כּוּלָּם שָׁרוּ לִי וְהִתְרַגַּשְׁתִּי מְאוֹד', ['כולם', 'והתרגשתי'], ['binyan', 'mater-edge', 'prefix']],
  ] },
  { slug: 'football', tier: 'iron', picture: 'football', rows: [
    ['בהפסקה השתתפנו במשחק כדורגל בחצר', 'בַּהַפְסָקָה הִשְׁתַּתַּפְנוּ בְּמִשְׂחַק כַּדּוּרֶגֶל בֶּחָצֵר', ['השתתפנו', 'כדורגל'], ['binyan', 'prefix-merge', 'samech-sin']],
    ['בהתחלה הקבוצה שלנו הפסידה שני שערים', 'בַּהַתְחָלָה הַקְּבוּצָה שֶׁלָּנוּ הִפְסִידָה שְׁנֵי שְׁעָרִים', ['בהתחלה', 'הפסידה'], ['prefix-merge', 'binyan', 'samech-sin']],
    ['התאמצנו מאוד ובסוף הצלחנו לנצח', 'הִתְאַמַּצְנוּ מְאוֹד וּבַסּוֹף הִצְלַחְנוּ לְנַצֵּחַ', ['התאמצנו', 'הצלחנו'], ['binyan', 'alef-ayin', 'het-chaf']],
  ] },
  { slug: 'library', tier: 'iron', picture: 'bookshelf', rows: [
    ['ביום שלישי הלכנו לספרייה של השכונה', 'בְּיוֹם שְׁלִישִׁי הָלַכְנוּ לַסִּפְרִייָּה שֶׁל הַשְּׁכוּנָה', ['לספרייה', 'השכונה'], ['prefix-merge', 'mater-edge', 'samech-sin']],
    ['הספרנית עזרה לנו למצוא ספר על חלל', 'הַסַּפְרָנִית עָזְרָה לָנוּ לִמְצוֹא סֵפֶר עַל חָלָל', ['הספרנית', 'עזרה'], ['root', 'alef-ayin', 'samech-sin']],
    ['קראנו אותו ביחד וחזרנו הביתה מאושרים', 'קָרָאנוּ אוֹתוֹ בְּיַחַד וְחָזַרְנוּ הַבַּיְתָה מְאוּשָּׁרִים', ['קראנו', 'מאושרים'], ['binyan', 'alef-ayin', 'kaf-kuf']],
  ] },
  { slug: 'rain', tier: 'iron', picture: 'umbrella', rows: [
    ['בבוקר ירד גשם חזק על הגג', 'בַּבּוֹקֶר יָרַד גֶּשֶׁם חָזָק עַל הַגַּג', ['גשם', 'חזק'], ['prefix-merge', 'kaf-kuf', 'final-letters']],
    ['לבשנו מעילים ונעלנו מגפיים גבוהים', 'לָבַשְׁנוּ מְעִילִים וְנָעַלְנוּ מַגָּפַיִים גְּבוֹהִים', ['מגפיים', 'ונעלנו'], ['mater-edge', 'double-vav-yod', 'alef-ayin']],
    ['בדרך קפצנו בשלוליות וצחקנו בקול', 'בַּדֶּרֶךְ קָפַצְנוּ בִּשְׁלוּלִיּוֹת וְצָחַקְנוּ בְּקוֹל', ['בדרך', 'בשלוליות', 'וצחקנו'], ['prefix-merge', 'kaf-kuf', 'plural-suffix']],
  ] },
  // ── diamond ──
  { slug: 'play', tier: 'diamond', picture: 'stage', rows: [
    ['לקראת סוף השנה הכנו הצגה לכל ההורים', 'לִקְרַאת סוֹף הַשָּׁנָה הֵכַנּוּ הַצָּגָה לְכָל הַהוֹרִים', ['לקראת', 'הכנו'], ['binyan', 'kaf-kuf', 'final-letters']],
    ['התלבשנו כמו אבירים ודרקונים צבעוניים', 'הִתְלַבַּשְׁנוּ כְּמוֹ אַבִּירִים וּדְרָקוֹנִים צִבְעוֹנִיִּים', ['התלבשנו', 'צבעוניים'], ['binyan', 'double-vav-yod', 'plural-suffix']],
    ['כשהמסך נסגר כל הקהל מחא לנו כפיים', 'כְּשֶׁהַמָּסָךְ נִסְגַּר כָּל הַקָּהָל מָחָא לָנוּ כַּפַּיִים', ['כשהמסך', 'כפיים'], ['binyan', 'prefix', 'double-vav-yod']],
  ] },
  { slug: 'bike', tier: 'diamond', picture: 'bicycle', rows: [
    ['סבא לימד אותי לרכוב על אופניים', 'סַבָּא לִימֵּד אוֹתִי לִרְכּוֹב עַל אוֹפַנַּיִים', ['לימד', 'אופניים'], ['binyan', 'double-vav-yod', 'male-haser']],
    ['בהתחלה נפלתי אבל קמתי ולא התייאשתי', 'בַּהַתְחָלָה נָפַלְתִּי אֲבָל קַמְתִּי וְלֹא הִתְיָיאַשְׁתִּי', ['התייאשתי', 'בהתחלה'], ['binyan', 'mater-edge', 'prefix-merge']],
    ['אחרי שבוע הצלחתי לרכוב לבד עד הגינה', 'אַחֲרֵי שָׁבוּעַ הִצְלַחְתִּי לִרְכּוֹב לְבַד עַד הַגִּינָּה', ['הצלחתי', 'לרכוב'], ['binyan', 'het-chaf', 'male-haser']],
  ] },
  { slug: 'science', tier: 'diamond', picture: 'volcano', rows: [
    ['ביריד המדע הצגנו ניסוי עם הר געש', 'בִּירִיד הַמַּדָּע הִצַּגְנוּ נִיסּוּי עִם הַר גַּעַשׁ', ['ביריד', 'ניסוי'], ['smichut', 'binyan', 'alef-ayin']],
    ['ערבבנו סודה וחומץ בבקבוק קטן', 'עִרְבַּבְנוּ סוֹדָה וְחוֹמֶץ בְּבַקְבּוּק קָטָן', ['ערבבנו', 'וחומץ'], ['binyan', 'final-letters', 'kaf-kuf']],
    ['הקצף עלה למעלה וכל הקהל התלהב', 'הַקֶּצֶף עָלָה לְמַעְלָה וְכָל הַקָּהָל הִתְלַהֵב', ['הקצף', 'התלהב'], ['binyan', 'kaf-kuf', 'homophone']],
  ] },
  { slug: 'grandparents', tier: 'diamond', picture: 'house', rows: [
    ['בחופשה סבא וסבתא הגיעו לבקר אותנו', 'בַּחוּפְשָׁה סַבָּא וְסַבְתָּא הִגִּיעוּ לְבַקֵּר אוֹתָנוּ', ['בחופשה', 'לבקר'], ['mater-edge', 'binyan', 'prefix-merge']],
    ['הם הביאו מתנות וסיפרו סיפורים מצחיקים', 'הֵם הֵבִיאוּ מַתָּנוֹת וְסִיפְּרוּ סִיפּוּרִים מַצְחִיקִים', ['הביאו', 'וסיפרו'], ['binyan', 'root', 'plural-suffix']],
    ['בערב ישבנו כולנו ושיחקנו בקלפים עד מאוחר', 'בָּעֶרֶב יָשַׁבְנוּ כּוּלָּנוּ וְשִׂיחַקְנוּ בִּקְלָפִים עַד מְאוּחָר', ['ושיחקנו', 'בקלפים'], ['binyan', 'prefix-merge', 'samech-sin']],
  ] },
];

export const SCROLLS: readonly ScrollDef[] = SCROLL_SPECS.map(({ slug, tier, picture, rows }) => ({
  id: `sc-${slug}`, tier, picture, sentenceIds: rows.map((_, n) => `s-adv-sc-${slug}-${n + 1}`),
}));
