/**
 * A math round (screens-dev U7; gameplay §2): 4 level slots + 1 fact (the valley: 3 + 2), each one a generated
 * exercise in the math overlay. A right answer cracks a block and drops material (core mathDrop); a miss goes to
 * tonight's creatures. Same rhythm, pips, combo, perfect round and summary as the word island's ⛏ round.
 */
import { applyDrops, perfectRoundBonus, XP } from '../../core/economy';
import type { Drop } from '../../core/economy';
import { countMiningRound } from '../../core/explore';
import { onMathRoundDone } from '../../core/fact-table';
import { mustRest } from '../../core/hearts';
import { mathDrop, mathXp } from '../../core/math-economy';
import { mathBossProgress } from '../../core/math-progression';
import { buildMathRound, downgradeAfterMiss, planMathRound } from '../../core/math-round';
import { isPerfectRound } from '../../core/progression';
import type { MathExerciseRef, MathExerciseSpec, TowerSpec } from '../../core/types';
import { ROUND_SIZE } from '../../core/types';
import { BOSS_FEMININE, BOSS_NAMES, G, itemName } from '../../i18n/he-game';
import { MATH_FLOWS } from '../../i18n/math/flows';
import { stoneButton } from '../components/button';
import { crackingBlock } from '../components/crack';
import { showDialog } from '../components/dialog';
import { dropRow } from '../components/drops';
import type { DropEntry } from '../components/drops';
import { itemIcon } from '../components/icons';
import { holdToasts, releaseToasts } from '../components/toast';
import { xpLine } from '../components/xp-line';
import { burstFrom, burstParticles, floatWord, PARTICLE_PALETTES } from '../components/feedback';
import { h, prefersReducedMotion, pulse, sleep } from '../dom';
import { awardAchievements, currentBossKind, gainXp, spawnOreNow } from '../flow';
import { blockForDrop, mergeDrops, xpInfo } from '../format';
import { beginMathRound, playMathItem, roundPips, tableRoundNote, tableSummaryLine } from '../math-flow';
import * as towerGame from './math/tower';
import { defineScreen } from '../screen-kit';
import type { ScreenEnv } from '../screen-kit';

/** How many right answers in a row before the combo counter shows up (as on the word island). */
const COMBO_FROM = 2;

function comboChip(streak: number): HTMLElement {
  return h('div', { class: ['combo-chip', streak >= 4 && 'combo-hot'], testid: 'combo-chip', 'data-streak': String(streak) }, G.mining.combo(streak));
}

/** Sound and particle strength grow with the streak. */
function comboJuice(env: ScreenEnv, host: HTMLElement, from: Element, streak: number): void {
  env.ctx.audio.sfx(streak >= 4 ? 'level-up' : streak === 3 ? 'unlock' : 'pickup');
  const gold = PARTICLE_PALETTES.gold;
  void burstFrom(host, from, { count: 10 + streak * 8, palette: streak >= 4 ? [...gold, '#ff7a64', '#7fe05a'] : gold, spread: 90 + streak * 25 });
}

/** The tower game draws the round's skyline; it is optional so this screen never depends on the game's file shape. */
type SkylineFn = (specs: TowerSpec[]) => HTMLElement;
const skylineOf = (): SkylineFn | null => {
  const f = (towerGame as unknown as { towerSkyline?: SkylineFn }).towerSkyline;
  return typeof f === 'function' ? f : null;
};

/** After 3 or more right towers the round summary shows them side by side. */
export const SKYLINE_FROM = 3;

/**
 * The whole round holds the toasts back: a level-up or an achievement must never sit on top of the show. The
 * level-up is told by the summary's own line, so its toast is dropped; the rest show once the summary has closed.
 */
async function runRound(env: ScreenEnv): Promise<void> {
  const { ctx } = env;
  const xpStart = ctx.store.get().xp;
  holdToasts();
  try {
    await playRound(env, xpStart);
  } finally {
    const from = xpInfo(xpStart).level;
    const to = xpInfo(ctx.store.get().xp).level;
    const told = new Set<string>();
    for (let l = from + 1; l <= to; l += 1) told.add(G.levelUp(l));
    // the summary's table line says the new stones and the upgrades itself: their toasts would only repeat it
    for (const text of tableRoundNote().toasts) told.add(text);
    releaseToasts({ drop: (text) => told.has(text) });
  }
}

