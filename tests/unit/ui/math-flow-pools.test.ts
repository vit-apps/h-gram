// @vitest-environment happy-dom
/**
 * U-FLOW, Review Focus 4: the citadel's items are in the night and prune pools (and nowhere else), so a citadel
 * miss becomes a night creature and is not pruned by a world mount.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyAnswer } from '../../../src/core/progression';
import { NIGHT, pruneNight } from '../../../src/core/scheduler';
import type { ContentItem } from '../../../src/core/types';
import { maybeStartNight, pruneNightNow } from '../../../src/ui/flow';
import { islandPool, knownPool } from '../../../src/ui/math-flow';
import { makeHarness, NOW, setProgress } from './math-harness';
import type { Harness } from './math-harness';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

const citadelItems = (h: Harness): ContentItem[] => h.ctx.content.citadel().items;
const citadelWords = (h: Harness): ContentItem[] => citadelItems(h).filter((i) => i.kind === 'word');

describe('the registry the pools are built on', () => {
  it('has citadel items, and none of them is in all() or byBiome() (word pools unchanged)', () => {
    const h = makeHarness();
    const all = new Set(h.ctx.content.all().map((i) => i.id));
    expect(citadelItems(h).length).toBeGreaterThan(0);
    for (const i of citadelItems(h)) {
      expect(all.has(i.id)).toBe(false);
      expect(h.ctx.content.get(i.id)).toBeDefined();
      expect(h.ctx.content.byBiome(i.biome).some((x) => x.id === i.id)).toBe(false);
    }
  });
});

describe('islandPool', () => {
  it('on the word island is the word content plus the citadel items, each id once', () => {
    const h = makeHarness();
    const ids = islandPool(h.ctx).map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(h.ctx.content.all().length + citadelItems(h).length);
    for (const i of citadelItems(h)) expect(ids).toContain(i.id);
  });

  it('on the math island is only the math catalog: no citadel items and no words', () => {
    const h = makeHarness({ island: 'math' });
    const ids = islandPool(h.ctx).map((i) => i.id);
    expect(ids.length).toBe(h.ctx.math.catalog().items.length);
    expect(ids.every((id) => /^[mf]-/.test(id))).toBe(true);
    for (const i of citadelItems(h)) expect(ids).not.toContain(i.id);
  });

  it('does not touch ContentRegistry.all()', () => {
    const h = makeHarness();
    const before = h.ctx.content.all().length;
    islandPool(h.ctx);
    knownPool(h.ctx);
    expect(h.ctx.content.all().length).toBe(before);
  });

  it('survives a word-only fake content registry without citadel()', () => {
    const h = makeHarness();
    const bare = { ...h.ctx.content } as Record<string, unknown>;
    delete bare.citadel;
    (h.ctx as { content: unknown }).content = bare;
    expect(islandPool(h.ctx).length).toBe(h.ctx.content.all().length);
    expect(knownPool(h.ctx).length).toBe(h.ctx.content.all().length + h.ctx.math.catalog().items.length);
  });
});

describe('knownPool', () => {
  it('is words + citadel items + math items, from either island', () => {
    for (const island of ['word', 'math'] as const) {
      const h = makeHarness({ island });
      const ids = new Set(knownPool(h.ctx).map((i) => i.id));
      expect(ids.size).toBe(h.ctx.content.all().length + citadelItems(h).length + h.ctx.math.catalog().items.length);
      for (const i of citadelItems(h)) expect(ids.has(i.id)).toBe(true);
      expect(ids.has('m-add.1')).toBe(true);
      expect(ids.has('f-3x7')).toBe(true);
    }
  });
});

describe('a citadel miss survives the prune and becomes a night creature', () => {
  it('a miss recorded by the core stays in pendingMisses through pruneNightNow, on either island', () => {
    for (const island of ['word', 'math'] as const) {
      const h = makeHarness({ island });
      const item = citadelWords(h)[0] as ContentItem;
      h.ctx.store.update((s) => {
        applyAnswer(s, { id: item.id, kind: item.kind, correct: false, timeMs: 0, masteryTimeMs: 0, statsOnly: false, points: 1, xp: 0, mastery: {} }, NOW);
      });
      expect(h.state().night.pendingMisses).toContain(item.id);
      expect(pruneNightNow(h.ctx)).toBe(false);
      expect(h.state().night.pendingMisses).toContain(item.id);
    }
  });

  it('without the citadel items in the pool the same miss would be dropped (the pre-U-FLOW bug)', () => {
    const h = makeHarness();
    const item = citadelWords(h)[0] as ContentItem;
    h.state().night.pendingMisses = [item.id];
    const removed = pruneNight(h.state(), h.ctx.content.all());
    expect(removed).toEqual([item.id]);
  });

  it('a citadel creature already in tonight\'s mobs is not pruned either, and the night keeps going', () => {
    const h = makeHarness();
    const item = citadelWords(h)[0] as ContentItem;
    const s = h.state();
    s.night.active = true;
    s.night.mobs = [item.id];
    s.night.lastNightDay = '2026-12-13';
    expect(pruneNightNow(h.ctx)).toBe(false);
    expect(h.state().night.mobs).toEqual([item.id]);
    expect(h.state().night.active).toBe(true);
  });

  it('an id that is in no pool at all is still pruned', () => {
    const h = makeHarness();
    const item = citadelWords(h)[0] as ContentItem;
    h.state().night.pendingMisses = [item.id, 'w-no-such-item'];
    pruneNightNow(h.ctx);
    expect(h.state().night.pendingMisses).toEqual([item.id]);
  });

  it('enough misses start a night on the word island, and the citadel item is one of its mobs', () => {
    const h = makeHarness();
    const cit = citadelWords(h).slice(0, 2);
    const plain = h.ctx.content.all().filter((c) => c.kind === 'word').slice(0, NIGHT.firstNightMisses - 2);
    h.state().night.pendingMisses = [...cit.map((c) => c.id), ...plain.map((c) => c.id)];
    expect(maybeStartNight(h.ctx, false)).toBe(true);
    const night = h.state().night;
    expect(night.active).toBe(true);
    for (const c of cit) expect(night.mobs).toContain(c.id);
    expect(night.pendingMisses).toEqual([]);
  });

  it('a citadel sentence item works as a creature too (get() resolves it for the night screen)', () => {
    const h = makeHarness();
    const sentence = citadelItems(h).find((i) => i.kind === 'sentence') as ContentItem;
    h.state().night.pendingMisses = [sentence.id];
    expect(pruneNightNow(h.ctx)).toBe(false);
    expect(h.ctx.content.get(sentence.id)?.id).toBe(sentence.id);
  });

  it('on the math island a citadel miss is kept but does not start a math night by itself', () => {
    const h = makeHarness({ island: 'math' });
    const item = citadelWords(h)[0] as ContentItem;
    h.state().night.pendingMisses = [item.id];
    // the math island's night is built from its own pool: the citadel id waits for the word island
    expect(maybeStartNight(h.ctx, false)).toBe(false);
    expect(h.state().night.pendingMisses).toContain(item.id);
  });
});

describe('a due citadel item the child practised becomes a creature on the word island only', () => {
  it('is in the word night pool when due', () => {
    const h = makeHarness();
    const item = citadelWords(h)[0] as ContentItem;
    setProgress(h.state(), item.id, 1, { due: NOW - 1000 });
    const pool = islandPool(h.ctx);
    expect(pool.map((i) => i.id)).toContain(item.id);
  });

  it('an unseen citadel item is never due, so it never becomes a creature on its own', () => {
    const h = makeHarness();
    h.state().night.lastNightDay = '2026-12-12';
    expect(maybeStartNight(h.ctx, true)).toBe(false);
    expect(h.state().night.mobs.some((id) => id.startsWith('w-adv-') || id.startsWith('s-adv-'))).toBe(false);
  });
});
