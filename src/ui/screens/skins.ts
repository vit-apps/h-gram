import type { SkinId } from '../../core/types';
import { skinPreviewSvg } from '../../art/ui';
import { G, SKIN_HINTS, SKIN_NAMES } from '../../i18n/he-game';
import { h, markup } from '../dom';
import { screenHeader } from '../components/panel';
import { defineScreen } from '../screen-kit';

const ALL_SKINS: SkinId[] = [
  'classic', 'explorer', 'knight', 'desert-runner', 'mountain-climber', 'miner', 'fire-hero', 'ninja', 'astronaut',
];

export const skinsScreen = defineScreen({
  name: 'skins',
  fullscreen: true,
  build(env) {
    const { ctx, el } = env;
    const grid = h('div', { class: 'skin-grid', testid: 'skin-grid' });
    const render = () => {
      const s = ctx.store.get();
      grid.replaceChildren(...ALL_SKINS.map((id) => {
        const owned = s.skins.includes(id);
        const wearing = s.profile.skin === id;
        return h('button', {
          type: 'button',
          class: ['skin', owned ? 'skin-owned' : 'skin-locked', wearing && 'skin-wearing'],
          testid: `skin-${id}`,
          disabled: !owned,
          'aria-label': SKIN_NAMES[id],
          onclick: () => {
            if (!owned) return;
            ctx.store.update((st) => { st.profile.skin = id; });
            ctx.world.setAvatarSkin(id);
            ctx.audio.sfx('unlock');
            ctx.toast(G.skins.changed);
            render();
          },
        },
          markup(skinPreviewSvg(id), 'skin-art'),
          h('div', { class: 'skin-name' }, SKIN_NAMES[id]),
          h('div', { class: 'skin-note' }, wearing ? G.skins.wearing : owned ? G.skins.wear : SKIN_HINTS[id]),
        );
      }));
    };
    el.append(screenHeader(G.skins.title, () => { void ctx.router.back(); }), grid);
    render();
  },
});
