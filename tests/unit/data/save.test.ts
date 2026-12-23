import { describe, it, expect } from 'vitest';
import { freshDb, rawGet, rawKeys, rawPut } from './helpers';
import { loadState, saveState, migrate, validateState, hasSavedState } from '../../../src/data/save';
import { defaultSaveState, defaultExplore } from '../../../src/data/defaults';
import { SaveCorruptError, SaveReadError } from '../../../src/data/errors';
import type { SaveState } from '../../../src/core/types';

const NOW = 1_700_000_000_000;

function goodState(): SaveState {
  const s = defaultSaveState(NOW);
  s.profile = { name: 'דנה', skin: 'knight', onboarded: true };
  s.hearts = 3;
  s.xp = 42;
  s.inventory = { wood: 0, planks: 5, diamond: 2 } as SaveState['inventory'];
  s.progress['w-shulchan'] = { level: 2, box: 1, due: NOW + 1000, streak: 1, seen: 4, correct: 3, wrong: 1, lastSeen: NOW };
  s.biomes = { unlocked: ['meadow', 'forest'], current: 'forest', bossesBeaten: ['meadow'] };
  s.night = { active: true, mobs: ['w-a'], lastNightDay: '2026-12-12', pendingMisses: ['w-b'], fast: [] };
  s.achievements = { 'first-block': NOW };
  s.skins = ['classic', 'explorer'];
  s.stats.daily = [{ day: '2026-12-12', exercises: 10, correct: 8, minutes: 5 }];
  s.parentLists = [{
    id: 'l1', title: 'מילים לשבוע 3', createdAt: NOW, active: true, questDone: false,
    items: [{ id: 'p-l1-0', kind: 'word', text: 'ספר', grade: 2, biome: 'meadow', tags: ['basic'], source: 'parent', listId: 'l1' }],
  }];
  return s;
}

describe('validateState', () => {
  it('accepts the default state and a rich state', () => {
    expect(validateState(defaultSaveState(NOW))).toBe(true);
    expect(validateState(goodState())).toBe(true);
  });

  it.each([
    ['null', null],
    ['string', 'hello'],
    ['array', []],
    ['empty object', {}],
    ['number', 5],
  ])('rejects garbage: %s', (_n, v) => {
    expect(validateState(v)).toBe(false);
  });

  it('rejects wrong version and out-of-range / mistyped fields', () => {
    const bad = (mut: (s: any) => void) => {
      const s: any = structuredClone(goodState());
      mut(s);
      return validateState(s);
    };
    expect(bad((s) => { s.version = 1; })).toBe(false);
    expect(bad((s) => { s.version = 2; })).toBe(false);
    expect(bad((s) => { s.version = 4; })).toBe(false);
    expect(bad((s) => { s.hearts = 6; })).toBe(false);
    expect(bad((s) => { s.hearts = -1; })).toBe(false);
    expect(bad((s) => { s.hearts = 2.5; })).toBe(false);
    expect(bad((s) => { s.xp = NaN; })).toBe(false);
    expect(bad((s) => { s.profile.skin = 'steve'; })).toBe(false);
    expect(bad((s) => { s.profile.name = 5; })).toBe(false);
    expect(bad((s) => { s.inventory.wood = -3; })).toBe(false);
    expect(bad((s) => { s.inventory.wood = '3'; })).toBe(false);
    expect(bad((s) => { s.world.size = [32, 16]; })).toBe(false);
    expect(bad((s) => { s.world.blocks = 'AAAA'; })).toBe(false); // wrong decoded length
    expect(bad((s) => { s.world.avatar = { x: 'a', z: 1 }; })).toBe(false);
    expect(bad((s) => { s.progress['x'] = { level: 1 }; })).toBe(false);
    expect(bad((s) => { s.biomes.current = 'moon'; })).toBe(false);
    expect(bad((s) => { s.biomes.unlocked = []; })).toBe(false);
    expect(bad((s) => { s.night.mobs = [1]; })).toBe(false);
    expect(bad((s) => { s.night.lastNightDay = 5; })).toBe(false);
    expect(bad((s) => { s.skins = ['classic', 'bogus']; })).toBe(false);
    expect(bad((s) => { s.stats.daily = [{ day: 1 }]; })).toBe(false);
    expect(bad((s) => { s.settings.speechRate = 5; })).toBe(false);
    expect(bad((s) => { s.settings.voiceInput = 'yes'; })).toBe(false);
    expect(bad((s) => { s.parentLists = {}; })).toBe(false);
    expect(bad((s) => { s.parentLists[0].items[0].text = 3; })).toBe(false);
    expect(bad((s) => { delete s.settings; })).toBe(false);
  });
});

