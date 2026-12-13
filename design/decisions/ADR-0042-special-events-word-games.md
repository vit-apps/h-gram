# ADR-0042: Special events and word games (treasure map, secret lock, wandering trader)

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** USER for the request itself (point 3 of the improve request: create more creative exercises like crosswords, Wordle and similar games, maybe some of them as special events); CALL (lead, with game designer, screens developer, phone features developer, Hebrew expert, block artist, sound designer and 3D world developer) for each design decision below. The contract changes at the end were pre-approved by the lead for events, except the `SfxName` additions and the hint on the hear specs (ADR-0041), which need the user's sign-off here.

## Context

The loop in the screenshots is the same every day: mine, craft, boss. The user asked for more creative exercises, with some as special events.

Fun first. A 9-year-old who likes block games wants surprises, chests and "one more try" puzzles. Wordle-style games and word wheels are puzzles children already know. A crossword fits the block-world story as a treasure map. Flipping colour tiles and finding hidden words are quick, strong rewards.

Learning second. All three games make the child produce spelling, not just recognize it:

- Crossword: writing from meaning (the hints are the clues).
- Secret word: letter-by-letter feedback on the confusable letters (ט/ת, כ/ק, א/ע show up as grey or yellow tiles).
- Word wheel: letter order and matres lectionis.

They reuse words the child has already met, so they work as spaced review that the child sees as play.

## Options considered

Games:

- Word search. Dropped: it trains visual scanning, not spelling, and a Hebrew letter grid is hard to read at 360 px.
- Matching and memory pairs. Not built: recognition only, no spelling production.
- Crossword, Wordle-style secret word, word wheel. Chosen.

Scheduling:

- Events always on the world screen. Rejected: they would compete with mining, the core learning loop.
- One daily event gated behind the first full mining round, plus a guaranteed map after each boss win. Chosen.
- A new event whenever the child wants one. Rejected: no reason to come back tomorrow, and unlimited play would drain the reward economy.

Hearts:

- Lose a heart per wrong guess in an event. Rejected: it makes a gift feel like a trap, and the puzzles already have several tries.
- Hearts never at stake. Chosen.

Event words:

- Any bank word. Rejected: a word the child has never answered would be a blind test inside a bonus.
- Words answered correctly at least once, weighted toward weaker and overdue ones. Chosen.

Final letters:

- Let a crossing cell hold any letter. Rejected: a final letter at the end of one word is a regular letter in the middle of the other, so the cell has no single exact form.
- Never put a crossing on a letter that has a final form at the end of either word. Chosen for the crossword.

Secret word dictionary:

- Reject guesses that are not real words. Rejected: the offline bank is small and would refuse real words the child knows.
- Accept any full-length Hebrew guess. Chosen.

## Decision

Games (all in the block-world fiction, all with the hints as clues):

- **מפת אוצר** (treasure map, a Hebrew mini-crossword): 3 to 5 words on a grid of at most 7×7, cells at least 40 px at 360 px width. Clue lists are headed "מאוזן" (across, read right to left) and "מאונך" (down, top to bottom), each clue with its number in digits. The child writes each word on the in-game keyboard. Across entries start at the rightmost cell. Every entry crosses at least one other, and no parallel words touch.
- **המנעול הסודי** (the secret lock, a Wordle-style game on a treasure chest): a 4-letter word (5 once 4-letter words run out), 6 tries, the clue shown from the start. Green, yellow and grey tiles flip one by one, and the keyboard keys are coloured.
- **הסוחר הנודד** (the wandering trader, a word wheel): the trader spills 4 to 6 letter tiles, and the child builds 3 to 5 hidden bank words, shown as slots with their clues, by tapping tiles.

Scheduling:

