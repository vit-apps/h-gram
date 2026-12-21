# h-gram: Math Island (אי המספרים), concept and design

Status: **approved for build** by the user on 2026-12-21 ("go, make sure to test extensively, parallelize as much as possible").
Builds on: `design/specs/2026-12-12-h-gram-concept.md`, `CLAUDE.md` and ADR-0001…0043.

Notation: **[USER]** = decided by the user. **[CALL]** = the lead's decision, which the user can override; each one gets a decision record.

## 1. Intent

Expand בונים מילים to 4th-grade math per the Israeli curriculum, for the same children (some struggle, so the content starts lower than grade level). The same fun-first block game: the island, mining, crafting, night creatures and bosses all stay, and math becomes the material you mine with. **Fun is requirement #1**, exactly as for the word island.

## 2. Scope

**Phase 1, built now [USER: "start with the simpler part"]:**
1. Vertical addition (חיבור במאונך) up to 100,000 [USER].
2. Vertical subtraction (חיסור במאונך) up to 100,000 [USER].
3. Multiplication facts 2×2 … 9×9 [USER: "kids are still not good enough remembering a multiplication table"], practised **sporadically** with per-fact spaced repetition.
4. Vertical multiplication: multi-digit × 1 digit, then × 2 digits, results up to 100,000 [USER].
5. Fraction comparison (השוואת שברים) [USER].
6. Adding fractions with the same denominator (חיבור שברים עם מכנה שווה), including results above 1 as mixed numbers [USER].

**Phase 2, later (not now):** multi-step word problems, order of operations, long division, decimals, geometry (angles, quadrilaterals, perimeter and area, solids) [USER listed these; the lead's scope check is in the conversation, not verified against the Ministry document, which couldn't be fetched]. The architecture must make phase 2 a matter of adding skills and games, not redesigning.

## 3. Structure: separate maps [USER]

- There are two islands: **אי המילים** (the existing game) and **אי המספרים** (new). The child switches between them on the map screen (`map`), like changing dimension. The math island unlocks from the start, so it's reachable on day one [CALL].
- **Shared across islands [CALL, one player]:** profile and character, skins, hearts, XP and level, inventory and emeralds, achievements, streak, settings.
- **Per island:** the voxel world, biomes, bosses, night (mobs and pending misses), events, explore state (drops and ores), and progress and mastery.
- Old saves migrate with no loss: the existing world becomes the word island; the math island is generated on first visit.
- The current island is remembered, and the game reopens where the child left off.

## 4. The math games (one per activity) [USER approved the list]

| Skill | Game (child-facing name) | Core interaction |
|---|---|---|
| Vertical add/sub | **מכרה העמודות** | The exercise is a column stack of number blocks. The child fills the result from the ones column on a blocky digit keypad, and each correct digit breaks a layer. Carry and borrow appear as a small block that drops onto the next column. Help is available only where the child got stuck. |
| Multiplication facts | **מסילת הקרונות** | Quick-fire facts. A streak speeds up the minecart and extends the track. Also mixed in sporadically everywhere on the math island (see §5). |
| Vertical multiplication | **בניית המגדל** | Each partial product is one floor; the final sum is the roof. Step by step, with the carry blocks visible. |
| Fraction comparison | **מי גדול יותר?** | Two block bars, e.g. 3/4 vs 5/8. The child taps the bigger one or "שווה". The ladder goes from picture to picture plus symbols to symbols only. |
| Same-denominator addition | **מילוי הבאר** | A well split into n parts fills with 2/8 + 3/8. The child writes the result. Above 1, a second well opens and the answer is a mixed number. |

Each skill has its own **difficulty ladder** (the math expert designs it), e.g. addition: 2 digits with no carry, 2-digit with carry, 3-digit with one carry, 3-digit with several, then up to 5-digit. The first level is below grade (3rd grade) for children who struggle [CALL, consistent with the word island starting at 2nd grade]. Exercises are **generated** (seeded RNG), not taken from a bank, and every generator is property-tested.

## 5. Sporadic multiplication facts [USER]

