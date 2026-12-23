/**
 * Contract checks for the math-island types (T1). Type-level assertions are
 * verified by `npm run typecheck` (tests are part of the tsc project);
 * runtime assertions by vitest.
 */
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  FACT_LADDER, ISLAND_KEYS, MATH_LADDER, ROUND_SIZE, SENTENCE_LADDER, WORD_LADDER,
} from '../../../src/core/types';
import type {
  AnyBiomeId, BiomeId, BlockId, ColumnSpec, CompareSpec, ExerciseContext, ExerciseOutcome, FactItemId, FactSpec,
  IslandState, MathAnswer, MathBiomeId, MathCheck, MathExerciseSpec, MathGameKind, MathItem, MathItemId,
  MathLevelId, MathLevelItemId, MathTimerKey, NightState, SaveState, SaveStateV1, SaveStateV2, Settings, TimerKey, TowerSpec,
  TableState, CitadelState, MathGatesState,
  VerticalSpec, WellSpec,
} from '../../../src/core/types';
import type {
  AppCtx, BossKind, ExerciseRunOptions, MobView, ScreenId, WorldDebug, WorldView,
} from '../../../src/app/contracts';
import type { ArtLibrary, IslandPalette } from '../../../src/art/types';
import type { WorldDebug as WorldDebugAlias, WorldViewNext } from '../../../src/world/world-api';

describe('ladders', () => {
  it('math and fact ladders have 3 steps (LEARNED_LEVEL 2 works unchanged)', () => {
    expect(MATH_LADDER).toEqual(['guided', 'plain', 'solo']);
    expect(FACT_LADDER).toEqual(['fact-choose', 'fact-type', 'fact-missing']);
  });

  it('word ladders and the round size are unchanged', () => {
    expect(WORD_LADDER).toEqual(['missing-letter', 'pick-correct', 'scramble', 'sound-alike', 'hear-tiles', 'hear-type']);
    expect(SENTENCE_LADDER).toEqual(['find-mob', 'missing-word', 'dictation', 'broken-ai']);
    expect(ROUND_SIZE).toBe(5);
  });
});

describe('ISLAND_KEYS', () => {
  it('covers every IslandState field exactly once', () => {
    expect(new Set(ISLAND_KEYS).size).toBe(ISLAND_KEYS.length);
    expectTypeOf<(typeof ISLAND_KEYS)[number]>().toEqualTypeOf<keyof IslandState>();
  });
});

describe('item ids (template-literal types)', () => {
  it('accept the plan\'s id shapes and reject others', () => {
    const level: MathLevelItemId = 'm-add.3';
    const fact: FactItemId = 'f-3x7';
    const anchor: FactItemId = 'f-10x9';
    const any: MathItemId[] = [level, fact, anchor, 'm-fadd.1', 'm-cmp.4'];
    expect(any).toHaveLength(5);
    const levelId: MathLevelId = 'mul.4';
    expect(levelId).toBe('mul.4');
    // @ts-expect-error unknown skill
    const bad1: MathLevelItemId = 'm-div.1';
    // @ts-expect-error a word id is not a math id
    const bad2: MathItemId = 'w-shulchan';
    // @ts-expect-error a fact needs the 'x'
    const bad3: FactItemId = 'f-3*7';
    void bad1; void bad2; void bad3;
  });
});

describe('unions widened for the math island', () => {
  it('biomes, blocks, bosses, contexts, timer keys', () => {
    expectTypeOf<MathBiomeId>().toExtend<AnyBiomeId>();
    expectTypeOf<BiomeId>().toExtend<AnyBiomeId>();
    expectTypeOf<'number-stone' | 'water-glass'>().toExtend<BlockId>();
    expectTypeOf<'digit-golem' | 'well-spirit'>().toExtend<BossKind>();
    expectTypeOf<'warmup'>().toExtend<ExerciseContext>();
    expectTypeOf<MathTimerKey>().toExtend<TimerKey>();
    expectTypeOf<'hear-type'>().toExtend<TimerKey>();
    expectTypeOf<'math-mining' | 'math-boss' | 'math-ride' | 'math-order' | 'parent-math'>().toExtend<ScreenId>();
  });
});

