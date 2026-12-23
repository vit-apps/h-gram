import { describe, expect, it } from 'vitest';
import { ARENA, arenaLimitMs, arenaWordScore, buildArenaWave, waveType } from '../../../../src/core/citadel/arena';
import { floorMs, timerLimit } from '../../../../src/core/timer';
import type { ExerciseSpec } from '../../../../src/core/types';
import { rng, state, words } from './fixtures';

const POOL = words(12);
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);

describe('waveType', () => {
  it('stone: waves 1–2 scramble, 3–4 hear-tiles, 5+ hear-type', () => {
    expect([1, 2, 3, 4, 5, 6, 9].map((i) => waveType(i, 'stone'))).toEqual(
      ['scramble', 'scramble', 'hear-tiles', 'hear-tiles', 'hear-type', 'hear-type', 'hear-type']);
  });

  it('iron starts two waves in (hear-tiles), diamond four waves in (hear-type)', () => {
    expect([1, 2, 3].map((i) => waveType(i, 'iron'))).toEqual(['hear-tiles', 'hear-tiles', 'hear-type']);
    expect(waveType(1, 'diamond')).toBe('hear-type');
  });
});

describe('buildArenaWave', () => {
  it('4 distinct words of the wave type, deterministic from the rng', () => {
    for (const seed of SEEDS) {
      const w = buildArenaWave(POOL, 3, 'stone', rng(seed));
      expect(w.index).toBe(3);
      expect(w.items).toHaveLength(ARENA.wordsPerWave);
      expect(new Set(w.items.map((x) => x.itemId)).size).toBe(4);
      expect(w.items.every((x) => x.type === 'hear-tiles')).toBe(true);
      expect(buildArenaWave(POOL, 3, 'stone', rng(seed))).toEqual(w);
    }
  });

  it('only words (sentences are never in the arena)', () => {
    const w = buildArenaWave([...POOL.slice(0, 2), { kind: 'sentence', id: 's-1', text: 'א ב', focus: [], grade: 2, biome: 'meadow', tags: [], source: 'builtin' }], 1, 'stone', rng(1));
    expect(w.items.map((x) => x.itemId).sort()).toEqual(['w-x0', 'w-x1']);
  });

  it('each wave is 5% faster: factor 0.95^(wave − 1) at stone, two waves on at iron', () => {
    expect(buildArenaWave(POOL, 1, 'stone', rng(1)).limitFactor).toBe(1);
    expect(buildArenaWave(POOL, 2, 'stone', rng(1)).limitFactor).toBeCloseTo(0.95, 10);
    expect(buildArenaWave(POOL, 3, 'stone', rng(1)).limitFactor).toBeCloseTo(0.9025, 10);
    expect(buildArenaWave(POOL, 1, 'iron', rng(1)).limitFactor).toBeCloseTo(0.9025, 10);
  });

  it('the factor never drops below ARENA.minFactor', () => {
    expect(buildArenaWave(POOL, 80, 'diamond', rng(1)).limitFactor).toBe(ARENA.minFactor);
  });

  it('with levels: scramble and hear-tiles need level ≥ 3, hear-type level ≥ 5', () => {
    const level = (id: string) => Number(id.slice(3)) % 6; // w-x0..w-x11 → 0..5,0..5
    for (const seed of SEEDS) {
      for (const x of buildArenaWave(POOL, 1, 'stone', rng(seed), level).items) expect(level(x.itemId)).toBeGreaterThanOrEqual(3);
      for (const x of buildArenaWave(POOL, 5, 'stone', rng(seed), level).items) {
        if (x.type === 'hear-type') expect(level(x.itemId)).toBe(5);
        else { expect(x.type).toBe('hear-tiles'); expect(level(x.itemId)).toBeGreaterThanOrEqual(3); }
      }
    }
  });

  it('a hear-type wave short of level-5 words fills with hear-tiles, level-5 words first', () => {
    const level = (id: string) => (id === 'w-x0' ? 5 : 3);
    const w = buildArenaWave(POOL, 6, 'stone', rng(2), level);
    expect(w.items.filter((x) => x.type === 'hear-type').map((x) => x.itemId)).toEqual(['w-x0']);
    expect(w.items.filter((x) => x.type === 'hear-tiles')).toHaveLength(3);
  });

  it('a small pool gives a smaller wave, never a repeat inside the wave', () => {
    const w = buildArenaWave(POOL.slice(0, 2), 1, 'stone', rng(1));
    expect(w.items).toHaveLength(2);
    expect(buildArenaWave([], 1, 'stone', rng(1)).items).toEqual([]);
  });
});

describe('arenaLimitMs: the 5% faster limit keeps the comfort floor', () => {
  const ex = (type: ExerciseSpec['type']) => ({ type, itemId: 'w-x0' } as ExerciseSpec);

  it('factor × the child\'s own limit', () => {
    const s = state();
    expect(arenaLimitMs(s, ex('scramble'), 1)).toBe(timerLimit(s, ex('scramble')));
    expect(arenaLimitMs(s, ex('scramble'), 0.95)).toBe(Math.round(timerLimit(s, ex('scramble')) * 0.95));
  });

  it('never below the key\'s floor, at any wave', () => {
    const s = state();
    s.timers['hear-type'] = { factor: 1, ratios: [1, 1, 1, 1, 1], timeoutsInRow: 0 };
    for (let wave = 1; wave <= 40; wave++) {
      const f = buildArenaWave(POOL, wave, 'stone', rng(1)).limitFactor;
      expect(arenaLimitMs(s, ex('hear-type'), f)).toBeGreaterThanOrEqual(floorMs('hear-type'));
    }
    expect(arenaLimitMs(s, ex('hear-type'), 0.1)).toBe(floorMs('hear-type'));
  });
});

describe('arenaWordScore', () => {
  it('10 per word; ×2 after 3 in a row, ×3 after 6', () => {
    expect([0, 1, 2, 3, 5, 6, 10].map(arenaWordScore)).toEqual([10, 10, 10, 20, 20, 30, 30]);
  });
});
