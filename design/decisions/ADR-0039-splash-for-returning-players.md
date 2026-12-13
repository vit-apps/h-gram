# ADR-0039: Returning players start at the splash

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL (lead)

## Context

Boot went straight to the world, so the splash was dead code. Audio also needs a user gesture before it can play.

## Decision

Onboarded players land on a full-bleed splash with a big "לשחק" button (and their streak). The tap unlocks audio and enters the world.

## Consequences

One extra tap per launch, which gives a clear start moment and working sound. The e2e `reopen()` helper taps through it.
