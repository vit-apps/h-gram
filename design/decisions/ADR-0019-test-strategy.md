# ADR-0019: Test strategy: Vitest, Playwright phone emulation, test hooks, real-phone checklist

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL

## Context

Many risks (voice quality, microphone, WhatsApp share, real book photos, real phone performance, fun) can't be automated (concept section 9.8).

## Options considered

Not recorded beyond the design in the plan.

## Decision

Unit tests (Vitest, with fake-indexeddb) cover rules, scheduling, rewards, unlocks and parsing. End-to-end tests (Playwright, Pixel 7 emulation, touch) cover flows, a no-Latin-letters check on every screen, RTL and no horizontal scroll at 360x640, offline launch, and a CPU-throttled fps check. Test builds expose `window.__hgram` (ADR-0021). Screenshots of every screen are reviewed. What can't be automated goes on `design/real-phone-checklist.md`, which the user runs at each approval.

## Consequences

- Emulation approximates a mid-range phone but is not a substitute for the checklist.
- The plan's five "Review Focus" cases each have an owning test.
