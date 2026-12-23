/**
 * Game flows shared by several screens: building exercises, settling an
 * outcome (mastery, XP, achievements), losing and regaining hearts, the
 * golden-apple offer, and the night / mob helpers.
 *
 * The exercise overlay itself only collects and checks one answer (and
 * subtracts the heart); everything that changes progress happens here.
 */
import type { AppCtx, BossKind, MobView } from '../app/contracts';
import type {
  AchievementId, AnyBiomeId, BiomeId, CitadelStation, ContentItem, ExerciseContext, ExerciseOutcome, ExerciseSpec,
  ExerciseType, ItemProgress, MathExerciseSpec, SaveState,
} from '../core/types';
import { MAX_HEARTS } from '../core/types';
import { addXp } from '../core/economy';
import { exerciseTypeFor, newProgress, recoveryType } from '../core/mastery';
import { generateExercise } from '../core/exercises/generate';
import type { GenerateCtx } from '../core/exercises/generate';
import { grantCitadelKey, openStations } from '../core/citadel';
import { gainHeart, loseHeart, mustRest } from '../core/hearts';
import { checkAchievements, recordExercise } from '../core/progression';
import type { AchievementHints } from '../core/progression';
import { heartsAtStake } from '../core/hearts';
import { NO_PUZZLE } from '../content/puzzle-exclusions';
import { misconceptionDistractors } from '../content/misconceptions';
import { exploreOf, maybeSpawnOre, pruneExplore } from '../core/explore';
import { dailyEventReady, grantBossMap, offerDailyEvent } from '../core/events';
import { pruneNight, shouldStartNight, startNight } from '../core/scheduler';
import { isFastMob, onTimedWrong, onTimeout, recordTimerSample, timerKeyOf } from '../core/timer';
import { ACHIEVEMENTS, G } from '../i18n/he-game';
import { CITADEL_COMMON } from '../i18n/citadel/common';
import { MATH_FLOWS } from '../i18n/math/flows';
import { itemIdOfMob, mobIdFor, mobKindFor, xpInfo } from './format';
import { fuseFor, islandPool, knownPool, mobBadge } from './math-flow';
import { showDialog } from './components/dialog';
import { session } from './session';

// ───────────── per-round shield tracking ─────────────

const round = { shieldUsed: false, appleOffered: false };

/** The golden apple is offered only when hearts are at or below this. */
export const APPLE_MAX_HEARTS = 3;

/** Call when a mining round / boss fight / quest / crafting attempt begins. */
export function beginRound(): void {
  round.shieldUsed = false;
  round.appleOffered = false;
}

/** Lose a heart (a shield absorbs the first mistake of a round). */
export function loseHeartNow(ctx: AppCtx): { lost: boolean; shieldUsed: boolean } {
  let result = { lost: false, shieldUsed: false };
  ctx.store.update((s) => {
    result = loseHeart(s, { shieldUsedThisRound: round.shieldUsed });
  });
  if (result.shieldUsed) round.shieldUsed = true;
  return result;
}

export function addHeart(ctx: AppCtx): void {
  ctx.store.update((s) => gainHeart(s));
  ctx.audio.sfx('heart-gain');
}

// ───────────── exercises ─────────────

export function progressOf(ctx: AppCtx, item: ContentItem): ItemProgress {
  return ctx.store.get().progress[item.id] ?? newProgress(ctx.now());
}

/**
 * What the core needs to build a word exercise. The app injects the named-misconception rules (ADR-0054): the core
 * never imports content, and without this hook the distractors are phase-1 `misspell` output.
 */
export function generateCtxOf(ctx: AppCtx): GenerateCtx {
  return { rng: ctx.rng, pool: ctx.content.all(), tts: ctx.tts.available(), misconceptions: misconceptionDistractors };
}

