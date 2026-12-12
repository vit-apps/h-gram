import { describe, it, expect, vi, afterEach } from 'vitest';
import { createStt } from '../../../src/platform/stt';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

type Behaviour = 'result' | 'error' | 'silent' | 'throw-on-start';
function install(behaviour: Behaviour, transcript = 'שולחן') {
  const instances: any[] = [];
  class FakeRec {
    lang = ''; continuous = true; interimResults = true; maxAlternatives = 5;
    onresult: any = null; onerror: any = null; onend: any = null;
    abort = vi.fn(); stop = vi.fn();
    constructor() { instances.push(this); }
    start() {
      if (behaviour === 'throw-on-start') throw new Error('not allowed');
      if (behaviour === 'result') queueMicrotask(() => { this.onresult?.({ results: [[{ transcript }]] }); this.onend?.(); });
      if (behaviour === 'error') queueMicrotask(() => { this.onerror?.({ error: 'not-allowed' }); this.onend?.(); });
    }
  }
  vi.stubGlobal('webkitSpeechRecognition', FakeRec);
  return instances;
}

describe('createStt', () => {
  it('is unavailable without the API or when the parent switch is off', async () => {
    expect(createStt(() => true).available()).toBe(false);
    install('result');
    expect(createStt(() => true).available()).toBe(true);
    const off = createStt(() => false);
    expect(off.available()).toBe(false);
    await expect(off.listenOnce(1000)).resolves.toBe('');
  });

  it('returns the transcript, configured for he-IL single shot', async () => {
    const inst = install('result', '  שולחן ');
    expect(await createStt(() => true).listenOnce(3000)).toBe('שולחן');
    expect(inst[0].lang).toBe('he-IL');
    expect(inst[0].continuous).toBe(false);
    expect(inst[0].interimResults).toBe(false);
    expect(inst[0].maxAlternatives).toBe(1);
  });

  it('resolves empty on error, on start() throwing, and on timeout', async () => {
    install('error');
    expect(await createStt(() => true).listenOnce(3000)).toBe('');
    install('throw-on-start');
    expect(await createStt(() => true).listenOnce(3000)).toBe('');
    vi.useFakeTimers();
    const inst = install('silent');
    const p = createStt(() => true).listenOnce(2000);
    await vi.advanceTimersByTimeAsync(2100);
    expect(await p).toBe('');
    expect(inst[0].abort).toHaveBeenCalled();
  });
});
