import type { ContentItem, ItemProgress, ItemRef, Rng, SaveState } from './types';
import { ROUND_SIZE } from './types';
import { ladderFor, LEARNED_LEVEL } from './mastery';
import { todayKey } from './state';
import { pickFastMobs } from './timer';
import { isMathItemId } from './islands';

/**
 * Round building, due items, night start/end. See design/specs/game-rules-tuning.md.
 */

export const ROUND = {
  maxDue: 2,
  maxParent: 2,
  /** Current-biome share of the in-progress fill. */
  currentBiomeShare: 0.7,
  /** New items per round by working-set size (seen items below level 2). */
  newWhenSmall: 2, smallWorkingSet: 8,
  newWhenMedium: 1, mediumWorkingSet: 15,
} as const;

export const NIGHT = {
  maxMobs: 6,
  missesTrigger: 5,
  /** The very first night comes sooner, so a new player meets mobs on day one. */
  firstNightMisses: 3,
  /**
   * Math island only: its first-ever night also falls after this many completed math rounds, even with fewer than
   * firstNightMisses misses (a strong child must meet a night in session 1, gameplay §7.6). Topped up to
   * firstNightMisses mobs with the weakest seen items.
   */
  firstMathNightRounds: 3,
  /** A session starts after this long without an exercise. */
  sessionGapMs: 30 * 60_000,
} as const;

/** night.fast, tolerating an old in-memory night without the field. */
const fastOf = (state: SaveState): string[] => (Array.isArray(state.night.fast) ? state.night.fast : []);

export const isDue = (p: ItemProgress | undefined, now: number): boolean => !!p && p.seen > 0 && p.due <= now;

/** Ids of seen items whose review is due, most overdue first. Any island's pool (words or math items). */
export function dueItems(state: SaveState, content: readonly ItemRef[], now: number): string[] {
  return content
    .filter((c) => isDue(state.progress[c.id], now))
    .sort((a, b) => (state.progress[a.id] as ItemProgress).due - (state.progress[b.id] as ItemProgress).due)
    .map((c) => c.id);
}

function activeListIds(state: SaveState): Set<string> {
  return new Set(state.parentLists.filter((l) => l.active).map((l) => l.id));
}

function isParentActive(item: ContentItem, active: Set<string>): boolean {
  return item.source === 'parent' && !!item.listId && active.has(item.listId);
}

/** Built-in items of unlocked biomes, plus items of active parent lists. */
function eligible(state: SaveState, item: ContentItem, active: Set<string>): boolean {
  if (item.source === 'parent') return isParentActive(item, active);
  return state.biomes.unlocked.includes(item.biome);
}

/** Due first, then never seen, then lowest level; random among equals. */
function byNeed(state: SaveState, items: ContentItem[], rng: Rng, now: number): ContentItem[] {
  const score = (c: ContentItem) => {
    const p = state.progress[c.id];
    if (isDue(p, now)) return 0;
    if (!p || p.seen === 0) return 1;
    return 2 + p.level;
  };
  return rng.shuffle(items).sort((a, b) => score(a) - score(b));
}

function pickWeighted(items: ContentItem[], state: SaveState, rng: Rng): ContentItem {
  // weaker items (lower level) are picked more often
  const w = items.map((c) => ladderFor(c).length - (state.progress[c.id]?.level ?? 0));
  const total = w.reduce((s, x) => s + x, 0);
  let r = rng.next() * total;
  for (let i = 0; i < items.length; i++) {
    r -= w[i] as number;
    if (r < 0) return items[i] as ContentItem;
  }
  return items[items.length - 1] as ContentItem;
}

/**
 * Item ids for one round (default 5), unique, due items first.
 * With opts.listId: a quest round from that parent list only.
 * Items that are tonight's mobs are left out (they are fought as mobs).
 */
