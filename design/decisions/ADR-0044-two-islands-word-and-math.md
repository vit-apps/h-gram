# ADR-0044: Two islands, אי המילים and אי המספרים, with a shared-versus-per-island split

- **Status:** Accepted
- **Date:** 2026-12-21
- **Decided by:** USER for the structure (separate maps, the math island as a second world, starting with the simpler part of the 4th-grade math). CALL (lead, refined by the game designer) for the details below: the math island open from the first day, what is shared and what is per island, and the switching flow.

## Context

The user wants the game to teach 4th-grade math to the same children as well as spelling, and some of those children struggle. Fun is still requirement number one, so math has to be the material the child mines with, not a worksheet bolted onto the game. The user asked for separate maps. Everything the word island does (mining, crafting, building, night creatures, bosses) has to exist on the math island too, and an old save must keep everything it has.

## Options considered

How math enters the game:

- Math exercises mixed into the existing word island and its six biomes. Rejected: the user asked for separate maps, and two curricula in one biome ladder would also make the bosses and the goal chip unreadable.
- A second island, switched like changing dimension. Chosen [USER].

When the math island opens:

- Locked behind progress on the word island. Rejected: the math island should be reachable on day one.
- From the start. Chosen [CALL].

What is shared:

- Everything separate (two players on one phone). Rejected: skins, hearts and the emerald economy would have to be earned twice, and the child would feel two games, not one.
- Everything shared including the world. Rejected: one island cannot be two worlds.
- Player-level things shared, island-level things separate. Chosen.

How the child switches:

- One tap on the other island's tab. Rejected: too easy to hit by accident.
- Tab to preview the other island's path, then a separate big button. Chosen: two taps, and the portal turns the change into an event.

## Decision

| Shared across islands (one player) | Per island |
|---|---|
| profile and character, skins, hearts, XP and level, inventory and emeralds, achievements, streak and daily stats, settings (including the timer switch), timer adaptation state, heart points, the `progress` record (ids are partitioned by prefix) | the voxel world and avatar position, biomes `{unlocked, current, bossesBeaten}`, night `{active, mobs, lastNightDay, pendingMisses, fast}`, events (word island only in phase 1), explore (drops, ores, ore counters, `miningRoundsDone`, tutorial), the builder's order day |

- The map screen gets two stone tabs, "אי המילים" and "אי המספרים". The current one is raised. The other tab shows status dots: the boss is ready, a night is waiting, new (until the first visit). Below the tabs is the selected island's biome path.
- Tapping the other island's tab shows its path. A big button, "עוברים לאי", switches, with a portal transition of about 0.8 s. The child lands on the world screen of the new island.
- Switching is always allowed, also during a night: each island's night waits on its island. The map is unreachable in the middle of an exercise, so a switch never interrupts one.
- The island the child is on is remembered, and the game reopens there.
- The first visit to the math island generates it and gives a one-time welcome chest (6 number-stone, 4 terracotta, 2 wood, 1 torch), so there is something to place at once.
- Each island has its own night rhythm. The first night ever on each island falls at 3 pending misses, later ones at 5, and the session-start night runs for the island being entered.
- The goal chip reads the current island's state. The math island has no events and no parent-list quests in phase 1.
- An old save becomes the word island with nothing lost. The math island is created on the first visit (the data side is ADR-0045).
- The app keeps its name "בונים מילים" (ADR-0022). The islands carry their own names. Whether to rename the whole game is an open question for the user in the plan; the default is to keep the name.

## Consequences

- Word-island behaviour is unchanged, except that its bosses and some night creatures are now timed (ADR-0047).
- The shared `progress` record means a child's speed and mastery data can be reused across islands, while the per-island night and boss state stay separate.
- The word island's daily event gate counts today's exercises on either island, so a math round can open the word island's gift: a reason to visit the other island.
- Ore spawns are limited per island and in total, so switching islands cannot double the rare loot (ADR-0050).
- The data model has to hold two islands while the code keeps reading "the island I'm on" (ADR-0045).
- Phase 2 (word problems, order of operations, long division, decimals, geometry) can be added as skills and games on the same island without a new structure.
