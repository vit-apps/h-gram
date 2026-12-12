/**
 * IndexedDB handle. One database per channel (`hgram-live`, `hgram-preview`,
 * `hgram-dev`) so a preview build never touches the real child's progress.
 *
 * Stores:
 *  - `state`: out-of-line keys. 'main' is the save; 'corrupt-<ts>' and
 *    'pre-import-<ts>' are safety copies.
 *  - `audio`: parent recordings (Blob) keyed by AudioId.
 */
import type { Channel } from '../core/types';

export const DB_VERSION = 1;
export const STATE_STORE = 'state';
export const AUDIO_STORE = 'audio';
export const MAIN_KEY = 'main';

export function dbName(channel: Channel): string {
  return `hgram-${channel}`;
}

export function openDb(channel: Channel): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('indexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(dbName(channel), DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STATE_STORE)) db.createObjectStore(STATE_STORE);
      if (!db.objectStoreNames.contains(AUDIO_STORE)) db.createObjectStore(AUDIO_STORE);
    };
    req.onsuccess = () => {
      const db = req.result;
      // Another tab upgrading or the browser reclaiming storage: close cleanly.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error('indexedDB open failed'));
    req.onblocked = () => reject(new Error('indexedDB open blocked'));
  });
}

/** Resolve when the transaction completes (not merely when the request succeeds). */
export function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
  });
}

export function reqResult<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('request failed'));
  });
}
