import { describe, it, expect } from 'vitest';
import { freshDb, rawGet, rawKeys, rawPut } from './helpers';
import { loadState, saveState, migrate, validateState, hasSavedState } from '../../../src/data/save';
import { defaultSaveState } from '../../../src/data/defaults';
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
  s.night = { active: true, mobs: ['w-a'], lastNightDay: '2026-12-12', pendingMisses: ['w-b'] };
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
    expect(bad((s) => { s.version = 2; })).toBe(false);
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
    expect(m.version).toBe(1);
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
    expect(m.version).toBe(1);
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
