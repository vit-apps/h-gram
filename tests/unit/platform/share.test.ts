import { describe, it, expect, vi, afterEach } from 'vitest';
import { pickClipMimeType, shareOrSave, CLIP_MIME_CANDIDATES } from '../../../src/platform/share';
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
