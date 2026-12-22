# ADR-0045: Save v2: the active island lives at the top level (swap model)

- **Status:** Accepted
- **Date:** 2026-12-21
- **Decided by:** CALL (lead, with the save developer). The v1-to-v2 safety rules extend ADR-0023 and ADR-0036.

## Context

ADR-0044 needs the save to hold two islands. The existing code (about 180 access sites on screens, core rules, the world adapter and the tests) reads `state.world`, `state.biomes`, `state.night`, `state.events` and `state.explore` as "the island the child is on". Old saves of real children exist, and ADR-0036 says an unreadable save is never overwritten.

## Options considered

- Nest every island under `islands.word` and `islands.math`, and make every reader pick one. Rejected: it touches every one of those access sites, makes the v1 migration a rewrite of the record, and every missed site is a silent bug on one island.
- Keep the active island at the top level and park the other one under `parked`. Chosen.

## Decision

- `SaveState.version` becomes 2. The island fields `world`, `biomes`, `night`, `events`, `explore` and `orderDay` stay at the top level and always describe the island the child is on (`currentIsland`). The other island is stored under `parked[island]`. A missing parked island means it was never visited.
- Invariants: `parked[currentIsland]` is undefined. `ISLAND_KEYS` is the single list of island fields used to park, unpark and validate.
- `switchIsland` is one atomic update: it parks the top-level fields, unparks or creates the target, and sets `currentIsland`. The caller folds the world into `state.world` first. Reads of the other island go through `islandOf(state, id)`.
- New shared fields: `heartPoints` (heart regen counter), `timers` (per-key fuse adaptation) and `settings.timers`. New per-island fields: `night.fast` and `orderDay`.
- Migration v1 to v2 is purely additive (`upgradeV1`): `currentIsland: 'word'`, `parked: {}`, `night.fast: []`, `orderDay: null`, `settings.timers: true`, `timers: {}`, and `heartPoints = (totalCorrect % 5) × 2`. That seed keeps the heart-regen phase: v1 gave a heart on every fifth correct answer, which is 10 points at 2 points per answer.
- Safety:
  - A healthy v1 record is copied once to `backup-v1` before the first v2 write, and that copy is never overwritten. It is not a corrupt copy.
  - `migrate` stays lenient (versions 1 and 2). It repairs each parked island with the same field fixers. A parked island that cannot be repaired is dropped; its mastery is in the shared `progress`, so it regrows on the next visit.
  - Version 3 or higher throws `SaveCorruptError`, so an older app never overwrites a newer save.
  - Backup import accepts v1 and v2 files through the same path. Export writes v2.
- `BLOCK_IDS` is append-only. The 36 existing ids keep their byte index, so saved worlds decode identically. The eight math blocks are appended.
- Because a word-island function can run while the child is on the math island, every prune uses the union of both islands' item pools. Night start uses the island's own pool. The world's save debounce is folded into state before parking.

## Consequences

- Every existing word-island path keeps working unchanged, and the v1 migration cannot lose anything: the old fields stay where they were.
- The inactive island must be read through `islandOf`, and a function that sees only the top level must never assume it is the word island. Tests cover this: `islands.test.ts` (random switch and edit sequences keep the shared fields intact), `island-switch.test.ts` (a block placed 50 ms before a switch is kept on its island) and the migration tests on a realistic v1 fixture.
- A parked island's world is not live in memory, so parked state is only as fresh as the last switch.
- A v2 save opened by an older app version is refused, never overwritten. Parents should not be asked to roll back.
