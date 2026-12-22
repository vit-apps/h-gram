/**
 * Share clip: record the game canvas (+ mixed game audio) with MediaRecorder,
 * then hand the file to the OS share sheet, or download it.
 */
import { defragmentMp4 } from './mp4-defrag';
import { fixWebmDuration } from './webm-duration';

/** Preferred containers, best first: MP4 plays everywhere (chat apps, gallery); WebM is the fallback. */
export const CLIP_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
] as const;

export function pickClipMimeType(isSupported: (mime: string) => boolean): string | undefined {
  return CLIP_MIME_CANDIDATES.find((m) => {
    try { return isSupported(m); } catch { return false; }
  });
}

/** Does this device support recording the canvas at all? */
export function canRecordClip(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined'
    && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

/**
 * MediaRecorder writes fragmented MP4 (no duration in the header: WhatsApp keeps only the
 * first fragment, ~1 s) and WebM without a Duration. Repair the bytes so the preview and the
 * shared file are the same, complete clip. Never throws; on any problem the original comes back.
 */
export async function repackageClip(blob: Blob, elapsedMs: number): Promise<Blob> {
  try {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let fixed: Uint8Array = bytes;
    if (blob.type.startsWith('video/mp4')) fixed = defragmentMp4(bytes);
    else if (blob.type.startsWith('video/webm')) fixed = fixWebmDuration(bytes, elapsedMs);
    if (fixed === bytes || fixed.length === 0) return blob;
    return new Blob([fixed as BlobPart], { type: blob.type });
  } catch {
    return blob;
  }
}

/**
 * Is the game audio stream stalled (it delivers no samples at all)?
 *
 * A Web Audio context can report "running" while its clock never advances (no audio output
 * device, audio focus lost). Its stream then has a live track that yields nothing, and
 * Chrome's MP4 muxer holds the video back waiting for audio: the clip comes out ~1-2 s, not 6.
 * Probe it with a short audio-only WebM recording (WebM emits a chunk per timeslice):
 * true only when the whole window produced no byte. Unknown cases (no stream, no WebM audio
 * recorder, any error) answer false, so working audio is never dropped. Never throws and
 * never stops the stream's tracks. Run it during the countdown, before recordClip.
 */
export async function audioStalled(audio: MediaStream | null, ms = 1500): Promise<boolean> {
  try {
    const tracks = audio ? audio.getAudioTracks() : [];
    if (tracks.length === 0 || typeof MediaRecorder === 'undefined') return false;
    const mimeType = ['audio/webm;codecs=opus', 'audio/webm'].find((m) => {
      try { return MediaRecorder.isTypeSupported(m); } catch { return false; }
    });
    if (!mimeType) return false;
    const recorder = new MediaRecorder(new MediaStream(tracks), { mimeType });
    return await new Promise<boolean>((resolve) => {
      let got = false;
      let done = false;
      const finish = (stalled: boolean) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        clearTimeout(grace);
        resolve(stalled);
      };
      const stop = () => {
        try { if (recorder.state !== 'inactive') recorder.stop(); } catch { /* ignore */ }
      };
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0 && !got) { got = true; stop(); finish(false); }
      };
      recorder.onerror = () => { stop(); finish(false); };
      recorder.onstop = () => finish(!got);
      let grace: ReturnType<typeof setTimeout> | undefined;
      const timer = setTimeout(() => {
        stop();
        // the final flush comes before onstop; if onstop never fires, decide anyway
        grace = setTimeout(() => finish(!got), 300);
      }, Math.max(1, ms));
      try {
        recorder.start(Math.max(1, Math.min(250, Math.floor(ms / 4))));
      } catch {
        finish(false);
      }
    });
  } catch {
    return false;
  }
}

/**
 * Record `ms` milliseconds of the canvas (30 fps) plus the audio stream (if any).
 * Rejects if recording is unsupported or produced nothing.
 */
export async function recordClip(canvas: HTMLCanvasElement, audio: MediaStream | null, ms: number): Promise<Blob> {
  if (!canRecordClip()) throw new Error('recording unsupported');
  const video = canvas.captureStream(30);
  const stream = new MediaStream([...video.getVideoTracks(), ...(audio ? audio.getAudioTracks() : [])]);
  const mimeType = pickClipMimeType((m) => MediaRecorder.isTypeSupported(m));
  const recorder = new MediaRecorder(stream, {
    ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: 2_500_000,
  });
  const chunks: Blob[] = [];
  try {
    return await new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
      recorder.onerror = () => reject(new Error('recorder error'));
      recorder.onstop = () => {
        // share sheets want a plain type ("video/mp4"), not "video/mp4;codecs=..."
        const type = (recorder.mimeType || mimeType || 'video/webm').split(';')[0]!;
        const blob = new Blob(chunks, { type });
        if (blob.size === 0) reject(new Error('empty clip'));
        else resolve(repackageClip(blob, performance.now() - startedAt));
      };
      const startedAt = performance.now();
      recorder.start(250);
      setTimeout(() => {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch (e) {
          reject(e);
        }
      }, ms);
    });
  } finally {
    for (const t of video.getVideoTracks()) t.stop(); // only ours; the audio stream belongs to the game
  }
}

/** Open the share sheet with the file; falls back to a download. */
export async function shareOrSave(blob: Blob, fileName: string): Promise<'shared' | 'saved' | 'cancelled'> {
  try {
    if (typeof File !== 'undefined' && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      const file = new File([blob], fileName, { type: blob.type.split(';')[0] });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
          return 'shared';
        } catch (e) {
          if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
          // any other failure: fall through to a plain download
        }
      }
    }
  } catch {
    /* fall through to download */
  }
  return download(blob, fileName);
}

function download(blob: Blob, fileName: string): 'saved' | 'cancelled' {
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return 'saved';
  } catch {
    return 'cancelled';
  }
}
