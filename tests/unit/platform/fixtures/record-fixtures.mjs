/**
 * Records the real MediaRecorder fixtures used by the share-clip unit tests.
 * Run manually (needs Playwright; the bundled Chromium may lack mp4 recording, so
 * use a Chrome channel):
 *
 *   node tests/unit/platform/fixtures/record-fixtures.mjs [chrome|chromium]
 *
 * It draws an animated 320x240 canvas plus an oscillator audio track and records
 * 4 s with MediaRecorder, three times:
 *   frag-av.mp4  mp4 with audio (fragmented MP4, no duration in the header)
 *   frag-v.mp4   mp4, video only
 *   rec.webm     webm (no Segment Duration)
 * Output goes next to this script. Each file should stay under ~400 KB.
 */
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const channel = process.argv[2] === 'chromium' ? undefined : (process.argv[2] ?? 'chrome');

const browser = await chromium.launch({
  ...(channel ? { channel } : {}),
  args: ['--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage();
await page.goto('about:blank');

async function record(kind) {
  const b64 = await page.evaluate(async (kind) => {
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 240;
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    let frame = 0;
    const timer = setInterval(() => {
      frame++;
      ctx.fillStyle = `hsl(${(frame * 5) % 360} 70% 40%)`;
      ctx.fillRect(0, 0, 320, 240);
      ctx.fillStyle = '#fff';
      ctx.fillRect((frame * 7) % 280, 100 + 40 * Math.sin(frame / 5), 40, 40);
    }, 33);
    const stream = canvas.captureStream(30);
    let ac;
    const withAudio = kind === 'mp4-av' || kind === 'webm';
    if (withAudio) {
      ac = new AudioContext();
      const osc = ac.createOscillator();
      const dest = ac.createMediaStreamDestination();
      osc.frequency.value = 440;
      osc.connect(dest);
      osc.start();
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    }
    const mimes = kind === 'webm'
      ? ['video/webm;codecs=vp9,opus', 'video/webm']
      : withAudio ? ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'] : ['video/mp4;codecs=avc1', 'video/mp4'];
    const mimeType = mimes.find((m) => MediaRecorder.isTypeSupported(m));
    if (!mimeType) throw new Error('no supported mime for ' + kind);
    const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 500_000, audioBitsPerSecond: 64_000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise((r) => { rec.onstop = r; });
    rec.start(250);
    await new Promise((r) => setTimeout(r, 4000));
    rec.stop();
    await done;
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    if (ac) await ac.close();
    canvas.remove();
    const buf = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  }, kind);
  return Buffer.from(b64, 'base64');
}

for (const [kind, file] of [['mp4-av', 'frag-av.mp4'], ['mp4-v', 'frag-v.mp4'], ['webm', 'rec.webm']]) {
  const buf = await record(kind);
  writeFileSync(join(here, file), buf);
  console.log(file, buf.length, 'bytes');
}
await browser.close();
