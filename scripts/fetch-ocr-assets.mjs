#!/usr/bin/env node
/**
 * Stages the self-hosted OCR files into public/ocr/ (idempotent).
 *
 *  - worker.min.js            from node_modules/tesseract.js/dist
 *  - tesseract-core*-lstm.wasm.js (3 variants: plain, simd, relaxed-simd)
 *                             from node_modules/tesseract.js-core
 *  - heb.traineddata.gz       downloaded once (tessdata_fast, LSTM only)
 *
 * Why only the "-lstm" cores: recognizeHebrew() uses OEM 1 (LSTM only), and
 * tesseract.js 7 then loads tesseract-core[-simd|-relaxedsimd]-lstm.wasm.js
 * (the wasm is embedded in the .wasm.js file). The non-lstm cores (legacy
 * engine) and the separate .wasm files are never requested.
 *
 * Usage: node scripts/fetch-ocr-assets.mjs [--force]
 */
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, stat, writeFile, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'ocr');
const force = process.argv.includes('--force');

const TRAINEDDATA_URL =
  'https://github.com/naptha/tessdata/raw/gh-pages/4.0.0_fast/heb.traineddata.gz';

const copies = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
];

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;

async function sameFile(a, b) {
  if (!existsSync(b)) return false;
  const [sa, sb] = await Promise.all([stat(a), stat(b)]);
  if (sa.size !== sb.size) return false;
  const h = async (p) => createHash('sha1').update(await readFile(p)).digest('hex');
  return (await h(a)) === (await h(b));
}

await mkdir(outDir, { recursive: true });

for (const [from, to] of copies) {
  const src = join(root, from);
  const dst = join(outDir, to);
  if (!existsSync(src)) {
    console.error(`missing ${from}: run npm install first`);
    process.exit(1);
  }
  if (!force && (await sameFile(src, dst))) {
    console.log(`ok       ${to} (unchanged)`);
    continue;
  }
  await copyFile(src, dst);
  console.log(`copied   ${to} (${kb((await stat(dst)).size)})`);
}

const dataPath = join(outDir, 'heb.traineddata.gz');
const isValidGzip = async (p) => {
  try {
    const buf = await readFile(p);
    return buf.length > 100_000 && gunzipSync(buf).length > 100_000;
  } catch {
    return false;
  }
};

if (!force && existsSync(dataPath) && (await isValidGzip(dataPath))) {
  console.log(`ok       heb.traineddata.gz (already present, ${kb((await stat(dataPath)).size)})`);
} else {
  console.log(`download heb.traineddata.gz from ${TRAINEDDATA_URL}`);
  const res = await fetch(TRAINEDDATA_URL, { redirect: 'follow' });
  if (!res.ok) {
    console.error(`download failed: HTTP ${res.status}`);
    process.exit(1);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const tmp = `${dataPath}.part`;
  await writeFile(tmp, buf);
  if (!(await isValidGzip(tmp))) {
    console.error('downloaded file is not a valid gzip traineddata');
    process.exit(1);
  }
  await rename(tmp, dataPath);
  console.log(`saved    heb.traineddata.gz (${kb(buf.length)})`);
}

console.log(`OCR assets ready in ${outDir}`);
