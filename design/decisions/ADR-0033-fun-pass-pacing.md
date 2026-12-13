# ADR-0033: Fun-pass pacing — reachable first boss, round variety, heart regeneration

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL (game designer)

## Context

A simulation on the real meadow bank showed the first boss took about 190 rounds for an average child and was never reached by a struggling child. 30–44% of rounds had 4 or more identical exercise types, and hearts only came back via the golden apple.

## Decision

Misses on the two recognition steps keep the level. Rounds are filled with in-progress words first. The first night comes at 3 misses. The boss needs at most 30 learned words. Every 5th correct answer returns a heart. `planRound` allows at most 2 identical types per round. `nextGoal` drives a goal chip on the world screen. A pacing simulation test (`tests/unit/core/pacing.test.ts`) guards this.

## Consequences

First boss in about 11, 33 and 59 rounds for a strong, average and struggling child. Variety may step an exercise one ladder level down (small, accepted mastery inflation). Details are in `design/specs/game-rules-tuning.md`.
