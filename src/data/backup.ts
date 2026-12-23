/**
 * Backup file: JSON `{ app:'h-gram', v:1, state, audio:{[id]: base64} }`.
 * `v` is the FILE format; `state` is a save, v2 on export. Import accepts a v1 or a v2
 * `state` and runs it through the same path as loadState (restoreState), so a backup made
 * before the math island restores as the word island with nothing lost.
 * `audioTypes` (id -> mime type) is an additive field so recordings keep their
 * type; older files without it still import.
 *
 * Import is all-or-nothing: the file is fully parsed and validated before the
 * database is touched, and the previous save is kept as `pre-import-<ts>`.
 */
import type { SaveState } from '../core/types';
import { BackupError } from './errors';
import { BACKUP_V1_KEY, BACKUP_V2_KEY, backupKeyFor, restoreState } from './save';
import { AUDIO_STORE, MAIN_KEY, STATE_STORE, reqResult, txDone } from './db';
import { listAudioIds } from './audio-store';

export const BACKUP_APP = 'h-gram';
export const BACKUP_VERSION = 1;

interface BackupFile {
  app: string;
  v: number;
  state: unknown;
  audio: Record<string, string>;
  audioTypes?: Record<string, string>;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64); // throws on invalid input
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function exportBackup(db: IDBDatabase, state: SaveState): Promise<Blob> {
  const audio: Record<string, string> = {};
  const audioTypes: Record<string, string> = {};
  const ids = await listAudioIds(db);
  if (ids.length > 0) {
    const tx = db.transaction(AUDIO_STORE, 'readonly');
    const store = tx.objectStore(AUDIO_STORE);
    const blobs = await Promise.all(ids.map((id) => reqResult(store.get(id))));
    for (let i = 0; i < ids.length; i++) {
      const b = blobs[i];
      if (!(b instanceof Blob)) continue;
      const id = ids[i]!;
      audio[id] = bytesToBase64(new Uint8Array(await b.arrayBuffer()));
      if (b.type) audioTypes[id] = b.type;
    }
  }
  const file: BackupFile = { app: BACKUP_APP, v: BACKUP_VERSION, state, audio, audioTypes };
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

/** Parse + validate a backup file without touching the database. */
async function parseBackup(file: Blob): Promise<{ state: SaveState; audio: Map<string, Blob> }> {
  let json: unknown;
  try {
    json = JSON.parse(await file.text());
  } catch {
    throw new BackupError('not-json');
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)
    || (json as BackupFile).app !== BACKUP_APP) {
    throw new BackupError('wrong-app');
  }
  const f = json as BackupFile;
  if (f.v !== BACKUP_VERSION) throw new BackupError('bad-version', `unsupported backup version ${String(f.v)}`);

  let state: SaveState;
  try {
    state = restoreState(f.state).state;
  } catch {
    throw new BackupError('bad-state');
  }

  const audio = new Map<string, Blob>();
  const src = f.audio ?? {};
  if (typeof src !== 'object' || src === null || Array.isArray(src)) throw new BackupError('bad-audio');
  for (const [id, b64] of Object.entries(src)) {
    if (typeof b64 !== 'string') throw new BackupError('bad-audio');
    try {
      const type = f.audioTypes?.[id];
      audio.set(id, new Blob([base64ToBytes(b64) as BlobPart], type ? { type } : undefined));
    } catch {
      throw new BackupError('bad-audio');
    }
  }
  return { state, audio };
}

export async function importBackup(db: IDBDatabase, file: Blob): Promise<SaveState> {
  const { state, audio } = await parseBackup(file);

  const read = db.transaction(STATE_STORE, 'readonly').objectStore(STATE_STORE);
  // all reads issued at once, in one transaction
  const [previous, hasV1, hasV2] = await Promise.all([
    reqResult(read.get(MAIN_KEY)),
    reqResult(read.getKey(BACKUP_V1_KEY)).then((k) => k !== undefined),
    reqResult(read.getKey(BACKUP_V2_KEY)).then((k) => k !== undefined),
  ]);
  // importing over an old (v1 / v2) save that was never opened by this version: keep it as backup-v1 / backup-v2
  const backupKey = backupKeyFor(previous);
  const hasBackup = backupKey === BACKUP_V1_KEY ? hasV1 : backupKey === BACKUP_V2_KEY ? hasV2 : true;

  const tx = db.transaction([STATE_STORE, AUDIO_STORE], 'readwrite');
  const states = tx.objectStore(STATE_STORE);
  const audios = tx.objectStore(AUDIO_STORE);
  if (previous !== undefined) states.put(previous, `pre-import-${Date.now()}`);
  // (once, never replaced)
  if (backupKey && !hasBackup) states.put(previous, backupKey);
  states.put(state, MAIN_KEY);
  audios.clear();
  for (const [id, blob] of audio) audios.put(blob, id);
  await txDone(tx);
  return state;
}
