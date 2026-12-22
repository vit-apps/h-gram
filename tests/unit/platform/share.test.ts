import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { pickClipMimeType, shareOrSave, recordClip, audioStalled, CLIP_MIME_CANDIDATES } from '../../../src/platform/share';
import { requestPersistence } from '../../../src/platform/persist';
import { registerSw } from '../../../src/platform/pwa';

afterEach(() => { vi.unstubAllGlobals(); });

describe('pickClipMimeType', () => {
  it('prefers mp4 (avc1) over webm', () => {
    expect(pickClipMimeType(() => true)).toBe(CLIP_MIME_CANDIDATES[0]);
    expect(pickClipMimeType((m) => m === 'video/mp4;codecs=avc1')).toBe('video/mp4;codecs=avc1');
    expect(pickClipMimeType((m) => m.startsWith('video/webm'))).toBe('video/webm;codecs=vp9,opus');
    expect(pickClipMimeType((m) => m === 'video/webm')).toBe('video/webm');
  });
  it('returns undefined when nothing is supported or isTypeSupported throws', () => {
    expect(pickClipMimeType(() => false)).toBeUndefined();
    expect(pickClipMimeType(() => { throw new Error('x'); })).toBeUndefined();
  });
});

describe('shareOrSave', () => {
  const blob = new Blob(['x'], { type: 'video/mp4' });

  it('shares files when canShare allows', async () => {
    const share = vi.fn(async (_data: ShareData) => undefined);
    vi.stubGlobal('navigator', { share, canShare: () => true });
    expect(await shareOrSave(blob, 'a.mp4')).toBe('shared');
    expect(share.mock.calls[0]![0].files![0]!.name).toBe('a.mp4');
  });

  it('reports cancelled when the user dismisses the share sheet', async () => {
    vi.stubGlobal('navigator', {
      share: async () => { throw new DOMException('cancel', 'AbortError'); },
      canShare: () => true,
    });
    expect(await shareOrSave(blob, 'a.mp4')).toBe('cancelled');
  });

  it('downloads when sharing is unavailable, or fails for another reason', async () => {
    const click = vi.fn();
    const anchor: any = { click, remove: vi.fn(), style: {} };
    vi.stubGlobal('document', { createElement: () => anchor, body: { appendChild: vi.fn() } });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() }));
    vi.stubGlobal('navigator', {});
    expect(await shareOrSave(blob, 'a.mp4')).toBe('saved');
    expect(anchor.download).toBe('a.mp4');
    expect(click).toHaveBeenCalledOnce();

    vi.stubGlobal('navigator', { share: async () => { throw new Error('boom'); }, canShare: () => true });
    expect(await shareOrSave(blob, 'b.mp4')).toBe('saved');
    expect(anchor.download).toBe('b.mp4');
  });
});

describe('requestPersistence', () => {
  it('returns false without the API and never throws', async () => {
    vi.stubGlobal('navigator', {});
    expect(await requestPersistence()).toBe(false);
    vi.stubGlobal('navigator', { storage: { persist: async () => { throw new Error('x'); } } });
    expect(await requestPersistence()).toBe(false);
  });
  it('skips the prompt when already persisted, else asks', async () => {
    const persist = vi.fn(async () => true);
    vi.stubGlobal('navigator', { storage: { persisted: async () => true, persist } });
    expect(await requestPersistence()).toBe(true);
    expect(persist).not.toHaveBeenCalled();
    vi.stubGlobal('navigator', { storage: { persisted: async () => false, persist } });
    expect(await requestPersistence()).toBe(true);
    expect(persist).toHaveBeenCalledOnce();
  });
});

describe('registerSw', () => {
  it('does nothing in dev or without service worker support', () => {
    const register = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { serviceWorker: { register } });
    registerSw('dev');
    expect(register).not.toHaveBeenCalled();
    vi.stubGlobal('navigator', {});
    expect(() => registerSw('live')).not.toThrow();
  });
  it('registers ./sw.js with scope ./ outside dev, and swallows failures', async () => {
    const register = vi.fn(() => Promise.reject(new Error('nope')));
    vi.stubGlobal('navigator', { serviceWorker: { register } });
    vi.stubGlobal('document', { readyState: 'complete' });
    registerSw('preview');
    expect(register).toHaveBeenCalledWith('./sw.js', { scope: './' });
    await new Promise((r) => setTimeout(r, 0)); // no unhandled rejection
  });
});

