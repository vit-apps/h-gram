/**
 * Which requests a service worker may touch.
 *
 * The live game (`/h-gram/`), the preview (`/h-gram/preview/`) and the parent
 * guide (`/h-gram/guide/`) share one origin. The live SW's scope technically
 * covers /preview/ and /guide/, so it must ignore them, otherwise it would
 * serve (and cache) the wrong build.
 *
 * KEEP IN SYNC: public/sw.js carries a verbatim copy of the function between
 * the BEGIN/END markers; tests/unit/platform/sw-scope.test.ts fails on drift.
 * The marked region must stay valid plain JS once the type annotations are removed.
 */

// BEGIN shouldHandle (mirrored in public/sw.js)
const EXCLUDED_DIRS = ['preview', 'guide'];

export function shouldHandle(requestUrl: string, scopeUrl: string): boolean {
  let req: URL;
  let scope: URL;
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
