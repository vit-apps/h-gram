# ADR-0043: Tap-only controls, reach ring, walking with a purpose

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** USER for the request itself (the redesign of the island controls so that a tap is the only action gesture, plus a reason to walk: dropped blocks to collect, glowing ore spots, creatures that approach at night; the user rejected a joystick and approved the rules summarized below). CALL (lead, with game designer, 3D world developer, screens developer, phone features developer, block artist, sound designer and Hebrew expert) for each design decision listed under "Decision". The contract changes were pre-approved by the lead.

## Context

Fun is requirement number one, and the island controls worked against it:

- A short tap almost always placed a block (the neighbour cell was nearly always empty), so the figure rarely walked.
- Breaking needed a long press that a child never discovers. The parent was confused too.
- A child could not predict what a tap would do, and the island felt like a static diorama.

Children learn a game by tapping things and watching what happens. That only works when one gesture has one meaning and the result shows at once. Walking without a reason is busywork, so each walk also needs a small, repeatable payoff. Learning stays intact: nothing new can be farmed without spelling.

## Options considered

Controls:

- Keep tap = place and long press = break, and only add a hint. Rejected: the hidden gesture is the problem, and a hint does not make the tap predictable.
- A virtual joystick for walking. Considered and rejected by the user.
- Add double-tap for one of the actions. Rejected: invisible to children, and easy to trigger by accident on a phone.
- One tap, with the meaning decided by distance (far: walk; near a block: a two-button ring; a creature, villager, boss or chest: walk there and the encounter starts). Chosen.

Reach rule:

- Chebyshev (square) distance. Rejected: it makes diagonal cells count as near, which surprises the child, and a drawn circle would not match the rule.
- Horizontal Euclidean distance between cell centres of 2.25 or less, plus a block-height window. Chosen: the drawn circle equals the rule.

Ring:

- A third "walk here" button. Rejected: the user approved exactly two buttons, and walking is already a far tap.

Break and drops:

- Keep adding the broken block straight to the inventory. Rejected: no reason to walk.
- A broken block becomes a spinning mini-block on the ground that the figure collects by walking over it. Chosen. It returns only blocks that were already placed or mined, so no value is created from nothing.

Walking reasons beyond drops:

- Nothing extra (drops only). Rejected: no "go there" target and no extra pull toward spelling.
- Glowing ore spots with a 3-word mini-round and rarer loot, plus one creature at a time approaching at night. Chosen.

Ore name (Hebrew expert, final):

- 'מחצב': rejected, a rare literary word that a 2nd grader does not know.
- 'אבן נוצצת': rejected, too close to the existing block 'אבן זוהרת' (glow-stone), and the caves biome is even described as 'אבנים זוהרות'.
- 'סלע נוצץ': chosen. 'סלע' is concrete, known from first grade, and distinct from every existing block name.

## Decision

User-approved rules (summary):

- A tap does what a block-game kid expects, based on distance. Far away: walk. A block near the figure: a ring with two buttons, a pickaxe (break) and a block (build). A creature, villager, boss or chest: walk there, then the encounter starts.
- Broken blocks drop spinning mini-blocks that the figure collects by walking over them, with a pop and a fly to the hotbar.
- Glowing ore spots appear on the island. Walking to one and mining it starts a 3-word mini-round with clearly rarer loot that spills onto the ground.
- At night one creature at a time drifts toward the figure: gentle tension, no damage.
- The camera follows the figure softly. The ⛏ button stays for quick 30 to 60 second sessions.
- Learning: ore rounds are extra, voluntary, spaced-repetition practice. `buildRound(size 3)` puts due words first, and the round feeds mastery and hearts exactly like mining. Night still serves misses as mobs. Nothing new can be farmed without spelling.

Decisions:

- Decision: Tap is the only action gesture. One-finger drag rotates, pinch zooms, there is no long press and never a double-tap. Kids find what a tap does by trying; hidden gestures go unnoticed, and they confused both child and parent. The parents' gear long press stays because it is an intentional adult-only gate.
- Decision: reach is the horizontal Euclidean distance between cell centres of 2.25 or less, plus a block-height window (up 2, down 2). In: (1,0), (1,1), (2,0), (2,1). Out: (2,2). This matches "about 2 blocks", has no diagonal surprises, and the drawn circle equals the rule.
- Decision: an in-reach tap on any block (including the ground next to you) opens the ring. Short walks happen by tapping farther away or by tapping a drop. The ring has exactly two buttons, as the user approved; there is no third "walk here" button.
- Decision: a far tap on a normal block only walks. A far tap on an ore walks and then opens the ring automatically, because the ore is a target like a creature and the child clearly wants it.
- Decision: when the target is unreachable, the figure walks to the nearest reachable cell. Encounters (creature, villager, boss, chest) start even on "nearest" arrival or after a 6 second walk timeout, because the child must never be blocked from an encounter by terrain.
- Decision: walk speed is 3.5 cells per second and a new tap cancels the current walk. Across the 15-cell island that is under 5 seconds, which feels responsive.
- Decision: 🧱 is disabled, with an inline Hebrew hint, when no block is selected, when 0 are left (and ⛏ gets a nudge) or when the target cell is the figure's feet or head cell. Breaking the block under the figure is allowed (the figure settles to the next surface), which is simpler than another refusal.
- Decision: the bottom layer (y = 0) stays unbreakable and shows the existing hint.
- Decision: breaking a block spawns 1 ground drop of that block instead of adding it to the inventory. Pickup radius is 0.7 horizontally with |dy| of 1.5 or less, slightly above the user's roughly 0.6 so a drop at a step edge still collects.
- Decision: at most 24 ground drops are persisted. Past the cap, the oldest drop merges into the inventory, so nothing is ever lost and render cost stays bounded for 30 fps.
- Decision: drops never expire. Uncollected drops stay put and survive a reload, as the user asked.
- Decision: ⛏-button mining rounds and creature defeats still pay straight into the inventory. The quick 30 to 60 second loop stays frictionless; only island actions (breaking, ore rounds) drop onto the ground.
- Decision: ore spots are real ore voxels (coal-ore, iron-ore, gold-ore, diamond-ore) placed on top of natural surface cells, never replacing the child's builds. They glow and sparkle.
- Decision: the child-facing name for an ore spot is 'סלע נוצץ'. 'מחצב' is a rare, formal word that 2nd to 4th graders do not know. 'אבן נוצצת' is too close to the existing glow-stone block 'אבן זוהרת', and children would confuse the two. 'סלע' is concrete and familiar. The individual ore blocks keep their existing names ('עפרת פחם', 'עפרת ברזל', 'עפרת זהב', 'עפרת יהלום').
- Decision: child-facing touch instructions use the plural imperative 'לחצו', not 'הקישו'. It matches most existing child strings ('לחצו כדי להתחיל', 'לחצו על האות המתאימה') and is the everyday verb for young children. Instructions say where to press ('לחצו על האי כדי ללכת'). The ring hint aligns with the existing selectBlock wording ('מהתיק' and 'מהסרגל'), and the loot line has a subject and two short sentences.
- Decision: the ore cap is 1 with only the meadow unlocked, 2 with 2 to 3 biomes and 3 with 4 or more, so a new island is not cluttered and the cap grows with the world.
- Decision: the first ore is guaranteed right after the first ever completed ⛏ round, so a new player meets the feature on day one.
- Decision: after later completed rounds an ore appears with chance 0.6. One more is guaranteed at the first world mount of each new day, and spawns are capped at 4 per day. Ores come often enough to motivate walking, but not every round.
- Decision: ore rounds and quit rounds do not count toward ore spawning, so there is no ore-to-ore chain.
- Decision: ores keep a minimum distance of 3 from the figure and from each other, so walking is always needed and the ores are spread out.
- Decision: the ore kind is weighted by the current biome. Meadow: coal 3, iron 1. Forest: coal 2, iron 2, gold 0.5. Desert: coal 1, iron 2, gold 1. Mountains: iron 2, gold 2, diamond 0.5. Caves: iron 1, gold 2, diamond 1. Fire: iron 1, gold 2, diamond 1.5. Iron, gold and diamond arrive in later biomes, as requested.
- Decision: an ore mini-round is 3 words from `buildRound(size 3)`, with due items first. It uses ExerciseContext 'mining', so hearts are at stake and mastery, XP and stats work as in mining, with no new context type.
- Decision: ore loot per correct answer is coal-ore 2 coal, iron-ore 1 iron, gold-ore 1 gold, and diamond-ore a diamond at 0.5 (else 1 gold). A perfect 3 of 3 adds +1 of the material, and the pickaxe adds +1 per stack. This is clearly rarer than ⛏ drops at the same tier.
- Decision: ore loot spills as ground drops at the ore cell, so the reward is collected by walking.
- Decision: the ore is removed when at least 1 answer is correct. With 0 correct it stays for a later try ('הסלע הנוצץ מחכה לכם. אפשר לנסות שוב'), with no punishment for the ore, in the spirit of ADR-0008.
- Decision: at 0 hearts the ore ⛏ routes to recovery exactly like the ⛏ button.
- Decision: night approach moves only the nearest creature, at 0.35 blocks per second. Contact at 1.3 blocks starts the existing fight. Approach starts 8 seconds after world mount or night start, waits 15 seconds after a fight closes, and pauses whenever an overlay is open. This is gentle tension, not a swarm, and creatures never hurt anyone outside the spelling fight (ADR-0008, ADR-0012).
- Decision: tapping a creature, the villager, the boss marker or the event chest walks the figure to within 1.3 and then starts the existing screen or flow unchanged.
- Decision: the camera follows the figure softly outside a 2.5-cell deadzone (lerp about 1.5 per second), keeps the user's yaw and zoom, and pauses for 1.5 seconds after a manual drag, so it never fights the child's rotation.
- Decision: the tutorial runs in two persisted steps ('לחצו על האי כדי ללכת', then 'לחצו על בלוק ליד הדמות'). The first ends at the first walk of 1 cell or more, the second at the first ring action. It has a ✕ skip and is hidden during fights and overlays. Existing saves see it once too, because their controls changed.
- Decision: a new goal kind 'ore' (tap = walk to the ore, text 'לכו לסלע הנוצץ!') sits after 'event' and before 'craft' in `nextGoal`. An ore is an exciting, spelling-gated target and deserves the goal chip.
- Decision: there are no new achievements and no new SfxName in this change, to avoid touching more contract than pre-approved. 'pickup' is the pop, 'unlock' the ore-appeared cue, 'break' and 'place' are unchanged.
- Decision: the reach, pickup, ore and night-approach numbers live in `src/core/explore.ts` as the single source of truth. Screens pass them to the world via `setReach` and `setMobApproach`, so `src/world` does not import core rules. The numbers and their reasons are in `design/specs/game-rules-tuning.md`.
- Decision: the tester (`tests/e2e/**`) and the lead (`src/app/testhooks.ts`, the contracts) have no owner slot in the task schema. Their required work is scheduled by the lead (see "Work outside the owner list").
- Decision: after the build, the game designer reviews the new 360x640 screenshots for fun: ring open, drop spinning, ore glowing by day and by night, night approach, the tutorial chip.