- Each fact a×b (2…9, with a×b and b×a counted as one fact) has its own Leitner schedule, like a word.
- The facts appear sporadically: as roughly 1 exercise per math mining round, as warm-ups before math boss fights, as night creatures, and inside the minecart game.
- They start with the 2, 5 and 10 tables, then 3/4, then 6–9 [CALL].
- They are **not** shown on the word island; the maps are separate [CALL].

## 6. Timer for some creatures and every boss [USER: "make it time bound, start generously first"]

- **Applies to:** every boss fight on **both** islands; on both islands, some marked night creatures (a visibly different "fast" creature, about 1 in 3) [CALL]. Mining rounds, events, recovery and quests have no timer.
- **Shown as:** a burning fuse or torch next to the exercise, with no numeric countdown [CALL].
- **Generous at first, then adaptive:**
  - Per skill or exercise type, the limit starts generous: e.g. 3× a calibrated expected time, and at least 45 s for a vertical exercise, 20 s for a fact, 40 s for a spelling exercise. The game designer sets the numbers.
  - It shrinks slowly toward about 1.5× the child's own recent median, and never below a floor.
  - After a timeout or a mistake it relaxes again.
- **Running out of time** counts as a regular mistake: a heart is lost and the item comes back at night. Nothing else is taken away.
- A parent setting can turn timers off. Default on [CALL].

## 7. Everything else carries over

- **Island:** the math island has its own biomes in a math flavor, e.g. the column mine, the minecart valley, the tower mountains and the wells meadow; the game designer and math expert decide. Each has a boss whose fight mixes that biome's skills, and beating it opens the next biome.
- **Gameplay:** ⛏ mining rounds feed the island economy, and so do glowing ore, drops, crafting and building, the same as on the word island. Mistakes become night creatures; the villager gives math quests; special events can come later.
- **Parents' area:** progress per math skill, per multiplication fact (a 2–9 heat map) and per island; the timer switch. Parents can't add math lists in phase 1 [CALL].
- **Parents' guide:** gets a math section, kept in sync in both copies.

## 8. Constraints (unchanged and extended)

- Hebrew only, RTL. **Numbers, vertical columns and fractions are laid out left to right, as in a math notebook**, inside the RTL UI. Digits are allowed, and the no-Latin rule still holds.
- Input comes only from the in-game **digit keypad** (0–9, ⌫, ✔, and a fraction-bar field where needed). No OS keyboard.
- Fonts: the clear font for digits at ≥ 40 px. 360×640 must work. 30 fps at 4× throttle on both islands.
- Original art and generated audio; all data local.
- Mathematical correctness is critical: every generated exercise is checked by tests against an independent oracle, and the math expert reviews the Hebrew math terms (מחובר, סכום, הפרש, מכפלה, מונה, מכנה, שבר מעורב, …).

## 9. Testing [USER: "test extensively"]

- **Unit tests:**
  - property tests for every generator, over thousands of seeds: the answer is correct, in range, with the intended carry or borrow count, the difficulty level is respected, and fractions are reduced or not as specified
  - checker tests: equivalent forms, mixed numbers, leading zeros
  - per-fact Leitner tests, timer adaptation tests (fake clock), save migration tests (old save → two islands)
- **E2E (Playwright, phone), for every game, both through test hooks and through real taps on the keypad and tiles:**
  - island switching keeps the shared stuff and separates the rest
  - math night creatures, a math boss with a timer, a timed creature on the word island
  - timeouts (fake clock)
  - the parents' math progress screen and the timer switch
  - no-Latin, RTL with LTR numbers, 360×640, perf on the math island, offline
- The game designer does a fun review of the screenshots; the math expert does a correctness and terminology review.

## 10. Team

A new agent, **math-expert (Opus)**, owns the math pedagogy, the skill ladders, the generators and checkers (`src/math/**`) and the math terms. Others keep their roles: game-designer (rules, timer, economy), world-dev (second island), screens-dev (math exercise UI, map switching, parents' math screens), phone-dev (save schema and migration), block-artist and sound-designer (math-island look and sounds), tester, writer, reviewer, hebrew-expert (all new Hebrew strings).