describe('migrate', () => {
  it('returns a valid state unchanged in content', () => {
    const s = goodState();
    expect(migrate(structuredClone(s))).toEqual(s);
  });

  it('fills missing fields with defaults and keeps present ones', () => {
    const m = migrate({ version: 1, createdAt: NOW, profile: { name: 'נועם', skin: 'ninja', onboarded: true }, xp: 7 });
    expect(validateState(m)).toBe(true);
    expect(m.profile.name).toBe('נועם');
    expect(m.xp).toBe(7);
    expect(m.hearts).toBe(5);
    expect(m.settings.speechRate).toBeGreaterThan(0.5);
    expect(m.biomes.unlocked).toEqual(['meadow']);
    expect(m.parentLists).toEqual([]);
  });

  it('accepts an old state with no version field', () => {
    const m = migrate({ profile: { name: 'א', skin: 'classic', onboarded: false }, hearts: 2 });
    expect(m.version).toBe(3);
    expect(m.hearts).toBe(2);
  });

  it('clamps out-of-range numbers and repairs mistyped sections', () => {
    const m = migrate({ version: 1, hearts: 99, settings: { sfxVolume: 3, musicVolume: -1, voiceInput: true, speechRate: 9 }, inventory: 'oops' });
    expect(m.hearts).toBe(5);
    expect(m.settings.sfxVolume).toBe(1);
    expect(m.settings.musicVolume).toBe(0);
    expect(m.settings.speechRate).toBeLessThanOrEqual(1.2);
    expect(m.inventory).toEqual({});
    expect(validateState(m)).toBe(true);
  });

  it('repairs a damaged progress entry and drops a non-object one', () => {
    const g = goodState();
    const m = migrate({ ...g, progress: { ...g.progress, broken: { level: 'x', seen: 3 }, junk: 'zzz' } });
    expect(m.progress['w-shulchan']).toEqual(g.progress['w-shulchan']);
    expect(m.progress['broken']).toMatchObject({ level: 0, seen: 3 });
    expect(m.progress['junk']).toBeUndefined();
    expect(validateState(m)).toBe(true);
  });

  it('throws a typed error for garbage', () => {
    for (const g of [null, undefined, 'x', 12, [], {}, { foo: 1 }, { version: 7 }]) {
      expect(() => migrate(g)).toThrow(SaveCorruptError);
    }
  });
});

describe('save / load', () => {
  it('returns null when nothing is saved', async () => {
    expect(await loadState(await freshDb())).toBeNull();
  });

  it('round-trips', async () => {
    const db = await freshDb();
    const s = goodState();
    await saveState(db, s);
    expect(await loadState(db)).toEqual(s);
  });

  it('overwrites on a second save', async () => {
    const db = await freshDb();
    const s = goodState();
    await saveState(db, s);
    s.xp = 99;
    await saveState(db, s);
    expect((await loadState(db))!.xp).toBe(99);
  });

  it('a corrupt record rejects with SaveCorruptError and keeps a copy under corrupt-<ts>', async () => {
    const db = await freshDb();
    await rawPut(db, 'state', 'main', { hello: 'world' });
    await expect(loadState(db)).rejects.toBeInstanceOf(SaveCorruptError);
    const keys = (await rawKeys(db, 'state')).map(String);
    const copy = keys.find((k) => k.startsWith('corrupt-'));
    expect(copy).toBeDefined();
    expect(await rawGet(db, 'state', copy!)).toEqual({ hello: 'world' });
    // the original is left in place too (nothing is deleted)
    expect(await rawGet(db, 'state', 'main')).toEqual({ hello: 'world' });
  });

  it('a non-object record is also corrupt', async () => {
    const db = await freshDb();
    await rawPut(db, 'state', 'main', 'garbage');
    await expect(loadState(db)).rejects.toBeInstanceOf(SaveCorruptError);
    expect((await rawKeys(db, 'state')).some((k) => String(k).startsWith('corrupt-'))).toBe(true);
  });

  it('a repairable record is migrated, and the original is kept as a copy', async () => {
    const db = await freshDb();
    const g: any = goodState();
    g.hearts = 12; // out of range
    delete g.settings;
    await rawPut(db, 'state', 'main', g);
    const loaded = await loadState(db);
    expect(loaded).not.toBeNull();
    expect(validateState(loaded)).toBe(true);
    expect(loaded!.hearts).toBe(5);
    expect(loaded!.profile.name).toBe('דנה');
    const keys = (await rawKeys(db, 'state')).map(String);
    expect(keys.some((k) => k.startsWith('corrupt-'))).toBe(true);
  });

  it('keeps at most 3 corrupt copies', async () => {
    const db = await freshDb();
    for (let i = 0; i < 6; i++) {
      await rawPut(db, 'state', 'main', { junk: i });
      await loadState(db).catch(() => undefined);
      await new Promise((r) => setTimeout(r, 2));
    }
    const copies = (await rawKeys(db, 'state')).filter((k) => String(k).startsWith('corrupt-'));
    expect(copies.length).toBe(3);
  });

  it('a failed write rejects instead of throwing synchronously and leaves the old save intact', async () => {
    const db = await freshDb();
    const s = goodState();
    await saveState(db, s);
    const unclonable: any = structuredClone(s);
    unclonable.profile.name = () => 1; // functions cannot be structured-cloned
    await expect(saveState(db, unclonable)).rejects.toBeTruthy();
    expect(await loadState(db)).toEqual(s);
  });
});

