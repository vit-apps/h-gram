# h-gram Math Island (אי המספרים): build plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a second island, אי המספרים, with five math games, a timer (fuse) for bosses and fast night creatures on both islands, and parents' math screens. Old saves must migrate with nothing lost. Publish to `docs/preview/` only.

**Architecture (one paragraph):** The save becomes v2. The island the child is on stays at the top level of `SaveState` (`world`, `biomes`, `night`, `events`, `explore`, `orderDay`). The other island is stored under `parked`. Every existing word-island code path therefore keeps reading `state.night`, `state.biomes` and so on, unchanged, and operates on "the island I'm on". Switching islands is one atomic store update (`switchIsland`). Math content is generated, not banked: `src/math/**` (math-expert) turns a `MathExerciseRef {itemId, step, seed}` into a `MathExerciseSpec` and checks `MathAnswer`s. Core rules stay pure and take the math catalog as a parameter, and never import `src/math`. Math exercises run in their own overlay host (`runMath`). Each of the five games plugs into the host through one small contract (`MathGameFactory`), so all five can be built in parallel. Timers are pure core functions plus a UI fuse driven by an injectable `GameClock`, which is a manual clock under `?fakeclock=1`.

**Tech stack:** unchanged (TypeScript 7, Vite 8, three 0.187, Vitest 5 + fake-indexeddb + happy-dom, Playwright Pixel 7). No new dependencies.

**Specs (read first):**
- `design/specs/2026-12-21-math-island-design.md`: approved by the user. [USER] items are fixed.
- `design/specs/math-island-gameplay.md`: game-designer rules, the numbers, and the requests to the lead.
- `design/specs/math-ladders.md`: math-expert's ladders. **It did not exist when this plan was written.** The contracts below therefore keep level ids open (`MathLevelId` is a template-literal type). If the ladder file changes the number of levels, no contract changes. Task M1 writes or finishes the file.
- The conventions and ownership of `design/plans/2026-12-13-h-gram-build-plan.md` still apply.

---

## Global Constraints

Everything in the build plan's Global Constraints still holds. On top of that:

- **Word-island behavior is unchanged** except where the user decided otherwise: word bosses and fast word creatures are timed (design §6). The full existing unit and e2e suites are the regression gate at the end of every wave.
- **Save safety (ADR-0036 extends to v2):**
  - a v1 save loads as the word island with zero loss
  - before the first v2 write, a one-time copy is kept under `backup-v1`, and it is never overwritten
  - a v2 save opened by an older app version is refused by the existing "unsupported version" path, and is never overwritten
- **Block byte values are stable:** `BLOCK_IDS` is append-only. The 36 existing ids keep their byte index, so saved worlds decode identically.
- **Math notation:**
  - numbers, columns, fractions and the compare row are laid out left to right (`dir="ltr"` on the math row containers only) inside the RTL UI
  - digits use the clear font stack at ≥ 40 px
  - `×`, `−`, `+`, `=`, `/` and the fraction bar are allowed, and Latin letters are still forbidden everywhere, including `aria-label`
- **Input:** only the in-game digit keypad (`0–9`, `⌫`, `✔`) and big tap tiles. There is no focusable `<input>` in any exercise.
- **Correctness:** every generator is property-tested over ≥ 2,000 seeds per level against an **independent oracle** (BigInt or string-digit arithmetic, cross-multiplication for fractions). The oracle never calls the code under test.
- **Determinism:** a math exercise is a pure function of `(itemId, step, seed, variant)`. A night creature reloads to the same exercise (`seed = hashSeed(itemId + nightDay)`).
- **The core never imports `src/math` or `src/content`:** catalogs are passed in, as today.
- **Timers:**
  - core timer logic is pure and takes times as numbers
  - the UI fuse reads only `ctx.clock`
  - no numeric countdown is ever shown
  - `settings.timers === false` → no fuse, no timeouts, fast creatures look and behave normal
- **Performance:** 30 fps at 4× CPU throttle on **both** islands. The bundle stays ≤ 900 KB gzip (math adds ≤ 60 KB).
- **Parallel safety:** every new module lands in Task T1 as a **stub with its final exported signatures**, so tasks in a wave never edit the same file. Temporary values that keep the tree compiling carry the marker `PLACEHOLDER(math)`. `tests/unit/app/no-placeholders.test.ts` (enabled in Wave 4) fails while any marker is left.

## Review Focus

These are the inputs most likely to hurt a real child or parent that no feature test naturally covers:

1. **A real, months-old v1 save.** It has:
   - parent lists with recordings
   - user-built blocks
   - an active night
   - a pending event offer and ground drops
   - a heart-regen phase mid-cycle

   Expected:
   - everything is intact on the word island, and the world bytes are identical
   - `heartPoints` keeps the regen phase, so the next heart comes at the same answer as before
   - a `backup-v1` copy exists
   - the math island doesn't exist until the first visit

   → `tests/unit/data/save-v2.test.ts` (T2), `tests/e2e/migration.spec.ts` (E1)
