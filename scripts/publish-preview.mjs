#!/usr/bin/env node
/**
 * dist/ -> docs/preview/  (idempotent; safe to run repeatedly)
 *
 *  1. docs/preview/ is removed and recreated from dist/ (nothing stale survives).
 *  2. docs/preview/sw.js: the __BUILD_ID__ placeholder becomes
 *     "<commit>-<UTC timestamp>", so every publish gets its own cache.
 *  3. docs/preview/version.json = { commit, builtAt, buildId }.
 *  4. docs/.nojekyll is ensured. docs/index.html, docs/guide/ and the live
 *     files in docs/ are never touched.
 *
 * Usage: node scripts/publish-preview.mjs   (after `npm run build`)
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const docs = join(root, 'docs');
const target = join(docs, 'preview');
const PLACEHOLDER = '__BUILD_ID__';

function git(...args) {
  try {
    return execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return null;
  }
}

async function countFiles(dir) {
  let n = 0;
  for (const e of await readdir(dir, { withFileTypes: true })) {
    n += e.isDirectory() ? await countFiles(join(dir, e.name)) : 1;
  }
  return n;
}

if (!existsSync(join(dist, 'index.html'))) {
  console.error('dist/index.html not found: run `npm run build` first.');
  process.exit(1);
}

const commit = (git('rev-parse', '--short', 'HEAD') ?? 'nogit') + (git('status', '--porcelain', '--', '.', ':!docs') ? '+dirty' : '');
const now = new Date();
const builtAt = now.toISOString();
const stamp = builtAt.replace(/[-:T]/g, '').slice(0, 14); // YYYYMMDDHHMMSS (UTC)
const buildId = `${commit.replace('+dirty', '-dirty')}-${stamp}`;

console.log(`publish-preview: commit ${commit}, build id ${buildId}`);

if (existsSync(target)) {
  await rm(target, { recursive: true, force: true });
  console.log(`removed  ${target}`);
}
await mkdir(target, { recursive: true });
await cp(dist, target, { recursive: true });
console.log(`copied   dist/ -> docs/preview/ (${await countFiles(target)} files)`);

const swPath = join(target, 'sw.js');
if (existsSync(swPath)) {
  const sw = await readFile(swPath, 'utf8');
  if (!sw.includes(PLACEHOLDER)) {
    console.error(`${PLACEHOLDER} not found in dist/sw.js: the service worker would never refresh its cache.`);
    process.exit(1);
  }
  await writeFile(swPath, sw.split(PLACEHOLDER).join(buildId));
  console.log(`stamped  docs/preview/sw.js with ${buildId}`);
} else {
  console.warn('warning: dist/sw.js is missing (public/sw.js not built?)');
}

await writeFile(join(target, 'version.json'), JSON.stringify({ commit, builtAt, buildId }, null, 2) + '\n');
console.log('wrote    docs/preview/version.json');

const nojekyll = join(docs, '.nojekyll');
if (!existsSync(nojekyll)) {
  await writeFile(nojekyll, '');
  console.log('created  docs/.nojekyll');
}

const size = (await readdir(target, { recursive: true }))
  .map((f) => join(target, f));
let bytes = 0;
for (const f of size) { const s = await stat(f); if (s.isFile()) bytes += s.size; }
console.log(`done     docs/preview/ is ${(bytes / 1024 / 1024).toFixed(1)} MB. Nothing was committed or pushed.`);
