# ADR-0051: Math biomes: the fork after the third boss, boss rules and the Hebrew names

- **Status:** Accepted. The fork refines a lead call; it is also open question 2 for the user in the plan (the default, "yes", is what is built), and the user can override it.
- **Date:** 2026-12-21
- **Decided by:** CALL (game designer, refining the lead's call "beating a boss opens the next biome") for the fork and the boss rules. CALL (Hebrew expert) for the Hebrew names. The ladders per biome are the math expert's (`design/specs/math-ladders.md`, section 8).

## Context

The design says each math biome has a boss whose fight mixes that biome's skills, and that beating it opens the next biome. The word island is a straight line of six biomes. On the math island the skills are not a single ladder: multiplication of 2-digit by 2-digit numbers is a wall for some children, while same-denominator fractions and picture comparison do not depend on it, and they are the most visual and gentlest games on the island. A child stuck on `mul.3` would never see fractions on a straight line.

## Options considered

- A straight line of five biomes. Rejected: it can hide the kindest game behind the hardest one.
- Free choice of any biome from the start. Rejected: the bosses give the island its structure, and skills have a sensible order.
- A line of three biomes and then a fork: the third boss opens both multiplication and fractions. Chosen.
- Gating the early bosses on the multiplication facts. Rejected: at about one fact per round, 70 percent of the first fact group would take about 70 rounds. Facts are meant to be sporadic, not a wall.

## Decision

Biomes (the math expert's catalog, `src/math/catalog.ts`; the Hebrew names are final and live in `src/i18n/math/common.ts`):

| Biome | Name | Levels | Facts opened | Boss |
|---|---|---|---|---|
| `quarry` | מחצבת הספרות | add.1 to add.4 | group A (×2, ×5, ×10) | גולם הספרות |
| `canyon` | מכתש החיסור | sub.1, sub.2, sub.3, add.5, sub.4 | group B (×3, ×4) | העורב החטפן |
| `valley` | עמק הקרונות | add.6, sub.5, sub.6 | group C (6 to 9) | קטר הרעם |
| `towers` | הרי המגדלים | mul.1 to mul.4 | review of all | שומר המגדל |
| `wells` | אחו הבארות | cmp.1, fadd.1, cmp.2, fadd.2, cmp.3, cmp.4, fadd.3 | review of all | רוח הבאר |

- `quarry` is open from the first day. Its boss opens `canyon`, the canyon boss opens `valley`, and the **valley boss opens both `towers` and `wells`**. `current` moves to `towers`, and the map shows two branches. After a fork boss, `current` moves to the other open, unbeaten fork, so there is always a live boss target until both are beaten. Beating both gives the achievement `math-all-biomes`.
- In canyon, `add.5` sits before `sub.4`, so the child gets a break from subtraction and the hardest new idea (the borrow across a zero) comes last. In wells the two fraction games are interleaved, because `cmp.1` teaches exactly the parts that `fadd.1` adds.
- Fact groups: A is open from the start. B opens when canyon unlocks or when 70 percent of A is learned, whichever comes first. C opens when valley unlocks or when 70 percent of A and B is learned.
- A boss is ready when every level of the biome is learned (level 2 or more) with at least 2 correct answers (one lucky fast-tracked exercise is not enough), there are no creatures waiting **on this island**, hearts are at least 3 and the boss is not beaten. In valley only, at least 6 of the 10 group-C facts must be learned: valley is the facts biome. The word island's waiting creatures do not block a math boss.
- The fight: 2 warm-up facts, then 6 exercises from easy to hard, at least `plain` (never `guided`, and `fact-type` or harder for facts), and **4 of 6 win**, as on the word island. Warm-ups run as a minecart charge-up, are timed, and do not put hearts at stake. Each correct warm-up gives a spark, which absorbs the heart loss of one fight mistake (the mistake still counts as a miss for the win rule). A loss keeps everything earned, and the boss can be retried at once with at least 3 hearts.
- The first win gives the biome's skin (`digit-miner`, `canyon-ranger`, `rail-rider`, `tower-builder`, `well-keeper`), 2 emeralds and a golden apple. A second call pays nothing.
- Hebrew names. The Hebrew expert changed three working names of the game designer:
  - "קניון החיסור" became **מכתש החיסור**. קניון is read first as a shopping mall, and layered rock bands are a מכתש (as in מכתש רמון).
  - "עורב ההשאלה" became **העורב החטפן**. השאלה is not the school term for borrowing (it is המרה); the crow still snatches a digit from the column.
  - "שומר הצריח" became **שומר המגדל**.
  The final names for islands, biomes, bosses, skins, blocks and terms are in `src/i18n/math/common.ts`.

## Consequences

- A child stuck on 2-digit multiplication can still reach fractions. The fork also gives the child a choice.
- The map has to draw a path with a fork, and the goal chip has to know the current boss target.
- Bosses are the most exciting moment, so facts appear there as warm-ups without deciding the fight.
- The boss mix per biome is pinned in `core/math-progression.ts` and `game-rules-tuning.md`. A change to the number of levels per skill only changes which level fills a slot.
- The pacing simulation (`math-pacing.test.ts`) guards the time to the first math boss, with the limits the gameplay spec asked for: strong at most 6 rounds, average at most 12, struggling at most 25.