- One daily event per local day, rotating by day number: secret word, then word wheel, then crossword. It appears on the world screen only after the first full mining round of the day (today's non-recovery exercises reach the round size), so mining stays the core loop and the event feels like a gift. A daily offer expires at midnight.
- Every boss win drops a bonus treasure map (crossword) that never expires.
- Events are hidden while night or rest is active (hearts = 0), and then wait in a pending list of at most 2. They never appear in the middle of a round.
- The event is offered after the summary of the first round (mining screen) and the map after `winBoss` (boss screen). Both are called by the UI, and the core stays pure.

Hearts:

- Hearts are never at stake in events. Finishing always opens a chest.

Mastery mapping:

- A word solved without help counts as a correct answer through the same code as `recordExercise` (XP, mastery, Leitner box, heart regeneration, streak), via one shared internal helper in `progression.ts`. `recordEventWord` is the entry point.
- A word that needed reveal or help, or an unsolved secret word, counts as a miss: mastery down, Leitner rules, and the word is added to `pendingMisses`, so it returns as a mob at night.
- A secret word solved in guesses 4 to 6 counts as practice (stats and streak only, like recovery). Solved in 1 to 3 counts as correct.
- Never a fast-track.
- In the word wheel, a built word that matches no target (or a target already found) answers with a friendly toast and is never recorded as a miss. The child may have built a real Hebrew word the bank does not hold, and calling it wrong would be unfair and untrue. A target found without help is correct. A target revealed with the "עזרה" button is a miss.
- In the crossword, revealing an entry (offered after 2 wrong checks, with the button "לגלות את המילה") is a miss, and the event can still finish. The bare imperative "גלו" is avoided because it can read as גָּלוּ ("were exiled").

Word eligibility:

- Event words come from words the child has already answered correctly at least once. They are single words of 3 to 6 Hebrew letters (no space, geresh, gershayim or maqaf), have a hint, come from an unlocked biome or an active parent list, are not tonight's mobs, and are not in `NO_PUZZLE`. They are de-duplicated by text. Weaker words (lower level, overdue) are weighted first, so events are fun review. The minimum pool is 12 words.
- Crossword and secret word additionally use only items with no variants, because a grid cell or a tile row checks one exact spelling. Marking a valid academy variant (for example אימא for אמא) wrong would teach a falsehood. The word wheel may use items with variants and accepts any variant that fits the tiles.
- `NO_PUZZLE` is exported by `src/content/puzzle-exclusions.ts`. It lists items with variants, every prefix-tagged item (לבית, לחנות and similar, computed from the PR tag so new prefix words are covered), and any word whose hint cannot stand alone as a clue or that has the same text as another item. Prefixed forms answer a question rather than name a thing, so they make confusing answers.
- The UI passes `NO_PUZZLE` to the core pool and build functions as a parameter. Core never imports content, which keeps the layering rule in CLAUDE.md.

Final-letter rules per game:

- Crossword: a crossing cell is never a letter that has a final form at the end of either word. Every cell therefore has one exact form, and checking is exact. Final letters stay a trained skill.
- Secret word: letters are scored by regular form for green, yellow and grey, but a solve needs the exact final form. A guess with the same letters by regular form but a regular letter at the end, or a final letter in the middle, gets a gentle nudge and does not use up a try. The nudge strings are "כמעט! בסוף המילה כותבים אות סופית" and "אות סופית באה רק בסוף המילה".
- Word wheel: the tiles show regular forms, shuffled, and the last letter of a built word is finalized automatically. Tiles are shared across words, and a final tile could not be reused in the middle of a word.
- The keyboard colours a final letter's base key too (`keyboardSetKeyState`).

Secret word details:

- 4 letters preferred, else 5. Six tries. The clue is visible from the start. When the word is not solved, it is revealed with the hear button. The audience is 7 to 10, and the goal is spelling feedback, not deduction difficulty.

Rewards and emerald pace:

- A finished event always opens a chest: 1 emerald and 1 apple, plus a common block drop ×2 for each correct word.
- A clean solve adds 1 rare: iron ×2 with 1 biome unlocked, gold with 2, diamond with 3 or more. Clean means a crossword with at most 1 reveal, a secret word in 3 guesses or fewer, a word wheel with all words found without help.
- The boss map adds 1 extra rare.
- An unsolved secret word gives common ×3 and no emerald.
- About 1 emerald per day, plus quests, is about one skin a week for a daily player: a clear medium-term goal without flooding the trade (ADR-0035).
- No new achievements in this change, to keep the contract smaller. The chest is the reward.
- Every constant and its reason is in `design/specs/game-rules-tuning.md`.

UI strings:

- Hebrew only, plural imperative or infinitive, never singular gendered forms, all in `src/i18n/he-game.ts`. Names: "מפת אוצר", "המנעול הסודי", "הסוחר הנודד". The Hebrew expert supplied the strings and reviews the final file. Tile aria-labels: "במקום הנכון", "נמצאת במילה, במקום אחר", "לא נמצאת במילה". No focusable inputs on the event screens, so the phone's keyboard never opens.

Contract changes:

- `src/core/types.ts` (lead): `EventKind = 'crossword' | 'secret-word' | 'letter-chest'`; `EventOffer = {kind, source: 'daily' | 'boss', day, seed}`; `SaveState.events = {lastDailyDay: string | null, pending: EventOffer[], done: Partial<Record<EventKind, number>>}`; optional `hint` on the hear-tiles and hear-type specs (ADR-0041); `SfxName` adds `'chest-open'` and `'tile-flip'`. The puzzle is rebuilt deterministically from the offer's seed, so the save holds only the offer.
- `src/app/contracts.ts` (lead): `ScreenId` adds `'event'` (one screen with params `{source, index}` that dispatches by the offer's kind, instead of one ScreenId per game); `WorldView` adds `setEventMarker(kind | null)`; `WorldTap` adds `{kind: 'event'}`, with tap priority below mobs and above blocks.
- `src/art/types.ts`: unchanged.
- Fallback if the user refuses the `SfxName` and hint additions: reuse the existing `unlock` and `key` sounds, and keep the hint off the hear types.
- Save migration: `migrate` fills a missing `events` with `{lastDailyDay: null, pending: [], done: {}}`. `validateState` accepts the new shape and rejects a malformed one. `pending` is clamped to at most 2 valid offers, and an offer with an unknown kind or a bad seed is dropped rather than failing the whole save (ADR-0036: never lose a save). The save `version` stays 1, because the change is additive. Backup import goes through the same `migrate`, so older backup files import.
- New core: `src/core/events.ts` and `src/core/puzzles/*`. New content module: `src/content/puzzle-exclusions.ts`. `goals.ts` gains a goal kind `event`, after night and boss-ready, so the goal chip can point at the event.
- Lead tasks outside the owner list: update the contracts, register the `event` screen in the router, wire the world tap to the router, and add test hooks `__hgram.events()`, `__hgram.startEvent(kind, source?)` and `__hgram.solveEvent(mode: 'clean' | 'with-miss' | 'fail')`, which drive the real UI completion path. Tester tasks outside the owner list: the e2e specs for events and the hear label, and the event screenshots for the game designer's fun review.

## Consequences

- The daily loop gets a reason to come back (a daily event) and a bigger climax (a map after every boss). The streak gains a second hook.
- Events are spaced review in disguise. A child who has never answered a word correctly never meets it in an event, and weak words come first. Misses still feed the night, so the learning signal stays honest without punishing the child on the spot.
- A child with fewer than 12 eligible words sees no daily event. New players get their first event after a few rounds, not on day one.
- The pool excludes items with variants and prefix-tagged items, so some words never appear in the crossword or the secret word. The bank must keep enough single-spelling words with good hints for this to work, and `hints.test.ts` and `puzzle-exclusions.test.ts` guard it.
- The crossword builder can return null for a pool that does not fit a grid. `buildEventPuzzle` then falls back from crossword to word wheel to secret word, so an offer is never dead.
- Events add three screens, two sounds, five SVGs and one world marker. The marker is a single mesh and a few particles, to stay cheap on budget Android.
- Rewards add about one emerald a day for a daily player. If that proves too generous or too slow, the constants live in `src/core/events.ts` and are documented in `game-rules-tuning.md`.
- The parents' guide has a new section on special events. The note to parents: events reuse words the child already knows, hearts are never lost, and help is counted as practice for later.
- Supplements ADR-0030 (tuning), ADR-0033 (fun pass) and ADR-0035 (emerald trades). Nothing in them is reversed.

## Lead resolution of the review findings (2026-12-13)

- **(a) Unsolved secret word:** brought in line with the brief. The chest always holds the emerald; an unsolved lock gets common ×3 instead of the apple. Events are gifts, and a struggling child who misses the lock must still feel rewarded.
- **(b) Secret word solved on guess 4–6 counts as practice (stats only), not as correct:** signed off. Wordle-style elimination over many guesses is weak evidence of knowing the spelling, so it doesn't move mastery, and it doesn't count as a miss either.
- **(c) Letter-chest targets may include words the child hasn't met:** signed off. They are recorded as practice only (no mastery), so they act as a gentle first exposure. Event seed words still come from known words.
- **Fixed by the lead:**
  - Two hints spelled out their drilled letter: מעיל ("מעל") became "לובשים אותו כשקר בחוץ"; סדקים ("דקים") became "הרבה שברים קטנים בסלע".
  - The "words that got help will come back" chest note now shows only when help was actually used (a miss), not for practice.
  - The boss-win "treasure map found" chip now shows only when a map was actually granted (at most 2 can wait).
  - The word-wheel help button opens only after a wrong word or 25 s, so a whole word can't be revealed for free at the start.
  - "שמעו" → "שמעו שוב" switches only after the word actually played (not when the voice failed).
  - Leaving an event via the back button asks first ("לצאת מהחידה?"). The offer keeps waiting; only the puzzle's progress restarts.
