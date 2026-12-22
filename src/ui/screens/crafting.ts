/** Crafting: pay materials AND write the item's name after hearing it. The name is never shown on the card. */
import type { Recipe } from '../../core/types';
import { affordable, canCraft, craftExerciseType, invCount, payRecipe, recipeUnlocked } from '../../core/economy';
import { nextGoal, nextMathGoal } from '../../core/goals';
import { G, itemName } from '../../i18n/he-game';
import { MATH_FLOWS } from '../../i18n/math/flows';
import { h } from '../dom';
import { screenHeader } from '../components/panel';
import { itemIcon } from '../components/icons';
import { awardAchievements, playItem } from '../flow';
import { isPlaceable, pinToHotbar, syncHotbar } from '../format';
import { beginMathRound, onMathIsland, pickCraftFactRef, playMathItem } from '../math-flow';
import { defineScreen } from '../screen-kit';
import { session } from '../session';

/** The "place it" hint after a craft stays this long. */
const PLACE_HINT_MS = 25_000;

export const craftingScreen = defineScreen({
  name: 'crafting',
  fullscreen: true,
  build(env) {
    const { ctx, el } = env;
    const grid = h('div', { class: 'recipe-grid', testid: 'recipe-grid' });
    let busy = false;

    /** The recipe the world's goal chip points at (or the one passed from the chip). */
    const goalRecipe = (): string | undefined => {
      const s = ctx.store.get();
      const g = onMathIsland(ctx)
        ? nextMathGoal(s, ctx.math.catalog(), ctx.now(), ctx.content.recipes())
        : nextGoal(s, ctx.content.all(), ctx.content.biomes(), ctx.content.recipes());
      return g.kind === 'craft' || g.kind === 'collect' ? g.recipe : env.params.recipe;
    };

    const card = (recipe: Recipe, isGoal: boolean): HTMLElement => {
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
        class: ['recipe', can && 'recipe-ok', !unlocked && 'recipe-locked', isGoal && 'recipe-goal'],
        testid: `recipe-${recipe.id}`,
        'data-craftable': String(can),
        'aria-label': G.crafting.craftAria,
        onclick: () => { void craft(recipe); },
      },
        h('div', { class: 'recipe-art' }, itemIcon(recipe.id)),
        h('div', { class: 'recipe-cost' }, costs),
        h('div', { class: 'recipe-yield' }, `×${recipe.yields}`),
        isGoal ? h('div', { class: 'recipe-goal-tag', testid: 'recipe-goal-tag' }, G.crafting.goalMark) : null,
      );
    };

    const render = () => {
      const s = ctx.store.get();
      const recipes = ctx.content.recipes();
      const goal = goalRecipe();
      // this world's recipes only: the goal first, then affordable ones; the rest of the table is one card
      const open = recipes.filter((r) => recipeUnlocked(s, r));
      const sorted = [...open].sort((a, b) =>
        Number(b.id === goal) - Number(a.id === goal) || Number(canCraft(s, b)) - Number(canCraft(s, a)));
      const locked = recipes.length - open.length;
      grid.replaceChildren(...sorted.map((r) => card(r, r.id === goal)));
      if (locked > 0) {
        grid.appendChild(h('div', { class: 'recipe recipe-locked recipes-locked', testid: 'recipes-locked', 'data-count': String(locked) },
          h('div', { class: 'recipe-art lock-art', 'aria-hidden': 'true' }, '🔒'),
          h('div', { class: 'recipe-lock' }, G.crafting.nextWorld(locked))));
      }
      if (recipes.length === 0) grid.appendChild(h('p', null, G.crafting.empty));
    };

    async function craft(recipe: Recipe): Promise<void> {
      if (busy) return;
      const s = ctx.store.get();
      if (!recipeUnlocked(s, recipe) || !affordable(s, recipe)) {
        ctx.toast(G.crafting.missing);
        return;
      }
      // the word island asks for the recipe's word; the math island asks for one multiplication fact (untimed)
      const math = onMathIsland(ctx);
      const word = math ? undefined : ctx.content.get(recipe.wordId);
      const factRef = math ? pickCraftFactRef(s, ctx.math.catalog(), ctx.rng, ctx.now()) : null;
      if (math ? !factRef : !word) { ctx.toast(G.error); return; }
      busy = true;
      try {
        beginMathRound();
        const r = factRef
          ? await playMathItem(ctx, el, factRef, { context: 'crafting', timed: false })
          : await playItem(ctx, el, word!, { context: 'crafting', type: craftExerciseType(s.progress[word!.id]) });
        if (!env.alive()) return;
        if (r.mustRest) { void ctx.router.go('recovery', { itemId: factRef ? factRef.itemId : word!.id }); return; }
        if (r.outcome.correct) {
          ctx.store.update((st) => payRecipe(st, recipe));
          ctx.audio.sfx('craft');
          ctx.toast(`${G.crafting.success} ${itemName(recipe.id)}`);
          awardAchievements(ctx, { crafted: true });
          if (isPlaceable(recipe.id)) {
            // the new block is ready in the hotbar: back to the island, with a "place it" hint
            const inv = ctx.store.get().inventory as Record<string, number>;
            session.hotbar = pinToHotbar(syncHotbar(session.hotbar, inv), recipe.id);
            session.selected = recipe.id;
            session.placeHintUntil = Date.now() + PLACE_HINT_MS;
            void ctx.router.go('world');
            return;
          }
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
      h('p', { class: 'lead' }, onMathIsland(ctx) ? MATH_FLOWS.crafting.hint : G.crafting.hint),
      grid,
    );
    render();
    const unsub = ctx.store.subscribe(() => { if (!busy) render(); });
    env.onCleanup(unsub);
  },
});

