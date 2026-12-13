# Pre-preview review (Task R), 2026-12-13

Reviewer: reviewer agent (read-only). Scope: the whole game as it stands in the working tree, reviewed against
`design/specs/2026-12-12-h-gram-concept.md`, the build plan (Global Constraints, Game rules, Interfaces),
`design/specs/game-rules-tuning.md` and the ADR index. Nothing was fixed or committed.

## Baseline

| Check | Result |
|---|---|
| `npx vitest run` | 46 files, 688 tests, all pass |
| `npx tsc --noEmit` | clean |
| `node scripts/check-no-latin.mjs` | OK |
| `npm run build` | OK. Main chunk 994 KB raw / 281 KB gzip (budget 900 KB gzip). Two INEFFECTIVE_DYNAMIC_IMPORT warnings (harmless). |
| `npx playwright test --workers=1 --output=/tmp/hg-review-out` | 66 passed (10.2 min), after a fresh `npm run build` |
| Bundle URL scan | Only the tesseract.js CDN defaults appear in the OCR chunk; they are overridden by `workerPath`/`corePath`/`langPath` in `src/platform/ocr.ts:94-98`. No other runtime URLs, no `localStorage`, no `fetch` in `src/`. |

Probes used (throwaway, outside the repo): `/tmp/hgprobe/*.test.ts` (vitest with a separate config, importing `src/` by absolute path) and `/tmp/hg-e2e-probe/orphan.spec.ts` (Playwright, reusing `tests/e2e/fixtures.ts`).

## Findings, most severe first

### R1. BLOCKER: a night mob whose item leaves the content pool can never be beaten, so the boss stays locked for good
- **Owner:** screens-dev (night/world flow, `src/ui/screens/night.ts`, `src/ui/flow.ts`), with game-designer (`src/core/scheduler.ts`) and screens-dev #2 (parents' list actions).
- **Where:**
  - `src/ui/screens/night.ts:20-21`: `fightMob` returns `'none'` silently when `ctx.content.get(itemId)` is undefined.
  - Nothing ever prunes `state.night.mobs`. The only mutations are `startNight` and `defeatMob` in `src/core/scheduler.ts:180-203`.
  - The parents' actions that remove items from the pool:
    - toggling a list off: `src/ui/screens/parents/lists.ts:21`, `list-edit.ts:60`
    - deleting a list: `lists.ts:27`
    - deleting an item: `list-edit.ts:77`
  - `ContentRegistry.get` (`src/content/registry.ts:22`) only knows items of *active* lists.
- **Scenario:**
  1. The child misses a parent-list word in a quest or mining round, and it becomes one of tonight's mobs.
  2. The parent finishes the week's list and switches it off or deletes it.
  3. The mob stays on the island and on the night screen, but tapping "fight" (or the 3D mob) does nothing. The night never ends.
  4. `mobsWaiting` stays true, so `bossReady` is false forever and tier-3+ drops stay halved (`economy.ts:110`). The goal chip says "fight the mobs" forever (`goals.ts:45`), and night music and visuals stay on.
  5. Reloading doesn't help.
- **Verified:** `/tmp/hg-e2e-probe/orphan.spec.ts`:
  - created a list through the real parents' UI, put its first item in `night.mobs`, switched the list off with the real toggle, then tapped "fight" on that mob card
  - `currentExercise()` stayed `null`
  - after `reopen()`, `night.mobs` still held the parent id and the goal chip was `data-goal="night"`
- **Fix direction:** prune `night.mobs` and `pendingMisses` against the content pool, either on every world mount / `refreshParentItems` or in `fightMob` when the item is missing (counting it as defeated), and end the night when the list empties.

### R2. MAJOR: a correct spelling covered by a word's variant is marked wrong inside sentences (bank and parent sentences)
- **Owner:** hebrew-expert (`src/content/bank/*`, `src/content/parse.ts`); possibly game-designer if solved in `matchesItem`.
- **Where:**
  - Bank:
    - `src/content/bank/meadow.ts:159` (`s-bread-table` "אמא שמה לחם על השולחן") has no `variants`, although the word `אמא` accepts `אימא` (`meadow.ts:102`).
    - The same applies to `src/content/bank/desert.ts:185` (`s-cookies-oven`).
  - Parent sentences: `src/content/parse.ts:137-138` builds multi-word pieces without carrying the per-word variants. For example, `הַכֹּל טוֹב` becomes "הכול טוב" without "הכל טוב", even though the single word `הַכֹּל` gets `variants: ['הכל']`.
  - Likewise `אִמָּא הָלְכָה לַגַּן` becomes "אמא הלכה לגן" with no `אימא` reading, even though `toFullSpelling('אִמָּא')` itself returns `אימא`.