async function playRound(env: ScreenEnv, xpStart: number): Promise<void> {
  const { ctx, el } = env;
  if (mustRest(ctx.store.get())) {
    void ctx.router.go('recovery');
    return;
  }
  beginMathRound();
  const cat = ctx.math.catalog();
  const state = ctx.store.get();
  const slots = buildMathRound(state, cat, ctx.rng, ctx.now());
  let refs: MathExerciseRef[] = planMathRound(state, cat, slots, ctx.rng);

  const stage = h('div', { class: 'mining-stage' });
  const tracker = h('div', { class: 'mining-tracker' });
  el.append(tracker, stage);

  if (refs.length === 0) {
    stage.appendChild(h('div', { class: 'panel' }, h('p', null, G.mining.noItems),
      stoneButton({ label: G.common.toWorld, testid: 'mining-done', onClick: () => { void ctx.router.go('world'); } })));
    return;
  }

  const total = refs.length;
  const results: boolean[] = [];
  const allDrops: Drop[] = [];
  const towers: TowerSpec[] = [];
  let xpGained = 0;
  let streak = 0;
  for (let i = 0; i < total; i += 1) {
    if (!env.alive()) return;
    tracker.replaceChildren(roundPips(total, results, i));
    const ref = refs[i]!;
    const r = await playMathItem(ctx, el, ref, { context: 'mining', progress: { index: i, total } });
    if (!env.alive()) return;
    results.push(r.outcome.correct);
    streak = r.outcome.correct ? streak + 1 : 0;
    // the gentle second chance: later copies of a missed level item drop to the guided step
    if (!r.outcome.correct) refs = downgradeAfterMiss(refs, i);
    const combo = streak >= COMBO_FROM ? comboChip(streak) : null;
    tracker.replaceChildren(roundPips(total, results, i + 1), ...(combo ? [combo] : []));
    if (r.outcome.correct) {
      const item = ctx.math.get(ref.itemId)!;
      const spec: MathExerciseSpec = r.outcome.spec;
      if (spec.game === 'tower') towers.push(spec);
      xpGained += mathXp(item);
      const drops = mathDrop(item, r.progressBefore, spec, ctx.store.get(), ctx.rng);
      ctx.store.update((s) => applyDrops(s, drops));
      allDrops.push(...drops);
      // the block cracks and breaks, then its drop pops out
      const merged = mergeDrops(drops);
      const block = crackingBlock(ctx, blockForDrop(merged[0]?.id ?? 'stone'));
      stage.replaceChildren(block.el);
      await block.play(stage);
      if (!env.alive()) return;
      ctx.audio.sfx('pickup');
      const row = dropRow(merged);
      stage.replaceChildren(row);
      if (combo) {
        pulse(combo, 'combo-pop', 600);
        comboJuice(env, stage, combo, streak);
      }
      awardAchievements(ctx);
      await sleep(850);
      row.remove();
    }
    if (r.mustRest) {
      void ctx.router.go('recovery', { itemId: ref.itemId });
      return;
    }
  }
  // the round is over: the pips and the combo chip go, so the level-up / achievement toasts have the top strip to themselves
  tracker.replaceChildren();
  await finishRound(env, results, allDrops, xpGained, towers, xpStart);
}

/** The perfect round's gift: one star tile of its own, labelled, with the items inside (never a second row of drops). */
function bonusTile(items: readonly DropEntry[]): HTMLElement {
  return h('div', { class: 'bonus-tile', testid: 'drop-bonus', role: 'group', 'aria-label': MATH_FLOWS.mining.bonusAria },
    h('span', { class: 'bonus-star', 'aria-hidden': 'true' }, '⭐'),
    h('span', { class: 'bonus-label' }, MATH_FLOWS.mining.bonus),
    h('span', { class: 'bonus-items' }, items.map((d) =>
      h('span', { class: 'bonus-item', testid: `bonus-${d.id}`, 'aria-label': `${d.count} ${itemName(d.id as Parameters<typeof itemName>[0])}` },
        itemIcon(d.id as Parameters<typeof itemIcon>[0]), h('span', { class: 'drop-count' }, `+${d.count}`)))),
  );
}

/** Boss progress on the one scale used everywhere: learned levels / levels needed. */
function bossBar(env: ScreenEnv): HTMLElement | null {
  const { ctx } = env;
  const state = ctx.store.get();
  if (state.biomes.bossesBeaten.includes(state.biomes.current)) return null;
  const bp = mathBossProgress(state, ctx.math.catalog());
  if (bp.needed === 0) return null;
  const kind = currentBossKind(ctx);
  const awake = bp.missing === 0;
  const label = awake ? MATH_FLOWS.mining.bossAwake : MATH_FLOWS.mining.bossToWake(bp.missing, BOSS_NAMES[kind], BOSS_FEMININE.has(kind));
  const pct = Math.round(Math.min(1, bp.ready / bp.needed) * 100);
  return h('div', { class: ['boss-meter', awake && 'boss-meter-awake'], testid: 'boss-meter', 'data-missing': String(bp.missing) },
    h('div', { class: 'boss-meter-label', testid: 'boss-meter-label' }, label),
    h('div', { class: 'boss-meter-bar', role: 'progressbar', 'aria-valuenow': String(pct), 'aria-label': MATH_FLOWS.mining.bossBarAria(Math.min(bp.ready, bp.needed), bp.needed) },
      h('i', { style: { width: `${pct}%` } })),
  );
}

