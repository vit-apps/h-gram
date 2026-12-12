/** Microphone recording for parent pronunciation overrides (MediaRecorder). */

export type RecorderError = 'unsupported' | 'denied' | 'missing' | 'failed';

export interface Recorder {
  /** Asks for the mic and starts recording. Rejects with a RecorderError string. */
  start(): Promise<void>;
  /** Stops and resolves with the recording. */
  stop(): Promise<Blob>;
  /** Stops and discards everything, releasing the mic. */
  cancel(): void;
  readonly recording: boolean;
}

const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

export function recordingSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
}

function pickMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return undefined;
  return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m));
}

export function classifyMicError(e: unknown): RecorderError {
  const name = (e as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'denied';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'missing';
  return 'failed';
}

export function createRecorder(): Recorder {
  let stream: MediaStream | null = null;
  let rec: MediaRecorder | null = null;
  let chunks: BlobPart[] = [];
  let mime: string | undefined;

  const release = () => {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  };

  return {
    get recording() { return rec?.state === 'recording'; },
    async start() {
      if (!recordingSupported()) throw 'unsupported' satisfies RecorderError;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (e) {
        throw classifyMicError(e);
      }
      try {
        mime = pickMime();
        rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
        chunks = [];
        rec.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };
        rec.start();
      } catch {
        release();
        throw 'failed' satisfies RecorderError;
      }
    },
    stop() {
      return new Promise<Blob>((resolve, reject) => {
        const r = rec;
        if (!r || r.state === 'inactive') { release(); reject('failed' satisfies RecorderError); return; }
        r.onstop = () => {
          const type = r.mimeType || mime || 'audio/webm';
          release();
          resolve(new Blob(chunks, { type }));
        };
        r.onerror = () => { release(); reject('failed' satisfies RecorderError); };
        r.stop();
      });
    },
    cancel() {
      try { if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop(); } } catch { /* ignore */ }
      release();
      rec = null;
      chunks = [];
    },
  };
}
