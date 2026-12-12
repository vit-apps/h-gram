/**
 * Registers the service worker (public/sw.js). It is relative to the page, so
 * the same build works at /h-gram/ (live) and /h-gram/preview/ (preview): each
 * gets a worker scoped to its own directory.
 * Skipped in dev (stale caches make development confusing) and when the
 * browser has no service workers. Never throws.
 */
import type { Channel } from '../core/types';

export function registerSw(channel: Channel): void {
  if (channel === 'dev') return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const register = () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      /* offline support is a bonus: the game works without it */
    });
  };
  if (typeof document !== 'undefined' && document.readyState !== 'complete') {
    window.addEventListener('load', register, { once: true });
  } else {
    register();
  }
}
