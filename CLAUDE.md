# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**אי הבונים** (h-gram; until 2026-12-22 "בונים מילים") is a Minecraft-inspired 3D block game that teaches correct Hebrew spelling and 4th-grade math to children at a 2nd–4th grade level. It is a client-only PWA for Chrome on Android, served by GitHub Pages from `/docs` of `vit-apps/h-gram`.

It has two islands: **אי המילים** (spelling, the original game) and **אי המספרים** (4th-grade math at the level of the school worksheets). The child switches islands on the map screen.
- Math phase 1: vertical add/sub up to 100,000, multiplication facts 2–9, vertical multiplication, fraction comparison and same-denominator fraction addition.
- Math phase 2 (2026-12-23): seven more skills and games (fraction ordering, the multiplication-table row, area and perimeter, polygons and diagonals, order of operations, rounding and estimates, word problems), four new biomes (`falls`, `farm`, `temple`, `village`), the multiplication-table monument **חומת הכפל** and the jump challenge **קפיצת יהלום** with awakened bosses.
- Advanced spelling (2026-12-23): **מצודת האתגרים** (the citadel) on the word island, six optional stations for grades 5–6 that run outside the word pools and the word ladders.

Fun is requirement #1. The failure the user named is "the kids won't like it".

Read these before any non-trivial change:
- `design/specs/2026-12-12-h-gram-concept.md`: what and why
- `design/plans/2026-12-13-h-gram-build-plan.md`: Global Constraints, game rules, interfaces, file ownership
- `design/decisions/`: ADRs. Every decision gets one; the README there is the index.
- `design/specs/game-rules-tuning.md`: the current numbers and why
- Math island: `design/specs/2026-12-21-math-island-design.md` (approved concept), `design/specs/math-island-gameplay.md` (rules, numbers, timers), `design/specs/math-ladders.md` (difficulty ladders), `design/plans/2026-12-21-math-island-plan.md` (contracts, ownership, Review Focus). ADR-0044…0052.
- Math phase 2 and the citadel: `design/specs/math-phase2-pedagogy.md`, `design/specs/math-phase2-gameplay.md`, `design/specs/spelling-advanced-pedagogy.md`, `design/specs/spelling-advanced-gameplay.md`, and the merged plan `design/plans/2026-12-23-math2-spelling-advanced-plan.md` (its §0 reconciliation table is binding). ADR-0054…0060.
- `design/STATUS.md`: the current release state (live, preview, work in progress).
- `input/` holds private school material. It is gitignored and must never be committed: the repo is public.

## Hard rules (from the user)

- Everything a child or parent sees is **Hebrew and RTL**. No Latin letters on screen, in aria-label/title/alt/placeholder, or in the manifest. All strings live in `src/i18n/`.
- Mobile first: from 360×640 budget Android up to Galaxy S21.
- All graphics and sound are generated in code. No external assets or CDNs.
- All storage is local (IndexedDB).
- The answer key is כתיב מלא, with `variants` accepted. Nikud is never shown; it exists only in `speak` for TTS.
- Exercises use only the in-game keyboard. Never put a focusable input in an exercise (OS autocorrect would spell for the child).
- Math: only the in-game digit keypad (`0–9`, `⌫`, `✔`) and tap tiles. Number rows, columns and fractions are `dir="ltr"` inside the RTL UI; digits ≥ 40 px. `×−+=/` are allowed; Latin letters are still forbidden. Every generator is property-tested against an independent oracle (BigInt / string digits / cross-multiplication) that never calls the code under test.
- Timers (fuse) apply to every boss on both islands and to "fast" night creatures; never show a numeric countdown; `settings.timers === false` turns them all off.
- **Release gate:** work is published to `docs/preview/` only. Promoting to live (`npm run promote`, `/promote`) requires the user's explicit approval in the conversation.
- Opus handles complex work and orchestration; Sonnet handles well-defined building.

## Commands

