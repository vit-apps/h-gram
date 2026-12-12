# ADR-0014: On-device OCR with self-hosted tesseract.js and tessdata_fast

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** CALL

## Context

Parents may photograph a book page (concept section 8). The app must not call a server, and the Hebrew model is large.

## Options considered

- A cloud OCR service (rejected: no network at runtime).
- tesseract.js running on the phone, with files served from our own site.

## Decision

tesseract.js with the Hebrew model (`tessdata_fast`) is self-hosted under `public/ocr/` and loaded by a dynamic import only on the parents' photo screen. The image is pre-processed on a canvas (downscale to at most 2000 px, grayscale, contrast stretch) before recognition. The result is always an editable list for the parent to approve. Fallback: paste text copied with the phone's camera text feature.

## Consequences

- The OCR files are about 4 MB and are not part of the main bundle budget.
- Quality on real book photos is a known risk (concept section 12); it is on the real-phone checklist.
- Offline caching of these files is described in ADR-0024.
