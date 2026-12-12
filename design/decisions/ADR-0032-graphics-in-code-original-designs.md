# ADR-0032: All graphics in code, original creature designs, deliberately different default avatar colors

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** USER + CALL

## Context

The user requires graphics generated in code with no images taken from elsewhere. The game should feel familiar (grass-topped blocks, hotbar, hearts) but must not copy another game's names, assets or branding (legal risk, concept section 3).

## Options considered

Not recorded beyond the decisions below.

## Decision

- All graphics come from code: pixel patterns drawn to canvas for blocks, SVG strings for UI art, mobs, items and icons, and three.js geometry for the island. The only binary assets are the self-hosted OCR files and the build-generated font and icons [USER].
- Mobs, bosses and the villager are original designs [CALL].
- The default avatar's colors were chosen deliberately to differ from the famous default look [CALL].
- The forbidden names list in the plan applies to code, strings and docs.

## Consequences

- No licensing questions about art.
- Art changes are code changes, tested with pattern-shape and no-Latin-text checks.
- The look is "familiar cues, original execution", which a reviewer checks on every art change.
