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
import { jumpAvailable, rematchReady } from '../core/math-gates';
import { tutorialStep } from '../core/explore';
import { mathBossProgress, mathBossReady } from '../core/math-progression';
import { mathOrderReady } from '../core/math-order';
import { bossProgress, bossReady } from '../core/progression';
import { villagerList } from '../core/quests';
import { FAST_MOB } from '../core/timer';
import type {
  AnyBiomeId, BiomeDef, ContentItem, IslandId, IslandState, MathBiomeDef, MathBiomeId, MathCatalog, Recipe, SaveState,
} from '../core/types';
import { BIOME_NAMES, BOSS_FEMININE, BOSS_NAMES, CITADEL_COMMON, MATH_NAV } from '../i18n/he-game';
import { describeGoal } from './goal-view';
import type { GoalTarget, GoalView } from './goal-view';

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
  /** Beaten, but new levels appeared and the boss is back (math, the ✨ dot). */
  awakened: boolean;
  /** The diamond-pickaxe jump challenge is on offer here today (math, read with the core rule). */
  jump: boolean;
  /** Biomes whose bosses must ALL be beaten to open this one (the village); empty for every other biome. */
  requires: AnyBiomeId[];
}

export interface IslandPath {
  island: IslandId;
  /** The biomes in a line before the fork, in play order. */
  line: PathNode[];
  /**
   * The branches that open together (math: towers → farm, wells → falls, temple), one list per branch, each in play
   * order. Empty on the word island.
   */
  lanes: PathNode[][];
  /** Every branch card, lane by lane (the flat form of `lanes`). */
  fork: PathNode[];
  /** Biomes after the branches (math: the village, which needs both the farm and the temple). */
  join: PathNode[];
}

/** Boss progress of `biome` on island `id` (a never-visited island counts as fresh). */
function biomeProgress(state: SaveState, id: IslandId, biome: AnyBiomeId, data: NavData): { ready: number; needed: number } {
  const view = islandView(state, id, biome, true);
  if (!view) return { ready: 0, needed: 0 };
  const p = id === 'math' ? mathBossProgress(view, data.math) : bossProgress(view, data.words as ContentItem[], data.wordBiomes);
  return { ready: Math.min(p.ready, p.needed), needed: p.needed };
}

/**
 * The math island's shape, read from the catalog (never from ids): the trunk follows single `unlocks` while the next
 * biome has no other parent; the biome that opens several is the fork, each of its children starts a lane that follows
 * single unlocks the same way; everything else (a biome with `requires`, or one nothing leads to) joins after the
 * lanes, by `order`. For plan 2026-12-23 §A.6 that is
 * `quarry → canyon → valley ┬ towers → farm ┬ village`, `├ wells → falls ┤`, `└ temple ┘`.
 */
function layoutMath(biomes: readonly MathBiomeDef[]): { line: MathBiomeDef[]; lanes: MathBiomeDef[][]; join: MathBiomeDef[] } {
  const sorted = [...biomes].sort((a, b) => a.order - b.order);
  const byId = new Map<string, MathBiomeDef>(sorted.map((b) => [b.id, b]));
  const parents = (id: string): number => sorted.filter((b) => b.unlocks.includes(id as MathBiomeId)).length + (byId.get(id)?.requires?.length ?? 0);
  const placed = new Set<string>();
  const place = (b: MathBiomeDef): MathBiomeDef => { placed.add(b.id); return b; };
  /** The only child of `b` that can be followed (it exists, is new, and has no other parent). */
  const onlyChild = (b: MathBiomeDef): MathBiomeDef | null => {
    const kids = b.unlocks.map((u) => byId.get(u)).filter((k): k is MathBiomeDef => !!k && !placed.has(k.id));
    const kid = kids.length === 1 && b.unlocks.length === 1 ? kids[0]! : null;
    return kid && parents(kid.id) === 1 ? kid : null;
  };
  const line: MathBiomeDef[] = [];
  const lanes: MathBiomeDef[][] = [];
  const first = sorted[0];
  if (first) {
    let cur: MathBiomeDef = place(first);
    line.push(cur);
    for (let next = onlyChild(cur); next; next = onlyChild(cur)) { cur = place(next); line.push(cur); }
    const kids = cur.unlocks.map((u) => byId.get(u)).filter((k): k is MathBiomeDef => !!k && !placed.has(k.id));
    if (kids.length >= 2) {
      for (const kid of kids) {
        if (placed.has(kid.id) || parents(kid.id) !== 1) continue;
        const lane: MathBiomeDef[] = [place(kid)];
        for (let next = onlyChild(lane[lane.length - 1]!); next; next = onlyChild(lane[lane.length - 1]!)) lane.push(place(next));
        lanes.push(lane);
      }
    }
  }
  return { line, lanes, join: sorted.filter((b) => !placed.has(b.id)) };
}

