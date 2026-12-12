# ADR-0010: Custom in-game Hebrew keyboard; the OS keyboard never opens in exercises

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL

## Context

The phone's keyboard offers autocorrect and suggestions, which would do the spelling for the child. That is a named anti-goal (concept sections 3 and 9.4).

## Options considered

- Use the OS keyboard in a text field.
- Build an on-screen keyboard.

## Decision

A blocky custom keyboard (`createHebrewKeyboard`) with the SI-1452 layout plus a row with backspace, space and submit. No focusable `<input>` or `<textarea>` exists inside exercises. The parents' area is the only place that may use real text fields.

## Consequences

- Exercises work the same on every phone and nothing corrects the child.
- The keyboard must be touch-friendly at 360 px width (tap targets 48 px or more).
