# ADR-0018: Improvement workflow plus the preview, approve, promote gate

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** USER + CALL

## Context

The same process should serve the first build and every later change. The user wants to try and approve before anything goes live (concept section 10).

## Options considered

Not recorded beyond the workflow in the concept.

## Decision

One saved command, `/improve`, runs the workflow: shape (game designer and Hebrew expert), record (writer adds an ADR), build (owners in parallel), test (tester loops, at most 6 rounds), review (reviewer), publish to preview (lead). It stops before promotion. The user tries the preview with the real-phone checklist and approves, and only then `/promote` copies the preview to live.

## Consequences

- Promotion needs explicit user approval in the conversation.
- Every improvement leaves an ADR.
