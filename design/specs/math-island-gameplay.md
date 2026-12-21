# Math island (אי המספרים): gameplay spec, phase 1 (game-designer)

Builds on `design/specs/2026-12-21-math-island-design.md` (approved; its [USER] decisions are not changed here) and on `design/specs/game-rules-tuning.md` (every word-island number stays unless this file says otherwise). Skill-level contents, generators and checkers are the math-expert's (`src/math/**`, `design/specs/math-ladders.md`). This file fixes **which levels live where, how they are scheduled, rewarded and timed**. Level ids below (`add.1`…) are working names: if `math-ladders.md` splits a skill into a different number of levels, the biome keeps the same skill range and the rules below apply per level.

Notation: **Refines [CALL]** marks a change to a lead [CALL], with the reason. **Request →** marks something outside game-designer ownership.

Design lens, unchanged: the child is 7–10, a struggling child must keep moving, rewards come often, nothing is humiliating, and the learning rigor lives in the scheduler.

---

## 0. Core model: what an "item" is on the math island

Exercises are generated, so mastery cannot be per exercise. Two kinds of math item, both stored as ordinary `ItemProgress` (same Leitner boxes, same `applyOutcomeForKind` rules) in the shared `progress` record. Ids never collide with word ids.

| Kind | Id | Count | Ladder (index = level) | Learned |
|---|---|---|---|---|
| **level item**: one skill level, e.g. "3-digit addition, one carry" | `m-add.3`, `m-sub.2`, `m-mul.1`, `m-cmp.4`, `m-fadd.3` | about 25 | `MATH_LADDER = ['guided', 'plain', 'solo']` | level ≥ 2 (`LEARNED_LEVEL`, unchanged) |
| **fact item**: one multiplication fact; a×b and b×a are one item | `f-3x7` (smaller factor first), `f-10x4` | 36 (2…9) + 8 anchors (10×2…10×9) | `FACT_LADDER = ['fact-choose', 'fact-type', 'fact-missing']` | level ≥ 2 |

- `guided`: the carry/borrow slots are highlighted, partial-product floors are outlined, the fraction bar is pre-split; help is always offered. `plain`: no highlights; help appears only where the child is stuck (§2.4). `solo`: as plain, help only after a wrong digit. A fresh exercise is generated every time at the item's level step.
- `fact-choose`: 3 big answer blocks (the right one, ±a, a neighbour product). `fact-type`: keypad. `fact-missing`: `6 × ? = 42` on the keypad. The display order of the factors is random each time, so both orders get practised.
- Why a 3-step ladder for both: `LEARNED_LEVEL = 2`, `LEVEL_UP_STREAK = 2` and `DROP_FROM_LEVEL = 2` then work unchanged. A level item needs 4 correct answers to be learned (2 guided, 2 plain), or 1 with the fast-track.
- **Fast-track (math)**: first attempt correct, zero wrong digits, no help, and `timeMs < 0.6 × expected(ex)` (§4.2) → +2 levels (learned at once). Facts: first attempt correct in < 3 s → +2. Reason: the 8 s word rule is meaningless for a 40 s vertical exercise; relative to expected time it lets a strong child skip what they know, which is the math equivalent of the word fast-track.
- Leitner, the on-time-only box rule, the 10-minute first interval and recovery semantics are exactly as on the word island.
- `m-` items have `kind: 'math-level'`, `f-` items `kind: 'math-fact'`. **Request → lead (`src/core/types.ts`, ADR):** math item kinds, `ladderFor` for them, `ExerciseContext` unchanged.

### 0.1 Outcome of one math exercise (binary, as `recordExercise` needs)

| Game | Correct | Wrong (miss → heart, night, mastery down) |
|---|---|---|
| Vertical (add/sub/mul) | finished with ≤ 1 wrong digit and no digit revealed | 2nd wrong digit in the **same** cell reveals that digit → miss; or 3 wrong digits in total; or timeout |
| Fact | first entry right | wrong entry or timeout (one try) |
| Fraction comparison | first tap right | wrong tap or timeout |
| Fraction addition | right value in the form the level asks | wrong value or timeout. Right value in the wrong form (11/8 where a mixed number is asked, or unreduced where reduced is asked) = **nudge, no try used** ("כמעט! כתבו כמספר מעורב"), like the final-letter nudge |

A heart is lost at most **once per exercise**, never per digit. Reason: a 5-digit subtraction has 5–9 entries; per-digit hearts would empty the bar in one exercise and teach fear of long exercises.

---

## 1. Biomes

