# ADR-0050: The economy across two islands: recipes, drops, ore caps, heart points, the builder's order

- **Status:** Accepted
- **Date:** 2026-12-21
- **Decided by:** CALL (lead for the cross-island rules; game designer for the numbers, in `design/specs/math-island-gameplay.md` section 3 and `design/specs/game-rules-tuning.md`, "Math island")

## Context

The inventory, emeralds, hearts and XP are shared by the two islands (ADR-0044). That makes three problems. First, farming: a child must not be able to get the best rewards from the cheapest, fastest exercises, or by switching islands. Second, recipes and trades are defined around the word island's biomes, so on the math island every recipe would look locked. Third, the math island needs its own sources of building material and its own villager, without a parents' list (ADR-0052).

## Options considered

Recipes on the math island:

- The recipes unlock by the math island's own biomes. Rejected: a second recipe table to design, and the user's gameplay rule was "same recipes".
- Recipe unlocks follow the word island's biomes wherever the child is. Chosen.

Heart regeneration:

- Every fifth correct answer on both islands, as before. Rejected: five multiplication facts (about 15 seconds) would refill a heart.
- Count points, not answers. Chosen.

Ore spawns:

- Reuse the word island's cap of 4 per day, per island. Rejected: two islands would double the rare loot.
- A cap per island plus a total across both islands. Chosen.

## Decision

Recipes, trades and crafting:

- `recipeUnlocked` uses the **word** island's unlocked biomes wherever the child is. Without this, every recipe would look locked on the math island, whose `biomes.unlocked` holds math ids.
- `tradeableBlocks` uses the unlocked biomes of **both** islands, so the villager's word trades work from the math island, and a math biome that lists a rare block adds it.
- Crafting on the math island: same recipes and costs. The crafting challenge is one multiplication fact at its own level (the weakest in-progress or due one), untimed, context `crafting`. Recipe words are word items, and a fact keeps crafting quick and still practices.

Drops and XP (`mathDrop`, `mathXp`):

- `tier = levelTier(item) + floor(step / 2)`, capped at 5, then the same tier table as `rollDrop` (`tierDrop` is shared, so the two cannot drift). The level tier rises with the skill level: for example `add.1` and `add.2` 0, `mul.1` 2, `mul.3` 4, and `mul.4` reaches 5 only at `solo`.
- Each math biome has a common-drop table with wood in it (same reason as the word island: planks feed most recipes), and its own signature blocks: quarry number-stone and terracotta, canyon rock-band, valley rail, towers beam and slate, wells well-stone and water-glass.
- A long vertical exercise (6 or more written digits) pays a common stack of 4, instead of 3 at tiers 0 and 1, and as an extra stack at tier 2 and above. Drops are per answer, and a 50-second exercise must not pay less per minute than three 15-second words.
- A fact pays half a drop (common 2, no rare roll, no coal), and +1 XP. A fact takes 3 seconds, and full drops would make the minecart the best farm in the game.
- XP per correct answer: fact +1, other math +2, `mul.3` and `mul.4` +3. Mob +3 and perfect round +5 are unchanged.
- `nightRareFactor` uses only the current island's night: a waiting word night does not tax math mining and the other way round.
- Recovery and untimed practice give no XP and no drops (unchanged), so the golden apple cannot farm.

Heart regeneration (`heartPoints`):

- A fact is 1 point and every other correct answer on either island is 2 points. One heart per 10 points. For word-only play this is identical to "every fifth correct answer".
- The migration seeds `heartPoints = (totalCorrect % 5) × 2` (ADR-0045), so a child keeps the regen phase.

Ores:

- Per island, the word island's rules of ADR-0043: cap by unlocked biomes, the first ore after the island's first completed mining round, chance 0.6 after a round, and one guaranteed per island per day.
- `maxSpawnsPerDay` is 4 **per island**, and `maxSpawnsPerDayTotal` is 5 for both islands together. The plan and the gameplay spec said 3 per island and 5 in total. The game designer changed the per-island number to 4, so a word-only child sees exactly the old 4, and with 4 plus 1 each island's daily guaranteed ore always still fits. A two-island child gets one more ore per day than a one-island child, and switching cannot double the rare loot.
- `miningRoundsDone` is per island. On the math island a סלע נוצץ starts the minecart ride: 6 facts, untimed, loot units = `ceil(correct / 2)` (at most 3), plus 1 for 6 of 6, and the pickaxe adds 1 per stack. A perfect ride pays exactly a 3 of 3 word ore round, so neither island is the better ore farm.

The builder (הבנאי), the math island's villager, with a daily order instead of parent-list quests:

- Available once per local day (`orderDay`), not during a math night, after a math round today. Two rounds of four: the child's weakest seen math items (lowest level, then most overdue), one fact per round, untimed, hearts at stake as in quests.
- Reward: +1 emerald, 2 of the current biome's signature block, and the achievement `quest-done` the first time. A second call on the same day pays nothing. This mirrors the word island's daily event chest.
- Phase 1 has no events on the math island (`eventsVisible` is false there). The word island's event gate counts today's exercises on either island.

Achievements: `math-all-biomes` is new (both forks beaten, ADR-0051). `all-biomes` reads the word island even while it is parked. `quest-done` comes from a parent-list quest or the builder's first order.

## Consequences

- The emerald income of a daily two-island child is about 2 a day plus boss wins: roughly a 5-emerald skin every 2 to 3 days, which is acceptable because emeralds also buy blocks.
- The inventory is one pool, so a block mined on the math island can be placed on the word island and the other way round.
- The word island's numbers are unchanged for a one-island child. The pacing simulation (`math-pacing.test.ts`) guards how many rounds a strong, an average and a struggling child need to reach the first math boss.
- The builder's order needs "a math round today", and the save has no per-day round counter. The rule uses `miningRoundsDone` and the day's progress timestamps (a level item and a fact answered today). A `mathRoundDay` field would make it exact if this ever matters.
- Everything here is a tuning surface. The numbers and their reasons live in `game-rules-tuning.md`.
