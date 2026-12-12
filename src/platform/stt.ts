/**
 * Speech recognition (Chrome's webkitSpeechRecognition, he-IL). Used only by
 * the scripted "broken AI" exercise; it never grades. Parent switch: enabled().
 * listenOnce never throws and always resolves ('' when nothing was heard).
 */
import type { Stt } from '../core/types';

interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => RecognitionLike;

function ctor(): RecognitionCtor | undefined {
  const g = globalThis as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
}

export function createStt(enabled: () => boolean): Stt {
  let active: (() => void) | null = null;

  return {
    available() {
      return enabled() && ctor() !== undefined;
    },

    listenOnce(timeoutMs: number): Promise<string> {
      const Ctor = ctor();
      if (!enabled() || !Ctor) return Promise.resolve('');
      active?.(); // only one listener at a time

      return new Promise<string>((resolve) => {
        let rec: RecognitionLike;
        let transcript = '';
        let finished = false;
        let timer: ReturnType<typeof setTimeout> | undefined;

        const finish = () => {
          if (finished) return;
          finished = true;
          if (timer) clearTimeout(timer);
          if (active === finish) active = null;
          try { rec.abort(); } catch { /* already stopped */ }
          resolve(transcript.trim());
        };

        try {
          rec = new Ctor();
          rec.lang = 'he-IL';
          rec.continuous = false;
          rec.interimResults = false;
          rec.maxAlternatives = 1;
          rec.onresult = (e) => {
            try {
              const first = e.results[0]?.[0];
              if (first) transcript = first.transcript;
            } catch { /* ignore a malformed result */ }
            finish();
          };
          rec.onerror = finish; // no-speech, not-allowed, network ...
          rec.onend = finish;
          active = finish;
          timer = setTimeout(finish, Math.max(500, timeoutMs));
          rec.start();
        } catch {
          finish();
        }
      });
    },
  };
}
