/** DEV ONLY stand-in for src/data/backup.ts. */
import type { SaveState } from '../../../../core/types';
export async function exportBackup(_db: IDBDatabase, state: SaveState): Promise<Blob> {
  return new Blob([JSON.stringify({ app: 'h-gram', v: 1, state, audio: {} })], { type: 'application/json' });
}
export async function importBackup(_db: IDBDatabase, file: File): Promise<SaveState> {
  const j = JSON.parse(await file.text());
  if (j?.app !== 'h-gram') throw new Error('bad');
  return j.state as SaveState;
}
