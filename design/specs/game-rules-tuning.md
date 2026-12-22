# Game rules tuning (game-designer)

Baseline: the "Game rules" section of `design/plans/2026-12-13-h-gram-build-plan.md`. This file records every number in `src/core/**` and every place the code departs from or adds to the plan, with the reason. Each value is a named constant, so retuning means changing one line.

Design lens: the child is 7–10, plays in 30–60 s bursts and sometimes for long sessions, and quits when the game is stingy, slow or humiliating. Reward frequency and a sense of progress come first. Learning rigor comes from the scheduler, which the child never sees.

## Mastery (`core/mastery.ts`)

| Constant | Value | Reason |
|---|---|---|
| `INTERVALS_MS` | 10 min, 1, 2, 4, 8, 16 days | As in the plan. 10 min keeps a missed word inside the same session, so it can come back as a due item or a mob while the miss is still fresh. |
| `LEVEL_UP_STREAK` | 2 | As in the plan. Two in a row filters out lucky taps on 2–3-option exercises. |
| `FAST_TRACK_MS` / `FAST_TRACK_LEVELS` | 8 s / +2 | As in the plan. A strong reader skips missing-letter and pick-correct on known words without ever sitting a placement test. |
| sound-alike fallback | → `scramble` for items with no trap tag | As in the plan. `prefix` and `plural-suffix` don't count as traps either. |
| `LEARNED_LEVEL` | 2 | **Wave 4.** One shared meaning of "learned": counts for the boss (`BOSS.readyLevel`) and decides which items fill a round. |
| `DROP_FROM_LEVEL` | **2** (plan: every miss drops a level) | **Wave 4.** A miss steps the level back only from level 2 up. On the two recognition steps (missing-letter / pick-correct, find-mob / missing-word) a miss resets the streak, box and due date and still becomes a mob, but keeps the level. With the plan rule, a child at 65% correct does a random walk with a downward drift between steps 1 and 2 and *never* reaches level 2 (pacing sim: 400+ rounds, no boss). |

**Departure: the Leitner box only advances on an on-time review.** A correct answer raises the box only when the item was due (`now >= due`) or it's the item's first attempt. Early practice (in-progress fill items) still builds the streak and the level, but it doesn't push the next review out. Without this rule, a word answered right in three back-to-back rounds would jump to box 3 (4 days) after ten minutes of exposure. Spacing only helps memory if the gaps really exist.

**Recovery:** `recoveryType = ladder[max(0, level-2)]`, as in the plan. `recordExercise(..., { context: 'recovery' })` updates stats and the streak only. Recovery never moves mastery, never adds a miss and gives no XP, so the golden apple can't be used to farm levels and a second miss isn't punished twice.

## Rounds (`core/scheduler.ts`, `ROUND`)

| Constant | Value | Reason |
|---|---|---|
| `maxDue` | 2 | As in the plan. |
| `maxParent` | 2 | As in the plan. Parent words get extra weight without taking over the round. |
| new items | 2 if the working set (seen, level < 2) is < 8; 1 if < 15; else 0 | The plan says "1–2". Gating on the working set stops a struggling child from drowning in new words. A strong child, whose words fast-track to level 2 and leave the working set, keeps getting 2 new words per round. |
| `currentBiomeShare` | 0.7 | As in the plan. |
| fill weighting | weight = ladder length − level | Weaker words come back more often within each fill pass (see "fill order"). Since Wave 4, learned words come back mainly as due reviews (at most 2 per round), plus quick top-ups when nothing else is left. |
| early game | rounds top up with new items, then anything eligible | A brand-new player gets a full round of 5 new words right away. |
| fill order | **Wave 4:** items still being learned (level < 2) → more new items → learned items that aren't due → anything | The plan filled from every seen item, weighted by level. In practice about half of each round went to words the child already knew and that weren't due, so new words arrived at 2 per round and the working set never graduated (average child: about 190 rounds to the first boss). Learned words now come back when they're due (Leitner), which is what spaced repetition is for; they still top up a round when nothing else is left, and the 70% current-biome split applies to both passes. |

### Round variety (`core/round-plan.ts`, `VARIETY`) — Wave 4

`planRound(state, content, ids, rng)` turns `buildRound`'s ids into `{ itemId, type }[]`.

| Constant | Value | Reason |
|---|---|---|
| `maxSameType` | 2 | A new player's first rounds were 4–5 missing-letter exercises in a row (pacing sim: 30–44% of rounds had 4+ identical types once the fill change made rounds more focused). Extra items of a crowded type move **one** ladder step: up if possible, otherwise down. Result: 0% of simulated rounds have 4+ identical types. |
| `noStretchUpInto` | hear-type, dictation, broken-ai | Stretching up must stay a small step. Writing a whole word or sentence from memory is earned on the ladder, never handed out for variety. A step down is always allowed. |
| order | easiest first, then no type twice in a row where possible | The round opens with a quick win, and alternation feels like variety even when only two types are in play. |

The outcome still counts for the item's own level (`recordExercise` ignores the type), so variety never moves mastery faster or slower. A step-down answer counts the same as an at-level answer; this is a small, bounded inflation (one step, at most 3 items per round) that is worth the variety.

Tonight's mobs are left out of mining rounds. The child should meet those words as mobs, not lose the mob fight to a mining round. Locked-biome built-in items never appear. Parent items appear only while their list is active.

## Night (`NIGHT`)

