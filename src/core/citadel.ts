/**
 * The citadel (word island advanced games; spelling-advanced-gameplay §1–§5). game-designer, task C-CIT.
 * Unlocks, keys, tiers, stars, the run chest, and recordCitadelWord. Pure: content is passed in.
 * Numbers and their reasons: design/specs/spelling-advanced-gameplay.md §1–§4 (tuning rows in game-rules-tuning.md).
 */
import type {
  BiomeId, BlockId, CitadelReward, CitadelRunResult, CitadelStation, CitadelTier, CitadelView, CitadelWordOutcome,
  ContentItem, InventoryId, IslandState, Rng, SaveState,
} from './types';
import { CITADEL_STATIONS, CITADEL_TIERS } from './types';
import { applyDrops, COMMON_DROPS, type Drop, XP } from './economy';
import { EVENT_REWARD } from './events';
import { islandOf, isWordItemId } from './islands';
import { FAST_TRACK_MS } from './mastery';
import { applyAnswer, HEARTS_REGEN } from './progression';
import { isDue } from './scheduler';
import { todayKey } from './state';

export const CITADEL = {
  maxKeys: 3,
  lanterns: 3,
  /** Opens with this word boss beaten … */
  openAtBoss: { bridge: 'meadow', duel: 'forest', detective: 'desert', forge: 'mountains', arena: 'caves', scroll: 'fire' },
  /**
   * … or by the fast lane (built-in items): `count` items at level ≥ `level` with at most `maxWrong` misses ever.
   * Tuned on the citadel pacing sim (tests/unit/core/citadel-pacing.test.ts): word levels plateau at 3 in the first
   * weeks, so the spec's level-4/5 lanes never fired before their bosses. "Level 3 with at most 1 miss" is what
   * separates a strong reader (about 40 such words by day 4) from an average one (about 20 after 2 weeks).
   */
  fastLane: {
    bridge: { kind: 'sentence', count: 5, level: 2, maxWrong: Infinity },
    duel: { kind: 'word', count: 20, level: 3, maxWrong: 1 },
    detective: { kind: 'sentence', count: 8, level: 2, maxWrong: Infinity },
    forge: { kind: 'word', count: 25, level: 3, maxWrong: 1 },
    arena: { kind: 'word', count: 35, level: 3, maxWrong: 1 },
  },
  /**
   * The scroll also opens with ≥ 2 stars at diamond on all 5 stations (the citadel mastered).
   * Tuned: "2 stars at any tier" let a strong reader win the climax on day 3 (spec: week 1–2).
   */
  scrollStars: 2,
  scrollTier: 'diamond' as CitadelTier,
  /** A tier opens after this many stars on the tier below. */
  tierOpenStars: 2,
  /** The scroll needs hearts ≥ this and no mobs waiting. */
  scrollMinHearts: 3,
  /** Runs kept for the suggestion; two runs at or below lowStars in a row suggest one tier down. */
  recentRuns: 3,
  lowStars: 1,
} as const;

/** The run chest (gameplay §4.1). Rares follow EVENT_REWARD.rareByBiomes (iron ×2 / gold / diamond by word biomes). */
export const CITADEL_REWARD = {
  commonPerCorrect: 2,
  apple: 1,
  /** Rares at 2 stars and 3 stars (cumulative: 3 stars = 2 rares). */
  rareAt: [[2, 1], [3, 1]] as const,
  /** The first (free) run of the day at a station, when it is finished. */
  dailyFirstRare: 1,
  /** First 3 stars at each tier of each of the 5 stations, once (15 in all). */
  tierEmerald: 1,
  arenaBestRare: 1,
  scrollEmeralds: 2,
  scrollGoldenApple: 1,
} as const;

/** Distinct stations with a correct production that seal an item (gameplay §2.3). */
export const SEAL_STATIONS = 3;

export type CitadelBlock = 'locked' | 'no-key' | 'night' | 'no-hearts' | 'tier-locked' | 'mobs-waiting';

/** The five stations that have tiers of stars, emeralds and tower floors (the scroll is the boss). */
const STAR_STATIONS = CITADEL_STATIONS.filter((s) => s !== 'scroll');

/** The word island's state (live when the child is there, the parked copy otherwise). */
function wordIsland(state: SaveState): IslandState | null {
  return islandOf(state, 'word');
}

