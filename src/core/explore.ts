import type { AnyBiomeId, BiomeId, BlockId, InventoryId, Rng, SaveState } from './types';
import type { Drop } from './economy';
import { addInv, hasTool } from './economy';
import { todayKey } from './state';

/**
 * Walking with a purpose (ADR-0043): reach, ground drops, ore spots ('סלע נוצץ'), night approach, tutorial.
 * Pure rules, rng injected; no DOM. This file is the single source of truth for these numbers: screens pass
 * them to the world through setReach / setMobApproach, so src/world never imports core rules.
 * See design/specs/game-rules-tuning.md ("Walking, drops and ore spots").
 *
 * Coordinates: a cell is integer {x, y, z} (y up). A *position* is in world block units like the avatar's
 * feet (cell centre = x + 0.5, z + 0.5; y = feet height). Functions that take a position floor it to a cell.
 */

// ───────────── types (mirror the lead's contract in core/types.ts, ADR-0043) ─────────────

export type OreBlock = 'coal-ore' | 'iron-ore' | 'gold-ore' | 'diamond-ore';
export interface GroundDrop { id: number; item: InventoryId; count: number; x: number; y: number; z: number }
export interface OreSpot { id: number; block: OreBlock; x: number; y: number; z: number; day: string }
export interface ExploreState {
  drops: GroundDrop[];
  ores: OreSpot[];
  nextId: number;
  oreDay: string | null;
  oreSpawnsToday: number;
  miningRoundsDone: number;
  tutorial: { walk: boolean; ring: boolean; skipped: boolean };
}
export interface Cell { x: number; y: number; z: number }
export interface Pos { x: number; y: number; z: number }
/** Block at a cell, null for air. Out-of-bounds cells are checked against state.world.size, not the probe. */
export type BlockProbe = (x: number, y: number, z: number) => BlockId | null;

export const ORE_BLOCKS: readonly OreBlock[] = ['coal-ore', 'iron-ore', 'gold-ore', 'diamond-ore'];

// ───────────── numbers ─────────────

export const REACH = { radius: 2.25, up: 2, down: 2 } as const;

export const PICKUP = { radius: 0.7, maxDy: 1.5, maxGroundDrops: 24 } as const;

export const ORE = {
  /** Live ore spots allowed, by number of unlocked biomes (index = count − 1). */
  capByUnlocked: [1, 2, 2, 3, 3, 3] as const,
  firstOreAfterRound: true,
  spawnChanceAfterRound: 0.6,
  /** Per island (each island's world mount guarantees its own first ore of the day; counts toward the total). */
  dailyGuaranteed: 1,
  /** Per island and local day. Unchanged for a word-only player. */
  maxSpawnsPerDay: 4,
  /** Both islands together, per local day (ADR-0050): switching islands can't double the rare loot. */
  maxSpawnsPerDayTotal: 5,
  minDistFromAvatar: 3,
  minDistBetween: 3,
  roundSize: 3,
  /** Loot pieces a stack is split into on the ground, so a pile pops one by one. */
  piecesPerStack: 3,
  weights: {
    meadow: { 'coal-ore': 3, 'iron-ore': 1 },
    forest: { 'coal-ore': 2, 'iron-ore': 2, 'gold-ore': 0.5 },
    desert: { 'coal-ore': 1, 'iron-ore': 2, 'gold-ore': 1 },
    mountains: { 'iron-ore': 2, 'gold-ore': 2, 'diamond-ore': 0.5 },
    caves: { 'iron-ore': 1, 'gold-ore': 2, 'diamond-ore': 1 },
    fire: { 'iron-ore': 1, 'gold-ore': 2, 'diamond-ore': 1.5 },
    // math island (gameplay §5.3; game-designer C3)
    quarry: { 'coal-ore': 3, 'iron-ore': 1 },
    canyon: { 'coal-ore': 2, 'iron-ore': 2, 'gold-ore': 0.5 },
    valley: { 'coal-ore': 1, 'iron-ore': 2, 'gold-ore': 1 },
    towers: { 'iron-ore': 2, 'gold-ore': 2, 'diamond-ore': 0.5 },
    wells: { 'iron-ore': 1, 'gold-ore': 2, 'diamond-ore': 1 },
    // phase 2 (C-RULES): falls like wells, farm and temple like towers (temple opens with towers), village like fire
    falls: { 'iron-ore': 1, 'gold-ore': 2, 'diamond-ore': 1 },
    farm: { 'iron-ore': 2, 'gold-ore': 2, 'diamond-ore': 0.5 },
    temple: { 'iron-ore': 2, 'gold-ore': 2, 'diamond-ore': 0.5 },
    village: { 'iron-ore': 1, 'gold-ore': 2, 'diamond-ore': 1.5 },
  } as const satisfies Record<AnyBiomeId, Partial<Record<OreBlock, number>>>,
  /** Loot per correct answer. Diamond ore: a diamond at `diamondChance`, else gold. */
  lootPerCorrect: { 'coal-ore': ['coal', 2], 'iron-ore': ['iron', 1], 'gold-ore': ['gold', 1], 'diamond-ore': ['diamond', 1] } as const,
  diamondChance: 0.5,
  perfectBonus: 1,
} as const;

