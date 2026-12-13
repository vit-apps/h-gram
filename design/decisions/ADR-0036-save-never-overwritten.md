# ADR-0036: An unreadable save is never overwritten

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL (lead + phone developer), from review R3

## Context

Boot treated any load failure as "no save yet" and started a fresh game, whose first write would overwrite the child's real progress after a transient storage error.

## Decision

`loadState` resolves null only when no record exists. Read errors reject with `SaveReadError`; unrepairable records keep a corrupt copy and reject with `SaveCorruptError`. Boot shows a Hebrew screen with "try again" (reload) and a double-confirmed "start a new game" (the damaged copy stays in the DB).

## Consequences

A transient error costs a reload instead of the child's progress.
