# ADR-0030: Game tuning: boss threshold and win, starter kit, drops, Leitner timing, new-word pacing, mob exclusion

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL (game designer)

## Context

The design lens is a 7 to 10 year old who plays in 30 to 60 second bursts and quits when the game is stingy, slow or humiliating. Reward frequency and progress come first. Full reasons are in `design/specs/game-rules-tuning.md`.

## Options considered

The plan's original numbers (boss threshold 0.6, boss win 5 of 6, string chance 0.3, coal from tier 2, no starter kit) versus the tuned numbers below.

## Decision

- **Boss threshold:** 0.35 for the meadow and 0.5 for the other biomes (plan: 0.6). With about 150 meadow items, 0.6 would need about 45 rounds (about 35 minutes of mining) before the first boss; the first boss teaches the child what the game is about and should come within one or two sessions.
- **Boss win:** 4 of 6 (plan: 5). The boss includes two sentence dictations, the hardest exercise, and failing repeatedly would make a child quit.
- **Starter kit:** dirt 8, grass 6, wood 3, flower 2, so the child can place a block and craft planks in the first minute and get an early achievement.
- **String drop:** the chance from flowers is 0.5 (plan: 0.3), and mobs drop string with 0.5. A bed needs 3 string and wool needs 4; at 30 percent a bed took about 50 correct answers, now about 30.
- **Coal drop:** a 15 percent chance already at tier 1 (new). Torches are a meadow recipe, but coal started at tier 2, which grade-2 words reach only at level 4.
- **Wood** is in every biome's common-drop table, so planks stay available in later biomes.
- **Leitner box** rises only on an on-time review (due, or the first attempt). Early practice builds the streak and level but doesn't push the next review out; otherwise a word answered right in three back-to-back rounds would jump to 4 days after ten minutes.
- **Adaptive new-word count:** 2 new items per round if the working set (seen, level below 2) is under 8, 1 if under 15, else 0. A struggling child isn't flooded; a strong child keeps getting new words.
- **Mobs are excluded from mining rounds**, so a word is met as a mob and not lost to a mining round first.
- Recovery never moves mastery, misses or XP, and locked-biome items never appear in rounds.

## Consequences

- The first boss arrives early; later biomes need more mastery.
- Every value is a named constant, so retuning is a one-line change.
- The plan's Game rules and biome table were updated to these thresholds (0.35 and 0.5, win at 4 of 6).
