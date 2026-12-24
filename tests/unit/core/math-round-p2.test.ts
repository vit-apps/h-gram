/**
 * Math rounds, phase 2 (task C-ROUND; math-phase2-gameplay §1.6, §3.4; pedagogy "sign attention").
 * - the village round is 3 level slots + 1 fact (a word problem takes 1–3 minutes);
 * - at solo, a column round from ≥ add.5 / sub.5 mixes + and − (and their order is random);
 * - the fact slot prefers the closest unfinished table row (closestRowFacts) as a tie-break, never instead of a due fact.
 * Inline phase-2 catalog (core tests never import src/math). closestRowFacts is mocked (C-TABLE builds it in parallel).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildMathRound, MATH_ROUND, mathRoundSize, planMathRound } from '../../../src/core/math-round';
import { GOAL } from '../../../src/core/goals';
import type { MathSlot } from '../../../src/core/math-round';
import { createRng } from '../../../src/core/rng';
import { ROUND_SIZE } from '../../../src/core/types';
import type {
  FactGroup, FactItemId, MathBiomeDef, MathBiomeId, MathCatalog, MathFactItem, MathItemId, MathLevelId, MathLevelItem,
  MathSkill, SaveState,
} from '../../../src/core/types';
import { inProgress, learned, mathState, prog } from './math-c2-fixtures';
import { DAY, MIN, NOW } from './fixtures';

const row = vi.hoisted(() => ({ facts: [] as string[], missing: 2, calls: 0 }));
vi.mock('../../../src/core/fact-table', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../src/core/fact-table')>();
  return {
    ...real,
    closestRowFacts: () => { row.calls += 1; return [...row.facts]; },
    closestRow: () => { row.calls += 1; return row.facts.length > 0 ? { row: 5, missing: row.missing } : null; },
  };
});
// openFactGroups (C3) may still be a stub in a parallel wave: fall back to the spec rule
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

beforeEach(() => { row.facts = []; row.missing = 2; row.calls = 0; });

// ───────────── an inline phase-2 catalog ─────────────
const LEVELS: Partial<Record<MathBiomeId, MathLevelId[]>> = {
  quarry: ['add.1', 'add.2', 'add.3', 'add.4'],
  canyon: ['sub.1', 'sub.2', 'sub.3', 'add.5', 'sub.4'],
  valley: ['add.6', 'sub.5', 'sub.6', 'add.7', 'sub.7', 'add.8', 'sub.8'],
  towers: ['mul.1', 'mul.2'],
  village: ['ops.1', 'word.1', 'ops.2', 'word.2', 'ops.3', 'word.3'],
};
const ORDER: MathBiomeId[] = ['quarry', 'canyon', 'valley', 'towers', 'village'];
const BIOMES: MathBiomeDef[] = ORDER.map((id, order) => ({
  id, order, unlocks: [], levels: LEVELS[id] ?? [], blocks: ['number-stone'], rewardSkin: 'digit-miner',
  ...(order < 3 ? { factGroup: (['A', 'B', 'C'] as FactGroup[])[order] } : {}),
}) as MathBiomeDef);
const LEVEL_ITEMS: MathLevelItem[] = ORDER.flatMap((b) => (LEVELS[b] ?? []).map((level) => {
  const [skill, n] = level.split('.') as [MathSkill, string];
  return { kind: 'math-level' as const, id: `m-${level}` as const, skill, level, biome: b, order: Number(n) - 1 };
}));
const groupOf = (a: number, b: number): FactGroup =>
  [a, b].some((x) => x === 10 || x === 2 || x === 5) ? 'A' : [a, b].some((x) => x === 3 || x === 4) ? 'B' : 'C';
const FACTS: MathFactItem[] = [];
for (let a = 2; a <= 9; a++) for (let b = a; b <= 9; b++) FACTS.push({ kind: 'math-fact', id: `f-${a}x${b}`, a, b, group: groupOf(a, b) });
for (let b = 2; b <= 10; b++) FACTS.push({ kind: 'math-fact', id: `f-10x${b}`, a: 10, b, group: 'A' });
const CAT: MathCatalog = { items: [...LEVEL_ITEMS, ...FACTS], biomes: BIOMES };

const ids = (b: MathBiomeId) => (LEVELS[b] ?? []).map((l) => `m-${l}` as MathItemId);
const factsIn = (g: FactGroup) => FACTS.filter((f) => f.group === g).map((f) => f.id);
const isFact = (id: string) => id.startsWith('f-');
const levelsOf = (slots: readonly MathSlot[]) => slots.filter((x) => !isFact(x.itemId));
const factsOf = (slots: readonly MathSlot[]) => slots.filter((x) => isFact(x.itemId));
const count = (slots: readonly MathSlot[], id: string) => slots.filter((x) => x.itemId === id).length;
const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);
const signOf = (id: string): 'add' | 'sub' | null => {
  const m = /^m-(add|sub)\.(\d+)$/.exec(id);
  return m && Number(m[2]) >= 5 ? (m[1] as 'add' | 'sub') : null;
};

/** The math island at `biome`, every earlier biome unlocked and beaten, and their levels learned (not due). */
function at(biome: MathBiomeId): SaveState {
  const s = mathState();
  const before = ORDER.slice(0, ORDER.indexOf(biome));
  s.biomes.unlocked = [...before, biome];
  s.biomes.bossesBeaten = [...before];
  s.biomes.current = biome;
  for (const b of before) for (const id of ids(b)) s.progress[id] = learned();
  return s;
}
const set = (s: SaveState, list: readonly string[], p: ReturnType<typeof prog>) => { for (const id of list) s.progress[id] = { ...p }; };
const withTable = (s: SaveState) => { s.table.foundationGiven = true; return s; };

