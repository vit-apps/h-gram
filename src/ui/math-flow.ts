/**
 * Math game flows (screens-dev U7): play and settle one math exercise, the island pools, fuses, the golden apple
 * and the small pure pickers the math screens share (ride facts, craft fact, night creature exercise, badges).
 *
 * The overlay (runMath) only collects one answer and takes the heart; everything that changes progress happens
 * here, exactly like ui/flow.ts does for words: mastery and XP (core recordMathExercise), the fuse adaptation
 * (flow.adaptTimer), achievements, the heart-regen and level-up cheers, and the golden-apple offer.
 */
import type { AppCtx, ExerciseRunOptions } from '../app/contracts';
import { LEARNED_LEVEL, newProgress } from '../core/mastery';
import { isDue } from '../core/scheduler';
import { checkAchievements } from '../core/progression';
import { MAX_HEARTS } from '../core/types';
import type {
  ExerciseContext, ExerciseSpec, ItemProgress, ItemRef, MathCatalog, MathExerciseRef, MathExerciseSpec, MathFactItem,
  MathItemId, MathOutcome, MathSkill, Rng, SaveState,
} from '../core/types';
import { mathRecoveryRef, openFactGroups } from '../core/math-progression';
import { mathStepFor } from '../core/math-mastery';
import { recordMathExercise } from '../core/math-outcome';
import { MATH_RIDE } from '../core/math-economy';
import { mustRest } from '../core/hearts';
import { timedEncounter, timerKeyOf, timerLimit } from '../core/timer';
import { hashSeed } from '../math/hash';
import { G } from '../i18n/he-game';
import { MATH_FLOWS } from '../i18n/math/flows';
import { showDialog } from './components/dialog';
import { h } from './dom';
import { addHeart, adaptTimer, announceLevelUp, APPLE_MAX_HEARTS, beginRound, toastAchievements } from './flow';
import type { PlayOpts } from './flow';
import { session } from './session';
import './math-flow.css';

export interface MathPlayResult {
  outcome: MathOutcome;
  /** Progress of the item as it was when the exercise was shown (for drops). */
  progressBefore: ItemProgress;
  heartLost: boolean;
  /** Hearts are now 0: the caller must stop and send the child to rest. */
  mustRest: boolean;
}

// ───────────── pools ─────────────

/** Current island: word content or math catalog items (startNight, shouldStartNight, dueItems). */
export function islandPool(ctx: AppCtx): ItemRef[] {
  return ctx.store.get().currentIsland === 'math' ? mathItems(ctx) : ctx.content.all();
}

/** The math catalog's items (empty when a bare test fake has no math registry: older word-only fakes). */
function mathItems(ctx: AppCtx): ItemRef[] {
  return [...((ctx.math as AppCtx['math'] | undefined)?.catalog().items ?? [])];
}

/** Union of both islands, for every prune (pruneNight / pruneNightNow): Review Focus #2. */
export function knownPool(ctx: AppCtx): ItemRef[] {
  return [...ctx.content.all(), ...mathItems(ctx)];
}

export const onMathIsland = (ctx: AppCtx): boolean => ctx.store.get().currentIsland === 'math';

// ───────────── fuses ─────────────

/**
 * The fuse of an encounter, or null (untimed, or timers off). Boss and warm-up always (both islands);
 * a night creature only when it is one of tonight's fast ones; mining, recovery, quests, crafting, events never.
 */
export function fuseFor(
  ctx: AppCtx, ex: ExerciseSpec | MathExerciseSpec, context: ExerciseContext, itemId: string,
): ExerciseRunOptions['timer'] {
  const state = ctx.store.get();
  if (!timedEncounter(state, context, itemId)) return null;
  return { key: timerKeyOf(ex), limitMs: timerLimit(state, ex) };
}

/** Hearts are lost on a miss everywhere except recovery and the boss warm-up (gameplay §1.4). */
export function mathHeartsAtStake(context: ExerciseContext): boolean {
  return context !== 'recovery' && context !== 'warmup';
}

// ───────────── badges and creature exercises ─────────────

const SKILL_SIGN: Record<MathSkill, string> = { add: '+', sub: '−', mul: '×', cmp: '<', fadd: '½' };

/** The small badge over a math creature: '7×8' for a fact, the skill's sign for a level; undefined for words. */
export function mobBadge(itemId: string): string | undefined {
  const fact = /^f-(\d+)x(\d+)$/.exec(itemId);
  if (fact) return `${fact[1]}×${fact[2]}`;
  const level = /^m-(add|sub|mul|cmp|fadd)\./.exec(itemId);
  return level ? SKILL_SIGN[level[1] as MathSkill] : undefined;
}

