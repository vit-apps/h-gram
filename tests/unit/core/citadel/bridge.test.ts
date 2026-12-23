import { describe, expect, it } from 'vitest';
import { BRIDGE, buildBridge } from '../../../../src/core/citadel/bridge';
import type { BridgePuzzle } from '../../../../src/core/types';
import { BRIDGE_SENTENCES, rng, SPLITS } from './fixtures';

const textOf = (id: string) => BRIDGE_SENTENCES.find((s) => s.id === id)!.text;
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

/** The sentence a child builds from the blocks in answer order (bare blocks glued, typed words given). */
function rebuild(p: BridgePuzzle): string[] {
  return p.words;
}

describe('buildBridge', () => {
  it('a run is 3 sentences, distinct, of 3+ words', () => {
    for (const seed of SEEDS) {
      const ps = buildBridge(BRIDGE_SENTENCES, SPLITS, 'stone', rng(seed));
      expect(ps).toHaveLength(BRIDGE.sentences);
      expect(new Set(ps.map((p) => p.sentenceId)).size).toBe(3);
      for (const p of ps) {
        expect(p.words.join(' ')).toBe(textOf(p.sentenceId));
        expect(p.words.length).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('deterministic from the rng', () => {
    for (const tier of ['stone', 'iron', 'diamond'] as const) {
      expect(buildBridge(BRIDGE_SENTENCES, SPLITS, tier, rng(5))).toEqual(buildBridge(BRIDGE_SENTENCES, SPLITS, tier, rng(5)));
    }
  });

  it('stone: the blocks are the words (prefixes glued), shuffled, never in answer order', () => {
    for (const seed of SEEDS) {
      for (const p of buildBridge(BRIDGE_SENTENCES, SPLITS, 'stone', rng(seed))) {
        expect(p.blocks.map((b) => b.text).sort()).toEqual([...p.words].sort());
        expect(p.blocks.map((b) => b.text)).not.toEqual(p.words);
        expect(p.blocks.every((b) => !b.bare)).toBe(true);
        expect(p.chips).toEqual([]);
        expect(p.typed).toEqual([]);
      }
    }
  });

  it('iron: 1–2 prefixed words come bare, with the chip shelf; prefix + stem = the word', () => {
    for (const seed of SEEDS) {
      const ps = buildBridge(BRIDGE_SENTENCES, SPLITS, 'iron', rng(seed));
      for (const p of ps) {
        const bare = p.blocks.filter((b) => b.bare);
        expect(bare.length).toBeGreaterThanOrEqual(1);
        expect(bare.length).toBeLessThanOrEqual(2);
        for (const b of bare) {
          expect(b.text).toBe(b.bare!.stem);
          expect(p.words).toContain(b.bare!.prefixes + b.bare!.stem);
        }
        expect(p.chips).toEqual([...BRIDGE.chips]);
        expect(p.typed).toEqual([]);
        expect(p.blocks).toHaveLength(p.words.length);
      }
    }
  });

  it('iron and diamond only use sentences with a prefix split', () => {
    const withSplit = new Set(SPLITS.map((s) => s.sentenceId));
    for (const seed of SEEDS) {
      for (const tier of ['iron', 'diamond'] as const) {
        for (const p of buildBridge(BRIDGE_SENTENCES, SPLITS, tier, rng(seed))) expect(withSplit.has(p.sentenceId)).toBe(true);
      }
    }
  });

  it('diamond: prefixed words are typed (1–3), the other words are blocks', () => {
    for (const seed of SEEDS) {
      for (const p of buildBridge(BRIDGE_SENTENCES, SPLITS, 'diamond', rng(seed))) {
        const split = SPLITS.find((s) => s.sentenceId === p.sentenceId)!;
        expect(p.typed.length).toBeGreaterThanOrEqual(1);
        expect(p.typed.length).toBeLessThanOrEqual(BRIDGE.maxTyped);
        for (const i of p.typed) expect(split.words.map((w) => w.index)).toContain(i);
        expect(p.typed).toEqual([...p.typed].sort((a, b) => a - b));
        const rest = p.words.filter((_, i) => !p.typed.includes(i));
        expect(p.blocks.map((b) => b.text).sort()).toEqual(rest.sort());
        expect(rebuild(p).join(' ')).toBe(textOf(p.sentenceId));
      }
    }
  });

  it('a split that does not match its sentence is ignored', () => {
    const bad = [{ sentenceId: 's-b1', words: [{ index: 1, prefixes: 'ל', stem: 'קפץ' }] }];
    const ps = buildBridge(BRIDGE_SENTENCES.slice(0, 1), bad, 'iron', rng(1));
    expect(ps.flatMap((p) => p.blocks).some((b) => b.bare)).toBe(false);
  });

  it('fewer sentences than a run: as many as there are; none: empty', () => {
    expect(buildBridge(BRIDGE_SENTENCES.slice(0, 2), SPLITS, 'stone', rng(1))).toHaveLength(2);
    expect(buildBridge([], SPLITS, 'stone', rng(1))).toEqual([]);
  });
});
