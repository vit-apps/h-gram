import { describe, expect, it } from 'vitest';
import {
  CITADEL, canStartRun, grantCitadelKey, openStations, openTiers, startRun, suggestTier,
} from '../../../../src/core/citadel';
import { todayKey } from '../../../../src/core/state';
import type { CitadelStation, ContentItem } from '../../../../src/core/types';
import { citadelState, DAY, NOW, sentences, setLevels, state, words } from './fixtures';

const beat = (s: ReturnType<typeof state>, ...b: ('meadow' | 'forest' | 'desert' | 'mountains' | 'caves' | 'fire')[]) => {
  s.biomes.bossesBeaten.push(...b);
};

describe('openStations: by boss', () => {
  it('opens nothing on a fresh save', () => {
    const s = state();
    expect(openStations(s, [])).toEqual([]);
    expect(s.citadel.opened).toEqual([]);
  });

  it('the meadow boss opens the bridge', () => {
    const s = state();
    beat(s, 'meadow');
    expect(openStations(s, [])).toEqual(['bridge']);
    expect(s.citadel.opened).toEqual(['bridge']);
  });

  it('returns only the newly opened stations (a second call is empty)', () => {
    const s = state();
    beat(s, 'meadow');
    openStations(s, []);
    expect(openStations(s, [])).toEqual([]);
  });

  it('several bosses open several stations at once, in station order', () => {
    const s = state();
    beat(s, 'meadow', 'forest', 'desert', 'mountains', 'caves');
    expect(openStations(s, [])).toEqual(['bridge', 'duel', 'detective', 'forge', 'arena']);
  });

  it('the fire boss opens the scroll', () => {
    const s = state();
    beat(s, 'meadow', 'forest', 'desert', 'mountains', 'caves', 'fire');
    expect(openStations(s, [])).toEqual(['bridge', 'duel', 'detective', 'forge', 'arena', 'scroll']);
  });

  it('reads the word island bosses while the child is on the math island', () => {
    const s = state();
    beat(s, 'meadow');
    // park the word island: the math island's biomes become the top level
    s.parked.word = { world: s.world, biomes: s.biomes, night: s.night, events: s.events, explore: s.explore, orderDay: s.orderDay };
    s.currentIsland = 'math';
    s.biomes = { unlocked: ['quarry'], current: 'quarry', bossesBeaten: ['quarry'] };
    expect(openStations(s, [])).toEqual(['bridge']);
  });
});

