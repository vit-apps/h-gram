# ADR-0011: Survival-style building economy and the recipes table

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL

## Context

Creative building is the reward that drives long sessions. Making blocks a limited resource brings the child back to short mining rounds (concept section 5.3a).

## Options considered

- Unlimited blocks in creative mode.
- Placing a block uses one from the inventory.

## Decision

Placing uses one block; breaking returns one, with no exercise (the bottom layer can't be broken). Common blocks drop generously so building never stalls; rare blocks and crafted items are the real goals. Drops depend on the item's tier. Recipes (21 of them, listed in the plan) need materials plus writing the item's name after hearing it. `stick` and `string` are drop-only materials.

## Consequences

- Recipe words must exist in the word bank with a matching `craftId` (checked by a test).
- The drop and recipe numbers are tunable; the game designer's changes are in ADR-0030.
