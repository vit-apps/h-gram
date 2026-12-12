import { ACHIEVEMENTS, ACHIEVEMENT_ORDER, G } from '../../i18n/he-game';
import { h } from '../dom';
import { screenHeader } from '../components/panel';
import { defineScreen } from '../screen-kit';

export const achievementsScreen = defineScreen({
  name: 'achievements',
  fullscreen: true,
  build(env) {
    const { ctx, el } = env;
    const s = ctx.store.get();
    const earned = ACHIEVEMENT_ORDER.filter((id) => s.achievements[id] !== undefined);
    el.append(
      screenHeader(G.achievements.title, () => { void ctx.router.back(); }),
      h('p', { class: 'lead', testid: 'achievement-count' }, G.achievements.earned(earned.length, ACHIEVEMENT_ORDER.length)),
      h('div', { class: 'ach-grid', testid: 'achievement-grid' }, ACHIEVEMENT_ORDER.map((id) => {
        const a = ACHIEVEMENTS[id];
        const got = s.achievements[id] !== undefined;
        return h('div', { class: ['ach', got ? 'ach-got' : 'ach-locked'], testid: `ach-${id}`, 'data-earned': String(got) },
          h('div', { class: 'ach-icon', 'aria-hidden': 'true' }, got ? a.icon : '🔒'),
          h('div', { class: 'ach-name' }, a.name),
          h('div', { class: 'ach-desc' }, got ? a.desc : G.achievements.locked),
        );
      })),
    );
  },
});
