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
 */
import type {
  BiomeId, DailyStat, EventKind, EventOffer, ExploreState, GroundDrop, InventoryId, ItemProgress, OreSpot, ParentList, SaveState, Settings, SkinId, WorldSave,
} from '../core/types';
import { MAX_HEARTS } from '../core/types';
import {
  BIOME_IDS, EVENT_KINDS, EVENT_SOURCES, MAX_GROUND_DROPS, MAX_ORES, MAX_PENDING_EVENTS, ORE_BLOCKS, SKIN_IDS,
  defaultEvents, defaultExplore, defaultSaveState, defaultSettings, emptyWorld,
} from './defaults';
import { SaveCorruptError, SaveReadError } from './errors';
import { MAIN_KEY, STATE_STORE, reqResult, txDone } from './db';

const MAX_CORRUPT_COPIES = 3;
const CORRUPT_PREFIX = 'corrupt-';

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
const isSkin = (v: unknown): v is SkinId => (SKIN_IDS as readonly unknown[]).includes(v);
const isEventKind = (v: unknown): v is EventKind => (EVENT_KINDS as readonly unknown[]).includes(v);
const isEventSource = (v: unknown): v is EventOffer['source'] => (EVENT_SOURCES as readonly unknown[]).includes(v);
const isOreBlock = (v: unknown): v is OreSpot['block'] => (ORE_BLOCKS as readonly unknown[]).includes(v);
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
    && isNum(v.speechRate) && v.speechRate >= 0.6 - 1e-9 && v.speechRate <= 1.2 + 1e-9;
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

/** Strict shape check of a SaveState. */
export function validateState(x: unknown): x is SaveState {
  if (!isObj(x)) return false;
  if (x.version !== 1 || !isNum(x.createdAt)) return false;

  const p = x.profile;
  if (!isObj(p) || !isStr(p.name) || !isSkin(p.skin) || !isBool(p.onboarded)) return false;

  if (!isInt(x.hearts, 0, MAX_HEARTS) || !isNonNeg(x.xp)) return false;
  if (!numRecord(x.inventory) || !isWorld(x.world)) return false;

  if (!isObj(x.progress) || !Object.values(x.progress).every(isProgress)) return false;

  const b = x.biomes;
  if (!isObj(b) || !Array.isArray(b.unlocked) || b.unlocked.length === 0 || !b.unlocked.every(isBiome)
    || !isBiome(b.current) || !Array.isArray(b.bossesBeaten) || !b.bossesBeaten.every(isBiome)) return false;

  const n = x.night;
  if (!isObj(n) || !isBool(n.active) || !isStrArr(n.mobs) || !isStrArr(n.pendingMisses)
    || !(n.lastNightDay === null || isStr(n.lastNightDay))) return false;

  if (!numRecord(x.achievements)) return false;
  if (!Array.isArray(x.skins) || !x.skins.every(isSkin)) return false;

  const st = x.stats;
  if (!isObj(st) || !Array.isArray(st.daily) || !st.daily.every(isDaily)
    || !isNonNeg(st.streakDays) || !(st.lastPlayDay === null || isStr(st.lastPlayDay))
    || !isNonNeg(st.blocksPlaced) || !isNonNeg(st.totalExercises) || !isNonNeg(st.totalCorrect)) return false;

  if (!isSettings(x.settings)) return false;
  if (!isEvents(x.events)) return false;
  if (!isExplore(x.explore)) return false;
  return Array.isArray(x.parentLists) && x.parentLists.every(isParentList);
}

// ───────────────────────── migrate ─────────────────────────