- **Scenario:** in dictation, missing-word, find-mob fix or broken-ai, a child who writes `אימא` (the Academy full spelling, which the game accepts for the word) gets "wrong", loses a heart and sees red feedback.
- **Verified:** `/tmp/hgprobe/p2.test.ts` and `p3.test.ts`:
  - `checkAnswer(dictation of s-bread-table, 'אימא שמה לחם על השולחן')` returns `correct:false, diff:[0]`
  - the same word as hear-type returns `correct:true`
  - for the parent sentence "הכול טוב", the answer "הכל טוב" returns `correct:false`
- **Fix direction:** derive sentence variants from the word variants, either at match time (per word in `matchesItem` for sentences) or in the bank and `parse.ts`.

### R3. MAJOR: a failed read at boot silently starts a new game over the real save
- **Owner:** phone-dev (`src/data/save.ts`) + lead (`src/app/boot.ts`).
- **Where:**
  - `src/data/save.ts:289-293`: `loadState` returns `null` when the IndexedDB `get` throws, and no copy of the record is kept.
  - `src/data/save.ts:298-301`: it also returns `null` when `migrate` throws; a corrupt copy is kept in that case.
  - `src/app/boot.ts:58-59` treats `null` as "no save yet" and creates a fresh state. The first `store.update` then overwrites `main`.
- **Scenario:**
  1. A transient IndexedDB error on a budget phone with nearly full storage ("UnknownError" or "backing store") happens on launch.
  2. The child sees onboarding again, and their whole progress, world and parent lists are replaced on the first tap.
  3. For the migrate-failure path, a corrupt copy survives but nothing in the UI can restore it.
- **Verified:** code reading of both functions and the boot path. Not reproduced, since fake-indexeddb can't inject a read failure without patching.
- **Fix direction:**
  - distinguish "absent" from "unreadable"
  - on unreadable, retry once and then show a Hebrew error instead of starting fresh
  - never auto-save a fresh state over an existing `main` key without a copy

