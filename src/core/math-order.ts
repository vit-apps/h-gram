/**
 * The math villager's daily order (הבנאי) (game-designer, C3; gameplay §6.4).
 * Parents can't add math lists in phase 1, so the builder gives one order a day instead of a list quest:
 * 2 rounds of 4 of the child's weakest seen math items, 1 fact per round, untimed, hearts at stake.
 * Pure; reads and writes the MATH island through islandOf (correct from either island).
 */
import type { BlockId, IslandState, ItemProgress, MathBiomeId, MathCatalog, MathFactItem, MathItem, MathItemId, MathLevelItem, Rng, SaveState } from './types';
import type { Drop } from './economy';
import { applyDrops } from './economy';
import { islandOf, isMathItemId } from './islands';
import { todayKey } from './state';
import { openFactGroups } from './math-progression';
import type { MathSlot } from './math-round';

export const MATH_ORDER = {
  rounds: 2,
  roundSize: 4,
  factsPerRound: 1,
  /** Index of the fact in a round (the quick "hop" between two long exercises, as in mining). */
  factSlot: 2,
  /** The weakest seen level items an order draws from. */
  levelPool: 3,
  /** Copies of one level item in a round; empty slots then go to extra facts. */
  maxCopiesPerRound: 2,
  emerald: 1,
  /** Pieces of the current biome's signature block. */
  signatureCount: 2,
} as const;

/** Each math biome's signature block (the order's reward, the builder's material). */
export const SIGNATURE_BLOCK: Record<MathBiomeId, BlockId> = {
  quarry: 'number-stone', canyon: 'rock-band', valley: 'rail', towers: 'beam', wells: 'well-stone',
  falls: 'cascade-stone', farm: 'hay', temple: 'crystal', village: 'market-stall',
};

const isFact = (i: MathItem): i is MathFactItem => i.kind === 'math-fact';
const isLevel = (i: MathItem): i is MathLevelItem => i.kind === 'math-level';
const seenToday = (p: ItemProgress | undefined, day: string) => !!p && p.seen > 0 && p.lastSeen > 0 && todayKey(p.lastSeen) === day;

/**
 * "A completed math round today", from what the save holds: the math island counted a completed ⛏ round
 * (explore.miningRoundsDone ≥ 1) and today a level item AND a fact were answered (every math round has both).
 * The save has no per-day round counter; see game-rules-tuning.md.
 */
function mathRoundToday(state: SaveState, m: IslandState, now: number): boolean {
  if (m.explore.miningRoundsDone < 1) return false;
  const day = todayKey(now);
  let level = false;
  let fact = false;
  for (const [id, p] of Object.entries(state.progress)) {
    if (!isMathItemId(id) || !seenToday(p, day)) continue;
    if (id.startsWith('f-')) fact = true;
    else level = true;
    if (level && fact) return true;
  }
  return false;
}

/** Once per local day, after a math round today, while no math night is active. */
export function mathOrderReady(state: SaveState, now: number): boolean {
  const m = islandOf(state, 'math');
  if (!m) return false;
  if (m.orderDay === todayKey(now)) return false;
  if (m.night.active) return false;
  return mathRoundToday(state, m, now);
}