describe('round size per biome (gameplay §3.4)', () => {
  it('village 3 + 1 = 4; valley 3 + 2; every other biome 4 + 1', () => {
    expect(MATH_ROUND.roundSize.default).toBe(ROUND_SIZE);
    expect(MATH_ROUND.roundSize.village).toBe(4);
    expect(MATH_ROUND.factSlots.village).toBe(1);
    expect(mathRoundSize('village')).toBe(4);
    expect(mathRoundSize('valley')).toBe(5);
    expect(mathRoundSize('quarry')).toBe(5);
    expect(mathRoundSize('farm')).toBe(5);
  });

  it('a village round: 3 level slots + 1 fact', () => {
    for (const seed of SEEDS) {
      const s = at('village');
      set(s, ['m-ops.1', 'm-word.1'], inProgress(NOW, 1));
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      expect(slots).toHaveLength(4);
      expect(levelsOf(slots)).toHaveLength(3);
      expect(factsOf(slots)).toHaveLength(1);
    }
  });

  it('a brand-new village: ops.1 fills the level slots (≤ 3 copies), still 4 slots', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const s = at('village');
      for (const id of [...ids('quarry'), ...ids('canyon'), ...ids('valley'), ...ids('towers')]) delete s.progress[id];
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      expect(slots).toHaveLength(4);
      expect(count(slots, 'm-ops.1')).toBe(3);
    }
  });

  it('unfilled village level slots become facts, the round stays at 4', () => {
    const s = at('village');
    // no level available at all (every level is tonight's mob): 4 facts
    s.night = { active: true, mobs: LEVEL_ITEMS.map((i) => i.id), lastNightDay: '2026-12-13', pendingMisses: [], fast: [] };
    const slots = buildMathRound(s, CAT, createRng(1), NOW);
    expect(slots).toHaveLength(4);
    expect(factsOf(slots)).toHaveLength(4);
  });

  it('the village fact sits in slot 3 of 4; the valley keeps 2 + 4 of 5 and other biomes 3 of 5', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const v = at('village');
      set(v, ['m-ops.1', 'm-word.1'], inProgress(NOW, 1));
      const refs = planMathRound(v, CAT, buildMathRound(v, CAT, createRng(seed), NOW), createRng(seed + 1));
      expect(refs.map((r) => isFact(r.itemId))).toEqual([false, false, true, false]);
      const t = at('towers');
      set(t, ['m-mul.1'], inProgress(NOW, 1));
      const tr = planMathRound(t, CAT, buildMathRound(t, CAT, createRng(seed), NOW), createRng(seed + 1));
      expect(tr.map((r) => isFact(r.itemId))).toEqual([false, false, true, false, false]);
    }
  });
});

