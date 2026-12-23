/**
 * Math phase 2 gates (math-phase2-gameplay §3.2–§3.3): the diamond-pickaxe jump challenge ("too easy") and the
 * awakened boss (a rematch when new levels appear in a beaten biome). game-designer, task C-GATES.
 * Pure: the math catalog is passed in. Every function reads the MATH island through islandOf, so it works from
 * either island (the map, parents). See design/specs/game-rules-tuning.md ("Math phase 2: gates").
 */
import type {
  IslandState, ItemProgress, MathBiomeDef, MathBiomeId, MathCatalog, MathExerciseRef, MathItem, MathLevelId,
  MathLevelItem, MathLevelItemId, Rng, SaveState,
} from './types';
import { MATH_LADDER } from './types';
import { islandOf } from './islands';
import { INTERVALS_MS, LEARNED_LEVEL, newProgress } from './mastery';
import { MATH_BOSS, mathBossPlan } from './math-progression';
import { BOSS } from './progression';
import { addInv } from './economy';
import { todayKey } from './state';

export const JUMP = {
  /** Exercises: one per hardest level of the biome, at solo, timed by the normal fuse, hearts not at stake. */
  size: 5,
  /** 4 or 5 right: every level whose exercise was right is learned (level 2, box 1); the boss becomes ready. */
  passAt: 4,
  /** Once per biome per local day; a failed try reopens after one finished round in that biome. */
} as const;

export const REMATCH = {
  /** The rematch fight: 6 exercises, at least this many from the new levels; win at 4. */
  fromNew: 3,
  /** At most this many new-level slots, so the rematch still opens with the biome's old (easier) content. */
  maxNew: 4,
  fightSize: 6,
  reward: { emerald: 2, apple: 1 },
} as const;

/**
 * The levels each biome's FIRST boss covered (phase 1, plan 2026-12-21). Levels appended later (append-only rule)
 * are "new" and awaken a beaten boss. A biome missing here was born in phase 2: its first boss covers every level.
 * A future phase that grows a biome again extends this table (and its rematch bookkeeping) in an ADR.
 */
export const BOSS_COVERED: Partial<Record<MathBiomeId, readonly MathLevelId[]>> = {
  quarry: ['add.1', 'add.2', 'add.3', 'add.4'],
  canyon: ['sub.1', 'sub.2', 'sub.3', 'add.5', 'sub.4'],
  valley: ['add.6', 'sub.5', 'sub.6'],
  towers: ['mul.1', 'mul.2', 'mul.3', 'mul.4'],
  wells: ['cmp.1', 'fadd.1', 'cmp.2', 'fadd.2', 'cmp.3', 'cmp.4', 'fadd.3'],
};

// ───────────── helpers ─────────────

const QUIET_NIGHT: IslandState['night'] = { active: false, mobs: [], lastNightDay: null, pendingMisses: [], fast: [] };
type MathIsland = Pick<IslandState, 'biomes' | 'night' | 'explore'>;

/** The math island; a never-visited island reads as a fresh one (quarry, no rounds). */
function mathIsland(state: SaveState): MathIsland {
  return islandOf(state, 'math') ?? {
    biomes: { unlocked: ['quarry'], current: 'quarry', bossesBeaten: [] },
    night: QUIET_NIGHT,
    explore: { drops: [], ores: [], nextId: 1, oreDay: null, oreSpawnsToday: 0, miningRoundsDone: 0, tutorial: { walk: false, ring: false, skipped: false } },
  };
}

const levelItemId = (l: MathLevelId) => `m-${l}` as MathLevelItemId;
const isLevel = (i: MathItem): i is MathLevelItem => i.kind === 'math-level';
const learned = (p: ItemProgress | undefined) => (p?.level ?? 0) >= LEARNED_LEVEL;
/** The phase-1 boss readiness rule for one level item: learned and answered right at least twice. */
const bossOk = (p: ItemProgress | undefined) => learned(p) && (p?.correct ?? 0) >= MATH_BOSS.minCorrect;

