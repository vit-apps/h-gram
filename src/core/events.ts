import type { BlockId, ContentItem, EventKind, EventOffer, EventsState, InventoryId, Rng, SaveState, WordItem } from './types';
export type { EventKind, EventOffer, EventsState };
import { ROUND_SIZE } from './types';
import type { Drop } from './economy';
import { applyDrops, COMMON_DROPS } from './economy';
import { letters } from './hebrew';
import { isDue } from './scheduler';
import { recordEventWord, type EventWordOutcome } from './progression';
import { createRng } from './rng';
import { todayKey } from './state';
import { buildCrossword, type Crossword } from './puzzles/crossword';
import { pickSecretWord, type SecretWord } from './puzzles/secret-word';
import { buildLetterChest, type LetterChest } from './puzzles/letter-chest';

/**
 * Special events (ADR-0042): three word games built from words the child already knows.
 * One daily event after the first full round of the day, plus a treasure map after every boss win.
 * Hearts are never at stake. Pure; the UI passes the content's NO_PUZZLE list as `exclude`.
 * See design/specs/game-rules-tuning.md ("Special events").
 */

// These types now live in core/types.ts (ADR-0042) and are re-exported above.

export const EVENTS = {
  /** Fewest eligible known words before a daily event is offered. */
  minPool: 12,
  /** Daily kind by local day number. */
  rotation: ['secret-word', 'letter-chest', 'crossword'] as const satisfies readonly EventKind[],
  /** Today's exercises needed before the daily event shows up (one full mining round, on either island: stats.daily is shared). */
  roundGate: ROUND_SIZE,
  maxPending: 2,
  minLetters: 3,
  maxLetters: 6,
  /** Weakest-first order is jittered by this many ranks, so each seed gives a different puzzle. */
  poolJitter: 4,
  /** Crossword candidates handed to the builder. */
  crosswordWords: 14,
} as const;

/** When a built puzzle can't be made, the next kind is tried in this order. */
const FALLBACK: readonly EventKind[] = ['crossword', 'letter-chest', 'secret-word'];

export const EVENT_REWARD = {
  emerald: 1,
  apple: 1,
  /** A common block of the current biome, per word solved without help. */
  commonPerCorrect: 2,
  /** Unsolved secret word: this many common blocks instead of the emerald and apple. */
  unsolvedCommon: 3,
  /** Rare by number of unlocked biomes: 1 → iron ×2, 2 → gold, 3+ → diamond. */
  rareByBiomes: [[1, 'iron', 2], [2, 'gold', 1], [3, 'diamond', 1]] as const,
  /** Crossword stays "clean" with at most this many revealed words. */
  crosswordCleanReveals: 1,
} as const;

const DAY_MS = 24 * 60 * 60_000;
const HEBREW_WORD = /^[א-ת]+$/;

/** The events part of the save; filled with the default for saves made before events existed. */
export function eventsOf(state: SaveState): EventsState {
  const s = state as SaveState & { events?: EventsState };
  if (!s.events) s.events = { lastDailyDay: null, pending: [], done: {} };
  return s.events;
}

/** Local calendar day number (days since 1970-01-01 by local date). Drives the daily rotation. */
export function dayNumber(now: number): number {
  const [y, m, d] = todayKey(now).split('-').map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

/**
 * Events are hidden while the night is on or the child must rest; offers keep waiting.
 * They belong to the word island (phase 1): on the math island they are never visible or offered, and wait
 * on the parked word island. The round gate (today's exercises) is shared, so a math round opens the word gift.
 */
export function eventsVisible(state: SaveState): boolean {
  return state.currentIsland !== 'math' && !state.night.active && state.hearts > 0;
}

// ───────────── word pool ─────────────

function eligibleWord(state: SaveState, c: ContentItem, active: Set<string>): c is WordItem {
  if (c.kind !== 'word' || !c.hint) return false;
  if (c.source === 'parent') { if (!c.listId || !active.has(c.listId)) return false; }
  else if (!state.biomes.unlocked.includes(c.biome)) return false;
  if (!HEBREW_WORD.test(c.text)) return false;
  const n = letters(c.text).length;
  return n >= EVENTS.minLetters && n <= EVENTS.maxLetters;
}

/** Eligible words (optionally only known ones), weakest first, de-duplicated by text. */
function candidates(
  state: SaveState, content: readonly ContentItem[], now: number, exclude: readonly string[], kind: EventKind | undefined, known: boolean,
): WordItem[] {
  const active = new Set(state.parentLists.filter((l) => l.active).map((l) => l.id));
  const banned = new Set([...exclude, ...state.night.mobs]);
  const exact = kind === 'crossword' || kind === 'secret-word';
  const words = content.filter((c): c is WordItem =>
    eligibleWord(state, c, active) && !banned.has(c.id) &&
    (!known || (state.progress[c.id]?.correct ?? 0) >= 1) &&
    (!exact || !(c.variants?.length)));
  const rank = (w: WordItem): [number, number, number] => {
    const p = state.progress[w.id];
    return [isDue(p, now) ? 0 : 1, p?.level ?? 0, p?.lastSeen ?? 0];
  };
  const sorted = words
    .map((w) => ({ w, r: rank(w) }))
    .sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.r[2] - b.r[2] || (a.w.id < b.w.id ? -1 : a.w.id > b.w.id ? 1 : 0))
    .map((x) => x.w);
  const texts = new Set<string>();
  return sorted.filter((w) => (texts.has(w.text) ? false : (texts.add(w.text), true)));
}

