/**
 * Turn a fragmented MP4 (what MediaRecorder writes: moov with mvex, then moof+mdat pairs,
 * no duration anywhere) into a progressive MP4: ftyp, moov (fast start), mdat.
 *
 * Players such as WhatsApp read the header only and keep the first fragment of a
 * fragmented file, so a 6 s clip showed up as 1 s.
 *
 * Pure bytes in, bytes out. Never throws: on anything unexpected the input is returned.
 */
import {
  type Mp4Box, readBoxes, childBoxes, findChild, readFullBox, view, fourcc,
  mkBox, mkFullBox, concat, u16, u32, i32, u64, u32s, u64s, tag, zeros,
} from './mp4-box';

interface TrackInfo {
  id: number;
  handler: string;
  timescale: number;
  language: number;
  /** tkhd width/height as stored (16.16 fixed point). */
  width: number;
  height: number;
  hdlr: Uint8Array;
  mediaHeader: Uint8Array; // vmhd / smhd / ... verbatim
  dinf: Uint8Array;
  stsd: Uint8Array;
  trex: { sdi: number; dur: number; size: number; flags: number };
}

interface Chunk { count: number; sdi: number; rel: number }

interface TrackOut {
  info: TrackInfo;
  dur: number[];
  size: number[];
  cto: number[];
  sync: boolean[];
  chunks: Chunk[];
  firstDecode: number | undefined;
  decode: number;
}

interface FragSample { dur: number; size: number; flags: number; cto: number; off: number }
interface FragTraf { track: TrackOut; tfdt: number | undefined; sdi: number; samples: FragSample[] }

const NON_SYNC = 0x10000;
const MAX_SAMPLES_PER_RUN = 1_000_000;

function parseTrack(buf: Uint8Array, trak: Mp4Box, trex: Map<number, TrackInfo['trex']>): TrackInfo | undefined {
  const dv = view(buf);
  const tkhd = findChild(buf, trak, 'tkhd');
  const mdia = findChild(buf, trak, 'mdia');
  if (!tkhd || !mdia) return undefined;
  const t = readFullBox(buf, tkhd);
  const id = dv.getUint32(t.body + (t.version === 1 ? 16 : 8));
  const sizeAt = t.body + (t.version === 1 ? 84 : 72);
  const width = dv.getUint32(sizeAt);
  const height = dv.getUint32(sizeAt + 4);

  const mdhd = findChild(buf, mdia, 'mdhd');
  const hdlr = findChild(buf, mdia, 'hdlr');
  const minf = findChild(buf, mdia, 'minf');
  if (!mdhd || !hdlr || !minf) return undefined;
  const m = readFullBox(buf, mdhd);
  const timescale = dv.getUint32(m.body + (m.version === 1 ? 16 : 8));
  const language = dv.getUint16(m.body + (m.version === 1 ? 28 : 16));
  if (timescale === 0) return undefined;
  const h = readFullBox(buf, hdlr);
  const handler = fourcc(buf, h.body + 4);

  const kids = childBoxes(buf, minf);
  const stbl = kids.find((k) => k.type === 'stbl');
  const dinf = kids.find((k) => k.type === 'dinf');
  const header = kids.find((k) => k.type === 'vmhd' || k.type === 'smhd' || k.type === 'nmhd' || k.type === 'hmhd' || k.type === 'sthd');
  if (!stbl || !dinf || !header) return undefined;
  const stsd = findChild(buf, stbl, 'stsd');
  if (!stsd) return undefined;
  const copy = (b: Mp4Box) => buf.slice(b.start, b.end);
  return {
    id, handler, timescale, language, width, height,
    hdlr: copy(hdlr), mediaHeader: copy(header), dinf: copy(dinf), stsd: copy(stsd),
    trex: trex.get(id) ?? { sdi: 1, dur: 0, size: 0, flags: 0 },
  };
}

