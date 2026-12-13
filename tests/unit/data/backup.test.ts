import { describe, it, expect } from 'vitest';
import { freshDb, rawKeys } from './helpers';
import { exportBackup, importBackup } from '../../../src/data/backup';
import { putAudio, getAudio, deleteAudio, listAudioIds } from '../../../src/data/audio-store';
import { loadState, saveState, validateState } from '../../../src/data/save';
import { defaultSaveState } from '../../../src/data/defaults';
import { BackupError } from '../../../src/data/errors';

const bytes = (n: number[]) => new Blob([new Uint8Array(n)], { type: 'audio/webm' });
const blobBytes = async (b: Blob) => Array.from(new Uint8Array(await b.arrayBuffer()));

describe('audio store', () => {
  it('put / get / delete / list', async () => {
    const db = await freshDb();
    expect(await getAudio(db, 'a1')).toBeUndefined();
    await putAudio(db, 'a1', bytes([1, 2, 3]));
    await putAudio(db, 'a2', bytes([9]));
    const got = await getAudio(db, 'a1');
    expect(got).toBeInstanceOf(Blob);
    expect(await blobBytes(got!)).toEqual([1, 2, 3]);
    expect((await listAudioIds(db)).sort()).toEqual(['a1', 'a2']);
    await deleteAudio(db, 'a1');
    expect(await getAudio(db, 'a1')).toBeUndefined();
  });
});

describe('backup', () => {
  it('exports the documented JSON shape', async () => {
    const db = await freshDb();
    await putAudio(db, 'rec-1', bytes([0, 255, 128, 7]));
    const state = defaultSaveState(1);
    const blob = await exportBackup(db, state);
    const json = JSON.parse(await blob.text());
    expect(json.app).toBe('h-gram');
    expect(json.v).toBe(1);
    expect(json.state).toEqual(state);
    expect(typeof json.audio['rec-1']).toBe('string');
    expect(blob.type).toBe('application/json');
  });

  it('round-trips state and recordings (export -> wipe -> import)', async () => {
    const db = await freshDb();
    const state = defaultSaveState(5);
    state.xp = 77;
    state.profile = { name: 'דנה', skin: 'ninja', onboarded: true };
    await saveState(db, state);
    await putAudio(db, 'rec-1', bytes([0, 255, 128, 7, 1, 2, 3, 4, 5]));
    const file = await exportBackup(db, state);

    const db2 = await freshDb(); // brand-new database
    const restored = await importBackup(db2, file);
    expect(restored).toEqual(state);
    expect(await loadState(db2)).toEqual(state);
    const rec = await getAudio(db2, 'rec-1');
    expect(await blobBytes(rec!)).toEqual([0, 255, 128, 7, 1, 2, 3, 4, 5]);
    expect(rec!.type).toBe('audio/webm');
  });

  it('import replaces recordings and keeps the previous save as pre-import-<ts>', async () => {
    const db = await freshDb();
    const old = defaultSaveState(1);
    old.xp = 5;
    await saveState(db, old);
    await putAudio(db, 'stale', bytes([1]));
    const incoming = defaultSaveState(2);
    incoming.xp = 500;
    const file = new Blob([JSON.stringify({ app: 'h-gram', v: 1, state: incoming, audio: {} })]);
    const res = await importBackup(db, file);
    expect(res.xp).toBe(500);
    expect(await listAudioIds(db)).toEqual([]);
    const keys = (await rawKeys(db, 'state')).map(String);
    expect(keys.some((k) => k.startsWith('pre-import-'))).toBe(true);
  });

  it('import repairs a backup whose state is merely incomplete', async () => {
    const db = await freshDb();
    const partial = { version: 1, profile: { name: 'א', skin: 'classic', onboarded: true }, xp: 3 };
    const file = new Blob([JSON.stringify({ app: 'h-gram', v: 1, state: partial, audio: {} })]);
    const res = await importBackup(db, file);
    expect(validateState(res)).toBe(true);
    expect(res.xp).toBe(3);
  });

  it('imports an older backup file (state without events) and fills the default', async () => {
    const db = await freshDb();
    const old: any = defaultSaveState(5);
    old.xp = 11;
    delete old.events;
    const file = new Blob([JSON.stringify({ app: 'h-gram', v: 1, state: old, audio: {} })]);
    const res = await importBackup(db, file);
    expect(validateState(res)).toBe(true);
    expect(res.xp).toBe(11);
    expect(res.events).toEqual({ lastDailyDay: null, pending: [], done: {} });
    expect(await loadState(db)).toEqual(res);
  });

  it('round-trips events through export and import, pruning an offer of an unknown kind', async () => {
    const db = await freshDb();
    const s: any = defaultSaveState(6);
    const good = { kind: 'letter-chest', source: 'boss', day: '2026-12-13', seed: 3 };
    s.events = { lastDailyDay: '2026-12-13', pending: [{ ...good, kind: 'word-search' }, good], done: { crossword: 1 } };
    const blob = await exportBackup(db, s);
    const res = await importBackup(db, blob);
    expect(res.events).toEqual({ lastDailyDay: '2026-12-13', pending: [good], done: { crossword: 1 } });
  });

  const rejects = async (content: string, code: string) => {
    const db = await freshDb();
    const keep = defaultSaveState(9);
    await saveState(db, keep);
    const err = await importBackup(db, new Blob([content])).catch((e) => e);
    expect(err).toBeInstanceOf(BackupError);
    expect((err as BackupError).code).toBe(code);
    // nothing was touched
    expect(await loadState(db)).toEqual(keep);
  };

  it('rejects non-JSON', () => rejects('this is not json', 'not-json'));
  it('rejects JSON that is not an h-gram backup', () => rejects(JSON.stringify({ hello: 1 }), 'wrong-app'));
  it('rejects a JSON array', () => rejects('[1,2]', 'wrong-app'));
  it('rejects an unknown backup version', () =>
    rejects(JSON.stringify({ app: 'h-gram', v: 99, state: {}, audio: {} }), 'bad-version'));
  it('rejects a backup with an unusable state', () =>
    rejects(JSON.stringify({ app: 'h-gram', v: 1, state: { nope: true }, audio: {} }), 'bad-state'));
  it('rejects a backup with invalid audio', () =>
    rejects(JSON.stringify({ app: 'h-gram', v: 1, state: defaultSaveState(1), audio: { x: '***not base64***' } }), 'bad-audio'));
});
