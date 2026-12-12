// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../src/app/contracts';
import { answerCurrent, currentExercise } from '../../../src/app/exercise-bridge';
import { createStore } from '../../../src/app/store';
import { generateExercise } from '../../../src/core/exercises/generate';
import { createRng } from '../../../src/core/rng';
import { createInitialState } from '../../../src/core/state';
import type { ContentItem, ExerciseOutcome, ExerciseSpec, ExerciseType } from '../../../src/core/types';
import { runExerciseOverlay } from '../../../src/ui/screens/exercise';

const WORD: ContentItem = {
  kind: 'word', id: 'w-shulchan', text: 'שולחן', speak: 'שֻׁלְחָן', hint: 'עומדים סביבו בארוחה',
  grade: 3, biome: 'meadow', tags: ['final-letters', 'male-haser'], source: 'builtin',
};
const SENTENCE: ContentItem = {
  kind: 'sentence', id: 's-1', text: 'הילד אוכל תפוח אדום', focus: ['תפוח'],
  grade: 3, biome: 'meadow', tags: ['basic'], source: 'builtin',
};
const ITEMS = [WORD, SENTENCE];

function makeCtx(): AppCtx {
  const state = createInitialState(0, { size: [1, 1, 1], blocks: '', avatar: { x: 0, z: 0 } });
  const sfx: string[] = [];
  const ctx = {
    channel: 'dev',
    store: createStore(state, async () => undefined),
    content: { all: () => ITEMS, get: (id: string) => ITEMS.find((i) => i.id === id) },
    rng: createRng(5),
    tts: { available: () => true, sayItem: async () => undefined, say: async () => undefined, cancel: () => undefined },
    stt: { available: () => false, listenOnce: async () => '' },
    audio: { unlock: () => undefined, sfx: (n: string) => { sfx.push(n); }, music: () => undefined, setVolumes: () => undefined, stream: () => null },
    now: () => Date.now(),
    toast: () => undefined,
    __sfx: sfx,
  };
  return ctx as unknown as AppCtx;
}

const TYPES: [ExerciseType, ContentItem][] = [
  ['missing-letter', WORD], ['pick-correct', WORD], ['scramble', WORD], ['sound-alike', WORD],
  ['hear-tiles', WORD], ['hear-type', WORD],
  ['find-mob', SENTENCE], ['missing-word', SENTENCE], ['dictation', SENTENCE], ['broken-ai', SENTENCE],
];

function specFor(ctx: AppCtx, type: ExerciseType, item: ContentItem): ExerciseSpec {
  return generateExercise(item, type, { rng: ctx.rng, pool: ITEMS, tts: true });
}

