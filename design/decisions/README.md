# Decision records

One short record per decision. Each has Status, Date, Decided by, Context, Options considered, Decision and Consequences. "USER" means the user decided it; "CALL" means a builder or designer decided it and the user can override it; "lead" means the lead decided it.

ADR-0001 to ADR-0022 follow the plan's ADR index. ADR-0023 onward record decisions that agents made and reported during the build. ADR-0044 to ADR-0052 record the math island (אי המספרים), approved by the user on 2026-12-21 (`design/specs/2026-12-21-math-island-design.md`, `design/plans/2026-12-21-math-island-plan.md`). ADR-0054 to ADR-0058 record math phase 2 and the advanced spelling (the citadel), requested by the user on 2026-12-23 (`design/plans/2026-12-23-math2-spelling-advanced-plan.md`). ADR-0059 and ADR-0060 record the integration and review fixes of 2026-12-24. New decisions get the next number; to change a decision, add a new ADR that supersedes the old one and mark the old one's Status as "Superseded by ADR-NNNN".

| # | Title | Decided by | Status |
|---|---|---|---|
| [ADR-0001](ADR-0001-stage2-self-approved-preview-only.md) | Stage 2 self-approved overnight; preview-only publish, live waits for the user | lead, per user instruction | Accepted |
| [ADR-0002](ADR-0002-floating-island-3d-world.md) | 3D floating island as the world view | USER | Accepted |
| [ADR-0003](ADR-0003-typescript-vite-threejs-no-ui-framework.md) | TypeScript + Vite + three.js, no UI framework | CALL | Accepted |
| [ADR-0004](ADR-0004-build-in-docs-preview-promote-script.md) | Build committed into /docs/preview, a promote script for live, /design never published | CALL | Accepted |
| [ADR-0005](ADR-0005-runtime-channel-detection-namespaced-storage.md) | Runtime channel detection, namespaced IndexedDB, service-worker scope filtering | CALL | Accepted |
| [ADR-0006](ADR-0006-answer-key-full-spelling-nikud-hidden.md) | Answer key is full spelling (כתיב מלא) plus variants; nikud hidden and used only for speech | USER + CALL | Accepted |
| [ADR-0007](ADR-0007-mastery-ladder-leitner-fast-track.md) | Mastery ladder, Leitner intervals, fast-track | CALL | Accepted |
| [ADR-0008](ADR-0008-hearts-golden-apple-no-loss-at-zero.md) | Hearts plus golden-apple recovery; zero hearts never loses items | USER + CALL | Accepted |
| [ADR-0009](ADR-0009-clear-font-for-exercises-pixel-font-for-titles.md) | Clear font for exercise letters; pixel font only for titles and HUD | CALL | Accepted |
| [ADR-0010](ADR-0010-custom-in-game-keyboard.md) | Custom in-game Hebrew keyboard; the OS keyboard never opens in exercises | CALL | Accepted |
| [ADR-0011](ADR-0011-survival-style-building-economy-recipes.md) | Survival-style building economy and the recipes table | CALL | Accepted |
| [ADR-0012](ADR-0012-night-and-mobs-rules.md) | Night and mob rules: game-time night, real-time spaced repetition | CALL | Accepted |
| [ADR-0013](ADR-0013-broken-ai-scripted-stt-never-grades.md) | Broken AI is scripted; speech recognition never grades; parent switch | CALL | Accepted |
| [ADR-0014](ADR-0014-on-device-ocr-tesseract.md) | On-device OCR with self-hosted tesseract.js and tessdata_fast | CALL | Accepted |
| [ADR-0015](ADR-0015-parent-recordings-override-tts-no-voice-fallback.md) | Parent recordings override TTS; no-voice fallback | CALL | Accepted |
| [ADR-0016](ADR-0016-share-clip-canvas-mediarecorder.md) | Share clip: canvas + audio MediaRecorder, MP4 preferred, share sheet | CALL | Accepted |
| [ADR-0017](ADR-0017-agent-team-composition-model-split.md) | Agent team composition and model split | USER + CALL | Accepted |
| [ADR-0018](ADR-0018-improvement-workflow-preview-approve-promote.md) | Improvement workflow plus the preview, approve, promote gate | USER + CALL | Accepted |
| [ADR-0019](ADR-0019-test-strategy.md) | Test strategy: Vitest, Playwright phone emulation, test hooks, real-phone checklist | CALL | Accepted |
| [ADR-0020](ADR-0020-content-scope-and-parent-review.md) | Content scope: about 800 words and 250 sentences by biome; parent reviews the bank | USER + CALL | Accepted |
| [ADR-0021](ADR-0021-testhooks-in-production.md) | Test hooks reachable in production via ?testhooks=1 | CALL | Accepted |
| [ADR-0022](ADR-0022-name-and-url.md) | Name "בונים מילים" and URL h-gram | CALL | Accepted |
| [ADR-0023](ADR-0023-save-safety-policy.md) | Save safety policy: lenient migrate, strict validate, corrupt copies kept | CALL (phone features developer, per the plan's Review Focus 4) | Accepted |
| [ADR-0024](ADR-0024-service-worker-cache-policy.md) | Service worker: per-scope cache names, shell precaching, lazily cached OCR files | CALL (phone features developer) | Accepted |
| [ADR-0025](ADR-0025-tts-hebrew-voice-rule.md) | TTS rule: never speak Hebrew with a non-Hebrew voice | CALL (phone features developer) | Accepted |
| [ADR-0026](ADR-0026-audio-context-on-first-gesture.md) | Audio: the context is created on the first user gesture | CALL (sound designer) | Accepted |
| [ADR-0027](ADR-0027-world-rendering-culling-quality-tap-priority.md) | World rendering: face culling with corner shading, auto quality step-down, tap priority for mobs | CALL (3D world developer) | Accepted |
| [ADR-0028](ADR-0028-pixel-font-pipeline.md) | Pixel font: opentype.js writes OTF, wrapped into WOFF2 by our own script; sizes in multiples of 10px | CALL (block artist) | Accepted |
| [ADR-0029](ADR-0029-content-decisions-parent-items-and-parsing.md) | Content: grade estimate for parent items, exclusions, mixed lines, punctuation | CALL (Hebrew expert) | Accepted |
| [ADR-0030](ADR-0030-game-tuning-decisions.md) | Game tuning: boss threshold and win, starter kit, drops, Leitner timing, new-word pacing, mob exclusion | CALL (game designer) | Accepted |
| [ADR-0031](ADR-0031-parents-area-decisions.md) | Parents' area: gate question, mastery definition, recordings, edits, dialogs, backup file name | CALL (screens developer, parents' area) | Accepted |
| [ADR-0032](ADR-0032-graphics-in-code-original-designs.md) | All graphics in code, original creature designs, deliberately different default avatar colors | USER + CALL | Accepted |
| [ADR-0033](ADR-0033-fun-pass-pacing.md) | Fun-pass pacing: reachable boss, round variety, heart regen, goal chip | CALL (game designer) | Accepted |
| [ADR-0034](ADR-0034-ui-fun-pass.md) | UI fun pass: boss fight, cracking blocks, combos, craft→place | CALL (game designer + screens developer) | Accepted |
| [ADR-0035](ADR-0035-meadow-trades.md) | Emerald trades include meadow blocks | CALL (lead) | Accepted |
| [ADR-0036](ADR-0036-save-never-overwritten.md) | Unreadable save is never overwritten; Hebrew retry screen | CALL (lead + phone developer), from review R3 | Accepted |
| [ADR-0037](ADR-0037-android-back-button.md) | Android back button navigates inside the game | CALL (lead), from review R9 | Accepted |
| [ADR-0038](ADR-0038-review-round-content-and-night.md) | Review round: orphaned mobs, sentence variants, long/abbreviated parent text | CALL (game designer, Hebrew expert, screens developer), from review R1, R2, R4–R8, R10, R11 | Accepted |
| [ADR-0039](ADR-0039-splash-for-returning-players.md) | Returning players start at the splash | CALL (lead) | Accepted |
| [ADR-0040](ADR-0040-share-clip-repackaging-and-keyboard-direction.md) | Share clip repackaging (MP4 defragment, WebM duration) and keyboard row direction | USER (request) + CALL (design) | Accepted |
| [ADR-0041](ADR-0041-hear-label-and-clue-sign.md) | Hear button says "שמעו" until the word has played; the clue becomes a large sign card; hints are short and never leak the answer's family | USER (request) + CALL (design) | Accepted |
| [ADR-0042](ADR-0042-special-events-word-games.md) | Special events: treasure-map crossword, secret-word lock, word-wheel trader; daily and boss scheduling, no heart risk, rewards, contract changes | USER (request) + CALL (design) | Accepted |
| [ADR-0043](ADR-0043-tap-only-controls-walking-purpose.md) | Tap-only controls, reach ring, walking with a purpose: drops, glowing ore spots ('סלע נוצץ'), night approach; contract changes | USER (request) + CALL (design) | Accepted |
| [ADR-0044](ADR-0044-two-islands-word-and-math.md) | Two islands (אי המילים, אי המספרים): what is shared, what is per island, switching and the first visit | USER (structure) + CALL (details) | Accepted |
| [ADR-0045](ADR-0045-save-v2-active-island-at-top-level.md) | Save v2: the active island stays at the top level, the other is parked; additive v1 migration with a `backup-v1` copy | CALL (lead, save developer) | Accepted |
| [ADR-0046](ADR-0046-math-item-model.md) | The math item model: level items and per-fact items, generated exercises, ladders, standard Hebrew terms | CALL (lead, game designer, math expert) | Accepted |
| [ADR-0047](ADR-0047-fuse-adaptive-timers.md) | The fuse: adaptive timers on bosses (both islands) and fast night creatures; a timeout is a regular mistake; parent switch | USER (idea, scope) + CALL (numbers, switch) | Accepted |
| [ADR-0048](ADR-0048-game-clock-and-fake-clock.md) | An injectable GameClock and a manual fake clock for tests | CALL (lead) | Accepted |
| [ADR-0049](ADR-0049-math-ui-contract-overlay-host.md) | The math UI contract: one overlay host (`runMath`), five plug-in games, the digit keypad, left-to-right math rows | CALL (lead) | Accepted |
| [ADR-0050](ADR-0050-economy-across-two-islands.md) | Economy across two islands: recipes, drops, XP, heart points, ore caps, the builder's daily order | CALL (lead, game designer) | Accepted |
| [ADR-0051](ADR-0051-math-biomes-fork-boss-names.md) | Math biomes: the fork after the third boss, boss readiness and fight, final Hebrew names | CALL (game designer, Hebrew expert); the user can override | Accepted |
| [ADR-0052](ADR-0052-parents-math-screens-no-math-lists.md) | Parents' math screens, no math lists in phase 1, the timer switch default on | CALL (lead) | Accepted |
| [ADR-0053](ADR-0053-rename-to-ei-habonim.md) | Game renamed "אי הבונים" (URL unchanged) | USER | Accepted |
| [ADR-0054](ADR-0054-citadel-and-advanced-spelling-contracts.md) | The citadel and the advanced-spelling contracts: no ladder change, citadel items outside the word pools | USER (request) + CALL (lead, game designer, Hebrew expert); the user can override the open questions | Accepted |
| [ADR-0055](ADR-0055-save-v3-and-backup-v2.md) | Save v3: the shared sections `table`, `citadel` and `mathGates`, a one-time `backup-v2`, version 4 refused | CALL (lead, save developer) | Accepted |
| [ADR-0056](ADR-0056-math-phase2-items-biomes-parts-games-bidi-sign.md) | Math phase 2: school-level items, four new biomes, parts-based games, the mirrored-sign rule | USER (request) + CALL (lead, math expert, game designer); the user can override the open questions | Accepted |
| [ADR-0057](ADR-0057-table-monument-and-anti-farming.md) | The multiplication-table monument (חומת הכפל): tiers from mastery, cracks, row crafting, anti-farming | USER (request) + CALL (game designer, lead) | Accepted |
| [ADR-0058](ADR-0058-jump-challenge-and-boss-awakening.md) | The jump challenge (קפיצת יהלום) and the awakened boss | USER (complaint) + CALL (game designer, lead) | Accepted |
| [ADR-0059](ADR-0059-soft-ride-cap.md) | A soft cap on table row rides: one stone past the daily cap, the rides left shown on the row card | CALL (game designer, lead) | Accepted |
| [ADR-0060](ADR-0060-biome-fact-group-first.md) | New multiplication facts come from the current biome's group first (the valley wall fix) | CALL (game designer, lead) | Accepted |
