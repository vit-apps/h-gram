/**
 * The math mining round: slots and their exercise steps and order (game-designer, C2; gameplay §2).
 *
 * A round is ROUND_SIZE (5) slots: 4 level slots + 1 fact slot (valley: 3 + 2; village: 3 + 1, phase-2 §3.4). The math pool is
 * small (a new player has one open level item), so a level item may fill up to `maxCopies` slots,
 * each with its own seed (a fresh exercise every time). Facts stay unique within a round.
 * Pure: the catalog is passed in; core never imports src/math.
 */
import { LEARNED_LEVEL } from './mastery';
import { mathLadder, mathStepFor } from './math-mastery';
import { openFactGroups } from './math-progression';
import { closestRow, closestRowFacts } from './fact-table';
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
  factSlots: { default: 1, valley: 2, village: 1 } as { readonly default: number } & Readonly<Partial<Record<MathBiomeId, number>>>,
  /** Slots per round by current biome. The village is 3 + 1: a word problem takes 1–3 minutes (phase-2 gameplay §3.4). */
  roundSize: { default: ROUND_SIZE, village: 4 } as { readonly default: number } & Readonly<Partial<Record<MathBiomeId, number>>>,
  /** Sign attention (phase-2 pedagogy): column levels from this number on (add.5, sub.5) mix + and − at solo. */
  signMixFrom: 5,
  /**
   * Row tie-break for NEW facts only while the closest row is at most this many cells from ready (= GOAL.tableCloseCells,
   * when its goal chip shows). In-progress facts prefer the row always. Reason: the table pacing sim (60 seeds) — pulling
   * new facts onto a far row gave the average child 50% more "no new block today" sessions (15 vs 10).
   */
  rowNewCloseCells: 3,
} as const;

/** Slots of a math round in this biome (5; the village 4). */
export function mathRoundSize(biome: MathBiomeId): number {
  return MATH_ROUND.roundSize[biome] ?? MATH_ROUND.roundSize.default;
}