/** A db whose reads fail, to prove "unreadable" is not confused with "absent". */
function failingTxDb(real: IDBDatabase): IDBDatabase {
  return new Proxy(real, {
    get(target, prop) {
      if (prop === 'transaction') return () => { throw new DOMException('backing store', 'UnknownError'); };
      const v = Reflect.get(target, prop, target);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}

function failingRequestDb(real: IDBDatabase): IDBDatabase {
  return new Proxy(real, {
    get(target, prop) {
      if (prop === 'transaction') {
        return () => ({
          objectStore: () => ({
            get: () => {
              const req: any = { error: new DOMException('read failed', 'UnknownError') };
              setTimeout(() => req.onerror?.(), 0);
              return req;
            },
            getKey: () => {
              const req: any = { error: new DOMException('read failed', 'UnknownError') };
              setTimeout(() => req.onerror?.(), 0);
              return req;
            },
          }),
        });
      }
      const v = Reflect.get(target, prop, target);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}

describe('loadState: absent vs unreadable vs corrupt', () => {
  it('an empty database resolves null', async () => {
    await expect(loadState(await freshDb())).resolves.toBeNull();
  });

  it('a transaction that throws rejects with SaveReadError (never null)', async () => {
    const db = await freshDb();
    await saveState(db, goodState());
    const err = await loadState(failingTxDb(db)).catch((e) => e);
    expect(err).toBeInstanceOf(SaveReadError);
    expect(err.name).toBe('SaveReadError');
    expect(err.cause).toBeDefined();
  });

  it('a request that errors rejects with SaveReadError and the stored save is untouched', async () => {
    const db = await freshDb();
    const s = goodState();
    await saveState(db, s);
    await expect(loadState(failingRequestDb(db))).rejects.toBeInstanceOf(SaveReadError);
    expect(await rawGet(db, 'state', 'main')).toEqual(s);
    expect((await rawKeys(db, 'state')).map(String)).toEqual(['main']);
  });

  it('an unrepairable record keeps a corrupt copy AND rejects with SaveCorruptError; main is untouched', async () => {
    const db = await freshDb();
    const junk = { version: 2, anything: true };
    await rawPut(db, 'state', 'main', junk);
    await expect(loadState(db)).rejects.toBeInstanceOf(SaveCorruptError);
    const keys = (await rawKeys(db, 'state')).map(String);
    const copy = keys.find((k) => k.startsWith('corrupt-'));
    expect(copy).toBeDefined();
    expect(await rawGet(db, 'state', copy!)).toEqual(junk);
    expect(await rawGet(db, 'state', 'main')).toEqual(junk);
  });

  it('SaveReadError and SaveCorruptError are distinct classes', () => {
    expect(new SaveReadError('x')).not.toBeInstanceOf(SaveCorruptError);
    expect(new SaveCorruptError('x')).not.toBeInstanceOf(SaveReadError);
  });
});

describe('hasSavedState', () => {
  it('is false on an empty db, true once a main record exists (even a corrupt one)', async () => {
    const db = await freshDb();
    expect(await hasSavedState(db)).toBe(false);
    await rawPut(db, 'state', 'main', { junk: 1 });
    expect(await hasSavedState(db)).toBe(true);
  });

  it('ignores safety copies', async () => {
    const db = await freshDb();
    await rawPut(db, 'state', 'corrupt-1', { junk: 1 });
    expect(await hasSavedState(db)).toBe(false);
  });

  it('rejects with SaveReadError when it cannot tell', async () => {
    const db = await freshDb();
    await expect(hasSavedState(failingTxDb(db))).rejects.toBeInstanceOf(SaveReadError);
    await expect(hasSavedState(failingRequestDb(db))).rejects.toBeInstanceOf(SaveReadError);
  });
});

// ───────────────────────── special events (additive, version stays 1) ─────────────────────────

const offer = (over: Record<string, unknown> = {}) => ({ kind: 'crossword', source: 'daily', day: '2026-12-13', seed: 12345, ...over });

describe('events: validateState', () => {
  it('the default state carries the empty events section', () => {
    expect(defaultSaveState(NOW).events).toEqual({ lastDailyDay: null, pending: [], done: {} });
  });

  it('accepts valid events', () => {
    const s: any = goodState();
    s.events = {
      lastDailyDay: '2026-12-13',
      pending: [offer(), offer({ kind: 'letter-chest', source: 'boss', seed: 7 })],
      done: { crossword: 3, 'secret-word': 1 },
    };
    expect(validateState(s)).toBe(true);
  });

  it.each<[string, (s: any) => void]>([
    ['events missing', (s) => { delete s.events; }],
    ['events not an object', (s) => { s.events = 5; }],
    ['lastDailyDay a number', (s) => { s.events.lastDailyDay = 4; }],
    ['pending not an array', (s) => { s.events.pending = {}; }],
    ['more than 2 pending', (s) => { s.events.pending = [offer(), offer(), offer()]; }],
    ['unknown kind', (s) => { s.events.pending = [offer({ kind: 'word-search' })]; }],
    ['unknown source', (s) => { s.events.pending = [offer({ source: 'gift' })]; }],
    ['bad seed (string)', (s) => { s.events.pending = [offer({ seed: '12' })]; }],
    ['bad seed (NaN)', (s) => { s.events.pending = [offer({ seed: NaN })]; }],
    ['bad day', (s) => { s.events.pending = [offer({ day: 5 })]; }],
    ['done not an object', (s) => { s.events.done = []; }],
    ['done negative', (s) => { s.events.done = { crossword: -1 }; }],
    ['done with an unknown kind', (s) => { s.events.done = { 'word-search': 1 }; }],
  ])('rejects: %s', (_n, mut) => {
    const s: any = structuredClone(goodState());
    mut(s);
    expect(validateState(s)).toBe(false);
  });
});

describe('events: migrate', () => {
  it('fills a missing events section with the default', () => {
    const s: any = structuredClone(goodState());
    delete s.events;
    const m = migrate(s);
    expect(m.events).toEqual({ lastDailyDay: null, pending: [], done: {} });
    expect(m.version).toBe(3);
    expect(validateState(m)).toBe(true);
  });

  it('repairs a non-object events section', () => {
    for (const bad of [null, 'x', 7, [], true]) {
      const s: any = structuredClone(goodState());
      s.events = bad;
      expect(migrate(s).events).toEqual({ lastDailyDay: null, pending: [], done: {} });
    }
  });

  it('keeps valid events untouched', () => {
    const s: any = structuredClone(goodState());
    s.events = { lastDailyDay: '2026-12-12', pending: [offer({ source: 'boss' })], done: { 'letter-chest': 2 } };
    expect(migrate(s).events).toEqual(s.events);
  });

  it('prunes offers with an unknown kind, source, seed or day instead of failing the save', () => {
    const s: any = structuredClone(goodState());
    const good = offer({ kind: 'secret-word', seed: 9 });
    s.events = {
      lastDailyDay: '2026-12-13',
      pending: [
        offer({ kind: 'word-search' }), offer({ seed: 'abc' }), offer({ seed: Infinity }), offer({ source: '?' }),
        offer({ day: null }), null, 'x', good,
      ],
      done: {},
    };
    const m = migrate(s);
    expect(m.events.pending).toEqual([good]);
    expect(m.events.lastDailyDay).toBe('2026-12-13');
    expect(m.profile.name).toBe('דנה'); // the rest of the save is intact
    expect(validateState(m)).toBe(true);
  });

  it('clamps pending to 2 offers (keeps the oldest)', () => {
    const s: any = structuredClone(goodState());
    const a = offer({ seed: 1 }), b = offer({ kind: 'letter-chest', seed: 2 }), c = offer({ kind: 'secret-word', seed: 3 });
    s.events = { lastDailyDay: null, pending: [a, b, c], done: {} };
    expect(migrate(s).events.pending).toEqual([a, b]);
  });

  it('rounds a fractional seed and drops a negative one', () => {
    const s: any = structuredClone(goodState());
    s.events = { lastDailyDay: null, pending: [offer({ seed: 5.7 }), offer({ seed: -3 })], done: {} };
    const m = migrate(s);
    expect(m.events.pending).toHaveLength(1);
    expect(Number.isInteger(m.events.pending[0]!.seed)).toBe(true);
  });

  it('repairs done: drops unknown kinds and bad counts, keeps good ones', () => {
    const s: any = structuredClone(goodState());
    s.events = { lastDailyDay: 3, pending: 'no', done: { crossword: 2, 'word-search': 5, 'secret-word': -1, 'letter-chest': 'x' } };
    const m = migrate(s);
    expect(m.events.done).toEqual({ crossword: 2 });
    expect(m.events.lastDailyDay).toBeNull();
    expect(m.events.pending).toEqual([]);
  });

  it('does not alias the input', () => {
    const s: any = structuredClone(goodState());
    s.events = { lastDailyDay: null, pending: [offer()], done: { crossword: 1 } };
    const m = migrate(s);
    m.events.pending.push(offer() as any);
    m.events.done.crossword = 9;
    expect(s.events.pending).toHaveLength(1);
    expect(s.events.done.crossword).toBe(1);
  });
});

describe('events: save / load', () => {
  it('a save with valid events round-trips', async () => {
    const db = await freshDb();
    const s: any = goodState();
    s.events = { lastDailyDay: '2026-12-13', pending: [offer(), offer({ source: 'boss', seed: 4 })], done: { crossword: 2 } };
    await saveState(db, s);
    expect(await loadState(db)).toEqual(s);
  });

  it('an old save without events loads, validates, gets the default, and is not reported as corrupt', async () => {
    const db = await freshDb();
    const old: any = goodState();
    delete old.events;
    await rawPut(db, 'state', 'main', old);
    const loaded = await loadState(db);
    expect(validateState(loaded)).toBe(true);
    expect(loaded!.events).toEqual({ lastDailyDay: null, pending: [], done: {} });
    expect(loaded!.profile.name).toBe('דנה');
    expect(loaded!.xp).toBe(42);
    const keys = (await rawKeys(db, 'state')).map(String);
    expect(keys.some((k) => k.startsWith('corrupt-'))).toBe(false);
  });

  it('a save with a bad offer loads with the offer pruned and the rest intact (a corrupt copy is kept)', async () => {
    const db = await freshDb();
    const s: any = goodState();
    s.events = { lastDailyDay: null, pending: [offer({ kind: 'word-search' }), offer({ seed: 8 })], done: {} };
    await rawPut(db, 'state', 'main', s);
    const loaded = await loadState(db);
    expect(loaded!.events.pending).toEqual([offer({ seed: 8 })]);
    expect(loaded!.progress['w-shulchan']).toBeDefined();
    expect((await rawKeys(db, 'state')).map(String).some((k) => k.startsWith('corrupt-'))).toBe(true);
  });
});

// ───────────────────────── explore: drops, ore spots, tutorial (additive, version stays 1) ─────────────────────────

const EMPTY_EXPLORE = {
  drops: [], ores: [], nextId: 1, oreDay: null, oreSpawnsToday: 0, miningRoundsDone: 0,
  tutorial: { walk: false, ring: false, skipped: false },
};
const drop = (over: Record<string, unknown> = {}) => ({ id: 1, item: 'dirt', count: 1, x: 5, y: 3, z: 7, ...over });
const ore = (over: Record<string, unknown> = {}) => ({ id: 2, block: 'iron-ore', x: 8, y: 3, z: 9, day: '2026-12-13', ...over });
const richExplore = () => ({
  drops: [drop(), drop({ id: 3, item: 'stone', count: 2, x: 6 })],
  ores: [ore()],
  nextId: 4, oreDay: '2026-12-13', oreSpawnsToday: 1, miningRoundsDone: 5,
  tutorial: { walk: true, ring: false, skipped: false },
});

describe('explore: validateState', () => {
  it('the default state carries the empty explore section', () => {
    expect(defaultSaveState(NOW).explore).toEqual(EMPTY_EXPLORE);
    expect(defaultExplore()).toEqual(EMPTY_EXPLORE);
  });

  it('defaultExplore returns a fresh object every time', () => {
    const a = defaultExplore();
    a.drops.push(drop() as any);
    a.tutorial.walk = true;
    expect(defaultExplore()).toEqual(EMPTY_EXPLORE);
  });

  it('accepts valid explore data', () => {
    const s: any = goodState();
    s.explore = richExplore();
    expect(validateState(s)).toBe(true);
  });

  it('accepts all four ore blocks and up to 24 drops', () => {
    const s: any = goodState();
    s.explore = {
      ...richExplore(),
      drops: Array.from({ length: 24 }, (_, i) => drop({ id: i + 1 })),
      ores: ['coal-ore', 'iron-ore', 'gold-ore'].map((block, i) => ore({ id: 30 + i, block })),
      nextId: 40,
    };
    expect(validateState(s)).toBe(true);
    s.explore.ores = [ore({ id: 30, block: 'diamond-ore' })];
    expect(validateState(s)).toBe(true);
  });

  it.each<[string, (e: any) => void]>([
    ['explore not an object', (e) => { e.__root = 5; }],
    ['drops not an array', (e) => { e.drops = {}; }],
    ['drop with a fractional x', (e) => { e.drops[0].x = 1.5; }],
    ['drop with count 0', (e) => { e.drops[0].count = 0; }],
    ['drop with a fractional count', (e) => { e.drops[0].count = 1.5; }],
    ['drop with a numeric item', (e) => { e.drops[0].item = 3; }],
    ['drop with an empty item', (e) => { e.drops[0].item = ''; }],
    ['drop with a NaN id', (e) => { e.drops[0].id = NaN; }],
    ['drop with a missing z', (e) => { delete e.drops[0].z; }],
    ['duplicate drop ids', (e) => { e.drops[1].id = e.drops[0].id; }],
    ['more than 24 drops', (e) => { e.drops = Array.from({ length: 25 }, (_, i) => drop({ id: i + 1 })); e.nextId = 99; }],
    ['unknown ore block', (e) => { e.ores[0].block = 'emerald-ore'; }],
    ['non-ore block', (e) => { e.ores[0].block = 'dirt'; }],
    ['ore without a day', (e) => { delete e.ores[0].day; }],
    ['ore with a fractional y', (e) => { e.ores[0].y = 2.2; }],
    ['more than 3 ores', (e) => { e.ores = [2, 5, 6, 7].map((id) => ore({ id })); e.nextId = 20; }],
    ['nextId 0', (e) => { e.nextId = 0; }],
    ['nextId not above the largest id', (e) => { e.nextId = 3; }],
    ['nextId a string', (e) => { e.nextId = '4'; }],
    ['oreDay a number', (e) => { e.oreDay = 20261213; }],
    ['oreSpawnsToday negative', (e) => { e.oreSpawnsToday = -1; }],
    ['miningRoundsDone fractional', (e) => { e.miningRoundsDone = 1.5; }],
    ['tutorial missing', (e) => { delete e.tutorial; }],
    ['tutorial.walk not a boolean', (e) => { e.tutorial.walk = 'yes'; }],
    ['tutorial.skipped missing', (e) => { delete e.tutorial.skipped; }],
  ])('rejects: %s', (n, mut) => {
    const s: any = structuredClone(goodState());
    s.explore = richExplore();
    if (n === 'explore not an object') s.explore = 5;
    else mut(s.explore);
    expect(validateState(s)).toBe(false);
  });

  it('rejects a save with no explore section', () => {
    const s: any = structuredClone(goodState());
    delete s.explore;
    expect(validateState(s)).toBe(false);
  });
});

describe('explore: migrate', () => {
  it('a pre-explore save migrates with the explore default and validates', () => {
    const s: any = structuredClone(goodState());
    delete s.explore;
    const m = migrate(s);
    expect(m.explore).toEqual(EMPTY_EXPLORE);
    expect(m.explore.tutorial).toEqual({ walk: false, ring: false, skipped: false });
    expect(m.version).toBe(3);
    expect(m.profile.name).toBe('דנה');
    expect(validateState(m)).toBe(true);
  });

  it('an old save with events but no explore keeps its events', () => {
    const s: any = structuredClone(goodState());
    delete s.explore;
    s.events = { lastDailyDay: '2026-12-12', pending: [offer({ source: 'boss' })], done: { 'letter-chest': 2 } };
    const m = migrate(s);
    expect(m.events).toEqual(s.events);
    expect(m.explore).toEqual(EMPTY_EXPLORE);
    expect(validateState(m)).toBe(true);
  });

  it('keeps valid explore data untouched', () => {
    const s: any = structuredClone(goodState());
    s.explore = richExplore();
    expect(migrate(s).explore).toEqual(s.explore);
  });

  it('repairs a non-object explore section without wiping the save', () => {
    for (const bad of [null, 'x', 7, [], true]) {
      const s: any = structuredClone(goodState());
      s.explore = bad;
      const m = migrate(s);
      expect(m.explore).toEqual(EMPTY_EXPLORE);
      expect(m.xp).toBe(42);
    }
  });

  it('a corrupt drops entry is dropped while the rest is kept', () => {
    const s: any = structuredClone(goodState());
    const good = drop({ id: 3, item: 'stone', count: 2 });
    s.explore = {
      ...richExplore(),
      drops: [
        drop({ id: 1, x: 1.5 }), drop({ id: 4, count: 0 }), drop({ id: 5, item: 9 }), drop({ id: 6, z: 'a' }),
        null, 'x', 7, good,
      ],
      nextId: 7,
    };
    const m = migrate(s);
    expect(m.explore.drops).toEqual([good]);
    expect(m.explore.ores).toEqual([ore()]);
    expect(m.explore.miningRoundsDone).toBe(5);
    expect(m.profile.name).toBe('דנה');
    expect(validateState(m)).toBe(true);
  });

  it('drops entries with a duplicate id (keeps the first)', () => {
    const s: any = structuredClone(goodState());
    s.explore = { ...richExplore(), drops: [drop({ id: 1, item: 'dirt' }), drop({ id: 1, item: 'stone' })] };
    const m = migrate(s);
    expect(m.explore.drops).toHaveLength(1);
    expect(m.explore.drops[0]!.item).toBe('dirt');
  });

  it('an unknown ore block is removed', () => {
    const s: any = structuredClone(goodState());
    s.explore = { ...richExplore(), ores: [ore({ id: 2, block: 'emerald-ore' }), ore({ id: 5, block: 'gold-ore' }), ore({ id: 6, block: 'dirt' })], nextId: 9 };
    const m = migrate(s);
    expect(m.explore.ores).toEqual([ore({ id: 5, block: 'gold-ore' })]);
    expect(validateState(m)).toBe(true);
  });

  it('removes ores with a bad position or day', () => {
    const s: any = structuredClone(goodState());
    s.explore = { ...richExplore(), ores: [ore({ id: 2, x: 'a' }), ore({ id: 5, day: 3 }), ore({ id: 6, y: 1.5 }), ore({ id: 7 })], nextId: 9 };
    expect(migrate(s).explore.ores).toEqual([ore({ id: 7 })]);
  });

  it('keeps at most 3 ores', () => {
    const s: any = structuredClone(goodState());
    s.explore = { ...richExplore(), ores: [2, 5, 6, 7, 8].map((id) => ore({ id })), nextId: 20 };
    expect(migrate(s).explore.ores.map((o) => o.id)).toEqual([2, 5, 6]);
  });

  it('raises nextId above every used id (no id reuse after a repair)', () => {
    const s: any = structuredClone(goodState());
    s.explore = { ...richExplore(), nextId: 1 };
    const m = migrate(s);
    expect(m.explore.nextId).toBeGreaterThan(3);
    expect(validateState(m)).toBe(true);
    s.explore = { ...richExplore(), nextId: 'x' };
    expect(migrate(s).explore.nextId).toBeGreaterThan(3);
  });

  it('merges drops beyond the 24-drop cap into the inventory instead of losing them', () => {
    const s: any = structuredClone(goodState());
    s.inventory = { dirt: 1 };
    s.explore = {
      ...richExplore(),
      drops: Array.from({ length: 27 }, (_, i) => drop({ id: i + 1, item: 'dirt', count: 2 })),
      ores: [],
      nextId: 40,
    };
    const m = migrate(s);
    expect(m.explore.drops).toHaveLength(24);
    expect(m.explore.drops.map((d) => d.id)).toEqual(Array.from({ length: 24 }, (_, i) => i + 4)); // newest kept
    expect(m.inventory.dirt).toBe(1 + 3 * 2);
    expect(validateState(m)).toBe(true);
  });

  it('repairs the scalar fields one by one', () => {
    const s: any = structuredClone(goodState());
    s.explore = {
      drops: [drop()], ores: [ore()], nextId: 9,
      oreDay: 5, oreSpawnsToday: -2, miningRoundsDone: 'x',
      tutorial: { walk: true, ring: 'no' },
    };
    const m = migrate(s);
    expect(m.explore.drops).toEqual([drop()]);
    expect(m.explore.ores).toEqual([ore()]);
    expect(m.explore.nextId).toBe(9);
    expect(m.explore.oreDay).toBeNull();
    expect(m.explore.oreSpawnsToday).toBe(0);
    expect(m.explore.miningRoundsDone).toBe(0);
    expect(m.explore.tutorial).toEqual({ walk: true, ring: false, skipped: false });
    expect(validateState(m)).toBe(true);
  });

  it('does not alias the input', () => {
    const s: any = structuredClone(goodState());
    s.explore = richExplore();
    const m = migrate(s);
    m.explore.drops.push(drop({ id: 99 }) as any);
    m.explore.tutorial.walk = false;
    expect(s.explore.drops).toHaveLength(2);
    expect(s.explore.tutorial.walk).toBe(true);
  });
});

describe('explore: save / load', () => {
  it('the round-trip saveState/loadState keeps drops and ores', async () => {
    const db = await freshDb();
    const s: any = goodState();
    s.explore = richExplore();
    await saveState(db, s);
    expect(await loadState(db)).toEqual(s);
  });

  it('an old save without explore loads, validates, gets the default, and is not reported as corrupt', async () => {
    const db = await freshDb();
    const old: any = goodState();
    delete old.explore;
    await rawPut(db, 'state', 'main', old);
    const loaded = await loadState(db);
    expect(validateState(loaded)).toBe(true);
    expect(loaded!.explore).toEqual(EMPTY_EXPLORE);
    expect(loaded!.profile.name).toBe('דנה');
    expect((await rawKeys(db, 'state')).map(String).some((k) => k.startsWith('corrupt-'))).toBe(false);
  });

  it('an old save with events but no explore keeps its events and raises no corruption alarm', async () => {
    const db = await freshDb();
    const old: any = goodState();
    delete old.explore;
    old.events = { lastDailyDay: '2026-12-12', pending: [offer()], done: { crossword: 1 } };
    await rawPut(db, 'state', 'main', old);
    const loaded = await loadState(db);
    expect(loaded!.events).toEqual(old.events);
    expect(loaded!.explore).toEqual(EMPTY_EXPLORE);
    expect((await rawKeys(db, 'state')).map(String).some((k) => k.startsWith('corrupt-'))).toBe(false);
  });

  it('a very old save without events and explore gets both defaults, no alarm', async () => {
    const db = await freshDb();
    const old: any = goodState();
    delete old.explore;
    delete old.events;
    await rawPut(db, 'state', 'main', old);
    const loaded = await loadState(db);
    expect(validateState(loaded)).toBe(true);
    expect(loaded!.events).toEqual({ lastDailyDay: null, pending: [], done: {} });
    expect(loaded!.explore).toEqual(EMPTY_EXPLORE);
    expect((await rawKeys(db, 'state')).map(String).some((k) => k.startsWith('corrupt-'))).toBe(false);
  });

  it('a save with a bad drop loads with the drop pruned, the rest intact, and a corrupt copy kept', async () => {
    const db = await freshDb();
    const s: any = goodState();
    s.explore = { ...richExplore(), drops: [drop({ x: 0.5 }), drop({ id: 3, item: 'stone' })] };
    await rawPut(db, 'state', 'main', s);
    const loaded = await loadState(db);
    expect(loaded!.explore.drops).toEqual([drop({ id: 3, item: 'stone' })]);
    expect(loaded!.explore.ores).toEqual([ore()]);
    expect(loaded!.progress['w-shulchan']).toBeDefined();
    expect((await rawKeys(db, 'state')).map(String).some((k) => k.startsWith('corrupt-'))).toBe(true);
  });
});
