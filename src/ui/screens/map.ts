/**
 * The world map (U6, gameplay §5.1): two stone tabs for the two islands, the shown island's biome path (the math
 * island's path forks into three lanes and rejoins at the village, plan 2026-12-23 §A.6), and a big "עוברים לאי"
 * button that plays the portal and switches. Tapping a biome of the island the child is on makes it the current one;
 * the other island's path is a preview until the child goes there.
 *
 * Phase 2: an open, unbeaten biome of the island the child is on carries a "קפיצת יהלום" button under its card (the
 * jump challenge, `jump-<biome>`), and a beaten biome that grew new levels carries a ✨ dot (`awake-<biome>`).
 * Test ids: `biome-<id>`, `biome-fork`, `jump-<id>`, `awake-<id>`, `island-tab-*`, `switch-island`.
 */
import { islandOf } from '../../core/islands';
import type { AnyBiomeId, IslandId } from '../../core/types';
import { BIOME_BLURB, BIOME_NAMES, G, MATH_COMMON, MATH_NAV } from '../../i18n/he-game';
import { islandTabSvg } from '../../art/ui';
import { stoneButton } from '../components/button';
import { screenHeader } from '../components/panel';
import { installDigitHint, playPortal } from '../components/portal';
import { h, markup } from '../dom';
import { BOSS_BY_BIOME } from '../flow';
import { DOT_ICON, islandPath, islandStatus, navData } from '../island-nav';
import type { IslandDot, IslandPath, PathNode } from '../island-nav';
import { defineScreen } from '../screen-kit';
import '../island-nav.css';

const BIOME_ICON: Record<AnyBiomeId, string> = {
  meadow: '🌿', forest: '🌲', desert: '🏜', mountains: '🏔', caves: '🕳', fire: '🔥',
  quarry: '🧱', canyon: '🏞', valley: '🚂', towers: '🏰', wells: '⛲',
  falls: '💧', farm: '🐑', temple: '💎', village: '🏘',
};

const ISLANDS: readonly IslandId[] = ['word', 'math'];

