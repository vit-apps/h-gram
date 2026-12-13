/**
 * Shared contracts for h-gram. Every module builds against these types.
 * Changing anything here is an architecture change → needs a decision record
 * (design/decisions/) and the reviewer's sign-off.
 *
 * Code identifiers are English; every user-visible string lives in
 * src/i18n/he.ts and is Hebrew only.
 */

// ───────────────────────── Content ─────────────────────────

/** Grade band. 5 = "4th grade plus" (stretch content). */
export type Grade = 2 | 3 | 4 | 5;

export type BiomeId = 'meadow' | 'forest' | 'desert' | 'mountains' | 'caves' | 'fire';

/** Spelling trap a content item trains. Drives distractors, misspellings, progress reports. */
export type SpellTag =
  | 'tet-tav'        // ט / ת
  | 'kaf-kuf'        // כ / ק
  | 'samech-sin'     // ס / שׂ
  | 'alef-ayin'      // א / ע
  | 'het-chaf'       // ח / כ
  | 'vav-bet'        // ו / ב
  | 'final-letters'  // ך ם ן ף ץ
  | 'male-haser'     // matres lectionis: ו / י added in full spelling
  | 'he-alef-end'    // word-final ה / א
  | 'double-vav-yod' // וו / יי in full spelling
  | 'prefix'         // ו/ה/ב/כ/ל/מ/ש prefixes glued to the word
  | 'plural-suffix'  // ים / ות endings
  | 'basic';         // no specific trap, general practice

export type ContentSource = 'builtin' | 'parent';

interface ItemBase {
  /** Stable id. Built-in: 'w-<slug>' / 's-<slug>'. Parent: 'p-<listId>-<n>'. */
  id: string;
  /** Correct spelling, כתיב מלא, NO nikud. This is what the child must produce. */
  text: string;
  /** Same text WITH nikud, used only to feed TTS. Never displayed. */
  speak?: string;
  /** Other accepted spellings (e.g. 'אימא' for 'אמא'). No nikud. */
  variants?: string[];
  grade: Grade;
  biome: BiomeId;
  tags: SpellTag[];
  source: ContentSource;
  /** Parent list this item came from. */
  listId?: string;
  /** Key in the IndexedDB 'audio' store of a parent recording; overrides TTS. */
  audioId?: string;
}

export interface WordItem extends ItemBase {
  kind: 'word';
  /** Short Hebrew clue shown in visual exercises ("מקום מגורים"). */
  hint?: string;
  /** Block/item this word crafts or names, if any. */
  craftId?: CraftId;
}

export interface SentenceItem extends ItemBase {
  kind: 'sentence';
  /** Words in the sentence that are the learning target (used by find-the-mob / missing-word). Must appear verbatim in text. */
  focus: string[];
}

export type ContentItem = WordItem | SentenceItem;

// ───────────────────────── Exercises ─────────────────────────

/** The 10-step ladder from the concept doc, plus 'recovery' variants reuse these types. */
export type ExerciseType =
  | 'missing-letter'   // 1
  | 'pick-correct'     // 2
  | 'scramble'         // 3
  | 'sound-alike'      // 4
  | 'hear-tiles'       // 5
  | 'hear-type'        // 6
  | 'find-mob'         // 7  (sentence)
  | 'missing-word'     // 8  (sentence)
  | 'dictation'        // 9  (sentence)
  | 'broken-ai';       // 10 (sentence)

/** Ladder of exercise types available per item kind, easiest first. Index = mastery level. */
export const WORD_LADDER: readonly ExerciseType[] = [
  'missing-letter', 'pick-correct', 'scramble', 'sound-alike', 'hear-tiles', 'hear-type',
] as const;
export const SENTENCE_LADDER: readonly ExerciseType[] = [
  'find-mob', 'missing-word', 'dictation', 'broken-ai',
] as const;

/** Why an exercise is being shown. Affects rewards, not checking. */
export type ExerciseContext = 'mining' | 'crafting' | 'mob' | 'boss' | 'recovery' | 'quest';

/**
 * A fully generated, ready-to-render exercise. Pure data (no DOM).
 * Produced by core/exercises/generate.ts, rendered by ui/screens/exercise.ts,
 * checked by core/exercises/check.ts.
 */
