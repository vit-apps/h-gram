import { G } from '../../i18n/he-game';
import { h } from '../dom';
import type { Child } from '../dom';
import { stoneButton } from './button';

/** Screen header: back button at the inline start (right in RTL) and a pixel title. */
export function screenHeader(title: string, onBack: (() => void) | null, extra?: Child): HTMLElement {
  return h('header', { class: 'screen-header' },
    onBack
      ? stoneButton({ label: G.common.back, icon: '→', testid: 'back', onClick: onBack, aria: G.common.back })
      : null,
    h('h1', { class: 'screen-title pixel' }, title),
    extra ? h('div', { class: 'screen-header-extra' }, extra) : null,
  );
}

/** Dark translucent panel. */
export function panel(cls: string, ...children: Child[]): HTMLElement {
  return h('section', { class: ['panel', cls] }, ...children);
}
