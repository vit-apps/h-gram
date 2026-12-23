/**
 * The fuse: per-key adaptive time limits and fast night creatures (game-designer, C1; gameplay §4).
 * Pure: times are passed in as numbers; the UI fuse reads ctx.clock. No DOM, no src/math or src/content.
 *
 * Units: base(ex) = initial(ex) / 3 = max(expected(ex), minInitial / 3), so a fresh key (factor 3.0) gets
 * exactly the initial limit max(minInitial, 3 × expected), which is also the cap. Speed samples are
 * ratio = timeMs / base, so target × base = 1.5 × the child's median time.
 * Limit: clamp(factor × base(ex), floor (+2 s comfort for floors ≤ 10 s), initial(ex)). `factor` starts at
 * 3.0 per key, shrinks slowly (× 0.95 per correct timed answer, once 5 samples exist) toward
 * max(1, 1.5 × median ratio), and relaxes after a timeout (× 1.3; 2 in a row → 3.0) or a timed wrong (× 1.1).
 */
import type {
  ExerciseContext, ExerciseSpec, MathExerciseSpec, MathPart, MathTimerKey, SaveState, TimerKey, TimerState, WordSpec,
} from './types';

/** One row of the §4.2 table. Vertical/fraction keys: expectedMs is the base; expectedMs() adds per digit/regrouping. */
export interface TimerRow { expectedMs: number; minInitialMs: number; floorMs: number }

export const TIMER = {
  table: {
    'missing-letter': { expectedMs: 6000, minInitialMs: 40000, floorMs: 10000 },
    'pick-correct': { expectedMs: 6000, minInitialMs: 40000, floorMs: 10000 },
    'sound-alike': { expectedMs: 8000, minInitialMs: 40000, floorMs: 10000 },
    scramble: { expectedMs: 12000, minInitialMs: 40000, floorMs: 12000 },
    'find-mob': { expectedMs: 12000, minInitialMs: 40000, floorMs: 12000 },
    'hear-tiles': { expectedMs: 14000, minInitialMs: 40000, floorMs: 15000 },
    'missing-word': { expectedMs: 14000, minInitialMs: 40000, floorMs: 15000 },
    'hear-type': { expectedMs: 15000, minInitialMs: 40000, floorMs: 15000 },
    'broken-ai': { expectedMs: 35000, minInitialMs: 40000, floorMs: 35000 },
    dictation: { expectedMs: 40000, minInitialMs: 40000, floorMs: 40000 },
    fact: { expectedMs: 5000, minInitialMs: 20000, floorMs: 6000 },
    'vertical-add': { expectedMs: 4000, minInitialMs: 45000, floorMs: 20000 },
    'vertical-sub': { expectedMs: 4000, minInitialMs: 45000, floorMs: 20000 },
    'vertical-mul': { expectedMs: 6000, minInitialMs: 45000, floorMs: 30000 },
    'frac-compare': { expectedMs: 8000, minInitialMs: 25000, floorMs: 8000 },
    'frac-add': { expectedMs: 15000, minInitialMs: 45000, floorMs: 15000 },
    // phase 2 (gameplay phase 2 §3.4, pedagogy §9 R-GD2). expectedMs is the base; expectedMs() adds the per-item,
    // per-part, per-node and per-step times of TIMER.p2 (game-rules-tuning.md "Math phase 2: timers").
    'frac-order': { expectedMs: 4000, minInitialMs: 35000, floorMs: 12000 },
    'frac-convert': { expectedMs: 12000, minInitialMs: 45000, floorMs: 15000 },
    rounding: { expectedMs: 2000, minInitialMs: 25000, floorMs: 8000 },
    'area-perimeter': { expectedMs: 8000, minInitialMs: 40000, floorMs: 15000 },
    polygon: { expectedMs: 5000, minInitialMs: 30000, floorMs: 10000 },
    'order-ops': { expectedMs: 4000, minInitialMs: 45000, floorMs: 25000 },
    'word-problem': { expectedMs: 20000, minInitialMs: 90000, floorMs: 45000 },
    table: { expectedMs: 4000, minInitialMs: 60000, floorMs: 20000 },
  } satisfies Record<TimerKey, TimerRow>,
  /** Per-digit and per-regrouping additions of the vertical keys, and the mixed-result addition of frac-add. */
  perDigitMs: { add: 4000, mul: 5000 },
  perRegroupMs: 3000,
  mixedExtraMs: 8000,
  /** fadd.4: each addend field read from the picture ('an', 'ad', 'bn', 'bd'). */
  perWellFieldMs: 3000,
  /** mul.6: picking the estimate tile before the tower. */
  estimateMs: 5000,
  /** Phase-2 additions on top of each key's base. */
  p2: {
    orderPerItem: 3000,
    /** rounding: per answer field; the product estimate of round.4 on top. */
    roundPerPart: 6000,
    roundProduct: 6000,
    /** rect: per number box, per tile, per grid unit of width + height (counting / tapping sides). */
    rectNumber: 6000,
    rectTile: 3000,
    rectGridUnit: 1000,
    /** poly: per tile or number, per beam of a vertex set, per vertex or side pair, per shape pick. */
    polyTile: 5000,
    polyNumber: 5000,
    polyBeam: 4000,
    polyVertexPair: 8000,
    polySidePair: 6000,
    polyShape: 6000,
    /** ops: per operation node, plus per digit of its value (typed in step mode, held in mind in final mode). */
    opsNode: 6000,
    opsDigit: 1500,
    /** word: per step, per result digit; a 2-digit-multiplier product adds per digit pair; a division adds a flat. */
    wordStep: 15000,
    wordDigit: 3000,
    wordMulPair: 4000,
    wordDivide: 5000,
    tableBlank: 5000,
  },
  startFactor: 3,
  shrink: 0.95,
  relaxTimeout: 1.3,
  relaxWrong: 1.1,
  /** Target = max(targetMin, targetOfMedian × median ratio). */
  targetMin: 1,
  targetOfMedian: 1.5,
  /** This many timeouts in a row on one key → factor back to startFactor. */
  resetAfterTimeouts: 2,
  keep: 9,
  minSamples: 5,
  ratioCap: 3,
  /** Floors up to comfortUpToMs get comfortMs on top once adapted. */
  comfortMs: 2000,
  comfortUpToMs: 10000,
} as const;

