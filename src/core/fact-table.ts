/**
 * The multiplication-table monument (math-phase2-gameplay §1; pedagogy §5). game-designer, task C-TABLE.
 * Pure: no DOM, no src/math or src/content imports. Cells are a pure function of the facts' ItemProgress plus the
 * remembered best tier (anti-farming: a cell can't be bought, traded or crafted from materials).
 *
 * Exports per plan 2026-12-23 §A.7. Tiers use the on-time Leitner box, so extra drilling can't make iron or gold.
 */
import { addInv } from './economy';
import type { Drop } from './economy';
import { LEARNED_LEVEL } from './mastery';
import { mathStepFor } from './math-mastery';
import { createRng } from './rng';
import { isDue } from './scheduler';
import { todayKey } from './state';
import type {
  FactItemId, ItemProgress, MathCatalog, MathExerciseRef, MathStep, Rng, SaveState, TableChallengeReq, TableTier,
} from './types';

/** Tuning (the reasons go to game-rules-tuning.md through C-RULES). */
export const TABLE = {
  /** Row challenge: blanks per row, pass at this many right. */
  rowBlanks: 3,
  rowPassAt: 2,
  /** Failed row challenges before the row waits for the next finished mining round. */
  maxRowFails: 2,
  /** Final window: blanks, pass at. */
  windowBlanks: 4,
  windowPassAt: 3,
  /** Row ride: facts per ride, rides per local day that still drop materials. */
  rideSize: 6,
  rideDropsPerDay: 3,
  /** Stone units a ride past the daily cap still pays (with at least one right answer): the cap stays soft. */
  cappedRideStone: 1,
  /** Boss warm-up facts once this many rows are crafted (else 2). */
  bossWarmupRows: 3,
} as const;

/** One cell of the 10 × 10 board. factId null = the free foundation (row 1 and column 1). */
export interface TableCellView {
  r: number;
  c: number;
  factId: FactItemId | null;
  /** Shown tier: max(bestTier, current tier); the foundation shows 2 once given. */
  tier: TableTier;
  /** bestTier ≥ stone but the fact is now below learned (a miss demoted it). */
  cracked: boolean;
  /** bestTier is above shownTier: the fly-in plays when the table screen opens. */
  fresh: boolean;
}

export interface TableView {
  /** 100 cells, row-major from 1 × 1. */
  cells: TableCellView[];
  rowsCrafted: number[];
  /** Rows whose 10 cells are ≥ stone and not cracked, not crafted yet, and not waiting after 2 fails. */
  readyRows: number[];
  cracked: FactItemId[];
  /** Cells at stone, iron, gold (the screen's three block icons). */
  counts: { stone: number; iron: number; gold: number };
  /** Cells at tier ≥ stone ("62 / 100"). */
  lit: number;
  /** All rows crafted, the final window not passed yet. */
  windowReady: boolean;
  complete: boolean;
  gold: boolean;
}

/** The fact behind cell (r, c), 1..10 each; null for the foundation (r = 1 or c = 1). a×b and b×a give the same id. */
export function cellFact(r: number, c: number): FactItemId | null {
  if (r === 1 || c === 1) return null;
  if (r === 10 || c === 10) return `f-10x${r === 10 ? c : r}`;
  return `f-${Math.min(r, c)}x${Math.max(r, c)}`;
}

// ───────────── tiers ─────────────

/** Box thresholds of the iron and gold looks (on-time Leitner boxes, so drilling can't buy them). */
const IRON_BOX = 2;
const GOLD_BOX = 4;
/** The rows in the order the fact groups make them possible (gameplay §1.4): A (2, 5, 10), B (3, 4), C (6..9). */
const ROW_ORDER: readonly number[] = [2, 5, 10, 3, 4, 6, 7, 8, 9];
const ALL_ROWS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** The 45 fact items behind the table, in row-major order of their first cell. */
const TABLE_FACTS: readonly FactItemId[] = (() => {
  const out: FactItemId[] = [];
  for (let r = 2; r <= 10; r++) for (let c = 2; c <= 10; c++) {
    const f = cellFact(r, c) as FactItemId;
    if (!out.includes(f)) out.push(f);
  }
  return out;
})();

