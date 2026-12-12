# ADR-0024: Service worker: per-scope cache names, shell precaching, lazily cached OCR files

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL (phone features developer)

## Context

The live build, preview build and `/guide/` share one origin (ADR-0005). The OCR files are about 4 MB and are only needed in the parents' photo screen.

## Options considered

- Precache everything including OCR (a heavy first install on a budget phone).
- Precache the shell and cache OCR on first use.

## Decision

- Each worker's cache name starts with a prefix built from its own scope path and ends with a build id substituted at publish time (commit plus timestamp), so the live and preview workers never share or delete each other's caches.
- Install precaches the app shell: `index.html` and the scripts and styles it references. The game then works offline after the first visit.
- Navigations, `index.html` and `version.json` are network-first with a short timeout and a cached fallback; other same-scope assets are cache-first.
- The OCR files are not precached. They are cached the first time the photo screen needs them, in a cache that survives builds.

## Consequences

- Offline OCR needs one online use of the photo screen first.
- A weak connection never blocks the game.
- Caches of older builds in the same scope are deleted when a new worker activates; the OCR cache is kept.
