// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import type { AppCtx, ScreenId } from '../../../../src/app/contracts';
import type { ContentItem, ItemProgress, SaveState } from '../../../../src/core/types';
import { createRng } from '../../../../src/core/rng';
import { PARENT_SCREENS } from '../../../../src/ui/screens/parents/index';

const LATIN = /[A-Za-z]/;
const NOW = new Date(2026, 11, 13, 12).getTime();

const item = (id: string, text: string, tags: ContentItem['tags'] = ['basic']): ContentItem =>
  ({ id, kind: 'word', text, grade: 3, biome: 'meadow', tags, source: 'parent', listId: 'l1' }) as ContentItem;

function makeCtx(opts: { voice?: boolean } = {}) {
  const items = [item('p-l1-1', 'שולחן', ['final-letters']), item('p-l1-2', 'כיסא', ['samech-sin'])];
  const p = (level: number, seen: number, wrong: number): ItemProgress => ({ level, box: 0, due: 0, streak: 0, seen, correct: seen - wrong, wrong, lastSeen: NOW });
  const state = {
    version: 1, createdAt: NOW, profile: { name: 'נועם', skin: 'classic', onboarded: true }, hearts: 5, xp: 0, inventory: {},
    world: { size: [32, 16, 32], blocks: '', avatar: { x: 1, z: 1 } },
    progress: { 'p-l1-1': p(4, 5, 2), 'p-l1-2': p(1, 3, 3) },
    biomes: { unlocked: ['meadow'], current: 'meadow', bossesBeaten: [] }, night: { active: false, mobs: [], lastNightDay: null, pendingMisses: [] },
    achievements: {}, skins: ['classic'],
    stats: { daily: [{ day: '2026-12-13', exercises: 8, correct: 6, minutes: 5 }], streakDays: 2, lastPlayDay: null, blocksPlaced: 0, totalExercises: 8, totalCorrect: 6 },
    settings: { sfxVolume: 0.8, musicVolume: 0.5, voiceInput: true, speechRate: 1 },
    parentLists: [{ id: 'l1', title: 'מילים לשבוע', createdAt: NOW, active: true, items, questDone: false }],
  } as unknown as SaveState;
  const went: string[] = [];
  const ctx = {
    channel: 'dev', rng: createRng(5), now: () => NOW,
    store: { get: () => state, update: (r: (s: SaveState) => void) => r(state), subscribe: () => () => undefined, flush: async () => undefined },
    content: { get: (id: string) => items.find((i) => i.id === id), all: () => items, byBiome: () => items, recipes: () => [], biomes: () => [], refreshParentItems: () => undefined },
    tts: { available: () => opts.voice ?? true, sayItem: async () => undefined, say: async () => undefined, cancel: () => undefined },
    stt: { available: () => false, listenOnce: async () => '' },
    audio: { unlock() {}, sfx() {}, music() {}, setVolumes() {}, stream: () => null },
    world: { load() {} },
    router: { go: async (id: ScreenId) => { went.push(id); }, back: async () => undefined, current: () => 'parent-home' as ScreenId },
    runExercise: async () => { throw new Error('no'); }, toast() {},
  } as unknown as AppCtx;
  return { ctx, state, went };
}

const IDS: ScreenId[] = ['parent-gate', 'parent-home', 'parent-lists', 'parent-list-edit', 'parent-progress', 'parent-settings', 'parent-guide'];

function visibleLatin(root: HTMLElement): string[] {
  const bad: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (LATIN.test(n.textContent ?? '')) bad.push(n.textContent ?? '');
  root.querySelectorAll('*').forEach((e) => {
    for (const a of ['aria-label', 'title', 'alt', 'placeholder']) {
      const v = e.getAttribute(a);
      if (v && LATIN.test(v)) bad.push(`${a}=${v}`);
    }
  });
  return bad;
}

describe('parents screens', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('exports every parent screen id', () => {
    for (const id of IDS) expect(PARENT_SCREENS[id], id).toBeTypeOf('function');
  });

  for (const id of IDS) {
    it(`${id} mounts full-screen, is Hebrew only, and unmounts cleanly`, async () => {
      const { ctx } = makeCtx({ voice: false });
      const root = document.createElement('div');
      document.body.append(root);
      const screen = PARENT_SCREENS[id]!();
      expect(screen.fullscreen).toBe(true);
      await screen.mount(root, ctx, { listId: 'l1' });
      expect(root.querySelector('.pa')).not.toBeNull();
      expect(root.textContent!.length).toBeGreaterThan(10);
      expect(visibleLatin(root)).toEqual([]);
      screen.unmount();
      expect(root.querySelector('.pa')).toBeNull();
    });
  }

  it('gate: wrong answer stays, right answer goes to parent-home', async () => {
    const { ctx, went } = makeCtx();
    const root = document.createElement('div');
    document.body.append(root);
    const s = PARENT_SCREENS['parent-gate']!();
    await s.mount(root, ctx, {});
    const click = (t: string) => (root.querySelector(`[data-testid="${t}"]`) as HTMLElement).click();
    click('gate-key-1'); click('gate-submit');
    expect(went).toEqual([]);
    const [a, b, c] = root.querySelector('[data-testid="gate-question"]')!.textContent!.match(/\d+/g)!.map(Number) as [number, number, number];
    for (const d of String(a + b + c)) click(`gate-key-${d}`);
    click('gate-submit');
    expect(went).toEqual(['parent-home']);
    s.unmount();
  });

  it('list-edit: delete an item removes it from the store', async () => {
    const { ctx, state } = makeCtx();
    const root = document.createElement('div');
    document.body.append(root);
    const s = PARENT_SCREENS['parent-list-edit']!();
    await s.mount(root, ctx, { listId: 'l1' });
    (root.querySelector('[data-testid="item-p-l1-1"] [data-testid="item-delete"]') as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 20));
    expect(state.parentLists[0]!.items.map((i) => i.id)).toEqual(['p-l1-2']);
    s.unmount();
  });

  it('home shows the no-voice notice only without a voice', async () => {
    for (const voice of [true, false]) {
      const { ctx } = makeCtx({ voice });
      const root = document.createElement('div');
      document.body.append(root);
      const s = PARENT_SCREENS['parent-home']!();
      await s.mount(root, ctx, {});
      expect(!!root.querySelector('[data-testid="home-no-voice"]')).toBe(!voice);
      s.unmount();
      root.remove();
    }
  });
});
