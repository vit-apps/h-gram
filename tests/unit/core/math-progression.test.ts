import { describe, expect, it } from 'vitest';
import {
  MATH_BOSS, mathBossPlan, mathBossProgress, mathBossReady, mathRecoveryRef, openFactGroups, winMathBoss,
} from '../../../src/core/math-progression';
import { checkAchievements } from '../../../src/core/progression';
import { islandOf, switchIsland } from '../../../src/core/islands';
import { createRng } from '../../../src/core/rng';
import { FACT_LADDER, MATH_LADDER } from '../../../src/core/types';
import type { FactGroup, MathBiomeId, MathExerciseRef, SaveState } from '../../../src/core/types';
import { DAY, MIN, NOW, WORLD } from './fixtures';
import { BIOMES, CAT, factsOf, item, learn, levelIds, mathState, prog } from './math-fixtures';

/** The math island at biome `b`, with every biome before it beaten and unlocked. */
function at(b: MathBiomeId): SaveState {
  const s = mathState();
  const path: MathBiomeId[] = b === 'towers' || b === 'wells' ? ['quarry', 'canyon', 'valley', b] : ['quarry', 'canyon', 'valley'].slice(0, ['quarry', 'canyon', 'valley'].indexOf(b) + 1) as MathBiomeId[];
  s.biomes.unlocked = b === 'towers' || b === 'wells' ? ['quarry', 'canyon', 'valley', 'towers', 'wells'] : path;
  s.biomes.bossesBeaten = path.slice(0, path.indexOf(b));
  s.biomes.current = b;
  return s;
}

function bossReadyAt(b: MathBiomeId): SaveState {
  const s = at(b);
  learn(s, levelIds(b));
  if (b === 'valley') learn(s, factsOf('C').slice(0, 6).map((f) => f.id));
  return s;
}

const isFact = (r: MathExerciseRef) => r.itemId.startsWith('f-');
const levelOf = (r: MathExerciseRef) => r.itemId.slice(2);

describe('openFactGroups (§1.2)', () => {
  it('a new math island opens group A only', () => {
    expect(openFactGroups(mathState(), CAT)).toEqual(['A']);
  });

  it('works before the first math visit (word island, math never created): A only', () => {
    const s = mathState();
    switchIsland(s, 'word', () => WORLD);
    delete s.parked.math;
    expect(openFactGroups(s, CAT)).toEqual(['A']);
  });

  it('B opens when canyon unlocks', () => {
    const s = at('canyon');
    expect(openFactGroups(s, CAT)).toEqual(['A', 'B']);
  });

  it('C opens when valley unlocks', () => {
    expect(openFactGroups(at('valley'), CAT)).toEqual(['A', 'B', 'C']);
  });

  it('B opens at 70% of group A learned, not at 69%', () => {
    const s = mathState();
    const a = factsOf('A');
    const need = Math.ceil(0.7 * a.length); // 17 of 23
    learn(s, a.slice(0, need - 1).map((f) => f.id));
    expect(openFactGroups(s, CAT)).toEqual(['A']);
    learn(s, [a[need - 1]!.id]);
    expect(openFactGroups(s, CAT)).toEqual(['A', 'B']);
  });

  it('a fact at level 1 is not learned', () => {
    const s = mathState();
    learn(s, factsOf('A').map((f) => f.id), 1);
    expect(openFactGroups(s, CAT)).toEqual(['A']);
  });

  it('C opens at 70% of A∪B learned, without the valley', () => {
    const s = at('canyon');
    const ab = [...factsOf('A'), ...factsOf('B')];
    const need = Math.ceil(0.7 * ab.length);
    learn(s, ab.slice(0, need - 1).map((f) => f.id));
    expect(openFactGroups(s, CAT)).toEqual(['A', 'B']);
    learn(s, [ab[need - 1]!.id]);
    expect(openFactGroups(s, CAT)).toEqual(['A', 'B', 'C']);
  });

  it('reads the math island while the child is on the word island (parked)', () => {
    const s = at('valley');
    switchIsland(s, 'word', () => WORLD);
    expect(openFactGroups(s, CAT)).toEqual(['A', 'B', 'C']);
  });
});

