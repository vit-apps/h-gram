import { h, markup } from '../dom';

export type ButtonVariant = 'stone' | 'green' | 'red' | 'gold' | 'dark';

export interface ButtonOpts {
  label?: string;
  /** Emoji or short glyph shown above/before the label. */
  icon?: string;
  /** Trusted SVG markup shown as the icon (art). */
  svg?: string;
  variant?: ButtonVariant;
  big?: boolean;
  /** Stack icon over label (HUD tiles). */
  stacked?: boolean;
  testid: string;
  aria?: string;
  disabled?: boolean;
  onClick?: (ev: MouseEvent) => void;
}

/** Chunky beveled stone-grey button. Min tap size 48px comes from CSS (.btn). */
export function stoneButton(opts: ButtonOpts): HTMLButtonElement {
  const btn = h('button', {
    type: 'button',
    class: ['btn', `btn-${opts.variant ?? 'stone'}`, opts.big && 'btn-big', opts.stacked && 'btn-stacked'],
    testid: opts.testid,
    'aria-label': opts.aria ?? opts.label,
    disabled: opts.disabled,
  });
  if (opts.svg) btn.appendChild(markup(opts.svg, 'btn-ico'));
  else if (opts.icon) btn.appendChild(h('span', { class: 'btn-ico', 'aria-hidden': 'true' }, opts.icon));
  if (opts.label) btn.appendChild(h('span', { class: 'btn-label' }, opts.label));
  if (opts.onClick) btn.addEventListener('click', opts.onClick);
  return btn;
}

export function setDisabled(btn: HTMLButtonElement, disabled: boolean): void {
  btn.disabled = disabled;
  btn.classList.toggle('is-disabled', disabled);
}
