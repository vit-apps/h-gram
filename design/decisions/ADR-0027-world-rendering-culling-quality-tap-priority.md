# ADR-0027: World rendering: face culling with corner shading, auto quality step-down, tap priority for mobs

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL (3D world developer)

## Context

The island must hold 30 fps on a budget Android phone (ADR-0002). The plan mentioned greedy-ish meshing.

## Options considered

- Greedy meshing (fewer triangles, but textures stretch across merged faces and per-corner shading is lost).
- Per-face culling of hidden faces with shading at the corners.

## Decision

- Meshes are built by culling hidden faces, with corner shading (ambient-occlusion style) instead of greedy meshing.
- Quality steps down automatically when fps falls below target: first the pixel ratio, then the shadows.
- When a tap could hit several things, mobs take priority over blocks, so the child can start a night fight without hitting the block behind it.

## Consequences

- Each block face keeps its own texture, and the corner shading gives depth without extra geometry cost.
- Weak phones lose some sharpness before they lose frame rate.
- Performance on the budget phone is on the real-phone checklist.