/** Parse one moof into its trafs. Returns undefined when any sample lies beyond the buffer (cut file). */
function parseFragment(buf: Uint8Array, moof: Mp4Box, tracks: Map<number, TrackOut>): FragTraf[] | undefined {
  const dv = view(buf);
  const out: FragTraf[] = [];
  for (const traf of childBoxes(buf, moof)) {
    if (traf.type !== 'traf') continue;
    const kids = childBoxes(buf, traf);
    const tfhd = kids.find((k) => k.type === 'tfhd');
    if (!tfhd) throw new Error('traf without tfhd');
    const f = readFullBox(buf, tfhd);
    const trackId = dv.getUint32(f.body);
    let p = f.body + 4;
    let base = moof.start;
    if (f.flags & 0x1) { base = dv.getUint32(p) * 0x100000000 + dv.getUint32(p + 4); p += 8; }
    let sdiOverride: number | undefined;
    if (f.flags & 0x2) { sdiOverride = dv.getUint32(p); p += 4; }
    let dDur: number | undefined, dSize: number | undefined, dFlags: number | undefined;
    if (f.flags & 0x8) { dDur = dv.getUint32(p); p += 4; }
    if (f.flags & 0x10) { dSize = dv.getUint32(p); p += 4; }
    if (f.flags & 0x20) { dFlags = dv.getUint32(p); p += 4; }

    const track = tracks.get(trackId);
    let tfdt: number | undefined;
    const tfdtBox = kids.find((k) => k.type === 'tfdt');
    if (tfdtBox) {
      const d = readFullBox(buf, tfdtBox);
      tfdt = d.version === 1 ? dv.getUint32(d.body) * 0x100000000 + dv.getUint32(d.body + 4) : dv.getUint32(d.body);
    }

    const samples: FragSample[] = [];
    let cursor = base;
    for (const trun of kids) {
      if (trun.type !== 'trun') continue;
      const r = readFullBox(buf, trun);
      let q = r.body;
      const count = dv.getUint32(q);
      q += 4;
      if (count > MAX_SAMPLES_PER_RUN) throw new Error('absurd sample count');
      if (r.flags & 0x1) { cursor = base + dv.getInt32(q); q += 4; }
      let firstFlags: number | undefined;
      if (r.flags & 0x4) { firstFlags = dv.getUint32(q); q += 4; }
      const per = ((r.flags & 0x100) ? 4 : 0) + ((r.flags & 0x200) ? 4 : 0) + ((r.flags & 0x400) ? 4 : 0) + ((r.flags & 0x800) ? 4 : 0);
      if (q + per * count > trun.end) throw new Error('trun longer than its box');
      for (let i = 0; i < count; i++) {
        let dur = dDur ?? track?.info.trex.dur ?? 0;
        let size = dSize ?? track?.info.trex.size ?? 0;
        let flags = dFlags ?? track?.info.trex.flags ?? 0;
        let cto = 0;
        if (r.flags & 0x100) { dur = dv.getUint32(q); q += 4; }
        if (r.flags & 0x200) { size = dv.getUint32(q); q += 4; }
        if (r.flags & 0x400) { flags = dv.getUint32(q); q += 4; } else if (i === 0 && firstFlags !== undefined) flags = firstFlags;
        if (r.flags & 0x800) { cto = r.version === 1 ? dv.getInt32(q) : dv.getUint32(q); q += 4; }
        if (cursor < 0 || cursor + size > buf.length) return undefined; // truncated recording
        samples.push({ dur, size, flags, cto, off: cursor });
        cursor += size;
      }
    }
    if (!track) continue; // a traf for a track we know nothing about: skip it
    out.push({ track, tfdt, sdi: sdiOverride ?? track.info.trex.sdi ?? 1, samples });
  }
  return out;
}

/** Add one traf's samples to its track, repairing durations and gaps. */
function commitTraf(t: FragTraf, copies: number[], payloadSoFar: number): number {
  const tr = t.track;
  if (t.samples.length === 0) return payloadSoFar;
  if (tr.firstDecode === undefined) {
    tr.firstDecode = t.tfdt ?? 0;
    tr.decode = tr.firstDecode;
  } else if (t.tfdt !== undefined && t.tfdt > tr.decode) {
    // a gap before this fragment: stretch the previous sample so A/V stays in sync
    tr.dur[tr.dur.length - 1]! += t.tfdt - tr.decode;
    tr.decode = t.tfdt;
  } else if (t.tfdt !== undefined && t.tfdt < tr.decode && tr.dur.length > 0) {
    // an overlap (the previous fragment's summed durations ran past this tfdt):
    // shorten the previous sample so decode times keep matching tfdt and the
    // track doesn't drift against the other one (review finding, ~11 ms per boundary)
    const last = tr.dur.length - 1;
    const overlap = tr.decode - t.tfdt;
    const shortened = Math.max(1, tr.dur[last]! - overlap);
    tr.decode -= tr.dur[last]! - shortened;
    tr.dur[last] = shortened;
  }
  const fallback = tr.info.handler === 'soun' ? 1024 : Math.max(1, Math.round(tr.info.timescale / 30));
  const chunk: Chunk = { count: t.samples.length, sdi: t.sdi || 1, rel: payloadSoFar };
  let payload = payloadSoFar;
  for (const s of t.samples) {
    const dur = s.dur > 0 ? s.dur : (tr.dur.length > 0 ? tr.dur[tr.dur.length - 1]! : fallback);
    tr.dur.push(dur);
    tr.size.push(s.size);
    tr.cto.push(s.cto);
    tr.sync.push((s.flags & NON_SYNC) === 0);
    tr.decode += dur;
    copies.push(s.off, s.size);
    payload += s.size;
  }
  tr.chunks.push(chunk);
  return payload;
}