Tap priority in `WorldView` (updates the mob priority of ADR-0027): creatures and the boss, then the villager (when in front), then the event chest, then drops (an enlarged 0.8-cube hitbox, so a drop wins over the block under it), then blocks, then empty ground. The view never emits place or break itself.

Contract changes (lead, pre-approved, contractChange = true):

- `src/app/contracts.ts`, `WorldTap`: removes `'place'` and `'break'`. Adds `{ kind: 'block'; x; y; z; block: BlockId; place: { x; y; z } | null; inReach: boolean }` and `{ kind: 'drop'; dropId: number }`. `'ground'`, `'mob'`, `'villager'`, `'boss'` and `'event'` are kept. `place` is null when the neighbour cell is out of bounds, occupied, or the figure's feet or head cell.
- `src/app/contracts.ts`, new `WorldView` methods:
  - `setReach({ radius, up, down })` and `showReach(on)`
  - `walkTo(target: { x; z } | { mobId } | { actor: 'villager' | 'boss' | 'event' } | { dropId }, stopWithin?): Promise<'arrived' | 'nearest' | 'cancelled'>` (`walkAvatarTo` stays as a thin alias)
  - `avatarPos()` and `onAvatarMove(cb)`
  - `project(x, y, z)` and `highlight(cell | null)`
  - `setDrops(GroundDrop[])` and `collectFx(dropId)`
  - `setOres(OreSpot[])` and `oreCandidates()`
  - `setMobApproach({ speed, contactDist } | null)` and `onMobContact(cb)`
  - `setCameraFollow(on)`
  - `debug()` gains avatar.y, walking, drops, ores and approaching. The longpress gesture event and `LONG_PRESS_MS` are removed.
