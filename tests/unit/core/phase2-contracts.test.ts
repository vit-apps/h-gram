/**
 * Phase-2 contracts (plan 2026-12-23 §A; ADR-0054…0056): the shapes the parallel build tasks rely on, and the
 * small pieces the contract task implemented for real (cell → fact mapping, stars, the host texts of the extended
 * phase-1 forms, the phase-2 game registry, the citadel test bridge).
 */
import { describe, expect, expectTypeOf, it } from 'vitest';
import type {
  CitadelState, CitadelStation, MathAnswer, MathCheck, MathGameKind, MathPart, MathSkill, MathTimerKey, NudgeReason,
  OpsStepCheck, PartValue, PartsGameKind, SaveState, TableChallengeReq, TableSpec, TableTier, WellSpec, MathExerciseSpec,
} from '../../../src/core/types';
import { CITADEL_STATIONS, CITADEL_TIERS } from '../../../src/core/types';
import type { AppCtx, MathRegistry, ScreenId, WorldTap, WorldView } from '../../../src/app/contracts';
import { cellFact } from '../../../src/core/fact-table';
import { starsFor } from '../../../src/core/citadel';
import { PHASE2_GAME_KINDS, phase2Meta } from '../../../src/ui/screens/math/game-api';
import type { MathGameEnv, Phase2GameKind } from '../../../src/ui/screens/math/game-api';
import { MATH_GAMES, PHASE2_META } from '../../../src/ui/screens/math/games';
import { expectedText, promptFor, skipsGenericPraise } from '../../../src/ui/screens/math/overlay';
import { CITADEL_STATIONS_UI } from '../../../src/ui/screens/citadel/stations';
import {
  answerCitadel, citadelClosed, citadelShown, currentCitadel, currentCitadelTaps, currentCitadelWrongTap,
} from '../../../src/app/exercise-bridge';
import { mathCatalog } from '../../../src/math/catalog';

const base = { itemId: 'f-6x7' as const, step: 'fact-missing' as const, seed: 1, timerKey: 'fact' as const };

describe('types', () => {
  it('skills, games, timer keys and nudges of phase 2', () => {
    expectTypeOf<'fsub' | 'fmix' | 'round' | 'rect' | 'poly' | 'ops' | 'word'>().toExtend<MathSkill>();
    expectTypeOf<Phase2GameKind>().toExtend<MathGameKind>();
    expectTypeOf<PartsGameKind>().toEqualTypeOf<'rect' | 'poly' | 'round' | 'word'>();
    expectTypeOf<'frac-order' | 'frac-convert' | 'rounding' | 'area-perimeter' | 'polygon' | 'order-ops' | 'word-problem' | 'table'>()
      .toExtend<MathTimerKey>();
    expectTypeOf<'want-unit' | 'want-proper' | 'want-precise'>().toExtend<NudgeReason>();
    expectTypeOf<TableTier>().toEqualTypeOf<0 | 1 | 2 | 3 | 4>();
    expectTypeOf<SaveState['citadel']>().toEqualTypeOf<CitadelState>();
  });

  it('the registry, world and router contracts grew additively', () => {
    expectTypeOf<MathRegistry['generateTable']>().parameter(0).toEqualTypeOf<TableChallengeReq>();
    expectTypeOf<MathRegistry['generateTable']>().returns.toEqualTypeOf<TableSpec>();
    expectTypeOf<ReturnType<MathRegistry['checkPart']>>().toEqualTypeOf<MathCheck>();
    expectTypeOf<ReturnType<MathRegistry['opsStep']>>().toEqualTypeOf<OpsStepCheck>();
    expectTypeOf<'math-table' | 'math-jump' | 'citadel' | 'citadel-station'>().toExtend<ScreenId>();
    expectTypeOf<{ kind: 'table' } | { kind: 'citadel' }>().toExtend<WorldTap>();
    expectTypeOf<WorldView>().toHaveProperty('setTableMonument');
    expectTypeOf<WorldView>().toHaveProperty('setCitadel');
    expectTypeOf<AppCtx['content']>().toHaveProperty('citadel');
    expectTypeOf<MathGameEnv['finish']>().parameter(0).toHaveProperty('partResults');
  });

  it('parts answers are one generic shape', () => {
    const a: MathAnswer = { game: 'rect', parts: [12, 1, null] };
    const v: PartValue[] = [3, [1, 4], [0, 2], null];
    const p: MathPart[] = [
      { kind: 'number', key: 'area', answer: 12, unit: { family: 'cm', square: true } },
      { kind: 'tile', key: 'name', options: [{ term: 'square' }, { term: 'rectangle' }], answer: 0, alsoTrue: [1] },
      { kind: 'vertex-set', key: 'beams', answer: [2, 3] },
      { kind: 'vertex-pair', key: 'split', valid: [[0, 2]] },
      { kind: 'side-pair', key: 'adjacent', valid: [[0, 1]] },
      { kind: 'shape', key: 'no-diagonal', answer: 2 },
    ];
    expect([a, v, p].length).toBe(3);
  });
});

