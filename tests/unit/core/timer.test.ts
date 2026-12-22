import { describe, expect, it } from 'vitest';
import type {
  ColumnSpec, CompareSpec, ExerciseContext, ExerciseSpec, ExerciseType, FactSpec, MathExerciseSpec, MathTimerKey,
  SaveState, TimerKey, TowerSpec, WellSpec,
} from '../../../src/core/types';
import {
  encounterTimer, expectedMs, initialLimitMs, onTimedWrong, onTimeout, recordTimerSample, TIMER, timedEncounter,
  limitBaseMs, timerKeyOf, timerLimit, timerStateOf,
} from '../../../src/core/timer';
import { state } from './fixtures';

const S = 1000;

// ───────────── spec fixtures (shapes from src/core/math-types.ts; values irrelevant to the timer are dummies) ─────────────

function column(op: '+' | '-', digitsWritten: number, regroupings: number): ColumnSpec {
  return {
    game: 'column', itemId: op === '+' ? 'm-add.1' : 'm-sub.1', step: 'plain', seed: 1,
    timerKey: op === '+' ? 'vertical-add' : 'vertical-sub',
    op, operands: [10, 10], answer: 20, cols: [], leadingOptional: 0, digitsWritten, regroupings,
  };
}
function fact(form: FactSpec['form'] = 'type'): FactSpec {
  return { game: 'fact', itemId: 'f-3x7', step: 'fact-type', seed: 1, timerKey: 'fact', a: 3, b: 7, form, product: 21, answer: 21 };
}
function tower(digitsWritten: number, regroupings: number): TowerSpec {
  return {
    game: 'tower', itemId: 'm-mul.1', step: 'plain', seed: 1, timerKey: 'vertical-mul',
    a: 47, b: 6, answer: 282, floors: [], roof: null, digitsWritten, regroupings,
  };
}
function compare(): CompareSpec {
  return {
    game: 'compare', itemId: 'm-cmp.1', step: 'plain', seed: 1, timerKey: 'frac-compare',
    left: { n: 1, d: 4 }, right: { n: 3, d: 4 }, answer: 'right', view: 'picture',
  };
}
function well(form: WellSpec['form']): WellSpec {
  return {
    game: 'well', itemId: 'm-fadd.1', step: 'plain', seed: 1, timerKey: 'frac-add',
    a: { n: 2, d: 8 }, b: { n: 3, d: 8 }, sum: { n: 5, d: 8 }, form, reduce: false,
    expected: { whole: 0, n: 5, d: 8 }, fields: form === 'mixed' ? ['whole', 'n', 'd'] : ['n', 'd'],
  };
}
function wordEx(type: ExerciseType): ExerciseSpec {
  return { type, itemId: 'w-x', answer: 'א', speak: true } as unknown as ExerciseSpec;
}

const WORD_TYPES: ExerciseType[] = [
  'missing-letter', 'pick-correct', 'scramble', 'sound-alike', 'hear-tiles', 'hear-type',
  'find-mob', 'missing-word', 'dictation', 'broken-ai',
];

/** One representative exercise per timer key (math keys at their base size). */
const SAMPLE: Record<TimerKey, ExerciseSpec | MathExerciseSpec> = {
  ...Object.fromEntries(WORD_TYPES.map((t) => [t, wordEx(t)])) as Record<ExerciseType, ExerciseSpec>,
  fact: fact(),
  'vertical-add': column('+', 2, 0),
  'vertical-sub': column('-', 2, 0),
  'vertical-mul': tower(3, 1),
  'frac-compare': compare(),
  'frac-add': well('fraction'),
};
const ALL_KEYS = Object.keys(TIMER.table) as TimerKey[];

const correct = (s: SaveState, ex: ExerciseSpec | MathExerciseSpec, ms: number, timed = true, context: ExerciseContext = 'boss') =>
  recordTimerSample(s, ex, ms, { timed, context });

