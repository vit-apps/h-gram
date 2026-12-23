/**
 * Save / load / validate / migrate.
 *
 * Principle: never lose the child's progress.
 *  - `validateState` is strict (used to decide whether a record is healthy).
 *  - `migrate` is lenient: it fills missing sections with defaults and repairs
 *    out-of-range numbers, and only throws SaveCorruptError for records that
 *    are not recognisably a save at all.
 *  - `loadState` resolves null ONLY when no record exists. A read failure
 *    rejects with SaveReadError. A record that failed validation is copied to
 *    `corrupt-<ts>` (the original stays in place) before it is repaired; if it
 *    cannot be repaired, loadState rejects with SaveCorruptError. Callers must
 *    never overwrite `main` after either rejection.
 *
 * Save v2 (ADR-0045, "swap model"): the island the child is on lives at the top
 * level (world, biomes, night, events, explore, orderDay); the other island is
 * under `parked`. A v1 record is a word-island save; upgrading it adds fields
 * and drops nothing. Before the first v2 write, the v1 record is copied once to
 * `backup-v1`, which is never overwritten.
 *
 * Save v3 (ADR-0055, plan 2026-12-23 §A.5): three shared sections are added (`table`, `citadel`, `mathGates`) and
 * the math island may hold the phase-2 biomes. Upgrading v2 → v3 adds the default sections and drops nothing.
 * The version is bumped (not just additive fields) so an OLDER app refuses a v3 save instead of "repairing" a
 * phase-2 math island (it would drop the unknown biomes and then overwrite). Before the first v3 write, a v2 record
 * is copied once to `backup-v2` (never overwritten), as for v1.
 */
import type {
  AnyBiomeId, BiomeId, CitadelState, CitadelStation, CitadelTier, DailyStat, EventKind, EventOffer, ExploreState, GroundDrop,
  InventoryId, IslandId, IslandState, ItemProgress, MathBiomeId, MathGatesState, OreSpot, ParentList, SaveState, SaveStateV1,
  SaveStateV2, Settings, SkinId, TableState, TableTier, TimerKey, TimerState, WorldSave,
} from '../core/types';
import { CITADEL_STATIONS, CITADEL_TIERS, MAX_HEARTS } from '../core/types';
import {
  BIOME_IDS, CITADEL_MAX_KEYS, EVENT_KINDS, EVENT_SOURCES, ISLAND_BIOMES, ISLAND_IDS, ISLAND_START_BIOME, MATH_BIOME_IDS,
  MAX_GROUND_DROPS, MAX_ORES, MAX_PENDING_EVENTS, ORE_BLOCKS, SKIN_IDS, TABLE_ROWS, TIMER_KEYS, TIMER_MAX_FACTOR, TIMER_MAX_RATIOS,
  defaultCitadel, defaultEvents, defaultExplore, defaultMathGates, defaultSaveState, defaultSettings, defaultTable, emptyWorld,
} from './defaults';
import { SaveBackupError, SaveCorruptError, SaveReadError } from './errors';
import { MAIN_KEY, STATE_STORE, reqResult, txDone } from './db';

const MAX_CORRUPT_COPIES = 3;
const CORRUPT_PREFIX = 'corrupt-';
/** A one-time copy of the last v1 record, written before the first v2 write. Never overwritten. */
export const BACKUP_V1_KEY = 'backup-v1';
/** A one-time copy of the last v2 record, written before the first v3 write. Never overwritten. */
export const BACKUP_V2_KEY = 'backup-v2';
/** The current save version. */
export const SAVE_VERSION = 3;
/** The backup key of an older record version (1 → backup-v1, 2 → backup-v2); null for the current version or junk. */
export function backupKeyFor(record: unknown): string | null {
  const v = isObj(record) ? record.version : undefined;
  return v === 1 ? BACKUP_V1_KEY : v === 2 ? BACKUP_V2_KEY : null;
}

// ───────────────────────── small predicates ─────────────────────────

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isNonNeg = (v: unknown): v is number => isNum(v) && v >= 0;
const isInt = (v: unknown, min: number, max: number): v is number =>
  isNum(v) && Number.isInteger(v) && v >= min && v <= max;
const isStr = (v: unknown): v is string => typeof v === 'string';
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const isBiome = (v: unknown): v is BiomeId => (BIOME_IDS as readonly unknown[]).includes(v);
/** A biome that belongs to `island` (word ids on the word island, math ids on the math island). */
const isBiomeOf = (island: IslandId) => (v: unknown): v is AnyBiomeId => (ISLAND_BIOMES[island] as readonly unknown[]).includes(v);
const isIsland = (v: unknown): v is IslandId => (ISLAND_IDS as readonly unknown[]).includes(v);
const isTimerKey = (v: unknown): v is TimerKey => (TIMER_KEYS as readonly unknown[]).includes(v);
const isSkin = (v: unknown): v is SkinId => (SKIN_IDS as readonly unknown[]).includes(v);
const isEventKind = (v: unknown): v is EventKind => (EVENT_KINDS as readonly unknown[]).includes(v);
const isEventSource = (v: unknown): v is EventOffer['source'] => (EVENT_SOURCES as readonly unknown[]).includes(v);
const isOreBlock = (v: unknown): v is OreSpot['block'] => (ORE_BLOCKS as readonly unknown[]).includes(v);
const isStation = (v: unknown): v is CitadelStation => (CITADEL_STATIONS as readonly unknown[]).includes(v);
const isTier = (v: unknown): v is CitadelTier => (CITADEL_TIERS as readonly unknown[]).includes(v);
const isMathBiome = (v: unknown): v is MathBiomeId => (MATH_BIOME_IDS as readonly unknown[]).includes(v);
const isFactKey = (k: string): boolean => /^f-(?:[2-9]|10)x(?:[2-9]|10)$/.test(k);
const isTableTier = (v: unknown): v is TableTier => isInt(v, 0, 4);
const isRow = (v: unknown): v is number => isInt(v, 1, TABLE_ROWS);
const unique = <T>(xs: readonly T[]): boolean => new Set(xs).size === xs.length;
/** Cell coordinates: the largest world dimension is 512 (see isWorld). */
const isCoord = (v: unknown): v is number => isInt(v, 0, 511);
const isCount = (v: unknown): v is number => isInt(v, 1, Number.MAX_SAFE_INTEGER);
const isId = (v: unknown): v is number => isInt(v, 0, Number.MAX_SAFE_INTEGER);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Decoded byte length of a padded base64 string, or -1 if it is not valid base64. */
function base64ByteLength(s: string): number {
  if (s.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) return -1;
  const pad = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0;
  return (s.length / 4) * 3 - pad;
}

