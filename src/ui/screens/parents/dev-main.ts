/**
 * DEV ONLY: throwaway page for looking at the parents' screens with a fake ctx.
 * Run with a vite config that stubs the modules other agents own (see report), then open
 * parents-dev.html?screen=parent-home   (also: &empty=1  &novoice=1  &seed=1)
 */
import { createCitadelState, createMathGatesState, createTableState } from '../../../core/state';
import type { AppCtx, Router, ScreenId, Screen } from '../../../app/contracts';
import type { ContentItem, ItemProgress, SaveState } from '../../../core/types';
import { defaultExploreState } from '../../../core/explore';
import { PARENT_SCREENS } from './index';
import { createMathRegistry } from '../../../math/index';
import { createRealClock } from '../../../app/clock';
import { switchIsland as coreSwitchIsland } from '../../../core/islands';

const q = new URLSearchParams(location.search);
const empty = q.has('empty');
const noVoice = q.has('novoice');
const NOW = new Date(2026, 11, 13, 19, 30).getTime();

const mk = (id: string, text: string, tags: ContentItem['tags'], extra: Partial<ContentItem> = {}): ContentItem =>
  ({ id, kind: 'word', text, grade: 3, biome: 'meadow', tags, source: 'builtin', ...extra }) as ContentItem;

const BUILTIN: ContentItem[] = [
  mk('w-shulchan', 'שולחן', ['final-letters', 'male-haser']),
  mk('w-kise', 'כיסא', ['samech-sin', 'he-alef-end']),
  mk('w-tapuach', 'תפוח', ['tet-tav', 'het-chaf']),
  mk('w-chavera', 'חברה', ['het-chaf', 'he-alef-end']),
  mk('w-ayin', 'עיפרון', ['alef-ayin', 'male-haser']),
  mk('w-kelev', 'כלב', ['kaf-kuf']),
  mk('w-yeladim', 'ילדים', ['plural-suffix']),
  mk('w-sefer', 'ספר', ['basic']),
  mk('w-bayit', 'בית', ['basic']),
  mk('w-uga', 'עוגה', ['he-alef-end', 'alef-ayin']),
  mk('w-mitbach', 'מטבח', ['tet-tav', 'vav-bet']),
  mk('w-lishon', 'לישון', ['male-haser', 'prefix']),
  { id: 's-1', kind: 'sentence', text: 'הילד אוכל תפוח אדום', focus: ['תפוח'], grade: 3, biome: 'meadow', tags: ['basic'], source: 'builtin' },
  { id: 's-2', kind: 'sentence', text: 'החתול ישן על הכיסא', focus: ['כיסא'], grade: 3, biome: 'meadow', tags: ['samech-sin'], source: 'builtin' },
];

const pItem = (n: number, text: string, extra: Partial<ContentItem> = {}): ContentItem =>
  ({ id: `p-lweek3-${n}`, kind: 'word', text, grade: 3, biome: 'meadow', tags: ['basic'], source: 'parent', listId: 'lweek3', ...extra }) as ContentItem;

const prog = (level: number, seen: number, wrong: number, lastSeen = NOW - 3_600_000): ItemProgress =>
  ({ level, box: Math.min(5, level), due: NOW, streak: 0, seen, correct: seen - wrong, wrong, lastSeen });

function makeState(): SaveState {
  const dayMs = 86_400_000;
  const daily = empty ? [] : Array.from({ length: 14 }, (_, i) => {
    const d = new Date(NOW - (13 - i) * dayMs);
    const ex = [0, 12, 18, 0, 25, 9, 14, 0, 22, 30, 6, 16, 0, 21][i]!;
    return { day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, exercises: ex, correct: Math.round(ex * 0.78), minutes: Math.round(ex / 3) };
  });
  return {
    version: 3, currentIsland: 'word', parked: {}, orderDay: null, heartPoints: 0, timers: {},
    table: createTableState(), citadel: createCitadelState(), mathGates: createMathGatesState(),
    createdAt: NOW - 20 * dayMs, profile: { name: 'נועם', skin: 'classic', onboarded: true }, hearts: 4, xp: 320, inventory: {},
    world: { size: [32, 16, 32], blocks: '', avatar: { x: 16, z: 16 } },
    progress: empty ? {} : {
      'w-shulchan': prog(5, 9, 5), 'w-kise': prog(2, 6, 4), 'w-tapuach': prog(4, 8, 1), 'w-chavera': prog(1, 5, 4), 'w-ayin': prog(3, 7, 3),
      'w-kelev': prog(4, 4, 0), 'w-yeladim': prog(2, 3, 1), 'w-sefer': prog(5, 12, 1), 'w-bayit': prog(5, 10, 0), 'w-uga': prog(0, 2, 2),
      'w-mitbach': prog(1, 4, 3), 'w-lishon': prog(3, 6, 2), 's-1': prog(2, 5, 1), 's-2': prog(0, 3, 2),
    },
    biomes: { unlocked: ['meadow'], current: 'meadow', bossesBeaten: [] },
    night: { active: false, mobs: [], lastNightDay: null, pendingMisses: [], fast: [] }, achievements: {}, skins: ['classic'],
    stats: { daily, streakDays: empty ? 0 : 5, lastPlayDay: null, blocksPlaced: 40, totalExercises: empty ? 0 : 173, totalCorrect: empty ? 0 : 131 },
    settings: { sfxVolume: 0.8, musicVolume: 0.4, voiceInput: true, speechRate: 0.9, timers: true },
    events: { lastDailyDay: null, pending: [], done: {} },
    explore: defaultExploreState(),
    parentLists: empty ? [] : [
      { id: 'lweek3', title: 'מילים לשבוע 3', createdAt: NOW - 2 * dayMs, active: true, questDone: false,
        items: [pItem(1, 'מחברת'), pItem(2, 'עיפרון', { audioId: 'rec-p-lweek3-2' }), pItem(3, 'להתראות'), pItem(4, 'הילדה קוראת ספר חדש', { kind: 'sentence', focus: ['ספר'] } as Partial<ContentItem>), pItem(5, 'שולחן')] },
      { id: 'lanimals', title: 'חיות', createdAt: NOW - dayMs, active: false, questDone: false, items: [pItem(1, 'כלב', { id: 'p-lanimals-1', listId: 'lanimals' }), pItem(2, 'חתול', { id: 'p-lanimals-2', listId: 'lanimals' })] },
    ],
  };
}