function defOf(cat: MathCatalog, biome: MathBiomeId): MathBiomeDef | undefined {
  return cat.biomes.find((b) => b.id === biome);
}

/** The biome's levels that exist as level items in the catalog, in the biome's list order (easy → hard). */
function catalogLevels(cat: MathCatalog, biome: MathBiomeId): { level: MathLevelId; item: MathLevelItem }[] {
  const def = defOf(cat, biome);
  if (!def) return [];
  const out: { level: MathLevelId; item: MathLevelItem }[] = [];
  for (const level of def.levels) {
    const item = cat.items.find((i): i is MathLevelItem => isLevel(i) && i.level === level);
    if (item) out.push({ level, item });
  }
  return out;
}

const roundsDone = (m: MathIsland) => m.explore?.miningRoundsDone ?? 0;

function newSeed(rng: Rng, used: Set<number>): number {
  let s = rng.int(1, 2 ** 31 - 2);
  while (used.has(s)) s = s === 2 ** 31 - 2 ? 1 : s + 1;
  used.add(s);
  return s;
}

/** The fight step of a level item: its own step, never below 'plain' (MATH_BOSS.minFightStep). */
function fightStep(p: ItemProgress | undefined): MathExerciseRef['step'] {
  const i = Math.max(MATH_BOSS.minFightStep, Math.min(MATH_LADDER.length - 1, p?.level ?? 0));
  return MATH_LADDER[i] as MathExerciseRef['step'];
}

// ───────────── the jump challenge ─────────────

/**
 * The jump's 5 levels: the top of each skill in turn, starting from the skill of the biome's last (hardest) level,
 * so a two-skill biome tests both (towers: round.4, mul.6, round.3, mul.5, round.2). A biome with fewer than 5
 * levels repeats from its hardest. Returned easy → hard (biome list order). [] for a biome without level items.
 */
export function jumpLevels(cat: MathCatalog, biome: MathBiomeId): MathLevelId[] {
  const levels = catalogLevels(cat, biome);
  if (levels.length === 0) return [];
  const bySkill = new Map<string, MathLevelId[]>();
  for (const { level, item } of [...levels].reverse()) {
    const list = bySkill.get(item.skill) ?? [];
    list.push(level);
    bySkill.set(item.skill, list);
  }
  const ranked: MathLevelId[] = [];
  const queues = [...bySkill.values()].map((q) => [...q]);
  while (queues.some((q) => q.length > 0)) {
    for (const q of queues) {
      const next = q.shift();
      if (next) ranked.push(next);
    }
  }
  const picked: MathLevelId[] = [];
  for (let i = 0; picked.length < JUMP.size; i++) picked.push(ranked[i % ranked.length] as MathLevelId);
  const pos = (l: MathLevelId) => levels.findIndex((x) => x.level === l);
  return picked.sort((a, b) => pos(a) - pos(b));
}

/**
 * The jump is offered on an unlocked, not-yet-beaten biome that has level items and whose levels are not all
 * boss-ready yet. One try per biome per local day; a failed (or abandoned) try additionally waits for one finished
 * math round after it. Never for facts: facts are not part of it, and the valley fact gate stays.
 */
export function jumpAvailable(state: SaveState, cat: MathCatalog, biome: MathBiomeId, now: number): boolean {
  const m = mathIsland(state);
  if (!m.biomes.unlocked.includes(biome) || m.biomes.bossesBeaten.includes(biome)) return false;
  const levels = catalogLevels(cat, biome);
  if (levels.length === 0) return false;
  if (levels.every(({ item }) => bossOk(state.progress[item.id]))) return false;
  const last = state.mathGates.jump[biome];
  if (!last) return true;
  if (last.day === todayKey(now)) return false;
  return last.failedAtRound === null || roundsDone(m) > last.failedAtRound;
}