let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('exercise overlay', () => {
  for (const [type, item] of TYPES) {
    it(`${type}: renders without inputs, in Hebrew only, and a correct test-hook answer resolves correct`, async () => {
      const ctx = makeCtx();
      const spec = specFor(ctx, type, item);
      let outcome: ExerciseOutcome | null = null;
      const p = runExerciseOverlay(root, ctx, spec, { context: 'mining', heartsAtStake: true, progress: { index: 1, total: 5 } })
        .then((o) => { outcome = o; });
      expect(currentExercise()).toEqual(spec);
      expect(root.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
      const text = root.textContent ?? '';
      expect(/[A-Za-z]/.test(text)).toBe(false);
      root.querySelectorAll('[aria-label], [title], [alt], [placeholder]').forEach((el) => {
        for (const a of ['aria-label', 'title', 'alt', 'placeholder']) expect(/[A-Za-z]/.test(el.getAttribute(a) ?? '')).toBe(false);
      });
      expect(answerCurrent(true)).toBe(true);
      await vi.advanceTimersByTimeAsync(1200);
      await p;
      expect(outcome).not.toBeNull();
      expect(outcome!.correct).toBe(true);
      expect(outcome!.spec).toEqual(spec);
      expect(currentExercise()).toBeNull();
      expect(ctx.store.get().hearts).toBe(5);
    });

    it(`${type}: a wrong test-hook answer costs a heart, shows the continue button and resolves wrong`, async () => {
      const ctx = makeCtx();
      const spec = specFor(ctx, type, item);
      let outcome: ExerciseOutcome | null = null;
      const p = runExerciseOverlay(root, ctx, spec, { context: 'mining', heartsAtStake: true })
        .then((o) => { outcome = o; });
      answerCurrent(false);
      await vi.advanceTimersByTimeAsync(50);
      const btn = root.querySelector<HTMLButtonElement>('[data-testid="exercise-continue"]');
      expect(btn).not.toBeNull();
      expect(root.querySelector('[data-testid="exercise-expected"]')?.getAttribute('data-expected')).toBeTruthy();
      expect(ctx.store.get().hearts).toBe(4);
      expect(outcome).toBeNull();
      btn!.click();
      await vi.advanceTimersByTimeAsync(300);
      await p;
      expect(outcome!.correct).toBe(false);
      expect(currentExercise()).toBeNull();
    });
  }

  it('does not subtract hearts when nothing is at stake (recovery)', async () => {
    const ctx = makeCtx();
    const spec = specFor(ctx, 'missing-letter', WORD);
    const p = runExerciseOverlay(root, ctx, spec, { context: 'recovery', heartsAtStake: false });
    answerCurrent(false);
    await vi.advanceTimersByTimeAsync(50);
    expect(ctx.store.get().hearts).toBe(5);
    expect(root.querySelector('[data-testid="exercise-hearts"]')).toBeNull();
    root.querySelector<HTMLButtonElement>('[data-testid="exercise-continue"]')!.click();
    await vi.advanceTimersByTimeAsync(300);
    expect((await p).correct).toBe(false);
  });

  it('a real keyboard submit goes through the same path (hear-type)', async () => {
    const ctx = makeCtx();
    const spec = specFor(ctx, 'hear-type', WORD);
    const p = runExerciseOverlay(root, ctx, spec, { context: 'crafting', heartsAtStake: true });
    for (const ch of 'שולחן') root.querySelector<HTMLButtonElement>(`[data-testid="key-${ch}"]`)!.click();
    expect(root.querySelector('[data-testid="typed-line"]')?.getAttribute('data-value')).toBe('שולחן');
    root.querySelector<HTMLButtonElement>('[data-testid="key-submit"]')!.click();
    await vi.advanceTimersByTimeAsync(1200);
    expect((await p).correct).toBe(true);
  });

  it('the submit button stays disabled until the child has answered (scramble)', async () => {
    const ctx = makeCtx();
    const spec = specFor(ctx, 'scramble', WORD);
    if (spec.type !== 'scramble') throw new Error('type');
    void runExerciseOverlay(root, ctx, spec, { context: 'mining', heartsAtStake: true });
    const submit = root.querySelector<HTMLButtonElement>('[data-testid="exercise-submit"]')!;
    expect(submit.disabled).toBe(true);
    root.querySelector<HTMLButtonElement>('[data-testid="tile-0"]')!.click();
    expect(submit.disabled).toBe(true);
    spec.tiles.forEach((_, i) => {
      const b = root.querySelector<HTMLButtonElement>(`[data-testid="tile-${i}"]`);
      if (b && !b.disabled) b.click();
    });
    expect(submit.disabled).toBe(false);
  });

  it('replaying the voice marks the outcome as replayed', async () => {
    const ctx = makeCtx();
    const spec = specFor(ctx, 'hear-type', WORD);
    const p = runExerciseOverlay(root, ctx, spec, { context: 'mining', heartsAtStake: true });
    await vi.advanceTimersByTimeAsync(600); // autoplay once
    root.querySelector<HTMLButtonElement>('[data-testid="exercise-hear"]')!.click();
    answerCurrent(true);
    await vi.advanceTimersByTimeAsync(1200);
    expect((await p).replayed).toBe(true);
  });
});
