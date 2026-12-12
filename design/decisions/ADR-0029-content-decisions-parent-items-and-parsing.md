# ADR-0029: Content: grade estimate for parent items, exclusions, mixed lines, punctuation

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL (Hebrew expert)

## Context

Parent items enter the game next to built-in items, and parents paste messy text (Review Focus 1 in the plan).

## Options considered

Not recorded beyond the decisions below.

## Decision

- Parent items get an estimated grade based on their length.
- Parent items are excluded from `byBiome` and from the boss threshold, so a parent list can neither block nor rush a biome.
- Latin words are dropped from mixed Hebrew and Latin lines; Latin-only lines are rejected with a Hebrew notice.
- Sentence text is stored without punctuation.

## Consequences

- Parent items show up in rounds and quests through the parent-list rules, not through biome progress.
- Matching a child's answer to a sentence ignores punctuation by construction.
- Rejected lines are shown to the parent so they can be fixed.
