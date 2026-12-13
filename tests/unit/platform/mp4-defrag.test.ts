import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { defragmentMp4 } from '../../../src/platform/mp4-defrag';

// ---- an independent, minimal box walker (deliberately not the code under test) ----
const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'mvex', 'moof', 'traf', 'edts', 'dinf', 'udta']);
interface N { type: string; start: number; end: number; kids: N[] }

function walk(b: Uint8Array, start = 0, end = b.length): N[] {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: N[] = [];
  let p = start;
  while (p + 8 <= end) {
    let size = dv.getUint32(p);
    if (size === 0) size = end - p;
    const type = String.fromCharCode(b[p + 4]!, b[p + 5]!, b[p + 6]!, b[p + 7]!);
    if (size < 8 || p + size > end) break;
    const n: N = { type, start: p, end: p + size, kids: [] };
    if (CONTAINERS.has(type)) n.kids = walk(b, p + 8, p + size);
    out.push(n);
    p += size;
  }
  return out;
}
function all(nodes: N[], type: string): N[] {
  const r: N[] = [];
  for (const n of nodes) {
    if (n.type === type) r.push(n);
    r.push(...all(n.kids, type));
  }
  return r;
}
const dvOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const u32 = (b: Uint8Array, at: number) => dvOf(b).getUint32(at);
const sha = (b: Uint8Array) => createHash('sha1').update(b).digest('hex');

interface InSample { track: number; off: number; size: number; sync: boolean }
interface InFile { tracks: Map<number, { handler: string; samples: InSample[]; fragCounts: number[] }>; fragments: number }

/** Enumerate the samples of a fragmented input (the oracle for the tests). */
function inputSamples(b: Uint8Array): InFile {
  const top = walk(b);
  const moov = top.find((n) => n.type === 'moov')!;
  const tracks: InFile['tracks'] = new Map();
  const handlerOf = new Map<number, string>();
  for (const trak of all([moov], 'trak')) {
    const tkhd = all([trak], 'tkhd')[0]!;
    const ver = b[tkhd.start + 8]!;
    const id = u32(b, tkhd.start + 12 + (ver === 1 ? 16 : 8));
    const hdlr = all([trak], 'hdlr')[0]!;
    const h = String.fromCharCode(...b.subarray(hdlr.start + 16, hdlr.start + 20));
    handlerOf.set(id, h);
    tracks.set(id, { handler: h, samples: [], fragCounts: [] });
  }
  const trex = new Map<number, { dur: number; size: number; flags: number }>();
  for (const t of all([moov], 'trex')) {
    trex.set(u32(b, t.start + 12), { dur: u32(b, t.start + 20), size: u32(b, t.start + 24), flags: u32(b, t.start + 28) });
  }
  let fragments = 0;
  for (const moof of top.filter((n) => n.type === 'moof')) {
    fragments++;
    for (const traf of moof.kids.filter((k) => k.type === 'traf')) {
      const tfhd = traf.kids.find((k) => k.type === 'tfhd')!;
      const tfFlags = u32(b, tfhd.start + 8) & 0xffffff;
      const id = u32(b, tfhd.start + 12);
      let p = tfhd.start + 16;
      let base = moof.start;
      if (tfFlags & 1) { base = Number(dvOf(b).getBigUint64(p)); p += 8; }
      if (tfFlags & 2) p += 4;
      const tx = trex.get(id)!;
      let dDur = tx.dur, dSize = tx.size, dFlags = tx.flags;
      if (tfFlags & 8) { dDur = u32(b, p); p += 4; }
      if (tfFlags & 0x10) { dSize = u32(b, p); p += 4; }
      if (tfFlags & 0x20) { dFlags = u32(b, p); p += 4; }
      void dDur;
      let cursor = base;
      let count = 0;
      for (const trun of traf.kids.filter((k) => k.type === 'trun')) {
        const fl = u32(b, trun.start + 8) & 0xffffff;
        const n = u32(b, trun.start + 12);
        let q = trun.start + 16;
        if (fl & 1) { cursor = base + dvOf(b).getInt32(q); q += 4; }
        let firstFlags: number | undefined;
        if (fl & 4) { firstFlags = u32(b, q); q += 4; }
        for (let i = 0; i < n; i++) {
          if (fl & 0x100) q += 4;
          let size = dSize;
          if (fl & 0x200) { size = u32(b, q); q += 4; }
          let flags = dFlags;
          if (fl & 0x400) { flags = u32(b, q); q += 4; } else if (i === 0 && firstFlags !== undefined) flags = firstFlags;
          if (fl & 0x800) q += 4;
          tracks.get(id)!.samples.push({ track: id, off: cursor, size, sync: (flags & 0x10000) === 0 });
          cursor += size;
          count++;
        }
      }
      tracks.get(id)!.fragCounts.push(count);
    }
  }
  return { tracks, fragments };
}


