import { describe, expect, it } from 'vitest';
import { CITADEL_REWARD, settleRun, starsFor } from '../../../../src/core/citadel';
import { COMMON_DROPS } from '../../../../src/core/economy';
import type { CitadelRunResult, InventoryId, SaveState } from '../../../../src/core/types';
import { citadelState, NOW, rng } from './fixtures';

const ALL5 = ['bridge', 'duel', 'detective', 'forge', 'arena'] as const;
const run = (r: Partial<CitadelRunResult> = {}): CitadelRunResult =>
  ({ station: 'bridge', tier: 'stone', lanternsLost: 0, completed: true, correctWords: 0, ...r });
const inv = (s: SaveState, id: InventoryId) => s.inventory[id] ?? 0;
const commonIds = (s: SaveState) => new Set(COMMON_DROPS[s.biomes.current].map(([b]) => b));
const commonsIn = (s: SaveState, items: Partial<Record<InventoryId, number>>) =>
  Object.entries(items).filter(([k]) => commonIds(s).has(k as never)).reduce((a, [, n]) => a + (n ?? 0), 0);

describe('starsFor', () => {
  it('3 = no lantern lost, 2 = one lost, 1 = finished, 0 = ran out', () => {
    expect(starsFor(0, true)).toBe(3);
    expect(starsFor(1, true)).toBe(2);
    expect(starsFor(2, true)).toBe(1);
    expect(starsFor(3, false)).toBe(0);
    expect(starsFor(0, false)).toBe(0);
  });
});

describe('settleRun: stars and history', () => {
  it('keeps the best stars per tier and the last 3 runs', () => {
    const s = citadelState(['bridge']);
    settleRun(s, run({ lanternsLost: 1 }), rng(), NOW);
    expect(s.citadel.stars.bridge).toEqual([2, 0, 0]);
    settleRun(s, run({ lanternsLost: 2 }), rng(), NOW);
    expect(s.citadel.stars.bridge).toEqual([2, 0, 0]);
    settleRun(s, run({ tier: 'iron', lanternsLost: 0 }), rng(), NOW);
    settleRun(s, run({ completed: false, lanternsLost: 3 }), rng(), NOW);
    expect(s.citadel.stars.bridge).toEqual([2, 3, 0]);
    expect(s.citadel.recent.bridge).toEqual([1, 3, 0]);
  });
});

