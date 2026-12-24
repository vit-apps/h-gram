// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExerciseRunOptions } from '../../../../src/app/contracts';
import { currentFuse, exerciseClosed, exerciseShown } from '../../../../src/app/exercise-bridge';
import { recordCitadelWord } from '../../../../src/core/citadel';
import { generateExercise } from '../../../../src/core/exercises/generate';
import { ARENA, arenaLimitMs, arenaWordScore, waveType } from '../../../../src/core/citadel/arena';
import { createRng } from '../../../../src/core/rng';
import { timerStateOf } from '../../../../src/core/timer';
import type {
  CitadelTier, CitadelWordOutcome, ContentItem, ExerciseOutcome, ExerciseSpec, ExerciseType,
} from '../../../../src/core/types';
import { CITADEL_ARENA as T } from '../../../../src/i18n/citadel/arena';
import { ARENA_BEAT, ARENA_CONTEXT, arenaTaps, arenaWrongTap, comboOf, createArenaStation } from '../../../../src/ui/screens/citadel/arena';
import type { StationEnv, StationUi } from '../../../../src/ui/screens/citadel/station-api';
import { runExerciseOverlay } from '../../../../src/ui/screens/exercise';
import { makeHarness, NOW, setProgress } from '../math-harness';
import type { Harness } from '../math-harness';

// ───────────── the rig: the real store and content, a scripted overlay the test resolves by hand ─────────────

type Kind = 'right' | 'wrong' | 'timeout';
interface Run { spec: ExerciseSpec; opts: ExerciseRunOptions; resolve: (o: ExerciseOutcome) => void; reject: (e: unknown) => void }
interface Rig {
  h: Harness;
  ui: StationUi;
  stage: HTMLElement;
  runs: Run[];
  records: { id: string; outcome: CitadelWordOutcome }[];
  finishes: { completed: boolean; correctWords: number; score: number | undefined }[];
  fuseCalls: (number | null)[];
  lanterns: () => number;
  lost: () => number;
}

interface Opts {
  tier?: CitadelTier;
  seed?: number;
  timers?: boolean;
  /** How many bank words the child knows (at level 5, answered correctly). Default: all words. */
  known?: number;
  level?: number;
  arenaBest?: number;
}

let rigs: Rig[] = [];
let stageEl: HTMLElement;

function mount(o: Opts = {}): Rig {
  const h = makeHarness({ seed: o.seed ?? 4, timers: o.timers });
  const words = h.ctx.content.all().filter((c) => c.kind === 'word' && c.source !== 'parent');
  for (const w of words.slice(0, o.known ?? words.length)) setProgress(h.state(), w.id, o.level ?? 5);
  if (o.arenaBest !== undefined) h.state().citadel.arenaBest = o.arenaBest;
  const runs: Run[] = [];
  h.ctx.runExercise = (spec, opts) => new Promise<ExerciseOutcome>((resolve, reject) => {
    runs.push({ spec, opts, resolve, reject });
    exerciseShown(spec, (correct) => {
      runs[runs.length - 1]?.resolve({ spec, correct, timeMs: 4000, replayed: false });
    });
  });
  const records: Rig['records'] = [];
  const finishes: Rig['finishes'] = [];
  const fuseCalls: (number | null)[] = [];
  let left = 3;
  const tier = o.tier ?? 'stone';
  const env: StationEnv = {
    ctx: h.ctx, stage: stageEl, station: 'arena', tier, seed: o.seed ?? 7,
    keyboard: () => undefined,
    lanterns: () => left,
    loseLantern: () => { left = Math.max(0, left - 1); return left; },
    record(item: ContentItem, outcome: CitadelWordOutcome) {
      records.push({ id: item.id, outcome });
      h.ctx.store.update((s) => { recordCitadelWord(s, item, outcome, 'arena', NOW); });
    },
    fuse: (limit) => { fuseCalls.push(limit); },
    finish: (r) => { finishes.push({ completed: r.completed, correctWords: r.correctWords, score: r.score }); },
  };
  const ui = createArenaStation(env);
  const rig: Rig = { h, ui, stage: stageEl, runs, records, finishes, fuseCalls, lanterns: () => left, lost: () => 3 - left };
  rigs.push(rig);
  return rig;
}

