import { describe, expect, it } from 'vitest';
import { MATH_ORDER, SIGNATURE_BLOCK, completeMathOrder, mathOrderReady, mathOrderRounds } from '../../../src/core/math-order';
import { checkAchievements } from '../../../src/core/progression';
import { islandOf, switchIsland } from '../../../src/core/islands';
import { createRng } from '../../../src/core/rng';
import { todayKey } from '../../../src/core/state';
import type { SaveState } from '../../../src/core/types';
import { DAY, MIN, NOW, WORLD } from './fixtures';
import { CAT, factsOf, item, learn, mathState, prog } from './math-fixtures';

/** The math island after one completed round today: a level item and a fact answered today, a round counted. */
function afterRound(now = NOW): SaveState {
  const s = mathState(now);
  s.progress['m-add.1'] = prog(1, { lastSeen: now - 2 * MIN });
  s.progress['f-2x5'] = prog(0, { lastSeen: now - 3 * MIN, correct: 1 });
  s.explore.miningRoundsDone = 1;
  return s;
}

describe('mathOrderReady (§6.4)', () => {
  it('a brand-new math island: no order before the first round', () => {
    expect(mathOrderReady(mathState(), NOW)).toBe(false);
  });

  it('after a math round today: ready', () => {
    expect(mathOrderReady(afterRound(), NOW)).toBe(true);
  });

  it('a round on an earlier day does not count today', () => {
    const s = afterRound(NOW - DAY);
    expect(mathOrderReady(s, NOW)).toBe(false);
  });

  it('a counted round with only word answers today does not count (word island play)', () => {
    const s = mathState();
    s.explore.miningRoundsDone = 3;
    s.progress['w-a'] = prog(1, { lastSeen: NOW });
    s.progress['m-add.1'] = prog(1, { lastSeen: NOW - DAY });
    expect(mathOrderReady(s, NOW)).toBe(false);
  });

  it('a mob fight alone (one level item, no fact) is not a round', () => {
    const s = mathState();
    s.explore.miningRoundsDone = 1;
    s.progress['m-add.1'] = prog(1, { lastSeen: NOW });
    expect(mathOrderReady(s, NOW)).toBe(false);
  });

  it('not while a math night is active', () => {
    const s = afterRound();
    s.night = { active: true, mobs: ['m-add.1'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    expect(mathOrderReady(s, NOW)).toBe(false);
  });

  it('a word-island night does not hide the math order', () => {
    const s = afterRound();
    s.parked.word!.night = { active: true, mobs: ['w-a'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    expect(mathOrderReady(s, NOW)).toBe(true);
  });

  it('once per local day: done today → not ready; tomorrow after a round → ready again', () => {
    const s = afterRound();
    completeMathOrder(s, CAT, NOW);
    expect(mathOrderReady(s, NOW)).toBe(false);
    expect(mathOrderReady(s, NOW + 3 * 60 * MIN)).toBe(false);
    const tomorrow = NOW + DAY;
    s.progress['m-add.1'] = prog(1, { lastSeen: tomorrow });
    s.progress['f-2x5'] = prog(0, { lastSeen: tomorrow });
    expect(mathOrderReady(s, tomorrow)).toBe(true);
  });

  it('is false on the word island when the math island was never visited', () => {
    const s = mathState();
    switchIsland(s, 'word', () => WORLD);
    delete s.parked.math;
    expect(mathOrderReady(s, NOW)).toBe(false);
  });
});

describe('mathOrderRounds', () => {
  it('2 rounds of 4, one fact per round in slot 3, distinct seeds', () => {
    const s = afterRound();
    learn(s, ['m-add.2', 'm-add.3'], 1, { lastSeen: NOW - DAY });
    learn(s, ['f-2x3', 'f-2x4', 'f-5x5'], 1);
    for (let seed = 1; seed <= 10; seed++) {
      const r = mathOrderRounds(s, CAT, createRng(seed), NOW);
      expect(r).toHaveLength(MATH_ORDER.rounds);
      for (const round of r) {
        expect(round).toHaveLength(MATH_ORDER.roundSize);
        expect(round.filter((x) => x.itemId.startsWith('f-'))).toHaveLength(1);
        expect(round[2]!.itemId.startsWith('f-')).toBe(true);
      }
      const seeds = r.flat().map((x) => x.seed);
      expect(new Set(seeds).size).toBe(seeds.length);
      const fs = r.flat().filter((x) => x.itemId.startsWith('f-')).map((x) => x.itemId);
      expect(new Set(fs).size).toBe(fs.length); // facts unique in the order
    }
  });

  it('uses the weakest seen level items: lowest level, then most overdue', () => {
    const s = afterRound();
    s.progress['m-add.1'] = prog(2, { lastSeen: NOW - DAY });
    s.progress['m-add.2'] = prog(0, { due: NOW - MIN });
    s.progress['m-add.3'] = prog(0, { due: NOW - DAY });
    s.progress['m-add.4'] = prog(1);
    const r = mathOrderRounds(s, CAT, createRng(1), NOW);
    const levels = r.flat().filter((x) => x.itemId.startsWith('m-')).map((x) => x.itemId);
    expect(levels).toHaveLength(6);
    expect(new Set(levels)).toEqual(new Set(['m-add.3', 'm-add.2', 'm-add.4']));
    // the learned add.1 is not the weakest: left out while three weaker items exist
    expect(levels).not.toContain('m-add.1');
  });

  it('weakest seen facts first', () => {
    const s = afterRound();
    learn(s, ['m-add.2', 'm-add.3'], 1); // three seen levels: 3 level slots + 1 fact per round
    s.progress['f-2x5'] = prog(2);
    s.progress['f-2x2'] = prog(0);
    s.progress['f-2x3'] = prog(1);
    const fs = mathOrderRounds(s, CAT, createRng(1), NOW).flat().filter((x) => x.itemId.startsWith('f-')).map((x) => x.itemId);
    expect(fs).toEqual(['f-2x2', 'f-2x3']);
  });

  it('a child with one seen level item gets at most 2 copies per round; the rest are facts', () => {
    const s = afterRound();
    const r = mathOrderRounds(s, CAT, createRng(1), NOW);
    for (const round of r) {
      expect(round.filter((x) => x.itemId === 'm-add.1').length).toBeLessThanOrEqual(MATH_ORDER.maxCopiesPerRound);
      expect(round).toHaveLength(4);
    }
    const fs = r.flat().filter((x) => x.itemId.startsWith('f-'));
    for (const f of fs) expect((item(f.itemId) as { group: string }).group).toBe('A'); // only open groups
  });

  it('no seen math item at all: the current biome’s first level and group-A facts', () => {
    const s = mathState();
    const r = mathOrderRounds(s, CAT, createRng(2), NOW);
    expect(r.flat().filter((x) => x.itemId.startsWith('m-')).every((x) => x.itemId === 'm-add.1')).toBe(true);
    expect(r.flat()).toHaveLength(8);
  });

  it('leaves out tonight’s mobs', () => {
    const s = afterRound();
    learn(s, ['m-add.2'], 0);
    s.night = { active: true, mobs: ['m-add.1', 'f-2x5'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    const all = mathOrderRounds(s, CAT, createRng(1), NOW).flat().map((x) => x.itemId);
    expect(all).not.toContain('m-add.1');
    expect(all).not.toContain('f-2x5');
  });

  it('ignores word items in progress', () => {
    const s = afterRound();
    learn(s, ['w-a', 's-b', 'p-c-1'], 0);
    const all = mathOrderRounds(s, CAT, createRng(1), NOW).flat().map((x) => x.itemId);
    expect(all.every((id) => /^[mf]-/.test(id))).toBe(true);
  });

  it('is deterministic for an rng seed', () => {
    const s = afterRound();
    learn(s, factsOf('A').slice(0, 5).map((f) => f.id), 1);
    expect(mathOrderRounds(s, CAT, createRng(4), NOW)).toEqual(mathOrderRounds(s, CAT, createRng(4), NOW));
  });
});

describe('completeMathOrder', () => {
  it('+1 emerald and 2 of the current biome’s signature block, once per day', () => {
    const s = afterRound();
    const em = s.inventory.emerald ?? 0;
    const ns = s.inventory['number-stone'] ?? 0;
    const d = completeMathOrder(s, CAT, NOW);
    expect(d).toEqual([{ id: 'emerald', count: MATH_ORDER.emerald }, { id: SIGNATURE_BLOCK.quarry, count: MATH_ORDER.signatureCount }]);
    expect(s.inventory.emerald).toBe(em + 1);
    expect(s.inventory['number-stone']).toBe(ns + 2);
    expect(s.orderDay).toBe(todayKey(NOW));
    expect(completeMathOrder(s, CAT, NOW + 60 * MIN)).toEqual([]);
    expect(s.inventory.emerald).toBe(em + 1);
    expect(completeMathOrder(s, CAT, NOW + DAY)).toHaveLength(2);
    expect(s.inventory.emerald).toBe(em + 2);
  });

  it('the signature block follows the current biome', () => {
    for (const b of ['quarry', 'canyon', 'valley', 'towers', 'wells'] as const) {
      const s = afterRound();
      s.biomes.current = b;
      expect(completeMathOrder(s, CAT, NOW)[1]).toEqual({ id: SIGNATURE_BLOCK[b], count: 2 });
    }
  });

  it('grants quest-done the first time; the word island’s orderDay stays null', () => {
    const s = afterRound();
    expect(checkAchievements(s, NOW)).not.toContain('quest-done');
    completeMathOrder(s, CAT, NOW);
    expect(checkAchievements(s, NOW)).toContain('quest-done');
    expect(s.parked.word!.orderDay).toBeNull();
  });

  it('quest-done also counts a completed math order while the math island is parked', () => {
    const s = afterRound();
    completeMathOrder(s, CAT, NOW);
    switchIsland(s, 'word', () => WORLD);
    expect(islandOf(s, 'math')!.orderDay).toBe(todayKey(NOW));
    expect(checkAchievements(s, NOW)).toContain('quest-done');
  });

  it('writes the parked math island when called from the word island', () => {
    const s = afterRound();
    switchIsland(s, 'word', () => WORLD);
    completeMathOrder(s, CAT, NOW);
    expect(s.parked.math!.orderDay).toBe(todayKey(NOW));
    expect(s.orderDay).toBeNull();
  });
});
