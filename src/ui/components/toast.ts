import { h } from '../dom';

const MAX_VISIBLE = 3;
const MAX_QUEUED = 3;
/** A toast that waited longer than this for an exercise to close is no longer news. */
const STALE_MS = 8000;

interface Pending { text: string; ms: number; at: number }
const queues = new WeakMap<HTMLElement, Pending[]>();

/** True while an exercise overlay is on screen (and not already fading out). */
function exerciseOpen(root: HTMLElement): boolean {
  return root.querySelector(':scope > .ex-overlay:not(.ex-out)') !== null;
}

function present(root: HTMLElement, text: string, ms: number): void {
  let host = root.querySelector<HTMLElement>(':scope > .toast-host');
  if (!host) {
    host = h('div', { class: 'toast-host', 'aria-live': 'polite' });
    root.appendChild(host);
  }
  // the same message never stacks: it replaces the copy that is still showing
  for (const old of Array.from(host.children)) {
    // a toast that is already fading out is dropped at once so it never shows through the new one
    if (old.textContent === text || old.classList.contains('toast-out')) old.remove();
  }
  const toast = h('div', { class: 'toast', testid: 'toast', role: 'status' }, text);
  host.appendChild(toast);
  while (host.children.length > MAX_VISIBLE) host.firstElementChild?.remove();
  setTimeout(() => {
    toast.classList.add('toast-out');
    setTimeout(() => toast.remove(), 300);
  }, ms);
}

/**
 * Short Hebrew toast, stacked at the bottom of `root` above the hotbar. Never blocks taps.
 * While an exercise is open the toast waits in a queue: it must never cover the prompt,
 * the hint or the hear button. `flushToasts` shows the queue once the exercise is closed.
 */
export function showToast(root: HTMLElement, text: string, ms = 2400): void {
  if (exerciseOpen(root)) {
    const q = queues.get(root) ?? [];
    if (!q.some((p) => p.text === text)) q.push({ text, ms, at: Date.now() });
    while (q.length > MAX_QUEUED) q.shift();
    queues.set(root, q);
    return;
  }
  present(root, text, ms);
}

/** Show the toasts that were held back during an exercise (call after the overlay closes). */
export function flushToasts(root: HTMLElement): void {
  const q = queues.get(root);
  if (!q || q.length === 0 || exerciseOpen(root)) return;
  queues.delete(root);
  const now = Date.now();
  for (const p of q) if (now - p.at <= STALE_MS) present(root, p.text, p.ms);
}