| Constant | Value | Reason |
|---|---|---|
| `missesTrigger` | 5 | As in the plan. |
| `firstNightMisses` | **3** (new) | **Wave 4.** The very first night (`lastNightDay === null`) falls at 3 pending misses. Night and mobs are the most exciting thing in the game, and with 5 misses plus "once per day at session start" a new player usually didn't see a mob until day 2. 3 mobs is about 30 seconds of fighting. |
| `firstMathNightRounds` | **3** (new, math island only) | **Math review, 2026-12-22.** The math island's first-ever night (its own `lastNightDay === null`) also falls after 3 completed math rounds (`explore.miningRoundsDone` of the math island), even with fewer than 3 misses, as long as one math item of the pool has been seen. Reason: the night is the most exciting moment and §7.6 wants it in session 1 ("by ~10 min"). A strong child misses fewer than 3 times in that window and used to meet the first math night only at the next day's session start. 3 rounds is about 6 minutes; the pacing sim checks that a 0-miss child gets a night within 4 rounds. The word island keeps its rule (it has the daily event and quests for pacing; this review only concerned the math island). |
| first math night top-up | up to `firstNightMisses` (3) mobs | That first math night is topped up to 3 creatures: pending misses first, then due items, then the weakest seen math items (lowest level, then most misses, then fewest correct, then least recently seen). In-progress items (below learned) therefore lead; if a child has fast-tracked everything, the weakest learned items come out, so the night still happens. Many misses are never trimmed (the cap stays `maxMobs`). Fast creatures stay off on a first night. Reason: 3 creatures is about 30 seconds, a real night but not a wall; fighting weak items is useful review. |
| `maxMobs` | 6 | As in the plan. That's about one minute of fighting. |
| `sessionGapMs` | 30 min | As in the plan. `isSessionStart(state, now)` measures the gap from the latest `progress.lastSeen`, because `SaveState` has no last-play timestamp. |

`startNight` puts pending misses first, then the most-overdue due items. It drops pending misses whose item no longer exists (a deleted parent list), so they can't keep triggering nights. A wrong answer on a current mob is not queued again as a miss. `defeatMob` ends the night when the last mob falls.

**Content-pool pruning (review R1, R8, 2026-12-13).** "Exists" always means "is in the current content pool" (built-in items plus items of *active* parent lists).

- `pruneNight(state, content): string[]` removes every id in `night.mobs` and `night.pendingMisses` that isn't in the pool, and returns the removed ids. If an active night is left with no mobs, it ends, exactly like defeating the last mob. `lastNightDay` is kept, because that night really happened, so `first-night` is earned. Reason: a mob whose word the parent switched off can never be fought, and before this fix it kept the boss locked and the night music on forever. Ending the night quietly is the kind outcome; the child didn't fail, the word just went away. Removed mobs aren't counted as defeated (no XP or drop): it's a cleanup, not a win. The UI calls it on world mount, on night-screen mount and after parent list edits, and announces day if `night.active` went from true to false.
- `shouldStartNight(state, now, sessionStart, content?)` counts only pending misses and due items that are in `content`. Without `content` it falls back to the old count, and `startNight` is still safe.
- `startNight` prunes first. If there's nothing to fight, it starts nothing: the night stays inactive, and `lastNightDay` is **not** consumed, so a real night can still come later that day. No phantom night means no unearned `first-night`.

## Drops (`core/economy.ts`, `DROP`, `COMMON_DROPS`)

Tier = `(grade − 2) + floor(level / 2)`, as in the plan. Pass the progress from before the answer.

| Constant | Value | Reason |
|---|---|---|
| common ×3 | 3 | As in the plan. Building must never stall. |
| `COMMON_DROPS` | weighted per biome; **wood is in every biome's table** | Planks (made from wood) feed most recipes. Without wood in every table, a child who moves on to the desert could no longer make doors or chests. |
| `stickChance` | 0.5 (wood/leaves) | As in the plan. |
| `stringChance` | **0.5** (flower; plan: 0.3) | A bed needs 3 string and white wool needs 4. At 30%, and with flowers in only about 20% of common drops, a bed took about 50 correct answers. At 50%, plus 50% string from every mob, it takes about 30. Beds are a first-day goal. |
| `tier1CoalChance` | **0.15** (new) | Torches are a meadow recipe, but coal only started at tier 2, and grade-2 words reach tier 2 only at level 4. This gives a meadow child a torch within the first sessions. |
| `tier2CoalChance` | 0.3 | As in the plan. |
| `tier3IronChance` / `tier4GoldChance` / `tier5DiamondChance` | 0.4 / 0.4 / 0.25 | As in the plan. |
| `nightRareFactor` | 0.5 | As in the plan ("tier 3+ halved"). Only the rare roll is halved; the fallback (stone/iron/gold) still drops, so there's tension but no empty hands. |
| pickaxe | +1 on every stack | As in the plan. |
| `mobStringChance` | 0.5 | Mobs drop "from the current biome table", plus string (spiders). |

`perfectRoundBonus` gives +1 of the rarest material dropped that round (rank: emerald > diamond > gold > iron > coal > string > stick > planks/stone > rest), plus +1 apple. `rollDrop`, `perfectRoundBonus` and `mobDrop` are **pure**; the caller applies their result with `applyDrops`.

**Starter inventory** (`STARTER_INVENTORY`): dirt 8, grass 6, wood 3, flower 2. The child can place a block (`first-block`) and craft planks (`first-craft`) in the first minute, before the first mining round. That gives an achievement toast early.

## XP (`XP`)

Correct +2 (awarded inside `recordExercise`; recovery excluded), perfect round +5, mob +3. Level = `floor(sqrt(xp / 10))`, as in the plan. Level 1 comes at 10 XP (5 correct answers, about the first round), level 2 at 40 and level 3 at 90. Levels come fast early and slow down later.

## Hearts (`core/hearts.ts`)

As in the plan. Max 5.

