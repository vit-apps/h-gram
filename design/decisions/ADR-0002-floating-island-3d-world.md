# ADR-0002: 3D floating island as the world view

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** USER

## Context

The user asked to "go full on Minecraft" in look and gameplay, without copying (concept section 1). The world view had to be chosen among presented options.

## Options considered

The user was offered several world-view options and picked option B. The other options are not recorded in the repo documents. Option B is the one adopted below.

## Decision

The world is a floating blocky 3D island (a diorama). One finger rotates it, two fingers zoom, a tap places the selected block, and a long-press breaks one. The avatar walks to where the child taps. A day/night sky cycles. The art is original voxel art drawn in code (concept section 5.1).

## Consequences

- A 3D renderer (three.js) is required, which makes phone performance a real risk (concept section 12). The performance floor is 30 fps on a budget Android phone.
- The world is a `WorldView` interface (`src/world`) behind which the renderer can change.
- Touch controls (rotate, pinch, tap, long-press) must be checked on real phones (see the real-phone checklist).
