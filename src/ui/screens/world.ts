/** World HUD: hearts, XP, mode buttons, hotbar, night banner. Taps on the island go through WorldView.onTap. */
import type { AppCtx, WorldTap, WorldView } from '../../app/contracts';
import { breakBlock, placeBlock } from '../../core/economy';
import { mustRest } from '../../core/hearts';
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
import { itemIdOfMob, syncHotbar } from '../format';
import { invCount } from '../../core/economy';
import { defineScreen } from '../screen-kit';
import { session } from '../session';
import { fightMob } from './night';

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
    const actions = h('div', { class: 'actions' },
      mineBtn,
      stoneButton({ label: G.hud.craft, icon: '🧰', stacked: true, testid: 'btn-crafting', onClick: () => { void ctx.router.go('crafting'); } }),
      stoneButton({ label: G.hud.bag, icon: '🎒', stacked: true, testid: 'btn-inventory', onClick: () => { void ctx.router.go('inventory'); } }),
      stoneButton({ label: G.hud.map, icon: '🗺', stacked: true, testid: 'btn-map', onClick: () => { void ctx.router.go('map'); } }),
      stoneButton({ label: G.hud.film, icon: '📹', stacked: true, testid: 'btn-share', onClick: () => { void ctx.router.go('share'); } }),
    );

    const hotbar = createHotbar((id) => {
      session.selected = id;
      ctx.audio.sfx('tap');
      refresh(ctx.store.get());
    });
    const bottom = h('div', { class: 'world-bottom' }, actions, hotbar.el);
    el.append(top, banners, bottom);

    let busy = false;
    let bannerSig = '';
    let bossIsReady = false;

    function refresh(s: SaveState): void {
      hud.update(s);
      session.hotbar = syncHotbar(session.hotbar, s.inventory as Record<string, number>);
      if (!session.selected || !session.hotbar.includes(session.selected)) session.selected = session.hotbar[0] ?? null;
      hotbar.update(session.hotbar, (id) => invCount(s, id), session.selected);

      const rows: HTMLElement[] = [];
      if (mustRest(s)) {
        rows.push(h('button', { type: 'button', class: 'banner banner-rest', testid: 'rest-banner', onclick: () => { void ctx.router.go('recovery'); } },
          '😴 ', G.hud.needRest, ' · ', G.hud.needRestBtn));
      }
      if (s.night.active && s.night.mobs.length > 0) {
        rows.push(h('button', { type: 'button', class: 'banner banner-night', testid: 'night-banner', onclick: () => { void ctx.router.go('night'); } },
          '🌙 ', G.hud.nightBanner(G.mobs(s.night.mobs.length))));
      }
      if (bossIsReady) {
        rows.push(h('button', { type: 'button', class: 'banner banner-boss', testid: 'boss-banner', onclick: () => { void ctx.router.go('boss'); } },
          '🐉 ', G.hud.bossAppears));
      }
      if (villagerList(s)) {
        rows.push(h('button', { type: 'button', class: 'banner banner-villager', testid: 'quest-banner', onclick: () => { void ctx.router.go('quest'); } },
          '🧑‍🌾 ', G.hud.villagerHere));
      }
      // rebuild only when something changed, so a tap is never swallowed by a re-render
      const sig = rows.map((r) => r.dataset.testid ?? r.getAttribute('data-testid')).join('|') + `:${s.night.mobs.length}`;
      if (sig !== bannerSig) {
        bannerSig = sig;
        banners.replaceChildren(...rows);
      }
      const newPlayer = s.stats.totalExercises === 0;
      mineBtn.classList.toggle('btn-pulse', newPlayer);
      let hint = el.querySelector<HTMLElement>('.mine-hint');
      if (newPlayer && !hint) {
        hint = h('div', { class: 'mine-hint', testid: 'mine-hint' }, G.hud.mineHint);
        bottom.insertBefore(hint, actions);
      } else if (!newPlayer && hint) hint.remove();
    }

    function syncScene(): void {
      const s = ctx.store.get();
      ctx.world.setAvatarSkin(s.profile.skin);
      ctx.world.setVillager(villagerList(s) !== null);
      bossIsReady = bossReady(s, ctx.content.all(), ctx.content.biomes());
      ctx.world.setBoss(bossIsReady ? currentBossKind(ctx) : null);
    }

    // ── taps on the island ──
    const onTap = (t: WorldTap): void => {
      if (busy) return;
      switch (t.kind) {
        case 'place': {
          const block: BlockId | null = session.selected;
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
    const unsub = ctx.store.subscribe((s) => refresh(s));
    env.onCleanup(unsub);
  },
});
