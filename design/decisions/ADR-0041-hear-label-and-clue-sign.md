# ADR-0041: Hear button label and the clue sign

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** USER for the request itself (points 1 and 2 of the improve request: where the word is not spoken first, change the button to "שמעו"; make the word description more prominent); CALL (lead, with game designer, screens developer and Hebrew expert) for each design decision below. The two contract additions at the end (optional `hint` on the hear specs, and the `SfxName` additions recorded in ADR-0042) go beyond the lead's pre-approval and need the user's sign-off here.

## Context

The user asked for two changes to the exercise screen:

1. Where the game does not speak the word first, the hear button should read "שמעו".
2. The word description (the hint) should be more prominent.

What the screenshots showed: the button always said "שמעו שוב" ("hear again"), also when nothing had played yet, which is confusing. The hint was a 17 px chip, the smallest text on the screen, although it is the most useful learning aid, while the screen at 360×640 had unused dark space. The Hebrew expert reviewed the bank hints for the larger card and found two problems that the bigger card makes much worse:

- Seven hints are too long for a two-line card (אופק, אוטובוס, מגדלור, ארנב, חמור, לחם, אבטיח).
- Nine hints give the answer away through a word from the same family, for example מגדלור: "מגדל עם אור", שמשייה: "מגינה עלינו מהשמש", מלכה: "אשתו של המלך", מימייה: "בקבוק מים", מצלמה: "מצלמים", ספרייה: "בספרים", ספרים: "בספרייה", מלך: "בממלכה", לבית: "בית הספר".

Why it matters (fun first): a button that says "again" before anything played feels like a bug, and a clue that is hard to read makes the exercise feel like a guessing game. Learning second: a meaning clue is the one aid that separates words that sound alike (for example ת/ט, כ/ק words) without giving away the letters, but only if it does not contain the answer's family.

## Options considered

Label:

- Change the label by exercise type (a list of types that autoplay). Rejected: it breaks when a type's autoplay setting changes, and it is wrong when the voice is blocked.
- One state flag, `hearedOnce`, set when the word has actually been spoken once in this exercise (autoplay or tap). Chosen.
- Always say "שמעו". Rejected: after a play, "שמעו שוב" tells the child that the tap repeats the word.

Clue:

- Make the chip bigger and keep it where it is. Rejected: still a chip beside the stage, not a clue the child reads.
- A full-width sign card directly above the word cells. Chosen.
- Show the clue only on types that already had it. Rejected for the hear types, see below.

Hints:

- Keep long hints and truncate with an ellipsis. Rejected: a truncated clue is a wrong clue.
- Shrink the font until it fits. Rejected: it defeats the request.
- Rewrite hints to at most 32 characters and test them. Chosen.

## Decision

Label:

- The visible label is "שמעו" until `speak()` has been called once in this exercise, then "שמעו שוב". The label describes what happened, not the exercise type. Autoplay types therefore also show "שמעו" for the 450 ms before autoplay starts, and a blocked voice stays on "שמעו".
- The aria-label follows: "שמעו את המילה", then "שמעו את המילה שוב". A screen reader needs the object, the visible label is short for the button.
- The feedback screen's hear button follows the same rule.
- The button carries `data-heard="0"` or `"1"` so tests can read the state.

Clue sign:

- The `.hint-card` becomes a full-width wooden-sign card with a "רמז" tab: 22 px, weight 800, dark text (`#2b1d0e`) on parchment (`#f3e2b0`), a 3 px block edge with a pixel shadow, line height 1.25.
- 20 px on screens up to 680 px tall. Never truncated; long clues wrap to two lines.
- Order on the screen: prompt, hear button, clue sign, stage (cells or tiles). Hidden on the feedback screen, which already shows the answer.
- It appears for every spec that has a hint, now including hear-tiles and hear-type. A parent word without a hint simply shows no card.
- It must fit 360×640 with the keyboard on hear-type, without overlap or scrolling.

Hints:

- Every bank hint is at most 32 characters, which is about two lines at 20 px on 360 px.
- A hint never contains the answer, an accepted variant, the answer's stem (the answer without prefix letters and plural or feminine endings, when at least three letters remain), or another bank word of the same family (a small hand-made family table: מלך, מלכה, ממלכה; ספר, ספרים, ספרייה; מים, מימייה; שמש, שמשייה; מגדל, מגדלור; צילום, מצלמה, מצלמים; בית, לבית). A reviewed allowlist covers false positives such as נימ inside לבנים.
- A content test (`tests/content/hints.test.ts`) enforces this for every built-in word. It fails first on the 16 listed hints, then passes after the rewrites.
- Rewrites stay concrete, positive and kid-friendly, and each must still pick out one word. Each rewrite was checked twice by the Hebrew expert.

Contract:

- `hear-tiles` and `hear-type` exercise specs get an optional `hint` (in `src/core/types.ts`), filled by `generate.ts`. Dictation and sentence types stay without one.
- Fallback if the user refuses this addition: keep the hint off the hear types. Everything else in this record stands.

## Consequences

- The hear button no longer promises a repeat before anything was played.
- The clue is the largest text on the exercise screen after the word cells. On hear-type it sits directly above the keyboard, which is exactly where a leaking hint would do the most damage, hence the content test.
- A meaning clue on hear-tiles and hear-type helps the child choose between homophones. It adds a small hand-holding effect on the two types that used to have none; the mastery rules are unchanged.
- Parent lists are not tested for leaks (the parent writes the words). A parent word without a hint shows no card.
- New hints in the bank must pass the length and family tests before they are accepted. The family table is hand-made and must grow with the bank.
- The same hints are the clues in the crossword and the secret word (ADR-0042).