describe('mathBossProgress and mathBossReady (§1.3)', () => {
  it('fresh quarry: 0 of 4 levels', () => {
    expect(mathBossProgress(mathState(), CAT)).toEqual({ ready: 0, needed: 4, missing: 4 });
    expect(mathBossReady(mathState(), CAT)).toBe(false);
  });

  it('rule 1: every level learned (level ≥ 2) AND correct ≥ 2', () => {
    const s = mathState();
    learn(s, levelIds('quarry'));
    expect(mathBossReady(s, CAT)).toBe(true);
    s.progress['m-add.4'] = prog(2, { correct: 1 }); // fast-tracked once: not yet proven twice
    expect(mathBossProgress(s, CAT)).toEqual({ ready: 3, needed: 4, missing: 1 });
    expect(mathBossReady(s, CAT)).toBe(false);
    s.progress['m-add.4'] = prog(1, { correct: 5 });
    expect(mathBossReady(s, CAT)).toBe(false);
  });

  it('facts do not gate quarry and canyon', () => {
    expect(mathBossReady(bossReadyAt('quarry'), CAT)).toBe(true);
    expect(mathBossReady(bossReadyAt('canyon'), CAT)).toBe(true);
  });

  it('rule 2: valley needs ≥ 6 of the 10 group-C facts learned, and counts them in the progress', () => {
    const s = at('valley');
    learn(s, levelIds('valley'));
    learn(s, factsOf('C').slice(0, 5).map((f) => f.id));
    expect(mathBossProgress(s, CAT)).toEqual({ ready: 8, needed: 9, missing: 1 });
    expect(mathBossReady(s, CAT)).toBe(false);
    learn(s, [factsOf('C')[5]!.id]);
    expect(mathBossProgress(s, CAT)).toEqual({ ready: 9, needed: 9, missing: 0 });
    expect(mathBossReady(s, CAT)).toBe(true);
    learn(s, factsOf('C').map((f) => f.id)); // more facts never count past the gate
    expect(mathBossProgress(s, CAT).ready).toBe(9);
  });

  it('group A/B facts do not count toward the valley gate', () => {
    const s = at('valley');
    learn(s, levelIds('valley'));
    learn(s, [...factsOf('A'), ...factsOf('B')].map((f) => f.id));
    expect(mathBossReady(s, CAT)).toBe(false);
  });

  it('rule 3: no mobs waiting on this island, hearts ≥ 3, not beaten', () => {
    const s = bossReadyAt('quarry');
    s.night = { active: true, mobs: ['m-add.1'], lastNightDay: '2026-12-13', pendingMisses: [], fast: [] };
    expect(mathBossReady(s, CAT)).toBe(false);
    s.night.active = false;
    s.night.mobs = [];
    s.hearts = 2;
    expect(mathBossReady(s, CAT)).toBe(false);
    s.hearts = 3;
    expect(mathBossReady(s, CAT)).toBe(true);
    s.biomes.bossesBeaten.push('quarry');
    expect(mathBossReady(s, CAT)).toBe(false);
  });

  it("a word-island night does not block the math boss", () => {
    const s = bossReadyAt('quarry');
    const word = s.parked.word!;
    word.night = { active: true, mobs: ['w-a', 'w-b'], lastNightDay: '2026-12-13', pendingMisses: [], fast: [] };
    expect(mathBossReady(s, CAT)).toBe(true);
  });

  it('is computed from the math island while it is parked (map 🔥 dot)', () => {
    const s = bossReadyAt('quarry');
    switchIsland(s, 'word', () => WORLD);
    expect(s.currentIsland).toBe('word');
    expect(mathBossReady(s, CAT)).toBe(true);
    expect(mathBossProgress(s, CAT)).toEqual({ ready: 4, needed: 4, missing: 0 });
  });

  it('word progress never counts', () => {
    const s = mathState();
    learn(s, ['w-a', 'w-b', 'w-c', 'w-d', 's-a']);
    expect(mathBossProgress(s, CAT).ready).toBe(0);
  });
});