export function makeSpec(ctx: AppCtx, item: ContentItem, type?: ExerciseType): ExerciseSpec {
  const t = type ?? exerciseTypeFor(item, ctx.store.get().progress[item.id]);
  return generateExercise(item, t, generateCtxOf(ctx));
}

export function toastAchievements(ctx: AppCtx, ids: readonly AchievementId[]): void {
  for (const id of ids) {
    const a = ACHIEVEMENTS[id];
    ctx.audio.sfx('unlock');
    ctx.toast(`${a.icon} ${G.achievements.unlocked} ${a.name}`);
  }
}

/** Level-up sound and toast if the XP level rose since `before`. */
export function announceLevelUp(ctx: AppCtx, beforeXp: number): void {
  const before = xpInfo(beforeXp).level;
  const after = xpInfo(ctx.store.get().xp).level;
  if (after > before) {
    ctx.audio.sfx('level-up');
    ctx.toast(G.levelUp(after));
  }
}

/** Plain XP gain (mob defeats, perfect rounds) with the level-up sound. */
export function gainXp(ctx: AppCtx, n: number): void {
  const before = ctx.store.get().xp;
  ctx.store.update((s) => addXp(s, n));
  announceLevelUp(ctx, before);
}

/**
 * The fuse's adaptation after one exercise of either island (core/timer.ts; gameplay §4.3). Call it inside a
 * store update, once per answered exercise:
 * - a timeout relaxes the key (×1.3; two in a row reset it);
 * - a correct answer is a speed sample in every context but recovery (untimed mining gives the most honest data),
 *   and a correct TIMED one also moves the factor;
 * - a wrong answer in a timed fight relaxes it a little (×1.1); an untimed wrong answer changes nothing.
 */
export function adaptTimer(
  state: SaveState,
  spec: ExerciseSpec | MathExerciseSpec,
  r: { correct: boolean; timedOut: boolean; timeMs: number },
  o: { timed: boolean; context: ExerciseContext },
): void {
  if (r.timedOut) onTimeout(state, timerKeyOf(spec));
  else if (r.correct) recordTimerSample(state, spec, r.timeMs, o);
  else if (o.timed) onTimedWrong(state, timerKeyOf(spec));
}

/**
 * Record an outcome: stats, mastery, spaced repetition, +2 XP, the day streak
 * (core `recordExercise`), the fuse adaptation, then achievements. `timed`: the exercise ran with a fuse.
 */
export function settleOutcome(ctx: AppCtx, outcome: ExerciseOutcome, context: ExerciseContext, timed = false): void {
  let earned: AchievementId[] = [];
  const before = ctx.store.get().xp;
  const heartsBefore = ctx.store.get().hearts;
  ctx.store.update((s) => {
    recordExercise(s, outcome, ctx.now(), { context });
    adaptTimer(s, outcome.spec, { correct: outcome.correct, timedOut: outcome.timedOut === true, timeMs: outcome.timeMs }, { timed, context });
    earned = checkAchievements(s, ctx.now(), { outcome });
  });
  announceLevelUp(ctx, before);
  if (ctx.store.get().hearts > heartsBefore) {
    // every 5th correct answer gives a heart back: celebrate it (the next hearts row on screen pops)
    session.heartGainAt = Date.now();
    ctx.audio.sfx('heart-gain');
    ctx.toast(G.hud.heartRegen);
  }
  toastAchievements(ctx, earned);
}

export function awardAchievements(ctx: AppCtx, hints: AchievementHints = {}): void {
  let earned: AchievementId[] = [];
  ctx.store.update((s) => { earned = checkAchievements(s, ctx.now(), hints); });
  toastAchievements(ctx, earned);
}

// ───────────── playing one item ─────────────

export interface PlayOpts {
  context: ExerciseContext;
  progress?: { index: number; total: number };
  type?: ExerciseType;
  /** Offer the golden apple after a lost heart. Default true. */
  offerApple?: boolean;
  /** false = never timed, whatever the context says (default: the core decides, see fuseFor). */
  timed?: boolean;
  /** Called before a heart is taken; true = absorbed (a math boss spark). */
  absorbHeartLoss?: () => boolean;
}