// ───────────────────────── section validators ─────────────────────────

function isWorld(v: unknown): v is WorldSave {
  if (!isObj(v)) return false;
  const size = v.size;
  if (!Array.isArray(size) || size.length !== 3 || !size.every((n) => isInt(n, 1, 512))) return false;
  if (!isStr(v.blocks)) return false;
  const [sx, sy, sz] = size as number[];
  if (base64ByteLength(v.blocks) !== sx! * sy! * sz!) return false;
  const a = v.avatar;
  return isObj(a) && isNum(a.x) && isNum(a.z);
}

function isProgress(v: unknown): v is ItemProgress {
  return isObj(v)
    && isInt(v.level, 0, 20) && isInt(v.box, 0, 5)
    && isNum(v.due) && isNonNeg(v.streak) && isNonNeg(v.seen)
    && isNonNeg(v.correct) && isNonNeg(v.wrong) && isNum(v.lastSeen);
}

function isItem(v: unknown): boolean {
  if (!isObj(v)) return false;
  if (!isStr(v.id) || !isStr(v.text)) return false;
  if (v.kind !== 'word' && v.kind !== 'sentence') return false;
  if (!isInt(v.grade, 2, 5) || !isBiome(v.biome) || !isStrArr(v.tags) || !isStr(v.source)) return false;
  if (v.variants !== undefined && !isStrArr(v.variants)) return false;
  if (v.kind === 'sentence' && !isStrArr(v.focus)) return false;
  return true;
}

function isParentList(v: unknown): v is ParentList {
  return isObj(v)
    && isStr(v.id) && isStr(v.title) && isNum(v.createdAt)
    && isBool(v.active) && isBool(v.questDone)
    && Array.isArray(v.items) && v.items.every(isItem);
}

function isDaily(v: unknown): v is DailyStat {
  return isObj(v) && isStr(v.day) && isNonNeg(v.exercises) && isNonNeg(v.correct) && isNonNeg(v.minutes);
}

function isSettings(v: unknown): v is Settings {
  return isObj(v)
    && isNum(v.sfxVolume) && v.sfxVolume >= 0 && v.sfxVolume <= 1
    && isNum(v.musicVolume) && v.musicVolume >= 0 && v.musicVolume <= 1
    && isBool(v.voiceInput)
    && isNum(v.speechRate) && v.speechRate >= 0.6 - 1e-9 && v.speechRate <= 1.2 + 1e-9
    && isBool(v.timers);
}

function numRecord(v: unknown): boolean {
  return isObj(v) && Object.values(v).every(isNonNeg);
}

function isOffer(v: unknown): v is EventOffer {
  return isObj(v) && isEventKind(v.kind) && isEventSource(v.source) && isStr(v.day) && isInt(v.seed, 0, Number.MAX_SAFE_INTEGER);
}

function isEvents(v: unknown): v is SaveState['events'] {
  return isObj(v)
    && (v.lastDailyDay === null || isStr(v.lastDailyDay))
    && Array.isArray(v.pending) && v.pending.length <= MAX_PENDING_EVENTS && v.pending.every(isOffer)
    && isObj(v.done) && Object.entries(v.done).every(([k, n]) => isEventKind(k) && isInt(n, 0, Number.MAX_SAFE_INTEGER));
}

function isDrop(v: unknown): v is GroundDrop {
  return isObj(v) && isId(v.id) && isStr(v.item) && v.item !== '' && isCount(v.count)
    && isCoord(v.x) && isCoord(v.y) && isCoord(v.z);
}

function isOre(v: unknown): v is OreSpot {
  return isObj(v) && isId(v.id) && isOreBlock(v.block) && isStr(v.day) && isCoord(v.x) && isCoord(v.y) && isCoord(v.z);
}

const idsUnique = (xs: readonly { id: number }[]) => new Set(xs.map((x) => x.id)).size === xs.length;

function isExplore(v: unknown): v is ExploreState {
  if (!isObj(v)) return false;
  if (!Array.isArray(v.drops) || v.drops.length > MAX_GROUND_DROPS || !v.drops.every(isDrop)) return false;
  if (!Array.isArray(v.ores) || v.ores.length > MAX_ORES || !v.ores.every(isOre)) return false;
  if (!idsUnique(v.drops) || !idsUnique(v.ores)) return false;
  if (!isInt(v.nextId, 1, Number.MAX_SAFE_INTEGER)) return false;
  // a fresh id must never collide with an existing one
  if ([...v.drops, ...v.ores].some((x) => x.id >= (v.nextId as number))) return false;
  if (!(v.oreDay === null || isStr(v.oreDay))) return false;
  if (!isInt(v.oreSpawnsToday, 0, Number.MAX_SAFE_INTEGER) || !isInt(v.miningRoundsDone, 0, Number.MAX_SAFE_INTEGER)) return false;
  const t = v.tutorial;
  return isObj(t) && isBool(t.walk) && isBool(t.ring) && isBool(t.skipped);
}

