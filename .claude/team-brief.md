# h-gram agent team: shared brief

Every h-gram agent reads this first. It applies to the initial build and to every later improvement.

## Read before working
1. `CLAUDE.md`: commands and architecture.
2. `design/specs/2026-12-12-h-gram-concept.md`: what the game is and why. **Fun is requirement #1.** The failure mode is "kids won't like it".
3. `design/plans/2026-12-13-h-gram-build-plan.md`: Global Constraints, game rules, interfaces, ownership table.
4. Shared contracts (read-only unless you are the lead): `src/core/types.ts`, `src/app/contracts.ts`, `src/art/types.ts`.
5. Relevant decision records in `design/decisions/`.

## Non-negotiables (from the user)
- Everything the child or parent sees is **Hebrew, RTL**. No Latin letters on screen, in aria-label/title/alt/placeholder, or in the manifest. All strings go in `src/i18n/*`.
- Mobile first, Chrome on Android (Galaxy S21 down to budget Android). 360×640 must work.
- All graphics and sound are generated in code. No external images, fonts, audio or CDNs.
- All storage is local (IndexedDB, namespaced per channel).
- Original art and names. The game should feel like a familiar blocky build-and-survive game, but never use another game's names or assets.
- Answer key: כתיב מלא; `variants` are also accepted. Nikud is never shown.
- Exercises never open the phone's keyboard; only the in-game Hebrew keyboard.

## Working rules
- Edit only the paths your agent file says you own. If you need a change elsewhere, say so in your report: file, what, why.
- Don't run `git commit`, `git push` or `npm install`. The lead does those. If you need a dependency, ask in your report.
- Test first: write the failing test, run it, implement, run it again. Report the exact commands and their results.
- Keep files focused and small. Prefer pure functions; DOM and WebGL only at the edges.
- Any decision that the plan doesn't already fix goes in your report as "Decision: … because …" so the writer can record it.
- Report format: (1) what you built, (2) files changed, (3) test commands and results, (4) decisions made, (5) open problems or requests for other owners.