describe('sign attention: at solo, a column round from ≥ add.5 / sub.5 mixes + and −', () => {
  /** valley: add.6 learned and overdue (solo), add.7 the only level in progress (it would fill 3 slots), sub.5/sub.6 learned. */
  function addOnly(): SaveState {
    const s = at('valley');
    s.progress['m-add.6'] = learned(NOW, { due: NOW - DAY });
    s.progress['m-sub.5'] = learned(NOW, { lastSeen: NOW - 3 * DAY });
    s.progress['m-sub.6'] = learned(NOW, { lastSeen: NOW - 2 * DAY });
    s.progress['m-add.7'] = inProgress(NOW, 1);
    return s;
  }

  it('an add-only solo round gets a − item (≥ sub.5) instead of a repeated copy', () => {
    for (const seed of SEEDS) {
      const s = addOnly();
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      const levels = levelsOf(slots);
      expect(levels).toHaveLength(3);
      const subs = levels.filter((x) => signOf(x.itemId) === 'sub');
      expect(subs).toHaveLength(1);
      // the least recently seen − item at solo
      expect(subs[0]!.itemId).toBe('m-sub.5');
      // the due item is kept, a copy of the repeated item made room
      expect(count(slots, 'm-add.6')).toBe(1);
      expect(count(slots, 'm-add.7')).toBe(1);
    }
  });

  it('a sub-only solo round gets a + item (≥ add.5)', () => {
    for (const seed of SEEDS) {
      const s = at('valley');
      s.progress['m-sub.5'] = learned(NOW, { due: NOW - DAY });
      s.progress['m-add.6'] = learned(NOW);
      s.progress['m-sub.6'] = inProgress(NOW, 1);
      // add.5 (canyon) is learned too; add.6 is seen less recently
      s.progress['m-add.5'] = learned(NOW, { lastSeen: NOW - MIN });
      s.progress['m-add.6'] = learned(NOW, { lastSeen: NOW - 5 * DAY });
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      const adds = levelsOf(slots).filter((x) => signOf(x.itemId) === 'add');
      expect(adds.length).toBeGreaterThanOrEqual(1);
      expect(count(slots, 'm-sub.5')).toBe(1);
    }
  });

  it('no mix below solo: the same round at plain stays as the phase-1 rules build it', () => {
    for (const seed of SEEDS) {
      const s = addOnly();
      s.progress['m-add.6'] = inProgress(NOW, 1, { due: NOW - DAY }); // due, but plain
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      expect(levelsOf(slots).some((x) => signOf(x.itemId) === 'sub')).toBe(false);
    }
  });

  it('no mix below add.5 / sub.5 (canyon add.4 at solo with sub.1–3 learned)', () => {
    for (const seed of SEEDS) {
      const s = at('canyon');
      s.progress['m-add.4'] = learned(NOW, { due: NOW - DAY });
      s.progress['m-sub.1'] = inProgress(NOW, 1);
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      expect(levelsOf(slots).filter((x) => x.itemId === 'm-sub.1').length).toBeGreaterThanOrEqual(1);
      expect(levelsOf(slots).every((x) => signOf(x.itemId) === null)).toBe(true);
    }
  });

  it('never introduces an unseen level, never a mob, and never displaces a due item', () => {
    for (const seed of SEEDS) {
      const s = addOnly();
      delete s.progress['m-sub.5'];
      delete s.progress['m-sub.6'];
      s.progress['m-add.8'] = inProgress(NOW, 0); // 2 levels in progress: no new level by the normal rule either
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      expect(levelsOf(slots).some((x) => signOf(x.itemId) === 'sub')).toBe(false);

      const m = addOnly();
      m.night = { active: true, mobs: ['m-sub.5', 'm-sub.6'], lastNightDay: '2026-12-13', pendingMisses: [], fast: [] };
      expect(levelsOf(buildMathRound(m, CAT, createRng(seed), NOW)).some((x) => signOf(x.itemId) === 'sub')).toBe(false);

      // two due + items (the due cap) and one in progress that appears once: no repeat or review slot to take
      const d = addOnly();
      d.progress['m-add.7'] = learned(NOW, { due: NOW - 2 * DAY });
      d.progress['m-sub.7'] = learned(NOW);
      d.progress['m-add.8'] = inProgress(NOW, 1);
      const ds = buildMathRound(d, CAT, createRng(seed), NOW);
      expect(levelsOf(ds).map((x) => x.itemId).sort()).toEqual(['m-add.6', 'm-add.7', 'm-add.8']);
    }
  });

  it('already mixed: nothing changes (no second swap)', () => {
    for (const seed of SEEDS) {
      const s = addOnly();
      s.progress['m-sub.7'] = inProgress(NOW, 1, { due: NOW - DAY });
      const slots = buildMathRound(s, CAT, createRng(seed), NOW);
      expect(count(slots, 'm-sub.7')).toBeGreaterThanOrEqual(1);
      expect(count(slots, 'm-sub.5') + count(slots, 'm-sub.6')).toBe(0);
    }
  });

  it('valley rounds keep 3 level + 2 fact slots and the phase-1 invariants with the mix', () => {
    const rng = createRng(99);
    for (let run = 0; run < 300; run++) {
      const s = at('valley');
      for (const id of ids('valley')) {
        const r = rng.next();
        if (r < 0.5) s.progress[id] = learned(NOW, { due: rng.next() < 0.4 ? NOW - rng.int(1, 4) * DAY : NOW + DAY, lastSeen: NOW - rng.int(1, 9) * DAY });
        else if (r < 0.8) s.progress[id] = inProgress(NOW, rng.int(0, 1));
      }
      const slots = buildMathRound(s, CAT, createRng(run + 1), NOW);
      expect(slots.length).toBeLessThanOrEqual(5);
      for (const id of new Set(slots.map((x) => x.itemId))) {
        expect(count(slots, id)).toBeLessThanOrEqual(isFact(id) ? 1 : MATH_ROUND.maxCopies);
      }
      expect(new Set(slots.map((x) => x.seed)).size).toBe(slots.length);
      // the two most overdue level items are always kept
      const due = LEVEL_ITEMS.filter((i) => (s.progress[i.id]?.due ?? Infinity) <= NOW && (s.progress[i.id]?.seen ?? 0) > 0)
        .sort((a, b) => s.progress[a.id]!.due - s.progress[b.id]!.due).slice(0, MATH_ROUND.maxDue);
      for (const i of due) expect(count(slots, i.id), i.id).toBeGreaterThanOrEqual(1);
      // a round with a solo sign item and a free repeat slot holds both signs when the other sign was seen
      const lv = levelsOf(slots);
      const solo = lv.some((x) => signOf(x.itemId) && (s.progress[x.itemId]?.level ?? 0) >= 2);
      const signs = new Set(lv.map((x) => signOf(x.itemId)).filter(Boolean));
      const repeats = lv.length - new Set(lv.map((x) => x.itemId)).size;
      const otherSeen = (sg: string) => LEVEL_ITEMS.some((i) => signOf(i.id) === sg && (s.progress[i.id]?.seen ?? 0) > 0);
      if (solo && signs.size === 1 && repeats > 0) {
        const sg = [...signs][0] === 'add' ? 'sub' : 'add';
        expect(otherSeen(sg), JSON.stringify(lv)).toBe(false);
      }
    }
  });
});

