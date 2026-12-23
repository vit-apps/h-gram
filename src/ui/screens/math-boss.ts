/**
 * The math boss (screens-dev U7; gameplay §1.4): 2 timed warm-up facts in the minecart (each right one gives a ⚡
 * spark that absorbs the heart loss of one fight mistake), then 6 timed exercises, easy to hard; 4 right wins.
 * A loss keeps everything earned and the boss can be tried again at once. Both forks (towers, wells) open when
 * the valley boss falls (core winMathBoss).
 *
 * Rematch variant (params.rematch = a beaten biome that grew new levels, task U-GATES; math-phase2-gameplay §3.2):
 * the same screen with the awakened boss: gold trim, one size bigger, the name plus "הגדול/ה"; readiness is the
 * phase-1 rule over the NEW levels only (core rematchReady); the fight is core rematchPlan; a win is core winRematch
 * (+2 emeralds and an apple, no skin, no unlock). While it runs, biomes.current is the rematch biome (the overlay
 * reads the boss from it) and is put back before the result is shown.
 *
 * Testids: boss-panel (data-rematch), boss-name, boss-status, req-words, req-mobs, req-hearts, boss-fight,
 * rematch-banner, rematch-blurb, rematch-reward, rematch-fight-note, warmup-done, fight-go, rematch-win,
 * rematch-win-reward, boss-win, boss-lose, boss-retry, boss-done, back.
 */
import { mobsWaiting } from '../../core/economy';
import { mustRest } from '../../core/hearts';
import { LEARNED_LEVEL } from '../../core/mastery';
import { newLevels, rematchPlan, rematchReady, winRematch } from '../../core/math-gates';
import { MATH_BOSS, mathBossPlan, mathBossProgress, mathBossReady, winMathBoss } from '../../core/math-progression';
import { BOSS, bossWon } from '../../core/progression';
import type { MathBiomeId, MathExerciseRef, SaveState, SkinId } from '../../core/types';
import type { MathBossKind } from '../../app/contracts';
import { bossPortraitSvg, skinPreviewSvg } from '../../art/ui';
import { BIOME_NAMES, BOSS_FEMININE, BOSS_NAMES, G, SKIN_NAMES } from '../../i18n/he-game';
import { MATH_COMMON } from '../../i18n/math/common';
import { MATH_FLOWS } from '../../i18n/math/flows';
import { MATH_GATES } from '../../i18n/math/gates';
import { stoneButton } from '../components/button';
import { showDialog } from '../components/dialog';
import { confettiRain } from '../components/feedback';
import { createFoe } from '../components/foe';
import { sleepingBoss } from '../components/sleeping-boss';
import type { FoeView } from '../components/foe';
import { screenHeader } from '../components/panel';
import { h, markup } from '../dom';
import { awardAchievements, BOSS_BY_BIOME } from '../flow';
import { beginMathRound, playMathItem } from '../math-flow';
import { defineScreen } from '../screen-kit';
import type { ScreenEnv } from '../screen-kit';
import { session } from '../session';
import { check, defeatAnimation } from './boss';
import { resetCartRide } from './math/cart';

