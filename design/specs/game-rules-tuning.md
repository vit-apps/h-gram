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

`nextGoal(state, content, biomes, recipes)` returns one suggestion for the world screen, so the world always proposes a goal. Priority: rest → night (mob count) → boss ready → a **new** affordable recipe (the child owns none of its result) → boss almost awake (`bossCloseWords` = 5 learned words missing) → villager quest → the closest new recipe with its missing materials (`collectMaxMissing` = 6) → words still needed for the boss → mine.

A new player's first suggestion is "craft planks" from the starter wood. That leads to the first craft, then the crafting table and door, while the starter inventory is still in hand. If the boss's words are learned but hearts are below 3, the goal is "mine" (hearts come back by spelling).

## Streak

The streak goes up by 1 on the first exercise of a local day if `lastPlayDay` was yesterday (`previousDayKey`, safe across DST). Otherwise it resets to 1. Time per exercise is capped at 3 minutes for `DailyStat.minutes`, so a phone left on the table doesn't count as play.

## Achievements (`checkAchievements(state, now?, hints?)`)

Derived from state: `first-block`, `first-boss`, `first-night` (a night happened and ended), streaks, builders, `first-diamond` (a diamond or diamond block in the inventory), `quest-done`, `all-biomes` (all 6 bosses beaten; also grants the `astronaut` skin), and `words-N` (distinct items answered correctly at least once; "words I know" is more meaningful than a count of correct answers and still arrives early, since 50 takes about 25 rounds).
From event hints: `first-craft` (`{ crafted: true }`), `perfect-round` (`{ perfectRound: true }`), `robot-fixer` (a correct `broken-ai` outcome), `dictation-master` (a correct `dictation` outcome that brought the sentence to level ≥ 3).

## Quests and trades (`core/quests.ts`, `TRADE`)

As in the plan. Up to 8 list items, split into two rounds of 4. Finishing gives +1 emerald and `questDone`. Trades: 1 emerald buys 4 of a rare block from an unlocked biome (glass, brick, bookshelf, lantern, iron, gold, diamond and emerald blocks, glow-stone), and 5 emeralds buy the ninja or astronaut skin.

## Crafting and building

Crafting uses `hear-type` at level ≥ 4 and `hear-tiles` below that. `canCraft` also requires the recipe's biome to be unlocked. `payRecipe` does nothing if the cost can't be paid, so the game never crashes there. `breakBlock` refuses y = 0. `placeBlock` counts `blocksPlaced`.

## Meadow trades (lead, 2026-12-13)
`RARE_TRADE_BLOCKS` now starts with `torch`, `bed`, `door` (meadow blocks). Without them the villager's emerald trade was empty in the starting biome. A child who finishes the first parent-list quest would get an emerald with nothing to spend it on, which is demotivating at the exact moment we want to reward finishing a school list.
