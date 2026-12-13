import { logoSvg } from '../../art/ui';
import { G } from '../../i18n/he-game';
import { itemIcon } from '../components/icons';
import { h, markup } from '../dom';
import { defineScreen } from '../screen-kit';
import { blockTileUrl } from '../theme';

/** Full-bleed island scene with the logo and one huge "play" tap (the tap also unlocks audio). */
export const splashScreen = defineScreen({
  name: 'splash',
  fullscreen: true,
  build(env) {
    const { ctx, el } = env;
    const st = ctx.store.get();
    const go = () => {
      ctx.audio.unlock();
      ctx.audio.sfx('unlock');
      void ctx.router.go(ctx.store.get().profile.onboarded ? 'world' : 'onboarding');
    };
    const days = st.stats.streakDays;
    const ground = h('div', { class: 'splash-ground', 'aria-hidden': 'true' },
      h('div', { class: 'splash-grass' }),
      h('div', { class: 'splash-dirt' }),
    );
    ground.style.setProperty('--grass-tex', blockTileUrl('grass', 'top'));
    ground.style.setProperty('--dirt-tex', blockTileUrl('dirt', 'top'));
    const floaters = h('div', { class: 'splash-floaters', 'aria-hidden': 'true' },
      h('span', { class: 'splash-float f1' }, itemIcon('diamond')),
      h('span', { class: 'splash-float f2' }, itemIcon('emerald')),
      h('span', { class: 'splash-float f3' }, itemIcon('grass')),
      h('span', { class: 'splash-cloud c1' }),
      h('span', { class: 'splash-cloud c2' }),
      h('span', { class: 'splash-cloud c3' }),
    );
    el.append(
      h('button', { type: 'button', class: 'splash', testid: 'splash-start', 'aria-label': G.splash.tap, onclick: go },
        floaters,
        h('div', { class: 'splash-head' },
          markup(logoSvg(), 'splash-logo'),
          h('h1', { class: 'pixel splash-title' }, G.appName),
          h('p', { class: 'splash-tag' }, G.tagline),
        ),
        h('div', { class: 'splash-mid' },
          h('span', { class: 'splash-play pixel', 'aria-hidden': 'true' }, G.splash.tap),
          days >= 2 ? h('span', { class: 'chip chip-gold splash-streak', testid: 'splash-streak' }, `🔥 ${G.splash.streak(days)}`) : null,
        ),
        ground,
      ),
    );
  },
});