function isBiomes(v: unknown, island: IslandId): v is IslandState['biomes'] {
  const ok = isBiomeOf(island);
  return isObj(v) && Array.isArray(v.unlocked) && v.unlocked.length > 0 && v.unlocked.every(ok)
    && ok(v.current) && Array.isArray(v.bossesBeaten) && v.bossesBeaten.every(ok);
}

function isNight(v: unknown): v is IslandState['night'] {
  return isObj(v) && isBool(v.active) && isStrArr(v.mobs) && isStrArr(v.pendingMisses)
    && (v.lastNightDay === null || isStr(v.lastNightDay))
    && isStrArr(v.fast) && v.fast.every((id) => (v.mobs as string[]).includes(id));
}

/** The six per-island fields (the top level of a SaveState for the current island, or a `parked` entry). */
function isIslandState(v: unknown, island: IslandId): v is IslandState {
  return isObj(v) && isWorld(v.world) && isBiomes(v.biomes, island) && isNight(v.night)
    && isEvents(v.events) && isExplore(v.explore) && (v.orderDay === null || isStr(v.orderDay));
}

function isTimerState(v: unknown): v is TimerState {
  return isObj(v)
    && isNum(v.factor) && v.factor > 0 && v.factor <= TIMER_MAX_FACTOR + 1e-9
    && Array.isArray(v.ratios) && v.ratios.length <= TIMER_MAX_RATIOS && v.ratios.every(isNonNeg)
    && isInt(v.timeoutsInRow, 0, Number.MAX_SAFE_INTEGER);
}

function isTimers(v: unknown): v is SaveState['timers'] {
  return isObj(v) && Object.entries(v).every(([k, t]) => isTimerKey(k) && isTimerState(t));
}

// ───────────────────────── v3 sections ─────────────────────────

function isTierRecord(v: unknown): boolean {
  return isObj(v) && Object.entries(v).every(([k, t]) => isFactKey(k) && isTableTier(t));
}

function isTable(v: unknown): v is TableState {
  return isObj(v) && isTierRecord(v.bestTier) && isTierRecord(v.shownTier)
    && Array.isArray(v.rowsCrafted) && v.rowsCrafted.every(isRow) && unique(v.rowsCrafted)
    && isBool(v.foundationGiven) && isBool(v.complete)
    && isObj(v.rowFails) && Object.entries(v.rowFails).every(([k, n]) => isRow(Number(k)) && isInt(n, 0, 2))
    && (v.rideDay === null || isStr(v.rideDay)) && isInt(v.ridesToday, 0, Number.MAX_SAFE_INTEGER);
}

const isStars = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every((n) => isInt(n, 0, 3));

function isCitadel(v: unknown): v is CitadelState {
  if (!isObj(v)) return false;
  const byStation = (r: unknown, ok: (x: unknown) => boolean) => isObj(r) && Object.entries(r).every(([k, x]) => isStation(k) && ok(x));
  return isInt(v.keys, 0, CITADEL_MAX_KEYS)
    && Array.isArray(v.opened) && v.opened.every(isStation) && unique(v.opened)
    && byStation(v.stars, isStars)
    && byStation(v.emeraldPaid, (x) => Array.isArray(x) && x.every(isTier) && unique(x))
    && byStation(v.recent, (x) => Array.isArray(x) && x.length <= 3 && x.every((n) => isInt(n, 0, 3)))
    && byStation(v.dailyFree, isStr)
    && isInt(v.arenaBest, 0, Number.MAX_SAFE_INTEGER)
    && isObj(v.seals) && Object.values(v.seals).every((x) => Array.isArray(x) && x.every(isStation) && unique(x))
    && isStrArr(v.scrollsWon) && unique(v.scrollsWon)
    && isStrArr(v.families) && unique(v.families);
}

function isMathGates(v: unknown): v is MathGatesState {
  return isObj(v)
    && isObj(v.jump) && Object.entries(v.jump).every(([k, j]) => isMathBiome(k) && isObj(j) && isStr(j.day)
      && (j.failedAtRound === null || isInt(j.failedAtRound, 0, Number.MAX_SAFE_INTEGER)))
    && Array.isArray(v.rematchWon) && v.rematchWon.every(isMathBiome) && unique(v.rematchWon)
    && Array.isArray(v.awakened) && v.awakened.every(isMathBiome) && unique(v.awakened);
}

/** Everything shared across islands (the same checks for v1, v2 and v3 records). */
function isSharedValid(x: Obj): boolean {
  if (!isNum(x.createdAt)) return false;

  const p = x.profile;
  if (!isObj(p) || !isStr(p.name) || !isSkin(p.skin) || !isBool(p.onboarded)) return false;

  if (!isInt(x.hearts, 0, MAX_HEARTS) || !isNonNeg(x.xp)) return false;
  if (!numRecord(x.inventory)) return false;
  if (!isObj(x.progress) || !Object.values(x.progress).every(isProgress)) return false;
  if (!numRecord(x.achievements)) return false;
  if (!Array.isArray(x.skins) || !x.skins.every(isSkin)) return false;

  const st = x.stats;
  if (!isObj(st) || !Array.isArray(st.daily) || !st.daily.every(isDaily)
    || !isNonNeg(st.streakDays) || !(st.lastPlayDay === null || isStr(st.lastPlayDay))
    || !isNonNeg(st.blocksPlaced) || !isNonNeg(st.totalExercises) || !isNonNeg(st.totalCorrect)) return false;

  return Array.isArray(x.parentLists) && x.parentLists.every(isParentList);
}

/** The v2 checks (islands, shared fields, fuse state), without the version. */
function isV2BodyValid(x: Obj): boolean {
  if (!isSharedValid(x)) return false;
  if (!isIsland(x.currentIsland) || !isObj(x.parked)) return false;
  if (!isNonNeg(x.heartPoints) || !isTimers(x.timers) || !isSettings(x.settings)) return false;
  if (!isIslandState(x, x.currentIsland)) return false;
  // the island the child is on is never parked; a parked key must be a known other island
  return Object.entries(x.parked).every(([id, island]) => isIsland(id) && id !== x.currentIsland && isIslandState(island, id));
}

