# Advanced spelling ladder: pedagogy and content plan (hebrew-expert)

Status: draft, 2026-12-23. Owner: hebrew-expert. Reads with `game-rules-tuning.md` (numbers), `src/core/exercises/*` (current generator/checker) and the game designer's advanced-games spec (the fun wrappers).

The user asked for "more challenging exercises for the spelling". Today the top of the bank is grade 5 ("4th grade+", the fire biome: 121 words, 45 sentences). Its traps are single letters (ט/ת, כ/ק, א/ע, ח/כ, ו/ב, finals, ו/י, ה/א). What it doesn't teach is **why** a word is spelled the way it is. In 4th–6th grade that "why" comes from grammar: the root, the binyan, the prefixes and the suffixes. This spec adds a ladder above grade 5 that teaches those strategies. Every exercise gives a strategy the child can use on words they have never seen.

Design lens (from the brief): fun first, never humiliating. Every new format below is a short tap game. Typing is saved for the top step, as on the existing ladders.

---

## 0. The ladder

| Step | Grade band | Where | What is new |
|---|---|---|---|
| A | 5 (end of 4th grade, existing) | fire biome + new items | prefixes and ה-merge, irregular plurals, basic homophones (עם/אם, עט/את, לא/לו, כל/קול, כן/קן), ו/י edge pairs (טיול/טייל, היה/הייתה), final letters that become regular letters, word families (recognition only) |
| B | **6 (new: "כיתות ה–ו")**, early | the advanced area (game designer decides: new biome or a "deep layer" of the existing ones) | finding the root (tap), sorting families into chests, the past-tense traps of piel and hifil, verbs ending in ה vs. א, ה in compound nouns (בית הספר), inflected prepositions (שלכם, איתך), punctuation `.` `?` `!`, paragraph dictation (3 sentences) |
| C | 6, late | same | hitpael letter swap (הסתכל, הצטער, הזדרז), nifal infinitive and future (להיכנס, ניפגש), pual (תוקן, צולמה), noun possessives (ידיי, עינייך, חבריו), near-homophones, proofreading a paragraph with 3–4 errors, the list comma, quotation marks (stretch) |

Inside a step, items keep the existing per-item mastery ladder (`WORD_LADDER` / `SENTENCE_LADDER`). New formats slot into those ladders (section 2) and don't replace them.

**Gate.** Step B opens when the fire boss is beaten **or** 70% of grade-5 items are learned, the same "biome or mastery" rule as the math fact groups. That way a strong 4th grader isn't held back.

---

## 1. Global rules (apply to every section)

