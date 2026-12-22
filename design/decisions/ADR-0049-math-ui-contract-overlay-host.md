# ADR-0049: The math UI contract: one overlay host and five plug-in games

- **Status:** Accepted
- **Date:** 2026-12-21
- **Decided by:** CALL (lead). The five games and their names were approved by the user in the design (`design/specs/2026-12-21-math-island-design.md`, section 4).

## Context

There are five math games: מכרה העמודות (vertical addition and subtraction), מסילת הקרונות (multiplication facts), בניית המגדל (vertical multiplication), מי גדול יותר? (comparing fractions) and מילוי הבאר (adding fractions with the same denominator). They share a great deal (hearts, progress, the fuse, the keypad, the payoff, the feedback after a miss) and differ in the picture and the input. They have to be built in parallel by several developers without editing the same files, and each one has to be testable through real taps, not only through hooks. The Hebrew interface is right to left, while math in a notebook is left to right.

## Options considered

- Each game as its own screen with its own chrome. Rejected: five copies of the fuse, hearts and feedback, and five chances to break a rule such as "a heart is lost at most once per exercise".
- One generic widget for all five games. Rejected: the games are different interactions (a column of digits, a tile choice, a bar tap, a well).
- One host (`runMath`) that owns the chrome and one small plug-in contract per game. Chosen.

## Decision

- `AppCtx.runMath(spec, opts)` opens one math exercise in the math overlay host and resolves a `MathOutcome`. The host owns the top bar, the foe, the instruction, the stage, the shared digit keypad, the fuse, the payoff and the feedback after a miss. It is separate from the word exercise overlay, so the word flows are untouched.
- Each game is a `MathGameFactory<G>` that renders only into `env.stage` and talks to the host through `MathGameEnv` (`keypad`, `entry`, `nudge`, `helpOpened`, `finish`) and `MathGameUi` (`onKey`, `autoAnswer`, `solution`, `wrongTap`, `dispose`). The host plays the sound, shakes the cell, pauses the fuse for 600 ms on a wrong entry and counts wrong entries.
- Rules held in the host: a heart is lost at most once per exercise, when it ends as a miss; a timeout is exactly a regular miss; a nudge uses no try and costs nothing; the fuse pauses on a wrong entry and while the page is hidden, and never for help; the game never sees a key or tap after the exercise ended.
- Input is only the in-game digit keypad (`0` to `9`, backspace, confirm) and big tap tiles. There is no focusable `<input>` in any exercise, as in ADR-0010. The keypad's test ids are `mkey-0` to `mkey-9`, `mkey-back` and `mkey-ok`.
- Notation: numbers, columns, fractions and the compare row are laid out left to right (`dir="ltr"` on the math row containers only), inside the RTL interface. Digits use the clear font at 40 px or more (ADR-0009). The signs `× − + = /` and the fraction bar are allowed. Latin letters are still forbidden everywhere, including `aria-label`.
- In the compare game, `left` and `right` mean the visual sides of the left-to-right row, so tests and the screen agree.
- In the well game the child fills both the numerator and the denominator (and the whole number for a mixed number), so the misconception "added the denominators" can show and be named. The math expert may change `fields` if a level needs it.
- The test bridge: `MathGameUi.solution()` returns the taps that solve the exercise from its current state, and `wrongTap()` one wrong tap. The hooks `mathTaps()` and `mathWrongTap()` expose them, so each game is tested both through hooks (`answerCurrent`) and through real `page.tap` calls.
- Process, so five developers can work in one wave:
  - the contracts (`MathGameFactory` and friends in `src/ui/screens/math/game-api.ts`) and a signature stub of every new module land first, with temporary values marked `PLACEHOLDER(math)`; a guard test (`tests/unit/app/no-placeholders.test.ts`) fails while any marker remains and is enabled in the last wave
  - each game has its own file pair (`<game>.ts` and `<game>.css`) and its own strings file under `src/i18n/math/`, so nobody edits `he-game.ts` or `styles.css`; `he-game.ts` re-exports the folder once
  - the math flows use their own screen ids (`math-mining`, `math-boss`, `math-ride`, `math-order`, `parent-math`), so the word screens' flows are not edited

## Consequences

- A new math skill in phase 2 is a new generator, a new game factory and a catalog entry, not a redesign.
- Every game inherits the same fairness rules, the same fuse and the same accessibility without repeating them.
- The math rows are left to right inside a right-to-left screen, which needs care for any text next to them: a spaced expression is never placed inside a Hebrew string (ADR-0046).
- The shared keypad means one touch layout to tune for 360×640. The largest layouts (a 3-digit by 2-digit tower, a 5-digit subtraction with borrow blocks and the mixed-number well) are tested with the keypad visible and no scroll.
- A game that violates the contract is caught by the host's tests and the real-tap e2e specs, not by luck.
