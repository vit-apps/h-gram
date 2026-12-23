# Status snapshot: paused 2026-12-23 ~18:35 (user went offline)

## Live and preview
- **Live** (`vit-apps.github.io/h-gram/`): build `08b43a5`. Renamed to אי הבונים; tap-to-walk; math island phase 1 with timers. Promoted 2026-12-22.
- **Preview** (`/preview/`): the same build `08b43a5`. Nothing newer has been published.

## Work in progress: LOCAL branch `wip/three-tracks` (commit be465ca), not pushed and not merged to main
`input/` (the school worksheets and English practice pages) is gitignored and never committed, because the repo is public. The files stay only on disk.
Three parallel tracks requested on 2026-12-23:

1. **Math phase 2**
   - Spec: `design/specs/math-phase2-pedagogy.md`, based on the 7 worksheets in `input/`.
   - Gameplay spec: `math-phase2-gameplay.md` (multiplication-table crafting, new games).
2. **Advanced spelling**
   - Specs: `design/specs/spelling-advanced-pedagogy.md` and `spelling-advanced-gameplay.md`.
3. **English island:** concept only, `design/specs/english-island-concept.md`. Nothing built.

The merged plan for tracks 1–2 is `design/plans/2026-12-23-math2-spelling-advanced-plan.md`, with contracts already implemented, including save v3. Most build tasks are done.

**Where it stopped:**
- The first build workflow hit provider API errors (HTTP 400) on 19 of 79 calls. These tasks did not run: A2 (lead wiring and test hooks), E0/E1/E2-P2 (tester e2e) and L2 (lead final), plus every integrate, verify and review step.
- A continuation workflow (`three-tracks-continue`) was running. It got through part of integration before the pause: `tsc` errors went 33 → 0. The unit-test state at pause was not re-measured; it was 28 failing of 6,601 before integration.
- It was paused mid-integration.

## To resume
1. `git checkout wip/three-tracks` (local), then check `npx tsc --noEmit`, `npx vitest run` and `node scripts/check-no-latin.mjs`.
2. Re-run the continuation workflow from its script: `.../workflows/scripts/three-tracks-continue-wf_59510b16-3e6.js`, run `wf_59510b16-3e6` (or write a fresh one). The order is:
   1. A2 + E0-P2
   2. integrate loop
   3. E1/E2-P2 e2e, then the full verify + fix loop
   4. reviews (math, Hebrew, fun, code) + fixes
   5. L2, final verify, build:preview
3. Merge into main only when green, publish the preview, and promote only on the user's approval.

## Waiting on the user
- **English:** a photo or PDF of pages 130–131 of the green Jet 2 book (the Unit 2 word list), and approval of the "test-prep English island" (8 games, one per task in the teacher's test; target preview about 30 Dec for the test on 5.1.27).
  - The teacher's note is in this conversation.
  - The practice pages are in `input/english/Jet 2 Unit 2 practice pages.pdf`.
  - Still open: accent (American proposed), microphone (none proposed), whether the island opens on day 1.
- **Lost progress (storage reliability):** did the child open the game from the home-screen icon or from a link? The proposed fixes are not started:
  - detect and recover the other channel's (preview/live) progress
  - automatic daily and session snapshots plus "restore earlier progress"
  - a storage-protection status and install prompt
  - a weekly backup-share reminder
  - a save-health page