/** Per track: [index of the fragment's first sample, tfdt] for every fragment of the input. */
function inputFragStarts(b: Uint8Array): Map<number, Array<[number, number]>> {
  const res = new Map<number, Array<[number, number]>>();
  const counts = new Map<number, number>();
  const per = inputSamples(b).tracks;
  const fragIdx = new Map<number, number>();
  for (const moof of walk(b).filter((n) => n.type === 'moof')) {
    for (const traf of moof.kids.filter((k) => k.type === 'traf')) {
      const tfhd = traf.kids.find((k) => k.type === 'tfhd')!;
      const id = u32(b, tfhd.start + 12);
      const tfdtBox = traf.kids.find((k) => k.type === 'tfdt');
      if (!tfdtBox) continue;
      const v = b[tfdtBox.start + 8]!;
      const tfdt = v === 1 ? Number(dvOf(b).getBigUint64(tfdtBox.start + 12)) : u32(b, tfdtBox.start + 12);
      const fi = fragIdx.get(id) ?? 0;
      fragIdx.set(id, fi + 1);
      const first = counts.get(id) ?? 0;
      counts.set(id, first + (per.get(id)!.fragCounts[fi] ?? 0));
      if (!res.has(id)) res.set(id, []);
      res.get(id)!.push([first, tfdt]);
    }
  }
  return res;
}

/** Decode time of every sample of an output track, from its stts. */
function outDecodeTimes(b: Uint8Array, trak: N): number[] {
  const dv = dvOf(b);
  const stts = all([trak], 'stts')[0]!;
  const n = dv.getUint32(stts.start + 12);
  const times: number[] = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    const cnt = dv.getUint32(stts.start + 16 + i * 8);
    const d = dv.getUint32(stts.start + 20 + i * 8);
    for (let k = 0; k < cnt; k++) { times.push(t); t += d; }
  }
  return times;
}

/** Read the sample table of an output track: per-sample byte ranges and tables. */
function outTrack(b: Uint8Array, trak: N) {
  const dv = dvOf(b);
  const stbl = all([trak], 'stbl')[0]!;
  const get = (t: string) => stbl.kids.find((k) => k.type === t);
  const stsz = get('stsz')!;
  const count = dv.getUint32(stsz.start + 16);
  const sizes = Array.from({ length: count }, (_, i) => dv.getUint32(stsz.start + 20 + i * 4));
  const stsc = get('stsc')!;
  const ne = dv.getUint32(stsc.start + 12);
  const stscE = Array.from({ length: ne }, (_, i) => ({
    first: dv.getUint32(stsc.start + 16 + i * 12),
    per: dv.getUint32(stsc.start + 20 + i * 12),
  }));
  const co64 = get('co64');
  const stco = (get('stco') ?? co64)!;
  const nc = dv.getUint32(stco.start + 12);
  const chunkOffs = Array.from({ length: nc }, (_, i) => co64
    ? Number(dv.getBigUint64(stco.start + 16 + i * 8)) : dv.getUint32(stco.start + 16 + i * 4));
  const ranges: Array<[number, number]> = [];
  let s = 0;
  for (let c = 0; c < nc; c++) {
    let per = 0;
    for (const e of stscE) if (e.first <= c + 1) per = e.per;
    let off = chunkOffs[c]!;
    for (let k = 0; k < per && s < count; k++, s++) {
      ranges.push([off, sizes[s]!]);
      off += sizes[s]!;
    }
  }
  const stss = get('stss');
  const mdhd = all([trak], 'mdhd')[0]!;
  const tkhd = all([trak], 'tkhd')[0]!;
  const stsd = get('stsd')!;
  return {
    count, sizes, chunkOffs, ranges, stsd,
    stssCount: stss ? dv.getUint32(stss.start + 12) : undefined,
    stssFirst: stss ? dv.getUint32(stss.start + 16) : undefined,
    mdhdScale: dv.getUint32(mdhd.start + 20), mdhdDur: dv.getUint32(mdhd.start + 24),
    tkhdDur: dv.getUint32(tkhd.start + 28),
    tkhdId: dv.getUint32(tkhd.start + 20),
    tkhdFlags: dv.getUint32(tkhd.start + 8) & 0xffffff,
    hasCtts: !!get('ctts'),
  };
}

