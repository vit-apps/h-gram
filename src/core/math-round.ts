/**
 * The math mining round: slots and their exercise steps and order (game-designer, C2; gameplay §2).
 *
 * A round is ROUND_SIZE (5) slots: 4 level slots + 1 fact slot (valley: 3 + 2). The math pool is
 * small (a new player has one open level item), so a level item may fill up to `maxCopies` slots,
 * each with its own seed (a fresh exercise every time). Facts stay unique within a round.
 * Pure: the catalog is passed in; core never imports src/math.
 */
import { LEARNED_LEVEL } from './mastery';
import { mathLadder, mathStepFor } from './math-mastery';
import { openFactGroups } from './math-progression';
import { isDue } from './scheduler';
import { ROUND_SIZE } from './types';
import type {
  FactGroup, ItemProgress, MathBiomeId, MathCatalog, MathExerciseRef, MathFactItem, MathItem, MathItemId,
  MathLevelItem, Rng, SaveState,
} from './types';

export const MATH_ROUND = {
  /** Due level items taken first (most overdue first). */
  maxDue: 2,
  /** New level items per round. */
  maxNewLevels: 1,
  /** No new level while this many level items are seen but not learned. */
  maxLevelsInProgress: 2,
  /** Slots one level item may fill in a round (each with its own seed). */
  maxCopies: 3,
  /** Current-biome share of the in-progress fill. */
  currentBiomeShare: 0.7,
  /** Working set of facts: new facts are introduced only while fewer than this are in progress. */
  maxFactsInProgress: 4,
  /** Below the working-set size, the chance that a fact slot introduces a new fact rather than practising one in progress. */
  newFactChance: 0.5,
  /** Fact slots per round by current biome (the valley is the facts biome). */
  factSlots: { default: 1, valley: 2 } as { readonly default: number } & Readonly<Partial<Record<MathBiomeId, number>>>,
} as const;

/** One slot of a round; the same level item may fill several slots (each with its own seed). */
export interface MathSlot { itemId: MathItemId; seed: number }

const GROUP_ORDER: readonly FactGroup[] = ['A', 'B', 'C'];
const isLevelItem = (i: MathItem): i is MathLevelItem => i.kind === 'math-level';
const isFactItem = (i: MathItem): i is MathFactItem => i.kind === 'math-fact';

/** Picks one item, weaker (lower level) more often: weight = ladder length − level. */
function pickWeighted<T extends MathItem>(items: readonly T[], state: SaveState, rng: Rng): T {
  const w = items.map((i) => Math.max(1, mathLadder(i.id).length - (state.progress[i.id]?.level ?? 0)));
  const total = w.reduce((a, b) => a + b, 0);
  let r = rng.next() * total;
  for (let k = 0; k < items.length; k++) {
    r -= w[k] as number;
    if (r < 0) return items[k] as T;
  }
  return items[items.length - 1] as T;
}

/**
 * The slots of one math mining round on the current (math) island. Level slots, in order:
 * 1. due level items, most overdue first (≤ maxDue);
 * 2. at most one new level of the current biome: the first unseen level whose predecessor in the
 *    biome's list is learned, only while < maxLevelsInProgress level items are in progress
 *    (a brand-new island gets add.1);
 * 3. in progress (seen, level < 2) plus the new level: current biome first (share 0.7), weaker more
 *    often, copies allowed;
 * 4. review of learned levels (overdue ones first, then weakest, then least recently seen), once each;
 * 5. the newest in-progress item repeated up to maxCopies, then any chosen level item;
 * 6. level slots that still can't be filled become extra fact slots (the round stays at 5).
 * Fact slots: a due fact; else (while < maxFactsInProgress facts are in progress) sometimes a new fact
 * from the lowest open group; else one in progress (lower level more often); else the least recently
 * seen learned fact. Tonight's mobs are left out.
 */