export type ExerciseSpec =
  | { type: 'missing-letter'; itemId: string; display: string[]; /** index of the blank in display */ blank: number; options: string[]; answer: string; hint?: string; speak: boolean }
  | { type: 'pick-correct'; itemId: string; options: string[]; answer: string; hint?: string; speak: boolean }
  | { type: 'scramble'; itemId: string; tiles: string[]; answer: string; hint?: string; speak: boolean }
  | { type: 'sound-alike'; itemId: string; display: string[]; blank: number; options: string[]; answer: string; tag: SpellTag; hint?: string; speak: true }
  | { type: 'hear-tiles'; itemId: string; tiles: string[]; answer: string; hint?: string; speak: true }
  | { type: 'hear-type'; itemId: string; answer: string; hint?: string; speak: true }
  | { type: 'find-mob'; itemId: string; words: string[]; /** index of the misspelled word */ wrongIndex: number; answer: string; speak: boolean }
  | { type: 'missing-word'; itemId: string; words: string[]; blank: number; answer: string; speak: true }
  | { type: 'dictation'; itemId: string; answer: string; speak: true }
  | { type: 'broken-ai'; itemId: string; /** robot's wrong transcript */ shown: string; answer: string; speak: true };

/** What the child submitted. Tile/option exercises submit a string; find-mob submits index + fixed word. */
export type ExerciseAnswer =
  | { kind: 'text'; value: string }
  | { kind: 'find-mob'; index: number; value: string };

export interface CheckResult {
  correct: boolean;
  /** Normalized expected answer for feedback display. */
  expected: string;
  /** Letter/word positions that differ, for highlighting (indices into expected graphemes / words). */
  diff: number[];
}

export interface ExerciseOutcome {
  spec: ExerciseSpec;
  correct: boolean;
  /** ms from show to submit. */
  timeMs: number;
  /** true if the child pressed "hear again" at least once. */
  replayed: boolean;
}

// ───────────────────────── Progress & scheduling ─────────────────────────

export interface ItemProgress {
  /** Index into the item's ladder (WORD_LADDER / SENTENCE_LADDER). */
  level: number;
  /** Leitner box 0..5 → spaced-repetition interval. */
  box: number;
  /** Epoch ms when the item is next due for review (night mob candidate). */
  due: number;
  /** Consecutive correct answers at the current level. */
  streak: number;
  seen: number;
  correct: number;
  wrong: number;
  lastSeen: number;
}

// ───────────────────────── World / economy ─────────────────────────

/** Block ids placed in the voxel world. 0 = air (never in inventory). */
export type BlockId =
  | 'grass' | 'dirt' | 'stone' | 'wood' | 'planks' | 'leaves' | 'sand' | 'sandstone' | 'cactus'
  | 'snow' | 'ice' | 'glass' | 'brick' | 'coal-ore' | 'iron-ore' | 'gold-ore' | 'diamond-ore'
  | 'iron-block' | 'gold-block' | 'diamond-block' | 'emerald-block' | 'lava-rock' | 'glow-stone'
  | 'wool-red' | 'wool-blue' | 'wool-yellow' | 'wool-white' | 'flower' | 'torch' | 'door' | 'bed'
  | 'chest' | 'lantern' | 'fence' | 'bookshelf' | 'crafting-table';

/** Materials that drop from mining and are spent in recipes (not placeable by themselves). */
export type MaterialId = 'stick' | 'coal' | 'iron' | 'gold' | 'diamond' | 'emerald' | 'string' | 'apple' | 'golden-apple';

/** Tools are owned items (count ≥ 1 = owned) stored in the inventory. */
export type ToolId = 'sword' | 'pickaxe' | 'shield';

export type InventoryId = BlockId | MaterialId | ToolId;

/** Things you can craft. Crafted items are mostly placeable blocks. */
export type CraftId = BlockId | ToolId;

export interface Recipe {
  id: CraftId;
  /** Word item the child must write (hear→type, or hear→tiles at low mastery). */
  wordId: string;
  cost: Partial<Record<InventoryId, number>>;
  /** How many of the result are produced. */
  yields: number;
  /** Biome where the recipe unlocks. */
  biome: BiomeId;
}

export interface BiomeDef {
  id: BiomeId;
  order: number;
  /** Grade band of new content introduced in this biome. */
  grades: Grade[];
  /** Blocks unlocked (placeable / droppable) when the biome opens. */
  blocks: BlockId[];
  /** Fraction of the biome's items that must be at level ≥ 2 before the boss can be challenged. */
  bossThreshold: number;
  /** Skin awarded for beating the boss. */
  rewardSkin: SkinId;
}

export type SkinId = 'classic' | 'explorer' | 'knight' | 'desert-runner' | 'mountain-climber' | 'miner' | 'fire-hero' | 'ninja' | 'astronaut';

export type AchievementId =
  | 'first-block' | 'first-craft' | 'first-night' | 'first-boss' | 'streak-3' | 'streak-7' | 'streak-30'
  | 'words-50' | 'words-200' | 'words-500' | 'first-diamond' | 'perfect-round' | 'builder-100' | 'builder-1000'
  | 'quest-done' | 'dictation-master' | 'robot-fixer' | 'all-biomes';

// ───────────────────────── Special events ─────────────────────────

export type EventKind = 'crossword' | 'secret-word' | 'letter-chest';