describe('recordClip repackaging', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const fixture = (f: string) => new Uint8Array(readFileSync(join(here, 'fixtures', f)));

  /** A MediaRecorder stand-in that emits the given bytes in three chunks, then stops. */
  function stubRecorder(bytes: Uint8Array, mimeType: string) {
    class FakeRecorder {
      static isTypeSupported(m: string) { return m === mimeType; }
      mimeType: string;
      state = 'inactive';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(_s: unknown, opts: { mimeType?: string }) { this.mimeType = opts.mimeType ?? ''; }
      start() { this.state = 'recording'; }
      stop() {
        this.state = 'inactive';
        const a = Math.floor(bytes.length / 3);
        for (const part of [bytes.subarray(0, a), bytes.subarray(a, 2 * a), bytes.subarray(2 * a)]) {
          this.ondataavailable?.({ data: new Blob([part as BlobPart]) });
        }
        this.onstop?.();
      }
    }
    class FakeCanvas { captureStream() { return undefined; } }
    class FakeStream { constructor(public tracks: unknown[]) {} }
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    vi.stubGlobal('HTMLCanvasElement', FakeCanvas);
    vi.stubGlobal('MediaStream', FakeStream);
    const track = { stop: vi.fn() };
    return { captureStream: () => ({ getVideoTracks: () => [track] }) } as unknown as HTMLCanvasElement;
  }

  const kinds = (b: Uint8Array) => {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const out: string[] = [];
    for (let p = 0; p + 8 <= b.length; p += dv.getUint32(p)) out.push(String.fromCharCode(...b.subarray(p + 4, p + 8)));
    return out;
  };

  it('turns a fragmented mp4 recording into ftyp, moov, mdat', async () => {
    const input = fixture('frag-av.mp4');
    expect(kinds(input)).toContain('moof');
    const canvas = stubRecorder(input, 'video/mp4;codecs=avc1.42E01E,mp4a.40.2');
    const blob = await recordClip(canvas, null, 5);
    expect(blob.type).toBe('video/mp4');
    expect(kinds(new Uint8Array(await blob.arrayBuffer()))).toEqual(['ftyp', 'moov', 'mdat']);
  });

  it('adds a Duration to a webm recording', async () => {
    const input = fixture('rec.webm');
    const canvas = stubRecorder(input, 'video/webm;codecs=vp9,opus');
    const blob = await recordClip(canvas, null, 5);
    expect(blob.type).toBe('video/webm');
    expect(blob.size).toBeGreaterThan(input.length);
  });

  it('resolves the original bytes when the recording is not a recognisable file', async () => {
    const garbage = Uint8Array.from({ length: 3000 }, (_, i) => (i * 37) & 0xff);
    const canvas = stubRecorder(garbage, 'video/mp4');
    const blob = await recordClip(canvas, null, 5);
    expect(blob.type).toBe('video/mp4');
    expect(Buffer.from(await blob.arrayBuffer()).equals(Buffer.from(garbage))).toBe(true);
  });

  it('still rejects an empty recording', async () => {
    const canvas = stubRecorder(new Uint8Array(0), 'video/mp4');
    await expect(recordClip(canvas, null, 5)).rejects.toThrow('empty clip');
  });
});

/**
 * A Web Audio stream whose context clock does not advance (no audio device, audio focus lost)
 * yields no samples. Chrome's MP4 muxer then holds the video back waiting for audio and the
 * clip comes out ~1-2 s instead of 6 s. audioStalled() detects that so the clip goes video-only.
 */
