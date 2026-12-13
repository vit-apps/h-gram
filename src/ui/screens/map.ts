/** World map: the six biomes as a path. Tap an unlocked one to make it the current biome. */
import { BIOME_BLURB, BIOME_NAMES, G } from '../../i18n/he-game';
import { h } from '../dom';
import { screenHeader } from '../components/panel';
import { biomeBossProgress } from '../format';
import { BOSS_BY_BIOME } from '../flow';
import { defineScreen } from '../screen-kit';

const BIOME_ICON = { meadow: '🌿', forest: '🌲', desert: '🏜', mountains: '🏔', caves: '🕳', fire: '🔥' } as const;

export const mapScreen = defineScreen({
  name: 'map',
  fullscreen: true,
  build(env) {
    const { ctx, el } = env;
    const list = h('div', { class: 'biome-list', testid: 'biome-list' });
    const render = () => {
      const s = ctx.store.get();
      const biomes = [...ctx.content.biomes()].sort((a, b) => a.order - b.order);
      list.replaceChildren(...biomes.map((b) => {
        const unlocked = s.biomes.unlocked.includes(b.id);
        const current = s.biomes.current === b.id;
        const beaten = s.biomes.bossesBeaten.includes(b.id);
        const prog = biomeBossProgress(ctx.content.all(), s, ctx.content.biomes(), b.id);
        return h('button', {
          type: 'button',
          class: ['biome', `biome-${b.id}`, unlocked ? 'biome-open' : 'biome-closed', current && 'biome-current'],
          testid: `biome-${b.id}`,
          'data-boss': BOSS_BY_BIOME[b.id],
          onclick: () => {
            if (!unlocked) { ctx.toast(G.map.lockedToast); return; }
            if (!current) {
              ctx.store.update((st) => { st.biomes.current = b.id; });
              ctx.audio.sfx('unlock');
              ctx.toast(G.map.switched(BIOME_NAMES[b.id]));
              render();
            }
          },
        },
          h('div', { class: 'biome-icon', 'aria-hidden': 'true' }, unlocked ? BIOME_ICON[b.id] : '🔒'),
          h('div', { class: 'biome-info' },
            h('div', { class: 'biome-name pixel' }, BIOME_NAMES[b.id]),
            h('div', { class: 'biome-blurb' }, BIOME_BLURB[b.id]),
            unlocked
              ? h('div', { class: 'biome-bar', 'aria-label': G.map.words(prog.ready, prog.needed) },
                  h('i', { style: { width: `${Math.round(prog.pct * 100)}%` } }))
              : null,
            unlocked ? h('div', { class: 'biome-words' }, G.map.words(prog.ready, prog.needed)) : null,
          ),
          h('div', { class: 'biome-tag' },
            current ? h('span', { class: 'chip chip-good' }, G.map.current) : null,
            beaten ? h('span', { class: 'chip' }, `🏆 ${G.map.bossBeaten}`) : null,
            !unlocked ? h('span', { class: 'chip' }, G.map.locked) : null,
          ),
        );
      }));
    };
    el.append(screenHeader(G.map.title, () => { void ctx.router.go('world'); }), list);
    render();
  },
});
