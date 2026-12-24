import { describe, expect, it, vi } from 'vitest';
import {
  buildMathRound, downgradeAfterMiss, MATH_ROUND, planMathRound,
} from '../../../src/core/math-round';
import type { MathSlot } from '../../../src/core/math-round';
import { createRng } from '../../../src/core/rng';
import { MATH_LADDER, ROUND_SIZE } from '../../../src/core/types';
import type { MathExerciseRef, MathItemId, SaveState } from '../../../src/core/types';
import {
  atBiome, CAT, factIdsOf, FACT_ITEMS, inProgress, learned, levelIdsOf, LEVEL_ITEMS, mathState, prog, setProgress,
} from './math-c2-fixtures';
import { DAY, MIN, NOW } from './fixtures';

// expectedMs is C1's (timer) and openFactGroups C3's (math-progression). Until they land, fall back to
// the spec rules (see the fixture file); afterwards the real functions run.
vi.mock('../../../src/core/timer', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../src/core/timer')>();
  const fx = await import('./math-c2-fixtures');
  return {
    ...real,
    expectedMs: (ex: Parameters<typeof real.expectedMs>[0]) => {
      try { return real.expectedMs(ex); } catch (e) { if (fx.isPlaceholder(e)) return fx.specExpectedMs(ex); throw e; }
    },
  };
});
vi.mock('../../../src/core/math-progression', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../src/core/math-progression')>();
  const fx = await import('./math-c2-fixtures');
  return {
    ...real,
    openFactGroups: (s: Parameters<typeof real.openFactGroups>[0], c: Parameters<typeof real.openFactGroups>[1]) => {
      try { return real.openFactGroups(s, c); } catch (e) { if (fx.isPlaceholder(e)) return fx.specOpenFactGroups(s, c); throw e; }
    },
  };
});

const isFact = (id: string) => id.startsWith('f-');
const levelsOf = (slots: readonly MathSlot[]) => slots.filter((x) => !isFact(x.itemId));
const factsOf = (slots: readonly MathSlot[]) => slots.filter((x) => isFact(x.itemId));
const count = (slots: readonly MathSlot[], id: string) => slots.filter((x) => x.itemId === id).length;
const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);

/** Invariants every round must satisfy, whatever the state. */
function checkInvariants(s: SaveState, slots: readonly MathSlot[]): void {
  expect(slots.length).toBeLessThanOrEqual(ROUND_SIZE);
  const ids = new Set(CAT.items.map((i) => i.id));
  for (const x of slots) {
    expect(ids.has(x.itemId), x.itemId).toBe(true);
    expect(Number.isInteger(x.seed) && x.seed > 0).toBe(true);
  }
  // ≤ maxCopies per level item, each copy its own seed; facts unique
  for (const id of new Set(slots.map((x) => x.itemId))) {
    const copies = slots.filter((x) => x.itemId === id);
    expect(copies.length).toBeLessThanOrEqual(isFact(id) ? 1 : MATH_ROUND.maxCopies);
    expect(new Set(copies.map((c) => c.seed)).size).toBe(copies.length);
  }
  // only unlocked biomes
  for (const x of levelsOf(slots)) {
    const item = LEVEL_ITEMS.find((i) => i.id === x.itemId)!;
    expect(s.biomes.unlocked).toContain(item.biome);
  }
  // tonight's mobs are never in the round
  if (s.night.active) for (const m of s.night.mobs) expect(slots.map((x) => x.itemId)).not.toContain(m);
}

