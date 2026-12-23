/**
 * Save v3 (math phase 2 + the citadel, ADR-0055; plan 2026-12-23 §A.5): validation of the three new sections,
 * lossless v2 -> v3 migration, the one-time backup-v2 copy, refusal of newer versions, lenient repair.
 * The v2 record is built from the realistic v1 fixture: two islands (the math island parked with a night,
 * drops and an order day), math and word progress, fuse adaptation, heart points.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { freshDb, rawGet, rawKeys, rawPut } from './helpers';
import {
  BACKUP_V1_KEY, BACKUP_V2_KEY, SAVE_VERSION, backupKeyFor, hasPendingBackup, loadState, migrate, restoreState, saveState,
  upgradeV1, upgradeV2, validateState, validateStateV2,
} from '../../../src/data/save';
import { exportBackup, importBackup } from '../../../src/data/backup';
import {
  defaultCitadel, defaultExplore, defaultMathGates, defaultSaveState, defaultTable, MATH_BIOME_IDS,
} from '../../../src/data/defaults';
import { SaveCorruptError } from '../../../src/data/errors';
import { createCitadelState, createInitialState, createMathGatesState, createTableState } from '../../../src/core/state';
import { switchIsland } from '../../../src/core/islands';
import type { SaveState, SaveStateV2, WorldSave } from '../../../src/core/types';

const FIXTURE_URL = new URL('./fixtures/v1-save.json', import.meta.url);
const loadV1 = (): any => JSON.parse(readFileSync(FIXTURE_URL, 'utf8'));
const clone = <T>(x: T): T => structuredClone(x);
const NOW = 1_766_300_000_000;

function mathWorld(): WorldSave {
  const n = 32 * 16 * 32;
  let bin = '';
  for (let i = 0; i < n; i++) bin += String.fromCharCode(i % 7 === 0 ? 37 : 0);
  return { size: [32, 16, 32], blocks: btoa(bin), avatar: { x: 10, z: 12 } };
}

/** A realistic v2 record: the shape the phase-1 app wrote (no table / citadel / mathGates, version 2). */
function v2Record(current: 'word' | 'math' = 'word'): SaveStateV2 {
  const s: any = upgradeV1(loadV1());
  switchIsland(s, 'math', mathWorld);
  s.biomes = { unlocked: ['quarry', 'canyon', 'valley', 'towers', 'wells'], current: 'wells', bossesBeaten: ['quarry', 'canyon', 'valley'] };
  s.night = { active: true, mobs: ['m-add.1', 'f-3x7'], lastNightDay: '2026-12-20', pendingMisses: ['m-sub.1'], fast: ['f-3x7'] };
  s.explore = { ...defaultExplore(), drops: [{ id: 1, item: 'number-stone', count: 3, x: 5, y: 3, z: 6 }], nextId: 2, miningRoundsDone: 9 };
  s.orderDay = '2026-12-20';
  s.progress['m-add.1'] = { level: 3, box: 2, due: NOW, streak: 2, seen: 5, correct: 4, wrong: 1, lastSeen: NOW };
  s.progress['f-3x7'] = { level: 2, box: 4, due: NOW + 5, streak: 1, seen: 9, correct: 8, wrong: 1, lastSeen: NOW };
  s.progress['f-10x6'] = { level: 1, box: 0, due: NOW, streak: 1, seen: 1, correct: 1, wrong: 0, lastSeen: NOW };
  s.timers = { 'vertical-add': { factor: 2.1, ratios: [0.8, 1.1, 0.9], timeoutsInRow: 0 } };
  s.heartPoints = 7;
  if (current === 'word') switchIsland(s, 'word', () => { throw new Error('word island must be unparked'); });
  delete s.table;
  delete s.citadel;
  delete s.mathGates;
  s.version = 2;
  return s as SaveStateV2;
}