const IDENTITY_MATRIX = concat(
  u32(0x00010000), u32(0), u32(0), u32(0), u32(0x00010000), u32(0), u32(0), u32(0), u32(0x40000000),
);

function sum(a: number[]): number {
  let n = 0;
  for (const v of a) n += v;
  return n;
}

function runLength(values: number[]): Array<[number, number]> {
  const runs: Array<[number, number]> = [];
  for (const v of values) {
    const last = runs[runs.length - 1];
    if (last && last[1] === v) last[0]++;
    else runs.push([1, v]);
  }
  return runs;
}

function buildTrak(tr: TrackOut, base: number, use64: boolean, movieDurations: { empty: number; media: number }): Uint8Array {
  const info = tr.info;
  const mediaDur = sum(tr.dur);
  const isAudio = info.handler === 'soun';
  const total = movieDurations.empty + movieDurations.media;

  const tkhd = mkFullBox('tkhd', 0, 3,
    u32(0), u32(0), u32(info.id), u32(0), u32(total), zeros(8),
    u16(0), u16(0), u16(isAudio ? 0x0100 : 0), u16(0),
    IDENTITY_MATRIX, u32(info.width), u32(info.height));

  const edts = tr.firstDecode! > 0
    ? mkBox('edts', mkFullBox('elst', 0, 0,
      u32(2),
      u32(movieDurations.empty), i32(-1), u32(0x00010000),
      u32(movieDurations.media), i32(0), u32(0x00010000)))
    : new Uint8Array(0);

  const big = mediaDur > 0xffffffff;
  const mdhd = big
    ? mkFullBox('mdhd', 1, 0, u64(0), u64(0), u32(info.timescale), u64(mediaDur), u16(info.language), u16(0))
    : mkFullBox('mdhd', 0, 0, u32(0), u32(0), u32(info.timescale), u32(mediaDur), u16(info.language), u16(0));

  // sample tables
  const stts = (() => {
    const runs = runLength(tr.dur);
    return mkFullBox('stts', 0, 0, u32(runs.length), ...runs.map(([n, d]) => concat(u32(n), u32(d))));
  })();
  const hasCto = tr.cto.some((c) => c !== 0);
  const ctts = hasCto
    ? (() => {
      const runs = runLength(tr.cto);
      const signed = tr.cto.some((c) => c < 0);
      return mkFullBox('ctts', signed ? 1 : 0, 0, u32(runs.length),
        ...runs.map(([n, c]) => concat(u32(n), signed ? i32(c) : u32(c))));
    })()
    : new Uint8Array(0);
  const stsc = (() => {
    const entries: Array<[number, number, number]> = [];
    tr.chunks.forEach((c, i) => {
      const last = entries[entries.length - 1];
      if (!last || last[1] !== c.count || last[2] !== c.sdi) entries.push([i + 1, c.count, c.sdi]);
    });
    return mkFullBox('stsc', 0, 0, u32(entries.length), ...entries.map(([a, b, c]) => concat(u32(a), u32(b), u32(c))));
  })();
  const stsz = mkFullBox('stsz', 0, 0, u32(0), u32(tr.size.length), u32s(tr.size));
  const offsets = tr.chunks.map((c) => base + c.rel);
  const stco = use64
    ? mkFullBox('co64', 0, 0, u32(offsets.length), u64s(offsets))
    : mkFullBox('stco', 0, 0, u32(offsets.length), u32s(offsets));
  let stss: Uint8Array = new Uint8Array(0);
  if (info.handler === 'vide') {
    const syncs: number[] = [];
    tr.sync.forEach((s, i) => { if (s) syncs.push(i + 1); });
    if (syncs.length < tr.sync.length) stss = mkFullBox('stss', 0, 0, u32(syncs.length), u32s(syncs));
  }

  const stbl = mkBox('stbl', info.stsd, stts, ctts, stsc, stsz, stco, stss);
  const minf = mkBox('minf', info.mediaHeader, info.dinf, stbl);
  const mdia = mkBox('mdia', mdhd, info.hdlr, minf);
  return mkBox('trak', tkhd, edts, mdia);
}