/** The 9 facts of row r (columns 2..10), one per column; [] for row 1. */
function factsOfRow(r: number): FactItemId[] {
  if (r < 2 || r > 10) return [];
  const out: FactItemId[] = [];
  for (let c = 2; c <= 10; c++) out.push(cellFact(r, c) as FactItemId);
  return out;
}

/** Tier from progress: 0 unseen, 1 seen (level < 2), 2 learned, 3 box ≥ 2, 4 box ≥ 4. */
export function tierOf(p: ItemProgress | undefined): TableTier {
  if (!p || p.seen <= 0) return 0;
  if (p.level < LEARNED_LEVEL) return 1;
  if (p.box >= GOLD_BOX) return 4;
  if (p.box >= IRON_BOX) return 3;
  return 2;
}

const curTier = (state: SaveState, f: FactItemId): TableTier => tierOf(state.progress[f]);
/** The tier the cell shows: never below the remembered best (works before the first sync, too). */
const shownOf = (state: SaveState, f: FactItemId): TableTier =>
  Math.max(state.table.bestTier[f] ?? 0, curTier(state, f)) as TableTier;
const isCracked = (state: SaveState, f: FactItemId): boolean => shownOf(state, f) >= 2 && curTier(state, f) < 2;
/** Learned now, not cracked: the cell is a whole block. */
const isSound = (state: SaveState, f: FactItemId): boolean => curTier(state, f) >= 2;

/** Raise every bestTier to the current tier (never lowers). Returns the facts that reached stone / went up. */
export function syncBestTiers(state: SaveState, cat: MathCatalog): { newStone: FactItemId[]; upgraded: FactItemId[] } {
  void cat; // every table fact is a cell whether or not the catalog has it yet (f-10x10 lands with M-TABLE)
  const newStone: FactItemId[] = [];
  const upgraded: FactItemId[] = [];
  for (const f of TABLE_FACTS) {
    const before = state.table.bestTier[f] ?? 0;
    const now = curTier(state, f);
    if (now <= before) continue;
    state.table.bestTier[f] = now;
    if (before < 2 && now >= 2) newStone.push(f);
    else if (before >= 2) upgraded.push(f);
  }
  return { newStone, upgraded };
}

// ───────────── the board ─────────────

function foundationTier(state: SaveState): TableTier {
  if (!state.table.foundationGiven) return 0;
  // the free cells follow the whole table up: iron once every fact is iron, gold once every fact is gold
  let min: TableTier = 4;
  for (const f of TABLE_FACTS) min = Math.min(min, shownOf(state, f)) as TableTier;
  return Math.max(2, min) as TableTier;
}

const allRowsCrafted = (state: SaveState): boolean => ALL_ROWS.every((r) => state.table.rowsCrafted.includes(r));

/** A row challenge can start: foundation given, not crafted, not waiting; a first try needs every fact sound, a retry
 *  (after one fail) only needs every cell earned (the first try's misses cracked some). */
function rowOpen(state: SaveState, row: number): boolean {
  const t = state.table;
  if (!t.foundationGiven || row < 2 || row > 10 || t.rowsCrafted.includes(row)) return false;
  const fails = t.rowFails[row] ?? 0;
  if (fails >= TABLE.maxRowFails) return false;
  const facts = factsOfRow(row);
  return fails === 0 ? facts.every((f) => isSound(state, f)) : facts.every((f) => shownOf(state, f) >= 2);
}

