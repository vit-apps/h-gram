/**
 * An inline math catalog shaped like gameplay §1 (not src/math, so core tests don't depend on M1's timing),
 * plus small state helpers for the math-island core tests (C3).
 */
import type {
  FactGroup, FactItemId, ItemProgress, MathBiomeDef, MathBiomeId, MathCatalog, MathFactItem, MathItem, MathLevelId,
  MathLevelItem, MathSkill, SaveState,
} from '../../../src/core/types';
import { createInitialState } from '../../../src/core/state';
import { switchIsland } from '../../../src/core/islands';
import { DAY, NOW, WORLD } from './fixtures';

export const LEVELS: Record<MathBiomeId, MathLevelId[]> = {
  quarry: ['add.1', 'add.2', 'add.3', 'add.4'],
  canyon: ['sub.1', 'sub.2', 'sub.3', 'sub.4', 'add.5'],
  valley: ['add.6', 'sub.5', 'sub.6'],
  towers: ['mul.1', 'mul.2', 'mul.3', 'mul.4'],
  wells: ['cmp.1', 'cmp.2', 'cmp.3', 'cmp.4', 'fadd.1', 'fadd.2', 'fadd.3'],
  // phase 2 biomes: not in the phase-1 fixture catalog
  falls: [], farm: [], temple: [], village: [],
};

export const BIOMES: MathBiomeDef[] = [
  { id: 'quarry', order: 0, unlocks: ['canyon'], levels: LEVELS.quarry, factGroup: 'A', blocks: ['number-stone', 'terracotta'], rewardSkin: 'digit-miner' },
  { id: 'canyon', order: 1, unlocks: ['valley'], levels: LEVELS.canyon, factGroup: 'B', blocks: ['rock-band'], rewardSkin: 'canyon-ranger' },
  { id: 'valley', order: 2, unlocks: ['towers', 'wells'], levels: LEVELS.valley, factGroup: 'C', blocks: ['rail'], rewardSkin: 'rail-rider' },
  { id: 'towers', order: 3, unlocks: [], levels: LEVELS.towers, blocks: ['beam', 'slate', 'brick'], rewardSkin: 'tower-builder' },
  { id: 'wells', order: 4, unlocks: [], levels: LEVELS.wells, blocks: ['well-stone', 'water-glass', 'glass'], rewardSkin: 'well-keeper' },
];

function groupOf(a: number, b: number): FactGroup {
  if ([a, b].some((x) => x === 2 || x === 5 || x === 10)) return 'A';
  if ([a, b].some((x) => x === 3 || x === 4)) return 'B';
  return 'C';
}

export function facts(): MathFactItem[] {
  const out: MathFactItem[] = [];
  for (let a = 2; a <= 9; a++) for (let b = a; b <= 9; b++) out.push({ kind: 'math-fact', id: `f-${a}x${b}` as FactItemId, a, b, group: groupOf(a, b) });
  for (let n = 2; n <= 9; n++) out.push({ kind: 'math-fact', id: `f-10x${n}` as FactItemId, a: 10, b: n, group: 'A' });
  return out;
}

export function levelItems(): MathLevelItem[] {
  const out: MathLevelItem[] = [];
  for (const b of BIOMES) {
    for (const level of b.levels) {
      const [skill, n] = level.split('.') as [MathSkill, string];
      out.push({ kind: 'math-level', id: `m-${level}`, skill, level, biome: b.id, order: Number(n) - 1 });
    }
  }
  return out;
}

export const CAT: MathCatalog = { items: [...levelItems(), ...facts()], biomes: BIOMES };

export const item = (id: string): MathItem => {
  const it = CAT.items.find((i) => i.id === id);
  if (!it) throw new Error(`no item ${id}`);
  return it;
};
export const factsOf = (g: FactGroup) => CAT.items.filter((i): i is MathFactItem => i.kind === 'math-fact' && i.group === g);

/** A fresh save with the child on the math island (first visit done). */
export function mathState(now = NOW): SaveState {
  const s = createInitialState(now, structuredClone(WORLD));
  switchIsland(s, 'math', () => structuredClone(WORLD));
  return s;
}

/** Progress at `level` (default learned), seen and answered right 4 times, next review tomorrow. */
export function prog(level = 2, extra: Partial<ItemProgress> = {}): ItemProgress {
  return { level, box: 1, due: NOW + DAY, streak: 0, seen: 4, correct: 4, wrong: 0, lastSeen: NOW, ...extra };
}

export function learn(s: SaveState, ids: readonly string[], level = 2, extra: Partial<ItemProgress> = {}): void {
  for (const id of ids) s.progress[id] = prog(level, extra);
}

export const levelIds = (b: MathBiomeId) => LEVELS[b].map((l) => `m-${l}`);
