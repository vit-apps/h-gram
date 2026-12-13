# ADR-0034: UI fun pass — living boss fight, cracking blocks, combos, craft→place loop

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL (game designer + screens developer)

## Context

The game designer's screenshot review found the key fantasies invisible: blocks never visibly break, the boss fight felt like 6 plain exercises, crafting didn't lead back to building, and too many golden-apple pop-ups for struggling children.

## Decision

Boss portrait with a 4-hit health bar; the fight ends as soon as 4 hits land or a win becomes impossible (core `bossWon` unchanged). Cracking-block animation before drops, an in-round combo streak, mob portraits in mob exercises, and heart-regen feedback. After crafting a placeable block it is selected in the hotbar and the game returns to the island with a place hint. The golden apple is offered only at ≤3 hearts and at most once per round. Locked recipes are folded into one card, and night/quest/boss banners are compact chips.

## Consequences

More juice and clearer next steps. The e2e specs were updated for the intentional behavior changes (apple threshold, boss end, folded recipes).
