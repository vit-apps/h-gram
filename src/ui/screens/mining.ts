/** Mining round: about 5 exercises, each correct answer drops material (plan: Game rules). */
import { applyDrops, perfectRoundBonus, rollDrop, XP } from '../../core/economy';
import type { Drop } from '../../core/economy';
import { countMiningRound, exploreOf, finishOreRound, ORE, oreRoundLoot } from '../../core/explore';
import type { OreSpot } from '../../core/explore';
import { mustRest } from '../../core/hearts';
import { isPerfectRound } from '../../core/progression';
import { planRound } from '../../core/round-plan';
import { bossProgress } from '../../core/progression';
import { buildRound } from '../../core/scheduler';
import type { ContentItem, ExerciseType } from '../../core/types';
import { BOSS_FEMININE, BOSS_NAMES, G } from '../../i18n/he-game';
import { stoneButton } from '../components/button';
import { crackingBlock } from '../components/crack';
import { dropRow } from '../components/drops';
import { showDialog } from '../components/dialog';
import { burstFrom, burstParticles, floatWord, PARTICLE_PALETTES } from '../components/feedback';
import { h, prefersReducedMotion, pulse, sleep } from '../dom';
import {
  afterWordRound, announceCitadel, awardAchievements, beginRound, currentBossKind, gainXp, offerDailyEventNow, playItem, spawnOreNow,
  syncExploreWorld,
} from '../flow';
import { blockForDrop, mergeDrops } from '../format';
import { defineScreen } from '../screen-kit';
import type { ScreenEnv } from '../screen-kit';

function pips(total: number, results: readonly boolean[], now: number): HTMLElement {
  return h('div', { class: 'round-pips', testid: 'round-pips', 'aria-label': G.mining.round(Math.min(now + 1, total), total) },
    Array.from({ length: total }, (_, i) =>
      h('i', { class: ['rpip', results[i] === true && 'rpip-ok', results[i] === false && 'rpip-miss', i === now && 'rpip-now'] }),
    ),
  );
}

/** How many right answers in a row before the combo counter shows up. */
const COMBO_FROM = 2;

/** Sound and particle strength grow with the streak. */
function comboJuice(env: ScreenEnv, host: HTMLElement, from: Element, streak: number): void {
  const { ctx } = env;
  ctx.audio.sfx(streak >= 4 ? 'level-up' : streak === 3 ? 'unlock' : 'pickup');
  const gold = PARTICLE_PALETTES.gold;
  void burstFrom(host, from, { count: 10 + streak * 8, palette: streak >= 4 ? [...gold, '#ff7a64', '#7fe05a'] : gold, spread: 90 + streak * 25 });
}

function comboChip(streak: number): HTMLElement {
  return h('div', { class: ['combo-chip', streak >= 4 && 'combo-hot'], testid: 'combo-chip', 'data-streak': String(streak) }, G.mining.combo(streak));
}