describe('buildMathRound: shape', () => {
  it('constants of gameplay §2', () => {
    expect(MATH_ROUND).toMatchObject({ maxDue: 2, maxNewLevels: 1, maxLevelsInProgress: 2, maxCopies: 3, currentBiomeShare: 0.7, maxFactsInProgress: 4 });
    expect(MATH_ROUND.factSlots.default).toBe(1);
    expect(MATH_ROUND.factSlots.valley).toBe(2);
  });

  it('a brand-new island: add.1 (3 copies, distinct seeds) plus facts from group A, 5 slots', () => {
    for (const seed of SEEDS) {
      const s = mathState();
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      checkInvariants(s, slots);
      expect(slots).toHaveLength(ROUND_SIZE);
      expect(count(slots, 'm-add.1')).toBe(MATH_ROUND.maxCopies);
      expect(levelsOf(slots).every((x) => x.itemId === 'm-add.1')).toBe(true);
      // the missing 4th level slot becomes an extra fact (round stays 5)
      expect(factsOf(slots)).toHaveLength(2);
      for (const f of factsOf(slots)) expect(FACT_ITEMS.find((i) => i.id === f.itemId)!.group).toBe('A');
    }
  });

  it('a normal quarry round: 4 level slots + 1 fact', () => {
    for (const seed of SEEDS) {
      const s = mathState();
      setProgress(s, ['m-add.1'], learned());
      setProgress(s, ['m-add.2'], inProgress(NOW, 1));
      setProgress(s, factIdsOf('A').slice(0, 3), inProgress());
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      checkInvariants(s, slots);
      expect(levelsOf(slots)).toHaveLength(4);
      expect(factsOf(slots)).toHaveLength(1);
    }
  });

  it('the valley: 3 level slots + 2 facts', () => {
    for (const seed of SEEDS) {
      const s = mathState();
      atBiome(s, 'valley');
      setProgress(s, [...levelIdsOf('quarry'), ...levelIdsOf('canyon')], learned());
      setProgress(s, ['m-add.6'], inProgress(NOW, 0));
      setProgress(s, ['m-sub.5'], inProgress(NOW, 1));
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      checkInvariants(s, slots);
      expect(levelsOf(slots)).toHaveLength(3);
      expect(factsOf(slots)).toHaveLength(2);
    }
  });

  it('deterministic for the same rng seed', () => {
    const s = mathState();
    setProgress(s, ['m-add.1'], learned());
    setProgress(s, ['m-add.2'], inProgress(NOW, 1));
    expect(buildMathRound(s, CAT, createRng(5), NOW)).toEqual(buildMathRound(s, CAT, createRng(5), NOW));
  });

  it('does not change the state', () => {
    const s = mathState();
    setProgress(s, ['m-add.1'], learned(NOW, { due: NOW - 1 }));
    const before = structuredClone(s);
    buildMathRound(s, CAT, createRng(1), NOW);
    planMathRound(s, CAT, buildMathRound(s, CAT, createRng(1), NOW), createRng(2));
    expect(s).toEqual(before);
  });
});