describe('sign attention: the order of a mixed solo round is random', () => {
  const s = () => {
    const x = at('valley');
    x.progress['m-add.7'] = learned();
    x.progress['m-sub.6'] = learned();
    x.progress['m-sub.5'] = inProgress(NOW, 1);
    return x;
  };
  // phase-1 order would always be sub.5 (order 4, plain), sub.6 (order 5), add.7 (order 6)
  const slots: MathSlot[] = [
    { itemId: 'm-add.7', seed: 1 }, { itemId: 'm-sub.6', seed: 2 }, { itemId: 'f-2x2', seed: 3 }, { itemId: 'm-sub.5', seed: 4 },
  ];

  it('solo + and − items come in either order; an easier plain item still goes first', () => {
    const firsts = new Set<string>();
    for (const seed of SEEDS) {
      const refs = planMathRound(s(), CAT, slots, createRng(seed)).filter((r) => !isFact(r.itemId));
      expect(refs[0]!.itemId).toBe('m-sub.5'); // plain, order 4: the easiest
      firsts.add(refs[1]!.itemId);
    }
    expect(firsts).toEqual(new Set(['m-add.7', 'm-sub.6']));
  });

  it('without a mix (only + at solo) the phase-1 easiest-first order holds', () => {
    const x = at('valley');
    x.progress['m-add.6'] = learned();
    x.progress['m-add.7'] = learned();
    const only: MathSlot[] = [{ itemId: 'm-add.7', seed: 1 }, { itemId: 'm-add.6', seed: 2 }, { itemId: 'f-2x2', seed: 3 }];
    for (const seed of SEEDS.slice(0, 50)) {
      expect(planMathRound(x, CAT, only, createRng(seed)).map((r) => r.itemId)).toEqual(['m-add.6', 'f-2x2', 'm-add.7']);
    }
  });
});

