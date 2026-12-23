# h-gram: English Island, initial concept

Status: **concept for the user's review. Nothing is built in this run.** Date: 2026-12-23.
Builds on: `design/specs/2026-12-12-h-gram-concept.md`, `design/specs/2026-12-21-math-island-design.md`, `CLAUDE.md`, ADR-0044/0045 (islands, swap model).

Notation, as in the other specs: **[USER]** = the user decided it. **[CALL]** = a proposal the user can override; each becomes an ADR if approved. **[OPEN]** = only the user can decide (see §0). **[SRC]** = read in a Ministry of Education document (§2 sources). **[OWN]** = my own professional knowledge, not taken from the Ministry documents.

What the user asked for [USER]: an initial concept for the English part, based on the Ministry's elementary English curriculum, with **the ability to read** and **an initial known vocabulary of about 500 words**.

---

## 0. Decisions only the user can make (answer these first)

1. **Where does the child start?** Has the child already started English at school (it normally starts in grade 3), and do they know the letter names and sounds? The answer decides whether the island opens with listening only (the curriculum's oral-first period) or goes straight to letters and sounds. Proposal: a 2-minute placement game on the first visit picks the start, and the parent can override it.
2. **The 500 words.** Proposal: the curriculum's Pre-Band I (about 200 items) plus about 300 picked from Band I Core I (grades 4 to mid-5), see §6. Alternative: start from the child's school textbook. Should parents also be able to add English word lists, as they can for Hebrew?
3. **How far is the "no Latin letters" rule relaxed?** Proposal (§8): Latin letters are allowed **only inside English learning content on the English island** (exercise cards, letter blocks, signs in the English world). All menus, buttons, instructions, the parents' area, the manifest and the title stay Hebrew. Is that acceptable? Should English words ever be shown together with a Hebrew translation? Proposal: no translation during play (picture and sound carry the meaning); the Hebrew meaning appears only in the parents' area.
4. **American or British English?** The curriculum's lists spell the American way (color, favorite, neighbor, cellphone, mom) [SRC]. Proposal: American spelling and an en-US voice.
5. **Isolated letter sounds (/b/, /sh/).** Device voices say whole words and letter names well, but they cannot reliably say a bare sound (§7). Pick one: (a) a parent records about 40 short sound clips once, using the existing recording feature; (b) code-synthesized sounds (rough quality for b, d, t); (c) no bare sounds: teach "b as in ball" with whole words only. Proposal: (c) at launch, with (a) as an optional upgrade.
6. **Speaking practice with the microphone.** Chrome's English speech recognition usually sends audio to Google's servers. The Hebrew "broken AI" game already does the same behind a parent switch. Do you want an optional "say it" game, off by default and never graded strictly? Or no microphone on the English island?
7. **Typing English.** Proposal: letter tiles first; later an in-game lowercase keyboard (never the phone's keyboard, same rule as Hebrew). The open choice is the keyboard order: phone order (QWERTY, which the child sees on the phone) or ABC order (easier to find letters at first). Proposal: QWERTY.
8. **Unlock and name.** Is the island open from day one (like math) or unlocked later? Working name: **אי הצלילים**, or **אי האנגלית**, or another name chosen by the child.
9. **Scope of the first build.** Proposal: phase 1 = §5 games 1–4 plus listening (5), with 2 biomes and about 250 words; phase 2 = sentence reading, short texts and the rest of the 500.

---

## 1. Intent

The same fun-first block game, with English reading as the material you mine with. The child already plays Minecraft-style games, and English is the language of those games, so "now you can read the signs" is a natural pull [OWN]. Fun stays requirement #1; the failure mode is still "the kids won't like it".

The learning goal, in the curriculum's own terms: move the child from the **Visual Cue** stage (guessing a word from its shape, first letter or the picture) to the **Phonetic Cue** stage (decoding by letter-sound correspondences, reading CVC words and short sentences), with a known vocabulary of about 500 words. That matches the end of Pre-A1 and the first half of A1 [SRC: SELA; Curriculum 2020].

## 2. Curriculum findings, grades 3–6 (elementary)

**Access.** The portal page was reachable with a plain fetch (no browser needed). All the documents below were downloaded from `meyda.education.gov.il` and read in full or in the relevant sections.

### 2.1 Levels and grades [SRC: Curriculum 2020, Tables 1–3]

| Curriculum 2020 level | CEFR | Old (2018) name | Vocabulary band | Grades |
|---|---|---|---|---|
| Pre-Basic User | Pre-A1 | Pre-foundation | Pre-Band I | grade 3 and/or the first months of grade 4 |
| Basic User I | A1 | Foundation | Band I Core I | grade 4 to mid-grade 5 |
| Basic User I | A1 | Foundation | Band I Core II | mid-grade 5 to end of grade 6 |

- Vocabulary targets: **Pre-A1: 200 receptive + 200 productive**. A1 (grades 3–6 cumulative): **1,400 receptive, 1,200 productive** ("approximate targets"). All Band I items are expected to be productive by the end of elementary school.
- Counted from the Band I file (my parse, ± a few for multi-line entries): **Pre-Band I about 205 items, Core I about 560, Core II about 630.** Many items are chunks, not single words ("How are you?", "My name is …", "Let's play …").
- Pre-Band I was chosen "in relation to phonological and orthographic principles" plus the need for conversational chunks in the first year; the other bands mainly by frequency plus expert judgement for the children's age [SRC].
- **So "about 500 words" = Pre-Band I + roughly the first half of Band I Core I**, i.e. the vocabulary of a child in about mid-grade 4.

### 2.2 Domains [SRC: Curriculum 2020]

The 2018 curriculum had four domains: **Social Interaction, Access to Information, Presentation, Appreciation of Literature and Culture**, plus **Language**. The 2020 curriculum keeps them as benchmarks but is organized as CEFR "can-do" statements across six components: communicative language activities (reception, production, interaction, mediation), strategies, competences, plurilingual and pluricultural competence, vocabulary (Lexical Bands) and grammar (Grammar Bands). The 2020 document says explicitly that CEFR domains (personal, public, educational) are not specified.

For a game, the relevant parts are: **reception** (listening and reading), **vocabulary**, the reading sub-skills below and a little **grammar** (grade 4: "to be" statements, "I like / I don't like", yes/no questions with "do" [SRC: Grammar Band I]).

### 2.3 Reading and decoding [SRC: Pre-Foundation Guidelines 2019; SELA 2019]

- **Oral first.** "At least three to four months" of listening and speaking before reading, with rhymes, chants, songs and the 200 Pre-Band words. Exposure to new language continues in parallel with reading.
- **Two stages.** (1) Reading readiness: listening and speaking, phonological representations (including **novel phonemes that do not exist in the L1**), phonological awareness (words, syllables, **onset-rime**, phonemes; "teachers should emphasize the onset-rime units of English words"). (2) Beginning reading and writing: grapheme-phoneme correspondences (GPCs), decoding, encoding/spelling, writing, automaticity/fluency.
- **Order.** Letter names and sounds, upper and lower case; **single-letter GPCs first**, then multi-letter ones (digraphs such as sh). The examples c = /s/ or /k/ and the /j/ sound written as g or j are named.
- **Syllable types.** Pre-foundation teaches the **closed (CVC) and open (CV) syllables**, "approximately 53% of the words that beginning EFL readers in Israel will encounter". The four other syllable types come at the Foundation level.
- **Decodable words only.** Words the child reads and spells use only GPCs already taught, and come from the 200 Pre-Band words. Short texts are "mostly decodable".
- **Sight vocabulary.** Automaticity comes from a sight vocabulary of high-frequency words and chunks, practised with easy decodable texts with no unfamiliar words.
- **SELA's stepping-stones** for the Phonetic Cue → Effortful stage: letters, single GPCs, monosyllabic CVC and CV, basic irregular words, simple sentences, **1–2 sentence texts (3–10 words)**, then **short texts of about 30 words** with repetitive sentence structures and word patterns, then about 70 words.
- SELA describes the Visual Cue reader as having "little if any vowel representation". That is the classic Hebrew-reader error: the child writes "ct" for "cat" [SRC], because Hebrew without nikud does not write short vowels [OWN].
- Assessment: the Ministry's **ABLE** kit (Assessment of Basic Literacy in English) is aligned to these descriptors [SRC]. I did not read the kit itself.

### 2.4 Sources

- Portal: https://pop.education.gov.il/tchumey_daat/english/yesodi/curriculum/
- English Curriculum 2020: https://meyda.education.gov.il/files/Mazkirut_Pedagogit/English/Curriculum2020.pdf (Tables 1–3, 6; vocabulary component; principles of beginning language learning)
- Lexical Pre-Band I and Band I (updated 26 Jan 2023): https://meyda.education.gov.il/files/Mazkirut_Pedagogit/English/CurriculumFilesAugust21/LexicalBand1.pdf
- Grammar Band I: https://meyda.education.gov.il/files/Mazkirut_Pedagogit/English/CurriculumFilesAugust21/GrammarBandI.pdf
- Guidelines for the Teaching of English at the Pre-Foundation Level + ABLE (Aug 2019): https://meyda.education.gov.il/files/Mazkirut_Pedagogit/English/prefoundationcando.pdf
- SELA, Russak (2019): https://meyda.education.gov.il/files/Mazkirut_Pedagogit/English/SELA.pdf
- **Copyright:** the Ministry's files say they may not be reproduced, translated or stored in a retrieval system without written permission. **We must not copy the band lists into the repo verbatim.** We write our own 500-word list, informed by the bands and by public frequency research; overlap with any high-frequency list is unavoidable and fine [CALL].

## 3. The learner

- A Hebrew-speaking child in grades 3–4, just starting English; some struggle with Hebrew spelling (that is why the game exists) [USER, from the original brief]. Reads Hebrew without nikud, plays Minecraft, uses a phone.
- Things Hebrew speakers find hard in English [OWN, consistent with the curriculum's "novel phonemes" and "L1-L2 differences"]:
  - **Direction:** English runs left to right. Expect reversals (b/d, p/q, was/saw, on/no).
  - **Letter case:** Hebrew has none, so A and a are two different shapes to learn. Proposal: lowercase first, capitals only for names and sentence starts.
  - **Vowels are written.** Short vowels (cat / cut / cot, bit / bet) are the core of CVC decoding and the most common error.
  - **Sounds with no Hebrew match:** th (/θ/ /ð/), w, the short a in "cat" (/æ/) vs "bed", ship vs sheep (/ɪ/ vs /iː/), -ng, the English r and h.
  - **Irregular spelling:** "the, said, was, you, of, to, do, one, two, are, have" break the rules and must be learned as sight words.
- The child cannot read Hebrew instructions about English and decode English at the same time without tiring. So every instruction is **spoken in Hebrew and shown as an icon**, and every English target is **spoken in English** [CALL].

## 4. The island (third island) [CALL]

The child reaches the island from the map screen, like the other two. In story terms it is a far island whose signs are written in "the travellers' letters". The child learns to read them, and every sign the child can read lights up and unlocks something.

**Biomes** (each with a boss, like the other islands). The names are working names in Hebrew; the game designer and hebrew-expert finalize them:

| Biome | Skill focus | Curriculum anchor |
|---|---|---|
| 1. חוף הצלילים (sound beach) | listening, letter names, letter sounds (single GPCs), rhyme | Pre-A1 readiness, GPCs |
| 2. יער המילים הקצרות (short-word forest) | CVC decoding by short vowel (a, i, o, u, e), word families | closed syllables |
| 3. מערת המילים המהירות (fast-words cave) | sight words, CV open syllables, digraphs sh/ch/th/ck | sight vocabulary, multi-letter GPCs |
| 4. כפר הסוחרים (traders' village) | picture-word vocabulary by theme (food, animals, home, school, colors, numbers) | Pre-Band I + Core I nouns |
| 5. מגדל הסיפורים (story tower) | reading 1–2 sentences, then texts of about 30 words | SELA text stepping-stones |

Biomes 4–5 run alongside 2–3 rather than strictly after them: vocabulary by ear can grow before decoding catches up (oral first) [SRC principle, CALL design].

**Fun hooks specific to this island:**
- **The sign collection.** The English world has wooden signs, chests and doors labelled with English words ("box", "bed", "sun"). A sign the child has learned to read glows, and tapping it lets the child hear it again. An unread sign is dim. Each learned word adds one to a visible **"500" counter**, the island's long-term goal.
- **The word album.** Every learned picturable word gets a voxel figure in an album, in the spirit of a creature book. The child can place figures in the world as decorations. Collecting is the reward.
- **Readable world.** Tapping a cat in the world shows "cat" over its head. Reading is something you *use* to find chests ("the key is under the red box").

## 5. The games, one per skill [CALL; the list needs the user's OK, like math]

Every game plugs into the same loop: mining rounds → drops → crafting → building; misses become night creatures; bosses are timed (fuse, no numeric countdown, `settings.timers` off switch, as on the other islands).

| # | Skill | Game (working name) | Core interaction |
|---|---|---|---|
| 1 | Letter-sound phonics | **מכרה האותיות** (letter mine) | The rock face is made of letter blocks. The game says a sound or key word ("b... ball") and the child taps the matching letter ore to mine it. Later: the child sees a letter and taps the picture whose word starts with that sound. Mirror letters (b/d, p/q) always appear as distractors, because that confusion is the real problem. Each new letter is introduced with a short animation and a key-word picture. |
| 2 | Decoding CVC words | **גשר השלוש** (three-block bridge) | Three blocks c, a, t float over a gap. The child taps each (it sounds), then swipes them together: the blocks slide into one plank, the word is said and the bridge grows. Next stage: read the word and tap the matching picture out of 3 (cat / cut / cot: only the vowel differs). **Word-family towers:** a rime block "-at" stays put while the child swaps onset blocks (c, h, m, s) to build cat, hat, mat, sat. Each real word adds a floor; a nonsense word ("zat") just bounces. |
| 3 | Sight words | **הצללים המהירים** (fast shadows) | Night creatures carry a sight word ("the", "said", "you"). The game says it, and the child taps the creature with that word before the fuse burns out. This is the only game where speed is the point, because automaticity is the goal [SRC]. Sight words are also the most common "fast" night creatures. |
| 4 | Picture-word vocabulary | **סחר עם הסוחר** (the trader) | A trader asks for items. Three directions, in ladder order: hear the word → tap the picture (oral first); see the word → tap the picture (reading); see the picture → build the word from letter tiles (spelling). Crafting on this island needs the English word: to craft a bed, the child builds b-e-d. |
| 5 | Listening | **הקשב לפקודה** (follow the call) | A game of "the captain says": the game says "Jump!", "Sit down", "Go to the red box", "Find a cat" in English, and the child taps the right action or object in the world. It uses curriculum chunks and colors/numbers. Later: short spoken dialogues ("What's your name?" → tap the right reply). No reading is needed, so this game can start on day one. |
| 6 | Short-sentence reading | **מגדל הסיפורים** (story tower) | The child reads a sentence ("The cat is on the box.") and taps the scene that matches out of 2–3 small voxel dioramas, or places the cat themselves. Then sentence scramble (word blocks into order), yes/no ("Is the dog red?" → ✔/✘), and a 3–5 sentence story page (about 30 words, repetitive pattern, all decodable or taught sight words), each page followed by one picture question. Finishing a story unlocks a room of the tower. |

**Mastery ladders** (reuse the word island's Leitner + ladder engine) [CALL]:
- Letter/GPC item: hear → pick letter (of 3) · see letter → pick key picture · hear → pick letter (of 6, with mirror letters).
- Word item: hear → picture · read → picture · read among near-miss words (cat / cut / cot) · build from tiles with distractors · hear → type on the in-game keyboard.
- Sight word: hear → pick (of 3) · timed pick (of 4) · in a sentence.
- Sentence/story item: sentence → scene · scramble · story page + question.
- **Rule: a word is shown for reading only once all its GPCs have been taught** (decodable), or it is in the taught sight-word set [SRC]. Before that, the child meets it by ear and picture only. This is a pure function that gets property tests (§9).

## 6. Content plan: the 500-word core

**How the words are chosen** [CALL]:
1. Start from the curriculum's Pre-Band I themes and chunks (greetings, feelings, family, school objects, colors, numbers, classroom commands) [SRC].
2. Add the Band I Core I items that are **(a) picturable** (they can be a voxel model or an avatar action), **(b) decodable early** (CVC, CV, then digraphs), or **(c) very high-frequency function words** (the, is, a, and, to, you, I, it, in, on, of, my, we, he, she, this, that, what, where, can, have, like, …) [SRC bands + OWN frequency knowledge].
3. Leave out what a game cannot show or what is useless to a 9-year-old (account, document, wine, customer) [CALL].
4. Written fresh by us, not copied (see the copyright note in §2.4); reviewed by the parent through a generated review file like `npm run gen:review`.

**Target composition (approximate)** [CALL]:

| Group | ≈ items | Examples |
|---|---|---|
| Concrete nouns (picturable): animals, food, home, school, body, clothes, nature, transport | 190 | cat, dog, egg, bed, box, sun, bus, pen, hat, apple, chair |
| Actions (the avatar can act them out) | 60 | run, sit, jump, swim, eat, open, stop, go, dig, build |
| Adjectives: colors, size, feelings, weather | 50 | red, big, hot, sad, happy, cold, fast, wet |
| Numbers 0–20, tens, ordinals 1st–5th, days, months | 45 | six, ten, first, Monday |
| Sight and function words | 80 | the, is, are, was, said, you, of, to, do, here, there |
| Chunks for listening/speaking (each counts as one item) | 50 | How are you? / I'm fine / My name is … / Let's play / Well done! |
| Places and people | 25 | home, park, mom, dad, friend, teacher |
| **Total** | **≈ 500** | |

**How it is grouped** (each word carries all four tags, so one list serves every game):
- **Phonics unit** (the decoding order). Proposal [OWN, a standard synthetic-phonics order adjusted for Hebrew speakers]: s a t p i n → m d g o c k → e u r h b f l → digraphs sh ch th ck ng → CV open syllables (go, me, hi) → blends (st, sp, fr) at the end of phase 1. Silent-e and vowel teams wait for phase 2 (Foundation level).
- **Theme** (for the trader, the biomes and the album).
- **Type:** decodable / sight (irregular) / chunk.
- **Band origin:** Pre-Band I or Band I Core I (for the parents' report: "known X of the grade-4 list").

**Data shape (sketch):** `{ id: 'e-cat', text: 'cat', speak?: 'cat', unit: 1, gpcs: ['c','a','t'], theme: 'animals', type: 'decodable', band: 'pre', model?: 'cat', heGloss: 'חתול' }`. `heGloss` is shown only in the parents' area. Sentences and stories are generated from templates ("The {noun} is {prep} the {noun}.") over decodable words, plus a small hand-written story bank (about 30 stories of ~30 words).

## 7. TTS: what the English voice needs

- **Two voices at once.** Instructions stay in Hebrew TTS; target words use an **en-US** voice. Today `Tts` (in `src/core/types.ts`) is Hebrew-only. Proposal: add `sayEn(text)` / `sayItem` that picks the voice by the item's language; `pickEnglishVoice` mirrors `pickHebrewVoice` (exact en-US, then local, then any en-*) [CALL].
- **Availability.** Android Chrome with Google's speech engine normally has an offline English voice [OWN, check on the real phones]. If there is no English voice, the island shows a Hebrew notice and the parents' area explains how to install one. Without a voice, the listening games are hidden.
- **Rate.** Slower for learners (about 0.8), and slower again when the child taps "say it again" (the existing replay pattern).
- **Single sounds are the weak spot.** Web Speech in Chrome ignores SSML and phoneme markup, and "b" alone is read as the letter name "bee" [OWN]. Hence user decision §0.5. Whole words, letter names and onset + rime ("c... at... cat") all work fine.
- **Isolated stress.** Very short words said alone ("a", "the") come out in their strong form; that is acceptable.
- **No grading by voice.** Optional speech recognition (§0.6) would only give encouragement, never take hearts.

## 8. The big constraint change: Latin letters on the English island only

The current rule [USER]: no Latin letters anywhere the child or parent can see. An English reading game is impossible without them, so the rule has to change, **and only the user can change it** (§0.3). Proposal:

- **Allowed:** Latin letters inside **English learning content** while on the English island: exercise cards, letter and word tiles, the in-game English keyboard, signs, chests and labels in the English world, the word album.
- **Still forbidden:** menus, buttons, HUD, toasts, instructions, the parents' area (it uses the Hebrew gloss; it may show the English word inside a clearly marked content cell), the manifest, the page title, aria-label/title/alt/placeholder strings, and anything on the word and math islands.
- **Technical rule:** every English text node sits inside an element with `lang="en" dir="ltr"` (a single component, e.g. `enText()`), and English content lives in content data (e.g. `src/english/bank/`), never in `src/i18n/`. Accessible names of English tiles come from their content, not from a Latin aria-label.
- **Guards:**
  - `scripts/check-no-latin.mjs` keeps scanning `src/i18n/`, `index.html` and the manifest unchanged.
  - A new e2e guard on every screen of all three islands: any Latin character in the DOM must have an ancestor with `lang="en"`, and `lang="en"` elements may appear only on English-island screens.
- **The anti-goal stays** for the word and math islands: "Any English visible in the game" [USER] still holds there.
- **Font.** The pixel font is Hebrew-only. Proposal: English content uses the clear system font (Roboto on Android) at ≥ 40 px for single words, lowercase. Phase 2 may add pixel Latin glyphs to `scripts/gen-font.mjs`, keeping b/d/p/q structurally different and a print-style "a" [CALL].
- **Direction.** English rows are `dir="ltr"` inside the RTL UI, the same pattern as math number rows. Blend animations move left to right.

## 9. Architecture fit

Like math, the island is an add-on through the existing seams:

- **Third island in the swap model (ADR-0045).** `IslandId = 'word' | 'math' | 'english'`. The active island stays at the top level and the other two are under `parked`. Because an older app must not silently drop a parked English island, the save goes to **v3** with an additive migration; an older app refuses v3 and never overwrites it (the existing rule) [CALL, needs an ADR]. `START_BIOME.english = 'sound-beach'`.
- **Item ids:** `e-` words and chunks, `g-` letters/GPCs, `r-` sentences and stories. All are free today (`w s p` word, `m f` math). `isEnglishItemId` sits next to `isMathItemId`; prune uses the union of all three pools, night start uses the island's own pool (the hazard already noted in CLAUDE.md, now with three islands).
- **Pure logic** in `src/english/` (the `src/math/` twin, with its own expert agent):
  - registry (`ctx.english`)
  - phonics units, `isDecodable(word, unitsTaught)`
  - sentence and story templates
  - exercise generators and checkers
  - Property tests: every word shown for reading is decodable or a taught sight word; distractors are real words that differ by exactly one GPC; no exercise reveals its answer.
  - The core side gets `english-round.ts` / `english-mastery.ts`, or reuses `mastery.ts` with an `ENGLISH_*_LADDER`.
- **UI:**
  - An `ctx.runEnglish` exercise host mounting games from `src/ui/screens/english/games.ts` via an `EnglishGameFactory` contract (the `MathGameFactory` twin).
  - Input: `src/ui/components/letter-tiles` and `en-keyboard`. No focusable inputs, as always.
  - `island-nav.ts` gets a third case.
  - The world: `src/world/english-gen.ts` with sign blocks that know their word.
  - Hebrew strings in `src/i18n/english/`.
- **Shared, unchanged:** profile, hearts, XP, inventory, emeralds, achievements, streak, settings, timers (fuse), night creatures, bosses, villager quests, the share clip.
- **Parents' area:** progress per phonics unit, the "known words of 500" count with band split, the English voice check, the microphone switch (if approved), and the guide gets an English section in both copies.
- **Team:** a new **english-expert (Opus)** owns `src/english/**`, the word list, the phonics order and the story bank. The hebrew-expert reviews all new Hebrew strings. The others keep their roles.

## 10. Testing (when built)

The same bar as math:
- property tests over thousands of seeds for every generator
- decodability tests
- migration tests v2 → v3 with realistic fixtures
- island-switch tests across three islands (shared fields intact, each island's world kept)
- the new Latin-scope e2e guard
- e2e for every game through hooks and real taps on 360×640
- TTS stubs for both languages
- a fun review of screenshots by the game designer and a pedagogy review by the english-expert

## 11. Risks

- **Too school-like.** Mitigation: the readable world, the album, the 500 counter, short rounds and the same rewards as the other islands.
- **Missing English voice on a budget phone.** Mitigation: detect it, tell the parent, and hide the listening games.
- **Bare sounds** (§0.5).
- **Copyright of the band lists** (§2.4): we write our own list.
- **A third island multiplies the "which island am I on" hazard.** Mitigation: tests over random three-island switch sequences.
