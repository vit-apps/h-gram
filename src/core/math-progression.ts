/**
 * Math bosses, fact groups and recovery (game-designer, C3; gameplay §1, §6.3).
 * Pure: the math catalog is passed in (core never imports src/math). Every function reads the MATH island through
 * islandOf, so it is correct whether the child is on the math island or the word island (map dots, parents).
 * See design/specs/game-rules-tuning.md ("Math island").
 */
import type {
  FactGroup, FactStep, IslandState, ItemProgress, MathBiomeDef, MathBiomeId, MathCatalog, MathExerciseRef, MathFactItem,
  MathItem, MathItemId, MathLevelId, MathLevelItem, MathStep, Rng, SaveState, SkinId,
} from './types';
import { FACT_LADDER, MATH_LADDER } from './types';
import { islandOf } from './islands';
import { LEARNED_LEVEL } from './mastery';
import { isDue } from './scheduler';
import { BOSS } from './progression';
import { addInv } from './economy';
import { cellFact, TABLE } from './fact-table';

/** One slot of a math boss fight: a level of the biome table, or a fact from a group ('any' = any open group). */
export type MathFightSlot = { level: MathLevelId } | { fact: FactGroup | 'any' };

const L = (level: MathLevelId): MathFightSlot => ({ level });
const F = (fact: FactGroup | 'any'): MathFightSlot => ({ fact });

export const MATH_BOSS = {
  /** A level item counts toward the boss once it is learned AND answered right at least this often. */
  minCorrect: 2,
  /** Biomes whose boss also needs learned facts (valley is the facts biome). */
  factGate: { valley: { group: 'C', learned: 6 } } as Partial<Record<MathBiomeId, { group: FactGroup; learned: number }>>,
  /** Fact warm-ups before the fight (minecart charge-up): timed, hearts not at stake, a spark per correct one. */
  warmups: 2,
  /** Warm-ups once TABLE.bossWarmupRows rows of the multiplication table are crafted (phase 2 §1.8). */
  warmupsWithTable: 3,
  /** The 6 fight exercises per biome, easy → hard (gameplay §1.4). */
  fight: {
    quarry: [L('add.1'), L('add.2'), F('A'), L('add.3'), L('add.4'), L('add.4')],
    canyon: [L('sub.1'), L('add.4'), L('sub.2'), L('sub.3'), L('sub.4'), L('add.5')],
    valley: [F('C'), L('sub.5'), F('C'), L('add.6'), F('C'), L('sub.6')],
    towers: [F('any'), L('mul.1'), L('mul.2'), L('mul.2'), L('mul.3'), L('mul.4')],
    wells: [L('cmp.2'), L('cmp.3'), L('fadd.1'), L('cmp.4'), L('fadd.2'), L('fadd.3')],
    // phase 2 (plan 2026-12-23 §A.6, gameplay phase 2 §3.4 translated to the pedagogy ids)
    falls: [L('fadd.4'), L('fsub.1'), L('cmp.6'), L('fmix.2'), L('fadd.6'), L('cmp.8')],
    farm: [L('rect.1'), L('rect.2'), L('rect.4'), L('rect.6'), L('rect.7'), L('rect.8')],
    temple: [L('poly.3'), L('poly.4'), L('poly.5'), L('poly.7'), L('poly.8'), L('poly.9')],
    village: [L('ops.1'), L('word.1'), L('ops.2'), L('word.3'), L('ops.4'), L('word.5')],
  } as Record<MathBiomeId, readonly MathFightSlot[]>,
  /** The lowest step a fight exercise may have: 'plain' for levels, 'fact-type' for facts (index 1 of each ladder). */
  minFightStep: 1,
  /** First win of a math boss: + the biome's skin, and these (gameplay §3.4). */
  reward: { emerald: 2, apple: 1 },
} as const;

export const FACT_GROUPS = {
  order: ['A', 'B', 'C'] as const satisfies readonly FactGroup[],
  /** A group opens when its biome unlocks, or when this share of all earlier groups' facts is learned. */
  openShare: 0.7,
} as const;

// ───────────── helpers ─────────────

const QUIET_NIGHT: IslandState['night'] = { active: false, mobs: [], lastNightDay: null, pendingMisses: [], fast: [] };

/** The math island's biomes and night; a never-visited island reads as a fresh one (quarry). */
function mathIsland(state: SaveState): Pick<IslandState, 'biomes' | 'night'> {
  return islandOf(state, 'math') ?? { biomes: { unlocked: ['quarry'], current: 'quarry', bossesBeaten: [] }, night: QUIET_NIGHT };
}

