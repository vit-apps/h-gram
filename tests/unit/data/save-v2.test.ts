/**
 * Save v2 (math island, ADR-0045): validation, lossless v1 -> v2 migration, backup-v1, backup import.
 * The main fixture is a realistic v1 save (tests/unit/data/fixtures/v1-save.json): a built house,
 * two parent lists with recording ids, an active night, a pending event, ground drops and ores,
 * totalCorrect = 23.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { freshDb, rawGet, rawKeys, rawPut } from './helpers';
import {
  loadState, saveState, migrate, validateState, validateStateV1, upgradeV1, hasPendingBackupV1, BACKUP_V1_KEY,
} from '../../../src/data/save';
import { exportBackup, importBackup } from '../../../src/data/backup';
import { putAudio, getAudio } from '../../../src/data/audio-store';
import { defaultSaveState, defaultExplore, defaultEvents, emptyWorld, TIMER_KEYS } from '../../../src/data/defaults';
import { BackupError, SaveBackupError, SaveCorruptError } from '../../../src/data/errors';
import { switchIsland } from '../../../src/core/islands';
import type { SaveState, SaveStateV1, WorldSave } from '../../../src/core/types';

// ───────────────────────── fixtures and helpers ─────────────────────────

const FIXTURE_URL = new URL('./fixtures/v1-save.json', import.meta.url);
const loadFixture = (): any => JSON.parse(readFileSync(FIXTURE_URL, 'utf8'));
const clone = <T>(x: T): T => structuredClone(x);
const NOW = 1_766_300_000_000;

/** v1 fields that migration must carry over verbatim, at the same path. */
const V1_VERBATIM = [
  'createdAt', 'profile', 'hearts', 'xp', 'inventory', 'world', 'progress', 'biomes',
  'achievements', 'skins', 'stats', 'parentLists', 'events', 'explore',
] as const;

async function putMain(db: IDBDatabase, v: unknown) { await rawPut(db, 'state', 'main', v); }
const keysOf = async (db: IDBDatabase) => (await rawKeys(db, 'state')).map(String);
const corruptKeys = async (db: IDBDatabase) => (await keysOf(db)).filter((k) => k.startsWith('corrupt-'));

