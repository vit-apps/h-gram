import { describe, expect, it } from 'vitest';
import { defeatMob, NIGHT, shouldStartNight, startNight } from '../../../src/core/scheduler';
import { countMiningRound } from '../../../src/core/explore';
import { switchIsland } from '../../../src/core/islands';
import { checkAchievements } from '../../../src/core/progression';
import { todayKey } from '../../../src/core/state';
import type { SaveState } from '../../../src/core/types';
import { DAY, NOW, WORLD, state } from './fixtures';
import { CAT, mathState, prog } from './math-fixtures';

/**
 * The math island's first-ever night also falls after a few completed math rounds (review: a strong child who
 * misses fewer than 3 times must still meet a math night in session 1; gameplay §7.6 "by ~10 min").
 */
const POOL = CAT.items;

function rounds(s: SaveState, n: number): void {
  for (let i = 0; i < n; i++) countMiningRound(s);
}

/** A math island after `n` completed rounds with a few items seen: m-add.1 in progress (level 1), f-2x5 learned. */
function played(n: number = NIGHT.firstMathNightRounds): SaveState {
  const s = mathState();
  rounds(s, n);
  s.progress['m-add.1'] = prog(1, { seen: 2, correct: 2 });
  s.progress['f-2x5'] = prog(2);
  return s;
}

describe('first math night after completed rounds (NIGHT.firstMathNightRounds)', () => {
  it('is 3 rounds', () => {
    expect(NIGHT.firstMathNightRounds).toBe(3);
  });

  it('a 0-miss child gets a night after 3 completed math rounds', () => {
    const s = played();
    expect(s.night.pendingMisses).toEqual([]);
    expect(shouldStartNight(s, NOW, false, POOL)).toBe(true);
  });

  it('not after 2 rounds', () => {
    expect(shouldStartNight(played(2), NOW, false, POOL)).toBe(false);
  });

  it('only on the island’s first-ever night: once a math night happened, the usual rule (5 misses) holds', () => {
    const s = played(10);
    s.night.lastNightDay = todayKey(NOW - DAY);
    expect(shouldStartNight(s, NOW, false, POOL)).toBe(false);
  });

  it('never while a night is active', () => {
    const s = played();
    s.night = { active: true, mobs: ['m-add.1'], lastNightDay: null, pendingMisses: [], fast: [] };
    expect(shouldStartNight(s, NOW, false, POOL)).toBe(false);
  });

  it('needs a seen math item in the pool (nothing to fight → no night)', () => {
    const s = mathState();
    rounds(s, 5);
    expect(shouldStartNight(s, NOW, false, POOL)).toBe(false);
    s.progress['m-add.1'] = prog(1);
    expect(shouldStartNight(s, NOW, false, [])).toBe(false); // not in the pool
    expect(shouldStartNight(s, NOW, false, POOL)).toBe(true);
  });

  it('word items in progress never count toward a math night', () => {
    const s = mathState();
    rounds(s, 3);
    s.progress['w-1'] = prog(0);
    expect(shouldStartNight(s, NOW, false)).toBe(false);
  });

  it('the word island is unchanged: rounds alone do not bring its first night', () => {
    const s = state();
    rounds(s, 5);
    s.progress['w-1'] = prog(0);
    expect(shouldStartNight(s, NOW, false, [{ id: 'w-1' }])).toBe(false);
  });

  it('word-island rounds do not count for the math island', () => {
    const s = state();
    rounds(s, 5);
    switchIsland(s, 'math', () => structuredClone(WORLD));
    s.progress['m-add.1'] = prog(1);
    expect(shouldStartNight(s, NOW, false, POOL)).toBe(false);
  });

  it('3 misses still start the first night earlier (after 1 round)', () => {
    const s = played(1);
    s.night.pendingMisses = ['m-add.1', 'f-2x3', 'f-2x4'];
    expect(shouldStartNight(s, NOW, false, POOL)).toBe(true);
  });
});