describe('timer: keys and the §4.2 table', () => {
  it('the table covers every word exercise type and every math key', () => {
    const math: MathTimerKey[] = ['fact', 'vertical-add', 'vertical-sub', 'vertical-mul', 'frac-compare', 'frac-add'];
    expect(new Set(ALL_KEYS)).toEqual(new Set<TimerKey>([...WORD_TYPES, ...math]));
  });

  it('timerKeyOf: word specs → their type; math specs → their game key', () => {
    for (const t of WORD_TYPES) expect(timerKeyOf(wordEx(t))).toBe(t);
    expect(timerKeyOf(column('+', 2, 0))).toBe('vertical-add');
    expect(timerKeyOf(column('-', 2, 0))).toBe('vertical-sub');
    expect(timerKeyOf(tower(3, 1))).toBe('vertical-mul');
    expect(timerKeyOf(fact('choose'))).toBe('fact');
    expect(timerKeyOf(fact('missing'))).toBe('fact');
    expect(timerKeyOf(compare())).toBe('frac-compare');
    expect(timerKeyOf(well('mixed'))).toBe('frac-add');
  });

  it('timerKeyOf derives the key from the game, so a mislabelled spec still gets the right fuse', () => {
    expect(timerKeyOf({ ...column('-', 2, 0), timerKey: 'vertical-add' })).toBe('vertical-sub');
  });

  it('every row: minInitial ≥ floor, floor > 0, expected > 0', () => {
    for (const k of ALL_KEYS) {
      const r = TIMER.table[k];
      expect(r.expectedMs).toBeGreaterThan(0);
      expect(r.floorMs).toBeGreaterThan(0);
      expect(r.minInitialMs).toBeGreaterThanOrEqual(r.floorMs);
    }
  });

  it.each<[TimerKey, number]>([
    ['missing-letter', 40], ['pick-correct', 40], ['sound-alike', 40], ['scramble', 40], ['find-mob', 40],
    ['hear-tiles', 42], ['missing-word', 42], ['hear-type', 45], ['broken-ai', 105], ['dictation', 120],
    ['fact', 20], ['frac-compare', 25], ['frac-add', 45],
  ])('initial limit of %s = %i s', (key, sec) => {
    expect(initialLimitMs(SAMPLE[key])).toBe(sec * S);
  });

  it('word keys: hear-type 45 s, dictation 120 s', () => {
    expect(initialLimitMs(wordEx('hear-type'))).toBe(45 * S);
    expect(initialLimitMs(wordEx('dictation'))).toBe(120 * S);
  });

  it('vertical-add/sub: expected = 4 s + 4 s × digits + 3 s × regroupings', () => {
    expect(expectedMs(column('+', 2, 0))).toBe(12 * S);
    expect(expectedMs(column('+', 3, 1))).toBe(19 * S);
    expect(expectedMs(column('-', 5, 4))).toBe(36 * S);
  });

  it('vertical-add 2-digit = 45 s (with or without one carry)', () => {
    expect(initialLimitMs(column('+', 2, 0))).toBe(45 * S);
    expect(initialLimitMs(column('+', 2, 1))).toBe(45 * S);
    expect(initialLimitMs(column('-', 2, 1))).toBe(45 * S);
  });

  it('5-digit subtraction with 4 borrows = 108 s', () => {
    expect(initialLimitMs(column('-', 5, 4))).toBe(108 * S);
  });

  it('vertical-mul: expected = 6 s + 5 s × written digits + 3 s × carries; mul.1 ≈ 60 s', () => {
    expect(expectedMs(tower(2, 1))).toBe(19 * S); // 23 × 4 = 92
    expect(initialLimitMs(tower(2, 1))).toBe(57 * S);
    expect(initialLimitMs(tower(3, 0))).toBe(63 * S); // 31 × 7 = 217
    for (const [d, c] of [[2, 0], [2, 1], [3, 0], [3, 1]] as const) {
      const lim = initialLimitMs(tower(d, c));
      expect(lim).toBeGreaterThanOrEqual(45 * S);
      expect(lim).toBeLessThanOrEqual(75 * S);
    }
  });

  it('vertical-mul: mul.4 (3-digit × 2-digit, ~11 digits, ~5 carries) ≈ 200 s', () => {
    const lim = initialLimitMs(tower(11, 5));
    expect(lim).toBeGreaterThanOrEqual(180 * S);
    expect(lim).toBeLessThanOrEqual(260 * S);
  });

  it('frac-add: 45 s, mixed result 69 s', () => {
    expect(initialLimitMs(well('fraction'))).toBe(45 * S);
    expect(initialLimitMs(well('fraction-or-whole'))).toBe(45 * S);
    expect(expectedMs(well('mixed'))).toBe(23 * S);
    expect(initialLimitMs(well('mixed'))).toBe(69 * S);
  });

  it('every fact form shares the fact timer (20 s)', () => {
    for (const f of ['choose', 'type', 'missing'] as const) expect(initialLimitMs(fact(f))).toBe(20 * S);
  });

  it('bad generator numbers never produce NaN or a sub-minimum limit', () => {
    const bad = column('+', Number.NaN, -3);
    expect(Number.isFinite(expectedMs(bad))).toBe(true);
    expect(initialLimitMs(bad)).toBe(45 * S);
  });
});