const starsOf = (state: SaveState, station: CitadelStation): [number, number, number] =>
  state.citadel.stars[station] ?? [0, 0, 0];

function laneMet(state: SaveState, station: Exclude<CitadelStation, 'scroll'>, content: readonly ContentItem[]): boolean {
  const lane = CITADEL.fastLane[station];
  let n = 0;
  for (const c of content) {
    if (c.kind !== lane.kind || c.source !== 'builtin' || c.track === 'citadel') continue;
    const p = state.progress[c.id];
    if (!p || p.level < lane.level || p.correct < 1) continue;
    if (p.wrong > lane.maxWrong) continue;
    n += 1;
    if (n >= lane.count) return true;
  }
  return false;
}

function stationMet(state: SaveState, station: CitadelStation, content: readonly ContentItem[]): boolean {
  const beaten = wordIsland(state)?.biomes.bossesBeaten ?? [];
  if (beaten.includes(CITADEL.openAtBoss[station] as BiomeId)) return true;
  if (station === 'scroll') {
    const from = CITADEL_TIERS.indexOf(CITADEL.scrollTier);
    return STAR_STATIONS.every((s) => Math.max(...starsOf(state, s).slice(from)) >= CITADEL.scrollStars);
  }
  return laneMet(state, station, content);
}

/**
 * Opens every station whose boss or fast lane is met; returns the newly opened ones (fanfare, goal chip).
 * Stations open in CITADEL_STATIONS order: a station waits for the one before it.
 */
export function openStations(state: SaveState, content: readonly ContentItem[]): CitadelStation[] {
  const c = state.citadel;
  const out: CitadelStation[] = [];
  for (const station of CITADEL_STATIONS) {
    if (c.opened.includes(station)) continue;
    if (!stationMet(state, station, content)) break;
    c.opened.push(station);
    out.push(station);
  }
  return out;
}

/**
 * +1 key for a finished word-island mining round (any score), up to CITADEL.maxKeys. Returns true if one was added.
 * No keys before the citadel exists (station 1 open) and none from the math island.
 */
export function grantCitadelKey(state: SaveState): boolean {
  const c = state.citadel;
  if (state.currentIsland !== 'word' || c.opened.length === 0 || c.keys >= CITADEL.maxKeys) return false;
  c.keys += 1;
  return true;
}

/** Can a run start now? The first run of the day per station is free; otherwise it costs a key. */
export function canStartRun(state: SaveState, station: CitadelStation, tier: CitadelTier, now: number):
  { ok: true; free: boolean } | { ok: false; reason: CitadelBlock } {
  const c = state.citadel;
  if (!c.opened.includes(station)) return { ok: false, reason: 'locked' };
  if (!openTiers(state, station).includes(tier)) return { ok: false, reason: 'tier-locked' };
  const night = wordIsland(state)?.night;
  if (night?.active) return { ok: false, reason: 'night' };
  if (state.hearts <= 0) return { ok: false, reason: 'no-hearts' };
  if (station === 'scroll') {
    if (state.hearts < CITADEL.scrollMinHearts) return { ok: false, reason: 'no-hearts' };
    if ((night?.mobs.length ?? 0) > 0) return { ok: false, reason: 'mobs-waiting' };
  }
  if (c.dailyFree[station] !== todayKey(now)) return { ok: true, free: true };
  if (c.keys > 0) return { ok: true, free: false };
  return { ok: false, reason: 'no-key' };
}

/** Spends the key (or the daily free run). Call only after canStartRun ok (throws otherwise, nothing spent). */
export function startRun(state: SaveState, station: CitadelStation, tier: CitadelTier, now: number): { free: boolean } {
  const can = canStartRun(state, station, tier, now);
  if (!can.ok) throw new Error(`citadel: run refused (${can.reason})`);
  if (can.free) state.citadel.dailyFree[station] = todayKey(now);
  else state.citadel.keys -= 1;
  return { free: can.free };
}

/** Stone always; iron after CITADEL.tierOpenStars at stone; diamond after as many at iron. */
export function openTiers(state: SaveState, station: CitadelStation): CitadelTier[] {
  const st = starsOf(state, station);
  const out: CitadelTier[] = ['stone'];
  for (let i = 1; i < CITADEL_TIERS.length; i++) {
    if ((st[i - 1] as number) < CITADEL.tierOpenStars) break;
    out.push(CITADEL_TIERS[i] as CitadelTier);
  }
  return out;
}

