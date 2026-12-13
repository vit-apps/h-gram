/** World HUD: hearts, XP, mode buttons, hotbar, night banner. Taps on the island go through WorldView.onTap. */
import type { AppCtx, ScreenId, WorldTap, WorldView } from '../../app/contracts';
import { breakBlock, placeBlock } from '../../core/economy';
import { liveOffers } from '../../core/events';
import { mustRest } from '../../core/hearts';
import { nextGoal } from '../../core/goals';
import { bossReady } from '../../core/progression';
import { isSessionStart } from '../../core/scheduler';
import { villagerList } from '../../core/quests';
import type { BlockId, SaveState } from '../../core/types';
import { G } from '../../i18n/he-game';
import { stoneButton } from '../components/button';
import { createHotbar } from '../components/hotbar';
import { createHud } from '../components/hud';
import { h, pulse } from '../dom';
import { awardAchievements, currentBossKind, maybeStartNight } from '../flow';
import { describeGoal } from '../goal-view';
import type { GoalTarget } from '../goal-view';
import { itemIdOfMob, syncHotbar } from '../format';
import { invCount } from '../../core/economy';
import { defineScreen } from '../screen-kit';
import { session } from '../session';
import { fightMob } from './night';
import { EVENT_EMOJI, MARKER_OF, eventName } from './event-kit';

/** onTap can only be registered, not removed: register once per world and dispatch to the active screen. */
const dispatchers = new WeakMap<WorldView, { handler: ((t: WorldTap) => void) | null }>();

function tapDispatcher(world: WorldView): { handler: ((t: WorldTap) => void) | null } {
  let d = dispatchers.get(world);
  if (!d) {
    const created: { handler: ((t: WorldTap) => void) | null } = { handler: null };
    world.onTap((t) => created.handler?.(t));
    dispatchers.set(world, created);
    d = created;
  }
  return d;
}