describe('timer: limits and adaptation', () => {
  it('a fresh key uses the initial limit; missing state = defaults', () => {
    const s = state();
    for (const k of ALL_KEYS) expect(timerLimit(s, SAMPLE[k])).toBe(initialLimitMs(SAMPLE[k]));
    expect(timerStateOf(s, 'fact')).toEqual({ factor: 3, ratios: [], timeoutsInRow: 0 });
    expect(s.timers).toEqual({}); // reading never writes
  });

  it('no shrink before 5 samples', () => {
    const s = state();
    for (let i = 0; i < 4; i++) correct(s, fact(), 1 * S);
    expect(s.timers.fact?.factor).toBe(3);
    expect(s.timers.fact?.ratios.length).toBe(4);
    correct(s, fact(), 1 * S);
    expect(s.timers.fact?.factor).toBeCloseTo(3 * 0.95, 10);
  });

  it('14 timed successes take the factor from 3.0 to ≤ 1.55 (once 5 samples exist)', () => {
    const s = state();
    for (let i = 0; i < 5; i++) correct(s, wordEx('hear-type'), 10 * S, false, 'mining'); // untimed mining samples
    expect(s.timers['hear-type']?.factor).toBe(3);
    for (let i = 0; i < 14; i++) correct(s, wordEx('hear-type'), 10 * S);
    const f = s.timers['hear-type']?.factor ?? 0;
    expect(f).toBeLessThanOrEqual(1.55);
    expect(f).toBeGreaterThanOrEqual(1.4);
  });

  it('the shrink is slow: one step is exactly × 0.95', () => {
    const s = state();
    for (let i = 0; i < 5; i++) correct(s, fact(), 1 * S, false, 'mining');
    correct(s, fact(), 1 * S);
    expect(s.timers.fact?.factor).toBeCloseTo(2.85, 10);
    correct(s, fact(), 1 * S);
    expect(s.timers.fact?.factor).toBeCloseTo(2.7075, 10);
  });

  it('target = max(1, 1.5 × median): a fast child bottoms out at 1.0, a slower one at 1.5 × median', () => {
    const fast = state();
    for (let i = 0; i < 80; i++) correct(fast, wordEx('hear-type'), 3 * S); // ratio 0.2 → target 1.0
    expect(fast.timers['hear-type']?.factor).toBeCloseTo(1, 10);

    const slow = state();
    for (let i = 0; i < 80; i++) correct(slow, wordEx('hear-type'), 20 * S); // ratio 4/3 → target 2.0
    expect(slow.timers['hear-type']?.factor).toBeCloseTo(2, 10);
    expect(timerLimit(slow, wordEx('hear-type'))).toBe(30 * S);
  });

  it('target uses the median (robust to one slow outlier)', () => {
    const s = state();
    const ex = wordEx('hear-type'); // expected 15 s
    for (const ms of [15, 15, 15, 15, 45]) correct(s, ex, ms * S, false, 'mining'); // ratios 1,1,1,1,3 → median 1
    for (let i = 0; i < 60; i++) correct(s, ex, 15 * S); // stays at ratio 1 → target 1.5
    expect(s.timers['hear-type']?.factor).toBeCloseTo(1.5, 10);
  });

  it('median of an even count averages the middle two', () => {
    const s = state();
    const ex = wordEx('dictation'); // expected 40 s
    // 6 samples, ratios 0.5, 0.5, 1, 1.5, 2, 2 → median 1.25 → target 1.875
    s.timers.dictation = { factor: 1.9, ratios: [0.5, 0.5, 1, 1.5, 2], timeoutsInRow: 0 };
    correct(s, ex, 80 * S); // ratio 2 → ratios [0.5,0.5,1,1.5,2,2]
    expect(s.timers.dictation?.factor).toBeCloseTo(1.875, 10);
  });

  it('the limit is clamped: never above the initial limit, never below the floor', () => {
    const s = state();
    s.timers['hear-type'] = { factor: 0.2, ratios: [], timeoutsInRow: 0 };
    expect(timerLimit(s, wordEx('hear-type'))).toBe(15 * S);
    s.timers['hear-type'] = { factor: 99, ratios: [], timeoutsInRow: 0 };
    expect(timerLimit(s, wordEx('hear-type'))).toBe(45 * S);
  });

  it('comfort margin: floors ≤ 10 s get +2 s (fact never < 8 s, frac-compare 10 s, missing-letter 12 s)', () => {
    const s = state();
    for (const k of ['fact', 'frac-compare', 'missing-letter', 'pick-correct', 'sound-alike'] as TimerKey[]) {
      s.timers[k] = { factor: 0.01, ratios: [], timeoutsInRow: 0 };
    }
    expect(timerLimit(s, fact())).toBe(8 * S);
    expect(timerLimit(s, compare())).toBe(10 * S);
    expect(timerLimit(s, wordEx('missing-letter'))).toBe(12 * S);
    expect(timerLimit(s, wordEx('pick-correct'))).toBe(12 * S);
    expect(timerLimit(s, wordEx('sound-alike'))).toBe(12 * S);
    // floors above 10 s get no comfort
    s.timers.scramble = { factor: 0.01, ratios: [], timeoutsInRow: 0 };
    expect(timerLimit(s, wordEx('scramble'))).toBe(12 * S);
  });

  it('worked example (gameplay §4.3): fact, median 4 s → 1.5 × 4 = 6 s, raised to 8 s', () => {
    const s = state();
    for (let i = 0; i < 100; i++) correct(s, fact(), 4 * S);
    expect(s.timers.fact?.factor).toBeCloseTo(1, 10); // 1.5 × 0.6 < 1 → target 1 (= base 6.7 s)
    expect(timerLimit(s, fact())).toBe(8 * S);
  });

  it('target × base = 1.5 × the child\'s median time (fact, median 10 s → 15 s)', () => {
    const s = state();
    for (let i = 0; i < 100; i++) correct(s, fact(), 10 * S);
    expect(timerLimit(s, fact())).toBe(15 * S);
  });

  it('a fresh key starts exactly at the initial limit and the first shrink is gentle (no jump)', () => {
    const s = state();
    for (const k of ALL_KEYS) {
      const ex = SAMPLE[k];
      expect(limitBaseMs(ex) * TIMER.startFactor).toBeCloseTo(initialLimitMs(ex), 6);
      expect(limitBaseMs(ex)).toBeGreaterThanOrEqual(expectedMs(ex));
    }
    for (let i = 0; i < 5; i++) correct(s, fact(), 1 * S);
    expect(timerLimit(s, fact())).toBe(19 * S); // 20 s × 0.95
  });

  it('property: over random histories, every limit stays within [floor (+comfort), initial] and factor within [1, 3]', () => {
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let run = 0; run < 300; run++) {
      const s = state();
      const key = ALL_KEYS[Math.floor(rnd() * ALL_KEYS.length)] as TimerKey;
      const ex = SAMPLE[key];
      for (let i = 0; i < 40; i++) {
        const r = rnd();
        if (r < 0.6) correct(s, ex, rnd() * 4 * expectedMs(ex), rnd() < 0.7, rnd() < 0.1 ? 'recovery' : 'boss');
        else if (r < 0.8) onTimeout(s, key);
        else onTimedWrong(s, key);
        const t = timerStateOf(s, key);
        expect(t.factor).toBeGreaterThanOrEqual(1);
        expect(t.factor).toBeLessThanOrEqual(3);
        expect(t.ratios.length).toBeLessThanOrEqual(TIMER.keep);
        expect(t.ratios.every((x) => Number.isFinite(x) && x >= 0 && x <= TIMER.ratioCap)).toBe(true);
        const lim = timerLimit(s, ex);
        const row = TIMER.table[key];
        const floor = row.floorMs + (row.floorMs <= 10 * S ? TIMER.comfortMs : 0);
        expect(lim).toBeGreaterThanOrEqual(floor);
        expect(lim).toBeLessThanOrEqual(initialLimitMs(ex));
      }
    }
  });

  it('a timeout relaxes × 1.3; 2 timeouts in a row → back to 3.0', () => {
    const s = state();
    s.timers.fact = { factor: 1.5, ratios: [1, 1, 1, 1, 1], timeoutsInRow: 0 };
    onTimeout(s, 'fact');
    expect(s.timers.fact?.factor).toBeCloseTo(1.95, 10);
    expect(s.timers.fact?.timeoutsInRow).toBe(1);
    onTimeout(s, 'fact');
    expect(s.timers.fact?.factor).toBe(3);
    expect(s.timers.fact?.timeoutsInRow).toBe(2);
    expect(timerLimit(s, fact())).toBe(20 * S);
  });

  it('a timeout never goes above 3.0', () => {
    const s = state();
    s.timers.fact = { factor: 2.8, ratios: [], timeoutsInRow: 0 };
    onTimeout(s, 'fact');
    expect(s.timers.fact?.factor).toBe(3);
  });

  it('a correct timed answer between timeouts resets the streak (no reset to 3.0)', () => {
    const s = state();
    s.timers.fact = { factor: 1.5, ratios: [1, 1, 1, 1, 1], timeoutsInRow: 0 };
    onTimeout(s, 'fact');
    correct(s, fact(), 5 * S);
    expect(s.timers.fact?.timeoutsInRow).toBe(0);
    onTimeout(s, 'fact');
    expect(s.timers.fact?.timeoutsInRow).toBe(1);
    expect(s.timers.fact?.factor).toBeLessThan(3);
  });

  it('an untimed correct answer does not reset the timeout streak', () => {
    const s = state();
    s.timers.fact = { factor: 1.5, ratios: [], timeoutsInRow: 1 };
    correct(s, fact(), 5 * S, false, 'mining');
    expect(s.timers.fact?.timeoutsInRow).toBe(1);
    expect(s.timers.fact?.factor).toBe(1.5);
  });

  it('a timed wrong answer relaxes × 1.1 (capped at 3.0) and adds no sample', () => {
    const s = state();
    s.timers.fact = { factor: 2, ratios: [1], timeoutsInRow: 0 };
    onTimedWrong(s, 'fact');
    expect(s.timers.fact?.factor).toBeCloseTo(2.2, 10);
    expect(s.timers.fact?.ratios).toEqual([1]);
    s.timers.fact = { factor: 2.9, ratios: [], timeoutsInRow: 0 };
    onTimedWrong(s, 'fact');
    expect(s.timers.fact?.factor).toBe(3);
  });

  it('timeouts and wrongs on a fresh key create the default state first', () => {
    const s = state();
    onTimeout(s, 'vertical-add');
    expect(s.timers['vertical-add']).toEqual({ factor: 3, ratios: [], timeoutsInRow: 1 });
    onTimedWrong(s, 'dictation');
    expect(s.timers.dictation).toEqual({ factor: 3, ratios: [], timeoutsInRow: 0 });
  });

  it('keys adapt independently', () => {
    const s = state();
    for (let i = 0; i < 20; i++) correct(s, fact(), 1 * S);
    expect(s.timers.fact?.factor).toBeLessThan(3);
    expect(timerLimit(s, column('+', 2, 0))).toBe(45 * S);
    expect(s.timers['vertical-add']).toBeUndefined();
  });

  it('vertical keys share adaptation across sizes (ratio is relative to the expected time)', () => {
    const s = state();
    for (let i = 0; i < 40; i++) correct(s, column('+', 5, 3), 33 * S); // base = expected = 33 s → ratio 1
    expect(s.timers['vertical-add']?.factor).toBeCloseTo(1.5, 10);
    expect(timerLimit(s, column('+', 2, 0))).toBe(22.5 * S); // base max(12, 45/3) = 15 → 22.5 s
    expect(timerLimit(s, column('+', 5, 3))).toBe(Math.round(1.5 * 33 * S)); // 49.5 s (base = expected here)
  });

  it('the new limit applies only from the next exercise (timerLimit is pure)', () => {
    const s = state();
    const before = JSON.stringify(s);
    timerLimit(s, fact());
    timerLimit(s, column('-', 4, 2));
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('timer: samples', () => {
  it('samples come from untimed mining too, never from recovery', () => {
    const s = state();
    correct(s, fact(), 4 * S, false, 'mining');
    expect(s.timers.fact?.ratios).toEqual([0.6]); // base = 20 s / 3
    correct(s, fact(), 4 * S, false, 'recovery');
    correct(s, fact(), 4 * S, true, 'recovery');
    expect(s.timers.fact?.ratios).toEqual([0.6]);
    for (const c of ['crafting', 'quest', 'mob', 'warmup', 'boss'] as ExerciseContext[]) correct(s, fact(), 4 * S, false, c);
    expect(s.timers.fact?.ratios.length).toBe(6);
  });

  it('recovery on a fresh key does not even create state', () => {
    const s = state();
    correct(s, fact(), 4 * S, true, 'recovery');
    expect(s.timers.fact).toBeUndefined();
  });

  it('ratios are capped at 3 (a long pause in untimed mining is not "the child is slow")', () => {
    const s = state();
    correct(s, fact(), 600 * S, false, 'mining');
    expect(s.timers.fact?.ratios).toEqual([3]);
  });

  it('ratios keep the last 9', () => {
    const s = state();
    for (let i = 1; i <= 12; i++) correct(s, wordEx('dictation'), i * 4 * S, false, 'mining'); // ratios 0.1 … 1.2
    const r = s.timers.dictation?.ratios ?? [];
    expect(r.length).toBe(9);
    expect(r[0]).toBeCloseTo(0.4, 10);
    expect(r[8]).toBeCloseTo(1.2, 10);
  });

  it('untimed samples never move the factor', () => {
    const s = state();
    for (let i = 0; i < 30; i++) correct(s, fact(), 1 * S, false, 'mining');
    expect(s.timers.fact?.factor).toBe(3);
  });

  it('garbage times (NaN, negative, infinite) are ignored', () => {
    const s = state();
    for (const ms of [Number.NaN, -5, Number.POSITIVE_INFINITY]) correct(s, fact(), ms, true);
    expect(s.timers.fact?.ratios ?? []).toEqual([]);
    expect(timerStateOf(s, 'fact').factor).toBe(3);
  });

  it('a damaged stored state (bad factor, non-array ratios) is repaired on write', () => {
    const s = state();
    s.timers.fact = { factor: Number.NaN, ratios: 'x' as unknown as number[], timeoutsInRow: -1 };
    expect(timerLimit(s, fact())).toBe(20 * S);
    correct(s, fact(), 4 * S);
    expect(s.timers.fact).toEqual({ factor: 3, ratios: [0.6], timeoutsInRow: 0 });
  });

  it('the stored state passes the save validator rules (factor in (0, 3], ≤ 9 finite ratios)', () => {
    const s = state();
    for (let i = 0; i < 50; i++) {
      correct(s, fact(), (i % 7) * S);
      if (i % 5 === 0) onTimeout(s, 'fact');
      if (i % 3 === 0) onTimedWrong(s, 'fact');
    }
    const t = s.timers.fact;
    expect(t && t.factor > 0 && t.factor <= 3).toBe(true);
    expect(t?.ratios.length).toBeLessThanOrEqual(9);
    expect(t?.ratios.every(Number.isFinite)).toBe(true);
  });
});

describe('timer: which encounters are timed', () => {
  it('boss and warm-up are always timed; mining, crafting, quest, recovery never', () => {
    const s = state();
    expect(timedEncounter(s, 'boss', 'w-a')).toBe(true);
    expect(timedEncounter(s, 'warmup', 'f-2x5')).toBe(true);
    for (const c of ['mining', 'crafting', 'quest', 'recovery'] as ExerciseContext[]) {
      expect(timedEncounter(s, c, 'w-a')).toBe(false);
    }
  });

  it('a mob is timed iff it is in night.fast of an active night', () => {
    const s = state();
    s.night = { active: true, mobs: ['w-a', 'm-add.1', 'f-3x7'], lastNightDay: '2026-12-13', pendingMisses: [], fast: ['m-add.1', 'w-a'] };
    expect(timedEncounter(s, 'mob', 'w-a')).toBe(true);
    expect(timedEncounter(s, 'mob', 'm-add.1')).toBe(true);
    expect(timedEncounter(s, 'mob', 'f-3x7')).toBe(false);
    s.night.active = false;
    expect(timedEncounter(s, 'mob', 'w-a')).toBe(false);
  });

  it('a fast id that is not (or no longer) a mob is not timed', () => {
    const s = state();
    s.night = { active: true, mobs: ['w-b'], lastNightDay: '2026-12-13', pendingMisses: [], fast: ['w-a'] };
    expect(timedEncounter(s, 'mob', 'w-a')).toBe(false);
  });

  it('with settings.timers false, nothing is ever timed', () => {
    const s = state();
    s.settings.timers = false;
    s.night = { active: true, mobs: ['w-a'], lastNightDay: '2026-12-13', pendingMisses: [], fast: ['w-a'] };
    for (const c of ['boss', 'warmup', 'mob', 'mining', 'crafting', 'quest', 'recovery'] as ExerciseContext[]) {
      expect(timedEncounter(s, c, 'w-a')).toBe(false);
      expect(encounterTimer(s, fact(), c)).toBeNull();
    }
  });

  it('a save missing the setting (undefined) counts as on (the default)', () => {
    const s = state();
    delete (s.settings as { timers?: boolean }).timers;
    expect(timedEncounter(s, 'boss', 'w-a')).toBe(true);
  });

  it('encounterTimer: the key and current limit for a timed encounter, null otherwise', () => {
    const s = state();
    expect(encounterTimer(s, column('-', 5, 4), 'boss')).toEqual({ key: 'vertical-sub', limitMs: 108 * S });
    expect(encounterTimer(s, wordEx('hear-type'), 'boss')).toEqual({ key: 'hear-type', limitMs: 45 * S });
    expect(encounterTimer(s, fact(), 'warmup')).toEqual({ key: 'fact', limitMs: 20 * S });
    expect(encounterTimer(s, fact(), 'mining')).toBeNull();
    expect(encounterTimer(s, fact(), 'mob')).toBeNull(); // f-3x7 is not a fast mob
    s.night = { active: true, mobs: ['f-3x7'], lastNightDay: '2026-12-13', pendingMisses: [], fast: ['f-3x7'] };
    expect(encounterTimer(s, fact(), 'mob')).toEqual({ key: 'fact', limitMs: 20 * S });
  });
});
