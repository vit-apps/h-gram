# h-gram math phase 2 + advanced spelling: build plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal.** Two parallel tracks the user asked for on 2026-12-23. The third track, the English island, is a concept only (`design/specs/english-island-concept.md`) and nothing of it is built in this run.

1. **Math phase 2.** "Normal questions" from the school worksheets in `input/` (the December test prep, fractions, area and perimeter, diagonals), plus the special block: **parts of the multiplication table that the child crafts into a full table**.
2. **Advanced spelling.** Harder exercises and new games: the **citadel** (מצודת האתגרים), with six stations, named-misconception distractors and step-A content in the bank.

Fun is requirement #1. The failure mode is "the kids won't like it". The user's concrete complaint is "too easy", so the plan also has a way to skip ahead: the jump challenge.

**Release gate.** The build goes to `docs/preview/` only. Nothing goes live without the user's explicit approval (`/promote`).

**Architecture in one paragraph.** The save becomes **v3**: three shared top-level sections are added (`table`, `citadel`, `mathGates`), and the math island may hold four new biomes. Everything else is unchanged, including the swap model (ADR-0045). Math phase 2 adds seven skills and seven games.
- The four "parts-based" games (`rect`, `poly`, `round`, `word`) share one answer shape (`MathPart[]` → `PartValue[]`) and one live check (`ctx.math.checkPart`). That way four generator tasks and four UI tasks need no shared code beyond the contract.
- The other new games are `order`, `table` and `ops`.
- Every phase-2 game file exports its own host texts (`MathGameMeta`), so `overlay.ts` is not touched by seven UI tasks.

The citadel is a set of word-island screens. Its stations plug into one host through `StationFactory`, which mirrors the math host. The puzzles are pure core builders (`src/core/citadel/*.ts`) fed by content modules (`src/content/citadel/*`). The citadel's items are reachable by `ContentRegistry.get()` and `citadel()`, but are **not** in `all()` or `byBiome()`. So every existing word pool stays byte-for-byte the same. The word ladders (`WORD_LADDER`, `SENTENCE_LADDER`) are not changed: a saved `level` is an index into them.

**Tech stack.** Unchanged, and no new dependencies.

**Specs (read first):**
- `design/specs/math-phase2-pedagogy.md` (math-expert): the worksheet catalogue, ladders, checkers, misconceptions and oracles. **It decides the level ids and checking rules.**
- `design/specs/math-phase2-gameplay.md` (game-designer): the table monument, fun formats, biomes, bosses, the jump challenge, pacing. **It decides the rules, numbers and rewards.**
- `design/specs/spelling-advanced-pedagogy.md` (hebrew-expert): the ladder above grade 5, misconceptions, content.
- `design/specs/spelling-advanced-gameplay.md` (game-designer): the citadel.
- Conventions and earlier contracts: `design/plans/2026-12-21-math-island-plan.md`, `design/plans/2026-12-13-h-gram-build-plan.md`, `.claude/team-brief.md`.

**State when this plan was written.** Task T0 (contracts, signature stubs, save v3 with migration) is **done**:
- `npm run typecheck`, `npx vitest run` (129 files, 3,681 tests, 1 skipped guard) and `node scripts/check-no-latin.mjs` are green.
- `npx vite build` succeeds.
- 52 files carry the marker `PLACEHOLDER(p2)`. Each build task removes its own markers, and the guard in `tests/unit/app/no-placeholders.test.ts` is switched on in L2.

---

## 0. Reconciling the four specs (calls made by the lead)

The two math specs and the two spelling specs were written in parallel and disagree in places. This table is binding. A later change needs an ADR.

