# Math island, phase 2: gameplay spec (game-designer)

Status: design, 2026-12-23. Builds on `design/specs/math-island-gameplay.md` (phase 1; every rule there stays unless this file says otherwise), `design/specs/game-rules-tuning.md`, ADR-0046 (math item model), ADR-0050 (economy), ADR-0051 (biomes, fork, boss rules).

Why phase 2: the user says the math island is too easy for him. The school worksheets in `input/` set the real 4th-grade bar. They cover vertical add/sub up to 100,000, vertical 3-digit × 2-digit with an estimate first, rounding to tens, hundreds, thousands and ten-thousands, order of operations with brackets, multi-step word problems (including one division), fractions (ordering, comparing with the same numerator or denominator and against one half, adding and subtracting with the same denominator, improper to mixed), diagonals of polygons (is it a diagonal, draw all diagonals from a vertex, no diagonal in a triangle, splitting a hexagon), and area and perimeter of squares and rectangles (with units, missing sides, "length is 3 times the width", same area with a different perimeter). The user also asked for a special block: **parts of the multiplication table that the child crafts into a full table**.

The contents of each skill level (generators, checkers, misconceptions, exact level splits) belong to the math-expert. Level ids below (`ap.1`, `dg.2`, …) are working names. If the math-expert splits a skill differently, the biome keeps the same skill range and these rules apply per level.

Notation: **Decision:** a choice this file makes, with its reason. **Request →** something outside game-designer ownership.

Design lens, unchanged: the child is 7 to 10 and loves block games. Every input gives feedback within 100 ms. Rewards come often. Nothing is humiliating. The learning rigour lives in the scheduler.

---

## 1. The multiplication table monument (לוח הכפל)

### 1.1 The fantasy

On the math island there is an empty stone frame, 11 × 11 blocks, standing upright next to the arrival point like a ruined gate. The child fills it one glowing **number block** at a time. Each block is one cell of the 10 × 10 table, with its product engraved. Full rows are **crafted** into place. When all 100 cells are in, the frame becomes the **חומת הכפל** (working name, hebrew-expert to finalize), a glowing wall that lights up the island at night. Once every block reaches gold, a beacon beam rises from it into the sky.

The child should feel: *I built the whole times table with my own hands, and it is the biggest thing on my island.*

### 1.2 The cells and how they map onto fact items

