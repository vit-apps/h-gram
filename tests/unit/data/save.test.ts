import { describe, it, expect } from 'vitest';
import { freshDb, rawGet, rawKeys, rawPut } from './helpers';
import { loadState, saveState, migrate, validateState } from '../../../src/data/save';
import { defaultSaveState } from '../../../src/data/defaults';
import { SaveCorruptError } from '../../../src/data/errors';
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

  it('a corrupt record returns null and keeps a copy under corrupt-<ts>', async () => {
    const db = await freshDb();
    await rawPut(db, 'state', 'main', { hello: 'world' });
    expect(await loadState(db)).toBeNull();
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
    expect(await loadState(db)).toBeNull();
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
      await loadState(db);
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