describe('the table cells (core/fact-table.ts cellFact, real in the contract task)', () => {
  it('maps all 100 cells: 19 foundation cells, mirror twins share a fact, 45 facts in all', () => {
    const facts = new Set<string>();
    let foundation = 0;
    for (let r = 1; r <= 10; r++) {
      for (let c = 1; c <= 10; c++) {
        const f = cellFact(r, c);
        if (f === null) { foundation++; continue; }
        expect(cellFact(c, r), `${r}x${c}`).toBe(f);
        facts.add(f);
      }
    }
    expect(foundation).toBe(19);
    expect(facts.size).toBe(45);
    expect(cellFact(7, 3)).toBe('f-3x7');
    expect(cellFact(10, 6)).toBe('f-10x6');
    expect(cellFact(4, 10)).toBe('f-10x4');
    expect(cellFact(10, 10)).toBe('f-10x10');
  });

  it('every fact item of the catalog has its cells (f-10x10 is added by task M-TABLE)', () => {
    const ids = new Set<string>();
    for (let r = 2; r <= 10; r++) for (let c = 2; c <= 10; c++) ids.add(cellFact(r, c)!);
    for (const item of mathCatalog().items) if (item.kind === 'math-fact') expect(ids.has(item.id), item.id).toBe(true);
  });
});

describe('citadel basics', () => {
  it('stations and tiers in order; stars from lanterns', () => {
    expect(CITADEL_STATIONS).toEqual(['bridge', 'duel', 'detective', 'forge', 'arena', 'scroll']);
    expect(CITADEL_TIERS).toEqual(['stone', 'iron', 'diamond']);
    expect([starsFor(0, true), starsFor(1, true), starsFor(2, true), starsFor(0, false), starsFor(3, false)]).toEqual([3, 2, 1, 0, 0]);
  });

  it('every station has a factory', () => {
    expect(Object.keys(CITADEL_STATIONS_UI).sort()).toEqual([...CITADEL_STATIONS].sort() as CitadelStation[]);
    for (const f of Object.values(CITADEL_STATIONS_UI)) expect(typeof f).toBe('function');
  });

  it('the test bridge reports, answers and clears the current station step', () => {
    expect(currentCitadel()).toBeNull();
    expect(answerCitadel(true)).toBe(false);
    const answers: boolean[] = [];
    citadelShown({
      info: () => ({ station: 'duel', tier: 'stone', step: 'gap-1', lanterns: 3 }),
      answer: (c) => answers.push(c),
      taps: () => [{ testid: 'duel-opt-0' }],
      wrongTap: () => ({ testid: 'duel-opt-1' }),
      fuse: () => null,
    });
    expect(currentCitadel()).toEqual({ station: 'duel', tier: 'stone', step: 'gap-1', lanterns: 3 });
    expect(currentCitadelTaps()).toEqual([{ testid: 'duel-opt-0' }]);
    expect(currentCitadelWrongTap()).toEqual({ testid: 'duel-opt-1' });
    expect(answerCitadel(false)).toBe(true);
    expect(answers).toEqual([false]);
    citadelClosed();
    expect(currentCitadel()).toBeNull();
    expect(currentCitadelTaps()).toBeNull();
  });
});