describe('buildMathRound: level slots', () => {
  it('due items first (most overdue first), at most 2 by the due rule', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const s = mathState();
      atBiome(s, 'canyon');
      setProgress(s, levelIdsOf('quarry'), learned());
      s.progress['m-add.3'] = learned(NOW, { due: NOW - 3 * DAY });
      s.progress['m-add.1'] = learned(NOW, { due: NOW - 2 * DAY });
      s.progress['m-add.2'] = learned(NOW, { due: NOW - 1 * DAY });
      s.progress['m-sub.1'] = inProgress(NOW, 1);
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      checkInvariants(s, slots);
      const lv = levelsOf(slots).map((x) => x.itemId);
      expect(lv.slice(0, 2)).toEqual(['m-add.3', 'm-add.1']);
      // the third due item is not pulled by the due rule (it may come back only as review, after in-progress)
      expect(lv).toContain('m-sub.1');
    }
  });

  it('at most 1 new level per round, and only after its predecessor (in the biome list) is learned', () => {
    for (const seed of SEEDS) {
      const s = mathState();
      setProgress(s, ['m-add.1'], learned());
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      const lv = new Set(levelsOf(slots).map((x) => x.itemId));
      expect(lv.has('m-add.2')).toBe(true);
      expect(lv.has('m-add.3')).toBe(false);
      expect(lv.has('m-add.4')).toBe(false);
    }
    // predecessor not learned → no new level
    for (const seed of SEEDS) {
      const s = mathState();
      setProgress(s, ['m-add.1'], inProgress(NOW, 1));
      const lv = new Set(levelsOf(buildMathRound(s, CAT, createRng(seed), NOW)).map((x) => x.itemId));
      expect([...lv]).toEqual(['m-add.1']);
    }
  });

  it('the first level of a new biome has no predecessor and opens at once', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const s = mathState();
      atBiome(s, 'canyon');
      setProgress(s, levelIdsOf('quarry'), learned());
      const lv = levelsOf(buildMathRound(s, CAT, createRng(seed), NOW)).map((x) => x.itemId);
      expect(lv).toContain('m-sub.1');
      expect(lv.filter((id) => !id.startsWith('m-add.')).every((id) => id === 'm-sub.1')).toBe(true);
    }
  });

  it('maxLevelsInProgress = 2: no new level while 2 level items are seen but not learned', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const s = mathState();
      atBiome(s, 'canyon');
      setProgress(s, levelIdsOf('quarry'), learned());
      // two quarry levels slipped back below "learned" (missed at solo)
      s.progress['m-add.3'] = inProgress(NOW, 1, { seen: 9 });
      s.progress['m-add.4'] = inProgress(NOW, 1, { seen: 9 });
      const lv = levelsOf(buildMathRound(s, CAT, createRng(seed), NOW)).map((x) => x.itemId);
      expect(lv).not.toContain('m-sub.1');
      expect(new Set(lv)).toEqual(new Set(['m-add.3', 'm-add.4']));
      // with only one in progress, sub.1 opens
      s.progress['m-add.4'] = learned();
      expect(levelsOf(buildMathRound(s, CAT, createRng(seed), NOW)).map((x) => x.itemId)).toContain('m-sub.1');
    }
  });

  it('new levels come only from the current biome', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const s = mathState();
      atBiome(s, 'canyon');
      // quarry fully learned except add.4 never seen (an old save could look like this)
      setProgress(s, levelIdsOf('quarry').slice(0, 3), learned());
      setProgress(s, ['m-sub.1'], inProgress(NOW, 1));
      const lv = levelsOf(buildMathRound(s, CAT, createRng(seed), NOW)).map((x) => x.itemId);
      expect(lv).not.toContain('m-add.4');
    }
  });

  it('≤ 3 copies of a level item, each with its own seed; copies fill a small pool', () => {
    for (const seed of SEEDS) {
      const s = mathState();
      setProgress(s, ['m-add.1'], learned());
      setProgress(s, ['m-add.2'], inProgress(NOW, 0));
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      checkInvariants(s, slots);
      expect(levelsOf(slots)).toHaveLength(4);
      expect(count(slots, 'm-add.2')).toBeGreaterThanOrEqual(1);
      expect(count(slots, 'm-add.2')).toBeLessThanOrEqual(3);
    }
  });

  it('in-progress fill prefers the current biome (about 70%) and the weaker item', () => {
    let current = 0;
    let other = 0;
    let weak = 0;
    let strong = 0;
    for (let seed = 1; seed <= 2_000; seed++) {
      const s = mathState();
      atBiome(s, 'canyon');
      setProgress(s, levelIdsOf('quarry'), learned());
      s.progress['m-add.4'] = inProgress(NOW, 1, { seen: 9 }); // a slipped quarry level
      s.progress['m-sub.1'] = inProgress(NOW, 0);
      const lv = levelsOf(buildMathRound(s, CAT, createRng(seed), NOW));
      for (const x of lv) {
        if (x.itemId === 'm-sub.1') current += 1;
        if (x.itemId === 'm-add.4') other += 1;
      }
      const s2 = mathState();
      setProgress(s2, ['m-add.1'], learned());
      s2.progress['m-add.1'] = inProgress(NOW, 1, { seen: 9 });
      s2.progress['m-add.2'] = inProgress(NOW, 0);
      const first = buildMathRound(s2, CAT, createRng(seed), NOW)[0]!;
      if (first.itemId === 'm-add.2') weak += 1;
      if (first.itemId === 'm-add.1') strong += 1;
    }
    expect(current).toBeGreaterThan(other);
    expect(weak).toBeGreaterThan(strong);
  });

  it('review keeps old levels alive when the current biome is all learned (boss not yet fought)', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const s = mathState();
      setProgress(s, levelIdsOf('quarry'), learned());
      s.progress['m-add.2'] = learned(NOW, { lastSeen: NOW - 5 * DAY });
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      checkInvariants(s, slots);
      const lv = levelsOf(slots).map((x) => x.itemId);
      expect(lv).toHaveLength(4);
      expect(new Set(lv)).toEqual(new Set(levelIdsOf('quarry')));
      // least recently seen first among the review
      expect(lv[0]).toBe('m-add.2');
    }
  });

  it("tonight's mobs are left out (level items and facts)", () => {
    for (const seed of SEEDS) {
      const s = mathState();
      setProgress(s, ['m-add.1'], learned());
      setProgress(s, ['m-add.2'], inProgress(NOW, 1));
      setProgress(s, ['f-2x2', 'f-2x3'], inProgress());
      s.night = { active: true, mobs: ['m-add.2', 'f-2x2'], lastNightDay: '2026-12-13', pendingMisses: [], fast: [] };
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      checkInvariants(s, slots);
      expect(slots.map((x) => x.itemId)).not.toContain('m-add.2');
      expect(slots.map((x) => x.itemId)).not.toContain('f-2x2');
    }
  });

  it('mobs of an inactive night do not block anything', () => {
    const s = mathState();
    s.night = { active: false, mobs: ['m-add.1'], lastNightDay: null, pendingMisses: [], fast: [] };
    expect(levelsOf(buildMathRound(s, CAT, createRng(1), NOW)).map((x) => x.itemId)).toContain('m-add.1');
  });

  it('a state with every math item a mob still returns a valid (possibly short) round', () => {
    const s = mathState();
    s.night = { active: true, mobs: CAT.items.map((i) => i.id), lastNightDay: '2026-12-13', pendingMisses: [], fast: [] };
    const slots = buildMathRound(s, CAT, createRng(1), NOW);
    expect(slots).toEqual([]);
  });

  it('an empty catalog gives an empty round', () => {
    expect(buildMathRound(mathState(), { items: [], biomes: [] }, createRng(1), NOW)).toEqual([]);
  });
});