describe('the fact slot prefers the closest table row (a tie-break, never instead of a due fact)', () => {
  const ROW5 = ['f-5x5', 'f-5x6', 'f-5x7', 'f-5x8', 'f-5x9', 'f-10x5'] as FactItemId[];
  /** quarry, add.1 learned, add.2 in progress: 4 level slots + 1 fact. */
  function quarry(): SaveState {
    const s = withTable(mathState());
    s.progress['m-add.1'] = learned();
    s.progress['m-add.2'] = inProgress(NOW, 0);
    return s;
  }
  const theFact = (s: SaveState, seed: number) => factsOf(buildMathRound(s, CAT, createRng(seed), NOW))[0]!.itemId;

  it('a new fact comes from the row (inside the lowest open group) while the row is close', () => {
    expect(MATH_ROUND.rowNewCloseCells).toBe(GOAL.tableCloseCells); // the same horizon as the goal chip
    row.facts = ROW5;
    row.missing = MATH_ROUND.rowNewCloseCells;
    for (const seed of SEEDS) {
      const id = theFact(quarry(), seed);
      expect(ROW5).toContain(id);
    }
  });

  it('a far row does not steer new facts (pacing sim: fewer days without a new block), but still steers in-progress ones', () => {
    row.facts = ROW5;
    row.missing = MATH_ROUND.rowNewCloseCells + 1;
    const seen = new Set<string>();
    for (const seed of SEEDS) seen.add(theFact(quarry(), seed));
    expect([...seen].some((id) => !ROW5.includes(id as FactItemId))).toBe(true);
    for (const seed of SEEDS) {
      const s = quarry();
      set(s, ['f-2x2', 'f-2x3', 'f-2x4'], inProgress(NOW, 0));
      s.progress['f-5x7'] = inProgress(NOW, 1);
      expect(theFact(s, seed)).toBe('f-5x7');
    }
  });

  it('without the row, new facts spread over the whole group (the tie-break really changes something)', () => {
    const seen = new Set<string>();
    for (const seed of SEEDS) seen.add(theFact(quarry(), seed));
    expect([...seen].some((id) => !ROW5.includes(id as FactItemId))).toBe(true);
  });

  it('the group rule wins: row facts of a closed or later group do not jump the queue', () => {
    row.facts = ['f-6x7', 'f-6x8', 'f-7x7'];
    for (const seed of SEEDS) expect(factsIn('A')).toContain(theFact(quarry(), seed));
  });

  it('a due fact always comes first, even when it is not in the row', () => {
    row.facts = ROW5;
    for (const seed of SEEDS) {
      const s = quarry();
      s.progress['f-2x3'] = learned(NOW, { due: NOW - DAY });
      s.progress['f-5x6'] = inProgress(NOW, 0);
      expect(theFact(s, seed)).toBe('f-2x3');
    }
  });

  it('in-progress facts: one from the row is preferred over the others', () => {
    row.facts = ROW5;
    for (const seed of SEEDS) {
      const s = quarry();
      // the working set is full (4 in progress), so no new fact: one of them is practised
      set(s, ['f-2x2', 'f-2x3', 'f-2x4'], inProgress(NOW, 0));
      s.progress['f-5x7'] = inProgress(NOW, 1);
      expect(theFact(s, seed)).toBe('f-5x7');
    }
  });

  it('two fact slots (valley): the due fact first, then the row (inside group C, the valley group)', () => {
    const ROW7 = ['f-6x7', 'f-7x7', 'f-7x8', 'f-7x9'] as FactItemId[];
    row.facts = ROW7;
    for (const seed of SEEDS) {
      const s = withTable(at('valley'));
      s.progress['m-add.6'] = inProgress(NOW, 0);
      s.progress['f-3x4'] = learned(NOW, { due: NOW - DAY });
      set(s, factsIn('C').filter((f) => !ROW7.includes(f) && f !== 'f-6x6' && f !== 'f-8x8'), learned());
      const facts = factsOf(buildMathRound(s, CAT, createRng(seed), NOW)).map((x) => x.itemId);
      expect(facts[0]).toBe('f-3x4');
      expect(ROW7).toContain(facts[1]);
    }
  });

  it("tonight's mobs in the row are still left out", () => {
    row.facts = ['f-5x5'];
    const s = quarry();
    s.night = { active: true, mobs: ['f-5x5'], lastNightDay: '2026-12-13', pendingMisses: [], fast: [] };
    for (const seed of SEEDS) expect(theFact(s, seed)).not.toBe('f-5x5');
  });

  it('before the frame was visited (no foundation) the table is not asked, and phase-1 rounds are unchanged', () => {
    row.facts = ROW5;
    const s = quarry();
    s.table.foundationGiven = false;
    const a = buildMathRound(s, CAT, createRng(5), NOW);
    expect(row.calls).toBe(0);
    row.facts = [];
    expect(buildMathRound(s, CAT, createRng(5), NOW)).toEqual(a);
  });

  it('an empty closest row (all rows crafted) changes nothing', () => {
    const s = quarry();
    const off = mathState();
    off.progress = structuredClone(s.progress);
    for (const seed of SEEDS.slice(0, 50)) {
      expect(buildMathRound(s, CAT, createRng(seed), NOW)).toEqual(buildMathRound(off, CAT, createRng(seed), NOW));
    }
  });
});


