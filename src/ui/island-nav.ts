/**
 * Island navigation, pure (screens-dev U6; gameplay §5): what the map's tabs and paths show for either island,
 * where the world's buttons lead on each island, and the goal chip text. No DOM; everything takes the save and the
 * content catalogs as parameters, so it is equally right for the island the child is on and for the parked one.
 *
 * The save keeps the island the child is on at the top level and the other under `parked` (ADR-0045). Core rules
 * (bossReady, bossProgress, ...) read the top level, so for any island we build a read-only "view": a SaveState whose
 * top level IS that island. Views share every shared field by reference and must never be mutated.
 */
import type { AppCtx, BossKind, ScreenId } from '../app/contracts';
import { createIslandState, islandOf } from '../core/islands';
import { nextGoal, nextMathGoal } from '../core/goals';
import type { Goal } from '../core/goals';
import { tutorialStep } from '../core/explore';
import { mathBossProgress, mathBossReady } from '../core/math-progression';
import { mathOrderReady } from '../core/math-order';
import { bossProgress, bossReady } from '../core/progression';
import { villagerList } from '../core/quests';
import { FAST_MOB } from '../core/timer';
import type {
  AnyBiomeId, BiomeDef, ContentItem, IslandId, IslandState, MathBiomeDef, MathCatalog, Recipe, SaveState,
} from '../core/types';
import { BIOME_NAMES, BOSS_FEMININE, BOSS_NAMES, MATH_NAV } from '../i18n/he-game';
import { describeGoal } from './goal-view';
import type { GoalView } from './goal-view';

/** Everything the pure helpers need besides the save. */
export interface NavData {
  words: readonly ContentItem[];
  wordBiomes: readonly BiomeDef[];
  math: MathCatalog;
}

/** The catalogs of both islands, read live from the app context. */
export function navData(ctx: Pick<AppCtx, 'content' | 'math'>): NavData {
  return { words: ctx.content.all(), wordBiomes: ctx.content.biomes(), math: ctx.math.catalog() };
}

// ───────────── island views ─────────────

/** The island-state fields of the top level, as live references. */
function topLevel(state: SaveState): IslandState {
  return { world: state.world, biomes: state.biomes, night: state.night, events: state.events, explore: state.explore, orderDay: state.orderDay };
}

/**
 * A SaveState whose top level is island `id` (read-only!). The current island's view is the state itself.
 * Null for an island that was never visited, unless `fresh` asks for the fresh island (a map preview).
 * `biome` overrides the island's current biome in the view (to ask "boss progress of that biome").
 */
export function islandView(state: SaveState, id: IslandId, biome?: AnyBiomeId, fresh = false): SaveState | null {
  let isl = islandOf(state, id);
  if (!isl) {
    if (!fresh) return null;
    isl = createIslandState(id, state.world);
  }
  if (id === state.currentIsland && biome === undefined) return state;
  const parked: SaveState['parked'] = {};
  if (id !== state.currentIsland) parked[state.currentIsland] = topLevel(state);
  const biomes = biome === undefined ? isl.biomes : { ...isl.biomes, current: biome };
  return { ...state, ...isl, biomes, currentIsland: id, parked };
}

// ───────────── the tabs ─────────────

export type IslandDot = 'boss' | 'night' | 'new';
export const DOT_ICON: Record<IslandDot, string> = { boss: '🔥', night: '🌙', new: '✨' };

export interface IslandStatus {
  island: IslandId;
  visited: boolean;
  current: boolean;
  /** boss ready, a night waiting, or "new" (never visited, so nothing else applies). */
  dots: IslandDot[];
}

/** Is the island's boss ready, read with the island's own rules. `view` has that island at the top level. */
function bossReadyIn(view: SaveState, id: IslandId, data: NavData): boolean {
  return id === 'math' ? mathBossReady(view, data.math) : bossReady(view, data.words as ContentItem[], data.wordBiomes);
}

export function islandStatus(state: SaveState, id: IslandId, data: NavData): IslandStatus {
  const current = id === state.currentIsland;
  const view = islandView(state, id);
  if (!view) return { island: id, visited: false, current, dots: ['new'] };
  const dots: IslandDot[] = [];
  if (bossReadyIn(view, id, data)) dots.push('boss');
  if (view.night.active && view.night.mobs.length > 0) dots.push('night');
  return { island: id, visited: true, current, dots };
}

// ───────────── the path ─────────────

export interface PathNode {
  id: AnyBiomeId;
  unlocked: boolean;
  /** The island's current biome (where the next round happens). */
  current: boolean;
  beaten: boolean;
  /** Boss progress: learned steps (words) over what the boss needs. */
  ready: number;
  needed: number;
  pct: number;
}

export interface IslandPath {
  island: IslandId;
  /** The biomes in a line, in play order. */
  line: PathNode[];
  /** The branches opened by one boss (math: towers and wells); empty on the word island. */
  fork: PathNode[];
}

/** Boss progress of `biome` on island `id` (a never-visited island counts as fresh). */
function biomeProgress(state: SaveState, id: IslandId, biome: AnyBiomeId, data: NavData): { ready: number; needed: number } {
  const view = islandView(state, id, biome, true);
  if (!view) return { ready: 0, needed: 0 };
  const p = id === 'math' ? mathBossProgress(view, data.math) : bossProgress(view, data.words as ContentItem[], data.wordBiomes);
  return { ready: Math.min(p.ready, p.needed), needed: p.needed };
}