/** A perfect round: golden flash, a big word, fireworks from several corners, a rising fanfare. */
async function perfectCelebration(env: ScreenEnv): Promise<void> {
  const { ctx, el } = env;
  const host = h('div', { class: 'perfect-burst', testid: 'perfect-burst', 'aria-hidden': 'true' });
  el.appendChild(host);
  ctx.audio.sfx('level-up');
  floatWord(host, G.mining.perfectBurst, 'float-perfect');
  if (!prefersReducedMotion()) {
    const rect = host.getBoundingClientRect();
    const palette = [...PARTICLE_PALETTES.gold, '#7fe05a', '#6ab4f0', '#ff7a64'];
    const spots: [number, number][] = [[0.5, 0.35], [0.22, 0.5], [0.78, 0.5], [0.35, 0.28], [0.65, 0.28]];
    for (const [fx, fy] of spots) {
      void burstParticles(host, rect.width * fx, rect.height * fy, { count: 26, palette, spread: 200 });
      await sleep(170);
    }
  }
  await sleep(500);
  host.remove();
}

async function finishRound(env: ScreenEnv, results: boolean[], allDrops: Drop[], xpGained: number, towers: TowerSpec[], xpStart: number): Promise<void> {
  const { ctx, el } = env;
  const perfect = isPerfectRound(results) && results.length >= ROUND_SIZE;
  let bonus: Drop[] = [];
  if (perfect) {
    bonus = perfectRoundBonus(allDrops, ctx.store.get());
    ctx.store.update((s) => applyDrops(s, bonus));
    gainXp(ctx, XP.perfectRound);
    awardAchievements(ctx, { perfectRound: true });
    ctx.audio.sfx('victory');
  } else {
    awardAchievements(ctx);
  }
  if (!env.alive()) return;
  if (perfect) await perfectCelebration(env);
  if (!env.alive()) return;
  const correct = results.filter(Boolean).length;
  const merged = mergeDrops(allDrops);
  const skyline = towers.length >= SKYLINE_FROM ? skylineOf() : null;
  // the level badge and the bar fill while the child watches; a level-up pops inside the summary
  const xp = xpLine({ before: xpStart, after: ctx.store.get().xp, sfx: (n) => ctx.audio.sfx(n), reduced: prefersReducedMotion() });
  const body = h('div', { class: 'summary' },
    h('div', { class: 'summary-score', testid: 'mining-score' }, G.mining.correctCount(correct, results.length)),
    perfect ? h('div', { class: 'chip chip-good' }, `${G.mining.perfectTitle} ${G.mining.perfectBody}`) : null,
    merged.length > 0
      ? h('div', null, h('div', { class: 'feedback-label' }, G.mining.drops), dropRow(merged))
      : h('p', null, G.mining.noDrops),
    bonus.length > 0 ? bonusTile(mergeDrops(bonus)) : null,
    tableSummaryLine(tableRoundNote()),
    skyline ? h('div', { class: 'summary-skyline', testid: 'round-skyline' }, h('div', { class: 'feedback-label' }, MATH_FLOWS.mining.skyline), skyline(towers)) : null,
    h('div', { class: 'chip' }, G.mining.xp(xpGained + (perfect ? XP.perfectRound : 0))),
    xp.el,
    bossBar(env),
  );
  const shown = showDialog(el, {
    title: perfect ? G.mining.perfectTitle : G.mining.summaryTitle,
    body,
    cls: perfect ? 'dialog-math dialog-gold' : 'dialog-math',
    testid: 'mining-summary',
    buttons: [
      { id: 'again', label: G.mining.again, variant: 'green', testid: 'mining-again' },
      { id: 'done', label: G.common.toWorld, variant: 'stone', testid: 'mining-done' },
    ],
  });
  void xp.play();
  const choice = await shown;
  if (!env.alive()) return;
  // a completed round may make a glowing rock appear on the island (a minecart ride); it is told after the summary.
  // The math island has no daily events in phase 1, so nothing is offered here.
  // a finished round also ends the wait of a table row that failed twice (fact-table onMathRoundDone)
  ctx.store.update((s) => { countMiningRound(s); onMathRoundDone(s); });
  spawnOreNow(ctx, 'round');
  void ctx.router.go(choice === 'again' ? 'math-mining' : 'world');
}

export const mathMiningScreen = defineScreen({
  name: 'math-mining',
  fullscreen: false,
  build(env) {
    void runRound(env).catch((e: unknown) => {
      console.error(e);
      env.ctx.toast(G.error);
      void env.ctx.router.go('world');
    });
  },
});
