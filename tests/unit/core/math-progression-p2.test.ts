/**
 * C-RULES (plan 2026-12-23 §A.6, gameplay phase 2 §1.8, §3.1, §3.4): the phase-2 fight slots, the "all of" unlock
 * rule (`requires`) in winMathBoss, reconcileUnlocks for saves whose bosses were beaten before phase 2, and the
 * third boss warm-up once 3 rows of the multiplication table are crafted.
 * Uses the real math catalog (the §A.6 table is fixed) plus a tiny synthetic one for the generic `requires` rule.
 */
import { describe, expect, it } from 'vitest';
import type { MathBiomeDef, MathBiomeId, MathCatalog, MathExerciseRef, MathLevelId, SaveState } from '../../../src/core/types';
import {
  MATH_BOSS, mathBossPlan, mathBossReady, mathWarmupCount, reconcileUnlocks, winMathBoss,
} from '../../../src/core/math-progression';
import { cellFact, TABLE } from '../../../src/core/fact-table';
import { islandOf, switchIsland } from '../../../src/core/islands';
import { createRng } from '../../../src/core/rng';
import { mathCatalog } from '../../../src/math/catalog';
import { NOW, WORLD } from './fixtures';
import { learn, mathState } from './math-fixtures';

const CAT = mathCatalog();
const P2: MathBiomeId[] = ['falls', 'farm', 'temple', 'village'];
const biomes = (s: SaveState) => islandOf(s, 'math')!.biomes;
const def = (id: MathBiomeId) => CAT.biomes.find((b) => b.id === id)!;
const isFact = (r: MathExerciseRef) => r.itemId.startsWith('f-');
const levelOf = (r: MathExerciseRef) => r.itemId.slice(2) as MathLevelId;

/** A math-island save with these bosses beaten and the matching biomes unlocked, sitting in `current`. */
function beaten(ids: MathBiomeId[], current: MathBiomeId, unlocked: MathBiomeId[] = []): SaveState {
  const s = mathState();
  const b = biomes(s);
  b.bossesBeaten = [...ids];
  b.unlocked = [...new Set<MathBiomeId>(['quarry', ...ids, ...unlocked, current])];
  b.current = current;
  return s;
}

/** Beat the current boss, as the boss screen does. */
function win(s: SaveState, at: MathBiomeId) {
  biomes(s).current = at;
  return winMathBoss(s, CAT);
}

/** Every level of a biome learned with correct ≥ 2 (boss ready). */
function readyAt(at: MathBiomeId, beatenIds: MathBiomeId[] = []): SaveState {
  const s = beaten(beatenIds, at);
  learn(s, def(at).levels.map((l) => `m-${l}`));
  return s;
}

describe('fight slots of the phase-2 biomes (§A.6)', () => {
  it.each<[MathBiomeId, MathLevelId[]]>([
    ['falls', ['fadd.4', 'fsub.1', 'cmp.6', 'fmix.2', 'fadd.6', 'cmp.8']],
    ['farm', ['rect.1', 'rect.2', 'rect.4', 'rect.6', 'rect.7', 'rect.8']],
    ['temple', ['poly.3', 'poly.4', 'poly.5', 'poly.7', 'poly.8', 'poly.9']],
    ['village', ['ops.1', 'word.1', 'ops.2', 'word.3', 'ops.4', 'word.5']],
  ])('%s: %j', (b, levels) => {
    expect(MATH_BOSS.fight[b]).toEqual(levels.map((level) => ({ level })));
    const p = mathBossPlan(readyAt(b), CAT, createRng(3), NOW);
    expect(p.fight.map(levelOf)).toEqual(levels);
  });

  it('every slot names a level of its own biome, easy → hard in the biome list order', () => {
    for (const b of P2) {
      const list = def(b).levels;
      const idx = MATH_BOSS.fight[b].map((slot) => ('level' in slot ? list.indexOf(slot.level) : -1));
      expect(idx.every((i) => i >= 0), b).toBe(true);
      expect([...idx].sort((x, y) => x - y)).toEqual(idx);
    }
  });

  it('every biome of the catalog has exactly 6 fight slots', () => {
    for (const b of CAT.biomes) expect(MATH_BOSS.fight[b.id], b.id).toHaveLength(6);
  });

  it('fight exercises are never easier than plain, with distinct seeds', () => {
    for (const b of P2) {
      const s = readyAt(b);
      s.progress[`m-${def(b).levels[0]}`] = { ...s.progress[`m-${def(b).levels[0]}`]!, level: 0 };
      const p = mathBossPlan(s, CAT, createRng(9), NOW);
      expect(p.fight.every((r) => r.step !== 'guided'), b).toBe(true);
      const seeds = [...p.warmups, ...p.fight].map((r) => r.seed);
      expect(new Set(seeds).size).toBe(seeds.length);
    }
  });

  it('the new biome bosses wake under the phase-1 readiness rule', () => {
    for (const b of P2) {
      const s = readyAt(b);
      expect(mathBossReady(s, CAT), b).toBe(true);
      s.progress[`m-${def(b).levels.at(-1)}`]!.level = 1;
      expect(mathBossReady(s, CAT), b).toBe(false);
    }
  });
});

