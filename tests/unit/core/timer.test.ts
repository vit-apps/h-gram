import { describe, expect, it } from 'vitest';
import type {
  ColumnSpec, CompareSpec, ExerciseContext, ExerciseSpec, ExerciseType, FactSpec, MathExerciseSpec, MathPart, MathTimerKey,
  OpsSpec, OrderSpec, PolySpec, RectSpec, RoundSpec, SaveState, TableSpec, TimerKey, TowerSpec, WellSpec, WordSpec,
} from '../../../src/core/types';
import {
  encounterTimer, expectedMs, initialLimitMs, onTimedWrong, onTimeout, recordTimerSample, TIMER, timedEncounter,
  floorMs, limitBaseMs, pickFastMobs, timerKeyOf, timerLimit, timerStateOf,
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
// phase-2 specs (math-types.ts shapes)
const p2 = (itemId: string) => ({ itemId: itemId as never, step: 'plain' as const, seed: 1 });
function order(n: number): OrderSpec {
  const items = Array.from({ length: n }, (_, i) => ({ n: i + 1, d: 9 }));
  return { ...p2('m-cmp.8'), game: 'order', timerKey: 'frac-order', items, answer: items.map((_, i) => i) };
}
function convert(): WellSpec {
  return {
    ...p2('m-fmix.1'), game: 'well', timerKey: 'frac-convert', op: 'convert', a: { n: 11, d: 4 }, b: { n: 0, d: 4 }, sum: { n: 11, d: 4 },
    form: 'mixed', reduce: false, expected: { whole: 2, n: 3, d: 4 }, fields: ['whole', 'n', 'd'],
  };
}
function roundEx(places: RoundSpec['places'], product?: [number, number]): RoundSpec {
  return {
    ...p2('m-round.1'), game: 'round', timerKey: 'rounding', n: 69794, places, product,
    parts: places.map((p) => ({ kind: 'number' as const, key: `p${p}`, answer: 1 })),
  };
}
function rect(kinds: ('number' | 'tile')[], grid = false, w = 6, h = 2): RectSpec {
  return {
    ...p2('m-rect.4'), game: 'rect', timerKey: 'area-perimeter', shape: 'rect', w, h, unit: 'cm', grid, labels: [0, 1],
    given: {}, ask: 'both',
    parts: kinds.map((k, i) => (k === 'number'
      ? { kind: 'number' as const, key: `n${i}`, answer: 12 }
      : { kind: 'tile' as const, key: `t${i}`, options: [{ math: '6 × 2' }, { math: '6 + 2' }], answer: 0 })),
  };
}
function poly(parts: MathPart[]): PolySpec {
  return { ...p2('m-poly.3'), game: 'poly', timerKey: 'polygon', ask: 'is-diagonal', vertices: [[0, 0], [4, 0], [4, 4], [0, 4]], parts };
}
function ops(values: number[], mode: OpsSpec['mode'] = 'step'): OpsSpec {
  return {
    ...p2('m-ops.1'), game: 'ops', timerKey: 'order-ops', tokens: [], mode, root: values.length - 1,
    answer: values.at(-1) ?? 0,
    nodes: values.map((value, id) => ({ id, op: '+' as const, left: { leaf: 0 }, right: { leaf: 2 }, value })),
  };
}
function wordProblem(steps: WordSpec['steps']): WordSpec {
  return {
    ...p2('m-word.1'), game: 'word', timerKey: 'word-problem', story: { template: 'W1', variant: 0, nums: [], names: [] },
    steps, answer: steps.at(-1)?.result ?? 0, unit: 'cards', parts: [{ kind: 'number', key: 'answer', answer: 0 }],
  };
}
function table(blanks: number): TableSpec {
  return {
    itemId: 'f-3x7', step: 'fact-type', seed: 1, game: 'table', timerKey: 'table', form: 'row', rows: [3],
    cols: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], blanks: Array.from({ length: blanks }, (_, i) => [3, i + 2] as [number, number]),
    answers: Array.from({ length: blanks }, (_, i) => 3 * (i + 2)),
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
  // phase 2 keys: one real spec per game, at a typical size
  'frac-order': order(4),
  'frac-convert': convert(),
  rounding: roundEx([10]),
  'area-perimeter': rect(['number']),
  polygon: poly([{ kind: 'tile', key: 'verdict', options: [{ term: 'yes' }, { term: 'no' }], answer: 0 }]),
  'order-ops': ops([28, 33]),
  'word-problem': wordProblem([{ op: '-', a: 2265, b: 879, result: 1386 }, { op: '+', a: 1386, b: 687, result: 2073 }]),
  table: table(3),
};
const ALL_KEYS = Object.keys(TIMER.table) as TimerKey[];

const correct = (s: SaveState, ex: ExerciseSpec | MathExerciseSpec, ms: number, timed = true, context: ExerciseContext = 'boss') =>
  recordTimerSample(s, ex, ms, { timed, context });

describe('timer: keys and the §4.2 table', () => {
  it('the table covers every word exercise type and every math key', () => {
    const math: MathTimerKey[] = ['fact', 'vertical-add', 'vertical-sub', 'vertical-mul', 'frac-compare', 'frac-add',
      'frac-order', 'frac-convert', 'rounding', 'area-perimeter', 'polygon', 'order-ops', 'word-problem', 'table'];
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

// ───────────── phase 2 (C-RULES: gameplay phase 2 §3.4, pedagogy §9 R-GD2) ─────────────

describe('timer: the phase-2 games', () => {
  const PHASE2: TimerKey[] = ['frac-order', 'frac-convert', 'rounding', 'area-perimeter', 'polygon', 'order-ops', 'word-problem', 'table'];

  it('every key has a real sample that maps to it (no stand-ins left)', () => {
    for (const k of ALL_KEYS) expect(timerKeyOf(SAMPLE[k]), k).toBe(k);
  });

  it('the rows: minInitial and floor of gameplay §3.4 (story 90/45, ops 45/25, area 40/15, beams 30/10, rounding 25/8, order 35/12)', () => {
    const want: Partial<Record<TimerKey, [number, number]>> = {
      'word-problem': [90, 45], 'order-ops': [45, 25], 'area-perimeter': [40, 15], polygon: [30, 10], rounding: [25, 8],
      'frac-order': [35, 12], 'frac-convert': [45, 15], table: [60, 20],
    };
    for (const k of PHASE2) {
      const [mi, fl] = want[k]!;
      expect([TIMER.table[k].minInitialMs, TIMER.table[k].floorMs], k).toEqual([mi * S, fl * S]);
    }
  });

  it.each<[string, ExerciseSpec | MathExerciseSpec, number, number]>([
    // [label, spec, expected s, initial s]
    ['order of 4 fractions: 4 s + 3 s per item', order(4), 16, 48],
    ['order of 3 fractions', order(3), 13, 39],
    ['improper → mixed: the base only', convert(), 12, 45],
    ['rounding to one place: 2 s + 6 s per field', roundEx([10]), 8, 25],
    ['the TP table, 4 places', roundEx([10, 100, 1000, 10000]), 26, 78],
    ['a product estimate adds 6 s', roundEx([100], [676, 83]), 14, 42],
    ['area from labels: 8 s + 6 s per number', rect(['number']), 14, 42],
    ['rect.4 both: 2 exercise tiles, 2 numbers, 2 unit tiles', rect(['tile', 'number', 'tile', 'tile', 'number', 'tile']), 32, 96],
    ['a grid adds 1 s per unit of width + height', rect(['number'], true, 4, 3), 21, 63],
    ['is it a diagonal: 5 s + 5 s per tile', poly([{ kind: 'tile', key: 'v', options: [], answer: 0 }]), 10, 30],
    ['all diagonals from a vertex of an octagon: 4 s per beam + the count',
      poly([{ kind: 'vertex-set', key: 'b', answer: [2, 3, 4, 5, 6] }, { kind: 'number', key: 'n', answer: 5 }]), 30, 90],
    ['split a hexagon: one vertex pair', poly([{ kind: 'vertex-pair', key: 's', valid: [[0, 2]] }]), 13, 39],
    ['ops.1, two steps: 4 s + per node 6 s + 1.5 s per digit', ops([28, 33]), 22, 66],
    ['ops.5, four steps', ops([30, 6, 50, 56]), 4 + 4 * 6 + 7 * 1.5, 115.5],
    ['W1 give and get: 20 s reading + per step 15 s + 3 s per result digit',
      wordProblem([{ op: '-', a: 2265, b: 879, result: 1386 }, { op: '+', a: 1386, b: 687, result: 2073 }]), 74, 222],
    ['W2 rows 84 × 23: + 4 s per digit pair of a 2-digit multiplier',
      wordProblem([{ op: '×', a: 84, b: 23, result: 1932 }]), 20 + 15 + 12 + 16, 189],
    ['W5 equal groups 2,800 : 40: + 5 s for a division', wordProblem([{ op: ':', a: 2800, b: 40, result: 70 }]), 20 + 15 + 6 + 5, 138],
    ['table row: 4 s + 5 s per blank', table(3), 19, 60],
    ['table window, 4 blanks', table(4), 24, 72],
  ])('%s', (_label, ex, expSec, initSec) => {
    expect(expectedMs(ex)).toBeCloseTo(expSec * S, 6);
    expect(initialLimitMs(ex)).toBe(Math.round(initSec * S));
  });

  it('extended phase-1 forms: a mixed first operand (fadd.6) and the picture fields (fadd.4) take longer; an estimate adds 5 s', () => {
    const plainWell = well('fraction');
    expect(expectedMs({ ...plainWell, aWhole: 2 })).toBe(expectedMs(plainWell) + TIMER.mixedExtraMs);
    expect(expectedMs({ ...plainWell, ask: 'picture', fields: ['an', 'ad', 'bn', 'bd', 'n', 'd'] })).toBe(expectedMs(plainWell) + 4 * TIMER.perWellFieldMs);
    expect(expectedMs({ ...well('fraction'), op: '-' })).toBe(expectedMs(plainWell));
    const t = tower(3, 1);
    expect(expectedMs({ ...t, estimate: { value: 56000, factors: [700, 80], options: [56000, 5600, 560000] } })).toBe(expectedMs(t) + TIMER.estimateMs);
    // the phase-1 numbers stay
    expect(initialLimitMs(well('mixed'))).toBe(69 * S);
    expect(initialLimitMs(fact('divide'))).toBe(20 * S);
  });

  it('damaged phase-2 specs never give NaN or a limit below the minimum', () => {
    const broken: (ExerciseSpec | MathExerciseSpec)[] = [
      { ...order(4), items: undefined as never },
      { ...rect(['number']), parts: undefined as never, w: NaN },
      { ...poly([]), parts: [{ kind: 'vertex-set', key: 'x', answer: undefined as never }] },
      { ...ops([1]), nodes: undefined as never },
      { ...wordProblem([]), steps: [{ op: '×', a: NaN, b: -3, result: Infinity }] },
      { ...table(0), blanks: undefined as never },
      { ...roundEx([]), parts: undefined as never },
    ];
    for (const ex of broken) {
      const key = timerKeyOf(ex);
      expect(Number.isFinite(expectedMs(ex)), key).toBe(true);
      expect(initialLimitMs(ex), key).toBeGreaterThanOrEqual(TIMER.table[key].minInitialMs);
    }
  });

  it('property: for every key and any adaptation, the limit stays within [floor (+comfort), initial]', () => {
    for (const k of ALL_KEYS) {
      const ex = SAMPLE[k];
      const s = state();
      for (let i = 0; i < 30; i++) correct(s, ex, 0.01 * S);
      const low = timerLimit(s, ex);
      expect(low, k).toBeGreaterThanOrEqual(TIMER.table[k].floorMs + (TIMER.table[k].floorMs <= 10 * S ? TIMER.comfortMs : 0));
      expect(low, k).toBeLessThanOrEqual(initialLimitMs(ex));
      for (let i = 0; i < 5; i++) onTimeout(s, k);
      expect(timerLimit(s, ex), k).toBe(initialLimitMs(ex));
    }
  });

  it('the floors are reachable for a fast child on every phase-2 key except the generous story (it never drops below 45 s)', () => {
    for (const k of PHASE2) {
      const ex = SAMPLE[k];
      expect(floorMs(k), k).toBeLessThan(initialLimitMs(ex));
    }
  });

  it('story problems are never fast night creatures (too long for a fuse in the dark)', () => {
    const s = state();
    const day = '2026-12-20';
    s.night = { active: true, mobs: [], lastNightDay: '2026-12-19', pendingMisses: [], fast: [] };
    const words = Array.from({ length: 6 }, (_, i) => `m-word.${i + 1}`);
    for (const id of words) s.progress[id] = { level: 2, box: 1, due: 0, streak: 0, seen: 4, correct: 4, wrong: 0, lastSeen: 0 };
    expect(pickFastMobs(s, words, day)).toEqual([]);
    for (let d = 1; d <= 28; d++) {
      const dd = `2026-12-${String(d).padStart(2, '0')}`;
      expect(pickFastMobs(s, words, dd), dd).toEqual([]);
    }
    s.progress['m-ops.1'] = { level: 1, box: 0, due: 0, streak: 0, seen: 1, correct: 1, wrong: 0, lastSeen: 0 };
    expect(pickFastMobs(s, [...words, 'm-ops.1'], day)).toEqual(['m-ops.1']);
  });
});