const state = makeState();
const subs = new Set<(s: SaveState) => void>();
const log = (...a: unknown[]) => console.log('[dev]', ...a);

const router: Router = {
  async go(id, params = {}) { await show(id, params); },
  async back() { await show('parent-home'); },
  current: () => currentId,
};

let currentId: ScreenId = 'parent-gate';
let current: Screen | null = null;
const root = document.getElementById('root')!;

const ctx: AppCtx = {
  channel: 'dev',
  store: {
    get: () => state,
    update(recipe) { recipe(state); subs.forEach((cb) => cb(state)); },
    subscribe(cb) { subs.add(cb); return () => subs.delete(cb); },
    flush: async () => undefined,
  },
  content: {
    all: () => [...BUILTIN, ...state.parentLists.flatMap((l) => (l.active ? l.items : []))],
    get: (id) => BUILTIN.find((i) => i.id === id) ?? state.parentLists.flatMap((l) => l.items).find((i) => i.id === id),
    byBiome: () => BUILTIN, recipes: () => [], biomes: () => [], refreshParentItems: () => log('refreshParentItems'),
    citadel: () => ({ families: [], homophones: [], prefixSplits: [], scrolls: [], items: [] }),
  },
  rng: { next: Math.random, int: (a, b) => a + Math.floor(Math.random() * (b - a + 1)), pick: (arr) => arr[Math.floor(Math.random() * arr.length)]!, shuffle: (arr) => [...arr].sort(() => Math.random() - 0.5) },
  tts: { available: () => !noVoice, sayItem: async (i) => { log('say', i.text, i.audioId); await new Promise((r) => setTimeout(r, 400)); }, say: async (t) => { log('say', t); }, cancel: () => undefined },
  stt: { available: () => true, listenOnce: async () => '' },
  audio: { unlock: () => undefined, sfx: (n) => log('sfx', n), music: () => undefined, setVolumes: (a, b) => log('vol', a, b), stream: () => null },
  world: { load: () => log('world.load') } as unknown as AppCtx['world'],
  now: () => NOW,
  router,
  runExercise: async () => { throw new Error('not in dev'); },
  math: createMathRegistry(),
  clock: createRealClock(),
  // the parents' area never runs an exercise (same as runExercise above)
  runMath: async () => { throw new Error('not in dev'); },
  // store-only switch (no 3D world here): lets the parents' per-island rows be checked while parked
  switchIsland: async (to) => {
    ctx.store.update((s) => { coreSwitchIsland(s, to, () => ({ ...s.world, avatar: { ...s.world.avatar } })); });
    log('switchIsland', to);
  },
  toast(text) {
    const t = document.createElement('div');
    t.textContent = text;
    t.setAttribute('data-testid', 'toast');
    t.style.cssText = 'position:fixed;inset-inline:16px;inset-block-end:16px;z-index:99;padding:10px 14px;background:#111;color:#fff;border:2px solid #666;border-radius:4px;text-align:center;font:16px sans-serif';
    document.body.append(t);
    setTimeout(() => t.remove(), 2200);
  },
};

async function show(id: ScreenId, params: Record<string, string> = {}): Promise<void> {
  current?.unmount();
  root.replaceChildren();
  currentId = id;
  if (id === 'world' || id === 'onboarding') {
    root.innerHTML = '';
    const p = document.createElement('p');
    p.setAttribute('data-testid', 'dev-placeholder');
    p.style.cssText = 'color:#fff;font:20px sans-serif;padding:24px;text-align:center';
    p.textContent = id === 'world' ? 'עולם המשחק (דמה)' : 'הכניסה למשחק (דמה)';
    const b = document.createElement('button');
    b.textContent = 'לאזור ההורים';
    b.setAttribute('data-testid', 'dev-to-gate');
    b.onclick = () => void show('parent-gate');
    root.append(p, b);
    current = null;
    return;
  }
  const factory = PARENT_SCREENS[id];
  if (!factory) throw new Error(`no screen ${id}`);
  current = factory();
  await current.mount(root, ctx, params);
}

(window as unknown as { __dev: unknown }).__dev = { ctx, show, state };
void show((q.get('screen') as ScreenId) || 'parent-gate', q.get('listId') ? { listId: q.get('listId')! } : {});