- `src/core/types.ts` adds:
  - `GroundDrop { id: number; item: InventoryId; count: number; x; y; z }`
  - `OreSpot { id: number; block: 'coal-ore' | 'iron-ore' | 'gold-ore' | 'diamond-ore'; x; y; z; day: string }`
  - `ExploreState { drops; ores; nextId; oreDay: string | null; oreSpawnsToday: number; miningRoundsDone: number; tutorial: { walk: boolean; ring: boolean; skipped: boolean } }`
  - `SaveState` gains `explore: ExploreState`.
- Save migration is additive. `SaveState.version` stays 1. `migrate` fills a missing `explore` with an empty default (empty lists, nextId 1, tutorial all false), so old saves load and see the tutorial once. `validateState` repairs a malformed `explore` field by field and never wipes the save (ADR-0036). Backups include `explore` automatically, since it is part of the state.
- `src/art/types.ts`: unchanged.
- Fallback: none needed. The change uses existing SfxNames and the existing ArtLibrary contract.

Work outside the owner list (the lead schedules it):

- Lead: the contract changes above; test hooks `__hgram.tapCell(x,y,z)` and `__hgram.tapScreenOfCell(x,y,z)` (both through the real WorldView tap path), `__hgram.spawnOre(kind?)`, `__hgram.dropAt(x,z,item)`, `__hgram.explore()` (read-only snapshot) and `__hgram.forceNightApproach(ms)`.
- Tester: a new `tap-walk.spec.ts` (far tap walks and places nothing; in-reach tap opens the ring; ⛏ breaks and spawns a drop; 🧱 places and the count drops by 1; a y = 0 block is protected; 🧱 disabled states; drop pickup and persistence across a reload; ore round and loot; creature tap and contact; a held press does nothing), a new `tutorial.spec.ts`, updated `building.spec.ts` and `night.spec.ts`, and re-runs of the no-latin, rtl (360x640) and perf checks (30 fps at 4x CPU throttle with 24 drops, 3 ores and 6 mobs approaching at night).
- Game designer: the screenshot fun review after the build.

## Consequences

- One predictable gesture. The child learns the controls by tapping, with a two-step hint that can be skipped. The reach circle makes the rule visible, so it needs no further explanation.
- Walking pays off three ways: dropped blocks to collect, a glowing 'סלע נוצץ' to reach, and an approaching creature at night. The ⛏ button remains for quick sessions, so short play stays frictionless.
- The most exciting thing on the island (rare ore) can only be reached by spelling, through the 3-word round. Ore rounds are voluntary, due words come first, and misses still turn into creatures at night.
- The economy stays bounded. Block drops return only blocks that were already placed or mined. Ore loot is rarer but limited by the cap (1 to 3), the 4-per-day spawn limit and the spelling gate, so building never stalls and rare materials stay earned.
- The 24-drop cap and the instanced rendering keep the draw cost bounded for budget Android. The perf check (30 fps at 4x CPU throttle) is the acceptance test.
- Breaking and building now need two taps (open the ring, choose a button) where the old controls needed one. This is the price of a predictable gesture, and the ring sits next to the tapped block to keep it short.
- Old saves load unchanged, with an empty explore state, and see the tutorial once. Backups made before this change import through the same `migrate`.
- The real-phone checklist touch item and the parents' guide building text are rewritten (no more long press for building). The parents' gear long press is unchanged.
- Existing e2e specs that used tap-place and long-press (`building.spec.ts`, `night.spec.ts`) need updating.
- Supplements ADR-0008 and ADR-0012 (no damage outside the spelling fight is kept) and updates the tap priority in ADR-0027. Partly supersedes ADR-0002, which described the original controls (a tap places the selected block, a long press breaks one); the 3D island, one-finger rotate and pinch zoom stay as decided there.
