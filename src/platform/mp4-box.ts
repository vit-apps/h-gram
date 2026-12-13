/**
 * Pure ISO-BMFF (MP4) byte helpers: a box reader, a FullBox reader and box writers.
 * Everything is big-endian. No DOM, no side effects.
 */

export interface Mp4Box {
  type: string;
  /** Offset of the first header byte. */
  start: number;
  /** Header length: 8, or 16 for a 64-bit largesize box. */
  header: number;
  /** Offset one past the last byte, as declared by the box (may be past the buffer: see `truncated`). */
  end: number;
  /** The declared end lies beyond the range that was scanned (cut file). */
  truncated: boolean;
}

export function view(buf: Uint8Array): DataView {
  return new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
}

export function fourcc(buf: Uint8Array, at: number): string {
  return String.fromCharCode(buf[at]!, buf[at + 1]!, buf[at + 2]!, buf[at + 3]!);
}

/**
 * Read the sibling boxes in [start, end). Handles size==1 (64-bit largesize) and
 * size==0 (to the end of the range). Stops at the first malformed or truncated box
 * (a truncated one is still returned, flagged).
 */
export function readBoxes(buf: Uint8Array, start = 0, end = buf.length): Mp4Box[] {
  const out: Mp4Box[] = [];
  const dv = view(buf);
  const limit = Math.min(end, buf.length);
  let pos = start;
  while (pos + 8 <= limit) {
    let size = dv.getUint32(pos);
    const type = fourcc(buf, pos + 4);
    let header = 8;
    if (size === 1) {
      if (pos + 16 > limit) break;
      size = dv.getUint32(pos + 8) * 0x100000000 + dv.getUint32(pos + 12);
      header = 16;
    } else if (size === 0) {
      size = limit - pos;
    }
    if (size < header || !Number.isSafeInteger(size)) break;
    const boxEnd = pos + size;
    const truncated = boxEnd > limit;
    out.push({ type, start: pos, header, end: boxEnd, truncated });
    if (truncated) break;
    pos = boxEnd;
  }
  return out;
}

/** First child box of this type inside a container box. */
export function findChild(buf: Uint8Array, parent: Mp4Box, type: string): Mp4Box | undefined {
  return readBoxes(buf, parent.start + parent.header, parent.end).find((b) => b.type === type);
}

export function childBoxes(buf: Uint8Array, parent: Mp4Box): Mp4Box[] {
  return readBoxes(buf, parent.start + parent.header, parent.end);
}

export interface FullBoxInfo {
  version: number;
  flags: number;
  /** Offset of the first byte after version/flags. */
  body: number;
}

export function readFullBox(buf: Uint8Array, box: Mp4Box): FullBoxInfo {
  const at = box.start + box.header;
  if (at + 4 > box.end) throw new Error('short fullbox');
  const v = view(buf).getUint32(at);
  return { version: v >>> 24, flags: v & 0xffffff, body: at + 4 };
}

// ---- writers ----

export function u8(...n: number[]): Uint8Array {
  return Uint8Array.from(n);
}
export function u16(n: number): Uint8Array {
  const b = new Uint8Array(2);
  view(b).setUint16(0, n);
  return b;
}
export function u32(n: number): Uint8Array {
  const b = new Uint8Array(4);
  view(b).setUint32(0, n >>> 0);
  return b;
}
export function i32(n: number): Uint8Array {
  const b = new Uint8Array(4);
  view(b).setInt32(0, n);
  return b;
}
export function u64(n: number): Uint8Array {
  const b = new Uint8Array(8);
  const d = view(b);
  d.setUint32(0, Math.floor(n / 0x100000000));
  d.setUint32(4, n % 0x100000000);
  return b;
}
export function tag(s: string): Uint8Array {
  return Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
}
export function zeros(n: number): Uint8Array {
  return new Uint8Array(n);
}
/** Big-endian u32 array (used for stsz/stco/stss entries). */
export function u32s(values: ArrayLike<number>): Uint8Array {
  const b = new Uint8Array(values.length * 4);
  const d = view(b);
  for (let i = 0; i < values.length; i++) d.setUint32(i * 4, values[i]! >>> 0);
  return b;
}
export function u64s(values: ArrayLike<number>): Uint8Array {
  const b = new Uint8Array(values.length * 8);
  for (let i = 0; i < values.length; i++) b.set(u64(values[i]!), i * 8);
  return b;
}

export function concat(...parts: Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Plain box: 32-bit size + type + payload parts. */
export function mkBox(type: string, ...parts: Uint8Array[]): Uint8Array {
  const payload = concat(...parts);
  return concat(u32(payload.length + 8), tag(type), payload);
}

/** FullBox: a plain box whose payload starts with version (1 byte) and flags (3 bytes). */
export function mkFullBox(type: string, version: number, flags: number, ...parts: Uint8Array[]): Uint8Array {
  return mkBox(type, u32(((version & 0xff) << 24) | (flags & 0xffffff)), ...parts);
}
