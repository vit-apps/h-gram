/**
 * C-RULES (gameplay phase 2 §3.4): drop tiers, drops and XP of the phase-2 skills, the common-block tables and
 * ore weights of the four new biomes, and the table game's fast-track rule. Uses the real math catalog.
 */
import { describe, expect, it } from 'vitest';
import {
  MATH_DROP, MATH_XP, MATH_XP_SKILL, mathDrop, mathLevelTier, mathTier, mathXp, mathXpForId,
} from '../../../src/core/math-economy';
import { COMMON_DROPS, RARE_TRADE_BLOCKS } from '../../../src/core/economy';
import type { Drop } from '../../../src/core/economy';
import { ORE } from '../../../src/core/explore';
import { isMathFastTrack } from '../../../src/core/math-mastery';
import { newProgress } from '../../../src/core/mastery';
import { createRng } from '../../../src/core/rng';
import type {
  MathBiomeId, MathExerciseSpec, MathItem, MathOutcome, MathStep, OpsSpec, Rng, SaveState, TableSpec, WordSpec,
} from '../../../src/core/types';
import { mathCatalog } from '../../../src/math/catalog';
import { NOW } from './fixtures';
import { mathState } from './math-fixtures';

const CAT = mathCatalog();
const P2: MathBiomeId[] = ['falls', 'farm', 'temple', 'village'];
const item = (id: string): MathItem => {
  const it = CAT.items.find((i) => i.id === id);
  if (!it) throw new Error(`no item ${id}`);
  return it;
};

function seq(...vals: number[]): Rng {
  let i = 0;
  const next = () => (i < vals.length ? (vals[i++] as number) : 0);
  return { next, int: (a, b) => a + Math.floor(next() * (b - a + 1)), pick: (arr) => arr[Math.floor(next() * arr.length)]!, shuffle: (a) => a.slice() };
}

const base = (itemId: string, step: MathStep) => ({ itemId: itemId as never, step, seed: 1 });
function wordSpec(itemId = 'm-word.1', step: MathStep = 'plain'): WordSpec {
  return {
    ...base(itemId, step), game: 'word', timerKey: 'word-problem',
    story: { template: 'W1', variant: 0, nums: [2265, 879, 687], names: [0] },
    steps: [{ op: '-', a: 2265, b: 879, result: 1386 }, { op: '+', a: 1386, b: 687, result: 2073 }],
    answer: 2073, unit: 'cards', parts: [{ kind: 'number', key: 'answer', answer: 2073 }],
  };
}
function opsSpec(itemId = 'm-ops.1', step: MathStep = 'plain'): OpsSpec {
  return {
    ...base(itemId, step), game: 'ops', timerKey: 'order-ops',
    tokens: [{ t: 'num', v: 48 }, { t: 'op', node: 0 }, { t: 'num', v: 20 }, { t: 'op', node: 1 }, { t: 'num', v: 5 }],
    nodes: [
      { id: 0, op: '-', left: { leaf: 0 }, right: { leaf: 2 }, value: 28 },
      { id: 1, op: '+', left: { node: 0 }, right: { leaf: 4 }, value: 33 },
    ],
    root: 1, answer: 33, mode: 'step',
  };
}
function plainSpec(itemId: string, step: MathStep): MathExerciseSpec {
  return {
    ...base(itemId, step), game: 'round', timerKey: 'rounding', n: 47, places: [10],
    parts: [{ kind: 'number', key: 'p10', answer: 50 }],
  };
}
function tableSpec(): TableSpec {
  return {
    itemId: 'f-3x7', step: 'fact-type', seed: 1, game: 'table', timerKey: 'table', form: 'row', rows: [3],
    cols: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], blanks: [[3, 7], [3, 8], [3, 9]], answers: [21, 24, 27],
  };
}

const total = (d: Drop[]) => d.reduce((a, x) => a + x.count, 0);

