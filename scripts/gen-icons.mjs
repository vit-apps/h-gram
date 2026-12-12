// Renders the app icon SVG (src/art/ui.ts: appIconSvg) to the PWA PNGs with
// Playwright's Chromium: public/icons/icon-192.png, icon-512.png, maskable-512.png.
// Run: node scripts/gen-icons.mjs
import { existsSync, mkdirSync, readdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { rolldown } from 'rolldown';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'icons');

/** Bundle the TypeScript art module on the fly and import it. */
async function loadArt() {
  const bundle = await rolldown({ input: join(root, 'src', 'art', 'ui.ts'), logLevel: 'silent' });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  const dir = mkdtempSync(join(tmpdir(), 'hgram-icons-'));
  const file = join(dir, 'ui.mjs');
  writeFileSync(file, output[0].code);
  const mod = await import(pathToFileURL(file).href);
  rmSync(dir, { recursive: true, force: true });
  return mod;
}

/** Launch Chromium; if the pinned revision is not installed, fall back to any installed one. */
async function launch() {
  try {
    return await chromium.launch();
  } catch (err) {
    const cache = join(homedir(), 'Library', 'Caches', 'ms-playwright');
    const alt = [join(homedir(), '.cache', 'ms-playwright'), cache];
    for (const base of alt) {
      if (!existsSync(base)) continue;
      const dirs = readdirSync(base).filter((d) => /^chromium(_headless_shell)?-\d+$/.test(d)).sort().reverse();
      for (const d of dirs) {
        const sub = readdirSync(join(base, d));
        for (const s of sub) {
          for (const exe of [
            join(base, d, s, 'chrome-headless-shell'),
            join(base, d, s, 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
            join(base, d, s, 'chrome'),
            join(base, d, s, 'chrome.exe'),
          ]) {
            if (existsSync(exe)) return chromium.launch({ executablePath: exe });
          }
        }
      }
    }
    throw err;
  }
}

const { appIconSvg } = await loadArt();
mkdirSync(outDir, { recursive: true });

const jobs = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'maskable-512.png', size: 512, maskable: true },
];

const browser = await launch();
try {
  for (const job of jobs) {
    const page = await browser.newPage({ viewport: { width: job.size, height: job.size }, deviceScaleFactor: 1 });
    const svg = appIconSvg(job.maskable);
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await page.setContent(`<!doctype html><body style="margin:0;background:#59b8f2"><img src="${url}" style="display:block;width:${job.size}px;height:${job.size}px;image-rendering:pixelated"></body>`);
    await page.waitForFunction(() => document.images[0]?.complete);
    const png = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: job.size, height: job.size } });
    writeFileSync(join(outDir, job.file), png);
    console.log(`${job.file}: ${job.size}x${job.size}, ${png.length} bytes`);
    await page.close();
  }
} finally {
  await browser.close();
}
