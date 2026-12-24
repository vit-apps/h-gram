/**
 * The diamond-pickaxe jump challenge (math-phase2-gameplay §3.3; task U-GATES), params.biome = the biome to jump to.
 *
 * A card first (title, target, the rule, "קופצים!"), then 5 solo exercises of the biome's hardest levels (core
 * jumpLevels): timed by the normal fuse, hearts NOT at stake, every answer recorded as normal mastery. Then core
 * settleJump: 4 or 5 right = a big "קפצתם!" banner, the levels learned, the boss ready (a one-tap button to it);
 * 3 or fewer = nothing lost, the card says when it opens again. Once per biome per local day; leaving mid-jump
 * counts as a failed try (core startJump marks it up front). A card that cannot start says why instead of a button.
 *
 * Testids: math-jump-title, back, jump-target, jump-intro, jump-fuse-hint, jump-go, jump-unavailable (data-reason),
 * round-pips, jump-win, jump-banner, jump-score, jump-learned, jump-missed, jump-boss-status, jump-boss, jump-fail,
 * jump-done.
 */
import { islandOf } from '../../core/islands';
import { LEARNED_LEVEL } from '../../core/mastery';
import { jumpAvailable, jumpLevels, settleJump, startJump } from '../../core/math-gates';
import { MATH_BOSS, mathBossReady } from '../../core/math-progression';
import { todayKey } from '../../core/state';
import type { MathBiomeId, MathCatalog, MathExerciseRef, MathExerciseSpec, MathLevelItemId, SaveState } from '../../core/types';
import { G } from '../../i18n/he-game';
import { MATH_COMMON } from '../../i18n/math/common';
import { MATH_GATES as T } from '../../i18n/math/gates';
import { stoneButton } from '../components/button';
import { showDialog } from '../components/dialog';
import { confettiRain } from '../components/feedback';
import { screenHeader } from '../components/panel';
import { h } from '../dom';
import { awardAchievements } from '../flow';
import { beginMathRound, fuseFor, roundPips, settleMathOutcome } from '../math-flow';
import { defineScreen } from '../screen-kit';
import type { ScreenEnv } from '../screen-kit';
import './math-jump.css';

/** The ores of the shaft, top to bottom: deeper is richer, the last layer is always the diamond. */
export const SHAFT_ORES = ['coal', 'iron', 'gold', 'ruby', 'diamond'] as const;
export type ShaftOre = typeof SHAFT_ORES[number];
export type LayerState = 'todo' | 'now' | 'right' | 'miss';

export interface ShaftView {
  el: HTMLElement;
  /** results so far (true = right); `current` = the exercise being played (results.length when done). */
  update(results: readonly boolean[], current: number): void;
}

/** The ore of layer i of n (n = 5: one each; other sizes spread over the list, the last is the diamond). */
export function shaftOre(i: number, n: number): ShaftOre {
  const last = SHAFT_ORES.length - 1;
  return SHAFT_ORES[n <= 1 ? last : Math.round((i * last) / (n - 1))] as ShaftOre;
}

/**
 * The mine shaft under the card (review: the card left half the screen blank): one ore layer per exercise. A right
 * answer breaks its layer open, a miss leaves the rock; the hero stands in the layer being dug.
 */
export function jumpShaft(total: number): ShaftView {
  const hero = h('div', { class: 'jump-hero', testid: 'jump-hero' }, h('i', { class: 'jh-head' }), h('i', { class: 'jh-body' }), h('i', { class: 'jh-legs' }));
  const surface = h('div', { class: 'jump-surface' }, hero);
  const layers = Array.from({ length: total }, (_, i) => h('div', {
    class: 'jump-layer', testid: 'jump-layer', 'data-ore': shaftOre(i, total), 'data-state': 'todo',
  }, h('i', { class: 'jump-ore' }), h('i', { class: 'jump-ore' }), h('i', { class: 'jump-ore' })));
  const el = h('div', { class: 'jump-shaft', testid: 'jump-shaft', role: 'img', 'aria-label': T.jump.shaftAria(0, total) }, surface, ...layers);
  return {
    el,
    update(results, current) {
      layers.forEach((layer, i) => {
        const state: LayerState = i < results.length ? (results[i] ? 'right' : 'miss') : i === current ? 'now' : 'todo';
        layer.dataset.state = state;
      });
      const at = layers[Math.min(current, total - 1)];
      if (at && hero.parentElement !== at) at.appendChild(hero);
      el.setAttribute('aria-label', T.jump.shaftAria(results.length, total));
    },
  };
}

