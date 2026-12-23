# ADR-0058: The jump challenge (קפיצת יהלום) and the awakened boss

- **Status:** Accepted
- **Date:** 2026-12-23
- **Decided by:** USER (the complaint "too easy") + CALL (game designer for the rules, lead for the plan's reconciliation row 18)

## Context

The user finds the math island too easy. Phase 2 adds a lot of content, and two problems follow from a ladder that is append-only (ADR-0056):

1. A strong child should not have to grind through levels he already knows to reach the new content. The per-exercise fast track helps, but not at the scale of a whole biome.
2. A child who already beat a biome's boss finds new levels in that biome (valley gains `add.7` to `sub.8`, towers gains `mul.5` to `round.4`). If the boss stays beaten, the new content hides behind a defeated boss.

## Options considered

- **A placement test at the start.** Rejected: it is a test, and it would not help the child who beat a boss last month.
- **Make the new levels part of the old boss.** Rejected: a beaten boss would un-beat itself, and a child's earned skin and map progress would move.
- **A back door by time** (a biome opens after 7 days). Rejected for the temple (ADR-0056): a timestamp in the save for little gain.
- **A per-biome challenge plus a rematch of the beaten boss.** Chosen.

## Decision

**The jump challenge.**
- Every biome card on the map that is not beaten, not locked and not the current ready boss shows a **diamond-pickaxe challenge**: 5 exercises, one from each of the biome's hardest levels, at `solo`, timed by the normal fuse (ADR-0047), **hearts not at stake**.
- **4 of 5 or 5 of 5 pass.** Every level whose exercise was right is marked learned (level 2, box 1), the boss becomes ready and the "קפצתם!" banner plays. At 3 of 5 or less, nothing is lost: the right answers count as normal mastery, and the jump reopens only after one finished round in that biome (`failedAtRound`).
- **Once per biome per local day.** Never for facts: the table is earned fact by fact (ADR-0057).
- The state is `mathGates.jump[biome] = { day, failedAtRound }` (ADR-0055).

**The awakened boss.**
- `refreshAwakened` compares each beaten biome's levels with the levels its first boss covered (a table in `src/core/math-gates.ts`, extended by an ADR when a future phase grows a biome again). A biome born in phase 2 has no earlier boss, so it is never awakened. When a beaten biome has new levels, the map shows a ✨ "חדש" dot and the boss returns in a stronger form: gold trim, the same name plus "הגדול" or "הגדולה" (`MATH_COMMON.awakenedBossName`).
- The rematch is ready under the phase-1 readiness rule, applied to the new levels only. The fight is 6 exercises with at least 3 from the new levels and at most 4 new-level slots. 4 of 6 win, as for every boss.
- **The reward is +2 emeralds and an apple, once** (`mathGates.rematchWon`). There is no second skin, and a second call pays nothing.
- On load, `refreshAwakened` runs after `reconcileUnlocks`, so a child who beat valley and towers before the update sees the dots at once.

## Consequences

- A strong child reaches the new biomes in one session, and a child who beat a biome long ago finds the new levels waiting behind a visible, optional rematch.
- The math pacing simulation has a "strong 4th grader" profile who reaches the village in at most 10 sessions.
- The rematch screen is a variant of the boss screen (`math-boss.ts`), and the jump has its own screen (`math-jump.ts`).
- A failed jump costs nothing and keeps the child's answers as practice, so it is safe to try. The one-a-day limit keeps it from becoming a farm.
- The parents' guide describes both, so a parent who sees the ✨ dot or the banner knows what it is.