export interface EventOffer {
  kind: EventKind;
  source: 'daily' | 'boss';
  /** 'YYYY-MM-DD' local day the offer was made. Daily offers expire when the day changes. */
  day: string;
  /** The puzzle is rebuilt from this seed. */
  seed: number;
}

export interface EventsState {
  lastDailyDay: string | null;
  pending: EventOffer[];
  done: Partial<Record<EventKind, number>>;
}

// ───────────────────────── Save state ─────────────────────────

export interface ParentList {
  id: string;
  /** Parent-chosen Hebrew title ("מילים לשבוע 3"). */
  title: string;
  createdAt: number;
  active: boolean;
  /** Items are stored here (source: 'parent') and merged into the content pool at runtime. */
  items: ContentItem[];
  /** Quest state for the villager. */
  questDone: boolean;
}

export interface WorldSave {
  /** Dimensions [x, y, z]. y is up. */
  size: [number, number, number];
  /** Base64 of a Uint8Array of length x*y*z, block index (see world/blocks-index.ts) per cell, 0 = air. Index = x + z*sx + y*sx*sz. */
  blocks: string;
  avatar: { x: number; z: number };
}

export interface DailyStat {
  /** 'YYYY-MM-DD' local date. */
  day: string;
  exercises: number;
  correct: number;
  minutes: number;
}

export interface Settings {
  sfxVolume: number;   // 0..1
  musicVolume: number; // 0..1
  /** Parent switch: allow microphone in broken-ai. */
  voiceInput: boolean;
  /** Speech rate multiplier for TTS, 0.6..1.2. */
  speechRate: number;
}

export interface GroundDrop { id: number; item: InventoryId; count: number; x: number; y: number; z: number }
export interface OreSpot { id: number; block: 'coal-ore' | 'iron-ore' | 'gold-ore' | 'diamond-ore'; x: number; y: number; z: number; day: string }
export interface ExploreState {
  drops: GroundDrop[];
  ores: OreSpot[];
  nextId: number;
  oreDay: string | null;
  oreSpawnsToday: number;
  miningRoundsDone: number;
  tutorial: { walk: boolean; ring: boolean; skipped: boolean };
}

export interface SaveState {
  version: 1;
  createdAt: number;
  profile: { name: string; skin: SkinId; onboarded: boolean };
  hearts: number;      // 0..MAX_HEARTS
  xp: number;
  inventory: Partial<Record<InventoryId, number>>;
  world: WorldSave;
  progress: Record<string, ItemProgress>;
  biomes: { unlocked: BiomeId[]; current: BiomeId; bossesBeaten: BiomeId[] };
  night: { active: boolean; mobs: string[]; lastNightDay: string | null; pendingMisses: string[] };
  achievements: Partial<Record<AchievementId, number>>;
  skins: SkinId[];
  stats: { daily: DailyStat[]; streakDays: number; lastPlayDay: string | null; blocksPlaced: number; totalExercises: number; totalCorrect: number };
  settings: Settings;
  parentLists: ParentList[];
  events: EventsState;
  explore: ExploreState;
}

export const MAX_HEARTS = 5;
export const ROUND_SIZE = 5;

// ───────────────────────── Service interfaces ─────────────────────────

/** Deterministic RNG (tests pass ?seed=). */
export interface Rng {
  next(): number;              // [0,1)
  int(min: number, maxInclusive: number): number;
  pick<T>(arr: readonly T[]): T;
  shuffle<T>(arr: readonly T[]): T[];
}

export interface Tts {
  /** True if a Hebrew voice exists (or a recording will be used). */
  available(): boolean;
  /** Speak an item: plays parent recording if item.audioId, else TTS with item.speak ?? item.text. Resolves when finished. */
  sayItem(item: ContentItem): Promise<void>;
  /** Speak arbitrary Hebrew text (UI narration, robot lines). */
  say(text: string): Promise<void>;
  cancel(): void;
}

export interface Stt {
  available(): boolean;
  /** Listen once in he-IL. Resolves with transcript ('' if nothing / error). Never throws. */
  listenOnce(timeoutMs: number): Promise<string>;
}

export type SfxName =
  | 'tap' | 'correct' | 'wrong' | 'break' | 'place' | 'pickup' | 'craft' | 'heart-lose' | 'heart-gain'
  | 'level-up' | 'mob-defeat' | 'night' | 'day' | 'boss' | 'victory' | 'unlock' | 'robot' | 'key'
  | 'chest-open' | 'tile-flip';

export interface Audio {
  /** Must be called from a user gesture once (unlocks AudioContext). */
  unlock(): void;
  sfx(name: SfxName): void;
  music(track: 'day' | 'night' | 'boss' | 'none'): void;
  setVolumes(sfx: number, music: number): void;
  /** MediaStream of the mixed output, for the share clip. */
  stream(): MediaStream | null;
}

/** Runtime channel: preview builds live under /preview/ and use separate storage. */
export type Channel = 'live' | 'preview' | 'dev';