export const NIGHT_APPROACH = { speed: 0.35, contactDist: 1.3, graceMs: 8000, cooldownMs: 15000, movers: 1 } as const;

// ───────────── state access ─────────────

export function defaultExploreState(): ExploreState {
  return { drops: [], ores: [], nextId: 1, oreDay: null, oreSpawnsToday: 0, miningRoundsDone: 0, tutorial: { walk: false, ring: false, skipped: false } };
}

/** The explore part of the save; filled with the default for saves made before ADR-0043. */
export function exploreOf(state: SaveState): ExploreState {
  const s = state as SaveState & { explore?: ExploreState };
  if (!s.explore) s.explore = defaultExploreState();
  return s.explore;
}

const cellOf = (p: { x: number; z: number }) => ({ x: Math.floor(p.x), z: Math.floor(p.z) });
const hdist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

function inBounds(state: SaveState, x: number, y: number, z: number): boolean {
  const [sx, sy, sz] = state.world.size;
  return x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz;
}

// ───────────── reach ─────────────

/** Horizontal distance between cell centres ≤ radius, and target.y − feet.y in [−(down + 1), up]. */
export function inReach(avatar: Pos, cell: Cell): boolean {
  const a = cellOf(avatar);
  if (hdist(a, cell) > REACH.radius) return false;
  const dy = cell.y - Math.round(avatar.y);
  return dy >= -(REACH.down + 1) && dy <= REACH.up;
}

// ───────────── ground drops ─────────────

/** Adds a drop; past the cap the oldest drop goes straight into the inventory, so nothing is ever lost. */
function pushDrop(state: SaveState, item: InventoryId, count: number, c: Cell): GroundDrop {
  const ex = exploreOf(state);
  const d: GroundDrop = { id: ex.nextId++, item, count, x: c.x, y: c.y, z: c.z };
  ex.drops.push(d);
  while (ex.drops.length > PICKUP.maxGroundDrops) {
    const old = ex.drops.shift() as GroundDrop;
    addInv(state, old.item, old.count);
  }
  return d;
}

function oreAt(state: SaveState, x: number, y: number, z: number): OreSpot | undefined {
  return exploreOf(state).ores.find((o) => o.x === x && o.y === y && o.z === z);
}

/**
 * Breaking a block on the island: one ground drop of that block in the emptied cell.
 * Null (nothing changes) for the bottom layer and for an ore spot (the caller starts the ore round instead).
 * A placed ore *block* that isn't an ore spot breaks like any block.
 */
export function breakToDrop(state: SaveState, block: BlockId, x: number, y: number, z: number): GroundDrop | null {
  if (y <= 0) return null;
  if (oreAt(state, x, y, z)) return null;
  return pushDrop(state, block, 1, { x, y, z });
}

/** Picks up every drop within PICKUP.radius (horizontal, from the drop's cell centre) and |dy| ≤ maxDy. */
export function collectDrops(state: SaveState, pos: Pos): GroundDrop[] {
  const ex = exploreOf(state);
  const got: GroundDrop[] = [];
  const keep: GroundDrop[] = [];
  for (const d of ex.drops) {
    const near = Math.hypot(d.x + 0.5 - pos.x, d.z + 0.5 - pos.z) <= PICKUP.radius && Math.abs(d.y - pos.y) <= PICKUP.maxDy;
    (near ? got : keep).push(d);
  }
  if (got.length === 0) return got;
  ex.drops = keep;
  for (const d of got) addInv(state, d.item, d.count);
  return got;
}

// ───────────── ore spots ─────────────

export function oreCap(state: SaveState): number {
  const n = Math.max(1, Math.min(ORE.capByUnlocked.length, state.biomes.unlocked.length));
  return ORE.capByUnlocked[n - 1] as number;
}

/** Ore kind weighted by the current biome. */
export function oreKindFor(state: SaveState, rng: Rng): OreBlock {
  const table = Object.entries(ORE.weights[state.biomes.current]) as [OreBlock, number][];
  const total = table.reduce((a, [, w]) => a + w, 0);
  let r = rng.next() * total;
  for (const [k, w] of table) {
    r -= w;
    if (r < 0) return k;
  }
  return (table[table.length - 1] as [OreBlock, number])[0];
}