export interface PlayResult {
  outcome: ExerciseOutcome;
  /** Progress of the item as it was when the exercise was shown (for drops). */
  progressBefore: ItemProgress;
  heartLost: boolean;
  /** Hearts are now 0: the caller must stop and send the child to rest. */
  mustRest: boolean;
}

/**
 * Run one scored exercise (mining, crafting, mob, boss, quest): show it,
 * settle mastery and XP, offer the golden apple after a lost heart.
 */
export async function playItem(
  ctx: AppCtx,
  root: HTMLElement,
  item: ContentItem,
  opts: PlayOpts,
): Promise<PlayResult> {
  const spec = makeSpec(ctx, item, opts.type);
  const heartsBefore = ctx.store.get().hearts;
  const progressBefore = { ...progressOf(ctx, item) };
  // bosses and fast night creatures burn a fuse (both islands); everything else is untimed
  const timer = opts.timed === false ? null : fuseFor(ctx, spec, opts.context, item.id);
  const outcome = await ctx.runExercise(spec, {
    context: opts.context,
    progress: opts.progress,
    heartsAtStake: heartsAtStake(opts.context),
    timer,
    absorbHeartLoss: opts.absorbHeartLoss,
  });
  settleOutcome(ctx, outcome, opts.context, timer !== null);
  const state = ctx.store.get();
  const heartLost = state.hearts < heartsBefore;
  const rest = mustRest(state);
  if (heartLost && !rest && !outcome.correct && opts.offerApple !== false && state.hearts < MAX_HEARTS) {
    await offerGoldenApple(ctx, root, item);
  }
  return { outcome, progressBefore, heartLost, mustRest: rest };
}

// ───────────── golden apple / recovery ─────────────

/** One recovery exercise (easier form of the item). Gains a heart if answered correctly. */
export async function runRecovery(ctx: AppCtx, item: ContentItem): Promise<boolean> {
  const p = progressOf(ctx, item);
  const spec = makeSpec(ctx, item, recoveryType(item, p));
  const outcome = await ctx.runExercise(spec, { context: 'recovery', heartsAtStake: false });
  settleOutcome(ctx, outcome, 'recovery');
  if (outcome.correct) {
    addHeart(ctx);
    ctx.toast(G.apple.won);
  }
  return outcome.correct;
}

/** Offered only when hearts are low (≤ 3) and at most once per round. Returns true if a heart came back. */
export async function offerGoldenApple(ctx: AppCtx, root: HTMLElement, item: ContentItem): Promise<boolean> {
  if (ctx.store.get().hearts > APPLE_MAX_HEARTS || round.appleOffered) return false;
  round.appleOffered = true;
  const choice = await showDialog(root, {
    title: G.apple.title,
    body: G.apple.body,
    cls: 'dialog-gold',
    testid: 'apple-dialog',
    buttons: [
      { id: 'yes', label: G.apple.accept, variant: 'gold', testid: 'apple-accept' },
      { id: 'no', label: G.apple.decline, variant: 'stone', testid: 'apple-decline' },
    ],
  });
  if (choice !== 'yes') return false;
  return runRecovery(ctx, item);
}

// ───────────── night and mobs ─────────────

export function mobViews(ctx: AppCtx): MobView[] {
  const state = ctx.store.get();
  return state.night.mobs.map((itemId) => {
    const view: MobView = { id: mobIdFor(itemId), itemId, kind: mobKindFor(itemId) };
    // a fast (timed) creature: lit fuse and glow in the world; false with the parents' timer switch off
    if (isFastMob(state, itemId)) view.fast = true;
    // a math creature wears its exercise: '7×8', '+', '−'
    const badge = mobBadge(itemId);
    if (badge) view.badge = badge;
    return view;
  });
}

