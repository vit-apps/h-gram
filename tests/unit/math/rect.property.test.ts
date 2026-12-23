/**
 * rect.1–rect.8 (גדר ושדה, math-phase2-pedagogy §3.1), M-RECT: generator properties over ≥ 2,000 seeds per level ×
 * step (+ the recovery variant), against an independent oracle that rasterises the plot on a unit grid and counts
 * its cells (area), its boundary edges (perimeter) and its border cells (the counted-border-squares slip).
 * Tile expressions are evaluated by a small parser written here, never by the code under test.
 * Level expectations are written out from the ladder table, not read from the code.
 */
import { describe, expect, it } from 'vitest';
import type { MathExerciseRef, MathPart, MathStep, Misconception, RectSpec } from '../../../src/core/types';
import type { LevelDef } from '../../../src/math/ladders';
import { checkRect, checkRectPart, genRect, RECT_LEVEL_PARAMS, rectSolution } from '../../../src/math/rect';

const SEEDS = 2000;
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];
const def = (n: number): LevelDef => ({ id: `rect.${n}`, skill: 'rect', order: n - 1, biome: 'farm' });
const ref = (n: number, seed: number, step: MathStep = 'plain', variant?: 'recovery'): MathExerciseRef =>
  ({ itemId: `m-rect.${n}`, step, seed, ...(variant ? { variant } : {}) });
const gen = (n: number, seed: number, step: MathStep = 'plain', variant?: 'recovery'): RectSpec =>
  genRect(ref(n, seed, step, variant), def(n));

// ───────────── the oracle: a rasterised plot ─────────────

interface Raster { cells: number; edges: number; border: number }
const RASTERS = new Map<string, Raster>();
/** Memoised: the same plot is rasterised once. */
function raster(w: number, h: number): Raster {
  const k = `${w}x${h}`;
  let r = RASTERS.get(k);
  if (!r) { r = rasterise(w, h); RASTERS.set(k, r); }
  return r;
}
/** Fill a w × h block of cells inside a padded grid; count filled cells, edges between filled and empty, border cells. */
function rasterise(w: number, h: number): Raster {
  const W = w + 2, H = h + 2;
  const g: boolean[] = new Array<boolean>(W * H).fill(false);
  for (let y = 1; y <= h; y++) for (let x = 1; x <= w; x++) g[y * W + x] = true;
  const at = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H && g[y * W + x] === true;
  let cells = 0, edges = 0, border = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!at(x, y)) continue;
    cells++;
    const out = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => !at(x + (dx as number), y + (dy as number))).length;
    edges += out;
    if (out > 0) border++;
  }
  return { cells, edges, border };
}
const area = (w: number, h: number): number => raster(w, h).cells;
const perim = (w: number, h: number): number => raster(w, h).edges;

/** Evaluate '6 × 2', '2 × (6 + 2)', '2 × 6 + 2 × 2', '6 + 2 + 6 + 2' (× before +, parentheses). */
function evalMath(src: string): number {
  const toks = src.replace(/\s+/g, '').match(/\d+|[×+()]/g) ?? [];
  let i = 0;
  const atom = (): number => {
    const t = toks[i++];
    if (t === '(') { const v = sum(); i++; return v; }
    if (t === undefined || !/^\d+$/.test(t)) throw new Error(`bad token in ${src}`);
    return Number(t);
  };
  const prod = (): number => { let v = atom(); while (toks[i] === '×') { i++; v *= atom(); } return v; };
  const sum = (): number => { let v = prod(); while (toks[i] === '+') { i++; v += prod(); } return v; };
  const v = sum();
  if (i !== toks.length) throw new Error(`trailing tokens in ${src}`);
  return v;
}