/**
 * The highest open tier (it opened because the tier below averaged well); one tier down, gently, after two
 * 0–1 star runs in a row. Never forced: the child may pick any open tier.
 */
export function suggestTier(state: SaveState, station: CitadelStation): CitadelTier {
  const open = openTiers(state, station);
  const recent = state.citadel.recent[station] ?? [];
  const lastTwo = recent.slice(-2);
  const struggling = lastTwo.length === 2 && lastTwo.every((s) => s <= CITADEL.lowStars);
  return open[Math.max(0, open.length - 1 - (struggling ? 1 : 0))] as CitadelTier;
}

/** 3 = no lantern lost, 2 = 1 lost, 1 = finished, 0 = ran out. */
export function starsFor(lanternsLost: number, completed: boolean): number {
  if (!completed) return 0;
  return lanternsLost === 0 ? 3 : lanternsLost === 1 ? 2 : 1;
}

// ───────────── the chest ─────────────

function commonBlock(state: SaveState, rng: Rng): BlockId {
  const biome = wordIsland(state)?.biomes.current ?? 'meadow';
  const table = COMMON_DROPS[biome];
  const total = table.reduce((s, [, w]) => s + w, 0);
  let r = rng.next() * total;
  for (const [b, w] of table) { r -= w; if (r < 0) return b; }
  return (table[table.length - 1] as [BlockId, number])[0];
}

function rare(state: SaveState): Drop {
  const n = wordIsland(state)?.biomes.unlocked.length ?? 1;
  let pick: readonly [number, InventoryId, number] = EVENT_REWARD.rareByBiomes[0];
  for (const row of EVENT_REWARD.rareByBiomes) if (n >= row[0]) pick = row;
  return { id: pick[1], count: pick[2] };
}

/**
 * Stars, chest, one-off emeralds, arena best, scroll win, family shelf, recent runs. Mutates state (the inventory too).
 * `opts.free`: the run was the daily free one (startRun's answer), which pays the "daily first clear" rare when finished.
 * The emeralds are paid into the inventory and reported in `emeralds` only (not in `items`).
 */
export function settleRun(state: SaveState, run: CitadelRunResult, rng: Rng, now: number, opts: { free?: boolean } = {}): CitadelReward {
  void now;
  const c = state.citadel;
  const stars = starsFor(run.lanternsLost, run.completed);
  const t = CITADEL_TIERS.indexOf(run.tier);
  const best = [...starsOf(state, run.station)] as [number, number, number];
  if (t >= 0 && stars > (best[t] as number)) best[t] = stars;
  c.stars[run.station] = best;
  c.recent[run.station] = [...(c.recent[run.station] ?? []), stars].slice(-CITADEL.recentRuns);

  const drops: Drop[] = [];
  for (let i = 0; i < Math.max(0, Math.floor(run.correctWords)); i++) drops.push({ id: commonBlock(state, rng), count: CITADEL_REWARD.commonPerCorrect });
  drops.push({ id: 'apple', count: CITADEL_REWARD.apple });
  for (const [at, n] of CITADEL_REWARD.rareAt) if (stars >= at) for (let i = 0; i < n; i++) drops.push(rare(state));
  if (opts.free && stars >= 1) drops.push(rare(state));

  let emeralds = 0;
  let newBest = false;
  let skin: CitadelReward['skin'] = null;
  if (run.station !== 'scroll' && stars === 3) {
    const paid = c.emeraldPaid[run.station] ?? [];
    if (!paid.includes(run.tier)) {
      c.emeraldPaid[run.station] = [...paid, run.tier];
      emeralds += CITADEL_REWARD.tierEmerald;
    }
  }
  if (run.station === 'arena' && (run.score ?? 0) > c.arenaBest) {
    c.arenaBest = Math.floor(run.score ?? 0);
    newBest = true;
    for (let i = 0; i < CITADEL_REWARD.arenaBestRare; i++) drops.push(rare(state));
  }
  if (run.station === 'scroll' && run.completed && run.scrollId && !c.scrollsWon.includes(run.scrollId)) {
    c.scrollsWon.push(run.scrollId);
    emeralds += CITADEL_REWARD.scrollEmeralds;
    drops.push({ id: 'golden-apple', count: CITADEL_REWARD.scrollGoldenApple });
    if (!state.skins.includes('citadel-knight')) {
      state.skins.push('citadel-knight');
      skin = 'citadel-knight';
    }
  }
  if (run.station === 'forge' && stars === 3 && run.familyId && !c.families.includes(run.familyId)) c.families.push(run.familyId);

  const items: Partial<Record<InventoryId, number>> = {};
  for (const d of drops) items[d.id] = (items[d.id] ?? 0) + d.count;
  applyDrops(state, Object.entries(items).map(([id, count]) => ({ id: id as InventoryId, count: count as number })));
  if (emeralds > 0) applyDrops(state, [{ id: 'emerald', count: emeralds }]);
  return { stars, items, emeralds, newBest, skin };
}