/** 'add' or 'sub' for a column level item at or above MATH_ROUND.signMixFrom, else null. */
function signOf(i: MathLevelItem): 'add' | 'sub' | null {
  if (i.skill !== 'add' && i.skill !== 'sub') return null;
  return Number(i.level.split('.')[1]) >= MATH_ROUND.signMixFrom ? i.skill : null;
}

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
 * 6. sign attention (phase 2): when a level slot holds a column item ≥ add.5 / sub.5 at solo and every such item
 *    in the round has the same sign, the least recently seen item of the other sign (≥ 5, already seen, solo
 *    first) takes a repeated copy or a not-due review slot. Due and new-level slots are never taken;
 * 7. level slots that still can't be filled become extra fact slots (the round stays at mathRoundSize).
 * Fact slots: a due fact; else (while < maxFactsInProgress facts are in progress) sometimes a new fact
 * from the current biome's factGroup while it is open and has an unseen fact (valley → C; the "valley wall" fix),
 * else from the lowest open group; else one in progress (lower level more often); else the least recently
 * seen learned fact. Tonight's mobs are left out. Tie-break (phase 2 §1.6): once the table frame has its
 * foundation, the in-progress choice prefers facts of the closest unfinished row (closestRowFacts), and the new-fact
 * choice too while that row is ≤ rowNewCloseCells from ready (inside the chosen group); a due fact always comes first.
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
  const size = mathRoundSize(current);
  const factSlots = Math.min(size, MATH_ROUND.factSlots[current] ?? MATH_ROUND.factSlots.default);
  const levelSlots = size - factSlots;

  const seeds = new Set<number>();
  const newSeed = (): number => {
    let s = rng.int(1, 0x7fffffff);
    while (seeds.has(s)) s = rng.int(1, 0x7fffffff);
    seeds.add(s);
    return s;
  };

  // ───── level slots ─────
  const chosen: MathSlot[] = [];
  /** Why each slot was taken (parallel to chosen): due and new-level slots are never swapped by the sign mix. */
  const why: ('due' | 'new' | 'fill' | 'review' | 'repeat')[] = [];
  let tag: (typeof why)[number] = 'due';
  const copies = new Map<string, number>();
  const room = (id: string) => (copies.get(id) ?? 0) < MATH_ROUND.maxCopies;
  const addLevel = (id: MathItemId): boolean => {
    if (chosen.length >= levelSlots || !room(id)) return false;
    chosen.push({ itemId: id, seed: newSeed() });
    why.push(tag);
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
  tag = 'new';
  if (fresh && MATH_ROUND.maxNewLevels > 0) addLevel(fresh.id);
  tag = 'fill';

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
  tag = 'review';
  for (const i of review) addLevel(i.id);
  tag = 'repeat';

  // 5. repeat the newest in-progress item, then anything already chosen
  const newest = [...new Set(chosen.map((x) => x.itemId))]
    .filter((id) => !learned(id))
    .sort((a, b) => (seen(a) ? 1 : 0) - (seen(b) ? 1 : 0) || (prog(b)?.lastSeen ?? 0) - (prog(a)?.lastSeen ?? 0));
  for (const id of newest) while (addLevel(id));
  for (let added = true; added && chosen.length < levelSlots;) {
    added = false;
    for (const id of [...new Set(chosen.map((x) => x.itemId))]) if (addLevel(id)) added = true;
  }

  // 6. sign attention: a solo column round from ≥ add.5 / sub.5 holds both + and −
  mixSigns(state, levels, chosen, why, copies, now);

  // ───── fact slots (the unfilled level slots become extra fact slots) ─────
  const wanted = factSlots + (levelSlots - chosen.length);
  const open = new Set(openFactGroups(state, cat));
  // the valley wall: the current biome's own fact group (valley → C) gives new facts first while it is open
  const biomeGroup = cat.biomes.find((b) => b.id === current)?.factGroup;
  const factIds = new Set<string>();
  let factsInProgress = cat.items.filter(isFactItem).filter((f) => inProgress(f.id)).length;
  // the closest table row (a tie-break only); the table is asked once its frame has the foundation
  const askTable = !!state.table?.foundationGiven && wanted > 0;
  const rowFacts = new Set<string>(askTable ? closestRowFacts(state, cat) : []);
  const rowClose = rowFacts.size > 0 && (closestRow(state, cat)?.missing ?? Infinity) <= MATH_ROUND.rowNewCloseCells;
  const preferRow = <T extends MathFactItem>(list: readonly T[]): readonly T[] => {
    const inRow = list.filter((f) => rowFacts.has(f.id));
    return inRow.length > 0 ? inRow : list;
  };
  const out: MathSlot[] = [...chosen];
  for (let n = 0; n < wanted; n++) {
    const free = facts.filter((f) => !factIds.has(f.id));
    if (free.length === 0) break;
    let pick: MathFactItem | undefined;
    const dueFacts = free.filter((f) => isDue(prog(f.id), now)).sort((a, b) => (prog(a.id) as ItemProgress).due - (prog(b.id) as ItemProgress).due);
    const ipFacts = free.filter((f) => inProgress(f.id));
    const newFacts = free.filter((f) => !seen(f.id) && open.has(f.group));
    const pickNew = (): MathFactItem | undefined => {
      const g = [biomeGroup, ...GROUP_ORDER].find((x) => x !== undefined && newFacts.some((f) => f.group === x));
      const inGroup = g ? newFacts.filter((f) => f.group === g) : [];
      return g ? rng.pick(rowClose ? preferRow(inGroup) : inGroup) : undefined;
    };
    if (dueFacts.length > 0) pick = dueFacts[0];
    else if (newFacts.length > 0 && factsInProgress < MATH_ROUND.maxFactsInProgress && (ipFacts.length === 0 || rng.next() < MATH_ROUND.newFactChance)) {
      pick = pickNew();
      factsInProgress += 1;
    } else if (ipFacts.length > 0) pick = pickWeighted(preferRow(ipFacts), state, rng);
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
 * Sign attention (buildMathRound step 6). Mutates chosen / why / copies. Never a new or unseen level, never a mob
 * (`levels` excludes them), never a due or new-level slot; the round size does not change.
 */
function mixSigns(
  state: SaveState, levels: readonly MathLevelItem[], chosen: MathSlot[], why: string[], copies: Map<string, number>, now: number,
): void {
  const byId = new Map(levels.map((i) => [i.id as string, i]));
  const p = (id: string) => state.progress[id];
  const atSolo = (id: string) => mathStepFor(id as MathItemId, p(id)) === 'solo';
  const signed = chosen.map((x) => byId.get(x.itemId)).filter((i): i is MathLevelItem => !!i && signOf(i) !== null);
  if (!signed.some((i) => atSolo(i.id))) return;
  const signs = new Set(signed.map(signOf));
  if (signs.size !== 1) return;
  const other = signs.has('add') ? 'sub' : 'add';
  const cand = levels
    .filter((i) => signOf(i) === other && (p(i.id)?.seen ?? 0) > 0 && !copies.has(i.id))
    .sort((a, b) => (atSolo(a.id) ? 0 : 1) - (atSolo(b.id) ? 0 : 1) || (p(a.id)?.lastSeen ?? 0) - (p(b.id)?.lastSeen ?? 0))[0];
  if (!cand) return;
  // the slot to give up: the last repeated copy, else the last review slot that is not due
  let at = -1;
  for (let k = chosen.length - 1; k >= 0 && at < 0; k--) {
    const id = (chosen[k] as MathSlot).itemId;
    if (why[k] !== 'due' && why[k] !== 'new' && (copies.get(id) ?? 0) > 1) at = k;
  }
  for (let k = chosen.length - 1; k >= 0 && at < 0; k--) {
    if (why[k] === 'review' && !isDue(p((chosen[k] as MathSlot).itemId), now)) at = k;
  }
  if (at < 0) return;
  const old = (chosen[at] as MathSlot).itemId;
  copies.set(old, (copies.get(old) ?? 1) - 1);
  if (copies.get(old) === 0) copies.delete(old);
  chosen[at] = { itemId: cand.id, seed: (chosen[at] as MathSlot).seed };
  why[at] = 'review';
  copies.set(cand.id, 1);
}

/**
 * Exercise refs for the slots of buildMathRound: every slot at its item's own step, with its seed.
 * Order: the level exercises easiest first (the level's position in its skill list, then the step),
 * the fact slots spread through the round (one fact: slot 3 of 5; two: slots 2 and 4), and never the
 * same level item twice in a row when another is left. Sign attention: when the round holds both + and − column
 * items ≥ add.5 / sub.5 and at least one is at solo, the solo ones share one rank, so their order is random.
 * Unknown ids are skipped.
 */
export function planMathRound(state: SaveState, cat: MathCatalog, slots: readonly MathSlot[], rng: Rng): MathExerciseRef[] {
  const byId = new Map(cat.items.map((i) => [i.id as string, i]));
  const refs: MathExerciseRef[] = slots
    .filter((x) => byId.has(x.itemId))
    .map((x) => ({ itemId: x.itemId, step: mathStepFor(x.itemId, state.progress[x.itemId]), seed: x.seed }));
  const facts = refs.filter((r) => byId.get(r.itemId)?.kind === 'math-fact');
  const levelRefs = refs.filter((r) => byId.get(r.itemId)?.kind === 'math-level');
  const signed = levelRefs.filter((r) => signOf(byId.get(r.itemId) as MathLevelItem) !== null);
  const soloSigned = signed.filter((r) => r.step === 'solo');
  const mixed = soloSigned.length > 0 && new Set(signed.map((r) => signOf(byId.get(r.itemId) as MathLevelItem))).size === 2;
  const soloRank = Math.min(...soloSigned.map((r) => (byId.get(r.itemId) as MathLevelItem).order));
  const rank = (r: MathExerciseRef): [number, number] => {
    const item = byId.get(r.itemId) as MathLevelItem;
    if (mixed && r.step === 'solo' && signOf(item) !== null) return [soloRank, mathLadder(r.itemId).indexOf('solo')];
    return [item.order, mathLadder(r.itemId).indexOf(r.step)];
  };
  const levels = rng.shuffle(levelRefs)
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