/** Strict shape check of a v3 SaveState: everything v2 checks, plus the table, citadel and math-gate sections. */
export function validateState(x: unknown): x is SaveState {
  return isObj(x) && x.version === SAVE_VERSION && isV2BodyValid(x)
    && isTable(x.table) && isCitadel(x.citadel) && isMathGates(x.mathGates);
}

/**
 * Strict shape check of a healthy v2 record (math island phase 1). A v2 math island holds only the five phase-1
 * biomes, which are all still valid, so this is exactly "upgradeV2 gives a valid v3 state".
 */
export function validateStateV2(x: unknown): x is SaveStateV2 {
  return isObj(x) && x.version === 2 && validateState(upgradeV2(x as unknown as SaveStateV2));
}

/**
 * Strict shape check of a healthy v1 record (a word-island save from before the math island).
 * Equivalent to "upgradeV1 gives a valid v2 state": v1 has no `timers` switch, so settings are checked with the default.
 */
export function validateStateV1(x: unknown): x is SaveStateV1 {
  if (!isObj(x) || x.version !== 1 || !isObj(x.night) || !isObj(x.settings) || !isObj(x.stats)) return false;
  return validateState(upgradeV1(x as unknown as SaveStateV1));
}

// ───────────────────────── migrate ─────────────────────────

/** A healthy v2 record (validateStateV2) → v3: the three new sections at their defaults. Pure; nothing dropped. */
export function upgradeV2(v2: SaveStateV2): SaveState {
  return { ...v2, version: 3, table: defaultTable(), citadel: defaultCitadel(), mathGates: defaultMathGates() };
}

/** A healthy v1 record (validateStateV1) → v3 (via the v2 shape, plan §A.9 of the math-island plan). Pure; no information dropped. */
export function upgradeV1(v1: SaveStateV1): SaveState {
  return upgradeV2(upgradeV1ToV2(v1));
}

function upgradeV1ToV2(v1: SaveStateV1): SaveStateV2 {
  return {
    ...v1,
    version: 2,
    currentIsland: 'word',
    parked: {},                                  // the math island is created on the first visit
    night: { ...v1.night, fast: [] },
    orderDay: null,
    settings: { ...v1.settings, timers: true },
    timers: {},
    // keep the regen phase: v1 gave a heart on every 5th correct answer = 10 points at 2 per answer
    heartPoints: (Math.floor(v1.stats.totalCorrect) % 5) * 2,
  };
}

const KNOWN_KEYS = [
  'createdAt', 'profile', 'hearts', 'xp', 'inventory', 'world', 'progress', 'biomes', 'night',
  'achievements', 'skins', 'stats', 'settings', 'parentLists', 'events', 'explore',
  'currentIsland', 'parked', 'orderDay', 'heartPoints', 'timers',
  'table', 'citadel', 'mathGates',
];

function fixProgress(v: unknown): ItemProgress | null {
  if (!isObj(v)) return null;
  const n = (x: unknown, d: number) => (isNonNeg(x) ? x : d);
  const i = (x: unknown, lo: number, hi: number, d: number) => (isNum(x) ? clamp(Math.round(x), lo, hi) : d);
  return {
    level: i(v.level, 0, 20, 0),
    box: i(v.box, 0, 5, 0),
    due: isNum(v.due) ? v.due : 0,
    streak: n(v.streak, 0),
    seen: n(v.seen, 0),
    correct: n(v.correct, 0),
    wrong: n(v.wrong, 0),
    lastSeen: isNum(v.lastSeen) ? v.lastSeen : 0,
  };
}

function fixNumRecord(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isObj(v)) return out;
  for (const [k, val] of Object.entries(v)) if (isNonNeg(val)) out[k] = val;
  return out;
}

function fixSettings(v: unknown): Settings {
  const d = defaultSettings();
  const o = isObj(v) ? v : {};
  return {
    sfxVolume: isNum(o.sfxVolume) ? clamp(o.sfxVolume, 0, 1) : d.sfxVolume,
    musicVolume: isNum(o.musicVolume) ? clamp(o.musicVolume, 0, 1) : d.musicVolume,
    voiceInput: isBool(o.voiceInput) ? o.voiceInput : d.voiceInput,
    speechRate: isNum(o.speechRate) ? clamp(o.speechRate, 0.6, 1.2) : d.speechRate,
    timers: isBool(o.timers) ? o.timers : d.timers,
  };
}

function fixList(v: unknown): ParentList | null {
  if (!isObj(v) || !isStr(v.id)) return null;
  const items = Array.isArray(v.items) ? v.items.filter(isItem) : [];
  return {
    id: v.id,
    title: isStr(v.title) ? v.title : '',
    createdAt: isNum(v.createdAt) ? v.createdAt : 0,
    active: isBool(v.active) ? v.active : false,
    questDone: isBool(v.questDone) ? v.questDone : false,
    items: items as ParentList['items'],
  };
}

/** Offers with an unknown kind/source or a bad seed are dropped, not fatal (never lose a save). */
function fixEvents(v: unknown): SaveState['events'] {
  const out = defaultEvents();
  if (!isObj(v)) return out;
  if (isStr(v.lastDailyDay)) out.lastDailyDay = v.lastDailyDay;
  if (Array.isArray(v.pending)) {
    for (const o of v.pending) {
      if (out.pending.length >= MAX_PENDING_EVENTS) break;
      if (!isObj(o) || !isEventKind(o.kind) || !isEventSource(o.source) || !isStr(o.day)) continue;
      if (!isNum(o.seed) || o.seed < 0 || o.seed > Number.MAX_SAFE_INTEGER) continue;
      out.pending.push({ kind: o.kind, source: o.source, day: o.day, seed: Math.round(o.seed) });
    }
  }
  if (isObj(v.done)) {
    for (const [k, n] of Object.entries(v.done)) {
      if (isEventKind(k) && isNonNeg(n) && Number.isSafeInteger(Math.round(n))) out.done[k] = Math.round(n);
    }
  }
  return out;
}

