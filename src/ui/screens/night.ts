/** Night: missed words come back as mobs. Spelling the word defeats the mob. */
import type { AppCtx } from '../../app/contracts';
import { applyDrops, commonDrop, mobDrop, XP } from '../../core/economy';
import { canFight } from '../../core/hearts';
import { isMathItemId } from '../../core/islands';
import { defeatMob } from '../../core/scheduler';
import { FAST_MOB, isFastMob } from '../../core/timer';
import type { ContentItem } from '../../core/types';
import { mobPortraitSvg } from '../../art/ui';
import { G, MOB_NAMES } from '../../i18n/he-game';
import { MATH_COMMON } from '../../i18n/math/common';
import { MATH_FLOWS } from '../../i18n/math/flows';
import { stoneButton } from '../components/button';
import { screenHeader, panel } from '../components/panel';
import { h, markup, setChildren } from '../dom';
import { announceDay, awardAchievements, gainXp, mobViews, playItem, pruneNightNow, syncNightWorld } from '../flow';
import { mobIdFor, mobKindFor } from '../format';
import { beginMathRound, mathMobRef, mobBadge, onMathIsland, playMathItem } from '../math-flow';
import { defineScreen } from '../screen-kit';

export type FightResult = 'defeated' | 'failed' | 'rest' | 'none';

/**
 * One mob fight: the item's current ladder exercise (a word, or on the math island a generated exercise seeded by
 * the night day, so a reload shows the same one). Wrong answers cost a heart and the mob stays. A fast creature
 * burns a fuse (both islands) and leaves one more common stack when it falls.
 */
export async function fightMob(ctx: AppCtx, root: HTMLElement, itemId: string): Promise<FightResult> {
  const state = ctx.store.get();
  if (!state.night.mobs.includes(itemId)) return 'none';
  const math = isMathItemId(itemId);
  const item = math ? ctx.math.get(itemId) : ctx.content.get(itemId);
  if (!item) {
    // the item left the pool (its parent list was switched off or deleted): the mob can't be fought
    pruneNightNow(ctx);
    return 'none';
  }
  if (!canFight(state)) {
    ctx.toast(G.night.resting);
    void ctx.router.go('recovery');
    return 'rest';
  }
  const wasFast = isFastMob(state, itemId);
  beginMathRound(); // resets the shield and the golden-apple flags of both flows
  const r = math
    ? await playMathItem(ctx, root, mathMobRef(state, itemId), { context: 'mob' })
    : await playItem(ctx, root, item as ContentItem, { context: 'mob' });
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
  // risk earns reward: a fast creature drops one more common stack (never with the timer switch off: it is not fast then)
  if (wasFast) drops.push(...commonDrop(ctx.store.get(), ctx.rng, FAST_MOB.extraCommon));
  let dayReturned = false;
  ctx.store.update((s) => {
    dayReturned = defeatMob(s, itemId);
    applyDrops(s, drops);
  });
  gainXp(ctx, XP.mob);
  syncNightWorld(ctx, false);
  ctx.audio.sfx('pickup');
  if (wasFast) ctx.toast(MATH_FLOWS.night.fastWin);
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
    /** One line that explains the 🧨 creatures; only while one of them is in the list. */
    const fastNote = h('p', { class: 'chip chip-long', testid: 'night-fast-note', hidden: true }, '🧨 ', MATH_FLOWS.night.fastNote);

    const render = () => {
      const mobs = mobViews(ctx);
      if (mobs.length === 0) {
        void ctx.router.go('world');
        return;
      }
      fastNote.hidden = !mobs.some((m) => m.fast);
      setChildren(list, ...mobs.map((m, i) => {
        const badge = mobBadge(m.itemId);
        const name = m.fast ? MATH_COMMON.fastMobNames[m.kind] : MOB_NAMES[m.kind];
        return h('div', { class: ['mob-card', m.fast && 'mob-card-fast'], testid: 'mob-card', 'data-item': m.itemId, 'data-fast': String(!!m.fast) },
          markup(mobPortraitSvg(mobKindFor(m.itemId)), 'mob-art'),
          badge ? h('span', { class: 'chip mob-badge', dir: 'ltr', testid: 'mob-badge' }, badge) : null,
          m.fast ? h('span', { class: 'fast-badge', testid: 'mob-fast', role: 'img', 'aria-label': MATH_COMMON.fastLabel }, '🧨') : null,
          h('div', { class: 'mob-name pixel' }, name ?? G.night.mobLabel(i + 1)),
          stoneButton({
            label: G.night.fight, icon: '⚔', variant: 'red', testid: `mob-fight-${i}`,
            onClick: async () => {
              const res = await fightMob(ctx, el, m.itemId);
              if (!env.alive()) return;
              if (res === 'defeated' || res === 'none') render();
            },
          }),
        );
      }));
    };

    el.append(
      screenHeader(G.night.title, () => { void ctx.router.go('world'); }),
      panel('night-panel',
        h('p', { class: 'lead' }, onMathIsland(ctx) ? MATH_FLOWS.night.body : G.night.body),
        fastNote,
        h('div', { class: 'chip', testid: 'night-left' }, G.mobs(ctx.store.get().night.mobs.length)),
        list,
      ),
    );
    render();
  },
});
