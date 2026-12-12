import { h } from '../dom';

const MAX_VISIBLE = 3;

/** Short Hebrew toast, stacked at the top of `root`. Never blocks taps. */
export function showToast(root: HTMLElement, text: string, ms = 2400): void {
  let host = root.querySelector<HTMLElement>(':scope > .toast-host');
  if (!host) {
    host = h('div', { class: 'toast-host', 'aria-live': 'polite' });
    root.appendChild(host);
  }
  const toast = h('div', { class: 'toast', testid: 'toast', role: 'status' }, text);
  host.appendChild(toast);
  while (host.children.length > MAX_VISIBLE) host.firstElementChild?.remove();
  setTimeout(() => {
    toast.classList.add('toast-out');
    setTimeout(() => toast.remove(), 300);
  }, ms);
}