async function runRound(env: ScreenEnv): Promise<void> {
  const { ctx, el } = env;
  if (mustRest(ctx.store.get())) {
    void ctx.router.go('recovery');
    return;
  }
  // a glowing ore (ADR-0043): the same round, but 3 words and the loot lies on the island afterwards
  const oreId = env.params.ore !== undefined ? Number(env.params.ore) : null;
  const ore: OreSpot | null = oreId === null ? null : exploreOf(ctx.store.get()).ores.find((o) => o.id === oreId) ?? null;
  if (oreId !== null && !ore) {
    void ctx.router.go('world');
    return;
  }
  beginRound();
  const state = ctx.store.get();
  const content = ctx.content.all();
  // varied exercise types for the round (no run of 4-5 identical exercises)
  const ids = buildRound(state, content, ctx.rng, ctx.now(), ore ? { size: ORE.roundSize } : {});
  const plan = planRound(state, content, ids, ctx.rng)
    .map((step) => ({ item: ctx.content.get(step.itemId), type: step.type }))
    .filter((p): p is { item: ContentItem; type: ExerciseType } => !!p.item);

  const stage = h('div', { class: 'mining-stage' });
  const tracker = h('div', { class: 'mining-tracker' });
  const title = ore ? h('div', { class: 'ore-title pixel', testid: 'ore-title' }, G.ore.roundTitle) : null;
  /** The tracker always shows the ore title (if any) above the pips and the combo chip. */
  const track = (...rest: (HTMLElement | null)[]): void => { tracker.replaceChildren(...[title, ...rest].filter((n): n is HTMLElement => !!n)); };
  el.append(tracker, stage);

  if (plan.length === 0) {
    stage.appendChild(h('div', { class: 'panel' }, h('p', null, G.mining.noItems),
      stoneButton({ label: G.common.toWorld, testid: 'mining-done', onClick: () => { void ctx.router.go('world'); } })));
    return;
  }

  const total = plan.length;
  const results: boolean[] = [];
  const allDrops: Drop[] = [];
  let streak = 0;
  for (let i = 0; i < total; i += 1) {
    if (!env.alive()) return;
    track(pips(total, results, i));
    const { item, type } = plan[i]!;
    const r = await playItem(ctx, el, item, { context: 'mining', type, progress: { index: i, total } });
    if (!env.alive()) return;
    results.push(r.outcome.correct);
    streak = r.outcome.correct ? streak + 1 : 0;
    const pipsEl = pips(total, results, i + 1);
    const combo = streak >= COMBO_FROM ? comboChip(streak) : null;
    track(pipsEl, combo);
    if (r.outcome.correct && ore) {
      // the glowing rock cracks; the loot comes all at once at the end and lies on the island
      const block = crackingBlock(ctx, ore.block);
      stage.replaceChildren(block.el);
      await block.play(stage);
      if (!env.alive()) return;
      ctx.audio.sfx('pickup');
      stage.replaceChildren();
      if (combo) pulse(combo, 'combo-pop', 600);
      awardAchievements(ctx);
    } else if (r.outcome.correct) {
      const drops = rollDrop(item, r.progressBefore, ctx.store.get(), ctx.rng);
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
      void ctx.router.go('recovery', { itemId: item.id });
      return;
    }
  }
  if (ore) await finishOreRoundScreen(env, ore, results);
  else await finishRound(env, results, allDrops);
}

