import { describe, expect, it } from 'vitest';
import { buildDuel, DUEL } from '../../../../src/core/citadel/duel';
import { DUEL_SENTENCES, HOMOPHONES, rng } from './fixtures';

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const byId = (id: string) => DUEL_SENTENCES.find((s) => s.id === id)!;

describe('buildDuel', () => {
  it('best of 5: 5 rounds of distinct context sentences', () => {
    for (const seed of SEEDS) {
      const rs = buildDuel(DUEL_SENTENCES, HOMOPHONES, 'stone', rng(seed));
      expect(rs).toHaveLength(DUEL.rounds);
      expect(new Set(rs.map((r) => r.sentenceId)).size).toBe(5);
    }
  });

  it('deterministic from the rng', () => {
    for (const tier of ['stone', 'iron', 'diamond'] as const) {
      expect(buildDuel(DUEL_SENTENCES, HOMOPHONES, tier, rng(3))).toEqual(buildDuel(DUEL_SENTENCES, HOMOPHONES, tier, rng(3)));
    }
  });

  it('each gap is the choice slot: the answer is the word there, the options are the homophones', () => {
    for (const seed of SEEDS) {
      for (const r of buildDuel(DUEL_SENTENCES, HOMOPHONES, 'stone', rng(seed))) {
        const s = byId(r.sentenceId);
        expect(r.words.join(' ')).toBe(s.text);
        expect(r.gaps).toHaveLength(1);
        const g = r.gaps[0]!;
        expect(g.index).toBe(s.choice!.index);
        expect(g.answer).toBe(r.words[g.index]);
        expect([...g.options].sort()).toEqual([...s.choice!.options].sort());
      }
    }
  });

  it('the options are shuffled (the answer is not always first)', () => {
    const firsts = new Set<boolean>();
    for (const seed of SEEDS) for (const r of buildDuel(DUEL_SENTENCES, HOMOPHONES, 'stone', rng(seed))) firsts.add(r.gaps[0]!.options[0] === r.gaps[0]!.answer);
    expect(firsts).toEqual(new Set([true, false]));
  });

  it('stone reads aloud; iron does not; diamond types the gap', () => {
    const [stone, iron, diamond] = (['stone', 'iron', 'diamond'] as const).map((t) => buildDuel(DUEL_SENTENCES, HOMOPHONES, t, rng(2)));
    expect(stone!.every((r) => r.readAloud && !r.typed)).toBe(true);
    expect(iron!.every((r) => !r.readAloud && !r.typed)).toBe(true);
    expect(diamond!.every((r) => r.readAloud && r.typed)).toBe(true);
  });

  it('iron: a sentence holding both words of the pair gets a 2nd gap', () => {
    let seen = false;
    for (const seed of SEEDS) {
      for (const r of buildDuel(DUEL_SENTENCES, HOMOPHONES, 'iron', rng(seed))) {
        if (r.sentenceId !== 's-d5') { expect(r.gaps).toHaveLength(1); continue; }
        seen = true;
        expect(r.gaps.map((g) => g.answer).sort()).toEqual(['כן', 'קן']);
        expect(r.gaps.map((g) => g.index)).toEqual([0, 4]);
      }
    }
    expect(seen).toBe(true);
  });

  it('stone prefers step-A sets; diamond may use every step', () => {
    const stepOf = new Map(HOMOPHONES.flatMap((h) => h.sentenceIds.map((id) => [id, h.step] as const)));
    for (const seed of SEEDS) {
      const stone = buildDuel(DUEL_SENTENCES, HOMOPHONES, 'stone', rng(seed));
      // 4 step-A sentences exist, so at most one round may come from a later step
      expect(stone.filter((r) => stepOf.get(r.sentenceId) !== 'A').length).toBeLessThanOrEqual(1);
    }
    const steps = new Set<string>();
    for (const seed of SEEDS) for (const r of buildDuel(DUEL_SENTENCES, HOMOPHONES, 'diamond', rng(seed))) steps.add(stepOf.get(r.sentenceId)!);
    expect(steps).toEqual(new Set(['A', 'B', 'C']));
  });

  it('sentences with a broken choice are skipped', () => {
    const broken = [
      { ...DUEL_SENTENCES[0]!, id: 's-bad1', choice: { index: 9, options: ['אור', 'עור'] } },
      { ...DUEL_SENTENCES[0]!, id: 's-bad2', choice: { index: 2, options: ['עור'] } },
      { ...DUEL_SENTENCES[0]!, id: 's-bad3', choice: { index: 2, options: ['עור', 'חור'] } },
      { ...DUEL_SENTENCES[0]!, id: 's-bad4', choice: undefined },
    ];
    expect(buildDuel(broken, [], 'stone', rng(1))).toEqual([]);
  });

  it('fewer than 5 sentences: one round each', () => {
    expect(buildDuel(DUEL_SENTENCES.slice(0, 3), HOMOPHONES, 'stone', rng(1))).toHaveLength(3);
  });

  it('the same pair never twice in a row when another pair is available', () => {
    const setOf = new Map(HOMOPHONES.flatMap((h) => h.sentenceIds.map((id) => [id, h.id] as const)));
    for (const seed of SEEDS) {
      const rs = buildDuel(DUEL_SENTENCES, HOMOPHONES, 'diamond', rng(seed));
      for (let i = 1; i < rs.length; i++) expect(setOf.get(rs[i]!.sentenceId)).not.toBe(setOf.get(rs[i - 1]!.sentenceId));
    }
  });
});
