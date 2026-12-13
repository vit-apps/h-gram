// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../src/app/contracts';
import { createStore } from '../../../src/app/store';
import { NO_PUZZLE } from '../../../src/content/puzzle-exclusions';
import { createContentRegistry } from '../../../src/content/registry';
import { buildEventPuzzle } from '../../../src/core/events';
import type { EventKind, EventOffer, EventPuzzle } from '../../../src/core/events';
import { newProgress } from '../../../src/core/mastery';
import { createRng } from '../../../src/core/rng';
import { createInitialState } from '../../../src/core/state';
import type { SaveState } from '../../../src/core/types';
import { solveCurrentEvent } from '../../../src/ui/event-bridge';
import type { EventResult } from '../../../src/ui/event-model';
import { showEventChest } from '../../../src/ui/screens/event-chest';
import { playCrossword } from '../../../src/ui/screens/event-crossword';
import type { GameEnv } from '../../../src/ui/screens/event-kit';
import { playLetterChest } from '../../../src/ui/screens/event-letter-chest';
import { playSecretWord } from '../../../src/ui/screens/event-secret-word';

const content = createContentRegistry();
const NOW = Date.UTC(2026, 11, 13, 10);

function makeState(): SaveState {
  const s = createInitialState(NOW, { size: [1, 1, 1], blocks: '', avatar: { x: 0, z: 0 } });
  // the child has answered every meadow word at least once
  for (const it of content.all()) if (it.kind === 'word' && it.biome === 'meadow') s.progress[it.id] = { ...newProgress(NOW), correct: 2, seen: 2 };
  return s;
}

function makeCtx(state: SaveState) {
  const sfx: string[] = [];
  const toasts: string[] = [];
  const ctx = {
    channel: 'dev',
    store: createStore(state, async () => undefined),
    content,
    rng: createRng(3),
    tts: { available: () => true, sayItem: async () => undefined, say: async () => undefined, cancel: () => undefined },
    stt: { available: () => false, listenOnce: async () => '' },
    audio: { unlock: () => undefined, sfx: (n: string) => { sfx.push(n); }, music: () => undefined, setVolumes: () => undefined, stream: () => null },
    now: () => NOW,
    toast: (t: string) => { toasts.push(t); },
  };
  return { ctx: ctx as unknown as AppCtx, sfx, toasts };
}

function puzzleFor(kind: EventKind, seed = 11): { state: SaveState; puzzle: EventPuzzle } {
  const state = makeState();
  const offer: EventOffer = { kind, source: 'daily', day: '2026-12-13', seed };
  const puzzle = buildEventPuzzle(offer, state, content.all(), NO_PUZZLE, NOW);
  if (!puzzle) throw new Error('no puzzle');
  return { state, puzzle };
}

let root: HTMLElement;
let host: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  root = document.createElement('div');
  host = document.createElement('div');
  root.appendChild(host);
  document.body.appendChild(root);
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

function envFor(ctx: AppCtx): GameEnv {
  return { ctx, host, alive: () => true, onCleanup: () => undefined, register: (solve) => { registered = solve; } };
}
let registered: ((mode: 'clean' | 'with-miss' | 'fail') => void | Promise<void>) | null = null;

