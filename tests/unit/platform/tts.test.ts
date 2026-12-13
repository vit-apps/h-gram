import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createTts, pickHebrewVoice, isHebrewVoice } from '../../../src/platform/tts';
import type { ContentItem } from '../../../src/core/types';

const voice = (lang: string, localService = false) => ({ lang, name: lang, localService }) as SpeechSynthesisVoice;

class FakeUtterance {
  text: string; lang = ''; voice: unknown = null; rate = 1;
  onend: (() => void) | null = null; onerror: (() => void) | null = null;
  constructor(text: string) { this.text = text; }
}

function installSynth(voices: SpeechSynthesisVoice[], opts: { autoEnd?: boolean } = {}) {
  const spoken: FakeUtterance[] = [];
  const listeners: Record<string, Array<() => void>> = {};
  const synth = {
    getVoices: () => voices,
    speak: vi.fn((u: FakeUtterance) => { spoken.push(u); if (opts.autoEnd !== false) queueMicrotask(() => u.onend?.()); }),
    cancel: vi.fn(),
    addEventListener: (t: string, cb: () => void) => { (listeners[t] ??= []).push(cb); },
  };
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  return { synth, spoken, voices, fire: (t: string) => (listeners[t] ?? []).forEach((cb) => cb()) };
}

const item = (over: Partial<ContentItem> = {}): ContentItem =>
  ({ id: 'w-1', kind: 'word', text: 'שולחן', speak: 'שֻׁלְחָן', grade: 2, biome: 'meadow', tags: ['basic'], source: 'builtin', ...over }) as ContentItem;

beforeEach(() => { vi.useRealTimers(); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('voice selection', () => {
  it('recognises he, he-IL, he_IL and the legacy iw code only', () => {
    for (const l of ['he', 'he-IL', 'he_IL', 'iw-IL', 'HE-il']) expect(isHebrewVoice({ lang: l })).toBe(true);
    for (const l of ['en-US', 'hi-IN', 'hebrew', 'ar']) expect(isHebrewVoice({ lang: l })).toBe(false);
  });
  it('prefers a local he-IL voice, then any he-IL, then any Hebrew', () => {
    const a = voice('en-US'); const b = voice('iw-IL'); const c = voice('he-IL', false); const d = voice('he-IL', true);
    expect(pickHebrewVoice([a, b, c, d])).toBe(d);
    expect(pickHebrewVoice([a, b, c])).toBe(c);
    expect(pickHebrewVoice([a, b])).toBe(b);
    expect(pickHebrewVoice([a])).toBeUndefined();
  });
});

describe('createTts', () => {
  it('is unavailable and silent without speechSynthesis', async () => {
    const tts = createTts(async () => undefined, () => 1);
    expect(tts.available()).toBe(false);
    await expect(tts.say('שלום')).resolves.toBeUndefined();
    await expect(tts.sayItem(item())).resolves.toBeUndefined();
    expect(() => tts.cancel()).not.toThrow();
  });

  it('speaks with the Hebrew voice, item.speak and the settings rate', async () => {
    const he = voice('he-IL');
    const env = installSynth([voice('en-US'), he]);
    const tts = createTts(async () => undefined, () => 0.8);
    expect(tts.available()).toBe(true);
    await tts.sayItem(item());
    expect(env.spoken).toHaveLength(1);
    expect(env.spoken[0]!.text).toBe('שֻׁלְחָן');
    expect(env.spoken[0]!.voice).toBe(he);
    expect(env.spoken[0]!.rate).toBeCloseTo(0.8);
    expect(env.spoken[0]!.lang).toBe('he-IL');
  });

  it('falls back to item.text when there is no speak form, and clamps a silly rate', async () => {
    const env = installSynth([voice('he-IL')]);
    const tts = createTts(async () => undefined, () => 9);
    await tts.sayItem(item({ speak: undefined }));
    expect(env.spoken[0]!.text).toBe('שולחן');
    expect(env.spoken[0]!.rate).toBe(1.2);
  });

  it('stays silent (no English voice reading Hebrew) when no Hebrew voice exists', async () => {
    vi.useFakeTimers();
    const env = installSynth([voice('en-US')]);
    const tts = createTts(async () => undefined, () => 1);
    expect(tts.available()).toBe(false);
    const p = tts.say('שלום');
    await vi.advanceTimersByTimeAsync(1600); // the 1.5 s voice wait
    await p;
    expect(env.spoken).toHaveLength(0);
  });

  it('waits for voiceschanged (up to 1.5 s) before giving up', async () => {
    const voices: SpeechSynthesisVoice[] = [];
    const env = installSynth(voices);
    const tts = createTts(async () => undefined, () => 1);
    expect(tts.available()).toBe(false);
    const p = tts.say('שלום');
    voices.push(voice('he-IL'));
    env.fire('voiceschanged');
    await p;
    expect(env.spoken).toHaveLength(1);
    expect(tts.available()).toBe(true);
  });

  it('resolves via the safety timeout when the engine never fires end', async () => {
    vi.useFakeTimers();
    installSynth([voice('he-IL')], { autoEnd: false });
    const tts = createTts(async () => undefined, () => 1);
    let done = false;
    const p = tts.say('שלום').then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(100);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    await p;
    expect(done).toBe(true);
  });

  it('cancel() releases a pending say()', async () => {
    const env = installSynth([voice('he-IL')], { autoEnd: false });
    const tts = createTts(async () => undefined, () => 1);
    let done = false;
    const p = tts.say('שלום').then(() => { done = true; });
    await new Promise((r) => setTimeout(r, 5));
    expect(done).toBe(false);
    tts.cancel();
    await p;
    expect(done).toBe(true);
    expect(env.synth.cancel).toHaveBeenCalled();
  });

  it('plays a parent recording through <audio> instead of TTS', async () => {
    const env = installSynth([voice('he-IL')]);
    const played: string[] = [];
    class FakeAudio {
      onended: (() => void) | null = null; onerror: (() => void) | null = null;
      constructor(public src: string) { played.push(src); }
      play() { queueMicrotask(() => this.onended?.()); return Promise.resolve(); }
      pause() {}
    }
    vi.stubGlobal('Audio', FakeAudio);
    const created: Blob[] = []; const revoked: string[] = [];
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: (b: Blob) => { created.push(b); return 'blob:fake-1'; },
      revokeObjectURL: (u: string) => { revoked.push(u); },
    }));
    const blob = new Blob([new Uint8Array([1, 2, 3])]);
    const getBlob = vi.fn(async () => blob);
    const tts = createTts(getBlob, () => 1);
    await tts.sayItem(item({ audioId: 'rec-1' }));
    expect(getBlob).toHaveBeenCalledWith('rec-1');
    expect(played).toEqual(['blob:fake-1']);
    expect(revoked).toEqual(['blob:fake-1']);
    expect(env.spoken).toHaveLength(0);
  });

  it('falls back to TTS when the recording is missing', async () => {
    const env = installSynth([voice('he-IL')]);
    const tts = createTts(async () => undefined, () => 1);
    await tts.sayItem(item({ audioId: 'gone' }));
    expect(env.spoken).toHaveLength(1);
  });

  it('never throws when the audio lookup rejects', async () => {
    const env = installSynth([voice('he-IL')]);
    const tts = createTts(async () => { throw new Error('db'); }, () => 1);
    await expect(tts.sayItem(item({ audioId: 'x' }))).resolves.toBeUndefined();
    expect(env.spoken).toHaveLength(1);
  });
});