export function buildMathRound(state: SaveState, cat: MathCatalog, rng: Rng, now: number): MathSlot[] {
  const mobs = new Set(state.night.active ? state.night.mobs : []);
  const unlocked = new Set<string>(state.biomes.unlocked);
  const prog = (id: string): ItemProgress | undefined => state.progress[id];
  const seen = (id: string) => (prog(id)?.seen ?? 0) > 0;
  const learned = (id: string) => seen(id) && (prog(id) as ItemProgress).level >= LEARNED_LEVEL;
  const inProgress = (id: string) => seen(id) && (prog(id) as ItemProgress).level < LEARNED_LEVEL;

  const allLevels = cat.items.filter(isLevelItem).filter((i) => unlocked.has(i.biome));
  const levels = allLevels.filter((i) => !mobs.has(i.id));
  const facts = cat.items.filter(isFactItem).filter((f) => !mobs.has(f.id));

  const current = state.biomes.current as MathBiomeId;
  const factSlots = Math.min(ROUND_SIZE, MATH_ROUND.factSlots[current] ?? MATH_ROUND.factSlots.default);
  const levelSlots = ROUND_SIZE - factSlots;

  const seeds = new Set<number>();
  const newSeed = (): number => {
    let s = rng.int(1, 0x7fffffff);
    while (seeds.has(s)) s = rng.int(1, 0x7fffffff);
    seeds.add(s);
    return s;
  };

  // ───── level slots ─────
  const chosen: MathSlot[] = [];
  const copies = new Map<string, number>();
  const room = (id: string) => (copies.get(id) ?? 0) < MATH_ROUND.maxCopies;
  const addLevel = (id: MathItemId): boolean => {
    if (chosen.length >= levelSlots || !room(id)) return false;
    chosen.push({ itemId: id, seed: newSeed() });
    copies.set(id, (copies.get(id) ?? 0) + 1);
    return true;
  };

  // 1. due
  const due = levels.filter((i) => isDue(prog(i.id), now)).sort((a, b) => (prog(a.id) as ItemProgress).due - (prog(b.id) as ItemProgress).due);
  for (const i of due.slice(0, MATH_ROUND.maxDue)) addLevel(i.id);

  // 2. one new level of the current biome
  const levelById = new Map(levels.map((i) => [i.id as string, i]));
  const list = (cat.biomes.find((b) => b.id === current)?.levels ?? []).map((l) => `m-${l}` as MathItemId);
  const levelsInProgress = allLevels.filter((i) => inProgress(i.id)).length;
  let fresh: MathLevelItem | undefined;
  if (levelsInProgress < MATH_ROUND.maxLevelsInProgress) {
    for (let k = 0; k < list.length && !fresh; k++) {
      const id = list[k] as MathItemId;
      const pred = k > 0 ? list[k - 1] : undefined;
      if (!seen(id) && (pred === undefined || learned(pred)) && levelById.has(id)) fresh = levelById.get(id);
    }
  }
  if (fresh && MATH_ROUND.maxNewLevels > 0) addLevel(fresh.id);

  // 3. in progress (+ the new level), current biome first, weaker more often, copies allowed
  const fillPool = levels.filter((i) => inProgress(i.id) || i === fresh);
  while (chosen.length < levelSlots) {
    const cands = fillPool.filter((i) => room(i.id));
    if (cands.length === 0) break;
    const cur = cands.filter((i) => i.biome === current);
    const other = cands.filter((i) => i.biome !== current);
    const wantCurrent = rng.next() < MATH_ROUND.currentBiomeShare;
    const from = (wantCurrent && cur.length > 0) || other.length === 0 ? cur : other;
    addLevel(pickWeighted(from, state, rng).id);
  }

  // 4. review of learned levels, once each
  const inRound = (id: string) => copies.has(id);
  const review = levels
    .filter((i) => learned(i.id) && !inRound(i.id))
    .sort((a, b) => {
      const pa = prog(a.id) as ItemProgress;
      const pb = prog(b.id) as ItemProgress;
      const da = isDue(pa, now) ? 0 : 1;
      const db = isDue(pb, now) ? 0 : 1;
      return da - db || (da === 0 ? pa.due - pb.due : 0) || pa.level - pb.level || pa.box - pb.box || pa.lastSeen - pb.lastSeen;
    });
  for (const i of review) addLevel(i.id);

  // 5. repeat the newest in-progress item, then anything already chosen
  const newest = [...new Set(chosen.map((x) => x.itemId))]
    .filter((id) => !learned(id))
    .sort((a, b) => (seen(a) ? 1 : 0) - (seen(b) ? 1 : 0) || (prog(b)?.lastSeen ?? 0) - (prog(a)?.lastSeen ?? 0));
  for (const id of newest) while (addLevel(id));
  for (let added = true; added && chosen.length < levelSlots;) {
    added = false;
    for (const id of [...new Set(chosen.map((x) => x.itemId))]) if (addLevel(id)) added = true;
  }

  // ───── fact slots (the unfilled level slots become extra fact slots) ─────
  const wanted = factSlots + (levelSlots - chosen.length);
  const open = new Set(openFactGroups(state, cat));
  const factIds = new Set<string>();
  let factsInProgress = cat.items.filter(isFactItem).filter((f) => inProgress(f.id)).length;
  const out: MathSlot[] = [...chosen];
  for (let n = 0; n < wanted; n++) {
    const free = facts.filter((f) => !factIds.has(f.id));
    if (free.length === 0) break;
    let pick: MathFactItem | undefined;
    const dueFacts = free.filter((f) => isDue(prog(f.id), now)).sort((a, b) => (prog(a.id) as ItemProgress).due - (prog(b.id) as ItemProgress).due);
    const ipFacts = free.filter((f) => inProgress(f.id));
    const newFacts = free.filter((f) => !seen(f.id) && open.has(f.group));
    const pickNew = (): MathFactItem | undefined => {
      const g = GROUP_ORDER.find((x) => newFacts.some((f) => f.group === x));
      return g ? rng.pick(newFacts.filter((f) => f.group === g)) : undefined;
    };
    if (dueFacts.length > 0) pick = dueFacts[0];
    else if (newFacts.length > 0 && factsInProgress < MATH_ROUND.maxFactsInProgress && (ipFacts.length === 0 || rng.next() < MATH_ROUND.newFactChance)) {
      pick = pickNew();
      factsInProgress += 1;
    } else if (ipFacts.length > 0) pick = pickWeighted(ipFacts, state, rng);
    else {
      const old = free.filter((f) => learned(f.id)).sort((a, b) => (prog(a.id) as ItemProgress).lastSeen - (prog(b.id) as ItemProgress).lastSeen);
      pick = old[0] ?? pickNew();
    }
    if (!pick) break;
    factIds.add(pick.id);
    out.push({ itemId: pick.id, seed: newSeed() });
  }
  return out;
}