export function islandPath(state: SaveState, id: IslandId, data: NavData, now: number = Date.now()): IslandPath {
  const isl = islandOf(state, id) ?? createIslandState(id, state.world);
  const defs = new Map<string, MathBiomeDef>(data.math.biomes.map((b) => [b.id, b]));
  const awake = state.mathGates?.awakened ?? [];
  const node = (biome: AnyBiomeId): PathNode => {
    const { ready, needed } = biomeProgress(state, id, biome, data);
    const math = id === 'math';
    return {
      id: biome,
      unlocked: isl.biomes.unlocked.includes(biome),
      current: isl.biomes.current === biome,
      beaten: isl.biomes.bossesBeaten.includes(biome),
      ready,
      needed,
      pct: needed === 0 ? 0 : Math.min(1, ready / needed),
      awakened: math && awake.includes(biome as MathBiomeId),
      jump: math && !!state.mathGates && jumpAvailable(state, data.math, biome as MathBiomeId, now),
      requires: math ? [...(defs.get(biome)?.requires ?? [])] : [],
    };
  };
  if (id === 'word') {
    return { island: id, line: [...data.wordBiomes].sort((a, b) => a.order - b.order).map((b) => node(b.id)), lanes: [], fork: [], join: [] };
  }
  const { line, lanes, join } = layoutMath(data.math.biomes);
  const laneNodes = lanes.map((lane) => lane.map((b) => node(b.id)));
  return { island: id, line: line.map((b) => node(b.id)), lanes: laneNodes, fork: laneNodes.flat(), join: join.map((b) => node(b.id)) };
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

/** The monument each island shows (phase 2): the multiplication-table frame on the math island, the citadel tower on the word island. */
export type MonumentKind = 'table' | 'citadel';
const MONUMENTS: Record<IslandId, { kind: MonumentKind; screen: ScreenId }> = {
  math: { kind: 'table', screen: 'math-table' },
  word: { kind: 'citadel', screen: 'citadel' },
};

/**
 * Where a tap on a monument leads: the actor to walk up to and the screen to open there. Null when the monument is not
 * on this island (a stale tap after an island switch does nothing).
 */
export function monumentRoute(kind: MonumentKind, island: IslandId): { actor: MonumentKind; screen: ScreenId } | null {
  const m = MONUMENTS[island];
  return m.kind === kind ? { actor: kind, screen: m.screen } : null;
}

/** The extra HUD button of the island the child is on (null: none yet). `keys` is the citadel key count. */
export type HudShortcut = { kind: 'table'; screen: ScreenId } | { kind: 'citadel'; screen: ScreenId; keys: number };

/**
 * Math island: the grid button to the table, always (the frame is a goal from the first visit).
 * Word island: the citadel button with its keys, once a station has opened (before that there is nothing to open).
 */
export function hudShortcut(state: SaveState): HudShortcut | null {
  const m = MONUMENTS[state.currentIsland];
  if (m.kind === 'table') return { kind: 'table', screen: m.screen };
  return (state.citadel?.opened.length ?? 0) > 0 ? { kind: 'citadel', screen: m.screen, keys: state.citadel.keys } : null;
}

/** Fast (timed) creatures approach at this speed (blocks/s) instead of NIGHT_APPROACH.speed. */
export const FAST_APPROACH_SPEED: number = FAST_MOB.approachSpeed;

/**
 * The boss of the island the child is on is awake. On the math island that includes the ✨ rematch: a beaten biome that
 * grew new levels, once those are learned (math-phase2-gameplay §3.2).
 */
export function bossIsReady(state: SaveState, data: NavData): boolean {
  if (bossReadyIn(state, state.currentIsland, data)) return true;
  return state.currentIsland === 'math' && !!state.mathGates && rematchReady(state, data.math, state.biomes.current as MathBiomeId);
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

/** What a goal pulses: a world-HUD element of goal-view, or phase 2's table (grid button) and citadel (key button). */
export type NavTarget = GoalTarget | 'table' | 'citadel';

/** A goal chip that may carry route params (the rematch opens the boss of one biome) and the phase-2 pulse targets. */
export interface NavGoal extends Omit<GoalView, 'target'> {
  target: NavTarget;
  params?: Record<string, string>;
}

const ROUTE_FIX: Partial<Record<ScreenId, ScreenId>> = { boss: 'math-boss', mining: 'math-mining', quest: 'math-order' };

/** The phase-2 goals (plan 2026-12-23, C-ROUND) that need no boss or progress; null for every phase-1 kind. */
function describePhase2(goal: Goal): NavGoal | null {
  switch (goal.kind) {
    case 'rematch':
      return { kind: 'rematch', icon: '✨', text: MATH_NAV.goal.rematch(BIOME_NAMES[goal.biome]), route: 'math-boss', target: 'boss', params: { biome: goal.biome } };
    case 'table-craft':
      return { kind: 'table-craft', icon: '🔢', text: MATH_NAV.goal.tableCraft(goal.row), route: 'math-table', target: 'table' };
    case 'table-window':
      return { kind: 'table-window', icon: '🔢', text: MATH_NAV.goal.tableWindow, route: 'math-table', target: 'table' };
    case 'table-repair':
      return { kind: 'table-repair', icon: '🔧', text: MATH_NAV.goal.tableRepair(goal.count), route: 'math-table', target: 'table' };
    case 'table-row':
      return { kind: 'table-row', icon: '🔢', text: MATH_NAV.goal.tableRow(goal.row, goal.missing), route: 'math-table', target: 'table' };
    case 'citadel-station':
      return { kind: 'citadel-station', icon: '🏰', text: CITADEL_COMMON.newStation, route: 'citadel', target: 'citadel' };
    case 'citadel-star':
      return {
        kind: 'citadel-star', icon: '🏰', route: 'citadel', target: 'citadel',
        text: MATH_NAV.goal.citadelStar(CITADEL_COMMON.stations[goal.station], CITADEL_COMMON.tierNames[goal.tier]),
      };
    default:
      return null;
  }
}

/** The math island's goal chip. Shared kinds (rest, night, craft, ore) reuse the word chip; the rest speak math. */
export function describeMathGoal(
  goal: Goal, boss: BossKind, biome: AnyBiomeId, progress: { ready: number; needed: number },
): NavGoal {
  const bossName = BOSS_NAMES[boss];
  const fem = BOSS_FEMININE.has(boss);
  const p2 = describePhase2(goal);
  if (p2) return p2;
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

/** The word island's goal chip: the shared goals as they were, plus the citadel's. */
export function describeWordGoal(goal: Goal, boss: BossKind): NavGoal {
  return describePhase2(goal) ?? describeGoal(goal, boss);
}

/** The goal chip for the island the child is on (read-only). */
export function goalFor(state: SaveState, data: NavData, recipes: readonly Recipe[], now: number, boss: BossKind): NavGoal {
  if (state.currentIsland !== 'math') {
    return describeWordGoal(nextGoal(state, data.words as ContentItem[], data.wordBiomes, recipes, now), boss);
  }
  const goal = nextMathGoal(state, data.math, now, recipes);
  const progress = mathBossProgress(state, data.math);
  return describeMathGoal(goal, boss, state.biomes.current, { ready: progress.ready, needed: progress.needed });
}
