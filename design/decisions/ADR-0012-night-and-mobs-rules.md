# ADR-0012: Night and mob rules: game-time night, real-time spaced repetition

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL

## Context

Spaced repetition has to run without the child seeing a schedule, and misses must create tension without loss (concept section 5.3b).

## Options considered

Not recorded beyond the design in the plan.

## Decision

"Night" is the in-game sky cycle. It starts when a session begins after a break of more than 30 minutes (at most once per real day, with at least one due item), or when 5 misses have piled up. Mobs are the missed items plus the most overdue items, at most 6. While mobs wait, the biome boss is locked and rare drops are halved. Mobs never destroy anything. Each word has a real next-due date; due words are what spawn mobs.

## Consequences

- Review timing follows real time even though night is a game event.
- The child can ignore mobs without losing anything, but progress to the boss stops.
- Details and later adjustments are in ADR-0030.
