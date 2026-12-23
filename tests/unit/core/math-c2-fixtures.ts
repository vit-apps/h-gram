/**
 * Inline math catalog and spec builders for the C2 tests (math mastery, rounds, outcome, heart points).
 * Mirrors gameplay §1 (biomes, levels, fact groups); it is NOT src/math (core tests never import it).
 *
 * The C2 modules call two functions owned by parallel tasks: timer.expectedMs (C1) and
 * math-progression.openFactGroups (C3). While those are still T1 stubs (they throw PLACEHOLDER(math)),
 * the tests fall back to the spec's own rules below, so C2 is testable on its own; once C1/C3 land,
 * the real functions are used and these tests become integration tests.
 */
import type {
  ColumnSpec, ExerciseSpec, FactGroup, FactItemId, FactSpec, ItemProgress, MathBiomeDef, MathBiomeId, MathCatalog,
  MathExerciseSpec, MathFactItem, MathItemId, MathLevelId, MathLevelItem, MathOutcome, MathSkill, SaveState,
} from '../../../src/core/types';
import { createInitialState } from '../../../src/core/state';
import { createIslandState } from '../../../src/core/islands';
import { newProgress } from '../../../src/core/mastery';
import { NOW, WORLD } from './fixtures';

const BIOME_LEVELS: Record<MathBiomeId, MathLevelId[]> = {
  quarry: ['add.1', 'add.2', 'add.3', 'add.4'],
  canyon: ['sub.1', 'sub.2', 'sub.3', 'sub.4', 'add.5'],
  valley: ['add.6', 'sub.5', 'sub.6'],
  towers: ['mul.1', 'mul.2', 'mul.3', 'mul.4'],
  wells: ['cmp.1', 'cmp.2', 'cmp.3', 'cmp.4', 'fadd.1', 'fadd.2', 'fadd.3'],
  // phase 2 biomes: not in the phase-1 fixture catalog
  falls: [], farm: [], temple: [], village: [],
};

export const TEST_MATH_BIOMES: MathBiomeDef[] = [
  { id: 'quarry', order: 0, unlocks: ['canyon'], levels: BIOME_LEVELS.quarry, factGroup: 'A', blocks: ['number-stone', 'terracotta'], rewardSkin: 'digit-miner' },
  { id: 'canyon', order: 1, unlocks: ['valley'], levels: BIOME_LEVELS.canyon, factGroup: 'B', blocks: ['rock-band'], rewardSkin: 'canyon-ranger' },
  { id: 'valley', order: 2, unlocks: ['towers', 'wells'], levels: BIOME_LEVELS.valley, factGroup: 'C', blocks: ['rail'], rewardSkin: 'rail-rider' },
  { id: 'towers', order: 3, unlocks: [], levels: BIOME_LEVELS.towers, blocks: ['beam', 'slate'], rewardSkin: 'tower-builder' },
  { id: 'wells', order: 4, unlocks: [], levels: BIOME_LEVELS.wells, blocks: ['well-stone', 'water-glass'], rewardSkin: 'well-keeper' },
];

function levelItems(): MathLevelItem[] {
  const out: MathLevelItem[] = [];
  for (const b of TEST_MATH_BIOMES) {
    for (const level of b.levels) {
      const [skill, n] = level.split('.') as [MathSkill, string];
      out.push({ kind: 'math-level', id: `m-${level}`, skill, level, biome: b.id, order: Number(n) - 1 });
    }
  }
  return out;
}

export function groupOf(a: number, b: number): FactGroup {
  if (a === 10 || b === 10 || a === 2 || b === 2 || a === 5 || b === 5) return 'A';
  if (a === 3 || b === 3 || a === 4 || b === 4) return 'B';
  return 'C';
}

function factItems(): MathFactItem[] {
  const out: MathFactItem[] = [];
  for (let a = 2; a <= 9; a++) for (let b = a; b <= 9; b++) out.push({ kind: 'math-fact', id: `f-${a}x${b}`, a, b, group: groupOf(a, b) });
  for (let b = 2; b <= 9; b++) out.push({ kind: 'math-fact', id: `f-10x${b}`, a: 10, b, group: 'A' });
  return out;
}

export const LEVEL_ITEMS = levelItems();
export const FACT_ITEMS = factItems();
export const CAT: MathCatalog = { items: [...LEVEL_ITEMS, ...FACT_ITEMS], biomes: TEST_MATH_BIOMES };

export const levelIdsOf = (biome: MathBiomeId): MathItemId[] => BIOME_LEVELS[biome].map((l) => `m-${l}` as MathItemId);
export const factIdsOf = (g: FactGroup): FactItemId[] => FACT_ITEMS.filter((f) => f.group === g).map((f) => f.id);

/** A fresh save that is on the math island (quarry), as after the first visit. */
export function mathState(now = NOW): SaveState {
  const s = createInitialState(now, WORLD);
  s.parked = { word: { world: s.world, biomes: s.biomes, night: s.night, events: s.events, explore: s.explore, orderDay: s.orderDay } };
  const m = createIslandState('math', WORLD);
  s.world = m.world; s.biomes = m.biomes; s.night = m.night; s.events = m.events; s.explore = m.explore; s.orderDay = m.orderDay;
  s.currentIsland = 'math';
  return s;
}