const isFact = (i: MathItem): i is MathFactItem => i.kind === 'math-fact';
const isLevel = (i: MathItem): i is MathLevelItem => i.kind === 'math-level';
const learned = (p: ItemProgress | undefined) => (p?.level ?? 0) >= LEARNED_LEVEL;
const levelItemId = (l: MathLevelId) => `m-${l}` as MathItemId;

function currentDef(state: SaveState, cat: MathCatalog): MathBiomeDef | undefined {
  const cur = mathIsland(state).biomes.current;
  return cat.biomes.find((b) => b.id === cur);
}

/** The step at a progress level, clamped to the item's ladder, never below `min` (a ladder index). */
function stepAt(item: Pick<MathItem, 'kind'>, level: number, min = 0): MathStep | FactStep {
  const ladder: readonly (MathStep | FactStep)[] = item.kind === 'math-fact' ? FACT_LADDER : MATH_LADDER;
  return ladder[Math.max(min, Math.min(ladder.length - 1, level))] as MathStep | FactStep;
}

const newSeed = (rng: Rng, used: Set<number>) => {
  let s = rng.int(1, 2 ** 31 - 2);
  while (used.has(s)) s = s === 2 ** 31 - 2 ? 1 : s + 1;
  used.add(s);
  return s;
};

// ───────────── fact groups ─────────────

/**
 * Open fact groups, easiest first. A is always open. B opens when its biome (canyon) unlocks on the math island
 * or when 70% of group A is learned; C when its biome (valley) unlocks or 70% of A∪B is learned.
 */
export function openFactGroups(state: SaveState, cat: MathCatalog): FactGroup[] {
  const facts = cat.items.filter(isFact);
  const unlocked = mathIsland(state).biomes.unlocked;
  const share = (groups: readonly FactGroup[]) => {
    const fs = facts.filter((f) => groups.includes(f.group));
    return fs.length ? fs.filter((f) => learned(state.progress[f.id])).length / fs.length : 0;
  };
  const open: FactGroup[] = [];
  FACT_GROUPS.order.forEach((g, i) => {
    const byBiome = cat.biomes.some((b) => b.factGroup === g && unlocked.includes(b.id));
    if (i === 0 || byBiome || share(FACT_GROUPS.order.slice(0, i)) >= FACT_GROUPS.openShare) open.push(g);
  });
  return open;
}

// ───────────── boss readiness ─────────────

/**
 * Boss progress on the math island's current biome: level items learned with correct ≥ 2, plus (valley) the
 * group-C facts learned, up to the gate. needed = levels + the gate; missing = needed − ready.
 */
export function mathBossProgress(state: SaveState, cat: MathCatalog): { ready: number; needed: number; missing: number } {
  const def = currentDef(state, cat);
  if (!def) return { ready: 0, needed: 0, missing: 0 };
  const ok = (id: string) => {
    const p = state.progress[id];
    return learned(p) && (p?.correct ?? 0) >= MATH_BOSS.minCorrect;
  };
  let ready = def.levels.filter((l) => ok(levelItemId(l))).length;
  let needed = def.levels.length;
  const gate = MATH_BOSS.factGate[def.id];
  if (gate) {
    const group = cat.items.filter((i): i is MathFactItem => isFact(i) && i.group === gate.group);
    const need = Math.min(gate.learned, group.length);
    ready += Math.min(need, group.filter((f) => learned(state.progress[f.id])).length);
    needed += need;
  }
  return { ready, needed, missing: Math.max(0, needed - ready) };
}

/** Rules 1–3 of §1.3: every level ready (+ the valley fact gate), no mobs on the math island, hearts ≥ 3, not beaten. */
export function mathBossReady(state: SaveState, cat: MathCatalog): boolean {
  const m = mathIsland(state);
  const def = currentDef(state, cat);
  if (!def || def.levels.length === 0) return false;
  if (m.biomes.bossesBeaten.includes(def.id)) return false;
  if (m.night.active && m.night.mobs.length > 0) return false;
  if (state.hearts < BOSS.minHearts) return false;
  return mathBossProgress(state, cat).missing === 0;
}

// ───────────── the fight ─────────────

/**
 * Facts of `groups`, best boss candidates first: due (most overdue) → learned (weakest: level, box, least recent)
 * → seen (closest to learned) → unseen (easiest group first, random within). Tonight's mobs and `avoid` are skipped.
 */