describe('buildMathRound: fact slots', () => {
  it('a due fact first', () => {
    for (const seed of SEEDS) {
      const s = mathState();
      setProgress(s, ['m-add.1'], learned());
      setProgress(s, factIdsOf('A').slice(0, 4), inProgress());
      s.progress['f-5x7'] = learned(NOW, { due: NOW - DAY });
      const f = factsOf(buildMathRound(s, CAT, createRng(seed), NOW));
      expect(f[0]!.itemId).toBe('f-5x7');
    }
  });

  it("new facts come from the current biome's open group first (canyon: B before the rest of A)", () => {
    for (const seed of SEEDS) {
      const s = mathState();
      atBiome(s, 'canyon'); // B is open now too
      setProgress(s, levelIdsOf('quarry'), learned());
      const f = factsOf(buildMathRound(s, CAT, createRng(seed), NOW));
      for (const x of f) expect(FACT_ITEMS.find((i) => i.id === x.itemId)!.group).toBe('B');
    }
  });

  it('once group A is all seen, new facts come from B (when open), never from a closed group', () => {
    const s = mathState();
    setProgress(s, factIdsOf('A'), learned());
    const groups = new Set<string>();
    for (const seed of SEEDS) {
      for (const x of factsOf(buildMathRound(s, CAT, createRng(seed), NOW))) groups.add(FACT_ITEMS.find((i) => i.id === x.itemId)!.group);
    }
    // 100% of A learned → B opens by the 70% rule; C stays closed (A∪B < 70%)
    expect(groups.has('B')).toBe(true);
    expect(groups.has('C')).toBe(false);
  });

  it('a working set of at most 4 facts in progress: no new fact while 4 are in progress', () => {
    for (const seed of SEEDS) {
      const s = mathState();
      setProgress(s, ['m-add.1'], learned());
      const ip = factIdsOf('A').slice(0, MATH_ROUND.maxFactsInProgress);
      setProgress(s, ip, inProgress());
      const f = factsOf(buildMathRound(s, CAT, createRng(seed), NOW));
      expect(f).toHaveLength(1);
      expect(ip).toContain(f[0]!.itemId);
    }
  });

  it('below the working-set size, new facts keep coming (the set builds up)', () => {
    let fresh = 0;
    for (const seed of SEEDS) {
      const s = mathState();
      setProgress(s, ['m-add.1'], learned());
      setProgress(s, ['f-2x2'], inProgress());
      const f = factsOf(buildMathRound(s, CAT, createRng(seed), NOW))[0]!;
      if (f.itemId !== 'f-2x2') fresh += 1;
    }
    expect(fresh).toBeGreaterThan(0);
    expect(fresh).toBeLessThan(SEEDS.length);
  });

  it('in-progress facts are weighted to the lowest level', () => {
    let low = 0;
    let high = 0;
    for (let seed = 1; seed <= 2_000; seed++) {
      const s = mathState();
      setProgress(s, ['m-add.1'], learned());
      const ids: string[] = factIdsOf('A').slice(0, 4);
      setProgress(s, ids.slice(0, 2), inProgress(NOW, 0));
      setProgress(s, ids.slice(2), inProgress(NOW, 1));
      const f = factsOf(buildMathRound(s, CAT, createRng(seed), NOW))[0]!;
      if (ids.slice(0, 2).includes(f.itemId)) low += 1; else high += 1;
    }
    expect(low).toBeGreaterThan(high);
  });

  it('when every open fact is learned and nothing is due, the least recently seen learned fact', () => {
    const s = mathState();
    setProgress(s, ['m-add.1'], learned());
    // all facts learned (so no new and no in-progress), none due
    for (const f of FACT_ITEMS) s.progress[f.id] = learned(NOW, { lastSeen: NOW - MIN });
    s.progress['f-4x7'] = learned(NOW, { lastSeen: NOW - 9 * DAY });
    const f = factsOf(buildMathRound(s, CAT, createRng(1), NOW));
    expect(f[0]!.itemId).toBe('f-4x7');
  });

  it('facts are unique per round (valley, 2 fact slots, over many seeds)', () => {
    for (const seed of SEEDS) {
      const s = mathState();
      atBiome(s, 'valley');
      setProgress(s, [...levelIdsOf('quarry'), ...levelIdsOf('canyon')], learned());
      const f = factsOf(buildMathRound(s, CAT, createRng(seed), NOW)).map((x) => x.itemId);
      expect(new Set(f).size).toBe(f.length);
    }
  });

  it('facts are never added on top of a full round of 5', () => {
    for (const seed of SEEDS) {
      const s = mathState();
      atBiome(s, 'towers');
      setProgress(s, [...levelIdsOf('quarry'), ...levelIdsOf('canyon'), ...levelIdsOf('valley')], learned());
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      expect(slots).toHaveLength(ROUND_SIZE);
      expect(factsOf(slots)).toHaveLength(1);
    }
  });
});

