/**
 * Runtime channel. Decides which IndexedDB namespace is used (`hgram-<channel>`),
 * so the preview build never shares progress with the live game.
 *   path contains /preview/  -> preview
 *   localhost / 127.0.0.1    -> dev
 *   everything else          -> live
 */
import type { Channel } from '../core/types';

export function detectChannel(loc: Pick<Location, 'hostname' | 'pathname'>): Channel {
  const path = loc.pathname;
  if (path.includes('/preview/') || path.endsWith('/preview')) return 'preview';
  const host = loc.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1') return 'dev';
  return 'live';
}