/** The misconception values of a number part, written from pedagogy §3.1 (test copy, in the checking order). */
function oracleTags(s: RectSpec, p: Extract<MathPart, { kind: 'number' }>): [number, Misconception][] {
  const sq = s.shape === 'square';
  const a = s.w, b = s.h;
  const out: [number, Misconception][] = [];
  const add = (v: number, t: Misconception): void => { if (Number.isInteger(v) && v > 0) out.push([v, t]); };
  if (s.ask === 'area' || s.ask === 'both' || s.ask === 'perimeter') {
    if (p.key === 'area') {
      add(perim(a, b), 'area-perimeter-swap');
      add(sq ? 2 * a : a + b, sq ? 'doubled-side' : 'half-perimeter');
    } else {
      add(area(a, b), 'area-perimeter-swap');
      add(sq ? 2 * a : a + b, sq ? 'doubled-side' : 'half-perimeter');
      if (s.grid && b >= 2) add(raster(a, b).border, 'counted-border-squares');
    }
  } else if (s.ask === 'reverse-square') {
    const P = s.given.perimeter, A = s.given.area;
    if (p.key === 'side') {
      if (P !== undefined) add(P / 2, 'half-perimeter');
      if (A !== undefined) { add(A / 4, 'divided-area-by-4'); add(A / 2, 'doubled-side'); }
    } else if (p.key === 'area') {
      add(P as number, 'area-perimeter-swap'); add(2 * a, 'doubled-side'); add(a, 'stopped-at-side');
    } else {
      add(A as number, 'area-perimeter-swap'); add(2 * a, 'doubled-side'); add(a, 'stopped-at-side');
      add((A as number) / 4, 'divided-area-by-4');
    }
  } else if (s.ask === 'reverse-rect') {
    const x = s.given.side as number, y = x === a ? b : a;
    const P = s.given.perimeter, A = s.given.area;
    if (p.key === 'side') {
      if (A !== undefined) { add(A / 2 - x, 'area-perimeter-swap'); add(A - x, 'half-perimeter'); }
      else { add((P as number) / x, 'area-perimeter-swap'); add((P as number) - x, 'half-perimeter'); }
    } else {
      add((A ?? P) as number, 'area-perimeter-swap'); add(x + y, 'half-perimeter'); add(y, 'stopped-at-side');
    }
  }
  return out;
}

// ───────────── the ladder, written out ─────────────

interface LevelExpect {
  ask: RectSpec['ask']; grid: boolean; units: string[];
  /** shapes that may occur */
  shapes: ('rect' | 'square')[];
  side: [number, number]; longSide?: [number, number]; maxArea?: number;
}
const EXPECT: Record<number, LevelExpect> = {
  1: { ask: 'area', grid: true, units: ['cm'], shapes: ['rect', 'square'], side: [1, 6], maxArea: 24 },
  2: { ask: 'perimeter', grid: true, units: ['cm'], shapes: ['rect', 'square'], side: [2, 8] },
  3: { ask: 'sides', grid: false, units: ['cm', 'm'], shapes: ['rect', 'square'], side: [2, 12] },
  4: { ask: 'both', grid: false, units: ['cm', 'm', 'mm', 'km'], shapes: ['rect', 'square'], side: [2, 10] },
  5: { ask: 'both', grid: false, units: ['cm', 'm'], shapes: ['rect'], side: [2, 9], longSide: [11, 30], maxArea: 270 },
  6: { ask: 'reverse-square', grid: false, units: ['cm', 'm'], shapes: ['square'], side: [2, 10] },
  7: { ask: 'reverse-rect', grid: false, units: ['cm', 'm'], shapes: ['rect'], side: [2, 10] },
  8: { ask: 'times', grid: false, units: ['cm', 'm'], shapes: ['rect'], side: [2, 10] },
};