/**
 * Exercise refs for the slots of buildMathRound: every slot at its item's own step, with its seed.
 * Order: the level exercises easiest first (the level's position in its skill list, then the step),
 * the fact slots spread through the round (one fact: slot 3 of 5; two: slots 2 and 4), and never the
 * same level item twice in a row when another is left. Unknown ids are skipped.
 */
export function planMathRound(state: SaveState, cat: MathCatalog, slots: readonly MathSlot[], rng: Rng): MathExerciseRef[] {
  const byId = new Map(cat.items.map((i) => [i.id as string, i]));
  const refs: MathExerciseRef[] = slots
    .filter((x) => byId.has(x.itemId))
    .map((x) => ({ itemId: x.itemId, step: mathStepFor(x.itemId, state.progress[x.itemId]), seed: x.seed }));
  const facts = refs.filter((r) => byId.get(r.itemId)?.kind === 'math-fact');
  const rank = (r: MathExerciseRef): [number, number] => {
    const item = byId.get(r.itemId) as MathLevelItem;
    return [item.order, mathLadder(r.itemId).indexOf(r.step)];
  };
  const levels = rng.shuffle(refs.filter((r) => byId.get(r.itemId)?.kind === 'math-level'))
    .sort((a, b) => rank(a)[0] - rank(b)[0] || rank(a)[1] - rank(b)[1]);

  const n = refs.length;
  const k = facts.length;
  const factAt = new Set(Array.from({ length: k }, (_, i) => Math.floor(((2 * i + 1) * n) / (2 * k))));
  const out: MathExerciseRef[] = [];
  for (let pos = 0; pos < n; pos++) {
    if ((factAt.has(pos) && facts.length > 0) || levels.length === 0) {
      out.push(facts.shift() as MathExerciseRef);
      continue;
    }
    const prev = out[out.length - 1]?.itemId;
    let pick = 0;
    if (out.some((r) => byId.get(r.itemId)?.kind === 'math-level')) {
      // avoid a repeat; among the others, the most represented one left (so no run is stranded at the end), easiest on ties
      const left = new Map<string, number>();
      for (const r of levels) left.set(r.itemId, (left.get(r.itemId) ?? 0) + 1);
      pick = -1;
      levels.forEach((r, i) => {
        if (r.itemId === prev) return;
        if (pick < 0 || (left.get(r.itemId) ?? 0) > (left.get((levels[pick] as MathExerciseRef).itemId) ?? 0)) pick = i;
      });
      if (pick < 0) pick = 0;
    } else if (levels[0]?.itemId === prev) {
      pick = Math.max(0, levels.findIndex((r) => r.itemId !== prev));
    }
    out.push(...levels.splice(pick, 1));
  }
  return out;
}

/**
 * The gentle second chance (gameplay §2.2): after a miss on `refs[missedIndex]`, the later copies of
 * that level item in the round drop to 'guided' (never up). Facts and recovery exercises are left
 * alone. Pure: returns a new array (the same refs when nothing applies).
 */
export function downgradeAfterMiss(refs: readonly MathExerciseRef[], missedIndex: number): MathExerciseRef[] {
  const missed = refs[missedIndex];
  if (!missed || missed.itemId.startsWith('f-') || missed.variant === 'recovery') return [...refs];
  return refs.map((r, i) =>
    i > missedIndex && r.itemId === missed.itemId && r.variant !== 'recovery' && r.step !== 'guided' ? { ...r, step: 'guided' } : r);
}
