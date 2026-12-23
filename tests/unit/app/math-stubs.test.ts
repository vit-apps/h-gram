/**
 * T1 stubs: the modules exist with their exported names, and the ones the app
 * calls at boot never throw on creation. Stub bodies throw a PLACEHOLDER(math)
 * error until their Wave 2 task lands; this file then stays valid (it only
 * checks the surface), except the "throws until implemented" block, which the
 * owning task deletes or rewrites.
 */
import { describe, expect, it } from 'vitest';
import { createMathRegistry } from '../../../src/math/index';

describe('the math registry', () => {
  it('can be created at boot without throwing', () => {
    const reg = createMathRegistry();
    for (const k of ['catalog', 'get', 'generate', 'check', 'entries'] as const) expect(typeof reg[k]).toBe('function');
  });
});

describe('every Wave 2 module exports its final names', () => {
  const surface: [string, () => Promise<Record<string, unknown>>, string[]][] = [
    ['math/hash', () => import('../../../src/math/hash'), ['hashSeed']],
    ['math/ladders', () => import('../../../src/math/ladders'), ['MATH_LEVELS']],
    ['math/catalog', () => import('../../../src/math/catalog'), ['MATH_BIOMES', 'factItems', 'factId', 'mathCatalog']],
    ['math/column', () => import('../../../src/math/column'), ['genColumn', 'checkColumn', 'columnEntries']],
    ['math/facts', () => import('../../../src/math/facts'), ['genFact', 'checkFact']],
    ['math/tower', () => import('../../../src/math/tower'), ['genTower', 'checkTower', 'towerEntries']],
    ['math/fractions', () => import('../../../src/math/fractions'), ['gcd', 'reduce', 'toMixed', 'cmpFrac']],
    ['math/compare', () => import('../../../src/math/compare'), ['genCompare', 'checkCompare']],
    ['math/well', () => import('../../../src/math/well'), ['genWell', 'checkWell']],
    ['core/timer', () => import('../../../src/core/timer'), [
      'TIMER', 'FAST_MOB', 'timerKeyOf', 'expectedMs', 'initialLimitMs', 'timerLimit', 'recordTimerSample', 'onTimeout',
      'onTimedWrong', 'timedEncounter', 'pickFastMobs',
    ]],
    ['core/math-mastery', () => import('../../../src/core/math-mastery'), ['mathLadder', 'mathStepFor', 'isMathFastTrack']],
    ['core/math-outcome', () => import('../../../src/core/math-outcome'), ['recordMathExercise', 'VERTICAL_RULE', 'newVerticalAttempt', 'verticalAttempt']],
    ['core/math-round', () => import('../../../src/core/math-round'), ['buildMathRound', 'planMathRound']],
    ['core/math-progression', () => import('../../../src/core/math-progression'), [
      'openFactGroups', 'mathBossProgress', 'mathBossReady', 'mathBossPlan', 'winMathBoss', 'mathRecoveryRef',
    ]],
    ['core/math-economy', () => import('../../../src/core/math-economy'), ['mathDrop', 'mathXp', 'oreRideLoot']],
    ['core/math-order', () => import('../../../src/core/math-order'), ['mathOrderReady', 'mathOrderRounds', 'completeMathOrder']],
    ['core/goals', () => import('../../../src/core/goals'), ['nextGoal', 'nextMathGoal']],
    ['world/math-gen', () => import('../../../src/world/math-gen'), ['generateMathIsland']],
    ['ui/math-flow', () => import('../../../src/ui/math-flow'), ['playMathItem', 'islandPool', 'knownPool', 'fuseFor']],
    ['ui/fuse-model', () => import('../../../src/ui/fuse-model'), ['createFuseModel']],
    ['ui/components/fuse', () => import('../../../src/ui/components/fuse'), ['createFuse']],
    ['ui/components/digit-keypad', () => import('../../../src/ui/components/digit-keypad'), ['createDigitKeypad']],
    ['ui/screens/math/overlay', () => import('../../../src/ui/screens/math/overlay'), ['runMathOverlay']],
    ['ui/screens/math/column', () => import('../../../src/ui/screens/math/column'), ['createColumnGame']],
    ['ui/screens/math/cart', () => import('../../../src/ui/screens/math/cart'), ['createCartGame']],
    ['ui/screens/math/tower', () => import('../../../src/ui/screens/math/tower'), ['createTowerGame']],
    ['ui/screens/math/compare', () => import('../../../src/ui/screens/math/compare'), ['createCompareGame']],
    ['ui/screens/math/well', () => import('../../../src/ui/screens/math/well'), ['createWellGame']],
    ['ui/screens/math-mining', () => import('../../../src/ui/screens/math-mining'), ['mathMiningScreen']],
    ['ui/screens/math-boss', () => import('../../../src/ui/screens/math-boss'), ['mathBossScreen']],
    ['ui/screens/math-ride', () => import('../../../src/ui/screens/math-ride'), ['mathRideScreen']],
    ['ui/screens/math-order', () => import('../../../src/ui/screens/math-order'), ['mathOrderScreen']],
    ['ui/screens/parents/math', () => import('../../../src/ui/screens/parents/math'), ['parentMathScreen']],
    ['i18n/math', () => import('../../../src/i18n/math/index'), [
      'MATH_COMMON', 'MATH_COLUMN', 'MATH_CART', 'MATH_TOWER', 'MATH_COMPARE', 'MATH_WELL', 'MATH_NAV', 'MATH_FLOWS', 'MATH_PARENT',
    ]],
  ];
  it.each(surface)('%s', async (_name, load, names) => {
    const mod = await load();
    for (const n of names) expect(mod[n], n).toBeDefined();
  });
});

describe('constants fixed by the gameplay spec', () => {
  it('timer table rows and adaptation numbers (§4.2, §4.3)', async () => {
    const { TIMER, FAST_MOB } = await import('../../../src/core/timer');
    expect(TIMER.table.fact).toEqual({ expectedMs: 5000, minInitialMs: 20000, floorMs: 6000 });
    expect(TIMER.table['hear-type']).toEqual({ expectedMs: 15000, minInitialMs: 40000, floorMs: 15000 });
    expect(TIMER.table.dictation.minInitialMs * 3).toBe(120000);
    expect(Object.keys(TIMER.table)).toHaveLength(24); // 10 word + 6 math + 8 phase-2 keys
    expect(TIMER).toMatchObject({ startFactor: 3, shrink: 0.95, relaxTimeout: 1.3, relaxWrong: 1.1, keep: 9, minSamples: 5, ratioCap: 3, comfortMs: 2000 });
    expect(FAST_MOB).toEqual({ every: 3, maxPerNight: 2, forceFromMobs: 3, approachSpeed: 0.5, extraCommon: 1 });
  });

  it('vertical rule (§0.1) and its initial state', async () => {
    const { VERTICAL_RULE, newVerticalAttempt } = await import('../../../src/core/math-outcome');
    expect(VERTICAL_RULE).toEqual({ okWrong: 1, revealAfterWrongInCell: 2, missAfterWrongTotal: 3 });
    expect(newVerticalAttempt()).toEqual({ wrongTotal: 0, wrongByCell: {}, verdict: 'going' });
    expect(newVerticalAttempt()).not.toBe(newVerticalAttempt());
  });
});
