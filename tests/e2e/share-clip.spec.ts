/**
 * Share clip: on a real Galaxy S21 the preview showed ~6 s but WhatsApp received a 1 s clip, because
 * MediaRecorder's fragmented MP4 (and WebM) carry no duration in the header.
 *
 * Three deterministic paths (the browser MediaRecorder is replaced by a stub that returns the real
 * recorded fixtures from tests/unit/platform/fixtures) plus one run with the browser's own recorder.
 * Bytes are parsed here independently of src/platform.
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { test, expect, tid, stubSpeech, latinLeaks, horizontalOverflow } from './fixtures';
import type { Page } from '@playwright/test';

const FIX = 'tests/unit/platform/fixtures';
const fixtureB64 = (f: string) => readFileSync(`${FIX}/${f}`).toString('base64');

// ---------- independent byte inspection ----------

interface Mp4Info { top: string[]; all: Set<string>; movieDurS: number | null; trackDurS: number[] }

function boxes(b: Buffer, start: number, end: number): { type: string; start: number; end: number; body: number }[] {
  const out = [];
  let p = start;
  while (p + 8 <= end) {
    let size = b.readUInt32BE(p);
    const type = b.toString('latin1', p + 4, p + 8);
    let body = p + 8;
    if (size === 1) { size = Number(b.readBigUInt64BE(p + 8)); body = p + 16; }
    else if (size === 0) size = end - p;
    if (size < 8 || p + size > end) break;
    out.push({ type, start: p, end: p + size, body });
    p += size;
  }
  return out;
}

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'mvex', 'moof', 'traf', 'edts', 'dinf']);

function inspectMp4(b: Buffer): Mp4Info {
  const all = new Set<string>();
  const top = boxes(b, 0, b.length).map((x) => x.type);
  let movieDurS: number | null = null;
  const trackDurS: number[] = [];
  const walk = (s: number, e: number) => {
    for (const x of boxes(b, s, e)) {
      all.add(x.type);
      if (x.type === 'mvhd' || x.type === 'mdhd') {
        const v = b[x.body]!;
        const ts = b.readUInt32BE(x.body + (v === 1 ? 20 : 12));
        const dur = v === 1 ? Number(b.readBigUInt64BE(x.body + 24)) : b.readUInt32BE(x.body + 16);
        if (x.type === 'mvhd') movieDurS = dur / ts; else trackDurS.push(dur / ts);
      }
      if (CONTAINERS.has(x.type)) walk(x.body, x.end);
    }
  };
  walk(0, b.length);
  return { top, all, movieDurS, trackDurS };
}

/** Duration in seconds written into WebM Segment/Info, or null when the element is missing. */
function webmDurationS(b: Buffer): number | null {
  const head = b.subarray(0, Math.min(b.length, 4096));
  const infoAt = head.indexOf(Buffer.from([0x15, 0x49, 0xa9, 0x66]));
  if (infoAt < 0) return null;
  let scale = 1_000_000;
  const tsAt = head.indexOf(Buffer.from([0x2a, 0xd7, 0xb1]), infoAt);
  if (tsAt > 0) {
    const len = head[tsAt + 3]! & 0x0f;
    scale = 0;
    for (let i = 0; i < len; i++) scale = scale * 256 + head[tsAt + 4 + i]!;
  }
  const dAt = head.indexOf(Buffer.from([0x44, 0x89]), infoAt);
  if (dAt < 0) return null;
  const sz = head[dAt + 2]!;
  const v = sz === 0x88 ? head.readDoubleBE(dAt + 3) : sz === 0x84 ? head.readFloatBE(dAt + 3) : NaN;
  return Number.isFinite(v) ? (v * scale) / 1e9 : null;
}

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

// ---------- page helpers ----------

/** Replace MediaRecorder with a stub that "records" the given bytes (3 chunks) and mimeType. */
async function stubRecorder(page: Page, b64: string, mimeType: string): Promise<void> {
  await page.addInitScript(([data, mime]) => {
    const bin = Uint8Array.from(atob(data as string), (c) => c.charCodeAt(0));
    class FakeRecorder {
      static isTypeSupported(m: string) { return m.startsWith((mime as string).split(';')[0]!); }
      state = 'inactive';
      mimeType: string;
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(_s: unknown, opts?: { mimeType?: string }) { this.mimeType = opts?.mimeType ?? (mime as string); }
      start() { this.state = 'recording'; }
      stop() {
        this.state = 'inactive';
        const n = Math.ceil(bin.length / 3);
        for (let i = 0; i < 3; i++) this.ondataavailable?.({ data: new Blob([bin.slice(i * n, (i + 1) * n)]) });
        setTimeout(() => this.onstop?.(), 0);
      }
    }
    (window as any).MediaRecorder = FakeRecorder;
  }, [b64, mimeType] as const);
}

async function stubShareSheet(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as any;
    w.__shared = [];
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', {
      value: async (data: any) => {
        const f: File = data.files[0];
        const buf = new Uint8Array(await f.arrayBuffer());
        let bin = '';
        for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        w.__shared.push({ name: f.name, type: f.type, size: f.size, b64: btoa(bin) });
      },
      configurable: true,
    });
  });
}