describe('mathBossPlan (§1.4)', () => {
  const plan = (s: SaveState, seed = 1) => mathBossPlan(s, CAT, createRng(seed), NOW);

  it('2 warm-up facts + 6 fight exercises, distinct seeds', () => {
    for (const b of ['quarry', 'canyon', 'valley', 'towers', 'wells'] as MathBiomeId[]) {
      const p = plan(bossReadyAt(b));
      expect(p.warmups).toHaveLength(MATH_BOSS.warmups);
      expect(p.warmups.every(isFact)).toBe(true);
      expect(p.fight).toHaveLength(6);
      const seeds = [...p.warmups, ...p.fight].map((r) => r.seed);
      expect(new Set(seeds).size).toBe(seeds.length);
      for (const r of seeds) expect(Number.isInteger(r) && r > 0).toBe(true);
    }
  });

  it('the fight table per biome, easy → hard', () => {
    const shape = (b: MathBiomeId) => plan(bossReadyAt(b)).fight.map((r) => (isFact(r) ? `fact.${item(r.itemId).kind === 'math-fact' && (item(r.itemId) as { group: FactGroup }).group}` : levelOf(r)));
    expect(shape('quarry')).toEqual(['add.1', 'add.2', 'fact.A', 'add.3', 'add.4', 'add.4']);
    expect(shape('canyon')).toEqual(['sub.1', 'add.4', 'sub.2', 'sub.3', 'sub.4', 'add.5']);
    expect(shape('valley')).toEqual(['fact.C', 'sub.5', 'fact.C', 'add.6', 'fact.C', 'sub.6']);
    expect(shape('towers').slice(1)).toEqual(['mul.1', 'mul.2', 'mul.2', 'mul.3', 'mul.4']);
    expect(isFact(plan(bossReadyAt('towers')).fight[0]!)).toBe(true);
    expect(shape('wells')).toEqual(['cmp.2', 'cmp.3', 'fadd.1', 'cmp.4', 'fadd.2', 'fadd.3']);
  });

  it('valley fact slots use three different group-C facts', () => {
    const f = plan(bossReadyAt('valley')).fight.filter(isFact).map((r) => r.itemId);
    expect(new Set(f).size).toBe(3);
  });

  it('never easier than plain (levels) / fact-type (facts); learned levels fight at solo', () => {
    for (const b of ['quarry', 'canyon', 'valley', 'towers', 'wells'] as MathBiomeId[]) {
      const s = bossReadyAt(b);
      // an older level (add.4 in canyon) at level 0 must still be plain
      s.progress['m-add.4'] = prog(0, { correct: 0 });
      for (const r of plan(s).fight) {
        if (isFact(r)) expect(FACT_LADDER.indexOf(r.step as never)).toBeGreaterThanOrEqual(1);
        else expect(MATH_LADDER.indexOf(r.step as never)).toBeGreaterThanOrEqual(1);
      }
    }
    expect(plan(bossReadyAt('quarry')).fight.filter((r) => !isFact(r)).every((r) => r.step === 'solo')).toBe(true);
    const c = bossReadyAt('canyon');
    c.progress['m-add.4'] = prog(0, { correct: 0 });
    expect(plan(c).fight[1]).toMatchObject({ itemId: 'm-add.4', step: 'plain' });
  });

  it('the quarry fact slot is at least fact-type even for a fact at level 0', () => {
    const p = plan(bossReadyAt('quarry')).fight[2]!;
    expect(p.step).toBe('fact-type');
  });

  it('warm-ups: a due fact first, then the weakest learned fact', () => {
    const s = bossReadyAt('quarry');
    learn(s, ['f-2x3', 'f-2x4'], 2); // learned, level 2
    learn(s, ['f-2x5'], 1, { correct: 1 }); // in progress
    s.progress['f-5x5'] = prog(2, { due: NOW - 5 * MIN, box: 3 }); // due
    s.progress['f-2x2'] = prog(2, { box: 0 }); // weakest learned (lowest box)
    const p = plan(s);
    expect(p.warmups[0]!.itemId).toBe('f-5x5');
    expect(p.warmups[1]!.itemId).toBe('f-2x2');
  });

  it('warm-ups take the most overdue due fact first', () => {
    const s = bossReadyAt('quarry');
    s.progress['f-2x3'] = prog(2, { due: NOW - MIN });
    s.progress['f-2x4'] = prog(2, { due: NOW - DAY });
    expect(plan(s).warmups.map((r) => r.itemId)).toEqual(['f-2x4', 'f-2x3']);
  });

  it('warm-ups come from open groups only, at the fact’s own step', () => {
    const s = bossReadyAt('quarry');
    learn(s, factsOf('C').map((f) => f.id)); // learned but group C is not open in the quarry
    for (const seed of [1, 2, 3, 4, 5]) {
      const p = plan(s, seed);
      for (const r of p.warmups) expect((item(r.itemId) as { group: FactGroup }).group).toBe('A');
      for (const r of p.warmups) expect(r.step).toBe(FACT_LADDER[s.progress[r.itemId]?.level ?? 0]);
    }
  });

  it('a new player with no facts seen still gets 2 distinct warm-ups (fact-choose)', () => {
    const p = plan(bossReadyAt('quarry'));
    expect(new Set(p.warmups.map((r) => r.itemId)).size).toBe(2);
    expect(p.warmups.every((r) => r.step === 'fact-choose')).toBe(true);
  });

  it('the fight fact differs from the warm-ups when it can', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const p = plan(bossReadyAt('quarry'), seed);
      expect(p.warmups.map((r) => r.itemId)).not.toContain(p.fight[2]!.itemId);
    }
  });

  it('is deterministic for an rng seed', () => {
    expect(plan(bossReadyAt('wells'), 9)).toEqual(plan(bossReadyAt('wells'), 9));
  });

  it('falls back to the biome levels when a table level is missing from the catalog', () => {
    const cat = { ...CAT, items: CAT.items.filter((i) => i.id !== 'm-add.4'), biomes: CAT.biomes.map((b) => (b.id === 'quarry' ? { ...b, levels: b.levels.filter((l) => l !== 'add.4') } : b)) };
    const s = mathState();
    learn(s, ['m-add.1', 'm-add.2', 'm-add.3']);
    const p = mathBossPlan(s, cat, createRng(1), NOW);
    expect(p.fight).toHaveLength(6);
    for (const r of p.fight) expect(cat.items.some((i) => i.id === r.itemId)).toBe(true);
  });
});

