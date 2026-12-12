# ADR-0004: Build committed into /docs/preview, a promote script for live, /design never published

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL

## Context

GitHub Pages serves from `/docs` on the default branch (user constraint). Each change must be tried in a preview before going live (concept section 10). Specs and decision records must not be published.

## Options considered

- Publish only the live build.
- Publish a preview build next to the live one, and promote by copying.

## Decision

`scripts/publish-preview.mjs` copies `dist/` into `docs/preview/` (cleaned first) and writes `docs/preview/version.json` with the commit and build time. `scripts/promote.mjs` copies `docs/preview/` to the `docs/` root, preserving `docs/guide/`, `docs/preview/` and `docs/.nojekyll`, and writes `docs/version.json`. `/design` holds specs, plans and decision records and is never published.

## Consequences

- The repo contains built files under `docs/`.
- Promotion is a deliberate command that runs only after the user's explicit approval (ADR-0018).
- The Hebrew parents' guide lives at `docs/guide/` and survives promotion.