/** A night creature's exercise: the item's current step, seeded by (item, night day), so a reload shows the same one. */
export function mathMobRef(state: SaveState, itemId: string): MathExerciseRef {
  const id = itemId as MathItemId;
  return { itemId: id, step: mathStepFor(id, state.progress[id]), seed: hashSeed(id + (state.night.lastNightDay ?? '')) };
}

// ───────────── facts for the ride and the craft challenge ─────────────

const isFact = (i: { kind: string }): i is MathFactItem => i.kind === 'math-fact';
const newSeed = (rng: Rng, used: Set<number>): number => {
  let s = rng.int(1, 2 ** 31 - 2);
  while (used.has(s)) s = s === 2 ** 31 - 2 ? 1 : s + 1;
  used.add(s);
  return s;
};

/**
 * The facts to practise, best first: due (most overdue first), then in progress (lowest level, then least recent),
 * then new ones from the open groups (lowest group first, random inside it), then learned ones (least recent first).
 * `skip`: ids left out (tonight's creatures).
 */
function rankedFacts(state: SaveState, cat: MathCatalog, rng: Rng, now: number, skip: ReadonlySet<string>): MathFactItem[] {
  const open = openFactGroups(state, cat);
  const facts = cat.items.filter(isFact).filter((f) => !skip.has(f.id) && open.includes(f.group));
  const seen = (f: MathFactItem) => (state.progress[f.id]?.seen ?? 0) > 0;
  const due = facts.filter((f) => seen(f) && isDue(state.progress[f.id], now))
    .sort((a, b) => (state.progress[a.id] as ItemProgress).due - (state.progress[b.id] as ItemProgress).due);
  const rest = facts.filter((f) => !due.includes(f));
  const level = (f: MathFactItem) => state.progress[f.id]?.level ?? 0;
  const last = (f: MathFactItem) => state.progress[f.id]?.lastSeen ?? 0;
  const inProgress = rest.filter((f) => seen(f) && level(f) < LEARNED_LEVEL).sort((a, b) => level(a) - level(b) || last(a) - last(b));
  const fresh = rng.shuffle(rest.filter((f) => !seen(f))).sort((a, b) => a.group.localeCompare(b.group));
  const learned = rest.filter((f) => seen(f) && level(f) >= LEARNED_LEVEL).sort((a, b) => last(a) - last(b));
  return [...due, ...inProgress, ...fresh, ...learned];
}

/** The minecart ride (ore reward): `n` distinct facts, each with its own seed, at the fact's current step. */
export function pickRideFacts(state: SaveState, cat: MathCatalog, rng: Rng, now: number, n: number = MATH_RIDE.size): MathExerciseRef[] {
  const used = new Set<number>();
  const skip = new Set(state.night.mobs);
  return rankedFacts(state, cat, rng, now, skip).slice(0, n)
    .map((f) => ({ itemId: f.id, step: mathStepFor(f.id, state.progress[f.id]), seed: newSeed(rng, used) }));
}

/** The crafting challenge on the math island: one fact at its own level, the weakest one to practise. */
export function pickCraftFactRef(state: SaveState, cat: MathCatalog, rng: Rng, now: number): MathExerciseRef | null {
  const f = rankedFacts(state, cat, rng, now, new Set())[0];
  return f ? { itemId: f.id, step: mathStepFor(f.id, state.progress[f.id]), seed: newSeed(rng, new Set()) } : null;
}

// ───────────── playing one item ─────────────

/** The golden apple is offered at most once per round (the word flows keep their own flag in flow.ts). */
const mathRound = { appleOffered: false };

/** Call when a math round / boss fight / order / craft attempt begins (it resets the shield too). */
export function beginMathRound(): void {
  beginRound();
  mathRound.appleOffered = false;
}

