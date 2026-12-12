/** Parent recordings (the `audio` store). Keys are item `audioId`s. */
import { AUDIO_STORE, reqResult, txDone } from './db';

export async function putAudio(db: IDBDatabase, id: string, blob: Blob): Promise<void> {
  const tx = db.transaction(AUDIO_STORE, 'readwrite');
  tx.objectStore(AUDIO_STORE).put(blob, id);
  await txDone(tx);
}

export async function getAudio(db: IDBDatabase, id: string): Promise<Blob | undefined> {
  const tx = db.transaction(AUDIO_STORE, 'readonly');
  const v = await reqResult(tx.objectStore(AUDIO_STORE).get(id));
  return v instanceof Blob ? v : undefined;
}

export async function deleteAudio(db: IDBDatabase, id: string): Promise<void> {
  const tx = db.transaction(AUDIO_STORE, 'readwrite');
  tx.objectStore(AUDIO_STORE).delete(id);
  await txDone(tx);
}

/** All stored recording ids (used by backup). */
export async function listAudioIds(db: IDBDatabase): Promise<string[]> {
  const tx = db.transaction(AUDIO_STORE, 'readonly');
  const keys = await reqResult(tx.objectStore(AUDIO_STORE).getAllKeys());
  return keys.filter((k): k is string => typeof k === 'string');
}
