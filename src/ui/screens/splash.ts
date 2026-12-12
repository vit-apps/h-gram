import { logoSvg } from '../../art/ui';
import { G } from '../../i18n/he-game';
import { h, markup } from '../dom';
import { defineScreen } from '../screen-kit';

/** Logo and a tap-to-start (the tap also unlocks audio). */
export const splashScreen = defineScreen({
  name: 'splash',
  fullscreen: true,
  build(env) {
    const { ctx, el } = env;
    const go = () => {
      ctx.audio.unlock();
      ctx.audio.sfx('unlock');
      void ctx.router.go(ctx.store.get().profile.onboarded ? 'world' : 'onboarding');
    };
    el.append(
      h('button', { type: 'button', class: 'splash', testid: 'splash-start', 'aria-label': G.splash.tap, onclick: go },
        markup(logoSvg(), 'splash-logo'),
        h('h1', { class: 'pixel splash-title' }, G.appName),
        h('p', { class: 'splash-tag' }, G.tagline),
        h('p', { class: 'splash-tap' }, G.splash.tap),
      ),
    );
  },
});