const putMain = (db: IDBDatabase, v: unknown) => rawPut(db, 'state', 'main', v);
const keysOf = async (db: IDBDatabase) => (await rawKeys(db, 'state')).map(String);

function v3State(): SaveState {
  return upgradeV2(v2Record());
}

// ───────────────────────── defaults ─────────────────────────

describe('v3 defaults', () => {
  it('core and data defaults agree, and fresh objects come back each call', () => {
    expect(createTableState()).toEqual(defaultTable());
    expect(createCitadelState()).toEqual(defaultCitadel());
    expect(createMathGatesState()).toEqual(defaultMathGates());
    expect(defaultTable()).not.toBe(defaultTable());
    expect(defaultCitadel().opened).not.toBe(defaultCitadel().opened);
  });

  it('a new game and the data default are valid v3 saves', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(validateState(defaultSaveState(NOW))).toBe(true);
    expect(validateState(createInitialState(NOW, mathWorld()))).toBe(true);
    expect(createInitialState(NOW, mathWorld()).version).toBe(3);
  });

  it('the math island may hold the four phase-2 biomes', () => {
    expect(MATH_BIOME_IDS).toEqual(['quarry', 'canyon', 'valley', 'towers', 'wells', 'falls', 'farm', 'temple', 'village']);
  });
});

// ───────────────────────── upgradeV2 / validateStateV2 ─────────────────────────

describe('upgradeV2', () => {
  it('is pure, adds exactly the three sections at their defaults, and keeps every v2 field verbatim', () => {
    const v2 = v2Record();
    const before = clone(v2);
    const v3 = upgradeV2(v2);
    expect(v2).toEqual(before);
    expect(v3.version).toBe(3);
    expect(v3.table).toEqual(defaultTable());
    expect(v3.citadel).toEqual(defaultCitadel());
    expect(v3.mathGates).toEqual(defaultMathGates());
    const { version: _a, table: _t, citadel: _c, mathGates: _g, ...rest } = v3;
    const { version: _b, ...restV2 } = v2;
    expect(rest).toEqual(restV2);
    expect(Object.keys(v3).sort()).toEqual([...Object.keys(v2), 'table', 'citadel', 'mathGates'].sort());
    expect(validateState(v3)).toBe(true);
  });

  it('validateStateV2 accepts a healthy v2 record on either island and rejects v1, v3 and junk', () => {
    expect(validateStateV2(v2Record('word'))).toBe(true);
    expect(validateStateV2(v2Record('math'))).toBe(true);
    expect(validateStateV2(loadV1())).toBe(false);
    expect(validateStateV2(v3State())).toBe(false);
    for (const junk of [null, 'x', 3, [], {}, { version: 2 }]) expect(validateStateV2(junk)).toBe(false);
  });

  it('a damaged v2 record is not "healthy" (it goes through migrate)', () => {
    const v2: any = v2Record();
    v2.hearts = 9;
    expect(validateStateV2(v2)).toBe(false);
  });

  it('upgradeV1 lands on v3 directly', () => {
    const s = upgradeV1(loadV1());
    expect(s.version).toBe(3);
    expect(validateState(s)).toBe(true);
    expect(s.table).toEqual(defaultTable());
  });
});

// ───────────────────────── restoreState ─────────────────────────