function rankedFacts(state: SaveState, cat: MathCatalog, groups: readonly FactGroup[], now: number, rng: Rng, avoid: ReadonlySet<string>): MathFactItem[] {
  const m = mathIsland(state);
  const mobs = new Set(m.night.active ? m.night.mobs : []);
  const pool = rng.shuffle(cat.items.filter((i): i is MathFactItem => isFact(i) && groups.includes(i.group) && !mobs.has(i.id) && !avoid.has(i.id)));
  const key = (f: MathFactItem): number[] => {
    const p = state.progress[f.id];
    const g = FACT_GROUPS.order.indexOf(f.group);
    if (isDue(p, now)) return [0, (p as ItemProgress).due];
    if (p && learned(p)) return [1, p.level, p.box, p.lastSeen];
    if (p && p.seen > 0) return [2, -p.level, p.lastSeen];
    return [3, g];
  };
  const keyed = pool.map((f) => ({ f, k: key(f) }));
  keyed.sort((a, b) => {
    for (let i = 0; i < Math.max(a.k.length, b.k.length); i++) {
      const d = (a.k[i] ?? 0) - (b.k[i] ?? 0);
      if (d !== 0) return d;
    }
    return 0;
  });
  return keyed.map((x) => x.f);
}

function resolveLevel(def: MathBiomeDef, cat: MathCatalog, wanted: MathLevelId, slotIndex: number, slots: number): MathLevelItem | undefined {
  const byId = (l: MathLevelId) => cat.items.find((i): i is MathLevelItem => isLevel(i) && i.level === l);
  const exact = byId(wanted);
  if (exact) return exact;
  // the ladder changed: map the slot onto the biome's own levels, keeping easy → hard
  const own = def.levels.map(byId).filter((i): i is MathLevelItem => !!i);
  if (own.length === 0) return cat.items.find(isLevel);
  return own[Math.min(own.length - 1, Math.round((slotIndex * (own.length - 1)) / Math.max(1, slots - 1)))];
}

/** Rows the child crafted (row 1, the free foundation, never counts). */
function craftedRows(state: SaveState): number[] {
  const rows = state.table?.rowsCrafted ?? [];
  return [...new Set(rows)].filter((r) => Number.isInteger(r) && r >= 2 && r <= 10);
}

/** Boss warm-up facts: 3 once TABLE.bossWarmupRows rows are crafted (not counting row 1), else 2 (phase 2 §1.8). */
export function mathWarmupCount(state: SaveState): number {
  return craftedRows(state).length >= TABLE.bossWarmupRows ? MATH_BOSS.warmupsWithTable : MATH_BOSS.warmups;
}

/**
 * The math boss: 2 warm-up facts (3 with ≥ 3 crafted table rows; facts of crafted rows first, then a due fact,
 * then the weakest learned fact of any open group) and the biome's 6 fight exercises (§1.4), each at its own step but never easier than plain / fact-type. Fight facts
 * avoid the warm-up facts and each other. Every ref has its own seed.
 */
export function mathBossPlan(state: SaveState, cat: MathCatalog, rng: Rng, now: number): { warmups: MathExerciseRef[]; fight: MathExerciseRef[] } {
  const def = currentDef(state, cat) ?? cat.biomes[0];
  const open = openFactGroups(state, cat);
  const seeds = new Set<number>();
  const used = new Set<string>();
  const level = (id: string) => state.progress[id]?.level ?? 0;

  // warm-ups: facts of crafted table rows first (any group: a crafted row is known), then the open-group ranking
  const rowFacts = new Set<string>();
  for (const r of craftedRows(state)) for (let c = 2; c <= 10; c++) { const f = cellFact(r, c); if (f) rowFacts.add(f); }
  const ranked = rankedFacts(state, cat, open, now, rng, used);
  const fromRows = rowFacts.size > 0 ? rankedFacts(state, cat, FACT_GROUPS.order, now, rng, used).filter((f) => rowFacts.has(f.id)) : [];
  const warmPool = [...fromRows, ...ranked.filter((f) => !rowFacts.has(f.id))];
  const warmups: MathExerciseRef[] = [];
  for (const f of warmPool.slice(0, mathWarmupCount(state))) {
    used.add(f.id);
    warmups.push({ itemId: f.id, step: stepAt(f, level(f.id)), seed: newSeed(rng, seeds) });
  }

  const fight: MathExerciseRef[] = [];
  const table = def ? MATH_BOSS.fight[def.id] ?? [] : [];
  table.forEach((slot, i) => {
    let it: MathItem | undefined;
    if ('fact' in slot) {
      const groups = slot.fact === 'any' ? open : [slot.fact];
      it = rankedFacts(state, cat, groups, now, rng, used)[0] ?? rankedFacts(state, cat, groups, now, rng, new Set(fight.map((r) => r.itemId)))[0];
      if (it) used.add(it.id);
    }
    if (!it && def) {
      const wanted = 'level' in slot ? slot.level : (def.levels[Math.min(i, def.levels.length - 1)] as MathLevelId);
      it = resolveLevel(def, cat, wanted, i, table.length);
    }
    if (it) fight.push({ itemId: it.id, step: stepAt(it, level(it.id), MATH_BOSS.minFightStep), seed: newSeed(rng, seeds) });
  });
  return { warmups, fight };
}

