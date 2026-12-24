// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx, GameClock } from '../../../src/app/contracts';
import { answerCurrent, currentExercise, currentFuse } from '../../../src/app/exercise-bridge';
import { createStore } from '../../../src/app/store';
import { generateExercise } from '../../../src/core/exercises/generate';
import { createRng } from '../../../src/core/rng';
import { createInitialState } from '../../../src/core/state';
import type { ContentItem, ExerciseOutcome, ExerciseSpec, ExerciseType } from '../../../src/core/types';
import { runExerciseOverlay } from '../../../src/ui/screens/exercise';
import { session } from '../../../src/ui/session';
import { createContentRegistry } from '../../../src/content/registry';
import { misconceptionDistractors } from '../../../src/content/misconceptions';

const WORD: ContentItem = {
  kind: 'word', id: 'w-shulchan', text: 'שולחן', speak: 'שֻׁלְחָן', hint: 'עומדים סביבו בארוחה',
  grade: 3, biome: 'meadow', tags: ['final-letters', 'male-haser'], source: 'builtin',
};
const SENTENCE: ContentItem = {
  kind: 'sentence', id: 's-1', text: 'הילד אוכל תפוח אדום', focus: ['תפוח'],
  grade: 3, biome: 'meadow', tags: ['basic'], source: 'builtin',
};
const ITEMS = [WORD, SENTENCE];

function manualClock(): GameClock & { advance(ms: number, step?: number): void; listeners: number } {
  let t = 50000;
  const subs = new Set<(n: number) => void>();
  return {
    fake: true,
    now: () => t,
    onTick(cb) { subs.add(cb); return () => { subs.delete(cb); }; },
    advance(ms, step = 16) {
      let left = ms;
      while (left > 0) {
        const d = Math.min(step, left);
        t += d;
        left -= d;
        for (const cb of [...subs]) cb(t);
      }
    },
    get listeners() { return subs.size; },
  };
}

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
    clock: manualClock(),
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