/** Math biomes that are the branches of a fork (opened together by one boss), and the rest in a line, each by `order`. */
function splitMathBiomes(biomes: readonly MathBiomeDef[]): { line: MathBiomeDef[]; fork: MathBiomeDef[] } {
  const byOrder = (a: MathBiomeDef, b: MathBiomeDef) => a.order - b.order;
  const forkIds = new Set<string>();
  for (const b of biomes) if (b.unlocks.length > 1) for (const u of b.unlocks) forkIds.add(u);
  const sorted = [...biomes].sort(byOrder);
  return { line: sorted.filter((b) => !forkIds.has(b.id)), fork: sorted.filter((b) => forkIds.has(b.id)) };
}

export function islandPath(state: SaveState, id: IslandId, data: NavData): IslandPath {
  const isl = islandOf(state, id) ?? createIslandState(id, state.world);
  const node = (biome: AnyBiomeId): PathNode => {
    const { ready, needed } = biomeProgress(state, id, biome, data);
    return {
      id: biome,
      unlocked: isl.biomes.unlocked.includes(biome),
      current: isl.biomes.current === biome,
      beaten: isl.biomes.bossesBeaten.includes(biome),
      ready,
      needed,
      pct: needed === 0 ? 0 : Math.min(1, ready / needed),
    };
  };
  if (id === 'word') {
    return { island: id, line: [...data.wordBiomes].sort((a, b) => a.order - b.order).map((b) => node(b.id)), fork: [] };
  }
  const { line, fork } = splitMathBiomes(data.math.biomes);
  return { island: id, line: line.map((b) => node(b.id)), fork: fork.map((b) => node(b.id)) };
}

// ───────────── where the world's buttons lead ─────────────

export interface IslandRoutes {
  /** The ⛏ button and a mining goal. */
  mine: ScreenId;
  boss: ScreenId;
  /** The villager (word: the list quest; math: the builder's daily order). */
  villager: ScreenId;
  /** A glowing rock (word: a 3-word mini round; math: the minecart ride). */
  ore: ScreenId;
}

export const ISLAND_ROUTES: Record<IslandId, IslandRoutes> = {
  word: { mine: 'mining', boss: 'boss', villager: 'quest', ore: 'mining' },
  math: { mine: 'math-mining', boss: 'math-boss', villager: 'math-order', ore: 'math-ride' },
};

/** The routes of the island the child is on, read live. */
export const routesOf = (state: Pick<SaveState, 'currentIsland'>): IslandRoutes => ISLAND_ROUTES[state.currentIsland];

/** Fast (timed) creatures approach at this speed (blocks/s) instead of NIGHT_APPROACH.speed. */
export const FAST_APPROACH_SPEED: number = FAST_MOB.approachSpeed;

/** The boss of the island the child is on is awake. */
export function bossIsReady(state: SaveState, data: NavData): boolean {
  return bossReadyIn(state, state.currentIsland, data);
}

/** The villager has something for the child: a list quest (word) or the builder's order (math). */
export function villagerHere(state: SaveState, now: number): boolean {
  return state.currentIsland === 'math' ? mathOrderReady(state, now) : villagerList(state) !== null;
}

/**
 * The first-steps hint of the world screen. Only the word island teaches walking and building: a child who has
 * learned that does not meet it again on the math island, and its goal chip is never hidden behind a tutorial.
 */
export function tutorialFor(state: SaveState): 'walk' | 'ring' | null {
  return state.currentIsland === 'math' ? null : tutorialStep(state);
}

// ───────────── the goal chip ─────────────

const ROUTE_FIX: Partial<Record<ScreenId, ScreenId>> = { boss: 'math-boss', mining: 'math-mining', quest: 'math-order' };

/** The math island's goal chip. Shared kinds (rest, night, craft, ore) reuse the word chip; the rest speak math. */
export function describeMathGoal(
  goal: Goal, boss: BossKind, biome: AnyBiomeId, progress: { ready: number; needed: number },
): GoalView {
  const bossName = BOSS_NAMES[boss];
  const fem = BOSS_FEMININE.has(boss);
  switch (goal.kind) {
    case 'boss':
      return { kind: 'boss', icon: '🐉', text: describeGoal(goal, boss).text, route: 'math-boss', target: 'boss' };
    case 'quest':
      return { kind: 'quest', icon: '📜', text: MATH_NAV.goal.builder, route: 'math-order', target: 'quest' };
    case 'boss-progress': {
      const text = progress.ready === 0
        ? MATH_NAV.goal.mineIn(BIOME_NAMES[biome])
        : goal.missing <= 1 ? MATH_NAV.goal.bossAlmost(bossName, fem) : MATH_NAV.goal.bossProgress(bossName, progress.ready, progress.needed, fem);
      return { kind: 'boss-progress', icon: '⛏', text, route: 'math-mining', target: 'mine' };
    }
    case 'mine':
      return { kind: 'mine', icon: '⛏', text: MATH_NAV.goal.mineIn(BIOME_NAMES[biome]), route: 'math-mining', target: 'mine' };
    default: {
      // rest, night, craft, ore, collect, event: the shared goal; a word-island route becomes its math twin
      const v = describeGoal(goal, boss);
      const fixed = ROUTE_FIX[v.route];
      return fixed ? { ...v, route: fixed } : v;
    }
  }
}

/** The goal chip for the island the child is on (read-only). */
export function goalFor(state: SaveState, data: NavData, recipes: readonly Recipe[], now: number, boss: BossKind): GoalView {
  if (state.currentIsland !== 'math') {
    return describeGoal(nextGoal(state, data.words as ContentItem[], data.wordBiomes, recipes, now), boss);
  }
  const goal = nextMathGoal(state, data.math, now, recipes);
  const progress = mathBossProgress(state, data.math);
  return describeMathGoal(goal, boss, state.biomes.current, { ready: progress.ready, needed: progress.needed });
}