describe('late voices (Android Chrome returns [] on the first getVoices call)', () => {
  it('available() turns true when voices arrive later, with and without a voiceschanged event', async () => {
    vi.useFakeTimers();
    const all: SpeechSynthesisVoice[] = [];
    const env = installSynth(all);
    const tts = createTts(async () => undefined, () => 1);
    expect(tts.available()).toBe(false);
    vi.advanceTimersByTime(300);
    all.push(voice('he-IL'));
    // lazily re-queried even before the event arrives
    expect(tts.available()).toBe(true);
    env.fire('voiceschanged');
    expect(tts.available()).toBe(true);
  });

  it('onVoicesChanged fires on voiceschanged (even when a voice already existed) and can be unsubscribed', () => {
    const all: SpeechSynthesisVoice[] = [voice('en-US')];
    const env = installSynth(all);
    const tts = createTts(async () => undefined, () => 1);
    const cb = vi.fn();
    const off = tts.onVoicesChanged(cb);
    all.push(voice('he-IL'));
    env.fire('voiceschanged');
    expect(cb).toHaveBeenCalledTimes(1);
    expect(tts.available()).toBe(true);
    off();
    env.fire('voiceschanged');
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('a throwing subscriber does not break the others', () => {
    const env = installSynth([]);
    const tts = createTts(async () => undefined, () => 1);
    const ok = vi.fn();
    tts.onVoicesChanged(() => { throw new Error('boom'); });
    tts.onVoicesChanged(ok);
    expect(() => env.fire('voiceschanged')).not.toThrow();
    expect(ok).toHaveBeenCalledTimes(1);
  });

  it('with a fake synth that fills voices after a delay, the listener sees the change', async () => {
    vi.useFakeTimers();
    const all: SpeechSynthesisVoice[] = [];
    const env = installSynth(all);
    const tts = createTts(async () => undefined, () => 1);
    const seen: boolean[] = [];
    tts.onVoicesChanged(() => seen.push(tts.available()));
    setTimeout(() => { all.push(voice('he-IL')); env.fire('voiceschanged'); }, 800);
    expect(tts.available()).toBe(false);
    vi.advanceTimersByTime(900);
    expect(seen).toEqual([true]);
    expect(tts.available()).toBe(true);
  });

  it('onVoicesChanged is a harmless no-op without speechSynthesis', () => {
    const tts = createTts(async () => undefined, () => 1);
    const off = tts.onVoicesChanged(() => undefined);
    expect(typeof off).toBe('function');
    expect(() => off()).not.toThrow();
  });
});