export const FAST_MOB = { every: 3, maxPerNight: 2, forceFromMobs: 3, approachSpeed: 0.5, extraCommon: 1 } as const;
/** Items never picked as fast night creatures: story problems are too long for a fuse in the dark (phase 2 §3.4). */
export const NEVER_FAST_PREFIXES: readonly string[] = ['m-word.'];

type AnyEx = ExerciseSpec | MathExerciseSpec;

const isMath = (ex: AnyEx): ex is MathExerciseSpec => 'game' in ex;

/** A finite, non-negative count (bad generator numbers count as 0). */
const count = (n: number): number => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
/** Decimal digits of a finite number (bad numbers count as 1). */
const digits = (n: number): number => (Number.isFinite(n) ? String(Math.floor(Math.abs(n))).length : 1);
const list = <T>(xs: readonly T[] | undefined | null): readonly T[] => (Array.isArray(xs) ? xs : []);

function mathKey(ex: MathExerciseSpec): MathTimerKey {
  switch (ex.game) {
    case 'column': return ex.op === '-' ? 'vertical-sub' : 'vertical-add';
    case 'tower': return 'vertical-mul';
    case 'fact': return 'fact';
    case 'compare': return 'frac-compare';
    case 'well': return ex.op === 'convert' ? 'frac-convert' : 'frac-add';
    case 'order': return 'frac-order';
    case 'table': return 'table';
    case 'rect': return 'area-perimeter';
    case 'poly': return 'polygon';
    case 'ops': return 'order-ops';
    case 'round': return 'rounding';
    case 'word': return 'word-problem';
  }
}

/** Word specs: their exercise type. Math specs: derived from the game (and op), not from the spec's own label. */
export function timerKeyOf(ex: AnyEx): TimerKey {
  return isMath(ex) ? mathKey(ex) : ex.type;
}

/** Calibrated expected time for a 2nd–4th grader (§4.2). */
export function expectedMs(ex: AnyEx): number {
  const key = timerKeyOf(ex);
  const base = TIMER.table[key].expectedMs;
  if (!isMath(ex)) return base;
  switch (ex.game) {
    case 'column':
      return base + TIMER.perDigitMs.add * count(ex.digitsWritten) + TIMER.perRegroupMs * count(ex.regroupings);
    case 'tower':
      return base + TIMER.perDigitMs.mul * count(ex.digitsWritten) + TIMER.perRegroupMs * count(ex.regroupings)
        + (ex.estimate ? TIMER.estimateMs : 0);
    case 'well': {
      if (ex.op === 'convert') return base;
      const mixed = ex.form === 'mixed' || count(ex.aWhole ?? 0) > 0 ? TIMER.mixedExtraMs : 0;
      const addends = list(ex.fields).filter((f) => f === 'an' || f === 'ad' || f === 'bn' || f === 'bd').length;
      return base + mixed + TIMER.perWellFieldMs * addends;
    }
    case 'order':
      return base + P2.orderPerItem * list(ex.items).length;
    case 'table':
      return base + P2.tableBlank * list(ex.blanks).length;
    case 'round':
      return base + P2.roundPerPart * list(ex.parts).length + (ex.product ? P2.roundProduct : 0);
    case 'rect': {
      const parts = list(ex.parts);
      const grid = ex.grid ? P2.rectGridUnit * (count(ex.w) + count(ex.h)) : 0;
      return base + parts.reduce((a, p) => a + (p.kind === 'tile' ? P2.rectTile : P2.rectNumber), 0) + grid;
    }
    case 'poly':
      return base + list(ex.parts).reduce((a, p) => a + polyPartMs(p), 0);
    case 'ops':
      return base + list(ex.nodes).reduce((a, n) => a + P2.opsNode + P2.opsDigit * digits(n.value), 0);
    case 'word':
      return base + list(ex.steps).reduce((a, st) => a + wordStepMs(st), 0);
    default:
      return base;
  }
}

