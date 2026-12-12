# ADR-0006: Answer key is full spelling (כתיב מלא) plus variants; nikud hidden and used only for speech

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** USER + CALL

## Context

Hebrew has several accepted spellings and a vocalized form. The child's answer needs one clear key, and ambiguous words (ספר: sefer or sapar) need a correct pronunciation (concept sections 7 and 15).

## Options considered

- Show nikud to the child (the user said to skip it for now, and may revisit).
- Hide nikud, keep it as pronunciation data.

## Decision

The answer key is the Academy's full spelling (כתיב מלא) [USER]. Common accepted variants listed on an item (for example אמא/אימא) are also correct [USER]. Final-letter errors count as wrong, because they are a trap we teach. Nikud is never shown. Nikud in parent input is stripped from the displayed text and kept as the hidden `speak` form [USER]. Every built-in item stores a vocalized `speak` form used only by the speech voice [CALL].

## Consequences

- Showing nikud later is a small change because the data is kept.
- Answer checking compares normalized text (`core/hebrew.ts`, `matchesItem`).
- The content owner must write a correct `speak` form for every item.
