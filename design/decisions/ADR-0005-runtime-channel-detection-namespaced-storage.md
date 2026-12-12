# ADR-0005: Runtime channel detection, namespaced IndexedDB, service-worker scope filtering

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL

## Context

The live build, the preview build and other `vit-apps` apps (for example `vit-apps/geo`) share the origin `vit-apps.github.io` (concept section 15). Browser storage and service workers are per origin, so they would collide.

## Options considered

- Build different bundles per channel.
- Detect the channel at runtime from the URL and namespace storage by it.

## Decision

The channel is detected at runtime: a path containing `/preview/` means `preview`, `localhost` or `127.0.0.1` means `dev`, anything else is `live`. The IndexedDB database is named `hgram-<channel>`. The service worker ignores any request whose path is not under its own scope directory, so the live worker ignores `/preview/` and `/guide/`. The scope test is a pure function (`src/platform/sw-scope.ts`) mirrored into `public/sw.js`, with a unit test that checks they are identical.

## Consequences

- Preview and live progress are kept apart and never overwrite each other.
- The same build output can be promoted without a rebuild.
- The preview shows a "תצוגה מקדימה" ribbon.
