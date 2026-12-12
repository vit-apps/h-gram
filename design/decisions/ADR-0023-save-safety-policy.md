# ADR-0023: Save safety policy: lenient migrate, strict validate, corrupt copies kept

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL (phone features developer, per the plan's Review Focus 4)

## Context

The app can be killed mid-round and the storage can fail (quota, discarded tab). The principle is to never lose the child's progress (`src/data/save.ts`).

## Options considered

- Reject any record that isn't perfect (risks wiping real progress).
- Repair what can be repaired, and keep a copy of anything damaged.

## Decision

- `validateState` is strict and decides whether a record is healthy.
- `migrate` is lenient: it fills missing sections with defaults and repairs out-of-range numbers, and throws `SaveCorruptError` only for records that are not recognizably a save.
- `loadState` never throws for bad data. A record that fails validation is first copied to `corrupt-<ts>` in the `state` store (the original stays in place), then repaired with `migrate`, or `null` is returned if it can't be.
- At most 3 corrupt copies are kept; older ones are deleted.
- `saveState` does not validate. It writes and rejects on quota or clone errors, and aborts so the previous save stays untouched.
- The backup file includes an `audioTypes` map (recording id to mime type), so recordings keep their type after a restore.

## Consequences

- A damaged save is repaired rather than discarded, and a human can still recover the raw copy.
- Validation cost is paid only on load, not on every debounced write.
- Restore rejects bad files with typed errors and restores nothing (the parents' settings show a Hebrew message per error).
- Old backups without `audioTypes` still import.