const q = (id: string): HTMLElement | null => stageEl.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string): string => q(id)?.textContent ?? '';
const score = (): number => Number(q('ar-score')?.dataset.score ?? NaN);
const step = (): string => stageEl.querySelector<HTMLElement>('[data-step]')?.dataset.step ?? '';

/** The pause that ends with the next exercise being shown (a wave change takes the longest). */
async function untilNextExercise(rig: Rig): Promise<void> {
  const before = rig.runs.length;
  for (let i = 0; i < 6 && rig.runs.length === before; i++) await vi.advanceTimersByTimeAsync(ARENA_BEAT.word + ARENA_BEAT.wave + 50);
}
/** Start the first word. */
async function begin(rig: Rig): Promise<void> {
  await vi.advanceTimersByTimeAsync(ARENA_BEAT.intro + 50);
  expect(rig.runs.length).toBe(1);
}
const last = (rig: Rig): Run => {
  const r = rig.runs[rig.runs.length - 1];
  if (!r) throw new Error('no exercise is open');
  return r;
};
/** Resolve the open exercise like the overlay would, then run the pause to the next one. */
async function answer(rig: Rig, kind: Kind, o: { next?: boolean } = {}): Promise<void> {
  const r = last(rig);
  const timedOut = kind === 'timeout';
  r.resolve({
    spec: r.spec, correct: kind === 'right', timeMs: timedOut ? r.opts.timer?.limitMs ?? 0 : 4000, replayed: false,
    ...(timedOut ? { timedOut: true } : {}),
  });
  await vi.advanceTimersByTimeAsync(1);
  if (o.next !== false && rig.finishes.length === 0) await untilNextExercise(rig);
}

