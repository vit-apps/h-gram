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
  AchievementId, ExerciseContext, ExerciseSpec, FactItemId, ItemProgress, ItemRef, MathBiomeId, MathCatalog, MathExerciseRef,
  MathExerciseSpec, MathFactItem, MathItemId, MathLevelItemId, MathOutcome, MathSkill, Rng, SaveState, TableSpec,
} from '../core/types';
import { cellFact, settleRowChallenge, settleWindowChallenge, syncBestTiers } from '../core/fact-table';
import { settleJump } from '../core/math-gates';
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

/**
 * Current island: word content (plus the citadel's items) or math catalog items. This is the pool of
 * startNight / shouldStartNight / dueItems: a citadel word the child practised and missed is a creature on the
 * word island (Review Focus 4). The citadel items are in no round, boss, event or quest pool: those read
 * `content.all()` / `byBiome()`, which never hold them.
 */
export function islandPool(ctx: AppCtx): ItemRef[] {
  return ctx.store.get().currentIsland === 'math' ? mathItems(ctx) : uniqueById([...ctx.content.all(), ...citadelItems(ctx)]);
}

/** The math catalog's items (empty when a bare test fake has no math registry: older word-only fakes). */
function mathItems(ctx: AppCtx): ItemRef[] {
  return [...((ctx.math as AppCtx['math'] | undefined)?.catalog().items ?? [])];
}

/** The citadel's advanced items (empty for a word-only fake without `citadel()`). */
function citadelItems(ctx: AppCtx): ItemRef[] {
  return [...((ctx.content as Partial<AppCtx['content']>).citadel?.().items ?? [])];
}

function uniqueById(items: ItemRef[]): ItemRef[] {
  const seen = new Set<string>();
  return items.filter((i) => !seen.has(i.id) && !!seen.add(i.id));
}

/**
 * Union of both islands and the citadel, for every prune (pruneNight / pruneNightNow): Review Focus #2 and #4.
 * Without the citadel items a citadel miss in `pendingMisses` would be pruned the next time the world mounts.
 */
