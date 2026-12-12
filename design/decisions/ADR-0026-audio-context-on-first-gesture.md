# ADR-0026: Audio: the context is created on the first user gesture

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL (sound designer)

## Context

Browsers block audio before a user gesture and log autoplay warnings if a context is created at page load.

## Options considered

- Create the audio context at startup.
- Create it lazily in `unlock()`, called from a user gesture.

## Decision

The Web Audio context is created lazily by `unlock()`, which the app calls from the first tap. Before that, audio calls are no-ops. A silent one-sample buffer is played inside the gesture to fully unlock output on browsers that need it.

## Consequences

- The share clip has sound only after the first tap; a clip recorded before any tap would be silent.
- No autoplay warnings at load.
- The audio module also works in a no-op mode when there is no AudioContext (tests, old browsers).