| # | Conflict | Call | Why |
|---|---|---|---|
| 1 | Level ids: `ap.* dg.* rnd.* wp.* fconv.*` (gameplay) vs `rect.* poly.* round.* word.* fmix.*` (pedagogy) | **Pedagogy ids.** Gameplay's names map as `ap→rect`, `dg→poly`, `rnd→round`, `wp→word`, `fconv→fmix`, `div.1→`the `fact-divide` form | math-expert owns ladders (CLAUDE.md) |
| 2 | `cmp.5` = "order 4" (gameplay) vs "wholes and zero" (pedagogy) | Pedagogy: cmp.5 wholes/zero, cmp.6 compare to ½, cmp.7 sign form, **cmp.8 order** | same |
| 3 | Phase-2 fractions: appended to `wells` (gameplay) vs a new biome `falls` (pedagogy) | **New biome `falls` (מפלי השברים)**, opened by the wells boss | wells already has 7 levels; 11 more would make a 6-exercise boss meaningless |
| 4 | New biome names: `farm/temple/village` vs `fields/forge/village` | **`farm` (חוות הגדרות), `temple` (מקדש הקרניים), `village` (כפר הסיפורים)**, plus `falls` | gameplay owns biomes; hebrew-expert finalizes the Hebrew in HE1 |
| 5 | Temple unlock: wells boss, or valley boss + 7 days (gameplay) vs fields boss (pedagogy) | **The valley boss opens towers, wells AND temple** | diagonals need no arithmetic (gameplay's own reason). The 7-day back door needs a beaten-day timestamp in the save for little gain. |
| 6 | Farm unlock: towers boss (gameplay) vs "from day one" (pedagogy Q2) | **The towers boss** (default); Q2 goes to the user (§F) | area is multiplication |
| 7 | Village unlock | **`requires: ['farm', 'temple']`** (all of) | gameplay |
| 8 | Rounding: in `towers` (pedagogy) vs in `farm` (gameplay) | **towers**: `mul.5, round.1, round.2, round.3, mul.6, round.4` | the estimate links round.4 to mul.6 |
| 9 | The 10 × 10 cell and the ×1 cells: `f-10x10` + free foundation (gameplay) vs two "rule cards" (pedagogy) | **Gameplay**: `f-10x10` is a fact item (group A). Row 1 and column 1 (19 cells) are a free foundation on the first visit, and row 1 counts as crafted. | fewer concepts; the endowed-progress reason |
| 10 | Crafting a row: 3 facts at `fact-type` (gameplay) vs a skip-counting row with blanks (pedagogy) | **Pedagogy's `table` game, form `row`**: the row as skip counting with 3 blanks (weakest facts). Gameplay's rules apply: pass at 2/3, retry once, then the row waits for the next mining round, untimed, hearts not at stake, each blank recorded as a normal practice of its fact. **The full table**: once all 10 rows are crafted, the final `window` challenge (4 blanks, pass 3/4) turns the frame into the wall. | skip counting *is* the table's structure, and is more fun than 3 loose facts |
| 11 | Division facts: a new `FACT_LADDER` step vs a form | **A form**: `FactSpec.form = 'divide'`, generated at the existing `fact-missing` step (the generator picks missing vs divide from the seed). `FACT_LADDER` is unchanged. | a saved fact level is an index into FACT_LADDER |
| 12 | Improper → mixed: a `convert` game vs a one-operand well | **The well**: `WellSpec.op = 'convert'` (`b = {n: 0, d}`, `sum = a`) | gameplay reuses the overflow animation |
| 13 | Order of 4 fractions: a compare form vs its own game | **Its own game `order`** (cmp.8 generates it) | a different interaction (tap in order), so it can be built in parallel |
| 14 | Spelling formats: new `ExerciseType`s in the ladders (pedagogy) vs a parallel citadel track (gameplay) | **The citadel is the vehicle.** The pedagogy formats live in stations: `glue` → bridge, `choose-in-context` → duel, `proofread` → detective, `root-tap` + `family-sort` → forge, `paragraph-dictation` → scroll. **No `ExerciseType` is added and no ladder changes.** | saved levels index the ladders; a parallel track can't break them |
| 15 | Where grade-6 content lives | **Step A** (pedagogy §13: prefixes, plurals, homophones row A, mater edge, finals) goes into the existing bank and biomes with the existing ladders. **Steps B/C** live in `src/content/citadel/*`: grade 6, `track: 'citadel'`, ids `w-adv-*` / `s-adv-*`. | the gameplay spec's "show it now, not after fire" |
| 16 | Paragraphs: a `ParagraphItem` content kind vs scroll content | **`ScrollDef`** (citadel content, sentence ids), not a `ContentItem` kind | a new item kind would ripple through every word switch |
| 17 | Punctuation (`punctuate`), the 7th word biome, the `ap.6` "build to order" drag, `rect.9`, `poly.10`, `fsub.3`, `cmp.9` | **Deferred to phase 2b** | all marked אתגר or optional in the specs; they would add new input kinds (drag, punctuation keys) |
| 18 | "Boss awakening" for biomes that gain levels (valley, towers) | **Built** (`mathGates.awakened` / `rematchWon`, task C-GATES) | otherwise new content hides behind a beaten boss |
| 19 | Save: additive fields in v2 vs a version bump | **v3, with a one-time `backup-v2`.** An older app would accept unknown fields, but its `migrate` would drop a `farm` biome from the math island and then overwrite the save. With the bump, the older app refuses the save and never writes it (ADR-0036 policy). | save safety |
| 20 | The 200,000 cap for add.7 / sub.7 (pedagogy Q1) | **Default: lift it for these two levels only** (the December test does), pending the user (§F) | the user asked for the worksheets' level |

---

## Global Constraints

Everything in the earlier plans' Global Constraints still holds: Hebrew and RTL only; 360×640; no external assets; IndexedDB only; כתיב מלא; only the in-game keyboards; timers rules; ≥ 2,000 seeds per level against an independent oracle; determinism `(itemId, step, seed, variant)`; core never imports `src/math` or `src/content`. In addition:

- **Append only.**
  - Level ids, their params and `order` never change.
  - New levels go at the end of a biome or into a new biome.
  - `BLOCK_IDS` grows at bytes 45..50 only.
  - Saved ladder levels keep their meaning, so no ladder gets a new step.
- **Word pools are unchanged.** `ContentRegistry.all()` / `byBiome()` return exactly what they did. Citadel items enter only through the stations, `get()`, and the night/prune pools in `ui/math-flow.ts` (U-FLOW).
- **Hearts are never at stake in the citadel**, except at the scroll boss. Hearts are not at stake in the row challenge, the row ride or the jump challenge either.
- **Anti-farming.** Table cells are a pure function of fact progress plus `bestTier`. They can't be bought, traded or crafted from materials. Box advances stay on time only. Ride material drops are capped at 3 per local day.
- **Bidi.** `<` and `>` are mirrored in RTL. Every math row is `dir="ltr"` with `unicode-bidi: isolate`, and an e2e test checks the glyph order (U-CMP, E1-P2).
- **Parallel safety.** Every new module exists as a signature stub. **No two tasks edit the same file** (§B). If a task needs a change in a file it doesn't own, it says so in its report; it doesn't edit.
- **Performance.**
  - 30 fps at 4× CPU throttle on both islands, with the table frame and the citadel tower.
  - The bundle stays ≤ 900 KB gzip. Today it is 396 KB, and phase 2 may add ≤ 120 KB.

## Review Focus

These are the inputs most likely to hurt a real child or parent that no feature test naturally covers.

1. **A real v2 save from phase 1.** It has both islands, the math island parked with a night, drops and an order day, word parent lists with recordings, timers, and heartPoints mid-cycle.
   - Expected after loading:
     - every v2 field is deep-equal, and world bytes are identical
     - `backup-v2` is written once and never overwritten, and there is no `corrupt-` copy
     - the first table visit shows the facts the child already knows as lit blocks (`syncBestTiers`, the "welcome back" fly-in)
   - A v3 save opened by the phase-1 app is refused, and `main` is untouched.
   - Tests: `tests/unit/data/save-v3.test.ts` (T0, done), `tests/e2e/migration-v3.spec.ts` (E1-P2).
2. **The table can't be farmed or lost.**
   - A fact demoted by a miss shows a crack and never loses its tier.
   - Drilling the same fact on one day can't reach iron or gold.
   - Rides past the 3rd one in a day give no materials.
   - The recovery apple never changes a cell.
   - A row challenge failed twice waits for the next finished round, and not for a reload: `rowFails` is saved.
   - Tests: `tests/unit/core/fact-table.test.ts` (C-TABLE), `tests/e2e/math-table.spec.ts`.
3. **A right value is never marked wrong.**
   - `2 × (a + b)` as a perimeter
   - `1 3/9` vs `1 1/3`
   - מלבן for a square (a nudge)
   - any valid order of operations in step mode (`36 : 6` or `20 × 3` first)
   - any valid hexagon split
   - the unit given right with a wrong number, or the reverse
   - a mixed number like `1 11/4` (a nudge)
   - Tests: every M-* checker suite; the E1-P2 wrong-tap paths.
4. **Citadel items never leak into word pools**, and a citadel miss survives to the night.
   - A citadel item must never reach a word round, boss readiness, an event, or a quest.
   - A citadel miss is in `pendingMisses`, becomes a mob that night, and is not pruned on world mount.
   - Tests: `tests/unit/content/registry-citadel.test.ts` (HE-CIT), `tests/unit/ui/math-flow-pools.test.ts` (U-FLOW), `tests/e2e/citadel.spec.ts`.
5. **Mirrored signs and long rows at 360×640.**
   - `5/8 < 5/6` must render in that glyph order.
   - These layouts must fit with no scroll and the keypad visible:
     - an ops expression with parentheses (`48 − 3 × (54 : 6) + 5`)
     - a 6-digit subtraction (sub.7)
     - a word problem with TTS
     - a 12-gon is not in scope; the largest polygon is the decagon
   - Tests: `tests/e2e/math-p2-layout.spec.ts` (E2-P2).
6. **Generators never emit a "coincidence" item**, where the misconception value equals the answer. Examples: `ab = 2(a + b)`; `15/4 → 3 3/4` for the swap tag; half-shaded bars in fadd.4; W4 totals equal. Measured over ≥ 2,000 seeds in each M-* suite.
7. **The unlock chain works from a v2 save.**
   - A child with valley and wells beaten gets `temple` and `falls` opened on load. The new biomes appear, and nothing beaten is lost.
   - A child with valley beaten sees the ✨ dot on valley (add.7–sub.8 are new).
   - Tests: `tests/unit/core/math-progression-p2.test.ts` (C-RULES), `tests/unit/core/math-gates.test.ts` (C-GATES).

---

## (A) Contract changes (implemented in T0; exact shapes live in the files)

Lead-owned: `src/core/types.ts`, `src/core/math-types.ts`, `src/core/citadel-types.ts` (new), `src/app/contracts.ts`, `src/ui/screens/math/game-api.ts`, `src/ui/screens/citadel/station-api.ts` (new), `src/app/exercise-bridge.ts`. The shapes below are excerpts; the files are the source of truth.

### A.1 Ids (`src/core/types.ts`, `src/app/contracts.ts`)

```ts
export type Grade = 2 | 3 | 4 | 5 | 6;                       // 6 = "כיתות ה–ו" (citadel items only; parent items stay 2..5)
export type MathBiomeId = 'quarry' | 'canyon' | 'valley' | 'towers' | 'wells' | 'falls' | 'farm' | 'temple' | 'village';
// SpellTag += 'root' | 'binyan' | 'prefix-merge' | 'smichut' | 'possessive' | 'homophone' | 'final-inflect' | 'mater-edge'
// ItemBase += track?: 'citadel'      WordItem += root?: string; family?: string
// SentenceItem += choice?: { index: number; options: string[] }
// MathBlockId += 'cascade-stone' | 'hay' | 'crystal' | 'temple-stone' | 'market-stall' | 'number-lamp'   (bytes 45..50)
// MathSkinId += 'falls-diver' | 'fence-builder' | 'beam-keeper' | 'village-hero' | 'table-master';  SkinId += 'citadel-knight'
// AchievementId += 'table-first-row' | 'table-complete' | 'table-gold' | 'math-island-complete'
//               | 'citadel-open' | 'root-shelf' | 'detective-diamond' | 'arena-500' | 'duel-flawless' | 'scroll-master' | 'gold-seal-25'
// SfxName += 'block-land' | 'row-fuse' | 'fence-tock' | 'tile-slap' | 'beam-zap' | 'beam-fizzle' | 'merge-chunk' | 'cart-whoosh'
//          | 'drain' | 'hammer' | 'bridge-block' | 'lava-plop' | 'case-closed' | 'combo' | 'lantern-out'
// MathBossKind += 'mist-serpent' (falls) | 'raging-bull' (farm) | 'web-weaver' (temple) | 'trickster-merchant' (village)
// BossKind += 'ink-dragon' (the citadel scroll)
// WorldTap += { kind: 'table' } | { kind: 'citadel' };  WalkTarget actor += 'table' | 'citadel'
// ScreenId += 'math-table' | 'math-jump' | 'citadel' | 'citadel-station'
```

The 11 achievement rules are already real in `core/progression.ts`. For example, `TABLE_FACT_COUNT = 45` for `table-gold`, and a duel tier with 3 stars counts as a flawless 5–0.

### A.2 Math items and exercises (`src/core/math-types.ts`)

- `MathSkill += 'fsub' | 'fmix' | 'round' | 'rect' | 'poly' | 'ops' | 'word'`.
- `MathBiomeDef.requires?: MathBiomeId[]`: the "all of" rule. A biome with `requires` is in no `unlocks` list, and `winMathBoss` checks it after every win.
- `MathTimerKey += 'frac-order' | 'frac-convert' | 'rounding' | 'area-perimeter' | 'polygon' | 'order-ops' | 'word-problem' | 'table'`. Fraction subtraction stays on `frac-add`.
- **Extended phase-1 specs. Every new field is optional, so phase-1 generators and specs are unchanged.**
  - `ColumnSpec`:
    - `blanks?: { row: 'top'|'bottom'; col; digit }[]`. With blanks, the result row is pre-filled and the child enters exactly the blanks, ones first. `MathAnswer.digits` holds the blank digits in that order.
    - `plainSign?: boolean`
  - `FactSpec.form += 'divide'`. `hidden` is the answer factor, and the other factor is shown as the divisor.
  - `TowerSpec.estimate?: { value; factors: [n, n]; options: number[] }`. `MathAnswer.tower.estimate?` never decides correctness.
  - `CompareSpec`:
    - `form?: 'pick' | 'sign'`, with `>` ⇔ `'left'`, `<` ⇔ `'right'`, `=` ⇔ `'equal'`
    - `halfLine?: boolean`
  - `WellSpec`:
    - `op?: '+' | '-' | 'convert'`
    - `aWhole?: number`
    - `ask?: 'picture'`
    - `fields: WellField[]`, where `WellField = 'whole'|'n'|'d'|'an'|'ad'|'bn'|'bd'`
    - `MathAnswer.well.addends?`
  - `CellRef += { row: 'top'|'bottom'; col }` (missing digits) `| { row: 'part'; col }` (the i-th blank, part or slot).
- **New specs:**

```ts
| { game: 'order'; items: Fraction[]; answer: number[] }                                   // cmp.8, timer 'frac-order'
| { game: 'table'; form: 'row'|'window'; rows; cols; blanks: [r, c][]; answers: number[]; options?: number[][] }
| { game: 'rect'; shape; w; h; unit: UnitFamily; grid; labels: number[]; given: {...}; ask: ...; parts: MathPart[] }
| { game: 'poly'; ask: ...; vertices: GridPoint[]; segment?; marked?; sides?; shapes?; diagonals?; given?; split?; parts: MathPart[] }
| { game: 'ops'; tokens: OpsToken[]; nodes: OpsNode[]; root: number; answer: number; mode: 'step'|'final' }
| { game: 'round'; n; places: (10|100|1000|10000)[]; product?: [n, n]; parts: MathPart[] }
| { game: 'word'; story: { template: 'W1'..'W6'; variant; nums: number[]; names: number[] }; steps; answer; unit: WordUnit; parts: MathPart[] }
```

- **Parts** (rect, poly, round, word):

```ts
type MathTile = { math: string } | { term: string };      // math: digits and signs only; term: a key the game's i18n names
type MathPart =
  | { kind: 'number'; key; answer: number; unit?: UnitTag }
  | { kind: 'tile'; key; options: MathTile[]; answer: number; alsoTrue?: number[] }   // alsoTrue → nudge want-precise
  | { kind: 'vertex-set'; key; answer: number[] } | { kind: 'vertex-pair'; key; valid: [n, n][] }
  | { kind: 'side-pair'; key; valid: [n, n][] } | { kind: 'shape'; key; answer: number };
type PartValue = number | number[] | [number, number] | null;
// MathAnswer += { game: 'order'; order } | { game: 'table'; values } | { game: 'ops'; steps: {node, value}[]; final }
//             | { game: 'rect'|'poly'|'round'|'word'; parts: PartValue[] }
```

- `Misconception` gains every phase-2 tag (§2–§5 of the pedagogy spec, 43 ids). `NudgeReason += 'want-unit' | 'want-proper' | 'want-precise'`. `OpsStepCheck = { valid: true; value } | { valid: false; misconception }`.
- `MathOutcome.partResults?: boolean[]`: table, one per blank; parts games, one per part. `MathOutcome.replayed` is now true when the 🔊 button is used.
- `TableChallengeReq { form; rows; cols; blanks: [r, c][]; seed; step }`: core picks the cells, math builds the exercise.

### A.3 Plug-in contracts

**Math (`src/ui/screens/math/game-api.ts`):**
- `MathGameRegistry` covers all 12 kinds.
- `MathGameMeta<G> { prompt(spec); expected(spec); scene: MathScene; ownCelebration?(spec) }`. Each phase-2 game exports `<game>Meta` next to `create<Game>Game`, and `games.ts` collects them into `PHASE2_META`.
- `phase2Meta(meta, spec)` returns null for the phase-1 games.
- `env.finish({ …, partResults?, misconception? })`. U-HOST shows the `MATH_FEEDBACK` line of the misconception after a miss.
- `env.replayed?()` (optional, so test fakes need nothing).
- The host (`overlay.ts`, T0) already handles the extended phase-1 forms: the prompts and expected texts of fact `divide`, compare `sign`, well `-` / `convert` / `picture`, column blanks and tower estimate. A draining or converting well never triggers the overflow celebration.

**Citadel (`src/ui/screens/citadel/station-api.ts`):**

```ts
interface StationEnv { ctx; stage; station; tier; seed; keyboard(on); lanterns(); loseLantern(): number;
  record(item, outcome: CitadelWordOutcome); fuse(limitMs | null, onTimeout); finish({ completed, correctWords, score?, scrollId?, familyId? }) }
interface StationUi { onText?(value); autoAnswer(correct); solution(): StationTap[]; wrongTap(): StationTap | null; dispose() }
type StationFactory = (env: StationEnv) => StationUi;     // CITADEL_STATIONS_UI in screens/citadel/stations.ts
```

**Content (`ContentRegistry.citadel(): CitadelContent`).** `CitadelContent` is `{ families: RootFamily[]; homophones: HomophoneSet[]; prefixSplits: PrefixSplit[]; scrolls: ScrollDef[]; items: ContentItem[] }` (`src/core/citadel-types.ts`). The puzzle types are in the same file: `BridgePuzzle`, `DuelRound`, `DetectivePuzzle`, `ForgePuzzle`, `ArenaWave`, `ScrollPuzzle`. So are `CitadelWordOutcome = 'produced'|'chosen'|'wrong'|'timeout'|'helped'`, `CitadelRunResult`, `CitadelReward`, `SpellMisconception` (21 rule ids) and `SpellDistractor`.

**Exercise generation (`GenerateCtx.misconceptions?: (item) => SpellDistractor[]`).** The app injects `misconceptionDistractors` from `src/content/misconceptions.ts`. The core uses these distractors before `misspell` (C-GEN). If the field is absent, behaviour is the same as in phase 1.

**World (`WorldView`).**
- `setTableMonument(view: TableMonumentView | null)` and `setCitadel(view: CitadelView | null)`.
- The two view types are in core types.
- `WorldDebug.table?` and `WorldDebug.citadel?` report what was set.
- T0's `view.ts` only stores the views (stub).

**MathRegistry:** `generateTable(req)`, `checkPart(spec, index, value)`, `opsStep(spec, done, tapped)`. The dispatch for every new skill and game is wired in `src/math/index.ts`.

### A.4 Test bridge (`src/app/exercise-bridge.ts`)

`citadelShown({ info, answer, taps, wrongTap, fuse })`, `citadelClosed()`, `currentCitadel()`, `answerCitadel(c)`, `currentCitadelTaps()` and `currentCitadelWrongTap()` exist now. The station host (U-CITHOST) must call them on every step, the same way the math host calls `exerciseShown`.

### A.5 Save v3 (`src/data/save.ts`, `src/data/defaults.ts`, `src/core/state.ts`; implemented and tested)

```ts
interface SaveState { version: 3; …v2 fields…; table: TableState; citadel: CitadelState; mathGates: MathGatesState }
interface TableState { bestTier; shownTier: Partial<Record<FactItemId, TableTier>>; rowsCrafted: number[]; foundationGiven: boolean;
  complete: boolean; rowFails: Partial<Record<number, number>>; rideDay: string | null; ridesToday: number }
interface CitadelState { keys: 0..3; opened; stars: Partial<Record<CitadelStation, [n, n, n]>>; emeraldPaid; recent; dailyFree;
  arenaBest; seals: Record<itemId, CitadelStation[]>; scrollsWon: string[]; families: string[] }
interface MathGatesState { jump: Partial<Record<MathBiomeId, { day; failedAtRound: number | null }>>; rematchWon; awakened }
```

- `validateState` is strict on the three sections:
  - fact keys `f-<2..10>x<2..10>`, tiers 0..4
  - rows 1..10, unique
  - `rowFails` 0..2
  - keys ≤ 3
  - known stations and tiers
  - stars 0..3 in arrays of exactly 3
  - `recent` ≤ 3 entries
  - math biomes only in `mathGates`
- `validateStateV2` and `upgradeV2` are pure and add the defaults only. `upgradeV1` goes v1 → v2 → v3.
- `restoreState` reports `fromV2`, and `loadState` keeps `backup-v2` once.
- `saveState` holds the first v3 write until the backup exists. All IndexedDB reads are issued together, so the transaction never idles between them.
- `migrate` accepts versions undefined, 1, 2 and 3 and repairs the sections entry by entry. It refuses version ≥ 4.
- `importBackup` keeps `backup-v1` or `backup-v2` when it overwrites an old main record.
- `bestTier` is **not** seeded in the migration. Seeding would put game rules into the data layer. The first `syncBestTiers` (C-TABLE, called on math-island load and on every settle) lifts it from progress, and `shownTier` stays behind, so the "welcome back" fly-in still plays.

### A.6 Level ids, biomes and the map (fixed; M-LADDER registers them)

| Biome | Opened by | Levels, in the biome's list order (append only) | Boss | Skin | Blocks |
|---|---|---|---|---|---|
| valley | canyon (unchanged) | … + `add.7, sub.7, add.8, sub.8` | thunder-engine (rematch) | – | – |
| towers | valley | … + `mul.5, round.1, round.2, round.3, mul.6, round.4` | tower-warden (rematch) | – | – |
| **falls** | the wells boss | `fadd.4, fsub.1, cmp.5, fmix.1, fadd.5, fsub.2, cmp.6, fmix.2, fadd.6, cmp.7, cmp.8` | mist-serpent (נחש הערפל) | falls-diver | cascade-stone, water-glass |
| **farm** | the towers boss | `rect.1 … rect.8` | raging-bull (השור המשתולל) | fence-builder | hay, fence |
| **temple** | the valley boss (with towers and wells) | `poly.1 … poly.9` | web-weaver (אורגת הקורים, feminine) | beam-keeper | temple-stone, crystal |
| **village** | `requires: ['farm', 'temple']` | `ops.1, word.1, ops.2, word.2, ops.3, word.3, ops.4, word.4, ops.5, word.5, word.6` (`word.N` = templates W1, W2, W5, W3, W6, W4) | trickster-merchant (הסוחר הערמומי) | village-hero | market-stall |

```
quarry → canyon → valley ─┬─ towers ── farm ─────┐
                          ├─ wells ─── falls      ├─ village (farm + temple)
                          └─ temple ──────────────┘
```

- Orders within a skill continue the phase-1 numbering: `add.7` has order 6, `cmp.5` order 4, and `fadd.4` order 3. The new skills start at 0.
- The **predecessor rule** (a level opens when the one before it in its skill is learned) applies across biomes as before.
- **The fact item `f-10x10`** joins group A (`factId(10, 10)` stops throwing, M-LADDER). After that, the catalog has 45 facts.
- **Level params** live with each generator, keyed by level id: `RECT_LEVEL_PARAMS`, `POLY_LEVEL_PARAMS`, `OPS_LEVEL_PARAMS`, `ROUND_LEVEL_PARAMS`, `WORD_LEVEL_PARAMS`, the extended `TOWER_LEVELS`, `CMP_LEVEL_PARAMS` and `FADD_LEVEL_PARAMS`, and `FSUB` / `FMIX` inside `well.ts`.
- **The column params stay in `ladders.ts`**, as `LevelDef.params`, because that is how phase 1 does it. M-LADDER adds two fields to `ColumnParams`, exactly:
  - `topRange?: Range`: sub.7 has `[100001, 199999]`
  - `blanks?: { count: Range; rows: ('top' | 'bottom')[] }`: add.8 and sub.8 have `{ count: [2, 3], rows: ['top', 'bottom'] }`

  M-COL builds the generator against those field names in parallel.
- **The fight slots** (C-RULES) are 6 exercises per new biome, easy → hard, taken from gameplay §3.4 and translated to the ids above:
  - falls: `fadd.4, fsub.1, cmp.6, fmix.2, fadd.6, cmp.8`
  - farm: `rect.1, rect.2, rect.4, rect.6, rect.7, rect.8`
  - temple: `poly.3, poly.4, poly.5, poly.7, poly.8, poly.9`
  - village: `ops.1, word.1, ops.2, word.3, ops.4, word.5`

### A.7 Core signatures (stubs in T0)

- `src/core/fact-table.ts`:
  - `TABLE` (rowBlanks 3, rowPassAt 2, maxRowFails 2, windowBlanks 4, windowPassAt 3, rideSize 6, rideDropsPerDay 3, bossWarmupRows 3)
  - `cellFact(r, c)` (real: 19 foundation cells, mirror twins, 45 facts)
  - `tierOf`, `syncBestTiers`, `tableView`, `giveFoundation`, `markTableSeen`
  - `rowChallengeReq`, `settleRowChallenge`, `windowChallengeReq`, `settleWindowChallenge`
  - `rowRidePlan`, `rideDropsAllowed`, `noteRide`, `onMathRoundDone`, `closestRow`, `closestRowFacts`
- `src/core/math-gates.ts`:
  - `JUMP` (size 5, passAt 4), `REMATCH`
  - `jumpAvailable`, `startJump`, `settleJump`
  - `refreshAwakened`, `rematchReady`, `rematchPlan`, `winRematch`
- `src/core/citadel.ts`:
  - `CITADEL` (keys, lanterns, open-at bosses, fast lanes, tier rule)
  - `openStations`, `grantCitadelKey`, `canStartRun`, `startRun`, `openTiers`, `suggestTier`
  - `starsFor` (real)
  - `settleRun`, `recordCitadelWord`, `citadelView`, `citadelPool`
- `src/core/citadel/{bridge,duel,detective,forge,arena,scroll}.ts`: `build<Station>(…, tier, rng)` returns the puzzle type of §A.3.
- `src/math/{rect,poly,round,word}.ts`: `gen<X>`, `check<X>`, `check<X>Part`, and `<x>Solution` (real; the hooks' tap source). `src/math/ops.ts`: `genOps`, `checkOps`, `opsStep`. `src/math/table.ts`: `genTable`, `checkTable`. `src/math/compare.ts`: `checkOrder` (stub).
- Content stubs:
  - `src/content/citadel/{families,homophones,prefix-split,scrolls,items}.ts` (empty arrays)
  - `src/content/citadel/index.ts` (real aggregator)
  - `src/content/misconceptions.ts`: `MISCONCEPTIONS`, `REAL_WORDS`, `misconceptionDistractors`
- UI stubs:
  - seven game files with `.css` and `src/i18n/math/<game>.ts`
  - `math-table.ts`, `math-jump.ts`, `citadel.ts` and `citadel-station.ts` screens (registered)
  - six station files with `.css` and `src/i18n/citadel/<station>.ts`
  - `src/i18n/citadel/{common,index}.ts`
  - `src/i18n/math/{gates,feedback}.ts`

### A.8 Placeholders

The marker is `PLACEHOLDER(p2)`. Stub throws carry it in the message, so suites that tolerate parallel stubs can match on `'PLACEHOLDER(p2)'`, as the phase-1 `tryGen` did. Stand-in values carry it in a comment:

| Stand-in | Where |
|---|---|
| art (reused textures and models) | `art/{avatar,blocks,bosses,ui}.ts` |
| sfx blips | `audio/sfx.ts` |
| drops, ore weights, skill tiers, fight slots | `core/{economy,explore,math-economy,math-progression}.ts` |
| timer rows | `core/timer.ts` |
| the world column fill and palettes | `world/math-gen.ts` |
| the frame and tower setters | `world/view.ts` |
| the well picture-field filter | `ui/screens/math/well.ts` |

Two kinds of test filters also carry the marker:
- `tests/unit/art/{art,math-art}.test.ts` (`PHASE2_STANDIN`): ART2 removes them.
- `tests/unit/core/timer.test.ts` (`KEYED`) and `tests/unit/ui/parents/guide-sync.test.ts` (`PHASE1_*`): C-RULES and D2 widen them.

---

## (B) File ownership (phase 2; no file has two owners)

| Task | Owner | Files (create or modify) |
|---|---|---|
| T0 ✔ | lead | the contract files of §A, every stub of §A.7, the sweep, `tests/unit/data/save-v3.test.ts`, `tests/unit/core/phase2-contracts.test.ts` |
| M-LADDER | math-expert | `src/math/ladders.ts`, `src/math/catalog.ts`, `design/specs/math-ladders.md` (phase-2 section), `tests/unit/math/catalog.test.ts`, `tests/unit/math/registry.test.ts`, `tests/unit/math/catalog-p2.test.ts` |
| M-COL | math-expert | `src/math/column.ts`, `tests/unit/math/column-p2.property.test.ts`, `tests/unit/math/column-p2.check.test.ts` |
| M-FACT | math-expert | `src/math/facts.ts`, `tests/unit/math/facts-p2.property.test.ts` |
| M-TOWER | math-expert | `src/math/tower.ts`, `tests/unit/math/tower-p2.property.test.ts`, `tests/unit/math/tower-p2.check.test.ts` |
| M-CMP | math-expert | `src/math/compare.ts`, `tests/unit/math/compare-p2.property.test.ts`, `tests/unit/math/order.property.test.ts` |
| M-WELL | math-expert | `src/math/well.ts`, `src/math/fractions.ts`, `tests/unit/math/well-p2.property.test.ts`, `tests/unit/math/well-p2.check.test.ts` |
| M-ROUND | math-expert | `src/math/round.ts`, `tests/unit/math/round.property.test.ts` |
| M-RECT | math-expert | `src/math/rect.ts`, `tests/unit/math/rect.property.test.ts`, `tests/unit/math/rect.check.test.ts` |
| M-POLY | math-expert | `src/math/poly.ts`, `src/math/polygons.ts` (new: template library), `tests/unit/math/polygons.test.ts`, `tests/unit/math/poly.property.test.ts`, `tests/unit/math/poly.check.test.ts` |
| M-OPS | math-expert | `src/math/ops.ts`, `tests/unit/math/ops.property.test.ts` |
| M-WORD | math-expert | `src/math/word.ts`, `tests/unit/math/word.property.test.ts` |
| M-TABLE | math-expert | `src/math/table.ts`, `tests/unit/math/table.property.test.ts` |
| C-TABLE | game-designer | `src/core/fact-table.ts`, `tests/unit/core/fact-table.test.ts`, `tests/unit/core/table-pacing.test.ts` |
| C-GATES | game-designer | `src/core/math-gates.ts`, `tests/unit/core/math-gates.test.ts` |
| C-RULES | game-designer | `src/core/math-progression.ts` (fight slots, `requires`, unlock on load for v2 saves via an exported `reconcileUnlocks`, 3 warm-ups at ≥ 3 rows), `src/core/math-economy.ts`, `src/core/economy.ts`, `src/core/explore.ts`, `src/core/timer.ts`, `src/core/math-mastery.ts`, `design/specs/game-rules-tuning.md`, `tests/unit/core/math-progression-p2.test.ts`, `tests/unit/core/math-economy-p2.test.ts`, `tests/unit/core/timer.test.ts`, `tests/unit/core/math-pacing.test.ts` |
| C-ROUND | game-designer | `src/core/math-round.ts` (village 3 + 1, sign mix at solo, the closest-row tie-break), `src/core/goals.ts` (table goals, citadel goals, ✨ awakened), `tests/unit/core/math-round-p2.test.ts`, `tests/unit/core/goals-p2.test.ts` |
| C-CIT | game-designer | `src/core/citadel.ts`, `src/core/citadel/*.ts`, `tests/unit/core/citadel/**`, `tests/unit/core/citadel-pacing.test.ts` |
| C-GEN | game-designer | `src/core/exercises/generate.ts`, `src/core/exercises/misspell.ts`, `tests/unit/core/generate-misconceptions.test.ts` |
| HE1 | hebrew-expert | `src/i18n/math/common.ts`, `src/i18n/citadel/common.ts`, `src/i18n/math/feedback.ts`, the phase-2 rows in `src/i18n/he-game.ts` (SpellTag names, ink-dragon, citadel-knight, the 11 achievements: only those rows) and `src/i18n/he-parent.ts` (SpellTag rows only), `tests/unit/ui/i18n.test.ts`, `tests/unit/ui/i18n-math-review.test.ts` |
| HE-WORD | hebrew-expert | `src/i18n/math/word-stories.ts` (new), `tests/unit/ui/word-stories.test.ts` |
| HE-MIS | hebrew-expert | `src/content/misconceptions.ts`, `src/content/real-words.ts` (new), `tests/content/misconceptions.test.ts` |
| HE-A | hebrew-expert | `src/content/bank/*.ts` (step-A items and tags), `tests/content/advanced-bank.test.ts`, `tests/content/bank.test.ts` (counts) |
| HE-CIT | hebrew-expert | `src/content/citadel/{families,homophones,prefix-split,scrolls,items}.ts`, `tests/content/citadel.test.ts`, `tests/unit/content/registry-citadel.test.ts`, `scripts/gen-content-review.mjs` (citadel section) |
| W-P2 | world-dev | `src/world/math-gen.ts`, `src/world/gen.ts`, `src/world/view.ts`, `src/world/table-frame.ts` (new), `src/world/citadel-tower.ts` (new), `tests/unit/world/math-gen.test.ts`, `tests/unit/world/table-frame.test.ts`, `tests/unit/world/citadel-tower.test.ts` |
| ART2 | block-artist | `src/art/{blocks,bosses,avatar,icons,ui,index}.ts`, `src/world/dev-art.ts`, `tests/unit/art/**` |
| SND2 | sound-designer | `src/audio/sfx.ts`, `src/audio/music.ts` (arena loop), `tests/unit/audio/**` |
| U-HOST | screens-dev | `src/ui/screens/math/overlay.ts`, `src/ui/screens/math/overlay.css`, `src/i18n/math/overlay.ts`, `tests/unit/ui/math-overlay.test.ts`, `tests/unit/ui/math-payoff.test.ts` |
| U-COL · U-CART · U-TOWER · U-CMP · U-WELL | screens-dev | each owns `src/ui/screens/math/<game>.ts`, its `.css`, `src/i18n/math/<game>.ts` and `tests/unit/ui/math/<game>.test.ts` (`<game>` = column, cart, tower, compare, well) |
| U-ORDER · U-TABLE · U-RECT · U-POLY · U-OPS · U-ROUND · U-WORD | screens-dev | the same file quartet for `<game>` = order, table, rect, poly, ops, round, word |
| U-TABLESCR | screens-dev | `src/ui/screens/math-table.ts`, `src/ui/screens/math-table.css` (new), `src/i18n/math/table-screen.ts` (new), `tests/unit/ui/math-table-screen.test.ts` |
| U-GATES | screens-dev | `src/ui/screens/math-jump.ts`, `src/ui/screens/math-boss.ts` (rematch), `src/i18n/math/gates.ts`, `tests/unit/ui/math-jump.test.ts` |
| U-NAV | screens-dev | `src/ui/screens/map.ts` (new nodes and paths, jump button, ✨ dot), `src/ui/screens/world.ts` (taps `table` / `citadel`, HUD grid shortcut, keys badge), `src/ui/island-nav.ts`, `src/ui/island-nav.css`, `src/i18n/math/nav.ts`, `tests/unit/ui/island-nav.test.ts` |
| U-FLOW | screens-dev | `src/ui/math-flow.ts` (syncBestTiers + table toasts after settle, table blank settling, jump settle, the night/prune pools plus citadel items), `src/ui/flow.ts` (citadel key + openStations after a word round, misconceptions injection into `GenerateCtx`), `src/ui/screens/math-mining.ts` (the round summary table line), `src/ui/screens/mining.ts` (the key grant toast), `src/i18n/math/flows.ts`, `tests/unit/ui/math-flow.test.ts`, `tests/unit/ui/math-flow-pools.test.ts` |
| U-CITHUB | screens-dev | `src/ui/screens/citadel.ts`, `src/ui/screens/citadel.css` (new), `src/i18n/citadel/hub.ts` (new), `tests/unit/ui/citadel-hub.test.ts` |
| U-CITHOST | screens-dev | `src/ui/screens/citadel-station.ts`, `src/ui/screens/citadel/host.css` (new), `src/i18n/citadel/host.ts` (new), `tests/unit/ui/citadel-host.test.ts` |
| U-BRIDGE · U-DUEL · U-DETECTIVE · U-FORGE · U-ARENA · U-SCROLL | screens-dev | each owns `src/ui/screens/citadel/<station>.ts`, its `.css`, `src/i18n/citadel/<station>.ts` and `tests/unit/ui/citadel/<station>.test.ts` |
| P2 | screens-dev #2 | `src/ui/screens/parents/{math,math-logic,heatmap}.ts`, `src/i18n/math/parent.ts`, `tests/unit/ui/parents/math-logic.test.ts` |
| A2 | lead | `src/app/boot.ts` (world sync of `setTableMonument` / `setCitadel` on load, switch and store change; `reconcileUnlocks` + `refreshAwakened` on load), `src/app/testhooks.ts` (§D), `src/app/router.ts`, `tests/unit/app/testhooks.test.ts`, `tests/unit/app/phase2-wiring.test.ts` |
| D2 | writer | `design/decisions/ADR-0054…0058` + README, `docs/guide/index.html` + `src/ui/screens/parents/guide-content.ts` (both copies), `tests/unit/ui/parents/guide-sync.test.ts`, `tests/unit/docs/decisions.test.ts`, `design/real-phone-checklist.md` |
| E0-P2 | tester | `tests/e2e/p2-helpers.ts`, `tests/e2e/fixtures/v2-save.json`, `tests/e2e/fixtures.ts` (only the fixture loader) |
| E1-P2 · E2-P2 | tester | the specs listed in (E) |
| L2 | lead | `tests/unit/app/no-placeholders.test.ts`, `src/i18n/he-game.ts` (everything except HE1's rows), `CLAUDE.md`, `docs/preview/**` |

The `src/i18n/math/index.ts` and `src/i18n/citadel/index.ts` re-export lists are lead-owned and already list every T0 file. A new i18n file goes into a task's report, and the lead adds the line.

---

## (C) Tasks by wave

Every task follows the same cycle: write the failing test, run it (it fails), implement, run it (it passes). Each task reports the exact commands and results, the files it changed, its decisions ("Decision: … because …"), and its requests to other owners. Nobody commits or runs `npm install`.

The end-of-wave gate is `npm run typecheck && npm test && npx playwright test --workers=1 --output=/tmp/hg-e2e`, with every pre-existing spec green (the word and math phase-1 regression).

### Wave 1: everything in parallel (all depend only on T0)

**Math engine (math-expert).** Every generator: ≥ 2,000 seeds per level and per step plus the recovery variant, against an independent oracle written in the test file (pedagogy §8). It rejects coincidence items (Review Focus 6), and its checker suite covers every nudge, every tag at least once, and leading zeros.
- **M-LADDER.** Register every level of §A.6 (LevelDef rows, the column params with `topRange` and `blanks`), the four biome defs (`unlocks` edits: valley → temple, towers → farm, wells → falls; village `requires`), and `f-10x10` in group A (`factId`, `factItems`). Update the counts in the catalog tests. The registry test tolerates `'PLACEHOLDER(p2)'` throws until wave 2. Then write the phase-2 section of `math-ladders.md`.
- **M-COL.** add.7 / sub.7 (200,000 cap, `topRange`), add.8 / sub.8 (blanks, the uniqueness proof, a brute-force oracle over 10^k fillings), `plainSign` at solo for ≥ add.5 / sub.5, `wrong-operation` first, and the `forgot-carry` tag on a blank.
- **M-FACT.** `form: 'divide'` at `fact-missing` (≈ 50% from the seed, one fact family) and its choose options (answer, answer ± 1 not equal to the divisor, the divisor; distinct and positive). Also the `f-10x10` exercises.
- **M-TOWER.**
  - mul.5: a zero tens digit, a carry into the zero column, `zero-times` with its collision proof.
  - mul.6: `estimate`, with each factor rounded to its highest place, half up. The tiles are the correct value, one zero dropped, and both factors truncated, or one zero added when the truncation collides.
- **M-CMP.** cmp.5–7 (wholes and zero, the ½ benchmark with a 50% trap share, the sign form) and cmp.8 → `game: 'order'` with `checkOrder`. `genCompare` may return `CompareSpec | OrderSpec`; the lead accepts that type change in M-CMP's report.
- **M-WELL.** fadd.4 (picture, `ask`), fadd.5 (d 11–50), fadd.6 (`aWhole`), fsub.1–2 (`op '-'`), fmix.1–2 (`op 'convert'`). Plus the nudge `want-proper` and the tags `subtracted-denominators`, `added-instead`, `dropped-whole`, `swapped-quotient-remainder` and `counted-empty`.
- **M-ROUND, M-RECT, M-POLY, M-OPS, M-WORD, M-TABLE.** The generators and checkers of pedagogy §3.1–§3.5 and §5, with `checkPart`, `opsStep` and `<x>Solution`.
  - **M-POLY**'s template library has its own test: simplicity, no three collinear vertices, convexity by cross products.
  - **M-WORD** picks `story.variant ∈ [0, 3)` and `names ∈ [0, 12)`, so the i18n file of HE-WORD must hold 3 variants per template and 12 names.
  - **M-TABLE** builds `itemId` from the first blank's fact.

**Core rules (game-designer).** Each task updates `game-rules-tuning.md` only through C-RULES: the other tasks put their numbers in their reports.
- **C-TABLE.** All of §A.7 for `fact-table.ts`, test first. The tests cover:
  - the tier from progress, and that `bestTier` never goes down
  - a crack and its repair (two correct answers outside recovery)
  - row readiness, the challenge pass rule, the retry gate and `rowFails` reset by `onMathRoundDone`
  - the ride drop cap per local day
  - the foundation (19 cells, row 1 crafted)
  - the window and completion
  - the tier counts
  - the pacing simulation: an average child reaches a full stone table in ≤ 35 days of one session a day, and gold takes ≥ 21 days
- **C-GATES.** The jump challenge: offered once per biome per day, never for facts, reopening after one round in that biome; a pass marks the right levels learned (level 2, box 1) and makes the boss ready. The awakened boss: `refreshAwakened` from the catalog, readiness on the new levels only, a fight of ≥ 3 new levels, and the +2 emeralds and apple reward.
- **C-RULES.**
  - Fight slots (§A.6), `requires` in `winMathBoss`, and an exported `reconcileUnlocks(state, cat)` (A2 calls it on load: a v2 save with valley / wells / towers beaten gets temple / falls / farm).
  - 3 warm-ups at ≥ 3 crafted rows.
  - Drops, XP and timer rows for the new skills (gameplay §3.4: word problems give common ×5 and XP +4, ops XP +3).
  - The `expectedMs` cases for the new games; the `timer.test.ts` real samples for the phase-2 keys (drop the `KEYED` filter).
  - The pacing profiles of gameplay §3.5: a strong child reaches the village in ≤ 10 sessions.
- **C-ROUND.**
  - The village round is 3 level slots + 1 fact.
  - At solo, a column round from ≥ add.5 / sub.5 mixes + and −.
  - The fact slot prefers `closestRowFacts` as a tie-break, never instead of a due fact.
  - The goal chips follow gameplay §1.6: a row ready to craft > a cracked block > the closest row. On the word island: a new station or an emerald star in reach, placed as in gameplay §5. On the math island: the ✨ awakened boss.
- **C-CIT.** All of §A.7 for the citadel, test first. The tests cover:
  - opening by boss or fast lane, keys (≤ 3, +1 per word round, the free first run each day), tiers and the suggestion
  - stars, the chest of gameplay §4.1 (one-off emeralds per tier, the arena best), and `recordCitadelWord`'s mapping table (gameplay §2.3)
  - the seal (3 distinct stations)
  - every builder deterministic from the rng
  - detective errors one per word and one rule each, from `distractors` first and then `misspell`
  - the arena waves (type by wave, the 5% faster limit factor, the floor kept)
  - the citadel pacing simulation of gameplay §4.4
- **C-GEN.** Use `GenerateCtx.misconceptions` in pick-correct, find-mob and broken-ai when it returns distractors. Add the `trapSpot` block options for the `prefix` and `plural-suffix` tags (pedagogy §2.2). The phase-1 output stays identical when the field is absent; snapshot 500 seeds before and after.

**Hebrew (hebrew-expert).**
- **HE1.** The final names (biomes, bosses with grammatical gender, skins, blocks, achievements, citadel, stations, tiers, lanterns, key, seal), every line of `feedback.ts` (pedagogy §7), and the phase-2 rows of `he-game.ts` and `he-parent.ts`. All UI text is plural imperative or infinitive.
- **HE-WORD.** The W1–W6 story templates (3 variants each, slots `{n0} {n1} … {name0} …`, gender agreement, numbers ≥ 1,000 written with a comma), 12 Israeli first names of all backgrounds (each with its gender), and the `WordUnit` names. No brand names: "קלפי אספנות", never the original card game's name.
- **HE-MIS.** The 21 rules and `REAL_WORDS`. The tests check the validity filter of pedagogy §1.3 over the whole bank.
- **HE-A.** Step-A items (pedagogy §13), with `speak` in full nikud, the new tags, and the exclusions of §1.2. Also update the bank count test. No task commits the regenerated `design/content-review/` output: R-HE regenerates it once, after HE-A and HE-CIT.
- **HE-CIT.**
  - About 30 root families (members marked with `itemId` when they are bank items, one intruder each, the three sound pairs).
  - Homophone sets with context sentences (`choice` set, every option a real word, only the answer fits).
  - Prefix splits for every bank sentence tagged `prefix`.
  - 12 scrolls (4 per tier).
  - The `w-adv-*` / `s-adv-*` items: grade 6, `track: 'citadel'`, `speak` in full nikud.
  - A registry test: citadel items are in `get()` and `citadel().items` and never in `all()` or `byBiome()`.

**World, art, sound.**
- **W-P2.**
  - The four new lobes on the math island: geometry that keeps the fork readable and gives each lobe its palette.
  - The table frame (11 × 11 upright, tiers as block looks, cracks, the mirror-twin flight, the wall at night, the beacon beam), taps → `{ kind: 'table' }`.
  - The citadel tower on the word island (one layer per star, crowns), taps → `{ kind: 'citadel' }`.
  - `WorldDebug.table` and `WorldDebug.citadel`.
  - 30 fps at 4× throttle.
- **ART2.** 6 blocks, 4 math bosses plus the ink dragon (friendly faces, the existing art tests), 6 skins, and icons (the table grid, key, lantern, the six stations, the 3 tier ores). Remove the `PHASE2_STANDIN` filters.
- **SND2.** The 15 sounds (the block-landing octave pair, the row-fuse chord, the fence tock, …) and an arena loop that speeds up with the combo. The sfx tests require each to be a real recipe, not a copy of another sound.

**UI (screens-dev).** Every game and station:
- documents its testids at the top of its file
- gives feedback within 100 ms
- has its payoff (gameplay §2, spelling gameplay §3)
- has `solution()` / `wrongTap()` real taps, and `autoAnswer` through the same handlers as a tap
- has no focusable input
- fits 360×640
- **U-HOST.** The scene strips for `falls`, `farm`, `temple` and `village` in `overlay.css`. After a miss, the one-line `MATH_FEEDBACK[misconception]` from `env.finish({ misconception })`; the field is already in the contract (T0). Games pass the misconception that `ctx.math.check` reported and never show that line themselves.
- **U-COL, U-CART, U-TOWER, U-CMP, U-WELL.** The extended forms of §A.2:
  - column: missing-digit cells in the operand rows; the plain sign
  - cart: `product : shown = □`
  - tower: three estimate tiles before the floors, and after the tower the dotted line "56,108 קרוב ל־56,000 ✔"
  - compare: the sign tiles in an isolated LTR row (the bidi rule, R-SD1); the ½ line
  - well: draining; buckets for convert; the picture fields for fadd.4; a 0 allowed in the מכנה box
- **U-ORDER, U-TABLE, U-RECT, U-POLY, U-OPS, U-ROUND, U-WORD.** The seven new games:
  - order: the shelf with rising pitches
  - table: skip counting with glowing blanks; guided tiles
  - rect: fence post by post, floor row by row, unit blocks, and the animal that hops into a finished pen
  - poly: crystals and beams, fizzle on a side, the floor splits into glowing triangles
  - ops: the merge machine, tap the operator, type its value, the blocks fuse; at solo, the final answer only
  - round: the cart between two stations
  - word: a speech bubble with number blocks, the 🔊 button (`env.replayed`), the plan tiles, and the story payoff
- **U-TABLESCR.** The stub imports `MATH_TABLE.soon` from U-TABLE's i18n file. Switch it to its own `table-screen.ts`. Then build the table screen of gameplay §1.7: an 11 × 11 grid of 28 px cells within 360 px, LTR like the printed table (the R-GD question answered here), the fly-in, the zoom card, "יוצרים שורה" → the row challenge through `ctx.runMath(genTable(...))` + `settleRowChallenge`, the row ride, the final window, and `params.readOnly`.
- **U-GATES.** The jump screen (5 solo exercises, the "קפצתם!" banner) and the rematch variant in `math-boss.ts` (gold trim, "הגדול/ה").
- **U-NAV.** The map with the four new nodes and the fork diagram of §A.6, the jump button on biome cards, the ✨ dot, the HUD grid shortcut on the math island, the citadel marker and keys on the word island, and the world taps.
- **U-FLOW.** As listed in (B). The night and prune pools must include `content.citadel().items` (Review Focus 4).
- **U-CITHUB, U-CITHOST.** The hub (stations with lock reasons, tier picker and suggestion, stars, keys, seal count) and the host (§A.3 env, lanterns, keyboard routing, the fuse for the arena and the scroll, the summary chest, and the bridge calls of §A.4 on every step).
- **U-BRIDGE, U-DUEL, U-DETECTIVE, U-FORGE, U-ARENA, U-SCROLL.** The stations of spelling gameplay §3, rendering the core puzzles. The scroll fight has hearts at stake and a fuse at 1.5 × the dictation limit.
- **P2.** The parents' math screen with the phase-2 skills, the "show the child's view" button (`math-table?readOnly=1`), and citadel progress (stations, stars, seals).

**Lead.**
- **A2.** Call `reconcileUnlocks`, `refreshAwakened` and `syncBestTiers` on load and after an island switch. Wire the world sync of the frame and the tower (store subscription, current island only). Build the hooks of (D). The misconception injection into `GenerateCtx` is U-FLOW's, in `flow.ts`.

**Writer.**
- **D2.** The ADRs:
  - ADR-0054: the citadel and the advanced-spelling contracts (no ladder change, citadel items outside the word pools)
  - ADR-0055: save v3 and `backup-v2`
  - ADR-0056: the math phase-2 items, biomes, map, parts-based games and the bidi sign rule
  - ADR-0057: the table monument and its anti-farming rules
  - ADR-0058: the jump challenge and boss awakening

  Also: the guide's phase-2 math and citadel sections in both copies, and widening the `guide-sync` filters.

**Tester.**
- **E0-P2.** The helpers for the new hooks, real-tap runners for every new game and station, and a v2 fixture (`tests/e2e/fixtures/v2-save.json`, built from the v1 fixture through the phase-1 app's shape, as in `save-v3.test.ts`).

### Wave 2: integrate, test, fix (tester + owners, loop ≤ 6)

- **E1-P2** and **E2-P2** go green.
- The registry test drops the stub tolerance.
- Every owner fixes what the specs find, and each fix starts as a failing test.

### Wave 3: review, polish, publish preview

- **R-MATH** (math-expert): correctness and terms, plus the worksheet items reproduced in-game. TP N1–N5, FR, AP1/AP2, DS/MS/TB examples each appear as a generated spec at some seed.
- **R-FUN** (game-designer): screenshots at 360 and 412 and the first-ten-minutes run on both islands.
- **R-REV** (reviewer): the full review against the four specs, §0 and the Global Constraints.
- **R-HE** (hebrew-expert): every new string, the content review sheet, the guide.
- **L2** (lead): enable the `PLACEHOLDER(p2)` guard, update CLAUDE.md, `npm run verify`, `npm run build:preview`. **Never promote.**

---

## (D) Test hooks (`window.__hgram`, `src/app/testhooks.ts`, A2; only with `?testhooks=1`)

Existing hooks work unchanged. `answerCurrent(correct)` also answers the citadel steps through `answerCitadel`; the math overlay is tried first.

| Hook | Purpose |
|---|---|
| `table.view(): TableView` | `tableView(state, cat)` (cells, ready rows, cracks, counts) |
| `table.craft(row): Promise<MathOutcome>` | opens the row challenge through the same path as "יוצרים שורה" |
| `table.window(): Promise<MathOutcome>` | the final window challenge |
| `table.ride(row): Promise<void>` | a row ride |
| `table.giveFoundation()` | the first-visit foundation without walking to the frame |
| `math.learnFacts(ids, tier: 2 \| 3 \| 4)` | sets fact progress to stone, iron or gold (box 1 / 2 / 4, not due) for table setups |
| `math.unlock(biomes)` / `math.beat(biomes)` | sets the math island's unlocked and beaten biomes (then runs `reconcileUnlocks` and `refreshAwakened`) |
| `jump.start(biome): Promise<MathOutcome[]>` | opens the jump challenge |
| `gates(): MathGatesState` | a clone |
| `citadel.state(): CitadelState` | a clone |
| `citadel.open(stations)` / `citadel.keys(n)` | setup |
| `citadel.play(station, tier): Promise<CitadelReward>` | opens a run through the hub path; resolves with the chest |
| `citadel.current(): CitadelStepInfo \| null` | `currentCitadel()` |
| `citadelTaps(): MathTap[] \| null` / `citadelWrongTap(): MathTap \| null` | real-tap sequences for the current step |
| `mathPart(index, value): MathCheck` | `ctx.math.checkPart` on the current parts spec (nudge tests) |
| `world().table` / `world().citadel` | through the existing `world()` debug hook (WorldDebug) |
| `save.loadRecord(json): Promise<void>` | writes a raw record to `main` and reloads (the v2 migration spec) |

---

## (E) E2E coverage required (E1-P2, E2-P2; all at 360×640 on the emulated Pixel 7, `--workers=1`)

**Every new game and every extended form, twice:**
- **via the hooks**: `math.play(ref)` + `answerCurrent(true/false)`, checking the full settle (mastery, drops, hearts, fuse, `partResults`)
- **via real taps**: `mathTaps()` / `citadelTaps()`, then `page.tap` on each testid. Also one path with `mathWrongTap()`, which checks the wrong feedback, a nudge where one applies (no try used), and the miss.

| Spec | Covers |
|---|---|
| `math-p2-column.spec.ts` | add.7 (sum ≥ 100,000), sub.7, add.8 / sub.8 blanks, a mixed-sign round at solo |
| `math-p2-facts.spec.ts` | the divide form: choose and keypad |
| `math-p2-tower.spec.ts` | mul.5, mul.6 with a wrong estimate (never a miss) and a right one |
| `math-p2-compare.spec.ts` | cmp.5–7. **The bidi glyph order**: read the rendered sign row's text and bounding boxes; `<` must sit between the fractions in visual order |
| `math-p2-order.spec.ts` | cmp.8 by taps; a reversed order is tagged |
| `math-p2-well.spec.ts` | fadd.4 picture fields, fsub with a 0 typed as the denominator (tagged), fmix `1 11/4` → nudge `want-proper` |
| `math-p2-rect.spec.ts` | rect.1 grid counting, rect.4 exercise + unit tiles (`want-unit` nudge), rect.6 reverse at guided, rect.8 tiles |
| `math-p2-poly.spec.ts` | poly.3/4 including `diag-out` = a diagonal, poly.5 vertex set (a neighbour tap = `drew-side`), poly.7 any valid split, poly.9 a less precise name (`want-precise`) |
| `math-p2-ops.spec.ts` | step mode: two different valid first taps both accepted; a wrong first tap is tagged on the spot; final mode at solo |
| `math-p2-round.spec.ts` | round.1 station tiles, the round.3 four-field table, round.4 estimate |
| `math-p2-word.spec.ts` | guided plan tile + steps, 🔊 sets `replayed`, W4 name tile; never timed in a fast night creature |
| **`math-table.spec.ts`** (the crafting end to end) | Steps (each is checked):<br>(1) A fresh math island: the frame shows the foundation (`world().table.lit === 19`) and row 1 crafted.<br>(2) `math.learnFacts` for row 5 at stone → row 5 ready; the goal chip says so.<br>(3) Open the table screen through the HUD shortcut (real tap) → row 5 ready; craft it with real taps on the skip-count blanks → pass, 10 number lamps and an emerald in the inventory, achievement `table-first-row`, the frame row lit in `world().table.rows`.<br>(4) Fail a row twice with wrong taps → "השורה מחכה לסיבוב הבא", the craft button is disabled after a reload too, and a finished mining round reopens it.<br>(5) A miss demotes a fact → a crack on the screen and in `world().table.cracked`; two correct answers repair it.<br>(6) Rides: the 4th ride in a day gives no materials.<br>(7) All facts at stone and rows 1–10 crafted → the window challenge → `table-complete`, skin `table-master`, the wall at night.<br>(8) Everything at gold → `table-gold`, `world().table.gold`. |
| `math-p2-biomes.spec.ts` | Beating valley opens towers, wells and temple; towers opens farm; wells opens falls; farm + temple opens village. A boss fight in each new biome (hooks plus one with real taps). The awakened valley boss (✨ dot, rematch, +2 emeralds). |
| `math-jump.spec.ts` | the jump on towers: 5/5 marks the levels learned and makes the boss ready; 3/5 marks nothing and the jump reopens only after one round; once per day |
| **`migration-v3.spec.ts`** | The v2 fixture through `save.loadRecord`: both islands intact (world bytes, progress, night, parked math drops), `backup-v2` in IndexedDB, then the first table visit lights the known facts with the fly-in. A v3 save with `version` raised to 4 is refused, with the error screen and `main` untouched. The v1 fixture still migrates (straight to v3, `backup-v1`). |
| `citadel.spec.ts` | Opening by the meadow boss and by the fast lane (fanfare, goal chip, world marker). Keys: +1 per word round, at most 3, the first run free, closed at night and at 0 hearts. Each of the 6 stations: a clean 3-star run with real taps, a run that runs out of lanterns, a key spent. Tier opening and the suggestion. The seal after 3 stations. A citadel miss becomes a night mob, and is not pruned by a world mount. |
| `citadel-stations.spec.ts` | Per station: bridge (iron prefix glue, a ה falls off after ל), duel (a homophone pick by meaning), detective (diamond tier with a hidden count, a decoy tap costs a lantern), forge (stone root tap; diamond intruder), arena (waves, combo, the new-best fireworks; with `settings.timers = false` there is no fuse), scroll (hearts at stake, one fix pass, win at ≤ 2 wrong words, the skin) |
| `spelling-p2-generate.spec.ts` | A grade-5 step-A word shows a named-misconception distractor in pick-correct, and the feedback names the rule after the second miss |
| E2-P2 `math-p2-layout.spec.ts`, `citadel-layout.spec.ts` | The largest layouts at 360×640 and 412×915 with no scroll and the keypad or keyboard visible. Screenshots of every new game and station for R-FUN. |
| E2-P2 `no-latin.spec.ts`, `rtl.spec.ts`, `perf.spec.ts` (extend) | Every new screen is free of Latin letters (aria-label included). Math rows are LTR inside RTL. 30 fps with the frame and the tower. |
| Regression | Every existing spec passes unchanged. |

---

## (F) Open questions for the user

None of these blocks the build. The default in brackets is what gets built.

1. **The 200,000 cap.** The December test has sums and minuends above 100,000 (94,637 + 59,286; 130,097 − 48,539). Lift the cap to 200,000 for add.7 and sub.7 only? [Default: yes]
2. **Geometry from day one.** Should area and perimeter (the farm) open from the start, in parallel with the number biomes, so the test topics can be practised right away? [Default: no. The farm opens with the towers boss, the diagonals temple with the valley boss, and the jump challenge lets a strong child get there in one session.]
3. **The citadel's home.** A tier on the word island that opens after the first boss, or a 7th biome after fire? [Default: the citadel now; the 7th biome is phase 2b]
4. **Citadel keys.** 1 per mining round, at most 3, the first run of each station free every day. Too strict? [Default: as written]

---

## Task list (machine-readable; T0 is done and not listed)

```json
[
  {"id":"M-LADDER","owner":"math-expert","wave":1,"files":["src/math/ladders.ts","src/math/catalog.ts","design/specs/math-ladders.md","tests/unit/math/catalog.test.ts","tests/unit/math/registry.test.ts","tests/unit/math/catalog-p2.test.ts"],"goal":"Register every phase-2 level, the four biomes and unlocks, f-10x10"},
  {"id":"M-COL","owner":"math-expert","wave":1,"files":["src/math/column.ts","tests/unit/math/column-p2.property.test.ts","tests/unit/math/column-p2.check.test.ts"],"goal":"add.7 sub.7 to 200,000, missing-digit add.8 sub.8, sign attention"},
  {"id":"M-FACT","owner":"math-expert","wave":1,"files":["src/math/facts.ts","tests/unit/math/facts-p2.property.test.ts"],"goal":"Division facts at fact-missing, f-10x10"},
  {"id":"M-TOWER","owner":"math-expert","wave":1,"files":["src/math/tower.ts","tests/unit/math/tower-p2.property.test.ts","tests/unit/math/tower-p2.check.test.ts"],"goal":"mul.5 zero tens with zero-times, mul.6 estimate"},
  {"id":"M-CMP","owner":"math-expert","wave":1,"files":["src/math/compare.ts","tests/unit/math/compare-p2.property.test.ts","tests/unit/math/order.property.test.ts"],"goal":"cmp.5-7 and the order game cmp.8"},
  {"id":"M-WELL","owner":"math-expert","wave":1,"files":["src/math/well.ts","src/math/fractions.ts","tests/unit/math/well-p2.property.test.ts","tests/unit/math/well-p2.check.test.ts"],"goal":"fadd.4-6, fsub.1-2, fmix.1-2"},
  {"id":"M-ROUND","owner":"math-expert","wave":1,"files":["src/math/round.ts","tests/unit/math/round.property.test.ts"],"goal":"round.1-4"},
  {"id":"M-RECT","owner":"math-expert","wave":1,"files":["src/math/rect.ts","tests/unit/math/rect.property.test.ts","tests/unit/math/rect.check.test.ts"],"goal":"rect.1-8"},
  {"id":"M-POLY","owner":"math-expert","wave":1,"files":["src/math/poly.ts","src/math/polygons.ts","tests/unit/math/polygons.test.ts","tests/unit/math/poly.property.test.ts","tests/unit/math/poly.check.test.ts"],"goal":"poly.1-9 and the polygon library"},
  {"id":"M-OPS","owner":"math-expert","wave":1,"files":["src/math/ops.ts","tests/unit/math/ops.property.test.ts"],"goal":"ops.1-5 with the step check"},
  {"id":"M-WORD","owner":"math-expert","wave":1,"files":["src/math/word.ts","tests/unit/math/word.property.test.ts"],"goal":"word.1-6 templates W1-W6"},
  {"id":"M-TABLE","owner":"math-expert","wave":1,"files":["src/math/table.ts","tests/unit/math/table.property.test.ts"],"goal":"Row and window table challenges"},
  {"id":"C-TABLE","owner":"game-designer","wave":1,"files":["src/core/fact-table.ts","tests/unit/core/fact-table.test.ts","tests/unit/core/table-pacing.test.ts"],"goal":"Table monument rules"},
  {"id":"C-GATES","owner":"game-designer","wave":1,"files":["src/core/math-gates.ts","tests/unit/core/math-gates.test.ts"],"goal":"Jump challenge and awakened bosses"},
  {"id":"C-RULES","owner":"game-designer","wave":1,"files":["src/core/math-progression.ts","src/core/math-economy.ts","src/core/economy.ts","src/core/explore.ts","src/core/timer.ts","src/core/math-mastery.ts","design/specs/game-rules-tuning.md","tests/unit/core/math-progression-p2.test.ts","tests/unit/core/math-economy-p2.test.ts","tests/unit/core/timer.test.ts","tests/unit/core/math-pacing.test.ts"],"goal":"Fight slots, all-of unlocks, reconcileUnlocks, drops, XP, timers, pacing"},
  {"id":"C-ROUND","owner":"game-designer","wave":1,"files":["src/core/math-round.ts","src/core/goals.ts","tests/unit/core/math-round-p2.test.ts","tests/unit/core/goals-p2.test.ts"],"goal":"Village rounds, sign mix, row tie-break, table and citadel goals"},
  {"id":"C-CIT","owner":"game-designer","wave":1,"files":["src/core/citadel.ts","src/core/citadel/*.ts","tests/unit/core/citadel/**","tests/unit/core/citadel-pacing.test.ts"],"goal":"Citadel rules and the six puzzle builders"},
  {"id":"C-GEN","owner":"game-designer","wave":1,"files":["src/core/exercises/generate.ts","src/core/exercises/misspell.ts","tests/unit/core/generate-misconceptions.test.ts"],"goal":"Misconception distractors and prefix/suffix trap spots"},
  {"id":"HE1","owner":"hebrew-expert","wave":1,"files":["src/i18n/math/common.ts","src/i18n/citadel/common.ts","src/i18n/math/feedback.ts","src/i18n/he-game.ts (phase-2 rows only)","src/i18n/he-parent.ts (SpellTag rows only)","tests/unit/ui/i18n.test.ts","tests/unit/ui/i18n-math-review.test.ts"],"goal":"Final Hebrew names and feedback lines"},
  {"id":"HE-WORD","owner":"hebrew-expert","wave":1,"files":["src/i18n/math/word-stories.ts","tests/unit/ui/word-stories.test.ts"],"goal":"Word-problem templates, names and units"},
  {"id":"HE-MIS","owner":"hebrew-expert","wave":1,"files":["src/content/misconceptions.ts","src/content/real-words.ts","tests/content/misconceptions.test.ts"],"goal":"21 misconception rules and real words"},
  {"id":"HE-A","owner":"hebrew-expert","wave":1,"files":["src/content/bank/*.ts","tests/content/advanced-bank.test.ts","tests/content/bank.test.ts"],"goal":"Step-A content in the existing bank"},
  {"id":"HE-CIT","owner":"hebrew-expert","wave":1,"files":["src/content/citadel/families.ts","src/content/citadel/homophones.ts","src/content/citadel/prefix-split.ts","src/content/citadel/scrolls.ts","src/content/citadel/items.ts","tests/content/citadel.test.ts","tests/unit/content/registry-citadel.test.ts","scripts/gen-content-review.mjs"],"goal":"Citadel content"},
  {"id":"W-P2","owner":"world-dev","wave":1,"files":["src/world/math-gen.ts","src/world/gen.ts","src/world/view.ts","src/world/table-frame.ts","src/world/citadel-tower.ts","tests/unit/world/math-gen.test.ts","tests/unit/world/table-frame.test.ts","tests/unit/world/citadel-tower.test.ts"],"goal":"New lobes, table frame, citadel tower"},
  {"id":"ART2","owner":"block-artist","wave":1,"files":["src/art/blocks.ts","src/art/bosses.ts","src/art/avatar.ts","src/art/icons.ts","src/art/ui.ts","src/art/index.ts","src/world/dev-art.ts","tests/unit/art/**"],"goal":"Blocks, bosses, skins, icons"},
  {"id":"SND2","owner":"sound-designer","wave":1,"files":["src/audio/sfx.ts","src/audio/music.ts","tests/unit/audio/**"],"goal":"15 sounds and the arena loop"},
  {"id":"U-HOST","owner":"screens-dev","wave":1,"files":["src/ui/screens/math/overlay.ts","src/ui/screens/math/overlay.css","src/i18n/math/overlay.ts","tests/unit/ui/math-overlay.test.ts","tests/unit/ui/math-payoff.test.ts"],"goal":"New scene strips and the feedback line"},
  {"id":"U-COL","owner":"screens-dev","wave":1,"files":["src/ui/screens/math/column.ts","src/ui/screens/math/column.css","src/i18n/math/column.ts","tests/unit/ui/math/column.test.ts"],"goal":"Missing digits and plain sign"},
  {"id":"U-CART","owner":"screens-dev","wave":1,"files":["src/ui/screens/math/cart.ts","src/ui/screens/math/cart.css","src/i18n/math/cart.ts","tests/unit/ui/math/cart.test.ts"],"goal":"The divide form"},
  {"id":"U-TOWER","owner":"screens-dev","wave":1,"files":["src/ui/screens/math/tower.ts","src/ui/screens/math/tower.css","src/i18n/math/tower.ts","tests/unit/ui/math/tower.test.ts"],"goal":"The estimate step"},
  {"id":"U-CMP","owner":"screens-dev","wave":1,"files":["src/ui/screens/math/compare.ts","src/ui/screens/math/compare.css","src/i18n/math/compare.ts","tests/unit/ui/math/compare.test.ts"],"goal":"Bidi-safe sign form and the half line"},
  {"id":"U-WELL","owner":"screens-dev","wave":1,"files":["src/ui/screens/math/well.ts","src/ui/screens/math/well.css","src/i18n/math/well.ts","tests/unit/ui/math/well.test.ts"],"goal":"Draining, buckets, picture fields, mixed operand"},
  {"id":"U-ORDER","owner":"screens-dev","wave":1,"files":["src/ui/screens/math/order.ts","src/ui/screens/math/order.css","src/i18n/math/order.ts","tests/unit/ui/math/order.test.ts"],"goal":"Fraction shelf game"},
  {"id":"U-TABLE","owner":"screens-dev","wave":1,"files":["src/ui/screens/math/table.ts","src/ui/screens/math/table.css","src/i18n/math/table.ts","tests/unit/ui/math/table.test.ts"],"goal":"Skip-count row and window challenge"},
  {"id":"U-RECT","owner":"screens-dev","wave":1,"files":["src/ui/screens/math/rect.ts","src/ui/screens/math/rect.css","src/i18n/math/rect.ts","tests/unit/ui/math/rect.test.ts"],"goal":"Fences and floors"},
  {"id":"U-POLY","owner":"screens-dev","wave":1,"files":["src/ui/screens/math/poly.ts","src/ui/screens/math/poly.css","src/i18n/math/poly.ts","tests/unit/ui/math/poly.test.ts"],"goal":"Crystals and beams"},
  {"id":"U-OPS","owner":"screens-dev","wave":1,"files":["src/ui/screens/math/ops.ts","src/ui/screens/math/ops.css","src/i18n/math/ops.ts","tests/unit/ui/math/ops.test.ts"],"goal":"The merge machine"},
  {"id":"U-ROUND","owner":"screens-dev","wave":1,"files":["src/ui/screens/math/round.ts","src/ui/screens/math/round.css","src/i18n/math/round.ts","tests/unit/ui/math/round.test.ts"],"goal":"The rounding cart"},
  {"id":"U-WORD","owner":"screens-dev","wave":1,"files":["src/ui/screens/math/word.ts","src/ui/screens/math/word.css","src/i18n/math/word.ts","tests/unit/ui/math/word.test.ts"],"goal":"Villager stories"},
  {"id":"U-TABLESCR","owner":"screens-dev","wave":1,"files":["src/ui/screens/math-table.ts","src/ui/screens/math-table.css","src/i18n/math/table-screen.ts","tests/unit/ui/math-table-screen.test.ts"],"goal":"The table screen"},
  {"id":"U-GATES","owner":"screens-dev","wave":1,"files":["src/ui/screens/math-jump.ts","src/ui/screens/math-boss.ts","src/i18n/math/gates.ts","tests/unit/ui/math-jump.test.ts"],"goal":"Jump challenge and rematch screens"},
  {"id":"U-NAV","owner":"screens-dev","wave":1,"files":["src/ui/screens/map.ts","src/ui/screens/world.ts","src/ui/island-nav.ts","src/ui/island-nav.css","src/i18n/math/nav.ts","tests/unit/ui/island-nav.test.ts"],"goal":"Map, HUD shortcuts, world taps"},
  {"id":"U-FLOW","owner":"screens-dev","wave":1,"files":["src/ui/math-flow.ts","src/ui/flow.ts","src/ui/screens/math-mining.ts","src/ui/screens/mining.ts","src/i18n/math/flows.ts","tests/unit/ui/math-flow.test.ts","tests/unit/ui/math-flow-pools.test.ts"],"goal":"Table, jump and citadel hooks in the flows"},
  {"id":"U-CITHUB","owner":"screens-dev","wave":1,"files":["src/ui/screens/citadel.ts","src/ui/screens/citadel.css","src/i18n/citadel/hub.ts","tests/unit/ui/citadel-hub.test.ts"],"goal":"Citadel hub"},
  {"id":"U-CITHOST","owner":"screens-dev","wave":1,"files":["src/ui/screens/citadel-station.ts","src/ui/screens/citadel/host.css","src/i18n/citadel/host.ts","tests/unit/ui/citadel-host.test.ts"],"goal":"Station host"},
  {"id":"U-BRIDGE","owner":"screens-dev","wave":1,"files":["src/ui/screens/citadel/bridge.ts","src/ui/screens/citadel/bridge.css","src/i18n/citadel/bridge.ts","tests/unit/ui/citadel/bridge.test.ts"],"goal":"Sentence bridge"},
  {"id":"U-DUEL","owner":"screens-dev","wave":1,"files":["src/ui/screens/citadel/duel.ts","src/ui/screens/citadel/duel.css","src/i18n/citadel/duel.ts","tests/unit/ui/citadel/duel.test.ts"],"goal":"Homophone duel"},
  {"id":"U-DETECTIVE","owner":"screens-dev","wave":1,"files":["src/ui/screens/citadel/detective.ts","src/ui/screens/citadel/detective.css","src/i18n/citadel/detective.ts","tests/unit/ui/citadel/detective.test.ts"],"goal":"Proofreading detective"},
  {"id":"U-FORGE","owner":"screens-dev","wave":1,"files":["src/ui/screens/citadel/forge.ts","src/ui/screens/citadel/forge.css","src/i18n/citadel/forge.ts","tests/unit/ui/citadel/forge.test.ts"],"goal":"Root forge"},
  {"id":"U-ARENA","owner":"screens-dev","wave":1,"files":["src/ui/screens/citadel/arena.ts","src/ui/screens/citadel/arena.css","src/i18n/citadel/arena.ts","tests/unit/ui/citadel/arena.test.ts"],"goal":"Spelling-bee arena"},
  {"id":"U-SCROLL","owner":"screens-dev","wave":1,"files":["src/ui/screens/citadel/scroll.ts","src/ui/screens/citadel/scroll.css","src/i18n/citadel/scroll.ts","tests/unit/ui/citadel/scroll.test.ts"],"goal":"Story scroll boss"},
  {"id":"P2","owner":"screens-dev","wave":1,"files":["src/ui/screens/parents/math.ts","src/ui/screens/parents/math-logic.ts","src/ui/screens/parents/heatmap.ts","src/i18n/math/parent.ts","tests/unit/ui/parents/math-logic.test.ts"],"goal":"Parents' phase-2 view"},
  {"id":"A2","owner":"lead","wave":1,"files":["src/app/boot.ts","src/app/testhooks.ts","src/app/router.ts","tests/unit/app/testhooks.test.ts","tests/unit/app/phase2-wiring.test.ts"],"goal":"Boot wiring, world sync, test hooks"},
  {"id":"D2","owner":"writer","wave":1,"files":["design/decisions/ADR-0054..0058","design/decisions/README.md","docs/guide/index.html","src/ui/screens/parents/guide-content.ts","tests/unit/ui/parents/guide-sync.test.ts","tests/unit/docs/decisions.test.ts","design/real-phone-checklist.md"],"goal":"ADRs and guide"},
  {"id":"E0-P2","owner":"tester","wave":1,"files":["tests/e2e/p2-helpers.ts","tests/e2e/fixtures/v2-save.json","tests/e2e/fixtures.ts"],"goal":"E2E helpers and v2 fixture"},
  {"id":"E1-P2","owner":"tester","wave":2,"files":["tests/e2e/math-p2-*.spec.ts","tests/e2e/math-table.spec.ts","tests/e2e/math-jump.spec.ts","tests/e2e/migration-v3.spec.ts","tests/e2e/citadel.spec.ts","tests/e2e/citadel-stations.spec.ts","tests/e2e/spelling-p2-generate.spec.ts"],"goal":"E2E for every game, table crafting, migration, citadel"},
  {"id":"E2-P2","owner":"tester","wave":2,"files":["tests/e2e/math-p2-layout.spec.ts","tests/e2e/citadel-layout.spec.ts","tests/e2e/no-latin.spec.ts","tests/e2e/rtl.spec.ts","tests/e2e/perf.spec.ts"],"goal":"Layout, no-Latin, RTL, perf"},
  {"id":"R-MATH","owner":"math-expert","wave":3,"files":["review report"],"goal":"Correctness review"},
  {"id":"R-FUN","owner":"game-designer","wave":3,"files":["review report"],"goal":"Fun review"},
  {"id":"R-REV","owner":"reviewer","wave":3,"files":["review report"],"goal":"Full review"},
  {"id":"R-HE","owner":"hebrew-expert","wave":3,"files":["review report"],"goal":"Hebrew review"},
  {"id":"L2","owner":"lead","wave":3,"files":["tests/unit/app/no-placeholders.test.ts","src/i18n/he-game.ts","CLAUDE.md","docs/preview/**"],"goal":"Guard on, verify, build preview, never promote"}
]
```
