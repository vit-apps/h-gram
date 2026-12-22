# ADR-0047: The fuse: adaptive timers on bosses and fast night creatures, both islands

- **Status:** Accepted
- **Date:** 2026-12-21
- **Decided by:** USER for the idea and its scope ("make it time bound, start generously first": every boss on both islands, and some night creatures). CALL (lead) for the parent switch, default on. CALL (game designer, from `design/specs/math-island-gameplay.md` section 4, built in `src/core/timer.ts`) for every number and rule below. The user's decision includes the one intended change to the word island: word bosses become timed.

## Context

The user wants speed to matter for some encounters, to start generous, and to tighten as the child improves. A timer can also frighten a child who struggles, which the game has avoided so far (ADR-0008, ADR-0030). The timer must be fair to a 7 to 10 year old, honest about how fast the child really is, and easy for a parent to turn off.

## Options considered

How it looks:

- A numeric countdown. Rejected: numbers turn a game into a test and invite panic.
- A burning fuse (or torch) next to the exercise, with no number. Chosen.

Where it applies:

- Every exercise. Rejected: mining and recovery are where the child learns, and they must stay calm.
- Boss fights on both islands and some night creatures (a visibly different "fast" creature, about one in three). Chosen [USER].

How long:

- A fixed limit per exercise type. Rejected: a fixed limit is either too easy for a fast child or a wall for a slow one.
- A generous start that shrinks slowly toward the child's own median, with a floor. Chosen [USER: start generously].

What a timeout costs:

- Something extra (a lost drop, a reset streak). Rejected.
- Exactly a regular mistake. Chosen [USER].

## Decision

Which encounters are timed:

- Every boss exercise on both islands, and the math boss warm-ups (context `warmup`: timed, hearts not at stake, mastery recorded).
- Fast night creatures on both islands.
- Not timed: mining rounds, ore rounds and the minecart ride, events, recovery (the golden apple), quests, crafting.
- With `settings.timers === false` nothing is timed anywhere: no fuse, no timeouts, and fast creatures look and behave like normal ones. The default is on.

Fast creatures (`pickFastMobs`, deterministic):

- `hash(itemId + nightDay) mod 3 = 0` makes a creature fast.
- Never on an island's first-ever night, so the child meets creatures before the fuse.
- Never an item at level 0 (word: missing-letter or find-mob; math: guided or fact-choose). A timer on something not yet understood measures fear.
- At most 2 per night. If a night has 3 or more creatures and none qualified, the highest-level one becomes fast.
- The choice is stored in `night.fast` at `startNight`, so it is stable across reloads and level changes.
- A fast creature has a lit fuse on its head, an orange glow, a quicker bob, approaches at 0.5 blocks per second instead of 0.35, carries a small fuse icon in the night list, a Hebrew name ending in "זריז" and drops one extra common stack when defeated: risk earns reward.

The limit:

- Per timer key (the exercise type for words; `fact`, `vertical-add`, `vertical-sub`, `vertical-mul`, `frac-compare`, `frac-add` for math), `limit = clamp(factor × base, floor, initial)`. `initial = max(minInitial, 3 × expected)`, which is also the cap.
- Examples: the minimum initial limit is 40 s for a word exercise, 20 s for a fact, 45 s for a vertical exercise (about 108 s for a 5-digit subtraction with four borrows), 25 s for fraction comparison, 45 s for fraction addition (69 s when the answer is a mixed number). Floors: 10 to 40 s for words by type, 6 s for a fact, 20 s for vertical add and subtract, 30 s for multiplication, 8 s for comparison, 15 s for fraction addition.
- Keys with a floor of 10 s or less get a 2 s comfort margin once adapted, so the fuse feels like excitement and not a race the child barely wins.

Adaptation (`TimerState {factor, ratios, timeoutsInRow}` per key, shared across islands because it is the child's speed):

- `factor` starts at 3.0.
- Every correct answer of that key in any context except recovery adds `ratio = min(3, timeMs / base)`, timed or not, and the last 9 are kept. Untimed mining gives the most honest data.
- After each correct timed answer, once there are 5 samples: `factor = min(3, max(target, factor × 0.95))`, where `target = max(1, 1.5 × median ratio)`. Going from 3.0 to 1.5 takes about 14 timed successes.
- A timeout relaxes it: `factor × 1.3`, and two timeouts in a row on one key reset it to 3.0. A wrong answer in a timed fight relaxes it by `× 1.1`, because a mistake under time pressure often is time pressure. A correct timed answer resets the timeout streak.
- The new limit applies from the next exercise. The fuse never shrinks during one.

Fairness rules for the UI:

- The fuse starts after the first speech playback ends (hear types), and pauses during a replay, while the page is hidden, and during the 0.6 s shake after a wrong digit. Help does not pause it.
- A timeout is exactly a regular mistake: the fuse pops softly, the correct answer is shown, one heart is lost (a shield or a spark applies), the item goes to the pending misses (or the creature stays), and mastery records a wrong answer with `timeMs = limit`. Nothing else is taken away.
- The parents' switch is in the settings. Adaptation keeps collecting samples while it is off, so turning it back on starts from a fitting limit.

## Consequences

- Word bosses on the word island become timed, which is a deliberate change to existing behaviour; the whole existing test suite is the regression gate.
- Speed matters on bosses and fast creatures, where the child is already excited, and never in the places where the child is learning.
- The limit follows the child, so a strong child is challenged and a slow one is not punished. A hard day (two timeouts) resets generosity.
- The fuse logic is pure and takes times as numbers; the UI fuse reads only `ctx.clock` (ADR-0048).
- The parents' guide explains the fuse and the switch (ADR-0052).
- Timed encounters add a failure mode not present before. If the real-phone test shows children frightened by it, the switch, the 3.0 start and the 0.95 shrink rate are the knobs, in `game-rules-tuning.md`.