// ───────────── words ─────────────

/**
 * One word's result in a station (gameplay §2.3): produced → correct; chosen → practice at level ≥ 3, else correct;
 * wrong / helped → miss (pendingMisses); timeout → nothing. Never a fast track. Non-bank items (ids outside
 * w-/s-/p-, e.g. a family member, forge.ts memberItem): stats only. Also tracks the gold seal (3 distinct stations).
 */
export function recordCitadelWord(state: SaveState, item: ContentItem, outcome: CitadelWordOutcome,
  station: CitadelStation, now: number): void {
  if (outcome === 'timeout') return;
  const bank = isWordItemId(item.id);
  const correct = outcome === 'produced' || outcome === 'chosen';
  const practice = !bank || (outcome === 'chosen' && (state.progress[item.id]?.level ?? 0) >= 3);
  applyAnswer(state, {
    id: item.id,
    kind: item.kind,
    correct,
    timeMs: 0,
    masteryTimeMs: FAST_TRACK_MS,
    statsOnly: practice,
    points: HEARTS_REGEN.points,
    xp: XP.correct,
    mastery: { fastTrack: false },
  }, now);
  if (bank && outcome === 'produced') {
    const seals = state.citadel.seals[item.id] ?? [];
    if (!seals.includes(station)) state.citadel.seals[item.id] = [...seals, station];
  }
}

/** The item carries the gold seal (produced correctly in SEAL_STATIONS distinct stations). */
export function isSealed(state: SaveState, itemId: string): boolean {
  return (state.citadel.seals[itemId]?.length ?? 0) >= SEAL_STATIONS;
}

/** How many items carry the gold seal (the gold-seal-25 achievement). */
export function sealedCount(state: SaveState): number {
  return Object.keys(state.citadel.seals).filter((id) => isSealed(state, id)).length;
}

/** The tower on the island: one layer per star on the 5 stations, a crown per fully 3-starred tier. */
export function citadelView(state: SaveState): CitadelView {
  let floors = 0;
  for (const s of STAR_STATIONS) for (const n of starsOf(state, s)) floors += n;
  const crowns = CITADEL_TIERS.filter((_, i) => STAR_STATIONS.every((s) => starsOf(state, s)[i] === 3));
  return { floors, crowns, opened: [...state.citadel.opened] };
}

/**
 * Items a station may use: items answered correctly at least once (overdue first, then lower level, then least
 * recently seen), never parent items (phase 1; parent-list citadel quests are phase 2).
 */
export function citadelPool(state: SaveState, content: readonly ContentItem[], now: number): ContentItem[] {
  const seen = new Set<string>();
  const ok = content.filter((c) => {
    if (c.source === 'parent' || seen.has(c.id)) return false;
    seen.add(c.id);
    return (state.progress[c.id]?.correct ?? 0) >= 1;
  });
  const rank = (c: ContentItem): [number, number, number] => {
    const p = state.progress[c.id];
    return [isDue(p, now) ? 0 : 1, p?.level ?? 0, p?.lastSeen ?? 0];
  };
  return ok
    .map((c) => ({ c, r: rank(c) }))
    .sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.r[2] - b.r[2] || (a.c.id < b.c.id ? -1 : a.c.id > b.c.id ? 1 : 0))
    .map((x) => x.c);
}