2. **A word-island function runs while the child is on the math island** (the swap model's one hazard). Examples:
   - `pruneNight(ctx.content.all())` on world mount
   - a parent list edit in the parents' area
   - the store's 150 ms world-save debounce firing after a switch

   Expected: math mobs, misses and blocks survive. Prune uses the union pool, and night start uses the island pool. The world is folded into state before parking.

   → `tests/unit/core/islands.test.ts` (T1), `tests/unit/app/island-switch.test.ts` (A1), `tests/e2e/island-switch.spec.ts` (E1)
3. **Edge answers:**
   - `10000 − 1`, `100000 − 99999` (leading zeros in the result)
   - results exactly 100,000
   - `8/8` (a whole, fraction part 0)
   - `2/4` vs `1/2` (equal)
   - `11/8`, where a mixed number is asked (nudge, no try used)
   - an unreduced answer where reduced is asked
   - a fact typed with a leading `0`

   → the M1–M3 property and checker tests, plus the U1/U5 e2e.
4. **Timer fairness:**
   - the fuse pauses while the page is hidden, while TTS plays, and during the 0.6 s wrong-digit shake
   - the first night is never timed
   - a timeout costs exactly one heart
   - the limit never drops below `floor` (+2 s comfort for keys whose floor is ≤ 10 s)
   - with timers off in settings, nothing is timed anywhere

   → `tests/unit/core/timer.test.ts` (C1), `tests/unit/ui/fuse-model.test.ts` (U0), `tests/e2e/timers.spec.ts` (E2)
5. **360×640 with the largest layouts:** a 3-digit × 2-digit tower (7 rows), a 5-digit subtraction with borrow blocks, and the mixed-number well, all with the keypad visible and no scroll. → `tests/e2e/math-layout.spec.ts` (E2) and the screenshots for the fun review.

---

## (A) Contract changes (exact TypeScript)

Lead-owned files: `src/core/types.ts`, the new `src/core/math-types.ts` (re-exported from `types.ts`), `src/app/contracts.ts`, the new `src/ui/screens/math/game-api.ts`, and `src/art/types.ts`. All of these land in T1.

### A.1 Islands, biomes, ids (`src/core/types.ts`)

```ts
export type IslandId = 'word' | 'math';

export type MathBiomeId = 'quarry' | 'canyon' | 'valley' | 'towers' | 'wells';
/** Any biome on any island. Word-only code keeps `BiomeId` (content items, recipes). */
export type AnyBiomeId = BiomeId | MathBiomeId;

// BlockId: APPEND (never reorder; world/blocks-index.ts is append-only)
//   | 'number-stone' | 'terracotta' | 'rail' | 'rock-band' | 'beam' | 'slate' | 'well-stone' | 'water-glass'
// SkinId: add  | 'digit-miner' | 'canyon-ranger' | 'rail-rider' | 'tower-builder' | 'well-keeper'
// AchievementId: add  | 'math-all-biomes'
// ExerciseContext: add  | 'warmup'   (math boss warm-up: timed, hearts not at stake, mastery recorded)
```

### A.2 Save state v2 (`src/core/types.ts`)

```ts
/** Everything that exists once per island. The CURRENT island's copy lives at the top level of SaveState. */
export interface IslandState {
  world: WorldSave;
  biomes: { unlocked: AnyBiomeId[]; current: AnyBiomeId; bossesBeaten: AnyBiomeId[] };
  night: NightState;
  events: EventsState;      // math island: always the default in phase 1 (no events)
  explore: ExploreState;    // drops, ores, ore counters, miningRoundsDone, tutorial
  /** Local day 'YYYY-MM-DD' of the last completed math villager order; always null on the word island. */
  orderDay: string | null;
}

export interface NightState {
  active: boolean;
  mobs: string[];
  lastNightDay: string | null;
  pendingMisses: string[];
  /** Mobs of the current night that are "fast" (timed). Chosen once at startNight (core/timer.ts pickFastMobs). */
  fast: string[];
}

/** Field names of IslandState: the single source for park/unpark and validation. */
export const ISLAND_KEYS = ['world', 'biomes', 'night', 'events', 'explore', 'orderDay'] as const satisfies readonly (keyof IslandState)[];

export interface SaveState extends IslandState {
  version: 2;
  createdAt: number;
  /** The island the child is on. Its state is the top-level IslandState fields. */
  currentIsland: IslandId;
  /** Islands the child is NOT on. Invariant: parked[currentIsland] is undefined. A missing island = never visited. */
  parked: Partial<Record<IslandId, IslandState>>;

  // shared (unchanged meaning)
  profile: { name: string; skin: SkinId; onboarded: boolean };
  hearts: number;
  xp: number;
  inventory: Partial<Record<InventoryId, number>>;
  /** Shared across islands; ids are partitioned by prefix: 'w-' 's-' 'p-' word, 'm-' math level, 'f-' math fact. */
  progress: Record<string, ItemProgress>;
  achievements: Partial<Record<AchievementId, number>>;
  skins: SkinId[];
  stats: { daily: DailyStat[]; streakDays: number; lastPlayDay: string | null; blocksPlaced: number; totalExercises: number; totalCorrect: number };
  settings: Settings;
  parentLists: ParentList[];

  // new shared
  /** Heart regen counter: fact +1, any other correct answer +2; a heart per HEARTS_REGEN.pointsPerHeart (10). */
  heartPoints: number;
  /** Per-key fuse adaptation, shared across islands (it is the child's speed). Missing key = defaults. */
  timers: Partial<Record<TimerKey, TimerState>>;
}

export interface Settings {
  sfxVolume: number; musicVolume: number; voiceInput: boolean; speechRate: number;
  /** Parent switch: fuses on bosses and fast creatures. Default true. */
  timers: boolean;
}
```

`ExploreState`, `EventsState`, `WorldSave` and `ItemProgress` are unchanged.

### A.3 Island helpers (`src/core/islands.ts`, new, lead in T1, then game-designer)

```ts
/** The island's state: live references for the current island, the parked copy otherwise, null if never visited. */
export function islandOf(state: SaveState, id: IslandId): IslandState | null;
/** Fresh island state: word → meadow; math → quarry unlocked/current, nothing beaten. */
export function createIslandState(id: IslandId, world: WorldSave): IslandState;
/**
 * Atomic switch. Parks the current island's top-level fields, unparks (or creates) `to`.
 * The caller must fold world.save() into state.world BEFORE calling. Returns created=true on a first visit;
 * on the first math visit it also adds the welcome chest (MATH_WELCOME_CHEST) to the shared inventory.
 */
export function switchIsland(state: SaveState, to: IslandId, makeWorld: () => WorldSave): { created: boolean };
export const MATH_WELCOME_CHEST: Partial<Record<InventoryId, number>>; // { 'number-stone': 6, terracotta: 4, wood: 2, torch: 1 }
export const isMathItemId: (id: string) => boolean;   // /^[mf]-/
export const isWordItemId: (id: string) => boolean;   // /^[wsp]-/
```

### A.4 Math content and exercises (`src/core/math-types.ts`, new)

```ts
export type MathSkill = 'add' | 'sub' | 'mul' | 'cmp' | 'fadd';
/** 'add.3'. The ladder sizes live in src/math/ladders.ts (math-expert), not in the contract. */
export type MathLevelId = `${MathSkill}.${number}`;
export type MathLevelItemId = `m-${MathLevelId}`;      // 'm-add.3'
/** 'f-3x7': smaller factor first, 2..9; the ×10 anchors are 'f-10x2'..'f-10x9'. a×b and b×a are one item. */
export type FactItemId = `f-${number}x${number}`;
export type MathItemId = MathLevelItemId | FactItemId;

export type MathStep = 'guided' | 'plain' | 'solo';
export type FactStep = 'fact-choose' | 'fact-type' | 'fact-missing';
export const MATH_LADDER: readonly MathStep[] = ['guided', 'plain', 'solo'];
export const FACT_LADDER: readonly FactStep[] = ['fact-choose', 'fact-type', 'fact-missing'];
export type FactGroup = 'A' | 'B' | 'C';                // A: ×2 ×5 ×10, B: ×3 ×4, C: 6–9

/** Kind of any progress item (mastery.ts applyOutcomeForKind takes this). */
export type ItemKind = 'word' | 'sentence' | 'math-level' | 'math-fact';
/** Minimal shape the scheduler/night needs; ContentItem and MathItem both satisfy it. */
export interface ItemRef { id: string }

export interface MathLevelItem {
  kind: 'math-level'; id: MathLevelItemId; skill: MathSkill; level: MathLevelId;
  biome: MathBiomeId;
  /** 0-based position in its skill's list ("easiest first" ordering, predecessor rule). */
  order: number;
}
export interface MathFactItem { kind: 'math-fact'; id: FactItemId; a: number; b: number; group: FactGroup }
export type MathItem = MathLevelItem | MathFactItem;

export interface MathBiomeDef {
  id: MathBiomeId; order: number;
  /** Biomes opened by beating this boss (valley → towers AND wells). */
  unlocks: MathBiomeId[];
  levels: MathLevelId[];
  /** Fact group introduced here (its opening is also triggered by this biome unlocking). */
  factGroup?: FactGroup;
  blocks: BlockId[];
  rewardSkin: SkinId;
  // no BossKind here: core must not import app/contracts; the UI maps biome → boss (BOSS_BY_BIOME), as on the word island
}

/** Pure data handed to core functions (core never imports src/math). */
export interface MathCatalog { items: readonly MathItem[]; biomes: readonly MathBiomeDef[] }

/** The identity of one generated exercise. Progress is keyed by itemId; the spec is a pure function of this. */
export interface MathExerciseRef {
  itemId: MathItemId;
  step: MathStep | FactStep;
  seed: number;
  /** 'recovery': golden-apple form (one level easier, guided; add.1 → no carries). */
  variant?: 'recovery';
}

export interface Fraction { n: number; d: number }
/** whole + n/d with 0 ≤ n < d. n = 0 means a whole number. */
export interface MixedNumber { whole: number; n: number; d: number }

/** One column of a vertical layout, ones first (col 0 = ones). */
export interface ColumnCell {
  top: number;              // digit of the first operand (0 when the operand is shorter)
  bottom: number | null;    // digit of the second operand, null when it has no digit here
  /** add: carry INTO this column; sub: 1 if this column borrowed from its left neighbour. */
  regroupIn: number;
  /** sub only: the top digit after borrowing (e.g. 0 → 9 in a borrow across zero; 3 → 13). */
  topAfter?: number;
  result: number;           // expected digit of the result row in this column
}

export type MathTimerKey = 'fact' | 'vertical-add' | 'vertical-sub' | 'vertical-mul' | 'frac-compare' | 'frac-add';

interface MathSpecBase { itemId: MathItemId; step: MathStep | FactStep; seed: number; variant?: 'recovery'; timerKey: MathTimerKey }

export type MathExerciseSpec =
  | (MathSpecBase & {
      game: 'column'; op: '+' | '-'; operands: [number, number]; answer: number;
      cols: ColumnCell[];
      /** High result columns that may be left empty or 0 (sub: minuend longer than the difference). */
      leadingOptional: number;
      /** For expected time and drops (core/timer.ts, core/math-economy.ts). */
      digitsWritten: number; regroupings: number;
    })
  | (MathSpecBase & {
      game: 'fact'; a: number; b: number;            // display order (randomized per exercise)
      form: 'choose' | 'type' | 'missing';
      /** missing: which factor is hidden; the answer is that factor. */
      hidden?: 'a' | 'b';
      product: number; answer: number;
      /** choose: exactly 3 distinct positive options, one is `answer`. */
      options?: number[];
    })
  | (MathSpecBase & {
      game: 'tower'; a: number; b: number; answer: number;     // a: multi-digit, b: 1–2 digits
      /** One floor per digit of b, ones digit first. shift = 1 → a pre-laid grey 0 in the ones column (not entered). */
      floors: { value: number; shift: number; cols: ColumnCell[] }[];
      /** Sum of the floors (the roof); null when b has one digit (the single floor is the answer). */
      roof: ColumnCell[] | null;
      digitsWritten: number; regroupings: number;
    })
  | (MathSpecBase & {
      game: 'compare'; left: Fraction; right: Fraction;
      /** Visual sides of an LTR row. */
      answer: 'left' | 'right' | 'equal';
      view: 'picture' | 'picture+symbols' | 'symbols';
    })
  | (MathSpecBase & {
      game: 'well'; a: Fraction; b: Fraction;       // same denominator
      /** The raw sum (a.n + b.n)/d, unreduced. */
      sum: Fraction;
      /** Answer form the level asks for. */
      form: 'fraction' | 'fraction-or-whole' | 'mixed';
      reduce: boolean;
      /** Canonical expected value in the asked form. */
      expected: MixedNumber;
      /** Boxes the child fills, in entry order (e.g. ['n','d'] or ['whole','n','d']). */
      fields: ('whole' | 'n' | 'd')[];
    });

export type ColumnSpec = Extract<MathExerciseSpec, { game: 'column' }>;
export type FactSpec = Extract<MathExerciseSpec, { game: 'fact' }>;
export type TowerSpec = Extract<MathExerciseSpec, { game: 'tower' }>;
export type CompareSpec = Extract<MathExerciseSpec, { game: 'compare' }>;
export type WellSpec = Extract<MathExerciseSpec, { game: 'well' }>;

/** Where a digit goes in a vertical game. */
export type CellRef =
  | { row: 'result'; col: number }
  | { row: 'floor'; floor: number; col: number }
  | { row: 'roof'; col: number };

/** One expected entry, in the order the child enters them (ones first; floors, then the roof). */
export interface EntryStep { cell: CellRef; digit: number; optional: boolean }

export type MathAnswer =
  | { game: 'column'; digits: (number | null)[] }                       // result row, ones first
  | { game: 'tower'; floors: (number | null)[][]; roof: (number | null)[] | null }
  | { game: 'fact'; value: number }
  | { game: 'compare'; choice: 'left' | 'right' | 'equal' }
  | { game: 'well'; whole: number | null; n: number | null; d: number | null };

export type Misconception =
  | 'forgot-carry' | 'smaller-from-larger' | 'misaligned' | 'forgot-placeholder'
  | 'bigger-denominator-bigger' | 'added-denominators' | 'other';
export type NudgeReason = 'want-mixed' | 'want-reduced' | 'want-whole';

export type MathCheck =
  | { verdict: 'correct' }
  /** Right value in the wrong form: no try used (gameplay §0.1). */
  | { verdict: 'nudge'; reason: NudgeReason }
  | { verdict: 'wrong'; expected: string /* LTR display, e.g. '1 3/8', '54321' */; cells?: CellRef[]; misconception?: Misconception };

export interface MathOutcome {
  spec: MathExerciseSpec;
  correct: boolean;
  /** ms from the fuse/exercise start to finish (= limit on a timeout). From ctx.clock. */
  timeMs: number;
  timedOut: boolean;
  /** Wrong digits/taps in total (vertical: ≤ 1 still correct). */
  wrongEntries: number;
  /** A digit was revealed (2nd wrong in the same cell) → miss. */
  revealed: boolean;
  /** Help (🔦) was opened: correct still counts, but no fast-track and no Leitner box advance. */
  helpUsed: boolean;
  replayed: boolean;   // always false in phase 1 (no TTS in math games); kept for ExerciseOutcome parity
}
```

### A.5 Timer types (`src/core/types.ts`)

```ts
/** Word keys are the exercise types; math keys are MathTimerKey. */
export type TimerKey = ExerciseType | MathTimerKey;
export interface TimerState { factor: number; ratios: number[]; timeoutsInRow: number }   // defaults: 3.0, [], 0

// ExerciseOutcome: add one optional field (word code that ignores it is unchanged)
//   timedOut?: boolean;
```

### A.6 App contracts (`src/app/contracts.ts`)

```ts
export type BossKind = /* existing 6 */ | 'digit-golem' | 'borrow-crow' | 'thunder-engine' | 'tower-warden' | 'well-spirit';

export interface MobView {
  id: string; itemId: string; kind: MobKind;
  /** Timed creature: lit fuse, orange glow, quicker bob, approach at the fast speed. */
  fast?: boolean;
  /** Small digit badge over a math creature, e.g. '7×8' or '+'. Digits and math signs only. */
  badge?: string;
}

export interface WorldView {
  // CHANGED: island selects palette (sky, fog, light tint, clouds, rim), generator and biome order.
  load(world: SaveState['world'], biomeIds: string[], island?: IslandId /* default 'word' */): void;
  // CHANGED: the fast speed (blocks/s) used by mobs with fast=true.
  setMobApproach(opts: { speed: number; fastSpeed?: number; contactDist: number } | null): void;
  // CHANGED debug(): adds  island: IslandId; fastMobs: number;
  // (everything else unchanged; ADR-0043 world-api.ts mirror is folded into this contract in T1)
}

export interface MathRegistry {
  catalog(): MathCatalog;
  get(id: string): MathItem | undefined;
  generate(ref: MathExerciseRef): MathExerciseSpec;
  check(spec: MathExerciseSpec, answer: MathAnswer): MathCheck;
  /** Vertical games: the entries in order, with expected digits (the UI and the test hooks follow this). */
  entries(spec: Extract<MathExerciseSpec, { game: 'column' | 'tower' }>): EntryStep[];
}

/** Monotonic clock for fuses and exercise timing. Prod: performance.now + rAF. ?fakeclock=1: manual. */
export interface GameClock {
  now(): number;
  onTick(cb: (now: number) => void): () => void;
  readonly fake: boolean;
}

export interface FuseDebug { key: TimerKey; limitMs: number; elapsedMs: number; paused: boolean; expired: boolean }

export interface ExerciseRunOptions {
  context: ExerciseContext;
  progress?: { index: number; total: number };
  heartsAtStake: boolean;
  /** Timed fight. null/absent = untimed. Callers pass null when settings.timers is false. */
  timer?: { key: TimerKey; limitMs: number } | null;
  /** Called before a heart is taken; true = absorbed (math boss spark). The ⚡ pops instead of a heart. */
  absorbHeartLoss?: () => boolean;
}

export interface AppCtx {
  // existing fields unchanged
  math: MathRegistry;
  clock: GameClock;
  /** Runs one math exercise in the math overlay host. */
  runMath(spec: MathExerciseSpec, opts: ExerciseRunOptions): Promise<MathOutcome>;
  /** Fold the world, switchIsland(), world.load(... island), resync night/explore/boss; resolves when the new island shows. */
  switchIsland(to: IslandId): Promise<void>;
}

export type ScreenId = /* existing */
  | 'math-mining'   // math round (4 level slots + 1 fact, or 3+2 in the valley)
  | 'math-boss'     // 2 warm-up facts (minecart charge-up) + 6 timed exercises
  | 'math-ride'     // minecart ride: the 6-fact ore reward ('סלע נוצץ' on the math island)
  | 'math-order'    // builder's daily order (math villager)
  | 'parent-math';  // parents: per-skill progress, the 2–9 fact heat map, per-island status
```

The exercise bridge (`src/app/exercise-bridge.ts`, lead) widens to carry either spec kind plus the math hook callbacks:

```ts
type AnySpec = ExerciseSpec | MathExerciseSpec;
export function exerciseShown(spec: AnySpec, answer: (correct: boolean) => void,
  extra?: { taps?: () => MathTap[]; wrongTap?: () => MathTap | null; fuse?: () => FuseDebug | null }): void;
export function currentExercise(): AnySpec | null;
export function currentMathTaps(): MathTap[] | null;
export function currentWrongTap(): MathTap | null;
export function currentFuse(): FuseDebug | null;
```

### A.7 Math game plug-in contract (`src/ui/screens/math/game-api.ts`, lead in T1)

```ts
export type KeypadKey = '0'|'1'|'2'|'3'|'4'|'5'|'6'|'7'|'8'|'9'|'back'|'ok';
/** One real tap a test can perform: page.tap(`[data-testid="${testid}"]`). */
export interface MathTap { testid: string }

export interface MathGameEnv {
  ctx: AppCtx;
  /** The game's stage (LTR container, above the keypad). */
  stage: HTMLElement;
  step: MathStep | FactStep;
  /** Show/hide the shared digit keypad (testids 'mkey-0'..'mkey-9', 'mkey-back', 'mkey-ok'). */
  keypad(on: boolean): void;
  /** The host plays sfx/shake, pauses the fuse 600 ms on a wrong entry, and counts wrongEntries. */
  entry(ok: boolean): void;
  nudge(reason: NudgeReason): void;
  /** Help (🔦) opened; marks helpUsed. */
  helpOpened(): void;
  /** Ends the exercise; the host shows the payoff/feedback and resolves runMath. */
  finish(r: { correct: boolean; revealed: boolean; expected?: string }): void;
}

export interface MathGameUi {
  /** Keypad keys routed by the host (tile games ignore them). */
  onKey(k: KeypadKey): void;
  /** Test bridge: reach a correct/wrong finish through the SAME handlers as real input. */
  autoAnswer(correct: boolean): void;
  /** The tap sequence that solves the exercise from its current state. */
  solution(): MathTap[];
  /** One tap that is wrong for the next expected entry (null if none applies). */
  wrongTap(): MathTap | null;
  dispose(): void;
}

export type MathGameFactory<G extends MathExerciseSpec['game']> =
  (env: MathGameEnv, spec: Extract<MathExerciseSpec, { game: G }>) => MathGameUi;
```

### A.8 Art contract (`src/art/types.ts`)

There is no shape change. `ArtLibrary.blocks/bosses/avatar/icon` are keyed by the widened `BlockId`, `BossKind` and `SkinId`, so they just need the new entries (T1 placeholders, then the real art in W2-ART). Add one function for the second island's look:

```ts
export interface IslandPalette { skyTop: string; skyBottom: string; fog: string; cloud: string; nightTint: string; rim: BlockId }
// ArtLibrary: add
islandPalette(island: IslandId): IslandPalette;
```

### A.9 Migration v1 → v2 (`src/data/save.ts`, phone-dev, T2)

```ts
/** A HEALTHY v1 record (validateStateV1) → v2. Pure; no information dropped. */
export function upgradeV1(v1: SaveStateV1): SaveState {
  return {
    ...v1,
    version: 2,
    currentIsland: 'word',
    parked: {},                                  // math island is created on the first visit
    night: { ...v1.night, fast: [] },
    orderDay: null,
    settings: { ...v1.settings, timers: true },
    timers: {},
    // keep the regen phase: v1 gave a heart on every 5th correct answer = 10 points at 2 per answer
    heartPoints: (v1.stats.totalCorrect % 5) * 2,
  };
}
```

How `loadState` handles each record:

| Record | Result |
|---|---|
| v2, valid | Returned as is. |
| v1, valid (including the existing additive events/explore upgrade) | Copied once to `backup-v1` if that key is absent, then `upgradeV1` is returned. No `corrupt-` copy: it isn't corruption. |
| Anything else | `corrupt-<ts>` copy, then `migrate(raw)`. |

`migrate` is lenient and accepts versions `undefined | 1 | 2`:
- It repairs the top-level island with the existing field fixers.
- It repairs each `parked` island with the same fixers. A parked island that can't be repaired is dropped. Its progress is shared, so it isn't lost, and the island regrows on the next visit.
- It drops `parked[currentIsland]`.
- It fills `fast`, `orderDay`, `timers`, `heartPoints` and `settings.timers`.
- Version ≥ 3 still throws `SaveCorruptError` (an older app never overwrites a newer save).

`backup.ts`: import accepts a v1 or v2 `state` and runs it through `loadState`'s same path. Export writes v2.

---

## (B) File ownership (additions to the build-plan table)

| Path | Owner |
|---|---|
| `src/core/types.ts`, `src/core/math-types.ts`, `src/app/contracts.ts`, `src/art/types.ts`, `src/ui/screens/math/game-api.ts`, `src/app/**`, `src/i18n/he.ts` | lead |
| `src/core/islands.ts` | lead (T1), then game-designer |
| `src/math/**`, `tests/unit/math/**`, `design/specs/math-ladders.md` | **math-expert** (new) |
| `src/core/{timer,math-mastery,math-round,math-progression,math-economy,math-order,math-outcome}.ts` and edits to existing `src/core/*`, `tests/unit/core/**`, `design/specs/game-rules-tuning.md` | game-designer |
| `src/data/**`, `tests/unit/data/**` (save v2, migration, backup) | phone-dev |
| `src/world/**` (math island gen, island palette, fast mobs, badges, math bosses placement), `tests/unit/world/**` | world-dev |
| `src/art/**` (8 blocks, 5 bosses, 5 skins, icons, UI svgs: number-stone, cart, tower, well, portal, island tabs) | block-artist |
| `src/audio/**` (new `SfxName`s) | sound-designer |
| `src/ui/screens/math/{overlay,keypad-host}.ts`, `src/ui/components/{digit-keypad,fuse}.ts`, `src/ui/fuse-model.ts`, fuse in `src/ui/screens/exercise.ts` | screens-dev (U0) |
| `src/ui/screens/math/column.ts` + `.css` · `cart.ts` · `tower.ts` · `compare.ts` · `well.ts` (one file pair each) | screens-dev instances U1–U5 |
| `src/i18n/math/{column,cart,tower,compare,well}.ts` | the matching U1–U5 instance |
| `src/i18n/math/common.ts` (island, biome, boss, skill and term names, fast-creature prefix) | hebrew-expert |
| `src/ui/screens/{map,world}.ts`, `src/ui/components/portal.ts`, `src/ui/island-nav.ts`, `src/i18n/math/nav.ts` | screens-dev (U6) |
| `src/ui/math-flow.ts`, `src/ui/screens/math-{mining,boss,ride,order}.ts`, the math and fuse branches in `src/ui/screens/{night,boss,recovery,crafting,quest}.ts`, `src/i18n/math/flows.ts` | screens-dev (U7) |
| `src/ui/screens/parents/{math,math-logic,heatmap}.ts`, the timer switch in `parents/settings.ts`, `src/i18n/math/parent.ts` | screens-dev #2 (P1) |
| `tests/e2e/**` (math specs, helpers), `scripts/check-no-latin.mjs` | tester |
| `design/decisions/ADR-0044…0052`, `docs/guide/**` + `guide-content.ts` (math section, both copies), `design/real-phone-checklist.md` | writer |

The per-game i18n and CSS files exist so that five parallel UI tasks never touch `he-game.ts` or `styles.css`. `he-game.ts` re-exports `src/i18n/math/*`. The lead adds that line once, in T1.

---

## (C) Tasks by wave

Each task follows the same cycle: write the failing test, run it (it fails), implement, run it (it passes). The lead commits after each wave. Agents never commit or install. The end-of-wave gate is `npm run typecheck && npm test && npx playwright test --workers=1`, with all pre-existing specs green (word-island regression).

### Wave 1: contracts and migration (T1 lands first; T2 starts from the snippets above at once)

**T1: Contracts, stubs, compile sweep (lead).**
- Files:
  - Modify: `src/core/types.ts`, `src/app/contracts.ts`, `src/art/types.ts`, `src/app/exercise-bridge.ts`, `src/core/state.ts` (`version: 2`, `currentIsland`, `parked`, `heartPoints: 0`, `timers: {}`, `settings.timers: true`, `night.fast: []`, `orderDay: null`), `src/world/world-api.ts` (fold into the contract), `src/i18n/he-game.ts` (one re-export line).
  - Create: `src/core/math-types.ts`, `src/core/islands.ts` (real implementation), `src/ui/screens/math/game-api.ts`.
  - Create stubs with their final signatures for every W2 module in (B): `src/math/{index,ladders,catalog,hash,column,facts,tower,fractions,compare,well}.ts`, `src/core/{timer,math-mastery,math-round,math-progression,math-economy,math-order,math-outcome}.ts`, `src/ui/screens/math/*.ts`, `src/ui/math-flow.ts`, `src/ui/screens/math-*.ts`, `src/ui/screens/parents/math.ts`, `src/i18n/math/*.ts`.
  - Compile sweep with `PLACEHOLDER(math)` markers:
    - append the 8 blocks to `BLOCK_IDS`
    - add math rows to `COMMON_DROPS`, `ORE.weights` and `BOSS_BY_BIOME` (numbers from gameplay §3.2 and §5.3, where they are final)
    - add rows to `BIOME_PALETTE`, `BIOME_TILE`, `BLOCK_ART`, `BOSSES`, `SKINS` (art and dev-art), and the i18n records (`BLOCK_NAMES`, `BIOME_NAMES`, `BIOME_BLURB`, `SKIN_NAMES`, `SKIN_HINTS`, `BOSS_NAMES`, `ACHIEVEMENTS`), plus achievement `RULES`
    - update the AppCtx fakes in `tests/unit/**`
- Tests:
  - `tests/unit/core/islands.test.ts`:
    - switch word→math→word restores the identical word fields (deep equal)
    - `parked[currentIsland]` is never set
    - `created` is true only once, and the welcome chest is added only once
    - shared fields (`hearts`, `xp`, `inventory`, `progress`, `skins`, `achievements`, `stats`, `settings`, `timers`, `heartPoints`) are the same object values after any sequence of switches (property test over 200 random switch/edit sequences)
    - `islandOf` returns live refs for the current island
  - `tests/unit/world/blocks-index.test.ts` (extend): the first 36 ids keep their byte values (literal snapshot).
  - `tests/unit/app/no-placeholders.test.ts`: written now, `describe.skip` until Wave 4.
- Run: `npm run typecheck && npx vitest run tests/unit/core/islands.test.ts tests/unit/world/blocks-index.test.ts`. Then the full gate (with T2).

**T2: Save v2, migration, backup (phone-dev).** Depends on T1 (types). Can start the tests from §A.9 immediately.
- Files: `src/data/{save,defaults,backup}.ts`, `tests/unit/data/save-v2.test.ts`, `tests/unit/data/fixtures/v1-save.json` (realistic: parent lists, audioIds, edited world, active night, pending event, drops, ores, totalCorrect = 23).
- Tests:
  - v1 fixture → `loadState` gives v2 with:
    - `currentIsland 'word'`, `parked {}`
    - every v1 field deep-equal at the same path
    - `world.blocks` byte-identical
    - `heartPoints === 6`
    - `settings.timers === true`, `night.fast` = `[]`
  - `backup-v1` is written once and not overwritten by a second load.
  - No `corrupt-` copy for a healthy v1.
  - v2 round trip: save → load is deep equal.
  - `validateState`:
    - rejects `parked.word` while `currentIsland === 'word'`
    - rejects bad `timers` (factor ≤ 0 or > 3, ratios not finite, > 9 ratios)
    - rejects `fast` ids not in `mobs`
  - `migrate`:
    - repairs a v2 save whose parked math island is damaged (the island is dropped, progress kept)
    - version 3 → `SaveCorruptError`
    - idempotent (`migrate(migrate(x))` deep-equals `migrate(x)`)
  - Backup import accepts a v1 backup and a v2 backup; export → import round trip of a two-island save.
  - Property test: 500 random mutations of the v1 fixture (deleted or garbled sections) never throw past `migrate` for a recognisable save, and never lose `progress` entries that were valid.
- Run: `npx vitest run tests/unit/data`.

### Wave 2: build everything in parallel (all depend only on T1/T2 signatures)

#### Math engine (math-expert; M1, M2, M3 in parallel; disjoint files)

**M1: Ladders, catalog, registry, column add/sub.**
- Files: `src/math/{ladders,catalog,hash,index,column}.ts`, `design/specs/math-ladders.md`, `tests/unit/math/{catalog,column.property,column.check,registry}.test.ts`.
- Interfaces:

```ts
export function createMathRegistry(): MathRegistry;
export const MATH_LEVELS: Record<MathSkill, LevelDef[]>;
export const MATH_BIOMES: MathBiomeDef[];
export function factItems(): MathFactItem[];                         // 44: 36 + 8 anchors
export function factId(a: number, b: number): FactItemId;
export function hashSeed(s: string): number;
export function genColumn(ref: MathExerciseRef, def: LevelDef): ColumnSpec;
export function checkColumn(spec: ColumnSpec, a: MathAnswer): MathCheck;
export function columnEntries(spec: ColumnSpec): EntryStep[];
```

- Tests (≥ 2,000 seeds × every add/sub level × every step):
  - the answer equals a string-digit oracle
  - every operand and the result are within the level's digit range, and the result is ≤ 100,000
  - the count of carries/borrows equals the level's definition (none / one / several / across zero)
  - `cols[i].result` reassembles to `answer`
  - `regroupIn` and `topAfter` are consistent with a hand-written column oracle
  - the minuend is ≥ the subtrahend
  - `leadingOptional` is correct (`10000 − 9999`)
  - the `recovery` variant on `add.1` has 0 carries
  - determinism: the same ref gives a deep-equal spec
  - the catalog has ids unique and matching the patterns, every biome `levels` entry exists, `quarry → canyon → valley → {towers, wells}`, facts 36 + 8, and groups sized A 23 / B 11 / C 10
- Checker tests: leading zeros (`0123` vs `123`, and empty leading cells), a wrong digit flags the right cell, a `forgot-carry` / `smaller-from-larger` misconception is detected on crafted answers.

**M2: Facts and tower (vertical multiplication).**
- Files: `src/math/{facts,tower}.ts`, `tests/unit/math/{facts.property,tower.property,tower.check}.test.ts`.
- Interfaces: `genFact(ref, item): FactSpec`, `checkFact`, `genTower(ref, def): TowerSpec`, `checkTower`, `towerEntries(spec): EntryStep[]`.
- Facts tests:
  - all 44 facts × 3 steps × 500 seeds: `product === a*b` (oracle)
  - the display order is randomized (both orders appear)
  - `choose` has 3 distinct positive options including the answer, with one neighbour product and one ±a distractor
  - `missing` has a unique hidden-factor answer
  - leading `0` typed is accepted
- Tower tests (≥ 2,000 seeds per mul level):
  - floors equal `a × digit` (BigInt oracle)
  - `shift` is correct
  - the roof equals the sum of the floors equals `a*b` ≤ 100,000
  - carries are consistent
  - `digitsWritten` excludes the grey placeholder 0
  - `towerEntries` order is floor 0 ones → … → roof

**M3: Fractions: compare and the well.**
- Files: `src/math/{fractions,compare,well}.ts`, `tests/unit/math/{fractions,compare.property,well.property,well.check}.test.ts`.
- Interfaces: `gcd`, `reduce(f)`, `toMixed(f): MixedNumber`, `cmpFrac(a,b): -1|0|1`, `genCompare`, `checkCompare`, `genWell`, `checkWell`.
- Tests:
  - compare (≥ 2,000 seeds per cmp level): the answer equals the cross-multiplication oracle; the level's relation holds (same denominator / same numerator / related denominators); the `equal` share is ≥ 10% at levels that allow it; `view` matches the level; no denominators above the level's max; proper fractions only, unless the level says otherwise.
  - well: same denominator; `sum` is raw; `expected` equals the oracle's mixed form in the asked form; `fadd.1` sum < 1; `fadd.2` sum ≤ 1 and includes exactly-1 cases; `fadd.3` sum > 1.
  - checker: `11/8` when mixed is asked → `nudge 'want-mixed'`; `2/8` when reduced is asked → `nudge 'want-reduced'`; `8/8` vs `1` with `fraction-or-whole` → correct; `5/16` for `2/8 + 3/8` → wrong with `added-denominators`; `1 3/8` correct; `1 6/16` → nudge or wrong per `reduce`.

#### Core rules (game-designer; C1, C2, C3 in parallel; disjoint files)

**C1: Timer and fast creatures.**
- Files: `src/core/timer.ts`, edits to `src/core/scheduler.ts` (night functions take `readonly ItemRef[]`; `startNight` fills `night.fast`; `defeatMob` drops the id from `fast`), `tests/unit/core/{timer,fast-mobs}.test.ts`.
- Interfaces:

```ts
export const TIMER: { /* the §4.2 table: expected, minInitial, floor per key */ startFactor: 3; shrink: 0.95; relaxTimeout: 1.3; relaxWrong: 1.1; keep: 9; minSamples: 5; ratioCap: 3; comfortMs: 2000 };
export function timerKeyOf(ex: ExerciseSpec | MathExerciseSpec): TimerKey;
export function expectedMs(ex: ExerciseSpec | MathExerciseSpec): number;
export function initialLimitMs(ex: ExerciseSpec | MathExerciseSpec): number;
export function timerLimit(state: SaveState, ex: ExerciseSpec | MathExerciseSpec): number;
export function recordTimerSample(state: SaveState, ex: ExerciseSpec | MathExerciseSpec, timeMs: number, o: { timed: boolean; context: ExerciseContext }): void;
export function onTimeout(state: SaveState, key: TimerKey): void;
export function onTimedWrong(state: SaveState, key: TimerKey): void;
/** Should this encounter get a fuse? boss/warmup always, mob iff in night.fast; false when settings.timers is off. */
export function timedEncounter(state: SaveState, context: ExerciseContext, itemId: string): boolean;
export function pickFastMobs(state: SaveState, mobs: readonly string[], nightDay: string): string[];
export const FAST_MOB: { every: 3; maxPerNight: 2; forceFromMobs: 3; approachSpeed: 0.5; extraCommon: 1 };
```

- `timer.test.ts` (pure; times passed in):
  - the initial limit for every row of §4.2
  - `vertical-add` 2-digit = 45 s
  - `vertical-mul` for mul.1 ≈ 60 s
  - `frac-add` mixed = 69 s
  - the cap never exceeds the initial limit
  - no shrink before 5 samples
  - 14 timed successes take the factor from 3.0 to ≤ 1.55
  - `target = max(1, 1.5 × median)`
  - a timeout × 1.3; 2 timeouts in a row → 3.0
  - a timed wrong × 1.1
  - floor and comfort: the fact limit is never < 8 s
  - samples come from untimed mining too, never from recovery, and are capped at 3
  - ratios keep the last 9
  - with `settings.timers` false, `timedEncounter` is always false
  - word keys are covered (`hear-type` 45 s, `dictation` 120 s)
- `fast-mobs.test.ts`:
  - deterministic for (`itemId`, `nightDay`)
  - about 1/3 over 3,000 ids (between 28% and 38%)
  - never on the island's first night
  - never for a level-0 item
  - ≤ 2 per night
  - with ≥ 3 mobs and none qualifying, the highest-level mob is forced fast
  - `fast ⊆ mobs` after `defeatMob`
  - works with word ids and math ids
  - the existing `scheduler.test.ts` stays green unchanged

**C2: Math mastery, rounds, recording, heart points.**
- Files:
  - Create: `src/core/{math-mastery,math-round,math-outcome}.ts`.
  - Modify: `src/core/mastery.ts` (`applyOutcomeForKind(p, kind: ItemKind, correct, timeMs, now, o?: { fastTrack?: boolean; noBoxAdvance?: boolean })`; word callers pass nothing and behave as before), `src/core/progression.ts` (`applyAnswer` takes `points: 1 | 2` and uses `heartPoints`/`HEARTS_REGEN.pointsPerHeart = 10`; `knownItems` counts word ids only).
  - Tests: `tests/unit/core/{math-mastery,math-round,math-outcome,heart-points}.test.ts`.
- Interfaces:

```ts
export function mathLadder(id: MathItemId): readonly (MathStep | FactStep)[];
export function mathStepFor(id: MathItemId, p?: ItemProgress): MathStep | FactStep;
export function isMathFastTrack(o: MathOutcome, p: ItemProgress, expectedMs: number): boolean;
export function recordMathExercise(state: SaveState, o: MathOutcome, now: number, opts: { context: ExerciseContext }): void;
export interface MathSlot { itemId: MathItemId; seed: number }
export function buildMathRound(state: SaveState, cat: MathCatalog, rng: Rng, now: number): MathSlot[];
export function planMathRound(state: SaveState, cat: MathCatalog, slots: readonly MathSlot[], rng: Rng): MathExerciseRef[];
/** §0.1 vertical rule as a pure reducer shared by the column and tower UIs. */
export const VERTICAL_RULE: { okWrong: 1; revealAfterWrongInCell: 2; missAfterWrongTotal: 3 };
export function verticalAttempt(s: VerticalAttemptState, cellKey: string, ok: boolean): VerticalAttemptState; // → { wrongTotal, wrongByCell, revealedCell?, verdict: 'going' | 'miss' }
```

- Tests:
  - word mastery is byte-for-byte unchanged (the existing `mastery.test.ts` and `pacing.test.ts` are green)
  - level items need 4 corrects to be learned, or 1 with the fast-track (`< 0.6 × expected`, no wrong, no help)
  - facts fast-track at < 3 s
  - help used → no box advance and no fast-track, but the streak counts
  - rounds:
    - 5 slots: 4 level + 1 fact, and 3 + 2 in the valley
    - the fact sits in slot 3
    - ≤ 3 copies of a level item, each with a distinct seed
    - facts unique per round
    - a brand-new island gets `add.1`
    - at most 1 new level per round, and only after its predecessor is learned
    - `maxLevelsInProgress = 2`
    - due items first
    - tonight's mobs excluded
    - the copy-downgrade-to-guided rule after a miss
  - `verticalAttempt`: 1 wrong → still correct; 2 in the same cell → revealed, miss; 3 total → miss
  - heart points: word-only play regains a heart exactly every 5th correct (equivalence property over 1,000 random answer sequences vs the v1 rule); facts give 1 point
  - recovery context changes stats only

**C3: Math progression, economy, order, ores, goals, tuning doc.**
- Files:
  - Create: `src/core/{math-progression,math-economy,math-order}.ts`.
  - Modify:
    - `src/core/explore.ts`: per-island caps (3 per island per day, 5 shared total, `dailyGuaranteed` 1 per island)
    - `src/core/events.ts`: `eventsVisible` is false on the math island; `roundGate` counts both islands
    - `src/core/economy.ts`: `recipeUnlocked` uses the word island's biomes everywhere; `tradeableBlocks` is the union of both islands
    - `src/core/goals.ts`: a `nextMathGoal` order per §5.3
    - `src/core/progression.ts` `RULES`: `math-all-biomes`
  - Also: `design/specs/game-rules-tuning.md` (math rows) and `tests/unit/core/{math-progression,math-economy,math-order,math-pacing,explore-islands}.test.ts`.
- Interfaces:

```ts
export function openFactGroups(state: SaveState, cat: MathCatalog): FactGroup[];
export function mathBossProgress(state: SaveState, cat: MathCatalog): { ready: number; needed: number; missing: number };
export function mathBossReady(state: SaveState, cat: MathCatalog): boolean;
export function mathBossPlan(state: SaveState, cat: MathCatalog, rng: Rng, now: number): { warmups: MathExerciseRef[]; fight: MathExerciseRef[] };
export function winMathBoss(state: SaveState, cat: MathCatalog): { unlocked: MathBiomeId[]; skin: SkinId };
export function mathRecoveryRef(id: MathItemId, p: ItemProgress, cat: MathCatalog, seed: number): MathExerciseRef;
export function mathDrop(item: MathItem, p: ItemProgress | undefined, spec: MathExerciseSpec, state: SaveState, rng: Rng): Drop[];
export function mathXp(item: MathItem): number;
export function oreRideLoot(ore: Pick<OreSpot, 'block'>, correct: number, state: SaveState, rng: Rng): Drop[];
export function mathOrderReady(state: SaveState, now: number): boolean;
export function mathOrderRounds(state: SaveState, cat: MathCatalog, rng: Rng, now: number): MathSlot[][];
export function completeMathOrder(state: SaveState, cat: MathCatalog, now: number): Drop[];
export function nextMathGoal(state: SaveState, cat: MathCatalog, now: number): Goal;
```

- Tests:
  - boss readiness rules 1–3 (valley needs ≥ 6/10 group-C facts)
  - the fight table per biome (§1.4), never easier than `plain`
  - 2 warm-ups, due fact first
  - the valley win unlocks both towers and wells, current → towers
  - `math-all-biomes` when both forks are beaten
  - fact groups open on a biome unlock **or** at 70% learned
  - the drop tier table (§3.2)
  - ≥ 6 written digits → common ×4
  - facts: half drop, no rare roll
  - `nightRareFactor` uses only the current island
  - XP 1/2/3
  - the order: once per local day, after a math round, no math night active, +1 emerald
  - ore caps: switching islands can't exceed 5/day total
  - the ride loot `ceil(correct / 2)` ≤ 3, +1 at 6/6
  - the word island's recipes are reachable from the math island
  - `math-pacing.test.ts` (the 3 profiles of `pacing.test.ts`): strong ≤ 6, average ≤ 12, struggling ≤ 25 rounds to the quarry boss

#### World, art, audio, Hebrew (in parallel)

**W1: The second island in the world (world-dev).**
- Files: `src/world/{gen,math-gen,view,mobs,sky}.ts`, `tests/unit/world/{math-gen,island-load}.test.ts`.
- Interfaces: `generateMathIsland(seed): WorldSave`; `expandWorld(world, biome: AnyBiomeId, seed)`; `biomeCenter(AnyBiomeId)`; `MATH_BIOME_PALETTE: Record<MathBiomeId, BlockId[]>`; `load(world, biomes, island)`.
- Behavior: palette and sky from `ART.islandPalette(island)`. The math layout is quarry at the centre, then canyon, valley, and a fork lobe for towers and wells. Fast mobs get the fuse, the glow, the quicker bob and `fastSpeed`. `MobView.badge` renders as a sprite. Math boss models are placed.
- Tests:
  - the math island is deterministic per seed
  - the bottom layer is solid; the avatar stands on ground
  - every math biome's expansion only fills air (user blocks kept)
  - the towers and wells lobes don't overlap
  - the palette blocks belong to `MATH_BIOME_PALETTE`
  - `load(..., 'math')` then `load(..., 'word')` restores the word palette (debug `island`)
  - `debug().fastMobs` counts `fast` mobs
- Perf: the math island block count ≤ the word island's maximum (budget).

**ART: Math-island art (block-artist).**
- Files: `src/art/{blocks,bosses,avatar,icons,ui,index}.ts`, `tests/unit/art/math-art.test.ts`.
- Content:
  - 8 block textures
  - 5 boss models (golem of digit blocks, crow, locomotive, tower guardian, water spirit)
  - 5 skins
  - icons for the new blocks
  - `islandPalette`
  - UI SVGs: `numberStoneSvg(d)`, `cartSvg()`, `wellSvg(parts, filled)`, `towerFloorSvg()`, `portalSvg()`, `islandTabSvg(island)`, `fuseSvg(progress)`
- Tests: every new pattern is 16×16 within its palette; every SVG parses and has no `<text>` with Latin; every `PLACEHOLDER(math)` in `src/art` is removed.

**SND: Math sounds (sound-designer).**
- Files: `src/audio/sfx.ts`, `tests/unit/audio/sfx.test.ts`.
- Add these `SfxName`s (lead adds them to the type in T1): `'crack-step'` (pitch param: semitone per column), `'carry-tok'`, `'cart-whistle'`, `'cart-brake'`, `'tower-clunk'`, `'well-glug'`, `'fountain'`, `'fuse-hiss'` (loop handle), `'fuse-pop'` (soft "pff"), `'portal'`, `'high-five'`.
- Tests: every name has a recipe; the hiss loop stops on `stop()`; peak gain ≤ the existing max.

**HE1: Math terms and names (hebrew-expert).**
- Files: `src/i18n/math/common.ts`.
- Content: the island names, the 5 biome names and blurbs, the 5 bosses, the 5 skins, the builder, the fast-creature prefix, and the skill names and progress phrases for parents ("חיבור: עד 3 ספרות עם כמה המרות"). Terms: מחובר, סכום, מחסר, מחוסר, הפרש, גורם, מכפלה, מונה, מכנה, שבר מעורב, שלם.
- Test: `tests/unit/ui/i18n.test.ts` (extend): every string is Hebrew-only (digits and math signs allowed) and no key is empty.

#### UI (screens-dev instances; U0–U7 and P1 in parallel)

**U0: The math overlay host, keypad and fuse (both islands).**
- Files: `src/ui/screens/math/overlay.ts`, `src/ui/components/{digit-keypad,fuse}.ts`, `src/ui/fuse-model.ts`, edits to `src/ui/screens/exercise.ts` (render the fuse when `opts.timer`; a timeout → the same miss path with `timedOut: true` and `timeMs = limit`; `timeMs` from `ctx.clock`), `tests/unit/ui/{fuse-model,digit-keypad,math-overlay}.test.ts`.
- Interfaces: `runMathOverlay(root, ctx, spec, opts): Promise<MathOutcome>`; `createDigitKeypad({ onKey }): HTMLElement`; `createFuseModel(limitMs): { start(now); pause(now); resume(now); tick(now): { fraction; expired }; elapsed(now) }`; `createFuse(ctx.clock, limitMs, onExpire): { el; pause(); resume(); stop(); debug(): FuseDebug }`.
- `fuse-model.test.ts` (fake clock):
  - expires exactly at the limit
  - pause/resume excludes paused time
  - the 600 ms shake pause
  - pauses on hidden
  - never fires twice
  - `stop()` prevents expiry
- `math-overlay.test.ts` (happy-dom, fake game):
  - `entry(false)` counts and pauses the fuse 600 ms
  - a heart is lost at most once per exercise
  - `absorbHeartLoss` is honoured
  - a nudge doesn't use a try
  - a timeout resolves `{correct: false, timedOut: true, timeMs: limit}`
  - the bridge exposes the taps, wrong tap and fuse
  - no focusable input
  - math rows are `dir="ltr"`
- `exercise-overlay.test.ts` (extend): a word exercise with a timer times out into a miss; without a timer it is unchanged (snapshot of the DOM classes).

**U1: מכרה העמודות (`column`).** **U2: מסילת הקרונות (`cart`, facts + the ride).** **U3: בניית המגדל (`tower`).** **U4: מי גדול יותר? (`compare`).** **U5: מילוי הבאר (`well`).**

One task per game. Each owns `src/ui/screens/math/<game>.ts` + `<game>.css` + `src/i18n/math/<game>.ts` and implements `MathGameFactory<'<game>'>` per §A.7 and the juice of gameplay §7.x.

- Testids:

| Game | Testids |
|---|---|
| column | `col-cell-<col>`, `col-help-<col>`, `carry-<col>` |
| cart | `fact-opt-<i>`, `cart` (`data-speed`), `streak` |
| tower | `tower-cell-<floor>-<col>`, `roof-cell-<col>`, `placeholder-zero` |
| compare | `cmp-left`, `cmp-right`, `cmp-equal` |
| well | `well-field-whole`, `well-field-n`, `well-field-d` |

- Unit test per game, `tests/unit/ui/math/<game>.test.ts` (happy-dom, a generated spec from the real `src/math` stub signature, with a fixture spec until M1–M3 land):
  - feeding `solution()` taps → `finish({correct: true})`
  - `wrongTap()` → `entry(false)`
  - `autoAnswer(true|false)` goes through the same handlers (spy on `env.entry`)
  - per-game rule checks:
    - column, tower: the 2-wrong reveal per §0.1 via `verticalAttempt`, and help visible after 1 wrong digit (`plain`) or always (`guided`)
    - cart: the streak speed steps 1.0 → 2.5 and a miss brakes to 1.0
    - well: a nudge on `11/8` when mixed is asked
    - compare: symbols-only reveals the picture after the answer
  - the correct-input visual reacts within one frame (class toggled synchronously)
- Layout: each game fits 360×640 with the keypad (asserted in E2).

**U6: Island navigation (map tabs, portal, world screen).**
- Files: `src/ui/screens/{map,world}.ts`, `src/ui/components/portal.ts`, `src/ui/island-nav.ts`, `src/i18n/math/nav.ts`, `tests/unit/ui/island-nav.test.ts`.
- Behavior:
  - two stone tabs (`island-tab-word`, `island-tab-math`) with status dots 🔥 🌙 ✨ computed via `islandOf` for the other island
  - the math path draws the fork
  - `switch-island` button → portal (0.8 s, `portal` sfx) → `ctx.switchIsland`
  - the island chip on the world HUD (`island-chip`)
  - ⛏/boss/villager/ore route to the `math-*` screens on the math island
  - the goal chip uses `nextMathGoal`
  - the first-arrival welcome sequence (chest toast, keypad finger hint on the first digit)
- Test: `island-nav.test.ts` covers the pure dot/status logic (boss ready, night waiting, new) for both islands.

**U7: Math flows, and fuses in the word fights.**
- Files: `src/ui/math-flow.ts`, `src/ui/screens/math-{mining,boss,ride,order}.ts`, math branches in `src/ui/screens/{night,recovery,crafting}.ts` (the crafting challenge on the math island = one fact, untimed), the fuse in `src/ui/screens/boss.ts` (word boss timed) and `night.ts` (fast mobs on both islands), `src/i18n/math/flows.ts`, `tests/unit/ui/math-flow.test.ts`.
- Interfaces:

```ts
export function playMathItem(ctx: AppCtx, root: HTMLElement, ref: MathExerciseRef, opts: PlayOpts & { timed?: boolean }): Promise<MathPlayResult>;
export function islandPool(ctx: AppCtx): ItemRef[];      // current island: word content or math catalog items
export function knownPool(ctx: AppCtx): ItemRef[];       // union of both islands, for every prune
export function fuseFor(ctx: AppCtx, ex: ExerciseSpec | MathExerciseSpec, context: ExerciseContext, itemId: string): ExerciseRunOptions['timer'];
```

- Rules: every `pruneNight`/`pruneNightNow` uses `knownPool`. `startNight`/`shouldStartNight`/`dueItems` use `islandPool`. Fast mob wins drop +1 common. The math boss sparks use `absorbHeartLoss`. Timeouts call `onTimeout`; timed wrongs call `onTimedWrong`; corrects call `recordTimerSample`.
- Tests (fake ctx):
  - a math miss lands in the math island's `pendingMisses` only
  - pruning with `knownPool` keeps math mobs after a word parent-list edit
  - `fuseFor` is null for mining/recovery/quest/crafting/events, null with timers off, and set for boss/warmup/fast mobs on both islands
  - a timeout settles as a miss with one heart lost

**P1: Parents' math screens (screens-dev #2).**
- Files: `src/ui/screens/parents/{math,math-logic,heatmap}.ts`, the timer switch in `parents/settings.ts` (`setting-timers`), the link from `parents/home.ts`, `src/i18n/math/parent.ts`, `tests/unit/ui/parents/math-logic.test.ts`.
- Content:
  - per skill: the highest learned level phrase, and the step/box/last seen per level
  - the heat map: 8×8 for 2–9 (symmetric cells share an item) plus a ×10 strip, coloured learned / in-progress / recent-miss / unseen
  - per island: biomes beaten, the current biome, boss `ready/needed`
- Tests: the heat-map cell state for crafted progress; `f-3x7` colours both (3,7) and (7,3); the anchors appear only in the strip; per-island figures come from `islandOf` (correct while parked); the timer switch writes `settings.timers`.

#### App wiring (lead)

**A1: Boot, switch, clock, hooks.**
- Files: `src/app/{boot,testhooks,router,clock}.ts`, `src/ui/screens/index.ts` (register the new ScreenIds), `tests/unit/app/{island-switch,clock}.test.ts`.
- Work:
  - `ctx.math = createMathRegistry()`
  - `ctx.clock`: real, or manual under `?fakeclock=1`
  - `ctx.runMath`
  - `ctx.switchIsland`: cancel the pending world-save timer → `s.world = world.save()` → `switchIsland(s, to, () => generateMathIsland(seed))` → `world.load(s.world, s.biomes.unlocked, s.currentIsland)` → sync night, explore, boss and villager → `router.go('world')`
  - boot loads the current island with its palette
  - the store's world folding stays top-level
- Tests:
  - `island-switch.test.ts` (fake WorldView + store): a block placed 50 ms before a switch is kept on the word island; the math world never leaks into word; reload (save → load) reopens on the same island
  - `clock.test.ts`: the manual clock's `advance` fires the ticks in order

#### Docs (writer)

**D1: ADRs and the guide.**
- ADR-0044 to ADR-0052 (list in E below) plus the README index rows.
- The math section of the parents' guide, in both `docs/guide/index.html` and `src/ui/screens/parents/guide-content.ts`, in sync: what each game teaches, the fuse and the timer switch, the fact heat map, and why there are no math lists.
- Test: `tests/unit/ui/parents/guide-sync.test.ts` (existing or extended): both copies contain the same math section titles.

#### E2E authoring (tester; written in W2 against the hook contract, run green in W3)

**E0: Helpers.** Add to `tests/e2e/fixtures.ts`/`math-helpers.ts`:
- `game.openMath(ref)`, `game.tapSolution()` (taps `mathTaps()` one by one with `page.tap`), `game.tapWrong()`
- `game.switchIsland(id, { viaUi })`, `game.fuse()`, `game.advanceClock(ms)`
- `?fakeclock=1` in the URL builder
- `v1SaveFixture` loader (writes the T2 fixture to IndexedDB before boot)

### Wave 3: integrate, test, fix (tester + owners, loop ≤ 6)

**E1: Islands, migration, the five games.** Every game spec runs **twice**: (a) through hooks (`answerCurrent(true|false)`) and (b) with real taps on the keypad and tiles (`tapSolution`, `tapWrong`).

| Spec | Key assertions |
|---|---|
| `migration.spec.ts` | Boot with the v1 fixture → the world screen, word island; hearts, inventory, parent lists, the night and the world block count are equal to the fixture; `backup-v1` exists; the map shows ✨ on the math tab. |
| `island-switch.spec.ts` | Two-tap switch via UI (tab → `switch-island`), portal shown, then the math island (`world().island === 'math'`). Shared state is equal across a switch: hearts, xp, inventory, skins, achievements, streak, settings. Separate state: block count, night, biomes, explore. Place a block on math, switch back: the word count is unchanged. Reload reopens the math island. The welcome chest is given once. |
| `math-column.spec.ts` | add and sub at guided/plain/solo: hooks and real taps. A wrong digit shakes and shows help on that column (plain). 2 wrong in one cell → revealed → a miss and −1 heart (once). Leading-zero sub (`10000 − 9999`) is accepted with blank leading cells. The carry block appears (`carry-<col>`). |
| `math-cart.spec.ts` | `fact-choose` taps, `fact-type`, `fact-missing`. The streak raises `data-speed`. A miss brakes. The ore ride (`spawnOre` on math → `math-ride`) gives 6 facts, then loot spills. |
| `math-tower.spec.ts` | ×1 and ×2 digits. The placeholder zero is pre-laid and not tappable. The roof completes. Real taps and hooks. |
| `math-compare.spec.ts` | left/right/equal by taps. Symbols-only flips to the picture after answering. |
| `math-well.spec.ts` | A sum < 1, a sum = 1 (fountain), a mixed number with a second well. A nudge on `11/8` doesn't cost a heart or a try. |
| `math-mining.spec.ts` | A full round of 5: the fact is in slot 3, drops land, a perfect round bonus, `miningRoundsDone` only on the math island. |
| `math-night.spec.ts` | Misses on math → a math night (3 misses, the first night) with number badges; fights are math exercises; the word island has no night; a reload keeps the same exercise per mob (same spec). |
| `math-boss.spec.ts` | Make quarry ready (`math.learn`) → `math-boss`: 2 warm-ups, sparks, 6 timed exercises, 4/6 wins → canyon unlocked + skin; the valley win opens both towers and wells (map fork). |
| `math-order.spec.ts` | The builder's daily order after one math round; the emerald once per day. |
| `math-craft.spec.ts` | Crafting on the math island asks a fact; the cost is paid on correct. |

**E2: Timers, parents, global guards.**

| Spec | Key assertions |
|---|---|
| `timers.spec.ts` (`?fakeclock=1`) | Math boss: `advanceClock(limit + 1)` → a timeout → −1 heart, `outcome.timedOut`, `timers['vertical-add'].factor` relaxed. Word boss: timed (`fuse()` non-null) and a timeout = a miss. A fast word creature: `forceNight(['w-…'], ['w-…'])` → fuse; a normal creature has no fuse. The first night is never timed. Fuse paused while `visibilityState = hidden` (emulated) and during the wrong-digit shake. Mining, recovery, quest, crafting and events: `fuse() === null`. Parents' timer switch off → no fuse anywhere and fast creatures not marked (`world().fastMobs === 0`). |
| `parent-math.spec.ts` | Gate → home → math progress: the heat map shows the seeded progress colours (both symmetric cells), the ×10 strip, the per-island rows (correct for the parked island); the timer switch persists across reload. |
| `math-layout.spec.ts` | At 360×640, the largest layouts (Review Focus #5) have no horizontal or vertical overflow; math rows are `dir=ltr` with digits in visual left-to-right order (bounding-box x ascending for '1','2','3'); keypad tap targets ≥ 48 px. |
| `no-latin.spec.ts` (extend) | Every new ScreenId and every math game state. |
| `rtl.spec.ts` (extend) | The new screens at 360×640. |
| `screens.spec.ts` (extend) | Screenshots of all math screens and games, plus the map with both tabs, to `test-results/screens/math-*.png`. |
| `perf.spec.ts` (extend) | The math island at 4× throttle → fps ≥ 30, including during a night with 6 mobs (2 fast). |
| `offline.spec.ts` (extend) | Offline reload lands on the math island when it was current; a math round plays offline. |

- Run: `npm run build && npx playwright test --workers=1`. Failures go to the owners and the loop repeats (≤ 6); after that the lead fixes directly.

### Wave 4: review, polish, publish preview

- **R1 (math-expert):** a correctness and terminology review of every generator, checker, Hebrew math term, and the screenshots of all five games. Findings are fixed by the owners.
- **R2 (game-designer):** a fun review of the screenshots and a 10-minute scripted run (§7.6 timeline); the top 5 juice items are applied by the owners.
- **R3 (reviewer):** a full review against the design, gameplay, this plan and the Global Constraints, focused on the swap-model hazards (Review Focus #2) and save safety.
- **R4 (hebrew-expert):** all new strings, plus the guide's math section.
- **L1 (lead):**
  - enable `no-placeholders.test.ts`
  - update `CLAUDE.md` (architecture: two islands, `src/math`, timers, new hooks)
  - `npm run verify`, then `npm run build:preview`
  - commit, then report to the user for approval
  - **never promote**

---

## (D) Test hooks (`window.__hgram`, `src/app/testhooks.ts`, lead in A1)

Additions (ADR-0021 still applies: only with `?testhooks=1`):

| Hook | Purpose |
|---|---|
| `island(): IslandId` | the current island |
| `islandState(id): IslandState \| null` | a clone via `islandOf` (works for the parked island) |
| `switchIsland(id): Promise<void>` | `ctx.switchIsland` (the same path as the map button, without the portal animation) |
| `math.catalog(): MathCatalog` | items and biomes |
| `math.generate(ref): MathExerciseSpec` | the spec without showing it (tests compute expectations) |
| `math.play(ref, context = 'mining', timed = false): Promise<MathOutcome>` | opens one math exercise through `playMathItem` (full settle: mastery, drops, hearts) |
| `math.learn(ids: string[], level = 2)` | sets progress to learned (`correct ≥ 2`, box 1, not due) for boss-readiness setups |
| `currentExercise()` | now returns `ExerciseSpec \| MathExerciseSpec` (math specs have `game`) |
| `answerCurrent(correct)` | now also answers math games via `MathGameUi.autoAnswer` through the real handlers |
| `mathTaps(): MathTap[] \| null` | the tap sequence that solves the current math exercise (for real-tap e2e) |
| `mathWrongTap(): MathTap \| null` | one wrong tap for the next expected entry |
| `fuse(): FuseDebug \| null` | the fuse of the current exercise (word or math), or null when untimed |
| `clock.fake(): boolean` | true under `?fakeclock=1` |
| `clock.advance(ms): void` | advances the manual clock and runs the ticks (fuse, exercise `timeMs`) |
| `expireFuse(): boolean` | advances to `limit + 1` on the current fuse |
| `timers(): SaveState['timers']` | adaptation state |
| `forceNight(mobs: string[], fast: string[] = []): void` | sets the current island's night (`active`, `mobs`, `fast`) and syncs the world (`syncNightWorld`) |

`spawnOre`, `dropAt`, `explore` and `forceNightApproach` work on the current island unchanged. On the math island, `spawnOre` + tap leads to `math-ride`.

**Fake clock scope (ADR-0048):** `?fakeclock=1` makes `ctx.clock` manual. It drives only the fuses and the exercise `timeMs`. `Date.now()`, three.js animation and the store's debounce stay real, so existing specs are unaffected. Playwright's `page.clock` is not used: it would also freeze rendering and the 400 ms persist debounce.

---

## (E) Open questions for the USER, and the calls made here

**Questions only the user can answer** (none blocks the build; the default in brackets is what gets built):
1. The app's name is "בונים מילים" (ADR-0022). With a math island, do you want a new name or a subtitle for the whole game (e.g. "בונים מילים ומספרים")? [Default: keep the name; the islands carry their own names.]
2. The game-designer refined your call "beating a boss opens the next biome": after the third math biome the path **forks** (multiplication towers *or* the fraction wells, both open), so a child stuck on 2-digit multiplication still reaches fractions. Is that OK? [Default: yes, as specified.]

**Calls made in this plan** (each one gets an ADR):
- **ADR-0044:** the two-island structure, with the shared vs per-island table of gameplay §5.2. (USER + CALL)
- **ADR-0045: save v2 "active island at top level" (swap model).**
  - Chosen over nesting every island under `islands.*` because it leaves the roughly 180 existing word-island access sites untouched, makes the v1 migration purely additive, and makes switching one atomic update.
  - Cost: the inactive island must be read through `islandOf`, and prune must use the union pool (Review Focus #2).
  - Also: the `backup-v1` copy, `heartPoints` seeded from `totalCorrect % 5`, and `BLOCK_IDS` append-only.
- **ADR-0046: the math item model.**
  - level items `m-<skill>.<n>` and fact items `f-AxB`
  - exercise identity `(itemId, step, seed, variant)`
  - `MathLevelId` is a template type so the ladder sizes can change without a contract change (the ladder spec was not yet written)
  - `night.fast` is stored (stable across reloads and level changes)
- **ADR-0047:** the timer (USER + CALL from gameplay §4), on both islands; the word bosses become timed (a user decision, the one intended word-island change).
- **ADR-0048: the injectable `GameClock` and the fake clock**, instead of Playwright `page.clock`, plus the new test hooks.
- **ADR-0049: the math UI contract.**
  - a separate `runMath` overlay host and a `MathGameFactory` plug-in per game (five parallel builds)
  - the digit keypad's testids `mkey-*`
  - math rows `dir="ltr"`
  - in the compare game, `left`/`right` mean visual sides
  - in the well game, the child fills both the numerator and the denominator, so the "added the denominators" misconception can show; math-expert may change `fields`
- **ADR-0050: economy across islands.** Recipe unlocks follow the word island's biomes wherever the child is, and tradeable blocks are the union of both islands. This keeps the gameplay rule "same recipes" true on the math island. Also the ore caps (3 per island, 5 in total), the order emerald once per day, and heart points.
- **ADR-0051:** the math biome fork (the game-designer's refinement, pending question 2).
- **ADR-0052:** the parents' math screens; no math lists in phase 1 (CALL kept); the timer switch defaults on.
- **Process:**
  - T1 creates every new module as a signature stub, the `PLACEHOLDER(math)` markers, and the Wave 4 no-placeholder guard
  - per-game i18n and CSS files avoid edit conflicts between the five UI tasks
  - separate `math-*` ScreenIds keep the word screens' flows untouched

---

## Task list (machine-readable)

```json
[
  {"id":"T1","owner":"lead","wave":1,"files":["src/core/types.ts","src/core/math-types.ts","src/core/islands.ts","src/core/state.ts","src/app/contracts.ts","src/app/exercise-bridge.ts","src/art/types.ts","src/ui/screens/math/game-api.ts","src/world/world-api.ts","stubs for all W2 modules","PLACEHOLDER sweep","tests/unit/core/islands.test.ts","tests/unit/app/no-placeholders.test.ts"],"dependsOn":[],"goal":"Land all contract changes, signature stubs and a green compile with placeholders"},
  {"id":"T2","owner":"phone-dev","wave":1,"files":["src/data/save.ts","src/data/defaults.ts","src/data/backup.ts","tests/unit/data/save-v2.test.ts","tests/unit/data/fixtures/v1-save.json"],"dependsOn":["T1"],"goal":"Save v2 validation, lossless v1 to v2 migration with backup-v1 copy, backup import of both versions"},
  {"id":"M1","owner":"math-expert","wave":2,"files":["src/math/ladders.ts","src/math/catalog.ts","src/math/hash.ts","src/math/index.ts","src/math/column.ts","design/specs/math-ladders.md","tests/unit/math/catalog.test.ts","tests/unit/math/column.property.test.ts","tests/unit/math/column.check.test.ts","tests/unit/math/registry.test.ts"],"dependsOn":["T1"],"goal":"Ladders, catalog, biomes, registry and property-tested vertical add/sub generator and checker"},
  {"id":"M2","owner":"math-expert","wave":2,"files":["src/math/facts.ts","src/math/tower.ts","tests/unit/math/facts.property.test.ts","tests/unit/math/tower.property.test.ts","tests/unit/math/tower.check.test.ts"],"dependsOn":["T1"],"goal":"Multiplication facts (choose/type/missing) and vertical multiplication generators and checkers"},
  {"id":"M3","owner":"math-expert","wave":2,"files":["src/math/fractions.ts","src/math/compare.ts","src/math/well.ts","tests/unit/math/fractions.test.ts","tests/unit/math/compare.property.test.ts","tests/unit/math/well.property.test.ts","tests/unit/math/well.check.test.ts"],"dependsOn":["T1"],"goal":"Fraction comparison and same-denominator addition generators and checkers with form nudges"},
  {"id":"C1","owner":"game-designer","wave":2,"files":["src/core/timer.ts","src/core/scheduler.ts","tests/unit/core/timer.test.ts","tests/unit/core/fast-mobs.test.ts"],"dependsOn":["T1"],"goal":"Pure adaptive timer, timed-encounter rule and fast-creature selection stored in night.fast"},
  {"id":"C2","owner":"game-designer","wave":2,"files":["src/core/math-mastery.ts","src/core/math-round.ts","src/core/math-outcome.ts","src/core/mastery.ts","src/core/progression.ts","tests/unit/core/math-mastery.test.ts","tests/unit/core/math-round.test.ts","tests/unit/core/math-outcome.test.ts","tests/unit/core/heart-points.test.ts"],"dependsOn":["T1"],"goal":"Math mastery and fast-track, round building and planning, vertical attempt rule, heart points"},
  {"id":"C3","owner":"game-designer","wave":2,"files":["src/core/math-progression.ts","src/core/math-economy.ts","src/core/math-order.ts","src/core/explore.ts","src/core/events.ts","src/core/economy.ts","src/core/goals.ts","design/specs/game-rules-tuning.md","tests/unit/core/math-progression.test.ts","tests/unit/core/math-economy.test.ts","tests/unit/core/math-order.test.ts","tests/unit/core/math-pacing.test.ts","tests/unit/core/explore-islands.test.ts"],"dependsOn":["T1"],"goal":"Math boss readiness/plan/fork unlocks, drops/XP, builder order, per-island ore caps, goals, pacing sim"},
  {"id":"W1","owner":"world-dev","wave":2,"files":["src/world/gen.ts","src/world/math-gen.ts","src/world/view.ts","src/world/mobs.ts","src/world/sky.ts","tests/unit/world/math-gen.test.ts","tests/unit/world/island-load.test.ts"],"dependsOn":["T1"],"goal":"Second island generation and palette, island-aware load, fast-mob marking and number badges, math bosses"},
  {"id":"ART","owner":"block-artist","wave":2,"files":["src/art/blocks.ts","src/art/bosses.ts","src/art/avatar.ts","src/art/icons.ts","src/art/ui.ts","src/art/index.ts","tests/unit/art/math-art.test.ts"],"dependsOn":["T1"],"goal":"8 math blocks, 5 bosses, 5 skins, island palette and math UI SVGs, replacing art placeholders"},
  {"id":"SND","owner":"sound-designer","wave":2,"files":["src/audio/sfx.ts","tests/unit/audio/sfx.test.ts"],"dependsOn":["T1"],"goal":"Crack scale, carry tok, cart whistle/brake, tower clunk, well glug, fuse hiss/pop, portal chord"},
  {"id":"HE1","owner":"hebrew-expert","wave":2,"files":["src/i18n/math/common.ts","tests/unit/ui/i18n.test.ts"],"dependsOn":["T1"],"goal":"Hebrew names for islands, biomes, bosses, skins, skills and the standard math terms"},
  {"id":"U0","owner":"screens-dev","wave":2,"files":["src/ui/screens/math/overlay.ts","src/ui/components/digit-keypad.ts","src/ui/components/fuse.ts","src/ui/fuse-model.ts","src/ui/screens/exercise.ts","tests/unit/ui/fuse-model.test.ts","tests/unit/ui/digit-keypad.test.ts","tests/unit/ui/math-overlay.test.ts","tests/unit/ui/exercise-overlay.test.ts"],"dependsOn":["T1"],"goal":"Math overlay host, digit keypad, and the fuse for both word and math exercises"},
  {"id":"U1","owner":"screens-dev","wave":2,"files":["src/ui/screens/math/column.ts","src/ui/screens/math/column.css","src/i18n/math/column.ts","tests/unit/ui/math/column.test.ts"],"dependsOn":["T1"],"goal":"Column mine game (vertical add/sub) with crack, carry/borrow blocks and stuck-only help"},
  {"id":"U2","owner":"screens-dev","wave":2,"files":["src/ui/screens/math/cart.ts","src/ui/screens/math/cart.css","src/i18n/math/cart.ts","tests/unit/ui/math/cart.test.ts"],"dependsOn":["T1"],"goal":"Minecart facts game with streak speed-up, hop in rounds and the 6-fact ride"},
  {"id":"U3","owner":"screens-dev","wave":2,"files":["src/ui/screens/math/tower.ts","src/ui/screens/math/tower.css","src/i18n/math/tower.ts","tests/unit/ui/math/tower.test.ts"],"dependsOn":["T1"],"goal":"Tower game for vertical multiplication: floors, placeholder zero, roof sum"},
  {"id":"U4","owner":"screens-dev","wave":2,"files":["src/ui/screens/math/compare.ts","src/ui/screens/math/compare.css","src/i18n/math/compare.ts","tests/unit/ui/math/compare.test.ts"],"dependsOn":["T1"],"goal":"Who-is-bigger fraction compare game with picture/symbol views and proof flip"},
  {"id":"U5","owner":"screens-dev","wave":2,"files":["src/ui/screens/math/well.ts","src/ui/screens/math/well.css","src/i18n/math/well.ts","tests/unit/ui/math/well.test.ts"],"dependsOn":["T1"],"goal":"Well-filling fraction addition game with overflow to a mixed number and form nudges"},
  {"id":"U6","owner":"screens-dev","wave":2,"files":["src/ui/screens/map.ts","src/ui/screens/world.ts","src/ui/components/portal.ts","src/ui/island-nav.ts","src/i18n/math/nav.ts","tests/unit/ui/island-nav.test.ts"],"dependsOn":["T1"],"goal":"Map island tabs with status dots and fork path, portal switch, island chip and math routing, welcome"},
  {"id":"U7","owner":"screens-dev","wave":2,"files":["src/ui/math-flow.ts","src/ui/screens/math-mining.ts","src/ui/screens/math-boss.ts","src/ui/screens/math-ride.ts","src/ui/screens/math-order.ts","src/ui/screens/night.ts","src/ui/screens/boss.ts","src/ui/screens/recovery.ts","src/ui/screens/crafting.ts","src/i18n/math/flows.ts","tests/unit/ui/math-flow.test.ts"],"dependsOn":["T1"],"goal":"Math round/boss/ride/order flows, math night and recovery, fuses on word bosses and fast mobs"},
  {"id":"P1","owner":"screens-dev","wave":2,"files":["src/ui/screens/parents/math.ts","src/ui/screens/parents/math-logic.ts","src/ui/screens/parents/heatmap.ts","src/ui/screens/parents/settings.ts","src/ui/screens/parents/home.ts","src/i18n/math/parent.ts","tests/unit/ui/parents/math-logic.test.ts"],"dependsOn":["T1"],"goal":"Parents' math progress (skills, 2-9 fact heat map, per island) and the timer switch"},
  {"id":"A1","owner":"lead","wave":2,"files":["src/app/boot.ts","src/app/testhooks.ts","src/app/router.ts","src/app/clock.ts","src/ui/screens/index.ts","tests/unit/app/island-switch.test.ts","tests/unit/app/clock.test.ts"],"dependsOn":["T1","T2"],"goal":"Wire math registry, clock, runMath and switchIsland into AppCtx; boot on current island; new test hooks"},
  {"id":"D1","owner":"writer","wave":2,"files":["design/decisions/ADR-0044..0052","design/decisions/README.md","docs/guide/index.html","src/ui/screens/parents/guide-content.ts","design/real-phone-checklist.md"],"dependsOn":["T1"],"goal":"ADRs for every call, the math section of the parents' guide in both copies, phone checklist"},
  {"id":"E0","owner":"tester","wave":2,"files":["tests/e2e/fixtures.ts","tests/e2e/math-helpers.ts"],"dependsOn":["T1"],"goal":"E2E helpers for math hooks, real-tap solutions, fake clock, island switching, v1 fixture loading"},
  {"id":"E1","owner":"tester","wave":3,"files":["tests/e2e/migration.spec.ts","tests/e2e/island-switch.spec.ts","tests/e2e/math-column.spec.ts","tests/e2e/math-cart.spec.ts","tests/e2e/math-tower.spec.ts","tests/e2e/math-compare.spec.ts","tests/e2e/math-well.spec.ts","tests/e2e/math-mining.spec.ts","tests/e2e/math-night.spec.ts","tests/e2e/math-boss.spec.ts","tests/e2e/math-order.spec.ts","tests/e2e/math-craft.spec.ts"],"dependsOn":["E0","A1","M1","M2","M3","C1","C2","C3","W1","U0","U1","U2","U3","U4","U5","U6","U7"],"goal":"Island, migration and per-game e2e, each via hooks and via real taps; fix loop with owners"},
  {"id":"E2","owner":"tester","wave":3,"files":["tests/e2e/timers.spec.ts","tests/e2e/parent-math.spec.ts","tests/e2e/math-layout.spec.ts","tests/e2e/no-latin.spec.ts","tests/e2e/rtl.spec.ts","tests/e2e/screens.spec.ts","tests/e2e/perf.spec.ts","tests/e2e/offline.spec.ts"],"dependsOn":["E0","A1","C1","U0","U7","P1","W1","ART"],"goal":"Timeouts with fake clock on both islands, parents' math screens, layout/no-Latin/RTL/perf/offline guards"},
  {"id":"R1","owner":"math-expert","wave":4,"files":["review report"],"dependsOn":["E1","E2"],"goal":"Correctness and Hebrew terminology review of generators, checkers and game screenshots"},
  {"id":"R2","owner":"game-designer","wave":4,"files":["review report"],"dependsOn":["E1","E2"],"goal":"Fun review of screenshots and the first-ten-minutes run; top juice fixes routed to owners"},
  {"id":"R3","owner":"reviewer","wave":4,"files":["review report"],"dependsOn":["E1","E2"],"goal":"Full review vs design, gameplay spec, plan and Global Constraints; swap-model and save-safety focus"},
  {"id":"R4","owner":"hebrew-expert","wave":4,"files":["src/i18n/math/*.ts (review)","docs/guide/index.html (review)"],"dependsOn":["E1","E2","D1"],"goal":"Review all new Hebrew strings and the guide's math section"},
  {"id":"L1","owner":"lead","wave":4,"files":["tests/unit/app/no-placeholders.test.ts","CLAUDE.md","docs/preview/**"],"dependsOn":["R1","R2","R3","R4"],"goal":"Enable no-placeholder guard, update CLAUDE.md, verify, build preview; never promote"}
]
```