/** The board as the screen and the world frame show it. */
export function tableView(state: SaveState, cat: MathCatalog): TableView {
  void cat;
  const base = foundationTier(state);
  const cells: TableCellView[] = [];
  const counts = { stone: 0, iron: 0, gold: 0 };
  for (let r = 1; r <= 10; r++) {
    for (let c = 1; c <= 10; c++) {
      const factId = cellFact(r, c);
      const tier = factId === null ? base : shownOf(state, factId);
      const cracked = factId !== null && isCracked(state, factId);
      const fresh = factId !== null && tier > (state.table.shownTier[factId] ?? 0);
      cells.push({ r, c, factId, tier, cracked, fresh });
      if (tier === 2) counts.stone++;
      else if (tier === 3) counts.iron++;
      else if (tier === 4) counts.gold++;
    }
  }
  const rowsCrafted = [...state.table.rowsCrafted].sort((a, b) => a - b);
  return {
    cells,
    rowsCrafted,
    readyRows: ALL_ROWS.filter((r) => rowOpen(state, r)),
    cracked: TABLE_FACTS.filter((f) => isCracked(state, f)),
    counts,
    lit: counts.stone + counts.iron + counts.gold,
    windowReady: allRowsCrafted(state) && !state.table.complete,
    complete: state.table.complete,
    gold: cells.every((x) => x.tier === 4),
  };
}

function addRow(state: SaveState, row: number): void {
  if (!state.table.rowsCrafted.includes(row)) state.table.rowsCrafted.push(row);
  state.table.rowsCrafted.sort((a, b) => a - b);
}

/** The first visit to the frame: the 19 foundation cells and row 1 (returns false if already given). */
export function giveFoundation(state: SaveState): boolean {
  if (state.table.foundationGiven) return false;
  state.table.foundationGiven = true;
  addRow(state, 1);
  return true;
}

/** Marks the fly-in as seen (shownTier := bestTier). */
export function markTableSeen(state: SaveState): void {
  for (const f of TABLE_FACTS) {
    const t = shownOf(state, f);
    if (t > 0) state.table.shownTier[f] = t;
  }
}

// ───────────── choosing facts ─────────────

/** Weakest first: lower box, then lower accuracy, then the earlier review. Unseen facts are the weakest. */
function weakness(state: SaveState, a: FactItemId, b: FactItemId): number {
  const pa = state.progress[a];
  const pb = state.progress[b];
  const box = (pa?.box ?? -1) - (pb?.box ?? -1);
  if (box !== 0) return box;
  const acc = (p: ItemProgress | undefined) => (p && p.seen > 0 ? p.correct / p.seen : 0);
  const d = acc(pa) - acc(pb);
  if (d !== 0) return d;
  return (pa?.due ?? 0) - (pb?.due ?? 0);
}

/** A seeded tie-break key per fact (a shuffle, then a stable sort keeps it for equal keys). */
function shuffled(facts: readonly FactItemId[], rng: Rng): FactItemId[] {
  return rng.shuffle(facts);
}

/** The row challenge (skip counting with TABLE.rowBlanks blanks, weakest facts first). null if the row is not ready. */
export function rowChallengeReq(state: SaveState, row: number, seed: number, step: MathStep): TableChallengeReq | null {
  if (!rowOpen(state, row)) return null;
  const rng = createRng(seed);
  const retry = (state.table.rowFails[row] ?? 0) > 0;
  const facts = shuffled(factsOfRow(row), rng);
  const order = retry
    // new facts on the retry: sound cells first, then the ones practised longest ago (the last try's blanks go last)
    ? facts.sort((a, b) => Number(!isSound(state, a)) - Number(!isSound(state, b))
      || (state.progress[a]?.lastSeen ?? 0) - (state.progress[b]?.lastSeen ?? 0) || weakness(state, a, b))
    : facts.sort((a, b) => weakness(state, a, b));
  const cols = order.slice(0, TABLE.rowBlanks).map((f) => factsOfRow(row).indexOf(f) + 2).sort((a, b) => a - b);
  return { form: 'row', rows: [row], cols: [...ALL_ROWS], blanks: cols.map((c) => [row, c] as [number, number]), seed, step };
}

