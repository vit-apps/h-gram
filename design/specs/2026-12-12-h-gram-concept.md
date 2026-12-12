# h-gram: Stage 1 Concept (gameplay, game concepts, architecture concepts)

Status: **approved for build** · Date: 2026-12-12 (approval context: see §15)
Next step after approval: Stage 2, a detailed design plus a step-by-step build plan (also needs approval). Then Stage 3: full implementation with nothing deferred.

Notation: **[USER]** means the user decided it. **[CALL]** means a builder/designer decision the user can override. Every [CALL] will also be recorded as a decision record (see §11).

---

## 1. Intent and why

Children around 4th grade who struggle with correct Hebrew spelling often avoid writing altogether: they speak to an AI assistant and let it write for them. They never practise the link between how a word sounds and how it is spelled, and because the AI is always right, they never feel their own mistakes.

h-gram is a phone game that makes spelling the raw material of something they already love: a blocky, Minecraft-like build-and-survive world **[USER: "go full on Minecraft", look and gameplay, without copying]**. A child spells to mine, craft, and defend; the world they build is the reason to keep spelling.

**The failure the user named [USER]:** the kids don't like using it. Fun is the first requirement, not a nice-to-have. A technically correct trainer that kids abandon is a failure.

## 2. Who it's for

- **The child:** 2nd- to 4th-grade spelling level (content starts at 2nd-grade words because some kids struggle) **[USER]**. Plays on their own phone **[USER: one phone = one kid]**. Plays Minecraft on Xbox and uses WhatsApp and video recording on the phone **[USER]**.
- **The parent:** adds the school's practice words and sentences (they arrive as text, and sometimes as a photo of a book page **[USER]**), checks progress, and reads a Hebrew guide.

## 3. Goals, non-goals, anti-goals

**Goals**
- Kids choose to play it, both as a 30–60 second moment and as a long session they don't want to leave **[USER]**.
- Measurable spelling improvement on words and short sentences, progressing from a missing letter to full dictation **[USER]**.
- Parents can feed in their own lists, including from a photo.

