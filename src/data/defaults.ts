/**
 * Local default save for migrate(). The game's own initial state (with a real
 * generated island) is built by core/state.ts; this one exists so the data
 * layer can repair a damaged save without depending on the game rules.
 * The world here is an empty (all-air) grid: the app regenerates the island
 * when it sees that no block is set.
 */
import type { EventKind, ExploreState, SaveState, Settings, WorldSave } from '../core/types';
import { MAX_HEARTS } from '../core/types';

export const WORLD_SIZE: [number, number, number] = [32, 16, 32];

export const BIOME_IDS = ['meadow', 'forest', 'desert', 'mountains', 'caves', 'fire'] as const;
export const SKIN_IDS = [
  'classic', 'explorer', 'knight', 'desert-runner', 'mountain-climber', 'miner', 'fire-hero', 'ninja', 'astronaut',
] as const;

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

export function defaultSettings(): Settings {
  return { sfxVolume: 0.8, musicVolume: 0.5, voiceInput: true, speechRate: 0.9 };
}

export function defaultSaveState(now: number = Date.now()): SaveState {
  return {
    version: 1,
    createdAt: now,
    profile: { name: '', skin: 'classic', onboarded: false },
    hearts: MAX_HEARTS,
    xp: 0,
    inventory: {},
    world: emptyWorld(),
    progress: {},
    biomes: { unlocked: ['meadow'], current: 'meadow', bossesBeaten: [] },
    night: { active: false, mobs: [], lastNightDay: null, pendingMisses: [] },
    achievements: {},
    skins: ['classic'],
    stats: { daily: [], streakDays: 0, lastPlayDay: null, blocksPlaced: 0, totalExercises: 0, totalCorrect: 0 },
    settings: defaultSettings(),
    parentLists: [],
    events: defaultEvents(),
    explore: defaultExplore(),
  };
}