/** The part keys expected for a level and step (written from the spec's answer formats). */
function expectedKeys(lv: number, step: MathStep, s: RectSpec): string[] {
  switch (lv) {
    case 1: return ['area'];
    case 2: return ['perimeter'];
    case 3: return [0, 1, 2, 3].filter((i) => !s.labels.includes(i)).map((i) => `side-${i}`);
    case 4: case 5: {
      const ex = lv === 4 ? step !== 'solo' : step === 'guided';
      return ex
        ? ['area-exercise', 'area', 'area-unit', 'perimeter-exercise', 'perimeter', 'perimeter-unit']
        : ['area', 'area-unit', 'perimeter', 'perimeter-unit'];
    }
    case 6: {
      const fin = s.given.perimeter !== undefined ? 'area' : 'perimeter';
      return step === 'guided' ? ['side', fin] : [fin];
    }
    case 7: return ['side', s.given.area !== undefined ? 'perimeter' : 'area'];
    default: return ['area'];
  }
}

/** The oracle's answer of a part. */
function oracleAnswer(s: RectSpec, p: MathPart): number {
  const a = s.w, b = s.h;
  if (s.ask === 'times') {
    const width = s.given.side as number, k = s.given.factor as number;
    return area(width * k, width);
  }
  if (p.key.startsWith('side-')) { const i = Number(p.key.slice(5)); return i % 2 === 0 ? a : b; }
  if (s.ask === 'reverse-square') {
    // brute force the side from the given quantity on rasters
    const sides = [];
    for (let t = 1; t <= 40; t++) if ((s.given.perimeter !== undefined ? perim(t, t) === s.given.perimeter : area(t, t) === s.given.area)) sides.push(t);
    expect(sides).toHaveLength(1);
    const t = sides[0] as number;
    return p.key === 'side' ? t : p.key === 'area' ? area(t, t) : perim(t, t);
  }
  if (s.ask === 'reverse-rect') {
    const x = s.given.side as number;
    const ys = [];
    for (let t = 1; t <= 60; t++) if ((s.given.area !== undefined ? area(x, t) === s.given.area : perim(x, t) === s.given.perimeter)) ys.push(t);
    expect(ys).toHaveLength(1);
    const y = ys[0] as number;
    return p.key === 'side' ? y : p.key === 'area' ? area(x, y) : perim(x, y);
  }
  return p.key.startsWith('area') ? area(a, b) : perim(a, b);
}

// ───────────── tests ─────────────

describe('the rect ladder parameters', () => {
  it('cover exactly rect.1 … rect.8', () => {
    expect(Object.keys(RECT_LEVEL_PARAMS).sort()).toEqual(['rect.1', 'rect.2', 'rect.3', 'rect.4', 'rect.5', 'rect.6', 'rect.7', 'rect.8']);
  });
  it('throws a clear error for an unknown level or a wrong skill', () => {
    expect(() => genRect(ref(9, 1), def(9))).toThrow(/rect\.9/);
    expect(() => genRect(ref(1, 1), { ...def(1), skill: 'poly' })).toThrow();
  });
});

describe('the raster oracle itself', () => {
  it('counts 4 × 3 → 12 cells, 14 edges, 10 border cells', () => {
    expect(raster(4, 3)).toEqual({ cells: 12, edges: 14, border: 10 });
    expect(raster(1, 1)).toEqual({ cells: 1, edges: 4, border: 1 });
  });
  it('evaluates the tile forms', () => {
    expect(evalMath('2 × (6 + 2)')).toBe(16);
    expect(evalMath('2 × 6 + 2 × 2')).toBe(16);
    expect(evalMath('6 + 2 + 6 + 2')).toBe(16);
  });
});

