/**
 * Contracts between the app shell, screens, the 3D world and services.
 * See design/plans/2026-12-13-h-gram-build-plan.md §Interfaces.
 */
import type {
  Audio, BlockId, GroundDrop, OreSpot, Channel, ContentItem, ExerciseContext, ExerciseOutcome, ExerciseSpec,
  Recipe, BiomeDef, Rng, SaveState, SkinId, Stt, Tts,
  IslandId, MathCatalog, MathItem, MathExerciseRef, MathExerciseSpec, MathAnswer, MathCheck, EntryStep,
  MathOutcome, TimerKey, VerticalSpec,
  CitadelContent, MathPart, OpsSpec, OpsStepCheck, PartValue, PartsSpec, TableChallengeReq,
  TableSpec, CitadelView, TableMonumentView,
} from '../core/types';

// ───────────── 3D world (src/world/) ─────────────

export interface MobView {
  id: string;
  itemId: string;
  kind: MobKind;
  /** Timed creature: lit fuse, orange glow, quicker bob, approach at the fast speed. */
  fast?: boolean;
  /** Small digit badge over a math creature, e.g. '7×8' or '+'. Digits and math signs only. */
  badge?: string;
}
export type MobKind = 'slime' | 'skeleton' | 'spider' | 'zombie' | 'ghost' | 'golem';
export type BossKind = 'sand-worm' | 'treant' | 'yeti' | 'stone-giant' | 'cave-dragon' | 'fire-king' | MathBossKind
  /** The citadel's scroll guardian (spelling-advanced-gameplay §3.6). */
  | 'ink-dragon';
/** Math-island bosses (quarry, canyon, valley, towers, wells; phase 2: falls, farm, temple, village). */
export type MathBossKind = 'digit-golem' | 'borrow-crow' | 'thunder-engine' | 'tower-warden' | 'well-spirit'
  | 'mist-serpent' | 'raging-bull' | 'web-weaver' | 'trickster-merchant';

export type WorldTap =
  | { kind: 'block'; x: number; y: number; z: number; block: BlockId; place: { x: number; y: number; z: number } | null; inReach: boolean }
  | { kind: 'drop'; dropId: number }
  | { kind: 'mob'; mobId: string }
  | { kind: 'villager' }
  | { kind: 'boss' }
  | { kind: 'event' }
  /** Phase 2: the multiplication-table frame (math island) and the citadel tower (word island). */
  | { kind: 'table' }
  | { kind: 'citadel' }
  | { kind: 'ground'; x: number; z: number };

export type WalkTarget =
  | { x: number; z: number }
  | { mobId: string }
  | { actor: 'villager' | 'boss' | 'event' | 'table' | 'citadel' }
  | { dropId: number };
export type WalkResult = 'arrived' | 'nearest' | 'cancelled';

/** WorldView.debug() (ADR-0043 shape, plus the math island fields). */
export interface WorldDebug {
  blocks: number; mobs: number; night: boolean; fps: number;
  avatar: { x: number; y: number; z: number };
  walking: boolean; drops: number; ores: number; approaching: boolean;
  /** Event marker state. */
  event?: unknown;
  /** Live (not dying) mobs in setMobs order, feet position in block units. */
  mobList?: { id: string; x: number; y: number; z: number }[];
  /** The island loaded last (load(..., island)). */
  island: IslandId;
  /** Live mobs with fast = true. */
  fastMobs: number;
  /** Phase 2: the table frame as last set (null = hidden). */
  table?: { lit: number; cracked: number; rows: number; complete: boolean; gold: boolean } | null;
  /** Phase 2: the citadel tower as last set (null = hidden). */
  citadel?: { floors: number; crowns: number } | null;
}

/** TableMonumentView and CitadelView live in core (src/core/types.ts) so core can build them. */
export type { CitadelView, TableMonumentView };

