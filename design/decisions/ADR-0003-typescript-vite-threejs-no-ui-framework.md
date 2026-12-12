# ADR-0003: TypeScript + Vite + three.js, no UI framework

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL

## Context

The game needs a 3D island, plain screens, an installable offline app, and a small bundle for budget phones. The build output must be committed because GitHub Pages serves `/docs` (concept section 9.1).

## Options considered

- A UI framework for the screens (not chosen).
- TypeScript with plain DOM and CSS for the screens, and three.js for the island.

## Decision

TypeScript + Vite, three.js bundled (no CDN), and plain DOM plus CSS for screens and exercises, RTL-native (`dir="rtl"`, logical CSS properties). Tests use Vitest and Playwright. Stack versions are listed in the build plan.

## Consequences

- No framework runtime in the bundle. The JS budget is 900 KB gzip excluding tesseract.
- Screens are small functions that build DOM with a tiny `h()` helper (`src/ui/dom.ts`).
- The pure core (`src/core`) has no DOM and is easy to unit test.