/**
 * The 5 refs (solo, seeded, level items only). Marks today's try as failed at the current round count; a pass in
 * settleJump clears that, so an abandoned try counts as a failed one (closing the app is no free retry).
 */
export function startJump(state: SaveState, cat: MathCatalog, biome: MathBiomeId, rng: Rng, now: number): MathExerciseRef[] {
  const seeds = new Set<number>();
  const refs = jumpLevels(cat, biome).map((l): MathExerciseRef => ({ itemId: levelItemId(l), step: 'solo', seed: newSeed(rng, seeds) }));
  state.mathGates.jump[biome] = { day: todayKey(now), failedAtRound: roundsDone(mathIsland(state)) };
  return refs;
}

/** Raises an item to at least learned + boss-countable. `keepBox`: the missed level keeps its box 0 and due time. */
function lift(state: SaveState, id: MathLevelItemId, now: number, keepBox: boolean): void {
  const p = state.progress[id] ?? newProgress(now);
  const next: ItemProgress = {
    ...p,
    level: Math.max(p.level, LEARNED_LEVEL),
    correct: Math.max(p.correct, MATH_BOSS.minCorrect),
    seen: Math.max(p.seen, 1),
    lastSeen: p.lastSeen || now,
  };
  if (!keepBox && p.box < 1) {
    next.box = 1;
    next.due = now + (INTERVALS_MS[1] as number);
  }
  state.progress[id] = next;
}

/**
 * Settle: results[i] for refs[i] (missing = wrong). Mastery of each exercise is recorded by the flow as usual
 * BEFORE this; this applies the jump. A pass (≥ 4 right):
 *  - every jump level answered right, and every easier biome level the jump did not test, is learned
 *    (level ≥ 2, box ≥ 1, due a day out, ≥ 2 right) and returned in `learned`, biome list order;
 *  - the missed level (4/5) is raised to the boss rule too, so the boss is ready, but keeps box 0 and its
 *    10-minute due time: it is reviewed in the next round and is NOT in `learned`;
 *  - the math island moves to the biome, so mathBossReady is true there (valley still needs its facts).
 * A fail changes no progress and keeps the try marked failed at the current round count.
 */
export function settleJump(state: SaveState, cat: MathCatalog, biome: MathBiomeId, refs: readonly MathExerciseRef[],
  results: readonly boolean[], now: number): { passed: boolean; learned: MathLevelItemId[] } {
  const m = mathIsland(state);
  const right = refs.filter((_, i) => results[i] === true).length;
  const passed = refs.length > 0 && right >= JUMP.passAt;
  if (!passed) {
    state.mathGates.jump[biome] = { day: todayKey(now), failedAtRound: roundsDone(m) };
    return { passed: false, learned: [] };
  }
  const missed = new Set<string>(refs.filter((_, i) => results[i] !== true).map((r) => r.itemId));
  const out: MathLevelItemId[] = [];
  for (const { item } of catalogLevels(cat, biome)) {
    if (missed.has(item.id)) {
      lift(state, item.id, now, true);
    } else {
      lift(state, item.id, now, false);
      out.push(item.id);
    }
  }
  state.mathGates.jump[biome] = { day: state.mathGates.jump[biome]?.day ?? todayKey(now), failedAtRound: null };
  const island = islandOf(state, 'math');
  if (island) island.biomes.current = biome;
  return { passed: true, learned: out };
}

// ───────────── the awakened boss ─────────────

/** Levels of the biome appended after its first boss (not in BOSS_COVERED), in list order, catalog items only. */
export function newLevels(cat: MathCatalog, biome: MathBiomeId): MathLevelId[] {
  const covered = BOSS_COVERED[biome];
  if (!covered) return [];
  return catalogLevels(cat, biome).map((x) => x.level).filter((l) => !covered.includes(l));
}

