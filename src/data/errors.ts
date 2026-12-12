/** Typed errors of the data layer. The UI maps `code` to a Hebrew message. */

export class SaveCorruptError extends Error {
  override readonly name = 'SaveCorruptError';
  constructor(message: string) {
    super(message);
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