/**
 * Words an event may use: known (correct ≥ 1) single words of 3–6 Hebrew letters with a hint, from
 * unlocked biomes or active parent lists, not tonight's mobs, not in `exclude` (the content's NO_PUZZLE).
 * Weakest first (due, then lower level, then least recently seen); one item per spelling.
 * Crossword and secret word also drop items with variants (they check one exact spelling).
 */
export function eventPool(state: SaveState, content: readonly ContentItem[], now: number, exclude: readonly string[], kind?: EventKind): WordItem[] {
  return candidates(state, content, now, exclude, kind, true);
}

// ───────────── offers ─────────────

function todaysExercises(state: SaveState, now: number): number {
  const today = todayKey(now);
  return state.stats.daily.find((d) => d.day === today)?.exercises ?? 0;
}

/** Waiting, non-expired offers without pruning the save (read-only; used by the goal chip). */
export function liveOffers(state: SaveState, now: number): EventOffer[] {
  const today = todayKey(now);
  return eventsOf(state).pending.filter((o) => o.source === 'boss' || o.day === today);
}

/** Drops expired daily offers (from an earlier day) and returns the waiting ones. Boss maps never expire. */
export function activeEvents(state: SaveState, now: number): EventOffer[] {
  const ev = eventsOf(state);
  ev.pending = liveOffers(state, now);
  return ev.pending.slice();
}

/**
 * Today's event kind, or null: not during night or rest, once per local day, only after today's
 * first full round, only with room in pending and at least EVENTS.minPool eligible words.
 * Today's rotation kind is used when its pool is big enough, else the next kind that has one.
 */
export function dailyEventReady(state: SaveState, content: readonly ContentItem[], now: number, exclude: readonly string[] = []): EventKind | null {
  if (!eventsVisible(state)) return null;
  const ev = eventsOf(state);
  if (ev.lastDailyDay === todayKey(now)) return null;
  if (liveOffers(state, now).length >= EVENTS.maxPending) return null;
  if (todaysExercises(state, now) < EVENTS.roundGate) return null;
  const first = EVENTS.rotation[dayNumber(now) % EVENTS.rotation.length] as EventKind;
  for (const k of [first, ...FALLBACK.filter((f) => f !== first)]) {
    if (eventPool(state, content, now, exclude, k).length >= EVENTS.minPool) return k;
  }
  return null;
}

const newSeed = (rng: Rng) => rng.int(1, 2 ** 31 - 2);

/** Offers today's event (if ready): pushes it to pending and marks the day. */
export function offerDailyEvent(state: SaveState, content: readonly ContentItem[], now: number, rng: Rng, exclude: readonly string[] = []): EventOffer | null {
  const kind = dailyEventReady(state, content, now, exclude);
  if (!kind) return null;
  const ev = eventsOf(state);
  ev.pending = liveOffers(state, now);
  const offer: EventOffer = { kind, source: 'daily', day: todayKey(now), seed: newSeed(rng) };
  ev.pending.push(offer);
  ev.lastDailyDay = offer.day;
  return offer;
}

/**
 * The boss's treasure map (call right after winBoss). Makes room by dropping a waiting daily offer;
 * null only when two boss maps already wait.
 */
export function grantBossMap(state: SaveState, now: number, rng: Rng): EventOffer | null {
  const ev = eventsOf(state);
  ev.pending = liveOffers(state, now);
  while (ev.pending.length >= EVENTS.maxPending) {
    const i = ev.pending.findIndex((o) => o.source === 'daily');
    if (i < 0) return null;
    ev.pending.splice(i, 1);
  }
  const offer: EventOffer = { kind: 'crossword', source: 'boss', day: todayKey(now), seed: newSeed(rng) };
  ev.pending.push(offer);
  return offer;
}

// ───────────── puzzles ─────────────

export type EventPuzzle =
  | { kind: 'crossword'; crossword: Crossword }
  | { kind: 'secret-word'; secret: SecretWord }
  | { kind: 'letter-chest'; chest: LetterChest };

function jitter<T>(items: readonly T[], rng: Rng): T[] {
  return items
    .map((x, i) => ({ x, k: i + rng.next() * EVENTS.poolJitter }))
    .sort((a, b) => a.k - b.k)
    .map((e) => e.x);
}

function buildKind(kind: EventKind, state: SaveState, content: readonly ContentItem[], exclude: readonly string[], now: number, rng: Rng): EventPuzzle | null {
  const pool = jitter(eventPool(state, content, now, exclude, kind), rng);
  if (kind === 'crossword') {
    const words = pool.slice(0, EVENTS.crosswordWords).map((w) => ({ itemId: w.id, answer: w.text, clue: w.hint ?? '' }));
    const crossword = buildCrossword(words, rng);
    return crossword ? { kind, crossword } : null;
  }
  if (kind === 'secret-word') {
    const secret = pickSecretWord(pool, rng);
    return secret ? { kind, secret } : null;
  }
  const wider = candidates(state, content, now, exclude, kind, false);
  const chest = buildLetterChest(pool, rng, wider);
  return chest ? { kind, chest } : null;
}