**Non-goals**
- No accounts, no server, no cloud sync, no multiplayer, no ads, no store or in-app purchases **[CALL]**.
- No nikud shown to the child (for now) **[USER: skip nikud, may revisit]**.
- No support for browsers other than Chrome (Android first; desktop Chrome works but isn't the target) **[USER: Chrome]**.

**Anti-goals (these would make it a failure even if it "works")**
- It feels like homework or a test.
- Mistakes feel humiliating or destroy what the child built.
- The phone's keyboard autocorrect does the spelling for them (see §9.4).
- Any English visible in the game **[USER]**.
- Copied Minecraft assets, names, or branding (legal risk) **[CALL]**.

## 4. Constraints (from the brief) [USER]

1. The repo lives in the `vit-apps` org on github.com (`gh` is already authenticated as `vvainer`; org access to be verified at repo creation).
2. Deployed with GitHub Pages from `/docs` on the default branch.
3. Fully Hebrew, RTL only, mobile first. Nothing in English except the URL.
4. All graphics are embedded or vector, generated in code. No image files taken from elsewhere.
5. All storage is local on the device.
6. Hebrew docs for parents. Parents can provide word and sentence lists.
7. Three stages, each approved before the next. Stage 3 is complete, with no deferred steps.
8. Opus 5.5 handles the complex steps and orchestration; Sonnet 5.5 handles the rest where relevant.
9. A defined agent team plus workflow is part of the architecture and is reused for future improvements.
10. All decisions are fully documented.

## 5. The game

### 5.1 World view: 3D floating island [USER: option B]
The world is a floating blocky 3D island (a diorama). The child rotates it with one finger, zooms with two, taps a face to place the selected block, and long-presses to break one. Their character (a blocky avatar with selectable skins) walks to where they tap. A day/night sky cycles. The art is original voxel art drawn in code, with familiar cues (grass-topped dirt, planks, stone, ores, hotbar, hearts, XP bar, grey stone buttons) but no copied textures or names.

### 5.2 Core loop
Spell → earn materials → craft and build your island → the island creates new wants (new areas, items, creatures, night threats) → spell more.

### 5.3 Modes, each mapped to a familiar concept [USER approved the mapping]

| Concept | In h-gram |
|---|---|
| **Mining** ⛏ | The short session: a round of about 5 exercises (30–60 s). Each correct answer breaks a block and drops a material. Harder items drop rarer material: wood → stone → iron → gold → diamond. |
| **Crafting** 🧰 | Recipes (door, bed, torch, ...) need materials **plus** writing the item's name after hearing it. |
| **Creative building** 🏗 | Placing blocks freely on the island. No exercises; pure reward. This drives the long sessions. |
| **Night & mobs** 🌙 | Words the child got wrong come back at night as mobs (original creatures). Spelling the word correctly defeats it. This is the hidden spaced-repetition engine. |
| **Biomes / dimensions** 🗺 | The level structure: meadow (2nd grade) → forest → desert → mountains → caves → fiery dimension (4th grade+). Each is unlocked by progress and adds new blocks, recipes and mobs. |
| **Villagers & trades** 🧑‍🌾 | Quests built from the parent's lists, e.g. "the villager needs these 8 words; the reward is an emerald". |
| **Boss** 🐉 | Ends each biome: a mixed challenge that includes sentence dictation. Beating it unlocks the next biome and a new skin. |
| **Achievements, skins, pets** 🏆 | "10 days in a row", "first diamond", etc. Cosmetic only. |
| **Sharing** 📹 | An in-world camera records a short tour clip of the island; the child sends it with the phone's share sheet (e.g. to WhatsApp). Nothing is uploaded by us; sharing is always the child's action. |

### 5.3a Building economy [CALL]
Survival-style building: placing a block uses one from the inventory, so long build sessions keep pulling the child back into short mining rounds. Common blocks (dirt, grass, wood) drop generously so building never stalls. Rare blocks and crafted items are the real goals.

### 5.3b Night and mobs [CALL]
- "Night" is the in-game sky cycle. A night falls when a play session starts after a break (at most once per real day), and also whenever about 5 missed words have piled up.
- Mobs gather at the island's edge. An undefeated mob never destroys anything, but while mobs are waiting the biome's boss stays locked and rare-ore drops are halved. That gives tension without loss.
- Spaced repetition runs on real time underneath: each word has a next-due date, and due words are what spawn mobs.

### 5.4 Hearts and mistakes [USER]
- A mistake costs one heart, and the word joins tonight's mobs.
- A heart is earned back with a **recovery exercise** ("golden apple"). **[CALL]** It uses the word just missed, in an easier form (missed שולחן at dictation → recover with ש_לחן as missing-letter).
- At zero hearts, nothing is lost. **[CALL]** The game says the character needs rest and moves straight to a recovery exercise. Built things and items are never taken away. Hearts can't be bought with items, only earned by spelling.

## 6. Exercise ladder [USER approved]

From easiest to hardest:

1. **Missing letter:** ב_ת, pick from 2–4 tiles.
2. **Which is right?** Tap the correct one of 2–3 spellings.
3. **Scrambled tiles:** build the word from shuffled letters.
4. **Sound-alike traps:** ט/ת, כ/ק, ס/שׂ, א/ע, ח/כ, ו/ב, final letters ך ם ן ף ץ, matres lectionis (מלא/חסר).
5. **Hear → tiles:** the phone says the word; build it from tiles with decoys.
6. **Hear → type:** type the word on the in-game keyboard.
7. **Find the mob:** a sentence hides one misspelled word; find it and fix it.
8. **Missing word:** complete a sentence by writing the word you hear.
9. **Dictation:** hear a short sentence and write all of it.
10. **Broken AI:** the child says a sentence; a robot "transcribes" it with planted errors; the child fixes the robot. This flips their AI habit into practice. **[CALL] Scripted:**
    - The robot first says a sentence from the bank, and the child repeats it into the mic, as if talking to the robot.
    - The robot "types" that known sentence with planted errors, so the answer key is always the bank sentence. Speech recognition only adds to the fun. It never grades.
    - The typing fallback works the same way, minus the mic.

**Adaptivity [CALL]:** each word has a mastery level. A word climbs the ladder as the child succeeds and drops back a step after mistakes. New words come in gradually. Missed words are rescheduled (night mobs, spaced repetition). Placement is automatic, so a struggling child stays at easy steps without ever seeing a "you're behind" message.

## 7. Content

- **Built-in word bank [CALL]:** about 800 words and about 250 short sentences, from 2nd-grade to 4th-grade-plus difficulty. Each is tagged by grade band, biome and spelling pattern (which trap it trains). Words can be "craftable": an item name tied to a recipe or block.
- **Correctness is critical:** every item is written and checked by the Hebrew language & teaching agent, then cross-checked by the reviewer.
- **Hidden pronunciation [CALL]:** built-in items store a vocalized (nikud) form used only to feed the speech voice, so ambiguous words (ספר: sefer/sapar) are read correctly. It is never displayed. The format keeps nikud available, so turning on displayed nikud later is a small change **[USER: may decide later]**.

## 8. Parents' area

- **Entry:** behind a simple adult check (a small arithmetic question) **[CALL]**.
- **Adding lists:**
  - Paste or type. The app splits it into words and sentences and shows an editable list.
  - Photo of a book page. Hebrew text recognition runs **on the phone** (Tesseract.js with the Hebrew model, served from our own site and loaded only in the parents' area). The result is always an editable list to fix and approve. Fallback: paste text copied from the phone's camera text feature **[CALL]**.
- **Pronunciation check:** while approving, the parent hears each item. If the phone's voice gets it wrong, the parent taps "record" and says it; that recording is played instead **[CALL]**.
- **Lists in the game:** they become villager quests and are mixed into mining rounds with extra weight **[CALL]**.
- **Progress:** words mastered, words that are hard, time played and streaks, by spelling pattern.
- **Backup:** "save backup to file" and "restore from file", so progress survives a new phone (storage is local only) **[CALL]**.
- **Hebrew guide:** built into the app and also as a page in the repo. It covers how the game teaches, how to add lists, and how to read progress **[USER: Hebrew docs]**.

## 9. Architecture concepts

### 9.1 Stack [CALL]
- TypeScript + Vite, built into `/docs` (the build output is committed, because Pages serves `/docs`).
- three.js for the 3D island, bundled (no CDN).
- Plain DOM + CSS for screens and exercises, RTL-native (`dir="rtl"`, logical CSS properties).
- Vitest for logic, Playwright (Chromium, Android phone emulation, touch) for end-to-end and screenshot testing.

### 9.2 App shell [CALL]
- An installable app with offline support: a manifest and a service worker. It opens full-screen from the home screen.
- No network calls at runtime except Chrome's own speech recognition (§9.5).

### 9.3 Storage [USER: local only] [CALL: mechanism]
- IndexedDB holds the world, progress, parent lists and parent recordings. Persistent storage is requested so Chrome won't evict it.
- The live and preview builds share the same origin (`vit-apps.github.io`), so storage is namespaced per build (live vs. preview) to keep them apart. This also isolates h-gram from other `vit-apps` apps on that origin.

### 9.4 In-game Hebrew keyboard [CALL]
A blocky custom on-screen keyboard. The phone's keyboard is never opened for exercises, because its autocorrect and suggestions would do the spelling for the child (an anti-goal).

### 9.5 Speech [CALL]
- **Voice output:** Chrome's built-in Hebrew speech voice, fed the hidden nikud form; parent recordings override it.
- **Voice input (only for exercise 10, "Broken AI"):** Chrome's speech recognition. Note: on Android, Chrome may send the audio to Google to transcribe; nothing is stored. A typing fallback is always available, and the parent can turn voice input off.

### 9.6 Graphics and sound [USER: generated/vector] [CALL: method]
- Block textures are pixel patterns defined in code and drawn to canvas textures for three.js. UI art (mobs, items, icons, skins) is SVG in code.
- A blocky Hebrew pixel font is designed in code, since few blocky Hebrew fonts exist.
- Sound effects and music are synthesized with Web Audio.

### 9.7 Sharing clip [CALL]
The island canvas is recorded with MediaRecorder (MP4 preferred for WhatsApp) and handed to the phone's share sheet.

### 9.8 Testing strategy [CALL]
- Unit tests cover the rules: hearts, mastery, scheduling, rewards, unlocks, list parsing.
- End-to-end tests run in an emulated Android phone with touch.
- Screenshots are reviewed at each step for layout and RTL.
- An automatic "no Latin letters visible" check runs on every screen.
- Test builds expose a hidden control interface so tests can query the 3D world state.
- CPU throttling approximates a mid-range phone.
- What can't be automated (real Hebrew voice quality, microphone, WhatsApp share, real book photos, real phone performance, fun) goes on a short **real-phone checklist** the user runs at each approval.

### 9.9 Repository layout [CALL]
- `/docs` holds only the published site (live game, `/docs/preview/`, and the Hebrew parent guide).
- `/design` holds specs, plans and decision records. It is never published.
- Source, tests, and agent and workflow definitions sit in the usual places.

## 10. Release flow [USER: try and approve first]

1. Each finished change is built into `/docs/preview/` and published there, showing a "תצוגה מקדימה" label and using separate storage.
2. The user tries it (with the real-phone checklist) and approves.
3. Only then is the same build promoted to the live `/docs` root.

## 11. Agent team and workflow (part of the architecture)

The agents are defined in the repo (Claude Code agent files), so they serve the initial build and every later improvement.

| Agent | Model | Owns |
|---|---|---|
| Lead / orchestrator | **Opus 5.5** | Planning, splitting work, integration, decision log |
| Game designer | **Opus 5.5** | Mechanics, rewards, progression, "is it fun" reviews |
| Hebrew language & teaching expert | **Opus 5.5** | Word bank, levels, spelling traps, hidden nikud, correctness of all Hebrew |
| 3D world developer | **Opus 5.5** | Island renderer, touch controls, phone performance |
| Reviewer | **Opus 5.5** | Reviewing every change against the design and decisions |
| Screens developer | Sonnet 5.5 | Menus, exercises, keyboard, parents' area, RTL |
| Phone features developer | Sonnet 5.5 | Storage, offline, backup, OCR, speech, share clip |
| Block artist | Sonnet 5.5 | Textures, mobs, skins, pixel font, all in code |
| Sound designer | Sonnet 5.5 | Synthesized effects and music |
| Tester | Sonnet 5.5 | Phone tests, screenshot review, test→fix loops |
| Writer | Sonnet 5.5 | Hebrew parent guide, decision records |

**Workflow (one saved command, the same for the first build and for improvements):**
1. The user describes the request.
2. The designer and the language expert shape it.
3. It is written up as a decision record plus a plan.
4. The developers build in parallel.
5. The tester runs test → fix → test until clean.
6. The reviewer checks it.
7. It is built to `/docs/preview/`.
8. The user tries it and approves.
9. It is promoted to live.

**Decision records [USER: all decisions documented]:** one short record per decision under `/design/decisions/`, giving the context, the options considered, the choice, who decided ([USER] or [CALL]) and the consequences. The developer-facing design docs are written in English; everything the child or parent sees is Hebrew **[CALL]**.

## 12. Risks to verify early in Stage 2

These are things we can't know yet. Each gets a quick spike, with fallbacks ready:

| Risk | Fallback |
|---|---|
| How well Chrome's Hebrew voice on Android reads nikud-fed text | Expand the parent recording flow; prefer unambiguous built-in words |
| Whether Hebrew speech recognition works and is acceptable | Typing-only "Broken AI" |
| MP4 recording plus WhatsApp share on Android Chrome | WebM, or save the clip to the gallery for manual sending |
| OCR quality on real book photos | Better image pre-processing (crop/contrast); paste fallback |
| three.js island performance on a mid-range phone | Smaller island chunks, merged meshes, lower pixel ratio |

## 13. Left to the builder (Stage 2 detail)

The exact recipes and economy numbers, the biome list details, the mob and character designs, the keyboard layout specifics, the scheduling parameters, screen-by-screen layouts, the save schema, test inventory and the agent prompt texts.

## 14. Summary of [CALL] decisions for the user to check

- Game display name, proposed: **בונים מילים**.
- Zero hearts never loses items; hearts are never bought.
- Recovery uses the missed word in an easier form.
- About 800 words and about 250 sentences built in.
- Hidden nikud is used only for the voice.
- Parent gate is an arithmetic question.
- Parent recordings override the voice.
- Backup to file.
- Custom in-game keyboard (no phone keyboard in exercises).
- Chrome speech recognition for "Broken AI", with a typing fallback and a parent switch.
- TypeScript + Vite + three.js, build committed to `/docs`.
- Preview at `/docs/preview/` with separate storage.
- `/design` folder for specs and decision records, in English.
- No store, ads, accounts or multiplayer.

## 15. Answers from the builder check and approval context (2026-12-13, 00:27)

| Question | Answer |
|---|---|
| Spelling standard | **[USER]** The Academy's full spelling (כתיב מלא) is the answer key; common accepted variants (e.g. אמא/אימא) are also correct; nikud in parent input is stripped from display and kept as the hidden pronunciation. |
| Who checks the built-in Hebrew | **[USER]** The agents produce the bank; the user reviews it from a generated review list (`design/content-review/`). |
| Where parents add lists | **[USER]** On the child's phone only. No cross-phone transfer for now. |
| Target devices | **[USER]** Samsung Galaxy S21, but every Android child in the class should be able to play. This means budget Android phones (e.g. Galaxy A-series, 3–4 GB RAM) are the performance floor. iPhone is rare and out of scope. |
| Preview cadence | **[USER]** The user went to sleep expecting "a great game in the morning". Interpreted as authorization to complete Stage 2 and Stage 3 overnight without waiting for approval. **The Stage 2 design is self-approved by the lead (recorded in a decision record).** Everything is published to `/docs/preview/` only. Promotion to live waits for the user. |
| Building economy, night, Broken AI | **[CALL]**, see §5.3a, §5.3b, §6 item 10. |

GitHub: `vvainer` is an **admin** of `vit-apps`. The org already hosts `vit-apps/geo` on the same Pages origin, so per-app storage namespacing (§9.3) is required, not optional.