for (const lv of [1, 2, 3, 4, 5, 6, 7, 8]) {
  const ex = EXPECT[lv] as LevelExpect;
  describe(`rect.${lv} (${ex.ask})`, () => {
    for (const step of STEPS) {
      it(`${SEEDS} seeds at ${step}: sizes, oracle answers, no coincidences, distinct tiles, solution passes`, () => {
        const shapes = new Set<string>();
        const units = new Set<string>();
        const perimForms = new Set<string>();
        const directions = new Set<string>();
        for (let seed = 0; seed < SEEDS; seed++) {
          const s = gen(lv, seed, step);
          // identity
          expect(s.game).toBe('rect');
          expect(s.itemId).toBe(`m-rect.${lv}`);
          expect(s.step).toBe(step);
          expect(s.seed).toBe(seed);
          expect(s.timerKey).toBe('area-perimeter');
          expect(s.ask).toBe(ex.ask);
          expect(s.grid).toBe(ex.grid);
          expect(ex.units).toContain(s.unit);
          expect(ex.shapes).toContain(s.shape);
          shapes.add(s.shape); units.add(s.unit);
          // sizes
          expect(s.w).toBeGreaterThanOrEqual(s.h);
          if (s.shape === 'square') expect(s.w).toBe(s.h); else expect(s.w).toBeGreaterThan(s.h);
          if (lv === 8) {
            const width = s.given.side as number, k = s.given.factor as number;
            expect(width).toBeGreaterThanOrEqual(2); expect(width).toBeLessThanOrEqual(10);
            expect(k).toBeGreaterThanOrEqual(2); expect(k).toBeLessThanOrEqual(5);
            expect(width === 2 && k === 2).toBe(false);
            expect(s.h).toBe(width); expect(s.w).toBe(width * k);
          } else if (ex.longSide) {
            expect(s.w).toBeGreaterThanOrEqual(ex.longSide[0]); expect(s.w).toBeLessThanOrEqual(ex.longSide[1]);
            expect(s.h).toBeGreaterThanOrEqual(ex.side[0]); expect(s.h).toBeLessThanOrEqual(ex.side[1]);
          } else {
            for (const v of [s.w, s.h]) { expect(v).toBeGreaterThanOrEqual(ex.side[0]); expect(v).toBeLessThanOrEqual(ex.side[1]); }
          }
          if (ex.maxArea) expect(area(s.w, s.h)).toBeLessThanOrEqual(ex.maxArea);
          // collision families of §3.1 never appear where they would collide
          if (['area', 'perimeter', 'both', 'reverse-square'].includes(s.ask) && s.shape === 'square') {
            expect([2, 4]).not.toContain(s.w);
          }
          if (['area', 'perimeter', 'both', 'reverse-rect'].includes(s.ask) && s.shape === 'rect') {
            expect(area(s.w, s.h) === perim(s.w, s.h)).toBe(false); // {3, 6}
          }
          if (s.ask === 'perimeter' && s.grid) expect(s.h).not.toBe(2);
          // labels
          expect(new Set(s.labels).size).toBe(s.labels.length);
          for (const l of s.labels) expect([0, 1, 2, 3]).toContain(l);
          if (s.grid || s.ask === 'reverse-square') expect(s.labels).toEqual([]);
          if (s.ask === 'sides' || s.ask === 'both') {
            if (s.shape === 'square') expect(s.labels).toHaveLength(1);
            else { expect(s.labels).toHaveLength(2); expect(s.labels.filter((l) => l % 2 === 0)).toHaveLength(1); }
          }
          if (s.ask === 'reverse-rect') {
            expect(s.labels).toHaveLength(1);
            expect((s.labels[0] as number) % 2 === 0 ? s.w : s.h).toBe(s.given.side);
          }
          // the given quantities are consistent with the raster
          if (s.ask === 'reverse-square') {
            expect((s.given.area === undefined) !== (s.given.perimeter === undefined)).toBe(true);
            if (s.given.area !== undefined) expect(s.given.area).toBe(area(s.w, s.w));
            if (s.given.perimeter !== undefined) expect(s.given.perimeter).toBe(perim(s.w, s.w));
            directions.add(s.given.area !== undefined ? 'area' : 'perimeter');
          }
          if (s.ask === 'reverse-rect') {
            expect([s.w, s.h]).toContain(s.given.side);
            if (s.given.area !== undefined) expect(s.given.area).toBe(area(s.w, s.h));
            else expect(s.given.perimeter).toBe(perim(s.w, s.h));
            directions.add(`${s.given.area !== undefined ? 'area' : 'perimeter'}-${s.given.side === s.w ? 'w' : 'h'}`);
          }
          // parts
          expect(s.parts.map((p) => p.key)).toEqual(expectedKeys(lv, step, s));
          s.parts.forEach((p, i) => {
            if (p.kind === 'number') {
              const want = oracleAnswer(s, p);
              expect(p.answer, `${p.key} seed ${seed}`).toBe(want);
              // the printed unit: square unit for an area, length unit otherwise; none when a unit tile follows
              if (s.ask === 'both') expect(p.unit).toBeUndefined();
              else expect(p.unit).toEqual({ family: s.unit, square: p.key === 'area' });
              // no coincidences: the answer is no misconception's value; the tagged values are pairwise distinct
              const tags = oracleTags(s, p);
              const vals = tags.map(([v]) => v);
              expect(vals, `seed ${seed} ${p.key}`).not.toContain(want);
              expect(new Set(vals).size, `seed ${seed} ${p.key} ${JSON.stringify(tags)}`).toBe(vals.length);
              for (const [v, t] of tags) expect(checkRectPart(s, i, v)).toMatchObject({ verdict: 'wrong', misconception: t });
            } else if (p.kind === 'tile') {
              expect(p.answer).toBeGreaterThanOrEqual(0);
              expect(p.answer).toBeLessThan(p.options.length);
              const strs = p.options.map((o) => ('math' in o ? `m:${o.math}` : `t:${o.term}`));
              expect(new Set(strs).size).toBe(strs.length);
              if (p.key.endsWith('-unit')) {
                expect(p.options).toHaveLength(2);
                const terms = p.options.map((o) => ('term' in o ? o.term : '')).sort();
                expect(terms).toEqual([s.unit, `${s.unit}-sq`].sort());
                const right = p.options[p.answer] as { term: string };
                expect(right.term).toBe(p.key === 'area-unit' ? `${s.unit}-sq` : s.unit);
                expect(checkRectPart(s, i, 1 - p.answer)).toEqual({ verdict: 'nudge', reason: 'want-unit' });
              } else {
                const values = p.options.map((o) => evalMath((o as { math: string }).math));
                const want = oracleAnswer(s, p);
                expect(values[p.answer]).toBe(want);
                expect(new Set(values).size, `seed ${seed} ${JSON.stringify(p.options)}`).toBe(values.length);
                expect(p.options).toHaveLength(p.key === 'area' ? 4 : 3);
                if (p.key === 'perimeter-exercise') perimForms.add((p.options[p.answer] as { math: string }).math.replace(/\d+/g, 'n'));
                for (let j = 0; j < p.options.length; j++) {
                  if (j !== p.answer) expect(checkRectPart(s, i, j).verdict).toBe('wrong');
                }
              }
            } else {
              throw new Error(`unexpected part kind ${p.kind}`);
            }
          });
          // the solution passes, part by part and as a whole
          const sol = rectSolution(s);
          sol.forEach((v, i) => expect(checkRectPart(s, i, v)).toEqual({ verdict: 'correct' }));
          expect(checkRect(s, { game: 'rect', parts: sol })).toEqual({ verdict: 'correct' });
        }
        // variety across seeds
        expect([...shapes].sort()).toEqual([...ex.shapes].sort());
        expect([...units].sort()).toEqual([...ex.units].sort());
        if (lv === 4 && step !== 'solo') {
          expect(perimForms).toEqual(new Set(['n + n + n + n', 'n × (n + n)', 'n × n + n × n', 'n × n']));
        }
        if (lv === 6) expect(directions).toEqual(new Set(['area', 'perimeter']));
        if (lv === 7) expect(directions.size).toBe(4);
      });
    }

    it(`${SEEDS} recovery seeds: guided, the level below (rect.1: small plots), oracle answers`, () => {
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(lv, seed, 'solo', 'recovery');
        expect(s.step).toBe('guided');
        expect(s.variant).toBe('recovery');
        expect(s.itemId).toBe(`m-rect.${lv}`);
        const below = EXPECT[Math.max(1, lv - 1)] as LevelExpect;
        expect(s.ask).toBe(below.ask);
        if (lv === 1) { expect(s.w).toBeLessThanOrEqual(4); expect(area(s.w, s.h)).toBeLessThanOrEqual(12); }
        for (const p of s.parts) if (p.kind === 'number') expect(p.answer).toBe(oracleAnswer(s, p));
        expect(checkRect(s, { game: 'rect', parts: rectSolution(s) })).toEqual({ verdict: 'correct' });
      }
    });
  });
}