describe('restoreState', () => {
  it('v3 as is; v2 upgraded, not corruption; v1 upgraded, not corruption', () => {
    const v3 = v3State();
    expect(restoreState(v3)).toEqual({ state: v3, fromV1: false, fromV2: false, repaired: false });
    const r2 = restoreState(v2Record());
    expect(r2).toMatchObject({ fromV1: false, fromV2: true, repaired: false });
    expect(r2.state.version).toBe(3);
    const r1 = restoreState(loadV1());
    expect(r1).toMatchObject({ fromV1: true, fromV2: false, repaired: false });
  });

  it('a damaged v2 record is repaired and still flagged as v2 (backup-v2 is due)', () => {
    const v2: any = v2Record();
    v2.hearts = 99;
    const r = restoreState(v2);
    expect(r).toMatchObject({ fromV2: true, repaired: true });
    expect(r.state.hearts).toBe(5);
    expect(r.state.progress['f-3x7']).toEqual(v2.progress['f-3x7']);
  });

  it('backupKeyFor maps only versions 1 and 2', () => {
    expect(backupKeyFor({ version: 1 })).toBe(BACKUP_V1_KEY);
    expect(backupKeyFor({ version: 2 })).toBe(BACKUP_V2_KEY);
    for (const r of [{ version: 3 }, { version: 4 }, {}, null, 'x']) expect(backupKeyFor(r)).toBeNull();
  });
});

// ───────────────────────── loadState / saveState on IndexedDB ─────────────────────────

describe('loadState: a real v2 save', () => {
  it('loads as v3 with every v2 field deep-equal, keeps backup-v2 once, no corrupt copy, main untouched', async () => {
    const db = await freshDb();
    const v2 = v2Record();
    await putMain(db, v2);
    const s = (await loadState(db))!;
    expect(s.version).toBe(3);
    expect(s.parked.math).toEqual(v2.parked.math);
    expect(s.progress).toEqual(v2.progress);
    expect(s.world).toEqual(v2.world);
    expect(s.timers).toEqual(v2.timers);
    expect(s.heartPoints).toBe(7);
    expect(await rawGet(db, 'state', BACKUP_V2_KEY)).toEqual(v2);
    expect(await rawGet(db, 'state', 'main')).toEqual(v2);
    expect((await keysOf(db)).filter((k) => k.startsWith('corrupt-'))).toEqual([]);
    expect(hasPendingBackup(db)).toBe(false);
  });

  it('the first v3 write replaces main and leaves backup-v2 as the exact v2 record; later loads never overwrite it', async () => {
    const db = await freshDb();
    const v2 = v2Record('math');
    await putMain(db, v2);
    const s = (await loadState(db))!;
    s.table.rowsCrafted = [1, 2];
    await saveState(db, s);
    expect(await rawGet(db, 'state', 'main')).toEqual(s);
    // a second, different v2 record (e.g. an older tab wrote one) must not replace the first copy
    const other: any = v2Record('word');
    other.xp = 12345;
    await putMain(db, other);
    await loadState(db);
    expect(await rawGet(db, 'state', BACKUP_V2_KEY)).toEqual(v2);
  });

  it('a v3 save loads as is and writes no backup', async () => {
    const db = await freshDb();
    const s = v3State();
    await saveState(db, s);
    expect(await loadState(db)).toEqual(s);
    expect(await keysOf(db)).toEqual(['main']);
  });

  it('a newer save (version 4) is refused and never overwritten', async () => {
    const db = await freshDb();
    const v4 = { ...v3State(), version: 4, brandNew: true };
    await putMain(db, v4);
    await expect(loadState(db)).rejects.toBeInstanceOf(SaveCorruptError);
    expect(await rawGet(db, 'state', 'main')).toEqual(v4);
    expect(await rawGet(db, 'state', BACKUP_V2_KEY)).toBeUndefined();
  });

  it('a v1 save still gets backup-v1 (and no backup-v2)', async () => {
    const db = await freshDb();
    const v1 = loadV1();
    await putMain(db, v1);
    const s = (await loadState(db))!;
    expect(s.version).toBe(3);
    expect(await rawGet(db, 'state', BACKUP_V1_KEY)).toEqual(v1);
    expect(await rawGet(db, 'state', BACKUP_V2_KEY)).toBeUndefined();
  });
});

// ───────────────────────── validateState: the v3 sections ─────────────────────────