/** Ore spots spawned today on the islands the child is NOT on (parked). */
function parkedSpawnsToday(state: SaveState, day: string): number {
  let n = 0;
  for (const isl of Object.values(state.parked ?? {})) {
    if (isl && isl.explore.oreDay === day) n += isl.explore.oreSpawnsToday;
  }
  return n;
}

/** Ore spots spawned on the local day of `now`, on both islands together (≤ ORE.maxSpawnsPerDayTotal). */
export function oreSpawnsTodayTotal(state: SaveState, now: number): number {
  const day = todayKey(now);
  const ex = exploreOf(state);
  return (ex.oreDay === day ? ex.oreSpawnsToday : 0) + parkedSpawnsToday(state, day);
}

/** A completed ⛏ round (all 5 answered). Ore rounds and quit rounds are not counted, so ores never chain. */
export function countMiningRound(state: SaveState): void {
  exploreOf(state).miningRoundsDone += 1;
}

/**
 * Maybe place a new ore spot. `candidates` are exposed natural surface blocks (air above); the ore goes on top,
 * at y + 1. 'round' = right after a completed ⛏ round (call countMiningRound first): guaranteed after the first
 * ever round, else chance 0.6. 'daily' = world mount: guaranteed while no ore has appeared today, but only once
 * the child has finished a ⛏ round (a new player meets ⛏ first). Capped by oreCap, 4 per island per local day
 * and 5 per local day on both islands together (ADR-0050). Every counter is the current island's, except the total.
 * `avatar` (position) defaults to the saved avatar cell. Mutates the state only when an ore spawns.
 */
export function maybeSpawnOre(
  state: SaveState, candidates: readonly Cell[], rng: Rng, now: number, trigger: 'round' | 'daily',
  avatar: { x: number; z: number } = state.world.avatar,
): OreSpot | null {
  const ex = exploreOf(state);
  const day = todayKey(now);
  const spawnsToday = ex.oreDay === day ? ex.oreSpawnsToday : 0;
  if (ex.miningRoundsDone < 1) return null;
  if (ex.ores.length >= oreCap(state) || spawnsToday >= ORE.maxSpawnsPerDay) return null;
  if (spawnsToday + parkedSpawnsToday(state, day) >= ORE.maxSpawnsPerDayTotal) return null;
  if (trigger === 'daily') {
    if (spawnsToday >= ORE.dailyGuaranteed) return null;
  } else {
    const first = ORE.firstOreAfterRound && ex.miningRoundsDone <= 1;
    if (!first && rng.next() >= ORE.spawnChanceAfterRound) return null;
  }
  const me = cellOf(avatar);
  const ok = candidates.filter((c) =>
    inBounds(state, c.x, c.y + 1, c.z)
    && hdist(c, me) >= ORE.minDistFromAvatar
    && ex.ores.every((o) => hdist(c, o) >= ORE.minDistBetween));
  if (ok.length === 0) return null;
  const at = rng.pick(ok);
  const ore: OreSpot = { id: ex.nextId++, block: oreKindFor(state, rng), x: at.x, y: at.y + 1, z: at.z, day };
  ex.ores.push(ore);
  ex.oreDay = day;
  ex.oreSpawnsToday = spawnsToday + 1;
  return ore;
}

/**
 * Loot of an ore mini-round. Pure. Per correct answer: coal ore 2 coal, iron ore 1 iron, gold ore 1 gold,
 * diamond ore a diamond at 0.5 (else 1 gold). Perfect (all ORE.roundSize) adds +1 of the ore's material.
 * The pickaxe adds +1 to every stack.
 */
export function oreRoundLoot(ore: Pick<OreSpot, 'block'>, correctCount: number, state: SaveState, rng: Rng): Drop[] {
  const out: Drop[] = [];
  const add = (id: InventoryId, n: number) => {
    const d = out.find((x) => x.id === id);
    if (d) d.count += n;
    else out.push({ id, count: n });
  };
  const [material, per] = ORE.lootPerCorrect[ore.block];
  for (let i = 0; i < correctCount; i++) {
    if (ore.block === 'diamond-ore') add(rng.next() < ORE.diamondChance ? 'diamond' : 'gold', 1);
    else add(material, per);
  }
  if (correctCount >= ORE.roundSize) add(material, ORE.perfectBonus);
  if (hasTool(state, 'pickaxe')) for (const d of out) d.count += 1;
  return out;
}