export interface WorldView {
  /** Creates the canvas inside container and starts rendering. */
  mount(container: HTMLElement): void;
  /**
   * Replace all world data (after load or an island switch). `island` selects the palette
   * (sky, fog, light tint, clouds, rim), the generator and the biome order. Default 'word'.
   */
  load(world: SaveState['world'], biomeIds: string[], island?: IslandId): void;
  /** Serialize current world back to save form. */
  save(): SaveState['world'];
  getBlock(x: number, y: number, z: number): BlockId | null;
  setBlock(x: number, y: number, z: number, id: BlockId | null): void;
  /** Grow the island to include a new biome region (called on biome unlock). */
  expandForBiome(biome: string): void;
  setNight(night: boolean, animate?: boolean): void;
  setMobs(mobs: MobView[]): void;
  /** Play the mob/boss defeat effect (particles + poof). */
  defeatMob(mobId: string): Promise<void>;
  setVillager(visible: boolean): void;
  setBoss(kind: BossKind | null): void;
  setAvatarSkin(skin: SkinId): void;
  walkAvatarTo(x: number, z: number): void;
  setReach(r: { radius: number; up: number; down: number }): void;
  showReach(on: boolean): void;
  walkTo(target: WalkTarget, stopWithin?: number): Promise<WalkResult>;
  avatarPos(): { x: number; y: number; z: number };
  onAvatarMove(cb: (p: { x: number; y: number; z: number }) => void): void;
  project(x: number, y: number, z: number): { x: number; y: number } | null;
  highlight(cell: { x: number; y: number; z: number } | null): void;
  setDrops(drops: GroundDrop[]): void;
  collectFx(dropId: number): void;
  setOres(ores: OreSpot[]): void;
  oreCandidates(): { x: number; y: number; z: number }[];
  /** Night approach. `fastSpeed` (blocks/s) is used by mobs with fast = true (default: speed). */
  setMobApproach(opts: { speed: number; fastSpeed?: number; contactDist: number } | null): void;
  onMobContact(cb: (mobId: string) => void): void;
  setCameraFollow(on: boolean): void;
  /** Set/clear the special event marker on the island (null = hide). */
  setEventMarker(kind: 'map' | 'chest' | 'trader' | null): void;
  /** Phase 2: show/update the multiplication-table frame (math island only; null hides it). Taps report { kind: 'table' }. */
  setTableMonument(view: TableMonumentView | null): void;
  /** Phase 2: show/update the citadel tower (word island only; null hides it). Taps report { kind: 'citadel' }. */
  setCitadel(view: CitadelView | null): void;
  /** Particle burst at a block (break effect). */
  burst(x: number, y: number, z: number, block: BlockId): void;
  onTap(cb: (t: WorldTap) => void): void;
  /** Smooth orbit for a share clip. Resolves when the orbit finishes. */
  orbitClip(durationMs: number): Promise<void>;
  canvas(): HTMLCanvasElement;
  /** Pause rendering while a full-screen overlay covers the world (battery). */
  setPaused(paused: boolean): void;
  dispose(): void;
  /** Test/debug: canvas-local CSS px where a tap picks the index-th live mob, or null. */
  mobScreen(index: number): { x: number; y: number } | null;
  /** Test/debug only: counts and state without pixel inspection. */
  debug(): WorldDebug;
}

// ───────────── Content registry (src/content/) ─────────────

export interface ContentRegistry {
  /** Built-in + active parent items. */
  all(): ContentItem[];
  get(id: string): ContentItem | undefined;
  byBiome(biome: string): ContentItem[];
  recipes(): Recipe[];
  biomes(): BiomeDef[];
  /** Re-read active parent lists from the store (after parent edits). */
  refreshParentItems(state: SaveState): void;
  /**
   * Phase 2: the citadel's content (families, homophone sets, prefix splits, scrolls, items). Its items are NOT in
   * all() / byBiome() (word pools stay unchanged); get() resolves them.
   */
  citadel(): CitadelContent;
}

// ───────────── Math registry (src/math/, math-expert) ─────────────

export interface MathRegistry {
  catalog(): MathCatalog;
  get(id: string): MathItem | undefined;
  generate(ref: MathExerciseRef): MathExerciseSpec;
  check(spec: MathExerciseSpec, answer: MathAnswer): MathCheck;
  /** Vertical games: the entries in order, with expected digits (the UI and the test hooks follow this). */
  entries(spec: VerticalSpec): EntryStep[];
  /** Phase 2: the multiplication-table challenge for cells core/fact-table.ts picked. */
  generateTable(req: TableChallengeReq): TableSpec;
  /**
   * Phase 2, parts games: the live check of one part (feedback within 100 ms). A nudge uses no try. A wrong part
   * may carry a misconception. `check` still decides the whole exercise.
   */
  checkPart(spec: PartsSpec, index: number, value: PartValue): MathCheck;
  /** Phase 2, ops step mode: is `tapped` a valid next operation after `done` (node ids resolved so far)? */
  opsStep(spec: OpsSpec, done: readonly number[], tapped: number): OpsStepCheck;
}

/** Re-exported for the parts games (MathPart is in core/math-types.ts). */
export type { MathPart };

// ───────────── Clock (src/app/clock.ts, ADR-0048) ─────────────