describe('the scene band of the spelling choice (review: no empty middle)', () => {
  const tid = (id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  afterEach(() => { session.bossFight = null; });

  it('mining: a big block to break fills the band above the options; a right answer breaks it', async () => {
    const ctx = makeCtx();
    const p = runExerciseOverlay(root, ctx, specFor(ctx, 'pick-correct', WORD), { context: 'mining', heartsAtStake: true });
    const scene = tid('exercise-scene')!;
    expect(scene).not.toBeNull();
    expect(scene.dataset.kind).toBe('block');
    expect(scene.getAttribute('aria-hidden')).toBe('true');
    // in the stage, before the options
    const stage = tid('exercise-stage')!;
    expect(stage.firstElementChild).toBe(scene);
    expect(scene.nextElementSibling!.getAttribute('data-testid')).toBe('options');
    const block = tid('scene-block')!;
    expect(block.classList.contains('is-broken')).toBe(false);
    answerCurrent(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(block.classList.contains('is-broken')).toBe(true);
    await vi.advanceTimersByTimeAsync(1200);
    await p;
  });

  it('mob: the creature you fight is shown large in the band (one foe only, not the small row)', async () => {
    const ctx = makeCtx();
    void runExerciseOverlay(root, ctx, specFor(ctx, 'pick-correct', WORD), { context: 'mob', heartsAtStake: true });
    const scene = tid('exercise-scene')!;
    expect(scene.dataset.kind).toBe('foe');
    expect(root.querySelectorAll('[data-testid="foe-mob"]')).toHaveLength(1);
    const foe = tid('foe-mob')!;
    expect(scene.contains(foe)).toBe(true);
    expect(foe.classList.contains('foe-lg')).toBe(true);
    expect(root.querySelector('.ex-foe .foe')).toBeNull();
    answerCurrent(true);
    await vi.advanceTimersByTimeAsync(1200);
  });

  it('boss: the boss is large in the band, with its health bar', async () => {
    const ctx = makeCtx();
    session.bossFight = { hits: 1, max: 5 };
    void runExerciseOverlay(root, ctx, specFor(ctx, 'pick-correct', WORD), { context: 'boss', heartsAtStake: true });
    const foe = tid('foe-boss')!;
    expect(tid('exercise-scene')!.contains(foe)).toBe(true);
    expect(foe.classList.contains('foe-lg')).toBe(true);
    expect(tid('boss-hp')!.dataset.left).toBe('4');
    answerCurrent(true);
    await vi.advanceTimersByTimeAsync(1200);
  });

  it('keyboard types keep their room: no scene band, the mob stays small in its row', async () => {
    const ctx = makeCtx();
    void runExerciseOverlay(root, ctx, specFor(ctx, 'hear-type', WORD), { context: 'mob', heartsAtStake: true });
    expect(tid('exercise-scene')).toBeNull();
    expect(tid('foe-mob')!.classList.contains('foe-lg')).toBe(false);
    answerCurrent(true);
    await vi.advanceTimersByTimeAsync(1200);
  });

  it('the band grows into the free height and shrinks first on short phones (css)', () => {
    const css = readFileSync('src/ui/styles.css', 'utf8');
    const rule = /\.ex-scene \{[^}]*\}/.exec(css)![0];
    expect(rule).toContain('flex: 1 1 auto');
    expect(rule).toContain('min-height: 0');
    expect(css).toMatch(/\.ex-scene \.foe-art \{[^}]*height: min\(/);
    expect(css).toMatch(/\.has-feedback \.ex-scene \{[^}]*display: none/);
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


// ───────────── the fuse on word exercises (ADR-0047) ─────────────

type ClockCtx = AppCtx & { __sfx: string[]; clock: ReturnType<typeof manualClock> };
const clockOf = (ctx: AppCtx) => (ctx as ClockCtx).clock;
const sfxOf = (ctx: AppCtx) => (ctx as ClockCtx).__sfx;
const fuseEl = () => root.querySelector<HTMLElement>('[data-testid="exercise-fuse"]');

describe('exercise overlay without a timer (unchanged)', () => {
  it('has exactly the classes it always had and no fuse anywhere', () => {
    const ctx = makeCtx();
    void runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), { context: 'mining', heartsAtStake: true });
    const o = root.querySelector('[data-testid="exercise"]')!;
    expect(o.className).toBe('ex-overlay ex-missing-letter');
    expect(fuseEl()).toBeNull();
    expect(root.querySelector('.ex-fuse')).toBeNull();
    expect(currentFuse()).toBeNull();
    expect(Array.from(o.children).map((c) => c.getAttribute('data-testid') ?? c.className)).toEqual(
      ['ex-top', 'exercise-prompt', 'exercise-hear', 'exercise-hint', 'exercise-stage', 'ex-controls', 'ex-submit'],
    );
  });

  it('timer: null is the same as no timer', () => {
    const ctx = makeCtx();
    void runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), { context: 'boss', heartsAtStake: true, timer: null });
    expect(fuseEl()).toBeNull();
    clockOf(ctx).advance(10 * 60 * 1000, 1000);
    expect(root.querySelector('[data-testid="exercise-feedback"]')).toBeNull();
  });

  it('measures time from the game clock', async () => {
    const ctx = makeCtx();
    const p = runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), { context: 'mining', heartsAtStake: true });
    clockOf(ctx).advance(4200);
    answerCurrent(true);
    await vi.advanceTimersByTimeAsync(1200);
    const o = await p;
    expect(o.timeMs).toBe(4200);
    expect(o.timedOut).toBeUndefined();
  });
});