/** Settle a row challenge from MathOutcome.partResults. Pass → the row is crafted (number lamps, emerald, achievements). */
export function settleRowChallenge(state: SaveState, row: number, partResults: readonly boolean[]):
  { passed: boolean; retry: 'now' | 'next-round' | null; reward: Partial<Record<'number-lamp' | 'emerald', number>> } {
  const t = state.table;
  if (t.rowsCrafted.includes(row)) return { passed: true, retry: null, reward: {} };
  const fails = t.rowFails[row] ?? 0;
  if (fails >= TABLE.maxRowFails) return { passed: false, retry: 'next-round', reward: {} };
  const right = partResults.filter(Boolean).length;
  if (right >= TABLE.rowPassAt) {
    addRow(state, row);
    delete t.rowFails[row];
    const reward = { 'number-lamp': ROW_REWARD.lamps, emerald: ROW_REWARD.emerald };
    addInv(state, 'number-lamp', reward['number-lamp']);
    addInv(state, 'emerald', reward.emerald);
    return { passed: true, retry: null, reward };
  }
  t.rowFails[row] = fails + 1;
  return { passed: false, retry: fails + 1 >= TABLE.maxRowFails ? 'next-round' : 'now', reward: {} };
}

/** Rewards (gameplay §1.5): a crafted row gives its 10 number lamps and an emerald; the full table 3 emeralds. */
export const ROW_REWARD = { lamps: 10, emerald: 1 } as const;
export const WINDOW_REWARD = { emerald: 3, skin: 'table-master' } as const;