/**
 * Repair the explore section field by field; a bad entry is dropped, never fatal.
 * Drops beyond the cap (the newest are kept) are returned in `overflow` so the
 * caller can add them to the inventory: nothing the child earned is lost.
 */
function fixExplore(v: unknown): { explore: ExploreState; overflow: GroundDrop[] } {
  const out = defaultExplore();
  if (!isObj(v)) return { explore: out, overflow: [] };

  const seen = new Set<number>();
  const drops: GroundDrop[] = [];
  if (Array.isArray(v.drops)) {
    for (const d of v.drops) {
      if (!isDrop(d) || seen.has(d.id)) continue;
      seen.add(d.id);
      drops.push({ id: d.id, item: d.item as InventoryId, count: d.count, x: d.x, y: d.y, z: d.z });
    }
  }
  const overflow = drops.splice(0, Math.max(0, drops.length - MAX_GROUND_DROPS));
  out.drops = drops;

  if (Array.isArray(v.ores)) {
    for (const o of v.ores) {
      if (out.ores.length >= MAX_ORES) break;
      if (!isOre(o) || seen.has(o.id)) continue;
      seen.add(o.id);
      out.ores.push({ id: o.id, block: o.block, x: o.x, y: o.y, z: o.z, day: o.day });
    }
  }

  // ids of overflowed drops are gone, but the counter must still stay above everything ever seen
  const maxId = Math.max(0, ...seen, ...overflow.map((d) => d.id));
  out.nextId = Math.max(isInt(v.nextId, 1, Number.MAX_SAFE_INTEGER) ? v.nextId : 1, maxId + 1);
  out.oreDay = isStr(v.oreDay) ? v.oreDay : null;
  out.oreSpawnsToday = isInt(v.oreSpawnsToday, 0, Number.MAX_SAFE_INTEGER) ? v.oreSpawnsToday : 0;
  out.miningRoundsDone = isInt(v.miningRoundsDone, 0, Number.MAX_SAFE_INTEGER) ? v.miningRoundsDone : 0;
  const t = isObj(v.tutorial) ? v.tutorial : {};
  out.tutorial = {
    walk: isBool(t.walk) ? t.walk : false,
    ring: isBool(t.ring) ? t.ring : false,
    skipped: isBool(t.skipped) ? t.skipped : false,
  };
  return { explore: out, overflow };
}

function fixBiomes(v: unknown, island: IslandId): IslandState['biomes'] {
  const ok = isBiomeOf(island);
  const b = isObj(v) ? v : {};
  let unlocked: AnyBiomeId[] = Array.isArray(b.unlocked) ? b.unlocked.filter(ok) : [];
  if (unlocked.length === 0) unlocked = [ISLAND_START_BIOME[island]];
  return {
    unlocked,
    current: ok(b.current) ? b.current : unlocked[0]!,
    bossesBeaten: Array.isArray(b.bossesBeaten) ? b.bossesBeaten.filter(ok) : [],
  };
}

function fixNight(v: unknown): IslandState['night'] {
  const n = isObj(v) ? v : {};
  const mobs = isStrArr(n.mobs) ? [...n.mobs] : [];
  return {
    active: isBool(n.active) ? n.active : false,
    mobs,
    lastNightDay: isStr(n.lastNightDay) ? n.lastNightDay : null,
    pendingMisses: isStrArr(n.pendingMisses) ? [...n.pendingMisses] : [],
    // fast ⊆ mobs, each once
    fast: isStrArr(n.fast) ? [...new Set(n.fast.filter((id) => mobs.includes(id)))] : [],
  };
}

/**
 * Repair one island's six fields. The top-level island may get an empty world (the app regenerates it);
 * a parked island must have a valid world, because nobody regenerates it before the child steps into it:
 * with `strictWorld`, a bad world makes the island unrepairable (null) and the caller drops it.
 */
function fixIsland(v: unknown, island: IslandId, strictWorld: boolean): { island: IslandState; overflow: GroundDrop[] } | null {
  if (!isObj(v)) return null;
  if (strictWorld && !isWorld(v.world)) return null;
  const { explore, overflow } = fixExplore(v.explore);
  return {
    island: {
      world: isWorld(v.world) ? v.world : emptyWorld(),
      biomes: fixBiomes(v.biomes, island),
      night: fixNight(v.night),
      events: fixEvents(v.events),
      explore,
      orderDay: isStr(v.orderDay) ? v.orderDay : null,
    },
    overflow,
  };
}

/** Per-key fuse adaptation: unknown keys and non-object entries are dropped, numbers are clamped. Never fatal. */
function fixTimers(v: unknown): SaveState['timers'] {
  const out: SaveState['timers'] = {};
  if (!isObj(v)) return out;
  for (const [k, t] of Object.entries(v)) {
    if (!isTimerKey(k) || !isObj(t)) continue;
    out[k] = {
      factor: isNum(t.factor) && t.factor > 0 ? Math.min(t.factor, TIMER_MAX_FACTOR) : TIMER_MAX_FACTOR,
      ratios: Array.isArray(t.ratios) ? t.ratios.filter(isNonNeg).slice(-TIMER_MAX_RATIOS) : [],
      timeoutsInRow: isNonNeg(t.timeoutsInRow) ? Math.min(Math.round(t.timeoutsInRow), Number.MAX_SAFE_INTEGER) : 0,
    };
  }
  return out;
}

