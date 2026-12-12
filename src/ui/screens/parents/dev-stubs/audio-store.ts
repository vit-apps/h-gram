/** DEV ONLY in-memory stand-in for src/data/audio-store.ts. */
const mem = new Map<string, Blob>();
export async function putAudio(_db: IDBDatabase, id: string, blob: Blob): Promise<void> { mem.set(id, blob); }
export async function getAudio(_db: IDBDatabase, id: string): Promise<Blob | undefined> { return mem.get(id); }
export async function deleteAudio(_db: IDBDatabase, id: string): Promise<void> { mem.delete(id); }
