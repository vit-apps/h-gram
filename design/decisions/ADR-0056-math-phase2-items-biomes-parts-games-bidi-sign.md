# ADR-0056: Math phase 2: school-level items, four new biomes, parts-based games and the mirrored-sign rule

- **Status:** Accepted. Open questions 1 (the 200,000 cap) and 2 (geometry from day one) of the plan went to the user; the defaults below are what is built, and the user can override them.
- **Date:** 2026-12-23
- **Decided by:** USER (the request: the math is "too easy", use the school worksheets in `input/`, and a special block of multiplication-table parts) + CALL (lead, in the plan's reconciliation table; math expert for the ladders and checkers; game designer for the biomes and rules)

## Context

The user finds the phase-1 math island too easy. The school worksheets in `input/` (the December test prep, the fractions booklet, two area and perimeter sheets, three diagonals sheets) set the real 4th-grade bar. That is the top of every phase-1 ladder and more: sums above 100,000, an estimate before multiplying, parentheses, multi-step word problems, fraction subtraction and conversion, and a whole geometry unit.

The two math specs (`design/specs/math-phase2-pedagogy.md` by the math expert and `design/specs/math-phase2-gameplay.md` by the game designer) were written in parallel and disagreed on ids, on where skills live and on unlock rules. The plan (`design/plans/2026-12-23-math2-spelling-advanced-plan.md`, section 0) resolved 20 conflicts. This record keeps the ones that shape the contracts.

## Options considered

- **Level ids.** The gameplay names (`ap`, `dg`, `rnd`, `wp`, `fconv`) or the pedagogy names (`rect`, `poly`, `round`, `word`, `fmix`). The math expert owns the ladders, so the pedagogy names win.
- **Where the new fractions live.** Appended to `wells` (7 levels already, so 11 more would make a 6-exercise boss meaningless), or a new biome. A new biome wins.
- **How the four geometry, rounding and story games share code.** Four separate answer shapes, or one. One shared shape wins, so four generator tasks and four UI tasks need nothing but the contract.
- **How a division fact is added.** A new `FACT_LADDER` step, or a form of the existing step. A form wins, because a saved fact level is an index into `FACT_LADDER`.
- **Unlock of the temple.** The wells boss, the valley boss plus 7 days, or the valley boss. The valley boss wins: diagonals need no arithmetic, and the 7-day back door would need a timestamp in the save for little gain.
- **Deferring.** `punctuate`, the "build to order" drag (`ap.6`), `rect.9`, `poly.10`, `fsub.3` and `cmp.9` would add new input kinds (a drag, punctuation keys) and are all marked optional in the specs. They go to phase 2b.

## Decision

- **Append only.** Level ids, their params and their `order` never change. New levels go at the end of a biome or into a new biome. Saved ladder levels keep their meaning, so no ladder gets a new step. `BLOCK_IDS` grows at bytes 45 to 50 only.
- **Seven new skills:** `fsub`, `fmix`, `round`, `rect`, `poly`, `ops`, `word`. **Seven new games:** `order`, `table`, `rect`, `poly`, `ops`, `round`, `word`. Each game file exports its own host texts (`MathGameMeta`), so the shared overlay is not touched by seven UI tasks.
- **Extended phase-1 specs** with optional fields only: missing digits in the column (`blanks`, `plainSign`), the division form of a fact (`form: 'divide'` at the existing `fact-missing` step, chosen from the seed), the estimate step of the tower, the sign form and the half line of the comparison, and for the well a draining or converting operand (`op: '-'` and `'convert'`), a mixed first operand and picture fields. Phase-1 generators and specs are unchanged.
- **The 200,000 cap** is lifted for `add.7` and `sub.7` only (the December test has 94,637 + 59,286 and 130,097 − 48,539). Open question 1; default yes.
- **Biomes and the map.** Four new biomes, with the Hebrew names of the Hebrew expert (`src/i18n/math/common.ts`):

| Biome | Hebrew name | Opened by | Levels |
|---|---|---|---|
| `falls` | מפלי השברים | the wells boss | `fadd.4, fsub.1, cmp.5, fmix.1, fadd.5, fsub.2, cmp.6, fmix.2, fadd.6, cmp.7, cmp.8` |
| `farm` | חוות הגדרות | the towers boss | `rect.1` to `rect.8` |
| `temple` | היכל הגבישים | the valley boss | `poly.1` to `poly.9` |
| `village` | כפר הסיפורים | `requires: ['farm', 'temple']` (all of) | `ops.1, word.1, ops.2, word.2, ops.3, word.3, ops.4, word.4, ops.5, word.5, word.6` |

  Existing biomes gain levels at their end: valley `add.7, sub.7, add.8, sub.8`; towers `mul.5, round.1, round.2, round.3, mul.6, round.4`. Rounding is in towers because the estimate links `round.4` to `mul.6`. The valley boss opens towers, wells and the temple. Open question 2: the farm opens with the towers boss, not from day one (area is multiplication), and the jump challenge (ADR-0058) lets a strong child get there in one session. The temple's working name "מקדש הקרניים" became "היכל הגבישים", because מקדש calls up the Temple and קרניים reads first as horns.
- **`MathBiomeDef.requires`** is the "all of" rule. A biome with `requires` is in no `unlocks` list, and `winMathBoss` checks it after every win. The exported `reconcileUnlocks(state, cat)` runs on load, so a v2 save with valley, wells and towers beaten gets the temple, the falls and the farm. Nothing beaten is lost.
- **Bosses:** נחש הערפל (falls), השור המשתולל (farm), אורגת הקורים (temple, feminine) and הסוחר הערמומי (village). Each is friendly and ends calm or exposed, never hurt. Each biome has 6 fight slots, easy to hard; the village round is 3 level slots and 1 fact, because a story takes minutes.
- **Parts-based games.** `rect`, `poly`, `round` and `word` share one answer shape: `MathPart[]` (kinds `number`, `tile`, `vertex-set`, `vertex-pair`, `side-pair`, `shape`) answered as `PartValue[]`, and one live check, `ctx.math.checkPart`. `MathOutcome.partResults` has one boolean per part. A value that is right but in a wrong form is a nudge that uses no try (`want-unit`, `want-proper`, `want-precise`).
- **A right value is never marked wrong.** `2 × (a + b)` as a perimeter; `1 3/9` and `1 1/3`; מלבן for a square (a nudge); any valid order of operations in step mode; any valid hexagon split; the right number with a wrong or missing unit, or the reverse. Every generator rejects "coincidence" items, where a misconception's value equals the answer, measured over at least 2,000 seeds per level.
- **The mirrored-sign rule.** `<` and `>` are mirrored characters: in a right-to-left run `5/8 < 5/6` would be drawn as if it read `5/8 > 5/6`. Every math row is an isolated left-to-right run (`dir="ltr"` with `unicode-bidi: isolate`), and an end-to-end test reads the rendered glyph order and the bounding boxes (`tests/e2e/math-p2-compare.spec.ts`). The same rule keeps spaced number expressions out of every Hebrew string, including the guide.
- **The fact `f-10x10`** joins group A (the catalog then has 45 fact items), so the table can be completed (ADR-0057).
- **The estimate** of `mul.6` is a check, not a grade: a wrong estimate is never a miss.

## Consequences

- The ladders and the catalog grow by 49 levels (4 in valley, 6 in towers and 39 in the four new biomes), with 12 skills and 9 biomes. A generator that emits a coincidence item, or marks a right value wrong, fails the property suite of its skill.
- The map shows a fork that rejoins: towers to farm, wells to falls, and the temple, with the village behind the farm and the temple.
- The timers, drops and XP gain rows for the new skills (word problems give more common drops and XP). Story problems are never timed in a fast night creature.
- Parents cannot add math lists (ADR-0052 still holds); the guide explains the new skills and what "too easy" turned into.
- Phase 2b (`punctuate`, build-to-order, the extra levels above) stays open and needs its own ADR.