describe('determinism and spread', () => {
  it('the same ref gives the same spec; different seeds give different plots', () => {
    for (const lv of [1, 4, 6, 8]) {
      expect(gen(lv, 77, 'plain')).toEqual(gen(lv, 77, 'plain'));
      const plots = new Set<string>();
      for (let seed = 0; seed < 200; seed++) { const s = gen(lv, seed); plots.add(`${s.w}x${s.h}`); }
      expect(plots.size).toBeGreaterThan(5);
    }
  });
  it('square share: about 15% on the grids, 30% at rect.3–4', () => {
    const share = (lv: number): number => {
      let sq = 0;
      for (let seed = 0; seed < SEEDS; seed++) if (gen(lv, seed).shape === 'square') sq++;
      return sq / SEEDS;
    };
    expect(share(1)).toBeGreaterThan(0.1); expect(share(1)).toBeLessThan(0.2);
    expect(share(3)).toBeGreaterThan(0.25); expect(share(3)).toBeLessThan(0.35);
    expect(share(4)).toBeGreaterThan(0.25); expect(share(4)).toBeLessThan(0.35);
  });
  it('the worksheet items appear at some seed: AP2 width 10 × 3 (300, 30, 13, 26) and TP 28 → 49, 36 → 24, 81 → 36', () => {
    const find = (lv: number, step: MathStep, ok: (s: RectSpec) => boolean): RectSpec | undefined => {
      for (let seed = 0; seed < 20000; seed++) { const s = gen(lv, seed, step); if (ok(s)) return s; }
      return undefined;
    };
    const ap2 = find(8, 'plain', (s) => s.given.side === 10 && s.given.factor === 3);
    expect(ap2).toBeDefined();
    const tile = (ap2 as RectSpec).parts[0] as Extract<MathPart, { kind: 'tile' }>;
    expect(tile.options.map((o) => Number((o as { math: string }).math)).sort((x, y) => x - y)).toEqual([13, 26, 30, 300]);
    expect(find(6, 'plain', (s) => s.given.perimeter === 28)?.parts[0]).toMatchObject({ key: 'area', answer: 49 });
    expect(find(6, 'plain', (s) => s.given.area === 36)?.parts[0]).toMatchObject({ key: 'perimeter', answer: 24 });
    expect(find(6, 'plain', (s) => s.given.area === 81 && s.unit === 'm')?.parts[0]).toMatchObject({ answer: 36 });
    expect(find(7, 'plain', (s) => s.given.area === 24 && s.given.side === 4)?.parts.map((p) => (p as { answer: number }).answer)).toEqual([6, 20]);
    expect(find(7, 'plain', (s) => s.given.perimeter === 30 && s.given.side === 6)?.parts.map((p) => (p as { answer: number }).answer)).toEqual([9, 54]);
    expect(find(4, 'plain', (s) => s.w === 6 && s.h === 2 && s.shape === 'rect')).toBeDefined();
    expect(find(5, 'plain', (s) => s.w === 25 && s.h === 4)).toBeDefined();
  });
});