/** A 32x16x32 world with a recognisable pattern of block bytes. */
function worldWithBytes(fill: (i: number) => number): WorldSave {
  const n = 32 * 16 * 32;
  const bytes = new Uint8Array(n);
  for (let i = 0; i < n; i++) bytes[i] = fill(i);
  let bin = '';
  for (let i = 0; i < n; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { size: [32, 16, 32], blocks: btoa(bin), avatar: { x: 16.5, z: 16.5 } };
}
const mathWorld = () => worldWithBytes((i) => (i % 41 === 0 ? 37 + (i % 8) : i < 1024 ? 38 : 0));

/** A word-island save that visited the math island and came back (or is still there). */
function twoIslandState(current: 'word' | 'math'): SaveState {
  const s = upgradeV1(loadFixture());
  switchIsland(s, 'math', mathWorld);
  s.biomes = { unlocked: ['quarry', 'canyon'], current: 'canyon', bossesBeaten: ['quarry'] };
  s.night = { active: true, mobs: ['m-add.1', 'f-3x7', 'm-sub.1'], lastNightDay: '2026-12-20', pendingMisses: ['m-sub.1'], fast: ['f-3x7'] };
  s.explore = { ...defaultExplore(), drops: [{ id: 1, item: 'number-stone', count: 3, x: 5, y: 3, z: 6 }], nextId: 2, miningRoundsDone: 4 };
  s.orderDay = '2026-12-20';
  s.progress['m-add.1'] = { level: 1, box: 2, due: NOW, streak: 2, seen: 5, correct: 4, wrong: 1, lastSeen: NOW };
  s.progress['f-3x7'] = { level: 0, box: 1, due: NOW + 5, streak: 1, seen: 2, correct: 2, wrong: 0, lastSeen: NOW };
  s.timers = {
    'vertical-add': { factor: 2.1, ratios: [0.8, 1.1, 0.9], timeoutsInRow: 0 },
    'hear-type': { factor: 3, ratios: [], timeoutsInRow: 1 },
  };
  s.heartPoints = 7;
  if (current === 'word') switchIsland(s, 'word', () => { throw new Error('word island must be unparked, not created'); });
  return s;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ───────────────────────── upgradeV1 / validateStateV1 ─────────────────────────

describe('validateStateV1', () => {
  it('accepts the realistic fixture', () => {
    expect(validateStateV1(loadFixture())).toBe(true);
  });
  it('rejects a v2 record, garbage and damaged v1 records', () => {
    expect(validateStateV1(defaultSaveState(NOW))).toBe(false);
    expect(validateStateV1(null)).toBe(false);
    expect(validateStateV1('x')).toBe(false);
    expect(validateStateV1({ version: 1 })).toBe(false);
    const bad = (mut: (s: any) => void) => { const s = loadFixture(); mut(s); return validateStateV1(s); };
    expect(bad((s) => { s.hearts = 9; })).toBe(false);
    expect(bad((s) => { delete s.night; })).toBe(false);
    expect(bad((s) => { delete s.settings; })).toBe(false);
    expect(bad((s) => { s.stats = null; })).toBe(false);
    expect(bad((s) => { s.biomes.current = 'quarry'; })).toBe(false); // a math biome never exists in v1
    expect(bad((s) => { s.world.blocks = 'AAAA'; })).toBe(false);
    expect(bad((s) => { delete s.events; })).toBe(false);
  });
});

describe('upgradeV1', () => {
  it('sets the v2 fields (now straight to v3, plan 2026-12-23 §A.5) and keeps every v1 field', () => {
    const v1: SaveStateV1 = loadFixture();
    const before = clone(v1);
    const v2 = upgradeV1(v1);
    expect(v1).toEqual(before); // pure: the input is not mutated
    expect(v2.version).toBe(3);
    expect(v2.currentIsland).toBe('word');
    expect(v2.parked).toEqual({});
    expect(v2.orderDay).toBeNull();
    expect(v2.timers).toEqual({});
    expect(v2.heartPoints).toBe(6);
    expect(v2.settings).toEqual({ ...v1.settings, timers: true });
    expect(v2.night).toEqual({ ...v1.night, fast: [] });
    for (const k of V1_VERBATIM) expect(v2[k]).toEqual(v1[k]);
    expect(validateState(v2)).toBe(true);
  });

  it('keeps the heart-regen phase: the next heart comes at the same answer as in v1', () => {
    // v1: a heart on every 5th correct answer (totalCorrect + 1) % 5 === 0. v2: +2 points per answer, a heart per 10.
    for (let total = 0; total <= 200; total++) {
      const v1: SaveStateV1 = loadFixture();
      v1.stats.totalCorrect = total;
      let answersV1 = 0;
      for (let t = total; ; t++) { answersV1++; if ((t + 1) % 5 === 0) break; }
      let points = upgradeV1(v1).heartPoints;
      let answersV2 = 0;
      while (points < 10) { points += 2; answersV2++; }
      expect(answersV2, `totalCorrect=${total}`).toBe(answersV1);
    }
  });
});

// ───────────────────────── loadState: v1 -> v2 on a real save ─────────────────────────

describe('loadState: a real v1 save', () => {
  it('loads as the word island with every v1 field deep-equal at the same path', async () => {
    const db = await freshDb();
    const v1 = loadFixture();
    await putMain(db, v1);
    const s = (await loadState(db))!;

    expect(validateState(s)).toBe(true);
    expect(s.version).toBe(3);
    expect(s.currentIsland).toBe('word');
    expect(s.parked).toEqual({});
    for (const k of V1_VERBATIM) expect(s[k], k).toEqual(v1[k]);
    expect(s.night).toEqual({ ...v1.night, fast: [] });
    expect(s.settings).toEqual({ ...v1.settings, timers: true });
    expect(s.heartPoints).toBe(6); // totalCorrect 23 -> (23 % 5) * 2
    expect(s.settings.timers).toBe(true);
    expect(s.night.fast).toEqual([]);
    expect(s.orderDay).toBeNull();
    expect(s.timers).toEqual({});
    // nothing outside the v1 field list appears except the v2 and v3 additions
    expect(Object.keys(s).sort()).toEqual(
      [...Object.keys(v1), 'currentIsland', 'parked', 'orderDay', 'heartPoints', 'timers', 'table', 'citadel', 'mathGates'].sort(),
    );
  });

  it('the world is byte-identical (same string, same bytes, same avatar)', async () => {
    const db = await freshDb();
    const v1 = loadFixture();
    await putMain(db, v1);
    const s = (await loadState(db))!;
    expect(s.world.blocks).toBe(v1.world.blocks);
    expect(s.world.size).toEqual([32, 16, 32]);
    expect(s.world.avatar).toEqual(v1.world.avatar);
    const a = Buffer.from(s.world.blocks, 'base64');
    const b = Buffer.from(v1.world.blocks, 'base64');
    expect(a.equals(b)).toBe(true);
    expect(a.filter((x) => x !== 0).length).toBeGreaterThan(1000); // the fixture really has a built world
  });

  it('keeps parent lists with recordings, the active night, the pending event and the explore drops', async () => {
    const db = await freshDb();
    await putMain(db, loadFixture());
    const s = (await loadState(db))!;
    expect(s.parentLists.map((l) => l.id)).toEqual(['l1', 'l2']);
    expect(s.parentLists[0]!.items.map((i) => i.audioId)).toEqual(['rec-l1-0', 'rec-l1-1', undefined]);
    expect(s.parentLists[1]!.questDone).toBe(true);
    expect(s.night.active).toBe(true);
    expect(s.night.mobs).toEqual(['w-chavera', 'w-ima', 'p-l1-1']);
    expect(s.night.pendingMisses).toEqual(['w-chavera', 'p-l1-1']);
    expect(s.events.pending).toEqual([{ kind: 'secret-word', source: 'daily', day: '2026-12-20', seed: 48211 }]);
    expect(s.explore.drops).toHaveLength(3);
    expect(s.explore.ores).toHaveLength(2);
    expect(s.explore.nextId).toBe(9);
    expect(s.explore.miningRoundsDone).toBe(7);
    expect(s.biomes).toEqual({ unlocked: ['meadow', 'forest', 'desert'], current: 'forest', bossesBeaten: ['meadow', 'forest'] });
    expect(Object.keys(s.progress)).toHaveLength(Object.keys(loadFixture().progress).length);
  });

  it('writes backup-v1 (an exact copy of the v1 record) and no corrupt copy; main is left as it was', async () => {
    const db = await freshDb();
    const v1 = loadFixture();
    await putMain(db, v1);
    await loadState(db);
    expect(await rawGet(db, 'state', BACKUP_V1_KEY)).toEqual(v1);
    expect(BACKUP_V1_KEY).toBe('backup-v1');
    expect(await corruptKeys(db)).toEqual([]);
    expect(await rawGet(db, 'state', 'main')).toEqual(v1); // loadState never writes main
  });

  it('backup-v1 is written once and never overwritten by a later load', async () => {
    const db = await freshDb();
    const v1 = loadFixture();
    await putMain(db, v1);
    await loadState(db);

    // the game crashed before its first v2 write; the record on disk changed in the meantime
    const changed = loadFixture();
    changed.xp = 999;
    changed.stats.totalCorrect = 24;
    await putMain(db, changed);
    const again = (await loadState(db))!;
    expect(again.xp).toBe(999);
    expect(await rawGet(db, 'state', BACKUP_V1_KEY)).toEqual(v1);
  });

  it('after the v2 write there is no new backup, and the v2 save reloads as is', async () => {
    const db = await freshDb();
    const v1 = loadFixture();
    await putMain(db, v1);
    const s = (await loadState(db))!;
    s.xp += 10;
    await saveState(db, s);
    const reloaded = (await loadState(db))!;
    expect(reloaded).toEqual(s);
    expect(await rawGet(db, 'state', BACKUP_V1_KEY)).toEqual(v1);
    expect(await corruptKeys(db)).toEqual([]);
  });

  it('two loads at once (two tabs) leave one intact backup and the same state', async () => {
    const db = await freshDb();
    const v1 = loadFixture();
    await putMain(db, v1);
    const [a, b] = await Promise.all([loadState(db), loadState(db)]);
    expect(a).toEqual(b);
    expect(await rawGet(db, 'state', BACKUP_V1_KEY)).toEqual(v1);
  });

  it('a v2 save writes no backup-v1', async () => {
    const db = await freshDb();
    await saveState(db, twoIslandState('word'));
    await loadState(db);
    expect(await keysOf(db)).toEqual(['main']);
  });

  it('a healthy v1 save from before events/explore upgrades without a corrupt copy; backup-v1 holds the original', async () => {
    const db = await freshDb();
    const v1 = loadFixture();
    delete v1.events;
    delete v1.explore;
    await putMain(db, v1);
    const s = (await loadState(db))!;
    expect(validateState(s)).toBe(true);
    expect(s.events).toEqual(defaultEvents());
    expect(s.explore).toEqual(defaultExplore());
    expect(s.heartPoints).toBe(6);
    expect(await corruptKeys(db)).toEqual([]);
    expect(await rawGet(db, 'state', BACKUP_V1_KEY)).toEqual(v1);
  });

  it('a damaged v1 save is repaired, keeps a corrupt copy AND backup-v1, and loses nothing valid', async () => {
    const db = await freshDb();
    const v1 = loadFixture();
    v1.hearts = 12;               // out of range
    delete v1.settings;           // missing section
    v1.progress['w-sefer'] = 7;   // one garbled progress entry
    await putMain(db, v1);
    const s = (await loadState(db))!;
    expect(validateState(s)).toBe(true);
    expect(s.hearts).toBe(5);
    expect(s.settings.timers).toBe(true);
    expect(s.heartPoints).toBe(6);
    expect(s.world.blocks).toBe(v1.world.blocks);
    expect(s.parentLists).toEqual(v1.parentLists);
    expect(s.progress['w-sefer']).toBeUndefined();
    expect(Object.keys(s.progress)).toHaveLength(Object.keys(v1.progress).length - 1);
    expect(await corruptKeys(db)).toHaveLength(1);
    expect(await rawGet(db, 'state', BACKUP_V1_KEY)).toEqual(v1);
  });

  it('a v1 record that cannot be repaired rejects, keeps the copy, and writes no backup-v1', async () => {
    const db = await freshDb();
    await putMain(db, { version: 1 });
    await expect(loadState(db)).rejects.toBeInstanceOf(SaveCorruptError);
    expect(await corruptKeys(db)).toHaveLength(1);
    expect(await rawGet(db, 'state', BACKUP_V1_KEY)).toBeUndefined();
    expect(await rawGet(db, 'state', 'main')).toEqual({ version: 1 });
  });

  it('a newer save (version 4) is refused and never overwritten', async () => {
    const db = await freshDb();
    const v3 = { ...twoIslandState('word'), version: 4, brandNewField: [1, 2, 3] };
    await putMain(db, v3);
    await expect(loadState(db)).rejects.toBeInstanceOf(SaveCorruptError);
    expect(await rawGet(db, 'state', 'main')).toEqual(v3);
    expect(await rawGet(db, 'state', BACKUP_V1_KEY)).toBeUndefined();
  });
});

// ───────────────────────── v2 round trips ─────────────────────────

describe('v2 round trip', () => {
  it('the default state saves and loads deep-equal', async () => {
    const db = await freshDb();
    const s = defaultSaveState(NOW);
    await saveState(db, s);
    expect(await loadState(db)).toEqual(s);
  });

  it.each(['word', 'math'] as const)('a two-island save on the %s island saves and loads deep-equal', async (cur) => {
    const db = await freshDb();
    const s = twoIslandState(cur);
    expect(s.currentIsland).toBe(cur);
    expect(validateState(s)).toBe(true);
    await saveState(db, s);
    const back = (await loadState(db))!;
    expect(back).toEqual(s);
    expect(await corruptKeys(db)).toEqual([]);
    expect(await keysOf(db)).toEqual(['main']);
  });

  it('the word island survives a visit to the math island unchanged (through save and load)', async () => {
    const before = upgradeV1(loadFixture());
    const s = twoIslandState('word');
    const db = await freshDb();
    await saveState(db, s);
    const back = (await loadState(db))!;
    for (const k of ['world', 'biomes', 'night', 'events', 'explore'] as const) expect(back[k], k).toEqual(before[k]);
    expect(back.parked.math!.biomes.current).toBe('canyon');
    expect(back.parked.math!.night.fast).toEqual(['f-3x7']);
    expect(back.parked.word).toBeUndefined();
  });
});

// ───────────────────────── validateState (v2) ─────────────────────────

describe('validateState v2', () => {
  const bad = (mut: (s: any) => void, from: 'word' | 'math' = 'word') => {
    const s: any = clone(twoIslandState(from));
    mut(s);
    return validateState(s);
  };

  it('accepts the two-island states', () => {
    expect(validateState(twoIslandState('word'))).toBe(true);
    expect(validateState(twoIslandState('math'))).toBe(true);
  });

  it('rejects parked.word while currentIsland is word, and parked.math while it is math', () => {
    const s = clone(defaultSaveState(NOW)) as any;
    s.parked = { word: clone({ world: s.world, biomes: s.biomes, night: s.night, events: s.events, explore: s.explore, orderDay: null }) };
    expect(validateState(s)).toBe(false);
    const m = clone(twoIslandState('math')) as any;
    m.parked.math = clone(m.parked.word);
    m.parked.math.biomes = { unlocked: ['quarry'], current: 'quarry', bossesBeaten: [] };
    expect(validateState(m)).toBe(false);
  });

  it('rejects a bad currentIsland, a non-object parked and an unknown parked island', () => {
    expect(bad((s) => { s.currentIsland = 'moon'; })).toBe(false);
    expect(bad((s) => { delete s.currentIsland; })).toBe(false);
    expect(bad((s) => { s.parked = null; })).toBe(false);
    expect(bad((s) => { s.parked = []; })).toBe(false);
    expect(bad((s) => { delete s.parked; })).toBe(false);
    expect(bad((s) => { s.parked.moon = clone(s.parked.math); })).toBe(false);
  });

  it('checks the biomes of each island against that island (word vs math ids)', () => {
    expect(bad((s) => { s.biomes.current = 'quarry'; })).toBe(false);                    // word island with a math biome
    expect(bad((s) => { s.biomes.unlocked.push('towers'); })).toBe(false);
    expect(bad((s) => { s.biomes.bossesBeaten.push('wells'); })).toBe(false);
    expect(bad((s) => { s.parked.math.biomes.current = 'meadow'; })).toBe(false);         // math island with a word biome
    expect(bad((s) => { s.parked.math.biomes.unlocked.push('fire'); })).toBe(false);
    expect(bad((s) => { s.parked.math.biomes.bossesBeaten = ['forest']; })).toBe(false);
    expect(bad((s) => { s.biomes.current = 'meadow'; }, 'math')).toBe(false);             // top level IS the math island
    expect(bad((s) => { s.parked.word.biomes.current = 'canyon'; }, 'math')).toBe(false);
    expect(bad((s) => { s.parked.math.biomes.unlocked = []; })).toBe(false);
    for (const id of ['quarry', 'canyon', 'valley', 'towers', 'wells']) {
      expect(bad((s) => { s.parked.math.biomes = { unlocked: [id], current: id, bossesBeaten: [id] }; }), id).toBe(true);
    }
  });

  it('validates each parked island in depth (world, night, events, explore, orderDay)', () => {
    expect(bad((s) => { s.parked.math.world.blocks = 'AAAA'; })).toBe(false);
    expect(bad((s) => { delete s.parked.math.world; })).toBe(false);
    expect(bad((s) => { s.parked.math.night.mobs = [1]; })).toBe(false);
    expect(bad((s) => { s.parked.math.night.fast = ['x-not-a-mob']; })).toBe(false);
    expect(bad((s) => { delete s.parked.math.night; })).toBe(false);
    expect(bad((s) => { s.parked.math.events = null; })).toBe(false);
    expect(bad((s) => { s.parked.math.explore.drops = [{ id: 1 }]; })).toBe(false);
    expect(bad((s) => { s.parked.math.explore.nextId = 1; s.parked.math.explore.drops[0].id = 1; })).toBe(false);
    expect(bad((s) => { s.parked.math.orderDay = 5; })).toBe(false);
    expect(bad((s) => { delete s.parked.math.orderDay; })).toBe(false);
    expect(bad((s) => { s.parked.math = 'nope'; })).toBe(false);
    expect(bad((s) => { s.parked.math = null; })).toBe(false);
    expect(bad((s) => { s.parked.word.night.fast = ['w-zzz']; }, 'math')).toBe(false);
  });

  it('rejects fast ids that are not in mobs (top level), and a non-array fast', () => {
    expect(bad((s) => { s.night = { ...s.night, mobs: ['w-a'], fast: ['w-b'] }; })).toBe(false);
    expect(bad((s) => { s.night.fast = 'w-a'; })).toBe(false);
    expect(bad((s) => { delete s.night.fast; })).toBe(false);
    expect(bad((s) => { s.night = { ...s.night, mobs: ['w-a', 'w-b'], fast: ['w-b'] }; })).toBe(true);
    expect(bad((s) => { s.night = { ...s.night, mobs: [], fast: [] }; })).toBe(true);
  });

  it('validates orderDay, heartPoints and settings.timers', () => {
    expect(bad((s) => { s.orderDay = 20261220; })).toBe(false);
    expect(bad((s) => { s.orderDay = '2026-12-20'; }, 'math')).toBe(true);
    expect(bad((s) => { delete s.orderDay; })).toBe(false);
    expect(bad((s) => { s.heartPoints = -1; })).toBe(false);
    expect(bad((s) => { s.heartPoints = NaN; })).toBe(false);
    expect(bad((s) => { s.heartPoints = Infinity; })).toBe(false);
    expect(bad((s) => { s.heartPoints = '4'; })).toBe(false);
    expect(bad((s) => { delete s.heartPoints; })).toBe(false);
    expect(bad((s) => { s.heartPoints = 0; })).toBe(true);
    expect(bad((s) => { delete s.settings.timers; })).toBe(false);
    expect(bad((s) => { s.settings.timers = 'yes'; })).toBe(false);
    expect(bad((s) => { s.settings.timers = false; })).toBe(true);
  });

  describe('timers', () => {
    const t = (v: unknown) => bad((s) => { s.timers = v; });
    const entry = (over: Record<string, unknown> = {}) => ({ factor: 2, ratios: [1, 1.2], timeoutsInRow: 0, ...over });

    it('accepts valid entries for every key, including the boundary values', () => {
      expect(t({})).toBe(true);
      expect(t(Object.fromEntries(TIMER_KEYS.map((k) => [k, entry()])))).toBe(true);
      expect(t({ fact: entry({ factor: 3 }) })).toBe(true);
      expect(t({ fact: entry({ factor: 0.01 }) })).toBe(true);
      expect(t({ fact: entry({ ratios: [] }) })).toBe(true);
      expect(t({ fact: entry({ ratios: Array.from({ length: 9 }, () => 1) }) })).toBe(true);
      expect(t({ fact: entry({ timeoutsInRow: 7 }) })).toBe(true);
    });

    it.each([0, -1, 3.01, 4, NaN, Infinity, -Infinity, '2', null])('rejects factor %s', (f) => {
      expect(t({ fact: entry({ factor: f }) })).toBe(false);
    });

    it('rejects ratios that are not finite numbers, not an array, or longer than 9', () => {
      expect(t({ fact: entry({ ratios: [1, NaN] }) })).toBe(false);
      expect(t({ fact: entry({ ratios: [Infinity] }) })).toBe(false);
      expect(t({ fact: entry({ ratios: ['1'] }) })).toBe(false);
      expect(t({ fact: entry({ ratios: [-0.5] }) })).toBe(false);
      expect(t({ fact: entry({ ratios: 'x' }) })).toBe(false);
      expect(t({ fact: entry({ ratios: null }) })).toBe(false);
      expect(t({ fact: entry({ ratios: Array.from({ length: 10 }, () => 1) }) })).toBe(false);
      expect(t({ fact: { factor: 2, timeoutsInRow: 0 } })).toBe(false);
    });

    it('rejects a bad timeoutsInRow, a non-object entry, an unknown key and a non-object timers', () => {
      expect(t({ fact: entry({ timeoutsInRow: -1 }) })).toBe(false);
      expect(t({ fact: entry({ timeoutsInRow: 1.5 }) })).toBe(false);
      expect(t({ fact: entry({ timeoutsInRow: '0' }) })).toBe(false);
      expect(t({ fact: { factor: 2, ratios: [] } })).toBe(false);
      expect(t({ fact: 3 })).toBe(false);
      expect(t({ fact: null })).toBe(false);
      expect(t({ 'no-such-key': entry() })).toBe(false);
      expect(t(null)).toBe(false);
      expect(t([])).toBe(false);
      expect(t('x')).toBe(false);
      expect(bad((s) => { delete s.timers; })).toBe(false);
    });

    it('TIMER_KEYS lists every word exercise type and every math timer key once', () => {
      expect(new Set(TIMER_KEYS).size).toBe(TIMER_KEYS.length);
      expect(TIMER_KEYS).toContain('hear-type');
      expect(TIMER_KEYS).toContain('dictation');
      expect(TIMER_KEYS).toContain('vertical-mul');
      expect(TIMER_KEYS).toContain('frac-add');
      expect(TIMER_KEYS).toHaveLength(24); // + the 8 phase-2 keys
    });
  });
});

// ───────────────────────── migrate (lenient) ─────────────────────────

describe('migrate v2', () => {
  it('returns a healthy two-island save unchanged in content', () => {
    for (const cur of ['word', 'math'] as const) {
      const s = twoIslandState(cur);
      expect(migrate(clone(s))).toEqual(s);
    }
  });

  it('drops a damaged parked math island and keeps everything shared (progress included)', () => {
    const s: any = clone(twoIslandState('word'));
    s.parked.math.world.blocks = 'not base64 at all!';
    const out = migrate(s);
    expect(validateState(out)).toBe(true);
    expect(out.parked).toEqual({});
    expect(out.progress['m-add.1']).toEqual(s.progress['m-add.1']);
    expect(out.progress['f-3x7']).toEqual(s.progress['f-3x7']);
    expect(out.timers).toEqual(s.timers);
    expect(out.heartPoints).toBe(7);
    expect(out.inventory).toEqual(s.inventory); // welcome chest included
    for (const k of ['world', 'biomes', 'night', 'events', 'explore'] as const) expect(out[k], k).toEqual(s[k]);
  });

  it.each([
    ['not an object', 'nope'], ['null', null], ['an array', []], ['a number', 5],
  ])('drops a parked island that is %s', (_n, junk) => {
    const s: any = clone(twoIslandState('word'));
    s.parked.math = junk;
    const out = migrate(s);
    expect(out.parked).toEqual({});
    expect(validateState(out)).toBe(true);
  });

  it('repairs a parked island field by field when its world is fine (biomes of the wrong island, bad night/explore)', () => {
    const s: any = clone(twoIslandState('word'));
    s.parked.math.biomes = { unlocked: ['meadow', 'quarry', 'fire'], current: 'fire', bossesBeaten: ['meadow', 'quarry'] };
    s.parked.math.night.fast = ['f-3x7', 'ghost'];
    s.parked.math.explore.drops.push({ id: 1, item: 'x' }); // garbled drop
    const out = migrate(s);
    expect(validateState(out)).toBe(true);
    const m = out.parked.math!;
    expect(m.world).toEqual(s.parked.math.world);
    expect(m.biomes).toEqual({ unlocked: ['quarry'], current: 'quarry', bossesBeaten: ['quarry'] });
    expect(m.night).toEqual({ active: true, mobs: ['m-add.1', 'f-3x7', 'm-sub.1'], lastNightDay: '2026-12-20', pendingMisses: ['m-sub.1'], fast: ['f-3x7'] });
    expect(m.explore.drops).toHaveLength(1);
    expect(m.orderDay).toBe('2026-12-20');
  });

  it('a parked island with no usable biomes gets the island start biome', () => {
    const s: any = clone(twoIslandState('word'));
    s.parked.math.biomes = 'garbage';
    expect(migrate(s).parked.math!.biomes).toEqual({ unlocked: ['quarry'], current: 'quarry', bossesBeaten: [] });
    const m: any = clone(twoIslandState('math'));
    m.parked.word.biomes = { unlocked: ['quarry'], current: 'quarry', bossesBeaten: [] };
    expect(migrate(m).parked.word!.biomes).toEqual({ unlocked: ['meadow'], current: 'meadow', bossesBeaten: [] });
  });

  it('drops parked[currentIsland] instead of failing', () => {
    const s: any = clone(upgradeV1(loadFixture()));
    s.parked.word = { world: s.world, biomes: s.biomes, night: s.night, events: s.events, explore: s.explore, orderDay: null };
    const out = migrate(s);
    expect(out.parked).toEqual({});
    expect(out.currentIsland).toBe('word');
    expect(validateState(out)).toBe(true);
  });

  it('repairs the top-level island against ITS biome set when the child is on the math island', () => {
    const s: any = clone(twoIslandState('math'));
    s.biomes = { unlocked: ['meadow', 'canyon'], current: 'forest', bossesBeaten: ['desert', 'quarry'] };
    const out = migrate(s);
    expect(out.currentIsland).toBe('math');
    expect(out.biomes).toEqual({ unlocked: ['canyon'], current: 'canyon', bossesBeaten: ['quarry'] });
    expect(validateState(out)).toBe(true);
  });

  it('a top-level math island with a damaged world gets an empty world (the app regenerates it), not a failure', () => {
    const s: any = clone(twoIslandState('math'));
    s.world = { size: [1, 1, 1], blocks: '!' };
    const out = migrate(s);
    expect(out.world).toEqual(emptyWorld());
    expect(out.currentIsland).toBe('math');
    expect(out.parked.word).toBeDefined();
  });

  it('an unknown currentIsland falls back to word; a v1 record ignores stray v2 island fields', () => {
    const s: any = clone(upgradeV1(loadFixture()));
    s.currentIsland = 'moon';
    expect(migrate(s).currentIsland).toBe('word');
    const v1: any = loadFixture();
    v1.currentIsland = 'math';
    v1.parked = { math: { junk: true } };
    const out = migrate(v1);
    expect(out.currentIsland).toBe('word');
    expect(out.parked).toEqual({});
    expect(out.biomes).toEqual(v1.biomes);
  });

  it('merges explore drops beyond the cap of a PARKED island into the shared inventory (nothing earned is lost)', () => {
    const s: any = clone(twoIslandState('word'));
    const drops = Array.from({ length: 27 }, (_v, i) => ({ id: i + 1, item: 'terracotta', count: 2, x: 1, y: 3, z: 1 + (i % 20) }));
    // the validator caps at 24, so build the damaged record the way a buggy writer would
    s.parked.math.explore = { ...defaultExplore(), drops, nextId: 28 };
    const before = s.inventory.terracotta ?? 0;
    const out = migrate(s);
    expect(out.parked.math!.explore.drops).toHaveLength(24);
    expect(out.inventory.terracotta).toBe(before + 6);
    expect(out.parked.math!.explore.nextId).toBe(28);
  });

  it('fills fast, orderDay, timers, heartPoints and settings.timers on a v1-shaped record', () => {
    const v1: any = loadFixture();
    const out = migrate(v1);
    expect(out.night.fast).toEqual([]);
    expect(out.orderDay).toBeNull();
    expect(out.timers).toEqual({});
    expect(out.heartPoints).toBe(6);
    expect(out.settings.timers).toBe(true);
    expect(out.parked).toEqual({});
  });

  it('keeps valid fast ids (deduplicated), drops the ones not in mobs, keeps settings.timers = false', () => {
    const s: any = clone(upgradeV1(loadFixture()));
    s.night.fast = ['w-ima', 'w-ima', 'w-nope', 'p-l1-1'];
    s.settings.timers = false;
    const out = migrate(s);
    expect(out.night.fast).toEqual(['w-ima', 'p-l1-1']);
    expect(out.settings.timers).toBe(false);
  });

  it('heartPoints: kept when valid, derived from totalCorrect when missing or bad', () => {
    const s: any = clone(upgradeV1(loadFixture()));
    s.heartPoints = 9;
    expect(migrate(s).heartPoints).toBe(9);
    for (const bad of [undefined, -3, NaN, 'x', null]) {
      s.heartPoints = bad;
      expect(migrate(s).heartPoints, String(bad)).toBe(6);
    }
    s.stats.totalCorrect = 24.9; // never produced by the game, but must not throw
    s.heartPoints = undefined;
    expect(migrate(s).heartPoints).toBe(8);
  });

  describe('timers repair', () => {
    const run = (timers: unknown) => { const s: any = clone(upgradeV1(loadFixture())); s.timers = timers; return migrate(s).timers; };

    it('keeps valid entries', () => {
      const t = { fact: { factor: 1.7, ratios: [0.9, 1.1], timeoutsInRow: 1 }, 'hear-type': { factor: 3, ratios: [], timeoutsInRow: 0 } };
      expect(run(t)).toEqual(t);
    });
    it('clamps factor to (0, 3], defaults a bad one to 3', () => {
      const out = run({
        fact: { factor: 9, ratios: [], timeoutsInRow: 0 },
        'vertical-add': { factor: -2, ratios: [], timeoutsInRow: 0 },
        'vertical-sub': { factor: NaN, ratios: [], timeoutsInRow: 0 },
        'vertical-mul': { factor: 'x', ratios: [], timeoutsInRow: 0 },
      });
      expect(out).toEqual({
        fact: { factor: 3, ratios: [], timeoutsInRow: 0 },
        'vertical-add': { factor: 3, ratios: [], timeoutsInRow: 0 },
        'vertical-sub': { factor: 3, ratios: [], timeoutsInRow: 0 },
        'vertical-mul': { factor: 3, ratios: [], timeoutsInRow: 0 },
      });
    });
    it('keeps only finite non-negative ratios and the last 9', () => {
      const ratios = [1, NaN, 2, Infinity, -1, 'x', 0.5, 1, 1, 1, 1, 1, 1, 1, 1, 2.5];
      const out = run({ fact: { factor: 2, ratios, timeoutsInRow: 0 } });
      expect(out.fact!.ratios).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 2.5].slice(-9));
      expect(out.fact!.ratios).toHaveLength(9);
      expect(run({ fact: { factor: 2, ratios: 'x', timeoutsInRow: 0 } }).fact!.ratios).toEqual([]);
    });
    it('repairs timeoutsInRow to a non-negative integer', () => {
      const out = run({
        fact: { factor: 2, ratios: [], timeoutsInRow: -4 },
        'vertical-add': { factor: 2, ratios: [], timeoutsInRow: 2.6 },
        'vertical-sub': { factor: 2, ratios: [] },
      });
      expect(out.fact!.timeoutsInRow).toBe(0);
      expect(out['vertical-add']!.timeoutsInRow).toBe(3);
      expect(out['vertical-sub']!.timeoutsInRow).toBe(0);
    });
    it('drops unknown keys and non-object entries; a non-object timers becomes {}', () => {
      expect(run({ nope: { factor: 2, ratios: [], timeoutsInRow: 0 }, fact: 5, 'frac-add': null })).toEqual({});
      for (const junk of [null, 'x', 7, [], undefined]) expect(run(junk)).toEqual({});
    });
  });

  it('throws SaveCorruptError for version 4 and for any other unknown version', () => {
    for (const version of [4, 5, 99, 0, -1, 1.5, '2', '3', '1', null, true]) {
      const s: any = clone(twoIslandState('word'));
      s.version = version;
      expect(() => migrate(s), String(version)).toThrow(SaveCorruptError);
    }
  });

  it('accepts versions undefined, 1, 2 and 3', () => {
    for (const version of [undefined, 1, 2, 3]) {
      const s: any = clone(upgradeV1(loadFixture()));
      if (version === undefined) delete s.version; else s.version = version;
      expect(validateState(migrate(s))).toBe(true);
    }
  });

  it('is idempotent: migrate(migrate(x)) deep-equals migrate(x)', () => {
    const damaged = (mut: (s: any) => void) => { const s: any = clone(twoIslandState('word')); mut(s); return s; };
    const inputs: unknown[] = [
      loadFixture(),
      twoIslandState('word'),
      twoIslandState('math'),
      damaged((s) => { s.parked.math.world = null; }),
      damaged((s) => { s.timers = { fact: { factor: 7, ratios: [1, NaN], timeoutsInRow: -1 }, x: 1 }; }),
      damaged((s) => { s.biomes = 'x'; s.night = 5; s.parked.math.explore = []; }),
      damaged((s) => { delete s.createdAt; delete s.heartPoints; delete s.parked; }),
      damaged((s) => { s.parked.word = clone(s.parked.math); }),
      { version: 1, hearts: 2 },
      { xp: 4 },
    ];
    for (const raw of inputs) {
      const once = migrate(clone(raw));
      expect(migrate(clone(once))).toEqual(once);
      expect(validateState(once)).toBe(true);
    }
  });

  it('does not alias or mutate its input', () => {
    const s: any = clone(twoIslandState('word'));
    s.parked.math.biomes = { unlocked: ['meadow'], current: 'meadow', bossesBeaten: [] };
    s.timers.fact = { factor: 99, ratios: [1, 2], timeoutsInRow: 0 };
    const snapshot = clone(s);
    const out = migrate(s);
    expect(s).toEqual(snapshot);
    out.parked.math!.night.mobs.push('zzz');
    out.timers.fact!.ratios.push(5);
    expect(s).toEqual(snapshot);
  });
});

