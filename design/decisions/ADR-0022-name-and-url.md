# ADR-0022: Name "בונים מילים" and URL h-gram

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL

## Context

The game needs a Hebrew display name with no Latin letters on screen or in the manifest. The repo and URL path are `h-gram` (the only English allowed is the URL).

## Options considered

Not recorded.

## Decision

Display name: **בונים מילים** ("Building Words"). Tagline: "כותבים נכון, בונים עולם". The repo is `vit-apps/h-gram`, served at `vit-apps.github.io/h-gram/`.

## Consequences

- The user can rename the game; the name lives in `src/i18n` and the manifest.
- No existing game's name or branding is used anywhere.
