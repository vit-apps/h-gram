/**
 * MediaRecorder's WebM has no Duration in Segment/Info, so players and chat apps
 * report a wrong length. This writes the missing Duration element.
 *
 * Pure bytes in, bytes out. Never throws: on anything unexpected the input is returned.
 */

const ID_SEGMENT = 0x18538067;
const ID_INFO = 0x1549a966;
const ID_CLUSTER = 0x1f43b675;
const ID_TIMECODE_SCALE = 0x2ad7b1;
const ID_DURATION = 0x4489;
const ID_CLUSTER_TIMECODE = 0xe7;
const ID_SIMPLE_BLOCK = 0xa3;
const ID_BLOCK_GROUP = 0xa0;
const ID_BLOCK = 0xa1;
/** Top level (Segment child) IDs: they end a Cluster whose size is unknown. */
const LEVEL1 = new Set([ID_CLUSTER, ID_INFO, 0x1c53bb6b, 0x1254c367, 0x1043a770, 0x1941a469, 0x114d9b74, 0x1654ae6b]);

const FRAME_MS = 33;

interface El {
  id: number;
  start: number;
  idLen: number;
  sizeLen: number;
  dataStart: number;
  /** One past the last data byte; for an unknown size, the parent's limit. */
  end: number;
  unknown: boolean;
  /** The declared end lies past the limit (cut file). */
  cut: boolean;
}

function vintLen(first: number): number {
  for (let n = 1; n <= 8; n++) if (first & (0x100 >> n)) return n;
  return 0;
}

function readEl(b: Uint8Array, pos: number, limit: number): El | undefined {
  if (pos + 2 > limit) return undefined;
  const idLen = vintLen(b[pos]!);
  if (idLen === 0 || idLen > 4) return undefined;
  let id = 0;
  for (let i = 0; i < idLen; i++) id = id * 256 + b[pos + i]!;
  const sp = pos + idLen;
  if (sp >= limit) return undefined;
  const sizeLen = vintLen(b[sp]!);
  if (sizeLen === 0 || sp + sizeLen > limit) return undefined;
  let size = b[sp]! & (0xff >> sizeLen);
  let ones = size === (0xff >> sizeLen);
  for (let i = 1; i < sizeLen; i++) {
    size = size * 256 + b[sp + i]!;
    if (b[sp + i] !== 0xff) ones = false;
  }
  const dataStart = sp + sizeLen;
  if (ones) return { id, start: pos, idLen, sizeLen, dataStart, end: limit, unknown: true, cut: false };
  if (!Number.isSafeInteger(size)) return undefined;
  const end = dataStart + size;
  return { id, start: pos, idLen, sizeLen, dataStart, end: Math.min(end, limit), unknown: false, cut: end > limit };
}

function readUint(b: Uint8Array, el: El): number {
  let v = 0;
  for (let i = el.dataStart; i < el.end; i++) v = v * 256 + b[i]!;
  return v;
}

/** Latest block time in a Cluster, in TimecodeScale units; also reports where the cluster ends. */
function scanCluster(b: Uint8Array, cluster: El): { end: number; last: number | undefined } {
  let timecode = 0;
  let maxRel: number | undefined;
  let pos = cluster.dataStart;
  const block = (el: El) => {
    // track number (vint), then a signed 16-bit relative timecode
    const t = vintLen(b[el.dataStart]!);
    if (t === 0 || el.dataStart + t + 2 > el.end) return;
    const rel = (b[el.dataStart + t]! << 8 | b[el.dataStart + t + 1]!) << 16 >> 16;
    if (maxRel === undefined || rel > maxRel) maxRel = rel;
  };
  for (;;) {
    const el = readEl(b, pos, cluster.end);
    if (!el) break;
    if (cluster.unknown && LEVEL1.has(el.id)) break;
    if (el.cut) { pos = cluster.end; break; } // a half-written block is ignored
    if (el.id === ID_CLUSTER_TIMECODE) timecode = readUint(b, el);
    else if (el.id === ID_SIMPLE_BLOCK) block(el);
    else if (el.id === ID_BLOCK_GROUP) {
      let q = el.dataStart;
      for (;;) {
        const k = readEl(b, q, el.end);
        if (!k) break;
        if (k.id === ID_BLOCK && !k.cut) block(k);
        q = k.end;
      }
    }
    pos = el.end;
  }
  return { end: pos, last: maxRel === undefined ? undefined : timecode + maxRel };
}

