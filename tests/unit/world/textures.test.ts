import { describe, expect, it } from 'vitest';
import { parseColor, patternSize, patternToRGBA, patternColors } from '../../../src/world/pixels';

describe('pixels', () => {
  it('parses hex and rgba colors', () => {
    expect(parseColor('#fff')).toEqual([255, 255, 255, 255]);
    expect(parseColor('#5fae3a')).toEqual([0x5f, 0xae, 0x3a, 255]);
    expect(parseColor('#00000080')).toEqual([0, 0, 0, 128]);
    expect(parseColor('rgba(10, 20, 30, 0.5)')).toEqual([10, 20, 30, 128]);
    expect(parseColor('nonsense')).toEqual([255, 0, 255, 255]);
  });

  it('turns a pattern into RGBA pixels, "." and unknown keys transparent', () => {
    const p = { palette: { a: '#ff0000', b: '#00ff00' }, rows: ['ab', '.a', 'bz'] };
    expect(patternSize(p)).toEqual([2, 3]);
    const px = patternToRGBA(p);
    expect(px.length).toBe(2 * 3 * 4);
    expect(Array.from(px.slice(0, 8))).toEqual([255, 0, 0, 255, 0, 255, 0, 255]);
    expect(px[4 * 2 + 3]).toBe(0); // '.' → transparent
    expect(px[4 * 5 + 3]).toBe(0); // unknown key → transparent
  });

  it('lists opaque colors weighted by use, for particles', () => {
    const p = { palette: { a: '#ff0000', b: '#00ff00' }, rows: ['aab', '...'] };
    const cs = patternColors(p);
    expect(cs.length).toBe(3);
    expect(cs.filter((c) => c === 0xff0000).length).toBe(2);
  });
});
