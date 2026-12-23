/**
 * DEV ONLY: throwaway page that mounts the exercise overlay and game screens
 * with a fake context. Open ui-dev.html?type=hear-type (any ExerciseType),
 * or ?screen=world|inventory|crafting|map|skins|achievements|night|boss|quest|recovery|splash|onboarding.
 * Special events: ?screen=event&event=crossword|secret-word|letter-chest (real word bank, every meadow word known), or ?screen=world&event=... for the chip.
 * Extra flags: &tools=1 &novoice=1 &hearts=2 &noshield=1 &context=mining|mob|boss|crafting &auto=right|wrong&delay=700 (answer automatically) &rich=1 &night=1
 */
import './styles.css';
import type { AppCtx, Router, Screen, ScreenId, WorldView } from '../app/contracts';
import { createStore } from '../app/store';
import { createRng } from '../core/rng';
import { createInitialState } from '../core/state';
import type { ContentItem, ExerciseContext, ExerciseSpec, ExerciseType, SfxName, WorldSave } from '../core/types';
import { generateExercise } from '../core/exercises/generate';
import type { Recipe } from '../core/types';
import { BIOMES } from '../content/biomes';
import { itemName } from '../i18n/he-game';
import { createContentRegistry } from '../content/registry';
import { eventsOf } from '../core/events';
import type { EventKind } from '../core/events';
import { newProgress } from '../core/mastery';
import { showToast } from './components/toast';
import { achievementsScreen } from './screens/achievements';
import { bossScreen } from './screens/boss';
import { craftingScreen } from './screens/crafting';
import { eventScreen } from './screens/event';
import { runExerciseOverlay } from './screens/exercise';
import { createMathRegistry } from '../math/index';
import { pickClock } from '../app/clock';
import { switchIsland as coreSwitchIsland } from '../core/islands';
import { runMathOverlay } from './screens/math/overlay';
import { inventoryScreen } from './screens/inventory';
import { mapScreen } from './screens/map';
import { miningScreen } from './screens/mining';
import { nightScreen } from './screens/night';
import { onboardingScreen } from './screens/onboarding';
import { questScreen } from './screens/quest';
import { recoveryScreen } from './screens/recovery';
import { shareScreen } from './screens/share';
import { skinsScreen } from './screens/skins';
import { splashScreen } from './screens/splash';
import { worldScreen } from './screens/world';

// Dev page uses a few inline recipes so it never depends on the content bank (built by another agent).
const FALLBACK_RECIPES: Recipe[] = [
  { id: 'planks', wordId: 'w-planks', cost: { wood: 1 }, yields: 4, biome: 'meadow' },
  { id: 'door', wordId: 'w-door', cost: { planks: 6 }, yields: 1, biome: 'meadow' },
  { id: 'torch', wordId: 'w-torch', cost: { stick: 1, coal: 1 }, yields: 4, biome: 'meadow' },
  { id: 'chest', wordId: 'w-chest', cost: { planks: 8 }, yields: 1, biome: 'forest' },
  { id: 'glass', wordId: 'w-glass', cost: { sand: 2, coal: 1 }, yields: 2, biome: 'desert' },
];
const RECIPES = FALLBACK_RECIPES;

const q = new URLSearchParams(location.search);
const noVoice = q.has('novoice');
const NOW = Date.now();

const word = (id: string, text: string, tags: ContentItem['tags'], hint?: string, extra: Partial<ContentItem> = {}): ContentItem =>
  ({ kind: 'word', id, text, speak: text, hint, grade: 2, biome: 'meadow', tags, source: 'builtin', ...extra }) as ContentItem;
const sentence = (id: string, text: string, focus: string[]): ContentItem =>
  ({ kind: 'sentence', id, text, focus, grade: 3, biome: 'meadow', tags: ['basic'], source: 'builtin' });

