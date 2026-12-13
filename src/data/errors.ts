/** Typed errors of the data layer. The UI maps `code` to a Hebrew message. */

export class SaveCorruptError extends Error {
  override readonly name = 'SaveCorruptError';
  constructor(message: string) {
    super(message);
  }
}

/**
 * The saved game could not be READ (IndexedDB transaction/request failure).
 * The record may well be fine: the caller must retry or show an error and must
 * never start a fresh game over it.
 */
export class SaveReadError extends Error {
  override readonly name = 'SaveReadError';
  override readonly cause?: unknown;
  constructor(message: string, cause?: unknown) {
    super(message);
    this.cause = cause;
  }
}

export type BackupErrorCode =
  | 'not-json'      // the file is not JSON at all
  | 'wrong-app'     // JSON, but not an h-gram backup
  | 'bad-version'   // an h-gram backup from a newer/unknown format version
  | 'bad-state'     // the saved game inside is unusable
  | 'bad-audio';    // a recording inside is not valid base64

export class BackupError extends Error {
  override readonly name = 'BackupError';
  readonly code: BackupErrorCode;
  constructor(code: BackupErrorCode, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}
