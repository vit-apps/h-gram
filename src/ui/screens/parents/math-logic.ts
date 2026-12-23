/**
 * Pure aggregations for the parents' math screens (screens-dev #2, P1 + P2). No DOM.
 *
 * - skillRows: per skill (twelve in phase 2), every level with its step, review box, last seen and area, plus the
 *   highest learned level
 * - buildHeatMap: the 8×8 multiplication table for 2…9 (a×b and b×a are ONE fact and share a state) plus a ×10 strip
 *   that runs 10×2 … 10×10 (the corner of the table, f-10x10, is the 45th fact)
 * - islandRows: per island, bosses beaten, the current biome and the boss meter. Always read through
 *   `islandOf`, so the figures are right while an island is parked (the swap model, ADR-0044).
 * - tableSummary: the multiplication-table monument in numbers (stones, rows, cracks), from core/fact-table
 * - citadelSummary: the word island's citadel (stations, stars per tier, keys, seals), from the save
 *
 * Reads only; never writes to the save. Damaged progress entries are treated as "never answered".
 */
import { LEARNED_LEVEL } from '../../../core/mastery';
import { islandOf } from '../../../core/islands';
import { SEAL_STATIONS } from '../../../core/citadel';
import { tableView } from '../../../core/fact-table';
import { mathBossProgress } from '../../../core/math-progression';
import { bossProgress } from '../../../core/progression';
import { CITADEL_STATIONS, CITADEL_TIERS, MATH_LADDER } from '../../../core/types';
import type {
  AnyBiomeId, BiomeDef, CitadelStation, CitadelTier, ContentItem, FactItemId, IslandId, ItemProgress, MathBiomeId,
  MathCatalog, MathItemId, MathLevelId, MathLevelItem, MathSkill, MathStep, SaveState, Settings,
} from '../../../core/types';

const DAY_MS = 24 * 60 * 60 * 1000;

/** A miss counts as "recent" for a week; after that a fact shows as plain learned / in progress again. */
export const RECENT_MISS_MS = 7 * DAY_MS;
/** The table covers 2…9; the ×10 anchors live in a strip of their own. */
export const FACT_MIN = 2;
export const FACT_MAX = 9;
/** The strip runs 10×2 … 10×10 (phase 2 added the corner, f-10x10). */
export const STRIP_MAX = 10;
/** Teaching order of the twelve skills (phase 2). A skill a newer catalog adds follows these, in catalog order. */
export const SKILL_ORDER: readonly MathSkill[] = [
  'add', 'sub', 'mul', 'cmp', 'fadd', 'fsub', 'fmix', 'round', 'rect', 'poly', 'ops', 'word',
];

// ───────────── helpers ─────────────