**Wave 4: hearts come back by spelling (`HEARTS_REGEN.everyCorrect` = 5, in `recordExercise`).** Every 5th correct answer (total, outside recovery) restores one heart, up to the max. Before this, the only ways back were the golden apple (offered only *after* losing a heart) and the 0-heart rest (which stops at 1 heart). A child who declined apples stayed at 1–2 hearts for good, and the boss (needs 3 hearts) was then locked unless the child missed words on purpose to get apple offers. This keeps ADR-0008 ("hearts are earned by spelling, never bought"). About one heart per good round: a child who misses one word per round stays level.

A shield absorbs the first mistake of each round (the caller tracks `shieldUsedThisRound`). Hearts never go below 0. At 0 hearts `mustRest` is true and `canFight` is false. `heartsAtStake(context)` is false only for `recovery`.

## Boss (`core/progression.ts`, `BOSS`)

| Constant | Value | Reason |
|---|---|---|
| ready | `bossThreshold` of the current biome's **built-in** items at level ≥ 2, no mobs waiting, hearts ≥ 3, not already beaten | As in the plan. Parent items don't count, so a parent list can't block or rush a biome. |
| size | 6: word hear-type, sentence at its own level, word hear-type, sentence at its own level, dictation, dictation | As in the plan. The two best-known sentences get dictation, and the order builds to a climax. Without sentences, words at hear-type fill the slots. |
| `maxReadyItems` | **30** (new) | **Wave 4.** The boss needs `min(ceil(bossThreshold × items), 30)` learned items. Even with meadow at 0.35, the boss needed 54 learned items. Pacing sim on the real meadow bank (5-item rounds, about 1 minute each; strong = 95% correct and 70% fast first answers, average = 80% / 30%, struggling = 65% / 5%): **before** Wave 4, rounds to the first boss were strong 46, average about 190, struggling never (400+). **After** (cap + fill order + drop rule): strong 11, average 33, struggling 59. So the first boss now comes in the first session for a strong reader and in the second or third for an average one. The cap also stops later biomes (0.5 × about 185 items = 93) from taking hours each. `bossProgress` now also returns `ready` and `needed`; its `threshold` is `(needed − 0.5) / items`, so both `ratio >= threshold` and the boss screen's `ceil(threshold × total)` give `needed` exactly (plain `needed / items` fails the round trip in floating point, e.g. 7/25). Guarded by `tests/unit/core/pacing.test.ts`. |
| `winAt` | **4 of 6** (plan: 5) | At 5 of 6, two slips lose the fight. The boss includes two sentence dictations, the hardest exercise in the game, and a 2nd–4th grader failing a boss over and over would quit. 4 of 6 still needs real mastery. |

`winBoss` grants the reward skin, unlocks the next biome by `order` and **moves `current` to it**, so new content starts flowing at once. After the last biome it returns `unlocked: null`.

**Applied by the lead:** meadow `bossThreshold` 0.35, the others 0.5. Since Wave 4, `BOSS.maxReadyItems` caps every biome at 30 (see above). The original recommendation was: set meadow `bossThreshold` to about **0.35**. With 150 meadow items, 0.6 means 90 items at level 2. Even for a strong child that's about 45 rounds (about 35 minutes of mining) before the first boss, and several days for a struggling child. The first boss is the moment that teaches the child what the game is about, so it should come within the first one or two sessions. The later biomes can stay at 0.6.

## What to do next (`core/goals.ts`, `GOAL`) — Wave 4

`nextGoal(state, content, biomes, recipes)` returns one suggestion for the world screen, so the world always proposes a goal. Priority: rest → night (mob count) → boss ready → a waiting event → an ore spot ('סלע נוצץ', ADR-0043) → a **new** affordable recipe (the child owns none of its result) → boss almost awake (`bossCloseWords` = 5 learned words missing) → villager quest → the closest new recipe with its missing materials (`collectMaxMissing` = 6) → words still needed for the boss → mine.

A new player's first suggestion is "craft planks" from the starter wood. That leads to the first craft, then the crafting table and door, while the starter inventory is still in hand. If the boss's words are learned but hearts are below 3, the goal is "mine" (hearts come back by spelling).

**Special events (ADR-0042).** A waiting event (a daily offer or a boss map) comes right after a ready boss: `{ kind: 'event', event }`. It is skipped while the night is on or at 0 hearts (those come first anyway). `nextGoal` takes an optional `now` (default `Date.now()`) to skip a daily offer from an earlier day; the check doesn't change the save.

## Streak

The streak goes up by 1 on the first exercise of a local day if `lastPlayDay` was yesterday (`previousDayKey`, safe across DST). Otherwise it resets to 1. Time per exercise is capped at 3 minutes for `DailyStat.minutes`, so a phone left on the table doesn't count as play.

## Achievements (`checkAchievements(state, now?, hints?)`)