describe('audioStalled', () => {
  afterEach(() => vi.unstubAllGlobals());

  interface ProbeLog { started: number; stopped: number; timeslice?: number; mime?: string; tracks: unknown[] }

  /**
   * A MediaRecorder stand-in. `chunkSize(i)` is the size of the i-th timeslice chunk
   * (0 = a stalled source). `supported` decides isTypeSupported.
   */
  function stubProbeRecorder(opts: {
    chunkSize: (i: number) => number;
    supported?: (m: string) => boolean;
    throwOnStart?: boolean;
    throwOnCreate?: boolean;
  }): ProbeLog {
    const log: ProbeLog = { started: 0, stopped: 0, tracks: [] };
    class FakeRecorder {
      static isTypeSupported(m: string) { return (opts.supported ?? ((x) => x.startsWith('audio/webm')))(m); }
      state = 'inactive';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private timer: ReturnType<typeof setInterval> | null = null;
      private i = 0;
      constructor(s: { tracks: unknown[] }, o: { mimeType?: string }) {
        if (opts.throwOnCreate) throw new Error('NotSupportedError');
        log.mime = o.mimeType;
        log.tracks = s.tracks;
      }
      start(ts?: number) {
        if (opts.throwOnStart) throw new Error('InvalidStateError');
        log.started++;
        log.timeslice = ts;
        this.state = 'recording';
        this.timer = setInterval(() => {
          this.ondataavailable?.({ data: new Blob([new Uint8Array(opts.chunkSize(this.i++))]) });
        }, ts ?? 50);
      }
      stop() {
        if (this.state === 'inactive') return;
        log.stopped++;
        this.state = 'inactive';
        if (this.timer) clearInterval(this.timer);
        this.ondataavailable?.({ data: new Blob([new Uint8Array(opts.chunkSize(this.i++))]) });
        setTimeout(() => this.onstop?.(), 0);
      }
    }
    class FakeStream { constructor(public tracks: unknown[]) {} }
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    vi.stubGlobal('MediaStream', FakeStream);
    return log;
  }

  const audioTrack = () => ({ kind: 'audio', stop: vi.fn(), readyState: 'live' });
  const streamOf = (...tracks: ReturnType<typeof audioTrack>[]) =>
    ({ getAudioTracks: () => tracks }) as unknown as MediaStream;

  it('a stream whose recorder never yields a byte is stalled', async () => {
    const log = stubProbeRecorder({ chunkSize: () => 0 });
    expect(await audioStalled(streamOf(audioTrack()), 120)).toBe(true);
    expect(log.started).toBe(1);
    expect(log.stopped).toBe(1);
    expect(log.mime).toMatch(/^audio\/webm/);
    expect(log.timeslice).toBeGreaterThan(0);
    expect(log.timeslice).toBeLessThan(120);
  });

  it('a stream that yields audio bytes is not stalled', async () => {
    const log = stubProbeRecorder({ chunkSize: () => 200 });
    expect(await audioStalled(streamOf(audioTrack()), 300)).toBe(false);
    expect(log.stopped).toBe(1);
  });

  it('stops early on the first audio bytes (does not wait the whole window)', async () => {
    stubProbeRecorder({ chunkSize: () => 200 });
    const t0 = Date.now();
    expect(await audioStalled(streamOf(audioTrack()), 5000)).toBe(false);
    expect(Date.now() - t0).toBeLessThan(1500);
  });

  it('bytes that arrive only late in the window still count as live', async () => {
    stubProbeRecorder({ chunkSize: (i) => (i >= 3 ? 50 : 0) });
    expect(await audioStalled(streamOf(audioTrack()), 400)).toBe(false);
  });

  it('bytes only in the flush at stop() count as live (a slow encoder, not a dead source)', async () => {
    stubProbeRecorder({ chunkSize: () => 0 });
    // every timeslice chunk is empty, but the final flush at stop() carries data
    const R = (globalThis as any).MediaRecorder;
    const origStop = R.prototype.stop;
    R.prototype.stop = function (this: any) {
      this.ondataavailable = ((orig) => (e: { data: Blob }) => orig?.({ data: new Blob([new Uint8Array(30)]) }))(this.ondataavailable);
      origStop.call(this);
    };
    expect(await audioStalled(streamOf(audioTrack()), 150)).toBe(false);
  });

  it('never stops the game audio tracks', async () => {
    stubProbeRecorder({ chunkSize: () => 0 });
    const t = audioTrack();
    await audioStalled(streamOf(t), 100);
    expect(t.stop).not.toHaveBeenCalled();
  });

  it('records only the audio tracks of the stream', async () => {
    const log = stubProbeRecorder({ chunkSize: () => 10 });
    const a = audioTrack();
    await audioStalled(streamOf(a), 200);
    expect(log.tracks).toEqual([a]);
  });

  it('no stream or no audio track: not stalled (nothing to drop) and no recorder made', async () => {
    const log = stubProbeRecorder({ chunkSize: () => 0 });
    expect(await audioStalled(null, 100)).toBe(false);
    expect(await audioStalled(streamOf(), 100)).toBe(false);
    expect(log.started).toBe(0);
  });

  it('unknown when the browser cannot record audio-only webm: keeps the audio (not stalled)', async () => {
    // MP4 audio recorders may buffer until stop(), so an empty timeslice there proves nothing
    const log = stubProbeRecorder({ chunkSize: () => 0, supported: (m) => m.startsWith('audio/mp4') || m.startsWith('video/') });
    expect(await audioStalled(streamOf(audioTrack()), 100)).toBe(false);
    expect(log.started).toBe(0);
  });

  it('unknown when MediaRecorder is missing: not stalled', async () => {
    vi.stubGlobal('MediaRecorder', undefined);
    expect(await audioStalled(streamOf(audioTrack()), 100)).toBe(false);
  });

  it('isTypeSupported throwing: not stalled', async () => {
    stubProbeRecorder({ chunkSize: () => 0, supported: () => { throw new Error('boom'); } });
    expect(await audioStalled(streamOf(audioTrack()), 100)).toBe(false);
  });

  it('a recorder that throws on create or start: not stalled, no throw', async () => {
    stubProbeRecorder({ chunkSize: () => 0, throwOnCreate: true });
    expect(await audioStalled(streamOf(audioTrack()), 100)).toBe(false);
    const log = stubProbeRecorder({ chunkSize: () => 0, throwOnStart: true });
    expect(await audioStalled(streamOf(audioTrack()), 100)).toBe(false);
    expect(log.started).toBe(0);
  });

  it('a recorder error during the probe: not stalled', async () => {
    stubProbeRecorder({ chunkSize: () => 0 });
    const R = (globalThis as any).MediaRecorder;
    const origStart = R.prototype.start;
    R.prototype.start = function (this: any, ts?: number) {
      origStart.call(this, ts);
      setTimeout(() => this.onerror?.(), 10);
    };
    expect(await audioStalled(streamOf(audioTrack()), 2000)).toBe(false);
  });

  it('a recorder whose onstop never fires still resolves (stalled verdict from the window)', async () => {
    stubProbeRecorder({ chunkSize: () => 0 });
    const R = (globalThis as any).MediaRecorder;
    R.prototype.stop = function (this: any) { this.state = 'inactive'; clearInterval(this.timer); };
    const t0 = Date.now();
    expect(await audioStalled(streamOf(audioTrack()), 100)).toBe(true);
    expect(Date.now() - t0).toBeLessThan(1500);
  });
});
