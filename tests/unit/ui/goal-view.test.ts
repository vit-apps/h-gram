import { describe, expect, it } from 'vitest';
import type { Goal } from '../../../src/core/goals';
import { G } from '../../../src/i18n/he-game';
import { describeGoal } from '../../../src/ui/goal-view';

const view = (g: Goal) => describeGoal(g, 'treant');

describe('describeGoal', () => {
  it('routes every goal kind to its screen and pulse target', () => {
    expect(view({ kind: 'rest' })).toMatchObject({ route: 'recovery', target: 'rest' });
    expect(view({ kind: 'night', mobs: 3 })).toMatchObject({ route: 'night', target: 'night' });
    expect(view({ kind: 'boss' })).toMatchObject({ route: 'boss', target: 'boss' });
    expect(view({ kind: 'craft', recipe: 'planks' })).toMatchObject({ route: 'crafting', recipe: 'planks', target: 'craft' });
    expect(view({ kind: 'boss-progress', missing: 4 })).toMatchObject({ route: 'mining', target: 'mine' });
    expect(view({ kind: 'quest' })).toMatchObject({ route: 'quest', target: 'quest' });
    expect(view({ kind: 'collect', recipe: 'torch', missing: [{ id: 'coal', count: 2 }] })).toMatchObject({ route: 'mining', target: 'mine' });
    expect(view({ kind: 'mine' })).toMatchObject({ route: 'mining', target: 'mine' });
  });

  it('writes short Hebrew texts with the numbers in them', () => {
    expect(view({ kind: 'boss-progress', missing: 4 }).text).toBe('עוד 4 מילים עד שעץ הענק מתעורר');
    expect(view({ kind: 'collect', recipe: 'torch', missing: [{ id: 'coal', count: 2 }] }).text).toBe('חסרים 2 פחם ללפיד');
    expect(view({ kind: 'collect', recipe: 'torch', missing: [{ id: 'coal', count: 1 }] }).text).toBe('צריך עוד פחם ללפיד');
    expect(view({ kind: 'night', mobs: 3 }).text).toBe('מגרשים 3 יצורים!');
    expect(view({ kind: 'craft', recipe: 'planks' }).text).toBe('בואו ניצור קרשים!');
  });

  it('has no Latin letters in any goal text', () => {
    const goals: Goal[] = [
      { kind: 'rest' }, { kind: 'night', mobs: 1 }, { kind: 'boss' }, { kind: 'craft', recipe: 'door' },
      { kind: 'boss-progress', missing: 1 }, { kind: 'quest' }, { kind: 'collect', recipe: 'bed', missing: [{ id: 'string', count: 3 }] }, { kind: 'mine' },
    ];
    for (const g of goals) expect(view(g).text).not.toMatch(/[A-Za-z]/);
  });
});

describe('boss wake text', () => {
  it('uses the right plural and verb gender', () => {
    expect(G.boss.wordsToWake(1, 'דרקון המערה', false)).toBe('עוד מילה אחת עד שדרקון המערה מתעורר');
    expect(G.boss.wordsToWake(2, 'תולעת החול', true)).toBe('עוד שתי מילים עד שתולעת החול מתעוררת');
  });
});