/** Monotonic clock for fuses and exercise timing. Prod: performance.now + rAF. ?fakeclock=1: manual. */
export interface GameClock {
  now(): number;
  /** Subscribe to frame ticks; returns the unsubscribe function. */
  onTick(cb: (now: number) => void): () => void;
  readonly fake: boolean;
}

/** The fuse of the current exercise, for test hooks. */
export interface FuseDebug { key: TimerKey; limitMs: number; elapsedMs: number; paused: boolean; expired: boolean }

// ───────────── Store (src/app/store.ts) ─────────────

export interface Store {
  get(): SaveState;
  /** Mutate in place via recipe; notifies subscribers and schedules a debounced save. */
  update(recipe: (s: SaveState) => void): void;
  subscribe(cb: (s: SaveState) => void): () => void;
  /** Force-persist now (on pagehide / visibilitychange). */
  flush(): Promise<void>;
}

// ───────────── Exercise runner (src/ui/screens/exercise.ts) ─────────────

export interface ExerciseRunOptions {
  context: ExerciseContext;
  /** Show progress like "3/5". */
  progress?: { index: number; total: number };
  /** Hearts shown & lost on wrong answers (false in recovery). */
  heartsAtStake: boolean;
  /** Timed fight. null/absent = untimed. Callers pass null when settings.timers is false. */
  timer?: { key: TimerKey; limitMs: number } | null;
  /** Called before a heart is taken; true = absorbed (math boss spark). The ⚡ pops instead of a heart. */
  absorbHeartLoss?: () => boolean;
}

// ───────────── App context passed to every screen ─────────────

export interface AppCtx {
  channel: Channel;
  store: Store;
  content: ContentRegistry;
  rng: Rng;
  tts: Tts;
  stt: Stt;
  audio: Audio;
  world: WorldView;
  now(): number;
  router: Router;
  /** Runs one exercise as a full-screen overlay and resolves with the outcome. */
  runExercise(spec: ExerciseSpec, opts: ExerciseRunOptions): Promise<ExerciseOutcome>;
  /** Short toast message (Hebrew). */
  toast(text: string): void;
  /** Math content: catalog, generators and checkers. */
  math: MathRegistry;
  /** Fuses and exercise timing read only this clock. */
  clock: GameClock;
  /** Runs one math exercise in the math overlay host. */
  runMath(spec: MathExerciseSpec, opts: ExerciseRunOptions): Promise<MathOutcome>;
  /** Fold the world, switchIsland(), world.load(... island), resync night/explore/boss; resolves when the new island shows. */
  switchIsland(to: IslandId): Promise<void>;
}

export type ScreenId =
  | 'splash' | 'onboarding' | 'world' | 'mining' | 'crafting' | 'inventory' | 'night' | 'boss'
  | 'recovery' | 'quest' | 'achievements' | 'skins' | 'share' | 'map' | 'event'
  | 'parent-gate' | 'parent-home' | 'parent-lists' | 'parent-list-edit' | 'parent-progress' | 'parent-settings' | 'parent-guide'
  /** Math round (4 level slots + 1 fact, or 3 + 2 in the valley). */
  | 'math-mining'
  /** 2 warm-up facts (minecart charge-up) + 6 timed exercises. */
  | 'math-boss'
  /** Minecart ride: the 6-fact ore reward ('סלע נוצץ' on the math island). */
  | 'math-ride'
  /** Builder's daily order (math villager). */
  | 'math-order'
  /** Parents: per-skill progress, the 2–9 fact heat map, per-island status. */
  | 'parent-math'
  /** Phase 2: the multiplication-table screen (cells, rows to craft, row rides). params: { readOnly?: '1' } (parents' view). */
  | 'math-table'
  /** Phase 2: the diamond-pickaxe jump challenge of one biome. params: { biome } */
  | 'math-jump'
  /** Phase 2: the citadel hub (stations, tiers, keys). */
  | 'citadel'
  /** Phase 2: one citadel run. params: { station, tier } */
  | 'citadel-station';

export interface Screen {
  /** Mount into root (an RTL overlay layer above the world canvas). */
  mount(root: HTMLElement, ctx: AppCtx, params: Record<string, string>): void | Promise<void>;
  unmount(): void;
  /** true → the 3D world is hidden/paused under this screen. */
  readonly fullscreen: boolean;
}

export interface Router {
  go(id: ScreenId, params?: Record<string, string>): Promise<void>;
  back(): Promise<void>;
  current(): ScreenId;
}

export type ScreenFactory = () => Screen;