export function buildRound(
  state: SaveState,
  content: ContentItem[],
  rng: Rng,
  now: number,
  opts: { size?: number; listId?: string } = {},
): string[] {
  const size = opts.size ?? ROUND_SIZE;
  if (opts.listId) {
    const fromList = content.filter((c) => c.listId === opts.listId);
    const list = state.parentLists.find((l) => l.id === opts.listId);
    const ids = new Set(fromList.map((c) => c.id));
    for (const c of list?.items ?? []) if (!ids.has(c.id)) { fromList.push(c); ids.add(c.id); }
    return byNeed(state, fromList, rng, now).slice(0, size).map((c) => c.id);
  }

  const active = activeListIds(state);
  const mobs = state.night.active ? new Set(state.night.mobs) : new Set<string>();
  const pool = content.filter((c) => eligible(state, c, active) && !mobs.has(c.id));
  const chosen: string[] = [];
  const taken = new Set<string>();
  const add = (id: string) => {
    if (chosen.length < size && !taken.has(id)) { chosen.push(id); taken.add(id); }
  };
  const free = (c: ContentItem) => !taken.has(c.id);
  const unseen = (c: ContentItem) => !state.progress[c.id] || (state.progress[c.id] as ItemProgress).seen === 0;
  const current = state.biomes.current;

  // 1. due
  for (const id of dueItems(state, pool, now).slice(0, ROUND.maxDue)) add(id);

  // 2. active parent lists
  const parent = byNeed(state, pool.filter((c) => isParentActive(c, active) && free(c)), rng, now);
  for (const c of parent.slice(0, ROUND.maxParent)) add(c.id);

  // 3. new items: current biome, built-in, lowest grade first
  const newOrder = (items: ContentItem[]) => rng.shuffle(items).sort((a, b) => a.grade - b.grade);
  const workingSet = pool.filter((c) => !unseen(c) && (state.progress[c.id] as ItemProgress).level < LEARNED_LEVEL).length;
  const newCount = workingSet < ROUND.smallWorkingSet ? ROUND.newWhenSmall
    : workingSet < ROUND.mediumWorkingSet ? ROUND.newWhenMedium : 0;
  const fresh = newOrder(pool.filter((c) => c.source === 'builtin' && c.biome === current && unseen(c) && free(c)));
  for (const c of fresh.slice(0, newCount)) add(c.id);

  // 4. fill with items still being learned (seen, level < LEARNED_LEVEL), 70% current biome
  const learning = (c: ContentItem) => !unseen(c) && (state.progress[c.id] as ItemProgress).level < LEARNED_LEVEL;
  const fill = (candidates: ContentItem[]) => {
    while (chosen.length < size) {
      const cur = candidates.filter((c) => free(c) && c.biome === current);
      const other = candidates.filter((c) => free(c) && c.biome !== current);
      if (cur.length === 0 && other.length === 0) break;
      const wantCurrent = rng.next() < ROUND.currentBiomeShare;
      const from = (wantCurrent && cur.length > 0) || other.length === 0 ? cur : other;
      add(pickWeighted(from, state, rng).id);
    }
  };
  fill(pool.filter(learning));

  // 5. still short: more new items (a strong child whose words are all learned keeps meeting new ones)
  if (chosen.length < size) {
    const moreNew = [
      ...newOrder(pool.filter((c) => c.biome === current && unseen(c) && free(c))),
      ...newOrder(pool.filter((c) => c.biome !== current && unseen(c) && free(c))),
    ];
    for (const c of moreNew) add(c.id);
  }

  // 6. then a review of learned items that aren't due yet (weaker first), then anything eligible
  fill(pool.filter((c) => !unseen(c)));
  for (const c of rng.shuffle(pool)) add(c.id);
  return chosen;
}

/** Epoch ms of the last answered exercise (0 if none). */
export function lastActivity(state: SaveState): number {
  let last = 0;
  for (const p of Object.values(state.progress)) if (p.lastSeen > last) last = p.lastSeen;
  return last;
}

/** True when the world screen mounts after more than 30 min without an exercise. */
export function isSessionStart(state: SaveState, now: number): boolean {
  const last = lastActivity(state);
  return last > 0 && now - last > NIGHT.sessionGapMs;
}

/**
 * Night falls when (a) a session starts, no night yet today, and something is due; or
 * (b) 5+ misses are pending (3+ before the very first night); or (c) math island only, before its first-ever
 * night: 3+ completed math rounds (NIGHT.firstMathNightRounds) and a seen math item. Never while a night is active.
 * `sessionStart`: pass isSessionStart(state, now) on the first world-screen mount.
 * `content`: the current content pool. Only due items and misses that exist in it count, so items
 * of a deactivated or deleted parent list never trigger a (phantom) night. Omitting it falls back to
 * counting every progress entry; startNight still refuses to start an empty night in that case.
 */
export function shouldStartNight(state: SaveState, now: number, sessionStart: boolean, content?: readonly ItemRef[]): boolean {
  if (state.night.active) return false;
  const known = content ? new Set(content.map((c) => c.id)) : null;
  const misses = known ? state.night.pendingMisses.filter((id) => known.has(id)) : state.night.pendingMisses;
  const trigger = state.night.lastNightDay === null ? NIGHT.firstNightMisses : NIGHT.missesTrigger;
  if (misses.length >= trigger) return true;
  if (firstMathNight(state) && (state.explore?.miningRoundsDone ?? 0) >= NIGHT.firstMathNightRounds
    && seenMathIds(state, content).length > 0) return true;
  if (!sessionStart || state.night.lastNightDay === todayKey(now)) return false;
  if (content) return dueItems(state, content, now).length > 0;
  return Object.values(state.progress).some((p) => isDue(p, now));
}