const KNOWN_KEYS = [
  'createdAt', 'profile', 'hearts', 'xp', 'inventory', 'world', 'progress', 'biomes', 'night',
  'achievements', 'skins', 'stats', 'settings', 'parentLists', 'events', 'explore',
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

/**
 * Turn any stored record into a valid SaveState, filling gaps with defaults.
 * Throws SaveCorruptError only if `raw` is not recognisably a save.
 */
export function migrate(raw: unknown): SaveState {
  if (!isObj(raw)) throw new SaveCorruptError('save is not an object');
  if (raw.version !== undefined && raw.version !== 1) {
    throw new SaveCorruptError(`unsupported save version: ${String(raw.version)}`);
  }
  if (!KNOWN_KEYS.some((k) => k in raw)) throw new SaveCorruptError('save has no known fields');

  const now = Date.now();
  const def = defaultSaveState(now);

  const profile = isObj(raw.profile) ? raw.profile : {};

  const progress: Record<string, ItemProgress> = {};
  if (isObj(raw.progress)) {
    for (const [id, p] of Object.entries(raw.progress)) {
      const fixed = fixProgress(p);
      if (fixed) progress[id] = fixed;
    }
  }

  const b = isObj(raw.biomes) ? raw.biomes : {};
  let unlocked = Array.isArray(b.unlocked) ? b.unlocked.filter(isBiome) : [];
  if (unlocked.length === 0) unlocked = ['meadow'];
  const current = isBiome(b.current) ? b.current : unlocked[0]!;

  const n = isObj(raw.night) ? raw.night : {};
  const st = isObj(raw.stats) ? raw.stats : {};
  const skins = Array.isArray(raw.skins) ? raw.skins.filter(isSkin) : [];

  const inventory = fixNumRecord(raw.inventory) as SaveState['inventory'];
  const { explore, overflow } = fixExplore(raw.explore);
  for (const d of overflow) inventory[d.item] = (inventory[d.item] ?? 0) + d.count;

  const state: SaveState = {
    version: 1,
    createdAt: isNum(raw.createdAt) ? raw.createdAt : def.createdAt,
    profile: {
      name: isStr(profile.name) ? profile.name : '',
      skin: isSkin(profile.skin) ? profile.skin : 'classic',
      onboarded: isBool(profile.onboarded) ? profile.onboarded : false,
    },
    hearts: isNum(raw.hearts) ? clamp(Math.round(raw.hearts), 0, MAX_HEARTS) : MAX_HEARTS,
    xp: isNonNeg(raw.xp) ? raw.xp : 0,
    inventory,
    world: isWorld(raw.world) ? raw.world : emptyWorld(),
    progress,
    biomes: {
      unlocked,
      current,
      bossesBeaten: Array.isArray(b.bossesBeaten) ? b.bossesBeaten.filter(isBiome) : [],
    },
    night: {
      active: isBool(n.active) ? n.active : false,
      mobs: isStrArr(n.mobs) ? n.mobs : [],
      lastNightDay: isStr(n.lastNightDay) ? n.lastNightDay : null,
      pendingMisses: isStrArr(n.pendingMisses) ? n.pendingMisses : [],
    },
    achievements: fixNumRecord(raw.achievements) as SaveState['achievements'],
    skins: skins.length > 0 ? skins : ['classic'],
    stats: {
      daily: Array.isArray(st.daily) ? st.daily.filter(isDaily) : [],
      streakDays: isNonNeg(st.streakDays) ? st.streakDays : 0,
      lastPlayDay: isStr(st.lastPlayDay) ? st.lastPlayDay : null,
      blocksPlaced: isNonNeg(st.blocksPlaced) ? st.blocksPlaced : 0,
      totalExercises: isNonNeg(st.totalExercises) ? st.totalExercises : 0,
      totalCorrect: isNonNeg(st.totalCorrect) ? st.totalCorrect : 0,
    },
    settings: fixSettings(raw.settings),
    parentLists: Array.isArray(raw.parentLists)
      ? raw.parentLists.map(fixList).filter((l): l is ParentList => l !== null)
      : [],
    events: fixEvents(raw.events),
    explore,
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
 * Load the saved game.
 *  - no record at all: resolves null (the only case that does)
 *  - read/transaction failure: rejects with SaveReadError
 *  - damaged but repairable: a copy is kept under `corrupt-<ts>`, resolves the repaired state
 *  - damaged and unrepairable: the copy is kept, rejects with SaveCorruptError
 */
export async function loadState(db: IDBDatabase): Promise<SaveState | null> {
  let record: unknown;
  try {
    record = await reqResult(db.transaction(STATE_STORE, 'readonly').objectStore(STATE_STORE).get(MAIN_KEY));
  } catch (e) {
    throw new SaveReadError('could not read the saved game', e);
  }
  if (record === undefined) return null;
  if (validateState(record)) return record;

  // Additive upgrade: a healthy save from before special events / walking only lacks `events`
  // and/or `explore`. Fill the defaults without raising a corruption alarm (no safety copy needed).
  if (isObj(record) && (record.events === undefined || record.explore === undefined)) {
    const upgraded = {
      ...record,
      ...(record.events === undefined ? { events: defaultEvents() } : {}),
      ...(record.explore === undefined ? { explore: defaultExplore() } : {}),
    };
    if (validateState(upgraded)) return upgraded;
  }

  await keepCorruptCopy(db, record);
  return migrate(record); // throws SaveCorruptError when unrepairable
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

/** Write the save. Resolves when the transaction has committed; rejects on quota or other errors. */
export async function saveState(db: IDBDatabase, s: SaveState): Promise<void> {
  const tx = db.transaction(STATE_STORE, 'readwrite');
  const done = txDone(tx);
  try {
    tx.objectStore(STATE_STORE).put(s, MAIN_KEY);
  } catch (e) {
    // e.g. DataCloneError: abort so the previous save stays untouched
    try { tx.abort(); } catch { /* already finished */ }
    await done.catch(() => undefined);
    throw e;
  }
  await done;
}
