# ADR-0057: The multiplication-table monument (חומת הכפל) and its anti-farming rules

- **Status:** Accepted
- **Date:** 2026-12-23
- **Decided by:** USER (asked for "parts of the multiplication table so he can craft a full multiplication table") + CALL (game designer for the rules, lead for the plan's reconciliation rows 9 and 10, math expert for the table challenges)

## Context

The user wants the child to craft a full multiplication table out of parts. The risk is farming: if a table block were an item that can be dropped, bought or crafted from materials, the child could fill the table without knowing the facts, and the spaced scheduler (ADR-0007, ADR-0046) would stop being the way to earn it. A second risk is frustration: a child who forgets a fact must not lose something he built.

The gameplay spec (`design/specs/math-phase2-gameplay.md`, section 1) and the pedagogy spec (`design/specs/math-phase2-pedagogy.md`, section 5) disagreed on the 10 × 10 cell, on how a row is crafted and on how the table is finished. The plan resolved them (rows 9 and 10).

## Options considered

- **Blocks as inventory items** (drop, craft or trade them). Rejected: that is farmable and bypasses mastery.
- **Two "rule cards" for the ×1 cells and the 10 × 10 cell** (pedagogy). Rejected: fewer concepts is better. `f-10x10` is a normal fact item of group A.
- **Crafting a row as 3 loose facts at `fact-type`** (gameplay). Rejected in favour of the pedagogy's skip counting: the row as a sequence with 3 blanks. Skip counting is the table's structure, and it is more fun than 3 loose facts.
- **Tiers that can go down.** Rejected: a child never loses a block he earned. A forgotten fact is a repair job instead.

## Decision

- **A cell is a pure function of fact progress plus one remembered best tier.** The tiers are: 0 an empty socket, 1 a shard of light (seen), 2 stone (learned, level 2 or more), 3 iron (box 2 or more), 4 gold (box 4 or more). `bestTier` per fact never goes down. Fact blocks cannot be bought, traded, dropped or crafted from materials.
- **Box advances are on time only** (the unchanged Leitner rule), so drilling one fact on one day cannot reach iron or gold. Recovery (the golden apple) records no mastery and never changes a cell.
- **Cracks.** A cell whose `bestTier` is stone or more and whose fact is now below level 2 keeps its colour, shows a crack and dims. Two correct answers outside recovery repair it. A crack is a repair job and never a loss. A cracked fact also enters the night like any miss.
- **The cells.** Row 1 and column 1 (19 cells) are a free foundation, given on the first visit, and row 1 counts as crafted (endowed progress). The remaining cells are 36 facts for 2 to 9, 8 anchors for ×10 and `f-10x10`: 45 fact items behind 81 practised cells. **Mirror twins:** one fact fills both of its cells, and the twin flies across the diagonal a beat later.
- **Rows.** A row 2 to 10 is ready to craft when its 10 cells are at stone or more and none is cracked. Crafting is a **skip-counting row with 3 blanks** (`table` game, form `row`): the 3 weakest facts, untimed, hearts not at stake, each blank recorded as a normal practice of its fact. Pass at 2 of 3. After a failed challenge the child may retry once at once; after two fails the row waits until the next finished mining round ("השורה מחכה לסיבוב הבא"). `rowFails` is saved, so the wait survives a reload, and `onMathRoundDone` resets it.
- **The full table.** When rows 1 to 10 are crafted, a last `window` challenge (4 blanks, pass at 3) turns the frame into the wall, lit at night. When every fact reaches gold, a beacon beam rises from it.
- **Rewards.** A row: +1 emerald and the row's 10 number lamps (placeable light blocks). The first row gives `table-first-row`. The full table gives `table-complete`, the skin `table-master` and +3 emeralds. All gold gives `table-gold`. Total about 12 emeralds over a month, under the 2 a day budget of ADR-0050.
- **Rides.** Tapping a row header starts a row ride: 6 facts of that row, untimed, hearts not at stake, normal mastery. **Material drops only on the first 3 rides each local day** (`ridesToday` and `rideDay` are saved); later rides give table progress only (amended by ADR-0059: a capped ride still pays one stone).
- **Where it matters.** From 3 crafted rows, the boss warm-up grows from 2 facts to 3 (sparks only absorb heart loss, never a miss for the win rule). The mining round's fact slot prefers the closest unfinished row as a tie-break, never instead of a due fact. The goal chip order is: a row ready to craft, then a cracked block, then the closest row.
- **The screen.** An 11 × 11 grid of 28 px cells inside 360 px, left to right like the printed table. It opens from the frame, the goal chip and a HUD shortcut. New blocks fly in when the screen opens (80 ms apart, at most 2 seconds). The parents' screen has a "show the child's view" button that opens it read-only (`math-table?readOnly=1`).
- **Migration.** `bestTier` is lifted from existing progress by the first `syncBestTiers`, and `shownTier` stays behind, so a child who already knows facts sees a half-full table and the "welcome back" fly-in (ADR-0055).

## Consequences

- The only way to fill the table is to know the facts, and the only way to make it glow is to still know them days later. The pacing simulation guards the target: an average child reaches a full stone table in at most 35 days of one session a day, and gold takes at least 21 days.
- The parents' heat map and the child's table are the same data.
- The table needs `f-10x10`, the `table` math game, the frame in the world (`src/world/table-frame.ts`), new sounds and the number-lamp block.
- Tests pinned by the plan: `tests/unit/core/fact-table.test.ts` (tiers, cracks, readiness, retry gate, ride cap, the 81 + 19 cells, the window), `tests/unit/core/table-pacing.test.ts` and `tests/e2e/math-table.spec.ts` (the whole crafting path with real taps).