describe('startNight on the math island’s first-ever night', () => {
  it('pending misses first, then the weakest in-progress items, up to 3 mobs', () => {
    const s = mathState();
    rounds(s, 3);
    s.progress['m-add.1'] = prog(1, { seen: 3, correct: 3 });
    s.progress['m-add.2'] = prog(0, { seen: 1, correct: 0, wrong: 1 });
    s.progress['f-2x3'] = prog(0, { seen: 3, correct: 0, wrong: 3 });
    s.progress['f-2x5'] = prog(2); // learned, not due
    s.night.pendingMisses = ['f-2x4'];
    s.progress['f-2x4'] = prog(0, { seen: 1, correct: 0, wrong: 1 });
    startNight(s, POOL, NOW);
    expect(s.night.active).toBe(true);
    // the miss, then lowest level with the most misses, then the next lowest level
    expect(s.night.mobs).toEqual(['f-2x4', 'f-2x3', 'm-add.2']);
    expect(s.night.pendingMisses).toEqual([]);
    expect(s.night.lastNightDay).toBe(todayKey(NOW));
  });

  it('0 misses: the 3 weakest in-progress items become the mobs', () => {
    const s = mathState();
    rounds(s, 3);
    s.progress['m-add.1'] = prog(1, { seen: 2, correct: 2 });
    s.progress['m-add.2'] = prog(0, { seen: 1, correct: 1 });
    s.progress['f-2x3'] = prog(1, { seen: 2, correct: 1, wrong: 1 });
    s.progress['f-2x4'] = prog(1, { seen: 2, correct: 2 });
    startNight(s, POOL, NOW);
    expect(s.night.mobs).toEqual(['m-add.2', 'f-2x3', 'm-add.1']);
  });

  it('due items come before in-progress fillers', () => {
    const s = mathState();
    rounds(s, 3);
    s.progress['m-add.2'] = prog(0, { seen: 1, correct: 0, wrong: 1 });
    s.progress['f-2x5'] = prog(2, { due: NOW - 1 });
    startNight(s, POOL, NOW);
    expect(s.night.mobs).toEqual(['f-2x5', 'm-add.2']);
  });

  it('with every seen item learned, the weakest learned ones come out (the night still happens)', () => {
    const s = mathState();
    rounds(s, 3);
    s.progress['m-add.1'] = prog(2, { seen: 1, correct: 1 });
    s.progress['f-2x5'] = prog(2, { seen: 4, correct: 3, wrong: 1 });
    expect(shouldStartNight(s, NOW, false, POOL)).toBe(true);
    startNight(s, POOL, NOW);
    expect(s.night.mobs).toEqual(['f-2x5', 'm-add.1']);
  });

  it('many misses are not trimmed to 3 (the fill only tops up a small night)', () => {
    const s = mathState();
    const misses = ['m-add.1', 'm-add.2', 'f-2x3', 'f-2x4', 'f-2x5'];
    for (const id of misses) s.progress[id] = prog(0, { seen: 1, correct: 0, wrong: 1 });
    s.night.pendingMisses = [...misses];
    startNight(s, POOL, NOW);
    expect(s.night.mobs).toEqual(misses);
  });

  it('the first night has no fast creatures', () => {
    const s = played();
    startNight(s, POOL, NOW);
    expect(s.night.fast).toEqual([]);
  });

  it('only items in the pool are used as fillers', () => {
    const s = played();
    startNight(s, [{ id: 'f-2x5' }], NOW);
    expect(s.night.mobs).toEqual(['f-2x5']);
  });

  it('later math nights do not top up with in-progress items', () => {
    const s = played();
    s.night.lastNightDay = todayKey(NOW - DAY);
    s.night.pendingMisses = ['f-2x3'];
    s.progress['f-2x3'] = prog(0, { seen: 1, correct: 0, wrong: 1 });
    startNight(s, POOL, NOW);
    expect(s.night.mobs).toEqual(['f-2x3']);
  });

  it('the word island’s first night is not topped up', () => {
    const s = state();
    s.progress['w-1'] = prog(0, { seen: 1, correct: 0, wrong: 1 });
    s.progress['w-2'] = prog(0, { seen: 1, correct: 0, wrong: 1 });
    s.night.pendingMisses = ['w-1'];
    startNight(s, [{ id: 'w-1' }, { id: 'w-2' }], NOW);
    expect(s.night.mobs).toEqual(['w-1']);
  });

  it('beating the round-triggered night earns first-night, and the rule never fires again', () => {
    const s = played();
    startNight(s, POOL, NOW);
    for (const id of [...s.night.mobs]) defeatMob(s, id);
    expect(s.night.active).toBe(false);
    expect(checkAchievements(s)).toContain('first-night');
    rounds(s, 3);
    expect(shouldStartNight(s, NOW + 60_000, false, POOL)).toBe(false);
  });
});
