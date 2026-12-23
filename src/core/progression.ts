import type {
  AchievementId, BiomeDef, BiomeId, ContentItem, ExerciseContext, ExerciseOutcome, ExerciseType, ItemKind, ItemProgress, Rng,
  SaveState, SkinId,
} from './types';
import { SENTENCE_LADDER } from './types';
import { applyOutcomeForKind, exerciseTypeFor, FAST_TRACK_MS, LEARNED_LEVEL, newProgress } from './mastery';
import type { OutcomeOptions } from './mastery';
import { gainHeart } from './hearts';
import { addXp, invCount, mobsWaiting, XP } from './economy';
import { ALL_BIOME_IDS, previousDayKey, todayKey } from './state';
import { islandOf, isWordItemId } from './islands';

/**
 * Boss, biome unlocks, per-exercise bookkeeping, achievements.
 */

export const BOSS = {
  size: 6,
  /** Correct answers (of 6) needed to win. */
  winAt: 4,
  minHearts: 3,
  /** Mastery level an item must reach to count toward the boss threshold. */
  readyLevel: LEARNED_LEVEL,
  /**
   * The boss never asks for more than this many learned items, however big the biome's bank
   * (bossThreshold × items is capped here). Keeps the first boss inside the first sessions.
   */
  maxReadyItems: 30,
} as const;

/**
 * Hearts come back by answering (gameplay §3.3): every correct answer outside recovery adds points
 * (state.heartPoints), a heart per `pointsPerHeart`. Words, sentences and math levels give `points`,
 * a multiplication fact `factPoints` (5 quick facts must not refill a heart). For word-only play this
 * is the old "every 5th correct answer" rule (`everyCorrect`, kept as the derived figure).
 */
export const HEARTS_REGEN = { pointsPerHeart: 10, points: 2, factPoints: 1, everyCorrect: 5 } as const;

function currentBuiltin(state: SaveState, content: ContentItem[]): ContentItem[] {
  return content.filter((c) => c.source === 'builtin' && c.biome === state.biomes.current);
}

/**
 * Boss progress on the current biome's built-in items at level ≥ readyLevel.
 * needed = min(ceil(bossThreshold × items), BOSS.maxReadyItems). `threshold` is the matching
 * share, set half an item below needed/items so `ratio >= threshold` and
 * `ceil(threshold × items) === needed` both hold despite floating point.
 */
export function bossProgress(
  state: SaveState, content: ContentItem[], biomes: readonly BiomeDef[],
): { ratio: number; threshold: number; missing: number; ready: number; needed: number } {
  const def = biomes.find((b) => b.id === state.biomes.current);
  const items = currentBuiltin(state, content);
  const ready = items.filter((c) => (state.progress[c.id]?.level ?? 0) >= BOSS.readyLevel).length;
  const n = items.length;
  const needed = Math.min(Math.ceil((def?.bossThreshold ?? 1) * n), BOSS.maxReadyItems);
  const threshold = n ? Math.max(0, needed - 0.5) / n : 1;
  const ratio = n ? ready / n : 0;
  return { ratio, threshold, missing: Math.max(0, needed - ready), ready, needed };
}

/** Threshold reached, no mobs waiting, hearts ≥ 3, and this biome's boss not yet beaten. */
export function bossReady(state: SaveState, content: ContentItem[], biomes: readonly BiomeDef[]): boolean {
  if (state.biomes.bossesBeaten.includes(state.biomes.current)) return false;
  if (!biomes.some((b) => b.id === state.biomes.current)) return false;
  if (mobsWaiting(state) || state.hearts < BOSS.minHearts) return false;
  const { ratio, threshold } = bossProgress(state, content, biomes);
  return currentBuiltin(state, content).length > 0 && ratio >= threshold;
}

/**
 * 6 boss exercises: 2 words at hear-type, 2 sentences at their own level, 2 sentences at dictation
 * (the best-known sentences get dictation). Missing sentences are replaced by words at hear-type.
 */