export const mapScreen = defineScreen({
  name: 'map',
  fullscreen: true,
  build(env) {
    const { ctx, el } = env;
    let shown: IslandId = ctx.store.get().currentIsland;
    let switching = false;

    const tabs = h('div', { class: 'island-tabs', role: 'tablist', 'aria-label': MATH_NAV.tabsLabel, testid: 'island-tabs' });
    const list = h('div', { class: 'biome-list island-path', testid: 'biome-list' });
    const switchHost = h('div', { class: 'switch-host' });

    // ── tabs ──
    const dotEl = (island: IslandId, dot: IslandDot): HTMLElement =>
      h('span', { class: `island-dot island-dot-${dot}`, testid: `island-dot-${island}-${dot}`, 'data-dot': dot, 'aria-hidden': 'true' },
        dot === 'new' ? `${DOT_ICON.new} ${MATH_NAV.dots.new}` : DOT_ICON[dot]);

    const renderTabs = (): void => {
      const s = ctx.store.get();
      const data = navData(ctx);
      tabs.replaceChildren(...ISLANDS.map((id) => {
        const status = islandStatus(s, id, data);
        const here = id === s.currentIsland;
        // dots show on the island the child is NOT on: that is where something may be waiting
        const dots = here ? [] : status.dots;
        const name = MATH_COMMON.islands[id];
        const aria = MATH_NAV.tabAria(name, [here ? MATH_NAV.here : '', ...dots.map((d) => MATH_NAV.dots[d])].filter(Boolean).join(', '));
        return h('button', {
          type: 'button', role: 'tab', class: ['island-tab', `island-tab-${id}`, here && 'island-tab-current'],
          testid: `island-tab-${id}`, 'data-island': id, 'data-here': here ? '1' : '0',
          'aria-selected': id === shown ? 'true' : 'false', 'aria-label': aria,
          onclick: () => {
            if (id === shown) return;
            shown = id;
            ctx.audio.sfx('tap');
            render();
          },
        },
          markup(islandTabSvg(id), 'island-tab-ico'),
          h('span', { class: 'island-tab-text' },
            h('span', { class: 'island-tab-name pixel' }, name),
            here ? h('span', { class: 'island-tab-here' }, MATH_NAV.here) : null),
          dots.length > 0 ? h('span', { class: 'island-dots', testid: `island-dots-${id}` }, ...dots.map((d) => dotEl(id, d))) : null,
        );
      }));
    };

    // ── path ──
    const progressText = (island: IslandId, n: PathNode): string =>
      island === 'math' ? MATH_NAV.levels(n.ready, n.needed) : G.map.words(n.ready, n.needed);

    function biomeCard(path: IslandPath, n: PathNode, compact: boolean): HTMLElement {
      const s = ctx.store.get();
      const onThisIsland = path.island === s.currentIsland;
      const text = progressText(path.island, n);
      return h('button', {
        type: 'button',
        class: ['biome', `biome-${n.id}`, n.unlocked ? 'biome-open' : 'biome-closed', n.current && 'biome-current', compact && 'biome-compact', !onThisIsland && 'biome-preview'],
        testid: `biome-${n.id}`,
        'data-island': path.island,
        'data-boss': BOSS_BY_BIOME[n.id],
        onclick: () => {
          if (!onThisIsland) { ctx.toast(MATH_NAV.viewOnly); return; }
          if (!n.unlocked) {
            ctx.toast(n.requires.length >= 2 ? MATH_NAV.lockedBoth(BIOME_NAMES[n.requires[0]!], BIOME_NAMES[n.requires[1]!]) : G.map.lockedToast);
            return;
          }
          if (!n.current) {
            ctx.store.update((st) => { st.biomes.current = n.id; });
            ctx.audio.sfx('unlock');
            ctx.toast(G.map.switched(BIOME_NAMES[n.id]));
            render();
          }
        },
      },
        h('div', { class: 'biome-icon', 'aria-hidden': 'true' }, n.unlocked ? BIOME_ICON[n.id] : '🔒'),
        h('div', { class: 'biome-info' },
          h('div', { class: 'biome-name pixel' }, BIOME_NAMES[n.id]),
          h('div', { class: 'biome-blurb' }, BIOME_BLURB[n.id]),
          n.unlocked ? h('div', { class: 'biome-bar', 'aria-label': text }, h('i', { style: { width: `${Math.round(n.pct * 100)}%` } })) : null,
          n.unlocked ? h('div', { class: 'biome-words' }, text) : null,
        ),
        h('div', { class: 'biome-tag' },
          n.current && n.unlocked ? h('span', { class: 'chip chip-good' }, onThisIsland ? G.map.current : MATH_NAV.resume) : null,
          n.beaten ? h('span', { class: 'chip' }, `🏆 ${G.map.bossBeaten}`) : null,
          n.awakened
            ? h('span', { class: 'chip awake-dot', testid: `awake-${n.id}`, 'data-biome': n.id, role: 'img', 'aria-label': MATH_NAV.awake.aria(BIOME_NAMES[n.id]) },
              `✨ ${MATH_NAV.awake.dot}`)
            : null,
          !n.unlocked ? h('span', { class: 'chip' }, G.map.locked) : null,
        ),
      );
    }

    /** The card, and under it the jump button (a sibling: a button inside a button is invalid and eats taps). */
    function biomeBlock(path: IslandPath, n: PathNode, compact: boolean): HTMLElement {
      const offered = path.island === 'math' && path.island === ctx.store.get().currentIsland && n.unlocked && n.jump;
      const jump = offered
        ? stoneButton({
          label: MATH_NAV.jump.button, icon: '💎', variant: 'gold', testid: `jump-${n.id}`, aria: MATH_NAV.jump.aria(BIOME_NAMES[n.id]),
          onClick: () => {
            ctx.audio.sfx('tap');
            void ctx.router.go('math-jump', { biome: n.id });
          },
        })
        : null;
      jump?.classList.add('biome-jump');
      return h('div', { class: ['biome-wrap', compact && 'biome-wrap-compact'], 'data-biome': n.id }, biomeCard(path, n, compact), jump);
    }

    const renderList = (): void => {
      const path = islandPath(ctx.store.get(), shown, navData(ctx), ctx.now());
      const kids: HTMLElement[] = [];
      const link = (): HTMLElement => h('i', { class: 'path-link', 'aria-hidden': 'true' });
      path.line.forEach((n, i) => {
        if (i > 0) kids.push(link());
        kids.push(biomeBlock(path, n, false));
      });
      if (path.lanes.length > 0) {
        kids.push(h('div', { class: 'path-fork', testid: 'biome-fork', role: 'group', 'aria-label': MATH_NAV.forkLabel, style: { '--lanes': String(path.lanes.length) } },
          h('i', { class: 'fork-split', 'aria-hidden': 'true' }),
          h('div', { class: 'fork-branches' }, ...path.lanes.map((lane, li) =>
            h('div', { class: 'fork-lane', 'data-lane': String(li) },
              ...lane.flatMap((n, i) => (i > 0 ? [h('i', { class: 'path-link lane-link', 'aria-hidden': 'true' }), biomeBlock(path, n, true)] : [biomeBlock(path, n, true)]))))),
          path.join.length > 0 ? h('i', { class: 'fork-merge', 'aria-hidden': 'true' }) : null));
      }
      path.join.forEach((n, i) => {
        if (i > 0 || path.lanes.length === 0) kids.push(link());
        kids.push(biomeBlock(path, n, false));
      });
      list.dataset.island = path.island;
      list.replaceChildren(...kids);
    };

    // ── switching ──
    async function doSwitch(): Promise<void> {
      const to = shown;
      if (switching || to === ctx.store.get().currentIsland) return;
      const first = islandOf(ctx.store.get(), to) === null;
      switching = true;
      renderSwitch();
      try {
        await playPortal({
          audio: ctx.audio,
          midpoint: async () => {
            await ctx.switchIsland(to);
            // the new island's world mounts under the swirl
            if (ctx.router.current() === 'map') await ctx.router.go('world');
          },
        });
      } catch (e) {
        console.error(e);
        ctx.toast(MATH_NAV.switchFailed);
        switching = false;
        if (env.alive()) renderSwitch();
        return;
      }
      switching = false;
      if (first && to === 'math') {
        ctx.toast(MATH_NAV.welcome.chest);
        installDigitHint(ctx);
      }
    }

    const renderSwitch = (): void => {
      const here = ctx.store.get().currentIsland;
      if (shown === here) { switchHost.replaceChildren(); return; }
      switchHost.replaceChildren(stoneButton({
        label: MATH_NAV.switchTo, svg: islandTabSvg(shown), variant: 'green', big: true, testid: 'switch-island',
        aria: MATH_NAV.switchAria(MATH_COMMON.islands[shown]), disabled: switching,
        onClick: () => { void doSwitch(); },
      }));
      switchHost.firstElementChild?.setAttribute('data-to', shown);
    };

    function render(): void {
      renderTabs();
      renderList();
      renderSwitch();
    }

    el.append(screenHeader(G.map.title, () => { void ctx.router.go('world'); }), tabs, list, switchHost);
    render();
  },
});