// ───────────────────────── property: random damage to the v1 fixture ─────────────────────────

const MUTATIONS: ((r: () => number) => unknown)[] = [
  () => undefined,        // delete
  () => null,
  () => 'garbage',
  () => -1,
  () => 1e12,
  () => NaN,
  () => Infinity,
  () => 0.5,
  () => true,
  () => [],
  () => ({}),
  () => ({ junk: [1, 2, 3] }),
  () => [null, 'x', 7],
];

/** Apply one random mutation somewhere in `root`; returns the top-level key it touched. */
function mutateOnce(root: any, r: () => number): string {
  const topKeys = Object.keys(root).filter((k) => k !== 'version');
  const top = topKeys[Math.floor(r() * topKeys.length)]!;
  let parent = root;
  let key: string = top;
  for (let depth = 0; depth < 4; depth++) {
    const child = parent[key];
    const isContainer = typeof child === 'object' && child !== null;
    const ks = isContainer ? Object.keys(child) : [];
    if (!isContainer || ks.length === 0 || r() < 0.35) break;
    parent = child;
    key = ks[Math.floor(r() * ks.length)]!;
  }
  const value = MUTATIONS[Math.floor(r() * MUTATIONS.length)]!(r);
  if (typeof parent[key] === 'string' && r() < 0.3 && typeof value !== 'undefined') {
    parent[key] = (parent[key] as string).slice(0, Math.floor(r() * (parent[key] as string).length)); // truncate
  } else if (value === undefined) {
    if (Array.isArray(parent)) parent.splice(Number(key), 1); else delete parent[key];
  } else {
    parent[key] = value;
  }
  return top;
}

