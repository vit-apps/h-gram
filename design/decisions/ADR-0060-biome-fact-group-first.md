# ADR-0060: New multiplication facts come from the current biome's group first (the valley wall)

- **Status:** Accepted
- **Date:** 2026-12-24
- **Decided by:** CALL (game designer, lead), from the pacing simulation in `design/specs/game-rules-tuning.md`

## Context

The valley boss needs 6 group-C facts learned (`factGate`, ADR-0056). The mining round introduced new facts from the lowest open group first, and due reviews come first, so group C appeared only after almost all of groups A and B. The pacing simulation measured the result: an average child needed 41 to 52 sessions to reach the temple and 61 to 72 to reach the village, and a struggling child never left the valley in 80 sessions. Even a strong child waited about 12 sessions without the jump challenge and the row rides. This misses the target of the phase-2 plan (average: each new biome boss in about a week; struggling: 2 to 3 weeks).

## Options considered

- **Lower the gate** (fewer group-C facts). Rejected: the gate is the point of the valley; a boss that mixes ×6 to ×9 needs those facts.
- **Open group C earlier for everyone.** Rejected: it would flood a child still in the quarry with hard facts.
- **Prefer the current biome's own group for new facts while it is open and has an unseen fact.** Chosen.

## Decision

- In `buildMathRound` (`src/core/math-round.ts`, `pickNew`), the group for a new fact is the first of `[biome.factGroup, ...GROUP_ORDER]` that has an unseen fact in an open group. So the quarry prefers A, the canyon B, the valley C.
- Biomes without a `factGroup` keep the lowest-open-group order. Due facts still come first, `maxFactsInProgress` is unchanged, and the table row tie-break now works inside the chosen group.
- When to open a group (`openFactGroups`) is unchanged.

## Consequences

- Measured after the fix (seeds 1 to 5): average 4 to 7 sessions in the valley and 27 to 33 to the village; struggling 10 to 18 in the valley. The pacing guards in `tests/unit/core/math-pacing.test.ts` pin these.
- Still open: a struggling child does not reach the village in 80 sessions.
- The parents' guide (both copies) says that a world with its own group brings new facts from it first.
- Tests: `tests/unit/core/math-round-p2.test.ts` and `tests/unit/core/math-pacing.test.ts`.
