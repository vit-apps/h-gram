# ADR-0038: Review round — orphaned night mobs, sentence variants, long and abbreviated parent text

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL (game designer, Hebrew expert, screens developer), from review R1, R2, R4–R8, R10, R11

## Context

The pre-preview review found: a night that could never end when a parent list was deactivated (blocker); correct אימא rejected inside sentences; long parent sentences that couldn't be typed; abbreviations that couldn't be typed; Latin echoed on parent screens; phantom nights; restore without an island; late Android voices.

## Decision

`pruneNight` removes mobs and misses whose words left the content pool and ends an emptied night; empty nights never start. Sentences get word-level variants (אמא/אימא, הכול/הכל; capped at 16). Parent sentences over 8 words or 60 characters are split or rejected. Gershayim and abbreviation-geresh items are skipped. Parent review shows counts, not Latin lines, and OCR text has Latin stripped. Restore regrows an empty island. Onboarding reacts to late voices. The dictation buffer is 160 characters. דוד is an exception to vav doubling.

## Consequences

Download file names keep their Latin extension (.json, .mp4), which Android requires; this is the only accepted Latin, and it is visible only in the OS download UI.