/**
 * Beaten biomes that now hold new levels the child has not learned (the catalog grew): adds them to
 * mathGates.awakened, in biome order, and returns the ones added by THIS call (for a toast). Never removes: a biome
 * stays awakened while the child learns the new levels, until winRematch. A won rematch never re-awakens.
 */
export function refreshAwakened(state: SaveState, cat: MathCatalog): MathBiomeId[] {
  const m = islandOf(state, 'math');
  if (!m) return [];
  const g = state.mathGates;
  const added: MathBiomeId[] = [];
  for (const def of [...cat.biomes].sort((a, b) => a.order - b.order)) {
    const b = def.id;
    if (!m.biomes.bossesBeaten.includes(b) || g.awakened.includes(b) || g.rematchWon.includes(b)) continue;
    if (newLevels(cat, b).some((l) => !learned(state.progress[levelItemId(l)]))) {
      g.awakened.push(b);
      added.push(b);
    }
  }
  return added;
}

/** The awakened boss is ready under the phase-1 readiness rule for the new levels only (no mobs, hearts ≥ 3). */
export function rematchReady(state: SaveState, cat: MathCatalog, biome: MathBiomeId): boolean {
  const g = state.mathGates;
  if (!g.awakened.includes(biome) || g.rematchWon.includes(biome)) return false;
  const m = mathIsland(state);
  if (!m.biomes.bossesBeaten.includes(biome)) return false;
  if (m.night.active && m.night.mobs.length > 0) return false;
  if (state.hearts < BOSS.minHearts) return false;
  const fresh = newLevels(cat, biome);
  return fresh.length > 0 && fresh.every((l) => bossOk(state.progress[levelItemId(l)]));
}

/**
 * The rematch: the normal boss warm-ups, then 6 exercises. The first are the LAST slots of the biome's phase-1
 * fight (its hardest old content, facts ranked as usual); the rest are new levels spread easy → hard, ending on the
 * hardest one: max(3, min(4, new levels)) slots, repeating when the biome has fewer new levels than that.
 * Does not mutate the state.
 */
export function rematchPlan(state: SaveState, cat: MathCatalog, biome: MathBiomeId, rng: Rng, now: number):
  { warmups: MathExerciseRef[]; fight: MathExerciseRef[] } {
  const view = structuredClone(state);
  const island = islandOf(view, 'math');
  if (island) island.biomes.current = biome;
  const base = mathBossPlan(view, cat, rng, now);

  const fresh = newLevels(cat, biome);
  const k = fresh.length === 0 ? 0 : Math.max(REMATCH.fromNew, Math.min(REMATCH.maxNew, fresh.length));
  const old = base.fight.slice(Math.max(0, base.fight.length - (REMATCH.fightSize - k)));
  const seeds = new Set<number>([...base.warmups, ...base.fight].map((r) => r.seed));
  const picks: MathLevelId[] = [];
  for (let i = 0; i < k; i++) {
    const idx = k === 1 ? fresh.length - 1 : Math.round((i * (fresh.length - 1)) / (k - 1));
    picks.push(fresh[idx] as MathLevelId);
  }
  const newRefs = picks.map((l): MathExerciseRef => ({
    itemId: levelItemId(l), step: fightStep(state.progress[levelItemId(l)]), seed: newSeed(rng, seeds),
  }));
  return { warmups: base.warmups, fight: [...old, ...newRefs] };
}

/** A rematch win: +2 emeralds and an apple, no second skin; the biome leaves `awakened`. Pays once. */
export function winRematch(state: SaveState, biome: MathBiomeId): void {
  const g = state.mathGates;
  if (!g.awakened.includes(biome) || g.rematchWon.includes(biome)) return;
  g.awakened = g.awakened.filter((b) => b !== biome);
  g.rematchWon.push(biome);
  addInv(state, 'emerald', REMATCH.reward.emerald);
  addInv(state, 'apple', REMATCH.reward.apple);
}
