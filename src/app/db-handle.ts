/** Shared IndexedDB handle, opened once at boot (parents' area imports getDb). */
let dbPromise: Promise<IDBDatabase> | null = null;

export function setDb(p: Promise<IDBDatabase>): void {
  dbPromise = p;
}

export function getDb(): Promise<IDBDatabase> {
  if (!dbPromise) return Promise.reject(new Error('db not opened'));
  return dbPromise;
}