describe('save v3 shape', () => {
  it('SaveState is IslandState plus the shared fields', () => {
    expectTypeOf<SaveState>().toExtend<IslandState>();
    expectTypeOf<SaveState['version']>().toEqualTypeOf<3>();
    expectTypeOf<SaveStateV2['version']>().toEqualTypeOf<2>();
    expectTypeOf<SaveState['table']>().toEqualTypeOf<TableState>();
    expectTypeOf<SaveState['citadel']>().toEqualTypeOf<CitadelState>();
    expectTypeOf<SaveState['mathGates']>().toEqualTypeOf<MathGatesState>();
    expectTypeOf<SaveStateV1['version']>().toEqualTypeOf<1>();
    expectTypeOf<SaveState['night']>().toEqualTypeOf<NightState>();
    expectTypeOf<NightState['fast']>().toEqualTypeOf<string[]>();
    expectTypeOf<Settings['timers']>().toEqualTypeOf<boolean>();
    expectTypeOf<SaveState['heartPoints']>().toEqualTypeOf<number>();
    expectTypeOf<SaveState['orderDay']>().toEqualTypeOf<string | null>();
    expectTypeOf<SaveState['parked']>().toEqualTypeOf<Partial<Record<'word' | 'math', IslandState>>>();
  });

  it('v1 settings and night have no math fields (migration fills them)', () => {
    expectTypeOf<SaveStateV1['settings']>().not.toHaveProperty('timers');
    expectTypeOf<SaveStateV1['night']>().not.toHaveProperty('fast');
  });

  it('ExerciseOutcome gained only an optional timedOut (word code unchanged)', () => {
    const o: ExerciseOutcome = { spec: { type: 'dictation', itemId: 's-a', answer: 'א', speak: true }, correct: true, timeMs: 1, replayed: false };
    expect(o.timedOut).toBeUndefined();
  });
});

describe('math exercise specs', () => {
  it('each game narrows to its spec type', () => {
    expectTypeOf<Extract<MathExerciseSpec, { game: 'column' }>>().toEqualTypeOf<ColumnSpec>();
    expectTypeOf<MathGameKind>().toEqualTypeOf<'column' | 'fact' | 'tower' | 'compare' | 'well' | 'order' | 'table' | 'rect' | 'poly' | 'ops' | 'round' | 'word'>();
    expectTypeOf<VerticalSpec>().toEqualTypeOf<ColumnSpec | TowerSpec>();
    expectTypeOf<FactSpec['form']>().toEqualTypeOf<'choose' | 'type' | 'missing' | 'divide'>();
    expectTypeOf<CompareSpec['answer']>().toEqualTypeOf<'left' | 'right' | 'equal'>();
    expectTypeOf<WellSpec['fields']>().toEqualTypeOf<('whole' | 'n' | 'd' | 'an' | 'ad' | 'bn' | 'bd')[]>();
  });

  it('a hand-written spec of every game satisfies the contract', () => {
    const specs: MathExerciseSpec[] = [
      {
        game: 'column', itemId: 'm-add.2', step: 'guided', seed: 7, timerKey: 'vertical-add', op: '+', operands: [38, 47], answer: 85,
        cols: [{ top: 8, bottom: 7, regroupIn: 0, result: 5 }, { top: 3, bottom: 4, regroupIn: 1, result: 8 }],
        leadingOptional: 0, digitsWritten: 2, regroupings: 1,
      },
      { game: 'fact', itemId: 'f-6x7', step: 'fact-missing', seed: 1, timerKey: 'fact', a: 7, b: 6, form: 'missing', hidden: 'b', product: 42, answer: 6 },
      {
        game: 'tower', itemId: 'm-mul.1', step: 'plain', seed: 2, timerKey: 'vertical-mul', a: 23, b: 4, answer: 92,
        floors: [{ value: 92, shift: 0, cols: [{ top: 3, bottom: null, regroupIn: 0, result: 2 }, { top: 2, bottom: null, regroupIn: 1, result: 9 }] }],
        roof: null, digitsWritten: 2, regroupings: 1,
      },
      { game: 'compare', itemId: 'm-cmp.3', step: 'solo', seed: 3, timerKey: 'frac-compare', left: { n: 3, d: 4 }, right: { n: 5, d: 8 }, answer: 'left', view: 'picture+symbols' },
      {
        game: 'well', itemId: 'm-fadd.3', step: 'guided', seed: 4, timerKey: 'frac-add', variant: 'recovery',
        a: { n: 5, d: 8 }, b: { n: 6, d: 8 }, sum: { n: 11, d: 8 }, form: 'mixed', reduce: false,
        expected: { whole: 1, n: 3, d: 8 }, fields: ['whole', 'n', 'd'],
      },
    ];
    expect(specs.map((s) => s.game)).toEqual(['column', 'fact', 'tower', 'compare', 'well']);
    // structured-cloneable (they travel through test hooks and night state)
    expect(structuredClone(specs)).toEqual(specs);
  });

  it('answers and checks are discriminated unions', () => {
    const answers: MathAnswer[] = [
      { game: 'column', digits: [5, 8, null] },
      { game: 'tower', floors: [[2, 9]], roof: null },
      { game: 'fact', value: 42 },
      { game: 'compare', choice: 'equal' },
      { game: 'well', whole: 1, n: 3, d: 8 },
    ];
    const checks: MathCheck[] = [
      { verdict: 'correct' },
      { verdict: 'nudge', reason: 'want-mixed' },
      { verdict: 'wrong', expected: '1 3/8', cells: [{ row: 'result', col: 0 }], misconception: 'added-denominators' },
    ];
    expect(answers).toHaveLength(5);
    expect(checks).toHaveLength(3);
  });

  it('math items carry their kind', () => {
    const items: MathItem[] = [
      { kind: 'math-level', id: 'm-add.1', skill: 'add', level: 'add.1', biome: 'quarry', order: 0 },
      { kind: 'math-fact', id: 'f-2x5', a: 2, b: 5, group: 'A' },
    ];
    expect(items.map((i) => i.kind)).toEqual(['math-level', 'math-fact']);
  });
});

