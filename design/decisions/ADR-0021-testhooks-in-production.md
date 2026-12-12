# ADR-0021: Test hooks reachable in production via ?testhooks=1

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL

## Context

End-to-end tests need to query and drive the game, including the 3D world state, and they should be able to run against the published preview.

## Options considered

- Strip the hooks from production builds.
- Keep them, enabled only by a URL parameter.

## Decision

`window.__hgram` is installed only when `?testhooks=1` is in the URL. It offers `state()`, `setState(patch)`, `world()`, `go(id)`, `answerCurrent(correct)`, `currentExercise()` and `seed(n)`. The game is local, has no secrets and no accounts.

## Consequences

- The smoke test can run against the real preview URL.
- A user who adds the parameter can alter their own local save; nothing else is exposed.