describe('validateState v3 sections', () => {
  const bad = (mut: (s: any) => void) => { const s: any = v3State(); mut(s); return validateState(s); };

  it('accepts realistic filled sections', () => {
    expect(bad((s) => {
      s.table = { bestTier: { 'f-3x7': 4, 'f-10x10': 2 }, shownTier: { 'f-3x7': 3 }, rowsCrafted: [1, 2, 5], foundationGiven: true,
        complete: false, rowFails: { 7: 1 }, rideDay: '2026-12-23', ridesToday: 2 };
      s.citadel = { keys: 3, opened: ['bridge', 'duel'], stars: { bridge: [3, 2, 0] }, emeraldPaid: { bridge: ['stone'] },
        recent: { bridge: [3, 2, 2] }, dailyFree: { duel: '2026-12-23' }, arenaBest: 340, seals: { 'w-kelev': ['bridge', 'duel'] },
        scrollsWon: ['sc-1'], families: ['f-ktv'] };
      s.mathGates = { jump: { towers: { day: '2026-12-23', failedAtRound: 4 }, farm: { day: '2026-12-22', failedAtRound: null } },
        rematchWon: ['valley'], awakened: ['towers'] };
    })).toBe(true);
  });

  it('rejects a missing or damaged section', () => {
    expect(bad((s) => { delete s.table; })).toBe(false);
    expect(bad((s) => { delete s.citadel; })).toBe(false);
    expect(bad((s) => { delete s.mathGates; })).toBe(false);
    expect(bad((s) => { s.table.bestTier['f-3x7'] = 5; })).toBe(false);
    expect(bad((s) => { s.table.bestTier['f-1x7'] = 2; })).toBe(false);   // row 1 is the foundation, not a fact
    expect(bad((s) => { s.table.bestTier['m-add.1'] = 2; })).toBe(false);
    expect(bad((s) => { s.table.rowsCrafted = [2, 2]; })).toBe(false);
    expect(bad((s) => { s.table.rowsCrafted = [11]; })).toBe(false);
    expect(bad((s) => { s.table.rowFails = { 3: 3 }; })).toBe(false);
    expect(bad((s) => { s.citadel.keys = 4; })).toBe(false);
    expect(bad((s) => { s.citadel.opened = ['tower']; })).toBe(false);
    expect(bad((s) => { s.citadel.stars = { bridge: [4, 0, 0] }; })).toBe(false);
    expect(bad((s) => { s.citadel.stars = { bridge: [1, 0] }; })).toBe(false);
    expect(bad((s) => { s.citadel.recent = { duel: [1, 2, 3, 3] }; })).toBe(false);
    expect(bad((s) => { s.citadel.emeraldPaid = { duel: ['gold'] }; })).toBe(false);
    expect(bad((s) => { s.citadel.seals = { 'w-a': ['bridge', 'bridge'] }; })).toBe(false);
    expect(bad((s) => { s.mathGates.jump = { meadow: { day: 'x', failedAtRound: null } }; })).toBe(false);
    expect(bad((s) => { s.mathGates.awakened = ['towers', 'towers']; })).toBe(false);
  });

  it('a phase-2 biome is valid on the math island and damage on the word island', () => {
    const s: any = upgradeV2(v2Record('math'));
    s.biomes.unlocked.push('farm');
    expect(validateState(s)).toBe(true);
    const w: any = v3State();
    w.biomes.unlocked.push('farm');
    expect(validateState(w)).toBe(false);
  });
});

// ───────────────────────── migrate: lenient repair of v3 ─────────────────────────

