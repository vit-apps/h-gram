/**
 * Phase-2 ladder and catalog registration (M-LADDER; plan 2026-12-23 §A.6, math-ladders.md §10).
 * The expected tables are written out here by hand from the plan, never read back from the code.
 */
import { describe, expect, it } from 'vitest';
import { MATH_BIOMES, factGroup, factId, factItems, mathCatalog } from '../../../src/math/catalog';
import { ALL_LEVELS, MATH_LEVELS, columnParamsFor, levelDef, recoveryColumnParams } from '../../../src/math/ladders';
import type { ColumnParams } from '../../../src/math/ladders';
import type { MathBiomeId, MathFactItem, MathLevelItem, MathSkill } from '../../../src/core/types';

/** Plan §A.6: each biome's list, in list order. Phase-1 lists first, unchanged, then the appended tail. */
const BIOME_LEVELS: Record<MathBiomeId, string[]> = {
  quarry: ['add.1', 'add.2', 'add.3', 'add.4'],
  canyon: ['sub.1', 'sub.2', 'sub.3', 'add.5', 'sub.4'],
  valley: ['add.6', 'sub.5', 'sub.6', 'add.7', 'sub.7', 'add.8', 'sub.8'],
  towers: ['mul.1', 'mul.2', 'mul.3', 'mul.4', 'mul.5', 'round.1', 'round.2', 'round.3', 'mul.6', 'round.4'],
  wells: ['cmp.1', 'fadd.1', 'cmp.2', 'fadd.2', 'cmp.3', 'cmp.4', 'fadd.3'],
  falls: ['fadd.4', 'fsub.1', 'cmp.5', 'fmix.1', 'fadd.5', 'fsub.2', 'cmp.6', 'fmix.2', 'fadd.6', 'cmp.7', 'cmp.8'],
  farm: ['rect.1', 'rect.2', 'rect.3', 'rect.4', 'rect.5', 'rect.6', 'rect.7', 'rect.8'],
  temple: ['poly.1', 'poly.2', 'poly.3', 'poly.4', 'poly.5', 'poly.6', 'poly.7', 'poly.8', 'poly.9'],
  village: ['ops.1', 'word.1', 'ops.2', 'word.2', 'ops.3', 'word.3', 'ops.4', 'word.4', 'ops.5', 'word.5', 'word.6'],
};

const COUNTS: Record<MathSkill, number> = {
  add: 8, sub: 8, mul: 6, cmp: 8, fadd: 6, fsub: 2, fmix: 2, round: 4, rect: 8, poly: 9, ops: 5, word: 6,
};

const PHASE1_COUNTS: Partial<Record<MathSkill, number>> = { add: 6, sub: 6, mul: 4, cmp: 4, fadd: 3 };

/** The phase-1 column params as shipped (math-ladders.md §2); written out in full, not via the helper. */
const base = { kind: 'column', carryOut: false, maxResult: 100000 } as const;
const PHASE1_COLUMN: Record<string, { params: ColumnParams; guided?: Partial<ColumnParams>; recovery?: ColumnParams }> = {
  'add.1': { params: { ...base, op: '+', topDigits: 2, bottomDigits: [1, 2], regroup: [0, 0], maxResult: 99 },
    recovery: { ...base, op: '+', topDigits: 2, bottomDigits: [1, 1], regroup: [0, 0], maxResult: 99 } },
  'add.2': { params: { ...base, op: '+', topDigits: 2, bottomDigits: [1, 2], regroup: [1, 1], maxResult: 99 } },
  'add.3': { params: { ...base, op: '+', topDigits: 3, bottomDigits: [2, 3], regroup: [1, 1], maxResult: 999 } },
  'add.4': { params: { ...base, op: '+', topDigits: 3, bottomDigits: [2, 3], regroup: [2, 3], carryOut: true, maxResult: 1998 } },
  'add.5': { params: { ...base, op: '+', topDigits: 4, bottomDigits: [3, 4], regroup: [1, 4], carryOut: true, maxResult: 19998 } },
  'add.6': { params: { ...base, op: '+', topDigits: 5, bottomDigits: [3, 5], regroup: [2, 5], edge: { kind: 'sum-100000', share: 0.03 } } },
  'sub.1': { params: { ...base, op: '-', topDigits: 2, bottomDigits: [1, 2], regroup: [0, 0] },
    recovery: { ...base, op: '-', topDigits: 2, bottomDigits: [1, 1], regroup: [0, 0] } },
  'sub.2': { params: { ...base, op: '-', topDigits: 2, bottomDigits: [1, 2], regroup: [1, 1] } },
  'sub.3': { params: { ...base, op: '-', topDigits: 3, bottomDigits: [2, 3], regroup: [1, 1], zeroLenders: [0, 0] } },
  'sub.4': { params: { ...base, op: '-', topDigits: 3, bottomDigits: [2, 3], regroup: [2, 2], zeroLenders: [1, 1] },
    guided: { zeroLenders: [0, 0] } },
  'sub.5': { params: { ...base, op: '-', topDigits: 4, bottomDigits: [3, 4], regroup: [1, 3] } },
  'sub.6': { params: { ...base, op: '-', topDigits: 5, bottomDigits: [3, 5], regroup: [2, 5], zeroLenders: [1, 4],
    edge: { kind: 'round-minuend', share: 0.1 } } },
};

