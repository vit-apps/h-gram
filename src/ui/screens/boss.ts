/** Boss: ends each biome. 6 mixed exercises (hear-type, sentences, dictation); the core decides how many wins. */
import { bossExercises, bossProgress, bossReady, bossWon, BOSS, winBoss } from '../../core/progression';
import { mobsWaiting } from '../../core/economy';
import { mustRest } from '../../core/hearts';
import type { BiomeId, ContentItem, SkinId } from '../../core/types';
import { bossPortraitSvg, skinPreviewSvg, treasureMapSvg } from '../../art/ui';
import { BIOME_NAMES, BOSS_NAMES, G, SKIN_NAMES } from '../../i18n/he-game';
import { MATH_FLOWS } from '../../i18n/math/flows';
import { stoneButton } from '../components/button';
import { showDialog } from '../components/dialog';
import { confettiRain, floatWord } from '../components/feedback';
import { createFoe } from '../components/foe';
import type { FoeView } from '../components/foe';
import { screenHeader } from '../components/panel';
import { h, markup, pulse, sleep } from '../dom';
import { awardAchievements, beginRound, BOSS_BY_BIOME, dropBossMap, playItem } from '../flow';
import { defineScreen } from '../screen-kit';
import { session } from '../session';
import type { ScreenEnv } from '../screen-kit';

export function check(ok: boolean, label: string, testid: string): HTMLElement {
  return h('li', { class: ['req', ok ? 'req-ok' : 'req-no'], testid, 'data-ok': String(ok) },
    h('span', { class: 'req-mark', 'aria-hidden': 'true' }, ok ? '✔' : '✖'), label);
}

/** The fight: one hit of the boss's health per right answer. It ends the moment the boss falls or can no longer be beaten. */
async function fight(env: ScreenEnv, foe: FoeView): Promise<void> {
  const { ctx, el } = env;
  const state = ctx.store.get();
  const content = ctx.content.all();
  const plan = bossExercises(state, content, ctx.rng);
  beginRound();
  ctx.audio.sfx('boss');
  ctx.audio.music('boss');
  const results: boolean[] = [];
  const maxMisses = plan.length - BOSS.winAt;
  session.bossFight = { hits: 0, max: BOSS.winAt };
  try {
    for (let i = 0; i < plan.length; i += 1) {
      if (!env.alive()) { ctx.audio.music('day'); return; }
      const step = plan[i]!;
      const item = ctx.content.get(step.itemId);
      if (!item) continue;
      // no golden-apple interruption mid-fight; the boss can be retried
      const r = await playItem(ctx, el, item as ContentItem, {
        context: 'boss', type: step.type, progress: { index: i, total: plan.length }, offerApple: false,
      });
      results.push(r.outcome.correct);
      const hits = results.filter(Boolean).length;
      session.bossFight = { hits, max: BOSS.winAt };
      foe.setHealth(BOSS.winAt - hits);
      if (r.mustRest) {
        ctx.audio.music('day');
        void ctx.router.go('recovery', { itemId: item.id });
        return;
      }
      if (hits >= BOSS.winAt || results.length - hits > maxMisses) break;
    }
  } finally {
    session.bossFight = null;
  }
  ctx.audio.music(ctx.store.get().night.active ? 'night' : 'day');
  if (!env.alive()) return;
  const correct = results.filter(Boolean).length;
  const biomes = ctx.content.biomes();
  if (bossWon(correct)) {
    const beforeBiome = ctx.store.get().biomes.current;
    let res: { unlocked: BiomeId | null; skin: SkinId } = { unlocked: null, skin: 'classic' };
    let gotMap = false;
    ctx.store.update((s) => { res = winBoss(s, biomes); gotMap = dropBossMap(ctx, s); });
    if (res.unlocked) ctx.world.expandForBiome(res.unlocked);
    ctx.world.setBoss(null);
    await defeatAnimation(env, foe);
    if (!env.alive()) return;
    confettiRain(el, 44);
    await showDialog(el, {
      title: G.boss.winTitle,
      cls: 'dialog-gold dialog-epic',
      testid: 'boss-win',
      body: h('div', { class: 'summary' },
        h('div', { class: 'win-trophy', 'aria-hidden': 'true' }, '🏆'),
        markup(bossPortraitSvg(BOSS_BY_BIOME[beforeBiome]), 'boss-art boss-defeated'),
        res.unlocked ? h('div', { class: 'chip chip-good chip-reveal' }, `🗺 ${G.boss.winUnlocked(BIOME_NAMES[res.unlocked])}`) : null,
        !gotMap ? null : h('div', { class: 'chip chip-gold chip-reveal boss-map', testid: 'boss-map' }, markup(treasureMapSvg(), 'boss-map-art'), G.events.mapFound),
        h('div', { class: 'feedback-label' }, G.boss.winSkin),
        markup(skinPreviewSvg(res.skin), 'skin-art skin-reveal'),
        h('div', { class: 'skin-name' }, SKIN_NAMES[res.skin]),
      ),
      buttons: [{ id: 'ok', label: G.common.toWorld, variant: 'green', testid: 'boss-done' }],
    });
    awardAchievements(ctx); // after the celebration, so the toasts don't cover it
    if (env.alive()) void ctx.router.go('world');
    return;
  }
  foe.stomp();
  ctx.audio.sfx('heart-lose');
  const choice = await showDialog(el, {
    title: G.boss.loseTitle,
    body: G.boss.loseBody(correct, plan.length, BOSS.winAt),
    testid: 'boss-lose',
    buttons: [
      { id: 'retry', label: G.boss.retry, variant: 'green', testid: 'boss-retry' },
      { id: 'done', label: G.common.toWorld, variant: 'stone', testid: 'boss-done' },
    ],
  });
  if (!env.alive()) return;
  void ctx.router.go(choice === 'retry' ? 'boss' : 'world');
}