describe('migrate v3', () => {
  it('keeps the valid entries of a damaged section and drops only the bad ones', () => {
    const s: any = v3State();
    s.table.bestTier = { 'f-3x7': 4, 'f-2x2': 9, bogus: 2, 'f-10x10': 2.4 };
    s.table.rowsCrafted = [5, 2, 2, 42, 'x'];
    s.citadel.keys = 17;
    s.citadel.opened = ['duel', 'duel', 'nope'];
    s.citadel.stars = { bridge: [3, 9, -1], fake: [1, 1, 1] };
    s.citadel.recent = { bridge: [1, 2, 3, 3, 0] };
    s.mathGates = { jump: { towers: { day: '2026-12-23', failedAtRound: -3 }, meadow: { day: 'x' } }, rematchWon: 'x', awakened: ['farm', 'farm'] };
    const m = migrate(s);
    expect(validateState(m)).toBe(true);
    expect(m.table.bestTier).toEqual({ 'f-3x7': 4, 'f-2x2': 4, 'f-10x10': 2 });
    expect(m.table.rowsCrafted).toEqual([2, 5]);
    expect(m.citadel.keys).toBe(3);
    expect(m.citadel.opened).toEqual(['duel']);
    expect(m.citadel.stars).toEqual({ bridge: [3, 3, 0] });
    expect(m.citadel.recent.bridge).toEqual([3, 3, 0]);
    expect(m.mathGates).toEqual({ jump: { towers: { day: '2026-12-23', failedAtRound: null } }, rematchWon: [], awakened: ['farm'] });
  });

  it('a v3 record without its sections gets the defaults; a v2 record ignores stray v3 sections', () => {
    const s: any = v3State();
    delete s.table; delete s.citadel; delete s.mathGates;
    const m = migrate(s);
    expect(m.table).toEqual(defaultTable());
    const v2: any = v2Record();
    v2.table = { rowsCrafted: [3] };
    expect(migrate(v2).table).toEqual(defaultTable());
  });

  it('is idempotent and never loses valid progress (property over 300 random section mutations)', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const junk = () => [null, 'x', -1, 99, [], {}, [1, 'a'], { a: 1 }, true][Math.floor(rnd() * 9)];
    for (let i = 0; i < 300; i++) {
      const s: any = v3State();
      for (const sec of ['table', 'citadel', 'mathGates'] as const) {
        const keys = Object.keys(s[sec]);
        if (rnd() < 0.3) s[sec] = junk();
        else s[sec][keys[Math.floor(rnd() * keys.length)]!] = junk();
      }
      const m = migrate(clone(s));
      expect(validateState(m), `run ${i}`).toBe(true);
      expect(migrate(clone(m))).toEqual(m);
      expect(m.progress).toEqual(s.progress);
      expect(m.parked).toEqual(s.parked);
    }
  });

  it('refuses version 4 and anything unknown', () => {
    for (const version of [4, 5, '3', null]) {
      const s: any = v3State();
      s.version = version;
      expect(() => migrate(s), String(version)).toThrow(SaveCorruptError);
    }
  });
});

// ───────────────────────── backup files ─────────────────────────

describe('backup: v2 and v3 states', () => {
  const file = (state: unknown) => new Blob([JSON.stringify({ app: 'h-gram', v: 1, state, audio: {} })], { type: 'application/json' });

  it('a v2 backup imports as v3', async () => {
    const db = await freshDb();
    const imported = await importBackup(db, file(v2Record()));
    expect(imported.version).toBe(3);
    expect(validateState(imported)).toBe(true);
  });

  it('importing over a never-opened v2 main keeps it as backup-v2 (plus the pre-import copy)', async () => {
    const db = await freshDb();
    const old = v2Record();
    await putMain(db, old);
    await importBackup(db, file(v3State()));
    expect(await rawGet(db, 'state', BACKUP_V2_KEY)).toEqual(old);
    expect((await keysOf(db)).some((k) => k.startsWith('pre-import-'))).toBe(true);
  });

  it('export → import round-trips a v3 save with filled sections', async () => {
    const db = await freshDb();
    const s = v3State();
    s.table.rowsCrafted = [1, 2];
    s.citadel.keys = 2;
    s.mathGates.awakened = ['towers'];
    await saveState(db, s);
    const blob = await exportBackup(db, s);
    const db2 = await freshDb('preview');
    expect(await importBackup(db2, blob)).toEqual(s);
  });
});
