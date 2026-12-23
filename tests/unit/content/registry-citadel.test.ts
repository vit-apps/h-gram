import { describe, expect, it } from 'vitest';
import { citadelContent } from '../../../src/content/citadel';
import { BIOMES } from '../../../src/content/biomes';
import { createContentRegistry } from '../../../src/content/registry';
import { createInitialState } from '../../../src/core/state';
import type { ContentItem, ParentList, SaveState } from '../../../src/core/types';

const WORLD = { size: [4, 4, 4] as [number, number, number], blocks: '', avatar: { x: 0, z: 0 } };

function stateWithParentList(): SaveState {
  const s = createInitialState(Date.now(), WORLD);
  const item: ContentItem = { id: 'p-l1-1', kind: 'word', text: 'שולחן', grade: 3, biome: 'meadow', tags: ['basic'], source: 'parent', listId: 'l1' };
  const list: ParentList = { id: 'l1', title: 'רשימה', createdAt: 0, active: true, items: [item], questDone: false };
  s.parentLists = [list];
  return s;
}

describe('ContentRegistry and the citadel items (plan 2026-12-23, review focus 4)', () => {
  const reg = createContentRegistry();
  const items = reg.citadel().items;

  it('the citadel has items, families, homophones, prefix splits and 12 scrolls', () => {
    const c = reg.citadel();
    expect(items.length).toBeGreaterThan(50);
    expect(c.families.length).toBeGreaterThanOrEqual(28);
    expect(c.homophones.length).toBeGreaterThanOrEqual(20);
    expect(c.prefixSplits.length).toBeGreaterThan(100);
    expect(c.scrolls).toHaveLength(12);
    expect(c).toBe(citadelContent());
  });

  it('every citadel item resolves through get() to the same item', () => {
    for (const i of items) expect(reg.get(i.id), i.id).toBe(i);
  });

  it('every citadel item is track citadel, grade 6', () => {
    for (const i of items) expect([i.track, i.grade], i.id).toEqual(['citadel', 6]);
  });

  it('no citadel item is in all() or in any byBiome()', () => {
    const ids = new Set(items.map((i) => i.id));
    expect(reg.all().filter((i) => ids.has(i.id) || i.track === 'citadel')).toEqual([]);
    for (const b of BIOMES) {
      expect(reg.byBiome(b.id).filter((i) => ids.has(i.id) || i.track === 'citadel'), b.id).toEqual([]);
    }
  });

  it('still none after the parent lists are refreshed, and parent items join all() only', () => {
    reg.refreshParentItems(stateWithParentList());
    const ids = new Set(items.map((i) => i.id));
    expect(reg.all().some((i) => i.id === 'p-l1-1')).toBe(true);
    expect(reg.all().filter((i) => ids.has(i.id))).toEqual([]);
    for (const b of BIOMES) expect(reg.byBiome(b.id).filter((i) => ids.has(i.id)), b.id).toEqual([]);
    for (const i of items) expect(reg.get(i.id), i.id).toBe(i);
  });

  it('every id the citadel content points at resolves: family members, homophone and scroll sentences, splits', () => {
    const c = reg.citadel();
    const missing: string[] = [];
    for (const f of c.families) for (const m of f.members) if (!m.itemId || !reg.get(m.itemId)) missing.push(`${f.id}: ${m.text}`);
    for (const h of c.homophones) for (const id of h.sentenceIds) if (reg.get(id)?.kind !== 'sentence') missing.push(id);
    for (const s of c.scrolls) for (const id of s.sentenceIds) if (reg.get(id)?.kind !== 'sentence') missing.push(id);
    for (const p of c.prefixSplits) {
      const s = reg.get(p.sentenceId);
      if (s?.kind !== 'sentence' || s.track === 'citadel') missing.push(p.sentenceId);
    }
    expect(missing).toEqual([]);
  });

  it('bank family members are bank items (in all()); the rest are citadel items', () => {
    const all = new Set(reg.all().map((i) => i.id));
    for (const f of reg.citadel().families) {
      for (const m of f.members) {
        const item = reg.get(m.itemId!)!;
        expect(item.track === 'citadel' ? !all.has(item.id) : all.has(item.id), `${f.id}: ${m.text}`).toBe(true);
      }
    }
  });
});