describe('drop tiers of the phase-2 levels (gameplay §3.4, translated to the pedagogy ids)', () => {
  it.each<[string, number]>([
    // valley / towers additions
    ['m-add.7', 2], ['m-sub.7', 2], ['m-add.8', 3], ['m-sub.8', 3],
    ['m-mul.5', 4], ['m-mul.6', 4], ['m-round.1', 1], ['m-round.2', 2], ['m-round.3', 3], ['m-round.4', 3],
    // falls
    ['m-fadd.4', 3], ['m-fsub.1', 2], ['m-cmp.5', 3], ['m-fmix.1', 3], ['m-fadd.5', 4], ['m-fsub.2', 3],
    ['m-cmp.6', 3], ['m-fmix.2', 3], ['m-fadd.6', 4], ['m-cmp.7', 3], ['m-cmp.8', 3],
    // farm
    ['m-rect.1', 1], ['m-rect.2', 1], ['m-rect.3', 2], ['m-rect.4', 2], ['m-rect.5', 3], ['m-rect.6', 3], ['m-rect.7', 3], ['m-rect.8', 3],
    // temple
    ['m-poly.1', 1], ['m-poly.2', 1], ['m-poly.3', 1], ['m-poly.4', 2], ['m-poly.5', 2], ['m-poly.6', 2],
    ['m-poly.7', 3], ['m-poly.8', 3], ['m-poly.9', 3],
    // village
    ['m-ops.1', 3], ['m-ops.2', 3], ['m-ops.3', 4], ['m-ops.4', 4], ['m-ops.5', 4],
    ['m-word.1', 4], ['m-word.2', 4], ['m-word.3', 4], ['m-word.4', 4], ['m-word.5', 4], ['m-word.6', 4],
    // the table corner fact is group A
    ['f-10x10', 0],
  ])('%s → %i', (id, t) => {
    expect(mathLevelTier(item(id))).toBe(t);
  });

  it('phase-1 tiers are unchanged', () => {
    const old: Record<string, number> = {
      'm-add.1': 0, 'm-add.3': 1, 'm-add.5': 2, 'm-add.6': 2, 'm-sub.6': 2, 'm-mul.1': 2, 'm-mul.2': 3, 'm-mul.4': 4,
      'm-cmp.1': 2, 'm-cmp.4': 3, 'm-fadd.1': 3, 'm-fadd.3': 4,
    };
    for (const [id, t] of Object.entries(old)) expect(mathLevelTier(item(id)), id).toBe(t);
  });

  it('every catalog skill has a row covering all its levels (no level relies on the past-the-end clamp)', () => {
    for (const it of CAT.items) {
      if (it.kind !== 'math-level') continue;
      expect(MATH_DROP.tierBySkill[it.skill].length, it.id).toBeGreaterThan(it.order);
    }
  });

  it('a later biome never pays less than its parent biome’s cheapest level, and word problems reach diamonds at solo', () => {
    const min = (b: MathBiomeId) => Math.min(...CAT.items.filter((i) => i.kind === 'math-level' && i.biome === b).map(mathLevelTier));
    expect(min('falls')).toBeGreaterThanOrEqual(min('wells'));
    expect(min('village')).toBeGreaterThanOrEqual(3);
    expect(mathTier(item('m-word.6'), wordSpec('m-word.6', 'solo'))).toBe(5);
    expect(mathTier(item('m-word.6'), wordSpec('m-word.6', 'plain'))).toBe(4);
  });
});

describe('drops of the new games', () => {
  it('a word problem pays its tier drop plus a common ×5 (it takes 2–3 exercises’ time)', () => {
    const s = mathState();
    s.biomes.unlocked.push('village');
    s.biomes.current = 'village';
    for (let seed = 1; seed <= 40; seed++) {
      const d = mathDrop(item('m-word.1'), undefined, wordSpec(), s, createRng(seed));
      expect(['gold', 'iron']).toContain(d[0]!.id);
      const common = d.find((x) => COMMON_DROPS.village.some(([b]) => b === x.id));
      expect(common?.count).toBe(MATH_DROP.wordCommon);
    }
    expect(MATH_DROP.wordCommon).toBe(5);
  });

  it('the pickaxe adds +1 to both stacks of a word problem', () => {
    const s = mathState();
    s.biomes.current = 'village';
    const plain = mathDrop(item('m-word.2'), undefined, wordSpec('m-word.2'), s, createRng(3));
    (s.inventory as Record<string, number>).pickaxe = 1;
    const withPick = mathDrop(item('m-word.2'), undefined, wordSpec('m-word.2'), s, createRng(3));
    expect(total(withPick)).toBe(total(plain) + plain.length);
  });

  it('order of operations: the plain tier drop, no extra common', () => {
    const s = mathState();
    s.biomes.current = 'village';
    expect(mathDrop(item('m-ops.3'), undefined, opsSpec('m-ops.3'), s, seq(0.9))).toEqual([{ id: 'iron', count: 1 }]);
  });

  it('every phase-2 catalog level at every step drops something, purely', () => {
    const s: SaveState = mathState();
    const before = structuredClone(s);
    for (const it of CAT.items) {
      if (it.kind !== 'math-level') continue;
      for (const st of ['guided', 'plain', 'solo'] as const) {
        const spec = it.skill === 'word' ? wordSpec(it.id, st) : it.skill === 'ops' ? opsSpec(it.id, st) : plainSpec(it.id, st);
        expect(total(mathDrop(it, undefined, spec, s, createRng(1))), it.id).toBeGreaterThan(0);
      }
    }
    expect(s).toEqual(before);
  });
});

