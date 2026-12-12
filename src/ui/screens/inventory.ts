/** The bag: blocks (tap to pin to the hotbar), materials, tools. */
import type { BlockId } from '../../core/types';
import { invCount } from '../../core/economy';
import { G, itemName } from '../../i18n/he-game';
import { h } from '../dom';
import { stoneButton } from '../components/button';
import { itemIcon } from '../components/icons';
import { screenHeader } from '../components/panel';
import { MATERIAL_ORDER, PLACEABLE_ORDER, TOOL_ORDER, pinToHotbar } from '../format';
import { defineScreen } from '../screen-kit';
import { session } from '../session';

export const inventoryScreen = defineScreen({
  name: 'inventory',
  fullscreen: true,
  build(env) {
    const { ctx, el } = env;
    const body = h('div', { class: 'bag', testid: 'bag' });

    const render = () => {
      const s = ctx.store.get();
      const section = (title: string, ids: readonly string[], placeable: boolean): HTMLElement | null => {
        const owned = ids.filter((id) => invCount(s, id as never) > 0);
        if (owned.length === 0) return null;
        return h('section', { class: 'bag-section' },
          h('h2', { class: 'bag-title' }, title),
          h('div', { class: 'bag-grid' }, owned.map((id) =>
            h('button', {
              type: 'button',
              class: ['bag-slot', session.selected === id && 'slot-selected'],
              testid: `bag-${id}`,
              'aria-label': `${itemName(id as never)} ${invCount(s, id as never)}`,
              onclick: () => {
                if (!placeable) return;
                session.hotbar = pinToHotbar(session.hotbar, id as BlockId);
                session.selected = id as BlockId;
                ctx.audio.sfx('tap');
                ctx.toast(G.inventory.pinned);
                render();
              },
            },
              itemIcon(id as never),
              h('span', { class: 'slot-count' }, invCount(s, id as never)),
              h('span', { class: 'bag-name' }, itemName(id as never)),
            ),
          )),
        );
      };
      const sections = [
        section(G.inventory.blocks, PLACEABLE_ORDER, true),
        section(G.inventory.materials, MATERIAL_ORDER, false),
        section(G.inventory.tools, TOOL_ORDER, false),
      ].filter((x): x is HTMLElement => x !== null);
      body.replaceChildren(...(sections.length ? sections : [h('p', { class: 'lead' }, G.inventory.empty)]));
    };

    el.append(
      screenHeader(G.inventory.title, () => { void ctx.router.go('world'); }),
      h('div', { class: 'header-actions-row' },
        stoneButton({ label: G.inventory.achievements, icon: '🏆', testid: 'btn-achievements', onClick: () => { void ctx.router.go('achievements'); } }),
        stoneButton({ label: G.inventory.skins, icon: '🎭', testid: 'btn-skins', onClick: () => { void ctx.router.go('skins'); } }),
      ),
      body,
    );
    render();
  },
});
