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
import { checkCompare, genCompare } from './compare';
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
      case 'fadd': return genWell(r, def);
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
      }
    },
    entries(spec) {
      return spec.game === 'column' ? columnEntries(spec) : towerEntries(spec);
    },
  };
}