const P2 = TIMER.p2;

function polyPartMs(p: MathPart): number {
  switch (p.kind) {
    case 'tile': return P2.polyTile;
    case 'number': return P2.polyNumber;
    case 'vertex-set': return P2.polyBeam * list(p.answer).length;
    case 'vertex-pair': return P2.polyVertexPair;
    case 'side-pair': return P2.polySidePair;
    case 'shape': return P2.polyShape;
    default: return P2.polyTile;
  }
}

function wordStepMs(st: WordSpec['steps'][number]): number {
  let ms = P2.wordStep + P2.wordDigit * digits(st.result);
  if (st.op === '×' && Math.abs(st.a) >= 10 && Math.abs(st.b) >= 10) ms += P2.wordMulPair * digits(st.a) * digits(st.b);
  if (st.op === ':') ms += P2.wordDivide;
  return ms;
}

/** max(minInitial, 3 × expected): the first limit, and the cap forever after. */
export function initialLimitMs(ex: AnyEx): number {
  const row = TIMER.table[timerKeyOf(ex)];
  return Math.round(Math.max(row.minInitialMs, TIMER.startFactor * expectedMs(ex)));
}

/**
 * The unit the factor multiplies: initial / 3 = max(expected, minInitial / 3). Equals expected(ex) whenever
 * 3 × expected ≥ minInitial; for short keys (fact, missing-letter, ...) the generous minimum is kept as the
 * starting point, so adaptation shrinks smoothly from the initial limit instead of jumping down.
 */
export function limitBaseMs(ex: AnyEx): number {
  return initialLimitMs(ex) / TIMER.startFactor;
}

/** The lowest limit a key can reach: its floor, plus the comfort margin for short floors. */
export function floorMs(key: TimerKey): number {
  const f = TIMER.table[key].floorMs;
  return f <= TIMER.comfortUpToMs ? f + TIMER.comfortMs : f;
}

const fresh = (): TimerState => ({ factor: TIMER.startFactor, ratios: [], timeoutsInRow: 0 });

/** A clean copy of a stored state (a damaged one falls back to the defaults field by field). */
function sane(t: TimerState | undefined): TimerState {
  if (!t) return fresh();
  const factor = Number.isFinite(t.factor) && t.factor > 0 && t.factor <= TIMER.startFactor ? t.factor : TIMER.startFactor;
  const ratios = Array.isArray(t.ratios)
    ? t.ratios.filter((r) => Number.isFinite(r) && r >= 0).map((r) => Math.min(TIMER.ratioCap, r)).slice(-TIMER.keep)
    : [];
  const timeoutsInRow = Number.isInteger(t.timeoutsInRow) && t.timeoutsInRow > 0 ? t.timeoutsInRow : 0;
  return { factor, ratios, timeoutsInRow };
}

/** The adaptation state of a key (defaults when missing). Read-only: never writes to the save. */
export function timerStateOf(state: SaveState, key: TimerKey): TimerState {
  return sane(state.timers?.[key]);
}

/** Read-modify-write of one key's state (repairs damage on the way). */
function edit(state: SaveState, key: TimerKey, f: (t: TimerState) => void): void {
  const t = sane(state.timers?.[key]);
  f(t);
  if (!state.timers) state.timers = {};
  state.timers[key] = t;
}

/** The fuse length for this exercise now: clamp(factor × base, floor, initial). Pure. */
export function timerLimit(state: SaveState, ex: AnyEx): number {
  const key = timerKeyOf(ex);
  const { factor } = timerStateOf(state, key);
  const initial = initialLimitMs(ex);
  const lim = Math.max(floorMs(key), factor * limitBaseMs(ex));
  return Math.round(Math.min(initial, lim));
}

function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