/** The boss falls: a gold flash, a shake, the portrait crumbles in blasts, then the fanfare. */
export async function defeatAnimation(env: ScreenEnv, foe: FoeView): Promise<void> {
  const { ctx, el } = env;
  const flash = h('div', { class: 'boss-flash', 'aria-hidden': 'true' });
  el.appendChild(flash);
  ctx.audio.sfx('mob-defeat');
  pulse(el, 'shake', 520);
  floatWord(el, G.boss.defeated, 'float-perfect');
  await foe.defeat(el);
  ctx.audio.sfx('victory');
  setTimeout(() => ctx.audio.sfx('level-up'), 500);
  await sleep(350);
  flash.remove();
}

export const bossScreen = defineScreen({
  name: 'boss',
  fullscreen: false,
  build(env) {
    const { ctx, el } = env;
    const s = ctx.store.get();
    const content = ctx.content.all();
    const biomes = ctx.content.biomes();
    const kind = BOSS_BY_BIOME[s.biomes.current];
    const ready = bossReady(s, content, biomes);
    const bp = bossProgress(s, content, biomes);
    const reqWords = bp.ratio >= bp.threshold;
    const foe = createFoe({ boss: kind }, { size: 'lg', hp: { left: BOSS.winAt, max: BOSS.winAt } });
    foe.el.hidden = true;
    const portrait = markup(bossPortraitSvg(kind), ready ? 'boss-art' : 'boss-art boss-asleep');
    const details = h('div', { class: 'boss-details' },
      h('p', { class: 'lead', testid: 'boss-status' }, ready ? G.boss.ready : G.boss.locked),
      h('ul', { class: 'reqs' },
        check(reqWords, G.boss.reqWords(Math.min(bp.ready, bp.needed), bp.needed), 'req-words'),
        check(!mobsWaiting(s), G.boss.reqMobs, 'req-mobs'),
        check(s.hearts >= BOSS.minHearts, G.boss.reqHearts, 'req-hearts'),
      ),
      mustRest(s) ? h('p', { class: 'chip chip-long' }, G.boss.needRest) : null,
      // every boss exercise burns a fuse (unless the parents turned the timers off); say so before the fight
      s.settings.timers ? h('p', { class: 'chip chip-long', testid: 'boss-fuse-hint' }, '🧨 ', MATH_FLOWS.boss.fuseHint) : null,
    );

    const fightBtn = stoneButton({
      label: G.boss.fight, icon: '⚔', variant: 'red', big: true, testid: 'boss-fight', disabled: !ready,
      onClick: () => {
        fightBtn.disabled = true;
        // the boss stays on screen for the whole fight, with its health
        portrait.hidden = true;
        details.hidden = true;
        fightBtn.hidden = true;
        foe.el.hidden = false;
        void fight(env, foe).catch((e: unknown) => { console.error(e); ctx.toast(G.error); void ctx.router.go('world'); });
      },
    });

    el.append(
      screenHeader(G.boss.title, () => { void ctx.router.go('world'); }),
      h('section', { class: 'panel boss-panel' },
        portrait,
        foe.el,
        h('h2', { class: 'pixel' }, BOSS_NAMES[kind]),
        details,
        fightBtn,
      ),
    );
  },
});
