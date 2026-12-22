/** Villager: quests built from the parent's lists, and emerald trades. */
import type { AppCtx } from '../../app/contracts';
import { completeQuest, questRounds, villagerList } from '../../core/quests';
import {
  invCount, TRADE, TRADE_SKINS, tradeEmeraldForBlocks, tradeEmeraldsForSkin, tradeableBlocks,
} from '../../core/economy';
import type { ContentItem } from '../../core/types';
import { skinPreviewSvg, villagerPortraitSvg } from '../../art/ui';
import { G, SKIN_NAMES, itemName } from '../../i18n/he-game';
import { stoneButton } from '../components/button';
import { showDialog } from '../components/dialog';
import { itemIcon } from '../components/icons';
import { screenHeader } from '../components/panel';
import { h, markup } from '../dom';
import { awardAchievements, beginRound, playItem } from '../flow';
import { defineScreen } from '../screen-kit';
import type { ScreenEnv } from '../screen-kit';

/**
 * The emerald trade grid (blocks and skins). Shared by the village's quest screen and the math island's builder
 * (screens/math-order.ts); `rerender` redraws the host after a trade.
 */
export function tradePanel(ctx: AppCtx, rerender: () => void): HTMLElement {
  const s = ctx.store.get();
  const emeralds = invCount(s, 'emerald');
  const blocks = tradeableBlocks(s, ctx.content.biomes());
  const skins = TRADE_SKINS.filter((id) => !s.skins.includes(id));
  return h('div', { class: 'trade' },
    h('div', { class: 'chip chip-good', testid: 'emerald-count' }, itemIcon('emerald'), ' ', G.quest.emeralds(emeralds)),
    blocks.length > 0 ? h('h3', null, G.quest.tradeTitle) : null,
    blocks.length === 0 && skins.length === 0
      ? h('p', { class: 'lead trade-empty', testid: 'trade-empty' }, G.quest.tradeNothing)
      : null,
    blocks.length > 0 ? h('div', { class: 'trade-grid' }, blocks.map((b) =>
      h('button', {
        type: 'button', class: 'trade-card', testid: `trade-block-${b}`, disabled: emeralds < 1, 'aria-label': itemName(b),
        onclick: () => {
          let ok = false;
          ctx.store.update((st) => { ok = tradeEmeraldForBlocks(st, b, ctx.content.biomes()); });
          ctx.toast(ok ? G.quest.traded : G.quest.needEmerald);
          if (ok) ctx.audio.sfx('pickup');
          rerender();
        },
      }, itemIcon(b), h('span', { class: 'trade-name' }, itemName(b)), h('span', { class: 'chip num' }, `×${TRADE.blocksPerEmerald}`)),
    )) : null,
    skins.length > 0 ? h('h3', null, G.quest.tradeSkinTitle) : null,
    skins.length > 0 ? h('div', { class: 'trade-grid' }, skins.map((id) =>
      h('button', {
        type: 'button', class: 'trade-card', testid: `trade-skin-${id}`, disabled: emeralds < TRADE.skinCost, 'aria-label': SKIN_NAMES[id],
        onclick: () => {
          let ok = false;
          ctx.store.update((st) => { ok = tradeEmeraldsForSkin(st, id); });
          ctx.toast(ok ? G.quest.unlockedSkin : G.quest.needEmerald);
          if (ok) ctx.audio.sfx('unlock');
          rerender();
        },
      }, markup(skinPreviewSvg(id), 'skin-art'), h('span', { class: 'trade-name' }, SKIN_NAMES[id]), h('span', { class: 'chip num' }, `${TRADE.skinCost} 💚`)),
    )) : null,
  );
}

async function runQuest(env: ScreenEnv, listId: string): Promise<void> {
  const { ctx, el } = env;
  const rounds = questRounds(ctx.store.get(), ctx.content.all(), ctx.rng, ctx.now(), listId);
  if (rounds.length === 0) {
    ctx.toast(G.quest.noQuest);
    return;
  }
  for (let r = 0; r < rounds.length; r += 1) {
    const ids = rounds[r]!;
    beginRound();
    for (let i = 0; i < ids.length; i += 1) {
      if (!env.alive()) return;
      const item = ctx.content.get(ids[i]!) as ContentItem | undefined;
      if (!item) continue;
      const res = await playItem(ctx, el, item, { context: 'quest', progress: { index: i, total: ids.length } });
      if (res.mustRest) {
        void ctx.router.go('recovery', { itemId: item.id });
        return;
      }
    }
    if (r < rounds.length - 1) {
      await showDialog(el, {
        title: G.quest.part(r + 1, rounds.length),
        body: G.quest.partDone,
        testid: 'quest-part',
        buttons: [{ id: 'go', label: G.common.continue, variant: 'green', testid: 'quest-continue' }],
      });
    }
  }
  if (!env.alive()) return;
  ctx.store.update((s) => { completeQuest(s, listId); });
  ctx.audio.sfx('victory');
  awardAchievements(ctx);
  await showDialog(el, {
    title: G.quest.done,
    body: h('div', { class: 'summary' }, h('div', { class: 'chip chip-good' }, `💚 ${G.quest.doneBody}`), itemIcon('emerald')),
    cls: 'dialog-gold',
    testid: 'quest-done',
    buttons: [{ id: 'ok', label: G.common.toWorld, variant: 'green', testid: 'quest-finish' }],
  });
  if (env.alive()) void ctx.router.go('world');
}

export const questScreen = defineScreen({
  name: 'quest',
  fullscreen: false,
  build(env) {
    const { ctx, el } = env;
    // on the math island the villager is the builder: his order has its own screen (and the same trade)
    if (ctx.store.get().currentIsland === 'math') {
      void ctx.router.go('math-order');
      return;
    }
    let tab: 'quest' | 'trade' = 'quest';
    const body = h('div', { class: 'quest-body' });
    const tabs = h('div', { class: 'tabs' });

    const renderQuest = (): HTMLElement => {
      const list = villagerList(ctx.store.get());
      if (!list) return h('p', { class: 'lead', testid: 'quest-none' }, G.quest.noQuest);
      return h('div', { class: 'quest-ask' },
        h('p', { class: 'lead', testid: 'quest-ask' }, G.quest.ask(list.title)),
        h('p', null, G.quest.reward),
        stoneButton({
          label: G.quest.accept, variant: 'green', big: true, testid: 'quest-accept',
          onClick: () => { void runQuest(env, list.id).catch((e: unknown) => { console.error(e); ctx.toast(G.error); }); },
        }),
      );
    };

    const renderTrade = (): HTMLElement => tradePanel(ctx, renderAll);

    const renderAll = () => {
      tabs.replaceChildren(
        stoneButton({ label: G.quest.questTab, variant: tab === 'quest' ? 'green' : 'stone', testid: 'tab-quest', onClick: () => { tab = 'quest'; renderAll(); } }),
        stoneButton({ label: G.quest.tradeTab, variant: tab === 'trade' ? 'green' : 'stone', testid: 'tab-trade', onClick: () => { tab = 'trade'; renderAll(); } }),
      );
      body.replaceChildren(tab === 'quest' ? renderQuest() : renderTrade());
    };

    el.append(
      screenHeader(G.quest.title, () => { void ctx.router.go('world'); }),
      h('section', { class: 'panel quest-panel' }, markup(villagerPortraitSvg(), 'villager-art'), tabs, body),
    );
    renderAll();
  },
});
