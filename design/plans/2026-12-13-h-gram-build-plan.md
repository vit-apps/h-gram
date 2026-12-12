# h-gram Build Plan (Stage 2: detailed design + step-by-step)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the complete Hebrew Minecraft-style spelling game "בונים מילים" (installable PWA, Chrome Android) to `vit-apps.github.io/h-gram/preview/`, with the agent team and the improvement workflow living in the repo.

**Architecture:**
- **Pure TypeScript core** (`src/core`): rules, scheduling, exercise generation and checking. No DOM.
- **three.js island view** (`src/world`) behind the `WorldView` interface.
- **Plain-DOM RTL screens** (`src/ui`) run by an app shell (`src/app`) that owns the store, router and services.
- **Platform adapters** (`src/platform`, `src/data`): IndexedDB, TTS, STT, OCR, share and PWA, each behind small interfaces.
- **Code-generated art and audio** (`src/art`, `src/font`, `src/audio`).

**Tech Stack:** TypeScript 7 (tsgo), Vite 8, three 0.187, tesseract.js 7 (Hebrew model self-hosted), Vitest 5 + fake-indexeddb, Playwright 1.66 (Pixel 7 emulation), opentype.js 1.3 (build-time pixel font).

**Spec:** `design/specs/2026-12-12-h-gram-concept.md` (approved). This plan is the Stage 2 detailed design; its approval context is in ADR-0001.

**Shared contracts (already in the repo, read them first):** `src/core/types.ts`, `src/app/contracts.ts`, `src/art/types.ts`.

## Global Constraints

- Every user-visible string is Hebrew; no Latin letters on any screen, `aria-label`, `title`, `alt`, manifest `name`/`short_name`/`description`, or page `<title>`. Digits 0-9 are allowed. All strings live in `src/i18n/*.ts`.
- `<html lang="he" dir="rtl">`; CSS uses logical properties (`margin-inline-start`, not `margin-left`).
- Mobile first. The design viewport is 360×740 CSS px (budget Android) up to 412×915 (Pixel 7 / S21). Every screen must work at 360×640 without horizontal scroll.
- Graphics come only from code: SVG strings, canvas-drawn pixel patterns, three.js geometry. No external image, font or audio files. The only binary assets are the self-hosted Tesseract worker/core/`heb.traineddata` and the build-generated pixel font and PWA icon PNGs.
- No network at runtime except Chrome's speech recognition (Broken AI, parent-switchable). No CDNs, no analytics.
- All storage is IndexedDB, namespaced `hgram-<channel>`. The channel is detected at runtime: path contains `/preview/` → `preview`; `localhost`/`127.0.0.1` → `dev`; else `live`.
- Answer key is כתיב מלא (Academy full spelling). `variants` are also accepted. Nikud is never displayed.
- Exercise letters use a clear sans font stack `"Noto Sans Hebrew", "Rubik", "Arial Hebrew", Arial, sans-serif`. The pixel font is for titles/HUD only (ADR-0009).
- Exercises never open the OS keyboard: no focusable `<input>`/`<textarea>` inside exercises. The in-game `HebrewKeyboard` only.
- Performance floor: 30 fps on the island in the `budget` emulation (4× CPU throttle). JS bundle (excluding tesseract) ≤ 900 KB gzip. Tesseract loads only inside the parents' photo screen.
- Original art and names only. Never the words Minecraft, Creeper, Steve, Enderman, Notch, Mojang, or their Hebrew transliterations.
- Developer docs are English; parent guide and everything in-app are Hebrew.

## Review Focus