/** Push the current night state into the 3D world. */
export function syncNightWorld(ctx: AppCtx, animate = false): void {
  const s = ctx.store.get();
  ctx.world.setNight(s.night.active && s.night.mobs.length > 0, animate);
  ctx.world.setMobs(mobViews(ctx));
}

/**
 * Drops mobs and misses whose item is no longer in the content pool (a parent list was switched off
 * or deleted, an item was deleted or edited), syncs the world's mobs, and when that ended the night
 * runs the same "day returns" path as defeating the last mob. Cheap no-op when nothing is orphaned.
 * Returns true if the night just ended.
 */
export function pruneNightNow(ctx: AppCtx): boolean {
  // the UNION of both islands: a word-list edit must not wipe the math creatures (and vice versa)
  const pool = knownPool(ctx);
  const known = new Set(pool.map((c) => c.id));
  const n0 = ctx.store.get().night;
  const orphaned = [...n0.mobs, ...n0.pendingMisses].some((id) => !known.has(id));
  if (!orphaned && !(n0.active && n0.mobs.length === 0)) return false;
  const wasActive = n0.active;
  ctx.store.update((s) => { pruneNight(s, pool); });
  const dayReturned = wasActive && !ctx.store.get().night.active;
  if (dayReturned) announceDay(ctx);
  else syncNightWorld(ctx, false);
  return dayReturned;
}

/** Start a night if the rules say so. Returns true if a night just began. */
export function maybeStartNight(ctx: AppCtx, sessionStart: boolean): boolean {
  if (pruneNightNow(ctx)) return false;
  const s = ctx.store.get();
  if (s.night.active && s.night.mobs.length > 0) {
    syncNightWorld(ctx, false);
    return false;
  }
  // a night starts from the island the child is on (word items or math items)
  const pool = islandPool(ctx);
  if (!shouldStartNight(s, ctx.now(), sessionStart, pool)) {
    syncNightWorld(ctx, false);
    return false;
  }
  ctx.store.update((st) => { startNight(st, pool, ctx.now()); });
  if (!ctx.store.get().night.active) {
    syncNightWorld(ctx, false);
    return false;
  }
  syncNightWorld(ctx, true);
  ctx.audio.sfx('night');
  ctx.audio.music('night');
  ctx.toast(G.night.nightFalls);
  return true;
}

/** The last mob is gone: day returns (call after core `defeatMob` reported the night ended). */
export function announceDay(ctx: AppCtx): void {
  ctx.world.setNight(false, true);
  ctx.world.setMobs([]);
  ctx.audio.sfx('day');
  ctx.audio.music('day');
  ctx.toast(G.night.dayReturns);
}

export { itemIdOfMob };

// ───────────── bosses ─────────────

export const BOSS_BY_BIOME: Record<AnyBiomeId, BossKind> = {
  meadow: 'treant',
  forest: 'stone-giant',
  desert: 'sand-worm',
  mountains: 'yeti',
  caves: 'cave-dragon',
  fire: 'fire-king',
  // math island (gameplay §1)
  quarry: 'digit-golem',
  canyon: 'borrow-crow',
  valley: 'thunder-engine',
  towers: 'tower-warden',
  wells: 'well-spirit',
  falls: 'mist-serpent',
  farm: 'raging-bull',
  temple: 'web-weaver',
  village: 'trickster-merchant',
};

export function currentBossKind(ctx: AppCtx): BossKind {
  return BOSS_BY_BIOME[ctx.store.get().biomes.current];
}

// ───────────── the citadel after a word round (phase 2) ─────────────

export interface CitadelRoundResult {
  /** A key was added (one per finished round, at most CITADEL.maxKeys). */
  key: boolean;
  /** Stations that opened now, in order. */
  opened: CitadelStation[];
}