// ───────────────────────── v3 section fixers (lenient: a bad entry is dropped, never fatal) ─────────────────────────

function fixTierRecord(v: unknown): TableState['bestTier'] {
  const out: Record<string, TableTier> = {};
  if (!isObj(v)) return out;
  for (const [k, t] of Object.entries(v)) if (isFactKey(k) && isNum(t)) out[k] = clamp(Math.round(t), 0, 4) as TableTier;
  return out as TableState['bestTier'];
}

function fixTable(v: unknown): TableState {
  const out = defaultTable();
  if (!isObj(v)) return out;
  out.bestTier = fixTierRecord(v.bestTier);
  out.shownTier = fixTierRecord(v.shownTier);
  out.rowsCrafted = Array.isArray(v.rowsCrafted) ? [...new Set(v.rowsCrafted.filter(isRow))].sort((a, b) => a - b) : [];
  out.foundationGiven = isBool(v.foundationGiven) ? v.foundationGiven : out.rowsCrafted.length > 0;
  out.complete = isBool(v.complete) ? v.complete : false;
  if (isObj(v.rowFails)) {
    for (const [k, n] of Object.entries(v.rowFails)) if (isRow(Number(k)) && isNum(n)) out.rowFails[Number(k)] = clamp(Math.round(n), 0, 2);
  }
  out.rideDay = isStr(v.rideDay) ? v.rideDay : null;
  out.ridesToday = isNonNeg(v.ridesToday) ? Math.min(Math.round(v.ridesToday), Number.MAX_SAFE_INTEGER) : 0;
  return out;
}

function fixCitadel(v: unknown): CitadelState {
  const out = defaultCitadel();
  if (!isObj(v)) return out;
  const stationEntries = (r: unknown): [CitadelStation, unknown][] =>
    (isObj(r) ? Object.entries(r).filter(([k]) => isStation(k)) : []) as [CitadelStation, unknown][];
  const stars = (x: unknown): number => (isNum(x) ? clamp(Math.round(x), 0, 3) : 0);
  out.keys = isNum(v.keys) ? clamp(Math.round(v.keys), 0, CITADEL_MAX_KEYS) : 0;
  out.opened = Array.isArray(v.opened) ? [...new Set(v.opened.filter(isStation))] : [];
  for (const [k, x] of stationEntries(v.stars)) {
    if (Array.isArray(x)) out.stars[k] = [stars(x[0]), stars(x[1]), stars(x[2])];
  }
  for (const [k, x] of stationEntries(v.emeraldPaid)) if (Array.isArray(x)) out.emeraldPaid[k] = [...new Set(x.filter(isTier))];
  for (const [k, x] of stationEntries(v.recent)) if (Array.isArray(x)) out.recent[k] = x.filter(isNum).map(stars).slice(-3);
  for (const [k, x] of stationEntries(v.dailyFree)) if (isStr(x)) out.dailyFree[k] = x;
  out.arenaBest = isNonNeg(v.arenaBest) ? Math.min(Math.round(v.arenaBest), Number.MAX_SAFE_INTEGER) : 0;
  if (isObj(v.seals)) {
    for (const [id, x] of Object.entries(v.seals)) {
      if (!Array.isArray(x)) continue;
      const st = [...new Set(x.filter(isStation))];
      if (st.length > 0) out.seals[id] = st;
    }
  }
  out.scrollsWon = isStrArr(v.scrollsWon) ? [...new Set(v.scrollsWon)] : [];
  out.families = isStrArr(v.families) ? [...new Set(v.families)] : [];
  return out;
}

function fixMathGates(v: unknown): MathGatesState {
  const out = defaultMathGates();
  if (!isObj(v)) return out;
  if (isObj(v.jump)) {
    for (const [k, j] of Object.entries(v.jump)) {
      if (!isMathBiome(k) || !isObj(j) || !isStr(j.day)) continue;
      out.jump[k] = { day: j.day, failedAtRound: isInt(j.failedAtRound, 0, Number.MAX_SAFE_INTEGER) ? j.failedAtRound : null };
    }
  }
  out.rematchWon = Array.isArray(v.rematchWon) ? [...new Set(v.rematchWon.filter(isMathBiome))] : [];
  out.awakened = Array.isArray(v.awakened) ? [...new Set(v.awakened.filter(isMathBiome))] : [];
  return out;
}

/**
 * Turn any stored record into a valid SaveState, filling gaps with defaults.
 * Accepts versions undefined, 1, 2 and 3; throws SaveCorruptError for anything else
 * (an older app never repairs, and so never overwrites, a newer save) and for
 * records that are not recognisably a save.
 *
 * A v1 record is a word-island save: stray v2 island fields on it are ignored.
 * In v2 the top level is repaired as the current island, and each parked island
 * is repaired with the same fixers. A parked island that cannot be repaired is
 * dropped: its progress is shared (not lost) and the island regrows on the next visit.
 */