describe('app and art contracts', () => {
  it('AppCtx has the math registry, the clock, runMath and switchIsland', () => {
    expectTypeOf<AppCtx>().toHaveProperty('math');
    expectTypeOf<AppCtx>().toHaveProperty('clock');
    expectTypeOf<AppCtx['runMath']>().returns.resolves.toHaveProperty('timedOut');
    expectTypeOf<AppCtx['switchIsland']>().parameter(0).toEqualTypeOf<'word' | 'math'>();
  });

  it('exercise options carry an optional timer and spark absorber', () => {
    const plain: ExerciseRunOptions = { context: 'mining', heartsAtStake: true };
    const timed: ExerciseRunOptions = { context: 'boss', heartsAtStake: true, timer: { key: 'vertical-add', limitMs: 45000 }, absorbHeartLoss: () => false };
    const off: ExerciseRunOptions = { context: 'mob', heartsAtStake: true, timer: null };
    expect([plain, timed, off]).toHaveLength(3);
  });

  it('MobView fast/badge are optional (word mobs unchanged)', () => {
    const word: MobView = { id: 'm1', itemId: 'w-a', kind: 'slime' };
    const math: MobView = { id: 'm2', itemId: 'f-7x8', kind: 'golem', fast: true, badge: '7×8' };
    expect([word, math]).toHaveLength(2);
  });

  it('WorldView takes an optional island and a fast speed; debug reports the island', () => {
    expectTypeOf<WorldView['load']>().parameter(2).toEqualTypeOf<'word' | 'math' | undefined>();
    expectTypeOf<Parameters<WorldView['setMobApproach']>[0]>().toEqualTypeOf<{ speed: number; fastSpeed?: number; contactDist: number } | null>();
    expectTypeOf<WorldDebug['island']>().toEqualTypeOf<'word' | 'math'>();
    expectTypeOf<WorldDebug['fastMobs']>().toEqualTypeOf<number>();
  });

  it('the ADR-0043 world-api mirror is now an alias of the contract', () => {
    expectTypeOf<WorldViewNext>().toEqualTypeOf<WorldView>();
    expectTypeOf<WorldDebugAlias>().toEqualTypeOf<WorldDebug>();
  });

  it('ArtLibrary has the island palette', () => {
    expectTypeOf<ArtLibrary['islandPalette']>().returns.toEqualTypeOf<IslandPalette>();
    expectTypeOf<IslandPalette['rim']>().toEqualTypeOf<BlockId>();
  });
});