function expectClean(): void {
  expect(root.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
  expect(/[A-Za-z]/.test(root.textContent ?? '')).toBe(false);
  root.querySelectorAll('[aria-label], [title], [alt], [placeholder]').forEach((el) => {
    for (const a of ['aria-label', 'title', 'alt', 'placeholder']) expect(/[A-Za-z]/.test(el.getAttribute(a) ?? '')).toBe(false);
  });
  // every interactive element is reachable by a test id
  root.querySelectorAll('button').forEach((b) => expect(b.getAttribute('data-testid')).toBeTruthy());
}

async function run(play: Promise<EventResult[]>, drive: () => void): Promise<EventResult[]> {
  let out: EventResult[] | null = null;
  void play.then((r) => { out = r; });
  drive();
  await vi.advanceTimersByTimeAsync(6000);
  expect(out).not.toBeNull();
  return out!;
}

describe('crossword game', () => {
  it('renders an RTL board, headings and numbered clues; no inputs, Hebrew only', () => {
    const { state, puzzle } = puzzleFor('crossword');
    if (puzzle.kind !== 'crossword') return;
    const { ctx } = makeCtx(state);
    void playCrossword(envFor(ctx), puzzle.crossword.entries);
    expectClean();
    expect(host.querySelector('[data-testid="cw-board"]')).not.toBeNull();
    const text = host.textContent ?? '';
    expect(text).toContain('מאוזן');
    expect(text.includes('מאונך') || puzzle.crossword.entries.every((e) => e.dir === 'across')).toBe(true);
    const entries = puzzle.crossword.entries;
    entries.forEach((e, i) => {
      expect(host.querySelector(`[data-testid="cw-clue-${i}"]`)?.textContent).toBe(`${e.num}. ${e.clue}`);
    });
    // the first letter of an across word sits in the RIGHTMOST cell of that word
    const across = entries.find((e) => e.dir === 'across')!;
    const first = host.querySelector<HTMLElement>(`[data-testid="cw-cell-${across.row}-${across.col}"]`)!;
    const last = host.querySelector<HTMLElement>(`[data-testid="cw-cell-${across.row}-${across.col - across.length + 1}"]`)!;
    expect(Number(first.dataset.col)).toBeGreaterThan(Number(last.dataset.col));
    expect(host.querySelector('.cw-board')?.getAttribute('style') ?? '').toContain('--cols');
  });

  it('real taps: cell, keyboard letters, ✔ locks the word green; a wrong word shakes and keeps the letters', async () => {
    const { state, puzzle } = puzzleFor('crossword');
    if (puzzle.kind !== 'crossword') return;
    const { ctx, sfx } = makeCtx(state);
    void playCrossword(envFor(ctx), puzzle.crossword.entries);
    const e = puzzle.crossword.entries[0]!;
    host.querySelector<HTMLElement>('[data-testid="cw-clue-0"]')!.click();
    const key = (ch: string) => host.querySelector<HTMLElement>(`[data-testid="key-${ch}"]`)!.click();
    // wrong first: same length, wrong letters
    for (let i = 0; i < e.length; i += 1) key('א');
    host.querySelector<HTMLElement>('[data-testid="key-submit"]')!.click();
    expect(sfx).toContain('wrong');
    expect(host.querySelector('.cw-wrong')).not.toBeNull();
    // clear and type the right word
    for (let i = 0; i < e.length; i += 1) host.querySelector<HTMLElement>('[data-testid="key-backspace"]')!.click();
    for (const ch of Array.from(e.answer)) key(ch);
    host.querySelector<HTMLElement>('[data-testid="key-submit"]')!.click();
    expect(sfx).toContain('correct');
    expect(host.querySelectorAll('.cw-locked').length).toBeGreaterThanOrEqual(e.length);
    expect(host.querySelector('[data-testid="cw-clue-0"]')?.getAttribute('data-done')).toBe('solved');
  });

  it('the reveal button appears after 2 wrong checks and a reveal counts as a miss', async () => {
    const { state, puzzle } = puzzleFor('crossword');
    if (puzzle.kind !== 'crossword') return;
    const { ctx } = makeCtx(state);
    void playCrossword(envFor(ctx), puzzle.crossword.entries);
    const e = puzzle.crossword.entries[0]!;
    const reveal = () => host.querySelector<HTMLElement>('[data-testid="cw-reveal"]')!;
    expect(reveal().hidden).toBe(true);
    for (let i = 0; i < e.length; i += 1) host.querySelector<HTMLElement>('[data-testid="key-א"]')!.click();
    host.querySelector<HTMLElement>('[data-testid="key-submit"]')!.click();
    expect(reveal().hidden).toBe(true);
    host.querySelector<HTMLElement>('[data-testid="key-submit"]')!.click();
    expect(reveal().hidden).toBe(false);
    expect(reveal().textContent).toContain('לגלות את המילה');
    reveal().click();
    expect(host.querySelector('[data-testid="cw-clue-0"]')?.getAttribute('data-done')).toBe('revealed');
  });

  for (const mode of ['clean', 'with-miss', 'fail'] as const) {
    it(`the test-hook driver plays the game to the end (${mode})`, async () => {
      const { state, puzzle } = puzzleFor('crossword');
      if (puzzle.kind !== 'crossword') return;
      const { ctx } = makeCtx(state);
      const results = await run(playCrossword(envFor(ctx), puzzle.crossword.entries), () => { void registered!(mode); });
      expect(results).toHaveLength(puzzle.crossword.entries.length);
      const misses = results.filter((r) => r.outcome === 'miss').length;
      expect(misses).toBe(mode === 'clean' ? 0 : mode === 'with-miss' ? 1 : results.length);
    });
  }
});

describe('secret word game', () => {
  it('shows the clue sign, six rows of tiles, no inputs', () => {
    const { state, puzzle } = puzzleFor('secret-word');
    if (puzzle.kind !== 'secret-word') return;
    const { ctx } = makeCtx(state);
    void playSecretWord(envFor(ctx), puzzle.secret);
    expectClean();
    expect(host.querySelectorAll('.sw-row')).toHaveLength(6);
    expect(host.querySelectorAll('.sw-row')[0]!.children).toHaveLength(puzzle.secret.length);
    expect(host.querySelector('[data-testid="sw-clue"] .hint-text')?.textContent).toBe(puzzle.secret.clue);
  });

  it('a wrong guess flips tiles with the tile aria-labels and colours the keys; a solve resolves correct', async () => {
    const { state, puzzle } = puzzleFor('secret-word');
    if (puzzle.kind !== 'secret-word') return;
    const { ctx, sfx } = makeCtx(state);
    let out: EventResult[] | null = null;
    void playSecretWord(envFor(ctx), puzzle.secret).then((r) => { out = r; });
    const key = (ch: string) => host.querySelector<HTMLElement>(`[data-testid="key-${ch}"]`)!.click();
    const word = puzzle.secret.answer;
    // a guess made of the first answer letter only (wrong unless the word is that repeated)
    const wrong = Array.from(word).map((_, i) => (i === 0 ? Array.from(word)[0]! : 'א')).join('');
    for (const ch of Array.from(wrong)) key(ch);
    host.querySelector<HTMLElement>('[data-testid="key-submit"]')!.click();
    await vi.advanceTimersByTimeAsync(2000);
    expect(sfx.filter((n) => n === 'tile-flip')).toHaveLength(puzzle.secret.length);
    const labels = Array.from(host.querySelectorAll('[data-testid="sw-row-0"] .sw-tile')).map((t) => t.getAttribute('aria-label'));
    for (const l of labels) expect(['במקום הנכון', 'נמצאת במילה, במקום אחר', 'לא נמצאת במילה']).toContain(l);
    expect(labels[0]).toBe('במקום הנכון');
    expect(host.querySelector('.kb-hit')).not.toBeNull();
    for (const ch of Array.from(word)) key(ch);
    host.querySelector<HTMLElement>('[data-testid="key-submit"]')!.click();
    await vi.advanceTimersByTimeAsync(4000);
    expect(out).toEqual([{ itemId: puzzle.secret.itemId, outcome: 'correct' }]);
  });

  it('a final-form-only guess nudges with a toast and uses no try', async () => {
    const state = makeState();
    const { ctx, toasts } = makeCtx(state);
    // a word ending in a final letter, built by hand: no need for the core to pick it
    const secret = { itemId: 'w-x', answer: 'שלום', clue: 'ברכה', length: 4 };
    void playSecretWord(envFor(ctx), secret);
    const key = (ch: string) => host.querySelector<HTMLElement>(`[data-testid="key-${ch}"]`)!.click();
    for (const ch of 'שלומ') key(ch);
    host.querySelector<HTMLElement>('[data-testid="key-submit"]')!.click();
    await vi.advanceTimersByTimeAsync(100);
    expect(toasts).toContain('כמעט! בסוף המילה כותבים אות סופית');
    expect(host.querySelector('[data-testid="sw-tries"]')?.getAttribute('data-left')).toBe('6');
    expect(host.querySelectorAll('.sw-tile.is-hit, .sw-tile.is-near, .sw-tile.is-miss')).toHaveLength(0);
  });

  it('a final letter in the middle gets the other nudge', async () => {
    const state = makeState();
    const { ctx, toasts } = makeCtx(state);
    void playSecretWord(envFor(ctx), { itemId: 'w-y', answer: 'מלון', clue: 'ישנים בו', length: 4 });
    const key = (ch: string) => host.querySelector<HTMLElement>(`[data-testid="key-${ch}"]`)!.click();
    for (const ch of 'םלון') key(ch);
    host.querySelector<HTMLElement>('[data-testid="key-submit"]')!.click();
    await vi.advanceTimersByTimeAsync(100);
    expect(toasts).toContain('אות סופית באה רק בסוף המילה');
  });

  it('six wrong guesses reveal the word, with a hear button, and the child continues (miss)', async () => {
    const state = makeState();
    const { ctx } = makeCtx(state);
    let out: EventResult[] | null = null;
    void playSecretWord(envFor(ctx), { itemId: 'w-z', answer: 'שלום', clue: 'ברכה', length: 4 }).then((r) => { out = r; });
    const key = (ch: string) => host.querySelector<HTMLElement>(`[data-testid="key-${ch}"]`)!.click();
    for (let i = 0; i < 6; i += 1) {
      for (const ch of 'אאאא') key(ch);
      host.querySelector<HTMLElement>('[data-testid="key-submit"]')!.click();
      await vi.advanceTimersByTimeAsync(1500);
    }
    expect(host.querySelector('[data-testid="sw-answer"]')?.getAttribute('data-answer')).toBe('שלום');
    expect(host.querySelector('[data-testid="sw-hear"]')).not.toBeNull();
    host.querySelector<HTMLElement>('[data-testid="sw-continue"]')!.click();
    await vi.advanceTimersByTimeAsync(10);
    expect(out).toEqual([{ itemId: 'w-z', outcome: 'miss' }]);
  });

  for (const mode of ['clean', 'fail'] as const) {
    it(`the test-hook driver plays the game to the end (${mode})`, async () => {
      const { state, puzzle } = puzzleFor('secret-word');
      if (puzzle.kind !== 'secret-word') return;
      const { ctx } = makeCtx(state);
      const results = await run(playSecretWord(envFor(ctx), puzzle.secret), () => { void registered!(mode); });
      expect(results).toEqual([{ itemId: puzzle.secret.itemId, outcome: mode === 'clean' ? 'correct' : 'miss' }]);
    });
  }
});

describe('letter chest game', () => {
  it('shows a slot per target with its clue, tiles in the chest, no inputs', () => {
    const { state, puzzle } = puzzleFor('letter-chest');
    if (puzzle.kind !== 'letter-chest') return;
    const { ctx } = makeCtx(state);
    void playLetterChest(envFor(ctx), puzzle.chest);
    expectClean();
    puzzle.chest.targets.forEach((t, i) => {
      const slot = host.querySelector(`[data-testid="lc-slot-${i}"]`)!;
      expect(slot.textContent).toContain(t.clue);
      expect(slot.querySelectorAll('.lc-box')).toHaveLength(t.length);
    });
    expect(host.querySelectorAll('.lc-tile')).toHaveLength(puzzle.chest.letters.length);
  });

  it('tapping tiles builds a word; the last letter shows in its final form; a real non-target word is no miss', async () => {
    const state = makeState();
    const { ctx, toasts } = makeCtx(state);
    const chest = {
      letters: ['ש', 'ל', 'ו', 'מ', 'א'],
      targets: [
        { itemId: 'w-a', answer: 'שלום', accepted: ['שלום'], clue: 'ברכה', length: 4, known: true },
        { itemId: 'w-b', answer: 'שם', accepted: ['שם'], clue: 'איך קוראים', length: 2, known: true },
        { itemId: 'w-c', answer: 'לא', accepted: ['לא'], clue: 'ההיפך מכן', length: 2, known: true },
      ],
    };
    let out: EventResult[] | null = null;
    void playLetterChest(envFor(ctx), chest).then((r) => { out = r; });
    const tile = (i: number) => host.querySelector<HTMLElement>(`[data-testid="lc-tile-${i}"]`)!.click();
    tile(0); tile(1); tile(2); tile(3);
    expect(host.querySelector('[data-testid="lc-build"]')?.getAttribute('data-value')).toBe('שלום');
    host.querySelector<HTMLElement>('[data-testid="lc-submit"]')!.click();
    await vi.advanceTimersByTimeAsync(1000);
    expect(host.querySelector('[data-testid="lc-slot-0"]')?.getAttribute('data-state')).toBe('found');
    // ול is a real word that is not a target
    tile(2); tile(1);
    host.querySelector<HTMLElement>('[data-testid="lc-submit"]')!.click();
    await vi.advanceTimersByTimeAsync(100);
    expect(toasts).toContain('מילה יפה! אבל הסוחר מחפש מילים אחרות');
    // the same target twice
    host.querySelector<HTMLElement>('[data-testid="lc-back"]')!.click();
    host.querySelector<HTMLElement>('[data-testid="lc-back"]')!.click();
    tile(0); tile(1); tile(2); tile(3);
    host.querySelector<HTMLElement>('[data-testid="lc-submit"]')!.click();
    await vi.advanceTimersByTimeAsync(100);
    expect(toasts).toContain('את המילה הזאת כבר מצאתם');
    // help reveals one target: a miss
    host.querySelector<HTMLElement>('[data-testid="lc-help"]')!.click();
    expect(host.querySelector('[data-testid="lc-slot-1"]')?.getAttribute('data-state')).toBe('revealed');
    host.querySelector<HTMLElement>('[data-testid="lc-help"]')!.click();
    await vi.advanceTimersByTimeAsync(3000);
    expect(out).toEqual([
      { itemId: 'w-a', outcome: 'correct' },
      { itemId: 'w-b', outcome: 'miss' },
      { itemId: 'w-c', outcome: 'miss' },
    ]);
  });

  for (const mode of ['clean', 'with-miss', 'fail'] as const) {
    it(`the test-hook driver plays the game to the end (${mode})`, async () => {
      const { state, puzzle } = puzzleFor('letter-chest');
      if (puzzle.kind !== 'letter-chest') return;
      const { ctx } = makeCtx(state);
      const results = await run(playLetterChest(envFor(ctx), puzzle.chest), () => { void registered!(mode); });
      const n = puzzle.chest.targets.length;
      expect(results).toHaveLength(n);
      const notCorrect = results.filter((r) => r.outcome !== 'correct').length;
      expect(notCorrect).toBe(mode === 'clean' ? 0 : mode === 'with-miss' ? 1 : n);
    });
  }
});

describe('treasure chest', () => {
  it('opens on tap, plays chest-open, lists the drops and leaves on the done button', async () => {
    const state = makeState();
    const { ctx, sfx } = makeCtx(state);
    let left = false;
    void showEventChest({ ctx, host, alive: () => true }, {
      drops: [{ id: 'emerald', count: 1 }, { id: 'apple', count: 1 }, { id: 'wood', count: 2 }, { id: 'wood', count: 2 }],
      xp: 4, clean: true, anyMiss: false,
    }).then(() => { left = true; });
    expectClean();
    expect(host.querySelector('[data-testid="drop-row"]')).toBeNull();
    host.querySelector<HTMLElement>('[data-testid="event-chest-open"]')!.click();
    expect(sfx).toContain('chest-open');
    expect(host.querySelector('[data-testid="drop-emerald"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="drop-wood"]')?.textContent).toContain('+4');
    expect(host.querySelector('[data-testid="event-chest-clean"]')).not.toBeNull();
    expectClean();
    host.querySelector<HTMLElement>('[data-testid="event-chest-done"]')!.click();
    await vi.advanceTimersByTimeAsync(10);
    expect(left).toBe(true);
  });
});

describe('the bridge', () => {
  it('has no running game after the games above are gone', () => {
    expect(solveCurrentEvent('clean')).toBe(false);
  });
});