beforeEach(() => {
  vi.useFakeTimers();
  stageEl = document.createElement('div');
  document.body.appendChild(stageEl);
});
afterEach(() => {
  for (const r of rigs) r.ui.dispose();
  rigs = [];
  exerciseClosed();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

function expectClean(): void {
  expect(stageEl.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
  expect(/[A-Za-z]/.test(stageEl.textContent ?? '')).toBe(false);
  stageEl.querySelectorAll('[aria-label], [title], [alt], [placeholder]').forEach((e) => {
    for (const a of ['aria-label', 'title', 'alt', 'placeholder']) expect(/[A-Za-z]/.test(e.getAttribute(a) ?? '')).toBe(false);
  });
  stageEl.querySelectorAll('button').forEach((b) => expect(b.getAttribute('data-testid')).toBeTruthy());
}

// ───────────── structure ─────────────

describe('arena station: structure', () => {
  it('shows the first wave: 4 gates, score 0, no input, Hebrew only, nothing asked of the phone keyboard', () => {
    const rig = mount();
    expectClean();
    expect(q('ct-arena')?.dataset.tier).toBe('stone');
    expect(stageEl.querySelectorAll('[data-testid^="ar-gate-"]').length).toBe(ARENA.wordsPerWave);
    expect(text('ar-wave')).toBe(T.wave(1));
    expect(score()).toBe(0);
    expect(text('ar-best')).toBe(T.noBest);
    expect(text('ar-combo')).toBe(T.combo(1));
    expect(step()).toBe('wave-1-word-1');
    expect(rig.runs.length).toBe(0);
  });

  it('shows the personal best at the gate', () => {
    mount({ arenaBest: 340 });
    expect(text('ar-best')).toBe(T.best(340));
  });

  it('never prints the word the child has to spell on the arena', async () => {
    const rig = mount();
    await begin(rig);
    const shown = stageEl.textContent ?? '';
    const answerText = last(rig).spec.answer;
    expect(shown.includes(answerText)).toBe(false);
    expectClean();
  });

  it('is deterministic from the seed and varies between seeds', async () => {
    const ids = async (seed: number): Promise<string[]> => {
      const rig = mount({ seed });
      await begin(rig);
      for (let i = 0; i < 3; i++) await answer(rig, 'right');
      const out = rig.runs.map((r) => r.spec.itemId);
      rig.ui.dispose();
      return out;
    };
    const a = await ids(7);
    expect(await ids(7)).toEqual(a);
    expect(await ids(8)).not.toEqual(a);
  });

  it('dispose stops every pause: no exercise opens afterwards', async () => {
    const rig = mount();
    rig.ui.dispose();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(rig.runs.length).toBe(0);
    expect(stageEl.children.length).toBe(0);
  });
});

// ───────────── waves ─────────────

describe('arena station: wave progression', () => {
  it('stone: 4 words a wave; waves 1-2 scramble, 3-4 hear-tiles, 5+ hear-type', async () => {
    const rig = mount();
    await begin(rig);
    const types: ExerciseType[] = [];
    for (let w = 1; w <= 6; w++) {
      for (let i = 1; i <= ARENA.wordsPerWave; i++) {
        expect(step()).toBe(`wave-${w}-word-${i}`);
        types.push(last(rig).spec.type);
        expect(last(rig).opts.progress).toEqual({ index: i - 1, total: ARENA.wordsPerWave });
        await answer(rig, 'right');
      }
    }
    const expected = (w: number): ExerciseType => waveType(w, 'stone');
    types.forEach((t, k) => expect(t).toBe(expected(Math.floor(k / ARENA.wordsPerWave) + 1)));
    expect(types.slice(0, 8)).toEqual(Array(8).fill('scramble'));
    expect(types.slice(8, 16)).toEqual(Array(8).fill('hear-tiles'));
    expect(types.slice(16, 20)).toEqual(Array(4).fill('hear-type'));
    // the 24th answer was followed by the pause that starts wave 7
    expect(text('ar-wave')).toBe(T.wave(7));
  });

  it('iron starts at hear-tiles and diamond at hear-type (the tier skips waves)', async () => {
    for (const [tier, first] of [['iron', 'hear-tiles'], ['diamond', 'hear-type']] as const) {
      const rig = mount({ tier });
      await begin(rig);
      expect(last(rig).spec.type).toBe(first);
      expect(waveType(1, tier)).toBe(first);
      rig.ui.dispose();
      exerciseClosed();
    }
  });

  it('every wave is faster than the last: the fuse is the child\'s own limit x the wave factor, floor kept', async () => {
    const rig = mount();
    await begin(rig);
    const limits: number[] = [];
    for (let i = 0; i < 8; i++) {
      const r = last(rig);
      const wave = Math.floor(i / ARENA.wordsPerWave) + 1;
      const factor = Math.max(ARENA.minFactor, ARENA.faster ** (wave - 1));
      expect(r.opts.timer).not.toBeNull();
      expect(r.opts.timer?.key).toBe(r.spec.type);
      expect(r.opts.timer?.limitMs).toBe(arenaLimitMs(rig.h.state(), r.spec, factor));
      limits.push(r.opts.timer?.limitMs ?? 0);
      await answer(rig, 'right');
    }
    // the same exercise type (waves 1-2 are both scramble): wave 2 burns at most as long as wave 1
    expect(Math.max(...limits.slice(4))).toBeLessThanOrEqual(Math.max(...limits.slice(0, 4)));
  });

  it('a wave uses fresh words: none of the last wave\'s words again while the pool has others', async () => {
    const rig = mount();
    await begin(rig);
    const seenByWave: string[][] = [[], [], []];
    for (let i = 0; i < 12; i++) {
      seenByWave[Math.floor(i / 4)]?.push(last(rig).spec.itemId);
      await answer(rig, 'right');
    }
    for (let w = 1; w < 3; w++) {
      for (const id of seenByWave[w] ?? []) expect(seenByWave[w - 1]).not.toContain(id);
    }
    for (const w of seenByWave) expect(new Set(w).size).toBe(4);
  });

  it('plays only words the child knows at level 3+ (never an unseen word)', async () => {
    const rig = mount({ known: 10, level: 4 });
    const known = new Set(rig.h.ctx.content.all().filter((c) => c.kind === 'word').slice(0, 10).map((c) => c.id));
    await begin(rig);
    for (let i = 0; i < 6; i++) {
      expect(known.has(last(rig).spec.itemId)).toBe(true);
      await answer(rig, 'right');
    }
  });

  it('shows a wave banner and the wave number in step with the game', async () => {
    const rig = mount();
    await begin(rig);
    expect(text('ar-banner')).toBe(T.waveStart(1));
    for (let i = 0; i < 4; i++) await answer(rig, 'right');
    expect(text('ar-banner')).toBe(T.waveStart(2));
    expect(q('ar-wave')?.dataset.wave).toBe('2');
    expect(q('ct-arena')?.dataset.wave).toBe('2');
  });

  it('opens each exercise as a quest-style overlay with no hearts at stake', async () => {
    const rig = mount();
    await begin(rig);
    expect(last(rig).opts.context).toBe(ARENA_CONTEXT);
    expect(last(rig).opts.heartsAtStake).toBe(false);
  });
});

// ───────────── combo and score ─────────────

describe('arena station: combo scoring', () => {
  it('comboOf: x1, x2 after 3 in a row, x3 after 6, never more', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 20].map(comboOf)).toEqual([1, 1, 1, 2, 2, 2, 3, 3, 3]);
    for (let s = 0; s < 12; s++) expect(arenaWordScore(s)).toBe(ARENA.pointsPerWord * comboOf(s));
  });

  it('scores 10 x combo per correct word and lights the torches at 3 and 6 in a row', async () => {
    const rig = mount();
    await begin(rig);
    const expected = [10, 20, 30, 50, 70, 90, 120, 150];
    const torches = (): string => `${q('ar-torch-1')?.dataset.lit}/${q('ar-torch-2')?.dataset.lit}`;
    const seen: string[] = [];
    const totals: number[] = [];
    for (let i = 0; i < 8; i++) {
      await answer(rig, 'right', { next: false });
      totals.push(score());
      seen.push(torches());
      if (i < 7) await untilNextExercise(rig);
    }
    // words 1-3 at x1 (30), 4-6 at x2 (60), then x3 (30 each): 10,20,30,50,70,90,120,150
    expect(totals).toEqual(expected);
    expect(seen).toEqual(['false/false', 'false/false', 'true/false', 'true/false', 'true/false', 'true/true', 'true/true', 'true/true']);
    expect(rig.finishes.length).toBe(0);
    expect(rig.h.sfx.filter((s) => s === 'combo').length).toBe(2);
  });

  it('shows the multiplier and the progress to the next torch', async () => {
    const rig = mount();
    await begin(rig);
    expect(q('ar-combo')?.dataset.combo).toBe('1');
    await answer(rig, 'right');
    expect(q('ar-combo')?.dataset.streak).toBe('1');
    expect(Array.from(q('ar-pips')?.children ?? []).map((p) => (p as HTMLElement).dataset.on)).toEqual(['true', 'false', 'false']);
    await answer(rig, 'right');
    await answer(rig, 'right');
    expect(q('ar-combo')?.dataset.combo).toBe('2');
    expect(text('ar-combo')).toBe(T.combo(2));
  });

  it('a wrong word resets the combo; the next correct word scores x1 again', async () => {
    const rig = mount();
    await begin(rig);
    for (let i = 0; i < 4; i++) await answer(rig, 'right');
    expect(score()).toBe(10 + 10 + 10 + 20);
    expect(q('ar-combo')?.dataset.combo).toBe('2');
    await answer(rig, 'wrong');
    expect(q('ar-combo')?.dataset.combo).toBe('1');
    expect(q('ar-torch-1')?.dataset.lit).toBe('false');
    await answer(rig, 'right');
    expect(score()).toBe(50 + 10);
  });

  it('a timeout also resets the combo', async () => {
    const rig = mount();
    await begin(rig);
    for (let i = 0; i < 3; i++) await answer(rig, 'right');
    await answer(rig, 'timeout');
    expect(q('ar-combo')?.dataset.streak).toBe('0');
    await answer(rig, 'right');
    expect(score()).toBe(40);
  });

  it('reports the score and the correct words when the run ends', async () => {
    const rig = mount();
    await begin(rig);
    for (let i = 0; i < 4; i++) await answer(rig, 'right');
    await answer(rig, 'wrong');
    await answer(rig, 'wrong');
    await answer(rig, 'wrong', { next: false });
    expect(rig.finishes).toEqual([{ completed: false, correctWords: 4, score: 10 + 10 + 10 + 20 }]);
  });
});