const ITEMS: ContentItem[] = [
  word('w-shulchan', 'שולחן', ['final-letters', 'male-haser'], 'עומדים סביבו בארוחה'),
  word('w-kise', 'כיסא', ['samech-sin', 'he-alef-end'], 'יושבים עליו'),
  word('w-tapuach', 'תפוח', ['tet-tav', 'het-chaf'], 'פרי עגול ומתוק'),
  word('w-kelev', 'כלב', ['kaf-kuf'], 'החבר הכי נאמן'),
  word('w-bayit', 'בית', ['basic'], 'מקום מגורים'),
  word('w-matana', 'מתנה', ['tet-tav', 'he-alef-end'], 'מקבלים ביום הולדת'),
  word('w-ishpizin', 'אורחים', ['alef-ayin', 'plural-suffix'], 'באים לבקר'),
  word('w-sefer', 'ספר', ['basic'], 'קוראים בו סיפור'),
  word('w-mivreshet', 'מברשת', ['samech-sin'], 'מצחצחים בה שיניים'),
  sentence('s-1', 'הילד אוכל תפוח אדום', ['תפוח']),
  sentence('s-2', 'החתול ישן על הכיסא הגדול', ['הכיסא']),
  sentence('s-3', 'אבא קנה לי מתנה יפה', ['מתנה']),
  // recipe words
  ...RECIPES.map((r) => word(r.wordId, itemName(r.id), ['basic'], 'שם של חפץ')),
];
const byId = new Map(ITEMS.map((i) => [i.id, i]));

const world: WorldSave = { size: [4, 4, 4], blocks: '', avatar: { x: 1, z: 1 } };
const state = createInitialState(NOW, world);
state.hearts = Number(q.get('hearts') ?? 5);
state.xp = 137;
state.profile = { name: 'דנה', skin: 'classic', onboarded: true };
state.stats.streakDays = 3;
if (q.has('rich')) {
  Object.assign(state.inventory, {
    stone: 12, planks: 9, sand: 4, coal: 3, iron: 2, gold: 1, diamond: 1, emerald: 6, stick: 5, string: 4, apple: 2,
    torch: 3, door: 1, glass: 2, pickaxe: 1, shield: 1, 'iron-block': 1,
  });
  state.biomes.unlocked = ['meadow', 'forest'];
  state.skins = ['classic', 'explorer', 'knight'];
  state.achievements = { 'first-block': NOW, 'first-craft': NOW, 'streak-3': NOW };
  state.parentLists = [{ id: 'l1', title: 'מילים לשבוע 3', createdAt: NOW, active: true, questDone: false, items: [
    { kind: 'word', id: 'p-l1-1', text: 'ברווז', grade: 3, biome: 'meadow', tags: ['basic'], source: 'parent', listId: 'l1' },
  ] }];
}
if (q.has('noshield')) delete (state.inventory as Record<string, number>).shield;
if (q.has('night')) {
  state.night = { active: true, mobs: ['w-shulchan', 'w-tapuach', 'w-kise'], lastNightDay: null, pendingMisses: [], fast: [] };
}

const sfxLog: SfxName[] = [];
(window as unknown as { __sfx: SfxName[] }).__sfx = sfxLog;
const noop = () => undefined;
const worldStub = new Proxy({}, {
  get: (_t, key) => {
    if (key === 'canvas') return () => document.createElement('canvas');
    if (key === 'defeatMob' || key === 'orbitClip') return () => new Promise((r) => setTimeout(r, 400));
    if (key === 'walkTo') return () => new Promise((r) => setTimeout(() => r('arrived'), 300));
    if (key === 'avatarPos') return () => ({ x: 1.5, y: 1, z: 1.5 });
    if (key === 'oreCandidates') return () => [];
    if (key === 'getBlock' || key === 'project') return () => null;
    return noop;
  },
}) as unknown as WorldView;

const overlayEl = document.getElementById('overlay')!;
const uiEl = document.getElementById('ui')!;

let active: Screen | null = null;
let current: ScreenId = 'world';
const screens: Partial<Record<ScreenId, () => Screen>> = {
  splash: splashScreen, onboarding: onboardingScreen, world: worldScreen, mining: miningScreen, crafting: craftingScreen,
  inventory: inventoryScreen, night: nightScreen, boss: bossScreen, recovery: recoveryScreen, quest: questScreen,
  achievements: achievementsScreen, skins: skinsScreen, share: shareScreen, map: mapScreen, event: eventScreen,
};
const router: Router = {
  async go(id, params = {}) {
    const f = screens[id];
    if (!f) { showToast(overlayEl, `מסך ${id} לא זמין בתצוגה`); return; }
    active?.unmount();
    uiEl.replaceChildren();
    const s = f();
    active = s;
    current = id;
    await s.mount(uiEl, ctx, params);
  },
  back: () => router.go('world'),
  current: () => current,
};

const speak = (text: string) => new Promise<void>((r) => setTimeout(r, Math.min(1500, 250 + text.length * 40)));