The inputs most likely to bite a real child or parent that no feature test naturally covers:
1. **Parent paste with nikud, punctuation, numbering, bullets, mixed Latin, or blank lines** ("1. שֻׁלְחָן," / "• כיסא" / "hello"). Expected: clean Hebrew items; nikud moved to `speak`; Latin-only lines rejected with a Hebrew notice; duplicates merged. → `tests/content/parse.test.ts` (Task B3).
2. **The child answers with a final-letter error or a variant** ("שלחנ" vs "שולחן"; "אימא" for "אמא"). Expected: wrong for final-letter errors (that's a trap we teach), correct for listed variants, diff highlights the right letter. → `tests/unit/core/check.test.ts` (Task A3).
3. **No Hebrew TTS voice on the phone.** Expected: hear-* exercises are replaced by the nearest visual type; the parents' home shows a Hebrew notice on installing a Hebrew voice; the game never dead-ends. → `tests/unit/core/generate.test.ts` (A3) + `tests/e2e/no-voice.spec.ts` (Task G2).
4. **The app is killed mid-round or the storage write fails** (tab discarded, quota). Expected: progress is saved after every exercise (debounce ≤ 500 ms plus flush on `visibilitychange`); reopening resumes at the world screen with hearts and inventory intact; a failed write shows no crash. → `tests/unit/data/save.test.ts` (Task F1) + `tests/e2e/persistence.spec.ts` (G2).
5. **Hearts at 0 while mobs or the boss are pending.** Expected: the rest screen appears and leads to recovery; mobs and the boss can't be fought until hearts > 0; nothing is lost. → `tests/unit/core/hearts.test.ts` (A2) + `tests/e2e/hearts.spec.ts` (G2).

---

## Game rules (detailed design; owned by the game designer, numbers are tunable)

**Mastery ladder.** Words use `WORD_LADDER`, levels 0–5; sentences use `SENTENCE_LADDER`, levels 0–3. `sound-alike` (word level 3) is used only if the item has a trap tag other than `basic`/`prefix`/`plural-suffix`; otherwise level 3 renders as `scramble`.
- **Correct:** `streak+1`; at `streak ≥ 2` the level goes up by 1 (capped) and the streak resets; `box = min(5, box+1)`; `due = now + INTERVAL[box]`.
- **Wrong:** `level = max(0, level-1)`, `streak = 0`, `box = 0`, `due = now + INTERVAL[0]`, and the id is added to `night.pendingMisses`.
- **Fast-track:** on an item's very first attempt, if the answer is correct and took under 8 s, `level += 2`. Capable kids skip ahead without any "test" feeling.
- `INTERVAL = [10 min, 1 d, 2 d, 4 d, 8 d, 16 d]`.

**Round composition** (`buildRound`, size 5), in priority order without duplicates:
1. Up to 2 due items.
2. Up to 2 items from active parent lists (when any are active).
3. Up to 1–2 new items: never seen, current biome, lowest grade first.
4. Fill with in-progress items from unlocked biomes, 70% current biome.

The exercise type is `ladder[level]`.

**Drops.** Every correct mining answer drops material based on the item's tier, where `tier = gradeIndex + floor(level/2)`:
- tier 0–1 → biome common block (grass/dirt/wood/sand/snow/stone), ×3
- tier 2 → stone/planks ×2, plus a coal chance of 30%
- tier 3 → iron 1, 40%; else stone ×2
- tier 4 → gold 1, 40%; else iron
- tier 5+ → diamond 1, 25%; else gold

A perfect round (5/5) adds a bonus of +1 rarest material dropped that round and +1 apple. A pickaxe in the inventory adds +1 count to every drop. Mob defeat gives +3 XP and an item drop from the current biome table. XP: correct answer +2, perfect round +5. XP level = `floor(sqrt(xp/10))` (cosmetic).

**Hearts.**
- Max 5. `heartsAtStake` is true in mining, crafting, mob, boss and quest.
- A wrong answer loses 1 heart, unless a shield is owned and this is the first mistake of the round.
- After a heart loss, the game offers "תפוח זהב": an optional recovery exercise, `recoveryType = ladder[max(0, level-2)]`, using the missed item. If correct, +1 heart.
- At 0 hearts, the `recovery` screen is forced ("הדמות צריכה לנוח"). It runs recovery exercises until hearts reach 1 (no heart is lost in recovery).
- Mobs and the boss can't be engaged while hearts = 0.

**Night.**
- `shouldStartNight` is true when either:
  - a session starts (first world-screen mount after more than 30 min since `lastPlay`), `lastNightDay !== today`, and at least 1 item is due; or
  - `pendingMisses.length ≥ 5`.
- `startNight`: `mobs` = `pendingMisses` ∪ the most-overdue due items, max 6. It sets `lastNightDay` and clears `pendingMisses` of the ids it used.
- Each mob uses its item's current `ladder[level]` exercise. When all mobs are defeated, day returns.
- While mobs remain: the boss is locked and tier-3+ drops are halved.

**Boss.** Ready when at least `bossThreshold` (see the biome table) of the current biome's built-in items are at level ≥ 2, there are no mobs, and hearts ≥ 3. A boss fight is 6 exercises: 2 word items at `hear-type`, 2 sentence items at their level, and 2 at `dictation`. 4 or more correct wins: the next biome unlocks, `expandForBiome` runs, the reward skin is granted and the `victory` sfx plays. Losing costs nothing extra beyond hearts; the boss can be retried.

**Crafting.** The child picks a recipe that's affordable from the inventory. The exercise is `hear-type` for the recipe word (or `hear-tiles` if that word's level < 4). Correct → pay the cost and add `yields`. Wrong → no cost is paid, a heart is lost, and the word is queued as a miss.

**Building.** `place` takes 1 of the selected hotbar block (it needs a count > 0). `break` returns 1 of that block to the inventory, with no exercise. Breaking the island's bottom layer (y=0) isn't allowed.

**Quests (villager).** The villager is visible when an active parent list has `questDone=false`. A quest round = up to 8 items from that list (two rounds of 4). Finishing gives +1 emerald and `quest-done`; the list's `questDone` is set to true. Emeralds can be traded at the villager: 1 emerald → 4 of any unlocked rare block, or a skin from {ninja, astronaut} for 5 emeralds.

**Achievements:** the trigger conditions match the ids in `types.ts`. Each one shows a toast and plays `unlock`.

**Streaks:** `streakDays` goes up on the first exercise of a new local day if `lastPlayDay` was yesterday, and resets to 1 otherwise.

## Biomes, content volume, recipes (contract between content and rules)

| Biome | order | grades | new blocks | boss | reward skin | words / sentences |
|---|---|---|---|---|---|---|
| meadow | 0 | [2] | grass dirt stone wood planks leaves flower crafting-table door bed torch fence | treant | explorer | 130 / 20 |
| forest | 1 | [2,3] | chest bookshelf wool-white wool-red wool-blue wool-yellow | stone-giant | knight | 140 / 40 |
| desert | 2 | [3] | sand sandstone cactus glass brick | sand-worm | desert-runner | 140 / 45 |
| mountains | 3 | [3,4] | snow ice iron-ore iron-block lantern | yeti | mountain-climber | 140 / 50 |
| caves | 4 | [4] | coal-ore gold-ore gold-block glow-stone | cave-dragon | miner | 130 / 50 |
| fire | 5 | [5] | lava-rock diamond-ore diamond-block emerald-block | fire-king | fire-hero | 120 / 45 |

