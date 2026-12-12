#!/usr/bin/env node
/**
 * docs/preview/ -> docs/ (the live game). Idempotent.
 *
 * Kept as they are: docs/guide/, docs/preview/, docs/.nojekyll (and CNAME).
 * Everything else directly in docs/ is replaced by the contents of
 * docs/preview/ (so files removed in the new build disappear from live too).
 * Writes docs/version.json = the preview's version.json + promotedAt.
 * Running it twice in a row leaves the files byte-identical.
 *
 * Only run after the user has approved the preview.
 */
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const docs = join(root, 'docs');
const preview = join(docs, 'preview');
const KEEP = new Set(['guide', 'preview', '.nojekyll', 'CNAME']);

if (!existsSync(join(preview, 'index.html')) || !existsSync(join(preview, 'version.json'))) {
  console.error('docs/preview/ is missing or incomplete: run `npm run build:preview` first.');
  process.exit(1);
}

const previewVersion = JSON.parse(await readFile(join(preview, 'version.json'), 'utf8'));

// keep the previous promotedAt if this exact build is already live (idempotent)
let promotedAt = new Date().toISOString();
try {
  const live = JSON.parse(await readFile(join(docs, 'version.json'), 'utf8'));
  if (live.buildId === previewVersion.buildId && live.commit === previewVersion.commit && live.promotedAt) {
    promotedAt = live.promotedAt;
  }
} catch { /* first promotion */ }

await mkdir(docs, { recursive: true });
for (const entry of await readdir(docs)) {
  if (KEEP.has(entry)) continue;
  await rm(join(docs, entry), { recursive: true, force: true });
  console.log(`removed  docs/${entry}`);
}

for (const entry of await readdir(preview)) {
  await cp(join(preview, entry), join(docs, entry), { recursive: true });
  console.log(`copied   docs/preview/${entry} -> docs/${entry}`);
}

await writeFile(join(docs, 'version.json'), JSON.stringify({ ...previewVersion, promotedAt }, null, 2) + '\n');
console.log(`wrote    docs/version.json (build ${previewVersion.buildId}, promoted ${promotedAt})`);

if (!existsSync(join(docs, '.nojekyll'))) {
  await writeFile(join(docs, '.nojekyll'), '');
  console.log('created  docs/.nojekyll');
}
console.log(`promote: live is now ${previewVersion.commit}. docs/guide/ and docs/preview/ untouched. Nothing was committed or pushed.`);
