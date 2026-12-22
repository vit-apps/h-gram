/**
 * Math drops, XP and the minecart-ride loot (game-designer, C3; gameplay §3).
 * Pure: results are applied by the caller with applyDrops / addXp. See design/specs/game-rules-tuning.md ("Math island").
 */
import type { FactStep, InventoryId, ItemProgress, MathExerciseSpec, MathItem, MathSkill, MathStep, OreSpot, Rng, SaveState } from './types';
import { FACT_LADDER, MATH_LADDER } from './types';
import type { Drop } from './economy';
import { commonDrop, tierDrop, withPickaxe } from './economy';
import { ORE } from './explore';

export const MATH_DROP = {
  /** Base tier per level, by the level's 0-based order in its skill (gameplay §3.2). Past the end: the last value. */
  tierBySkill: {
    add: [0, 0, 1, 1, 2, 2],
    sub: [0, 0, 1, 1, 2, 2],
    mul: [2, 3, 4, 4],
    cmp: [2, 2, 3, 3],
    fadd: [3, 3, 4],
  } as Record<MathSkill, readonly number[]>,
  tierByGroup: { A: 0, B: 1, C: 2 },
  maxTier: 5,
  /** Vertical exercises with at least this many written digits are "long". */
  longDigits: 6,
  /** A long exercise's common stack (instead of DROP.commonCount 3); at a rare tier it comes on top of the tier drop. */
  longExerciseCommon: 4,
  /** A fact pays half: one common stack of 2, never a rare roll. */
  factCommon: 2,
} as const;

/** XP per correct math answer (shared XP, so weighted against farming quick facts). */
export const MATH_XP = { fact: 1, level: 2, hard: 3 } as const;
/** Level items worth MATH_XP.hard: multiplication from this 0-based order up (mul.3, mul.4). */
const HARD_MUL_FROM = 2;

/** The minecart ride (an ore spot on the math island): 6 facts, untimed. */
export const MATH_RIDE = { size: 6, unitsPer: 2, maxUnits: 3, perfectBonus: ORE.perfectBonus } as const;

/** The §3.2 base tier of an item: per skill level, or per fact group. */
export function mathLevelTier(item: MathItem): number {
  if (item.kind === 'math-fact') return MATH_DROP.tierByGroup[item.group];
  const row = MATH_DROP.tierBySkill[item.skill];
  return row[Math.max(0, Math.min(row.length - 1, item.order))] as number;
}

function stepIndex(spec: MathExerciseSpec, p?: ItemProgress): number {
  const i = spec.game === 'fact' ? FACT_LADDER.indexOf(spec.step as FactStep) : MATH_LADDER.indexOf(spec.step as MathStep);
  return i >= 0 ? i : p?.level ?? 0;
}

/** tier = levelTier + floor(step / 2), capped at 5 (step = the exercise's ladder index: solo / fact-missing = 2). */
export function mathTier(item: MathItem, spec: MathExerciseSpec, p?: ItemProgress): number {
  return Math.min(MATH_DROP.maxTier, mathLevelTier(item) + Math.floor(stepIndex(spec, p) / 2));
}

function isLong(spec: MathExerciseSpec): boolean {
  return (spec.game === 'column' || spec.game === 'tower') && spec.digitsWritten >= MATH_DROP.longDigits;
}

/**
 * Drop for one correct math answer (mining, quest, mob fights use their own rules). Pure; apply with applyDrops.
 * Facts: a common ×2 stack only. Others: the rollDrop tier table at mathTier; a long vertical exercise (≥ 6 written
 * digits) gets its common stack as ×4, or a common ×4 on top of a rare-tier drop. Rare chances use the CURRENT
 * island's night (nightRareFactor). Pickaxe +1 per stack. `p` = the progress when the exercise was shown (only
 * used when the spec's step is unknown).
 */
export function mathDrop(item: MathItem, p: ItemProgress | undefined, spec: MathExerciseSpec, state: SaveState, rng: Rng): Drop[] {
  if (item.kind === 'math-fact') return withPickaxe(state, commonDrop(state, rng, MATH_DROP.factCommon));
  const tier = mathTier(item, spec, p);
  const long = isLong(spec);
  let out = tierDrop(tier, state, rng, long ? MATH_DROP.longExerciseCommon : undefined);
  if (long && tier > 1) out = [...out, ...commonDrop(state, rng, MATH_DROP.longExerciseCommon)];
  return withPickaxe(state, out);
}

/** XP for one correct math answer: fact +1, other levels +2, mul.3–4 +3. */
export function mathXp(item: MathItem): number {
  if (item.kind === 'math-fact') return MATH_XP.fact;
  return item.skill === 'mul' && item.order >= HARD_MUL_FROM ? MATH_XP.hard : MATH_XP.level;
}

/**
 * Loot of the minecart ride (§5.3). Pure. units = ceil(correct / 2), at most 3, +1 at 6/6; each unit is the ore
 * round's per-correct loot (coal ore 2 coal, iron 1 iron, gold 1 gold, diamond ore a diamond at 0.5 else gold);
 * the perfect bonus is +1 of the ore's material. Pickaxe +1 per stack. A 6/6 ride pays exactly a 3/3 ore round.
 */
export function oreRideLoot(ore: Pick<OreSpot, 'block'>, correct: number, state: SaveState, rng: Rng): Drop[] {
  const c = Math.max(0, Math.min(MATH_RIDE.size, Math.floor(correct)));
  const units = Math.min(MATH_RIDE.maxUnits, Math.ceil(c / MATH_RIDE.unitsPer));
  const out: Drop[] = [];
  const add = (id: InventoryId, n: number) => {
    const d = out.find((x) => x.id === id);
    if (d) d.count += n;
    else out.push({ id, count: n });
  };
  const [material, per] = ORE.lootPerCorrect[ore.block];
  for (let i = 0; i < units; i++) {
    if (ore.block === 'diamond-ore') add(rng.next() < ORE.diamondChance ? 'diamond' : 'gold', 1);
    else add(material, per);
  }
  if (c >= MATH_RIDE.size) add(material, MATH_RIDE.perfectBonus);
  return withPickaxe(state, out);
}
