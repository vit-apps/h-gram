/** Crafting: pay materials AND write the item's name after hearing it. The name is never shown on the card. */
import type { Recipe } from '../../core/types';
import { affordable, canCraft, craftExerciseType, invCount, payRecipe, recipeUnlocked } from '../../core/economy';
import { G, itemName } from '../../i18n/he-game';
import { h } from '../dom';
import { screenHeader } from '../components/panel';
import { itemIcon } from '../components/icons';
import { awardAchievements, beginRound, playItem } from '../flow';
import { defineScreen } from '../screen-kit';

export const craftingScreen = defineScreen({
  name: 'crafting',
  fullscreen: true,
  build(env) {
    const { ctx, el } = env;
    const grid = h('div', { class: 'recipe-grid', testid: 'recipe-grid' });
    let busy = false;

    const card = (recipe: Recipe): HTMLElement => {
      const s = ctx.store.get();
      const unlocked = recipeUnlocked(s, recipe);
      const can = unlocked && affordable(s, recipe);
      const costs = Object.entries(recipe.cost).map(([id, n]) => {
        const have = invCount(s, id as never);
        return h('span', { class: ['cost', have < (n ?? 0) && 'cost-missing'], 'aria-label': `${n} ${itemName(id as never)}` },
          itemIcon(id as never), h('span', { class: 'cost-n' }, `${n}`));
      });
      return h('button', {
        type: 'button',
        class: ['recipe', can && 'recipe-ok', !unlocked && 'recipe-locked'],
        testid: `recipe-${recipe.id}`,
        'data-craftable': String(can),
        'aria-label': G.crafting.craftAria,
        onclick: () => { void craft(recipe); },
      },
        h('div', { class: 'recipe-art' }, itemIcon(recipe.id)),
        h('div', { class: 'recipe-cost' }, costs),
        h('div', { class: 'recipe-yield' }, `×${recipe.yields}`),
        !unlocked ? h('div', { class: 'recipe-lock' }, `🔒 ${G.crafting.lockedBiome}`) : null,
      );
    };

    const render = () => {
      const s = ctx.store.get();
      const recipes = ctx.content.recipes();
      // available first, then affordable ones first
      const sorted = [...recipes].sort((a, b) =>
        Number(recipeUnlocked(s, b)) - Number(recipeUnlocked(s, a)) || Number(canCraft(s, b)) - Number(canCraft(s, a)));
      grid.replaceChildren(...sorted.map(card));
      if (sorted.length === 0) grid.appendChild(h('p', null, G.crafting.empty));
    };

    async function craft(recipe: Recipe): Promise<void> {
      if (busy) return;
      const s = ctx.store.get();
      if (!recipeUnlocked(s, recipe) || !affordable(s, recipe)) {
        ctx.toast(G.crafting.missing);
        return;
      }
      const word = ctx.content.get(recipe.wordId);
      if (!word) { ctx.toast(G.error); return; }
      busy = true;
      try {
        beginRound();
        const type = craftExerciseType(s.progress[word.id]);
        const r = await playItem(ctx, el, word, { context: 'crafting', type });
        if (!env.alive()) return;
        if (r.mustRest) { void ctx.router.go('recovery', { itemId: word.id }); return; }
        if (r.outcome.correct) {
          ctx.store.update((st) => payRecipe(st, recipe));
          ctx.audio.sfx('craft');
          ctx.toast(`${G.crafting.success} ${itemName(recipe.id)}`);
          awardAchievements(ctx, { crafted: true });
        } else {
          ctx.toast(G.crafting.fail);
        }
        render();
      } finally {
        busy = false;
      }
    }

    el.append(
      screenHeader(G.crafting.title, () => { void ctx.router.go('world'); }),
      h('p', { class: 'lead' }, G.crafting.hint),
      grid,
    );
    render();
    const unsub = ctx.store.subscribe(() => { if (!busy) render(); });
    env.onCleanup(unsub);
  },
});