const here = dirname(fileURLToPath(import.meta.url));
const load = (f: string) => new Uint8Array(readFileSync(join(here, 'fixtures', f)));
const FIXTURES = ['frag-av.mp4', 'frag-v.mp4'] as const;

describe.each(FIXTURES)('defragmentMp4 on %s', (file) => {
  const input = load(file);
  const inTop = walk(input);
  const inInfo = inputSamples(input);
  const out = defragmentMp4(input);
  const outTop = walk(out);

  it('(a) the input really is fragmented (this pins the bug)', () => {
    expect(all(inTop, 'mvex').length).toBe(1);
    expect(all(inTop, 'moof').length).toBeGreaterThan(1);
  });

  it('(b) output top level is exactly ftyp, moov, mdat; no moof/mvex/sidx/mfra anywhere', () => {
    expect(outTop.map((n) => n.type)).toEqual(['ftyp', 'moov', 'mdat']);
    for (const t of ['moof', 'mvex', 'sidx', 'mfra']) expect(all(outTop, t)).toHaveLength(0);
    expect(outTop[outTop.length - 1]!.end).toBe(out.length);
  });

  it('(c) durations are 4 s +- 0.3 at movie, track and media level', () => {
    const moov = outTop.find((n) => n.type === 'moov')!;
    const mvhd = all([moov], 'mvhd')[0]!;
    const scale = u32(out, mvhd.start + 20);
    expect(scale).toBe(1000);
    expect(u32(out, mvhd.start + 24) / scale).toBeGreaterThan(3.7);
    expect(u32(out, mvhd.start + 24) / scale).toBeLessThan(4.3);
    for (const trak of all([moov], 'trak')) {
      const t = outTrack(out, trak);
      expect(t.tkhdDur / 1000).toBeGreaterThan(3.7);
      expect(t.tkhdDur / 1000).toBeLessThan(4.3);
      expect(t.mdhdDur / t.mdhdScale).toBeGreaterThan(3.7);
      expect(t.mdhdDur / t.mdhdScale).toBeLessThan(4.3);
      expect(t.tkhdFlags).toBe(3);
    }
  });

  it('(d)(e) stsz count matches the input trun counts; sizes add up to mdat; offsets inside mdat', () => {
    const moov = outTop.find((n) => n.type === 'moov')!;
    const mdat = outTop.find((n) => n.type === 'mdat')!;
    const traks = all([moov], 'trak');
    expect(traks).toHaveLength(inInfo.tracks.size);
    let total = 0;
    for (const trak of traks) {
      const t = outTrack(out, trak);
      expect(t.count).toBe(inInfo.tracks.get(t.tkhdId)!.samples.length);
      total += t.sizes.reduce((a, b) => a + b, 0);
      for (const o of t.chunkOffs) {
        expect(o).toBeGreaterThanOrEqual(mdat.start + 8);
        expect(o).toBeLessThan(mdat.end);
      }
    }
    expect(total).toBe(mdat.end - mdat.start - 8);
  });

  it('(f) stss matches the input sync samples; first video sample is sync', () => {
    const moov = outTop.find((n) => n.type === 'moov')!;
    for (const trak of all([moov], 'trak')) {
      const t = outTrack(out, trak);
      const src = inInfo.tracks.get(t.tkhdId)!;
      if (src.handler !== 'vide') {
        expect(t.stssCount).toBeUndefined();
        continue;
      }
      expect(src.samples[0]!.sync).toBe(true);
      const syncs = src.samples.filter((s) => s.sync).length;
      if (syncs === src.samples.length) expect(t.stssCount).toBeUndefined();
      else {
        expect(t.stssCount).toBe(syncs);
        expect(t.stssFirst).toBe(1);
      }
    }
  });

  it('(g) every sample is byte-identical to the input (hash per sample, in order)', () => {
    const moov = outTop.find((n) => n.type === 'moov')!;
    for (const trak of all([moov], 'trak')) {
      const t = outTrack(out, trak);
      const src = inInfo.tracks.get(t.tkhdId)!.samples;
      expect(t.ranges).toHaveLength(src.length);
      t.ranges.forEach(([off, size], i) => {
        expect(size).toBe(src[i]!.size);
        expect(sha(out.subarray(off, off + size))).toBe(sha(input.subarray(src[i]!.off, src[i]!.off + src[i]!.size)));
      });
    }
  });

  it('(l) every fragment starts exactly at its tfdt in the output (no A/V drift across fragments)', () => {
    const out = defragmentMp4(input);
    const starts = inputFragStarts(input);
    const outTraks = all(walk(out), 'trak');
    for (const trak of outTraks) {
      const tkhd = all([trak], 'tkhd')[0]!;
      const id = u32(out, tkhd.start + 20);
      const frags = starts.get(id);
      if (!frags || frags.length === 0) continue;
      const times = outDecodeTimes(out, trak);
      const base = frags[0]![1];
      for (const [firstSample, tfdt] of frags) {
        if (firstSample >= times.length) continue; // a dropped, truncated trailing fragment
        expect(times[firstSample]).toBe(tfdt - base);
      }
    }
  });

  it('(h) stsd is copied verbatim', () => {
    const inModdov = inTop.find((n) => n.type === 'moov')!;
    const inStsd = all([inModdov], 'stsd');
    const outStsd = all(outTop, 'stsd');
    expect(outStsd).toHaveLength(inStsd.length);
    inStsd.forEach((n, i) => {
      expect(sha(out.subarray(outStsd[i]!.start, outStsd[i]!.end))).toBe(sha(input.subarray(n.start, n.end)));
    });
  });

  it('(i) is idempotent', () => {
    expect(Buffer.from(defragmentMp4(out)).equals(Buffer.from(out))).toBe(true);
  });

  it('(j) a file cut mid-mdat yields a valid file with the complete fragments only', () => {
    const mdats = inTop.filter((n) => n.type === 'mdat');
    const last = mdats[mdats.length - 1]!;
    const cut = input.subarray(0, last.start + 100);
    const res = defragmentMp4(cut);
    const top = walk(res);
    expect(top.map((n) => n.type)).toEqual(['ftyp', 'moov', 'mdat']);
    const completeFrags = inInfo.fragments - 1;
    const moov = top.find((n) => n.type === 'moov')!;
    for (const trak of all([moov], 'trak')) {
      const t = outTrack(res, trak);
      const counts = inInfo.tracks.get(t.tkhdId)!.fragCounts.slice(0, completeFrags);
      expect(t.count).toBe(counts.reduce((a, b) => a + b, 0));
    }
    const mdat = top.find((n) => n.type === 'mdat')!;
    let total = 0;
    for (const trak of all([moov], 'trak')) total += outTrack(res, trak).sizes.reduce((a, b) => a + b, 0);
    expect(total).toBe(mdat.end - mdat.start - 8);
  });
});

