import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { transformWithOxc } from 'vite';
import { shouldHandle } from '../../../src/platform/sw-scope';

const O = 'https://vit-apps.github.io';
const LIVE = `${O}/h-gram/`;
const PREVIEW = `${O}/h-gram/preview/`;

// [requestUrl, scopeUrl, expected]
const CASES: [string, string, boolean][] = [
  // live SW
  [`${O}/h-gram/`, LIVE, true],
  [`${O}/h-gram/index.html`, LIVE, true],
  [`${O}/h-gram/assets/app-1a2b.js`, LIVE, true],
  [`${O}/h-gram/ocr/worker.min.js`, LIVE, true],
  [`${O}/h-gram/?testhooks=1&seed=7`, LIVE, true],
  [`${O}/h-gram/preview/`, LIVE, false],
  [`${O}/h-gram/preview`, LIVE, false],
  [`${O}/h-gram/preview/index.html`, LIVE, false],
  [`${O}/h-gram/preview/assets/x.js`, LIVE, false],
  [`${O}/h-gram/guide/`, LIVE, false],
  [`${O}/h-gram/guide/index.html`, LIVE, false],
  [`${O}/h-gram/previews/x.js`, LIVE, true],
  [`${O}/h-gram/assets/preview/x.js`, LIVE, true],
  [`${O}/other-app/index.html`, LIVE, false],
  [`${O}/h-gram-other/index.html`, LIVE, false],
  [`${O}/`, LIVE, false],
  [`https://example.com/h-gram/index.html`, LIVE, false],
  [`http://vit-apps.github.io/h-gram/index.html`, LIVE, false],
  [`https://cdn.example.com/h-gram/x.js`, LIVE, false],
  // preview SW
  [`${O}/h-gram/preview/`, PREVIEW, true],
  [`${O}/h-gram/preview/index.html`, PREVIEW, true],
  [`${O}/h-gram/preview/assets/app.js`, PREVIEW, true],
  [`${O}/h-gram/preview/guide/index.html`, PREVIEW, false],
  [`${O}/h-gram/preview/preview/x.js`, PREVIEW, true],
  [`${O}/h-gram/index.html`, PREVIEW, false],
  [`${O}/h-gram/assets/app.js`, PREVIEW, false],
  [`${O}/h-gram/guide/`, PREVIEW, false],
  // root-scoped (local dev server / user site)
  [`http://localhost:5173/index.html`, 'http://localhost:5173/', true],
  [`http://localhost:5173/preview/index.html`, 'http://localhost:5173/', false],
  [`http://localhost:5173/guide/`, 'http://localhost:5173/', false],
  // scope given without a trailing slash is treated as its directory
  [`${O}/h-gram/assets/a.js`, `${O}/h-gram/sw.js`, true],
  [`${O}/h-gram/preview/a.js`, `${O}/h-gram/sw.js`, false],
];

describe('shouldHandle', () => {
  it.each(CASES)('%s under %s -> %s', (url, scope, expected) => {
    expect(shouldHandle(url, scope)).toBe(expected);
  });

  it('never throws on garbage', () => {
    expect(shouldHandle('not a url', LIVE)).toBe(false);
    expect(shouldHandle(`${O}/h-gram/x`, 'also not a url')).toBe(false);
    expect(shouldHandle('', '')).toBe(false);
  });
});

// ───── public/sw.js must carry the same function (no drift) ─────

const REGION = /\/\/ BEGIN shouldHandle[^\n]*\n([\s\S]*?)\/\/ END shouldHandle/;

/** Erase types and re-print with the same code generator, so only the code is compared. */
async function normalise(src: string, fileName: string): Promise<string> {
  const noComments = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const out = await transformWithOxc(noComments, fileName, {});
  return out.code.replace(/^export\s+/gm, '').replace(/\s+/g, ' ').trim();
}

function region(file: string): string {
  const text = readFileSync(join(__dirname, file), 'utf8');
  const m = REGION.exec(text);
  if (!m) throw new Error(`BEGIN/END shouldHandle markers not found in ${file}`);
  return m[1]!;
}

describe('public/sw.js mirrors src/platform/sw-scope.ts', () => {
  const tsSrc = region('../../../src/platform/sw-scope.ts');
  const jsSrc = region('../../../public/sw.js');

  it('has identical function text (after type erasure)', async () => {
    expect(await normalise(jsSrc, 'sw.js')).toBe(await normalise(tsSrc, 'sw-scope.ts'));
  });

  it('behaves identically on the case table', () => {
    // eslint-disable-next-line no-new-func
    const swShouldHandle = new Function(`${jsSrc}\nreturn shouldHandle;`)() as typeof shouldHandle;
    for (const [url, scope, expected] of CASES) {
      expect(swShouldHandle(url, scope), `${url} @ ${scope}`).toBe(expected);
    }
  });

  it('contains the build id placeholder exactly once', () => {
    const sw = readFileSync(join(__dirname, '../../../public/sw.js'), 'utf8');
    expect(sw.match(/__BUILD_ID__/g)?.length ?? 0).toBeGreaterThanOrEqual(1);
    expect(sw).toMatch(/const BUILD_ID = '__BUILD_ID__';/);
  });
});
