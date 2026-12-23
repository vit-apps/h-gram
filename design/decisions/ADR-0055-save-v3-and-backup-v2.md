# ADR-0055: Save v3: three shared sections and a one-time `backup-v2`

- **Status:** Accepted
- **Date:** 2026-12-23
- **Decided by:** CALL (lead, with the save developer; plan reconciliation table, row 19). The safety rules extend ADR-0023, ADR-0036 and ADR-0045.

## Context

Phase 2 needs three new pieces of state that belong to the child and not to one island: the multiplication-table monument (ADR-0057), the citadel (ADR-0054) and the jump and rematch bookkeeping of the math island (ADR-0058). The math island also gains four biomes (ADR-0056).

An older app would accept unknown fields in a v2 record. But its `migrate` repairs each parked island field by field and would drop a `farm` biome from the math island it does not know, and then write that repaired record over the child's save. Real children's saves exist, and ADR-0036 says a save is never overwritten by something that does not understand it.

## Options considered

- **Additive fields in v2, no version bump.** Rejected for the reason above: the older app would silently lose the new biomes and overwrite.
- **Nest the new sections under the islands.** Rejected: the table and the citadel are shared. ADR-0045 already settled that shared state is top-level.
- **A version bump to 3, with a one-time copy of the v2 record.** Chosen. The older app refuses the save and never writes it.

## Decision

- `SaveState.version` becomes 3. Three top-level sections are added and the swap model of ADR-0045 is unchanged:
  - `table`: `bestTier`, `shownTier`, `rowsCrafted`, `foundationGiven`, `complete`, `rowFails`, `rideDay`, `ridesToday`.
  - `citadel`: `keys` (0 to 3), `opened`, `stars` (three entries per station), `emeraldPaid`, `recent` (at most 3), `dailyFree`, `arenaBest`, `seals`, `scrollsWon`, `families`.
  - `mathGates`: `jump` (per biome: the day and `failedAtRound`), `rematchWon`, `awakened`.
- `validateState` is strict on the three sections: fact keys `f-<2..10>x<2..10>`, tiers 0 to 4, rows 1 to 10 and unique, `rowFails` 0 to 2, keys at most 3, known stations and tiers, stars 0 to 3 in arrays of exactly three, math biomes only in `mathGates`.
- `validateStateV2` and `upgradeV2` are pure and add the defaults only. `upgradeV1` goes v1 to v2 to v3.
- A healthy v2 record is copied once to **`backup-v2`** before the first v3 write, and that copy is never overwritten. It is not a `corrupt-` copy. `restoreState` reports `fromV2`, `loadState` keeps the backup, and `saveState` holds the first v3 write until the backup exists. All IndexedDB reads are issued together, so the transaction never idles between them. `importBackup` keeps `backup-v1` or `backup-v2` when it overwrites an old main record.
- `migrate` accepts versions undefined, 1, 2 and 3 and repairs the new sections entry by entry. **It refuses version 4 or higher** with `SaveCorruptError`, so an older app never overwrites a newer save. A v3 save opened by the phase-1 app is refused and `main` is untouched (ADR-0036).
- **`bestTier` is not seeded in the migration.** Seeding would put game rules in the data layer. The first `syncBestTiers` (called on math-island load and after every settle) lifts it from fact progress, and `shownTier` stays behind, so the "welcome back" fly-in still plays on the first table visit.
- Backup export writes v3. Backups of v1 and v2 still restore.
- `BLOCK_IDS` stays append-only: the new math blocks take bytes 45 to 50, and every saved world decodes identically.

## Consequences

- A phase-1 save loads with every v2 field deep-equal and its world bytes identical. The first table visit shows the facts the child already knows as lit blocks.
- Rolling the app back after a child has a v3 save is not supported: the older app shows the retry screen and never writes. Parents are not asked to roll back.
- The two migration safety nets are tested: `tests/unit/data/save-v3.test.ts` and the end-to-end `tests/e2e/migration-v3.spec.ts` (a realistic v2 fixture, `backup-v2` written once, a v3 record raised to version 4 refused).
- The parents' guide says that a safety copy of the state before the change was kept on the phone, and that old backup files still work.