// ───────────── mastery ─────────────

describe('arena station: what is recorded', () => {
  it('a correct word is recorded as produced, a wrong word as a miss that the night will see', async () => {
    const rig = mount();
    await begin(rig);
    const a = last(rig).spec.itemId;
    await answer(rig, 'right');
    const b = last(rig).spec.itemId;
    await answer(rig, 'wrong');
    expect(rig.records).toEqual([{ id: a, outcome: 'produced' }, { id: b, outcome: 'wrong' }]);
    expect(rig.h.state().night.pendingMisses).toContain(b);
    expect(rig.h.state().citadel.seals[a]).toEqual(['arena']);
  });

  it('a timeout costs a lantern and records NOTHING in the progress or the night', async () => {
    const rig = mount();
    await begin(rig);
    const id = last(rig).spec.itemId;
    const before = structuredClone(rig.h.state().progress[id]);
    const missesBefore = [...rig.h.state().night.pendingMisses];
    const wrongBefore = rig.h.state().stats ? structuredClone(rig.h.state().stats) : null;
    await answer(rig, 'timeout');
    expect(rig.lost()).toBe(1);
    expect(rig.records).toEqual([{ id, outcome: 'timeout' }]);
    expect(rig.h.state().progress[id]).toEqual(before);
    expect(rig.h.state().night.pendingMisses).toEqual(missesBefore);
    expect(rig.h.state().citadel.seals[id]).toBeUndefined();
    if (wrongBefore) expect(rig.h.state().stats).toEqual(wrongBefore);
    expect(step()).toBe('wave-1-word-2');
  });

  it('a timeout relaxes the child\'s fuse for that exercise type, as in every timed fight', async () => {
    const rig = mount();
    await begin(rig);
    const key = last(rig).spec.type;
    expect(timerStateOf(rig.h.state(), key).timeoutsInRow).toBe(0);
    await answer(rig, 'timeout');
    expect(timerStateOf(rig.h.state(), key).timeoutsInRow).toBe(1);
  });

  it('a correct answer adds a speed sample to the same adaptive timer', async () => {
    const rig = mount();
    await begin(rig);
    const key = last(rig).spec.type;
    expect(timerStateOf(rig.h.state(), key).ratios.length).toBe(0);
    await answer(rig, 'right');
    expect(timerStateOf(rig.h.state(), key).ratios.length).toBe(1);
  });

  it('hearts are never touched', async () => {
    const rig = mount();
    const hearts = rig.h.state().hearts;
    await begin(rig);
    await answer(rig, 'wrong');
    await answer(rig, 'timeout');
    expect(rig.h.state().hearts).toBe(hearts);
  });
});

