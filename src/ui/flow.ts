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
  AchievementId, BiomeId, ContentItem, ExerciseContext, ExerciseOutcome, ExerciseSpec, ExerciseType,
  ItemProgress, SaveState,
} from '../core/types';
import { MAX_HEARTS } from '../core/types';
import { addXp } from '../core/economy';
import { exerciseTypeFor, newProgress, recoveryType } from '../core/mastery';
import { generateExercise } from '../core/exercises/generate';
import { gainHeart, loseHeart, mustRest } from '../core/hearts';
import { checkAchievements, recordExercise } from '../core/progression';
import type { AchievementHints } from '../core/progression';
import { heartsAtStake } from '../core/hearts';
import { NO_PUZZLE } from '../content/puzzle-exclusions';
import { exploreOf, maybeSpawnOre, pruneExplore } from '../core/explore';
import { dailyEventReady, grantBossMap, offerDailyEvent } from '../core/events';
import { pruneNight, shouldStartNight, startNight } from '../core/scheduler';
import { ACHIEVEMENTS, G } from '../i18n/he-game';
import { itemIdOfMob, mobIdFor, mobKindFor, xpInfo } from './format';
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

export function makeSpec(ctx: AppCtx, item: ContentItem, type?: ExerciseType): ExerciseSpec {
  const t = type ?? exerciseTypeFor(item, ctx.store.get().progress[item.id]);
  return generateExercise(item, t, { rng: ctx.rng, pool: ctx.content.all(), tts: ctx.tts.available() });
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
 * Record an outcome: stats, mastery, spaced repetition, +2 XP, the day streak
 * (core `recordExercise`), then achievements.
 */
export function settleOutcome(ctx: AppCtx, outcome: ExerciseOutcome, context: ExerciseContext): void {
  let earned: AchievementId[] = [];
  const before = ctx.store.get().xp;
  const heartsBefore = ctx.store.get().hearts;
  ctx.store.update((s) => {
    recordExercise(s, outcome, ctx.now(), { context });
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
  const outcome = await ctx.runExercise(spec, {
    context: opts.context,
    progress: opts.progress,
    heartsAtStake: heartsAtStake(opts.context),
  });
  settleOutcome(ctx, outcome, opts.context);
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
  return ctx.store.get().night.mobs.map((itemId) => ({
    id: mobIdFor(itemId),
    itemId,
    kind: mobKindFor(itemId),
  }));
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
  const pool = ctx.content.all();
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
  if (!shouldStartNight(s, ctx.now(), sessionStart, ctx.content.all())) {
    syncNightWorld(ctx, false);
    return false;
  }
  ctx.store.update((st) => { startNight(st, ctx.content.all(), ctx.now()); });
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

export const BOSS_BY_BIOME: Record<BiomeId, BossKind> = {
  meadow: 'treant',
  forest: 'stone-giant',
  desert: 'sand-worm',
  mountains: 'yeti',
  caves: 'cave-dragon',
  fire: 'fire-king',
};

export function currentBossKind(ctx: AppCtx): BossKind {
  return BOSS_BY_BIOME[ctx.store.get().biomes.current];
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