export function bossExercises(state: SaveState, content: ContentItem[], rng: Rng): { itemId: string; type: ExerciseType }[] {
  const level = (c: ContentItem) => state.progress[c.id]?.level ?? -1;
  const best = (items: ContentItem[]) => rng.shuffle(items).sort((a, b) => level(b) - level(a));
  let pool = currentBuiltin(state, content);
  if (pool.length < BOSS.size) {
    pool = content.filter((c) => c.source === 'builtin' && state.biomes.unlocked.includes(c.biome));
  }
  const ws = best(pool.filter((c) => c.kind === 'word'));
  const ss = best(pool.filter((c) => c.kind === 'sentence'));
  const dict = ss.slice(0, 2);
  const own = ss.slice(2, 4);
  const wordsNeeded = 2 + (2 - dict.length) + (2 - own.length);
  const wordPicks = ws.slice(0, wordsNeeded);
  const out: { itemId: string; type: ExerciseType }[] = [];
  const w = () => { const c = wordPicks.shift(); if (c) out.push({ itemId: c.id, type: 'hear-type' }); };
  const o = () => { const c = own.shift(); if (c) out.push({ itemId: c.id, type: exerciseTypeFor(c, state.progress[c.id]) }); else w(); };
  const d = () => { const c = dict.shift(); if (c) out.push({ itemId: c.id, type: 'dictation' }); else w(); };
  w(); o(); w(); o(); d(); d();
  return out;
}

export function bossWon(correctCount: number): boolean {
  return correctCount >= BOSS.winAt;
}

/** Marks the current boss beaten, grants its skin, unlocks and moves to the next biome (null after the last). */
export function winBoss(state: SaveState, biomes: readonly BiomeDef[]): { unlocked: BiomeId | null; skin: SkinId } {
  const cur = state.biomes.current;
  const def = biomes.find((b) => b.id === cur);
  if (!state.biomes.bossesBeaten.includes(cur)) state.biomes.bossesBeaten.push(cur);
  const skin: SkinId = def?.rewardSkin ?? 'classic';
  if (!state.skins.includes(skin)) state.skins.push(skin);
  const ordered = [...biomes].sort((a, b) => a.order - b.order);
  const next = def ? ordered.find((b) => b.order > def.order) : undefined;
  let unlocked: BiomeId | null = null;
  if (next) {
    if (!state.biomes.unlocked.includes(next.id)) {
      state.biomes.unlocked.push(next.id);
      unlocked = next.id;
    }
    state.biomes.current = next.id;
  }
  return { unlocked, skin };
}

// ───────────── per-exercise bookkeeping ─────────────

const MAX_DAILY_ENTRIES = 90;
/** Time counted per exercise is capped (a phone left on the table shouldn't count as play). */
const MAX_COUNTED_MS = 3 * 60_000;

const SENTENCE_TYPES: ReadonlySet<ExerciseType> = new Set(SENTENCE_LADDER);

/**
 * Records one answered exercise: mastery progress, pendingMisses (wrong, not a current mob),
 * +2 XP when correct, +2 heart points (a heart per HEARTS_REGEN.pointsPerHeart, i.e. every 5th correct word),
 * totals, today's DailyStat and the day streak.
 * context 'recovery': only stats/streak change (recovery never moves mastery or adds misses).
 */
export function recordExercise(state: SaveState, outcome: ExerciseOutcome, now: number, opts: { context?: ExerciseContext } = {}): void {
  const { spec, correct } = outcome;
  applyAnswer(state, {
    id: spec.itemId,
    kind: SENTENCE_TYPES.has(spec.type) ? 'sentence' : 'word',
    correct,
    timeMs: outcome.timeMs,
    masteryTimeMs: outcome.timeMs,
    statsOnly: opts.context === 'recovery',
    points: HEARTS_REGEN.points,
    xp: XP.correct,
  }, now);
}

/** How a word counted in a special event (core/events.ts). */
export type EventWordOutcome = 'correct' | 'practice' | 'miss';

/**
 * Records one word of a special event through the same helper as recordExercise:
 * 'correct' = a correct answer, 'miss' = a wrong answer (mastery down, into pendingMisses; hearts untouched),
 * 'practice' = like recovery (stats and streak only). Never fast-tracks. Event words are always words.
 */