describe('XP of the new skills (gameplay §3.4)', () => {
  it('word problems +4, order of operations +3, the other new skills +2, mul.5–6 +3 like mul.3–4', () => {
    expect(MATH_XP_SKILL).toEqual({ word: 4, ops: 3 });
    for (let n = 1; n <= 6; n++) expect(mathXp(item(`m-word.${n}`))).toBe(4);
    for (let n = 1; n <= 5; n++) expect(mathXp(item(`m-ops.${n}`))).toBe(3);
    for (const id of ['m-mul.5', 'm-mul.6']) expect(mathXp(item(id))).toBe(MATH_XP.hard);
    for (const id of ['m-round.1', 'm-rect.8', 'm-poly.9', 'm-cmp.8', 'm-fadd.6', 'm-fsub.2', 'm-fmix.1', 'm-add.8', 'm-sub.7']) {
      expect(mathXp(item(id)), id).toBe(MATH_XP.level);
    }
    expect(mathXp(item('f-10x10'))).toBe(MATH_XP.fact);
  });

  it('mathXpForId (the id-only form recordMathExercise can use) agrees with mathXp for every catalog item', () => {
    for (const it of CAT.items) expect(mathXpForId(it.id), it.id).toBe(mathXp(it));
    expect(mathXpForId('m-nonsense' as never)).toBe(MATH_XP.level);
  });
});

describe('common drops and ore weights of the new biomes', () => {
  it('every math biome table has wood and the biome’s own blocks; no table lamp; no rare trade block in the new ones', () => {
    for (const b of CAT.biomes) {
      const table = COMMON_DROPS[b.id].map(([id]) => id);
      expect(table, b.id).toContain('wood');
      for (const own of b.blocks) expect(table, `${b.id} ${own}`).toContain(own);
      expect(table, b.id).not.toContain('number-lamp');
      expect(COMMON_DROPS[b.id].every(([, w]) => w > 0), b.id).toBe(true);
    }
    for (const b of P2) for (const [id] of COMMON_DROPS[b]) expect(RARE_TRADE_BLOCKS, `${b} ${id}`).not.toContain(id);
  });

  it('the signature block is the heaviest entry of each new table', () => {
    const sig: Record<string, string> = { falls: 'cascade-stone', farm: 'hay', temple: 'temple-stone', village: 'market-stall' };
    for (const b of P2) {
      const max = Math.max(...COMMON_DROPS[b].map(([, w]) => w));
      expect(COMMON_DROPS[b].find(([id]) => id === sig[b])![1], b).toBe(max);
    }
  });

  it('ore weights: falls like wells, farm/temple like towers, village like the word island’s last biome', () => {
    expect(ORE.weights.falls).toEqual(ORE.weights.wells);
    expect(ORE.weights.farm).toEqual(ORE.weights.towers);
    expect(ORE.weights.temple).toEqual(ORE.weights.towers);
    expect(ORE.weights.village).toEqual(ORE.weights.fire);
  });

  it('a diamond-ore spot is never more likely than on the richest phase-1 biome', () => {
    const share = (w: Partial<Record<string, number>>): number => {
      const all = Object.values(w).reduce<number>((a, x) => a + (x ?? 0), 0);
      return (w['diamond-ore'] ?? 0) / all;
    };
    const cap = Math.max(...(['fire', 'caves', 'wells'] as const).map((b) => share(ORE.weights[b])));
    for (const b of P2) expect(share(ORE.weights[b]), b).toBeLessThanOrEqual(cap);
  });
});

describe('the table game never fast-tracks (a row challenge is fact by fact)', () => {
  it('isMathFastTrack is false for a perfect, instant table challenge', () => {
    const o: MathOutcome = { spec: tableSpec(), correct: true, timeMs: 100, timedOut: false, wrongEntries: 0, revealed: false, helpUsed: false, replayed: false };
    expect(isMathFastTrack(o, newProgress(NOW), 60_000)).toBe(false);
  });

  it('a quick first word problem can still fast-track', () => {
    const o: MathOutcome = { spec: wordSpec(), correct: true, timeMs: 10_000, timedOut: false, wrongEntries: 0, revealed: false, helpUsed: false, replayed: false };
    expect(isMathFastTrack(o, newProgress(NOW), 60_000)).toBe(true);
  });
});