describe('exercise overlay with a timer', () => {
  const timed = (key: 'missing-letter' | 'hear-type' = 'missing-letter', limitMs = 40000) =>
    ({ context: 'boss' as const, heartsAtStake: true, timer: { key, limitMs } });

  it('shows the fuse (no numbers) and marks the overlay as timed', () => {
    const ctx = makeCtx();
    void runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), timed());
    expect(fuseEl()).not.toBeNull();
    expect(root.querySelector('[data-testid="exercise"]')!.classList.contains('is-timed')).toBe(true);
    clockOf(ctx).advance(9000);
    expect(/[0-9]/.test(fuseEl()!.textContent ?? '')).toBe(false);
  });

  it('keeps the clue sign directly above the stage even with a fuse', () => {
    const ctx = makeCtx();
    const spec = { ...specFor(ctx, 'missing-letter', WORD), hint: 'מקום שבו מסתכלים על כוכבים' } as ExerciseSpec;
    void runExerciseOverlay(root, ctx, spec, timed());
    const ids = Array.from(root.querySelector('[data-testid="exercise"]')!.children).map((c) => c.getAttribute('data-testid'));
    expect(ids.indexOf('exercise-stage') - ids.indexOf('exercise-hint')).toBe(1);
  });

  it('exposes the fuse to the test bridge', () => {
    const ctx = makeCtx();
    void runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), timed('missing-letter', 40000));
    expect(currentFuse()).toEqual({ key: 'missing-letter', limitMs: 40000, elapsedMs: 0, paused: false, expired: false });
    clockOf(ctx).advance(1500);
    expect(currentFuse()?.elapsedMs).toBe(1500);
  });

  it('a timeout is a regular miss: one heart, the answer shown, timedOut, time = limit', async () => {
    const ctx = makeCtx();
    const spec = specFor(ctx, 'missing-letter', WORD);
    const p = runExerciseOverlay(root, ctx, spec, timed());
    clockOf(ctx).advance(39999, 1);
    expect(root.querySelector('[data-testid="exercise-feedback"]')).toBeNull();
    clockOf(ctx).advance(1, 1);
    await vi.advanceTimersByTimeAsync(50);
    expect(sfxOf(ctx)).toContain('fuse-pop');
    expect(ctx.store.get().hearts).toBe(4);
    expect(root.querySelector('[data-testid="exercise-feedback"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="timeout-note"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="exercise-expected"]')?.getAttribute('data-expected')).toBe('שולחן');
    root.querySelector<HTMLButtonElement>('[data-testid="exercise-continue"]')!.click();
    await vi.advanceTimersByTimeAsync(300);
    const o = await p;
    expect(o).toMatchObject({ correct: false, timedOut: true, timeMs: 40000, spec });
    expect(ctx.store.get().hearts).toBe(4);
    expect(currentExercise()).toBeNull();
  });

  it('a timeout with a half-typed answer is still a timeout (the keyboard locks, the answer is shown)', async () => {
    const ctx = makeCtx();
    const spec = specFor(ctx, 'hear-type', WORD);
    const p = runExerciseOverlay(root, ctx, spec, { ...timed('hear-type', 45000) });
    await vi.advanceTimersByTimeAsync(600); // autoplay played (instant fake voice): the fuse is lit
    for (const ch of 'שולח') root.querySelector<HTMLButtonElement>(`[data-testid="key-${ch}"]`)!.click();
    clockOf(ctx).advance(45000);
    await vi.advanceTimersByTimeAsync(50);
    expect(root.querySelector('[data-testid="exercise-feedback"]')).not.toBeNull(); // the keyboard gives way to the answer
    expect(root.querySelector('[data-testid="exercise-expected"]')?.getAttribute('data-expected')).toBe('שולחן');
    root.querySelector<HTMLButtonElement>('[data-testid="exercise-continue"]')!.click();
    await vi.advanceTimersByTimeAsync(300);
    expect(await p).toMatchObject({ correct: false, timedOut: true });
  });

  it('a timeout works for a tile exercise too (submit button locked)', async () => {
    const ctx = makeCtx();
    const spec = specFor(ctx, 'scramble', WORD);
    const p = runExerciseOverlay(root, ctx, spec, { context: 'boss', heartsAtStake: true, timer: { key: 'scramble', limitMs: 40000 } });
    clockOf(ctx).advance(40000);
    await vi.advanceTimersByTimeAsync(50);
    expect(root.querySelector('[data-testid="exercise-feedback"]')).not.toBeNull();
    root.querySelector<HTMLButtonElement>('[data-testid="exercise-continue"]')!.click();
    await vi.advanceTimersByTimeAsync(300);
    expect((await p).timedOut).toBe(true);
  });

  it('answering in time stops the fuse for good (no late miss, no second heart)', async () => {
    const ctx = makeCtx();
    const p = runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), timed());
    clockOf(ctx).advance(12000);
    answerCurrent(true);
    clockOf(ctx).advance(10 * 60 * 1000, 1000);
    await vi.advanceTimersByTimeAsync(1200);
    const o = await p;
    expect(o.correct).toBe(true);
    expect(o.timedOut).toBeUndefined();
    expect(o.timeMs).toBe(12000);
    expect(ctx.store.get().hearts).toBe(5);
    expect(sfxOf(ctx)).not.toContain('fuse-pop');
    expect(clockOf(ctx).listeners).toBe(0);
  });

  it('a wrong answer in time also stops the fuse (one heart only)', async () => {
    const ctx = makeCtx();
    void runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), timed());
    answerCurrent(false);
    await vi.advanceTimersByTimeAsync(50);
    clockOf(ctx).advance(10 * 60 * 1000, 1000);
    expect(ctx.store.get().hearts).toBe(4);
    expect(sfxOf(ctx)).not.toContain('fuse-pop');
  });

  it('closing from the feedback screen releases the clock', async () => {
    const ctx = makeCtx();
    const p = runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), timed());
    answerCurrent(false);
    await vi.advanceTimersByTimeAsync(50);
    root.querySelector<HTMLButtonElement>('[data-testid="exercise-continue"]')!.click();
    await vi.advanceTimersByTimeAsync(300);
    await p;
    expect(clockOf(ctx).listeners).toBe(0);
  });

  it('a timeout honours the boss spark (no heart, a note)', async () => {
    const ctx = makeCtx();
    const absorb = vi.fn(() => true);
    void runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), { ...timed(), absorbHeartLoss: absorb });
    clockOf(ctx).advance(40000);
    await vi.advanceTimersByTimeAsync(50);
    expect(absorb).toHaveBeenCalledTimes(1);
    expect(ctx.store.get().hearts).toBe(5);
    expect(root.querySelector('[data-testid="spark-note"]')).not.toBeNull();
  });

  it('a wrong answer honours the boss spark too, and a correct one never asks', async () => {
    const ctx = makeCtx();
    const absorb = vi.fn(() => true);
    void runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), { context: 'boss', heartsAtStake: true, absorbHeartLoss: absorb });
    answerCurrent(false);
    await vi.advanceTimersByTimeAsync(50);
    expect(absorb).toHaveBeenCalledTimes(1);
    expect(ctx.store.get().hearts).toBe(5);

    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    const ctx2 = makeCtx();
    const absorb2 = vi.fn(() => true);
    void runExerciseOverlay(root, ctx2, specFor(ctx2, 'missing-letter', WORD), { context: 'boss', heartsAtStake: true, absorbHeartLoss: absorb2 });
    answerCurrent(true);
    await vi.advanceTimersByTimeAsync(1200);
    expect(absorb2).not.toHaveBeenCalled();
  });

  it('a timeout with nothing at stake costs no heart', async () => {
    const ctx = makeCtx();
    void runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), { context: 'warmup', heartsAtStake: false, timer: { key: 'missing-letter', limitMs: 40000 } });
    clockOf(ctx).advance(40000);
    await vi.advanceTimersByTimeAsync(50);
    expect(ctx.store.get().hearts).toBe(5);
  });

  it('is a timed fast creature when the context is mob: shows the 🧨 icon', () => {
    const ctx = makeCtx();
    void runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), { context: 'mob', heartsAtStake: true, timer: { key: 'missing-letter', limitMs: 40000 } });
    expect(root.querySelector('[data-testid="fast-mob-badge"]')?.textContent).toContain('🧨');
  });

  it('a normal creature has no icon and no fuse', () => {
    const ctx = makeCtx();
    void runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), { context: 'mob', heartsAtStake: true });
    expect(root.querySelector('[data-testid="fast-mob-badge"]')).toBeNull();
    expect(fuseEl()).toBeNull();
  });

  it('plays the hiss when the fuse starts burning', () => {
    const ctx = makeCtx();
    void runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), timed());
    expect(sfxOf(ctx).filter((s) => s === 'fuse-hiss')).toHaveLength(1);
  });

  it('the fuse waits while the page is hidden', () => {
    const ctx = makeCtx();
    void runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), timed());
    clockOf(ctx).advance(1000);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    clockOf(ctx).advance(10 * 60 * 1000, 1000);
    expect(currentFuse()?.paused).toBe(true);
    expect(root.querySelector('[data-testid="exercise-feedback"]')).toBeNull();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(currentFuse()?.paused).toBe(false);
    expect(currentFuse()?.elapsedMs).toBe(1000);
  });
});

