import { describe, it, expect } from 'vitest';
import { fitWithin, grayscaleStretch, mapOcrProgress } from '../../../src/platform/ocr';

describe('fitWithin', () => {
  it('downscales the longer side to the max and keeps the aspect ratio', () => {
    expect(fitWithin(4000, 3000)).toEqual({ w: 2000, h: 1500 });
    expect(fitWithin(3000, 4000)).toEqual({ w: 1500, h: 2000 });
    expect(fitWithin(8000, 100, 2000)).toEqual({ w: 2000, h: 25 });
  });
  it('never upscales and never returns 0', () => {
    expect(fitWithin(800, 600)).toEqual({ w: 800, h: 600 });
    expect(fitWithin(20000, 1)).toEqual({ w: 2000, h: 1 });
  });
});

describe('grayscaleStretch', () => {
  const px = (r: number, g: number, b: number) => [r, g, b, 255];
  it('turns a low-contrast photo into full-range black/white', () => {
    // 100 light-grey (paper, 180) and 100 mid-grey (pencil, 120) pixels
    const arr: number[] = [];
    for (let i = 0; i < 100; i++) arr.push(...px(180, 180, 180));
    for (let i = 0; i < 100; i++) arr.push(...px(120, 120, 120));
    const data = new Uint8ClampedArray(arr);
    grayscaleStretch(data);
    expect(data[0]).toBe(255);          // paper -> white
    expect(data[100 * 4]).toBe(0);      // pencil -> black
    expect(data[1]).toBe(data[0]); expect(data[2]).toBe(data[0]);
    expect(data[3]).toBe(255);
  });
  it('converts colour to luma and leaves a flat image alone (no divide blow-up)', () => {
    const data = new Uint8ClampedArray([...px(200, 0, 0), ...px(200, 0, 0), ...px(200, 0, 0)]);
    grayscaleStretch(data);
    expect(data[0]).toBe(59); // 0.299 * 200
    expect(Array.from(data.slice(0, 4))).toEqual([59, 59, 59, 255]);
  });
});

describe('mapOcrProgress', () => {
  it('is monotonic across phases and ignores unknown statuses', () => {
    expect(mapOcrProgress('loading tesseract core', 1)).toBeCloseTo(0.1);
    expect(mapOcrProgress('loading language traineddata', 1)).toBeCloseTo(0.25);
    expect(mapOcrProgress('recognizing text', 0)).toBeCloseTo(0.3);
    expect(mapOcrProgress('recognizing text', 1)).toBeCloseTo(1);
    expect(mapOcrProgress('whatever', 0.5)).toBeNull();
  });
});
