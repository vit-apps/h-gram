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

**Departure: the Leitner box only advances on an on-time review.** A correct answer raises the box only when the item was due (`now >= due`) or it's the item's first attempt. Early practice (in-progress fill items) still builds the streak and the level, but it doesn't push the next review out. Without this rule, a word answered right in three back-to-back rounds would jump to box 3 (4 days) after ten minutes of exposure. Spacing only helps memory if the gaps really exist.

**Recovery:** `recoveryType = ladder[max(0, level-2)]`, as in the plan. `recordExercise(..., { context: 'recovery' })` updates stats and the streak only. Recovery never moves mastery, never adds a miss and gives no XP, so the golden apple can't be used to farm levels and a second miss isn't punished twice.

## Rounds (`core/scheduler.ts`, `ROUND`)

| Constant | Value | Reason |
|---|---|---|
| `maxDue` | 2 | As in the plan. |
| `maxParent` | 2 | As in the plan. Parent words get extra weight without taking over the round. |
| new items | 2 if the working set (seen, level < 2) is < 8; 1 if < 15; else 0 | The plan says "1–2". Gating on the working set stops a struggling child from drowning in new words. A strong child, whose words fast-track to level 2 and leave the working set, keeps getting 2 new words per round. |
| `currentBiomeShare` | 0.7 | As in the plan. |
| fill weighting | weight = ladder length − level | Weaker words come back more often. Mastered ones still show up sometimes, which keeps the child confident. |
| early game | rounds top up with new items, then anything eligible | A brand-new player gets a full round of 5 new words right away. |

Tonight's mobs are left out of mining rounds. The child should meet those words as mobs, not lose the mob fight to a mining round. Locked-biome built-in items never appear. Parent items appear only while their list is active.

## Night (`NIGHT`)

| Constant | Value | Reason |
|---|---|---|
| `missesTrigger` | 5 | As in the plan. |
| `maxMobs` | 6 | As in the plan. That's about one minute of fighting. |
| `sessionGapMs` | 30 min | As in the plan. `isSessionStart(state, now)` measures the gap from the latest `progress.lastSeen`, because `SaveState` has no last-play timestamp. |

`startNight` puts pending misses first, then the most-overdue due items. It drops pending misses whose item no longer exists (a deleted parent list), so they can't keep triggering nights. A wrong answer on a current mob is not queued again as a miss. `defeatMob` ends the night when the last mob falls.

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

As in the plan. Max 5. A shield absorbs the first mistake of each round (the caller tracks `shieldUsedThisRound`). Hearts never go below 0. At 0 hearts `mustRest` is true and `canFight` is false. `heartsAtStake(context)` is false only for `recovery`.

## Boss (`core/progression.ts`, `BOSS`)

| Constant | Value | Reason |
|---|---|---|
| ready | `bossThreshold` of the current biome's **built-in** items at level ≥ 2, no mobs waiting, hearts ≥ 3, not already beaten | As in the plan. Parent items don't count, so a parent list can't block or rush a biome. |
| size | 6: word hear-type, sentence at its own level, word hear-type, sentence at its own level, dictation, dictation | As in the plan. The two best-known sentences get dictation, and the order builds to a climax. Without sentences, words at hear-type fill the slots. |
| `winAt` | **4 of 6** (plan: 5) | At 5 of 6, two slips lose the fight. The boss includes two sentence dictations, the hardest exercise in the game, and a 2nd–4th grader failing a boss over and over would quit. 4 of 6 still needs real mastery. |

`winBoss` grants the reward skin, unlocks the next biome by `order` and **moves `current` to it**, so new content starts flowing at once. After the last biome it returns `unlocked: null`.

**Recommendation for the content owner and lead (not applied, because `bossThreshold` is content data):** set meadow `bossThreshold` to about **0.35**. With 150 meadow items, 0.6 means 90 items at level 2. Even for a strong child that's about 45 rounds (about 35 minutes of mining) before the first boss, and several days for a struggling child. The first boss is the moment that teaches the child what the game is about, so it should come within the first one or two sessions. The later biomes can stay at 0.6.

## Streak

The streak goes up by 1 on the first exercise of a local day if `lastPlayDay` was yesterday (`previousDayKey`, safe across DST). Otherwise it resets to 1. Time per exercise is capped at 3 minutes for `DailyStat.minutes`, so a phone left on the table doesn't count as play.

## Achievements (`checkAchievements(state, now?, hints?)`)

Derived from state: `first-block`, `first-boss`, `first-night` (a night happened and ended), streaks, builders, `first-diamond` (a diamond or diamond block in the inventory), `quest-done`, `all-biomes` (all 6 bosses beaten; also grants the `astronaut` skin), and `words-N` (distinct items answered correctly at least once; "words I know" is more meaningful than a count of correct answers and still arrives early, since 50 takes about 25 rounds).
From event hints: `first-craft` (`{ crafted: true }`), `perfect-round` (`{ perfectRound: true }`), `robot-fixer` (a correct `broken-ai` outcome), `dictation-master` (a correct `dictation` outcome that brought the sentence to level ≥ 3).

## Quests and trades (`core/quests.ts`, `TRADE`)

As in the plan. Up to 8 list items, split into two rounds of 4. Finishing gives +1 emerald and `questDone`. Trades: 1 emerald buys 4 of a rare block from an unlocked biome (glass, brick, bookshelf, lantern, iron, gold, diamond and emerald blocks, glow-stone), and 5 emeralds buy the ninja or astronaut skin.

## Crafting and building

Crafting uses `hear-type` at level ≥ 4 and `hear-tiles` below that. `canCraft` also requires the recipe's biome to be unlocked. `payRecipe` does nothing if the cost can't be paid, so the game never crashes there. `breakBlock` refuses y = 0. `placeBlock` counts `blocksPlaced`.