export const worldScreen = defineScreen({
  name: 'world',
  fullscreen: false,
  build(env) {
    const { ctx, el } = env;
    const state0 = ctx.store.get();
    const hud = createHud(state0);

    // ── parents' entry: a small gear, hold 1 second ──
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    const gear = h('button', {
      type: 'button', class: 'gear', tabindex: '-1', testid: 'parents-entry', 'aria-label': G.hud.parents,
      onpointerdown: () => {
        gear.classList.add('holding');
        holdTimer = setTimeout(() => {
          holdTimer = null;
          gear.classList.remove('holding');
          void ctx.router.go('parent-gate');
        }, 1000);
      },
      onpointerup: () => release(true),
      onpointerleave: () => release(false),
      onpointercancel: () => release(false),
    }, h('span', { 'aria-hidden': 'true' }, '⚙'), h('i', { class: 'gear-ring' }));
    function release(tapped: boolean): void {
      gear.classList.remove('holding');
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
        if (tapped) ctx.toast(G.hud.parentsHold);
      }
    }
    env.onCleanup(() => { if (holdTimer) clearTimeout(holdTimer); });

    const top = h('div', { class: 'world-top' }, hud.el, gear);

    // ── banners ──
    const banners = h('div', { class: 'banners' });

    // ── mode buttons ──
    const mineBtn = stoneButton({
      label: G.hud.mine, icon: '⛏', variant: 'green', stacked: true, testid: 'btn-mining',
      onClick: () => { void ctx.router.go(mustRest(ctx.store.get()) ? 'recovery' : 'mining'); },
    });
    const craftBtn = stoneButton({ label: G.hud.craft, icon: '🧰', stacked: true, testid: 'btn-crafting', onClick: () => { void ctx.router.go('crafting'); } });
    const goalHost = h('div', { class: 'goal-host' });
    const actions = h('div', { class: 'actions' },
      mineBtn,
      craftBtn,
      stoneButton({ label: G.hud.bag, icon: '🎒', stacked: true, testid: 'btn-inventory', onClick: () => { void ctx.router.go('inventory'); } }),
      stoneButton({ label: G.hud.map, icon: '🗺', stacked: true, testid: 'btn-map', onClick: () => { void ctx.router.go('map'); } }),
      stoneButton({ label: G.hud.film, icon: '📹', stacked: true, testid: 'btn-share', onClick: () => { void ctx.router.go('share'); } }),
    );

    const hotbar = createHotbar((id) => {
      session.selected = id;
      ctx.audio.sfx('tap');
      refresh(ctx.store.get());
    });
    const bottom = h('div', { class: 'world-bottom' }, goalHost, actions, hotbar.el);
    el.append(top, banners, bottom);

    let busy = false;
    let bannerSig = '';
    let goalSigPrev = '';
    const placeHint = (): boolean => Date.now() < session.placeHintUntil;
    let bossIsReady = false;
    let markerSig = '';

    /** The event that waits for the child, or null while a night or a rest comes first (events never interrupt them). */
    function waitingEvent(s: SaveState): { offer: ReturnType<typeof liveOffers>[number]; index: number } | null {
      if (mustRest(s) || (s.night.active && s.night.mobs.length > 0)) return null;
      const offers = liveOffers(s, ctx.now());
      const offer = offers[0];
      return offer ? { offer, index: 0 } : null;
    }

    function syncEventMarker(s: SaveState): void {
      const ev = waitingEvent(s);
      const sig = ev ? ev.offer.kind : '';
      if (sig === markerSig) return;
      markerSig = sig;
      ctx.world.setEventMarker(ev ? MARKER_OF[ev.offer.kind] : null);
    }

    function refresh(s: SaveState): void {
      hud.update(s);
      syncEventMarker(s);
      session.hotbar = syncHotbar(session.hotbar, s.inventory as Record<string, number>);
      if (!session.selected || !session.hotbar.includes(session.selected)) session.selected = session.hotbar[0] ?? null;
      hotbar.update(session.hotbar, (id) => invCount(s, id), session.selected);

      const goal = describeGoal(
        nextGoal(s, ctx.content.all(), ctx.content.biomes(), ctx.content.recipes(), ctx.now()),
        currentBossKind(ctx),
      );
      const pulses = (t: GoalTarget) => (goal.target === t ? ' banner-pulse' : '');

      // compact chips in ONE row under the HUD; each keeps its full text as the aria-label
      const chip = (cls: string, testid: string, icon: string, label: string, aria: string, to: ScreenId, target: GoalTarget): HTMLElement =>
        h('button', { type: 'button', class: `banner ${cls}${pulses(target)}`, testid, 'aria-label': aria, onclick: () => { void ctx.router.go(to); } },
          h('span', { class: 'banner-ico', 'aria-hidden': 'true' }, icon), h('span', { class: 'banner-text' }, label));
      const rows: HTMLElement[] = [];
      if (mustRest(s)) {
        rows.push(chip('banner-rest', 'rest-banner', '😴', G.hud.chipRest, `${G.hud.needRest} · ${G.hud.needRestBtn}`, 'recovery', 'rest'));
      }
      if (s.night.active && s.night.mobs.length > 0) {
        const mobs = G.mobs(s.night.mobs.length);
        rows.push(chip('banner-night', 'night-banner', '🌙', G.hud.chipNight(mobs), G.hud.nightBanner(mobs), 'night', 'night'));
      }
      if (bossIsReady) {
        rows.push(chip('banner-boss', 'boss-banner', '🐉', G.hud.chipBoss, G.hud.bossAppears, 'boss', 'boss'));
      }
      const waiting = waitingEvent(s);
      if (waiting) {
        const { offer, index } = waiting;
        rows.push(chip('banner-event banner-pulse', 'event-banner', EVENT_EMOJI[offer.kind], eventName(offer.kind), G.events.chip, 'event', 'event'));
        rows[rows.length - 1]!.dataset.event = offer.kind;
        rows[rows.length - 1]!.onclick = () => { void ctx.router.go('event', { source: offer.source, index: String(index) }); };
      }
      if (villagerList(s)) {
        rows.push(chip('banner-villager', 'quest-banner', '🧑‍🌾', G.hud.chipVillager, G.hud.villagerHere, 'quest', 'quest'));
      }
      // rebuild only when something changed, so a tap is never swallowed by a re-render
      const sig = rows.map((r) => r.dataset.testid ?? r.getAttribute('data-testid')).join('|') + `:${s.night.mobs.length}:${goal.target}:${waiting?.offer.kind ?? ''}`;
      if (sig !== bannerSig) {
        bannerSig = sig;
        banners.replaceChildren(...rows);
      }

      mineBtn.classList.toggle('btn-pulse', goal.target === 'mine' && !placeHint());
      craftBtn.classList.toggle('btn-pulse', goal.target === 'craft' && !placeHint());

      // one tappable goal: "what do I do next?"
      const goalSig = placeHint() ? 'place' : `${goal.kind}|${goal.text}|${goal.route}|${goal.recipe ?? ''}`;
      if (goalSig !== goalSigPrev) {
        goalSigPrev = goalSig;
        goalHost.replaceChildren(placeHint()
          ? h('div', { class: 'goal-chip goal-place', testid: 'place-hint', role: 'status' }, h('span', { class: 'goal-ico', 'aria-hidden': 'true' }, '👆'), h('span', { class: 'goal-text' }, G.hud.placeHint))
          : h('button', {
            type: 'button', class: `goal-chip goal-${goal.kind}`, testid: 'goal-chip', 'data-goal': goal.kind, 'data-route': goal.route,
            onclick: () => { void ctx.router.go(goal.route, goal.recipe ? { recipe: goal.recipe } : undefined); },
          }, h('span', { class: 'goal-ico', 'aria-hidden': 'true' }, goal.icon), h('span', { class: 'goal-text' }, goal.text)));
      }
    }

    function syncScene(): void {
      const s = ctx.store.get();
      ctx.world.setAvatarSkin(s.profile.skin);
      ctx.world.setVillager(villagerList(s) !== null);
      bossIsReady = bossReady(s, ctx.content.all(), ctx.content.biomes());
      ctx.world.setBoss(bossIsReady ? currentBossKind(ctx) : null);
      markerSig = '?';
      syncEventMarker(s);
    }

    // ── taps on the island ──
    const onTap = (t: WorldTap): void => {
      if (busy) return;
      switch (t.kind) {
        case 'place': {
          const block: BlockId | null = session.selected;
          session.placeHintUntil = 0;
          if (!block) { ctx.toast(G.hud.selectBlock); return; }
          let ok = false;
          ctx.store.update((s) => { ok = placeBlock(s, block); });
          if (!ok) {
            ctx.toast(G.hud.outOfBlocks);
            pulse(mineBtn, 'nudge', 600);
            return;
          }
          ctx.world.setBlock(t.x, t.y, t.z, block);
          ctx.audio.sfx('place');
                    awardAchievements(ctx);
          return;
        }
        case 'break': {
          let ok = false;
          ctx.store.update((s) => { ok = breakBlock(s, t.block, t.y); });
          if (!ok) { ctx.toast(G.hud.noBreakBottom); return; }
          ctx.world.setBlock(t.x, t.y, t.z, null);
          ctx.world.burst(t.x, t.y, t.z, t.block);
          ctx.audio.sfx('break');
          return;
        }
        case 'mob': {
          busy = true;
          void fightMob(ctx, el, itemIdOfMob(t.mobId))
            .catch((e: unknown) => console.error(e))
            .finally(() => { busy = false; if (env.alive()) { syncScene(); refresh(ctx.store.get()); } });
          return;
        }
        case 'villager':
          void ctx.router.go('quest');
          return;
        case 'boss':
          void ctx.router.go('boss');
          return;
        case 'event': {
          const ev = waitingEvent(ctx.store.get());
          if (ev) void ctx.router.go('event', { source: ev.offer.source, index: String(ev.index) });
          return;
        }
        case 'ground':
          ctx.world.walkAvatarTo(t.x, t.z);
          return;
      }
    };
    const dispatcher = tapDispatcher(ctx.world);
    dispatcher.handler = onTap;
    env.onCleanup(() => { if (dispatcher.handler === onTap) dispatcher.handler = null; });

    // ── mount-time scene sync ──
    session.worldMounted = true;
    maybeStartNight(ctx, isSessionStart(ctx.store.get(), ctx.now()));
    syncScene();
    refresh(ctx.store.get());
    ctx.audio.music(ctx.store.get().night.active ? 'night' : 'day');
    if (Date.now() - session.heartGainAt < 4000) {
      session.heartGainAt = 0;
      setTimeout(() => hud.hearts.animateGain(), 400);
    }
    const unsub = ctx.store.subscribe((s) => refresh(s));
    if (placeHint()) {
      const t = setTimeout(() => { if (env.alive()) refresh(ctx.store.get()); }, session.placeHintUntil - Date.now() + 50);
      env.onCleanup(() => clearTimeout(t));
    }
    env.onCleanup(unsub);
    env.onCleanup(() => { markerSig = '?'; ctx.world.setEventMarker(null); });
  },
});
