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

describe('hear button label (ADR-0041)', () => {
  const label = () => root.querySelector('[data-testid="exercise-hear"] .hear-label')?.textContent;
  const hearBtn = () => root.querySelector<HTMLButtonElement>('[data-testid="exercise-hear"]')!;

  it('says "שמעו" until the word has played once, then "שמעו שוב" (a non-autoplay type)', async () => {
    const ctx = makeCtx();
    void runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), { context: 'mining', heartsAtStake: true });
    expect(label()).toBe('שמעו');
    expect(hearBtn().getAttribute('aria-label')).toBe('שמעו את המילה');
    expect(hearBtn().dataset.heard).toBe('0');
    hearBtn().click();
    await vi.advanceTimersByTimeAsync(10);
    expect(label()).toBe('שמעו שוב');
    expect(hearBtn().getAttribute('aria-label')).toBe('שמעו את המילה שוב');
    expect(hearBtn().dataset.heard).toBe('1');
  });

  it('autoplay types say "שמעו" before the autoplay and "שמעו שוב" after it', async () => {
    const ctx = makeCtx();
    void runExerciseOverlay(root, ctx, specFor(ctx, 'hear-type', WORD), { context: 'mining', heartsAtStake: true });
    expect(label()).toBe('שמעו');
    await vi.advanceTimersByTimeAsync(600);
    expect(label()).toBe('שמעו שוב');
    expect(hearBtn().dataset.heard).toBe('1');
  });

  it('the feedback hear button follows the same rule', async () => {
    const ctx = makeCtx();
    void runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), { context: 'mining', heartsAtStake: true });
    answerCurrent(false);
    await vi.advanceTimersByTimeAsync(50);
    const fb = root.querySelector('[data-testid="feedback-hear"]')!;
    expect(fb.textContent).toContain('שמעו');
    expect(fb.textContent).not.toContain('שוב');
    await vi.advanceTimersByTimeAsync(600); // the right spelling is read once automatically
    expect(root.querySelector('[data-testid="feedback-hear"]')!.textContent).toContain('שמעו שוב');
  });
});

describe('clue sign (ADR-0041)', () => {
  const HINT = 'מקום שבו מסתכלים על כוכבים';

  it('sits directly above the stage: prompt, hear, clue, stage', () => {
    const ctx = makeCtx();
    const spec = { ...specFor(ctx, 'missing-letter', WORD), hint: HINT } as ExerciseSpec;
    void runExerciseOverlay(root, ctx, spec, { context: 'mining', heartsAtStake: true });
    const ids = Array.from(root.querySelector('[data-testid="exercise"]')!.children).map((c) => c.getAttribute('data-testid'));
    const order = ['exercise-prompt', 'exercise-hear', 'exercise-hint', 'exercise-stage'].map((id) => ids.indexOf(id));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[3]! - order[2]!).toBe(1);
    const card = root.querySelector('[data-testid="exercise-hint"]')!;
    expect(card.querySelector('.hint-tab')?.textContent).toBe('רמז');
    expect(card.querySelector('.hint-text')?.textContent).toBe(HINT);
  });

  it('is shown on hear-tiles and hear-type when the spec carries a hint', () => {
    for (const type of ['hear-tiles', 'hear-type'] as const) {
      document.body.innerHTML = '';
      root = document.createElement('div');
      document.body.appendChild(root);
      const ctx = makeCtx();
      const spec = { ...specFor(ctx, type, WORD), hint: HINT } as ExerciseSpec;
      void runExerciseOverlay(root, ctx, spec, { context: 'mining', heartsAtStake: true });
      expect(root.querySelector('[data-testid="exercise-hint"] .hint-text')?.textContent).toBe(HINT);
    }
  });

  it('is absent when the spec has no hint, and sentences never show one', () => {
    const ctx = makeCtx();
    const spec = specFor(ctx, 'hear-type', WORD);
    const bare = { ...spec } as Record<string, unknown>;
    delete bare.hint;
    void runExerciseOverlay(root, ctx, bare as unknown as ExerciseSpec, { context: 'mining', heartsAtStake: true });
    expect(root.querySelector('[data-testid="exercise-hint"]')).toBeNull();
  });
});