describe('settleRun: the chest (gameplay §4.1)', () => {
  it('any run: common ×2 per correct word and 1 apple, even at 0 stars', () => {
    const s = citadelState(['bridge']);
    const before = { ...s.inventory };
    const r = settleRun(s, run({ completed: false, lanternsLost: 3, correctWords: 4 }), rng(), NOW);
    expect(r.stars).toBe(0);
    expect(r.items.apple).toBe(1);
    expect(commonsIn(s, r.items)).toBe(4 * CITADEL_REWARD.commonPerCorrect);
    expect(r.emeralds).toBe(0);
    // applied to the inventory
    for (const [k, n] of Object.entries(r.items)) expect(inv(s, k as InventoryId)).toBe((before[k as InventoryId] ?? 0) + (n ?? 0));
  });

  it('1 star: no rare; 2 stars: one rare; 3 stars: two rares (1 biome: iron ×2 each)', () => {
    const one = settleRun(citadelState(['bridge']), run({ lanternsLost: 2 }), rng(), NOW);
    expect(one.items.iron).toBeUndefined();
    const two = settleRun(citadelState(['bridge']), run({ lanternsLost: 1 }), rng(), NOW);
    expect(two.items.iron).toBe(2);
    const three = settleRun(citadelState(['bridge']), run({ lanternsLost: 0 }), rng(), NOW);
    expect(three.items.iron).toBe(4);
  });

  it('the rare follows the unlocked word biomes (3+ → diamond)', () => {
    const s = citadelState(['bridge']);
    s.biomes.unlocked = ['meadow', 'forest', 'desert'];
    const r = settleRun(s, run({ lanternsLost: 1 }), rng(), NOW);
    expect(r.items.diamond).toBe(1);
  });

  it('the daily first clear adds one rare when the run was the free one', () => {
    const r = settleRun(citadelState(['bridge']), run({ lanternsLost: 2 }), rng(), NOW, { free: true });
    expect(r.items.iron).toBe(2);
    const r0 = settleRun(citadelState(['bridge']), run({ completed: false, lanternsLost: 3 }), rng(), NOW, { free: true });
    expect(r0.items.iron).toBeUndefined();
  });

  it('the first 3 stars at each tier of a station pay one emerald, once', () => {
    const s = citadelState(['bridge']);
    const a = settleRun(s, run(), rng(), NOW);
    expect(a.emeralds).toBe(1);
    expect(inv(s, 'emerald')).toBe(1);
    expect(s.citadel.emeraldPaid.bridge).toEqual(['stone']);
    const b = settleRun(s, run(), rng(), NOW);
    expect(b.emeralds).toBe(0);
    const c = settleRun(s, run({ tier: 'iron' }), rng(), NOW);
    expect(c.emeralds).toBe(1);
    expect(s.citadel.emeraldPaid.bridge).toEqual(['stone', 'iron']);
    expect(settleRun(s, run({ station: 'duel' }), rng(), NOW).emeralds).toBe(1);
  });

  it('15 tier emeralds in total over the 5 stations', () => {
    const s = citadelState([...ALL5]);
    let total = 0;
    for (let k = 0; k < 2; k++) {
      for (const station of ALL5) for (const tier of ['stone', 'iron', 'diamond'] as const) {
        total += settleRun(s, run({ station, tier }), rng(), NOW).emeralds;
      }
    }
    expect(total).toBe(15);
  });

  it('emeralds are reported apart from the items (not counted twice)', () => {
    const r = settleRun(citadelState(['bridge']), run(), rng(), NOW);
    expect(r.items.emerald).toBeUndefined();
  });

  it('arena: a new personal best is kept and pays one more rare', () => {
    const s = citadelState(['arena']);
    const a = settleRun(s, run({ station: 'arena', completed: false, lanternsLost: 3, score: 120 }), rng(), NOW);
    expect(a.newBest).toBe(true);
    expect(s.citadel.arenaBest).toBe(120);
    expect(a.items.iron).toBe(2);
    const b = settleRun(s, run({ station: 'arena', completed: false, lanternsLost: 3, score: 100 }), rng(), NOW);
    expect(b.newBest).toBe(false);
    expect(b.items.iron).toBeUndefined();
    expect(s.citadel.arenaBest).toBe(120);
  });

  it('arena: a score of 0 is never a best', () => {
    const r = settleRun(citadelState(['arena']), run({ station: 'arena', completed: false, lanternsLost: 3, score: 0 }), rng(), NOW);
    expect(r.newBest).toBe(false);
  });

  it('scroll: the first win per scroll pays 2 emeralds and a golden apple; the first win ever the skin', () => {
    const s = citadelState(['scroll']);
    const a = settleRun(s, run({ station: 'scroll', scrollId: 'sc-1', lanternsLost: 1 }), rng(), NOW);
    expect(a.emeralds).toBe(2);
    expect(a.items['golden-apple']).toBe(1);
    expect(a.skin).toBe('citadel-knight');
    expect(s.skins).toContain('citadel-knight');
    expect(s.citadel.scrollsWon).toEqual(['sc-1']);
    const again = settleRun(s, run({ station: 'scroll', scrollId: 'sc-1', lanternsLost: 1 }), rng(), NOW);
    expect(again.emeralds).toBe(0);
    expect(again.skin).toBeNull();
    const second = settleRun(s, run({ station: 'scroll', scrollId: 'sc-2', lanternsLost: 1 }), rng(), NOW);
    expect(second.emeralds).toBe(2);
    expect(second.skin).toBeNull();
    expect(s.citadel.scrollsWon).toEqual(['sc-1', 'sc-2']);
  });

  it('scroll: a lost scroll is not won; the scroll pays no tier emerald', () => {
    const s = citadelState(['scroll']);
    const lost = settleRun(s, run({ station: 'scroll', scrollId: 'sc-1', completed: false, lanternsLost: 3 }), rng(), NOW);
    expect(lost.emeralds).toBe(0);
    expect(s.citadel.scrollsWon).toEqual([]);
    const perfect = settleRun(s, run({ station: 'scroll', scrollId: 'sc-1', lanternsLost: 0 }), rng(), NOW);
    expect(perfect.emeralds).toBe(2);
    expect(s.citadel.emeraldPaid.scroll).toBeUndefined();
  });

  it('forge: 3 stars put the family on the shelf, once', () => {
    const s = citadelState(['forge']);
    settleRun(s, run({ station: 'forge', familyId: 'f-ktv', lanternsLost: 1 }), rng(), NOW);
    expect(s.citadel.families).toEqual([]);
    settleRun(s, run({ station: 'forge', familyId: 'f-ktv' }), rng(), NOW);
    settleRun(s, run({ station: 'forge', familyId: 'f-ktv' }), rng(), NOW);
    expect(s.citadel.families).toEqual(['f-ktv']);
  });

  it('deterministic from the rng', () => {
    const a = settleRun(citadelState(['bridge']), run({ correctWords: 5 }), rng(7), NOW);
    const b = settleRun(citadelState(['bridge']), run({ correctWords: 5 }), rng(7), NOW);
    expect(a).toEqual(b);
  });
});