describe('the unlock chain (§A.6): valley → towers, wells, temple; towers → farm; wells → falls; village ← farm + temple', () => {
  it('valley opens towers, wells AND temple; current moves to towers', () => {
    const s = beaten(['quarry', 'canyon'], 'valley');
    const r = win(s, 'valley');
    expect(r.unlocked).toEqual(['towers', 'wells', 'temple']);
    expect(biomes(s).current).toBe('towers');
  });

  it('towers opens farm, wells opens falls, and current moves to the new biome', () => {
    const s = beaten(['quarry', 'canyon', 'valley'], 'towers', ['wells', 'temple']);
    expect(win(s, 'towers').unlocked).toEqual(['farm']);
    expect(biomes(s).current).toBe('farm');
    expect(win(s, 'wells').unlocked).toEqual(['falls']);
    expect(biomes(s).current).toBe('falls');
  });

  it('village needs BOTH farm and temple: farm alone or temple alone opens nothing', () => {
    const a = beaten(['quarry', 'canyon', 'valley', 'towers'], 'farm', ['wells', 'temple']);
    expect(win(a, 'farm').unlocked).toEqual([]);
    expect(biomes(a).unlocked).not.toContain('village');
    expect(win(a, 'temple').unlocked).toEqual(['village']);
    expect(biomes(a).current).toBe('village');

    const b = beaten(['quarry', 'canyon', 'valley'], 'temple', ['towers', 'wells']);
    expect(win(b, 'temple').unlocked).toEqual([]);
    expect(biomes(b).unlocked).not.toContain('village');
    expect(win(b, 'towers').unlocked).toEqual(['farm']);
    expect(win(b, 'farm').unlocked).toEqual(['village']);
  });

  it('wells and falls never open the village', () => {
    const s = beaten(['quarry', 'canyon', 'valley', 'towers', 'farm'], 'wells', ['temple']);
    expect(win(s, 'wells').unlocked).toEqual(['falls']);
    expect(win(s, 'falls').unlocked).toEqual([]);
    expect(biomes(s).unlocked).not.toContain('village');
  });

  it('after a dead end, current moves to an open unbeaten biome; with everything beaten it stays', () => {
    const s = beaten(['quarry', 'canyon', 'valley', 'towers', 'farm', 'wells', 'temple', 'village'], 'falls', ['falls']);
    win(s, 'falls');
    expect(biomes(s).current).toBe('falls');
    const t = beaten(['quarry', 'canyon', 'valley', 'towers'], 'farm', ['wells', 'temple']);
    win(t, 'farm');
    expect(['wells', 'temple']).toContain(biomes(t).current);
  });

  it('each first win pays the skin + reward once; the village win gives village-hero', () => {
    const s = beaten(['quarry', 'canyon', 'valley', 'towers', 'farm', 'temple'], 'village', ['village']);
    const em = s.inventory.emerald ?? 0;
    expect(win(s, 'village').skin).toBe('village-hero');
    expect(s.skins).toContain('village-hero');
    expect(s.inventory.emerald).toBe(em + MATH_BOSS.reward.emerald);
    win(s, 'village');
    expect(s.inventory.emerald).toBe(em + MATH_BOSS.reward.emerald);
  });

  it('the full chain from a fresh island opens all nine biomes', () => {
    const s = mathState();
    for (const b of ['quarry', 'canyon', 'valley', 'towers', 'wells', 'temple', 'farm', 'falls', 'village'] as MathBiomeId[]) {
      expect(biomes(s).unlocked, b).toContain(b);
      win(s, b);
    }
    expect(new Set(biomes(s).unlocked)).toEqual(new Set(CAT.biomes.map((b) => b.id)));
  });

  it('works while the math island is parked', () => {
    const s = beaten(['quarry', 'canyon', 'valley', 'towers'], 'temple', ['wells', 'farm']);
    biomes(s).bossesBeaten.push('farm');
    switchIsland(s, 'word', () => structuredClone(WORLD));
    expect(winMathBoss(s, CAT).unlocked).toEqual(['village']);
    expect(islandOf(s, 'math')!.biomes.unlocked).toContain('village');
    expect(s.biomes.unlocked).not.toContain('village');
  });

  it('generic requires: a biome with requires opens the moment the last one is beaten, in any order', () => {
    const mk = (id: MathBiomeId, order: number, extra: Partial<MathBiomeDef> = {}): MathBiomeDef =>
      ({ id, order, unlocks: [], levels: [], blocks: [], rewardSkin: 'classic', ...extra });
    const cat: MathCatalog = { items: [], biomes: [
      mk('quarry', 0, { unlocks: ['canyon', 'valley'] }), mk('canyon', 1), mk('valley', 2),
      mk('towers', 3, { requires: ['canyon', 'valley'] }),
    ] };
    for (const order of [['canyon', 'valley'], ['valley', 'canyon']] as MathBiomeId[][]) {
      const s = beaten(['quarry'], order[0]!, ['canyon', 'valley']);
      biomes(s).current = order[0]!;
      expect(winMathBoss(s, cat).unlocked).toEqual([]);
      biomes(s).current = order[1]!;
      expect(winMathBoss(s, cat).unlocked).toEqual(['towers']);
      expect(biomes(s).current).toBe('towers');
    }
  });
});