Five biomes, linear for the first three, then a **fork**. All palettes are original, built from code-generated textures (block-artist).

| # | Id | Name (working; hebrew-expert finalizes) | Skills introduced | Facts group | Palette / blocks | Boss |
|---|---|---|---|---|---|---|
| 1 | `quarry` | **מחצבת הספרות** | add.1 2-digit no carry · add.2 2-digit with carry · add.3 3-digit one carry · add.4 3-digit several carries | **A**: ×2, ×5, ×10 (23 facts) | warm terracotta and sandstone; **number-stone** blocks (stone with an engraved digit), stacked crates, a crane of wood beams | **גולם הספרות**: a golem built from numbered blocks; each hit knocks out one digit block |
| 2 | `canyon` | **קניון החיסור** | sub.1 2-digit no borrow · sub.2 2-digit borrow · sub.3 3-digit one borrow · sub.4 3-digit, borrow across zero · add.5 4-digit | **B**: ×3, ×4 (11 new facts) | layered red and ochre rock bands (each band one "place value"), rope bridges, a dry river of pebbles | **עורב ההשאלה**: a big blocky crow that steals a digit from the column; a correct answer makes it drop the digit back |
| 3 | `valley` | **עמק הקרונות** | add.6 5-digit (≤ 100,000) · sub.5 4-digit · sub.6 5-digit, across zeros | **C**: 6–9 (10 new facts) | green hills crossed by **rail** blocks, wooden trestles, coal carts, a lantern-lit station | **קטר הרעם**: a runaway locomotive; each hit uncouples one wagon |
| 4a | `towers` | **הרי המגדלים** | mul.1 2-digit × 1 · mul.2 3–4-digit × 1 · mul.3 2-digit × 2-digit · mul.4 3-digit × 2-digit (≤ 100,000) | review of all facts | slate-blue cliffs, scaffolding, stacked floors of brick and **beam** blocks, flags on top | **שומר הצריח**: a guardian on top of an unfinished tower; each hit adds a floor that lifts the child up to it |
| 4b | `wells` | **אחו הבארות** | cmp.1 same denominator (picture) · cmp.2 same numerator (picture) · cmp.3 related denominators, 3/4 vs 5/8 (picture + symbols) · cmp.4 symbols only · fadd.1 sum < 1 · fadd.2 sum ≤ 1, incl. a whole · fadd.3 sum > 1 → mixed number | review of all facts | soft meadow, round stone wells, water blocks in quarter/eighth-bar tints, a windmill | **רוח הבאר**: a water spirit; each hit fills one more part of a giant well until it overflows |

### 1.1 Unlock rule

- `quarry` is open on day 1 (math island reachable from the start, [CALL] kept).
- Boss of `quarry` → `canyon`. Boss of `canyon` → `valley`.
- **Refines [CALL] ("beating it opens the next biome"): the `valley` boss opens both `towers` and `wells`.** `current` moves to `towers`; the map shows the fork with both glowing. Reason: same-denominator fractions and picture comparison don't depend on 2-digit multiplication. A child stuck on mul.3 would otherwise never see fractions, the most visual and kindest game. A fork also gives the child a choice, which raises ownership.
- Each boss beaten on the math island → biome unlocked + reward (§3.4). Both 4a and 4b beaten → achievement `math-all-biomes` (**Request → lead**: AchievementId).
- **Request → lead:** `MathBiomeDef { id, order, unlocks: MathBiomeId[], levels: string[], factGroup?: 'A'|'B'|'C', rewardSkin }`; a math `winBoss` that unlocks a list. The word island's `winBoss` is untouched.

### 1.2 Fact groups open gradually ([CALL] "2, 5 and 10 first, then 3/4, then 6–9" kept)

- Group A is open from the start. Group B opens when `canyon` unlocks **or** when 70% of group A is learned, whichever comes first. Group C: when `valley` unlocks or 70% of A∪B is learned.
- The ×10 anchors (`f-10xN`) are easy confidence builders; the parents' 2–9 heat map shows them as a separate "×10" strip.

### 1.3 Boss readiness (math)

Ready when **all** hold:
1. every level item of the biome is learned (level ≥ 2) and has `correct ≥ 2`;
2. `valley` only: ≥ 6 of the 10 group-C facts are learned (it is the facts biome);
3. no mobs waiting **on this island**, hearts ≥ 3 (`BOSS.minHearts`), boss not beaten.