export function recordEventWord(state: SaveState, itemId: string, outcome: EventWordOutcome, now: number, timeMs = 0): void {
  applyAnswer(state, {
    id: itemId,
    kind: 'word',
    correct: outcome !== 'miss',
    timeMs,
    masteryTimeMs: Math.max(timeMs, FAST_TRACK_MS),
    statsOnly: outcome === 'practice',
    points: HEARTS_REGEN.points,
    xp: XP.correct,
  }, now);
}

/** One answer, as applyAnswer records it (word, sentence or math item). */
export interface Answer {
  id: string;
  kind: ItemKind;
  correct: boolean;
  /** Counted toward today's minutes. */
  timeMs: number;
  /** Fed to the mastery ladder (fast-track check). */
  masteryTimeMs: number;
  /** Recovery / practice: stats and streak only. */
  statsOnly: boolean;
  /** Heart points of a correct answer: HEARTS_REGEN.points, or factPoints for a multiplication fact. */
  points: 1 | 2;
  /** XP of a correct answer (XP.correct; math: core/math-outcome.ts mathXpOf). */
  xp: number;
  /** Math only: the fast-track decision and the help rule (mastery.ts OutcomeOptions). */
  mastery?: OutcomeOptions;
}

/** Adds heart points; a full counter turns into one heart (wasted at full hearts, as before). */
function addHeartPoints(state: SaveState, points: number): void {
  const cur = Number.isFinite(state.heartPoints) && state.heartPoints > 0 ? state.heartPoints : 0;
  let next = cur + points;
  if (next >= HEARTS_REGEN.pointsPerHeart) {
    gainHeart(state);
    next = (next - HEARTS_REGEN.pointsPerHeart) % HEARTS_REGEN.pointsPerHeart;
  }
  state.heartPoints = next;
}

/**
 * The one place an answer changes the save: mastery, misses, XP, heart points, stats, streak.
 * Shared by the word island (recordExercise, recordEventWord) and the math island (math-outcome.ts).
 */
export function applyAnswer(state: SaveState, a: Answer, now: number): void {
  const { id, correct } = a;
  if (!a.statsOnly) {
    const p: ItemProgress = state.progress[id] ?? newProgress(now);
    state.progress[id] = applyOutcomeForKind(p, a.kind, correct, a.masteryTimeMs, now, a.mastery);
    if (correct) {
      addXp(state, a.xp);
      addHeartPoints(state, a.points);
    } else if (!state.night.mobs.includes(id) && !state.night.pendingMisses.includes(id)) {
      state.night.pendingMisses.push(id);
    }
  }

  const st = state.stats;
  st.totalExercises += 1;
  if (correct) st.totalCorrect += 1;

  const today = todayKey(now);
  let day = st.daily.find((d) => d.day === today);
  if (!day) {
    day = { day: today, exercises: 0, correct: 0, minutes: 0 };
    st.daily.push(day);
    if (st.daily.length > MAX_DAILY_ENTRIES) st.daily.splice(0, st.daily.length - MAX_DAILY_ENTRIES);
  }
  day.exercises += 1;
  if (correct) day.correct += 1;
  day.minutes += Math.min(Math.max(0, a.timeMs), MAX_COUNTED_MS) / 60_000;

  if (st.lastPlayDay !== today) {
    st.streakDays = st.lastPlayDay !== null && st.lastPlayDay === previousDayKey(today) ? st.streakDays + 1 : 1;
    st.lastPlayDay = today;
  }
}

export function isPerfectRound(results: readonly boolean[]): boolean {
  return results.length > 0 && results.every(Boolean);
}

// ───────────── achievements ─────────────

/** Event facts that can't be derived from the save state alone. */
export interface AchievementHints {
  crafted?: boolean;
  perfectRound?: boolean;
  /** The exercise just answered (for dictation-master / robot-fixer). */
  outcome?: ExerciseOutcome;
}

/** Distinct word-island items answered correctly at least once ("words I know"; math items never count). */
export function knownItems(state: SaveState): number {
  return Object.entries(state.progress).filter(([id, p]) => isWordItemId(id) && p.correct > 0).length;
}

/** Fact items behind the 10 × 10 table: 36 (2..9) + 8 anchors (10 × 2..9) + f-10x10. */
export const TABLE_FACT_COUNT = 45;