/** Split n into at most k near-equal positive parts, largest first. */
function split(n: number, k: number): number[] {
  const parts = Math.max(1, Math.min(n, k));
  const base = Math.floor(n / parts);
  return Array.from({ length: parts }, (_, i) => base + (i < n % parts ? 1 : 0));
}

/**
 * End of an ore round. ≥ 1 correct: the ore spot is removed (the caller clears its voxel) and the loot spills as
 * ground drops: the ore cell first, then the 4 side neighbours that are in bounds, air and standing on a block
 * (needs `probe`; without it everything stays in the ore cell). Each stack splits into up to 3 pieces.
 * 0 correct: the ore stays for another try and nothing drops (no punishment).
 */
export function finishOreRound(state: SaveState, oreId: number, correctCount: number, loot: readonly Drop[], probe?: BlockProbe): GroundDrop[] {
  const ex = exploreOf(state);
  const ore = ex.ores.find((o) => o.id === oreId);
  if (!ore || correctCount < 1) return [];
  ex.ores = ex.ores.filter((o) => o.id !== oreId);
  const cells: Cell[] = [{ x: ore.x, y: ore.y, z: ore.z }];
  if (probe) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const c = { x: ore.x + dx, y: ore.y, z: ore.z + dz };
      if (inBounds(state, c.x, c.y, c.z) && probe(c.x, c.y, c.z) === null && probe(c.x, c.y - 1, c.z) !== null) cells.push(c);
    }
  }
  const out: GroundDrop[] = [];
  for (const d of loot) {
    for (const n of split(d.count, ORE.piecesPerStack)) {
      if (n > 0) out.push(pushDrop(state, d.id, n, cells[out.length % cells.length] as Cell));
    }
  }
  // drops pushed out by the cap are already in the inventory; return only those still on the ground
  return out.filter((d) => ex.drops.includes(d));
}

/**
 * Keeps the explore state in step with the voxel world (call on world mount and after world edits).
 * Ores whose voxel is no longer that ore block are forgotten. A drop in a solid cell is lifted to the first air
 * cell above it; a drop with no air above, or out of bounds, goes into the inventory.
 */
export function pruneExplore(state: SaveState, probe: BlockProbe): { oresRemoved: number; dropsMoved: number; dropsMerged: number } {
  const ex = exploreOf(state);
  const before = ex.ores.length;
  ex.ores = ex.ores.filter((o) => inBounds(state, o.x, o.y, o.z) && probe(o.x, o.y, o.z) === o.block);
  let dropsMoved = 0;
  let dropsMerged = 0;
  const keep: GroundDrop[] = [];
  for (const d of ex.drops) {
    if (!inBounds(state, d.x, d.y, d.z)) { addInv(state, d.item, d.count); dropsMerged++; continue; }
    if (probe(d.x, d.y, d.z) === null) {
      // gravity: a drop never floats (it fell from a broken block up high), so it
      // stays where the figure can walk to it (review finding)
      let y = d.y;
      while (y > 0 && probe(d.x, y - 1, d.z) === null) y--;
      if (y !== d.y) { d.y = y; dropsMoved++; }
      keep.push(d);
      continue;
    }
    let y = d.y + 1;
    while (y < state.world.size[1] && probe(d.x, y, d.z) !== null) y++;
    if (y < state.world.size[1]) { d.y = y; keep.push(d); dropsMoved++; }
    else { addInv(state, d.item, d.count); dropsMerged++; }
  }
  ex.drops = keep;
  return { oresRemoved: before - ex.ores.length, dropsMoved, dropsMerged };
}

// ───────────── night approach ─────────────

/** Mobs may drift toward the figure once graceMs passed since world mount / night start and cooldownMs since the last fight closed. */
export function approachReady(now: number, startedAt: number, lastFightClosedAt: number | null): boolean {
  if (now - startedAt < NIGHT_APPROACH.graceMs) return false;
  return lastFightClosedAt === null || now - lastFightClosedAt >= NIGHT_APPROACH.cooldownMs;
}

// ───────────── tutorial ─────────────

export function markWalked(state: SaveState): void { exploreOf(state).tutorial.walk = true; }
export function markRingUsed(state: SaveState): void { exploreOf(state).tutorial.ring = true; }
export function skipTutorial(state: SaveState): void { exploreOf(state).tutorial.skipped = true; }

/** 'walk' until the first walk, then 'ring' until the first ring action, then null. Skip ends it. */
export function tutorialStep(state: SaveState): 'walk' | 'ring' | null {
  const t = exploreOf(state).tutorial;
  if (t.skipped) return null;
  if (!t.walk) return 'walk';
  if (!t.ring) return 'ring';
  return null;
}