/** A usable progress entry: an object with finite numbers where the aggregations need them. */
function usable(p: unknown): p is ItemProgress {
  if (!p || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  return ['level', 'box', 'seen', 'wrong', 'streak', 'lastSeen'].every((k) => typeof o[k] === 'number' && Number.isFinite(o[k]));
}

/** Local calendar days between `ms` and `now`; 0 for "today" and for a clock set backwards. DST-safe. */
export function daysSince(ms: number, now: number): number {
  const a = new Date(ms);
  const b = new Date(now);
  const da = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const db = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.max(0, Math.round((db - da) / DAY_MS));
}

/** The parent switch for fuses. Missing = on (the default); only an explicit false turns it off. */
export function timersOn(settings: Pick<Settings, 'timers'> | Partial<Settings> | undefined): boolean {
  return settings?.timers !== false;
}

// ───────────── multiplication facts ─────────────

/** 'f-3x7' for (3, 7) and (7, 3): smaller factor first; the ×10 anchors are 'f-10xN', and 10×10 is 'f-10x10'. Same rule as src/math/catalog.ts factId. */
export function factItemId(a: number, b: number): FactItemId {
  const ok = (x: number) => Number.isInteger(x) && x >= FACT_MIN && x <= STRIP_MAX;
  if (!ok(a) || !ok(b)) throw new RangeError(`parents math: no fact item for ${a}×${b}`);
  if (a === 10 || b === 10) return `f-10x${a === 10 ? b : a}`;
  return `f-${Math.min(a, b)}x${Math.max(a, b)}`;
}

export type FactCellState = 'unseen' | 'in-progress' | 'learned' | 'recent-miss';

/**
 * The colour of one fact. Unseen (never answered) beats everything. A miss still waiting for the night, or a last
 * answer that was wrong within the last week (a miss resets the box and the streak to 0), is a recent miss, even for a
 * fact that was learned before. Otherwise learned = level ≥ 2 (the same rule as the boss), else in progress.
 */
export function factCellState(p: ItemProgress | undefined, pendingMiss: boolean, now: number): FactCellState {
  if (!usable(p) || p.seen <= 0) return 'unseen';
  if (pendingMiss) return 'recent-miss';
  if (p.wrong > 0 && p.box === 0 && p.streak === 0 && now - p.lastSeen <= RECENT_MISS_MS) return 'recent-miss';
  return p.level >= LEARNED_LEVEL ? 'learned' : 'in-progress';
}

/** Misses of the math island still waiting for the night, also while that island is parked. */
export function pendingMathMisses(state: SaveState): Set<string> {
  const pending = islandOf(state, 'math')?.night?.pendingMisses;
  return new Set(Array.isArray(pending) ? pending.filter((x): x is string => typeof x === 'string') : []);
}

export interface HeatCell {
  /** Display factors: the row and the column of the grid; (10, n) in the strip. */
  a: number;
  b: number;
  id: FactItemId;
  state: FactCellState;
  level: number;
  box: number;
  seen: number;
}

export type StateCounts = Record<FactCellState, number>;

export interface HeatMap {
  /** rows[a − 2][b − 2] is the cell of a × b; (3, 7) and (7, 3) are two cells with the same id and state. */
  rows: HeatCell[][];
  /** 10 × 2 … 10 × 10. */
  strip: HeatCell[];
  /** Over the 36 distinct facts of the grid (each pair once). */
  tableCounts: StateCounts;
  /** Over the 9 anchors (10 × 2 … 10 × 10). */
  stripCounts: StateCounts;
  /** Recent misses, each fact once (smaller factor first), grid first, then the strip. */
  practice: HeatCell[];
}

const emptyCounts = (): StateCounts => ({ learned: 0, 'in-progress': 0, 'recent-miss': 0, unseen: 0 });

export function buildHeatMap(state: SaveState, now: number): HeatMap {
  const pending = pendingMathMisses(state);
  const cell = (a: number, b: number): HeatCell => {
    const id = factItemId(a, b);
    const p = state.progress[id];
    const st = factCellState(p, pending.has(id), now);
    const ok = usable(p) && p.seen > 0;
    return { a, b, id, state: st, level: ok ? p.level : 0, box: ok ? p.box : 0, seen: ok ? p.seen : 0 };
  };

  const nums = Array.from({ length: FACT_MAX - FACT_MIN + 1 }, (_, i) => FACT_MIN + i);
  const rows = nums.map((a) => nums.map((b) => cell(a, b)));
  const strip = [...nums, STRIP_MAX].map((b) => cell(10, b));

  const tableCounts = emptyCounts();
  const practice: HeatCell[] = [];
  for (const row of rows) {
    for (const c of row) {
      if (c.a > c.b) continue; // the mirrored cell is the same fact
      tableCounts[c.state] += 1;
      if (c.state === 'recent-miss') practice.push(c);
    }
  }
  const stripCounts = emptyCounts();
  for (const c of strip) {
    stripCounts[c.state] += 1;
    if (c.state === 'recent-miss') practice.push(c);
  }
  return { rows, strip, tableCounts, stripCounts, practice };
}

// ───────────── skills ─────────────

export type LevelStatus = 'unseen' | 'learning' | 'learned';

export interface LevelRow {
  id: MathLevelId;
  itemId: MathItemId;
  order: number;
  /** The area of the math island where the level lives (the catalog's biome). */
  biome: MathBiomeId;
  status: LevelStatus;
  /** The step the child practises this level at now; null when never answered. */
  step: MathStep | null;
  /** Leitner box 0…5; null when never answered. */
  box: number | null;
  /** Epoch ms of the last answer; null when never answered. */
  lastSeen: number | null;
  seen: number;
  correct: number;
  wrong: number;
}

export interface SkillRow {
  skill: MathSkill;
  levels: LevelRow[];
  /** The last learned level in ladder order (a gap below it does not hide it); null = nothing learned. */
  highestLearned: MathLevelId | null;
  learnedCount: number;
  /** At least one level was answered. */
  started: boolean;
}

function levelRow(item: MathLevelItem, p: unknown): LevelRow {
  const base = { id: item.level, itemId: item.id as MathItemId, order: item.order, biome: item.biome as MathBiomeId };
  if (!usable(p) || p.seen <= 0) {
    return { ...base, status: 'unseen', step: null, box: null, lastSeen: null, seen: 0, correct: 0, wrong: 0 };
  }
  const idx = Math.max(0, Math.min(MATH_LADDER.length - 1, Math.floor(p.level)));
  return {
    ...base,
    status: p.level >= LEARNED_LEVEL ? 'learned' : 'learning',
    step: MATH_LADDER[idx] as MathStep,
    box: p.box,
    lastSeen: p.lastSeen > 0 ? p.lastSeen : null,
    seen: p.seen,
    correct: Number.isFinite(p.correct) ? p.correct : 0,
    wrong: p.wrong,
  };
}

/** Every skill of the catalog with all its levels, easiest first. Skills outside SKILL_ORDER (a newer catalog) follow, in catalog order. */
export function skillRows(progress: Record<string, ItemProgress>, cat: MathCatalog): SkillRow[] {
  const bySkill = new Map<MathSkill, MathLevelItem[]>();
  for (const it of cat.items) {
    if (it.kind !== 'math-level') continue;
    const list = bySkill.get(it.skill) ?? [];
    list.push(it);
    bySkill.set(it.skill, list);
  }
  const order = [...SKILL_ORDER, ...[...bySkill.keys()].filter((k) => !SKILL_ORDER.includes(k))];
  const out: SkillRow[] = [];
  for (const skill of order) {
    const items = bySkill.get(skill);
    if (!items) continue;
    const levels = [...items].sort((x, y) => x.order - y.order).map((it) => levelRow(it, progress[it.id]));
    const learned = levels.filter((l) => l.status === 'learned');
    out.push({
      skill,
      levels,
      highestLearned: learned.length ? (learned[learned.length - 1] as LevelRow).id : null,
      learnedCount: learned.length,
      started: levels.some((l) => l.status !== 'unseen'),
    });
  }
  return out;
}

// ───────────── islands ─────────────

export interface IslandRow {
  island: IslandId;
  /** false = the island does not exist in the save yet (math before its first visit). */
  visited: boolean;
  /** The child is on this island right now. */
  current: boolean;
  biomesTotal: number;
  /** Distinct, known biomes whose boss was beaten. */
  beaten: number;
  currentBiome: AnyBiomeId | null;
  currentBeaten: boolean;
  /** Learned ready / needed before the current biome's boss; null when unavailable or already beaten. */
  boss: { ready: number; needed: number } | null;
}

export interface IslandInputs {
  mathCatalog: MathCatalog;
  /** The word island's content and biomes (ctx.content.all() / biomes()). */
  wordContent: ContentItem[];
  wordBiomes: readonly BiomeDef[];
}

/** [word, math]. Every figure comes from islandOf, so it is correct for the parked island too. */
export function islandRows(state: SaveState, o: IslandInputs): [IslandRow, IslandRow] {
  const wordIds = o.wordBiomes.map((b) => b.id as string);
  const mathIds = o.mathCatalog.biomes.map((b) => b.id as string);

  const shell = (island: IslandId, known: string[]): IslandRow => {
    const isl = islandOf(state, island);
    const base: IslandRow = {
      island, visited: false, current: state.currentIsland === island, biomesTotal: known.length,
      beaten: 0, currentBiome: null, currentBeaten: false, boss: null,
    };
    if (!isl?.biomes) return base;
    const beaten = Array.isArray(isl.biomes.bossesBeaten) ? isl.biomes.bossesBeaten : [];
    return {
      ...base,
      visited: true,
      beaten: new Set(beaten.filter((id) => known.includes(id))).size,
      currentBiome: isl.biomes.current ?? null,
      currentBeaten: beaten.includes(isl.biomes.current),
    };
  };

  const word = shell('word', wordIds);
  if (word.visited && !word.currentBeaten) {
    // bossProgress reads the top-level biomes: hand it a view with the word island's fields
    const view = { ...state, ...islandOf(state, 'word') } as SaveState;
    const b = bossProgress(view, o.wordContent, o.wordBiomes);
    if (b.needed > 0) word.boss = { ready: b.ready, needed: b.needed };
  }

  const math = shell('math', mathIds);
  if (math.visited && !math.currentBeaten) {
    const b = mathBossProgress(state, o.mathCatalog);
    if (b.needed > 0) math.boss = { ready: b.ready, needed: b.needed };
  }
  return [word, math];
}

// ───────────── the multiplication-table monument ─────────────

export interface TableSummary {
  /** Cells of the board (10 × 10). */
  cells: number;
  /** Cells lit at stone or better (the foundation counts once it was given). */
  lit: number;
  /** Cells per block look. */
  counts: { stone: number; iron: number; gold: number };
  /** Crafted rows out of rowsTotal; row 1 (the free foundation) counts once given. */
  rowsCrafted: number;
  rowsTotal: number;
  /** Rows that can be crafted right now. */
  readyRows: number[];
  /** Blocks a miss cracked (two right answers repair each). */
  cracked: number;
  /** The final window was passed: the frame became the wall. */
  complete: boolean;
  /** All 100 cells are gold. */
  gold: boolean;
  /** The child has opened the frame or lit at least one cell. */
  started: boolean;
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/**
 * The table in numbers for the parents' screen. Reads through core/fact-table's tableView (the same figures as the
 * child's screen); returns null when the save has no usable table (a damaged or very old save), never throws.
 */
export function tableSummary(state: SaveState, cat: MathCatalog): TableSummary | null {
  if (!state.table || typeof state.table !== 'object') return null;
  try {
    const v = tableView(state, cat);
    return {
      cells: v.cells.length,
      lit: v.lit,
      counts: { ...v.counts },
      rowsCrafted: v.rowsCrafted.length,
      rowsTotal: 10,
      readyRows: [...v.readyRows],
      cracked: v.cracked.length,
      complete: v.complete,
      gold: v.gold,
      started: state.table.foundationGiven === true || v.lit > 0 || v.complete,
    };
  } catch {
    return null;
  }
}

// ───────────── the citadel ─────────────

/** Stations with three tiers of up to three stars each (the scroll is the boss of the citadel and has no tiers). */
const STAR_STATIONS: readonly CitadelStation[] = CITADEL_STATIONS.filter((s) => s !== 'scroll');
const STARS_PER_TIER = 3;

export interface CitadelStationRow {
  station: CitadelStation;
  opened: boolean;
  /** Best stars per tier [stone, iron, diamond], each 0…3. The scroll has none ([0, 0, 0]). */
  stars: [number, number, number];
  starTotal: number;
  /** 9 for a station with tiers, 0 for the scroll. */
  starMax: number;
  /** The scroll only: scrolls won and, when known, how many exist. */
  won: number;
  wonOf: number | null;
}

export interface CitadelSummary {
  stations: CitadelStationRow[];
  keys: number;
  openedCount: number;
  /** Stars over the five tiered stations; the tower on the island has one floor per star. */
  stars: number;
  starsMax: number;
  crowns: CitadelTier[];
  /** Words that carry the gold seal (3 distinct stations), and words with a seal on the way (1 or 2). */
  sealed: number;
  sealsStarted: number;
  arenaBest: number;
  scrollsWon: number;
  families: number;
}

const clampStars = (n: unknown): number => (finite(n) ? Math.max(0, Math.min(STARS_PER_TIER, Math.floor(n))) : 0);

/**
 * The citadel in numbers. `scrollsTotal` (optional) is how many scrolls the content has. Stale or damaged entries
 * (an unknown station, stars outside 0…3) are ignored or clamped. Null when the save has no citadel.
 */
export function citadelSummary(state: SaveState, scrollsTotal?: number): CitadelSummary | null {
  const c = state.citadel;
  if (!c || typeof c !== 'object') return null;
  const opened = new Set(Array.isArray(c.opened) ? c.opened : []);
  const starsMap = (c.stars && typeof c.stars === 'object' ? c.stars : {}) as Partial<Record<CitadelStation, unknown>>;
  const scrollsWon = Array.isArray(c.scrollsWon) ? c.scrollsWon.length : 0;

  const stations: CitadelStationRow[] = CITADEL_STATIONS.map((station) => {
    const tiered = STAR_STATIONS.includes(station);
    const raw = starsMap[station];
    const stars = (CITADEL_TIERS.map((_, i) => (tiered && Array.isArray(raw) ? clampStars(raw[i]) : 0))) as [number, number, number];
    return {
      station,
      opened: opened.has(station),
      stars,
      starTotal: stars[0] + stars[1] + stars[2],
      starMax: tiered ? STARS_PER_TIER * CITADEL_TIERS.length : 0,
      won: station === 'scroll' ? scrollsWon : 0,
      wonOf: station === 'scroll' && finite(scrollsTotal) && scrollsTotal > 0 ? scrollsTotal : null,
    };
  });

  const seals = c.seals && typeof c.seals === 'object' ? Object.values(c.seals) : [];
  const sealCounts = seals.map((st) => (Array.isArray(st) ? new Set(st).size : 0));
  // the tower's crowns (core/citadel citadelView), from the clamped rows: a crown per fully 3-starred tier
  const tiered = stations.filter((x) => x.starMax > 0);
  const crowns = CITADEL_TIERS.filter((_, i) => tiered.every((x) => x.stars[i] === STARS_PER_TIER));
  return {
    stations,
    keys: finite(c.keys) ? Math.max(0, Math.floor(c.keys)) : 0,
    openedCount: stations.filter((x) => x.opened).length,
    stars: stations.reduce((n, x) => n + x.starTotal, 0),
    starsMax: STAR_STATIONS.length * CITADEL_TIERS.length * STARS_PER_TIER,
    crowns,
    sealed: sealCounts.filter((n) => n >= SEAL_STATIONS).length,
    sealsStarted: sealCounts.filter((n) => n >= 1 && n < SEAL_STATIONS).length,
    arenaBest: finite(c.arenaBest) ? Math.max(0, Math.floor(c.arenaBest)) : 0,
    scrollsWon,
    families: Array.isArray(c.families) ? c.families.length : 0,
  };
}