/**
 * A CORRECT answer of `ex` took `timeMs`. Adds a speed sample in every context except recovery
 * (untimed mining gives the most honest data). On a timed answer it also resets the timeout streak
 * and, once 5 samples exist, moves the factor: min(3, max(target, factor × 0.95)).
 * Call only for correct answers; wrongs go to onTimedWrong / onTimeout.
 */
export function recordTimerSample(state: SaveState, ex: AnyEx, timeMs: number, o: { timed: boolean; context: ExerciseContext }): void {
  if (o.context === 'recovery') return;
  if (!Number.isFinite(timeMs) || timeMs < 0) return;
  const ratio = Math.min(TIMER.ratioCap, timeMs / limitBaseMs(ex));
  edit(state, timerKeyOf(ex), (t) => {
    t.ratios = [...t.ratios, ratio].slice(-TIMER.keep);
    if (!o.timed) return;
    t.timeoutsInRow = 0;
    if (t.ratios.length < TIMER.minSamples) return;
    const target = Math.max(TIMER.targetMin, TIMER.targetOfMedian * median(t.ratios));
    t.factor = Math.min(TIMER.startFactor, Math.max(target, t.factor * TIMER.shrink));
  });
}

/** The fuse ran out: relax × 1.3; the 2nd timeout in a row on this key resets to 3.0. */
export function onTimeout(state: SaveState, key: TimerKey): void {
  edit(state, key, (t) => {
    t.timeoutsInRow += 1;
    t.factor = t.timeoutsInRow >= TIMER.resetAfterTimeouts
      ? TIMER.startFactor
      : Math.min(TIMER.startFactor, t.factor * TIMER.relaxTimeout);
  });
}

/** A wrong answer (not a timeout) in a timed fight: relax × 1.1. Doesn't touch the timeout streak. */
export function onTimedWrong(state: SaveState, key: TimerKey): void {
  edit(state, key, (t) => { t.factor = Math.min(TIMER.startFactor, t.factor * TIMER.relaxWrong); });
}

const timersOn = (state: SaveState): boolean => state.settings?.timers !== false;

/** The creature is a fast one right now (fuse, glow, quicker approach, +1 common). False with timers off. */
export function isFastMob(state: SaveState, itemId: string): boolean {
  const n = state.night;
  return timersOn(state) && n.active && Array.isArray(n.fast) && n.fast.includes(itemId) && n.mobs.includes(itemId);
}

/** Should this encounter get a fuse? boss/warmup always, mob iff in night.fast; false when settings.timers is off. */
export function timedEncounter(state: SaveState, context: ExerciseContext, itemId: string): boolean {
  if (!timersOn(state)) return false;
  if (context === 'boss' || context === 'warmup') return true;
  if (context === 'mob') return isFastMob(state, itemId);
  return false;
}

/** The fuse for an encounter ({key, limitMs}), or null when untimed. `ex.itemId` is the encounter's item. */
export function encounterTimer(state: SaveState, ex: AnyEx, context: ExerciseContext): { key: TimerKey; limitMs: number } | null {
  if (!timedEncounter(state, context, ex.itemId)) return null;
  return { key: timerKeyOf(ex), limitMs: timerLimit(state, ex) };
}

/** FNV-1a 32-bit: a stable, platform-independent hash (core can't import src/math's hashSeed). */
export function fastHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  // final avalanche so consecutive ids don't fall into a pattern mod 3
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

const levelOf = (state: SaveState, id: string): number => state.progress[id]?.level ?? 0;

/**
 * The fast mobs of a new night (stored in night.fast by startNight; call it BEFORE lastNightDay is set).
 * - none on the island's first-ever night (lastNightDay null), none with timers off;
 * - never an item at level 0 (or unseen), never a story problem (NEVER_FAST_PREFIXES);
 * - hash(itemId + nightDay) % 3 === 0 → fast, at most 2, in mob order;
 * - ≥ 3 mobs and none qualified → the highest-level mob (level ≥ 1; first on ties) is forced fast.
 */
export function pickFastMobs(state: SaveState, mobs: readonly string[], nightDay: string): string[] {
  if (!timersOn(state) || state.night.lastNightDay === null) return [];
  const unique = [...new Set(mobs)];
  const eligible = unique.filter((id) => levelOf(state, id) > 0 && !NEVER_FAST_PREFIXES.some((p) => id.startsWith(p)));
  const fast = eligible.filter((id) => fastHash(id + nightDay) % FAST_MOB.every === 0).slice(0, FAST_MOB.maxPerNight);
  if (fast.length > 0 || unique.length < FAST_MOB.forceFromMobs || eligible.length === 0) return fast;
  let best = eligible[0] as string;
  for (const id of eligible) if (levelOf(state, id) > levelOf(state, best)) best = id;
  return [best];
}
