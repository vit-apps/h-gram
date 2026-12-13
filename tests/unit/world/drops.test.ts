import { describe, expect, it } from 'vitest';
import { DROP_CAP, DropSlots, dropTileBlock } from '../../../src/world/drops';

const d = (id: number) => ({ id, item: 'dirt' as const, count: 1, x: 1, y: 1, z: 1 });

describe('DropSlots', () => {
  it('assigns slots and reuses freed ones', () => {
    const s = new DropSlots(DROP_CAP);
    s.sync([d(1), d(2), d(3)]);
    expect(s.slotOf(1)).toBe(0);
    expect(s.slotOf(2)).toBe(1);
    expect(s.slotOf(3)).toBe(2);
    s.sync([d(1), d(3)]);
    expect(s.slotOf(2)).toBe(-1);
    expect(s.slotOf(1)).toBe(0);
    expect(s.slotOf(3)).toBe(2);
    s.sync([d(1), d(3), d(9)]);
    expect(s.slotOf(9)).toBe(1); // freed slot reused
    expect(s.count()).toBe(3);
  });

  it('reports which ids are new on each sync', () => {
    const s = new DropSlots(DROP_CAP);
    expect(s.sync([d(1), d(2)])).toEqual([1, 2]);
    expect(s.sync([d(1), d(2), d(5)])).toEqual([5]);
    expect(s.sync([d(5)])).toEqual([]);
  });

  it('caps at 24 drops (extra ones are not shown)', () => {
    expect(DROP_CAP).toBe(24);
    const s = new DropSlots(DROP_CAP);
    s.sync(Array.from({ length: 30 }, (_, i) => d(i + 1)));
    expect(s.count()).toBe(24);
    expect(s.slotOf(25)).toBe(-1);
    const used = new Set(Array.from({ length: 24 }, (_, i) => s.slotOf(i + 1)));
    expect(used.size).toBe(24);
    for (const u of used) expect(u).toBeGreaterThanOrEqual(0);
  });

  it('release frees a slot immediately (collected drop)', () => {
    const s = new DropSlots(4);
    s.sync([d(1), d(2)]);
    s.release(1);
    expect(s.slotOf(1)).toBe(-1);
    s.sync([d(2), d(7)]);
    expect(s.slotOf(7)).toBe(0);
  });
});

describe('dropTileBlock', () => {
  it('blocks draw as themselves, materials as a matching block', () => {
    expect(dropTileBlock('grass')).toBe('grass');
    expect(dropTileBlock('coal')).toBe('coal-ore');
    expect(dropTileBlock('iron')).toBe('iron-block');
    expect(dropTileBlock('gold')).toBe('gold-block');
    expect(dropTileBlock('diamond')).toBe('diamond-block');
    expect(dropTileBlock('pickaxe')).toBe('planks');
  });
});

describe('DropSlots.idAt', () => {
  it('maps slots back to ids for allocation-free iteration', () => {
    const s = new DropSlots(3);
    s.sync([d(4), d(8)]);
    expect([s.idAt(0), s.idAt(1), s.idAt(2)]).toEqual([4, 8, -1]);
    s.release(4);
    expect(s.idAt(0)).toBe(-1);
  });
});
