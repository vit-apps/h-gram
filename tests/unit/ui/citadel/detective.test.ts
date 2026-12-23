// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../../src/app/contracts';
import { createStore } from '../../../../src/app/store';
import { createContentRegistry } from '../../../../src/content/registry';
import { newProgress } from '../../../../src/core/mastery';
import { createRng } from '../../../../src/core/rng';
import { createInitialState } from '../../../../src/core/state';
import type { CitadelTier, CitadelWordOutcome, ContentItem, SaveState } from '../../../../src/core/types';
import { CITADEL_DETECTIVE as T } from '../../../../src/i18n/citadel/detective';
import { CASE_CLOSED_MS, createDetectiveStation, REVEAL_MS } from '../../../../src/ui/screens/citadel/detective';
import type { StationEnv, StationUi } from '../../../../src/ui/screens/citadel/station-api';

const content = createContentRegistry();
const NOW = Date.UTC(2026, 11, 23, 10);

function makeState(): SaveState {
  const s = createInitialState(NOW, { size: [1, 1, 1], blocks: '', avatar: { x: 0, z: 0 } });
  for (const it of content.all()) if (it.kind === 'sentence') s.progress[it.id] = { ...newProgress(NOW), correct: 2, seen: 2 };
  return s;
}

interface Harness {
  ui: StationUi;
  stage: HTMLElement;
  sfx: string[];
  records: { id: string; outcome: CitadelWordOutcome }[];
  finished: { completed: boolean; correctWords: number }[];
  lanterns: () => number;
  keyboardCalls: boolean[];
}

let stage: HTMLElement;

function start(tier: CitadelTier, seed = 5, lanterns = 3): Harness {
  const sfx: string[] = [];
  const records: Harness['records'] = [];
  const finished: Harness['finished'] = [];
  const keyboardCalls: boolean[] = [];
  let left = lanterns;
  const ctx = {
    channel: 'dev',
    store: createStore(makeState(), async () => undefined),
    content,
    rng: createRng(3),
    audio: { unlock: () => undefined, sfx: (n: string) => { sfx.push(n); }, music: () => undefined, setVolumes: () => undefined, stream: () => null },
    now: () => NOW,
    toast: () => undefined,
  } as unknown as AppCtx;
  const env: StationEnv = {
    ctx, stage, station: 'detective', tier, seed,
    keyboard: (on) => { keyboardCalls.push(on); },
    lanterns: () => left,
    loseLantern: () => { left = Math.max(0, left - 1); return left; },
    record: (item: ContentItem, outcome) => { records.push({ id: item.id, outcome }); },
    fuse: () => undefined,
    finish: (r) => { finished.push({ completed: r.completed, correctWords: r.correctWords }); },
  };
  const ui = createDetectiveStation(env);
  return { ui, stage, sfx, records, finished, lanterns: () => left, keyboardCalls };
}

function el(id: string): HTMLElement | null { return stage.querySelector<HTMLElement>(`[data-testid="${id}"]`); }
function tap(id: string): void {
  const e = el(id);
  if (!e) throw new Error(`no element ${id}`);
  e.click();
}
function tapAll(ui: StationUi): void { for (const t of ui.solution()) tap(t.testid); }
const words = (): HTMLElement[] => [...stage.querySelectorAll<HTMLElement>('.dt-word')];
const text = (id: string): string => el(id)?.textContent ?? '';