function weakestFirst<T extends MathItem>(state: SaveState, items: T[]): T[] {
  return items.slice().sort((a, b) => {
    const pa = state.progress[a.id] as ItemProgress;
    const pb = state.progress[b.id] as ItemProgress;
    return pa.level - pb.level || pa.due - pb.due || (isLevel(a) && isLevel(b) ? a.order - b.order : 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
}

/**
 * The order's 2 rounds of 4. Level slots come from the 3 weakest seen level items (lowest level, then most
 * overdue), at most 2 copies of one item per round; a child with fewer seen levels gets extra facts instead.
 * With no seen level item, the current biome's first level is used. Facts: the weakest seen facts, then new
 * ones from the open groups (easiest group first); unique across the order. Tonight's mobs are left out.
 * Each round: level slots easiest first, the fact at slot 3.
 */
export function mathOrderRounds(state: SaveState, cat: MathCatalog, rng: Rng, now: number): MathSlot[][] {
  void now;
  const m = islandOf(state, 'math');
  const mobs = new Set(m?.night.active ? m.night.mobs : []);
  const seen = (i: MathItem) => (state.progress[i.id]?.seen ?? 0) > 0 && !mobs.has(i.id);

  let levels: MathLevelItem[] = weakestFirst(state, cat.items.filter(isLevel).filter(seen)).slice(0, MATH_ORDER.levelPool);
  if (levels.length === 0) {
    const cur = m?.biomes.current ?? 'quarry';
    const free = cat.items.filter(isLevel).filter((i) => !mobs.has(i.id)).sort((a, b) => a.order - b.order);
    const first = free.find((i) => i.biome === cur) ?? free[0];
    levels = first ? [first] : [];
  }

  const open = openFactGroups(state, cat);
  const groupRank = (f: MathFactItem) => open.indexOf(f.group);
  const unseenFacts = rng.shuffle(cat.items.filter(isFact).filter((f) => !seen(f) && !mobs.has(f.id) && open.includes(f.group)))
    .sort((a, b) => groupRank(a) - groupRank(b));
  const facts: MathFactItem[] = [...weakestFirst(state, cat.items.filter(isFact).filter(seen)), ...unseenFacts];

  const seeds = new Set<number>();
  const seed = () => {
    let s = rng.int(1, 2 ** 31 - 2);
    while (seeds.has(s)) s = s === 2 ** 31 - 2 ? 1 : s + 1;
    seeds.add(s);
    return s;
  };

  const rounds: MathSlot[][] = [];
  let li = 0;
  let fi = 0;
  for (let r = 0; r < MATH_ORDER.rounds; r++) {
    const lv: MathLevelItem[] = [];
    const want = MATH_ORDER.roundSize - MATH_ORDER.factsPerRound;
    const copies = new Map<string, number>();
    for (let tries = 0; lv.length < want && tries < levels.length * MATH_ORDER.maxCopiesPerRound * 2 && levels.length > 0; tries++) {
      const it = levels[li % levels.length] as MathLevelItem;
      li++;
      if ((copies.get(it.id) ?? 0) >= MATH_ORDER.maxCopiesPerRound) continue;
      copies.set(it.id, (copies.get(it.id) ?? 0) + 1);
      lv.push(it);
    }
    lv.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
    const fs: MathFactItem[] = [];
    while (lv.length + fs.length < MATH_ORDER.roundSize && fi < facts.length) fs.push(facts[fi++] as MathFactItem);
    // no facts left at all: more copies of the level items
    while (lv.length + fs.length < MATH_ORDER.roundSize && levels.length > 0) lv.push(levels[li++ % levels.length] as MathLevelItem);

    const round: MathSlot[] = lv.map((i) => ({ itemId: i.id as MathItemId, seed: seed() }));
    const at = Math.min(MATH_ORDER.factSlot, round.length);
    round.splice(at, 0, ...fs.map((f) => ({ itemId: f.id as MathItemId, seed: seed() })));
    rounds.push(round);
  }
  return rounds;
}

/**
 * The order is done: +1 emerald and 2 of the current biome's signature block, applied to the inventory and
 * returned; marks the math island's orderDay (checkAchievements then gives 'quest-done' the first time).
 * A second call on the same local day pays nothing and returns [].
 */
export function completeMathOrder(state: SaveState, cat: MathCatalog, now: number): Drop[] {
  void cat;
  const m = islandOf(state, 'math');
  if (!m) return [];
  const day = todayKey(now);
  if (m.orderDay === day) return [];
  // orderDay is a primitive: write it on the real holder (top level when current, the parked copy otherwise)
  if (state.currentIsland === 'math') state.orderDay = day;
  else (state.parked.math as IslandState).orderDay = day;
  const biome = m.biomes.current as MathBiomeId;
  const drops: Drop[] = [
    { id: 'emerald', count: MATH_ORDER.emerald },
    { id: SIGNATURE_BLOCK[biome] ?? 'number-stone', count: MATH_ORDER.signatureCount },
  ];
  applyDrops(state, drops);
  return drops;
}