describe('openStations: by fast lane', () => {
  it('bridge: 5 built-in sentences at level ≥ 2', () => {
    const s = state();
    const ss = sentences(5);
    setLevels(s, ss.slice(0, 4), 2);
    setLevels(s, ss.slice(4), 1);
    expect(openStations(s, ss)).toEqual([]);
    setLevels(s, ss, 2);
    expect(openStations(s, ss)).toEqual(['bridge']);
  });

  it('parent and citadel items do not count toward a fast lane', () => {
    const s = state();
    const ss: ContentItem[] = [
      ...sentences(2, 's-a'),
      ...sentences(1, 'p-l-', { source: 'parent' }),
      ...sentences(1, 's-adv-', { track: 'citadel', grade: 6 }),
    ];
    setLevels(s, ss, 3);
    expect(openStations(s, ss)).toEqual([]);
  });

  it('duel: 20 words at level ≥ 3 (sound-alike reached) with at most 1 miss, after the bridge', () => {
    const s = citadelState(['bridge']);
    const ws = words(20);
    setLevels(s, ws.slice(0, 19), 3);
    setLevels(s, ws.slice(19), 2);
    expect(openStations(s, ws)).toEqual([]);
    setLevels(s, ws, 3);
    s.progress['w-x3']!.wrong = 2;
    expect(openStations(s, ws)).toEqual([]);
    s.progress['w-x3']!.wrong = 1;
    expect(openStations(s, ws)).toEqual(['duel']);
  });

  it('stations open in order: the duel lane alone does not skip the bridge', () => {
    const s = state();
    const ws = words(20);
    setLevels(s, ws, 5);
    expect(openStations(s, ws)).toEqual([]);
  });

  it('detective: 8 sentences at level ≥ 2; forge: 25 words at level ≥ 3 with at most 1 miss', () => {
    const s = citadelState(['bridge', 'duel']);
    const ss = sentences(8);
    const ws = words(25);
    setLevels(s, ss, 2);
    setLevels(s, ws, 3, 3);
    s.progress['w-x0']!.wrong = 2;
    expect(openStations(s, [...ss, ...ws])).toEqual(['detective']);
    s.progress['w-x0']!.wrong = 1;
    expect(openStations(s, [...ss, ...ws])).toEqual(['forge']);
  });

  it('arena: 35 words at level ≥ 3 with at most 1 miss ever (a 2nd miss takes a word out)', () => {
    const s = citadelState(['bridge', 'duel', 'detective', 'forge']);
    const ws = words(35);
    setLevels(s, ws, 4, 3);
    s.progress['w-x7']!.wrong = 2;
    expect(openStations(s, ws)).toEqual([]);
    s.progress['w-x7']!.wrong = 0;
    expect(openStations(s, ws)).toEqual(['arena']);
  });

  it('the scroll opens with 2+ stars at diamond on all 5 stations', () => {
    const s = citadelState(['bridge', 'duel', 'detective', 'forge', 'arena'], {
      stars: { bridge: [3, 3, 2], duel: [3, 3, 3], detective: [2, 2, 3], forge: [3, 2, 2], arena: [3, 3, 1] },
    });
    expect(openStations(s, [])).toEqual([]);
    s.citadel.stars.arena = [3, 3, 2];
    expect(openStations(s, [])).toEqual(['scroll']);
  });
});

describe('keys', () => {
  it('no key before the citadel exists', () => {
    const s = state();
    expect(grantCitadelKey(s)).toBe(false);
    expect(s.citadel.keys).toBe(0);
  });

  it('+1 per finished word round, at most 3', () => {
    const s = citadelState(['bridge']);
    expect([grantCitadelKey(s), grantCitadelKey(s), grantCitadelKey(s), grantCitadelKey(s)]).toEqual([true, true, true, false]);
    expect(s.citadel.keys).toBe(CITADEL.maxKeys);
  });

  it('no key from the math island', () => {
    const s = citadelState(['bridge']);
    s.currentIsland = 'math';
    expect(grantCitadelKey(s)).toBe(false);
  });
});