beforeEach(() => {
  vi.useFakeTimers();
  stage = document.createElement('div');
  document.body.appendChild(stage);
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

function expectClean(): void {
  expect(stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
  expect(/[A-Za-z]/.test(stage.textContent ?? '')).toBe(false);
  stage.querySelectorAll('[aria-label], [title], [alt], [placeholder]').forEach((e) => {
    for (const a of ['aria-label', 'title', 'alt', 'placeholder']) expect(/[A-Za-z]/.test(e.getAttribute(a) ?? '')).toBe(false);
  });
  stage.querySelectorAll('button').forEach((b) => expect(b.getAttribute('data-testid')).toBeTruthy());
}

describe('detective station: structure', () => {
  it('renders a Hebrew-only note of buttons, no inputs, every button with a test id, no phone keyboard asked', () => {
    for (const tier of ['stone', 'iron', 'diamond'] as const) {
      const hz = start(tier);
      expectClean();
      expect(el('ct-detective')?.dataset.tier).toBe(tier);
      expect(words().length).toBeGreaterThan(6);
      for (const w of words()) expect(w.getAttribute('data-testid')).toMatch(/^dt-word-\d+-\d+$/);
      expect(hz.keyboardCalls).toEqual([]);
      hz.ui.dispose();
      expect(stage.children.length).toBe(0);
    }
  });

  it('is deterministic from the seed and varies between seeds', () => {
    const a = start('stone', 7); const ta = stage.textContent; a.ui.dispose();
    const b = start('stone', 7); const tb = stage.textContent; b.ui.dispose();
    expect(ta).toBe(tb);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 8; seed++) { const h = start('stone', seed); seen.add(el('dt-note')!.textContent ?? ''); h.ui.dispose(); }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('the keyboard and the edit panel appear only while a word is being fixed', () => {
    const hz = go('stone');
    expect(el('dt-edit')?.hasAttribute('hidden')).toBe(true);
    expect(el('keyboard')?.closest('[hidden]')).not.toBeNull();
    tap(hz.ui.solution()[0]!.testid);
    expect(el('dt-edit')?.hasAttribute('hidden')).toBe(false);
    expect(el('keyboard')?.closest('[hidden]')).toBeNull();
    tap('dt-cancel');
    expect(el('dt-edit')?.hasAttribute('hidden')).toBe(true);
  });
});

let current: StationUi | null = null;
function go(tier: CitadelTier, seed = 5, lanterns = 3): Harness {
  const hz = start(tier, seed, lanterns);
  current = hz.ui;
  return hz;
}

describe('stone tier', () => {
  it('shows "two errors" and the counter, then closes the case with real taps and records produced', async () => {
    const hz = go('stone');
    expect(text('dt-counter')).toContain(T.errorCount(2));
    expect(text('dt-counter')).toContain(T.caught(0, 2));
    expect(el('dt-done')).toBeNull();

    tapAll(hz.ui);
    expect(text('dt-counter')).toContain(T.caught(1, 2));
    expect(stage.querySelectorAll('.dt-word.is-caught').length).toBe(1);
    expect(stage.querySelector('.dt-stamp')?.textContent).toBe(T.stampCaught);
    expect(hz.finished).toEqual([]);

    tapAll(hz.ui);
    expect(text('dt-counter')).toContain(T.caught(2, 2));
    expect(el('dt-case-closed')?.hasAttribute('hidden')).toBe(false);
    expect(hz.sfx).toContain('case-closed');
    expect(hz.finished).toEqual([]);
    await vi.advanceTimersByTimeAsync(CASE_CLOSED_MS + 50);
    expect(hz.finished).toEqual([{ completed: true, correctWords: 2 }]);
    expect(hz.lanterns()).toBe(3);
    expect(hz.records.length).toBeGreaterThanOrEqual(1);
    expect(hz.records.every((r) => r.outcome === 'produced')).toBe(true);
    expect(new Set(hz.records.map((r) => r.id)).size).toBe(hz.records.length);
    expectClean();
  });

  it('the fixed word shows the right spelling', () => {
    const hz = go('stone');
    const first = hz.ui.solution()[0]!.testid;
    const before = el(first)!.textContent;
    tapAll(hz.ui);
    expect(el(first)!.textContent).not.toBe(before);
    expect(el(first)!.textContent).toContain(T.stampCaught);
  });

  it('a tap on a correct word blows out a lantern; the same word twice costs once', () => {
    const hz = go('stone');
    const w = hz.ui.wrongTap()!;
    expect(w).not.toBeNull();
    tap(w.testid);
    expect(hz.lanterns()).toBe(2);
    expect(el(w.testid)!.dataset.state).toBe('cleared');
    expect(text('dt-msg')).toBe(T.rightWord);
    tap(w.testid);
    expect(hz.lanterns()).toBe(2);
    expect(hz.ui.wrongTap()!.testid).not.toBe(w.testid);
    expect(hz.sfx).toContain('wrong');
  });

  it('a correct word accused does not write a mastery record', () => {
    const hz = go('stone');
    tap(hz.ui.wrongTap()!.testid);
    expect(hz.records).toEqual([]);
  });

  it('first wrong fix is free with a hint, the second costs a lantern and shows the answer', async () => {
    const hz = go('stone');
    const id = hz.ui.solution()[0]!.testid;
    tap(id);
    tap('key-ז'); tap('key-submit');
    expect(hz.lanterns()).toBe(3);
    expect(text('dt-msg')).toBe(T.wrongFix);
    expect(el(id)!.dataset.state).toBe('open');
    tap('key-submit');
    expect(hz.lanterns()).toBe(2);
    expect(text('dt-msg')).toBe(T.revealed);
    expect(el(id)!.dataset.state).toBe('helped');
    expect(el(id)!.querySelector('.dt-stamp')?.textContent).toBe(T.stampHelped);
    // the other error is fixed: the case closes, the sentence with the helped word records a miss
    tapAll(hz.ui);
    await vi.advanceTimersByTimeAsync(CASE_CLOSED_MS + 50);
    expect(hz.finished).toEqual([{ completed: true, correctWords: 1 }]);
    expect(hz.records.some((r) => r.outcome === 'wrong')).toBe(true);
  });

  it('backspace removes the last typed letter; submit is disabled while nothing is typed', () => {
    const hz = go('stone');
    tap(hz.ui.solution()[0]!.testid);
    const submit = el('key-submit') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    tap('key-ב'); tap('key-ג');
    expect(el('dt-edit-text')!.dataset.typed).toBe('בג');
    expect(submit.disabled).toBe(false);
    tap('key-backspace');
    expect(el('dt-edit-text')!.dataset.typed).toBe('ב');
    tap('key-backspace');
    expect(el('dt-edit-text')!.dataset.typed).toBe('');
    expect(submit.disabled).toBe(true);
  });

  it('solution() from a half typed word backspaces a wrong prefix and types the rest', () => {
    const hz = go('stone');
    tap(hz.ui.solution()[0]!.testid);
    tap('key-ז');
    const taps = hz.ui.solution().map((t) => t.testid);
    expect(taps[0]).toBe('key-backspace');
    expect(taps[taps.length - 1]).toBe('key-submit');
    for (const t of taps) tap(t);
    expect(stage.querySelectorAll('.dt-word.is-caught').length).toBe(1);
  });

  it('onText from the host fills the typed text', () => {
    const hz = go('stone');
    tap(hz.ui.solution()[0]!.testid);
    hz.ui.onText?.('אבג');
    expect(el('dt-edit-text')!.dataset.typed).toBe('אבג');
  });

  it('tapping the selected word again, or the cancel button, closes the edit without a cost', () => {
    const hz = go('stone');
    const id = hz.ui.solution()[0]!.testid;
    tap(id);
    tap(id);
    expect(el('dt-edit')?.hasAttribute('hidden')).toBe(true);
    tap(id);
    tap('dt-cancel');
    expect(el('dt-edit')?.hasAttribute('hidden')).toBe(true);
    expect(hz.lanterns()).toBe(3);
  });

  it('running out of lanterns reveals the errors and ends the run as not completed', async () => {
    const hz = go('stone', 5, 1);
    tap(hz.ui.wrongTap()!.testid);
    expect(hz.lanterns()).toBe(0);
    expect(stage.querySelectorAll('.dt-word.is-missed').length).toBe(2);
    expect(text('dt-msg')).toBe(T.lanternsOut);
    expect(hz.ui.solution()).toEqual([]);
    await vi.advanceTimersByTimeAsync(REVEAL_MS + 50);
    expect(hz.finished).toEqual([{ completed: false, correctWords: 0 }]);
    // nothing was attempted, so nothing is recorded as a miss
    expect(hz.records).toEqual([]);
  });

  it('a sentence the child tried and failed is recorded as a miss when the lanterns run out', async () => {
    const hz = go('stone', 5, 1);
    tap(hz.ui.solution()[0]!.testid);
    tap('key-ז'); tap('key-submit');
    tap('key-submit'); // second wrong: lantern 0
    expect(hz.lanterns()).toBe(0);
    expect(hz.records.some((r) => r.outcome === 'wrong')).toBe(true);
    await vi.advanceTimersByTimeAsync(REVEAL_MS + 50);
    expect(hz.finished).toHaveLength(1);
    expect(hz.finished[0]!.completed).toBe(false);
  });

  it('dispose cancels the pending finish', async () => {
    const hz = go('stone');
    tapAll(hz.ui); tapAll(hz.ui);
    hz.ui.dispose();
    await vi.advanceTimersByTimeAsync(CASE_CLOSED_MS + REVEAL_MS);
    expect(hz.finished).toEqual([]);
  });
});

describe('iron tier', () => {
  it('shows the count of three, has one decoy whose tap costs a lantern with the tricky line', () => {
    const hz = go('iron');
    expect(text('dt-counter')).toContain(T.errorCount(3));
    const decoy = stage.querySelector<HTMLElement>('.dt-word[data-decoy="1"]');
    expect(decoy).not.toBeNull();
    expect(stage.querySelectorAll('.dt-word[data-decoy="1"]').length).toBe(1);
    expect(hz.ui.wrongTap()!.testid).toBe(decoy!.getAttribute('data-testid'));
    decoy!.click();
    expect(hz.lanterns()).toBe(2);
    expect(text('dt-msg')).toBe(T.rightWordTricky);
  });

  it('three fixes with real taps close the case', async () => {
    const hz = go('iron');
    for (let i = 0; i < 3; i++) tapAll(hz.ui);
    expect(text('dt-counter')).toContain(T.caught(3, 3));
    await vi.advanceTimersByTimeAsync(CASE_CLOSED_MS + 50);
    expect(hz.finished).toEqual([{ completed: true, correctWords: 3 }]);
    expectClean();
  });
});

describe('diamond tier', () => {
  it('hides the count, shows the finish button and the number fixed so far only', () => {
    const hz = go('diamond');
    expect(el('dt-done')).not.toBeNull();
    expect(el('dt-done')!.textContent).toContain(T.done);
    expect(text('dt-counter')).toBe(T.fixedSoFar(0));
    expect(el('dt-counter')!.dataset.total).toBeUndefined();
    expect(stage.textContent).not.toContain('מתוך');
    expect(hz.ui.solution().map((t) => t.testid)[0]).toMatch(/^dt-word-/);
  });

  it('fixing an error does not end the run, even when it was the last one', async () => {
    const hz = go('diamond');
    let guard = 0;
    while (hz.ui.solution()[0]?.testid !== 'dt-done' && guard++ < 10) tapAll(hz.ui);
    expect(hz.ui.solution().map((t) => t.testid)).toEqual(['dt-done']);
    await vi.advanceTimersByTimeAsync(CASE_CLOSED_MS + REVEAL_MS);
    expect(hz.finished).toEqual([]);
  });

  it('fixing everything then pressing "הפתק מתוקן" closes the case with no lantern lost', async () => {
    const hz = go('diamond');
    let n = 0;
    while (hz.ui.solution()[0]?.testid !== 'dt-done' && n++ < 10) tapAll(hz.ui);
    tap('dt-done');
    expect(el('dt-case-closed')?.hasAttribute('hidden')).toBe(false);
    expect(hz.lanterns()).toBe(3);
    await vi.advanceTimersByTimeAsync(CASE_CLOSED_MS + 50);
    expect(hz.finished).toHaveLength(1);
    expect(hz.finished[0]!.completed).toBe(true);
    expect(hz.finished[0]!.correctWords).toBeGreaterThanOrEqual(2);
    expect(hz.records.length).toBeGreaterThan(0);
    expect(hz.records.every((r) => r.outcome === 'produced')).toBe(true);
  });

  it('missed errors: pressing done at once reveals all of them, costs ONE lantern, records misses', async () => {
    const hz = go('diamond');
    tap('dt-done');
    const missed = stage.querySelectorAll('.dt-word.is-missed');
    expect(missed.length).toBeGreaterThanOrEqual(2);
    expect(missed.length).toBeLessThanOrEqual(4);
    missed.forEach((m) => expect(m.querySelector('.dt-stamp')?.textContent).toBe(T.stampMissed));
    expect(text('dt-msg')).toBe(T.missedAtEnd);
    expect(hz.lanterns()).toBe(2);
    expect(hz.records.length).toBeGreaterThan(0);
    expect(hz.records.every((r) => r.outcome === 'wrong')).toBe(true);
    await vi.advanceTimersByTimeAsync(REVEAL_MS + 50);
    expect(hz.finished).toEqual([{ completed: true, correctWords: 0 }]);
  });

  it('missing errors with one lantern left ends the run as not completed', async () => {
    const hz = go('diamond', 5, 1);
    tap('dt-done');
    expect(hz.lanterns()).toBe(0);
    await vi.advanceTimersByTimeAsync(REVEAL_MS + 50);
    expect(hz.finished).toEqual([{ completed: false, correctWords: 0 }]);
  });

  it('some fixed, some missed: only the missed ones are revealed', async () => {
    const hz = go('diamond');
    tapAll(hz.ui);
    expect(stage.querySelectorAll('.dt-word.is-caught').length).toBe(1);
    tap('dt-done');
    expect(stage.querySelectorAll('.dt-word.is-caught').length).toBe(1);
    expect(stage.querySelectorAll('.dt-word.is-missed').length).toBeGreaterThanOrEqual(1);
    expect(hz.lanterns()).toBe(2);
    await vi.advanceTimersByTimeAsync(REVEAL_MS + 50);
    expect(hz.finished[0]!.correctWords).toBe(1);
  });

  it('a decoy-like tap on a correct word costs a lantern at diamond too', () => {
    const hz = go('diamond');
    tap(hz.ui.wrongTap()!.testid);
    expect(hz.lanterns()).toBe(2);
  });

  it('the finish button is hidden while a word is being edited and back after the cancel', () => {
    const hz = go('diamond');
    tap(hz.ui.solution()[0]!.testid);
    expect(el('dt-done')!.hasAttribute('hidden')).toBe(true);
    tap('dt-cancel');
    expect(el('dt-done')!.hasAttribute('hidden')).toBe(false);
  });

  it('is clean: no inputs, no Latin, ids on every button', () => {
    go('diamond');
    tap('dt-done');
    expectClean();
  });
});

describe('the test bridge', () => {
  it('autoAnswer(true) fixes one error through the real handlers, then ends the case at stone', async () => {
    const hz = go('stone');
    hz.ui.autoAnswer(true);
    expect(stage.querySelectorAll('.dt-word.is-caught').length).toBe(1);
    hz.ui.autoAnswer(true);
    await vi.advanceTimersByTimeAsync(CASE_CLOSED_MS + 50);
    expect(hz.finished).toEqual([{ completed: true, correctWords: 2 }]);
    hz.ui.autoAnswer(true);
    expect(hz.finished).toHaveLength(1);
  });

  it('autoAnswer(false) accuses a correct word (a lantern), and falls back to a wrong fix', () => {
    const hz = go('stone');
    hz.ui.autoAnswer(false);
    expect(hz.lanterns()).toBe(2);
    expect(hz.ui.wrongTap()).not.toBeNull();
  });

  it('autoAnswer(true) at diamond presses done once nothing is left to fix', async () => {
    const hz = go('diamond');
    let n = 0;
    while (hz.ui.solution()[0]?.testid !== 'dt-done' && n++ < 10) hz.ui.autoAnswer(true);
    hz.ui.autoAnswer(true);
    await vi.advanceTimersByTimeAsync(CASE_CLOSED_MS + 50);
    expect(hz.finished).toHaveLength(1);
    expect(hz.finished[0]!.completed).toBe(true);
  });

  it('solution() is empty and wrongTap() null after the run is over', async () => {
    const hz = go('stone');
    hz.ui.autoAnswer(true); hz.ui.autoAnswer(true);
    expect(hz.ui.solution()).toEqual([]);
    expect(hz.ui.wrongTap()).toBeNull();
    await vi.advanceTimersByTimeAsync(CASE_CLOSED_MS + 50);
  });

  it('every tap in solution() exists in the DOM once the word is selected', () => {
    const hz = go('stone');
    tap(hz.ui.solution()[0]!.testid);
    for (const t of hz.ui.solution()) expect(el(t.testid), t.testid).not.toBeNull();
  });
});