const byOrder = (cat: MathCatalog, ids: readonly MathBiomeId[]): MathBiomeId[] =>
  [...ids].sort((x, y) => (cat.biomes.find((d) => d.id === x)?.order ?? 0) - (cat.biomes.find((d) => d.id === y)?.order ?? 0));

/** Biomes with `requires` whose every required boss is beaten (the "all of" rule, plan §A.6: village). */
function requiresMet(cat: MathCatalog, beaten: readonly string[]): MathBiomeId[] {
  return cat.biomes.filter((d) => (d.requires?.length ?? 0) > 0 && d.requires!.every((r) => beaten.includes(r))).map((d) => d.id);
}

/**
 * Marks the math island's current boss beaten and opens its `unlocks` (valley → towers, wells AND temple), plus
 * every biome whose `requires` are now all beaten (farm + temple → village; the order of the two wins doesn't
 * matter). `current` moves to the first newly opened biome; with nothing new (a dead end) to an open, unbeaten
 * biome (first by order); otherwise it stays. The first win also pays MATH_BOSS.reward; the skin is always ensured.
 */
export function winMathBoss(state: SaveState, cat: MathCatalog): { unlocked: MathBiomeId[]; skin: SkinId } {
  const m = islandOf(state, 'math');
  if (!m) return { unlocked: [], skin: 'classic' };
  const b = m.biomes;
  const cur = b.current as MathBiomeId;
  const def = cat.biomes.find((x) => x.id === cur);
  const first = !b.bossesBeaten.includes(cur);
  if (first) b.bossesBeaten.push(cur);
  const skin: SkinId = def?.rewardSkin ?? 'classic';
  if (!state.skins.includes(skin)) state.skins.push(skin);

  const opens = byOrder(cat, [...new Set<MathBiomeId>([...(def?.unlocks ?? []), ...requiresMet(cat, b.bossesBeaten)])]);
  const unlocked: MathBiomeId[] = [];
  for (const u of opens) {
    if (!b.unlocked.includes(u)) { b.unlocked.push(u); unlocked.push(u); }
  }
  const next = byOrder(cat, [...unlocked, ...(def?.unlocks ?? [])]).find((u) => !b.bossesBeaten.includes(u))
    ?? byOrder(cat, b.unlocked as MathBiomeId[]).find((u) => !b.bossesBeaten.includes(u));
  if (next) b.current = next;

  if (first) {
    addInv(state, 'emerald', MATH_BOSS.reward.emerald);
    addInv(state, 'apple', MATH_BOSS.reward.apple);
  }
  return { unlocked, skin };
}

/**
 * On load (A2): opens what the beaten bosses open under today's catalog, for saves whose bosses were beaten
 * before a biome existed (a phase-1 save with valley / wells / towers beaten gets temple / falls / farm, and the
 * village once farm and temple are beaten). Only adds to `unlocked`: never moves `current`, never pays, never
 * touches the beaten list. Ids the catalog doesn't know are ignored. Returns the newly opened biomes by order.
 * Idempotent; works on the parked math island; a never-visited island is left alone.
 */
export function reconcileUnlocks(state: SaveState, cat: MathCatalog): MathBiomeId[] {
  const m = islandOf(state, 'math');
  if (!m) return [];
  const b = m.biomes;
  const known = new Set<string>(cat.biomes.map((d) => d.id));
  const beaten = b.bossesBeaten.filter((x) => known.has(x));
  const want = new Set<MathBiomeId>(requiresMet(cat, beaten));
  for (const id of beaten) for (const u of cat.biomes.find((d) => d.id === id)?.unlocks ?? []) want.add(u);
  const opened = byOrder(cat, [...want].filter((u) => known.has(u) && !b.unlocked.includes(u)));
  b.unlocked.push(...opened);
  return opened;
}

// ───────────── recovery ─────────────

/**
 * Golden-apple recovery (§6.3), never timed. A level item: the SAME item at 'guided' with variant 'recovery'; the
 * generator makes it one level easier (add.3 → an add.2-style exercise; add.1 → add.1 without carries), so progress
 * stays keyed by the missed item. A fact: 'fact-choose' (3 options). `p` and `cat` are accepted for callers that
 * have them; the rule does not depend on them.
 */
export function mathRecoveryRef(id: MathItemId, p: ItemProgress, cat: MathCatalog, seed: number): MathExerciseRef {
  void p; void cat;
  if (id.startsWith('f-')) return { itemId: id, step: 'fact-choose', seed };
  return { itemId: id, step: 'guided', seed, variant: 'recovery' };
}
