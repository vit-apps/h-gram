/**
 * The math ladders: one LevelDef per skill level (math-expert, M1).
 * Source of truth for the content: design/specs/math-ladders.md (one row there = one LevelDef here).
 *
 * `id`, `skill`, `order` and `biome` are what core and UI code may rely on. `params` is the generator's
 * input (besides the seed); `guided` overrides params at the guided step; `recovery` is the easier form
 * used by the golden apple for the first level of a skill (later levels recover to the level below).
 */
import type { MathBiomeId, MathLevelId, MathSkill, MathStep, FactStep } from '../core/types';

export type Range = readonly [number, number];

/** Vertical addition / subtraction. */
export interface ColumnParams {
  kind: 'column';
  op: '+' | '-';
  /** Digits of the top number (the longer addend, or the minuend). */
  topDigits: number;
  /** Digits of the bottom number (inclusive range, ≤ topDigits). */
  bottomDigits: Range;
  /** Number of carries (add) or borrows (sub), inclusive. */
  regroup: Range;
  /** add: the top column may carry into a new column. */
  carryOut: boolean;
  /** add: largest allowed sum. */
  maxResult: number;
  /** sub: how many minuend zeros lend (borrow across zero), inclusive; undefined = natural digits. */
  zeroLenders?: Range;
  /** Edge cases mixed in at a share: add exactly 100,000; sub from a round minuend (10000…100000). */
  edge?: { kind: 'sum-100000' | 'round-minuend'; share: number };
}

/** Generator parameters by kind. Only the column games keep theirs here; the tower, compare and well
 * generators own their tables (TOWER_LEVELS, CMP_LEVEL_PARAMS, FADD_LEVEL_PARAMS), keyed by level id. */
export type LevelParams = ColumnParams;

export interface LevelDef {
  id: MathLevelId;
  skill: MathSkill;
  /** 0-based position in its skill's list. */
  order: number;
  biome: MathBiomeId;
  /** Column levels (add, sub): the generator input. Absent for mul/cmp/fadd (see LevelParams). */
  params?: LevelParams;
  /** Overrides at the guided step (sub.4: the double borrow without a zero first). */
  guided?: Partial<LevelParams>;
  /** First level of a skill only: the easier golden-apple form. */
  recovery?: LevelParams;
}

const col = (op: '+' | '-', topDigits: number, bottomDigits: Range, regroup: Range,
  extra: Partial<ColumnParams> = {}): ColumnParams =>
  ({ kind: 'column', op, topDigits, bottomDigits, regroup, carryOut: false, maxResult: 100000, ...extra });

/** Every level of every skill, easiest first (see math-ladders.md §2–§6). */
export const MATH_LEVELS: Record<MathSkill, LevelDef[]> = {
  add: [
    { id: 'add.1', skill: 'add', order: 0, biome: 'quarry', params: col('+', 2, [1, 2], [0, 0], { maxResult: 99 }),
      recovery: col('+', 2, [1, 1], [0, 0], { maxResult: 99 }) },
    { id: 'add.2', skill: 'add', order: 1, biome: 'quarry', params: col('+', 2, [1, 2], [1, 1], { maxResult: 99 }) },
    { id: 'add.3', skill: 'add', order: 2, biome: 'quarry', params: col('+', 3, [2, 3], [1, 1], { maxResult: 999 }) },
    { id: 'add.4', skill: 'add', order: 3, biome: 'quarry', params: col('+', 3, [2, 3], [2, 3], { carryOut: true, maxResult: 1998 }) },
    { id: 'add.5', skill: 'add', order: 4, biome: 'canyon', params: col('+', 4, [3, 4], [1, 4], { carryOut: true, maxResult: 19998 }) },
    { id: 'add.6', skill: 'add', order: 5, biome: 'valley',
      params: col('+', 5, [3, 5], [2, 5], { maxResult: 100000, edge: { kind: 'sum-100000', share: 0.03 } }) },
  ],
  sub: [
    { id: 'sub.1', skill: 'sub', order: 0, biome: 'canyon', params: col('-', 2, [1, 2], [0, 0]),
      recovery: col('-', 2, [1, 1], [0, 0]) },
    { id: 'sub.2', skill: 'sub', order: 1, biome: 'canyon', params: col('-', 2, [1, 2], [1, 1]) },
    { id: 'sub.3', skill: 'sub', order: 2, biome: 'canyon', params: col('-', 3, [2, 3], [1, 1], { zeroLenders: [0, 0] }) },
    { id: 'sub.4', skill: 'sub', order: 3, biome: 'canyon', params: col('-', 3, [2, 3], [2, 2], { zeroLenders: [1, 1] }),
      guided: { zeroLenders: [0, 0] } },
    { id: 'sub.5', skill: 'sub', order: 4, biome: 'valley', params: col('-', 4, [3, 4], [1, 3]) },
    { id: 'sub.6', skill: 'sub', order: 5, biome: 'valley',
      params: col('-', 5, [3, 5], [2, 5], { zeroLenders: [1, 4], edge: { kind: 'round-minuend', share: 0.1 } }) },
  ],
  mul: [
    { id: 'mul.1', skill: 'mul', order: 0, biome: 'towers' },
    { id: 'mul.2', skill: 'mul', order: 1, biome: 'towers' },
    { id: 'mul.3', skill: 'mul', order: 2, biome: 'towers' },
    { id: 'mul.4', skill: 'mul', order: 3, biome: 'towers' },
  ],
  cmp: [
    { id: 'cmp.1', skill: 'cmp', order: 0, biome: 'wells' },
    { id: 'cmp.2', skill: 'cmp', order: 1, biome: 'wells' },
    { id: 'cmp.3', skill: 'cmp', order: 2, biome: 'wells' },
    { id: 'cmp.4', skill: 'cmp', order: 3, biome: 'wells' },
  ],
  fadd: [
    { id: 'fadd.1', skill: 'fadd', order: 0, biome: 'wells' },
    { id: 'fadd.2', skill: 'fadd', order: 1, biome: 'wells' },
    { id: 'fadd.3', skill: 'fadd', order: 2, biome: 'wells' },
  ],
};

/** All levels, skill by skill, easiest first. */
export const ALL_LEVELS: readonly LevelDef[] = (Object.keys(MATH_LEVELS) as MathSkill[]).flatMap((s) => MATH_LEVELS[s]);

const BY_ID = new Map<string, LevelDef>(ALL_LEVELS.map((d) => [d.id, d]));

/** The level def for 'add.3'; undefined for an unknown id. */
export function levelDef(id: string): LevelDef | undefined {
  return BY_ID.get(id);
}

/** The column params for (level, step): the guided override merged in. Throws for a non-column level. */
export function columnParamsFor(def: LevelDef, step: MathStep | FactStep): ColumnParams {
  if (!def.params) throw new Error(`math: ${def.id} has no column params`);
  return step === 'guided' && def.guided ? { ...def.params, ...def.guided } : def.params;
}

/**
 * Golden-apple column form (always played at guided): the guided params of the level one below in
 * the same skill, or the dedicated easier form of the first level. Progress stays keyed by the item.
 */
export function recoveryColumnParams(def: LevelDef): ColumnParams {
  const below = MATH_LEVELS[def.skill][def.order - 1];
  if (below) return columnParamsFor(below, 'guided');
  if (!def.recovery) throw new Error(`math: no recovery form for ${def.id}`);
  return def.recovery;
}
