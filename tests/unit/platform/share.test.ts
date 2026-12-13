import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { pickClipMimeType, shareOrSave, recordClip, CLIP_MIME_CANDIDATES } from '../../../src/platform/share';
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