describe('winMathBoss (§1.1, §3.4)', () => {
  it('quarry → canyon unlocked and current, skin, +2 emeralds and an apple', () => {
    const s = bossReadyAt('quarry');
    const em = s.inventory.emerald ?? 0;
    const r = winMathBoss(s, CAT);
    expect(r).toEqual({ unlocked: ['canyon'], skin: 'digit-miner' });
    expect(s.biomes).toEqual({ unlocked: ['quarry', 'canyon'], current: 'canyon', bossesBeaten: ['quarry'] });
    expect(s.skins).toContain('digit-miner');
    expect(s.inventory.emerald).toBe(em + MATH_BOSS.reward.emerald);
    expect(s.inventory.apple).toBe(MATH_BOSS.reward.apple);
  });

  it('canyon → valley', () => {
    const s = bossReadyAt('canyon');
    expect(winMathBoss(s, CAT).unlocked).toEqual(['valley']);
    expect(s.biomes.current).toBe('valley');
  });

  it('valley opens BOTH towers and wells; current → towers', () => {
    const s = bossReadyAt('valley');
    s.biomes.unlocked = ['quarry', 'canyon', 'valley'];
    const r = winMathBoss(s, CAT);
    expect(r).toEqual({ unlocked: ['towers', 'wells'], skin: 'rail-rider' });
    expect(s.biomes.current).toBe('towers');
    expect(s.biomes.unlocked).toEqual(['quarry', 'canyon', 'valley', 'towers', 'wells']);
  });

  it('towers beaten → current moves to the other fork (wells) if it is not beaten', () => {
    const s = bossReadyAt('towers');
    const r = winMathBoss(s, CAT);
    expect(r).toEqual({ unlocked: [], skin: 'tower-builder' });
    expect(s.biomes.current).toBe('wells');
  });

  it('wells first, then towers: math-all-biomes when both forks are beaten', () => {
    const s = bossReadyAt('wells');
    winMathBoss(s, CAT);
    expect(s.biomes.current).toBe('towers');
    expect(checkAchievements(s, NOW)).not.toContain('math-all-biomes');
    learn(s, levelIds('towers'));
    winMathBoss(s, CAT);
    expect(s.biomes.bossesBeaten).toEqual(['quarry', 'canyon', 'valley', 'wells', 'towers']);
    expect(s.biomes.current).toBe('towers'); // nothing left: stays where it is
    expect(checkAchievements(s, NOW)).toContain('math-all-biomes');
  });

  it('math-all-biomes is also earned while the math island is parked, and never by the word island alone', () => {
    const s = bossReadyAt('towers');
    winMathBoss(s, CAT);
    winMathBoss(s, CAT); // wells (current after towers)
    switchIsland(s, 'word', () => WORLD);
    expect(checkAchievements(s, NOW)).toContain('math-all-biomes');
    const w = mathState();
    switchIsland(w, 'word', () => WORLD);
    w.biomes.bossesBeaten = ['meadow', 'forest', 'desert', 'mountains', 'caves', 'fire'];
    expect(checkAchievements(w, NOW)).not.toContain('math-all-biomes');
  });

  it('a second call on a beaten boss pays nothing again', () => {
    const s = bossReadyAt('towers');
    winMathBoss(s, CAT);
    s.biomes.current = 'towers';
    const em = s.inventory.emerald;
    winMathBoss(s, CAT);
    expect(s.inventory.emerald).toBe(em);
    expect(s.biomes.bossesBeaten.filter((b) => b === 'towers')).toHaveLength(1);
  });

  it('leaves the word island untouched', () => {
    const s = bossReadyAt('quarry');
    const word = structuredClone(s.parked.word);
    winMathBoss(s, CAT);
    expect(s.parked.word).toEqual(word);
  });

  it('first-boss is earned by a math boss', () => {
    const s = bossReadyAt('quarry');
    winMathBoss(s, CAT);
    expect(checkAchievements(s, NOW)).toContain('first-boss');
  });

  it('works on the parked math island (writes through to the parked state)', () => {
    const s = bossReadyAt('quarry');
    switchIsland(s, 'word', () => WORLD);
    winMathBoss(s, CAT);
    expect(islandOf(s, 'math')!.biomes.current).toBe('canyon');
    expect(s.biomes.current).toBe('meadow');
  });
});

