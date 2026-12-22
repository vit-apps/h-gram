# ADR-0046: The math item model: level items, fact items, generated exercises

- **Status:** Accepted
- **Date:** 2026-12-21
- **Decided by:** CALL (lead and game designer for the model; the math expert, a new Opus agent per the approved design, for the ladders and the standard Hebrew terms). The ladder tables are `design/specs/math-ladders.md`; the rules are `design/specs/math-island-gameplay.md` section 0.

## Context

Word items are a bank: each word has its own mastery, box and ladder. Math exercises are generated from a seeded random generator, so there is nothing to bank, but the existing machinery (Leitner boxes, the fast-track, night creatures, recovery, the parents' progress) must work on them without a second mastery system. The user asked for the multiplication facts to be practised sporadically with a per-fact schedule, and for exercises to be correct and level-appropriate. The math expert's ladder file did not exist when the plan was written, so the contracts also had to survive a different number of levels.

## Options considered

- Store every generated exercise as an item. Rejected: unbounded, and nothing to schedule.
- Track mastery per skill only, one box for "addition". Rejected: no per-fact schedule (the user's explicit request), and a child who knows 2-digit addition would be repeated at a level that is too easy or too hard.
- Mastery per exercise level for the vertical and fraction skills, and per fact for multiplication. Chosen.
- A closed union of level ids in the contract. Rejected: it would change the contract whenever the ladder changed. A template-literal type keeps the contract stable.

## Decision

Items:

- A **level item** is one skill level, for example `m-add.3`. About 25 of them. Kind `math-level`. Skills: `add`, `sub`, `mul`, `cmp` (fraction comparison), `fadd` (same-denominator addition). `MathLevelId` is `${MathSkill}.${number}`, so the ladder sizes live in `src/math/ladders.ts` and not in the contract.
- A **fact item** is one multiplication fact, for example `f-3x7`. a×b and b×a are one item, the smaller factor first. There are 36 facts from 2 to 9, plus 8 anchors `f-10x2` to `f-10x9`: 44 in all. Kind `math-fact`. Groups: A is every fact with a 2 or a 5 plus the anchors (23), B is facts with a 3 or 4 not in A (11), C is facts with both factors from 6 to 9 (10).
- Both kinds are ordinary `ItemProgress` records in the shared `progress`, with the same Leitner rules. Ids never collide with word ids (`w-`, `s-`, `p-` versus `m-`, `f-`).
- Both use a three-step ladder, so `LEARNED_LEVEL = 2`, `LEVEL_UP_STREAK = 2` and `DROP_FROM_LEVEL = 2` work unchanged. Level items: `guided`, `plain`, `solo`. Facts: `fact-choose` (3 big tiles), `fact-type` (the keypad), `fact-missing` (a factor is hidden). A level item needs 4 correct answers to be learned, or 1 with the fast-track.
- The step is help, not content: the same kind of exercise is shown at all three steps and only the help and highlights change. The one exception is `sub.4` at `guided`, which avoids the zero so the child meets the double borrow before the borrow across a zero.

Exercises:

- An exercise is a pure function of `(itemId, step, seed, variant)`, so a night creature reloads to the same exercise (`seed = hashSeed(itemId + nightDay)`). The random generator is seeded from the item and the seed but not the step, so the same seed at a lower step gives the same numbers: a gentle second chance on a copy.
- Generators are constructive (they build the exercise digit by digit to satisfy the level) and are property-tested over at least 2,000 seeds per level and step against an independent oracle (BigInt or string-digit arithmetic, cross-multiplication for fractions). The oracle never calls the code under test. After 60 invalid draws a generator throws, and the tests show it never does.
- The core never imports `src/math`: catalogs (`MathCatalog`) and refs (`MathExerciseRef`) are passed in.
- `variant: 'recovery'` is the golden-apple form: one level easier at `guided`. A fact comes back as `fact-choose`. The item id stays the missed item, so mastery and stats stay keyed by what the child missed.
- `night.fast` is stored (ADR-0047), so a creature stays fast across reloads and level changes.

Rules around the model:

- A vertical exercise is a miss when it ends with more than one wrong digit, when the same cell is wrong twice (the digit is then revealed), or on a timeout. A heart is lost at most once per exercise, never per digit, so a long exercise cannot empty the heart bar and teach fear of long exercises.
- A right value in the wrong form (11/8 where a mixed number is asked) is a nudge and uses no try, like the final-letter nudge on the word island. Reducing a fraction (צמצום) is not a phase-1 goal, so 6/8 and 3/4 are both correct.
- The fast-track for level items is a first-attempt correct answer with no wrong digit, no help and `timeMs` under 0.6 times the expected time of that exercise: +2 levels. The word island's fixed 8 seconds is meaningless for a 40-second vertical exercise. For facts it is a correct first attempt in under 3 seconds. Help used: the answer is correct, but no fast-track and no box advance.
- Standard Hebrew terms (the math expert and the Hebrew expert, `src/i18n/math/common.ts`): מחובר, סכום, מחוסר, מחסר, הפרש, גורם, מכפלה, מכפלה חלקית, מונה, מכנה, מספר מעורב, שלם. Carry and borrow are both **המרה**, as in the current curriculum; the older "פריטה" and "שארית" are not used. A spaced expression such as "403 − 158" is never put inside an RTL string, because it renders reversed: the math is drawn in a left-to-right row.
- The ladders start below grade: `add.1` and `sub.1` are 2-digit with no regrouping, and they climb to 100,000, a 3-digit by 2-digit product, fraction comparison with related denominators and same-denominator addition that passes 1.

## Consequences

- One mastery system and one parent progress model cover both islands. The scheduler, nights, recovery and the parents' progress did not need a math twin.
- Facts are the one place where the schedule is per exercise, which is what the user asked for; level items keep the library small and the schedule meaningful.
- Because exercises are generated, a school list cannot be typed in (ADR-0052), and the correctness of every generator is the most important thing to test.
- Changing the number of levels in a skill needs no contract change. The boss mix and the goal chip read the biome's level list from the catalog.
