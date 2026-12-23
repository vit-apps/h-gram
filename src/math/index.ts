/**
 * The math registry (math-expert, M1): the only entry point the app uses (ctx.math).
 * Dispatches by item and game; every generator gets the item's own LevelDef and the ref (each
 * handles `variant: 'recovery'` itself, math-ladders.md §3). Creating the registry never throws.
 */
import type { MathRegistry } from '../app/contracts';
import type { FactStep, MathExerciseRef, MathExerciseSpec, MathItem, MathStep } from '../core/types';
import { FACT_LADDER, MATH_LADDER } from '../core/types';
import { mathCatalog } from './catalog';
import { checkColumn, columnEntries, genColumn } from './column';
import { checkCompare, checkOrder, genCompare } from './compare';
import { checkOps, genOps, opsStep } from './ops';
import { checkPoly, checkPolyPart, genPoly } from './poly';
import { checkRect, checkRectPart, genRect } from './rect';
import { checkRound, checkRoundPart, genRound } from './round';
import { checkTable, genTable } from './table';
import { checkWord, checkWordPart, genWord } from './word';
import { checkFact, genFact } from './facts';
import { levelDef } from './ladders';
import { checkTower, genTower, towerEntries } from './tower';
import { checkWell, genWell } from './well';

/** A step of the other ladder (a caller bug) is mapped by position, so a child's exercise never crashes. */
function stepFor(item: MathItem, step: MathStep | FactStep): MathStep | FactStep {
  const own: readonly string[] = item.kind === 'math-fact' ? FACT_LADDER : MATH_LADDER;
  if (own.includes(step)) return step;
  const other: readonly string[] = item.kind === 'math-fact' ? MATH_LADDER : FACT_LADDER;
  return (own[Math.max(0, other.indexOf(step))] ?? own[0]) as MathStep | FactStep;
}

export function createMathRegistry(): MathRegistry {
  let index: Map<string, MathItem> | null = null;
  const get = (id: string): MathItem | undefined => {
    if (!index) index = new Map(mathCatalog().items.map((i) => [i.id, i]));
    return index.get(id);
  };

  const generate = (ref: MathExerciseRef): MathExerciseSpec => {
    const item = get(ref.itemId);
    if (!item) throw new RangeError(`math: unknown item ${ref.itemId}`);
    const r: MathExerciseRef = { ...ref, step: stepFor(item, ref.step) };
    if (item.kind === 'math-fact') return genFact(r, item);
    const def = levelDef(item.level);
    if (!def) throw new RangeError(`math: unknown level ${item.level}`);
    switch (item.skill) {
      case 'add':
      case 'sub': return genColumn(r, def);
      case 'mul': return genTower(r, def);
      case 'cmp': return genCompare(r, def);
      case 'fadd':
      case 'fsub':
      case 'fmix': return genWell(r, def);
      case 'round': return genRound(r, def);
      case 'rect': return genRect(r, def);
      case 'poly': return genPoly(r, def);
      case 'ops': return genOps(r, def);
      case 'word': return genWord(r, def);
    }
  };

  return {
    catalog: mathCatalog,
    get,
    generate,
    check(spec, answer) {
      switch (spec.game) {
        case 'column': return checkColumn(spec, answer);
        case 'tower': return checkTower(spec, answer);
        case 'fact': return checkFact(spec, answer);
        case 'compare': return checkCompare(spec, answer);
        case 'well': return checkWell(spec, answer);
        case 'order': return checkOrder(spec, answer);
        case 'table': return checkTable(spec, answer);
        case 'rect': return checkRect(spec, answer);
        case 'poly': return checkPoly(spec, answer);
        case 'ops': return checkOps(spec, answer);
        case 'round': return checkRound(spec, answer);
        case 'word': return checkWord(spec, answer);
      }
    },
    entries(spec) {
      return spec.game === 'column' ? columnEntries(spec) : towerEntries(spec);
    },
    generateTable: genTable,
    checkPart(spec, index, value) {
      switch (spec.game) {
        case 'rect': return checkRectPart(spec, index, value);
        case 'poly': return checkPolyPart(spec, index, value);
        case 'round': return checkRoundPart(spec, index, value);
        case 'word': return checkWordPart(spec, index, value);
      }
    },
    opsStep,
  };
}