Facts don't gate `quarry` and `canyon`. Reason: at about 1 fact per round, 70% of group A (17 facts × 4 answers) would take about 70 rounds; facts are meant to be sporadic, not a wall. Estimated rounds to the first math boss (4 level items, 4 answers each, 4 level slots per round, at 80% correct): strong about 3–4, average about 6–8, struggling about 12–15. A math round is about 2 minutes, so the first math boss lands in the first or second session, as on the word island. **Request → tester / mine:** `tests/unit/core/math-pacing.test.ts` with the same three child profiles as `pacing.test.ts`, guarding: strong ≤ 6, average ≤ 12, struggling ≤ 25 rounds to the quarry boss.

### 1.4 Boss fight mix and win rule

Each math boss: **2 warm-up facts + 6 fight exercises; win at 4 of 6** (`BOSS.winAt` unchanged).

- **Warm-ups** (both islands' rule set, math only): 2 facts in a minecart "charge-up" ride toward the boss (due fact first, then weakest learned fact of any open group). Timed with the fact timer. Hearts are **not** at stake; mastery is recorded normally (a miss goes to tonight's misses). Each correct warm-up gives a **spark** (⚡ icon by the hearts): a spark absorbs the heart loss of one fight mistake (the mistake still counts as a miss for the win rule). Reason: makes facts matter in the most exciting moment without letting them decide the fight.
- **Fight, 6 exercises, easy → hard** (the climax builds as on the word island), from the biome's level items at their own step but never easier than `plain`:

| Biome | 6 exercises (in order) |
|---|---|
| quarry | add.1, add.2, fact (group A, `fact-type`), add.3, add.4, add.4 |
| canyon | sub.1, add.4, sub.2, sub.3, sub.4, add.5 |
| valley | fact C, sub.5, fact C, add.6, fact C, sub.6 |
| towers | fact, mul.1, mul.2, mul.2, mul.3, mul.4 |
| wells | cmp.2, cmp.3, fadd.1, cmp.4, fadd.2, fadd.3 |

- Every fight exercise and warm-up is **timed** (§4). A loss keeps everything earned; the boss can be retried at once if hearts ≥ 3 (as now).

---

## 2. Math mining round

`ROUND_SIZE` stays 5: **4 level slots + 1 fact slot** (valley: **3 level + 2 fact**). Reason: a vertical exercise takes 20–60 s, so 5 of them would be a 3–4 minute round; 4 + a fast fact keeps a round near 2 minutes and gives the "about 1 fact per round" the user asked for.

### 2.1 `buildMathRound(state, mathContent, rng, now): MathSlot[]` (new, `src/core/math-round.ts`)

A slot is `{ itemId, seed }`; **the same level item may fill up to `maxCopies = 3` slots** (each with its own seed, so a new exercise each time). Reason: the math pool is small (a new player has exactly one open level item); `buildRound`'s unique-id rule would leave rounds empty. Fact items stay unique within a round.

Level slots, in order (same structure as `buildRound`):
1. **due** level items, most overdue first, at most `maxDue = 2`;
2. **new level**: at most **1** per round, only if (a) its predecessor in the biome list is learned, (b) fewer than `maxLevelsInProgress = 2` level items are seen-but-not-learned, (c) it belongs to the current biome; a brand-new island seeds `add.1` as new;
3. **in progress** (seen, level < 2): current biome first with share 0.7 (`currentBiomeShare`), weighted by `ladder length − level`, copies allowed;
4. **review** of learned level items not due (weakest, then least recent) — this keeps old levels alive when the current biome is all learned;
5. still short: repeat the newest in-progress item up to `maxCopies`.

Fact slot(s):
1. a **due** fact; else 2. an **in-progress** fact (weighted to the lowest level); else 3. a **new** fact from the open groups, only while fewer than `maxFactsInProgress = 4` facts are in progress (lowest group first, then random); else 4. the least-recently-seen learned fact.

Tonight's mobs (this island) are left out, as on the word island.

### 2.2 `planMathRound` (variety and order)