/** Boss progress on the one scale used everywhere: learned words / words needed. */
function bossBar(env: ScreenEnv): HTMLElement | null {
  const { ctx } = env;
  const state = ctx.store.get();
  if (state.biomes.bossesBeaten.includes(state.biomes.current)) return null;
  const bp = bossProgress(state, ctx.content.all(), ctx.content.biomes());
  if (bp.needed === 0) return null;
  const kind = currentBossKind(ctx);
  const awake = bp.missing === 0;
  const label = awake ? G.mining.bossAwake : G.boss.wordsToWake(bp.missing, BOSS_NAMES[kind], BOSS_FEMININE.has(kind));
  const pct = Math.round(Math.min(1, bp.ready / bp.needed) * 100);
  return h('div', { class: ['boss-meter', awake && 'boss-meter-awake'], testid: 'boss-meter', 'data-missing': String(bp.missing) },
    h('div', { class: 'boss-meter-label', testid: 'boss-meter-label' }, label),
    h('div', { class: 'boss-meter-bar', role: 'progressbar', 'aria-valuenow': String(pct), 'aria-label': G.mining.bossBarAria(Math.min(bp.ready, bp.needed), bp.needed) },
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

async function finishRound(env: ScreenEnv, results: boolean[], allDrops: Drop[]): Promise<void> {
  const { ctx, el } = env;
  const perfect = isPerfectRound(results) && results.length >= 5;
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
  const body = h('div', { class: 'summary' },
    h('div', { class: 'summary-score', testid: 'mining-score' }, G.mining.correctCount(correct, results.length)),
    perfect ? h('div', { class: 'chip chip-good' }, `${G.mining.perfectTitle} ${G.mining.perfectBody}`) : null,
    merged.length > 0
      ? h('div', null, h('div', { class: 'feedback-label' }, G.mining.drops), dropRow(merged))
      : h('p', null, G.mining.noDrops),
    bonus.length > 0 ? dropRow(mergeDrops(bonus)) : null,
    h('div', { class: 'chip' }, G.mining.xp(correct * XP.correct + (perfect ? XP.perfectRound : 0))),
    bossBar(env),
  );
  const choice = await showDialog(el, {
    title: perfect ? G.mining.perfectTitle : G.mining.summaryTitle,
    body,
    cls: perfect ? 'dialog-gold' : undefined,
    testid: 'mining-summary',
    buttons: [
      { id: 'again', label: G.mining.again, variant: 'green', testid: 'mining-again' },
      { id: 'done', label: G.common.toWorld, variant: 'stone', testid: 'mining-done' },
    ],
  });
  if (!env.alive()) return;
  // a finished round may open a citadel station and always pays one key (up to 3): told after the summary
  announceCitadel(ctx, afterWordRound(ctx));
  // the first full round of the day opens the daily event: a gift after the summary, never in the middle of a round
  offerDailyEventNow(ctx);
  // a completed round may make a glowing rock appear on the island (ADR-0043); it is told after the summary
  ctx.store.update((s) => { countMiningRound(s); });
  spawnOreNow(ctx, 'round');
  void ctx.router.go(choice === 'again' ? 'mining' : 'world');
}

/** End of a glowing-ore round: the loot spills as ground drops at the ore; with 0 right the ore waits. */
async function finishOreRoundScreen(env: ScreenEnv, ore: OreSpot, results: boolean[]): Promise<void> {
  const { ctx, el } = env;
  const correct = results.filter(Boolean).length;
  const loot = oreRoundLoot(ore, correct, ctx.store.get(), ctx.rng);
  ctx.store.update((s) => { finishOreRound(s, ore.id, correct, loot, (x, y, z) => ctx.world.getBlock(x, y, z)); });
  if (correct >= 1) {
    // the rock is mined out: the block leaves the island, a puff of dust, the loot pops where it stood
    ctx.world.setBlock(ore.x, ore.y, ore.z, null);
    ctx.world.burst(ore.x, ore.y, ore.z, ore.block);
  }
  syncExploreWorld(ctx);
  const perfect = isPerfectRound(results) && results.length >= ORE.roundSize;
  awardAchievements(ctx);
  if (perfect) ctx.audio.sfx('victory');
  if (!env.alive()) return;
  const merged = mergeDrops(loot);
  const body = h('div', { class: 'summary' },
    h('div', { class: 'summary-score', testid: 'mining-score' }, G.mining.correctCount(correct, results.length)),
    merged.length > 0 ? h('div', null, h('div', { class: 'feedback-label' }, G.mining.drops), dropRow(merged)) : null,
    h('p', { testid: 'ore-result' }, correct >= 1 ? G.ore.lootOnGround : G.ore.stillHere),
    h('div', { class: 'chip' }, G.mining.xp(correct * XP.correct)),
  );
  const choice = await showDialog(el, {
    title: perfect ? G.mining.perfectTitle : G.mining.summaryTitle,
    body,
    cls: perfect ? 'dialog-gold' : undefined,
    testid: 'mining-summary',
    buttons: [
      ...(correct === 0 ? [{ id: 'again', label: G.mining.again, variant: 'green' as const, testid: 'mining-again' }] : []),
      { id: 'done', label: G.common.toWorld, variant: 'stone' as const, testid: 'mining-done' },
    ],
  });
  if (!env.alive()) return;
  void ctx.router.go(choice === 'again' ? 'mining' : 'world', choice === 'again' ? { ore: String(ore.id) } : undefined);
}

export const miningScreen = defineScreen({
  name: 'mining',
  fullscreen: false,
  build(env) {
    void runRound(env).catch((e: unknown) => {
      console.error(e);
      env.ctx.toast(G.error);
      void env.ctx.router.go('world');
    });
  },
});

