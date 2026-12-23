# ADR-0054: The citadel and the advanced-spelling contracts: no ladder change, citadel items outside the word pools

- **Status:** Accepted. Open questions 3 and 4 of the plan (the citadel's home, the key limits) went to the user; the defaults below are what is built, and the user can override them.
- **Date:** 2026-12-23
- **Decided by:** USER (asked on 2026-12-23 for "more advanced games and more challenging exercises for the spelling") + CALL (lead, in the plan's reconciliation table, rows 14 to 17; game designer for the citadel rules; Hebrew expert for the content)

## Context

The word island has one difficulty curve: the 10-step word ladder (`WORD_LADDER`) and the sentence ladder (`SENTENCE_LADDER`). A strong reader fast-tracks to the top and then sees the same screens again. The top of the bank is grade 5, and its traps are single letters (ט/ת, כ/ק, א/ע). It does not teach why a word is spelled the way it is: the root, the prefix, the meaning of a homophone, proofreading.

Two specs were written in parallel and disagreed. The Hebrew expert (`design/specs/spelling-advanced-pedagogy.md`) proposed new exercise formats inside the existing ladders and a grade-6 band. The game designer (`design/specs/spelling-advanced-gameplay.md`) proposed a parallel track, the citadel (מצודת האתגרים), with six stations. A saved word level is an index into the ladders, so any change to a ladder can silently change what a saved level means. The plan (`design/plans/2026-12-23-math2-spelling-advanced-plan.md`, section 0) had to pick one.

## Options considered

- **New `ExerciseType`s inside the ladders** (the pedagogy proposal). Rejected: a new step shifts every saved level above it, and every `switch` over exercise types in the generator, the checker and the screens would grow.
- **A seventh word biome after fire.** Rejected for now (open question 3): the child who needs the harder games most is the one who finds the game too easy, and a biome after fire would hide them for weeks. It stays a phase 2b option; the citadel stations can become its round types later.
- **A `ParagraphItem` content kind for the scroll.** Rejected: a new item kind ripples through every word switch.
- **Grade-6 content mixed into the existing biomes.** Rejected for the advanced steps: it would change every word pool. Step A is the exception (below).
- **A parallel track, the citadel, with the pedagogy formats living in its stations.** Chosen.

## Decision

- **The citadel is the vehicle.** The pedagogy formats map to stations: `glue` to the sentence bridge (גשר המשפטים), `choose-in-context` to the homophone duel (דו־קרב המילים), `proofread` to the detective (בלש השגיאות), `root-tap` and `family-sort` to the root forge (נפחיית השורשים), `paragraph-dictation` to the story scroll (מגילת הסיפור). The spelling-bee arena (זירת האיות) is the fluency station. **No `ExerciseType` is added and no ladder changes.**
- **Citadel items stay out of the word pools.** `ContentRegistry.get()` and `ContentRegistry.citadel()` can reach them. `all()` and `byBiome()` return exactly what they did before, byte for byte. A citadel item never reaches a word round, boss readiness, an event or a quest. The night and prune pools (`ui/math-flow.ts`) do include `citadel().items`, so a citadel miss becomes a night creature and is not pruned on a world mount.
- **Where the content lives.** Step A of the pedagogy (prefixes and the ה-merge, irregular plurals, basic homophones, the ו/י edge, finals) goes into the existing bank and biomes with the existing ladders. Steps B and C live in `src/content/citadel/*`: grade 6, `track: 'citadel'`, ids `w-adv-*` and `s-adv-*`. `Grade` gains the value 6 ("כיתות ה–ו"); parent items stay 2 to 5.
- **Paragraphs are `ScrollDef`s** (citadel content that points at sentence ids), not a `ContentItem` kind.
- **Stations plug into one host** through `StationFactory` (`src/ui/screens/citadel/stations.ts`), the same pattern as the math host. The puzzles are pure core builders in `src/core/citadel/*.ts`, deterministic from a seed, fed by content modules. The test bridge gets `citadelShown` and its companions, and the host calls them on every step.
- **Stakes.** Hearts are never at stake in the citadel, except at the scroll, the one real boss. Each run has 3 lanterns; a mistake puts one out. The child keeps the chest for what was done, and nothing the child owns is lost.
- **Mastery mapping** (`recordCitadelWord`, built on the event rules of ADR-0042): a bank item produced without help is a normal correct answer; recognition from two options is practice for a word at level 3 or more; a wrong spelling is a normal miss and goes to `pendingMisses`; an arena timeout records nothing and costs a lantern; revealed help is a miss; the fast track never applies. A citadel item that is not a bank item is practice only (stats and streak, no mastery).
- **Opening.** Each station opens with a word-island boss or by a fast lane (evidence of skill, so a strong reader does not wait). The scroll opens with the fire boss or with 2 stars at the top tier on the other five stations. The numbers are in `design/specs/game-rules-tuning.md` and `src/core/citadel.ts`.
- **Keys keep mining the core loop** (open question 4, default as written): a full word round gives one citadel key, at most 3, and the first run of each station each day is free. The citadel is closed at night and at 0 hearts.
- **Named misconceptions.** The app injects `misconceptionDistractors` (`src/content/misconceptions.ts`, 21 rules) into `GenerateCtx.misconceptions`. When it returns distractors for a word, pick-correct, find-mob and broken-ai use them before `misspell`. When the field is absent, the output is identical to phase 1 (500 seeds are snapshotted before and after).
- **Deferred to phase 2b:** punctuation (`punctuate`), the seventh word biome.

## Consequences

- Every saved word level keeps its meaning. A child who mastered the ladder sees new content the same day, with no placement test.
- Citadel progress is a new save section (ADR-0055). The citadel tower on the island grows one layer per star.
- Content owners write two kinds of content: step A into the bank, and the citadel modules. A registry test (`tests/unit/content/registry-citadel.test.ts`) pins that citadel items are in `get()` and `citadel().items` and never in `all()` or `byBiome()`.
- The pedagogy's step B and C formats as ladder steps are not built. If they are wanted later, that needs a new ADR that supersedes the mapping above and a ladder migration.
- Parents see the citadel in the guide and its progress (stations, stars, seals) on the parents' math and progress screens.