function vint8(n: number): Uint8Array {
  const out = new Uint8Array(8);
  out[0] = 0x01;
  let v = n;
  for (let i = 7; i >= 1; i--) {
    out[i] = v % 256;
    v = Math.floor(v / 256);
  }
  return out;
}

function fix(buf: Uint8Array, fallbackMs: number): Uint8Array {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // EBML header, then Segment
  let pos = 0;
  let segment: El | undefined;
  for (let i = 0; i < 4; i++) {
    const el = readEl(buf, pos, buf.length);
    if (!el) return buf;
    if (el.id === ID_SEGMENT) { segment = el; break; }
    if (i === 0 && el.id !== 0x1a45dfa3) return buf; // not EBML at all
    if (el.unknown || el.cut) return buf;
    pos = el.end;
  }
  if (!segment) return buf;

  let info: El | undefined;
  let scale = 1_000_000;
  let lastTimecode: number | undefined;
  pos = segment.dataStart;
  for (;;) {
    const el = readEl(buf, pos, segment.end);
    if (!el) break;
    if (el.id === ID_INFO) {
      if (el.unknown || el.cut) return buf;
      info = el;
    } else if (el.id === ID_CLUSTER) {
      const c = scanCluster(buf, el);
      if (c.last !== undefined && (lastTimecode === undefined || c.last > lastTimecode)) lastTimecode = c.last;
      pos = c.end;
      continue;
    } else if (el.unknown || el.cut) break;
    pos = el.end;
  }
  if (!info) return buf;

  // Info children: TimecodeScale, existing Duration
  let durEl: El | undefined;
  pos = info.dataStart;
  for (;;) {
    const el = readEl(buf, pos, info.end);
    if (!el || el.cut) break;
    if (el.id === ID_TIMECODE_SCALE) scale = readUint(buf, el) || scale;
    else if (el.id === ID_DURATION) durEl = el;
    pos = el.end;
  }

  const toUnits = (ms: number) => (ms * 1_000_000) / scale;
  const duration = lastTimecode !== undefined ? lastTimecode + toUnits(FRAME_MS) : toUnits(fallbackMs);
  if (!Number.isFinite(duration) || duration <= 0) return buf;

  if (durEl) {
    const len = durEl.end - durEl.dataStart;
    if (len !== 4 && len !== 8) return buf;
    const old = len === 8 ? dv.getFloat64(durEl.dataStart) : dv.getFloat32(durEl.dataStart);
    if (old > 0) return buf; // already has a real duration
    const out = buf.slice();
    const odv = new DataView(out.buffer);
    if (len === 8) odv.setFloat64(durEl.dataStart, duration);
    else odv.setFloat32(durEl.dataStart, duration);
    return out;
  }

  // Insert Duration (ID 4489, 8-byte float) at the end of Info; Info's size becomes an 8-byte vint.
  const payloadLen = info.end - info.dataStart;
  const newPayload = payloadLen + 11;
  const growth = 11 + (8 - info.sizeLen);
  let segSize: Uint8Array | undefined;
  if (!segment.unknown) {
    // a known Segment size has to grow with its content (same width, or give up)
    const newSize = segment.end - segment.dataStart + growth;
    if (newSize >= 2 ** (7 * segment.sizeLen) - 1) return buf;
    segSize = new Uint8Array(segment.sizeLen);
    let v = newSize;
    for (let i = segment.sizeLen - 1; i >= 0; i--) { segSize[i] = v % 256; v = Math.floor(v / 256); }
    segSize[0]! |= 0x80 >> (segment.sizeLen - 1);
  }

  const out = new Uint8Array(buf.length + growth);
  out.set(buf.subarray(0, info.start));
  let at = info.start;
  // Info ID, unchanged
  out.set(buf.subarray(info.start, info.start + info.idLen), at);
  at += info.idLen;
  out.set(vint8(newPayload), at);
  at += 8;
  out.set(buf.subarray(info.dataStart, info.end), at);
  at += payloadLen;
  out[at++] = 0x44;
  out[at++] = 0x89;
  out[at++] = 0x88;
  new DataView(out.buffer).setFloat64(at, duration);
  at += 8;
  out.set(buf.subarray(info.end), at);
  if (segSize) out.set(segSize, segment.dataStart - segment.sizeLen);
  return out;
}

export function fixWebmDuration(buf: Uint8Array, fallbackMs: number): Uint8Array {
  try {
    return fix(buf, fallbackMs);
  } catch {
    return buf;
  }
}
