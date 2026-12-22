# ADR-0053: The game is renamed "אי הבונים"

- **Status:** Accepted (supersedes the name part of ADR-0022)
- **Date:** 2026-12-22
- **Decided by:** USER (asked for a new name and chose the lead's recommendation)

## Context
With the math island, the old name "בונים מילים" covered only half the game.

## Options considered
מכרה הידע, אי הבונים, בונים וחושבים, ממלכת הקוביות, בלוקידע.

## Decision
**אי הבונים.** It sounds like an adventure rather than a lesson, matches the island structure, and leaves room for future islands (more subjects). The URL `vit-apps.github.io/h-gram` and the repo name stay the same, so existing installs and links keep working.

## Consequences
- The new name appears in the app name (splash/onboarding), the page title, the manifest name, short name and description (the installed icon label updates when Chrome refreshes the manifest), the backup file name (גיבוי-אי-הבונים-…), and both copies of the parents' guide.
- Backups saved under the old file name still restore, since import reads the content, not the name.
- The live root page picks up the name on the next promote.