/** Why the jump cannot start now (the card shows the line of T.jump.unavailable[reason]); null = it can. */
export type JumpBlock = keyof typeof T.jump.unavailable;

export function jumpBlockReason(state: SaveState, cat: MathCatalog, biome: MathBiomeId, now: number): JumpBlock | null {
  const def = cat.biomes.find((b) => b.id === biome);
  const levels = def ? def.levels.filter((l) => cat.items.some((i) => i.id === `m-${l}`)) : [];
  if (!def || levels.length === 0) return 'unknown';
  const m = islandOf(state, 'math');
  if (!(m ? m.biomes.unlocked.includes(biome) : biome === 'quarry')) return 'locked';
  if (m?.biomes.bossesBeaten.includes(biome)) return 'beaten';
  if (jumpAvailable(state, cat, biome, now)) return null;
  const ready = levels.every((l) => {
    const p = state.progress[`m-${l}`];
    return (p?.level ?? 0) >= LEARNED_LEVEL && (p?.correct ?? 0) >= MATH_BOSS.minCorrect;
  });
  if (ready) return 'ready';
  return state.mathGates.jump[biome]?.day === todayKey(now) ? 'today' : 'afterRound';
}

/** Marks the try at the start; a generator that throws must not burn it, so the old mark is put back. */
function beginTry(env: ScreenEnv, biome: MathBiomeId): { refs: MathExerciseRef[]; specs: MathExerciseSpec[] } {
  const { ctx } = env;
  const cat = ctx.math.catalog();
  const before = structuredClone(ctx.store.get().mathGates.jump[biome]);
  let refs: MathExerciseRef[] = [];
  ctx.store.update((s) => { refs = startJump(s, cat, biome, ctx.rng, ctx.now()); });
  try {
    return { refs, specs: refs.map((r) => ctx.math.generate(r)) };
  } catch (e) {
    ctx.store.update((s) => {
      if (before) s.mathGates.jump[biome] = before;
      else delete s.mathGates.jump[biome];
    });
    throw e;
  }
}

async function runJump(env: ScreenEnv, biome: MathBiomeId, tracker: HTMLElement, shaft: ShaftView): Promise<void> {
  const { ctx } = env;
  const cat = ctx.math.catalog();
  beginMathRound();
  const { refs, specs } = beginTry(env, biome);
  const total = refs.length;
  const results: boolean[] = [];
  for (let i = 0; i < total; i += 1) {
    if (!env.alive()) return;
    tracker.replaceChildren(roundPips(total, results, i));
    shaft.update(results, i);
    const spec = specs[i]!;
    // the fuse is the boss fuse (on unless the settings turned timers off); hearts are never at stake in a jump
    const timer = fuseFor(ctx, spec, 'warmup', spec.itemId);
    const outcome = await ctx.runMath(spec, { context: 'mining', progress: { index: i, total }, heartsAtStake: false, timer });
    if (!env.alive()) return;
    settleMathOutcome(ctx, outcome, 'mining', timer !== null);
    results.push(outcome.correct && !outcome.timedOut);
  }
  tracker.replaceChildren(roundPips(total, results, total));
  shaft.update(results, total);
  let res = { passed: false, learned: [] as MathLevelItemId[] };
  ctx.store.update((s) => { res = settleJump(s, cat, biome, refs, results, ctx.now()); });
  awardAchievements(ctx);
  const right = results.filter(Boolean).length;
  if (res.passed) await showWin(env, right, total, res.learned.length);
  else await showFail(env, right, total);
}

