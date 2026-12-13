import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { fixWebmDuration } from '../../../src/platform/webm-duration';

// ---- a minimal EBML reader of our own (not the code under test) ----
interface El { id: number; start: number; dataStart: number; end: number; unknown: boolean }

function readEl(b: Uint8Array, pos: number, limit: number): El | undefined {
  if (pos >= limit) return undefined;
  let idLen = 1;
  while (idLen <= 4 && !(b[pos]! & (0x80 >> (idLen - 1)))) idLen++;
  if (idLen > 4) return undefined;
  let id = 0;
  for (let i = 0; i < idLen; i++) id = id * 256 + b[pos + i]!;
  const sp = pos + idLen;
  let sLen = 1;
  while (sLen <= 8 && !(b[sp]! & (0x80 >> (sLen - 1)))) sLen++;
  if (sLen > 8) return undefined;
  let size = b[sp]! & (0xff >> sLen);
  let allOnes = size === (0xff >> sLen);
  for (let i = 1; i < sLen; i++) {
    size = size * 256 + b[sp + i]!;
    if (b[sp + i] !== 0xff) allOnes = false;
  }
  const dataStart = sp + sLen;
  return { id, start: pos, dataStart, end: allOnes ? limit : Math.min(limit, dataStart + size), unknown: allOnes };
}
function kids(b: Uint8Array, el: El): El[] {
  const out: El[] = [];
  let p = el.dataStart;
  for (;;) {
    const k = readEl(b, p, el.end);
    if (!k) break;
    out.push(k);
    p = k.end;
  }
  return out;
}
function info(b: Uint8Array) {
  const top = (() => { const o: El[] = []; let p = 0; for (;;) { const e = readEl(b, p, b.length); if (!e) break; o.push(e); p = e.end; } return o; })();
  const seg = top.find((e) => e.id === 0x18538067)!;
  const inf = kids(b, seg).find((e) => e.id === 0x1549a966)!;
  const dur = kids(b, inf).find((e) => e.id === 0x4489);
  let value: number | undefined;
  if (dur) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    value = dur.end - dur.dataStart === 8 ? dv.getFloat64(dur.dataStart) : dv.getFloat32(dur.dataStart);
  }
  return { seg, inf, dur, value };
}

const here = dirname(fileURLToPath(import.meta.url));
const input = new Uint8Array(readFileSync(join(here, 'fixtures', 'rec.webm')));
const same = (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b));

describe('fixWebmDuration on a real MediaRecorder file', () => {
  it('the input has no Duration (pins the bug)', () => {
    expect(info(input).dur).toBeUndefined();
  });

  const out = fixWebmDuration(input, 6000);

  it('writes a Duration of about 4000 ms into Info', () => {
    const o = info(out);
    expect(o.dur).toBeDefined();
    expect(o.value!).toBeGreaterThan(3700);
    expect(o.value!).toBeLessThan(4300);
  });

  it('is otherwise byte-identical: everything before Info and everything after it', () => {
    const a = info(input).inf;
    const b = info(out).inf;
    expect(same(out.subarray(0, b.start), input.subarray(0, a.start))).toBe(true);
    expect(same(out.subarray(b.end), input.subarray(a.end))).toBe(true);
    // the old Info payload is kept in front of the new Duration element
    expect(same(out.subarray(b.dataStart, b.dataStart + (a.end - a.dataStart)), input.subarray(a.dataStart, a.end))).toBe(true);
  });

  it('an already fixed file comes back unchanged', () => {
    expect(fixWebmDuration(out, 1)).toBe(out);
  });

  it('uses the fallback when there are no clusters to read', () => {
    const seg = info(input).seg;
    const cl = kids(input, seg).find((e) => e.id === 0x1f43b675)!;
    const headOnly = input.subarray(0, cl.start);
    const res = fixWebmDuration(headOnly, 6000);
    expect(info(res).value).toBe(6000);
  });

  it('garbage and empty input come back as the input and never throw', () => {
    expect(fixWebmDuration(new Uint8Array(0), 1000)).toHaveLength(0);
    let seed = 7;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 0x100000000;
    for (let i = 0; i < 50; i++) {
      const g = Uint8Array.from({ length: 1 + Math.floor(rnd() * 2000) }, () => Math.floor(rnd() * 256));
      const r = fixWebmDuration(g, 1000);
      expect(same(r, g)).toBe(true);
    }
    // an mp4 is not webm
    const mp4 = new Uint8Array(readFileSync(join(here, 'fixtures', 'frag-v.mp4')));
    expect(fixWebmDuration(mp4, 1000)).toBe(mp4);
  });

  it('survives random corruption and cuts without throwing', () => {
    let seed = 3;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 0x100000000;
    for (let i = 0; i < 200; i++) {
      const c = input.slice(0, 20000);
      for (let k = 0; k < 5; k++) c[Math.floor(rnd() * c.length)] = Math.floor(rnd() * 256);
      expect(() => fixWebmDuration(c, 1000)).not.toThrow();
      expect(() => fixWebmDuration(input.subarray(0, Math.floor(rnd() * input.length)), 1000)).not.toThrow();
    }
  });
});
