# ADR-0052: Parents' math screens, no math lists in phase 1, and the timer switch

- **Status:** Accepted
- **Date:** 2026-12-21
- **Decided by:** CALL (lead, kept from the approved design, section 7: "Parents can't add math lists in phase 1 [CALL]" and "A parent setting can turn timers off. Default on [CALL]"). The screens' content follows the gameplay spec (section 6.1) and is built by the second screens developer.

## Context

The parents' area (ADR-0031) lets a parent see the child's progress, add word lists from text or a photo, and change settings. With a second island, a parent needs to see math progress without learning a new tool, and math is different in a way that matters: exercises are generated (ADR-0046), so there is no list of exercises to type in. The new fuse (ADR-0047) can frighten some children, so a parent needs a way to switch it off without having to ask for help.

## Options considered

Math lists:

- Let a parent type a list of exercises such as "7 × 8, 6 × 9". Rejected for phase 1: a fixed list would be memorised, it would bypass the per-skill and per-fact schedule, and it needs its own parser, editor and content review.
- No math lists. The game decides what to practise from the child's own mastery. Chosen.

The timer switch:

- No switch: rejected, a frightened child would have no way out.
- A switch, default on. Chosen.

Progress:

- Fold the math numbers into the existing word progress screen. Rejected: skills, levels and facts are a different view from "words mastered", and the progress screen is already full.
- A separate math progress screen next to the word one. Chosen.

## Decision

- The parents' area gets a math progress screen (`parent-math`) that shows:
  - for every skill, the highest level the child has learned, in words (for example "חיבור: עד 3 ספרות עם כמה המרות", from `MATH_COMMON.levels`), or "not started yet"
  - the multiplication facts as a heat map of 2 to 9: learned is green, in progress yellow, recent misses red and unseen grey, plus a separate "×10" strip for the easy anchors
  - for each island, the biomes beaten, the current biome and the boss progress as `ready / needed` level items
- `Settings.timers` (boolean, default `true`) is the parents' switch, in the settings screen. With it off there is no fuse anywhere, no timeouts, and fast creatures look and act like normal ones. Adaptation keeps collecting samples, so turning it on again starts from a fitting limit.
- No math lists in phase 1. Word lists, the photo reader and the recordings keep working on the word island and are unchanged. The builder's daily order (ADR-0050) takes the place of list quests on the math island.
- The parents' guide gets a math section, kept in sync in both copies (`docs/guide/index.html` and `src/ui/screens/parents/guide-content.ts`). It explains each game, the fuse and the switch, the heat map, and why there are no math lists. A unit test (`tests/unit/ui/parents/guide-sync.test.ts`) compares the two copies section by section and checks that the math section titles, terms and rules are present in both.
- Backup and restore include both islands and accept a v1 file (ADR-0045).

## Consequences

- A parent can see exactly which multiplication facts are not yet known and can practise those on paper, which is the most useful thing a parent can do for a child who struggles with the table.
- A parent cannot steer the math content. If a teacher is on a topic the game has not reached, the child cannot jump ahead to it. This is deliberate for phase 1.
- The timer switch is a parent decision, not a child one, so a child cannot turn the fuse off to dodge it.
- The screen's level phrases come from one table (`MATH_COMMON.levels`), so a ladder change is a one-place edit in the strings.
- The real-phone checklist asks the user to look at the screen, the heat map and the switch on a real phone (`design/real-phone-checklist.md`).
