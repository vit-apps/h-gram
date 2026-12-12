/** parent-guide: renders GUIDE_SECTIONS. */
import { HE_PARENT as T } from '../../../i18n/he-parent';
import { GUIDE_SECTIONS } from './guide-content';
import { h, parentScreen, topBar } from './parent-dom';

export const guideScreen = parentScreen(({ el, ctx }) => {
  el.append(
    topBar(T.guide.title, T.common.backToParents, () => void ctx.router.go('parent-home')),
    h('main', { class: 'pa-main' },
      ...GUIDE_SECTIONS.map((sec, i) =>
        h('article', { class: 'pa-panel pa-guide-sec', 'data-testid': `guide-sec-${i}` },
          h('h2', { class: 'pa-h2' }, sec.title),
          ...sec.body.split(/\n{1,}/).map((para) => h('p', { class: 'pa-text' }, para)),
        )),
    ),
  );
});
