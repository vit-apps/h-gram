/**
 * The minecart ride (screens-dev U7; gameplay §5.3): the 'סלע נוצץ' of the math island. Six multiplication facts in
 * a row, untimed; the cart speeds up with the streak (the cart game keeps the streak between facts). The loot is
 * ceil(correct / 2) units of the ore's material (at most 3), +1 at 6/6, and it spills on the island like a word
 * ore round's. With no right answer the ore waits for another try.
 */
import { finishOreRound, exploreOf } from '../../core/explore';
import type { OreSpot } from '../../core/explore';
import { mustRest } from '../../core/hearts';
import { MATH_RIDE, oreRideLoot } from '../../core/math-economy';
import { isPerfectRound } from '../../core/progression';
import { G } from '../../i18n/he-game';
import { MATH_FLOWS } from '../../i18n/math/flows';
import { showDialog } from '../components/dialog';
import { dropRow } from '../components/drops';
import { h } from '../dom';
import { awardAchievements, syncExploreWorld } from '../flow';
import { mergeDrops } from '../format';
import { beginMathRound, pickRideFacts, playMathItem, roundPips } from '../math-flow';
import { defineScreen } from '../screen-kit';
import type { ScreenEnv } from '../screen-kit';
import { resetCartRide } from './math/cart';

async function runRide(env: ScreenEnv): Promise<void> {
  const { ctx, el } = env;
  if (mustRest(ctx.store.get())) {
    void ctx.router.go('recovery');
    return;
  }
  const oreId = env.params.ore !== undefined ? Number(env.params.ore) : null;
  const ore: OreSpot | null = oreId === null ? null : exploreOf(ctx.store.get()).ores.find((o) => o.id === oreId) ?? null;
  if (!ore) {
    // the rock is gone (mined on the other visit, or the id is stale): back to the island
    ctx.toast(MATH_FLOWS.ride.noOre);
    void ctx.router.go('world');
    return;
  }
  beginMathRound();
  resetCartRide();
  env.onCleanup(resetCartRide);
  const refs = pickRideFacts(ctx.store.get(), ctx.math.catalog(), ctx.rng, ctx.now(), MATH_RIDE.size);

  const tracker = h('div', { class: 'mining-tracker' });
  el.appendChild(tracker);
  const title = h('div', { class: 'ore-title pixel', testid: 'ore-title' }, MATH_FLOWS.ride.title);
  const track = (...rest: HTMLElement[]): void => { tracker.replaceChildren(title, ...rest); };

  const total = refs.length;
  const results: boolean[] = [];
  for (let i = 0; i < total; i += 1) {
    if (!env.alive()) return;
    track(roundPips(total, results, i));
    const ref = refs[i]!;
    const r = await playMathItem(ctx, el, ref, { context: 'mining', progress: { index: i, total }, offerApple: false });
    if (!env.alive()) return;
    results.push(r.outcome.correct);
    if (r.mustRest) {
      void ctx.router.go('recovery', { itemId: ref.itemId });
      return;
    }
  }
  track(roundPips(total, results, total));
  resetCartRide();
  await finishRide(env, ore, results);
}

/** End of the ride: the loot spills as ground drops at the ore; with 0 right the ore waits. */
async function finishRide(env: ScreenEnv, ore: OreSpot, results: boolean[]): Promise<void> {
  const { ctx, el } = env;
  const correct = results.filter(Boolean).length;
  const loot = oreRideLoot(ore, correct, ctx.store.get(), ctx.rng);
  ctx.store.update((s) => { finishOreRound(s, ore.id, correct, loot, (x, y, z) => ctx.world.getBlock(x, y, z)); });
  if (correct >= 1) {
    // the rock is mined out: the block leaves the island, a puff of dust, the loot pops where it stood
    ctx.world.setBlock(ore.x, ore.y, ore.z, null);
    ctx.world.burst(ore.x, ore.y, ore.z, ore.block);
  }
  syncExploreWorld(ctx);
  const perfect = isPerfectRound(results) && results.length >= MATH_RIDE.size;
  awardAchievements(ctx);
  if (perfect) ctx.audio.sfx('victory');
  if (!env.alive()) return;
  const merged = mergeDrops(loot);
  const body = h('div', { class: 'summary' },
    h('div', { class: 'summary-score', testid: 'mining-score' }, G.mining.correctCount(correct, results.length)),
    perfect ? h('div', { class: 'chip chip-good', testid: 'ride-perfect' }, MATH_FLOWS.ride.perfect) : null,
    merged.length > 0 ? h('div', null, h('div', { class: 'feedback-label' }, G.mining.drops), dropRow(merged)) : null,
    h('p', { testid: 'ore-result' }, correct >= 1 ? G.ore.lootOnGround : G.ore.stillHere),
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
  // goes back to the screen of this ride with the same ore
  void ctx.router.go(choice === 'again' ? 'math-ride' : 'world', choice === 'again' ? { ore: String(ore.id) } : undefined);
}

export const mathRideScreen = defineScreen({
  name: 'math-ride',
  fullscreen: false,
  build(env) {
    void runRide(env).catch((e: unknown) => {
      console.error(e);
      env.ctx.toast(G.error);
      void env.ctx.router.go('world');
    });
  },
});