// ───────────── lanterns and the end of the run ─────────────

describe('arena station: lanterns and the end', () => {
  it('a wrong word blows out one lantern and the game goes on', async () => {
    const rig = mount();
    await begin(rig);
    await answer(rig, 'wrong');
    expect(rig.lanterns()).toBe(2);
    expect(rig.finishes.length).toBe(0);
    expect(rig.runs.length).toBe(2);
    expect(text('ar-msg')).toBe(T.wordOf(2, 4));
  });

  it('the third lost lantern ends the run in the same tick, with the score, not completed', async () => {
    const rig = mount();
    await begin(rig);
    await answer(rig, 'right');
    await answer(rig, 'wrong');
    await answer(rig, 'timeout');
    const r = last(rig);
    r.resolve({ spec: r.spec, correct: false, timeMs: 3000, replayed: false });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    // no timer has run since the last answer: the finish is not waiting for a pause
    expect(rig.finishes).toEqual([{ completed: false, correctWords: 1, score: 10 }]);
    expect(rig.lanterns()).toBe(0);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(rig.finishes.length).toBe(1);
    expect(rig.runs.length).toBe(4);
  });

  it('a mix of wrong words and timeouts counts the same: three lanterns', async () => {
    const rig = mount();
    await begin(rig);
    await answer(rig, 'timeout');
    await answer(rig, 'timeout');
    await answer(rig, 'timeout', { next: false });
    expect(rig.finishes.length).toBe(1);
    expect(rig.finishes[0]?.correctWords).toBe(0);
    expect(rig.finishes[0]?.score).toBe(0);
  });

  it('after 3 minutes the run ends as completed, after the current word', async () => {
    const rig = mount();
    await begin(rig);
    await answer(rig, 'right');
    rig.h.clock.advance(ARENA.maxMs + 1);
    await answer(rig, 'right', { next: false });
    expect(text('ar-msg')).toBe(T.timeUp);
    expect(rig.finishes.length).toBe(0);
    await vi.advanceTimersByTimeAsync(ARENA_BEAT.end + 50);
    expect(rig.finishes).toEqual([{ completed: true, correctWords: 2, score: 20 }]);
    expect(rig.runs.length).toBe(2);
  });

  it('just under 3 minutes: the arena goes on', async () => {
    const rig = mount();
    await begin(rig);
    rig.h.clock.advance(ARENA.maxMs - 1000);
    await answer(rig, 'right');
    expect(rig.finishes.length).toBe(0);
    expect(rig.runs.length).toBe(2);
  });

  it('a failing overlay ends the run instead of freezing it', async () => {
    const rig = mount();
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await begin(rig);
    last(rig).reject(new Error('boom'));
    await vi.advanceTimersByTimeAsync(1);
    expect(rig.finishes.length).toBe(1);
    expect(rig.finishes[0]?.completed).toBe(false);
    err.mockRestore();
  });
});

