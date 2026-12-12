# ADR-0031: Parents' area: gate question, mastery definition, recordings, edits, dialogs, backup file name

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL (screens developer, parents' area)

## Context

The parents' area is guarded from children, shows progress, edits word lists and pronunciation recordings, and handles backup (concept section 8).

## Options considered

Not recorded beyond the decisions below.

## Decision

- **Gate:** the sum a + b + c, where a and b are between 6 and 9 and c is a two-digit number (10 to 99), answered with number buttons of at most 3 digits. A wrong answer produces a new question. The gate is entered by a one-second long-press on the small gear.
- **Mastery definition:** an item counts as mastered once it reaches one of the top two rungs of its ladder (`level >= ladder length - 2`). The progress screen's per-tag mastery counts each started item once per tag.
- **Recording key and limits:** a recording is stored under the key built by `recordingKey` for the list and item, and is limited to 20 seconds, with a minimum of 0.4 seconds (shorter recordings are rejected as too short). Changing an item's text deletes its old recording, with a notice.
- **Edits are re-parsed:** an edited item goes through the same parser as a pasted one (nikud moved to `speak`, Latin rejected). Text that isn't valid Hebrew is not saved.
- **In-DOM confirm dialogs** instead of the browser's `confirm()`, so they are Hebrew, RTL and testable; reset needs two confirmations.
- **Backup file name:** `גיבוי-בונים-מילים-<date>.json`.

## Consequences

- Dialogs and gate work identically on every phone and in tests.
- The guide describes how to enter the area and how to read progress with these definitions.
- Recordings stay within a small storage size.
