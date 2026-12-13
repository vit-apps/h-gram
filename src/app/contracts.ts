/**
 * Contracts between the app shell, screens, the 3D world and services.
 * See design/plans/2026-12-13-h-gram-build-plan.md §Interfaces.
 */
import type {
  Audio, BlockId, Channel, ContentItem, ExerciseContext, ExerciseOutcome, ExerciseSpec,
  Recipe, BiomeDef, Rng, SaveState, SkinId, Stt, Tts,
} from '../core/types';

// ───────────── 3D world (src/world/) ─────────────

export interface MobView { id: string; itemId: string; kind: MobKind }
export type MobKind = 'slime' | 'skeleton' | 'spider' | 'zombie' | 'ghost' | 'golem';
export type BossKind = 'sand-worm' | 'treant' | 'yeti' | 'stone-giant' | 'cave-dragon' | 'fire-king';

export type WorldTap =
  | { kind: 'place'; x: number; y: number; z: number }       // empty cell adjacent to tapped face
  | { kind: 'break'; x: number; y: number; z: number; block: BlockId }  // long-press on a block
  | { kind: 'mob'; mobId: string }
  | { kind: 'villager' }
  | { kind: 'boss' }
  | { kind: 'event' }
  | { kind: 'ground'; x: number; z: number };

export interface WorldView {
  /** Creates the canvas inside container and starts rendering. */
  mount(container: HTMLElement): void;
  /** Replace all world data (after load). */
  load(world: SaveState['world'], biomeIds: string[]): void;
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
  /** Set/clear the special event marker on the island (null = hide). */
  setEventMarker(kind: 'map' | 'chest' | 'trader' | null): void;
  /** Particle burst at a block (break effect). */
  burst(x: number, y: number, z: number, block: BlockId): void;
  onTap(cb: (t: WorldTap) => void): void;
  /** Smooth orbit for a share clip. Resolves when the orbit finishes. */
  orbitClip(durationMs: number): Promise<void>;
  canvas(): HTMLCanvasElement;
  /** Pause rendering while a full-screen overlay covers the world (battery). */
  setPaused(paused: boolean): void;
  dispose(): void;
  /** Test/debug only: counts and state without pixel inspection. */
  debug(): { blocks: number; mobs: number; night: boolean; fps: number; avatar: { x: number; z: number } };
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
}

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
}

export type ScreenId =
  | 'splash' | 'onboarding' | 'world' | 'mining' | 'crafting' | 'inventory' | 'night' | 'boss'
  | 'recovery' | 'quest' | 'achievements' | 'skins' | 'share' | 'map' | 'event'
  | 'parent-gate' | 'parent-home' | 'parent-lists' | 'parent-list-edit' | 'parent-progress' | 'parent-settings' | 'parent-guide';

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