```bash
npm run dev            # vite dev server (channel "dev": no service worker)
npm test               # all unit tests (vitest)
npx vitest run tests/unit/core/mastery.test.ts        # a single test file
npx vitest run -t "fast-track"                        # tests by name
npx vitest run tests/unit/math                        # math generators/checkers (property tests, ≥ 2,000 seeds per level)
npm run typecheck      # tsc (TypeScript 7 / tsgo)
npm run build          # typecheck + vite build → dist/
npx playwright test --workers=1                       # e2e on emulated Pixel 7 (builds must be fresh: run npm run build first)
npx playwright test tests/e2e/mining.spec.ts --workers=1   # a single e2e spec
npx playwright test --workers=1 --output=/tmp/hg-e2e  # full e2e with artifacts outside the shared test-results/
node scripts/check-no-latin.mjs                       # static guard: no Latin in i18n/manifest/title
npm run verify         # typecheck + unit + build + e2e
npm run build:preview  # build + copy dist → docs/preview (stamps sw.js build id, version.json)
npm run promote        # docs/preview → docs root (ONLY after explicit user approval)
npm run gen:review     # regenerate design/content-review/content-review.md (the word bank for the parent to check)
node scripts/gen-font.mjs     # rebuild the pixel Hebrew font (src/font/pixel-hebrew.woff2)
node scripts/gen-icons.mjs    # rebuild PWA icons
node scripts/fetch-ocr-assets.mjs  # refresh tesseract worker/core + heb.traineddata in public/ocr
```

Dev harness pages (not in the production build):
- `world-dev.html?biomes=all&night=1&mobs=6`: the 3D island
- `ui-dev.html?type=hear-type`: exercise overlays with a fake ctx (`?screen=math-mining` etc. for the math screens)
- `ocr-dev.html`: OCR and clip recording

E2E notes:
- Run e2e with `--workers=1`. Parallel runs from several agents share `test-results/` and stall the GPU; use `--output=<tmp>` if you must.
- Tests drive the game via `?testhooks=1&seed=7` and `window.__hgram`. `answerCurrent(correct)` goes through the real UI path via `src/app/exercise-bridge.ts` (for math games too, via `MathGameUi.autoAnswer`).
- Phase-2 hooks: `table.*` (view, craft, window, ride, giveFoundation), `jump.*`, `citadel.*` (state, open, keys, play), `citadelTaps()` / `citadelWrongTap()`. The driver `p2(game)` and the v2 save fixture live in `tests/e2e/p2-helpers.ts`.
- Math/island hooks (plan §D): `island()`, `islandState(id)`, `switchIsland(id)`, `forceNight(mobs, fast)`, `math.catalog/generate/play/learn`, `mathTaps()` / `mathWrongTap()` (real-tap sequences for the keypad and tiles), `fuse()`, `expireFuse()`, `timers()`. Helpers live in `tests/e2e/math-helpers.ts`.
- `?fakeclock=1` swaps `ctx.clock` for a manual clock (`src/app/clock.ts`); advance it with `__hgram.clock.advance(ms)`. Fuse/timeout specs use it instead of real waits.
- Speech APIs are stubbed in `tests/e2e/fixtures.ts`.
- A second web server (`tests/e2e/serve-preview.mjs`, :4175) serves `dist/` under `/preview/` for the service-worker and channel specs.
- Onboarded players land on `splash` after a reload; the `reopen()` helper taps through it.

Git push: the user's global git config rewrites `https://github.com/` to SSH. The remote is therefore `https://vvainer@github.com/vit-apps/h-gram.git`, which goes through the `gh` credential helper.

## Architecture

There are four layers. Each depends only on the shared contracts below it:

1. **Shared contracts** (lead-owned; changes need an ADR): `src/core/types.ts` (content, exercises, progress, save state, timers, service interfaces), `src/core/math-types.ts` (math items, levels, `MathExerciseRef`/`Spec`/`Answer`/`Outcome`, the parts shape `MathPart[]` → `PartValue[]` for the parts-based games), `src/core/citadel-types.ts`, `src/app/contracts.ts` (WorldView, Screen, Router, AppCtx, ContentRegistry, MathRegistry, GameClock), `src/ui/screens/math/game-api.ts` (`MathGameFactory`, the plug-in contract for the twelve math games, plus each phase-2 game's `MathGameMeta`), `src/ui/screens/citadel/station-api.ts` (`StationFactory`, the citadel twin) and `src/art/types.ts` (Pattern, VoxelModel, ArtLibrary).
2. **Pure logic, DOM-free, heavily unit-tested:**
   - `src/core/`:
     - `mastery.ts`: the ladder (WORD_LADDER / SENTENCE_LADDER) plus Leitner boxes
     - `scheduler.ts`: rounds, due items, night/mobs
     - `round-plan.ts`: exercise-type variety
     - `exercises/{generate,check,misspell}.ts`
     - `economy.ts`, `hearts.ts`, `progression.ts` (boss, achievements, stats, heart regen), `quests.ts`, `goals.ts` (the world screen's next goal)
     - `hebrew.ts`: normalization, final letters, confusables, diffs
   - `src/content/`:
     - the word bank in `bank/<biome>.ts` (810 words, 255 sentences, each with hidden-nikud `speak`)
     - recipes, biomes, registry
     - `parse.ts` + `full-spelling.ts`: parent text → items, converting vocalized defective spelling to כתיב מלא
   - Math on the core side: `islands.ts` (island state, `islandOf`, `switchIsland`, item-id prefixes `w/s/p` vs `m/f`), `math-mastery.ts` (per-level ladder and per-fact Leitner), `math-round.ts` (rounds with ~1 sporadic fact), `math-progression.ts` (math bosses/biomes), `math-economy.ts`, `math-outcome.ts`, `math-order.ts` (the builder's daily order), `timer.ts` (adaptive fuse limits, fast mobs; pure, times as numbers).
   - Phase 2 on the core side: `fact-table.ts` (the table monument: tiers from on-time mastery, cracks, row crafting, the soft ride cap of ADR-0059), `math-gates.ts` (the jump challenge, awakened bosses and rematches), `math-progression.ts` `reconcileUnlocks` (biomes with `requires`), and `math-round.ts` introducing new facts from the current biome's `factGroup` first (ADR-0060). The citadel is `citadel.ts` plus one pure puzzle builder per station in `src/core/citadel/` (arena, bridge, detective, duel, forge, scroll), fed by `src/content/citadel/`; citadel items are reachable by `get()` and `citadel()` but are never in `all()` or `byBiome()`.
   - `src/math/` (math-expert): generated, not banked. `index.ts` is the `MathRegistry` (`ctx.math`); `catalog.ts`, `ladders.ts`, and one generator + checker per skill (phase 1: `column`, `facts`, `tower`, `compare`, `well`; phase 2: `table`, `rect`, `poly` with `polygons.ts`, `ops`, `round`, `word`; plus `fractions.ts` and `hash.ts`). The parts-based games are checked live by `ctx.math.checkPart`. An exercise is a pure function of `(itemId, step, seed, variant)`.
   - Core functions take content, biomes, recipes and the math catalog as parameters and never import `src/content` or `src/math`.
3. **Adapters:**
   - `src/world/` (three.js island behind `WorldView`; pure parts: `gen`, `dda` raycast, `mesher`, `gesture`; the view never mutates game state, screens call `setBlock`/`burst`)
   - `src/art/` (code-generated textures, voxel models, SVG icons)
   - `src/audio/` (Web Audio synth; the context is created on the first gesture)
   - `src/data/` (IndexedDB `hgram-<channel>`, save validate/migrate with corrupt copies, backup JSON including recordings). The save is v3 (ADR-0055): v3 adds the shared sections `table`, `citadel` and `mathGates`. A v1 save migrates to the word island with nothing lost; a v2 save gets a one-time `backup-v2` copy (as v1 got `backup-v1`), never overwritten. Version 4 or higher is refused and never written.
   - `src/platform/`:
     - channel detection (`/preview/` → preview storage namespace)
     - TTS, STT, on-device OCR via self-hosted tesseract in `public/ocr/`
     - share clip, persistence
     - the SW scope filter, mirrored into `public/sw.js`
4. **App and UI:**
   - `src/app/boot.ts` wires everything into `AppCtx`. `store.ts` is the observable save with a 400 ms debounced persist; world edits are folded in on every `setBlock`. `router.ts` is a stack router where `world` is the hub.
   - Two islands, swap model (ADR-0045): the island the child is on lives at the top level of `SaveState` (`world`, `biomes`, `night`, `events`, `explore`, `orderDay`); the other is under `parked`. Shared: profile, skins, hearts, XP, inventory, achievements, streak, settings, plus `progress` and `timers` (one map each; item ids never collide across islands). `src/app/island-switch.ts` folds the world into state (150 ms debounce, flushed before parking) and switches in one atomic store update. Hazard: word-island code running while on math must only touch "the island I'm on"; prune uses the union pool, night start the island pool.
   - `src/app/clock.ts`: `GameClock` (real rAF clock, or the manual clock under `?fakeclock=1`). The UI fuse (`src/ui/components/fuse.ts`, `src/ui/fuse-model.ts`) reads only `ctx.clock`.
   - `src/ui/screens/*` are the game screens and `src/ui/screens/parents/*` the parents' area (gated by a sum question; the entry is a long-press on the gear).
   - `src/ui/flow.ts` holds shared game flows (play an item, settle the outcome, golden apple, recovery).
   - The exercise overlay is `src/ui/screens/exercise.ts`. Math exercises run in their own host, `ctx.runMath` → `src/ui/screens/math/overlay.ts`, which mounts one of twelve games from `games.ts`: phase 1 `column` (מכרה העמודות), `cart` (מסילת הקרונות), `tower` (בניית המגדל), `compare` (מי גדול יותר?), `well` (מילוי הבאר); phase 2 `order`, `table`, `rect`, `poly`, `ops`, `round`, `word`. Comparison signs inside LTR rows use `unicode-bidi: isolate` so they never mirror (ADR-0056). Input: `src/ui/components/digit-keypad.ts`.
   - Math screens: `math-mining`, `math-boss`, `math-ride` (minecart ride for a glowing rock), `math-order` (builder's order). `src/ui/math-flow.ts` is the math twin of `flow.ts`; `src/ui/island-nav.ts` decides where the world's buttons and the goal chip lead on each island. Parents: `parents/math.ts` + `heatmap.ts` (per-skill progress, the 2–9 fact heat map, the timer switch). Math strings are in `src/i18n/math/`. The math world is `src/world/math-gen.ts`.
   - Phase-2 screens: `math-table` (חומת הכפל; `?readOnly=1` from the parents' screen) and `math-jump`. The citadel: `citadel.ts` (the hub) and `citadel-station.ts`, which mounts one of the six stations from `src/ui/screens/citadel/stations.ts`; citadel strings are in `src/i18n/citadel/`.
   - `src/app/phase2-sync.ts`: on load and after an island switch, `reconcileMath` opens what beaten bosses now open, marks awakened bosses, opens earned citadel stations and lifts the table's best tiers; `createStructureSync` pushes the table frame (math island) or the citadel tower (word island) into the world view.

Game flow in one line: mining rounds (5 items, types planned by `planRound`) → drops → crafting (hear-and-write the recipe word) → survival-style building on the island. Misses become night mobs (spaced repetition), and the biome boss unlocks the next biome. Parent lists become villager quests.

On the math island the loop is the same with math as the material: math rounds (`planMathRound`) → drops → crafting → building; misses become math night mobs (about 1 in 3 fast and timed, reloading to the same exercise via `seed = hashSeed(itemId + nightDay)`); each math biome's boss mixes its skills and is timed. A first visit gets the welcome chest and the goal "⛏ כורים במחצבה" until the first round is done.

`tests/unit/app/no-placeholders.test.ts` fails if any `PLACEHOLDER(math)` or `PLACEHOLDER(p2)` marker is left in `src/` (the parallel-build stub markers). Both guards are on.

Builds: `dist/` is staged and `scripts/publish-preview.mjs` copies it into `docs/preview/`. `docs/guide/` is the static Hebrew parents' guide; keep it in sync with `src/ui/screens/parents/guide-content.ts`. `docs/index.html` is the live placeholder until the first promotion.

## Agent team and workflow

- **Agents:** they're defined in `.claude/agents/`, with the shared brief in `.claude/team-brief.md` and file ownership in the plan's ownership table.
  - Opus: game-designer, hebrew-expert, math-expert (owns `src/math/**`, the ladders and the Hebrew math terms), world-dev, reviewer
  - Sonnet: screens-dev, phone-dev, block-artist, sound-designer, tester, writer
- **Changes:** go through `/improve <request>`, which runs the saved workflow `.claude/workflows/improve.js`: shape → ADR → parallel build → test/fix loop → review → publish preview. It never publishes live.
- **Going live:** `/promote` publishes the approved preview.