function buildMoov(tracks: TrackOut[], base: number, use64: boolean): Uint8Array {
  const ms = (ticks: number, scale: number) => Math.round((ticks * 1000) / scale);
  let movie = 0;
  const traks: Uint8Array[] = [];
  let nextId = 1;
  // chunk offsets are absolute: `base` is where the mdat payload starts
  for (const tr of tracks) {
    const empty = ms(tr.firstDecode!, tr.info.timescale);
    const media = ms(sum(tr.dur), tr.info.timescale);
    movie = Math.max(movie, empty + media);
    nextId = Math.max(nextId, tr.info.id + 1);
    traks.push(buildTrak(tr, base, use64, { empty, media }));
  }
  const mvhd = mkFullBox('mvhd', 0, 0,
    u32(0), u32(0), u32(1000), u32(movie), u32(0x00010000), u16(0x0100), zeros(10),
    IDENTITY_MATRIX, zeros(24), u32(nextId));
  return mkBox('moov', mvhd, ...traks);
}

function defragment(buf: Uint8Array): Uint8Array {
  const top = readBoxes(buf);
  const moovBox = top.find((b) => b.type === 'moov');
  if (!moovBox || moovBox.truncated || !top.some((b) => b.type === 'moof')) return buf;

  // 1. tracks and defaults from moov
  const moovKids = childBoxes(buf, moovBox);
  const dv = view(buf);
  const trexByTrack = new Map<number, TrackInfo['trex']>();
  const mvex = moovKids.find((b) => b.type === 'mvex');
  if (mvex) {
    for (const t of childBoxes(buf, mvex)) {
      if (t.type !== 'trex') continue;
      const r = readFullBox(buf, t);
      trexByTrack.set(dv.getUint32(r.body), {
        sdi: dv.getUint32(r.body + 4) || 1,
        dur: dv.getUint32(r.body + 8),
        size: dv.getUint32(r.body + 12),
        flags: dv.getUint32(r.body + 16),
      });
    }
  }
  const tracks = new Map<number, TrackOut>();
  for (const trak of moovKids) {
    if (trak.type !== 'trak') continue;
    const info = parseTrack(buf, trak, trexByTrack);
    if (!info) throw new Error('unreadable trak');
    tracks.set(info.id, { info, dur: [], size: [], cto: [], sync: [], chunks: [], firstDecode: undefined, decode: 0 });
  }
  if (tracks.size === 0) return buf;

  // 2. fragments, in file order; a cut fragment ends the walk
  const copies: number[] = []; // pairs: source offset, size, in output order
  let payload = 0;
  for (let i = 0; i < top.length; i++) {
    const moof = top[i]!;
    if (moof.type !== 'moof') continue;
    if (moof.truncated) break;
    const next = top[i + 1];
    if (next && next.type === 'mdat' && next.truncated) break;
    const trafs = parseFragment(buf, moof, tracks);
    if (!trafs) break;
    for (const t of trafs) payload = commitTraf(t, copies, payload);
  }

  const used = [...tracks.values()].filter((t) => t.size.length > 0);
  if (used.length === 0) return buf;

  // 3. layout: ftyp, moov, mdat (moov size first, then real chunk offsets)
  const ftyp = mkBox('ftyp', tag('isom'), u32(512), tag('isom'), tag('iso2'), tag('avc1'), tag('mp41'));
  const mdatHeader = payload + 8 > 0xffffffff ? 16 : 8;
  let use64 = false;
  let moovSize = buildMoov(used, 0, false).length;
  if (ftyp.length + moovSize + mdatHeader + payload > 0xffffffff) {
    use64 = true;
    moovSize = buildMoov(used, 0, true).length;
  }
  const payloadStart = ftyp.length + moovSize + mdatHeader;
  const moov = buildMoov(used, payloadStart, use64);
  if (moov.length !== moovSize) throw new Error('moov size changed');

  const out = new Uint8Array(payloadStart + payload);
  out.set(ftyp, 0);
  out.set(moov, ftyp.length);
  const mdatAt = ftyp.length + moov.length;
  if (mdatHeader === 8) out.set(u32(payload + 8), mdatAt);
  else out.set(u32(1), mdatAt);
  out.set(tag('mdat'), mdatAt + 4);
  if (mdatHeader === 16) out.set(u64(payload + 16), mdatAt + 8);
  let at = payloadStart;
  for (let i = 0; i < copies.length; i += 2) {
    const off = copies[i]!;
    const size = copies[i + 1]!;
    out.set(buf.subarray(off, off + size), at);
    at += size;
  }

  // 4. self-check: the table sizes add up to the mdat payload, every chunk starts inside it
  let total = 0;
  for (const tr of used) {
    total += sum(tr.size);
    for (const c of tr.chunks) {
      if (payloadStart + c.rel >= out.length) throw new Error('chunk outside mdat');
    }
  }
  if (total !== payload || at !== out.length) throw new Error('size mismatch');
  return out;
}

export function defragmentMp4(buf: Uint8Array): Uint8Array {
  try {
    return defragment(buf);
  } catch {
    return buf;
  }
}
