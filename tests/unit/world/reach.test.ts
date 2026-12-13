import { describe, expect, it } from 'vitest';
import { DEFAULT_REACH, inReachCell } from '../../../src/world/reach';

describe('inReachCell', () => {
  const av = { x: 5, y: 3, z: 5 }; // avatar cell, feet y = 3
  const r = DEFAULT_REACH;

  it('matches the rule: (1,0) (1,1) (2,0) (2,1) in, (2,2) out', () => {
    for (const [dx, dz] of [[1, 0], [1, 1], [2, 0], [2, 1], [0, 2], [-2, -1], [-1, 2]] as const) {
      expect(inReachCell(av, { x: 5 + dx, y: 3, z: 5 + dz }, r)).toBe(true);
    }
    for (const [dx, dz] of [[2, 2], [3, 0], [-2, 2], [0, -3]] as const) {
      expect(inReachCell(av, { x: 5 + dx, y: 3, z: 5 + dz }, r)).toBe(false);
    }
  });

  it('height window: dy in [-down-1, up]', () => {
    // The ground block under the feet is dy = -1.
    expect(inReachCell(av, { x: 6, y: 2, z: 5 }, r)).toBe(true);
    expect(inReachCell(av, { x: 6, y: 0, z: 5 }, r)).toBe(true); // dy -3 = -down-1
    expect(inReachCell(av, { x: 6, y: -1, z: 5 }, r)).toBe(false);
    expect(inReachCell(av, { x: 6, y: 5, z: 5 }, r)).toBe(true); // dy +2
    expect(inReachCell(av, { x: 6, y: 6, z: 5 }, r)).toBe(false);
  });

  it('uses the reach passed in', () => {
    expect(inReachCell(av, { x: 8, y: 3, z: 5 }, { radius: 3, up: 2, down: 2 })).toBe(true);
  });
});
