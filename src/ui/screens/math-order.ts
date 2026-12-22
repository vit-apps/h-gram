/**
 * The builder's daily order (screens-dev U7; gameplay §6.4): the math island's villager. Once per local day, after
 * a math round, while no math night is active: two rounds of 4 of the child's weakest seen exercises, one fact
 * per round, untimed, hearts at stake like a quest. The reward is +1 emerald and 2 of the biome's signature block.
 * A second tab trades emeralds, the same trade as the word village.
 */
import { mobsWaiting } from '../../core/economy';
import type { Drop } from '../../core/economy';
import { mustRest } from '../../core/hearts';
import { islandOf } from '../../core/islands';
import { completeMathOrder, mathOrderReady, mathOrderRounds } from '../../core/math-order';
import { planMathRound } from '../../core/math-round';
import { todayKey } from '../../core/state';
import { villagerPortraitSvg } from '../../art/ui';
import { G } from '../../i18n/he-game';
import { MATH_COMMON } from '../../i18n/math/common';
import { MATH_FLOWS } from '../../i18n/math/flows';
import { stoneButton } from '../components/button';
import { showDialog } from '../components/dialog';
import { dropRow } from '../components/drops';
import { screenHeader } from '../components/panel';
import { h, markup } from '../dom';
import { awardAchievements } from '../flow';
import { mergeDrops } from '../format';
import { beginMathRound, playMathItem } from '../math-flow';
import { defineScreen } from '../screen-kit';
import type { ScreenEnv } from '../screen-kit';
import { tradePanel } from './quest';

/** Why the order can't be taken now, or null when it can. The first matching reason wins. */
export function orderBlocker(env: ScreenEnv): 'hearts' | 'done' | 'night' | 'round' | null {
  const { ctx } = env;
  const s = ctx.store.get();
  if (mustRest(s)) return 'hearts';
  if (mathOrderReady(s, ctx.now())) return null;
  if (islandOf(s, 'math')?.orderDay === todayKey(ctx.now())) return 'done';
  if (mobsWaiting(s)) return 'night';
  return 'round';
}

async function runOrder(env: ScreenEnv): Promise<void> {
  const { ctx, el } = env;
  const cat = ctx.math.catalog();
  const rounds = mathOrderRounds(ctx.store.get(), cat, ctx.rng, ctx.now());
  if (rounds.length === 0) {
    ctx.toast(MATH_FLOWS.order.needRound);
    return;
  }
  for (let r = 0; r < rounds.length; r += 1) {
    const refs = planMathRound(ctx.store.get(), cat, rounds[r]!, ctx.rng);
    beginMathRound();
    for (let i = 0; i < refs.length; i += 1) {
      if (!env.alive()) return;
      const ref = refs[i]!;
      const res = await playMathItem(ctx, el, ref, { context: 'quest', progress: { index: i, total: refs.length } });
      if (res.mustRest) {
        void ctx.router.go('recovery', { itemId: ref.itemId });
        return;
      }
    }
    if (r < rounds.length - 1) {
      await showDialog(el, {
        title: G.quest.part(r + 1, rounds.length),
        body: G.quest.partDone,
        testid: 'order-part',
        buttons: [{ id: 'go', label: G.common.continue, variant: 'green', testid: 'order-continue' }],
      });
    }
  }
  if (!env.alive()) return;
  let paid: Drop[] = [];
  ctx.store.update((s) => { paid = completeMathOrder(s, cat, ctx.now()); });
  ctx.audio.sfx('victory');
  awardAchievements(ctx);
  await showDialog(el, {
    title: MATH_FLOWS.order.done,
    body: h('div', { class: 'summary' },
      h('div', { class: 'chip chip-good' }, `💚 ${MATH_FLOWS.order.doneBody}`),
      paid.length > 0 ? h('div', null, h('div', { class: 'feedback-label' }, MATH_FLOWS.order.earned), dropRow(mergeDrops(paid))) : null),
    cls: 'dialog-gold',
    testid: 'order-done',
    buttons: [{ id: 'ok', label: G.common.toWorld, variant: 'green', testid: 'order-finish' }],
  });
  if (env.alive()) void ctx.router.go('world');
}

export const mathOrderScreen = defineScreen({
  name: 'math-order',
  fullscreen: false,
  build(env) {
    const { ctx, el } = env;
    let tab: 'order' | 'trade' = 'order';
    const body = h('div', { class: 'quest-body' });
    const tabs = h('div', { class: 'tabs' });

    const renderOrder = (): HTMLElement => {
      const why = orderBlocker(env);
      if (why === null) {
        return h('div', { class: 'quest-ask' },
          h('p', { class: 'lead', testid: 'order-ask' }, MATH_FLOWS.order.ask),
          h('p', null, MATH_FLOWS.order.reward),
          stoneButton({
            label: MATH_FLOWS.order.accept, variant: 'green', big: true, testid: 'order-accept',
            onClick: () => { void runOrder(env).catch((e: unknown) => { console.error(e); ctx.toast(G.error); }); },
          }),
        );
      }
      const text = why === 'hearts' ? MATH_FLOWS.order.needHearts
        : why === 'done' ? MATH_FLOWS.order.doneToday
          : why === 'night' ? MATH_FLOWS.order.nightWaiting : MATH_FLOWS.order.needRound;
      return h('p', { class: 'lead', testid: 'order-none', 'data-why': why }, text);
    };

    const renderAll = () => {
      tabs.replaceChildren(
        stoneButton({ label: MATH_FLOWS.order.orderTab, variant: tab === 'order' ? 'green' : 'stone', testid: 'tab-order', onClick: () => { tab = 'order'; renderAll(); } }),
        stoneButton({ label: G.quest.tradeTab, variant: tab === 'trade' ? 'green' : 'stone', testid: 'tab-trade', onClick: () => { tab = 'trade'; renderAll(); } }),
      );
      body.replaceChildren(tab === 'order' ? renderOrder() : tradePanel(ctx, renderAll));
    };

    el.append(
      screenHeader(MATH_COMMON.builder, () => { void ctx.router.go('world'); }),
      h('section', { class: 'panel quest-panel' }, markup(villagerPortraitSvg(), 'villager-art'), tabs, body),
    );
    renderAll();
  },
});