describe('canStartRun and startRun', () => {
  it('a closed station is locked', () => {
    expect(canStartRun(state(), 'bridge', 'stone', NOW)).toEqual({ ok: false, reason: 'locked' });
  });

  it('the first run of the day is free, even with no keys', () => {
    const s = citadelState(['bridge']);
    expect(canStartRun(s, 'bridge', 'stone', NOW)).toEqual({ ok: true, free: true });
    expect(startRun(s, 'bridge', 'stone', NOW)).toEqual({ free: true });
    expect(s.citadel.dailyFree.bridge).toBe(todayKey(NOW));
    expect(canStartRun(s, 'bridge', 'stone', NOW)).toEqual({ ok: false, reason: 'no-key' });
  });

  it('the free run is per station', () => {
    const s = citadelState(['bridge', 'duel']);
    startRun(s, 'bridge', 'stone', NOW);
    expect(canStartRun(s, 'duel', 'stone', NOW)).toEqual({ ok: true, free: true });
  });

  it('after the free run a key is spent; the free run comes back the next day', () => {
    const s = citadelState(['bridge'], { keys: 2 });
    startRun(s, 'bridge', 'stone', NOW);
    expect(startRun(s, 'bridge', 'stone', NOW)).toEqual({ free: false });
    expect(s.citadel.keys).toBe(1);
    expect(canStartRun(s, 'bridge', 'stone', NOW + DAY)).toEqual({ ok: true, free: true });
  });

  it('startRun refuses a run that canStartRun refuses (nothing is spent)', () => {
    const s = citadelState(['bridge'], { dailyFree: { bridge: todayKey(NOW) } });
    expect(() => startRun(s, 'bridge', 'stone', NOW)).toThrow();
    expect(s.citadel.keys).toBe(0);
  });

  it('closed at night and at 0 hearts', () => {
    const s = citadelState(['bridge'], { keys: 3 });
    s.night.active = true;
    expect(canStartRun(s, 'bridge', 'stone', NOW)).toEqual({ ok: false, reason: 'night' });
    s.night.active = false;
    s.hearts = 0;
    expect(canStartRun(s, 'bridge', 'stone', NOW)).toEqual({ ok: false, reason: 'no-hearts' });
  });

  it('a locked tier cannot be started', () => {
    const s = citadelState(['bridge'], { keys: 3 });
    expect(canStartRun(s, 'bridge', 'iron', NOW)).toEqual({ ok: false, reason: 'tier-locked' });
  });

  it('the scroll needs hearts ≥ 3 and no mobs waiting', () => {
    const s = citadelState(['bridge', 'duel', 'detective', 'forge', 'arena', 'scroll'], { keys: 3 });
    s.hearts = 2;
    expect(canStartRun(s, 'scroll', 'stone', NOW)).toEqual({ ok: false, reason: 'no-hearts' });
    expect(canStartRun(s, 'bridge', 'stone', NOW)).toEqual({ ok: true, free: true });
    s.hearts = 3;
    s.night.mobs = ['w-a'];
    expect(canStartRun(s, 'scroll', 'stone', NOW)).toEqual({ ok: false, reason: 'mobs-waiting' });
    s.night.mobs = [];
    expect(canStartRun(s, 'scroll', 'stone', NOW)).toEqual({ ok: true, free: true });
  });
});

describe('tiers', () => {
  const st = (stars: [number, number, number]) => citadelState(['bridge'], { stars: { bridge: stars } });

  it('stone is always open', () => {
    expect(openTiers(citadelState(['bridge']), 'bridge')).toEqual(['stone']);
  });

  it('iron opens with 2 stars at stone, diamond with 2 stars at iron', () => {
    expect(openTiers(st([1, 0, 0]), 'bridge')).toEqual(['stone']);
    expect(openTiers(st([2, 0, 0]), 'bridge')).toEqual(['stone', 'iron']);
    expect(openTiers(st([3, 1, 0]), 'bridge')).toEqual(['stone', 'iron']);
    expect(openTiers(st([3, 2, 0]), 'bridge')).toEqual(['stone', 'iron', 'diamond']);
  });

  it('suggests the highest open tier', () => {
    expect(suggestTier(st([0, 0, 0]), 'bridge')).toBe('stone');
    expect(suggestTier(st([2, 0, 0]), 'bridge')).toBe('iron');
    expect(suggestTier(st([3, 3, 1]), 'bridge')).toBe('diamond');
  });

  it('two 0–1 star runs in a row suggest one tier down, never below stone', () => {
    const s = st([3, 2, 0]);
    s.citadel.recent.bridge = [3, 1, 0];
    expect(suggestTier(s, 'bridge')).toBe('iron');
    const t = st([1, 0, 0]);
    t.citadel.recent.bridge = [0, 0];
    expect(suggestTier(t, 'bridge')).toBe('stone');
  });

  it('one bad run does not move the suggestion; a good run after two bad ones brings it back', () => {
    const s = st([3, 2, 0]);
    s.citadel.recent.bridge = [3, 3, 1];
    expect(suggestTier(s, 'bridge')).toBe('diamond');
    s.citadel.recent.bridge = [1, 0, 3];
    expect(suggestTier(s, 'bridge')).toBe('diamond');
  });

  it('a station that is not opened yet still answers stone', () => {
    const stations: CitadelStation[] = ['duel', 'scroll'];
    for (const x of stations) expect(suggestTier(state(), x)).toBe('stone');
  });
});
