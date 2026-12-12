# ADR-0009: Clear font for exercise letters; pixel font only for titles and HUD

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL

## Context

A blocky Hebrew pixel font fits the look, but few exist, and small pixel letters are hard to tell apart (ד/ר, ו/ן, כ/ב), which matters when the exercise is about spelling.

## Options considered

- Use the pixel font everywhere.
- Use a clear sans font for exercise letters and the pixel font for titles and HUD only.

## Decision

Exercise letters use the stack `"Noto Sans Hebrew", "Rubik", "Arial Hebrew", Arial, sans-serif` at 40 px or more. The generated pixel font (family `HgramPixel`) is for titles and the HUD only.

## Consequences

- No external font is downloaded; the clear stack uses fonts already on the phone.
- The pixel font only needs to cover titles, digits and a few punctuation marks. How it is built is in ADR-0028.