export function migrate(raw: unknown): SaveState {
  if (!isObj(raw)) throw new SaveCorruptError('save is not an object');
  if (raw.version !== undefined && raw.version !== 1 && raw.version !== 2 && raw.version !== 3) {
    throw new SaveCorruptError(`unsupported save version: ${String(raw.version)}`);
  }
  if (!KNOWN_KEYS.some((k) => k in raw)) throw new SaveCorruptError('save has no known fields');

  const now = Date.now();
  const def = defaultSaveState(now);
  // v2 and v3 records have islands (currentIsland, parked) and timers; v3 adds the table, citadel and gates
  const isV2 = raw.version === 2 || raw.version === 3;
  const isV3 = raw.version === 3;

  const profile = isObj(raw.profile) ? raw.profile : {};

  const progress: Record<string, ItemProgress> = {};
  if (isObj(raw.progress)) {
    for (const [id, p] of Object.entries(raw.progress)) {
      const fixed = fixProgress(p);
      if (fixed) progress[id] = fixed;
    }
  }

  const st = isObj(raw.stats) ? raw.stats : {};
  const skins = Array.isArray(raw.skins) ? raw.skins.filter(isSkin) : [];
  const inventory = fixNumRecord(raw.inventory) as SaveState['inventory'];
  const addOverflow = (drops: GroundDrop[]) => {
    for (const d of drops) inventory[d.item] = (inventory[d.item] ?? 0) + d.count;
  };

  // the island the child is on: the top-level fields
  const currentIsland: IslandId = isV2 && isIsland(raw.currentIsland) ? raw.currentIsland : 'word';
  const top = fixIsland(raw, currentIsland, false)!; // raw is an object, so this never returns null
  addOverflow(top.overflow);

  // the other island, parked (v2 only)
  const parked: SaveState['parked'] = {};
  if (isV2 && isObj(raw.parked)) {
    for (const id of ISLAND_IDS) {
      if (id === currentIsland || raw.parked[id] === undefined) continue;
      const fixed = fixIsland(raw.parked[id], id, true);
      if (!fixed) continue;
      parked[id] = fixed.island;
      addOverflow(fixed.overflow);
    }
  }

  const totalCorrect = isNonNeg(st.totalCorrect) ? st.totalCorrect : 0;
  const state: SaveState = {
    version: 3,
    createdAt: isNum(raw.createdAt) ? raw.createdAt : def.createdAt,
    table: isV3 ? fixTable(raw.table) : defaultTable(),
    citadel: isV3 ? fixCitadel(raw.citadel) : defaultCitadel(),
    mathGates: isV3 ? fixMathGates(raw.mathGates) : defaultMathGates(),
    currentIsland,
    parked,
    heartPoints: isNonNeg(raw.heartPoints) ? raw.heartPoints : (Math.floor(totalCorrect) % 5) * 2,
    timers: isV2 ? fixTimers(raw.timers) : {},

    profile: {
      name: isStr(profile.name) ? profile.name : '',
      skin: isSkin(profile.skin) ? profile.skin : 'classic',
      onboarded: isBool(profile.onboarded) ? profile.onboarded : false,
    },
    hearts: isNum(raw.hearts) ? clamp(Math.round(raw.hearts), 0, MAX_HEARTS) : MAX_HEARTS,
    xp: isNonNeg(raw.xp) ? raw.xp : 0,
    inventory,
    progress,
    achievements: fixNumRecord(raw.achievements) as SaveState['achievements'],
    skins: skins.length > 0 ? skins : ['classic'],
    stats: {
      daily: Array.isArray(st.daily) ? st.daily.filter(isDaily) : [],
      streakDays: isNonNeg(st.streakDays) ? st.streakDays : 0,
      lastPlayDay: isStr(st.lastPlayDay) ? st.lastPlayDay : null,
      blocksPlaced: isNonNeg(st.blocksPlaced) ? st.blocksPlaced : 0,
      totalExercises: isNonNeg(st.totalExercises) ? st.totalExercises : 0,
      totalCorrect,
    },
    settings: fixSettings(raw.settings),
    parentLists: Array.isArray(raw.parentLists)
      ? raw.parentLists.map(fixList).filter((l): l is ParentList => l !== null)
      : [],
    ...top.island,
  };

  if (!validateState(state)) throw new SaveCorruptError('save could not be repaired');
  return state;
}

// ───────────────────────── IndexedDB ─────────────────────────

/** Copy a damaged record to `corrupt-<ts>` and trim old copies. Best effort: never throws. */
async function keepCorruptCopy(db: IDBDatabase, record: unknown): Promise<void> {
  try {
    const tx = db.transaction(STATE_STORE, 'readwrite');
    const store = tx.objectStore(STATE_STORE);
    let key = `${CORRUPT_PREFIX}${Date.now()}`;
    // two repairs in the same millisecond must not overwrite each other
    while (await reqResult(store.getKey(key)) !== undefined) key += 'x';
    store.put(record, key);
    const keys = (await reqResult(store.getAllKeys())).map(String).filter((k) => k.startsWith(CORRUPT_PREFIX)).sort();
    for (const old of keys.slice(0, Math.max(0, keys.length - MAX_CORRUPT_COPIES))) store.delete(old);
    await txDone(tx);
  } catch {
    /* the safety copy is best effort */
  }
}

/**
 * Databases whose `backup-v1` / `backup-v2` copy is due but could not be written (storage full, aborted transaction).
 * While a db is in here, `main` still holds the old record and `saveState` must not replace it.
 */
const backupPending = new WeakSet<IDBDatabase>();

/** True while a one-time `backup-v1` / `backup-v2` copy is due but not written: the first v3 write is held back. */
export function hasPendingBackup(db: IDBDatabase): boolean {
  return backupPending.has(db);
}
/** The v2-era name of hasPendingBackup (kept for callers and tests). */
export const hasPendingBackupV1 = hasPendingBackup;

/**
 * Copy an old (v1 or v2) record to its `backup-v1` / `backup-v2` key unless one is already there (never
 * overwritten). Never throws: on failure the db is marked pending (a later load or `saveState` retries) so the old
 * record is not replaced without its safety copy.
 */
async function keepBackup(db: IDBDatabase, record: unknown): Promise<void> {
  const key = backupKeyFor(record);
  if (!key) return;
  try {
    const tx = db.transaction(STATE_STORE, 'readwrite');
    const done = txDone(tx);
    done.catch(() => undefined); // an early throw below must not leave this as an unhandled rejection
    const store = tx.objectStore(STATE_STORE);
    if (await reqResult(store.getKey(key)) === undefined) store.put(record, key);
    await done;
    backupPending.delete(db);
  } catch {
    backupPending.add(db);
  }
}