/**
 * The offer's puzzle, rebuilt from its seed. If that kind can't be built from the pool, the other
 * kinds are tried (crossword → letter chest → secret word). null when nothing can be built.
 */
export function buildEventPuzzle(
  offer: EventOffer, state: SaveState, content: readonly ContentItem[], exclude: readonly string[], now: number = Date.now(),
): EventPuzzle | null {
  for (const k of [offer.kind, ...FALLBACK.filter((f) => f !== offer.kind)]) {
    const p = buildKind(k, state, content, exclude, now, createRng(offer.seed));
    if (p) return p;
  }
  return null;
}

/** Item ids a puzzle uses (crossword entries, the secret word, chest targets). */
export function puzzleItemIds(p: EventPuzzle): string[] {
  if (p.kind === 'crossword') return p.crossword.entries.map((e) => e.itemId);
  if (p.kind === 'secret-word') return [p.secret.itemId];
  return p.chest.targets.map((t) => t.itemId);
}

// ───────────── finishing ─────────────

export interface EventWordResult {
  itemId: string;
  outcome: EventWordOutcome;
}

function weightedBlock(state: SaveState, rng: Rng): BlockId {
  const table = COMMON_DROPS[state.biomes.current];
  const total = table.reduce((s, [, w]) => s + w, 0);
  let r = rng.next() * total;
  for (const [b, w] of table) { r -= w; if (r < 0) return b; }
  return (table[table.length - 1] as [BlockId, number])[0];
}

function rareDrop(state: SaveState): Drop {
  const n = state.biomes.unlocked.length;
  let pick: readonly [number, InventoryId, number] = EVENT_REWARD.rareByBiomes[0];
  for (const row of EVENT_REWARD.rareByBiomes) if (n >= row[0]) pick = row;
  return { id: pick[1], count: pick[2] };
}

function isClean(kind: EventKind, results: readonly EventWordResult[]): boolean {
  if (results.length === 0) return false;
  if (kind === 'crossword') return results.filter((r) => r.outcome !== 'correct').length <= EVENT_REWARD.crosswordCleanReveals;
  return results.every((r) => r.outcome === 'correct');
}

function merge(drops: readonly Drop[]): Drop[] {
  const out: Drop[] = [];
  for (const d of drops) {
    const same = out.find((o) => o.id === d.id);
    if (same) same.count += d.count;
    else out.push({ ...d });
  }
  return out;
}

const sameOffer = (a: EventOffer, b: EventOffer) => a.kind === b.kind && a.source === b.source && a.day === b.day && a.seed === b.seed;

/**
 * Ends an event: records every word (recordEventWord), opens the chest (applied to the inventory),
 * removes the offer and counts it in done[kind]. `kind` = the puzzle actually played (it can differ from
 * offer.kind after a fallback). A second call for the same offer does nothing and returns no drops.
 *
 * Chest: emerald + apple, a common ×2 per word solved without help, +1 rare on a clean solve
 * (crossword ≤ 1 reveal, secret word in ≤ 3 guesses, letter chest all found), +1 rare for a boss map.
 * Unsolved secret word: the emerald is still given (events are gifts; the brief says the chest
 * always holds one), plus common ×3 instead of the apple (lead, review finding).
 */
export function finishEvent(
  state: SaveState, offer: EventOffer, results: readonly EventWordResult[], now: number, rng: Rng, kind: EventKind = offer.kind,
): { drops: Drop[]; xp: number; clean: boolean } {
  const ev = eventsOf(state);
  const at = ev.pending.findIndex((o) => sameOffer(o, offer));
  if (at < 0) return { drops: [], xp: 0, clean: false };
  ev.pending.splice(at, 1);
  ev.done[kind] = (ev.done[kind] ?? 0) + 1;

  const xp0 = state.xp;
  for (const r of results) recordEventWord(state, r.itemId, r.outcome, now);

  const clean = isClean(kind, results);
  const unsolved = kind === 'secret-word' && results.some((r) => r.outcome === 'miss');
  const drops: Drop[] = [];
  if (unsolved) {
    drops.push({ id: 'emerald', count: EVENT_REWARD.emerald }, { id: weightedBlock(state, rng), count: EVENT_REWARD.unsolvedCommon });
  } else {
    drops.push({ id: 'emerald', count: EVENT_REWARD.emerald }, { id: 'apple', count: EVENT_REWARD.apple });
    if (clean) drops.push(rareDrop(state));
  }
  if (offer.source === 'boss') drops.push(rareDrop(state));
  for (const r of results) if (r.outcome === 'correct') drops.push({ id: weightedBlock(state, rng), count: EVENT_REWARD.commonPerCorrect });

  const out = merge(drops);
  applyDrops(state, out);
  return { drops: out, xp: state.xp - xp0, clean };
}
