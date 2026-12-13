/** Night: missed words come back as mobs. Spelling the word defeats the mob. */
import type { AppCtx } from '../../app/contracts';
import { applyDrops, mobDrop, XP } from '../../core/economy';
import { canFight } from '../../core/hearts';
import { defeatMob } from '../../core/scheduler';
import { mobPortraitSvg } from '../../art/ui';
import { G, MOB_NAMES } from '../../i18n/he-game';
import { stoneButton } from '../components/button';
import { screenHeader, panel } from '../components/panel';
import { h, markup, setChildren } from '../dom';
import { announceDay, awardAchievements, beginRound, gainXp, mobViews, playItem, pruneNightNow, syncNightWorld } from '../flow';
import { mobIdFor, mobKindFor } from '../format';
import { defineScreen } from '../screen-kit';

export type FightResult = 'defeated' | 'failed' | 'rest' | 'none';

/** One mob fight: the item's current ladder exercise. Wrong answers cost a heart and the mob stays. */
export async function fightMob(ctx: AppCtx, root: HTMLElement, itemId: string): Promise<FightResult> {
  const state = ctx.store.get();
  const item = ctx.content.get(itemId);
  if (!state.night.mobs.includes(itemId)) return 'none';
  if (!item) {
    // the item left the content pool (its parent list was switched off or deleted): the mob can't be fought
    pruneNightNow(ctx);
    return 'none';
  }
  if (!canFight(state)) {
    ctx.toast(G.night.resting);
    void ctx.router.go('recovery');
    return 'rest';
  }
  beginRound();
  const r = await playItem(ctx, root, item, { context: 'mob' });
  if (r.mustRest) {
    void ctx.router.go('recovery', { itemId });
    return 'rest';
  }
  if (!r.outcome.correct) {
    ctx.toast(G.night.failed);
    return 'failed';
  }
  ctx.audio.sfx('mob-defeat');
  await ctx.world.defeatMob(mobIdFor(itemId));
  const drops = mobDrop(ctx.store.get(), ctx.rng);
  let dayReturned = false;
  ctx.store.update((s) => {
    dayReturned = defeatMob(s, itemId);
    applyDrops(s, drops);
  });
  gainXp(ctx, XP.mob);
  syncNightWorld(ctx, false);
  ctx.audio.sfx('pickup');
  if (dayReturned) announceDay(ctx);
  awardAchievements(ctx);
  return 'defeated';
}

export const nightScreen = defineScreen({
  name: 'night',
  fullscreen: false,
  build(env) {
    const { ctx, el } = env;
    pruneNightNow(ctx); // mobs of a deactivated or deleted parent list are gone
    const list = h('div', { class: 'mob-list', testid: 'mob-list' });

    const render = () => {
      const mobs = mobViews(ctx);
      if (mobs.length === 0) {
        void ctx.router.go('world');
        return;
      }
      setChildren(list, ...mobs.map((m, i) =>
        h('div', { class: 'mob-card', testid: 'mob-card', 'data-item': m.itemId },
          markup(mobPortraitSvg(mobKindFor(m.itemId)), 'mob-art'),
          h('div', { class: 'mob-name pixel' }, MOB_NAMES[m.kind] ?? G.night.mobLabel(i + 1)),
          stoneButton({
            label: G.night.fight, icon: '⚔', variant: 'red', testid: `mob-fight-${i}`,
            onClick: async () => {
              const res = await fightMob(ctx, el, m.itemId);
              if (!env.alive()) return;
              if (res === 'defeated' || res === 'none') render();
            },
          }),
        ),
      ));
    };

    el.append(
      screenHeader(G.night.title, () => { void ctx.router.go('world'); }),
      panel('night-panel',
        h('p', { class: 'lead' }, G.night.body),
        h('div', { class: 'chip', testid: 'night-left' }, G.mobs(ctx.store.get().night.mobs.length)),
        list,
      ),
    );
    render();
  },
});
