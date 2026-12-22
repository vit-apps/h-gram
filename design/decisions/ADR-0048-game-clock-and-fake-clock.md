# ADR-0048: An injectable GameClock and a manual fake clock for tests

- **Status:** Accepted
- **Date:** 2026-12-21
- **Decided by:** CALL (lead)

## Context

Fuses (ADR-0047) run for 20 to 200 seconds, and the user asked to "test extensively", including timeouts. End-to-end tests have to be able to expire a fuse, check that it pauses, and check that the child's measured time reaches mastery, all without waiting a minute per test and without flakiness. The game also has things that must keep running on real time during those tests: the three.js animation and the store's 400 ms persist debounce.

## Options considered

- Wait in real time. Rejected: tests that take a minute each, and borderline timings flake on a loaded machine.
- Playwright's `page.clock`. Rejected: it also freezes the render loop and the persist debounce, so the rest of the game stops behaving like the game, and existing specs would be affected.
- Mock `Date.now()` in the page. Rejected for the same reason, plus other code reads `Date.now()` for day boundaries and the night rhythm.
- An injectable clock that only the fuse and the exercise timing read. Chosen.

## Decision

- `AppCtx.clock: GameClock` with `now()`, `onTick(cb)` and `fake`. Production uses `performance.now()` and one shared animation-frame loop, with timers as a fallback.
- Under `?testhooks=1&fakeclock=1` the clock is manual: time moves only when a test calls `__hgram.clock.advance(ms)`, which ticks every subscriber frame by frame (16 ms, at most 2,000 frames per advance, then the step grows) and ends exactly at the target. A call made from inside a tick is queued, so ticks always arrive in increasing time order.
- The manual clock is honoured only together with the test hooks. On its own it would freeze every exercise at `timeMs = 0` (every answer "fast"), with nothing to move it.
- Scope: it drives only the fuses and the exercise `timeMs`. `Date.now()`, three.js animation and the store's debounce stay real.
- Rule for everyone: UI fuses and exercise timing read `ctx.clock` and never `performance.now()` or `Date.now()`.
- Test hooks added with it (ADR-0021 still applies: only with `?testhooks=1`): `fuse()`, `clock.fake()`, `clock.advance(ms)`, `expireFuse()`, `timers()`, `forceNight(mobs, fast)`, and the island and math hooks of the plan's section D.

## Consequences

- Timeout, pause and adaptation tests are fast and deterministic, and existing e2e specs are unaffected.
- A subscription that is not released is a leak; the manual clock exposes `listeners()` for leak checks.
- Anything new that measures the child's time has to go through `ctx.clock`, or the fake clock cannot test it. A review checks this.