const ctx: AppCtx = {
  channel: 'dev',
  store: createStore(state, async () => undefined),
  content: {
    all: () => ITEMS,
    get: (id) => byId.get(id) ?? state.parentLists.flatMap((l) => l.items).find((i) => i.id === id),
    byBiome: (b) => ITEMS.filter((i) => i.biome === b),
    recipes: () => RECIPES,
    biomes: () => BIOMES,
    refreshParentItems: noop,
    citadel: () => ({ families: [], homophones: [], prefixSplits: [], scrolls: [], items: [] }),
  },
  rng: createRng(Number(q.get('seed') ?? 11)),
  tts: {
    available: () => !noVoice,
    sayItem: (item) => speak(item.text),
    say: speak,
    cancel: noop,
  },
  stt: { available: () => true, listenOnce: () => new Promise((r) => setTimeout(() => r('שלום'), 1200)) },
  audio: { unlock: noop, sfx: (n) => { sfxLog.push(n); }, music: noop, setVolumes: noop, stream: () => null },
  world: worldStub,
  now: () => Date.now(),
  router,
  runExercise: (spec, opts) => runExerciseOverlay(overlayEl, ctx, spec, opts),
  toast: (t) => showToast(overlayEl, t),
  math: createMathRegistry(),
  // real clock, or manual under ?testhooks=1&fakeclock=1 (same rule as boot, ADR-0048)
  clock: pickClock(location.search),
  runMath: (spec, opts) => runMathOverlay(overlayEl, ctx, spec, opts),
  // store-only switch: the dev page has no 3D world, so each island gets a copy of the tiny dev world
  switchIsland: async (to) => {
    ctx.store.update((s) => { coreSwitchIsland(s, to, () => ({ ...world, avatar: { ...world.avatar } })); });
    await router.go('world');
  },
};

const TYPES: ExerciseType[] = [
  'missing-letter', 'pick-correct', 'scramble', 'sound-alike', 'hear-tiles', 'hear-type', 'find-mob', 'missing-word', 'dictation', 'broken-ai',
];

function specFor(type: ExerciseType, n = 0): ExerciseSpec {
  const sentenceType = ['find-mob', 'missing-word', 'dictation', 'broken-ai'].includes(type);
  const pool = ITEMS.filter((i) => (sentenceType ? i.kind === 'sentence' : i.kind === 'word' && i.id.startsWith('w-')));
  const item = pool[(Number(q.get('item') ?? 0) + n) % pool.length]!;
  return generateExercise(item, type, { rng: ctx.rng, pool: ITEMS, tts: !noVoice });
}

async function loopExercise(type: ExerciseType): Promise<void> {
  let n = 0;
  for (;;) {
    const spec = specFor(type, n++);
    const run = ctx.runExercise(spec, { context: (q.get('context') as ExerciseContext | null) ?? 'mining', progress: { index: n % 5, total: 5 }, heartsAtStake: !q.has('norisk') });
    const auto = q.get('auto');
    if (auto === 'wrong' || auto === 'right') {
      const { answerCurrent } = await import('../app/exercise-bridge');
      setTimeout(() => answerCurrent(auto === 'right'), Number(q.get('delay') ?? 700));
    }
    await run;
    if (q.has('once')) return;
  }
}

import { answerCurrent } from '../app/exercise-bridge';
(window as unknown as { __answer: typeof answerCurrent; __ctx: AppCtx }).__answer = answerCurrent;
(window as unknown as { __ctx: AppCtx }).__ctx = ctx;

const tools = document.getElementById('tools')!;
if (q.has('tools')) {
  tools.hidden = false;
  for (const t of TYPES) {
    const b = document.createElement('button');
    b.textContent = t;
    b.onclick = () => { location.search = `?type=${t}&tools=1`; };
    tools.appendChild(b);
  }
}

// special events: the real word bank, every meadow word already answered once, and one waiting offer
const eventKind = q.get('event') as EventKind | null;
if (eventKind) {
  const real = createContentRegistry();
  ctx.content = real;
  ctx.store.update((st) => {
    for (const it of real.all()) if (it.kind === 'word' && it.biome === 'meadow') st.progress[it.id] = { ...newProgress(NOW), correct: 2, seen: 2 };
    const today = new Date(NOW);
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    eventsOf(st).pending.push({ kind: eventKind, source: q.get('source') === 'boss' ? 'boss' : 'daily', day, seed: Number(q.get('seed') ?? 21) });
  });
}

const type = q.get('type') as ExerciseType | null;
const screen = (q.get('screen') ?? (type ? '' : 'world')) as ScreenId | '';
if (type) void loopExercise(type);
else if (screen) void router.go(screen);
