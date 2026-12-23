/**
 * The math catalog: biomes, level items and fact items (math-expert, M1; math-ladders.md §3, §8).
 */
import type { FactGroup, FactItemId, MathBiomeDef, MathCatalog, MathFactItem, MathItem, MathLevelItem } from '../core/types';
import { ALL_LEVELS } from './ladders';

/**
 * quarry → canyon → valley → {towers, wells, temple}; towers → farm; wells → falls; village needs farm AND temple
 * (`requires`, in no `unlocks` list). Phase-2 levels are appended to valley and towers (plan 2026-12-23 §A.6).
 */
export const MATH_BIOMES: MathBiomeDef[] = [
  { id: 'quarry', order: 0, unlocks: ['canyon'], levels: ['add.1', 'add.2', 'add.3', 'add.4'], factGroup: 'A',
    blocks: ['number-stone', 'terracotta'], rewardSkin: 'digit-miner' },
  { id: 'canyon', order: 1, unlocks: ['valley'], levels: ['sub.1', 'sub.2', 'sub.3', 'add.5', 'sub.4'], factGroup: 'B',
    blocks: ['rock-band'], rewardSkin: 'canyon-ranger' },
  { id: 'valley', order: 2, unlocks: ['towers', 'wells', 'temple'],
    levels: ['add.6', 'sub.5', 'sub.6', 'add.7', 'sub.7', 'add.8', 'sub.8'], factGroup: 'C',
    blocks: ['rail'], rewardSkin: 'rail-rider' },
  { id: 'towers', order: 3, unlocks: ['farm'],
    levels: ['mul.1', 'mul.2', 'mul.3', 'mul.4', 'mul.5', 'round.1', 'round.2', 'round.3', 'mul.6', 'round.4'],
    blocks: ['beam', 'slate'], rewardSkin: 'tower-builder' },
  { id: 'wells', order: 4, unlocks: ['falls'], levels: ['cmp.1', 'fadd.1', 'cmp.2', 'fadd.2', 'cmp.3', 'cmp.4', 'fadd.3'],
    blocks: ['well-stone', 'water-glass'], rewardSkin: 'well-keeper' },
  // phase 2
  { id: 'falls', order: 5, unlocks: [],
    levels: ['fadd.4', 'fsub.1', 'cmp.5', 'fmix.1', 'fadd.5', 'fsub.2', 'cmp.6', 'fmix.2', 'fadd.6', 'cmp.7', 'cmp.8'],
    blocks: ['cascade-stone', 'water-glass'], rewardSkin: 'falls-diver' },
  { id: 'farm', order: 6, unlocks: [], levels: ['rect.1', 'rect.2', 'rect.3', 'rect.4', 'rect.5', 'rect.6', 'rect.7', 'rect.8'],
    blocks: ['hay', 'fence'], rewardSkin: 'fence-builder' },
  { id: 'temple', order: 7, unlocks: [],
    levels: ['poly.1', 'poly.2', 'poly.3', 'poly.4', 'poly.5', 'poly.6', 'poly.7', 'poly.8', 'poly.9'],
    blocks: ['temple-stone', 'crystal'], rewardSkin: 'beam-keeper' },
  // word.1–6 are the templates W1, W2, W5, W3, W6, W4 (math-phase2-pedagogy §5)
  { id: 'village', order: 8, unlocks: [], requires: ['farm', 'temple'],
    levels: ['ops.1', 'word.1', 'ops.2', 'word.2', 'ops.3', 'word.3', 'ops.4', 'word.4', 'ops.5', 'word.5', 'word.6'],
    blocks: ['market-stall'], rewardSkin: 'village-hero' },
];

const inFactRange = (x: number): boolean => Number.isInteger(x) && x >= 2 && x <= 10;

/** 'f-3x7' for (3, 7) and (7, 3): smaller factor first; the ×10 anchors are 'f-10xN' (phase 2: also 'f-10x10'). */
export function factId(a: number, b: number): FactItemId {
  if (!inFactRange(a) || !inFactRange(b)) {
    throw new RangeError(`math: no fact item for ${a}×${b}`);
  }
  if (a === 10 || b === 10) return `f-10x${a === 10 ? b : a}`;
  return `f-${Math.min(a, b)}x${Math.max(a, b)}`;
}

/** A: any 2 or 5, and the ×10 anchors; B: a 3 or 4 (not A); C: both factors 6–9. */
export function factGroup(a: number, b: number): FactGroup {
  const has = (x: number) => a === x || b === x;
  if (has(2) || has(5) || has(10)) return 'A';
  if (has(3) || has(4)) return 'B';
  return 'C';
}

/**
 * 45 facts: 36 (2..9, a ≤ b) + 8 anchors (10×2..10×9) + 10×10 (phase 2, appended last, group A: the table's
 * corner cell). Stored as a = smaller (10 first for anchors).
 */
export function factItems(): MathFactItem[] {
  const out: MathFactItem[] = [];
  for (let a = 2; a <= 9; a++) {
    for (let b = a; b <= 9; b++) out.push({ kind: 'math-fact', id: factId(a, b), a, b, group: factGroup(a, b) });
  }
  for (let b = 2; b <= 10; b++) out.push({ kind: 'math-fact', id: factId(10, b), a: 10, b, group: 'A' });
  return out;
}

function levelItems(): MathLevelItem[] {
  return ALL_LEVELS.map((d) => ({ kind: 'math-level', id: `m-${d.id}`, skill: d.skill, level: d.id, biome: d.biome, order: d.order }));
}

let cached: MathCatalog | null = null;

/** Items and biomes, as handed to core functions. The same frozen object every call. */
export function mathCatalog(): MathCatalog {
  if (!cached) {
    const items: MathItem[] = [...levelItems(), ...factItems()];
    cached = Object.freeze({
      items: Object.freeze(items.map((i) => Object.freeze(i))),
      biomes: Object.freeze(MATH_BIOMES.map((b) => Object.freeze({ ...b }))),
    });
  }
  return cached;
}
