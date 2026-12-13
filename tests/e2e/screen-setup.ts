import { expect, tid, ALL_SCREENS, type Game } from './fixtures';
import { REGISTRY, knownProgress } from './helpers';
import type { ExerciseType } from '../../src/core/types';

/** Make every screen meaningful: a parent list, some progress, a night, a ready boss, an emerald. */
export async function seedRichState(game: Game): Promise<void> {
  const now = Date.now();
  const meadow = REGISTRY.byBiome('meadow').filter((i) => i.source === 'builtin');
  const progress: Record<string, unknown> = {};
  for (const it of meadow.slice(0, 40)) progress[it.id] = { ...knownProgress(it.kind === 'word' ? 2 : 1, now), seen: 5, correct: 4, wrong: 1 };
  await game.page.evaluate(([p, nowMs]) => {
    const hg = (window as any).__hgram;
    const st = hg.state();
    hg.setState({
      progress: p,
      xp: 120,
      hearts: 4,
      inventory: { ...st.inventory, planks: 6, stone: 5, coal: 2, stick: 3, emerald: 2, iron: 3, 'wool-white': 1 },
      stats: { ...st.stats, streakDays: 3, totalExercises: 40, totalCorrect: 32, blocksPlaced: 12,
        daily: [{ day: new Date(nowMs).toISOString().slice(0, 10), exercises: 12, correct: 9, minutes: 8 }] },
      parentLists: [{
        id: 'l-1', title: 'מילים לשבוע 3', createdAt: nowMs, active: true, questDone: false,
        items: [
          { id: 'p-l-1-1', kind: 'word', text: 'שולחן', speak: 'שֻׁלְחָן', grade: 3, biome: 'meadow', tags: ['final-letters'], source: 'parent', listId: 'l-1' },
          { id: 'p-l-1-2', kind: 'word', text: 'מחברת', grade: 3, biome: 'meadow', tags: ['basic'], source: 'parent', listId: 'l-1' },
          { id: 'p-l-1-3', kind: 'sentence', text: 'הילד קרא ספר', grade: 3, biome: 'meadow', tags: ['basic'], source: 'parent', listId: 'l-1', focus: ['קרא'] },
        ],
      }],
    });
  }, [progress, now] as const);
}

/** Item that yields `type` when its mastery level is set accordingly. */
export function itemFor(type: ExerciseType) {
  const words = REGISTRY.all().filter((i) => i.source === 'builtin' && i.kind === 'word');
  const sentences = REGISTRY.all().filter((i) => i.source === 'builtin' && i.kind === 'sentence');
  const TRAPS = (i: any) => i.tags.some((t: string) => !['basic', 'prefix', 'plural-suffix'].includes(t));
  switch (type) {
    case 'missing-letter': return { item: words.find((w) => w.text.length === 5)!, level: 0 };
    case 'pick-correct': return { item: words.find((w) => w.text.length === 5)!, level: 1 };
    case 'scramble': return { item: words.find((w) => w.text.length === 6)!, level: 2 };
    case 'sound-alike': return { item: words.find((w) => TRAPS(w) && w.text.length >= 4)!, level: 3 };
    case 'hear-tiles': return { item: words.find((w) => w.text.length === 7)!, level: 4 };
    case 'hear-type': return { item: words.find((w) => w.text.length === 8) ?? words.find((w) => w.text.length === 7)!, level: 5 };
    case 'find-mob': return { item: sentences.find((s) => s.text.split(' ').length >= 5)!, level: 0 };
    case 'missing-word': return { item: sentences.find((s) => s.text.split(' ').length >= 5)!, level: 1 };
    case 'dictation': return { item: sentences.slice().sort((a, b) => b.text.length - a.text.length)[0]!, level: 2 };
    case 'broken-ai': return { item: sentences.slice().sort((a, b) => b.text.length - a.text.length)[0]!, level: 3 };
  }
}

export const EXERCISE_TYPES: ExerciseType[] = [
  'missing-letter', 'pick-correct', 'scramble', 'sound-alike', 'hear-tiles', 'hear-type',
  'find-mob', 'missing-word', 'dictation', 'broken-ai',
];

/** Show an exercise of the given type by fighting a night mob at the right mastery level. */
export async function showExercise(game: Game, type: ExerciseType): Promise<any> {
  const { item, level } = itemFor(type);
  await game.page.evaluate(([id, lvl, now]) => {
    const hg = (window as any).__hgram;
    const st = hg.state();
    st.progress[id as string] = { level: lvl, box: 2, due: (now as number) + 9e9, streak: 0, seen: 3, correct: 3, wrong: 0, lastSeen: now };
    hg.setState({ progress: st.progress, hearts: 5, night: { active: true, mobs: [id], lastNightDay: null, pendingMisses: [] } });
  }, [item.id, level, Date.now()] as const);
  await game.go('night');
  await game.page.locator(tid('mob-fight-0')).click();
  const spec = await game.waitExercise();
  expect(spec.type).toBe(type);
  return spec;
}

/** Every screen reachable with a ready state (some need params). */
export const SCREEN_PARAMS: Record<string, Record<string, string> | undefined> = {
  'parent-list-edit': { listId: 'l-1' },
};

export async function visitScreen(game: Game, id: string): Promise<void> {
  if (id === 'night') {
    await game.setState((st) => { st.night = { active: true, mobs: ['w-door', 'w-bed', 'w-torch'], lastNightDay: null, pendingMisses: [] }; });
  }
  // an exercise overlay lives in #overlay above the router's screens: drop leftovers of the previous screen
  await game.page.evaluate(() => { document.getElementById('overlay')?.replaceChildren(); });
  await game.go(id, SCREEN_PARAMS[id]);
  await game.page.waitForTimeout(450); // let entrance animations settle
}

export { ALL_SCREENS };
