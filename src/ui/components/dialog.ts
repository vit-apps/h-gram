import { h } from '../dom';
import type { Child } from '../dom';
import { stoneButton } from './button';
import type { ButtonVariant } from './button';

export interface DialogButton {
  id: string;
  label: string;
  variant?: ButtonVariant;
  testid: string;
}

export interface DialogOpts {
  title: string;
  /** Free-form body (text or nodes). */
  body?: Child;
  buttons: DialogButton[];
  testid?: string;
  /** Extra class, e.g. 'dialog-gold'. */
  cls?: string;
}

/** Modal panel over `root`. Resolves with the pressed button id and removes itself. */
export function showDialog(root: HTMLElement, opts: DialogOpts): Promise<string> {
  return new Promise((resolve) => {
    const panel = h('div', { class: ['dialog', opts.cls], role: 'dialog', 'aria-modal': 'true', testid: opts.testid ?? 'dialog' },
      h('h2', { class: 'dialog-title pixel' }, opts.title),
      opts.body !== undefined ? h('div', { class: 'dialog-body' }, opts.body) : null,
      h('div', { class: 'dialog-actions' },
        opts.buttons.map((b) =>
          stoneButton({
            label: b.label,
            variant: b.variant ?? 'stone',
            testid: b.testid,
            big: true,
            onClick: () => {
              // the fade-out must not leave a second copy of the dialog findable (and tappable) in the DOM
              scrim.style.pointerEvents = 'none';
              scrim.querySelectorAll('[data-testid]').forEach((n) => n.removeAttribute('data-testid'));
              scrim.classList.add('scrim-out');
              setTimeout(() => scrim.remove(), 180);
              resolve(b.id);
            },
          }),
        ),
      ),
    );
    const scrim = h('div', { class: 'scrim' }, panel);
    root.appendChild(scrim);
  });
}