/** An independent progress-entry oracle (does not call the code under test). */
function isValidProgress(v: any): boolean {
  const int = (x: unknown, lo: number, hi: number) => typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
  const nn = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
  return typeof v === 'object' && v !== null && !Array.isArray(v)
    && int(v.level, 0, 20) && int(v.box, 0, 5) && typeof v.due === 'number' && Number.isFinite(v.due)
    && nn(v.streak) && nn(v.seen) && nn(v.correct) && nn(v.wrong)
    && typeof v.lastSeen === 'number' && Number.isFinite(v.lastSeen);
}

describe('property: random damage to the real v1 save', () => {
  const base = loadFixture();

  it('500 mutations: migrate never throws, always validates, keeps valid progress and untouched sections, is idempotent', () => {
    const r = rng(20261221);
    let sawUntouchedCompare = 0;
    for (let i = 0; i < 500; i++) {
      const m: any = clone(base);
      const touched = new Set<string>();
      const n = 1 + Math.floor(r() * 3);
      for (let j = 0; j < n; j++) touched.add(mutateOnce(m, r));
      const snapshot = clone(m);

      let out!: SaveState;
      try {
        out = migrate(m);
      } catch (e) {
        throw new Error(`mutation #${i} threw ${(e as Error).message}\n${JSON.stringify(snapshot).slice(0, 400)}`);
      }
      expect(m).toEqual(snapshot); // input untouched
      expect(validateState(out), `#${i}`).toBe(true);
      expect(out.currentIsland).toBe('word');
      expect(out.parked).toEqual({});

      // no valid progress entry is ever lost or changed
      if (typeof snapshot.progress === 'object' && snapshot.progress !== null && !Array.isArray(snapshot.progress)) {
        for (const [id, p] of Object.entries(snapshot.progress)) {
          if (isValidProgress(p)) expect(out.progress[id], `#${i} ${id}`).toEqual(p);
        }
      }

      // sections the mutation did not touch come out exactly as in v1
      for (const k of V1_VERBATIM) {
        if (touched.has(k)) continue;
        expect(out[k], `#${i} untouched ${k}`).toEqual(base[k]);
        sawUntouchedCompare++;
      }
      if (!touched.has('night')) expect(out.night).toEqual({ ...base.night, fast: [] });
      if (!touched.has('settings')) expect(out.settings).toEqual({ ...base.settings, timers: true });
      if (!touched.has('stats')) expect(out.heartPoints).toBe(6);

      expect(migrate(clone(out)), `#${i} idempotent`).toEqual(out);
    }
    expect(sawUntouchedCompare).toBeGreaterThan(5000);
  });

  it('60 mutations through loadState: never rejects, repaired state is valid, backup-v1 holds the damaged v1 record, main is untouched', async () => {
    const r = rng(777);
    for (let i = 0; i < 60; i++) {
      const db = await freshDb();
      const m: any = clone(base);
      const n = 1 + Math.floor(r() * 3);
      for (let j = 0; j < n; j++) mutateOnce(m, r);
      await putMain(db, m);
      const s = await loadState(db);
      expect(validateState(s), `#${i}`).toBe(true);
      expect(await rawGet(db, 'state', BACKUP_V1_KEY), `#${i}`).toEqual(m);
      expect(await rawGet(db, 'state', 'main'), `#${i}`).toEqual(m);
      db.close();
    }
  });
});

