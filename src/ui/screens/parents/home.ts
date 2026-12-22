/** parent-home: entry cards, a small summary and the no-voice notice. */
import type { ScreenId } from '../../../app/contracts';
import { HE_PARENT as T } from '../../../i18n/he-parent';
import { MATH_PARENT } from '../../../i18n/math/parent';
import { h, parentScreen } from './parent-dom';

export const homeScreen = parentScreen(({ el, ctx }) => {
  const st = ctx.store.get();
  const lists = st.parentLists;
  const active = lists.filter((l) => l.active).length;

  const card = (icon: string, title: string, sub: string, screen: ScreenId, testid: string) =>
    h('button', { class: 'pa-card', type: 'button', 'data-testid': testid, onclick: () => void ctx.router.go(screen) },
      h('span', { class: 'pa-card-icon', 'aria-hidden': 'true' }, icon),
      h('span', { class: 'pa-card-text' }, h('strong', { class: 'pa-card-title' }, title), h('span', { class: 'pa-card-sub' }, sub)),
      h('span', { class: 'pa-card-arrow', 'aria-hidden': 'true' }, '‹'),
    );

  el.append(
    h('header', { class: 'pa-bar' },
      h('button', { class: 'pa-btn pa-btn-back', type: 'button', 'data-testid': 'home-exit', onclick: () => void ctx.router.go('world') },
        h('span', { class: 'pa-arrow', 'aria-hidden': 'true' }, '→'), h('span', null, T.common.backToGame)),
      h('h1', { class: 'pa-title' }, T.home.title),
    ),
    h('main', { class: 'pa-main' },
      h('p', { class: 'pa-text pa-sub' }, T.home.subtitle),
      !ctx.tts.available() && h('div', { class: 'pa-notice pa-notice-warn', role: 'status', 'data-testid': 'home-no-voice' },
        h('strong', null, T.home.noVoiceTitle), h('span', null, T.home.noVoice)),
      h('nav', { class: 'pa-cards' },
        card('📋', T.home.cardLists, T.home.cardListsSub(lists.length, active), 'parent-lists', 'home-lists'),
        card('📊', T.home.cardProgress, T.home.cardProgressSub(st.stats.streakDays), 'parent-progress', 'home-progress'),
        card('🔢', MATH_PARENT.card.title, MATH_PARENT.card.sub, 'parent-math', 'home-math'),
        card('⚙️', T.home.cardSettings, T.home.cardSettingsSub, 'parent-settings', 'home-settings'),
        card('📖', T.home.cardGuide, T.home.cardGuideSub, 'parent-guide', 'home-guide'),
      ),
    ),
  );
});
