# ADR-0037: Android back button navigates inside the game

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL (lead), from review R9

## Context

Without history handling, the Android back button closed the app. A child pressing back mid-exercise would think the game crashed.

## Decision

The router keeps one history guard entry while away from the hub screens (world, splash, onboarding). Back returns to the previous game screen; during an exercise it is ignored. At the hub, back behaves normally (leaves the app).

## Consequences

Covered by `tests/e2e/back.spec.ts`; added to the real-phone checklist.