// ───────────── the personal best ─────────────

describe('arena station: personal best', () => {
  it('crossing the best lights a new-best line once, with confetti and the combo sound', async () => {
    const rig = mount({ arenaBest: 25 });
    await begin(rig);
    await answer(rig, 'right');
    await answer(rig, 'right');
    expect(q('ar-best')?.dataset.new).toBeUndefined();
    await answer(rig, 'right', { next: false });
    expect(score()).toBe(30);
    expect(q('ar-best')?.dataset.new).toBe('1');
    expect(text('ar-best')).toBe(T.best(30));
    expect(text('ar-msg')).toBe(T.newBest);
    expect(stageEl.querySelector('.confetti')).not.toBeNull();
    expect(rig.h.sfx).toContain('combo');
  });

  it('with no best yet there is no fanfare mid-run (the chest shows the first best)', async () => {
    const rig = mount({ arenaBest: 0 });
    await begin(rig);
    await answer(rig, 'right');
    expect(q('ar-best')?.dataset.new).toBeUndefined();
    expect(text('ar-best')).toBe(T.best(10));
  });
});

// ───────────── timers off ─────────────

describe('arena station: timers on and off', () => {
  it('timers on: every exercise gets a fuse and the host fuse slot is not used', async () => {
    const rig = mount({ timers: true });
    await begin(rig);
    for (let i = 0; i < 5; i++) {
      const t = last(rig).opts.timer;
      expect(t).toBeTruthy();
      expect(t?.limitMs).toBeGreaterThan(0);
      await answer(rig, 'right');
    }
    expect(rig.fuseCalls).toEqual([]);
    expect(q('ct-arena')?.dataset.timers).toBe('1');
  });

  it('timers off: no exercise has a fuse, the host gets none, and a mistake still costs a lantern', async () => {
    const rig = mount({ timers: false });
    await begin(rig);
    for (let i = 0; i < 6; i++) {
      expect(last(rig).opts.timer ?? null).toBeNull();
      await answer(rig, i === 2 ? 'wrong' : 'right');
    }
    expect(rig.fuseCalls.filter((c) => c !== null)).toEqual([]);
    expect(q('ct-arena')?.dataset.timers).toBe('0');
    expect(rig.lost()).toBe(1);
    // the score counts the correct answers: 5 right words (one wrong in the middle breaks the combo)
    expect(score()).toBe(10 + 10 + 10 + 10 + 10);
  });

  it('timers off: the timer adaptation never relaxes (nothing timed ran)', async () => {
    const rig = mount({ timers: false });
    await begin(rig);
    const key = last(rig).spec.type;
    await answer(rig, 'wrong');
    expect(timerStateOf(rig.h.state(), key).factor).toBe(3);
  });

  it('the setting is read for every word: switching timers off mid-run takes effect at the next word', async () => {
    const rig = mount({ timers: true });
    await begin(rig);
    expect(last(rig).opts.timer).toBeTruthy();
    rig.h.state().settings.timers = false;
    await answer(rig, 'right');
    expect(last(rig).opts.timer ?? null).toBeNull();
  });
});

// ───────────── too few words ─────────────

describe('arena station: not enough known words', () => {
  it('shows a gentle message and a way out when the child knows no word at all', () => {
    const rig = mount({ known: 0 });
    expect(q('ct-arena')?.dataset.empty).toBe('1');
    expect(text('ar-msg')).toBe(T.empty);
    expect(rig.runs.length).toBe(0);
    expectClean();
    q('ar-empty-done')!.click();
    expect(rig.finishes).toEqual([{ completed: false, correctWords: 0, score: 0 }]);
  });

  it('autoAnswer takes the way out of the empty state', () => {
    const rig = mount({ known: 0 });
    rig.ui.autoAnswer(true);
    expect(rig.finishes.length).toBe(1);
  });

  it('a child with a few known words but none at level 3 still plays the arena (the gate relaxes, never the run)', async () => {
    const rig = mount({ known: 6, level: 1 });
    await begin(rig);
    expect(last(rig).spec.itemId).toBeTruthy();
  });

  it('a small pool repeats words from wave to wave instead of ending the arena', async () => {
    const rig = mount({ known: 5, level: 5 });
    await begin(rig);
    for (let i = 0; i < 10; i++) await answer(rig, 'right');
    expect(rig.runs.length).toBeGreaterThanOrEqual(10);
    expect(rig.finishes.length).toBe(0);
  });
});