describe('planMathRound: steps and order', () => {
  function round(s: SaveState, seed: number): MathExerciseRef[] {
    return planMathRound(s, CAT, buildMathRound(s, CAT, createRng(seed), NOW), createRng(seed + 1000));
  }

  it('each slot becomes a ref at the item step with the slot seed', () => {
    const s = mathState();
    setProgress(s, ['m-add.1'], learned());
    setProgress(s, ['m-add.2'], inProgress(NOW, 1));
    setProgress(s, ['f-2x2'], inProgress(NOW, 1));
    const slots = buildMathRound(s, CAT, createRng(3), NOW);
    const refs = planMathRound(s, CAT, slots, createRng(4));
    expect(refs).toHaveLength(slots.length);
    expect(refs.map((r) => `${r.itemId}:${r.seed}`).sort()).toEqual(slots.map((x) => `${x.itemId}:${x.seed}`).sort());
    for (const r of refs) {
      const p = s.progress[r.itemId];
      if (r.itemId === 'm-add.1') expect(r.step).toBe('solo');
      if (r.itemId === 'm-add.2') expect(r.step).toBe('plain');
      if (r.itemId.startsWith('f-')) expect(r.step).toBe(p ? ['fact-choose', 'fact-type', 'fact-missing'][p.level] : 'fact-choose');
      expect(r.variant).toBeUndefined();
    }
  });

  it('the single fact sits in slot 3 of 5', () => {
    for (const seed of SEEDS) {
      const s = mathState();
      setProgress(s, ['m-add.1'], learned());
      setProgress(s, ['m-add.2'], inProgress(NOW, 0));
      const refs = round(s, seed);
      expect(refs).toHaveLength(5);
      expect(refs.map((r) => r.itemId.startsWith('f-'))).toEqual([false, false, true, false, false]);
    }
  });

  it('two facts (valley, or a new island) go to slots 2 and 4', () => {
    for (const seed of SEEDS) {
      const s = mathState();
      atBiome(s, 'valley');
      setProgress(s, [...levelIdsOf('quarry'), ...levelIdsOf('canyon')], learned());
      setProgress(s, ['m-add.6'], inProgress(NOW, 0));
      expect(round(s, seed).map((r) => r.itemId.startsWith('f-'))).toEqual([false, true, false, true, false]);
      expect(round(mathState(), seed).map((r) => r.itemId.startsWith('f-'))).toEqual([false, true, false, true, false]);
    }
  });

  it('easiest first: by the level position in its skill list, then by step', () => {
    for (const seed of SEEDS) {
      const s = mathState();
      atBiome(s, 'canyon');
      setProgress(s, levelIdsOf('quarry'), learned());
      s.progress['m-add.4'] = learned(NOW, { due: NOW - DAY }); // order 3, solo
      s.progress['m-sub.1'] = inProgress(NOW, 0);              // order 0, guided
      const refs = round(s, seed).filter((r) => !r.itemId.startsWith('f-'));
      expect(refs[0]!.itemId).toBe('m-sub.1');
    }
    // same position: the easier step goes first
    const s = mathState();
    const slots: MathSlot[] = [
      { itemId: 'm-add.2', seed: 1 }, { itemId: 'm-sub.2', seed: 2 }, { itemId: 'f-2x2', seed: 3 },
    ];
    s.progress['m-add.2'] = learned();
    s.progress['m-sub.2'] = inProgress(NOW, 0);
    const refs = planMathRound(s, CAT, slots, createRng(1));
    expect(refs.map((r) => r.itemId)).toEqual(['m-sub.2', 'f-2x2', 'm-add.2']);
  });

  it('never the same level item twice in a row when another is left', () => {
    const s = mathState();
    s.progress['m-add.1'] = inProgress(NOW, 0);
    s.progress['m-add.2'] = inProgress(NOW, 0);
    const slots: MathSlot[] = [
      { itemId: 'm-add.1', seed: 1 }, { itemId: 'm-add.1', seed: 2 }, { itemId: 'm-add.2', seed: 3 },
      { itemId: 'm-add.2', seed: 4 }, { itemId: 'f-2x2', seed: 5 },
    ];
    for (let seed = 1; seed <= 50; seed++) {
      const ids = planMathRound(s, CAT, slots, createRng(seed)).map((r) => r.itemId);
      for (let i = 1; i < ids.length; i++) expect(ids[i]).not.toBe(ids[i - 1]);
      expect(ids[0]).toBe('m-add.1'); // the easiest still starts
    }
  });

  it('property: over many states, no avoidable back-to-back repeat and the fact positions hold', () => {
    const rng = createRng(77);
    for (let run = 0; run < 400; run++) {
      const s = mathState();
      const biome = rng.pick(['quarry', 'canyon', 'valley', 'towers', 'wells'] as const);
      atBiome(s, biome);
      for (const it of LEVEL_ITEMS) {
        if (!s.biomes.unlocked.includes(it.biome)) continue;
        const r = rng.next();
        if (r < 0.4) s.progress[it.id] = learned(NOW, { due: rng.next() < 0.3 ? NOW - rng.int(1, 5) * DAY : NOW + DAY });
        else if (r < 0.7) s.progress[it.id] = inProgress(NOW, rng.int(0, 1));
      }
      for (const f of FACT_ITEMS) {
        const r = rng.next();
        if (r < 0.3) s.progress[f.id] = learned(NOW, { due: rng.next() < 0.3 ? NOW - DAY : NOW + DAY });
        else if (r < 0.4) s.progress[f.id] = inProgress(NOW, rng.int(0, 1));
      }
      const slots = buildMathRound(s, CAT, createRng(run + 1), NOW);
      checkInvariants(s, slots);
      const refs = planMathRound(s, CAT, slots, createRng(run + 2));
      expect(refs).toHaveLength(slots.length);
      const ids = refs.map((r) => r.itemId);
      for (let i = 1; i < ids.length; i++) {
        if (ids[i] !== ids[i - 1]) continue;
        // a repeat is allowed only when nothing else was left from here on
        expect(new Set(ids.slice(i)).size, ids.join(',')).toBe(1);
      }
      for (const r of refs) {
        const ladder = r.itemId.startsWith('f-') ? ['fact-choose', 'fact-type', 'fact-missing'] : MATH_LADDER;
        expect(ladder).toContain(r.step);
      }
    }
  });

  it('unknown ids are skipped', () => {
    const s = mathState();
    const slots = [{ itemId: 'm-add.99' as MathItemId, seed: 1 }, { itemId: 'm-add.1' as MathItemId, seed: 2 }];
    expect(planMathRound(s, CAT, slots, createRng(1)).map((r) => r.itemId)).toEqual(['m-add.1']);
    expect(planMathRound(s, CAT, [], createRng(1))).toEqual([]);
  });
});