// ───────────────────────── backup import / export ─────────────────────────

const b64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes));
const backupFile = (state: unknown, audio: Record<string, string> = {}, extra: Record<string, unknown> = {}) =>
  new Blob([JSON.stringify({ app: 'h-gram', v: 1, state, audio, ...extra })]);

describe('backup: v1 and v2 states', () => {
  it('export writes a v2 state', async () => {
    const db = await freshDb();
    const s = twoIslandState('word');
    const json = JSON.parse(await (await exportBackup(db, s)).text());
    expect(json.app).toBe('h-gram');
    expect(json.state.version).toBe(3);
    expect(json.state).toEqual(s);
    expect(Object.keys(json.state.parked)).toEqual(['math']);
  });

  it('imports a v1 backup of the real save, upgrading it losslessly', async () => {
    const db = await freshDb();
    const v1 = loadFixture();
    const restored = await importBackup(db, backupFile(v1, { 'rec-l1-0': b64([1, 2, 3]) }));
    expect(validateState(restored)).toBe(true);
    expect(restored).toEqual(upgradeV1(v1));
    expect(restored.heartPoints).toBe(6);
    expect(restored.world.blocks).toBe(v1.world.blocks);
    expect(await rawGet(db, 'state', 'main')).toEqual(restored);
    expect(await loadState(db)).toEqual(restored);
    expect(await corruptKeys(db)).toEqual([]);
    expect(Array.from(new Uint8Array(await (await getAudio(db, 'rec-l1-0'))!.arrayBuffer()))).toEqual([1, 2, 3]);
  });

  it('imports a v2 backup of a two-island save as is', async () => {
    for (const cur of ['word', 'math'] as const) {
      const db = await freshDb();
      const s = twoIslandState(cur);
      const restored = await importBackup(db, backupFile(s));
      expect(restored).toEqual(s);
      expect(await loadState(db)).toEqual(s);
    }
  });

  it('export -> wipe -> import round trip of a two-island save, with recordings', async () => {
    const db = await freshDb();
    const s = twoIslandState('math');
    await saveState(db, s);
    await putAudio(db, 'rec-l1-0', new Blob([new Uint8Array([9, 8, 7])], { type: 'audio/webm' }));
    const file = await exportBackup(db, s);

    const db2 = await freshDb();
    const restored = await importBackup(db2, file);
    expect(restored).toEqual(s);
    expect(restored.currentIsland).toBe('math');
    expect(restored.parked.word!.night.mobs).toEqual(s.parked.word!.night.mobs);
    expect(await loadState(db2)).toEqual(s);
    const rec = await getAudio(db2, 'rec-l1-0');
    expect(Array.from(new Uint8Array(await rec!.arrayBuffer()))).toEqual([9, 8, 7]);
    expect(rec!.type).toBe('audio/webm');
  });

  it('a v1 backup that lacks events/explore imports through the same healthy path', async () => {
    const db = await freshDb();
    const v1 = loadFixture();
    delete v1.events;
    delete v1.explore;
    const restored = await importBackup(db, backupFile(v1));
    expect(restored.events).toEqual(defaultEvents());
    expect(restored.explore).toEqual(defaultExplore());
    expect(restored.heartPoints).toBe(6);
  });

  it('a damaged v1 backup is repaired (lenient), keeping what is valid', async () => {
    const db = await freshDb();
    const v1 = loadFixture();
    v1.hearts = 40;
    v1.progress['w-sefer'] = 'x';
    const restored = await importBackup(db, backupFile(v1));
    expect(validateState(restored)).toBe(true);
    expect(restored.hearts).toBe(5);
    expect(restored.parentLists).toEqual(v1.parentLists);
  });

  it('a damaged parked island inside a v2 backup is dropped, the rest imports', async () => {
    const db = await freshDb();
    const s: any = clone(twoIslandState('word'));
    s.parked.math.world = 12;
    const restored = await importBackup(db, backupFile(s));
    expect(restored.parked).toEqual({});
    expect(restored.progress['m-add.1']).toEqual(s.progress['m-add.1']);
  });

  it('a state from a newer app (version 4) or garbage is rejected as bad-state, and the database is untouched', async () => {
    const db = await freshDb();
    const s = twoIslandState('word');
    await saveState(db, s);
    for (const state of [{ ...s, version: 4 }, { nope: true }, null, 'x', []]) {
      await expect(importBackup(db, backupFile(state))).rejects.toMatchObject({ name: 'BackupError', code: 'bad-state' });
    }
    expect(await keysOf(db)).toEqual(['main']);
    expect(await loadState(db)).toEqual(s);
    expect(BackupError).toBeDefined();
  });

  it('importing over a v1 save keeps it as pre-import-<ts> and as backup-v1 (once)', async () => {
    const db = await freshDb();
    const v1 = loadFixture();
    await putMain(db, v1);
    await importBackup(db, backupFile(twoIslandState('word')));
    const keys = await keysOf(db);
    const pre = keys.find((k) => k.startsWith('pre-import-'))!;
    expect(pre).toBeDefined();
    expect(await rawGet(db, 'state', pre)).toEqual(v1);
    expect(await rawGet(db, 'state', BACKUP_V1_KEY)).toEqual(v1);

    // a second import over the (now v2) main must not touch backup-v1
    await importBackup(db, backupFile(defaultSaveState(5)));
    expect(await rawGet(db, 'state', BACKUP_V1_KEY)).toEqual(v1);
  });

  it('importing over a v1 save never replaces an existing backup-v1', async () => {
    const db = await freshDb();
    const first = loadFixture();
    await putMain(db, first);
    await loadState(db); // writes backup-v1 = first
    const second = loadFixture();
    second.xp = 12345;
    await putMain(db, second);
    await importBackup(db, backupFile(defaultSaveState(5)));
    expect(await rawGet(db, 'state', BACKUP_V1_KEY)).toEqual(first);
  });

  it('importing over a v2 save writes no backup-v1', async () => {
    const db = await freshDb();
    await saveState(db, twoIslandState('word'));
    await importBackup(db, backupFile(defaultSaveState(5)));
    expect(await rawGet(db, 'state', BACKUP_V1_KEY)).toBeUndefined();
  });
});

