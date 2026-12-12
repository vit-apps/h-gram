/** DEV ONLY stand-in for src/app/db-handle.ts. */
export async function getDb(): Promise<IDBDatabase> {
  return {} as IDBDatabase;
}
