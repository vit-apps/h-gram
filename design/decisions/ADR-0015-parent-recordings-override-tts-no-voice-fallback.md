# ADR-0015: Parent recordings override TTS; no-voice fallback

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL

## Context

Chrome's Hebrew voice may mispronounce a word or may be missing on the phone (concept section 12; Review Focus 3 in the plan).

## Options considered

Not recorded beyond the design in the plan.

## Decision

A parent recording for an item is played instead of the phone's voice. If the phone has no Hebrew voice, exercises that need hearing (`hear-*`, dictation, missing-word, broken-ai) are replaced by the nearest visual type (`hear-type` and `hear-tiles` become `scramble`; dictation, missing-word and broken-ai become `find-mob`). The parents' home and settings show a Hebrew notice about installing a Hebrew voice. The game never dead-ends.

## Consequences

- The game is playable without sound.
- Rules for which voice may be used are in ADR-0025.