- Exercise step = the item's level step (`guided`/`plain`/`solo`). Copies of one level item: the 2nd and 3rd copies may stretch **down** to `guided` if the first was a miss in this round (a gentle second chance); never up.
- Order: easiest first (by the level item's position in its skill list, then step), the fact slot **in the middle** (slot 3 of 5), never the same level item twice in a row when another is left. Reason: the fact is a quick "breather" between long exercises, and the minecart hop mid-round is a burst of speed.

### 2.3 What happens around the round

Unchanged from the word island: drops per correct answer (§3), perfect-round bonus (5/5), heart regen (§3.3), `countMiningRound`, ore spawn after a round (§5.3), night trigger.

### 2.4 Help in vertical games ("only where the child got stuck")

- `guided`: carry/borrow slots always outlined; the help button (🔦) is visible.
- `plain` / `solo`: the help button appears on a column after **1 wrong digit** in it, or after **15 s** with no input on it (`plain` only). Help shows that column's carry/borrow block and the sub-sum ("7 + 8 = 15") but never writes the digit. Help used → still correct if §0.1 holds, but **no fast-track and no Leitner box advance** (the level streak still counts). Reason: help is learning, not proof.

---

## 3. Drops and economy

### 3.1 Shared vs per island

Inventory and emeralds are shared ([CALL] kept). The math island adds its own placeable blocks; recipes stay as they are in phase 1.

**Request → lead (types) + block-artist:** new `BlockId`s: `number-stone`, `terracotta`, `rail`, `rock-band`, `beam`, `slate`, `well-stone`, `water-glass` (and their textures). Each math biome's blocks unlock for placing when the biome opens.

### 3.2 Drops per correct math answer (`mathDrop`, pure, like `rollDrop`)

`tier = levelTier(item) + floor(step / 2)`, capped at 5, then the same tier table as `rollDrop` (common ×3 / coal / iron / gold / diamond, pickaxe +1, `nightRareFactor` while **this island's** mobs wait).

| Item | `levelTier` |
|---|---|
| add.1–2, sub.1–2, facts group A | 0 |
| add.3–4, sub.3–4, facts group B | 1 |
| add.5–6, sub.5–6, mul.1, cmp.1–2, facts group C | 2 |
| mul.2, cmp.3–4, fadd.1–2 | 3 |
| mul.3, fadd.3 | 4 |
| mul.4 | 4 (reaches 5 at `solo`) |

`COMMON_DROPS` for math biomes (wood in every table, same reason as on the word island): quarry `number-stone 3, terracotta 2, wood 3, stone 1`; canyon `rock-band 3, sand 2, wood 2, stone 1`; valley `rail 2, grass 2, wood 3, coal-ore 0.5`; towers `beam 3, slate 2, brick 1, wood 2`; wells `well-stone 2, water-glass 2, flower 2, grass 1, wood 2`.

- **Vertical exercises with ≥ 6 written digits** (a 4–5-digit add/sub, any mul.2+) give **common ×4** instead of ×3 (`DROP.longExerciseCommon`). Reason: drops are per answer; a 50 s exercise must not pay less per minute than three 15 s words, or the math island feels stingy.
- **Facts give half a drop**: common ×2 at tiers 0–1; no rare roll. Reason: a fact takes 3 s; full drops would make the minecart the best farm in the game.

### 3.3 XP and hearts (shared, so weighted against farming)

- XP per correct: fact **+1**, other math **+2**, mul.3–4 **+3**; mob +3, perfect round +5 (unchanged).
- Heart regen counts **points**, not answers: fact 1 point, every other correct answer (both islands) 2 points; one heart per **10 points** (`HEARTS_REGEN.pointsPerHeart = 10`). For word-only play this is identical to "every 5th correct". Reason: without it, 5 quick facts (15 s) would refill a heart.
- **Request → lead/phone-dev:** a `heartPoints` counter in the save (today the regen counts `totalCorrect`).

### 3.4 Emeralds and other cross-island anti-farming rules

| Source | Rule | Reason |
|---|---|---|
| Math boss win | +2 emeralds + the biome's skin (**Request → lead**: 5 new `SkinId`s, e.g. `digit-miner`, `canyon-ranger`, `rail-rider`, `tower-builder`, `well-keeper`) + an apple | the biggest win on the island pays like a skin-week |
| Math villager order (§6.4) | +1 emerald, **once per local day** | mirrors the word island's daily event chest |
| Word island daily event | unchanged, +1 emerald | — |
| Ore spots | per island `maxSpawnsPerDay = 3`, **shared total 5/day**; `dailyGuaranteed` 1 per island (counts toward the total) | 4 → 5 total for a two-island player: more play is rewarded, but switching islands can't double rare loot |
| `nightRareFactor` | uses the **current island's** night only | a waiting word night must not tax math mining and vice versa |
| Perfect round, mob drop | unchanged; mob drops come from the current island's biome table | — |
| Recovery, untimed practice | no XP, no drops (unchanged) | the apple can't farm |

Expected emerald income for a daily two-island player: about 2/day + boss wins, i.e. a 5-emerald skin every 2–3 days. Acceptable: the trade list is short and emeralds also buy blocks.

### 3.5 Crafting on the math island

Same recipes, same costs. The crafting challenge on the math island is **one fact at its own level** (the weakest in-progress or due fact; context `crafting`, untimed). Reason: recipe words are word-island items; a fact keeps crafting quick and still practices. Requires the math island's content, so `canCraft` is unchanged and only the challenge source differs (screens-dev).

---

## 4. The timer (both islands)

### 4.1 Which fights are timed

| Encounter | Timed? |
|---|---|
| Every boss exercise, both islands; math boss warm-ups | **yes** |
| **Fast night creature** (both islands) | **yes** |
| Regular night creature | no |
| Mining, ore rounds/minecart ride, events, recovery, quests, crafting | no |

**Fast creature rule** (deterministic, `isFastMob(state, itemId, nightDay)`):
- `hash(itemId + nightDay) % 3 === 0` → fast (about 1 in 3, [CALL] kept);
- never on the island's **first-ever night** (the child meets mobs before meeting the fuse);
- never for an item at level 0 (word: `missing-letter`/`find-mob`; math: `guided` / `fact-choose`): a timer on something not yet understood only measures fear;
- at most **2** fast creatures per night; if the night has ≥ 3 mobs and none qualified, the mob with the highest level becomes fast (so the mechanic is felt every night after the first);
- **Marking** (block-artist / world-dev): a lit fuse on the creature's head with a spark particle, a faint orange glow outline, a slightly quicker bob; it approaches at `0.5` blocks/s instead of `0.35`. In the night list and the fight header a small 🧨 fuse icon. Name prefix in Hebrew via hebrew-expert (working: "… הזריז").
- A fast creature drops **+1 extra common stack** when defeated. Reason: risk earns reward; the child should *want* to catch the fast ones.

### 4.2 Expected time and initial limit per exercise type

`expected(ex)` is a calibrated guess for a 2nd–4th grader. **Initial limit = max(minInitial, 3 × expected)**, which is also the cap (the timer never gets more generous than it started).

| Timer key | `expected(ex)` | `minInitial` | Initial limit (typical) | Absolute floor |
|---|---|---|---|---|
| `missing-letter`, `pick-correct` | 6 s | 40 s | 40 s | 10 s |
| `sound-alike` | 8 s | 40 s | 40 s | 10 s |
| `scramble` | 12 s | 40 s | 40 s | 12 s |
| `find-mob` | 12 s | 40 s | 40 s | 12 s |
| `hear-tiles` | 14 s | 40 s | 42 s | 15 s |
| `missing-word` | 14 s | 40 s | 42 s | 15 s |
| `hear-type` | 15 s | 40 s | 45 s | 15 s |
| `broken-ai` | 35 s | 40 s | 105 s | 35 s |
| `dictation` | 40 s | 40 s | 120 s | 40 s |
| `fact` (all fact steps) | 5 s | 20 s | 20 s | 6 s |
| `vertical-add`, `vertical-sub` | 4 s + 4 s × result digits + 3 s × carries/borrows | 45 s | 2-digit 45 s; 5-digit with 4 borrows 108 s | 20 s |
| `vertical-mul` | 6 s + 5 s × written digits + 3 s × carries | 45 s | mul.1 ≈ 60 s; mul.4 ≈ 200 s | 30 s |
| `frac-compare` | 8 s | 25 s | 25 s | 8 s |
| `frac-add` | 15 s (+ 8 s if the result is mixed) | 45 s | 45 s / 69 s | 15 s |

The fuse starts **after** the first TTS playback ends (hear types) and **pauses** during a replay, while the page is hidden, and during the "wrong digit" shake (0.6 s). Help does not pause it.

### 4.3 Adaptation (per timer key, from the child's recent median)

State per key (shared across islands, it is the child's speed): `{ factor, ratios[], timeoutsInRow }`, `factor` starts at **3.0**.

- **Sample**: every *correct* answer of that key in any context except recovery, timed or not, adds `ratio = min(3, timeMs / expected(ex))` to `ratios` (keep the last **9**). Untimed mining gives the most honest speed data.
- **Limit** for an exercise: `limit = clamp(factor × expected(ex), floor_key, initial(ex))`.
- **Target**: `target = max(1.0, 1.5 × median(ratios))` — about 1.5× the child's own median, never below the expected time itself.
- **Shrink** (slow): after each correct **timed** answer of that key, if `ratios.length ≥ 5`: `factor = max(target, factor × 0.95)`. From 3.0 to 1.5 takes about 14 timed successes, i.e. several boss fights and nights. No shrink before 5 samples.
- **Relax on timeout**: `factor = min(3.0, factor × 1.3)`, `timeoutsInRow += 1`; **2 timeouts in a row on the same key → factor = 3.0** (back to the start).
- **Relax on a wrong answer (not a timeout) in a timed fight**: `factor = min(3.0, factor × 1.1)`. Reason: a mistake under time pressure often *is* time pressure.
- A correct timed answer sets `timeoutsInRow = 0`.
- The fuse never shrinks *during* an exercise; the new limit applies from the next one.

**Comfort margin**: for keys whose floor is ≤ 10 s, the limit never goes below `floor_key + 2 s` once adapted (`fact` 8 s, `frac-compare` 10 s, `missing-letter`/`pick-correct`/`sound-alike` 12 s). Worked example (fact): median 4 s → ratio 0.8 → target 1.2 → 1.2 × 5 s = 6 s, raised to 8 s. Reason: the fuse should feel like excitement, not a race the child barely wins.

### 4.4 What a timeout does

Exactly a regular mistake ([USER]): the fuse pops (a soft "pff", not an explosion), the correct answer is shown as for a miss, one heart is lost (shield and sparks apply), the item goes to pending misses (or the mob stays), mastery records a wrong answer with `timeMs = limit`. Nothing else is taken away: no drops lost, no streak reset, no boss reset beyond the miss itself.

### 4.5 The parent switch

`settings.timers: boolean`, default **on** ([CALL] kept). Off → no fuse anywhere, no timeouts, fast creatures look and behave like normal ones (no glow, normal speed, no extra drop); adaptation samples keep being collected, so turning it back on starts from a fitting limit. **Request → lead/phone-dev:** `Settings.timers`, `SaveState.timers: Record<TimerKey, TimerState>` + migration (defaults: factor 3.0, empty ratios). Mine: `src/core/timer.ts` (`timerLimit`, `recordTimerSample`, `onTimeout`, `onTimedWrong`, `isFastMob`), tested with a fake clock.

---

## 5. Island switching

### 5.1 Map screen UX (screens-dev)

- The map gets a two-tab **island switcher** at the top: two big stone tabs, "אי המילים" (with a letter-block icon) and "אי המספרים" (with a number-block icon). The current island's tab is raised; the other shows status dots: 🔥 boss ready, 🌙 night waiting, ✨ new (until first visit).
- Below the tabs, the selected island's biome path (word: the existing six; math: 3 in a line, then the fork drawn as two branches).
- Tapping the other island's tab shows its path; a big button **"עוברים לאי"** under it switches. Switching plays a **portal transition** (purple swirl, rising chord, 0.8 s), sets `currentIsland`, and returns to the world screen on the new island. Reason: two taps prevents accidental switching; the portal makes switching an event ("changing dimension").
- On first-ever switch to the math island, the island is generated, and the welcome sequence (§7.6) runs.
- Switching is always allowed (also during a night: each island's night simply waits on that island). The map is unreachable mid-round, so no exercise is ever interrupted.

### 5.2 Shared vs per island (design §3, made precise)

| Shared | Per island |
|---|---|
| profile, character, skins, hearts, XP and level, inventory and emeralds, achievements, streak and daily stats, settings (incl. timers), timer adaptation state, heart points, `progress` record (ids partitioned by prefix) | voxel world and avatar position, biomes `{unlocked, current, bossesBeaten}`, night `{active, mobs, lastNightDay, pendingMisses}`, events (word island only in phase 1), explore (drops, ores, ore counters, `miningRoundsDone`, tutorial), math villager order day |

### 5.3 World screen on each island

- The HUD (hearts, XP, emeralds, inventory) is identical. A small **island chip** next to the biome name shows the island icon; tapping it opens the map.
- The goal chip uses `nextGoal` with **that island's** content and state. On the math island the order is: rest → night → boss ready → ore (minecart ride) → math villager order → new affordable recipe → boss almost ready ("עוד 1 שלב") → mine. (No events in phase 1.)
- **Night per island**: a miss on the math island goes to the math island's `pendingMisses`. Each island has its own `lastNightDay`; the first night *ever* on each island falls at 3 misses (`firstNightMisses`), later at 5. The session-start night runs on world mount for the island being entered, if that island hasn't had a night today and has due items. Reason: each island gets its own "creatures come back" rhythm; a child who switches islands meets the night of the island they enter.
- **Events**: the word island's daily event is unchanged; its `roundGate` counts today's exercises on either island (a math round can "open" the word gift — a reason to visit the other island). The math island has no events in phase 1.
- **Ores**: per island, rules of `core/explore.ts` with the caps of §3.4. On the math island a 'סלע נוצץ' starts the **minecart ride** (§7.2) instead of a 3-word mini-round: 6 facts, untimed, loot units = `ceil(correct / 2)` (max 3) of the ore's material, +1 for 6/6, pickaxe +1 per stack. Reason: 6 facts ≈ 30 s, the same effort and loot as a 3-word ore round. Ore kinds by math biome: quarry coal 3, iron 1; canyon coal 2, iron 2, gold 0.5; valley coal 1, iron 2, gold 1; towers iron 2, gold 2, diamond 0.5; wells iron 1, gold 2, diamond 1.
- Achievements are shared; `first-night`, `first-boss`, `perfect-round` etc. are earned on either island. `words-N` counts word items only.

---

## 6. Mastery integration

### 6.1 Progress shown

- Per level item: step (guided / plain / solo), learned yes/no, Leitner box, last seen. Per skill: the highest learned level ("חיבור: עד 3 ספרות עם כמה המרות").
- Per fact: level and box → the parents' 2–9 heat map (learned = green, in progress = yellow, recent misses = red, unseen = grey) plus the ×10 strip.
- Per island: biomes beaten, current biome, boss progress (`ready / needed` level items).

### 6.2 Night creatures for math items

- `startNight` (this island): pending math misses first, then most-overdue due math items, max 6 (unchanged).
- A mob fight generates a fresh exercise for its item at the item's **current step**, seeded by `hash(itemId + nightDay)` so the same creature shows the same exercise after a reload. Fact mobs use the minecart look only in the fight overlay; on the island they are regular creatures with a small number badge.
- Fast creatures per §4.1. Wrong → heart lost, the mob stays (unchanged).

### 6.3 Golden apple recovery for math

`recoveryType` for math: a level item is replayed **one level easier, at `guided`** (`add.3` miss → an `add.2` guided exercise; `add.1` → `add.1` guided with 1-digit carries removed); a fact → `fact-choose` (3 options). Never timed. `context: 'recovery'`: stats and streak only, no mastery, no XP, no drops (unchanged). Reason: recovery must almost always succeed; a guided easier level does.

### 6.4 Quests (math villager order)

Parents can't add math lists in phase 1 ([CALL] kept), so the math island's villager (**הבנאי**) gives a **daily order** instead:
- available once per local day, after one completed math round today, while no math night is active;
- 2 rounds of 4: the child's weakest seen math items (lowest level, then most overdue), 1 fact per round; untimed; hearts at stake (as quests);
- reward: +1 emerald, 2 of the current biome's signature block, and `quest-done` the first time;
- the order is offered as a goal chip and the villager wears a 📜 bubble.

---

## 7. Fun: juice for the five games and the first five minutes

Owners: screens-dev (overlay UI), sound-designer (sounds), block-artist (art), world-dev (island effects). The rule for all five: **every correct input makes something visibly break, fill or move within 100 ms**, and every finished exercise ends with a small payoff.

### 7.1 מכרה העמודות (vertical add/sub)

- The exercise is a stack of number-stone blocks; the result row is empty ore slots. Each correct digit **cracks the slot open** (2-frame crack + 6 stone-chip particles + rising pitch per column, one semitone up each).
- A carry is a **small glowing block that pops out and drops** onto the next column's top with a bounce ("tok"); a borrow is a block that **slides over** from the neighbour column, which visibly loses a "ten" (the digit crumbles from 3 to 2).
- Wrong digit: the slot shakes, no sound harsher than a soft thud; the help 🔦 lights up on that column.
- Finish: the whole stack **collapses into drops** that fly to the inventory icon; ≥ 4-digit exercises end with a short screen shake and a "boom" chord. Combo: 3 clean exercises in a row → the pickaxe glows gold for the rest of the round (cosmetic).

### 7.2 מסילת הקרונות (facts)

- A minecart on a track that runs to the left edge. Each correct fact **lays 3 rail pieces and the cart speeds up** (speed steps 1.0 → 1.3 → 1.6 → 2.0 → 2.5×, wind lines and wheel sparks from step 3).
- Streak counter on the cart ("×4") with a rising whistle; at streak 5 the cart **jumps a gap** (a tiny parabola, coins of drops fly out).
- A miss: the cart brakes with a screech to speed 1.0, never derails, never falls (no humiliation).
- In a mining round the single fact is a 3-second **"hop"**: the cart crosses the screen once, faster if the answer was quick. The full ride (6 facts) is the ore reward; the cart ends in a station where the loot spills.

### 7.3 בניית המגדל (vertical multiplication)

- Each partial product is a **floor**: as digits are entered, bricks slot in from the right (as the digits go); a finished floor clicks into place with a "clunk" and a dust puff. Carries are small blocks sitting on the scaffolding above the next brick.
- The final sum is the **roof**: it drops on, a flag unfurls on top, and the camera tilts up to the top. ×2-digit exercises show the zero placeholder as a **gray foundation block** already laid on the second floor (it teaches the shift, visibly).
- After 3 towers in a round, the three appear side by side as a skyline in the round summary.

### 7.4 מי גדול יותר? (fraction comparison)

- Two block bars side by side; the child taps one (or "שווה" between them). The bigger bar **grows a crown and bounces**; the smaller **shrinks with a squish**; equal bars **high-five** (both bump together with a chime).
- Picture levels fill the parts one by one before the question (0.4 s), so the child sees the sizes being built. Symbol-only levels flip the bars to show the picture **after** the answer, always, as proof.

### 7.5 מילוי הבאר (same-denominator addition)

- A round well split into n parts. The two addends pour in as two **colours of water** with a splash; when the child enters the numerator, the water level **settles** and glows if right.
- Above 1: the first well **overflows**, spills into a second well that rises from the ground (big splash, "glug" chord); the answer row then shows the whole-number box and the fraction box.
- A full well (= 1 exactly) shoots a short fountain and a rainbow particle arc.

### 7.6 The first five minutes on the math island

| Time | What happens | Why |
|---|---|---|
| 0:00 | On the map, the math tab has ✨ "חדש!". Two taps → the portal swirl → the child lands in **מחצבת הספרות**, at the foot of a crane holding a big number-stone. | Arrival should feel like a new world, not a menu change. |
| 0:05 | **Welcome chest** (one-time, on first arrival): 6 number-stone, 4 terracotta, 2 wood, 1 torch. The goal chip: "⛏ כורים במחצבה". | Something to place at once on the new island; `first-block`-style early toast. |
| 0:10–2:30 | **Round 1**: `add.1` guided ×2, the fact hop (`f-2x5`, `fact-choose`), `add.1` ×2. Keypad tutorial on the first digit only (a pulsing finger on the ones column: "מתחילים מהאחדות"). Every digit cracks a slot; every exercise collapses into drops. | Easy, visible success; a strong child fast-tracks `add.1` here. |
| 2:30 | Round summary with drops; the **first 'סלע נוצץ' is guaranteed** (as on the word island) and glows next to the rails. | The second activity is a different, fast game. |
| 2:45–3:20 | Walk to it → **minecart ride**: 6 facts from group A at `fact-choose`, speeding up; loot spills at the station. | Speed and streak excitement in the first three minutes. |
| 3:20–5:00 | **Round 2** brings the first new level: `add.2` (carry), with the **carry block dropping** for the first time, guided. The goal chip now shows boss progress: "גולם הספרות מתעורר: 1 / 4 שלבים". | A new mechanic every couple of minutes, and a named goal on screen. |
| by ~10 min | First math night (3 misses) for an average child: number-badged creatures; still no fuse (first night is never timed). | The night is the most exciting moment; it must come in session 1. |

---

## 8. Requests to other owners (summary)

| Owner | Request |
|---|---|
| lead (`types.ts`, ADR) | math item kinds and ladders; `MathBiomeDef` with `unlocks`; `SaveState.islands` (per-island world, biomes, night, events, explore, `mathOrderDay`) + `currentIsland`; `Settings.timers`; `SaveState.timers`; `heartPoints`; new BlockIds (§3.1), SkinIds (§3.4), BossKinds (§1), AchievementId `math-all-biomes` |
| phone-dev | save migration: old save → word island; math island created on first visit; timer state defaults |
| math-expert | ladders matching the level ranges of §1; `expected(ex)` inputs (digits written, carries/borrows) from each generator; checkers for the §0.1 form nudge; recovery "one level easier" generator |
| screens-dev | island switcher (§5.1), the five games' juice (§7), fuse UI and pause rules (§4.2), help button rule (§2.4), welcome sequence |
| world-dev / block-artist | math island biomes, fork, fast-creature marking, number badges, portal, new blocks |
| sound-designer | crack scale, carry "tok", cart speed steps and whistle, tower clunk, well glug, fuse hiss and soft pop, portal chord |
| tester | e2e for timeouts (fake clock), fast creatures on both islands, switching keeps shared state; math pacing sim |
| game-designer (me, next) | `src/core/math-round.ts`, `src/core/timer.ts`, `mathDrop`, math boss readiness and fight plan, heart points, tests in `tests/unit/core/`, and the matching rows in `game-rules-tuning.md` |