// ───────────── the test bridge ─────────────

describe('arena station: test bridge', () => {
  it('autoAnswer skips the pause and answers the open exercise through the exercise bridge', async () => {
    const rig = mount();
    expect(rig.runs.length).toBe(0);
    rig.ui.autoAnswer(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(rig.runs.length).toBe(1);
    expect(score()).toBe(10);
    // and again, straight through the pause that follows (x1 until the third in a row)
    rig.ui.autoAnswer(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(score()).toBe(20);
  });

  it('autoAnswer(false) is a real wrong answer', async () => {
    const rig = mount();
    rig.ui.autoAnswer(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(rig.lost()).toBe(1);
    expect(rig.records[0]?.outcome).toBe('wrong');
  });

  it('autoAnswer walks through a wave change (two pauses in a row)', async () => {
    const rig = mount();
    for (let i = 0; i < 9; i++) {
      rig.ui.autoAnswer(true);
      await vi.advanceTimersByTimeAsync(1);
    }
    // nine words are answered; the label already names the tenth
    expect(step()).toBe('wave-3-word-2');
    expect(rig.runs.length).toBe(9);
  });

  it('autoAnswer after the end does nothing', async () => {
    const rig = mount();
    for (let i = 0; i < 3; i++) { rig.ui.autoAnswer(false); await vi.advanceTimersByTimeAsync(1); }
    expect(rig.finishes.length).toBe(1);
    rig.ui.autoAnswer(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(rig.finishes.length).toBe(1);
    expect(rig.runs.length).toBe(3);
  });

  it('solution() is empty between words and the taps of the open exercise during one; wrongTap starts a wrong answer', async () => {
    const rig = mount();
    expect(rig.ui.solution()).toEqual([]);
    expect(rig.ui.wrongTap()).toBeNull();
    await begin(rig);
    expect(rig.ui.solution()).toEqual(arenaTaps(last(rig).spec));
    expect(rig.ui.solution().length).toBeGreaterThan(2);
    // nothing placed yet: the first tile of the reversed (wrong) order
    const wrong = rig.ui.wrongTap();
    expect(wrong?.testid).toMatch(/^tile-\d+$/);
    expect(wrong).toEqual(arenaWrongTap(last(rig).spec));
    await answer(rig, 'right', { next: false });
    expect(rig.ui.solution()).toEqual([]);
    expect(rig.ui.wrongTap()).toBeNull();
  });

  it('exposes a step label per word for the host', async () => {
    const rig = mount();
    await begin(rig);
    const labels = [step()];
    for (let i = 0; i < 5; i++) { await answer(rig, 'right'); labels.push(step()); }
    expect(labels).toEqual(['wave-1-word-1', 'wave-1-word-2', 'wave-1-word-3', 'wave-1-word-4', 'wave-2-word-1', 'wave-2-word-2']);
  });
});

// ───────────── arenaTaps against the real overlay ─────────────

describe('arena station: the solution taps solve the real overlay', () => {
  /** A real bank word with a final letter (the tiles must match the final form), built by the core generator. */
  const specOf = (rig: Rig, type: ExerciseType): ExerciseSpec => {
    const words = rig.h.ctx.content.all().filter((c) => c.kind === 'word');
    const item = words.find((w) => /[ךםןףץ]/.test(w.text) && !/['׳]/.test(w.text)) ?? words[0]!;
    return generateExercise(item, type, { rng: createRng(5), pool: [], tts: true });
  };

  for (const type of ['scramble', 'hear-tiles', 'hear-type'] as const) {
    it(`${type}: tapping solution() through the overlay's own buttons gives a correct outcome`, async () => {
      const rig = mount();
      const spec = specOf(rig, type);
      const overlay = document.createElement('div');
      document.body.appendChild(overlay);
      const p = runExerciseOverlay(overlay, rig.h.ctx, spec, { context: ARENA_CONTEXT, heartsAtStake: false });
      for (const tap of arenaTaps(spec)) {
        const el = overlay.querySelector<HTMLButtonElement>(`[data-testid="${tap.testid}"]:not([disabled])`);
        if (!el) throw new Error(`no tap target ${tap.testid}`);
        el.click();
      }
      await vi.advanceTimersByTimeAsync(1500);
      const out = await p;
      expect(out.correct).toBe(true);
      expect(out.spec.itemId).toBe(spec.itemId);
    });
  }

  it('other exercise types have no taps (the arena never builds them)', () => {
    expect(arenaTaps({ type: 'pick-correct', itemId: 'w-x', options: ['א', 'ב'], answer: 'א', speak: false })).toEqual([]);
  });
});

// ───────────── the whole thing through the real overlay ─────────────

describe('arena station: with the real exercise overlay', () => {
  function mountReal(o: Opts = {}): { rig: Rig; overlay: HTMLElement } {
    const rig = mount(o);
    const overlay = document.createElement('div');
    document.body.appendChild(overlay);
    rig.h.ctx.runExercise = (spec, opts) => runExerciseOverlay(overlay, rig.h.ctx, spec, opts);
    return { rig, overlay };
  }

  it('timers on: the child sees a fuse; a burnt fuse costs a lantern, records nothing and needs one tap to go on', async () => {
    const { rig, overlay } = mountReal({ timers: true });
    await vi.advanceTimersByTimeAsync(ARENA_BEAT.intro + 50);
    expect(overlay.querySelector('[data-testid="exercise"]')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(700); // the voice plays once, then the fuse is lit
    const fuse = currentFuse();
    expect(fuse).not.toBeNull();
    const id = overlay.querySelector<HTMLElement>('[data-testid="exercise"]')!.dataset.item!;
    const before = structuredClone(rig.h.state().progress[id]);
    rig.h.clock.advance((fuse?.limitMs ?? 0) + 1);
    await vi.advanceTimersByTimeAsync(300);
    overlay.querySelector<HTMLButtonElement>('[data-testid="exercise-continue"]')!.click();
    await vi.advanceTimersByTimeAsync(400);
    expect(rig.lost()).toBe(1);
    expect(rig.records).toEqual([{ id, outcome: 'timeout' }]);
    expect(rig.h.state().progress[id]).toEqual(before);
    expect(rig.h.state().hearts).toBe(5);
  });

  it('timers off: the overlay shows no fuse at all', async () => {
    const { overlay } = mountReal({ timers: false });
    await vi.advanceTimersByTimeAsync(ARENA_BEAT.intro + 800);
    expect(overlay.querySelector('[data-testid="exercise"]')).not.toBeNull();
    expect(overlay.querySelector('[data-testid="exercise-fuse"]')).toBeNull();
    expect(currentFuse()).toBeNull();
  });

  it('a whole word with real taps: tiles, submit, then the next word opens after the short pause', async () => {
    const { rig, overlay } = mountReal();
    await vi.advanceTimersByTimeAsync(ARENA_BEAT.intro + 50);
    const first = overlay.querySelector<HTMLElement>('[data-testid="exercise"]')!.dataset.item;
    for (const tap of rig.ui.solution()) overlay.querySelector<HTMLButtonElement>(`[data-testid="${tap.testid}"]:not([disabled])`)!.click();
    await vi.advanceTimersByTimeAsync(50);
    expect(score()).toBe(10);
    expect(rig.records[0]?.outcome).toBe('produced');
    expect(step()).toBe('wave-1-word-2');
    // the pause shows the arena, then the next word's overlay opens
    await vi.advanceTimersByTimeAsync(ARENA_BEAT.word + 400);
    const next = Array.from(overlay.querySelectorAll<HTMLElement>('[data-testid="exercise"]')).filter((e) => !e.classList.contains('ex-out'));
    expect(next.length).toBe(1);
    expect(next[0]?.dataset.item).not.toBe(first);
  });

  it('answering through the bridge, as the e2e does, goes through the same overlay code', async () => {
    const { rig, overlay } = mountReal();
    rig.ui.autoAnswer(true);
    await vi.advanceTimersByTimeAsync(1300);
    expect(score()).toBe(10);
    expect(rig.records.map((r) => r.outcome)).toEqual(['produced']);
    expect(overlay.querySelectorAll('[data-testid="exercise"]:not(.ex-out)').length).toBeLessThanOrEqual(1);
  });
});
