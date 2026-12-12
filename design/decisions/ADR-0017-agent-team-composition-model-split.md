# ADR-0017: Agent team composition and model split

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** USER + CALL

## Context

The user asked for a defined agent team that is part of the architecture and is reused for later improvements, with Opus 5.5 for complex steps and orchestration and Sonnet 5.5 for the rest (concept sections 4 and 11).

## Options considered

Not recorded beyond the team table in the concept.

## Decision

Opus 5.5 agents: lead, game designer, Hebrew language and teaching expert, 3D world developer, reviewer. Sonnet 5.5 agents: screens developer, phone features developer, block artist, sound designer, tester, writer. Each agent file lives in `.claude/agents/` and states its owned paths, the shared contracts and the global constraints. Agents don't commit and don't install packages; the lead does.

## Consequences

- Ownership is by path, so agents can work in parallel without conflicts.
- Changes to the shared contracts (`src/core/types.ts`, `src/app/contracts.ts`, `src/art/types.ts`) go through the lead.
- Any decision an agent makes that the plan doesn't fix is reported to the writer and recorded as an ADR (ADR-0023 onward).
