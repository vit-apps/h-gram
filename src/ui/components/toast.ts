import { h } from '../dom';

const MAX_VISIBLE = 3;
const MAX_QUEUED = 5;
/** A toast that waited longer than this for an exercise to close is no longer news. */
const STALE_MS = 8000;

interface Pending { text: string; ms: number; at: number }
const queues = new WeakMap<HTMLElement, Pending[]>();
/** Roots that have toasts waiting (so a release can flush them without knowing the root). */
const waiting = new Set<HTMLElement>();
/** Open holds: while > 0 every toast waits, whatever is on screen (a round summary, a celebration). */
let holds = 0;

/** True while an exercise overlay is on screen (and not already fading out). */
function exerciseOpen(root: HTMLElement): boolean {
  if (holds > 0) return true;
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
    waiting.add(root);
    return;
  }
  present(root, text, ms);
}

/** Show the toasts that were held back during an exercise (call after the overlay closes). */
export function flushToasts(root: HTMLElement): void {
  const q = queues.get(root);
  if (!q || q.length === 0 || exerciseOpen(root)) return;
  queues.delete(root);
  waiting.delete(root);
  const now = Date.now();
  for (const p of q) if (now - p.at <= STALE_MS) present(root, p.text, p.ms);
}

/**
 * Hold every toast back (they queue, none is shown) until the matching `releaseToasts`. A math round holds them
 * from the first exercise to the closing of its summary, so a level-up or an achievement never covers the show.
 */
export function holdToasts(): void {
  holds += 1;
}

/**
 * Close one hold. When the last one closes, the queued toasts are shown (fresh, never stale), except those
 * `drop` rejects: the summary says the level-up itself, so its toast would only repeat it.
 */
export function releaseToasts(opts: { drop?: (text: string) => boolean } = {}): void {
  holds = Math.max(0, holds - 1);
  if (holds > 0) return;
  const now = Date.now();
  for (const root of [...waiting]) {
    const q = (queues.get(root) ?? []).filter((p) => !opts.drop?.(p.text)).map((p) => ({ ...p, at: now }));
    if (q.length === 0) {
      queues.delete(root);
      waiting.delete(root);
    } else {
      queues.set(root, q);
      flushToasts(root);
    }
  }
}

/** Test seam: forget every hold and queue. */
export function resetToastHolds(): void {
  holds = 0;
  waiting.clear();
}