`bossThreshold`: meadow 0.35, other biomes 0.5 (lowered from 0.6 on the game designer's pacing analysis; see design/specs/game-rules-tuning.md). Boss win = 4 of 6. `classic` is the starting skin; `ninja` and `astronaut` come from emerald trade, and `astronaut` is also granted by `all-biomes`.

Recipes (`src/content/recipes.ts`). The word ids must exist in the bank with a matching `craftId`.

| id | word | cost | yields | biome |
|---|---|---|---|---|
| planks | קרשים | wood 1 | 4 | meadow |
| crafting-table | שולחן | planks 4 | 1 | meadow |
| door | דלת | planks 6 | 1 | meadow |
| bed | מיטה | planks 3, string 3 | 1 | meadow |
| torch | לפיד | stick 1, coal 1 | 4 | meadow |
| fence | גדר | planks 2, stick 2 | 3 | meadow |
| chest | תיבה | planks 8 | 1 | forest |
| bookshelf | ספרייה | planks 6 | 1 | forest |
| wool-white | צמר | string 4 | 1 | forest |
| wool-red | אדום | wool-white 1, flower 1 | 1 | forest |
| wool-blue | כחול | wool-white 1, flower 1 | 1 | forest |
| wool-yellow | צהוב | wool-white 1, flower 1 | 1 | forest |
| pickaxe | מכוש | stick 2, stone 3 | 1 | forest |
| glass | זכוכית | sand 2, coal 1 | 2 | desert |
| brick | לבנים | dirt 2, stone 1 | 2 | desert |
| sword | חרב | stick 1, iron 2 | 1 | mountains |
| lantern | פנס | iron 1, torch 1 | 1 | mountains |
| iron-block | ברזל | iron 9 | 1 | mountains |
| shield | מגן | planks 6, iron 1 | 1 | mountains |
| gold-block | זהב | gold 9 | 1 | caves |
| diamond-block | יהלום | diamond 9 | 1 | fire |

`stick` and `string` are drop-only materials. Meadow drops: wood/leaves give a stick 50% of the time; flower gives string 30%; coal appears from tier 2 on.

## File structure and ownership

Each agent edits only its own paths. `src/core/types.ts`, `src/app/contracts.ts` and `src/art/types.ts` are lead-owned; any change goes through the lead.

| Path | Owner agent |
|---|---|
| `src/core/**` (except types.ts), `tests/unit/core/**`, `design/specs/game-rules-tuning.md` | game-designer (Opus) |
| `src/content/**`, `tests/content/**`, `scripts/gen-content-review.mjs`, `design/content-review/**` | hebrew-expert (Opus) |
| `src/world/**`, `tests/unit/world/**` | world-dev (Opus) |
| `src/art/**`, `src/font/**`, `scripts/gen-font.mjs`, `scripts/gen-icons.mjs`, `public/icons/**` | block-artist (Sonnet) |
| `src/audio/**`, `tests/unit/audio/**` | sound-designer (Sonnet) |
| `src/data/**`, `src/platform/**`, `public/sw.js`, `public/manifest.webmanifest`, `public/ocr/**`, `scripts/publish-preview.mjs`, `scripts/promote.mjs`, `scripts/fetch-ocr-assets.mjs`, `tests/unit/data/**`, `tests/unit/platform/**` | phone-dev (Sonnet) |
| `src/ui/components/**`, `src/ui/screens/*.ts` (game), `src/ui/styles.css`, `src/i18n/he-game.ts` | screens-dev (Sonnet) |
| `src/ui/screens/parents/**`, `src/i18n/he-parent.ts` | screens-dev (Sonnet, second instance) |
| `src/app/**` (except contracts.ts), `src/main.ts`, `index.html`, `src/i18n/he.ts` | lead (integration, Opus) |
| `tests/e2e/**`, `scripts/check-no-latin.mjs` | tester (Sonnet) |
| `docs/guide/**`, `src/ui/screens/parents/guide-content.ts`, `design/decisions/**`, `design/real-phone-checklist.md` | writer (Sonnet) |
| `.claude/**`, `CLAUDE.md`, `design/plans/**` | lead |

## Interfaces (exact names; every task's "Produces" block must match these)

**core** (pure; all exported from the named files):
- `core/rng.ts`: `createRng(seed: number): Rng`
- `core/hebrew.ts`:
  - text clean-up: `stripNikud(s): string`, `hasNikud(s): boolean`, `normalizeWord(s): string`, `normalizeSentence(s): string`, `letters(s): string[]`, `words(s): string[]`
  - final letters: `FINALS: Record<string,string>` (non-final→final), `toFinalForm(word): string`
  - `CONFUSABLES: Record<string, string[]>`
  - `isHebrewOnly(s): boolean`
  - matching and diffs: `matchesItem(answer, item: ContentItem): boolean`, `diffLetters(expected, actual): number[]`, `diffWords(expected, actual): number[]`
- `core/mastery.ts`: `INTERVALS_MS: readonly number[]`, `ladderFor(item): readonly ExerciseType[]`, `exerciseTypeFor(item, p?: ItemProgress): ExerciseType`, `newProgress(now): ItemProgress`, `applyOutcome(p, item, correct, timeMs, now): ItemProgress`, `recoveryType(item, p): ExerciseType`
- `core/exercises/generate.ts`: `generateExercise(item, type, ctx: { rng: Rng; pool: ContentItem[]; tts: boolean }): ExerciseSpec`
- `core/exercises/check.ts`: `checkAnswer(spec, answer: ExerciseAnswer, item): CheckResult`
- `core/exercises/misspell.ts`: `misspell(word, tags: SpellTag[], rng): string`
- `core/scheduler.ts`: `dueItems(state, content: ContentItem[], now): string[]`, `buildRound(state, content, rng, now, opts?: { size?: number; listId?: string }): string[]`, `shouldStartNight(state, now, sessionStart: boolean): boolean`, `startNight(state, content, now): void`
- `core/economy.ts`: `rollDrop(item, p, state, rng): { id: InventoryId; count: number }[]`, `canCraft(state, recipe): boolean`, `payRecipe(state, recipe): void`, `addInv(state, id, n): void`, `takeInv(state, id, n): boolean`, `perfectRoundBonus(drops, state): { id: InventoryId; count: number }[]`
- `core/hearts.ts`: `loseHeart(state, ctx: { shieldUsedThisRound: boolean }): { lost: boolean; shieldUsed: boolean }`, `gainHeart(state): void`, `mustRest(state): boolean`
- `core/progression.ts`: `bossReady(state, content, biomes): boolean`, `bossExercises(state, content, rng): { itemId: string; type: ExerciseType }[]`, `winBoss(state, biomes): { unlocked: BiomeId | null; skin: SkinId }`, `recordExercise(state, outcome: ExerciseOutcome, now): void` (stats/daily/streak/progress), `checkAchievements(state): AchievementId[]` (newly earned; also writes them)
- `core/state.ts`: `createInitialState(now, world: WorldSave): SaveState`, `todayKey(now): string`

**content:**
- `content/bank-words.ts`: `export const WORDS: WordItem[]`
- `content/bank-sentences.ts`: `export const SENTENCES: SentenceItem[]`
- `content/recipes.ts`: `export const RECIPES: Recipe[]`
- `content/biomes.ts`: `export const BIOMES: BiomeDef[]`
- `content/registry.ts`: `createContentRegistry(): ContentRegistry`
- `content/parse.ts`: `parseParentText(text, listId): { items: ContentItem[]; rejected: string[] }`
- `content/tags.ts`: `detectTags(text): SpellTag[]`

**world:**
- `world/blocks-index.ts`: `BLOCK_IDS: BlockId[]` (index+1 = byte value), `blockToByte`, `byteToBlock`
- `world/gen.ts`: `generateIsland(seed): WorldSave` (32×16×32; initial meadow island radius ≈ 7; avatar at center), `expandWorld(world, biome, seed): WorldSave`
- `world/view.ts`: `createWorldView(art: ArtLibrary): WorldView`

**art:** `art/index.ts`: `export const ART: ArtLibrary`; `art/ui.ts`: `logoSvg()`, `heartSvg(full: boolean)`, `robotSvg(mood: 'idle'|'talk'|'broken')`, `villagerPortraitSvg()`, `mobPortraitSvg(kind)`, `bossPortraitSvg(kind)`, `skinPreviewSvg(skin)`, `stoneButtonBg()` (CSS data URL), `bgPatternCss(biome)`
**font:** `src/font/pixel-hebrew.woff2`, built by `scripts/gen-font.mjs`, plus `src/font/font.css` (`@font-face` family `HgramPixel`).
**audio:** `audio/index.ts`: `createAudio(): Audio`
**data:**
- `data/db.ts`: `openDb(channel): Promise<IDBDatabase>`
- `data/save.ts`: `loadState(db): Promise<SaveState | null>`, `saveState(db, s): Promise<void>`, `migrate(raw): SaveState`, `validateState(x): x is SaveState`
- `data/audio-store.ts`: `putAudio(db, id, blob)`, `getAudio(db, id)`, `deleteAudio(db, id)`
- `data/backup.ts`: `exportBackup(db, state): Promise<Blob>`, `importBackup(db, file): Promise<SaveState>`
**platform:**
- `channel.ts`: `detectChannel(loc: Location): Channel`
- `tts.ts`: `createTts(getAudioBlob: (id) => Promise<Blob | undefined>, rate: () => number): Tts`
- `stt.ts`: `createStt(enabled: () => boolean): Stt`
- `ocr.ts`: `recognizeHebrew(image: Blob, onProgress?: (p: number) => void): Promise<string>` (dynamic import)
- `share.ts`: `recordClip(canvas, audio: MediaStream | null, ms): Promise<Blob>`, `shareOrSave(blob, fileName): Promise<'shared' | 'saved' | 'cancelled'>`
- `persist.ts`: `requestPersistence(): Promise<boolean>`
- `pwa.ts`: `registerSw(channel): void`
- `wakelock.ts`: optional
**ui:**
- `ui/dom.ts`: `h(tag, attrs?, ...children): HTMLElement`
- `ui/components/keyboard.ts`: `createHebrewKeyboard(opts: { onKey(ch: string): void; onBackspace(): void; onSpace?(): void; onSubmit(): void; sfx?: () => void }): HTMLElement` (layout SI-1452: `ק ר א ט ו ן ם פ / ש ד ג כ ע י ח ל ך ף / ז ס ב ה נ מ צ ת ץ`, plus a row with ⌫, space, ✔)
- `ui/screens/exercise.ts`: `runExerciseOverlay(root, ctx, spec, opts): Promise<ExerciseOutcome>`
- `ui/screens/index.ts`: `SCREENS: Record<ScreenId, ScreenFactory>`
**app:** `app/boot.ts`: `boot(): Promise<AppCtx>`; `app/testhooks.ts` installs `window.__hgram` when `?testhooks=1` is present:
- `state()`, `setState(patch)`, `world()` (returns `WorldView.debug()`), `go(id)`, `answerCurrent(correct: boolean)`, `currentExercise(): ExerciseSpec | null`, `seed(n)`

## Tasks (by wave; tasks inside a wave run in parallel)

Every task follows the cycle: write the failing tests → run them (they fail) → implement → run them (they pass). The lead commits after each wave; agents never run `git commit` or `npm install`.

### Wave 1: foundations (parallel)

**Task A: Core rules (game-designer, Opus).** Files: `src/core/{rng,hebrew,mastery,scheduler,economy,hearts,progression,state}.ts`, `src/core/exercises/{generate,check,misspell}.ts`, tests in `tests/unit/core/*.test.ts`.
Tests that must exist (names → key assertions):
- `hebrew.test.ts`:
  - `stripNikud('שֻׁלְחָן') === 'שלחן'`
  - `normalizeSentence('הַיֶּלֶד, רָץ!') === 'הילד רץ'`
  - `matchesItem('אימא', {text:'אמא',variants:['אימא']})` → true
  - `matchesItem('שולחנ', {text:'שולחן'})` → false
  - `diffLetters('שולחן','שלחן')` includes 1
- `mastery.test.ts`:
  - two corrects raise the level
  - a wrong answer drops the level and sets `box=0`, `due=now+10min`
  - fast-track is +2 only on the first attempt under 8 s
  - level 3 for a `basic`-only word → `scramble`
- `generate.test.ts`, for every `ExerciseType`:
  - the generated spec's `answer` passes `checkAnswer`
  - `missing-letter` options contain the answer plus confusables, 2–4 options, no duplicates
  - `scramble` tiles are a permutation of `letters(answer)` (shuffled ≠ answer when length > 2)
  - `find-mob` has exactly one word that differs, and `misspell` never returns the word or a variant
  - `tts:false` never yields `hear-*`/`dictation`/`missing-word`/`broken-ai`; it falls back in order `hear-type`→`scramble`, `hear-tiles`→`scramble`, `dictation`→`find-mob`, `missing-word`→`find-mob`, `broken-ai`→`find-mob`
- `scheduler.test.ts`:
  - a round has 5 unique items; due items come first
  - parent items are included when active
  - night triggers at `pendingMisses ≥ 5` and once per day on session start
  - max 6 mobs
- `economy.test.ts`: every RECIPES entry can be paid when affordable and `canCraft` is false otherwise; drop tiers per the table; pickaxe +1.
- `hearts.test.ts`: the shield absorbs the first mistake only; `mustRest` at 0; gain is capped at 5.
- `progression.test.ts`: `bossReady` threshold; `winBoss` unlocks the next biome and the skin; streak logic across days; achievement `first-block` etc.

Run: `npx vitest run tests/unit/core`. Expected: all pass.

**Task B: Hebrew content (hebrew-expert, Opus).** Files: `src/content/{bank-words,bank-sentences,recipes,biomes,registry,parse,tags}.ts`, `tests/content/*.test.ts`, `scripts/gen-content-review.mjs` → `design/content-review/content-review.md` (one table per biome: text | variants | grade | tags | hint, for the parent to check).
- B1 the bank: volumes per the biome table (±10%). Every recipe word exists with its `craftId`. Common words appropriate for Israeli elementary school, כתיב מלא, `speak` with full nikud for every item, `hint` for every word (a short, kid-friendly Hebrew clue that doesn't contain the word itself). Sentences are 3–8 words, positive, kid-relevant, and contain `focus` words verbatim.
- B2 tests `bank.test.ts`:
  - ids unique
  - `isHebrewOnly(text)` and no nikud in `text`
  - `stripNikud(speak) === text`
  - every word's tags are consistent with `detectTags(text)` (subset allowed)
  - per-biome volumes
  - every sentence's `focus` words appear in `words(text)`
  - every trap tag is represented by ≥ 15 items overall
  - `hint` never contains the word
  - recipes and biomes match the plan tables exactly
- B3 `parse.test.ts`: the Review Focus #1 cases (nikud, numbering "1.", "1)", bullets "•", "-", commas inside a line splitting words, Latin lines rejected, duplicates merged, sentence = 2+ words).

Run: `npx vitest run tests/content`. Then `node scripts/gen-content-review.mjs` creates the review file.

**Task C: 3D world (world-dev, Opus).** Files: `src/world/{blocks-index,gen,textures,mesher,view,controls,avatar,mobs,sky,particles}.ts`, `tests/unit/world/*.test.ts`.
- Rendering:
  - chunked greedy-ish meshing per 16×16 column group, with a texture atlas built from `ART.blocks`
  - `MeshLambertMaterial`, nearest filter, one directional light + hemisphere light, and a night tint
  - `renderer.setPixelRatio(min(devicePixelRatio, 2))`, with an automatic drop to 1 if fps < 30
- Camera: a perspective camera orbiting the island center. One-finger drag rotates (yaw, clamped pitch 20°–70°); pinch zooms. A tap of under 250 ms with less than 8 px movement means place or ground; a long-press of 450 ms means break (with a haptic `navigator.vibrate(15)`). Raycasting goes through a voxel DDA, not the scene meshes.
- Avatar, mobs, villager and boss are built from `VoxelModel` with an idle bob. The avatar walks along a straight line with a hop.
- Sky: a gradient sphere plus pixel clouds and a sun/moon. The day-to-night animation takes 1.5 s.
- `orbitClip` does a 360° orbit.
- `debug()` per contract.
- Tests: `gen.test.ts` covers deterministic island generation per seed, the bottom layer solid, an avatar position on top of ground, and `expandWorld` adding blocks of the biome palette without removing existing user-placed blocks. `ddas.test.ts` covers raycast hit and face normal for known rays.
- Run: `npx vitest run tests/unit/world`.

**Task D: Art and font (block-artist, Sonnet).**
- Files: `src/art/{index,blocks,mobs,bosses,avatar,icons,ui}.ts`, `src/font/*`, `scripts/gen-font.mjs`, `scripts/gen-icons.mjs`, `public/icons/icon-192.png`, `icon-512.png`, `maskable-512.png`.
- Every `BlockId` gets top/side/bottom patterns. Mobs (6), bosses (6), villager, and an avatar per `SkinId` (9). An icon for every `InventoryId` and `CraftId`.
- Pixel Hebrew font: an 8×10 grid per glyph for all 27 letters (including the 5 finals), digits, and `. , ! ? : - ' " ׳ ״`. Generated to woff2 if opentype.js can write it (else woff/otf; record the choice in the task report).
- `gen-icons.mjs` renders the logo SVG → PNG via Playwright's Chromium.
- Tests (`tests/unit/art/art.test.ts`): every pattern has 16 rows × 16 chars (or matching face sizes) and every char is in the palette or `.`; `ART.icon(id)` is a parseable `<svg` for all ids; no `<text>` with Latin in any SVG.

**Task E: Audio (sound-designer, Sonnet).**
- File: `src/audio/{index,synth,sfx,music}.ts`. A WebAudio graph: sfx bus + music bus → master → destination, plus a `MediaStreamAudioDestinationNode` for `stream()`.
- Every `SfxName` is a short synthesized recipe (square/triangle oscillators, noise bursts, envelopes): chunky, 8-bit-adjacent, pleasant, never harsh. Music: three original, gentle loops (day: calm pentatonic plucks; night: slower minor pads; boss: driving 4/4), each a sequencer of 16–32 steps at 0.25 gain or lower.
- Tests (`tests/unit/audio/audio.test.ts`, with a minimal fake AudioContext): `createAudio()` doesn't throw without an AudioContext (no-op mode); every `SfxName` has a recipe; `setVolumes` clamps.

**Task F: Phone features (phone-dev, Sonnet).**
- Files: per the Interfaces/data+platform list, plus `public/sw.js`, `public/manifest.webmanifest`, `scripts/fetch-ocr-assets.mjs`, `scripts/publish-preview.mjs`, `scripts/promote.mjs`.
- F1 data:
  - DB `hgram-<channel>`, v1, stores `state` (key 'main') and `audio`
  - save validates and migrates; a corrupted record → returns null and keeps a copy in `state` under the key 'corrupt-<ts>'
  - the backup is JSON `{ app:'h-gram', v:1, state, audio: { [id]: base64 } }`
  - tests with fake-indexeddb, including a round trip of export → import and a corrupt input rejected with a typed error
- F2 platform:
  - **TTS:** picks a voice whose `lang` starts with `he`; `rate` comes from settings; it waits for `voiceschanged` (up to 1.5 s); a parent recording plays via `<audio>`.
  - **STT:** webkitSpeechRecognition `he-IL`, single result, with a timeout.
  - **OCR:**
    - tesseract.js `createWorker('heb', 1, { workerPath, corePath, langPath })` from `./ocr/`
    - before recognition, image pre-processing on canvas: downscale to max 2000 px, grayscale, contrast stretch
  - **Share:** `canvas.captureStream(30)` + audio track → MediaRecorder, preferring `video/mp4;codecs=avc1` then `video/webm`. `navigator.canShare({files})` → `share`, else download.
  - **Service worker:** cache-first for same-directory assets, network-first for `index.html`. It ignores any request whose path isn't under its own scope directory (so the live SW ignores `/preview/` and `/guide/`); a versioned cache name is injected at build.
- F3 scripts:
  - `fetch-ocr-assets.mjs` copies the worker/core from node_modules and downloads `heb.traineddata.gz` (tessdata_fast) into `public/ocr/`
  - `publish-preview.mjs` copies `dist/` → `docs/preview/` (clean first) and writes `docs/preview/version.json` `{commit, builtAt}`
  - `promote.mjs` copies `docs/preview/` → `docs/` root, preserving `docs/guide/`, `docs/preview/` and `docs/.nojekyll`, and writes `docs/version.json`
- Tests: `tests/unit/platform/channel.test.ts` (paths → channel), `sw-scope.test.ts` (the scope filter function exported from `src/platform/sw-scope.ts` and imported by a build step into sw.js; keep the logic in a pure function).

**Task S1: Game screens (screens-dev, Sonnet).**
- Files: `src/ui/dom.ts`, `src/ui/components/*`, `src/ui/screens/{index,splash,onboarding,world,mining,exercise,crafting,inventory,night,boss,recovery,quest,achievements,skins,share,map}.ts`, `src/ui/styles.css`, `src/i18n/he-game.ts`.
- **Look:**
  - stone-grey beveled buttons, a 9-slot hotbar, pixel hearts, the XP bar, a dark translucent panel style
  - titles in `HgramPixel`, exercise letters in the clear stack at ≥ 40 px
  - tap targets ≥ 48 px
- **World HUD** (screen `world`, not fullscreen): hearts and XP on top, buttons ⛏ כרייה, 🧰 יצירה, 🎒 תיק, 🗺 מפה, 📹 צילום, and a parents' entry (a small gear, long-press 1 s → parent-gate). Hotbar at the bottom. Night shows a "🌙 X יצורים" banner; tapping a mob starts its exercise.
- **Exercise overlay:**
  - the types are rendered per spec
  - ✔ submits; correct → `correct` sfx plus a green flash plus a block-break particle animation in DOM; wrong → `wrong` sfx, a shake, the correct answer with diff letters highlighted, and a "המשך" button
  - 🔊 replays (hear types autoplay once)
  - broken-ai: the robot speaks the sentence; the child holds 🎤 to repeat (or taps "דלג" if STT is unavailable or off); then the robot "types" `shown` letter by letter, and the child fixes it in an editable line using the keyboard (prefilled with `shown`)
- **Onboarding (3 steps):**
  1. welcome plus a sound test
  2. a name (typed with the in-game keyboard) and a skin pick
  3. a 1-exercise tutorial
- **Tests:** unit tests for the keyboard (`tests/unit/ui/keyboard.test.ts` with happy-dom or Vitest jsdom? → use `@vitest-environment` happy-dom only if installed; otherwise test pure helpers only). E2E is Wave 3.

**Task S2: Parents' area (screens-dev #2, Sonnet).**
- Files: `src/ui/screens/parents/{gate,home,lists,list-edit,progress,settings,guide}.ts`, `src/i18n/he-parent.ts`.
- **Gate:** a random sum of two numbers between 6 and 9 plus a two-digit number, with number buttons.
- **Lists:** add from text (a `<textarea>` is allowed here: parents' area only), add from photo (`<input type=file accept="image/*" capture="environment">` → OCR progress bar → editable result → parse), edit items (inline edit/delete, 🔊 hear, 🎤 record via MediaRecorder → `putAudio`), activate/deactivate, delete list.
- **Progress:** totals, streak, last 14 days as a bar chart (inline SVG), top 10 hardest words (by wrong/seen), mastery by spelling tag.
- **Settings:** volumes, speech rate, voice input on/off, backup export, restore, reset (double confirm). The no-Hebrew-voice notice lives here and on the parents' home.
- **Guide:** renders `guide-content.ts` (written by the writer in Wave 4; S2 renders a placeholder export `GUIDE_SECTIONS: {title: string; body: string}[]`, and the writer replaces its content).

### Wave 2: integration (lead, Opus)

**Task I: App shell and wiring.**
- Files: `index.html`, `src/main.ts`, `src/app/{boot,store,router,ctx,testhooks}.ts`, `src/i18n/he.ts`.
- **Boot:**
  - detect the channel → open the DB → load or create state (`generateIsland(seed)` for a new world)
  - create the registry, refresh parent items
  - create Audio/TTS/STT/World
  - mount the world canvas in `#world`, the screens in `#ui` (RTL overlay)
  - route to `onboarding` or `world`
  - request persistence; register the SW (not in dev)
  - in preview, the "תצוגה מקדימה" ribbon
- **Store:** an observable plus a 400 ms debounced `saveState`, flushed on `visibilitychange: hidden` and `pagehide`.
- **Game flows** (mining round, crafting, night, boss, quest, recovery) live in the screens; the lead makes sure they compose.
- `npm run build` passes, and a smoke Playwright run shows the world renders.

### Wave 3: test, fix, test (tester Sonnet + owners)

**Task G: E2E suite.**
- `tests/e2e/fixtures.ts`:
  - an init script that stubs `speechSynthesis` (a Hebrew voice, utterances recorded to `window.__spoken`) and `webkitSpeechRecognition` (returns the expected sentence)
  - a `?testhooks=1&seed=7` URL
- Specs:
  - `onboarding`, `mining` (round of 5 with answers via `__hgram.answerCurrent`, plus at least 2 rounds via real taps on tiles/keyboard)
  - `hearts` (Review Focus #5), `crafting`, `building` (tap place, long-press break; the inventory count changes), `night`, `boss`, `quest` (with a parent list), `parent-lists` (text paste + Review Focus #1 samples; photo with a generated Hebrew text PNG → OCR returns text containing at least 60% of the words)
  - `backup` (export → reset → import), `persistence` (reload mid-round), `no-voice` (Review Focus #3), `share` (MediaRecorder produces a non-empty blob; share mocked)
  - `offline` (after the first load, set offline and reload; the game still loads)
  - `preview-namespace` (an IndexedDB name containing `preview` under `/preview/`)
  - `no-latin` (visit every ScreenId and assert `/[A-Za-z]/` doesn't appear in innerText or the attributes aria-label/title/alt/placeholder)
  - `rtl` (`document.dir === 'rtl'`, no horizontal scroll at 360×640 on every screen)
  - `perf` (CDP `Emulation.setCPUThrottlingRate 4`, `__hgram.world().fps ≥ 30` after 3 s)
- Screenshots saved for every screen to `test-results/screens/*.png`; the lead and game designer review them visually.
- Loop: run → failures go to the owning agent → fix → rerun, until the suite is green (max 6 loops; anything still failing gets escalated to the lead, who fixes it directly).

### Wave 4: review, docs, polish (parallel)

- **Task R (reviewer, Opus):**
  - a full review against the spec, the plan and Global Constraints
  - findings get fixed by the owners
  - the game designer does a "fun pass" on the screenshots (juice, pacing, clarity) and the owners apply its top items
  - the Hebrew expert reviews all `src/i18n/*` strings and the guide for correctness and kid tone
- **Task W (writer, Sonnet):**
  - the Hebrew parents' guide at `docs/guide/index.html` (static RTL page, same look) and the same content in `guide-content.ts`
  - decision records ADR-0001..ADR-00NN in `design/decisions/` (list below)
  - `design/real-phone-checklist.md` (English, for the user: what to try on the S21 and a budget phone)

### Wave 5: publish preview (lead)

**Task P.**
1. `npm run verify` is green.
2. `npm run build:preview` → `docs/preview/`; the placeholder `docs/index.html` (Hebrew "בקרוב", with links to the guide) — the live game isn't promoted.
3. Commit; create `vit-apps/h-gram` (public); push.
4. Enable Pages from `main` `/docs`.
5. Wait for the deploy, then run the smoke e2e against `https://vit-apps.github.io/h-gram/preview/` (load, onboarding, one mining round, no-latin).
6. Update `CLAUDE.md` with the real commands and architecture.

## Decision records to write (ADR index)

| # | Decision | By |
|---|---|---|
| 0001 | Stage 2 self-approved overnight; preview-only publish, live waits for user | lead, per user instruction |
| 0002 | 3D floating island (option B) | USER |
| 0003 | TypeScript + Vite + three.js, no UI framework | CALL |
| 0004 | Build committed into `/docs/preview`, promote script for live, `/design` is never published | CALL |
| 0005 | Runtime channel detection plus namespaced IndexedDB; SW scope filtering (shared vit-apps origin) | CALL |
| 0006 | Answer key כתיב מלא plus variants; nikud hidden, used only for TTS | USER + CALL |
| 0007 | Mastery ladder, Leitner intervals, fast-track | CALL |
| 0008 | Hearts plus golden-apple recovery; zero hearts never loses items | USER + CALL |
| 0009 | Clear font for exercise letters; pixel font only for titles | CALL |
| 0010 | Custom in-game keyboard; the OS keyboard never opens in exercises | CALL |
| 0011 | Survival-style building economy; recipes table | CALL |
| 0012 | Night/mob rules (game-time night, real-time SRS) | CALL |
| 0013 | Broken AI is scripted; STT never grades; parent switch | CALL |
| 0014 | OCR on-device via self-hosted tesseract.js + tessdata_fast | CALL |
| 0015 | Parent recordings override TTS; no-voice fallback | CALL |
| 0016 | Share clip: canvas+audio MediaRecorder, MP4 preferred, share sheet | CALL |
| 0017 | Agent team composition and model split | USER + CALL |
| 0018 | Improvement workflow plus preview/approve/promote gate | USER + CALL |
| 0019 | Test strategy: Vitest + Playwright phone emulation + test hooks + real-phone checklist | CALL |
| 0020 | Content scope: ~800 words / ~250 sentences, biome table; parent reviews the bank | USER + CALL |
| 0021 | Test hooks reachable in production via `?testhooks=1` (local game, no secrets) | CALL |
| 0022 | Name "בונים מילים", URL `h-gram` | CALL |

## Agent team and workflow (repo artifacts, lead-owned)

- `.claude/agents/{game-designer,hebrew-expert,world-dev,reviewer}.md` use `model: opus`; `{screens-dev,phone-dev,block-artist,sound-designer,tester,writer}.md` use `model: sonnet`. Each states the agent's owned paths (table above), the shared contracts, the Global Constraints, and "don't commit, don't install, report changed files and test results".
- `.claude/workflows/improve.js`: the saved Workflow for future changes. Phases:
  1. Shape: game-designer + hebrew-expert produce a change brief.
  2. Record: the writer adds an ADR.
  3. Build: the owners implied by the touched paths, in parallel.
  4. Test: the tester runs `npm run verify` and loops fixes, max 6.
  5. Review: the reviewer.
  6. Publish preview: the lead runs `build:preview`.

  It stops before promotion; the user approves, then runs `/promote`.
- `.claude/commands/improve.md` (runs the workflow with the user's request) and `.claude/commands/promote.md` (runs `npm run promote` plus commit plus push, after explicit user approval in the conversation).

## Self-review notes

Each concept section maps to a task:

| Concept section | Task |
|---|---|
| §5 game | A, S1, C |
| §6 ladder | A, S1 |
| §7 content | B |
| §8 parents | S2, F |
| §9 architecture | F, I, C, D, E |
| §10 release | F3, P |
| §11 team | the lead artifacts |
| §12 risks | G (with mocks) + the real-phone checklist |

The Review Focus items each have an owning test.