describe('reconcileUnlocks (on load, for saves whose bosses were beaten before phase 2)', () => {
  /** A v2-shaped math island: phase 1 only knew quarry … wells. */
  function v2(beatenIds: MathBiomeId[], current: MathBiomeId): SaveState {
    const s = beaten(beatenIds, current, beatenIds.includes('valley') ? ['towers', 'wells'] : []);
    return s;
  }

  it('valley beaten → temple opens; wells beaten → falls; towers beaten → farm', () => {
    const s = v2(['quarry', 'canyon', 'valley', 'towers', 'wells'], 'wells');
    const opened = reconcileUnlocks(s, CAT);
    expect(opened).toEqual(['falls', 'farm', 'temple']);
    expect(biomes(s).unlocked).toEqual(expect.arrayContaining(['quarry', 'canyon', 'valley', 'towers', 'wells', 'falls', 'farm', 'temple']));
    expect(biomes(s).unlocked).not.toContain('village');
  });

  it('only valley beaten → temple; nothing beyond', () => {
    const s = v2(['quarry', 'canyon', 'valley'], 'towers');
    expect(reconcileUnlocks(s, CAT)).toEqual(['temple']);
    expect(biomes(s).unlocked).not.toContain('farm');
    expect(biomes(s).unlocked).not.toContain('falls');
  });

  it('never moves current, never pays, never un-beats; a second call is a no-op', () => {
    const s = v2(['quarry', 'canyon', 'valley', 'towers', 'wells'], 'wells');
    const before = structuredClone({ inv: s.inventory, skins: s.skins, xp: s.xp, beaten: biomes(s).bossesBeaten });
    reconcileUnlocks(s, CAT);
    expect(biomes(s).current).toBe('wells');
    expect({ inv: s.inventory, skins: s.skins, xp: s.xp, beaten: biomes(s).bossesBeaten }).toEqual(before);
    const snap = structuredClone(biomes(s));
    expect(reconcileUnlocks(s, CAT)).toEqual([]);
    expect(biomes(s)).toEqual(snap);
  });

  it('opens a village whose requires are beaten (a save edited by a later rule), with no duplicates', () => {
    const s = beaten(['quarry', 'canyon', 'valley', 'towers', 'farm', 'temple'], 'farm', ['wells']);
    biomes(s).unlocked = biomes(s).unlocked.filter((b) => b !== 'temple');
    const opened = reconcileUnlocks(s, CAT);
    expect(opened).toContain('temple');
    expect(opened).toContain('village');
    expect(new Set(biomes(s).unlocked).size).toBe(biomes(s).unlocked.length);
  });

  it('a fresh island and a never-visited math island are untouched', () => {
    const s = mathState();
    expect(reconcileUnlocks(s, CAT)).toEqual([]);
    expect(biomes(s).unlocked).toEqual(['quarry']);
    const w = beaten([], 'quarry');
    switchIsland(w, 'word', () => structuredClone(WORLD));
    delete (w.parked as Record<string, unknown>).math;
    expect(reconcileUnlocks(w, CAT)).toEqual([]);
  });

  it('works on the parked math island (the child loads on the word island)', () => {
    const s = v2(['quarry', 'canyon', 'valley'], 'towers');
    switchIsland(s, 'word', () => structuredClone(WORLD));
    expect(reconcileUnlocks(s, CAT)).toEqual(['temple']);
    expect(islandOf(s, 'math')!.biomes.unlocked).toContain('temple');
    expect(s.biomes.unlocked).not.toContain('temple');
  });

  it('ignores ids the catalog does not know', () => {
    const s = v2(['quarry', 'canyon', 'valley'], 'towers');
    (biomes(s).bossesBeaten as string[]).push('atlantis');
    expect(reconcileUnlocks(s, CAT)).toEqual(['temple']);
  });
});