const RULES: Record<AchievementId, (s: SaveState, h: AchievementHints) => boolean> = {
  'first-block': (s) => s.stats.blocksPlaced >= 1,
  'first-craft': (_s, h) => !!h.crafted,
  'first-night': (s) => s.night.lastNightDay !== null && !s.night.active,
  'first-boss': (s) => s.biomes.bossesBeaten.length >= 1,
  'streak-3': (s) => s.stats.streakDays >= 3,
  'streak-7': (s) => s.stats.streakDays >= 7,
  'streak-30': (s) => s.stats.streakDays >= 30,
  'words-50': (s) => knownItems(s) >= 50,
  'words-200': (s) => knownItems(s) >= 200,
  'words-500': (s) => knownItems(s) >= 500,
  'first-diamond': (s) => invCount(s, 'diamond') > 0 || invCount(s, 'diamond-block') > 0,
  'perfect-round': (_s, h) => !!h.perfectRound,
  'builder-100': (s) => s.stats.blocksPlaced >= 100,
  'builder-1000': (s) => s.stats.blocksPlaced >= 1000,
  // a parent-list quest (word island) or a builder's order (math island, core/math-order.ts)
  'quest-done': (s) => s.parentLists.some((l) => l.questDone) || !!islandOf(s, 'math')?.orderDay,
  'dictation-master': (s, h) =>
    !!h.outcome && h.outcome.correct && h.outcome.spec.type === 'dictation' &&
    (s.progress[h.outcome.spec.itemId]?.level ?? 0) >= 3,
  'robot-fixer': (_s, h) => !!h.outcome && h.outcome.correct && h.outcome.spec.type === 'broken-ai',
  // the word island's six bosses, read through islandOf so it also holds while the word island is parked
  'all-biomes': (s) => {
    const w = islandOf(s, 'word');
    return !!w && ALL_BIOME_IDS.every((b) => w.biomes.bossesBeaten.includes(b));
  },
  // both forks of the math island (towers and wells) beaten; the earlier math biomes are on the way there
  'math-all-biomes': (s) => {
    const m = islandOf(s, 'math');
    return !!m && m.biomes.bossesBeaten.includes('towers') && m.biomes.bossesBeaten.includes('wells');
  },
  // phase 2: the multiplication-table monument (math-phase2-gameplay §1.5); 45 fact items incl. f-10x10
  'table-first-row': (s) => s.table.rowsCrafted.some((r) => r >= 2),
  'table-complete': (s) => s.table.complete,
  'table-gold': (s) => Object.values(s.table.bestTier).filter((t) => t === 4).length >= TABLE_FACT_COUNT,
  // the village capstone (math-phase2-gameplay §3.1)
  'math-island-complete': (s) => !!islandOf(s, 'math')?.biomes.bossesBeaten.includes('village'),
  // the citadel (spelling-advanced-gameplay §4.2); a 3-star run is one with no lantern lost (a 5-0 duel)
  'citadel-open': (s) => s.citadel.opened.length > 0,
  'root-shelf': (s) => s.citadel.families.length >= 10,
  'detective-diamond': (s) => (s.citadel.stars.detective?.[2] ?? 0) >= 3,
  'arena-500': (s) => s.citadel.arenaBest >= 500,
  'duel-flawless': (s) => (s.citadel.stars.duel ?? [0, 0, 0]).some((n) => n >= 3),
  'scroll-master': (s) => s.citadel.scrollsWon.length >= 12,
  'gold-seal-25': (s) => Object.values(s.citadel.seals).filter((st) => st.length >= 3).length >= 25,
};

/**
 * Returns newly earned achievements and writes them (value = time earned).
 * 'all-biomes' also grants the astronaut skin. Call after every exercise, craft, placement and boss.
 */
export function checkAchievements(state: SaveState, now: number = Date.now(), hints: AchievementHints = {}): AchievementId[] {
  const earned: AchievementId[] = [];
  for (const id of Object.keys(RULES) as AchievementId[]) {
    if (state.achievements[id] !== undefined) continue;
    if (RULES[id](state, hints)) {
      state.achievements[id] = now;
      earned.push(id);
    }
  }
  if (earned.includes('all-biomes') && !state.skins.includes('astronaut')) state.skins.push('astronaut');
  return earned;
}