Derived from state: `first-block`, `first-boss`, `first-night` (a night happened and ended), streaks, builders, `first-diamond` (a diamond or diamond block in the inventory), `quest-done` (a parent-list quest **or** the math builder's first order), `all-biomes` (all 6 word bosses beaten, read from the word island even while it is parked; also grants the `astronaut` skin), `math-all-biomes` (both math forks, towers and wells, beaten), and `words-N` (distinct items answered correctly at least once; "words I know" is more meaningful than a count of correct answers and still arrives early, since 50 takes about 25 rounds).
From event hints: `first-craft` (`{ crafted: true }`), `perfect-round` (`{ perfectRound: true }`), `robot-fixer` (a correct `broken-ai` outcome), `dictation-master` (a correct `dictation` outcome that brought the sentence to level ≥ 3).

## Quests and trades (`core/quests.ts`, `TRADE`)

As in the plan. Up to 8 list items, split into two rounds of 4. Finishing gives +1 emerald and `questDone`. Trades: 1 emerald buys 4 of a rare block from an unlocked biome (glass, brick, bookshelf, lantern, iron, gold, diamond and emerald blocks, glow-stone), and 5 emeralds buy the ninja or astronaut skin.

## Crafting and building

Crafting uses `hear-type` at level ≥ 4 and `hear-tiles` below that. `canCraft` also requires the recipe's biome to be unlocked. `payRecipe` does nothing if the cost can't be paid, so the game never crashes there. `breakBlock` refuses y = 0. `placeBlock` counts `blocksPlaced`.

## Meadow trades (lead, 2026-12-13)
`RARE_TRADE_BLOCKS` now starts with `torch`, `bed`, `door` (meadow blocks). Without them the villager's emerald trade was empty in the starting biome. A child who finishes the first parent-list quest would get an emerald with nothing to spend it on, which is demotivating at the exact moment we want to reward finishing a school list.

## Special events (`core/events.ts`, `core/puzzles/*`) — ADR-0042

Three word games built from words the child already knows: **מפת אוצר** (crossword), **המנעול הסודי** (secret word, Wordle-style) and **הסוחר הנודד** (letter chest, word wheel). They are spaced review that the child sees as a gift. Hearts are never at stake, every finish opens a chest, and the learning signal stays honest: a word solved without help counts as a correct answer, and a word that needed help comes back at night.

### When (`EVENTS`)

| Constant | Value | Reason |
|---|---|---|
| `rotation` | secret word → letter chest → crossword, by local day number (`dayNumber`) | A different game each day gives a reason to come back tomorrow. The secret word comes first because it is the most familiar format and the quickest. |
| `roundGate` | `ROUND_SIZE` (5) of today's exercises | The event appears only after the first full mining round of the day, so mining (the scheduled learning) always comes first and the event feels like a reward. It uses `DailyStat.exercises`, which also counts recovery and boss answers. Recovery happens only at 0 hearts and the boss needs mining first, so in practice this means "one round played today". A separate counter would need a save change for no real gain. |
| once per day | `lastDailyDay` | One gift a day. A daily offer expires at local midnight (`activeEvents` prunes it); `lastDailyDay` is set only when an offer is actually made, so a day with full pending can still get its event later. |
| `minPool` | 12 known words | Below this, puzzles repeat the same handful of words. 12 known words take about 3–4 rounds, so a new player meets the first event on day 1 or day 2. If today's kind has too small a pool (crossword and secret word need words without variants), the next kind with enough words is used. |
| `maxPending` | 2 | Enough for a boss map plus a daily offer; more would turn gifts into chores. A boss map makes room by dropping a waiting daily offer; `grantBossMap` returns null only when two boss maps already wait (very unlikely: six bosses in the whole game). |
| hidden | night active or hearts = 0 (`eventsVisible`) | Mobs and rest have priority. Offers keep waiting; they never appear in the middle of a round. |
| boss map | `grantBossMap` after every `winBoss`, crossword, never expires | Makes the biggest win in the game even bigger. |

### Which words (`eventPool`)

Known words only (`correct ≥ 1`) that are single words of 3–6 Hebrew letters (`/^[א-ת]+$/`: no space, geresh, gershayim, maqaf or hyphen), have a hint, come from an unlocked biome or an active parent list, are not in `night.mobs` and are not in `exclude` (the content's `NO_PUZZLE`, passed in by the UI so core never imports content). One item per spelling (two items with the text כלב never meet in one puzzle). Order: due words first, then lower level, then least recently seen, so events review the weakest words. Each builder jitters that order by `poolJitter` = 4 ranks, so different seeds give different puzzles while weak words still lead. Crossword and secret word also drop items with variants, because a grid cell or a tile row can check only one spelling; marking a valid variant wrong would teach a falsehood.

**Departure (letter chest wider pool).** With known words only, a 4–6-letter seed that holds two other known words is rare: on the real meadow bank, 12 random known words gave a chest 0% of the time, 25 gave 2%. The chest therefore fills its targets with known words first and then with other eligible words (same filter, without `correct ≥ 1`); a wider-pool word may also be the seed when the chest still holds at least one known word. With this, a chest builds 86% of the time at 12 known words and 97% at 25 (measured over 100 seeds); otherwise `buildEventPuzzle` falls back to another game. A never-seen word that the child reveals counts as `practice`, not a miss (`chestOutcome`), so a word the child never learned can't become a mob.

`buildEventPuzzle(offer, state, content, exclude, now?)` rebuilds the puzzle from `offer.seed`. If that kind can't be built, the others are tried in the order crossword → letter chest → secret word. Measured on the real meadow bank: the crossword and secret word build for 100% of seeds at 12 known words.

### Crossword (`CROSSWORD`)

| Constant | Value | Reason |
|---|---|---|
| `maxSize` | 7×7 | With cells of at least 40 px that is the most that fits 360 px. |
| entries | 3–5 (`goodEntries` 4 stops the search) | 4–5 words is a 2–3 minute puzzle. Average on the meadow bank: 4.4–4.6 entries. |
| `attempts` / `orderJitter` | 24 / 4 | Greedy placement over 24 jittered word orders; each word goes where it makes the most crossings in the smallest box. ≥ 90% of seeds give a grid from 12 words on every real bank tested. |
| crossings | never on a final letter (ך ם ן ף ץ), never on the last letter of a word whose letter has a final form | Every cell then has exactly one correct form, checking stays exact and the child still has to write the final letter. |
| layout | across reads right to left (start = rightmost cell), down top to bottom, no touching parallels, every entry crosses another | Standard Hebrew crossword rules. Numbers follow the RTL reading order (rows top to bottom, each row right to left). |

`checkEntry` is exact (the item's text; final letters must be right). `entryDiff` marks the wrong letters for the red highlight.

### Secret word (`MAX_GUESSES`, `SECRET_LENGTHS`)

| Rule | Value | Reason |
|---|---|---|
| length | 4 letters, else 5 | The audience is 7–10 and the goal is spelling feedback, not deduction. |
| tries | 6 | As in the classic game; with the clue visible from the start, most children solve in 2–4. |
| scoring | Wordle rules (hits first, then each unmatched answer letter can make one tile yellow), letters by regular form | ם and מ are the same letter for colour, so a final form never makes a tile grey. |
| solve | exact spelling only; `'final-form-only'` nudge uses no try | A guess that is right except for a final form (שלומ, ןמלה) gets "כמעט! בסוף המילה כותבים אות סופית". It teaches final letters without punishing. |
| mastery | 1–3 guesses = correct, 4–6 = practice, unsolved = miss (`secretOutcome`) | A slow solve is real work but not proof of mastery. |
| keyboard | `keyStates`: best state per regular letter | A final letter colours its base key too. |

No dictionary check on guesses: the offline bank is small, and rejecting a real word the child knows would feel unfair.

### Letter chest (`CHEST`)

4–6 regular-form tiles (the seed's letters, shuffled so they don't spell it), 3–5 targets (the seed is the longest; others are distinct texts whose letters fit inside the seed's). The last letter of a build is finalized automatically, because tiles are shared between words. A target accepts its text and every variant that fits the tiles. A build that matches no target, or a target already found, returns -1 and is **never** recorded as a miss (`chestWordStatus` tells 'none' from 'already' for the toast): the child may have built a real word the bank doesn't hold.

### Mastery (`recordEventWord` in `progression.ts`)

`recordEventWord` and `recordExercise` share one internal helper (`applyAnswer`), so the effect is identical: `correct` = a correct answer (mastery up, +2 XP, heart regen, stats, streak); `miss` = a wrong answer (mastery down, box 0, into `pendingMisses`, hearts untouched); `practice` = like recovery (stats and streak only). Never a fast-track: the mastery step always sees at least `FAST_TRACK_MS`. Help or a reveal counts as a miss in every game.

### Chest (`EVENT_REWARD`, `finishEvent`)

| Reward | Value | Reason |
|---|---|---|
| every finish | 1 emerald + 1 apple | A chest at every finish keeps rewards frequent. About 1 emerald a day plus quests is about one skin (5 emeralds) a week for a daily player: a clear medium-term goal that doesn't flood the trade. |
| per word solved without help | a common block of the current biome ×2 | Small, visible, proportional to effort. |
| clean solve | +1 rare: iron ×2 with 1 biome unlocked, gold with 2, diamond with 3+ | Clean = crossword with ≤ 1 reveal (`crosswordCleanReveals`), secret word in ≤ 3 guesses, letter chest with every word found. The rare grows with the game so it stays exciting. |
| boss map | +1 more rare, always | The boss gift is guaranteed, even after reveals. |
| unsolved secret word | common ×3, no emerald or apple | Still a chest (never empty-handed), but the emerald is earned. |

`finishEvent(state, offer, results, now, rng, kind?)` records every word, applies the merged drops, removes the offer and counts `done[kind]`. `kind` is the game actually played (it can differ from `offer.kind` after a fallback). A second call for the same offer pays nothing, so a double tap can't double the chest. Deterministic for a given rng.

### Hear-type and hear-tiles clue (ADR-0041)

`generateExercise` now passes the item's hint to `hear-tiles` and `hear-type` too. A meaning clue tells apart words that sound alike without giving away letters. Dictation and sentence types stay without one.

## Walking, drops and ore spots (`core/explore.ts`) — ADR-0043

A tap does one predictable thing by distance: far away walks, a block near the figure opens the two-button ring (⛏ / 🧱), a creature, villager, boss or chest walks there and starts the encounter. Walking pays off three ways: blocks you break fall on the ground and you walk over them to collect; a glowing ore spot (child-facing name **'סלע נוצץ'**) starts a 3-word mini-round with rarer loot; at night one creature drifts toward the figure. All numbers below live in `core/explore.ts`; screens pass them to the world through `setReach` / `setMobApproach`.

Coordinates: a *cell* is integer `{x, y, z}`. A *position* is in world block units, like the avatar's feet (cell centre = `x + 0.5`, `z + 0.5`; `y` = feet height). `inReach` and `maybeSpawnOre` floor a position to its cell, so an integer cell works there too; `collectDrops` needs the real feet position.

### Reach (`REACH`)

| Constant | Value | Reason |
|---|---|---|
| `radius` | 2.25 (horizontal, cell centre to cell centre) | "About 2 blocks". In: (1,0), (1,1), (2,0), (2,1). Out: (2,2), which is 2.83 away. Euclidean instead of a square means no diagonal surprises, and the drawn circle is exactly the rule. |
| `up` / `down` | 2 / 2, window `dy ∈ [−(down + 1), up]` from the feet | The block under the feet is `dy = −1`, so `down + 1` lets the child dig 2 blocks into a pit next to them and build 2 blocks up, as high as the figure can see over. |

### Ground drops (`breakToDrop`, `collectDrops`, `PICKUP`)

| Constant | Value | Reason |
|---|---|---|
| per break | 1 drop of the broken block, in the emptied cell | The classic "break, collect, build" loop. Drops only return what was already on the island, so no value comes from nothing and nothing new can be farmed without spelling. |
| `radius` | 0.7 horizontal from the drop's cell centre | The user asked for about 0.6; 0.7 still collects a drop at a step edge, where the figure's path bends. Walking through the drop's cell always collects it (the path goes through cell centres). |
| `maxDy` | 1.5 | Collects a drop one step up or down, never one on a roof two blocks overhead. |
| `maxGroundDrops` | 24 | Bounded render cost (one instanced mesh, 30 fps on a budget phone). Past the cap the **oldest** drop goes straight into the inventory, so nothing is ever lost. |
| expiry | never | Uncollected drops stay put and survive a reload, as the user asked. A child who left a pile should find it again. |
| refused | y = 0 (bottom layer) and an ore-spot cell | y = 0 keeps the island from being dug through (existing hint). An ore-spot cell returns null so the caller starts the ore round instead. A placed ore *block* that isn't a spot breaks like any block. |

⛏-button rounds and mob defeats still pay straight into the inventory, so the quick 30–60 s loop stays frictionless. `breakBlock` (straight to the inventory) is kept but deprecated.

### Ore spots, 'סלע נוצץ' (`maybeSpawnOre`, `ORE`)

| Constant | Value | Reason |
|---|---|---|
| `capByUnlocked` | 1, 2, 2, 3, 3, 3 (by unlocked biomes) | A new island isn't cluttered; the number of targets grows with the world. |
| `firstOreAfterRound` | guaranteed after the first ever completed ⛏ round | A new player meets the feature on day one, right after learning what ⛏ does. |
| `spawnChanceAfterRound` | 0.6 | Often enough that walking is worth it (about 3 of every 5 rounds), but not every round, so the glow stays special. |
| `dailyGuaranteed` | 1 | On world mount, one ore is guaranteed while none has appeared yet that local day: the island greets a returning child with something to go to. Not before the first completed ⛏ round ever, so a brand-new player meets ⛏ first and old saves (0 rounds counted) start the same way. |
| `maxSpawnsPerDay` | 4 per island | Rare materials stay earned; with 3-word rounds that's at most 12 extra words a day from ores. Resets on a new local day. Counted per island since the math island (C3). |
| `maxSpawnsPerDayTotal` | **5** for both islands together (C3, ADR-0050) | A child who plays both islands gets one more ore a day than a one-island child (more play is rewarded), but switching islands can't double the rare loot. The per-island cap stays 4 (gameplay §3.4 said 3), so a word-only child sees exactly the old 4; with 4 + 1 = 5 each island's daily guaranteed ore always still fits. |
| `minDistFromAvatar` / `minDistBetween` | 3 / 3 | Walking is always needed (an ore is never already in reach), and ores spread over the island. |
| placement | on top of a natural surface block (`candidate.y + 1`), never replacing a build | The child's builds are never touched. |
| `roundSize` | 3 | Short enough to be a side quest, long enough to be real practice. Uses `buildRound` (due items first) with context `'mining'`: hearts at stake, mastery, XP and stats as in mining; no new context. |

Only a **completed** ⛏ round (all 5) counts (`countMiningRound` → `explore.miningRoundsDone`). Ore rounds and quit rounds don't, so an ore can never spawn another ore.

**Kind by current biome** (`weights`): meadow coal 3, iron 1; forest coal 2, iron 2, gold 0.5; desert coal 1, iron 2, gold 1; mountains iron 2, gold 2, diamond 0.5; caves iron 1, gold 2, diamond 1; fire iron 1, gold 2, diamond 1.5. Reason: iron, gold and diamond arrive in later biomes, so moving on stays exciting. Meadow never gives gold or diamond. Coal ends after the desert, because by then torches are long made.

**Loot** (`oreRoundLoot`), per correct answer: coal ore 2 coal, iron ore 1 iron, gold ore 1 gold, diamond ore a diamond at 0.5 (else 1 gold). A perfect 3/3 adds +1 of the ore's material, and the pickaxe adds +1 per stack. Reason: clearly better than ⛏ at the same tier (a tier-3 ⛏ answer gives iron 40% of the time; an iron ore answer always does), so the most exciting thing on the island is reached by spelling, but bounded by the cap, 4 a day and the 3-word gate.

**Finishing** (`finishOreRound`): with ≥ 1 correct the spot is removed and the loot **spills as ground drops**: the ore cell first, then the free side cells next to it (in bounds, air, standing on a block). Each stack splits into up to 3 pieces, so a pile pops one by one with the rising pickup sound. With 0 correct the ore stays ('הסלע הנוצץ מחכה לכם. אפשר לנסות שוב'), with no punishment (ADR-0008). At 0 hearts the ore ⛏ routes to recovery like the ⛏ button.

**`pruneExplore`** (world mount, after edits): ores whose voxel is no longer that ore block are forgotten; a drop inside a solid block is lifted to the first air cell above; a drop with no air above, or out of bounds, goes into the inventory.

**Goal chip**: `{ kind: 'ore', oreId }` (the ore nearest the saved avatar cell) sits after 'event' and before 'craft' in `nextGoal`. Rest and night come first anyway.

**Tutorial**: two persisted steps, `tutorialStep` = 'walk' until `markWalked` (first walk of ≥ 1 cell), then 'ring' until `markRingUsed`, then null; `skipTutorial` ends it. The steps are independent, so a child who opens the ring first still gets the walk hint. Old saves get the default and see it once, because their controls changed.

### Night approach (`NIGHT_APPROACH`, `approachReady`)

| Constant | Value | Reason |
|---|---|---|
| `movers` | 1 (the nearest mob) | Gentle tension, never a swarm. |
| `speed` | 0.35 blocks/s | About a tenth of the figure's walk (3.5 cells/s): it feels alive, and the child always has time to finish building, walk away or tap it first. Across half the island that's 15–20 s. |
| `contactDist` | 1.3 | Same as the walk-to-encounter stop distance, so touching and tapping start the fight at the same spot. |
| `graceMs` | 8000 after world mount or night start | The child first sees the night and the creatures before anything moves. |
| `cooldownMs` | 15000 after a fight closes | Time to breathe and collect drops between fights; no chain of surprise fights. |

Creatures never hurt outside the spelling fight (ADR-0008, ADR-0012). The approach pauses while an overlay is open.

## Math island (`core/math-progression.ts`, `math-economy.ts`, `math-order.ts`) — C3

Rules from `design/specs/math-island-gameplay.md`, as built. Everything reads the math island through `islandOf`, so the answers are right on either island (the map's 🔥 dot, the parents' screens). Core never imports `src/math`: the catalog is passed in. Word-island numbers above are unchanged unless a row says so.

### Fact groups (`FACT_GROUPS`, `openFactGroups`)

| Rule | Value | Reason |
|---|---|---|
| A (×2 ×5 ×10, 23 facts) | always open | The easiest tables first ([CALL] kept); the ×10 anchors are confidence builders. |
| B (×3 ×4, 11) | when canyon unlocks **or** 70% of A learned | Biome progress opens it on schedule; a fact-strong child can get there earlier through the minecart. |
| C (6–9, 10) | when valley unlocks **or** 70% of A∪B learned | Same rule one step up. |
| `openShare` | 0.7 | High enough that the earlier table is really known, low enough that 2–3 stubborn facts never lock a group. |

### Boss (`MATH_BOSS`)

| Constant | Value | Reason |
|---|---|---|
| ready | every level of the current biome at level ≥ 2 **and** `correct ≥ 2` (`minCorrect`); no mobs on the math island; hearts ≥ 3 (`BOSS.minHearts`); not beaten | A fast-track makes a level learned on one answer; `correct ≥ 2` makes sure the boss doesn't wake on a single lucky exercise. Word-island mobs don't block a math boss (each island has its own night). |
| `factGate` | valley only: 6 of the 10 group-C facts learned | Valley is the facts biome. Facts don't gate quarry and canyon: at about one fact per round, 70% of group A would take about 70 rounds (gameplay §1.3). |
| progress | `ready / needed` counts the levels plus the valley's facts gate | The goal chip and the boss screen show one honest number; otherwise valley would read "3 / 3" with the boss still asleep. |
| `warmups` | 2 facts: a due fact first (most overdue), then the weakest learned fact (lowest level, box, least recent), then seen, then new; open groups only; at the fact's own step | Facts matter in the most exciting moment without deciding it (a spark per correct warm-up absorbs one fight heart, U7). |
| `fight` | quarry add.1 add.2 fact-A add.3 add.4 add.4 · canyon sub.1 add.4 sub.2 sub.3 sub.4 add.5 · valley fact-C sub.5 fact-C add.6 fact-C sub.6 · towers fact (any open group) mul.1 mul.2 mul.2 mul.3 mul.4 · wells cmp.2 cmp.3 fadd.1 cmp.4 fadd.2 fadd.3 | Easy → hard so the fight builds to a climax, as on the word island. |
| `minFightStep` | 1: never easier than `plain` (levels) / `fact-type` (facts) | The boss tests knowing it, not recognising it; a 3-option fact in a boss would be a coin toss. |
| fight facts | avoid the warm-up facts and each other (valley: three different C facts) | Variety, and a warm-up miss doesn't become an instant boss miss. |
| missing ladder level | the slot maps onto the biome's own levels, easy → hard | `math-ladders.md` may change level counts; the fight still has 6 real exercises. |
| `reward` | first win: the biome's skin + 2 emeralds + 1 apple (`winMathBoss` applies it) | The biggest win on the island pays like a skin-week (gameplay §3.4). A repeat call pays nothing. |
| unlock | quarry → canyon → valley → **towers and wells** (the fork); `current` → the first new biome (towers), and after a fork end → the other open, unbeaten fork | A child stuck on 2-digit multiplication still reaches fractions; there is always a live boss target until both forks are beaten. |

### Recovery (`mathRecoveryRef`)

A level item comes back as **the same item** at `guided` with `variant: 'recovery'`; the generator makes it one level easier (add.3 → an add.2-style exercise, add.1 → add.1 without carries). A fact comes back as `fact-choose`. Never timed; stats and streak only (as on the word island). Keeping the missed item's id means progress and stats stay keyed by what the child actually missed.

### Drops (`MATH_DROP`, `mathDrop`)

`tier = levelTier + floor(step / 2)`, capped at 5, where `step` is the shown exercise's ladder index (solo / fact-missing = 2). Then the same table as `rollDrop` (`tierDrop` in `economy.ts` is now shared, so word and math tiers can't drift).

| Constant | Value | Reason |
|---|---|---|
| `tierBySkill` | add/sub 0 0 1 1 2 2 · mul 2 3 4 4 · cmp 2 2 3 3 · fadd 3 3 4 (by the level's order; past the end the last value) | Gameplay §3.2: rarer materials arrive with the later biomes, as on the word island. mul.4 reaches tier 5 (diamonds) only at `solo`. |
| `tierByGroup` | A 0, B 1, C 2 | Used for the tier only; facts never roll rares (below). |
| `longDigits` / `longExerciseCommon` | ≥ 6 written digits → the common stack is ×4 (tier ≤ 1), or a common ×4 **on top of** the tier drop (tier ≥ 2) | Drops are per answer, and a 50 s exercise must not pay less per minute than three 15 s words. At tier ≥ 2 the tier drop has no common stack, so ×4 "instead of ×3" would do nothing; the extra stack keeps building materials flowing on the long exercises of the later biomes. |
| `factCommon` | 2, no rare roll, no coal | A fact takes 3 s; full drops would make the minecart the best farm in the game. |
| night | `nightRareFactor` uses the **current** island's night only | A waiting word night must not tax math mining, and vice versa. |
| common table | `COMMON_DROPS` of the current math biome (quarry number-stone 3, terracotta 2, wood 3, stone 1; canyon rock-band 3, sand 2, wood 2, stone 1; valley rail 2, grass 2, wood 3, coal-ore 0.5; towers beam 3, slate 2, brick 1, wood 2; wells well-stone 2, water-glass 2, flower 2, grass 1, wood 2) | Wood in every table, same reason as on the word island (planks feed most recipes). Each biome's own blocks drop where they are used. |

### XP (`MATH_XP`, `mathXp`)

Fact +1, other levels +2, mul.3–4 +3. XP is shared, so a 3 s fact must earn less than a 40 s column; the 2-digit-multiplier towers are the longest exercises in the game. `recordMathExercise` (C2) awards the same numbers; a test checks they agree for every catalog item.

### Minecart ride (`MATH_RIDE`, `oreRideLoot`)

| Constant | Value | Reason |
|---|---|---|
| `size` | 6 facts, untimed | About 30 s, the same effort as a 3-word ore round. |
| units | `ceil(correct / 2)`, max 3, +1 at 6/6; each unit is the ore round's per-correct loot | A 6/6 ride pays exactly a 3/3 ore round, so neither island is the better ore farm. Pickaxe +1 per stack. |

### Ores across islands

Per island as on the word island (cap by unlocked biomes, the first ore after the island's first completed round, 0.6 after a round, 1 guaranteed per island per day), plus `maxSpawnsPerDayTotal` = 5 over both islands (see the ore table above). `miningRoundsDone` is per island, so the math island also starts with ⛏ before its first ore. Ore kinds by math biome: quarry coal 3, iron 1; canyon coal 2, iron 2, gold 0.5; valley coal 1, iron 2, gold 1; towers iron 2, gold 2, diamond 0.5; wells iron 1, gold 2, diamond 1.

### Events across islands

Events stay on the word island in phase 1: `eventsVisible` is false on the math island, so nothing is offered or shown there, and offers wait on the parked word island. The daily gate (`roundGate`, today's exercises) reads the shared `stats.daily`, so a math round opens the word island's gift: a reason to visit the other island.

### Economy across islands (ADR-0050)

- `recipeUnlocked` uses the **word** island's unlocked biomes wherever the child is. The math island has the same recipes (gameplay §3.5); without this, every recipe would look locked there (the math island's `biomes.unlocked` holds math ids).
- `tradeableBlocks(state, biomes)` uses the unlocked biomes of **both** islands; pass word and math biome defs together (`BiomeBlocks` accepts both). So the villager's word trades work from the math island, and a math biome that lists a rare block (e.g. glass in wells) adds it.

### The builder's daily order (`MATH_ORDER`)

| Constant | Value | Reason |
|---|---|---|
| ready | once per local day (`orderDay`), not during a math night, after a math round today | Mining comes first; the order is the day's bonus, like the word island's daily event. |
| "a round today" | the math island's `miningRoundsDone ≥ 1` and today a level item **and** a fact were answered (`progress.lastSeen`) | The save has no per-day round counter. Every math round has both a level and a fact; a single mob fight has only one of them. Close enough without a contract change; a `mathRoundDay` field would make it exact. |
| rounds | 2 × 4: level slots from the 3 weakest seen levels (lowest level, then most overdue), ≤ 2 copies of one level per round, 1 fact at slot 3; facts unique across the order (weakest seen, then new from open groups) | The order is targeted review. With fewer seen levels the empty slots become facts (quick, never a wall of the same exercise). With nothing seen yet: the current biome's first level. Tonight's mobs are left out. |
| reward | +1 emerald, 2 of the current biome's signature block (`SIGNATURE_BLOCK`: number-stone, rock-band, rail, beam, well-stone), `quest-done` the first time | Mirrors the word island's daily gift; the signature block is something to build with on the island right away. A second call on the same day pays nothing. |

### Goal chip on the math island (`MATH_GOAL`, `nextMathGoal`)

rest → night (this island's mobs) → **mine until the island's first completed math round** → boss ready → ore (the minecart ride) → the builder's order → a new affordable recipe (word recipes, optional 4th argument) → boss progress → mine. Boss progress shows whenever the current boss isn't beaten, not only when close: the math pool is small (4–7 levels per biome), and a named goal on screen from the first round ("גולם הספרות מתעורר: 1 / 4") is what pulls a child through §7.6's first five minutes. No events or list quests on the math island. The builder's order uses the existing `{ kind: 'quest' }` (on the math island the UI routes it to `math-order`), so no `Goal` kind was added and the exhaustive goal-chip switch keeps compiling.

**First-round gate (math review, 2026-12-22).** While the math island's `explore.miningRoundsDone === 0`, `nextMathGoal` returns `{ kind: 'mine' }` (shown as "כורים במ…" with the quarry's name) after rest and night, before everything else. Reason: the welcome gift includes wood, so a word recipe became affordable and the chip said "let's craft planks" and pulsed the craft button: the child's first tap on the new island led away from the new game (§7.6 0:05 "⛏ כורים במחצבה"). A ready boss, an ore or a recipe can wait one round; in practice none of them can be ready before the first round anyway, except the welcome gift's recipe. Word-island rounds don't open the gate (each island has its own `explore`).