describe('downgradeAfterMiss: a gentle second chance', () => {
  const refs: MathExerciseRef[] = [
    { itemId: 'm-add.2', step: 'plain', seed: 1 },
    { itemId: 'm-add.3', step: 'solo', seed: 2 },
    { itemId: 'f-2x5', step: 'fact-type', seed: 3 },
    { itemId: 'm-add.2', step: 'plain', seed: 4 },
    { itemId: 'm-add.2', step: 'solo', seed: 5 },
  ];

  it('later copies of the missed level item drop to guided; earlier ones and other items are untouched', () => {
    const out = downgradeAfterMiss(refs, 0);
    expect(out.map((r) => r.step)).toEqual(['plain', 'solo', 'fact-type', 'guided', 'guided']);
    expect(out.map((r) => r.seed)).toEqual([1, 2, 3, 4, 5]);
    expect(refs[3]!.step).toBe('plain'); // pure
    expect(downgradeAfterMiss(refs, 3).map((r) => r.step)).toEqual(['plain', 'solo', 'fact-type', 'plain', 'guided']);
  });

  it('never stretches up; facts, recovery refs and bad indexes are left alone', () => {
    const g: MathExerciseRef[] = [{ itemId: 'm-add.1', step: 'guided', seed: 1 }, { itemId: 'm-add.1', step: 'guided', seed: 2 }];
    expect(downgradeAfterMiss(g, 0)).toEqual(g);
    expect(downgradeAfterMiss(refs, 2)).toEqual(refs);
    expect(downgradeAfterMiss(refs, -1)).toEqual(refs);
    expect(downgradeAfterMiss(refs, 9)).toEqual(refs);
    const rec: MathExerciseRef[] = [{ itemId: 'm-add.2', step: 'plain', seed: 1 }, { itemId: 'm-add.2', step: 'solo', seed: 2, variant: 'recovery' }];
    expect(downgradeAfterMiss(rec, 0)[1]!.step).toBe('solo');
  });
});

