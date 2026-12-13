/*
 * h-gram service worker (plain JS, no build step).
 *
 *  - Same-scope assets: cache-first (hashed build files never change).
 *  - index.html / navigations / version.json: network-first with a short
 *    timeout, falling back to the cached copy (so a weak connection never
 *    blocks the game, and updates arrive as soon as the network answers).
 *  - Requests outside this worker's own directory are ignored, and so are
 *    /preview/ and /guide/ below it (the live SW must never touch them).
 *  - The cache name carries the build id that scripts/publish-preview.mjs
 *    substitutes for the placeholder below (commit hash + timestamp).
 *  - Install pre-caches the app shell (index.html and everything it, and the
 *    scripts/styles it loads, reference), so the game works offline after the
 *    first visit. The OCR files (~4 MB core + model) are NOT pre-cached; they
 *    are cached the first time the parents' photo screen needs them, in a
 *    cache that survives builds.
 */

const BUILD_ID = 'cfacf1e-dirty-20261213224546';

// BEGIN shouldHandle (mirrored from src/platform/sw-scope.ts: keep identical, a unit test checks it)
const EXCLUDED_DIRS = ['preview', 'guide'];

function shouldHandle(requestUrl, scopeUrl) {
  let req;
  let scope;
  try {
    req = new URL(requestUrl);
    scope = new URL(scopeUrl);
  } catch {
    return false;
  }
  if (req.origin !== scope.origin) return false;
  const scopeDir = scope.pathname.replace(/[^/]*$/, '');
  if (!req.pathname.startsWith(scopeDir)) return false;
  const rest = req.pathname.slice(scopeDir.length);
  const scopeName = scopeDir.split('/').filter(Boolean).pop();
  for (const name of EXCLUDED_DIRS) {
    if (name === scopeName) continue; // the scope itself is that directory
    if (rest === name || rest.startsWith(name + '/')) return false;
  }
  return true;
}
// END shouldHandle

const SCOPE = self.registration.scope;
const SCOPE_PATH = new URL(SCOPE).pathname;
// The live and preview workers share one origin, hence one CacheStorage:
// every cache name starts with the worker's own scope path.
const CACHE_PREFIX = 'hgram:' + SCOPE_PATH + ':';
const CACHE = CACHE_PREFIX + BUILD_ID;
const OCR_CACHE = CACHE_PREFIX + 'ocr';
const NETWORK_TIMEOUT_MS = 3500;
const SHELL_EXTRAS = ['manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

const isOcr = (url) => url.pathname.startsWith(new URL('ocr/', SCOPE).pathname);
const isNetworkFirst = (url) =>
  url.pathname.endsWith('/version.json') || url.pathname.endsWith('/index.html') ||
  url.pathname === new URL(SCOPE).pathname;

// ───────────── install: pre-cache the app shell ─────────────

/** Local file references inside html/js/css (best effort; misses are cached at runtime). */
function referencedUrls(text, baseUrl, kind) {
  const found = new Set();
  const add = (ref) => {
    if (!ref || ref.startsWith('data:') || ref.startsWith('#')) return;
    // a reference may be relative to the file or (bundler maps) to the app root
    found.add(new URL(ref, baseUrl).href);
    if (kind !== 'html') found.add(new URL(ref, SCOPE).href);
  };
  if (kind === 'html') {
    for (const m of text.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/g)) add(m[1]);
  } else if (kind === 'css') {
    for (const m of text.matchAll(/url\(\s*["']?([^)"']+)["']?\s*\)/g)) add(m[1]);
  } else {
    for (const m of text.matchAll(/["'`]((?:\.{1,2}\/|assets\/)[\w./-]+\.(?:js|css|woff2?))["'`]/g)) add(m[1]);
  }
  return [...found];
}

async function precache() {
  const cache = await caches.open(CACHE);
  const indexRes = await fetch(new Request(SCOPE, { cache: 'reload' }));
  if (!indexRes.ok) throw new Error('index not available');
  await cache.put(SCOPE, indexRes.clone());

  const seen = new Set([SCOPE]);
  const queue = referencedUrls(await indexRes.text(), SCOPE, 'html');
  for (const extra of SHELL_EXTRAS) queue.push(new URL(extra, SCOPE).href);

  while (queue.length > 0) {
    const href = queue.shift();
    if (seen.has(href)) continue;
    seen.add(href);
    const url = new URL(href);
    if (!shouldHandle(href, SCOPE) || isOcr(url) || url.pathname.endsWith('/sw.js')) continue;
    try {
      const res = await fetch(href);
      if (!res.ok) continue;
      await cache.put(href, res.clone());
      const path = url.pathname;
      const kind = path.endsWith('.js') ? 'js' : path.endsWith('.css') ? 'css' : null;
      if (kind) queue.push(...referencedUrls(await res.text(), href, kind));
    } catch {
      /* a missing optional file must not fail the install */
    }
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

// ───────────── activate: drop old builds of THIS scope only ─────────────

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((n) => n.startsWith(CACHE_PREFIX) && n !== CACHE && n !== OCR_CACHE)
          .map((n) => caches.delete(n)),
      );
      await self.clients.claim();
    })(),
  );
});

// ───────────── fetch ─────────────

async function networkFirst(request, key) {
  const cache = await caches.open(CACHE);
  const net = fetch(request).then(async (res) => {
    if (res.ok && res.type === 'basic' && !res.redirected) await cache.put(key, res.clone());
    return res;
  });
  net.catch(() => undefined); // avoid an unhandled rejection after a timeout fallback
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), NETWORK_TIMEOUT_MS);
  });
  try {
    return await Promise.race([net, timeout]);
  } catch {
    const hit = await cache.match(key);
    if (hit) return hit;
    return net; // nothing cached: wait for the network (rejects if offline)
  } finally {
    clearTimeout(timer);
  }
}

async function cacheFirst(request, url) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.type === 'basic') {
    const cache = await caches.open(isOcr(url) ? OCR_CACHE : CACHE);
    await cache.put(request, res.clone());
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !shouldHandle(request.url, SCOPE)) return;
  const url = new URL(request.url);
  if (request.mode === 'navigate') {
    // every launch is the same single page, whatever the query string
    const isRoot = isNetworkFirst(url);
    event.respondWith(networkFirst(request, isRoot ? SCOPE : request));
  } else if (isNetworkFirst(url)) {
    event.respondWith(networkFirst(request, request));
  } else {
    event.respondWith(cacheFirst(request, url));
  }
});
