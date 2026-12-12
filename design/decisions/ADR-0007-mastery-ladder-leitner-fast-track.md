# ADR-0007: Mastery ladder, Leitner intervals, fast-track

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL

## Context

The child's level differs widely, and the game must adapt without ever showing a "you're behind" message (concept section 6, Adaptivity).

## Options considered

Not recorded beyond the design in the plan.

## Decision

Words use a six-level ladder and sentences a four-level ladder. Two correct answers in a row raise the level. A wrong answer lowers it by one, resets the streak and the box, and schedules a review in 10 minutes. Leitner intervals are 10 min, 1, 2, 4, 8 and 16 days. On an item's first attempt a correct answer in under 8 seconds raises the level by 2 (fast-track). A word-level-3 sound-alike exercise is used only if the item has a real trap tag; otherwise it becomes a scramble. See the "Game rules" section of the plan and `design/specs/game-rules-tuning.md`.

## Consequences

- Capable children skip ahead without a test; struggling children stay at easy steps.
- The tuning departures made by the game designer are recorded in ADR-0030.
- All numbers are named constants, so retuning is a one-line change.