const PHASE1_BIOME: Record<string, MathBiomeId> = {
  'add.1': 'quarry', 'add.2': 'quarry', 'add.3': 'quarry', 'add.4': 'quarry', 'add.5': 'canyon', 'add.6': 'valley',
  'sub.1': 'canyon', 'sub.2': 'canyon', 'sub.3': 'canyon', 'sub.4': 'canyon', 'sub.5': 'valley', 'sub.6': 'valley',
  'mul.1': 'towers', 'mul.2': 'towers', 'mul.3': 'towers', 'mul.4': 'towers',
  'cmp.1': 'wells', 'cmp.2': 'wells', 'cmp.3': 'wells', 'cmp.4': 'wells',
  'fadd.1': 'wells', 'fadd.2': 'wells', 'fadd.3': 'wells',
};

const BLANKS = { count: [2, 3], rows: ['top', 'bottom'] } as const;

describe('phase-2 ladders (plan §A.6)', () => {
  it('level counts per skill', () => {
    expect(Object.fromEntries(Object.entries(MATH_LEVELS).map(([k, v]) => [k, v.length]))).toEqual(COUNTS);
    expect(ALL_LEVELS).toHaveLength(72);
  });

  it('ids are skill.(order+1), contiguous from 0, each findable by levelDef', () => {
    for (const skill of Object.keys(COUNTS) as MathSkill[]) {
      const list = MATH_LEVELS[skill];
      expect(list.map((d) => d.id)).toEqual(Array.from({ length: COUNTS[skill] }, (_, i) => `${skill}.${i + 1}`));
      list.forEach((d, i) => {
        expect(d.order).toBe(i);
        expect(d.skill).toBe(skill);
        expect(levelDef(d.id)).toBe(d);
      });
    }
    for (const id of ['add.9', 'sub.9', 'mul.7', 'cmp.9', 'fadd.7', 'fsub.3', 'fmix.3', 'round.5', 'rect.9', 'poly.10', 'ops.6', 'word.7', 'word.0']) {
      expect(levelDef(id), id).toBeUndefined();
    }
  });

  it('every level sits in the biome the plan gives it', () => {
    const want = new Map<string, MathBiomeId>();
    for (const [b, ids] of Object.entries(BIOME_LEVELS) as [MathBiomeId, string[]][]) for (const id of ids) want.set(id, b);
    expect(want.size).toBe(72);
    for (const d of ALL_LEVELS) expect(d.biome, d.id).toBe(want.get(d.id));
  });

  it('phase-2 orders continue the phase-1 numbering (add.7 = 6, cmp.5 = 4, fadd.4 = 3, mul.5 = 4); new skills start at 0', () => {
    expect(levelDef('add.7')!.order).toBe(6);
    expect(levelDef('sub.8')!.order).toBe(7);
    expect(levelDef('mul.5')!.order).toBe(4);
    expect(levelDef('cmp.5')!.order).toBe(4);
    expect(levelDef('cmp.8')!.order).toBe(7);
    expect(levelDef('fadd.4')!.order).toBe(3);
    for (const s of ['fsub', 'fmix', 'round', 'rect', 'poly', 'ops', 'word'] as MathSkill[]) {
      expect(MATH_LEVELS[s][0]!.order, s).toBe(0);
      expect(PHASE1_COUNTS[s]).toBeUndefined();
    }
  });

  it('phase-1 levels are unchanged: id, order, biome, params, guided and recovery', () => {
    for (const [skill, n] of Object.entries(PHASE1_COUNTS) as [MathSkill, number][]) {
      for (let i = 0; i < n; i++) {
        const d = MATH_LEVELS[skill][i]!;
        expect(d.id).toBe(`${skill}.${i + 1}`);
        expect(d.order).toBe(i);
        expect(d.biome, d.id).toBe(PHASE1_BIOME[d.id]);
        const col = PHASE1_COLUMN[d.id];
        if (col) {
          expect(d.params, d.id).toStrictEqual(col.params);
          expect(d.guided, d.id).toStrictEqual(col.guided);
          expect(d.recovery, d.id).toStrictEqual(col.recovery);
        } else {
          expect(d.params, d.id).toBeUndefined();
          expect(d.guided).toBeUndefined();
          expect(d.recovery).toBeUndefined();
        }
      }
    }
    // the phase-1 prefix of ALL_LEVELS per skill is the same sequence of ids
    expect(Object.keys(PHASE1_BIOME).every((id) => levelDef(id) !== undefined)).toBe(true);
  });

  it('add.7 / sub.7: 5-digit sums up to 199,998 and 6-digit minuends 100,001–199,999 (pedagogy §2.1)', () => {
    expect(levelDef('add.7')!.params).toStrictEqual({
      kind: 'column', op: '+', topDigits: 5, bottomDigits: [5, 5], regroup: [3, 5], carryOut: true, maxResult: 199998,
    });
    expect(levelDef('sub.7')!.params).toStrictEqual({
      kind: 'column', op: '-', topDigits: 6, bottomDigits: [4, 5], regroup: [2, 5], carryOut: false, maxResult: 100000,
      topRange: [100001, 199999],
    });
  });

  it('add.8 / sub.8: missing digits, 2–3 blanks in either operand (plan §A.6 field names exactly)', () => {
    expect(levelDef('add.8')!.params).toStrictEqual({
      kind: 'column', op: '+', topDigits: 4, bottomDigits: [3, 4], regroup: [1, 3], carryOut: false, maxResult: 9999, blanks: BLANKS,
    });
    expect(levelDef('sub.8')!.params).toStrictEqual({
      kind: 'column', op: '-', topDigits: 4, bottomDigits: [3, 4], regroup: [1, 3], carryOut: false, maxResult: 100000, blanks: BLANKS,
    });
  });

  it('phase-2 column params are self-consistent (digit ranges, the top range, result caps, blank counts)', () => {
    for (const id of ['add.7', 'sub.7', 'add.8', 'sub.8']) {
      const p = levelDef(id)!.params!;
      expect(p.bottomDigits[0]).toBeGreaterThanOrEqual(1);
      expect(p.bottomDigits[0]).toBeLessThanOrEqual(p.bottomDigits[1]);
      expect(p.bottomDigits[1]).toBeLessThanOrEqual(p.topDigits);
      expect(p.regroup[0]).toBeLessThanOrEqual(p.regroup[1]);
      // regroupings fit the columns: add with carryOut may carry out of every column; otherwise the top column never regroups
      expect(p.regroup[1]).toBeLessThanOrEqual(p.op === '+' && p.carryOut ? p.topDigits : p.topDigits - 1);
      // maxResult is the addition cap (subtraction ignores it); the phase-2 cap is 200,000 (plan §0 #20)
      if (p.op === '+') expect(p.maxResult).toBeLessThan(200000);
      else expect(p.maxResult).toBe(100000);
      if (p.topRange) {
        expect(String(p.topRange[0]).length).toBe(p.topDigits);
        expect(String(p.topRange[1]).length).toBe(p.topDigits);
        expect(p.topRange[0]).toBeLessThan(p.topRange[1]);
      }
      if (p.blanks) {
        // at most one blank per column, and at least one known digit left per operand
        expect(p.blanks.count[0]).toBeGreaterThanOrEqual(1);
        expect(p.blanks.count[1]).toBeLessThanOrEqual(p.topDigits);
        expect(p.blanks.rows.length).toBeGreaterThan(0);
      }
    }
    // the plan's sub.7 example lies in the range: 130,097 − 48,539 = 81,558
    const r = levelDef('sub.7')!.params!.topRange!;
    expect(130097 >= r[0] && 130097 <= r[1]).toBe(true);
    // add.7: 99,999 + 99,999 is the largest sum
    expect(levelDef('add.7')!.params!.maxResult).toBe(99999 + 99999);
  });

  it('no phase-2 level has a guided override or its own recovery form; recovery is the guided level below', () => {
    for (const d of ALL_LEVELS) {
      if (PHASE1_BIOME[d.id]) continue;
      expect(d.guided, d.id).toBeUndefined();
      expect(d.recovery, d.id).toBeUndefined();
      const isColumn = d.skill === 'add' || d.skill === 'sub';
      expect(d.params !== undefined, d.id).toBe(isColumn);
    }
    expect(recoveryColumnParams(levelDef('add.7')!)).toBe(levelDef('add.6')!.params);
    expect(recoveryColumnParams(levelDef('sub.7')!)).toBe(levelDef('sub.6')!.params);
    expect(recoveryColumnParams(levelDef('add.8')!)).toBe(levelDef('add.7')!.params);
    expect(recoveryColumnParams(levelDef('sub.8')!)).toBe(levelDef('sub.7')!.params);
    expect(columnParamsFor(levelDef('sub.8')!, 'guided')).toBe(levelDef('sub.8')!.params);
  });
});