### R4. MAJOR (child UX): parent sentences have no length cap; over 90 characters a dictation can never be typed
- **Owner:** hebrew-expert (`src/content/parse.ts`) / screens-dev (`src/ui/screens/exercise.ts:216`, `TextBuffer(…, 90)`).
- **Scenario:**
  - A parent pastes a long line without full stops (common in OCR'd homework). It becomes one sentence item; the probe got 94 characters.
  - At dictation level the buffer stops at 90 characters, so the answer can never be complete. Every attempt is wrong and costs a heart.
  - It doesn't hard-lock, because a miss drops the item to missing-word, but the item ping-pongs between those two levels and keeps costing hearts.
- **Verified:** `/tmp/hgprobe/p3.test.ts`: `parseParentText(<long line>)` gives one `sentence` of length 94, and `TextBuffer` max is 90 (`exercise.ts:216`, `exercise-model.ts:37`).
- **Fix direction:** split or cap long sentences in `parse.ts` (for example 8 to 10 words, matching the bank's 3–8), and flag them in the review step.

### R5. MINOR: parent words with gershayim (צה״ל) can't be solved in scramble, hear-tiles or hear-type
- **Owner:** hebrew-expert (`parse.ts`) / game-designer (`generate.ts`) / screens-dev (keyboard).
- **Where:**
  - `letters()` (`src/core/hebrew.ts:55-64`) drops gershayim, so scramble tiles are `צ ה ל` while the answer is `צה״ל`.
  - The keyboard has a geresh key but no gershayim key (`src/ui/components/keyboard.ts:56-59`).
- **Scenario:** the item can never pass level 2 and each scramble attempt costs a heart. The feedback shows an empty diff: "you wrote צהל", with no highlighted letter.
- **Verified:** `/tmp/hgprobe/p3.test.ts`: scramble tiles were `["ה","צ","ל"]`, and both possible answers were marked wrong; `צהל` gave `diff:[]`.
- **Fix direction:** reject or flag gershayim words in `parse.ts`, or accept the answer without the gershayim.

### R6. MINOR: `דָּוִד` converts to "דווד" without a review flag
- **Owner:** hebrew-expert (`src/content/full-spelling.ts`, the `vav()` doubling rule).
- **Detail:** the Academy writes the name David as דוד in unvocalized text. The converter doubles the consonantal vav and does not flag it for review, so a child writing דוד is marked wrong.
- **Verified:** `/tmp/hgprobe/p2.test.ts`: `toFullSpelling('דָּוִד')` returns `{text:'דווד', review:false}`.
- **Fix direction:** add דוד to `EXCEPTIONS`.
- **Confidence:** medium. The Hebrew expert should confirm.

### R7. MINOR: Latin text can still reach the screen through parent input and file names
- **Owner:** screens-dev #2 (`src/ui/screens/parents/lists.ts:161-166`), screens-dev (`share.ts:57,67`), phone-dev.
- **Detail:**
  - The parse review panel echoes rejected lines verbatim, for example "hello".
  - The OCR result is put into the textarea as-is.
  - Downloaded backups and clips get `.json` / `.mp4` / `.webm` names, which Android shows in the download notification and the share sheet.
  - All of this is parent-facing and arguably acceptable, but strictly it breaks the "no Latin on screen" rule.
- **Verified:** code reading. The parse e2e (`parent-lists.spec.ts:28`) feeds Latin lines.
- **Fix direction:** show a count ("N lines were skipped") instead of the text.

### R8. MINOR: a "phantom" night consumes the day and awards `first-night`
- **Owner:** game-designer (`src/core/scheduler.ts:171-177`, `progression.ts:187`).
- **Detail:**
  - `shouldStartNight` checks *all* progress entries for due items, including items of deactivated or deleted parent lists.
  - `startNight` then finds no mobs in the content pool. It still sets `lastNightDay = today` with `active:false`.
  - Result: no night that day, and the `first-night` achievement ("a night happened and ended") fires for a night that never happened.
- **Verified:** code reading.

### R9. MINOR: the Android back button leaves the app; there is no history integration
- **Owner:** lead (`src/app/router.ts`).
- **Detail:** there is no `popstate`/`history` handling anywhere in `src/`. A child pressing system back to "get out of" an exercise or menu closes the installed PWA. Progress is flushed on `pagehide`, so nothing is lost, but it feels like a crash.
- **Verified:** grep for `popstate|history.`, which found no matches.

### R10. MINOR: the save and restore paths don't regenerate an all-air world
- **Owner:** screens-dev #2 (`src/ui/screens/parents/settings.ts:14-25`).
- **Detail:** `replaceState` loads `st.world` directly. If the restored backup's world was invalid, `migrate` substitutes `emptyWorld()` (`save.ts:230`), and the child sees no island until the next reload. Boot does regenerate in that case (`boot.ts:61`).
- **Verified:** code reading.

### R11. MINOR (real phone): Chrome on Android returns no voices on the first `getVoices()` call
- **Owner:** phone-dev (`src/platform/tts.ts:136-139`).
- **Detail:** `tts.available()` is synchronous. Onboarding step 1 (`onboarding.ts:55`) renders at boot, so it may show the "install a Hebrew voice" notice. The first round's specs may also be generated with `tts:false` (hear types replaced) before `voiceschanged` fires.
- **Verified:** code reading only. The e2e stub returns voices synchronously, so it can't show this. Add it to `design/real-phone-checklist.md`.

### R12. MINOR (bundle budget is close)
- **Detail:** the main chunk is 281 KB gzip, well inside the 900 KB budget. No action needed. Noted because the INEFFECTIVE_DYNAMIC_IMPORT warnings mean `settings.ts`'s dynamic imports of `core/state` and `world/gen` do nothing.

## Checked and found OK
- **Hearts at 0:** every entry point gates on hearts.
  - The mining button routes to recovery (`world.ts:80`).
  - `fightMob` refuses (`night.ts:22`) and `bossReady` requires ≥ 3.
  - Crafting and quest send the child to recovery on `mustRest`.
  - Recovery never costs hearts and loops until a correct answer.
  - Heart regen keeps hearts an integer in 0..5.
- **Schema round trip:** everything the game writes (heart regen, `stats.*`, `daily.minutes` fractions, achievements as timestamps, parent items from `parse`/`adoptItems`/`reparseItem`, `settings` slider floats) passes `validateState`. `session.*` is in-memory only (`src/ui/session.ts`) and never enters `SaveState`. The persistence and backup e2e specs pass.
- **Exercise overlay:**
  - no focusable inputs; `createTextLine` is a `div role=textbox aria-readonly`
  - every type has a way to submit; broken-ai always shows "skip" while listening
  - TTS and STT always resolve with timeouts
- **Find-mob and pick-correct:** the misspelling is checked against the item and its variants at sentence level (`generate.ts:227-240`, `:60`). Missing-letter options never form a variant (`generate.ts:181`), and the קופסה/קופסא case is handled.
- **Channel and storage:** the DB is `hgram-<channel>`; the SW `shouldHandle` excludes `/preview/` and `/guide/`, and cache names are prefixed by scope path. Both the offline and preview-namespace e2e specs pass.
- **Network:** OCR paths are local, and nothing else fetches.
- **Router:** screens never await navigation inside `mount`, so there are no queue deadlocks. `world` resets the stack.
