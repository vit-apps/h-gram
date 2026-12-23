/**
 * Local default save for migrate(). The game's own initial state (with a real
 * generated island) is built by core/state.ts; this one exists so the data
 * layer can repair a damaged save without depending on the game rules.
 * The world here is an empty (all-air) grid: the app regenerates the island
 * when it sees that no block is set.
 */
import type {
  AnyBiomeId, CitadelState, EventKind, ExploreState, IslandId, MathGatesState, SaveState, Settings, TableState, TimerKey, WorldSave,
} from '../core/types';
import { MAX_HEARTS } from '../core/types';

export const WORLD_SIZE: [number, number, number] = [32, 16, 32];

export const BIOME_IDS = ['meadow', 'forest', 'desert', 'mountains', 'caves', 'fire'] as const;
export const MATH_BIOME_IDS = ['quarry', 'canyon', 'valley', 'towers', 'wells', 'falls', 'farm', 'temple', 'village'] as const;
/** The biomes each island may hold, and the one it starts with. A word biome on the math island (or the reverse) is damage. */
export const ISLAND_BIOMES: Record<IslandId, readonly AnyBiomeId[]> = { word: BIOME_IDS, math: MATH_BIOME_IDS };
export const ISLAND_START_BIOME: Record<IslandId, AnyBiomeId> = { word: 'meadow', math: 'quarry' };
export const ISLAND_IDS: readonly IslandId[] = ['word', 'math'];
export const SKIN_IDS = [
  'classic', 'explorer', 'knight', 'desert-runner', 'mountain-climber', 'miner', 'fire-hero', 'ninja', 'astronaut',
  'digit-miner', 'canyon-ranger', 'rail-rider', 'tower-builder', 'well-keeper',
  'falls-diver', 'fence-builder', 'beam-keeper', 'village-hero', 'table-master', 'citadel-knight',
] as const;

/**
 * Every fuse-adaptation key: the ten word exercise types plus the six math timer keys (core/types TimerKey).
 * The compile-time check below fails the build when a key is added to TimerKey and not listed here.
 */
export const TIMER_KEYS = [
  'missing-letter', 'pick-correct', 'scramble', 'sound-alike', 'hear-tiles', 'hear-type',
  'find-mob', 'missing-word', 'dictation', 'broken-ai',
  'fact', 'vertical-add', 'vertical-sub', 'vertical-mul', 'frac-compare', 'frac-add',
  'frac-order', 'frac-convert', 'rounding', 'area-perimeter', 'polygon', 'order-ops', 'word-problem', 'table',
] as const satisfies readonly TimerKey[];
const _timerKeysComplete: Exclude<TimerKey, (typeof TIMER_KEYS)[number]> extends never ? true : never = true;
void _timerKeysComplete;
/** Matches core TIMER: startFactor 3 is the largest factor, `keep` 9 ratios are retained. */
export const TIMER_MAX_FACTOR = 3;
export const TIMER_MAX_RATIOS = 9;

export const EVENT_KINDS: readonly EventKind[] = ['crossword', 'secret-word', 'letter-chest'];
export const EVENT_SOURCES = ['daily', 'boss'] as const;
/** At most this many offers wait at once (matches core EVENTS.maxPending). */
export const MAX_PENDING_EVENTS = 2;

export function defaultEvents(): SaveState['events'] {
  return { lastDailyDay: null, pending: [], done: {} };
}

/** The four ore blocks an ore spot can be (matches core OreSpot['block']). */
export const ORE_BLOCKS = ['coal-ore', 'iron-ore', 'gold-ore', 'diamond-ore'] as const;
/** At most this many ground drops are persisted (matches core PICKUP.maxGroundDrops). */
export const MAX_GROUND_DROPS = 24;
/** At most this many ore spots exist at once (matches the largest core ORE.capByUnlocked). */
export const MAX_ORES = 3;

/** Walking, drops and ore spots. An old save gets this, so it sees the tutorial once. */
export function defaultExplore(): ExploreState {
  return {
    drops: [],
    ores: [],
    nextId: 1,
    oreDay: null,
    oreSpawnsToday: 0,
    miningRoundsDone: 0,
    tutorial: { walk: false, ring: false, skipped: false },
  };
}

export function emptyWorld(): WorldSave {
  const [x, y, z] = WORLD_SIZE;
  return {
    size: [x, y, z],
    blocks: btoa('\0'.repeat(x * y * z)),
    avatar: { x: Math.floor(x / 2), z: Math.floor(z / 2) },
  };
}

/** Save v3 sections (the same values as core/state.ts createTableState / createCitadelState / createMathGatesState). */
export function defaultTable(): TableState {
  return { bestTier: {}, shownTier: {}, rowsCrafted: [], foundationGiven: false, complete: false, rowFails: {}, rideDay: null, ridesToday: 0 };
}
export function defaultCitadel(): CitadelState {
  return { keys: 0, opened: [], stars: {}, emeraldPaid: {}, recent: {}, dailyFree: {}, arenaBest: 0, seals: {}, scrollsWon: [], families: [] };
}
export function defaultMathGates(): MathGatesState {
  return { jump: {}, rematchWon: [], awakened: [] };
}
/** Bounds the save validator enforces on the v3 sections. */
export const CITADEL_MAX_KEYS = 3;
export const TABLE_ROWS = 10;

export function defaultSettings(): Settings {
  return { sfxVolume: 0.8, musicVolume: 0.5, voiceInput: true, speechRate: 0.9, timers: true };
}

export function defaultSaveState(now: number = Date.now()): SaveState {
  return {
    version: 3,
    createdAt: now,
    currentIsland: 'word',
    parked: {},
    profile: { name: '', skin: 'classic', onboarded: false },
    hearts: MAX_HEARTS,
    xp: 0,
    inventory: {},
    world: emptyWorld(),
    progress: {},
    biomes: { unlocked: ['meadow'], current: 'meadow', bossesBeaten: [] },
    night: { active: false, mobs: [], lastNightDay: null, pendingMisses: [], fast: [] },
    achievements: {},
    skins: ['classic'],
    stats: { daily: [], streakDays: 0, lastPlayDay: null, blocksPlaced: 0, totalExercises: 0, totalCorrect: 0 },
    settings: defaultSettings(),
    parentLists: [],
    events: defaultEvents(),
    explore: defaultExplore(),
    orderDay: null,
    heartPoints: 0,
    timers: {},
    table: defaultTable(),
    citadel: defaultCitadel(),
    mathGates: defaultMathGates(),
  };
}