describe('math game registry and the host texts', () => {
  it('registers a factory for every game kind and a meta for every phase-2 kind', () => {
    for (const k of PHASE2_GAME_KINDS) {
      expect(typeof MATH_GAMES[k], k).toBe('function');
      expect(PHASE2_META[k], k).toBeDefined();
    }
    expect(Object.keys(PHASE2_META).sort()).toEqual([...PHASE2_GAME_KINDS].sort());
  });

  it('phase2Meta is null for the five phase-1 games', () => {
    const fact = { ...base, game: 'fact', a: 6, b: 7, form: 'type', product: 42, answer: 42 } as const;
    expect(phase2Meta(PHASE2_META, fact)).toBeNull();
  });

  it('fact divide: product : shown = hidden factor', () => {
    const div = { ...base, game: 'fact', a: 6, b: 7, form: 'divide', hidden: 'b', product: 42, answer: 7 } as const;
    expect(expectedText(div)).toBe('42 : 6 = 7');
    expect(expectedText({ ...div, hidden: 'a', answer: 6 })).toBe('42 : 7 = 6');
    expect(promptFor(div)).not.toBe(promptFor({ ...div, form: 'missing' }));
  });

  it('compare sign: the sign between the fractions, LTR', () => {
    const cmp = { ...base, itemId: 'm-cmp.7' as const, step: 'solo' as const, timerKey: 'frac-compare' as const,
      game: 'compare', left: { n: 5, d: 8 }, right: { n: 5, d: 6 }, answer: 'right', view: 'symbols', form: 'sign' } as const;
    expect(expectedText(cmp)).toBe('5/8 < 5/6');
    expect(expectedText({ ...cmp, answer: 'left' })).toBe('5/8 > 5/6');
    expect(expectedText({ ...cmp, answer: 'equal' })).toBe('5/8 = 5/6');
  });

  it('well subtraction and conversion: their own prompts, and no overflow celebration', () => {
    const well: WellSpec = { ...base, itemId: 'm-fsub.1', step: 'plain', timerKey: 'frac-add', game: 'well',
      op: '-', a: { n: 7, d: 9 }, b: { n: 2, d: 9 }, sum: { n: 5, d: 9 }, form: 'fraction', reduce: false,
      expected: { whole: 0, n: 5, d: 9 }, fields: ['n', 'd'] };
    const conv: WellSpec = { ...well, itemId: 'm-fmix.2', op: 'convert', a: { n: 23, d: 6 }, b: { n: 0, d: 6 }, sum: { n: 23, d: 6 },
      form: 'mixed', expected: { whole: 3, n: 5, d: 6 }, fields: ['whole', 'n', 'd'] };
    const add: WellSpec = { ...well, op: '+' };
    expect(new Set([promptFor(well), promptFor(conv), promptFor(add)]).size).toBe(3);
    expect(expectedText(conv)).toBe('3 5/6');
    expect(skipsGenericPraise(conv)).toBe(false);
  });

  it('every host text is free of Latin letters (phase-2 stubs included)', () => {
    const table: TableSpec = { ...base, timerKey: 'table', game: 'table', form: 'row', rows: [7], cols: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      blanks: [[7, 3], [7, 6]], answers: [21, 42] };
    const order: MathExerciseSpec = { ...base, itemId: 'm-cmp.8', step: 'plain', timerKey: 'frac-order', game: 'order',
      items: [{ n: 1, d: 4 }, { n: 1, d: 8 }], answer: [1, 0] };
    for (const s of [table, order]) {
      expect(/[A-Za-z]/.test(promptFor(s) + expectedText(s))).toBe(false);
    }
    expect(expectedText(table)).toBe('7 × 3 = 21   7 × 6 = 42');
    expect(expectedText(order)).toBe('1/8 < 1/4');
  });
});
