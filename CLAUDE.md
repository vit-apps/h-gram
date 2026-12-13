# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**בונים מילים** (h-gram) is a Minecraft-inspired 3D block game that teaches correct Hebrew spelling to children at a 2nd–4th grade level. It is a client-only PWA for Chrome on Android, served by GitHub Pages from `/docs` of `vit-apps/h-gram`.

Fun is requirement #1. The failure the user named is "the kids won't like it".

Read these before any non-trivial change:
- `design/specs/2026-12-12-h-gram-concept.md`: what and why
- `design/plans/2026-12-13-h-gram-build-plan.md`: Global Constraints, game rules, interfaces, file ownership
- `design/decisions/`: ADRs. Every decision gets one; the README there is the index.
- `design/specs/game-rules-tuning.md`: the current numbers and why

## Hard rules (from the user)

- Everything a child or parent sees is **Hebrew and RTL**. No Latin letters on screen, in aria-label/title/alt/placeholder, or in the manifest. All strings live in `src/i18n/`.
- Mobile first: from 360×640 budget Android up to Galaxy S21.
- All graphics and sound are generated in code. No external assets or CDNs.
- All storage is local (IndexedDB).
- The answer key is כתיב מלא, with `variants` accepted. Nikud is never shown; it exists only in `speak` for TTS.
- Exercises use only the in-game keyboard. Never put a focusable input in an exercise (OS autocorrect would spell for the child).
- **Release gate:** work is published to `docs/preview/` only. Promoting to live (`npm run promote`, `/promote`) requires the user's explicit approval in the conversation.
- Opus handles complex work and orchestration; Sonnet handles well-defined building.

## Commands

```bash
npm run dev            # vite dev server (channel "dev": no service worker)
npm test               # all unit tests (vitest)
npx vitest run tests/unit/core/mastery.test.ts        # a single test file
npx vitest run -t "fast-track"                        # tests by name
npm run typecheck      # tsc (TypeScript 7 / tsgo)
npm run build          # typecheck + vite build → dist/
npx playwright test --workers=1                       # e2e on emulated Pixel 7 (builds must be fresh: run npm run build first)
npx playwright test tests/e2e/mining.spec.ts --workers=1   # a single e2e spec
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
- `ui-dev.html?type=hear-type`: exercise overlays with a fake ctx
- `ocr-dev.html`: OCR and clip recording

E2E notes:
- Run e2e with `--workers=1`. Parallel runs from several agents share `test-results/` and stall the GPU; use `--output=<tmp>` if you must.
- Tests drive the game via `?testhooks=1&seed=7` and `window.__hgram`. `answerCurrent(correct)` goes through the real UI path via `src/app/exercise-bridge.ts`.
- Speech APIs are stubbed in `tests/e2e/fixtures.ts`.
- A second web server (`tests/e2e/serve-preview.mjs`, :4175) serves `dist/` under `/preview/` for the service-worker and channel specs.
- Onboarded players land on `splash` after a reload; the `reopen()` helper taps through it.

Git push: the user's global git config rewrites `https://github.com/` to SSH. The remote is therefore `https://vvainer@github.com/vit-apps/h-gram.git`, which goes through the `gh` credential helper.

## Architecture

There are four layers. Each depends only on the shared contracts below it:

1. **Shared contracts** (lead-owned; changes need an ADR): `src/core/types.ts` (content, exercises, progress, save state, service interfaces), `src/app/contracts.ts` (WorldView, Screen, Router, AppCtx, ContentRegistry) and `src/art/types.ts` (Pattern, VoxelModel, ArtLibrary).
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
   - Core functions take content, biomes and recipes as parameters and never import `src/content`.
3. **Adapters:**
   - `src/world/` (three.js island behind `WorldView`; pure parts: `gen`, `dda` raycast, `mesher`, `gesture`; the view never mutates game state, screens call `setBlock`/`burst`)
   - `src/art/` (code-generated textures, voxel models, SVG icons)
   - `src/audio/` (Web Audio synth; the context is created on the first gesture)
   - `src/data/` (IndexedDB `hgram-<channel>`, save validate/migrate with corrupt copies, backup JSON including recordings)
   - `src/platform/`:
     - channel detection (`/preview/` → preview storage namespace)
     - TTS, STT, on-device OCR via self-hosted tesseract in `public/ocr/`
     - share clip, persistence
     - the SW scope filter, mirrored into `public/sw.js`
4. **App and UI:**
   - `src/app/boot.ts` wires everything into `AppCtx`. `store.ts` is the observable save with a 400 ms debounced persist; world edits are folded in on every `setBlock`. `router.ts` is a stack router where `world` is the hub.
   - `src/ui/screens/*` are the game screens and `src/ui/screens/parents/*` the parents' area (gated by a sum question; the entry is a long-press on the gear).
   - `src/ui/flow.ts` holds shared game flows (play an item, settle the outcome, golden apple, recovery).
   - The exercise overlay is `src/ui/screens/exercise.ts`.

Game flow in one line: mining rounds (5 items, types planned by `planRound`) → drops → crafting (hear-and-write the recipe word) → survival-style building on the island. Misses become night mobs (spaced repetition), and the biome boss unlocks the next biome. Parent lists become villager quests.

Builds: `dist/` is staged and `scripts/publish-preview.mjs` copies it into `docs/preview/`. `docs/guide/` is the static Hebrew parents' guide; keep it in sync with `src/ui/screens/parents/guide-content.ts`. `docs/index.html` is the live placeholder until the first promotion.

## Agent team and workflow

- **Agents:** they're defined in `.claude/agents/`, with the shared brief in `.claude/team-brief.md` and file ownership in the plan's ownership table.
  - Opus: game-designer, hebrew-expert, world-dev, reviewer
  - Sonnet: screens-dev, phone-dev, block-artist, sound-designer, tester, writer
- **Changes:** go through `/improve <request>`, which runs the saved workflow `.claude/workflows/improve.js`: shape → ADR → parallel build → test/fix loop → review → publish preview. It never publishes live.
- **Going live:** `/promote` publishes the approved preview.