async function recordAndShare(page: Page, game: { open(): Promise<void> }): Promise<{ preview: Buffer; shared: Buffer; name: string; type: string; toasts: string }> {
  await game.open();
  await page.locator(tid('btn-share')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'share');
  await page.locator(tid('share-record')).click();
  await expect(page.locator(tid('share-recording'))).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(tid('share-preview'))).toBeVisible({ timeout: 30_000 });
  const preview = Buffer.from(await page.evaluate(async () => {
    const v = document.querySelector('[data-testid="share-preview"]') as HTMLVideoElement;
    const buf = new Uint8Array(await (await fetch(v.src)).arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(bin);
  }), 'base64');
  await page.screenshot({ path: 'test-results/screens/share-result.png' });
  await page.locator(tid('share-send')).click();
  await expect.poll(() => page.evaluate(() => (window as any).__shared.length)).toBe(1);
  const s = await page.evaluate(() => (window as any).__shared[0]);
  const toasts = await page.evaluate(() => document.body.innerText);
  return { preview, shared: Buffer.from(s.b64, 'base64'), name: s.name, type: s.type, toasts };
}

// ---------- tests ----------

test('share clip: fragmented MP4 from the recorder is shared as a progressive MP4 with its full duration', async ({ game, page }) => {
  test.setTimeout(90_000);
  await stubRecorder(page, fixtureB64('frag-av.mp4'), 'video/mp4;codecs=avc1.42E01E,mp4a.40.2');
  await stubShareSheet(page);
  const input = readFileSync(`${FIX}/frag-av.mp4`);
  // pin the bug in the input: fragmented, movie duration 0 or absent
  const before = inspectMp4(input);
  expect(before.all.has('moof')).toBe(true);

  const r = await recordAndShare(page, game);
  const info = inspectMp4(r.shared);
  expect(info.top, 'top level boxes').toEqual(['ftyp', 'moov', 'mdat']);
  expect(info.all.has('moof'), 'no fragments left').toBe(false);
  expect(info.all.has('mvex'), 'no mvex left').toBe(false);
  expect(info.movieDurS ?? 0, 'movie duration (fixture is 4 s)').toBeGreaterThan(3.5);
  expect(info.movieDurS ?? 99).toBeLessThan(4.6);
  expect(info.trackDurS.length).toBeGreaterThanOrEqual(2); // video + audio kept
  for (const d of info.trackDurS) expect(d).toBeGreaterThan(3.3);
  expect(r.name).toMatch(/\.mp4$/);
  expect(r.type).toBe('video/mp4');
  // preview and the shared file are the same fixed bytes
  expect(sha(r.shared)).toBe(sha(r.preview));
  expect(r.shared.length).toBeGreaterThan(50_000);
  expect(await latinLeaks(page)).toEqual([]);
});

test('share clip: video-only fragmented MP4 is fixed too', async ({ game, page }) => {
  test.setTimeout(90_000);
  await stubRecorder(page, fixtureB64('frag-v.mp4'), 'video/mp4');
  await stubShareSheet(page);
  const r = await recordAndShare(page, game);
  const info = inspectMp4(r.shared);
  expect(info.top).toEqual(['ftyp', 'moov', 'mdat']);
  expect(info.movieDurS ?? 0).toBeGreaterThan(3.5);
  expect(sha(r.shared)).toBe(sha(r.preview));
});

test('share clip: WebM from the recorder gets a Duration in Segment Info', async ({ game, page }) => {
  test.setTimeout(90_000);
  const input = readFileSync(`${FIX}/rec.webm`);
  expect(webmDurationS(input), 'fixture has no duration (pins the bug)').toBeNull();
  await stubRecorder(page, fixtureB64('rec.webm'), 'video/webm;codecs=vp8,opus');
  await stubShareSheet(page);
  const r = await recordAndShare(page, game);
  const d = webmDurationS(r.shared);
  expect(d, 'Duration written').not.toBeNull();
  expect(d!).toBeGreaterThan(3);
  expect(d!).toBeLessThan(8);
  expect(r.name).toMatch(/\.webm$/);
  expect(r.type).toBe('video/webm');
  expect(sha(r.shared)).toBe(sha(r.preview));
});

test('share clip: unreadable recorder output falls back to the original bytes, no error, still shared', async ({ game, page }) => {
  test.setTimeout(90_000);
  const garbage = Buffer.alloc(40_000, 7).toString('base64');
  await stubRecorder(page, garbage, 'video/mp4');
  await stubShareSheet(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const r = await recordAndShare(page, game);
  expect(Buffer.compare(r.shared, Buffer.alloc(40_000, 7))).toBe(0);
  expect(sha(r.shared)).toBe(sha(r.preview));
  expect(errors).toEqual([]);
});

test('share clip: the browser own MediaRecorder output has a real duration and preview equals shared file', async ({ game, page }) => {
  test.setTimeout(120_000);
  await stubShareSheet(page);
  const r = await recordAndShare(page, game);
  expect(r.shared.length).toBeGreaterThan(1000);
  expect(sha(r.shared)).toBe(sha(r.preview));
  if (r.type === 'video/mp4') {
    const info = inspectMp4(r.shared);
    expect(info.all.has('moof'), 'progressive, not fragmented').toBe(false);
    expect(info.movieDurS ?? 0, 'CLIP_MS is 6 s; WhatsApp must not see ~1 s').toBeGreaterThan(4.5);
    expect(info.movieDurS ?? 99).toBeLessThan(8);
  } else {
    const d = webmDurationS(r.shared);
    expect(d, 'webm Duration present').not.toBeNull();
    expect(d!).toBeGreaterThan(4.5);
    expect(d!).toBeLessThan(8);
  }
});

test('share screen: intro and result have no Latin text, no overflow, screenshots saved', async ({ game, page }) => {
  test.setTimeout(60_000);
  await stubSpeech(page);
  await game.open();
  await page.locator(tid('btn-share')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'share');
  await page.waitForTimeout(450);
  await page.screenshot({ path: 'test-results/screens/share-intro.png' });
  expect(await latinLeaks(page)).toEqual([]);
  expect((await horizontalOverflow(page)).culprits).toEqual([]);
});
