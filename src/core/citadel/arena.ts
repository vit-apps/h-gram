/**
 * Spelling-bee arena (gameplay §3.5): 4 words per wave; waves 1–2 scramble, 3–4 hear-tiles, 5+ hear-type.
 * game-designer, task C-CIT. Pure and deterministic from the rng (as the event puzzles are).
 *
 * Tiers start further down the same road: iron at wave 3 (hear-tiles, already 10% faster), diamond at wave 5
 * (hear-type, about 19% faster). Every wave multiplies the fuse by 0.95 (never below ARENA.minFactor), and
 * arenaLimitMs keeps the ADR-0047 comfort floor of the key, so the arena feels fast without becoming a wall.
 */
import type { ArenaWave, CitadelTier, ContentItem, ExerciseSpec, ExerciseType, Rng, SaveState } from '../types';
import { floorMs, timerKeyOf, timerLimit } from '../timer';

export const ARENA = {
  wordsPerWave: 4,
  /** Each wave's fuse is this times the last one's. */
  faster: 0.95,
  /** The factor stops here (the floor in ms is kept by arenaLimitMs anyway). */
  minFactor: 0.5,
  /** Waves skipped by the tier: iron starts at wave 3, diamond at wave 5. */
  tierOffset: { stone: 0, iron: 2, diamond: 4 } as const satisfies Record<CitadelTier, number>,
  /** The run's cap (the host's clock). */
  maxMs: 3 * 60_000,
  pointsPerWord: 10,
  /** Each run of this many correct words lights a combo torch: ×2, then ×3. */
  comboEvery: 3,
  maxCombo: 3,
  /** Mastery needed for a word in the arena: every type at ≥ minLevel, hear-type at ≥ typeLevel. */
  minLevel: 3,
  typeLevel: 5,
} as const;

/** The exercise type of a wave (1-based) at this tier. */
export function waveType(index: number, tier: CitadelTier): ExerciseType {
  const w = index + ARENA.tierOffset[tier];
  return w <= 2 ? 'scramble' : w <= 4 ? 'hear-tiles' : 'hear-type';
}

function factorOf(index: number, tier: CitadelTier): number {
  const steps = Math.max(0, index - 1 + ARENA.tierOffset[tier]);
  return Math.max(ARENA.minFactor, ARENA.faster ** steps);
}

/**
 * Wave `index` (1-based). `pool` is the citadel pool (weakest first; only its words are used). `levelOf`, when given,
 * applies the mastery gate: scramble and hear-tiles need level ≥ 3, hear-type level ≥ 5 (a hear-type wave short of
 * level-5 words fills with hear-tiles on level-3+ words). Without it the caller has filtered the pool already.
 */
export function buildArenaWave(pool: readonly ContentItem[], index: number, tier: CitadelTier, rng: Rng, levelOf?: (itemId: string) => number): ArenaWave {
  const type = waveType(index, tier);
  const seen = new Set<string>();
  const ws = pool.filter((c) => c.kind === 'word' && !seen.has(c.id) && (seen.add(c.id), true));
  const lv = (c: ContentItem) => (levelOf ? levelOf(c.id) : Number.POSITIVE_INFINITY);
  const known = ws.filter((c) => lv(c) >= ARENA.minLevel);
  const items: ArenaWave['items'] = [];
  if (type === 'hear-type') {
    const top = rng.shuffle(known.filter((c) => lv(c) >= ARENA.typeLevel)).slice(0, ARENA.wordsPerWave);
    items.push(...top.map((c) => ({ itemId: c.id, type })));
    const fill = rng.shuffle(known.filter((c) => !top.includes(c))).slice(0, ARENA.wordsPerWave - items.length);
    items.push(...fill.map((c) => ({ itemId: c.id, type: 'hear-tiles' as const })));
  } else {
    items.push(...rng.shuffle(known).slice(0, ARENA.wordsPerWave).map((c) => ({ itemId: c.id, type })));
  }
  return { index, items, limitFactor: factorOf(index, tier) };
}

/** The fuse of one arena word: the child's own limit × the wave factor, never below the key's comfort floor. */
export function arenaLimitMs(state: SaveState, ex: ExerciseSpec, factor: number): number {
  return Math.max(floorMs(timerKeyOf(ex)), Math.round(timerLimit(state, ex) * factor));
}

/** Points for a correct word, given the correct words in a row before it. */
export function arenaWordScore(streakBefore: number): number {
  const combo = Math.min(ARENA.maxCombo, 1 + Math.floor(Math.max(0, streakBefore) / ARENA.comboEvery));
  return ARENA.pointsPerWord * combo;
}