describe("new facts come from the current biome's fact group first (the valley wall, game-rules-tuning 'Pacing')", () => {
  /** Every fact of the given ids learned (not due). */
  const learnAll = (s: SaveState, list: readonly string[]) => set(s, list, learned());
  const newFactsOf = (s: SaveState, seed: number) =>
    factsOf(buildMathRound(s, CAT, createRng(seed), NOW)).map((x) => x.itemId).filter((id) => !(s.progress[id]?.seen));

  it('valley (factGroup C): new facts come from C even while A and B still have unseen facts', () => {
    const s = at('valley');
    learnAll(s, factsIn('A').slice(0, 3));
    for (const seed of SEEDS) {
      const fresh = newFactsOf(s, seed);
      expect(fresh.length).toBeGreaterThan(0);
      for (const id of fresh) expect(factsIn('C')).toContain(id);
    }
  });

  it('canyon (factGroup B): new facts come from B before the rest of A', () => {
    const s = at('canyon');
    for (const seed of SEEDS) for (const id of newFactsOf(s, seed)) expect(factsIn('B')).toContain(id);
  });

  it('once the biome group has no unseen fact left, new facts fall back to the lowest open group', () => {
    const s = at('valley');
    learnAll(s, factsIn('C'));
    for (const seed of SEEDS) for (const id of newFactsOf(s, seed)) expect(factsIn('A')).toContain(id);
  });

  it('a biome without a factGroup (towers) keeps the lowest open group first', () => {
    const s = at('towers');
    for (const seed of SEEDS) for (const id of newFactsOf(s, seed)) expect(factsIn('A')).toContain(id);
  });

  it('the row tie-break still works inside the biome group', () => {
    const s = withTable(at('valley'));
    row.facts = ['f-2x2', 'f-6x7', 'f-7x7'];
    row.missing = MATH_ROUND.rowNewCloseCells;
    for (const seed of SEEDS) for (const id of newFactsOf(s, seed)) expect(['f-6x7', 'f-7x7']).toContain(id);
  });
});