describe('phase-2 biomes (plan §A.6)', () => {
  const byId = new Map(MATH_BIOMES.map((b) => [b.id, b]));

  it('nine biomes, orders 0..8, the phase-2 ones appended', () => {
    expect(MATH_BIOMES.map((b) => b.id)).toEqual(['quarry', 'canyon', 'valley', 'towers', 'wells', 'falls', 'farm', 'temple', 'village']);
    expect(MATH_BIOMES.map((b) => b.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('level lists, in list order', () => {
    for (const b of MATH_BIOMES) expect(b.levels, b.id).toEqual(BIOME_LEVELS[b.id]);
  });

  it('the unlock graph: valley → towers, wells, temple; towers → farm; wells → falls; village requires farm + temple', () => {
    const unlocks = Object.fromEntries(MATH_BIOMES.map((b) => [b.id, b.unlocks]));
    expect(unlocks).toEqual({
      quarry: ['canyon'], canyon: ['valley'], valley: ['towers', 'wells', 'temple'], towers: ['farm'], wells: ['falls'],
      falls: [], farm: [], temple: [], village: [],
    });
    expect(byId.get('village')!.requires).toEqual(['farm', 'temple']);
    for (const b of MATH_BIOMES) if (b.id !== 'village') expect(b.requires, b.id).toBeUndefined();
  });

  it('every biome is reached exactly once: by one unlock edge, or (village) only by its requires', () => {
    const into = new Map<MathBiomeId, number>();
    for (const b of MATH_BIOMES) for (const u of b.unlocks) into.set(u, (into.get(u) ?? 0) + 1);
    for (const b of MATH_BIOMES) {
      if (b.id === 'quarry') expect(into.get(b.id)).toBeUndefined();
      else if (b.requires) expect(into.get(b.id), b.id).toBeUndefined();
      else expect(into.get(b.id), b.id).toBe(1);
    }
    // closure from quarry, opening a requires-biome once all of its requirements are open
    const open = new Set<MathBiomeId>(['quarry']);
    for (let changed = true; changed;) {
      changed = false;
      for (const b of MATH_BIOMES) {
        const add = open.has(b.id) ? b.unlocks : [];
        for (const u of add) if (!open.has(u)) { open.add(u); changed = true; }
        if (b.requires && !open.has(b.id) && b.requires.every((r) => open.has(r))) { open.add(b.id); changed = true; }
      }
    }
    expect([...open].sort()).toEqual(MATH_BIOMES.map((b) => b.id).sort());
    // requires only names biomes that come earlier, so there is no cycle
    for (const r of byId.get('village')!.requires!) expect(byId.get(r)!.order).toBeLessThan(byId.get('village')!.order);
  });

  it('blocks, skins and fact groups of the new biomes', () => {
    expect(byId.get('falls')!.blocks).toEqual(['cascade-stone', 'water-glass']);
    expect(byId.get('farm')!.blocks).toEqual(['hay', 'fence']);
    expect(byId.get('temple')!.blocks).toEqual(['temple-stone', 'crystal']);
    expect(byId.get('village')!.blocks).toEqual(['market-stall']);
    expect(MATH_BIOMES.slice(5).map((b) => b.rewardSkin)).toEqual(['falls-diver', 'fence-builder', 'beam-keeper', 'village-hero']);
    expect(MATH_BIOMES.slice(5).map((b) => b.factGroup)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('every level is in exactly one biome, and that biome is its LevelDef biome', () => {
    const listed = MATH_BIOMES.flatMap((b) => b.levels.map((l) => [l, b.id] as const));
    expect(listed.map(([l]) => l).sort()).toEqual(ALL_LEVELS.map((d) => d.id).sort());
    expect(new Set(listed.map(([l]) => l)).size).toBe(listed.length);
    for (const [l, b] of listed) expect(levelDef(l)!.biome, l).toBe(b);
  });

  it('within a biome, each skill appears in ladder order', () => {
    for (const b of MATH_BIOMES) {
      for (const skill of Object.keys(COUNTS)) {
        const orders = b.levels.filter((l) => l.startsWith(`${skill}.`)).map((l) => levelDef(l)!.order);
        expect(orders, `${b.id}/${skill}`).toEqual(orders.slice().sort((x, y) => x - y));
      }
    }
  });

  it('the fight slots (plan §A.6) all exist in their biome', () => {
    const slots: Record<string, string[]> = {
      falls: ['fadd.4', 'fsub.1', 'cmp.6', 'fmix.2', 'fadd.6', 'cmp.8'],
      farm: ['rect.1', 'rect.2', 'rect.4', 'rect.6', 'rect.7', 'rect.8'],
      temple: ['poly.3', 'poly.4', 'poly.5', 'poly.7', 'poly.8', 'poly.9'],
      village: ['ops.1', 'word.1', 'ops.2', 'word.3', 'ops.4', 'word.5'],
    };
    for (const [b, ids] of Object.entries(slots)) for (const id of ids) expect(levelDef(id)?.biome, id).toBe(b);
  });
});

describe('phase-2 catalog and facts', () => {
  const cat = mathCatalog();
  const levels = cat.items.filter((i): i is MathLevelItem => i.kind === 'math-level');
  const facts = cat.items.filter((i): i is MathFactItem => i.kind === 'math-fact');

  it('72 level items and 45 fact items, ids unique', () => {
    expect(levels).toHaveLength(72);
    expect(facts).toHaveLength(45);
    const ids = cat.items.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(cat.biomes.map((b) => b.id)).toEqual(MATH_BIOMES.map((b) => b.id));
    expect(cat.biomes.find((b) => b.id === 'village')!.requires).toEqual(['farm', 'temple']);
  });

  it('f-10x10 exists in group A; factId(10, 10) no longer throws', () => {
    expect(factId(10, 10)).toBe('f-10x10');
    expect(factGroup(10, 10)).toBe('A');
    const f = facts.find((x) => x.id === 'f-10x10');
    expect(f).toEqual({ kind: 'math-fact', id: 'f-10x10', a: 10, b: 10, group: 'A' });
    expect(factItems().at(-1)!.id).toBe('f-10x10');
  });

  it('the 45 facts cover every unordered pair of 2..10 exactly once (independent enumeration)', () => {
    const want = new Set<string>();
    for (let a = 2; a <= 10; a++) for (let b = a; b <= 10; b++) want.add(`${a}x${b}`);
    expect(want.size).toBe(45);
    const got = facts.map((f) => `${Math.min(f.a, f.b)}x${Math.max(f.a, f.b)}`);
    expect(new Set(got)).toEqual(want);
    expect(got).toHaveLength(45);
    for (let a = 2; a <= 10; a++) {
      for (let b = 2; b <= 10; b++) {
        const hits = facts.filter((f) => (f.a === a && f.b === b) || (f.a === b && f.b === a));
        expect(hits, `${a}x${b}`).toHaveLength(1);
        expect(hits[0]!.id).toBe(factId(a, b));
      }
    }
  });

  it('groups A 24 / B 11 / C 10', () => {
    const size = (g: string) => facts.filter((f) => f.group === g).length;
    expect([size('A'), size('B'), size('C')]).toEqual([24, 11, 10]);
  });

  it('the first 44 fact items are the phase-1 list, in the same order', () => {
    const p1: string[] = [];
    for (let a = 2; a <= 9; a++) for (let b = a; b <= 9; b++) p1.push(`f-${a}x${b}`);
    for (let b = 2; b <= 9; b++) p1.push(`f-10x${b}`);
    expect(facts.slice(0, 44).map((f) => f.id)).toEqual(p1);
  });

  it('factId still refuses factors outside 2..10', () => {
    for (const [a, b] of [[1, 10], [10, 11], [0, 0], [11, 11], [10.5, 10]]) expect(() => factId(a!, b!), `${a}x${b}`).toThrow(RangeError);
  });
});