export function knownPool(ctx: AppCtx): ItemRef[] {
  return uniqueById([...ctx.content.all(), ...citadelItems(ctx), ...mathItems(ctx)]);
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

const SKILL_SIGN: Record<MathSkill, string> = {
  add: '+', sub: '−', mul: '×', cmp: '<', fadd: '½',
  fsub: '½', fmix: '½', round: '≈', rect: '▭', poly: '⬠', ops: '()', word: '?',
};

/** The small badge over a math creature: '7×8' for a fact, the skill's sign for a level; undefined for words. */
export function mobBadge(itemId: string): string | undefined {
  const fact = /^f-(\d+)x(\d+)$/.exec(itemId);
  if (fact) return `${fact[1]}×${fact[2]}`;
  const level = /^m-(add|sub|mul|cmp|fadd|fsub|fmix|round|rect|poly|ops|word)\./.exec(itemId);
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

// ───────────── the multiplication table ─────────────

/** At most this many new stones are named in a toast; more are told as a count (the first sync of a migrated save). */
const MAX_NAMED_STONES = 3;
const LRI = '\u2066';
const PDI = '\u2069';

/** "6 × 7 = 42" for a fact id ('f-6x7'); '' for anything else. Shown in a dir="ltr" box, or isolated in a toast. */
export function factLabel(id: string): string {
  const m = /^f-(\d+)x(\d+)$/.exec(id);
  return m ? `${m[1]} × ${m[2]} = ${Number(m[1]) * Number(m[2])}` : '';
}

/** What happened to the table since the round began (read by the summary of a math round). */
export interface TableRoundNote {
  /** Facts that became stones. */
  stones: FactItemId[];
  /** Stones that went up to iron or gold. */
  upgraded: number;
  /** Facts answered right for the first time (a shard of light). */
  shards: number;
  /** The toasts already shown (or held) for them: the summary says them itself, so a round drops them. */
  toasts: string[];
}

const freshNote = (): TableRoundNote => ({ stones: [], upgraded: 0, shards: 0, toasts: [] });
let tableNote: TableRoundNote = freshNote();

/** A copy of the table's changes since `beginMathRound`. */
export function tableRoundNote(): TableRoundNote {
  return { ...tableNote, stones: [...tableNote.stones], toasts: [...tableNote.toasts] };
}

interface TableLift { newStone: FactItemId[]; upgraded: FactItemId[]; shards: number }

/** Inside a store update: lift every bestTier to the current tier (never lowers it). */
function liftTable(s: SaveState, cat: MathCatalog): Omit<TableLift, 'shards'> {
  return syncBestTiers(s, cat);
}

/** The facts' right-answer counts (a fact's first right answer is a shard of light). */
function factCorrects(s: SaveState): Map<string, number> {
  const m = new Map<string, number>();
  for (const [id, p] of Object.entries(s.progress)) if (id.startsWith('f-')) m.set(id, p.correct);
  return m;
}

/**
 * Inside a store update, around ONE change of progress: lift before it (so a fact that this very answer demotes keeps
 * the tier it had: a crack, never a loss) and after it. The two lifts are one result, each fact once. A shard is a
 * fact whose first right answer the change recorded, and that is not a stone yet.
 */
function withTableLift(s: SaveState, cat: MathCatalog, change: () => void): TableLift {
  const first = liftTable(s, cat);
  const corrects = factCorrects(s);
  change();
  const second = liftTable(s, cat);
  const uniq = (a: FactItemId[], b: FactItemId[]): FactItemId[] => [...new Set([...a, ...b])];
  const newStone = uniq(first.newStone, second.newStone);
  let shards = 0;
  for (const [id, n] of factCorrects(s)) {
    if (n > 0 && (corrects.get(id) ?? 0) === 0 && !newStone.includes(id as FactItemId)) shards += 1;
  }
  return { newStone, upgraded: uniq(first.upgraded, second.upgraded), shards };
}

/** Tell the child (a toast, a sound) and remember it for the round summary. */
function announceTable(ctx: AppCtx, lift: TableLift): void {
  tableNote.stones.push(...lift.newStone);
  tableNote.upgraded += lift.upgraded.length;
  tableNote.shards += lift.shards;
  const say = (text: string): void => {
    tableNote.toasts.push(text);
    ctx.toast(text);
  };
  if (lift.newStone.length > 0) {
    ctx.audio.sfx('block-land');
    if (lift.newStone.length <= MAX_NAMED_STONES) {
      for (const f of lift.newStone) say(MATH_FLOWS.table.newStone(`${LRI}${factLabel(f)}${PDI}`));
    } else {
      say(MATH_FLOWS.table.newStones(lift.newStone.length));
    }
  }
  if (lift.upgraded.length > 0) say(MATH_FLOWS.table.upgraded(lift.upgraded.length));
}

/** How many new stones the summary line names before "and N more". */
const SUMMARY_NAMED = 4;

/**
 * The table line of a math round's summary (gameplay §1.5): the new stones, the upgrades and the first shards.
 * Null when the round brought nothing. The expressions sit in dir="ltr" chips.
 */
export function tableSummaryLine(note: TableRoundNote): HTMLElement | null {
  if (note.stones.length === 0 && note.upgraded === 0 && note.shards === 0) return null;
  const named = note.stones.slice(0, SUMMARY_NAMED);
  const more = note.stones.length - named.length;
  const T = MATH_FLOWS.table;
  return h('div', { class: 'summary-table', testid: 'summary-table' },
    h('div', { class: 'feedback-label' }, T.summaryTitle),
    note.stones.length > 0
      ? h('div', { class: 'summary-table-row' },
        h('span', { class: 'chip chip-good', testid: 'summary-table-stones' }, T.summaryStones(note.stones.length)),
        ...named.map((f) => h('span', { class: 'chip table-chip', dir: 'ltr', testid: `summary-table-${f}` }, factLabel(f))),
        more > 0 ? h('span', { class: 'chip', testid: 'summary-table-more' }, T.summaryMore(more)) : null)
      : null,
    note.upgraded > 0 ? h('div', { class: 'chip', testid: 'summary-table-upgraded' }, T.summaryUpgraded(note.upgraded)) : null,
    note.shards > 0 ? h('div', { class: 'chip', testid: 'summary-table-shards' }, T.summaryShards(note.shards)) : null,
  );
}

// ───────────── playing one item ─────────────

/** The golden apple is offered at most once per round (the word flows keep their own flag in flow.ts). */
const mathRound = { appleOffered: false };

/** Call when a math round / boss fight / order / craft attempt begins (it resets the shield and the table note too). */
export function beginMathRound(): void {
  beginRound();
  mathRound.appleOffered = false;
  tableNote = freshNote();
}

/**
 * Record one math exercise: mastery, XP, stats, fuse adaptation, achievements, and the happy sounds. A fact that
 * became a stone (or went up a tier) lights the table: bestTier is lifted here after every settle, never lowered.
 */
export function settleMathOutcome(ctx: AppCtx, outcome: MathOutcome, context: ExerciseContext, timed: boolean): void {
  const earned = { ids: [] as AchievementId[] };
  const lift: { v: TableLift } = { v: { newStone: [], upgraded: [], shards: 0 } };
  const before = ctx.store.get().xp;
  const heartsBefore = ctx.store.get().hearts;
  ctx.store.update((s) => {
    lift.v = withTableLift(s, ctx.math.catalog(), () => {
      recordMathExercise(s, outcome, ctx.now(), { context });
      adaptTimer(s, outcome.spec, {
        correct: outcome.correct && !outcome.timedOut, timedOut: outcome.timedOut, timeMs: outcome.timeMs,
      }, { timed, context });
    });
    earned.ids = checkAchievements(s, ctx.now());
  });
  announceLevelUp(ctx, before);
  if (ctx.store.get().hearts > heartsBefore) {
    // a heart came back by practising: celebrate it (the next hearts row on screen pops)
    session.heartGainAt = Date.now();
    ctx.audio.sfx('heart-gain');
    ctx.toast(G.hud.heartRegen);
  }
  announceTable(ctx, lift.v);
  toastAchievements(ctx, earned.ids);
}

// ───────────── the table challenge: one practice per blank ─────────────

/** The result of one table challenge (a row to craft, or the final window). */
export interface TableChallengeResult {
  form: 'row' | 'window';
  /** The row being crafted (row form), else null. */
  row: number | null;
  passed: boolean;
  /** Row only: try again right now, or wait for the next finished mining round. */
  retry: 'now' | 'next-round' | null;
  reward: Partial<Record<'number-lamp' | 'emerald', number>>;
  /** The window's skin when it was just won. */
  skin: 'table-master' | null;
  right: number;
  total: number;
  /** Facts that became stones (the blanks may have lit some). */
  newStone: FactItemId[];
  upgraded: FactItemId[];
}

/** One boolean per blank: the part results when the host gave them, else the whole outcome; a timeout is all misses. */
function blankResults(spec: TableSpec, o: MathOutcome): boolean[] {
  return spec.blanks.map((_, i) => !o.timedOut && (o.partResults ? o.partResults[i] === true : o.correct));
}

/** Each blank's fact once (mirror twins are one fact); wrong if any of its blanks was wrong. */
function factResults(spec: TableSpec, results: readonly boolean[]): Map<FactItemId, boolean> {
  const byFact = new Map<FactItemId, boolean>();
  spec.blanks.forEach(([r, c], i) => {
    const f = cellFact(r, c);
    if (f) byFact.set(f, (byFact.get(f) ?? true) && results[i] === true);
  });
  return byFact;
}

/**
 * Inside a store update: every blank is a normal practice of its own fact (on-time box rules, XP, heart points,
 * a miss goes to tonight's creatures), so a row challenge is fair practice and not a way to farm boxes. The
 * exercise's own `itemId` is only the first blank's fact, so the outcome is split here, never recorded whole.
 */
function recordBlanks(s: SaveState, ctx: AppCtx, o: MathOutcome, context: ExerciseContext): boolean[] {
  const spec = o.spec as TableSpec;
  const results = blankResults(spec, o);
  const facts = factResults(spec, results);
  const share = Math.round(o.timeMs / Math.max(1, facts.size));
  for (const [fact, ok] of facts) {
    recordMathExercise(s, {
      ...o, spec: { ...spec, itemId: fact }, correct: ok, timedOut: false, timeMs: share,
      wrongEntries: ok ? 0 : 1, revealed: false,
    }, ctx.now(), { context });
  }
  return results;
}

function assertTable(o: MathOutcome): asserts o is MathOutcome & { spec: TableSpec } {
  if (o.spec.game !== 'table') throw new Error('settleTable: not a table exercise');
}

/**
 * Settle the blanks of a table challenge without deciding the row or the window (for a host that does that
 * itself). Records each blank as a practice of its fact, lifts bestTier, tells the new stones.
 */
export function settleTableBlanks(ctx: AppCtx, outcome: MathOutcome, context: ExerciseContext = 'crafting'): { newStone: FactItemId[]; upgraded: FactItemId[] } {
  assertTable(outcome);
  const earned = { ids: [] as AchievementId[] };
  const lift: { v: TableLift } = { v: { newStone: [], upgraded: [], shards: 0 } };
  const before = ctx.store.get().xp;
  ctx.store.update((s) => {
    lift.v = withTableLift(s, ctx.math.catalog(), () => { recordBlanks(s, ctx, outcome, context); });
    earned.ids = checkAchievements(s, ctx.now());
  });
  announceLevelUp(ctx, before);
  announceTable(ctx, lift.v);
  toastAchievements(ctx, earned.ids);
  return { newStone: lift.v.newStone, upgraded: lift.v.upgraded };
}

/**
 * Settle a whole table challenge: the blanks as practice, then the row (pass at 2 of 3, crafted) or the final
 * window (pass at 3 of 4, the wall) by the core rules, then the achievements. Hearts and the fuse are not
 * involved (the challenge is untimed and hearts are not at stake).
 */
export function settleTableChallenge(ctx: AppCtx, outcome: MathOutcome, context: ExerciseContext = 'crafting'): TableChallengeResult {
  assertTable(outcome);
  const spec = outcome.spec;
  const row = spec.form === 'row' ? (spec.rows[0] ?? null) : null;
  const earned = { ids: [] as AchievementId[] };
  const res: { v: TableChallengeResult } = {
    v: { form: spec.form, row, passed: false, retry: null, reward: {}, skin: null, right: 0, total: spec.blanks.length, newStone: [], upgraded: [] },
  };
  const lift: { v: TableLift } = { v: { newStone: [], upgraded: [], shards: 0 } };
  const before = ctx.store.get().xp;
  ctx.store.update((s) => {
    lift.v = withTableLift(s, ctx.math.catalog(), () => {
      const results = recordBlanks(s, ctx, outcome, context);
      res.v.right = results.filter(Boolean).length;
      if (spec.form === 'row' && row !== null) {
        const r = settleRowChallenge(s, row, results);
        res.v.passed = r.passed;
        res.v.retry = r.retry;
        res.v.reward = r.reward;
      } else {
        const r = settleWindowChallenge(s, results);
        res.v.passed = r.passed;
        res.v.skin = r.skin;
      }
    });
    earned.ids = checkAchievements(s, ctx.now());
  });
  announceLevelUp(ctx, before);
  announceTable(ctx, lift.v);
  toastAchievements(ctx, earned.ids);
  res.v.newStone = lift.v.newStone;
  res.v.upgraded = lift.v.upgraded;
  return res.v;
}

// ───────────── the jump challenge ─────────────

/**
 * The context of the jump's five exercises: hearts are not at stake and the normal fuse burns (both are what
 * `warmup` means), and a miss is recorded like any other (it comes back as a creature).
 */
export const JUMP_CONTEXT: ExerciseContext = 'warmup';

/**
 * Settle a jump after its five exercises were played and recorded one by one (playMathItem with JUMP_CONTEXT):
 * `results[i]` is for `refs[i]`. A pass (4 of 5) learns the levels and moves the island to the biome (core
 * settleJump); a fail changes nothing. Then the achievements.
 */
export function settleJumpRun(
  ctx: AppCtx, biome: MathBiomeId, refs: readonly MathExerciseRef[], results: readonly boolean[],
): { passed: boolean; learned: MathLevelItemId[] } {
  const out: { v: { passed: boolean; learned: MathLevelItemId[] } } = { v: { passed: false, learned: [] } };
  const earned = { ids: [] as AchievementId[] };
  ctx.store.update((s) => {
    out.v = settleJump(s, ctx.math.catalog(), biome, refs, results, ctx.now());
    earned.ids = checkAchievements(s, ctx.now());
  });
  toastAchievements(ctx, earned.ids);
  return out.v;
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