/** Puts the math island at `biome` with every earlier biome unlocked and beaten. */
export function atBiome(s: SaveState, biome: MathBiomeId): void {
  const order = TEST_MATH_BIOMES.find((b) => b.id === biome)!.order;
  const before = TEST_MATH_BIOMES.filter((b) => b.order < order).map((b) => b.id);
  const fork: MathBiomeId[] = order >= 3 ? ['towers', 'wells'] : [];
  s.biomes.unlocked = [...new Set<MathBiomeId>([...before, biome, ...fork])];
  s.biomes.bossesBeaten = before;
  s.biomes.current = biome;
}

export function prog(over: Partial<ItemProgress> = {}, now = NOW): ItemProgress {
  return { ...newProgress(now), ...over };
}

/** Learned (level 2), on box 1, due tomorrow. */
export const learned = (now = NOW, over: Partial<ItemProgress> = {}): ItemProgress =>
  prog({ level: 2, box: 1, seen: 4, correct: 4, due: now + 86_400_000, lastSeen: now - 60_000, ...over }, now);
/** Seen, below level 2, not due. */
export const inProgress = (now = NOW, level = 0, over: Partial<ItemProgress> = {}): ItemProgress =>
  prog({ level, box: 1, seen: 1 + level * 2, correct: 1 + level * 2, due: now + 86_400_000, lastSeen: now - 60_000, ...over }, now);

export function setProgress(s: SaveState, ids: readonly string[], p: ItemProgress): void {
  for (const id of ids) s.progress[id] = { ...p };
}

// ───────────── spec builders ─────────────

export function colSpec(itemId: MathItemId = 'm-add.1', over: Partial<ColumnSpec> = {}): ColumnSpec {
  return {
    game: 'column', itemId, step: 'guided', seed: 1, timerKey: 'vertical-add', op: '+', operands: [23, 45], answer: 68,
    cols: [{ top: 3, bottom: 5, regroupIn: 0, result: 8 }, { top: 2, bottom: 4, regroupIn: 0, result: 6 }],
    leadingOptional: 0, digitsWritten: 2, regroupings: 0, ...over,
  };
}

export function factSpec(itemId: FactItemId = 'f-2x5', over: Partial<FactSpec> = {}): FactSpec {
  const [a, b] = itemId.slice(2).split('x').map(Number) as [number, number];
  return {
    game: 'fact', itemId, step: 'fact-choose', seed: 1, timerKey: 'fact', a, b, form: 'choose',
    product: a * b, answer: a * b, options: [a * b, a * b + a, a * b + 1], ...over,
  };
}

export function outcome(spec: MathExerciseSpec, over: Partial<MathOutcome> = {}): MathOutcome {
  return { spec, correct: true, timeMs: 30_000, timedOut: false, wrongEntries: 0, revealed: false, helpUsed: false, replayed: false, ...over };
}

// ───────────── spec fallbacks for the parallel tasks' functions ─────────────

export const isPlaceholder = (e: unknown): boolean => e instanceof Error && e.message.includes('PLACEHOLDER(math)');

/** gameplay §4.2 expected(ex), for math specs (the fast-track uses it). */
export function specExpectedMs(ex: ExerciseSpec | MathExerciseSpec): number {
  if (!('game' in ex)) return 15_000;
  switch (ex.game) {
    case 'fact': return 5_000;
    case 'column': return 4_000 + 4_000 * ex.digitsWritten + 3_000 * ex.regroupings;
    case 'tower': return 6_000 + 5_000 * ex.digitsWritten + 3_000 * ex.regroupings;
    case 'compare': return 8_000;
    case 'well': return 15_000 + (ex.form === 'mixed' ? 8_000 : 0);
    default: return 15_000; // phase-2 games (their expected times come with task C-TIMER)
  }
}

/** gameplay §1.2: A always; B on canyon unlock or 70% of A learned; C on valley unlock or 70% of A∪B learned. */
export function specOpenFactGroups(s: SaveState, cat: MathCatalog): FactGroup[] {
  const facts = cat.items.filter((i): i is MathFactItem => i.kind === 'math-fact');
  const share = (gs: FactGroup[]) => {
    const pool = facts.filter((f) => gs.includes(f.group));
    return pool.filter((f) => (s.progress[f.id]?.level ?? 0) >= 2).length / Math.max(1, pool.length);
  };
  const open: FactGroup[] = ['A'];
  const unlocked = (id: MathBiomeId) => (s.biomes.unlocked as string[]).includes(id);
  if (unlocked('canyon') || share(['A']) >= 0.7) open.push('B');
  if (open.includes('B') && (unlocked('valley') || share(['A', 'B']) >= 0.7)) open.push('C');
  else if (unlocked('valley')) open.push('C');
  return open;
}