export interface RestoredState {
  state: SaveState;
  /** The record was a v1 save (healthy or repaired): a `backup-v1` copy is due. */
  fromV1: boolean;
  /** The record was a v2 save (healthy or repaired): a `backup-v2` copy is due. */
  fromV2: boolean;
  /** The record was damaged and `migrate` had to repair it: a `corrupt-<ts>` copy is due. */
  repaired: boolean;
}

/**
 * The one path from a stored record (or an imported backup's state) to a SaveState. Throws SaveCorruptError
 * when the record is not recoverable.
 *  - v2, valid: returned as is
 *  - v1, valid (also with the additive events/explore upgrade): `upgradeV1`; not corruption
 *  - anything else: `migrate` (lenient)
 */
export function restoreState(record: unknown): RestoredState {
  if (validateState(record)) return { state: record, fromV1: false, fromV2: false, repaired: false };

  if (isObj(record)) {
    // Additive upgrade: a healthy save from before special events / walking only lacks `events`
    // and/or `explore`. Fill the defaults without raising a corruption alarm (no safety copy needed).
    const filled: Obj = {
      ...record,
      ...(record.events === undefined ? { events: defaultEvents() } : {}),
      ...(record.explore === undefined ? { explore: defaultExplore() } : {}),
    };
    if (validateState(filled)) return { state: filled, fromV1: false, fromV2: false, repaired: false };
    if (validateStateV2(filled)) return { state: upgradeV2(filled), fromV1: false, fromV2: true, repaired: false };
    if (validateStateV1(filled)) return { state: upgradeV1(filled), fromV1: true, fromV2: false, repaired: false };
  }

  const state = migrate(record); // throws SaveCorruptError when unrepairable
  const version = isObj(record) ? record.version : undefined;
  return { state, fromV1: version === 1, fromV2: version === 2, repaired: true };
}

/**
 * Load the saved game.
 *  - no record at all: resolves null (the only case that does)
 *  - read/transaction failure: rejects with SaveReadError
 *  - healthy v2: resolved as is
 *  - healthy v1: `backup-v1` is kept once, then the record is upgraded (the word island, nothing dropped)
 *  - damaged but repairable: a copy is kept under `corrupt-<ts>` (and `backup-v1` for a v1 record), resolves the repaired state
 *  - damaged and unrepairable (also a newer version): the copy is kept, rejects with SaveCorruptError
 * `main` is never written here: the caller's first save writes v2. If the `backup-v1` copy could not be written, the
 * state is still returned, `hasPendingBackupV1(db)` is true, and `saveState` retries the copy before replacing the v1
 * record (rejecting with SaveBackupError, `main` untouched, if it still cannot).
 */
export async function loadState(db: IDBDatabase): Promise<SaveState | null> {
  let record: unknown;
  try {
    record = await reqResult(db.transaction(STATE_STORE, 'readonly').objectStore(STATE_STORE).get(MAIN_KEY));
  } catch (e) {
    throw new SaveReadError('could not read the saved game', e);
  }
  if (record === undefined) return null;

  let restored: RestoredState;
  try {
    restored = restoreState(record);
  } catch (e) {
    await keepCorruptCopy(db, record);
    throw e;
  }
  if (restored.repaired) await keepCorruptCopy(db, record);
  // awaited before returning: the caller mutates the returned state, which may share objects with `record`
  if (restored.fromV1 || restored.fromV2) await keepBackup(db, record);
  return restored.state;
}

/**
 * True if a `main` record exists (healthy or not). For safety checks before
 * writing a fresh state. Rejects with SaveReadError when it cannot tell.
 */
export async function hasSavedState(db: IDBDatabase): Promise<boolean> {
  try {
    return (await reqResult(db.transaction(STATE_STORE, 'readonly').objectStore(STATE_STORE).getKey(MAIN_KEY))) !== undefined;
  } catch (e) {
    throw new SaveReadError('could not check for a saved game', e);
  }
}

/**
 * Write the save. Resolves when the transaction has committed; rejects on quota or other errors.
 * While a `backup-v1` copy is pending (see loadState), the copy and the v2 `main` go in ONE transaction, so the v1
 * record is never replaced without its backup: if the copy cannot be stored the transaction aborts, `main` stays
 * v1, and this rejects with SaveBackupError.
 */
export async function saveState(db: IDBDatabase, s: SaveState): Promise<void> {
  const withBackup = backupPending.has(db);
  const tx = db.transaction(STATE_STORE, 'readwrite');
  const done = txDone(tx);
  const abort = async (e: unknown): Promise<never> => {
    // e.g. DataCloneError / quota: abort so the previous save stays untouched
    try { tx.abort(); } catch { /* already finished */ }
    await done.catch(() => undefined);
    throw e;
  };
  const store = tx.objectStore(STATE_STORE);
  if (withBackup) {
    try {
      // all reads issued at once, so the transaction never idles between them
      const [previous, hasV1, hasV2] = await Promise.all([
        reqResult(store.get(MAIN_KEY)),
        reqResult(store.getKey(BACKUP_V1_KEY)).then((k) => k !== undefined),
        reqResult(store.getKey(BACKUP_V2_KEY)).then((k) => k !== undefined),
      ]);
      const key = backupKeyFor(previous);
      const hasBackup = key === BACKUP_V1_KEY ? hasV1 : key === BACKUP_V2_KEY ? hasV2 : true;
      if (key && !hasBackup) store.put(previous, key);
    } catch (e) {
      return abort(new SaveBackupError('could not keep a copy of the old save, so it was not replaced', e));
    }
  }
  try {
    store.put(s, MAIN_KEY);
  } catch (e) {
    return abort(e);
  }
  try {
    await done;
  } catch (e) {
    // the combined transaction aborted: if the backup was part of it, report that (main is untouched)
    throw withBackup ? new SaveBackupError('could not keep a copy of the old save, so it was not replaced', e) : e;
  }
  if (withBackup) backupPending.delete(db);
}