/** The final window (TABLE.windowBlanks blanks, rows mixed). null unless TableView.windowReady. */
export function windowChallengeReq(state: SaveState, seed: number, step: MathStep): TableChallengeReq | null {
  if (!allRowsCrafted(state) || state.table.complete) return null;
  const rng = createRng(seed);
  const pick3 = () => rng.shuffle([2, 3, 4, 5, 6, 7, 8, 9, 10]).slice(0, 3).sort((a, b) => a - b);
  const rows = pick3();
  const cols = pick3();
  const byFact = new Map<FactItemId, [number, number]>();
  for (const [r, c] of rng.shuffle(rows.flatMap((r) => cols.map((c) => [r, c] as [number, number])))) {
    const f = cellFact(r, c) as FactItemId;
    if (!byFact.has(f)) byFact.set(f, [r, c]);
  }
  const chosen = [...byFact.keys()].sort((a, b) => weakness(state, a, b)).slice(0, TABLE.windowBlanks);
  const blanks = chosen.map((f) => byFact.get(f) as [number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { form: 'window', rows, cols, blanks, seed, step };
}

/** Pass → table.complete (the wall), skin table-master, +3 emeralds. */
export function settleWindowChallenge(state: SaveState, partResults: readonly boolean[]): { passed: boolean; skin: 'table-master' | null } {
  if (state.table.complete) return { passed: true, skin: null };
  if (!allRowsCrafted(state)) return { passed: false, skin: null };
  if (partResults.filter(Boolean).length < TABLE.windowPassAt) return { passed: false, skin: null };
  state.table.complete = true;
  addInv(state, 'emerald', WINDOW_REWARD.emerald);
  const skin = WINDOW_REWARD.skin;
  if (!state.skins.includes(skin)) state.skins.push(skin);
  return { passed: true, skin };
}

// ───────────── the row ride ─────────────

const inCatalog = (cat: MathCatalog): ((f: FactItemId) => boolean) => {
  const ids = new Set(cat.items.filter((i) => i.kind === 'math-fact').map((i) => i.id));
  return (f) => ids.has(f);
};

/**
 * A row ride: TABLE.rideSize exercises from the row, untimed. The facts the row still needs (unlearned and cracked,
 * the nearest to a block first) come first and twice each, up to RIDE_REPEAT of them (A B C A B C): two correct
 * answers are one ladder step, so one ride can seal a crack or move a new fact a whole step. The other slots are
 * the row's due facts, then its weakest, once each.
 */
export function rowRidePlan(state: SaveState, cat: MathCatalog, row: number, now: number, seed: number): MathExerciseRef[] {
  const rng = createRng(seed);
  const facts = shuffled(factsOfRow(row).filter(inCatalog(cat)), rng);
  const group = (f: FactItemId) => (!isSound(state, f) ? 0 : isDue(state.progress[f], now) ? 1 : 2);
  const level = (f: FactItemId) => state.progress[f]?.level ?? -1;
  facts.sort((a, b) => group(a) - group(b)
    || (group(a) === 0 ? level(b) - level(a) : 0)
    || (group(a) === 1 ? (state.progress[a]?.due ?? 0) - (state.progress[b]?.due ?? 0) : 0)
    || (group(a) === 2 ? weakness(state, a, b) : 0));
  const needy = facts.filter((f) => group(f) === 0).slice(0, Math.min(RIDE_REPEAT, Math.floor(TABLE.rideSize / 2)));
  const fill = facts.filter((f) => !needy.includes(f)).slice(0, TABLE.rideSize - 2 * needy.length);
  const half = Math.ceil(fill.length / 2);
  // fewer than rideSize facts in all (a catalog without some facts): the ride is just shorter
  const order = [...needy, ...fill.slice(0, half), ...needy, ...fill.slice(half)];
  const seeds = new Set<number>();
  return order.map((f) => {
    let s = rng.int(1, 0x7fffffff);
    while (seeds.has(s)) s = rng.int(1, 0x7fffffff);
    seeds.add(s);
    return { itemId: f, step: mathStepFor(f, state.progress[f]), seed: s };
  });
}

/** How many needed facts a ride repeats (each twice). */
export const RIDE_REPEAT = 3;

/** True while today's ride count is below TABLE.rideDropsPerDay; noteRide counts one. */
export function rideDropsAllowed(state: SaveState, now: number): boolean {
  return state.table.rideDay !== todayKey(now) || state.table.ridesToday < TABLE.rideDropsPerDay;
}
/** Rides with full material drops still left today (the pill on the row card, shown before the ride starts). */
export function ridesLeftToday(state: SaveState, now: number): number {
  const used = state.table.rideDay === todayKey(now) ? state.table.ridesToday : 0;
  return Math.max(0, TABLE.rideDropsPerDay - used);
}
/** The soft payoff of a ride past the cap: one stone unit when anything was right, so the effort is never "for nothing". */
export function cappedRideDrops(correct: number): Drop[] {
  return correct > 0 ? [{ id: 'stone', count: TABLE.cappedRideStone }] : [];
}
export function noteRide(state: SaveState, now: number): void {
  const day = todayKey(now);
  if (state.table.rideDay !== day) {
    state.table.rideDay = day;
    state.table.ridesToday = 0;
  }
  state.table.ridesToday += 1;
}

/** A finished math mining round clears the "row waits" fails. */
export function onMathRoundDone(state: SaveState): void {
  state.table.rowFails = {};
}

// ───────────── the closest row ─────────────

/** Cells of the row that are not a whole block yet (unseen, shard or cracked; the foundation cell before it is given). */
function missingOf(state: SaveState, row: number): FactItemId[] {
  return factsOfRow(row).filter((f) => !isSound(state, f));
}

/** The goal chip: the closest unfinished row and how many cells it still needs (null when all rows are crafted). */
export function closestRow(state: SaveState, cat: MathCatalog): { row: number; missing: number } | null {
  void cat;
  const open = ROW_ORDER.filter((r) => !state.table.rowsCrafted.includes(r));
  if (open.length === 0) return null;
  const scored = open.map((row) => ({ row, missing: missingOf(state, row).length + (state.table.foundationGiven ? 0 : 1) }));
  // a row that still needs blocks beats a ready one (the ready row has its own goal chip)
  const needy = scored.filter((x) => x.missing > 0);
  const pool = needy.length > 0 ? needy : scored;
  return pool.reduce((best, x) => (x.missing < best.missing ? x : best));
}

/** Facts of the closest unfinished row, for the round's fact-slot tie-break (math-round.ts). */
export function closestRowFacts(state: SaveState, cat: MathCatalog): FactItemId[] {
  const c = closestRow(state, cat);
  if (!c) return [];
  return missingOf(state, c.row).filter(inCatalog(cat));
}
