# ADR-0028: Pixel font: opentype.js writes OTF, wrapped into WOFF2 by our own script; sizes in multiples of 10px

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL (block artist)

## Context

A blocky Hebrew pixel font must be generated in code (no external font files). opentype.js can write OTF but not WOFF2, and the plan allowed a fallback format.

## Options considered

- Ship OTF or WOFF.
- Wrap the OTF into WOFF2 with our own script.

## Decision

`scripts/gen-font.mjs` draws each glyph on an 8x10 grid with opentype.js, writes OTF, and wraps it into WOFF2 with our own script (`src/font/pixel-hebrew.woff2`, family `HgramPixel` in `src/font/font.css`). Because the glyphs are pixel grids, the pixel font looks crisp only at pixel sizes that are multiples of 10px.

## Consequences

- UI code uses the pixel font only at 10px multiples (titles and HUD, per ADR-0009).
- The font is a build-time asset, not a runtime download from elsewhere.