describe('mathRecoveryRef (§6.3)', () => {
  it('a level item: same item, guided, recovery variant (the generator makes it one level easier)', () => {
    expect(mathRecoveryRef('m-add.3', prog(2), CAT, 77)).toEqual({ itemId: 'm-add.3', step: 'guided', seed: 77, variant: 'recovery' });
    expect(mathRecoveryRef('m-add.1', prog(0), CAT, 5)).toEqual({ itemId: 'm-add.1', step: 'guided', seed: 5, variant: 'recovery' });
  });

  it('a fact: fact-choose (3 options), whatever its level', () => {
    expect(mathRecoveryRef('f-7x8', prog(2), CAT, 3)).toEqual({ itemId: 'f-7x8', step: 'fact-choose', seed: 3 });
  });

  it('BIOMES fixture sanity: fork after the valley', () => {
    expect(BIOMES.find((b) => b.id === 'valley')!.unlocks).toEqual(['towers', 'wells']);
  });
});

describe('properties', () => {
  const ALL: MathBiomeId[] = ['quarry', 'canyon', 'valley', 'towers', 'wells'];

  it('mathBossPlan over 400 random progress states: 2 + 6 valid refs, real items, legal steps, unique seeds', () => {
    const rng = createRng(2026);
    const allIds = CAT.items.map((i) => i.id);
    for (let n = 0; n < 400; n++) {
      const s = at(ALL[n % ALL.length]!);
      for (const id of allIds) {
        if (rng.next() < 0.5) continue;
        s.progress[id] = prog(rng.int(0, 2), { box: rng.int(0, 5), due: NOW + rng.int(-3, 3) * DAY, seen: rng.int(0, 6), lastSeen: NOW - rng.int(0, 9) * DAY });
      }
      if (rng.next() < 0.3) s.night = { active: true, mobs: rng.shuffle(allIds).slice(0, 6), lastNightDay: '2026-12-13', pendingMisses: [], fast: [] };
      const p = mathBossPlan(s, CAT, rng, NOW);
      expect(p.warmups).toHaveLength(2);
      expect(p.fight).toHaveLength(6);
      const refs = [...p.warmups, ...p.fight];
      expect(new Set(refs.map((r) => r.seed)).size).toBe(8);
      for (const r of refs) {
        const it = item(r.itemId);
        const ladder: readonly string[] = it.kind === 'math-fact' ? FACT_LADDER : MATH_LADDER;
        expect(ladder).toContain(r.step);
      }
      const open = openFactGroups(s, CAT);
      for (const r of p.warmups) expect(open).toContain((item(r.itemId) as { group: FactGroup }).group);
      const mobs = s.night.active ? s.night.mobs : [];
      for (const r of refs.filter(isFact)) expect(mobs).not.toContain(r.itemId);
    }
  });

  it('beating every boss in any fork order visits all five biomes; current is always unlocked', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const rng = createRng(seed);
      const s = mathState();
      for (let fights = 0; fights < 10 && s.biomes.bossesBeaten.length < 5; fights++) {
        if (s.biomes.unlocked.includes('wells') && rng.next() < 0.5) {
          const open = s.biomes.unlocked.filter((b) => !s.biomes.bossesBeaten.includes(b));
          s.biomes.current = rng.pick(open); // the child picks a fork on the map
        }
        learn(s, levelIds(s.biomes.current as MathBiomeId));
        if (s.biomes.current === 'valley') learn(s, factsOf('C').map((f) => f.id));
        expect(mathBossReady(s, CAT)).toBe(true);
        winMathBoss(s, CAT);
        expect(s.biomes.unlocked).toContain(s.biomes.current);
      }
      expect([...s.biomes.bossesBeaten].sort()).toEqual([...ALL].sort());
      expect(s.skins).toEqual(expect.arrayContaining(BIOMES.map((b) => b.rewardSkin)));
      expect(s.inventory.emerald).toBe(5 * MATH_BOSS.reward.emerald);
      expect(checkAchievements(s, NOW)).toContain('math-all-biomes');
    }
  });
});
