# ADR-0013: Broken AI is scripted; speech recognition never grades; parent switch

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL

## Context

Exercise 10 turns the child's habit of dictating to an AI into practice. Hebrew speech recognition quality is uncertain (concept sections 6 and 12), and on Android Chrome may send audio to Google.

## Options considered

- Grade the child on what the recognizer hears.
- Script the exercise so the answer key is always the bank sentence.

## Decision

The robot first says a bank sentence and the child repeats it into the microphone. The robot then "types" that known sentence with planted errors, and the child fixes it. Speech recognition only adds to the fun and never grades. If it is unavailable, off, or fails, the child taps "דלג" and the exercise continues. The parent can turn voice input off in settings.

## Consequences

- The exercise works without any recognition.
- The parents' guide and settings carry the privacy note about Chrome speech recognition (see ADR-0031).
- The microphone behavior needs the real-phone checklist.
