import type { BiomeId, CitadelState, EventsState, MathGatesState, SaveState, TableState, WorldSave } from './types';
import { MAX_HEARTS } from './types';
import type { ExploreState } from './explore';

/** All biome ids in play order (type-level list; biome data itself lives in src/content). */
export const ALL_BIOME_IDS: readonly BiomeId[] = ['meadow', 'forest', 'desert', 'mountains', 'caves', 'fire'];

/** Starter kit: enough to place a few blocks and craft planks right away (first-block / first-craft in minute one). */
export const STARTER_INVENTORY: SaveState['inventory'] = { dirt: 8, grass: 6, wood: 3, flower: 2 };

export function createInitialState(now: number, world: WorldSave): SaveState {
  const initial: Omit<SaveState, 'events' | 'explore'> & { events: EventsState; explore: ExploreState } = {
    version: 3,
    createdAt: now,
    // the child starts on the word island; the math island is created on the first visit (core/islands.ts)
    currentIsland: 'word',
    parked: {},
    profile: { name: '', skin: 'classic', onboarded: false },
    hearts: MAX_HEARTS,
    xp: 0,
    inventory: { ...STARTER_INVENTORY },
    world,
    progress: {},
    biomes: { unlocked: ['meadow'], current: 'meadow', bossesBeaten: [] },
    night: { active: false, mobs: [], lastNightDay: null, pendingMisses: [], fast: [] },
    achievements: {},
    skins: ['classic'],
    stats: { daily: [], streakDays: 0, lastPlayDay: null, blocksPlaced: 0, totalExercises: 0, totalCorrect: 0 },
    settings: { sfxVolume: 0.8, musicVolume: 0.5, voiceInput: true, speechRate: 0.9, timers: true },
    parentLists: [],
    // special events (core/events.ts, ADR-0042)
    events: { lastDailyDay: null, pending: [], done: {} },
    // walking, drops, ore spots, tutorial (core/explore.ts, ADR-0043); same as defaultExploreState()
    explore: {
      drops: [], ores: [], nextId: 1, oreDay: null, oreSpawnsToday: 0, miningRoundsDone: 0,
      tutorial: { walk: false, ring: false, skipped: false },
    },
    orderDay: null,
    // heart regen points (fact +1, other correct +2; a heart per 10) and per-key fuse adaptation
    heartPoints: 0,
    timers: {},
    // phase 2 (save v3): the multiplication-table monument, the citadel, the math gates
    table: createTableState(),
    citadel: createCitadelState(),
    mathGates: createMathGatesState(),
  };
  // a variable (not a fresh literal) so this compiles before and after SaveState.explore lands in types.ts
  const out: SaveState = initial;
  return out;
}

/** The empty table: nothing lit, no rows, the foundation not given yet (the first visit to the frame gives it). */
export function createTableState(): TableState {
  return { bestTier: {}, shownTier: {}, rowsCrafted: [], foundationGiven: false, complete: false, rowFails: {}, rideDay: null, ridesToday: 0 };
}

/** The closed citadel: no keys, no station open. */
export function createCitadelState(): CitadelState {
  return { keys: 0, opened: [], stars: {}, emeraldPaid: {}, recent: {}, dailyFree: {}, arenaBest: 0, seals: {}, scrollsWon: [], families: [] };
}

export function createMathGatesState(): MathGatesState {
  return { jump: {}, rematchWon: [], awakened: [] };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Local-date key 'YYYY-MM-DD'. */
export function todayKey(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local-date key of the day before `day` ('YYYY-MM-DD'). DST-safe (uses calendar arithmetic). */
export function previousDayKey(day: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const dt = new Date(y, m - 1, d - 1, 12);
  return todayKey(dt.getTime());
}