describe('the fuse and the voice (hear types)', () => {
  /** A voice whose playback ends when the test says so. */
  function controlledVoice(ctx: AppCtx) {
    const pending: (() => void)[] = [];
    let plays = 0;
    (ctx.tts as unknown as { sayItem: () => Promise<void> }).sayItem = () => {
      plays += 1;
      return new Promise<void>((resolve) => { pending.push(resolve); });
    };
    return { end: () => pending.shift()?.(), plays: () => plays };
  }
  const opts = { context: 'boss' as const, heartsAtStake: true, timer: { key: 'hear-type' as const, limitMs: 45000 } };

  it('does not start burning until the first playback has ended', async () => {
    const ctx = makeCtx();
    const voice = controlledVoice(ctx);
    void runExerciseOverlay(root, ctx, specFor(ctx, 'hear-type', WORD), opts);
    clockOf(ctx).advance(300);
    expect(currentFuse()?.paused).toBe(true);
    await vi.advanceTimersByTimeAsync(500); // autoplay starts
    expect(voice.plays()).toBe(1);
    clockOf(ctx).advance(20000);
    expect(currentFuse()?.elapsedMs).toBe(0);
    voice.end();
    await vi.advanceTimersByTimeAsync(10);
    expect(currentFuse()?.paused).toBe(false);
    clockOf(ctx).advance(2000);
    expect(currentFuse()?.elapsedMs).toBe(2000);
  });

  it('pauses again during a replay and burns on after it', async () => {
    const ctx = makeCtx();
    const voice = controlledVoice(ctx);
    void runExerciseOverlay(root, ctx, specFor(ctx, 'hear-type', WORD), opts);
    await vi.advanceTimersByTimeAsync(500);
    voice.end();
    await vi.advanceTimersByTimeAsync(10);
    clockOf(ctx).advance(1000);
    root.querySelector<HTMLButtonElement>('[data-testid="exercise-hear"]')!.click();
    expect(voice.plays()).toBe(2);
    expect(currentFuse()?.paused).toBe(true);
    clockOf(ctx).advance(30000);
    expect(currentFuse()?.elapsedMs).toBe(1000);
    voice.end();
    await vi.advanceTimersByTimeAsync(10);
    expect(currentFuse()?.paused).toBe(false);
    clockOf(ctx).advance(500);
    expect(currentFuse()?.elapsedMs).toBe(1500);
  });

  it('a voice that fails still lets the fuse start (a broken voice never blocks)', async () => {
    const ctx = makeCtx();
    (ctx.tts as unknown as { sayItem: () => Promise<void> }).sayItem = () => Promise.reject(new Error('no voice'));
    void runExerciseOverlay(root, ctx, specFor(ctx, 'hear-type', WORD), opts);
    await vi.advanceTimersByTimeAsync(600);
    expect(currentFuse()?.paused).toBe(false);
  });

  it('no voice at all: the fuse starts at once', () => {
    const ctx = makeCtx();
    (ctx.tts as unknown as { available: () => boolean }).available = () => false;
    void runExerciseOverlay(root, ctx, specFor(ctx, 'hear-type', WORD), opts);
    expect(currentFuse()?.paused).toBe(false);
  });

  it('a type without voice playback starts at once (missing-letter)', () => {
    const ctx = makeCtx();
    void runExerciseOverlay(root, ctx, specFor(ctx, 'missing-letter', WORD), { context: 'boss', heartsAtStake: true, timer: { key: 'missing-letter', limitMs: 40000 } });
    expect(currentFuse()?.paused).toBe(false);
  });

  it('a timeout while the voice is mid-sentence cannot happen (the fuse is held)', async () => {
    const ctx = makeCtx();
    controlledVoice(ctx);
    void runExerciseOverlay(root, ctx, specFor(ctx, 'hear-type', WORD), opts);
    await vi.advanceTimersByTimeAsync(500);
    clockOf(ctx).advance(10 * 60 * 1000, 1000);
    expect(root.querySelector('[data-testid="exercise-feedback"]')).toBeNull();
    expect(ctx.store.get().hearts).toBe(5);
  });

  it('answering stops the fuse even if the first playback never ended', async () => {
    const ctx = makeCtx();
    controlledVoice(ctx);
    const p = runExerciseOverlay(root, ctx, specFor(ctx, 'hear-type', WORD), opts);
    await vi.advanceTimersByTimeAsync(500);
    answerCurrent(true);
    await vi.advanceTimersByTimeAsync(1200);
    expect((await p).correct).toBe(true);
    expect(clockOf(ctx).listeners).toBe(0);
  });
});