/** The math island's first-ever night is next (the child is on the math island and it never had a night). */
function firstMathNight(state: SaveState): boolean {
  return state.currentIsland === 'math' && state.night.lastNightDay === null;
}

/**
 * Seen math items (of `content` when given), weakest first: lowest level, then most misses, then fewest correct,
 * then least recently seen; pool order among equals. In-progress items (below learned) therefore lead.
 */
function seenMathIds(state: SaveState, content?: readonly ItemRef[]): string[] {
  const ids = content ? content.map((c) => c.id) : Object.keys(state.progress);
  const seen = ids.filter((id) => isMathItemId(id) && (state.progress[id]?.seen ?? 0) > 0);
  const p = (id: string) => state.progress[id] as ItemProgress;
  return seen.sort((a, b) => p(a).level - p(b).level || p(b).wrong - p(a).wrong || p(a).correct - p(b).correct
    || p(a).lastSeen - p(b).lastSeen);
}

/**
 * Drops every id in night.mobs and night.pendingMisses that isn't in `content` (e.g. items of a
 * deactivated or deleted parent list). Returns the removed ids (unique; mobs first, then misses).
 * An active night with no mobs left ends, exactly as if the last mob had been defeated
 * (lastNightDay is kept: that night really happened). night.fast stays ⊆ mobs. Pass the UNION of
 * both islands' pools (Review Focus #2: a word-list edit must not prune math mobs). Call on world mount, night-screen mount and
 * after parent list edits; compare night.active before/after to know whether day just returned.
 */
export function pruneNight(state: SaveState, content: readonly ItemRef[]): string[] {
  const known = new Set(content.map((c) => c.id));
  const removed: string[] = [];
  const keep = (id: string) => {
    if (known.has(id)) return true;
    if (!removed.includes(id)) removed.push(id);
    return false;
  };
  state.night.mobs = state.night.mobs.filter(keep);
  state.night.pendingMisses = state.night.pendingMisses.filter(keep);
  state.night.fast = fastOf(state).filter((id) => state.night.mobs.includes(id));
  if (state.night.active && state.night.mobs.length === 0) state.night.active = false;
  return removed;
}

/**
 * mobs = pending misses ∪ most-overdue due items (max 6), only items in `content`. On the math island's first-ever
 * night, topped up to 3 (NIGHT.firstNightMisses) with the weakest seen math items (in-progress ones first).
 * Unknown misses are pruned first. With no mob to fight nothing starts: the night stays inactive
 * and lastNightDay is not consumed (so no phantom night and no `first-night`).
 * Otherwise picks the fast mobs (night.fast, core/timer.ts pickFastMobs), sets lastNightDay and
 * clears the misses that became mobs. `content` is the CURRENT island's pool (word content or math items).
 */
export function startNight(state: SaveState, content: readonly ItemRef[], now: number): void {
  pruneNight(state, content);
  const mobs: string[] = [];
  const push = (id: string) => {
    if (mobs.length < NIGHT.maxMobs && !mobs.includes(id)) mobs.push(id);
  };
  for (const id of state.night.pendingMisses) push(id);
  for (const id of dueItems(state, content, now)) push(id);
  // the math island's first-ever night is topped up to a small, sure night with the weakest seen items
  if (firstMathNight(state)) {
    for (const id of seenMathIds(state, content)) if (mobs.length < NIGHT.firstNightMisses) push(id);
  }
  if (mobs.length === 0) {
    state.night.mobs = [];
    state.night.fast = [];
    state.night.active = false;
    return;
  }
  // before lastNightDay is set: pickFastMobs reads it to spot the island's first-ever night
  state.night.fast = pickFastMobs(state, mobs, todayKey(now));
  state.night.mobs = mobs;
  state.night.active = true;
  state.night.lastNightDay = todayKey(now);
  state.night.pendingMisses = state.night.pendingMisses.filter((id) => !mobs.includes(id));
}

/** Removes a defeated mob; when none remain, day returns. Returns true if the night just ended. */
export function defeatMob(state: SaveState, itemId: string): boolean {
  const before = state.night.mobs.length;
  state.night.mobs = state.night.mobs.filter((id) => id !== itemId);
  state.night.fast = fastOf(state).filter((id) => id !== itemId);
  if (state.night.active && state.night.mobs.length === 0 && before > 0) {
    state.night.active = false;
    return true;
  }
  return false;
}