/** "הרי המגדלים ואחו הבארות": names joined with a Hebrew "and" on the last one. */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} ו${names[names.length - 1]}`;
}

/** The two warm-up facts. Returns how many were right (= the sparks). */
async function warmUp(env: ScreenEnv, warmups: readonly MathExerciseRef[]): Promise<number> {
  const { ctx, el } = env;
  resetCartRide(); // the minecart starts at speed 1.0 and the two facts chain by themselves
  let sparks = 0;
  for (let i = 0; i < warmups.length; i += 1) {
    if (!env.alive()) return sparks;
    const r = await playMathItem(ctx, el, warmups[i]!, {
      context: 'warmup', progress: { index: i, total: warmups.length }, offerApple: false,
    });
    if (r.outcome.correct) {
      sparks += 1;
      ctx.audio.sfx('unlock');
    }
  }
  resetCartRide();
  return sparks;
}

/** The fight: one hit of the boss's health per right answer. It ends the moment the boss falls or can no longer be beaten. */
async function fight(env: ScreenEnv, foe: FoeView, rematch: MathBiomeId | null = null): Promise<void> {
  const { ctx, el } = env;
  const cat = ctx.math.catalog();
  const plan = rematch
    ? rematchPlan(ctx.store.get(), cat, rematch, ctx.rng, ctx.now())
    : mathBossPlan(ctx.store.get(), cat, ctx.rng, ctx.now());
  beginMathRound();
  ctx.audio.sfx('boss');
  ctx.audio.music('boss');
  // the overlay shows the boss of biomes.current: during a rematch that is the rematch biome (put back before the result)
  const keepCurrent = ctx.store.get().biomes.current;
  let restored = rematch === null;
  const restoreCurrent = (): void => {
    if (restored) return;
    restored = true;
    ctx.store.update((s) => { s.biomes.current = keepCurrent; });
  };
  if (rematch) ctx.store.update((s) => { s.biomes.current = rematch; });
  let sparks = 0;
  try {
    sparks = await warmUp(env, plan.warmups);
    if (!env.alive()) { ctx.audio.music('day'); return; }
    await showDialog(el, {
      title: MATH_FLOWS.boss.warmupTitle,
      body: h('div', { class: 'summary' },
        h('div', { class: 'chip chip-gold', testid: 'warmup-sparks', 'data-sparks': String(sparks), 'aria-label': MATH_FLOWS.boss.sparks(sparks) },
          '⚡'.repeat(sparks) || '·'),
        h('p', null, MATH_FLOWS.boss.warmupDone(sparks))),
      testid: 'warmup-done',
      buttons: [{ id: 'go', label: MATH_FLOWS.boss.fightGo, variant: 'red', testid: 'fight-go' }],
    });
    if (!env.alive()) { ctx.audio.music('day'); return; }
    // a spark takes the heart loss of one mistake (the mistake still counts as a miss for the win rule)
    const absorb = (): boolean => {
      if (sparks <= 0) return false;
      sparks -= 1;
      ctx.toast(`⚡ ${MATH_FLOWS.boss.sparkUsed}`);
      return true;
    };
    const results: boolean[] = [];
    const maxMisses = plan.fight.length - BOSS.winAt;
    session.bossFight = { hits: 0, max: BOSS.winAt };
    for (let i = 0; i < plan.fight.length; i += 1) {
      if (!env.alive()) { ctx.audio.music('day'); return; }
      const ref = plan.fight[i]!;
      // no golden-apple interruption mid-fight; the boss can be retried
      const r = await playMathItem(ctx, el, ref, {
        context: 'boss', progress: { index: i, total: plan.fight.length }, offerApple: false, absorbHeartLoss: absorb,
      });
      results.push(r.outcome.correct);
      const hits = results.filter(Boolean).length;
      session.bossFight = { hits, max: BOSS.winAt };
      foe.setHealth(BOSS.winAt - hits);
      if (r.mustRest) {
        ctx.audio.music('day');
        void ctx.router.go('recovery', { itemId: ref.itemId });
        return;
      }
      if (hits >= BOSS.winAt || results.length - hits > maxMisses) break;
    }
    session.bossFight = null;
    restoreCurrent();
    await settleFight(env, foe, results.filter(Boolean).length, plan.fight.length, rematch);
  } finally {
    session.bossFight = null;
    restoreCurrent();
    resetCartRide();
  }
}

/** The rematch won: +2 emeralds and an apple (core winRematch), no skin and no unlock; back to the island. */
async function settleRematchWin(env: ScreenEnv, foe: FoeView, biome: MathBiomeId): Promise<void> {
  const { ctx, el } = env;
  ctx.store.update((s) => { winRematch(s, biome); });
  ctx.world.setBoss(null);
  await defeatAnimation(env, foe);
  if (!env.alive()) return;
  confettiRain(el, 44);
  const kind = BOSS_BY_BIOME[biome];
  await showDialog(el, {
    title: MATH_GATES.rematch.winTitle(rematchName(biome), BOSS_FEMININE.has(kind)),
    cls: 'dialog-gold dialog-epic',
    testid: 'rematch-win',
    body: h('div', { class: 'summary' },
      h('div', { class: 'win-trophy', 'aria-hidden': 'true' }, '🏆'),
      markup(bossPortraitSvg(kind), 'boss-art boss-defeated'),
      h('div', { class: 'chip chip-gold chip-reveal', testid: 'rematch-win-reward' }, MATH_GATES.rematch.winReward),
    ),
    buttons: [{ id: 'ok', label: G.common.toWorld, variant: 'green', testid: 'boss-done' }],
  });
  awardAchievements(ctx); // after the celebration, so the toasts don't cover it
  if (env.alive()) void ctx.router.go('world');
}

/** "גולם הספרות הגדול" / "רוח הבאר הגדולה". */
const rematchName = (biome: MathBiomeId): string => MATH_COMMON.awakenedBossName(BOSS_BY_BIOME[biome] as MathBossKind);

async function settleFight(env: ScreenEnv, foe: FoeView, correct: number, planned: number, rematch: MathBiomeId | null = null): Promise<void> {
  const { ctx, el } = env;
  ctx.audio.music(ctx.store.get().night.active ? 'night' : 'day');
  if (!env.alive()) return;
  if (rematch && bossWon(correct)) {
    await settleRematchWin(env, foe, rematch);
    return;
  }
  if (bossWon(correct)) {
    const before = ctx.store.get().biomes;
    const beforeBiome = before.current as MathBiomeId;
    const first = !before.bossesBeaten.includes(beforeBiome);
    let res: { unlocked: MathBiomeId[]; skin: SkinId } = { unlocked: [], skin: 'classic' };
    ctx.store.update((s) => { res = winMathBoss(s, ctx.math.catalog()); });
    for (const b of res.unlocked) ctx.world.expandForBiome(b);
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
        res.unlocked.length > 0
          ? h('div', { class: 'chip chip-good chip-reveal', testid: 'boss-unlocked' }, `🗺 ${G.boss.winUnlocked(joinNames(res.unlocked.map((b) => BIOME_NAMES[b])))}`)
          : null,
        first ? h('div', { class: 'chip chip-gold chip-reveal', testid: 'boss-reward' }, MATH_FLOWS.boss.winReward) : null,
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
    body: G.boss.loseBody(correct, planned, BOSS.winAt),
    testid: 'boss-lose',
    buttons: [
      { id: 'retry', label: G.boss.retry, variant: 'green', testid: 'boss-retry' },
      { id: 'done', label: G.common.toWorld, variant: 'stone', testid: 'boss-done' },
    ],
  });
  if (!env.alive()) return;
  if (choice === 'retry') void ctx.router.go('math-boss', rematch ? { rematch } : undefined);
  else void ctx.router.go('world');
}

/** A level item counts for the boss once learned and answered right at least twice (the phase-1 rule, core MATH_BOSS). */
const levelReady = (state: SaveState, level: string): boolean => {
  const p = state.progress[`m-${level}`];
  return (p?.level ?? 0) >= LEARNED_LEVEL && (p?.correct ?? 0) >= MATH_BOSS.minCorrect;
};

/** The gold trim of the awakened boss: a glow, and one size bigger (no stylesheet of its own, so inline). */
const GOLD_GLOW = 'drop-shadow(0 0 10px var(--gold)) drop-shadow(0 0 3px var(--gold-hi))';
function goldTrim(el: HTMLElement, scale: number): void {
  el.style.filter = GOLD_GLOW;
  el.style.transform = `scale(${scale})`;
  el.style.marginBlock = `${Math.round((scale - 1) * 150)}px`;
}

export const mathBossScreen = defineScreen({
  name: 'math-boss',
  fullscreen: false,
  build(env) {
    const { ctx, el } = env;
    const s = ctx.store.get();
    const cat = ctx.math.catalog();
    // a rematch card: params.rematch = the beaten biome whose boss awakened; a stale link goes back to the island
    const asked = env.params.rematch as MathBiomeId | undefined;
    if (asked !== undefined && !s.mathGates.awakened.includes(asked)) {
      el.append(screenHeader(G.boss.title, () => { void ctx.router.go('world'); }));
      ctx.toast(MATH_GATES.rematch.gone);
      void ctx.router.go('world');
      return;
    }
    const rematch: MathBiomeId | null = asked ?? null;
    const biome = (rematch ?? s.biomes.current) as MathBiomeId;
    const kind = BOSS_BY_BIOME[biome];
    const fresh = rematch ? newLevels(cat, rematch) : [];
    const ready = rematch ? rematchReady(s, cat, rematch) : mathBossReady(s, cat);
    const bp = mathBossProgress(s, cat);
    const foe = createFoe({ boss: kind }, { size: 'lg', hp: { left: BOSS.winAt, max: BOSS.winAt } });
    foe.el.hidden = true;
    // a boss that is not ready sleeps: dimmed, eyes shut when the art has them, pixel Zs floating up; a ready one is awake
    const portrait = ready ? markup(bossPortraitSvg(kind), 'boss-art') : sleepingBoss(kind);
    if (rematch) { goldTrim(portrait, 1.15); goldTrim(foe.el, 1.1); }
    const reqLevels = rematch
      ? check(fresh.every((l) => levelReady(s, l)), MATH_GATES.rematch.reqNew(fresh.filter((l) => levelReady(s, l)).length, fresh.length), 'req-words')
      : check(bp.missing === 0, MATH_FLOWS.boss.reqLevels(Math.min(bp.ready, bp.needed), bp.needed), 'req-words');
    const details = h('div', { class: 'boss-details' },
      rematch ? h('p', { class: 'lead', testid: 'rematch-blurb' }, MATH_GATES.rematch.blurb) : null,
      h('p', { class: 'lead', testid: 'boss-status' }, ready ? G.boss.ready : G.boss.locked),
      h('ul', { class: 'reqs' },
        reqLevels,
        check(!mobsWaiting(s), G.boss.reqMobs, 'req-mobs'),
        check(s.hearts >= BOSS.minHearts, G.boss.reqHearts, 'req-hearts'),
      ),
      mustRest(s) ? h('p', { class: 'chip chip-long' }, G.boss.needRest) : null,
      rematch ? h('p', { class: 'chip chip-long', testid: 'rematch-fight-note' }, MATH_GATES.rematch.fightNote) : null,
      rematch ? h('p', { class: 'chip chip-gold chip-long', testid: 'rematch-reward' }, MATH_GATES.rematch.reward) : null,
      h('p', { class: 'chip chip-long', testid: 'boss-warmup-note' }, '⚡ ', MATH_FLOWS.boss.warmupBody),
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
        ribbon?.setAttribute('hidden', '');
        foe.el.hidden = false;
        void fight(env, foe, rematch).catch((e: unknown) => { console.error(e); ctx.toast(G.error); void ctx.router.go('world'); });
      },
    });

    // "the boss is back": a gold ribbon over the card, only on the rematch
    const ribbon = rematch
      ? h('div', { class: 'chip chip-gold', style: { display: 'flex', gap: '6px', justifyContent: 'center', alignItems: 'center' } },
        h('span', { 'aria-hidden': 'true' }, '✨'), h('span', { class: 'pixel', testid: 'rematch-banner' }, MATH_GATES.rematch.title))
      : null;

    el.append(
      screenHeader(G.boss.title, () => { void ctx.router.go('world'); }),
      h('section', {
        class: ['panel', 'boss-panel', rematch && 'boss-rematch'], testid: 'boss-panel', 'data-rematch': rematch ?? undefined,
        style: rematch ? { borderColor: 'var(--gold)', boxShadow: '0 0 0 3px var(--gold-lo), 0 0 22px rgba(232, 185, 58, 0.45)' } : undefined,
      },
        ribbon,
        portrait,
        foe.el,
        h('h2', { class: 'pixel', testid: 'boss-name', style: rematch ? { color: 'var(--gold-hi)' } : undefined },
          rematch ? rematchName(rematch) : BOSS_NAMES[kind]),
        details,
        fightBtn,
      ),
    );
  },
});