async function showWin(env: ScreenEnv, right: number, total: number, learned: number): Promise<void> {
  const { ctx, el } = env;
  ctx.audio.sfx('victory');
  confettiRain(el, 44);
  const ready = mathBossReady(ctx.store.get(), ctx.math.catalog());
  if (!env.alive()) return;
  const choice = await showDialog(el, {
    title: T.jumpTitle,
    cls: 'dialog-gold dialog-epic',
    testid: 'jump-win',
    body: h('div', { class: 'summary' },
      h('div', { class: 'win-trophy', 'aria-hidden': 'true' }, '⛏💎'),
      // the big banner: pixel gold, pops in
      h('div', {
        class: 'pixel chip-reveal', testid: 'jump-banner',
        style: { fontSize: '44px', lineHeight: '1.2', color: 'var(--gold-hi)', textShadow: '0 4px 0 var(--edge)', animation: 'pop-in 0.5s both' },
      }, T.jumped),
      h('div', { class: 'chip chip-good', testid: 'jump-score' }, T.jump.score(right, total)),
      learned > 0 ? h('div', { class: 'chip chip-gold chip-reveal', testid: 'jump-learned' }, T.jump.learned(learned)) : null,
      right < total ? h('p', { class: 'chip chip-long', testid: 'jump-missed' }, T.jump.missed) : null,
      h('p', { class: 'lead', testid: 'jump-boss-status' }, ready ? T.jump.bossReady : T.jump.bossAsleep),
    ),
    buttons: [
      ...(ready ? [{ id: 'boss', label: T.jump.toBoss, variant: 'red' as const, testid: 'jump-boss' }] : []),
      { id: 'done', label: G.common.toWorld, variant: ready ? 'stone' as const : 'green' as const, testid: 'jump-done' },
    ],
  });
  if (!env.alive()) return;
  void ctx.router.go(choice === 'boss' ? 'math-boss' : 'world');
}

async function showFail(env: ScreenEnv, right: number, total: number): Promise<void> {
  const { ctx, el } = env;
  if (!env.alive()) return;
  await showDialog(el, {
    title: T.jump.failTitle,
    body: h('p', null, T.jump.failBody(right, total)),
    testid: 'jump-fail',
    buttons: [{ id: 'done', label: T.jump.toMap, variant: 'green', testid: 'jump-done' }],
  });
  if (env.alive()) void ctx.router.go('map');
}

export const mathJumpScreen = defineScreen({
  name: 'math-jump',
  fullscreen: true,
  build(env) {
    const { ctx, el } = env;
    const biome = env.params.biome as MathBiomeId;
    const cat = ctx.math.catalog();
    const header = screenHeader(T.jumpTitle, () => { void ctx.router.go('map'); });
    header.querySelector('h1')?.setAttribute('data-testid', 'math-jump-title');
    const reason = jumpBlockReason(ctx.store.get(), cat, biome, ctx.now());
    const tracker = h('div', { class: 'mining-tracker' });
    const shaft = jumpShaft(jumpLevels(cat, biome).length || 5);

    const card = h('section', { class: 'panel', testid: 'jump-card' }, h('div', { class: 'win-trophy', 'aria-hidden': 'true' }, '⛏💎'));
    if (reason !== null) {
      card.append(h('p', { class: 'lead', testid: 'jump-unavailable', 'data-reason': reason }, T.jump.unavailable[reason]));
      el.append(header, card, shaft.el);
      return;
    }

    const go = stoneButton({
      label: T.jump.go, icon: '⛏', variant: 'green', big: true, testid: 'jump-go',
      onClick: () => {
        go.disabled = true; // a second tap must not start a second jump
        header.hidden = true;
        card.hidden = true;
        void runJump(env, biome, tracker, shaft).catch((e: unknown) => {
          console.error(e);
          ctx.toast(G.error);
          void ctx.router.go('map');
        });
      },
    });
    card.append(
      h('h2', { class: 'pixel', testid: 'jump-target' }, T.jump.target(MATH_COMMON.biomeNames[biome])),
      h('p', { class: 'lead', testid: 'jump-intro' }, T.jump.intro),
      ...(ctx.store.get().settings.timers ? [h('p', { class: 'chip chip-long', testid: 'jump-fuse-hint' }, '🧨 ', T.jump.introFuse)] : []),
      h('p', { class: 'chip chip-gold chip-long', testid: 'jump-once' }, T.jump.introOnce),
      go,
    );
    el.append(header, card, tracker, shaft.el);
  },
});