| Cells | Count | Source |
|---|---|---|
| Row 1 and column 1 (1×1 … 1×10, 2×1 … 10×1) | 19 | **Foundation**, given free on the first visit to the frame, together with a 3-fact intro hop (`1×7`, `1×3`, `1×10`, `fact-choose`, not recorded as mastery). Decision: ×1 teaches nothing to practise, but a table with holes in row 1 would feel broken. Giving the foundation free makes the frame look started at once (endowed progress). |
| 2…9 × 2…9 | 64 cells, 36 fact items | the existing `f-AxB` items (smaller factor first) |
| 10 × 2…9 and 2…9 × 10 | 16 cells, 8 items | the existing anchors `f-10xN` |
| 10 × 10 | 1 | **Request → math-expert:** add the anchor `f-10x10` to group A (it is the easiest confidence builder there is, and the table can't be completed without it). |

- **Mirror twins.** One fact item fills **both** of its cells (3×7 and 7×3). When a block lands, its twin flies across the diagonal and lands a beat later with the same sound one octave up. The diagonal (squares) glows faintly. Decision: this is the honest item model (ADR-0046: a×b and b×a are one item). It also turns commutativity into something the child can see, and it halves the grind.
- So there are 45 fact items behind 81 practised cells.

### 1.3 Block tiers come from mastery, never from an inventory counter

A cell's look is a **pure function of the fact's `ItemProgress`** plus one remembered best tier. Fact blocks are not inventory items. They can't be bought, traded, dropped, or crafted from materials. Decision: this is the anti-farming core. The only way to fill the table is to know the facts, and the only way to make it glow is to still know them days later.

| Tier | Look | Condition (from `ItemProgress`) | Typical effort |
|---|---|---|---|
| 0 empty | dark socket, product hidden | unseen | — |
| ½ shard | the socket shows a crack of light, 1 or 2 shards | seen, level 1 (one or more correct, not yet learned) | first correct answer |
| 1 **stone** | engraved number-stone, warm sandstone | level ≥ 2 (learned) | about 4 correct answers, or 1 fast-tracked answer |
| 2 **iron** | polished, metal rim, soft blue glow | box ≥ 2 (survived an on-time 1-day review, then a 2-day review) | about 3–4 days |
| 3 **gold** | gold, glows at night, slow shimmer | box ≥ 4 (survived the 4-day and 8-day reviews on time) | about 2–3 weeks |

- `bestTier` is stored per fact and never goes down. Decision: a child never loses a block they earned.
- **Cracked**: a cell with `bestTier ≥ stone` whose fact is now below level 2 (a miss demoted it, since `DROP_FROM_LEVEL = 2`). It keeps its tier colour, shows a crack overlay and dims, and a small hammer icon appears on the table screen. It is repaired when the fact gets back to level 2 (two correct answers in any context except recovery), with a "ting" and the crack sealing shut. Decision: the table turns a forgotten fact into a repair job, not a loss. It also points the child straight at the facts that need practice.
- Box advances are on time only (unchanged Leitner rule), so extra drilling cannot speed up iron or gold. The child can make stone faster by practising, and that is real learning.
- Recovery (golden apple) records no mastery, so it never changes a cell.

**Request → lead (`types.ts`, ADR) + phone-dev (migration):** `IslandState.math.table: { bestTier: Record<FactItemId, 0|1|2|3>; rowsCrafted: number[]; foundationGiven: boolean; frameSeen: boolean }`. When an existing save migrates, `bestTier` comes from current progress, so a child who already knows facts sees a half-full table on day one (a "welcome back, look how much you built" moment).

### 1.4 Rows: crafting the table together

- Row N (N = 2…10) is **ready to craft** when all 10 of its cells are at tier ≥ stone and none is cracked.
- Crafting happens at the crafting table, in a new tab **לוח הכפל** next to the recipes. The recipe shows the row's 10 blocks. Tap "יוצרים שורה" to start the **row challenge**:
  - 3 facts from that row at `fact-type` (weakest first, then due, never the same item twice), untimed, hearts **not** at stake (crafting context), mastery recorded normally (on-time box rules apply, so it is fair practice and not a box farm).
  - Pass at **2 of 3**. A miss shows the right answer and the cell cracks if it demotes. After a fail the child can retry once immediately with new facts. After a second fail the row waits until the next mining round ("השורה מחכה לסיבוב הבא"). Decision: a gate must be real, but a gate that slams twice in a row is frustrating.
- On success: the 10 blocks lift off the table screen, spin into a line, fuse with a rising chord, and the row **slides into the frame** on the island (camera cut to the frame, dust puff, screen shake for rows 5 and 10).
- Rows can be crafted in any order. Fact groups make the natural order: **rows 2, 5, 10** become possible with group A, **3, 4** with B, **6–9** with C.

### 1.5 Rewards: something every few rounds, something big every week

| Moment | Reward | Reason |
|---|---|---|
| Any fact answered right for the first time | a shard of light appears in its socket. On the table screen and in the round summary the socket pulses: "+1 רסיס לוח הכפל" | per-answer feedback, even before a block exists |
| A fact becomes learned (stone) | the block appears with its twin, toast "אבן חדשה ללוח: 6 × 7 = 42" in the round summary. The XP bar does not change (no extra XP) | the main reward beat. At ~1–2 facts per round (2 in valley, plus §1.6) a new block lands about every 2 rounds |
| A fact reaches iron / gold | a small upgrade sparkle on the next visit, counted in the summary ("3 אבנים התחזקו") | rewards coming back on later days, the streak loop |
| Row crafted | +1 emerald, the row's **10 number-lamp blocks** added to the inventory as placeable light blocks (they glow at night, so they are useful against creatures), achievement for the first row | rows are the medium-term goal (about one or two per week) |
| Rows 2, 5 and 10 all crafted | the frame gets a carved crown on top; skin accessory "כתר המספרים" (cosmetic hat) | the group A "you can count by 2, 5 and 10" milestone |
| Full table (100 cells, all rows crafted) | skin `table-master` (working "אדון הלוח"), +3 emeralds, achievement `table-complete`, the frame becomes the **wall**, and at night it lights the island like a lantern | the long-term monument (an average child gets there in about 3–5 weeks) |
| All 100 at gold | achievement `table-gold`, a **beacon beam** in the sky over the math island, also visible as a glowing dot on the map tab | the mastery trophy. It needs weeks of spaced reviews and can't be rushed |

**Request → lead:** `AchievementId` `table-first-row`, `table-complete`, `table-gold`; `SkinId` `table-master`; cosmetic hat slot `number-crown` (or a skin variant if hats don't exist); `BlockId` `number-lamp-N` (or one `number-lamp` block with a digit property).

Economy check: 9 rows × 1 + 3 = 12 emeralds over about a month. That is under the 2/day budget of ADR-0050, so it doesn't inflate the shop.

### 1.6 Practising for the table: the row ride

- On the table screen, tap any row header to start a **row ride**: the minecart ride (phase 1 §7.2), 6 facts from that row (unlearned and cracked first, then due, then weakest), untimed, hearts not at stake, mastery recorded normally (on-time boxes only).
- Rides give XP (+1 per fact, as now) and heart points as now. **Material drops only on the first 3 rides each day** (common ×2 per correct, the fact half-drop). After that a ride gives table progress only. Decision: the table is the reward for drilling facts, and that drilling is what we want. Material farming is capped like ore spots.
- A goal chip on the math island shows the closest row: "עוד 2 אבנים לשורת ה־5". Goal order (phase 1 §5.3): after "boss almost ready" and before "mine": **row ready to craft** > **cracked block to repair** > **closest row**.
- The fact slot in a mining round prefers facts from the **closest unfinished row** (tie-break inside the existing "in progress" and "new" fact rules, never instead of a due fact). Decision: the round quietly helps the child's chosen goal without breaking the scheduler.

### 1.7 Table screen UI (screens-dev; block-artist for blocks)

- Opened from the frame on the island (tap it), from the goal chip, and from a new HUD shortcut on the math island (a small grid icon next to the inventory).
- An 11 × 11 grid fits 360 px wide: cell 28 px, header 28 px, gap 2 px gives 338 px. Headers 1–10 on the top and the side in pixel font. Numbers are digits, which are fine under the Hebrew-only rule. **Request → math-expert/hebrew-expert:** confirm the direction of the column header for Israeli classrooms (1 at the right edge under RTL, or LTR like the printed table). The grid follows that answer.
- Tap a cell: a zoom card with the fact (`6 × 7 = 42`, or `6 × 7 = ?` for unseen cells), its tier, and "תרגול השורה" (start the row ride).
- At the top: a progress bar "62 / 100 אבנים", tier counts (stone, iron, gold) as three small block icons with numbers, and the crafted rows as a small row of ticks.
- New blocks since the last visit land in a fly-in animation when the screen opens (one by one, 80 ms apart, capped at 2 s), never silently.

### 1.8 Interaction with the rest of the island

- Bosses: once **3 or more rows** are crafted, the math boss warm-up grows from 2 facts to **3**, so up to 3 sparks. Warm-up facts come from crafted rows first. Decision: the table should matter in the exciting moments, but it must never decide a fight on its own (sparks only absorb heart loss, never a miss for the win rule).
- Night: a cracked fact also enters the night like any miss (unchanged). Defeating that creature counts toward repairing the crack.
- Parents: the existing 2–9 heat map is the same data. **Request → screens-dev:** add a "show the child's view" button that opens the table screen read-only.
- Tests (mine, next): `tests/unit/core/fact-table.test.ts` covers the tier from progress, `bestTier` never decreasing, crack and repair, row readiness, the row challenge pass rule and retry gate, the ride drop cap per local day, mirror mapping for all 81 cells plus the 19 foundation cells, and a pacing simulation (average child: full stone table in ≤ 35 days of one session a day, gold ≥ 21 days).

---

## 2. Fun formats for the new skills

The phase 1 rule holds: every correct input makes something visibly break, fill or move within 100 ms, and every finished exercise ends with a small payoff. All inputs are taps or the in-game keypad. Nothing opens the phone keyboard.

### 2.1 Area and perimeter: חוות הגדרות (fences and floors)

The worksheet's own line is "השטח בפנים וההיקף בחוץ" (area is inside, perimeter is outside). The game makes that physical: **a fence (wood) goes around the plot, tiles (floor) go inside it**. The two never look alike, which targets the area-versus-perimeter mix-up directly.

| Level (working) | Game | Feel |
|---|---|---|
| `ap.1` perimeter on a grid | A grass plot on a block grid. The child taps each side to **build its fence**. Each side builds post by post (a "tock" per block) and shows its length. Then they type the total. | counting becomes building |
| `ap.2` area on a grid (rows × columns) | **Floor tiling**: each tap lays a whole row of tiles with a slap sound. The counter skip-counts (4, 8, 12…), then the child types the area. | the link to the times table is visible, and the cell of the table glows if that fact is in the table |
| `ap.3` from side lengths, no grid, units | Only the side labels (6 ס"מ, 2 ס"מ). The child types the number, then taps the unit block (ס"מ or סמ"ר). After the answer the grid tiles in as proof (as symbol fractions flip to a picture). | a unit slip is a **nudge, no try used** ("כמעט! שטח נמדד ביחידות ריבועיות") |
| `ap.4` squares, missing side | "The fence is 20 long, it's a square, how long is a side?" The fence posts are shown, one side is blank. | reverse thinking |
| `ap.5` compare and combine | Two pens side by side ("which has the bigger area / the longer fence?"). Join two rectangles ("is the new area the sum?"). "Length is 3 times the width". | the worksheet's challenge items |
| `ap.6` **build to order** (solo, open answer) | "Build a pen with area 12 and the shortest fence". The child drags one corner on the grid to resize; area and fence update live. Any rectangle that fits is right. | the most "Minecraft" exercise, a design challenge. **Request → math-expert:** a checker that accepts any valid rectangle |

The payoff: a finished pen gets an animal (a blocky sheep or a chicken) that hops in. After 3 pens in a round, the round summary shows a small farm.

### 2.2 Polygon diagonals: מקדש הקרניים (light beams between corners)

A polygon is a temple floor with a **crystal on every corner**. The child taps two crystals and a beam of light fires between them.

| Level | Game | Feedback |
|---|---|---|
| `dg.1` is it a diagonal? | A dashed segment is shown. Tap "אלכסון" or "לא אלכסון". If it is not a diagonal, a second tap picks the reason from 2–3 picture cards (it is a side; it doesn't end at a corner; the corners are neighbours). | after the answer the segment either lights as a beam (a diagonal) or fizzles against the wall (a side) |
| `dg.2` all diagonals from the marked corner | Tap every crystal the marked crystal can reach. Each correct tap fires a beam. A neighbour corner flashes "זה קיר", which is a nudge, not a miss. When all n−3 beams are fired the floor splits into glowing triangles. | the count n−3 is discovered, not told |
| `dg.3` which shape has no diagonal? | 4 shapes; the triangle. After the answer, the beams try and fail on the triangle (comic "boing"). | |
| `dg.4` split the hexagon | "Draw one diagonal so the hexagon becomes a triangle and a pentagon". Tap two crystals. Any correct split counts. | the temple doors open |
| `dg.5` sides: opposite and adjacent | Tap the side opposite the glowing one, or a pair of adjacent sides (they light as a rope). | |
| `dg.6` all diagonals (challenge) | Fire every diagonal of a pentagon or hexagon. The counter counts down "עוד 4". | perfect for a boss finisher |

Diagonals are tap-only and the gentlest new skill. They need no arithmetic, so they are a safe place for a child who is stuck on multi-digit work.

### 2.3 Multi-step word problems: כפר הסיפורים (villager stories)

A villager walks up with a problem from their life. The worksheet's problems become villagers: the orchard keeper ("84 rows, 23 trees each"), the card collector, the gardener with wilted flowers, the furniture buyer.

- The story is a speech bubble with short sentences and a **read-aloud button** (TTS, phase 1 rules). The numbers sit in big blocks inside the text.
- **Plan, then compute.** The child builds the solution as a small chain of exercise cards:
  - `guided`: the steps are pre-split ("קודם: כמה קלפים נשארו?") with the operation shown. The child computes each step in the existing column or tower game.
  - `plain`: per step, the child taps the operation block (+ − × ÷) and the two number blocks from the story. Then they compute. A wrong operation is a nudge with a picture hint (gave away → fewer), not a miss.
  - `solo`: the child picks the numbers and operations from all story blocks with no step labels. One wrong plan counts as a miss.
- Comparison questions ("who drove farther?") end with tapping the villager who is right.
- **The payoff is the story coming true.** The orchard keeper's 1,932 trees appear as a little orchard on the island (a decorative row of trees). The card collector throws confetti cards. The answer becomes the reward, which ties meaning to the number.
- Outcome rule (phase 1 §0.1): the exercise is correct if every step is correct with ≤ 1 wrong digit in total and no digit revealed. A heart is lost at most once per problem.

### 2.4 Order of operations: מכונת המיזוג (the merge machine)

The expression is a row of number blocks and operator blocks on a conveyor (`80 − 5 × 6 + (18 : 3)`). Brackets are glass cages.

- The child taps the operator to do **first**. The two neighbours slide together, the child types the result on the keypad, and the three blocks fuse into one (a "chunk" sound). Repeat until one block remains.
- A wrong first choice (left to right instead of × first): the blocks shake and the rule appears as an icon ("סוגריים → כפל וחילוק → חיבור וחיסור"). In guided and plain this is a nudge; in solo it is a miss.
- Payoff: the final block drops into a chute and pops out as a gem.

### 2.5 Rounding and estimation: מסילת העיגול

- **Rounding**: a number rides a cart on a rail between two stations (48,000 and 49,000). The child taps the station it rolls to. Afterwards the cart rolls downhill to the nearer station with a whoosh. The row of stations changes per place value (tens, hundreds, thousands, ten-thousands), as on the worksheet table.
- **Estimate before multiplying** (towers, new step on `mul.3`/`mul.4` at `plain` and up): before the tower is built, the child picks one of 3 estimates (`700 × 80 = 56,000`). After the tower is finished, a dotted line at the estimate height shows how close the tower came. A good estimate gives +1 common drop. A bad estimate only shows the gap; it is never a miss. Decision: the worksheet asks for the estimate, but punishing it would double the cost of the hardest exercise in the game.

### 2.6 Harder fractions (in wells, see §3)

| Level | Game |
|---|---|
| `cmp.5` order 4 fractions | Four water bars. Tap them from smallest to largest; each lines up on a shelf with a rising pitch. Same denominator first, then the same numerator (unit fractions: "the bigger the denominator, the smaller the piece"). |
| `cmp.6` compare against one half | A glowing **half line** is drawn across both bars. The child first taps "above or below half" for each one, then compares. It disappears at `solo`. This is exactly the worksheet's hint. |
| `cmp.7` mixed comparisons | Zero numerators, fractions equal to 1 (7/7 vs 4/4), different numerators and denominators. |
| `fsub.1–2` subtraction, same denominator | **Draining the well**: water flows out through a tap. The child types the remaining numerator. `fsub.2` includes a whole minus a fraction (1 − 3/8). |
| `fconv.1` improper to mixed | "How many full buckets?" 11/4 of water pours into buckets of 4/4. The child types the wholes, then the leftover. It reuses the overflow animation. |

---

## 3. Where it lives, bosses and pacing

### 3.1 Map: the fork rejoins, then three new biomes

```
quarry → canyon → valley → ┬ towers ┬→ farm (חוות הגדרות) ─┐
                           └ wells  ┴→ temple (מקדש הקרניים)┴→ village (כפר הסיפורים)
```

| # | Id (working) | Skills | Unlocked by | Boss (working names, hebrew-expert to finalize) |
|---|---|---|---|---|
| 5a | `farm` | `ap.1–6`, rounding `rnd.1–2` | the **towers** boss (area needs multiplication) | **השור המשתולל**: a blocky bull that smashes fences. Each correct answer rebuilds a section; at 4 of 6 it is fenced in and calms down (it ends happy, as a farm animal, never hurt) |
| 5b | `temple` | `dg.1–6` | the **wells** boss, or the valley boss plus 7 days, whichever comes first | **אורגת הקורים**: a spider that weaves false lines between the crystals. Each correct beam burns one web |
| 6 | `village` | word problems `wp.1–5`, order of operations `ops.1–3`, estimate-first mul | **both** farm and temple bosses | **הסוחר הערמומי**: a trickster merchant who gives wrong totals. Each correct answer exposes a trick; at the win the villagers cheer and ring the bell. Final win: achievement `math-island-complete`, skin `village-hero` |

- Decision: temple has a time-based back door because diagonals need no arithmetic. A child stuck on fractions should still reach the gentlest geometry. Farm requires towers because area is multiplication.
- Village is the capstone because word problems combine everything. It is also the 4th-grade test-day skill.
- **Request → lead:** `MathBiomeId` `farm | temple | village`, `MathBossKind` `raging-bull | web-weaver | trickster-merchant`, `unlocks` with an "all of" rule for village, skins `fence-builder`, `beam-keeper`, `village-hero`, achievement `math-island-complete`, new `BlockId`s `fence`, `hay`, `crystal`, `temple-stone`, `market-stall`. **Request → world-dev/block-artist:** palettes (farm: golden fields and wooden fences; temple: dark stone with cyan crystals; village: market awnings and lanterns).

### 3.2 New levels inside existing biomes

- **wells** gains `cmp.5–7`, `fsub.1–2`, `fconv.1` after `fadd.3`.
- **towers** gains the estimate step on `mul.3`/`mul.4` (a step, not a level) and `div.1` (division as a missing factor, from the "2,800 exercises, 40 per page" problem; **Request → math-expert** to decide whether it belongs here or only inside word problems).
- **canyon and valley**: the existing `add.6`/`sub.6` already reach 100,000. Add `sub.7` (6-digit minuend such as 130,097 − 48,539, from the worksheet) to valley.
- **The boss awakens.** If a biome's boss was beaten and new levels appear in it, the biome shows a ✨ "חדש" dot and the boss returns **in a stronger form** (gold trim, one size bigger, the same name plus "הגדול/ה"). It becomes ready again under the phase 1 readiness rule for the new levels only. The fight is 6 exercises with at least 3 from the new levels. A win gives +2 emeralds and an apple (no second skin). Decision: a child who already beat wells must not find new content hiding behind a defeated boss; a rematch is the block-game way to say "there's more".

### 3.3 "Too easy": the challenge gate (קפיצת יהלום)

He already finds the island easy, so phase 2 must not make him grind through levels he knows.

- Every biome card on the map (not yet beaten, not the current boss) gets a **diamond-pickaxe challenge**: 5 exercises, one from each of that biome's hardest levels at `solo`, timed by the normal fuse, hearts not at stake.
- 5/5 or 4/5: every level in the biome whose exercise was right is marked learned (level 2, box 1), the boss becomes ready, and a big "קפצתם!" banner plays. 3/5 or less: nothing is lost; the right answers count as normal mastery, and the challenge reopens after one round in that biome.
- Once per biome per local day. Never for facts (the table must be earned fact by fact).
- Decision: the fast-track already does this per exercise; the gate does it per biome so a strong child reaches the new content in one session. **Request → tester:** `math-pacing.test.ts` gets a "strong 4th grader" profile who reaches `village` in ≤ 10 sessions.

### 3.4 Rounds, bosses and timers for the new games

- A round stays 4 level slots + 1 fact slot (valley 3 + 2). **village: 3 level slots + 1 fact**, since a word problem takes 1–3 minutes; the round still lasts about 3 minutes.
- Boss fights (2–3 warm-up facts + 6 exercises, win at 4, as now):

| Biome | 6 exercises (easy → hard) |
|---|---|
| farm | ap.1, ap.2, rnd.1, ap.3, ap.5, ap.6 |
| temple | dg.1, dg.3, dg.2, dg.5, dg.4, dg.6 |
| village | ops.1, wp.1, ops.2, wp.3, ops.3, wp.5 |

- Timer keys and expected time (new rows for §4.2 of phase 1, limit = max(minInitial, 3 × expected)):

| Key | `expected` | `minInitial` | floor |
|---|---|---|---|
| `fence-floor` | 10 s + 3 s per side or row | 40 s | 15 s |
| `beam` | 4 s per required beam | 30 s | 10 s |
| `rounding` | 6 s | 25 s | 8 s |
| `ops-chain` | 8 s per operator + 4 s per digit typed | 45 s | 25 s |
| `story` | read-aloud length + 15 s per step + the column/tower time of each step | 90 s | 45 s |
| `frac-order` | 12 s | 35 s | 12 s |

- **Story problems are never timed in a fast night creature** (they are too long for a fuse in the dark). In the village boss they are timed with the generous `story` key.
- Drops: tiers continue the phase 1 table. ap.1–2, dg.1–3, rnd.1 tier 1; ap.3–4, dg.4–5, cmp.5–6, fsub.1 tier 2; ap.5, dg.6, cmp.7, fsub.2, fconv.1, ops.1–2 tier 3; ap.6, ops.3, wp.1–3 tier 4; wp.4–5 tier 4 (5 at solo). Word problems give **common ×5** per correct (they take 2–3 exercises' time). XP: word problems +4, ops +3, others +2.

### 3.5 Pacing targets (to be guarded in tests)

| Child | First phase 2 content reached | Each new biome boss | Full stone table |
|---|---|---|---|
| strong (uses the challenge gate) | session 1 | 2–3 sessions | 2–3 weeks |
| average | 1–2 weeks | 1 week | 4–5 weeks |
| struggling | temple via the back door in about 1 week | 2–3 weeks | 6–8 weeks, with the table as the main motivator |

Every session, every child should see: at least one new or upgraded table block, one finished game payoff, and one goal chip that is 1–2 rounds away.

---

## 4. Requests to other owners (summary)

| Owner | Request |
|---|---|
| lead (`types.ts`, ADRs) | `table` state (§1.3); new biome, boss, skin, block and achievement ids (§1.5, §3.1); "all of" unlock rule; an ADR for the table monument and its anti-farming rule, and one for the challenge gate and boss awakening |
| math-expert | `f-10x10`; ladders, generators and checkers for `ap`, `dg`, `rnd`, `ops`, `wp`, `cmp.5–7`, `fsub`, `fconv`, `div.1`, `sub.7`; open-answer checkers (`ap.6`, `dg.4`); the estimate step; `expected(ex)` inputs; table column direction |
| hebrew-expert | names for the wall, the new biomes, bosses and skins; the villager story texts in short sentences; the nudge lines |
| screens-dev | table screen (§1.7), row challenge and ride, the six new games (§2), challenge gate UI, the "awakened boss" card |
| world-dev / block-artist | the frame and the wall with tiers, mirror-twin flight, number lamps, the beacon beam; three new biomes; pen animals, the orchard and the other story payoffs |
| sound-designer | the block-landing octave pair, row fuse chord, fence "tock", tile slap, beam zap and fizzle, merge "chunk", cart whoosh, the drain sound |
| phone-dev | save migration: `bestTier` from existing progress, foundation given flag |
| tester | e2e: table fills on learn, crack and repair, row craft, ride drop cap; pacing profiles of §3.5 |
| game-designer (me, next) | `src/core/fact-table.ts` (tiers, cracks, rows, row challenge, ride cap), the round's closest-row tie-break, boss awakening, challenge gate, the new biome rows in `math-progression`, tests first in `tests/unit/core/`, and the matching rows in `game-rules-tuning.md` |
