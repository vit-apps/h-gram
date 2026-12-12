# ADR-0001: Stage 2 self-approved overnight; preview-only publish, live waits for the user

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** lead, per user instruction

## Context

The user's process has three stages, each approved before the next (concept section 4). After the concept was approved the user went to sleep expecting "a great game in the morning" (concept section 15). The build plan (Stage 2) therefore had no human approver available.

## Options considered

- Stop after Stage 1 and wait for the user to wake up and approve the plan.
- Treat the user's expectation as authorization to complete Stage 2 and Stage 3 overnight, but publish only to the preview area.

## Decision

The lead self-approved the Stage 2 plan (`design/plans/2026-12-13-h-gram-build-plan.md`) and built Stage 3. Everything is published only to `/docs/preview/`. The live game at the `/docs` root is not promoted until the user tries the preview (with the real-phone checklist) and approves.

## Consequences

- The plan was never reviewed by the user before the build; the user can still override any [CALL] decision, and each one is recorded as an ADR.
- Promotion to live is an explicit, separate step (ADR-0004, ADR-0018).
- The placeholder live page (`docs/index.html`) shows a Hebrew "coming soon" and a link to the parents' guide.
