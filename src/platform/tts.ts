/**
 * Text-to-speech.
 *  - Picks a Hebrew voice (lang he / he-IL, or the legacy Android code iw).
 *    Voices load asynchronously: we wait for `voiceschanged` for up to 1.5 s.
 *  - A parent recording (item.audioId) is played through an <audio> element
 *    and overrides TTS; if it is missing or fails, TTS is the fallback.
 *  - Never throws, always resolves (Android Chrome sometimes never fires
 *    `end`, so every wait has a safety timeout).
 */
import type { ContentItem, Tts } from '../core/types';

const VOICE_WAIT_MS = 1500;

export function isHebrewVoice(v: { lang: string }): boolean {
  return /^(he|iw)([-_]|$)/i.test(v.lang);
}

/** Prefer exact he-IL, then a local (offline) voice, then any Hebrew voice. */
export function pickHebrewVoice<T extends { lang: string; localService?: boolean }>(voices: readonly T[]): T | undefined {
  const he = voices.filter(isHebrewVoice);
  return (
    he.find((v) => /^he[-_]il$/i.test(v.lang) && v.localService) ??
    he.find((v) => /^he[-_]il$/i.test(v.lang)) ??
    he.find((v) => v.localService) ??
    he[0]
  );
}

export function createTts(getAudioBlob: (id: string) => Promise<Blob | undefined>, rate: () => number): Tts {
  const synth: SpeechSynthesis | undefined =
    typeof speechSynthesis !== 'undefined' ? speechSynthesis : undefined;

  let voice: SpeechSynthesisVoice | undefined;
  let voicesReady: Promise<void>;
  /** Resolvers of everything currently playing, so cancel() can release them. */
  const pending = new Set<() => void>();

  const refreshVoice = () => {
    try {
      voice = pickHebrewVoice(synth?.getVoices() ?? []);
    } catch {
      voice = undefined;
    }
  };

  if (synth) {
    refreshVoice();
    voicesReady = new Promise<void>((resolve) => {
      if (voice) return resolve();
      const timer = setTimeout(resolve, VOICE_WAIT_MS);
      try {
        // Also keeps the choice fresh if a voice pack finishes installing later.
        synth.addEventListener('voiceschanged', () => {
          refreshVoice();
          if (voice) { clearTimeout(timer); resolve(); }
        });
      } catch {
        /* very old browsers: the timeout covers it */
      }
    });
  } else {
    voicesReady = Promise.resolve();
  }

  const clampRate = () => {
    const r = Number(rate());
    return Number.isFinite(r) ? Math.min(1.2, Math.max(0.6, r)) : 0.9;
  };

  /** Resolve when `start` has finished, or after `ms`, or when cancel() is called. */
  const track = (start: (done: () => void) => void, ms: number): Promise<void> =>
    new Promise<void>((resolve) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const done = () => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        pending.delete(done);
        resolve();
      };
      pending.add(done);
      timer = setTimeout(done, ms);
      try { start(done); } catch { done(); }
    });

  let currentAudio: HTMLAudioElement | null = null;

  async function say(text: string): Promise<void> {
    if (!synth || !text.trim() || typeof SpeechSynthesisUtterance === 'undefined') return;
    await voicesReady;
    if (!voice) refreshVoice();
    if (!voice) return; // no Hebrew voice: stay silent rather than read Hebrew with an English voice
    const v = voice;
    const r = clampRate();
    cancel();
    const ms = 4000 + (text.length * 160) / r;
    await track((done) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = v.lang || 'he-IL';
      u.voice = v;
      u.rate = r;
      u.onend = done;
      u.onerror = done;
      synth.speak(u);
    }, ms);
  }

  async function playRecording(blob: Blob): Promise<boolean> {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function' || typeof Audio === 'undefined') return false;
    const url = URL.createObjectURL(blob);
    let ok = true;
    try {
      await track((done) => {
        const el = new Audio(url);
        currentAudio = el;
        el.onended = done;
        el.onerror = () => { ok = false; done(); };
        const p = el.play();
        if (p && typeof p.catch === 'function') p.catch(() => { ok = false; done(); });
      }, 60_000);
    } finally {
      currentAudio = null;
      URL.revokeObjectURL(url);
    }
    return ok;
  }

  function cancel(): void {
    try { synth?.cancel(); } catch { /* ignore */ }
    try { currentAudio?.pause(); } catch { /* ignore */ }
    for (const done of [...pending]) done();
  }

  return {
    available() {
      if (!voice) refreshVoice();
      return voice !== undefined;
    },

    say,

    async sayItem(item: ContentItem): Promise<void> {
      try {
        if (item.audioId) {
          const blob = await getAudioBlob(item.audioId).catch(() => undefined);
          if (blob && (await playRecording(blob))) return;
        }
        await say(item.speak ?? item.text);
      } catch {
        /* never throw into the UI */
      }
    },

    cancel,
  };
}
