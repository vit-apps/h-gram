/** Mining round: about 5 exercises, each correct answer drops material (plan: Game rules). */
import type { AppCtx } from '../../app/contracts';
import { applyDrops, perfectRoundBonus, rollDrop, XP } from '../../core/economy';
import type { Drop } from '../../core/economy';
import { mustRest } from '../../core/hearts';
import { isPerfectRound } from '../../core/progression';
import { buildRound } from '../../core/scheduler';
import type { ContentItem } from '../../core/types';
import { G } from '../../i18n/he-game';
import { stoneButton } from '../components/button';
import { dropRow } from '../components/drops';
import { showDialog } from '../components/dialog';
import { h, sleep } from '../dom';
import { awardAchievements, beginRound, gainXp, playItem } from '../flow';
import { mergeDrops } from '../format';
import { defineScreen } from '../screen-kit';
import type { ScreenEnv } from '../screen-kit';

function pips(total: number, results: readonly boolean[], now: number): HTMLElement {
  return h('div', { class: 'round-pips', testid: 'round-pips', 'aria-label': G.mining.round(Math.min(now + 1, total), total) },
    Array.from({ length: total }, (_, i) =>
      h('i', { class: ['rpip', results[i] === true && 'rpip-ok', results[i] === false && 'rpip-miss', i === now && 'rpip-now'] }),
    ),
  );
}

async function runRound(env: ScreenEnv): Promise<void> {
  const { ctx, el } = env;
  if (mustRest(ctx.store.get())) {
    void ctx.router.go('recovery');
    return;
  }
  beginRound();
  const state = ctx.store.get();
  const items = buildRound(state, ctx.content.all(), ctx.rng, ctx.now())
    .map((id) => ctx.content.get(id))
    .filter((i): i is ContentItem => !!i);

  const stage = h('div', { class: 'mining-stage' });
  const tracker = h('div', { class: 'mining-tracker' });
  el.append(tracker, stage);

  if (items.length === 0) {
    stage.appendChild(h('div', { class: 'panel' }, h('p', null, G.mining.noItems),
      stoneButton({ label: G.common.toWorld, testid: 'mining-done', onClick: () => { void ctx.router.go('world'); } })));
    return;
  }

  const total = items.length;
  const results: boolean[] = [];
  const allDrops: Drop[] = [];
  for (let i = 0; i < total; i += 1) {
    if (!env.alive()) return;
    tracker.replaceChildren(pips(total, results, i));
    const item = items[i]!;
    const r = await playItem(ctx, el, item, { context: 'mining', progress: { index: i, total } });
    if (!env.alive()) return;
    results.push(r.outcome.correct);
    tracker.replaceChildren(pips(total, results, i + 1));
    if (r.outcome.correct) {
      const drops = rollDrop(item, r.progressBefore, ctx.store.get(), ctx.rng);
      ctx.store.update((s) => applyDrops(s, drops));
      allDrops.push(...drops);
      ctx.audio.sfx('pickup');
      const row = dropRow(mergeDrops(drops));
      stage.replaceChildren(row);
      awardAchievements(ctx);
      await sleep(850);
      row.remove();
    }
    if (r.mustRest) {
      void ctx.router.go('recovery', { itemId: item.id });
      return;
    }
  }
  await finishRound(env, results, allDrops);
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
  void ctx.router.go(choice === 'again' ? 'mining' : 'world');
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

export type { AppCtx };