/**
 * After the summary of a finished word-island mining round (any score): open the stations whose boss was beaten
 * or whose fast lane is met, then give one key (up to 3). The stations come first, so the round that opens the
 * citadel already pays its first key. A built-in word is the only thing a fast lane counts (core/citadel.ts).
 * No keys on the math island, and none before the citadel exists (the core decides both).
 */
export function afterWordRound(ctx: AppCtx): CitadelRoundResult {
  const out: CitadelRoundResult = { key: false, opened: [] };
  let earned: AchievementId[] = [];
  ctx.store.update((s) => {
    out.opened = openStations(s, ctx.content.all());
    out.key = grantCitadelKey(s);
    earned = checkAchievements(s, ctx.now());
  });
  toastAchievements(ctx, earned);
  return out;
}

/** Say what `afterWordRound` did: a toast and a sound for each opened station and for the key. */
export function announceCitadel(ctx: AppCtx, r: CitadelRoundResult): void {
  for (const station of r.opened) {
    ctx.audio.sfx('unlock');
    ctx.toast(MATH_FLOWS.citadel.stationOpened(CITADEL_COMMON.stations[station]));
  }
  if (r.key) {
    ctx.audio.sfx('key');
    ctx.toast(MATH_FLOWS.citadel.keyEarned);
  }
}

// ───────────── special events (ADR-0042) ─────────────

/**
 * After the summary of a mining round: if today's daily event is ready (first full round of the day,
 * no night, hearts left), offer it and say so. Returns true if an event was just offered.
 */
export function offerDailyEventNow(ctx: AppCtx): boolean {
  if (!dailyEventReady(ctx.store.get(), ctx.content.all(), ctx.now(), NO_PUZZLE)) return false;
  let offered = false;
  ctx.store.update((s) => { offered = offerDailyEvent(s, ctx.content.all(), ctx.now(), ctx.rng, NO_PUZZLE) !== null; });
  if (!offered) return false;
  ctx.audio.sfx('unlock');
  ctx.toast(G.events.appeared);
  return true;
}

/** Right after `winBoss`, inside the same store update: the boss drops a treasure map that never expires. */
/** Grants the boss treasure map; false when none was granted (two maps already waiting). */
export function dropBossMap(ctx: AppCtx, state: SaveState): boolean {
  return grantBossMap(state, ctx.now(), ctx.rng) != null;
}

// ───────────── walking, drops and ore spots (ADR-0043) ─────────────

/** Push the saved ground drops and glowing ores into the 3D world. */
export function syncExploreWorld(ctx: AppCtx): void {
  const ex = exploreOf(ctx.store.get());
  ctx.world.setDrops(ex.drops);
  ctx.world.setOres(ex.ores);
}

/** On world mount: forget ores whose block is gone and lift drops that ended up inside blocks. */
export function pruneExploreNow(ctx: AppCtx): void {
  ctx.store.update((s) => { pruneExplore(s, (x, y, z) => ctx.world.getBlock(x, y, z)); });
}

/**
 * Maybe a glowing ore appears (after a completed round, or the first visit of a new day).
 * The ore is a real block on top of the island: this sets it, shows it and tells the child.
 */
export function spawnOreNow(ctx: AppCtx, trigger: 'round' | 'daily'): boolean {
  const candidates = ctx.world.oreCandidates();
  const me = ctx.world.avatarPos();
  let spawned: ReturnType<typeof maybeSpawnOre> = null;
  ctx.store.update((s) => { spawned = maybeSpawnOre(s, candidates, ctx.rng, ctx.now(), trigger, { x: me.x, z: me.z }); });
  const ore = spawned as ReturnType<typeof maybeSpawnOre>;
  if (!ore) return false;
  ctx.world.setBlock(ore.x, ore.y, ore.z, ore.block);
  syncExploreWorld(ctx);
  ctx.audio.sfx('unlock');
  ctx.toast(G.ore.appeared);
  return true;
}
