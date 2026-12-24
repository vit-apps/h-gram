# ADR-0059: A soft cap on table row rides

- **Status:** Accepted
- **Date:** 2026-12-24
- **Decided by:** CALL (game designer review 2026-12-24, lead); amends the "Rides" rule of ADR-0057

## Context

ADR-0057 pays materials only on the first 3 row rides each local day (`TABLE.rideDropsPerDay`); "later rides give table progress only". The fun review on 2026-12-24 found that a fourth ride answered perfectly ends with an empty chest. To a 9-year-old that reads as "that was pointless", and the child cannot know in advance that the ride will pay nothing.

## Options considered

- **Keep the hard cap.** Rejected: the effort feels wasted, and the rule is invisible until it bites.
- **Remove the cap.** Rejected: the table would become a material farm, against the anti-farming rule of ADR-0057.
- **A soft cap: a small fixed payoff past the cap, the cells reviewed celebrated, and the rides left shown before the ride starts.** Chosen.

## Decision

- Past the daily cap a ride with at least one right answer pays `TABLE.cappedRideStone` (1 stone unit), via `cappedRideDrops(correct)` in `src/core/fact-table.ts`. A ride with no right answer pays nothing. Nothing else drops.
- The ride's end chip names the cells it strengthened, so the table progress is visible.
- The row card shows the rides with full drops left today (`ridesLeftToday(state, now)`) before the ride starts.
- The cap itself (`rideDropsPerDay` 3, `ridesToday`, `rideDay`) and every other rule of ADR-0057 are unchanged. One stone a ride is below what a mining round pays, so riding stays a worse material source than mining.

## Consequences

- A capped ride is never "for nothing", and the child sees the rule before it applies.
- Tuning is recorded in `design/specs/game-rules-tuning.md` (the table game row); the parents' guide (both copies) and item 47 of `design/real-phone-checklist.md` describe the soft cap.
- Tests: `tests/unit/core/fact-table.test.ts` and `tests/unit/ui/math-table-screen.test.ts`.