describe('boss warm-ups grow to 3 once 3 rows of the table are crafted (§1.8)', () => {
  const rowFacts = (r: number) => [...new Set(Array.from({ length: 9 }, (_, i) => cellFact(r, i + 2)!))];

  it('the count: 2 with fewer than 3 crafted rows (row 1, the free foundation, does not count); 3 from 3 rows', () => {
    const s = mathState();
    expect(TABLE.bossWarmupRows).toBe(3);
    expect(mathWarmupCount(s)).toBe(2);
    s.table.rowsCrafted = [1, 2, 5];
    expect(mathWarmupCount(s)).toBe(2);
    s.table.rowsCrafted = [1, 2, 5, 10];
    expect(mathWarmupCount(s)).toBe(3);
    s.table.rowsCrafted = [3, 4, 7];
    expect(mathWarmupCount(s)).toBe(3);
  });

  it('the plan has 3 distinct warm-up facts at 3 rows, and they come from the crafted rows first', () => {
    const s = readyAt('quarry');
    s.table.rowsCrafted = [1, 2, 5, 10];
    const crafted = new Set([2, 5, 10].flatMap(rowFacts));
    learn(s, [...crafted]);
    for (let seed = 1; seed <= 20; seed++) {
      const p = mathBossPlan(s, CAT, createRng(seed), NOW);
      expect(p.warmups).toHaveLength(3);
      expect(p.warmups.every(isFact)).toBe(true);
      expect(new Set(p.warmups.map((r) => r.itemId)).size).toBe(3);
      expect(p.warmups.every((r) => crafted.has(r.itemId as never))).toBe(true);
      expect(p.fight).toHaveLength(6);
    }
  });

  it('still 2 warm-ups (phase-1 rule) without crafted rows', () => {
    const p = mathBossPlan(readyAt('quarry'), CAT, createRng(1), NOW);
    expect(p.warmups).toHaveLength(MATH_BOSS.warmups);
  });

  it('crafted rows with tonight’s mobs: a mob fact is never a warm-up', () => {
    const s = readyAt('quarry');
    s.table.rowsCrafted = [2, 5, 10];
    const crafted = [2, 5, 10].flatMap(rowFacts);
    learn(s, crafted);
    s.night = { active: true, mobs: crafted.slice(0, 10), lastNightDay: null, pendingMisses: [], fast: [] };
    const p = mathBossPlan(s, CAT, createRng(4), NOW);
    expect(p.warmups.some((r) => crafted.slice(0, 10).includes(r.itemId as never))).toBe(false);
  });
});