### 1.1 Spelling and answer key
- `text` is כתיב מלא per the Academy rules, without nikud. `variants` lists only spellings that are really in common accepted use: `אמא`/`אימא`, and `תוכנית` with variant `תכנית` (the Academy's full spelling is תוכנית, but תכנית is still printed widely, so a child who writes it must not be marked wrong).
- `speak` carries full nikud for every new item, including the mappiq (לָהּ, אוֹתָהּ, בֵּיתָהּ). It also carries the shin/sin dot and the dagesh where it changes the sound (מִשְׂחָק, שִׂמְחָה). The nikud is never displayed.
- Final letters are strict, as today. In typed answers, punctuation is ignored, as today (`normalizeSentence`). Only the punctuation format (§12) grades punctuation.

### 1.2 Exclusion list (words the bank never uses)
These are words where the accepted spelling is disputed, or where the Academy rule is little known and a parent or teacher would mark the "right" answer wrong. When I'm unsure, I choose a different word.
- `הכול`/`הכל` (the Academy writes הכול, most people write הכל), `ייכנס`/`יכנס` (the Academy writes ייכנס). Use first-person and plural future forms instead: איכנס, ניפגש, תיכנסו.
- **Any word starting with ו that takes a prefix** (והורד, לוורד, הווילון). The doubling rule there confuses adults too.
- Nifal infinitives with tsere (להירדם, להיאבק). Only hiriq + dagesh forms are used: להיכנס, להישאר, להיפגש, להיזהר, להיפתח.
- `בריכה`, `שיער`: tsere spelled with י is a word-by-word exception, so these stay out of the trap drills.
- Proper names, abbreviations, geresh and gershayim, as today.

### 1.3 Misconception distractors (replaces random misspelling at step B/C)
Every distractor comes from a **named misconception rule** (`MISCONCEPTIONS` in `src/content/misconceptions.ts`, my file). A random letter swap is not used. Each rule is a pure function `(word, item) → string | null`, and each one models a real error that children make. Rules:

| id | rule | example |
|---|---|---|
| `merge-he` | write ה after ב/כ/ל instead of merging it | לים → להים, בגן → בהגן |
| `split-prefix` | put a space after a prefix | ובבית → ו בבית |
| `smichut-he` | put ה on the first noun of a compound | בית הספר → הבית ספר |
| `final-mid` | keep a final letter before a suffix | עצים → עץים, ארצנו → ארץנו |
| `final-missing` | use a regular letter at the end of the first word of a compound | גן חיות → גנ חיות |
| `hifil-yod` | keep the hifil י before ־תי/־נו | הדלקתי → הדליקתי |
| `piel-no-yod` | drop the י of the piel past | טיפסנו → טפסנו |
| `piel-extra-yod` | add a piel י in the present | מדבר → מדיבר |
| `lamed-he-alef` | spell a verb ending in א like one ending in ה, and the other way round | קראתי → קריתי, קנתה → קנאתה, קראה → קרתה |
| `hitpael-unswap` | undo the hitpael letter swap | הסתכלתי → התסכלתי, הצטערתי → התצערתי |
| `hitpael-unassimilate` | write ת where it became ט or ד | הצטרפו → הצתרפו, הזדרזנו → הזתרזנו |
| `nifal-haser` | drop the י of the nifal infinitive or future | להיכנס → להכנס |
| `pual-haser` | drop the ו of the pual | תוקנו → תקנו |
| `plural-gender` | use the "expected" ending for the noun's gender | שולחנות → שולחנים, נמלים → נמלות |
| `plural-stem` | keep the singular stem | בתים → ביתים, עפרונות → עיפרונות |
| `vav-single` | write a single ו for a doubled consonant ו | תקווה → תקוה, קווים → קוים |
| `yod-double-wrong` | double a י next to ו, or fail to double it | טיול → טייול, טייל → טיל (context only, see below) |
| `holam-extra-vav` | add ו to the holam exceptions | זאת → זואת, ראש → רואש |
| `hiriq-extra-yod` | add י in a closed syllable or a short function word | מכתב → מיכתב, עם → עים |
| `kubuts-no-vav` | drop the ו for a qubuts or qamatz qatan | קופסה → קפסה, אוזניים → אזניים |
| `poss-yod` | drop the silent י of a plural suffix | חבריו → חברו (context only), ידיים → ידים |

**Validity filter** (tests enforce it on the whole bank):
1. A distractor never equals `text` or any `variant` (as `matchesItem` checks today).
2. A distractor is **not a real word** (`REAL_WORDS` = every bank text, plus an explicit list in the same file: ספרה, דבר, הרגש, הסבר, חכמה, מילות, ביצות, שנות, טיל, ידי, עיני, ידו, חברו, מבית, להגן, קנאה…). The only exception is the **context formats** (homophones, the in-sentence possessives in §6, the `שמחה`/`שימחה` pair). There, a real word in the wrong place is exactly the error being trained.
3. A distractor sounds like the answer. A rule only fires where the change keeps the pronunciation (or is the known mispronunciation, as in קריתי).
4. One misconception per distractor, so the feedback can name it.

### 1.4 Feedback
Each misconception id maps to one short, kid-facing rule in `src/i18n/he.ts` (the copy is mine to write, the wiring belongs to the UI owner). Examples: "ב, כ ו־ל בולעות את ה׳ הידיעה: לַיָּם", "בעבר של 'אני' ההִפעיל מאבד את ה־י׳: הדלקתי". The feedback is shown after the second miss on an item, never after the first. A first miss stays a quick "almost", as today.

---

## 2. Contract changes needed (lead: `src/core/types.ts`, ADR)

1. `Grade = 2 | 3 | 4 | 5 | 6`: 6 = "כיתות ה–ו". Drops: tier = `(grade − 2) + …`, so grade 6 reaches diamonds one level sooner. That is fine at this difficulty.
2. New `SpellTag`s: `root`, `binyan`, `prefix-merge`, `smichut`, `possessive`, `homophone`, `final-inflect`, `mater-edge`, `punctuation`. `prefix` and `plural-suffix` stay. They become traps for `sound-alike` once `trapSpot` handles them: `prefix` blanks the prefix block (options: with ה / without ה), and `plural-suffix` blanks the ending as one tile, ים or ות.
3. `WordItem.root?: string` (three regular-form letters, `'כתב'`) and `WordItem.family?: string` (family id, e.g. `'f-ktv'`).
4. `SentenceItem.choice?: { index: number; options: string[] }`. It marks a homophone or context slot whose options are all real words; see §7.
5. `SentenceItem.punct?: { after: number; mark: '.' | '?' | '!' | ',' | ':' | '"' }[]`, see §12.
6. `ParagraphItem { kind: 'paragraph'; sentences: string[] /* SentenceItem ids */; }`, see §10–11.
7. New `ExerciseType`s (the game designer names and skins them):
   - `root-tap`: tap the 3 root letters (word ladder, after `scramble`)
   - `family-sort`: sort 6–8 word tiles into 2 chests by root (a round-level mini-game, not on an item ladder)
   - `glue`: stack prefix blocks onto a word block (word ladder for `prefix`/`prefix-merge` items, replacing `scramble`)
   - `choose-in-context`: a sentence with one slot and 2–3 real-word options (sentence ladder step 1 for `choice` items, before `find-mob`)
   - `punctuate`: choose a mark for a highlighted slot
   - `proofread`: tap the wrong words in a paragraph, then fix each one
   - `paragraph-dictation`: 3 dictations in a row with one reward

---

## 3. Roots and word families (שורש, משפחת מילים)

**Why.** The root is the strongest strategy in Hebrew spelling. A child who knows that מכתב comes from כ־ת־ב never writes it with ט or ק. Step A shows families. Step B asks the child to find roots and sort words into families.

### Formats
| Format | Step | What the child does | Check |
|---|---|---|---|
| "משפחה עוזרת" (`sound-alike` with an anchor) | A | A known family member is shown fully ("כתב"), and the new member has the trap letter blanked (מִ_תָּב). Options: the letters of the confusable pair. | the exact letter; finals as today |
| `root-tap` | B | The word is shown as tiles; tap 3 tiles. Prefix letters and pattern letters glow grey after a miss. | the set of tapped indices equals the indices of `root` (order doesn't matter). Only words where every root letter appears exactly once are used. |
| `family-sort` | B | 6–8 tiles, 2 chests labelled with the root letters (כ־ת־ב / ק־ט־נ). Both roots **sound the same** and are spelled differently. | per tile: a correct chest = correct for that item, a wrong one = a miss for that item. A fully sorted round also earns a bonus. |
| `hear-type` with the root shown | B | Hear the word and type it; the root letters are shown above as a clue. | as `hear-type` |

### Content (new or reused; ✓ = already in the bank somewhere, otherwise new grade 5/6 items)
Families (root → members, with `speak`):
- כ־ת־ב: כתב כָּתַב · מכתב מִכְתָּב · כתובת כְּתוֹבֶת · כתיבה כְּתִיבָה · התכתבנו הִתְכַּתַּבְנוּ
- ק־ט־נ: קטן קָטָן · קטנה קְטַנָּה · קטנים קְטַנִּים · קטנטן קְטַנְטַן
- ח־ב־ר: חבר חָבֵר · חברות חֲבֵרוּת · מחברת מַחְבֶּרֶת · התחברנו הִתְחַבַּרְנוּ · חיבור חִיבּוּר
- ט־ע־מ: טעים טָעִים · טעם טַעַם · טעימה טְעִימָה · מטעמים מַטְעַמִּים
- ת־א־מ: תאום תְּאוֹם · תאומים תְּאוֹמִים · מתאים מַתְאִים · התאמה הַתְאָמָה
- ע־ב־ד: עבודה עֲבוֹדָה · עובד עוֹבֵד · עבדנו עָבַדְנוּ
- א־ב־ד: אבד אָבַד · איבדתי אִיבַּדְתִּי · לאיבוד לְאִיבּוּד
- ע־ז־ר: עזרה עֶזְרָה · עוזר עוֹזֵר · עזרנו עָזַרְנוּ · עוזרת עוֹזֶרֶת
- ש־א־ל: שאלה שְׁאֵלָה · שואל שׁוֹאֵל · שאלתי שָׁאַלְתִּי · שאלון שְׁאֵלוֹן
- ק־ר־א: קריאה קְרִיאָה · קורא קוֹרֵא · קראתי קָרָאתִי
- צ־ח־ק: צחוק צְחוֹק · מצחיק מַצְחִיק · צחקנו צָחַקְנוּ · צוחקת צוֹחֶקֶת
- ב־ט־ח: בטוח בָּטוּחַ · בטיחות בְּטִיחוּת · הבטחה הַבְטָחָה · הבטחתי הִבְטַחְתִּי
- ת־ק־נ: תיקון תִּיקּוּן · תיקנתי תִּיקַּנְתִּי · מתקן מִתְקָן · מתוקן מְתוּקָּן
- ס־פ־ר: ספר סֵפֶר · סיפור סִיפּוּר · ספרייה סִפְרִיָּיה · מספר מִסְפָּר
- ח־ש־ב: חשבון חֶשְׁבּוֹן · מחשב מַחְשֵׁב · חשבתי חָשַׁבְתִּי · מחשבה מַחְשָׁבָה
- כ־ע־ס: כעס כַּעַס · כועס כּוֹעֵס · כעסנו כָּעַסְנוּ

Sorting pairs (same sound, different letters): **כ־ת־ב / ק־ט־נ**, **ט־ע־מ / ת־א־מ**, **ע־ב־ד / א־ב־ד**.

`root-tap` words (each root letter appears once): מכתב מִכְתָּב (כתב) · מחברת מַחְבֶּרֶת (חבר) · תלמיד תַּלְמִיד (למד) · מחשב מַחְשֵׁב (חשב) · מגדל מִגְדָּל (גדל) · מטבח מִטְבָּח (טבח) · מקלחת מִקְלַחַת (קלח) · מברשת מִבְרֶשֶׁת (ברש) · מפתח מַפְתֵּחַ (פתח) · מגרש מִגְרָשׁ (גרש) · משחק מִשְׂחָק (שחק) · מסגרת מִסְגֶּרֶת (סגר) · התלבשנו הִתְלַבַּשְׁנוּ (לבש) · תזמורת תִּזְמוֹרֶת (זמר).

New items: about 55 family words (about 15 of them already in the bank) and 14 root-tap words. Hints follow the bank style and never contain the word or its root: כתובת = "לאן שולחים את המכתב".

Distractors: the pair's letter (ט/ת, כ/ק, א/ע, ח/כ) taken from the sorting-pair root, so the child has to use the family to decide. For `root-tap`, the common wrong tap is the prefix מ or ת. After a miss it glows grey, with the feedback "מ׳ בהתחלה היא לא מהשורש".

---

## 4. Binyanim and verb forms (step B: piel, hifil, verbs ending in ה/א; step C: hitpael, nifal, pual)

No grammar terms appear on screen. The child sees "פעולה" and patterns, never "בניין פיעל". Each trap is a **contrast pair** inside one round, so the rule is felt rather than told.

### 4.1 Piel: י in the past, none in the present (B)
Pairs: דיבר דִּיבֵּר / מדבר מְדַבֵּר · סיפרה סִיפְּרָה / מספרת מְסַפֶּרֶת · טיפסנו טִיפַּסְנוּ / מטפסים מְטַפְּסִים · שיחקתי שִׂיחַקְתִּי / משחקת מְשַׂחֶקֶת · ניצחנו נִיצַּחְנוּ / מנצח מְנַצֵּחַ · קיבלתי קִיבַּלְתִּי / מקבל מְקַבֵּל · חיכינו חִיכִּינוּ / מחכה מְחַכֶּה · ביקרנו בִּיקַּרְנוּ / מבקרים מְבַקְּרִים · ציירתי צִיַּירְתִּי / מצייר מְצַיֵּיר.
Misconceptions: `piel-no-yod` (טפסנו, קבלתי, בקרנו), `piel-extra-yod` (מדיבר, מסיפרת). Note: דבר and ספרה are real words, so they are never used as context-free distractors.

### 4.2 Hifil: the י disappears in "I/we" past (B)
הדליק הִדְלִיק / הדלקתי הִדְלַקְתִּי · הזמין הִזְמִין / הזמנתי הִזְמַנְתִּי · הפסיק הִפְסִיק / הפסקנו הִפְסַקְנוּ · הרגיש הִרְגִּישׁ / הרגשתי הִרְגַּשְׁתִּי · הצליח הִצְלִיחַ / הצלחנו הִצְלַחְנוּ · הסביר הִסְבִּיר / הסברתי הִסְבַּרְתִּי · הכין הֵכִין / הכנתי הֵכַנְתִּי.
Misconception: `hifil-yod` (הדליקתי, הצליחנו, הזמינתי).

### 4.3 Verbs ending in ה vs. א (B)
ה־verbs: קניתי קָנִיתִי · בנינו בָּנִינוּ · ראיתי רָאִיתִי · שתיתי שָׁתִיתִי · עשינו עָשִׂינוּ · רצינו רָצִינוּ · הייתי הָיִיתִי · קנתה קָנְתָה · ראתה רָאֲתָה.
א־verbs: קראתי קָרָאתִי · מצאנו מָצָאנוּ · יצאתי יָצָאתִי · הבאתי הֵבֵאתִי · קראה קָרְאָה · מצאה מָצְאָה.
Misconception `lamed-he-alef`: קריתי (the spoken error itself), מצינו, קרתה, ראאתי.

### 4.4 Hitpael (C)
Basic: התלבשתי הִתְלַבַּשְׁתִּי · התרחצנו הִתְרַחַצְנוּ · התחבאנו הִתְחַבֵּאנוּ · התקלחתי הִתְקַלַּחְתִּי.
Letter swap (ס/ש/צ/ז come before the ת): הסתכלתי הִסְתַּכַּלְתִּי · השתמשנו הִשְׁתַּמַּשְׁנוּ · השתתפתי הִשְׁתַּתַּפְתִּי · הסתתרנו הִסְתַּתַּרְנוּ · להסתדר לְהִסְתַּדֵּר · הצטערתי הִצְטַעַרְתִּי · הצטרפו הִצְטָרְפוּ · הצטיינות הִצְטַיְּינוּת · הזדרזנו הִזְדָּרַזְנוּ · הזדמנות הִזְדַּמְּנוּת.
Misconceptions: `hitpael-unswap` (התסכלתי, התשמשנו, התצערתי), `hitpael-unassimilate` (הצתערתי, הזתרזנו).
Best format: `glue`-style blocks "ה + ת + ס־כ־ל", where the child has to swap the ת and the ס. That is a satisfying puzzle, not a rule to memorise.

### 4.5 Nifal (C)
להיכנס לְהִיכָּנֵס · להישאר לְהִישָּׁאֵר · להיפגש לְהִיפָּגֵשׁ · להיזהר לְהִיזָּהֵר · להיפתח לְהִיפָּתַח · איכנס אִיכָּנֵס · תיכנסו תִּיכָּנְסוּ · ניפגש נִיפָּגֵשׁ (future) / נפגשנו נִפְגַּשְׁנוּ (past).
Misconception `nifal-haser` (להכנס, להשאר, נפגש מחר). The pair ניפגש מחר / נפגשנו אתמול is used in `choose-in-context`.

### 4.6 Pual (C, few items)
תוקנו תּוּקְּנוּ · צולמה צוּלְּמָה · קושטה קוּשְּׁטָה. Misconception `pual-haser` (תקנו, צלמה).

### Sentences (with `speak`, 3–8 words, positive)
- סבא תיקן את האופניים שלי · סַבָּא תִּיקֵּן אֶת הָאוֹפַנַּיִים שֶׁלִּי
- הכיתה קושטה בבלונים לחג · הַכִּיתָּה קוּשְּׁטָה בְּבָלוֹנִים לַחַג
- התמונה הזאת צולמה בטיול · הַתְּמוּנָה הַזֹּאת צוּלְּמָה בַּטִּיּוּל
- הסתכלתי על הכוכבים בלילה · הִסְתַּכַּלְתִּי עַל הַכּוֹכָבִים בַּלַּיְלָה
- הצטרפנו לחוג ציור חדש · הִצְטָרַפְנוּ לְחוּג צִיּוּר חָדָשׁ
- הזדרזנו כדי להגיע בזמן · הִזְדָּרַזְנוּ כְּדֵי לְהַגִּיעַ בַּזְּמַן
- ניפגש מחר בגינה ליד הבית · נִיפָּגֵשׁ מָחָר בַּגִּינָּה לְיַד הַבַּיִת
- אפשר להיכנס לכיתה עכשיו · אֶפְשָׁר לְהִיכָּנֵס לַכִּיתָּה עַכְשָׁיו
- הדלקתי את האור בחדר · הִדְלַקְתִּי אֶת הָאוֹר בַּחֶדֶר
- קראתי ספר מצחיק על דרקון · קָרָאתִי סֵפֶר מַצְחִיק עַל דְּרָקוֹן
- ראיתי קשת בענן אחרי הגשם · רָאִיתִי קֶשֶׁת בֶּעָנָן אַחֲרֵי הַגֶּשֶׁם
- טיפסנו על ההר וראינו את הים · טִיפַּסְנוּ עַל הָהָר וְרָאִינוּ אֶת הַיָּם

New items: about 75 verb words and 20 sentences.

---

## 5. Prefixes, the article and conjunctions (ו/ה/ב/כ/ל/מ/ש)

Rules taught, one at a time:
1. A prefix is glued to the word; there is never a space after it (`split-prefix`).
2. **ב, כ and ל swallow the ה** (לים, בגן, לגינה, בכיתה, לחדר, בחורף). **ו, מ, ש and כש don't** (והחתול, מהגן, שהילד, כשהמורה) (`merge-he`).
3. Several prefixes stack in a fixed order: ו first, ה last (וכשהגענו, ומהבית, ושבגינה).
4. In a compound noun (סמיכות), the ה goes on the **second** word: בית הספר, גן החיות, יום ההולדת, ארון הבגדים, חוף הים, חדר האוכל (`smichut-he`: הבית ספר, הגן חיות, היום הולדת). This is the most common error in 4th–6th grade writing.
5. A prefix never changes the word's own letters. (Words starting with ו are excluded, see §1.2.)

### Formats
- `glue` (A/B): blocks ו · כש · ה · ב · ל · מ · ש and a word block. The child stacks the right prefixes for a spoken phrase ("וּכְשֶׁהִגַּעְנוּ"). Check: the built string equals `text`. A ה block placed after ב/כ/ל "falls off" with the feedback for rule 2. That makes a nice physical moment.
- `sound-alike` on the prefix spot (A): options "לַ" / "לְהַ" are shown as **whole blocks**, never as single letters.
- `pick-correct` with misconception distractors (A/B): בית הספר / הבית ספר / בהבית ספר.
- `find-mob` / `broken-ai` (B/C): sentences where the planted error comes from `merge-he`, `split-prefix` or `smichut-he`.

### Content (`speak`)
Words: לים לַיָּם · בגן בַּגַּן · לגינה לַגִּינָּה · בכיתה בַּכִּיתָּה · לחדר לַחֶדֶר · בחורף בַּחוֹרֶף · מהגן מֵהַגַּן · שהילד שֶׁהַיֶּלֶד · כשהמורה כְּשֶׁהַמּוֹרָה · והחתול וְהֶחָתוּל · וכשהגענו וּכְשֶׁהִגַּעְנוּ · ומהבית וּמֵהַבַּיִת · שבגינה שֶׁבַּגִּינָּה · כשאני כְּשֶׁאֲנִי · וגם וְגַם.
Compounds (single items with a space, kind = sentence, `focus` = both words): בית הספר בֵּית הַסֵּפֶר · גן החיות גַּן הַחַיּוֹת · יום ההולדת יוֹם הַהוּלֶּדֶת · ארון הבגדים אֲרוֹן הַבְּגָדִים · חוף הים חוֹף הַיָּם · חדר האוכל חֲדַר הָאוֹכֶל.
Sentences:
- בהפסקה שיחקנו בחצר של בית הספר · בַּהַפְסָקָה שִׂיחַקְנוּ בֶּחָצֵר שֶׁל בֵּית הַסֵּפֶר
- בגן החיות ראינו פיל ענק · בְּגַן הַחַיּוֹת רָאִינוּ פִּיל עֲנָק
- כשהגענו לים השמש כבר שקעה · כְּשֶׁהִגַּעְנוּ לַיָּם הַשֶּׁמֶשׁ כְּבָר שָׁקְעָה
- החתול קפץ מהגג לגינה · הֶחָתוּל קָפַץ מֵהַגַּג לַגִּינָּה
- ביום ההולדת קיבלתי אופניים חדשים · בְּיוֹם הַהוּלֶּדֶת קִיבַּלְתִּי אוֹפַנַּיִים חֲדָשִׁים

New items: about 35 words and compounds and 15 sentences.

---

## 6. Plural and possessive suffixes (ים / ות / יים / יי / ייך / יו)

### 6.1 Plural (A)
- Masculine nouns with ות: שולחנות שֻׁלְחָנוֹת · חלונות חַלּוֹנוֹת · מקומות מְקוֹמוֹת · לילות לֵילוֹת · קירות קִירוֹת · אוצרות אוֹצָרוֹת · כוחות כּוֹחוֹת · ארונות אֲרוֹנוֹת · חלומות חֲלוֹמוֹת · שמות שֵׁמוֹת · קולות קוֹלוֹת.
- Feminine nouns with ים: מילים מִילִּים · ביצים בֵּיצִים · שנים שָׁנִים · נמלים נְמָלִים · יונים יוֹנִים · אבנים אֲבָנִים · ערים עָרִים · דבורים דְּבוֹרִים.
- Stem change: בתים בָּתִּים · עפרונות עֶפְרוֹנוֹת · ימים יָמִים · ספרים סְפָרִים · בנות בָּנוֹת · אחיות אֲחָיוֹת · חנויות חֲנוּיוֹת · כפיות כַּפִּיּוֹת · מכוניות מְכוֹנִיּוֹת.
- Dual ending ־יים (always two י): עיניים עֵינַיִים · אוזניים אוֹזְנַיִים · ידיים יָדַיִים · רגליים רַגְלַיִים · משקפיים מִשְׁקָפַיִים · מכנסיים מִכְנָסַיִים.

Format "יחיד → רבים" (a new skin of `hear-type`/`glue`): the singular block is shown with its hint, and the child builds the plural from a stem block plus an ending block, ים / ות / יים. Check: exact text. Misconceptions: `plural-gender` (שולחנים, חלונים, נמלות, מקומים, לילים), `plural-stem` (ביתים, עיפרונות), `poss-yod` (ידים, עינים).

### 6.2 Inflected prepositions (B, high frequency in children's writing)
שלכם שֶׁלָּכֶם · שלהם שֶׁלָּהֶם · שלהן שֶׁלָּהֶן · שלנו שֶׁלָּנוּ · איתך אִיתְּךָ · איתכם אִיתְּכֶם · אותך אוֹתְךָ · אותם אוֹתָם · אליו אֵלָיו · עליו עָלָיו · אלייך אֵלַיִךְ.
Misconceptions: `final-missing` (שלכמ), `hiriq-extra-yod` reversed (אתך is a defective spelling, mark it wrong with the feedback "איתך עם י׳"), and the het/kaf swap (שלחם).

### 6.3 Noun possessives (C, literary; recognition before typing)
ידיי יָדַיי · עיניי עֵינַיי · חבריי חֲבֵרַיי · הוריי הוֹרַיי · ידיו יָדָיו · עיניו עֵינָיו · חבריו חֲבֵרָיו · עינייך עֵינַיִיךְ · ביתנו בֵּיתֵנוּ · כיתתנו כִּיתָּתֵנוּ · ארצנו אַרְצֵנוּ.
These sound close to real singular forms (ידו, עיני, חברו), so they are taught **only in context** (`choose-in-context`), for example "המורה חיבקה את כל חבריו? / חברו?". The sentence decides between them, never a list of letters. Grade 6 only; about 12 items.

New items: about 50 words and 10 context sentences.

---

## 7. Homophones and near-homophones in context

Both options are correct words, so a spelling-only exercise can't train them. The sentence is the only judge. The format is `choose-in-context`: a sentence with one slot, a tap on 2–3 real words, and TTS reads the whole sentence (both options sound the same, which is the point). Higher steps: `find-mob` where the wrong word is the homophone, then `dictation`.

**Check:** only the option written in the item's `choice` slot is correct. The feedback explains the **meaning**, not the letters: "עִם = יחד", "עֵט = כלי כתיבה", "לוֹ = אליו".

| Pair | Step | Sentences (`text` · `speak`) |
|---|---|---|
| עם / אם | A | אם יהיה חם נלך עם אבא לים · אִם יִהְיֶה חַם נֵלֵךְ עִם אַבָּא לַיָּם |
| עט / את | A | כתבתי את המכתב בעט כחול · כָּתַבְתִּי אֶת הַמִּכְתָּב בְּעֵט כָּחוֹל |
| לא / לו | A | אמרתי לו שאני לא עייף · אָמַרְתִּי לוֹ שֶׁאֲנִי לֹא עָיֵיף |
| כל / קול | A | כל הכיתה שמעה את הקול · כָּל הַכִּיתָּה שָׁמְעָה אֶת הַקּוֹל |
| כן / קן | A | כן, יש קן על העץ · כֵּן, יֵשׁ קֵן עַל הָעֵץ |
| אור / עור | A | השמש נותנת לנו אור וחום · הַשֶּׁמֶשׁ נוֹתֶנֶת לָנוּ אוֹר וָחוֹם ; לנחש יש עור חלק · לַנָּחָשׁ יֵשׁ עוֹר חָלָק |
| תור / טור | B | עמדנו בתור לגלידה · עָמַדְנוּ בַּתּוֹר לִגְלִידָה ; כתבנו את המספרים בטור · כָּתַבְנוּ אֶת הַמִּסְפָּרִים בְּטוּר |
| קרא / קרה / קרע | B | המורה קרא לנו סיפור · הַמּוֹרֶה קָרָא לָנוּ סִיפּוּר ; מה קרה לגור הכלבים · מָה קָרָה לְגוּר הַכְּלָבִים ; החתול קרע את העיתון · הֶחָתוּל קָרַע אֶת הָעִיתּוֹן |
| בא / בה | B | אבא בא הביתה בערב · אַבָּא בָּא הַבַּיְתָה בָּעֶרֶב ; זו הקופסה ששומרים בה צעצועים · זוֹ הַקּוּפְסָה שֶׁשּׁוֹמְרִים בָּהּ צַעֲצוּעִים |
| טל / תל | C | בבוקר היה טל על הדשא · בַּבּוֹקֶר הָיָה טַל עַל הַדֶּשֶׁא ; טיילנו בתל עתיק · טִיַּילְנוּ בְּתֵל עַתִּיק |
| שמחה / שימחה | C | ההפתעה שימחה את כולם (reuses s-fire-33) · הַהַפְתָּעָה שִׂימְּחָה אֶת כּוּלָּם ; הייתה שמחה גדולה במסיבה · הָיְיתָה שִׂמְחָה גְּדוֹלָה בַּמְּסִיבָּה |
| ניפגש / נפגש | C | ניפגש מחר בגינה · נִיפָּגֵשׁ מָחָר בַּגִּינָּה |
| near: על / אל, עלה / אלה | C | הלכנו אל הים ועלינו על סלע · הָלַכְנוּ אֶל הַיָּם וְעָלִינוּ עַל סֶלַע ; אלה הספרים שלי · אֵלֶּה הַסְּפָרִים שֶׁלִּי |

New items: 12 sets, about 26 context sentences. Each needs `choice.options`, which the tests check: every option is a real word, and only the answer makes the sentence correct.

---

## 8. Matres-lectionis edge cases (when to add ו/י, and when not)

Taught as **minimal pairs**: two similar words in one round, one gets the letter and the other doesn't. Format: `sound-alike` on the ו/י spot, with the pair partner shown as an anchor after a miss.

| Rule (kid wording in feedback) | With the letter | Without / the contrast | Misconception |
|---|---|---|---|
| a י next to ו is not doubled | טיול טִיּוּל · ציור צִיּוּר | טייל טִיֵּיל · מטייל מְטַיֵּיל · צייר צַיָּיר | `yod-double-wrong` (טייול, טיל in context only) |
| היה has one י, הייתה has two | הייתה הָיְיתָה · הייתי הָיִיתִי · היינו הָיִינוּ | היה הָיָה | הייה, היתה (defective, wrong with feedback) |
| a ו sounded as v in mid-word is doubled; at the end of a word it isn't | קווים קַוִּים · תקווה תִּקְוָוה · מקווה מְקַוֶּוה · שווה שָׁוֶוה · מצווה מִצְוָוה | קו קַו · עכשיו עַכְשָׁיו | `vav-single` (קוים, תקוה), קוו |
| שמיים with two י, מים with one | שמיים שָׁמַיִים | מים מַיִם | — (shown as a pair; never a distractor) |
| short function words don't get a י | — | עם עִם · אם אִם · את אֶת | `hiriq-extra-yod` (עים, אים) |
| a closed syllable before a silent sheva doesn't get a י | סיפור סִיפּוּר · מילה מִילָּה · ציפור צִיפּוֹר | מכתב מִכְתָּב · מספר מִסְפָּר · שמלה שִׂמְלָה | מיכתב, מיספר, שימלה |
| an o sound with no ו: just a few words | כולם כּוּלָּם · כוח כּוֹחַ | לא · זאת · ראש · פה · כל | `holam-extra-vav` (זואת, רואש) |
| a u or short o sound always gets a ו | קופסה קוּפְסָה · שולחן שׁוּלְחָן · חולצה חוּלְצָה · אוזניים · חוכמה חוּכְמָה · צוהריים צוֹהֳרַיִים · חופשי חוֹפְשִׁי | — | `kubuts-no-vav` (קפסה, שלחן, אזניים; חכמה is a real word, so never used) |
| a consonant י in mid-word is doubled | עייף עָיֵיף · חייל חַיָּיל · ספרייה · סוכרייה סוּכָּרִיָּיה | יין (start of word) | עיף |

New items: about 40 words, half of them already in the bank and re-tagged `mater-edge`.

---

## 9. Final letters in compounds and inflections

Rules: (1) a final letter is used only at the very end of a written word. (2) In a two-word compound **each** word ends with its own final letter. (3) When a suffix is added, the final becomes a regular letter. (4) A compound written as one word has a final letter only at its end.

| Kind | Items (`speak`) | Misconception |
|---|---|---|
| two words | גן חיות גַּן חַיּוֹת · ארון בגדים אֲרוֹן בְּגָדִים · עץ תפוחים עֵץ תַּפּוּחִים · סוף שבוע סוֹף שָׁבוּעַ · יום הולדת יוֹם הוּלֶּדֶת · שעון מעורר שָׁעוֹן מְעוֹרֵר · כף יד כַּף יָד · שם משפחה שֵׁם מִשְׁפָּחָה · גן ילדים גַּן יְלָדִים · כוכב ים כּוֹכַב יָם | `final-missing` (גנ חיות, עצ תפוחים); typing it as one word (גןחיות) |
| one word | כדורגל כַּדּוּרֶגֶל · כדורסל כַּדּוּרְסַל · מגדלור מִגְדַּלּוֹר · רמזור רַמְזוֹר | a space in the middle ("כדור סל") gets the feedback "זו מילה אחת" |
| suffix | עצים עֵצִים · גנים גַּנִּים · דפים דַּפִּים · כפות כַּפּוֹת · ארונות · מלכים מְלָכִים · שמות · ארצנו אַרְצֵנוּ · חלונות | `final-mid` (עץים, דףים, ארוןות, ארץנו) |

Format: `glue` with a "magic block". When a suffix block is attached, the word's final block visibly "opens" into the regular letter (ץ→צ) and the child confirms it. Then `hear-type`. Check: exact text.
New items: about 30.

---

## 10. Short paragraph dictation (step B; 3 sentences, 15–22 words)

Format `paragraph-dictation`: TTS reads the whole paragraph once, then sentence by sentence. The child types each sentence (with replay). Checking is per sentence with `sentenceResult` (variants per word through `withWordVariants`, punctuation ignored). Each sentence is its own `SentenceItem` and moves its own mastery. The paragraph reward ("סיפור שלם") is paid when at least 2 of 3 sentences are fully right. A paragraph is offered only when all its sentences are at level ≥ 1 (`missing-word` passed), so the child is never handed a wall of new words.

Paragraphs (first six written out; six more in the same style when I write the bank: the library, the rainy day, the school play, the bicycle, the science fair, the grandparents' visit). All are gender-neutral (first-person past or "we"):

**P1 · יום בים**
- ביום שישי נסענו עם המשפחה לים · בְּיוֹם שִׁשִּׁי נָסַעְנוּ עִם הַמִּשְׁפָּחָה לַיָּם
- בנינו ארמון גדול מחול רטוב · בָּנִינוּ אַרְמוֹן גָּדוֹל מֵחוֹל רָטוֹב
- כשהגלים הגיעו צחקנו ורצנו לחוף · כְּשֶׁהַגַּלִּים הִגִּיעוּ צָחַקְנוּ וְרַצְנוּ לַחוֹף

**P2 · המחברת שנעלמה**
- בבוקר איבדתי את המחברת שלי · בַּבּוֹקֶר אִיבַּדְתִּי אֶת הַמַּחְבֶּרֶת שֶׁלִּי
- חיפשתי בכל מקום ולא מצאתי · חִיפַּשְׂתִּי בְּכָל מָקוֹם וְלֹא מָצָאתִי
- בסוף חבר שלי מצא אותה בכיתה · בַּסּוֹף חָבֵר שֶׁלִּי מָצָא אוֹתָהּ בַּכִּיתָּה

**P3 · יום הולדת**
- ביום ההולדת שלי הזמנתי את כל הכיתה · בְּיוֹם הַהוּלֶּדֶת שֶׁלִּי הִזְמַנְתִּי אֶת כָּל הַכִּיתָּה
- אמא הכינה עוגת שוקולד ענקית · אִמָּא הֵכִינָה עוּגַת שׁוֹקוֹלָד עֲנָקִית (variant: אימא)
- כולם שרו לי והתרגשתי מאוד · כּוּלָּם שָׁרוּ לִי וְהִתְרַגַּשְׁתִּי מְאוֹד

**P4 · הכלבה החדשה**
- השבוע אימצנו כלבה קטנה ומתוקה · הַשָּׁבוּעַ אִימַּצְנוּ כַּלְבָּה קְטַנָּה וּמְתוּקָה
- היא אוהבת לשחק עם כדור אדום · הִיא אוֹהֶבֶת לְשַׂחֵק עִם כַּדּוּר אָדוֹם
- כל ערב אנחנו מטיילים איתה בגינה · כָּל עֶרֶב אֲנַחְנוּ מְטַיְּילִים אִיתָּהּ בַּגִּינָּה

**P5 · משחק בהפסקה** (step C)
- בהפסקה השתתפנו במשחק כדורגל · בַּהַפְסָקָה הִשְׁתַּתַּפְנוּ בְּמִשְׂחַק כַּדּוּרֶגֶל
- בהתחלה הקבוצה שלנו הפסידה · בַּהַתְחָלָה הַקְּבוּצָה שֶׁלָּנוּ הִפְסִידָה
- התאמצנו מאוד והצלחנו לנצח · הִתְאַמַּצְנוּ מְאוֹד וְהִצְלַחְנוּ לְנַצֵּחַ

**P6 · הגינה של הכיתה**
- בכיתה שלנו שתלנו עגבניות ומלפפונים · בַּכִּיתָּה שֶׁלָּנוּ שָׁתַלְנוּ עַגְבָנִיּוֹת וּמְלָפְפוֹנִים
- כל בוקר השקינו את השתילים · כָּל בּוֹקֶר הִשְׁקֵינוּ אֶת הַשְּׁתִילִים
- אחרי חודש קטפנו ירקות טעימים · אַחֲרֵי חוֹדֶשׁ קָטַפְנוּ יְרָקוֹת טְעִימִים

New items: 12 paragraphs = 36 sentences + 12 `ParagraphItem`s.

---

## 11. Self-proofreading ("הרובוט כתב יומן")

Format `proofread`: a paragraph (one from §10, which the child has already met) is shown with **3 planted errors at step B and 4 at step C**. The child taps each word that looks wrong, then fixes it on the in-game keyboard (or chooses from 3 options at step B).
- The number of errors is shown ("יש כאן 3 טעויות"), so the task is finite and fair.
- Errors are chosen from **the child's own weak tags** (most misses first) and built with the `MISCONCEPTIONS` rules, never at random. Each error hits a different word and uses a different rule. Homophone errors (אם instead of עם) count as one of the errors only after the pair has been met in §7.
- Check: a tap on a correct word gives a gentle shake, no heart and no miss (adults miss errors too). A tap on a planted error opens the fix. A fix is correct iff the repaired sentence `matchesItem`. Mastery: each planted error is recorded on the sentence it sits in (correct = found and fixed; miss = not found after "סיימתי", or a wrong fix).
- At the end, all errors are revealed in green, so a missed error is always shown and taught.

Example (P1, step B, 3 errors): "ביום שישי נסענו **אם** המשפחה **להים**. בנינו **ארמונ** גדול מחול רטוב." The rules used are homophone, `merge-he` and `final-missing`.

New items: none (reuses §10). This is the "broken-ai" of paragraphs; the game designer should decide whether it is the same robot.

---

## 12. Punctuation basics (step B/C)

The keyboard has no punctuation keys, and dictation ignores punctuation (keep it that way). Punctuation is trained in its own **tap-only** format, `punctuate`. A sentence is shown with one glowing slot, and the child chooses `.` `?` `!` (B) and `,` `:` `״ ״` (C). Only sentences with one obvious answer are used. Check: the chosen mark equals `punct[slot].mark`.

| Mark | Items (`text` · `speak`) |
|---|---|
| `?` question word or האם | מתי נצא לטיול · מָתַי נֵצֵא לַטִּיּוּל ; איפה שמתי את הכדור · אֵיפֹה שַׂמְתִּי אֶת הַכַּדּוּר ; למה השמיים כחולים · לָמָּה הַשָּׁמַיִים כְּחוּלִּים ; האם אפשר לשחק בחוץ · הַאִם אֶפְשָׁר לְשַׂחֵק בַּחוּץ |
| `!` exclamation or call | איזה יופי של ציור · אֵיזֶה יוֹפִי שֶׁל צִיּוּר ; כל הכבוד לכולם · כָּל הַכָּבוֹד לְכוּלָּם ; איזה כיף · אֵיזֶה כֵּיף |
| `.` plain statement | החתול ישן על הספה · הֶחָתוּל יָשֵׁן עַל הַסַּפָּה ; בחורף יורד גשם · בַּחוֹרֶף יוֹרֵד גֶּשֶׁם |
| `,` list (none before ו) | בתיק יש מחברת, עיפרון וספר · בַּתִּיק יֵשׁ מַחְבֶּרֶת, עִיפָּרוֹן וְסֵפֶר ; קנינו תפוחים, בננות ואגסים · קָנִינוּ תַּפּוּחִים, בָּנָנוֹת וַאֲגָסִים |
| `:` + `״ ״` direct speech (C, stretch) | המורה אמרה: ״כל הכבוד״ · הַמּוֹרָה אָמְרָה: ״כָּל הַכָּבוֹד״ |

In list items the trap is a slot **before the ו** ("ספר, ובננות"). The correct choice there is "no mark", which needs a fourth option, "בלי סימן".
New items: about 30 sentences.

---

## 13. Totals and order of writing

| Section | New words | New sentences | Other |
|---|---|---|---|
| 3 roots | ~40 (+15 reused) | — | 3 sort pairs |
| 4 verbs | ~75 | 20 | — |
| 5 prefixes | ~35 | 15 | — |
| 6 suffixes | ~50 | 10 | — |
| 7 homophones | — | ~26 | 12 sets |
| 8 mater edge | ~20 (+20 re-tagged) | — | — |
| 9 finals | ~30 | — | — |
| 10 paragraphs | — | 36 | 12 paragraphs |
| 12 punctuation | — | ~30 | — |
| **Total** | **~250** | **~137** | 12 paragraphs |

Writing order (each step shippable alone): step A content (§5, §6.1, §7 rows A, §8, §9) needs no new exercise types, only tags, misconception distractors and `sound-alike` spots. So it can ship first, inside the fire biome and the existing ladders. Steps B and C wait for the contract changes in §2.

Files (mine): `src/content/bank/advanced.ts` (grade 6 items), `src/content/misconceptions.ts`, `src/content/real-words.ts`, `src/content/families.ts`; tests in `tests/content/advanced-bank.test.ts` and `tests/content/misconceptions.test.ts`; the review sheet through `scripts/gen-content-review.mjs` into `design/content-review/advanced.html`, so a human teacher can check every item with its nikud before it ships.

## 14. Tests (written first, when the content is built)
- every `text` has no nikud, and `stripNikud(speak) === text` (per word; in compounds too)
- `root` letters appear in the word in order, each exactly once (root-tap items)
- every family member contains its root's letters in order (as regular forms)
- every distractor from every `MISCONCEPTIONS` rule: ≠ text, ≠ variant, ∉ `REAL_WORDS` (except context formats), and differs at one spot
- `choice` items: every option is a real word, the answer is in the text at `index`, and swapping in any other option gives a sentence that doesn't `matchesItem`
- §1.2 exclusions: no item contains הכול, הכל, ייכנס, יכנס, להירדם or בריכה, and no prefixed word starts with a ו
- sentences have 3–8 words; paragraphs have 3 sentences and ≤ 22 words
- `punct` items: exactly one correct mark per slot, and the mark is in the allowed set for the item's step
- grade 6 items carry at least one of the new tags

## 15. Open questions / requests
- **Lead:** the contract changes in §2 (Grade 6, the new tags, `root`/`family`/`choice`/`punct`, `ParagraphItem`, 7 exercise types) need an ADR.
- **Game designer:** where the grade 6 content lives (a new biome after fire, or "deep layers" in every biome); the skins and names for `root-tap`, `family-sort`, `glue`, `proofread` and `punctuate`; and whether proofreading reuses the broken-AI robot.
- **Core owner:** `generate.ts` should take distractors from `MISCONCEPTIONS` when an item has a matching tag (it falls back to `misspell` otherwise), and `trapSpot` needs `prefix`/`plural-suffix` spots (block options, not single letters).
- **UI owner:** the `punctuate` options need a "בלי סימן" button, and the keyboard stays punctuation-free.
- **Human review:** before shipping, a teacher should check the generated review sheet, especially the nikud in `speak` for §4 and §6.3.