describe('the fuse on the robot sentence (broken-ai)', () => {
  it('starts burning only when the robot has finished its sentence and the child can fix it', async () => {
    const ctx = makeCtx();
    const spec = specFor(ctx, 'broken-ai', SENTENCE);
    void runExerciseOverlay(root, ctx, spec, { context: 'boss', heartsAtStake: true, timer: { key: 'broken-ai', limitMs: 105000 } });
    await vi.advanceTimersByTimeAsync(100);
    clockOf(ctx).advance(20000);
    expect(currentFuse()?.paused).toBe(true);
    expect(currentFuse()?.elapsedMs).toBe(0);
    root.querySelector<HTMLButtonElement>('[data-testid="robot-skip"]')!.click();
    await vi.advanceTimersByTimeAsync(55 * (spec.type === 'broken-ai' ? spec.shown.length : 40) + 400);
    expect(currentFuse()?.paused).toBe(false);
    clockOf(ctx).advance(1000);
    expect(currentFuse()?.elapsedMs).toBe(1000);
  });
});

describe('miss feedback: the heart can be won back, and the rule is read aloud', () => {
  const RULED = createContentRegistry().all()
    .find((i) => i.source === 'builtin' && i.kind === 'word' && misconceptionDistractors(i).length > 0)!;

  function ruledCtx(): AppCtx & { said: string[] } {
    const ctx = makeCtx() as AppCtx & { said: string[] };
    const items = [...ITEMS, RULED];
    ctx.said = [];
    (ctx as unknown as { content: unknown }).content = { all: () => items, get: (id: string) => items.find((i) => i.id === id) };
    (ctx.tts as unknown as { say: (t: string) => Promise<void> }).say = async (t: string) => { ctx.said.push(t); };
    return ctx;
  }

  async function missOnce(ctx: AppCtx): Promise<void> {
    const spec = generateExercise(RULED, 'pick-correct', { rng: ctx.rng, pool: [RULED], tts: true });
    const p = runExerciseOverlay(root, ctx, spec, { context: 'mining', heartsAtStake: true });
    answerCurrent(false);
    await vi.advanceTimersByTimeAsync(2000);
    root.querySelector<HTMLButtonElement>('[data-testid="exercise-continue"]')!.click();
    await vi.advanceTimersByTimeAsync(300);
    await p;
  }

  beforeEach(() => { session.itemMisses.clear(); });

  it('the heart-lost badge carries a small golden-apple icon that shows how to win the heart back', async () => {
    const ctx = makeCtx();
    const spec = specFor(ctx, 'pick-correct', WORD);
    void runExerciseOverlay(root, ctx, spec, { context: 'mining', heartsAtStake: true });
    answerCurrent(false);
    await vi.advanceTimersByTimeAsync(50);
    const note = root.querySelector('[data-testid="heart-lost-note"]')!;
    expect(note).not.toBeNull();
    const hint = note.querySelector('[data-testid="heart-recover-hint"]');
    expect(hint, 'apple hint inside the heart badge').not.toBeNull();
    expect(hint!.querySelector('.item-ico')).not.toBeNull();
    expect(hint!.getAttribute('aria-label') ?? '').toMatch(/תפוח/);
    expect(/[A-Za-z]/.test(hint!.getAttribute('aria-label') ?? '')).toBe(false);
  });

  it('after the second miss the rule is read aloud automatically, after the right word', async () => {
    const ctx = ruledCtx();
    await missOnce(ctx);
    expect(ctx.said, 'no rule read after the first miss').toEqual([]);
    ctx.store.update((s) => { s.hearts = 5; });
    const spec = generateExercise(RULED, 'pick-correct', { rng: ctx.rng, pool: [RULED], tts: true });
    void runExerciseOverlay(root, ctx, spec, { context: 'mining', heartsAtStake: true });
    answerCurrent(false);
    await vi.advanceTimersByTimeAsync(2000);
    const rule = root.querySelector('[data-testid="spell-rule"] .spell-rule-text')?.textContent ?? '';
    expect(rule).not.toBe('');
    expect(ctx.said).toEqual([rule]);
  });

  it('tapping continue stops a rule that is still being read', async () => {
    const ctx = ruledCtx();
    await missOnce(ctx);
    let cancels = 0;
    (ctx.tts as unknown as { say: () => Promise<void> }).say = () => new Promise<void>(() => undefined);
    (ctx.tts as unknown as { cancel: () => void }).cancel = () => { cancels++; };
    const spec = generateExercise(RULED, 'pick-correct', { rng: ctx.rng, pool: [RULED], tts: true });
    const p = runExerciseOverlay(root, ctx, spec, { context: 'mining', heartsAtStake: true });
    answerCurrent(false);
    await vi.advanceTimersByTimeAsync(2000);
    const before = cancels;
    root.querySelector<HTMLButtonElement>('[data-testid="exercise-continue"]')!.click();
    await vi.advanceTimersByTimeAsync(300);
    await p;
    expect(cancels).toBeGreaterThan(before);
  });

  it('the rule is not read when the voice is unavailable', async () => {
    const ctx = ruledCtx();
    (ctx.tts as unknown as { available: () => boolean }).available = () => false;
    await missOnce(ctx);
    const spec = generateExercise(RULED, 'pick-correct', { rng: ctx.rng, pool: [RULED], tts: true });
    void runExerciseOverlay(root, ctx, spec, { context: 'mining', heartsAtStake: true });
    answerCurrent(false);
    await vi.advanceTimersByTimeAsync(2000);
    expect(root.querySelector('[data-testid="spell-rule"]')).not.toBeNull();
    expect(ctx.said).toEqual([]);
  });
});
