import 'fake-indexeddb/auto';
import { openDb } from '../../../src/data/db';
import type { Channel } from '../../../src/core/types';

let n = 0;
/** A fresh, isolated fake database per test (unique channel-like name via deleteDatabase). */
export async function freshDb(channel: Channel = 'dev'): Promise<IDBDatabase> {
  await new Promise<void>((res, rej) => {
    const r = indexedDB.deleteDatabase(`hgram-${channel}`);
    r.onsuccess = () => res();
    r.onerror = () => rej(r.error);
    r.onblocked = () => res();
  });
  n++;
  return openDb(channel);
}

export function rawGet(db: IDBDatabase, store: string, key: IDBValidKey): Promise<unknown> {
  return new Promise((res, rej) => {
    const r = db.transaction(store).objectStore(store).get(key);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export function rawPut(db: IDBDatabase, store: string, key: IDBValidKey, v: unknown): Promise<void> {
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(v, key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}
export function rawKeys(db: IDBDatabase, store: string): Promise<IDBValidKey[]> {
  return new Promise((res, rej) => {
    const r = db.transaction(store).objectStore(store).getAllKeys();
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
void n;