describe('pacing smoke: a child who always answers right reaches every quarry level in a few rounds', () => {
  it('rounds keep introducing the next level as the previous one is learned', async () => {
    const { recordMathExercise } = await import('../../../src/core/math-outcome');
    const s = mathState();
    let now = NOW;
    const seen = new Set<string>();
    for (let r = 0; r < 12; r++) {
      now += 3 * MIN;
      const refs = planMathRound(s, CAT, buildMathRound(s, CAT, createRng(r + 1), now), createRng(r + 99));
      for (const ref of refs) {
        seen.add(ref.itemId);
        const spec = ref.itemId.startsWith('f-')
          ? { game: 'fact' as const, itemId: ref.itemId, step: ref.step, seed: ref.seed, timerKey: 'fact' as const, a: 2, b: 2, form: 'choose' as const, product: 4, answer: 4 }
          : { game: 'column' as const, itemId: ref.itemId, step: ref.step, seed: ref.seed, timerKey: 'vertical-add' as const, op: '+' as const, operands: [1, 2] as [number, number], answer: 3, cols: [], leadingOptional: 0, digitsWritten: 2, regroupings: 0 };
        recordMathExercise(s, { spec, correct: true, timeMs: 60_000, timedOut: false, wrongEntries: 0, revealed: false, helpUsed: false, replayed: false }, now, { context: 'mining' });
      }
    }
    for (const id of levelIdsOf('quarry')) {
      expect(seen.has(id), id).toBe(true);
      expect(s.progress[id]!.level, id).toBeGreaterThanOrEqual(2);
    }
  });
});