// ───────────────────────── backup-v1 failure: the first v2 write waits ─────────────────────────

/** A db whose writes of `backup-v1` fail (storage nearly full) while `flaky.on` is true; everything else passes through. */
function flakyBackupDb(real: IDBDatabase, flaky: { on: boolean }): IDBDatabase {
  const wrapStore = (store: IDBObjectStore, tx: IDBTransaction) => new Proxy(store, {
    get(target, prop) {
      if (prop === 'put') {
        return (value: unknown, key?: IDBValidKey) => {
          if (flaky.on && key === BACKUP_V1_KEY) {
            try { tx.abort(); } catch { /* already done */ }
            throw new DOMException('quota', 'QuotaExceededError');
          }
          return target.put(value, key);
        };
      }
      const v = Reflect.get(target, prop, target);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
  const wrapTx = (tx: IDBTransaction) => new Proxy(tx, {
    get(target, prop) {
      if (prop === 'objectStore') return (name: string) => wrapStore(target.objectStore(name), target);
      const v = Reflect.get(target, prop, target);
      if (typeof v === 'function') return v.bind(target);
      return v;
    },
    set(target, prop, value) { (target as any)[prop] = value; return true; },
  });
  return new Proxy(real, {
    get(target, prop) {
      if (prop === 'transaction') return (...a: [any, any?]) => wrapTx(target.transaction(...a));
      const v = Reflect.get(target, prop, target);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}

describe('backup-v1 could not be written: the first v2 write is delayed, never destructive', () => {
  it('loadState still resolves the upgraded state, reports the pending backup, and leaves main as v1', async () => {
    const real = await freshDb();
    const flaky = { on: true };
    const db = flakyBackupDb(real, flaky);
    const v1 = loadFixture();
    await putMain(real, v1);
    const loaded = await loadState(db);
    expect(loaded).not.toBeNull();
    expect(validateState(loaded)).toBe(true);
    expect(loaded!.stats.totalCorrect).toBe(23);
    expect(hasPendingBackupV1(db)).toBe(true);
    expect(await keysOf(real)).toEqual(['main']);
    expect(await rawGet(real, 'state', 'main')).toEqual(v1);
  });

  it('saveState refuses to replace the v1 record while the backup cannot be written (SaveBackupError)', async () => {
    const real = await freshDb();
    const flaky = { on: true };
    const db = flakyBackupDb(real, flaky);
    const v1 = loadFixture();
    await putMain(real, v1);
    const s = (await loadState(db))!;
    s.xp += 5;
    const err = await saveState(db, s).catch((e) => e);
    expect(err).toBeInstanceOf(SaveBackupError);
    expect(err.name).toBe('SaveBackupError');
    expect(err.cause).toBeDefined();
    expect(await rawGet(real, 'state', 'main')).toEqual(v1);
    expect(await rawGet(real, 'state', BACKUP_V1_KEY)).toBeUndefined();
    expect(hasPendingBackupV1(db)).toBe(true);
    // and again: still refused, still intact
    await expect(saveState(db, s)).rejects.toBeInstanceOf(SaveBackupError);
    expect(await rawGet(real, 'state', 'main')).toEqual(v1);
  });

  it('once the backup can be written, the next save writes backup-v1 and v2 main together, and clears the flag', async () => {
    const real = await freshDb();
    const flaky = { on: true };
    const db = flakyBackupDb(real, flaky);
    const v1 = loadFixture();
    await putMain(real, v1);
    const s = (await loadState(db))!;
    s.xp += 5;
    await expect(saveState(db, s)).rejects.toBeInstanceOf(SaveBackupError);
    flaky.on = false;
    await saveState(db, s);
    expect(await rawGet(real, 'state', BACKUP_V1_KEY)).toEqual(v1);
    expect(await rawGet(real, 'state', 'main')).toEqual(s);
    expect(hasPendingBackupV1(db)).toBe(false);
    // a further save is a plain write
    flaky.on = true;
    s.xp += 1;
    await saveState(db, s);
    expect(await rawGet(real, 'state', 'main')).toEqual(s);
    expect(await rawGet(real, 'state', BACKUP_V1_KEY)).toEqual(v1);
  });

  it('a damaged v1 record: the corrupt copy is kept, the backup is pending, main stays untouched', async () => {
    const real = await freshDb();
    const db = flakyBackupDb(real, { on: true });
    const v1 = loadFixture();
    v1.hearts = 'lots';
    await putMain(real, v1);
    const loaded = (await loadState(db))!;
    expect(validateState(loaded)).toBe(true);
    expect(hasPendingBackupV1(db)).toBe(true);
    expect((await corruptKeys(real)).length).toBe(1);
    await expect(saveState(db, loaded)).rejects.toBeInstanceOf(SaveBackupError);
    expect(await rawGet(real, 'state', 'main')).toEqual(v1);
  });

  it('a backup-v1 that appeared meanwhile (another tab) is never overwritten; the save goes through', async () => {
    const real = await freshDb();
    const flaky = { on: true };
    const db = flakyBackupDb(real, flaky);
    await putMain(real, loadFixture());
    const s = (await loadState(db))!;
    const theirs = { version: 1, theirs: true };
    await rawPut(real, 'state', BACKUP_V1_KEY, theirs);
    await saveState(db, s);
    expect(await rawGet(real, 'state', BACKUP_V1_KEY)).toEqual(theirs);
    expect(await rawGet(real, 'state', 'main')).toEqual(s);
    expect(hasPendingBackupV1(db)).toBe(false);
  });

  it('main was already replaced by a v2 save (another tab): nothing to back up, the save goes through', async () => {
    const real = await freshDb();
    const db = flakyBackupDb(real, { on: true });
    await putMain(real, loadFixture());
    const s = (await loadState(db))!;
    const other = twoIslandState('word');
    await putMain(real, other);
    await saveState(db, s);
    expect(await rawGet(real, 'state', 'main')).toEqual(s);
    expect(await rawGet(real, 'state', BACKUP_V1_KEY)).toBeUndefined();
    expect(hasPendingBackupV1(db)).toBe(false);
  });

  it('a healthy backup path leaves nothing pending, and a v2 load or an empty db never sets the flag', async () => {
    const real = await freshDb();
    const db = flakyBackupDb(real, { on: true }); // backup writes would fail, but none is due
    expect(await loadState(db)).toBeNull();
    expect(hasPendingBackupV1(db)).toBe(false);
    await saveState(db, twoIslandState('word'));
    await loadState(db);
    expect(hasPendingBackupV1(db)).toBe(false);
    const real2 = await freshDb();
    await putMain(real2, loadFixture());
    await loadState(real2);
    expect(hasPendingBackupV1(real2)).toBe(false);
    expect(await rawGet(real2, 'state', BACKUP_V1_KEY)).toEqual(loadFixture());
  });

  it('a pending flag on one db does not affect another db', async () => {
    const real = await freshDb();
    const db = flakyBackupDb(real, { on: true });
    await putMain(real, loadFixture());
    await loadState(db);
    expect(hasPendingBackupV1(db)).toBe(true);
    expect(hasPendingBackupV1(await freshDb('live'))).toBe(false);
  });

  it('a failing load retried later (a reload) with a healthy store writes the backup', async () => {
    const real = await freshDb();
    const flaky = { on: true };
    const db = flakyBackupDb(real, flaky);
    const v1 = loadFixture();
    await putMain(real, v1);
    await loadState(db);
    expect(await rawGet(real, 'state', BACKUP_V1_KEY)).toBeUndefined();
    flaky.on = false;
    await loadState(db); // main is still v1: the backup is attempted again
    expect(await rawGet(real, 'state', BACKUP_V1_KEY)).toEqual(v1);
    expect(hasPendingBackupV1(db)).toBe(false);
  });
});

// ───────────────────────── defaults ─────────────────────────

describe('defaults', () => {
  it('the default state is a valid, empty v3 word-island save with fresh nested objects each call', () => {
    const a = defaultSaveState(NOW);
    const b = defaultSaveState(NOW);
    expect(validateState(a)).toBe(true);
    expect(a).toMatchObject({ version: 3, currentIsland: 'word', parked: {}, orderDay: null, heartPoints: 0, timers: {} });
    expect(a.night.fast).toEqual([]);
    expect(a.settings.timers).toBe(true);
    a.parked.math = undefined;
    a.timers.fact = { factor: 3, ratios: [], timeoutsInRow: 0 };
    a.night.mobs.push('x');
    expect(b.parked).toEqual({});
    expect(b.timers).toEqual({});
    expect(b.night.mobs).toEqual([]);
  });
});