describe('defragmentMp4 robustness', () => {
  const same = (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b));

  it('(j) never throws; garbage and non-fragmented input come back unchanged', () => {
    expect(() => defragmentMp4(new Uint8Array(0))).not.toThrow();
    expect(defragmentMp4(new Uint8Array(0))).toHaveLength(0);
    let seed = 12345;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 0x100000000;
    for (let i = 0; i < 50; i++) {
      const g = Uint8Array.from({ length: 1 + Math.floor(rnd() * 3000) }, () => Math.floor(rnd() * 256));
      expect(same(defragmentMp4(g), g)).toBe(true);
    }
    const input = load('frag-av.mp4');
    const firstMoof = walk(input).find((n) => n.type === 'moof')!;
    const moovOnly = input.subarray(0, firstMoof.start);
    expect(same(defragmentMp4(moovOnly), moovOnly)).toBe(true);
  });

  it('never throws on a fragmented file with random corruption', () => {
    const input = load('frag-av.mp4');
    let seed = 99;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 0x100000000;
    for (let i = 0; i < 200; i++) {
      const c = input.slice();
      for (let k = 0; k < 5; k++) c[Math.floor(rnd() * 3000)] = Math.floor(rnd() * 256);
      expect(() => defragmentMp4(c)).not.toThrow();
      const cutAt = Math.floor(rnd() * input.length);
      expect(() => defragmentMp4(input.subarray(0, cutAt))).not.toThrow();
    }
  });

  it('(k) a synthetic 15 s, 2.5 Mbps fragmented file defragments in < 150 ms', () => {
    const input = load('frag-av.mp4');
    const top = walk(input);
    const firstMoof = top.find((n) => n.type === 'moof')!;
    const head = input.subarray(0, firstMoof.start);
    const frags = input.subarray(firstMoof.start);
    const target = (15 * 2_500_000) / 8;
    const reps = Math.ceil(target / frags.length);
    const big = new Uint8Array(head.length + frags.length * reps);
    big.set(head, 0);
    for (let i = 0; i < reps; i++) big.set(frags, head.length + i * frags.length);
    expect(big.length).toBeGreaterThanOrEqual(target);
    defragmentMp4(input); // warm up
    const t0 = performance.now();
    const res = defragmentMp4(big);
    const ms = performance.now() - t0;
    expect(walk(res).map((n) => n.type)).toEqual(['ftyp', 'moov', 'mdat']);
    expect(ms).toBeLessThan(150);
  });
});