/** Record one math exercise: mastery, XP, stats, fuse adaptation, achievements, and the happy sounds. */
export function settleMathOutcome(ctx: AppCtx, outcome: MathOutcome, context: ExerciseContext, timed: boolean): void {
  const earned = { ids: [] as ReturnType<typeof checkAchievements> };
  const before = ctx.store.get().xp;
  const heartsBefore = ctx.store.get().hearts;
  ctx.store.update((s) => {
    recordMathExercise(s, outcome, ctx.now(), { context });
    adaptTimer(s, outcome.spec, {
      correct: outcome.correct && !outcome.timedOut, timedOut: outcome.timedOut, timeMs: outcome.timeMs,
    }, { timed, context });
    earned.ids = checkAchievements(s, ctx.now());
  });
  announceLevelUp(ctx, before);
  if (ctx.store.get().hearts > heartsBefore) {
    // a heart came back by practising: celebrate it (the next hearts row on screen pops)
    session.heartGainAt = Date.now();
    ctx.audio.sfx('heart-gain');
    ctx.toast(G.hud.heartRegen);
  }
  toastAchievements(ctx, earned.ids);
}

/**
 * Run one scored math exercise (mining, boss, warm-up, creature, order, craft, ride): show it, settle mastery and
 * XP, adapt the fuse, offer the golden apple after a lost heart. A fuse comes from `fuseFor` (bosses, warm-ups and
 * fast creatures); `timed: false` forces it off.
 */
export async function playMathItem(
  ctx: AppCtx, root: HTMLElement, ref: MathExerciseRef, opts: PlayOpts & { timed?: boolean },
): Promise<MathPlayResult> {
  const spec = ctx.math.generate(ref);
  const heartsBefore = ctx.store.get().hearts;
  const progressBefore = { ...(ctx.store.get().progress[ref.itemId] ?? newProgress(ctx.now())) };
  const timer = opts.timed === false ? null : fuseFor(ctx, spec, opts.context, ref.itemId);
  const outcome = await ctx.runMath(spec, {
    context: opts.context,
    progress: opts.progress,
    heartsAtStake: mathHeartsAtStake(opts.context),
    timer,
    absorbHeartLoss: opts.absorbHeartLoss,
  });
  settleMathOutcome(ctx, outcome, opts.context, timer !== null);
  const state = ctx.store.get();
  const heartLost = state.hearts < heartsBefore;
  const rest = mustRest(state);
  if (heartLost && !rest && !outcome.correct && opts.offerApple !== false && state.hearts < MAX_HEARTS) {
    await offerMathApple(ctx, root, ref.itemId);
  }
  return { outcome, progressBefore, heartLost, mustRest: rest };
}

// ───────────── golden apple / recovery ─────────────

/** One recovery exercise: the item one level easier at guided (a fact as 3 choices). Gains a heart if answered right. */
export async function runMathRecovery(ctx: AppCtx, itemId: string): Promise<boolean> {
  const id = itemId as MathItemId;
  const ref = mathRecoveryRef(id, ctx.store.get().progress[id] ?? newProgress(ctx.now()), ctx.math.catalog(), ctx.rng.int(1, 2 ** 31 - 2));
  const spec = ctx.math.generate(ref);
  const outcome = await ctx.runMath(spec, { context: 'recovery', heartsAtStake: false, timer: null });
  settleMathOutcome(ctx, outcome, 'recovery', false);
  if (outcome.correct) {
    addHeart(ctx);
    ctx.toast(G.apple.won);
  }
  return outcome.correct;
}

/** Offered only when hearts are low (≤ 3) and at most once per round. Returns true if a heart came back. */
export async function offerMathApple(ctx: AppCtx, root: HTMLElement, itemId: string): Promise<boolean> {
  if (ctx.store.get().hearts > APPLE_MAX_HEARTS || mathRound.appleOffered) return false;
  mathRound.appleOffered = true;
  const choice = await showDialog(root, {
    title: G.apple.title,
    body: MATH_FLOWS.apple.body,
    cls: 'dialog-gold',
    testid: 'apple-dialog',
    buttons: [
      { id: 'yes', label: G.apple.accept, variant: 'gold', testid: 'apple-accept' },
      { id: 'no', label: G.apple.decline, variant: 'stone', testid: 'apple-decline' },
    ],
  });
  if (choice !== 'yes') return false;
  return runMathRecovery(ctx, itemId);
}

// ───────────── small shared UI bits of the math screens ─────────────

/** The round's pips: done (right / miss) and the current one. */
export function roundPips(total: number, results: readonly boolean[], now: number): HTMLElement {
  return h('div', { class: 'round-pips', testid: 'round-pips', 'aria-label': G.mining.round(Math.min(now + 1, total), total) },
    Array.from({ length: total }, (_, i) =>
      h('i', { class: ['rpip', results[i] === true && 'rpip-ok', results[i] === false && 'rpip-miss', i === now && 'rpip-now'] }),
    ),
  );
}
