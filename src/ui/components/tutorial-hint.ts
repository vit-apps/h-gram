/** The first-steps hint chip (ADR-0043): one short instruction and a skip button. */
import { G } from '../../i18n/he-game';
import { h } from '../dom';

export type TutorialStepId = 'walk' | 'ring';

export interface TutorialHint {
  el: HTMLElement;
  /** Show the text of this step (null hides the chip). */
  set(step: TutorialStepId | null): void;
  /** Hide without changing the saved step (a fight or an overlay is on screen). */
  setHidden(hidden: boolean): void;
}

export function createTutorialHint(onSkip: () => void): TutorialHint {
  const text = h('span', { class: 'tut-text' });
  const skip = h('button', {
    type: 'button', class: 'tut-skip', testid: 'tutorial-skip', 'aria-label': G.tutorial.skipAria, onclick: () => onSkip(),
  }, h('span', { 'aria-hidden': 'true' }, '✕'));
  const el = h('div', { class: 'tutorial-hint', testid: 'tutorial-hint', role: 'status', hidden: true },
    h('span', { class: 'tut-ico', 'aria-hidden': 'true' }, '👆'), text, skip);
  let step: TutorialStepId | null = null;
  let hiddenByScreen = false;
  const apply = (): void => { el.hidden = step === null || hiddenByScreen; };
  return {
    el,
    set(next) {
      step = next;
      if (next) {
        text.textContent = G.tutorial[next];
        el.dataset.step = next;
      } else {
        delete el.dataset.step;
      }
      apply();
    },
    setHidden(hidden) {
      hiddenByScreen = hidden;
      apply();
    },
  };
}
